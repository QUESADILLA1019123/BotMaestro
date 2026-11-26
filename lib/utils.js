import config from '../config.js'

export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min

/** Hora y fecha actuales en la zona horaria configurada */
export function ahora () {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date())
  const p = Object.fromEntries(f.map(x => [x.type, x.value]))
  return { fecha: `${p.year}-${p.month}-${p.day}`, hhmm: `${p.hour}:${p.minute}`, min: (+p.hour) * 60 + (+p.minute) }
}

export const aMin = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m }
export const horaValida = s => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s)
export const normHora = s => { const [h, m = '00'] = String(s || '').split(':'); return `${String(h || '0').padStart(2, '0')}:${m.padStart(2, '0')}` }

/** ¿Está la hora actual dentro del rango [desde, hasta)? Soporta rangos que cruzan medianoche */
export function enRango (desde, hasta, minActual = ahora().min) {
  const a = aMin(desde); const b = aMin(hasta)
  return a <= b ? (minActual >= a && minActual < b) : (minActual >= a || minActual < b)
}

/** "30m" "2h" "1h30m" "90" (minutos) → minutos */
export function parseTiempo (s) {
  if (!s) return null
  s = s.toLowerCase().trim()
  if (/^\d+$/.test(s)) return +s
  const m = s.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/)
  if (!m || (!m[1] && !m[2])) return null
  return (+(m[1] || 0)) * 60 + (+(m[2] || 0))
}

export function fmtMin (min) {
  if (!min) return 'sin tiempo'
  const h = Math.floor(min / 60); const m = min % 60
  return [h ? `${h}h` : '', m ? `${m}m` : ''].join(' ').trim()
}

export function fmtDur (ms) {
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400); const h = Math.floor(s % 86400 / 3600)
  const m = Math.floor(s % 3600 / 60); const ss = s % 60
  const base = [h, m, ss].map(n => String(n).padStart(2, '0')).join(':')
  return d ? `${d}d ${base}` : base
}

/** "1,3,5-7" → [1,3,5,6,7] */
export function parseLista (s) {
  const out = new Set()
  for (const parte of String(s || '').split(/[,\s]+/).filter(Boolean)) {
    const r = parte.match(/^(\d+)-(\d+)$/)
    if (r) {
      let a = +r[1]; let b = +r[2]
      if (a > b) { const t = a; a = b; b = t } // "7-5" se entiende como "5-7"
      for (let i = a; i <= b && out.size < 10000; i++) out.add(i) // tope: un rango enorme (ej. 1-99999999) ya no congela el bot
    } else if (/^\d+$/.test(parte) && out.size < 10000) out.add(+parte)
  }
  return [...out]
}

/** Lista de slots a partir de "3", "1,2", "todo" */
export function parseSlots (arg, max) {
  if (!arg) return []
  if (/^(todo|todos|all)$/i.test(arg)) return Array.from({ length: max }, (_, i) => i + 1)
  return parseLista(arg).filter(n => n >= 1 && n <= max)
}

export const numDeJid = jid => String(jid || '').split('@')[0].split(':')[0]

/** México: 521XXXXXXXXXX y 52XXXXXXXXXX son el mismo número */
export const normNum = n => { n = String(n || '').replace(/\D/g, ''); return /^521\d{10}$/.test(n) ? '52' + n.slice(3) : n }
