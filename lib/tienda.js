// Tienda web conectada (clandesshop.com u otra): cada número del bot puede conectarse a UNA tienda con su llave
// (bk_live_…, la da el panel de la tienda: ☰ → Bot de WhatsApp).
// Con eso el vendedor IA:
//  - ve el catálogo, precios y stock REALES, y el saldo y los pedidos REALES del cliente (ya no adivina);
//  - cuando el cliente confirma una compra, la hace en la tienda: si tiene saldo se entrega al instante;
//    si no, se le genera una recarga con referencia y SOLO cuando el pago llega (lo confirma el banco o el dueño
//    en su panel) se compra y se entrega. Sin pago confirmado no se entrega nada.
// En grupos no hace nada (el vendedor IA solo atiende privados).

export const KEY_RE = /^bk_(live|spam)_[A-Za-z0-9]{16,64}$/
export const URL_DEF = 'https://clandesshop.com'
const CAT_TTL = 2 * 60_000
const VIGILA_MS = 30_000

/** Número como lo guarda la tienda (México con 521, como lo manda WhatsApp) */
export const waDe = n => { n = String(n || '').replace(/\D/g, ''); return /^52\d{10}$/.test(n) ? '521' + n.slice(2) : n }
/** Una de varias frases (para que no suene igual cada vez) */
const una = (...xs) => xs[Math.floor(Math.random() * xs.length)]
export const EN_PROCESO = 'Pedido en proceso, espere un momento por favor 🙏'
const money = v => '$' + (Math.round(Number(v) * 100) / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })

export class ErrorTienda extends Error {
  constructor (msg, status = 0, data = {}) { super(msg); this.status = status; this.data = data || {}; this.code = this.data.code || null }
}

export function baseUrl (u) {
  let s = String(u || URL_DEF).trim()
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s
  try { const x = new URL(s); return `${x.protocol}//${x.host}` } catch { return URL_DEF }
}

export class Tienda {
  /** bot: instancia de Bot (usa bot.db.tienda, bot.guardar, bot.responder, bot.avisarPedido, bot.log) */
  constructor (bot, { http } = {}) {
    this.bot = bot
    this.http = http || globalThis.fetch
    this.cache = null
    this.timer = null
  }

  get cfg () { return this.bot.db.tienda || null }
  get activa () { return !!(this.cfg?.key && this.cfg.ok) }

  async api (ruta, body = {}, { key, url, timeout = 20_000 } = {}) {
    const k = key || this.cfg?.key
    if (!k) throw new ErrorTienda('Este número no está conectado a una tienda.', 0, { code: 'unlinked' })
    let res
    try {
      res = await this.http(`${baseUrl(url || this.cfg?.url)}/api/wa${ruta}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${k}`, 'user-agent': 'BotMaestro' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout)
      })
    } catch { throw new ErrorTienda('No pude conectar con la tienda web.', 0, { code: 'offline' }) }
    let data = {}
    try { data = await res.json() } catch {}
    if (!res.ok) {
      if (!key && (res.status === 401 || data.code === 'unlinked' || data.code === 'nobot')) {
        if (this.cfg) { this.cfg.ok = false; this.cfg.motivo = data.error || 'La tienda ya no reconoce la llave'; this.bot.guardar() }
        this.bot.avisarPedido?.({ text: `⚠️ *+${this.bot.numero}* se desconectó de la tienda web: ${data.error || res.status}\nVuelve a conectarlo con *.llave_tienda_spam* y la llave nueva de tu panel (☰ → Bot spam)` }).catch?.(() => {})
      }
      throw new ErrorTienda(data.error || `La tienda respondió con un error (${res.status}).`, res.status, data)
    }
    return data
  }

  /** .tiendaweb bk_live_… [url] */
  async vincular (key, url) {
    if (!KEY_RE.test(key)) throw new ErrorTienda('Esa llave no es válida. Cópiala del panel de tu tienda: ☰ → Bot spam (empieza con bk_spam_).')
    const r = await this.api('/link', { bot: { number: this.bot.numero, name: this.bot.db.botName || '' }, shop: { id: '1', name: this.bot.db.botName || 'BotMaestro' } }, { key, url })
    this.bot.db.tienda = { key, url: baseUrl(url), ok: true, nombre: r.store?.name || '', slug: r.store?.slug || '', link: r.store?.url || '', desde: Date.now(), pend: [] }
    this.bot.guardar()
    this.cache = null
    this.arrancar()
    return r
  }

  desvincular () {
    const k = this.cfg?.key
    if (k) this.api('/unlink', {}).catch(() => {})
    delete this.bot.db.tienda
    this.bot.guardar()
    this.parar()
  }

  /* ─────────── catálogo ─────────── */

  async catalogo (forzar = false) {
    if (!forzar && this.cache && Date.now() - this.cache.t < CAT_TTL) return this.cache
    const [c, x] = await Promise.all([this.api('/catalog'), this.api('/client/catalog').catch(() => ({ smm: [], ff: [] }))])
    const items = []
    for (const p of c.products || []) {
      for (const it of p.items || []) {
        if (it.off || !(it.price > 0)) continue
        items.push({ tipo: 'cuenta', cod: 'C' + it.id, id: it.id, nombre: p.items.length === 1 && (p.parts || it.name === 'Única') ? p.name : `${p.name} · ${it.name}`, precio: it.price, stock: it.stock, cat: p.cat || '', partes: p.parts || null })
      }
    }
    for (const f of x.ff || []) items.push({ tipo: 'ff', cod: 'D' + f.code, code: f.code, nombre: f.label, precio: f.price })
    for (const s of x.smm || []) items.push({ tipo: 'smm', cod: 'S' + s.n, svc: s.n, nombre: `${s.plat} · ${s.name}`, precio: s.price, min: s.min, max: s.max, custom: s.custom })
    this.cache = { t: Date.now(), items, paused: !!(c.paused || x.paused) }
    return this.cache
  }

  buscar (cod) {
    const k = String(cod || '').trim().toUpperCase()
    return this.cache?.items.find(i => i.cod.toUpperCase() === k) || null
  }

  /** Precio total de lo que pide (en pesos enteros, como cobra la tienda) */
  total (item, cant) {
    if (item.tipo === 'smm') return Math.max(1, Math.ceil(Math.round(item.precio * cant / 1000 * 1e6) / 1e6))
    if (item.tipo === 'ff') return item.precio
    return item.precio * Math.max(1, cant)
  }

  /* ─────────── cliente ─────────── */

  async cliente (num) {
    const wa = waDe(num)
    const [c, o] = await Promise.all([this.api('/customer', { wa }).catch(() => ({ exists: false })), this.api('/client/orders', { wa }).catch(() => ({ orders: [] }))])
    return { ...c, pedidos: o.orders || [] }
  }

  /** Lo que la IA sabe de la tienda y de este cliente (texto para el prompt) */
  async contextoIA (num) {
    const [cat, cli, cta] = await Promise.all([this.catalogo(), this.cliente(num), this.cuentaInfo(num).catch(() => null)])
    const EST = { new: 'recibido, por enviar', sent: 'en proceso', processing: 'en proceso', done: 'ENTREGADO', partial: 'entregado en parte', refunded: 'cancelado y reembolsado', failed: 'falló (se reembolsa)', canceled: 'cancelado' }
    const lin = i => `${i.cod} | ${i.nombre} | ${money(i.precio)}${i.tipo === 'smm' ? ' por cada 1,000' + (i.min ? ` (mín ${i.min}, máx ${i.max})` : '') : ''}${i.tipo === 'cuenta' ? ` | ${i.stock > 0 ? `stock ${i.stock}` : 'AGOTADO'}` : ''}${i.partes ? ` | COMBO, incluye: ${i.partes.map(x => `${x.name}${x.ok ? '' : ' (AGOTADO: se paga completo y ese lo entrega el vendedor después)'}`).join(' + ')}` : ''}`
    const por = t => cat.items.filter(i => i.tipo === t)
    const cuentas = por('cuenta'), ff = por('ff'), smm = por('smm')
    const pend = (this.cfg?.pend || []).filter(x => x.cli === waDe(num) && x.estado === 'esperando')
    return [
      `TIENDA CONECTADA «${this.cfg?.nombre || ''}» (productos (A): datos REALES de hace un momento; para estos no inventes otros precios ni stock. El dueño vende MÁS cosas fuera de esta lista: esas están en la INFORMACIÓN DEL NEGOCIO):`,
      (this.cfg?.link || this.cfg?.slug) ? `LINK EXACTO DE LA TIENDA WEB: ${this.cfg.link || `${baseUrl(this.cfg.url)}/${this.cfg.slug}`} — cuando pases el link, cópialo TAL CUAL, letra por letra (con sus guiones); nunca lo escribas de memoria ni lo "corrijas".` : '',
      cat.paused ? '⚠️ La tienda está EN PAUSA: no se puede vender por ahora.' : '',
      cuentas.length ? `Cuentas/productos (se entregan al instante):\n${cuentas.map(lin).join('\n')}` : '',
      ff.length ? `Diamantes Free Fire (se mandan al ID del jugador; llegan en minutos):\n${ff.map(lin).join('\n')}` : '',
      smm.length ? `Seguidores/likes/vistas (se piden con el link; tardan de minutos a horas; el precio es por cada 1,000 y el cobro final se REDONDEA HACIA ARRIBA a pesos enteros, mínimo $1: ej. 50 a $42 por mil = $2.10 → se cobran $3; di siempre el total ya redondeado):\n${smm.slice(0, 120).map(lin).join('\n')}${smm.length > 120 ? `\n(…y ${smm.length - 120} servicios más)` : ''}` : '',
      `\nCLIENTE: ${cli.exists ? `saldo en la tienda ${money(cli.balance)}; ${cli.purchases || 0} compras` : 'nuevo (saldo $0)'}`,
      cli.pedidos?.length ? `Sus pedidos recientes (estado REAL):\n${cli.pedidos.slice(0, 8).map(x => `${x.code} ${x.name} → ${EST[x.status] || x.status}${x.done != null && x.qty ? ` (${x.done}/${x.qty})` : ''} · ${new Date(x.created).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`).join('\n')}` : 'Sin pedidos todavía.',
      this.ctxCuenta(num, cta),
      pend.length ? `Compra esperando su pago: ${pend.map(x => `${x.nombre} por ${money(x.total)} (transferir ${x.exacto} con referencia ${x.ref})`).join('; ')}` : ''
    ].filter(Boolean).join('\n')
  }

  /* ─────────── cuenta en la tienda web ─────────── */

  /** ¿Ya tiene cuenta con contraseña? (la tienda la crea sin contraseña cuando compra por WhatsApp) */
  async cuentaInfo (num) { return this.api('/client/account', { wa: waDe(num) }) }
  marcaCuenta (num, v) { const c = this.cfg; if (!c) return; c.cuentas = c.cuentas || {}; c.cuentas[waDe(num)] = v; const ks = Object.keys(c.cuentas); if (ks.length > 3000) delete c.cuentas[ks[0]]; this.bot.guardar() }
  estadoCuenta (num) { return this.cfg?.cuentas?.[waDe(num)] || null }

  ctxCuenta (num, cta) {
    if (!cta) return ''
    if (cta.hasPass || cta.claimed) return `CUENTA WEB: ya tiene cuenta en ${cta.url} (entra con ${cta.login}). No le vuelvas a preguntar; si pregunta, dile eso.`
    if (this.estadoCuenta(num) === 'preguntado') return `CUENTA WEB: ya le preguntaste si tiene cuenta en la tienda web. Pon [CUENTA] SOLO si su respuesta es claramente sobre la cuenta (un «sí», «va» o «sí broder» que contesta a otra pregunta, como si quiere comprar, NO cuenta). Si pide datos de pago o pregunta otra cosa, atiende eso primero y no pongas [CUENTA]. Si contesta que SÍ tiene cuenta → pon [CUENTA] ya. Si dice que NO, que no sabe, o que se la hagas → pon [CUENTA] nueva. No le pidas correo ni contraseña: el sistema se encarga.`
    return `CUENTA WEB: todavía NO tiene cuenta en la tienda web. NUNCA lo preguntes mientras está comprando (cotizando, confirmando, pidiendo datos de pago o mandando comprobante): eso lo distrae y confunde su «sí». Pregúntale UNA sola vez, en un mensaje aparte, SOLO cuando ya terminó su compra (ya pagó o ya recibió) o si él pregunta por su saldo o sus pedidos, casual, si ya tiene cuenta en la tienda (${cta.url}). Si dice que SÍ → [CUENTA] ya. Si dice que NO o te pide que se la hagas → [CUENTA] nueva (el sistema lo registra con su WhatsApp, su nombre y una contraseña al azar y le manda sus datos; tú NO inventes usuario ni contraseña). Si pregunta para qué: desde ahí puede comprar la próxima vez, recargar saldo y ver el avance de sus pedidos.`
  }

  /** modo 'nueva': lo registra con su WhatsApp, nombre y contraseña al azar · modo 'ya': manda el link para juntar sus compras de WhatsApp con su cuenta */
  async cuenta (num, modo, nombre) {
    const wa = waDe(num)
    if (modo === 'ya') {
      const r = await this.api('/client/account', { wa, mode: 'link' })
      this.marcaCuenta(num, 'vinculada')
      return { partes: [
        una('Va, entonces nomás entra a tu cuenta y abre este link para que se junten tus compras de aquí con tu cuenta 👇', 'Perfecto 👌 inicia sesión en la tienda y luego abre este link, así se pasan a tu cuenta tus compras de WhatsApp 👇'),
        r.url,
        una('Ya con eso ves todo en la web y yo te sigo atendiendo por aquí: te recargo saldo y te aviso cómo van tus pedidos 🙌', 'Listo, y aquí sigo para lo que ocupes: saldo, pedidos o dudas 🙌')
      ] }
    }
    const r = await this.api('/client/account', { wa, mode: 'new', name: String(nombre || '').slice(0, 40) || undefined })
    this.marcaCuenta(num, 'creada')
    if (!r.created) return { partes: [`Ya tienes cuenta con tu número 👌 entras en ${r.url} con ${r.login}. Si no te acuerdas de la contraseña dime y te ayudo`] }
    return { partes: [
      una('Listo, ya te hice tu cuenta en la tienda 🙌', 'Va, ya quedaste registrado en la tienda 👌', 'Ya te registré en la tienda 🙌'),
      `🌐 ${r.url}\n📱 Usuario: ${String(r.user || '').replace(/^(\d{2})(\d{4})(\d{4})$/, '$1 $2 $3') || r.login} (tu WhatsApp)\n🔑 Contraseña: ${r.password}`,
      una('Desde ahí puedes comprar la próxima vez, recargar saldo y ver el avance de tus pedidos. Te recomiendo cambiar la contraseña cuando entres 😉', 'Ahí puedes comprar directo la próxima, ver tu saldo y cómo van tus pedidos. Si quieres cámbiale la contraseña al entrar 😉')
    ] }
  }

  /** Después de una compra: si no tiene cuenta y no se le ha preguntado, se le pregunta una vez */
  async ofrecerCuenta (num, jid) {
    if (this.estadoCuenta(num)) return
    let cta; try { cta = await this.cuentaInfo(num) } catch { return }
    if (cta.hasPass || cta.claimed) { this.marcaCuenta(num, 'tiene'); return }
    this.marcaCuenta(num, 'preguntado')
    await this.mandar(num, una('Por cierto, ¿ya tienes cuenta en nuestra tienda web? Ahí puedes comprar directo la próxima y ver tus pedidos', 'Oye, ¿ya estás registrado en la tienda web? Así la próxima compras directo y ves cómo van tus pedidos'), jid)
  }

  /* ─────────── comprar ─────────── */

  /** El cliente confirmó: compra si ya tiene saldo; si no, genera la recarga y espera el pago. Devuelve el texto para el cliente. */
  async pedir (num, cod, cant, dato) {
    await this.catalogo(true)
    const item = this.buscar(cod)
    if (!item) return { texto: 'Ese producto ya no está disponible. ¿Te paso lo que sí hay?' }
    cant = Math.max(1, Math.round(Number(String(cant).replace(/[^\d.]/g, '')) || 1))
    dato = String(dato || '').trim()
    if (item.tipo === 'ff' && !/^\d{6,13}$/.test(dato.replace(/\s/g, ''))) return { texto: 'Pásame el *ID de tu cuenta de Free Fire* (solo números) para mandarte los diamantes.' }
    if (item.tipo === 'smm' && !/^https?:\/\/\S+$/i.test(dato) && !/^@?[\w.]{2,40}$/.test(dato)) return { texto: 'Pásame el *link* de tu perfil o publicación para mandarlo.' }
    if (item.tipo === 'smm' && (cant < (item.min || 1) || (item.max && cant > item.max))) return { texto: `Ese servicio va de ${item.min} a ${item.max}. ¿Cuántos quieres?` }
    if (item.tipo === 'cuenta' && item.stock < cant) return { texto: item.stock ? `Solo me quedan ${item.stock} de ${item.nombre}. ¿Te los aparto?` : `Se me acabó ${item.nombre} 😔 ¿Te paso otra opción?` }
    const total = this.total(item, item.tipo === 'ff' ? 1 : cant)
    const wa = waDe(num)
    const pedido = { id: Date.now().toString(36), cli: wa, cod: item.cod, nombre: item.nombre + (item.tipo === 'cuenta' && cant > 1 ? ` ×${cant}` : item.tipo === 'smm' ? ` ×${cant}` : ''), cant, dato, total, t: Date.now(), estado: 'esperando' }
    const cli = await this.api('/customer', { wa, create: true })
    pedido.num = this.nuevoNum()
    if ((cli.balance || 0) >= total) return this.entregarO(pedido)
    // Falta dinero: recarga con referencia (se acredita sola cuando llega el aviso del banco, o la confirma el dueño)
    let falta = Math.ceil(total - (cli.balance || 0)), extra = 0
    let r
    try { r = await this.api('/recharge', { wa, amount: falta }) } catch (e) {
      // La tienda pide una recarga mínima: se recarga ese mínimo y lo que sobre se queda como saldo
      const min = Number((/m[ií]nimo es \$?([\d,]+)/i.exec(e.message) || [])[1]?.replace(/,/g, ''))
      if (!(min > falta)) throw e
      extra = min - falta; falta = min
      r = await this.api('/recharge', { wa, amount: falta })
    }
    if (r.off) return { texto: 'Para pagar escríbele al dueño de la tienda y te pasa los datos; en cuanto confirme tu pago te lo mando.', avisar: `Cliente quiere ${pedido.nombre} (${money(total)}) pero la tienda no tiene recargas por transferencia activas.` }
    Object.assign(pedido, { ref: r.ref, exacto: r.exact, vence: r.expires || Date.now() + 24 * 3600_000 })
    const pend = (this.cfg.pend = (this.cfg.pend || []).filter(x => !(x.cli === wa && x.estado === 'esperando')))
    pend.push(pedido)
    if (pend.length > 200) pend.splice(0, pend.length - 200)
    this.bot.guardar()
    const p = r.pay || {}
    const datos = [p.bank && `Banco: ${p.bank}`, p.clabe && `CLABE: ${p.clabe}`, p.card && `Tarjeta: ${p.card}`, p.holder && `A nombre de: ${p.holder}`, p.note, p.info && !p.clabe && !p.card ? p.info : ''].filter(Boolean).join('\n')
    return {
      // Como lo escribiría una persona: varios mensajitos cortos, sin títulos ni formato de robot
      partes: [
        una(`Va, serían ${money(total)} en total 👌`, `Sale, son ${money(total)} 🙌`, `Perfecto, te queda en ${money(total)} 👍`) +
          (cli.balance > 0 ? ` (ya tienes ${money(cli.balance)} a tu favor, nomás falta lo demás)` : '') +
          (extra > 0 ? `\nLa recarga mínima es de ${money(falta)}, lo que sobre (${money(extra)}) se te queda de saldo pa la próxima` : ''),
        `${una('Transfiéreme', 'Me depositas', 'Mándame')} exactamente *$${r.exact}* a esta cuenta:\n\n${datos}\n\nEn el concepto pon *${r.ref}* porfa`,
        r.auto
          ? una('En cuanto me caiga te lo mando al momento, no necesitas mandar nada más 😉', 'Apenas me llegue el pago te lo paso, en automático ⚡', 'Ya que caiga el pago te llega aquí mismo, ni tienes que avisar 🙌')
          : una('En cuanto se confirme el pago te lo mando, si quieres pásame tu comprobante 🙌', 'Ya que se refleje el pago te lo paso, me puedes mandar tu captura 👍')
      ]
    }
  }

  /** Compra en la tienda con el saldo del cliente y regresa el mensaje de entrega */
  async entregar (pedido) {
    const item = this.buscar(pedido.cod) || (await this.catalogo(true), this.buscar(pedido.cod))
    if (!item) { pedido.estado = 'error'; return { texto: 'Ese producto ya no está disponible. Tu pago quedó como saldo en la tienda.', avisar: `No pude comprar ${pedido.nombre}: ya no existe. El cliente tiene su saldo.` } }
    const wa = pedido.cli
    let r, texto
    if (item.tipo === 'cuenta') {
      r = await this.api('/buy', { wa, product_id: item.id, qty: pedido.cant })
      const o = r.order
      const datos = (o.creds || []).map((c, i) => `${o.labels?.[i] ? `*${o.labels[i]}*\n` : (o.creds.length > 1 ? `*Unidad ${i + 1}*\n` : '')}${partes(c)}`).join('\n\n')
      const falta = o.pending || []
      if (falta.length) { const c = this.cfg; c.esperaCombo = [...new Set([...(c.esperaCombo || []), wa])].slice(-200) }
      texto = [una('Listo, aquí están tus datos 👇', 'Va, aquí tienes 👇', 'Ahí te van 👇'),
        `${r.order.product || item.nombre}${pedido.cant > 1 ? ` ×${pedido.cant}` : ''} (pedido ${o.code})\n\n${datos}\n\n📅 Garantía de ${o.warranty} días\n⚠️ No le cambies los datos porque se pierde la garantía`,
        ...(falta.length ? [`${falta.map(x => x.name).join(' y ')} ${falta.length === 1 ? 'se me acabó' : 'se me acabaron'} justo, pero ya ${falta.length === 1 ? 'está pagado' : 'están pagados'}: te ${falta.length === 1 ? 'lo' : 'los'} mando en cuanto ${falta.length === 1 ? 'me llegue' : 'me lleguen'} 🙏`] : []),
        una('Cualquier cosa aquí ando 🙌', 'Disfrútalo, cualquier detalle me dices 👊', 'Gracias por tu compra 🙏 cualquier cosa me escribes')]
    } else if (item.tipo === 'ff') {
      r = await this.api('/client/ff/order', { wa, code: item.code, player: pedido.dato.replace(/\s/g, '') })
      texto = [`${una('Listo, ya mandé', 'Va, ya quedó enviado', 'Ya salió')} ${item.nombre} a tu ID ${pedido.dato} 💎`, una('Te caen en unos minutos, si en 15 no ves nada me avisas', 'En unos minutitos los ves en tu cuenta, cualquier cosa me dices 🙌')]
    } else {
      r = await this.api('/client/smm/order', { wa, svc: item.svc, qty: pedido.cant, link: pedido.dato })
      texto = [`${una('Listo, ya quedó en proceso', 'Va, ya lo metí', 'Ya está corriendo')} tu pedido de ${pedido.cant.toLocaleString('es-MX')} (${item.nombre}) 🚀`, una('Empieza a llegar en minutos y según el servicio puede tardar unas horas, pregúntame cuando quieras cómo va', 'Va llegando poco a poco, si quieres saber cómo va nomás pregúntame')]
    }
    pedido.estado = 'entregado'; pedido.entregado = Date.now()
    this.cache = null
    this.bot.guardar()
    return { partes: texto, ok: true }
  }

  /* ─────────── vigilante de pagos ─────────── */

  arrancar () {
    if (this.timer || !this.activa) return
    this.timer = setInterval(() => this.vigilar().catch(e => this.bot.log?.('Tienda: ' + (e?.message || e))), VIGILA_MS)
    this.timer.unref?.()
  }
  parar () { clearInterval(this.timer); this.timer = null }

  /** Revisa las compras que esperan pago: cuando el saldo ya alcanza (pago confirmado), compra y entrega */
  /* ─────────── aprobar entregas desde Telegram ─────────── */
  // Antes de entregar algo, la tienda le avisa al dueño en su Telegram con botones («✅ Entregar» / «✋ Lo hago yo»).
  aprobarOn () { return this.cfg?.aprobar !== false }
  nuevoNum () {
    // Mismo contador que los pedidos de .pedidos, sin repetir ningún número que ya exista
    const c = (this.bot.db.autoIA = this.bot.db.autoIA || {})
    const usados = Math.max(0, ...(c.pedidos || []).map(x => +x.id || 0), ...(this.cfg?.pend || []).map(x => +x.num || 0))
    c.ultId = Math.max(c.ultId || 0, usados) + 1; this.bot.guardar(); return c.ultId
  }
  async gate (kind, wa, label, amount, info) {
    const r = await this.api('/gate/new', { kind, wa: waDe(wa), label, amount, info, bot: this.bot.numero })
    return r.id
  }
  gateSet (id, status) { return id ? this.api('/gate/set', { id, status }).catch(() => {}) : Promise.resolve() }
  /** Pide el OK al dueño; si no se pudo avisar (tienda sin Telegram, error), regresa false y se entrega como siempre */
  async pedirOk (p, kind) {
    try { p.gate = await this.gate(kind, p.cli, p.nombre, money(p.total), p.dato || '') } catch { return false }
    if (!p.gate) return false
    p.num = p.num || this.nuevoNum(); p.estado = 'aprobar'; this.bot.guardar()
    return true
  }
  /** Compra con saldo suficiente: se aparta y se pide el OK antes de mandarla */
  async entregarO (pedido) {
    if (!this.aprobarOn() || pedido.aprobado) return this.entregar(pedido)
    const pend = (this.cfg.pend = (this.cfg.pend || []).filter(x => !(x.cli === pedido.cli && x.estado === 'esperando')))
    if (!(await this.pedirOk(pedido, 'auto'))) return this.entregar(pedido)
    pend.push(pedido); this.bot.guardar()
    return { texto: EN_PROCESO }
  }
  /** Revisa lo que el dueño ya aprobó en Telegram: entregas automáticas y pedidos que entregó él */
  async revisarAprobaciones () {
    const aut = (this.cfg.pend || []).filter(x => x.estado === 'aprobar' && x.gate)
    const man = (this.bot.db.autoIA?.pedidos || []).filter(x => ['pendiente', 'enproceso'].includes(x.estado) && x.gate)
    const ids = [...aut, ...man].map(x => x.gate)
    if (!ids.length) return
    let st; try { st = Object.fromEntries((await this.api('/gate/status', { ids })).gates.map(g => [g.id, g.status])) } catch { return }
    for (const p of aut) {
      if (st[p.gate] === 'no') { this.aManual(p); continue }
      if (st[p.gate] !== 'ok') continue
      p.aprobado = true; p.estado = 'pagado'; this.bot.guardar()
      let out
      try { out = await this.entregar(p) } catch (e) {
        p.estado = 'error'; p.error = e.message; this.bot.guardar()
        await this.bot.avisarPedido({ text: `⚠️ *Aprobado pero NO se pudo entregar*\n👤 +${p.cli}\n📦 ${p.nombre} (${money(p.total)})\n❌ ${e.message}\n\nEl cliente tiene el saldo en la tienda. Entrégaselo tú.` })
        continue
      }
      for (const t of mensajes(out)) await this.mandar(p.cli, t)
      await this.bot.avisarPedido({ text: `💰 *Venta automática* (+${this.bot.numero})\n👤 +${p.cli}\n📦 ${p.nombre}\n💵 ${money(p.total)}\n✅ Aprobada en Telegram y entregada.` })
      await this.ofrecerCuenta(p.cli).catch(() => {})
    }
    for (const x of man) {
      if (st[x.gate] !== 'ok') continue
      x.estado = 'entregado'; x.entregado = Date.now(); this.bot.guardar()
      await this.mandar(x.cliente, '¡Listo! Tu pedido ya fue entregado ✅ Gracias por tu compra, aquí estamos para lo que necesites 🙌', x.jid)
    }
  }
  /** La compra de la tienda la termina el dueño a mano: se pasa a la lista de .pedidos (con el mismo número) */
  aManual (p) {
    p.estado = 'manual'
    const c = (this.bot.db.autoIA = this.bot.db.autoIA || {}); c.pedidos = c.pedidos || []
    if (!c.pedidos.some(x => x.id === p.num)) c.pedidos.push({ id: p.num, t: Date.now(), cliente: p.cli, prod: p.nombre, cant: p.cant || 1, monto: money(p.total), datos: p.dato || '?', metodo: p.ref ? `tienda · ref ${p.ref}` : 'saldo de la tienda', estado: 'enproceso', tienda: true })
    this.bot.guardar()
  }

  async vigilar (ahora = Date.now()) {
    if (!this.activa || this._vigilando) return
    this._vigilando = true
    try {
      for (const p of (this.cfg.pend || []).filter(x => x.estado === 'esperando')) {
        if (ahora > (p.vence || 0) + 3600_000) {
          p.estado = 'vencido'; this.bot.guardar()
          await this.mandar(p.cli, `Oye, no me llegó el pago de ${p.nombre} y la referencia ${p.ref} ya venció 😅 si ya transferiste mándame tu comprobante y lo checo, si no nomás dime y te paso otra`)
          continue
        }
        let cli
        try { cli = await this.api('/customer', { wa: p.cli }) } catch { continue }
        if ((cli.balance || 0) < p.total) {
          // ¿Ya lo compró él mismo en la web (recargó y compró ahí)? Entonces ya no se espera ni se le cobra otra vez
          if (ahora - (p.chk || 0) > 120_000) {
            p.chk = ahora
            const tipo = this.buscar(p.cod)?.tipo
            try {
              const { orders = [] } = await this.api('/client/orders', { wa: p.cli })
              const ya = orders.find(o => o.created >= p.t - 60_000 && (!tipo || o.kind === tipo) && !/refund|fail|cancel|error/i.test(o.status || ''))
              if (ya) { p.estado = 'web'; p.entregado = ahora; p.webCode = ya.code; this.bot.guardar(); this.bot.log?.(`Tienda: #${p.num} ya lo compró en la web (${ya.code}): dejo de esperar el pago`) }
            } catch {}
          }
          continue
        }
        p.estado = 'pagado'; this.bot.guardar()
        if (this.aprobarOn() && !p.aprobado && await this.pedirOk(p, 'auto')) {
          await this.mandar(p.cli, una('Ya me cayó tu pago 🙌', 'Listo, ya se reflejó tu pago 👌', 'Ya llegó tu pago, gracias 🙏'))
          await this.mandar(p.cli, EN_PROCESO)
          continue
        }
        let out
        try { out = await this.entregar(p) } catch (e) {
          p.estado = 'error'; p.error = e.message; this.bot.guardar()
          await this.mandar(p.cli, 'Ya me cayó tu pago y quedó como saldo a tu favor 🙌 nomás hubo un detallito al mandarlo, ya lo estoy viendo y te lo paso enseguida 🙏')
          await this.bot.avisarPedido({ text: `⚠️ *Pago confirmado pero NO se pudo entregar*\n👤 +${p.cli}\n📦 ${p.nombre} (${money(p.total)})\n❌ ${e.message}\n\nEl cliente ya tiene el saldo en la tienda. Revísalo en tu panel.` })
          continue
        }
        await this.mandar(p.cli, una('Ya me cayó tu pago 🙌', 'Listo, ya se reflejó tu pago 👌', 'Ya llegó tu pago, gracias 🙏'))
        for (const t of out.partes) await this.mandar(p.cli, t)
        await this.bot.avisarPedido({ text: `💰 *Venta automática* (+${this.bot.numero})\n👤 +${p.cli}\n📦 ${p.nombre}\n💵 ${money(p.total)} · ref ${p.ref}\n✅ Pagado y entregado.` })
        await this.ofrecerCuenta(p.cli).catch(() => {})
      }
      await this.revisarAprobaciones()
      // Lo que faltó de un combo y el vendedor ya entregó desde su panel: se le manda al cliente aquí
      for (const wa of [...(this.cfg.esperaCombo || [])]) {
        let r; try { r = await this.api('/client/pending', { wa }) } catch { continue }
        const listos = (r.pending || []).filter(x => x.done)
        for (const x of listos) {
          await this.mandar(wa, x.data ? `${una('Ya me llegó', 'Listo, ya tengo', 'Ya quedó')} ${x.name} de tu combo 🙌\n\n${partes(x.data)}` : `Ya te entregaron ${x.name} de tu combo 🙌 cualquier cosa me dices`)
        }
        if (listos.length) await this.api('/client/pending', { wa, ack: listos.map(x => x.id) }).catch(() => {})
        if (!(r.pending || []).some(x => !x.done)) { this.cfg.esperaCombo = (this.cfg.esperaCombo || []).filter(w => w !== wa); this.bot.guardar() }
      }
      // limpieza: lo viejo se borra
      const lim = ahora - 7 * 86400_000
      if (this.cfg.pend?.length) this.cfg.pend = this.cfg.pend.filter(x => ['esperando', 'aprobar'].includes(x.estado) || x.t > lim)
    } finally { this._vigilando = false }
  }

  /** Manda como persona: "escribiendo…" y una pausa según lo largo del mensaje */
  async mandar (num, text, jid0) {
    const jid = jid0 || `${waDe(num)}@s.whatsapp.net`
    try { await this.bot.sock?.sendPresenceUpdate?.('composing', jid) } catch {}
    if (!this.sinPausa) await new Promise(r => setTimeout(r, Math.min(7000, 900 + String(text).length * 22 + Math.random() * 1200)))
    await this.bot.responder(jid, { text, __canal: false })
  }
}

/** "correo pass Perfil 1" → renglones con emoji (como la entrega de la web) */
/** Lo que hay que mandarle al cliente, en mensajitos */
export const mensajes = out => out.partes || (out.texto ? [out.texto] : [])

export function partes (c) {
  const t = String(c || '').trim()
  const nl = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean)
  const toks = nl.length > 1 ? nl : t.split(/\s*[|│]\s*|\s+/).filter(Boolean)
  if (toks.length < 2) return `📦 ${t}`
  let i = toks.findIndex(x => /@|^\+?\d{8,}$/.test(x)); if (i < 0) i = 0
  const user = toks[i], rest = toks.filter((_, k) => k !== i)
  if (nl.length > 1) return [`📦 ${user}`, ...rest.map((v, k) => `${k === 0 ? '🔑' : '👤'} ${v}`)].join('\n')
  return [`📦 ${user}`, `🔑 ${rest[0]}`, ...(rest.length > 1 ? [`👤 ${rest.slice(1).join(' ')}`] : [])].join('\n')
}
