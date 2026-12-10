import { access } from './auth.mjs'
import { audit, emailSchema, failure, fields, newPasswordSchema, normalizeEmail, passwordHash, transaction, uuid } from './security.mjs'

const identityLock = 'sitreradio.identity'
export const lockIdentity = db => db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [identityLock])
const name = { type: 'string', minLength: 1, maxLength: 150, pattern: '\\S' }
const ids = { type: 'array', maxItems: 50, uniqueItems: true, items: uuid }
const roleCode = { type: 'string', pattern: '^[a-z][a-z0-9_-]{1,39}$' }
const admin = '/api/v1/admin'
const roleGrantable = new Set([
  'users.read', 'radio.manage', 'radio.metrics.read', 'radio.publish',
  'printing.manage', 'printing.publish', 'cycling.manage', 'cycling.publish',
])

async function assertActiveSuperadmin(db) {
  const result = await db.query(`
    SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id
    JOIN roles r ON r.id=ur.role_id WHERE u.active AND r.code='superadmin' LIMIT 1
  `)
  if (!result.rowCount) throw failure(409, 'Debe quedar un superadministrador activo.')
}

export function enableAuthorization(app, pool, guard) {
  const id = { params: fields({ id: uuid }) }
  const page = { querystring: fields({
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
    offset: { type: 'integer', minimum: 0, maximum: 1000000, default: 0 },
  }, []) }
  const userColumns = 'id,name,email,active,created_at'

  function updateSecurity(req, permission, operation) {
    return transaction(pool, async db => {
      await lockIdentity(db)
      const actorId = req.identity.user.id
      const session = await db.query(`
        SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$1 AND s.user_id=$2 AND s.expires_at>now() AND u.active
      `, [req.identity.tokenHash, actorId])
      if (!session.rowCount) throw failure(401, 'Inicia sesión.')
      const { permissions } = await access(db, actorId)
      if (!permissions.includes(permission)) throw failure(403, 'Permiso insuficiente.')
      return operation(db, actorId)
    })
  }

  async function portalSettings(db) {
    const { rows: [settings] } = await db.query(
      'SELECT name,description,contact_email AS "contactEmail",timezone FROM app_settings WHERE singleton'
    )
    return settings
  }

  app.get('/api/v1/portal', async () => portalSettings(pool))
  app.get(admin + '/configuracion', { preHandler: guard('settings.manage') }, async () => portalSettings(pool))
  app.put(admin + '/configuracion', {
    preHandler: guard('settings.manage'),
    schema: { body: fields({
      name: { ...name, maxLength: 120 },
      description: { type: 'string', maxLength: 500 },
      contactEmail: { anyOf: [emailSchema, { const: '' }] },
      timezone: { type: 'string', minLength: 1, maxLength: 80 },
    }) },
  }, async req => updateSecurity(req, 'settings.manage', async (db, actor) => {
    const { name: portalName, description, contactEmail, timezone } = req.body
    let canonicalZone
    try {
      canonicalZone = new Intl.DateTimeFormat('es-MX', { timeZone: timezone }).resolvedOptions().timeZone
    } catch {
      throw failure(400, 'Introduce una zona horaria válida, como America/Monterrey.')
    }
    if (/^[+-]/.test(canonicalZone)) throw failure(400, 'Usa una zona horaria IANA, como America/Monterrey.')
    const { rows: [settings] } = await db.query(`
      UPDATE app_settings SET name=$1,description=$2,contact_email=$3,timezone=$4
      WHERE singleton RETURNING name,description,contact_email AS "contactEmail",timezone
    `, [portalName.trim(), description.trim(), normalizeEmail(contactEmail), canonicalZone])
    await audit(db, actor, 'settings.updated')
    return settings
  }))

  app.get(admin + '/usuarios', { preHandler: guard('users.read'), schema: page }, async req =>
    (await pool.query(`SELECT ${userColumns} FROM users ORDER BY created_at,id LIMIT $1 OFFSET $2`,
      [req.query.limit, req.query.offset])).rows)

  app.post(admin + '/usuarios', {
    preHandler: guard('users.manage'),
    schema: { body: fields({ name, email: emailSchema, password: newPasswordSchema }) },
  }, async (req, reply) => {
    const hashed = await passwordHash(req.body.password)
    const user = await updateSecurity(req, 'users.manage', async (db, actor) => {
      const { rows: [created] } = await db.query(`
        INSERT INTO users (name,email,password_hash) VALUES ($1,$2,$3) RETURNING ${userColumns}
      `, [req.body.name.trim(), normalizeEmail(req.body.email), hashed])
      await audit(db, actor, 'users.created', created.id)
      return created
    })
    return reply.code(201).send(user)
  })

  app.patch(admin + '/usuarios/:id', {
    preHandler: guard('users.manage'), schema: { ...id, body: {
      ...fields({ name, email: emailSchema, active: { type: 'boolean' } }, []), minProperties: 1,
    } },
  }, async req => updateSecurity(req, 'users.manage', async (db, actor) => {
    const { rows: [before] } = await db.query(`SELECT ${userColumns} FROM users WHERE id=$1 FOR UPDATE`, [req.params.id])
    if (!before) throw failure(404, 'Usuario inexistente.')
    const { rows: [updated] } = await db.query(`
      UPDATE users SET name=$2,email=$3,active=$4 WHERE id=$1 RETURNING ${userColumns}
    `, [before.id, req.body.name?.trim() ?? before.name,
      req.body.email ? normalizeEmail(req.body.email) : before.email, req.body.active ?? before.active])
    await assertActiveSuperadmin(db)
    if (updated.active !== before.active || updated.email !== before.email) {
      await db.query('DELETE FROM sessions WHERE user_id=$1', [before.id])
      await db.query('DELETE FROM password_reset_tokens WHERE user_id=$1', [before.id])
    }
    await audit(db, actor, 'users.updated', before.id, { activeBefore: before.active, activeAfter: updated.active,
      emailChanged: before.email !== updated.email, nameChanged: before.name !== updated.name })
    return updated
  }))

  app.get(admin + '/usuarios/:id/roles', { preHandler: guard('roles.manage'), schema: id }, async req =>
    (await pool.query(`
      SELECT r.id,r.code,r.name FROM user_roles ur JOIN roles r ON r.id=ur.role_id
      WHERE ur.user_id=$1 ORDER BY r.code
    `, [req.params.id])).rows)

  app.put(admin + '/usuarios/:id/roles', {
    preHandler: guard('roles.manage'), schema: { ...id, body: fields({ roleIds: ids }) },
  }, async (req, reply) => {
    await updateSecurity(req, 'roles.manage', async (db, actor) => {
      const userId = req.params.id
      if (!(await db.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [userId])).rowCount) {
        throw failure(404, 'Usuario inexistente.')
      }
      const { rows: previous } = await db.query('SELECT role_id FROM user_roles WHERE user_id=$1', [userId])
      const { rows: selected } = await db.query('SELECT id FROM roles WHERE id=ANY($1::uuid[])', [req.body.roleIds])
      if (selected.length !== req.body.roleIds.length) throw failure(400, 'Hay roles inexistentes.')
      await db.query('DELETE FROM user_roles WHERE user_id=$1', [userId])
      await db.query('INSERT INTO user_roles SELECT $1,unnest($2::uuid[])', [userId, req.body.roleIds])
      await assertActiveSuperadmin(db)
      await audit(db, actor, 'users.roles.updated', userId, {
        before: previous.map(role => role.role_id), after: req.body.roleIds,
      })
    })
    return reply.code(204).send()
  })

  app.get(admin + '/roles', { preHandler: guard('roles.manage'), schema: page }, async req =>
    (await pool.query(`
      SELECT r.id,r.code,r.name,
        ARRAY(SELECT permission_code FROM role_permissions WHERE role_id=r.id ORDER BY permission_code) AS permissions
      FROM roles r ORDER BY r.code LIMIT $1 OFFSET $2
    `, [req.query.limit, req.query.offset])).rows)

  app.post(admin + '/roles', {
    preHandler: guard('roles.manage'), schema: { body: fields({ name, code: roleCode }) },
  }, async (req, reply) => {
    const role = await updateSecurity(req, 'roles.manage', async (db, actor) => {
      const { rows: [created] } = await db.query('INSERT INTO roles (code,name) VALUES ($1,$2) RETURNING *',
        [req.body.code, req.body.name.trim()])
      await audit(db, actor, 'roles.created', created.id, { code: created.code })
      return created
    })
    return reply.code(201).send(role)
  })

  app.put(admin + '/roles/:id/permisos', {
    preHandler: guard('roles.manage'), schema: { ...id, body: fields({ permissions: {
      type: 'array', uniqueItems: true, maxItems: 20, items: { type: 'string', enum: [...roleGrantable] },
    } }) },
  }, async (req, reply) => {
    await updateSecurity(req, 'roles.manage', async (db, actor) => {
      const { rows: [role] } = await db.query('SELECT code FROM roles WHERE id=$1', [req.params.id])
      if (!role) throw failure(404, 'Rol inexistente.')
      if (role.code === 'superadmin') throw failure(409, 'El superadministrador conserva todos los permisos.')
      const { rows } = await db.query('SELECT permission_code FROM role_permissions WHERE role_id=$1', [req.params.id])
      await db.query('DELETE FROM role_permissions WHERE role_id=$1', [req.params.id])
      await db.query('INSERT INTO role_permissions SELECT $1,unnest($2::text[])', [req.params.id, req.body.permissions])
      await audit(db, actor, 'roles.permissions.updated', req.params.id, {
        before: rows.map(row => row.permission_code), after: req.body.permissions,
      })
    })
    return reply.code(204).send()
  })

  app.get(admin + '/permisos', { preHandler: guard('roles.manage') }, async () =>
    (await pool.query('SELECT code FROM permissions ORDER BY code')).rows.map(({ code }) => ({
      code, assignable: roleGrantable.has(code),
    })))

  app.get(admin + '/auditoria', { preHandler: guard('audit.read'), schema: page }, async req =>
    (await pool.query(`
      SELECT log.id,log.actor_id,u.name AS actor_name,log.action,log.target_id,
             COALESCE(target_user.name,target_role.name) AS target_name,log.details,log.created_at
      FROM audit_logs log LEFT JOIN users u ON u.id=log.actor_id
      LEFT JOIN users target_user ON target_user.id=log.target_id
      LEFT JOIN roles target_role ON target_role.id=log.target_id
      ORDER BY log.created_at DESC,log.id DESC LIMIT $1 OFFSET $2
    `, [req.query.limit, req.query.offset])).rows)
}
