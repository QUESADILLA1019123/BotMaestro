import fs from 'fs'
import path from 'path'
import pino from 'pino'
import config from '../config.js'
import { aplicarEstilo } from './estilos.js'
import { canalParaGrupos, canalParaRespuesta } from './canal.js'
import { VERSION } from './version.js'
import { registrarDia, revisarLogros, barra, pct, graficaTexto, fraseDelDia, tarjetaPerfil, tarjetaRonda, serieDias, preguntarIA, vozIA } from './extras.js'
import { pcmANotaDeVoz } from './descargas.js'
import { tgAviso } from './telegram.js'
import { ahora, enRango, sleep, rand, numDeJid, fmtDur, normNum } from './utils.js'
import { Tienda, mensajes, waDe } from './tienda.js'
import { emojiCmd } from './emoji.js'
import { datosCopiables } from './copiar.js'

/** Llena {grupo} {saludo} {dia} {fecha} {hora} y {opción1|opción2} en un texto */
export function llenarPlantilla (t, nombreGrupo = '') {
  if (typeof t !== 'string' || !t.includes('{')) return t
  const z = config.zonaHoraria
  const ahoraD = new Date()
  const hh = +new Intl.DateTimeFormat('es-MX', { timeZone: z, hour: '2-digit', hourCycle: 'h23' }).format(ahoraD)
  const v = {
    grupo: nombreGrupo,
    saludo: hh < 12 ? 'Buenos días' : hh < 19 ? 'Buenas tardes' : 'Buenas noches',
    dia: new Intl.DateTimeFormat('es-MX', { timeZone: z, weekday: 'long' }).format(ahoraD),
    fecha: new Intl.DateTimeFormat('es-MX', { timeZone: z, day: 'numeric', month: 'long' }).format(ahoraD),
    hora: new Intl.DateTimeFormat('es-MX', { timeZone: z, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahoraD)
  }
  return t
    .replace(/\{(grupo|saludo|dia|fecha|hora)\}/gi, (_, k) => v[k.toLowerCase()])
    .replace(/\{([^{}|]+(?:\|[^{}|]+)+)\}/g, (_, o) => { const l = o.split('|'); return l[Math.floor(Math.random() * l.length)].trim() })
}
const personalizar = (c, nombre) => {
  const o = { ...c }
  for (const k of ['text', 'caption']) if (typeof o[k] === 'string') o[k] = llenarPlantilla(o[k], nombre)
  return o
}

/* ───────────── Diagnóstico: por qué se desconectó / por qué falló un envío ───────────── */
const _attrs = e => { const d = e?.data; if (!d) return {}; if (d.attrs) return d.attrs; return typeof d === 'object' ? d : {} }
const _detalle = e => {
  const a = _attrs(e); const extra = []
  for (const k of ['reason', 'type', 'code', 'violation_type', 'expire', 'location', 'logout_reason']) if (a[k] !== undefined) extra.push(`${k}=${a[k]}`)
  const hijo = Array.isArray(e?.data?.content) ? e.data.content.map(c => c?.tag + (c?.attrs?.type ? ':' + c.attrs.type : '')).join(',') : ''
  return [e?.message, hijo, extra.join(' ')].filter(Boolean).join(' · ').slice(0, 220)
}
export function diagnosticoCierre (err) {
  const code = err?.output?.statusCode
  const a = _attrs(err); const txt = JSON.stringify(err?.data || {}) + ' ' + (err?.message || '')
  const quitado = /device_removed/.test(txt)
  const base = { code, detalle: _detalle(err) }
  if (code === 402 || /temporar/i.test(txt)) return { ...base, grave: true, icono: '⏳', titulo: 'BANEO TEMPORAL', txt: 'WhatsApp suspendió el número por un tiempo' + (a.expire ? ` (hasta ${new Date(+a.expire * 1000).toLocaleString('es-MX')})` : '') + '. No lo vuelvas a vincular hasta que termine.' }
  if (code === 403) return { ...base, grave: true, icono: '🚫', titulo: 'NÚMERO BANEADO / BLOQUEADO', txt: 'WhatsApp prohibió el acceso a este número' + (a.violation_type ? ` (motivo: ${a.violation_type})` : '') + '. Si en el teléfono sale «solicitar revisión», el número quedó en manos de soporte de WhatsApp.' }
  if (code === 401 && quitado) return { ...base, grave: true, icono: '📵', titulo: 'DISPOSITIVO QUITADO', txt: 'Alguien cerró la sesión en el teléfono (Dispositivos vinculados) o WhatsApp quitó el dispositivo. Si nadie lo cerró, revisa el teléfono: puede estar en revisión o restringido.' }
  if (code === 401) return { ...base, grave: true, icono: '🔴', titulo: 'SESIÓN CERRADA POR WHATSAPP', txt: 'WhatsApp desvinculó la sesión sin que la cerraras. Suele pasar con números reportados, restringidos o enviados a revisión (soporte). Abre WhatsApp en ese teléfono y mira qué aviso sale.' }
  if (code === 440) return { ...base, icono: '🔁', titulo: 'SESIÓN ABIERTA EN OTRO LADO', txt: 'El mismo número se conectó en otro servidor o bot. Deja solo uno.' }
  if (code === 405 || code === 406) return { ...base, grave: true, icono: '⛔', titulo: 'WHATSAPP RECHAZÓ LA CONEXIÓN', txt: 'Puede ser una restricción del número o una versión vieja de la librería.' }
  if (code === 411) return { ...base, icono: '⚠️', titulo: 'SESIÓN DAÑADA', txt: 'Vuelve a vincular con .addbot.' }
  if (code === 515) return { ...base, icono: '🔄', titulo: 'REINICIO NORMAL', txt: 'WhatsApp pidió reiniciar (normal tras vincular).' }
  if (code === 408 || code === 428 || code === 503 || code === 500) return { ...base, icono: '🌐', titulo: 'CORTE DE RED', txt: 'Conexión inestable o WhatsApp no respondió. Se reconecta solo.' }
  return { ...base, icono: '🟠', titulo: 'CONEXIÓN CERRADA', txt: 'Se reconecta solo.' }
}
export function diagnosticoEnvio (err) {
  const t = `${err?.message || ''} ${err?.output?.statusCode || ''} ${JSON.stringify(err?.data || {})}`
  if (/rate-overlimit|\b429\b/i.test(t)) return { tipo: 'limite', txt: '⏱️ límite de velocidad de WhatsApp' }
  if (/not-acceptable|\b406\b|\b463\b|restrict/i.test(t)) return { tipo: 'restringido', txt: '🚫 WhatsApp rechazó el envío (número restringido)' }
  if (/forbidden|\b403\b|not-authorized|\b401\b/i.test(t)) return { tipo: 'prohibido', txt: '⛔ sin permiso (te sacaron del grupo, solo admins, o número restringido)' }
  if (/item-not-found|\b404\b/i.test(t)) return { tipo: 'nogrupo', txt: '❓ el grupo ya no existe' }
  return null
}

/** ¿Es un tiempo válido para el servicio? 1d · 7d · 12h · 1m (mes) · 3m · 12m · +30 · prueba · 2027-03-15 */
export const tiempoValido = t => /^(\d{1,3}d|\d{1,4}h|\d{1,2}m|prueba|\+\d{1,4}d?|\d{4}-\d{2}-\d{2})$/i.test(String(t || '').trim())
export const BOTS_DIR = path.resolve('bots')
export const PAGO_FILE = path.resolve('pago.txt')
/** Texto de cobro/renovación que va en los avisos de vencimiento (se cambia con .setpago) */
export const textoPago = () => { try { const t = fs.readFileSync(PAGO_FILE, 'utf8').trim(); if (t) return t } catch {} return 'Para renovar escríbele a tu proveedor: wa.me/5218132546576' }
const logger = pino({ level: 'silent' })

const slotVacio = () => ({
  mensaje: null, expira: 0, variantes: [], vi: 0, intervaloMin: 0, horas: [], grupos: 'todos', activo: false,
  proximoEnvio: 0, ultimoEnvio: 0, ultimaHora: '', enviados: 0, fallos: 0
})

const dbBase = numero => ({
  botName: "Bot Maestro",
  botImg: null,
  prefijo: config.prefijo,
  estilo: 1,
  emojiSlot: '📢',
  owners: [],
  nocturno: { activo: false, desde: '23:00', hasta: '07:00' },
  aviso: false,
  canal: null,
  menuEstilo: 1,
  autoResp: { activo: false, texto: '', bloqueo: 'segundo', vistos: {} },
  antiBan: { ...config.antiBan },
  ignorar: { limite: 5, todos: false, exentos: [], fijado: true }, // no leer mensajes de grupos grandes (el envío de anuncios no se afecta)
  gruposPausados: [],
  pagos: [], pausaRiesgo: 0, // historial de cobros · pausa automática por riesgo de baneo
  precio: 0, // lo que paga el cliente al mes (solo para tus cuentas)
  vence: 0, plan: '', avisosVence: {}, limiteSlots: 0, // vencimiento del servicio (0 = sin vencimiento) · límite de slots de este cliente (0 = el general)
  resumen: { activo: true, hora: '21:00', ultimo: '' },
  ultimoRespaldo: '',
  slots: {},
  stats: { total: 0, fallos: 0, rondas: 0, dia: '', porGrupoHoy: {}, hoyDia: '', hoyOk: 0, hoyFail: 0, hoyTope: 0, fallosGrupo: {}, actividad: new Array(24).fill(0), porGrupo: {}, unidosDia: '', unidosHoy: 0, dias: {} },
  logs: []
})

/**
 * Un Bot = un número de WhatsApp con su propia sesión, slots, grupos, estadísticas y motor.
 * Todo vive en bots/<numero>/
 */
export class Bot {
  constructor (numero, gestor) {
    this.numero = numero
    this.gestor = gestor
    this.dir = path.join(BOTS_DIR, numero)
    this.sesionDir = path.join(this.dir, 'sesion')
    this.mediaDir = path.join(this.dir, 'media')
    this.dbFile = path.join(this.dir, 'db.json')
    fs.mkdirSync(this.mediaDir, { recursive: true })
    this.db = this.cargarDB()
    this.tienda = new Tienda(this)

    this.sock = null
    this.conectado = false
    this.estadoTxt = 'iniciando'
    this.inicio = Date.now()
    this.grupos = Array.isArray(this.db?.cacheGrupos?.lista) ? this.db.cacheGrupos.lista : []
    this.idsPropios = new Set()
    this.enCola = new Set()
    this.medias = new Map() // id → mensaje original con foto/video (la cita trae una copia que a veces viene sin enlace)
    this.enviados = new Map(); this.lidMap = new Map() // número/LID → todos los números de esa misma persona
    this.metaCache = new Map()
    this.tamGrupos = new Map(); this.omitidos = 0; this.fallosResp = 0; this.ultimoEvento = Date.now()
    this.seguirProg = new Map() // slot → chat donde mostrar la barra de progreso
    this.enviando = null; this.progresos = new Map() // slot → { i, total } de cada ronda en curso
    this.cola = Promise.resolve()
    this.reintentos = 0
    this.codigosPedidos = 0
    this.detenido = false
    this.onCodigo = null
    this.reloj = null
    this._t = null
    this.gen = 0
  }

  /* ───────────── Datos ───────────── */
  cargarDB () {
    let db = dbBase(this.numero)
    try {
      if (fs.existsSync(this.dbFile)) db = { ...db, ...JSON.parse(fs.readFileSync(this.dbFile, 'utf8')) }
    } catch (e) {
      console.error(`⚠️ [${this.numero}] db.json dañado, se crea uno nuevo:`, e.message)
      try { fs.copyFileSync(this.dbFile, this.dbFile + '.dañado') } catch {}
    }
    for (let i = 1; i <= config.maxSlots; i++) db.slots[i] = { ...slotVacio(), ...(db.slots[i] || {}) }
    db.antiBan = { ...config.antiBan, ...db.antiBan }
    // v8.22: el tope por grupo de fábrica pasó de 12 a 83 envíos al día (solo a los que tenían el de fábrica)
    if (!db.tope83) { if (db.antiBan.maxEnviosGrupoDia === 12) db.antiBan.maxEnviosGrupoDia = 83; db.tope83 = true }
    // v8.27: el de fábrica pasó a 107 (solo a los que seguían con el de fábrica 83; si alguien puso otro número, se respeta)
    if (!db.tope107) { if (db.antiBan.maxEnviosGrupoDia === 83) db.antiBan.maxEnviosGrupoDia = 107; db.tope107 = true }
    db.nocturno = { ...dbBase(this.numero).nocturno, ...db.nocturno }
    db.owners = db.owners || []
    const yaFijado = db.ignorar?.fijado === true
    db.ignorar = { ...dbBase(this.numero).ignorar, ...db.ignorar }
    if (!Array.isArray(db.ignorar.exentos)) db.ignorar.exentos = []
    if (!yaFijado) { db.ignorar.limite = 5; db.ignorar.todos = false }
    db.ignorar.fijado = true // desde esta versión arranca fijo en 5 (solo el super-admin lo cambia)
    db.resumen = { ...dbBase(this.numero).resumen, ...db.resumen }
    db.avisosVence = db.avisosVence || {}
    if (db.tutorialVisto === undefined) db.tutorialVisto = (db.stats?.total || 0) > 0
    if (db.reacciones === undefined) db.reacciones = true
    if (!db.tema) db.tema = 'neon'
    if (!Array.isArray(db.pagos)) db.pagos = []
    if (!db.stats.porGrupo || typeof db.stats.porGrupo !== 'object') db.stats.porGrupo = {}
    db.stats = { ...dbBase(this.numero).stats, ...db.stats }
    if (!Array.isArray(db.stats.actividad) || db.stats.actividad.length !== 24) db.stats.actividad = new Array(24).fill(0)
    for (const k of Object.keys(db.slots)) if (!Array.isArray(db.slots[k].variantes)) db.slots[k].variantes = []
    db.autoResp = { ...dbBase(this.numero).autoResp, ...db.autoResp }
    if (!['segundo', 'primero', 'off'].includes(db.autoResp.bloqueo)) db.autoResp.bloqueo = 'segundo'
    return db
  }

  // Throttle (no debounce): junta ráfagas de cambios en UN solo guardado y, aun con actividad continua,
  // garantiza escribir cada ~1.2 s. Antes, bajo carga constante el debounce podía posponer el guardado indefinidamente.
  guardar () { if (this._t) return; this._t = setTimeout(() => { this._t = null; this.guardarYa() }, 1200) }
  guardarYa () {
    clearTimeout(this._t); this._t = null
    if (this.eliminado) return // el bot fue eliminado a propósito
    try {
      // Si la carpeta desapareció con el bot andando (limpieza del hosting, etc.), se vuelve a crear para no perder la configuración
      fs.mkdirSync(this.mediaDir, { recursive: true })
      const tmp = this.dbFile + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2))
      fs.renameSync(tmp, this.dbFile)
    } catch (e) {
      // Un error de disco (lleno, permisos) NO debe tumbar al bot ni al temporizador que guarda solo
      if (Date.now() - (this._avisoGuardar || 0) > 60_000) { this._avisoGuardar = Date.now(); console.error(`⚠️ [${this.numero}] no pude guardar db.json: ${e?.message || e}`) }
    }
  }

  log (txt) {
    const { fecha, hhmm } = ahora()
    const linea = `[${fecha} ${hhmm}] ${txt}`
    console.log(`[${this.numero}] ${linea}`)
    this.db.logs.push(linea)
    if (this.db.logs.length > 60) this.db.logs.splice(0, this.db.logs.length - 60)
    this.guardar()
  }

  resetSlot (n) {
    const s = this.db.slots[n]
    if (s?.mensaje?.archivo) { try { fs.unlinkSync(s.mensaje.archivo) } catch {} }
    this.db.slots[n] = slotVacio()
    this.guardar()
  }

  contarHoy (jid) {
    const hoy = ahora().fecha
    const st = this.db.stats
    if (st.dia !== hoy) { st.dia = hoy; st.porGrupoHoy = {} }
    return st.porGrupoHoy[jid] || 0
  }

  /** Grupos de ese slot que hoy ya llegaron al tope diario (se omiten en las rondas) */
  enTope (n) {
    const m = this.db.antiBan.maxEnviosGrupoDia
    if (!(m > 0)) return 0
    return this.destinosDe(n).filter(g => this.contarHoy(g.id) >= m).length
  }

  sumarHoy (jid) { this.contarHoy(jid); this.db.stats.porGrupoHoy[jid] = (this.db.stats.porGrupoHoy[jid] || 0) + 1 }

  get jidPropio () { return `${this.numero}@s.whatsapp.net` }

  /* ───────────── Grupos ───────────── */
  async actualizarGrupos (forzar = false) {
    if (!this.sock || !this.conectado) return this.grupos
    // WhatsApp limita esta consulta (rate-overlimit) cuando hay cientos de grupos: usa copia reciente y comparte la consulta en curso
    if (!forzar && this.grupos.length && Date.now() - (this._gruposTs || 0) < 120_000) return this.grupos
    if (this._gruposP) return this._gruposP
    if (Date.now() < (this._limiteHasta || 0)) {
      if (this.grupos.length) return this.grupos
      throw new Error('LIMITE: WhatsApp limitó la lista de grupos; espera un par de minutos')
    }
    if (!this.grupos.length && this.db.cacheGrupos?.lista?.length) this.grupos = this.db.cacheGrupos.lista // lista guardada mientras llega la nueva
    this._gruposP = this._leerGrupos().catch(e => {
      if (/rate-overlimit|tardó más/i.test(e?.message || '')) this._limiteHasta = Date.now() + 120_000 // no insistir 2 min: empeora el bloqueo
      if (this.grupos.length) { this.log('Grupos: WhatsApp limitó la consulta (' + (e?.message || e) + '); uso la lista guardada'); return this.grupos }
      throw e
    }).finally(() => { this._gruposP = null })
    return this._gruposP
  }

  async _leerGrupos () {
    // Con cientos de grupos WhatsApp a veces tarda o no contesta: máximo 75 s y se usa la lista guardada
    const pedir = () => Promise.race([
      this.sock.groupFetchAllParticipating(),
      new Promise((_, no) => setTimeout(() => no(new Error('WhatsApp tardó más de 75 s en dar la lista de grupos')), 75_000))
    ])
    let todos = await pedir()
    // Recién reconectado, WhatsApp a veces devuelve la lista VACÍA sin error: se reintenta y no se borra la lista conocida
    const previos = this.grupos.length || this.db.cacheGrupos?.lista?.length || 0
    if (!Object.keys(todos || {}).length) {
      await sleep(8000)
      todos = await pedir().catch(() => ({}))
      if (!Object.keys(todos || {}).length && previos) {
        this.log(`Grupos: WhatsApp devolvió 0 grupos (antes ${previos}); conservo la lista anterior`)
        if (!this.grupos.length) this.grupos = this.db.cacheGrupos?.lista || []
        this._gruposTs = Date.now() - 90_000 // vuelve a intentar pronto
        return this.grupos
      }
    }
    this._gruposTs = Date.now()
    this.tamGrupos = new Map(Object.values(todos).map(g => [g.id, g.participants?.length || g.size || 0]))
    this.miembros = new Map(Object.values(todos).map(g => [g.id, (g.participants || []).map(x => x.id).filter(Boolean)]))
    const yo = new Set([this.sock.user?.id, this.sock.user?.lid, this.numero].filter(Boolean).map(numDeJid))
    for (const g of Object.values(todos)) this.aprender(g.participants)
    this.grupos = Object.values(todos).map(g => {
      const p = (g.participants || []).find(x => [x.id, x.lid, x.phoneNumber].some(j => j && yo.has(numDeJid(j))))
      return { id: g.id, nombre: g.subject || 'Sin nombre', miembros: g.participants?.length || g.size || 0, soloAdmins: !!g.announce, soyAdmin: !!p?.admin }
    }).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    this.db.cacheGrupos = { ts: Date.now(), lista: this.grupos } // para tenerla al reiniciar
    this.guardar()
    return this.grupos
  }

  /** ¿Se ignoran los mensajes entrantes de este grupo? (solo lectura: enviar anuncios, recibos y avisos del grupo siguen igual) */
  ignorarGrupo (jid) {
    if (!/@g\.us$/.test(jid || '')) return false
    const ig = this.db.ignorar
    if (!ig || ig.exentos.includes(jid)) return false
    if (ig.todos) return true
    return ig.limite > 0 && (this.tamGrupos.get(jid) || 0) > ig.limite
  }

  /* ───────────── Vencimiento · límite · resumen · respaldo ───────────── */
  get limiteSlots () { const l = +this.db.limiteSlots; return l > 0 ? Math.min(l, config.maxSlots) : config.maxSlots }
  vencido () { return this.db.vence > 0 && Date.now() > this.db.vence }
  diasRestantes () { return this.db.vence > 0 ? Math.ceil((this.db.vence - Date.now()) / 86400000) : null }

  setVence (ts, plan = '') {
    this.db.vence = ts || 0
    this.db.plan = plan || ''
    this.db.venceDesde = ts ? Date.now() : 0
    this.db.avisosVence = {}
    this.guardar()
  }

  /** "+30" · "1m/3m/12m" · "2027-03-15" · "off" → true si lo entendió */
  aplicarVence (txt) {
    const a0 = String(txt || '').trim().toLowerCase()
    const base = Math.max(Date.now(), this.db.vence || 0)
    if (a0 === 'off' || a0 === 'nunca') { this.setVence(0); return true }
    if (a0 === 'prueba') { this.setVence(Date.now() + 48 * 3600000, 'prueba'); if (!(this.db.limiteSlots > 0)) this.db.limiteSlots = 3; this.guardar(); return true }
    const mm = a0.match(/^(\d{1,2})m$/); const md = a0.match(/^\+?(\d{1,4})d$|^\+(\d{1,4})$/); const mh = a0.match(/^(\d{1,4})h$/); const mf = a0.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    let ts = 0; let plan = ''
    if (mm) { const d = new Date(base); d.setMonth(d.getMonth() + +mm[1]); d.setHours(23, 59, 0, 0); ts = d.getTime(); plan = `${mm[1]} mes${+mm[1] === 1 ? '' : 'es'}` }
    else if (md) { const n = +(md[1] || md[2]); ts = base + n * 86400000; plan = n + (n === 1 ? ' día' : ' días') }
    else if (mh) { ts = base + +mh[1] * 3600000; plan = mh[1] + ' h' }
    else if (mf) { ts = new Date(+mf[1], +mf[2] - 1, +mf[3], 23, 59).getTime(); plan = 'fecha fija' }
    if (!ts || isNaN(ts)) return false
    if (this.db.plan === 'prueba') this.db.limiteSlots = 0 // al pasar de prueba a plan de pago se quita el límite de la prueba
    this.setVence(ts, plan); return true
  }

  txtVence () {
    const d = this.diasRestantes()
    if (d === null) return 'sin vencimiento'
    const f = new Date(this.db.vence).toLocaleDateString('es-MX', { timeZone: config.zonaHoraria, day: '2-digit', month: 'short', year: 'numeric' })
    const resta = this.db.vence - Date.now(); const cuanto = resta < 48 * 3600000 ? `${Math.max(1, Math.ceil(resta / 3600000))} h` : `${d} días`
    return this.vencido() ? `⛔ VENCIÓ el ${f}` : `${f} (${cuanto})${this.db.plan ? ' · plan ' + this.db.plan : ''}`
  }

  /** Manda un texto por privado a una lista de números usando este bot (o el primero conectado) */
  async avisarA (nums, texto) {
    const jids = [...new Set((nums || []).map(n => normNum(String(n).replace(/\D/g, ''))).filter(Boolean))].map(n => `${n}@s.whatsapp.net`)
    const otros = [...(this.gestor?.bots?.values?.() || [])].filter(b => b !== this && b.conectado && b.sock)
    const orden = this.conectado ? [this, ...otros] : otros
    for (const jid of jids) {
      for (const b of orden) {
        try { await b.responder(jid, typeof texto === 'string' ? { text: texto } : texto); break } catch {}
      }
    }
  }
  async avisarTodos (texto) {
    await this.avisarA(this.db.owners || [], texto).catch(() => {})
    await this.avisarDuenos(texto).catch(() => {})
  }

  revisarVence () {
    if (!(this.db.vence > 0) || !this.conectado) return
    const av = this.db.avisosVence
    const d = this.diasRestantes()
    if (this.vencido()) {
      if (!av['0']) {
        av['0'] = 1; this.guardar()
        this.log('⛔ Servicio vencido: envíos en pausa')
        this.avisarTg(`⛔ El servicio de tu bot +${this.numero} venció. Tus anuncios quedaron en pausa (no se pierde nada). Renueva para reactivarlo.\n💳 ${textoPago()}`).catch(() => {})
        this.avisarTodos(`⛔ *+${this.numero}* — el servicio VENCIÓ.\nLos anuncios quedaron en pausa (no se pierde nada). Para reactivar: renueva:\n💳 ${textoPago()}\n\n_Super-admin:_ *.vence +30* o *.vence 1m/3m/12m*`)
        for (const x of Object.values(this.db.slots)) x.proximoEnvio = 0
      }
      return
    }
    for (const lim of this.db.plan === 'prueba' ? [] : [1, 3, 7]) {
      if (d <= lim && !av[lim]) {
        for (const x of [1, 3, 7]) if (x >= lim) av[x] = 1 // marca también los avisos más lejanos para no repetirlos
        this.guardar()
        this.avisarTg(`⏳ Tu bot +${this.numero} vence en ${d} día${d === 1 ? '' : 's'} (${this.txtVence().split(' (')[0]}). Renueva a tiempo para que tus anuncios no se detengan.\n💳 ${textoPago()}`).catch(() => {})
        this.avisarTodos(`⏳ *+${this.numero}* — tu servicio vence en *${d} día${d === 1 ? '' : 's'}* (${this.txtVence().split(' (')[0]}).\nRenueva a tiempo para que los anuncios no se detengan.\n\n💳 ${textoPago()}`)
        break
      }
    }
  }

  statsDia () {
    const st = this.db.stats; const hoy = ahora().fecha
    if (st.hoyDia !== hoy) { st.hoyDia = hoy; st.hoyOk = 0; st.hoyFail = 0; st.hoyTope = 0 }
    return st
  }

  /** Grupos donde los últimos 3+ envíos seguidos fallaron (probablemente te sacaron o están cerrados) */
  gruposMuertos () {
    const f = this.db.stats.fallosGrupo || {}
    return this.grupos.filter(g => (f[g.id] || 0) >= 3)
  }

  textoResumen () {
    const st = this.statsDia()
    const activos = Object.values(this.db.slots).filter(x => x.activo && x.mensaje).length
    const muertos = this.gruposMuertos().length
    return [
      `📊 *Resumen de hoy · +${this.numero}*`,
      `✅ Enviados: *${st.hoyOk}*   ❌ Fallos: *${st.hoyFail}*${st.hoyTope ? `   ⛔ Omitidos por tope: *${st.hoyTope}*` : ''}`,
      `📦 Slots activos: *${activos}* · 👥 Grupos: *${this.grupos.length}*`,
      muertos ? `🪦 Grupos que fallan seguido: *${muertos}* (usa *.limpiar*)` : null,
      `🔌 ${this.conectado ? 'Conectado' : 'DESCONECTADO: ' + this.estadoTxt}`,
      this.db.vence ? `📅 Vence: ${this.txtVence()}` : null,
      st.hoyOk + st.hoyFail ? `🎯 Éxito de hoy: ${barra(st.hoyOk / (st.hoyOk + st.hoyFail))} *${pct(st.hoyOk / (st.hoyOk + st.hoyFail))}*` : null,
      `\n📈 *Últimos 7 días*\n${graficaTexto(this.db)}`,
      `\n💬 _${fraseDelDia()}_`
    ].filter(Boolean).join('\n')
  }

  enRiesgo () { return this.db.pausaRiesgo > Date.now() }

  /** Si casi todos los envíos de una ronda fallan, pausa los envíos programados 6 h y avisa (puede ser restricción o baneo inminente) */
  revisarRiesgo (n, ok, fail, motivo) {
    const total = ok + fail
    if (motivo || total < 10 || fail / total < 0.7) return
    this.db.pausaRiesgo = Date.now() + 6 * 3600_000
    this.log(`🚨 Riesgo: ${fail}/${total} envíos fallaron en el slot ${n}. Envíos programados en pausa 6 h.`)
    this.avisarTodos(`🚨 *+${this.numero}* — riesgo de restricción.\nEn el slot ${n} fallaron *${fail} de ${total}* envíos.\nPausé los envíos programados *6 horas* para cuidar el número.\n\nRevisa con *.salud* y *.logs*. Para reanudar ya: *.reanudar*`).catch(() => {})
  }

  statGrupo (jid, nombre = '') {
    const pg = this.db.stats.porGrupo
    if (!pg[jid]) {
      const claves = Object.keys(pg)
      if (claves.length >= 1500) delete pg[claves[0]]
      pg[jid] = { ok: 0, fail: 0, n: '' }
    }
    if (nombre) pg[jid].n = String(nombre).slice(0, 40)
    return pg[jid]
  }

  /** Apaga solo los anuncios que ya cumplieron su fecha de expiración (.expira) */
  revisarExpiraciones () {
    for (const [k, s] of Object.entries(this.db.slots)) {
      if (s.expira > 0 && Date.now() > s.expira) {
        const estaba = s.activo
        s.expira = 0; s.activo = false; this.guardar()
        this.log(`⏳ Slot ${k}: expiró y se apagó`)
        if (estaba) this.avisarA(this.db.owners || [], `⏳ El slot *${k}* llegó a su fecha de expiración y se *apagó* solo.\nPara volver a usarlo: *.iniciar ${k}*`).catch(() => {})
      }
    }
  }

  /** Cobro: guarda el pago y, si se indica tiempo, renueva el servicio */
  registrarPago (monto, tiempo) {
    this.db.pagos.push({ ts: Date.now(), monto: +monto || 0, plan: tiempo || '' })
    if (this.db.pagos.length > 60) this.db.pagos.splice(0, this.db.pagos.length - 60)
    if (tiempo) this.aplicarVence(tiempo)
    this.guardar()
  }
  cobradoMes (dias = 30) { return this.db.pagos.filter(p => p.ts > Date.now() - dias * 86400000).reduce((a, p) => a + (p.monto || 0), 0) }

  /** Horas con más movimiento en tus grupos (mensajes recibidos por hora) */
  mejoresHoras (n = 3) {
    const ac = this.db.stats.actividad; const total = ac.reduce((a, c) => a + c, 0)
    return { total, top: ac.map((v, h) => ({ h, v })).sort((x, y) => y.v - x.v).slice(0, n).filter(x => x.v > 0) }
  }

  listaRespaldos () {
    try { return fs.readdirSync(path.join(this.dir, 'respaldos')).filter(x => /^db-.*\.json$/.test(x)).map(x => x.slice(3, -5)).sort().reverse() } catch { return [] }
  }

  restaurar (fecha) {
    const f = path.join(this.dir, 'respaldos', `db-${fecha}.json`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !fs.existsSync(f)) throw new Error('Ese respaldo no existe.')
    JSON.parse(fs.readFileSync(f, 'utf8')) // valida
    this.guardarYa()
    fs.copyFileSync(this.dbFile, path.join(this.dir, 'respaldos', `antes-de-restaurar-${Date.now()}.json.bak`))
    fs.copyFileSync(f, this.dbFile)
    const nuevo = this.cargarDB()
    for (const k of Object.keys(this.db)) delete this.db[k]
    Object.assign(this.db, nuevo) // mismo objeto: los comandos y el motor siguen apuntando a él
    this.guardarYa()
  }

  /** Entra a grupos por link, con pausas largas (anti-ban). Corre en segundo plano. */
  async unirGrupos (codigos, avisar, chatProg) {
    if (this._uniendo) throw new Error('Ya estoy uniéndome a grupos. Espera a que termine.')
    const st = this.db.stats; const hoy = ahora().fecha
    if (st.unidosDia !== hoy) { st.unidosDia = hoy; st.unidosHoy = 0 }
    const cupo = 20 - st.unidosHoy
    if (cupo <= 0) throw new Error('Hoy ya llegaste al tope de 20 grupos nuevos (protege tu número). Mañana sigues.')
    const lista = codigos.slice(0, Math.min(cupo, 15))
    this._uniendo = true
    ;(async () => {
      const res = []
      // Barra de avance: un solo mensaje que se va editando
      let msgP = null; const t0 = Date.now()
      const pintar = async (hechos, extra = '', fin = false) => {
        if (!chatProg) return
        const fr = fin ? 1 : hechos / lista.length; const ll = Math.round(fr * 12)
        const ok = res.filter(x => x.startsWith('✅')).length
        const txt = `${fin ? '✅' : '🚪'} *Uniéndome a grupos${fin ? ' · listo' : '…'}*\n${'▰'.repeat(ll)}${'▱'.repeat(12 - ll)} *${Math.round(fr * 100)}%*\n📨 *${hechos}/${lista.length}* links · ✅ ${ok} · ❌ ${res.filter(x => x.startsWith('❌')).length}\n⏱️ ${fmtDur(Date.now() - t0)}${extra ? '\n' + extra : ''}` +
          (res.length ? '\n\n' + res.slice(-8).join('\n') : '')
        try {
          if (!msgP) msgP = await this.responder(chatProg, { text: txt })
          else await this.sock.sendMessage(msgP.key.remoteJid, { text: txt, edit: msgP.key })
        } catch {}
      }
      await pintar(0, `⏳ Empezando con ${lista.length} link(s)…`)
      for (const [i, c] of lista.entries()) {
        if (!this.conectado) { res.push(`⏹️ Se cortó la conexión en el ${i + 1}`); break }
        let nombre = `Grupo ${i + 1}`
        try { const inf = await this.sock.groupGetInviteInfo(c); nombre = inf?.subject || nombre; if (inf?.id && this.grupos.some(g => g.id === inf.id)) { res.push(`☑️ ${nombre}: ya estaba dentro`); continue } } catch {}
        try {
          await this.sock.groupAcceptInvite(c); st.unidosHoy++; res.push(`✅ ${nombre}`)
        } catch (e) {
          const t = `${e?.message || e} ${e?.output?.statusCode || ''} ${JSON.stringify(e?.data || '')}`
          res.push(`❌ ${nombre}: ` + (/not-authorized|401/i.test(t) ? 'link revocado o te sacaron antes'
            : /gone|410|item-not-found|404|bad-request|400/i.test(t) ? 'link vencido o no existe'
            : /conflict|409/i.test(t) ? 'ya estabas dentro'
            : /resource-constraint|full|500/i.test(t) ? 'el grupo está lleno'
            : /forbidden|403|approval|request/i.test(t) ? 'pide aprobación del admin (solicitud enviada)'
            : /rate-overlimit|429/i.test(t) ? 'WhatsApp pidió esperar (límite)' : String(e?.message || e).slice(0, 40)))
          if (/rate-overlimit|429/i.test(t)) { res.push('⏸️ Me detuve para no arriesgar el número. Intenta más tarde.'); break }
        }
        this.guardar()
        if (i < lista.length - 1) {
          const espera = rand(45_000, 120_000)
          await pintar(i + 1, `⏭️ Siguiente en ~${Math.round(espera / 1000)} s (pausa anti-baneo)`)
          await sleep(espera)
        }
      }
      this._uniendo = false
      await this.actualizarGrupos(true).catch(() => {})
      if (chatProg) await pintar(lista.length, `👥 Ahora: *${this.grupos.length}* grupos`, true)
      else avisar?.(`🚪 *Unirse a grupos · terminé*\n${res.join('\n')}\n👥 Ahora: ${this.grupos.length} grupos`)
    })().catch(() => { this._uniendo = false })
    return lista.length
  }

  hacerRespaldo () {
    try {
      this.guardarYa()
      const dir = path.join(this.dir, 'respaldos'); fs.mkdirSync(dir, { recursive: true })
      const f = path.join(dir, `db-${ahora().fecha}.json`)
      fs.copyFileSync(this.dbFile, f)
      const todos = fs.readdirSync(dir).filter(x => /^db-.*\.json$/.test(x)).sort()
      for (const v of todos.slice(0, Math.max(0, todos.length - 7))) { try { fs.unlinkSync(path.join(dir, v)) } catch {} }
      this.db.ultimoRespaldo = ahora().fecha
      return f
    } catch (e) { this.log('Respaldo falló: ' + (e?.message || e)); return null }
  }

  revisarDiario () {
    const { fecha, hhmm } = ahora()
    if (this.db.ultimoRespaldo !== fecha) { this.hacerRespaldo(); this.guardar() }
    const rs = this.db.resumen
    if (rs.activo && this.conectado && rs.ultimo !== fecha && hhmm >= (rs.hora || '21:00') && !this.vencido()) {
      rs.ultimo = fecha; this.guardar()
      const tx = this.textoResumen()
      ;(async () => {
        let img = null; try { img = await tarjetaPerfil(this) } catch {}
        await this.avisarA([...(this.db.owners || [])], img ? { image: img, caption: tx } : tx).catch(() => {})
      })()
    }
  }

  /** Explica por qué un slot envía a menos grupos de los que tiene el número */
  diagnostico (n) {
    const s = this.db.slots[n]
    const todos = this.grupos
    const sel = s.grupos === 'todos' ? todos : todos.filter(g => s.grupos.includes(g.id))
    const pausados = sel.filter(g => this.db.gruposPausados.includes(g.id)).length
    const sinPermiso = sel.filter(g => !this.db.gruposPausados.includes(g.id) && g.soloAdmins && !g.soyAdmin).length
    const dest = this.destinosDe(n)
    const tope = this.enTope(n)
    const u = this.ultimaRonda?.n === n ? this.ultimaRonda : null
    const L = [`🔎 *Diagnóstico · slot ${n}*`, `👥 Grupos del número: *${todos.length}*`,
      `🎯 Asignados a este slot: *${sel.length}*${s.grupos === 'todos' ? ' (todos)' : ' (elegidos con .grupospam)'}`]
    if (pausados) L.push(`⏸️ Pausados (.off grupo / .limpiar): *${pausados}*`)
    if (sinPermiso) L.push(`🔒 Solo admins pueden escribir y tú no eres admin: *${sinPermiso}*`)
    L.push(`➡️ Recibirán el anuncio: *${dest.length}*`)
    if (tope) L.push(`⛔ De esos, *${tope}* ya llegaron al tope de hoy (${this.db.antiBan.maxEnviosGrupoDia}/día) y se saltan hasta mañana`)
    if (u) L.push(`\n📋 Última ronda: ✅${u.ok} ❌${u.fail}${u.tope ? ` ⛔${u.tope}` : ''} de ${u.total} · ${fmtDur(u.dur)}${u.motivo ? `\n⚠️ Se cortó porque: *${u.motivo}*` : ''}`)
    else L.push('\n📋 Aún no hay una ronda de este slot desde el último reinicio.')
    return L.join('\n')
  }

  salud () {
    const ig = this.db.ignorar
    const grandes = [...this.tamGrupos].filter(([j]) => this.ignorarGrupo(j)).length
    const hace = t => t ? fmtDur(Date.now() - t) : '—'
    return [
      `🩺 *SALUD · +${this.numero}*`,
      `📡 Conexión: ${this.conectado ? '🟢 conectado hace ' + hace(this.inicio) : '🔴 ' + this.estadoTxt}`,
      `📥 Último evento recibido: hace ${hace(this.ultimoEvento)}`,
      `👥 Grupos: ${this.grupos.length} · ignorados al leer: ${grandes} (${ig.todos ? 'todos' : ig.limite > 0 ? '>' + ig.limite + ' miembros' : 'ninguno'})`,
      `⏭️ Mensajes omitidos: ${this.omitidos} · sin descifrar: ${this.sinDescifrar || 0}`,
      `📤 Fallos de respuesta seguidos: ${this.fallosResp}`,
      `📅 Servicio: ${this.txtVence()}`,
      this.enRiesgo() ? `🚨 En pausa por riesgo hasta ${new Date(this.db.pausaRiesgo).toLocaleTimeString('es-MX', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit' })} (.reanudar)` : null,
      `🧾 Versión: ${VERSION}`,
      this.gruposMuertos().length ? `🪦 Grupos que fallan seguido: ${this.gruposMuertos().length}` : null,
      this.progresos.size ? [...this.progresos.values()].map(p => `🚀 Enviando slot ${p.n}: ${p.i}/${p.total} grupos`).join('\n') : '🚀 Ninguna ronda en curso'
    ].filter(Boolean).join('\n')
  }

  destinosDe (n) {
    const s = this.db.slots[n]
    const base = s.grupos === 'todos' ? this.grupos : this.grupos.filter(g => s.grupos.includes(g.id))
    return base.filter(g => !this.db.gruposPausados.includes(g.id) && (!g.soloAdmins || g.soyAdmin))
  }

  /* ───────────── Envío ───────────── */
  construirMensaje (m) {
    const texto = aplicarEstilo(m.texto || '', this.db)
    const archivo = m.archivo && fs.existsSync(m.archivo) ? fs.readFileSync(m.archivo) : null
    if (m.tipo !== 'texto' && !archivo) throw new Error('El archivo del anuncio no existe; vuelve a guardarlo con .setspam')
    const contenido = (() => { switch (m.tipo) {
      case 'texto': return { text: texto }
      case 'imagen': return { image: archivo, caption: texto || undefined }
      case 'video': return { video: archivo, caption: texto || undefined, gifPlayback: !!m.gif }
      case 'audio': return { audio: archivo, mimetype: m.mimetype || 'audio/mpeg', ptt: !!m.ptt }
      case 'documento': return { document: archivo, mimetype: m.mimetype || 'application/octet-stream', fileName: m.nombre || 'archivo', caption: texto || undefined }
      case 'sticker': return { sticker: archivo }
      default: throw new Error('Tipo de anuncio desconocido')
    }
    })()
    return this.db.canalEnAnuncios === false ? contenido : canalParaGrupos(contenido, this.canalConThumb())
  }

  async enviar (jid, contenido, opciones) {
    if (!this.sock) throw new Error('El bot no está conectado.') // evita «Cannot read properties of null (reading sendMessage)» si se cae la conexión a mitad
    if (contenido?.__invite) {
      const { __invite: inv, ...resto } = contenido
      if (!inv.despues) return this.enviarInvitacion(jid, inv, resto.text || inv.pie)
      const r0 = await this.enviar(jid, resto, opciones)
      await sleep(rand(1500, 3000))
      try { await this.enviarInvitacion(jid, inv, inv.pie) } catch (e) { this.log(`Invitación al grupo → ${jid}: ${e?.message || e}`) }
      return r0
    }
    const r = await this.sock.sendMessage(jid, contenido, opciones)
    if (r?.key?.id && r.message) { this.enviados.set(r.key.id, r); if (this.enviados.size > 800) this.enviados.delete(this.enviados.keys().next().value) }
    if (r?.key?.id) {
      this.idsPropios.add(r.key.id)
      if (this.idsPropios.size > 500) this.idsPropios.delete(this.idsPropios.values().next().value)
    }
    return r
  }

  /** Tarjeta nativa de «Invitación a grupo» (foto, nombre y botón Unirse) con el texto del anuncio; sin link escrito */
  /** v8.19: mensaje con botones. botones: [{ tipo:'reply', texto, id }] (el bot recibe `id` como si lo escribieran)
   *  · [{ tipo:'lista', texto, secciones:[{ titulo, filas:[{ titulo, desc, id }] }] }]. imagen: Buffer opcional arriba.
   *  Va marcado como interactivo (nodo biz): sin eso WhatsApp lo recibe pero no lo enseña. Si falla, lanza error. */
  async enviarBotones (jid, { texto, botones = [], quoted, imagen } = {}) {
    if (!this.sock) throw new Error('El bot no está conectado.')
    const { generateWAMessageFromContent, prepareWAMessageMedia } = await import('./wa.js')
    if (!generateWAMessageFromContent) throw new Error('Esta versión de Baileys no trae botones.')
    const uno = b => b.tipo === 'copiar'
      ? { name: 'cta_copy', buttonParamsJson: JSON.stringify({ display_text: String(b.texto || 'Copiar'), copy_code: String(b.valor ?? '') }) }
      : b.tipo === 'lista'
      ? { name: 'single_select', buttonParamsJson: JSON.stringify({ title: String(b.texto || 'Ver opciones'), sections: (b.secciones || []).map(s => ({ title: String(s.titulo || '').slice(0, 24), rows: (s.filas || []).slice(0, 10).map(f => ({ header: '', title: String(f.titulo || '').slice(0, 24), description: String(f.desc || '').slice(0, 72), id: String(f.id) })) })) }) }
      : { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: String(b.texto || 'OK'), id: String(b.id ?? '') }) }
    let header
    if (imagen && prepareWAMessageMedia) {
      const lg = { level: 'silent', trace () {}, debug () {}, info () {}, warn () {}, error () {}, fatal () {}, child () { return lg } }
      const media = await prepareWAMessageMedia({ image: imagen }, { upload: this.sock.waUploadToServer, logger: lg })
      header = { title: '', hasMediaAttachment: true, imageMessage: media.imageMessage }
    }
    const msg = generateWAMessageFromContent(jid, {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: { ...(header ? { header } : {}), body: { text: String(texto || '') }, nativeFlowMessage: { buttons: botones.filter(Boolean).map(uno) } }
        }
      }
    }, { userJid: this.sock.user?.id, ...(quoted?.key ? { quoted } : {}) })
    await this.sock.relayMessage(jid, msg.message, {
      messageId: msg.key.id,
      additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }]
    })
    if (msg?.key?.id) { this.idsPropios.add(msg.key.id); if (this.idsPropios.size > 500) this.idsPropios.delete(this.idsPropios.values().next().value) }
    return msg
  }

  async enviarInvitacion (jid, inv, texto) {
    const { generateWAMessageFromContent } = await import('./wa.js')
    const msg = generateWAMessageFromContent(jid, {
      groupInviteMessage: {
        groupJid: inv.gjid, inviteCode: inv.code, groupName: inv.nombre, caption: texto || '',
        inviteExpiration: Math.floor(Date.now() / 1000) + 3 * 86400,
        ...(inv.thumb ? { jpegThumbnail: inv.thumb } : {})
      }
    }, { userJid: this.sock.user?.id })
    await this.sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
    if (msg?.key?.id) { this.idsPropios.add(msg.key.id); if (this.idsPropios.size > 500) this.idsPropios.delete(this.idsPropios.values().next().value) }
    return msg
  }

  /** Vendedor con IA: atiende a clientes por privado como una persona del negocio, con la info de .autoia info.
   *  Junta los mensajes seguidos del cliente (espera unos segundos) y contesta UNA vez.
   *  Si el cliente manda comprobante → avisa «PEDIDO PAGADO» a los dueños con la foto, para que solo entreguen. */
  /** Memoria de cada conversación privada (sobrevive reinicios: se guarda solo el texto) */
  charlaIA (clave) {
    this.histIA = this.histIA || new Map()
    let h = this.histIA.get(clave)
    if (!h) {
      const g = this.db.autoIA?.charlas?.[clave]
      h = (g?.m || []).map(x => ({ role: x.r === 'm' ? 'model' : 'user', text: x.x })); h.t = g?.t || 0
      h.jid = g?.j || ''; h.seg = g?.s || 0; h.compro = g?.c || 0; h.sr = g?.sr || 0; h.hum = g?.hu || 0; h.et = g?.et || ''; h.nom = g?.n || ''
      this.histIA.set(clave, h)
    }
    if (Date.now() - (h.t || 0) > 3 * 86400_000) { h.length = 0; h.seg = 0; h.compro = 0; h.sr = 0; h.hum = 0; h.et = '' } // conversación nueva tras 3 días sin hablar
    return h
  }

  guardarCharlaIA (clave, h) {
    const cfg = this.db.autoIA; if (!cfg) return
    cfg.charlas = cfg.charlas || {}
    while (h.length > 30) h.shift()
    cfg.charlas[clave] = { t: h.t || Date.now(), m: h.map(x => ({ r: x.role === 'model' ? 'm' : 'u', x: String(x.text || '').slice(0, 600) })), ...(h.jid ? { j: h.jid } : {}), ...(h.seg ? { s: h.seg } : {}), ...(h.hum ? { hu: h.hum } : {}), ...(h.et ? { et: h.et } : {}), ...(h.nom ? { n: h.nom } : {}), ...(h.compro ? { c: h.compro } : {}), ...(h.sr ? { sr: 1 } : {}) }
    const ks = Object.keys(cfg.charlas)
    if (ks.length > 80) for (const k of ks.sort((a, b) => cfg.charlas[a].t - cfg.charlas[b].t).slice(0, ks.length - 80)) delete cfg.charlas[k]
    this.guardar()
  }

  /** ¿El bot aprende de cómo atiendes tú? (por defecto sí, en cuanto existe la config de .autoia) */
  aprendeIA () { return !!this.db.autoIA && this.db.autoIA.aprender !== false }

  /** 🙋 Chat pasado a una persona: la IA no contesta ahí hasta que lo devuelvas (panel o .autoia ia) o pasen 24 h */
  enHumano (clave) { const h = this.charlaIA(clave); return (h.hum || 0) > Date.now() }
  devolverIA (clave) { const h = this.charlaIA(clave); h.hum = 0; if (h.et === 'humano') h.et = 'interesado'; this.guardarCharlaIA(clave, h); for (const [k] of this.pausaIA || []) if (k.startsWith(clave)) this.pausaIA.delete(k) }

  /** 📋 Tablero tipo CRM: cada cliente en su columna según cómo va la plática */
  etapaDe (h) {
    if (h.compro) return 'comprado'
    if ((h.hum || 0) > Date.now()) return 'humano'
    if (h.et === 'listo') return 'listo'
    if (h.seg) return 'seguimiento'
    if (h.et === 'frio') return 'frio'
    return 'interesado'
  }
  tableroCRM () {
    const ch = this.db.autoIA?.charlas || {}, out = []
    for (const [clave, g] of Object.entries(ch)) {
      const h = this.charlaIA(clave); if (!h.length) continue
      const ultC = [...h].reverse().find(x => x.role === 'user')
      out.push({ clave, nombre: h.nom || '', etapa: this.etapaDe(h), t: h.t || 0, ult: String(ultC?.text || '').slice(0, 140), msgs: h.length })
    }
    return out.sort((a, b) => b.t - a.t)
  }
  moverCRM (clave, etapa) {
    const h = this.charlaIA(clave); if (!h.length) return false
    if (etapa === 'humano') h.hum = Date.now() + 24 * 3600e3
    else { h.hum = 0; if (etapa === 'comprado') h.compro = h.compro || Date.now(); else { h.compro = 0; h.et = etapa === 'interesado' ? '' : etapa } }
    this.guardarCharlaIA(clave, h); return true
  }

  /** El cliente volvió a escribir después del seguimiento automático → cuenta como «respondió» */
  segRespondio (h) {
    if (!h?.seg || h.sr) return
    h.sr = 1; const s = this.db.autoIA?.seg; if (s) s.resp = (s.resp || 0) + 1
  }
  anotarClienteIA (clave, texto) {
    if (!texto) return
    const h = this.charlaIA(clave); this.segRespondio(h)
    h.push({ role: 'user', text: texto }); h.t = Date.now()
    this.guardarCharlaIA(clave, h)
  }

  /** Lo que tú le escribes a mano a un cliente: entra a la memoria (para seguir la plática) y la IA APRENDE de cómo respondes */
  anotarManualIA (jid, texto) {
    if (!texto || !this.db.autoIA) return
    const apag = this.db.autoIA.apagados || []
    const clave = this.numsDe({ key: { remoteJid: jid } })[0] || numDeJid(jid)
    if (apag.includes(jid) || apag.includes(normNum(clave))) return
    const h = this.charlaIA(clave); h.jid = h.jid || jid
    // lo que dijo el cliente justo antes de tu respuesta
    const antes = []
    for (let i = h.length - 1; i >= 0 && h[i].role === 'user' && antes.length < 4; i--) antes.unshift(h[i].text)
    h.push({ role: 'model', text: texto }); h.t = Date.now()
    this.guardarCharlaIA(clave, h)
    if (!this.aprendeIA()) return
    const cfg = this.db.autoIA
    cfg.ejemplos = cfg.ejemplos || []
    const ult = cfg.ejemplos[cfg.ejemplos.length - 1]
    // varios mensajes tuyos seguidos al mismo cliente = una sola respuesta
    if (ult && ult.c === clave && !antes.length && Date.now() - ult.t < 5 * 60_000) { ult.r = (ult.r + '\n' + texto).slice(0, 1500); ult.t = Date.now() } else cfg.ejemplos.push({ t: Date.now(), c: clave, q: antes.join('\n').slice(0, 700), r: texto.slice(0, 1500) })
    if (cfg.ejemplos.length > 300) cfg.ejemplos.splice(0, cfg.ejemplos.length - 300)
    cfg.nuevos = (cfg.nuevos || 0) + 1
    this.guardar()
    if (cfg.nuevos >= 15) this.resumirAprendizajeIA().catch(e => this.log('Aprendizaje IA: ' + (e?.message || e)))
  }

  /** Cada 15 respuestas tuyas, la IA resume TU forma de vender en una guía (estilo, frases, cómo cierras ventas, cómo describes productos) */
  async resumirAprendizajeIA (forzar = false) {
    const cfg = this.db.autoIA
    if (!cfg?.ejemplos?.length || (this._resumiendo && !forzar)) return null
    this._resumiendo = true
    try {
      const ej = cfg.ejemplos.slice(-120).map((e, i) => `#${i + 1}\nCLIENTE: ${e.q || '(nada antes / tú escribiste primero)'}\nDUEÑO: ${e.r}`).join('\n\n')
      const sistema = 'Eres un analista de ventas. Lees conversaciones reales de WhatsApp entre un vendedor mexicano (DUEÑO) y sus clientes, y escribes una GUÍA para que un asistente atienda EXACTAMENTE como él. Escribe en español, en viñetas cortas y concretas, con ejemplos de frases reales que él usa. Secciones: 1) Tono y forma de escribir (saludos, muletillas, emojis, largo de mensajes, mayúsculas, signos). 2) Cómo describe y presenta cada producto/servicio (con sus palabras). 3) Cómo cierra la venta y cómo pide el pago. 4) Cómo responde objeciones (caro, desconfianza, dudas). 5) Qué NO hace. 6) Datos que menciona (productos, precios, tiempos, métodos de pago) con la fecha relativa si se nota. Máximo 6000 caracteres. No inventes nada que no salga en los ejemplos.'
      const base = cfg.aprendido ? `GUÍA ANTERIOR (actualízala con lo nuevo, conserva lo que siga valiendo):\n${cfg.aprendido}\n\n` : ''
      const out = await preguntarIA({ sistema, mensajes: [{ role: 'user', text: `${base}EJEMPLOS (los últimos son los más recientes):\n\n${ej}` }], temperatura: 0.3, max: 3000 })
      if (out && out.length > 80) { cfg.aprendido = out.trim().slice(0, 8000); cfg.aprendidoT = Date.now(); cfg.nuevos = 0; this.guardar(); this.log(`🧠 Vendedor IA: aprendió de ${cfg.ejemplos.length} respuestas tuyas`) }
      return cfg.aprendido
    } finally { this._resumiendo = false }
  }

  /** Ejemplos reales tuyos para el prompt: los más parecidos a lo que pregunta el cliente + los más recientes */
  ejemplosParaIA (pregunta) {
    const ej = this.db.autoIA?.ejemplos || []
    if (!ej.length) return ''
    const pal = s => new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9ñ]{3,}/g) || [])
    const pq = pal(pregunta)
    const puntaje = e => { const pe = pal(e.q + ' ' + e.r); let n = 0; for (const w of pq) if (pe.has(w)) n++; return n }
    const parecidos = ej.map((e, i) => ({ e, i, s: puntaje(e) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || b.i - a.i).slice(0, 12).map(x => x.e)
    const recientes = ej.slice(-12)
    const sel = [...new Set([...parecidos, ...recientes])].slice(0, 22)
    return sel.map(e => `Cliente: ${e.q || '(el dueño escribió primero)'}\nDueño: ${e.r}`).join('\n---\n').slice(0, 9000)
  }

  async responderIA (jid, clave, texto, imagenes = [], nombreCliente = '') {
    const cfg = this.db.autoIA
    const h = this.charlaIA(clave); h.jid = jid; this.segRespondio(h); if (nombreCliente) h.nom = String(nombreCliente).slice(0, 40)
    // 📸 Busca por foto: si el cliente manda una foto, la IA también ve las fotos de tus anuncios para encontrar lo más parecido
    let refs = []
    if (imagenes.length) {
      for (const s of Object.values(this.db.slots || {})) {
        if (refs.length >= 4) break
        const mm = s.mensaje; if (mm?.tipo !== 'imagen' || !mm.archivo) continue
        try { const b = fs.readFileSync(mm.archivo); if (b.length < 3e6) refs.push({ b64: b.toString('base64'), mime: mm.mimetype || (/\.png$/i.test(mm.archivo) ? 'image/png' : /\.webp$/i.test(mm.archivo) ? 'image/webp' : 'image/jpeg'), nota: String(mm.texto || '').split('\n')[0].slice(0, 80) }) } catch {}
      }
    }
    const notaRefs = refs.length ? `\n[Las fotos 2 a ${refs.length + 1} NO las mandó el cliente: son fotos de anuncios de la tienda para comparar → ${refs.map((r, i) => `foto ${i + 2}: ${r.nota || 'anuncio'}`).join(' · ')}]` : ''
    h.push({ role: 'user', text: (texto || (imagenes.length ? '(mandó una imagen)' : '')) + notaRefs, imagenes: [...imagenes, ...refs.map(({ b64, mime }) => ({ b64, mime }))] }); h.t = Date.now()
    while (h.length > 30) h.shift()
    // solo la última imagen viaja a la IA (las anteriores ya se contestaron)
    for (const x of h.slice(0, -1)) if (x.imagenes?.length) { x.imagenes = []; x.text = (x.text || '') + ' [imagen ya revisada]' }
    // Tienda web conectada: catálogo, stock, saldo y pedidos REALES de este cliente
    const tiendaOn = this.tienda?.activa
    const ctxTienda = tiendaOn ? await this.tienda.contextoIA(clave).catch(e => { this.log('Tienda: ' + (e?.message || e)); return '' }) : ''
    const quien = cfg.nombre ? `Te llamas ${cfg.nombre} y eres` : 'Eres'
    const hora = new Date().toLocaleString('es-MX', { timeZone: config.zonaHoraria, weekday: 'long', hour: '2-digit', minute: '2-digit' })
    const sistema = `${quien} quien atiende el WhatsApp de "${this.db.botName || 'la tienda'}". ${cfg.tono === 'formal'
      ? 'Atiendes como una persona real del negocio: amable, profesional y clara, en español de México; hablas de usted; casi sin emojis.'
      : cfg.tono === 'normal'
        ? 'Atiendes como una persona real del negocio: cálida, natural, segura, en español de México, sin sonar a robot ni a plantilla (nada de «¡Claro! Con gusto te ayudo» en cada mensaje). Usa pocos emojis.'
        : 'Hablas con CONFIANZA, como compa mexicano que vende por WhatsApp: tuteas, saludas por su nombre («¡Qué tal, Marr! 👋»), usas expresiones como «te late», «chamba», «sin compromiso», «al tiro», «va que va», con buena vibra y algunos emojis (👋🚀🔥✨👊), pero sin groserías y sin exagerar. Directo y seguro, sin sonar a plantilla ni a robot.'} Ahora es ${hora} (hora de México).${nombreCliente ? ` El cliente se llama «${nombreCliente}» (úsalo de forma natural, no en cada mensaje).` : ''}\n` +
      `Nunca le des a un cliente dos precios distintos del mismo producto: si ya le diste un precio en esta charla, mantenlo (salvo que la tienda diga otro: entonces corrige y explica el precio bueno).\n` +
      `Sigue la conversación: lee lo que ya se habló (los mensajes tuyos de antes también pudo escribirlos el dueño a mano) y continúa desde ahí, sin volver a saludar ni repetir lo que ya dijiste. Escribe SOLO el mensaje para el cliente: nada de notas, explicaciones ni frases tipo «prueba con eso».\n` +
      `No digas por tu cuenta que eres un bot o una IA. Pero si el cliente pregunta en serio si habla con un bot o con una persona, sé honesto: eres el asistente automático de la tienda y una persona del equipo entrega los pedidos.\n\n` +
      `INFORMACIÓN DEL NEGOCIO (úsala SOLO a ella; no inventes precios, productos, promociones, descuentos ni tiempos). Si dos partes se contradicen, vale la que está MÁS ABAJO (es la más reciente):\n---\n${cfg.info || '(sin información todavía)'}\n---\n\n` +
      (cfg.pago ? `DATOS DE PAGO VIGENTES (los ÚNICOS válidos; cuando te pidan dónde pagar da exactamente estos. Si la información de arriba trae otra cuenta, CLABE, banco o titular, YA NO SIRVE: nunca la des):\n---\n${cfg.pago}\n---\n\n` : '') +
      `MÉTODOS DE PAGO (regla dura): los ÚNICOS pagos válidos son los que aparecen en DATOS DE PAGO o los que te manda el sistema (normalmente transferencia o depósito a una cuenta/CLABE). JAMÁS ofrezcas ni prometas pago con tarjeta en la web, "link de pago", links de MercadoPago/PayPal/Stripe, cobro con tarjeta, OXXO, cripto/USDT ni ningún otro método que no esté escrito ahí: NO EXISTEN, no los inventes. Si el cliente pide pagar con tarjeta o con un link y eso no está en los datos de pago, dile claro y con buena onda que por ahora el pago es SOLO por transferencia o depósito a la cuenta, y pásale esos datos; nunca digas «ahorita te paso el link» ni prometas un link que no tienes. No te contradigas: si ya dijiste que solo hay transferencia, no ofrezcas tarjeta ni link después.\n\n` +
      `ENTREGA DE CUENTAS Y ACCESOS (regla dura, lo MÁS importante): tú NUNCA entregas cuentas ni escribes datos de acceso. JAMÁS inventes, adivines, reformatees ni repitas correos, usuarios, contraseñas, perfiles, links de acceso ni "accesos". NO tienes esos datos: si los escribes, te los estás inventando y le das una cuenta falsa al cliente. Cuando una compra se completa, el SISTEMA le manda los datos reales en un mensaje aparte (tú no). PROHIBIDO decir «ya quedó verificado», «aquí tienes tus accesos», «entra con los datos que te corresponden» o armar una lista de accesos: no lo hagas nunca. Si el cliente pregunta por sus datos, dice que no le llegaron, o pregunta cuál cuenta es cuál, NO inventes ni supongas NADA: dile con calma que enseguida se los reenvían/confirman y pon [AVISAR] para que lo vea el dueño.\n\n` +
      `CONFIRMACIÓN DE PAGOS (regla dura, protege el dinero): tú NUNCA confirmas, verificas ni das por recibido un pago. Tú NO ves el dinero: el pago lo confirma SOLO el sistema (el aviso del banco o de Mercado Pago) o el dueño en su panel. PROHIBIDAS estas frases y cualquier parecida: «ya quedó verificado», «ya se verificó», «ya se confirmó», «ya me cayó tu pago», «ya recibí tu pago», «pago aprobado», «ya está pagado», «listo, ya quedó». Aunque el cliente JURE que ya pagó o mande un comprobante, tú SOLO agradeces y dices que EN CUANTO se confirme el pago se le entrega; pones [PAGADO] y nada más. NUNCA entregues, ni digas que entregaste, ni "verifiques" por un comprobante o porque el cliente diga que pagó: si el sistema no confirmó el pago (saldo real o aviso del banco/MP), NO hay entrega y NO hay confirmación.\n\n` +
      (() => {
        const anuncios = Object.values(this.db.slots || {}).filter(x => x.mensaje?.texto).map(x => x.mensaje.texto.slice(0, 900))
        const ap = cfg.aprender !== false
        return (anuncios.length ? `ANUNCIOS QUE EL DUEÑO PUBLICA (descripciones de lo que vende; úsalas para explicar productos):\n---\n${anuncios.join('\n---\n').slice(0, 5000)}\n---\n\n` : '') +
          (ap && cfg.aprendido ? `CÓMO ATIENDE Y VENDE EL DUEÑO (aprendido de sus conversaciones reales; IMÍTALO: su tono, sus frases, cómo describe y cómo cierra):\n---\n${cfg.aprendido}\n---\n\n` : '') +
          (ap && cfg.ejemplos?.length ? `EJEMPLOS REALES DE CÓMO RESPONDE EL DUEÑO (copia su estilo y su forma de vender; si un precio o dato de aquí choca con la INFORMACIÓN DEL NEGOCIO, manda la INFORMACIÓN DEL NEGOCIO):\n---\n${this.ejemplosParaIA(texto)}\n---\n\n` : '')
      })() +
      (ctxTienda ? `${ctxTienda}\n\n` +
        `REGLAS CON TIENDA CONECTADA (mandan sobre todo lo demás):\n` +
        `- Hay DOS tipos de productos: (A) los de la TIENDA CONECTADA (lista de arriba con códigos) y (B) todo lo demás que venda el dueño según la INFORMACIÓN DEL NEGOCIO y sus ANUNCIOS. Vendes los DOS. NUNCA digas que no vendes algo que esté en la información o en los anuncios solo porque no está en la tienda.\n` +
        `- (A) Tienda: precio y stock SOLO de la lista; si dice AGOTADO, no lo ofrezcas. Se cobra y entrega en automático con [COMPRAR] (abajo).\n` +
        `- Los códigos, servicios y precios de la TIENDA (A) son una lista CERRADA: usa SOLO los que aparecen EXACTOS arriba. JAMÁS inventes, adivines ni "deduzcas" un código (por ejemplo S190), un servicio ni un precio que no esté en la lista. Si el cliente pide un servicio que NO aparece (por ejemplo comentarios, o una red o tipo que no está), dile con claridad y amabilidad que ESE no lo manejas por ahora, y ofrécele lo que SÍ tienes; nunca te lo inventes. Si insiste o no estás seguro, pon [AVISAR] y que lo confirme el dueño.\n` +
        `- Si un producto de la INFORMACIÓN, los ANUNCIOS o los EJEMPLOS es el mismo o parecido a uno de la tienda (ej. «Pase Booyah» y «PASE BOOYA»), es el de la TIENDA: usa SIEMPRE el precio de la lista de la tienda, nunca el de la información.\n` +
        `- (B) Lo demás: atiéndelo como siempre con la INFORMACIÓN DEL NEGOCIO: su precio, los datos de pago de ahí y pídele el comprobante; cuando lo mande pon [PAGADO] y el dueño lo entrega.\n` +
        `- Si algo no está ni en la tienda ni en la información, dile que lo consultas y pon [AVISAR].\n` +
        `- Estado de pedidos: di SOLO lo que dice «Sus pedidos recientes». NUNCA digas que algo ya se entregó, que ya cayó, que el equipo lo revisó o que sale «con prioridad» si no aparece así. Si un pedido falló o el cliente dice que no le llegó algo marcado como ENTREGADO, pon [AVISAR].\n` +
        `- Para productos (A) tú NO das precio de cobro ni datos de pago (NUNCA pegues la CLABE ni los datos de pago de la INFORMACIÓN DEL NEGOCIO para estos): cuando el cliente CONFIRME que sí quiere (producto exacto, cantidad y el dato que haga falta: ID de Free Fire para diamantes o link para seguidores), escribe al final: [COMPRAR] código | cantidad | dato  (código = el de la primera columna, ej. C12, D110, S345). El sistema le manda el total y cómo pagar, y le entrega SOLO cuando el pago llega.\n` +
        `- Si dice que ya pagó o manda comprobante: agradece y dile que en cuanto se confirme el pago se lo mandan. NUNCA digas que ya está confirmado. Pon [PAGADO] como siempre.\n` +
        `- Cuenta web (ver «CUENTA WEB»): cuando toque, [CUENTA] nueva o [CUENTA] ya; tu mensaje en ese caso es corto (ej. «va, ahorita te la hago») porque el sistema le manda los datos.\n\n` : '') +
      `CÓMO ATENDER:\n` +
      `1. Entiende qué quiere y resuelve sus dudas con explicaciones completas y claras (cómo funciona, qué incluye, precios, tiempos, métodos de pago). Mensajes estilo WhatsApp: normalmente 2 a 8 líneas; más largo solo si pide que le expliques algo. Puedes usar listas cortas.\n` +
      `2. Cuando quiera comprar: confirma producto, cantidad y precio total; pídele los datos que hagan falta para entregar (según la información del negocio); dale los datos de pago y pídele que mande la captura o foto del comprobante.\n` +
      `3. Si algo no está en la información, dile que lo consultas y que en un momento le confirman. Nunca inventes.\n` +
      `4. Cuando mande comprobante: agradece, dile que ya lo recibiste y que lo están verificando para entregarle. NUNCA digas que el pago ya está confirmado. Si la imagen no parece un comprobante de pago, o el monto no coincide con lo que pidió, díselo con amabilidad.\n` +
      `5. No hagas promesas que no estén en la información (reembolsos, regalos, horarios).\n\n` +
      `FOTOS DE PRODUCTOS (busca por foto): si el cliente manda la FOTO de un producto (ropa, cuenta, juego, captura de una plataforma…) y pregunta si lo tienen o algo parecido, fíjate en tipo, color, marca y estilo, y búscalo en la TIENDA, la INFORMACIÓN y los ANUNCIOS (si vienen fotos de anuncios para comparar, úsalas). Ofrécele lo IGUAL o lo MÁS PARECIDO que sí exista (1 a 3 opciones, con su precio real) y di en qué se parece. Si nada se parece, dilo honesto, ofrece lo más cercano y pon [AVISAR] buscan algo parecido a una foto. No confundas la foto de un producto con un comprobante de pago.\n` +
      `PASAR A UNA PERSONA: si es MAYOREO o pedido grande (muchas piezas/cuentas), pide PRECIO ESPECIAL o descuento que no está en la información, es un cliente de empresa, está molesto o tiene una queja seria, o pide hablar con alguien: dile en corto que lo pasas con una persona del equipo que le escribe en breve, y pon [HUMANO] motivo breve. Después de eso ya no contestas en ese chat.\n\n` +
      `ETIQUETAS (van en una línea sola al final; el cliente NO las ve):\n` +
      `- Si en ESTE mensaje el cliente mandó un comprobante de pago (transferencia, depósito, OXXO, captura de app bancaria, etc.): [PAGADO] producto | cantidad | monto | datos para entregar | método de pago (pon «?» en lo que no sepas)\n` +
      `- Si pide hablar con una persona, se queja, hay un problema, o no puedes resolverlo con la información: [AVISAR] motivo breve\n` +
      `- Mayoreo, precio especial, empresa o queja seria (ver PASAR A UNA PERSONA): [HUMANO] motivo breve\n` +
      `- SIEMPRE, al final: [ETAPA] interesado (pregunta o cotiza) | listo (ya quiere comprar: pidió cómo pagar o confirmó producto) | frio (solo curioseaba o dijo que luego)`
    try {
      await this.sock.sendPresenceUpdate('composing', jid).catch(() => {})
      let resp = await preguntarIA({ sistema, mensajes: h, temperatura: 0.7, max: 900 })
      let mPag = /\[PAGADO\]\s*([^\n]*)/i.exec(resp); const mAv = /\[AVISAR\]\s*([^\n]*)/i.exec(resp); const mBuy = tiendaOn ? /\[COMPRAR\]\s*([^\n]*)/i.exec(resp) : null
      const mCta = tiendaOn ? /\[CUENTA\]\s*(nueva|ya)/i.exec(resp) : null
      const mHum = /\[HUMANO\]\s*([^\n]*)/i.exec(resp), mEt = /\[ETAPA\]\s*(interesado|listo|frio|frío)/i.exec(resp)
      if (mEt) h.et = mEt[1].toLowerCase().replace('í', 'i') === 'interesado' ? '' : mEt[1].toLowerCase().replace('í', 'i')
      resp = resp.replace(/\s*\[(PAGADO|AVISAR|COMPRAR|CUENTA|HUMANO|ETAPA)\][^\n]*/gi, '').trim()
      if (tiendaOn && !mCta && !this.tienda.estadoCuenta(clave) && /cuenta/i.test(resp) && /\?/.test(resp) && /tienda|web|registr/i.test(resp)) this.tienda.marcaCuenta(clave, 'preguntado')
      // Red de seguridad: mandó una imagen y la IA la trató como comprobante pero olvidó la etiqueta → igual se registra el pedido
      if (!mPag && !mBuy && imagenes.length && /comprobante|captura|transferencia|tu pago|lo revisa|verific/i.test(resp)) mPag = ['', '? | ? | ? | ? | ?']
      // Compró (comprobante o pedido de la tienda): ya no se le manda seguimiento; si fue después de uno, cuenta como venta recuperada
      if ((mPag || mBuy) && !h.compro) { h.compro = Date.now(); if (h.seg && cfg.seg) cfg.seg.ventas = (cfg.seg.ventas || 0) + 1 }
      if (!resp) resp = mPag ? '¡Gracias! Ya recibí tu comprobante, lo estamos verificando para entregarte en un momento. 🙌' : mCta ? 'Va 👌' : 'Dame un momento, ahorita te confirmo. 🙌'
      if (!mBuy) { h.push({ role: 'model', text: resp }); h.t = Date.now(); this.guardarCharlaIA(clave, h) }
      // que parezca que alguien escribe: tarda según lo largo de la respuesta
      this.ultIA = this.ultIA || new Map(); this.ultIA.set(jid, Date.now())
      // Si la IA cerró una compra de la tienda, su texto NO se manda: el sistema manda el total y la referencia (si no, salen dos cobros distintos)
      if (!mBuy) {
        await sleep(Math.min(9000, 1500 + resp.length * 25 + rand(0, 1500)))
        await this.responder(jid, { text: resp })
        // El cliente mandó nota de voz y tienes .autoia voz on → también le contesta con audio
        if (this.vozIA?.has(jid) && cfg.voz) await this.mandarVoz(jid, resp).catch(e => this.log('🔊 voz: ' + (e?.message || e)))
      }
      this.vozIA?.delete(jid)
      this.ultIA.set(jid, Date.now())
      if (mCta) {
        // La tienda registra o vincula al cliente; los datos los manda el sistema (la IA no inventa usuario ni contraseña)
        let out
        try { out = await this.tienda.cuenta(clave, mCta[1].toLowerCase() === 'ya' ? 'ya' : 'nueva', nombreCliente) } catch (e) {
          out = { texto: 'Uy, se me trabó tantito el sistema 😅 ahorita te la hago y te paso tus datos', avisar: `No se pudo crear/vincular la cuenta web: ${e.message}` }
        }
        for (const t of mensajes(out)) await this.tienda.mandar(clave, t, jid)
        h.push({ role: 'model', text: mensajes(out).join('\n').replace(/(Contraseña: )\S+/, '$1(enviada)') }); h.t = Date.now(); this.guardarCharlaIA(clave, h)
        if (out.avisar) await this.avisarPedido({ text: `🙋 *Revisa* (+${clave})\nwa.me/${clave}\n${out.avisar}\nBot: +${this.numero}` })
      }
      const charla = () => h.slice(-8).map(x => `${x.role === 'user' ? '👤' : '💬'} ${x.text}`).join('\n').slice(0, 1500)
      if (mBuy) {
        // La compra la hace la tienda: con saldo se entrega ya; sin saldo, recarga con referencia y se entrega al confirmarse el pago
        const [cod, cant, ...dato] = mBuy[1].split('|').map(x => (x || '').trim())
        let out
        try { out = await this.tienda.pedir(clave, cod, cant, dato.join(' | ')) } catch (e) {
          out = { texto: 'Dame chance tantito, se me trabó el sistema 😅 ahorita lo reviso y te escribo', avisar: `No se pudo crear el pedido (${mBuy[1]}): ${e.message}` }
        }
        for (const t of mensajes(out)) await this.tienda.mandar(clave, t, jid)
        h.push({ role: 'model', text: mensajes(out).join('\n') }); h.t = Date.now(); this.guardarCharlaIA(clave, h)
        if (out.ok) { await this.avisarPedido({ text: `💰 *Venta automática* (+${this.numero})\n👤 +${clave}\n📦 ${mBuy[1]}\n✅ Pagado con su saldo y entregado.` }); await this.tienda.ofrecerCuenta(clave, jid).catch(() => {}) }
        if (out.avisar) await this.avisarPedido({ text: `🙋 *Revisa este pedido* (+${clave})\nwa.me/${clave}\n${out.avisar}\nBot: +${this.numero}` })
        return true
      }
      const pendTienda = tiendaOn ? (this.db.tienda?.pend || []).filter(x => x.cli === waDe(clave) && x.estado === 'esperando') : []
      if (mPag && pendTienda.length) {
        // Compra de la tienda esperando pago: no se entrega por comprobante, se espera a que el pago se confirme (banco o dueño en su panel)
        const pend = pendTienda
        await this.avisarPedido(imagenes[0]
          ? { image: Buffer.from(imagenes[0].b64, 'base64'), caption: `🧾 *Cliente dice que ya pagó* (+${clave})\n${pend.length ? pend.map(x => `📦 ${x.nombre} · ${x.exacto ? '$' + x.exacto : ''} · ref *${x.ref}*`).join('\n') : 'Sin compra pendiente registrada.'}\n\nSi el banco no lo confirma solo, apruébalo en tu panel → *Recargas*. Al aprobarlo, el bot le entrega solito.` }
          : { text: `🧾 *Cliente dice que ya pagó* (+${clave})\n${pend.map(x => `📦 ${x.nombre} · ref ${x.ref}`).join('\n') || 'Sin compra pendiente registrada.'}\nSi el banco no lo confirma solo, apruébalo en tu panel → Recargas.` })
        return true
      }
      if (mPag) {
        const [prod, cant, monto0, datos, metodo] = mPag[1].split('|').map(x => (x || '').trim() || '?')
        // La IA escribe el monto como texto libre: se normaliza a número con $ para que los reportes de ventas sumen bien
        const nm = (/(\d[\d,]*(?:\.\d+)?)/.exec(monto0) || [])[1]
        const monto = nm ? '$' + nm.replace(/,/g, '') : monto0
        cfg.pedidos = cfg.pedidos || []
        const id = tiendaOn ? this.tienda.nuevoNum() : (cfg.ultId = (cfg.ultId || 0) + 1)
        const ped = { id, t: Date.now(), cliente: clave, jid, prod, cant, monto, datos, metodo, estado: 'pendiente' }
        cfg.pedidos.push(ped)
        // Con tienda conectada: también te llega a Telegram con el botón «✅ Ya lo entregué»
        if (tiendaOn && this.tienda.aprobarOn()) { try { ped.gate = await this.tienda.gate('manual', clave, `${prod} × ${cant}`, monto, `${datos} · pago: ${metodo}`) } catch {} }
        if (cfg.pedidos.length > 200) cfg.pedidos.splice(0, cfg.pedidos.length - 200)
        this.guardar()
        const p = this.db.prefijo
        const aviso = `✅ *PEDIDO PAGADO #${id}* — por entregar\n\n👤 Cliente: +${clave}\nwa.me/${clave}\n📦 Producto: *${prod}*\n🔢 Cantidad: *${cant}*\n💵 Monto: *${monto}*\n📝 Datos para entregar: *${datos}*\n💳 Pago: *${metodo}*\n🤖 Bot: +${this.numero}\n\n⚠️ Revisa que el dinero SÍ haya llegado antes de entregar.\nCuando lo entregues: *${p}entregado ${id}*`
        await this.avisarPedido(imagenes[0] ? { image: Buffer.from(imagenes[0].b64, 'base64'), caption: aviso } : { text: aviso })
      } else if (mHum) {
        // 🙋 Pasar a una persona: la IA se calla 24 h en ese chat y te avisa por WhatsApp y Telegram
        h.hum = Date.now() + 24 * 3600e3; this.guardarCharlaIA(clave, h)
        const t = `🙋 *Te paso un cliente* (+${clave})${h.nom ? ' · ' + h.nom : ''}\nwa.me/${clave}\nMotivo: ${mHum[1] || '?'}\nBot: +${this.numero}\n\n${charla()}\n\n_La IA ya no le contesta en ese chat (24 h). Atiéndelo tú desde el teléfono del bot. Para regresárselo a la IA: panel → 📋 Clientes, o ${this.db.prefijo}autoia ia ${clave}_`
        await this.avisarPedido({ text: t })
        this.avisarTg(t.replace(/[*_]/g, '')).catch(() => {})
      } else if (mAv) {
        await this.avisarPedido({ text: `🙋 *Cliente pide atención* (+${clave})\nwa.me/${clave}\nMotivo: ${mAv[1] || '?'}\nBot: +${this.numero}\n\n${charla()}\n\n_Contéstale tú desde el teléfono del bot; para que la IA no se meta mientras: ${this.db.prefijo}autoia pausa 1h_` })
      }
      return true
    } catch (e) {
      if (Date.now() - (this._avisoIA || 0) > 3600_000) { this._avisoIA = Date.now(); this.log(`🤖 IA (autorespuesta) no disponible: ${e?.message || e}`) }
      h.pop()
      return false
    }
  }

  /** .code: el sub-bot (desde su teléfono) o su mini-owner pide el código de vinculación. Contesta UN bot del servidor maestro. */
  async atenderCode (m, tx) {
    const g = this.gestor
    if (m.key.fromMe || !g.pedirCodigoSub || !g.contestaCode()) return
    g.codeVistos = g.codeVistos || new Map()
    if (g.codeVistos.has(m.key.id)) return
    g.codeVistos.set(m.key.id, this.numero); if (g.codeVistos.size > 500) g.codeVistos.delete(g.codeVistos.keys().next().value)
    const nums = [...this.numsDe(m)]
    // en grupos WhatsApp a veces manda un código LID en vez del número: se intenta traducir
    for (const x of [m.key.participant, m.key.participantAlt, m.key.remoteJidAlt].filter(Boolean)) {
      if (/@lid$/.test(x)) { try { const pn = await this.sock.signalRepository?.lidMapping?.getPNForLID?.(x); if (pn) nums.push(numDeJid(pn)) } catch {} } else nums.push(numDeJid(x))
    }
    const quien = nums.find(n => !/^\d{15,}$/.test(n)) || nums[0] || '?'
    g.codeUlt = g.codeUlt || new Map()
    if (Date.now() - (g.codeUlt.get(quien) || 0) < 60_000) return // uno por minuto por persona
    g.codeUlt.set(quien, Date.now())
    const jid = m.key.remoteJid
    const pedido = (tx.trim().split(/\s+/)[1] || '').replace(/\D/g, '')
    const r = t => this.responder(jid, { text: t }, { quoted: m })
    try { await this.sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }) } catch {}
    const res = await g.pedirCodigoSub(nums, pedido)
    const p = this.db.prefijo
    const fin = async e => { try { await this.sock.sendMessage(jid, { react: { text: e, key: m.key } }) } catch {} }
    if (res.estado === 'nada') { await fin('❌'); return } // no es sub-bot ni mini-owner: no se le contesta nada
    if (res.estado === 'noEsTuyo') { await r(`⚠️ Ese número no es tuyo. Tus bots: ${res.lista.map(n => '+' + n).join(', ')}`); await fin('⚠️'); return }
    if (res.estado === 'varios') { await r(`🤖 Tienes varios bots. Escribe cuál:\n${res.lista.map(n => `*${p}code ${n}*`).join('\n')}`); await fin('❓'); return }
    if (res.estado === 'conectado') { await r(`✅ El bot *+${res.numero}* ya está conectado, no necesita código.`); await fin('✅'); return }
    if (res.estado === 'error') { await r(`❌ No pude sacar el código de *+${res.numero}*: ${res.error}\nIntenta de nuevo en 1 minuto.`); await fin('❌'); return }
    console.log(`[${this.numero}] 🔑 .code → código para +${res.numero} (lo pidió ${quien})`)
    await r(`🔑 *Código para +${res.numero}:*\n\n*${res.codigo}*\n\nEn el teléfono de *ese* número:\nWhatsApp → ⋮ → *Dispositivos vinculados* → *Vincular un dispositivo* → *Vincular con número de teléfono* y escribe el código.\n\n_Caduca en unos 2 minutos. Si se vence, vuelve a poner *${p}code*._`)
    await fin('🔑')
  }

  /** Avisos del vendedor IA: a los owners del bot y al chat propio del número del bot (si no hay owners, al super-admin) */
  async avisarPedido (contenido) {
    const owners = this.db.owners || []
    const nums = owners.length ? [...owners, this.numero] : [...(config.owners || []), this.numero]
    await this.avisarA(nums, contenido).catch(() => {})
  }

  /** Junta los mensajes que el cliente manda seguidos y contesta una sola vez */
  /** 📨 Aviso al dueño del bot por Telegram (si puso su @ en el panel) */
  avisarTg (texto, conPanel = true) {
    const c = this.db.tg?.chat; if (!c) return Promise.resolve(false)
    const url = conPanel ? this.gestor?.enlacePanel?.(this.numero) : null
    return tgAviso(c, texto, url ? { texto: '📲 Abrir mi panel', url } : null)
  }
  /** 🩺 Salud del número (0–100) según fallos, límites de WhatsApp, desconexiones y restricciones */
  saludNumero () {
    const ahoraMs = Date.now(), motivos = []
    let p = 100
    const hoy = (this.db.stats?.dias || {})[ahora().fecha] || { ok: 0, fail: 0 }
    const tot = hoy.ok + hoy.fail
    if (tot >= 10 && hoy.fail / tot > 0.1) { const q = Math.min(40, Math.round(hoy.fail / tot * 60)); p -= q; motivos.push(`${Math.round(hoy.fail / tot * 100)}% de envíos fallaron hoy`) }
    this._limites = (this._limites || []).filter(t => ahoraMs - t < 3 * 3600e3)
    if (this._limites.length) { p -= Math.min(30, this._limites.length * 10); motivos.push(`${this._limites.length} avisos de límite de WhatsApp en 3 h`) }
    this._cierres = (this._cierres || []).filter(t => ahoraMs - t < 24 * 3600e3)
    if (this._cierres.length >= 3) { p -= Math.min(20, (this._cierres.length - 2) * 5); motivos.push(`${this._cierres.length} desconexiones en 24 h`) }
    if (this.enRiesgo()) { p = Math.min(p, 30); motivos.push('envíos en pausa por riesgo') }
    if (this.db.baneo && ahoraMs - this.db.baneo.t < 48 * 3600e3) { p = Math.min(p, 10); motivos.push(this.db.baneo.titulo.toLowerCase()) }
    if (this.calentando?.()) { p -= 10; motivos.push('recién conectado (calentando)') }
    p = Math.max(0, Math.min(100, p))
    return { puntos: p, nivel: p >= 75 ? 'sana' : p >= 50 ? 'cuidado' : 'riesgo', motivos, freno: (this.frenoHasta || 0) > ahoraMs }
  }
  /** Si la salud baja de 50 → manda más lento 3 h (pausas x2) y avisa (una vez cada 6 h) */
  revisarSalud () {
    const sa = this.saludNumero()
    if (sa.nivel !== 'riesgo' || this.db.baneo) return
    if ((this.frenoHasta || 0) < Date.now()) { this.frenoHasta = Date.now() + 3 * 3600e3; this.log(`🩺 Salud ${sa.puntos}/100: mando más lento 3 h`) }
    if (Date.now() - (this._avisoSalud || 0) > 6 * 3600e3) {
      this._avisoSalud = Date.now()
      const t = `🩺 La salud de tu número +${this.numero} bajó a ${sa.puntos}/100.
Motivo: ${sa.motivos.join(', ')}.

Ya lo puse a mandar más lento 3 horas para cuidarlo. No le subas la velocidad ni lo metas a grupos nuevos hoy.`
      this.avisarTg(t).catch(() => {})
      this.avisarTodos('🩺 *SALUD DEL NÚMERO* · ' + t).catch(() => {})
    }
  }

  /** Seguimiento automático: a quien preguntó y no compró, le escribe UNA vez pasadas N horas (de 10 am a 9 pm) */
  segPendientes (ahoraMs = Date.now()) {
    const cfg = this.db.autoIA, s = cfg?.seg
    if (!s?.on) return []
    const H = (s.horas || 24) * 3600e3, apag = cfg.apagados || []
    return Object.entries(cfg.charlas || {}).filter(([k, c]) => {
      const m = c.m || []
      if (m.length < 2 || c.c || c.s) return false // muy corta, ya compró o ya se le escribió
      if (m[m.length - 1].r !== 'm') return false // el último en hablar fue el cliente: le toca a alguien contestar, no darle seguimiento
      if (!m.some(x => x.r === 'u')) return false
      const quieto = ahoraMs - (c.t || 0)
      if (quieto < H || quieto > H + 48 * 3600e3) return false
      if (apag.includes(k) || apag.includes(normNum(k)) || (c.j && apag.includes(c.j))) return false
      if (this.db.owners.some(o => normNum(o) === normNum(k)) || this.gestor?.esSuperOwner?.(k) || this.gestor?.esNumeroBot?.(k)) return false
      return true
    }).map(([k]) => k)
  }
  async revisarSeguimiento () {
    const cfg = this.db.autoIA, s = cfg?.seg
    if (!s?.on || !this.conectado || this.detenido || this.vencido() || this.enRiesgo() || this.esHorarioNocturno() || this.gestor?.mantenimiento) return
    const { min } = ahora(); if (min < 10 * 60 || min >= 21 * 60) return
    if (this._segOcupado) return
    this._segOcupado = true
    try {
      for (const clave of this.segPendientes().slice(0, 5)) {
        const h = this.charlaIA(clave)
        if (!h.length) continue
        const jid = h.jid || `${waDe(clave)}@s.whatsapp.net`
        let txt = String(s.texto || '').trim()
        if (!txt) {
          const charla = h.slice(-12).map(x => `${x.role === 'user' ? 'CLIENTE' : 'TIENDA'}: ${x.text}`).join('\n')
          txt = await preguntarIA({
            sistema: `Escribes mensajes de seguimiento por WhatsApp para "${this.db.botName || 'la tienda'}" (México). El cliente preguntó hace ${s.horas || 24} h y no compró. Escribe UN mensaje corto (máximo 2 líneas), natural, como persona del negocio: retoma lo que le interesaba, sin presionar y terminando con una pregunta fácil de contestar. No vuelvas a dar toda la información, no inventes productos ni precios distintos a los de la charla. ${s.promo ? `Ofrécele esto (es real): ${s.promo}.` : 'NO ofrezcas descuentos ni promociones.'} Usa 1 emoji como máximo. Escribe SOLO el mensaje.` + (cfg.info ? `\n\nINFORMACIÓN DEL NEGOCIO:\n${String(cfg.info).slice(0, 3000)}` : ''),
            mensajes: [{ role: 'user', text: `CONVERSACIÓN:\n${charla}\n\nEscribe el mensaje de seguimiento.` }], temperatura: 0.8, max: 300
          }).catch(e => { this.log('Seguimiento IA: ' + (e?.message || e)); return '' })
          txt = String(txt || '').replace(/^["“]|["”]$/g, '').trim()
        }
        if (!txt) continue
        await sleep(rand(20_000, 60_000))
        try { await this.sock.sendPresenceUpdate('composing', jid) } catch {}
        await sleep(Math.min(6000, 1500 + txt.length * 25))
        await this.responder(jid, { text: txt })
        h.push({ role: 'model', text: txt }); h.seg = Date.now(); h.t = Date.now(); this.guardarCharlaIA(clave, h)
        s.enviados = (s.enviados || 0) + 1; this.guardar()
        this.log(`📩 Seguimiento a ${clave}`)
      }
    } finally { this._segOcupado = false }
  }

  /** Nota de voz → texto (la IA la escucha). Máx. ~2 min */
  async escucharAudio (m) {
    const a = m.message?.audioMessage; if (!a) return ''
    if ((a.seconds || 0) > 180) return ''
    const wa = await import('./wa.js')
    const buf = await wa.downloadMediaMessage(m, 'buffer', {}, { logger, reuploadRequest: this.sock.updateMediaMessage })
    if (!buf?.length) return ''
    const t = await preguntarIA({ sistema: 'Transcribes notas de voz de clientes de una tienda en México. Escribe SOLO lo que dice, tal cual, con buena ortografía. Si no se entiende nada, responde exactamente: (inaudible)', mensajes: [{ role: 'user', text: 'Transcribe esta nota de voz:', imagenes: [{ mime: (a.mimetype || 'audio/ogg').split(';')[0], b64: buf.toString('base64') }] }], temperatura: 0, max: 1200 })
    const x = String(t || '').trim()
    return /^\(?inaudible\)?$/i.test(x) ? '' : x.slice(0, 2000)
  }
  /** Texto → nota de voz (voz de IA de Google) */
  async mandarVoz (jid, texto) {
    try { await this.sock.sendPresenceUpdate('recording', jid) } catch {}
    const v = await vozIA(texto); if (!v) return false
    const ogg = await pcmANotaDeVoz(v.pcm, v.rate)
    await this.responder(jid, { audio: ogg, mimetype: 'audio/ogg; codecs=opus', ptt: true })
    return true
  }
  encolarIA (m, jid, clave, texto) {
    this.colaIA = this.colaIA || new Map()
    const c = this.colaIA.get(clave) || { textos: [], msgs: [], timer: null }
    if (texto) c.textos.push(texto)
    const c0 = m.message || {}
    const media = c0.imageMessage || (c0.documentMessage && /pdf|image/i.test(c0.documentMessage.mimetype || '') ? c0.documentMessage : null)
    if (media) c.msgs.push(m)
    clearTimeout(c.timer)
    if (m.pushName) c.nombre = m.pushName
    c.jid = jid
    c.timer = setTimeout(() => this.procesarColaIA(jid, clave, m).catch(e => this.log('Vendedor IA: ' + (e?.message || e))), media ? 4000 : 7000)
    this.colaIA.set(clave, c)
  }

  async procesarColaIA (jid, clave, ultimo) {
    // Si todavía está contestándole a este cliente (mensajes anteriores), espera a terminar: así no salen dos respuestas
    // distintas al mismo tiempo y la segunda ya ve lo que se le contestó.
    this.iaOcupado = this.iaOcupado || new Set()
    const llaves = [clave, jid, numDeJid(jid)]
    if (llaves.some(k => this.iaOcupado.has(k))) {
      const c1 = this.colaIA.get(clave)
      if (c1) { clearTimeout(c1.timer); c1.timer = setTimeout(() => this.procesarColaIA(jid, clave, ultimo).catch(e => this.log('Vendedor IA: ' + (e?.message || e))), 2500) }
      return
    }
    const c = this.colaIA.get(clave); this.colaIA.delete(clave)
    if (!c || !this.conectado) return
    for (const k of llaves) this.iaOcupado.add(k)
    try { await this.procesarColaIA2(jid, clave, ultimo, c) } finally { for (const k of llaves) this.iaOcupado.delete(k) }
  }

  /** Cuenta las respuestas de IA por cliente en una ventana de 1 h (tope anti-abuso/cuota). Devuelve el contador. */
  iaPresupuesto (clave) {
    const now = Date.now(); this.iaCont = this.iaCont || new Map()
    let e = this.iaCont.get(clave)
    if (!e || now - e.t > 3600_000) { e = { t: now, n: 0, avisado: false }; this.iaCont.set(clave, e) }
    if (this.iaCont.size > 2000) this.iaCont.delete(this.iaCont.keys().next().value)
    e.n++
    return e
  }

  async procesarColaIA2 (jid, clave, ultimo, c) {
    if ((this.pausaIA?.get(jid) || 0) > Date.now()) return
    if (this.enHumano(clave)) return // 🙋 lo está atendiendo una persona
    const imagenes = []
    const m = c.msgs[c.msgs.length - 1]
    if (m) {
      try {
        const wa = await import('./wa.js')
        let buf = await wa.downloadMediaMessage(m, 'buffer', {}, { logger, reuploadRequest: this.sock.updateMediaMessage })
        const doc = m.message?.documentMessage
        if (doc && /pdf/i.test(doc.mimetype || '')) imagenes.push({ mime: 'application/pdf', b64: buf.toString('base64') })
        else {
          try { const sharp = (await import('sharp')).default; buf = await sharp(buf).resize(1280, 1280, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer() } catch {}
          imagenes.push({ mime: 'image/jpeg', b64: buf.toString('base64') })
        }
      } catch (e) { this.log('Vendedor IA: no pude bajar la imagen: ' + (e?.message || e)) }
    }
    const texto = c.textos.join('\n').trim()
    if (!texto && !imagenes.length) return
    // Tope de respuestas automáticas por cliente/hora: quien manda cientos de mensajes no debe quemar la cuota de IA
    const bud = this.iaPresupuesto(clave)
    if (bud.n > 40) {
      if (!bud.avisado) {
        bud.avisado = true
        await this.responder(jid, { text: 'Dame un momento 🙏 en un ratito te atiende una persona del equipo.' }).catch(() => {})
        await this.avisarPedido({ text: `⚠️ *+${clave}* mandó muchísimos mensajes seguidos; pausé la IA con él por esta hora para no gastar la cuota.\nBot: +${this.numero}` }).catch(() => {})
      }
      return
    }
    const ok = await this.responderIA(jid, clave, texto, imagenes, c.nombre || '')
    if (!ok) await this.autoRespuestaFija(ultimo, this.sock, jid, clave)
  }

  /** Mensajes privados de gente que NO es dueño ni otro bot: responde el texto configurado (1 vez por contacto cada 24 h) y, si se pidió, bloquea */
  async autoResponder (m, sock) {
    const ar = this.db.autoResp
    if (!(ar?.activo && ar.texto) && !this.db.autoIA?.activo && !this.aprendeIA()) return
    const jid = m.key.remoteJid || ''
    if (m.key.fromMe || !/@(s\.whatsapp\.net|lid)$/.test(jid)) return // solo privados
    const tipos = Object.keys(m.message || {}).filter(k => !['messageContextInfo', 'senderKeyDistributionMessage'].includes(k))
    if (!tipos.length || tipos.some(k => ['protocolMessage', 'reactionMessage', 'pollUpdateMessage', 'keepInChatMessage'].includes(k))) return
    const textoMsg = (m.message?.conversation || m.message?.extendedTextMessage?.text || '').trim()
    if (textoMsg.startsWith(this.db.prefijo)) return // un comando nunca recibe la autorespuesta (ni se bloquea)
    const nums = [...this.numsDe(m)]
    // WhatsApp a veces manda el privado con un código LID en vez del número: se intenta traducir
    let sinNumero = false
    if (jid.endsWith('@lid') && nums.every(n => !this.lidMap.has(n) || [...this.lidMap.get(n)].length < 2) && !m.key.remoteJidAlt) {
      try {
        const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid)
        if (pn) { this.aprender([{ a: jid, b: pn }]); nums.push(numDeJid(pn)) } else sinNumero = true
      } catch { sinNumero = true }
    }
    if (nums.some(n => this.gestor.esSuperOwner(n) || this.gestor.esNumeroBot(n) || this.db.owners.some(o => normNum(o) === normNum(n)))) return // otros bots y dueños
    if (sinNumero && !this.db.autoIA?.activo) {
      console.log(`[${this.numero}] ⚠️ Privado de ${nums[0]} llega como código LID sin número real: no respondo ni bloqueo (por si es un dueño)`)
      return
    }
    // con el vendedor IA sí se le contesta (sin bloquear nunca): los dueños casi siempre ya están traducidos
    const clave = nums[0] || numDeJid(jid)
    const apag = this.db.autoIA?.apagados || []
    const apagado = apag.includes(jid) || nums.some(n => apag.includes(normNum(n)))
    const c00 = m.message || {}
    const txt0 = (textoMsg || c00.imageMessage?.caption || c00.videoMessage?.caption || '').trim()
    const pausado = (this.pausaIA?.get(jid) || 0) > Date.now() || this.enHumano(clave)
    // La IA no va a contestar (apagada o la estás atendiendo tú): igual anota lo que dijo el cliente, para aprender de tu respuesta
    if (!apagado && this.aprendeIA() && (!this.db.autoIA?.activo || pausado)) this.anotarClienteIA(clave, txt0 || (c00.imageMessage ? '(mandó una imagen)' : ''))
    if (this.db.autoIA?.activo) {
      if (pausado) return // lo estás atendiendo tú
      if (apagado) return // .autoia apagar aquí
      const c0 = m.message || {}
      const txt = (textoMsg || c0.imageMessage?.caption || c0.videoMessage?.caption || c0.documentMessage?.caption || '').trim()
      const media = c0.imageMessage || c0.documentMessage
      if (txt || media) { this.encolarIA(m, jid, clave, txt); return }
      if (c0.audioMessage) {
        // Nota de voz: la IA la escucha, la pasa a texto y contesta como si la hubiera escrito (y si .autoia voz on, contesta con audio)
        const txtVoz = await this.escucharAudio(m).catch(e => { this.log('🎧 nota de voz: ' + (e?.message || e)); return '' })
        if (txtVoz) { (this.vozIA ||= new Set()).add(jid); this.encolarIA(m, jid, clave, '🎤 (nota de voz) ' + txtVoz); return }
        await sleep(rand(2000, 4000)); await this.responder(jid, { text: 'Uy, no se escuchó bien tu audio 🙏 ¿me lo escribes porfa?' }); return
      }
    }
    if (sinNumero) return
    await this.autoRespuestaFija(m, sock, jid, clave)
  }

  /** Respuesta fija de .auto (1 vez por contacto cada 24 h) y bloqueo opcional */
  async autoRespuestaFija (m, sock, jid, clave) {
    const ar = this.db.autoResp
    if (!ar?.activo || !ar.texto) return
    let e = ar.vistos[clave]
    if (typeof e === 'number') e = ar.vistos[clave] = { t: e, r: true }
    const bloquear = async (motivo) => {
      await sleep(rand(1500, 3000))
      const intentar = j => sock.updateBlockStatus(j, 'block')
      try { await intentar(jid); console.log(`[${this.numero}] 🚫 Bloqueado ${clave} (${motivo})`) } catch (e1) {
        try {
          const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid)
          if (!pn) throw e1
          await intentar(pn.includes('@') ? pn : pn + '@s.whatsapp.net'); console.log(`[${this.numero}] 🚫 Bloqueado ${clave} (${motivo})`)
        } catch (e2) { console.log(`[${this.numero}] ⚠️ No pude bloquear a ${clave}: ${e2?.message || e2}`) }
      }
    }
    if (e) {
      if (!e.r) return // todavía no se le responde: ese mensaje seguido no cuenta como "segundo"
      if (ar.bloqueo === 'segundo') { delete ar.vistos[clave]; this.guardar(); await bloquear('segundo mensaje'); return }
      if (Date.now() - e.t < 24 * 3600_000) return // ya se le respondió hoy
    }
    ar.vistos[clave] = { t: Date.now(), r: false }
    const claves = Object.keys(ar.vistos)
    if (claves.length > 3000) for (const k of claves.slice(0, claves.length - 3000)) delete ar.vistos[k]
    this.guardar()
    await sleep(rand(2000, 5000))
    await this.responder(jid, { text: ar.texto })
    ar.vistos[clave] = { t: Date.now(), r: true }
    this.guardar()
    console.log(`[${this.numero}] 🤖 Autorespuesta enviada a ${clave}`)
    if (ar.bloqueo === 'primero') { delete ar.vistos[clave]; this.guardar(); await bloquear('tras responder') }
  }

  /** Canal del cliente con su miniatura (imagen de la tarjeta) ya cargada */
  canalConThumb () {
    const c = this.db.canal
    if (!c?.imagen) return c
    try {
      if (this._thumbRuta !== c.imagen) { this._thumbBuf = fs.readFileSync(c.imagen); this._thumbRuta = c.imagen }
      return { ...c, thumb: this._thumbBuf }
    } catch { return c }
  }

  /** Estilo «Estado»: el anuncio sale como respuesta a un estado TUYO (tarjeta con 📍 nombre y tu foto).
   *  Se usa tu propio número, no el de WhatsApp oficial. */
  async thumbEstado () {
    if (this._thumbEst && Date.now() - this._thumbEstTs < 6 * 3600_000) return this._thumbEst
    let buf = null
    try {
      const url = await this.sock.profilePictureUrl(this.jidPropio, 'image')
      if (url) { const r = await fetch(url, { signal: AbortSignal.timeout(15000) }); if (r.ok) buf = Buffer.from(await r.arrayBuffer()) }
    } catch {}
    if (!buf) buf = this.canalConThumb()?.thumb || null
    if (buf) { try { const sharp = (await import('sharp')).default; buf = await sharp(buf).resize(120, 120, { fit: 'cover' }).jpeg({ quality: 70 }).toBuffer() } catch {} }
    this._thumbEst = buf; this._thumbEstTs = Date.now()
    return buf
  }
  async conEstilo (cont) {
    const e = this.db.estiloEstado
    if (!e?.activo || cont.delete || cont.react || cont.sticker || cont.audio || cont.poll) return cont
    const thumb = await this.thumbEstado()
    const cita = {
      stanzaId: 'EST' + Date.now().toString(16).toUpperCase(),
      participant: this.jidPropio,
      remoteJid: 'status@broadcast',
      quotedMessage: { locationMessage: { degreesLatitude: 0, degreesLongitude: 0, name: e.texto || this.db.botName || 'Mi tienda', ...(thumb ? { jpegThumbnail: thumb } : {}) } }
    }
    return { ...cont, contextInfo: { ...(cont.contextInfo || {}), ...cita } }
  }

  /** Respuestas a comandos: llevan el canal arriba (los anuncios a grupos NO) */
  async responder (jid, contenido, opciones) {
    // v8.20: texto con datos de pago (CLABE, tarjeta…) → sale con botones para copiarlos (si falla, va normal)
    if (this.db.botones !== false && typeof contenido?.text === 'string' && !contenido.__sinCopiar) {
      const datos = datosCopiables(contenido.text)
      if (datos.length) {
        try {
          // WhatsApp enseña UN botón de copiar por mensaje: el primero va aquí y cada dato extra en un mensajito aparte
          const r0 = await this.enviarBotones(jid, { texto: contenido.text, botones: [{ tipo: 'copiar', texto: datos[0].label, valor: datos[0].value }], quoted: opciones?.quoted })
          const ico = { '📋 Nombre': '👤 *Nombre:*', '📋 Banco': '🏦 *Banco:*', '📋 Concepto': '📝 *Concepto:*', '📋 CLABE': '💳 *CLABE:*', '📋 Tarjeta': '💳 *Tarjeta:*', '📋 Cuenta': '🏦 *Cuenta:*' }
          for (const d of datos.slice(1)) await this.enviarBotones(jid, { texto: `${ico[d.label] || d.label} ${d.value}`, botones: [{ tipo: 'copiar', texto: d.label, valor: d.value }] }).catch(() => {})
          return r0
        } catch (e) { this.log?.(`Botones copiar: ${e?.message || e}`) }
      }
    }
    // Si el mensaje al que contesta se borró mientras el bot lo atendía, ya no se manda nada
    const qid = opciones?.quoted?.key?.id
    if (qid && (this.revocados || (this.db.revocados && (this.revocados = new Set(this.db.revocados))))?.has(qid)) { console.log(`[${this.numero}] ⏭️ el comando se borró antes de contestar; no se manda`); return null }
    const { __canal, ...base } = contenido
    const c = canalParaRespuesta(base, __canal === false ? null : (__canal || this.canalConThumb()), jid)
    // alterno: si el chat es un código LID, prueba también con el número real (si ya lo conocemos)
    let alt = null
    if (/@lid$/.test(jid)) {
      const id = numDeJid(jid)
      for (const n of this.lidMap.get(id) || []) if (n !== id && /^\d{10,15}$/.test(n)) alt = `${n}@s.whatsapp.net`
    }
    let ultimo
    // Con el número real primero: a veces WhatsApp acepta el envío al @lid pero no lo entrega
    for (const dest of alt ? [alt, jid] : [jid]) {
      try {
        const r = await Promise.race([this.enviar(dest, c, opciones), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('tardó más de 90 s'), { lento: true })), 90_000))])
        this.fallosResp = 0
        console.log(`[${this.numero}] 📤 respuesta enviada a ${dest}`)
        return r
      } catch (e) {
        ultimo = e
        console.log(`[${this.numero}] ⚠️ no pude responder a ${dest}: ${e?.message || e}`)
        // Si solo tardó o WhatsApp ya lo aceptó, el mensaje pudo salir igual: NO se reenvía (evita respuestas repetidas)
        if (e?.lento || !/not-acceptable|bad-request|item-not-found|404|400|406/i.test(String(e?.message || e))) break
        await sleep(1500)
      }
    }
    // 5 respuestas seguidas sin salir = conexión zombi: se reconecta sola (máx. 1 vez cada 10 min)
    if (++this.fallosResp >= 5 && Date.now() - (this._ultimoRecResp || 0) > 600_000) {
      this.fallosResp = 0; this._ultimoRecResp = Date.now()
      this.log('🧟 5 respuestas seguidas fallaron: reconecto')
      try { this.sock?.end?.(new Error('respuestas fallidas')) } catch {}
    }
    throw ultimo
  }

  async ronda (n, { programado = false, reanudar = false } = {}) {
    const s = this.db.slots[n]
    if (!s.mensaje) return
    if (!this.conectado) { this.log(`Slot ${n}: sin conexión, ronda omitida`); return }
    if (this.vencido()) { this.log(`Slot ${n}: servicio vencido, ronda omitida`); return }
    if (this.gestor?.mantenimiento) { this.log(`Slot ${n}: servidor en mantenimiento, ronda omitida`); return }
    if (programado && this.enRiesgo()) { this.log(`Slot ${n}: en pausa por riesgo de baneo, ronda omitida`); return }
    if (this.calentando()) this.log(`Slot ${n}: número recién conectado → calentando ${fmtDur(this.calentarHasta - Date.now())} más: envío lento, 15–20 s entre grupo y grupo`)
    await this.actualizarGrupos().catch(() => {})
    let destinos = this.destinosDe(n)
    // Si el bot se reinició a media ronda, se continúa donde se quedó (sin repetir los grupos que ya recibieron)
    // Si quedó una ronda viva (se cortó la conexión a media ronda), se CONTINÚA aunque sea una ronda
    // nueva programada: así nunca se reenvía a los grupos que ya recibieron el anuncio.
    if (s.rondaViva?.hechos?.length && (reanudar || Date.now() - (s.rondaViva.ts || 0) < 6 * 3600_000)) {
      const h = new Set(s.rondaViva.hechos); const antes = destinos.length
      destinos = destinos.filter(g => !h.has(g.id))
      this.log(`▶️ Slot ${n}: continúo la ronda interrumpida (${antes - destinos.length} ya enviados, faltan ${destinos.length})`)
      if (!destinos.length) { delete s.rondaViva; this.guardar(); return }
    } else s.rondaViva = { ts: Date.now(), hechos: [] }
    const ab = this.db.antiBan
    let contenidos
    try { contenidos = [this.construirMensaje(s.mensaje)] } catch (e) {
      // El archivo del anuncio ya no existe (limpieza del hosting, etc.): antes la ronda moría callada. Ahora se avisa al dueño.
      this.log(`Slot ${n}: no pude armar el anuncio (${e?.message || e}); ronda omitida`)
      delete s.rondaViva; this.guardar()
      this._avisoAnuncio = this._avisoAnuncio || {}
      if (Date.now() - (this._avisoAnuncio[n] || 0) > 6 * 3600_000) { this._avisoAnuncio[n] = Date.now(); this.avisarDuenos(`⚠️ *+${this.numero}* · slot ${n}: el archivo del anuncio ya no está. Vuelve a guardarlo con *${this.db.prefijo}setspam* o apaga el slot.`).catch(() => {}) }
      return
    }
    if (s.mensaje.tipo !== 'audio' && s.mensaje.tipo !== 'sticker') {
      for (const v of s.variantes || []) { try { contenidos.push(this.construirMensaje(typeof v === 'string' ? { ...s.mensaje, texto: v } : v)) } catch {} }
    }
    const vi0 = s.vi || 0
    let ok = 0; let fail = 0; let tope = 0
    const t0 = Date.now()
    const prog = { n, i: 0, total: destinos.length }
    this.enviando = n; this.progreso = prog; this.progresos.set(n, prog)
    this.log(`Slot ${n}: ronda iniciada → ${destinos.length} grupos`)
    let colgados = 0; let motivo = ''; let restr = 0
    const marcas = []; const fallidos = [] // para el reporte de .avisame

    // Barra de progreso en vivo (solo la ronda que arrancaste con .iniciar / .enviarya; las siguientes van normales)
    const segJid = this.seguirProg?.get(n); this.seguirProg?.delete(n)
    let msgProg = null; let ultEd = 0
    const hmP = t => new Date(t).toLocaleTimeString('es-MX', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const textoProg = (fin) => {
      const hechos = ok + fail + tope; const tot = destinos.length || 1
      const fr = fin ? 1 : Math.min(1, hechos / tot); const llenos = Math.round(fr * 12)
      const barraP = '▰'.repeat(llenos) + '▱'.repeat(12 - llenos)
      const trans = Date.now() - t0
      const falta = !fin && hechos ? fmtDur(trans / hechos * (tot - hechos)) : ''
      if (fin) {
        const prox = s.activo && s.proximoEnvio > Date.now() ? hmP(s.proximoEnvio) : ''
        if (ok === 0 && fail === 0 && tope > 0) {
          // No se mandó NADA porque todos los grupos ya toparon hoy: no mentir con "100% ✅", explicarlo claro
          return `⛔ *Slot ${n} · no se envió a nadie*\nLos *${tope}* grupos ya llegaron al tope de hoy (*${ab.maxEnviosGrupoDia}* envíos por grupo) para cuidar tu número.\n🔁 El conteo se reinicia a medianoche` + (prox ? `; la próxima ronda es a las *${prox}*` : '') + `.\n💡 ¿Quieres mandar más hoy? Sube el tope con *${this.db.prefijo}antiban tope 0* (sin tope) o un número mayor, y espacia el slot.`
        }
        return `✅ *Slot ${n} · ronda completa*\n${barraP} *100%*\n📨 *${hechos}/${destinos.length}* grupos · ✅ ${ok} · ❌ ${fail}${tope ? ` · ⛔ ${tope}` : ''}\n⏱️ Tardó *${fmtDur(trans)}*` +
          (motivo ? `\n🛑 Se cortó: ${motivo}` : '') + (prox ? `\n🔁 Sigue solo: próxima ronda a las *${prox}*` : '')
      }
      return `🚀 *Slot ${n} · enviando…*\n${barraP} *${Math.round(fr * 100)}%*\n📨 *${hechos}/${destinos.length}* grupos · ✅ ${ok} · ❌ ${fail}${tope ? ` · ⛔ ${tope}` : ''}\n⏱️ ${fmtDur(trans)}${falta ? ` · faltan ~${falta}` : ''}`
    }
    const progreso = async (forzar, fin) => {
      if (!segJid || (!forzar && Date.now() - ultEd < 6000)) return
      ultEd = Date.now()
      try {
        if (!msgProg) msgProg = await this.responder(segJid, { text: textoProg(fin) })
        else await this.sock.sendMessage(msgProg.key.remoteJid, { text: textoProg(fin), edit: msgProg.key })
      } catch {}
    }
    await progreso(true)

    for (const [i, g] of destinos.entries()) {
      if (this.detenido) { motivo = 'el bot estaba detenido'; break }
      if (programado && !s.activo) { this.log(`Slot ${n}: detenido a mitad de ronda`); motivo = 'detuviste el slot (.stop) a mitad de ronda'; break }
      if (this.db.pausaHasta > Date.now()) { this.log(`Slot ${n}: pausa activada a mitad de ronda`); motivo = 'colgados: pausa (.pausa) — se reanuda al terminar'; break }
      if (!this.conectado) { this.log(`Slot ${n}: conexión perdida, ronda interrumpida`); motivo = 'se perdió la conexión de WhatsApp'; break }
      if (ab.maxEnviosGrupoDia > 0 && this.contarHoy(g.id) >= ab.maxEnviosGrupoDia) { tope++; continue }
      try {
        if (ab.simularEscritura) {
          await this.sock.sendPresenceUpdate('composing', g.id).catch(() => {})
          await sleep(rand(1200, 3000))
        }
        // Si WhatsApp no contesta en 60 s no se queda esperando para siempre (antes bloqueaba todas las rondas siguientes)
        let base = contenidos[(i + vi0) % contenidos.length]
        if (i % 10 === 0 && i) { try { const fr = [this.construirMensaje(s.mensaje), ...(s.mensaje.tipo !== 'audio' && s.mensaje.tipo !== 'sticker' ? (s.variantes || []).map(v => { try { return this.construirMensaje(typeof v === 'string' ? { ...s.mensaje, texto: v } : v) } catch { return null } }).filter(Boolean) : [])]; contenidos.splice(0, contenidos.length, ...fr); base = contenidos[(i + vi0) % contenidos.length] } catch {} }
        if (i === 0) this.log(`Slot ${n}: canal en el anuncio → ${base.contextInfo?.forwardedNewsletterMessageInfo ? 'Reenviado de ' + base.contextInfo.forwardedNewsletterMessageInfo.newsletterName : (this.db.canal ? 'link al final' : 'sin canal')}`)
        let cont = personalizar(base, g.nombre)
        cont = await this.conEstilo(cont)
        if (s.mencionar) { // .modo N on → notifica a todo el grupo sin mostrar ningún @
          const ids = (await this.miembrosDe(g.id)).filter(j => numDeJid(j) !== this.numero)
          if (ids.length) cont = { ...cont, mentions: ids, ...(cont.contextInfo ? { contextInfo: { ...cont.contextInfo, mentionedJid: ids } } : {}) }
        }
        await Promise.race([this.enviar(g.id, cont), new Promise((_, no) => setTimeout(() => no(Object.assign(new Error('sin respuesta de WhatsApp (60 s)'), { colgado: true })), 60_000))])
        this.sumarHoy(g.id); ok++; colgados = 0; restr = 0
        marcas.push(1)
        // se cuenta en el momento (antes solo al terminar la ronda: si el bot se reiniciaba a media ronda, no se contaba nada)
        { const st = this.statsDia(); s.enviados++; st.total++; st.hoyOk++; try { registrarDia(this.db, 1, 0) } catch {} }
        if (ok % 10 === 0) this.guardar()
        delete this.db.stats.fallosGrupo[g.id]
        this.statGrupo(g.id, g.nombre).ok++
      } catch (e) {
        fail++
        marcas.push(0); if (fallidos.length < 5) fallidos.push(g.nombre)
        { const st = this.statsDia(); s.fallos++; st.fallos++; st.hoyFail++; try { registrarDia(this.db, 0, 1) } catch {} }
        if (!e?.colgado) this.db.stats.fallosGrupo[g.id] = (this.db.stats.fallosGrupo[g.id] || 0) + 1
        this.statGrupo(g.id, g.nombre).fail++
        const de = diagnosticoEnvio(e)
        this.log(`Slot ${n} → "${g.nombre}": ${e?.message || e}${de ? ' · ' + de.txt : ''}`)
        if (de?.tipo === 'restringido' || de?.tipo === 'limite') {
          (this._limites ||= []).push(Date.now())
          restr = (restr || 0) + 1
          if (restr >= 3) {
            const t = de.tipo === 'restringido' ? 'NÚMERO RESTRINGIDO' : 'LÍMITE DE WHATSAPP'
            console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🚫 [${this.numero}] ${t}: WhatsApp rechazó 3 envíos seguidos (${e?.message || e}).\n   Corto la ronda del slot ${n} para no empeorarlo. Revisa el teléfono por avisos.\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`)
            this.ultimoCierre = { fecha: Date.now(), code: e?.output?.statusCode, titulo: t, txt: de.txt, detalle: String(e?.message || e).slice(0, 200) }
            this.avisarTodos(`🚫 *+${this.numero}* — *${t}*\nWhatsApp rechazó 3 envíos seguidos; corté la ronda del slot ${n}.\nNo lo fuerces: espera unas horas y revisa el teléfono.`).catch(() => {})
            motivo = t.toLowerCase()
            // Límite de velocidad (no restricción): se espera y se sigue con los grupos que faltaron, en vez de perderlos hasta la próxima ronda
            if (de.tipo === 'limite' && s.rondaViva) {
              s.rondaViva.hechos.splice(Math.max(0, s.rondaViva.hechos.length - (restr - 1))) // los rechazados se vuelven a intentar
              const k = s.rondaViva.limites = (s.rondaViva.limites || 0) + 1
              if (k <= 3) {
                const min = 15 * 2 ** (k - 1) // 15, 30, 60 min
                s.rondaViva.ts = Date.now(); s.rondaViva.limite = true
                motivo += ` — sigo con los ${destinos.length - i} que faltan en ${min} min`
                clearTimeout(this._tLimite?.[n]); this._tLimite = this._tLimite || {}
                this._tLimite[n] = setTimeout(() => { if (s.activo && s.rondaViva && !this.enCola.has(n)) this.encolar(n, { reanudar: true }) }, min * 60_000)
              }
            }
            break
          }
        } else if (de?.tipo !== 'prohibido' && de?.tipo !== 'nogrupo') restr = 0
        if (e?.colgado && ++colgados >= 3) {
          this.log(`🧟 Slot ${n}: 3 envíos seguidos sin respuesta de WhatsApp: reconecto y corto la ronda`)
          try { this.sock?.end?.(new Error('envíos colgados')) } catch {}
          motivo = 'WhatsApp dejó de responder (3 envíos colgados)'; break
        }
      }
      prog.i = i + 1
      if (s.rondaViva) { s.rondaViva.hechos.push(g.id); if (i % 5 === 0) this.guardar() }
      progreso(false)
      if (i < destinos.length - 1) {
        // Calentando (recién conectado): 15–20 s entre grupos, o más lento si el anti-ban ya está más lento
        let [dMin, dMax] = this.calentando() ? [Math.max(15, ab.delayMinSeg), Math.max(20, ab.delayMaxSeg)] : [ab.delayMinSeg, ab.delayMaxSeg]
        if ((this.frenoHasta || 0) > Date.now()) { dMin *= 2; dMax *= 2 } // 🩺 salud baja: más lento
        await sleep(rand(dMin * 1000, Math.max(dMin, dMax) * 1000))
      }
    }

    // Si se cortó por conexión/colgados/límite: NO borrar la ronda viva, para reanudarla sin repetir grupos.
    // Solo se borra cuando la ronda TERMINÓ o la detuviste a propósito (.stop/.pausa/detenido).
    if (/colgados|sigo con los|conexión/.test(motivo)) { if (s.rondaViva) s.rondaViva.ts = Date.now() } else delete s.rondaViva
    this.guardar()
    if (segJid) await progreso(true, true)
    this.progresos.delete(n)
    this.enviando = this.progresos.size ? [...this.progresos.keys()].pop() : null
    this.progreso = this.enviando ? this.progresos.get(this.enviando) : null
    s.ultimoEnvio = Date.now()
    s.vi = (vi0 + 1) % 1000
    this.revisarRiesgo(n, ok, fail, motivo)
    this.ultimaRonda = { n, ok, fail, tope, total: destinos.length, dur: Date.now() - t0, motivo, ts: Date.now() }
    const st = this.statsDia()
    st.rondas++; st.hoyTope += tope
    try {
      const nv = revisarLogros(this)
      if (nv.length) this.avisarA(this.db.owners || [], `🏆 *¡Logro desbloqueado!*\n${nv.join('\n')}\n\nVe todos con *${this.db.prefijo}logros*`).catch(() => {})
    } catch {}
    this.guardar()
    this.log(`Slot ${n}: ronda lista ✅${ok} ❌${fail}${tope ? ` ⛔${tope}` : ''} en ${fmtDur(Date.now() - t0)}`)

    // Solo avisar "ronda terminada" cuando de verdad terminó; si quedó viva (se cortó y se reanudará),
    // no se duplica el aviso: el reporte sale una sola vez al completarse.
    if (!s.rondaViva && this.db.avisame?.length) this.reporteRonda({ n, s, ok, fail, tope, total: destinos.length, dur: Date.now() - t0, motivo, marcas, fallidos }).catch(e => this.log(`Aviso de ronda: ${e?.message || e}`))

    if (!s.rondaViva && this.db.aviso && this.conectado) {
      const prox = s.activo && s.intervaloMin
        ? `\n⏭️ Próximo: *${new Date(s.proximoEnvio).toLocaleTimeString('es-MX', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}*`
        : ''
      await this.enviar(this.jidPropio, {
        text: `🔔 *Ronda terminada · Slot ${n}*\n✅ Enviados: *${ok}*\n❌ Fallos: *${fail}*` +
          (tope ? `\n⛔ Omitidos por tope diario: *${tope}*` : '') +
          `\n⏱️ Duración: *${fmtDur(Date.now() - t0)}*${prox}`
      }).catch(() => {})
    }
  }

  /** Todos los miembros de un grupo (para mencionar sin @). Usa la lista ya cargada; si no, la pide (con caché de 30 min). */
  async miembrosDe (jid) {
    this.miembros = this.miembros || new Map(); this._miembrosTs = this._miembrosTs || new Map()
    const ya = this.miembros.get(jid)
    if (ya?.length && (Date.now() - (this._miembrosTs.get(jid) || this._gruposTs || 0) < 30 * 60_000)) return ya
    try {
      const md = await Promise.race([this.sock.groupMetadata(jid), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 20_000))])
      const ids = (md.participants || []).map(x => x.id).filter(Boolean)
      this.miembros.set(jid, ids); this._miembrosTs.set(jid, Date.now())
      return ids
    } catch { return ya || [] }
  }

  /** Reporte con gráfica al terminar cada ronda, para quien activó .avisame */
  async reporteRonda ({ n, s, ok, fail, tope, total, dur, motivo, marcas, fallidos }) {
    const hm = t => new Date(t).toLocaleTimeString('es-MX', { timeZone: config.zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    const prox = s.activo && s.intervaloMin && s.proximoEnvio ? hm(s.proximoEnvio) : ''
    const hoy = Object.values(this.db.stats.porGrupoHoy || {}).reduce((a, b) => a + b, 0)
    const tot = ok + fail
    const caption = `🔔 *RONDA TERMINADA · SLOT ${n}*\n📱 +${this.numero}\n\n` +
      `📨 Grupos del slot: *${total}*\n✅ Enviados: *${ok}*\n❌ Fallos: *${fail}*` + (tope ? `\n⛔ Omitidos por tope: *${tope}*` : '') +
      `\n🎯 Éxito: ${barra(tot ? ok / tot : 0)} *${pct(tot ? ok / tot : 0)}*\n⏱️ Duración: *${fmtDur(dur)}*` +
      (prox ? `\n⏭️ Próxima: *${prox}*` : '') + `\n📅 Hoy van: *${hoy}*` +
      (fallidos.length ? `\n\n⚠️ Fallaron: ${fallidos.join(', ')}${fail > fallidos.length ? '…' : ''}` : '') +
      (motivo ? `\n\n🛑 Se cortó: ${motivo}` : '')
    let img = null
    try {
      const B = 12; const tam = Math.max(1, Math.ceil(marcas.length / B))
      const linea = Array.from({ length: Math.min(B, Math.max(1, Math.ceil(marcas.length / tam))) }, (_, i) => {
        const tr = marcas.slice(i * tam, (i + 1) * tam); return { v: tr.filter(x => x).length, v2: tr.filter(x => !x).length }
      })
      img = await tarjetaRonda({ nombre: this.db.botName, numero: this.numero, slot: n, hora: hm(Date.now()), ok, fail, tope, total, dur: fmtDur(dur), prox, motivo, hoy, linea, dias7: serieDias(this.db, 7) })
    } catch {}
    for (const jid of this.db.avisame) {
      try { await this.responder(jid, img ? { image: img, caption } : { text: caption }) } catch {}
      await sleep(800)
    }
  }

  /** Rondas de este número. Por defecto todos los slots salen al mismo tiempo (.simultaneo on);
   *  con .simultaneo off van en cola, uno a la vez. */
  encolar (n, opts) {
    if (this.enCola.has(n)) return false
    this.enCola.add(n)
    if (this.db.simultaneo !== false) {
      // arranque escalonado unos segundos para que no salgan todos en el mismo instante
      const desfase = this.progresos.size ? rand(5, 20) * 1000 : 0
      sleep(desfase).then(() => this.ronda(n, opts))
        .catch(e => this.log(`Slot ${n}: error en ronda: ${e?.message || e}`))
        .finally(() => this.enCola.delete(n))
      return true
    }
    this.cola = this.cola
      .then(() => this.ronda(n, opts))
      .catch(e => this.log(`Slot ${n}: error en ronda: ${e?.message || e}`))
      .finally(() => this.enCola.delete(n))
    return true
  }

  programarSiguiente (s, desde = Date.now()) {
    if (!s.intervaloMin) { s.proximoEnvio = 0; return }
    const baseMs = s.intervaloMin * 60000
    const j = Math.floor(baseMs * (this.db.antiBan.jitterPct || 0) / 100)
    s.proximoEnvio = desde + baseMs + rand(-j, j)
  }

  esHorarioNocturno () { return this.db.nocturno.activo && enRango(this.db.nocturno.desde, this.db.nocturno.hasta) }

  /** Avisa por privado a los super-admins (usa otro bot conectado primero; si no, este mismo) */
  async avisarDuenos (texto) {
    const jids = [...new Set((config.owners || []).map(n => String(n).replace(/\D/g, '').replace(/^521(\d{10})$/, '52$1')).filter(Boolean))].map(n => `${n}@s.whatsapp.net`)
    const otros = [...(this.gestor?.bots?.values?.() || [])].filter(b => b !== this && b.conectado && b.sock)
    for (const jid of jids) {
      for (const b of [...otros, this]) {
        try { await b.responder(jid, { text: texto }); break } catch {}
      }
    }
  }

  /** ¿Sigue en calentamiento tras conectarse? (manda lento: 15–20 s entre grupos) */
  calentando () { return !!this.calentarHasta && Date.now() < this.calentarHasta }

  tick () {
    // Aviso temprano: conectado pero sin recibir nada 5 min (con muchos grupos) → te avisa una sola vez
    if (this.conectado && !this.detenido && this.grupos.length >= 10 && !this._avisoZombi) {
      const q = Date.now() - Math.max(this.ultimoEvento || 0, this.inicio || 0)
      if (q > 5 * 60_000) {
        this._avisoZombi = true
        this.avisarDuenos(`⚠️ *+${this.numero}* está conectado pero NO recibe mensajes desde hace ${fmtDur(q)}.\nIntento reconectarlo solo. Si en 20 min no vuelve, entra al panel → ese número → *Revincular*.`).catch(() => {})
      }
    }
    // Vigilante: conectado pero sin recibir NADA durante 20 min (con muchos grupos eso no es normal) = conexión zombi → reconecta sola
    if (this.conectado && !this.detenido && this.grupos.length >= 10) {
      const quieto = Date.now() - Math.max(this.ultimoEvento || 0, this.inicio || 0)
      if (quieto > 20 * 60_000 && Date.now() - (this._ultimoReinicioZombi || 0) > 20 * 60_000) {
        this._ultimoReinicioZombi = Date.now()
        this.log('🧟 Conectado pero sin recibir mensajes hace 20 min: reconecto')
        try { this.sock?.end?.(new Error('sin eventos')) } catch {}
      }
    }
    try { this.revisarVence(); this.revisarDiario(); this.revisarExpiraciones() } catch (e) { this.log('Error en revisión diaria: ' + (e?.message || e)) }
    if (!this.conectado && !this.detenido && this._caido && Date.now() - this._caido > 15 * 60_000 && !this._avisoCaidaTg) {
      this._avisoCaidaTg = true
      this.avisarTg(`🔴 Tu bot +${this.numero} lleva ${fmtDur(Date.now() - this._caido)} desconectado.\nSi no vuelve solo, entra a tu panel y toca «Vincular» para pedir un código nuevo.`).catch(() => {})
    }
    if (this.conectado && Date.now() - (this._saludT || 0) > 5 * 60_000) { this._saludT = Date.now(); try { this.revisarSalud() } catch {} }
    if (Date.now() - (this._segT || 0) > 10 * 60_000) { this._segT = Date.now(); this.revisarSeguimiento().catch(e => this.log('Seguimiento: ' + (e?.message || e))) }
    if (this.db.pausaHasta && Date.now() >= this.db.pausaHasta) { this.db.pausaHasta = 0; this.guardar(); this.log('▶️ Terminó la pausa: los slots vuelven a enviar'); for (const [k, sl] of Object.entries(this.db.slots || {})) if (sl?.rondaViva && sl.activo && sl.mensaje && !this.enCola.has(+k)) this.encolar(+k, { reanudar: true }) }
    if (!this.conectado || this.detenido || this.esHorarioNocturno() || (this.db.pausaHasta > Date.now()) || this.vencido() || this.gestor?.mantenimiento || this.enRiesgo()) return
    const { fecha, hhmm } = ahora()
    for (let n = 1; n <= this.limiteSlots; n++) {
      const s = this.db.slots[n]
      if (!s.mensaje || (!s.activo && !s.unaVez)) continue
      let toca = false
      // 🗓️ envío programado UNA sola vez (desde el panel); no cambia su horario normal
      if (s.unaVez && Date.now() >= s.unaVez) { s.unaVez = 0; this.guardar(); this.encolar(n); continue } // sin «programado»: si el slot está detenido igual termina su ronda
      if (!s.activo) continue
      if (s.horas.includes(hhmm) && s.ultimaHora !== `${fecha} ${hhmm}`) { s.ultimaHora = `${fecha} ${hhmm}`; toca = true }
      if (s.intervaloMin > 0 && Date.now() >= s.proximoEnvio) { this.programarSiguiente(s); toca = true }
      if (toca) { this.guardar(); this.encolar(n, { programado: true }) }
    }
  }

  /* ───────────── Conexión ───────────── */
  /** Aprende qué LID corresponde a qué número a partir de los participantes de un grupo */
  aprender (participantes = []) {
    for (const p of participantes) {
      const ids = [...new Set(Object.values(p).filter(v => typeof v === 'string' && /@(lid|s\.whatsapp\.net)$/.test(v)).map(numDeJid))]
      for (const id of ids) this.lidMap.set(id, new Set([...(this.lidMap.get(id) || []), ...ids]))
    }
  }

  async cargarGrupo (jid) {
    const t = this.metaCache.get(jid)
    if (t && Date.now() - t < 600_000) return
    this.metaCache.set(jid, Date.now())
    try { this.aprender((await this.sock.groupMetadata(jid)).participants) } catch {}
  }

  /** Todos los números posibles de quien escribió (incluye el número real si llega como LID) */
  numsDe (m) {
    const k = m.key
    const base = [k.participantPn, k.participantAlt, k.senderPn, k.remoteJidAlt, k.participant, m.participant,
      k.remoteJid?.endsWith('@g.us') ? null : k.remoteJid].filter(Boolean).map(numDeJid)
    const out = new Set(base)
    for (const n of base) for (const x of this.lidMap.get(n) || []) out.add(x)
    return [...out]
  }

  /** ¿Puede esta persona dar órdenes a ESTE bot? */
  esOwner (m) {
    if (m.key.fromMe) return true
    // Pueden manejar ESTE bot: su propio número, los owners que se le asignaron y el super-admin. Nadie más (ni otros bots del servidor).
    return this.numsDe(m).some(n => normNum(n) === normNum(this.numero) || this.gestor.esSuperOwner(n) || this.db.owners.some(o => normNum(o) === normNum(n)))
  }

  esSuperDesde (m) {
    // Escribir desde la cuenta del propio bot solo es «super» si ese número es tuyo (config.owners); en el bot de un cliente no
    if (m.key.fromMe && this.gestor.esSuperOwner(this.numero)) return true
    return this.numsDe(m).some(n => this.gestor.esSuperOwner(n))
  }

  async conectar () {
    if (this.detenido) return
    const wa = await import('./wa.js')
    const { state, saveCreds } = await wa.useMultiFileAuthState(this.sesionDir)
    const { version } = await wa.fetchLatestBaileysVersion().catch(() => ({ version: undefined }))

    const sock = wa.makeWASocket({
      version,
      auth: state,
      logger,
      browser: wa.Browsers?.ubuntu ? wa.Browsers.ubuntu('Chrome') : ['Ubuntu', 'Chrome', '22.04'],
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      // Guarda lo enviado para reenviarlo si el teléfono no lo pudo descifrar ("Esperando mensaje")
      getMessage: async (key) => this.enviados.get(key?.id)?.message
    })
    // Un envío a la vez por número: con varios slots/reportes al mismo tiempo, cifrar dos mensajes
    // para el mismo chat en paralelo cruza las llaves y el otro teléfono ve «Esperando mensaje».
    {
      const original = sock.sendMessage.bind(sock)
      let cola = Promise.resolve()
      sock.sendMessage = (...a) => {
        const t0 = Date.now()
        const p = cola.then(() => {
          // Si un envío anterior se trabó, lo que esperaba en la fila ya no sale tarde (antes salía hasta 1 h después)
          if (Date.now() - t0 > 120_000) throw Object.assign(new Error('caducó en la fila de envío (no se mandó tarde)'), { lento: true, caduco: true })
          return original(...a)
        })
        // la fila nunca se queda atorada: si un envío no termina en 60 s, el siguiente sigue
        cola = Promise.race([p, new Promise(res => setTimeout(res, 60_000))]).then(() => new Promise(res => setTimeout(res, 250)), () => {})
        return p
      }
    }
    this.sock = sock
    // Grupos grandes: no se descifran sus mensajes (ahorra carga y evita errores), pero se confirma la entrega y se dejan pasar recibos/avisos para que los anuncios sigan llegando bien
    try {
      const originales = sock.ws.listeners('CB:message')
      sock.ws.removeAllListeners('CB:message')
      sock.ws.on('CB:message', node => {
        try {
          const de = node?.attrs?.from
          if (de && de.endsWith('@g.us')) { const h = +ahora().hhmm.slice(0, 2); const ac = this.db.stats.actividad; ac[h] = (ac[h] || 0) + 1 }
          // Los mensajes del propio bot o de un dueño SIEMPRE pasan (para que .off grupo, .ia, etc. funcionen en grupos grandes)
          const a = node?.attrs || {}
          const quien = [a.participant, a.participant_pn, a.participant_lid].filter(Boolean)
          const yo = [this.numero, numDeJid(sock.user?.lid || '')].filter(Boolean)
          const esMio = quien.some(j => yo.includes(numDeJid(j)))
          const deDueno = esMio || (quien.length && this.esOwner({ key: { remoteJid: de, participant: a.participant, participantPn: a.participant_pn, participantAlt: a.participant_lid, fromMe: false } }))
          if (this.sock === sock && de && !deDueno && this.ignorarGrupo(de)) {
            this.omitidos++; this.ultimoEvento = Date.now()
            const at = { id: node.attrs.id, to: de, class: 'message' }
            if (node.attrs.participant) at.participant = node.attrs.participant
            sock.sendNode({ tag: 'ack', attrs: at }).catch(() => {})
            return
          }
        } catch {}
        for (const f of originales) f(node)
      })
    } catch (e) { this.log('No pude activar el filtro de grupos grandes: ' + e.message) }
    this.estadoTxt = state.creds.registered ? 'conectando' : 'esperando vinculación'
    sock.ev.on('creds.update', async () => { try { fs.mkdirSync(this.sesionDir, { recursive: true }) } catch {} ; return saveCreds() })
    const jidDe = v => (typeof v === 'string' && v && !v.includes('@') && /^\d{6,}$/.test(v)) ? v + '@s.whatsapp.net' : v
    const aprenderEvento = lista => { try { this.aprender((Array.isArray(lista) ? lista : [lista]).map(c => Object.fromEntries(Object.entries(c || {}).map(([k, v]) => [k, jidDe(v)])))) } catch {} }
    sock.ev.on('messages.update', () => { this.ultimoEvento = Date.now() })
    sock.ev.on('contacts.upsert', aprenderEvento)
    sock.ev.on('contacts.update', aprenderEvento)
    sock.ev.on('lid-mapping.update', aprenderEvento)
    let codigoPedido = false

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (this.sock !== sock) return // socket viejo
      // Cuando WhatsApp pide vincular, pedimos el código de 8 letras para este número
      if (qr && !state.creds.registered && !codigoPedido) {
        codigoPedido = true
        if (++this.codigosPedidos > 4) {
          this.estadoTxt = 'sin vincular'
          this.log('⏸️ Demasiados códigos sin usar. Usa .addbot de nuevo para otro código.')
          this.detenido = true
          sock.end?.(undefined)
          return
        }
        try {
          const raw = await sock.requestPairingCode(this.numero)
          const codigo = raw?.match(/.{1,4}/g)?.join('-') || raw
          console.log(`\n🔑 [${this.numero}] CÓDIGO DE VINCULACIÓN: ${codigo}\n   WhatsApp → Dispositivos vinculados → Vincular con número de teléfono\n`)
          await this.onCodigo?.(codigo)
        } catch (e) {
          this.log('❌ No se pudo pedir el código: ' + e.message)
          await this.onCodigo?.(null, e.message)
        }
      }

      if (connection === 'open') {
        // Recién vinculado (pidió código): WhatsApp cierra la sesión si el número manda de golpe a cientos de grupos.
        // Se calienta: 2 h (recién vinculado) o 10 min (reconexión normal) mandando lento, 15–20 s entre grupos.
        const recienVinculado = this.codigosPedidos > 0 || !!this.onCodigo
        if (recienVinculado) { this.db.vinculadoEn = Date.now(); this.guardar() }
        this.calentarHasta = Date.now() + (recienVinculado ? 2 * 3600_000 : 10 * 60_000)
        this.conectado = true
        this.conectadoDesde = Date.now()
        this.reintentos = 0
        this.codigosPedidos = 0
        this.estadoTxt = 'conectado'
        this.inicio = Date.now()
        if (this._avisoCaidaTg) this.avisarTg(`🟢 Tu bot +${this.numero} ya está conectado otra vez.`, false).catch(() => {})
        this._caido = 0; this._avisoCaidaTg = false
        if (this.db.baneo) { delete this.db.baneo; this.guardar() }
        this.log('🟢 Conectado')
        if (this.db.pendienteVence) { // el tiempo del servicio empieza a correr cuando el número se vincula
          const t = this.db.pendienteVence; delete this.db.pendienteVence
          if (this.aplicarVence(t)) this.log(`📅 Servicio iniciado: ${this.txtVence()}`)
        }
        if (this.onCodigo) { const cb = this.onCodigo; this.onCodigo = null; try { await cb('LISTO') } catch {} }
        await this.actualizarGrupos().catch(e => this.log('No pude leer grupos: ' + e.message))
        if (!this.reloj) this.reloj = setInterval(() => this.tick(), 20_000)
        this.tienda.arrancar()
        // Rondas que se quedaron a medias por un reinicio o desconexión (de menos de 6 h): se continúan
        setTimeout(() => {
          for (const [k, sl] of Object.entries(this.db.slots || {})) {
            const n = +k
            if (sl?.rondaViva && sl.activo && sl.mensaje && Date.now() - sl.rondaViva.ts < 6 * 3600_000 && !this.enCola.has(n)) this.encolar(n, { reanudar: true })
            else if (sl?.rondaViva && Date.now() - sl.rondaViva.ts >= 6 * 3600_000) delete sl.rondaViva
          }
        }, 30_000)
      }

      if (connection === 'close') {
        this.conectado = false
        if (this.detenido) return
        const code = lastDisconnect?.error?.output?.statusCode
        const dg = diagnosticoCierre(lastDisconnect?.error)
        this._caido ||= Date.now(); if (code !== 515) (this._cierres ||= []).push(Date.now())
        // 🚨 Baneo / restricción / sesión cerrada → aviso por Telegram (y si tiene número de respaldo, se lo ofrece)
        if (code === wa.DisconnectReason.loggedOut || code === 403 || code === 402) {
          this.db.baneo = { t: Date.now(), code, titulo: dg.titulo }; this.guardar()
          const resp = this.db.respaldo ? `\n\n🔁 Tienes guardado tu número de respaldo +${this.db.respaldo}. Entra a tu panel y toca «Pasar todo a mi respaldo»: se pasan tus anuncios, slots e IA y te sale el código para vincularlo.` : '\n\n💡 En tu panel puedes guardar un número de respaldo para pasar todo con un toque la próxima vez.'
          this.avisarTg(`${dg.icono} Tu bot +${this.numero}: ${dg.titulo}\n${dg.txt}${resp}`).catch(() => {})
          this._avisoCaidaTg = true
        }
        if (dg.grave) {
          console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n${dg.icono} [${this.numero}] ${dg.titulo} (código ${code ?? '?'})\n   ${dg.txt}\n   Detalle de WhatsApp: ${dg.detalle || '—'}\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`)
          this.ultimoCierre = { fecha: Date.now(), code, titulo: dg.titulo, txt: dg.txt, detalle: dg.detalle }
        } else if (code !== 515) this.log(`${dg.icono} ${dg.titulo} (${code ?? '?'})${dg.detalle ? ' · ' + dg.detalle : ''}`)
        if (code === wa.DisconnectReason.loggedOut) {
          this.estadoTxt = dg.titulo.toLowerCase()
          this.log(`${dg.icono} ${dg.titulo}. Sus slots se conservan; usa .addbot para vincular de nuevo.`)
          this.avisarTodos(`${dg.icono} *+${this.numero}* — *${dg.titulo}*\n${dg.txt}`).catch(() => {})
          fs.rmSync(this.sesionDir, { recursive: true, force: true })
          this.detenido = true
          return
        }
        if ((code === 403 || code === 402) && Date.now() - (this._aviso403 || 0) > 6 * 3600_000) {
          this._aviso403 = Date.now()
          this.avisarTodos(`${dg.icono} *+${this.numero}* — *${dg.titulo}* (código ${code})\n${dg.txt}\nNo insistas con envíos masivos.`).catch(() => {})
        }
        const espera = Math.min(60, 2 ** Math.min(this.reintentos++, 6))
        this.estadoTxt = `reconectando en ${espera}s`
        this.log(`🟠 Reintento en ${espera}s…`)
        const gen = this.gen
        setTimeout(() => { if (gen === this.gen && !this.detenido) this.conectar().catch(e => this.log('Error al reconectar: ' + e.message)) }, espera * 1000)
      }
    })

    const refrescar = () => this.actualizarGrupos().catch(() => {})
    sock.ev.on('groups.upsert', refrescar)
    sock.ev.on('groups.update', refrescar)
    sock.ev.on('group-participants.update', refrescar)

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      this.ultimoEvento = Date.now()
      if (this._avisoZombi) { this._avisoZombi = false; this.avisarDuenos(`✅ *+${this.numero}* volvió a recibir mensajes.`).catch(() => {}) }
      if (!this._vioMensajes) { this._vioMensajes = true; console.log(`[${this.numero}] 📡 Recibiendo mensajes (${type}, ${messages.length})`) }
      if (type !== 'notify' && type !== 'append') return
      for (const m of messages) {
        try {
          const rj = m.key?.remoteJid || ''
          if (rj === 'status@broadcast' || rj.endsWith('@newsletter') || rj.endsWith('@broadcast')) continue
          // Guarda los mensajes con archivo para poder bajarlos completos al responderles (.setslot, .flyer…)
          { const cm = m.message && (m.message.ephemeralMessage?.message || m.message.viewOnceMessage?.message || m.message)
            if (cm && (cm.imageMessage || cm.videoMessage || cm.audioMessage || cm.documentMessage || cm.stickerMessage || cm.documentWithCaptionMessage) && m.key?.id) {
              this.medias.set(m.key.id, m); if (this.medias.size > 300) this.medias.delete(this.medias.keys().next().value)
            } }
          // Mensaje borrado («Eliminar para todos»): se anota para NUNCA contestarle
          const pm = m.message?.protocolMessage
          if (pm && (pm.type === 0 || pm.type === 'REVOKE') && pm.key?.id) {
            this.revocados = this.revocados || new Set(this.db.revocados || []); this.revocados.add(pm.key.id)
            if (this.revocados.size > 1000) this.revocados.delete(this.revocados.values().next().value)
            this.db.revocados = [...this.revocados].slice(-500); this.guardar()
            continue
          }
          if (!m.message) {
            // Mensaje que llegó pero no se pudo abrir (clave de cifrado desincronizada): se avisa sin llenar la consola
            this.sinDescifrar = (this.sinDescifrar || 0) + 1
            if (Date.now() - (this.avisoDescifrar || 0) > 30_000) {
              console.log(`[${this.numero}] ⚠️ ${this.sinDescifrar} mensaje(s) sin poder descifrar (último de ${m.key?.participant || rj}${m.key?.participant ? ' en ' + rj : ' · chat privado'}); WhatsApp pedirá reenviarlos`)
              this.avisoDescifrar = Date.now(); this.sinDescifrar = 0
            }
            continue
          }
          if (!rj.endsWith('@g.us') && !m.key.fromMe && type === 'notify') {
            const tp = Object.keys(m.message).find(k => k !== 'messageContextInfo' && k !== 'senderKeyDistributionMessage') || '?'
            const tx0 = (m.message.conversation || m.message.extendedTextMessage?.text || '').slice(0, 25)
            console.log(`[${this.numero}] 📨 privado de ${rj.split('@')[0]} · ${tp}${tx0 ? ' · ' + JSON.stringify(tx0) : ''}`)
          }
          const { ejecutar, textoDe } = await import('./comandos.js')
          const tx = (textoDe(m.message) || '').trim()
          const esCmd = tx.startsWith(this.db.prefijo)
          if (esCmd && !this.esOwner(m)) {
            if (m.key.remoteJid?.endsWith('@g.us')) await this.cargarGrupo(m.key.remoteJid)
            else { try { const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(m.key.remoteJid); if (pn) this.aprender([{ a: m.key.remoteJid, b: pn }]) } catch {} }
          }
          if (esCmd) console.log(`[${this.numero}] 📩 ${tx.slice(0, 40)} · chat=${m.key.remoteJid} · fromMe=${!!m.key.fromMe} · quien=${this.numsDe(m).join('/')} · dueño=${this.esOwner(m)} · propio=${this.idsPropios.has(m.key.id)} · hace=${(() => { const t = Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp ?? 0); return t ? Math.round(Date.now() / 1000 - t) + 's' : 'sin hora' })()}`)
          if (this.idsPropios.has(m.key.id)) continue
          // Cada mensaje se procesa UNA sola vez (si WhatsApp lo reenvía al reconectar, no se responde de nuevo).
          // Se recuerda por TIEMPO (15 min), no solo por cantidad: en un número con mucho privado el tope por
          // cantidad botaba el id en segundos y la IA podía recontestar al reenviarse el mensaje.
          { const dk = m.key.id; const now = Date.now(); this.vistosIds = this.vistosIds || new Map()
            if (this.vistosIds.has(dk)) continue
            this.vistosIds.set(dk, now)
            for (const [vk, vt] of this.vistosIds) { if (now - vt < 15 * 60_000) break; this.vistosIds.delete(vk) }
            while (this.vistosIds.size > 20000) this.vistosIds.delete(this.vistosIds.keys().next().value) }
          const ts = Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp ?? 0)
          if (ts && Date.now() - ts * 1000 > (esCmd ? 60_000 : 120_000)) { if (esCmd) console.log(`[${this.numero}] ⏭️ mensaje viejo (${Math.round((Date.now() - ts * 1000) / 60000)} min), ignorado`); continue }
          // Sin hora y recién reconectado = mensaje atrasado que WhatsApp entrega al volver: no se contesta
          if (!ts && esCmd && Date.now() - (this.conectadoDesde || 0) < 120_000) { console.log(`[${this.numero}] ⏭️ comando sin hora al reconectar, ignorado`); continue }
          if (esCmd && !this.revocados && this.db.revocados) this.revocados = new Set(this.db.revocados)
          if (esCmd && this.revocados?.has(m.key.id)) { console.log(`[${this.numero}] ⏭️ comando ya borrado, ignorado`); continue }
          // Un comando se contesta UNA vez en la vida, aunque el bot se reinicie y WhatsApp lo vuelva a entregar
          // (pasa cuando el teléfono reenvía mensajes que el bot no pudo descifrar: llegan con hora nueva)
          if (esCmd) {
            // Candado por CONTENIDO: WhatsApp a veces reenvía el mismo comando (los "sin poder descifrar")
            // con un id DISTINTO cada vez, así que el candado por id no lo cacha y el bot contestaba varias
            // veces. Aquí no se vuelve a contestar el MISMO comando (mismo chat y mismo remitente) en 5 min.
            const ck = `${m.key.remoteJid}|${m.key.participant || m.key.participantPn || (m.key.fromMe ? 'yo' : '')}|${tx.toLowerCase()}`
            const now2 = Date.now(); this.cmdRecientes = this.cmdRecientes || new Map()
            const prev = this.cmdRecientes.get(ck)
            if (prev && now2 - prev < 300_000) { console.log(`[${this.numero}] ⏭️ «${tx.slice(0, 25)}» repetido (reenvío de WhatsApp), ignorado`); continue }
            this.cmdRecientes.set(ck, now2)
            if (this.cmdRecientes.size > 600) for (const [k, t] of this.cmdRecientes) { if (now2 - t > 300_000) this.cmdRecientes.delete(k); if (this.cmdRecientes.size <= 600) break }
            const hechos = this.db.cmdsHechos = this.db.cmdsHechos || []
            if (hechos.includes(m.key.id)) { console.log(`[${this.numero}] ⏭️ «${tx.slice(0, 25)}» ya se había contestado, ignorado`); continue }
            hechos.push(m.key.id); if (hechos.length > 800) hechos.splice(0, hechos.length - 800)
            this.guardar()
          }
          // .code → código de vinculación para un sub-bot (lo pide el sub-bot o su mini-owner)
          if (esCmd && /^(code|codigo|código)$/i.test(tx.slice(this.db.prefijo.length).trim().split(/\s+/)[0] || '')) {
            if (type === 'notify') await this.atenderCode(m, tx).catch(e => this.log('.code: ' + (e?.message || e)))
            continue
          }
          // Tú le escribes a un cliente desde el teléfono del bot → entra a la memoria de la IA (para que siga la plática)
          // y, si lo configuraste con .autoia pausa, la IA se calla ese tiempo en ese chat
          if (m.key.fromMe && type === 'notify' && !esCmd && Date.now() - (this.ultIA?.get(m.key.remoteJid) || 0) > 20_000 && /@(s\.whatsapp\.net|lid)$/.test(m.key.remoteJid || '') && (this.db.autoIA?.activo || this.aprendeIA()) && !numDeJid(m.key.remoteJid).includes(normNum(this.numero))) {
            this.anotarManualIA(m.key.remoteJid, (tx || m.message?.imageMessage?.caption || m.message?.videoMessage?.caption || '').trim())
            const min = this.db.autoIA.activo ? (+this.db.autoIA.pausaMin || 0) : 0
            if (min > 0) { this.pausaIA = this.pausaIA || new Map(); this.pausaIA.set(m.key.remoteJid, Date.now() + min * 60_000) }
          }
          if (!this.esOwner(m)) {
            if (type === 'notify') await this.autoResponder(m, sock).catch(e => this.log('Autorespuesta: ' + (e?.message || e)))
            continue
          }
          // Varios bots del servidor en el mismo grupo: contesta UNO solo.
          // Si quien escribe es otro bot de este servidor (tu número escribiendo desde su teléfono), solo contesta ese bot.
          if (esCmd && rj.endsWith('@g.us') && !m.key.fromMe) {
            const nums = this.numsDe(m).map(normNum)
            const otroBot = [...(this.gestor?.bots?.values?.() || [])].find(b => b !== this && nums.includes(normNum(b.numero)))
            if (otroBot) { console.log(`[${this.numero}] ⏭️ comando de otro bot (+${otroBot.numero}): contesta ese`); continue }
          }
          if (esCmd) {
            // El bot desde cuyo teléfono escribiste tiene prioridad: los demás esperan un momento antes de reclamar el comando
            if (!m.key.fromMe && rj.endsWith('@g.us') && (this.gestor?.bots?.size || 0) > 1) await sleep(2500)
            const g0 = this.gestor; g0.cmdsVistos = g0.cmdsVistos || new Map()
            const k0 = m.key.id
            if (g0.cmdsVistos.has(k0) && g0.cmdsVistos.get(k0) !== this.numero) { console.log(`[${this.numero}] ⏭️ ya lo contestó +${g0.cmdsVistos.get(k0)}`); continue }
            g0.cmdsVistos.set(k0, this.numero); if (g0.cmdsVistos.size > 3000) g0.cmdsVistos.delete(g0.cmdsVistos.keys().next().value)
          }
          // Freno anti-repetición: el mismo comando en el mismo chat no se contesta 2 veces en 40 s
          // (pasa cuando WhatsApp reentrega el mensaje con otro id tras no poder descifrarlo)
          if (esCmd) {
            this.ultCmd = this.ultCmd || new Map()
            const kc = `${numDeJid(rj)}|${tx.trim().toLowerCase()}`; const t0c = this.ultCmd.get(kc) || 0
            if (Date.now() - t0c < 40_000) { console.log(`[${this.numero}] ⏭️ comando repetido en ${Math.round((Date.now() - t0c) / 1000)} s, ignorado (id ${m.key.id})`); continue }
            this.ultCmd.set(kc, Date.now()); if (this.ultCmd.size > 500) this.ultCmd.delete(this.ultCmd.keys().next().value)
          }
          const react = async e => { try { if (esCmd && this.db.reacciones !== false) await sock.sendMessage(m.key.remoteJid, { react: { text: e, key: m.key } }) } catch {} }
          await react('⏳')
          let okCmd = false
          try {
            okCmd = await ejecutar(m, this, {
              descargar: async msg => {
                const baja = x => wa.downloadMediaMessage(x, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
                try { return await baja(msg) } catch (e) {
                  if (!/media URL|directPath|404|410|decrypt/i.test(e?.message || '')) throw e
                  // La copia de la cita viene sin enlace: se usa el mensaje original (si lo vimos) o se le pide al teléfono que lo vuelva a subir
                  const orig = this.medias.get(msg.key?.id)
                  if (orig) { try { return await baja(orig) } catch { } }
                  for (const fromMe of [true, false]) {
                    try { const up = await sock.updateMediaMessage({ ...msg, key: { ...msg.key, fromMe } }); if (up) return await baja(up) } catch { }
                  }
                  throw new Error('No pude bajar ese archivo (WhatsApp ya no lo tiene o es muy viejo). Mándalo otra vez y responde al nuevo con el comando.')
                }
              }
            })
          } catch (e) { await react('❌'); throw e }
          // comando que no es de este bot (p. ej. de otro bot del grupo): se quita el ⏳ y no se marca nada
          await react(okCmd === false ? '' : (emojiCmd() || '✅'))
          if (esCmd && okCmd !== false && !this.db.tutorialVisto) {
            this.db.tutorialVisto = true; this.guardar()
            const { GUIAS } = await import('./extras.js')
            await this.responder(m.key.remoteJid, { text: `🎉 *¡Bienvenido a tu bot!*\nAquí va una guía rápida para empezar.\n\n${GUIAS.inicio(this.db.prefijo)}` }).catch(() => {})
          }
        } catch (e) {
          this.log('Error en comando: ' + (e?.message || e))
        }
      }
    })
  }

  /** Apaga este bot. cerrarSesion = desvincular el dispositivo en WhatsApp */
  /** Arregla «Esperando mensaje»: borra las sesiones de cifrado (no la vinculación) y reconecta.
   *  WhatsApp vuelve a negociar las llaves con cada contacto y grupo en el siguiente mensaje. */
  async repararCifrado () {
    await this.detener()
    let n = 0
    try {
      for (const f of fs.readdirSync(this.sesionDir)) {
        if (/^(session-|sender-key-|sender-key-memory-)/.test(f)) { fs.rmSync(path.join(this.sesionDir, f), { force: true }); n++ }
      }
    } catch {}
    this.log(`🔧 Cifrado reparado: ${n} sesiones borradas. Reconectando…`)
    this.detenido = false
    setTimeout(() => this.conectar().catch(e => this.log('Error al reconectar: ' + (e?.message || e))), 2000)
    return n
  }

  async detener ({ cerrarSesion = false } = {}) {
    this.detenido = true
    this.gen++
    clearInterval(this.reloj); this.reloj = null
    try { this.tienda?.parar?.() } catch {} // antes el vigilante de la tienda seguía corriendo con el bot detenido (errores en bucle)
    this.guardarYa()
    try { if (cerrarSesion && this.conectado) await this.sock?.logout() } catch {}
    try { this.sock?.end?.(undefined) } catch {}
    this.conectado = false
    this.estadoTxt = 'detenido'
  }
}
