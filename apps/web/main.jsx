import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import './style.css'
import Panel from './Panel.jsx'
import Radio from './Radio.jsx'
import Printing from './Printing.jsx'
import Cycling from './Cycling.jsx'
import Magazine from './Magazine.jsx'
import PublicLayout from './PublicLayout.jsx'
import { api } from './api.js'

const resetToken = new URLSearchParams(location.hash.slice(1)).get('reset')
if (resetToken && location.pathname === '/admin') history.replaceState(null, '', '/admin')

const fallbackPortal = { name:'SitreRadio', description:'', contactEmail:'', timezone:'America/Monterrey' }

function request(path, data, csrfToken) {
  return api('auth/' + path, { method:data === undefined ? 'GET' : 'POST', data, csrfToken })
}

function Access({ portal, setPortal }) {
  const [session, setSession] = useState(null)
  const [view, setView] = useState(resetToken ? 'reset' : 'loading')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [askCode, setAskCode] = useState(false)
  const [setup, setSetup] = useState(null)
  const [codes, setCodes] = useState([])

  const loadSession = useCallback(async () => {
    try {
      setSession(await request('session'))
      setView('account')
    } catch (problem) {
      setSession(null)
      setView('login')
      if (problem.status !== 401) setError(problem.message)
    }
  }, [])

  useEffect(() => { if (!resetToken) void loadSession() }, [loadSession])

  function go(next) {
    setError('')
    setMessage('')
    setAskCode(false)
    setView(next)
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    try {
      if (view === 'login') {
        const result = await request('login', data)
        if (result.requiresTwoFactor) setAskCode(true)
        else {
          form.reset()
          setAskCode(false)
          await loadSession()
        }
      } else if (view === 'recover') {
        await request('password-reset/request', data)
        form.reset()
        setMessage('Si el correo tiene acceso, recibirá un enlace de recuperación.')
      } else if (view === 'reset') {
        await request('password-reset/confirm', { ...data, token: resetToken })
        form.reset()
        go('login')
        setMessage('Contraseña actualizada. Ya puedes iniciar sesión.')
      } else {
        const method = session.user.twoFactor ? 'disable' : setup ? 'confirm' : 'setup'
        const result = await request('totp/' + method, data, session.csrfToken)
        form.reset()
        if (method === 'setup') setSetup(result)
        else {
          setSetup(null)
          setCodes(result?.recoveryCodes || [])
          await loadSession()
          setMessage(method === 'confirm' ? 'Verificación en dos pasos activada.' : 'Verificación en dos pasos desactivada.')
        }
      }
    } catch (problem) {
      setError(problem.message)
    } finally { setBusy(false) }
  }

  async function logout() {
    setBusy(true)
    setError('')
    try {
      await request('logout', {}, session.csrfToken)
      setSession(null)
      setCodes([])
      setSetup(null)
      go('login')
    } catch (problem) {
      if (problem.status === 401) {
        setSession(null)
        setCodes([])
        setSetup(null)
        go('login')
      } else setError(problem.message)
    } finally { setBusy(false) }
  }

  const password = (current = true) => <label>{current ? 'Contraseña' : 'Nueva contraseña'}<input
    name="password" type="password" autoComplete={current ? 'current-password' : 'new-password'}
    minLength={current ? 1 : 12} maxLength="128" required /></label>
  const factorCode = <label>Código de autenticación o recuperación<input
    name="code" autoComplete="one-time-code" minLength="6" maxLength="40" required /></label>
  const account = view === 'account' && session

  if (account) return <Panel session={session} refreshSession={loadSession} logout={logout} busy={busy} portal={portal} setPortal={setPortal}>
      <h2>Verificación en dos pasos</h2>
      {setup && <p>Agrega esta clave a tu aplicación autenticadora para {portal.name} y confirma con el código generado.<br /><code>{setup.secret}</code></p>}
      {codes.length > 0 && <section><p>Guarda estos códigos de recuperación. Cada uno se puede usar una vez.</p>
        <ul>{codes.map(code => <li key={code}><code>{code}</code></li>)}</ul>
        <button className="text-button" onClick={() => setCodes([])}>Ocultar códigos</button>
      </section>}
      <form className="panel-form" onSubmit={submit}>
        {password()}
        {(setup || session.user.twoFactor) && factorCode}
        <button disabled={busy}>{session.user.twoFactor ? 'Desactivar verificación' : setup ? 'Confirmar código' : 'Configurar verificación'}</button>
      </form>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </Panel>

  return <main className="access">
    <a href="/">{portal.name}</a>
    <h1>Acceso privado</h1>
    {view === 'loading' && <p role="status">Comprobando sesión…</p>}
    {view === 'login' && <>
      <form onSubmit={submit}>
        <label>Correo<input name="email" type="email" autoComplete="username" maxLength="254" required /></label>
        {password()}
        {askCode && factorCode}
        <button disabled={busy}>Iniciar sesión</button>
      </form>
      <button className="text-button" disabled={busy} onClick={() => go('recover')}>Olvidé mi contraseña</button>
    </>}
    {view === 'recover' && <>
      <h2>Recuperar acceso</h2>
      <form onSubmit={submit}>
        <label>Correo<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
        <button disabled={busy}>Enviar enlace</button>
      </form>
      <button className="text-button" disabled={busy} onClick={() => go('login')}>Volver al acceso</button>
    </>}
    {view === 'reset' && <form onSubmit={submit}>{password(false)}<button disabled={busy}>Guardar contraseña</button></form>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </main>
}

function App() {
  const [portal, setPortal] = useState(fallbackPortal)
  useEffect(() => {
    const controller = new AbortController()
    api('portal', { signal:controller.signal }).then(setPortal).catch(() => {})
    return () => controller.abort()
  }, [])
  const path = location.pathname
  const ride = /^\/ciclismo\/paseos\/([0-9a-f-]{36})$/i.exec(path)
  const magazine = path === '/revista' || path.startsWith('/revista/')
  const section = magazine ? 'revista' : path === '/impresos' ? 'impresos' : path === '/ciclismo' || ride ? 'ciclismo' : 'radio'
  const titles = { radio:'Radio',impresos:'Impresos',ciclismo:'Ciclismo',revista:'Revista Anáhuac Magazzine' }
  const pageTitle = path === '/admin' ? 'Administración' : titles[section]
  useEffect(() => { document.title = pageTitle + ' · ' + portal.name }, [pageTitle,portal.name])

  if (path === '/admin') return <Access portal={portal} setPortal={setPortal} />
  return <PublicLayout portal={portal} section={section}>
    {section === 'impresos' ? <Printing /> : section === 'ciclismo'
      ? <Cycling rideId={ride?.[1]} /> : section === 'revista' ? <Magazine /> : <Radio portal={portal} />}
  </PublicLayout>
}

createRoot(document.getElementById('root')).render(<App />)
