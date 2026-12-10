import pg from 'pg'
import { databaseConfig } from './db.mjs'
import { audit, normalizeEmail, passwordHash, transaction } from './security.mjs'
import { lockIdentity } from './authorization.mjs'

const [emailArgument, name] = process.argv.slice(2)
const email = normalizeEmail(emailArgument || '')
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !name?.trim() || name.length > 150 || process.stdin.isTTY) {
  console.error('Uso: contraseña por stdin | node bootstrap-admin.mjs correo nombre')
  process.exit(1)
}
let password = ''
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) {
  password += chunk
  if (password.length > 130) break
}
password = password.replace(/\r?\n$/, '')
if (password.length < 12 || password.length > 128 || /[\r\n]/.test(password)) {
  console.error('La contraseña debe tener entre 12 y 128 caracteres.')
  process.exit(1)
}

const pool = new pg.Pool(databaseConfig())
try {
  const hashed = await passwordHash(password)
  await transaction(pool, async db => {
    await lockIdentity(db)
    if ((await db.query('SELECT 1 FROM users LIMIT 1')).rowCount) {
      throw new Error('Ya existe un usuario. El comando inicial solo puede utilizarse una vez.')
    }
    const { rows: [user] } = await db.query('INSERT INTO users(name,email,password_hash) VALUES ($1,$2,$3) RETURNING id',
      [name.trim(), email, hashed])
    const granted = await db.query("INSERT INTO user_roles SELECT $1,id FROM roles WHERE code='superadmin'", [user.id])
    if (!granted.rowCount) throw new Error('Falta la migración de autenticación.')
    await audit(db, user.id, 'users.bootstrap', user.id)
  })
  console.log('Superadministrador inicial creado.')
} catch (error) {
  console.error(error.code ? 'No se pudo crear el superadministrador. Comprueba la base y las migraciones.' : error.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
