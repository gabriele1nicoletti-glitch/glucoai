// Scheda SPORT (contiene ipo e sport, fueling).
/* ---------- TAB 4: SPORT ---------- */
// Se lo script non manda il valore (succede per Forza) si calcola dalle sessioni recenti con sensore
function fuelingMediano(prof) {
  const v = (state.hud?.recentSport || []).filter(s => s.prof.replace(/ /g, '_') === prof && s.tier !== 'Senza_CGM' && Number(s.dur) >= 25)
    .map(s => ((Number(s.choInteg) || 0) + (Number(s.choCorr) || 0)) / (Number(s.dur) / 60));
  return v.length ? Math.round(quantile(v, 0.5)) : null;
}

function renderSport() {
  const sp = state.hud?.sportStats || {};
  document.getElementById('correlSportList').innerHTML = Object.keys(sp).map(k => {
    const s = sp[k], fuel = s.choHMed ?? fuelingMediano(k);
    const fmt = (lbl, g) => g.n ? `${lbl} (n=${g.n}): Δ <strong>${g.deltaMed}</strong> · min dopo <strong>${g.min6hMed}</strong>` : `${lbl}: --`;
    return `<div class="item">
      <div class="item-top">
        <div class="item-title">${nomeProfilo(k)}</div>
        <span class="badge ${s.total >= 6 ? 'b-ok' : (s.total >= 3 ? 'b-warn' : 'b-info')}">n=${s.total} (Affidabili: ${s.tierA})</span>
      </div>
      <div class="item-sub">${fmt('IOB <1.5U', s.lowIob)}</div>
      <div class="item-sub">${fmt('IOB ≥1.5U', s.highIob)}</div>
      ${fuel !== null ? `<div class="item-sub">Fueling mediano: ${fuel} g/h${s.choTotMed ? ` (tot ${s.choTotMed} g)` : ''}</div>` : ''}
    </div>`;
  }).join('');

  const list = state.hud?.recentSport || [], adesso = oraHud();
  document.getElementById('sportList').innerHTML = list.map(s => {
    const bCls = tierBadgeClass(s.tier), cgm = s.bgPre !== null || s.min6h !== null;
    // Uscita_Pulita arriva dal foglio Sport (calcolata dallo script, include il rimbalzo nelle 2 h dopo)
    const uscita = s.pulita === 'SI' ? '<span class="badge b-ok">Uscita pulita</span>' : (s.pulita === 'NO' ? '<span class="badge b-bad">Uscita non pulita</span>' : '');
    const rimbalzo = Number(s.piccoPost2h) > 190 || Number(s.minOver180Post2h) >= 30;
    const choStr = s.choTot > 0 ? ` · CHO ${s.choTot}g (Corr ${s.choCorr ?? 0} / Integ ${s.choInteg ?? 0})` : '';
    return `<div class="item">
      <div class="item-top">
        <div class="item-title">${ddmm(String(s.dt))} ${String(s.dt).slice(11, 16)} · ${esc(s.note || s.disc)}</div>
        <span>${uscita} <span class="badge ${bCls}">${pulito(s.tier || '--')}</span></span>
      </div>
      <div class="item-sub">${nomeProfilo(s.prof)} · ${s.dur} min · ${isNaN(parseFloat(s.iob)) ? 'IOB in attesa' : `IOB ${s.iob} U`}${cgm ? ` · BG ${s.bgPre ?? '--'}→${s.bgFine ?? '--'} (Δ ${variazione(s.delta)}) · min dopo ${s.min6h ?? '--'}${finestraDopo(s, adesso)}` : ''}${choStr}</div>
      ${s.fc ? `<div class="item-sub">Battito medio ${s.fc}${s.fcMax ? `, massimo ${s.fcMax}` : ''}${s.cardio > 0 ? ` · cardio ${esc(String(s.cardioDet).replace(/^solo pesi \+ /, ''))}` : ''}</div>` : ''}
      ${rimbalzo ? `<div class="item-sub" style="color:#f87171">Post 2h: ${s.piccoPost2h} mg/dL${s.minOver180Post2h ? ` · ${s.minOver180Post2h} min sopra 180` : ''}</div>` : ''}
      ${s.conf ? `<div class="item-sub" style="color:#fbbf24">Conf: ${esc(s.conf)}</div>` : ''}
    </div>`;
  }).join('');
}

/* Ipo e sport: per ogni sessione si guarda in quale finestra parte un'ipo. Il confronto "× il solito" usa le ipo all'ora
   nelle ore lontane da qualunque sessione (oltre 24 h dalla fine), così finestre di durata diversa sono paragonabili. */
const ORA_MS = 3600000;
const FINESTRE = [['Durante', null, 0], ['Prime 2 ore', 0, 2], ['Da 2 a 6 ore', 2, 6], ['Da 6 a 12 ore', 6, 12], ['Da 12 a 24 ore', 12, 24]];
function analizzaIpoSport() {
  const ipo = episodiIpo(), ora = Date.now(), inizio = Math.max(storico.da * PASSO, ora - 30 * GIORNO_MS);
  const sess = (state.hud?.recentSport || []).map(s => {
    const t0 = Date.parse(String(s.dt).replace(' ', 'T'));
    return { t0, t1: t0 + Number(s.dur) * 60000, forza: conPesi(s.prof) };
  }).filter(s => s.t0 >= inizio && s.t1 > s.t0).sort((a, b) => a.t0 - b.t0);
  sess.forEach((s, i) => { s.stop = Math.min(ora, sess[i + 1] ? sess[i + 1].t0 : Infinity); });
  const orePresenti = (a, b) => { let n = 0; for (let i = Math.ceil(a / PASSO); i < b / PASSO; i++) if (storico.v[i - storico.da]) n++; return n / 12; };
  const conta = gruppo => FINESTRE.map(([nome, da, a]) => {
    const r = { nome, n: 0, con: 0, ipo: 0, ore: 0 };
    gruppo.forEach(s => {
      const x = da === null ? s.t0 : s.t1 + da * ORA_MS, pieno = da === null ? s.t1 : s.t1 + a * ORA_MS, y = da === null ? s.t1 : Math.min(pieno, s.stop);
      if (y - x < (pieno - x) * 0.7) return; // finestra tagliata o non ancora passata
      const ore = orePresenti(x, y);
      if (ore < (y - x) / ORA_MS * 0.7) return; // troppo poco sensore
      const k = ipo.filter(e => e.t >= x && e.t < y).length;
      r.n++; r.con += k ? 1 : 0; r.ipo += k; r.ore += ore;
    });
    return r;
  });
  // ore di riferimento: dalla prima sessione nota in poi, fuori da [inizio, fine + 24 h] di ogni sessione
  let oreRif = 0, ipoRif = 0, t = sess.length ? sess[0].t1 + 24 * ORA_MS : ora;
  for (const s of sess.slice(1).concat({ t0: ora, t1: ora })) {
    if (s.t0 > t) { oreRif += orePresenti(t, s.t0); ipoRif += ipo.filter(e => e.t >= t && e.t < s.t0).length; }
    t = Math.max(t, s.t1 + 24 * ORA_MS);
  }
  return { sess, tutte: conta(sess), pesi: conta(sess.filter(s => s.forza)), aero: conta(sess.filter(s => !s.forza)), solito: oreRif >= 48 && ipoRif >= 3 ? ipoRif / oreRif : null, oreRif };
}

function renderIpoSport() {
  const box = document.getElementById('ipoSportBox'), attesa = avvisoStorico();
  if (attesa) { box.innerHTML = attesa; return; }
  const R = analizzaIpoSport();
  document.getElementById('ipoSportBadge').textContent = `${R.sess.length} sessioni`;
  const utili = R.tutte.filter(f => f.n >= 4);
  if (!utili.length) { box.innerHTML = '<div class="item-sub">Servono almeno 4 sessioni con il sensore attivo.</div>'; return; }
  const tasso = f => f.ore ? f.ipo / f.ore : 0, quota = (g, i) => g[i].n ? `${g[i].con} su ${g[i].n}` : '--';
  const conIpo = utili.filter(f => f.con >= 2), top = conIpo.length ? conIpo.reduce((a, b) => tasso(b) > tasso(a) ? b : a) : null;
  const righe = R.tutte.map((f, i) => {
    const p = f.n ? f.con / f.n * 100 : 0, poche = f.n < 4;
    const x = !poche && R.solito && f.con >= 2 ? ` · ${f1(tasso(f) / R.solito)} volte il solito` : '';
    return `<div class="cross-r${poche ? ' poche' : ''}"><div class="cross-l">${f.nome}<span>pesi ${quota(R.pesi, i)} · aerobico ${quota(R.aero, i)}</span></div>
      <div class="cross-bar"><div style="width:${p.toFixed(0)}%;background:var(--red)"></div></div>
      <div class="cross-v"><strong>${f.n ? f.con + '/' + f.n : '--'}</strong></div>${poche ? '<div class="cross-nota">poche sessioni</div>' : `<div class="cross-nota">una ipo ogni ${f.ipo ? f1(f.ore / f.ipo) + ' ore' : '--'}${x}</div>`}</div>`;
  }).join('');
  box.innerHTML = `${top ? `<div class="spunto">Il momento più a rischio: <strong>${top.nome.toLowerCase()}</strong>, con un'ipo in ${top.con} sessioni su ${top.n}.</div>` : '<div class="spunto">Nessuna finestra con ipo ripetute.</div>'}
    ${righe}
    <details class="how"><summary>Come si legge</summary>
      <p>${R.solito ? `"Il solito" sono le ore a più di 24 ore da qualunque sessione: un'ipo ogni ${f1(1 / R.solito)} ore.` : 'Mancano ore lontane dallo sport per calcolare quanto è "il solito".'}</p>
      <p>Usa le ultime ${R.sess.length} sessioni e solo letture xDrip. Dentro ci sono anche ipo dovute a un bolo fatto dopo lo sport: mostra quando stare attenti, non la causa. I numeri sono piccoli, quindi conta un andamento che si ripete.</p>
    </details>`;
}

function oraHud() { return Date.parse(String(state.hud?.updatedAt || '').replace(' ', 'T')) || Date.now(); }

// Una sessione appena finita non ha ancora 6 ore di dati: si scrive quanto è passato davvero
function finestraDopo(s, adesso) {
  if (!s.fin) return '';
  const passati = Math.round((adesso - Date.parse(String(s.dt).replace(' ', 'T'))) / 60000 - Number(s.dur));
  if (passati >= 0 && passati < s.fin) return ` (finora, ${passati} min)`;
  return ` (in ${s.fin >= 360 ? '6 h' : s.fin + ' min'})`;
}

function renderFueling() {
  const box = document.getElementById('fuelBox');
  const lista = (state.hud?.recentSport || []).filter(s => Number(s.dur) >= 25 && s.tier !== 'Senza_CGM');
  if (!lista.length) { box.innerHTML = '<div class="item-sub">Nessuna sessione con sensore</div>'; return; }
  const gh = (g, s) => (Number(g) || 0) / (Number(s.dur) / 60);
  const scala = Math.max(60, ...lista.map(s => gh(s.choInteg, s) + gh(s.choCorr, s)));
  const conCarbo = lista.filter(s => !conPesi(s.prof) && Number(s.dur) >= 45 && (s.choInteg + s.choCorr) > 0);
  document.getElementById('fuelBadge').textContent = conCarbo.length ? `Mediana ${Math.round(quantile(conCarbo.map(s => gh(s.choInteg, s) + gh(s.choCorr, s)), 0.5))} g/h` : 'Nessun carbo registrato';
  box.innerHTML = lista.map(s => {
    const a = gh(s.choInteg, s), c = gh(s.choCorr, s), m = s.min6h;
    const col = m === null || m === undefined ? 'var(--muted)' : m < 70 ? 'var(--red)' : m < 90 ? 'var(--amber)' : 'var(--green)';
    const nome = conPesi(s.prof) ? 'Pesi' : esc(s.note || s.disc);
    return `<div class="fuel-row">
      <div class="fuel-l">${ddmm(String(s.dt))} · ${nome}<span>${s.dur} min · ${nomeProfilo(s.prof).replace('Misto Dislivello', 'Intenso')}</span></div>
      <div class="split-bar">${a ? `<div style="width:${(a / scala * 100).toFixed(1)}%;background:#38bdf8"></div>` : ''}${c ? `<div style="width:${(c / scala * 100).toFixed(1)}%;background:#ef4444"></div>` : ''}</div>
      <div class="fuel-v">${Math.round(a + c)}<span>g/h</span></div>
      <div class="fuel-m" style="color:${col}">${m ?? '--'}<span>min dopo</span></div>
    </div>`;
  }).join('');
}

