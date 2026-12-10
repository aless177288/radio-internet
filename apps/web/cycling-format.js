export const difficulties = { easy:'Fácil',intermediate:'Intermedia',advanced:'Avanzada' }
export const cyclingDate = (date,timezone) =>
  new Intl.DateTimeFormat('es-MX',{ dateStyle:'full',timeStyle:'short',timeZone:timezone }).format(new Date(date))
