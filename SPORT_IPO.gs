// ============================================================================
// SPORT DICHIARATO
// Nella scheda Allarmi, cella G2, si scrive "corsa 17:30 45" (tipo, ora di inizio, minuti). Lo scrive Claude dalla chat, oppure a mano.
// Con questo l'allarme sa che sport è, dà i carbo per quello sport e avvisa a fine seduta.
// La cella si svuota da sola quattro ore dopo la fine. Se qui qualcosa va storto, resta l'allarme normale. Mai insulina.
// Fonti: tabella EASD/ISPAD 2025 (carbo sotto 126 mg/dL secondo la freccia, ricontrollo ogni 20-30 min), regola L-17 e storico della scheda Sport.
// ============================================================================
const SPORT_IPO = { PAUSA: 20, CALO: { pesi: 70 }, CALO_ALTRI: 10 };
const SPORT_TIPI_ = [
['pesi', /pesi|palestra|forza/i, /weight/i],
['corsa', /cors|corr|run/i, /run/i],
['bici', /bici|cicl|mtb/i, /ride|cycl/i],
['camminata', /cammin|passegg|trek|escurs/i, /walk|hike/i],
['nuoto', /nuot|piscina/i, /swim/i]
];

// Chiamata da allarmeIpo_: risponde con lo stato se ha gestito lo sport, altrimenti null e prosegue l'allarme normale
function ipoSportGiro_(p, M, cur, x, s, prob, now, tz) {
try {
const S = ipoSportStato_(p, now, tz);
if (!S || now < S.t0 - 600000) return null;
const ora = t => Utilities.formatDate(new Date(t), tz, 'HH:mm'), salva = () => p.setProperty('IPO_SPORT', JSON.stringify(S));
const vel = x[2], nome = S.misto ? 'Pesi e cardio' : S.tipo.charAt(0).toUpperCase() + S.tipo.slice(1), durata = Math.round((S.fine - S.t0) / 60000);
const adesso = 'Adesso ' + cur.v + ' ' + s.freccia + (s.iob >= 1 ? ' · insulina attiva dei boli ' + String(s.iob).replace('.', ',') + ' U' : '');
const manda = (testo, carbo) => {
const ok = ipoInvia_(testo);
p.setProperty('IPO_TELEGRAM', (ok ? 'OK ' : 'NON INVIATO ') + Utilities.formatDate(new Date(now), tz, 'dd/MM HH:mm'));
if (ok) p.setProperty('IPO_ULTIMO', String(now - 25 * 60000));   // l'allarme normale può tornare dopo 20 minuti
SpreadsheetApp.getActive().getSheetByName(IPO.TAB).appendRow([Utilities.formatDate(new Date(now), tz, 'dd/MM HH:mm'), cur.v, s.freccia, Math.round(prob * 100) + '%', carbo, '', ok ? 'sport' : 'sport (Telegram non inviato)']);
return ok;
};

if (now < S.fine) {
if (!S.ini) {
const st = ipoSportStoria_(S.tipo, S.misto);
S.ini = 1; S.tilt = st.tilt;
const c = ipoSportInizio_(S.misto ? 'cardio' : S.tipo, cur.v, vel, st);
manda('🏁 <b>' + nome + ', ' + durata + ' min, fino alle ' + ora(S.fine) + '</b>\n' + adesso + '\n\n' + c.testo, nome + ', inizio: ' + c.carbo);
S.ult = c.carbo === 'niente' ? 0 : now;
salva();
return nome + ' fino alle ' + ora(S.fine);
}
// urgente: ipo in arrivo o discesa rapida che in un quarto d'ora porta sotto 126. Altrimenti la tabella: sotto 126 senza risalire
const urge = cur.v < 70 || prob > M.q || (vel <= -2 && cur.v < 180 && cur.v + 15 * vel < 126), min = (now - S.t0) / 60000;
const serve = min >= 5 && (urge || (cur.v < 126 && vel < 0.5 && S.fine - now > 600000));
if (serve && now - (S.ult || 0) >= (urge && !S.urge ? 10 : SPORT_IPO.PAUSA) * 60000) {
const g = cur.v < 70 ? '15-20' : cur.v < 80 || prob > M.q ? '12-20' : ipoCarbo_({ g: M.g, sport: S.tilt || 0 }, vel, s.iob).sport;
if (manda((cur.v < 70 ? '🛑 <b>Fermati: ' : '🏃 <b>Carbo adesso: ') + g + ' g di zuccheri rapidi</b>\n' + adesso + ' · ' + S.tipo + ', minuto ' + Math.round((now - S.t0) / 60000) +
(prob > M.q && cur.v >= 70 ? '\nIpo probabile: ' + Math.round(prob * 100) + '%. Rallenta finché non risale.' : '') + '\nIn CamAPS segnali come trattamento ipo, mai come pasto. Ricontrolla tra 20 minuti.', nome + ': ' + g + ' g')) { S.ult = now; S.urge = urge ? 1 : 0; salva(); }
}
return nome + ' fino alle ' + ora(S.fine);
}

if (!S.fin && now < S.fine + 45 * 60000 && cur.v >= 70) {
const st = ipoSportStoria_(S.tipo, S.misto), f = ipoSportFine_(S.tipo, cur.v, vel, s.iob, M, st) || { carbo: 'niente', testo: '\nNiente carbo adesso.' };
S.fin = 1; salva();
if (f) { manda('🏁 <b>' + nome + ': seduta finita</b>\n' + adesso + '\n' + f.testo + '\nSe hai alzato il target, te lo ricordo più tardi.', nome + ', fine: ' + f.carbo); return nome + ' finita, avviso inviato'; }
}
const tar = sportTarget_(S, cur.v, vel, now, tz);
if (tar) { S.tar = 1; salva(); ipoInvia_('🎯 <b>Rimetti il target</b>\n' + adesso + '\n\n' + tar); }
return null;
} catch (e) { Logger.log('Sport dichiarato: ' + e); return null; }
}

function ipoSportStato_(p, now, tz) {
const cella = SpreadsheetApp.getActive().getSheetByName(IPO.TAB).getRange(2, 7), txt = String(cella.getDisplayValue()).trim();
let S = null;
try { S = JSON.parse(p.getProperty('IPO_SPORT') || 'null'); } catch (e) { /* stato illeggibile: si rilegge la cella */ }
if (!txt) return sportArrivato_(p, now, tz, S);
if (!S || S.txt !== txt) {
const N = ipoSportLeggi_(txt, now, ipoOra_(now, tz));
if (S && S.tipo === N.tipo && Math.abs(S.t0 - N.t0) < 1800000) { N.ini = S.ini; N.ult = S.ult; N.tilt = S.tilt; N.urge = S.urge; }   // stessa seduta, durata corretta
S = N;
p.setProperty('IPO_SPORT', JSON.stringify(S));
}
if (now > S.fine + FINE_SPORT.SCADE * 60000) { cella.setValue(''); p.setProperty('IPO_SPORT', 'null'); return null; }
return S;
}

// ---------- logica pura ----------

// "corsa 17:30 45" -> tipo, inizio, fine. Senza ora parte adesso, senza minuti vale un'ora
function ipoSportLeggi_(txt, now, h) {
const t = SPORT_TIPI_.find(k => k[1].test(txt)), o = /(\d{1,2})[:.](\d{2})/.exec(txt), d = /\d{1,3}/.exec(txt.replace(/\d{1,2}[:.]\d{2}/, ' '));
let t0 = now;
if (o) { let k = Number(o[1]) + Number(o[2]) / 60 - h; if (k < -12) k += 24; if (k > 12) k -= 24; t0 = Math.floor(now / 60000) * 60000 + Math.round(k * 60) * 60000; }
return { txt: txt, tipo: t ? t[0] : 'sport', misto: t && t[0] === 'pesi' && /cardio/i.test(txt) ? 1 : 0, t0: t0, fine: t0 + (d ? Math.min(360, Math.max(10, Number(d[0]))) : 60) * 60000, ini: 0, fin: 0, ult: 0 };
}

// Cosa è successo le altre volte con lo stesso sport: calo dopo la fine, minuto in cui inizia a scendere, carbo troppi o pochi.
// Le sedute all'estero non contano: gli orari non combaciano con la glicemia (Uscita_Pulita vuota).
function ipoSportStoria_(tipo, misto) {
const base = { calo: SPORT_IPO.CALO[tipo] || SPORT_IPO.CALO_ALTRI, n: 0, inv: null, tilt: 0, rimb: [0, 0] };
try {
const v = SpreadsheetApp.getActive().getSheetByName('Sport').getDataRange().getValues(), h = v[0], k = SPORT_TIPI_.find(y => y[0] === tipo);
if (!k) return base;
const num = (r, c) => { const q = r[h.indexOf(c)]; return q === '' || q === undefined || isNaN(Number(String(q).replace(',', '.'))) ? null : Number(String(q).replace(',', '.')); };
const T = v.slice(1).filter(r => k[2].test(r[h.indexOf('Disciplina')]) && /^(SI|NO)$/.test(r[h.indexOf('Uscita_Pulita')])).slice(0, 12);
const P = tipo === 'pesi' ? T.filter(r => (r[h.indexOf('Profilo_Fisiologico')] === 'Forza_Cardio') === !!misto) : T, R = P.length < 3 ? T : P;   // pesi puri e pesi con cardio separati, appena ce ne sono 3
const med = a => { const b = a.filter(q => q !== null).sort((q, w) => q - w); return b.length < 3 ? null : b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2; };
const cali = R.map(r => num(r, 'BG_Fine') === null || num(r, 'Min_Post_Attribuibile') === null || num(r, 'Finestra_Post_min') < 45 ? null : num(r, 'BG_Fine') - num(r, 'Min_Post_Attribuibile'));
const pic = R.map(r => num(r, 'BG_Picco_Post_2h')).filter(q => q !== null);
const calo = med(cali), esiti = R.filter(r => num(r, 'CHO_tot') > 0).map(r => {
const mn = [num(r, 'BG_Min_Durante'), num(r, 'Min_Post_Attribuibile')].filter(q => q !== null), pk = num(r, 'BG_Picco_Post_2h');
return (mn.length && Math.min.apply(null, mn) < 70 ? 1 : 0) - (pk !== null && pk > 180 ? 1 : 0);
});
return { calo: calo === null ? base.calo : Math.max(0, Math.round(calo / 5) * 5), n: calo === null ? 0 : cali.filter(q => q !== null).length, inv: med(R.map(r => num(r, 'Min_Inversione'))), tilt: esiti.reduce((a, b) => a + b, 0) / (esiti.length + 4), rimb: [pic.filter(q => q > 180).length, pic.length] };
} catch (e) { return base; }
}

function ipoSportInizio_(tipo, bg, vel, st) {
const r = (carbo, testo) => ({ carbo: carbo, testo: testo });
if (bg < 70) return r('15-20 g', '<b>Sei sotto 70: non partire.</b> Prendi 15-20 g di zuccheri rapidi e aspetta di essere risalito.');
if (bg > 270) return r('niente', '<b>Sei sopra 270:</b> controlla i chetoni prima di partire.');
if (tipo === 'pesi') return bg < 90 || (bg < 126 && vel <= -1) ? r('10-20 g', '<b>Prendi 10-20 g prima di iniziare.</b>\nTi scrivo se scendi e quando finisci.') : r('niente', 'Niente carbo adesso. Con i pesi il calo arriva soprattutto dopo: ti scrivo quando finisci.');
if (bg < 126) return r('10-20 g', '<b>Prendi 10-20 g prima di iniziare.</b>\nTi scrivo se serve altro.');
return r('niente', 'Niente carbo adesso, ma portali con te.' + (st.inv ? ' Le altre volte hai iniziato a scendere dopo circa ' + Math.round(st.inv) + ' minuti.' : '') + '\nTi scrivo quando servono.');
}

function ipoSportFine_(tipo, bg, vel, iob, M, st) {
const poi = '\nRicontrolla dopo 15, 30 e 45 minuti. Se prima del pasto sei sotto 70, prima risali e poi fai il bolo.';
if (st.calo < 30) {   // corsa e simili: il calo c'è già stato, qui conta non esagerare
if (bg >= 90 || vel >= 0.5) return null;
const g = ipoCarbo_({ g: M.g, sport: 0 }, vel, iob).sport;
return { carbo: g + ' g', testo: '\n<b>Sei basso e non stai risalendo: ' + g + ' g di zuccheri rapidi.</b>' + (st.rimb[1] >= 3 && st.rimb[0] / st.rimb[1] >= 0.5 ? '\nNon di più: le altre volte sei risalito oltre 180 (' + st.rimb[0] + ' su ' + st.rimb[1] + ').' : '') + poi };
}
const atteso = bg - st.calo, serve = atteso < 70 || bg < 90;
const g = Math.min(20, ipoCarbo_(M, vel, iob).riposo + (atteso < 40 && vel > -2 && iob < 2 ? 5 : 0));
return {
carbo: serve ? g + ' g' : 'niente',
testo: 'Dopo ' + (tipo === 'pesi' ? 'i pesi' : 'questo sport') + ' di solito scendi di circa ' + st.calo + (st.n ? ' (ultime ' + st.n + ' sedute)' : '') + (serve ? ': rischi di finire sotto 70.\n\n<b>Prendi circa ' + g + ' g di zuccheri rapidi adesso.</b>' : ', arriveresti intorno a ' + atteso + '.\n\nNiente carbo adesso.') + poi
};
}
// FINE
