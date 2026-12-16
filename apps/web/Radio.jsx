import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { api } from './api.js'
import { Content, useResource } from './panel-resource.jsx'
import { dateLabel, days, intervalLabel, kinds, offsetDay } from './radio-format.js'
import './radio.css'

const request = (path, options) => api('radio' + path, options)
const MAX_RETRIES = 2
const shortDays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

const CHANNELS = [
  {
    id: 0,
    label: 'Canal 1: Principal',
    short: 'CH 01',
    subtitle: 'Señal Oficial • Estudio Central',
    fallbackTitle: 'Sesión Nocturna en Cabina',
    chord: [174.61, 220.0, 261.63, 329.63], // Fmaj7
    lfoRate: 0.18,
    filterFreq: 680,
  },
  {
    id: 1,
    label: 'Canal 2: Clásicos Retro',
    short: 'CH 02',
    subtitle: 'Bóveda Analógica • Vinilos & Jazz',
    fallbackTitle: 'Vinilos de Medianoche — Clásicos Retro',
    chord: [146.83, 174.61, 220.0, 261.63], // Dm7
    lfoRate: 0.14,
    filterFreq: 560,
  },
  {
    id: 2,
    label: 'Canal 3: Podcasts & Charlas',
    short: 'CH 03',
    subtitle: 'Palabra & Crónica • Entrevistas',
    fallbackTitle: 'Crónicas del Estudio — Voces Nocturnas',
    chord: [196.0, 246.94, 293.66, 349.23], // G7sus
    lfoRate: 0.22,
    filterFreq: 740,
  },
  {
    id: 3,
    label: 'Canal 4: Acústicos & Lounge',
    short: 'CH 04',
    subtitle: 'Cabina 1 • Downtempo & Lounge',
    fallbackTitle: 'Sesión Acústica — Atmósfera Lounge',
    chord: [130.81, 164.81, 196.0, 246.94, 293.66], // Cmaj9
    lfoRate: 0.12,
    filterFreq: 620,
  },
]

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

function PrevIcon() {
  return <svg className="radio-icon" width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="3.5" y="4" width="2.4" height="12" rx="1" />
    <path d="M16 4.2 7.5 10l8.5 5.8V4.2Z" />
  </svg>
}

function NextIcon() {
  return <svg className="radio-icon" width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <rect x="14.1" y="4" width="2.4" height="12" rx="1" />
    <path d="M4 4.2 12.5 10 4 15.8V4.2Z" />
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

function PlayerDeck({ station, channelIndex, onSelectChannel, autoPlayNonce }) {
  const audio = useRef(null)
  const canvasRef = useRef(null)
  const attempt = useRef(0)
  const wantPlaying = useRef(false)
  const hadPlayback = useRef(false)
  const retryCount = useRef(0)
  const retryTimer = useRef(null)

  // Web Audio API synth refs
  const synthRef = useRef({ ctx: null, master: null, analyser: null, oscs: [], lfo: null, running: false })
  const rafRef = useRef(null)

  const [phase, setPhase] = useState('idle')
  const [message, setMessage] = useState('')
  const [volume, setVolume] = useState(80)
  const [muted, setMuted] = useState(false)
  const volumeId = useId()

  const channel = CHANNELS[channelIndex] || CHANNELS[0]
  const usesLiveStream = channelIndex === 0 && Boolean(station?.streamUrl)
  const broadcastTitle = resolveBroadcastTitle(station)
  const displayTitle = channelIndex === 0
    ? (broadcastTitle || station?.name || channel.fallbackTitle)
    : channel.fallbackTitle
  const displaySubtitle = channelIndex === 0
    ? (station?.name ? `${station.name} • ${channel.subtitle}` : channel.subtitle)
    : `${station?.name || 'SitreRadio'} • ${channel.subtitle}`
  const verifiedLive = channelIndex === 0 && station?.status === 'live'
  const effectiveVolume = muted ? 0 : volume

  const clearRetry = useCallback(() => {
    if (retryTimer.current) {
      clearTimeout(retryTimer.current)
      retryTimer.current = null
    }
  }, [])

  const stopSynth = useCallback(() => {
    const s = synthRef.current
    s.running = false
    if (s.master && s.ctx) {
      try {
        s.master.gain.setTargetAtTime(0.0001, s.ctx.currentTime, 0.08)
      } catch { /* ignore */ }
    }
    const oldOscs = s.oscs
    const oldLfo = s.lfo
    s.oscs = []
    s.lfo = null
    setTimeout(() => {
      oldOscs.forEach(osc => { try { osc.stop(); osc.disconnect() } catch { /* ignore */ } })
      if (oldLfo) { try { oldLfo.stop(); oldLfo.disconnect() } catch { /* ignore */ } }
    }, 140)
  }, [])

  const startSynth = useCallback(async targetChannel => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) throw new Error('Web Audio API no disponible.')
    const s = synthRef.current
    if (!s.ctx) s.ctx = new AudioCtx()
    if (s.ctx.state === 'suspended') await s.ctx.resume()

    // Stop any previous oscillators immediately
    s.oscs.forEach(osc => { try { osc.stop(); osc.disconnect() } catch { /* ignore */ } })
    if (s.lfo) { try { s.lfo.stop(); s.lfo.disconnect() } catch { /* ignore */ } }
    s.oscs = []
    s.lfo = null

    const master = s.ctx.createGain()
    const level = muted ? 0.0001 : Math.max(0.0001, (volume / 100) * 0.16)
    master.gain.setValueAtTime(0.0001, s.ctx.currentTime)
    master.gain.exponentialRampToValueAtTime(level, s.ctx.currentTime + 0.5)

    const filter = s.ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(targetChannel.filterFreq, s.ctx.currentTime)
    filter.Q.setValueAtTime(1.2, s.ctx.currentTime)

    const lfo = s.ctx.createOscillator()
    const lfoGain = s.ctx.createGain()
    lfo.frequency.setValueAtTime(targetChannel.lfoRate, s.ctx.currentTime)
    lfoGain.gain.setValueAtTime(210, s.ctx.currentTime)
    lfo.connect(lfoGain)
    lfoGain.connect(filter.frequency)
    lfo.start()

    const analyser = s.ctx.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.82

    filter.connect(master)
    master.connect(analyser)
    analyser.connect(s.ctx.destination)

    const oscs = targetChannel.chord.map((freq, idx) => {
      const osc = s.ctx.createOscillator()
      const oscGain = s.ctx.createGain()
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(freq, s.ctx.currentTime)
      osc.detune.setValueAtTime((idx - 1.5) * 4.5, s.ctx.currentTime)
      oscGain.gain.setValueAtTime(0.28 / targetChannel.chord.length, s.ctx.currentTime)
      osc.connect(oscGain)
      oscGain.connect(filter)
      osc.start()
      return osc
    })

    s.master = master
    s.analyser = analyser
    s.oscs = oscs
    s.lfo = lfo
    s.running = true
  }, [muted, volume])

  useEffect(() => () => {
    clearRetry()
    stopSynth()
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    if (synthRef.current.ctx) {
      synthRef.current.ctx.close().catch(() => {})
    }
  }, [clearRetry, stopSynth])

  // Sync synth volume smoothly
  useEffect(() => {
    const s = synthRef.current
    if (s.running && s.master && s.ctx) {
      const target = muted ? 0.0001 : Math.max(0.0001, (volume / 100) * 0.16)
      s.master.gain.setTargetAtTime(target, s.ctx.currentTime, 0.05)
    }
  }, [muted, volume])

  // Live Canvas Visualizer (spectrum bars + waveform oscilloscope)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx2d = canvas.getContext('2d')
    if (!ctx2d) return

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let tick = 0

    function drawFrame() {
      const width = canvas.width
      const height = canvas.height
      ctx2d.clearRect(0, 0, width, height)

      const barsCount = 34
      const barGap = 4
      const barWidth = (width - barGap * (barsCount - 1)) / barsCount
      const barAreaHeight = height * 0.48
      const waveCenterY = height * 0.78

      const s = synthRef.current
      let freqData = null
      let timeData = null
      if (phase === 'playing' && s.running && s.analyser) {
        freqData = new Uint8Array(s.analyser.frequencyBinCount)
        timeData = new Uint8Array(s.analyser.fftSize)
        s.analyser.getByteFrequencyData(freqData)
        s.analyser.getByteTimeDomainData(timeData)
      }

      // Draw spectrum bars
      for (let i = 0; i < barsCount; i++) {
        let norm = 0.12
        if (phase === 'playing') {
          if (freqData) {
            const bin = Math.min(freqData.length - 1, Math.floor((i / barsCount) * (freqData.length * 0.55)))
            const raw = freqData[bin] / 255
            const shape = Math.sin(((i + 0.5) / barsCount) * Math.PI)
            norm = Math.max(0.14, Math.min(0.96, raw * 1.15 + shape * 0.18 + Math.sin(tick * 0.07 + i * 0.5) * 0.08))
          } else if (!reducedMotion) {
            const shape = Math.sin(((i + 0.5) / barsCount) * Math.PI)
            norm = Math.max(0.14, Math.min(0.92, (0.28 + 0.52 * shape) + Math.sin(tick * 0.09 + i * 0.65) * 0.22 + Math.cos(tick * 0.05 - i * 0.35) * 0.12))
          } else {
            norm = 0.3 + 0.35 * Math.sin(((i + 0.5) / barsCount) * Math.PI)
          }
        } else {
          const shape = Math.sin(((i + 0.5) / barsCount) * Math.PI)
          norm = 0.08 + shape * 0.18
        }

        const bh = Math.max(4, norm * barAreaHeight)
        const x = i * (barWidth + barGap)
        const y = barAreaHeight - bh
        const grad = ctx2d.createLinearGradient(0, y, 0, barAreaHeight)
        if (phase === 'playing') {
          grad.addColorStop(0, '#D8C2FF')
          grad.addColorStop(0.55, '#9B6BFF')
          grad.addColorStop(1, 'rgba(109, 61, 242, 0.35)')
        } else if (phase === 'error') {
          grad.addColorStop(0, 'rgba(251, 113, 133, 0.65)')
          grad.addColorStop(1, 'rgba(251, 113, 133, 0.16)')
        } else {
          grad.addColorStop(0, 'rgba(167, 139, 250, 0.42)')
          grad.addColorStop(1, 'rgba(109, 61, 242, 0.14)')
        }
        ctx2d.fillStyle = grad
        ctx2d.beginPath()
        ctx2d.roundRect(x, y, barWidth, bh, 3)
        ctx2d.fill()
      }

      // Draw dual glowing oscilloscope waveform
      const drawWave = (ampScale, color, lineWidth, phaseShift) => {
        ctx2d.beginPath()
        ctx2d.strokeStyle = color
        ctx2d.lineWidth = lineWidth
        const steps = 80
        for (let i = 0; i <= steps; i++) {
          const ratio = i / steps
          const x = ratio * width
          const envelope = Math.sin(ratio * Math.PI)
          let offset = 0
          if (phase === 'playing') {
            if (timeData) {
              const sampleIdx = Math.min(timeData.length - 1, Math.floor(ratio * timeData.length))
              const sample = (timeData[sampleIdx] - 128) / 128
              offset = (sample * 28 + Math.sin(ratio * 16 + tick * 0.1 + phaseShift) * 6) * envelope * ampScale
            } else if (!reducedMotion) {
              offset = (Math.sin(ratio * 18 + tick * 0.12 + phaseShift) * 14 + Math.cos(ratio * 9 - tick * 0.08) * 7) * envelope * ampScale
            } else {
              offset = Math.sin(ratio * 14 + phaseShift) * 10 * envelope * ampScale
            }
          } else {
            offset = Math.sin(ratio * 10 + phaseShift) * 3.5 * envelope * ampScale
          }
          const y = waveCenterY + offset
          if (i === 0) ctx2d.moveTo(x, y)
          else ctx2d.lineTo(x, y)
        }
        ctx2d.stroke()
      }

      drawWave(0.65, 'rgba(155, 107, 255, 0.35)', 1.5, 1.3)
      drawWave(1, phase === 'playing' ? '#C4A7FF' : 'rgba(167, 139, 250, 0.45)', 2.1, 0)

      tick += 1
      if (phase === 'playing' && !reducedMotion) {
        rafRef.current = requestAnimationFrame(drawFrame)
      }
    }

    drawFrame()
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [phase, channelIndex])

  const startPlayback = useCallback(async ({ isRetry = false, targetIndex = channelIndex } = {}) => {
    clearRetry()
    const current = ++attempt.current
    wantPlaying.current = true
    const targetChannel = CHANNELS[targetIndex] || CHANNELS[0]
    const shouldUseStream = targetIndex === 0 && Boolean(station?.streamUrl)

    if (!shouldUseStream) {
      if (audio.current && !audio.current.paused) audio.current.pause()
      setPhase(isRetry ? 'reconnecting' : 'connecting')
      setMessage(isRetry ? 'Reconectando audio de cabina…' : 'Iniciando sintetizador Web Audio…')
      try {
        await startSynth(targetChannel)
        if (attempt.current !== current || !wantPlaying.current) return
        hadPlayback.current = true
        retryCount.current = 0
        setPhase('playing')
        setMessage('')
      } catch {
        if (attempt.current !== current || !wantPlaying.current) return
        wantPlaying.current = false
        setPhase('error')
        setMessage('No pudimos iniciar el motor de audio en este navegador.')
      }
      return
    }

    stopSynth()
    const player = audio.current
    if (!player) return
    setPhase(isRetry ? 'reconnecting' : 'connecting')
    setMessage(isRetry ? 'Reconectando con la señal…' : 'Conectando con la señal…')
    try {
      player.load()
      player.muted = muted
      player.volume = volume / 100
      await player.play()
    } catch {
      if (attempt.current !== current || !wantPlaying.current) return
      wantPlaying.current = false
      hadPlayback.current = false
      setPhase('error')
      setMessage('No pudimos conectar con la señal. Puedes reintentar ahora.')
    }
  }, [channelIndex, clearRetry, muted, startSynth, station?.streamUrl, stopSynth, volume])

  const scheduleReconnect = useCallback(() => {
    if (!wantPlaying.current) return
    if (retryTimer.current) return
    if (!hadPlayback.current || retryCount.current >= MAX_RETRIES) {
      wantPlaying.current = false
      hadPlayback.current = false
      setPhase('error')
      setMessage('Se perdió la conexión con la señal. Puedes reintentar ahora.')
      return
    }
    retryCount.current += 1
    const step = retryCount.current
    setPhase('reconnecting')
    setMessage(`Reconectando con la señal (intento ${step} de ${MAX_RETRIES})…`)
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null
      if (wantPlaying.current) void startPlayback({ isRetry: true })
    }, step * 2000)
  }, [startPlayback])

  // Switch channels cleanly when user clicks a channel or signature-space button
  const prevChannelRef = useRef(channelIndex)
  const prevAutoNonceRef = useRef(autoPlayNonce)
  useEffect(() => {
    const channelChanged = prevChannelRef.current !== channelIndex
    const forcedPlay = prevAutoNonceRef.current !== autoPlayNonce
    prevChannelRef.current = channelIndex
    prevAutoNonceRef.current = autoPlayNonce
    if (!channelChanged && !forcedPlay) return
    if (forcedPlay || wantPlaying.current || phase === 'playing') {
      retryCount.current = 0
      void startPlayback({ isRetry: false, targetIndex: channelIndex })
    } else {
      setPhase('idle')
      setMessage('')
    }
  }, [autoPlayNonce, channelIndex, phase, startPlayback])

  function toggle() {
    if (phase === 'playing' || phase === 'connecting' || phase === 'reconnecting' || synthRef.current.running || (audio.current && !audio.current.paused)) {
      clearRetry()
      wantPlaying.current = false
      hadPlayback.current = false
      retryCount.current = 0
      attempt.current += 1
      stopSynth()
      if (audio.current) audio.current.pause()
      setPhase('idle')
      setMessage('')
      return
    }
    const isRetry = phase === 'error'
    retryCount.current = 0
    void startPlayback({ isRetry, targetIndex: channelIndex })
  }

  function handleVolumeChange(event) {
    const value = Number(event.target.value)
    setVolume(value)
    const nextMuted = value === 0
    setMuted(nextMuted)
    if (audio.current) {
      audio.current.muted = nextMuted
      audio.current.volume = value / 100
    }
  }

  function toggleMute() {
    const nextMuted = !muted
    setMuted(nextMuted)
    if (audio.current) {
      audio.current.muted = nextMuted
      if (!nextMuted && volume === 0) {
        setVolume(50)
        audio.current.volume = 0.5
      }
    }
  }

  function stepChannel(delta) {
    const next = (channelIndex + delta + CHANNELS.length) % CHANNELS.length
    onSelectChannel(next)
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

  return <section className="radio-deck" data-phase={phase} aria-label="Reproductor de SitreRadio">
    {station?.streamUrl && <audio
      ref={audio}
      src={station.streamUrl}
      preload="none"
      onPlaying={() => {
        if (channelIndex !== 0) return
        clearRetry()
        hadPlayback.current = true
        retryCount.current = 0
        setPhase('playing')
        setMessage('')
      }}
      onWaiting={() => {
        if (channelIndex === 0 && wantPlaying.current && hadPlayback.current) {
          setPhase('reconnecting')
          setMessage('Reconectando con la señal…')
        }
      }}
      onStalled={() => {
        if (channelIndex === 0 && wantPlaying.current && hadPlayback.current) scheduleReconnect()
      }}
      onPause={() => {
        if (channelIndex === 0 && !wantPlaying.current) {
          setPhase(currentPhase => (currentPhase === 'error' ? 'error' : 'idle'))
        }
      }}
      onEnded={() => {
        if (channelIndex === 0 && wantPlaying.current) scheduleReconnect()
        else if (channelIndex === 0) setPhase('idle')
      }}
      onError={() => {
        if (channelIndex !== 0 || !attempt.current) return
        if (wantPlaying.current && hadPlayback.current) {
          scheduleReconnect()
        } else {
          clearRetry()
          wantPlaying.current = false
          hadPlayback.current = false
          setPhase('error')
          setMessage('No pudimos conectar con la señal. Puedes reintentar ahora.')
        }
      }}
    />}

    {/* Header bar inspired by reference image 3 */}
    <div className="deck-topbar">
      <div className="deck-topbar-title">
        <span className={'deck-dot' + (verifiedLive || phase === 'playing' ? ' is-live' : '')} aria-hidden="true" />
        <span>Reproductor Web Audio API</span>
        <span className="deck-sep" aria-hidden="true">•</span>
        <span>{verifiedLive ? 'En vivo' : usesLiveStream ? 'Señal directa' : 'Estudio digital'}</span>
      </div>
      <span className={'radio-phase radio-phase--' + stateInfo.tone}>{stateInfo.label}</span>
    </div>

    {/* Visual Stage with Image 1 (pexels.jpg) + Live Spectrum & Waveform + Transport */}
    <div className="deck-stage">
      <div className="deck-stage-backdrop" aria-hidden="true">
        <img
          src="/images/pexels.jpg"
          width="1920"
          height="1272"
          fetchPriority="high"
          alt=""
        />
        <div className="deck-stage-scrim" />
      </div>

      <div className="deck-stage-content">
        <div className="deck-stage-meta">
          <span className="deck-format-pill">
            {usesLiveStream ? 'SEÑAL EN VIVO • STEREO' : 'AUDIO SINTETIZADO • STEREO 48kHz'}
          </span>
        </div>

        <div className="deck-visualizer-wrap">
          <canvas
            ref={canvasRef}
            className="deck-canvas"
            width="520"
            height="136"
            aria-hidden="true"
          />
        </div>

        <div className="deck-transport-bar">
          <div className="deck-transport-buttons">
            <button
              type="button"
              className="deck-step-btn"
              aria-label="Canal anterior"
              onClick={() => stepChannel(-1)}
            >
              <PrevIcon />
            </button>

            <button
              type="button"
              className="radio-play-btn deck-play-circle"
              aria-label={buttonLabel}
              data-playing={phase === 'playing' ? 'true' : 'false'}
              aria-busy={isBusy || undefined}
              onClick={toggle}
            >
              {isBusy ? <SpinnerIcon /> : phase === 'playing' ? <PauseIcon /> : phase === 'error' ? <RetryIcon /> : <PlayIcon />}
            </button>

            <button
              type="button"
              className="deck-step-btn"
              aria-label="Canal siguiente"
              onClick={() => stepChannel(1)}
            >
              <NextIcon />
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
      </div>
    </div>

    {/* Bottom Now Playing + Channel Selector (Reference image 3) */}
    <div className="deck-footer">
      <div className="deck-now-playing">
        <p className="deck-on-air-line">
          <span className="deck-on-air-tag">{verifiedLive ? 'EN VIVO:' : 'AL AIRE:'}</span>{' '}
          <strong className="radio-track-title">{displayTitle}</strong>
        </p>
        <p className="deck-track-sub">{displaySubtitle}</p>
        {message && <p
          className={'radio-feedback' + (phase === 'error' ? ' radio-feedback--error' : '')}
          role={phase === 'error' ? 'alert' : 'status'}
          aria-live={phase === 'error' ? 'assertive' : 'polite'}
        >
          {message}
        </p>}
      </div>

      <div className="deck-channels-wrap">
        <p className="deck-channels-heading">Selector de canales</p>
        <div className="deck-channels" role="group" aria-label="Selector de canales">
          {CHANNELS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={'deck-channel-btn' + (idx === channelIndex ? ' is-active' : '')}
              aria-pressed={idx === channelIndex}
              onClick={() => onSelectChannel(idx)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  </section>
}

function SignatureSpaces({ onTuneChannel }) {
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
            <button type="button" className="radio-space-btn" onClick={() => onTuneChannel(1)}>
              Sintonizar Canal 2
            </button>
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
            <button type="button" className="radio-space-btn" onClick={() => onTuneChannel(2)}>
              Sintonizar Canal 3
            </button>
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
          {items.map(item => <article className="radio-entry radio-entry--glass" key={item.id}>
            <div className="radio-entry-head">
              <h3>{item.name}</h3>
            </div>
            {item.biography && <p className="radio-entry-copy">{item.biography}</p>}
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
  const [channelIndex, setChannelIndex] = useState(0)
  const [autoPlayNonce, setAutoPlayNonce] = useState(0)
  const station = useResource('', request, version)
  const retry = useCallback(() => setVersion(number => number + 1), [])

  const handleTuneChannel = useCallback(idx => {
    setChannelIndex(idx)
    setAutoPlayNonce(n => n + 1)
    document.getElementById('reproductor')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const effectiveStation = station.data || {
    name: portal.name,
    description: portal.description,
    streamUrl: '',
    status: 'unavailable',
  }

  return <>
    <section className="radio-hero" id="reproductor" aria-labelledby="station-name">
      <div className="container radio-hero-layout">
        <div className="radio-hero-header">
          <div className="radio-hero-identity">
            <p className="radio-kicker">Cabina digital • Transmisión online</p>
            <h1 id="station-name">{effectiveStation.name}</h1>
            {effectiveStation.description && <p className="lead radio-station-desc">{effectiveStation.description}</p>}
          </div>

          {station.error && <div className="radio-api-banner" role="alert">
            <span>La señal del servidor no respondió. Puedes reintentar o escuchar los canales de estudio.</span>
            <button type="button" className="radio-ghost-btn" onClick={retry}>Reintentar API</button>
          </div>}
          {station.loading && version > 0 && <p className="radio-api-status" role="status">Reconectando con la estación…</p>}
        </div>

        <PlayerDeck
          key={effectiveStation.streamUrl || 'synth-deck'}
          station={effectiveStation}
          channelIndex={channelIndex}
          onSelectChannel={setChannelIndex}
          autoPlayNonce={autoPlayNonce}
        />
      </div>
    </section>

    <SignatureSpaces onTuneChannel={handleTuneChannel} />
    <Week />
    <ProgramsSection />
    <StudioPresentersSection />
    <LiveShoutoutsWall />
  </>
}
