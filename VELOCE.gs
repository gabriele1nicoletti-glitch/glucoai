// VELOCE.gs — GlucoAI
// Google concede agli script automatici circa 90 minuti al giorno. Qui si risparmia in due modi:
// 1) giro completo ogni 30 minuti, di notte ogni ora (prima ogni 15). L'allarme ipo non c'entra: gira ogni 5 minuti in LIVE.gs;
// 2) glicemie e boli di oltre 2 giorni fa restano in memoria e si riscaricano una volta al giorno, dopo le 3.
const VELOCE = { GIORNO: 25, NOTTE: 55, FRESCHI: 2, PEZZO: 90000, ORE: 6 };
const VELOCE_CAMPI = { cgm: ['t', 'v'], boli: ['ms', 'id', 'eventType', 'enteredBy', 'carbs', 'insulin', 'rate', 'duration', 'notes'] };
const VELOCE_INIZIO_ = Date.now();

// Avviato a mano gira sempre; dall'attivatore solo se è passato abbastanza tempo dall'ultimo giro riuscito
function giroDovuto_(e) {
if (!(e && e.triggerUid)) return true;
const h = Number(Utilities.formatDate(new Date(), 'Europe/Rome', 'H'));
const ultimo = Number(PropertiesService.getScriptProperties().getProperty('ULTIMO_GIRO') || 0);
return Date.now() - ultimo >= (h < 6 ? VELOCE.NOTTE : VELOCE.GIORNO) * 60000;
}
function giroFatto_() { PropertiesService.getScriptProperties().setProperty('ULTIMO_GIRO', String(VELOCE_INIZIO_)); }

// Dice da quando scaricare (da) e poi unisce i dati nuovi a quelli in memoria. Se la memoria manca si scarica tutto, come prima
function archivio_(nome, sinceMs, nowMs) {
const cache = CacheService.getScriptCache(), campi = VELOCE_CAMPI[nome], tempo = campi[0], base = 'ARCH1_' + nome;
const giorno = Utilities.formatDate(new Date(nowMs - 3 * 3600000), 'Europe/Rome', 'yyyy-MM-dd');
let A = null;
try {
const t = JSON.parse(cache.get(base) || 'null');
if (t && t.g === giorno && t.fine < nowMs) {
const k = Array.from({ length: t.n }, (_, i) => base + '_' + i), p = cache.getAll(k), testo = k.map(x => p[x] || '').join('');
if (testo.length === t.l) {
A = { fine: t.fine, righe: veloceApri_(testo, campi) };
p[base] = JSON.stringify(t);
cache.putAll(p, VELOCE.ORE * 3600);
}
}
} catch (err) { A = null; Logger.log('Memoria ' + nome + ': ' + err); }
const da = A ? A.fine : sinceMs;
return { da: da, unisci: function (nuovi) {
if (A) return A.righe.filter(r => r[tempo] >= sinceMs && r[tempo] < da).concat(nuovi.filter(r => r[tempo] >= da));
try {
const fine = nowMs - VELOCE.FRESCHI * 86400000, testo = veloceChiudi_(nuovi.filter(r => r[tempo] < fine), campi), p = {};
let n = 0;
for (let i = 0; i < testo.length; i += VELOCE.PEZZO) p[base + '_' + n++] = testo.slice(i, i + VELOCE.PEZZO);
p[base] = JSON.stringify({ g: giorno, fine: fine, n: n, l: testo.length });
cache.putAll(p, VELOCE.ORE * 3600);
} catch (err) { Logger.log('Memoria ' + nome + ' non salvata: ' + err); }
return nuovi;
} };
}
// Una colonna per campo e tempi scritti come differenze: compresso pesa molto meno
function veloceChiudi_(righe, campi) {
let prec = 0;
const col = campi.map((c, i) => righe.map(r => { if (i) return r[c]; const d = r[c] - prec; prec = r[c]; return d; }));
return Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(col))).getBytes());
}
function veloceApri_(testo, campi) {
const col = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(testo), 'application/x-gzip')).getDataAsString('UTF-8'));
let prec = 0;
return col[0].map((d, i) => { const o = {}; prec += d; campi.forEach((c, k) => { o[c] = k ? col[k][i] : prec; }); return o; });
}
// FINE
