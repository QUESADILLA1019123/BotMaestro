// Relay del proveedor 3: la tienda web (Cloudflare, sin IP fija) le pide al bot que haga la llamada
// desde ESTE servidor, cuya IP es la que se registra en Central One.
// - La llave co_live_… vive SOLO aquí (data/corelay.json), nunca viaja ni se guarda en la tienda.
// - Cada petición viene firmada con HMAC (secreto compartido que tampoco viaja) y una hora:
//   firma vieja (> 2 min) o repetida = rechazada. Solo se permiten las rutas que usa la tienda.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';


const DIR = path.resolve('.');
const FILE = () => path.join(DIR, 'relay.json');
const CO = 'https://portal.centraloneglobal.com/api/v1';
const PATHS = [/^\/balance$/, /^\/catalog$/, /^\/ping$/, /^\/orders$/, /^\/orders\/[\w-]{1,80}$/];
let server = null;
const seen = new Map(); // firmas ya usadas (anti-repetición)

export function relayCfg() {
  try { return JSON.parse(fs.readFileSync(FILE(), 'utf8')); } catch { return {}; }
}
export function relaySave(c) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(c), { mode: 0o600 });
}
export const relayPort = () => Number(process.env.SERVER_PORT || process.env.PORT || relayCfg().port || 0) || null;

/** Firma que manda la tienda: HMAC-SHA256(secreto, ts \n MÉTODO \n ruta \n sha256(cuerpo)) */
export function relaySign(secret, ts, method, p, body) {
  const bh = crypto.createHash('sha256').update(body || '').digest('hex');
  return crypto.createHmac('sha256', secret).update(`${ts}\n${method}\n${p}\n${bh}`).digest('hex');
}

function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

export async function handle(req, res) {
  const c = relayCfg();
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') return send(res, 200, { ok: true, on: !!(c.key && c.secret) });
  if (!url.pathname.startsWith('/co/')) return send(res, 404, { error: { code: 'not_found', message: 'not found' } });
  if (!c.key || !c.secret || c.off) return send(res, 503, { error: { code: 'relay_off', message: 'El relay no está configurado (pon tu llave en llave.txt y reinicia)' } });
  const p = url.pathname.slice(3) + url.search;
  if (!PATHS.some((r) => r.test(url.pathname.slice(3)))) return send(res, 403, { error: { code: 'path_not_allowed', message: 'ruta no permitida' } });
  const chunks = []; let size = 0;
  for await (const ch of req) { size += ch.length; if (size > 16_384) return send(res, 413, { error: { code: 'too_large', message: 'cuerpo muy grande' } }); chunks.push(ch); }
  const body = Buffer.concat(chunks).toString('utf8');
  const ts = Number(req.headers['x-relay-ts']), sig = String(req.headers['x-relay-sig'] || '');
  if (!ts || Math.abs(Date.now() - ts) > 120_000) return send(res, 401, { error: { code: 'relay_expired', message: 'firma vencida (revisa la hora)' } });
  const want = relaySign(c.secret, ts, req.method, p, body);
  const ok = sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
  if (!ok) return send(res, 401, { error: { code: 'relay_bad_sig', message: 'firma no válida' } });
  if (seen.has(sig)) return send(res, 409, { error: { code: 'relay_replay', message: 'petición repetida' } });
  seen.set(sig, Date.now());
  for (const [k, t] of seen) if (Date.now() - t > 180_000) seen.delete(k);
  const h = { Authorization: 'Bearer ' + c.key, Accept: 'application/json', 'User-Agent': 'ClandesShop-Relay/1.0 (+https://clandesshop.com)' };
  if (body) h['Content-Type'] = 'application/json';
  for (const k of ['idempotency-key', 'x-request-id']) if (req.headers[k]) h[k] = String(req.headers[k]).slice(0, 255);
  try {
    const r = await fetch(CO + p, { method: req.method, headers: h, body: body || undefined, signal: AbortSignal.timeout(25_000) });
    const txt = await r.text();
    c.last = Date.now(); c.calls = (c.calls || 0) + 1; c.lastStatus = r.status; c.lastPath = url.pathname.slice(3); if (!r.ok) c.lastErr = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160); else delete c.lastErr; relaySave(c);
    res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' });
    res.end(txt);
  } catch {
    send(res, 502, { error: { code: 'upstream', message: 'sin conexión con el proveedor 3' } });
  }
}

/** Arranca el relay si hay puerto (Pterodactyl da SERVER_PORT) y está configurado. Nunca tumba el bot. */
export function startCoRelay(logger) {
  // Nunca debe tumbar el bot: cualquier cosa que llegue como «log» se usa solo si es función
  const log = (m) => { try { (typeof logger === 'function' ? logger : console.log)(m); } catch { /* sin consola */ } };
  const port = relayPort();
  if (!port || server) return null;
  try {
    server = http.createServer((req, res) => { handle(req, res).catch(() => { try { send(res, 500, { error: { code: 'relay_error', message: 'error' } }); } catch { /* ya respondió */ } }); });
    server.on('error', (e) => { log(`[relay] no pudo abrir el puerto ${port}: ${e.message}`); server = null; });
    server.listen(port, '0.0.0.0', () => log(`[relay] Proveedor 3 escuchando en el puerto ${port}`));
  } catch (e) { log('[relay] ' + e.message); server = null; }
  return server;
}
export const relayRunning = () => !!(server && server.listening);

/** Al arrancar: toma la llave de llave.txt, crea el secreto y muestra lo que hay que pegar en la tienda.
    Solo dice algo si este servidor es el del relay (hay llave o llave.txt). */
export async function prepararRelay () {
  const c = relayCfg()
  let k = ''
  try { k = fs.readFileSync('llave.txt', 'utf8').trim() } catch {}
  if (!k && !c.key) return
  if (/^co_(live|test)_[\w-]{8,}$/.test(k)) { c.key = k; fs.rmSync('llave.txt', { force: true }); console.log('🔑 Llave del proveedor 3 guardada (llave.txt se borró por seguridad).') } else if (k) console.log('⚠️ llave.txt no parece una llave del proveedor 3 (debe empezar con co_live_).')
  if (!c.secret || fs.existsSync('nuevo-secreto.txt')) { c.secret = crypto.randomBytes(32).toString('hex'); fs.rmSync('nuevo-secreto.txt', { force: true }); c.verSecreto = true }
  relaySave(c)
  const port = relayPort()
  let ip = ''
  try { ip = (await (await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(8000) })).text()).trim() } catch {}
  const host = /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? ip.replace(/\./g, '-') + '.sslip.io' : 'TU-IP'
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
  console.log('🔁 RELAY DEL PROVEEDOR 3 (en el mismo puerto del panel)')
  console.log(`🌐 IP de este servidor: ${ip || '(no la pude leer)'}  ← regístrala en el proveedor 3`)
  console.log(`🔗 Relay (hoja de Diamantes): http://${host}:${port}/co`)
  console.log('   Con túnel de Cloudflare (recomendado): https://TU-SUBDOMINIO.clandesshop.com/co')
  console.log(c.key ? '✅ Llave puesta' : '❌ Falta la llave: crea llave.txt con tu co_live_… y reinicia')
  // El secreto NO se imprime en la consola (queda en capturas y en el historial del hosting): va a un archivo que se borra solo
  if (c.verSecreto) { fs.writeFileSync('secreto-relay.txt', c.secret + '\n', { mode: 0o600 }); delete c.verSecreto; relaySave(c); c.leerDesde = Date.now() }
  if (fs.existsSync('secreto-relay.txt')) console.log('🔐 Secreto del relay: está en el archivo *secreto-relay.txt* (Archivos del servidor). Cópialo a la hoja de Diamantes; el archivo se borra solo en 30 min.')
  else console.log('🔐 Secreto: ya lo copiaste antes. Para uno nuevo crea el archivo nuevo-secreto.txt y reinicia.')
  setTimeout(() => { try { fs.rmSync('secreto-relay.txt', { force: true }) } catch {} }, 30 * 60_000).unref?.()
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n')
}
