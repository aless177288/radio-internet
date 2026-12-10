import React, { useCallback, useRef, useState } from 'react'
import { api } from './api.js'
import { Content, useResource } from './panel-resource.jsx'
import { dateLabel, days, intervalLabel, kinds, offsetDay } from './radio-format.js'
import './radio.css'

const request = (path, options) => api('radio' + path, options)

function Player({ station }) {
  const audio = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [message, setMessage] = useState('')
  const [volume, setVolume] = useState(80)
  const attempt = useRef(0)
  async function toggle() {
    const player = audio.current
    const current = ++attempt.current
    if (!player.paused) {
      player.pause()
      setMessage('')
      return
    }
    setMessage('Conectando con la señal…')
    try {
      // Restart at the live edge after a pause instead of resuming a buffered segment.
      player.load()
      player.volume = volume / 100
      await player.play()
    } catch {
      if (attempt.current === current) setMessage('No pudimos conectar con la señal. Intenta de nuevo.')
    }
  }
  return <div className="radio-player">
    <span className={'radio-signal' + (station.status === 'live' ? ' radio-live' : '')}>
      {station.status === 'live' ? 'En vivo' : station.status === 'offline' ? 'Fuera del aire' : 'Estado de señal no disponible'}
    </span>
    {station.streamUrl ? <>
      <audio ref={audio} src={station.streamUrl} preload="none"
        onPlaying={() => { setPlaying(true); setMessage('') }}
        onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
        onError={() => { setPlaying(false); if (attempt.current) setMessage('No pudimos conectar con la señal. Intenta de nuevo.') }} />
      <div className="radio-controls">
        <button type="button" onClick={toggle}>{playing ? 'Pausar radio' : 'Escuchar radio'}</button>
        <label>Volumen<input type="range" min="0" max="100" value={volume} onChange={event => {
          const value = Number(event.target.value)
          audio.current.volume = value / 100
          setVolume(value)
        }} /></label>
      </div>
      {message && <p role="status">{message}</p>}
    </> : <p>La URL de la señal aún no está configurada.</p>}
  </div>
}

function Week() {
  const [week, setWeek] = useState('')
  const schedule = useResource('/programacion' + (week ? '?semana=' + week : ''),request)
  return <section className="radio-section" id="programacion">
    <h2>Programación semanal</h2>
    <Content resource={schedule}>{current => <>
      <div className="week-controls">
        <button onClick={() => setWeek(offsetDay(current.week,-7))}>Semana anterior</button>
        <p>{dateLabel(current.week)} al {dateLabel(offsetDay(current.week,6))} <small>{current.timezone}</small></p>
        <button onClick={() => setWeek(offsetDay(current.week,7))}>Semana siguiente</button>
      </div>
      {!current.episodes.length && <p>No hay emisiones publicadas para esta semana.</p>}
      {current.episodes.length > 0 && <div className="radio-week">
        {[current.episodes.some(item => item.day < current.week) ? -1 : null,0,1,2,3,4,5,6]
          .filter(index => index !== null).map(index => {
            const date = offsetDay(current.week,index)
            const episodes = current.episodes.filter(item => item.day === date)
            return <div className="radio-day" key={date}>
              <h3>{index < 0 ? 'Domingo anterior' : days[index]}</h3>
              {episodes.length ? <ul>{episodes.map((item,i) => <li key={item.program.id + ':' + i}>
                <time>{intervalLabel(item.start,item.end)}</time>
                <strong>{item.program.name}</strong>
                {item.program.presenter && <span>{item.program.presenter}</span>}
                {item.kind !== 'regular' && <small>{kinds[item.kind]}</small>}
              </li>)}</ul> : <p>Sin emisiones</p>}
            </div>
          })}
      </div>}
    </>}</Content>
  </section>
}

function Directory({ path, title, textKey, empty }) {
  const entries = useResource(path,request)
  return <section className="radio-section" id={path.slice(1)}>
    <h2>{title}</h2>
    <Content resource={entries}>{items => items.length ? <div className="radio-directory">{items.map(item =>
      <article key={item.id}><h3>{item.name}</h3>
        {item.presenter && <p className="radio-presenter">{item.presenter}</p>}
        {item[textKey] && <p>{item[textKey]}</p>}
      </article>
    )}</div> : <p>{empty}</p>}</Content>
  </section>
}

export default function Radio({ portal }) {
  const [version, setVersion] = useState(0)
  const station = useResource('',request,version)
  const retry = useCallback(() => setVersion(number => number + 1),[])
  return <div className="radio-page">
    <header className="radio-header">
      <a href="/" className="radio-brand">{portal.name}</a>
      <nav aria-label="Radio"><a href="#programacion">Programación</a><a href="#programas">Programas</a><a href="#locutores">Locutores</a><a href="/impresos">Impresos</a><a href="/ciclismo">Ciclismo</a></nav>
      <a href="/admin">Acceso privado</a>
    </header>
    <main className="radio-content">
      <section className="radio-hero" aria-labelledby="station-name">
        {station.error
          ? <><h1 id="station-name">{portal.name}</h1><p role="alert">La información de radio no está disponible.</p><button onClick={retry}>Reintentar</button></>
          : <Content resource={station}>{entry => <div className="radio-hero-grid">
            <div>
              {entry.logoUrl && <img className="station-logo" src={entry.logoUrl} alt="" referrerPolicy="no-referrer" />}
              <h1 id="station-name">{entry.name}</h1>
              {entry.description && <p>{entry.description}</p>}
            </div>
            <Player key={entry.streamUrl} station={entry} />
          </div>}</Content>}
      </section>
      <Week />
      <Directory path="/programas" title="Programas" textKey="description" empty="Aún no hay programas publicados." />
      <Directory path="/locutores" title="Locutores" textKey="biography" empty="Aún no hay locutores publicados." />
    </main>
    {portal.contactEmail && <footer className="radio-footer"><a href={'mailto:' + encodeURIComponent(portal.contactEmail).replace('%40','@')}>{portal.contactEmail}</a></footer>}
  </div>
}
