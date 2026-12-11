// ✨ Extras visuales v7: barras, niveles, logros, rachas, temas del menú, guías, plantillas, tarjetas en imagen.
import { ahora } from './utils.js'
import { perfilSVG, graficaSVG, flyerSVG, flyerNeonSVG, TEMAS_NEON, rondaSVG, aPNG, TEMAS_FLYER } from './graficos.js'

/* ───────── barras de texto ───────── */
export function barra (frac, n = 10) {
  const f = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0)); const l = Math.round(f * n)
  return '▰'.repeat(l) + '▱'.repeat(n - l)
}
export const pct = f => Math.round(Math.min(1, Math.max(0, f || 0)) * 100) + '%'

/* ───────── historial por día ───────── */
function fechaLocal (k) {
  // misma zona que ahora(): se calcula restando días a la fecha local de hoy
  const [y, m, d] = ahora().fecha.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d - k))
  return t.toISOString().slice(0, 10)
}

export function registrarDia (db, ok, fail) {
  const st = db.stats; st.dias = st.dias || {}
  const f = ahora().fecha; const x = st.dias[f] || { ok: 0, fail: 0 }
  x.ok += ok; x.fail += fail; st.dias[f] = x
  const claves = Object.keys(st.dias).sort()
  while (claves.length > 45) delete st.dias[claves.shift()]
}
export function serieDias (db, n) {
  const dias = db.stats.dias || {}; const NOM = ['D', 'L', 'M', 'M', 'J', 'V', 'S']; const out = []
  for (let k = n - 1; k >= 0; k--) {
    const f = fechaLocal(k); const [y, m, d] = f.split('-').map(Number)
    const x = dias[f] || { ok: 0, fail: 0 }
    out.push({ f, etq: n > 7 ? String(d) : NOM[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], ok: x.ok, fail: x.fail })
  }
  return out
}
export function racha (db) {
  const dias = db.stats.dias || {}; let k = (dias[fechaLocal(0)]?.ok > 0) ? 0 : 1; let n = 0
  while (dias[fechaLocal(k)]?.ok > 0) { n++; k++ }
  return n
}

/* ───────── niveles y logros ───────── */
const NIVELES = [['Novato', 0], ['Bronce', 100], ['Plata', 1000], ['Oro', 5000], ['Platino', 20000], ['Diamante', 50000]]
export function nivelDe (total) {
  let idx = 0
  NIVELES.forEach(([, min], i) => { if (total >= min) idx = i })
  const sig = NIVELES[idx + 1]
  const base = NIVELES[idx][1]
  return { idx, nombre: NIVELES[idx][0], sig: sig ? sig[1] : 0, sigNombre: sig ? sig[0] : '', frac: sig ? (total - base) / (sig[1] - base) : 1 }
}
export const LOGROS = [
  ['primer', '🎯 Primer envío', b => b.db.stats.total >= 1],
  ['e100', '💯 100 envíos', b => b.db.stats.total >= 100],
  ['e1000', '🚀 1,000 envíos', b => b.db.stats.total >= 1000],
  ['e5000', '🏆 5,000 envíos', b => b.db.stats.total >= 5000],
  ['e20000', '💎 20,000 envíos', b => b.db.stats.total >= 20000],
  ['r3', '🔥 Racha de 3 días', b => racha(b.db) >= 3],
  ['r7', '🔥🔥 Racha de 7 días', b => racha(b.db) >= 7],
  ['r30', '🌋 Racha de 30 días', b => racha(b.db) >= 30],
  ['s5', '📦 5 slots con anuncio', b => Object.values(b.db.slots).filter(s => s.mensaje).length >= 5],
  ['g100', '👥 100 grupos', b => b.grupos.length >= 100],
  ['perfecto', '✨ Día perfecto (50+ envíos sin errores)', b => Object.values(b.db.stats.dias || {}).some(x => x.ok >= 50 && x.fail === 0)],
  ['pago', '💳 Cliente al corriente (1 pago registrado)', b => (b.db.pagos || []).length >= 1]
]
/** Devuelve los logros nuevos. Primera vez en un bot con historial: se marcan en silencio. */
export function revisarLogros (bot) {
  const db = bot.db; const primera = !db.logros
  db.logros = db.logros || {}
  const nuevos = []
  for (const [id, nombre, ok] of LOGROS) {
    if (db.logros[id]) continue
    let cumple = false; try { cumple = !!ok(bot) } catch {}
    if (cumple) { db.logros[id] = Date.now(); if (!primera || db.stats.total === 0) nuevos.push(nombre) }
  }
  return nuevos
}

/* ───────── saludo y frases ───────── */
export function saludo (nombre = '') {
  const h = +ahora().hhmm.slice(0, 2)
  const s = h < 6 ? 'Buenas madrugadas' : h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'
  const n = String(nombre || '').trim().split(/\s+/)[0]
  return `👋 ${s}${n ? ', *' + n + '*' : ''}`
}
const FRASES = [
  'La constancia vende más que la suerte.', 'Un anuncio visto mil veces termina vendiendo.', 'Hoy es buen día para cerrar ventas.',
  'Quien publica todos los días, aparece en todas las conversaciones.', 'Responde rápido: el primero en contestar casi siempre se lleva la venta.',
  'Cuida tus grupos y ellos cuidarán tus ventas.', 'Pequeños envíos diarios, grandes resultados al mes.', 'Un buen precio abre la puerta; un buen trato la mantiene abierta.',
  'No esperes clientes: invítalos.', 'Lo que se mide, mejora.'
]
export const fraseDelDia = () => { const [y, m, d] = ahora().fecha.split('-').map(Number); return FRASES[(y + m * 31 + d) % FRASES.length] }

/** Gráfica de 7 días en texto */
export function graficaTexto (db) {
  const s = serieDias(db, 7); const max = Math.max(1, ...s.map(x => x.ok))
  return s.map(x => `${x.etq} ${'█'.repeat(Math.round(x.ok / max * 10)).padEnd(10, '░')} ${x.ok}`).join('\n')
}

/* ───────── temas del menú ───────── */
export const TEMAS = { neon: 'Neón (el de siempre)', dorado: 'Dorado elegante', minimal: 'Minimalista', hacker: 'Hacker' }
export function aplicarTema (t, tema) {
  if (!tema || tema === 'neon') return t
  const L = t.split('\n')
  if (tema === 'dorado') return L.map(l => l
    .replace(/^╭━━━〔 (.*) 〕━━━⬣/, '✦━━━ $1 ━━━✦').replace(/^╰━+⬣/, '✦━━━━━━━━━━━━━━━━✦').replace(/^┃ (\S+) /, (_, v) => v === '➤' ? '✧ ' : v + ' ')
    .replace(/^╭─❖ (.*) ❖/, '✦─── $1 ───✦').replace(/^╰─+⬣/, '✦──────────────✦').replace(/^│ /, '✧ ')
    .replace(/^┏━+┓/, '✦━━━━━━━━━━━━━━━━━━━━━✦').replace(/^┗━+┛/, '✦━━━━━━━━━━━━━━━━━━━━━✦').replace(/^┃  /, '   ')).join('\n')
  if (tema === 'minimal') return L.filter(l => !/^(╰|┏━|┗━)/.test(l)).map(l => l
    .replace(/^╭━━━〔 (.*) 〕━━━⬣/, '\n$1').replace(/^╭─❖ (.*) ❖/, '\n$1').replace(/^┃ (\S+) /, (_, v) => v === '➤' ? '· ' : v + ' ').replace(/^│ /, '· ').replace(/^┃  /, '')).join('\n').replace(/\n{3,}/g, '\n\n')
  if (tema === 'hacker') return L.map(l => l
    .replace(/^╭━━━〔 (.*) 〕━━━⬣/, '┌─[ $1 ]').replace(/^╰━+⬣/, '└──────')
    .replace(/^╭─❖ (.*) ❖/, '┌─[ $1 ]').replace(/^╰─+⬣/, '└──────').replace(/^│ /, '│ > ').replace(/^┃ (\S+) /, (_, v) => v === '➤' ? '│ $ ' : '│ ' + v + ' ')
    .replace(/^┏━+┓/, '╔═══════════════════╗').replace(/^┗━+┛/, '╚═══════════════════╝').replace(/^┃  /, '║ ')).join('\n')
  return t
}

/* ───────── menú por secciones ───────── */
const SEC = {
  sistema: 'S I S T E M A', ajustes: 'A J U S T E S', slots: 'S L O T S', anuncios: 'ANUNCIOS', motor: 'MOTOR', grupos: 'GRUPOS',
  extras: 'EXTRAS', seguridad: 'SEGURIDAD', descargas: 'DESCARGAS', diseno: 'DISEÑO', 'diseño': 'DISEÑO', multibot: 'MULTI-BOT'
}
const AYUDA_SEC = ['anuncios', 'motor', 'grupos', 'extras', 'seguridad', 'descargas', 'diseno']
export function menuSeccion (completo, arg, p, saludoTxt) {
  const bloques = completo.split('\n\n')
  const cab = bloques[0]; const pie = bloques[bloques.length - 1]
  const buscar = clave => bloques.find((b, i) => i > 0 && i < bloques.length - 1 && b.includes(clave))
  const a = String(arg || '').toLowerCase()
  if (a === 'todo' || a === 'completo' || a === 'full') return [cab, saludoTxt, ...bloques.slice(1)].filter(Boolean).join('\n\n')
  if (a && SEC[a]) { const b = buscar(SEC[a]); if (b) return [cab, b, pie].join('\n\n') }
  const base = [cab, saludoTxt, buscar('S I S T E M A'), buscar('S L O T S')].filter(Boolean)
  const indice = `📚 *MÁS SECCIONES*\n${AYUDA_SEC.map(s => `› *${p}menu ${s}*`).join('\n')}\n› *${p}menu todo* (el menú completo)\n\n🖼️ *${p}perfil* · 📊 *${p}grafica* · 🎨 *${p}flyer* · 📖 *${p}guia* · 🏆 *${p}logros* · 🎭 *${p}tema*`
  return [...base, indice, pie].join('\n\n')
}

/* ───────── guías ───────── */
export const GUIAS = {
  inicio: p => `📖 *EMPEZAR EN 3 PASOS*\n\n1️⃣ Guarda tu anuncio: responde a un mensaje con *${p}setspam 1*\n2️⃣ Ponle tiempo: *${p}tiempospam 1 4h*\n3️⃣ Actívalo: *${p}iniciar 1*\n\n👉 Para la explicación completa paso a paso escribe *${p}guia*`,
  slots: p => [
    `📖 *GUÍA PASO A PASO · subir tus publicaciones*\n_Un "slot" es un espacio donde guardas una publicación. El bot la envía solo a tus grupos._\n\n━━━━━━━━━━━━━━\n*PASO 1️⃣ · Escribe tu publicación*\nEn este mismo chat (el del bot) escribe tu anuncio como lo quieres que vean en los grupos. Puede ser *solo texto*, o una *foto/video con texto*.\n\n*PASO 2️⃣ · Guárdala en un slot*\nMantén presionado tu mensaje → toca *Responder* → escribe:\n➡️ *${p}setspam 1*\n(el 1 es el número del slot; usa 2, 3, 4… para más publicaciones)\n\n💡 Atajo para solo texto: *${p}setspam 1 Hola, hoy tengo ofertas*\n\n✅ El bot te contesta "Slot 1 guardado". Si no lo ves, repite el paso 2.`,
    `*PASO 3️⃣ · Elige a qué grupos va*\nPrimero mira tus grupos con números:\n➡️ *${p}listagrupos*\nLuego decide:\n• A todos: *${p}grupospam 1 todos*\n• A algunos: *${p}grupospam 1 1,3,5-8* (los números de la lista)\n\n*PASO 4️⃣ · Ponle cada cuánto se envía*\n• Cada cierto tiempo: *${p}tiempospam 1 4h* (también 30m, 1h30m…)\n• A horas fijas: *${p}horaspam 1 08:00,14:30,20:00*\n\n*PASO 5️⃣ · Pruébalo antes (sin molestar a los grupos)*\n➡️ *${p}probarspam 1*\nTe lo manda *solo a ti* para ver cómo se ve.\n\n*PASO 6️⃣ · ¡Actívalo!*\n➡️ *${p}iniciar 1*\nListo, desde ahora se envía solo.`,
    `━━━━━━━━━━━━━━\n*Después de activarlo*\n• Ver cómo va: *${p}estado* · *${p}perfil*\n• Pausarlo: *${p}stop 1* · Volver a activarlo: *${p}iniciar 1*\n• Ver lo que guardaste: *${p}verspam 1*\n• Cambiarlo: repite el paso 2 con *${p}setspam 1*\n• Borrarlo: *${p}delspam 1*\n• Mandarlo ya mismo: *${p}enviarya 1*\n\n🎨 *Hazlo más llamativo*\n• *${p}flyer* crea una imagen con tu título\n• *${p}plantillas* te da textos listos\n• *${p}variante 1* agrega versiones para que no sea idéntico siempre\n\n❓ *Si algo falla:* *${p}salud* y *${p}porque 1* te explican por qué no llega.\n\nMás ayuda: *${p}guia grupos* · *${p}guia cuenta* · *${p}guia seguridad*`
  ],
  grupos: p => `📖 *GUÍA · grupos*\n\n• *${p}listagrupos* ver tus grupos numerados.\n• *${p}off grupo 3,4* pausa grupos · *${p}on grupo todos* los reactiva.\n• *${p}salud* y *${p}porque 1* explican por qué algo no llega.\n• *${p}limpiar* quita los que fallan seguido.\n• *${p}topgrupos* los que mejor y peor responden.\n• *${p}unir link1 link2* entra a varios grupos.`,
  cuenta: p => `📖 *GUÍA · tu cuenta*\n\n• *${p}vence* ver cuánto te queda de servicio.\n• *${p}perfil* tu tarjeta con nivel, racha y estadísticas.\n• *${p}grafica* envíos por día y horas con más actividad.\n• *${p}logros* medallas que has desbloqueado.\n• *${p}resumen on* reporte diario por privado.\n• *${p}tema* cambia el estilo del menú.`,
  seguridad: p => `📖 *GUÍA · cuidar tu número*\n\n• Mantén el tiempo entre envíos razonable (*${p}antiban*).\n• Usa *${p}nocturno 23:00-07:00* para no enviar de madrugada.\n• No mandes el mismo texto idéntico siempre: usa *${p}variante*.\n• Si ves muchos errores, el bot se pausa solo y te avisa.\n• Revisa *${p}salud* de vez en cuando.\n• Al conectar un número nuevo, el bot *calienta* solo: manda despacio (15–20 s entre grupos) las primeras horas.`,
  numeros: p => `📖 *GUÍA · varios números*\n\n• *${p}addbot 5215512345678* agrega un número: te llega un código de 8 letras y lo pones en ese teléfono (WhatsApp → Dispositivos vinculados → Vincular con número).\n• *${p}bots* ver todos y si están conectados.\n• *${p}reconectar 521…* si uno se cae.\n• *${p}addowner 521…* le das control de ESTE número a otra persona · *${p}owners* ver quién lo maneja.\n• *${p}vence* cuánto le queda de servicio.\n\n💡 Cada número tiene sus propios anuncios, grupos y horarios.`,
  problemas: p => `📖 *GUÍA · si algo falla*\n\n❓ *No llega a algunos grupos*\n→ *${p}salud* y *${p}porque 1* te dicen por qué (no eres admin, el grupo está cerrado, ya se mandó hoy…).\n\n❓ *Dice "Sesión cerrada"*\n→ WhatsApp sacó el dispositivo: vuelve a vincular con *${p}reconectar 521…* (o pide código con *${p}code*).\n\n❓ *El código no funciona*\n→ Prueba el número sin el 1 después del 52 (ej. 529618494125).\n\n❓ *Muchos errores seguidos*\n→ El bot se pausa solo 6 h para cuidar el número. Revisa *${p}logs* y reanuda con *${p}reanudar*.\n\n❓ *No contesta los comandos*\n→ Solo obedece al número del bot y a los owners (*${p}owners*).`,
}
/** Nombre bonito de cada guía (para los botones) */
export const NOMBRE_GUIA = { inicio: ['🚀 Empezar', 'Tu primer anuncio en 3 pasos'], slots: ['📝 Anuncios', 'Paso a paso, con fotos y horarios'], grupos: ['👥 Grupos', 'Elegir, pausar y revisar grupos'], seguridad: ['🛡️ Cuidar tu número', 'Anti-ban, nocturno, variantes'], numeros: ['📱 Varios números', 'Agregar y manejar números'], cuenta: ['👤 Tu cuenta', 'Vencimiento, perfil, reportes'], problemas: ['🧯 Si algo falla', 'Soluciones rápidas'] }
export const TEMAS_GUIA = Object.keys(GUIAS)

/* ───────── plantillas de anuncio ───────── */
export const PLANTILLAS = [
  ['Oferta', '🔥 *{Oferta|Promoción|Súper precio}* 🔥\n\n✅ [Producto o servicio]\n💲 Solo $[precio]\n⏰ Válido hasta [fecha]\n\n📲 Escríbeme al privado y apártalo hoy.'],
  ['Catálogo', '🛍️ *CATÁLOGO ACTUALIZADO*\n\n• [Producto 1] — $[precio]\n• [Producto 2] — $[precio]\n• [Producto 3] — $[precio]\n\n📦 Envíos a todo el país.\n📲 Pide el tuyo por privado.'],
  ['Servicio', '⭐ *[Nombre del servicio]*\n\n✔️ Rápido y seguro\n✔️ Garantía incluida\n✔️ Soporte todos los días\n\n💬 Más información por privado.'],
  ['Sorteo', '🎁 *¡SORTEO!* 🎁\n\nParticipa y gana [premio].\n1️⃣ Sigue el canal\n2️⃣ Comparte este mensaje\n3️⃣ Escríbeme "participo"\n\n🗓️ Sorteamos el [fecha].'],
  ['Bienvenida', '👋 {Hola|Buenas|Qué tal} {grupo}!\n\nSoy [tu nombre]. Aquí encuentras [lo que vendes].\nPregunta sin compromiso por privado. 😊'],
  ['Última hora', '⚡ *ÚLTIMAS PIEZAS* ⚡\n\n[Producto] · quedan pocas\n💲 $[precio]\n\nSi lo quieres, es ahora. Escríbeme.'],
  ['Recordatorio', '📣 *Recordatorio de {dia}*\n\nNuestro servicio sigue activo y con los mejores precios.\n📲 Escríbeme y resolvemos lo que necesites.']
]

/* ───────── tarjetas en imagen ───────── */
const nombreBot = bot => bot.db.botName || 'Mi bot'
export function datosPerfil (bot) {
  const db = bot.db; const st = bot.statsDia(); const total = st.total
  const slots = Object.values(db.slots).filter(s => s.activo && s.mensaje).length
  const dv = bot.db.vence
  let frac = 0; let texto = ''
  if (dv > 0) {
    const resta = Math.max(0, dv - Date.now()); const desde = db.venceDesde > 0 && db.venceDesde < dv ? db.venceDesde : dv - 30 * 86400000
    frac = Math.min(1, resta / (dv - desde)); const d = Math.ceil(resta / 86400000)
    texto = resta < 48 * 3600000 ? Math.max(1, Math.ceil(resta / 3600000)) + ' h' : d + ' días'
  }
  const got = Object.keys(db.logros || {}).length
  return {
    nombre: nombreBot(bot), numero: bot.numero, conectado: bot.conectado, nivel: nivelDe(total), total, slots, limite: bot.limiteSlots,
    hoyOk: st.hoyOk, hoyFail: st.hoyFail, grupos: bot.grupos.length, muertos: bot.gruposMuertos().length, racha: racha(db),
    vence: { activo: dv > 0, vencido: bot.vencido(), texto, frac, plan: db.plan ? 'Plan ' + db.plan : '' },
    dias: serieDias(db, 7), logrosTxt: `Logros: ${got} de ${LOGROS.length} desbloqueados`
  }
}
export async function tarjetaPerfil (bot) { return aPNG(perfilSVG(datosPerfil(bot))) }
export async function tarjetaGrafica (bot) {
  const d = datosPerfil(bot)
  return aPNG(graficaSVG({ nombre: d.nombre, numero: d.numero, dias14: serieDias(bot.db, 14), horas: bot.db.stats.actividad || new Array(24).fill(0), total: d.total, racha: d.racha }))
}
export async function tarjetaRonda (d) { return aPNG(rondaSVG(d)) }
export async function imagenFlyerNeon (d) {
  if (d.fondo) { try { const sharp = (await import('sharp')).default; d = { ...d, fondo: await sharp(d.fondo).resize(1080, 1350, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer() } } catch {} }
  return aPNG(flyerNeonSVG(d))
}
export { TEMAS_NEON }
export async function imagenFlyer (tema, titulo, sub, pie) { return aPNG(flyerSVG(tema, titulo, sub, pie)) }
export { TEMAS_FLYER }


/* ═════════════ IA (Google Gemini) ═════════════
   Clave: archivo gemini.txt en la raíz del servidor (lo escribe .iakey), o GEMINI_API_KEY, o config.geminiKey.
   Sin límite de uso del lado del bot: el único límite es el saldo/cuota de Google. */
export const IA_NO_DISPONIBLE = '🤖 La IA no está disponible.\nVuelve a pagarme, no seas jochis 😒'
const _fsIA = () => import('fs')
export async function claveIA () {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim()
  try { const cfg = (await import('../config.js')).default; if (cfg?.geminiKey) return String(cfg.geminiKey).trim() } catch {}
  try { return (await _fsIA()).readFileSync('gemini.txt', 'utf8').trim() } catch { return '' }
}
export async function guardarClaveIA (clave) { (await _fsIA()).writeFileSync('gemini.txt', String(clave).trim()) }
const MODELOS_IA = () => [...new Set([process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemma-3-27b-it'].filter(Boolean))]

/** mensajes: [{ role: 'user'|'model', text }]. Lanza error con .sinSaldo / .sinClave cuando no hay servicio */
// La IA no trae reloj: le decimos la fecha y hora de Ciudad de México en cada pregunta
export function ahoraIA (t = new Date()) {
  const f = t.toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'full', timeStyle: 'short' })
  return `Fecha y hora actual en Ciudad de México (UTC-6): ${f}\nSi te preguntan la hora o la fecha, contesta con esto; para otra ciudad o país calcula la diferencia de horario. Nunca digas que no tienes acceso a la hora.`
}
export async function preguntarIA (op) {
  op = { ...op, sistema: ahoraIA() + (op?.sistema ? '\n\n' + op.sistema : '') }
  // Con búsqueda en Google: si el modelo o la cuota no la permiten, se pregunta igual pero sin buscar
  if (op.buscar) { try { return await preguntarGemini(op) } catch (e) { if (e?.sinClave) throw e; console.log('🔎 IA sin búsqueda: ' + (e?.message || e)); op = { ...op, buscar: false } } }
  try { return await preguntarGemini(op) } catch (e) {
    // Gemini saturado / sin saldo / sin clave → ChatGPT de respaldo (si pusiste clave de OpenAI)
    if ((e?.sinSaldo || e?.saturada || e?.red) && await claveOpenAI()) {
      try { return await preguntarOpenAI(op) } catch (e2) { if (e?.sinClave) throw e2; throw Object.assign(e, { respaldo: e2?.message }) }
    }
    throw e
  }
}
async function preguntarGemini ({ sistema = '', mensajes = [], temperatura = 0.8, max = 900, buscar = false }) {
  const key = await claveIA()
  if (!key) throw Object.assign(new Error('Falta la clave de Gemini (.iakey)'), { sinClave: true, sinSaldo: true })
  const cuerpo = {
    contents: mensajes.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [...(m.imagenes || []).map(im => ({ inlineData: { mimeType: im.mime || 'image/jpeg', data: im.b64 } })), { text: String(m.text || '').slice(0, 12000) }] })),
    generationConfig: { temperature: temperatura, maxOutputTokens: Math.max(max, 1024) }
  }
  if (sistema) cuerpo.systemInstruction = { parts: [{ text: sistema }] }
  // Búsqueda en Google en tiempo real (precios, noticias, resultados, clima…): el modelo decide cuándo buscar
  if (buscar) cuerpo.tools = [{ google_search: {} }]
  let res; let data
  // gemini-flash-latest primero. Si Google dice «saturado» (503/500) se reintenta y luego se pasa al siguiente modelo;
  // si no reconoce el modelo (404), también se pasa al siguiente.
  const saturado = () => res && (res.status === 503 || res.status === 500 || /UNAVAILABLE|overloaded|high demand/i.test(JSON.stringify(data?.error || '')))
  fuera: for (const modelo of MODELOS_IA()) {
    if (buscar && /gemma|2\.0-flash-lite/.test(modelo)) continue
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`
    for (let intento = 0; intento < 2; intento++) {
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60_000) })
        data = await res.json().catch(() => ({}))
      } catch (e) { res = { ok: false, status: 503 }; data = { error: { message: 'sin respuesta: ' + (e?.message || e) } } }
      if (res.ok) break fuera
      if (res.status === 404) continue fuera
      // 429 = se acabó la cuota gratis de ESTE modelo: cada modelo tiene la suya, se prueba el siguiente
      if (res.status === 429) { console.log(`🤖 Gemini ${modelo}: cuota agotada, pruebo otro modelo`); continue fuera }
      if (/systemInstruction|system_instruction|developer instruction/i.test(JSON.stringify(data?.error || '')) && cuerpo.systemInstruction) {
        // algunos modelos (Gemma) no aceptan instrucciones de sistema: se mandan como primer mensaje
        cuerpo.contents.unshift({ role: 'user', parts: [{ text: cuerpo.systemInstruction.parts[0].text }] }, { role: 'model', parts: [{ text: 'Entendido.' }] })
        delete cuerpo.systemInstruction; intento--; continue
      }
      if (!saturado()) break fuera
      await new Promise(r => setTimeout(r, 1500 + intento * 2000))
    }
  }
  if (!res.ok && saturado()) throw Object.assign(new Error('La IA de Google está saturada en este momento. Intenta en un minuto. 🙏'), { saturada: true })
  if (!res.ok) {
    const st = data?.error?.status || ''; const msg = data?.error?.message || `HTTP ${res.status}`
    const sinSaldo = res.status === 429 || res.status === 403 || /RESOURCE_EXHAUSTED|PERMISSION_DENIED|billing|quota|API_KEY_INVALID|API key not valid|expired/i.test(st + ' ' + msg)
    throw Object.assign(new Error(`Gemini: ${msg}`.slice(0, 300)), { sinSaldo, status: res.status })
  }
  const cand = data?.candidates?.[0]
  const texto = aWhatsApp((cand?.content?.parts || []).map(x => x.text || '').join(''))
  if (!texto) throw Object.assign(new Error(cand?.finishReason === 'SAFETY' ? 'La IA no quiso responder eso.' : 'La IA no regresó texto.'), { vacio: true })
  // Si buscó en internet: hasta 3 fuentes al final
  const fuentes = [...new Map((cand?.groundingMetadata?.groundingChunks || []).map(c => c.web).filter(w => w?.uri).map(w => [w.title || w.uri, w])).values()].slice(0, 3)
  return fuentes.length ? `${texto}\n\n🔎 _Fuentes: ${fuentes.map(w => w.title || 'web').join(' · ')}_` : texto
}

/** Voz de la IA (Gemini TTS): texto → audio PCM 24 kHz. null si tu clave o tu plan no lo permiten */
export async function vozIA (texto, voz = process.env.GEMINI_VOICE || 'Puck') {
  const key = await claveIA(); if (!key) return null
  const limpio = String(texto || '').replace(/[*_~`]/g, '').replace(/https?:\/\/\S+/g, '').replace(/🔎.*$/s, '').slice(0, 1500)
  for (const modelo of [process.env.GEMINI_TTS_MODEL, 'gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-tts'].filter(Boolean)) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Lee esto en español de México, con tono amigable y natural: ' + limpio }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz } } } } })
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { console.log(`🔊 voz IA (${modelo}): ${d?.error?.message || 'HTTP ' + r.status}`.slice(0, 200)); continue }
      const parte = (d?.candidates?.[0]?.content?.parts || []).find(x => x.inlineData?.data)
      if (parte) { const rate = +((parte.inlineData.mimeType || '').match(/rate=(\d+)/) || [])[1] || 24000; return { pcm: Buffer.from(parte.inlineData.data, 'base64'), rate } }
    } catch (e) { console.log('🔊 voz IA: ' + (e?.message || e)) }
  }
  return null
}

/** Formato de WhatsApp: **negritas** → *negritas*, títulos # → *título*, sin líneas *** / --- */
export function aWhatsApp (t) {
  return String(t || '')
    .replace(/^[ \t]*(\*{3,}|-{3,}|_{3,})[ \t]*$/gm, '')
    .replace(/\*\*([^*\n]+?)\*\*/g, '*$1*').replace(/__([^_\n]+?)__/g, '_$1_')
    .replace(/^[ \t]{0,3}#{1,6}[ \t]*(.+)$/gm, '*$1*')
    .replace(/\*{2,}/g, '*')
    .replace(/\n{3,}/g, '\n\n').trim()
}

/** Imagen con IA (Gemini «nano banana»). Devuelve Buffer o null si tu cuenta/plan no la permite. */
export async function generarImagenIA (prompt) {
  const key = await claveIA(); if (!key) return null
  for (const modelo of [process.env.GEMINI_IMAGE_MODEL, 'gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview'].filter(Boolean)) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE', 'TEXT'] } })
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { console.log(`🤖 imagen IA (${modelo}): ${d?.error?.message || 'HTTP ' + r.status}`.slice(0, 200)); continue }
      const parte = (d?.candidates?.[0]?.content?.parts || []).find(x => x.inlineData?.data || x.inline_data?.data)
      const b64 = parte?.inlineData?.data || parte?.inline_data?.data
      if (b64) return Buffer.from(b64, 'base64')
    } catch (e) { console.log('🤖 imagen IA: ' + (e?.message || e)) }
  }
  return null
}


/* ═════════════ OpenAI (ChatGPT) — opcional, de pago ═════════════
   Clave: archivo openai.txt (raíz o GitHub), o OPENAI_API_KEY, o config.openaiKey. */
export async function claveOpenAI () {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim()
  try { const cfg = (await import('../config.js')).default; if (cfg?.openaiKey) return String(cfg.openaiKey).trim() } catch {}
  try { return (await _fsIA()).readFileSync('openai.txt', 'utf8').trim() } catch { return '' }
}
export async function guardarClaveOpenAI (clave) { (await _fsIA()).writeFileSync('openai.txt', String(clave).trim()) }

export async function preguntarOpenAI ({ sistema = '', mensajes = [], temperatura = 0.8, max = 900 }) {
  const key = await claveOpenAI()
  if (!key) throw Object.assign(new Error('Sin clave de OpenAI'), { sinClave: true, sinSaldo: true })
  let ultimo
  for (const modelo of [...new Set([process.env.OPENAI_MODEL, 'gpt-4.1-mini', 'gpt-4o-mini'].filter(Boolean))]) {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ model: modelo, temperature: temperatura, max_tokens: max, messages: [...(sistema ? [{ role: 'system', content: sistema }] : []), ...mensajes.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: (m.imagenes || []).some(im => /^image\//.test(im.mime || 'image/jpeg')) ? [...m.imagenes.filter(im => /^image\//.test(im.mime || 'image/jpeg')).map(im => ({ type: 'image_url', image_url: { url: `data:${im.mime || 'image/jpeg'};base64,${im.b64}` } })), { type: 'text', text: String(m.text || '') }] : String(m.text || '') }))] })
    }).catch(e => ({ ok: false, status: 503, json: async () => ({ error: { message: e?.message || String(e) } }) }))
    const d = await r.json().catch(() => ({}))
    if (r.ok) { const t = d?.choices?.[0]?.message?.content || ''; if (t.trim()) return aWhatsApp(t) }
    const msg = d?.error?.message || `HTTP ${r.status}`
    ultimo = Object.assign(new Error('ChatGPT: ' + msg.slice(0, 250)), { sinSaldo: r.status === 401 || r.status === 429 && /quota|billing|insufficient/i.test(msg) || /insufficient_quota|billing/i.test(msg) })
    if (r.status !== 404 && !/model/i.test(msg)) break
  }
  throw ultimo
}

/** Flyer completo dibujado por la IA de imágenes de ChatGPT (gpt-image-1). Buffer o null. */
export async function imagenOpenAI (prompt) {
  const key = await claveOpenAI(); if (!key) return null
  try {
    const r = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1', prompt, size: '1024x1536', quality: 'medium', n: 1 })
    })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { console.log('🤖 imagen ChatGPT: ' + (d?.error?.message || 'HTTP ' + r.status).slice(0, 200)); return null }
    const b64 = d?.data?.[0]?.b64_json
    if (b64) return Buffer.from(b64, 'base64')
    if (d?.data?.[0]?.url) { const im = await fetch(d.data[0].url); return Buffer.from(await im.arrayBuffer()) }
  } catch (e) { console.log('🤖 imagen ChatGPT: ' + (e?.message || e)) }
  return null
}

/** Fondo ilustrado GRATIS (Pollinations, sin clave). Sin texto: el texto lo pone el bot. Buffer o null. */
export async function fondoIAGratis (escena, ancho = 1080, alto = 1350) {
  const prompt = `${escena}, 3D render, cinematic neon lighting, glossy, vibrant colors, dark background, depth of field, ultra detailed, professional advertising key visual, no text, no letters, no words, no watermark, no logo`
  const seed = Math.floor(Math.random() * 1e6)
  for (const modelo of ['flux', 'turbo']) {
    try {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${ancho}&height=${alto}&model=${modelo}&nologo=true&enhance=true&seed=${seed}`
      const r = await fetch(url, { signal: AbortSignal.timeout(120_000) })
      const tipo = r.headers.get('content-type') || ''
      if (!r.ok || !/image/.test(tipo)) { console.log(`🎨 fondo gratis (${modelo}): HTTP ${r.status}`); continue }
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length > 5000) return buf
    } catch (e) { console.log('🎨 fondo gratis: ' + (e?.message || e)) }
  }
  return null
}
