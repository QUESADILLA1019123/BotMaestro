import fs from 'fs'
import { execFileSync } from 'child_process'

/* Servidores instalados desde GitHub: si Cafirexos no pudo hacer «git pull» (por archivos cambiados a mano
   o por «Actualizar todos»), aquí se pone el código igual a GitHub. Los datos (bots/, panel.json, tunel.txt…)
   no están en el repo, así que no se tocan. */
function sincronizarGit () {
  if (!fs.existsSync('.git')) return
  const g = a => execFileSync('git', a, { stdio: 'pipe', timeout: 90_000 }).toString().trim()
  try {
    const rama = g(['rev-parse', '--abbrev-ref', 'HEAD']) || 'main'
    g(['fetch', '--quiet', 'origin', rama])
    const antes = g(['rev-parse', 'HEAD']); const remoto = g(['rev-parse', `origin/${rama}`])
    const sucio = g(['status', '--porcelain', '--untracked-files=no'])
    if (antes === remoto && !sucio) return
    const pkgAntes = fs.readFileSync('package.json', 'utf8')
    g(['reset', '--hard', `origin/${rama}`])
    console.log(`📦 Código puesto igual a GitHub (${remoto.slice(0, 7)})${sucio ? ' · había archivos cambiados a mano, se reemplazaron' : ''}`)
    if (fs.readFileSync('package.json', 'utf8') !== pkgAntes) console.log('⚠️ Cambiaron las librerías (package.json): dale REINICIAR una vez más para que Cafirexos las instale.')
  } catch (e) {
    const t = String(e.stderr || e.message)
    // Sin token guardado en el servidor GitHub responde «not found»: no pasa nada, Cafirexos ya hizo su propio pull con el token
    if (!/not found|authentication|could not read username|403/i.test(t)) console.log('⚠️ No pude sincronizar con GitHub: ' + t.split('\n')[0].slice(0, 160))
  }
}
sincronizarGit()

const { gestor } = await import('./lib/gestor.js')
const { VERSION } = await import('./lib/version.js')
import('./lib/relay.js').then(m => m.prepararRelay()).catch(e => console.log('[relay] ' + e.message))

console.log(`
╭━━━━━━━━━━━━━━━━━━━━━━━━━━╮
   👑  BOT MAESTRO  v${VERSION}
   Multi-sesión · varios números
╰━━━━━━━━━━━━━━━━━━━━━━━━━━╯`)

// Silencia el ruido de la librería de cifrado (volcados de sesiones)
for (const nivel of ['log', 'info', 'warn', 'error']) {
  const orig = console[nivel].bind(console)
  console[nivel] = (...a) => {
    const t = typeof a[0] === 'string' ? a[0] : ''
    if (/^(Closing (open )?session|Opening session|Removing old closed session|Migrating session|Session already (closed|open)|Decrypted message with closed session|Failed to decrypt message with any known session|Session error)/i.test(t)) return
    orig(...a)
  }
}

process.on('uncaughtException', e => console.error('⚠️', e?.stack || e))
process.on('unhandledRejection', e => console.error('⚠️', e?.stack || e))
for (const s of ['SIGINT', 'SIGTERM']) {
  process.on(s, async () => { await gestor.apagar(); process.exit(0) })
}

import('./lib/descargas.js').then(m => m.preparar()).catch(() => {})
gestor.iniciar().catch(e => { console.error('Error fatal:', e); process.exit(1) })
