// Schermate. I conti e la lettura dei file sono in lettura.js
{
const $ = id => document.getElementById(id), CHIAVE = 'sportglicemia1';
const ora = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const giorno = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const segno = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
const durata = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') : '');
const colore = s => `var(--${s})`;

/* ---------- esempi inventati ---------- */
function esempi() {
  let s = 7; const caso = () => (s = s * 16807 % 2147483647) / 2147483647;
  const E = [ // sport, inizio, minuti, glicemia [minuto, valore]
    ['Corsa', '2026-12-20T15:10', 44, [[-90, 121], [0, 152], [8, 158], [26, 96], [38, 64], [44, 61], [60, 78], [110, 171], [150, 196], [240, 142], [420, 118]]],
    ['Pesi', '2026-12-18T18:00', 65, [[-90, 118], [0, 132], [30, 141], [65, 119], [100, 78], [130, 63], [160, 92], [230, 168], [420, 131]]],
    ['Bici', '2026-12-13T10:20', 118, [[-90, 166], [0, 174], [30, 151], [70, 108], [95, 92], [118, 99], [160, 88], [230, 74], [300, 121], [420, 126]]],
    ['Corsa', '2026-12-11T17:30', 38, [[-90, 139], [0, 128], [10, 133], [38, 82], [70, 67], [120, 112], [200, 158], [420, 124]]],
    ['Pesi', '2026-12-09T18:10', 58, [[-90, 152], [0, 146], [25, 158], [58, 131], [95, 86], [140, 68], [190, 121], [420, 137]]],
    ['Corsa', '2026-12-06T09:40', 61, [[-90, 171], [0, 188], [12, 192], [40, 131], [61, 101], [90, 94], [150, 143], [260, 118], [420, 109]]],
    ['Pesi', '2026-12-04T17:50', 70, [[-90, 109], [0, 121], [40, 126], [70, 112], [120, 81], [170, 74], [230, 139], [420, 122]]],
    ['Bici', '2026-11-29T14:00', 95, [[-90, 149], [0, 158], [45, 117], [95, 84], [130, 72], [170, 66], [220, 108], [420, 134]]],
    ['Corsa', '2026-11-26T17:20', 47, [[-90, 133], [0, 144], [15, 139], [47, 91], [80, 83], [140, 178], [190, 201], [300, 148], [420, 116]]],
    ['Bici', '2026-11-22T10:00', 132, [[-90, 141], [0, 163], [50, 139], [100, 118], [132, 104], [180, 91], [250, 82], [420, 119]]],
    ['Corsa', '2026-11-19T18:05', 40, [[-90, 126], [0, 119], [40, 73], [65, 62], [100, 96], [200, 152], [420, 128]]]];
  const G = [], A = E.map(([sport, q, min, K], n) => {
    const t0 = new Date(q).getTime();
    for (let m = -90; m <= 420; m += 5) { const j = Math.max(1, K.findIndex(k => k[0] >= m)), [a, b] = [K[j - 1], K[j]], f = (1 - Math.cos(Math.PI * (m - a[0]) / (b[0] - a[0]))) / 2; G.push([t0 + m * MIN, Math.round(a[1] + (b[1] - a[1]) * f + (caso() - .5) * 4)]); }
    const punti = [], f1 = caso() * 6, f2 = caso() * 6, f3 = 2 + n % 3;
    for (let k = 0; k <= 240; k++) { const u = k / 240 * 2 * Math.PI, r = 1 + .28 * Math.sin(2 * u + f1) + .16 * Math.sin(f3 * u + f2) + .05 * Math.sin(9 * u);
      punti.push({ t: t0 + k / 240 * min * MIN, ...(sport === 'Pesi' ? {} : { la: 10 + .012 * r * Math.sin(u), lo: 10 + .02 * r * Math.cos(u) }), fc: Math.round((sport === 'Pesi' ? 118 : 146) + 12 * Math.sin(u * 3 + f1) + caso() * 6) }); }
    return { id: 'e' + n, sport, inizio: t0, fine: t0 + min * MIN, punti };
  });
  return { attivita: A, glicemia: G.sort((x, y) => x[0] - y[0]) };
}

/* ---------- memoria sul dispositivo ---------- */
let mio = { attivita: [], glicemia: [] };
try { const m = JSON.parse(localStorage.getItem(CHIAVE)); if (m?.attivita && m?.glicemia) mio = m; } catch (_) { /* senza memoria si parte dagli esempi */ }
function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(mio)); return true; } catch (_) { return false; } }
const ES = esempi(), haMio = () => mio.attivita.length + mio.glicemia.length > 0;
let auto = null; // dati arrivati da soli da Intervals e Nightscout (collegamenti.js)
const dati = () => auto || (haMio() ? mio : ES);
let scelta = null, larga = true, cur = null;

/* ---------- disegni ---------- */
const attuale = () => { const A = dati().attivita; return A.find(a => a.id === scelta) || A[0]; };
// Spezza una linea dove cambia lo stato, così il colore cambia nel punto giusto
function pezzi(P) { const out = []; let c = null; for (const p of P) { if (p.s === null) { c = null; continue; } if (!c || c.s !== p.s) { const q = c && c.p[c.p.length - 1]; c = { s: p.s, p: q ? [q] : [] }; out.push(c); } c.p.push(p); } return out; }

let proietta = null;
function mappa() {
  const a = attuale(), el = $('mappa'), G = dati().glicemia, W = el.clientWidth || 340, H = Math.round(Math.min(420, Math.max(230, W * .7)));
  el.setAttribute('height', H); el.setAttribute('viewBox', `0 0 ${W} ${H}`); proietta = null;
  const P = (a?.punti || []).filter(p => p.la !== undefined && p.lo !== undefined);
  if (P.length < 3) { // senza percorso: la stessa attività come anello del tempo
    if (!a) { el.innerHTML = ''; return; }
    const R = Math.min(W, H) / 2 - 34, N = 120, Q = [...Array(N + 1)].map((_, k) => { const t = a.inizio + (a.fine - a.inizio) * k / N, u = -Math.PI / 2 + 2 * Math.PI * k / N * .92, v = valoreA(G, t); return { x: W / 2 + R * Math.cos(u), y: H / 2 + R * Math.sin(u), s: v === null ? null : stato(v) }; });
    proietta = t => Q[Math.round((t - a.inizio) / (a.fine - a.inizio) * N)];
    el.innerHTML = linee(Q) + `<text x="${W / 2}" y="${H / 2 - 4}" text-anchor="middle" style="font-size:22px;font-weight:600">${durata(Math.round((a.fine - a.inizio) / MIN))}</text><text x="${W / 2}" y="${H / 2 + 18}" text-anchor="middle">senza percorso</text><g id="punto"></g>`;
    return muovi();
  }
  const k = Math.cos(P[0].la * Math.PI / 180), X = P.map(p => p.lo * k), Y = P.map(p => -p.la), m = 40;
  const [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)], z = Math.min((W - 2 * m) / (x1 - x0 || 1e-9), (H - 2 * m) / (y1 - y0 || 1e-9));
  const Q = P.map((p, i) => { const v = valoreA(G, p.t); return { t: p.t, x: W / 2 + (X[i] - (x0 + x1) / 2) * z, y: H / 2 + (Y[i] - (y0 + y1) / 2) * z, v, s: v === null ? null : stato(v) }; });
  proietta = t => t < a.inizio || t > a.fine ? null : Q.reduce((b, q) => Math.abs(q.t - t) < Math.abs(b.t - t) ? q : b);
  const con = Q.filter(q => q.v !== null), basso = con.length ? con.reduce((b, q) => q.v < b.v ? q : b) : null, i = Q[0], f = Q[Q.length - 1];
  const lato = q => q.x > W * .62 ? ['end', -13] : ['start', 13], testo = (q, s, dy = 5) => { const [an, dx] = lato(q); return `<text x="${q.x + dx}" y="${q.y + dy}" text-anchor="${an}" style="font-weight:600">${s}</text>`; };
  const vicini = Math.hypot(i.x - f.x, i.y - f.y) < 40, lonta = basso && Math.hypot(basso.x - i.x, basso.y - i.y) > 46 && Math.hypot(basso.x - f.x, basso.y - f.y) > 46;
  el.innerHTML = linee(Q) + `<circle cx="${i.x}" cy="${i.y}" r="7" fill="var(--band)" stroke="var(--ink)" stroke-width="3"/>` + testo(i, vicini ? 'Partenza e arrivo' : 'Partenza', vicini ? -12 : 5)
    + (vicini ? '' : `<circle cx="${f.x}" cy="${f.y}" r="6" fill="var(--ink)"/>` + testo(f, 'Arrivo')) + (lonta ? `<circle cx="${basso.x}" cy="${basso.y}" r="5" fill="${colore(basso.s)}" stroke="var(--band)" stroke-width="2"/>` + testo(basso, 'Minima ' + Math.round(basso.v)) : '') + '<g id="punto"></g>';
  muovi();
}
const linee = Q => `<polyline points="${Q.map(q => q.x.toFixed(1) + ',' + q.y.toFixed(1)).join(' ')}" fill="none" stroke="#2c5a5d" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/>`
  + pezzi(Q).map(c => `<polyline points="${c.p.map(q => q.x.toFixed(1) + ',' + q.y.toFixed(1)).join(' ')}" fill="none" stroke="${colore(c.s)}" stroke-width="5.5" stroke-linejoin="round" stroke-linecap="round"/>`).join('');

let scala = null;
function grafico() {
  const a = attuale(), el = $('grafico'), W = el.clientWidth || 340, H = 300; el.setAttribute('viewBox', `0 0 ${W} ${H}`); scala = null;
  if (!a) { el.innerHTML = ''; return; }
  const G = dati().glicemia, da = larga ? a.inizio - PRIMA * MIN : a.inizio, al = larga ? a.fine + DOPO * MIN : a.fine, L = fra(G, da, al), sx = 38, dx = W - 8, su = 26, giu = H - 28;
  const hi = Math.max(220, ...L.map(p => p[1] + 15)), lo = Math.min(50, ...L.map(p => p[1] - 8)), x = t => sx + (t - da) / (al - da) * (dx - sx), y = v => giu - (v - lo) / (hi - lo) * (giu - su);
  scala = { da, al, x, y, su, giu };
  // punti ogni 5 minuti, tagliati sulle soglie; nei buchi la linea si interrompe
  const P = []; L.forEach((p, i) => { const q = L[i - 1]; if (q && p[0] - q[0] > 20 * MIN) P.push({ s: null }); else if (q) for (const S of [BASSA, ALTA].sort((u, v) => (q[1] < p[1] ? u - v : v - u))) if ((q[1] - S) * (p[1] - S) < 0) { const t = q[0] + (p[0] - q[0]) * (S - q[1]) / (p[1] - q[1]); P.push({ x: x(t), y: y(S), s: stato(q[1] < p[1] ? (S === BASSA ? 60 : 100) : (S === ALTA ? 200 : 100)) }); } P.push({ x: x(p[0]), y: y(p[1]), s: stato(p[1]) }); });
  const passo = [10, 20, 30, 60, 120].find(m => (al - da) / MIN / m <= W / 74) || 180, tacche = []; const o = new Date(da); o.setMinutes(0, 0, 0);
  for (let t = +o; t <= al; t += passo * MIN) if (t >= da && x(t) < dx - 16) tacche.push(t);
  const xa = x(a.inizio), xf = x(a.fine), D = fra(L, a.fine, al), md = larga && D.length ? D.reduce((u, v) => v[1] < u[1] ? v : u) : null;
  el.innerHTML = `<rect x="${xa}" y="${su}" width="${xf - xa}" height="${giu - su}" fill="var(--zona)"/><text x="${Math.min((xa + xf) / 2, dx - 30)}" y="17" text-anchor="middle" style="font-weight:600">${a.sport}</text>`
    + [BASSA, ALTA].map(v => `<line x1="${sx}" x2="${dx}" y1="${y(v)}" y2="${y(v)}" stroke="var(--dim)" stroke-width="1" stroke-dasharray="2 5"/><text x="${sx - 7}" y="${y(v) + 5}" text-anchor="end">${v}</text>`).join('')
    + tacche.map(t => `<text x="${x(t)}" y="${H - 6}" text-anchor="middle" style="fill:var(--dim)">${ora(t)}</text>`).join('')
    + pezzi(P).map(c => `<polyline points="${c.p.map(q => q.x.toFixed(1) + ',' + q.y.toFixed(1)).join(' ')}" fill="none" stroke="${colore(c.s)}" stroke-width="${c.s === 'ok' ? 2.5 : 4}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')
    + (md && md[0] > a.fine + 10 * MIN ? `<circle cx="${x(md[0])}" cy="${y(md[1])}" r="5" fill="${colore(stato(md[1]))}" stroke="var(--bg)" stroke-width="2"/><text x="${Math.min(Math.max(x(md[0]), sx + 50), dx - 50)}" y="${Math.min(y(md[1]) + 21, giu - 3)}" text-anchor="middle" style="font-weight:600">minimo ${md[1]}</text>` : '')
    + (L.length ? '' : `<text x="${W / 2}" y="${H / 2}" text-anchor="middle">Nessuna glicemia in questo orario</text>`) + '<g id="mirino"></g>';
  $('tabella').innerHTML = L.length ? '<table><tr><th>Ora</th><th>mg/dL</th><th>Quando</th></tr>' + L.filter((_, i) => i % 3 === 0).map(p => `<tr><td>${ora(p[0])}</td><td>${p[1]}</td><td>${p[0] < a.inizio ? 'prima' : p[0] <= a.fine ? 'durante' : 'dopo'}</td></tr>`).join('') + '</table>' : '';
  muovi();
}
function muovi() {
  const a = attuale(), pt = $('punto'); if (!a || !scala) return;
  const G = dati().glicemia, t = Math.min(scala.al, Math.max(scala.da, cur ?? riassunto(a, G).minOra ?? a.inizio)), v = valoreA(G, t), q = proietta?.(t);
  $('cursore').value = Math.round((t - scala.da) / (scala.al - scala.da) * 1000);
  const dentro = t >= a.inizio && t <= a.fine, p = dentro && a.punti.length ? a.punti.reduce((b, z) => Math.abs(z.t - t) < Math.abs(b.t - t) ? z : b) : null;
  const testo = [ora(t), v === null ? 'nessun dato' : Math.round(v) + ' mg/dL', p?.fc ? 'battito ' + p.fc : '', dentro ? Math.round((t - a.inizio) / MIN) + ' min dalla partenza' : t < a.inizio ? 'prima' : durata(Math.round((t - a.fine) / MIN)) + ' dopo la fine'].filter(Boolean).join(' · ');
  $('lettura').textContent = testo; $('cursore').setAttribute('aria-valuetext', testo);
  $('mirino').innerHTML = `<line x1="${scala.x(t)}" x2="${scala.x(t)}" y1="${scala.su}" y2="${scala.giu}" stroke="var(--ink)" stroke-width="1.5"/>` + (v === null ? '' : `<circle cx="${scala.x(t)}" cy="${scala.y(v)}" r="6" fill="${colore(stato(v))}" stroke="var(--bg)" stroke-width="2"/>`);
  if (pt) pt.innerHTML = q && dentro ? `<circle cx="${q.x}" cy="${q.y}" r="10" fill="${q.s ? colore(q.s) : 'var(--dim)'}" stroke="#fff" stroke-width="3"/>` : '';
}

/* ---------- testi ---------- */
const SPORT = ['Corsa', 'Bici', 'Pesi', 'Camminata', 'Escursione', 'Scialpinismo', 'Sci', 'Sci di fondo', 'Alpinismo', 'Nuoto', 'Palestra', 'Attività'];
function scheda() {
  const a = attuale(); if (!a) { $('scheda').innerHTML = '<h2>Manca un\'attività</h2><p style="margin-top:10px">Hai caricato la glicemia. Aggiungi il file di un\'attività per vederle insieme.</p>'; return; }
  const r = riassunto(a, dati().glicemia);
  $('scheda').innerHTML = `<h2>${a.sport}, ${new Date(a.inizio).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</h2><p class="dim">${ora(a.inizio)}–${ora(a.fine)}, ${durata(r.minuti)}</p>`
    + (!r.valida || r.cambio === null ? '<p style="margin-top:18px;font-size:19px">In questo orario la glicemia manca o ha troppi buchi. Aggiungi il file del sensore che copre questo giorno.</p>'
      : `<div class="n" style="margin-top:10px">${segno(r.cambio)}</div><p>mg/dL dalla partenza all'arrivo</p><dl><div><dt>Partenza e arrivo</dt><dd>${r.partenza} → ${r.arrivo}</dd></div><div><dt>Minima durante</dt><dd>${r.min}</dd></div><div><dt>Tra 70 e 180 durante</dt><dd>${r.nelRange}%</dd></div><div><dt>Minimo nelle 6 ore dopo</dt><dd>${r.dopoValido ? `${r.minDopo}, dopo ${durata(r.minDopoMin)}` : 'dati insufficienti'}</dd></div></dl>`)
    + (haMio() && !auto ? `<div class="azioni"><select id="tipo" aria-label="Tipo di sport">${SPORT.map(s => `<option${s === a.sport ? ' selected' : ''}>${s}</option>`).join('')}</select><button id="togli">Togli questa attività</button></div>` : '');
  if (haMio() && !auto) { $('tipo').onchange = e => { a.sport = e.target.value; salva(); tutto(); }; $('togli').onclick = () => { mio.attivita = mio.attivita.filter(x => x !== a); scelta = null; salva(); tutto(); }; }
}
function lista() {
  const A = dati().attivita, a = attuale();
  $('lista').innerHTML = A.map(x => `<button data-i="${x.id}" aria-pressed="${x === a}">${x.sport}<small>${giorno(x.inizio)}</small></button>`).join('');
  $('etichetta').textContent = auto ? auto.testo : haMio() ? 'I tuoi dati, solo su questo dispositivo' : 'Dati di esempio, inventati';
}
function abit() {
  const R = abitudini(dati().attivita, dati().glicemia);
  $('abitudini').innerHTML = R.length ? R.map(r => {
    r.cambio = r.arrivo - r.partenza;
    const x = v => Math.max(2, Math.min(98, (v - 40) / 180 * 100)), giuF = `M-8 -7h16L0 8z`, stretti = Math.abs(x(r.partenza) - x(r.arrivo)) < 16; // numeri vicini: uno a sinistra e uno a destra
    return `<div class="ab"><div><h3>${r.sport}</h3><p class="pic">${r.n < 5 ? `Solo ${r.n}: pochi per fidarsi` : r.n + ' attività'}</p></div><div>`
      + `<svg height="64" viewBox="0 0 100 64" preserveAspectRatio="none" style="overflow:visible" aria-hidden="true"><rect x="${x(70)}" width="${x(180) - x(70)}" y="22" height="16" fill="var(--bg)"/><line x1="${x(r.partenza)}" x2="${x(r.arrivo)}" y1="30" y2="30" stroke="var(--ink)" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`
      + `<div style="position:relative;height:0" aria-hidden="true">${[['partenza', r.partenza, `<circle r="7" fill="var(--zona)" stroke="var(--ink)" stroke-width="3"/>`], ['arrivo', r.arrivo, `<circle r="8" fill="var(--ink)"/>`], ['min', r.minDopo, `<path d="${giuF}" fill="${r.minDopo === null ? 'none' : colore(stato(r.minDopo))}" stroke="var(--zona)" stroke-width="1.5"/>`]].filter(m => m[1] !== null).map(m => `<svg viewBox="-10 -10 20 20" style="position:absolute;width:20px;height:20px;left:calc(${x(m[1])}% - 10px);top:-44px">${m[2]}</svg><span style="position:absolute;left:calc(${x(m[1])}% - ${m[0] === 'min' || !stretti ? 24 : (m[0] === 'partenza') === (r.partenza >= r.arrivo) ? 6 : 42}px);width:48px;text-align:${m[0] === 'min' || !stretti ? 'center' : (m[0] === 'partenza') === (r.partenza >= r.arrivo) ? 'start' : 'end'};font-weight:600;top:${m[0] === 'min' ? '-22px' : '-68px'}">${m[1]}</span>`).join('')}</div>`
      + `<p class="pic">Durante ${r.cambio < 0 ? 'scendi di ' + -r.cambio : r.cambio > 0 ? 'sali di ' + r.cambio : 'resti uguale'} mg/dL. ${r.nDopo ? `Dopo, il minimo è ${r.minDopo}, a ${durata(r.minDopoMin)} dalla fine. Sotto 70 dopo ${r.sottoDopo} ${r.sottoDopo === 1 ? 'volta' : 'volte'} su ${r.nDopo}.` : 'Per le ore dopo mancano dati.'}</p></div></div>`;
  }).join('') + '<p class="pic dim" style="border-top:1px solid var(--line);padding-top:14px">Valori mediani in mg/dL. La fascia chiara va da 70 a 180. Descrivono il passato, non la prossima volta.</p>' : '<p>Appena ci sono un\'attività e la glicemia dello stesso giorno, qui compare il confronto per sport.</p>';
}
function pulizia(conferma) {
  $('pulizia').innerHTML = !haMio() ? '' : conferma ? '<span style="align-self:center">Cancello attività e glicemia da questo dispositivo?</span><button id="si">Sì, cancella</button><button id="no">No</button>' : `<button id="via">Cancella i miei dati</button><span class="dim" style="align-self:center">${mio.attivita.length} attività, ${mio.glicemia.length.toLocaleString('it-IT')} letture</span>`;
  if ($('via')) $('via').onclick = () => pulizia(true);
  if ($('no')) $('no').onclick = () => pulizia();
  if ($('si')) $('si').onclick = () => { mio = { attivita: [], glicemia: [] }; scelta = null; try { localStorage.removeItem(CHIAVE); } catch (_) { /* già vuota */ } $('esito').textContent = 'Dati cancellati. Sono tornati gli esempi.'; tutto(); };
}
function percorso() { const a = attuale(); if (!auto?.carica || !a || a.chiesto) return; a.chiesto = true; auto.carica(a).then(ok => { if (ok && attuale() === a) { mappa(); muovi(); } }); }
function tutto() { cur = null; lista(); scheda(); mappa(); grafico(); abit(); pulizia(); percorso(); }

/* ---------- comandi ---------- */
$('lista').onclick = e => { const b = e.target.closest('button'); if (!b) return; scelta = b.dataset.i; cur = null; for (const x of $('lista').children) x.setAttribute('aria-pressed', x === b); scheda(); mappa(); grafico(); percorso(); };
$('cursore').oninput = e => { if (scala) { cur = scala.da + (scala.al - scala.da) * e.target.value / 1000; muovi(); } };
const mira = e => { if (!scala) return; const r = $('grafico').getBoundingClientRect(), a = scala.x(scala.da), b = scala.x(scala.al); cur = scala.da + (scala.al - scala.da) * Math.max(0, Math.min(1, (e.clientX - r.left - a) / (b - a))); muovi(); };
$('grafico').onpointermove = mira; $('grafico').onpointerdown = mira;
for (const [id, v] of [['v1', true], ['v2', false]]) $(id).onclick = () => { larga = v; $('v1').setAttribute('aria-pressed', v); $('v2').setAttribute('aria-pressed', !v); grafico(); };
$('file').onchange = async e => {
  const F = [...e.target.files], box = $('esito'); box.textContent = 'Leggo i file…'; const righe = []; let nuova = null;
  for (const f of F) {
    try {
      if (f.size > 40e6) throw new Error('File troppo grande');
      for (const x of await leggiFile(f.name, await f.arrayBuffer())) {
        if (x.attivita) { mio.attivita = mio.attivita.filter(a => a.id !== x.attivita.id).concat(x.attivita).sort((a, b) => b.inizio - a.inizio); nuova = x.attivita.id; righe.push(`${f.name}: ${x.attivita.sport} del ${giorno(x.attivita.inizio)}`); }
        else { mio.glicemia = unisciGlicemia(mio.glicemia, x.glicemia); righe.push(`${f.name}: ${x.glicemia.length.toLocaleString('it-IT')} letture, dal ${giorno(x.glicemia[0][0])} al ${giorno(x.glicemia.at(-1)[0])}`); }
      }
    } catch (err) { righe.push(`${f.name}: non letto. ${err.message}`); }
  }
  e.target.value = ''; if (nuova) scelta = nuova;
  if (haMio() && !salva()) righe.push('Memoria del browser piena o bloccata: i dati spariscono quando chiudi la pagina.');
  tutto(); box.textContent = ''; for (const r of righe) { const d = document.createElement('div'); d.textContent = r; box.append(d); }
  if (nuova) scrollTo({ top: 0 });
};
let largh = 0; const oss = new ResizeObserver(() => { const w = innerWidth; if (w !== largh) { largh = w; mappa(); grafico(); } }); oss.observe(document.body);
window.mettiDati = d => { const prima = attuale()?.id, t = cur; auto = d; if (!d || !d.attivita.some(a => a.id === prima)) scelta = null; const tieni = d && scelta; tutto(); if (tieni) { cur = t; muovi(); } };
tutto();
}
