// Riquadri della scheda GLICEMIA che si calcolano dallo storico del sensore: giorno tipo, tutti i giorni, cosa succede dopo.
/* Gli orari sono sempre quelli di Roma. I giorni in viaggio si vedono in "Tutti i giorni" ma restano fuori dagli altri conti:
   con un altro fuso colazione e notte cadrebbero nelle ore sbagliate. */
const VIAGGIO_FINO = '2026-12-08', GIORNI_TAPPETO = 28, BLOCCHI_G = 288;
const ORA_H = 3600000;
const hhmm = min => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min % 60)).padStart(2, '0')}`;
const giornoBreve = k => `${['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'][new Date(k + 'T12:00:00Z').getUTCDay()]} ${ddmm(k)}`;

// Ultimi n giorni, dal più vecchio a oggi: 288 valori da 5 minuti ciascuno, 0 = manca
function giorniRoma(n) {
  const oggi = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }), out = [];
  for (let i = n - 1; i >= 0; i--) {
    const k = spostaGiorno(oggi, -i), i0 = Math.round(romaMs(k + ' 00:00') / PASSO) - storico.da;
    const x = Array.from({ length: BLOCCHI_G }, (_, j) => storico.v[i0 + j] || 0), l = x.filter(v => v);
    const attese = i ? BLOCCHI_G : Math.max(1, Math.floor((Date.now() - romaMs(k + ' 00:00')) / PASSO));
    out.push({
      k, x, t0: romaMs(k + ' 00:00'), oggi: !i, n: l.length, valido: l.length / attese >= 0.7, viaggio: k <= VIAGGIO_FINO,
      tir: l.length ? l.filter(v => v >= 70 && v <= 180).length / l.length * 100 : null, sotto: l.filter(v => v < 70).length * 5
    });
  }
  return out;
}

/* ---- 1. Il tuo giorno tipo ---- */
const CELLE = 96; // un punto ogni 15 minuti
function giornoTipo(giorni) {
  const G = giorniRoma(giorni).filter(g => !g.viaggio && g.n >= BLOCCHI_G / 4);
  if (G.length < 5) return null;
  const grezzi = Array.from({ length: CELLE }, (_, c) => G.map(g => media(g.x.slice(c * 3, c * 3 + 3).filter(v => v))).filter(v => v !== null));
  const liscia = p => {
    const y = grezzi.map(l => l.length >= 4 ? quantile(l, p) : null);
    return y.map((_, i) => media([-2, -1, 0, 1, 2].map(d => y[(i + d + CELLE) % CELLE]).filter(v => v !== null)));
  };
  // giorni con almeno 15 minuti sotto 70 in ogni finestra di 2 ore, a passi di mezz'ora
  const rischio = Array.from({ length: 48 }, (_, h) => {
    const i = h * 6, f = G.map(g => Array.from({ length: 24 }, (_, j) => g.x[(i + j) % BLOCCHI_G])).filter(l => l.filter(v => v).length >= 12);
    return { h: h * 30, n: f.length, con: f.filter(l => l.filter(v => v && v < 70).length >= 3).length };
  }).filter(r => r.h <= 22 * 60 && r.n >= 5);
  return { n: G.length, p10: liscia(0.1), p25: liscia(0.25), p50: liscia(0.5), p75: liscia(0.75), p90: liscia(0.9), rischio };
}

function renderGiornoTipo() {
  const box = document.getElementById('tipoBox'), tag = document.getElementById('tipoTag'), attesa = avvisoStorico();
  if (attesa) { box.innerHTML = attesa; return; }
  const T = giornoTipo(state.win === '30' ? 30 : state.win === '7' ? 7 : 14);
  tag.textContent = T ? `${T.n} GIORNI` : '--';
  if (!T || T.p50.some(v => v === null)) { box.innerHTML = '<div class="item-sub">Servono almeno 5 giorni con il sensore.</div>'; return; }
  const W = larghezzaGrafico(), H = 190, pL = 28, pR = 6, pT = 8, pB = 20, lo = 40, hi = Math.max(220, ...T.p90) + 8;
  const X = i => pL + i / CELLE * (W - pL - pR), Y = v => pT + (1 - (limita(v, lo, hi) - lo) / (hi - lo)) * (H - pT - pB);
  const giro = a => [...a, a[0]], linea = a => giro(a).map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  const fascia = (a, b) => linea(b) + giro(a).map((v, i) => [X(i), Y(v)]).reverse().map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('') + 'Z';
  const ore = [0, 6, 12, 18, 24].map(h => `<line x1="${X(h * 4)}" x2="${X(h * 4)}" y1="${pT}" y2="${H - pB}" stroke="rgba(148,163,184,.10)"/><text x="${limita(X(h * 4), pL + 8, W - pR - 10)}" y="${H - 5}" fill="#94a3b8" font-size="10" text-anchor="middle">${h}</text>`).join('');
  const alto = T.p50.indexOf(Math.max(...T.p50)), larg = T.p75.map((v, i) => v - T.p25[i]);
  const peggio = T.rischio.length ? T.rischio.reduce((a, b) => b.con / b.n > a.con / a.n ? b : a) : null;
  // le tre ore di fila in cui i giorni si somigliano di più
  const tre = larg.map((_, i) => media(Array.from({ length: 12 }, (_, j) => larg[(i + j) % CELLE]))), calmo = tre.indexOf(Math.min(...tre));
  box.innerHTML = `<div class="readout sc-ro"></div>
    <svg viewBox="0 0 ${W} ${H}" style="touch-action:pan-y" role="img" aria-label="Glicemia tipica ora per ora">
      <defs><linearGradient id="gTipo" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${H}">
        <stop offset="${Y(180) / H}" stop-color="#f59e0b"/><stop offset="${Y(180) / H}" stop-color="#22c55e"/>
        <stop offset="${Y(70) / H}" stop-color="#22c55e"/><stop offset="${Y(70) / H}" stop-color="#ef4444"/></linearGradient></defs>
      ${T.n >= 10 ? `<path d="${fascia(T.p10, T.p90)}" fill="url(#gTipo)" opacity=".16"/>` : ''}
      <path d="${fascia(T.p25, T.p75)}" fill="url(#gTipo)" opacity=".36"/>
      ${[70, 180].map(v => `<line x1="${pL}" x2="${W - pR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${v === 70 ? '#ef4444' : '#64748b'}" stroke-opacity=".7" stroke-dasharray="3,3"/><text x="${pL - 5}" y="${Y(v) + 3}" fill="${v === 70 ? '#ef4444' : '#94a3b8'}" font-size="10" text-anchor="end">${v}</text>`).join('')}
      ${ore}<path d="${linea(T.p50)}" fill="none" stroke="#f8fafc" stroke-width="2.4" stroke-linejoin="round"/>
      <circle cx="${X(alto).toFixed(1)}" cy="${Y(T.p50[alto]).toFixed(1)}" r="4" fill="#f8fafc" stroke="#050810" stroke-width="1.5"/>
      <line class="cur" y1="${pT}" y2="${H - pB}" stroke="#f8fafc" stroke-opacity=".5" visibility="hidden"/>
    </svg>
    <div class="sp-celle sc-tre">
      <div class="sp-c"><span>Più alta</span><b>${hhmm(alto * 15)}</b><span>di solito ${Math.round(T.p50[alto])}</span></div>
      <div class="sp-c ${peggio && peggio.con ? 'no' : 'ok'}"><span>Più ipo</span><b>${peggio && peggio.con ? `${hhmm(peggio.h).slice(0, 5)}–${hhmm(peggio.h + 120).slice(0, 5)}` : 'nessuna'}</b><span>${peggio && peggio.con ? `${peggio.con} giorni su ${peggio.n}` : 'in questi giorni'}</span></div>
      <div class="sp-c ok"><span>Più regolare</span><b>${hhmm(calmo * 15)}–${hhmm(calmo * 15 + 180)}</b><span>giorni simili</span></div>
    </div>`;
  const ro = box.querySelector('.readout'), svg = box.querySelector('svg'), cur = box.querySelector('.cur');
  const base = 'Linea: il valore di mezzo. Fascia: metà dei giorni. Tocca un\'ora.';
  ro.textContent = base;
  const muovi = e => {
    const r = svg.getBoundingClientRect(), i = limita(Math.floor(((e.clientX - r.left) / r.width * W - pL) / (W - pL - pR) * CELLE), 0, CELLE - 1);
    cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.setAttribute('visibility', 'visible');
    ro.innerHTML = `<strong>${hhmm(i * 15)}</strong> di solito ${Math.round(T.p50[i])}, metà dei giorni tra ${Math.round(T.p25[i])} e ${Math.round(T.p75[i])}`;
  };
  svg.addEventListener('pointermove', muovi); svg.addEventListener('pointerdown', muovi);
  svg.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); ro.textContent = base; });
}

/* ---- 2. Tutti i giorni, ora per ora ---- */
const COL_T = { basso: '#ef4444', ok: '#177f43', alto: '#f59e0b', vuoto: '#141c2c', sport: '#a78bfa' };
// I tre giorni chiusi più recenti sono i migliori tre di fila? Altrimenti si dice quali lo sono stati
function treMigliori(G) {
  const C = G.filter(g => !g.oggi && g.valido), m = i => media(C.slice(i, i + 3).map(g => g.tir));
  if (C.length < 9) return '';
  const tutti = C.slice(0, -2).map((_, i) => m(i)), top = tutti.indexOf(Math.max(...tutti)), ult = tutti.length - 1;
  const nomi = i => `${ddmm(C[i].k)}, ${ddmm(C[i + 1].k)} e ${ddmm(C[i + 2].k)}`;
  if (top === ult) return `<strong class="c-green">I tuoi migliori tre giorni di fila sono gli ultimi tre</strong>: ${Math.round(tutti[ult])}% nel range (${nomi(ult)}).`;
  return `I tuoi migliori tre giorni di fila: <strong>${nomi(top)}</strong>, ${Math.round(tutti[top])}% nel range. Gli ultimi tre: ${Math.round(tutti[ult])}%.`;
}

function renderTappeto() {
  const box = document.getElementById('tappetoBox'), attesa = avvisoStorico();
  if (attesa) { box.innerHTML = attesa; return; }
  const tutti = giorniRoma(GIORNI_TAPPETO), primo = tutti.findIndex(g => g.n), G = tutti.slice(primo < 0 ? tutti.length : primo).reverse();
  if (!G.length) { box.innerHTML = '<div class="item-sub">Nessuna lettura del sensore.</div>'; return; }
  const W = larghezzaGrafico(), pL = 36, pR = 28, pT = 16, R = 12, taglio = G.findIndex(g => g.viaggio), salto = taglio > 0 ? 18 : 0;
  const yR = i => pT + i * R + (taglio > 0 && i >= taglio ? salto : 0), H = yR(G.length - 1) + R + 2, cw = (W - pL - pR) / CELLE, dpr = Math.min(3, window.devicePixelRatio || 1);
  const frase = treMigliori(tutti);
  box.innerHTML = `${frase ? `<div class="spunto">${frase}</div>` : ''}<div class="readout sc-ro">Ogni riga è un giorno, da mezzanotte a mezzanotte. Toccala per leggerla.</div>
    <canvas width="${Math.round(W * dpr)}" height="${Math.round(H * dpr)}" style="width:100%;display:block;touch-action:pan-y" role="img" aria-label="Glicemia di ${G.length} giorni, ora per ora"></canvas>
    <div class="legend"><span><i style="background:${COL_T.basso}"></i>sotto 70</span><span><i style="background:${COL_T.ok}"></i>nel range</span><span><i style="background:${COL_T.alto}"></i>sopra 180</span><span><i class="ln" style="background:${COL_T.sport}"></i>sport</span><span>a destra: % nel range</span></div>`;
  const cv = box.querySelector('canvas'), c = cv.getContext('2d'), ro = box.querySelector('.readout');
  const sport = (state.hud?.recentSport || []).map(s => { const a = romaMs(s.dt); return [a, a + Number(s.dur) * 60000]; });
  const disegnaT = sel => {
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.font = '10px system-ui, sans-serif'; c.textBaseline = 'middle';
    c.fillStyle = '#94a3b8'; c.textAlign = 'center';
    [0, 6, 12, 18, 24].forEach(h => c.fillText(h, limita(pL + h * 4 * cw, pL + 4, W - pR - 6), 6));
    G.forEach((g, i) => {
      const y = yR(i);
      for (let k = 0; k < CELLE; k++) {
        const l = g.x.slice(k * 3, k * 3 + 3).filter(v => v), m = media(l);
        c.fillStyle = !l.length ? COL_T.vuoto : Math.min(...l) < 70 ? COL_T.basso : m > 180 ? COL_T.alto : COL_T.ok;
        const u = Math.round((pL + k * cw) * dpr) / dpr; c.fillRect(u, y, Math.round((pL + (k + 1) * cw) * dpr) / dpr - u, R - 2);
      }
      c.fillStyle = COL_T.sport;
      sport.forEach(([a, b]) => { const u = Math.max(a, g.t0), z = Math.min(b, g.t0 + GIORNO_MS); if (z > u) c.fillRect(pL + (u - g.t0) / GIORNO_MS * CELLE * cw, y + R - 5, (z - u) / GIORNO_MS * CELLE * cw, 3); });
      c.textAlign = 'right'; c.fillStyle = i === sel ? '#f8fafc' : '#94a3b8'; c.fillText(g.oggi ? 'oggi' : ddmm(g.k), pL - 5, y + R / 2 - 1);
      if (g.valido) { c.fillStyle = g.tir >= 90 ? '#22c55e' : i === sel ? '#f8fafc' : '#94a3b8'; c.fillText(Math.round(g.tir), W - 4, y + R / 2 - 1); }
      if (i === sel) { c.strokeStyle = '#f8fafc'; c.lineWidth = 1; c.strokeRect(pL - 0.5, y - 0.5, CELLE * cw + 1, R - 1); }
    });
    if (taglio > 0) { c.textAlign = 'left'; c.fillStyle = '#64748b'; c.fillText('In viaggio, con le ore italiane', pL, yR(taglio) - 9); }
  };
  disegnaT(-1);
  const tocca = e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
    const i = G.findIndex((_, j) => y >= yR(j) - 1 && y < yR(j) + R - 1);
    if (i < 0) return;
    const g = G[i], b = limita(Math.floor((x - pL) / cw / CELLE * BLOCCHI_G), 0, BLOCCHI_G - 1), v = g.x[b];
    disegnaT(i);
    ro.innerHTML = `<strong>${g.oggi ? 'Oggi' : giornoBreve(g.k)}</strong> alle ${hhmm(b * 5)}: ${v || 'nessun dato'}${g.tir === null ? '' : ` · giornata ${Math.round(g.tir)}% nel range${g.sotto ? `, ${durataTesto(g.sotto)} sotto 70` : ', mai sotto 70'}`}`;
  };
  cv.addEventListener('pointerdown', tocca); cv.addEventListener('pointermove', tocca);
}

/* ---- 3. Cosa succede dopo ---- */
const PRINCIPALI = ['Colazione', 'Pranzo', 'Cena'], CASI_MIN = 4;
// Pasti principali da 20 g in su, con cosa è successo dopo: sopra 180 entro 3 ore, ipo da 30 minuti a 5 ore (o fino al pasto principale dopo)
function pastiConEsito() {
  const ipo = episodiIpo(), l = (state.hud?.dietMeals || []).map(m => ({ t: romaMs(`${m.d} ${m.h}`), d: m.d, f: m.f, g: m.r > 0 ? m.r : m.c })).filter(m => m.t && m.d > VIAGGIO_FINO).sort((a, b) => a.t - b.t);
  const M = l.filter(m => PRINCIPALI.includes(m.f) && m.g >= 20), ora = Date.now();
  // due voci dello stesso pasto entro 90 minuti contano come una sola
  const uniti = [];
  M.forEach(m => { const p = uniti[uniti.length - 1]; if (p && p.f === m.f && m.t - p.t < 1.5 * ORA_H) p.g += m.g; else uniti.push({ ...m }); });
  uniti.forEach((m, i) => {
    const fine = Math.min(m.t + 5 * ORA_H, uniti[i + 1] ? uniti[i + 1].t : Infinity), tre = Math.min(m.t + 3 * ORA_H, fine);
    m.alto = tre < ora && coperta(m.t, tre) && tre - m.t >= 1.5 * ORA_H ? Math.max(...letture(m.t, tre)) > 180 : null;
    m.basso = fine < ora && coperta(m.t, fine) && fine - m.t >= 2.5 * ORA_H ? ipo.some(e => e.t >= m.t + ORA_H / 2 && e.t < fine) : null;
  });
  return uniti;
}
// Correzioni di un'ipo: quelle entro 45 minuti dalla prima si sommano, poi si guarda il massimo nelle 3 ore dopo
function correzioni() {
  const l = (state.hud?.dietMeals || []).filter(m => m.f === 'Correzione_Ipo' && m.d > VIAGGIO_FINO).map(m => ({ t: romaMs(`${m.d} ${m.h}`), g: m.r > 0 ? m.r : m.c })).sort((a, b) => a.t - b.t), out = [];
  l.forEach(m => { const p = out[out.length - 1]; if (p && m.t - p.ult <= 45 * 60000) { p.g += m.g; p.ult = m.t; } else out.push({ ...m, ult: m.t }); });
  return out.filter(m => m.ult + 3 * ORA_H < Date.now() && coperta(m.ult, m.ult + 3 * ORA_H)).map(m => ({ ...m, max: Math.max(...letture(m.ult, m.ult + 3 * ORA_H)) }));
}
const conta = (l, campo) => { const v = l.filter(m => m[campo] !== null); return { n: v.length, con: v.filter(m => m[campo]).length }; };

function renderDopo() {
  const box = document.getElementById('dopoBox'), attesa = avvisoStorico();
  if (attesa) { box.innerHTML = attesa; return; }
  const M = pastiConEsito(), C = correzioni(), parti = [];
  document.getElementById('dopoTag').textContent = M.length ? `DAL ${ddmm(M[0].d)}` : '--';
  const cella = r => r.n < CASI_MIN ? '<div class="sp-c"><b>--</b></div>' : `<div class="sp-c ${!r.con ? 'ok' : r.con / r.n < 0.34 ? 'mid' : 'no'}"><b>${r.con} su ${r.n}</b></div>`;
  const righe = PRINCIPALI.map(f => ({ f, a: conta(M.filter(m => m.f === f), 'alto'), b: conta(M.filter(m => m.f === f), 'basso') })).filter(r => r.a.n >= CASI_MIN || r.b.n >= CASI_MIN);
  if (righe.length) parti.push(`<div class="sc-t">Dopo ogni pasto</div>
    <div class="sc-pasti"><span></span><span>Sopra 180</span><span>Ipo dopo</span>${righe.map(r => `<span>${r.f}</span>${cella(r.a)}${cella(r.b)}`).join('')}</div>`);
  const barre = (titolo, frase, gruppi, colore) => {
    const g = gruppi.filter(x => x.n >= CASI_MIN);
    if (g.length < 2) return;
    parti.push(`<div class="sc-t">${titolo}</div><div class="item-sub sc-f">${frase(g)}</div>${g.map(x => `<div class="sc-b"><span>${x.l}</span><div class="cross-bar"><div style="width:${(x.con / x.n * 100).toFixed(0)}%;background:${colore}"></div></div><b>${x.con} su ${x.n}</b></div>`).join('')}`);
  };
  const quota = x => x.con / x.n, taglia = (a, b) => conta(M.filter(m => m.g >= a && m.g < b), 'basso');
  barre('Più il piatto è grande, più ipo?', g => { const d = quota(g[g.length - 1]) - quota(g[0]); return d >= 0.2 ? 'Sì: quante volte sei sceso sotto 70 dopo il pasto.' : d <= -0.2 ? 'No, è il contrario: quante volte sei sceso sotto 70 dopo il pasto.' : 'Nessuna differenza chiara. Quante volte sei sceso sotto 70 dopo il pasto.'; },
    [{ l: 'Meno di 60 g', ...taglia(0, 60) }, { l: 'Da 60 a 79 g', ...taglia(60, 80) }, { l: 'Da 80 g in su', ...taglia(80, 1e9) }], 'var(--red)');
  const rimb = l => ({ n: l.length, con: l.filter(m => m.max > 180).length }), poco = C.filter(m => m.g <= 16), tanto = C.filter(m => m.g > 16), med = l => l.length ? Math.round(quantile(l.map(m => m.max), 0.5)) : '--';
  if (C.length >= CASI_MIN) {
    const tot = rimb(C);
    parti.push(`<div class="sc-t">Dopo aver corretto un'ipo</div><div class="item-sub sc-f">Nelle 3 ore dopo sei salito sopra 180 <strong>${tot.con} ${tot.con === 1 ? 'volta' : 'volte'} su ${tot.n}</strong>. Massimo tipico ${med(C)}.</div>
      ${[['Fino a 16 g', poco], ['Più di 16 g', tanto]].filter(x => x[1].length >= CASI_MIN).map(([l, a]) => { const r = rimb(a); return `<div class="sc-b"><span>${l}</span><div class="cross-bar"><div style="width:${(r.con / r.n * 100).toFixed(0)}%;background:var(--amber)"></div></div><b>${r.con} su ${r.n}</b></div>`; }).join('')}`);
  }
  box.innerHTML = parti.length ? parti.join('') + '<div class="item-sub mt">Pochi casi e più cause insieme: sono indizi da tenere d\'occhio, non dosi da cambiare.</div>' : `<div class="item-sub">Ancora pochi pasti per un confronto: ne servono almeno ${CASI_MIN} per gruppo.</div>`;
  box.querySelectorAll('.sc-t')[0]?.classList.add('primo');
}
