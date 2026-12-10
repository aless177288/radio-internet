// The browser plays the configured stream directly. Only this deployment-owned
// Icecast endpoint is queried for status. Portal edits cannot change its host.
const unavailable = () => ({ status:'unavailable', observedAt:null, connections:null, peak:null, uniqueListeners:null })

export function icecastProvider() {
  const { RADIO_ICECAST_STATUS_URL: address, RADIO_ICECAST_MOUNT: mount, RADIO_ICECAST_STREAM_URL: expectedStream } = process.env
  if (!address && !mount && !expectedStream) return async () => unavailable()
  const url = new URL(address || '')
  if (url.protocol !== 'https:' || url.username || url.password || !mount?.startsWith('/')) {
    throw new Error('Configura una URL HTTPS y un punto de montaje válidos para Icecast.')
  }
  const expected = new URL(expectedStream || '')
  if (expected.protocol !== 'https:' || expected.username || expected.password || expected.pathname !== mount) {
    throw new Error('La URL de audio de Icecast debe corresponder al punto de montaje.')
  }
  let cachedAt = 0
  let pending
  const metric = value => Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null
  return streamUrl => {
    if (streamUrl !== expected.href) return Promise.resolve(unavailable())
    if (Date.now() - cachedAt >= 30000 || !pending) {
      cachedAt = Date.now()
      pending = (async () => {
        try {
          const response = await fetch(url, { signal:AbortSignal.timeout(3000), redirect:'error' })
          if (!response.ok) return unavailable()
          const stats = (await response.json()).icestats
          if (!stats || typeof stats !== 'object') return unavailable()
          const sources = Array.isArray(stats.source) ? stats.source : stats.source ? [stats.source] : []
          const source = sources.find(item => {
            try { return new URL(item.listenurl).pathname === mount } catch { return false }
          })
          return source ? {
            status:'live', observedAt:new Date().toISOString(), connections:metric(source.listeners),
            peak:metric(source.listener_peak), uniqueListeners:null, provider:'Icecast',
          } : unavailable()
        } catch {
          return unavailable()
        }
      })()
    }
    return pending
  }
}
