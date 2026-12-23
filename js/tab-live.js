// Scheda LIVE.
/* ---------- TAB 1: LIVE ---------- */
function renderLiveHero() {
  const l = state.live;
  const bgEl = document.getElementById('liveBg');
  if (l) {
    const minAgo = Math.max(0, Math.round((Date.now() - l.t) / 60000)), vecchio = minAgo > DATO_VECCHIO_MIN;
    const dStr = l.delta === null ? '--' : variazione(l.delta) + ' mg/dL';
    const eta = minAgo <= 1 ? 'adesso' : minAgo < 120 ? `${minAgo} min fa` : `${Math.round(minAgo / 60)} h fa`;
    // un dato vecchio perde colore, freccia e variazione: non deve sembrare la glicemia di adesso
    bgEl.textContent = vecchio ? `${l.sgv}` : `${l.sgv} ${l.arrow}`;
    bgEl.className = 'live-bg ' + (vecchio ? 'vecchio' : bgClass(l.sgv));
    document.getElementById('liveDelta').textContent = vecchio ? 'Dato vecchio' : (l.sgv < 54 ? 'Sotto 54 · ' : '') + dStr;
    const etaEl = document.getElementById('liveAge');
    etaEl.textContent = eta;
    etaEl.classList.toggle('vecchio', vecchio);
  }
  // stesso conto di CamAPS: solo boli, calo lineare in 3 ore. Si mostra sempre il bolo da cui viene
  const ioEl = document.getElementById('liveIob'), ora = Date.now(), min = b => (ora - b.t) / 60000;
  const attivi = (state.boli || []).filter(b => min(b) >= 0 && min(b) < DURATA_INS_MIN).sort((a, b) => b.t - a.t);
  ioEl.style.display = state.boliLetti && ora - state.boliLetti < 600000 ? '' : 'none';
  ioEl.innerHTML = attivi.length
    ? `Insulina attiva: <strong>${attivi.reduce((s, b) => s + b.u * (1 - min(b) / DURATA_INS_MIN), 0).toFixed(1).replace('.', ',')}</strong> U<br>bolo ${String(attivi[0].u).replace('.', ',')} U alle ${new Date(attivi[0].t).toTimeString().slice(0, 5)}`
    : 'Nessun bolo<br>nelle ultime 3 h';
  const basal = state.hud?.analytics?.['30']?.basalRef;
  if (basal) document.getElementById('liveBasal').textContent = String(basal).replace('.', ',');

  const iv = state.hud?.intervals || {};
  const a14 = finestra('14'); // fisso: in questa scheda il periodo non si sceglie
  const sleepCls = iv.sleepH >= 7 ? 'c-green' : (iv.sleepH >= 6 ? 'c-amber' : 'c-red');
  const hrvCls = iv.hrv && iv.hrvAvg30 ? (iv.hrv >= iv.hrvAvg30 ? 'c-green' : 'c-amber') : '';
  const pr = state.hud ? calcolaProntezza(datiSalute()).tot : null;
  const tirCls = a14?.tir >= 70 ? 'c-green' : 'c-amber';
  document.getElementById('liveQuickStrip').innerHTML = `
    <div class="q-pill"><div class="ql">Recupero</div><div class="qv" style="color:${pr === null ? 'inherit' : livello(pr).c}">${pr ?? '--'}</div></div>
    <div class="q-pill"><div class="ql">Sonno</div><div class="qv ${sleepCls}">${iv.sleepH ? iv.sleepH + ' h' : '--'}</div></div>
    <div class="q-pill"><div class="ql">HRV</div><div class="qv ${hrvCls}">${iv.hrv ?? '--'}</div></div>
    <div class="q-pill"><div class="ql">TIR 14G</div><div class="qv ${tirCls}">${a14 ? String(a14.tir).replace('.', ',') + '%' : '--'}</div></div>
  `;
}

function renderChart24h() {
  const wrap = document.getElementById('chart24h');
  const pts = state.hud?.cgm24h || [];
  const evs = state.hud?.events24h || [];
  if (pts.length < 2) { wrap.innerHTML = '<div class="item-sub">Nessun dato CGM 24h</div>'; return; }

  const W = larghezzaGrafico(), H = 205, padL = 30, padR = 8, padT = 12, padB = 22;
  const maxT = pts[pts.length - 1].t;
  const minT = maxT - 24 * 3600000;
  const minY = 40, maxY = Math.max(240, ...pts.map(p => p.v));

  const xOf = t => padL + ((t - minT) / (maxT - minT)) * (W - padL - padR);
  const yOf = v => padT + (1 - (Math.min(maxY, Math.max(minY, v)) - minY) / (maxY - minY)) * (H - padT - padB);

  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.t < minT) continue;
    const gap = i > 0 && (p.t - pts[i - 1].t) > 20 * 60000;
    d += (d === '' || gap ? 'M' : 'L') + xOf(p.t).toFixed(1) + ',' + yOf(p.v).toFixed(1) + ' ';
  }

  const y70 = yOf(70), y180 = yOf(180);
  const markers = evs.filter(e => e.t >= minT && e.t <= maxT).map(e => {
    const cx = xOf(e.t);
    const nearest = pts.reduce((a, b) => Math.abs(b.t - e.t) < Math.abs(a.t - e.t) ? b : a, pts[0]);
    const cy = yOf(nearest.v);
    const fill = e.type === 'sport' ? '#a78bfa' : '#38bdf8';
    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4.5" fill="${fill}" stroke="#050810" stroke-width="1.5"/>`;
  }).join('');

  // tacche alle ore vere 00, 06, 12 e 18
  const ora = new Date(minT); ora.setMinutes(0, 0, 0);
  let ticks = '';
  for (; ora.getTime() <= maxT; ora.setHours(ora.getHours() + 1)) {
    if (ora.getTime() < minT || ora.getHours() % 6) continue;
    const x = xOf(ora.getTime()), lbl = String(ora.getHours()).padStart(2, '0') + ':00';
    ticks += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${padT}" y2="${H - padB}" stroke="rgba(148,163,184,.10)"/><text x="${limita(x, padL + 14, W - padR - 14).toFixed(1)}" y="${H - 4}" fill="#94a3b8" font-size="10" text-anchor="middle">${lbl}</text>`;
  }

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="gBg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="${H}">
        <stop offset="${y180 / H}" stop-color="#f59e0b"/><stop offset="${y180 / H}" stop-color="#22c55e"/>
        <stop offset="${y70 / H}" stop-color="#22c55e"/><stop offset="${y70 / H}" stop-color="#ef4444"/>
      </linearGradient></defs>
      <rect x="${padL}" y="${y180}" width="${W - padL - padR}" height="${y70 - y180}" fill="rgba(34,197,94,0.08)" rx="4"/>
      <line x1="${padL}" y1="${y180}" x2="${W - padR}" y2="${y180}" stroke="#334155" stroke-dasharray="3,3"/>
      <line x1="${padL}" y1="${y70}" x2="${W - padR}" y2="${y70}" stroke="#ef4444" stroke-opacity="0.55" stroke-dasharray="3,3"/>
      <text x="${padL - 5}" y="${y180 + 3}" fill="#64748b" font-size="10" text-anchor="end">180</text>
      <text x="${padL - 5}" y="${y70 + 3}" fill="#ef4444" font-size="10" text-anchor="end">70</text>
      <path d="${d}" fill="none" stroke="url(#gBg)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${markers}
      ${ticks}
    </svg>`;
}

// Il totale vale fino all'ultimo bolo o carbo ricevuto, da FX Watcher o da Glooko
function cho24Fino() {
  const ult = String(state.hud?.ultimoEvento || '');
  if (ult) return ` · ultimo dato ${ult.slice(0, 10) === String(state.hud.updatedAt).slice(0, 10) ? '' : ddmm(ult) + ' '}${ult.slice(11, 16)}`;
  const fino = String(state.hud?.insulinaFino || ''), t = Date.parse(fino.replace(' ', 'T'));
  return t && oraHud() - t > 2 * 3600000 ? ` · fino a ${ddmm(fino)} ${fino.slice(11, 16)}` : ' (24h)';
}

// Un pasto "Pulito" non resta tale se nelle 4,5 ore dopo il sensore è sceso sotto 70 (almeno 2 letture di fila)
const ORE_PULITO = 4.5;
function minimoIpoDopo(e) {
  const fine = Number(e.t) + ORE_PULITO * 3600000;
  const v = (state.hud?.cgm24h || []).filter(p => p.t > e.t && p.t <= fine).map(p => p.v);
  return v.some((x, i) => x < 70 && v[i + 1] < 70) ? Math.min(...v) : null;
}

function renderEvents24h() {
  const list = document.getElementById('events24hList');
  const evs = state.hud?.events24h || [];
  const totCho24 = evs.filter(e => e.type !== 'sport').reduce((acc, e) => acc + (Number(e.cho) || 0), 0);
  document.getElementById('cho24hBadge').textContent = evs.some(e => e.type !== 'sport') ? `${Math.round(totCho24)} g CHO${cho24Fino()}` : 'CHO in attesa';
  if (!evs.length) { list.innerHTML = '<div class="item-sub">Nessun evento nelle ultime 24h</div>'; return; }
  list.innerHTML = evs.map(e => {
    const hhmm = String(e.dt || '').slice(11, 16);
    if (e.type === 'sport') {
      return `<div class="item">
        <div class="item-top">
          <div class="item-title c-purple">${hhmm} · ${esc(e.desc)}</div>
          <span class="badge ${tierBadgeClass(e.tier)}">${pulito(e.tier || '--')}</span>
        </div>
        <div class="item-sub">${nomeProfilo(e.fascia)} · ${e.dur} min · Δ ${variazione(e.delta)} mg/dL</div>
      </div>`;
    }
    const minIpo = e.esito === 'Pulito' ? minimoIpoDopo(e) : null;
    const esito = e.fascia === 'Carbo Sport' ? 'Durante lo sport' : (minIpo ? `Ipo dopo · min ${minIpo}` : e.esito);
    const bCls = esito === 'Pulito' ? 'b-ok' : (esito === 'Ipo_Tardiva' || minIpo ? 'b-bad' : (esito === 'Durante lo sport' ? 'b-info' : 'b-warn'));
    return `<div class="item">
      <div class="item-top">
        <div class="item-title">${hhmm} · ${esc(e.fascia)}${e.fascia === 'Carbo Sport' || e.desc === 'senza nome' ? '' : ': ' + esc(String(e.desc).replace(/^\s*\[(PASTO|SPORT)\]\s*/i, '').replace(/\btipo:\w+\s*/i, ''))}</div>
        <span class="badge ${bCls}">${pulito(esito || '--')}</span>
      </div>
      <div class="item-sub">${e.cho}g CHO · ${e.bolo}U${e.note ? ' · ' + esc(e.note) : ''}</div>
    </div>`;
  }).join('');
}

