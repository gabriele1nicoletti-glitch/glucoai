// LIVE.gs — GlucoAI
// Ogni 5 minuti scrive nella tab LIVE lo stato del momento, letto direttamente da Nightscout:
// glicemia, trend, delta, ultimi boli e carbo, IOB stimata dai boli, freschezza dei dati Glooko.
// Serve all'assistente per leggere tutto con una sola lettura. Non tocca syncGlucoAI.gs né le altre tab.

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

const sgv = liveNsGet_('/api/v1/entries/sgv.json?count=1000&find%5Bdate%5D%5B%24gte%5D=' + (now - LIVE_CFG.ORE_CGM * 3600e3));
const daIso = new Date(now - LIVE_CFG.ORE_TRATT * 3600e3).toISOString();
const tratt = liveNsGet_('/api/v1/treatments.json?count=500&find%5Bcreated_at%5D%5B%24gte%5D=' + encodeURIComponent(daIso));
if (typeof guardia_ === 'function') guardia_(now, tz, sgv, tratt);
const f = t => t ? Utilities.formatDate(new Date(t), tz, 'dd/MM HH:mm') : '';
const sh = SpreadsheetApp.getActive().getSheetByName(LIVE_CFG.TAB) || SpreadsheetApp.getActive().insertSheet(LIVE_CFG.TAB);

// Nightscout irraggiungibile: tengo gli ultimi dati validi e lo segnalo in riga 18
if (!sgv) {
sh.getRange(18, 1, 1, 3).setValues([['Stato Nightscout', 'NON RAGGIUNGIBILE', 'tentativo ' + f(now) + ' · ' + LIVE_ERRORI_.join(' | ') + ' · i dati sopra sono vecchi']]);
return;
}
allarmeIpoGiro_(now, tz, tratt);

const s = liveCalcola_(sgv, tratt || [], now, LIVE_CFG);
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
['Stato Nightscout', tratt ? 'OK' : 'PARZIALE', tratt ? '' : 'trattamenti non letti: ' + LIVE_ERRORI_.join(' | ')]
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

// ---------- trigger ----------

function installaTriggerLive() {
ScriptApp.getProjectTriggers()
.filter(t => t.getHandlerFunction() === 'aggiornaLive')
.forEach(t => ScriptApp.deleteTrigger(t));
ScriptApp.newTrigger('aggiornaLive').timeBased().everyMinutes(5).create();
aggiornaLive();
}
