import cookie from '@fastify/cookie'
import nodemailer from 'nodemailer'
import { randomBytes } from 'node:crypto'
import {
  audit, decryptSecret, digest, emailSchema, encryptSecret, failure, fields, keyedDigest,
  matches, newPasswordSchema, newTotp, normalizeEmail, passwordHash, passwordSchema,
  randomToken, securityConfig, textCode, totpStep, transaction, verifyPassword
} from './security.mjs'

const dummyHash = await passwordHash(randomToken())
const cookieName = 'sitreradio_session'
const sessionSeconds = 8 * 60 * 60
const superOnly = new Set(['users.manage', 'roles.manage', 'settings.manage', 'audit.read'])

export async function access(db, userId) {
  const { rows } = await db.query(`
    SELECT r.code, rp.permission_code
    FROM user_roles ur JOIN roles r ON r.id=ur.role_id
    LEFT JOIN role_permissions rp ON rp.role_id=r.id WHERE ur.user_id=$1
  `, [userId])
  const roles = [...new Set(rows.map(row => row.code))]
  const permissions = roles.includes('superadmin')
    ? (await db.query('SELECT code FROM permissions ORDER BY code')).rows.map(row => row.code)
    : [...new Set(rows.map(row => row.permission_code).filter(code => code && !superOnly.has(code)))]
  return { roles, permissions }
}

function makeMailer() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env
  if (!SMTP_HOST || !SMTP_FROM) return null
  const port = Number(SMTP_PORT || 587)
  return nodemailer.createTransport({
    host: SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  })
}

export async function enableAuth(app, pool) {
  const { origin, secure, key } = securityConfig()
  const cookieOptions = { path: '/', httpOnly: true, sameSite: 'lax', secure }
  const mailer = makeMailer()
  app.addHook('onClose', async () => mailer?.close())
  await app.register(cookie)
  app.decorateRequest('identity', null)
  app.addHook('onRequest', async (req, reply) => {
    if (!req.url.startsWith('/api/v1/')) return
    reply.header('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== origin) {
      throw failure(403, 'Origen no autorizado.')
    }
  })

  async function limit(req, group, account, accountMax = 8) {
    const buckets = [[`${group}:ip:${req.ip}`, 30]]
    if (account) buckets.push([`${group}:account:${account}`, accountMax])
    for (const [bucket, max] of buckets) {
      const { rows } = await pool.query(`
        INSERT INTO auth_rate_limits (key, attempts, expires_at)
        VALUES ($1, 1, now() + interval '15 minutes')
        ON CONFLICT (key) DO UPDATE SET
          attempts = CASE WHEN auth_rate_limits.expires_at <= now() THEN 1
                          ELSE LEAST(auth_rate_limits.attempts + 1, 1000) END,
          expires_at = CASE WHEN auth_rate_limits.expires_at <= now() THEN excluded.expires_at
                            ELSE auth_rate_limits.expires_at END
        RETURNING attempts
      `, [keyedDigest(key, 'rate-limit', bucket)])
      if (rows[0].attempts > max) throw failure(429, 'Demasiados intentos. Intenta más tarde.')
    }
    if (randomBytes(1)[0] < 3) {
      await pool.query('DELETE FROM auth_rate_limits WHERE expires_at <= now()')
      await pool.query('DELETE FROM sessions WHERE expires_at <= now()')
    }
  }

  function guard(permission) {
    return async req => {
      const token = req.cookies[cookieName]
      if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) throw failure(401, 'Inicia sesión.')
      const tokenHash = digest(token)
      const { rows } = await pool.query(`
        SELECT u.id,u.name,u.email,(f.secret IS NOT NULL) AS "twoFactor"
        FROM sessions s JOIN users u ON u.id=s.user_id
        LEFT JOIN user_two_factor f ON f.user_id=u.id
        WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active
      `, [tokenHash])
      const user = rows[0]
      if (!user) throw failure(401, 'Inicia sesión.')
      const grants = await access(pool, user.id)
      const csrfToken = keyedDigest(key, 'csrf', token)
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !matches(csrfToken, req.headers['x-csrf-token'])) {
        throw failure(403, 'Verificación CSRF inválida.')
      }
      if (permission && !grants.permissions.includes(permission)) throw failure(403, 'Permiso insuficiente.')
      req.identity = { user, ...grants, csrfToken, tokenHash }
    }
  }

  async function consumeFactor(db, userId, factor, token = '') {
    const current = totpStep(decryptSecret(key, factor.secret, userId), token)
    if (current !== null && (factor.last_step === null || current > Number(factor.last_step))) {
      await db.query('UPDATE user_two_factor SET last_step=$2 WHERE user_id=$1', [userId, current])
      return true
    }
    const normalized = token.trim().toLowerCase()
    if (!/^[a-f0-9]{20}$/.test(normalized)) return false
    const result = await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1 AND code_hash=$2',
      [userId, keyedDigest(key, 'recovery-code', normalized)])
    if (result.rowCount) await audit(db, userId, 'auth.recovery_code.used', userId)
    return result.rowCount === 1
  }

  const root = '/api/v1/auth'
  app.post(root + '/login', { schema: {
    body: fields({ email: emailSchema, password: passwordSchema, code: textCode }, ['email', 'password'])
  } }, async (req, reply) => {
    const email = normalizeEmail(req.body.email)
    await limit(req, 'login', email)
    const { rows } = await pool.query('SELECT id,password_hash,active FROM users WHERE email=$1', [email])
    const candidate = rows[0]
    const valid = await verifyPassword(candidate?.password_hash || dummyHash, req.body.password)
    if (!valid || !candidate?.active) throw failure(401, 'Credenciales inválidas.')
    const token = randomToken()
    const needsFactor = await transaction(pool, async db => {
      const { rows: [user] } = await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [candidate.id])
      if (!user?.active || user.password_hash !== candidate.password_hash || user.email !== email) {
        throw failure(401, 'Credenciales inválidas.')
      }
      const { rows: [factor] } = await db.query('SELECT secret,last_step FROM user_two_factor WHERE user_id=$1', [user.id])
      if (factor?.secret) {
        if (!req.body.code) return true
        if (!await consumeFactor(db, user.id, factor, req.body.code)) throw failure(401, 'Código inválido.')
      }
      const existing = req.cookies[cookieName]
      if (typeof existing === 'string') await db.query('DELETE FROM sessions WHERE token_hash=$1', [digest(existing)])
      await db.query("INSERT INTO sessions VALUES ($1,$2,now() + ($3 * interval '1 second'))",
        [digest(token), user.id, sessionSeconds])
      await audit(db, user.id, 'auth.login', user.id)
      return false
    })
    if (needsFactor) return reply.code(202).send({ requiresTwoFactor: true })
    return reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: sessionSeconds }).send({ status: 'ok' })
  })

  app.get(root + '/session', { preHandler: guard() }, async req => {
    const { user, roles, permissions, csrfToken } = req.identity
    return { user, roles, permissions, csrfToken }
  })

  app.post(root + '/logout', { preHandler: guard() }, async (req, reply) => {
    const { user, tokenHash } = req.identity
    await transaction(pool, async db => {
      await db.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash])
      await audit(db, user.id, 'auth.logout', user.id)
    })
    return reply.clearCookie(cookieName, cookieOptions).code(204).send()
  })

  app.post(root + '/password-reset/request', { schema: { body: fields({ email: emailSchema }) } }, async (req, reply) => {
    const email = normalizeEmail(req.body.email)
    await limit(req, 'reset-request', email, 4)
    if (!mailer) throw failure(503, 'La recuperación por correo no está configurada.')
    const token = randomToken()
    const issued = await transaction(pool, async db => {
      const { rows: [user] } = await db.query('SELECT id FROM users WHERE email=$1 AND active FOR UPDATE', [email])
      if (!user) return false
      await db.query(`
        INSERT INTO password_reset_tokens (token_hash,user_id,expires_at)
        VALUES ($1,$2,now() + interval '30 minutes')
        ON CONFLICT (user_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at
      `, [digest(token), user.id])
      return true
    })
    if (issued) {
      const url = new URL('/admin', origin)
      url.hash = new URLSearchParams({ reset: token }).toString()
      void mailer.sendMail({
        from: process.env.SMTP_FROM, to: email, subject: 'Recupera tu acceso a SitreRadio',
        text: `Abre este enlace durante los próximos 30 minutos para cambiar tu contraseña.\n\n${url}\n\nSi no solicitaste el cambio, puedes ignorar este correo.`,
      }).catch(() => req.log.warn('Password recovery email delivery failed'))
    }
    return reply.code(202).send({ status: 'accepted' })
  })

  app.post(root + '/password-reset/confirm', { schema: { body: fields({
    token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' }, password: newPasswordSchema
  }) } }, async (req, reply) => {
    await limit(req, 'reset-confirm')
    const tokenHash = digest(req.body.token)
    const { rows: [candidate] } = await pool.query(
      'SELECT user_id FROM password_reset_tokens WHERE token_hash=$1 AND expires_at>now()', [tokenHash])
    if (!candidate) throw failure(400, 'Enlace inválido o vencido.')
    const hashed = await passwordHash(req.body.password)
    await transaction(pool, async db => {
      const { rows: [user] } = await db.query('SELECT id,active FROM users WHERE id=$1 FOR UPDATE', [candidate.user_id])
      if (!user?.active) throw failure(400, 'Enlace inválido o vencido.')
      const result = await db.query('DELETE FROM password_reset_tokens WHERE token_hash=$1 AND expires_at>now()', [tokenHash])
      if (!result.rowCount) throw failure(400, 'Enlace inválido o vencido.')
      await db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [user.id, hashed])
      await db.query('DELETE FROM sessions WHERE user_id=$1', [user.id])
      await db.query('UPDATE user_two_factor SET pending_secret=NULL,pending_until=NULL WHERE user_id=$1', [user.id])
      await audit(db, user.id, 'auth.password_reset', user.id)
    })
    return reply.clearCookie(cookieName, cookieOptions).code(204).send()
  })

  async function changeFactor(req, operation) {
    const { user, tokenHash } = req.identity
    await limit(req, 'two-factor', user.id)
    return transaction(pool, async db => {
      const { rows: [locked] } = await db.query('SELECT * FROM users WHERE id=$1 FOR UPDATE', [user.id])
      const session = await db.query('SELECT 1 FROM sessions WHERE token_hash=$1 AND expires_at>now()', [tokenHash])
      if (!locked?.active || !session.rowCount) throw failure(401, 'Inicia sesión.')
      if (!await verifyPassword(locked.password_hash, req.body.password)) throw failure(401, 'Contraseña inválida.')
      const { rows: [factor] } = await db.query(
        'SELECT *,pending_until>now() AS pending_valid FROM user_two_factor WHERE user_id=$1', [user.id])
      return operation(db, locked, factor)
    })
  }

  app.post(root + '/totp/setup', { preHandler: guard(), schema: { body: fields({ password: passwordSchema }) } },
    async req => changeFactor(req, async (db, user, factor) => {
      if (factor?.secret) throw failure(409, 'La verificación en dos pasos ya está activa.')
      const totp = newTotp(user.email)
      const encrypted = encryptSecret(key, totp.secret.base32, user.id)
      await db.query(`
        INSERT INTO user_two_factor (user_id,pending_secret,pending_until) VALUES ($1,$2,now() + interval '10 minutes')
        ON CONFLICT (user_id) DO UPDATE SET pending_secret=excluded.pending_secret,pending_until=excluded.pending_until
      `, [user.id, encrypted])
      return { uri: totp.toString(), secret: totp.secret.base32 }
    }))

  const factorBody = { body: fields({ password: passwordSchema, code: textCode }) }
  app.post(root + '/totp/confirm', { preHandler: guard(), schema: factorBody },
    async req => changeFactor(req, async (db, user, factor) => {
      if (!factor?.pending_valid || factor.secret) throw failure(409, 'Inicia una nueva configuración.')
      const secret = decryptSecret(key, factor.pending_secret, user.id)
      const step = totpStep(secret, req.body.code)
      if (step === null) throw failure(401, 'Código inválido.')
      await db.query(`
        UPDATE user_two_factor SET secret=pending_secret,pending_secret=NULL,pending_until=NULL,last_step=$2 WHERE user_id=$1
      `, [user.id, step])
      const recoveryCodes = Array.from({ length: 10 }, () => randomBytes(10).toString('hex'))
      await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1', [user.id])
      await db.query('INSERT INTO user_recovery_codes SELECT $1,unnest($2::text[])', [
        user.id, recoveryCodes.map(code => keyedDigest(key, 'recovery-code', code))
      ])
      await db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [user.id, req.identity.tokenHash])
      await audit(db, user.id, 'auth.totp.enabled', user.id)
      return { recoveryCodes }
    }))

  app.post(root + '/totp/disable', { preHandler: guard(), schema: factorBody }, async (req, reply) => {
    await changeFactor(req, async (db, user, factor) => {
      if (!factor?.secret || !await consumeFactor(db, user.id, factor, req.body.code)) {
        throw failure(401, 'Código inválido.')
      }
      await db.query('DELETE FROM user_two_factor WHERE user_id=$1', [user.id])
      await db.query('DELETE FROM user_recovery_codes WHERE user_id=$1', [user.id])
      await db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [user.id, req.identity.tokenHash])
      await audit(db, user.id, 'auth.totp.disabled', user.id)
    })
    return reply.code(204).send()
  })

  return guard
}
