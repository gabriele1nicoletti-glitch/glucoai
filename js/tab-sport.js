// Scheda SPORT. In alto, per ogni sport, cosa succede di solito alla glicemia e quando arrivano le ipo. Sotto, le ultime sedute.
/* ---------- TAB 4: SPORT ---------- */
// Le ipo si cercano da quando parti a 6 ore dopo la fine. Con meno di 3 sedute uno sport non ha ancora il suo riquadro
const ORA_MS = 3600000, ORE_DOPO = 6, SEDUTE_MIN = 3, SEDUTE_SUBITO = 4;
const FINESTRE = [['Durante', null, 0], ['Prime 2 ore', 0, 2], ['Da 2 a 6 ore', 2, ORE_DOPO]];
const INFLUENZE = {
  'IOB Pre Alto': 'molta insulina attiva alla partenza', 'Pasto Pre Sport': 'avevi mangiato da poco',
  'BG Instabile Pre': 'glicemia già alta, bassa o in movimento alla partenza', 'CamAPS Insulina Durante': 'CamAPS ha dato insulina durante',
  'Insulina Non Disponibile': 'insulina non ancora arrivata', 'Possibile CHO Non Loggato': 'forse carbo non segnati'
};

function nomeSport(s) {
  if (conPesi(s.prof)) return s.prof === 'Forza_Cardio' ? 'Pesi con cardio' : 'Pesi';
  const d = String(s.disc || '');
  return /Run/.test(d) ? 'Corsa' : /Walk|Hike/.test(d) ? 'Camminate' : /Ride|Cycl/.test(d) ? 'Bici' : /Swim/.test(d) ? 'Nuoto' : 'Altro sport';
}
const durataBreve = ms => { const m = Math.round(ms / 300000) * 5; return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}`; };
const volteSu = (k, n) => `${k} ${k === 1 ? 'volta' : 'volte'} su ${n}`;
const mediana = a => a.length ? Math.round(quantile(a, 0.5)) : null;
const numeri = a => a.filter(v => typeof v === 'number' && !isNaN(v));
function letture(a, b) {
  const x = [];
  for (let i = Math.ceil(a / PASSO); i < b / PASSO; i++) { const v = storico.v[i - storico.da]; if (v) x.push(v); }
  return x;
}
const coperta = (a, b) => b > a && letture(a, b).length >= (b - a) / PASSO * 0.7;

// Sedute dalla più vecchia. Quelle in viaggio restano in elenco ma fuori dai conti: gli orari non combaciano con la glicemia
function sedute() {
  const ora = Date.now(), pronto = !avvisoStorico(), ipo = pronto ? episodiIpo() : [];
  const l = (state.hud?.recentSport || []).map(s => {
    const t0 = romaMs(s.dt);
    return { ...s, t0, t1: t0 + Number(s.dur) * 60000, sport: nomeSport(s), viaggio: /Viaggio/.test(s.conf || '') };
  }).filter(s => s.t1 > s.t0).sort((a, b) => a.t0 - b.t0);
  l.forEach((s, i) => {
    s.stop = Math.min(ora, l[i + 1] ? l[i + 1].t0 : Infinity);
    s.limite = Math.min(s.stop, s.t1 + ORE_DOPO * ORA_MS);
    s.inCorso = s.stop === ora && ora < s.t1 + ORE_DOPO * ORA_MS;
    s.vista = pronto && !s.viaggio && coperta(s.t0, s.limite);
    s.minDopo = s.vista && coperta(s.t1, s.limite) ? Math.min(...letture(s.t1, s.limite)) : s.min6h;
    s.ipoDurante = s.vista && ipo.some(e => e.t >= s.t0 && e.t < s.t1);
    s.ipoDopo = s.vista ? ipo.find(e => e.t >= s.t1 && e.t < s.limite) : undefined;
  });
  return { l, ipo };
}

function renderSport() {
  const { l, ipo } = sedute(), utili = l.filter(s => !s.viaggio), box = document.getElementById('sportBox'), attesa = avvisoStorico();
  const gruppi = {};
  utili.forEach(s => (gruppi[s.sport] = gruppi[s.sport] || []).push(s));
  const nomi = Object.keys(gruppi).sort((a, b) => gruppi[b].length - gruppi[a].length), pieni = nomi.filter(n => gruppi[n].length >= SEDUTE_MIN);
  if (attesa) box.innerHTML = `<div class="card">${attesa}</div>`;
  else box.innerHTML = pieni.map(n => cartaSport(n, gruppi[n], ipo)).join('') + cartaDopo(utili, ipo, nomi.filter(n => !pieni.includes(n)).map(n => `${n.toLowerCase()} ${gruppi[n].length}`));
  elencoSedute(l.slice().reverse());
}

/* ---- Un riquadro per sport ---- */
function cartaSport(nome, g, ipo) {
  const viste = g.filter(s => s.vista), con = viste.filter(s => s.ipoDopo), dur = viste.filter(s => s.ipoDurante), n = viste.length;
  const quando = con.length >= 3 ? `, di solito ${durataBreve(quantile(con.map(s => s.ipoDopo.t - s.t1), 0.5))} dopo la fine` : '';
  const frase = !n ? 'Manca il sensore in queste sedute.'
    : !dur.length && !con.length ? 'Mai sotto 70, né durante né nelle 6 ore dopo.'
    : !dur.length ? `Durante mai sotto 70. <strong>Dopo sì: ${volteSu(con.length, n)}</strong>${quando}.`
    : !con.length ? `<strong>Sotto 70 durante: ${volteSu(dur.length, n)}.</strong> Dopo mai.`
    : `Sotto 70 <strong>durante ${volteSu(dur.length, n)}</strong> e <strong>dopo ${volteSu(con.length, n)}</strong>${quando}.`;
  const celle = FINESTRE.map(([lbl, da, a]) => {
    const f = contaFinestra(g, ipo, da, a), q = f.con / f.n;
    return `<div class="sp-c ${f.n < SEDUTE_MIN ? '' : !f.con ? 'ok' : q < 0.34 ? 'mid' : 'no'}"><span>${lbl}</span><b>${f.n < SEDUTE_MIN ? '--' : `${f.con} su ${f.n}`}</b></div>`;
  }).join('');
  const cho = numeri(g.map(s => s.choTot)), lo = Math.min(...cho), hi = Math.max(...cho);
  const carbo = !cho.length || !hi ? 'Nessun carbo segnato durante.' : `Carbo presi durante: di solito <strong>${mediana(cho)} g</strong>${lo < hi ? ` (da ${lo} a ${hi})` : ''}.`;
  const calo = f => { const d = g.filter(s => typeof s.iob === 'number' && f(s.iob) && typeof s.delta === 'number').map(s => s.delta); return d.length >= SEDUTE_MIN ? mediana(d) : null; };
  const tanta = calo(v => v >= 1.5), poca = calo(v => v < 1.5);
  const insulina = tanta !== null && poca !== null ? `<div class="item-sub mt">Durante la seduta cambi di ${variazione(tanta)} se parti con almeno 1,5 U attive, di ${variazione(poca)} con meno.</div>` : '';
  return `<div class="card">
    <div class="card-title"><span>${nome.toUpperCase()}</span><span class="tag-sub">${g.length} sedute</span></div>
    <div class="spunto">${frase}</div>
    <div class="sp-flow">${passo('Parti a', mediana(numeri(g.map(s => s.bgPre))))}<i>→</i>${passo('Finisci a', mediana(numeri(g.map(s => s.bgFine))))}<i>→</i>${passo('Minimo dopo', mediana(numeri(g.map(s => s.minDopo))))}</div>
    <div class="sp-h">Quante volte vai sotto 70</div>
    <div class="sp-celle">${celle}</div>
    <div class="item-sub mt">${carbo}</div>${insulina}
  </div>`;
}
const passo = (lbl, v) => `<div><span>${lbl}</span><b class="${bgClass(v)}">${v ?? '--'}</b></div>`;

// Una finestra conta solo se è passata almeno per il 70% prima della seduta dopo e il sensore c'era
function contaFinestra(g, ipo, da, a) {
  const r = { n: 0, con: 0, ipo: 0, ore: 0 };
  g.forEach(s => {
    const x = da === null ? s.t0 : s.t1 + da * ORA_MS, pieno = da === null ? s.t1 : s.t1 + a * ORA_MS, y = da === null ? s.t1 : Math.min(pieno, s.stop);
    if (y - x < (pieno - x) * 0.7 || !coperta(x, y)) return;
    const k = ipo.filter(e => e.t >= x && e.t < y).length;
    r.n++; r.con += k ? 1 : 0; r.ipo += k; r.ore += letture(x, y).length / 12;
  });
  return r;
}

/* Dopo le 6 ore si confronta la frequenza delle ipo con quella dei momenti lontani da qualunque seduta (oltre 24 h dalla fine). */
function cartaDopo(g, ipo, pochi) {
  let oreRif = 0, ipoRif = 0;
  g.forEach((s, i) => {
    const da = s.t1 + 24 * ORA_MS, a = g[i + 1] ? g[i + 1].t0 : Date.now();
    if (a > da) { oreRif += letture(da, a).length / 12; ipoRif += ipo.filter(e => e.t >= da && e.t < a).length; }
  });
  const tardi = [contaFinestra(g, ipo, 6, 12), contaFinestra(g, ipo, 12, 24)].reduce((x, f) => ({ ipo: x.ipo + f.ipo, ore: x.ore + f.ore }), { ipo: 0, ore: 0 });
  const volte = oreRif >= 48 && ipoRif >= 3 && tardi.ore >= 48 ? tardi.ipo / tardi.ore / (ipoRif / oreRif) : null;
  const frase = volte === null ? '' : volte < 1.4 ? 'Dopo 6 ore le ipo tornano frequenti come nei giorni senza sport.' : `Anche tra 6 e 24 ore dopo le ipo sono più frequenti del solito: ${f1(volte)} volte.`;
  return `<div class="card">
    ${frase ? `<div class="item-sub sp-t">${frase}</div>` : ''}
    ${pochi.length ? `<div class="item-sub sp-t">Troppo poche per un riquadro: ${pochi.join(', ')}. Ne servono ${SEDUTE_MIN}.</div>` : ''}
    <details class="how sp-how"><summary>Come si legge</summary>
      <p>"Sotto 70" vuol dire per almeno 15 minuti. Si guarda da quando parti a 6 ore dopo la fine, o fino alla seduta successiva.</p>
      <p>Parti, finisci e minimo dopo sono i valori di mezzo delle tue sedute: metà stanno sopra, metà sotto.</p>
      <p>Nelle ore dopo ci sono anche la cena e il suo bolo: i numeri dicono quando stare attento, non che la causa sia solo lo sport.</p>
      <p>Le sedute sono ancora poche: conta ciò che si ripete. Quelle in viaggio restano fuori dai conti.</p>
    </details>
  </div>`;
}

/* ---- Ultime sedute ---- */
function verdetto(s) {
  if (s.viaggio) return ['b-info', 'In viaggio'];
  if (s.tier === 'Senza_CGM') return ['b-info', 'Senza sensore'];
  if (s.ipoDurante) return ['b-bad', s.ipoDopo ? 'Sotto 70 durante e dopo' : 'Sotto 70 durante'];
  if (s.ipoDopo) return ['b-bad', s.ipoDopo.t - s.t1 < 300000 ? 'Sotto 70 alla fine' : `Sotto 70 dopo ${durataBreve(s.ipoDopo.t - s.t1)}`];
  if (Math.min(...numeri([s.bgFine, s.minDopo])) < 70) return s.vista ? ['b-warn', 'Appena sotto 70'] : ['b-bad', 'Sotto 70'];
  if (Number(s.minOver180Post2h) >= 30) return ['b-warn', 'Alta dopo'];
  return s.inCorso ? ['b-info', 'Ancora in corso'] : ['b-ok', 'Mai sotto 70'];
}

function elencoSedute(l) {
  const box = document.getElementById('sportList'), aperti = box.querySelector('.altri')?.open;
  if (!l.length) { box.innerHTML = '<div class="item-sub">Nessuna seduta.</div>'; return; }
  const voci = l.map(s => {
    const [cls, testo] = verdetto(s), giorno = new Date(s.t0).toLocaleDateString('it-IT', { weekday: 'short', timeZone: 'Europe/Rome' });
    const val = v => `<b class="${bgClass(v)}">${v ?? '--'}</b>`;
    const influenze = String(s.conf || '').split(', ').map(c => INFLUENZE[c]).filter(Boolean);
    const dettagli = [
      `Partenza alle ${String(s.dt).slice(11, 16)}, insulina attiva ${typeof s.iob === 'number' ? `${s.iob} U` : 'non ancora arrivata'}.`,
      s.choCorr > 0 ? `Carbo: ${s.choInteg || 0} g per lo sforzo, ${s.choCorr} g per correggere un calo.` : '',
      s.fc ? `Battito medio ${s.fc}${s.fcMax ? `, massimo ${s.fcMax}` : ''}${s.cardio > 0 ? `, con ${s.cardio} min di cardio` : ''}.` : '',
      influenze.length ? `Può aver influito: ${influenze.join(', ')}.` : ''
    ].filter(Boolean);
    return `<div class="item">
      <div class="item-top"><div class="item-title">${giorno} ${ddmm(String(s.dt))} · ${esc(s.note || s.sport)}, ${s.dur} min</div><span class="badge ${cls}">${testo}</span></div>
      ${s.viaggio ? '<div class="item-sub">Orari diversi dalla glicemia: non entra nei conti.</div>' : `<div class="sp-riga">Inizio ${val(s.bgPre)} · fine ${val(s.bgFine)} · minimo dopo ${val(s.minDopo)}</div>
      <div class="item-sub">${s.choTot > 0 ? `${s.choTot} g di carbo durante` : 'Nessun carbo durante'}${Number(s.minOver180Post2h) >= 30 ? `, poi risalita fino a ${s.piccoPost2h}` : ''}</div>
      <details class="sp-det"><summary>Dettagli</summary>${dettagli.map(d => `<div class="item-sub">${d}</div>`).join('')}</details>`}
    </div>`;
  });
  const altri = voci.slice(SEDUTE_SUBITO);
  box.innerHTML = voci.slice(0, SEDUTE_SUBITO).join('') + (altri.length ? `<details class="how altri"${aperti ? ' open' : ''}><summary>${altri.length === 1 ? "Un'altra seduta" : `Altre ${altri.length} sedute`}</summary><div class="list">${altri.join('')}</div></details>` : '');
}
