import { fileURLToPath } from 'node:url'
import { runner } from 'node-pg-migrate'
import { databaseConfig } from './db.mjs'

await runner({
  databaseUrl: databaseConfig(),
  dir: process.env.MIGRATIONS_DIR || fileURLToPath(new URL('./migrations', import.meta.url)),
  direction: 'up',
  migrationsTable: 'schema_migrations',
})
