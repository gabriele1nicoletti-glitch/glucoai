// Scheda SALUTE. Qui ci sono anche funzioni usate dalle altre schede: f1, media, giorni, quantile.
/* ---------- TAB 3: SALUTE ---------- */
const TARGET_SONNO = 7.5;
const GIORNO_MS = 86400000;
const f1 = v => (v === null || v === undefined || isNaN(v)) ? '--' : String(Math.round(v * 10) / 10).replace('.', ',');
const segno = v => (v > 0 ? '+' : '') + String(v).replace('.', ',').replace('-', '−');
const media = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;

function oggiKey() { return String(state.hud?.updatedAt || new Date().toISOString()).slice(0, 10); }
function spostaGiorno(key, n) { return new Date(Date.parse(key + 'T12:00:00Z') + n * GIORNO_MS).toISOString().slice(0, 10); }
function ultimiGiorni(n) { const t = oggiKey(); return Array.from({ length: n }, (_, i) => spostaGiorno(t, i - n + 1)); }
function ddmm(key) { return key.slice(8, 10) + '/' + key.slice(5, 7); }

// Le serie arrivano come MM-gg: si ricostruisce l'anno partendo da oggi
function mappaSerie(series, campo) {
  const t = oggiKey(), anno = Number(t.slice(0, 4)), out = {};
  (series || []).forEach(p => {
    const v = Number(p[campo || 'v']);
    if (isNaN(v)) return;
    out[(p.d > t.slice(5) ? anno - 1 : anno) + '-' + p.d] = v;
  });
  return out;
}
function valori(map, days) { return days.map(d => map[d]).filter(v => typeof v === 'number'); }
function media7(map, key) {
  const v = valori(map, Array.from({ length: 7 }, (_, i) => spostaGiorno(key, i - 6)));
  return v.length >= 4 ? media(v) : null;
}
function quantile(arr, p) {
  const a = arr.slice().sort((x, y) => x - y), i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
}
const limita = (v, a, b) => Math.max(a, Math.min(b, v));

function datiSalute() {
  const iv = state.hud?.intervals || {};
  const sonno = {};
  Object.entries(iv.sleepByDay || {}).forEach(([k, v]) => { if (!isNaN(Number(v))) sonno[k] = Number(v); });
  const sport = {};
  (state.hud?.sportDays || (state.hud?.recentSport || []).map(s => ({ d: String(s.dt).slice(0, 10), m: Number(s.dur) || 0, f: s.prof === 'Forza' ? 1 : 0 })))
    .forEach(s => {
      const g = sport[s.d] || (sport[s.d] = { forza: 0, aero: 0, nForza: 0 });
      if (s.f) { g.forza += s.m; g.nForza++; } else g.aero += s.m;
    });
  return { iv, sonno, sport, hrv: mappaSerie(iv.hrvSeries), rhr: mappaSerie(iv.rhrSeries), ctl: mappaSerie(iv.loadSeries, 'c'), atl: mappaSerie(iv.loadSeries, 'a') };
}

function sommaSport(D, days) {
  const s = { aero: 0, forza: 0, nForza: 0, min: 0 };
  days.forEach(d => { const g = D.sport[d]; if (g) { s.aero += g.aero; s.forza += g.forza; s.nForza += g.nForza; s.min += g.aero + g.forza; } });
  return s;
}

// Indice personale 0–100: ogni voce è confrontata con i 30 giorni precedenti, non con valori di altri
function calcolaProntezza(D) {
  const t = oggiKey(), prima = ultimiGiorni(31).slice(0, -1), voci = [];
  const contro = (map, verso) => {
    const base = valori(map, prima), v = map[t];
    if (typeof v !== 'number' || base.length < 10) return null;
    const med = quantile(base, 0.5), sd = Math.max((quantile(base, 0.75) - quantile(base, 0.25)) / 1.349, med * 0.03);
    return { v, med, p: limita(75 + verso * 25 * (v - med) / sd, 0, 100) };
  };
  const h = contro(D.hrv, 1), r = contro(D.rhr, -1), s = D.sonno[t], s7 = media7(D.sonno, t), acwr = Number(D.iv.acwr);
  voci.push({ nome: 'HRV', peso: 35, p: h && h.p, txt: h ? `${f1(h.v)} · tuo solito ${f1(h.med)}` : 'manca il dato di oggi' });
  voci.push({ nome: 'Battito a riposo', peso: 20, p: r && r.p, txt: r ? `${f1(r.v)} bpm · tuo solito ${f1(r.med)}` : 'manca il dato di oggi' });
  const pS = x => limita((x - 4) / (TARGET_SONNO - 4) * 100, 0, 100);
  voci.push({ nome: 'Sonno', peso: 25, p: typeof s === 'number' ? (s7 === null ? pS(s) : pS(s) * 0.7 + pS(s7) * 0.3) : null, txt: typeof s === 'number' ? `${f1(s)} h stanotte · ${f1(s7)} h media 7G` : 'manca la notte scorsa' });
  voci.push({ nome: 'Carico', peso: 20, p: acwr > 0 ? (acwr < 0.8 ? limita(100 - (0.8 - acwr) * 100, 0, 100) : acwr > 1.3 ? limita(100 - (acwr - 1.3) * 200, 0, 100) : 100) : null, txt: acwr > 0 ? `rapporto ${f1(D.iv.atl)} / ${f1(D.iv.ctl)} = ${String(D.iv.acwr).replace('.', ',')}` : 'manca il dato' });
  const ok = voci.filter(v => v.p !== null), peso = ok.reduce((a, v) => a + v.peso, 0);
  return { voci, tot: peso >= 55 ? Math.round(ok.reduce((a, v) => a + v.p * v.peso, 0) / peso) : null };
}
function livello(p) {
  if (p === null) return { t: 'Dati insufficienti', c: 'var(--dim)' };
  if (p >= 75) return { t: 'Ben recuperato', c: 'var(--green)' };
  if (p >= 55) return { t: 'Nella norma', c: 'var(--accent)' };
  if (p >= 40) return { t: 'Recupero parziale', c: 'var(--amber)' };
  return { t: 'Poco recuperato', c: 'var(--red)' };
}

function renderProntezza(D) {
  const R = calcolaProntezza(D), L = livello(R.tot), giro = 2 * Math.PI * 52;
  const validi = R.voci.filter(v => v.p !== null).sort((a, b) => a.p - b.p);
  const giu = validi.filter(v => v.p < 60).map(v => v.nome.toLowerCase().replace('hrv', 'HRV'));
  const g = D.sport[oggiKey()];
  const frase = R.tot === null ? 'Servono almeno HRV e un altro dato di oggi per calcolarlo.'
    : (giu.length ? `A tirarlo giù: ${giu.join(', ')}.` : 'Nessuna voce sotto il tuo solito.');
  document.getElementById('readyCard').innerHTML = `
    <div class="card-title"><span>RECUPERO DI OGGI</span><span class="tag-sub">${ddmm(oggiKey())}</span></div>
    <div class="ready-top">
      <svg class="ready-ring" viewBox="0 0 124 124" role="img" aria-label="Recupero ${R.tot ?? 'non disponibile'} su 100">
        <circle cx="62" cy="62" r="52" fill="none" stroke="rgba(148,163,184,.14)" stroke-width="10"/>
        <circle cx="62" cy="62" r="52" fill="none" style="stroke:${L.c}" stroke-width="10" stroke-linecap="round"
          stroke-dasharray="${(giro * (R.tot || 0) / 100).toFixed(1)} ${giro.toFixed(1)}" transform="rotate(-90 62 62)" ${R.tot ? '' : 'visibility="hidden"'}/>
        <text x="62" y="69" text-anchor="middle" font-size="36" font-weight="800" fill="#f8fafc">${R.tot ?? '--'}</text>
        <text x="62" y="86" text-anchor="middle" font-size="11" fill="#94a3b8">su 100</text>
      </svg>
      <div>
        <div class="ready-lvl" style="color:${L.c}">${L.t}</div>
        <div class="item-sub">${frase}${g ? ` Oggi già ${g.forza + g.aero} min di attività.` : ''}</div>
      </div>
    </div>
    <div class="ready-rows">${R.voci.map(v => `
      <div class="ready-row">
        <div class="ready-name">${v.nome}<span>${v.txt}</span></div>
        <div class="ready-track"><div style="width:${v.p === null ? 0 : Math.max(3, v.p)}%;background:${v.p === null ? 'transparent' : v.p >= 75 ? 'var(--green)' : v.p >= 55 ? 'var(--accent)' : v.p >= 40 ? 'var(--amber)' : 'var(--red)'}"></div></div>
        <div class="ready-n">${v.p === null ? '--' : Math.round(v.p)}</div>
      </div>`).join('')}</div>
    <details class="how"><summary>Come si calcola</summary>
      <p>HRV 35%, sonno 25%, battito a riposo 20%, carico 20%. HRV e battito sono confrontati con la mediana dei tuoi 30 giorni precedenti: 75 = il tuo solito. Il sonno vale 100 da ${f1(TARGET_SONNO)} h in su, il carico vale 100 quando il rapporto fatica/forma sta tra 0,8 e 1,3. Se manca un dato, gli altri pesano di più.</p>
      <p>È un indice personale, non un parametro clinico, e non considera la glicemia.</p>
    </details>`;
}

function renderSettimana(D) {
  const g7 = ultimiGiorni(7), g30 = ultimiGiorni(30);
  const s7 = valori(D.sonno, g7), h7 = valori(D.hrv, g7), r7 = valori(D.rhr, g7);
  const { min: min7, nForza: forza } = sommaSport(D, g7), min30 = sommaSport(D, g30).min / 30 * 7;
  const spark = (map, col) => {
    const v = g30.map((d, i) => [i, map[d]]).filter(p => typeof p[1] === 'number');
    if (v.length < 3) return '';
    const ys = v.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
    return `<svg class="spark" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><path d="${v.map((p, i) => (i ? 'L' : 'M') + (p[0] / 29 * 118 + 1).toFixed(1) + ',' + (24 - (p[1] - lo) / Math.max(0.1, hi - lo) * 22).toFixed(1)).join(' ')}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
  };
  const sportMap = {}; g30.forEach(d => { const g = D.sport[d]; sportMap[d] = g ? g.forza + g.aero : 0; });
  const box = (lbl, val, unita, diff, buono, sub, sparkSvg) => {
    const cls = diff === null || Math.abs(diff) < 0.05 ? '' : (buono === 0 ? '' : (diff * buono > 0 ? 'c-green' : 'c-amber'));
    return `<div class="check-card">
      <div class="check-lbl">${lbl}</div>
      <div class="check-val">${val} <span class="unit">${unita}</span></div>
      <div class="check-sub"><strong class="${cls}">${diff === null ? '--' : segno(diff)}</strong> vs 30G${sub ? ' · ' + sub : ''}</div>${sparkSvg}</div>`;
  };
  const d1 = (a, b) => a === null || b === null ? null : Math.round((a - b) * 10) / 10;
  const m = a => media(a);
  document.getElementById('healthChecksGrid').innerHTML =
    box('Sonno', f1(m(s7)), 'h/notte', d1(m(s7), m(valori(D.sonno, g30))), 1, `${s7.filter(v => v < 6.5).length} sotto 6,5 h`, spark(D.sonno, '#a78bfa')) +
    box('HRV', f1(m(h7)), 'ms', d1(m(h7), m(valori(D.hrv, g30))), 1, '', spark(D.hrv, '#22c55e')) +
    box('Battito a riposo', f1(m(r7)), 'bpm', d1(m(r7), m(valori(D.rhr, g30))), -1, '', spark(D.rhr, '#f59e0b')) +
    box('Movimento', min7, 'min', Math.round(min7 - min30), 0, `${forza} sedut${forza === 1 ? 'a' : 'e'} di pesi`, spark(sportMap, '#38bdf8'));
}

function renderIncroci(D) {
  const t = oggiKey(), bars = state.hud?.analytics?.['30']?.dailyBars || [], anno = Number(t.slice(0, 4));
  const gg = bars.map(b => {
    const md = b.d.slice(3, 5) + '-' + b.d.slice(0, 2);
    return { k: (md > t.slice(5) ? anno - 1 : anno) + '-' + md, tir: b.i, tbr: b.b };
  }).filter(x => x.k !== t);
  const band = pctRange(D.iv.hrvSeries);
  const casi = [
    ['Sonno', 'Dopo notti ≥7 h', x => D.sonno[x.k] >= 7, 'Dopo notti <6,5 h', x => D.sonno[x.k] < 6.5],
    ['Attività', 'Giorni con sport', x => !!D.sport[x.k], 'Giorni senza sport', x => !D.sport[x.k]]
  ];
  if (band) casi.push(['HRV', 'HRV nella norma o sopra', x => D.hrv[x.k] >= band.p25, 'HRV sotto la norma', x => D.hrv[x.k] < band.p25]);
  const MIN = 4;
  document.getElementById('crossBox').innerHTML = casi.map(([tit, la, fa, lb, fb]) => {
    const A = gg.filter(fa), B = gg.filter(fb);
    if (A.length < MIN || B.length < MIN) return `<div class="cross"><div class="cross-t">${tit}</div><div class="item-sub">Ancora pochi giorni per un confronto (${A.length} contro ${B.length}, ne servono almeno ${MIN} per gruppo).</div></div>`;
    const riga = (l, G) => {
      const ti = Math.round(media(G.map(x => x.tir))), tb = media(G.map(x => x.tbr));
      return `<div class="cross-r"><div class="cross-l">${l.replace('<', '&lt;')}<span>${G.length} giorni</span></div>
        <div class="cross-bar"><div style="width:${ti}%"></div></div>
        <div class="cross-v"><strong>${ti}%</strong><span>ipo ${f1(tb)}%</span></div></div>`;
    };
    return `<div class="cross"><div class="cross-t">${tit}</div>${riga(la, A)}${riga(lb, B)}</div>`;
  }).join('');
}

// Larghezza reale della scheda: così i testi dei grafici restano leggibili anche sul telefono
function larghezzaGrafico() { return Math.max(280, Math.min(720, document.documentElement.clientWidth) - 24 - 32); }

function graficoGiorni(elId, o) {
  const wrap = document.getElementById(elId), days = o.days, n = days.length;
  const serie = o.serie.filter(s => valori(s.map, days).length >= 2);
  if (!serie.length) { wrap.innerHTML = '<div class="item-sub">Dati insufficienti</div>'; return; }
  const W = larghezzaGrafico(), H = o.h || 158, pL = 30, pR = 6, pT = 10, pB = 20, bw = (W - pL - pR) / n;
  const tutti = serie.flatMap(s => valori(s.map, days));
  const lo = o.min ?? Math.floor(Math.min(...tutti) * 0.93), hi = o.max ?? Math.ceil(Math.max(...tutti) * 1.05);
  const X = i => pL + (i + 0.5) * bw, Y = v => pT + (1 - (limita(v, lo, hi) - lo) / Math.max(0.1, hi - lo)) * (H - pT - pB);
  const passo = [1, 2, 5, 10, 20, 25, 50, 60, 100].find(p => (hi - lo) / p <= 4.5) || 200;
  let g = '';
  for (let v = Math.ceil(lo / passo) * passo; v <= hi; v += passo) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="rgba(148,163,184,.10)"/><text x="${pL - 6}" y="${(Y(v) + 3.5).toFixed(1)}" font-size="10" fill="#94a3b8" text-anchor="end">${v}</text>`;
  if (o.band) g += `<rect x="${pL}" y="${Y(o.band.p75).toFixed(1)}" width="${W - pL - pR}" height="${Math.max(2, Y(o.band.p25) - Y(o.band.p75)).toFixed(1)}" fill="rgba(34,197,94,.13)" rx="3"/>`;
  serie.forEach(s => {
    if (s.tipo === 'barre') {
      days.forEach((d, i) => {
        let base = 0;
        (s.pila || [s.map]).forEach((m, j) => {
          const v = m[d]; if (!v) return;
          const y1 = Y(base + v), y0 = Y(base);
          g += `<rect x="${(X(i) - bw * 0.36).toFixed(1)}" y="${y1.toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${Math.max(1.5, y0 - y1 - (base ? 1.5 : 0)).toFixed(1)}" rx="2" fill="${s.pila ? s.colori[j] : s.col(v)}"/>`;
          base += v;
        });
      });
    } else {
      let d = '', prec = null;
      days.forEach((k, i) => {
        const v = s.map[k]; if (typeof v !== 'number') return;
        d += (prec === null || i - prec > 3 ? 'M' : 'L') + X(i).toFixed(1) + ',' + Y(v).toFixed(1) + ' '; prec = i;
        if (s.tipo === 'punti') g += `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.6" fill="${s.col}" opacity=".5"/>`;
      });
      if (s.tipo === 'linea') g += `<path d="${d}" fill="none" stroke="${s.col}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" ${s.tratto ? 'stroke-dasharray="4,4"' : ''}/>`;
    }
  });
  if (o.target) g += `<line x1="${pL}" x2="${W - pR}" y1="${Y(o.target).toFixed(1)}" y2="${Y(o.target).toFixed(1)}" stroke="#38bdf8" stroke-opacity=".7" stroke-dasharray="4,3"/>`;
  for (let i = n - 1; i >= 0; i -= 7) g += `<text x="${X(i).toFixed(1)}" y="${H - 5}" font-size="10" fill="#94a3b8" text-anchor="${i === n - 1 ? 'end' : 'middle'}" ${i === n - 1 ? `dx="${(bw / 2).toFixed(1)}"` : ''}>${i === n - 1 ? (o.etichettaUltimo || 'oggi') : ddmm(days[i])}</text>`;
  wrap.innerHTML = `<div class="readout"></div><svg viewBox="0 0 ${W} ${H}" style="touch-action:pan-y"><line class="cur" y1="${pT}" y2="${H - pB}" stroke="#f8fafc" stroke-opacity=".45" visibility="hidden"/>${g}</svg>`;
  const ro = wrap.querySelector('.readout'), svg = wrap.querySelector('svg'), cur = wrap.querySelector('.cur');
  const mostra = i => { ro.innerHTML = `<strong>${i === n - 1 && !o.etichettaUltimo ? 'Oggi' : ddmm(days[i])}</strong> ${o.leggi(days[i])}`; };
  const muovi = e => {
    const r = svg.getBoundingClientRect(), i = limita(Math.floor(((e.clientX - r.left) / r.width * W - pL) / bw), 0, n - 1);
    cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.setAttribute('visibility', 'visible'); mostra(i);
  };
  svg.addEventListener('pointermove', muovi); svg.addEventListener('pointerdown', muovi);
  svg.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); mostra(n - 1); });
  mostra(n - 1);
}

const CAT_CARBO = [
  ['Colazione', 'Colazione', '#fbbf24'], ['Pranzo', 'Pranzo', '#38bdf8'], ['Cena', 'Cena', '#a78bfa'],
  ['Spuntino', 'Spuntini', '#2dd4bf'], ['Correzione_Ipo', 'Per ipo', '#ef4444'], ['Carbo_Sport', 'Durante lo sport', '#22c55e']
];
function renderCarbo() {
  const meals = state.hud?.dietMeals || [], fino = String(state.hud?.insulinaFino || '');
  const box = id => document.getElementById(id);
  if (!meals.length || !fino) { box('carbKpi').innerHTML = '<div class="item-sub">Dati dei pasti non ancora disponibili</div>'; return; }
  // ultimo giorno completo: quello dell'ultimo dato se arriva almeno alle 21, altrimenti il giorno prima
  const ultimo = Number(fino.slice(11, 13)) >= 21 ? fino.slice(0, 10) : spostaGiorno(fino.slice(0, 10), -1);
  const days30 = Array.from({ length: 30 }, (_, i) => spostaGiorno(ultimo, i - 29)), set30 = new Set(days30);
  const perGiorno = {}, pila = {};
  CAT_CARBO.forEach(c => { pila[c[0]] = {}; });
  meals.forEach(m => {
    if (!set30.has(m.d)) return;
    const g = (m.r !== null && m.r !== undefined && m.r > 0) ? m.r : m.c, cat = pila[m.f] ? m.f : 'Spuntino';
    pila[cat][m.d] = (pila[cat][m.d] || 0) + g;
    (perGiorno[m.d] || (perGiorno[m.d] = { tot: 0, n: {} })).tot += g;
    perGiorno[m.d].n[cat] = (perGiorno[m.d].n[cat] || 0) + 1;
  });
  const conDati = days30.filter(d => perGiorno[d]), ult7 = conDati.filter(d => d > spostaGiorno(ultimo, -7));
  const mediaDi = (ds, fn) => ds.length ? media(ds.map(fn)) : null;
  const tot = d => perGiorno[d].tot, cnt = (d, c) => perGiorno[d].n[c] || 0, g = (d, c) => pila[c][d] || 0;
  const m7 = mediaDi(ult7, tot), m30 = mediaDi(conDati, tot);
  box('carbBadge').textContent = `Fino al ${ddmm(ultimo)}`;
  box('carbKpi').innerHTML = [
    ['Carbo al giorno', m7 === null ? '--' : Math.round(m7) + ' g', `media 7G · 30G ${m30 === null ? '--' : Math.round(m30) + ' g'}`],
    ['Spuntini al giorno', f1(mediaDi(ult7, d => cnt(d, 'Spuntino'))), `30G ${f1(mediaDi(conDati, d => cnt(d, 'Spuntino')))}`],
    ['Carbo per ipo', (mediaDi(ult7, d => g(d, 'Correzione_Ipo')) ?? 0).toFixed(0) + ' g', 'al giorno, media 7G']
  ].map(k => riquadro(...k)).join('');
  const quote = CAT_CARBO.map(c => [c, conDati.reduce((a, d) => a + g(d, c[0]), 0)]), somma = quote.reduce((a, q) => a + q[1], 0) || 1;
  box('carbSplit').innerHTML = quote.map(([c, v]) => v ? `<div style="width:${(v / somma * 100).toFixed(1)}%;background:${c[2]}" title="${c[1]}"></div>` : '').join('');
  box('carbLegend').innerHTML = quote.filter(q => q[1]).map(([c, v]) => `<span><i style="background:${c[2]}"></i>${c[1]} ${Math.round(v / somma * 100)}%</span>`).join('');
  const totMap = {}; conDati.forEach(d => { totMap[d] = tot(d); });
  graficoGiorni('chartCarb', { days: days30, etichettaUltimo: ddmm(ultimo), min: 0, max: Math.max(150, ...Object.values(totMap)) * 1.05,
    serie: [{ map: totMap, tipo: 'barre', pila: CAT_CARBO.map(c => pila[c[0]]), colori: CAT_CARBO.map(c => c[2]) }],
    leggi: d => perGiorno[d] ? `${Math.round(tot(d))} g · ` + CAT_CARBO.filter(c => g(d, c[0])).map(c => `${c[1].toLowerCase()} ${Math.round(g(d, c[0]))}`).join(', ') : 'nessun dato' });
}

function renderSalute() {
  if (!state.hud) return;
  try { renderCarbo(); } catch (e) { console.warn(e); }
  const D = datiSalute(), days = ultimiGiorni(30), g7 = ultimiGiorni(7), iv = D.iv;
  renderProntezza(D); renderSettimana(D); renderIncroci(D);
  const mob = map => { const o = {}; days.forEach(d => { const v = media7(map, d); if (v !== null) o[d] = v; }); return o; };
  const val = (map, d, u) => typeof map[d] === 'number' ? f1(map[d]) + u : 'nessun dato';

  const s7 = valori(D.sonno, g7), debito = s7.reduce((a, v) => a + (TARGET_SONNO - v), 0), mS = mob(D.sonno);
  document.getElementById('sleepSummaryBadge').textContent = `Media 30G ${f1(media(valori(D.sonno, days)))} h`;
  document.getElementById('sleepStats').innerHTML = [
    [debito > 0 ? `−${f1(debito)} h` : 'nessuno', 'Debito 7G', `rispetto a ${f1(TARGET_SONNO)} h`],
    [`${s7.filter(v => v >= 7).length}/${s7.length}`, 'Notti ≥7 h', 'ultimi 7 giorni'],
    [s7.length ? `${f1(Math.min(...s7))}–${f1(Math.max(...s7))}` : '--', 'Min–max (h)', 'ultimi 7 giorni']
  ].map(k => riquadro(k[1], k[0], k[2])).join('');
  graficoGiorni('chartSleep', { days, min: 0, max: 10, target: TARGET_SONNO,
    serie: [{ map: D.sonno, tipo: 'barre', col: v => v >= 7 ? '#22c55e' : (v >= 6 ? '#f59e0b' : '#ef4444') }, { map: mS, tipo: 'linea', col: '#f8fafc' }],
    leggi: d => `${val(D.sonno, d, ' h')}${mS[d] ? ` · media 7G ${f1(mS[d])} h` : ''}` });

  [['chartHrv', 'hrvSummaryBadge', D.hrv, iv.hrvSeries, '#22c55e', ' ms'], ['chartRhr', 'rhrSummaryBadge', D.rhr, iv.rhrSeries, '#f59e0b', ' bpm']].forEach(([el, badge, map, serie, col, u]) => {
    const band = pctRange(serie), m = mob(map);
    document.getElementById(badge).textContent = band ? `Il tuo normale ${band.p25}–${band.p75}${u}` : '--';
    graficoGiorni(el, { days, band, serie: [{ map, tipo: 'punti', col }, { map: m, tipo: 'linea', col }],
      leggi: d => `${val(map, d, u)}${m[d] ? ` · media 7G ${f1(m[d])}` : ''}` });
  });

  const a = Number(iv.acwr), st = !(a > 0) ? ['--', 'b-info'] : a > 1.3 ? ['Carico in salita rapida', 'b-bad'] : a >= 0.8 ? ['Zona equilibrata', 'b-ok'] : ['Carico in calo', 'b-warn'];
  const pos = limita((a - 0.4) / 1.4 * 100, 1, 99);
  document.getElementById('loadGrid').innerHTML = [['Forma', iv.ctl, `media 30G ${f1(iv.ctlAvg30)}`], ['Fatica', iv.atl, 'ultimi 7 giorni'], ['Freschezza', iv.tsb, iv.tsb >= 0 ? 'più fresco che stanco' : 'più stanco che fresco']]
    .map(k => riquadro(k[0], f1(k[1]).replace('-', '−').replace('−−', '--'), k[2])).join('');
  document.getElementById('acwrBox').innerHTML = `
    <div class="item-top"><div class="item-title">Fatica / forma: ${String(iv.acwr ?? '--').replace('.', ',')}</div><span class="badge ${st[1]}">${st[0]}</span></div>
    <div class="acwr"><i style="left:28.6%;width:35.7%"></i><b style="left:${a > 0 ? pos : 0}%;${a > 0 ? '' : 'display:none'}"></b></div>
    <div class="acwr-l"><span style="left:28.6%">0,8</span><span style="left:64.3%">1,3</span></div>`;
  graficoGiorni('chartLoad', { days, min: 0, serie: [{ map: D.ctl, tipo: 'linea', col: '#38bdf8' }, { map: D.atl, tipo: 'linea', col: '#f472b6' }],
    leggi: d => `forma ${val(D.ctl, d, '')} · fatica ${val(D.atl, d, '')}` });

  const fo = {}, ae = {}, tot = {};
  days.forEach(d => { const g = D.sport[d]; if (g) { fo[d] = g.forza; ae[d] = g.aero; tot[d] = g.forza + g.aero; } });
  const { aero: aero7, nForza: forza7 } = sommaSport(D, g7);
  document.getElementById('moveBadge').textContent = `${Object.keys(tot).length} giorni attivi su 30`;
  document.getElementById('moveGoals').innerHTML = [['Aerobico', aero7, 150, 'min'], ['Pesi', forza7, 3, 'sedute']].map(([l, v, t, u]) =>
    `<div class="check-card"><div class="check-head"><span class="check-lbl">${l}</span><span class="badge ${v >= t ? 'b-ok' : 'b-warn'}">${v >= t ? 'Raggiunto' : 'Mancano ' + (t - v)}</span></div>
     <div class="check-val">${v}<span class="unit"> / ${t} ${u}</span></div>
     <div class="prog-track"><div class="prog-fill" style="width:${Math.min(100, v / t * 100)}%;background:${v >= t ? 'var(--green)' : 'var(--amber)'}"></div></div></div>`).join('');
  graficoGiorni('chartMove', { days, min: 0, max: Math.max(60, ...Object.values(tot)) * 1.05, serie: [{ map: tot, tipo: 'barre', pila: [ae, fo], colori: ['#38bdf8', '#a78bfa'] }],
    leggi: d => tot[d] ? [ae[d] && `aerobico ${ae[d]} min`, fo[d] && `pesi ${fo[d]} min`].filter(Boolean).join(' · ') : 'riposo' });
}

