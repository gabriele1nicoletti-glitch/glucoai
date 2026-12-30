// Dati e conti di Salute. Qui non si disegna nulla.
// Garmin e glicemia arrivano dallo stesso indirizzo di GlucoAI. Esami, peso, pressione e visite stanno solo sul telefono: mai scriverli in questi file.
const FONTE = 'https://script.google.com/macros/s/AKfycbxmbF5gsfh2SMA7RR8OEIwF68zLtNTeEX9hCkMcVv-qIVhe-mv0zeBq5DD5fyuJpYkPwQ/exec';
const MEMORIA = 'salute_app_v1';
const VUOTO = () => ({app: 'salute', versione: 1, caricato: false, esami: [], misure: {}, controlli: {}, schede: [], sedute: {}, giorni: {}, tir: {}, finestre: {}, agg: '', turni: {}, palestra: [], sportAuto: false, auto: {}, altezza: null, corpoLetto: '', integratori: [], spesa: [], evita: [], piani: [], codice: 0, prese: {}, storico: [], zone: null, muscoli: {}, km: {}, chiave: '', accesso: '', remoto: '', remotoPrec: {}});

let S = VUOTO();
try { S = {...S, ...JSON.parse(localStorage.getItem(MEMORIA) || '{}')}; for (const c of ['bozza', 'programma', 'viste', 'scelte', 'autoDal', 'luogo', 'meteo', 'scelta', 'cannule', 'fermi', 'sensore']) delete S[c]; } catch { /* memoria illeggibile: si riparte vuoti */ }
let memo = {};
function scrivi() { memo = {}; try { localStorage.setItem(MEMORIA, JSON.stringify(S)); return true; } catch { return false; } }

const giorno = (n = 0) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE', {timeZone: 'Europe/Rome'});
const piu = (k, n) => new Date(Date.parse(k + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const vero = (v) => typeof v === 'number' && isFinite(v) && v > 0;
const quantile = (a, p) => { const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * p, k = Math.floor(i); return s[k] + ((s[k + 1] ?? s[k]) - s[k]) * (i - k); };
const media = (a) => a.length ? a.reduce((t, x) => t + x, 0) / a.length : null;

// Nomi delle attività di Intervals
const nomi = {Run: 'Corsa', TrailRun: 'Corsa', VirtualRun: 'Corsa', WeightTraining: 'Pesi', Crossfit: 'CrossFit', Workout: 'Allenamento', Walk: 'Camminata', Hike: 'Escursione', Ride: 'Bici', VirtualRide: 'Bici', EBikeRide: 'E-bike', MountainBikeRide: 'MTB', GravelRide: 'Gravel', Swim: 'Nuoto', OpenWaterSwim: 'Nuoto', Rowing: 'Remo', Soccer: 'Calcio', HighIntensityIntervalTraining: 'HIIT', NordicSki: 'Sci di fondo', BackcountrySki: 'Scialpinismo', AlpineSki: 'Sci', Snowshoe: 'Ciaspole', Snowboard: 'Snowboard', RockClimbing: 'Arrampicata', Elliptical: 'Ellittica', StairStepper: 'Scale', Yoga: 'Yoga'};

/* ---- Dati da Google ---- */
function chiediDati() {
  return new Promise((ok, no) => {
    const nome = 'salute_' + Date.now(), s = document.createElement('script');
    const chiudi = () => { clearTimeout(t); s.remove(); window[nome] = () => {}; }; // una risposta in ritardo non deve dare errore
    const t = setTimeout(() => { chiudi(); no(new Error('tempo')); }, 30000);
    window[nome] = (p) => { chiudi(); if (p && p.analytics && p.intervals) ok(p); else no(new Error('vuoto')); };
    s.onerror = () => { chiudi(); no(new Error('rete')); };
    s.src = `${FONTE}?callback=${nome}&_t=${Date.now()}${S.accesso ? '&sport=' + S.accesso : ''}`; // senza il codice il foglio non manda l'anno di sport
    document.body.append(s);
  });
}
// Il pacchetto copre circa 30 giorni: si unisce a quello già salvato, così la storia si allunga da sola
function unisci(p) {
  const oggi = giorno(), anno = Number(oggi.slice(0, 4)), iv = p.intervals;
  const intera = (mg) => (mg > oggi.slice(5) ? anno - 1 : anno) + '-' + mg; // le serie arrivano senza anno
  const metti = (k, campo, v) => { v = Number(v); if (DATA.test(k) && vero(v)) (S.giorni[k] = S.giorni[k] || {})[campo] = v; };
  for (const [k, v] of Object.entries(iv.sleepByDay || {})) metti(k, 'sonno', v);
  for (const x of iv.hrvSeries || []) metti(intera(x.d), 'hrv', x.v);
  for (const x of iv.rhrSeries || []) metti(intera(x.d), 'battito', x.v);
  for (const x of iv.loadSeries || []) { metti(intera(x.d), 'forma', x.c); metti(intera(x.d), 'fatica', x.a); }
  for (const k of Object.keys(p.analytics)) { const a = p.analytics[k]; S.finestre[k] = {giorni: a.actualDays, tir: a.tir, tbr: a.tbr, cv: a.cv, gmi: a.gmi}; }
  for (const b of (p.analytics['30'] || {}).dailyBars || []) S.tir[intera(b.d.slice(3, 5) + '-' + b.d.slice(0, 2))] = {i: b.i, b: b.b};
  const nuove = (p.recentSport || []).filter((x) => x.dt && x.dur > 0).map((x) => ({quando: x.dt, cosa: nomi[x.disc] || x.disc, minuti: x.dur, battito: x.fc ?? null, massimo: x.fcMax ?? null, cardio: x.cardio ?? null}));
  if (nuove.length) {
    const prima = nuove.reduce((m, x) => x.quando < m ? x.quando : m, nuove[0].quando);
    for (const k of Object.keys(S.sedute)) {
      const v = S.sedute[k];
      if (v.mano ? nuove.some((x) => x.cosa === v.cosa && x.quando.slice(0, 10) === v.quando.slice(0, 10)) : k >= prima) delete S.sedute[k]; // le sedute corrette su Garmin non si doppiano
    }
    for (const x of nuove) S.sedute[x.quando] = x;
  }
  // Un anno di sport letto da Intervals dallo script del foglio: chilometri, tempo nelle zone, esercizi riconosciuti dall'orologio
  if (Array.isArray(p.saluteSport) && p.saluteSport.length) { S.storico = p.saluteSport.map(rigaStorico).filter(Boolean).map((x) => { x[1] = nomi[x[1]] || x[1]; return x; }); S.sportAuto = true; }
  S.agg = p.updatedAt || '';
  scrivi();
}

// [giorno, attività, minuti, km, battito medio, titolo, minuti nelle 7 zone, serie per muscolo]. Gli ultimi due possono mancare
function rigaStorico(x) {
  const n = (v) => typeof v === 'number' && isFinite(v) ? v : null;
  if (!Array.isArray(x) || !DATA.test(String(x[0]).slice(0, 10)) || typeof x[1] !== 'string' || !(x[2] > 0)) return null;
  return [String(x[0]).slice(0, 10), x[1].slice(0, 30), x[2], n(x[3]), n(x[4]), x[5] ? String(x[5]).slice(0, 40) : null, Array.isArray(x[6]) && x[6].length === 7 && x[6].every((v) => n(v) !== null) ? x[6] : null, x[7] && typeof x[7] === 'object' ? Object.fromEntries(Object.entries(x[7]).filter(([q, v]) => GRUPPI[q] && n(v) !== null)) : null];
}

/* ---- Peso e corpo, da Garmin tramite Intervals ---- */
// La chiave è la stessa che si incolla in GlucoAI o in Sport e Glicemia: stesso indirizzo, stessa memoria del telefono. Mai scriverla in questi file
const K_INTERVALS = 'sport_intervals';
const chiaveIntervals = () => { try { return JSON.parse(localStorage.getItem(K_INTERVALS)) || ''; } catch { return ''; } };
async function chiediCorpo() {
  if (!chiaveIntervals()) return false;
  const r = await fetch(`https://intervals.icu/api/v1/athlete/0/wellness?oldest=${giorno(-730)}&newest=${giorno()}`, {headers: {Authorization: 'Basic ' + btoa('API_KEY:' + chiaveIntervals())}, cache: 'no-store'});
  if (r.status === 401 || r.status === 403) { localStorage.removeItem(K_INTERVALS); throw new Error('chiave'); }
  if (!r.ok) throw new Error('rete');
  const auto = {}, d1 = (v) => Math.round(v * 10) / 10;
  for (const x of await r.json()) {
    if (!DATA.test(x.id)) continue;
    const m = {}, g = {}, metti = (o, k, v) => { if (vero(v)) o[k] = d1(v); };
    metti(m, 'peso', x.weight); metti(m, 'grasso', x.bodyFat); metti(m, 'vita', x.abdomen);
    if (vero(x.systolic) && vero(x.diastolic)) { m.sis = x.systolic; m.dia = x.diastolic; }
    if (Object.keys(m).length) auto[x.id] = m;
    metti(g, 'sonno', x.sleepSecs / 3600); metti(g, 'hrv', x.hrv); metti(g, 'battito', x.restingHR); metti(g, 'forma', x.ctl); metti(g, 'fatica', x.atl); metti(g, 'vo2', x.vo2max);
    if (Object.keys(g).length) S.giorni[x.id] = {...g, ...S.giorni[x.id], ...(g.vo2 ? {vo2: g.vo2} : {})};
  }
  S.auto = auto; S.corpoLetto = new Date().toISOString(); return scrivi();
}

/* ---- File personale ---- */
// Trova i dati anche se il testo è stato avvolto in altro: virgolette di codice, una pagina, un altro file JSON
function estrai(testo) {
  const cerca = (o, n) => {
    if (typeof o === 'string') return n < 4 && o.includes('salute') ? leggi(o, n + 1) : null;
    if (!o || typeof o !== 'object' || n > 4) return null;
    if (o.app === 'salute') return o;
    for (const v of Object.values(o)) { const r = cerca(v, n + 1); if (r) return r; }
    return null;
  };
  const leggi = (t, n) => {
    const pulito = t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    for (const x of [t, pulito, pulito.replace(/[“”„]/g, '"').replace(/\u00a0/g, ' ')]) for (const y of [x, x.slice(x.indexOf('{'), x.lastIndexOf('}') + 1)]) { try { const r = cerca(JSON.parse(y), n); if (r) return r; } catch { /* si prova la forma dopo */ } }
    return null;
  };
  return leggi(String(testo), 0);
}
// Unisce i dati a quelli che ci sono già. Restituisce il problema da mostrare, oppure null.
function carica(testo) {
  if (!String(testo).trim()) return 'è vuoto';
  const f = estrai(testo);
  if (!f) return `non contiene i dati di Salute. Comincia con: ${String(testo).trim().slice(0, 60)}`;
  const num = (v) => typeof v === 'number' && isFinite(v), coppie = (o) => Object.entries(o && typeof o === 'object' ? o : {});
  for (const e of Array.isArray(f.esami) ? f.esami : []) if (DATA.test(e.giorno) && ES[e.esame] && num(e.valore)) mettiEsame(e.esame, e.giorno, e.valore, e.nota);
  for (const [k, v] of coppie(f.misure)) if (DATA.test(k)) { const m = {}; for (const c of [...Object.keys(MISURE), 'sis', 'dia']) if (num(v[c])) m[c] = v[c]; S.misure[k] = {...S.misure[k], ...m}; }
  if (num(f.altezza) && f.altezza > 100 && f.altezza < 230) S.altezza = f.altezza;
  for (const [k, v] of coppie(f.controlli)) if (CONTROLLI[k] && DATA.test(v) && v > (S.controlli[k] || '')) S.controlli[k] = v;
  for (const [k, v] of coppie(f.sedute)) if (!S.sedute[k] && v && v.quando && num(v.minuti)) S.sedute[k] = {quando: String(v.quando), cosa: String(v.cosa), minuti: v.minuti, battito: v.battito ?? null, massimo: v.massimo ?? null, cardio: v.cardio ?? null, ...(v.mano ? {mano: true} : {})};
  for (const [k, v] of coppie(f.giorni)) if (DATA.test(k)) S.giorni[k] = {...v, ...S.giorni[k]};
  for (const [k, v] of coppie(f.tir)) if (DATA.test(k) && !S.tir[k]) S.tir[k] = v;
  for (const [k, v] of coppie(f.turni)) if (DATA.test(k) && TURNI[v]) S.turni[k] = v;
  for (const [k, v] of coppie(f.muscoli)) if (DATA.test(k) && v && typeof v === 'object') { const g = Object.entries(Array.isArray(v) ? Object.fromEntries(v.map((q) => [q, 0])) : v).filter(([q, n]) => GRUPPI[q] && num(n)); if (g.length) S.muscoli[k] = Object.fromEntries(g); else delete S.muscoli[k]; }
  for (const [k, v] of coppie(f.km)) if (num(v)) { if (v > 0) S.km[k] = v; else delete S.km[k]; }
  if (/^[0-9a-f]{48}$/.test(f.accesso || '')) S.accesso = f.accesso;
  if (Array.isArray(f.storico) && f.storico.length && !S.sportAuto) S.storico = f.storico.map(rigaStorico).filter(Boolean);
  if (f.zone && num(f.zone.soglia) && Array.isArray(f.zone.periodi)) S.zone = {soglia: f.zone.soglia, periodi: f.zone.periodi.filter((p) => p && DATA.test(p.da) && DATA.test(p.a) && Array.isArray(p.minuti) && p.minuti.length === 7 && p.minuti.every(num)).map((p) => ({da: p.da, a: p.a, minuti: p.minuti}))};
  for (const x of Array.isArray(f.palestra) ? f.palestra : []) if (x && DATA.test(x.giorno) && Array.isArray(x.es) && !S.palestra.some((y) => y.id === x.id)) S.palestra.push(x);
  if (Array.isArray(f.schede) && f.schede.length) S.schede = f.schede.filter((x) => ES[x.esame]).map((x) => ({esame: x.esame, testo: String(x.testo || ''), domanda: String(x.domanda || '')}));
  const t = (v, n = 400) => String(v ?? '').slice(0, n), lista = (v) => Array.isArray(v) ? v.filter((x) => x && x.nome) : null, soloNumeri = (v) => Array.isArray(v) ? v.filter(num) : null;
  if (lista(f.integratori)) S.integratori = lista(f.integratori).map((x) => ({id: t(x.id || x.nome, 40), nome: t(x.nome, 60), dose: t(x.dose, 60), quando: t(x.quando, 90), perche: t(x.perche), poi: t(x.poi), giorni: soloNumeri(x.giorni), mesi: soloNumeri(x.mesi)}));
  if (lista(f.spesa)) S.spesa = lista(f.spesa).map((x) => ({nome: t(x.nome, 60), quando: t(x.quando, 90), cosa: t(x.cosa, 700)}));
  if (lista(f.evita)) S.evita = lista(f.evita).map((x) => ({nome: t(x.nome, 60), perche: t(x.perche)}));
  if (lista(f.piani)) S.piani = lista(f.piani).map((x) => ({nome: t(x.nome, 60), nota: t(x.nota, 200), passi: (Array.isArray(x.passi) ? x.passi : []).filter((p) => p && p.cosa).map((p) => ({quando: t(p.quando, 60), cosa: t(p.cosa)}))}));
  S.caricato = true;
  return scrivi() ? null : 'è giusto, ma il telefono non lascia salvare: libera spazio in Chrome e riprova';
}
function mettiEsame(esame, g, valore, nota) { S.esami = S.esami.filter((e) => !(e.esame === esame && e.giorno === g)); S.esami.push({esame, giorno: g, valore, ...(nota ? {nota: String(nota).slice(0, 40)} : {})}); }

// La parola d'ingresso tiene fuori chi passa per caso. Gli esami non sono comunque in questi file
async function parolaGiusta(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t).trim().toLowerCase()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('') === '38bf7da3dff480df74f248a66c3c753ef476cb4f3c9d006424169ba47c19eb0e';
}

/* ---- Dati che Claude aggiorna ---- */
// personali.json è cifrato: AES-256-GCM, con la chiave ricavata dalla frase (PBKDF2, 600.000 giri). Sul telefono resta la chiave, non la frase
const daB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), aB64 = (u) => btoa(String.fromCharCode(...u));
async function scaricaCifrati() { const r = await fetch('personali.json?t=' + Date.now(), {cache: 'no-store'}); if (!r.ok) throw new Error('rete'); return r.json(); }
async function apriCifrati(c, chiave) {
  const k = await crypto.subtle.importKey('raw', daB64(chiave), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: daB64(c.iv)}, k, daB64(c.dati))));
}
const pulisciFrase = (t) => String(t).toLowerCase().replace(/[^a-zàèéìòù]+/g, ' ').trim();
// Prende solo quello che è cambiato dall'ultima volta: le correzioni fatte sul telefono restano
// Aumenta CODICE quando carica() impara un campo nuovo: la versione vecchia lo ha ignorato e va riletto
const CODICE = 13;
function applicaRemoto(f) {
  if (!f || f.app !== 'salute' || (f.aggiornato === S.remoto && S.codice === CODICE)) return false;
  const prima = S.codice === CODICE ? S.remotoPrec || {} : Object.fromEntries(Object.entries(S.remotoPrec || {}).filter(([k]) => !/^(muscoli|km) /.test(k))), ora = {}, nuovo = {...f};
  const diverso = (k, v) => { ora[k] = JSON.stringify(v); return prima[k] !== ora[k]; };
  nuovo.esami = (f.esami || []).filter((e) => diverso(`esame ${e.giorno} ${e.esame}`, e));
  for (const c of ['misure', 'controlli', 'turni', 'muscoli', 'km']) nuovo[c] = Object.fromEntries(Object.entries(f[c] || {}).filter(([k, v]) => diverso(`${c} ${k}`, v)));
  if (carica(JSON.stringify(nuovo))) return false;
  S.remotoPrec = ora; S.remoto = f.aggiornato; S.codice = CODICE; return scrivi();
}
// Restituisce il problema da mostrare, oppure null
async function collega(frase) {
  let c; try { c = await scaricaCifrati(); } catch { return 'Non riesco a scaricare i dati: controlla la rete e riprova.'; }
  try {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pulisciFrase(frase)), 'PBKDF2', false, ['deriveBits']);
    const chiave = aB64(new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: daB64(c.sale), iterations: c.giri}, base, 256)));
    const f = await apriCifrati(c, chiave); S.chiave = chiave; S.remoto = ''; applicaRemoto(f); return null;
  } catch { return 'La frase non è giusta: controlla le 5 parole nella chat con Claude.'; }
}
async function aggiornaPersonali() { if (!S.chiave) return false; return applicaRemoto(await apriCifrati(await scaricaCifrati(), S.chiave)); }

/* ---- Integratori ---- */
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'], MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const daPrendere = (k) => { const d = new Date(k + 'T12:00:00Z'); return S.integratori.filter((x) => (!x.giorni || x.giorni.includes(d.getUTCDay())) && (!x.mesi || x.mesi.includes(d.getUTCMonth() + 1))); };
const presi = (k) => S.prese[k] || [];
function segnaPreso(id) { const k = giorno(), l = presi(k); S.prese[k] = l.includes(id) ? l.filter((x) => x !== id) : [...l, id]; for (const g of Object.keys(S.prese)) if (g < giorno(-120)) delete S.prese[g]; scrivi(); }
const ogniQuanto = (x) => [x.giorni ? x.giorni.map((g) => GIORNI[g]).join(' e ') : 'ogni giorno', x.mesi ? `da ${MESI[x.mesi[0] - 1]} a ${MESI[x.mesi.at(-1) - 1]}` : ''].filter(Boolean).join(', ');

/* ---- Tabelle ---- */
// nome, unità, riferimento scritto, è dentro?, valori credibili
const ES = {
  hba1c: ['Glicata', 'mmol/mol', 'sotto 53', (v) => v < 53, [20, 180]], ldl: ['LDL', 'mg/dL', 'sotto 70, o 55 se il rischio è molto alto', (v) => v < 70, [10, 400]],
  apob: ['ApoB', 'mg/dL', 'sotto 80', (v) => v < 80, [20, 300]], hdl: ['HDL', 'mg/dL', 'sopra 40', (v) => v > 40, [10, 150]], trig: ['Trigliceridi', 'mg/dL', 'sotto 150', (v) => v < 150, [20, 2000]], col: ['Colesterolo totale', 'mg/dL', 'conta di più LDL', null, [50, 500]], apoa1: ['ApoA1', 'mg/dL', 'sopra 120', (v) => v > 120, [40, 300]],
  egfr: ['Filtrato renale (eGFR)', 'mL/min', 'da 90 in su', (v) => v >= 90, [5, 160]], acr: ['Albumina nelle urine (ACR)', 'mg/g', 'sotto 30', (v) => v < 30, [0, 5000]], cistatina: ['Cistatina C', 'mg/L', 'circa 0,6–1,0', (v) => v >= 0.6 && v <= 1, [0.3, 8]],
  alt: ['ALT', 'U/L', 'fino a circa 41', (v) => v <= 41, [3, 2000]], ast: ['AST', 'U/L', 'fino a circa 40', (v) => v <= 40, [3, 2000]], ggt: ['GGT', 'U/L', 'fino a circa 60', (v) => v <= 60, [3, 2000]], ck: ['CK', 'U/L', 'sale dopo i pesi', null, [10, 50000]],
  glicemia: ['Glicemia a digiuno', 'mg/dL', '80–130 col diabete', (v) => v >= 80 && v <= 130, [30, 600]], tsh: ['TSH', 'mU/L', 'circa 0,4–4', (v) => v >= 0.4 && v <= 4, [0.01, 100]],
  b12: ['Vitamina B12', 'pg/mL', 'circa 200–900', (v) => v >= 200 && v <= 900, [50, 3000]], folati: ['Folati', 'ng/mL', 'sopra 4', (v) => v > 4, [0.5, 50]], omocisteina: ['Omocisteina', 'µmol/L', 'sotto 15', (v) => v < 15, [1, 150]], ferritina: ['Ferritina', 'ng/mL', '30–400', (v) => v >= 30 && v <= 400, [1, 5000]], vitd: ['Vitamina D', 'ng/mL', 'sopra 30', (v) => v > 30, [3, 200]],
  hb: ['Emoglobina', 'g/dL', '13–17', (v) => v >= 13 && v <= 17, [4, 22]], ematocrito: ['Ematocrito', '%', '40–50', (v) => v >= 40 && v <= 50, [15, 65]], mcv: ['MCV', 'fL', '80–100', (v) => v >= 80 && v <= 100, [50, 130]],
};
// nome, ogni quanto, mesi
const CONTROLLI = {
  occhi: ['Fondo oculare', 'Ogni 1–2 anni se non c\'è retinopatia. ADA', 24], piede: ['Piede e sensibilità', 'Ogni anno', 12], tiroide: ['Tiroide, TSH', 'Ogni 1–2 anni con il tipo 1', 24],
  glicata: ['Glicata e diabetologo', 'Ogni 6 mesi, 3 se fuori obiettivo', 6], lipidi: ['Colesterolo, reni e urine', 'Ogni anno', 12], pressione: ['Pressione', 'A ogni visita, e a casa ogni 3 mesi', 3],
  influenza: ['Vaccino antinfluenzale', 'Ogni autunno', 12], denti: ['Dentista e igiene', 'Ogni 6–12 mesi', 12],
};

// Misure del corpo: nome, unità, valori credibili
const MISURE = {
  peso: ['Peso', 'kg', [35, 250]], grasso: ['Massa grassa', '%', [3, 60]], vita: ['Vita', 'cm', [50, 180]], fianchi: ['Fianchi', 'cm', [60, 180]], petto: ['Petto', 'cm', [60, 180]], spalle: ['Spalle', 'cm', [80, 180]],
  braccio: ['Braccio', 'cm', [18, 65]], coscia: ['Coscia', 'cm', [35, 100]], polpaccio: ['Polpaccio', 'cm', [22, 65]], collo: ['Collo', 'cm', [28, 60]],
};
const CIRCONFERENZE = ['vita', 'fianchi', 'petto', 'spalle', 'braccio', 'coscia', 'polpaccio', 'collo'];

/* ---- Conti ---- */
const conta = (nome, f) => () => nome in memo ? memo[nome] : (memo[nome] = f());
// Le sedute di Garmin più lo storico di Intervals. Una seduta presente in tutti e due conta una volta: vale quella di Garmin, con i chilometri dell'altra
const sedute = conta('sedute', () => {
  const per = {}, out = [];
  for (const [g, cosa, minuti, km, battito, , zone, muscoli] of S.storico) (per[g + cosa] = per[g + cosa] || []).push({quando: g + ' 12:00', cosa, minuti, battito, massimo: null, cardio: null, km, zone, muscoli, storico: true});
  const prendi = (x, k, scarto) => {
    const l = per[k + x.cosa] || [], y = l.slice().sort((a, b) => Math.abs(a.minuti - x.minuti) - Math.abs(b.minuti - x.minuti))[0];
    if (!y || Math.abs(y.minuti - x.minuti) > scarto) return null;
    l.splice(l.indexOf(y), 1); return y;
  };
  // Prima le durate che combaciano, anche se in viaggio il fuso sposta il giorno; poi quello che resta nello stesso giorno
  const vive = Object.values(S.sedute).map((x) => ({x, y: null, g: x.quando.slice(0, 10), s: Math.max(5, x.minuti * 0.1)}));
  for (const n of [0, -1, 1]) for (const v of vive) v.y = v.y || prendi(v.x, piu(v.g, n), v.s);
  for (const v of vive) v.y = v.y || prendi(v.x, v.g, 9999);
  for (const {x, y} of vive) out.push({...x, km: y ? y.km : null, zone: y ? y.zone : null, muscoli: y ? y.muscoli : null});
  // Chilometri corretti: per inizio esatto oppure per "giorno attività"
  return [...out, ...Object.values(per).flat()].map((x) => ({...x, km: S.km[x.quando] ?? S.km[x.quando.slice(0, 10) + ' ' + x.cosa] ?? x.km})).sort((a, b) => b.quando.localeCompare(a.quando));
});
const fcMassima = conta('fcMassima', () => Math.max(0, ...sedute().map((x) => x.massimo || 0)));

// HRV 35%, sonno 25%, battito 20%, carico 20%, confrontati con i 30 giorni prima. Sotto il 55% dei dati niente punteggio
function recuperoDel(k) {
  const t = S.giorni[k] || {}, prima = [];
  for (let i = 30; i >= 1; i--) prima.push(S.giorni[piu(k, -i)] || {});
  const lim = (v) => Math.max(0, Math.min(100, v)), pS = (x) => lim((x - 4) / 3 * 100);
  const contro = (campo, verso) => {
    const base = prima.map((g) => g[campo]).filter(vero);
    if (!vero(t[campo]) || base.length < 10) return {punti: null, solito: base.length ? quantile(base, 0.5) : null};
    const med = quantile(base, 0.5), sd = Math.max((quantile(base, 0.75) - quantile(base, 0.25)) / 1.349, med * 0.03);
    return {punti: lim(75 + verso * 25 * (t[campo] - med) / sd), solito: med};
  };
  const m7 = media(prima.slice(-6).map((g) => g.sonno).concat(t.sonno).filter(vero)), r = vero(t.forma) && vero(t.fatica) ? t.fatica / t.forma : null;
  const voci = [
    {voce: 'hrv', peso: 35, valore: t.hrv ?? null, ...contro('hrv', 1)},
    {voce: 'sonno', peso: 25, valore: t.sonno ?? null, solito: m7, punti: vero(t.sonno) ? pS(t.sonno) * 0.7 + pS(m7) * 0.3 : null},
    {voce: 'battito', peso: 20, valore: t.battito ?? null, ...contro('battito', -1)},
    {voce: 'carico', peso: 20, valore: r, solito: null, punti: r === null ? null : r < 0.8 ? lim(100 - (0.8 - r) * 100) : r > 1.3 ? lim(100 - (r - 1.3) * 200) : 100},
  ];
  const ok = voci.filter((v) => v.punti !== null), peso = ok.reduce((a, v) => a + v.peso, 0);
  return {giorno: k, voci, punti: peso >= 55 ? Math.round(ok.reduce((a, v) => a + v.punti * v.peso, 0) / peso) : null};
}
// Al mattino presto la notte può non essere arrivata: si mostra ieri, dicendolo
const recupero = conta('recupero', () => {
  const o = recuperoDel(giorno());
  if (o.punti !== null) return {...o, ieri: false, oggi: o};
  const i = recuperoDel(giorno(-1));
  return i.punti !== null ? {...i, ieri: true, oggi: o} : {...o, ieri: false, oggi: o};
});
const serie = conta('serie', () => Object.keys(S.giorni).sort().map((k) => ({giorno: k, ...S.giorni[k], recupero: recuperoDel(k).punti})));

const minutiAerobici = (l) => l.reduce((a, x) => a + (x.cosa === 'Pesi' ? x.cardio || 0 : x.minuti * (fcMassima() && x.battito >= fcMassima() * 0.77 ? 2 : 1)), 0);
// I 7 giorni che finiscono in k. Conta anche la palestra registrata qui, se quel giorno Garmin non ha i pesi
function settimanaAl(k) {
  const da = piu(k, -6), dentro = (g) => g >= da && g <= k, l = sedute().filter((x) => dentro(x.quando.slice(0, 10))), g7 = S.finestre['7'] || {};
  const pesi = l.filter((x) => x.cosa === 'Pesi'), solo = new Set(S.palestra.map((x) => x.giorno).filter((g) => dentro(g) && !pesi.some((x) => x.quando.slice(0, 10) === g)));
  const notti = Object.keys(S.giorni).filter(dentro).map((g) => S.giorni[g].sonno).filter(vero);
  return {aerobico: Math.round(minutiAerobici(l)), forza: pesi.length + solo.size, sonno: notti.length ? Math.round(media(notti) * 10) / 10 : null, tir: g7.tir ?? null, tbr: g7.tbr ?? null};
}
const settimana = conta('settimana', () => settimanaAl(giorno()));

/* ---- Turni ---- */
const TURNI = {M: ['Mattina'], P: ['Pomeriggio'], N: ['Notte'], L: ['Libero']};
const smonto = (k) => S.turni[piu(k, -1)] === 'N';

/* ---- Corsa ---- */
// Cinque zone di corsa dalla soglia (Friel, come su Intervals): 85, 90, 95 e 100%. Restituisce l'ultimo battito delle prime quattro
const limitiZone = () => { const s = S.zone ? S.zone.soglia : Math.round(fcMassima() * 0.91); return [0.85, 0.9, 0.95, 1].map((p) => Math.round(s * p) - 1); };
function corseDa(da) {
  const l = sedute().filter((x) => x.cosa === 'Corsa' && x.quando.slice(0, 10) >= da), lim = limitiZone(), zone = [0, 0, 0, 0, 0], conKm = l.filter((x) => vero(x.km));
  for (const x of l) if (x.battito) { const i = lim.findIndex((v) => x.battito <= v); zone[i < 0 ? 4 : i]++; }
  return {n: l.length, km: conKm.reduce((t, x) => t + x.km, 0), dieci: conKm.filter((x) => x.km >= 9.995).length, lunga: conKm.reduce((a, x) => !a || x.km > a.km ? x : a, null), conKm: conKm.length, zone, lim, senza: l.length - conKm.length, tempi: l.length && l.every((x) => x.zone) ? l.map((x) => ({da: x.quando.slice(0, 10), a: x.quando.slice(0, 10), minuti: x.zone})).reverse() : null};
}
// I minuti misurati in ogni zona, battito per battito: 5, 6 e 7 insieme
const minutiZone = (l) => { const t = [0, 0, 0, 0, 0]; for (const p of l) p.minuti.forEach((m, i) => { t[Math.min(i, 4)] += m; }); return t; };

/* ---- Muscoli ---- */
const GRUPPI = {gambe: 'Gambe', schiena: 'Schiena', petto: 'Petto', spalle: 'Spalle', braccia: 'Braccia', addome: 'Addome'};
// Il muscolo principale di un esercizio, dal nome. L'ordine conta: "leg raise" è addome, "leg curl" gambe, "alzate laterali" spalle
const QUALE = [['addome', /addom|plank|crunch|sbarra|captain|hanging|leg raise|sit.?up|core/], ['gambe', /squat|stacc|affond|\bleg\b|press[ae]? .*gamb|pressa|polpacc|glute|hip|calf/], ['spalle', /military|alzate|spall|face pull|shoulder|lento avanti/], ['schiena', /trazion|remator|pulley|\blat\b|pull.?down|pull.?up|\brow|schiena/], ['petto', /panca|chest|croci|petto|distension|\bdip|push.?up|piegament/], ['braccia', /curl|tricip|bicip|french|push.?down|bracci/]];
const gruppoDi = (nome) => { const n = String(nome).toLowerCase(), q = QUALE.find((x) => x[1].test(n)); return q ? q[0] : null; };
// L'orologio indovina l'esercizio dal polso e qualche serie la sbaglia: un muscolo conta da 3 serie in su
const sicuri = (m) => { const l = Object.entries(m), v = l.filter((x) => x[1] >= 3); return Object.fromEntries(v.length ? v : l); };
// Per ogni giorno di pesi: muscoli e serie. Valgono gli esercizi letti dal Garmin, o quello che hai detto tu
const giorniPesi = conta('giorniPesi', () => {
  const G = {}, d = (k) => G[k] = G[k] || {sedute: 0, minuti: 0, muscoli: {}, fonte: ''}, somma = (g, o, f) => { for (const q of Object.keys(o)) if (GRUPPI[q]) { g.muscoli[q] = (g.muscoli[q] || 0) + o[q]; g.fonte = f; } };
  for (const x of sedute()) if (x.cosa === 'Pesi') { const g = d(x.quando.slice(0, 10)); g.sedute++; g.minuti += x.minuti; if (x.muscoli) somma(g, sicuri(x.muscoli), 'garmin'); }
  for (const x of S.palestra) { const g = d(x.giorno); if (!g.sedute) { g.sedute = 1; g.minuti = x.minuti; } if (!g.fonte) { const o = {}; for (const e of x.es) { const q = gruppoDi(e.nome); if (q) o[q] = (o[q] || 0) + e.serie.length; } somma(g, o, 'app'); } }
  for (const k of Object.keys(S.muscoli)) { const g = d(k); if (!g.sedute) g.sedute = 1; g.muscoli = {}; somma(g, Array.isArray(S.muscoli[k]) ? Object.fromEntries(S.muscoli[k].map((q) => [q, 0])) : S.muscoli[k], 'mano'); } // quello che dici tu vince sull'orologio
  return G;
});
function muscoliDa(da) {
  const G = giorniPesi(), K = Object.keys(G).filter((k) => k >= da && k <= giorno()).sort(), per = Object.fromEntries(Object.keys(GRUPPI).map((q) => [q, {volte: 0, serie: 0, ultima: null}]));
  for (const k of K) for (const q of Object.keys(G[k].muscoli)) { per[q].volte++; per[q].serie += G[k].muscoli[q]; per[q].ultima = k; }
  return {sedute: K.reduce((t, k) => t + G[k].sedute, 0), minuti: K.reduce((t, k) => t + G[k].minuti, 0), per, vuoti: K.filter((k) => !G[k].fonte), orologio: K.filter((k) => G[k].fonte === 'garmin').length};
}
const lun = (k) => piu(k, -((new Date(k + 'T12:00:00Z').getUTCDay() + 6) % 7)); // il lunedì di quella settimana
const perSettimana = conta('perSettimana', () => {
  const questa = lun(giorno());
  const out = [5, 4, 3, 2, 1, 0].map((i) => ({da: piu(questa, -7 * i), aerobico: 0, pesi: 0}));
  for (const x of sedute()) { const r = out.find((o) => o.da === lun(x.quando.slice(0, 10))); if (r) r[x.cosa === 'Pesi' ? 'pesi' : 'aerobico'] += x.minuti; }
  return out;
});
const incroci = conta('incroci', () => {
  const da = giorno(-90), G = Object.keys(S.tir).filter((k) => k < giorno() && k >= da), sonno = (k) => (S.giorni[k] || {}).sonno, fatti = {};
  for (const x of sedute()) { const g = fatti[x.quando.slice(0, 10)] = fatti[x.quando.slice(0, 10)] || {}; g[x.cosa === 'Pesi' ? 'pesi' : 'aero'] = true; }
  const f = (k) => fatti[k] || {}, m = (nome, ok) => { const l = G.filter(ok); return {nome, n: l.length, tir: media(l.map((k) => S.tir[k].i)), tbr: media(l.map((k) => S.tir[k].b))}; };
  return [m('Dormito 7 ore o più', (k) => sonno(k) >= 7), m('Dormito meno di 7 ore', (k) => sonno(k) > 0 && sonno(k) < 7), m('Giorni di pesi', (k) => f(k).pesi), m('Solo aerobico', (k) => !f(k).pesi && f(k).aero), m('Smonto notte', smonto), m('Senza sport', (k) => !f(k).pesi && !f(k).aero)].filter((x) => x.n);
});
// Per ogni esame tutti i valori, dal più recente
const esami = conta('esami', () => { const per = {}; for (const e of S.esami.slice().sort((a, b) => b.giorno.localeCompare(a.giorno))) (per[e.esame] = per[e.esame] || []).push(e); return per; });
// Settimane piene: 150 minuti di aerobico e 2 volte pesi. Quella in corso conta solo quando è già piena
const piene = conta('piene', () => {
  const inizio = sedute().at(-1), prima = inizio && lun(inizio.quando.slice(0, 10)); let n = 0, k = lun(giorno());
  const ok = (l) => { const w = settimanaAl(piu(l, 6)); return w.aerobico >= 150 && w.forza >= 2; };
  const corrente = ok(k); if (corrente) n++;
  for (k = piu(k, -7); prima && k >= prima && ok(k); k = piu(k, -7)) n++;
  return {fila: n, corrente};
});
// I migliori valori salvati finora: [nome, valore, quando]
const record = conta('record', () => {
  const G = Object.keys(S.giorni).sort(), r = [], meglio = (l, f) => l.length ? l.reduce((a, b) => f(b) > f(a) ? b : a) : null;
  const h = meglio(G.filter((k) => vero(S.giorni[k].hrv)), (k) => S.giorni[k].hrv), b = meglio(G.filter((k) => vero(S.giorni[k].battito)), (k) => -S.giorni[k].battito), s = meglio(G.filter((k) => vero(S.giorni[k].sonno)), (k) => S.giorni[k].sonno);
  const l = sedute().filter((x) => x.cosa !== 'Pesi'), lunga = meglio(l, (x) => x.minuti), corsa = meglio(l.filter((x) => x.cosa === 'Corsa' && vero(x.km)), (x) => x.km) || meglio(l.filter((x) => x.cosa === 'Corsa'), (x) => x.minuti);
  const g = meglio(Object.keys(S.tir).filter((k) => k < giorno()), (k) => S.tir[k].i);
  if (lunga) r.push([`Uscita più lunga, ${lunga.cosa.toLowerCase()}`, `${lunga.minuti} min`, lunga.quando.slice(0, 10)]);
  if (corsa) r.push(['Corsa più lunga', vero(corsa.km) ? `${corsa.km.toLocaleString('it-IT', {maximumFractionDigits: 1})} km` : `${corsa.minuti} min`, corsa.quando.slice(0, 10)]);
  if (h) r.push(['HRV più alta', `${Math.round(S.giorni[h].hrv)} ms`, h]);
  if (b) r.push(['Battito a riposo più basso', `${Math.round(S.giorni[b].battito)} bpm`, b]);
  if (s) r.push(['Notte più lunga', `${S.giorni[s].sonno.toLocaleString('it-IT', {maximumFractionDigits: 1})} ore`, s]);
  if (g) r.push(['Giorno migliore di glicemia', `${Math.round(S.tir[g].i)}% nel range`, g]);
  return r;
});
// Quello che arriva da Garmin più quello scritto o detto a Claude: se lo stesso giorno ci sono tutti e due vale il tuo
const misure = conta('misure', () => [...new Set([...Object.keys(S.auto), ...Object.keys(S.misure)])].sort().map((k) => ({giorno: k, ...S.auto[k], ...S.misure[k]})));
const valoriDi = (c) => misure().filter((m) => vero(m[c])).map((m) => ({k: m.giorno, v: m[c]}));
// Ultimo valore e confronto con circa 30 giorni prima. Medie di 7 giorni, così un giorno strano non pesa; se mancano, vale la misura precedente
function andamentoDi(c) {
  const l = valoriDi(c), u = l.at(-1); if (!u) return null;
  const tra = (a, b) => l.filter((x) => x.k >= piu(u.k, a) && x.k <= piu(u.k, b)), ora = tra(-6, 0), prima = tra(-37, -24), vecchia = l.filter((x) => x.k < piu(u.k, -6)).at(-1) || l.at(-2);
  if (prima.length >= 2 && ora.length >= 2) return {ultimo: u, n: l.length, delta: media(ora.map((x) => x.v)) - media(prima.map((x) => x.v)), da: null};
  return {ultimo: u, n: l.length, delta: vecchia ? u.v - vecchia.v : null, da: vecchia ? vecchia.k : null};
}
function scadenza(k) {
  const ult = S.controlli[k];
  if (!ult) return {stato: 'muto', testo: 'Data da inserire', ordine: 1};
  const gl = k === 'glicata' && (esami().hba1c || [])[0], p = new Date(ult + 'T12:00:00Z');
  p.setUTCMonth(p.getUTCMonth() + (gl && gl.valore >= 53 ? 3 : CONTROLLI[k][2])); // glicata fuori obiettivo: ogni 3 mesi
  const mesi = Math.round((p - Date.now()) / 2629800000), q = Math.abs(mesi), quanto = q >= 24 ? `${Math.floor(q / 12)} anni` : q >= 12 ? '1 anno' : q === 1 ? '1 mese' : q === 0 ? 'meno di un mese' : `${q} mesi`;
  return p < Date.now() ? {stato: 'bad', testo: `In ritardo di ${quanto}`, ordine: 100 + q} : {stato: mesi <= 1 ? 'warn' : 'ok', testo: `Prossimo tra ${quanto}`, ordine: -mesi};
}
