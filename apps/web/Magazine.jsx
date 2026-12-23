import React, { useEffect, useState } from 'react'
import { api } from './api.js'
import { Content, useAction, useResource } from './panel-resource.jsx'
import './magazine.css'

export const categoryNames = {
  personajes:'Personajes',
  lugares:'Lugares',
  efemerides:'Efemérides',
  fotografias:'Fotografías antiguas',
}
const name = 'Revista Anáhuac Magazzine'
const base = '/revista'
const facebook = 'https://www.facebook.com/profile.php?id=100065259062525'
const mediaUrl = id => '/api/v1/media/' + id
const articleUrl = article => base + '/boletines/' + article.slug
const links = [
  [base,'Portada'], [base + '/archivo','Archivo histórico'], [base + '/comparte','Comparte tu historia'],
]

function Cover({ data }) {
  if (!data?.imageId) return null
  return <figure className="magazine-cover">
    <img src={mediaUrl(data.imageId)} alt={data.alt} fetchPriority="high" />
    <figcaption><span>{data.alt}</span>{data.credit && <span>{data.credit}</span>}</figcaption>
  </figure>
}

function ArticleCard({ article }) {
  const photo = article.photos[0]
  return <article className="magazine-card">
    {photo && <a href={articleUrl(article)} tabIndex={-1} aria-hidden="true">
      <img src={mediaUrl(photo.id)} alt="" loading="lazy" />
    </a>}
    <div>
      <a className="magazine-category" href={base + '/archivo?categoria=' + article.category}>{categoryNames[article.category]}</a>
      <h3><a href={articleUrl(article)}>{article.title}</a></h3>
      <p>{article.summary}</p>
    </div>
  </article>
}

function Landing() {
  const cover = useResource('revista/portada',api)
  const feed = useResource('revista/boletines',api)
  return <>
    {cover.data && <Cover data={cover.data} />}
    <Content resource={feed}>{({ articles }) => {
      const [featured,...rest] = articles
      return <>
        {featured && <section className="magazine-feature">
          <div className="magazine-feature-main">
            <a className="magazine-category" href={base + '/archivo?categoria=' + featured.category}>{categoryNames[featured.category]}</a>
            <h2><a href={articleUrl(featured)}>{featured.title}</a></h2>
            <p>{featured.summary}</p>
            <a className="magazine-button" href={articleUrl(featured)}>Leer el boletín</a>
          </div>
          <aside className="magazine-index" aria-label="Explorar el archivo">
            <h3>Explora el archivo</h3>
            {Object.entries(categoryNames).map(([id,label]) =>
              <a href={base + '/archivo?categoria=' + id} key={id}>{label}</a>)}
          </aside>
        </section>}
        {rest.length > 0 && <section className="magazine-latest">
          <h2>Más boletines</h2>
          <div className="magazine-grid">{rest.slice(0,6).map(article => <ArticleCard key={article.id} article={article} />)}</div>
        </section>}
        {!featured && <p>Pronto publicaremos las primeras historias de la revista.</p>}
      </>
    }}</Content>
    <section className="magazine-invitation">
      <div><h2>Comparte tu historia</h2><p>Envía una fotografía, un documento o un recuerdo de Anáhuac.</p></div>
      <a className="magazine-button" href={base + '/comparte'}>Enviar un aporte</a>
    </section>
  </>
}

function Archive() {
  const params = new URLSearchParams(location.search)
  const q = (params.get('q') || '').slice(0,100)
  const rawCategory = params.get('categoria') || ''
  const category = Object.hasOwn(categoryNames,rawCategory) ? rawCategory : ''
  const offset = Math.max(0,Math.min(99984,Number.parseInt(params.get('pagina'),10) * 24 || 0))
  const query = new URLSearchParams({q,offset})
  if (category) query.set('category',category)
  const feed = useResource('revista/boletines?' + query,api)
  const cover = useResource('revista/portada',api)
  function pageUrl(value) {
    const next = new URLSearchParams(params)
    next.set('pagina',String(value))
    return base + '/archivo?' + next
  }
  return <section className="magazine-section">
    <h2>Archivo histórico</h2>
    <form className="magazine-form magazine-search" action={base + '/archivo'}>
      <label>Busca por nombre o lugar<input name="q" defaultValue={q} maxLength={100} type="search" /></label>
      <label>Categoría<select name="categoria" defaultValue={category}>
        <option value="">Todas</option>
        {Object.entries(categoryNames).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <button className="magazine-button">Buscar</button>
    </form>
    {category === 'fotografias' && !q && !offset && cover.data?.imageId && <Cover data={cover.data} />}
    <Content resource={feed}>{({articles,next}) => <>
      {articles.length ? <div className="magazine-grid">{articles.map(article => <ArticleCard key={article.id} article={article} />)}</div>
        : <p>No hay boletines para esta búsqueda.</p>}
      {(offset > 0 || next) && <nav className="magazine-pager" aria-label="Páginas del archivo">
        {offset > 0 && <a href={pageUrl(offset / 24 - 1)}>Página anterior</a>}
        {next && <a href={pageUrl(offset / 24 + 1)}>Página siguiente</a>}
      </nav>}
    </>}</Content>
  </section>
}

function Story({ slug }) {
  const resource = useResource('revista/boletines/' + encodeURIComponent(slug),api)
  const article = resource.data
  useEffect(() => {
    if (article) document.title = article.title + ' · ' + name
  },[article])
  const share = 'https://www.facebook.com/sharer/sharer.php?' + new URLSearchParams({u:location.href})
  return <Content resource={resource}>{item => <article className="magazine-story magazine-section">
    <a className="magazine-category" href={base + '/archivo?categoria=' + item.category}>{categoryNames[item.category]}</a>
    <h2>{item.title}</h2>
    <p className="magazine-deck">{item.summary}</p>
    {item.credit && <p className="magazine-credit">{item.credit}</p>}
    {item.photos.length > 0 && <div className="magazine-gallery">
      {item.photos.map(photo => <figure key={photo.id}><img src={mediaUrl(photo.id)} alt={photo.alt} loading="lazy" />
        <figcaption>{photo.alt}</figcaption></figure>)}
    </div>}
    <div className="magazine-prose">
      {item.body.split(/\n\s*\n/).map((paragraph,index) => paragraph.startsWith('## ')
        ? <h3 key={index}>{paragraph.slice(3)}</h3> : <p key={index}>{paragraph}</p>)}
    </div>
    <div className="magazine-story-links">
      {item.sourceUrl && <a href={item.sourceUrl} rel="noopener noreferrer" target="_blank">Consultar la publicación original</a>}
      <a href={share} rel="noopener noreferrer" target="_blank">Compartir en Facebook</a>
      <a href={'https://wa.me/?' + new URLSearchParams({text:item.title + ' ' + location.href})}
        rel="noopener noreferrer" target="_blank">Compartir en WhatsApp</a>
    </div>
  </article>}</Content>
}

function Contribution() {
  const [state, send] = useAction()
  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    void send(async () => {
      await api('revista/aportes',{method:'POST',data})
      form.reset()
    })
  }
  return <section className="magazine-section magazine-contribution">
    <h2>Comparte tu historia</h2>
    <p>Cuéntanos qué recuerdas de Anáhuac. Si tienes una foto o documento, puedes incluir un enlace. La revista revisará tu aporte antes de publicarlo.</p>
    <form className="magazine-form" onSubmit={submit}>
      <label>Tu nombre<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>Correo de contacto<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>Historia o descripción<textarea name="story" rows={7} required maxLength={4000} /></label>
      <label>Enlace a una foto o documento (opcional)<input name="sourceUrl" type="url" maxLength={2000} placeholder="https://" /></label>
      <button className="magazine-button" disabled={state.busy}>{state.busy ? 'Enviando…' : 'Enviar a la revista'}</button>
      {state.done && <p role="status">Gracias. Tu aporte quedó pendiente de revisión.</p>}
      {state.error && <p role="alert">{state.error}</p>}
    </form>
  </section>
}

export default function Magazine() {
  const path = location.pathname.replace(/\/$/,'')
  const story = /^\/revista\/boletines\/([a-z0-9-]+)$/.exec(path)
  return <div className="magazine">
    <div className="magazine-masthead">
      <div className="magazine-wrap">
        <p className="magazine-location">Anáhuac, Nuevo León</p>
        <h1><a href={base}>Revista Anáhuac <span>Magazzine</span></a></h1>
        <nav aria-label="Revista">
          {links.map(([url,label]) => <a key={url} href={url} aria-current={path === url ? 'page' : undefined}>{label}</a>)}
          <a href="/radio">Escuchar radio</a>
        </nav>
      </div>
    </div>
    <div className="magazine-wrap magazine-content">
      {story ? <Story slug={story[1]} /> : path === base + '/archivo' ? <Archive />
        : path === base + '/comparte' ? <Contribution /> : <Landing />}
    </div>
    <div className="magazine-footer"><div className="magazine-wrap">
      <a href={base}>{name}</a>
      <a href={facebook} target="_blank" rel="noopener noreferrer">La revista en Facebook</a>
    </div></div>
  </div>
}
