// Emoji de comandos (para todo el servidor): se elige desde la consola de Cafirexos con «emoji 🔥».
// Es el que el bot pone como reacción cuando termina un comando de un dueño (o del propio número)
// y el que va al principio de cada comando en el .menu.
// Se guarda en emoji-cmd.txt (fuera del repo, así no se borra al sincronizar con GitHub).
import fs from 'fs'
import path from 'path'

const ARCHIVO = path.resolve('emoji-cmd.txt')
let cache

/** El emoji elegido, o null si no se ha elegido (entonces se usan ✅ y ➤ como siempre) */
export function emojiCmd () {
  if (cache === undefined) {
    try { cache = fs.readFileSync(ARCHIVO, 'utf8').trim() || null } catch { cache = null }
  }
  return cache
}

/** Toma solo el primer emoji del texto. Devuelve null si no es un emoji. */
export function limpiarEmoji (txt) {
  const s = String(txt || '').trim()
  if (!s) return null
  const primero = [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(s)][0]?.segment || ''
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(primero) ? primero : null
}

/** Guarda el emoji (o lo quita con null) */
export function ponerEmojiCmd (e) {
  cache = e || null
  if (cache) fs.writeFileSync(ARCHIVO, cache)
  else fs.rmSync(ARCHIVO, { force: true })
  return cache
}
