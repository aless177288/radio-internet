import Fastify from 'fastify'
import pg from 'pg'
import { enableChat } from './chat.mjs'
import { enableAuth } from './auth.mjs'
import { enableAuthorization } from './authorization.mjs'
import { enableCycling } from './cycling.mjs'
import { enableMagazine } from './magazine.mjs'
import { diskMedia, enablePublicMedia } from './media.mjs'
import { enablePrinting } from './printing.mjs'
import { enableRadio } from './radio.mjs'
import { databaseConfig } from './db.mjs'

const db = new pg.Pool({
  ...databaseConfig(),
  max: 5,
  statement_timeout: 2500,
})
const app = Fastify({ logger: true, trustProxy: 1, bodyLimit: 16384 })

db.on('error', error => app.log.warn({ code: error.code }, 'Idle database connection lost'))
app.addHook('onClose', async () => db.end())

app.setErrorHandler((error, request, reply) => {
  if (error.validation) return reply.code(400).send({ message: 'Revisa los campos enviados.' })
  if (error.code === '23505') return reply.code(409).send({ message: 'El valor ya existe.' })
  const status = error.statusCode
  if (status >= 400 && status < 500) return reply.code(status).send({ message: error.message })
  if (status === 503) return reply.code(503).send({ message: error.message })
  request.log.error({ code: error.code, name: error.name }, 'Request failed')
  return reply.code(500).send({ message: 'No se pudo completar la operación.' })
})
const guard = await enableAuth(app, db)
enableAuthorization(app, db, guard)
const storage = await diskMedia(db)
enablePublicMedia(app, db, storage)
await enableRadio(app, db, guard, storage)
enableChat(app, db, guard)
await enablePrinting(app, db, guard, storage)
await enableCycling(app, db, guard, storage)
await enableMagazine(app, db, guard, storage)

app.get('/health/live', async () => ({ status: 'ok' }))
app.get('/health/ready', async (request, reply) => {
  try {
    const { rows } = await db.query('SELECT name FROM schema_migrations ORDER BY id DESC LIMIT 1')
    if (rows[0]?.name === '1766016000000_radio_presenter_media') return { status: 'ready' }
    request.log.warn('Expected database migration is missing')
  } catch (error) {
    request.log.warn({ code: error.code }, 'Database readiness check failed')
  }
  return reply.code(503).send({ status: 'unavailable' })
})

await app.listen({ host: '0.0.0.0', port: Number(process.env.API_PORT || 3000) })
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    try {
      await app.close()
    } catch (error) {
      app.log.error(error)
      process.exitCode = 1
    }
  })
}
