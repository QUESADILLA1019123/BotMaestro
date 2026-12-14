// 🌐 PANEL WEB — vincular / re-vincular bots desde el navegador (sin dependencias extra)
//
//  • Maestro: http://TU-HOST:PUERTO/            (clave del panel: ve y maneja TODOS los servidores)
//  • Cliente con cuenta propia: misma dirección, con SU contraseña (solo ve los bots que le asignes)
//  • Cliente: http://TU-HOST:PUERTO/c/<token>   (enlace privado de UN solo bot ya registrado)
//
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { VERSION } from './version.js'
import { tiempoValido } from './bot.js'
import config from '../config.js'
import { fmtDur } from './utils.js'
import { ESTILOS, aplicarEstilo } from './estilos.js'
import { claveIA, guardarClaveIA, serieDias } from './extras.js'
import { tgToken, tgGuardarToken, tgProbar, tgBotUser, tgNuevoCodigo, tgEnlazador, tgEscuchar, tgSoloEnviar } from './telegram.js'

const FILE = path.resolve('panel.json')
const CODIGO_VIGENCIA_S = 170 // el código de vinculación deja de mostrarse pasado este tiempo
const SESION_H = 12

/* ───────────── ajustes persistentes (clave, secreto, enlaces de clientes) ───────────── */
const aleatorio = (n, abc = 'abcdefghjkmnpqrstuvwxyz23456789') =>
  Array.from(crypto.randomBytes(n), b => abc[b % abc.length]).join('')

function cargarAjustes () {
  let a = {}
  try { a = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
  let cambio = false
  if (!a.secreto) { a.secreto = crypto.randomBytes(32).toString('hex'); cambio = true }
  if (!a.tokens) { a.tokens = {}; cambio = true }
  if (!Array.isArray(a.servidores)) { a.servidores = []; cambio = true }
  if (!Array.isArray(a.clientes)) { a.clientes = []; cambio = true }
  const env = (process.env.PANEL_CLAVE || config.panelClave || '').trim()
  if (env) a.claveEnv = env
  else if (!a.clave) { a.clave = aleatorio(10); cambio = true }
  if (cambio) guardarAjustes(a)
  return a
}
function guardarAjustes (a) { try { const { claveEnv, ...resto } = a; fs.writeFileSync(FILE, JSON.stringify(resto, null, 2)) } catch (e) { console.log('⚠️ [web] no pude guardar panel.json:', e.message) } }

const igual = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest()
  const y = crypto.createHash('sha256').update(String(b)).digest()
  return crypto.timingSafeEqual(x, y)
}

/* ───────────── utilidades HTTP ───────────── */
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)) }
const pagina = (res, code, html) => {
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer'
  })
  res.end(html)
}
const leerJson = (req, max = 60_000) => new Promise(resolve => {
  let s = ''
  req.on('data', c => { s += c; if (s.length > max) { req.destroy(); resolve({}) } })
  req.on('end', () => { try { resolve(JSON.parse(s || '{}')) } catch { resolve({}) } })
  req.on('error', () => resolve({}))
})
const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, v.join('=')]))
const ipDe = req => String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '?').split(',')[0].trim()
const esHttps = req => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'

/** Límite sencillo por clave: máx. `max` eventos en `ventanaMs` */
const cubetas = new Map()
function limitar (clave, max, ventanaMs) {
  const ahora = Date.now()
  const l = (cubetas.get(clave) || []).filter(t => ahora - t < ventanaMs)
  if (l.length >= max) { cubetas.set(clave, l); return false }
  l.push(ahora); cubetas.set(clave, l)
  if (cubetas.size > 2000) cubetas.delete(cubetas.keys().next().value)
  return true
}

/* ───────────── guía para montar un hosting nuevo ─────────────
   Se escribe sola en la raíz de cada servidor (GUIA-NUEVO-BOT.md) al arrancar,
   así viaja con "Actualizar todos los servidores" sin subir nada a mano. */
export function textoGuiaHosting (puerto) {
  const P = puerto || 'PUERTO'
  return `# 📘 GUÍA: MONTAR UN BOT NUEVO EN UN HOSTING

(Este archivo lo crea el bot solo cada vez que arranca. Si lo editas, se vuelve a escribir.)
Este servidor usa el puerto: ${P}

## 1. Crear el servidor (Cafirexos)
1. Crea un servidor nuevo de **Node.js 20 o superior**.
2. En **Archivos** sube el ZIP del bot y dale **Descomprimir**.
   index.js, config.js, package.json y la carpeta lib deben quedar SUELTOS en la raíz.
3. En **Startup** revisa que el archivo principal sea **index.js**.
4. Dale **Iniciar** (la primera vez tarda 1-2 min instalando).

## 2. Anotar puerto y clave
En la consola busca:
   🌐 PANEL WEB listo → puerto ${P}
   Clave: xxxxxxxxxx
Anota los dos. La clave es la del panel de ESTE servidor.

## 3. Ponerle subdominio (Cloudflare) — un túnel POR hosting
1. dash.cloudflare.com → Zero Trust → Networks → Tunnels → **Create a tunnel** → Cloudflared.
2. Nombre: el del hosting (ej. vmcshop). Guardar.
3. Copia el comando de instalación (trae un texto largo que empieza con **eyJ…**).
4. En Archivos del hosting crea **tunel.txt** en la raíz, pega el comando o solo el eyJ…, guarda y **Reinicia**.
5. En la consola debe salir: 🌐 [túnel] Conectado a Cloudflare ✅
6. En ESE túnel → **Published application routes / Public hostname** → Add:
   - Subdomain: el que quieras (ej. bots22)
   - Domain: clandesshop.com
   - Path: vacío
   - Service URL: **http://localhost:${P}**   (http, NO https)
7. Add route.

⚠️ No agregues la ruta en el túnel de otro hosting: te mandaría al servidor equivocado.

## 4. Conectarlo al panel maestro
En tu panel maestro → ➕ Conectar otro servidor:
- Nombre: el que quieras
- Dirección: **https://bots22.clandesshop.com**   (SIN :${P} al final)
- Clave: la del paso 2
- Conectar servidor

Sin túnel también sirve: http://IP-DEL-HOSTING:${P} (la IP sale en la pestaña Network del hosting).

Al conectarlo, el panel maestro le pasa solo la clave de la IA (Gemini): no hay que poner .iakey.

## 5. Vincular el número de WhatsApp
- Desde el panel (➕ número) o por WhatsApp desde otro bot: **.addbot 521XXXXXXXXXX 1m**
- Te sale un código de 8 caracteres → en el teléfono del bot:
  WhatsApp → Dispositivos vinculados → Vincular con número de teléfono.
- Si WhatsApp rechaza el código, prueba el número sin el 1 después del 52.

## 6. Primer anuncio
   .setspam 1        (respondiendo a la foto/video/texto)
   .tiempospam 1 4h
   .probarspam 1
   .grupospam 1 todo   (o .listagrupos y eliges)
   .iniciar 1

## Si algo falla al conectar en el panel maestro
- "No encuentro esa dirección" → el subdominio no existe: falta la ruta del paso 3.6 o está mal escrito.
- "Conexión rechazada" → servidor apagado o puerto incorrecto (revisa el paso 2).
- "No responde (tiempo agotado)" → el túnel no está conectado (revisa tunel.txt y reinicia).
- "La clave de ese servidor no es correcta" → copia otra vez la Clave de la consola de ESE servidor.
- "Bloqueó el acceso por muchos intentos" → espera 10 minutos.
- HTTP 502 / 1033 de Cloudflare → la ruta apunta a otro puerto o usaste https:// en Service URL.

## Al actualizar
- Lo normal: desde el panel maestro → 💼 Mi negocio → «Actualizar todos los servidores».
- NO sobrescribas config.js, panel.json, tunel.txt ni la carpeta bots/.

## Para no perder números
- Intervalos de 2 h o más, tope de 107 envíos por grupo al día (ajústalo con .antiban tope).
- Números dedicados al bot, no personales.
`
}

function escribirGuiaHosting (puerto) {
  try { fs.writeFileSync(path.resolve('GUIA-NUEVO-BOT.md'), textoGuiaHosting(puerto)) } catch (e) { console.log('⚠️ [web] no pude escribir la guía:', e.message) }
}

/* ───────────── servidor ───────────── */
export function iniciarWeb (gestor) {
  if (String(process.env.PANEL || '').toLowerCase() === 'off' || config.panel === false) return
  const puerto = Number(process.env.SERVER_PORT || process.env.PANEL_PORT || process.env.PORT || config.panelPuerto)
  if (!puerto) { console.log('ℹ️ [web] Panel web desactivado: no hay puerto (define PANEL_PORT o usa el puerto del hosting).'); return }

  let ajustes = cargarAjustes()
  const clave = () => ajustes.claveEnv || ajustes.clave
  globalThis.__clavepanel = clave
  const ocupados = new Set() // números con una operación en curso

  const firmar = exp => crypto.createHmac('sha256', ajustes.secreto).update(String(exp)).digest('hex')
  const crearSesion = () => { const exp = Date.now() + SESION_H * 3600_000; return `${exp}.${firmar(exp)}` }
  const esAdmin = req => {
    const [exp, firma] = String(cookies(req).mp || '').split('.')
    return !!(exp && firma && Number(exp) > Date.now() && igual(firma, firmar(exp)))
  }
  const tokenDe = numero => ajustes.tokens[numero] || null
  const numeroDeToken = t => Object.keys(ajustes.tokens).find(n => igual(ajustes.tokens[n], t)) || null
  const PANEL_URL = String(process.env.PANEL_URL || config.panelUrl || '').trim().replace(/\/+$/, '')
  const base = req => PANEL_URL || `${esHttps(req) ? 'https' : 'http'}://${req.headers.host}`

  /* ----- vista de un bot ----- */
  const vista = b => {
    const cw = b.codigoWeb
    const edad = cw ? Math.floor((Date.now() - cw.ts) / 1000) : null
    const activos = Object.values(b.db.slots).filter(s => s.activo && s.mensaje).length
    return {
      numero: b.numero,
      nombre: b.db.botName,
      estado: b.estadoTxt,
      cierre: b.ultimoCierre ? { titulo: b.ultimoCierre.titulo, txt: b.ultimoCierre.txt, code: b.ultimoCierre.code ?? null, hace: fmtDur(Date.now() - b.ultimoCierre.fecha) } : null,
      conectado: !!b.conectado,
      detenido: !!b.detenido,
      uptime: b.conectado ? fmtDur(Date.now() - b.inicio) : null,
      grupos: b.grupos.length,
      slots: activos,
      enviados: b.db.stats?.total || 0,
      codigo: cw && edad <= CODIGO_VIGENCIA_S && !b.conectado ? { texto: cw.codigo, edad } : null,
      error: b.errorWeb || null,
      ocupado: ocupados.has(b.numero),
      tieneEnlace: !!tokenDe(b.numero),
      owners: (b.db.owners || []).map(o => String(o).replace(/\D/g, '')),
      vence: b.db.vence || 0,
      precio: b.db.precio || 0,
      plan: b.db.plan || '',
      venceTxt: b.txtVence(),
      dias: b.diasRestantes(),
      vencido: b.vencido(),
      saludNum: b.conectado ? b.saludNumero() : null,
      serie: serieDias(b.db, 14),
      respaldo: b.db.respaldo || '',
      baneo: b.db.baneo || null,
      tg: { usuario: b.db.tg?.usuario || '', ok: !!b.db.tg?.chat },
      limite: b.limiteSlots,
      pagado30: b.cobradoMes(),
      envios30: (() => { const d = b.db.stats.dias || {}; const ks = Object.keys(d).sort().slice(-30); return ks.reduce((a, k) => a + (d[k].ok || 0), 0) })(),
      enviosTotal: b.db.stats.total || 0,
      riesgo: b.enRiesgo(),
      salud: {
        evento: b.conectado ? Math.round((Date.now() - Math.max(b.ultimoEvento || 0, b.inicio || 0)) / 1000) : null,
        omitidos: b.omitidos || 0,
        sinDescifrar: b.sinDescifrar || 0,
        muertos: b.gruposMuertos().length,
        hoyOk: b.statsDia().hoyOk,
        hoyFail: b.statsDia().hoyFail
      }
    }
  }

  /* ----- acciones ----- */
  async function lanzar (numero, { revincular = false } = {}) {
    if (ocupados.has(numero)) throw Object.assign(new Error('Ya hay una operación en curso con ese número. Espera unos segundos.'), { codigo: 409 })
    ocupados.add(numero)
    try {
      if (revincular) await gestor.resetSesion(numero)
      const cb = (codigo, error) => {
        const b = gestor.bots.get(numero); if (!b) return
        if (codigo === 'LISTO') { b.codigoWeb = null; b.errorWeb = null } else if (codigo) { b.codigoWeb = { codigo, ts: Date.now() }; b.errorWeb = null } else b.errorWeb = error || 'No se pudo pedir el código'
      }
      const b0 = gestor.bots.get(numero); if (b0) { b0.codigoWeb = null; b0.errorWeb = null }
      await gestor.agregar(numero, cb)
    } finally { setTimeout(() => ocupados.delete(numero), 4000) }
  }

  const errorHttp = (res, e) => json(res, e.codigo || 400, { error: e.message || 'Error' })
  const botDe = numero => { const b = gestor.bots.get(numero); if (!b) throw Object.assign(new Error('Ese número no está registrado.'), { codigo: 404 }); return b }

  /* ───────── MAESTRO: varios servidores + cuentas de cliente ─────────
     • "local"  = este mismo servidor.
     • Los demás servidores (otro hosting con el mismo bot) se consultan por HTTP con su clave de admin.
     • Cada cliente tiene su propia contraseña y solo ve los bots que tú le asignes. */
  const err = (codigo, msg) => Object.assign(new Error(msg), { codigo })
  const msgRed = e => e?.name === 'TimeoutError' ? 'No responde (tiempo agotado)'
    : e?.cause?.code === 'ECONNREFUSED' ? 'Conexión rechazada: ¿servidor apagado o puerto incorrecto?'
    : e?.cause?.code === 'ENOTFOUND' ? 'No encuentro esa dirección'
    : (e?.message || 'Error de red')
  const todos = () => [{ id: 'local', nombre: ajustes.nombreLocal || 'Este servidor', local: true }, ...ajustes.servidores]
  const buscarSrv = id => ajustes.servidores.find(s => s.id === id)

  // sesión de cliente (cookie "mc"): se invalida si cambias su contraseña o lo eliminas
  const firmaCli = (exp, id, cl) => crypto.createHmac('sha256', ajustes.secreto).update(`c|${exp}|${id}|${cl}`).digest('hex')
  const crearSesionCliente = c => { const exp = Date.now() + SESION_H * 3600_000; return `${exp}.${c.id}.${firmaCli(exp, c.id, c.clave)}` }
  const clienteDe = req => {
    const [exp, id, firma] = String(cookies(req).mc || '').split('.')
    if (!exp || !id || !firma || Number(exp) <= Date.now()) return null
    const c = ajustes.clientes.find(x => x.id === id)
    return c && igual(firma, firmaCli(exp, id, c.clave)) ? c : null
  }

  // llamadas a un servidor remoto (inicia sesión solo y reintenta si caducó)
  const sesRemota = new Map()
  async function llamarRemoto (s, metodo, ruta, cuerpo, reintento = true) {
    const cab = { 'Content-Type': 'application/json', 'X-Panel': '1' }
    let ck = sesRemota.get(s.id)
    if (!ck) {
      const r = await fetch(s.url + '/api/login', { method: 'POST', headers: cab, body: JSON.stringify({ clave: s.clave }), signal: AbortSignal.timeout(8000) })
      if (!r.ok) {
        const j = await r.json().catch(() => ({}))
        throw err(502, r.status === 401 ? 'La clave de ese servidor no es correcta' : r.status === 429 ? 'Ese servidor bloqueó el acceso por muchos intentos. Espera 10 min.' : (j.error || 'Respuesta HTTP ' + r.status + ' (¿es la URL de un panel?)'))
      }
      const sc = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [String(r.headers.get('set-cookie') || '')]
      const m = sc.join(';').match(/mp=([^;\s]+)/)
      if (!m) throw err(502, 'Ese servidor no devolvió sesión (¿versión vieja del panel?)')
      ck = 'mp=' + m[1]; sesRemota.set(s.id, ck)
    }
    const r = await fetch(s.url + ruta, { method: metodo, headers: { ...cab, Cookie: ck }, body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo || {}), signal: AbortSignal.timeout(cuerpo?.archivo ? 180_000 : 20000) })
    if (r.status === 401 && reintento) { sesRemota.delete(s.id); return llamarRemoto(s, metodo, ruta, cuerpo, false) }
    return { status: r.status, data: await r.json().catch(() => ({})) }
  }

  // operaciones de admin sobre UN servidor (local o remoto) — misma API para ambos
  /* ----- actualización remota de código ----- */
  const LIB_OK = ['bot', 'canal', 'comandos', 'descargas', 'estilos', 'gestor', 'utils', 'version', 'wa', 'web', 'extras', 'graficos', 'fuente', 'telegram', 'tienda', 'copiar', 'emoji', 'pnn', 'relay']
  /** Servidor instalado desde GitHub (Cafirexos con REPOSITORIO GIT): baja la última versión del repo */
  function gitPull () {
    if (!fs.existsSync(path.resolve('.git'))) return null
    const g = a => execFileSync('git', a, { stdio: 'pipe', timeout: 90_000 }).toString().trim()
    try { return g(['pull', '--ff-only']) } catch (e1) {
      try { const rama = g(['rev-parse', '--abbrev-ref', 'HEAD']) || 'main'; g(['fetch', 'origin', rama]); g(['reset', '--hard', `origin/${rama}`]); return 'código igualado a GitHub' } catch (e2) {
        console.log('[web] ⚠️ git pull falló, uso los archivos enviados: ' + String(e2.stderr || e2.message).slice(0, 160)); return null
      }
    }
  }
  function actualizarCodigo (datos) {
    const salida = gitPull()
    if (salida !== null) {
      console.log(`[web] ⬆️ código actualizado desde GitHub (${salida.split('\n').pop().slice(0, 80)}). Reiniciando…`)
      try { for (const b of gestor.bots.values()) b.guardarYa() } catch {}
      setTimeout(() => process.exit(1), 1500)
      return [200, { ok: true, archivos: 'github' }]
    }
    const arch = datos.archivos || {}
    const nombres = Object.keys(arch)
    if (!nombres.length) return [400, { error: 'No llegaron archivos.' }]
    const dir = path.resolve('lib'); const tmps = []
    try {
      for (const n of nombres) {
        if (!LIB_OK.includes(n) || typeof arch[n] !== 'string' || arch[n].length > 700_000) { throw Object.assign(new Error('Archivo no permitido: ' + n), { claro: true }) }
        const t = path.join(dir, n + '.nuevo.mjs')
        fs.writeFileSync(t, arch[n]); tmps.push(t)
        execFileSync(process.execPath, ['--check', t], { stdio: 'pipe' })
      }
    } catch (e) {
      tmps.forEach(t => { try { fs.rmSync(t, { force: true }) } catch {} })
      return [400, { error: e.claro ? e.message : 'El código nuevo no pasó la revisión: ' + String(e.stderr || e.message).slice(0, 160) }]
    }
    const bk = path.resolve('lib_backup'); fs.mkdirSync(bk, { recursive: true })
    for (const n of nombres) {
      try { fs.copyFileSync(path.join(dir, n + '.js'), path.join(bk, n + '.js')) } catch {}
      fs.renameSync(path.join(dir, n + '.nuevo.mjs'), path.join(dir, n + '.js'))
    }
    console.log(`[web] ⬆️ código actualizado remotamente (${nombres.length} archivos). Reiniciando…`)
    try { for (const b of gestor.bots.values()) b.guardarYa() } catch {}
    setTimeout(() => process.exit(1), 1500) // el hosting lo vuelve a levantar solo; si no, dale Reiniciar
    return [200, { ok: true, archivos: nombres.length }]
  }
  const leerCodigoLocal = () => Object.fromEntries(LIB_OK.map(n => [n, fs.readFileSync(path.resolve('lib', n + '.js'), 'utf8')]))

  /* ───── ⚙️ ADMINISTRAR UN BOT desde el panel: slots, grupos, anti-ban, nocturno, pausa, vendedor IA y seguimiento ───── */
  const vistaAdmin = b => {
    const db = b.db, lim = b.limiteSlots
    const slots = []
    for (let n = 1; n <= lim; n++) {
      const s = db.slots[n]; if (!s?.mensaje) continue
      const pr = b.progresos?.get(n)
      slots.push({ n, activo: !!s.activo, tipo: s.mensaje.tipo, texto: String(s.mensaje.texto || '').slice(0, 1500), intervaloMin: s.intervaloMin || 0, horas: s.horas || [],
        grupos: s.grupos === 'todos' ? 'todos' : (Array.isArray(s.grupos) ? s.grupos : []), destinos: b.destinosDe(n).length, enviados: s.enviados || 0, fallos: s.fallos || 0,
        ultimo: s.ultimoEnvio ? fmtDur(Date.now() - s.ultimoEnvio) : null, proximo: s.activo && s.proximoEnvio > Date.now() ? fmtDur(s.proximoEnvio - Date.now()) : null,
        enviando: pr ? { i: pr.i, total: pr.total } : null, variantes: (s.variantes || []).length,
        varL: (s.variantes || []).map(v => typeof v === 'string' ? v.slice(0, 400) : (v.tipo === 'imagen' ? '🖼️ ' : v.tipo === 'video' ? '🎬 ' : '📎 ') + String(v.texto || '').slice(0, 300)),
        unaVez: s.unaVez > Date.now() ? s.unaVez : 0, programado: s.activo && s.proximoEnvio > Date.now() ? s.proximoEnvio : 0 })
    }
    const vacio = (() => { for (let n = 1; n <= lim; n++) if (!db.slots[n]?.mensaje) return n; return null })()
    const ia = db.autoIA || {}, sg = ia.seg || {}
    let pend = 0; try { pend = b.segPendientes().length } catch {}
    return {
      numero: b.numero, nombre: db.botName, conectado: !!b.conectado, prefijo: db.prefijo || '.', vacio, limite: lim,
      grupos: b.grupos.map(g => ({ id: g.id, nombre: g.nombre || g.id })), slots,
      antiBan: { min: db.antiBan.delayMinSeg, max: db.antiBan.delayMaxSeg, tope: db.antiBan.maxEnviosGrupoDia },
      estilo: db.estilo || 1, emoji: db.emojiSlot || '📢', zona: config.zonaHoraria,
      estilos: Object.entries(ESTILOS).map(([k, v]) => ({ n: +k, nombre: v.nombre, ej: aplicarEstilo('Tu anuncio aparecerá aquí ✨', db, +k) })),
      nocturno: { ...db.nocturno }, pausaHasta: db.pausaHasta > Date.now() ? fmtDur(db.pausaHasta - Date.now()) : null,
      enviosHoy: Object.values(db.stats?.porGrupoHoy || {}).reduce((a, x) => a + x, 0),
      crm: (() => { try { return b.tableroCRM().slice(0, 80).map(x => ({ ...x, hace: x.t ? fmtDur(Date.now() - x.t) : '' })) } catch { return [] } })(),
      salud: b.saludNumero(), respaldo: db.respaldo || '', tg: { usuario: db.tg?.usuario || '', ok: !!db.tg?.chat },
      ia: { activo: !!ia.activo, tieneInfo: !!ia.info, voz: !!ia.voz, seg: { on: !!sg.on, horas: sg.horas || 24, texto: sg.texto || '', promo: sg.promo || '', enviados: sg.enviados || 0, resp: sg.resp || 0, ventas: sg.ventas || 0, pend } }
    }
  }
  /** Foto o video subido desde el panel (base64) → archivo en la carpeta del bot */
  function guardarArchivo (b, a) {
    if (!a?.b64 || !a?.mime) throw err(400, 'No llegó el archivo.')
    const tipo = /^image\//.test(a.mime) ? 'imagen' : /^video\//.test(a.mime) ? 'video' : null
    if (!tipo) throw err(400, 'Solo fotos o videos.')
    const buf = Buffer.from(String(a.b64), 'base64')
    if (!buf.length) throw err(400, 'El archivo llegó vacío.')
    if (buf.length > 16 * 1024 * 1024) throw err(400, 'El video pesa más de 16 MB (límite de WhatsApp). Recórtalo o bájale calidad.')
    const ext = tipo === 'imagen' ? (/png/.test(a.mime) ? 'png' : /webp/.test(a.mime) ? 'webp' : 'jpg') : 'mp4'
    fs.mkdirSync(b.mediaDir, { recursive: true })
    const archivo = path.join(b.mediaDir, `panel-${Date.now()}.${ext}`)
    fs.writeFileSync(archivo, buf)
    return { tipo, archivo, mimetype: a.mime }
  }
  const hhmm = v => /^([01]?\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v).padStart(5, '0') : null
  // ✏️ nombre del bot (el que sale en el menú): lo mismo que .setbotname
  function ponerNombre (b, nombre) {
    const t = String(nombre || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
    if (t.length < 2) throw err(400, 'Escribe un nombre de al menos 2 letras.')
    b.db.botName = t; b.guardar()
    console.log(`[web] ✏️ ${b.numero}: nombre → ${t}`)
    return t
  }

  function accionAdmin (b, d) {
    const db = b.db, n = parseInt(d.n, 10), s = n ? db.slots[n] : null
    const slotOk = () => { if (!s?.mensaje || n > b.limiteSlots) throw err(400, 'Ese slot no tiene anuncio.') }
    switch (d.acc) {
      case 'slot': {
        slotOk()
        if (d.intervaloMin !== undefined) {
          const m = Math.round(+d.intervaloMin)
          if (!(m === 0 || (m >= 5 && m <= 10080))) throw err(400, 'El intervalo va de 5 minutos a 7 días (o 0 para quitarlo).')
          s.intervaloMin = m; if (s.activo && m) s.proximoEnvio = Date.now() + m * 60000
        }
        if (d.texto !== undefined) {
          if (s.mensaje.tipo === 'sticker' || s.mensaje.tipo === 'audio') throw err(400, 'Ese anuncio no lleva texto.')
          const t = String(d.texto).slice(0, 6000); if (s.mensaje.tipo === 'texto' && !t.trim()) throw err(400, 'El anuncio no puede quedar vacío.')
          s.mensaje.texto = t
        }
        if (d.grupos !== undefined) {
          if (d.grupos === 'todos') s.grupos = 'todos'
          else {
            const ids = (Array.isArray(d.grupos) ? d.grupos : []).filter(id => b.grupos.some(g => g.id === id))
            if (!ids.length) throw err(400, 'Elige al menos un grupo.')
            s.grupos = ids
          }
        }
        if (d.horas !== undefined) { // ⏰ horas fijas: "08:00, 14:30" (vacío = quitar)
          const hs = String(d.horas).split(/[,\s]+/).filter(Boolean).map(x => hhmm(x))
          if (hs.some(x => !x)) throw err(400, 'Escribe las horas en formato 24 h, ej. 08:00, 14:30, 20:00')
          if (hs.length > 24) throw err(400, 'Máximo 24 horas fijas.')
          s.horas = [...new Set(hs)].sort()
        }
        if (d.activo !== undefined) {
          if (d.activo && !s.intervaloMin && !s.horas?.length) throw err(400, 'Ponle cada cuánto se manda antes de iniciarlo.')
          s.activo = !!d.activo; if (s.activo) s.proximoEnvio = 0
        }
        break
      }
      case 'borrar': slotOk(); b.resetSlot(n); break
      case 'tgchat': {
        const u = String(d.usuario || '').replace(/^@/, '').slice(0, 32)
        if (!u) { delete db.tg; break }
        db.tg = { usuario: u, chat: d.chat || (db.tg?.usuario?.toLowerCase() === u.toLowerCase() ? db.tg?.chat : null) || null }
        break
      }
      case 'respaldo': {
        let r = String(d.numero || '').replace(/\D/g, '')
        if (r) { if (/^\d{10}$/.test(r)) r = '521' + r; else if (/^52\d{10}$/.test(r)) r = '521' + r.slice(2); if (r.length < 11 || r.length > 15) throw err(400, 'Número de respaldo no válido (10 dígitos).'); if (r === b.numero) throw err(400, 'El respaldo tiene que ser otro número.') }
        db.respaldo = r
        break
      }
      case 'media': {
        slotOk()
        const m = guardarArchivo(b, d.archivo)
        s.mensaje = { ...m, texto: d.texto !== undefined ? String(d.texto).slice(0, 6000) : (s.mensaje.texto || '') }
        break
      }
      case 'nuevo': {
        const t = String(d.texto || '').trim().slice(0, 6000)
        if (!t && !d.archivo) throw err(400, 'Escribe el anuncio o sube una foto o video.')
        let k = 0; for (let i = 1; i <= b.limiteSlots; i++) if (!db.slots[i]?.mensaje) { k = i; break }
        if (!k) throw err(400, 'Ya no hay slots libres.')
        b.resetSlot(k); db.slots[k].mensaje = d.archivo ? { ...guardarArchivo(b, d.archivo), texto: t } : { tipo: 'texto', texto: t }
        const m = Math.round(+d.intervaloMin || 0); if (m >= 5) db.slots[k].intervaloMin = m
        break
      }
      case 'enviarya': {
        slotOk()
        if (b.vencido()) throw err(400, 'El servicio de este número está vencido.')
        if (!b.encolar(n)) throw err(409, 'Ese slot ya se está enviando o está en cola.')
        break
      }
      case 'todos': {
        let k = 0
        for (let i = 1; i <= b.limiteSlots; i++) { const x = db.slots[i]; if (!x?.mensaje) continue; if (d.activo && !x.intervaloMin && !x.horas?.length) continue; x.activo = !!d.activo; if (x.activo) x.proximoEnvio = 0; k++ }
        if (!k) throw err(400, d.activo ? 'No hay slots listos (con anuncio y tiempo).' : 'No hay slots.')
        break
      }
      case 'antiban': {
        const mn = Math.round(+d.min), mx = Math.round(+d.max), tp = Math.round(+d.tope)
        if (!(mn >= 3 && mx >= mn && mx <= 600)) throw err(400, 'La pausa entre grupos va de 3 a 600 segundos (mínimo ≤ máximo).')
        if (!(tp >= 0 && tp <= 1000)) throw err(400, 'El tope va de 0 (sin tope) a 1000.')
        Object.assign(db.antiBan, { delayMinSeg: mn, delayMaxSeg: mx, maxEnviosGrupoDia: tp })
        break
      }
      case 'nocturno': {
        const de = hhmm(d.desde), ha = hhmm(d.hasta)
        if (!de || !ha) throw err(400, 'Horas no válidas (usa 23:00 y 07:00).')
        db.nocturno = { activo: !!d.activo, desde: de, hasta: ha }
        break
      }
      case 'pausa': {
        const hrs = +d.horas
        if (!(hrs >= 0 && hrs <= 168)) throw err(400, 'La pausa va de 0 a 168 horas.')
        db.pausaHasta = hrs ? Date.now() + hrs * 3600e3 : 0
        break
      }
      case 'ia': {
        db.autoIA = db.autoIA || { activo: false, info: '' }
        if (d.activo !== undefined) { if (d.activo && !db.autoIA.info) throw err(400, 'Primero dale la información de tu negocio con ' + (db.prefijo || '.') + 'autoia info en WhatsApp.'); db.autoIA.activo = !!d.activo }
        if (d.voz !== undefined) db.autoIA.voz = !!d.voz
        break
      }
      case 'seg': {
        db.autoIA = db.autoIA || { activo: false, info: '' }
        const sg = db.autoIA.seg = db.autoIA.seg || { on: false, horas: 24 }
        if (d.on !== undefined) sg.on = !!d.on
        if (d.horas !== undefined) { const hh = Math.round(+d.horas); if (!(hh >= 1 && hh <= 72)) throw err(400, 'Las horas van de 1 a 72.'); sg.horas = hh }
        if (d.texto !== undefined) sg.texto = String(d.texto).trim().slice(0, 600)
        if (d.promo !== undefined) sg.promo = String(d.promo).trim().slice(0, 200)
        break
      }
      case 'variante': { // 🔀 textos alternos del anuncio (se turnan para no mandar siempre lo mismo)
        slotOk(); s.variantes = s.variantes || []
        if (d.op === 'add') {
          const t = String(d.texto || '').trim().slice(0, 6000)
          if (t.length < 15) throw err(400, 'La variante es muy corta (mínimo 15 letras).')
          if (s.variantes.length >= 10) throw err(400, 'Máximo 10 variantes por slot.')
          s.variantes.push(t)
        } else if (d.op === 'del') {
          const borrar = d.i === 'todas' ? s.variantes.splice(0) : s.variantes.splice(+d.i, 1)
          for (const v of borrar) if (v?.archivo) { try { fs.unlinkSync(v.archivo) } catch {} }
        } else throw err(400, 'Acción no válida.')
        break
      }
      case 'programar': { // 🗓️ mandar UNA vez a una fecha/hora, o empezar a esa hora y seguir su intervalo
        const lista = d.n === 'todos' ? Object.keys(db.slots).map(Number).filter(k => k <= b.limiteSlots && db.slots[k]?.mensaje) : (slotOk(), [n])
        if (!lista.length) throw err(400, 'No tienes anuncios.')
        if (d.modo === 'cancelar') { for (const k of lista) db.slots[k].unaVez = 0; break }
        const ms = Math.round(+d.cuando)
        if (!(ms > Date.now() - 120000 && ms < Date.now() + 31 * 864e5)) throw err(400, 'Elige una fecha y hora de aquí a 30 días.')
        for (const k of lista) {
          const sl = db.slots[k]
          if (d.modo === 'una') sl.unaVez = Math.max(ms, Date.now())
          else { sl.activo = true; sl.proximoEnvio = ms; if (!sl.intervaloMin && !sl.horas?.length) sl.intervaloMin = 180 }
        }
        break
      }
      case 'difundir': { // 📣 mandar ya todos los anuncios (o los elegidos) una vez
        if (b.vencido?.()) throw err(400, 'El servicio de este número está vencido.')
        const lista = Object.keys(db.slots).map(Number).filter(k => k <= b.limiteSlots && db.slots[k]?.mensaje && (!Array.isArray(d.slots) || d.slots.includes(k)))
        if (!lista.length) throw err(400, 'No tienes anuncios.')
        for (const k of lista) b.encolar(k)
        break
      }
      case 'estilo': { // 🎨 estilo y emoji de los anuncios
        if (d.estilo !== undefined) { if (!ESTILOS[+d.estilo]) throw err(400, 'Ese estilo no existe.'); db.estilo = +d.estilo }
        if (d.emoji !== undefined) { const e = String(d.emoji).trim().slice(0, 8); if (!e) throw err(400, 'Pon un emoji.'); db.emojiSlot = e }
        break
      }
      case 'nombre': ponerNombre(b, d.nombre); break
      case 'crm': { // 📋 mover a un cliente de columna (o regresárselo a la IA)
        const k = String(d.clave || '').replace(/\D/g, ''); const et = String(d.etapa || '')
        if (!k || !['interesado', 'listo', 'seguimiento', 'humano', 'comprado', 'frio'].includes(et)) throw err(400, 'Datos no válidos.')
        if (et === 'seguimiento') { const h = b.charlaIA(k); h.seg = h.seg || Date.now(); h.hum = 0; h.compro = 0; b.guardarCharlaIA(k, h) } else if (!b.moverCRM(k, et)) throw err(404, 'Ese cliente ya no está.')
        if (et !== 'humano') { const h = b.charlaIA(k); if ((h.hum || 0) > Date.now()) b.devolverIA(k) }
        break
      }
      default: throw err(400, 'Acción no válida.')
    }
    b.guardar()
    if (['slot', 'todos', 'pausa'].includes(d.acc)) try { b.tick() } catch {}
    console.log(`[web] ⚙️ ${b.numero}: ${d.acc}${n ? ' slot ' + n : ''}`)
    return vistaAdmin(b)
  }

  async function adminApi (ruta, metodo, datos, baseUrl) {
    const mad = ruta.match(/^\/bots\/(\d{10,15})\/admin$/)
    if (mad) {
      const b = botDe(mad[1])
      if (metodo === 'GET') return [200, vistaAdmin(b)]
      try { return [200, accionAdmin(b, datos || {})] } catch (e) { return [e.codigo || 400, { error: e.message }] }
    }
    if (ruta === '/bots' && metodo === 'GET') return [200, { bots: [...gestor.bots.values()].map(vista), max: config.maxBots, version: VERSION, mantenimiento: !!gestor.mantenimiento, recursos: recursos() }]
    if (ruta === '/sistema/mantenimiento' && metodo === 'POST') { gestor.ponerMantenimiento(datos.activo === true); return [200, { ok: true, mantenimiento: gestor.mantenimiento }] }
    if (ruta === '/sistema/actualizar' && metodo === 'POST') return actualizarCodigo(datos)
    if (ruta === '/sistema/tgtoken' && metodo === 'POST') {
      marcarMaestro()
      const t = String(datos.token || '').trim(); if (!t) return [400, { error: 'Falta el token' }]
      tgGuardarToken(t); tgSoloEnviar(true) // este servidor solo manda avisos; el maestro es el que escucha
      return [200, { ok: true }]
    }
    if (ruta === '/sistema/iakey' && metodo === 'POST') {
      marcarMaestro()
      const k = String(datos.clave || '').trim()
      if (k.length < 20) return [400, { error: 'Clave inválida' }]
      if (k !== await claveIA()) { await guardarClaveIA(k); console.log('[web] 🤖 clave de IA recibida del panel maestro') }
      return [200, { ok: true }]
    }
    if (ruta === '/bots' && metodo === 'POST') {
      const n = String(datos.numero || '').replace(/\D/g, '')
      if (n.length < 10 || n.length > 15) return [400, { error: 'Número inválido. Usa código de país, ej. 5215512345678' }]
      if (gestor.bots.has(n)) return [409, { error: 'Ese número ya está registrado. Usa "Conectar" en su tarjeta.' }]
      await lanzar(n)
      console.log(`[web] ➕ admin agregó ${n}`)
      return [200, { ok: true }]
    }
    const ma = ruta.match(/^\/bots\/(\d{10,15})\/(conectar|revincular|detener|enlace|eliminar|ajustes|cambiar)$/)
    if (ma && metodo === 'POST') {
      const [, numero, accion] = ma
      const b = botDe(numero)
      if (accion === 'cambiar') {
        if (String(datos.confirmar || '').toUpperCase() !== 'CAMBIAR') return [400, { error: 'Escribe CAMBIAR para confirmar.' }]
        if (ocupados.has(numero)) return [409, { error: 'Ya hay una operación en curso con ese número. Espera unos segundos.' }]
        let nuevo
        try { nuevo = await gestor.cambiarNumero(numero, datos.nuevo) } catch (e) { return [400, { error: e.message }] }
        if (ajustes.tokens[numero]) { ajustes.tokens[nuevo] = ajustes.tokens[numero]; delete ajustes.tokens[numero]; guardarAjustes(ajustes) }
        try { await lanzar(nuevo) } catch (e) { console.log('[web] cambio de número: ' + e.message) }
        console.log(`[web] 📱 ${numero} → ${nuevo}`)
        return [200, { ok: true, nuevo }]
      }
      if (accion === 'conectar') { if (b.conectado) return [409, { error: 'Ya está conectado.' }]; await lanzar(numero) }
      else if (accion === 'revincular') await lanzar(numero, { revincular: true })
      else if (accion === 'ajustes') {
        if (datos.vence !== undefined && !b.aplicarVence(datos.vence)) return [400, { error: 'Vencimiento no válido. Usa +30, 1m, 3m, 12m, prueba, 2027-03-15 u off.' }]
        if (datos.pago) {
          const mto = +datos.pago.monto; const tp = String(datos.pago.tiempo || '').trim().toLowerCase()
          if (!(mto >= 0)) return [400, { error: 'Monto no válido.' }]
          if (tp && !tiempoValido(tp)) return [400, { error: 'Tiempo no válido. Usa 1m, 3m, 12m, 30d…' }]
          b.registrarPago(mto, tp)
        }
        if (datos.precio !== undefined) {
          const v = +datos.precio
          if (!(v >= 0 && v < 1e7)) return [400, { error: 'Precio no válido.' }]
          b.db.precio = v; b.guardar()
        }
        if (datos.limiteSlots !== undefined) {
          const n = Math.floor(+datos.limiteSlots)
          if (!(n >= 0 && n <= config.maxSlots)) return [400, { error: `El límite va de 0 a ${config.maxSlots}.` }]
          b.db.limiteSlots = n; b.guardar()
        }
        console.log(`[web] ⚙️ admin ajustó ${numero}: ${JSON.stringify(datos)}`)
      }
      else if (accion === 'detener') { await b.detener(); console.log(`[web] ⏹️ admin detuvo ${numero}`) }
      else if (accion === 'eliminar') {
        if (datos.confirmar !== numero) return [400, { error: 'Escribe el número completo para confirmar.' }]
        await gestor.eliminar(numero)
        delete ajustes.tokens[numero]; guardarAjustes(ajustes)
        console.log(`[web] 🗑️ admin eliminó ${numero}`)
      } else if (accion === 'enlace') {
        if (!tokenDe(numero) || datos.regenerar) { ajustes.tokens[numero] = aleatorio(32); guardarAjustes(ajustes) }
        return [200, { url: `${baseUrl}/${datos.lectura ? 'v' : 'c'}/${tokenDe(numero)}` }]
      }
      return [200, { ok: true }]
    }
    return [404, { error: 'No existe' }]
  }
  async function opSrv (id, metodo, ruta, datos, baseUrl) {
    if (id === 'local') return adminApi(ruta, metodo, datos, baseUrl)
    const s = buscarSrv(id); if (!s) throw err(404, 'Ese servidor ya no existe.')
    try { const r = await llamarRemoto(s, metodo, '/api' + ruta, datos); return [r.status, r.data] } catch (e) { throw err(e.codigo || 502, msgRed(e)) }
  }

  /** Reparte la clave de IA de este servidor (el maestro) a todos los servidores conectados. */
  async function repartirIA (soloId) {
    const k = await claveIA(); if (!k) return { ok: 0, total: 0 }
    let ok = 0; const lista = ajustes.servidores.filter(x => !soloId || x.id === soloId)
    for (const x of lista) { try { const [code] = await opSrv(x.id, 'POST', '/sistema/iakey', { clave: k }); if (code === 200) ok++ } catch {} }
    if (lista.length) console.log(`[web] 🤖 clave de IA repartida a ${ok}/${lista.length} servidores`)
    return { ok, total: lista.length }
  }
  gestor.repartirIA = repartirIA

  /* ── .code: un sub-bot o su mini-owner pide su código de vinculación en un grupo con el bot maestro ── */
  // Si a este servidor lo controla un panel maestro, el .code lo contesta el maestro (así no responden dos).
  const MAESTRO_FILE = '.ultmaestro'
  function marcarMaestro () { try { fs.writeFileSync(MAESTRO_FILE, String(Date.now())) } catch {} }
  gestor.contestaCode = () => {
    if (ajustes.servidores.length) return true // yo soy el maestro
    let t = 0; try { t = +fs.readFileSync(MAESTRO_FILE, 'utf8') || 0 } catch {}
    return Date.now() - t > 7 * 3600_000 // sin maestro reciente: contesto yo (solo bots de este servidor)
  }
  /** nums = números de quien escribe; pedido = número (o final) que escribió después de .code */
  gestor.pedirCodigoSub = async (nums, pedido = '') => {
    const n10 = x => String(x || '').replace(/\D/g, '').slice(-10)
    const mios = new Set(nums.map(n10).filter(Boolean))
    const cands = []
    for (const s of todos()) {
      try {
        const [code, out] = await opSrv(s.id, 'GET', '/bots', {})
        if (code !== 200) continue
        for (const b of out.bots || []) {
          const esEl = mios.has(n10(b.numero)); const esDueno = (b.owners || []).some(o => mios.has(n10(o)))
          if (esEl || esDueno) cands.push({ srv: s.id, b })
        }
      } catch {}
    }
    let lista = cands
    if (pedido) lista = cands.filter(c => c.b.numero.endsWith(pedido.replace(/\D/g, '')))
    if (!cands.length) return { estado: 'nada' }
    if (!lista.length) return { estado: 'noEsTuyo', lista: cands.map(c => c.b.numero) }
    if (lista.length > 1) return { estado: 'varios', lista: lista.map(c => c.b.numero) }
    const { srv, b } = lista[0]
    if (b.conectado) return { estado: 'conectado', numero: b.numero }
    if (b.codigo?.texto && b.codigo.edad < 100) return { estado: 'codigo', numero: b.numero, codigo: b.codigo.texto }
    let c1, o1
    try { [c1, o1] = await opSrv(srv, 'POST', `/bots/${b.numero}/revincular`, {}) } catch (e) { return { estado: 'error', numero: b.numero, error: e.message || String(e) } }
    if (c1 !== 200) return { estado: 'error', numero: b.numero, error: o1?.error || 'HTTP ' + c1 }
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 3000))
      try {
        const [c2, o2] = await opSrv(srv, 'GET', '/bots', {})
        const x = c2 === 200 && (o2.bots || []).find(y => y.numero === b.numero)
        if (x?.codigo?.texto) return { estado: 'codigo', numero: b.numero, codigo: x.codigo.texto }
        if (x?.conectado) return { estado: 'conectado', numero: b.numero }
        if (x?.error && i > 2) return { estado: 'error', numero: b.numero, error: x.error }
      } catch {}
    }
    return { estado: 'error', numero: b.numero, error: 'WhatsApp no mandó el código a tiempo' }
  }
  setTimeout(() => repartirIA().catch(() => {}), 60_000) // al arrancar
  setInterval(() => repartirIA().catch(() => {}), 6 * 3600_000) // y cada 6 h (por si se agregó o reinstaló alguno)

  // lista de bots por servidor, con caché corta (aunque haya muchas pantallas abiertas)
  let _dir = { ts: 0, mb: 0 }
  function pesoDir (d) { let t = 0; try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); t += e.isDirectory() ? pesoDir(p) : (fs.statSync(p).size || 0) } } catch {} return t }
  function recursos () {
    const r = { ramMB: Math.round(process.memoryUsage().rss / 1048576), ramTotalMB: Math.round(os.totalmem() / 1048576), cpu: Math.round(os.loadavg()[0] * 100) / 100, nucleos: os.cpus().length, activoSeg: Math.round(process.uptime()) }
    try { for (const f of ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes']) { const v = Number(fs.readFileSync(f, 'utf8').trim()); if (v > 0 && v < os.totalmem()) { r.ramTotalMB = Math.round(v / 1048576); break } } } catch {}
    try { const f = fs.statfsSync(path.resolve('.')); r.discoTotalGB = Math.round(f.blocks * f.bsize / 1073741824 * 10) / 10; r.discoLibreGB = Math.round(f.bavail * f.bsize / 1073741824 * 10) / 10 } catch {}
    if (Date.now() - _dir.ts > 60000) _dir = { ts: Date.now(), mb: Math.round(pesoDir(path.resolve('bots')) / 1048576) }
    r.datosMB = _dir.mb
    return r
  }
  const cacheLista = new Map()
  function listaSrv (id) {
    const c = cacheLista.get(id)
    if (c && Date.now() - c.ts < 1500) return c.p
    const p = opSrv(id, 'GET', '/bots', {}, '')
      .then(([code, d]) => code === 200 ? { online: true, bots: d.bots || [], max: d.max || 0, version: d.version || null, mantenimiento: !!d.mantenimiento, recursos: d.recursos || null } : { online: false, error: d.error || ('Respuesta HTTP ' + code), bots: [], max: 0 })
      .catch(e => ({ online: false, error: e.message || msgRed(e), bots: [], max: 0 }))
    cacheLista.set(id, { ts: Date.now(), p })
    return p
  }
  const maestro = () => Promise.all(todos().map(async s => ({ id: s.id, nombre: s.nombre, local: !!s.local, url: s.url || null, ...(await listaSrv(s.id)) })))
  async function maestroCompleto () {
    const asignados = {}
    for (const c of ajustes.clientes) for (const a of c.bots) (asignados[`${a.srv}|${a.numero}`] ||= []).push(c.nombre)
    return { servidores: await maestro(), asignados, version: VERSION }
  }
  async function misBots (c) {
    const srvs = await maestro()
    return c.bots.map(a => {
      const s = srvs.find(x => x.id === a.srv)
      const b = s?.bots.find(x => x.numero === a.numero)
      if (b) { const { tieneEnlace, precio, ...resto } = b; return { srv: a.srv, ...resto } }
      return { srv: a.srv, numero: a.numero, estado: s && !s.online ? 'servidor sin respuesta' : 'no disponible', conectado: false, sinDatos: true }
    })
  }
  function aplicarCliente (c, d) {
    const nombre = String(d.nombre || '').trim().slice(0, 40)
    if (!nombre) throw err(400, 'Ponle un nombre al cliente.')
    let cl = String(d.clave || '').trim()
    if (!cl) cl = c.clave || aleatorio(12)
    if (cl.length < 6 || cl.length > 40) throw err(400, 'La contraseña debe tener de 6 a 40 caracteres.')
    if (cl !== c.clave && (cl.length < 8 || !/[a-z]/i.test(cl) || !/\d/.test(cl) || /^(clan|1234|abcd|pass|clave)/i.test(cl))) throw err(400, 'Contraseña débil: usa 8 o más caracteres con letras y números (mejor la generada con 🎲).')
    if (igual(cl, clave()) || ajustes.clientes.some(x => x !== c && x.clave === cl)) throw err(400, 'Esa contraseña ya la usa otra cuenta. Elige otra.')
    c.nombre = nombre; c.clave = cl
    if (Array.isArray(d.bots)) {
      const vistos = new Set()
      c.bots = d.bots.map(a => ({ srv: String(a?.srv || '').slice(0, 40), numero: String(a?.numero || '').replace(/\D/g, '') }))
        .filter(a => a.numero.length >= 10 && a.numero.length <= 15 && todos().some(s => s.id === a.srv))
        .filter(a => { const k = a.srv + '|' + a.numero; if (vistos.has(k)) return false; vistos.add(k); return true })
    }
  }
  const soltarAsignaciones = f => { ajustes.clientes.forEach(c => { c.bots = c.bots.filter(a => !f(a)) }) }
  // Cambio de número: el cliente sigue viendo su bot (ahora con el número nuevo)
  /** El cliente puso su @ de Telegram: se guarda en su bot y se arma el enlace t.me/TuBot?start=… */
  async function tgEnlace (srv, numero, d, baseUrl) {
    const u = String(d.usuario || '').trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//i, '')
    if (u && !/^[A-Za-z0-9_]{4,32}$/.test(u)) return [400, { error: 'Escribe tu usuario de Telegram, ej. @clandes' }]
    if (u && !tgToken()) return [400, { error: 'Los avisos por Telegram todavía no están activados. Avisa a tu proveedor.' }]
    const [code, out] = await opSrv(srv, 'POST', `/bots/${numero}/admin`, { acc: 'tgchat', usuario: u, chat: null }, baseUrl)
    if (code !== 200 || !u) return [code, out]
    let bot = tgBotUser(); if (!bot) { try { bot = await tgProbar() } catch {} }
    return [200, { ...out, tgLink: bot ? `https://t.me/${bot}?start=${tgNuevoCodigo(srv, numero, u)}` : null }]
  }
  tgEnlazador(async (p, chat, usuario) => {
    const [code] = await opSrv(p.srv, 'POST', `/bots/${p.numero}/admin`, { acc: 'tgchat', usuario: usuario || p.usuario, chat })
    return { ok: code === 200, numero: p.numero }
  })
  gestor.enlacePanel = numero => { const b = PANEL_URL || ajustes.ultimaBase; if (!b) return null; const t = tokenDe(numero); return t ? `${b}/c/${t}` : b }
  const moverAsignaciones = (srv, viejo, nuevo) => { ajustes.clientes.forEach(c => c.bots.forEach(a => { if (a.srv === srv && a.numero === viejo) a.numero = nuevo })); guardarAjustes(ajustes) }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x')
      const ruta = url.pathname.replace(/\/+$/, '') || '/'
      if (!PANEL_URL && req.headers.host && !req.headers['x-panel'] && ajustes.ultimaBase !== base(req)) { ajustes.ultimaBase = base(req); guardarAjustes(ajustes) }
      const metodo = req.method
      // Relay del proveedor 3 (la tienda web firma cada petición; no usa la sesión del panel)
      if (ruta.startsWith('/co/')) { const { handle } = await import('./relay.js'); return handle(req, res) }
      const ip = ipDe(req)
      if (!limitar('g|' + ip, 240, 60_000)) return json(res, 429, { error: 'Demasiadas peticiones. Espera un minuto.' })
      if (metodo !== 'GET' && req.headers['x-panel'] !== '1') return json(res, 403, { error: 'Petición no válida' })

      /* ===== CLIENTE: /c/<token>[/api/...] ===== */
      const mc = ruta.match(/^\/c\/([A-Za-z0-9]{16,64})(\/api\/(estado|conectar|revincular|nombre))?$/)
      if (mc) {
        const numero = numeroDeToken(mc[1])
        if (!numero) { if (!limitar('t|' + ip, 20, 600_000)) return json(res, 429, { error: 'Demasiados intentos' }); return pagina(res, 404, PAGINA_404) }
        if (!mc[2]) return pagina(res, 200, htmlPagina('enlace', `/c/${mc[1]}`))
        const b = botDe(numero)
        if (mc[3] === 'estado' && metodo === 'GET') return json(res, 200, { bot: vista(b) })
        if (metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
        if (mc[3] === 'nombre') {
          if (!limitar('n|' + numero, 10, 600_000)) return json(res, 429, { error: 'Cambiaste el nombre muchas veces. Espera unos minutos.' })
          try { return json(res, 200, { ok: true, nombre: ponerNombre(b, (await leerJson(req)).nombre) }) } catch (e) { return json(res, e.codigo || 400, { error: e.message }) }
        }
        if (!limitar('v|' + numero, 6, 600_000)) return json(res, 429, { error: 'Pediste muchos códigos seguidos. Espera unos minutos para no afectar tu número.' })
        const datos = await leerJson(req)
        if (mc[3] === 'conectar') {
          if (b.conectado) return json(res, 409, { error: 'Tu bot ya está conectado.' })
          await lanzar(numero)
        } else {
          if (b.conectado && datos.confirmar !== true) return json(res, 409, { error: 'Tu bot está conectado. Confirma para desvincularlo y pedir un código nuevo.' })
          await lanzar(numero, { revincular: true })
        }
        console.log(`[web] 🔗 cliente ${numero} · ${mc[3]}`)
        return json(res, 200, { ok: true })
      }

      /* ===== SOLO LECTURA: /v/<token> (el cliente ve estado y vencimiento, sin botones) ===== */
      const mv = ruta.match(/^\/v\/([A-Za-z0-9]{16,64})(\/api\/estado)?$/)
      if (mv && metodo === 'GET') {
        const numero = numeroDeToken(mv[1])
        if (!numero) { if (!limitar('t|' + ip, 20, 600_000)) return json(res, 429, { error: 'Demasiados intentos' }); return pagina(res, 404, PAGINA_404) }
        if (!mv[2]) return pagina(res, 200, PAGINA_LECTURA.replace('__T__', mv[1]))
        const b = botDe(numero); const v = vista(b)
        return json(res, 200, { bot: { numero: v.numero, nombre: v.nombre, conectado: v.conectado, estado: v.estado, venceTxt: v.venceTxt, dias: v.dias, vencido: v.vencido, grupos: v.grupos, slots: v.slots, limite: v.limite, uptime: v.uptime, hoyOk: v.salud.hoyOk, hoyFail: v.salud.hoyFail, muertos: v.salud.muertos } })
      }

      /* ===== PANEL (admin maestro o cliente con cuenta propia) ===== */
      if (ruta === '/' && metodo === 'GET') return pagina(res, 200, htmlPagina('panel', ''))
      if (ruta === '/guia' && metodo === 'GET') {
        if (!esAdmin(req)) return pagina(res, 401, '<meta charset="utf-8"><p style="font-family:sans-serif">Entra primero a tu panel con la clave de admin.</p>')
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(textoGuiaHosting(puerto))
      }

      if (ruta === '/api/login' && metodo === 'POST') {
        if (!limitar('l|' + ip, 8, 600_000)) return json(res, 429, { error: 'Demasiados intentos. Espera 10 minutos.' })
        const { clave: c } = await leerJson(req)
        const sec = esHttps(req) ? '; Secure' : ''
        const vida = `HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESION_H * 3600}${sec}`
        if (c && igual(c, clave())) {
          res.setHeader('Set-Cookie', [`mp=${crearSesion()}; ${vida}`, 'mc=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'])
          console.log(`[web] ✅ admin entró desde ${ip}`)
          return json(res, 200, { ok: true, rol: 'admin' })
        }
        const cli = c ? ajustes.clientes.find(x => igual(x.clave, c)) : null
        if (cli) {
          res.setHeader('Set-Cookie', [`mc=${crearSesionCliente(cli)}; ${vida}`, 'mp=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'])
          console.log(`[web] ✅ cliente "${cli.nombre}" entró desde ${ip}`)
          return json(res, 200, { ok: true, rol: 'cliente' })
        }
        console.log(`[web] ❌ clave incorrecta desde ${ip}`)
        return json(res, 401, { error: 'Clave incorrecta' })
      }
      if (ruta === '/api/logout' && metodo === 'POST') {
        res.setHeader('Set-Cookie', ['mp=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0', 'mc=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'])
        return json(res, 200, { ok: true })
      }

      if (!ruta.startsWith('/api/')) return pagina(res, 404, PAGINA_404)

      /* --- cliente con cuenta propia: solo ve y maneja SUS bots --- */
      const mm = ruta.match(/^\/api\/mio(?:\/([\w-]{1,40})\/(\d{10,15})\/(conectar|revincular|admin|cambiar))?$/)
      if (mm) {
        const cli = clienteDe(req)
        if (!cli) return json(res, 401, { error: 'Sesión no válida' })
        if (!mm[1]) {
          if (metodo !== 'GET') return json(res, 405, { error: 'Método no permitido' })
          return json(res, 200, { nombre: cli.nombre, bots: await misBots(cli) })
        }
        if (mm[3] === 'cambiar') {
          if (!cli.bots.some(a => a.srv === mm[1] && a.numero === mm[2])) return json(res, 403, { error: 'Ese número no es tuyo.' })
          if (metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
          if (!limitar('cn|' + cli.id, 3, 86400_000)) return json(res, 429, { error: 'Ya cambiaste de número varias veces hoy. Intenta mañana o avisa a tu proveedor.' })
          const [code, out] = await opSrv(mm[1], 'POST', `/bots/${mm[2]}/cambiar`, await leerJson(req), base(req))
          if (code === 200 && out?.nuevo) { moverAsignaciones(mm[1], mm[2], out.nuevo); cacheLista.delete(mm[1]); console.log(`[web] 📱 cliente "${cli.nombre}" cambió +${mm[2]} → +${out.nuevo}`) }
          return json(res, code, out)
        }
        if (mm[3] === 'admin') {
          if (!cli.bots.some(a => a.srv === mm[1] && a.numero === mm[2])) return json(res, 403, { error: 'Ese número no es tuyo.' })
          if (metodo !== 'GET' && metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
          const datosA = metodo === 'POST' ? await leerJson(req, 24_000_000) : {}
          if (datosA.acc === 'tgchat') return json(res, 403, { error: 'No permitido' })
          if (datosA.acc === 'tg') return json(res, ...await tgEnlace(mm[1], mm[2], datosA, base(req)))
          const [code, out] = await opSrv(mm[1], metodo, `/bots/${mm[2]}/admin`, datosA, base(req))
          return json(res, code, out)
        }
        if (metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
        const [, sid, numero, acc] = mm
        if (!cli.bots.some(a => a.srv === sid && a.numero === numero)) return json(res, 403, { error: 'Ese número no es tuyo.' })
        if (!limitar('v|' + sid + numero, 6, 600_000)) return json(res, 429, { error: 'Pediste muchos códigos seguidos. Espera unos minutos para no afectar tu número.' })
        const datos = await leerJson(req)
        const lista = await listaSrv(sid)
        if (!lista.online) return json(res, 502, { error: 'El servidor de tu bot no responde ahora. Avisa a tu proveedor.' })
        const b = lista.bots.find(x => x.numero === numero)
        if (!b) return json(res, 404, { error: 'Ese número ya no está registrado.' })
        if (acc === 'conectar' && b.conectado) return json(res, 409, { error: 'Tu bot ya está conectado.' })
        if (acc === 'revincular' && b.conectado && datos.confirmar !== true) return json(res, 409, { error: 'Tu bot está conectado. Confirma para desvincularlo y pedir un código nuevo.' })
        const [code, out] = await opSrv(sid, 'POST', `/bots/${numero}/${acc}`, {}, base(req))
        cacheLista.delete(sid)
        console.log(`[web] 🔗 cliente "${cli.nombre}" · ${numero} · ${acc}`)
        return json(res, code, out)
      }

      /* --- a partir de aquí: solo el admin maestro --- */
      if (!esAdmin(req)) return json(res, 401, { error: 'Sesión no válida' })

      if (ruta === '/api/maestro' && metodo === 'GET') return json(res, 200, await maestroCompleto())

      // sistema de ESTE servidor (versión, mantenimiento, actualización de código)
      if (/^\/api\/sistema(\/|$)/.test(ruta)) {
        if (metodo !== 'GET' && metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
        const [code, out] = await adminApi(ruta.slice(4), metodo, metodo === 'POST' ? await leerJson(req, 3_000_000) : {}, base(req))
        return json(res, code, out)
      }
      const mss = ruta.match(/^\/api\/srv\/([\w-]{1,40})\/sistema\/mantenimiento$/)
      if (mss && metodo === 'POST') {
        const [code, out] = await opSrv(mss[1], 'POST', '/sistema/mantenimiento', await leerJson(req), base(req))
        cacheLista.delete(mss[1]); return json(res, code, out)
      }
      if (ruta === '/api/actualizar' && metodo === 'POST') {
        const { ids } = await leerJson(req)
        const archivos = leerCodigoLocal()
        const objetivos = todos().filter(s => !s.local && (ids === 'todos' || (Array.isArray(ids) && ids.includes(s.id))))
        const resultado = []
        for (const s of objetivos) {
          try {
            const [code, out] = await opSrv(s.id, 'POST', '/sistema/actualizar', { archivos }, base(req))
            resultado.push({ id: s.id, nombre: s.nombre, ok: code === 200, msg: code === 200 ? 'Actualizado, reiniciando…' : (code === 404 ? 'Este servidor aún no tiene la actualización remota: súbele los archivos a mano una vez.' : out.error || ('HTTP ' + code)) })
          } catch (e) { resultado.push({ id: s.id, nombre: s.nombre, ok: false, msg: e.message || 'Sin respuesta' }) }
          cacheLista.delete(s.id)
        }
        console.log(`[web] ⬆️ actualización enviada a ${resultado.filter(x => x.ok).length}/${resultado.length} servidores`)
        setTimeout(() => repartirIA().catch(() => {}), 90_000)
        return json(res, 200, { resultado, version: VERSION })
      }

      // API directa de ESTE servidor (es la que usa otro panel maestro para controlarlo)
      if (/^\/api\/bots(\/|$)/.test(ruta)) {
        if (metodo !== 'GET' && metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
        const [code, out] = await adminApi(ruta.slice(4), metodo, metodo === 'POST' ? await leerJson(req, 24_000_000) : {}, base(req))
        return json(res, code, out)
      }

      // acciones sobre los bots de cualquier servidor
      const ms = ruta.match(/^\/api\/srv\/([\w-]{1,40})(\/bots(?:\/\d{10,15}\/(?:conectar|revincular|detener|enlace|eliminar|ajustes|admin|cambiar))?)$/)
      if (ms) {
        if (metodo !== 'GET' && metodo !== 'POST') return json(res, 405, { error: 'Método no permitido' })
        const datos = metodo === 'POST' ? await leerJson(req, 24_000_000) : {}
        if (/\/admin$/.test(ms[2]) && datos.acc === 'tg') return json(res, ...await tgEnlace(ms[1], ms[2].split('/')[2], datos, base(req)))
        const [code, out] = await opSrv(ms[1], metodo, ms[2], datos, base(req))
        cacheLista.delete(ms[1])
        if (code === 200 && /\/cambiar$/.test(ms[2]) && out?.nuevo) { moverAsignaciones(ms[1], ms[2].split('/')[2], out.nuevo); cacheLista.delete(ms[1]) }
        if (code === 200 && /\/eliminar$/.test(ms[2])) {
          const n = ms[2].split('/')[2]
          soltarAsignaciones(a => a.srv === ms[1] && a.numero === n); guardarAjustes(ajustes)
        }
        return json(res, code, out)
      }

      // 📨 bot de Telegram para los avisos
      if (ruta === '/api/telegram' && metodo === 'GET') return json(res, 200, { token: !!tgToken(), bot: tgBotUser() })
      if (ruta === '/api/telegram' && metodo === 'POST') {
        const { token } = await leerJson(req)
        const t = String(token || '').trim()
        if (!/^\d{5,}:[\w-]{30,}$/.test(t)) throw err(400, 'Ese token no parece de Telegram. Cópialo completo de @BotFather (números:letras).')
        const antes = tgToken(); tgGuardarToken(t)
        let bot
        try { bot = await tgProbar() } catch (e) { tgGuardarToken(antes); throw err(400, 'Telegram no aceptó el token: ' + e.message) }
        let ok = 0; for (const x of ajustes.servidores) { try { const [code] = await opSrv(x.id, 'POST', '/sistema/tgtoken', { token: t }); if (code === 200) ok++ } catch {} }
        tgEscuchar()
        console.log(`[web] 📨 bot de Telegram @${bot} listo (token repartido a ${ok}/${ajustes.servidores.length} servidores)`)
        return json(res, 200, { ok: true, bot })
      }

      // cuentas de cliente
      if (ruta === '/api/clientes' && metodo === 'GET') return json(res, 200, { clientes: ajustes.clientes })
      if (ruta === '/api/clientes' && metodo === 'POST') {
        const c = { id: aleatorio(8), nombre: '', clave: '', bots: [] }
        aplicarCliente(c, await leerJson(req))
        ajustes.clientes.push(c); guardarAjustes(ajustes)
        console.log(`[web] 👤 cliente nuevo: ${c.nombre}`)
        return json(res, 200, { ok: true, cliente: c })
      }
      const mcl = ruta.match(/^\/api\/clientes\/([a-z0-9]{8})\/(guardar|eliminar)$/)
      if (mcl && metodo === 'POST') {
        const c = ajustes.clientes.find(x => x.id === mcl[1])
        if (!c) return json(res, 404, { error: 'Ese cliente ya no existe.' })
        if (mcl[2] === 'eliminar') { ajustes.clientes = ajustes.clientes.filter(x => x !== c); console.log(`[web] 🗑️ cliente eliminado: ${c.nombre}`) }
        else aplicarCliente(c, await leerJson(req))
        guardarAjustes(ajustes)
        return json(res, 200, { ok: true })
      }

      // servidores (otros hostings con este mismo bot)
      if (ruta === '/api/servidores' && metodo === 'POST') {
        const d = await leerJson(req)
        const nombre = String(d.nombre || '').trim().slice(0, 40)
        let url = String(d.url || '').trim().replace(/\/+$/, '')
        if (url && !/^https?:\/\//i.test(url)) url = 'http://' + url
        try { const u = new URL(url); url = u.origin } catch { throw err(400, 'La dirección no es válida. Ejemplo: http://123.45.67.89:5191') }
        if (!nombre) throw err(400, 'Ponle un nombre al servidor.')
        if (!d.clave) throw err(400, 'Falta la clave de admin de ese servidor.')
        if (ajustes.servidores.some(s => s.url === url)) throw err(409, 'Ese servidor ya está agregado.')
        const s = { id: aleatorio(8), nombre, url, clave: String(d.clave).trim() }
        try {
          const r = await llamarRemoto(s, 'GET', '/api/bots')
          if (r.status !== 200) throw err(502, r.data?.error || 'Respuesta HTTP ' + r.status)
        } catch (e) { sesRemota.delete(s.id); throw err(400, 'No pude entrar a ese servidor: ' + (e.codigo ? e.message : msgRed(e))) }
        ajustes.servidores.push(s); guardarAjustes(ajustes)
        repartirIA(s.id).catch(() => {})
        console.log(`[web] 🖥️ servidor agregado: ${nombre} (${url})`)
        return json(res, 200, { ok: true })
      }
      const msv = ruta.match(/^\/api\/servidores\/([\w-]{1,40})\/(guardar|eliminar)$/)
      if (msv && metodo === 'POST') {
        const [, sid, acc] = msv
        const d = await leerJson(req)
        if (sid === 'local') {
          if (acc === 'eliminar') throw err(400, 'El servidor local no se puede quitar.')
          ajustes.nombreLocal = String(d.nombre || '').trim().slice(0, 40) || undefined
        } else {
          const s = buscarSrv(sid); if (!s) throw err(404, 'Ese servidor ya no existe.')
          if (acc === 'eliminar') {
            ajustes.servidores = ajustes.servidores.filter(x => x !== s)
            soltarAsignaciones(a => a.srv === sid)
          } else {
            if (d.nombre) s.nombre = String(d.nombre).trim().slice(0, 40)
            if (d.url) { let u = String(d.url).trim().replace(/\/+$/, ''); if (!/^https?:\/\//i.test(u)) u = 'http://' + u; try { s.url = new URL(u).origin } catch { throw err(400, 'Dirección no válida') } }
            if (d.clave) s.clave = String(d.clave).trim()
          }
          sesRemota.delete(sid); cacheLista.delete(sid)
        }
        guardarAjustes(ajustes)
        return json(res, 200, { ok: true })
      }
      return json(res, 404, { error: 'No existe' })
    } catch (e) {
      if (!e?.codigo) console.log('⚠️ [web]', e?.message || e)
      return errorHttp(res, e || {})
    }
  })
  server.on('error', e => console.log(`❌ [web] No pude abrir el puerto ${puerto}: ${e.code || e.message}`))
  if (tgToken()) tgEscuchar()
  server.listen(puerto, '0.0.0.0', () => {
    console.log(`\n🌐 PANEL WEB listo → puerto ${puerto}`)
    console.log(`   Abre:  http://TU-DOMINIO-O-IP:${puerto}/`)
    { const k = String(clave() || ''); console.log(`   Clave: ${k.slice(0, 2)}${'•'.repeat(Math.max(0, k.length - 4))}${k.slice(-2)}  (oculta; escribe *clave* en esta consola para verla completa)\n`) }
    escribirGuiaHosting(puerto)
    if (fs.existsSync(path.resolve('.git'))) { try { console.log('📦 Código desde GitHub: ' + execFileSync('git', ['log', '-1', '--format=%h · %s · %cr'], { stdio: 'pipe' }).toString().trim()) } catch {} }
    let hayTunel = !!String(process.env.CLOUDFLARE_TOKEN || config.cloudflareToken || '').trim()
    if (!hayTunel) { try { hayTunel = /eyJ/.test(fs.readFileSync(path.resolve('tunel.txt'), 'utf8')) } catch {} }
    console.log(`📘 Guía completa para montar bots nuevos: archivo GUIA-NUEVO-BOT.md (raíz) o en el panel → Conectar otro servidor`)
    if (!hayTunel) console.log(`   Sin túnel todavía. Para subdominio: crea un túnel en Cloudflare, pega su token en tunel.txt y reinicia.\n   Ruta del túnel → Service URL: http://localhost:${puerto}  ·  En el panel maestro: https://tusub.clandesshop.com (sin puerto)\n`)
    iniciarTunel(puerto).catch(e => console.log('⚠️ [túnel]', e.message))
  })
  return server
}

/* ───────────── dominio propio con HTTPS: túnel de Cloudflare (opcional) ─────────────
   Pon el token del túnel en la variable CLOUDFLARE_TOKEN, o en un archivo "tunel.txt" en la raíz.
   Así https://panel.tudominio.com llega a este panel sin abrir puertos ni instalar certificados. */
async function asegurarCloudflared () {
  const dir = path.resolve('bin'); fs.mkdirSync(dir, { recursive: true })
  const bin = path.join(dir, 'cloudflared')
  if (fs.existsSync(bin) && fs.statSync(bin).size > 1_000_000) { try { fs.chmodSync(bin, 0o755) } catch {} return bin }
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64'
  console.log('⬇️ [túnel] descargando cloudflared (solo la primera vez, ~40 MB)…')
  const r = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`, { redirect: 'follow' })
  if (!r.ok) throw new Error('No pude descargar cloudflared: HTTP ' + r.status)
  fs.writeFileSync(bin + '.tmp', Buffer.from(await r.arrayBuffer()))
  fs.renameSync(bin + '.tmp', bin)
  fs.chmodSync(bin, 0o755)
  return bin
}

async function iniciarTunel (puerto) {
  let token = String(process.env.CLOUDFLARE_TOKEN || config.cloudflareToken || '').trim()
  if (!token) { try { token = fs.readFileSync(path.resolve('tunel.txt'), 'utf8').trim() } catch {} }
  // Acepta el token solo o pegado con todo el comando ("cloudflared service install eyJ…")
  token = (token.match(/eyJ[A-Za-z0-9_\-=.]+/) || [''])[0]
  if (!token) return
  const bin = await asegurarCloudflared()
  let espera = 5
  const arrancar = () => {
    // http2 funciona aunque el hosting bloquee UDP; el token va por variable de entorno (no se ve en la lista de procesos)
    const hijo = spawn(bin, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${puerto}`, 'run'], {
      env: { ...process.env, TUNNEL_TOKEN: token }, stdio: ['ignore', 'pipe', 'pipe']
    })
    process.once('exit', () => { try { hijo.kill() } catch {} })
    let ultimoAviso = 0
    const leer = d => {
      for (const l of String(d).split('\n')) {
        if (/Registered tunnel connection/i.test(l)) { espera = 5; console.log('🌐 [túnel] Conectado a Cloudflare ✅ — tu dominio ya llega al panel') }
        else if (/\b(ERR|error)\b/i.test(l) && Date.now() - ultimoAviso > 30_000) { ultimoAviso = Date.now(); console.log('⚠️ [túnel]', l.replace(/^\S+\s+/, '').slice(0, 160)) }
      }
    }
    hijo.stdout.on('data', leer); hijo.stderr.on('data', leer)
    hijo.on('exit', code => {
      console.log(`🟠 [túnel] se cerró (${code}). Reintento en ${espera}s…`)
      setTimeout(arrancar, espera * 1000); espera = Math.min(60, espera * 2)
    })
    hijo.on('error', e => console.log('⚠️ [túnel]', e.message))
  }
  console.log('🌐 [túnel] iniciando túnel de Cloudflare…')
  arrancar()
}

/* ───────────── páginas ───────────── */
const PAGINA_LECTURA = String.raw`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Estado de mi bot</title>
<style>body{margin:0;background:#0b0b12;color:#e5e7eb;font-family:system-ui,sans-serif}.w{max-width:520px;margin:0 auto;padding:24px 16px}h1{font-size:20px;margin:0 0 4px}.m{color:#8b8fa3;font-size:13px}
.c{background:#14141f;border:1px solid #23233a;border-radius:14px;padding:16px;margin-top:14px}.r{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #1e1e30;font-size:15px}.r:last-child{border:0}.ok{color:#4ade80}.mal{color:#f87171;font-weight:700}.am{color:#fbbf24}
.big{font-size:34px;text-align:center}</style></head><body><div class="w"><h1>🕷️ Estado de mi bot</h1><div class="m" id="sub">Cargando…</div><div id="app"></div><p class="m" style="text-align:center;margin-top:18px">Solo lectura · se actualiza solo</p></div>
<script>
var T='__T__';
function fila(a,b,c){return '<div class="r"><span>'+a+'</span><span class="'+(c||'')+'">'+b+'</span></div>';}
function cargar(){
  fetch('/v/'+T+'/api/estado').then(function(r){return r.json();}).then(function(d){
    var b=d.bot; if(!b){document.getElementById('app').textContent='Enlace no válido';return;}
    document.getElementById('sub').textContent=(b.nombre||'Mi bot')+' · +'+b.numero;
    var venc=b.vencido?'mal':(b.dias!==null&&b.dias<=3?'am':'');
    document.getElementById('app').innerHTML='<div class="c"><div class="big">'+(b.conectado?'🟢':'🔴')+'</div><div style="text-align:center;margin-bottom:8px">'+(b.conectado?'Conectado y funcionando':'Desconectado ('+b.estado+')')+'</div>'+
      fila('📅 Servicio',b.venceTxt||'sin vencimiento',venc)+fila('📨 Enviados hoy','✅ '+b.hoyOk+'  ❌ '+b.hoyFail)+fila('👥 Grupos',b.grupos)+fila('📦 Slots activos',b.slots+' de '+b.limite)+(b.muertos?fila('🪦 Grupos que fallan',b.muertos,'am'):'')+(b.uptime?fila('⏱️ Conectado hace',b.uptime):'')+'</div>';
  }).catch(function(){document.getElementById('sub').textContent='Sin conexión, reintentando…';});
}
cargar(); setInterval(cargar,15000);
</script></body></html>`

const PAGINA_404 = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>No encontrado</title><body style="font-family:system-ui;background:#0b0b12;color:#cbd5e1;display:grid;place-items:center;min-height:100vh;margin:0"><p>🕷️ Enlace no válido o vencido.</p></body>'

function htmlPagina (modo, baseRuta) {
  return PLANTILLA.replace('__MODO__', modo).replace('__BASE__', baseRuta)
}

// OJO: dentro de esta plantilla NO se usan comillas invertidas ni ${} (todo con comillas normales).
const PLANTILLA = String.raw`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<title>Panel de bots</title>
<style>
:root{--bg:#0b0b12;--card:#14141f;--card2:#1b1b2b;--line:#2a2a40;--tx:#e6e6f2;--mut:#8b8ba7;--ac:#8b5cf6;--ok:#22c55e;--warn:#f59e0b;--bad:#ef4444}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 500px at 50% -200px,#2a1a55 0,transparent 70%),var(--bg);color:var(--tx);font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh}
.wrap{max-width:720px;margin:0 auto;padding:16px 16px 60px}
header{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:6px 0 16px}
h1{font-size:20px;margin:0}
h1 small{display:block;font-weight:400;font-size:13px;color:var(--mut)}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:12px}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.row.sb{justify-content:space-between}
.num{font-size:18px;font-weight:700;letter-spacing:.2px}
.nm{color:var(--mut);font-size:14px}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:600;border:1px solid var(--line);background:var(--card2)}
.chip.ok{color:var(--ok);border-color:#14532d}.chip.warn{color:var(--warn);border-color:#78350f}.chip.bad{color:var(--bad);border-color:#7f1d1d}
.stats{display:flex;flex-wrap:wrap;gap:6px 14px;color:var(--mut);font-size:13px;margin:8px 0 2px}
button,.btn{appearance:none;border:1px solid var(--line);background:var(--card2);color:var(--tx);padding:10px 14px;border-radius:12px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;min-height:42px}
button:active{transform:scale(.98)}
button.p{background:var(--ac);border-color:var(--ac);color:#fff}
button.d{color:var(--bad);border-color:#7f1d1d}
button:disabled{opacity:.5;cursor:default}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
input{width:100%;background:#0f0f1a;border:1px solid var(--line);color:var(--tx);border-radius:12px;padding:12px;font:inherit;font-size:16px}
input:focus{outline:2px solid var(--ac);outline-offset:0}
.code{margin:12px 0 4px;padding:14px;border-radius:14px;background:#0f0f1a;border:1px dashed var(--ac);text-align:center}
.code b{display:block;font-size:34px;letter-spacing:6px;font-family:ui-monospace,Menlo,monospace}
.code span{display:block;color:var(--mut);font-size:13px;margin-top:6px}
.steps{color:var(--mut);font-size:14px;margin:10px 0 0;padding-left:20px}
.err{color:var(--bad);font-size:14px;margin-top:8px}
.muted{color:var(--mut);font-size:14px}
#toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#000c;border:1px solid var(--line);padding:10px 16px;border-radius:12px;font-size:14px;opacity:0;pointer-events:none;transition:.2s;max-width:90vw;z-index:9}
#toast.on{opacity:1}
.big{font-size:44px;text-align:center;margin:6px 0}
.hide{display:none}
.tabs{display:flex;gap:8px;margin:0 0 14px;overflow-x:auto}
.tabs button{flex:1;white-space:nowrap}
.srv{border:1px solid var(--line);border-left:4px solid var(--ac);border-radius:16px;padding:12px;margin-bottom:16px;background:#10101a}
.srv .card{background:var(--card)}
.addrow{display:flex;gap:8px;margin:10px 0 12px}
.addrow button{white-space:nowrap}
.sub{margin:12px 0 4px}
.lista{max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:8px 12px;background:#0f0f1a;margin-bottom:4px}
.chk{display:flex;gap:10px;align-items:center;padding:7px 0;font-size:15px}
input[type=checkbox]{width:20px;height:20px;accent-color:var(--ac);flex:none}
</style>
</head>
<body>
<div class="wrap" id="app"></div>
<div id="toast"></div>
<script>
var MODO='__MODO__', BASE='__BASE__';
var app=document.getElementById('app'), toastEl=document.getElementById('toast'), ultimo='', timer=null, pidiendo=false, SES='', TAB='bots', BUSCA='', D=null, CLI=null, MGR=null;

function h(tag,attrs,kids){
  var e=document.createElement(tag);
  for(var k in (attrs||{})){
    if(k==='class')e.className=attrs[k];
    else if(k==='onclick')e.onclick=attrs[k];
    else if(k==='text')e.textContent=attrs[k];
    else e.setAttribute(k,attrs[k]);
  }
  (kids||[]).forEach(function(c){ if(c==null||c===false)return; e.appendChild(typeof c==='string'?document.createTextNode(c):c); });
  return e;
}
function toast(t){ toastEl.textContent=t; toastEl.className='on'; clearTimeout(toast.t); toast.t=setTimeout(function(){toastEl.className='';},3200); }
function api(metodo,ruta,cuerpo){
  return fetch(BASE+ruta,{method:metodo,credentials:'same-origin',headers:{'Content-Type':'application/json','X-Panel':'1'},body:cuerpo?JSON.stringify(cuerpo):undefined})
    .then(function(r){return r.json().catch(function(){return {};}).then(function(j){return {ok:r.ok,status:r.status,data:j};});});
}
function pos(n){ return '+'+n; }
function clase(b){ if(b.conectado)return 'ok'; if(/conect|esperando|reconect|inici/.test(b.estado||''))return 'warn'; return 'bad'; }
function etiqueta(b){
  if(b.conectado)return '🟢 Conectado';
  if(b.codigo)return '🟡 Esperando que lo vincules';
  if(b.cierre&&/BANE|RESTRING|CERRADA POR|QUITADO|RECHAZ/.test(b.cierre.titulo)&&!b.conectado)return '🚫 '+b.cierre.titulo+' (hace '+b.cierre.hace+')';
  if(/reconect/.test(b.estado))return '🟡 Reconectando';
  if(/esperando/.test(b.estado))return '🟡 Esperando vinculación';
  if(/sesi[oó]n cerrada/.test(b.estado))return '🔴 Desvinculado';
  if(/sin vincular/.test(b.estado))return '🔴 Sin vincular';
  return '🔴 '+(b.estado||'Desconectado');
}

/* ---------- bloque del código de vinculación ---------- */
function bloqueCodigo(b){
  if(b.codigo){
    var rest=Math.max(0,170-b.codigo.edad);
    return h('div',null,[
      h('div',{class:'code'},[h('b',{text:b.codigo.texto}),h('span',{text:'Vigente ~'+rest+' s · si no funciona, pide otro'})]),
      h('ol',{class:'steps'},[
        h('li',{text:'Abre WhatsApp en el teléfono de ESE número'}),
        h('li',{text:'Dispositivos vinculados → Vincular un dispositivo'}),
        h('li',{text:'Toca "Vincular con número de teléfono"'}),
        h('li',{text:'Escribe el código de arriba'})
      ])
    ]);
  }
  if(b.error)return h('div',{class:'err',text:'⚠️ '+b.error});
  if(!b.conectado&&b.ocupado)return h('p',{class:'muted',text:'⏳ Pidiendo el código a WhatsApp… (unos segundos)'});
  return null;
}

/* ---------- acciones ---------- */
function accion(metodo,ruta,cuerpo,okMsg){
  if(pidiendo)return; pidiendo=true;
  return api(metodo,ruta,cuerpo).then(function(r){
    pidiendo=false;
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); if(r.status===401&&MODO==='panel')iniciar(); return r; }
    if(okMsg)toast(okMsg);
    ultimo=''; cargar(); return r;
  }).catch(function(){pidiendo=false;toast('⚠️ Sin conexión con el panel');});
}
function copiar(texto,msg){
  if(navigator.clipboard&&window.isSecureContext){ navigator.clipboard.writeText(texto).then(function(){toast(msg||'📋 Copiado');},function(){prompt('Copia esto:',texto);}); }
  else prompt('Copia esto:',texto);
}
function salir(){ api('POST','/api/logout',{}).then(function(){ SES=''; D=null; CLI=null; TAB='bots'; iniciar(); }); }

/* ---------- 📊 gráfica, 🩺 salud, 📨 Telegram y 🔁 respaldo ---------- */
function grafica(serie){
  if(!serie||!serie.length)return null;
  var max=1,tot=0,fal=0; serie.forEach(function(x){ max=Math.max(max,x.ok+x.fail); tot+=x.ok; fal+=x.fail; });
  var barras=serie.map(function(x){
    var hOk=Math.round(x.ok/max*90), hF=Math.round(x.fail/max*90);
    return h('div',{style:'flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;min-width:0'},[
      h('div',{style:'height:92px;width:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center',title:x.f+': '+x.ok+' enviados, '+x.fail+' fallos'},[
        x.fail?h('div',{style:'width:70%;max-width:18px;height:'+Math.max(2,hF)+'px;background:#ef4444;border-radius:3px 3px 0 0'}):null,
        h('div',{style:'width:70%;max-width:18px;height:'+Math.max(x.ok?2:1,hOk)+'px;background:'+(x.ok?'#8b5cf6':'rgba(127,127,127,.25)')+';border-radius:'+(x.fail?'0':'3px 3px')+' 0 0'})
      ]),
      h('span',{style:'font-size:10px;color:var(--mut)',text:x.etq})
    ]);
  });
  return h('div',{style:'margin:12px 0 4px'},[
    h('div',{class:'row sb'},[h('b',{text:'📊 Envíos de los últimos 14 días'}),h('span',{class:'muted',text:tot.toLocaleString('es-MX')+' enviados'+(fal?' · '+fal+' fallos':'')})]),
    h('div',{style:'display:flex;gap:2px;align-items:flex-end;margin-top:8px;padding:8px;border:1px solid var(--line);border-radius:12px;background:#0f0f1a'},barras),
    h('div',{class:'muted',style:'font-size:12px;margin-top:4px',text:'🟪 enviados · 🟥 fallos'})
  ]);
}
function saludFila2(sa){
  if(!sa)return null;
  var col=sa.nivel==='sana'?'#22c55e':sa.nivel==='cuidado'?'#f59e0b':'#ef4444';
  var txt=sa.nivel==='sana'?'Sana':sa.nivel==='cuidado'?'Cuidado':'En riesgo';
  return h('div',{style:'margin:10px 0'},[
    h('div',{class:'row sb'},[h('b',{text:'🩺 Salud del número'}),h('span',{style:'font-weight:800;color:'+col,text:sa.puntos+'/100 · '+txt})]),
    h('div',{style:'height:8px;border-radius:4px;background:rgba(127,127,127,.2);margin-top:6px'},[h('div',{style:'height:8px;border-radius:4px;background:'+col+';width:'+Math.max(3,sa.puntos)+'%'})]),
    sa.motivos.length?h('div',{class:'muted',style:'font-size:13px;margin-top:4px',text:(sa.freno?'🐢 Mandando más lento para cuidarlo · ':'')+sa.motivos.join(' · ')}):h('div',{class:'muted',style:'font-size:13px;margin-top:4px',text:'Todo bien: sin fallos ni límites de WhatsApp.'})
  ]);
}
function bloqueBaneo(b,base){
  if(!b.baneo)return null;
  var kids=[h('b',{text:'🚨 '+b.baneo.titulo}),h('p',{class:'muted',style:'margin:6px 0',text:'WhatsApp cerró o restringió este número.'})];
  if(b.respaldo)kids.push(h('button',{class:'p',text:'🔁 Pasar todo a mi respaldo '+pos(b.respaldo),onclick:function(){
    if(!confirm('¿Pasar todo a '+pos(b.respaldo)+'?\n\nSe quita '+pos(b.numero)+' y tus anuncios, slots, IA y vencimiento pasan al respaldo. Luego te sale el código para vincularlo.'))return;
    api('POST',base+'/cambiar',{nuevo:b.respaldo,confirmar:'CAMBIAR'}).then(function(r){ if(!r.ok)return toast('⚠️ '+(r.data.error||'Error')); toast('✅ Listo: ahora es '+pos(r.data.nuevo)+'. Espera tu código.'); ultimo=''; cargar(); });
  }}));
  else kids.push(h('p',{class:'muted',text:'Guarda un número de respaldo abajo para pasar todo con un toque.'}));
  return h('div',{style:'margin:10px 0;padding:12px;border:1px solid #ef4444;border-radius:12px;background:rgba(239,68,68,.08)'},kids);
}
function bloqueAvisos(b,base){
  var tu=h('input',{placeholder:'Tu @ de Telegram (ej. @clandes)'}); tu.value=b.tg.usuario?'@'+b.tg.usuario:'';
  var rp=h('input',{placeholder:'Número de respaldo (10 dígitos)',inputmode:'tel'}); rp.value=b.respaldo?String(b.respaldo).replace(/^521(\d{10})$/,'$1'):'';
  return h('div',{style:'margin-top:12px'},[
    h('b',{text:'📨 Avisos por Telegram'}),
    h('p',{class:'muted',style:'margin:4px 0 6px',text:b.tg.ok?'✅ Activos en @'+b.tg.usuario+': te aviso si se desconecta, cuando vaya a vencer, si WhatsApp lo restringe y si baja su salud.':'Pon tu @ y toca «Abrir en Telegram» → Iniciar. Te aviso si se desconecta (con el enlace para vincularlo), cuando vaya a vencer, si lo banean y si baja su salud.'}),
    h('div',{class:'addrow'},[tu,h('button',{class:'p',text:b.tg.ok?'Guardar':'Abrir en Telegram',onclick:function(){
      api('POST',base+'/admin',{acc:'tg',usuario:tu.value}).then(function(r){
        if(!r.ok)return toast('⚠️ '+(r.data.error||'Error'));
        if(r.data.tgLink){ toast('Toca «Iniciar» en Telegram'); window.open(r.data.tgLink,'_blank'); } else toast(tu.value?'Guardado':'Avisos quitados');
        ultimo=''; cargar();
      });
    }})]),
    h('b',{text:'🔁 Número de respaldo'}),
    h('p',{class:'muted',style:'margin:4px 0 6px',text:'Si WhatsApp banea tu número, con un toque pasas todo (anuncios, slots, IA y días pagados) a este número.'}),
    h('div',{class:'addrow'},[rp,h('button',{text:'Guardar',onclick:function(){
      api('POST',base+'/admin',{acc:'respaldo',numero:rp.value}).then(function(r){ if(!r.ok)return toast('⚠️ '+(r.data.error||'Error')); toast(rp.value?'Respaldo guardado':'Respaldo quitado'); ultimo=''; cargar(); });
    }})])
  ]);
}
/* foto o video para un anuncio: las fotos se achican aquí (1600 px) para que suban rápido */
function elegirArchivo(cb){
  var inp=h('input',{type:'file',accept:'image/*,video/*'});
  inp.onchange=function(){
    var f=inp.files&&inp.files[0]; if(!f)return;
    if(/^video\//.test(f.type)){
      if(f.size>16*1024*1024)return toast('⚠️ El video pesa más de 16 MB (límite de WhatsApp)');
      var rd=new FileReader(); rd.onload=function(){ cb({mime:f.type||'video/mp4',b64:String(rd.result).split(',')[1],nombre:f.name}); }; rd.readAsDataURL(f); return;
    }
    if(!/^image\//.test(f.type))return toast('⚠️ Solo fotos o videos');
    var img=new Image(), url=URL.createObjectURL(f);
    img.onload=function(){
      var k=Math.min(1,1600/Math.max(img.width,img.height)), c=document.createElement('canvas'); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k);
      c.getContext('2d').drawImage(img,0,0,c.width,c.height); URL.revokeObjectURL(url);
      cb({mime:'image/jpeg',b64:c.toDataURL('image/jpeg',0.85).split(',')[1],nombre:f.name});
    };
    img.onerror=function(){ toast('⚠️ No pude leer la foto'); }; img.src=url;
  };
  inp.click();
}

/* ---------- 📱 CAMBIAR DE NÚMERO: el viejo se quita (como .delbot) y todo pasa al nuevo ---------- */
function cambiarNumero(base,viejo){
  var n=prompt('📱 CAMBIAR DE NÚMERO\n\nNúmero actual: '+pos(viejo)+'\n\nEscribe el número NUEVO (10 dígitos, ej. 5512345678):');
  if(n===null)return; n=n.replace(/\D/g,'');
  if(n.length<10){ toast('⚠️ Escribe el número a 10 dígitos'); return; }
  var c=prompt('⚠️ Se va a QUITAR '+pos(viejo)+' (se cierra su WhatsApp en el bot, como un .delbot).\n\nTodo pasa al número nuevo: anuncios, slots, fotos, vendedor IA y vencimiento.\nDespués te sale un código para vincular el número nuevo.\n\nEscribe CAMBIAR para confirmar:');
  if(c===null)return;
  if(c.trim().toUpperCase()!=='CAMBIAR'){ toast('No se cambió (no escribiste CAMBIAR)'); return; }
  if(pidiendo)return; pidiendo=true;
  api('POST',base+'/cambiar',{nuevo:n,confirmar:'CAMBIAR'}).then(function(r){
    pidiendo=false;
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); return; }
    toast('✅ Listo: ahora es '+pos(r.data.nuevo)+'. Espera tu código para vincularlo.'); ultimo=''; cargar();
  }).catch(function(){ pidiendo=false; toast('⚠️ Sin conexión con el panel'); });
}

/* ---------- ⚙️ ADMINISTRAR UN BOT (slots, grupos, anti-ban, IA, seguimiento) ---------- */
function abrirAdmin(url){ MGR={url:url,d:null,abierto:null,busca:''}; window.scrollTo(0,0); refrescarAdmin(); }
function cerrarAdmin(){ MGR=null; ultimo=''; if(SES==='admin')pintarAdmin(); else iniciar(); }
function refrescarAdmin(){
  if(!MGR)return;
  api('GET',MGR.url).then(function(r){
    if(!MGR)return;
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); if(!MGR.d)cerrarAdmin(); return; }
    var s=JSON.stringify(r.data); if(s===MGR.ult)return; MGR.ult=s; MGR.d=r.data; pintarMgr();
  }).catch(function(){});
}
function mgrPost(cuerpo,msg){
  if(pidiendo)return Promise.resolve(null); pidiendo=true;
  return api('POST',MGR.url,cuerpo).then(function(r){
    pidiendo=false;
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); return null; }
    if(msg)toast(msg); MGR.abierto=null; MGR.d=r.data; MGR.ult=JSON.stringify(r.data); pintarMgr(); return r;
  }).catch(function(){ pidiendo=false; toast('⚠️ Sin conexión con el panel'); });
}
function minDe(t){
  t=String(t||'').trim().toLowerCase().replace(/\s+/g,'');
  var m=t.match(/^(\d+(?:\.\d+)?)(m|min|h|hr|hrs|d|dias?)?$/); if(!m)return null;
  var v=parseFloat(m[1]),u=m[2]||'m';
  return Math.round(u[0]==='h'?v*60:u[0]==='d'?v*1440:v);
}
function fmtMinP(m){ if(!m)return 'sin intervalo'; if(m%1440===0)return 'cada '+(m/1440)+' d'; if(m%60===0)return 'cada '+(m/60)+' h'; return m>60?'cada '+Math.floor(m/60)+' h '+(m%60)+' min':'cada '+m+' min'; }
function sec(titulo,kids){ return h('div',{class:'card'},[h('div',{class:'num',text:titulo})].concat(kids)); }
function fila(lbl,inp){ return h('label',{class:'chk',style:'flex-direction:column;align-items:stretch;gap:4px'},[h('span',{class:'muted',text:lbl}),inp]); }
var TA='width:100%;background:#0f0f1a;border:1px solid var(--line);color:var(--tx);border-radius:12px;padding:12px;font:inherit;font-size:15px';
function fchP(ms){ try{ return new Date(ms).toLocaleString('es-MX',{timeZone:MGR.d.zona||undefined,weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true}); }catch(e){ return new Date(ms).toLocaleString(); } }
function dtLocal(ms){ var d=new Date(ms-new Date(ms).getTimezoneOffset()*60000); return d.toISOString().slice(0,16); }
function slotCard(x){
  var d=MGR.d, ab=MGR.abierto, kids=[];
  kids.push(h('div',{class:'row sb'},[h('div',{class:'num',text:'📢 Slot '+x.n}),h('span',{class:'chip '+(x.enviando?'warn':x.activo?'ok':'bad'),text:x.enviando?'📤 Enviando '+x.enviando.i+'/'+x.enviando.total:x.activo?'🟢 Activo':'🔴 Detenido'})]));
  if(x.enviando)kids.push(h('div',{style:'height:6px;border-radius:3px;background:rgba(127,127,127,.2);margin:6px 0'},[h('div',{style:'height:6px;border-radius:3px;background:#8b5cf6;width:'+Math.max(3,Math.round(x.enviando.i/Math.max(1,x.enviando.total)*100))+'%'})]));
  kids.push(h('p',{class:'muted',style:'white-space:pre-wrap;max-height:110px;overflow:hidden;margin:8px 0',text:(x.tipo!=='texto'?({imagen:'🖼️ ',video:'🎬 ',audio:'🎵 ',documento:'📄 ',sticker:'🌟 '}[x.tipo]||'📎 '):'')+(x.texto||'(sin texto)')}));
  kids.push(h('div',{class:'stats'},[h('span',{text:'⏱️ '+fmtMinP(x.intervaloMin)+(x.horas.length?' · '+x.horas.join(', '):'')}),h('span',{text:'👥 '+x.destinos+' grupos'+(x.grupos==='todos'?' (todos)':'')}),h('span',{text:'📨 '+x.enviados}),x.fallos?h('span',{text:'⚠️ '+x.fallos+' fallos'}):null,x.proximo?h('span',{text:'⏭️ en '+x.proximo}):null,x.variantes?h('span',{text:'🔀 '+x.variantes+' variantes'}):null]));
  if(x.unaVez)kids.push(h('div',{class:'stats'},[h('span',{text:'🗓️ Sale una vez: '+fchP(x.unaVez)})]));
  kids.push(h('div',{class:'acts'},[
    h('button',{class:x.activo?'':'p',text:x.activo?'⏹ Detener':'▶️ Iniciar',onclick:function(){ mgrPost({acc:'slot',n:x.n,activo:!x.activo},x.activo?'Slot '+x.n+' detenido':'🚀 Slot '+x.n+' iniciado'); }}),
    h('button',{text:'⏱️ Cada…',onclick:function(){ var t=prompt('¿Cada cuánto se manda el slot '+x.n+'?\nEj. 30m · 90m · 2h · 1d   (0 = quitar)\nMínimo 5 minutos.',x.intervaloMin?String(x.intervaloMin)+'m':''); if(t===null)return; var m=t.trim()==='0'?0:minDe(t); if(m===null){toast('No entendí el tiempo');return;} mgrPost({acc:'slot',n:x.n,intervaloMin:m},'Tiempo guardado'); }}),
    x.tipo!=='sticker'&&x.tipo!=='audio'?h('button',{text:'✏️ Texto',onclick:function(){ MGR.abierto='t'+x.n; pintarMgr(); }}):null,
    h('button',{text:x.tipo==='texto'?'🖼️ Poner foto/video':'🖼️ Cambiar foto/video',onclick:function(){ elegirArchivo(function(a){ toast('Subiendo…'); mgrPost({acc:'media',n:x.n,archivo:a},'Foto/video del slot '+x.n+' actualizado'); }); }}),
    h('button',{text:'👥 Grupos',onclick:function(){ MGR.abierto='g'+x.n; MGR.sel=x.grupos==='todos'?'todos':x.grupos.slice(); MGR.busca=''; pintarMgr(); }}),
    h('button',{text:'⏰ Horas fijas',onclick:function(){ var t=prompt('¿A qué horas exactas sale el slot '+x.n+'? (formato 24 h, hora de México)\nEj. 08:00, 14:30, 20:00\nDéjalo vacío para quitarlas.',x.horas.join(', ')); if(t===null)return; mgrPost({acc:'slot',n:x.n,horas:t},t.trim()?'⏰ Horas guardadas':'Horas fijas quitadas'); }}),
    h('button',{text:'🗓️ Programar',onclick:function(){ MGR.abierto='p'+x.n; pintarMgr(); }}),
    x.tipo!=='sticker'&&x.tipo!=='audio'?h('button',{text:'🔀 Variantes'+(x.variantes?' ('+x.variantes+')':''),onclick:function(){ MGR.abierto='v'+x.n; pintarMgr(); }}):null,
    h('button',{text:'📤 Enviar ya',onclick:function(){ if(confirm('¿Mandar el slot '+x.n+' ahora a '+x.destinos+' grupos?'))mgrPost({acc:'enviarya',n:x.n},'📤 Enviándose'); }}),
    h('button',{class:'d',text:'🗑',title:'Borrar anuncio',onclick:function(){ if(confirm('¿Borrar el anuncio del slot '+x.n+'? No se puede deshacer.'))mgrPost({acc:'borrar',n:x.n},'Slot '+x.n+' borrado'); }})
  ]));
  if(ab==='t'+x.n){
    var ta=h('textarea',{rows:'8',style:TA}); ta.value=x.texto;
    kids.push(h('div',{style:'margin-top:10px'},[ta,h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar texto',onclick:function(){ mgrPost({acc:'slot',n:x.n,texto:ta.value},'Texto guardado'); }}),h('button',{text:'Cancelar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])]));
  }
  if(ab==='p'+x.n){
    var dt=h('input',{type:'datetime-local'}); dt.value=dtLocal(x.unaVez||Date.now()+3600000);
    function cuando(){ var v=dt.value?new Date(dt.value).getTime():NaN; if(!(v>0)){ toast('Elige fecha y hora'); return null; } return v; }
    kids.push(h('div',{style:'margin-top:10px'},[h('p',{class:'muted',text:'🗓️ Elige cuándo. «Una vez» lo manda solo en ese momento (ideal para recordatorios y promos) sin cambiar su horario normal. «Empezar» lo prende a esa hora y luego sigue su intervalo.'}),dt,
      h('div',{class:'acts'},[h('button',{class:'p',text:'📤 Mandar una vez a esa hora',onclick:function(){ var v=cuando(); if(v)mgrPost({acc:'programar',n:x.n,modo:'una',cuando:v},'🗓️ Programado: '+fchP(v)); }}),
        h('button',{text:'▶️ Empezar a esa hora',onclick:function(){ var v=cuando(); if(v)mgrPost({acc:'programar',n:x.n,modo:'seguir',cuando:v},'⏭️ Empieza: '+fchP(v)); }}),
        x.unaVez?h('button',{class:'d',text:'✖ Quitar programado',onclick:function(){ mgrPost({acc:'programar',n:x.n,modo:'cancelar'},'Programado quitado'); }}):null,
        h('button',{text:'Cancelar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])]));
  }
  if(ab==='v'+x.n){
    var vt=h('textarea',{rows:'6',style:TA,placeholder:'Escribe otra versión del mismo anuncio (cambia palabras, emojis, orden)…'});
    var lv=(x.varL||[]).map(function(t,i){ return h('div',{class:'card',style:'padding:10px;margin:8px 0'},[h('b',{text:'Variante '+(i+1)}),h('p',{class:'muted',style:'white-space:pre-wrap;max-height:90px;overflow:hidden;margin:6px 0',text:t}),h('button',{class:'d',text:'🗑 Borrar',onclick:function(){ mgrPost({acc:'variante',n:x.n,op:'del',i:i},'Variante borrada'); }})]); });
    kids.push(h('div',{style:'margin-top:10px'},[h('p',{class:'muted',text:'🔀 Las variantes se turnan con el anuncio original para que WhatsApp no vea siempre el mismo texto (menos riesgo de ban). Máximo 10.'})].concat(lv,[
      (x.varL||[]).length<10?vt:null,
      h('div',{class:'acts'},[(x.varL||[]).length<10?h('button',{class:'p',text:'➕ Agregar variante',onclick:function(){ mgrPost({acc:'variante',n:x.n,op:'add',texto:vt.value},'🔀 Variante agregada'); }}):null,
        (x.varL||[]).length>1?h('button',{class:'d',text:'🗑 Borrar todas',onclick:function(){ if(confirm('¿Borrar todas las variantes del slot '+x.n+'?'))mgrPost({acc:'variante',n:x.n,op:'del',i:'todas'},'Variantes borradas'); }}):null,
        h('button',{text:'Cerrar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])])));
  }
  if(ab==='g'+x.n){
    var bus=h('input',{placeholder:'Buscar grupo…'}); bus.value=MGR.busca||'';
    var lista=h('div',{class:'lista'});
    var cont=h('div',{class:'muted'});
    function cuenta(){ cont.textContent=(MGR.sel==='todos'?d.grupos.length:MGR.sel.length)+' de '+d.grupos.length+' grupos'; }
    function pintaLista(){
      var q=(MGR.busca||'').toLowerCase();
      lista.replaceChildren.apply(lista,d.grupos.filter(function(g){return !q||g.nombre.toLowerCase().indexOf(q)>=0;}).map(function(g){
        var c=h('input',{type:'checkbox'}); c.checked=MGR.sel==='todos'||MGR.sel.indexOf(g.id)>=0;
        c.onchange=function(){ if(MGR.sel==='todos')MGR.sel=d.grupos.map(function(z){return z.id;}); var i=MGR.sel.indexOf(g.id); if(c.checked&&i<0)MGR.sel.push(g.id); if(!c.checked&&i>=0)MGR.sel.splice(i,1); cuenta(); };
        return h('label',{class:'chk'},[c,g.nombre]);
      }));
    }
    bus.oninput=function(){ MGR.busca=bus.value; pintaLista(); };
    cuenta(); pintaLista();
    kids.push(h('div',{style:'margin-top:10px'},[
      h('div',{class:'acts'},[h('button',{text:'✅ Todos',onclick:function(){ MGR.sel='todos'; pintarMgr(); }}),h('button',{text:'⬜ Ninguno',onclick:function(){ MGR.sel=[]; pintarMgr(); }})]),
      bus,cont,lista,
      h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar grupos',onclick:function(){ mgrPost({acc:'slot',n:x.n,grupos:MGR.sel==='todos'||MGR.sel.length===d.grupos.length?'todos':MGR.sel},'Grupos guardados'); }}),h('button',{text:'Cancelar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])
    ]));
  }
  return h('div',{class:'card'},kids);
}
/* 📋 Tablero tipo CRM: cada cliente de la IA en su columna; se mueven con un toque */
function tableroCRM(L){
  var E=[['interesado','💬 Interesados'],['listo','🛒 Listos para comprar'],['seguimiento','⏰ En seguimiento'],['humano','🙋 Con una persona'],['comprado','✅ Compraron'],['frio','🧊 Fríos']];
  if(!L.length)return sec('📋 Clientes (tablero)',[h('p',{class:'muted',text:'Aquí verás a cada cliente que le escribe a tu vendedor IA, ordenado solo: interesados, listos para comprar, en seguimiento, con una persona y los que ya compraron.'})]);
  var cols=E.map(function(e){
    var xs=L.filter(function(x){return x.etapa===e[0];});
    var cards=xs.slice(0,30).map(function(x){
      var sel=h('select',{style:'width:100%;margin-top:6px;font-size:12px'},E.map(function(o){ var op=h('option',{value:o[0],text:'Mover a: '+o[1]}); if(o[0]===x.etapa)op.selected=true; return op; }));
      sel.onchange=function(){ mgrPost({acc:'crm',clave:x.clave,etapa:sel.value},'Cliente movido'); };
      var hijos=[h('b',{text:(x.nombre?x.nombre+' · ':'')+'+'+x.clave,style:'display:block;font-size:13px'}),h('small',{class:'muted',text:'hace '+x.hace+' · '+x.msgs+' mensajes',style:'display:block'}),h('p',{text:x.ult||'(sin texto)',style:'margin:6px 0;font-size:12.5px;opacity:.85'}),
        h('div',{class:'acts'},[h('a',{text:'💬 WhatsApp',href:'https://wa.me/'+x.clave,target:'_blank',class:'btn',style:'font-size:12px;padding:6px 10px'}),x.etapa==='humano'?h('button',{text:'🤖 Devolver a la IA',style:'font-size:12px;padding:6px 10px',onclick:function(){ mgrPost({acc:'crm',clave:x.clave,etapa:'interesado'},'🤖 La IA lo vuelve a atender'); }}):null].filter(Boolean)),sel];
      return h('div',{class:'card',style:'padding:10px;margin:8px 0'},hijos);
    });
    return h('div',{style:'flex:0 0 240px;max-width:240px;background:rgba(255,255,255,.03);border-radius:12px;padding:8px'},[h('b',{text:e[1]+' ('+xs.length+')',style:'font-size:13px'})].concat(cards.length?cards:[h('p',{class:'muted',text:'—',style:'font-size:12px'})]));
  });
  var tot=L.length, listos=L.filter(function(x){return x.etapa==='listo';}).length, hum=L.filter(function(x){return x.etapa==='humano';}).length;
  return sec('📋 Clientes (tablero)',[h('div',{class:'stats'},[h('span',{text:'👥 '+tot+' clientes'}),h('span',{text:'🛒 '+listos+' listos para comprar'}),h('span',{text:'🙋 '+hum+' te esperan'})]),
    h('p',{class:'muted',text:'La IA los acomoda sola según la plática. Mayoreo, precio especial o quejas te los pasa a ti (🙋) y deja de contestar en ese chat hasta que los devuelvas.'}),
    h('div',{style:'display:flex;gap:10px;overflow-x:auto;padding-bottom:6px'},cols)]);
}
function pintarMgr(){
  var d=MGR.d; if(!d)return;
  var kids=[h('header',null,[h('h1',null,['⚙️ '+pos(d.numero),h('small',{text:(d.nombre||'')+' · '+(d.conectado?'🟢 conectado':'🔴 desconectado')})]),h('button',{text:'← Volver',onclick:cerrarAdmin})])];
  kids.push(h('div',{class:'stats'},[h('span',{text:'📨 '+d.enviosHoy+' envíos hoy'}),h('span',{text:'👥 '+d.grupos.length+' grupos'}),h('span',{text:'📦 '+d.slots.length+' de '+d.limite+' slots'}),d.pausaHasta?h('span',{text:'⏸️ en pausa '+d.pausaHasta,style:'color:#f59e0b;font-weight:700'}):null]));
  kids.push(h('div',{class:'acts',style:'margin:10px 0 14px'},[
    h('button',{class:'p',text:'▶️ Iniciar todos',onclick:function(){ mgrPost({acc:'todos',activo:true},'🚀 Slots iniciados'); }}),
    h('button',{text:'⏹ Detener todos',onclick:function(){ if(confirm('¿Detener todos los slots?'))mgrPost({acc:'todos',activo:false},'Slots detenidos'); }}),
    d.slots.length?h('button',{text:'📣 Difundir todos ya',onclick:function(){ if(confirm('¿Mandar AHORA todos tus anuncios ('+d.slots.length+') una vez a sus grupos?'))mgrPost({acc:'difundir'},'📣 Difundiendo '+d.slots.length+' anuncio'+(d.slots.length>1?'s':'')); }}):null,
    d.slots.length?h('button',{text:'🗓️ Programar todos',onclick:function(){ MGR.abierto='ptodos'; pintarMgr(); }}):null,
    h('button',{text:d.pausaHasta?'▶️ Quitar pausa':'⏸️ Pausa',onclick:function(){ if(d.pausaHasta)return mgrPost({acc:'pausa',horas:0},'Pausa quitada'); var t=prompt('¿Cuántas horas pausar los envíos? (ej. 2)'); if(t===null)return; mgrPost({acc:'pausa',horas:parseFloat(t)||0},'⏸️ En pausa'); }})
  ]));
  if(!d.slots.length)kids.push(h('p',{class:'muted',text:'Todavía no tienes anuncios. Crea uno abajo o guárdalo por WhatsApp con '+d.prefijo+'setspam 1.'}));
  d.slots.forEach(function(x){ kids.push(slotCard(x)); });
  if(d.vacio){
    if(MGR.abierto==='nuevo'){
      var ta=h('textarea',{rows:'7',placeholder:'Escribe tu anuncio…',style:TA});
      var iv=h('input',{placeholder:'Cada cuánto (ej. 2h, 90m)'});
      if(MGR.borrador){ ta.value=MGR.borrador.t; iv.value=MGR.borrador.i; }
      var arch=MGR.archNuevo||null;
      var info=h('p',{class:'muted',text:arch?'📎 '+(arch.mime.indexOf('video')===0?'🎬 ':'🖼️ ')+arch.nombre+' (listo)':'Opcional: agrega una foto o un video (máx. 16 MB). El texto va como pie de foto.'});
      kids.push(sec('➕ Anuncio nuevo (slot '+d.vacio+')',[ta,iv,info,h('div',{class:'acts'},[h('button',{text:arch?'🔄 Cambiar foto/video':'🖼️ Agregar foto o video',onclick:function(){ MGR.borrador={t:ta.value,i:iv.value}; elegirArchivo(function(a){ MGR.archNuevo=a; pintarMgr(); }); }}),arch?h('button',{text:'Quitar',onclick:function(){ MGR.borrador={t:ta.value,i:iv.value}; MGR.archNuevo=null; pintarMgr(); }}):null]),h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar',onclick:function(){ if(arch)toast('Subiendo…'); mgrPost({acc:'nuevo',texto:ta.value,intervaloMin:minDe(iv.value)||0,archivo:arch||undefined},'Anuncio guardado en el slot '+d.vacio).then(function(r){ if(r){ MGR.archNuevo=null; MGR.borrador=null; } }); }}),h('button',{text:'Cancelar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])]));
    } else kids.push(h('div',{class:'acts',style:'margin-bottom:14px'},[h('button',{text:'➕ Anuncio nuevo de texto',onclick:function(){ MGR.abierto='nuevo'; pintarMgr(); }})]));
  }
  if(MGR.abierto==='ptodos'){
    var dta=h('input',{type:'datetime-local'}); dta.value=dtLocal(Date.now()+3600000);
    var cu=function(){ var v=dta.value?new Date(dta.value).getTime():NaN; if(!(v>0)){ toast('Elige fecha y hora'); return null; } return v; };
    kids.push(sec('🗓️ Programar todos los anuncios',[h('p',{class:'muted',text:'«Una vez» manda todos tus anuncios solo en ese momento. «Empezar» los prende a esa hora y siguen su intervalo.'}),dta,
      h('div',{class:'acts'},[h('button',{class:'p',text:'📤 Todos una vez a esa hora',onclick:function(){ var v=cu(); if(v)mgrPost({acc:'programar',n:'todos',modo:'una',cuando:v},'🗓️ Programados: '+fchP(v)); }}),
        h('button',{text:'▶️ Empezar todos a esa hora',onclick:function(){ var v=cu(); if(v)mgrPost({acc:'programar',n:'todos',modo:'seguir',cuando:v},'⏭️ Empiezan: '+fchP(v)); }}),
        h('button',{class:'d',text:'✖ Quitar programados',onclick:function(){ mgrPost({acc:'programar',n:'todos',modo:'cancelar'},'Programados quitados'); }}),
        h('button',{text:'Cancelar',onclick:function(){ MGR.abierto=null; pintarMgr(); }})])]));
  }
  (function(){
    var sel=h('select',{style:'padding:12px;border-radius:12px;background:rgba(127,127,127,.12);color:inherit;border:1px solid rgba(127,127,127,.3);font:inherit'},(d.estilos||[]).map(function(e){ var o=h('option',{value:String(e.n),text:e.n+'. '+e.nombre}); if(e.n===d.estilo)o.selected=true; return o; }));
    var em=h('input',{value:d.emoji||'📢',style:'max-width:90px'});
    var pv=h('pre',{style:'white-space:pre-wrap;font-family:inherit;background:rgba(127,127,127,.12);padding:10px;border-radius:10px;margin:8px 0;font-size:13px'});
    function prev(){ var e=(d.estilos||[]).filter(function(z){return String(z.n)===sel.value;})[0]; pv.textContent=e?e.ej.split(d.emoji||'📢').join(em.value||'📢'):''; }
    sel.onchange=prev; em.oninput=prev; prev();
    kids.push(sec('🎨 Estilo y emoji de los anuncios',[fila('Estilo',sel),fila('Emoji',em),h('p',{class:'muted',text:'Así se verá:'}),pv,
      h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar',onclick:function(){ mgrPost({acc:'estilo',estilo:sel.value,emoji:em.value},'🎨 Estilo guardado'); }})])]));
  })();
  kids.push(h('div',{class:'card'},[saludFila2(d.salud),bloqueAvisos({numero:d.numero,tg:d.tg,respaldo:d.respaldo},MGR.url.replace(/\/admin$/,''))]));
  var a=d.antiBan, i1=h('input',{type:'number',value:String(a.min)}), i2=h('input',{type:'number',value:String(a.max)}), i3=h('input',{type:'number',value:String(a.tope)});
  kids.push(sec('🛡️ Anti-ban',[fila('Pausa mínima entre grupos (segundos)',i1),fila('Pausa máxima entre grupos (segundos)',i2),fila('Tope de envíos por grupo al día (0 = sin tope)',i3),h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar',onclick:function(){ mgrPost({acc:'antiban',min:i1.value,max:i2.value,tope:i3.value},'Anti-ban guardado'); }})])]));
  var nc=d.nocturno, cn=h('input',{type:'checkbox'}); cn.checked=!!nc.activo; var n1=h('input',{type:'time',value:nc.desde}), n2=h('input',{type:'time',value:nc.hasta});
  kids.push(sec('🌙 Horario nocturno (no manda anuncios)',[h('label',{class:'chk'},[cn,'Activado']),fila('Desde',n1),fila('Hasta',n2),h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar',onclick:function(){ mgrPost({acc:'nocturno',activo:cn.checked,desde:n1.value,hasta:n2.value},'Nocturno guardado'); }})])]));
  var ia=d.ia, ca=h('input',{type:'checkbox'}); ca.checked=ia.activo; ca.onchange=function(){ mgrPost({acc:'ia',activo:ca.checked},ca.checked?'🤖 Vendedor IA prendido':'Vendedor IA apagado'); };
  var cv=h('input',{type:'checkbox'}); cv.checked=ia.voz; cv.onchange=function(){ mgrPost({acc:'ia',voz:cv.checked},cv.checked?'🔊 Contestará audios con audio':'Contestará audios con texto'); };
  kids.push(sec('🤖 Vendedor IA (por privado)',[h('label',{class:'chk'},[ca,'Atiende sola a los clientes']),h('label',{class:'chk'},[cv,'🔊 Si el cliente manda audio, contestar también con audio']),h('p',{class:'muted',text:ia.tieneInfo?'🎧 Las notas de voz de los clientes ya las escucha y entiende.':'⚠️ Falta la información de tu negocio: mándala por WhatsApp con '+d.prefijo+'autoia info …'})]));
  var sg=ia.seg, cs=h('input',{type:'checkbox'}); cs.checked=sg.on;
  var sh=h('input',{type:'number',value:String(sg.horas)}), st=h('textarea',{rows:'3',placeholder:'Vacío = la IA lo escribe según lo que preguntó cada cliente',style:TA}), sp=h('input',{placeholder:'Ej. 10% de descuento si compras hoy'});
  st.value=sg.texto; sp.value=sg.promo;
  kids.push(sec('📩 Seguimiento automático',[h('p',{class:'muted',text:'A quien te preguntó por privado y no compró, le escribe UNA vez pasadas las horas que pongas (de 10 am a 9 pm).'}),
    h('div',{class:'stats'},[h('span',{text:'📤 '+sg.enviados+' enviados'}),h('span',{text:'💬 '+sg.resp+' contestaron'}),h('span',{text:'💰 '+sg.ventas+' compraron'}),h('span',{text:'⏳ '+sg.pend+' listos ahora'})]),
    h('label',{class:'chk'},[cs,'Prendido']),fila('Horas después de la última respuesta (1 a 72)',sh),fila('Mensaje fijo (opcional)',st),fila('Promo para animarlos (opcional)',sp),
    h('div',{class:'acts'},[h('button',{class:'p',text:'💾 Guardar',onclick:function(){ mgrPost({acc:'seg',on:cs.checked,horas:sh.value,texto:st.value,promo:sp.value},'Seguimiento guardado'); }})])]));
  kids.push(tableroCRM(d.crm||[]));
  app.replaceChildren(h('div',{class:'wrap'},kids));
}

/* ---------- LOGIN ---------- */
function vistaLogin(){
  clearInterval(timer); timer=null;
  var inp=h('input',{type:'password',placeholder:'Tu clave de acceso',autocomplete:'current-password'});
  var err=h('div',{class:'err'});
  function entrar(){
    err.textContent='';
    api('POST','/api/login',{clave:inp.value}).then(function(r){ if(r.ok){iniciar();} else err.textContent=r.data.error||'Error'; });
  }
  inp.onkeydown=function(e){ if(e.key==='Enter')entrar(); };
  app.replaceChildren(h('div',{class:'wrap'},[
    h('header',null,[h('h1',null,['🕷️ Panel de bots',h('small',{text:'Entra con tu clave'})])]),
    h('div',{class:'card'},[inp,h('div',{class:'acts'},[h('button',{class:'p',text:'Entrar',onclick:entrar})]),err])
  ]));
  inp.focus();
}

/* ---------- inicio: decide si eres admin o cliente ---------- */
function iniciar(){
  clearInterval(timer); timer=null; ultimo='';
  api('GET','/api/maestro').then(function(r){
    if(r.ok){ SES='admin'; D=r.data; pintarAdmin(); arrancar(); return; }
    api('GET','/api/mio').then(function(r2){
      if(r2.ok){ SES='cliente'; ultimo=JSON.stringify(r2.data); pintarCliente(r2.data); arrancar(); }
      else vistaLogin();
    });
  }).catch(function(){ toast('⚠️ Sin conexión con el panel'); });
}
function arrancar(){ if(!timer)timer=setInterval(cargar,3000); }
function enEdicion(){ var a=document.activeElement; return !!a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'); }

function cargar(){
  if(MGR){ if(!enEdicion()&&!MGR.abierto)refrescarAdmin(); return; }
  if(MODO==='enlace'){
    return api('GET','/api/estado').then(function(r){
      if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); return; }
      var s=JSON.stringify(r.data); if(s===ultimo)return; ultimo=s;
      vistaEnlace(r.data.bot); arrancar();
    }).catch(function(){});
  }
  if(SES==='admin'){
    api('GET','/api/maestro').then(function(r){
      if(r.status===401){ iniciar(); return; }
      if(!r.ok)return;
      D=r.data; var s=JSON.stringify(D); if(s===ultimo)return; ultimo=s;
      if(TAB==='bots'||(TAB==='servidores'&&!enEdicion()))pintarAdmin();
    }).catch(function(){});
  } else if(SES==='cliente'){
    api('GET','/api/mio').then(function(r){
      if(r.status===401){ iniciar(); return; }
      if(!r.ok)return;
      var s=JSON.stringify(r.data); if(s===ultimo||enEdicion())return; ultimo=s; pintarCliente(r.data);
    }).catch(function(){});
  }
}

/* ---------- ADMIN MAESTRO ---------- */
function irTab(t){
  TAB=t;
  if(t==='clientes'){ api('GET','/api/clientes').then(function(r){ if(r.ok){CLI=r.data.clientes;} pintarAdmin(); }); }
  else pintarAdmin();
}
function pintarAdmin(){
  var vals={}, foco=document.activeElement&&document.activeElement.id;
  [].forEach.call(document.querySelectorAll('input[id^="nuevo-"]'),function(i){vals[i.id]=i.value;});
  var nb=0; D.servidores.forEach(function(s){nb+=s.bots.length;});
  var tabs=h('div',{class:'tabs'},[['bots','🤖 Bots'],['clientes','🧑 Clientes'],['servidores','🖥️ Servidores']].map(function(t){
    return h('button',{class:TAB===t[0]?'p':'',text:t[1],onclick:function(){irTab(t[0]);}});
  }));
  var cuerpo;
  if(TAB==='clientes')cuerpo=cuerpoClientes();
  else if(TAB==='servidores')cuerpo=cuerpoServidores();
  else cuerpo=cuerpoBots();
  app.replaceChildren(h('div',{class:'wrap'},[
    h('header',null,[h('h1',null,['🕷️ Panel maestro',h('small',{text:D.servidores.length+' servidor'+(D.servidores.length===1?'':'es')+' · '+nb+' números'})]),h('button',{text:'Salir',onclick:salir})]),
    tabs
  ].concat(cuerpo)));
  Object.keys(vals).forEach(function(id){ var e=document.getElementById(id); if(e)e.value=vals[id]; });
  if(foco){ var f=document.getElementById(foco); if(f)f.focus(); }
}

/* --- pestaña Bots: un bloque por servidor --- */
function tarjetaNegocio(){
  var todos=[]; D.servidores.forEach(function(s){ (s.bots||[]).forEach(function(b){ todos.push({b:b,srv:s.nombre}); }); });
  var activos=todos.filter(function(x){return !x.b.vencido;});
  var mes=0, porV=0, nPorV=0, deuda=0, nDeuda=0, cobrado=0;
  todos.forEach(function(x){ cobrado+=x.b.pagado30||0; });
  activos.forEach(function(x){ mes+=x.b.precio||0; if(x.b.vence&&x.b.dias!==null&&x.b.dias<=30){porV+=x.b.precio||0;nPorV++;} });
  todos.filter(function(x){return x.b.vencido;}).forEach(function(x){ deuda+=x.b.precio||0; nDeuda++; });
  var caidos=todos.filter(function(x){return !x.b.conectado&&!x.b.vencido;}).length;
  var lista=todos.filter(function(x){return x.b.vence>0;}).sort(function(a,c){return a.b.vence-c.b.vence;}).slice(0,15);
  var kids=[
    h('div',{class:'row sb'},[h('div',{class:'num',text:'💼 Mi negocio'}),h('span',{class:'chip '+(caidos?'warn':'ok'),text:caidos?('🔴 '+caidos+' caído'+(caidos===1?'':'s')):'🟢 Todos arriba'})]),
    h('div',{class:'stats'},[h('span',{text:'🤖 '+activos.length+' activos'}),h('span',{text:'💵 Ingreso mensual: $'+mes}),h('span',{text:'⏳ Vencen en 30 d: '+nPorV+' ($'+porV+')'}),h('span',{text:'⛔ Vencidos: '+nDeuda+' ($'+deuda+')',style:nDeuda?'color:#ef4444;font-weight:700':''}),h('span',{text:'💰 Cobrado 30 d: $'+cobrado})]),
    h('div',{class:'acts'},[h('button',{class:'p',text:'⬆️ Actualizar todos los servidores (v'+(D.version||'?')+')',onclick:actualizarTodos})])
  ];
  var rank=todos.filter(function(x){return (x.b.envios30||0)>0;}).sort(function(a,c){return c.b.envios30-a.b.envios30;}).slice(0,10);
  if(rank.length){
    var mx=rank[0].b.envios30;
    kids.push(h('div',{class:'nm',text:'🏆 Ranking de envíos (últimos 30 días)'}));
    rank.forEach(function(x,i){
      var med=i===0?'🥇':i===1?'🥈':i===2?'🥉':(i+1)+'.';
      kids.push(h('div',{class:'row sb'},[h('span',{text:med+' '+pos(x.b.numero)}),h('span',{text:String(x.b.envios30)})]));
      kids.push(h('div',{style:'height:6px;border-radius:3px;background:rgba(127,127,127,.2);margin:-2px 0 6px'},[h('div',{style:'height:6px;border-radius:3px;background:#8b5cf6;width:'+Math.max(3,Math.round(x.b.envios30/mx*100))+'%'})]));
    });
    var sin=todos.filter(function(x){return !(x.b.envios30>0)&&!x.b.vencido&&x.b.conectado;}).length;
    if(sin)kids.push(h('div',{class:'muted',text:'😴 '+sin+' cliente'+(sin===1?'':'s')+' conectado'+(sin===1?'':'s')+' sin envíos en 30 días'}));
  }
  if(lista.length){
    kids.push(h('div',{class:'nm',text:'📅 Próximos vencimientos'}));
    lista.forEach(function(x){
      var b=x.b; var t=b.vencido?'⛔ vencido':(b.dias+' día'+(b.dias===1?'':'s'));
      var peligro=b.vencido||b.dias<=3;
      kids.push(h('div',{class:'row sb'},[h('span',{text:pos(b.numero)+(b.precio?' · $'+b.precio:'')}),h('span',{text:t,style:peligro?'color:#ef4444;font-weight:700':''})]));
    });
  }
  return h('div',{class:'card'},kids);
}
function actualizarTodos(){
  if(!confirm('Voy a enviar el código de ESTE servidor (v'+(D.version||'?')+') a todos los servidores conectados y reiniciarlos.\n\nLos bots se reconectan solos en ~30 s. ¿Continuar?'))return;
  toast('Enviando actualización…');
  api('POST','/api/actualizar',{ids:'todos'}).then(function(r){
    if(!r.ok){toast('⚠️ '+(r.data.error||'Error'));return;}
    var lineas=(r.data.resultado||[]).map(function(x){return (x.ok?'✅ ':'⚠️ ')+x.nombre+': '+x.msg;});
    alert(lineas.length?lineas.join('\n'):'No hay otros servidores conectados.');
    ultimo=''; setTimeout(function(){ api('GET','/api/maestro').then(function(m){ if(m.ok)D=m.data; pintarAdmin(); }); },6000);
  });
}
function cuerpoBots(){
  var inp=h('input',{id:'buscaBot',type:'search',inputmode:'numeric',placeholder:'🔎 Buscar bot por número…',autocomplete:'off'});
  inp.value=BUSCA;
  inp.oninput=function(){ BUSCA=inp.value; pintarAdmin(); };
  var fila=[inp];
  if(BUSCA)fila.push(h('button',{text:'✕',onclick:function(){ BUSCA=''; pintarAdmin(); }}));
  var buscador=h('div',{class:'card'},[h('div',{class:'addrow'},fila)]);
  if(BUSCA.replace(/\D/g,'')){
    var res=cuerpoBots2();
    if(!res.length)res=[h('div',{class:'card'},[h('p',{class:'muted',text:'Sin resultados para "'+BUSCA+'".'})])];
    return [buscador].concat(res);
  }
  return [buscador,tarjetaNegocio()].concat(cuerpoBots2());
}
function cuerpoBots2(){
  var q=BUSCA.replace(/\D/g,'');
  return D.servidores.map(function(s){
    var bots = q ? (s.bots||[]).filter(function(b){ return String(b.numero).indexOf(q)>=0; }) : (s.bots||[]);
    if(q && (!s.online || !bots.length)) return null; // al buscar, oculta servidores sin coincidencias
    var kids=[h('div',{class:'row sb'},[
      h('div',null,[h('div',{class:'num',text:'🖥️ '+s.nombre}),h('div',{class:'nm',text:s.online?(s.bots.length+' de '+s.max+' números'):(s.url||'Este servidor')})]),
      h('span',{class:'chip '+(s.online?'ok':'bad'),text:s.online?'🟢 En línea':'🔴 Sin respuesta'})
    ])];
    if(s.online && !q){
      var viejo=s.version&&D.version&&s.version!==D.version;
      var rc=s.recursos;
      if(rc){
        var rp=rc.ramTotalMB?rc.ramMB/rc.ramTotalMB:0, dp=rc.discoTotalGB?1-rc.discoLibreGB/rc.discoTotalGB:0;
        function bar(f,t){ var c=f>0.9?'#ef4444':f>0.75?'#f59e0b':'#22c55e'; return h('div',{style:'flex:1;min-width:140px'},[h('div',{class:'nm',text:t}),h('div',{style:'height:8px;border-radius:4px;background:rgba(127,127,127,.2)'},[h('div',{style:'height:8px;border-radius:4px;background:'+c+';width:'+Math.max(2,Math.round(Math.min(1,f)*100))+'%'})])]); }
        kids.push(h('div',{class:'stats',style:'gap:14px;align-items:flex-end'},[
          bar(rp,'💾 RAM '+rc.ramMB+' / '+rc.ramTotalMB+' MB ('+Math.round(rp*100)+'%)'),
          rc.discoTotalGB?bar(dp,'💽 Disco '+(rc.discoTotalGB-rc.discoLibreGB).toFixed(1)+' / '+rc.discoTotalGB+' GB'):null,
          h('span',{text:'⚙️ CPU '+rc.cpu+' · 📁 datos '+rc.datosMB+' MB'}),
          (rp>0.9||dp>0.9)?h('span',{text:'⚠️ Recursos al límite',style:'color:#ef4444;font-weight:700'}):null
        ]));
      }
      kids.push(h('div',{class:'stats'},[
        h('span',{text:'🧾 v'+(s.version||'vieja'),style:(viejo||!s.version)?'color:#f59e0b;font-weight:700':''}),
        s.mantenimiento?h('span',{text:'🛠️ EN MANTENIMIENTO',style:'color:#ef4444;font-weight:700'}):null,
        h('button',{text:s.mantenimiento?'▶️ Quitar mantenimiento':'🛠️ Mantenimiento',onclick:function(){
          if(!confirm(s.mantenimiento?'¿Reanudar los envíos de este servidor?':'¿Pausar TODOS los envíos de este servidor? (los comandos siguen funcionando)'))return;
          accion('POST','/api/srv/'+s.id+'/sistema/mantenimiento',{activo:!s.mantenimiento},s.mantenimiento?'Envíos reanudados':'Mantenimiento activado');
        }})
      ]));
    }
    if(!s.online){
      kids.push(h('div',{class:'err',text:'⚠️ '+(s.error||'No responde')}),h('p',{class:'muted',text:'Revisa la dirección y la clave en la pestaña Servidores.'}));
      return h('div',{class:'srv'},kids);
    }
    if(!q){
      var inp=h('input',{id:'nuevo-'+s.id,type:'tel',inputmode:'numeric',placeholder:'Agregar número. Ej. 5215512345678'});
      kids.push(h('div',{class:'addrow'},[inp,h('button',{class:'p',text:'Agregar',onclick:function(){
        if(!inp.value.trim())return toast('Escribe el número');
        accion('POST','/api/srv/'+s.id+'/bots',{numero:inp.value},'Pidiendo código…');
      }})]));
      if(!s.bots.length)kids.push(h('p',{class:'muted',text:'Aún no hay números en este servidor.'}));
    }
    bots.forEach(function(b){ kids.push(tarjetaAdmin(b,s.id)); });
    return h('div',{class:'srv'},kids);
  }).filter(Boolean);
}
function saludFila(b){
  var s=b.salud; if(!s||!b.conectado)return null;
  var ev=s.evento, ico='🟢', t='recibe normal';
  if(ev>1200){ico='🔴';t='sin recibir hace '+Math.round(ev/60)+' min → Revincular';}
  else if(ev>300){ico='🟡';t='sin recibir hace '+Math.round(ev/60)+' min';}
  var kids=[h('span',{text:ico+' Salud: '+t}),h('span',{text:'📨 hoy ✅'+s.hoyOk+' ❌'+s.hoyFail})];
  if(s.muertos)kids.push(h('span',{text:'🪦 '+s.muertos+' grupos fallan'}));
  if(s.sinDescifrar)kids.push(h('span',{text:'🔐 '+s.sinDescifrar+' sin descifrar'}));
  return h('div',{class:'stats'},kids);
}
function tarjetaAdmin(b,sid){
  var base='/api/srv/'+sid+'/bots/'+b.numero;
  var acts=[];
  if(!b.conectado)acts.push(h('button',{class:'p',text:b.codigo?'🔄 Pedir otro código':'🔗 Conectar / vincular',onclick:function(){accion('POST',base+'/conectar',{}, 'Pidiendo código…');}}));
  acts.push(h('button',{text:'🔑 Revincular',onclick:function(){
    if(confirm('Revincular '+pos(b.numero)+'?\n\nSe borran las claves de cifrado (útil si no responde o no descifra) y se pide un código nuevo. Los slots y anuncios se CONSERVAN.'+(b.conectado?'\n\nOjo: ahora está conectado y se desvinculará.':'')))
      accion('POST',base+'/revincular',{}, 'Pidiendo código nuevo…');
  }}));
  if(!b.detenido||b.conectado)acts.push(h('button',{text:'⏹ Detener',onclick:function(){ if(confirm('¿Detener '+pos(b.numero)+'? (no se desvincula)')) accion('POST',base+'/detener',{}, 'Detenido'); }}));
  acts.unshift(h('button',{class:'p',text:'⚙️ Administrar',onclick:function(){ abrirAdmin(base+'/admin'); }}));
  acts.push(h('button',{text:'📱 Cambiar número',onclick:function(){ cambiarNumero(base,b.numero); }}));
  acts.push(btnNombre(b,base+'/admin',{acc:'nombre'}));
  acts.push(h('button',{text:'🔗 Enlace del bot',onclick:function(){
    api('POST',base+'/enlace',{}).then(function(r){ if(r.ok)copiar(r.data.url,'📋 Enlace copiado'); else toast('⚠️ '+(r.data.error||'Error')); });
  }}));
  acts.push(h('button',{text:'👁️ Solo lectura',title:'Enlace para que el cliente vea su estado sin poder tocar nada',onclick:function(){
    api('POST',base+'/enlace',{lectura:true}).then(function(r){ if(r.ok)copiar(r.data.url,'📋 Enlace de solo lectura copiado'); else toast('⚠️ '+(r.data.error||'Error')); });
  }}));
  acts.push(h('button',{text:'💰 Pago',onclick:function(){
    var m=prompt('Pago recibido de '+pos(b.numero)+'\nEscribe el monto (ej. 150):'); if(m===null||m.trim()==='')return;
    var t=prompt('¿Renovar el servicio? Escribe 1m, 3m, 12m, 30d… o deja vacío para solo anotar el pago:')||'';
    accion('POST',base+'/ajustes',{pago:{monto:m.trim(),tiempo:t.trim()}},'Pago anotado');
  }}));
  acts.push(h('button',{text:'📅 Vence',onclick:function(){
    var t=prompt('Vencimiento de '+pos(b.numero)+'\nActual: '+(b.venceTxt||'sin vencimiento')+'\n\nEscribe: +30 (suma días) · 1m · 3m · 12m · prueba · 2027-03-15 · off');
    if(t)accion('POST',base+'/ajustes',{vence:t.trim()},'Vencimiento actualizado');
  }}));
  acts.push(h('button',{text:'💵 Precio',onclick:function(){
    var t=prompt('Lo que paga '+pos(b.numero)+' al mes\nActual: '+(b.precio||'sin definir')+'\n\nEscribe el monto:');
    if(t!==null&&t.trim()!=='')accion('POST',base+'/ajustes',{precio:t.trim()},'Precio guardado');
  }}));
  acts.push(h('button',{text:'📦 Límite slots',onclick:function(){
    var t=prompt('Máximo de slots para '+pos(b.numero)+'\nActual: '+b.limite+'\n\nEscribe un número (0 = sin límite extra):');
    if(t!==null&&t.trim()!=='')accion('POST',base+'/ajustes',{limiteSlots:t.trim()},'Límite actualizado');
  }}));
  acts.push(h('button',{class:'d',text:'🗑',title:'Eliminar',onclick:function(){
    var t=prompt('ELIMINAR '+pos(b.numero)+' borra su sesión, slots y anuncios para siempre.\n\nEscribe el número completo para confirmar:');
    if(t&&t.replace(/\D/g,'')===b.numero)accion('POST',base+'/eliminar',{confirmar:b.numero},'Eliminado'); else if(t)toast('El número no coincide');
  }}));
  var duenos=(D.asignados&&D.asignados[sid+'|'+b.numero])||[];
  return h('div',{class:'card'},[
    h('div',{class:'row sb'},[h('div',null,[h('div',{class:'num',text:pos(b.numero)}),h('div',{class:'nm',text:b.nombre||''})]),h('span',{class:'chip '+clase(b),text:etiqueta(b)})]),
    h('div',{class:'stats'},[h('span',{text:'👥 '+b.grupos+' grupos'}),h('span',{text:'📦 '+b.slots+' slots activos'}),h('span',{text:'📨 '+b.enviados+' enviados'}),b.uptime?h('span',{text:'⏱️ '+b.uptime}):null,duenos.length?h('span',{text:'👤 '+duenos.join(', ')}):null]),
    h('div',{class:'stats'},[h('span',{text:'📅 '+(b.venceTxt||'sin vencimiento'),style:b.vencido||(b.dias!==null&&b.dias<=3)?'color:#ef4444;font-weight:700':''}),h('span',{text:'📦 límite '+b.limite}),b.precio?h('span',{text:'💵 '+b.precio+'/mes'}):null,b.pagado30?h('span',{text:'💰 cobrado 30 d: $'+b.pagado30}):null,b.riesgo?h('span',{text:'🚨 en pausa por riesgo',style:'color:#ef4444;font-weight:700'}):null]),
    saludFila(b),
    bloqueCodigo(b),
    bloqueBaneo(b,base),
    saludFila2(b.saludNum),
    h('div',{class:'acts'},acts),
    grafica(b.serie)
  ]);
}

/* --- pestaña Clientes: cuentas con contraseña propia --- */
function recargarClientes(){
  api('GET','/api/clientes').then(function(r){ if(r.ok)CLI=r.data.clientes; ultimo=''; pintarAdmin(); });
}
function cliAccion(ruta,cuerpo,msg){
  api('POST',ruta,cuerpo).then(function(r){
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); if(r.status===401)iniciar(); return; }
    toast(msg); recargarClientes();
  }).catch(function(){toast('⚠️ Sin conexión con el panel');});
}
function claveAzar(){ var a='abcdefghjkmnpqrstuvwxyz23456789',s=''; for(var i=0;i<12;i++)s+=a[Math.floor(Math.random()*a.length)]; return s; }
function selectorBots(c){
  var marcas=[], lista=[];
  D.servidores.forEach(function(s){
    if(!s.bots.length)return;
    lista.push(h('div',{class:'muted sub',text:'🖥️ '+s.nombre}));
    s.bots.forEach(function(b){
      var cb=h('input',{type:'checkbox'});
      cb.checked=!!c&&c.bots.some(function(a){return a.srv===s.id&&a.numero===b.numero;});
      marcas.push({cb:cb,srv:s.id,numero:b.numero});
      lista.push(h('label',{class:'chk'},[cb,h('span',{text:pos(b.numero)+(b.nombre?' · '+b.nombre:'')})]));
    });
  });
  if(!lista.length)lista.push(h('p',{class:'muted',text:'Aún no hay números para asignar.'}));
  return {nodo:h('div',{class:'lista'},lista),leer:function(){ return marcas.filter(function(m){return m.cb.checked;}).map(function(m){return {srv:m.srv,numero:m.numero};}); }};
}
function cuerpoClientes(){
  var out=[];
  var nom=h('input',{type:'text',id:'nuevo-cli-nombre',placeholder:'Nombre del cliente (ej. Juan)'});
  var cla=h('input',{type:'text',id:'nuevo-cli-clave',placeholder:'Contraseña (vacía = se genera una fuerte)'});
  var sel=selectorBots(null);
  out.push(h('div',{class:'card'},[
    h('div',{class:'muted',text:'➕ Nueva cuenta de cliente'}),h('div',{style:'height:8px'}),
    nom,h('div',{style:'height:8px'}),cla,
    h('div',{class:'muted sub',text:'Números que podrá ver y vincular:'}),sel.nodo,
    h('div',{class:'acts'},[h('button',{class:'p',text:'Crear cuenta',onclick:function(){
      cliAccion('/api/clientes',{nombre:nom.value,clave:cla.value,bots:sel.leer()},'Cuenta creada');
    }})])
  ]));
  (CLI||[]).forEach(function(c){
    var n=h('input',{type:'text',value:c.nombre,placeholder:'Nombre'});
    var k=h('input',{type:'text',value:c.clave,placeholder:'Contraseña'});
    var s2=selectorBots(c);
    out.push(h('div',{class:'card'},[
      h('div',{class:'row sb'},[h('div',{class:'num',text:'🧑 '+c.nombre}),h('span',{class:'chip',text:c.bots.length+' número'+(c.bots.length===1?'':'s')})]),
      h('div',{style:'height:8px'}),
      h('div',{class:'muted',text:'Nombre'}),n,
      h('div',{class:'muted sub',text:'Contraseña de acceso'}),k,
      h('div',{class:'muted sub',text:'Números asignados:'}),s2.nodo,
      h('div',{class:'acts'},[
        h('button',{class:'p',text:'💾 Guardar',onclick:function(){ cliAccion('/api/clientes/'+c.id+'/guardar',{nombre:n.value,clave:k.value,bots:s2.leer()},'Guardado'); }}),
        h('button',{text:'📋 Copiar acceso',onclick:function(){ copiar('Panel de tus bots: '+location.origin+'/\nContraseña: '+c.clave,'📋 Acceso copiado'); }}),
        h('button',{text:'🎲 Nueva contraseña',onclick:function(){ k.value=claveAzar(); toast('Toca Guardar para aplicarla'); }}),
        h('button',{class:'d',text:'🗑',title:'Eliminar cuenta',onclick:function(){ if(confirm('¿Eliminar la cuenta de '+c.nombre+'?\n\nSus bots NO se borran, solo pierde el acceso al panel.'))cliAccion('/api/clientes/'+c.id+'/eliminar',{},'Cuenta eliminada'); }})
      ])
    ]));
  });
  if(!(CLI||[]).length)out.push(h('p',{class:'muted',text:'Todavía no has creado cuentas de cliente.'}));
  return out;
}

/* --- pestaña Servidores: otros hostings --- */
function cuerpoServidores(){
  var out=[];
  var tk=h('input',{id:'nuevo-tgtoken',type:'password',placeholder:'Token de @BotFather (123456:ABC…)'});
  var tgInfo=h('p',{class:'muted',text:'Cargando…'});
  api('GET','/api/telegram').then(function(r){ if(r.ok)tgInfo.textContent=r.data.token?'✅ Activo con @'+(r.data.bot||'?')+'. Tus clientes ponen su @ en su panel y les llegan los avisos.':'Crea un bot en Telegram con @BotFather → /newbot, copia el token y pégalo aquí. Usa un bot SOLO para esto (no el de tu tienda).'; });
  out.push(h('div',{class:'card'},[h('div',{class:'num',text:'📨 Avisos por Telegram'}),tgInfo,h('div',{class:'addrow'},[tk,h('button',{class:'p',text:'Guardar',onclick:function(){
    api('POST','/api/telegram',{token:tk.value}).then(function(r){ if(!r.ok)return toast('⚠️ '+(r.data.error||'Error')); tk.value=''; toast('✅ Listo: @'+r.data.bot); pintarAdmin(); });
  }})])]));
  D.servidores.forEach(function(s){
    var n=h('input',{type:'text',value:s.nombre,placeholder:'Nombre'});
    var acts=[h('button',{class:'p',text:'💾 Nombre',onclick:function(){ srvAccion(s.id,'guardar',{nombre:n.value},'Guardado'); }})];
    if(!s.local){
      acts.push(h('button',{text:'🔑 Cambiar clave/URL',onclick:function(){
        var u=prompt('Dirección del panel (déjala igual si no cambia):',s.url); if(u===null)return;
        var c=prompt('Clave de admin de ese servidor (vacío = no cambiar):',''); if(c===null)return;
        srvAccion(s.id,'guardar',{url:u,clave:c},'Actualizado');
      }}));
      acts.push(h('button',{class:'d',text:'🗑',title:'Quitar',onclick:function(){ if(confirm('¿Quitar "'+s.nombre+'" del panel maestro?\n\nSus bots siguen funcionando en ese servidor; solo dejas de verlos aquí.'))srvAccion(s.id,'eliminar',{},'Servidor quitado'); }}));
    }
    out.push(h('div',{class:'card'},[
      h('div',{class:'row sb'},[h('div',null,[h('div',{class:'num',text:'🖥️ '+(s.local?'Este servidor':s.nombre)}),h('div',{class:'nm',text:s.url||'Donde corre este panel'})]),h('span',{class:'chip '+(s.online?'ok':'bad'),text:s.online?'🟢 En línea':'🔴 Sin respuesta'})]),
      s.online?null:h('div',{class:'err',text:'⚠️ '+(s.error||'')}),
      h('div',{style:'height:8px'}),n,h('div',{class:'acts'},acts)
    ]));
  });
  var nn=h('input',{type:'text',id:'nuevo-srv-nombre',placeholder:'Nombre (ej. Hosting 2)'});
  var uu=h('input',{type:'text',id:'nuevo-srv-url',placeholder:'Dirección. Ej. http://123.45.67.89:5191'});
  var kk=h('input',{type:'password',id:'nuevo-srv-clave',placeholder:'Clave de admin de ese servidor'});
  out.push(h('div',{class:'card'},[
    h('div',{class:'muted',text:'➕ Conectar otro servidor'}),h('div',{style:'height:8px'}),
    nn,h('div',{style:'height:8px'}),uu,h('div',{style:'height:8px'}),kk,
    h('ol',{class:'steps'},[
      h('li',{text:'Sube este mismo bot al otro hosting y dale Iniciar.'}),
      h('li',{text:'En su consola anota el puerto (PANEL WEB listo → puerto ____) y la "Clave".'}),
      h('li',{text:'Cloudflare: crea un túnel NUEVO para ese hosting, pega su token (eyJ…) en tunel.txt y reinicia.'}),
      h('li',{text:'En ese túnel agrega la ruta: subdominio + clandesshop.com → Service URL http://localhost:PUERTO (http, no https).'}),
      h('li',{text:'Aquí escribe https://subdominio.clandesshop.com (sin :PUERTO) y la clave. Sin túnel: http://IP:PUERTO.'})
    ]),
    h('a',{href:'/guia',target:'_blank',style:'display:inline-block;margin:8px 0 4px;color:var(--ac)',text:'📘 Ver guía completa (errores y primer anuncio)'}),
    h('div',{class:'acts'},[h('button',{class:'p',text:'Conectar servidor',onclick:function(){
      if(!nn.value.trim()||!uu.value.trim()||!kk.value.trim())return toast('Llena los 3 campos');
      api('POST','/api/servidores',{nombre:nn.value,url:uu.value,clave:kk.value}).then(function(r){
        if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); return; }
        toast('✅ Servidor conectado'); nn.value='';uu.value='';kk.value=''; ultimo=''; api('GET','/api/maestro').then(function(m){ if(m.ok)D=m.data; pintarAdmin(); });
      });
    }})])
  ]));
  return out;
}
function srvAccion(id,acc,cuerpo,msg){
  api('POST','/api/servidores/'+id+'/'+acc,cuerpo).then(function(r){
    if(!r.ok){ toast('⚠️ '+(r.data.error||'Error')); return; }
    toast(msg); ultimo=''; api('GET','/api/maestro').then(function(m){ if(m.ok)D=m.data; pintarAdmin(); });
  });
}

/* ---------- CLIENTE CON CUENTA PROPIA ---------- */
function tarjetaCliente(b){
  var base='/api/mio/'+b.srv+'/'+b.numero;
  var card=[h('div',{class:'row sb'},[h('div',{class:'num',text:pos(b.numero)}),h('span',{class:'chip '+clase(b),text:etiqueta(b)})])];
  if(b.sinDatos){
    card.push(h('p',{class:'muted',text:'No puedo consultar este número ahora ('+b.estado+'). Intenta en un momento.'}));
    return h('div',{class:'card'},card);
  }
  if(b.nombre)card.push(h('div',{class:'nm',text:b.nombre}));
  if(b.conectado){
    card.push(h('div',{class:'stats'},[h('span',{text:'👥 '+b.grupos+' grupos'}),h('span',{text:'📦 '+b.slots+' slots activos'}),b.uptime?h('span',{text:'⏱️ '+b.uptime}):null]),h('div',{class:'stats'},[h('span',{text:'📅 '+(b.venceTxt||'sin vencimiento'),style:b.vencido||(b.dias!==null&&b.dias<=3)?'color:#ef4444;font-weight:700':''}),b.salud?h('span',{text:'📨 hoy ✅'+b.salud.hoyOk+' ❌'+b.salud.hoyFail}):null]));
  } else {
    card.push(h('p',{class:'muted',text:b.codigo?'Sigue los pasos con tu código:':'Este bot no está vinculado. Toca el botón para recibir un código y vincularlo desde TU WhatsApp.'}));
  }
  var bc=bloqueCodigo(b); if(bc)card.push(bc);
  var bb=bloqueBaneo(b,base); if(bb)card.push(bb);
  var acts=[];
  if(b.conectado)acts.push(h('button',{class:'p',text:'⚙️ Administrar mi bot',onclick:function(){ abrirAdmin(base+'/admin'); }}));
  acts.push(h('button',{text:'📱 Cambiar de número',onclick:function(){ cambiarNumero(base,b.numero); }}));
  acts.push(btnNombre(b,base+'/admin',{acc:'nombre'}));
  if(!b.conectado)acts.push(h('button',{class:'p',text:b.codigo?'🔄 Pedir otro código':'🔗 Vincular',onclick:function(){accion('POST',base+'/conectar',{}, 'Pidiendo código…');}}));
  acts.push(h('button',{text:'🔑 No responde / Revincular',onclick:function(){
    if(confirm('¿Revincular '+pos(b.numero)+'?\n\nSe desvincula este dispositivo y recibirás un código nuevo. Tus anuncios y slots se conservan.'))
      accion('POST',base+'/revincular',{confirmar:true}, 'Pidiendo código nuevo…');
  }}));
  card.push(h('div',{class:'acts'},acts));
  card.push(saludFila2(b.saludNum));
  card.push(grafica(b.serie));
  card.push(bloqueAvisos(b,base));
  return h('div',{class:'card'},card);
}
function pintarCliente(d){
  var ok=d.bots.filter(function(b){return b.conectado;}).length;
  var kids=[h('header',null,[h('h1',null,['🕷️ Mis bots',h('small',{text:d.nombre+' · '+ok+' de '+d.bots.length+' conectados'})]),h('button',{text:'Salir',onclick:salir})])];
  if(!d.bots.length)kids.push(h('p',{class:'muted',text:'Todavía no tienes números asignados. Avisa a tu proveedor.'}));
  d.bots.forEach(function(b){ kids.push(tarjetaCliente(b)); });
  app.replaceChildren(h('div',{class:'wrap'},kids));
}

/* ---------- ENLACE PRIVADO DE UN SOLO BOT (/c/token) ---------- */
function btnNombre(b,ruta,cuerpo){
  return h('button',{text:'✏️ Nombre del bot',onclick:function(){
    var t=prompt('¿Cómo se llama tu bot? Es el nombre que sale en el menú (máx. 40 letras).',b.nombre||'');
    if(t===null)return; t=t.trim(); if(t.length<2)return toast('Escribe al menos 2 letras');
    var c=cuerpo?Object.assign({},cuerpo,{nombre:t}):{nombre:t};
    accion('POST',ruta,c,'✏️ Nombre guardado: '+t);
  }});
}
function vistaEnlace(b){
  var kids=[];
  kids.push(h('header',null,[h('h1',null,['🕷️ Mi bot',h('small',{text:b.nombre||''})])]));
  var card=[
    h('div',{class:'row sb'},[h('div',{class:'num',text:pos(b.numero)}),h('span',{class:'chip '+clase(b),text:etiqueta(b)})]),
  ];
  if(b.conectado){
    card.push(h('div',{class:'big',text:'✅'}),h('p',{class:'muted',style:'text-align:center',text:'Tu bot está conectado y funcionando.'}),h('div',{class:'stats'},[h('span',{text:'👥 '+b.grupos+' grupos'}),h('span',{text:'📦 '+b.slots+' slots activos'}),b.uptime?h('span',{text:'⏱️ '+b.uptime}):null]));
  } else {
    card.push(h('p',{class:'muted',text:b.codigo?'Sigue los pasos con tu código:':'Tu bot no está vinculado. Toca el botón para recibir un código y vincularlo desde TU WhatsApp.'}));
  }
  var bc=bloqueCodigo(b); if(bc)card.push(bc);
  var acts=[];
  if(!b.conectado)acts.push(h('button',{class:'p',text:b.codigo?'🔄 Pedir otro código':'🔗 Vincular mi bot',onclick:function(){accion('POST','/api/conectar',{}, 'Pidiendo código…');}}));
  acts.push(h('button',{text:'🔑 No responde / Revincular',onclick:function(){
    if(confirm('¿Revincular tu bot?\n\nSe desvincula este dispositivo y recibirás un código nuevo. Tus anuncios y slots se conservan.'))
      accion('POST','/api/revincular',{confirmar:true}, 'Pidiendo código nuevo…');
  }}));
  acts.push(btnNombre(b,'/api/nombre'));
  card.push(h('div',{class:'acts'},acts));
  kids.push(h('div',{class:'card'},card));
  app.replaceChildren(h('div',{class:'wrap'},kids));
}

if(MODO==='enlace')cargar(); else iniciar();
</script>
</body>
</html>`
