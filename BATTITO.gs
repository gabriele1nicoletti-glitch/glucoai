// BATTITO.gs — GlucoAI
// Una seduta segnata "Pesi" può contenere cardio, che sulla glicemia fa un altro effetto. Qui lo si trova in due modi:
// 1) nel battito, minuto per minuto: almeno 3 minuti di fila sopra il 68% del battito massimo (circa 135), 5 contando la salita che li precede;
// 2) nelle attività registrate entro 20 minuti dai pesi. Quelle sotto i 20 minuti (cyclette, AMRAP) entrano nella stessa seduta: prima venivano ignorate.
// Con almeno 20 minuti di cardio il profilo diventa Forza_Cardio e la seduta non fa più media con i pesi puri.
// Il cardio leggero sotto la soglia ha lo stesso battito dei pesi: da solo non si riconosce.
const BATTITO = { QUOTA: 0.68, CUORE: 3, BLOCCO: 5, MIN: 20, VICINO: 20 };
const ATTIVITA_ESCLUSE_ = /yoga|stretch|meditat|breath|relax|mobility|pilates/i;
const PESI_ = /weight|strength|crossfit|gym|workout/i, MACCHINE_ = /run|ride|cycl|ellip|row|stair|swim/i;

// Attività vere in ordine di orario: { a, da, fine, min }
function attivita_(activities) {
return activities.map(a => {
const mov = Number(a.moving_time || a.elapsed_time || 0), da = a.start_date ? Date.parse(a.start_date) : NaN;
return { a: a, da: da, fine: da + Math.max(mov, Number(a.elapsed_time || mov)) * 1000, min: Math.round(mov / 60) };
}).filter(x => !isNaN(x.da) && !ATTIVITA_ESCLUSE_.test(String(x.a.type)) && !ATTIVITA_ESCLUSE_.test(String(x.a.name || ''))).sort((x, y) => x.da - y.da);
}

// Chiamata da syncSportSheet_: le sedute di pesi tornano con orario e durata di tutto il blocco, minuti di cardio e dettaglio.
// Il dettaglio già nel foglio (ultima colonna) evita di riscaricare il battito a ogni giro
function pesiConCardio_(activities, righe, colonna) {
const L = attivita_(activities);
return activities.map(a => {
try {
const S = cardioSeduta_(L, a, (righe.get(String(a.id)) || [])[colonna]);
return S ? Object.assign({}, a, { start_date: new Date(S.da).toISOString(), moving_time: S.min * 60, elapsed_time: (S.fine - S.da) / 1000, cardioMin: S.testo ? S.cardio : '', cardioTesto: S.testo }) : a;
} catch (e) { Logger.log('Battito ' + a.id + ': ' + e); return a; }
});
}

// Quando parte l'attività dopo: da lì in poi un minimo non si può più dare a questa
function prossimaAttivita_(activities, endMs) {
return attivita_(activities).reduce((m, x) => x.da >= endMs && x.min >= 10 ? Math.min(m, x.da) : m, Infinity);
}

// Seduta di pesi con quello che le sta attaccato. prima = testo già nel foglio
function cardioSeduta_(L, a, prima) {
const x = L.find(y => y.a === a);
if (!x || x.min < 20 || !PESI_.test(String(a.type))) return null;
const S = { da: x.da, fine: x.fine, min: x.min, cardio: 0, testo: '' }, V = BATTITO.VICINO * 60000, usate = [x], pezzi = [];
const soglia = Math.round((Number(a.athlete_max_hr) || 198) * BATTITO.QUOTA);
for (let ancora = true; ancora;) {
ancora = false;
L.forEach(y => {
if (usate.includes(y) || y.da - S.fine > V || S.da - y.fine > V || (PESI_.test(String(y.a.type)) && y.min >= 20)) return;
usate.push(y);
if (MACCHINE_.test(String(y.a.type)) || Number(y.a.average_heartrate) >= soglia) S.cardio += y.min;
pezzi.push(' + ' + (y.a.name || y.a.type) + ' ' + y.min + ' min ' + (y.da < x.da ? 'prima' : 'dopo'));
if (y.min < 20) { S.da = Math.min(S.da, y.da); S.fine = Math.max(S.fine, y.fine); S.min += y.min; ancora = true; }   // quelle lunghe hanno già la loro riga
});
}
let dentro = String(prima || '').split(' + ')[0];
if (!dentro) dentro = battitoTesto_(battitoScarica_(a.id), soglia);
(dentro.match(/min \d+-\d+/g) || []).forEach(t => { const n = t.match(/\d+/g).map(Number); S.cardio += n[1] - n[0] + 1; });
S.testo = dentro ? dentro + pezzi.join('') : '';
return S;
}

function battitoScarica_(id) {
const s = fetchJsonSafe_('https://intervals.icu/api/v1/activity/' + id + '/streams.json?types=time,heartrate', { headers: { Authorization: 'Basic ' + Utilities.base64Encode('API_KEY:' + CONFIG.INTERVALS_API_KEY) } });
if (!Array.isArray(s)) return null;   // si riprova al giro dopo
const d = t => (s.find(x => x.type === t) || {}).data || [];
return { t: d('time'), fc: d('heartrate') };
}

// "min 17-22 a 147 bpm", "solo pesi", "battito assente", oppure vuoto se il battito non è arrivato
function battitoTesto_(s, soglia) {
if (!s) return '';
const M = [];
s.t.forEach((sec, i) => { if (s.fc[i] > 30) { const m = Math.floor(sec / 60); (M[m] = M[m] || []).push(s.fc[i]); } });
if (!M.length) return 'battito assente';
const media = Array.from({ length: M.length }, (_, m) => M[m] && M[m].length >= 5 ? M[m].reduce((p, q) => p + q, 0) / M[m].length : 0), out = [];
for (let i = 0, da = -1; i <= media.length; i++) {
if (i < media.length && media[i] >= soglia) { if (da < 0) da = i; continue; }
if (da >= 0 && i - da >= BATTITO.CUORE) {
while (da > 0 && media[da - 1] < media[da] && media[da - 1] >= soglia * 0.8) da--;   // il battito ci mette qualche minuto a salire
if (i - da >= BATTITO.BLOCCO) out.push('min ' + (da + 1) + '-' + i + ' a ' + Math.round(media.slice(da, i).reduce((p, q) => p + q, 0) / (i - da)) + ' bpm');
}
da = -1;
}
return out.join(', ') || 'solo pesi';
}
// FINE
