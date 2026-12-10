import { failure } from './security.mjs'

const dayMinutes = 1440
const dayMs = 86400000
export function dayNumber(value) {
  const parsed = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || Number(value.slice(0, 4)) < 1900) {
    throw failure(400, 'Introduce una fecha válida.')
  }
  return parsed.getTime() / dayMs
}
export const isoDay = day => new Date(day * dayMs).toISOString().slice(0, 10)
export const weekday = day => ((day + 3) % 7 + 7) % 7 + 1
const weekdayOffset = (wanted, day) => (wanted - weekday(day) + 7) % 7
export function localToday(timezone) {
  const parts = new Intl.DateTimeFormat('en', { timeZone:timezone, year:'numeric', month:'2-digit', day:'2-digit' })
    .formatToParts(new Date())
  const get = type => parts.find(part => part.type === type).value
  return dayNumber(get('year') + '-' + get('month') + '-' + get('day'))
}
export function timeRange(start, end, overnight) {
  const minutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  const from = minutes(start)
  const to = minutes(end) + (overnight ? dayMinutes : 0)
  if (to <= from || to - from >= dayMinutes) throw failure(400, 'La emisión debe durar más de cero y menos de 24 horas.')
  return [from, to]
}

const overlaps = (a, b, c, d) => a < d && c < b
export function regularConflict(a, b) {
  for (const shift of [-1, 0, 1]) {
    if ((a.weekday - 1 + shift + 7) % 7 + 1 !== b.weekday) continue
    if (!overlaps(a.start, a.end, b.start + shift * dayMinutes, b.end + shift * dayMinutes)) continue
    const lower = Math.max(a.from, b.from - shift)
    const upper = Math.min(a.until ?? Infinity, (b.until ?? Infinity) - shift)
    const occurrence = lower + weekdayOffset(a.weekday, lower)
    if (occurrence < upper) return occurrence
  }
  return null
}

export function applies(schedule, day) {
  return !schedule.superseded && schedule.weekday === weekday(day) && schedule.from <= day && day < (schedule.until ?? Infinity)
}

export function effective(schedules, exceptions, from, until) {
  const replaced = new Set(exceptions.filter(item => item.scheduleId).map(item => item.scheduleId + ':' + item.day))
  const episodes = []
  function append(item, day, kind) {
    const absoluteStart = day * dayMinutes + item.start
    const absoluteEnd = day * dayMinutes + item.end
    if (overlaps(absoluteStart, absoluteEnd, from * dayMinutes, until * dayMinutes)) {
      episodes.push({ programId:item.programId, day, start:item.start, end:item.end, kind, absoluteStart, absoluteEnd })
    }
  }
  for (const schedule of schedules) {
    if (schedule.superseded) continue
    const start = Math.max(from - 1, schedule.from)
    const end = Math.min(until, schedule.until ?? Infinity)
    for (let day = start + weekdayOffset(schedule.weekday, start); day < end; day += 7) {
      if (!replaced.has(schedule.id + ':' + day)) append(schedule, day, 'regular')
    }
  }
  for (const item of exceptions) {
    if (item.kind !== 'cancel' && item.day >= from - 1 && item.day < until) append(item, item.day, item.kind)
  }
  return episodes.sort((a,b) => a.absoluteStart - b.absoluteStart)
}

export function checkExceptions(schedules, exceptions, today) {
  const originals = new Map(schedules.map(item => [item.id,item]))
  const dates = new Set([today])
  for (const item of exceptions) {
    if (item.day < today) continue
    if (item.scheduleId && (!originals.has(item.scheduleId) || !applies(originals.get(item.scheduleId), item.day))) {
      throw failure(409, 'El horario dejaría sin emisión original una excepción del ' + isoDay(item.day) + '.')
    }
    dates.add(item.day)
  }
  for (const day of dates) {
    const episodes = effective(schedules, exceptions, day, day + 2)
    for (let i = 1; i < episodes.length; i++) {
      if (episodes[i].absoluteStart < episodes[i - 1].absoluteEnd) {
        throw failure(409, 'Hay emisiones superpuestas cerca del ' + isoDay(day) + '.')
      }
    }
  }
}
