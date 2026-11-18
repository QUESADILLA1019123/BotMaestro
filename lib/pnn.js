// Plan Nacional de Numeración (IFT): qué compañía tiene asignado cada bloque de números.
// El archivo se descarga de sns.ift.org.mx ("Plan Nacional de Numeración" → descargar) y se sube
// descomprimido a la carpeta data/ del bot. Da la compañía ORIGINAL: con portabilidad hoy puede ser otra.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
// (BotMaestro) el plan del IFT se busca en la carpeta data/ o junto al bot

const DIR = () => { const d = path.resolve(process.env.DATA_DIR || 'data'); return fs.existsSync(d) ? d : path.resolve('.'); };
let cache = null; // { file, mtime, size, starts, ends, rows, names }

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_');

/** Divide una línea CSV respetando comillas */
export function splitCsv(line, sep) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

/** Saca el primer .csv de un .zip (sin librerías: directorio central + deflate) */
export function csvFromZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('el archivo no es un zip válido (vuelve a descargarlo)');
  let p = buf.readUInt32LE(eocd + 16);
  const count = buf.readUInt16LE(eocd + 10);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString();
    p += 46 + nlen + xlen + clen;
    if (!/\.(csv|txt)$/i.test(name)) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    if (method === 0) return data;
    if (method === 8) return zlib.inflateRawSync(data);
    throw new Error('compresión del zip no soportada');
  }
  throw new Error('el zip no trae ningún .csv');
}

function decode(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('latin1').decode(buf);
  }
}

/** Encuentra las columnas por su nombre (sirve para el formato viejo y el de julio 2025) */
function columns(header) {
  const h = header.map(norm);
  const find = (...res) => {
    for (const re of res) {
      const i = h.findIndex((x) => re.test(x));
      if (i >= 0) return i;
    }
    return -1;
  };
  return {
    nir: find(/^NIR$/, /CODIGO_DE_AREA|^LADA$|^NDC$/),
    serie: find(/^SERIE$/),
    ini: find(/NUMERACION_INICIAL|NUMERO_INICIAL|^INICIAL$|RANGO_INICIAL|NUMERO_INICIO/),
    fin: find(/NUMERACION_FINAL|NUMERO_FINAL|^FINAL$|RANGO_FINAL|NUMERO_FIN/),
    who: find(/RAZON_SOCIAL|PROVEEDOR|CONCESIONARIO|ASIGNATARIO|OPERADOR|EMPRESA/),
    tipo: find(/TIPO_DE_RED|TIPO_RED|^TIPO$|TIPO_SERVICIO/),
    mod: find(/MODALIDAD/),
    estado: find(/^ESTADO$|ENTIDAD/),
    zona: find(/^ZONA$/),
    muni: find(/^MUNICIPIO$/),
    pob: find(/^POBLACION$|LOCALIDAD/),
  };
}

/** Número completo de 10 dígitos para el inicio o fin de un rango */
function full(cells, c, which) {
  const v = String(cells[which] || '').replace(/\D/g, '');
  if (v.length === 10) return Number(v);
  const nir = String(cells[c.nir] || '').replace(/\D/g, '');
  const serie = String(cells[c.serie] || '').replace(/\D/g, '');
  if (!nir || !v) return null;
  const pre = nir + serie;
  if (pre.length >= 10) return null;
  const n = (pre + v.padStart(10 - pre.length, '0')).slice(0, 10);
  return n.length === 10 ? Number(n) : null;
}

export function parsePnn(text) {
  const lines = text.split(/\r?\n/);
  let hi = lines.findIndex((l) => /NUMERACION|NUMERO_INICIAL|INICIAL/i.test(l));
  if (hi < 0) throw new Error('no encontré la fila de encabezados');
  const sep = [',', ';', '|', '\t'].sort((a, b) => lines[hi].split(b).length - lines[hi].split(a).length)[0];
  const c = columns(splitCsv(lines[hi], sep));
  if (c.ini < 0 || c.fin < 0 || c.who < 0) throw new Error(`columnas no reconocidas: ${lines[hi].slice(0, 200)}`);
  const recs = [];
  const names = [], nameIdx = new Map();
  const intern = (s) => {
    if (!nameIdx.has(s)) { nameIdx.set(s, names.length); names.push(s); }
    return nameIdx.get(s);
  };
  for (let i = hi + 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cells = splitCsv(lines[i], sep);
    const a = full(cells, c, c.ini), b = full(cells, c, c.fin);
    if (!a || !b || b < a) continue;
    const who = cells[c.who] || '';
    const tipo = [cells[c.tipo], cells[c.mod]].filter(Boolean).join(' ');
    const lugar = [cells[c.pob] || cells[c.muni], cells[c.estado]].filter(Boolean).join(', ') || (cells[c.zona] ? `Zona ${cells[c.zona]}` : '');
    recs.push([a, b, intern(who), intern(tipo), intern(lugar)]);
  }
  if (!recs.length) throw new Error('el archivo no trae rangos de números');
  recs.sort((x, y) => x[0] - y[0]);
  return {
    starts: Float64Array.from(recs, (r) => r[0]),
    ends: Float64Array.from(recs, (r) => r[1]),
    meta: recs.map((r) => [r[2], r[3], r[4]]),
    names,
  };
}

/** Busca el archivo más reciente en data/ que parezca el PNN */
function pickFile() {
  let files = [];
  try {
    files = fs.readdirSync(DIR()).filter((f) => /\.(csv|txt|zip)$/i.test(f)).map((f) => {
      const p = path.join(DIR(), f);
      const st = fs.statSync(p);
      return { p, f, mtime: st.mtimeMs, size: st.size };
    });
  } catch {
    return bundled();
  }
  files = files.filter((x) => (/\.zip$/i.test(x.f) ? /pnn|numeraci/i.test(x.f) && x.size > 1e5 : x.size > 1e6 || /pnn|numeraci|plan/i.test(x.f)));
  files.sort((a, b) => b.mtime - a.mtime);
  return files[0] || bundled();
}

/** El plan que ya viene con el bot (src/assets). Si subes uno más nuevo a data/, se usa ese. */
function bundled() {
  try {
    const dir = fileURLToPath(new URL('../assets/', import.meta.url));
    const f = fs.readdirSync(dir).filter((x) => /^pnn.*\.zip$/i.test(x)).sort().pop();
    if (!f) return null;
    const p = path.join(dir, f), st = fs.statSync(p);
    return { p, f, mtime: st.mtimeMs, size: st.size };
  } catch {
    return null;
  }
}

export function loadPnn() {
  const f = pickFile();
  if (!f) return null;
  if (cache && cache.file === f.p && cache.mtime === f.mtime && cache.size === f.size) return cache;
  const raw = fs.readFileSync(f.p);
  const data = parsePnn(decode(/\.zip$/i.test(f.f) ? csvFromZip(raw) : raw));
  cache = { file: f.p, name: f.f, mtime: f.mtime, size: f.size, ...data };
  return cache;
}

/** 10 dígitos nacionales a partir de lo que escriban (+52 1 81..., 52..., con espacios) */
export function nationalNumber(input) {
  let d = String(input || '').replace(/\D/g, '');
  if (d.length === 13 && d.startsWith('521')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('52')) d = d.slice(2);
  return d.length === 10 ? d : null;
}

export function lookup(pnn, num10) {
  const n = Number(num10);
  let lo = 0, hi = pnn.starts.length - 1, at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (pnn.starts[mid] <= n) { at = mid; lo = mid + 1; } else hi = mid - 1;
  }
  // Por si hay rangos encimados: revisa unos cuantos hacia atrás
  for (let i = at; i >= 0 && i > at - 50; i--) {
    if (pnn.starts[i] <= n && n <= pnn.ends[i]) {
      const [w, t, l] = pnn.meta[i];
      return { who: pnn.names[w], tipo: pnn.names[t], lugar: pnn.names[l] };
    }
  }
  return null;
}

/** Nombre comercial a partir de la razón social */
const BRANDS = [
  [/RADIOMOVIL DIPSA/, 'Telcel'],
  [/TELEFONOS DE MEXICO|TELMEX/, 'Telmex'],
  [/AT&T|IUSACELL|NEXTEL|COMUNICACIONES NEXTEL|GRUPO AT&T/, 'AT&T / Unefon'],
  [/PEGASO|TELEFONICA|MOVISTAR/, 'Movistar'],
  [/ALTAN/, 'Altán (red de Bait, Oui, Virgin y otras)'],
  [/MEGACABLE/, 'Megacable'],
  [/TOTAL PLAY|TOTALPLAY/, 'Totalplay'],
  [/CABLEMAS|CABLEVISION|IZZI|TELEVISA|CABLE Y COMUNICACION/, 'izzi'],
  [/AXTEL/, 'Axtel'],
  [/MAXCOM/, 'Maxcom'],
];
export function brandOf(razon) {
  const r = norm(razon).replace(/_/g, ' ');
  for (const [re, name] of BRANDS) if (re.test(r) || re.test(String(razon).toUpperCase())) return name;
  return null;
}
export function tipoOf(mod) {
  const m = String(mod || '').toUpperCase();
  if (/FIJO/.test(m)) return 'Fijo';
  if (/CPP|MPP|MOVIL/.test(m)) return 'Celular';
  return mod || '';
}
