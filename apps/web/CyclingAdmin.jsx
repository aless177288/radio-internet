import React, { useState } from 'react'
import ImagePicker from './MediaImages.jsx'
import { Content,Status,useAction,useResource } from './panel-resource.jsx'
import { cyclingDate,difficulties } from './cycling-format.js'

const prefix = 'admin/ciclismo/'
const nullableNumber = value => value === '' ? null : Number(value)

function RouteFile({ request, route, setRoute, setPending }) {
  const [state,setState] = useState({})
  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) {
      setState({ error:'El GPX debe pesar como máximo 1 MB.' })
      return
    }
    setPending(true)
    setState({ busy:true })
    try {
      const result = await request(prefix + 'gpx?' + new URLSearchParams({filename:file.name}),{ method:'POST',file })
      setRoute(result.id)
      setState({})
    } catch (error) {
      setState({ error:error.message })
    } finally { setPending(false) }
  }
  return <div>
    <label>Archivo de ruta GPX<input type="file" accept=".gpx,application/gpx+xml" onChange={upload} disabled={state.busy} /></label>
    {state.busy && <p role="status">Cargando el GPX…</p>}
    {route && <div className="cycling-file">
      <a href={'/api/v1/' + prefix + 'media/' + route}>Descargar GPX cargado</a>
      <button type="button" className="secondary" disabled={state.busy} onClick={() => setRoute(null)}>Quitar GPX</button>
    </div>}
    <Status state={state} />
  </div>
}

function EventEditor({ item,timezone,request,done }) {
  const [poster,setPoster] = useState(item.posterId ? [{ id:item.posterId,alt:item.posterAlt }] : [])
  const [gallery,setGallery] = useState(item.gallery || [])
  const [route,setRoute] = useState(item.routeId || null)
  const [posterPending,setPosterPending] = useState(false)
  const [galleryPending,setGalleryPending] = useState(false)
  const [routePending,setRoutePending] = useState(false)
  const [state,save] = useAction(done)
  const uploading = posterPending || galleryPending || routePending

  function submit(event) {
    event.preventDefault()
    if (uploading) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const data = {
      ...values,distanceKm:nullableNumber(values.distanceKm),latitude:nullableNumber(values.latitude),
      longitude:nullableNumber(values.longitude),difficulty:values.difficulty || null,routeId:route,
      posterId:poster[0]?.id || null,posterAlt:poster[0]?.alt || '',gallery,
    }
    void save(() => request(prefix + 'paseos' + (item.id ? '/' + item.id : ''), {
      method:item.id ? 'PUT' : 'POST',data,
    }))
  }

  return <form className="panel-form cycling-editor" onSubmit={submit}>
    <fieldset><legend>Datos del paseo</legend>
      <label>Título<input name="title" defaultValue={item.title} maxLength="150" required /></label>
      <label>Descripción<textarea name="description" defaultValue={item.description} maxLength="3000" rows="4" /></label>
      <label>Fecha y hora ({timezone})<input name="startsLocal" type="datetime-local" defaultValue={item.startsLocal} required /></label>
      <label>Destino<input name="destination" defaultValue={item.destination} maxLength="250" /></label>
      <div className="cycling-fields">
        <label>Distancia en km<input name="distanceKm" type="number" min=".01" max="99999.99"
          step=".01" defaultValue={item.distanceKm ?? ''} /></label>
        <label htmlFor="cycling-difficulty">Dificultad</label>
        <select name="difficulty" id="cycling-difficulty" defaultValue={item.difficulty || ''}>
          <option value="">Por definir</option>
          {Object.entries(difficulties).map(([key,label]) => <option value={key} key={key}>{label}</option>)}
        </select>
      </div>
    </fieldset>
    <fieldset><legend>Punto de reunión y ruta</legend>
      <label>Punto de reunión<input name="meetingName" defaultValue={item.meetingName} maxLength="180" required /></label>
      <label>Dirección de reunión<input name="meetingAddress" defaultValue={item.meetingAddress} maxLength="400" required /></label>
      <div className="cycling-fields">
        <label>Latitud<input type="number" step="any" min="-90" max="90" name="latitude" defaultValue={item.latitude ?? ''} /></label>
        <label>Longitud<input type="number" step="any" min="-180" max="180" name="longitude" defaultValue={item.longitude ?? ''} /></label>
      </div>
      <label>Enlace HTTPS de la ruta<input name="routeUrl" type="url" defaultValue={item.routeUrl} maxLength="2000" /></label>
      <RouteFile request={request} route={route} setRoute={setRoute} setPending={setRoutePending} />
    </fieldset>
    <fieldset><legend>Organizador</legend>
      <label>Nombre del organizador<input name="organizer" defaultValue={item.organizer} maxLength="150" required /></label>
      <label>Correo público del organizador<input name="contactEmail" type="email" defaultValue={item.contactEmail} maxLength="254" /></label>
      <label>Teléfono público del organizador<input name="contactPhone" type="tel" defaultValue={item.contactPhone} maxLength="30" /></label>
      <p>Completa un correo o un teléfono para que los ciclistas puedan contactar al organizador.</p>
    </fieldset>
    <ImagePicker request={request} endpoint={prefix + 'media'} images={poster} change={setPoster}
      updateBusy={setPosterPending} legend="Cartel" altLabel="Descripción del cartel" />
    <ImagePicker request={request} endpoint={prefix + 'media'} images={gallery} change={setGallery} multiple
      updateBusy={setGalleryPending} legend="Galería" altLabel="Descripción de la foto" />
    <button disabled={state.busy || uploading}>Guardar paseo</button>
    <Status state={state} />
  </form>
}

export default function CyclingAdmin({ request,permissions }) {
  const [version,setVersion] = useState(0)
  const [editor,setEditor] = useState(null)
  const [removing,setRemoving] = useState(null)
  const data = useResource(prefix + 'paseos',request,version)
  const canPublish = permissions.includes('cycling.publish')
  function reload() { setEditor(null); setRemoving(null); setVersion(value => value + 1) }
  const [state,run] = useAction(reload)

  if (editor && data.data) return <>
    <button className="secondary" onClick={() => setEditor(null)}>Volver a paseos</button>
    <h1>{editor.id ? 'Editar paseo' : 'Nuevo paseo'}</h1>
    <EventEditor item={editor} request={request} timezone={data.data.timezone} done={reload} />
  </>
  return <>
    <div className="panel-title"><h1>Ciclismo</h1>
      <button disabled={!data.data} onClick={() => setEditor({})}>Nuevo paseo</button>
    </div>
    <Content resource={data}>{({events,timezone}) => events.length ? <div className="table-wrap"><table>
      <thead><tr><th>Paseo</th><th>Fecha y hora</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{events.map(event => <tr key={event.id}>
        <th scope="row">{event.title}</th><td>{cyclingDate(event.startsAt,timezone)}</td>
        <td>{event.past ? 'Fecha pasada' : event.published ? 'Publicado' : 'Borrador'}</td>
        <td className="row-actions">
          <button className="secondary" aria-label={'Editar ' + event.title} onClick={() => setEditor(event)}>Editar</button>
          {canPublish && <>
            {(event.published || !event.past) && <button className="secondary" disabled={state.busy}
              aria-label={(event.published ? 'Ocultar ' : 'Publicar ') + event.title}
              onClick={() => run(() => request(prefix + 'paseos/' + event.id + '/publicacion',{
                method:'PUT',data:{ published:!event.published },
              }))}>{event.published ? 'Ocultar' : 'Publicar'}</button>}
            {removing === event.id ? <>
              <button disabled={state.busy} onClick={() => run(() =>
                request(prefix + 'paseos/' + event.id,{method:'DELETE'})
              )}>Confirmar eliminación</button>
              <button className="secondary" disabled={state.busy} onClick={() => setRemoving(null)}>Cancelar</button>
            </> : <button className="secondary" aria-label={'Eliminar ' + event.title}
              onClick={() => setRemoving(event.id)}>Eliminar</button>}
          </>}
        </td>
      </tr>)}</tbody>
    </table></div> : <p>Aún no hay paseos.</p>}</Content>
    <Status state={state} />
  </>
}
