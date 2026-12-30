// Moduli, file personale, aggiornamento, installazione e avvio.
/* ---- Moduli ---- */
// Ogni modulo restituisce un errore da mostrare, oppure null e i dati cambiati
function modulo(id, fa) {
  const f = $(id), p = f.querySelector('.esito');
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const g = f.elements.giorno.value, prima = JSON.stringify(S), male = !DATA.test(g) || g > giorno() ? 'Controlla il giorno.' : fa(f.elements, g);
    if (male) return esito(p, male, true);
    if (!scrivi()) return esito(p, 'Non salvato: la memoria del telefono è piena.', true);
    f.querySelectorAll('input[type=text]').forEach((i) => { i.value = ''; });
    document.activeElement.blur(); ridisegna(); esito(p, 'Salvato.', false, prima);
  });
}
$('#campi-misura').append(...Object.keys(MISURE).map((k) => { const i = el('input'); Object.assign(i, {type: 'text', inputMode: 'decimal', name: k}); return el('label', '', `${MISURE[k][0]}, ${MISURE[k][1]}`, i); }));
modulo('#f-misura', (c, g) => {
  const m = {}, sis = numero(c.sis.value), dia = numero(c.dia.value);
  for (const k of Object.keys(MISURE)) { const x = numero(c[k].value), [nome, , [min, max]] = MISURE[k]; if (x === null) continue; if (!(x >= min && x <= max)) return `${nome}: il valore non torna, controllalo.`; m[k] = x; }
  if (sis === null && dia === null && !Object.keys(m).length) return 'Scrivi almeno una misura.';
  if ((sis !== null || dia !== null) && !(sis >= 70 && sis <= 250 && dia >= 35 && dia <= 150 && sis > dia)) return 'Servono massima e minima insieme, con valori credibili.';
  S.misure[g] = {...S.misure[g], ...m, ...(sis !== null ? {sis, dia} : {})};
  if (sis !== null && g > (S.controlli.pressione || '')) S.controlli.pressione = g;
  return null;
});
modulo('#f-esame', (c, g) => {
  const k = c.esame.value, v = numero(c.valore.value), [min, max] = ES[k][4];
  if (v === null) return 'Scrivi il valore.';
  if (!(v >= min && v <= max)) return `Valore non credibile per ${ES[k][0]} in ${ES[k][1]}: controlla l'unità.`;
  mettiEsame(k, g, v);
  const c2 = {hba1c: 'glicata', ldl: 'lipidi', tsh: 'tiroide'}[k]; if (c2 && g > (S.controlli[c2] || '')) S.controlli[c2] = g;
  return null;
});
modulo('#f-seduta', (c, g) => {
  const m = numero(c.minuti.value), cosa = c.cosa.value;
  if (!(m >= 5 && m <= 1440)) return 'Scrivi i minuti, almeno 5.';
  if (sedute().some((x) => !x.mano && x.cosa === cosa && x.quando.slice(0, 10) === g)) return `Una seduta di ${cosa.toLowerCase()} di quel giorno è già arrivata da Garmin.`;
  S.sedute[`${g} mano ${cosa}`] = {quando: g + ' 12:00', cosa, minuti: m, battito: null, massimo: null, cardio: null, mano: true};
  return null;
});
const unitaEsame = () => { const k = $('#s-esame').value; $('#f-esame').elements.valore.placeholder = ES[k][1]; };
$('#s-esame').append(...Object.keys(ES).map((k) => { const o = el('option', '', `${ES[k][0]} (${ES[k][1]})`); o.value = k; return o; }));
$('#s-esame').onchange = unitaEsame; unitaEsame();

$('#visita').onclick = async () => {
  const text = riassunto(), p = $('#visita-esito');
  try { if (navigator.share) await navigator.share({title: 'Riassunto per la visita', text}); else { await navigator.clipboard.writeText(text); esito(p, 'Copiato: incollalo dove vuoi.'); } }
  catch (e) { if (e.name !== 'AbortError') esito(p, 'Non riesco a condividerlo da qui.', true); }
};
$('#esporta').onclick = async () => {
  const nome = `salute-copia-${giorno()}.json`, blob = new Blob([JSON.stringify({...S, chiave: '', accesso: '', remotoPrec: {}}, null, 1)], {type: 'application/json'}), a = el('a');
  a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  esito($('#dati-esito'), `Salvata nei download: ${nome}`);
};
// File o testo incollato: stessa strada. Il messaggio esce nella scheda aperta
const dove = () => S.caricato ? $(`#${aperta} .dati-esito`) || $('#dati-esito') : $('#b-err');
function ricevi(testo, cosa) {
  const primaVolta = !S.caricato, p = dove(), male = carica(testo);
  if (male) { esito(p, `${cosa} ${male}`, true); return; }
  p.hidden = true; $$('.incollato').forEach((t) => { t.value = ''; t.hidden = true; });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // chiede a Chrome di non cancellare i dati
  if (primaVolta) apri(); else { ridisegna(); esito(p, 'Caricato e unito a quello che c\'era.'); }
}
$$('.file-dati').forEach((i) => i.addEventListener('change', async () => {
  const f = i.files[0]; if (!f) return;
  const cosa = `Il file "${f.name}" (${it(f.size, 0)} byte)`, p = dove();
  try { if (f.size > 5e6 || /^(image|video|audio)\//.test(f.type)) esito(p, `${cosa} non è quello giusto.`, true); else ricevi(await f.text(), cosa); }
  catch { esito(p, `${cosa} non si lascia leggere. Usa "Incolla i dati".`, true); }
  i.value = '';
}));
// Il riquadro compare subito: se Chrome chiede il permesso per gli appunti si può comunque incollare a mano
$$('.incolla').forEach((b) => { b.onclick = async () => {
  const area = b.closest('main, .card').querySelector('.incollato');
  area.hidden = false; area.focus();
  try { const t = await navigator.clipboard.readText(); if (!area.hidden && !area.value && estrai(t)) ricevi(t, 'Il testo'); } catch { /* permesso negato */ }
}; });
$$('.incollato').forEach((t) => t.addEventListener('input', () => { if (t.value.trim()) ricevi(t.value, 'Il testo'); }));

/* ---- Aggiornamento ---- */
let inCorso = false, chiesto = 0;
function scriviOra() { const u = S.agg; $('#agg-ora').textContent = inCorso ? 'Aggiorno…' : u ? (u.slice(0, 10) === giorno() ? '' : gm(u) + ' ') + u.slice(11, 16) : 'Aggiorna'; $('#aggiorna').setAttribute('aria-label', u ? `Dati delle ${u.slice(11, 16)}, aggiorna` : 'Aggiorna'); }
async function aggiorna() {
  if (inCorso || !S.caricato) return;
  inCorso = true; chiesto = Date.now(); scriviOra(); $('#aggiorna').classList.add('gira');
  const a = $('#avviso');
  try { unisci(await chiediDati()); a.hidden = true; ridisegna(); }
  catch { a.textContent = S.agg ? `Garmin e glicemia non raggiungibili: vedi i dati del ${gm(S.agg)} alle ${S.agg.slice(11, 16)}.` : 'Garmin e glicemia non raggiungibili: controlla la rete e tocca Aggiorna.'; a.hidden = false; }
  inCorso = false; $('#aggiorna').classList.remove('gira'); scriviOra();
}
const personali = () => { const prima = S.accesso; return aggiornaPersonali().then(async (n) => { if (n) ridisegna(); if (S.accesso !== prima) { while (inCorso) await new Promise((ok) => setTimeout(ok, 300)); aggiorna(); } }, () => {}); }; // arrivato il codice dello sport: si richiede subito
// Peso e corpo da Garmin: si aggiornano in silenzio, se mancano resta quello che c'era
const corpo = () => chiediCorpo().then((n) => { if (n) ridisegna(); }, (e) => { if (e.message === 'chiave') ridisegna(); });
$('#aggiorna').onclick = () => { aggiorna(); personali(); corpo(); };
let giornoVisto = giorno();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.caricato) return;
  if (giornoVisto !== giorno()) { giornoVisto = giorno(); memo = {}; ridisegna(); }
  if (Date.now() - chiesto > 15 * 60000) { aggiorna(); personali(); corpo(); }
});

/* ---- Installazione ---- */
let invito = null;
const giaInstallata = matchMedia('(display-mode: standalone)').matches;
function mostraInvito() { const si = !!invito && !giaInstallata; $('#installa-card').hidden = !si; $('#benvenuto .installa').hidden = !si; }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invito = e; mostraInvito(); });
window.addEventListener('appinstalled', () => { invito = null; mostraInvito(); });
$$('.installa').filter((b) => b.tagName === 'BUTTON').forEach((b) => { b.onclick = async () => { const i = invito; invito = null; mostraInvito(); if (i) await i.prompt(); }; });
if ('serviceWorker' in navigator) {
  const avevaVersione = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Arrivata una versione nuova: si ricarica da sola, ma non mentre stai scrivendo
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (avevaVersione && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) location.reload(); });
}

/* ---- Avvio ---- */
$$('.nav button').forEach((b) => { b.onclick = () => vai(b.dataset.vai); });
$$('#periodo button').forEach((b) => { b.onclick = () => { giorniVisti = Number(b.dataset.g); $$('#periodo button').forEach((x) => x.setAttribute('aria-pressed', x === b)); daRifare.add('corpo'); disegna(); }; });
$$('#vista button').forEach((b) => { b.onclick = () => { vista = b.dataset.v; $$('#vista button').forEach((x) => x.setAttribute('aria-pressed', x === b)); $$('.vista').forEach((x) => { x.hidden = x.id !== 'v-' + vista; }); daRifare.add('corpo'); disegna(); }; });
// La frase di 5 parole collega ai dati che Claude aggiorna. La parola sola fa entrare senza esami
const tieniDati = () => { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); };
$('#f-parola').onsubmit = async (e) => {
  e.preventDefault(); const c = e.target.elements.parola, b = e.target.querySelector('button'); if (!c.value.trim() || b.disabled) return;
  b.disabled = true; b.textContent = 'Apro…'; const male = (await parolaGiusta(c.value)) ? null : await collega(c.value); b.disabled = false; b.textContent = 'Entra';
  if (male) return esito($('#b-err'), male, true);
  S.caricato = true; scrivi(); c.blur(); tieniDati(); apri();
};
$$('.f-frase').forEach((f) => { f.onsubmit = async (e) => {
  e.preventDefault(); const c = f.elements.frase, b = f.querySelector('button'), p = f.querySelector('.esito'); if (!c.value.trim() || b.disabled) return;
  b.disabled = true; b.textContent = 'Collego…'; const male = await collega(c.value); b.disabled = false; b.textContent = 'Collega';
  if (male) return esito(p, male, true);
  c.value = ''; c.blur(); tieniDati(); ridisegna(); aggiorna();
}; });
let larghezza = innerWidth;
addEventListener('resize', () => { if (innerWidth !== larghezza) { larghezza = innerWidth; ridisegna(); } });
function apri() {
  $('#benvenuto').hidden = S.caricato; $('#app').hidden = !S.caricato;
  if (!S.caricato) return;
  $$('.data-oggi').forEach((i) => { i.value = i.max = giorno(); });
  $('#periodo').hidden = Object.keys(S.giorni).length < 36;
  const chiesta = new URLSearchParams(location.search).get('vai');
  ridisegna(); vai($$('.scheda').some((s) => s.id === chiesta) ? chiesta : 'oggi'); scriviOra(); aggiorna(); personali(); corpo();
}
apri();
