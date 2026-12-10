import { SaxesParser } from 'saxes'
import { failure } from './security.mjs'

const validNamespaces = new Set(['','http://www.topografix.com/GPX/1/0','http://www.topografix.com/GPX/1/1'])
const maxPoints = 10000

export function parseGpx(input) {
  const segments = []
  const stack = []
  let segment
  let rootNamespace
  let count = 0
  const parser = new SaxesParser({ xmlns:true })
  const invalid = () => { throw failure(415,'El archivo GPX no es válido.') }
  parser.on('error',invalid)
  parser.on('doctype',invalid)
  parser.on('opentag',tag => {
    if (!stack.length) {
      if (tag.local !== 'gpx' || !validNamespaces.has(tag.uri)) invalid()
      rootNamespace = tag.uri
    }
    if (stack.length >= 32) invalid()
    stack.push(tag.uri === rootNamespace ? tag.local : '')
    const path = stack.join('/')
    if (path === 'gpx/trk/trkseg' || path === 'gpx/rte') {
      if (segments.length >= 100) throw failure(400,'El GPX admite hasta 100 segmentos.')
      segment = []
    }
    if (path !== 'gpx/trk/trkseg/trkpt' && path !== 'gpx/rte/rtept') return
    if (++count > maxPoints) throw failure(400,'El GPX admite hasta 10,000 puntos.')
    const number = key => {
      const attribute = tag.attributes[key]
      const raw = attribute?.value
      return raw && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? Number(raw) : NaN
    }
    const lat = number('lat')
    const lon = number('lon')
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) invalid()
    segment.push([lat,lon])
  })
  parser.on('closetag',() => {
    const path = stack.join('/')
    if (path === 'gpx/trk/trkseg' || path === 'gpx/rte') {
      if (segment.length > 1) segments.push(segment)
      segment = undefined
    }
    stack.pop()
  })
  try {
    parser.write(new TextDecoder('utf-8',{ fatal:true }).decode(input)).close()
  } catch (error) {
    if (error.statusCode) throw error
    invalid()
  }
  if (!segments.length) throw failure(400,'El GPX debe incluir una ruta o un tramo con al menos dos puntos.')
  const trk = segments.map(points => '<trkseg>' + points.map(([lat,lon]) =>
    `<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"/>`).join('') + '</trkseg>').join('')
  const data = Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<gpx version="1.1" creator="SitreRadio" xmlns="http://www.topografix.com/GPX/1/1"><trk>' + trk + '</trk></gpx>\n')
  return { segments,data }
}
