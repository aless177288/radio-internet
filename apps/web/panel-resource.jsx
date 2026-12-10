import React, { useEffect, useState } from 'react'

export function useResource(path, request, version = 0) {
  const [state, setState] = useState({ loading:true })
  useEffect(() => {
    const controller = new AbortController()
    setState({ loading:true })
    request(path, { signal:controller.signal }).then(
      data => { if (!controller.signal.aborted) setState({ data }) },
      error => { if (!controller.signal.aborted) setState({ error:error.message }) }
    )
    return () => controller.abort()
  }, [path, request, version])
  return state
}

export function Content({ resource, children }) {
  if (resource.loading) return <p role="status">Cargando…</p>
  if (resource.error) return <p role="alert">{resource.error}</p>
  return children(resource.data)
}

export function useAction(after) {
  const [state, setState] = useState({})
  async function run(operation) {
    setState({ busy:true })
    try {
      await operation()
      setState({ done:true })
      after?.()
    } catch (error) {
      setState({ error:error.message })
    }
  }
  return [state, run]
}

export function Status({ state }) {
  return state.error ? <p role="alert">{state.error}</p> : state.done ? <p role="status">Cambios guardados.</p> : null
}
