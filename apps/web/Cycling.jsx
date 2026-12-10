import React, { lazy, Suspense } from 'react'
import { api } from './api.js'
import { Content,useResource } from './panel-resource.jsx'
import { cyclingDate,difficulties } from './cycling-format.js'
import './cycling.css'

const RideMap = lazy(() => import('./RideMap.jsx'))
const endpoint = (path,options) => api('ciclismo/paseos' + path,options)
const media = id => '/api/v1/media/' + id

function RideFacts({ event,timezone }) {
  const distance = event.distanceKm === null ? null : new Intl.NumberFormat('es-MX').format(event.distanceKm)
  return <dl className="cycling-facts">
    <dt>Fecha y hora</dt><dd><time dateTime={event.startsAt}>{cyclingDate(event.startsAt,timezone)}</time></dd>
    <dt>Punto de reunión</dt><dd>{event.meetingName}</dd>
    {event.meetingAddress && <><dt>Dirección</dt><dd>{event.meetingAddress}</dd></>}
    {event.destination && <><dt>Destino</dt><dd>{event.destination}</dd></>}
    {distance && <><dt>Distancia</dt><dd>{distance} km</dd></>}
    {event.difficulty && <><dt>Dificultad</dt><dd>{difficulties[event.difficulty]}</dd></>}
  </dl>
}

function Upcoming() {
  const upcoming = useResource('',endpoint)
  return <>
    <section className="cycling-hero">
      <h1>Próximos paseos</h1>
    </section>
    <Content resource={upcoming}>{({timezone,events}) => events.length ? <div className="cycling-grid">
      {events.map(event => <article className="cycling-card" key={event.id}>
        {event.posterId && <img src={media(event.posterId)} alt={event.posterAlt} loading="lazy" />}
        <div>
          <h2><a href={'/ciclismo/paseos/' + event.id}>{event.title}</a></h2>
          <RideFacts event={event} timezone={timezone} />
        </div>
      </article>)}
    </div> : <p role="status">Aún no hay próximos paseos publicados.</p>}</Content>
  </>
}

function Route({ event,tiles }) {
  const point = event.latitude === null ? null : [event.latitude,event.longitude]
  return <section className="cycling-section">
    <h2>Ruta y punto de reunión</h2>
    {(point || event.segments?.length > 0) && <Suspense fallback={<p role="status">Cargando mapa…</p>}>
      <RideMap point={point} segments={event.segments} tiles={tiles} />
    </Suspense>}
    <div className="cycling-links">
      {point && <a target="_blank" rel="noopener noreferrer"
        href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(point.join(','))}>Abrir punto de reunión en Google Maps</a>}
      {event.routeUrl && <a href={event.routeUrl} target="_blank" rel="noopener noreferrer">Abrir ruta externa</a>}
      {event.routeId && <a href={media(event.routeId)} download="ruta.gpx">Descargar GPX</a>}
    </div>
  </section>
}

function Organizer({ event }) {
  return <section className="cycling-section cycling-contact">
    <h2>Contacto del organizador</h2>
    <p>{event.organizer}</p>
    <div className="cycling-links">
      {event.contactEmail && <a href={'mailto:' + encodeURIComponent(event.contactEmail).replace('%40','@')}>{event.contactEmail}</a>}
      {event.contactPhone && <a href={'tel:' + event.contactPhone.replace(/[^\d+]/g,'')}>{event.contactPhone}</a>}
    </div>
  </section>
}

function Ride({ id }) {
  const ride = useResource('/' + id,endpoint)
  return <>
    <a href="/ciclismo">Volver a los próximos paseos</a>
    <Content resource={ride}>{({event,timezone,tiles}) => <>
      <article className="cycling-hero cycling-detail">
        <div>
          <h1>{event.title}</h1>
          <RideFacts event={event} timezone={timezone} />
          {event.description && <p>{event.description}</p>}
        </div>
        {event.posterId && <img src={media(event.posterId)} alt={event.posterAlt} />}
      </article>
      {(event.routeUrl || event.routeId || event.latitude !== null) && <Route event={event} tiles={tiles} />}
      <Organizer event={event} />
      {event.gallery.length > 0 && <section className="cycling-section">
        <h2>Galería</h2>
        <div className="cycling-gallery">{event.gallery.map(image => <a key={image.id} href={media(image.id)} target="_blank"
          rel="noopener noreferrer" aria-label={image.alt + ' (abrir imagen)'}>
          <img src={media(image.id)} alt={image.alt} loading="lazy" />
        </a>)}</div>
      </section>}
    </>}</Content>
  </>
}

export default function Cycling({ portal, rideId }) {
  return <div className="cycling-page">
    <header className="radio-header">
      <a href="/" className="radio-brand">{portal.name}</a>
      <nav aria-label="Portal"><a href="/radio">Radio</a><a href="/impresos">Impresos</a><a href="/ciclismo" aria-current="page">Ciclismo</a></nav>
      <a href="/admin">Acceso privado</a>
    </header>
    <main className="cycling-content">{rideId ? <Ride id={rideId} /> : <Upcoming />}</main>
  </div>
}
