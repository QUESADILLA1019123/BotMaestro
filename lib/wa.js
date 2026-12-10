// Carga Baileys de forma compatible con versiones 6.x (CommonJS) y 7.x (ESM)
import * as B from '@whiskeysockets/baileys'

const mod = (B.default && typeof B.default === 'object') ? { ...B.default, ...B } : B

export const makeWASocket = typeof B.default === 'function'
  ? B.default
  : (mod.makeWASocket || B.default?.default)

export const {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  downloadMediaMessage,
  Browsers,
  generateWAMessageFromContent,
  prepareWAMessageMedia
} = mod
