import Fastify from 'fastify'
import staticFiles from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import { mkdir, readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const catalog = JSON.parse(await readFile(resolve(root, 'catalog.json'), 'utf8'))
const dbPath = resolve(process.env.QUOTATIONS_DB || resolve(root, 'data/quotations.db'))
await mkdir(dirname(dbPath), { recursive:true, mode:0o700 })
process.umask(0o077)
const db = new DatabaseSync(dbPath)
db.exec(`
  CREATE TABLE IF NOT EXISTS quotation_requests (
    id TEXT PRIMARY KEY, service_id TEXT, customer_name TEXT NOT NULL,
    phone TEXT NOT NULL, email TEXT, requirements TEXT NOT NULL,
    quantity INTEGER CHECK (quantity > 0), status TEXT NOT NULL DEFAULT 'received',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`)
const insert = db.prepare('INSERT INTO quotation_requests (id,service_id,customer_name,phone,email,requirements,quantity) VALUES (?,?,?,?,?,?,?)')
const app = Fastify({ bodyLimit:16384 })
await app.register(rateLimit, { global:false })
await app.register(staticFiles, { root:resolve(root, 'dist') })

const stream = process.env.STREAM_URL || ''
if (stream) {
  const url = new URL(stream)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('STREAM_URL debe ser una URL pública HTTPS')
}

app.get('/api/radio', async () => ({streamUrl:stream}))
app.post('/api/cotizaciones', {
  config:{rateLimit:{max:8,timeWindow:'15 minutes'}},
  schema:{body:{type:'object',required:['name','phone','requirements'],properties:{
    service:{type:'string',maxLength:100},name:{type:'string',minLength:1,maxLength:150},
    phone:{type:'string',minLength:1,maxLength:30},email:{type:'string',maxLength:255},
    quantity:{type:'string',maxLength:10},requirements:{type:'string',minLength:1,maxLength:4000}
  }}}
}, async (req, reply) => {
  const {service='',name,phone,email='',quantity='',requirements} = req.body
  const validEmail = !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  const validQuantity = !quantity || (/^\d+$/.test(quantity) && Number(quantity)>0 && Number(quantity)<=2147483647)
  if (!name.trim() || phone.replace(/\D/g,'').length < 7 || !requirements.trim() ||
      !validEmail || !validQuantity || (service && !catalog.some(item => item.id === service))) {
    return reply.code(400).send({message:'Revisa el nombre, el teléfono y los detalles de tu solicitud.'})
  }
  const id = randomUUID()
  insert.run(id,service || null,name.trim(),phone.trim(),email.trim() || null,requirements.trim(),quantity ? Number(quantity) : null)
  return reply.code(201).send({id})
})
app.setErrorHandler((error, req, reply) => {
  if (error.validation) return reply.code(400).send({message:'Revisa los campos de la solicitud.'})
  if (error.statusCode === 429) return reply.code(429).send({message:'Espera un momento antes de enviar otra solicitud.'})
  return reply.code(error.statusCode || 500).send({message:'No se pudo completar la solicitud.'})
})
await app.listen({host:'0.0.0.0',port:Number(process.env.PORT || 3000)})
