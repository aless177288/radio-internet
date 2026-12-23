import Lake from './Lake'
import React, {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import services from './catalog.json'
import '@fontsource-variable/inter'
import './style.css'

const defaultStatus = 'Señal sin configurar'
const bars = [12,22,35,17,28,48,58,31,19,39,64,47,26,14,33,53,40,20,12,28,17,34,51,66,44,27,14,23,37,18,10,20,37,44,23,15]

function Brand() {
  return <a href="#" className="brand"><span className="mark" aria-hidden="true">{[9,17,23,14,8].map((height,i) => <i key={i} style={{height}}/>)}</span><span>sitre<strong>radio</strong></span></a>
}

function App() {
  const audio = useRef(null)
  const dialog = useRef(null)
  const [stream,setStream] = useState('')
  const [playing,setPlaying] = useState(false)
  const [feedback,setFeedback] = useState('')
  const [volume,setVolume] = useState(.8)
  const [service,setService] = useState('')
  const [saving,setSaving] = useState(false)
  const [result,setResult] = useState(null)

  useEffect(() => {
    fetch('/api/radio').then(response => {
      if (!response.ok) throw new Error()
      return response.json()
    }).then(config => setStream(config.streamUrl || '')).catch(() => setFeedback('La configuración de radio no está disponible.'))
  }, [])

  useEffect(() => { audio.current.volume = volume }, [volume])

  async function toggle() {
    if (!stream) {
      setFeedback('La señal oficial se activará cuando se configure la URL de transmisión.')
      return
    }
    if (!audio.current.paused) {
      audio.current.pause()
      return
    }
    setFeedback('Conectando…')
    try {
      await audio.current.play()
      setFeedback('')
    } catch {
      setFeedback('No se pudo conectar con la señal. Intenta nuevamente.')
    }
  }

  function quote(id = '') {
    setService(id)
    setResult(null)
    dialog.current.showModal()
  }

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setResult(null)
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    try {
      const response = await fetch('/api/cotizaciones', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(values)
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.message || 'Intenta nuevamente.')
      form.reset()
      setService('')
      setResult({success:true,text:'Solicitud recibida. Folio: ' + data.id})
    } catch (error) {
      setResult({success:false,text:error.message || 'No se pudo registrar tu solicitud.'})
    } finally { setSaving(false) }
  }

  return <>
    <header className="header"><div className="wrap nav">
      <Brand/>
      <nav aria-label="Principal"><a href="#radio">Radio</a><a href="#impresos">Impresos</a></nav>
      <button className="outline" onClick={() => quote()}>Cotizar proyecto <span className="arrow" aria-hidden="true"/></button>
    </div></header>
    <main>
      <section className="hero wrap" id="radio" aria-labelledby="hero-title">
        <Lake/>
        <div className="hero-content">
          <div className="eyebrow"><span className="dot"/> RADIO POR INTERNET</div>
          <h1 id="hero-title">Música para<br/><em>respirar.</em></h1>
          <p>Tu pausa del día, en SitreRadio. Escúchanos donde estés, a tu ritmo.</p>
          <button className="primary" onClick={toggle}><span className={playing ? 'pause-icon' : 'play-icon'} aria-hidden="true"/> {playing ? 'Pausar radio' : 'Escuchar radio'}</button>
        </div>
      </section>
      <section className="player wrap" aria-label="Reproductor de SitreRadio">
        <audio ref={audio} src={stream || undefined} preload="none" onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => {setPlaying(false); if(stream) setFeedback('La señal no está disponible en este momento.')}}/>
        <div className="play-info"><button className="round" onClick={toggle} aria-label={playing ? 'Pausar radio' : 'Reproducir radio'}><span className={playing ? 'pause-icon' : 'play-icon'} aria-hidden="true"/></button>
          <div><strong>SitreRadio</strong><small>{playing ? 'Transmitiendo en vivo' : stream ? 'Radio online' : defaultStatus}</small></div></div>
        <div className={'wave' + (playing ? ' active' : '')} aria-hidden="true">{bars.map((height,i) => <i key={i} style={{height:height*.64,animationDelay:(i%9)*-0.09+'s'}}/>)}</div>
        <label className="volume"><span aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8m3-11q7 7 0 14"/></svg></span><input aria-label="Volumen" type="range" min="0" max="1" step=".01" value={volume} onChange={e => setVolume(Number(e.target.value))}/></label>
        <p className="feedback" role="status">{feedback}</p>
      </section>
      <section className="printing wrap" id="impresos" aria-labelledby="print-title">
        <div className="print-feature">
          <div className="print-photo" role="img" aria-label="Muestras de papelería y publicidad impresa en tonos azules"/>
          <div className="print-text">
            <div className="eyebrow"><span className="dot"/> AGENCIA DE IMPRESOS</div>
            <h2 id="print-title">Publicidad<br/><em>que se ve.</em></h2>
            <p>De una tarjeta a una lona, llevamos tu identidad a los materiales que tu marca necesita.</p>
            <a className="outline" href="#servicios">Ver servicios <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        <div className="service-heading" id="servicios"><h2>Servicios de impresión</h2><button className="outline" onClick={() => quote()}>Solicitar cotización</button></div>
        <div className="services">{services.map(item => <button key={item.id} onClick={() => quote(item.id)} className="service"><strong>{item.name}</strong><span>{item.description}</span><span className="arrow" aria-hidden="true"/></button>)}</div>
      </section>
    </main>
    <footer className="wrap footer"><Brand/><span>Radio online · Impresos publicitarios</span><a href="#">Volver arriba ↑</a></footer>
    <dialog ref={dialog} onCancel={event => {if (saving) event.preventDefault()}}>
      <button className="close" aria-label="Cerrar formulario" disabled={saving} onClick={() => dialog.current.close()}>×</button>
      <h2>Solicitar cotización</h2>
      {result?.success ? <p role="status">{result.text}</p> : <form onSubmit={submit}>
        <label>Servicio<select name="service" value={service} onChange={e => setService(e.target.value)}><option value="">Por definir</option>{services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Nombre<input name="name" autoComplete="name" maxLength="150" required/></label>
        <div className="fields"><label>Teléfono<input name="phone" type="tel" autoComplete="tel" maxLength="30" required/></label><label>Correo (opcional)<input name="email" type="email" autoComplete="email" maxLength="255"/></label></div>
        <label>Cantidad (opcional)<input name="quantity" type="number" min="1" max="2147483647"/></label>
        <label>¿Qué necesitas imprimir?<textarea name="requirements" rows="3" maxLength="4000" required/></label>
        <button className="primary" disabled={saving}>{saving ? 'Enviando…' : 'Enviar solicitud'}</button>
        {result && <p role="alert">{result.text}</p>}
      </form>}
    </dialog>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
