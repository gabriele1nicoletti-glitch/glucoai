// Tutto quello che si vede: schede e disegni. I moduli e l'avvio stanno in avvio.js.
const it = (v, d = 1) => v === null || v === undefined || isNaN(v) ? '—' : Number(v).toLocaleString('it-IT', {maximumFractionDigits: d});
const gm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7), gma = (k) => gm(k) + '/' + k.slice(2, 4);
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, cls, ...figli) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...figli.filter((f) => f !== null && f !== undefined)); return e; };
const nota = (t) => el('p', 'nota', t);
const bottone = (testo, cls, fa) => { const b = el('button', cls, testo); b.type = 'button'; b.onclick = fa; return b; };
const quando = (k) => d3.utcParse('%Y-%m-%d')(k);
const verde = 'var(--aer)', viola = 'var(--pesi)';
const numero = (v) => { v = String(v).trim().replace(',', '.'); return v === '' ? null : /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN; };
function esito(p, testo, male, annulla) {
  p.className = 'esito ' + (male ? 'err' : 'fatto'); p.replaceChildren(testo); p.hidden = false;
  if (annulla) { const b = el('button', 'lk', 'Annulla'); b.type = 'button'; b.onclick = () => { S = JSON.parse(annulla); scrivi(); ridisegna(); esito(p, 'Annullato.'); }; p.append(' ', b); }
}

const disegni = {}, daRifare = new Set();
let aperta = 'oggi', giorniVisti = 30, vista = 'misure';
function disegna() {
  if (!S.caricato || !daRifare.delete(aperta)) return;
  $$(`#${aperta} [data-draw]`).filter((b) => !b.parentElement.closest('[hidden]')).forEach((b) => { try { disegni[b.dataset.draw](b); } catch (e) { console.error(b.dataset.draw, e); b.replaceChildren(); } });
}
function ridisegna() { $$('.scheda').forEach((s) => daRifare.add(s.id)); disegna(); }
function vai(id, voce) {
  aperta = id;
  $$('.scheda').forEach((s) => { s.hidden = s.id !== id; });
  $$('.nav button').forEach((b) => { if (b.dataset.vai === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  disegna();
  const v = voce && document.getElementById(voce);
  if (v) v.scrollIntoView({block: 'start'}); else window.scrollTo(0, 0);
}

/* ---- Oggi ---- */
const LIVELLI = [[75, 'Ben recuperato', 'ok'], [55, 'Nella norma', 'ok'], [40, 'Recupero parziale', 'warn'], [0, 'Poco recuperato', 'bad']];
const livello = (p) => LIVELLI.find((l) => p >= l[0]);
disegni.data = (h) => { const d = new Date().toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome'}); h.textContent = d[0].toUpperCase() + d.slice(1); };
// Quadrante a tacche: 270 gradi, una tacca ogni 2 punti
disegni.quadrante = (box) => {
  const r = recupero(), p = r.punti, s = d3.create('svg').attr('viewBox', '0 0 260 224').attr('role', 'img').attr('aria-label', p === null ? 'Recupero non ancora disponibile' : `Recupero ${r.ieri ? 'di ieri' : 'di oggi'} ${p} su 100`);
  const g = s.append('g').attr('transform', 'translate(130 126)');
  for (let i = 0; i <= 50; i++) {
    const a = -135 + i * 5.4, acceso = p !== null && i * 2 <= p, lunga = i % 5 === 0;
    const l = g.append('line').attr('transform', `rotate(${a})`).attr('y1', lunga ? -92 : -96).attr('y2', -116).attr('stroke-width', 4).attr('stroke-linecap', 'round').attr('class', acceso ? 'on ' + livello(p)[2] : 'off');
    if (acceso) l.attr('style', `animation-delay:${i * 11}ms`);
  }
  const t = (y, c, testo) => g.append('text').attr('y', y).attr('text-anchor', 'middle').attr('class', c).text(testo);
  if (p === null) t(12, 'attesa', 'in attesa'); else { t(26, 'grosso', p); t(52, 'sotto', r.ieri ? 'recupero di ieri' : 'recupero'); }
  box.replaceChildren(s.node());
};
disegni.stato = (p) => {
  const r = recupero(), manca = r.oggi.voci.filter((x) => x.punti === null).map((x) => ({hrv: 'HRV', sonno: 'sonno', battito: 'battito a riposo', carico: 'carico'}[x.voce])), n = piene();
  const fila = n.fila ? `${n.fila} ${n.fila === 1 ? 'settimana piena' : 'settimane piene di fila'}` : '';
  p.replaceChildren(el('b', '', r.punti === null ? 'Aspetto la notte' : r.ieri ? 'Aspetto la notte di oggi' : livello(r.punti)[1]), el('span', '', r.oggi.punti === null ? `${manca.length > 1 ? 'Mancano' : 'Manca'} ${manca.join(' e ')}: apri Garmin Connect.` : manca.length ? `Senza contare ${manca.join(' e ')}.` : fila));
};
disegni.strumenti = (box) => {
  const T = {hrv: ['HRV', 'ms', 0], sonno: ['Sonno', 'ore', 1], battito: ['Battito', 'bpm', 0], carico: ['Carico', '', 2]};
  box.replaceChildren(...recupero().voci.map((x) => {
    const [n, u, d] = T[x.voce], i = el('i'); i.style.width = (x.punti === null ? 0 : Math.max(4, x.punti)) + '%';
    return el('div', x.punti !== null && x.punti < 40 ? 'giu' : '', el('span', 'nota', n), el('b', '', it(x.valore, d), u ? el('small', '', ' ' + u) : null), el('span', 'filo', i), el('small', '', x.voce === 'carico' ? 'bene 0,8–1,3' : x.solito ? `solito ${it(x.solito, d)}` : ''));
  }));
};
disegni.quindici = (box) => {
  const g = Array.from({length: 14}, (_, i) => giorno(i - 13)), P = g.map((k) => recuperoDel(k).punti);
  if (P.filter((x) => x !== null).length < 4) return box.replaceChildren();
  const riga = el('div', 'colonnine');
  riga.setAttribute('role', 'img'); riga.setAttribute('aria-label', 'Recupero degli ultimi 14 giorni: ' + P.map((x) => x ?? 'manca').join(', '));
  P.forEach((x, i) => { const b = el('i', x === null ? 'vuota' : x < 40 ? 'bad' : x < 55 ? 'warn' : ''); b.style.height = (x === null ? 4 : Math.max(6, x * 0.4)) + 'px'; riga.append(el('span', '', b, el('small', '', i % 2 ? String(Number(g[i].slice(8))) : ''))); });
  box.replaceChildren(riga);
};

/* ---- Allenamenti fatti ---- */
const passo = (x) => { const p = x.minuti / x.km, m = Math.floor(p), s = Math.round((p - m) * 60); return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`; };
const maiuscola = (t) => t[0].toUpperCase() + t.slice(1);
const elenco = (l) => l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0] || '';
const muscoliDi = (g) => Object.entries(g.muscoli).sort((a, b) => b[1] - a[1]);
// Una riga: cosa, quanto, e sotto i particolari
function rigaSeduta(x, conGiorno = true) {
  const k = x.quando.slice(0, 10), g = x.cosa === 'Pesi' ? giorniPesi()[k] : null, m = g ? muscoliDi(g).map(([q]) => GRUPPI[q].toLowerCase()) : [], p = [];
  if (conGiorno) p.push(fa(k)); else if (!x.mano && !x.storico) p.push(`alle ${x.quando.slice(11, 16)}`);
  if (vero(x.km)) p.push(`${it(x.minuti, 0)} min`);
  if (x.cosa === 'Corsa' && vero(x.km) && x.km >= 1) p.push(`${passo(x)} al km`);
  if (vero(x.battito)) p.push(`${it(x.battito, 0)} bpm`);
  return el('span', 'fatta', el('span', 'n1', x.cosa), el('b', '', vero(x.km) ? `${it(x.km)} km` : `${it(x.minuti, 0)} min`), nota(maiuscola([p.join(', '), m.length ? maiuscola(elenco(m)) : ''].filter(Boolean).join('. ') || 'Aggiunta da te')));
}
disegni.fatto = (box) => {
  const l = sedute(), oggi = l.filter((x) => x.quando.slice(0, 10) === giorno()), mostra = oggi.length ? oggi : l.slice(0, 1);
  if (!l.length) return box.replaceChildren(el('h2', '', 'Allenamenti'), nota('Appena il Garmin ne registra uno lo vedi qui.'));
  box.replaceChildren(el('h2', '', oggi.length ? 'Oggi hai fatto' : 'Ultimo allenamento'), el('ul', 'righe', ...mostra.map((x) => el('li', '', rigaSeduta(x, !oggi.length)))), bottone('Tutti gli allenamenti', 'lk', () => vai('sport')));
};
let quanteSedute = 10; const aperteSedute = new Set();
// Correggere i muscoli non è obbligatorio: serve solo quando l'orologio ha visto male
function cambiaMuscolo(k, q) {
  const m = {...giorniPesi()[k].muscoli}; if (q in m) delete m[q]; else m[q] = 0;
  if (Object.keys(m).length) S.muscoli[k] = m; else delete S.muscoli[k];
  scrivi(); ridisegna();
}
disegni.diario = (box) => {
  const l = sedute(); if (!l.length) return box.replaceChildren(el('div', 'card', el('p', '', 'Non devi scrivere niente: quando il Garmin registra un allenamento, compare qui da solo.')));
  const figli = l.slice(0, quanteSedute).map((x) => {
    const k = x.quando.slice(0, 10), id = x.quando + x.cosa, g = x.cosa === 'Pesi' ? giorniPesi()[k] : null, z = x.zone ? minutiZone([{minuti: x.zone}]) : null;
    if (!g && !(z && d3.sum(z) > 0)) return el('div', 'sed', rigaSeduta(x));
    const dentro = [];
    if (g) {
      const M = muscoliDi(g), max = Math.max(1, ...M.map((q) => q[1]));
      if (M.some((q) => q[1])) dentro.push(el('ul', 'righe quante', ...M.map(([q, n]) => rigaBarra(GRUPPI[q], n ? `${n} serie` : '', n / max))));
      dentro.push(nota(g.fonte === 'mano' ? 'Corretto da te.' : g.fonte ? 'Serie viste dall\'orologio. Se ha sbagliato, tocca i muscoli giusti.' : 'L\'orologio non ha riconosciuto gli esercizi. Se vuoi, tocca i muscoli.'),
        el('div', 'chip', ...Object.keys(GRUPPI).map((q) => { const b = bottone(GRUPPI[q], '', () => cambiaMuscolo(k, q)); b.setAttribute('aria-pressed', q in g.muscoli); return b; })));
    } else {
      const t = d3.sum(z), bar = el('div', 'zone'); z.forEach((v, i) => { if (v) { const b = el('i', `z${i + 1}`); b.style.flex = v; bar.append(b); } });
      dentro.push(bar, el('ul', 'legzone', ...z.map((v, i) => v ? el('li', '', el('span', '', el('i', `z${i + 1}`), `Zona ${i + 1}${i === 4 ? ' e oltre' : ''}`), el('b', '', `${it(v, 0)} min, ${it(v / t * 100, 0)}%`)) : null)));
    }
    const e = el('details', 'sed', el('summary', '', rigaSeduta(x)), ...dentro); e.open = aperteSedute.has(id);
    e.ontoggle = () => { if (e.open) aperteSedute.add(id); else aperteSedute.delete(id); }; return e;
  });
  box.replaceChildren(el('div', 'card righe', ...figli), ...(l.length > quanteSedute ? [bottone('Mostra altri', 'btn vuoto largo', () => { quanteSedute += 20; daRifare.add('sport'); disegna(); })] : []));
};

/* ---- Settimana e cose in sospeso ---- */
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
    b.onclick = () => x.k === 'pressione' ? vai('corpo') : vai('esami', 'l-controlli');
    return el('li', '', b);
  }) : [el('li', '', nota('Niente in sospeso.'))]));
};

/* ---- Grafici ---- */
const CAMPI = {recupero: {d: 0, u: '', min: 0, max: 100}, sonno: {d: 1, u: ' ore', rif: 7, min: 0}, hrv: {d: 0, u: ' ms'}, battito: {d: 0, u: ' bpm'}, forma: {d: 1, u: '', senzaFascia: true}, vo2: {d: 0, u: '', senzaFascia: true, aria: 2}};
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
// Periodo scelto per corsa e muscoli
let giorniSport = 365;
const daSport = () => giorno(-giorniSport + 1);
const fa = (k) => { const n = Math.round((quando(giorno()) - quando(k)) / 86400000); return n <= 0 ? 'oggi' : n === 1 ? 'ieri' : `${n} giorni fa`; };
const rigaBarra = (nome, valore, quota, sotto, classe = '') => { const i = el('i', classe), b = el('span', 'barra2', i); i.style.width = Math.round(quota * 100) + '%'; return el('li', '', el('div', 'r1', el('span', 'n1', nome), el('b', '', valore)), b, sotto ? nota(sotto) : null); };
disegni.periodosport = (box) => {
  const primo = sedute().at(-1), g = primo && primo.quando.slice(0, 10);
  box.replaceChildren(el('div', 'chip', ...[[30, '30 giorni'], [90, '90 giorni'], [365, '1 anno']].map(([n, t]) => { const b = bottone(t, '', () => { giorniSport = n; daRifare.add('sport'); disegna(); }); b.setAttribute('aria-pressed', n === giorniSport); return b; })),
    g && g > daSport() ? nota(`Le sedute registrate cominciano il ${gma(g)}.`) : '');
};
disegni.corsa = (box) => {
  const c = corseDa(daSport()), nz = c.zone.reduce((a, b) => a + b, 0), figli = [el('h2', '', 'Corsa')], fino = (i) => i === 4 ? `oltre ${c.lim[3]} bpm` : i ? `${c.lim[i - 1] + 1}–${c.lim[i]} bpm` : `fino a ${c.lim[0]} bpm`;
  if (!c.n) return box.replaceChildren(...figli, nota('Nessuna corsa in questo periodo.'));
  figli.push(el('div', 'trio', ...[[c.n, c.n === 1 ? 'corsa' : 'corse'], [it(c.km, 0), 'km'], [c.dieci, 'da 10 km in su']].map(([a, b]) => el('div', '', el('b', '', a), el('span', '', b)))));
  if (c.lunga) figli.push(nota(`In media ${it(c.km / c.conKm)} km. La più lunga ${it(c.lunga.km)} km, il ${gma(c.lunga.quando)}.`));
  if (c.senza) figli.push(nota(`${c.senza === 1 ? '1 corsa è ancora' : `${c.senza} corse sono ancora`} senza chilometri.`));
  if (nz) figli.push(el('h3', '', 'Quante corse in ogni zona'), nota('Contate per battito medio'), el('ul', 'righe quante', ...c.zone.map((n, i) => rigaBarra(`Zona ${i + 1}${i === 4 ? ' e oltre' : ''}`, n === 1 ? '1 corsa' : `${n} corse`, n / nz, `${Math.round(n / nz * 100)}%, ${fino(i)}`, `z${i + 1}`))));
  const P = c.tempi || (S.zone ? S.zone.periodi.filter((p) => p.da >= daSport()) : []);
  if (P.length) {
    const m = minutiZone(P), t = d3.sum(m), bar = el('div', 'zone'), alta = (p) => { const z = minutiZone([p]); return (z[4] / d3.sum(z)) * 100; };
    m.forEach((v, i) => { if (v) { const b = el('i', `z${i + 1}`); b.style.flex = v; bar.append(b); } });
    figli.push(el('h3', '', 'Tempo vero in ogni zona'), nota(`Battito per battito, dal ${gma(P[0].da)} al ${gma(P.at(-1).a)}`), bar,
      el('ul', 'legzone', ...m.map((v, i) => el('li', '', el('span', '', el('i', `z${i + 1}`), `Zona ${i + 1}${i === 4 ? ' e oltre' : ''}`), el('b', '', `${it(v / t * 100, 0)}%`)))));
    if (!c.tempi && P.length > 1) { const a = alta(P[0]), b = alta(P.at(-1)); figli.push(el('p', '', `Sopra soglia (${S.zone.soglia} bpm) eri al ${it(a)}% del tempo fino al ${gm(P[0].a)}, poi al ${it(b)}%.`)); }
  }
  box.replaceChildren(...figli);
};
disegni.muscoli = (box) => {
  const m = muscoliDa(daSport()), L = Object.keys(GRUPPI).map((q) => ({q, ...m.per[q]})).sort((a, b) => b.volte - a.volte), max = L[0].volte, figli = [el('h2', '', 'Muscoli')];
  if (!m.sedute) return box.replaceChildren(...figli, nota('Nessuna seduta di pesi in questo periodo.'));
  figli.push(nota(`${m.sedute} ${m.sedute === 1 ? 'seduta' : 'sedute'} di pesi, ${it(m.minuti / 60, 0)} ore`));
  if (max) figli.push(el('ul', 'righe quante', ...L.map((x) => rigaBarra(GRUPPI[x.q], x.volte === 1 ? '1 volta' : `${x.volte} volte`, x.volte / max, x.ultima ? `Ultima ${fa(x.ultima)}${x.serie ? `, ${x.serie} serie` : ''}` : 'Mai in questo periodo'))));
  else figli.push(el('p', '', 'Il conto parte dalla prossima seduta e va da solo.'));
  if (m.orologio) figli.push(nota('Esercizi riconosciuti dall\'orologio, dal movimento del polso. Un muscolo conta da 3 serie in su. Può vedere più braccia e meno gambe di quelle che fai.'));
  if (max && m.vuoti.length) figli.push(nota(`${m.vuoti.length === 1 ? 'Di 1 seduta' : `Di ${m.vuoti.length} sedute`} più vecchie non so cosa hai allenato.`));
  box.replaceChildren(...figli);
};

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
  const vt = valoriDi('vita').at(-1); if (vt) r.push(`Vita: ${it(vt.v)} cm (${gma(vt.k)})`);
  if (q.length) r.push(`Pressione: ${q.map((m) => `${m.sis}/${m.dia} (${gma(m.giorno)})`).join(', ')}`);
  const l = sedute().filter((x) => x.quando.slice(0, 10) >= giorno(-27)), notti = Object.keys(S.giorni).filter((k) => k >= giorno(-27)).map((k) => S.giorni[k].sonno).filter(vero);
  r.push(`Attività, media di 4 settimane: ${it(l.filter((x) => x.cosa !== 'Pesi').reduce((a, x) => a + x.minuti, 0) / 4, 0)} minuti di aerobico e ${it(l.filter((x) => x.cosa === 'Pesi').length / 4)} sedute di pesi a settimana`);
  if (notti.length) r.push(`Sonno: ${it(media(notti))} ore a notte`);
  if (S.integratori.length) r.push('', 'Cosa prendo:', ...S.integratori.map((x) => `- ${x.nome}, ${x.dose}, ${ogniQuanto(x)}`));
  const tardi = Object.keys(CONTROLLI).filter((k) => scadenza(k).stato === 'bad').map((k) => `${CONTROLLI[k][0]} (ultima volta ${gma(S.controlli[k])})`);
  if (tardi.length) r.push('', `Controlli in ritardo: ${tardi.join(', ')}`);
  const d = S.schede.filter((x) => x.domanda && E[x.esame]); if (d.length) r.push('', 'Da chiedere:', ...d.map((x) => `- ${ES[x.esame][0]}: ${x.domanda}`));
  return r.join('\n');
}

/* ---- Corpo ---- */
const segnato = (v, u) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${it(Math.abs(v))} ${u}`;
const daQuando = (a) => a.da ? `dal ${gma(a.da)}` : 'in 30 giorni';
disegni.peso = (box) => {
  const a = andamentoDi('peso'), l = valoriDi('peso'), figli = [el('h2', '', 'Peso')], gr = valoriDi('grasso').at(-1);
  if (!a) return box.replaceChildren(...figli, nota('Ancora nessun peso.'), collegaPeso());
  figli.push(el('div', 'grandi', el('b', '', it(a.ultimo.v), el('small', '', 'kg')), el('div', '', a.delta === null ? '' : el('strong', '', segnato(Math.round(a.delta * 10) / 10, 'kg')), a.delta === null ? '' : ` ${daQuando(a)}`, el('br'), `misurato ${fa(a.ultimo.k)}`)));
  if (gr) figli.push(nota(`Massa grassa ${it(gr.v)}%, ${fa(gr.k)}. Le bilance la stimano: conta l'andamento.`));
  const g = el('div', 'graf'); figli.push(g, collegaPeso()); box.replaceChildren(...figli.filter(Boolean));
  const recenti = l.filter((x) => x.k >= giorno(-365)), P = recenti.length > 1 ? recenti : l;
  linea(g, P.map((x) => ({t: quando(x.k), v: x.v, k: x.k})), {d: 1, u: ' kg', aria: 1.5, punti: P.length < 25, senzaFascia: true, h: 170}, 'Peso');
};
const collegaPeso = () => chiaveIntervals() ? null : bottone('Fallo arrivare da solo', 'lk', () => vai('io', 'arrivi'));
disegni.pesooggi = (box) => {
  const a = andamentoDi('peso'); box.hidden = !a; if (!a) return;
  const b = bottone('', 'tutta', () => vai('corpo')); b.append(el('span', '', el('span', 'n1', 'Peso'), el('small', 'nota', `${a.delta === null ? '' : `${segnato(Math.round(a.delta * 10) / 10, 'kg')} ${daQuando(a)}, `}misurato ${fa(a.ultimo.k)}`)), el('b', 'cifra', `${it(a.ultimo.v)} kg`));
  box.replaceChildren(b);
};
disegni.circonferenze = (box) => {
  const L = CIRCONFERENZE.map((c) => ({c, a: andamentoDi(c)})).filter((x) => x.a), figli = [el('h2', '', 'Circonferenze')];
  if (!L.length) return box.replaceChildren(...figli, nota('Una volta al mese basta. Dille a Claude in chat, per esempio "vita 84, braccio 37": arrivano qui da sole.'));
  figli.push(el('ul', 'righe', ...L.map(({c, a}) => el('li', 'mis', el('span', '', el('span', 'n1', MISURE[c][0]), nota(fa(a.ultimo.k))), el('b', '', `${it(a.ultimo.v)} cm`), el('span', '', a.delta === null ? 'prima volta' : segnato(Math.round(a.delta * 10) / 10, 'cm'))))));
  const v = valoriDi('vita').at(-1);
  if (v && S.altezza) { const r = v.v / S.altezza; figli.push(el('div', 'r1', nota('Vita divisa altezza: sotto 0,5. NICE'), el('span', 'st ' + (r < 0.5 ? 'ok' : 'warn'), it(r, 2)))); }
  box.replaceChildren(...figli);
};
disegni.pressione = (ul) => {
  const l = misure().filter((m) => m.sis && m.dia).reverse().slice(0, 7);
  ul.replaceChildren(...(l.length ? l.map((m) => { const alta = m.sis > 130 || m.dia > 80, pari = !alta && (m.sis === 130 || m.dia === 80); return el('li', 'r1', el('span', '', gma(m.giorno)), el('b', '', `${m.sis}/${m.dia}`), el('span', 'st ' + (alta || pari ? 'warn' : 'ok'), alta ? 'sopra' : pari ? 'al limite' : 'a posto')); }) : [el('li', '', nota('Nessuna misura ancora.'))]));
};

/* ---- Integratori ---- */
disegni.prendi = (box) => {
  const l = daPrendere(giorno()), fatti = presi(giorno()), n = l.filter((x) => fatti.includes(x.id)).length; box.hidden = !l.length;
  box.replaceChildren(el('div', 'r1', el('h2', '', 'Da prendere oggi'), el('span', n === l.length ? 'st ok' : 'nota', n === l.length ? 'tutto preso' : `${n} su ${l.length}`)), ...l.map((x) => {
    const si = fatti.includes(x.id), b = el('button', 'presa' + (si ? ' ok' : ''), el('span', '', el('b', '', x.nome), el('small', '', `${x.dose}, ${x.quando}`)), el('i')); b.type = 'button'; b.setAttribute('aria-pressed', si);
    b.querySelector('i').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
    b.onclick = () => { segnaPreso(x.id); disegni.prendi(box); }; return b;
  }));
};
disegni.integratori = (box) => {
  if (!S.integratori.length) return box.replaceChildren(el('div', 'card', nota('Nessuno ancora. Dilli a Claude in chat: con la frase segreta arrivano qui da soli.')));
  const figli = [el('ul', 'card righe', ...S.integratori.map((x) => el('li', '', el('div', 'r1', el('span', 'n1', x.nome), el('b', '', x.dose)), nota(`${ogniQuanto(x)[0].toUpperCase() + ogniQuanto(x).slice(1)}, ${x.quando}`), el('details', '', el('summary', '', 'Perché, e quando finisce'), x.perche ? el('p', '', x.perche) : null, x.poi ? el('p', '', x.poi) : null))))];
  if (S.spesa.length) figli.push(el('div', 'card', el('h2', '', 'La prossima volta che compri'), ...S.spesa.flatMap((x) => [el('p', 'n1', x.nome), nota(x.quando), el('p', '', x.cosa)])));
  if (S.evita.length) figli.push(el('details', 'card', el('summary', '', 'Meglio evitare'), ...S.evita.map((x) => el('p', '', el('b', 'inl', x.nome), `: ${x.perche}`))));
  box.replaceChildren(...figli);
};
disegni.piani = (box) => { box.replaceChildren(...S.piani.map((x) => el('details', 'card piano', el('summary', '', x.nome), x.nota ? nota(x.nota) : null, el('ol', '', ...x.passi.map((p) => el('li', '', el('b', 'inl', p.quando), `: ${p.cosa}`)))))); };
disegni.collegata = (p) => { p.hidden = !S.chiave; p.textContent = S.remoto ? `Collegata a Claude: ultimo aggiornamento ${gm(S.remoto)} alle ${new Date(S.remoto).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome'})}.` : 'Collegata a Claude.'; };
disegni.scollegata = (f) => { f.hidden = !!S.chiave; };

/* ---- Io: turni e record ---- */
let mese = 0;
disegni.turni = (box) => {
  const oggi = giorno(), d = new Date(Date.UTC(Number(oggi.slice(0, 4)), Number(oggi.slice(5, 7)) - 1 + mese, 1)), k0 = d.toISOString().slice(0, 10), n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), vuoti = (d.getUTCDay() + 6) % 7;
  const freccia = (t, v, nome) => { const b = el('button', 'freccia', t); b.type = 'button'; b.setAttribute('aria-label', nome); b.onclick = () => { mese += v; daRifare.add('io'); disegna(); }; return b; };
  const giro = ['', 'M', 'P', 'N', 'L'], griglia = el('div', 'mese', ...['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => el('span', 'gs', x)), ...Array.from({length: vuoti}, () => el('span')));
  for (let i = 0; i < n; i++) {
    const k = piu(k0, i), t = S.turni[k] || '', b = el('button', (t ? 't' + t : '') + (k === oggi ? ' oggi' : ''), el('span', '', i + 1), el('b', '', t)); b.type = 'button';
    b.setAttribute('aria-label', `${i + 1}, ${t ? TURNI[t][0] : 'nessun turno'}`);
    b.onclick = () => { const x = giro[(giro.indexOf(S.turni[k] || '') + 1) % 5]; if (x) S.turni[k] = x; else delete S.turni[k]; scrivi(); ridisegna(); };
    griglia.append(b);
  }
  box.replaceChildren(el('div', 'r1 mesi', freccia('‹', -1, 'Mese prima'), el('b', '', d.toLocaleDateString('it-IT', {month: 'long', year: 'numeric', timeZone: 'UTC'})), freccia('›', 1, 'Mese dopo')), griglia);
};
disegni.record = (ul) => {
  const n = piene(), r = record();
  ul.replaceChildren(el('li', '', el('div', 'r1', el('span', 'n1', 'Settimane piene di fila'), el('b', 'cifra', n.fila)), nota('150 minuti di aerobico e 2 volte pesi')), ...r.map(([nome, v, k]) => el('li', '', el('div', 'r1', el('span', 'n1', nome), el('b', 'cifra', v)), nota(gma(k)))));
};
disegni.senzaesami = (box) => { box.hidden = !!S.esami.length; };

/* ---- Io: cosa arriva da solo ---- */
disegni.arrivi = (box) => {
  const riga = (st, nome, testo, ...altro) => el('div', 'arr', el('i', st), el('div', '', el('span', 'n1', nome), nota(testo), ...altro)), u = Object.keys(S.auto).filter((k) => vero(S.auto[k].peso)).sort().at(-1), figli = [];
  figli.push(riga(S.agg ? '' : 'warn', 'Sonno, HRV, battito e allenamenti', S.agg ? `Da Garmin. Ultimo arrivo ${gm(S.agg)} alle ${S.agg.slice(11, 16)}.` : 'In attesa del primo arrivo.'));
  if (chiaveIntervals()) figli.push(riga(u ? '' : 'warn', 'Peso', u ? `Da Garmin, tramite Intervals. Ultimo: ${it(S.auto[u].peso)} kg il ${gma(u)}.` : S.corpoLetto ? 'Collegato, ma in Garmin Connect non c\'è ancora nessun peso. Compare qui appena la bilancia, o tu, lo mettete lì.' : 'Collegato: aspetto la prima risposta.'));
  else {
    const f = el('form', 'f-frase', el('label', '', 'Chiave API di Intervals', Object.assign(el('input'), {type: 'password', name: 'chiave', autocomplete: 'off'})), Object.assign(el('button', 'btn pieno', 'Collega il peso'), {type: 'submit'}), Object.assign(el('p', 'esito'), {hidden: true}));
    f.onsubmit = async (e) => {
      e.preventDefault(); const k = f.elements.chiave.value.trim(), b = f.querySelector('button'), p = f.querySelector('.esito'); if (!k || b.disabled) return;
      b.disabled = true; b.textContent = 'Collego…'; localStorage.setItem(K_INTERVALS, JSON.stringify(k));
      try { await chiediCorpo(); ridisegna(); }
      catch (x) { localStorage.removeItem(K_INTERVALS); esito(p, x.message === 'chiave' ? 'La chiave non è giusta: ricopiala da Intervals.' : 'Intervals non risponde: riprova tra poco.', true); }
      b.disabled = false; b.textContent = 'Collega il peso';
    };
    figli.push(riga('warn', 'Peso', 'Serve una volta sola: su intervals.icu apri Settings, scendi fino a Developer Settings e copia la chiave API. Resta su questo telefono.', f));
  }
  figli.push(riga(S.chiave ? '' : 'muto', 'Circonferenze, esami, integratori', S.chiave ? 'Li dici a Claude in chat e arrivano qui.' : 'Collega la frase segreta qui sotto: poi li dici a Claude e arrivano qui.'));
  box.replaceChildren(...figli);
};
disegni.solose = (box) => { box.hidden = !Object.values(S.giorni).some((g) => vero(g.vo2)); if (!box.hidden) disegni.linea(box.querySelector('.graf')); };
