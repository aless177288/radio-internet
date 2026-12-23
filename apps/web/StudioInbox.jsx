import React, { useEffect, useState } from 'react'
import './studio-chat.css'

const refreshMs = 4000
const endpoint = 'admin/chat'

export default function StudioInbox({request,timezone}) {
  const [history,setHistory] = useState([])
  const [revision,setRevision] = useState(0)
  const [snapshot,setSnapshot] = useState(null)
  const [loadError,setLoadError] = useState('')
  const [marking,setMarking] = useState(null)
  const [markError,setMarkError] = useState('')
  const before = history.at(-1) || ''
  const page = snapshot?.before === before ? snapshot.data : null

  useEffect(() => {
    const controller = new AbortController()
    let timer
    let pending = false
    async function load() {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const query = before ? '?' + new URLSearchParams({before}) : ''
        const data = await request(endpoint + query,{signal:controller.signal})
        if (!controller.signal.aborted) {
          setSnapshot({before,data})
          setLoadError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message)
      } finally {
        pending = false
        if (!before && !controller.signal.aborted && !document.hidden) timer = setTimeout(load,refreshMs)
      }
    }
    function onVisibility() {
      clearTimeout(timer)
      if (!before && !document.hidden) void load()
    }
    void load()
    document.addEventListener('visibilitychange',onVisibility)
    return () => {
      controller.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange',onVisibility)
    }
  },[request,before,revision])

  async function markRead(id) {
    setMarking(id)
    setMarkError('')
    try {
      await request(endpoint + '/' + id + '/lectura',{method:'PUT'})
      setRevision(value => value + 1)
    } catch (error) {
      setMarkError(error.message)
    } finally {
      setMarking(null)
    }
  }

  const date = new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'short',timeZone:timezone})
  return <section className="studio-inbox">
    <h1>Chat de cabina</h1>
    <p>Los mensajes nuevos aparecen aquí automáticamente.</p>
    {loadError && <p role="alert">{loadError}</p>}
    {markError && <p role="alert">{markError}</p>}
    {!page && !loadError && <p role="status">Cargando mensajes…</p>}
    {page && !page.messages.length && <p>Aún no hay mensajes en esta página.</p>}
    {page?.messages.length > 0 && <ol className="studio-inbox-list" aria-label="Mensajes de cabina">
      {page.messages.map(item => <li className="studio-inbox-message" key={item.id}>
        <div className="studio-message-heading">
          <strong>{item.name}</strong>
          <time dateTime={item.sentAt}>{date.format(new Date(item.sentAt))}</time>
        </div>
        <p>{item.message}</p>
        {item.readAt ? <small>Leído</small>
          : <button type="button" className="secondary" disabled={marking !== null}
              onClick={() => void markRead(item.id)}>Marcar como leído</button>}
      </li>)}
    </ol>}
    {(history.length > 0 || page?.next) && <nav className="pager" aria-label="Paginación del chat">
      {history.length > 0 && <button className="secondary" type="button" onClick={() => setHistory(history.slice(0,-1))}>Más recientes</button>}
      {page?.next && <button className="secondary" type="button" onClick={() => setHistory([...history,page.next])}>Anteriores</button>}
    </nav>}
  </section>
}
