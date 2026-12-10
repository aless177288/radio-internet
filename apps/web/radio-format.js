export const days = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
export const kinds = { add:'Especial', replace:'Sustitución', cancel:'Cancelación', regular:'Semanal' }
export function timeLabel(minutes) {
  if (minutes === null || minutes === undefined) return ''
  const value = minutes % 1440
  return [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2,'0')).join(':')
}
export function intervalLabel(start,end) {
  return timeLabel(start) + ' – ' + timeLabel(end) + (end >= 1440 ? ' (+1 día)' : '')
}
export function offsetDay(day, delta) {
  const result = new Date(day + 'T00:00:00Z')
  result.setUTCDate(result.getUTCDate() + delta)
  return result.toISOString().slice(0,10)
}
export function dateLabel(day) {
  return new Intl.DateTimeFormat('es-MX', { dateStyle:'medium',timeZone:'UTC' })
    .format(new Date(day + 'T00:00:00Z'))
}
