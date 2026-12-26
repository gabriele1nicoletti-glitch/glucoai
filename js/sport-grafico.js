// Dentro "Dettagli" di ogni seduta: percorso colorato secondo la glicemia e grafico da 1 ora prima a 6 ore dopo.
// La glicemia è quella di storico.js. Il percorso arriva da Intervals.icu, solo se su questo dispositivo c'è la chiave: mai scriverla nel codice.
const IC_CHIAVE = 'sport_intervals', IC_PERCORSI = 'glucoai_percorsi_v1', PERCORSI_MAX = 40;
const SG_COL = { bassa: 'var(--red)', ok: 'var(--green)', alta: 'var(--amber)' }, sgStato = v => v < 70 ? 'bassa' : v > 180 ? 'alta' : 'ok';
const icChiave = () => leggiMemoria(IC_CHIAVE) || '';
const sgOra = t => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
let percorsi = null, sgSedute = {};

// Glicemia in un momento: tra due blocchi di 5 minuti vicini, mai oltre un buco di 20 minuti
function sgValore(t) {
  const x = t / PASSO - storico.da - 0.5, i = Math.floor(x);
  let a = i, b = i + 1;
  while (a > i - 4 && !storico.v[a]) a--;
  while (b < i + 5 && !storico.v[b]) b++;
  const va = storico.v[a], vb = storico.v[b];
  if (va && vb) return b - a > 4 ? null : va + (vb - va) * (x - a) / (b - a);
  return va && x - a <= 2 ? va : vb && b - x <= 2 ? vb : null;
}
// Spezza la linea dove cambia lo stato, così il colore cambia nel punto giusto. v null = buco
function sgLinee(P, base, fine) {
  const out = []; let c = null;
  P.forEach(p => {
    if (p.v === null) { c = null; return; }
    const s = sgStato(p.v);
    if (!c || c.s !== s) { const u = c && c.p[c.p.length - 1]; c = { s, p: u ? [u] : [] }; out.push(c); }
    c.p.push(p);
  });
  return out.map(c => `<polyline points="${c.p.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${SG_COL[c.s]}" stroke-width="${c.s === 'ok' ? base : fine}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
}

function sgGrafico(s, W) {
  const H = 190, da = s.t0 - ORA_MS, a = Math.min(Date.now(), s.t1 + ORE_DOPO * ORA_MS), sx = 30, dx = W - 6, su = 18, giu = H - 22, P = [];
  for (let t = Math.ceil(da / 60000) * 60000; t <= a; t += 60000) P.push({ t, v: sgValore(t) });
  const V = P.filter(p => p.v !== null).map(p => p.v);
  if (V.length < 30) return { html: '<div class="item-sub">In queste ore il sensore non ha dati.</div>' };
  const alto = Math.max(200, ...V) + 12, basso = Math.min(55, ...V) - 5, X = t => sx + (t - da) / (a - da) * (dx - sx), Y = v => giu - (v - basso) / (alto - basso) * (giu - su);
  P.forEach(p => { p.x = X(p.t); p.y = p.v === null ? 0 : Y(p.v); });
  const dopo = P.filter(p => p.v !== null && p.t >= s.t1), m = dopo.length > 30 ? dopo.reduce((u, p) => p.v < u.v ? p : u) : null, passoOre = W < 420 ? 2 : 1, ore = [];
  for (let t = Math.ceil(da / ORA_MS) * ORA_MS; t < a; t += ORA_MS) if (new Date(t).getHours() % passoOre === 0 && X(t) > sx + 8 && X(t) < dx - 14) ore.push(t);
  return { X, Y, da, a, sx, dx, su, giu, html: `<svg class="sg-g" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Glicemia da un'ora prima a 6 ore dopo la seduta">
    <rect x="${X(s.t0)}" y="${su}" width="${X(s.t1) - X(s.t0)}" height="${giu - su}" fill="var(--card-3)"/><text x="${Math.max(sx + 24, (X(s.t0) + X(s.t1)) / 2)}" y="12" text-anchor="middle">${esc(s.sport)}</text>
    ${[70, 180].map(v => `<line x1="${sx}" x2="${dx}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--border-strong)" stroke-dasharray="3 4"/><text x="${sx - 5}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${ore.map(t => `<text x="${X(t)}" y="${H - 6}" text-anchor="middle">${sgOra(t)}</text>`).join('')}${sgLinee(P, 2, 3)}
    ${m && m.t > s.t1 + 600000 ? `<circle cx="${m.x}" cy="${m.y}" r="4" fill="${SG_COL[sgStato(m.v)]}" stroke="var(--card)" stroke-width="2"/>` : ''}<g class="sg-m"></g></svg>` };
}

function sgMappa(p, s, W) {
  const G = p.filter(x => x[1] !== null && x[2] !== null); // [secondi, lat, lon, battito]
  if (G.length < 10) return null;
  const H = Math.round(Math.min(260, W * 0.62)), m = 26, k = Math.cos(G[0][1] * Math.PI / 180), xs = G.map(x => x[2] * k), ys = G.map(x => -x[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), z = Math.min((W - 2 * m) / (x1 - x0 || 1e-9), (H - 2 * m) / (y1 - y0 || 1e-9));
  const Q = G.map((g, i) => { const t = s.t0 + g[0] * 1000; return { t, v: sgValore(t), x: W / 2 + (xs[i] - (x0 + x1) / 2) * z, y: H / 2 + (ys[i] - (y0 + y1) / 2) * z }; }), i = Q[0], f = Q[Q.length - 1];
  const vicini = Math.hypot(i.x - f.x, i.y - f.y) < 30, nome = (q, t) => `<text x="${q.x + (q.x > W * 0.6 ? -10 : 10)}" y="${q.y - 9}" text-anchor="${q.x > W * 0.6 ? 'end' : 'start'}">${t}</text>`;
  return { Q, html: `<svg class="sg-p" viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Percorso colorato secondo la glicemia"><polyline points="${Q.map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ')}" fill="none" stroke="var(--card-3)" stroke-width="10" stroke-linejoin="round" stroke-linecap="round"/>${sgLinee(Q, 4, 5)}
    <circle cx="${i.x}" cy="${i.y}" r="5" fill="var(--card)" stroke="var(--text)" stroke-width="2.5"/>${nome(i, vicini ? 'Partenza e arrivo' : 'Partenza')}${vicini ? '' : `<circle cx="${f.x}" cy="${f.y}" r="5" fill="var(--text)"/>${nome(f, 'Arrivo')}`}<g class="sg-m"></g></svg>` };
}

/* ---- Intervals: il percorso si scarica una volta, quando apri la seduta, e resta sul dispositivo ---- */
async function sgIntervals(percorso) {
  const r = await fetch('https://intervals.icu/api/v1/' + percorso, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + icChiave()) }, cache: 'no-store' });
  if (r.status === 401 || r.status === 403) { try { localStorage.removeItem(IC_CHIAVE); } catch (_) { /* già assente */ } throw new Error('chiave'); }
  if (!r.ok) throw new Error('risposta ' + r.status);
  return r.json();
}
async function sgPercorso(s) {
  percorsi = percorsi || leggiMemoria(IC_PERCORSI) || {};
  if (percorsi[s.t0]) return percorsi[s.t0];
  const g = t => new Date(t).toLocaleDateString('sv-SE'), att = (await sgIntervals(`athlete/0/activities?oldest=${g(s.t0 - 24 * ORA_MS)}&newest=${g(s.t0 + 24 * ORA_MS)}`)).find(a => Math.abs(Date.parse(a.start_date) - s.t0) < 180000);
  if (!att) return [];
  const S = {}; (await sgIntervals(`activity/${encodeURIComponent(att.id)}/streams.json?types=time,latlng,heartrate`)).forEach(x => { S[x.type] = x; });
  const T = S.time?.data || [], L = S.latlng, F = S.heartrate?.data || [], k = Math.max(1, Math.ceil(T.length / 250)), n = x => typeof x === 'number' ? Number(x.toFixed(5)) : null;
  const ll = i => !L ? [] : L.data2 ? [L.data[i], L.data2[i]] : Array.isArray(L.data?.[i]) ? L.data[i] : [];
  percorsi[s.t0] = T.map((t, i) => [t, n(ll(i)[0]), n(ll(i)[1]), F[i] || null]).filter((_, i) => i % k === 0 || i === T.length - 1);
  Object.keys(percorsi).sort().slice(0, -PERCORSI_MAX).forEach(x => delete percorsi[x]);
  scriviMemoria(IC_PERCORSI, percorsi);
  return percorsi[s.t0];
}

/* ---- Riquadro ---- */
function sgDisegna(box) {
  const s = sgSedute[box.dataset.t], W = Math.round(box.clientWidth); if (!s || !W) return;
  const g = sgGrafico(s, W);
  box.innerHTML = `<div class="sg-via"></div>${g.html}${g.X ? `<input type="range" class="sg-r" min="0" max="1000" aria-label="Scorri il tempo"><div class="item-sub sg-l"></div>` : ''}`;
  if (!g.X) return;
  let mappa = null, dati = [];
  const via = box.querySelector('.sg-via'), r = box.querySelector('.sg-r'), segna = t => {
    const v = sgValore(t), x = g.X(t), dentro = t >= s.t0 && t <= s.t1, col = v === null ? 'var(--muted)' : SG_COL[sgStato(v)], p = dentro && dati.length ? dati.reduce((b, q) => Math.abs(s.t0 + q[0] * 1000 - t) < Math.abs(s.t0 + b[0] * 1000 - t) ? q : b) : null;
    box.querySelector('.sg-g .sg-m').innerHTML = `<line x1="${x}" x2="${x}" y1="${g.su}" y2="${g.giu}" stroke="var(--text)"/>${v === null ? '' : `<circle cx="${x}" cy="${g.Y(v)}" r="5" fill="${col}" stroke="var(--text)" stroke-width="1.5"/>`}`;
    if (mappa) { const q = mappa.Q.reduce((b, z) => Math.abs(z.t - t) < Math.abs(b.t - t) ? z : b); box.querySelector('.sg-p .sg-m').innerHTML = dentro ? `<circle cx="${q.x}" cy="${q.y}" r="8" fill="${col}" stroke="var(--text)" stroke-width="2.5"/>` : ''; }
    const min = Math.round((t < s.t0 ? s.t0 - t : dentro ? t - s.t0 : t - s.t1) / 60000), quanto = min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
    box.querySelector('.sg-l').innerHTML = `${sgOra(t)}: <b class="${bgClass(v)}">${v === null ? 'nessun dato' : Math.round(v)}</b>${p && p[3] ? `, battito ${p[3]}` : ''}, ${quanto} ${t < s.t0 ? 'prima di partire' : dentro ? 'dalla partenza' : 'dopo la fine'}`;
    r.value = Math.round((t - g.da) / (g.a - g.da) * 1000);
  };
  const daX = e => { const q = box.querySelector('.sg-g').getBoundingClientRect(); segna(g.da + Math.max(0, Math.min(1, (e.clientX - q.left - g.sx) / (g.dx - g.sx))) * (g.a - g.da)); };
  r.oninput = () => segna(g.da + r.value / 1000 * (g.a - g.da));
  box.querySelector('.sg-g').onpointermove = daX; box.querySelector('.sg-g').onpointerdown = daX;
  let t = s.t0; for (let x = s.t0, m = 999; x <= s.t1; x += 60000) { const v = sgValore(x); if (v !== null && v < m) { m = v; t = x; } }
  segna(t);
  if (conPesi(s.prof)) return; // in palestra non c'è percorso
  if (!icChiave()) { sgChiedi(via, () => sgDisegna(box)); return; }
  via.innerHTML = '<div class="item-sub">Prendo il percorso…</div>';
  sgPercorso(s).then(p => { if (!box.isConnected) return; dati = p; mappa = sgMappa(p, s, W); via.innerHTML = mappa ? mappa.html : '<div class="item-sub">Per questa seduta non c\'è un percorso.</div>'; segna(g.da + r.value / 1000 * (g.a - g.da)); })
    .catch(e => { if (e.message === 'chiave') sgChiedi(via, () => sgDisegna(box), 'La chiave non è giusta, incollala di nuovo.'); else via.innerHTML = '<div class="item-sub">Percorso non disponibile: Intervals non risponde.</div>'; });
}
function sgChiedi(via, fatto, avviso) {
  via.innerHTML = `<form class="sg-k"><label>${avviso || 'Per vedere il percorso incolla la chiave di Intervals. Resta su questo dispositivo.'}<input type="password" autocomplete="off" placeholder="Chiave API"></label><button>Salva</button></form>`;
  via.firstChild.onsubmit = e => { e.preventDefault(); const k = e.target.querySelector('input').value.trim(); if (k) { scriviMemoria(IC_CHIAVE, k); fatto(); } };
}
// Si disegna solo quando apri i dettagli
document.getElementById('sportList').addEventListener('toggle', e => { const b = e.target.open && e.target.matches('.sp-det') && e.target.querySelector('.sg'); if (b) sgDisegna(b); }, true);
