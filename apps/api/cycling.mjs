import { Temporal } from '@js-temporal/polyfill'
import { access } from './auth.mjs'
import { maxImageBytes } from './media.mjs'
import { audit, emailSchema, failure, fields, normalizeEmail, transaction, uuid } from './security.mjs'

const root = '/api/v1/ciclismo'
const admin = '/api/v1/admin/ciclismo'
const text = maxLength => ({type:'string',maxLength})
const requiredText = maxLength => ({ ...text(maxLength),pattern:'\\S' })
const optional = value => ({ anyOf:[value,{ type:'null' }] })
const id = { params:fields({ id:uuid }) }
const eventBody = fields({
  title:requiredText(150),description:text(3000),
  startsLocal:{ type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$' },
  meetingName:requiredText(180),meetingAddress:requiredText(400),
  latitude:optional({type:'number',minimum:-90,maximum:90}),
  longitude:optional({type:'number',minimum:-180,maximum:180}),
  destination:text(250),distanceKm:optional({type:'number',minimum:0.01,maximum:99999.99}),
  difficulty:optional({enum:['easy','intermediate','advanced']}),routeUrl:text(2000),
  routeId:optional(uuid),posterId:optional(uuid),posterAlt:text(250),
  organizer:requiredText(150),contactEmail:{anyOf:[emailSchema,{const:''}]},
  contactPhone:{type:'string',maxLength:30,pattern:'^(?:|\\+?[0-9][0-9 ()-]{5,29})$'},
  gallery:{type:'array',maxItems:20,items:fields({id:uuid,alt:requiredText(250)})},
})
const columns = [
  'title','description','starts_at','meeting_name','meeting_address','latitude','longitude','destination',
  'distance_km','difficulty','route_url','route_id','poster_id','poster_alt','organizer','contact_email','contact_phone',
]
const upcoming = 'e.published AND e.starts_at > now()'
const eventColumns = `e.id,e.title,e.description,e.starts_at AS "startsAt",
  e.meeting_name AS "meetingName",e.meeting_address AS "meetingAddress",e.latitude,e.longitude,
  e.destination,e.distance_km::double precision AS "distanceKm",e.difficulty,e.route_url AS "routeUrl",
  e.route_id AS "routeId",e.poster_id AS "posterId",e.poster_alt AS "posterAlt",e.organizer,
  e.contact_email AS "contactEmail",e.contact_phone AS "contactPhone"`
const gallery = `COALESCE((SELECT json_agg(json_build_object('id',g.media_id,'alt',g.alt) ORDER BY g.sort_order)
  FROM event_gallery g WHERE g.event_id=e.id),'[]'::json) AS gallery`

async function timezone(db) {
  return (await db.query('SELECT timezone FROM app_settings WHERE singleton')).rows[0].timezone
}

function localTime(value,zone) {
  return Temporal.Instant.from(value.toISOString()).toZonedDateTimeISO(zone)
    .toPlainDateTime().toString({ smallestUnit:'minute' })
}

function toInstant(value,zone,prior) {
  if (prior && value === localTime(prior,zone)) return prior.toISOString()
  try {
    const instant = Temporal.PlainDateTime.from(value).toZonedDateTime(zone,{disambiguation:'reject'})
    if (instant.year < 1900 || instant.year > 9999) throw new RangeError()
    return instant.toInstant().toString()
  } catch {
    throw failure(400,'La fecha y hora deben existir y ser inequívocas en la zona horaria del portal.')
  }
}

function httpsLink(value) {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* The public-link error follows. */ }
  throw failure(400,'El enlace de la ruta debe ser una URL HTTPS sin credenciales.')
}

function mapConfig() {
  const tileUrl = process.env.CYCLING_TILE_URL || ''
  const attribution = process.env.CYCLING_TILE_ATTRIBUTION || ''
  if (!tileUrl && !attribution) return null
  const url = new URL(tileUrl.replace(/\{[zxy]\}/g,'0'))
  if (!['{z}','{x}','{y}'].every(token => tileUrl.includes(token)) ||
      !attribution.trim() || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Configura una plantilla HTTPS de mapa con z, x, y y una atribución.')
  }
  return { tileUrl,attribution }
}

async function validateMedia(db,data) {
  const imageIds = [...new Set([data.posterId,...data.gallery.map(item => item.id)].filter(Boolean).map(idValue => idValue.toLowerCase()))]
  if (new Set(data.gallery.map(item => item.id.toLowerCase())).size !== data.gallery.length) {
    throw failure(400,'Cada foto puede aparecer una sola vez en la galería.')
  }
  const ids = [...imageIds,...(data.routeId ? [data.routeId] : [])]
  if (!ids.length) return
  const { rows } = await db.query("SELECT id,mime_type FROM media_assets WHERE scope='cycling' AND id=ANY($1::uuid[])",[ids])
  const types = new Map(rows.map(row => [row.id,row.mime_type]))
  if (imageIds.some(idValue => types.get(idValue) !== 'image/webp') ||
      (data.routeId && types.get(data.routeId.toLowerCase()) !== 'application/gpx+xml')) {
    throw failure(400,'Selecciona fotos y un GPX cargados en Ciclismo.')
  }
}

async function saveEvent(db,data,eventId) {
  if ((data.latitude === null) !== (data.longitude === null)) throw failure(400,'Indica ambas coordenadas del punto de reunión.')
  if (!data.contactEmail && !data.contactPhone) throw failure(400,'Indica un correo o teléfono del organizador.')
  if (data.contactPhone && data.contactPhone.replace(/\D/g,'').length < 7) throw failure(400,'Introduce un teléfono válido.')
  if (data.posterId && !data.posterAlt.trim()) throw failure(400,'Describe el cartel del paseo.')
  await validateMedia(db,data)

  const { rows:[existing] } = eventId ? await db.query(
    'SELECT starts_at,published FROM cycling_events WHERE id=$1 FOR UPDATE',[eventId]
  ) : {rows:[]}
  if (eventId && !existing) throw failure(404,'Paseo inexistente.')
  const startsAt = toInstant(data.startsLocal,await timezone(db),existing?.starts_at)
  if (existing?.published && Date.parse(startsAt) <= Date.now() && Date.parse(startsAt) !== existing.starts_at.getTime()) {
    throw failure(409,'Un paseo publicado debe conservar una fecha futura para cambiar su hora.')
  }
  const values = [
    data.title.trim(),data.description.trim(),startsAt,data.meetingName.trim(),data.meetingAddress.trim(),
    data.latitude,data.longitude,data.destination.trim(),data.distanceKm,data.difficulty,httpsLink(data.routeUrl),
    data.routeId,data.posterId,data.posterAlt.trim(),data.organizer.trim(),normalizeEmail(data.contactEmail),data.contactPhone.trim(),
  ]
  const bindings = values.map((_,index) => '$' + (index + 1))
  const { rows:[item] } = eventId
    ? await db.query(`UPDATE cycling_events SET ${columns.map((column,index) => column + '=' + bindings[index]).join(',')}
        WHERE id=$${values.length + 1} RETURNING id`,[...values,eventId])
    : await db.query(`INSERT INTO cycling_events (${columns.join(',')}) VALUES (${bindings.join(',')}) RETURNING id`,values)

  await db.query('DELETE FROM event_gallery WHERE event_id=$1',[item.id])
  await db.query(`
    INSERT INTO event_gallery(event_id,media_id,sort_order,alt)
    SELECT $1,g.media_id,(g.position-1)::smallint,g.alt
    FROM unnest($2::uuid[],$3::text[]) WITH ORDINALITY AS g(media_id,alt,position)
  `,[item.id,data.gallery.map(image => image.id),data.gallery.map(image => image.alt.trim())])
  return item
}

async function syncMedia(db) {
  await db.query(`
    WITH used AS (
      SELECT e.route_id AS id FROM cycling_events e WHERE ${upcoming} AND e.route_id IS NOT NULL
      UNION SELECT e.poster_id FROM cycling_events e WHERE ${upcoming} AND e.poster_id IS NOT NULL
      UNION SELECT g.media_id FROM event_gallery g JOIN cycling_events e ON e.id=g.event_id WHERE ${upcoming}
    ), visibility AS (
      SELECT m.id,CASE WHEN u.id IS NULL THEN 'private' ELSE 'public' END AS state
      FROM media_assets m LEFT JOIN used u ON u.id=m.id WHERE m.scope='cycling'
    )
    UPDATE media_assets m SET visibility=v.state FROM visibility v WHERE m.id=v.id AND m.visibility<>v.state
  `)
}

export async function enableCycling(app,pool,guard,storage) {
  const tiles = mapConfig()
  const manage = guard('cycling.manage')
  function mutate(req,action,work,publication = false) {
    return transaction(pool,async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext('sitreradio.cycling'))")
      const {user,tokenHash} = req.identity
      const check = await db.query(`
        SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$1 AND u.id=$2 AND u.active AND s.expires_at>now()
      `,[tokenHash,user.id])
      if (!check.rowCount) throw failure(401,'Inicia sesión.')
      const {permissions} = await access(db,user.id)
      if (!permissions.includes('cycling.manage') || (publication && !permissions.includes('cycling.publish'))) {
        throw failure(403,'Permiso insuficiente.')
      }
      const item = await work(db)
      await syncMedia(db)
      await audit(db,user.id,'cycling.' + action,item.id,item.audit || {})
      return { id:item.id }
    })
  }

  app.get(root + '/paseos',async () => {
    const result = await pool.query(`
      SELECT e.id,e.title,e.description,e.starts_at AS "startsAt",e.meeting_name AS "meetingName",
        e.destination,e.distance_km::double precision AS "distanceKm",e.difficulty,
        e.poster_id AS "posterId",e.poster_alt AS "posterAlt" FROM cycling_events e
      WHERE ${upcoming} ORDER BY e.starts_at,e.id
    `)
    return { timezone:await timezone(pool),events:result.rows }
  })
  app.get(root + '/paseos/:id',{ schema:id },async req => {
    const {rows:[event]} = await pool.query(`
      SELECT ${eventColumns},${gallery},route.metadata->'segments' AS segments
      FROM cycling_events e LEFT JOIN media_assets route ON route.id=e.route_id
      WHERE e.id=$1 AND ${upcoming}
    `,[req.params.id])
    if (!event) throw failure(404,'Paseo no disponible.')
    return { timezone:await timezone(pool),event,tiles }
  })
  app.get(admin + '/paseos',{ preHandler:manage },async () => {
    const zone = await timezone(pool)
    const {rows} = await pool.query(`
      SELECT ${eventColumns},${gallery},e.published,e.starts_at<=now() AS past
      FROM cycling_events e ORDER BY e.starts_at DESC,e.id
    `)
    return { timezone:zone,events:rows.map(event => ({ ...event,startsLocal:localTime(event.startsAt,zone) })) }
  })
  app.post(admin + '/paseos',{ preHandler:manage,schema:{ body:eventBody } },async (req,reply) =>
    reply.code(201).send(await mutate(req,'event.created',db => saveEvent(db,req.body))))
  app.put(admin + '/paseos/:id',{ preHandler:manage,schema:{ ...id,body:eventBody } },async req =>
    mutate(req,'event.updated',db => saveEvent(db,req.body,req.params.id)))
  app.put(admin + '/paseos/:id/publicacion',{ preHandler:manage,schema:{
    ...id,body:fields({ published:{type:'boolean'} }),
  } },async req => mutate(req,'event.publication',async db => {
    const {rows:[existing]} = await db.query('SELECT starts_at<=now() AS past FROM cycling_events WHERE id=$1',[req.params.id])
    if (!existing) throw failure(404,'Paseo inexistente.')
    if (existing.past && req.body.published) throw failure(409,'Solo se pueden publicar próximos paseos.')
    const {rows:[item]} = await db.query('UPDATE cycling_events SET published=$2 WHERE id=$1 RETURNING id',
      [req.params.id,req.body.published])
    return { ...item,audit:req.body }
  },true))
  app.delete(admin + '/paseos/:id',{ preHandler:manage,schema:id },async (req,reply) => {
    await mutate(req,'event.deleted',async db => {
      const {rows:[item]} = await db.query('DELETE FROM cycling_events WHERE id=$1 RETURNING id,title,published',[req.params.id])
      if (!item) throw failure(404,'Paseo inexistente.')
      return { id:item.id,audit:{ title:item.title } }
    },true)
    return reply.code(204).send()
  })

  app.get(admin + '/media/:id',{ preHandler:manage,schema:id },async (req,reply) => {
    const {rows:[asset]} = await pool.query("SELECT storage_key,mime_type FROM media_assets WHERE id=$1 AND scope='cycling'",
      [req.params.id])
    return storage.send(asset,reply)
  })
  await app.register(async uploads => {
    const gpxBytes = 1024 * 1024
    uploads.addContentTypeParser('application/octet-stream',{ parseAs:'buffer',bodyLimit:maxImageBytes },
      (_request,body,done) => done(null,body))
    let pending = 0
    for (const [kind,limit,handler] of [
      ['media',maxImageBytes,storage.upload],['gpx',gpxBytes,storage.uploadGpx],
    ]) uploads.post(admin + '/' + kind,{ onRequest:manage,bodyLimit:limit,schema:{
      querystring:fields({ filename:{ ...text(255),minLength:1 } }),
    } },async (req,reply) => {
      if (pending >= 2) throw failure(429,'Hay archivos procesándose. Intenta de nuevo.')
      pending += 1
      try {
        return reply.code(201).send(await handler('cycling',req.identity.user.id,req.query.filename,req.body))
      } finally { pending -= 1 }
    })
  })
}
