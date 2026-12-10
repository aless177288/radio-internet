import { randomUUID, createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, stat, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { audit, failure, transaction } from './security.mjs'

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

  async function upload(scope,userId,name,input) {
    if (!Buffer.isBuffer(input) || !input.length) throw failure(400,'Selecciona una imagen.')
    const originalName = name?.normalize().split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g,'').trim()
    if (!originalName || originalName.length > 255) throw failure(400,'El nombre del archivo no es válido.')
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
    const id = randomUUID()
    const key = id + '.webp'
    const filename = resolve(root,key)
    const file = await open(filename,'wx',0o600)
    try {
      try { await file.writeFile(image); await file.sync() } finally { await file.close() }
      const hash = createHash('sha256').update(image).digest('hex')
      await transaction(pool,async db => {
        await db.query(`
          INSERT INTO media_assets (id,scope,original_name,storage_key,mime_type,size_bytes,sha256,uploaded_by)
          VALUES ($1,$2,$3,$4,'image/webp',$5,$6,$7)
        `,[id,scope,originalName,key,image.length,hash,userId])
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
    if (!asset || !/^[0-9a-f-]{36}\.webp$/.test(asset.storage_key)) throw failure(404,'Imagen no disponible.')
    const filename = resolve(root,asset.storage_key)
    const info = await stat(filename).catch(error => {
      if (error.code === 'ENOENT') throw failure(404,'Imagen no disponible.')
      throw error
    })
    return reply.header('Cache-Control',cacheControl).header('X-Content-Type-Options','nosniff')
      .header('Content-Length',info.size).type(asset.mime_type).send(createReadStream(filename))
  }
  return { upload,send }
}
