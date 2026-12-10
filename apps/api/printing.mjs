import { access } from './auth.mjs'
import { diskMedia, maxImageBytes } from './media.mjs'
import { audit, emailSchema, failure, fields, normalizeEmail, transaction, uuid } from './security.mjs'

const publicRoot = '/api/v1/impresos'
const adminRoot = '/api/v1/admin/impresos'
const id = { params:fields({ id:uuid }) }
const text = maxLength => ({ type:'string',maxLength })
const name = { ...text(150),minLength:1,pattern:'\\S' }
const optionalId = { anyOf:[uuid,{ type:'null' }] }
const base = { name,description:text(3000),sortOrder:{ type:'integer',minimum:0,maximum:100000 } }

async function profile(db) {
  return (await db.query(`SELECT name,description,contact_email AS "contactEmail",contact_phone AS "contactPhone"
    FROM printing_profile WHERE singleton`)).rows[0]
}
const selectCategory = 'id,name,description,sort_order AS "sortOrder",published'
const selectService = `s.id,s.name,s.description,s.sort_order AS "sortOrder",s.published,s.category_id AS "categoryId",
  s.image_id AS "imageId",s.image_alt AS "imageAlt",c.published AS "categoryPublished"`
const alongsideCategory = 'LEFT JOIN printing_categories c ON c.id=s.category_id'
const visibleService = 's.published AND (s.category_id IS NULL OR c.published)'
const collections = {
  categorias:{
    table:'printing_categories', fields:base,
    select:published => `SELECT ${selectCategory} FROM printing_categories ${published ? 'WHERE published' : ''}
      ORDER BY sort_order,name,id`,
    columns:['name','description','sort_order'],
    values:data => [data.name.trim(),data.description.trim(),data.sortOrder],
  },
  servicios:{
    table:'printing_services', fields:{ ...base,categoryId:optionalId,imageId:optionalId,imageAlt:text(250) },
    select:published => `SELECT ${selectService} FROM printing_services s ${alongsideCategory}
      ${published ? 'WHERE ' + visibleService : ''}
      ORDER BY s.sort_order,s.name,s.id`,
    columns:['name','description','sort_order','category_id','image_id','image_alt'],
    values:data => [data.name.trim(),data.description.trim(),data.sortOrder,data.categoryId,data.imageId,data.imageAlt.trim()],
  },
  portafolio:{
    table:'portfolio_projects', fields:{ ...base,images:{ type:'array',maxItems:20,items:fields({ id:uuid,alt:{ ...text(250),pattern:'\\S' } }) } },
    select:published => `SELECT p.id,p.name,p.description,p.published,p.sort_order AS "sortOrder",
      COALESCE((SELECT json_agg(json_build_object('id',i.media_id,'alt',i.alt) ORDER BY i.sort_order)
        FROM portfolio_images i WHERE i.project_id=p.id),'[]'::json) AS images
      FROM portfolio_projects p ${published ? 'WHERE p.published' : ''} ORDER BY p.sort_order,p.name,p.id`,
    columns:['name','description','sort_order'],
    values:data => [data.name.trim(),data.description.trim(),data.sortOrder],
  },
}

async function assertImages(db, ids) {
  if (!ids.length) return
  const normalized = new Set(ids.map(item => item.toLowerCase()))
  if (normalized.size !== ids.length) throw failure(400,'Cada imagen debe aparecer una sola vez en el proyecto.')
  const result = await db.query("SELECT id FROM media_assets WHERE scope='printing' AND id=ANY($1::uuid[])",[ids])
  if (result.rowCount !== normalized.size) throw failure(400,'Selecciona imágenes cargadas en Impresos.')
}

async function validate(db,key,data) {
  if (key === 'servicios') {
    if (data.categoryId && !(await db.query('SELECT 1 FROM printing_categories WHERE id=$1',[data.categoryId])).rowCount) {
      throw failure(400,'Selecciona una categoría existente.')
    }
    if (data.imageId && !data.imageAlt.trim()) throw failure(400,'Describe la imagen del servicio.')
    await assertImages(db,data.imageId ? [data.imageId] : [])
  }
  if (key === 'portafolio') await assertImages(db,data.images.map(image => image.id))
}

async function writeItem(db,key,collection,data,itemId) {
  await validate(db,key,data)
  const values = collection.values(data)
  const bindings = values.map((_,index) => '$' + (index + 1))
  const { rows:[item] } = itemId
    ? await db.query(`UPDATE ${collection.table}
      SET ${collection.columns.map((column,index) => column + '=' + bindings[index]).join(',')}
      WHERE id=$${values.length+1} RETURNING id`,[...values,itemId])
    : await db.query(`INSERT INTO ${collection.table} (${collection.columns.join(',')})
      VALUES (${bindings.join(',')}) RETURNING id`,values)
  if (!item) throw failure(404,'Contenido inexistente.')
  if (key === 'portafolio') {
    await db.query('DELETE FROM portfolio_images WHERE project_id=$1',[item.id])
    await db.query(`
      INSERT INTO portfolio_images (project_id,media_id,sort_order,alt)
      SELECT $1, x.media_id, (x.position-1)::smallint, x.alt
      FROM unnest($2::uuid[],$3::text[]) WITH ORDINALITY AS x(media_id,alt,position)
    `,[item.id,data.images.map(image => image.id),data.images.map(image => image.alt.trim())])
  }
  return item
}

async function syncVisibility(db) {
  await db.query(`
    WITH published_images AS (
      SELECT s.image_id AS id FROM printing_services s ${alongsideCategory}
      WHERE ${visibleService} AND s.image_id IS NOT NULL
      UNION
      SELECT i.media_id FROM portfolio_images i JOIN portfolio_projects p ON p.id=i.project_id WHERE p.published
    ), visibility AS (
      SELECT m.id, CASE WHEN p.id IS NULL THEN 'private' ELSE 'public' END AS state
      FROM media_assets m LEFT JOIN published_images p ON p.id=m.id WHERE m.scope='printing'
    )
    UPDATE media_assets m SET visibility=v.state FROM visibility v
    WHERE m.id=v.id AND m.visibility<>v.state
  `)
}

export async function enablePrinting(app,pool,guard) {
  const storage = await diskMedia(pool)
  const manage = guard('printing.manage')
  function write(req,action,work,{ publish = false, media = false } = {}) {
    return transaction(pool,async db => {
      await db.query('SELECT singleton FROM printing_profile WHERE singleton FOR UPDATE')
      const { user,tokenHash } = req.identity
      const authenticated = await db.query(`
        SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$1 AND s.user_id=$2 AND s.expires_at>now() AND u.active
      `,[tokenHash,user.id])
      if (!authenticated.rowCount) throw failure(401,'Inicia sesión.')
      const { permissions } = await access(db,user.id)
      if (!permissions.includes('printing.manage') || (publish && !permissions.includes('printing.publish'))) {
        throw failure(403,'Permiso insuficiente.')
      }
      const result = await work(db)
      if (media) await syncVisibility(db)
      await audit(db,user.id,'printing.' + action,result?.id || null,publish ? req.body : {})
      return result
    })
  }

  app.get(publicRoot, async () => transaction(pool,async db => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const result = { profile:await profile(db) }
    for (const [key,collection] of Object.entries(collections)) {
      result[key] = (await db.query(collection.select(true))).rows
    }
    return result
  }))
  app.get('/api/v1/media/:id',{ schema:id },async (req,reply) => {
    const { rows:[asset] } = await pool.query(`
      SELECT storage_key,mime_type FROM media_assets WHERE id=$1 AND visibility='public'
    `,[req.params.id])
    return storage.send(asset,reply)
  })

  app.get(adminRoot + '/contacto',{ preHandler:manage },async () => profile(pool))
  app.put(adminRoot + '/contacto',{ preHandler:manage,schema:{ body:fields({
    name,description:text(3000),contactEmail:{anyOf:[emailSchema,{const:''}]},
    contactPhone:{type:'string',maxLength:30,pattern:'^(?:|\\+?[0-9][0-9 ()-]{5,29})$'},
  }) } },async req => write(req,'contact.updated',async db => {
    const { name:businessName,description,contactEmail,contactPhone } = req.body
    if (contactPhone && contactPhone.replace(/\D/g,'').length < 7) throw failure(400,'Introduce un teléfono válido.')
    await db.query(`
      UPDATE printing_profile SET name=$1,description=$2,contact_email=$3,contact_phone=$4 WHERE singleton
    `,[businessName.trim(),description.trim(),normalizeEmail(contactEmail),contactPhone.trim()])
    return { status:'ok' }
  }))

  for (const [key,collection] of Object.entries(collections)) {
    const path = '/' + key
    const body = fields(collection.fields)
    app.get(publicRoot + path,async () => (await pool.query(collection.select(true))).rows)
    app.get(adminRoot + path,{ preHandler:manage },async () => (await pool.query(collection.select(false))).rows)
    app.post(adminRoot + path,{ preHandler:manage,schema:{ body } },async (req,reply) =>
      reply.code(201).send(await write(req,key + '.created',db => writeItem(db,key,collection,req.body),{ media:true })))
    app.put(adminRoot + path + '/:id',{ preHandler:manage,schema:{ ...id,body } },async req =>
      write(req,key + '.updated',db => writeItem(db,key,collection,req.body,req.params.id),{ media:true }))
    app.put(adminRoot + path + '/:id/publicacion',{ preHandler:manage,schema:{
      ...id,body:fields({ published:{ type:'boolean' } }),
    } },async req => write(req,key + '.publication',async db => {
      const { rows:[item] } = await db.query(`
        UPDATE ${collection.table} SET published=$2 WHERE id=$1 RETURNING id
      `,[req.params.id,req.body.published])
      if (!item) throw failure(404,'Contenido inexistente.')
      return item
    },{ publish:true,media:true }))
  }

  app.get(adminRoot + '/media/:id',{ preHandler:manage,schema:id },async (req,reply) => {
    const { rows:[asset] } = await pool.query(`
      SELECT storage_key,mime_type FROM media_assets WHERE id=$1 AND scope='printing'
    `,[req.params.id])
    return storage.send(asset,reply)
  })
  await app.register(async uploads => {
    uploads.addContentTypeParser('application/octet-stream',{ parseAs:'buffer',bodyLimit:maxImageBytes },
      (_request,body,done) => done(null,body))
    let processing = 0
    uploads.post(adminRoot + '/media',{ onRequest:manage,bodyLimit:maxImageBytes,schema:{
      querystring:fields({ filename:{ ...text(255),minLength:1 } }),
    } },async (req,reply) => {
      if (processing >= 2) throw failure(429,'Hay imágenes procesándose. Intenta de nuevo.')
      processing += 1
      try {
        return reply.code(201).send(await storage.upload('printing',req.identity.user.id,req.query.filename,req.body))
      } finally { processing -= 1 }
    })
  })
}
