// v8.20: datos de pago (CLABE, tarjeta, cuenta, nombre, banco, concepto) → botones de copiar.
// Mismo detector que en los bots de tienda y de grupos.

const LIMPIA = (s) => String(s || '').replace(/[*_~`]/g, '').replace(/[​-‏⁠️]/g, '').trim();
const ETIQUETAS = [
  [/\bclabe\b/i, '📋 CLABE', 'num'],
  [/\b(tarjeta|card|n[uú]m(ero)?\.? de tarjeta)\b/i, '📋 Tarjeta', 'num'],
  [/\b(cuenta|no\.? de cuenta|n[uú]mero de cuenta)\b/i, '📋 Cuenta', 'num'],
  [/\b(beneficiario|titular|a nombre de|nombre)\b/i, '📋 Nombre', 'txt'],
  [/\b(banco|instituci[oó]n( financiera)?|entidad)\b/i, '📋 Banco', 'txt'],
  [/\b(concepto|referencia)\b/i, '📋 Concepto', 'txt'],
];

/**
 * Busca datos de pago en un texto (CLABE, tarjeta, cuenta, nombre, banco, concepto) y los regresa listos para
 * botones de copiar. Solo si hay una CLABE, tarjeta o cuenta (para no poner botones en cualquier mensaje).
 */
export function datosCopiables(text, max = 4) {
  const lines = String(text || '').split('\n').map(LIMPIA);
  const out = [];
  const seen = new Set();
  const add = (label, value) => {
    if (!value || seen.has(label) || out.some((o) => o.value === value)) return;
    seen.add(label); out.push({ label, value });
  };
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^[^\p{L}\d]*([\p{L} .]{3,40}?)\s*:\s*(.*)$/u);
    if (!m) continue;
    const et = ETIQUETAS.find(([re]) => re.test(m[1]));
    if (!et) continue;
    let val = m[2].trim();
    if (!val) { const next = lines.slice(i + 1).find((l) => l.trim()); val = next ? next.trim() : ''; }
    if (et[2] === 'num') {
      const d = val.replace(/[\s-]/g, '');
      if (/^\d{10,20}$/.test(d)) add(et[1], d);
    } else if (val.length >= 2 && val.length <= 60 && !/^https?:/i.test(val)) add(et[1], val.replace(/^[^\p{L}\d]+/u, ''));
  }
  // Números sueltos sin etiqueta: 18 dígitos = CLABE · 16 = tarjeta
  const flat = lines.join(' ');
  for (const mm of flat.matchAll(/(?<!\d)(\d[\d -]{14,24}\d)(?!\d)/g)) {
    const d = mm[1].replace(/[\s-]/g, '');
    if (d.length === 18) add('📋 CLABE', d);
    else if (d.length === 16) add('📋 Tarjeta', d);
  }
  if (!out.some((o) => ['📋 CLABE', '📋 Tarjeta', '📋 Cuenta'].includes(o.label))) return [];
  const order = ['📋 CLABE', '📋 Tarjeta', '📋 Cuenta', '📋 Nombre', '📋 Banco', '📋 Concepto'];
  return out.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)).slice(0, max);
}

