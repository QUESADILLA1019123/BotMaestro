import fs from 'fs'
import os from 'os'
import path from 'path'
import config from '../config.js'
import { vozIA } from './extras.js'
import { preguntarIA, guardarClaveIA, claveIA, IA_NO_DISPONIBLE, generarImagenIA, imagenFlyerNeon, TEMAS_NEON, imagenOpenAI, fondoIAGratis, claveOpenAI, guardarClaveOpenAI, preguntarOpenAI } from './extras.js'

import { ESTILOS, aplicarEstilo } from './estilos.js'
import { codigoCanal, codigoGrupo, canalFijo, estadoCanalFijo, guardarJidCanal, ESTILOS_CANAL, urlFotoCanal, guardarMiniatura } from './canal.js'
import { cancion, video, stickerDeVideo, audioDeVideo, pcmANotaDeVoz } from './descargas.js'
// Memoria de la plática con .ia: por chat, las últimas 12 vueltas, se olvida sola a las 3 horas
const MEM_IA = new Map()
const memIA = (chat) => { const x = MEM_IA.get(chat); if (!x || Date.now() - x.t > 3 * 3600e3) { const n = { t: Date.now(), h: [] }; MEM_IA.set(chat, n); return n } return x }
import { VERSION } from './version.js'
import { emojiCmd } from './emoji.js'
import { loadPnn, lookup, nationalNumber, brandOf, tipoOf } from './pnn.js'
import { barra, pct, saludo, menuSeccion, aplicarTema, TEMAS, GUIAS, TEMAS_GUIA, NOMBRE_GUIA, PLANTILLAS, LOGROS, tarjetaPerfil, tarjetaGrafica, imagenFlyer, TEMAS_FLYER, nivelDe, racha, graficaTexto } from './extras.js'
import { PAGO_FILE, textoPago, tiempoValido } from './bot.js'
import { parseTiempo, fmtMin, fmtDur, parseLista, parseSlots, horaValida, normHora, ahora, numDeJid, normNum, sleep, rand } from './utils.js'
const INFO_MAX = 30000

const NUM = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟']
const TIPO = { texto: 'Texto', imagen: 'Imagen', video: 'Video', audio: 'Audio', documento: 'Documento', sticker: 'Sticker' }
const hora = ms => new Date(ms).toLocaleTimeString('es-MX', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/* ───────────── Lectura de mensajes ───────────── */
export function desenvolver (msg) {
  let c = msg
  for (let i = 0; i < 5 && c; i++) {
    const w = c.ephemeralMessage || c.viewOnceMessage || c.viewOnceMessageV2 || c.viewOnceMessageV2Extension || c.documentWithCaptionMessage || c.editedMessage
    if (!w?.message) break
    c = w.message
  }
  return c
}
const esVistaUnica = msg => !!(msg?.viewOnceMessage || msg?.viewOnceMessageV2 || msg?.viewOnceMessageV2Extension ||
  desenvolver(msg)?.imageMessage?.viewOnce || desenvolver(msg)?.videoMessage?.viewOnce || desenvolver(msg)?.audioMessage?.viewOnce)

/** Toque de un botón (v8.19): el `id` del botón llega como si lo hubieran escrito */
function idDeBoton (c) {
  const nf = c.interactiveResponseMessage?.nativeFlowResponseMessage
  if (nf?.paramsJson) { try { const p = JSON.parse(nf.paramsJson); return String(p.id ?? p.selectedId ?? '') } catch {} }
  return c.buttonsResponseMessage?.selectedButtonId || c.templateButtonReplyMessage?.selectedId || c.listResponseMessage?.singleSelectReply?.selectedRowId || ''
}

export function textoDe (msg) {
  const c = desenvolver(msg) || {}
  return c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || c.documentMessage?.caption || idDeBoton(c) || ''
}

function citadoDe (m) {
  const c = desenvolver(m.message) || {}
  const tipo = Object.keys(c).find(k => c[k]?.contextInfo?.quotedMessage)
  const ci = tipo && c[tipo].contextInfo
  if (!ci) return null
  return { message: ci.quotedMessage, key: { remoteJid: m.key.remoteJid, id: ci.stanzaId, participant: ci.participant, fromMe: false } }
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' }
const ext = (mime, nombre) => EXT[(mime || '').split(';')[0]] || path.extname(nombre || '').slice(1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'

async function capturarAnuncio (q, ctx, bot, nombreBase) {
  if (esVistaUnica(q.message)) throw new Error('No guardo mensajes de vista única. Usa una foto o video normal.')
  const c = desenvolver(q.message) || {}
  const texto = c.conversation || c.extendedTextMessage?.text
  if (texto) return { tipo: 'texto', texto }
  const mapa = [['imageMessage', 'imagen'], ['videoMessage', 'video'], ['audioMessage', 'audio'], ['documentMessage', 'documento'], ['stickerMessage', 'sticker']]
  const hit = mapa.find(([k]) => c[k])
  if (!hit) throw new Error('Ese tipo de mensaje no se puede guardar.')
  const [k, tipo] = hit
  const media = c[k]
  const buf = await ctx.descargar({ key: q.key, message: c })
  if (!buf?.length) throw new Error('No pude descargar el archivo. Reenvíalo y vuelve a intentar.')
  const archivo = path.join(bot.mediaDir, `${nombreBase}.${ext(media.mimetype, media.fileName)}`)
  fs.mkdirSync(bot.mediaDir, { recursive: true }) // por si la carpeta se borró (limpieza, restauración o se volvió a agregar el número)
  fs.writeFileSync(archivo, buf)
  return { tipo, archivo, texto: media.caption || '', mimetype: media.mimetype, nombre: media.fileName, ptt: !!media.ptt, gif: !!media.gifPlayback }
}

/* ───────────── Menú ───────────── */
function lineaSlot (bot, n) {
  const s = bot.db.slots[n]
  if (!s.mensaje) return `│ ${NUM[n] || n} ⚪ Vacío`
  const icono = s.activo ? (bot.enviando === n ? '📤' : '🟢') : '🔴'
  const cuando = [s.intervaloMin ? `cada ${fmtMin(s.intervaloMin)}` : '', s.horas.length ? `⏰ ${s.horas.join(',')}` : ''].filter(Boolean).join(' · ') || 'sin tiempo'
  const tipo = s.mensaje.tipo === 'texto' ? 'Texto' : `${TIPO[s.mensaje.tipo]}${s.mensaje.texto ? ' + texto' : ''}`
  const prox = s.activo && s.intervaloMin && s.proximoEnvio ? ` · ⏭️ ${hora(s.proximoEnvio)}` : ''
  return `│ ${NUM[n] || n} ${icono} ${cuando} · ${tipo}${prox}`
}

export function menu (bot, latenciaMs, esSuper) {
  const { db } = bot
  const g = bot.gestor
  const p = db.prefijo
  const activos = Object.values(db.slots).filter(s => s.activo && s.mensaje).length
  const mem = process.memoryUsage().rss / 1048576
  const tot = os.totalmem() / 1073741824
  const noct = db.nocturno.activo ? `*ON · ${db.nocturno.desde}–${db.nocturno.hasta}*${bot.esHorarioNocturno() ? ' 😴' : ''}` : '*OFF · 24/7*'
  const ab = db.antiBan
  const conectados = [...g.bots.values()].filter(b => b.conectado).length
  // Con muchos slots el menú solo muestra los que tienen anuncio (y cuenta los libres)
  const usados = Array.from({ length: bot.limiteSlots }, (_, i) => i + 1).filter(n => bot.db.slots[n]?.mensaje)
  const slots = (usados.length ? usados.map(n => lineaSlot(bot, n)).join('\n') : '│ (sin anuncios todavía · usa .setspam 1)') + `\n│ ⚪ ${bot.limiteSlots - usados.length} slots libres de ${bot.limiteSlots}`

  const viñ = emojiCmd() || '➤'
  const cmds = (t, l) => [`╭━━━〔 ${t} 〕━━━⬣`, ...l.map(x => `┃ ${viñ} ${x}`), '╰━━━━━━━━━━━━━━━━⬣'].join('\n')
  const sup = esSuper ? '\n\n' + cmds('🤖 *MULTI-BOT*', [`*${p}bots*`, `*${p}addbot* [num] [1d/7d/1m/3m/prueba]`, `*${p}reconectar* [num]`, `*${p}delbot* [num] confirmar`]) : ''

  return `┏━━━━━━━━━━━━━━━━━━━━━┓
┃  ${db.emojiSlot} *${db.botName.toUpperCase()}* ${db.emojiSlot}
┗━━━━━━━━━━━━━━━━━━━━━┛
📱 _+${bot.numero}_ · ${activos ? '🟢' : '🟡'} _Motor ${activos ? 'activo' : 'en espera'} · ${activos}/${bot.limiteSlots} slots_

╭─❖ *S I S T E M A* ❖
│ ⏱️ Activo: *${fmtDur(Date.now() - bot.inicio)}*
│ 🏓 Latencia: *${latenciaMs} ms*
│ 💾 RAM: *${mem.toFixed(0)} MB* / ${tot.toFixed(2)} GB
│ 🤖 Bots: *${conectados}/${g.bots.size}* conectados
│ 📨 Enviados: *${db.stats.total}* · ❌ ${db.stats.fallos}
╰──────────────⬣

╭─❖ *A J U S T E S* ❖
│ 🌙 Nocturno: ${noct}
│ 🔔 Aviso: *${db.aviso ? 'ON' : 'OFF'}*
│ 🎨 Estilo anuncio: *${db.estilo} · ${ESTILOS[db.estilo]?.nombre}*
│ 🛡️ Anti-ban: *${ab.delayMinSeg}–${ab.delayMaxSeg}s* · tope *${ab.maxEnviosGrupoDia || '∞'}/día*
│ 👥 Grupos: *${bot.grupos.length}* (${db.gruposPausados.length} pausados)
│ 📅 Servicio: *${bot.txtVence()}*
╰──────────────⬣

╭─❖ *S L O T S* ❖
${slots}
╰──────────────⬣

${cmds('📝 *ANUNCIOS*', [`*${p}setspam* [n] (responde a un mensaje)`, `*${p}setspam* [n] texto…`, `*${p}verspam* [n] · *${p}delspam* [n]`, `*${p}tiempospam* [n/todo] [30m/4h/1h30m]`, `*${p}horaspam* [n] 08:00,14:30 · off`, `*${p}grupospam* [n] todos / 1,3,5-8`])}

${cmds('🚀 *MOTOR*', [`*${p}iniciar* [n/todo] · *${p}stop* [n/todo]`, `*${p}probarspam* [n/todo]`, `*${p}enviarya* [n]`, `*${p}reanudar* [n] [5pm]`, `*${p}pausa* [2h/hasta 8am/off]`, `*${p}simultaneo* [on/off]`, `*${p}modo* [n] on/off (mencionar a todos sin @)`, `*${p}estiloestado* on/off`, `*${p}avisame* [on/off]`, `*${p}ia* [pregunta]`, `*${p}ia anuncio*`, `*${p}ia variantes* [n]`, `*${p}autoia* [on/off/info] (vendedor IA)`, `*${p}autoia voz* on/off (contestar audios con audio)`, `*${p}seguimiento* on/off (escribe a quien preguntó y no compró)`, `*${p}llave_tienda_spam* [llave] (vender con tu tienda web)`, `*${p}compañia* [número] (compañía del número)`, `*${p}pedidos* · *${p}entregado* [n] · *${p}cancelar* [n]`, `*${p}aprobar* on/off (OK en Telegram antes de entregar)`, `*${p}foto* [grupo]`, `*${p}nombrebb* [nombre]`, `*${p}estadobb* [texto/foto/video]`, `*${p}del*`, `*${p}estado* · *${p}stats* · *${p}logs*`])}

${cmds('👥 *GRUPOS*', [`*${p}listagrupos* · *${p}actualizar*`, `*${p}ignorar* (ver${esSuper ? ' · cambiar: 100/off/todos' : ''}) · *${p}salud*`, `*${p}porque* [slot] (por qué no llega a todos)`, `*${p}off grupo* [n,n] · *${p}on grupo* [n/todos]`])}

${cmds('🧩 *EXTRAS*', [`*${p}horas* (mejores horas) · *${p}unirse* link1 link2…`, `*${p}restaurar* [fecha] (respaldos)`, `*${p}resumen* [on/off/21:00/ya] (reporte diario)`, `*${p}variante* [n] texto… · lista · borrar`, `Variables en anuncios: {grupo} {saludo} {dia} {fecha} {hora} · {Hola|Buenas}`, `*${p}limpiar* (grupos que fallan) · *${p}respaldo*`, `*${p}expira* [slot] [3d/12h/off] (apagado automático)`, `*${p}topgrupos* (qué grupos fallan/rinden)`, `*${p}reanudar* · *${p}version*`, `*${p}code* (si tu bot se desconecta: ponlo en el grupo con el bot maestro y te da el código)`, `*${p}perfil* · *${p}grafica* · *${p}logros* (tarjetas en imagen)`, `*${p}flyer* [tema] título | línea | contacto`, `*${p}plantillas* · *${p}guia* · *${p}tema* · *${p}reacciones* · *${p}botones*`, `*${p}vence* (ver) ${esSuper ? '· +30 · 1m/3m/12m · prueba · off' : ''}`, ...(esSuper ? [`*${p}precio* [monto] · *${p}setpago* [texto de cobro]`, `*${p}pagado* [monto] [1m/30d] · *${p}pagos* (cobros)`, `*${p}mantenimiento* on/off · *${p}respaldoserver*`, `*${p}revincular* [número] (código nuevo)`] : [])])}

${cmds('🛡️ *SEGURIDAD*', [`*${p}nocturno* 23:00-07:00 · on/off`, `*${p}antiban* [min] [max]`, `*${p}antiban tope* [n] · jitter [%] · escribir on/off`, `*${p}addowner* [num] · *${p}delowner* [num] · *${p}owners*`, `*${p}auto* [texto] · on/off · bloquear 2/1/off (respuesta a privados)`, `*${p}kicktodos* (vacía el grupo · pide confirmar · solo dueños)`])}

${cmds('🎵 *DESCARGAS*', [`*${p}play* [canción o link] (audio)`, `*${p}playvid* [título o link] (video)`, `*${p}ss* (responde a un video con audio → sticker con sonido)`])}

${cmds('🎨 *DISEÑO*', [`*${p}setbotname* · *${p}setbotimg* (responde foto)`, `*${p}spamestilo* [1-6] · *${p}setemojispam*`, `*${p}on aviso* · *${p}off aviso*`, `*${p}setprefijo* [símbolo] · *${p}backup*`, `*${p}canal* [link] · *${p}canal off* · *${p}canal modo tarjeta/encabezado/grande/link*`, `*${p}canal imagen* (responde foto) · *${p}canal imagen auto* (foto del canal/grupo)`, `*${p}canal anuncios on/off* (tu canal también en los anuncios a grupos)`])}${sup}

━━━━━━━━━━━━━━━━━━━━━
› *${p}menu* este panel`
}

/* ───────────── Comandos ───────────── */
export async function ejecutar (m, bot, ctx) {
  const { db } = bot
  const texto = textoDe(m.message).trim()
  const p = db.prefijo
  if (!texto.startsWith(p)) return false
  const [cmdRaw, ...args] = texto.slice(p.length).trim().split(/\s+/)
  const cmd = (cmdRaw || '').toLowerCase()
  const resto = texto.slice(p.length + (cmdRaw || '').length).trim()
  const chat = m.key.remoteJid
  // Nunca contestar un comando viejo: si por lo que sea la respuesta va a salir más de 3 min después, se descarta
  const tsCmd = Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp ?? 0) * 1000 || Date.now()
  const r = async t => {
    if (bot.revocados?.has(m.key.id)) { console.log(`[${bot.numero}] ⏭️ respuesta descartada: borraste ese comando`); return null }
    if (Date.now() - tsCmd > 180_000) { console.log(`[${bot.numero}] ⏭️ respuesta a «${texto.slice(0, 30)}» descartada: el comando ya tiene ${Math.round((Date.now() - tsCmd) / 60000)} min`); return null }
    return bot.responder(chat, { text: t }, { quoted: m })
  }
  // v8.19: respuesta con botones (si están apagados con .botones off o WhatsApp no los acepta, va el texto)
  const rb = async (t, botones, { imagen, respaldo } = {}) => {
    if (db.botones !== false && bot.enviarBotones && !bot.revocados?.has(m.key.id) && Date.now() - tsCmd <= 180_000) {
      try { return await bot.enviarBotones(chat, { texto: t, botones, quoted: m, imagen }) } catch (e) { bot.log?.(`Botones: ${e?.message || e} (mando texto)`) }
    }
    return respaldo ? respaldo() : r(t)
  }
  const BR = (texto, id) => ({ tipo: 'reply', texto, id })
  const max = bot.limiteSlots
  const esSuper = bot.esSuperDesde(m)
  const g = bot.gestor
  const slotArg = () => {
    const n = +args[0]
    if (!(n >= 1 && n <= max)) { r(`⚠️ Indica un slot del 1 al ${max}. Ej: *${p}${cmd} 1*`); return null }
    return n
  }
  const soloSuper = () => { if (!esSuper) r('🔒 Solo un super-admin puede usar este comando.'); return esSuper }

  switch (cmd) {
    case 'menu': case 'help': case 'ayuda': {
      const lat = Math.max(0, Date.now() - Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp ?? 0) * 1000)
      const t = aplicarTema(menuSeccion(menu(bot, lat, esSuper), args[0], p, saludo(m.pushName)), db.tema)
      const conImg = db.botImg && fs.existsSync(db.botImg)
      const normal = () => conImg ? bot.responder(chat, { image: fs.readFileSync(db.botImg), caption: t, __canal: false }) : bot.responder(chat, { text: t, __canal: false }) // menú sin canal
      if (!args[0]) {
        // v8.19: las secciones en una lista (y el menú completo con un toque)
        const secs = [['guia', '📖 Guía fácil', 'Paso a paso para todo'], ['anuncios', '📝 Anuncios', 'Guardar y editar slots'], ['motor', '🚀 Motor', 'Iniciar, pausar, probar'], ['grupos', '👥 Grupos', 'Lista, pausar, salud'], ['seguridad', '🛡️ Seguridad', 'Nocturno, anti-ban, owners'], ['extras', '🧩 Extras', 'Respaldos, horas, tarjetas'], ['descargas', '🎵 Descargas', 'Música y video'], ['diseno', '🎨 Diseño', 'Nombre, foto, estilo, canal']]
        await rb(t, [
          { tipo: 'lista', texto: '📂 Secciones', secciones: [{ titulo: 'Menú', filas: secs.map(([k, ti, de]) => ({ titulo: ti, desc: de, id: k === 'guia' ? `${p}guia` : `${p}menu ${k}` })) }] },
          BR('📖 Guía', `${p}guia`),
          BR('📜 Menú completo', `${p}menu todo`)
        ], { imagen: /\.(jpe?g|png)$/i.test(db.botImg || '') && conImg ? fs.readFileSync(db.botImg) : undefined, respaldo: normal })
        break
      }
      await normal()
      break
    }

    case 'autorespuesta': case 'auto': case 'autoresp': {
      const ar = db.autoResp
      const a0 = (args[0] || '').toLowerCase()
      const estado = () => `🤖 *AUTORESPUESTA (privados)*\nEstado: *${ar.activo ? 'ACTIVA ✅' : 'APAGADA ⛔'}*\nBloqueo: *${{ segundo: 'al 2º mensaje 🚫', primero: 'tras responder 🚫', off: 'no bloquea' }[ar.bloqueo]}*\n\n📝 Texto:\n${ar.texto || '(sin texto)'}\n\n*${p}auto Tu texto aquí* → guarda el texto y lo activa\n*${p}auto on* / *off*\n*${p}auto bloquear 2* (al 2º mensaje) · *1* (tras responder) · *off*\n*${p}auto probar*`
      if (!a0) { await r(estado()); break }
      if (a0 === 'on' || a0 === 'off') {
        if (a0 === 'on' && !ar.texto) { await r(`⚠️ Primero escribe el texto: *${p}auto Hola, soy un bot…*`); break }
        ar.activo = a0 === 'on'; bot.guardar(); await r(ar.activo ? '✅ Autorespuesta ACTIVADA.' : '⛔ Autorespuesta apagada.'); break
      }
      if (a0 === 'bloquear') {
        const v = (args[1] || '').toLowerCase()
        const mapa = { 2: 'segundo', segundo: 'segundo', on: 'segundo', 1: 'primero', primero: 'primero', ya: 'primero', off: 'off', no: 'off' }
        if (!mapa[v]) { await r(`🚫 Bloqueo: *${{ segundo: 'al 2º mensaje', primero: 'tras responder', off: 'apagado' }[ar.bloqueo]}*\nCambiar:\n*${p}auto bloquear 2* → bloquea si escriben un 2º mensaje\n*${p}auto bloquear 1* → bloquea justo después de responder\n*${p}auto bloquear off* → nunca bloquea`); break }
        ar.bloqueo = mapa[v]; bot.guardar()
        await r({ segundo: '🚫 Se responde al primer mensaje y, si escriben un segundo, se bloquea.', primero: '🚫 Se responde y se bloquea de inmediato.', off: '✅ Ya no bloquea; solo responde (1 vez cada 24 h por persona).' }[ar.bloqueo]); break
      }
      if (a0 === 'probar') { await r(ar.texto || '(sin texto)'); break }
      if (a0 === 'reset') { ar.vistos = {}; bot.guardar(); await r('🔄 Lista de contactos ya atendidos borrada.'); break }
      ar.texto = resto.trim(); ar.activo = true; bot.guardar()
      await r(`✅ Texto guardado y autorespuesta ACTIVADA.\n${{ segundo: '🚫 Si escriben un segundo mensaje, se bloquean.', primero: '🚫 Después de responder, el contacto se bloquea.', off: 'No se bloquea a nadie.' }[ar.bloqueo]}\n\n${ar.texto}`)
      break
    }

    case 'canal': case 'setcanal': { // cada quien su canal: el número del bot, sus mini-owners y el super-admin (solo cambia el de ESTE bot)
      const a0 = (args[0] || '').toLowerCase()
      if (!a0) { await r(db.canal ? `📣 Canal activo: *${db.canal.nombre}* (modo ${db.canal.modo || 'encabezado'})\nCambiar: *${p}canal link*\nQuitar: *${p}canal off*\nEstilo: *${p}canal modo tarjeta* (chica) · *encabezado* · *grande*\nEstilos: *${p}canal estilos* · Con foto: *${p}canal imagen* (responde a una foto) · *${p}canal titulo* texto · *${p}canal texto* texto` : `📣 Sin canal.\nUso: *${p}canal https://whatsapp.com/channel/XXXX*`); break }
      if (['off', 'quitar'].includes(a0)) { db.canal = null; bot.guardar(); await r('🗑️ Canal quitado.'); break }
      if (a0 === 'anuncios') {
        const v = (args[1] || '').toLowerCase()
        if (!['on', 'off'].includes(v)) { await r(`📣 Canal en los anuncios: *${db.canalEnAnuncios === false ? 'OFF' : 'ON'}*\nCambiar: *${p}canal anuncios on* / *off*`); break }
        db.canalEnAnuncios = v === 'on'; bot.guardar()
        await r(`✅ Los anuncios ${db.canalEnAnuncios ? 'ahora SÍ' : 'ya NO'} llevan el canal/grupo arriba.`); break
      }
      if (a0 === 'modo') {
        const mo = (args[1] || '').toLowerCase()
        if (!db.canal || !['encabezado', 'tarjeta', 'grande', 'link'].includes(mo)) { await r(`⚠️ Primero pon el canal. Modos: *${p}canal modo encabezado* (Reenviado de canal) · *tarjeta* (chica) · *grande* · *link* (link escrito al final)`); break }
        db.canal.modo = mo; bot.guardar()
        await r(`✅ Modo del canal: *${mo}*` + (mo === 'tarjeta' || mo === 'grande' ? `\n\nℹ️ WhatsApp ya no entrega los mensajes con tarjeta (ni en grupos ni en privado), así que el bot usa ${db.canal.jid ? 'el encabezado «Reenviado de canal · Ver canal»' : 'el link del grupo en los anuncios'}.` : '')); break
      }
      if (a0 === 'estilo' || a0 === 'estilos') {
        const n = +args[1]
        if (!ESTILOS_CANAL[n]) { await r(`🎴 *Estilos de la tarjeta* (modo tarjeta chica)\n\n${Object.entries(ESTILOS_CANAL).map(([k, v]) => `*${k}* · ${v}`).join('\n')}\n\nEl que viene por defecto es el *5*.\nElige: *${p}canal estilo 4*`); break }
        if (!db.canal) { await r('⚠️ Primero pon el canal o grupo con *' + p + 'canal link*'); break }
        db.canal.estilo = n; if (db.canal.modo === 'encabezado') db.canal.modo = 'tarjeta'; bot.guardar()
        await r(`✅ Estilo *${n} · ${ESTILOS_CANAL[n]}* activado (tarjeta chica).`); break
      }
      if (a0 === 'titulo' || a0 === 'texto') {
        if (!db.canal) { await r('⚠️ Primero pon el canal o grupo con *' + p + 'canal link*'); break }
        const v = resto.replace(/^\S+\s*/, '').trim()
        if (/^(off|borrar)$/i.test(v) || !v) { delete db.canal[a0]; bot.guardar(); await r(`✅ ${a0} restablecido.`); break }
        db.canal[a0] = v.slice(0, 80); bot.guardar(); await r(`✅ ${a0 === 'titulo' ? 'Título' : 'Texto'} de la tarjeta: *${db.canal[a0]}*\nSe ve en los anuncios y respuestas (modo *tarjeta* o *grande*).`); break
      }
      if (a0 === 'imagen' || a0 === 'foto') {
        if (!db.canal) { await r('⚠️ Primero pon el canal o grupo con *' + p + 'canal link*'); break }
        if (/^(off|quitar)$/i.test(args[1] || '')) { db.canal.imagen = null; bot.guardar(); bot._thumbRuta = null; await r('🗑️ Imagen de la tarjeta quitada.'); break }
        if (/^(auto|canal|grupo)$/i.test(args[1] || '')) {
          let u = null
          try {
            if (db.canal.tipo === 'grupo' && db.canal.gjid) u = await bot.sock.profilePictureUrl(db.canal.gjid, 'image')
            else if (db.canal.jid) { const info = await bot.sock.newsletterMetadata('jid', db.canal.jid).catch(() => null); u = urlFotoCanal(info) || await bot.sock.profilePictureUrl(db.canal.jid, 'image') }
          } catch {}
          const foto = await guardarMiniatura(u, path.join(bot.mediaDir, 'canal-thumb.jpg'))
          if (!foto) { await r(`⚠️ No pude leer la foto. Ponla a mano: responde a una foto con *${p}canal imagen*`); break }
          db.canal.imagen = foto; bot._thumbRuta = null; bot.guardar(); await r('✅ Foto del canal/grupo puesta en la tarjeta.'); break
        }
        const q = citadoDe(m); const cc = q && desenvolver(q.message)
        if (!cc?.imageMessage) { await r(`⚠️ Responde a una *foto* con *${p}canal imagen*`); break }
        try {
          const a = await capturarAnuncio(q, ctx, bot, 'canalimg')
          const sharp = (await import('sharp')).default
          const dest = path.join(path.dirname(a.archivo), 'canal-thumb.jpg')
          await sharp(a.archivo).resize(300, 300, { fit: 'cover' }).jpeg({ quality: 75 }).toFile(dest)
          try { fs.unlinkSync(a.archivo) } catch {}
          db.canal.imagen = dest; bot._thumbRuta = null
          if (db.canal.modo === 'encabezado' && !db.canal.jid) db.canal.modo = 'tarjeta'
          bot.guardar()
          await r(`✅ Imagen puesta en la tarjeta del canal.\nPara que se vea con foto usa el modo *tarjeta* (chica, foto a la derecha) o *grande*: *${p}canal modo tarjeta*`)
        } catch (e) { await r('❌ No pude procesar la imagen: ' + e.message) }
        break
      }
      const gcode = codigoGrupo(args[0])
      if (gcode) {
        try {
          const gi = await bot.sock.groupGetInviteInfo(gcode)
          db.canal = { jid: null, tipo: 'grupo', gjid: gi.id, code: gcode, nombre: gi.subject || 'Grupo', url: `https://chat.whatsapp.com/${gcode}`, modo: 'tarjeta' }
          const foto = await guardarMiniatura(await bot.sock.profilePictureUrl(gi.id, 'image').catch(() => null), path.join(bot.mediaDir, 'canal-thumb.jpg'))
          if (foto) { db.canal.imagen = foto; bot._thumbRuta = null }
          bot.guardar()
          await r(`✅ Listo. Grupo *${db.canal.nombre}* puesto${foto ? ' con su foto' : ' (no pude leer su foto; ponle una con *' + p + 'canal imagen*)'}.\nEn los *anuncios a grupos* va el link al final y WhatsApp lo muestra como tarjeta *Invitación al chat en grupo* con el botón *Unirme al grupo* (así lo ven todos).`)
        } catch { await r('❌ No pude leer ese link de grupo. Revisa que sea válido y no esté vencido.') }
        break
      }
      const code = codigoCanal(args[0])
      if (!code) { await r('⚠️ Pega el link de tu canal, ej: https://whatsapp.com/channel/0029Va…'); break }
      try {
        const info = await bot.sock.newsletterMetadata('invite', code)
        db.canal = { jid: info.id, nombre: info.name || info.thread_metadata?.name?.text || 'Canal', url: `https://whatsapp.com/channel/${code}`, modo: db.canal?.modo || 'encabezado' }
        const fotoUrl = urlFotoCanal(info) || await bot.sock.profilePictureUrl(info.id, 'image').catch(() => null)
        const foto = await guardarMiniatura(fotoUrl, path.join(bot.mediaDir, 'canal-thumb.jpg'))
        if (foto) { db.canal.imagen = foto; bot._thumbRuta = null }
        bot.guardar()
        await r(`✅ Listo. Canal *${db.canal.nombre}* puesto.\nEn los anuncios a grupos sale arriba como «Reenviado de *${db.canal.nombre}*» con el botón *Ver canal*: eso sí lo ven todos los del grupo.\nSi prefieres el link escrito al final: *${p}canal modo link*`)
      } catch { await r('❌ No pude leer ese canal. Revisa el link y que sea público.') }
      break
    }

    case 'play': case 'musica': case 'musig': {
      if (!resto) { await r(`⚠️ Uso: *${p}play nombre de la canción* o un link`); break }
      await r('🎵 Buscando y descargando… puede tardar un momento.')
      try {
        const x = await cancion(resto)
        await bot.responder(chat, { audio: x.buffer, mimetype: 'audio/mpeg', fileName: `${x.titulo}.mp3` }, { quoted: m })
        await r(`🎵 *${x.titulo}*${x.fuente === 'SoundCloud' ? '\n_Fuente: SoundCloud_' : ''}`)
      } catch (e) { await r(`⚠️ No pude descargar esa canción: ${e.message}`) }
      break
    }

    case 'playvid': case 'ytmp4': case 'play2': {
      if (!resto) { await r(`⚠️ Uso: *${p}playvid título o link*`); break }
      await r('🎬 Buscando y descargando el video… puede tardar un momento.')
      try {
        const x = await video(resto)
        await bot.responder(chat, { video: x.buffer, mimetype: 'video/mp4', caption: x.titulo ? `🎬 ${x.titulo}` : undefined }, { quoted: m })
      } catch (e) { await r(`⚠️ No pude descargar ese video: ${e.message}`) }
      break
    }


    case 'ss': case 'stickeraudio': case 'stickersound': {
      const q = citadoDe(m); const cq = q && desenvolver(q.message)
      const c0 = desenvolver(m.message) || {}
      const fuente = cq?.videoMessage ? { key: q.key, message: cq } : c0.videoMessage ? { key: m.key, message: c0 } : null
      if (!fuente) { await r(`🔊 Responde a un *video con audio* con *${p}ss* y te lo regreso como sticker con sonido.`); break }
      await r('🔊 Haciendo tu sticker con audio…')
      try {
        const buf = await ctx.descargar(fuente)
        if (!buf?.length) throw new Error('no pude descargar el video')
        // WhatsApp no mete el audio DENTRO del sticker: se manda el sticker animado (cuadrado) y enseguida su sonido como nota de voz
        const webp = await stickerDeVideo(buf)
        await bot.responder(chat, { sticker: webp }, { quoted: m })
        try { const ogg = await audioDeVideo(buf); await bot.responder(chat, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }) } catch {}
      } catch (e) { await r(`⚠️ No pude hacer el sticker con audio: ${e.message}`) }
      break
    }

    case 'perfil': case 'tarjeta': case 'mibot': {
      try { const img = await tarjetaPerfil(bot); const nv = nivelDe(db.stats.total); await bot.responder(chat, { image: img, caption: `🪪 *${db.botName}* · Nivel ${nv.nombre}\n${nv.sig ? barra(nv.frac) + ' ' + pct(nv.frac) + ' hacia ' + nv.sigNombre : 'Nivel máximo'}\n🔥 Racha: *${racha(db)}* días` }, { quoted: m }) }
      catch (e) { await r(bot.textoResumen() + '\n\n_(Imagen no disponible en este servidor)_') }
      break
    }

    case 'grafica': case 'grafico': case 'graficas': {
      try { await bot.responder(chat, { image: await tarjetaGrafica(bot), caption: '📊 Envíos de los últimos 14 días y horas con más actividad en tus grupos.' }, { quoted: m }) }
      catch (e) { await r('📈 *Últimos 7 días*\n' + graficaTexto(db)) }
      break
    }

    case 'flyer': case 'cartel': {
      const t0 = +args[0]; const tema = t0 >= 1 && t0 <= TEMAS_FLYER.length ? t0 : 1
      const cuerpo = (t0 >= 1 && t0 <= TEMAS_FLYER.length ? resto.replace(/^\d+\s*/, '') : resto).trim()
      if (!cuerpo) { await r(`🎨 *Flyer en imagen*\n\nEscribe: *${p}flyer [tema] Título | línea de apoyo | contacto*\nEj: *${p}flyer 2 Súper oferta | Todo al 2x1 este fin | WhatsApp 5566778899*\n\nTemas: ${TEMAS_FLYER.map((x, i) => `${i + 1}=${x.n}`).join(' · ')}`); break }
      const [tit, sub = '', pie = ''] = cuerpo.split('|').map(x => x.trim())
      try { await bot.responder(chat, { image: await imagenFlyer(tema, tit.slice(0, 80), sub.slice(0, 120), pie.slice(0, 40)), caption: `✅ Listo. Para usarlo como anuncio responde a esta imagen con *${p}setspam 1*` }, { quoted: m }) }
      catch (e) { await r('⚠️ No pude generar la imagen en este servidor.') }
      break
    }

    case 'plantillas': case 'plantilla': {
      const n = +args[0]
      if (!(n >= 1 && n <= PLANTILLAS.length)) { await r(`📋 *PLANTILLAS DE ANUNCIO*\n\n${PLANTILLAS.map((x, i) => `${i + 1}. ${x[0]}`).join('\n')}\n\nVer una: *${p}plantilla 1*\nGuardarla en un slot: *${p}plantilla 1 3* (queda en el slot 3 para que cambies lo que está entre [ ])`); break }
      const pl = PLANTILLAS[n - 1]; const sl = +args[1]
      if (sl >= 1 && sl <= max) { db.slots[sl].mensaje = { tipo: 'texto', texto: pl[1] }; bot.guardar(); await r(`✅ Plantilla *${pl[0]}* guardada en el slot *${sl}*.\nEdítala con *${p}setspam ${sl} tu texto* (copia el texto y cambia lo que está entre [ ]).`) }
      else await r(`📋 *${pl[0]}*\n\n${pl[1]}\n\n_Guárdala directo: *${p}plantilla ${n} 1*_`)
      break
    }

    case 'guia': case 'guía': case 'guias': case 'guías': case 'tutorial': {
      // v8.21: .guia sola → índice con botones · .guia <tema> → la guía y al final botones para seguir
      const t = (args[0] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^numero$|^multinumero$/, 'numeros').replace(/^empezar$/, 'inicio').replace(/^anuncios$/, 'slots')
      const lista = { tipo: 'lista', texto: '📖 Temas', secciones: [{ titulo: 'Guías', filas: TEMAS_GUIA.map(x => ({ titulo: NOMBRE_GUIA[x]?.[0] || x, desc: NOMBRE_GUIA[x]?.[1] || '', id: `${p}guia ${x}` })) }] }
      if (!GUIAS[t]) {
        await rb(`📖 *GUÍA DEL BOT*\nSencilla y paso a paso. Elige un tema 👇\n\n${TEMAS_GUIA.map(x => `› *${p}guia ${x}* — ${NOMBRE_GUIA[x]?.[1] || ''}`).join('\n')}`, [lista, BR('🚀 Empezar', `${p}guia inicio`), BR('🧯 Si algo falla', `${p}guia problemas`)])
        break
      }
      const g = GUIAS[t](p)
      const partes = Array.isArray(g) ? g : [g]
      for (const [i, parte] of partes.entries()) {
        if (i < partes.length - 1) { await r(parte); await new Promise(res => setTimeout(res, 1200)); continue }
        const sig = TEMAS_GUIA[(TEMAS_GUIA.indexOf(t) + 1) % TEMAS_GUIA.length]
        await rb(parte, [BR(`➡️ ${NOMBRE_GUIA[sig]?.[0] || sig}`, `${p}guia ${sig}`), lista, BR('📋 Menú', `${p}menu`)])
      }
      break
    }

    case 'logros': case 'medallas': {
      try { (await import('./extras.js')).revisarLogros(bot); bot.guardar() } catch {}
      const nv = nivelDe(db.stats.total)
      await r(`🏆 *TUS LOGROS*\n⭐ Nivel *${nv.nombre}* ${nv.sig ? barra(nv.frac) + ' ' + pct(nv.frac) : ''}\n🔥 Racha: *${racha(db)}* días\n\n${LOGROS.map(l => (db.logros?.[l[0]] ? '✅ ' : '🔒 ') + l[1]).join('\n')}`)
      break
    }

    case 'tema': {
      const t = (args[0] || '').toLowerCase()
      if (!TEMAS[t]) { await r(`🎭 *TEMAS DEL MENÚ* · actual: *${db.tema}*\n\n${Object.entries(TEMAS).map(([k, v]) => `› *${p}tema ${k}* — ${v}`).join('\n')}`); break }
      db.tema = t; bot.guardar()
      await r(`🎭 Tema *${t}* activado. Mira cómo queda con *${p}menu*`); break
    }

    case 'canaljid': {
      if (!soloSuper()) break
      const j = (args[0] || '').trim()
      if (j === 'off') { guardarJidCanal(null); await r('✅ Canal fijo manual quitado (se intentará leer solo).'); break }
      if (!/^\d{10,}@newsletter$/.test(j)) { await r(`Uso: *${p}canaljid 120363XXXXXXXXXX@newsletter*\nSi no lo sabes, mira *${p}canaltest*.`); break }
      guardarJidCanal(j); await r('✅ Listo. Prueba con *' + p + 'menu*'); break
    }

    case 'canaltest': {
      const cf = await canalFijo(bot.sock); const e = estadoCanalFijo()
      await bot.responder(chat, { text: `🧪 *Canal del menú*\nModo: *${cf.modo}*\n${e.ok ? '✅ Canal leído: ' + e.jid : '⚠️ No pude leer el canal: ' + (e.error || 'aún no se intenta')}\n\nEste mensaje debe mostrar el canal arriba.`, __canal: cf })
      break
    }

    case 'botones': case 'buttons': {
      const a = (args[0] || '').toLowerCase()
      if (a !== 'on' && a !== 'off') { await r(`🔘 Botones: *${db.botones !== false ? 'ON' : 'OFF'}*\nSalen en el *${p}menu*, en *${p}verspam* y al confirmar *${p}kicktodos* / *${p}delbot*.\nSi en tu WhatsApp no se ven: *${p}botones off*`); break }
      db.botones = a === 'on'; bot.guardar(); await r(a === 'on' ? '🔘 Botones *ON*' : '📝 Botones *OFF*: todo en texto'); break
    }

    case 'reacciones': {
      const a = (args[0] || '').toLowerCase()
      if (a !== 'on' && a !== 'off') { await r(`😀 Reacciones a comandos: *${db.reacciones !== false ? 'ON' : 'OFF'}*\nCambia con *${p}reacciones on* / *off*`); break }
      db.reacciones = a === 'on'; bot.guardar(); await r(`😀 Reacciones *${a.toUpperCase()}*`); break
    }

    case 'salud': await r(bot.salud()); break

    case 'porque': case 'diag': case 'diagnostico': { const n = slotArg(); if (!n) break; if (!bot.grupos.length) await bot.actualizarGrupos().catch(() => {}); await r(bot.diagnostico(n)); break }

    case 'ignorar': {
      const ig = db.ignorar
      const a0 = (args[0] || '').toLowerCase()
      const nums = () => parseLista(args.slice(1).join(',')).map(i => bot.grupos[i - 1]?.id).filter(Boolean)
      if (!a0) {
        await r(`🙈 *No leer grupos grandes*\nEstado: ${ig.todos ? '*todos los grupos* (solo privado)' : ig.limite > 0 ? `grupos de más de *${ig.limite}* miembros` : '*apagado*'}\nExentos: ${ig.exentos.length}${esSuper ? `\n\n*${p}ignorar 100* · *${p}ignorar off* · *${p}ignorar todos*\n*${p}ignorar permitir 3,5* · *${p}ignorar quitar 3* (números de ${p}listagrupos)` : ''}\n🔒 Fijo en *5* por defecto; solo un super-admin lo cambia.\n\nEl envío de anuncios NO cambia. Solo se dejan de leer los comandos y chats de esos grupos.`)
        break
      }
      if (!soloSuper()) break // el límite lo fija el super-admin
      if (a0 === 'off' || a0 === '0') { ig.limite = 0; ig.todos = false }
      else if (a0 === 'todos') { ig.todos = true }
      else if (a0 === 'permitir' || a0 === 'quitar') {
        if (!bot.grupos.length) await bot.actualizarGrupos()
        const ids = nums()
        if (!ids.length) { await r(`⚠️ Usa los números de *${p}listagrupos*. Ej: *${p}ignorar ${a0} 3,5*`); break }
        ig.exentos = a0 === 'permitir' ? [...new Set([...ig.exentos, ...ids])] : ig.exentos.filter(x => !ids.includes(x))
      } else {
        const n = parseInt(a0, 10)
        if (!(n >= 5 && n <= 5000)) { await r(`⚠️ Pon un número de miembros entre 5 y 5000. Ej: *${p}ignorar 100*`); break }
        ig.limite = n; ig.todos = false
      }
      bot.guardar()
      await r(`🙈 Listo. ${ig.todos ? 'Ya no leo *ningún* grupo (solo privado).' : ig.limite > 0 ? `Ya no leo grupos de más de *${ig.limite}* miembros.` : 'Leo todos los grupos otra vez.'} Exentos: ${ig.exentos.length}. Aplica a mensajes nuevos.`)
      break
    }

    case 'vence': case 'vencimiento': case 'plan': {
      const a0 = (args[0] || '').toLowerCase()
      if (!a0) { await r(`📅 *Servicio de +${bot.numero}*\n${bot.txtVence()}${db.vence > 0 && !bot.vencido() ? '\n' + (() => { const d0 = db.venceDesde > 0 && db.venceDesde < db.vence ? db.venceDesde : db.vence - 30 * 86400000; const f = (db.vence - Date.now()) / (db.vence - d0); return barra(f, 12) + ' *' + pct(f) + '* restante' })() : ''}${esSuper ? `\n\n*${p}vence +30* (suma días) · *${p}vence 1m / 3m / 12m* (plan) · *${p}vence prueba*\n*${p}vence 2027-03-15* · *${p}vence off*` : ''}`); break }
      if (!soloSuper()) break
      if (!bot.aplicarVence(a0)) { await r(`⚠️ Uso: *${p}vence +30* · *${p}vence 1m* (3m, 12m) · *${p}vence prueba* (48 h, 3 slots) · *${p}vence 2027-03-15* · *${p}vence off*`); break }
      if (a0 === 'off' || a0 === 'nunca') { await r('✅ Sin vencimiento.'); break }
      await r(`✅ Servicio actualizado\n📅 ${bot.txtVence()}\n_Se avisa al cliente 7, 3 y 1 día antes. Al vencer, los anuncios se pausan solos._`)
      break
    }

    case 'limitespam': case 'limiteslots': case 'limite': {
      if (!soloSuper()) break
      const n = +args[0]
      if (args[0] === undefined) { await r(`📦 Límite de slots de este número: *${bot.limiteSlots}* (máximo del sistema ${config.maxSlots})\nCambiar: *${p}limitespam 10* · quitar: *${p}limitespam 0*`); break }
      if (!(n >= 0 && n <= config.maxSlots)) { await r(`⚠️ Pon un número de 0 a ${config.maxSlots} (0 = sin límite extra).`); break }
      db.limiteSlots = n; bot.guardar()
      const fuera = Object.entries(db.slots).filter(([k, x]) => +k > bot.limiteSlots && x.activo).length
      await r(`✅ Límite: *${bot.limiteSlots} slots*${fuera ? `\n⚠️ ${fuera} slot(s) activos por encima del límite dejarán de enviar.` : ''}`)
      break
    }

    case 'resumen': {
      const rs = db.resumen; const a0 = (args[0] || '').toLowerCase()
      if (a0 === 'ya') { await r(bot.textoResumen()); break }
      if (a0 === 'on' || a0 === 'off') { rs.activo = a0 === 'on'; bot.guardar() }
      else if (horaValida(a0)) { rs.hora = normHora(a0); rs.activo = true; rs.ultimo = ''; bot.guardar() }
      else if (a0) { await r(`⚠️ Uso: *${p}resumen on/off* · *${p}resumen 21:00* · *${p}resumen ya*`); break }
      await r(`📊 *Resumen diario*: ${rs.activo ? '🟢 ON' : '⚪ OFF'} · a las *${rs.hora}*\nLlega por privado a los dueños de este bot.\n*${p}resumen ya* para verlo ahora.`)
      break
    }

    case 'variante': case 'variantes': {
      const n = slotArg(); if (!n) break
      const s = db.slots[n]; const a1 = (args[1] || '').toLowerCase()
      if (!s.mensaje) { await r(`⚪ El slot ${n} está vacío. Primero *${p}setspam ${n}*.`); break }
      if (!a1 || a1 === 'lista') { await r(`🔀 *Variantes del slot ${n}* (${(s.variantes || []).length})\n${(s.variantes || []).map((v, i) => `${i + 1}. ${typeof v === 'string' ? v.slice(0, 80) : `${TIPO[v.tipo] || v.tipo}${v.texto ? ': ' + v.texto.slice(0, 60) : ''}`}`).join('\n') || '(ninguna)'}\n\nEl bot alterna entre el texto original y las variantes en cada grupo (evita mensajes idénticos = menos riesgo de ban).\n*${p}variante ${n} ver* (completas) · *${p}variante ${n} ver 2*\n*${p}variante ${n} Tu texto alterno…* (o responde a una foto/video) · *${p}variante ${n} borrar 2* · *${p}variante ${n} borrar todas*`); break }
      if (a1 === 'ver') {
        const vs = s.variantes || []
        if (!vs.length) { await r(`⚪ El slot ${n} no tiene variantes. Créalas con *${p}ia variantes ${n}*`); break }
        const k = +args[2]
        const sel = k >= 1 && k <= vs.length ? [[k, vs[k - 1]]] : vs.map((v, i) => [i + 1, v])
        for (const [i, v] of sel) {
          try {
            const c = bot.construirMensaje(typeof v === 'string' ? { ...s.mensaje, texto: v } : v)
            const pre = `🔀 *Variante ${i} de ${vs.length}* (slot ${n})\n\n`
            await bot.responder(chat, typeof c.text === 'string' ? { ...c, text: pre + c.text } : { ...c, caption: pre + (c.caption || '') })
          } catch (e) { await r(`⚠️ Variante ${i}: ${e.message}`) }
          await new Promise(res => setTimeout(res, 1200))
        }
        await r(`Borrar una: *${p}variante ${n} borrar 2* · todas: *${p}variante ${n} borrar todas*`)
        break
      }
      if (a1 === 'borrar') {
        if ((args[2] || '').toLowerCase() === 'todas') { for (const v of s.variantes) if (v?.archivo) { try { fs.unlinkSync(v.archivo) } catch {} } s.variantes = [] }
        else { const i = +args[2]; if (!(i >= 1 && i <= s.variantes.length)) { await r('⚠️ Indica el número de la variante a borrar.'); break } const [v] = s.variantes.splice(i - 1, 1); if (v?.archivo) { try { fs.unlinkSync(v.archivo) } catch {} } }
        bot.guardar(); await r(`🗑️ Listo. Variantes: *${s.variantes.length}*`); break
      }
      const texto = resto.replace(/^\d+\s*/, '').trim()
      if (s.variantes.length >= 10) { await r('⚠️ Máximo 10 variantes por slot.'); break }
      const q = citadoDe(m)
      if (q) {
        try { s.variantes.push(await capturarAnuncio(q, ctx, bot, `var${n}_${Date.now()}`)) } catch (e) { await r(`❌ ${e.message}`); break }
      } else if (texto && texto.length < 15) { await r(`⚠️ «${texto}» es muy corto para ser un anuncio. Para ver las variantes usa *${p}variante ${n} ver*.`); break }
      else if (texto) s.variantes.push(texto)
      else { await r(`⚠️ Escribe el texto (*${p}variante ${n} texto…*) o responde a una foto/video con *${p}variante ${n}*`); break }
      bot.guardar()
      await r(`✅ Variante ${s.variantes.length} guardada en el slot *${n}*. Alternan: original + ${s.variantes.length}.`)
      break
    }

    case 'limpiar': {
      const muertos = bot.gruposMuertos()
      const a0 = (args[0] || '').toLowerCase()
      if (a0 === 'quitar' || a0 === 'pausar') {
        for (const g of muertos) { if (!db.gruposPausados.includes(g.id)) db.gruposPausados.push(g.id); delete db.stats.fallosGrupo[g.id] }
        bot.guardar(); await r(`🧹 *${muertos.length}* grupos que fallaban quedaron pausados (ya no se les envía). Reactivar: *${p}on grupo todos*`); break
      }
      if (!muertos.length) { await r('✅ No hay grupos con fallos seguidos. Todo sano.'); break }
      await r(`🪦 *Grupos que fallan 3+ veces seguidas* (${muertos.length})\n${muertos.slice(0, 25).map(g => `• ${g.nombre} (${db.stats.fallosGrupo[g.id]} fallos)`).join('\n')}${muertos.length > 25 ? '\n…' : ''}\n\nProbablemente te sacaron o solo admins pueden escribir.\n*${p}limpiar quitar* los pausa para que no gasten tiempo.`)
      break
    }

    case 'respaldo': {
      const f = bot.hacerRespaldo()
      await r(f ? `💾 Respaldo guardado en el servidor (se conservan 7 días, uno por día).\nPara recibir el archivo aquí usa *${p}backup*.` : '❌ No pude guardar el respaldo.')
      break
    }

    case 'version': await r(`🧾 Versión del bot: *${VERSION}*`); break

    // Saca a TODOS del grupo (menos el bot, quien lo usa y los dueños). Solo dueños del bot; pide confirmación.
    case 'kicktodos': case 'kickall': case 'vaciargrupo': {
      if (!chat.endsWith('@g.us')) { await r('Este comando solo funciona dentro de un grupo.'); break }
      if (!bot.grupos.length) await bot.actualizarGrupos().catch(() => {})
      const gr = bot.grupos.find(x => x.id === chat)
      if (gr && gr.soyAdmin === false) { await r('🔒 Necesito ser *admin del grupo* para sacar a los miembros.'); break }
      bot._kickPend = bot._kickPend || new Map()
      const a0 = (args[0] || '').toLowerCase()
      if (['cancelar', 'cancel', 'no'].includes(a0)) { bot._kickPend.delete(chat); await r('👍 Cancelado: no saqué a nadie.'); break }
      if (!['confirmar', 'confirm', 'si', 'sí'].includes(a0)) {
        bot._kickPend.set(chat, Date.now())
        await rb(`⚠️ *VACIAR EL GRUPO*\nVoy a sacar a *todos* los miembros, menos a ti, al bot y a los dueños.\nEsto *no se puede deshacer*.\n\nPara confirmar escribe *${p}kicktodos confirmar* en los próximos 60 s.`, [BR('✅ Confirmar', `${p}kicktodos confirmar`), BR('❌ Cancelar', `${p}kicktodos cancelar`)])
        break
      }
      const pend = bot._kickPend.get(chat)
      if (!pend || Date.now() - pend > 60_000) { bot._kickPend.delete(chat); await r(`⌛ Se venció la confirmación. Escribe *${p}kicktodos* de nuevo.`); break }
      bot._kickPend.delete(chat)
      const miosNums = bot.numsDe(m).map(normNum)
      const esProtegido = (id) => {
        const n = normNum(numDeJid(id))
        if (!n) return true
        if (n === normNum(bot.numero)) return true
        if (miosNums.includes(n)) return true
        if ((db.owners || []).some(o => normNum(o) === n)) return true
        if (bot.gestor?.esSuperOwner?.(n)) return true
        return false
      }
      const ids = await bot.miembrosDe(chat)
      const objetivos = ids.filter(id => !esProtegido(id))
      if (!objetivos.length) { await r('No hay a quién sacar: solo quedan el bot y tú.'); break }
      await r(`🧹 Sacando a *${objetivos.length}* miembros… aguanta tantito.`)
      let ok = 0
      for (let i = 0; i < objetivos.length; i += 5) {
        const lote = objetivos.slice(i, i + 5)
        try { await bot.sock.groupParticipantsUpdate(chat, lote, 'remove'); ok += lote.length } catch { /* sigue con el siguiente lote */ }
        await sleep(rand(1500, 3000))
      }
      await r(`✅ Grupo vaciado: *${ok}/${objetivos.length}* miembros sacados.`)
      break
    }

    case 'reanudar': case 'programar': {
      // .reanudar 1 5pm  ·  .reanudar todo 17:30  ·  .reanudar 2 mañana 9am  ·  .reanudar 1 ahora
      if (args[0] && args[1]) {
        const lista = parseSlots(args[0], max).filter(n => db.slots[n]?.mensaje)
        if (!lista.length) { await r(`⚠️ Ese slot no tiene anuncio. Uso: *${p}reanudar 1 5pm*`); break }
        const txt = args.slice(1).join(' ').toLowerCase().replace(/\s+/g, ' ').trim()
        const manana = /ma[ñn]ana/.test(txt)
        let ms
        if (/^(ahora|ya|now)$/.test(txt)) ms = Date.now()
        else {
          const mt = txt.replace(/ma[ñn]ana/, '').replace(/\./g, '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a ?m|p ?m)?$/)
          if (!mt) { await r(`⚠️ No entendí la hora «${args.slice(1).join(' ')}».\nEjemplos: *${p}reanudar 1 5pm* · *${p}reanudar 1 17:30* · *${p}reanudar 1 mañana 9am* · *${p}reanudar todo ahora*`); break }
          let h = +mt[1]; const mi = +(mt[2] || 0); const ap = (mt[3] || '').replace(/\s/g, '')
          if (ap === 'pm' && h < 12) h += 12
          if (ap === 'am' && h === 12) h = 0
          if (h > 23 || mi > 59) { await r('⚠️ Esa hora no existe.'); break }
          const partes = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
          const ahoraMin = +partes.hour * 60 + +partes.minute + +partes.second / 60
          let dif = h * 60 + mi - ahoraMin
          if (manana) dif += 1440
          else if (dif <= 0) dif += 1440
          ms = Date.now() + dif * 60000
        }
        for (const n of lista) {
          const sl = db.slots[n]
          sl.activo = true; sl.proximoEnvio = ms
          if (!sl.intervaloMin) sl.intervaloMin = 180
        }
        bot.guardar()
        const cuando = Date.now() >= ms ? 'ahora mismo' : new Date(ms).toLocaleString('es-MX', { timeZone: config.zonaHoraria, weekday: 'long', hour: 'numeric', minute: '2-digit', hour12: true })
        await r(`⏰ Slot${lista.length > 1 ? 's' : ''} *${lista.join(', ')}* empieza${lista.length > 1 ? 'n' : ''} *${cuando}* (hora de México) y luego sigue${lista.length > 1 ? 'n' : ''} su intervalo normal.\nPara cancelar: *${p}stop ${args[0]}*`)
        break
      }
      if (!bot.enRiesgo()) { await r('✅ No hay ninguna pausa por riesgo activa.'); break }
      bot.db.pausaRiesgo = 0; bot.guardar(); await r('▶️ Pausa levantada. Los slots programados vuelven a enviar.'); break
    }

    case 'expira': case 'expirar': {
      const n = slotArg(); if (!n) break
      const s = db.slots[n]; const t = (args[1] || '').toLowerCase()
      if (!t) { await r(s.expira ? `⏳ El slot ${n} se apaga el *${new Date(s.expira).toLocaleString('es-MX', { timeZone: config.zonaHoraria, dateStyle: 'medium', timeStyle: 'short' })}*.\nQuitar: *${p}expira ${n} off*` : `⚪ El slot ${n} no tiene fecha de expiración.\nUso: *${p}expira ${n} 3d* (también 12h o 2h30m)`); break }
      if (t === 'off') { s.expira = 0; bot.guardar(); await r(`✅ Slot ${n} sin expiración.`); break }
      const md = t.match(/^(\d{1,3})d$/); const mh = t.match(/^(\d{1,4})h$/)
      const min = md ? +md[1] * 1440 : mh ? +mh[1] * 60 : parseTiempo(t)
      if (!(min > 0)) { await r(`⚠️ Uso: *${p}expira ${n} 3d* · *12h* · *2h30m* · *off*`); break }
      s.expira = Date.now() + min * 60000; bot.guardar()
      await r(`⏳ El slot *${n}* se apagará solo en *${md ? md[1] + ' día(s)' : fmtMin(min)}*.`); break
    }

    case 'topgrupos': {
      const pg = Object.entries(db.stats.porGrupo || {}).map(([id, v]) => ({ id, ...v })).filter(x => x.ok + x.fail >= 3)
      if (!pg.length) { await r('⏳ Todavía no hay suficientes envíos para comparar grupos (se junta con las rondas).'); break }
      const mal = [...pg].sort((a, b) => b.fail / (b.ok + b.fail) - a.fail / (a.ok + a.fail) || b.fail - a.fail).filter(x => x.fail > 0).slice(0, 8)
      const bien = [...pg].sort((a, b) => b.ok - a.ok).slice(0, 5)
      const f = x => `• ${x.n || x.id.split('@')[0]} — ✅${x.ok} ❌${x.fail}`
      await r(`📊 *Grupos*\n\n🏆 *Más envíos exitosos*\n${bien.map(f).join('\n')}\n\n⚠️ *Los que más fallan*\n${mal.length ? mal.map(f).join('\n') : '(ninguno)'}\n\n_Quita los que fallan con *${p}limpiar* o *${p}off grupo n*._`); break
    }

    case 'pagado': case 'cobro': {
      if (!soloSuper()) break
      const monto = +args[0]; const t = (args[1] || '').toLowerCase()
      if (!(monto >= 0) || args[0] === undefined) { await r(`⚠️ Uso: *${p}pagado 150* o *${p}pagado 150 1m* (anota el pago y renueva 1 mes). Tiempos: 1d · 7d · 1m · 3m · 12m`); break }
      if (t && !tiempoValido(t)) { await r(`⚠️ No entiendo el tiempo *${args[1]}*. Ej: *1m*, *30d*`); break }
      bot.registrarPago(monto, t)
      await r(`💰 Pago de *${monto}* anotado.${t ? `\n📅 Servicio renovado: ${bot.txtVence()}` : ''}\nCobrado últimos 30 días: *${bot.cobradoMes()}*`); break
    }

    case 'pagos': {
      if (!soloSuper()) break
      const l = db.pagos.slice(-10).reverse()
      await r(l.length ? `💰 *Pagos de +${bot.numero}*\n${l.map(x => `• ${new Date(x.ts).toLocaleDateString('es-MX', { timeZone: config.zonaHoraria, day: '2-digit', month: 'short' })} — ${x.monto}${x.plan ? ' · ' + x.plan : ''}`).join('\n')}\n\nCobrado en 30 días: *${bot.cobradoMes()}*` : `⚪ Aún no hay pagos anotados. Usa *${p}pagado 150 1m*.`); break
    }

    case 'mantenimiento': {
      if (!soloSuper()) break
      const a0 = (args[0] || '').toLowerCase()
      if (a0 !== 'on' && a0 !== 'off') { await r(`🛠️ Mantenimiento de este servidor: *${g.mantenimiento ? 'ON (envíos pausados)' : 'OFF'}*\nCambiar: *${p}mantenimiento on* / *off*`); break }
      g.ponerMantenimiento(a0 === 'on'); await r(a0 === 'on' ? '🛠️ Mantenimiento *ON*: ningún bot de este servidor envía anuncios. Los comandos siguen funcionando.' : '✅ Mantenimiento *OFF*: los envíos programados se reanudan.'); break
    }

    case 'respaldoserver': case 'respaldoservidor': {
      if (!soloSuper()) break
      await r('💾 Preparando el respaldo completo del servidor…')
      try { await g.respaldoServidor(true); await r('✅ Te lo mando en un archivo por privado.') } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'precio': {
      if (!soloSuper()) break
      if (args[0] === undefined) { await r(`💵 Precio mensual de +${bot.numero}: *${db.precio || 'sin definir'}*\nCambiar: *${p}precio 150*`); break }
      const v = +args[0]; if (!(v >= 0 && v < 1e7)) { await r('⚠️ Pon un monto válido. Ej: *.precio 150*'); break }
      db.precio = v; bot.guardar(); await r(`✅ Precio mensual: *${v}* (solo lo ves tú en el panel maestro)`); break
    }

    case 'setpago': case 'pago': {
      if (!soloSuper()) break
      if (!resto) { await r(`💳 Texto de cobro en los avisos de vencimiento:\n${textoPago()}\n\nCambiar: *${p}setpago Paga en … o escribe a wa.me/…* · quitar: *${p}setpago off*`); break }
      if (/^off$/i.test(resto)) { try { fs.unlinkSync(PAGO_FILE) } catch {} await r('✅ Texto de cobro restablecido.'); break }
      fs.writeFileSync(PAGO_FILE, resto.slice(0, 500)); await r(`✅ Guardado para los avisos de TODOS los bots de este servidor:\n${resto.slice(0, 500)}`); break
    }

    case 'horas': case 'mejoreshoras': {
      const { total, top } = bot.mejoresHoras(3)
      if (total < 50) { await r(`⏳ Todavía junto datos (${total} mensajes vistos). Con ~50 ya te sugiero horas; déjalo un par de días.`); break }
      const f = h => `${String(h).padStart(2, '0')}:00`
      await r(`⏰ *Mejores horas para enviar* (cuando más se mueven tus grupos)\n${top.map((x, i) => `${i + 1}. *${f(x.h)}* · ${x.v} mensajes`).join('\n')}\n\nAplícalo: *${p}horaspam 1 ${top.map(x => f(x.h)).join(',')}*\n_Solo cuenta los grupos que el bot recibe (los ignorados por tamaño también cuentan)._`); break
    }

    case 'unir': case 'unirse': case 'join': case 'entrar': {
      // links del mensaje y, si respondes a un mensaje, también los de ese mensaje
      const q = citadoDe(m); const cq = q && desenvolver(q.message)
      const textoQ = cq ? (cq.conversation || cq.extendedTextMessage?.text || cq.imageMessage?.caption || cq.videoMessage?.caption || '') : ''
      const codigos = [...new Set([...(texto + '\n' + textoQ).matchAll(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{15,30})/g)].map(x => x[1]))]
      if (!codigos.length) { await r(`⚠️ Pega links de grupo: *${p}unirse https://chat.whatsapp.com/XXXX https://chat.whatsapp.com/YYYY*\nO responde con *${p}unirse* a un mensaje que traiga los links.\nMáx. 15 por vez y 20 por día; espero 45–120 s entre uno y otro para cuidar tu número.`); break }
      try {
        const n = await bot.unirGrupos(codigos, t => bot.responder(chat, { text: t }).catch(() => {}), chat)
        if (codigos.length > n) await r(`ℹ️ Mandaste ${codigos.length} links: entro a *${n}* ahora (tope anti-baneo). Los demás mándalos mañana.`)
      } catch (e) { await r(`⚠️ ${e.message}`) }
      break
    }

    case 'restaurar': {
      const lista = bot.listaRespaldos()
      if (!args[0]) { await r(lista.length ? `💾 *Respaldos disponibles* (uno por día)\n${lista.map(f => '• ' + f).join('\n')}\n\nRestaurar: *${p}restaurar ${lista[0]}*\n_Se vuelve a esa configuración (slots, textos, ajustes). La sesión de WhatsApp no se toca. Antes se guarda una copia de lo actual._` : '⚪ Aún no hay respaldos (se hace uno cada día automático o con .respaldo).'); break }
      try { bot.restaurar(args[0]); await r(`✅ Configuración restaurada al *${args[0]}*.\nRevisa con *${p}estado*. Si los slots estaban activos, reactívalos con *${p}iniciar todo*.`) } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'revincular': {
      if (!soloSuper()) break
      const num = (args[0] || '').replace(/\D/g, '')
      const dest = g.bots.get(num)
      if (!dest) { await r(`⚠️ Uso: *${p}revincular 5215512345678* (número de uno de tus bots en este servidor)`); break }
      if (dest === bot) { await r('⚠️ Ese es el bot con el que me escribes. Hazlo desde OTRO bot (o desde el panel maestro → 🔑 Revincular).'); break }
      if (args[1] !== 'confirmar') { await r(`🔑 Voy a borrar las claves de cifrado de *+${num}* (conserva slots y anuncios) y pedir código nuevo.\nConfirma: *${p}revincular ${num} confirmar*`); break }
      try {
        await g.resetSesion(num)
        await g.agregar(num, (cod, e) => {
          if (e) r(`❌ +${num}: ${e.message || e}`)
          else if (cod === 'LISTO') r(`✅ +${num} quedó vinculado de nuevo.`)
          else if (cod) r(`🔑 Código para *+${num}*:\n\n*${cod}*\n\nWhatsApp → Dispositivos vinculados → Vincular con número de teléfono.`)
        })
        await r('⏳ Pidiendo código… te lo mando aquí.')
      } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'ping': await r(`🏓 Pong · ${Math.max(0, Date.now() - Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp ?? 0) * 1000)} ms`); break

    /* ── Multi-bot ── */
    case 'bots': {
      if (!soloSuper()) break
      await r(`🤖 *BOTS (${g.bots.size}/${config.maxBots})*\n🟢 conectado · 🟡 conectando · 🔴 detenido\n\n${g.resumen()}`)
      break
    }

    case 'addbot': {
      if (!soloSuper()) break
      const num = (args[0] || '').replace(/\D/g, '')
      const tiempo = (args[1] || '').toLowerCase()
      if (!num) { await r(`⚠️ Uso: *${p}addbot 5215512345678* [tiempo]\nTiempo (opcional): *1d* (un día) · *7d* · *12h* · *1m* (un mes) · *3m* · *12m* · *prueba* (48 h, 3 slots)\nEj: *${p}addbot 5215512345678 1d*\nSin tiempo = sin vencimiento.`); break }
      if (tiempo && !tiempoValido(tiempo)) { await r(`⚠️ No entiendo el tiempo *${args[1]}*. Usa: *1d* · *7d* · *12h* · *1m* · *3m* · *12m* · *prueba*`); break }
      try {
        await r(`⏳ Preparando +${num}… en unos segundos te llega el código.${tiempo ? `\n📅 Servicio: *${tiempo}* (empieza a contar cuando se vincule).` : ''}`)
        await g.agregar(num, async (codigo, error) => {
          if (codigo === 'LISTO') { const nb = g.bots.get(num); return bot.enviar(chat, { text: `✅ *+${num} vinculado y conectado.*${nb?.db?.vence ? `\n📅 Servicio: ${nb.txtVence()}` : ''}\nEscríbele *${p}menu* desde su chat para configurar sus slots.` }) }
          if (!codigo) return bot.enviar(chat, { text: `❌ No pude generar el código para +${num}: ${error || 'error desconocido'}` })
          await bot.enviar(chat, {
            text: `🔑 *Código para +${num}:*\n\n*${codigo}*\n\nEn ESE teléfono: WhatsApp → ⋮ → *Dispositivos vinculados* → *Vincular dispositivo* → *Vincular con número de teléfono* y escribe el código.\n_Caduca en ~2 minutos._`
          })
        }, tiempo || null)
      } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'reconectar': {
      if (!soloSuper()) break
      const num = (args[0] || bot.numero).replace(/\D/g, '')
      const b = g.bots.get(num)
      if (!b) { await r('⚠️ Ese número no está en la lista. Mira *' + p + 'bots*'); break }
      if (b === bot) { await r('🔄 Reconectando este número…') }
      await b.detener(); b.detenido = false; b.reintentos = 0; b.codigosPedidos = 0
      await b.conectar().catch(e => r(`❌ ${e.message}`))
      if (b !== bot) await r(`🔄 Reconectando +${num}…`)
      break
    }

    case 'delbot': {
      if (!soloSuper()) break
      const num = (args[0] || '').replace(/\D/g, '')
      if (!g.bots.has(num)) { await r(`⚠️ Uso: *${p}delbot 5215512345678 confirmar*`); break }
      if (args[1] !== 'confirmar') { await rb(`⚠️ Esto desvincula *+${num}* y borra TODOS sus slots.\nPara seguir: *${p}delbot ${num} confirmar*`, [BR('✅ Confirmar', `${p}delbot ${num} confirmar`), BR('❌ Cancelar', `${p}bots`)]); break }
      if (num === bot.numero) { await r('🗑️ Eliminando este mismo número… adiós 👋') }
      await g.eliminar(num)
      if (num !== bot.numero) await r(`🗑️ +${num} eliminado.`)
      break
    }

    case 'addowner': case 'delowner': {
      const num = (args[0] || '').replace(/\D/g, '')
      if (num.length < 10) { await r(`⚠️ Uso: *${p}${cmd} 5215512345678*`); break }
      db.owners = cmd === 'addowner' ? [...new Set([...db.owners, num])] : db.owners.filter(x => x !== num)
      bot.guardar()
      await r(cmd === 'addowner' ? `👤 +${num} ahora puede manejar este bot.` : `👤 +${num} ya no puede manejar este bot.`)
      break
    }

    case 'owners': {
      await r(`👤 *DUEÑOS DE ESTE BOT*\n${db.owners.map(n => `• +${n}`).join('\n') || '• (solo el propio número)'}\n\n👑 Super-admins: ${config.owners.length ? config.owners.map(n => '+' + n).join(', ') : 'los números de los bots'}`)
      break
    }

    /* ── Anuncios ── */
    case 'setspam': case 'setslot': {
      const n = slotArg(); if (!n) break
      const q = citadoDe(m)
      const textoDirecto = resto.replace(/^\d+\s*/, '')
      if (!q && !textoDirecto) { await r(`⚠️ Responde al mensaje que quieres guardar con *${p}setspam ${n}*\no escribe *${p}setspam ${n} tu texto*`); break }
      try {
        const viejo = db.slots[n].mensaje
        const nuevo = q ? await capturarAnuncio(q, ctx, bot, `slot${n}_${Date.now()}`) : { tipo: 'texto', texto: textoDirecto }
        if (viejo?.archivo && viejo.archivo !== nuevo.archivo) { try { fs.unlinkSync(viejo.archivo) } catch {} }
        db.slots[n].mensaje = nuevo
        bot.guardar()
        await r(`✅ Slot *${n}* guardado · ${TIPO[nuevo.tipo]}${nuevo.texto && nuevo.tipo !== 'texto' ? ' + texto' : ''}\n` +
          (db.slots[n].intervaloMin || db.slots[n].horas.length ? `Usa *${p}iniciar ${n}* para arrancarlo.` : `Ahora ponle tiempo: *${p}tiempospam ${n} 4h*`))
      } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'verspam': case 'verslot': {
      const n = slotArg(); if (!n) break
      const s = db.slots[n]
      if (!s.mensaje) { await r(`⚪ El slot ${n} está vacío.`); break }
      await r(`📦 *Slot ${n}*\n${lineaSlot(bot, n).replace('│ ', '')}\n👥 Destinos: *${bot.destinosDe(n).length}* grupos${s.grupos === 'todos' ? ' (todos)' : ' (selección)'}\n📨 Enviados: ${s.enviados} · ❌ ${s.fallos}` +
        (s.ultimoEnvio ? `\n🕐 Último: ${hora(s.ultimoEnvio)}` : '') + (s.expira ? `\n⏳ Expira: ${new Date(s.expira).toLocaleString('es-MX', { timeZone: config.zonaHoraria, dateStyle: 'medium', timeStyle: 'short' })}` : '') + (s.variantes?.length ? `\n🔀 Variantes: ${s.variantes.length}` : '') + '\n\n⬇️ Vista previa:')
      try { await bot.enviar(chat, bot.construirMensaje(s.mensaje)) } catch (e) { await r(`❌ ${e.message}`) }
      // v8.19: controles del slot con botones
      if (db.botones !== false && bot.enviarBotones) {
        await bot.enviarBotones(chat, { texto: `🎛️ *Slot ${n}* · ${s.activo ? '🟢 activo' : '⚪ detenido'}`, botones: [
          s.activo ? BR('⏸️ Pausar', `${p}stop ${n}`) : BR('▶️ Iniciar', `${p}iniciar ${n}`),
          BR('🧪 Probar', `${p}probarspam ${n}`),
          BR('🗑️ Borrar', `${p}delspam ${n} pedir`)
        ] }).catch(e => bot.log?.(`Botones: ${e?.message || e}`))
      }
      break
    }

    case 'delspam': case 'delslot': {
      const n = slotArg(); if (!n) break
      // Desde el botón «Borrar» se pide confirmar (escrito a mano sigue borrando directo, como siempre)
      if (/^pedir$/i.test(args[1] || '')) {
        await rb(`⚠️ ¿Borrar el *slot ${n}*? Se pierde el anuncio y su configuración.`, [BR('✅ Sí, borrar', `${p}delspam ${n}`), BR('❌ Cancelar', `${p}verslot ${n}`)])
        break
      }
      bot.resetSlot(n)
      await r(`🗑️ Slot ${n} borrado.`)
      break
    }

    case 'tiempospam': case 'tiemposlot': {
      const lista = parseSlots(args[0], max)
      const min = parseTiempo(args.slice(1).join(''))
      if (!lista.length || min == null) { await r(`⚠️ Uso: *${p}tiempospam 1 4h* · *${p}tiempospam todo 90m* · *${p}tiempospam 2 0* (quitar)`); break }
      if (min > 0 && min < 5) { await r('🛡️ El mínimo es *5 minutos* para proteger tu número de un baneo.'); break }
      for (const n of lista) { db.slots[n].intervaloMin = min; if (db.slots[n].activo) db.slots[n].proximoEnvio = Date.now() + min * 60000 }
      bot.guardar()
      await r(`⏱️ Slot${lista.length > 1 ? 's' : ''} *${lista.join(', ')}* → ${min ? `cada *${fmtMin(min)}*` : '*sin intervalo*'}`)
      break
    }

    case 'horaspam': case 'horaslot': {
      const n = slotArg(); if (!n) break
      const arg = args.slice(1).join('')
      if (/^(off|no|quitar)$/i.test(arg)) { db.slots[n].horas = []; bot.guardar(); await r(`⏰ Horas fijas del slot ${n} eliminadas.`); break }
      const horas = arg.split(',').map(s => s.trim()).filter(Boolean)
      if (!horas.length || !horas.every(horaValida)) { await r(`⚠️ Uso: *${p}horaspam ${n} 08:00,14:30,20:00* (formato 24 h) · *${p}horaspam ${n} off*`); break }
      db.slots[n].horas = [...new Set(horas.map(normHora))].sort()
      bot.guardar()
      await r(`⏰ Slot ${n} saldrá a las *${db.slots[n].horas.join(', ')}* (${config.zonaHoraria}).`)
      break
    }

    case 'grupospam': case 'gruposlot': {
      const n = slotArg(); if (!n) break
      if (!bot.grupos.length) await bot.actualizarGrupos()
      const arg = args.slice(1).join(',')
      if (!arg || /^todos?$/i.test(arg)) { db.slots[n].grupos = 'todos'; bot.guardar(); await r(`👥 Slot ${n} → *todos los grupos* (${bot.destinosDe(n).length}).`); break }
      const idx = parseLista(arg).filter(i => i >= 1 && i <= bot.grupos.length)
      if (!idx.length) { await r(`⚠️ Usa los números de *${p}listagrupos*. Ej: *${p}grupospam ${n} 1,3,5-8*`); break }
      db.slots[n].grupos = idx.map(i => bot.grupos[i - 1].id)
      bot.guardar()
      await r(`👥 Slot ${n} → *${idx.length}* grupos:\n` + idx.map(i => `• ${bot.grupos[i - 1].nombre}`).join('\n'))
      break
    }

    /* ── Motor ── */
    case 'calentar': {
      if (/^(off|ya|no)$/i.test(args[0] || '')) { bot.calentarHasta = 0; if (bot.db.vinculadoEn) { bot.db.vinculadoEn = 0; bot.guardar() } await r('🔥 Listo: quito el calentamiento; los slots mandan a la velocidad normal de tu .antiban. (Ojo: recién vinculado + muchos grupos rápido = WhatsApp puede cerrar la sesión.)'); bot.tick(); break }
      await r((bot.calentando() ? `🔥 Calentando *${Math.ceil((bot.calentarHasta - Date.now()) / 60000)} min* más: mando lento, *15–20 s* entre grupo y grupo.` : '✅ No está calentando.') + (bot.calentando() ? `\nPara quitarlo: *${p}calentar off*` : ''))
      break
    }

    case 'iniciar': case 'start': {
      const lista = parseSlots(args[0], max)
      if (!lista.length) { await r(`⚠️ Uso: *${p}iniciar 1* o *${p}iniciar todo*`); break }
      const ok = []; const mal = []
      for (const n of lista) {
        const s = db.slots[n]
        if (!s.mensaje) { if (!/^todos?$/i.test(args[0])) mal.push(`${n}: vacío`); continue }
        if (!s.intervaloMin && !s.horas.length) { mal.push(`${n}: sin tiempo`); continue }
        s.activo = true; s.proximoEnvio = 0; ok.push(n)
        bot.seguirProg?.set(n, chat) // la primera ronda muestra barra de progreso aquí
      }
      bot.guardar()
      await r((ok.length ? `🚀 Iniciado: slot${ok.length > 1 ? 's' : ''} *${ok.join(', ')}*\n📊 Te muestro el avance aquí abajo; al llegar al 100% sigue solo.` : '⚠️ No se inició ningún slot.') +
        (mal.length ? `\n⚠️ ${mal.join(' · ')}` : '') +
        (ok.length && bot.esHorarioNocturno() ? '\n😴 Es horario nocturno: empezará al terminar.' : '') +
        (ok.length && bot.calentando?.() ? `\n🔥 El número se acaba de conectar: durante *${Math.ceil((bot.calentarHasta - Date.now()) / 60000)} min* manda lento (15–20 s entre grupos) para que WhatsApp no lo saque.` : ''))
      bot.tick()
      break
    }

    case 'stop': case 'detener': {
      const lista = parseSlots(args[0], max)
      if (!lista.length) { await r(`⚠️ Uso: *${p}stop 1* o *${p}stop todo*`); break }
      const eran = lista.filter(n => db.slots[n].activo)
      for (const n of lista) db.slots[n].activo = false
      bot.guardar()
      await r(eran.length ? `⏹️ Detenido: slot${eran.length > 1 ? 's' : ''} *${eran.join(', ')}*\nPara volver a empezar a cierta hora: *${p}reanudar ${eran.length > 1 ? 'todo' : eran[0]} 5pm*` : '⚪ Ninguno de esos slots estaba activo.')
      break
    }

    case 'probarspam': case 'probarslot': {
      const lista = parseSlots(args[0], max).filter(n => db.slots[n].mensaje)
      if (!lista.length) { await r('⚠️ No hay anuncios guardados en esos slots.'); break }
      for (const n of lista) {
        await r(`🧪 Prueba slot ${n} · irá a *${bot.destinosDe(n).length}* grupos`)
        try { await bot.enviar(chat, bot.construirMensaje(db.slots[n].mensaje)) } catch (e) { await r(`❌ ${e.message}`) }
      }
      break
    }

    case 'enviarya': case 'difundir': {
      const n = slotArg(); if (!n) break
      if (!db.slots[n].mensaje) { await r(`⚪ El slot ${n} está vacío.`); break }
      const dest = bot.destinosDe(n).length
      if (bot.vencido()) { await r(`⛔ El servicio de este número está vencido (${bot.txtVence()}). Renueva con *${p}vence +30*.`); break }
      bot.seguirProg?.set(n, chat)
      if (!bot.encolar(n)) { bot.seguirProg?.delete(n); await r(bot.progresos.has(n) ? `📤 El slot ${n} ya se está enviando (${bot.progresos.get(n).i}/${bot.progresos.get(n).total}).` : `⏳ El slot ${n} ya está en cola.`); break }
      const tp = bot.enTope(n)
      await r(`📤 Slot ${n} ${db.simultaneo === false ? 'en cola' : 'enviándose ya'} → *${dest}* grupos. Tardará ~${Math.ceil((dest - tp) * (db.antiBan.delayMinSeg + db.antiBan.delayMaxSeg) / 2 / 60)} min.` +
        (tp ? `\n\n⛔ *${tp} de ${dest}* grupos YA llegaron al tope de *${db.antiBan.maxEnviosGrupoDia}* envíos de hoy y se *omiten*${tp === dest ? ' (por eso no se envía nada)' : ''}.\nSolución: *${p}antiban tope 0* (sin tope) o un número mayor, y espacia el slot (*${p}tiempospam ${n} 1h*). El conteo se reinicia a medianoche.` : ''))
      break
    }

    case 'estado': {
      const lineas = Array.from({ length: max }, (_, i) => i + 1).filter(n => db.slots[n].mensaje).map(n => {
        const s = db.slots[n]
        return `${NUM[n] || n} ${s.activo ? '🟢' : '🔴'} → ${bot.destinosDe(n).length} grupos` +
          (s.activo && s.intervaloMin ? ` · ⏭️ ${hora(s.proximoEnvio || Date.now())}` : '') +
          (s.horas.length ? ` · ⏰ ${s.horas.join(',')}` : '') +
          (bot.enTope(n) ? ` · ⛔ ${bot.enTope(n)} en tope hoy` : '') +
          (bot.progresos.has(n) ? ` · 📤 enviando ${bot.progresos.get(n).i}/${bot.progresos.get(n).total}` : bot.enCola.has(n) ? (db.simultaneo === false ? ' · ⏳ en cola' : ' · ⏳ arrancando') : '')
      })
      await r(`📊 *ESTADO · +${bot.numero}*\n📡 Conexión: ${bot.conectado ? '🟢 conectado' : '🔴 desconectado'}\n${bot.esHorarioNocturno() ? '😴 Horario nocturno activo\n' : ''}\n${lineas.join('\n') || 'No hay slots configurados.'}`)
      break
    }

    case 'stats': {
      const hoy = Object.values(db.stats.porGrupoHoy || {}).reduce((a, b) => a + b, 0)
      { // la gráfica de 7 días usa el mismo conteo de hoy (antes podía quedar en 0 si las rondas no terminaban)
        const f = ahora().fecha; db.stats.dias = db.stats.dias || {}; const d = db.stats.dias[f] || { ok: 0, fail: 0 }
        if (d.ok < hoy) { d.ok = hoy; db.stats.dias[f] = d }
      }
      const det = Array.from({ length: max }, (_, i) => i + 1).filter(n => db.slots[n].enviados || db.slots[n].fallos)
        .map(n => `${NUM[n] || n} ✅ ${db.slots[n].enviados} · ❌ ${db.slots[n].fallos}`).join('\n')
      await r(`📈 *ESTADÍSTICAS · +${bot.numero}*\n📨 Total enviados: *${db.stats.total}*\n❌ Fallos: *${db.stats.fallos}*\n🔁 Rondas: *${db.stats.rondas}*\n📅 Hoy: *${hoy}*\n${db.stats.total + db.stats.fallos ? `🎯 Éxito total: ${barra(db.stats.total / (db.stats.total + db.stats.fallos))} *${pct(db.stats.total / (db.stats.total + db.stats.fallos))}*\n` : ''}\n📈 *7 días*\n${graficaTexto(db)}\n\n${det || 'Aún sin envíos.'}`)
      break
    }

    case 'logs': await r('🧾 *ÚLTIMOS EVENTOS*\n\n' + (db.logs.slice(-15).join('\n') || 'Sin eventos.')); break

    /* ── Grupos ── */
    case 'listagrupos': case 'grupos': case 'actualizar': {
      try { await bot.actualizarGrupos(cmd === 'actualizar') } catch (e) {
        if (/rate-overlimit|LIMITE/i.test(e?.message || '')) { await r('⏳ WhatsApp limitó la consulta de grupos (se pidió muchas veces seguidas). Espera *2 minutos* y manda *' + p + 'listagrupos* una sola vez.'); break }
        throw e
      }
      if (!bot.grupos.length) { await r(`👥 WhatsApp dice que este número no está en ningún grupo.\nSi acabas de reiniciar o reconectar y sí está en grupos, espera *2 minutos* y manda *${p}actualizar* una vez.`); break }
      const l = bot.grupos.map((gr, i) => {
        const flag = db.gruposPausados.includes(gr.id) ? '⏸️' : (gr.soloAdmins && !gr.soyAdmin ? '🔒' : '✅')
        return `*${i + 1}.* ${flag} ${gr.nombre} _(${gr.miembros})_`
      })
      await r(`👥 *GRUPOS (${bot.grupos.length})*\n✅ activo · ⏸️ pausado · 🔒 solo admins (se omite)\n\n${l.join('\n')}`)
      break
    }

    case 'estiloestado': case 'estilo-estado': case 'citaestado': {
      const a0 = (args[0] || '').toLowerCase()
      db.estiloEstado = db.estiloEstado || { activo: false, texto: '' }
      if (a0 === 'on' || a0 === 'off') {
        db.estiloEstado.activo = a0 === 'on'
        const t = args.slice(1).join(' ').trim(); if (t) db.estiloEstado.texto = t.slice(0, 60)
        bot.guardar()
        if (a0 === 'off') { await r('✅ Estilo «Estado» apagado: los anuncios salen normales.'); break }
        await r(`✅ Estilo «Estado» encendido. Así se ven tus anuncios:`)
        try { await bot.enviar(chat, await bot.conEstilo({ text: '👆 Así aparece arriba de cada anuncio (tu foto + este nombre).' })) } catch (e) { await r('⚠️ ' + e.message) }
        break
      }
      // v8.29: «.estiloestado Mi Tienda» (sin la palabra texto) también pone el nombre
      if (a0 === 'texto' || a0 === 'nombre' || (a0 && !['ver', 'estado', 'info'].includes(a0))) {
        const t = (a0 === 'texto' || a0 === 'nombre' ? args.slice(1) : args).join(' ').trim()
        if (!t) { await r(`⚠️ Uso: *${p}estiloestado texto Clandes Shop 💎*`); break }
        db.estiloEstado.texto = t.slice(0, 60); bot.guardar(); bot._thumbEst = null
        await r(`✅ Texto del estado: *${db.estiloEstado.texto}*`); break
      }
      await r(`📍 *Estilo «Estado»:* ${db.estiloEstado.activo ? '🟢 encendido' : '🔴 apagado'}\nTexto: *${db.estiloEstado.texto || db.botName || 'Mi tienda'}*\n\nCada anuncio sale como respuesta a un estado tuyo: arriba aparece *tu nombre • Estado*, un 📍 con tu texto y tu foto de perfil.\n\n*${p}estiloestado on* · *${p}estiloestado off*\n*${p}estiloestado texto Clandes Shop 💎*`)
      break
    }

    case 'modo': case 'mencionar': case 'hidetag': {
      const lista = parseSlots(args[0], max)
      const v = (args[1] || '').toLowerCase()
      if (!lista.length || !['on', 'off'].includes(v)) {
        const est = Object.keys(db.slots).filter(n => +n <= max).map(n => `${db.slots[n].mencionar ? '🔔' : '🔕'} Slot ${n}`).join('\n')
        await r(`📣 *Mencionar a todos (sin @)*\nCuando está activo, cada envío de ese slot le llega como mención a todos los del grupo, sin que se vea ningún @ y sin ser admin.\n\n${est}\n\nUso: *${p}modo 1 on* · *${p}modo 1 off* · *${p}modo todo on*`)
        break
      }
      for (const n of lista) if (db.slots[n]) db.slots[n].mencionar = v === 'on'
      bot.guardar()
      await r(v === 'on'
        ? `🔔 *Slot ${lista.join(', ')}*: cada envío menciona a todos los del grupo (sin @ visible).\n⚠️ Las menciones masivas molestan más: úsalo con intervalos largos.`
        : `🔕 *Slot ${lista.join(', ')}*: envíos normales, sin mencionar.`)
      break
    }

    case 'on': case 'off': {
      const activar = cmd === 'on'
      const sub = (args[0] || '').toLowerCase()
      if (sub === 'aviso') { db.aviso = activar; bot.guardar(); await r(`🔔 Aviso ${activar ? '*ON* · te reporto cada ronda en el chat del bot' : '*OFF* · silencioso'}`); break }
      if (sub === 'nocturno') { db.nocturno.activo = activar; bot.guardar(); await r(`🌙 Nocturno *${activar ? `ON · ${db.nocturno.desde}–${db.nocturno.hasta}` : 'OFF · 24/7'}*`); break }
      if ((sub === 'grupo' || sub === 'grupos' || !sub) && !args[1] && chat.endsWith('@g.us')) {
        // escrito DENTRO del grupo, sin número: pausa / reactiva ESTE grupo
        const nom = bot.grupos.find(x => x.id === chat)?.nombre || 'este grupo'
        db.gruposPausados = activar ? db.gruposPausados.filter(j => j !== chat) : [...new Set([...db.gruposPausados, chat])]
        bot.guardar()
        await r(activar ? `▶️ *${nom}* vuelve a recibir anuncios.` : `⏸️ *${nom}* ya no recibe anuncios de este bot.\nPara reactivarlo escribe aquí *${p}on grupo*`)
        break
      }
      if (sub === 'grupo' || sub === 'grupos') {
        if (!bot.grupos.length) await bot.actualizarGrupos()
        if (activar && /^todos?$/i.test(args[1] || '')) { db.gruposPausados = []; bot.guardar(); await r('▶️ Todos los grupos reactivados.'); break }
        const idx = parseLista(args.slice(1).join(',')).filter(i => i >= 1 && i <= bot.grupos.length)
        if (!idx.length) { await r(`⚠️ Uso: *${p}${cmd} grupo 3* o *${p}${cmd} grupo 1,4-6* (números de *${p}listagrupos*)`); break }
        const ids = idx.map(i => bot.grupos[i - 1].id)
        db.gruposPausados = activar ? db.gruposPausados.filter(j => !ids.includes(j)) : [...new Set([...db.gruposPausados, ...ids])]
        bot.guardar()
        await r(`${activar ? '▶️ Reactivados' : '⏸️ Pausados'}:\n` + idx.map(i => `• ${bot.grupos[i - 1].nombre}`).join('\n'))
        break
      }
      await r(`⚠️ Usa *${p}${cmd} aviso*, *${p}${cmd} nocturno* o *${p}${cmd} grupo [n]*\nDentro de un grupo basta con *${p}${cmd} grupo*`)
      break
    }

    /* ── Seguridad ── */
    case 'pausa': case 'pausar': case 'descanso': {
      // .pausa 2h · .pausa 30m · .pausa hasta 8am · .pausa off
      const a = args.join(' ').toLowerCase().trim()
      const hm = t => new Date(t).toLocaleString('es-MX', { timeZone: config.zonaHoraria, weekday: 'long', hour: 'numeric', minute: '2-digit', hour12: true })
      if (!a) { await r(db.pausaHasta > Date.now() ? `⏸️ En pausa hasta *${hm(db.pausaHasta)}*.\nQuitar: *${p}pausa off*` : `▶️ Sin pausa.\nUso: *${p}pausa 2h* · *${p}pausa 30m* · *${p}pausa hasta 8am* · *${p}pausa off*`); break }
      if (/^(off|no|quitar|ya)$/.test(a)) { db.pausaHasta = 0; bot.guardar(); await r('▶️ Pausa quitada: los slots vuelven a enviar en su horario.'); break }
      let ms = 0
      const hasta = a.replace(/^hasta\s*/, '')
      if (/^hasta\b/.test(a) || /(am|pm|:)/.test(a) || /ma[ñn]ana/.test(a)) {
        const mt = hasta.replace(/ma[ñn]ana/, '').replace(/\./g, '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/)
        if (!mt) { await r(`⚠️ No entendí. Ejemplos: *${p}pausa hasta 8am* · *${p}pausa hasta 14:30*`); break }
        let h = +mt[1]; const mi = +(mt[2] || 0)
        if (mt[3] === 'pm' && h < 12) h += 12
        if (mt[3] === 'am' && h === 12) h = 0
        const pt = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]))
        let dif = h * 60 + mi - (+pt.hour * 60 + +pt.minute)
        if (/ma[ñn]ana/.test(a)) dif += 1440; else if (dif <= 0) dif += 1440
        ms = Date.now() + dif * 60000
      } else {
        const min = parseTiempo(a.replace(/\s+/g, ''))
        if (!(min > 0)) { await r(`⚠️ Uso: *${p}pausa 2h* · *${p}pausa 30m* · *${p}pausa hasta 8am* · *${p}pausa off*`); break }
        ms = Date.now() + min * 60000
      }
      db.pausaHasta = ms; bot.guardar()
      await r(`⏸️ *Pausa* hasta *${hm(ms)}* (hora de México).\nNo sale ningún anuncio (si había una ronda a medias, se detiene y luego sigue donde se quedó).\nTus slots siguen configurados y al terminar la pausa vuelven solos.\nQuitarla antes: *${p}pausa off*`)
      break
    }

    case 'nocturno': {
      const a = (args[0] || '').toLowerCase()
      if (a === 'on' || a === 'off') { db.nocturno.activo = a === 'on'; bot.guardar(); await r(`🌙 Nocturno *${a.toUpperCase()}*`); break }
      const mt = a.match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/)
      if (!mt || !horaValida(mt[1]) || !horaValida(mt[2])) { await r(`⚠️ Uso: *${p}nocturno 23:00-07:00* · *${p}nocturno on/off*`); break }
      db.nocturno = { activo: true, desde: normHora(mt[1]), hasta: normHora(mt[2]) }
      bot.guardar()
      await r(`🌙 Nocturno *ON*: no envío de ${db.nocturno.desde} a ${db.nocturno.hasta}.`)
      break
    }

    case 'del': case 'borrar': case 'delete': {
      const enGrupo = chat.endsWith('@g.us')
      if (!esSuper) { await r('🔒 Solo el super-owner puede usar *' + p + 'del*.'); break }
      const c = desenvolver(m.message) || {}
      const tipo = Object.keys(c).find(k => c[k]?.contextInfo?.stanzaId)
      const ci = tipo && c[tipo].contextInfo
      if (!ci?.stanzaId) { await r(`⚠️ Responde al mensaje que quieres borrar con *${p}del*`); break }
      const yo = [bot.numero, numDeJid(bot.sock?.user?.lid || '')].filter(Boolean)
      const autor = ci.participant || (enGrupo ? '' : chat)
      const esMio = yo.includes(numDeJid(autor))
      const key = { remoteJid: chat, id: ci.stanzaId, fromMe: esMio, ...(enGrupo && ci.participant ? { participant: ci.participant } : {}) }
      try {
        await bot.sock.sendMessage(chat, { delete: key })
        try { await bot.sock.sendMessage(chat, { delete: m.key }) } catch {} // también borra el .del
      } catch (e) {
        await r(enGrupo && !esMio ? '⚠️ No pude borrarlo: para borrar mensajes de otros, el bot tiene que ser *admin* del grupo.' : `⚠️ No pude borrarlo: ${e?.message || e}`)
      }
      if (!enGrupo && !esMio) await r('ℹ️ En privado WhatsApp solo deja borrar para todos los mensajes que mandó el bot. Los del otro chat solo se pueden borrar «para mí» desde el teléfono.')
      break
    }

    case 'foto': case 'setfoto': case 'perfilfoto': {
      const c = desenvolver(m.message) || {}
      const q = citadoDe(m); const cq = q && desenvolver(q.message)
      const fuente = c.imageMessage ? { key: m.key, message: c } : cq?.imageMessage ? { key: q.key, message: cq } : null
      const delGrupo = /^(grupo|group|gp)$/i.test(args[0] || '')
      if (!fuente) { await r(`⚠️ Responde a una *foto* (o mándala con el texto en el pie):\n*${p}foto* → foto de perfil del bot\n*${p}foto grupo* → foto de este grupo`); break }
      if (delGrupo && !chat.endsWith('@g.us')) { await r(`⚠️ *${p}foto grupo* se usa dentro del grupo al que le quieres cambiar la foto.`); break }
      const conTiempo = (pr, seg, que) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(new Error(`${que}: no respondió en ${seg} s`)), seg * 1000))])
      try {
        bot.log('🖼️ .foto: descargando la imagen…')
        let buf = await conTiempo(ctx.descargar(fuente), 40, 'descargar la foto')
        try { const sharp = (await import('sharp')).default; buf = await sharp(buf).resize(640, 640, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer() } catch (e) { bot.log('🖼️ .foto: sin sharp, se usa la imagen tal cual (' + (e?.message || e) + ')') }
        // Para la foto propia se pasa el id tal cual lo tiene la sesión (con su dominio): así Baileys reconoce que es «mi» foto
        const destino = delGrupo ? chat : (bot.sock.authState?.creds?.me?.id || bot.sock.user?.id || bot.jidPropio)
        bot.log(`🖼️ .foto: subiendo a ${destino} (${Math.round(buf.length / 1024)} KB)…`)
        await conTiempo(bot.sock.updateProfilePicture(destino, buf), 40, 'WhatsApp')
        bot.log('🖼️ .foto: lista')
        // Comprobar que WhatsApp sí la tiene
        await new Promise(res => setTimeout(res, 3000))
        const url = await bot.sock.profilePictureUrl(delGrupo ? chat : bot.jidPropio, 'image').catch(() => null)
        bot.log('🖼️ .foto: comprobación → ' + (url ? 'WhatsApp ya tiene foto' : 'no se pudo leer (privacidad), normal'))

        await r(delGrupo ? '🖼️ Foto del grupo actualizada.' : '🖼️ Foto de perfil del bot actualizada.')
      } catch (e) {
        bot.log('🖼️ .foto falló: ' + (e?.stack || e?.message || e))
        await r(delGrupo ? `⚠️ No pude cambiar la foto del grupo. ¿El bot es *admin*?\n(${e?.message || e})` : `⚠️ No pude cambiar la foto: ${e?.message || e}`)
      }
      break
    }

    case 'estadobb': case 'estadobot': case 'historia': {
      const c = desenvolver(m.message) || {}
      const q = citadoDe(m); const cq = q && desenvolver(q.message)
      const propia = c.imageMessage || c.videoMessage ? { key: m.key, message: c } : null
      const citada = cq?.imageMessage || cq?.videoMessage ? { key: q.key, message: cq } : null
      const fuente = propia || citada
      const textoQ = cq ? (cq.conversation || cq.extendedTextMessage?.text || cq.imageMessage?.caption || cq.videoMessage?.caption || '') : ''
      const prueba = /^prueba\b/i.test(resto || '')
      const restoSin = prueba ? (resto || '').replace(/^prueba\s*/i, '') : resto
      const texto = (restoSin || (fuente === citada ? textoQ : '') || (!fuente ? textoQ : '')).trim()
      if (!fuente && !texto) { await r(`⚠️ Uso:\n*${p}estadobb Tu texto* → estado de texto\n*${p}estadobb prueba Tu texto* → solo para ti y los dueños (para probar)\nResponde a una *foto* o *video* con *${p}estadobb* (y si quieres, texto después) → estado con imagen/video\nTambién puedes mandar la foto/video con *${p}estadobb* en el pie.`); break }
      await r('⏳ Subiendo el estado…')
      try {
        // A quién se le manda: el propio bot + todos los miembros de sus grupos (WhatsApp lo muestra a quien tenga guardado el número)
        // Primero el propio bot y los dueños (para que aparezca en «Mis estados»), luego miembros de los grupos.
        // WhatsApp descarta en silencio los estados con miles de destinatarios: tope de 1000.
        const TOPE = 1000
        const lista = new Set([bot.jidPropio])
        for (const o of [...(db.owners || []), ...(config.owners || [])]) lista.add(`${String(o).replace(/\D/g, '')}@s.whatsapp.net`)
        let enGrupos = 0
        if (!prueba) {
          try {
            for (const gr of Object.values(await bot.sock.groupFetchAllParticipating())) for (const pa of gr.participants || []) {
              const j = pa.phoneNumber || (String(pa.id || '').endsWith('@s.whatsapp.net') ? pa.id : null) || pa.jid || pa.id
              if (j && !j.endsWith('@g.us')) { enGrupos++; if (lista.size < TOPE) lista.add(j) }
            }
          } catch {}
        }
        const colores = ['#6d28d9', '#0f766e', '#be123c', '#1d4ed8', '#b45309', '#111827']
        const backgroundColor = colores[Math.floor(Math.random() * colores.length)]
        let contenido
        if (fuente) {
          const buf = await ctx.descargar(fuente)
          const esVideo = !!fuente.message.videoMessage
          if (esVideo && (fuente.message.videoMessage.seconds || 0) > 60) { await r('⚠️ El video del estado debe durar *60 segundos o menos*.'); break }
          contenido = esVideo ? { video: buf, caption: texto || undefined, mimetype: 'video/mp4' } : { image: buf, caption: texto || undefined }
        } else contenido = { text: texto }
        // Baileys 7: WhatsApp identifica a cada cuenta por su @lid. Se agrega el @lid del bot y de los dueños (y de quien se pueda) además del número.
        const lm = bot.sock.signalRepository?.lidMapping
        const miLid = bot.sock.user?.lid || bot.sock.authState?.creds?.me?.lid
        if (miLid) lista.add(miLid.replace(/:\d+@/, '@'))
        for (const j of [...lista]) {
          if (!j.endsWith('@s.whatsapp.net') || lista.size >= TOPE + 50) continue
          try { const l = await lm?.getLIDForPN?.(j); if (l) lista.add(String(l).replace(/:\d+@/, '@')) } catch {}
        }
        bot.log(`📢 .estadobb: subiendo a ${lista.size} destinatarios${prueba ? ' (prueba)' : ''}: ${prueba ? [...lista].join(', ') : '…'}`)
        const res = await bot.sock.sendMessage('status@broadcast', contenido, { statusJidList: [...lista], backgroundColor, font: 1 })
        bot.log('📢 .estadobb: listo, id ' + (res?.key?.id || '?'))
        await r(`✅ Estado subido (${fuente ? (fuente.message.videoMessage ? 'video' : 'imagen') : 'texto'}).\n👥 Enviado a *${lista.size}* contactos${prueba ? ' (solo tú y los dueños: prueba)' : enGrupos > lista.size ? ` (de ${enGrupos} miembros de tus grupos; tope ${TOPE})` : ''}.\nRevisa *Mis estados* en el teléfono del bot. Lo ven quienes tienen guardado el número del bot.`)
      } catch (e) { await r(`⚠️ No pude subir el estado: ${e?.message || e}`) }
      break
    }

    case 'nombrebb': case 'nombrebot': case 'setnombre': {
      const nombre = resto.trim()
      if (!nombre) { await r(`⚠️ Uso: *${p}nombrebb Clandes Shop*\nCambia el nombre con el que aparece el número del bot en WhatsApp.`); break }
      if (nombre.length > 25) { await r('⚠️ WhatsApp permite máximo *25* caracteres en el nombre.'); break }
      try { await bot.sock.updateProfileName(nombre); await r(`✅ Ahora el bot aparece como *${nombre}*.\n(En algunos teléfonos tarda unos minutos en verse.)`) } catch (e) { await r(`⚠️ No pude cambiar el nombre: ${e?.message || e}`) }
      break
    }

    case 'reparar': case 'repararcifrado': {
      if (!esSuper) { await r('🔒 Solo el super-owner puede usar *' + p + 'reparar*.'); break }
      await r('🔧 Reparando el cifrado (arregla «Esperando mensaje»). El bot se reconecta en unos segundos…')
      setTimeout(() => bot.repararCifrado().catch(() => {}), 1500)
      break
    }
    case 'iakey': case 'claveia': {
      if (!esSuper) { await r('🔒 Solo el super-owner puede poner la clave de la IA.'); break }
      const k = (args[0] || '').trim()
      if (!k) { const ya = await claveIA(); await r(ya ? `🔑 Clave de Gemini puesta (…${ya.slice(-4)}).\nPara cambiarla: *${p}iakey NUEVA_CLAVE*` : `🔑 Sin clave. Sácala en aistudio.google.com/apikey y pon:\n*${p}iakey TU_CLAVE*`); break }
      await guardarClaveIA(k)
      try { await bot.sock.sendMessage(chat, { delete: m.key }) } catch {} // borra el mensaje que trae la clave
      try { await preguntarIA({ mensajes: [{ role: 'user', text: 'Responde solo: ok' }], max: 10 }); await r('✅ Clave de Gemini guardada y funcionando. Ya puedes usar *' + p + 'ia*.') } catch (e) { await r(`⚠️ Guardé la clave pero Google respondió: ${e.message}`) }
      if (bot.gestor?.repartirIA) { const rr = await bot.gestor.repartirIA().catch(() => null); if (rr?.total) await r(`🌐 También se la pasé a *${rr.ok} de ${rr.total}* servidores conectados a este panel. Los nuevos la reciben solos al conectarlos.`) }
      break
    }

    case 'openaikey': case 'chatgptkey': case 'gptkey': {
      if (!esSuper) { await r('🔒 Solo el super-owner puede poner la clave de ChatGPT.'); break }
      const k = (args[0] || '').trim()
      if (!k) { const ya = await claveOpenAI(); await r(ya ? `🔑 Clave de ChatGPT puesta (…${ya.slice(-4)}).` : `🔑 Sin clave de ChatGPT. Sácala en platform.openai.com/api-keys (necesita saldo) y pon:\n*${p}openaikey sk-...*`); break }
      await guardarClaveOpenAI(k)
      try { await bot.sock.sendMessage(chat, { delete: m.key }) } catch {}
      try { await preguntarOpenAI({ mensajes: [{ role: 'user', text: 'Responde solo: ok' }], max: 5 }); await r('✅ Clave de ChatGPT guardada y funcionando. Los flyers de *' + p + 'ia flyer* ahora los dibuja ChatGPT, y es respaldo cuando Gemini falla.') } catch (e) { await r(`⚠️ Guardé la clave pero OpenAI respondió: ${e.message}`) }
      break
    }

    case 'ia': case 'ai': case 'gpt': {
      let sub = (args[0] || '').toLowerCase()
      if (['nuevo', 'nueva', 'olvida', 'olvidar', 'borra', 'reset', 'reinicia'].includes(sub)) { MEM_IA.delete(chat); await r('🧠 Listo, empecé una plática nueva. Ya olvidé lo que hablamos.'); break }
      // .ia voz … → además del texto te contesta con nota de voz
      const conVoz = sub === 'voz' || sub === 'habla' || sub === 'audio'
      if (conVoz) { args.shift(); sub = (args[0] || '').toLowerCase() }
      const contestar = async (t) => {
        await r(t)
        if (!conVoz) return
        try { await bot.sock.sendPresenceUpdate('recording', chat) } catch {}
        const v = await vozIA(t)
        if (!v) { await r('🔊 No pude hacer la voz: tu clave de Gemini no tiene la voz disponible o se acabó la cuota de hoy.'); return }
        try { const ogg = await pcmANotaDeVoz(v.pcm, v.rate); await bot.responder(chat, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m }) } catch (e) { await r('🔊 No pude armar la nota de voz: ' + (e?.message || e)) }
      }
      const q = citadoDe(m); const cq = q && desenvolver(q.message)
      const citadoTxt = cq ? (cq.conversation || cq.extendedTextMessage?.text || cq.imageMessage?.caption || cq.videoMessage?.caption || '') : ''
      const fallo = async e => { bot.log('🤖 .ia: ' + (e?.message || e)); await r(e?.sinSaldo ? IA_NO_DISPONIBLE : `⚠️ ${e?.message || e}`) }
      try { await bot.sock.sendPresenceUpdate('composing', chat) } catch {}

      if (sub === 'anuncio' || sub === 'anuncia') {
        const desc = args.slice(1).join(' ') || citadoTxt
        if (!desc) { await r(`⚠️ Uso: *${p}ia anuncio diamantes free fire, 110 a $18, entrega inmediata*`); break }
        try {
          const t = await preguntarIA({
            sistema: 'Eres experto en anuncios de venta para grupos de WhatsApp en México. Escribe UN anuncio llamativo, con emojis, formato de WhatsApp (*negritas*, listas con emojis), máximo 900 caracteres, sin hashtags, sin explicar nada: responde SOLO con el anuncio.',
            mensajes: [{ role: 'user', text: desc }], temperatura: 0.9
          })
          await r(t)
          await r(`💡 Para usarlo: responde al anuncio de arriba con *${p}setspam 1* (o el slot que quieras).`)
        } catch (e) { await fallo(e) }
        break
      }

      // Flyer / imagen: «.ia flyer …» o cualquier .ia que pida flyer, cartel, imagen, banner, póster
      const conFoto = !!(cq?.imageMessage || cq?.stickerMessage || desenvolver(m.message)?.imageMessage)
      const pideFlyer = !conFoto && (['flyer', 'flayer', 'cartel', 'imagen', 'banner', 'poster', 'póster'].includes(sub) || /\b(fl[ae]yer|cartel|banner|p[oó]ster|imagen)\b/i.test(args.join(' ')))
      if (pideFlyer) {
        const desc = (['flyer', 'flayer', 'cartel', 'imagen', 'banner', 'poster', 'póster'].includes(sub) ? args.slice(1) : args).join(' ').replace(/^(crea|haz|hazme|genera|diseña)\s+(un|una)?\s*(fl[ae]yer|cartel|banner|p[oó]ster|imagen)\s*(de|para|sobre)?\s*/i, '').trim() || citadoTxt
        if (!desc) { await r(`⚠️ Uso: *${p}ia flyer diamantes free fire, 110 a $18, entrega inmediata*`); break }
        await r('🎨 Creando tu flyer…')
        try {
          // 1) texto del flyer + pie para WhatsApp (si la IA de texto no está disponible, se usa lo que escribiste)
          const j = await preguntarIA({
            sistema: `Eres diseñador de publicidad para WhatsApp en México. Del pedido saca un flyer. Responde SOLO un JSON válido, sin texto extra ni emojis dentro del JSON salvo en "texto", con: {"etiqueta": 1-3 palabras arriba (ej. OFERTA, FREE FIRE, NUEVO), "titulo": 2-5 palabras impactantes, "sub": máx 10 palabras de beneficio, "puntos": arreglo de 2 a 4 beneficios o precios cortos (máx 5 palabras cada uno), "precio": precio principal corto como "$99" o "" si no hay, "pie": llamada a la acción de máx 5 palabras, "escena": descripción EN INGLÉS de una ilustración 3D llamativa del producto (objetos, colores, ambiente), SIN texto ni logos de marcas, "tema": número 1-${TEMAS_NEON.length} (${TEMAS_NEON.map((x, i) => `${i + 1}=${x.n}`).join(', ')}) según el producto, "texto": anuncio corto para el pie de foto con emojis y formato de WhatsApp (máx 400 caracteres)}. No inventes precios: si el cliente no dio precio, deja "precio" vacío.`,
            mensajes: [{ role: 'user', text: desc }], temperatura: 0.9, max: 1500
          }).catch(e => { bot.log('🎨 flyer sin IA de texto: ' + (e?.message || e)); return '' })
          let d = {}; try { d = JSON.parse((j.match(/\{[\s\S]*\}/) || ['{}'])[0]) } catch {}
          if (!j) { // sin IA: título = antes de la primera coma; puntos = lo demás; precio = el primer $
            const partes = desc.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean)
            const pr = (desc.match(/\$\s?\d[\d.,]*/) || [''])[0].replace(/\s/g, '')
            d = { titulo: partes[0].replace(/\$\s?\d[\d.,]*/, '').trim(), puntos: partes.slice(1).filter(x => !/^\$/.test(x)).slice(0, 4), precio: pr, pie: '¡Pide el tuyo!', etiqueta: 'Oferta', escena: partes[0], tema: 1 + Math.floor(Math.random() * 6) }
          }
          const titulo = String(d.titulo || desc).slice(0, 80); const subt = String(d.sub || '').slice(0, 120); const pie = String(d.pie || '').slice(0, 40)
          const puntosF = Array.isArray(d.puntos) ? d.puntos.map(x => String(x).slice(0, 40)) : []
          const precioF = String(d.precio || '').slice(0, 10)
          const pedido = `Diseña un flyer publicitario vertical, moderno, muy llamativo y profesional (estilo agencia, 3D, neón, brillos) para vender por WhatsApp en México. Producto: ${desc}. Textos en español, bien escritos y legibles: título "${titulo}"${subt ? `, subtítulo "${subt}"` : ''}${puntosF.length ? `, beneficios: ${puntosF.join(' · ')}` : ''}${precioF ? `, precio grande "${precioF}"` : ''}${pie ? `, botón "${pie}"` : ''}. Composición limpia, jerarquía clara, colores vibrantes.`
          // 2) La mejor imagen disponible: ChatGPT (si hay clave) → Gemini (si hay facturación) → fondo gratis + diseño del bot
          let img = await imagenOpenAI(pedido); let motor = img ? 'chatgpt' : ''
          if (!img) { img = await generarImagenIA(pedido); if (img) motor = 'gemini' }
          if (!img) {
            const fondo = await fondoIAGratis(String(d.escena || desc).slice(0, 300))
            img = await imagenFlyerNeon({ fondo, tema: parseInt(d.tema, 10) || 1, etiqueta: String(d.etiqueta || '').slice(0, 22), titulo, sub: subt, puntos: puntosF, precio: precioF, pie })
            motor = fondo ? 'gratis' : 'plantilla'
          }
          const conIA = motor === 'chatgpt' || motor === 'gemini'
          if (!img) img = await imagenFlyerNeon({ tema: parseInt(d.tema, 10) || 1, etiqueta: String(d.etiqueta || '').slice(0, 22), titulo, sub: subt, puntos: Array.isArray(d.puntos) ? d.puntos.map(x => String(x).slice(0, 40)) : [], precio: String(d.precio || '').slice(0, 10), pie })
          await bot.responder(chat, { image: img, caption: (d.texto ? String(d.texto) + '\n\n' : '') + `✅ Para usarlo como anuncio responde a esta imagen con *${p}setspam 1*` + (conIA ? '' : motor === 'gratis' ? '' : `\n_(Diseño del bot: el fondo ilustrado gratis no respondió esta vez.)_`) }, { quoted: m })
        } catch (e) { await fallo(e) }
        break
      }

      if (sub === 'variantes' || sub === 'variante') {
        const n = parseInt(args[1], 10); const k = Math.min(10, Math.max(2, parseInt(args[2], 10) || 5))
        const s0 = db.slots?.[n]
        if (!s0?.mensaje) { await r(`⚠️ Uso: *${p}ia variantes 1* (el slot debe tener anuncio). Opcional: cuántas, ej. *${p}ia variantes 1 8*`); break }
        const base = s0.mensaje.texto || ''
        if (!base.trim()) { await r('⚠️ Ese slot no tiene texto (solo foto/video): no hay qué variar.'); break }
        try {
          const t = await preguntarIA({
            sistema: `Reescribe anuncios de WhatsApp. Haz ${k} versiones DISTINTAS del anuncio (cambia orden, palabras, emojis y frases de apertura) con la MISMA información, precios y datos de contacto exactos. Formato de WhatsApp. Separa cada versión con una línea que diga solo ===`,
            mensajes: [{ role: 'user', text: base }], temperatura: 1, max: 4000
          })
          const vs = t.split(/^\s*={3,}\s*$/m).map(x => x.trim()).filter(x => x.length > 20).slice(0, k)
          if (!vs.length) { await r('⚠️ La IA no regresó variantes, intenta otra vez.'); break }
          s0.variantes = (s0.variantes || []).filter(v => v && typeof v === 'object' && v.archivo) // conserva variantes con foto/video
          s0.variantes.push(...vs); bot.guardar()
          await r(`✅ *${vs.length} variantes* guardadas en el slot ${n}. El bot las va rotando en cada envío (menos riesgo de baneo).\n\n*Ejemplo:*\n${vs[0].slice(0, 700)}`)
        } catch (e) { await fallo(e) }
        break
      }

      // Foto(s): la que mandas con .ia en el pie y/o la que citas → la IA las ve
      const imagenes = []
      try {
        const c0 = desenvolver(m.message) || {}
        const fuentes = [c0.imageMessage ? { key: m.key, message: c0 } : null, cq?.imageMessage ? { key: q.key, message: cq } : null, cq?.stickerMessage ? { key: q.key, message: cq } : null].filter(Boolean)
        for (const f of fuentes) {
          let buf = await ctx.descargar(f)
          try { const sharp = (await import('sharp')).default; buf = await sharp(buf).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer() } catch {}
          imagenes.push({ mime: 'image/jpeg', b64: buf.toString('base64') })
        }
        // Nota de voz o audio citado → la IA lo escucha. PDF o texto citado → la IA lo lee.
        const docMime = cq?.documentMessage?.mimetype || cq?.documentWithCaptionMessage?.message?.documentMessage?.mimetype || ''
        if (cq?.audioMessage && (cq.audioMessage.fileLength || 0) < 15e6) {
          const buf = await ctx.descargar({ key: q.key, message: cq })
          if (buf?.length) imagenes.push({ mime: (cq.audioMessage.mimetype || 'audio/ogg').split(';')[0], b64: buf.toString('base64'), tipo: 'audio' })
        } else if (/pdf|text\/plain|csv/.test(docMime)) {
          const dm = cq.documentMessage || cq.documentWithCaptionMessage.message.documentMessage
          if ((dm.fileLength || 0) < 15e6) { const buf = await ctx.descargar({ key: q.key, message: cq.documentMessage ? cq : cq.documentWithCaptionMessage.message }); if (buf?.length) imagenes.push({ mime: docMime.split(';')[0], b64: buf.toString('base64'), tipo: 'doc' }) }
        }
      } catch (e) { bot.log('🤖 .ia: no pude bajar la foto: ' + (e?.message || e)) }
      if (imagenes.length) {
        const tipo = imagenes.some(x => x.tipo === 'audio') ? 'audio' : imagenes.some(x => x.tipo === 'doc') ? 'doc' : 'foto'
        const peticion = args.join(' ').trim() || { audio: 'Escribe lo que dice la nota de voz (transcripción fiel) y abajo un resumen de 1 a 3 viñetas con lo importante y qué está pidiendo.', doc: 'Haz un resumen claro del documento: de qué trata y los puntos importantes en viñetas (fechas, montos, nombres).', foto: 'Haz un resumen claro de lo que se ve en la imagen. Si son capturas de una conversación, explica quién dice qué, qué problema hay y cómo terminó. Español de México, breve, con viñetas.' }[tipo]
        if (tipo === 'audio') await r('🎧 Escuchando la nota de voz…')
        try {
          const t = await preguntarIA({ sistema: 'Analizas imágenes, capturas de WhatsApp, notas de voz y documentos para el dueño de un negocio. Responde en español de México, claro y breve, en formato de WhatsApp.', mensajes: [{ role: 'user', text: peticion, imagenes }], temperatura: 0.4, max: 2500 })
          const mm = memIA(chat); mm.t = Date.now(); mm.h.push({ role: 'user', text: `[${tipo === 'audio' ? 'Nota de voz' : tipo === 'doc' ? 'Documento' : 'Imagen'}] ${peticion}` }, { role: 'model', text: t }); mm.h.splice(0, Math.max(0, mm.h.length - 12))
          await contestar(t)
        } catch (e) { await fallo(e) }
        break
      }

      if (!q && /\b(resum|resume|foto|fotos|imagen|imágen|captura|screenshot|chat de arriba|conversaci)/i.test(args.join(' ')) && !memIA(chat).h.length) {
        await r(`📸 Para que la IA lea una foto tienes que *responder a la foto*: desliza la foto a la derecha (o mantenla presionada → Responder) y escribe *${p}ia ${args.join(' ')}*.`)
        break
      }
      // Respondiendo a un MENSAJE de texto: la IA trabaja sobre ese mensaje (no sobre tu bot)
      if (q && citadoTxt.trim()) {
        const pide = args.join(' ').trim()
        const quien = q.key?.participant ? `+${numDeJid(q.key.participant)}` : 'alguien'
        const tarea = !pide || /^(resum|resume|resumen|explica|explícame|que dice|qué dice)/i.test(pide)
          ? 'Haz un resumen corto y claro del mensaje: idea principal y puntos clave en viñetas. Si es una pregunta o propuesta, di qué está pidiendo.'
          : pide
        try {
          const t = await preguntarIA({
            sistema: 'Ayudas al dueño de un negocio de ventas por WhatsApp en México a entender y responder mensajes de grupos. Responde en español de México, breve y claro, con formato de WhatsApp. Si te piden una respuesta para el mensaje, escríbela lista para copiar.',
            mensajes: [{ role: 'user', text: `Mensaje de ${quien}:\n---\n${citadoTxt.slice(0, 8000)}\n---\n\nTarea: ${tarea}` }], temperatura: 0.5, max: 1200, buscar: /busca|precio|investiga|verifica|es cierto|es verdad/i.test(pide)
          })
          await contestar(t)
        } catch (e) { await fallo(e) }
        break
      }
      const pregunta = args.join(' ').trim() || citadoTxt
      if (!pregunta) { await r(`🤖 *IA*\n*${p}ia tu pregunta* → te responde, busca en internet si hace falta y recuerda la plática (3 h)\n*${p}ia voz tu pregunta* → además te contesta con nota de voz 🔊\nResponde a una *nota de voz* con *${p}ia* → te la escribe y resume 🎧\nResponde a una *foto* o un *PDF* con *${p}ia* → te dice qué dice 📄\n*${p}ia nuevo* → empieza una plática nueva\n*${p}ia anuncio descripción* → te escribe un anuncio\n*${p}ia variantes 1* → 5 versiones del anuncio del slot 1, que el bot rota\n*${p}autoia on/off* → que conteste sola a tus clientes por privado`); break }
      try {
        const slotsTxt = Object.entries(db.slots || {}).filter(([, x]) => x.mensaje).map(([k2, x]) => `Slot ${k2}: ${x.activo ? 'activo' : 'detenido'}, cada ${x.intervaloMin || '?'} min, enviados ${x.enviados || 0}, fallos ${x.fallos || 0}, texto: ${(x.mensaje.texto || '(solo multimedia)').slice(0, 120)}`).join('\n')
        const hoy = Object.values(db.stats?.porGrupoHoy || {}).reduce((a, b) => a + b, 0)
        const mm = memIA(chat), txt = citadoTxt && args.length ? `Mensaje citado:\n${citadoTxt}\n\nPregunta: ${pregunta}` : pregunta
        const t = await preguntarIA({
          sistema: `Eres el asistente del dueño de un bot de anuncios de WhatsApp (Bot Maestro, de Clandes Shop). Eres listo, directo y con buena onda, como un amigo que sabe de todo: negocios, ventas, tecnología, redes, cuentas, recargas y lo que te pregunten. Responde en español de México, claro y breve, en formato de WhatsApp (*negritas*, viñetas con emojis). Recuerdas lo que ya platicaron en este chat. Si la pregunta necesita datos actuales (precios, tipo de cambio, noticias, resultados, clima, lanzamientos), búscalos en internet y dilo con datos concretos; no inventes. Datos actuales del bot +${bot.numero}:\n${slotsTxt || '(sin slots)'}\nEnvíos de hoy: ${hoy}. Grupos: ${bot.grupos?.length ?? 0}.`,
          mensajes: [...mm.h, { role: 'user', text: txt }], buscar: true, max: 1500
        })
        mm.t = Date.now(); mm.h.push({ role: 'user', text: txt }, { role: 'model', text: t }); mm.h.splice(0, Math.max(0, mm.h.length - 12))
        await contestar(t)
      } catch (e) { await fallo(e) }
      break
    }

    case 'compañia': case 'compania': case 'compañía': case 'operador': case 'carrier': {
      // Qué compañía tiene asignado un número según el plan de numeración del IFT
      if (!resto.trim()) { await r(`Uso: *${p}compañia 5664018565* (el número a 10 dígitos)`); break }
      const num = nationalNumber(resto)
      if (!num) { await r(`Ese número no es válido. Mándalo a *10 dígitos*, ej: *${p}compañia 5664018565*`); break }
      let pnn
      try { pnn = loadPnn() } catch (e) { await r(`⚠️ No pude leer el plan de numeración (${e.message}). Vuelve a descargarlo del IFT: debe pesar más de 1 MB.`); break }
      if (!pnn) { await r('📂 Falta el plan de numeración del IFT (solo una vez):\n1️⃣ sns.ift.org.mx → *Plan Nacional de Numeración* → *Descargar*.\n2️⃣ Sube el .zip tal cual al servidor del bot (en la carpeta *data* o junto a index.js).\n3️⃣ Vuelve a mandar el comando. No hace falta reiniciar.'); break }
      const rr = lookup(pnn, num), pretty = `${num.slice(0, 2)} ${num.slice(2, 6)} ${num.slice(6)}`
      if (!rr) { await r(`📱 *${pretty}*\n❓ Ese número no aparece en el plan de numeración. Puede que no exista o que sea muy nuevo.`); break }
      await r([`📱 *${pretty}*`, `🏢 Compañía: *${brandOf(rr.who) || rr.who || '—'}*`, brandOf(rr.who) ? `📄 ${rr.who}` : '', rr.tipo ? `📶 Tipo: ${tipoOf(rr.tipo)}` : '', rr.lugar ? `📍 ${rr.lugar}` : '', '', '⚠️ Es la compañía *original* del número. Si se cambió de compañía conservando su número, hoy puede ser otra.'].filter(Boolean).join('\n'))
      break
    }

    case 'llave_tienda_spam': case 'llavetiendaspam': case 'llave_tienda': case 'tiendaweb': case 'vincularweb': case 'tienda': {
      // Conecta ESTE número con su tienda web: la IA vende con catálogo, stock y saldo reales y entrega solo cuando el pago se confirma
      const a0 = (args[0] || '').trim()
      if (/^(off|quitar|desconectar)$/i.test(a0)) {
        if (!db.tienda) { await r('ℹ️ Este número no está conectado a ninguna tienda.'); break }
        bot.tienda.desvincular(); await r('🔌 Listo: este número ya no está conectado a la tienda. La IA vuelve a usar solo tu *.autoia info*.'); break
      }
      if (/^bk_(live|spam)_/.test(a0)) {
        try { await bot.sock?.sendMessage(chat, { delete: m.key }) } catch {}
        try {
          const rr = await bot.tienda.vincular(a0, args[1])
          await r(`🛒 *Conectado a ${rr.store?.name || 'tu tienda'}*\n${rr.store?.url || ''}\n\nDesde ahora el vendedor IA (por privado):\n• ve tu catálogo, precios y stock *reales*\n• ve el saldo y los pedidos *reales* de cada cliente (ya no adivina)\n• cuando el cliente confirma, le manda el total y cómo pagar con *referencia*\n• *solo cuando el pago se confirma* (aviso del banco o tú en tu panel → Recargas) compra y le entrega solito\n\n${db.autoIA?.activo ? '✅ Tu vendedor IA ya está encendido.' : `⚠️ Enciende el vendedor IA: *${p}autoia on*`}\nEn grupos no contesta nada, igual que siempre.`)
        } catch (e) { await r('❌ ' + (e?.message || e)) }
        break
      }
      const t = db.tienda
      if (!t) { await r(`🛒 *Tienda web*: no conectada.\n\nConéctala con la llave de tu panel (☰ → *Bot spam* → generar llave):\n*${p}llave_tienda_spam bk_spam_…*\n_(si tu tienda no es de clandesshop.com, pon su dirección después de la llave)_\n\nAsí la IA vende con tu catálogo y saldo reales, y entrega solo cuando el pago llega.`); break }
      const pend = (t.pend || []).filter(x => x.estado === 'esperando')
      const hoy = (t.pend || []).filter(x => x.estado === 'entregado' && Date.now() - (x.entregado || 0) < 86400_000)
      await r(`🛒 *Tienda web: ${t.nombre || '?'}* ${t.ok ? '🟢 conectada' : `🔴 desconectada (${t.motivo || '?'})`}\n${t.link || t.url}\n\n⏳ Esperando pago: *${pend.length}*${pend.length ? '\n' + pend.slice(-8).map(x => `• +${x.cli} · ${x.nombre} · $${x.exacto || x.total} · ref ${x.ref}`).join('\n') : ''}\n✅ Entregadas hoy por el bot: *${hoy.length}*\n\nDesconectar: *${p}llave_tienda_spam off*`)
      break
    }

    case 'seguimiento': case 'seguir': case 'recuperar': {
      // A quien te preguntó por privado y no compró, el bot le escribe UNA vez pasadas N horas (10 am a 9 pm)
      db.autoIA = db.autoIA || { activo: false, info: '' }
      const sg = db.autoIA.seg = db.autoIA.seg || { on: false, horas: 24 }
      const a0 = (args[0] || '').toLowerCase(), rest = args.slice(1).join(' ').trim()
      if (a0 === 'on' || a0 === 'off') { sg.on = a0 === 'on'; bot.guardar() }
      else if (a0 === 'horas' || a0 === 'hrs' || a0 === 'tiempo') {
        const hh = parseInt(args[1], 10)
        if (!(hh >= 1 && hh <= 72)) { await r(`⚠️ *${p}seguimiento horas 24* (de 1 a 72)`); break }
        sg.horas = hh; bot.guardar()
      } else if (a0 === 'texto' || a0 === 'mensaje') {
        if (!rest) { await r(`⚠️ *${p}seguimiento texto* ¿Sigues interesado? Hoy te lo dejo con envío inmediato 🙌\n(o *${p}seguimiento texto borrar* para que la IA lo escriba según cada plática)`); break }
        sg.texto = /^(borrar|quitar|ia|auto)$/i.test(rest) ? '' : rest.slice(0, 600); bot.guardar()
      } else if (a0 === 'promo' || a0 === 'oferta') {
        if (!rest) { await r(`⚠️ *${p}seguimiento promo* 10% de descuento si compras hoy\n(o *${p}seguimiento promo borrar*)`); break }
        sg.promo = /^(borrar|quitar|no)$/i.test(rest) ? '' : rest.slice(0, 200); bot.guardar()
      } else if (a0 === 'reset' || a0 === 'reiniciar') { sg.enviados = 0; sg.resp = 0; sg.ventas = 0; bot.guardar() }
      const pendAhora = bot.segPendientes().length
      await r([`📩 *SEGUIMIENTO AUTOMÁTICO* · ${sg.on ? '✅ PRENDIDO' : '⛔ APAGADO'}`,
        `A quien te preguntó por privado y *no compró*, el bot le escribe *una sola vez* pasadas *${sg.horas || 24} h* sin respuesta (solo de 10 am a 9 pm, máximo 5 cada 10 min).`,
        '', `✍️ Mensaje: ${sg.texto ? `fijo → _${sg.texto}_` : 'lo escribe la IA según lo que preguntó cada cliente'}`,
        `🎁 Promo: ${sg.promo ? `_${sg.promo}_` : 'ninguna (la IA no inventa descuentos)'}`,
        `⏳ Listos para mandar ahora: *${pendAhora}*`,
        '', `📊 Enviados: *${sg.enviados || 0}* · Contestaron: *${sg.resp || 0}* · Compraron: *${sg.ventas || 0}*`,
        '', `*${p}seguimiento on/off*`, `*${p}seguimiento horas 24*`, `*${p}seguimiento texto* tu mensaje · *borrar*`, `*${p}seguimiento promo* 10% hoy · *borrar*`,
        db.autoIA.activo || bot.aprendeIA() ? '' : `\n⚠️ Para saber quién preguntó, prende el vendedor IA (*${p}autoia on*) o deja que aprenda de tus chats.`].filter(x => x !== '').join('\n').replace(/\n{3,}/g, '\n\n'))
      break
    }

    case 'autoia': case 'vendedor': {
      const a0 = (args[0] || '').toLowerCase()
      db.autoIA = db.autoIA || { activo: false, info: '' }
      const cfg = db.autoIA
      if (a0 === 'on' || a0 === 'off') {
        if (a0 === 'on' && !cfg.info) { await r(`⚠️ Primero dile todo de tu negocio:\n*${p}autoia info* Vendo diamantes de Free Fire. 110 = $18, 341 = $48… Necesito el ID del jugador. Pago por transferencia a BBVA 0123… o OXXO 4152… Entrega en 5 a 15 min de 9 am a 11 pm.`); break }
        cfg.activo = a0 === 'on'; bot.guardar()
        await r(a0 === 'on' ? `🤖 *Vendedor IA encendido.*\nAtiende sola a quien le escriba por privado al bot, explica, cotiza y pide el comprobante.\n\n✅ Cuando un cliente mande su comprobante te llega *PEDIDO PAGADO* con la foto y los datos: tú solo revisas que llegó el dinero y entregas.\n🙋 Si alguien pide una persona, también te aviso.\n💬 Recuerda cada plática privada (hasta 3 días) y toma en cuenta lo que tú le escribas a mano.\n🗣️ Tono: *${cfg.tono || 'confianza'}* (cámbialo con *${p}autoia tono*)` : '🔕 Vendedor IA apagado.')
        break
      }
      if (a0 === 'voz' || a0 === 'audio' || a0 === 'audios') {
        const v = (args[1] || '').toLowerCase()
        if (v === 'on' || v === 'off') { cfg.voz = v === 'on'; bot.guardar() }
        await r(`🎧 *Notas de voz de clientes*\nLa IA ya *escucha* las notas de voz que te mandan por privado y contesta como si te hubieran escrito.\n\n🔊 Contestar también con audio: *${cfg.voz ? 'SÍ' : 'NO'}* (cuando el cliente manda audio)\n*${p}autoia voz on* · *${p}autoia voz off*`)
        break
      }
      if (a0 === 'pago' || a0 === 'pagos') {
        const t = (resto.replace(/^pagos?\s*/i, '') || citadoDe(m) && (desenvolver(citadoDe(m).message)?.conversation || desenvolver(citadoDe(m).message)?.extendedTextMessage?.text) || '').trim()
        if (!t) return r(`💳 *Datos de pago actuales:*\n${cfg.pago || '(no hay; usa los de tu información)'}\n\n*${p}autoia pago* (datos nuevos) → la IA usa SOLO esos y deja de dar los viejos\n*${p}autoia pago borrar*`)
        if (/^(borrar|quitar|off)$/i.test(t)) { delete cfg.pago; bot.guardar(); return r('🗑️ Datos de pago borrados. La IA vuelve a usar los de tu información.') }
        cfg.pago = t.slice(0, 1500); bot.guardar()
        return r(`✅ Datos de pago guardados. Desde ahora la IA da *solo* estos y no los que vengan en tu información:\n\n${cfg.pago}`)
      }
      if (a0 === 'info' || a0 === 'agregar') {
        const info = (resto.replace(/^(info|agregar)\s*/i, '') || citadoDe(m) && (desenvolver(citadoDe(m).message)?.conversation || desenvolver(citadoDe(m).message)?.extendedTextMessage?.text) || '').trim()
        if (!info) { await r(`⚠️ Escribe la info después de *${p}autoia ${a0}* (o responde a un mensaje con tus precios).`); break }
        const nueva = a0 === 'agregar' && cfg.info ? cfg.info + '\n' + info : info
        if (nueva.length > INFO_MAX) return r(`⚠️ No cabe: tu información quedaría en *${nueva.length}* caracteres y el máximo es *${INFO_MAX}*. No se guardó nada.\n\n• Para cambiar *datos de pago* usa *${p}autoia pago* (va aparte y no ocupa espacio).\n• O reemplaza todo con *${p}autoia info* (texto nuevo).`)
        const antes = cfg.info || ''
        if (antes && antes !== nueva) cfg.infoAnterior = antes
        cfg.info = nueva; bot.guardar()
        const aviso = a0 === 'info' && antes.length > 200 ? `\n\n⚠️ *${p}autoia info* REEMPLAZA todo: antes tenías *${antes.length}* caracteres. Si querías añadir, usa *${p}autoia agregar*. Para regresar lo de antes: *${p}autoia deshacer*` : ''
        await r(`✅ Información ${a0 === 'agregar' ? 'agregada' : 'guardada'} (${cfg.info.length} caracteres). ${cfg.activo ? '' : `Actívalo con *${p}autoia on*`}${aviso}`)
        break
      }
      if (a0 === 'deshacer') {
        if (!cfg.infoAnterior) return r(`No tengo una versión anterior guardada. Prueba *${p}autoia recuperar* (respaldos de días pasados).`)
        const x = cfg.info || ''; cfg.info = cfg.infoAnterior; cfg.infoAnterior = x; bot.guardar()
        return r(`↩️ Regresé tu información anterior (*${cfg.info.length}* caracteres). Si te equivocaste, *${p}autoia deshacer* otra vez.`)
      }
      if (a0 === 'recuperar') {
        const leer = f => { try { return JSON.parse(fs.readFileSync(path.join(bot.dir, 'respaldos', `db-${f}.json`), 'utf8'))?.autoIA?.info || '' } catch { return '' } }
        const fechas = bot.listaRespaldos()
        const f = (args[1] || '').trim()
        if (!f) {
          if (!fechas.length) return r('No hay respaldos guardados en este servidor todavía.')
          return r(`🗂️ *Tu información en cada respaldo:*\n${fechas.map(d => `• ${d}: *${leer(d).length}* caracteres`).join('\n')}\n\nAhora tienes *${(cfg.info || '').length}*.\nPara regresar una: *${p}autoia recuperar ${fechas[0]}*\nPara juntar *todas* sin repetir: *${p}autoia recuperar todo*\n(Solo cambia la información del vendedor IA; lo demás se queda igual.)`)
        }
        if (/^(todo|todos|todas)$/i.test(f)) {
          // Junta la información de TODOS los respaldos (de la más vieja a la más nueva) sin repetir bloques.
          // Lo más nuevo queda abajo: si dos precios chocan, la IA usa el de abajo.
          const fuentes = [...fechas].reverse().map(leer).concat(cfg.info || '').filter(Boolean)
          const clave = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9$]+/g, ' ').trim()
          const vistos = new Map()
          for (const txt of fuentes) for (const b of txt.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean)) {
            const k = clave(b); if (!k) continue
            if (vistos.has(k)) vistos.delete(k) // si se repite, se queda en su lugar más nuevo
            vistos.set(k, b)
          }
          let bloques = [...vistos.values()], quitados = 0
          while (bloques.length > 1 && bloques.join('\n\n').length > INFO_MAX) { bloques.shift(); quitados++ }
          const info = bloques.join('\n\n')
          if (!info) return r('No encontré información en los respaldos.')
          if (cfg.info && cfg.info !== info) cfg.infoAnterior = cfg.info
          cfg.info = info; bot.guardar()
          return r(`✅ Junté la información de *${fuentes.length}* versiones sin repetir: quedó en *${info.length}* caracteres (máximo ${INFO_MAX}).${quitados ? `\n⚠️ No cupo todo: quité ${quitados} bloque(s) de lo más viejo.` : ''}\nLo más nuevo quedó abajo, así que si hay precios repetidos la IA usa el más reciente.\nPara verla: *${p}autoia* · Para regresar: *${p}autoia deshacer*`)
        }
        if (!fechas.includes(f)) return r(`Ese respaldo no existe. Usa *${p}autoia recuperar* para ver las fechas.`)
        const info = leer(f)
        if (!info) return r('Ese respaldo no tiene información del vendedor IA.')
        if (cfg.info && cfg.info !== info) cfg.infoAnterior = cfg.info
        cfg.info = info; bot.guardar()
        return r(`✅ Recuperé tu información del *${f}* (*${info.length}* caracteres).\nSi quieres volver a la de hace rato: *${p}autoia deshacer*`)
      }
      if (a0 === 'nombre') {
        const n = args.slice(1).join(' ').trim()
        cfg.nombre = /^(off|quitar)$/i.test(n) ? '' : n.slice(0, 30); bot.guardar()
        await r(cfg.nombre ? `✅ Ahora atiende como *${cfg.nombre}*.` : '✅ Sin nombre propio.'); break
      }
      if (a0 === 'tono') {
        const t = (args[1] || '').toLowerCase()
        if (!['confianza', 'normal', 'formal'].includes(t)) { await r(`⚠️ Uso: *${p}autoia tono confianza* (como compa: «¡Qué tal, Marr! 👋 ¿te late?»), *normal* o *formal* (de usted)`); break }
        cfg.tono = t; bot.guardar(); await r(`✅ Tono: *${t}*`); break
      }
      if (a0 === 'pausa') {
        const v = (args[1] || '').toLowerCase(); const mm = /^(\d+)\s*(m|min|h)?$/.exec(v)
        if (v === 'off' || v === '0') cfg.pausaMin = 0
        else if (mm) cfg.pausaMin = Math.min(1440, +mm[1] * (mm[2] === 'h' ? 60 : 1))
        else { await r(`⚠️ Uso: *${p}autoia pausa off* (la IA sigue aunque tú escribas) o *${p}autoia pausa 1h* / *30m* (se calla ese tiempo cuando tú le escribes al cliente)`); break }
        bot.guardar(); await r(cfg.pausaMin ? `✅ Cuando tú le escribas a un cliente, la IA se calla *${cfg.pausaMin} min* en ese chat.` : '✅ La IA sigue contestando aunque tú escribas (y toma en cuenta lo que tú le dijiste).'); break
      }
      if (a0 === 'apagar' || a0 === 'encender' || a0 === 'prender') {
        // .autoia apagar aquí (dentro del chat privado) o .autoia apagar 52XXXXXXXXXX (desde cualquier chat)
        const n = (args[1] || '').replace(/\D/g, '')
        let claves = []
        if (n.length >= 8) claves = [normNum(n)]
        else if (!chat.endsWith('@g.us') && !numDeJid(chat).includes(normNum(bot.numero))) claves = [chat, ...bot.numsDe({ key: { remoteJid: chat } }).map(normNum)]
        if (!claves.length) { await r(`⚠️ Escríbelo *dentro del chat privado* del cliente: *${p}autoia ${a0} aquí*\nO desde aquí con el número: *${p}autoia ${a0} 52XXXXXXXXXX*`); break }
        const s0 = new Set(cfg.apagados || [])
        for (const k of claves) a0 === 'apagar' ? s0.add(k) : s0.delete(k)
        cfg.apagados = [...s0].slice(-500); bot.guardar()
        const quien = n || numDeJid(chat)
        const txt = a0 === 'apagar' ? `🔕 La IA ya no contesta en el chat de +${quien}.\nPara volver: *${p}autoia encender aquí*` : `🔔 La IA vuelve a contestar en el chat de +${quien}.`
        // dentro del chat: confirmación corta ahí mismo
        if (!n) await bot.responder(chat, { text: a0 === 'apagar' ? 'Listo we, ya no hablo acá 🧿' : 'Va we, ya vuelvo a hablar acá 🧿' })
        else await r(txt)
        break
      }
      if (a0 === 'apagados') {
        const l = cfg.apagados || []
        await r(l.length ? `🔕 *Chats sin IA:*\n${l.filter(x => !x.includes('@')).map(x => '• +' + x).join('\n') || l.join('\n')}\n\nQuitar: *${p}autoia encender 52XXXXXXXXXX*` : '✅ La IA contesta en todos los chats privados.')
        break
      }
      if (a0 === 'aprender') {
        const v = (args[1] || '').toLowerCase()
        if (v === 'on' || v === 'off') { cfg.aprender = v === 'on'; bot.guardar(); await r(v === 'on' ? '🧠 Aprendizaje *encendido*: aprende de cada respuesta que le escribas a mano a tus clientes por privado.' : '🧠 Aprendizaje *apagado*: ya no aprende de tus mensajes (lo ya aprendido se queda).'); break }
        if (v === 'ya' || v === 'ahora') {
          if (!cfg.ejemplos?.length) { await r('📭 Todavía no tengo respuestas tuyas para aprender. Atiende tú a unos clientes por privado.'); break }
          await r(`🧠 Analizando ${cfg.ejemplos.length} respuestas tuyas… (tarda unos segundos)`)
          try { await bot.resumirAprendizajeIA(true); await r(`✅ Listo. Ve lo que aprendió con *${p}autoia aprendido*`) } catch (e) { await r('❌ ' + (e?.message || e)) }
          break
        }
        await r(`⚠️ Uso: *${p}autoia aprender on* / *off* / *ya*`); break
      }
      if (a0 === 'aprendido') {
        const n = cfg.ejemplos?.length || 0
        await r(`🧠 *Lo que aprendió de ti* (${n} respuestas guardadas · aprendizaje *${cfg.aprender === false ? 'apagado' : 'encendido'}*)\n\n${cfg.aprendido || `_Aún no hay guía: se arma sola cada 15 respuestas tuyas, o pon *${p}autoia aprender ya*._`}`)
        break
      }
      if (a0 === 'enseñar' || a0 === 'ensenar' || a0 === 'enseña') {
        const t = resto.replace(/^\S+\s*/, '')
        const [q, ...rr] = t.split('|'); const resp = rr.join('|').trim()
        if (!q.trim() || !resp) { await r(`⚠️ Uso: *${p}autoia enseñar lo que dice el cliente | cómo le contestas tú*\nEj: *${p}autoia enseñar está caro | Carnal, por lo que te ahorra en chamba se paga solo 😎 y te doy soporte todo el mes 👊*`); break }
        cfg.ejemplos = cfg.ejemplos || []; cfg.ejemplos.push({ t: Date.now(), c: 'manual', q: q.trim().slice(0, 700), r: resp.slice(0, 1500) }); cfg.nuevos = (cfg.nuevos || 0) + 1
        bot.guardar(); await r(`✅ Aprendido (${cfg.ejemplos.length} ejemplos). Cuando un cliente diga algo parecido, contestará con tu estilo.`); break
      }
      if (a0 === 'olvidar' && /^aprendido|^todo$/i.test(args[1] || '')) {
        cfg.ejemplos = []; cfg.aprendido = ''; cfg.nuevos = 0; bot.guardar(); await r('🧹 Olvidé todo lo que había aprendido de ti.'); break
      }
      if (a0 === 'olvidar') {
        const n = (args[1] || '').replace(/\D/g, '')
        if (n) { delete cfg.charlas?.[n]; bot.histIA?.delete?.(n) } else { cfg.charlas = {}; bot.histIA?.clear?.() }
        bot.guardar(); await r(n ? `🧹 Olvidé la plática con +${n}.` : '🧹 Olvidé todas las pláticas.'); break
      }
      if (a0 === 'retomar') {
        bot.pausaIA?.delete?.(chat); for (const [k] of bot.pausaIA || []) if (!args[1] || k.startsWith(args[1].replace(/\D/g, ''))) bot.pausaIA.delete(k)
        // también los que la IA pasó a una persona (🙋)
        for (const k of Object.keys(cfg.charlas || {})) if (!args[1] || k.startsWith(args[1].replace(/\D/g, ''))) bot.devolverIA(k)
        await r('✅ La IA vuelve a contestar en los chats que tenías tomados.'); break
      }
      if (a0 === 'ia') { // .autoia ia 5215… → le regresas a la IA un cliente que te pasó (🙋)
        const n = (args[1] || '').replace(/\D/g, ''); if (!n) { await r(`Uso: *${p}autoia ia 5215512345678*`); break }
        const k = Object.keys(cfg.charlas || {}).find(x => x.startsWith(n) || n.endsWith(x)) || n
        bot.devolverIA(k); await r(`🤖 Listo: la IA vuelve a atender a +${k}.`); break
      }
      if (a0 === 'clientes' || a0 === 'crm') { // 📋 tablero por texto
        const T = bot.tableroCRM(), E = { interesado: '💬 Interesados', listo: '🛒 Listos para comprar', seguimiento: '⏰ En seguimiento', humano: '🙋 Con una persona', comprado: '✅ Compraron', frio: '🧊 Fríos' }
        const L = Object.entries(E).map(([k, l]) => { const xs = T.filter(x => x.etapa === k); return xs.length ? `*${l} (${xs.length})*\n${xs.slice(0, 8).map(x => `• +${x.clave}${x.nombre ? ' ' + x.nombre : ''}: ${x.ult.slice(0, 60)}`).join('\n')}` : '' }).filter(Boolean)
        await r(L.length ? `📋 *Tus clientes*\n\n${L.join('\n\n')}\n\n_Míralo y muévelos en tu panel → 📋 Clientes_` : '📋 Aún no hay pláticas de la IA.'); break
      }
      await r(`🤖 *Vendedor IA:* ${cfg.activo ? '🟢 encendido' : '🔴 apagado'}${cfg.nombre ? ' · atiende como *' + cfg.nombre + '*' : ''}\n\n*Información que usa:*\n${cfg.info || '(vacía)'}\n\n*${p}autoia info* texto (reemplaza todo)\n*${p}autoia deshacer* (regresa la info anterior) · *${p}autoia recuperar* (de respaldos)\n*${p}autoia agregar* texto (añade)\n*${p}autoia pago* datos (cuenta para cobrar${cfg.pago ? ': ✅ puesta' : ''})\n*${p}autoia nombre* Ana\n*${p}autoia tono* confianza/normal/formal (ahora: *${cfg.tono || 'confianza'}*)\n*${p}autoia pausa* off/1h (ahora: *${cfg.pausaMin ? cfg.pausaMin + ' min' : 'off'}*)\n*${p}autoia apagar aquí* (dentro de un chat) · *${p}autoia encender aquí*\n*${p}autoia apagados*\n*${p}autoia olvidar* [número]\n🧠 *${p}autoia aprendido* · *${p}autoia aprender* on/off/ya\n*${p}autoia enseñar* cliente dice | tú contestas\n*${p}autoia olvidar aprendido*\n*${p}autoia on* / *off*\n*${p}autoia retomar* (que vuelva a contestar donde tú escribiste)\n*${p}pedidos* · *${p}entregado* [n]`)
      break
    }
    case 'pedidos': {
      // Los de este número y (si eres super-admin) los de los otros números del servidor
      const f = t => new Date(t).toLocaleString('es-MX', { timeZone: config.zonaHoraria, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
      const fila = (b, x, otro) => `${x.estado === 'pendiente' ? '🟡' : x.estado === 'enproceso' ? '🔵' : x.estado === 'cancelado' ? '⛔' : '✅'} *#${otro ? `${String(b.numero).slice(-4)}:` : ''}${x.id}* · ${f(x.t)}${otro ? ` · bot +${b.numero}` : ''}\n👤 +${x.cliente}\n📦 ${x.prod} × ${x.cant} · 💵 ${x.monto}\n📝 ${x.datos}`
      const de = b => { const ps = b.db.autoIA?.pedidos || []; return args[0] === 'todos' ? ps.slice(-15) : ps.filter(x => ['pendiente', 'enproceso'].includes(x.estado)) }
      const bloques = de(bot).map(x => fila(bot, x, false))
      if (esSuper) for (const b of g.bots.values()) if (b !== bot) bloques.push(...de(b).map(x => fila(b, x, true)))
      // Compras de la tienda web hechas por chat que esperan su pago (se entregan solas al aprobar la recarga)
      const tw = b => (b.db.tienda?.pend || []).filter(x => ['esperando', 'aprobar'].includes(x.estado))
      const filaT = (b, x, otro) => { if (!x.num && b.tienda) x.num = b.tienda.nuevoNum(); return `${x.estado === 'aprobar' ? '📦' : '⏳'} *#${otro ? `${String(b.numero).slice(-4)}:` : ''}${x.num}* · ${x.nombre} · ${f(x.t)}${otro ? ` · bot +${b.numero}` : ''}\n👤 +${x.cli}\n${x.estado === 'aprobar' ? `✅ Ya pagó (${'$' + x.total}) · *esperando tu OK en Telegram*` : `💵 Debe pagar *$${x.exacto || x.total}* · ref *${x.ref || '?'}*`}` }
      const esperan = tw(bot).map(x => filaT(bot, x, false))
      if (esSuper) for (const b of g.bots.values()) if (b !== bot) esperan.push(...tw(b).map(x => filaT(b, x, true)))
      const bloqueT = esperan.length ? `\n\n🏪 *Compras de la tienda esperando pago*\n_⏳ esperan pago: se confirma solo, o en Panel → Recargas aprueba la de esa ref. 📦 ya pagaron: apruébalo en Telegram._\n\n${esperan.join('\n\n')}` : ''
      if (!bloques.length) { await r((args[0] === 'todos' ? '📭 Aún no hay pedidos.' : `✅ No hay pedidos pendientes de entregar.\nVer los últimos: *${p}pedidos todos*`) + bloqueT); break }
      await r(`🛒 *Pedidos ${args[0] === 'todos' ? '(últimos)' : 'por entregar'}*\n\n${bloques.join('\n\n')}${bloqueT}\n\n🔵 = lo estás haciendo tú\nMarcar entregado: *${p}entregado N* · Hacerlo tú a mano: *${p}cancelar N*${bloques.some(x => x.includes(' · bot +')) ? ` (de otro bot: *${p}entregado 1234:N*, con los 4 últimos dígitos del bot)` : ''}`)
      break
    }

    case 'entregado': {
      // .entregado N (de este número) · .entregado 2215:N (de otro número del servidor, por sus 4 últimos dígitos)
      const mm = /^(\d{4}):(\d+)$/.exec(args[0] || '')
      let dueno = bot, idp = args[0]
      if (mm) {
        dueno = esSuper ? [...g.bots.values()].find(b => String(b.numero).endsWith(mm[1])) : null
        idp = mm[2]
        if (!dueno) { await r(`⚠️ No encontré un bot que termine en ${mm[1]}.`); break }
      }
      idp = String(idp || '').replace(/^[#nN]+/, '')
      const ps = dueno.db.autoIA?.pedidos || []
      const x = ps.find(y => String(y.id) === String(idp))
      const tw = !x && (dueno.db.tienda?.pend || []).find(y => String(y.num) === idp)
      if (tw) {
        const c = mm ? mm[1] + ':' + idp : idp
        if (tw.estado === 'esperando') { await r(`🏪 El *#${idp}* es una compra de la *tienda web* esperando pago (${tw.nombre} · $${tw.exacto || tw.total} · ref *${tw.ref}*).\n\n• *Si ya te pagó:* entra a tu web → Panel → 💸 *Recargas* y aprueba la de la ref *${tw.ref}*. La tienda se lo entrega sola y le avisa.\n• *Si se lo mandas tú a mano:* primero *${p}cancelar ${c}* y ya que se lo mandes *${p}entregado ${c}*.`); break }
        if (tw.estado === 'aprobar') { await r(`📲 El *#${idp}* ya está pagado y espera tu OK en *Telegram* («✅ Entregar»). Si prefieres hacerlo tú: *${p}cancelar ${c}* y luego *${p}entregado ${c}*.`); break }
        await r(`ℹ️ El *#${idp}* de la tienda está como *${tw.estado}*.`); break
      }
      if (!x) { await r(`⚠️ Uso: *${p}entregado N* (el número del pedido). Ver pendientes: *${p}pedidos*`); break }
      x.estado = 'entregado'; x.entregado = Date.now(); dueno.guardar()
      dueno.tienda?.gateSet(x.gate, 'ok')
      const msj = args.slice(1).join(' ').trim() || '¡Listo! Tu pedido ya fue entregado ✅ Gracias por tu compra, aquí estamos para lo que necesites 🙌'
      try { await dueno.responder(x.jid || `${x.cliente}@s.whatsapp.net`, { text: msj }); await r(`✅ Pedido *#${x.id}*${dueno !== bot ? ` (bot +${dueno.numero})` : ''} entregado y le avisé al cliente +${x.cliente}.`) } catch (e) { await r(`✅ Marcado como entregado, pero no pude avisarle al cliente: ${e?.message || e}`) }
      break
    }

    case 'cancelar': {
      // .cancelar N · .cancelar #N · .cancelar 2215:N → el pedido ya no lo hace el bot: lo haces tú, y al cliente se le dice que está en proceso
      const a = String(args[0] || '').replace(/^#/, ''), mm = /^(\d{4}):(\d+)$/.exec(a)
      let dueno = bot, idp = a
      if (mm) { dueno = esSuper ? [...g.bots.values()].find(b => String(b.numero).endsWith(mm[1])) : null; idp = mm[2]; if (!dueno) { await r(`⚠️ No encontré un bot que termine en ${mm[1]}.`); break } }
      if (!/^\d+$/.test(idp)) { await r(`⚠️ Uso: *${p}cancelar N* (el número que sale en *${p}pedidos*)`); break }
      const ps = dueno.db.autoIA?.pedidos || [], tp = dueno.db.tienda?.pend || []
      const t = tp.find(y => String(y.num) === idp && ['esperando', 'aprobar'].includes(y.estado))
      const x = ps.find(y => String(y.id) === idp)
      if (!t && !x) { await r(`⚠️ No encontré el pedido *#${idp}*. Míralos con *${p}pedidos*`); break }
      if (!t && x.estado === 'entregado') { await r(`ℹ️ El pedido *#${idp}* ya estaba entregado.`); break }
      let quien, antes = t && t.estado
      if (t) { dueno.tienda?.gateSet(t.gate, 'no'); dueno.tienda.aManual(t); quien = t.cli } else { x.estado = 'enproceso'; dueno.guardar(); quien = x.cliente }
      const y = ps.find(z => String(z.id) === idp) || (dueno.db.autoIA?.pedidos || []).find(z => String(z.id) === idp)
      // Compra de la tienda que pasa a tus manos: te llega a Telegram con «✅ Ya lo entregué»
      if (t && y && !y.gate && dueno.tienda?.activa) { try { y.gate = await dueno.tienda.gate('manual', y.cliente, y.prod, y.monto, `${y.datos} · lo haces tú`); dueno.guardar() } catch {} }
      try { await dueno.responder((y && y.jid) || `${String(quien).replace(/^52(\d{10})$/, '521$1')}@s.whatsapp.net`, { text: 'Pedido en proceso, espere un momento por favor 🙏' }) } catch {}
      await r(`🔵 Pedido *#${idp}* pasa a tus manos${dueno !== bot ? ` (bot +${dueno.numero})` : ''}.\n• El bot ya no lo entrega solo.\n• Al cliente +${quien} le dije: _Pedido en proceso, espere un momento por favor_\n\nCuando se lo mandes: *${p}entregado ${mm ? mm[1] + ':' : ''}${idp}* (o el botón «Ya lo entregué» en Telegram).${antes === 'esperando' ? `\n⚠️ Todavía no había pagado. Si su pago (ref ${t.ref}) se confirma en la tienda, le queda como saldo a su favor.` : antes === 'aprobar' ? '\n💰 Ya había pagado: el dinero está como saldo en su cuenta de la tienda.' : ''}`)
      break
    }

    case 'aprobar': {
      // .aprobar on/off → pedir tu OK en Telegram antes de cada entrega
      if (!bot.tienda?.cfg) { await r(`⚠️ Primero conecta la tienda con *${p}llave_tienda_spam*`); break }
      const a = (args[0] || '').toLowerCase()
      if (a === 'on' || a === 'off') { bot.tienda.cfg.aprobar = a === 'on'; bot.guardar() }
      await r(`📲 Aprobar entregas en Telegram: *${bot.tienda.aprobarOn() ? 'PRENDIDO ✅' : 'APAGADO'}*\n${bot.tienda.aprobarOn() ? 'Antes de mandar algo, te llega a tu Telegram de la tienda con «✅ Entregar» / «✋ Lo hago yo». Mientras, al cliente se le dice: _Pedido en proceso, espere un momento por favor_.' : 'El bot entrega solo en cuanto se confirma el pago.'}\n\n*${p}aprobar on* · *${p}aprobar off*`)
      break
    }

    case 'avisame': case 'avísame': case 'reporte': {
      const yo = m.key.fromMe ? bot.jidPropio : (m.key.participantAlt || m.key.remoteJidAlt || m.key.participant || m.key.remoteJid)
      if (!yo || /@g\.us$/.test(yo)) { await r('⚠️ No pude saber tu número. Escríbele *' + p + 'avisame* al bot por privado.'); break }
      db.avisame = db.avisame || []
      const a0 = (args[0] || '').toLowerCase()
      const ya = db.avisame.includes(yo)
      const activar = a0 === 'on' ? true : a0 === 'off' ? false : !ya
      db.avisame = db.avisame.filter(j => j !== yo); if (activar) db.avisame.push(yo)
      bot.guardar()
      await r(activar
        ? `🔔 *Listo.* Cada que termine una ronda te llega un reporte *con gráfica*: envíos, éxitos, fallos, omitidos, duración, próxima ronda y cómo va el día.\n\nPara quitarlo: *${p}avisame off*`
        : `🔕 Ya no te llegan los reportes de cada ronda.\nPara activarlo: *${p}avisame*`)
      break
    }
    case 'simultaneo': case 'simultáneo': case 'paralelo': {
      const v = (args[0] || '').toLowerCase()
      if (!['on', 'off'].includes(v)) { await r(`🚀 Envío simultáneo: *${db.simultaneo === false ? 'OFF (en cola, un slot a la vez)' : 'ON (todos los slots al mismo tiempo)'}*\nUso: *${p}simultaneo on* / *${p}simultaneo off*`); break }
      db.simultaneo = v === 'on'; bot.guardar()
      await r(v === 'on' ? '🚀 Listo: los slots ahora salen *al mismo tiempo*, sin esperar en cola.\n⚠️ Son más mensajes por minuto: si el número es nuevo, usa intervalos largos.' : '⏳ Listo: los slots vuelven a salir *en cola*, uno a la vez.')
      break
    }
    case 'antiban': {
      const ab = db.antiBan
      const a = (args[0] || '').toLowerCase()
      if (a === 'tope') {
        const v = +args[1]; if (!(v >= 0)) { await r(`⚠️ *${p}antiban tope 107* (0 = sin tope)`); break }
        ab.maxEnviosGrupoDia = v
      } else if (a === 'jitter') {
        const v = +args[1]; if (!(v >= 0 && v <= 50)) { await r('⚠️ Jitter entre 0 y 50 %'); break }
        ab.jitterPct = v
      } else if (a === 'escribir') {
        ab.simularEscritura = args[1] !== 'off'
      } else if (a) {
        const mn = +args[0]; const mx = +(args[1] || args[0])
        if (!(mn >= 3 && mx >= mn && mx <= 600)) { await r(`⚠️ *${p}antiban 8 20* (segundos entre grupos, mínimo 3)`); break }
        ab.delayMinSeg = mn; ab.delayMaxSeg = mx
      }
      bot.guardar()
      await r(`🛡️ *ANTI-BAN*\n⏳ Pausa entre grupos: *${ab.delayMinSeg}–${ab.delayMaxSeg}s*\n🎲 Variación del intervalo: *±${ab.jitterPct}%*\n⛔ Tope por grupo: *${ab.maxEnviosGrupoDia || '∞'}/día*\n⌨️ Simular escritura: *${ab.simularEscritura ? 'ON' : 'OFF'}*`)
      break
    }

    /* ── Diseño ── */
    case 'setbotname': {
      if (!resto) { await r(`⚠️ *${p}setbotname Mi Bot*`); break }
      db.botName = resto.slice(0, 40); bot.guardar()
      await r(`✏️ Nombre: *${db.botName}*`)
      break
    }

    case 'setbotimg': {
      if (/^off$/i.test(resto)) { db.botImg = null; bot.guardar(); await r('🖼️ Imagen del menú quitada.'); break }
      const q = citadoDe(m)
      const c = q && desenvolver(q.message)
      if (!c?.imageMessage) { await r(`⚠️ Responde a una *foto* con *${p}setbotimg* (o *${p}setbotimg off*)`); break }
      try {
        const a = await capturarAnuncio(q, ctx, bot, 'botimg')
        db.botImg = a.archivo; bot.guardar()
        await r('🖼️ Imagen del menú actualizada.')
      } catch (e) { await r(`❌ ${e.message}`) }
      break
    }

    case 'spamestilo': case 'slotestilo': case 'estilo': {
      const n = +args[0]
      if (!ESTILOS[n]) {
        await r('🎨 *ESTILOS*\n' + Object.entries(ESTILOS).map(([k, v]) => `${k}. ${v.nombre}${+k === db.estilo ? ' ✅' : ''}`).join('\n') + `\n\nUsa *${p}spamestilo 3*`)
        break
      }
      db.estilo = n; bot.guardar()
      await r(`🎨 Estilo *${n} · ${ESTILOS[n].nombre}*. Así se verá:\n\n` + aplicarEstilo('Tu anuncio aparecerá aquí ✨', db))
      break
    }

    case 'setemojispam': case 'setemojislot': case 'setemoji': {
      if (!args[0]) { await r(`⚠️ *${p}setemojispam 🔥*`); break }
      db.emojiSlot = args[0].slice(0, 8); bot.guardar()
      await r(`${db.emojiSlot} Emoji actualizado.`)
      break
    }

    case 'setprefijo': {
      const np = args[0]
      if (!np || np.length > 2 || /[a-z0-9]/i.test(np)) { await r('⚠️ Usa un símbolo: *.setprefijo !*'); break }
      db.prefijo = np; bot.guardar()
      await r(`🔣 Nuevo prefijo: *${np}* → ej. *${np}menu*`)
      break
    }

    case 'backup': {
      bot.guardarYa()
      await bot.enviar(chat, { document: fs.readFileSync(bot.dbFile), mimetype: 'application/json', fileName: `backup-${bot.numero}-${new Date().toISOString().slice(0, 10)}.json`, caption: '💾 Respaldo de configuración de este número (sin archivos multimedia).' })
      break
    }

    default: return false
  }
  return true
}
