// Canal de WhatsApp arriba de cada respuesta del bot (sin mostrar el link y sin "Reenviado").
/** Estilos de tarjeta chica: 1 clásica · 2 ubicación · 3 anuncio · 4 fuego · 5 check · 6 novedades */
export const ESTILOS_CANAL = { 1: 'Clásica', 2: 'Ubicación 📍', 3: 'Con etiqueta «Anuncio»', 4: 'Fuego 🔥', 5: 'Con ✅', 6: 'Novedades 📢' }
export function aplicarEstiloCanal (c) {
  const t = c.titulo || c.nombre || 'Canal'; const x = c.texto || ''
  const base = x || 'Toca para ver el canal'
  switch (c.estilo === undefined || c.estilo === null ? 5 : +c.estilo) { // por defecto: estilo 5 (con ✅)
    case 2: return { titulo: t, texto: '📍 ' + base, anuncio: false }
    case 3: return { titulo: t, texto: base, anuncio: true }
    case 4: return { titulo: `🔥 ${t} 🔥`, texto: base, anuncio: false }
    case 5: return { titulo: `${t} ✅`, texto: base, anuncio: false }
    case 6: return { titulo: t, texto: '📢 ' + (x || 'Novedades y ofertas'), anuncio: false }
    default: return { titulo: t, texto: base, anuncio: false }
  }
}
export function conCanal (contenido, canal) {
  if (!canal?.jid && !canal?.url) return contenido
  if (contenido.delete || contenido.react || contenido.sticker || contenido.poll || contenido.forward) return contenido
  const ctx = { ...(contenido.contextInfo || {}) }
  if ((canal.modo === 'tarjeta' || canal.modo === 'grande' || !canal.jid) && canal.url) {
    const E = aplicarEstiloCanal(canal)
    ctx.externalAdReply = { title: E.titulo, body: E.texto, mediaType: 1, sourceUrl: canal.url, showAdAttribution: E.anuncio, renderLargerThumbnail: canal.modo === 'grande', ...(canal.thumb ? { thumbnail: canal.thumb } : {}) }
  } else {
    ctx.isForwarded = true; ctx.forwardingScore = 1
    ctx.forwardedNewsletterMessageInfo = { newsletterJid: canal.jid, newsletterName: canal.nombre || 'Canal', serverMessageId: 100 }
  }
  return { ...contenido, contextInfo: ctx }
}
/** Anuncios a grupos: WhatsApp ya no muestra la tarjeta (externalAdReply) a los demás, solo al que la manda.
 *  Por eso en los grupos: canal con id → encabezado «Reenviado de canal · Ver canal» (lo ven todos);
 *  grupo o canal sin id → línea con el link al final del texto (WhatsApp lo vuelve tocable para todos). */
export function canalParaGrupos (contenido, canal) {
  if (!canal?.jid && !canal?.url) return contenido
  if (contenido.delete || contenido.react || contenido.sticker || contenido.poll || contenido.forward || contenido.audio) return contenido
  if (canal.jid && canal.modo !== 'link') return conCanal(contenido, { ...canal, modo: 'encabezado' })
  if (!canal.url) return contenido
  const esGrupo = /chat\.whatsapp\.com/.test(canal.url)
  const nombre = canal.titulo || canal.nombre || (esGrupo ? 'Grupo' : 'Canal')
  const linea = `\n\n${esGrupo ? '👥' : '📣'} *${nombre}*\n${canal.url}`
  // Texto: WhatsApp dibuja la tarjeta «Invitación al chat en grupo · Unirme al grupo» (o la del canal) a partir del link escrito
  if (typeof contenido.text === 'string') {
    return {
      ...contenido,
      text: contenido.text + linea,
      linkPreview: { 'canonical-url': canal.url, 'matched-text': canal.url, title: nombre, description: esGrupo ? 'Invitación al chat en grupo' : 'Canal de WhatsApp', ...(canal.thumb ? { jpegThumbnail: canal.thumb } : {}) }
    }
  }
  if ('caption' in contenido || contenido.image || contenido.video || contenido.document) return { ...contenido, caption: (contenido.caption || '') + linea }
  return contenido
}
export const codigoCanal = (t = '') => /whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i.exec(t)?.[1] || null
export const codigoGrupo = (t = '') => /chat\.whatsapp\.com\/([A-Za-z0-9]+)/i.exec(t)?.[1] || null

/** Canal fijo del creador: sale arriba del menú en todos los bots, estilo «Reenviado de canal» + botón Ver canal (sin link escrito) */
export const CANAL_FIJO_URL = 'https://whatsapp.com/channel/0029Vb97SP5KWEKizr4zEx3K'
let _fijo = null; let _fijoFallo = 0; let _fijoError = ''; let _thumb
export const estadoCanalFijo = () => ({ ok: !!_fijo, jid: _fijo?.jid || null, error: _fijoError })
import fs from 'fs'
import path from 'path'
const FIJO_FILE = 'canal-fijo.json'
export function guardarJidCanal (jid, nombre = 'ACTUALIZACIÓN BOTS') {
  if (!jid) { try { fs.rmSync(FIJO_FILE, { force: true }) } catch {} ; _fijo = null; return }
  try { fs.writeFileSync(FIJO_FILE, JSON.stringify({ jid, nombre })) } catch (e) { console.log('⚠️ [canal] no pude guardar canal-fijo.json:', e.message) }
  _fijo = { jid, nombre, url: CANAL_FIJO_URL, modo: 'encabezado' }
}
export async function canalFijo (sock) {
  if (_fijo) return _fijo
  try { const o = JSON.parse(fs.readFileSync(FIJO_FILE, 'utf8')); if (/@newsletter$/.test(o.jid || '')) { _fijo = { jid: o.jid, nombre: o.nombre || 'ACTUALIZACIÓN BOTS', url: CANAL_FIJO_URL, modo: 'encabezado' }; return _fijo } } catch {}
  if (_thumb === undefined) { try { _thumb = await (await import('./graficos.js')).miniaturaCanal('C') } catch { _thumb = null } }
  const tarjeta = { jid: null, nombre: 'ACTUALIZACIÓN BOTS', url: CANAL_FIJO_URL, modo: 'tarjeta', thumb: _thumb || undefined } // respaldo si no se puede leer el canal
  if (!sock || Date.now() - _fijoFallo < 15_000) return tarjeta
  try {
    const info = await Promise.race([sock.newsletterMetadata('invite', codigoCanal(CANAL_FIJO_URL)), new Promise((_, no) => setTimeout(() => no(new Error('tarda')), 8000))])
    if (!info?.id) throw new Error('sin id')
    _fijo = { jid: info.id, nombre: info.name || info.thread_metadata?.name?.text || 'ACTUALIZACIÓN BOTS', url: CANAL_FIJO_URL, modo: 'encabezado' }
    return _fijo
  } catch (e) { _fijoFallo = Date.now(); _fijoError = String(e?.message || e).slice(0, 120); console.log('[canal] no pude leer el canal fijo: ' + _fijoError); return tarjeta }
}

/** Busca la foto de un canal en lo que devuelve newsletterMetadata (cambia según la versión de Baileys) */
export function urlFotoCanal (info) {
  const cands = [info?.picture, info?.preview, info?.thread_metadata?.picture, info?.thread_metadata?.preview, info?.image]
  for (const c of cands) {
    if (!c) continue
    if (typeof c === 'string') return /^https?:/.test(c) ? c : (c.startsWith('/') ? 'https://mmg.whatsapp.net' + c : null)
    const u = c.url || c.directPath || c.direct_path
    if (u) return /^https?:/.test(u) ? u : 'https://mmg.whatsapp.net' + u
  }
  return null
}

/** Descarga una foto y la deja como miniatura 300×300 jpg. Devuelve la ruta o null */
export async function guardarMiniatura (url, destino) {
  if (!url) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!r.ok) return null
    const buf = Buffer.from(await r.arrayBuffer())
    fs.mkdirSync(path.dirname(destino), { recursive: true })
    try {
      const sharp = (await import('sharp')).default
      await sharp(buf).resize(300, 300, { fit: 'cover' }).jpeg({ quality: 75 }).toFile(destino)
    } catch { fs.writeFileSync(destino, buf) }
    return destino
  } catch { return null }
}

/** Respuestas del bot: canal → encabezado «Reenviado de canal · Ver canal»; grupo → sin nada (la tarjeta no la entrega WhatsApp). */
export function canalParaRespuesta (contenido, canal, jid) { // eslint-disable-line no-unused-vars
  // Probado: WhatsApp tampoco entrega en privado los mensajes con tarjeta (externalAdReply). Nunca se usa.
  if (!canal) return contenido
  if (canal.jid && canal.modo !== 'link') return conCanal(contenido, { ...canal, modo: 'encabezado' })
  return contenido
}
