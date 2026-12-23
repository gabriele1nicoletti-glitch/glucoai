// ============================================================================
// GUARDIA
// Ogni 5 minuti controlla che glicemia, Nightscout, allarme ipo e fogli funzionino. Se qualcosa si ferma lo scrive su Telegram:
// un messaggio quando si ferma e uno quando riparte. Segnala anche i dati sospetti della scheda Controllo_Dati. Non tocca CamAPS.
// ============================================================================
const GUARDIA = { GLICEMIA: 20, BOLI: 20, ALLARME: 10, FOGLI: 60, DATI: 30, DALLE: 8, ALLE: 22 };   // minuti; ore per i messaggi non urgenti

// Chiamata da aggiornaLive (LIVE.gs) prima di tutto il resto: se qui qualcosa va storto, LIVE e allarme continuano
function guardia_(now, tz, sgv, tratt) {
try {
const p = PropertiesService.getScriptProperties(), ss = SpreadsheetApp.getActive(), MIN = 60000;
let S = {};
try { S = JSON.parse(p.getProperty('GUARDIA') || '{}') || {}; } catch (e) { /* stato illeggibile: si riparte da zero */ }
S.av = S.av || {};
const ora = t => Utilities.formatDate(new Date(t), tz, 'HH:mm'), h = Number(Utilities.formatDate(new Date(now), tz, 'H')), giorno = h >= GUARDIA.DALLE && h < GUARDIA.ALLE;
const manda = html => { try { return inviaTelegram_(html) === true; } catch (e) { return false; } };
const pulito = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// cosa si vede in questo giro
const ult = (sgv || []).filter(e => e.sgv >= 39 && !/glooko|connect/i.test(String(e.device || ''))).reduce((m, e) => Number(e.date) > m.t ? { t: Number(e.date), v: Number(e.sgv) } : m, { t: 0, v: 0 });
if (ult.t) { S.cgm = ult.t; S.bg = ult.v; }
const sh = ss.getSheetByName('Allarmi'), hud = ss.getSheetByName('HUD_CACHE');
const stato = sh ? String(sh.getRange(1, 7).getDisplayValue()) : '', giro = hud ? String(hud.getRange(1, 4).getDisplayValue()) : '';
if (!sgv && sh) sh.getRange(1, 6, 1, 2).setValues([['Allarme ipo fermo', Utilities.formatDate(new Date(now), tz, 'dd/MM HH:mm') + ' · Nightscout non risponde']]);
if (!S.fogli || (/\| app /.test(giro) && giro !== S.giro)) { S.fogli = now; S.giro = giro; }
S.boli = sgv && !tratt ? S.boli || now : 0;
if (sgv) S.err = /errore:/.test(stato) ? S.err || now : 0;

const durata = ms => { const m = Math.round(ms / MIN); return m < 120 ? m + ' minuti' : Math.floor(m / 60) + ' ore'; }, da = t => durata(now - t);
const attesa = S.torna && now - S.torna < 60 * MIN ? 2 * GUARDIA.GLICEMIA : GUARDIA.GLICEMIA;   // se va e viene, meno messaggi
const casi = [
['glicemia', S.cgm && now - S.cgm >= attesa * MIN, S.cgm, true,
() => '📡 <b>Glicemia ferma da ' + da(S.cgm) + '</b>\nUltima lettura: ' + S.bg + ' alle ' + ora(S.cgm) + '.\nL\'allarme ipo di GlucoAI è fermo: vale CamAPS.\n\n' +
(sgv ? 'Non arrivano letture: controlla sensore, internet del telefono e xDrip. Se hai appena cambiato sensore è normale.' : 'Nightscout non risponde. Se CamAPS vede la glicemia, il problema è del server e non del sensore.'),
t => '✅ <b>Glicemia tornata: ' + S.bg + '</b>\nÈ mancata per ' + durata(S.cgm - t) + '. L\'allarme ipo è di nuovo attivo.'],
['boli', S.boli && now - S.boli >= GUARDIA.BOLI * MIN, S.boli, true,
() => '⚠️ <b>Boli e carbo non si leggono da ' + da(S.boli) + '</b>\nSenza questi dati l\'allarme ipo è fermo: vale CamAPS.',
() => '✅ <b>Boli e carbo di nuovo leggibili</b>\nL\'allarme ipo è di nuovo attivo.'],
['allarme', S.err && now - S.err >= GUARDIA.ALLARME * MIN, S.err, true,
() => '⚠️ <b>L\'allarme ipo ha un errore</b>\n' + pulito((/errore:.*/.exec(stato) || [''])[0]) + '\nVale CamAPS. Manda questo messaggio a Claude.',
() => '✅ <b>Allarme ipo di nuovo a posto</b>'],
['fogli', now - S.fogli >= GUARDIA.FOGLI * MIN, S.fogli, giorno,
() => '⚠️ <b>I fogli non si aggiornano da ' + da(S.fogli) + '</b>\nUltimo giro: ' + pulito(giro) + '\nL\'allarme ipo funziona lo stesso. Manda questo messaggio a Claude.',
() => '✅ <b>I fogli si aggiornano di nuovo</b>']
];
casi.forEach(c => {
if (c[1] && !S.av[c[0]] && c[3]) { if (manda(c[4]())) S.av[c[0]] = c[2]; }
else if (!c[1] && S.av[c[0]] && (c[0] !== 'glicemia' || now - S.cgm < 10 * MIN)) { if (manda(c[5](S.av[c[0]]))) { delete S.av[c[0]]; if (c[0] === 'glicemia') S.torna = now; } }
});
if (giorno && now - (S.cd || 0) >= 14 * MIN) { S.cd = now; guardiaDati_(ss, S, now, manda, pulito); }
p.setProperty('GUARDIA', JSON.stringify(S));
} catch (e) { Logger.log('Guardia: ' + e); }
}

// Dati sospetti nuovi (per esempio 22 g con solo 0,2 U): una volta sola, e solo se restano per mezz'ora
function guardiaDati_(ss, S, now, manda, pulito) {
const cd = ss.getSheetByName('Controllo_Dati');
if (!cd) return;
const R = cd.getRange(5, 1, 30, 6).getDisplayValues().filter(r => /^\d{4}-\d{2}-\d{2}/.test(r[2]) && r[3]), chiave = r => r[2].slice(0, 10) + ' ' + r[3];
if (!S.visti) { S.visti = R.map(chiave); return; }   // al primo avvio quelli già presenti non contano
const att = S.att || {}, resta = {};
R.filter(r => S.visti.indexOf(chiave(r)) < 0).forEach(r => {
const k = chiave(r), t = att[k] || now;
if (now - t >= GUARDIA.DATI * 60000 && manda('🔎 <b>Dato da controllare</b>\n' + r[2].slice(8, 10) + '/' + r[2].slice(5, 7) + ' alle ' + r[2].slice(11, 16) + ' · ' + pulito(r[3]) + '\n' + pulito(r[4]))) S.visti.push(k);
else resta[k] = t;
});
S.att = resta;
S.visti = S.visti.slice(-60);
}
// FINE
