// .play / .playvid con yt-dlp (+ ffmpeg). Si YouTube bloquea la IP del servidor, el audio se busca en SoundCloud.
import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawn } from 'child_process'
import { createRequire } from 'module'

const LOCAL = path.resolve('bin', 'yt-dlp')
const B = { yt: 'yt-dlp', ff: 'ffmpeg', ytPropio: false, ffPath: null }
let listo = null

function run (cmd, args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''; let err = ''
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout')) }, timeout)
    p.stdout.on('data', d => { out += d })
    p.stderr.on('data', d => { err += d })
    p.on('error', e => { clearTimeout(t); reject(e) })
    p.on('close', c => { clearTimeout(t); c === 0 ? resolve(out) : reject(Object.assign(new Error(err.trim().split('\n').pop() || `exit ${c}`), { stdout: out })) })
  })
}
const tiene = (c, a = '--version') => run(c, [a], 8000).then(() => true, () => false)

/** Descarga yt-dlp (solo la primera vez) para no tener que subirlo en el zip (pesa ~35 MB) */
async function bajarYtdlp () {
  const nombre = os.arch() === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
  console.log('⬇️ Descargando yt-dlp (solo la primera vez, ~35 MB)…')
  const r = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${nombre}`, { redirect: 'follow', signal: AbortSignal.timeout(180000) })
  if (!r.ok) throw new Error('HTTP ' + r.status)
  fs.mkdirSync(path.dirname(LOCAL), { recursive: true })
  const tmp = LOCAL + '.tmp'
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()))
  fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, LOCAL)
}

export function preparar () {
  listo ||= (async () => {
    if (!(await tiene('ffmpeg', '-version'))) {
      try {
        const p = createRequire(import.meta.url)('ffmpeg-static')
        if (p) { B.ff = p; B.ffPath = p; if (!(await tiene(p, '-version'))) { B.ff = 'ffmpeg'; B.ffPath = null } }
      } catch {}
    }
    if (!(await tiene('yt-dlp'))) {
      B.yt = LOCAL; B.ytPropio = true
      try { fs.chmodSync(LOCAL, 0o755) } catch {}
      if (!(await tiene(LOCAL))) {
        try { await bajarYtdlp(); fs.chmodSync(LOCAL, 0o755) } catch (e) { console.log('⚠️ No pude descargar yt-dlp:', e.message) }
      }
      if (!(await tiene(LOCAL))) { B.yt = 'yt-dlp'; B.ytPropio = false }
    }
    const r = { yt: await tiene(B.yt), ff: await tiene(B.ff, '-version') }
    console.log(`🎵 Descargas: yt-dlp ${r.yt ? 'OK' : 'NO'} · ffmpeg ${r.ff ? 'OK' : 'NO'}`)
    return r
  })()
  return listo
}

/** .ss — "sticker con audio": WhatsApp NO mete el audio dentro del sticker, así que se mandan dos cosas:
 * el sticker animado (webp cuadrado 512×512, se ve chiquito como sticker) y, enseguida, el sonido del video como nota de voz. */
export async function stickerDeVideo (buffer) {
  const r = await preparar()
  if (!r.ff) throw new Error('falta ffmpeg en el servidor.')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-'))
  const inp = path.join(dir, 'in.mp4'); const out = path.join(dir, 'out.webp')
  try {
    fs.writeFileSync(inp, buffer)
    await run(B.ff, ['-y', '-i', inp, '-t', '8', '-vf', 'fps=15,scale=512:512:force_original_aspect_ratio=increase,crop=512:512', '-c:v', 'libwebp', '-loop', '0', '-q:v', '50', '-an', '-vsync', '0', out], 120000)
    return fs.readFileSync(out)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

/** Voz de la IA: audio PCM (16 bits, mono) → nota de voz de WhatsApp (ogg opus) */
export async function pcmANotaDeVoz (pcm, rate = 24000) {
  const r = await preparar()
  if (!r.ff) throw new Error('falta ffmpeg en el servidor.')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-'))
  const inp = path.join(dir, 'in.pcm'); const out = path.join(dir, 'out.ogg')
  try {
    fs.writeFileSync(inp, pcm)
    await run(B.ff, ['-y', '-f', 's16le', '-ar', String(rate), '-ac', '1', '-i', inp, '-c:a', 'libopus', '-b:a', '48k', out], 120000)
    return fs.readFileSync(out)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
export async function audioDeVideo (buffer) {
  const r = await preparar()
  if (!r.ff) throw new Error('falta ffmpeg en el servidor.')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-'))
  const inp = path.join(dir, 'in.mp4'); const out = path.join(dir, 'out.ogg')
  try {
    fs.writeFileSync(inp, buffer)
    await run(B.ff, ['-y', '-i', inp, '-vn', '-t', '30', '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', '-avoid_negative_ts', 'make_zero', out], 120000)
    return fs.readFileSync(out)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

/** Cookies de YouTube: cookies.txt subido a mano en este servidor, o yt-cookies.txt que viene de GitHub.
 *  Se usa una COPIA temporal: yt-dlp reescribe el archivo y así no se ensucia el repo (y no se rompe el git pull). */
function rutaCookies () {
  const src = [path.resolve('cookies.txt'), path.resolve('yt-cookies.txt')].find(f => fs.existsSync(f))
  if (!src) return null
  const tmp = path.join(os.tmpdir(), 'bm-yt-cookies.txt')
  try { if (!fs.existsSync(tmp) || fs.statSync(src).mtimeMs > fs.statSync(tmp).mtimeMs) fs.copyFileSync(src, tmp); return tmp } catch { return null }
}
const extra = () => { const ck = rutaCookies(); return [
  ...(ck ? ['--cookies', ck] : []),
  ...(B.ffPath ? ['--ffmpeg-location', B.ffPath] : []),
  ...(B.ytPropio ? ['--js-runtimes', 'node'] : []),
  // otros "clientes" de YouTube: a veces pasan aunque el normal pida «confirma que no eres un bot»
  ...(ck ? [] : ['--extractor-args', 'youtube:player_client=default,tv,web_safari,mweb'])
] }

function porQue (e) {
  const raw = String(e?.message || e).replace(/\s+/g, ' ').trim()
  console.log('⚠️ yt-dlp falló:', raw)
  if (/sign in to confirm|not a bot/i.test(raw)) return 'YouTube bloqueó la IP de este servidor.'
  if (/ffmpeg|ffprobe/i.test(raw)) return 'falta ffmpeg en el servidor.'
  if (/unable to download|connect|resolve|network|timed? ?out|timeout|proxy|ssl/i.test(raw)) return 'el servidor no pudo conectarse.'
  if (/unavailable|private|removed|not available/i.test(raw)) return 'ese video no está disponible.'
  if (/filter|larger than|max-filesize|duration/i.test(raw)) return 'es muy largo o pesado (máx. 15 min / 40 MB).'
  return raw.slice(0, 160)
}

async function conTmp (fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-dl-'))
  try { return await fn(dir) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
const leer = (dir, ext) => {
  const f = fs.readdirSync(dir).find(x => x.endsWith('.' + ext))
  if (!f) throw new Error('No pude descargar ese contenido.')
  const full = path.join(dir, f)
  if (fs.statSync(full).size > 64 * 1024 * 1024) throw new Error('El archivo es demasiado grande para WhatsApp.')
  return fs.readFileSync(full)
}

export async function cancion (consulta) {
  const r = await preparar()
  if (!r.yt || !r.ff) throw new Error('Faltan yt-dlp o ffmpeg en el servidor.')
  const q = consulta.trim()
  const esUrl = /^https?:\/\//i.test(q)
  const blancos = esUrl ? [{ t: q, src: 'URL' }] : [{ t: `ytsearch1:${q}`, src: 'YouTube' }, { t: `scsearch8:${q}`, src: 'SoundCloud' }]
  let primero = null; let bloqueado = false
  for (const { t, src } of blancos) {
    try {
      return await conTmp(async dir => {
        let titulo = ''
        try {
          titulo = (await run(B.yt, [...extra(), '-x', '--audio-format', 'mp3', '--audio-quality', '5', '--no-playlist', '--max-filesize', '40M',
            // en SoundCloud se brinca los avances de 30 s y las canciones bloqueadas, y sigue con el siguiente resultado
            ...(src === 'SoundCloud' ? ['--ignore-errors', '--match-filter', 'duration<=900 & duration>=60'] : ['--match-filter', 'duration<=900']), '--max-downloads', '1', '-o', path.join(dir, 'out.%(ext)s'), '--print', 'title', '--no-simulate', '--', t], 180000)).trim().split('\n')[0]
        } catch (e) {
          if (!fs.readdirSync(dir).some(f => f.endsWith('.mp3'))) throw new Error(porQue(e))
          titulo = String(e.stdout || '').trim().split('\n')[0]
        }
        return { buffer: leer(dir, 'mp3'), titulo: titulo || 'Canción', fuente: src }
      })
    } catch (e) { primero ||= e; if (/bloqueó la IP/.test(e.message)) bloqueado = true }
  }
  if (bloqueado) throw new Error('YouTube bloqueó la IP de este servidor y en SoundCloud no está completa. Prueba con «artista + canción», o sube un cookies.txt de YouTube al servidor.')
  throw primero
}

export async function video (consulta) {
  const r = await preparar()
  if (!r.yt || !r.ff) throw new Error('Faltan yt-dlp o ffmpeg en el servidor.')
  const q = consulta.trim()
  const url = /^https?:\/\//i.test(q) ? q : `ytsearch1:${q}`
  return conTmp(async dir => {
    let titulo = ''
    try {
      titulo = (await run(B.yt, [...extra(), '-f', 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b', '--merge-output-format', 'mp4', '--no-playlist', '--max-filesize', '60M',
        '--match-filter', 'duration<=900', '-o', path.join(dir, 'out.%(ext)s'), '--print', 'title', '--no-simulate', '--', url], 180000)).trim().split('\n')[0]
    } catch (e) { throw new Error(porQue(e)) }
    return { buffer: leer(dir, 'mp4'), titulo }
  })
}

