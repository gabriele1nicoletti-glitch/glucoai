// Tutto quello che si vede: schede, disegni e moduli.
const it = (v, d = 1) => v === null || v === undefined || isNaN(v) ? '—' : Number(v).toLocaleString('it-IT', {maximumFractionDigits: d});
const gm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7), gma = (k) => gm(k) + '/' + k.slice(2, 4);
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, cls, ...figli) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...figli.filter((f) => f !== null && f !== undefined)); return e; };
const nota = (t) => el('p', 'nota', t);
const quando = (k) => d3.utcParse('%Y-%m-%d')(k);
const verde = '#1c8a78', viola = '#7a6bc9';

const disegni = {}, daRifare = new Set();
let aperta = 'oggi', giorniVisti = 30;
function disegna() {
  if (!S.caricato || !daRifare.delete(aperta)) return;
  $$(`#${aperta} [data-draw]`).forEach((b) => { try { disegni[b.dataset.draw](b); } catch (e) { console.error(b.dataset.draw, e); b.replaceChildren(); } });
}
function ridisegna() { $$('.scheda').forEach((s) => daRifare.add(s.id)); disegna(); }
function vai(id, voce) {
  aperta = id;
  $$('.scheda').forEach((s) => { s.hidden = s.id !== id; });
  $$('.nav button').forEach((b) => { if (b.dataset.vai === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('meta[name=theme-color]').content = id === 'oggi' ? '#0b4a5a' : getComputedStyle(document.body).backgroundColor;
  disegna();
  const v = voce && document.getElementById(voce);
  if (v) v.scrollIntoView({block: 'start'}); else window.scrollTo(0, 0);
}

/* ---- Oggi ---- */
const LIVELLI = [[75, 'Ben recuperato'], [55, 'Nella norma'], [40, 'Recupero parziale'], [0, 'Poco recuperato']];
const livello = (p) => LIVELLI.find((l) => p >= l[0])[1];
disegni.anello = (box) => {
  const r = recupero(), p = r.punti, giro = 2 * Math.PI * 86;
  const s = d3.create('svg').attr('viewBox', '0 0 200 200').attr('role', 'img').attr('aria-label', p === null ? 'Recupero non ancora disponibile' : `Recupero ${r.ieri ? 'di ieri' : 'di oggi'} ${p} su 100`);
  const c = (o, colore) => s.append('circle').attr('cx', 100).attr('cy', 100).attr('r', 86).attr('fill', 'none').attr('stroke', colore).attr('stroke-width', 14).attr('stroke-opacity', o);
  c(0.18, '#fff');
  if (p !== null) c(r.ieri ? 0.55 : 1, '#8fe3c8').attr('stroke-linecap', 'round').attr('stroke-dasharray', `${giro * p / 100} ${giro}`).attr('transform', 'rotate(-90 100 100)');
  const t = (y, dim, testo) => s.append('text').attr('x', 100).attr('y', y).attr('text-anchor', 'middle').attr('fill', '#fff').attr('font-size', dim).attr('font-weight', dim > 30 ? 700 : 500).text(testo);
  if (p === null) t(107, 22, 'in attesa'); else { t(116, 66, p); t(141, 15, r.ieri ? 'recupero di ieri' : 'recupero'); }
  box.replaceChildren(s.node());
};
disegni.stato = (p) => {
  const r = recupero(), d = new Date().toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome'}), data = d[0].toUpperCase() + d.slice(1);
  const manca = r.oggi.voci.filter((x) => x.punti === null).map((x) => ({hrv: 'HRV', sonno: 'sonno', battito: 'battito a riposo', carico: 'carico'}[x.voce]));
  p.replaceChildren(el('b', '', r.punti === null || r.ieri ? data : `${livello(r.punti)}`), el('span', '', r.oggi.punti === null ? `Stanotte non è ancora arrivata: ${manca.length > 1 ? 'mancano' : 'manca'} ${manca.join(' e ')}. Apri Garmin Connect per sincronizzare.` : `${data}${manca.length ? `, senza contare ${manca.join(' e ')}` : ''}`));
};
disegni.quindici = (box) => {
  const g = Array.from({length: 14}, (_, i) => giorno(i - 13)), P = g.map((k) => recuperoDel(k).punti);
  if (P.filter((x) => x !== null).length < 4) return box.replaceChildren();
  const riga = el('div', 'colonnine');
  riga.setAttribute('role', 'img'); riga.setAttribute('aria-label', 'Recupero degli ultimi 14 giorni: ' + P.map((x) => x ?? 'manca').join(', '));
  P.forEach((x, i) => { const b = el('i', x === null ? 'vuota' : x < 40 ? 'bassa' : ''); b.style.height = (x === null ? 4 : Math.max(6, x * 0.44)) + 'px'; riga.append(el('span', '', b, el('small', '', i % 2 ? String(Number(g[i].slice(8))) : ''))); });
  box.replaceChildren(riga);
};
const COSA = {
  corsa: () => [`Corsa facile, 40–45 minuti${fcMassima() ? `, sotto i ${Math.round(fcMassima() * 0.7)} bpm` : ''}`, 'Ti manca aerobico, non forza. Se non riesci a parlare a frasi intere stai andando troppo forte.'],
  pesi: () => ['Pesi, seduta normale', 'In settimana la forza è indietro.'],
  scarico: () => ['Giornata leggera: camminata o mobilità', 'Il recupero è basso. Un giorno facile adesso vale più di una seduta fatta male.'],
  libero: () => ['Hai già coperto la settimana: scegli tu', 'Aerobico e forza sono a posto. Va bene anche riposare.'],
  fatto: () => ['Per oggi hai già dato', 'La seduta di oggi è registrata. Adesso contano cena e sonno.'],
};
disegni.consiglio = (box) => { const [a, b] = COSA[consiglio()](); box.replaceChildren(el('p', 'grande', a), el('p', '', b)); };
disegni.titvoci = (h) => { h.textContent = `Da dove viene il punteggio${recupero().ieri ? ' di ieri' : ''}`; };
disegni.voci = (ul) => {
  const T = {
    hrv: ['HRV', (x) => `${it(x.valore, 0)} ms, di solito ${it(x.solito, 0)}`, (x) => `di solito ${it(x.solito, 0)} ms`],
    sonno: ['Sonno', (x) => `${it(x.valore)} ore, media 7 giorni ${it(x.solito)}`, (x) => `media 7 giorni ${it(x.solito)} ore`],
    battito: ['Battito a riposo', (x) => `${it(x.valore, 0)} bpm, di solito ${it(x.solito, 0)}`, (x) => `di solito ${it(x.solito, 0)} bpm`],
    carico: ['Carico', (x) => `${it(x.valore, 2)} rispetto alle ultime 6 settimane, bene tra 0,8 e 1,3`, () => ''],
  };
  ul.replaceChildren(...recupero().voci.map((x) => {
    const i = el('i', x.punti !== null && x.punti < 40 ? 'bassa' : ''); i.style.width = (x.punti === null ? 0 : Math.max(3, x.punti)) + '%';
    return el('li', '', el('span', 'n1', T[x.voce][0]), el('b', '', x.punti === null ? '—' : it(x.punti, 0)), el('span', 'barra1', i), el('span', 'nota', x.punti === null ? 'non arrivato. ' + T[x.voce][2](x) : T[x.voce][1](x)));
  }));
};
const LG = [
  ['aerobico', 'Aerobico', '150–300 minuti, gli intensi contano doppio. OMS', 300, 150, (v) => `${it(v)} min`, (v) => v >= 150, (v) => v >= 100, (v) => `mancano ${it(150 - v, 0)} min`],
  ['forza', 'Forza', 'Almeno 2 sedute. OMS', 4, 2, (v) => `${v} ${v === 1 ? 'seduta' : 'sedute'}`, (v) => v >= 2, (v) => v >= 1, (v) => v ? 'ne manca una' : 'ne mancano due'],
  ['sonno', 'Sonno', 'Almeno 7 ore, media delle notti', 9, 7, (v) => `${it(v)} ore`, (v) => v >= 7, (v) => v >= 6.5, (v) => `${it(7 - v)} ore in meno`],
  ['tir', 'Glicemia nel range', 'Oltre il 70% tra 70 e 180. ADA', 100, 70, (v) => `${it(v)}%`, (v) => v > 70, (v) => v >= 60, () => 'sotto obiettivo'],
  ['tbr', 'Glicemia sotto 70', 'Meno del 4% del tempo. ADA', 10, 4, (v) => `${it(v)}%`, (v) => v < 4, (v) => v < 6, (v) => v < 6 ? 'poco sopra il limite' : 'troppo'],
];
disegni.lineeguida = (ul) => {
  const w = settimana();
  ul.replaceChildren(...LG.map(([k, nome, regola, max, ob, scritto, ok, quasi, manca]) => {
    const v = w[k], testa = el('div', 'r1', el('span', 'n1', nome), el('b', '', v === null ? '—' : scritto(v)));
    if (v === null) return el('li', '', testa, nota('Nessun dato questa settimana'));
    const st = ok(v) ? 'ok' : quasi(v) ? 'warn' : 'bad', i = el('i'), t = el('u'), bar = el('span', 'barra2 ' + st, i, t);
    i.style.width = Math.min(100, v / max * 100) + '%'; t.style.left = ob / max * 100 + '%';
    return el('li', '', testa, bar, el('div', 'r1', nota(regola), el('span', 'st ' + st, st === 'ok' ? 'a posto' : manca(v))));
  }));
};
disegni.dafare = (ul) => {
  const l = Object.keys(CONTROLLI).map((k) => ({k, ...scadenza(k)})).filter((x) => x.stato !== 'ok').sort((a, b) => b.ordine - a.ordine).slice(0, 4);
  ul.replaceChildren(...(l.length ? l.map((x) => {
    const b = el('button', 'tutta', el('span', 'n1', CONTROLLI[x.k][0]), el('span', 'st ' + x.stato, x.testo)); b.type = 'button';
    b.onclick = () => x.k === 'pressione' ? vai('misure') : vai('esami', 'l-controlli');
    return el('li', '', b);
  }) : [el('li', '', nota('Niente in sospeso.'))]));
};

/* ---- Grafici ---- */
const CAMPI = {recupero: {d: 0, u: '', min: 0, max: 100}, sonno: {d: 1, u: ' ore', rif: 7, min: 0}, hrv: {d: 0, u: ' ms'}, battito: {d: 0, u: ' bpm'}, forma: {d: 1, u: '', senzaFascia: true}};
// Una linea nel tempo, con il valore del giorno toccato
function linea(box, P, o, nome) {
  if (P.length < 2) return box.replaceChildren(nota(P.length ? `${gma(P[0].k)}: ${it(P[0].v, o.d)}${o.u}. Dal prossimo valore si vede l'andamento.` : 'Ancora nessun dato.'));
  const W = box.clientWidth || 320, H = o.h || 160, m = {t: 12, r: 12, b: 24, l: 34}, V = P.map((p) => p.v).sort(d3.ascending), x = d3.scaleUtc().domain(d3.extent(P, (p) => p.t)).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([o.min ?? V[0] - (o.aria ?? V[0] * 0.08), o.max ?? V.at(-1) + (o.aria ?? V.at(-1) * 0.04)]).nice(4).range([H - m.b, m.t]);
  const s = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', `${nome}: da ${it(P[0].v, o.d)} a ${it(P.at(-1).v, o.d)}${o.u}, ${P.length} valori`);
  if (!o.senzaFascia && P.length > 9) { const a = y(d3.quantileSorted(V, 0.75)), b = y(d3.quantileSorted(V, 0.25)); s.append('rect').attr('x', m.l).attr('width', W - m.l - m.r).attr('y', a).attr('height', Math.max(2, b - a)).attr('fill', verde).attr('fill-opacity', 0.16); }
  y.ticks(4).forEach((t) => { s.append('line').attr('class', 'gr').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(t)).attr('y2', y(t)); s.append('text').attr('x', m.l - 7).attr('y', y(t) + 4).attr('text-anchor', 'end').text(it(t, 1)); });
  const lungo = P.at(-1).t - P[0].t > 200 * 86400000;
  (P.length > 2 && !o.punti ? [P[0], P[Math.floor(P.length / 2)], P.at(-1)] : [P[0], P.at(-1)]).forEach((p, i, a) => s.append('text').attr('x', x(p.t)).attr('y', H - 5).attr('text-anchor', i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'middle').text(lungo ? gma(p.k) : gm(p.k)));
  if (o.rif) s.append('line').attr('class', 'rif').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(o.rif)).attr('y2', y(o.rif));
  s.append('path').attr('d', d3.line().x((p) => x(p.t)).y((p) => y(p.v))(P)).attr('fill', 'none').attr('stroke', verde).attr('stroke-width', 2).attr('stroke-linejoin', 'round');
  (o.punti ? P : [P.at(-1)]).forEach((u) => s.append('circle').attr('cx', x(u.t)).attr('cy', y(u.v)).attr('r', 4.5).attr('fill', verde));
  const pt = s.append('circle').attr('class', 'pt').attr('r', 6).attr('fill', verde).attr('visibility', 'hidden'), tip = el('div', 'tip'); tip.hidden = true;
  box.replaceChildren(s.node(), tip);
  s.on('pointermove pointerdown', (e) => {
    const [px] = d3.pointer(e, s.node()), p = P[d3.minIndex(P, (z) => Math.abs(x(z.t) - px))];
    pt.attr('cx', x(p.t)).attr('cy', y(p.v)).attr('visibility', 'visible');
    tip.textContent = `${gma(p.k)}: ${it(p.v, o.d)}${o.u}`; tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(p.t) - tip.offsetWidth / 2)) + 'px'; tip.style.top = (y(p.v) > 56 ? y(p.v) - 44 : y(p.v) + 14) + 'px';
  }).on('pointerleave', () => { tip.hidden = true; pt.attr('visibility', 'hidden'); });
}
disegni.linea = (box) => {
  const k = box.dataset.campo, da = giorno(-giorniVisti);
  linea(box, serie().filter((g) => g.giorno > da && typeof g[k] === 'number').map((g) => ({t: quando(g.giorno), v: g[k], k: g.giorno})), CAMPI[k], k);
};
disegni.incroci = (tb) => tb.replaceChildren(...incroci().map((x) => el('tr', '', el('td', '', x.nome), el('td', '', it(x.n, 0)), el('td', '', it(x.tir, 0) + '%'), el('td', '', it(x.tbr, 0) + '%'))));

/* ---- Allenamento ---- */
disegni.settimane = (box) => {
  const r = perSettimana(), W = box.clientWidth || 320, H = 220, m = {t: 24, r: 2, b: 26, l: 2}, x = d3.scaleBand().domain(r.map((d) => d.da)).range([m.l, W - m.r]).padding(0.28), y = d3.scaleLinear().domain([0, d3.max(r, (d) => d.aerobico + d.pesi) || 1]).range([H - m.b, m.t]);
  const s = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Minuti per settimana: ' + r.map((d) => `dal ${gm(d.da)} aerobico ${d.aerobico}, pesi ${d.pesi}`).join('; ')), tip = el('div', 'tip'); tip.hidden = true;
  r.forEach((d) => {
    const X = x(d.da), w = x.bandwidth(), yA = y(d.aerobico), tot = d.aerobico + d.pesi;
    if (d.aerobico) s.append('rect').attr('x', X).attr('width', w).attr('y', yA).attr('height', H - m.b - yA).attr('fill', verde).attr('rx', 3);
    if (d.pesi) s.append('rect').attr('x', X).attr('width', w).attr('y', y(tot)).attr('height', Math.max(1, yA - y(tot) - 2)).attr('fill', viola).attr('rx', 3);
    s.append('text').attr('class', 'forte').attr('x', X + w / 2).attr('y', y(tot) - 7).attr('text-anchor', 'middle').text(tot);
    s.append('text').attr('x', X + w / 2).attr('y', H - 7).attr('text-anchor', 'middle').text(gm(d.da));
    s.append('rect').attr('x', X - 4).attr('width', w + 8).attr('y', 0).attr('height', H).attr('fill', 'transparent').on('pointermove pointerdown', () => { tip.textContent = `Dal ${gm(d.da)}: aerobico ${d.aerobico}, pesi ${d.pesi} min`; tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, X + w / 2 - tip.offsetWidth / 2)) + 'px'; });
  });
  s.on('pointerleave', () => { tip.hidden = true; });
  box.replaceChildren(s.node(), tip);
};
disegni.intensita = (box) => {
  const c = corse(), tot = d3.sum(c.zone, (z) => z[1]);
  if (!tot) return box.replaceChildren(nota('Nessuna corsa con il battito negli ultimi 30 giorni.'));
  const nomi = {facile: `Facile, fino a ${c.l1} bpm`, media: `Media, fino a ${c.l2} bpm`, forte: `Forte, oltre ${c.l2} bpm`}, bar = el('div', 'zone');
  c.zone.forEach(([z, m]) => { if (m) { const i = el('i', 'z-' + z); i.style.flex = m; bar.append(i); } });
  box.replaceChildren(bar, el('ul', 'legzone', ...c.zone.map(([z, m]) => el('li', '', el('span', '', el('i', 'z-' + z), nomi[z]), el('b', '', `${m} min, ${Math.round(m / tot * 100)}%`)))));
};
disegni.sedute = (tb) => tb.replaceChildren(...sedute().slice(0, 12).map((x) => el('tr', '', el('td', '', gm(x.quando) + (x.mano ? '' : ' ' + x.quando.slice(11, 16))), el('td', '', x.cosa), el('td', '', it(x.minuti, 0)), el('td', '', it(x.battito, 0)))));

/* ---- Esami e visite ---- */
const sostituisci = (t) => t.replace(/\{(\w+)\}/g, (_, k) => k === 'gmi' ? it((S.finestre['30'] || {}).gmi) : it(((esami()[k] || [])[0] || {}).valore));
// Tutti i valori di un esame in fila, dal più vecchio
function storia(l) {
  return el('ol', 'storia', ...l.slice(0, 4).reverse().map((e, i, a) => el('li', i === a.length - 1 ? 'ultimo' : '', el('b', '', it(e.valore, e.valore < 10 ? 1 : 0)), el('span', '', gma(e.giorno)))));
}
disegni.schede = (box) => {
  const l = S.schede.filter((x) => esami()[x.esame]);
  box.replaceChildren(...(l.length ? l.map((x) => {
    const [nome, unita, rif, ok] = ES[x.esame], v = esami()[x.esame], c = el('article', 'card', el('div', 'r1', el('h3', '', nome), el('span', 'st ' + (!ok || ok(v[0].valore) ? 'ok' : 'warn'), !ok || ok(v[0].valore) ? 'nel riferimento' : 'fuori riferimento')), storia(v), nota(`${unita}. Riferimento: ${rif}`));
    if (x.testo) { const d = el('details', '', el('summary', '', 'Perché conta'), el('p', '', sostituisci(x.testo))); c.append(d); }
    if (x.domanda) c.append(el('p', 'domanda', x.domanda));
    return c;
  }) : [el('div', 'card', nota('Nessuna nota per la visita.'))]));
};
disegni.valori = (ul) => {
  const l = Object.keys(ES).filter((k) => esami()[k]), fuori = (k) => ES[k][3] && !ES[k][3](esami()[k][0].valore);
  if (!l.length) return ul.replaceChildren(el('li', '', nota('Nessun esame ancora: aggiungi il primo qui sotto.')));
  ul.replaceChildren(...l.sort((a, b) => fuori(b) - fuori(a)).map((k) => {
    const [nome, unita, rif] = ES[k], v = esami()[k];
    return el('li', '', el('div', 'r1', el('span', 'n1', nome), el('b', '', it(v[0].valore))), el('div', 'r1', nota(`${unita}, ${gma(v[0].giorno)}${v[0].nota ? ', ' + v[0].nota : ''}. ${rif[0].toUpperCase() + rif.slice(1)}`), fuori(k) ? el('span', 'st warn', 'fuori') : v[1] ? el('span', 'nota', `era ${it(v[1].valore)}`) : null));
  }));
};
disegni.controlli = (ul) => ul.replaceChildren(...Object.keys(CONTROLLI).map((k) => {
  const [nome, regola] = CONTROLLI[k], s = scadenza(k), i = el('input');
  Object.assign(i, {type: 'date', value: S.controlli[k] || '', min: '2010-01-01', max: giorno()}); i.setAttribute('aria-label', `${nome}, ultima data`);
  i.onchange = () => { if (!DATA.test(i.value) || i.value > giorno() || i.value < '2010-01-01') return; S.controlli[k] = i.value; scrivi(); ridisegna(); };
  return el('li', '', el('div', 'r1', el('span', 'n1', nome), el('span', 'st ' + s.stato, s.testo)), el('div', 'r1', nota(regola), i));
}));
function riassunto() {
  const r = [`Riassunto per la visita, ${gma(giorno())}`, ''], f = S.finestre['30'], E = esami();
  for (const k of Object.keys(ES)) if (E[k]) { const [a, b] = E[k], ok = ES[k][3]; r.push(`${ES[k][0]}: ${it(a.valore)} ${ES[k][1]} (${gma(a.giorno)}${a.nota ? ', ' + a.nota : ''})${b ? `, prima ${it(b.valore)} (${gma(b.giorno)})` : ''}${ok && !ok(a.valore) ? ' *' : ''}`); }
  r.push('* fuori dal riferimento generale', '');
  if (f) r.push(`Sensore, 30 giorni: ${it(f.tir)}% nel range 70–180, ${it(f.tbr)}% sotto 70, variabilità ${it(f.cv)}%`);
  const p = misure().filter((m) => m.peso).at(-1), q = misure().filter((m) => m.sis).slice(-7);
  if (p) r.push(`Peso: ${it(p.peso)} kg (${gma(p.giorno)})`);
  if (q.length) r.push(`Pressione: ${q.map((m) => `${m.sis}/${m.dia} (${gma(m.giorno)})`).join(', ')}`);
  const l = sedute().filter((x) => x.quando.slice(0, 10) >= giorno(-27)), notti = Object.keys(S.giorni).filter((k) => k >= giorno(-27)).map((k) => S.giorni[k].sonno).filter(vero);
  r.push(`Attività, media di 4 settimane: ${it(l.filter((x) => x.cosa !== 'Pesi').reduce((a, x) => a + x.minuti, 0) / 4, 0)} minuti di aerobico e ${it(l.filter((x) => x.cosa === 'Pesi').length / 4)} sedute di pesi a settimana`);
  if (notti.length) r.push(`Sonno: ${it(media(notti))} ore a notte`);
  const tardi = Object.keys(CONTROLLI).filter((k) => scadenza(k).stato === 'bad').map((k) => `${CONTROLLI[k][0]} (ultima volta ${gma(S.controlli[k])})`);
  if (tardi.length) r.push('', `Controlli in ritardo: ${tardi.join(', ')}`);
  const d = S.schede.filter((x) => x.domanda && E[x.esame]); if (d.length) r.push('', 'Da chiedere:', ...d.map((x) => `- ${ES[x.esame][0]}: ${x.domanda}`));
  return r.join('\n');
}

/* ---- Peso e pressione ---- */
disegni.peso = (box) => linea(box, misure().filter((m) => vero(m.peso)).map((m) => ({t: quando(m.giorno), v: m.peso, k: m.giorno})), {d: 1, u: ' kg', aria: 1.5, punti: true, senzaFascia: true, h: 150}, 'Peso');
disegni.pressione = (ul) => {
  const l = misure().filter((m) => m.sis && m.dia).reverse().slice(0, 7);
  ul.replaceChildren(...(l.length ? l.map((m) => { const alta = m.sis > 130 || m.dia > 80, pari = !alta && (m.sis === 130 || m.dia === 80); return el('li', 'r1', el('span', '', gma(m.giorno)), el('b', '', `${m.sis}/${m.dia}`), el('span', 'st ' + (alta || pari ? 'warn' : 'ok'), alta ? 'sopra' : pari ? 'al limite' : 'a posto')); }) : [el('li', '', nota('Nessuna misura ancora.'))]));
};

/* ---- Moduli ---- */
const numero = (v) => { v = String(v).trim().replace(',', '.'); return v === '' ? null : /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN; };
function esito(p, testo, male, annulla) {
  p.className = 'esito ' + (male ? 'err' : 'fatto'); p.replaceChildren(testo); p.hidden = false;
  if (annulla) { const b = el('button', 'lk', 'Annulla'); b.type = 'button'; b.onclick = () => { S = JSON.parse(annulla); scrivi(); ridisegna(); esito(p, 'Annullato.'); }; p.append(' ', b); }
}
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
modulo('#f-misura', (c, g) => {
  const peso = numero(c.peso.value), sis = numero(c.sis.value), dia = numero(c.dia.value);
  if (peso === null && sis === null && dia === null) return 'Scrivi il peso, oppure massima e minima.';
  if (peso !== null && !(peso >= 35 && peso <= 250)) return 'Il peso non torna: controllalo.';
  if ((sis !== null || dia !== null) && !(sis >= 70 && sis <= 250 && dia >= 35 && dia <= 150 && sis > dia)) return 'Servono massima e minima insieme, con valori credibili.';
  S.misure[g] = {...S.misure[g], ...(peso !== null ? {peso} : {}), ...(sis !== null ? {sis, dia} : {})};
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
  const nome = `salute-copia-${giorno()}.json`, blob = new Blob([JSON.stringify(S, null, 1)], {type: 'application/json'}), a = el('a');
  a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  esito($('#dati-esito'), `Salvata nei download: ${nome}`);
};
// File o testo incollato: stessa strada
function ricevi(testo, cosa) {
  const primaVolta = !S.caricato, male = carica(testo), p = primaVolta ? $('#b-err') : $('#dati-esito');
  if (male) { esito(p, `${cosa} ${male}`, true); return; }
  p.hidden = true; $$('.incollato').forEach((t) => { t.value = ''; t.hidden = true; });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // chiede a Chrome di non cancellare i dati
  if (primaVolta) apri(); else { ridisegna(); esito(p, 'Caricato e unito a quello che c\'era.'); }
}
$$('.file-dati').forEach((i) => i.addEventListener('change', async () => {
  const f = i.files[0]; if (!f) return;
  const cosa = `Il file "${f.name}" (${it(f.size, 0)} byte)`, p = S.caricato ? $('#dati-esito') : $('#b-err');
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
$('#aggiorna').onclick = aggiorna;
let giornoVisto = giorno();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.caricato) return;
  if (giornoVisto !== giorno()) { giornoVisto = giorno(); memo = {}; ridisegna(); }
  if (Date.now() - chiesto > 15 * 60000) aggiorna();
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
$$('#periodo button').forEach((b) => { b.onclick = () => { giorniVisti = Number(b.dataset.g); $$('#periodo button').forEach((x) => x.setAttribute('aria-pressed', x === b)); daRifare.add('andamento'); disegna(); }; });
let larghezza = innerWidth;
addEventListener('resize', () => { if (innerWidth !== larghezza) { larghezza = innerWidth; ridisegna(); } });
function apri() {
  $('#benvenuto').hidden = S.caricato; $('#app').hidden = !S.caricato;
  if (!S.caricato) return;
  $$('.data-oggi').forEach((i) => { i.value = i.max = giorno(); });
  $('#periodo').hidden = Object.keys(S.giorni).length < 36;
  const chiesta = new URLSearchParams(location.search).get('vai');
  ridisegna(); vai($$('.scheda').some((s) => s.id === chiesta) ? chiesta : 'oggi'); scriviOra(); aggiorna();
}
apri();
