import React, { useState } from 'react'
import ImagePicker from './MediaImages.jsx'
import { categoryNames } from './Magazine.jsx'
import { Content, Status, useAction, useResource } from './panel-resource.jsx'

const prefix = 'admin/revista/'
const endpoint = prefix + 'media'

function CoverForm({ request }) {
  const cover = useResource('revista/portada',request)
  return <Content resource={cover}>{data => <CoverEditor request={request} initial={data} />}</Content>
}

function CoverEditor({ request, initial }) {
  const [images,setImages] = useState(initial.imageId ? [{ id:initial.imageId,alt:initial.alt }] : [])
  const [uploading,setUploading] = useState(false)
  const [state,save] = useAction()
  function submit(event) {
    event.preventDefault()
    const credit = new FormData(event.currentTarget).get('credit')
    const image = images[0]
    void save(() => request(prefix + 'portada',{method:'PUT',data:{imageId:image?.id || null,alt:image?.alt || '',credit}}))
  }
  return <form className="panel-form" onSubmit={submit}>
    <ImagePicker request={request} endpoint={endpoint} images={images} change={setImages}
      updateBusy={setUploading} legend="Fotografía antigua" altLabel="Descripción de la foto" />
    <label>Crédito o fecha confirmada<input name="credit" maxLength={250} defaultValue={initial.credit} /></label>
    <button disabled={state.busy || uploading}>Guardar portada</button>
    <Status state={state} />
  </form>
}

function ArticleEditor({ request, article, done }) {
  const [photos,setPhotos] = useState(article.photos || [])
  const [uploading,setUploading] = useState(false)
  const [state,save] = useAction(done)
  function submit(event) {
    event.preventDefault()
    const data = { ...Object.fromEntries(new FormData(event.currentTarget)),photos }
    const path = prefix + 'boletines' + (article.id ? '/' + article.id : '')
    void save(() => request(path,{method:article.id ? 'PUT' : 'POST',data}))
  }
  return <form className="panel-form" onSubmit={submit}>
    <label>Título<input name="title" maxLength={150} defaultValue={article.title} required /></label>
    <label>Nombre en la URL<input name="slug" maxLength={100} defaultValue={article.slug}
      pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="historia-de-anahuac" required /></label>
    <label>Categoría<select name="category" defaultValue={article.category || 'personajes'}>
      {Object.entries(categoryNames).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>Resumen<textarea name="summary" rows={2} maxLength={500} defaultValue={article.summary} required /></label>
    <label>Texto del boletín<textarea name="body" rows={10} maxLength={8000} defaultValue={article.body} required /></label>
    <p>Separa los párrafos con una línea en blanco. Escribe «## » al inicio de un subtítulo.</p>
    <label>Fuente original (HTTPS)<input name="sourceUrl" type="url" maxLength={2000} defaultValue={article.sourceUrl} /></label>
    <label>Autor o créditos<input name="credit" maxLength={250} defaultValue={article.credit} /></label>
    <ImagePicker request={request} endpoint={endpoint} images={photos} change={setPhotos} multiple
      updateBusy={setUploading} legend="Fotografías y documentos" altLabel="Descripción" />
    <button disabled={uploading || state.busy}>{article.id ? 'Guardar boletín' : 'Guardar borrador'}</button>
    <Status state={state} />
  </form>
}

function Contributions({request}) {
  const [revision,setRevision] = useState(0)
  const list = useResource(prefix + 'aportes',request,revision)
  const [state,save] = useAction(() => setRevision(count => count + 1))
  return <Content resource={list}>{items => <>
    {!items.length && <p>No hay aportes pendientes.</p>}
    {items.map(item => <section key={item.id} className="panel-form">
      <h3>{item.name}</h3>
      <p>{item.email}</p>
      <p style={{whiteSpace:'pre-wrap'}}>{item.story}</p>
      {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Ver material compartido</a>}
      <button disabled={state.busy} onClick={() => void save(() =>
        request(prefix + 'aportes/' + item.id + '/revision',{method:'PUT'}))}>Marcar como revisado</button>
    </section>)}
    <Status state={state} />
  </>}</Content>
}

export default function MagazineAdmin({request,permissions}) {
  const [tab,setTab] = useState('boletines')
  const [article,setArticle] = useState(null)
  const [revision,setRevision] = useState(0)
  const canPublish = permissions.includes('magazine.publish')
  const list = useResource(prefix + 'boletines',request,revision)
  const [state,save] = useAction(() => setRevision(count => count + 1))
  function open(next) {
    setArticle(null)
    setTab(next)
  }
  return <>
    <div className="panel-title"><h1>Revista Anáhuac Magazzine</h1><a href="/revista">Ver revista</a></div>
    <nav className="row-actions" aria-label="Editar revista">
      {Object.entries(canPublish ? {boletines:'Boletines',portada:'Portada',aportes:'Aportes'} : {boletines:'Boletines',aportes:'Aportes'})
        .map(([id,label]) => <button key={id} className="secondary" type="button" aria-pressed={tab === id}
          onClick={() => open(id)}>{label}</button>)}
    </nav>
    {tab === 'portada' ? <CoverForm request={request} /> : tab === 'aportes' ? <Contributions request={request} />
      : article ? <>
        <button className="text-button" onClick={() => setArticle(null)}>Volver a boletines</button>
        <h2>{article.id ? 'Editar boletín' : 'Nuevo boletín'}</h2>
        <ArticleEditor key={article.id || 'new'} request={request} article={article} done={() => {
          setArticle(null)
          setRevision(count => count + 1)
        }} />
      </> : <>
        <div className="panel-title"><h2>Boletines</h2><button onClick={() => setArticle({})}>Nuevo boletín</button></div>
        <Content resource={list}>{items => <div className="table-wrap"><table>
          <thead><tr><th>Boletín</th><th>Estado</th><th>Acciones</th></tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <th scope="row">{item.title}</th><td>{item.publishedAt ? 'Publicado' : 'Borrador'}</td>
            <td className="row-actions">
              {(canPublish || !item.publishedAt) && <button className="secondary" onClick={() => setArticle(item)}>Editar</button>}
              {canPublish && <button className="secondary" disabled={state.busy} onClick={() => void save(() =>
                request(prefix + 'boletines/' + item.id + '/publicacion',{method:'PUT',data:{published:!item.publishedAt}}))}>
                {item.publishedAt ? 'Volver a borrador' : 'Publicar'}
              </button>}
            </td>
          </tr>)}</tbody>
        </table></div>}</Content>
        <Status state={state} />
      </>}
  </>
}
