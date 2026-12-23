import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { api } from './api.js'
import { Content, useResource } from './panel-resource.jsx'
import { dateLabel, days, intervalLabel, kinds, offsetDay } from './radio-format.js'
import StudioChat from './StudioChat.jsx'
import './radio.css'

const request = (path, options) => api('radio' + path, options)
const MAX_RETRIES = 2
const shortDays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const INITIAL_SHOUTOUTS = [
  {
    id: 'welcome-1',
    name: 'Andrés G.',
    city: 'Monterrey',
    song: 'Miles Davis — Blue in Green',
    text: 'Excelente ambiente nocturno para trabajar desde casa. Saludos a toda la cabina.',
    time: 'Hace 4 min',
  },
  {
    id: 'welcome-2',
    name: 'Lucía Fernández',
    city: 'Ciudad de México',
    song: 'Khruangbin — White Gloves',
    text: 'Sintonizando desde el estudio, gran claridad en la transmisión de hoy.',
    time: 'Hace 11 min',
  },
  {
    id: 'welcome-3',
    name: 'Roberto M.',
    city: 'Guadalajara',
    song: '',
    text: 'Qué bien suena el canal de Clásicos Retro esta noche.',
    time: 'Hace 19 min',
  },
]

function resolveBroadcastTitle(station) {
  if (!station) return ''
  const candidates = [
    station.currentTitle,
    station.nowPlaying,
    station.songTitle,
    station.programTitle,
    typeof station.currentProgram === 'string' ? station.currentProgram : station.currentProgram?.name,
    station.title,
  ]
  const found = candidates.find(value => typeof value === 'string' && value.trim().length > 0)
  return found ? found.trim() : ''
}

function localIsoDay(timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const get = type => parts.find(part => part.type === type)?.value || ''
    return `${get('year')}-${get('month')}-${get('day')}`
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function matchesPeriod(startMinute, period) {
  if (period === 'todos') return true
  const hour = Math.floor((startMinute % 1440) / 60)
  if (period === 'manana') return hour >= 6 && hour < 13
  if (period === 'tarde') return hour >= 13 && hour < 20
  return hour >= 20 || hour < 6
}

function PlayIcon() {
  return <svg className="radio-icon" width="22" height="22" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path d="M5.5 3.6 16.5 10 5.5 16.4V3.6Z" />
  </svg>
}

function PauseIcon() {
  return <svg className="radio-icon" width="22" height="22" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="4.5" y="3.5" width="3.8" height="13" rx="1" />
    <rect x="11.7" y="3.5" width="3.8" height="13" rx="1" />
  </svg>
}

function RetryIcon() {
  return <svg className="radio-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M16.2 10a6.2 6.2 0 1 1-1.6-4.2" />
    <path d="M16.5 3.8v3.6h-3.6" />
  </svg>
}

function SpinnerIcon() {
  return <svg className="radio-icon radio-spinner keep-motion" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M10 3a7 7 0 1 1-6.2 3.7" />
  </svg>
}

function VolumeIcon({ muted }) {
  return <svg className="radio-icon" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 7.5H6.8L11 4v12l-4.2-3.5H3.5z" fill="currentColor" stroke="none" />
    {muted
      ? <path d="M13.5 7.5 17.5 12.5M17.5 7.5 13.5 12.5" />
      : <><path d="M13.6 7.4a3.8 3.8 0 0 1 0 5.2" /><path d="M15.8 5.2a6.9 6.9 0 0 1 0 9.6" /></>}
  </svg>
}

const phaseMeta = {
  idle: { label: 'Listo', tone: 'idle' },
  connecting: { label: 'Conectando', tone: 'connecting' },
  playing: { label: 'Reproduciendo', tone: 'playing' },
  reconnecting: { label: 'Reconectando', tone: 'reconnecting' },
  error: { label: 'Error de conexión', tone: 'error' },
}

function NightPlazaScene({ playing, paused }) {
  const scene = useRef(null)
  const motion = useRef(null)

  useLayoutEffect(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const rings = scene.current?.querySelectorAll('.deck-wave-ring')
      if (!rings?.length) return
      const loop = gsap.timeline({
        paused,
        repeat: -1,
      })
      motion.current = loop
      rings.forEach((ring, index) => {
        loop.fromTo(
          ring,
          { scale: 0.72, opacity: 0.52, transformOrigin: '50% 50%' },
          { scale: 1.32, opacity: 0, duration: 4.4, ease: 'sine.out' },
          index * 1.1,
        )
      })
      return () => { motion.current = null }
    }, scene)
    return () => media.revert()
  }, [])

  useEffect(() => {
    motion.current?.paused(paused)
  }, [paused])

  return <div ref={scene} className={'deck-hero-bg' + (playing ? ' is-playing' : '')} aria-hidden="true">
    <img
      className="deck-hero-photo"
      src="/images/anahuac-noche.jpg"
      width="1024"
      height="767"
      fetchPriority="high"
      alt=""
    />
    <svg className="deck-hero-rings" viewBox="0 0 360 360" fill="none">
      <circle className="deck-wave-ring" cx="180" cy="180" r="68" stroke="rgba(251, 191, 36, 0.55)" strokeWidth="1.35" />
      <circle className="deck-wave-ring" cx="180" cy="180" r="102" stroke="rgba(191, 219, 254, 0.45)" strokeWidth="1.2" />
      <circle className="deck-wave-ring" cx="180" cy="180" r="136" stroke="rgba(251, 191, 36, 0.35)" strokeWidth="1.05" />
      <circle cx="180" cy="180" r="66" stroke="rgba(251, 191, 36, 0.22)" strokeWidth="1" />
      <circle cx="180" cy="180" r="106" stroke="rgba(191, 219, 254, 0.16)" strokeWidth="1" />
    </svg>
    <div className="deck-hero-scrim" />
  </div>
}

function PlayerDeck({ station }) {
  const [motionPaused, setMotionPaused] = useState(false)
  const audio = useRef(null)
  const intent = useRef(false)
  const attempt = useRef(0)
  const retries = useRef(0)
  const timer = useRef(null)
  const volumeId = useId()
  const [phase, setPhase] = useState('idle')
  const [message, setMessage] = useState('')
  const [volume, setVolume] = useState(80)
  const [muted, setMuted] = useState(false)
  const streamUrl = station.streamUrl
  const verifiedLive = station.status === 'live'
  const displayTitle = resolveBroadcastTitle(station) || station.name || 'SitreRadio'
  const effectiveVolume = muted ? 0 : volume

  const clearTimer = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
  }, [])

  useEffect(() => {
    const player = audio.current
    return () => {
      intent.current = false
      attempt.current += 1
      clearTimer()
      player?.pause()
    }
  }, [clearTimer])

  function reconnect(current, delay = 2000) {
    if (!intent.current || current !== attempt.current || timer.current !== null) return
    if (retries.current >= MAX_RETRIES) {
      intent.current = false
      attempt.current += 1
      audio.current?.pause()
      setPhase('error')
      setMessage('No pudimos conectar con la señal. Puedes reintentar ahora.')
      return
    }
    const queued = ++attempt.current
    retries.current += 1
    setPhase('reconnecting')
    setMessage(`Reconectando con la señal (intento ${retries.current} de ${MAX_RETRIES})…`)
    timer.current = setTimeout(() => {
      timer.current = null
      if (intent.current && queued === attempt.current) void startPlayback(true)
    }, delay)
  }

  async function startPlayback(isRetry = false) {
    const player = audio.current
    if (!player) return
    clearTimer()
    const current = ++attempt.current
    setPhase(isRetry ? 'reconnecting' : 'connecting')
    if (!isRetry) setMessage('Conectando con la señal…')
    timer.current = setTimeout(() => {
      timer.current = null
      reconnect(current)
    }, 12000)
    try {
      player.load()
      player.muted = muted
      player.volume = volume / 100
      await player.play()
      if (!intent.current || current !== attempt.current) return
      clearTimer()
      retries.current = 0
      setPhase('playing')
      setMessage('')
    } catch (error) {
      if (!intent.current || current !== attempt.current) return
      if (timer.current === null) return
      clearTimer()
      if (error.name === 'NotAllowedError') {
        intent.current = false
        setPhase('error')
        setMessage('Pulsa Reintentar para iniciar el audio en este navegador.')
        return
      }
      reconnect(current)
    }
  }

  function toggle() {
    if (intent.current) {
      intent.current = false
      attempt.current += 1
      clearTimer()
      audio.current?.pause()
      setPhase('idle')
      setMessage('')
      return
    }
    intent.current = true
    retries.current = 0
    void startPlayback()
  }

  function handleVolumeChange(event) {
    const value = Number(event.target.value)
    setVolume(value)
    setMuted(value === 0)
    if (audio.current) {
      audio.current.muted = value === 0
      audio.current.volume = value / 100
    }
  }

  function toggleMute() {
    const nextMuted = !muted
    const nextVolume = !nextMuted && volume === 0 ? 50 : volume
    setMuted(nextMuted)
    setVolume(nextVolume)
    if (audio.current) {
      audio.current.muted = nextMuted
      audio.current.volume = nextVolume / 100
    }
  }

  const stateInfo = phaseMeta[phase] || phaseMeta.idle
  const isBusy = phase === 'connecting' || phase === 'reconnecting'
  const buttonLabel = phase === 'playing'
    ? 'Pausar radio'
    : phase === 'connecting'
      ? 'Conectando…'
      : phase === 'reconnecting'
        ? 'Reconectando…'
        : phase === 'error'
          ? 'Reintentar'
          : 'Escuchar radio'

  return <section className="radio-deck radio-deck--hero" data-phase={phase} aria-label="Reproductor de SitreRadio">
    {streamUrl && <audio
      ref={audio}
      src={streamUrl}
      preload="none"
      onPlaying={() => {
        if (!intent.current) return
        clearTimer()
        retries.current = 0
        setPhase('playing')
        setMessage('')
      }}
      onWaiting={() => {
        if (intent.current && phase === 'playing') reconnect(attempt.current, 5000)
      }}
      onEnded={() => reconnect(attempt.current)}
      onError={() => {
        if (intent.current && phase === 'playing') reconnect(attempt.current)
      }}
    />}

    <NightPlazaScene playing={phase === 'playing'} paused={motionPaused} />

    <div className="deck-topbar">
      <div className="deck-topbar-title">
        <span className={'deck-dot' + (verifiedLive || phase === 'playing' ? ' is-live' : '')} aria-hidden="true" />
        <span>Radio en internet</span>
        <span className="deck-sep" aria-hidden="true">•</span>
        <span>{verifiedLive ? 'En vivo' : streamUrl ? 'Señal directa' : 'Señal sin configurar'}</span>
      </div>
      <div className="deck-topbar-actions">
        <span className={'radio-phase radio-phase--' + stateInfo.tone}>{stateInfo.label}</span>
        <button
          type="button"
          className="radio-lake-motion"
          onClick={() => setMotionPaused(value => !value)}
          aria-label={motionPaused ? 'Reanudar animación del paisaje' : 'Pausar animación del paisaje'}
        >
          <span aria-hidden="true" className={motionPaused ? 'play-icon' : 'pause-icon'} />
        </button>
      </div>
    </div>

    <div className="deck-hero-main">
      <div className="deck-hero-logo">
        <img
          src="/images/sitreradio-logo.png"
          width="700"
          height="745"
          alt="Logo de Sitreradio"
        />
      </div>

      <div className="deck-hero-identity">
        <div className="deck-hero-station-row">
          <span className="deck-hero-eyebrow">{verifiedLive ? 'En vivo:' : 'Estación:'}</span>
          <h1 id="station-name">{station.name}</h1>
        </div>
        <p className="radio-hero-headline">Llegando<br /><em>más allá.</em></p>
        {displayTitle && displayTitle !== station.name && <p className="deck-hero-now-playing">
          <span>Al aire:</span> <strong>{displayTitle}</strong>
        </p>}
        {station.description && <p className="lead radio-station-desc">{station.description}</p>}
      </div>
    </div>

    <div className="deck-player-wrap">
      <div className="deck-player-bar">
        <div className="deck-transport-bar">
          <div className="deck-transport-buttons">
            <button
              type="button"
              className="radio-play-btn deck-play-circle"
              aria-label={buttonLabel}
              data-playing={phase === 'playing' ? 'true' : 'false'}
              aria-busy={isBusy || undefined}
              disabled={!streamUrl}
              onClick={toggle}
            >
              {isBusy ? <SpinnerIcon /> : phase === 'playing' ? <PauseIcon /> : phase === 'error' ? <RetryIcon /> : <PlayIcon />}
            </button>

            <span className="deck-action-caption" aria-hidden="true">{buttonLabel}</span>
          </div>

          <div className="radio-volume-wrap">
            <button
              type="button"
              className="radio-mute-btn"
              aria-label={effectiveVolume === 0 ? 'Activar sonido' : 'Silenciar'}
              aria-pressed={effectiveVolume === 0}
              onClick={toggleMute}
            >
              <VolumeIcon muted={effectiveVolume === 0} />
            </button>
            <label className="radio-volume" htmlFor={volumeId}>
              <span className="visually-hidden">Volumen</span>
              <input
                id={volumeId}
                className="radio-range"
                type="range"
                min="0"
                max="100"
                value={effectiveVolume}
                style={{ '--range-pct': `${effectiveVolume}%` }}
                onChange={handleVolumeChange}
              />
            </label>
            <output className="radio-volume-value num" htmlFor={volumeId}>{effectiveVolume}&nbsp;%</output>
          </div>
        </div>

        <div className="deck-stage-meta">
          <span className="deck-format-pill">
            {streamUrl ? station.name : 'Audio no disponible'}
          </span>
        </div>
      </div>

      {(!streamUrl || message) && <div className="deck-feedback-row">
        {!streamUrl && <p className="deck-track-sub">La estación aún no ofrece una señal para reproducir.</p>}
        {message && <p
          className={'radio-feedback' + (phase === 'error' ? ' radio-feedback--error' : '')}
          role={phase === 'error' ? 'alert' : 'status'}
          aria-live={phase === 'error' ? 'assertive' : 'polite'}
        >
          {message}
        </p>}
      </div>}
    </div>
  </section>
}

function SignatureSpaces() {
  return <section className="radio-section radio-spaces-section" aria-labelledby="spaces-heading">
    <div className="container">
      <div className="radio-section-head">
        <p className="radio-kicker">Identidad sonora</p>
        <h2 id="spaces-heading">Nuestros espacios insignia</h2>
      </div>

      <div className="radio-spaces-grid">
        <article className="radio-space-card">
          <div className="radio-space-visual">
            <img
              src="/images/alemon-microphone-1018787_1920.png"
              width="1920"
              height="1920"
              loading="lazy"
              alt="Micrófono retro metálico de cabina analógica"
            />
          </div>
          <div className="radio-space-body">
            <span className="radio-space-pill">Bóveda analógica</span>
            <h3>Clásicos y sesiones retro</h3>
            <p>Vinilos seleccionados, jazz aterciopelado, blues clásico y joyas atemporales con calidez de estudio.</p>
            <a className="radio-space-btn" href="#programas">Ver programas</a>
          </div>
        </article>

        <article className="radio-space-card">
          <div className="radio-space-visual">
            <img
              src="/images/openclipart-vectors-microphone-159768_1920.png"
              width="1014"
              height="1920"
              loading="lazy"
              alt="Micrófono vertical negro y cromo para entrevistas y podcasts"
            />
          </div>
          <div className="radio-space-body">
            <span className="radio-space-pill">Palabra y crónica</span>
            <h3>Voces, podcasts y entrevistas</h3>
            <p>Conversaciones cercanas con músicos independientes, colectivos culturales y creadores de la ciudad.</p>
            <a className="radio-space-btn" href="#programas">Ver programas</a>
          </div>
        </article>
      </div>
    </div>
  </section>
}

function ScheduleBoard({ current, setWeek }) {
  const dayIndexes = useMemo(
    () => [current.episodes.some(item => item.day < current.week) ? -1 : null, 0, 1, 2, 3, 4, 5, 6]
      .filter(index => index !== null),
    [current.episodes, current.week],
  )

  const defaultDay = useMemo(() => {
    const today = localIsoDay(current.timezone)
    const dates = dayIndexes.map(index => offsetDay(current.week, index))
    if (dates.includes(today)) return today
    const firstWithEpisodes = dates.find(date => current.episodes.some(item => item.day === date))
    return firstWithEpisodes || dates[0] || current.week
  }, [current.episodes, current.timezone, current.week, dayIndexes])

  const [selectedDay, setSelectedDay] = useState(defaultDay)
  const [period, setPeriod] = useState('todos')
  const [userPickedView, setUserPickedView] = useState(false)
  const [showAll, setShowAll] = useState(() => (typeof window !== 'undefined' ? window.matchMedia('(min-width: 60.0625rem)').matches : true))

  useEffect(() => {
    setSelectedDay(defaultDay)
  }, [defaultDay])

  useEffect(() => {
    if (typeof window === 'undefined' || userPickedView) return
    const media = window.matchMedia('(min-width: 60.0625rem)')
    const sync = () => setShowAll(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [userPickedView])

  const filteredEpisodes = useMemo(
    () => current.episodes.filter(item => matchesPeriod(item.start, period)),
    [current.episodes, period],
  )

  const visibleIndexes = showAll
    ? dayIndexes
    : dayIndexes.filter(index => offsetDay(current.week, index) === selectedDay)

  return <>
    <div className="week-controls">
      <div className="week-range">
        <p className="week-dates">{dateLabel(current.week)} al {dateLabel(offsetDay(current.week, 6))}</p>
        <p className="week-tz">{current.timezone}</p>
      </div>
      <div className="week-actions">
        <button type="button" className="radio-ghost-btn" onClick={() => setWeek(offsetDay(current.week, -7))}>
          Semana anterior
        </button>
        <button type="button" className="radio-ghost-btn" onClick={() => setWeek(offsetDay(current.week, 7))}>
          Semana siguiente
        </button>
      </div>
    </div>

    {!current.episodes.length ? (
      <p className="radio-empty">No hay emisiones publicadas para esta semana.</p>
    ) : <>
      <div className="radio-schedule-toolbar">
        <div className="radio-period-filters" role="group" aria-label="Filtrar por franja horaria">
          {[
            ['todos', 'Todos'],
            ['manana', 'Mañana'],
            ['tarde', 'Tarde'],
            ['noche', 'Noche'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={'radio-period-btn' + (period === key ? ' is-active' : '')}
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="radio-day-bar">
          <div className="radio-day-tabs" role="tablist" aria-label="Días de la semana">
            {dayIndexes.map(index => {
              const date = offsetDay(current.week, index)
              const count = filteredEpisodes.filter(item => item.day === date).length
              const active = !showAll && selectedDay === date
              const fullLabel = index < 0 ? 'Domingo anterior' : days[index]
              const compactLabel = index < 0 ? 'Dom. ant.' : shortDays[index]
              return <button
                key={date}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`${fullLabel} (${count})`}
                className={'radio-day-tab' + (active ? ' is-active' : '') + (count === 0 ? ' is-empty' : '')}
                onClick={() => { setUserPickedView(true); setShowAll(false); setSelectedDay(date) }}
              >
                <span className="radio-day-full">{fullLabel}</span>
                <span className="radio-day-short" aria-hidden="true">{compactLabel}</span>
                <span className="radio-day-count num" aria-hidden="true">{count}</span>
              </button>
            })}
          </div>
          <button
            type="button"
            className={'radio-ghost-btn radio-all-toggle' + (showAll ? ' is-active' : '')}
            aria-pressed={showAll}
            onClick={() => { setUserPickedView(true); setShowAll(value => !value) }}
          >
            {showAll ? 'Ver un día' : 'Toda la semana'}
          </button>
        </div>
      </div>

      <div className={'radio-schedule-groups' + (visibleIndexes.length === 1 ? ' is-single' : '')}>
        {visibleIndexes.map(index => {
          const date = offsetDay(current.week, index)
          const episodes = filteredEpisodes.filter(item => item.day === date)
          const label = index < 0 ? 'Domingo anterior' : days[index]
          return <article className="radio-day-group" key={date}>
            <div className="radio-day-header">
              <h3>{label}</h3>
              <span className="radio-day-date">{dateLabel(date)}</span>
            </div>
            {episodes.length ? <ol className="radio-emission-list">
              {episodes.map((item, i) => <li className="radio-emission-row" key={item.program.id + ':' + i}>
                <time className="radio-emission-time figure">{intervalLabel(item.start, item.end)}</time>
                <div className="radio-emission-info">
                  <strong className="radio-emission-title">{item.program.name}</strong>
                  {item.program.presenter && <span className="radio-emission-presenter">{item.program.presenter}</span>}
                </div>
                {item.kind !== 'regular' && <span className={'radio-kind-tag radio-kind-tag--' + item.kind}>{kinds[item.kind]}</span>}
              </li>)}
            </ol> : <p className="radio-empty-day">Sin emisiones en esta franja</p>}
          </article>
        })}
      </div>
    </>}
  </>
}

function Week() {
  const [week, setWeek] = useState('')
  const schedule = useResource('/programacion' + (week ? '?semana=' + week : ''), request)
  return <section className="radio-section radio-schedule-section" id="programacion" aria-labelledby="schedule-heading">
    <div className="container">
      <div className="radio-section-head">
        <p className="radio-kicker">Agenda interactiva</p>
        <h2 id="schedule-heading">Programación semanal</h2>
      </div>
      <Content resource={schedule}>{current => <ScheduleBoard current={current} setWeek={setWeek} />}</Content>
    </div>
  </section>
}

function ProgramsSection() {
  const entries = useResource('/programas', request)
  return <section className="radio-section radio-programs-section" id="programas" aria-labelledby="programas-heading">
    <div className="container">
      <div className="radio-section-head">
        <p className="radio-kicker">Catálogo de cabina</p>
        <h2 id="programas-heading">Programas</h2>
      </div>
      <Content resource={entries}>{items => items.length ? <div className="radio-directory radio-directory--grid">
        {items.map(item => <article className="radio-entry" key={item.id}>
          <div className="radio-entry-head">
            <h3>{item.name}</h3>
            {item.presenter && <p className="radio-presenter">{item.presenter}</p>}
          </div>
          {item.description && <p className="radio-entry-copy">{item.description}</p>}
        </article>)}
      </div> : <p className="radio-empty">Aún no hay programas publicados.</p>}</Content>
    </div>
  </section>
}

function StudioPresentersSection() {
  const entries = useResource('/locutores', request)
  return <section className="radio-section radio-studio-backdrop-section" id="locutores" aria-labelledby="locutores-heading">
    {/* Image 2 (studio_iris.jpg) used as atmospheric background of this section */}
    <div className="radio-studio-bg" aria-hidden="true">
      <img
        src="/images/studio_iris.jpg"
        width="1920"
        height="1280"
        loading="lazy"
        alt=""
      />
      <div className="radio-studio-bg-scrim" />
    </div>

    <div className="container radio-studio-inner">
      <div className="radio-studio-intro">
        <p className="radio-kicker">Nuestro estudio</p>
        <h2 id="locutores-heading">Locutores</h2>
        <p className="lead radio-studio-lead">
          Voces en directo desde cabina central: curaduría musical, conversación cultural y transmisiones en vivo.
        </p>
      </div>

      <div className="radio-studio-list">
        <Content resource={entries}>{items => items.length ? <div className="radio-directory radio-directory--presenters">
          {items.map(item => <article className={'radio-entry radio-entry--glass radio-presenter-card' + (item.photoId ? ' has-photo' : '')} key={item.id}>
            {item.photoId && <div className="radio-presenter-media">
              <img
                src={`/api/v1/media/${item.photoId}`}
                alt={item.photoAlt || `Foto de ${item.name}`}
                loading="lazy"
              />
            </div>}
            <div className="radio-presenter-body">
              <div className="radio-entry-head">
                <h3>{item.name}</h3>
              </div>
              {item.message && <blockquote className="radio-presenter-message">
                <p>{item.message}</p>
              </blockquote>}
              {item.biography && <p className="radio-entry-copy">{item.biography}</p>}
            </div>
          </article>)}
        </div> : <p className="radio-empty">Aún no hay locutores publicados.</p>}</Content>
      </div>
    </div>
  </section>
}

function LiveShoutoutsWall() {
  const [messages, setMessages] = useState(() => {
    try {
      const saved = sessionStorage.getItem('sitreradio_shoutouts')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length) return parsed
      }
    } catch { /* ignore */ }
    return INITIAL_SHOUTOUTS
  })
  const [notice, setNotice] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get('listenerName') || '').trim()
    const city = String(data.get('listenerCity') || '').trim()
    const song = String(data.get('songRequest') || '').trim()
    const text = String(data.get('listenerMessage') || '').trim()
    if (!name || !city || !text) return

    const next = [
      { id: String(Date.now()), name, city, song, text, time: 'Ahora mismo' },
      ...messages,
    ]
    setMessages(next)
    try { sessionStorage.setItem('sitreradio_shoutouts', JSON.stringify(next)) } catch { /* ignore */ }
    form.reset()
    setNotice('Tu saludo ya aparece en el muro en vivo.')
  }

  return <section className="radio-section radio-wall-section" id="saludos" aria-labelledby="wall-heading">
    <div className="container">
      <div className="radio-section-head">
        <p className="radio-kicker">Comunidad en vivo</p>
        <h2 id="wall-heading">Muro de saludos y pedidos</h2>
      </div>

      <div className="radio-wall-grid">
        <form className="radio-wall-form" onSubmit={handleSubmit}>
          <label>
            Tu nombre o alias
            <input name="listenerName" type="text" maxLength="80" required placeholder="Ej. Carlos desde Monterrey" />
          </label>
          <label>
            Ciudad
            <input name="listenerCity" type="text" maxLength="80" required placeholder="Ej. Monterrey, CDMX, Madrid" />
          </label>
          <label>
            Canción sugerida (opcional)
            <input name="songRequest" type="text" maxLength="140" placeholder="Ej. Norah Jones — Come Away With Me" />
          </label>
          <label>
            Tu mensaje para el aire
            <textarea name="listenerMessage" rows="3" maxLength="400" required placeholder="Escribe tu saludo para cabina…" />
          </label>
          <button type="submit" className="radio-wall-submit">Enviar saludo a cabina</button>
          {notice && <p className="radio-wall-notice" role="status">{notice}</p>}
        </form>

        <div className="radio-wall-feed">
          <div className="radio-wall-meta">
            <span className="radio-wall-live">Mensajes recientes en cabina</span>
            <span className="radio-wall-count num">{messages.length} mensajes</span>
          </div>
          <ol className="radio-wall-list">
            {messages.map((item, idx) => (
              <li key={item.id} className={'radio-wall-item' + (idx === 0 ? ' is-latest' : '')}>
                <div className="radio-wall-item-head">
                  <div>
                    <strong>{item.name}</strong>
                    <span className="radio-wall-city">{item.city}</span>
                  </div>
                  <span className="radio-wall-time">{item.time}</span>
                </div>
                <p className="radio-wall-text">{item.text}</p>
                {item.song && <p className="radio-wall-song">Pedido: {item.song}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  </section>
}

export default function Radio({ portal }) {
  const [version, setVersion] = useState(0)
  const station = useResource('', request, version)
  const retry = useCallback(() => setVersion(number => number + 1), [])

  const effectiveStation = station.data || {
    name: portal.name,
    description: portal.description,
    streamUrl: '',
    status: 'unavailable',
  }

  return <>
    <section className="radio-hero" id="reproductor" aria-labelledby="station-name">
      <div className="container radio-hero-layout">
        {station.error && <div className="radio-api-banner" role="alert">
          <span>La información de la estación no está disponible.</span>
          <button type="button" className="radio-ghost-btn" onClick={retry}>Reintentar API</button>
        </div>}
        {station.loading && version > 0 && <p className="radio-api-status" role="status">Reconectando con la estación…</p>}

        <PlayerDeck
          key={effectiveStation.streamUrl || 'sin-senal'}
          station={effectiveStation}
        />
        <StudioChat />
      </div>
    </section>

    <SignatureSpaces />
    <Week />
    <ProgramsSection />
    <StudioPresentersSection />
    <LiveShoutoutsWall />
  </>
}
