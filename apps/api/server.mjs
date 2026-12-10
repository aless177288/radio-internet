import Fastify from 'fastify'
import pg from 'pg'
import { databaseConfig } from './db.mjs'

const db = new pg.Pool({
  ...databaseConfig(),
  max: 5,
  statement_timeout: 2500,
})
const app = Fastify({ logger: true })

db.on('error', error => app.log.warn({ code: error.code }, 'Idle database connection lost'))
app.addHook('onClose', async () => db.end())

app.get('/health/live', async () => ({ status: 'ok' }))
app.get('/health/ready', async (request, reply) => {
  try {
    const { rows } = await db.query('SELECT name FROM schema_migrations ORDER BY id DESC LIMIT 1')
    if (rows[0]?.name === '1765324800000_infrastructure') return { status: 'ready' }
    request.log.warn('Expected database migration is missing')
  } catch (error) {
    request.log.warn({ code: error.code }, 'Database readiness check failed')
  }
  return reply.code(503).send({ status: 'unavailable' })
})

await app.listen({ host: '0.0.0.0', port: 3000 })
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
