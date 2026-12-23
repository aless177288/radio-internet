import React, { useId, useState } from 'react'
import { Content, Status, useAction, useResource } from './panel-resource.jsx'
import ImagePicker from './MediaImages.jsx'
import { dateLabel, days, intervalLabel, kinds, timeLabel } from './radio-format.js'

const prefix = 'admin/radio/'
const tabs = [
  ['estacion','Estación'], ['programas','Programas'], ['locutores','Locutores'],
  ['horarios','Horarios'], ['excepciones','Excepciones'], ['metricas','Estadísticas'],
]

function DetailForm({ children, submit, after, label = 'Guardar' }) {
  const [state, save] = useAction(after)
  return <form className="panel-form" onSubmit={event => {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void save(() => submit(Object.fromEntries(values)))
  }}>
    {children}<button disabled={state.busy}>{label}</button><Status state={state} />
  </form>
}

function Station({ request }) {
  const current = useResource(prefix + 'estacion',request)
  return <Content resource={current}>{station => <div className="radio-admin-columns">
    <section>
      <h2>Identidad de la estación</h2>
      <DetailForm submit={data => request(prefix + 'estacion',{ method:'PUT',data })} label="Guardar identidad">
        <label>Nombre de la estación<input name="name" defaultValue={station.name} maxLength="150" required /></label>
        <label>Descripción<textarea name="description" defaultValue={station.description} maxLength="3000" rows="3" /></label>
        <label>URL HTTPS del logotipo<input name="logoUrl" type="url" defaultValue={station.logoUrl} maxLength="2000" /></label>
      </DetailForm>
    </section>
    <section>
      <h2>Señal de radio</h2>
      <DetailForm submit={data => request(prefix + 'stream',{ method:'PUT',data })} label="Guardar señal">
        <label>Proveedor<input name="provider" defaultValue={station.provider} maxLength="100" /></label>
        <label>URL del audio<input name="streamUrl" type="url" defaultValue={station.streamUrl} maxLength="2000" /></label>
        {station.allowLocalAudio && <p>Para una prueba local puedes usar la dirección HTTP de Icecast en tu red privada.</p>}
      </DetailForm>
    </section>
  </div>}</Content>
}

function PresenterForm({ item, request, after }) {
  const [photos, setPhotos] = useState(item.photoId ? [{ id:item.photoId, alt:item.photoAlt || '' }] : [])
  const [uploading, setUploading] = useState(false)
  const [state, save] = useAction(after)
  function submit(event) {
    event.preventDefault()
    if (uploading) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const data = {
      name:values.name,
      biography:values.biography,
      message:values.message,
      photoId:photos[0]?.id || null,
      photoAlt:photos[0]?.alt || '',
    }
    void save(() => request(prefix + 'locutores' + (item.id ? '/' + item.id : ''),{
      method:item.id ? 'PUT' : 'POST', data,
    }))
  }
  return <form className="panel-form" onSubmit={submit}>
    <label>Nombre<input name="name" defaultValue={item.name} maxLength="150" required /></label>
    <label>Mensaje del locutor<textarea name="message" defaultValue={item.message} rows="3" maxLength="1000"
      placeholder="Saludo o mensaje breve para la audiencia…" /></label>
    <label>Biografía<textarea name="biography" defaultValue={item.biography} rows="4" maxLength="3000" /></label>
    <ImagePicker request={request} endpoint={prefix + 'media'} images={photos} change={setPhotos}
      multiple={false} updateBusy={setUploading} legend="Foto del locutor" altLabel="Descripción de la foto" />
    <button disabled={state.busy || uploading}>Guardar locutor</button>
    <Status state={state} />
  </form>
}

function Catalog({ request, kind, canPublish }) {
  const [version, setVersion] = useState(0)
  const [editor, setEditor] = useState(null)
  const program = kind === 'programas'
  const singular = program ? 'programa' : 'locutor'
  const list = useResource(prefix + kind,request,version)
  const [status, publish] = useAction(() => setVersion(n => n + 1))
  function saved() { setEditor(null); setVersion(n => n + 1) }
  if (editor) return <>
    <button className="secondary" onClick={() => setEditor(null)}>Volver a {kind}</button>
    <h2>{editor.id ? 'Editar ' : 'Nuevo '}{singular}</h2>
    {program ? <DetailForm key={editor.id || 'new'} label="Guardar programa" after={saved} submit={values =>
      request(prefix + kind + (editor.id ? '/' + editor.id : ''),{
        method:editor.id ? 'PUT' : 'POST', data:{
          ...values, presenterId:values.presenterId === undefined ? editor.presenterId || null : values.presenterId || null,
        },
      })}>
      <label>Nombre<input name="name" defaultValue={editor.name} maxLength="150" required /></label>
      <label>Descripción<textarea name="description" defaultValue={editor.description} rows="4" maxLength="3000" /></label>
      <SelectResource request={request} path="locutores" name="presenterId" label="Locutor"
        initial={editor.presenterId} placeholder="Sin locutor" />
    </DetailForm> : <PresenterForm key={editor.id || 'new'} item={editor} request={request} after={saved} />}
  </>
  return <>
    <div className="panel-title"><h2>{program ? 'Programas' : 'Locutores'}</h2><button onClick={() => setEditor({})}>Nuevo {singular}</button></div>
    <Content resource={list}>{items => items.length ? <div className="table-wrap"><table>
      <thead><tr><th>Nombre</th>{!program && <th>Mensaje</th>}<th>Publicación</th><th>Acciones</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}><th scope="row"><span className="presenter-cell">
        {!program && item.photoId && <img className="presenter-thumb" src={`/api/v1/${prefix}media/${item.photoId}`} alt={item.photoAlt || item.name} />}
        <span>{item.name}</span>
      </span></th>
        {!program && <td>{item.message || '—'}</td>}
        <td>{item.published ? 'Publicado' : 'Borrador'}</td><td className="row-actions">
          <button className="secondary" aria-label={'Editar ' + item.name} onClick={() => setEditor(item)}>Editar</button>
          {canPublish && <button className="secondary" disabled={status.busy} onClick={() => publish(() =>
            request(prefix + kind + '/' + item.id + '/publicacion', { method:'PUT',data:{ published:!item.published } })
          )}>{item.published ? 'Ocultar' : 'Publicar'}</button>}
        </td></tr>)}</tbody>
    </table></div> : <p>Aún no hay {kind}.</p>}</Content>
    <Status state={status} />
  </>
}

function SelectResource({ request, path, name, label, initial, required, placeholder, display = item => item.name }) {
  const resource = useResource(prefix + path,request)
  const id = useId()
  return <div className="radio-select"><label htmlFor={id}>{label}</label><Content resource={resource}>{items =>
    <select id={id} name={name} defaultValue={initial || ''} required={required}>
      <option value="">{placeholder || 'Seleccionar'}</option>
      {items.map(item => <option key={item.id} value={item.id}>{display(item)}</option>)}
    </select>
  }</Content></div>
}

function TimeFields({ item }) {
  return <>
    <label>Hora de inicio<input name="start" type="time" defaultValue={timeLabel(item?.start)} required /></label>
    <label>Hora de fin<input name="end" type="time" defaultValue={timeLabel(item?.end)} required /></label>
    <label className="check"><input name="overnight" type="checkbox" defaultChecked={item?.end >= 1440} /> Termina al día siguiente</label>
  </>
}

function Schedule({ request }) {
  const [version, setVersion] = useState(0)
  const [editor, setEditor] = useState(null)
  const list = useResource(prefix + 'horarios',request,version)
  const programs = useResource(prefix + 'programas',request)
  const today = useResource(prefix + 'estacion',request)
  const lookup = new Map((programs.data || []).map(program => [program.id,program.name]))
  const refresh = () => { setEditor(null); setVersion(n => n + 1) }
  if (editor) {
    const original = editor.item
    return <>
      <button className="secondary" onClick={() => setEditor(null)}>Volver a horarios</button>
      <h2>{editor.close ? 'Cerrar vigencia' : original ? 'Nueva versión del horario' : 'Nuevo horario'}</h2>
      <DetailForm after={refresh} label={editor.close ? 'Confirmar cierre' : 'Guardar horario'} submit={fields => {
        if (editor.close) return request(prefix + 'horarios/' + original.id + '/cierre', {
          method:'PUT',data:{ from:fields.from },
        })
        return request(prefix + 'horarios' + (original ? '/' + original.id + '/revisiones' : ''), {
          method:'POST',data:{
            ...fields,weekday:Number(fields.weekday),until:fields.until || null,overnight:fields.overnight === 'on',
          },
        })
      }}>
        {!editor.close && <>
          <SelectResource request={request} path="programas" name="programId" label="Programa" required initial={original?.programId} />
          <label>Día<select aria-label="Día" name="weekday" defaultValue={original?.weekday || 1}>
            {days.map((day,index) => <option key={day} value={index + 1}>{day}</option>)}
          </select></label>
          <TimeFields item={original} />
        </>}
        <label>{editor.close ? 'Cerrar a partir de' : 'Vigente a partir de'}<input name="from" type="date"
          min={today.data?.today} required /></label>
        {!editor.close && <label>Fin de vigencia (fecha excluida)<input name="until" type="date" defaultValue={original?.until || ''} /></label>}
      </DetailForm>
    </>
  }
  return <>
    <div className="panel-title"><h2>Horarios semanales</h2><button onClick={() => setEditor({})}>Nuevo horario</button></div>
    <Content resource={list}>{items => items.length ? <div className="table-wrap"><table>
      <thead><tr><th>Programa</th><th>Día y hora</th><th>Vigencia</th><th>Acciones</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}><th scope="row">{lookup.get(item.programId) || 'Programa'}</th>
        <td>{days[item.weekday - 1]} · {intervalLabel(item.start,item.end)}</td>
        <td>{item.superseded ? 'Reemplazado' : dateLabel(item.from) + (item.until ? ' – ' + dateLabel(item.until) : ' en adelante')}</td>
        <td className="row-actions">{!item.superseded && (!item.until || item.until > (today.data?.today || '')) && <>
          <button className="secondary" onClick={() => setEditor({item})}>Revisar</button>
          <button className="secondary" onClick={() => setEditor({item,close:true})}>Cerrar vigencia</button>
        </>}</td>
      </tr>)}</tbody>
    </table></div> : <p>Aún no hay horarios.</p>}</Content>
  </>
}

function Exceptions({ request }) {
  const [version, setVersion] = useState(0)
  const [editor, setEditor] = useState(null)
  const [kind, setKind] = useState('add')
  const [removing, setRemoving] = useState(null)
  const list = useResource(prefix + 'excepciones',request,version)
  const programs = useResource(prefix + 'programas',request)
  const today = useResource(prefix + 'estacion',request)
  const lookup = new Map((programs.data || []).map(program => [program.id,program.name]))
  const refresh = () => { setEditor(null); setRemoving(null); setVersion(n => n + 1) }
  const [status, remove] = useAction(refresh)
  function open(item = {}) { setKind(item.kind || 'add'); setEditor(item) }
  if (editor) return <>
    <button className="secondary" onClick={() => setEditor(null)}>Volver a excepciones</button>
    <h2>{editor.id ? 'Editar excepción' : 'Nueva excepción'}</h2>
    <DetailForm after={refresh} label="Guardar excepción" submit={values =>
      request(prefix + 'excepciones' + (editor.id ? '/' + editor.id : ''),{
        method:editor.id ? 'PUT' : 'POST', data:{
          kind,day:values.day,scheduleId:values.scheduleId || null,programId:values.programId || null,
          start:values.start || null,end:values.end || null,overnight:values.overnight === 'on',
        },
      })}>
      <label>Tipo<select aria-label="Tipo" value={kind} onChange={event => setKind(event.target.value)}>
        <option value="add">Agregar emisión especial</option><option value="replace">Sustituir emisión</option>
        <option value="cancel">Cancelar emisión</option>
      </select></label>
      <label>Fecha de la emisión<input name="day" type="date" defaultValue={editor.day} min={today.data?.today} required /></label>
      {kind !== 'add' && <SelectResource request={request} path="horarios" name="scheduleId" label="Horario original"
        initial={editor.scheduleId} required display={item => `${lookup.get(item.programId) || 'Programa'} · ${days[item.weekday - 1]} ${intervalLabel(item.start,item.end)} · desde ${item.from}`} />}
      {kind !== 'cancel' && <>
        <SelectResource request={request} path="programas" name="programId" label="Programa de la emisión" initial={editor.programId} required />
        <TimeFields item={editor} />
      </>}
    </DetailForm>
  </>
  return <>
    <div className="panel-title"><h2>Excepciones</h2><button onClick={() => open()}>Nueva excepción</button></div>
    <Content resource={list}>{items => items.length ? <div className="table-wrap"><table>
      <thead><tr><th>Fecha</th><th>Tipo</th><th>Emisión</th><th>Acciones</th></tr></thead>
      <tbody>{items.map(item => <tr key={item.id}><th scope="row">{dateLabel(item.day)}</th><td>{kinds[item.kind]}</td>
        <td>{item.programId ? `${lookup.get(item.programId) || 'Programa'} · ${intervalLabel(item.start,item.end)}` : 'Emisión original'}</td>
        <td className="row-actions">{item.day >= (today.data?.today || '') && (removing === item.id ? <>
          <button disabled={status.busy} onClick={() => remove(() =>
            request(prefix + 'excepciones/' + item.id,{method:'DELETE'})
          )}>Confirmar eliminación</button>
          <button className="secondary" disabled={status.busy} onClick={() => setRemoving(null)}>Cancelar</button>
        </> : <><button className="secondary" onClick={() => open(item)}>Editar</button>
          <button className="secondary" onClick={() => setRemoving(item.id)}>Eliminar</button></>)}</td>
      </tr>)}</tbody>
    </table></div> : <p>Aún no hay excepciones.</p>}</Content>
    <Status state={status} />
  </>
}

function Metrics({ request }) {
  const [version, setVersion] = useState(0)
  const metrics = useResource(prefix + 'metricas',request,version)
  return <>
    <div className="panel-title"><h2>Estadísticas del proveedor</h2><button className="secondary" onClick={() => setVersion(n => n + 1)}>Actualizar</button></div>
    <Content resource={metrics}>{result => <dl className="profile">
      <dt>Estado verificado</dt><dd>{result.status === 'live' ? 'En vivo' : 'No disponible'}</dd>
      <dt>Conexiones simultáneas</dt><dd>{result.connections ?? 'No disponible'}</dd>
      <dt>Pico de conexiones</dt><dd>{result.peak ?? 'No disponible'}</dd>
      <dt>Oyentes únicos</dt><dd>{result.uniqueListeners ?? 'No disponible'}</dd>
      {result.observedAt && <><dt>Observación</dt><dd>{new Date(result.observedAt).toLocaleString('es-MX')}</dd></>}
    </dl>}</Content>
  </>
}

export default function RadioAdmin({ request, permissions }) {
  const manage = permissions.includes('radio.manage')
  const access = tabs.filter(([id]) => id === 'metricas' ? permissions.includes('radio.metrics.read') : manage)
  const [section,setSection] = useState(access[0]?.[0])
  const selected = access.some(([id]) => section === id) ? section : access[0]?.[0]
  return <>
    <h1>Radio</h1>
    <nav className="radio-tabs" aria-label="Administración de radio">
      {access.map(([id,label]) => <button className="secondary" key={id} type="button"
        aria-current={id === selected ? 'page' : undefined} onClick={() => setSection(id)}>{label}</button>)}
    </nav>
    {selected === 'estacion' && <Station request={request} />}
    {(selected === 'programas' || selected === 'locutores') && <Catalog key={selected} kind={selected} request={request} canPublish={permissions.includes('radio.publish')} />}
    {selected === 'horarios' && <Schedule request={request} />}
    {selected === 'excepciones' && <Exceptions request={request} />}
    {selected === 'metricas' && <Metrics request={request} />}
  </>
}
