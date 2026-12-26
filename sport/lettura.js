// Lettura dei file e conti. Niente grafica qui, così si può provare da solo.
// Tutto avviene sul dispositivo: nessun dato viene spedito.
const MIN = 60000, BASSA = 70, ALTA = 180, DOPO = 360, PRIMA = 60;

const mediana = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

/* ---------- date ---------- */
// giornoPrima: vero per 31/12/2026, falso per 12/31/2026
function leggiData(testo, giornoPrima = true) {
  const s = String(testo || '').trim();
  if (/^\d{13}$/.test(s)) return Number(s);
  if (/^\d{10}$/.test(s)) return Number(s) * 1000;
  if (/T.*(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s);
  const n = s.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})[ T,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([ap])?/i);
  if (!n) return NaN;
  let [, a, b, c, h, m, sec, ap] = n; a = +a; b = +b; c = +c; h = +h;
  if (ap) h = h % 12 + (/p/i.test(ap) ? 12 : 0);
  const [y, mo, d] = String(n[1]).length === 4 ? [a, b, c] : giornoPrima ? [c, b, a] : [c, a, b];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return NaN;
  return new Date(y < 100 ? 2000 + y : y, mo - 1, d, h, +m, +(sec || 0)).getTime(); // ora del telefono, come nei file dei sensori
}

/* ---------- glicemia ---------- */
function righeCsv(testo) {
  const righe = testo.replace(/^\uFEFF/, '').split(/\r?\n/).filter(r => r.trim());
  const prova = righe.slice(0, 6).join('\n');
  const sep = [';', '\t', ','].sort((a, b) => prova.split(b).length - prova.split(a).length)[0];
  return righe.map(r => {
    const out = []; let v = '', q = false;
    for (const c of r) { if (c === '"') q = !q; else if (c === sep && !q) { out.push(v); v = ''; } else v += c; }
    out.push(v); return out.map(x => x.trim());
  });
}
const COL_ORA = /timestamp|temporale|^data|^date|^time|^ora|orario/i;
const COL_VAL = /gluc|glic|sgv/i, COL_NO = /rate|variazion|trend|strip|strisce|chet|keton|note|insulin/i;

function leggiGlicemia(testo) {
  let grezze = [], mmol = false;
  const t = testo.trim();
  if (t[0] === '[' || t[0] === '{') { // Nightscout
    const j = JSON.parse(t), a = Array.isArray(j) ? j : j.entries || j.result || [];
    grezze = a.map(e => [Number(e.date) || Date.parse(e.dateString), Number(e.sgv)]);
  } else {
    const R = righeCsv(t);
    const i = R.slice(0, 8).findIndex(r => r.some(c => COL_ORA.test(c)) && r.some(c => COL_VAL.test(c) && !COL_NO.test(c)));
    if (i < 0) throw new Error('Non trovo le colonne con data e glicemia');
    const h = R[i], ct = h.findIndex(c => COL_ORA.test(c)), cv = h.map((c, k) => COL_VAL.test(c) && !COL_NO.test(c) ? k : -1).filter(k => k >= 0);
    const ce = h.findIndex(c => /event type|tipo di evento/i.test(c));
    mmol = cv.some(k => /mmol/i.test(h[k]));
    const corpo = R.slice(i + 1);
    let gp = true; // in dubbio, giorno prima del mese
    for (const r of corpo) { const m = (r[ct] || '').match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/); if (!m) continue; if (+m[1] > 12) break; if (+m[2] > 12) { gp = false; break; } }
    for (const r of corpo) {
      if (ce >= 0 && r[ce] && !/egv|glucosio|glucose/i.test(r[ce])) continue;
      const x = cv.map(k => r[k]).find(v => v); if (!x) continue;
      const v = /^(low|basso)/i.test(x) ? 40 : /^(high|alto)/i.test(x) ? 400 : Number(x.replace(',', '.'));
      grezze.push([leggiData(r[ct], gp), /^(low|basso|high|alto)/i.test(x) && mmol ? v / 18 : v]);
    }
  }
  const buone = grezze.filter(([t, v]) => t > 1e12 && v > 0);
  if (!mmol && buone.length > 5 && mediana(buone.map(x => x[1])) < 30) mmol = true;
  return unisciGlicemia([], buone.map(([t, v]) => [t, Math.round(mmol ? v * 18.016 : v)]).filter(([, v]) => v >= 20 && v <= 600));
}
// Una lettura ogni 5 minuti: le nuove vincono sulle vecchie nello stesso momento
function unisciGlicemia(vecchie, nuove) {
  const media = a => { const m = new Map(); for (const [t, v] of a) { const k = Math.round(t / (5 * MIN)); const x = m.get(k) || [0, 0]; x[0] += v; x[1]++; m.set(k, x); } return m; };
  const a = media(vecchie), b = media(nuove);
  for (const [k, x] of b) a.set(k, x);
  return [...a].map(([k, [s, n]]) => [k * 5 * MIN, Math.round(s / n)]).sort((x, y) => x[0] - y[0]);
}

/* ---------- attività ---------- */
const SPORT_FIT = { 1: 'Corsa', 2: 'Bici', 5: 'Nuoto', 10: 'Pesi', 4: 'Palestra', 11: 'Camminata', 12: 'Sci di fondo', 13: 'Sci', 17: 'Escursione', 16: 'Alpinismo', 37: 'Sci', 62: 'Palestra' };
function nomeSport(s) {
  s = String(s || '');
  return /sci.?alp|backcountry|ski ?tour/i.test(s) ? 'Scialpinismo' : /run|cors/i.test(s) ? 'Corsa' : /bik|cycl|rid|bici/i.test(s) ? 'Bici' : /walk|cammin/i.test(s) ? 'Camminata' : /hik|trek|escurs/i.test(s) ? 'Escursione'
    : /strength|weight|pesi|forza/i.test(s) ? 'Pesi' : /swim|nuot/i.test(s) ? 'Nuoto' : /ski/i.test(s) ? 'Sci' : 'Attività';
}
function sfoltisci(p, max = 400) { const k = Math.ceil(p.length / max); return k < 2 ? p : p.filter((_, i) => i % k === 0 || i === p.length - 1); }
function componi(sport, p, inizio, durata) {
  p = p.filter(x => x.t > 1e12).sort((a, b) => a.t - b.t);
  const s = inizio || p[0]?.t, f = durata ? s + durata * 1000 : p[p.length - 1]?.t;
  if (!s || !f || f - s < 2 * MIN) throw new Error('Attività vuota o troppo breve');
  return { id: 'a' + s, sport, inizio: s, fine: f, punti: sfoltisci(p) };
}
function leggiXml(testo) { // GPX e TCX
  const d = new DOMParser().parseFromString(testo, 'text/xml'), tutti = (n, da = d) => [...da.getElementsByTagNameNS('*', n)], uno = (n, da) => tutti(n, da)[0]?.textContent;
  const num = x => x === undefined || x === '' ? undefined : Number(x);
  if (tutti('trkpt').length) return componi(nomeSport(uno('type', tutti('trk')[0]) || uno('name', tutti('trk')[0])),
    tutti('trkpt').map(p => ({ t: Date.parse(uno('time', p)), la: num(p.getAttribute('lat')), lo: num(p.getAttribute('lon')), fc: num(uno('hr', p)) })));
  if (tutti('Trackpoint').length) return componi(nomeSport(tutti('Activity')[0]?.getAttribute('Sport')),
    tutti('Trackpoint').map(p => { const h = tutti('HeartRateBpm', p)[0]; return { t: Date.parse(uno('Time', p)), la: num(uno('LatitudeDegrees', p)), lo: num(uno('LongitudeDegrees', p)), fc: h && num(uno('Value', h)) }; }));
  throw new Error('Nel file non ci sono punti con l\'ora');
}
function leggiFit(buf) {
  const D = new DataView(buf), U = new Uint8Array(buf), testa = U[0], fine = Math.min(testa + D.getUint32(4, true), U.length);
  if (String.fromCharCode(...U.slice(8, 12)) !== '.FIT') throw new Error('Il file FIT non è valido');
  const def = {}, p = []; let i = testa, sport, sotto, inizio, durata, ora = 0;
  const FIT0 = 631065600; // 31/12/1989
  while (i < fine) {
    const h = U[i++], breve = h & 0x80, l = breve ? (h >> 5) & 3 : h & 15;
    if (!breve && h & 0x40) {
      const le = U[i + 1] === 0, g = D.getUint16(i + 2, le), n = U[i + 4]; i += 5;
      const c = []; for (let k = 0; k < n; k++, i += 3) c.push([U[i], U[i + 1], U[i + 2]]);
      let extra = 0; if (h & 0x20) { const m = U[i++]; for (let k = 0; k < m; k++, i += 3) extra += U[i + 1]; }
      def[l] = { le, g, c, extra }; continue;
    }
    const d = def[l]; if (!d) throw new Error('Il file FIT è rovinato');
    const v = {};
    for (const [n, len, tipo] of d.c) {
      const b = tipo & 31; let x;
      if (len === 1) { x = U[i]; if (x === 255) x = undefined; }
      else if (len === 2) { x = b === 3 ? D.getInt16(i, d.le) : D.getUint16(i, d.le); if (x === 65535 || x === 32767 && b === 3) x = undefined; }
      else if (len === 4) { x = b === 5 ? D.getInt32(i, d.le) : D.getUint32(i, d.le); if (x === 4294967295 || x === 2147483647) x = undefined; }
      v[n] = x; i += len;
    }
    i += d.extra;
    if (v[253]) ora = v[253]; else if (breve) { const o = h & 31; ora += (o - (ora & 31) + 32) % 32; }
    if (d.g === 20 && ora) p.push({ t: (ora + FIT0) * 1000, la: v[0] === undefined ? undefined : v[0] * 180 / 2 ** 31, lo: v[1] === undefined ? undefined : v[1] * 180 / 2 ** 31, fc: v[3] });
    if (d.g === 18) { sport ??= v[5]; sotto ??= v[6]; inizio ??= v[2] && (v[2] + FIT0) * 1000; durata ??= v[7] && v[7] / 1000; }
  }
  return componi(sotto === 20 ? 'Pesi' : sotto === 37 ? 'Scialpinismo' : SPORT_FIT[sport] || 'Attività', p, inizio, durata);
}
// Garmin esporta un .zip con dentro il .fit
async function apriZip(buf) {
  const D = new DataView(buf); let e = buf.byteLength - 22;
  while (e >= 0 && D.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Il file zip non è valido');
  const out = []; let c = D.getUint32(e + 16, true);
  for (let k = D.getUint16(e + 10, true); k > 0; k--) {
    const met = D.getUint16(c + 10, true), len = D.getUint32(c + 20, true), nl = D.getUint16(c + 28, true), da = D.getUint32(c + 42, true);
    const nome = new TextDecoder().decode(new Uint8Array(buf, c + 46, nl)), i = da + 30 + D.getUint16(da + 26, true) + D.getUint16(da + 28, true), pezzo = buf.slice(i, i + len);
    if (/\.(fit|gpx|tcx|csv|json)$/i.test(nome)) out.push({ nome, buf: met ? await new Response(new Blob([pezzo]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : pezzo });
    c += 46 + nl + D.getUint16(c + 30, true) + D.getUint16(c + 32, true);
  }
  return out;
}
// Capisce da solo che file è
async function leggiFile(nome, buf) {
  const testa = new Uint8Array(buf.slice(0, 12));
  if (testa[0] === 0x50 && testa[1] === 0x4b) { const r = []; for (const f of await apriZip(buf)) r.push(...await leggiFile(f.nome, f.buf)); if (!r.length) throw new Error('Nello zip non c\'è niente che so leggere'); return r; }
  if (String.fromCharCode(...testa.slice(8, 12)) === '.FIT') return [{ attivita: leggiFit(buf) }];
  const testo = new TextDecoder().decode(buf);
  if (/^\s*(<\?xml|<gpx|<Training)/i.test(testo.replace(/^\uFEFF/, ''))) return [{ attivita: leggiXml(testo) }];
  const g = leggiGlicemia(testo);
  if (!g.length) throw new Error('Nel file non ci sono letture di glicemia');
  return [{ glicemia: g }];
}

/* ---------- conti ---------- */
function fra(G, a, b) { // ricerca veloce nelle letture ordinate
  let lo = 0, hi = G.length; while (lo < hi) { const m = (lo + hi) >> 1; G[m][0] < a ? lo = m + 1 : hi = m; }
  const out = []; for (; lo < G.length && G[lo][0] <= b; lo++) out.push(G[lo]); return out;
}
function valoreA(G, t, max = 10) { // stima tra due letture vicine, mai oltre un buco di 20 minuti
  const v = fra(G, t - 20 * MIN, t + 20 * MIN), a = v.filter(x => x[0] <= t).pop(), b = v.find(x => x[0] >= t);
  if (a && b) return b[0] === a[0] ? a[1] : b[0] - a[0] <= 20 * MIN ? a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) : null;
  const u = a || b; return u && Math.abs(u[0] - t) <= max * MIN ? u[1] : null;
}
const stato = v => v < BASSA ? 'bassa' : v > ALTA ? 'alta' : 'ok';
function riassunto(a, G) {
  const d = fra(G, a.inizio, a.fine), p = fra(G, a.fine, a.fine + DOPO * MIN), attese = (a.fine - a.inizio) / (5 * MIN);
  const r = { durante: d, dopo: p, copertura: attese ? Math.min(1, d.length / attese) : 0, minuti: Math.round((a.fine - a.inizio) / MIN) };
  r.valida = r.copertura >= 0.7;
  if (!r.valida) return r;
  const tr = x => x === null ? null : Math.round(x);
  r.partenza = tr(valoreA(G, a.inizio)); r.arrivo = tr(valoreA(G, a.fine));
  r.cambio = r.partenza === null || r.arrivo === null ? null : r.arrivo - r.partenza;
  r.min = Math.min(...d.map(x => x[1]), r.partenza ?? 999, r.arrivo ?? 999); { const m = d.reduce((x, y) => y[1] < x[1] ? y : x); r.minOra = r.arrivo !== null && r.arrivo < m[1] ? a.fine : m[0]; } r.max = Math.max(...d.map(x => x[1]));
  r.nelRange = Math.round(d.filter(x => stato(x[1]) === 'ok').length / d.length * 100);
  r.dopoValido = p.length >= DOPO / 5 * 0.7;
  if (r.dopoValido) { const m = p.reduce((x, y) => y[1] < x[1] ? y : x); r.minDopo = m[1]; r.minDopoOra = m[0]; r.minDopoMin = Math.round((m[0] - a.fine) / MIN); r.maxDopo = Math.max(...p.map(x => x[1])); }
  return r;
}
function abitudini(attivita, G) {
  const g = {};
  for (const a of attivita) { const r = riassunto(a, G); if (r.valida && r.cambio !== null) (g[a.sport] ??= []).push(r); }
  return Object.entries(g).map(([sport, R]) => { const D = R.filter(r => r.dopoValido); return {
    sport, n: R.length, partenza: Math.round(mediana(R.map(r => r.partenza))), arrivo: Math.round(mediana(R.map(r => r.arrivo))), 
    nDopo: D.length, minDopo: D.length ? Math.round(mediana(D.map(r => r.minDopo))) : null, minDopoMin: D.length ? Math.round(mediana(D.map(r => r.minDopoMin))) : null,
    sottoDopo: D.filter(r => r.minDopo < BASSA).length, sottoDurante: R.filter(r => r.min < BASSA).length }; }).sort((a, b) => b.n - a.n);
}
if (typeof module !== 'undefined') module.exports = { leggiData, leggiGlicemia, unisciGlicemia, leggiFit, leggiFile, riassunto, abitudini, valoreA, fra, mediana, nomeSport, stato };
