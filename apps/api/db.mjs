export function databaseConfig() {
  const { PGHOST, PGUSER, PGPASSWORD, PGDATABASE } = process.env
  if (!PGHOST || !PGUSER || !PGPASSWORD || !PGDATABASE) {
    throw new Error('Configura PGHOST, PGUSER, PGPASSWORD y PGDATABASE.')
  }

  return {
    host: PGHOST,
    user: PGUSER,
    password: PGPASSWORD,
    database: PGDATABASE,
    connectionTimeoutMillis: 3000,
    keepAlive: true,
  }
}
