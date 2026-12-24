// Palestra: tre sedute a rotazione, carichi che salgono da soli, timer del riposo. Tutto resta sul telefono.
// esercizio: [nome, serie, ripetizioni da, a, salto di carico in kg, riposo in secondi, tipo]. tipo: kg, zav (corpo libero con zavorra), sec (secondi)
const SEDUTE = {
  gambe: ['Gambe', [['Squat', 4, 6, 8, 5, 150, 'kg'], ['Stacco rumeno', 3, 8, 10, 5, 120, 'kg'], ['Affondi bulgari, per gamba', 3, 8, 10, 2, 90, 'kg'], ['Leg curl', 3, 10, 12, 2.5, 75, 'kg'], ['Polpacci', 3, 12, 15, 5, 60, 'kg'], ['Gambe alla sbarra', 3, 10, 15, 0, 60, 'zav']]],
  schiena: ['Schiena e bicipiti', [['Trazioni zavorrate', 4, 6, 8, 2.5, 150, 'zav'], ['Rematore su panca inclinata', 3, 8, 10, 2, 105, 'kg'], ['Pulley basso', 3, 10, 12, 2.5, 90, 'kg'], ['Face pull', 3, 12, 15, 2.5, 60, 'kg'], ['Curl con manubri', 3, 10, 12, 1, 60, 'kg'], ['Captain\'s chair', 3, 12, 15, 0, 60, 'zav']]],
  spalle: ['Spalle e tricipiti', [['Military press', 4, 6, 8, 2.5, 150, 'kg'], ['Panca inclinata con manubri', 3, 8, 10, 2, 105, 'kg'], ['Alzate laterali', 4, 12, 15, 1, 60, 'kg'], ['Alzate posteriori', 3, 12, 15, 1, 60, 'kg'], ['Tricipiti al cavo', 3, 10, 12, 2.5, 60, 'kg'], ['Plank', 3, 45, 60, 0, 60, 'sec']]],
};
const programma = (t) => (S.programma && S.programma[t]) || SEDUTE[t][1];
const fattePalestra = () => S.palestra.slice().sort((a, b) => b.id - a.id);
const ultimaVolta = (nome) => { for (const x of fattePalestra()) { const e = x.es.find((y) => y.nome === nome); if (e) return {giorno: x.giorno, serie: e.serie}; } return null; };
const forzaStimata = (s) => s.kg * (1 + Math.min(s.rip, 12) / 30); // formula di Epley, oltre 12 ripetizioni non è affidabile
const quantoVale = (tipo, s) => tipo === 'kg' ? forzaStimata(s) : tipo === 'zav' ? s.kg + s.rip / 100 : s.rip; // per i record

// La seduta ferma da più tempo. Se nelle ultime 24 ore c'è stato aerobico lungo, le gambe aspettano
function sedutaGiusta(k = giorno()) {
  const g = muscoliDa('2000-01-01').per, u = (...q) => q.map((x) => g[x].ultima || '').sort().at(-1), quando = (t) => [(fattePalestra().find((x) => x.tipo === t) || {giorno: ''}).giorno, t === 'spalle' ? u('spalle', 'petto') : u(t)].sort().at(-1), l = Object.keys(SEDUTE).sort((a, b) => quando(a).localeCompare(quando(b)));
  const lungo = sedute().some((x) => x.cosa !== 'Pesi' && x.minuti >= 40 && x.quando.slice(0, 10) >= piu(k, -1));
  return l[0] === 'gambe' && lungo ? l[1] : l[0];
}
// Doppia progressione: prima le ripetizioni, poi il carico
function consiglia([nome, n, da, a, salto, , tipo]) {
  const u = ultimaVolta(nome);
  if (!u) return {kg: tipo === 'kg' ? null : 0, rip: da, testo: tipo === 'sec' ? `Tieni ${da} secondi` : tipo === 'zav' ? 'Prima volta: comincia senza zavorra' : 'Prima volta: un carico che ti lascia 1–2 ripetizioni di margine'};
  const kg = Math.max(...u.serie.map((s) => s.kg)), top = u.serie.filter((s) => s.kg === kg), min = Math.min(...top.map((s) => s.rip)), ferma = (Date.now() - Date.parse(u.giorno)) / 86400000 > 21;
  const scritto = (v) => tipo === 'sec' ? '' : v ? `${it(v)} kg` : 'senza zavorra';
  if (ferma && kg) { const v = Math.round(kg * 0.9 / 0.5) * 0.5; return {kg: v, rip: da, testo: `Ferma da oltre 3 settimane: riparti da ${scritto(v)}`}; }
  if (top.length >= n && min >= a && salto) return {kg: kg + salto, rip: da, testo: `Tutte a ${a}: sali a ${scritto(kg + salto)}`};
  return {kg, rip: Math.min(a, min + (tipo === 'sec' ? 5 : 1)), testo: tipo === 'sec' ? `L'altra volta ${min} secondi: prova ${Math.min(a, min + 5)}` : `${scritto(kg)[0].toUpperCase() + scritto(kg).slice(1)} come l'altra volta, punta a ${Math.min(a, min + 1)}`};
}

/* ---- Seduta in corso ---- */
function comincia(t) {
  const leggera = missione(giorno()).tipo === 'scarico' || smonto(giorno());
  S.bozza = {tipo: t, giorno: giorno(), inizio: Date.now(), es: programma(t).map((e) => { const c = consiglia(e); return {e, testo: c.testo, serie: Array.from({length: Math.max(2, e[1] - (leggera ? 1 : 0))}, () => ({kg: c.kg, rip: c.rip, ok: false}))}; })};
  scrivi(); tieniAcceso(); ridisegna(); window.scrollTo(0, 0);
}
let schermo = null;
async function tieniAcceso() { try { if (S.bozza && navigator.wakeLock && !document.hidden) schermo = await navigator.wakeLock.request('screen'); } catch { /* non permesso: pazienza */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) tieniAcceso(); });

// Riposo: conta anche se cambi scheda, vibra alla fine
let fineRiposo = 0, orologio = 0;
function riposo(sec) {
  fineRiposo = Date.now() + sec * 1000; clearInterval(orologio); orologio = setInterval(battiti, 250); battiti();
}
function battiti() {
  const b = $('#riposo'), m = Math.ceil((fineRiposo - Date.now()) / 1000);
  if (m <= 0) { clearInterval(orologio); b.hidden = true; if (navigator.vibrate) navigator.vibrate([250, 120, 250]); return; }
  b.hidden = false; $('#riposo b').textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
$('#riposo-meno').onclick = () => { fineRiposo -= 15000; battiti(); };
$('#riposo-piu').onclick = () => { fineRiposo += 15000; battiti(); };
$('#riposo-via').onclick = () => { clearInterval(orologio); $('#riposo').hidden = true; };

const bottone = (testo, cls, fa) => { const b = el('button', cls, testo); b.type = 'button'; b.onclick = fa; return b; };
function rigaSerie(x, i, card) {
  const s = x.serie[i], tipo = x.e[6], riga = el('div', 'serie' + (s.ok ? ' ok' : ''));
  const campo = (c, nome) => {
    const f = el('input'); Object.assign(f, {type: 'text', inputMode: 'decimal', value: s[c] === null ? '' : String(s[c]).replace('.', ','), placeholder: nome}); f.setAttribute('aria-label', `${x.e[0]}, serie ${i + 1}, ${nome}`);
    f.onfocus = () => f.select();
    f.onchange = () => { const v = numero(f.value); if (v === null || (v >= 0 && v <= 500)) { s[c] = v; if (c === 'kg') x.serie.slice(i + 1).forEach((y) => { if (!y.ok) y.kg = v; }); scrivi(); rifai(); } else f.value = s[c] === null ? '' : String(s[c]).replace('.', ','); };
    return el('label', '', f, el('span', '', nome));
  };
  const rifai = () => { const nuova = cardEsercizio(x); card().replaceWith(nuova); };
  const ok = bottone('', 'fatta', () => {
    if (!s.ok && (!vero(s.rip) || (tipo === 'kg' && s.kg === null))) { riga.classList.add('manca'); return; }
    s.ok = !s.ok; scrivi(); rifai(); conteggio(); if (s.ok) riposo(x.e[5]);
  });
  ok.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'; ok.setAttribute('aria-label', `Serie ${i + 1} ${s.ok ? 'fatta, annulla' : 'fatta'}`); ok.setAttribute('aria-pressed', s.ok);
  riga.append(el('span', 'num', i + 1), tipo === 'sec' ? el('span') : campo('kg', tipo === 'zav' ? 'kg in più' : 'kg'), campo('rip', tipo === 'sec' ? 'secondi' : 'ripetizioni'), ok);
  return riga;
}
function cardEsercizio(x) {
  let c; const [nome, , da, a, , , tipo] = x.e;
  c = el('div', 'card es', el('div', 'r1', el('h3', '', nome), el('span', 'nota', `${da}–${a}${tipo === 'sec' ? ' s' : ''}`)), nota(x.testo), ...x.serie.map((_, i) => rigaSerie(x, i, () => c)),
    el('div', 'azioni', bottone('Aggiungi serie', 'lk', () => { const u = x.serie.at(-1); x.serie.push({kg: u ? u.kg : null, rip: u ? u.rip : da, ok: false}); scrivi(); c.replaceWith(cardEsercizio(x)); }),
      x.serie.length > 1 && !x.serie.at(-1).ok ? bottone('Togli serie', 'lk', () => { x.serie.pop(); scrivi(); c.replaceWith(cardEsercizio(x)); }) : null,
      x.serie.some((s) => s.ok) ? null : bottone('Salta', 'lk', () => { S.bozza.es = S.bozza.es.filter((y) => y !== x); scrivi(); ridisegna(); })));
  return c;
}
function conteggio() { const p = $('#in-corso'); if (p && S.bozza) p.textContent = `${S.bozza.es.reduce((t, x) => t + x.serie.filter((s) => s.ok).length, 0)} serie su ${S.bozza.es.reduce((t, x) => t + x.serie.length, 0)} · ${Math.round((Date.now() - S.bozza.inizio) / 60000)} min`; }
setInterval(() => { if (aperta === 'palestra') conteggio(); }, 20000);

let appena = null; // riepilogo della seduta appena finita
function finisci() {
  const b = S.bozza, es = b.es.map((x) => ({nome: x.e[0], tipo: x.e[6], serie: x.serie.filter((s) => s.ok).map((s) => ({kg: s.kg || 0, rip: s.rip}))})).filter((x) => x.serie.length);
  if (!es.length) return esito($('#fine-esito'), 'Segna almeno una serie con la spunta.', true);
  const nuovi = es.filter((x) => { const m = (l) => Math.max(0, ...l.map((q) => quantoVale(x.tipo, q))), prima = S.palestra.flatMap((y) => y.es.filter((z) => z.nome === x.nome).flatMap((z) => z.serie)); return prima.length && m(x.serie) > m(prima) + 0.005; }).map((x) => { const s = x.serie.reduce((p, q) => quantoVale(x.tipo, q) > quantoVale(x.tipo, p) ? q : p); return `${x.nome} ${x.tipo === 'sec' ? `${it(s.rip)} s` : s.kg ? `${it(s.kg)} kg × ${it(s.rip)}` : it(s.rip)}`; });
  const x = {id: Date.now(), giorno: b.giorno, tipo: b.tipo, minuti: Math.min(240, Math.max(1, Math.round((Date.now() - b.inizio) / 60000))), es};
  const nuoviEs = b.es.map((y) => y.e).filter((e) => es.some((y) => y.nome === e[0]) && !programma(b.tipo).some((y) => y[0] === e[0])), primaP = S.programma;
  if (nuoviEs.length) S.programma = {...S.programma, [b.tipo]: [...programma(b.tipo), ...nuoviEs]}; // quelli aggiunti restano nella scheda
  S.palestra.push(x); S.bozza = null;
  if (!scrivi()) { S.palestra.pop(); S.bozza = b; S.programma = primaP; return esito($('#fine-esito'), 'Non salvata: la memoria del telefono è piena.', true); }
  appena = {x, nuovi}; clearInterval(orologio); $('#riposo').hidden = true; if (schermo) { schermo.release().catch(() => {}); schermo = null; }
  ridisegna(); window.scrollTo(0, 0);
}
const volume = (x) => x.es.reduce((t, e) => t + (e.tipo === 'sec' ? 0 : e.serie.reduce((u, s) => u + s.kg * s.rip, 0)), 0), nSerie = (x) => x.es.reduce((t, e) => t + e.serie.length, 0);
const scrittaSerie = (e) => e.serie.map((s) => e.tipo === 'sec' ? `${it(s.rip)} s` : s.kg ? `${it(s.kg)}×${it(s.rip)}` : it(s.rip)).join(', ');

disegni.palestra = (box) => {
  const b = S.bozza;
  if (b) {
    const lista = el('div', '', ...b.es.map(cardEsercizio)), nuovo = el('input'); Object.assign(nuovo, {type: 'text', placeholder: 'Nome esercizio', maxLength: 40}); nuovo.setAttribute('aria-label', 'Nome del nuovo esercizio');
    const esitoFine = el('p', 'esito'); esitoFine.id = 'fine-esito'; esitoFine.hidden = true; const tempo = el('p', 'tempo'); tempo.id = 'in-corso';
    let certo = false; const via = bottone('Annulla la seduta', 'lk', () => { if (!certo) { certo = true; via.textContent = 'Tocca ancora per cancellarla'; return; } S.bozza = null; clearInterval(orologio); $('#riposo').hidden = true; scrivi(); ridisegna(); });
    box.replaceChildren(el('header', 'capo', el('h1', '', SEDUTE[b.tipo][0]), tempo), lista,
      el('div', 'card aggiungi', nuovo, bottone('Aggiungi', 'btn vuoto', () => { const n = nuovo.value.trim(); if (!n) return nuovo.focus(); const e = [n, 3, 8, 12, 2.5, 90, 'kg'], c = consiglia(e), x = {e, testo: c.testo, serie: Array.from({length: 3}, () => ({kg: c.kg, rip: c.rip, ok: false}))}; S.bozza.es.push(x); scrivi(); lista.append(cardEsercizio(x)); nuovo.value = ''; conteggio(); })),
      bottone('Finisci e salva', 'btn pieno largo', finisci), esitoFine, el('p', 'centro', via));
    return conteggio();
  }
  const giusta = sedutaGiusta(), m = missione(giorno()), figli = [el('header', 'capo', el('h1', '', 'Palestra'))];
  if (appena) figli.push(el('div', 'card finita', el('h2', '', `${SEDUTE[appena.x.tipo][0]}: salvata`), el('div', 'trio', ...[[nSerie(appena.x), 'serie'], [it(volume(appena.x), 0), 'kg spostati'], [appena.x.minuti, appena.x.minuti === 1 ? 'minuto' : 'minuti']].map(([a, c]) => el('div', '', el('b', '', a), el('span', '', c)))), appena.nuovi.length ? el('p', 'primato', `Nuovo record: ${appena.nuovi.join(', ')}`) : null));
  if (!appena && (m.tipo === 'smonto' || m.tipo === 'scarico')) figli.push(nota('Oggi è giornata leggera. Se vai lo stesso, la scheda parte con una serie in meno per esercizio.'));
  for (const t of [giusta, ...Object.keys(SEDUTE).filter((x) => x !== giusta)]) {
    const u = fattePalestra().find((x) => x.tipo === t), prima = t === giusta;
    figli.push(el('div', 'card sed' + (prima ? ' giusta' : ''), el('div', 'r1', el('h2', '', SEDUTE[t][0]), el('span', prima ? 'st ok' : 'nota', prima ? 'tocca a questa' : u ? `fatta il ${gm(u.giorno)}` : 'mai fatta')),
      prima ? el('ul', 'elenco', ...programma(t).map((e) => el('li', '', el('span', '', e[0]), el('span', 'nota', `${e[1]} × ${e[2]}–${e[3]}${e[6] === 'sec' ? ' s' : ''}`)))) : nota(programma(t).map((e) => e[0]).join(', ')),
      bottone('Comincia', 'btn ' + (prima ? 'pieno' : 'vuoto'), () => { appena = null; comincia(t); })));
  }
  const f = fattePalestra();
  if (f.length) figli.push(el('h2', 'tit', 'Sedute salvate'), el('div', 'card righe', ...f.slice(0, 10).map((x) => {
    let certo = false; const via = bottone('Elimina', 'lk', () => { if (!certo) { certo = true; via.textContent = 'Tocca ancora per eliminarla'; return; } S.palestra = S.palestra.filter((y) => y !== x); scrivi(); ridisegna(); });
    return el('details', '', el('summary', '', el('span', 'n1', SEDUTE[x.tipo] ? SEDUTE[x.tipo][0] : 'Seduta'), el('span', 'nota', `${gm(x.giorno)}, ${nSerie(x)} serie`)), ...x.es.map((e) => el('p', 'r1', el('span', '', e.nome), el('b', '', scrittaSerie(e)))), via);
  })));
  const nomi = [...new Set(f.flatMap((x) => x.es.filter((e) => e.tipo === 'kg').map((e) => e.nome)))].map((n) => ({n, v: f.filter((x) => x.es.some((e) => e.nome === n)).reverse().map((x) => ({k: x.giorno, v: Math.max(...x.es.find((e) => e.nome === n).serie.map(forzaStimata))}))})).filter((x) => x.v.length > 1);
  if (nomi.length) figli.push(el('h2', 'tit', 'Forza stimata'), el('ul', 'card righe', ...nomi.map((x) => { const d = x.v.at(-1).v - x.v[0].v; return el('li', '', el('div', 'r1', el('span', 'n1', x.n), el('b', '', `${it(x.v.at(-1).v, 0)} kg`)), el('div', 'r1', nota(`massimale stimato, ${x.v.length} sedute`), el('span', 'st ' + (d >= 0 ? 'ok' : 'warn'), `${d >= 0 ? '+' : '−'}${it(Math.abs(d))} kg`))); })));
  box.replaceChildren(...figli);
};
tieniAcceso();
