/** 6 estilos para el texto/pie de los anuncios */
export const ESTILOS = {
  1: { nombre: 'Original', fn: t => t },
  2: { nombre: 'Encabezado', fn: (t, e, b) => `${e} *${b}* ${e}\n━━━━━━━━━━━━━━━\n\n${t}` },
  3: { nombre: 'Caja', fn: (t, e) => `╭━━━ ${e} ━━━╮\n\n${t}\n\n╰━━━━━━━━━━━╯` },
  4: { nombre: 'Firma', fn: (t, e, b) => `${t}\n\n— ${e} _${b}_` },
  5: { nombre: 'Marco', fn: (t, e, b) => `┏━━━━━━━━━━━━━━━┓\n┃ ${e} *${b}*\n┗━━━━━━━━━━━━━━━┛\n${t}\n┗━━━━━━━━━━━━━━━┛` },
  6: { nombre: 'Minimal', fn: (t, e) => `${e}  ${t.split('\n').join(`\n${' '.repeat(3)}`)}` }
}

export function aplicarEstilo (texto, db, n = db.estilo) {
  if (!texto) return texto
  const e = ESTILOS[n] || ESTILOS[1]
  return e.fn(texto, db.emojiSlot, db.botName)
}
