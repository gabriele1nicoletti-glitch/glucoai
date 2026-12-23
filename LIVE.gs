// LIVE.gs — GlucoAI
// Ogni 5 minuti scrive nella tab LIVE lo stato del momento, letto direttamente da Nightscout:
// glicemia, trend, delta, ultimi boli e carbo, IOB stimata dai boli, freschezza dei dati Glooko.
// Versione 3.0 (23/12/2026): aggiunto l'allarme ipo prevista, che scrive nella tab Allarmi e avvisa su Telegram.

const LIVE_CFG = {
NS: 'https://34.30.169.26.sslip.io',   // stesso indirizzo usato dall'app
TAB: 'LIVE',
ORE_CGM: 3,          // curva CGM scritta sotto
ORE_TRATT: 8,        // finestra trattamenti
DIA_MIN: 180,        // durata insulina impostata in CamAPS
BATTITO_MAX_MIN: 45  // se l'ultimo dato arrivato da Glooko (CGM o trattamento) è più vecchio, boli e carbo possono mancare
};

let LIVE_ERRORI_ = [];

function aggiornaLive() {
const tz = Session.getScriptTimeZone();
const now = Date.now();
LIVE_ERRORI_ = [];

const sgv = liveNsGet_('/api/v1/entries/sgv.json?count=1000&find%5Bdate%5D%5B%24gte%5D=' + (now - 6.5 * 3600e3));
const daIso = new Date(now - LIVE_CFG.ORE_TRATT * 3600e3).toISOString();
const tratt = liveNsGet_('/api/v1/treatments.json?count=500&find%5Bcreated_at%5D%5B%24gte%5D=' + encodeURIComponent(daIso));

const f = t => t ? Utilities.formatDate(new Date(t), tz, 'dd/MM HH:mm') : '';
const sh = SpreadsheetApp.getActive().getSheetByName(LIVE_CFG.TAB) || SpreadsheetApp.getActive().insertSheet(LIVE_CFG.TAB);

// Nightscout irraggiungibile: tengo gli ultimi dati validi e lo segnalo in riga 18
if (!sgv) {
sh.getRange(18, 1, 1, 3).setValues([['Stato Nightscout', 'NON RAGGIUNGIBILE', 'tentativo ' + f(now) + ' · ' + LIVE_ERRORI_.join(' | ') + ' · i dati sopra sono vecchi']]);
return;
}

const s = liveCalcola_(sgv, tratt || [], now, LIVE_CFG);
const allarme = tratt ? allarmeIpo_(sgv, s, now, tz) : ['', 'fermo: boli non letti'];
sh.clearContents();

const riepilogo = [
['Campo', 'Valore', 'Nota'],
['Aggiornato', f(now), 'ogni 5 min'],
['Glicemia (mg/dL)', s.bg ?? '', s.bg == null ? 'nessuna lettura xDrip' : ''],
['Ora lettura', f(s.bgT), s.bgEtaMin != null ? s.bgEtaMin + ' min fa' : ''],
['Trend', s.freccia, s.direction || ''],
['Delta 5 min', s.d5 ?? '', ''],
['Delta 15 min', s.d15 ?? '', ''],
['Velocità (mg/dL/min)', s.vel ?? '', 'regressione ultimi 12 min'],
['Proiezione 30 min', s.proj30 ?? '', 'lineare, solo indicativa'],
['Ultimo bolo (U)', s.ultBolo ? s.ultBolo.u : '', s.ultBolo ? f(s.ultBolo.t) + ' · ' + s.ultBolo.tipo : ''],
['Insulina boli ultime 3 h (U)', s.boli3h, ''],
['IOB stimata boli (U)', s.statoIns !== 'IN RITARDO' ? s.iob : '', s.statoIns !== 'IN RITARDO' ? 'come CamAPS: solo boli ricevuti, calo lineare in 3 h' : 'non affidabile: dati insulina in ritardo'],
['Ultimi carbo (g)', s.ultCarbo ? s.ultCarbo.g : '', s.ultCarbo ? f(s.ultCarbo.t) : ''],
['Carbo ultime 3 h (g)', s.carbo3h, ''],
['Ultimo dato da Glooko', f(s.ultInsT), s.insEtaMin != null ? s.insEtaMin + ' min fa' : 'nessuno nelle ultime ' + LIVE_CFG.ORE_TRATT + ' h'],
['Stato dati insulina', s.statoIns, s.statoIns === 'OK' ? 'Glooko aggiornato: boli e basale' : s.statoIns === 'SOLO BOLI' ? 'da FX Watcher, ultimo alle ' + f(s.ultFxT).slice(6) + ': la basale arriva stasera da Glooko' : 'boli recenti potrebbero mancare'],
['Stato CGM', s.statoCgm, ''],
['Stato Nightscout', tratt ? 'OK' : 'PARZIALE', tratt ? '' : 'trattamenti non letti: ' + LIVE_ERRORI_.join(' | ')],
['Allarme ipo (probabilità 30 min)', allarme[0], allarme[1]]
];
sh.getRange(1, 1, riepilogo.length, 3).setValues(riepilogo);

const curva = [['Ora', 'BG']].concat(s.curva.map(e => [f(e.t).slice(6), e.v]));
sh.getRange(1, 5, curva.length, 2).setValues(curva);

const tr = [['Ora', 'Tipo', 'U', 'g']].concat(s.eventi.map(e => [f(e.t), e.tipo, e.u ?? '', e.g ?? '']));
sh.getRange(1, 8, tr.length, 4).setValues(tr);
}

// ---------- logica pura (testabile) ----------

const LIVE_FRECCE_ = { DoubleUp: '⇈', SingleUp: '↑', FortyFiveUp: '↗', Flat: '→', FortyFiveDown: '↘', SingleDown: '↓', DoubleDown: '⇊' };

function liveCalcola_(sgv, tratt, now, cfg) {
const daGlooko = e => /glooko|connect/i.test(String(e.device || ''));
const glookoCgmT = sgv.filter(daGlooko).reduce((m, e) => Math.max(m, Number(e.date) || 0), 0) || null;
const cgm = sgv
.filter(e => e.sgv && !daGlooko(e))
.map(e => ({ t: Number(e.date), v: Number(e.sgv), dir: e.direction }))
.sort((a, b) => b.t - a.t);

const cur = cgm[0];
const vicino = min => cur && cgm.find(e => Math.abs((cur.t - e.t) / 60000 - min) <= 2.5);
const p5 = vicino(5), p15 = vicino(15);

// pendenza per regressione lineare sugli ultimi 12 minuti
let vel = null;
if (cur) {
const pts = cgm.filter(e => cur.t - e.t <= 12 * 60000);
if (pts.length >= 3) {
const xs = pts.map(e => (e.t - cur.t) / 60000), ys = pts.map(e => e.v);
const mx = liveMedia_(xs), my = liveMedia_(ys);
const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
if (den) vel = Math.round(num / den * 10) / 10;
}
}

const evTutti = tratt.map(e => ({
t: Date.parse(e.created_at || e.timestamp),
fx: /fx-?watcher/i.test(e.enteredBy || ''),
glooko: /connect/i.test(e.enteredBy || ''),
tipo: e.eventType || '',
u: Number(e.insulin) > 0 ? Number(e.insulin) : null,
g: Number(e.carbs) > 0 ? Number(e.carbs) : null
})).filter(e => !isNaN(e.t) && e.t <= now + 5 * 60000).sort((a, b) => b.t - a.t);

// Stessa regola di syncGlucoAI: FX Watcher vale solo finché Glooko non copre lo stesso periodo, così stasera nulla si conta due volte
const daG = evTutti.filter(e => e.glooko);
const fineGlooko = daG.length ? daG[0].t : 0;
const ev = evTutti.filter(e => !e.fx || (e.t > fineGlooko && !daG.some(g => Math.abs(g.t - e.t) <= 5 * 60000 && ((e.u && g.u === e.u) || (e.g && g.g === e.g)))));

const boli = liveDedup_(ev.filter(e => e.u), 'u');
const carbo = liveDedup_(ev.filter(e => e.g), 'g');
const h3 = now - 3 * 3600e3;
const ultInsT = Math.max(glookoCgmT || 0, fineGlooko) || null;   // solo Glooko: FX Watcher non porta la basale
const ultFxT = (evTutti.find(e => e.fx && (e.u || e.g)) || {}).t || null;
const insEtaMin = ultInsT ? Math.round((now - ultInsT) / 60000) : null;
const statoIns = insEtaMin != null && insEtaMin <= cfg.BATTITO_MAX_MIN ? 'OK' : ultFxT ? 'SOLO BOLI' : 'IN RITARDO';

const iob = boli.reduce((a, b) => a + b.u * Math.max(0, 1 - Math.max(0, now - b.t) / 60000 / cfg.DIA_MIN), 0);
const bgEtaMin = cur ? Math.round((now - cur.t) / 60000) : null;

return {
bg: cur ? cur.v : null,
bgT: cur ? cur.t : null,
bgEtaMin,
direction: cur ? cur.dir : '',
freccia: cur ? (LIVE_FRECCE_[cur.dir] || '') : '',
d5: cur && p5 ? cur.v - p5.v : null,
d15: cur && p15 ? cur.v - p15.v : null,
vel,
proj30: cur && vel != null && bgEtaMin <= 10 ? Math.round(cur.v + vel * (30 + bgEtaMin)) : null,
ultBolo: boli[0] ? { u: boli[0].u, t: boli[0].t, tipo: boli[0].tipo } : null,
boli3h: liveRound1_(boli.filter(b => b.t >= h3).reduce((a, b) => a + b.u, 0)),
iob: liveRound1_(iob),
ultCarbo: carbo[0] ? { g: carbo[0].g, t: carbo[0].t } : null,
carbo3h: Math.round(carbo.filter(c => c.t >= h3).reduce((a, c) => a + c.g, 0)),
ultInsT, insEtaMin, statoIns, ultFxT,
statoCgm: bgEtaMin == null ? 'NESSUN DATO' : bgEtaMin <= 12 ? 'OK' : 'VECCHIO (' + bgEtaMin + ' min)',
curva: cgm.filter(e => now - e.t <= cfg.ORE_CGM * 3600e3).reverse(),
eventi: ev.filter(e => e.u || e.g)
};
}

// Stesso bolo o carbo caricato due volte dal ponte (entro 2 min, stesso valore): conta una volta
function liveDedup_(arr, k) {
return arr.filter((e, i) => !arr.slice(0, i).some(p => p[k] === e[k] && Math.abs(p.t - e.t) <= 120000));
}

const liveMedia_ = a => a.reduce((x, y) => x + y, 0) / a.length;
const liveRound1_ = x => Math.round(x * 10) / 10;

// Non lancia mai: su errore di rete o HTTP restituisce null e annota il motivo
function liveNsGet_(path) {
try {
const r = UrlFetchApp.fetch(LIVE_CFG.NS + path, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
if (r.getResponseCode() !== 200) { LIVE_ERRORI_.push('HTTP ' + r.getResponseCode()); return null; }
return JSON.parse(r.getContentText());
} catch (e) {
LIVE_ERRORI_.push(String(e && e.message || e).slice(0, 80));
return null;
}
}

// ============================================================================
// ALLARME IPO PREVISTA
// Ogni 5 minuti stima la probabilità di scendere sotto 70 entro 30 minuti e, se supera la soglia, avvisa su Telegram.
// Si riallena da solo la domenica sui dati degli ultimi 45 giorni. Non tocca CamAPS e non propone mai insulina.
// ============================================================================
const IPO = {
TAB: 'Allarmi', PAUSA: 45, GIORNI: 45,
// Versione di partenza, 23/12/2026: 22 giorni di curva, 54 ipo
W: [0.26547,-0.0039152,-0.017968,-0.1368,0.31569,-0.16863,-0.078093,-0.076267,-0.0050268,0.0029834,-0.0036976,-0.011239,0.044449,0.0025192,0.0042883,-0.0037138,-0.0055064,0.54362,-0.54888,-0.21382,0.095148,0.34623,-0.02263,-0.0016833,0.0013526,3.818,0.028714,-0.00095036,0.026176,-0.0026934],
Q: 0.55, G: 10, SPORT: 0   // soglia; grammi a riposo; correzione sport da -1 (meno) a +1 (più)
};

function allarmeIpo_(sgv, s, now, tz) {
const p = PropertiesService.getScriptProperties();
try {
const cgm = sgv.filter(e => e.sgv >= 39 && !/glooko|connect/i.test(String(e.device || ''))).map(e => ({ t: Number(e.date), v: Number(e.sgv) })).sort((a, b) => a.t - b.t);
const boli = liveDedup_(s.eventi.filter(e => e.u), 'u'), carbo = liveDedup_(s.eventi.filter(e => e.g), 'g');
const f = t => Utilities.formatDate(new Date(t), tz, 'dd/MM HH:mm');
if (p.getProperty('IPO_PROVA') !== '3.0') {
p.setProperty('IPO_TELEGRAM', (ipoInvia_('✅ <b>Allarme ipo acceso</b>\nQuesto è un messaggio di prova: se lo leggi, gli avvisi arrivano. Tieni sempre accesi anche gli allarmi di CamAPS.') ? 'OK ' : 'NON INVIATO ') + f(now));
p.setProperty('IPO_PROVA', '3.0');
}
ipoChiudi_(p, cgm, carbo, now);
ipoDomenica_(p, now, tz);

const M = ipoModello_(p), tg = p.getProperty('IPO_TELEGRAM') || '', ult = Number(p.getProperty('IPO_ULTIMO') || 0);
const nota = x => x + ' · avvisa oltre ' + Math.round(M.q * 100) + '% · Telegram ' + tg + (ult ? ' · ultimo avviso ' + f(ult) : '') + (M.del ? ' · allenato il ' + M.del : '');
const cur = cgm[cgm.length - 1];
if (!cur || now - cur.t > 6 * 60000) return ['', nota('fermo: nessuna glicemia recente')];
const x = ipoVariabili_(cgm, cgm.length, now, boli, carbo, ipoOra_(now, tz));
if (!x) return ['', nota('fermo: poche letture')];
const prob = 1 / (1 + Math.exp(-ipoPunti_(M.w, x))), pct = Math.round(prob * 100) + '%';
const sotto = cgm.reduce((m, e) => e.v < 70 ? e.t : m, 0);
if (cur.v < 70 || now - sotto < 15 * 60000) return [pct, nota('già sotto 70 o appena risalito: vale CamAPS')];
if (prob <= M.q || now - ult < IPO.PAUSA * 60000) return [pct, nota('ok')];

const c = ipoCarbo_(M, x[2], s.iob);
const ok = ipoInvia_('⚠️ <b>Ipo probabile entro 30 minuti</b>\n' + cur.v + ' ' + s.freccia + (s.d5 === null ? '' : ' (' + (s.d5 > 0 ? '+' : '') + s.d5 + ' in 5 min)') + ' · probabilità ' + pct +
'\nInsulina attiva dei boli: ' + String(s.iob).replace('.', ',') + ' U\n\n<b>Se CamAPS conferma il calo</b>\n• a riposo: circa ' + c.riposo + ' g di zuccheri rapidi\n• se fai sport: ' + c.sport + ' g\nRicontrolla dopo 15 minuti. Se hai sintomi, dito.');
p.setProperty('IPO_ULTIMO', String(now));
p.setProperty('IPO_TELEGRAM', (ok ? 'OK ' : 'NON INVIATO ') + f(now));
const sh = SpreadsheetApp.getActive().getSheetByName(IPO.TAB) || SpreadsheetApp.getActive().insertSheet(IPO.TAB);
sh.appendRow([f(now), cur.v, s.freccia, pct, 'riposo ' + c.riposo + ' g · sport ' + c.sport + ' g', '', ok ? 'in corso' : 'in corso (Telegram non inviato)']);
const ap = JSON.parse(p.getProperty('IPO_APERTI') || '[]');
ap.push({ r: sh.getLastRow(), t: now });
p.setProperty('IPO_APERTI', JSON.stringify(ap.slice(-6)));
return [pct, nota('AVVISO INVIATO')];
} catch (e) {
return ['', 'errore: ' + String(e && e.message || e).slice(0, 150)];
}
}

function ipoInvia_(html) {
try { return typeof inviaTelegram_ === 'function' && inviaTelegram_(html) === true; } catch (e) { return false; }
}

function ipoModello_(p) {
try {
const m = JSON.parse(p.getProperty('IPO_MODELLO') || 'null');
if (m && m.w && m.w.length === IPO.W.length && m.w.every(isFinite)) return m;
} catch (e) { /* si torna alla versione di partenza */ }
return { w: IPO.W, q: IPO.Q, g: IPO.G, sport: IPO.SPORT };
}

const ipoOra_ = (t, tz) => Number(Utilities.formatDate(new Date(t), tz, 'H')) + Number(Utilities.formatDate(new Date(t), tz, 'm')) / 60;

// Un'ora dopo scrive com'è andata, così si vede se l'allarme funziona davvero
function ipoChiudi_(p, cgm, carbo, now) {
const ap = JSON.parse(p.getProperty('IPO_APERTI') || '[]');
if (!ap.length) return;
const sh = SpreadsheetApp.getActive().getSheetByName(IPO.TAB), resta = [];
ap.forEach(a => {
if (now - a.t < 62 * 60000) { resta.push(a); return; }
if (!sh || String(sh.getRange(a.r, 7).getDisplayValue()).indexOf('in corso') !== 0) return;   // riga spostata o già chiusa
const v = cgm.filter(e => e.t > a.t && e.t <= a.t + 60 * 60000).map(e => e.v);
const g = carbo.filter(c => c.t >= a.t - 5 * 60000 && c.t <= a.t + 40 * 60000).reduce((x, c) => x + c.g, 0);
const min = v.length ? Math.min.apply(null, v) : null;
sh.getRange(a.r, 6, 1, 2).setValues([[min === null ? '' : min, min === null ? 'dati mancanti' : min < 70 ? 'ipo vera' : g ? 'evitata, ' + g + ' g inseriti' : min < 80 ? 'quasi ipo' : 'falso allarme']]);
});
p.setProperty('IPO_APERTI', JSON.stringify(resta));
}

// ---------- calcolo (logica pura) ----------

function ipoRetta_(c, hi, t, min) {
let n = 0, mx = 0, my = 0, i = hi - 1, a = 0, b = 0, r = 0;
for (; i >= 0 && t - c[i].t <= min * 60000; i--) { n++; mx += (c[i].t - t) / 60000; my += c[i].v; }
if (n < 4) return null;
mx /= n; my /= n;
for (let k = hi - 1; k > i; k--) { const x = (c[k].t - t) / 60000 - mx; a += x * (c[k].v - my); b += x * x; }
if (!b) return null;
const m = a / b;
for (let k = hi - 1; k > i; k--) r += Math.pow(c[k].v - my - m * ((c[k].t - t) / 60000 - mx), 2);
return { m: m, q: my - m * mx, s: Math.sqrt(r / n) };
}

// Tutto ciò che si sa all'istante t: livello, velocità su 10-15-25-45 min, proiezioni, ultime ore, insulina, ora del giorno
function ipoVariabili_(c, hi, t, boli, carbo, ora) {
const r15 = ipoRetta_(c, hi, t, 15), r25 = ipoRetta_(c, hi, t, 25);
if (!r15 || !r25) return null;
const a = ipoRetta_(c, hi, t, 10) || r15, z = ipoRetta_(c, hi, t, 45) || r25;
let mx = 0, tm = 0, mn = 999, ip = 0;
for (let i = hi - 1; i >= 0 && t - c[i].t <= 360 * 60000; i--) {
const m = (t - c[i].t) / 60000;
if (m <= 180 && c[i].v > mx) { mx = c[i].v; tm = m; }
if (m <= 120) mn = Math.min(mn, c[i].v);
if (c[i].v < 70) ip = 1;
}
let iob = 0, att = 0, lenta = 0, uU = 0, tB = 360, u4 = 0, c4 = 0;
const e = x => (1 + x / 70) * Math.exp(-x / 70);
boli.forEach(b => {
const m = (t - b.t) / 60000;
if (m < 0 || m > 360) return;
iob += b.u * Math.max(0, 1 - m / 180); lenta += b.u * e(m); att += b.u * (e(m) - e(m + 30));
if (m <= 240) u4 += b.u;
if (b.u >= 0.5 && m < tB) { tB = m; uU = b.u; }
});
carbo.forEach(b => { const m = (t - b.t) / 60000; if (m >= 0 && m <= 240) c4 += b.g; });
const bg = Math.max(39, r15.q), m = Math.min(a.m, r15.m), h = ora / 24 * 2 * Math.PI;
const p10 = bg + 10 * a.m, p20 = bg + 20 * r15.m, m70 = m < -0.1 ? Math.min(120, Math.max(0, (bg - 70) / -m)) : 120;
return [bg, c[hi - 1].v, a.m, r15.m, r25.m, z.m, a.m - r25.m, p10, p20, bg + 30 * r25.m, m70, r15.s, mx, mx - bg, tm, mn, ip,
Math.sin(h), Math.cos(h), iob, att, lenta, uU, tB, c4 > 0 ? u4 / c4 : 0,
Math.max(0, 110 - bg), Math.max(0, 90 - p20), Math.max(0, 80 - p10), 100 / (5 + m70)];
}

const ipoPunti_ = (w, x) => x.reduce((e, v, j) => e + w[j + 1] * v, w[0]);

// Grammi consigliati. A riposo 5-15 g (linea guida per sistemi automatici e regola L-17), +5 se il calo è ripido o c'è molta insulina.
// Nello sport: tabella EASD/ISPAD 2025 secondo la velocità di discesa. Dentro questi limiti il numero si sposta con i risultati personali.
function ipoCarbo_(M, vel, iob) {
const f = vel > -1 ? [3, 6] : vel > -2 ? [6, 9] : vel > -3 ? [9, 12] : [12, 20], t = M.sport || 0, k = (f[1] - f[0]) / 2;
const lo = Math.round(f[0] + Math.max(0, t) * k), hi = Math.round(f[1] + Math.min(0, t) * k);
return { riposo: Math.min(20, M.g + (vel <= -2 || iob >= 2 ? 5 : 0)), sport: lo + '-' + hi };
}

// ---------- apprendimento della domenica ----------

function ipoDomenica_(p, now, tz) {
const oggi = Utilities.formatDate(new Date(now), tz, 'yyyy-MM-dd');
if (Utilities.formatDate(new Date(now), tz, 'u') !== '7' || Number(Utilities.formatDate(new Date(now), tz, 'H')) < 3 || p.getProperty('IPO_APPRESO') === oggi) return;
p.setProperty('IPO_APPRESO', oggi);   // prima di iniziare: se va storto riprova la settimana dopo e resta il modello attuale
const G = 86400000, da = now - IPO.GIORNI * G, urls = [];
for (let a = da; a < now; a += 7 * G) urls.push(LIVE_CFG.NS + '/api/v1/entries/sgv.csv?find%5Bdate%5D%5B%24gte%5D=' + Math.floor(a) + '&find%5Bdate%5D%5B%24lt%5D=' + Math.floor(Math.min(a + 7 * G, now)) + '&find%5Bdevice%5D%5B%24regex%5D=' + encodeURIComponent('^(?!.*(glooko|connect))') + '&count=12000');
const nU = urls.length, dIso = encodeURIComponent(new Date(da).toISOString());
['insulin', 'carbs'].forEach(k => urls.push(LIVE_CFG.NS + '/api/v1/treatments.json?count=6000&find%5Bcreated_at%5D%5B%24gte%5D=' + dIso + '&find%5B' + k + '%5D%5B%24gt%5D=0'));
const ris = UrlFetchApp.fetchAll(urls.map(u => ({ url: u, muteHttpExceptions: true })));
if (ris.some(r => r.getResponseCode() !== 200)) return;
const cgm = [];
ris.slice(0, nU).forEach(r => { const re = /",(\d{12,}),(\d+)/g, x = r.getContentText(); let m; while ((m = re.exec(x))) if (m[2] >= 39) cgm.push({ t: Number(m[1]), v: Number(m[2]) }); });
const tr = [].concat(JSON.parse(ris[nU].getContentText()), JSON.parse(ris[nU + 1].getContentText()));
let sport = [];
try {
const v = SpreadsheetApp.getActive().getSheetByName('Sport').getDataRange().getValues(), i = v[0].indexOf('Data_Ora'), j = v[0].indexOf('Durata_min');
sport = v.slice(1).map(r => ({ t: parseDateMs_(r[i]), d: Number(String(r[j]).replace(',', '.')) || 0 })).filter(x => x.t && x.d);
} catch (e) { /* senza sport restano i valori della linea guida */ }
const gg = t => Utilities.formatDate(new Date(t), tz, 'yyyy-MM-dd'), sfasa = ipoOra_(now, tz) - (now % G) / 3600000;
const N = ipoImpara_(cgm, ipoPulisci_(tr, gg), sport, ipoModello_(p), now, t => ((t % G) / 3600000 + sfasa + 24) % 24);
const sh = SpreadsheetApp.getActive().getSheetByName(IPO.TAB);
if (N.modello) { N.modello.del = Utilities.formatDate(new Date(now), tz, 'dd/MM'); p.setProperty('IPO_MODELLO', JSON.stringify(N.modello)); }
if (sh) sh.appendRow([Utilities.formatDate(new Date(now), tz, 'dd/MM HH:mm'), '', '', '', 'APPRENDIMENTO: ' + N.testo, '', N.modello ? 'aggiornato' : 'tenuto quello di prima']);
}

// Stesse regole di syncGlucoAI: via i doppioni delle vecchie fonti Glooko e FX Watcher dove c'è già Glooko
function ipoPulisci_(tr, gg) {
const vis = {};
let ev = tr.filter(e => !vis[e._id] && (vis[e._id] = 1)).map(e => ({ t: e.mills ? Number(e.mills) : Date.parse(e.created_at), u: Number(e.insulin) || 0, g: Number(e.carbs) || 0, da: String(e.enteredBy || '') })).filter(e => e.t);
const K = ev.filter(e => /connect/i.test(e.da)), giorni = {}, fine = K.reduce((m, e) => Math.max(m, e.t), 0);
K.forEach(e => { giorni[gg(e.t)] = 1; });
ev = ev.filter(e => !/^glooko-(m|vm|termux)$/i.test(e.da) || !giorni[gg(e.t)]).filter(e => !/fx-?watcher/i.test(e.da) || e.t > fine).sort((a, b) => a.t - b.t);
const d = k => { const x = ev.filter(e => e[k] > 0); return x.filter((e, i) => !x.slice(Math.max(0, i - 6), i).some(q => q[k] === e[k] && e.t - q.t <= 180000)); };
return { boli: d('u'), carbo: d('g') };
}

function ipoImpara_(cgm, tr, sport, prima, now, ora) {
const M5 = 300000, G = 86400000;
cgm.sort((a, b) => a.t - b.t);
if (cgm.length < 2000) return { testo: 'poche letture' };
const da = Math.floor(cgm[0].t / M5), n = Math.floor(cgm[cgm.length - 1].t / M5) - da + 1, som = new Float64Array(n), con = new Float64Array(n);
cgm.forEach(e => { const k = Math.floor(e.t / M5) - da; som[k] += e.v; con[k]++; });
const v = Array.from(som, (x, k) => con[k] ? x / con[k] : 0);
// una riga ogni 5 minuti: com'era la situazione e se nei 30 minuti dopo è arrivata l'ipo
const R = [];
let hi = 0, b0 = 0, c0 = 0;
for (let k = 6; k < n; k++) {
const t = (da + k) * M5;
while (hi < cgm.length && cgm[hi].t <= t) hi++;
if (!hi || t - cgm[hi - 1].t > 360000) continue;
while (b0 < tr.boli.length && tr.boli[b0].t < t - 6 * 3600000) b0++;
while (c0 < tr.carbo.length && tr.carbo[c0].t < t - 6 * 3600000) c0++;
const x = ipoVariabili_(cgm, hi, t, tr.boli.slice(b0, b0 + 60), tr.carbo.slice(c0, c0 + 60), ora(t));
const fut = v.slice(k, k + 7).filter(q => q);
if (!x || fut.length < 5) continue;
const mn = Math.min.apply(null, fut), y = mn < 70 ? 1 : 0;
// ipo forse evitata mangiando: non insegna né sì né no
const w = !y && mn < 95 && tr.carbo.slice(c0, c0 + 60).some(b => b.t > t && b.t <= t + 1800000) ? 0 : 1;
const fut60 = v.slice(k, k + 13).filter(q => q);
R.push({ t: t, x: x, y: y, w: w, ult: cgm[hi - 1].v, min60: Math.min.apply(null, fut60), mang: tr.carbo.slice(c0, c0 + 60).some(b => b.t >= t - M5 && b.t <= t + 2400000) });
}
const ipo = R.filter((r, i) => r.y && !(R[i - 1] || {}).y).length, giorni = R.length / 288;
if (giorni < 14 || ipo < 20) return { testo: Math.round(giorni) + ' giorni e ' + ipo + ' cali: troppo pochi' };
const usa = r => r.x[0] < 220, ll = (w, D) => { let s = 0, c = 0; D.forEach(r => { if (!r.w || !usa(r)) return; const q = 1 / (1 + Math.exp(-ipoPunti_(w, r.x))); s -= Math.log((r.y ? q : 1 - q) + 1e-9); c++; }); return c ? s / c : 9; };
// esame: ultima settimana mai vista, contro il modello in uso
const taglio = now - 7 * G, esame = R.filter(r => r.t >= taglio), cand = ipoAllena_(R.filter(r => r.t < taglio && usa(r)));
const e1 = ll(cand, esame), e0 = ll(prima.w, esame);
// grammi: si aggiornano comunque
const C = ipoGrammi_(cgm, tr, sport);
const testoC = ' · carbo a riposo ' + C.g + ' g (' + C.poco + ' volte pochi, ' + C.giusto + ' giusti, ' + C.troppo + ' troppi)';
if (!(e1 <= e0 * 1.02)) return { modello: { w: prima.w, q: prima.q, g: C.g, sport: C.sport }, testo: 'previsione non migliorata (errore ' + e1.toFixed(3) + ' contro ' + e0.toFixed(3) + '), tenuta quella di prima' + testoC };
// soglia: la più bassa che resta entro mezzo falso allarme al giorno, misurata su blocchi mai visti
const blocco = r => Math.floor(r.t / (3 * G)) % 5, P = [];
for (let k = 0; k < 5; k++) { const w = ipoAllena_(R.filter(r => blocco(r) !== k && usa(r))); R.forEach((r, i) => { if (blocco(r) === k) P[i] = 1 / (1 + Math.exp(-ipoPunti_(w, r.x))); }); }
let q = 0.75, falsi = 0;
for (let z = 0.45; z <= 0.751; z += 0.05) { falsi = ipoFalsi_(R, P, z); if (falsi / giorni <= 0.5) { q = Math.round(z * 100) / 100; break; } }
return { modello: { w: ipoAllena_(R.filter(usa)).map(x => Number(x.toPrecision(6))), q: q, g: C.g, sport: C.sport }, testo: Math.round(giorni) + ' giorni, ' + ipo + ' cali sotto 70, errore ' + e1.toFixed(3) + ' contro ' + e0.toFixed(3) + ', soglia ' + Math.round(q * 100) + '%, falsi ' + (falsi / giorni).toFixed(1) + ' al giorno' + testoC };
}

function ipoFalsi_(R, P, z) {
let ult = -1e15, sotto = 0, f = 0;
R.forEach((r, i) => {
if (r.ult < 70) { sotto = r.t; return; }
if (P[i] > z && r.t - ult >= IPO.PAUSA * 60000 && r.t - sotto > 900000) { ult = r.t; if (r.min60 >= 80 && !r.mang) f++; }
});
return f;
}

// Regressione logistica con freno (L2) su variabili standardizzate
function ipoAllena_(D) {
const n = D.length, p = D[0].x.length, mu = new Float64Array(p), sd = new Float64Array(p);
D.forEach(r => { for (let j = 0; j < p; j++) mu[j] += r.x[j] / n; });
D.forEach(r => { for (let j = 0; j < p; j++) sd[j] += Math.pow(r.x[j] - mu[j], 2) / n; });
for (let j = 0; j < p; j++) sd[j] = Math.sqrt(sd[j]) || 1;
const U = D.filter(r => r.w), Z = U.map(r => { const z = new Float64Array(p + 1); z[0] = 1; for (let j = 0; j < p; j++) z[j + 1] = (r.x[j] - mu[j]) / sd[j]; return z; });
let w = new Float64Array(p + 1);
for (let it = 0; it < 12; it++) {
const H = [], g = new Float64Array(p + 1);
for (let a = 0; a <= p; a++) { H.push(new Float64Array(p + 1)); H[a][a] = a ? 20 : 1e-6; g[a] = a ? -20 * w[a] : 0; }
Z.forEach((z, i) => {
let e = 0;
for (let j = 0; j <= p; j++) e += z[j] * w[j];
const q = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, e)))), s = Math.max(1e-6, q * (1 - q));
for (let a = 0; a <= p; a++) { g[a] += z[a] * (U[i].y - q); const sa = s * z[a], Ha = H[a]; for (let b = 0; b <= a; b++) Ha[b] += sa * z[b]; }
});
for (let a = 0; a <= p; a++) for (let b = 0; b < a; b++) H[b][a] = H[a][b];
for (let i = 0; i <= p; i++) {
let k = i;
for (let j = i; j <= p; j++) if (Math.abs(H[j][i]) > Math.abs(H[k][i])) k = j;
const h = H[i]; H[i] = H[k]; H[k] = h; const y = g[i]; g[i] = g[k]; g[k] = y;
for (let j = i + 1; j <= p; j++) { const f = H[j][i] / H[i][i]; for (let c = i; c <= p; c++) H[j][c] -= f * H[i][c]; g[j] -= f * g[i]; }
}
let mossa = 0;
for (let i = p; i >= 0; i--) { let s = g[i]; for (let k = i + 1; k <= p; k++) s -= H[i][k] * g[k]; g[i] = s / H[i][i]; w[i] += g[i]; mossa = Math.max(mossa, Math.abs(g[i])); }
if (mossa < 1e-4) break;
}
const o = [w[0]];
for (let j = 0; j < p; j++) { o[j + 1] = w[j + 1] / sd[j]; o[0] -= o[j + 1] * mu[j]; }
return o;
}

// Carbo senza bolo presi sotto 100: dopo 20-60 min ancora sotto 70 = pochi, oltre 180 entro 2 ore = troppi.
// Sceglie i grammi (5-15) che avrebbero sbagliato meno; con pochi casi resta vicino a 10.
function ipoGrammi_(cgm, tr, sport) {
const tra = (a, b) => cgm.filter(e => e.t >= a && e.t <= b).map(e => e.v), ev = [];
tr.carbo.forEach(c => {
if (tr.boli.some(b => b.u >= 0.3 && Math.abs(b.t - c.t) <= 600000)) return;
const u = ev[ev.length - 1];
if (u && c.t - u.t <= 1200000) { u.g += c.g; return; }
ev.push({ t: c.t, g: c.g });
});
const E = ev.map(e => {
const pre = tra(e.t - 600000, e.t + 60000);
if (!pre.length || pre[pre.length - 1] >= 100 || tr.boli.some(b => b.u >= 0.3 && b.t > e.t && b.t <= e.t + 5400000)) return null;
const d1 = tra(e.t + 1200000, e.t + 3600000), d2 = tra(e.t, e.t + 7200000);
if (d1.length < 5) return null;
return { g: e.g, r: Math.min.apply(null, d1) < 70 ? 1 : Math.max.apply(null, d2) > 180 ? -1 : 0, sp: sport.some(s => e.t >= s.t - 600000 && e.t <= s.t + s.d * 60000) };
}).filter(e => e);
const rip = E.filter(e => !e.sp), sp = E.filter(e => e.sp), somma = a => a.reduce((x, e) => x + e.r, 0);
let best = 1e9, g = 10;
for (let k = 5; k <= 15; k++) {
const c = rip.reduce((x, e) => x + (e.r > 0 ? (k <= e.g ? 1 : 0) : e.r < 0 ? (k >= e.g ? 1 : 0) : Math.min(1, Math.abs(k - e.g) / 10)), 0) + 3 * Math.pow((k - 10) / 5, 2);
if (c < best - 1e-9) { best = c; g = k; }
}
return { g: g, sport: Math.round(somma(sp) / (sp.length + 4) * 100) / 100, poco: rip.filter(e => e.r > 0).length, giusto: rip.filter(e => !e.r).length, troppo: rip.filter(e => e.r < 0).length, nSport: sp.length };
}

// ---------- trigger ----------

function installaTriggerLive() {
ScriptApp.getProjectTriggers()
.filter(t => t.getHandlerFunction() === 'aggiornaLive')
.forEach(t => ScriptApp.deleteTrigger(t));
ScriptApp.newTrigger('aggiornaLive').timeBased().everyMinutes(5).create();
aggiornaLive();
}
