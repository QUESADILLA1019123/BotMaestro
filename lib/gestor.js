import { normNum } from './utils.js'
import fs from 'fs'
import path from 'path'
import readline from 'readline'
import config from '../config.js'
import { Bot, BOTS_DIR, tiempoValido } from './bot.js'
import { fmtDur, ahora } from './utils.js'
import { VERSION } from './version.js'
import { emojiCmd, limpiarEmoji, ponerEmojiCmd } from './emoji.js'
const MANT_FILE = path.resolve('mantenimiento.json')

/** Administra todos los números (bots) del hosting */
export const gestor = {
  bots: new Map(),
  version: VERSION,
  mantenimiento: (() => { try { return JSON.parse(fs.readFileSync(MANT_FILE, 'utf8')).activo === true } catch { return false } })(),

  ponerMantenimiento (on) {
    this.mantenimiento = !!on
    try { fs.writeFileSync(MANT_FILE, JSON.stringify({ activo: this.mantenimiento })) } catch {}
    console.log(`🛠️ Mantenimiento ${this.mantenimiento ? 'ACTIVADO' : 'desactivado'}`)
  },

  /** Todo lo que se pierde si reinstalan el hosting (sin sesiones de WhatsApp): configuración de cada bot, panel.json, tunel.txt */
  armarRespaldo () {
    const leer = f => { try { return fs.readFileSync(path.resolve(f), 'utf8') } catch { return null } }
    const bots = {}
    for (const n of [...this.bots.keys()]) { try { this.bots.get(n).guardarYa() } catch {}; const f = path.join(BOTS_DIR, n, 'db.json'); try { bots[n] = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {} }
    return { version: VERSION, fecha: new Date().toISOString(), panel: leer('panel.json'), tunel: leer('tunel.txt'), pago: leer('pago.txt'), bots }
  },

  async respaldoServidor (ahoraMismo = false) {
    const uno = [...this.bots.values()].find(b => b.conectado && b.sock)
    if (!uno) throw new Error('No hay ningún bot conectado para enviar el archivo.')
    const data = Buffer.from(JSON.stringify(this.armarRespaldo()))
    const nombre = `respaldo-servidor-${ahora().fecha}.json`
    const jids = [...new Set((config.owners || []).map(n => normNum(String(n).replace(/\D/g, ''))).filter(Boolean))].map(n => `${n}@s.whatsapp.net`)
    let ok = 0
    for (const jid of jids) {
      for (const b of [uno, ...[...this.bots.values()].filter(x => x !== uno && x.conectado && x.sock)]) {
        try { await b.enviar(jid, { document: data, mimetype: 'application/json', fileName: nombre, caption: `💾 Respaldo del servidor (${this.bots.size} bots). Guárdalo: si reinstalan el hosting, restaura con la consola:  restaurar ${nombre}` }); ok++; break } catch {}
      }
    }
    if (!ok) throw new Error('No pude enviarlo a ningún super-admin.')
    return nombre
  },

  restaurarRespaldo (archivo, soloPanel = false) {
    let d
    try { d = JSON.parse(fs.readFileSync(path.resolve(archivo), 'utf8')) } catch (e) {
      throw new Error(`No pude leer «${archivo}»: ${/ENOENT/.test(e.message) ? 'no está en la raíz del servidor' : 'no es un respaldo válido (.json)'}.`)
    }
    let n = 0
    if (d.panel) { fs.writeFileSync(path.resolve('panel.json'), d.panel); n++ }
    if (d.tunel) { fs.writeFileSync(path.resolve('tunel.txt'), d.tunel); n++ }
    if (d.pago) { fs.writeFileSync(path.resolve('pago.txt'), d.pago); n++ }
    for (const [num, db] of Object.entries(soloPanel ? {} : d.bots || {})) {
      if (!/^\d{10,15}$/.test(num)) continue
      const dir = path.join(BOTS_DIR, num); fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(db, null, 2)); n++
    }
    return n
  },

  /** Super-admin = SOLO los números de config.owners (tú). Los demás bots del servidor ya NO lo son. */
  esSuperOwner (num) {
    const n = normNum(num)
    return config.owners.some(o => normNum(o) === n)
  },
  /** ¿Este número es uno de los bots de este servidor? (solo para que un bot no le autorresponda a otro bot) */
  esNumeroBot (num) {
    const n = normNum(num)
    return [...this.bots.keys()].some(b => normNum(b) === n)
  },

  /** Agrega (o re-vincula) un número. onCodigo(codigo|'LISTO'|null, error) avisa del código de vinculación */
  async agregar (numero, onCodigo, tiempo) {
    numero = String(numero).replace(/\D/g, '')
    if (numero.length < 10 || numero.length > 15) throw new Error('Número inválido. Usa código de país, ej. 5215512345678')
    let bot = this.bots.get(numero)
    if (bot && bot.conectado) throw new Error('Ese número ya está conectado.')
    if (!bot) {
      if (this.bots.size >= config.maxBots) throw new Error(`Límite de ${config.maxBots} bots alcanzado (cámbialo en config.js).`)
      bot = new Bot(numero, this)
      this.bots.set(numero, bot)
    } else {
      // re-vincular un bot detenido/desvinculado
      await bot.detener()
      bot.detenido = false
      bot.codigosPedidos = 0
      bot.reintentos = 0
    }
    if (tiempo) { bot.db.pendienteVence = String(tiempo).toLowerCase(); bot.guardarYa() }
    bot.onCodigo = onCodigo || null
    await bot.conectar()
    return bot
  },

  /** Borra SOLO las claves de cifrado/sesión (conserva slots, anuncios y ajustes). Luego hay que pedir código nuevo. */
  async resetSesion (numero) {
    const bot = this.bots.get(numero)
    if (!bot) throw new Error('No existe ese bot.')
    await bot.detener({ cerrarSesion: true })
    fs.rmSync(bot.sesionDir, { recursive: true, force: true })
    bot.detenido = true
    bot.estadoTxt = 'sin vincular'
  },

  /** Números que ya tienen carpeta (registrados) pero sin sesión: se listan para poder vincularlos desde el panel web */
  cargarRegistrados () {
    let dirs = []
    try { dirs = fs.readdirSync(BOTS_DIR).filter(d => /^\d{10,15}$/.test(d) && fs.existsSync(path.join(BOTS_DIR, d, 'db.json'))) } catch {}
    for (const n of dirs) {
      if (this.bots.has(n)) continue
      const bot = new Bot(n, this)
      bot.detenido = true
      bot.estadoTxt = 'sin vincular'
      this.bots.set(n, bot)
    }
  },

  /** Cambiar de número: pasa TODO (anuncios, slots, fotos, IA, vencimiento, precio) al número nuevo
   *  y el número viejo se quita como un .delbot (se cierra su sesión y se borra). Luego hay que vincular el nuevo. */
  async cambiarNumero (viejo, nuevo) {
    const bot = this.bots.get(viejo)
    if (!bot) throw new Error('No existe ese bot.')
    nuevo = String(nuevo || '').replace(/\D/g, '')
    if (/^\d{10}$/.test(nuevo)) nuevo = '521' + nuevo
    else if (/^52\d{10}$/.test(nuevo)) nuevo = '521' + nuevo.slice(2)
    if (nuevo.length < 11 || nuevo.length > 15) throw new Error('Número nuevo no válido. Escríbelo a 10 dígitos (México) o con código de país.')
    if (nuevo === viejo) throw new Error('Es el mismo número.')
    if (this.bots.has(nuevo)) throw new Error('Ese número ya está registrado en este servidor.')
    try { bot.guardarYa() } catch {}
    const dirNuevo = path.join(BOTS_DIR, nuevo)
    fs.rmSync(dirNuevo, { recursive: true, force: true })
    fs.mkdirSync(dirNuevo, { recursive: true })
    try { fs.cpSync(bot.mediaDir, path.join(dirNuevo, 'media'), { recursive: true }) } catch {}
    // rutas de las fotos/videos de los anuncios: de la carpeta vieja a la nueva
    const viejoDir = bot.dir + path.sep, nuevoDir = dirNuevo + path.sep
    const db = JSON.parse(JSON.stringify(bot.db), (k, v) => typeof v === 'string' && v.startsWith(viejoDir) ? nuevoDir + v.slice(viejoDir.length) : v)
    delete db.cacheGrupos; db.vinculadoEn = 0; db.numeroAnterior = viejo; db.cambioNumero = Date.now()
    delete db.baneo; if (db.respaldo === nuevo) db.respaldo = ''
    fs.writeFileSync(path.join(dirNuevo, 'db.json'), JSON.stringify(db))
    await this.eliminar(viejo)
    console.log(`📱 Cambio de número: +${viejo} → +${nuevo} (configuración pasada al nuevo)`)
    return nuevo
  },

  async eliminar (numero) {
    const bot = this.bots.get(numero)
    if (!bot) throw new Error('No existe ese bot.')
    bot.eliminado = true
    await bot.detener({ cerrarSesion: true })
    this.bots.delete(numero)
    fs.rmSync(bot.dir, { recursive: true, force: true })
  },

  resumen () {
    if (!this.bots.size) return 'No hay bots.'
    return [...this.bots.values()].map((b, i) => {
      const activos = Object.values(b.db.slots).filter(s => s.activo && s.mensaje).length
      const icono = b.conectado ? '🟢' : (b.detenido ? '🔴' : '🟡')
      return `*${i + 1}.* ${icono} +${b.numero} · _${b.db.botName}_\n    ${b.estadoTxt}${b.conectado ? ` · ⏱️ ${fmtDur(Date.now() - b.inicio)}` : ''} · 📦 ${activos} slots · 👥 ${b.grupos.length} · 📨 ${b.db.stats.total}`
    }).join('\n')
  },

  /** Pasa la estructura de la v2 (un solo número) a bots/<numero>/ */
  migrarV2 () {
    const credsV2 = path.resolve('sesion', 'creds.json')
    if (!fs.existsSync(credsV2)) return
    try {
      const numero = String(JSON.parse(fs.readFileSync(credsV2, 'utf8'))?.me?.id || '').split('@')[0].split(':')[0]
      if (!numero) return
      const dir = path.join(BOTS_DIR, numero)
      if (fs.existsSync(dir)) return
      fs.mkdirSync(dir, { recursive: true })
      fs.renameSync(path.resolve('sesion'), path.join(dir, 'sesion'))
      if (fs.existsSync(path.resolve('data', 'db.json'))) {
        const db = fs.readFileSync(path.resolve('data', 'db.json'), 'utf8')
          .replaceAll(path.resolve('data', 'media').replaceAll('\\', '\\\\'), path.join(dir, 'media').replaceAll('\\', '\\\\'))
        fs.writeFileSync(path.join(dir, 'db.json'), db)
        if (fs.existsSync(path.resolve('data', 'media'))) fs.renameSync(path.resolve('data', 'media'), path.join(dir, 'media'))
        fs.renameSync(path.resolve('data'), path.resolve('data_v2_respaldo'))
      }
      console.log(`📦 Migré tu bot anterior (+${numero}) al modo multi-sesión.`)
    } catch (e) { console.log('⚠️ No pude migrar la versión anterior:', e.message) }
  },

  /** Arranca todos los bots guardados + los de config.js */
  async iniciar () {
    fs.mkdirSync(BOTS_DIR, { recursive: true })
    this.migrarV2()
    import('./web.js').then(m => m.iniciarWeb(this)).catch(e => console.log('⚠️ Panel web:', e.message))
    const guardados = fs.readdirSync(BOTS_DIR).filter(d => /^\d{10,15}$/.test(d) && fs.existsSync(path.join(BOTS_DIR, d, 'sesion', 'creds.json')))
    const numeros = [...new Set([...guardados, ...config.numeros])]
    if (!numeros.length) {
      console.log('⚠️ No hay bots. Escribe en esta consola:  addbot 5215512345678')
    }
    for (const n of numeros) {
      await this.agregar(n).catch(e => console.log(`❌ [${n}] ${e.message}`))
      await new Promise(r => setTimeout(r, 1500)) // escalonado para no conectar todos de golpe
    }
    this.cargarRegistrados()
    this.iniciarReporte()
    this.iniciarRespaldoDiario()
    this.consola()
  },

  /** Reporte matutino a los super-admins: bots caídos y vencimientos cercanos de ESTE servidor */
  textoReporte () {
    const todos = [...this.bots.values()]
    const caidos = todos.filter(b => !b.conectado)
    const porVencer = todos.filter(b => b.db.vence > 0 && !b.vencido() && b.diasRestantes() <= 3)
    const vencidos = todos.filter(b => b.vencido())
    const l = [`☀️ *Reporte de la mañana*\n🟢 ${todos.length - caidos.length}/${todos.length} bots conectados`]
    if (caidos.length) l.push(`\n🔴 *Caídos (${caidos.length}):*\n` + caidos.map(b => `• +${b.numero} — ${b.estadoTxt}`).join('\n'))
    if (porVencer.length) l.push(`\n⏳ *Vencen en 3 días o menos:*\n` + porVencer.map(b => `• +${b.numero} — ${b.diasRestantes()} d${b.db.precio ? ' · $' + b.db.precio : ''}`).join('\n'))
    if (vencidos.length) l.push(`\n⛔ *Vencidos:*\n` + vencidos.map(b => `• +${b.numero}${b.db.precio ? ' · $' + b.db.precio : ''}`).join('\n'))
    if (!caidos.length && !porVencer.length && !vencidos.length) l.push('\nTodo en orden ✅')
    return l.join('\n')
  },

  iniciarRespaldoDiario () {
    const f = path.resolve('respaldo-externo.txt')
    setInterval(() => {
      try {
        const { fecha, hhmm } = ahora()
        if (hhmm < '03:10' || hhmm > '06:00') return
        let ult = ''; try { ult = fs.readFileSync(f, 'utf8').trim() } catch {}
        if (ult === fecha) return
        fs.writeFileSync(f, fecha)
        // Respaldo LOCAL a disco (NO depende de que haya un bot conectado): si todos están caídos, igual queda la copia del día.
        // Se restaura con:  restaurar respaldo-local.json
        try { fs.writeFileSync(path.resolve('respaldo-local.json'), JSON.stringify(this.armarRespaldo())) } catch (e) { console.log('⚠️ Respaldo local:', e.message) }
        this.respaldoServidor().catch(e => console.log('⚠️ Respaldo por WhatsApp:', e.message))
      } catch {}
    }, 60_000).unref?.()
  },

  iniciarReporte () {
    const f = path.resolve('reporte.txt')
    setInterval(() => {
      try {
        const { fecha, hhmm } = ahora()
        if (hhmm < '09:00' || hhmm > '12:00') return
        let ult = ''; try { ult = fs.readFileSync(f, 'utf8').trim() } catch {}
        if (ult === fecha) return
        const uno = [...this.bots.values()].find(b => b.conectado && b.sock)
        if (!uno) return
        fs.writeFileSync(f, fecha)
        uno.avisarDuenos(this.textoReporte()).catch(() => {})
      } catch {}
    }, 60_000).unref?.()
  },

  /** Comandos escritos directo en la consola del panel */
  consola () {
    if (!process.stdin.readable) return
    const rl = readline.createInterface({ input: process.stdin })
    rl.on('line', async linea => {
      const [cmd, arg, extra] = linea.trim().split(/\s+/)
      try {
        if (cmd === 'addbot') {
          await this.agregar(arg, null, extra && tiempoValido(extra) ? extra : null)
          console.log(`⏳ [${arg}] Espera el código…`)
        } else if (cmd === 'clave') {
          console.log(`🔑 Clave del panel: ${globalThis.__clavepanel ? globalThis.__clavepanel() : '(el panel no ha arrancado)'}`)
        } else if (cmd === 'restaurar') {
          if (!arg) return console.log('Uso: restaurar respaldo-servidor-2026-11-02.json [panel] (el archivo debe estar en la raíz; «panel» = solo panel.json, túnel y pago, sin los bots)')
          const sp = /^panel$/i.test(extra || '')
          console.log(`♻️ Restaurado: ${this.restaurarRespaldo(arg, sp)} archivos${sp ? ' (solo panel, túnel y pago; sin los bots)' : ''}. Reinicia el servidor.`)
        } else if (cmd === 'emoji' || cmd === 'reaccion' || cmd === 'reacción') {
          if (!arg) return console.log(`😀 Emoji de comandos: ${emojiCmd() || '(ninguno · se usa ✅ y ➤)'}\nCámbialo con:  reaccion 🔥   ·   quítalo con:  reaccion quitar`)
          if (/^(quitar|off|reset|borrar)$/i.test(arg)) { ponerEmojiCmd(null); return console.log('😀 Emoji quitado: vuelve a ✅ en las reacciones y ➤ en el .menu') }
          const e = limpiarEmoji(arg)
          if (!e) return console.log('⚠️ Eso no es un emoji. Ejemplo:  reaccion 🔥')
          ponerEmojiCmd(e)
          console.log(`${e} Listo: los bots reaccionan con ${e} a los comandos de los dueños y el .menu lo usa en cada comando. No hace falta reiniciar.`)
        } else if (cmd === 'bots') {
          console.log(this.resumen().replace(/\*/g, '').replace(/_/g, ''))
        } else if (cmd === 'delbot') {
          if (extra !== 'confirmar') return console.log(`⚠️ Escribe: delbot ${arg} confirmar`)
          await this.eliminar(arg)
          console.log(`🗑️ ${arg} eliminado`)
        } else if (cmd === 'reparar') {
          const lista = arg ? [this.bots.get(String(arg).replace(/\D/g, ''))].filter(Boolean) : [...this.bots.values()]
          if (!lista.length) return console.log(`⚠️ No encontré ese número. Escribe: reparar 52XXXXXXXXXX (o solo «reparar» para todos)`)
          for (const b of lista) console.log(`🔧 ${b.numero}: ${await b.repararCifrado()} sesiones de cifrado borradas, reconectando…`)
        } else if (cmd) {
          console.log('Comandos de consola: addbot <num> [1d/7d/1m/3m/prueba] · bots · delbot <num> confirmar · reparar [num] · reaccion [🔥/quitar]')
        }
      } catch (e) { console.log('❌ ' + e.message) }
    })
  },

  async apagar () {
    for (const b of this.bots.values()) await b.detener().catch(() => {})
  }
}
