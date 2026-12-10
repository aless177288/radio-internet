import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { hash, verify, Algorithm } from '@node-rs/argon2'
import { TOTP, Secret } from 'otpauth'

export const randomToken = () => randomBytes(32).toString('base64url')
export const digest = value => createHash('sha256').update(value).digest('hex')
export const normalizeEmail = value => value.trim().toLowerCase()
export const passwordHash = value => hash(value, {
  algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1
})
export const verifyPassword = (hashed, value) => verify(hashed, value)
export const emailSchema = { type: 'string', minLength: 3, maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' }
export const newPasswordSchema = { type: 'string', minLength: 12, maxLength: 128 }
export const passwordSchema = { type: 'string', minLength: 1, maxLength: 128 }
export const textCode = { type: 'string', minLength: 6, maxLength: 40 }
export const uuid = { type: 'string', pattern: '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' }
export const fields = (properties, required = Object.keys(properties)) => ({
  type: 'object', additionalProperties: false, properties, required
})

export function securityConfig() {
  const environment = process.env.APP_ENV || 'development'
  if (!['development', 'production'].includes(environment)) throw new Error('APP_ENV inválido.')
  const origin = new URL(process.env.APP_ORIGIN || 'http://localhost:3005')
  const secure = origin.protocol === 'https:'
  if (!secure && (environment === 'production' || origin.protocol !== 'http:')) {
    throw new Error('APP_ORIGIN debe usar HTTPS en producción y HTTP o HTTPS en desarrollo.')
  }
  const raw = process.env.AUTH_KEY || ''
  if (!/^[0-9a-f]{64}$/i.test(raw)) throw new Error('AUTH_KEY requiere 32 bytes aleatorios en hexadecimal.')
  const key = Buffer.from(raw, 'hex')
  return { origin: origin.origin, secure, key }
}

export function keyedDigest(key, purpose, value) {
  return createHmac('sha256', key).update(purpose).update(':').update(value).digest('hex')
}

export function matches(expected, actual) {
  return typeof actual === 'string' && actual.length === expected.length && /^[a-f0-9]+$/.test(actual) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(actual, 'ascii'))
}

export function encryptSecret(key, secret, userId) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(Buffer.from(userId))
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.')
}

export function decryptSecret(key, value, userId) {
  const [iv, tag, data] = value.split('.').map(part => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAAD(Buffer.from(userId))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export const newTotp = label => new TOTP({ issuer: 'SitreRadio', label, secret: new Secret({ size: 20 }) })
export function totpStep(secret, token) {
  if (!/^\d{6}$/.test(token)) return null
  const timestamp = Date.now()
  const delta = new TOTP({ secret: Secret.fromBase32(secret) }).validate({ token, window: 1, timestamp })
  return delta === null ? null : Math.floor(timestamp / 30000) + delta
}

export async function transaction(pool, work) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await work(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    db.release()
  }
}

export const audit = (db, actor, action, target = null, details = {}) =>
  db.query('INSERT INTO audit_logs (actor_id,action,target_id,details) VALUES ($1,$2,$3,$4)', [actor, action, target, details])

export const failure = (statusCode, message) => Object.assign(new Error(message), { statusCode })
