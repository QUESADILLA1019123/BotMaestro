// 🎨 Gráficos e imágenes del bot (tarjeta de perfil, gráfica, flyers).
// Todo se dibuja como SVG con texto vectorial incrustado (lib/fuente.js) y se convierte a PNG con `sharp`
// (ya viene instalado junto con Baileys). Si algo falla, los comandos responden con la versión de texto.
import { FUENTE } from './fuente.js'

const esc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]))
const num = n => Number(n || 0).toLocaleString('es-MX')

/* ───────── texto vectorial ───────── */
function medir (s, size, w = 'r') {
  const F = FUENTE[w]; let a = 0
  for (const ch of String(s)) a += (F[ch] || F['?'] || [600])[0]
  return a * size / FUENTE.upm
}
export function txt (x, y, s, size, fill, { w = 'r', anchor = 'start', op = 1 } = {}) {
  const F = FUENTE[w]; const k = size / FUENTE.upm
  const ancho = medir(s, size, w)
  const x0 = anchor === 'middle' ? x - ancho / 2 : anchor === 'end' ? x - ancho : x
  let cx = 0; let g = ''
  for (const ch of String(s)) {
    const gl = F[ch]
    if (!gl) { cx += F['?'][0] * 0.6; continue } // emojis y símbolos raros: se omiten en las imágenes
    if (gl[1]) g += `<path transform="translate(${cx.toFixed(0)},0)" d="${gl[1]}"/>`
    cx += gl[0]
  }
  return `<g transform="translate(${x0.toFixed(1)},${y}) scale(${k.toFixed(5)},${(-k).toFixed(5)})" fill="${fill}" opacity="${op}">${g}</g>`
}
/** Parte un texto en líneas que quepan en `max` px */
function envolver (s, size, max, w = 'b') {
  const pal = String(s).split(/\s+/).filter(Boolean); const out = []; let l = ''
  for (const p of pal) {
    const t = l ? l + ' ' + p : p
    if (medir(t, size, w) > max && l) { out.push(l); l = p } else l = t
  }
  if (l) out.push(l)
  return out
}

/* ───────── piezas ───────── */
const fondo = (w, h, c1, c2, c3) => `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="0.55" stop-color="${c2}"/><stop offset="1" stop-color="${c3}"/></linearGradient>
<linearGradient id="ac" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#bg)"/>`
const tarjeta = (x, y, w, h, r = 22, op = 0.55) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#0b0b18" opacity="${op}" stroke="#ffffff" stroke-opacity="0.08"/>`
const pista = (x, y, w, h = 14) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#ffffff" opacity="0.1"/>`
const relleno = (x, y, w, frac, color, h = 14) => { const ww = Math.max(h, w * Math.min(1, Math.max(0, frac))); return frac > 0 ? `<rect x="${x}" y="${y}" width="${ww.toFixed(1)}" height="${h}" rx="${h / 2}" fill="${color}"/>` : '' }
const colorFrac = f => f > 0.5 ? '#22c55e' : f > 0.2 ? '#f59e0b' : '#ef4444'
const svgDoc = (w, h, cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${cuerpo}</svg>`

/** Anillo de progreso (0..1) */
function anillo (cx, cy, r, frac, color, grosor = 14) {
  const c = 2 * Math.PI * r; const f = Math.min(1, Math.max(0, frac))
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#ffffff" stroke-opacity="0.1" stroke-width="${grosor}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${grosor}" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/>`
}

/** Barras verticales: datos = [{etq, v, v2?}] (v2 se apila en rojo) */
function barras (x, y, w, h, datos, { color = '#8b5cf6', resaltar = [], mostrar = true, tam = 15 } = {}) {
  const max = Math.max(1, ...datos.map(d => (d.v || 0) + (d.v2 || 0)))
  const n = datos.length; const gap = Math.min(10, w / n * 0.25); const bw = (w - gap * (n - 1)) / n
  let s = `<line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="#fff" stroke-opacity="0.15"/>`
  datos.forEach((d, i) => {
    const bx = x + i * (bw + gap); const hh = (d.v || 0) / max * (h - 30); const h2 = (d.v2 || 0) / max * (h - 30)
    const col = resaltar.includes(i) ? '#f59e0b' : color
    if (d.v > 0) s += `<rect x="${bx.toFixed(1)}" y="${(y + h - hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(3, hh).toFixed(1)}" rx="${Math.min(8, bw / 3).toFixed(1)}" fill="${col}"/>`
    else s += `<rect x="${bx.toFixed(1)}" y="${y + h - 3}" width="${bw.toFixed(1)}" height="3" rx="1.5" fill="#fff" opacity="0.18"/>`
    if (h2 > 0) s += `<rect x="${bx.toFixed(1)}" y="${(y + h - hh - h2).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(3, h2).toFixed(1)}" rx="${Math.min(8, bw / 3).toFixed(1)}" fill="#ef4444"/>`
    if (mostrar && d.v > 0) s += txt(bx + bw / 2, y + h - hh - h2 - 8, num(d.v), tam, '#e5e7eb', { w: 'b', anchor: 'middle' })
    s += txt(bx + bw / 2, y + h + tam + 8, d.etq, tam, '#9ca3af', { anchor: 'middle' })
  })
  return s
}

/* ───────── TARJETA DE PERFIL ───────── */
export function perfilSVG (d) {
  const W = 1000; const H = 760
  let s = fondo(W, H, '#0f0c29', '#2a2560', '#1b1b3a')
  s += `<circle cx="920" cy="70" r="170" fill="#8b5cf6" opacity="0.12"/><circle cx="60" cy="720" r="150" fill="#06b6d4" opacity="0.10"/>`
  // encabezado
  s += txt(48, 78, String(d.nombre || 'Mi bot').slice(0, 26), 46, '#ffffff', { w: 'b' })
  s += txt(50, 112, '+' + d.numero, 19, '#a5b4fc')
  const pc = d.conectado ? '#22c55e' : '#ef4444'
  s += `<rect x="${W - 268}" y="44" width="220" height="46" rx="23" fill="${pc}" opacity="0.18"/><circle cx="${W - 244}" cy="67" r="8" fill="${pc}"/>` + txt(W - 226, 74, d.conectado ? 'CONECTADO' : 'DESCONECTADO', 19, pc, { w: 'b' })
  // nivel
  s += tarjeta(40, 140, 920, 112)
  s += anillo(104, 196, 38, d.nivel.frac, '#fbbf24', 11) + txt(104, 205, String(d.nivel.idx + 1), 28, '#fbbf24', { w: 'b', anchor: 'middle' })
  s += txt(168, 184, 'Nivel ' + d.nivel.nombre, 30, '#ffffff', { w: 'b' })
  s += txt(168, 214, d.nivel.sig ? num(d.total) + ' de ' + num(d.nivel.sig) + ' envíos para ' + d.nivel.sigNombre : num(d.total) + ' envíos · nivel máximo', 18, '#9ca3af')
  s += pista(168, 226, 760, 12) + relleno(168, 226, 760, d.nivel.frac, '#fbbf24', 12)
  // 4 tarjetas
  const caja = (x, tit, grande, peq, frac, col) => tarjeta(x, 272, 212, 160) + txt(x + 20, 306, tit, 17, '#9ca3af') + txt(x + 20, 360, grande, 44, '#ffffff', { w: 'b' }) + txt(x + 20, 388, peq, 16, '#9ca3af') + (frac !== null ? pista(x + 20, 404, 172, 10) + relleno(x + 20, 404, 172, frac, col, 10) : '')
  s += caja(40, 'SLOTS ACTIVOS', d.slots + '/' + d.limite, 'anuncios en marcha', d.slots / Math.max(1, d.limite), '#8b5cf6')
  s += caja(268, 'ENVIADOS HOY', num(d.hoyOk), d.hoyFail ? d.hoyFail + ' con error' : 'sin errores', d.hoyOk + d.hoyFail ? d.hoyOk / (d.hoyOk + d.hoyFail) : null, '#22c55e')
  s += caja(496, 'GRUPOS', num(d.grupos), d.muertos ? d.muertos + ' con fallos' : 'todos sanos', d.grupos ? 1 - d.muertos / d.grupos : null, '#06b6d4')
  s += caja(724, 'RACHA', d.racha + (d.racha === 1 ? ' día' : ' días'), d.racha >= 7 ? 'en llamas' : 'enviando seguido', Math.min(1, d.racha / 7), '#f97316')
  // servicio
  s += tarjeta(40, 452, 920, 92)
  const sv = d.vence
  s += txt(64, 488, 'SERVICIO', 17, '#9ca3af')
  if (sv.activo) {
    s += txt(64, 526, sv.vencido ? 'Vencido' : 'Quedan ' + sv.texto, 30, sv.vencido ? '#ef4444' : '#ffffff', { w: 'b' })
    s += pista(430, 504, 500, 18) + relleno(430, 504, 500, sv.frac, colorFrac(sv.frac), 18)
    s += txt(930, 488, sv.plan || '', 16, '#9ca3af', { anchor: 'end' })
  } else s += txt(64, 526, 'Sin vencimiento', 30, '#ffffff', { w: 'b' })
  // gráfica 7 días
  s += tarjeta(40, 564, 920, 168)
  s += txt(64, 596, 'ÚLTIMOS 7 DÍAS', 17, '#9ca3af') + txt(936, 596, 'enviados', 15, '#6b7280', { anchor: 'end' })
  s += barras(70, 612, 860, 82, d.dias.map(x => ({ etq: x.etq, v: x.ok, v2: x.fail })), { color: '#8b5cf6', resaltar: [d.dias.length - 1], tam: 15 })
  s += txt(W / 2, 750, d.logrosTxt, 15, '#6b7280', { anchor: 'middle' })
  return svgDoc(W, H, s)
}

/* ───────── GRÁFICA DETALLADA ───────── */
export function graficaSVG (d) {
  const W = 1000; const H = 760
  let s = fondo(W, H, '#0f0c29', '#1f2a5a', '#14142b')
  s += txt(48, 76, 'Gráfica de ' + String(d.nombre || 'mi bot').slice(0, 22), 38, '#ffffff', { w: 'b' })
  s += txt(50, 108, '+' + d.numero, 18, '#a5b4fc')
  s += tarjeta(40, 132, 920, 300)
  s += txt(64, 166, 'ENVÍOS POR DÍA (últimos 14)', 17, '#9ca3af')
  s += `<rect x="640" y="152" width="14" height="14" rx="3" fill="#8b5cf6"/>` + txt(662, 165, 'exitosos', 15, '#d1d5db') + `<rect x="760" y="152" width="14" height="14" rx="3" fill="#ef4444"/>` + txt(782, 165, 'con error', 15, '#d1d5db')
  s += barras(70, 184, 860, 190, d.dias14.map(x => ({ etq: x.etq, v: x.ok, v2: x.fail })), { tam: 14, resaltar: [d.dias14.length - 1] })
  s += tarjeta(40, 452, 920, 260)
  s += txt(64, 486, 'ACTIVIDAD DE TUS GRUPOS POR HORA', 17, '#9ca3af')
  const tot = d.horas.reduce((a, b) => a + b, 0)
  if (tot < 30) s += txt(500, 600, 'Aún junto datos: se llena con el uso (faltan mensajes)', 20, '#9ca3af', { anchor: 'middle' })
  else {
    const top = d.horas.map((v, h) => ({ v, h })).sort((a, b) => b.v - a.v).slice(0, 3).map(x => x.h)
    s += barras(70, 500, 860, 150, d.horas.map((v, h) => ({ etq: h % 3 === 0 ? String(h).padStart(2, '0') : '', v })), { color: '#06b6d4', resaltar: top, mostrar: false })
    s += txt(930, 486, 'mejores: ' + top.sort((a, b) => a - b).map(h => String(h).padStart(2, '0') + ':00').join('  '), 16, '#f59e0b', { anchor: 'end', w: 'b' })
  }
  s += txt(500, 740, 'Total: ' + num(d.total) + ' envíos  ·  Racha: ' + d.racha + ' días', 16, '#6b7280', { anchor: 'middle' })
  return svgDoc(W, H, s)
}

/* ───────── REPORTE DE RONDA (.avisame) ───────── */
export function rondaSVG (d) {
  const W = 1000; const H = 900
  const tot = d.ok + d.fail; const frac = tot ? d.ok / tot : 0
  let s = fondo(W, H, '#0f0c29', '#1f2a5a', '#14142b')
  s += txt(48, 76, 'Ronda terminada · Slot ' + d.slot, 40, '#ffffff', { w: 'b' })
  s += txt(50, 110, String(d.nombre || 'Bot').slice(0, 26) + '  ·  +' + d.numero + '  ·  ' + d.hora, 18, '#a5b4fc')
  // anillo de éxito
  s += tarjeta(40, 136, 330, 300)
  s += anillo(205, 280, 100, frac, colorFrac(frac), 22)
  s += txt(205, 296, Math.round(frac * 100) + '%', 54, '#ffffff', { w: 'b', anchor: 'middle' })
  s += txt(205, 330, 'de éxito', 18, '#9ca3af', { anchor: 'middle' })
  s += txt(205, 418, num(d.ok) + ' de ' + num(tot) + ' enviados', 18, '#d1d5db', { anchor: 'middle' })
  // cuadros
  const cuadros = [
    ['ENVIADOS', num(d.ok), '#22c55e'], ['FALLOS', num(d.fail), d.fail ? '#ef4444' : '#9ca3af'],
    ['OMITIDOS (tope)', num(d.tope), d.tope ? '#f59e0b' : '#9ca3af'], ['GRUPOS DEL SLOT', num(d.total), '#06b6d4'],
    ['DURACIÓN', d.dur, '#c4b5fd'], ['PRÓXIMA RONDA', d.prox || '—', '#fde68a']
  ]
  cuadros.forEach(([t, v, c], i) => {
    const x = 392 + (i % 2) * 288; const y = 136 + Math.floor(i / 2) * 102
    s += tarjeta(x, y, 272, 90, 18)
    s += txt(x + 22, y + 32, t, 15, '#9ca3af')
    s += txt(x + 22, y + 72, String(v), 32, c, { w: 'b' })
  })
  // ritmo de la ronda
  s += tarjeta(40, 456, 920, 200)
  s += txt(64, 490, 'CÓMO FUE LA RONDA (de inicio a fin)', 17, '#9ca3af')
  s += `<rect x="640" y="476" width="14" height="14" rx="3" fill="#8b5cf6"/>` + txt(662, 489, 'enviados', 15, '#d1d5db') + `<rect x="760" y="476" width="14" height="14" rx="3" fill="#ef4444"/>` + txt(782, 489, 'fallos', 15, '#d1d5db')
  s += barras(70, 500, 860, 120, d.linea.map((x, i) => ({ etq: i === 0 ? 'inicio' : i === d.linea.length - 1 ? 'fin' : '', v: x.v, v2: x.v2 })), { tam: 14 })
  // 7 días
  s += tarjeta(40, 676, 920, 180)
  s += txt(64, 710, 'ÚLTIMOS 7 DÍAS  ·  hoy: ' + num(d.hoy) + ' envíos', 17, '#9ca3af')
  s += barras(70, 720, 860, 100, d.dias7.map(x => ({ etq: x.etq, v: x.ok, v2: x.fail })), { tam: 14, resaltar: [d.dias7.length - 1] })
  if (d.motivo) s += txt(500, 884, 'Se cortó: ' + String(d.motivo).slice(0, 70), 16, '#f87171', { anchor: 'middle' })
    return svgDoc(W, H, s)
}

/* ───────── FLYERS ───────── */
export const TEMAS_FLYER = [
  { n: 'Violeta', c: ['#1e1b4b', '#6d28d9', '#06b6d4'], acento: '#fde68a' },
  { n: 'Fuego', c: ['#450a0a', '#dc2626', '#f59e0b'], acento: '#ffffff' },
  { n: 'Océano', c: ['#082f49', '#0369a1', '#22d3ee'], acento: '#fef08a' },
  { n: 'Bosque', c: ['#052e16', '#15803d', '#a3e635'], acento: '#ffffff' },
  { n: 'Rosa', c: ['#4a044e', '#c026d3', '#fb7185'], acento: '#fff7ed' },
  { n: 'Noche', c: ['#020617', '#1e293b', '#475569'], acento: '#38bdf8' }
]
export function flyerSVG (tema, titulo, sub = '', pie = '') {
  const T = TEMAS_FLYER[(tema - 1 + TEMAS_FLYER.length) % TEMAS_FLYER.length]; const W = 1080; const H = 1080
  let s = fondo(W, H, ...T.c)
  s += `<circle cx="940" cy="140" r="260" fill="#fff" opacity="0.07"/><circle cx="120" cy="980" r="230" fill="#fff" opacity="0.07"/><circle cx="900" cy="900" r="90" fill="${T.acento}" opacity="0.18"/>`
  s += `<rect x="60" y="60" width="${W - 120}" height="${H - 120}" rx="40" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="3"/>`
  let tam = 128; let lin = envolver(titulo, tam, W - 220)
  while ((lin.length > 3 || lin.some(l => medir(l, tam, 'b') > W - 220)) && tam > 56) { tam -= 8; lin = envolver(titulo, tam, W - 220) }
  const altoT = lin.length * tam * 1.12; const y0 = (sub ? 470 : 520) - altoT / 2 + tam * 0.9
  lin.forEach((l, i) => { s += txt(W / 2 + 4, y0 + i * tam * 1.12 + 5, l, tam, '#000', { w: 'b', anchor: 'middle', op: 0.25 }) + txt(W / 2, y0 + i * tam * 1.12, l, tam, '#ffffff', { w: 'b', anchor: 'middle' }) })
  const yb = y0 + (lin.length - 1) * tam * 1.12
  s += `<rect x="${W / 2 - 90}" y="${yb + 44}" width="180" height="8" rx="4" fill="${T.acento}"/>`
  if (sub) {
    let st = 48; let sl = envolver(sub, st, W - 260, 'r')
    while (sl.length > 3 && st > 30) { st -= 4; sl = envolver(sub, st, W - 260, 'r') }
    sl.slice(0, 3).forEach((l, i) => { s += txt(W / 2, yb + 118 + i * st * 1.3, l, st, T.acento, { anchor: 'middle', w: 'b' }) })
  }
  if (pie) {
    const tw = medir(pie, 40, 'b') + 70
    s += `<rect x="${W / 2 - tw / 2}" y="880" width="${tw}" height="78" rx="39" fill="#000" opacity="0.35"/>` + txt(W / 2, 931, pie, 40, '#ffffff', { w: 'b', anchor: 'middle' })
  }
  return svgDoc(W, H, s)
}

/* ───────── FLYER NEÓN (para .ia flyer) ─────────
   d = { tema, etiqueta, titulo, sub, puntos: [..], precio, pie } */
export const TEMAS_NEON = [
  { n: 'Morado neón', a: '#a855f7', b: '#22d3ee', c: '#facc15' },
  { n: 'Fuego', a: '#f97316', b: '#ef4444', c: '#fde047' },
  { n: 'Cian', a: '#06b6d4', b: '#3b82f6', c: '#a3e635' },
  { n: 'Verde gamer', a: '#22c55e', b: '#a3e635', c: '#f0abfc' },
  { n: 'Rosa', a: '#ec4899', b: '#a855f7', c: '#fde68a' },
  { n: 'Dorado', a: '#f59e0b', b: '#eab308', c: '#ffffff' }
]
export function flyerNeonSVG (d) {
  const T = TEMAS_NEON[((d.tema || 1) - 1 + TEMAS_NEON.length) % TEMAS_NEON.length]; const W = 1080; const H = 1350
  const rnd = (() => { let x = 7; return () => (x = (x * 9301 + 49297) % 233280) / 233280 })()
  let s = `<defs>
    <radialGradient id="g1" cx="0.15" cy="0.1" r="0.75"><stop offset="0" stop-color="${T.a}" stop-opacity="0.75"/><stop offset="1" stop-color="${T.a}" stop-opacity="0"/></radialGradient>
    <radialGradient id="g2" cx="0.95" cy="0.85" r="0.7"><stop offset="0" stop-color="${T.b}" stop-opacity="0.6"/><stop offset="1" stop-color="${T.b}" stop-opacity="0"/></radialGradient>
    <linearGradient id="tg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${T.c}"/><stop offset="1" stop-color="${T.a}"/></linearGradient>
    <linearGradient id="cta" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${T.a}"/><stop offset="1" stop-color="${T.b}"/></linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#07060f"/>` +
  (d.fondo
    ? `<image href="data:image/jpeg;base64,${Buffer.from(d.fondo).toString('base64')}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>
       <defs><linearGradient id="vel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.72"/><stop offset="0.32" stop-color="#000" stop-opacity="0.15"/><stop offset="0.55" stop-color="#000" stop-opacity="0.1"/><stop offset="0.8" stop-color="#000" stop-opacity="0.7"/><stop offset="1" stop-color="#000" stop-opacity="0.85"/></linearGradient></defs>
       <rect width="${W}" height="${H}" fill="url(#vel)"/><rect width="${W}" height="${H}" fill="url(#g1)" opacity="0.35"/>`
    : `<rect width="${W}" height="${H}" fill="url(#g1)"/><rect width="${W}" height="${H}" fill="url(#g2)"/>`)
  // rejilla y rayos
  if (!d.fondo) for (let i = 0; i < 14; i++) s += `<line x1="${i * 90}" y1="0" x2="${i * 90 - 400}" y2="${H}" stroke="#fff" stroke-opacity="0.035" stroke-width="2"/>`
  s += `<path d="M-50 ${H * 0.62} L${W + 50} ${H * 0.38}" stroke="${T.b}" stroke-opacity="0.35" stroke-width="3" filter="url(#glow)"/>`
  s += `<path d="M-50 ${H * 0.66} L${W + 50} ${H * 0.44}" stroke="${T.a}" stroke-opacity="0.25" stroke-width="2"/>`
  // bokeh y destellos
  if (!d.fondo) for (let i = 0; i < 16; i++) s += `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * H).toFixed(0)}" r="${(8 + rnd() * 40).toFixed(0)}" fill="${i % 2 ? T.a : T.b}" opacity="${(0.05 + rnd() * 0.12).toFixed(2)}"/>`
  const estrella = (x, y, r, c) => `<path d="M${x} ${y - r} L${x + r * 0.22} ${y - r * 0.22} L${x + r} ${y} L${x + r * 0.22} ${y + r * 0.22} L${x} ${y + r} L${x - r * 0.22} ${y + r * 0.22} L${x - r} ${y} L${x - r * 0.22} ${y - r * 0.22} Z" fill="${c}" filter="url(#glow)"/>`
  for (let i = 0; i < 10; i++) { const izq = i % 2; s += estrella(izq ? 60 + rnd() * 70 : W - 60 - rnd() * 70, 80 + rnd() * (H - 160), 6 + rnd() * 14, i % 3 ? '#ffffff' : T.c) }
  // marco neón
  s += `<rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="44" fill="none" stroke="${T.a}" stroke-width="5" filter="url(#glow)"/>`
  s += `<rect x="52" y="52" width="${W - 104}" height="${H - 104}" rx="34" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="2"/>`
  const capa = (tMax, gap, hueco = 0) => {
  let s = ''
  let y = 150
  // etiqueta superior
  if (d.etiqueta) {
    const et = String(d.etiqueta).toUpperCase().slice(0, 22); const tw = medir(et, 34, 'b') + 70
    s += `<rect x="${W / 2 - tw / 2}" y="${y - 50}" width="${tw}" height="68" rx="34" fill="${T.c}"/>` + txt(W / 2, y - 4, et, 34, '#111111', { w: 'b', anchor: 'middle' })
    y += 70
  }
  // título (2 colores: 1ª línea blanca con brillo, resto en degradado)
  let tam = tMax; let lin = envolver(d.titulo || '', tam, W - 180)
  const maxLin = d.fondo ? 2 : 3
  while ((lin.length > maxLin || lin.some(l => medir(l, tam, 'b') > W - 180)) && tam > 56) { tam -= 8; lin = envolver(d.titulo || '', tam, W - 180) }
  y += tam * 0.85
  lin.forEach((l, i) => {
    s += `<g filter="url(#glow)">${txt(W / 2, y, l, tam, i === 0 && lin.length > 1 ? '#ffffff' : 'url(#tg)', { w: 'b', anchor: 'middle' })}</g>`
    y += tam * 1.02
  })
  y -= tam * 0.15
  s += `<rect x="${W / 2 - 110}" y="${y - 30}" width="220" height="8" rx="4" fill="${T.c}" filter="url(#glow)"/>`
  y += 40
  if (d.fondo) y += hueco // aquí se luce la ilustración
  // subtítulo
  if (d.sub) {
    let st = 46; let sl = envolver(d.sub, st, W - 220, 'r')
    const maxS = d.fondo ? 1 : 2
    while (sl.length > maxS && st > 30) { st -= 4; sl = envolver(d.sub, st, W - 220, 'r') }
    sl.slice(0, maxS).forEach(l => { y += st; s += txt(W / 2, y, l, st, '#e5e7eb', { anchor: 'middle', w: d.fondo ? 'b' : 'r' }); y += st * 0.3 })
    y += 20
  }
  // puntos con ✔ y sello de precio
  const pts = (d.puntos || []).map(String).filter(Boolean).slice(0, 4)
  const conPrecio = !!d.precio
  const anchoLista = conPrecio ? W - 470 : W - 220
  if (pts.length || conPrecio) {
    const alto = Math.max(pts.length * gap + 40, conPrecio ? 300 : 0)
    s += `<rect x="90" y="${y}" width="${W - 180}" height="${alto}" rx="30" fill="#0b0b18" fill-opacity="0.6" stroke="${T.b}" stroke-opacity="0.45" stroke-width="2"/>`
    pts.forEach((t, i) => {
      const yy = y + 70 + i * gap
      s += `<circle cx="150" cy="${yy - 13}" r="26" fill="${T.a}" filter="url(#glow)"/><path d="M137 ${yy - 13} l9 10 l18 -20" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
      let ft = 38; while (medir(t, ft, 'b') > anchoLista - 110 && ft > 24) ft -= 2
      s += txt(195, yy, t, ft, '#ffffff', { w: 'b' })
    })
    if (conPrecio) {
      const cx = W - 250; const cy = y + alto / 2; const R = 130
      let pico = ''; for (let k = 0; k < 24; k++) { const an = k * Math.PI / 12; const rr = k % 2 ? R : R * 1.12; pico += `${k ? 'L' : 'M'}${(cx + rr * Math.cos(an)).toFixed(1)} ${(cy + rr * Math.sin(an)).toFixed(1)} ` }
      s += `<path d="${pico}Z" fill="${T.c}" filter="url(#glow)"/><circle cx="${cx}" cy="${cy}" r="${R - 18}" fill="none" stroke="#111" stroke-opacity="0.25" stroke-width="3"/>`
      s += txt(cx, cy - 48, 'SOLO', 30, '#111111', { w: 'b', anchor: 'middle' })
      const pr = String(d.precio).slice(0, 10); let pt = 76; while (medir(pr, pt, 'b') > R * 1.7 && pt > 34) pt -= 4
      s += txt(cx, cy + pt * 0.38, pr, pt, '#111111', { w: 'b', anchor: 'middle' })
    }
    y += alto + 40
  }
  // botón de llamada a la acción (siempre abajo, sin encimarse)
  const pie = String(d.pie || '¡Pide el tuyo!').slice(0, 34)
  let pf = 46; while (medir(pie, pf, 'b') > W - 300 && pf > 28) pf -= 2
  const bw = Math.min(W - 200, medir(pie, pf, 'b') + 140); const by = Math.max(y, H - 230)
  s += `<rect x="${W / 2 - bw / 2}" y="${by}" width="${bw}" height="104" rx="52" fill="url(#cta)" filter="url(#glow)"/>`
  s += txt(W / 2, by + 52 + pf * 0.36, pie, pf, '#ffffff', { w: 'b', anchor: 'middle' })
  return { s, fin: by + 104 }
  }
  let r = null
  const pasos = d.fondo ? [[130, 88, 330], [120, 84, 290], [110, 80, 250], [100, 76, 210], [90, 72, 170], [80, 66, 120], [70, 62, 60]] : [[150, 92, 0], [134, 88, 0], [118, 84, 0], [104, 80, 0], [92, 74, 0], [80, 68, 0], [70, 62, 0]]
  for (const [t, g, hu] of pasos) { r = capa(t, g, hu); if (r.fin <= H - 80) break }
  s += r.s
  return svgDoc(W, H, s)
}

/* ───────── SVG → PNG ───────── */
let _sharp
export async function aPNG (svg) {
  if (_sharp === undefined) { try { _sharp = (await import('sharp')).default } catch { _sharp = null } }
  if (!_sharp) throw new Error('sharp no está instalado')
  return _sharp(Buffer.from(svg), { density: 72 }).png({ compressionLevel: 9 }).toBuffer()
}

/** Miniatura cuadrada (JPEG) para tarjetas de canal */
export async function miniaturaCanal (letra = 'C') {
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d28d9"/><stop offset="1" stop-color="#06b6d4"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/>${txt(150, 205, letra, 190, '#ffffff', { w: 'b', anchor: 'middle' })}</svg>`
  if (_sharp === undefined) { try { _sharp = (await import('sharp')).default } catch { _sharp = null } }
  if (!_sharp) return null
  return _sharp(Buffer.from(s)).jpeg({ quality: 80 }).toBuffer()
}
