import React, { useState } from 'react'
import { api } from './api.js'
import './studio-chat.css'

export default function StudioChat() {
  const [status,setStatus] = useState({})
  async function send(event) {
    event.preventDefault()
    if (status.busy) return
    const form = event.currentTarget
    const {name,message} = Object.fromEntries(new FormData(form))
    if (!name.trim() || !message.trim()) {
      setStatus({error:'Escribe tu nombre y un mensaje.'})
      return
    }
    setStatus({busy:true})
    try {
      await api('chat/mensajes',{method:'POST',data:{name,message}})
      form.elements.namedItem('message').value = ''
      setStatus({sent:true})
    } catch (error) {
      setStatus({error:error.message})
    }
  }
  return <details className="studio-chat">
    <summary>Escribir a cabina</summary>
    <div className="studio-chat-body">
      <p>Tu mensaje solo lo verá el equipo de SitreRadio.</p>
      <form onSubmit={send}>
        <label>Tu nombre<input name="name" required maxLength={80} autoComplete="name" readOnly={status.busy} /></label>
        <label>Mensaje para cabina<textarea name="message" required maxLength={500} rows={3} readOnly={status.busy} /></label>
        <button disabled={status.busy}>{status.busy ? 'Enviando…' : 'Enviar mensaje'}</button>
        {status.sent && <p role="status">Mensaje enviado a cabina.</p>}
        {status.error && <p role="alert">{status.error}</p>}
      </form>
    </div>
  </details>
}
