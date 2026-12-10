import React, { useState } from 'react'
import { api } from './api.js'
import { Content,useResource } from './panel-resource.jsx'
import './printing.css'

const request = (path,options) => api('impresos' + path,options)
const imageUrl = id => '/api/v1/media/' + id

function Catalog({ categories,services }) {
  const [category,setCategory] = useState('')
  const visible = category ? services.filter(service => service.categoryId === category) : services
  return <section className="printing-section" id="catalogo">
    <h2>Catálogo</h2>
    {categories.length > 0 && <nav className="printing-filters" aria-label="Filtrar servicios">
      <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>Todos</button>
      {categories.map(item => <button key={item.id} type="button" aria-pressed={category === item.id}
        onClick={() => setCategory(item.id)}>{item.name}</button>)}
    </nav>}
    {category && categories.find(item => item.id === category)?.description && <p>{categories.find(item => item.id === category).description}</p>}
    {visible.length ? <div className="printing-card-grid">{visible.map(service => <article className="printing-card" key={service.id}>
      {service.imageId && <img src={imageUrl(service.imageId)} alt={service.imageAlt} loading="lazy" />}
      <div><h3>{service.name}</h3>{service.description && <p>{service.description}</p>}</div>
    </article>)}</div> : <p role="status">No hay servicios publicados en esta selección.</p>}
  </section>
}

function Portfolio({ projects }) {
  return <section className="printing-section" id="portafolio">
    <h2>Portafolio</h2>
    {projects.length ? projects.map(project => <article className="printing-project" key={project.id}>
      <h3>{project.name}</h3>
      {project.description && <p>{project.description}</p>}
      {project.images.length > 0 && <div className="printing-gallery">
        {project.images.map(image => <a key={image.id} href={imageUrl(image.id)}
          target="_blank" rel="noopener noreferrer" aria-label={image.alt + ' (abrir imagen)'}>
          <img src={imageUrl(image.id)} alt={image.alt} loading="lazy" />
        </a>)}
      </div>}
    </article>) : <p>Aún no hay proyectos publicados.</p>}
  </section>
}

function Contact({ profile }) {
  const phone = profile.contactPhone.replace(/[^\d+]/g,'')
  return <section className="printing-section printing-contact" id="contacto">
    <h2>Contacto directo</h2>
    {profile.contactEmail || phone ? <div>
      {profile.contactEmail && <a href={'mailto:' + encodeURIComponent(profile.contactEmail).replace('%40','@')}>{profile.contactEmail}</a>}
      {phone && <a href={'tel:' + phone}>{profile.contactPhone}</a>}
    </div> : <p>Los datos de contacto están pendientes de publicación.</p>}
  </section>
}

export default function Printing({ portal }) {
  const page = useResource('',request)
  return <div className="printing-page">
    <header className="radio-header">
      <a href="/" className="radio-brand">{portal.name}</a>
      <nav aria-label="Portal"><a href="/radio">Radio</a><a href="/impresos" aria-current="page">Impresos</a><a href="/ciclismo">Ciclismo</a></nav>
      <a href="/admin">Acceso privado</a>
    </header>
    <main className="printing-content">
      <Content resource={page}>{({ profile,categorias,servicios,portafolio }) => <>
        <section className="printing-hero">
          <h1>{profile.name}</h1>
          {profile.description && <p>{profile.description}</p>}
          <nav aria-label="Impresos"><a href="#catalogo">Catálogo</a><a href="#portafolio">Portafolio</a><a href="#contacto">Contacto</a></nav>
        </section>
        <Catalog categories={categorias} services={servicios} />
        <Portfolio projects={portafolio} />
        <Contact profile={profile} />
      </>}</Content>
    </main>
  </div>
}
