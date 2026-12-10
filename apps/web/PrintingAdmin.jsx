import React, { useState } from 'react'
import { Content,Status,useAction,useResource } from './panel-resource.jsx'

const prefix = 'admin/impresos/'
const tabs = [
  ['categorias','Categorías','categoría'],['servicios','Servicios','servicio'],
  ['portafolio','Portafolio','proyecto'],['contacto','Contacto directo',''],
]
const preview = id => '/api/v1/admin/impresos/media/' + id

function ImagePicker({ request, images, change, multiple, updateBusy }) {
  const [state,setState] = useState({})
  const limit = multiple ? 20 : 1

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 8 * 1024 * 1024) {
      setState({ error:'La imagen debe pesar como máximo 8 MB.' })
      return
    }
    updateBusy(true)
    setState({ busy:true })
    try {
      const params = new URLSearchParams({ filename:file.name })
      const result = await request(prefix + 'media?' + params,{ method:'POST',file })
      change(multiple ? [...images,{ id:result.id,alt:'' }] : [{ id:result.id,alt:'' }])
      setState({})
    } catch (error) {
      setState({ error:error.message })
    } finally { updateBusy(false) }
  }

  function move(index, by) {
    const next = [...images]
    ;[next[index],next[index + by]] = [next[index + by],next[index]]
    change(next)
  }

  return <fieldset disabled={state.busy} className="printing-image-editor">
    <legend>{multiple ? 'Fotos del proyecto' : 'Imagen del servicio'}</legend>
    {(images.length < limit || !multiple) && <label>{images.length && !multiple ? 'Reemplazar imagen' : 'Subir imagen'}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
    </label>}
    {state.busy && <p role="status">Cargando imagen…</p>}
    <Status state={state} />
    {images.map((image,index) => <div className="printing-image-row" key={image.id}>
      <img src={preview(image.id)} alt={image.alt || 'Vista previa'} />
      <div>
        <label>{multiple ? 'Descripción de la foto ' + (index + 1) : 'Descripción de la imagen'}
          <input value={image.alt} maxLength="250" required onChange={event => change(images.map(item =>
            item.id === image.id ? { ...item,alt:event.target.value } : item))}
          />
        </label>
        <div className="row-actions">
          {multiple && <>
            <button className="secondary" type="button" disabled={index === 0}
              aria-label={'Subir foto ' + (index + 1) + ' de posición'} onClick={() => move(index,-1)}>↑</button>
            <button className="secondary" type="button" disabled={index === images.length - 1}
              aria-label={'Bajar foto ' + (index + 1) + ' de posición'} onClick={() => move(index,1)}>↓</button>
          </>}
          <button className="secondary" type="button" onClick={() => change(images.filter(item => item.id !== image.id))}>Quitar</button>
        </div>
      </div>
    </div>)}
  </fieldset>
}

function ItemForm({ kind,item,request,finish }) {
  const service = kind === 'servicios'
  const portfolio = kind === 'portafolio'
  const [images,setImages] = useState(item.images || (item.imageId ? [{ id:item.imageId,alt:item.imageAlt }] : []))
  const [uploading,setUploading] = useState(false)
  const [state,save] = useAction(finish)
  function submit(event) {
    event.preventDefault()
    if (uploading) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const data = { name:values.name,description:values.description,sortOrder:Number(values.sortOrder) }
    if (service) Object.assign(data,{
      categoryId:values.categoryId === undefined ? item.categoryId || null : values.categoryId || null,
      imageId:images[0]?.id || null,imageAlt:images[0]?.alt || '',
    })
    if (portfolio) data.images = images
    void save(() => request(prefix + kind + (item.id ? '/' + item.id : ''),{ method:item.id ? 'PUT' : 'POST',data }))
  }
  return <form className="panel-form" onSubmit={submit}>
    <label>Nombre<input name="name" defaultValue={item.name} maxLength="150" required /></label>
    <label>Descripción<textarea name="description" defaultValue={item.description} rows="3" maxLength="3000" /></label>
    <label>Orden<input name="sortOrder" type="number" min="0" max="100000" defaultValue={item.sortOrder ?? 0} required /></label>
    {service && <CategorySelect item={item} request={request} />}
    {(service || portfolio) && <ImagePicker request={request} images={images} change={setImages} multiple={portfolio} updateBusy={setUploading} />}
    <button disabled={state.busy || uploading}>Guardar contenido</button>
    <Status state={state} />
  </form>
}

function CategorySelect({ item,request }) {
  const categories = useResource(prefix + 'categorias',request)
  return <Content resource={categories}>{entries => <>
    <label htmlFor="printing-category">Categoría</label>
    <select id="printing-category" name="categoryId" defaultValue={item.categoryId || ''}>
      <option value="">Sin categoría</option>
      {entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
    </select>
  </>}</Content>
}

function Collection({ kind,title,singular,request,canPublish }) {
  const [item,setItem] = useState(null)
  const [version,setVersion] = useState(0)
  const list = useResource(prefix + kind,request,version)
  const reload = () => setVersion(value => value + 1)
  const [state,publish] = useAction(reload)
  if (item) return <>
    <button type="button" className="secondary" onClick={() => setItem(null)}>Volver a {title.toLowerCase()}</button>
    <h2>{item.id ? 'Editar ' : 'Crear '}{singular}</h2>
    <ItemForm key={item.id || 'new'} kind={kind} item={item} request={request} finish={() => { setItem(null); reload() }} />
  </>
  return <>
    <div className="panel-title"><h2>{title}</h2><button type="button" onClick={() => setItem({})}>Crear {singular}</button></div>
    <Content resource={list}>{entries => entries.length ? <div className="table-wrap"><table>
      <thead><tr><th>Nombre</th><th>Orden</th><th>Publicación</th><th>Acciones</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.id}>
        <th scope="row">{entry.name}</th><td>{entry.sortOrder}</td><td>{entry.published ? entry.categoryPublished === false ? 'Oculto por categoría' : 'Publicado' : 'Borrador'}</td>
        <td className="row-actions">
          <button className="secondary" type="button" aria-label={'Editar ' + entry.name} onClick={() => setItem(entry)}>Editar</button>
          {canPublish && <button className="secondary" type="button" disabled={state.busy}
            aria-label={(entry.published ? 'Ocultar ' : 'Publicar ') + entry.name}
            onClick={() => publish(() => request(prefix + kind + '/' + entry.id + '/publicacion',{
              method:'PUT',data:{ published:!entry.published },
            }))}>{entry.published ? 'Ocultar' : 'Publicar'}</button>}
        </td>
      </tr>)}</tbody>
    </table></div> : <p>No hay contenido todavía.</p>}</Content>
    <Status state={state} />
  </>
}

function Contact({ request }) {
  const information = useResource(prefix + 'contacto',request)
  const [state,save] = useAction()
  return <Content resource={information}>{profile => <form className="panel-form" onSubmit={event => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    void save(() => request(prefix + 'contacto',{ method:'PUT',data }))
  }}>
    <h2>Contacto directo</h2>
    <label>Nombre del negocio<input name="name" defaultValue={profile.name} maxLength="150" required /></label>
    <label>Descripción del negocio<textarea name="description" defaultValue={profile.description} maxLength="3000" rows="3" /></label>
    <label>Correo público del negocio<input name="contactEmail" type="email" defaultValue={profile.contactEmail} maxLength="254" /></label>
    <label>Teléfono público del negocio<input name="contactPhone" type="tel" defaultValue={profile.contactPhone} maxLength="30" /></label>
    <button disabled={state.busy}>Guardar contacto</button>
    <Status state={state} />
  </form>}</Content>
}

export default function PrintingAdmin({ request,permissions }) {
  const [section,setSection] = useState('categorias')
  const [,title,singular] = tabs.find(([key]) => key === section)
  return <>
    <h1>Impresos</h1>
    <nav className="radio-tabs" aria-label="Administración de impresos">
      {tabs.map(([key,label]) => <button className="secondary" key={key} type="button"
        aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}>{label}</button>)}
    </nav>
    {section === 'contacto' ? <Contact request={request} /> :
      <Collection key={section} kind={section} title={title} singular={singular} request={request}
        canPublish={permissions.includes('printing.publish')} />}
  </>
}
