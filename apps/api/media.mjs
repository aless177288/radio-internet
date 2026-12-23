import { randomUUID, createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { access, mkdir, open, stat, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { parseGpx } from './gpx.mjs'
import { audit, failure, fields, transaction, uuid } from './security.mjs'

export const maxImageBytes = 8 * 1024 * 1024
const pngSignature = Buffer.from('89504e470d0a1a0a','hex')
const jpegSignature = Buffer.from('ffd8ff','hex')
function imageFormat(input) {
  if (input.subarray(0,8).equals(pngSignature)) return 'png'
  if (input.subarray(0,3).equals(jpegSignature)) return 'jpeg'
  if (input.toString('ascii',0,4) === 'RIFF' && input.toString('ascii',8,12) === 'WEBP') return 'webp'
  throw failure(415,'Usa una imagen JPEG, PNG o WebP sin animación.')
}
const cacheControl = 'private, no-store'

export async function diskMedia(pool) {
  const root = resolve(process.env.MEDIA_ROOT || '/var/lib/sitreradio/media')
  await mkdir(root,{ recursive:true,mode:0o700 })
  await access(root,constants.R_OK | constants.W_OK | constants.X_OK)

  function validName(name) {
    const originalName = name?.normalize().split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'').trim()
    if (!originalName || originalName.length > 255) throw failure(400,'El nombre del archivo no es válido.')
    return originalName
  }

  async function upload(scope,userId,name,input) {
    if (!Buffer.isBuffer(input) || !input.length) throw failure(400,'Selecciona una imagen.')
    const originalName = validName(name)
    const format = imageFormat(input)
    let image
    try {
      const pipeline = sharp(input,{ limitInputPixels:20000000,failOn:'warning' })
      const meta = await pipeline.metadata()
      if (meta.format !== format || (meta.pages || 1) > 1) {
        throw failure(415,'Usa una imagen JPEG, PNG o WebP sin animación.')
      }
      image = await pipeline.rotate().resize({ width:1800,height:1800,fit:'inside',withoutEnlargement:true })
        .webp({ quality:85 }).toBuffer()
    } catch (error) {
      if (error.statusCode) throw error
      throw failure(415,'El archivo no se pudo leer como imagen o supera 20 megapíxeles.')
    }
    return persist(scope,userId,originalName,image,'webp','image/webp')
  }

  async function uploadGpx(scope,userId,name,input) {
    if (!Buffer.isBuffer(input) || !input.length) throw failure(400,'Selecciona un archivo GPX.')
    const originalName = validName(name)
    const { data,segments } = parseGpx(input)
    return persist(scope,userId,originalName,data,'gpx','application/gpx+xml',{ segments })
  }

  async function persist(scope,userId,originalName,data,extension,mimeType,metadata = {}) {
    const id = randomUUID()
    const key = id + '.' + extension
    const filename = resolve(root,key)
    const file = await open(filename,'wx',0o600)
    try {
      try { await file.writeFile(data); await file.sync() } finally { await file.close() }
      const hash = createHash('sha256').update(data).digest('hex')
      await transaction(pool,async db => {
        await db.query(`
          INSERT INTO media_assets (id,scope,original_name,storage_key,mime_type,size_bytes,sha256,uploaded_by,metadata)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        `,[id,scope,originalName,key,mimeType,data.length,hash,userId,metadata])
        await audit(db,userId,scope + '.media.uploaded',id)
      })
      return { id,name:originalName }
    } catch (error) {
      // An ambiguous COMMIT must not leave a database row pointing at a deleted file.
      try {
        if (!(await pool.query('SELECT 1 FROM media_assets WHERE id=$1',[id])).rowCount) await unlink(filename)
      } catch { /* Keep a possible orphan for maintenance. */ }
      throw error
    }
  }

  async function send(asset,reply) {
    if (!asset || !/^[0-9a-f-]{36}\.(?:webp|gpx)$/.test(asset.storage_key)) throw failure(404,'Archivo no disponible.')
    const filename = resolve(root,asset.storage_key)
    const info = await stat(filename).catch(error => {
      if (error.code === 'ENOENT') throw failure(404,'Archivo no disponible.')
      throw error
    })
    if (asset.mime_type === 'application/gpx+xml') reply.header('Content-Disposition','attachment; filename="ruta.gpx"')
    return reply.header('Cache-Control',cacheControl).header('X-Content-Type-Options','nosniff')
      .header('Content-Length',info.size).type(asset.mime_type).send(createReadStream(filename))
  }
  return { upload,uploadGpx,send }
}

export function enablePublicMedia(app,pool,storage) {
  app.get('/api/v1/media/:id',{ schema:{ params:fields({ id:uuid }) } },async (req,reply) => {
    const { rows:[asset] } = await pool.query(`
      SELECT m.storage_key,m.mime_type FROM media_assets m WHERE m.id=$1 AND (
        (m.scope='magazine' AND (EXISTS (SELECT 1 FROM magazine_cover c WHERE c.media_id=m.id)
          OR EXISTS (SELECT 1 FROM magazine_photos p JOIN magazine_articles a ON a.id=p.article_id
            WHERE p.media_id=m.id AND a.published_at IS NOT NULL)))
        OR (m.visibility='public' AND (
          m.scope='printing'
          OR (m.scope='radio' AND EXISTS (
            SELECT 1 FROM radio_presenters p WHERE p.published AND p.photo_id=m.id
          ))
          OR (m.scope='cycling' AND EXISTS (
            SELECT 1 FROM cycling_events e WHERE e.published AND e.starts_at > now()
            AND (e.route_id=m.id OR e.poster_id=m.id OR EXISTS (
              SELECT 1 FROM event_gallery g WHERE g.event_id=e.id AND g.media_id=m.id
            ))
          ))
        ))
      )
    `,[req.params.id])
    return storage.send(asset,reply)
  })
}
