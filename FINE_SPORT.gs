// FINE SPORT
// Quando il Garmin carica un'attività, l'avviso di fine seduta parte da solo, anche se non avevi scritto niente in G2.
// Più tardi ricorda di rimettere il target di partenza, se per lo sport lo avevi alzato. Non tocca CamAPS e non parla di insulina.
const FINE_SPORT = { DURATA: 20, CAMMINO: 60, RITARDO: 90, TARGET: 120, RISALITA: 15, LIMITE: 225, SCADE: 240 };   // minuti

// Chiamata da ipoSportStato_ quando la cella G2 è vuota: S è la seduta già riconosciuta, se c'è
function sportArrivato_(p, now, tz, S) {
if (S && (!S.auto || now > S.fine + FINE_SPORT.SCADE * 60000)) { p.setProperty('IPO_SPORT', 'null'); S = null; }
if (ipoOra_(now, tz) < 6) return S;
const g = t => Utilities.formatDate(new Date(t), tz, 'yyyy-MM-dd');
const l = fetchJsonSafe_('https://intervals.icu/api/v1/athlete/' + CONFIG.INTERVALS_ATHLETE_ID + '/activities?oldest=' + g(now - 6 * 3600000) + '&newest=' + g(now + 86400000), { headers: { Authorization: 'Basic ' + Utilities.base64Encode('API_KEY:' + CONFIG.INTERVALS_API_KEY) } });
const a = (l || []).map(x => {
const k = SPORT_TIPI_.find(y => y[2].test(String(x.type || ''))), t0 = Date.parse(x.start_date || '');
return { id: String(x.id), tipo: k ? k[0] : '', t0: t0, fine: t0 + Math.max(Number(x.elapsed_time) || 0, Number(x.moving_time) || 0) * 1000 };
}).filter(x => x.tipo && x.fine - x.t0 >= (x.tipo === 'camminata' ? FINE_SPORT.CAMMINO : FINE_SPORT.DURATA) * 60000 && x.fine <= now + 60000 && now - x.fine <= FINE_SPORT.RITARDO * 60000).sort((x, y) => y.fine - x.fine)[0];
if (!a || a.id === p.getProperty('SPORT_VISTO') || (S && a.fine <= S.fine)) return S;
S = { txt: '', tipo: a.tipo, misto: 0, t0: a.t0, fine: a.fine, ini: 1, fin: 0, ult: 0, auto: 1 };
p.setProperty('SPORT_VISTO', a.id);
p.setProperty('IPO_SPORT', JSON.stringify(S));
return S;
}

// Due ore dopo la fine, se la glicemia è almeno 90 e non scende. Prima, se dopo la corsa sta già risalendo (regola L-23).
// Dopo i pesi la risalita non basta: il 21/12 da 196 si è scesi a 61. Se resta bassa ricorda comunque, più tardi o prima di notte.
function sportTarget_(S, v, vel, now, tz) {
if (S.tar || now < S.fine) return '';
const min = (now - S.fine) / 60000, h = ipoOra_(now, tz), notte = h >= 23 || h < 6;
const risale = S.tipo !== 'pesi' && min >= FINE_SPORT.RISALITA && v >= 140 && vel >= 0.5, calma = v >= 90 && vel > -1;
if (!risale && !(min >= FINE_SPORT.TARGET && (calma || notte || min >= FINE_SPORT.LIMITE))) return '';
return calma ? 'Se per lo sport avevi alzato il target, riportalo a quello di partenza' + sportTargetFoglio_() + '. Se avevi acceso l\'Ease-off, controlla che sia finito.'
: 'Se per lo sport avevi alzato il target, è ancora da rimettere' + sportTargetFoglio_() + '. Adesso però sei basso o in discesa: prima risali.';
}

function sportTargetFoglio_() {
try {
const r = SpreadsheetApp.getActive().getSheetByName('Impostazioni').getRange('A1:B30').getDisplayValues().find(x => /^target auto/i.test(x[0]));
return r && r[1] ? ' (nel foglio è ' + r[1] + ')' : '';
} catch (e) { return ''; }
}
// FINE
