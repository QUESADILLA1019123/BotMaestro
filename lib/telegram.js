// 📨 AVISOS POR TELEGRAM para los dueños de cada bot
//
//  • Necesita UN bot de Telegram tuyo (se crea en @BotFather → /newbot → te da un token).
//    El token se pone en el panel maestro (pestaña Servidores → Avisos por Telegram) o en telegram.txt.
//  • El cliente pone su @ en el panel y toca «Abrir en Telegram» → Start. Desde ahí le llegan los avisos:
//    bot desconectado (con el enlace para vincularlo), vencimiento, baneo (con su número de respaldo) y salud del número.
//  • Solo el servidor maestro escucha a Telegram; los demás servidores solo mandan avisos con el mismo token.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const FILE = path.resolve('telegram.json')
let estado = cargar()
let corriendo = false
let enlazador = null // (codigo, chatId, usuario) → Promise<{ ok, numero }> — lo pone el panel web

function cargar () {
  let e = {}
  try { e = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
  if (!e.token) { try { e.token = fs.readFileSync(path.resolve('telegram.txt'), 'utf8').trim() } catch {} }
  e.pend ||= {} // código → { srv, numero, usuario, t }
  e.offset ||= 0
  return e
}
const guardar = () => { try { fs.writeFileSync(FILE, JSON.stringify(estado)) } catch {} }

export const tgToken = () => (process.env.TG_TOKEN || estado.token || '').trim()
export function tgGuardarToken (t) { estado.token = String(t || '').trim(); estado.botUser = ''; guardar() }
export const tgBotUser = () => estado.botUser || ''
export function tgSoloEnviar (v) { estado.soloEnviar = !!v; guardar() }

async function tg (metodo, datos, timeout = 15_000) {
  const t = tgToken(); if (!t) throw new Error('Falta el token del bot de Telegram')
  const r = await fetch(`https://api.telegram.org/bot${t}/${metodo}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos || {}), signal: AbortSignal.timeout(timeout) })
  const j = await r.json().catch(() => ({}))
  if (!j.ok) throw Object.assign(new Error(j.description || 'Telegram HTTP ' + r.status), { codigo: j.error_code })
  return j.result
}

/** Revisa el token y guarda el @ del bot (para armar el enlace t.me/…) */
export async function tgProbar () {
  const me = await tg('getMe')
  estado.botUser = me.username || ''; guardar()
  return estado.botUser
}

/** Manda un aviso a un chat de Telegram. Nunca truena: regresa true/false */
export async function tgAviso (chatId, texto, boton) {
  if (!chatId || !tgToken()) return false
  try {
    await tg('sendMessage', { chat_id: chatId, text: String(texto).slice(0, 4000), disable_web_page_preview: true, ...(boton?.url ? { reply_markup: { inline_keyboard: [[{ text: boton.texto || 'Abrir', url: boton.url }]] } } : {}) })
    return true
  } catch (e) { console.log('📨 Telegram: ' + (e?.message || e)); return false }
}

/** El cliente puso su @ en el panel: se crea un código para el enlace t.me/TuBot?start=CODIGO */
export function tgNuevoCodigo (srv, numero, usuario) {
  const ahora = Date.now()
  for (const [k, v] of Object.entries(estado.pend)) if (ahora - v.t > 2 * 86400_000) delete estado.pend[k]
  const codigo = 'b' + crypto.randomBytes(9).toString('hex')
  estado.pend[codigo] = { srv, numero, usuario: String(usuario || '').replace(/^@/, '').toLowerCase(), t: ahora }
  guardar()
  return codigo
}
export const tgPendiente = codigo => estado.pend[codigo] || null
export function tgUsarCodigo (codigo) { delete estado.pend[codigo]; guardar() }
export function tgEnlazador (f) { enlazador = f }

/** Escucha /start CODIGO (solo en el servidor maestro, cuando hay token) */
export function tgEscuchar () {
  if (corriendo || estado.soloEnviar) return
  corriendo = true
  ;(async () => {
    let espera = 5000
    while (corriendo) {
      if (!tgToken()) { await new Promise(r => setTimeout(r, 30_000)); continue }
      try {
        if (!estado.botUser) await tgProbar().catch(() => {})
        const ups = await tg('getUpdates', { offset: estado.offset, timeout: 50, allowed_updates: ['message'] }, 65_000)
        espera = 5000
        for (const u of ups) {
          estado.offset = u.update_id + 1
          const m = u.message; if (!m?.text || m.chat?.type !== 'private') continue
          const usuario = String(m.from?.username || '').toLowerCase()
          const cod = (m.text.match(/^\/start\s+(\S+)/) || [])[1]
          if (!cod) { await tgAviso(m.chat.id, '👋 Hola. Aquí te aviso de tu bot de WhatsApp.\n\nPara activar los avisos entra a tu panel, pon tu @ de Telegram y toca «Abrir en Telegram».'); continue }
          const p = tgPendiente(cod)
          if (!p) { await tgAviso(m.chat.id, '⚠️ Ese enlace ya no sirve. Vuelve a pedirlo desde tu panel.'); continue }
          if (p.usuario && usuario && p.usuario !== usuario) { await tgAviso(m.chat.id, `⚠️ Ese enlace es para @${p.usuario}. Entra desde esa cuenta de Telegram o corrige tu @ en el panel.`); continue }
          let r = { ok: false }
          try { r = enlazador ? await enlazador(p, m.chat.id, usuario) : { ok: false } } catch (e) { console.log('📨 Telegram enlace: ' + (e?.message || e)) }
          if (r.ok) { tgUsarCodigo(cod); await tgAviso(m.chat.id, `✅ Listo. Te avisaré aquí de tu bot +${p.numero}:\n• si se desconecta (con el enlace para vincularlo)\n• cuando esté por vencer\n• si WhatsApp lo restringe o lo banea\n• si su salud baja\n\nPara dejar de recibir avisos, borra tu @ en el panel.`) }
          else await tgAviso(m.chat.id, '⚠️ No pude activar los avisos ahora (el servidor de tu bot no responde). Intenta en unos minutos.')
        }
        guardar()
      } catch (e) {
        if (e?.codigo === 409) console.log('📨 Telegram: otro programa está leyendo este bot (¿tiene webhook?). Usa un bot de Telegram SOLO para el Maestro.')
        else if (e?.codigo === 401) console.log('📨 Telegram: el token no es válido.')
        await new Promise(r => setTimeout(r, espera)); espera = Math.min(espera * 2, 120_000)
      }
    }
  })()
}
