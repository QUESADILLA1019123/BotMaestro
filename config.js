
const lista = s => String(s || '').split(',').map(x => x.replace(/\D/g, '')).filter(Boolean)

export default {
  // Números del bot (opcional): también puedes agregarlos desde el panel web o con "addbot" en la consola
  numeros: lista(process.env.NUMEROS || process.env.NUMERO_BOT).concat([
    // '5215511111111',
  ]),

  owners: lista(process.env.OWNERS).concat([
    '5218132546576',
    '5213351212215'
  ]),

  maxBots: 100,
  prefijo: '.',
  zonaHoraria: process.env.TZ_BOT || 'America/Mexico_City',
  maxSlots: 100,

  antiBan: {
    delayMinSeg: 8,
    delayMaxSeg: 20,
    jitterPct: 10,
    maxEnviosGrupoDia: 107,
    simularEscritura: true
  }
}