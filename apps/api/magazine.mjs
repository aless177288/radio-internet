import { access } from './auth.mjs'
import { maxImageBytes } from './media.mjs'
import { audit, emailSchema, failure, fields, keyedDigest, normalizeEmail, securityConfig, transaction, uuid } from './security.mjs'

const root = '/api/v1/revista'
const admin = '/api/v1/admin/revista'
const categories = ['personajes','lugares','efemerides','fotografias']
const text = maxLength => ({ type:'string',maxLength })
const required = maxLength => ({ ...text(maxLength),pattern:'\\S' })
const slug = { ...text(100),pattern:'^[a-z0-9]+(-[a-z0-9]+)*$' }
const byId = { params:fields({ id:uuid }) }
const articleBody = fields({
  slug,title:required(150),category:{enum:categories},summary:required(500),body:required(8000),
  sourceUrl:text(2000),credit:text(250),
  photos:{type:'array',maxItems:20,uniqueItems:true,items:fields({id:uuid,alt:required(250)})},
})
const articleFields = 'a.id,a.slug,a.title,a.category,a.summary,a.published_at AS "publishedAt"'
const photoList = `COALESCE((SELECT json_agg(json_build_object('id',p.media_id,'alt',p.alt) ORDER BY p.position)
  FROM magazine_photos p WHERE p.article_id=a.id),'[]'::json) AS photos`
const coverFields = 'media_id AS "imageId",alt,credit'

function httpsLink(value) {
  if (!value.trim()) return ''
  try {
    const url = new URL(value.trim())
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* Fall through to validation error. */ }
  throw failure(400,'Usa un enlace HTTPS sin credenciales.')
}

async function checkPhotos(db,ids) {
  if (!ids.length) return
  const normalized = ids.map(value => value.toLowerCase())
  const used = await db.query("SELECT id FROM media_assets WHERE scope='magazine' AND id=ANY($1::uuid[])",[normalized])
  if (used.rowCount !== normalized.length) throw failure(400,'Selecciona fotos distintas cargadas en Revista.')
}

export async function enableMagazine(app,pool,guard,storage) {
  const manage = guard('magazine.manage')
  const {key} = securityConfig()

  function mutate(req,action,work) {
    return transaction(pool,async db => {
      const {user,tokenHash} = req.identity
      const session = await db.query(`SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE u.id=$1 AND s.token_hash=$2 AND u.active AND s.expires_at>now()`,[user.id,tokenHash])
      if (!session.rowCount) throw failure(401,'Inicia sesión.')
      const {permissions} = await access(db,user.id)
      if (!permissions.includes('magazine.manage')) throw failure(403,'Permiso insuficiente.')
      const publish = () => {
        if (!permissions.includes('magazine.publish')) throw failure(403,'Permiso insuficiente para publicar.')
      }
      const item = await work(db,publish)
      await audit(db,user.id,'magazine.' + action,item.id ?? null)
      return item
    })
  }

  app.get(root + '/portada',async () => (await pool.query('SELECT ' + coverFields + ' FROM magazine_cover')).rows[0])
  app.get(root + '/boletines',{ schema:{querystring:fields({
    q:text(100),category:{enum:categories},offset:{type:'integer',minimum:0,maximum:100000},
  },[])} },async req => {
    const {q='',category='',offset=0} = req.query
    const term = q.trim().replace(/[!%_]/g,'!$&')
    const {rows} = await pool.query(`
      SELECT ${articleFields},${photoList} FROM magazine_articles a
      WHERE a.published_at IS NOT NULL AND ($1='' OR a.category=$1)
        AND ($2='' OR translate(lower(concat_ws(' ',a.title,a.summary,a.body)),'áéíóúü','aeiouu')
          LIKE '%' || translate(lower($2),'áéíóúü','aeiouu') || '%' ESCAPE '!')
      ORDER BY a.published_at DESC,a.id LIMIT 25 OFFSET $3
    `,[category,term,offset])
    return { articles:rows.slice(0,24),next:rows.length > 24 }
  })
  app.get(root + '/boletines/:slug',{ schema:{params:fields({slug})} },async req => {
    const {rows:[article]} = await pool.query(`
      SELECT ${articleFields},a.body,a.credit,a.source_url AS "sourceUrl",${photoList}
      FROM magazine_articles a WHERE a.slug=$1 AND a.published_at IS NOT NULL`,[req.params.slug])
    if (!article) throw failure(404,'El boletín no está disponible.')
    return article
  })
  app.post(root + '/aportes',{ schema:{body:fields({
    name:required(120),email:emailSchema,story:required(4000),sourceUrl:text(2000),
  })} },async (req,reply) => {
    const {name,email,story,sourceUrl} = req.body
    const link = httpsLink(sourceUrl)
    const bucket = keyedDigest(key,'rate-limit','magazine-contribution:' + req.ip)
    await transaction(pool,async db => {
      const {rows:[limit]} = await db.query(`
        INSERT INTO auth_rate_limits(key,attempts,expires_at) VALUES ($1,1,now() + interval '1 hour')
        ON CONFLICT (key) DO UPDATE SET attempts=CASE WHEN auth_rate_limits.expires_at<=now() THEN 1
          ELSE LEAST(auth_rate_limits.attempts+1,1000) END,
        expires_at=CASE WHEN auth_rate_limits.expires_at<=now() THEN excluded.expires_at
          ELSE auth_rate_limits.expires_at END RETURNING attempts`,[bucket])
      if (limit.attempts > 6) throw failure(429,'Ya enviaste varios aportes. Intenta más tarde.')
      await db.query('INSERT INTO magazine_contributions(name,email,story,source_url) VALUES ($1,$2,$3,$4)',
        [name.trim(),normalizeEmail(email),story.trim(),link])
    })
    return reply.code(201).send({ received:true })
  })

  app.get(admin + '/boletines',{preHandler:manage},async () => (await pool.query(`
    SELECT ${articleFields},a.body,a.credit,a.source_url AS "sourceUrl",${photoList}
    FROM magazine_articles a ORDER BY a.published_at DESC NULLS FIRST,a.title`)).rows)

  const saveArticle = (req,articleId) => mutate(req,articleId ? 'article.updated' : 'article.created',async (db,publish) => {
    if (articleId) {
      const {rows:[prior]} = await db.query('SELECT published_at FROM magazine_articles WHERE id=$1 FOR UPDATE',[articleId])
      if (!prior) throw failure(404,'Boletín inexistente.')
      if (prior.published_at) publish()
    }
    const {slug:address,title,category,summary,body,sourceUrl,credit,photos} = req.body
    await checkPhotos(db,photos.map(photo => photo.id))
    const values = [address,title.trim(),category,summary.trim(),body.trim(),httpsLink(sourceUrl),credit.trim()]
    const {rows:[item]} = articleId
      ? await db.query(`UPDATE magazine_articles SET slug=$1,title=$2,category=$3,summary=$4,body=$5,source_url=$6,credit=$7
        WHERE id=$8 RETURNING id`,[...values,articleId])
      : await db.query(`INSERT INTO magazine_articles(slug,title,category,summary,body,source_url,credit)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,values)
    await db.query('DELETE FROM magazine_photos WHERE article_id=$1',[item.id])
    await db.query(`INSERT INTO magazine_photos(article_id,media_id,alt,position)
      SELECT $1,id,alt,ordinality FROM unnest($2::uuid[],$3::text[]) WITH ORDINALITY AS photos(id,alt,ordinality)`,
      [item.id,photos.map(photo => photo.id),photos.map(photo => photo.alt.trim())])
    return item
  })
  app.post(admin + '/boletines',{preHandler:manage,schema:{body:articleBody}},async (req,reply) =>
    reply.code(201).send(await saveArticle(req)))
  app.put(admin + '/boletines/:id',{preHandler:manage,schema:{...byId,body:articleBody}},req =>
    saveArticle(req,req.params.id))
  app.put(admin + '/boletines/:id/publicacion',{preHandler:manage,schema:{...byId,body:fields({published:{type:'boolean'}})}},
    req => mutate(req,'article.publication',async (db,publish) => {
      publish()
      const {rows:[item]} = await db.query(`UPDATE magazine_articles
        SET published_at=CASE WHEN $2 THEN COALESCE(published_at,now()) ELSE NULL END WHERE id=$1 RETURNING id`,
        [req.params.id,req.body.published])
      if (!item) throw failure(404,'Boletín inexistente.')
      return item
    }))

  app.put(admin + '/portada',{preHandler:manage,schema:{body:fields({
    imageId:{anyOf:[uuid,{type:'null'}]},alt:text(250),credit:text(250),
  })}},req => mutate(req,'cover.updated',async (db,publish) => {
    publish()
    const {imageId,alt,credit} = req.body
    if (imageId && !alt.trim()) throw failure(400,'Describe la fotografía.')
    await checkPhotos(db,imageId ? [imageId] : [])
    await db.query('UPDATE magazine_cover SET media_id=$1,alt=$2,credit=$3',[imageId,alt.trim(),credit.trim()])
    return { id:imageId }
  }))
  app.get(admin + '/aportes',{preHandler:manage},async () => (await pool.query(`
    SELECT id,name,email,story,source_url AS "sourceUrl",received_at AS "receivedAt"
    FROM magazine_contributions WHERE reviewed_at IS NULL ORDER BY received_at LIMIT 100`)).rows)
  app.put(admin + '/aportes/:id/revision',{preHandler:manage,schema:byId},req =>
    mutate(req,'contribution.reviewed',async db => {
      const {rows:[item]} = await db.query(`UPDATE magazine_contributions SET reviewed_at=COALESCE(reviewed_at,now())
        WHERE id=$1 RETURNING id`,[req.params.id])
      if (!item) throw failure(404,'Aporte inexistente.')
      return item
    }))

  app.get(admin + '/media/:id',{preHandler:manage,schema:byId},async (req,reply) => {
    const {rows:[asset]} = await pool.query("SELECT storage_key,mime_type FROM media_assets WHERE id=$1 AND scope='magazine'",[req.params.id])
    return storage.send(asset,reply)
  })
  await app.register(async uploads => {
    uploads.addContentTypeParser('application/octet-stream',{parseAs:'buffer',bodyLimit:maxImageBytes},
      (_request,body,done) => done(null,body))
    let pending = 0
    uploads.post(admin + '/media',{onRequest:manage,bodyLimit:maxImageBytes,schema:{querystring:fields({filename:required(255)})}},
      async (req,reply) => {
        if (pending >= 2) throw failure(429,'Hay imágenes procesándose. Intenta de nuevo.')
        pending += 1
        try {
          return reply.code(201).send(await storage.upload('magazine',req.identity.user.id,req.query.filename,req.body))
        } finally { pending -= 1 }
      })
  })
}
