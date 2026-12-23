import { access } from './auth.mjs'
import { maxImageBytes } from './media.mjs'
import { applies, checkExceptions, dayNumber, effective, isoDay, localToday, regularConflict, timeRange, weekday } from './radio-calendar.mjs'
import { icecastProvider } from './radio-provider.mjs'
import { audit, failure, fields, securityConfig, transaction, uuid } from './security.mjs'

const text = maxLength => ({ type:'string', maxLength })
const name = { ...text(150), minLength:1, pattern:'\\S' }
const nullable = schema => ({ anyOf:[schema,{ type:'null' }] })
const date = { type:'string', pattern:'^\\d{4}-\\d{2}-\\d{2}$' }
const time = { type:'string', pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$' }
const id = { params:fields({ id:uuid }) }
const interval = { start:time, end:time, overnight:{ type:'boolean' } }
const scheduleBody = fields({ programId:uuid, weekday:{ type:'integer', minimum:1, maximum:7 },
  ...interval, from:date, until:nullable(date) })
const exceptionBody = fields({ kind:{ enum:['cancel','replace','add'] }, day:date,
  scheduleId:nullable(uuid), programId:nullable(uuid), start:nullable(time), end:nullable(time), overnight:{ type:'boolean' } })
const root = '/api/v1/radio'
const admin = '/api/v1/admin/radio'

function localAudioHost(host) {
  if (host === 'localhost' || host === '[::1]') return true
  // URL normalizes IPv4 literals before exposing hostname.
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false
  const [first,second] = host.split('.').map(Number)
  return first === 127 || first === 10 || (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31)
}

function publicUrl(value, allowLocalAudio = false) {
  if (!value) return ''
  try {
    const url = new URL(value)
    const allowed = url.protocol === 'https:' ||
      (allowLocalAudio && url.protocol === 'http:' && localAudioHost(url.hostname))
    if (allowed && !url.username && !url.password) return url.href
  } catch { /* error returned below */ }
  throw failure(400, allowLocalAudio
    ? 'Usa una URL HTTPS o una dirección HTTP de tu red local, sin credenciales.'
    : 'Introduce una URL pública HTTPS sin credenciales.')
}

async function station(db, lock = false) {
  const { rows:[entry] } = await db.query(`
    SELECT r.id,r.name,r.description,r.logo_url AS "logoUrl",
      c.stream_url AS "streamUrl",c.provider,a.timezone
    FROM radio_stations r JOIN radio_stream_config c ON c.station_id=r.id
    CROSS JOIN app_settings a WHERE r.singleton AND a.singleton ${lock ? 'FOR UPDATE OF r' : ''}
  `)
  return entry
}

const programFields = 'p.id,p.name,p.description,p.presenter_id AS "presenterId",p.published'
async function programs(db, stationId, published = false) {
  const { rows } = await db.query(`
    SELECT ${programFields}, loc.name AS presenter
    FROM radio_programs p LEFT JOIN radio_presenters loc ON loc.id=p.presenter_id
      ${published ? 'AND loc.published' : ''}
    WHERE p.station_id=$1 ${published ? 'AND p.published' : ''} ORDER BY p.name,p.id
  `, [stationId])
  return rows.map(({ presenterId, ...row }) => published && !row.presenter ? row : { ...row, presenterId })
}
async function presenters(db, stationId, published = false) {
  return (await db.query(`
    SELECT id,name,biography,message,photo_id AS "photoId",photo_alt AS "photoAlt",published
    FROM radio_presenters WHERE station_id=$1
    ${published ? 'AND published' : ''} ORDER BY name,id
  `, [stationId])).rows
}

async function assertPresenterPhoto(db, photoId) {
  if (!photoId) return
  const result = await db.query(
    "SELECT 1 FROM media_assets WHERE scope='radio' AND mime_type='image/webp' AND id=$1",
    [photoId],
  )
  if (!result.rowCount) throw failure(400, 'Selecciona una imagen cargada en Radio.')
}

async function syncPresenterMedia(db) {
  await db.query(`
    WITH published_images AS (
      SELECT photo_id AS id FROM radio_presenters WHERE published AND photo_id IS NOT NULL
    ), visibility AS (
      SELECT m.id, CASE WHEN p.id IS NULL THEN 'private' ELSE 'public' END AS state
      FROM media_assets m LEFT JOIN published_images p ON p.id=m.id WHERE m.scope='radio'
    )
    UPDATE media_assets m SET visibility=v.state FROM visibility v
    WHERE m.id=v.id AND m.visibility<>v.state
  `)
}

async function schedules(db, stationId) {
  const { rows } = await db.query(`
    SELECT id,program_id AS "programId",weekday,start_minute AS start,end_minute AS "end",
           valid_from::text AS "from",valid_until::text AS until,superseded
    FROM program_schedules WHERE station_id=$1 ORDER BY valid_from DESC,weekday,start_minute
  `, [stationId])
  return rows.map(row => ({ ...row, from:dayNumber(row.from), until:row.until ? dayNumber(row.until) : null }))
}
async function exceptions(db, stationId) {
  const { rows } = await db.query(`
    SELECT id,kind,occurrence_date::text AS day,schedule_id AS "scheduleId",program_id AS "programId",
      start_minute AS start,end_minute AS "end"
    FROM program_schedule_exceptions WHERE station_id=$1 ORDER BY occurrence_date DESC,id
  `, [stationId])
  return rows.map(row => ({ ...row, day:dayNumber(row.day) }))
}

async function requireProgram(db, stationId, id) {
  if (!(await db.query('SELECT 1 FROM radio_programs WHERE station_id=$1 AND id=$2', [stationId,id])).rowCount) {
    throw failure(400, 'Selecciona un programa de la estación.')
  }
}

export async function enableRadio(app, pool, guard, storage) {
  const observe = icecastProvider()
  const allowLocalAudio = !securityConfig().secure
  async function metrics(current) {
    if (current.provider.toLowerCase() !== 'icecast') {
      return { status:'unavailable', observedAt:null, connections:null, peak:null, uniqueListeners:null }
    }
    return observe(current.streamUrl)
  }
  const manage = guard('radio.manage')
  function write(req, action, operation) {
    return transaction(pool, async db => {
      const current = await station(db, true)
      const { user, tokenHash } = req.identity
      const valid = await db.query(`
        SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$1 AND u.id=$2 AND u.active AND s.expires_at>now()
      `, [tokenHash,user.id])
      if (!valid.rowCount) throw failure(401, 'Inicia sesión.')
      const { permissions } = await access(db, user.id)
      if (!permissions.includes('radio.manage')) throw failure(403, 'Permiso insuficiente.')
      const result = await operation(db, current, permissions)
      await audit(db, user.id, 'radio.' + action, result?.id || current.id, result?.audit || {})
      return result?.value ?? result
    })
  }

  app.get(root, async () => {
    const current = await station(pool)
    const status = await metrics(current)
    const { id: ignored, streamUrl, ...publicData } = current
    const playableUrl = !allowLocalAudio && streamUrl.startsWith('http:') ? '' : streamUrl
    return { ...publicData, streamUrl:playableUrl, status:status.status, observedAt:status.observedAt }
  })
  app.get(root + '/programas', async () => programs(pool, (await station(pool)).id, true))
  app.get(root + '/locutores', async () => presenters(pool, (await station(pool)).id, true))
  app.get(root + '/programas/:id', { schema:id }, async req => {
    const row = (await programs(pool, (await station(pool)).id, true)).find(item => item.id === req.params.id.toLowerCase())
    if (!row) throw failure(404, 'Programa no disponible.')
    return row
  })
  app.get(root + '/locutores/:id', { schema:id }, async req => {
    const row = (await presenters(pool, (await station(pool)).id, true)).find(item => item.id === req.params.id.toLowerCase())
    if (!row) throw failure(404, 'Locutor no disponible.')
    return row
  })
  app.get(root + '/programacion', { schema:{ querystring:fields({ semana:date }, []) } }, async req =>
    transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
      const current = await station(db)
      const today = localToday(current.timezone)
      const monday = req.query.semana ? dayNumber(req.query.semana) : today - weekday(today) + 1
      if (weekday(monday) !== 1) throw failure(400, 'La semana debe empezar en lunes.')
      const catalog = new Map((await programs(db, current.id, true)).map(item => [item.id,item]))
      const result = effective(await schedules(db,current.id), await exceptions(db,current.id), monday, monday + 7)
      return { week:isoDay(monday), timezone:current.timezone, episodes:result.filter(item => catalog.has(item.programId))
        .map(({ day,start,end,kind,programId }) => ({ day:isoDay(day), start,end,kind,program:catalog.get(programId) })) }
    }))

  app.get(admin + '/estacion', { preHandler:manage }, async () => { const current = await station(pool); return { ...current,allowLocalAudio,today:isoDay(localToday(current.timezone)) } })
  app.put(admin + '/estacion', { preHandler:manage, schema:{ body:fields({
    name, description:text(3000), logoUrl:text(2000),
  }) } }, async req => write(req,'station.updated',async (db,current) => {
    await db.query('UPDATE radio_stations SET name=$2,description=$3,logo_url=$4 WHERE id=$1',
      [current.id,req.body.name.trim(),req.body.description.trim(),publicUrl(req.body.logoUrl)])
    return { value:{ status:'ok' } }
  }))
  app.put(admin + '/stream', { preHandler:manage, schema:{ body:fields({
    streamUrl:text(2000), provider:text(100),
  }) } }, async req => write(req,'stream.updated',async (db,current) => {
    await db.query('UPDATE radio_stream_config SET stream_url=$2,provider=$3 WHERE station_id=$1',
      [current.id,publicUrl(req.body.streamUrl,allowLocalAudio),req.body.provider.trim()])
    await db.query('DELETE FROM stream_metrics WHERE station_id=$1',[current.id])
    return { value:{ status:'ok' } }
  }))
  app.get(admin + '/metricas', { preHandler:guard('radio.metrics.read') }, async () => {
    const current = await station(pool)
    const result = await metrics(current)
    if (result.observedAt && (result.connections !== null || result.peak !== null)) {
      await pool.query(`
        INSERT INTO stream_metrics (station_id,provider,observed_at,connections,peak)
        SELECT station_id,$2,$3,$4,$5 FROM radio_stream_config
        WHERE station_id=$1 AND stream_url=$6 AND provider=$7
        ON CONFLICT (station_id) DO UPDATE SET provider=excluded.provider,observed_at=excluded.observed_at,
          connections=excluded.connections,peak=excluded.peak
        WHERE stream_metrics.observed_at < excluded.observed_at
      `, [current.id,result.provider,result.observedAt,result.connections,result.peak,current.streamUrl,current.provider])
    }
    return result
  })

  app.get(admin + '/programas', { preHandler:manage }, async () => programs(pool,(await station(pool)).id))
  const programBody = fields({ name,description:text(3000),presenterId:nullable(uuid) })
  async function saveProgram(db,current,data,itemId) {
    if (data.presenterId && !(await db.query(
      'SELECT 1 FROM radio_presenters WHERE station_id=$1 AND id=$2',[current.id,data.presenterId]
    )).rowCount) throw failure(400, 'Selecciona un locutor de la estación.')
    const args = [current.id,data.name.trim(),data.description.trim(),data.presenterId]
    const result = itemId
      ? await db.query(`UPDATE radio_programs SET name=$2,description=$3,presenter_id=$4
        WHERE station_id=$1 AND id=$5 RETURNING id`, [...args,itemId])
      : await db.query(`INSERT INTO radio_programs(station_id,name,description,presenter_id)
        VALUES ($1,$2,$3,$4) RETURNING id`, args)
    if (!result.rowCount) throw failure(404, 'Contenido inexistente.')
    return result.rows[0]
  }
  app.post(admin + '/programas', { preHandler:manage,schema:{ body:programBody } }, async (req,reply) =>
    reply.code(201).send(await write(req,'programas.created',(db,current) => saveProgram(db,current,req.body))))
  app.put(admin + '/programas/:id', { preHandler:manage,schema:{ ...id,body:programBody } }, async req =>
    write(req,'programas.updated',(db,current) => saveProgram(db,current,req.body,req.params.id)))
  app.put(admin + '/programas/:id/publicacion', { preHandler:manage,
    schema:{ ...id,body:fields({ published:{ type:'boolean' } }) } }, async req =>
    write(req,'programas.publication',async (db,current,permissions) => {
      if (!permissions.includes('radio.publish')) throw failure(403, 'Permiso insuficiente.')
      const result = await db.query('UPDATE radio_programs SET published=$3 WHERE station_id=$1 AND id=$2 RETURNING id',
        [current.id,req.params.id,req.body.published])
      if (!result.rowCount) throw failure(404, 'Contenido inexistente.')
      return { id:result.rows[0].id, audit:req.body, value:{ status:'ok' } }
    }))

  app.get(admin + '/locutores', { preHandler:manage }, async () => presenters(pool,(await station(pool)).id))
  const presenterBody = fields({
    name, biography:text(3000), message:text(1000), photoId:nullable(uuid), photoAlt:text(250),
  }, ['name','biography'])
  async function savePresenter(db,current,data,itemId) {
    const photoId = data.photoId ?? null
    const photoAlt = (data.photoAlt ?? '').trim()
    const message = (data.message ?? '').trim()
    if (photoId && !photoAlt) throw failure(400, 'Describe la foto del locutor.')
    await assertPresenterPhoto(db, photoId)
    const args = [current.id,data.name.trim(),data.biography.trim(),message,photoId,photoId ? photoAlt : '']
    const result = itemId
      ? await db.query(`UPDATE radio_presenters SET name=$2,biography=$3,message=$4,photo_id=$5,photo_alt=$6
        WHERE station_id=$1 AND id=$7 RETURNING id`, [...args,itemId])
      : await db.query(`INSERT INTO radio_presenters(station_id,name,biography,message,photo_id,photo_alt)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, args)
    if (!result.rowCount) throw failure(404, 'Contenido inexistente.')
    await syncPresenterMedia(db)
    return result.rows[0]
  }
  app.post(admin + '/locutores', { preHandler:manage,schema:{ body:presenterBody } }, async (req,reply) =>
    reply.code(201).send(await write(req,'locutores.created',(db,current) => savePresenter(db,current,req.body))))
  app.put(admin + '/locutores/:id', { preHandler:manage,schema:{ ...id,body:presenterBody } }, async req =>
    write(req,'locutores.updated',(db,current) => savePresenter(db,current,req.body,req.params.id)))
  app.put(admin + '/locutores/:id/publicacion', { preHandler:manage,
    schema:{ ...id,body:fields({ published:{ type:'boolean' } }) } }, async req =>
    write(req,'locutores.publication',async (db,current,permissions) => {
      if (!permissions.includes('radio.publish')) throw failure(403, 'Permiso insuficiente.')
      const result = await db.query('UPDATE radio_presenters SET published=$3 WHERE station_id=$1 AND id=$2 RETURNING id',
        [current.id,req.params.id,req.body.published])
      if (!result.rowCount) throw failure(404, 'Contenido inexistente.')
      await syncPresenterMedia(db)
      return { id:result.rows[0].id, audit:req.body, value:{ status:'ok' } }
    }))

  app.get(admin + '/media/:id', { preHandler:manage,schema:id }, async (req,reply) => {
    const { rows:[asset] } = await pool.query(
      "SELECT storage_key,mime_type FROM media_assets WHERE id=$1 AND scope='radio'",
      [req.params.id],
    )
    return storage.send(asset,reply)
  })
  await app.register(async uploads => {
    uploads.addContentTypeParser('application/octet-stream',{ parseAs:'buffer',bodyLimit:maxImageBytes },
      (_request,body,done) => done(null,body))
    let processing = 0
    uploads.post(admin + '/media',{ onRequest:manage,bodyLimit:maxImageBytes,schema:{
      querystring:fields({ filename:{ ...text(255),minLength:1 } }),
    } },async (req,reply) => {
      if (processing >= 2) throw failure(429,'Hay imágenes procesándose. Intenta de nuevo.')
      processing += 1
      try {
        return reply.code(201).send(await storage.upload('radio',req.identity.user.id,req.query.filename,req.body))
      } finally { processing -= 1 }
    })
  })

  app.get(admin + '/horarios', { preHandler:manage }, async () =>
    (await schedules(pool,(await station(pool)).id)).map(item => ({
      ...item,from:isoDay(item.from),until:item.until === null ? null : isoDay(item.until),
    })))
  app.get(admin + '/excepciones', { preHandler:manage }, async () =>
    (await exceptions(pool,(await station(pool)).id)).map(item => ({ ...item,day:isoDay(item.day) })))

  function closeAt(item, boundary) {
    if (item.superseded || boundary < item.from || boundary >= (item.until ?? Infinity)) {
      throw failure(409,'La fecha del cambio está fuera de la vigencia del horario original.')
    }
    return boundary === item.from ? { ...item,superseded:true } : { ...item,until:boundary }
  }
  async function storeClose(db, item) {
    await db.query('UPDATE program_schedules SET valid_until=$2,superseded=$3 WHERE id=$1',
      [item.id,item.until === null ? null : isoDay(item.until),item.superseded])
  }
  async function scheduleChange(req,db,current,priorId,closingOnly = false) {
    const next = req.body
    const today = localToday(current.timezone)
    const from = dayNumber(next.from)
    if (from < today) throw failure(400,'Los cambios de vigencia deben ser a partir de hoy.')
    const existing = await schedules(db,current.id)
    const changes = await exceptions(db,current.id)
    let prior
    if (priorId) {
      prior = existing.find(item => item.id === priorId.toLowerCase())
      if (!prior) throw failure(404,'Horario inexistente.')
      const closed = closeAt(prior,from)
      existing[existing.indexOf(prior)] = closed
      await storeClose(db,closed)
    }
    if (closingOnly) {
      checkExceptions(existing,changes,today)
      return { id:prior.id, audit:{ from:next.from }, value:{ status:'ok' } }
    }
    await requireProgram(db,current.id,next.programId)
    const until = next.until ? dayNumber(next.until) : null
    if (until !== null && until <= from) throw failure(400,'El fin de vigencia debe ser posterior al inicio.')
    if (until !== null && from + (next.weekday - weekday(from) + 7) % 7 >= until) {
      throw failure(400,'La vigencia debe incluir al menos una emisión del día seleccionado.')
    }
    const [start,end] = timeRange(next.start,next.end,next.overnight)
    const planned = { programId:next.programId,weekday:next.weekday,from,until,start,end }
    for (const item of existing) {
      if (item.superseded) continue
      const conflict = regularConflict(planned,item)
      if (conflict !== null) throw failure(409,'El horario se superpone con otra emisión el ' + isoDay(conflict) + '.')
    }
    checkExceptions([...existing,planned],changes,today)
    const { rows:[created] } = await db.query(`
      INSERT INTO program_schedules(station_id,program_id,weekday,start_minute,end_minute,valid_from,valid_until)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id
    `, [current.id,next.programId,next.weekday,start,end,next.from,next.until])
    return { id:created.id, audit:{ replaced:prior?.id, ...next },value:created }
  }
  app.post(admin + '/horarios', { preHandler:manage,schema:{ body:scheduleBody } }, async (req,reply) =>
    reply.code(201).send(await write(req,'schedule.created',(db,current) => scheduleChange(req,db,current))))
  app.post(admin + '/horarios/:id/revisiones', { preHandler:manage,schema:{ ...id,body:scheduleBody } }, async (req,reply) =>
    reply.code(201).send(await write(req,'schedule.revised',(db,current) => scheduleChange(req,db,current,req.params.id))))
  app.put(admin + '/horarios/:id/cierre', { preHandler:manage,schema:{ ...id,body:fields({ from:date }) } }, async req =>
    write(req,'schedule.closed',(db,current) => scheduleChange(req,db,current,req.params.id,true)))

  async function saveException(req,db,current,updateId) {
    const next = req.body
    const today = localToday(current.timezone)
    const day = dayNumber(next.day)
    if (day < today) throw failure(400,'Selecciona una fecha a partir de hoy.')
    const existing = await schedules(db,current.id)
    const changes = await exceptions(db,current.id)
    const old = updateId && changes.find(item => item.id === updateId.toLowerCase())
    if (updateId && !old) throw failure(404,'Excepción inexistente.')
    if (old?.day < today) throw failure(409,'La excepción pertenece al historial.')
    const scheduleId = next.scheduleId?.toLowerCase() ?? null
    if ((next.kind === 'add') === Boolean(scheduleId)) throw failure(400,'Selecciona el horario original cuando corresponda.')
    if (changes.some(item => item.id !== old?.id && scheduleId && item.scheduleId === scheduleId && item.day === day)) {
      throw failure(409,'Ya existe una excepción para esa emisión.')
    }
    let programId = null, start = null, end = null
    if (next.kind !== 'cancel') {
      if (!next.programId || !next.start || !next.end) throw failure(400,'Indica el programa y las horas de la excepción.')
      await requireProgram(db,current.id,next.programId)
      programId = next.programId
      ;[start,end] = timeRange(next.start,next.end,next.overnight)
    }
    checkExceptions(existing,[...changes.filter(item => item.id !== old?.id),
      { id:old?.id,kind:next.kind,day,programId,scheduleId,start,end }],today)
    const args = [current.id,next.kind,next.day,scheduleId,programId,start,end]
    const { rows:[saved] } = old
      ? await db.query(`UPDATE program_schedule_exceptions SET kind=$2,occurrence_date=$3,schedule_id=$4,program_id=$5,
        start_minute=$6,end_minute=$7 WHERE station_id=$1 AND id=$8 RETURNING id`,[...args,old.id])
      : await db.query(`INSERT INTO program_schedule_exceptions(station_id,kind,occurrence_date,schedule_id,program_id,start_minute,end_minute)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,args)
    return { id:saved.id,audit:next,value:saved }
  }
  app.post(admin + '/excepciones', { preHandler:manage,schema:{ body:exceptionBody } }, async (req,reply) =>
    reply.code(201).send(await write(req,'exception.created',(db,current) => saveException(req,db,current))))
  app.put(admin + '/excepciones/:id', { preHandler:manage,schema:{ ...id,body:exceptionBody } }, async req =>
    write(req,'exception.updated',(db,current) => saveException(req,db,current,req.params.id)))
  app.delete(admin + '/excepciones/:id', { preHandler:manage,schema:id }, async (req,reply) => {
    await write(req,'exception.removed',async (db,current) => {
      const changes = await exceptions(db,current.id)
      const item = changes.find(entry => entry.id === req.params.id.toLowerCase())
      if (!item) throw failure(404,'Excepción inexistente.')
      const today = localToday(current.timezone)
      if (item.day < today) throw failure(409,'La excepción pertenece al historial.')
      checkExceptions(await schedules(db,current.id),changes.filter(entry => entry.id !== item.id),today)
      await db.query('DELETE FROM program_schedule_exceptions WHERE id=$1',[item.id])
      return { id:item.id,audit:{ ...item,day:isoDay(item.day) } }
    })
    return reply.code(204).send()
  })
}
