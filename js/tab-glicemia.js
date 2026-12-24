// Scheda GLICEMIA (contiene anche il confronto tra settimane).
/* ---------- TAB 2: GLICEMIA ---------- */
function renderGlicemia() {
  const a = finestra(state.win), un1 = state.win === '1';
  if (!a) {
    document.getElementById('tirHeroCard').innerHTML = `<div class="card-title"><span>TIME IN RANGE (${state.win}G)</span></div>` + (avvisoStorico() || '<div class="item-sub">Dati non sufficienti per questo periodo.</div>');
    document.getElementById('winDays').textContent = '-- GG';
    document.getElementById('kpiGrid').innerHTML = '';
    return;
  }
  const tar = Math.max(0, +(100 - a.tir - a.tbr).toFixed(1));
  const OB = { tir: a.tir >= 70, tbr: a.tbr < 4, tar: tar < 25 };
  const ora = Date.now(), g54 = a.locale ? { tbr54: a.tbr54, copertura: 1 } : storico.letto ? metriche(ora - state.win * GIORNO_MS, ora) : null, grave = g54 && g54.copertura >= 0.7 ? g54 : null;
  const esclusi = (a.giorniEsclusi || []).map(ddmm);
  const scoreCls = a.score >= 75 ? 'b-ok' : (a.score >= 60 ? 'b-warn' : 'b-bad');

  document.getElementById('tirHeroCard').innerHTML = `
    <div class="card-title"><span>TIME IN RANGE (${state.win}G)</span><span class="badge ${scoreCls}">Score ${a.score}/100</span></div>
    <div class="tir-hero-top">
      <div class="tir-big ${OB.tir ? 'c-green' : 'c-amber'}">${a.tir}%</div>
      <div style="text-align:right;font-size:12px;color:var(--muted)">
        TITR (70-140): <strong style="color:var(--text)">${a.titr}%</strong>
      </div>
    </div>
    <div class="tir-bar-big">
      ${barraRange(a.tbr, a.tir, tar)}
    </div>
    <div class="tir-legend">
      <span class="c-red">TBR &lt;70: <strong>${a.tbr}%</strong></span>
      <span class="c-green">TIR: <strong>${a.tir}%</strong></span>
      <span class="c-amber">TAR &gt;180: <strong>${tar}%</strong></span>
    </div>
    <div class="obiettivi">
      <span class="badge ${OB.tbr ? 'b-ok' : 'b-bad'}">${OB.tbr ? '✓' : '✗'} sotto 70: meno del 4%</span>
      <span class="badge ${OB.tir ? 'b-ok' : 'b-warn'}">${OB.tir ? '✓' : '✗'} in range: almeno 70%</span>
      <span class="badge ${OB.tar ? 'b-ok' : 'b-warn'}">${OB.tar ? '✓' : '✗'} sopra 180: meno del 25%</span>
      ${grave ? `<span class="badge ${grave.tbr54 < 1 ? 'b-ok' : 'b-bad'}">${grave.tbr54 < 1 ? '✓' : '✗'} sotto 54: meno dell'1% (ora ${f1(grave.tbr54)}%)</span>` : ''}
    </div>
    ${OB.tbr ? '' : `<div class="item-sub mt">Il tempo sotto 70 è <strong class="c-red">${a.tbr}%</strong>, oltre l'obiettivo del 4%: viene prima del tempo in range, che da solo può sembrare buono.</div>`}
    ${a.locale && a.dal > ora - (state.win - 1) * GIORNO_MS ? `<div class="item-sub mt">Lo storico parte dal ${new Date(a.dal).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })}: per ora sono ${a.actualDays} giorni validi, non ${state.win}. Si completa da solo col tempo.</div>` : ''}
    ${esclusi.length ? `<div class="item-sub mt">${esclusi.length > 8 ? `${esclusi.length} giorni fuori dal calcolo: poche letture del sensore.` : `Giorni fuori dal calcolo: ${esclusi.join(', ')}.`}</div>` : ''}
    ${un1 ? '<div class="item-sub mt">Sono le ultime 24 ore: servono a vedere com\'è andata, non a cambiare le regole.</div>' : ''}
    ${state.win === '3' ? '<div class="item-sub mt">Tre giorni servono a vedere come va adesso, non a cambiare le regole.</div>' : ''}
  `;

  document.getElementById('winDays').textContent = un1 ? 'ULTIME 24 ORE' : `${a.actualDays} GG VALIDI`;
  // conteggi riportati a 7 giorni: così tutte le finestre si giudicano con lo stesso metro
  const aSett = n => a.actualDays ? n / a.actualDays * 7 : 0;
  const ipoSett = aSett(a.ipoTotali), overSett = aSett(a.overtreatment);
  const kpis = [
    { lbl: 'CV%', val: `${a.cv}%`, cls: a.cv <= 36 ? 'c-green' : 'c-amber', sub: 'Target ≤36%' },
    { lbl: 'GRI', val: `${a.gri}`, cls: a.gri <= 20 ? 'c-green' : (a.gri <= 60 ? 'c-amber' : 'c-red'), sub: `Zona ${zonaGri(a.gri)} (A–E)` },
    un1 ? { lbl: 'MEDIA', val: `${a.media}`, cls: 'c-accent', sub: 'mg/dL' } : { lbl: 'GMI', val: `${a.gmi}%`, cls: 'c-accent', sub: a.actualDays >= 10 ? 'stima da sensore' : 'indicativa: pochi giorni' },
    un1 ? { lbl: 'IPO', val: `${a.ipoTotali}`, cls: a.ipoTotali ? 'c-red' : 'c-green', sub: 'nelle ultime 24 ore' } : { lbl: 'IPO A SETT.', val: f1(ipoSett), cls: ipoSett <= 5 ? 'c-green' : 'c-red', sub: `${a.ipoTotali} in ${a.actualDays} gg` },
    { lbl: 'RIMBALZI', val: `${a.reboundPct}%`, cls: overSett <= 3 ? 'c-green' : 'c-amber', sub: `${a.overtreatment} ipo poi >180` },
    { lbl: 'BASALE 30G', val: `${a.basalRef}`, cls: 'c-teal', sub: 'U/h CamAPS' }
  ];
  document.getElementById('kpiGrid').innerHTML = kpis.map(k => riquadro(k.lbl, k.val, k.sub, k.cls)).join('');

  const errs = a.topErrors || [];
  document.getElementById('topErrorsList').innerHTML = errs.length ? errs.map(e =>
    `<div class="item">
      <div class="item-top"><div class="item-title">${esc(String(e.label).replace('>=1.5U', '≥1,5 U').replace(' (overtreatment)', ''))}</div><span class="badge ${e.pct >= 50 ? 'b-bad' : 'b-warn'}">${e.pct}%</span></div>
      <div class="item-sub">${e.count} su ${e.total} ${criterioErrore(e)}</div>
    </div>`
  ).join('') : '<div class="item-sub">Nessun errore ricorrente rilevante.</div>';
}

// Zone del Glycemia Risk Index: A 0–20, B 21–40, C 41–60, D 61–80, E oltre 80
function zonaGri(g) { return 'ABCDE'[limita(Math.ceil(g / 20) - 1, 0, 4)]; }

/* Ultimi 7 giorni contro i 7 precedenti, da xDrip e senza escludere giorni.
   Una differenza si colora solo oltre la soglia: sotto è normale variabilità. */
function renderSettimane() {
  const box = document.getElementById('settimaneBox'), attesa = avvisoStorico();
  if (attesa) { box.innerHTML = attesa; return; }
  const ora = Date.now(), W = 7 * GIORNO_MS, A = metriche(ora - W, ora), B = metriche(ora - 2 * W, ora - W);
  if (!A || !B || A.copertura < 0.5 || B.copertura < 0.5) { box.innerHTML = '<div class="item-sub">Servono due settimane con almeno metà delle letture del sensore.</div>'; return; }
  const ipo = episodiIpo(), nIpo = (a, b) => ipo.filter(e => e.t >= a && e.t < b).length;
  // nome, adesso, prima, unità, verso buono (1 = più alto, -1 = più basso, 0 = neutro), soglia
  const righe = [
    ['Tempo in range', A.tir, B.tir, '%', 1, 3], ['Sotto 70', A.tbr, B.tbr, '%', -1, 1], ['Sotto 54', A.tbr54, B.tbr54, '%', -1, 0.5],
    ['Sopra 180', A.tar, B.tar, '%', -1, 3], ['Episodi di ipo', nIpo(ora - W, ora), nIpo(ora - 2 * W, ora - W), '', -1, 2],
    ['Media', A.media, B.media, '', 0, 5], ['Variabilità (CV)', A.cv, B.cv, '%', -1, 2]
  ];
  const n = (v, u) => v === null ? '--' : (u === '' ? Math.round(v) : f1(v)) + u;
  const tab = righe.map(([nome, a, b, u, verso, soglia]) => {
    const d = a === null || b === null ? null : a - b, conta = d !== null && verso && Math.abs(d) >= soglia;
    const dt = d === null ? '--' : segno(u === '' ? Math.round(a) - Math.round(b) : Math.round((Math.round(a * 10) - Math.round(b * 10))) / 10);
    return `<div class="sett-r"><span>${nome}</span><span>${n(b, u)}</span><strong>${n(a, u)}</strong><span class="${conta ? (d * verso > 0 ? 'c-green' : 'c-red') : ''}">${dt}</span></div>`;
  }).join('');
  // fascia oraria con più tempo sotto 70 questa settimana
  const fasce = [['notte (00–06)', 0, 6], ['mattina (06–12)', 6, 12], ['pomeriggio (12–18)', 12, 18], ['sera (18–24)', 18, 24]].map(([l, x, y]) =>
    ({ l, a: metriche(ora - W, ora, [x, y]), b: metriche(ora - 2 * W, ora - W, [x, y]) })).filter(f => f.a && f.b);
  const peggio = fasce.length ? fasce.reduce((p, f) => f.a.tbr > p.a.tbr ? f : p) : null;
  const spunto = peggio && peggio.a.tbr >= 4 ? `In questi 7 giorni il tempo sotto 70 è soprattutto di <strong>${peggio.l}</strong>: ${f1(peggio.a.tbr)}% (nei 7 precedenti ${f1(peggio.b.tbr)}%).` : 'Nessuna fascia oraria supera il 4% di tempo sotto 70.';
  const parziale = Math.min(A.copertura, B.copertura) < 0.7 ? ` Sensore attivo solo il ${Math.round(Math.min(A.copertura, B.copertura) * 100)}% del tempo in una delle due: confronto indicativo.` : '';
  // finestre mobili di 7 x 24 ore: oggi è incluso fino a questo momento
  const g = t => new Date(t).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
  box.innerHTML = `<div class="spunto">${spunto}</div>
    <div class="sett-r sett-h"><span></span><span>Precedenti<br>${g(ora - 2 * W)}–${g(ora - W)}</span><span>Ultimi 7G<br>${g(ora - W)}–${g(ora)}</span><span>Diff.</span></div>${tab}
    <div class="item-sub mt">7 giorni fino a ora, oggi compreso, con tutte le letture del sensore: i valori possono essere un po' diversi dal riquadro in alto.${parziale}</div>`;
}

function criterioErrore(e) {
  const l = String(e.label);
  if (/^Picco/.test(l)) return 'pasti partiti sotto 180: la glicemia ha superato 180 nelle 4 ore dopo';
  if (/^Pasto iniziato/.test(l)) return 'pasti principali iniziati con la glicemia già sopra 180: il problema nasce nelle ore prima';
  if (/^Altro bolo/.test(l)) return 'pasti principali seguiti da un altro bolo entro 3 ore: insulina che si somma';
  if (/^Ipo tardiva/.test(l)) return 'pasti: glicemia sotto 70 tra 1 e 5 ore dopo, attribuita a quel bolo (esclusi se dopo c\'è stato sport)';
  if (/^Sport/.test(l)) return 'sessioni iniziate con 1,5 U o più di insulina attiva';
  if (/^Rimbalzo/.test(l)) return 'ipo seguite da glicemia sopra 180 entro 3 ore: di solito troppi carbo per correggere';
  return 'eventi';
}

