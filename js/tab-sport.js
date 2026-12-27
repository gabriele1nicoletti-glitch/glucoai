// Scheda SPORT. In alto, per ogni sport, cosa succede di solito alla glicemia e quando arrivano le ipo. Sotto, le ultime sedute.
/* ---------- TAB 4: SPORT ---------- */
// Si guarda da quando parti a 6 ore dopo la fine. Con meno di 3 sedute uno sport non ha ancora il suo riquadro
const ORA_MS = 3600000, ORE_DOPO = 6, SEDUTE_MIN = 3, SEDUTE_SUBITO = 4, SEDUTE_ELENCO = 15;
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
const minimo = (a, b) => { const x = letture(a, b); return x.length ? Math.min(...x) : null; };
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
    s.minDopo = s.vista && coperta(s.t1, s.limite) ? minimo(s.t1, s.limite) : s.min6h;
    // Durante conta ogni lettura sotto 70, anche se eri già sotto alla partenza
    s.minDurante = Math.min(...numeri([s.minDur, s.vista ? minimo(s.t0, s.t1) : null, s.bgFine]));
    s.sottoDurante = !s.viaggio && s.minDurante < 70;
    s.sottoDopo = s.vista && s.minDopo < 70;
    if (s.sottoDopo) for (let t = Math.ceil(s.t1 / PASSO) * PASSO; s.primoSotto === undefined; t += PASSO) { const v = storico.v[t / PASSO - storico.da]; if (v && v < 70) s.primoSotto = t - s.t1; }
  });
  return { l, ipo };
}

function renderSport() {
  const { l, ipo } = sedute(), utili = l.filter(s => !s.viaggio && s.tier !== 'Senza_CGM' && typeof s.bgPre === 'number'), box = document.getElementById('sportBox'), attesa = avvisoStorico();
  const gruppi = {};
  utili.forEach(s => (gruppi[s.sport] = gruppi[s.sport] || []).push(s));
  const nomi = Object.keys(gruppi).sort((a, b) => gruppi[b].length - gruppi[a].length), pieni = nomi.filter(n => gruppi[n].length >= SEDUTE_MIN);
  if (attesa) box.innerHTML = `<div class="card">${attesa}</div>`;
  else box.innerHTML = pieni.map(n => cartaSport(n, gruppi[n], l)).join('') + cartaDopo(utili, ipo, nomi.filter(n => !pieni.includes(n)).map(n => `${n.toLowerCase()} ${gruppi[n].length}`));
  elencoSedute(l.slice(-SEDUTE_ELENCO).reverse());
}

/* ---- Un riquadro per sport ---- */
function cartaSport(nome, g, tutte) {
  const dur = g.filter(s => s.sottoDurante), gia = dur.filter(s => s.bgPre < 70), viste = g.filter(s => s.vista), dopo = viste.filter(s => s.sottoDopo);
  const quando = dopo.length >= 3 ? `, di solito ${durataBreve(quantile(dopo.map(s => s.primoSotto), 0.5))} dalla fine` : '';
  const fDur = dur.length ? `Sotto 70 <strong>durante ${volteSu(dur.length, g.length)}</strong>${gia.length ? ` (${gia.length === 1 ? 'una' : gia.length} partendo già sotto)` : ''}` : 'Durante mai sotto 70';
  const fDopo = !viste.length ? '' : dopo.length ? `${dur.length ? ' e' : '. Dopo sì:'} <strong>${dur.length ? 'dopo ' : ''}${volteSu(dopo.length, viste.length)}</strong>${quando}` : dur.length ? '. Dopo mai' : ', e nemmeno nelle 6 ore dopo';
  // Ogni fascia si confronta con le stesse ore nei giorni senza sport: sotto un quarto di differenza non si dà la colpa allo sport
  const fasce = FINESTRE.map(([lbl, da, a]) => ({ lbl, da, f: da === null ? { n: g.length, con: dur.length } : contaFinestra(g, da, a), b: senzaSport(g, tutte, da, a) }));
  const celle = fasce.map(({ lbl, f, b }) => {
    const q = f.con / f.n;
    return `<div class="sp-c ${f.n < SEDUTE_MIN ? '' : !f.con ? 'ok' : q < 0.34 ? 'mid' : 'no'}"><span>${lbl}</span><b>${f.n < SEDUTE_MIN ? '--' : `${f.con} su ${f.n}`}</b><span>${b.n < SEDUTE_MIN ? 'senza sport --' : `senza sport ${b.con} su ${b.n}`}</span></div>`;
  }).join('');
  const confronti = fasce.filter(x => x.da !== null && x.f.n >= SEDUTE_MIN && x.b.n >= SEDUTE_MIN && x.f.con + x.b.con).map(({ lbl, f, b }) => {
    const d = f.con / f.n - b.con / b.n;
    return `<strong>${lbl}:</strong> ${d >= 0.25 ? 'sembra lo sport' : d <= -0.25 ? 'succede di più senza sport' : 'succede anche senza sport'} (${b.con} su ${b.n} senza).`;
  });
  const base = confronti.length ? confronti.join(' ') : 'Ancora troppo pochi giorni senza sport per un confronto.';
  return `<div class="card">
    <div class="card-title"><span>${nome.toUpperCase()}</span><span class="tag-sub">${g.length} sedute</span></div>
    <div class="spunto">${fDur}${fDopo}.<div class="sp-base">${base}</div></div>
    <div class="sp-flow">${passo('Parti a', mediana(numeri(g.map(s => s.bgPre))))}<i>→</i>${passo('Finisci a', mediana(numeri(g.map(s => s.bgFine))))}<i>→</i>${passo('Minimo dopo', mediana(numeri(g.map(s => s.minDopo))))}</div>
    <div class="sp-h">Quante volte sei stato sotto 70</div>
    <div class="sp-celle">${celle}</div>
    <div class="sp-h">Cosa fare, in linea di massima</div>
    <dl class="sp-cosa">${consigli(nome, g).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
  </div>`;
}
const passo = (lbl, v) => `<div><span>${lbl}</span><b class="${bgClass(v)}">${v ?? '--'}</b></div>`;

/* Indicazioni generali, solo carbo ed Ease-off. Soglie e grammi sono gli stessi dell'avviso Telegram (SPORT_IPO.gs): tabella EASD/ISPAD 2025
   e regole L-05, L-17, L-23. I numeri "di solito" si ricalcolano dalle ultime sedute. */
function consigli(nome, g) {
  const pesi = /^Pesi/.test(nome), cho = numeri(g.map(s => s.choTot)), r5 = v => Math.round(v / 5) * 5;
  const prima = nome === 'Pesi' ? 'Ease-off circa un\'ora prima. Carbo solo se parti sotto 90: 10-20 g.'
    : 'Ease-off circa un\'ora prima. Tra 70 e 125 prendi 10-20 g, da 126 in su niente.';
  const basso = 'Sotto 70 non partire: 15-20 g e aspetta di risalire. Sopra 270 controlla prima i chetoni.';
  let durante, dopo;
  if (nome === 'Pesi') durante = 'Di solito niente. Sotto 126 e in discesa: 3-20 g secondo la freccia.';
  else {
    const giu = mediana(numeri(g.map(s => s.inv))), con = g.filter(s => s.choTot > 0 && !(s.bgPre < 70)); // se parti già sotto non è colpa dei carbo
    const pochi = con.filter(s => Math.min(s.minDurante, s.min6h ?? 999) < 70).length, troppi = con.filter(s => s.piccoPost2h > 180).length;
    const esito = con.length < SEDUTE_MIN || !(pochi + troppi) ? '' : troppi > pochi + 1 ? ` Poi sei risalito oltre 180 in ${troppi} su ${con.length}: resta basso.`
      : pochi > troppi + 1 ? ` Sei comunque sceso sotto 70 in ${pochi} su ${con.length}: resta alto.` : ' A volte erano pochi (sotto 70), a volte troppi (oltre 180 dopo): prendili in due volte, non tutti insieme.';
    durante = `Sotto 126 e in discesa: 3-20 g secondo la freccia, ricontrolla ogni 20 minuti.${giu ? ` Di solito cali dal minuto ${giu}.` : ''}${cho.length && mediana(cho) ? ` Finora ne hai presi ${mediana(cho)} g.${esito}` : ''}`;
  }
  const cali = g.filter(s => s.fin >= 45 && typeof s.bgFine === 'number' && typeof s.min6h === 'number').map(s => s.bgFine - s.min6h), calo = cali.length >= SEDUTE_MIN ? Math.max(0, r5(quantile(cali, 0.5))) : pesi ? 70 : 10;
  if (calo >= 30) dopo = `Di solito cali ancora di ${calo}: se finisci sotto ${70 + calo}, 10-15 g subito. Ricontrolla a 15, 30 e 45 minuti e prima del bolo del pasto.`;
  else dopo = 'Se sei sotto 90 e non risali, 3-9 g. Ricontrolla a 15, 30 e 45 minuti e prima del bolo del pasto.';
  return [['Prima', `${prima} ${basso}`], ['Durante', durante], ['Dopo', dopo]].map(([k, v]) => [k, v.replace(/(\d)-(\d+) g/g, '$1\u2011$2\u00a0g').replace(/(\d) g/g, '$1\u00a0g')]);
}

// Una finestra conta solo se è passata almeno per il 70% prima della seduta dopo e il sensore c'era
function contaFinestra(g, da, a) {
  const r = { n: 0, con: 0 };
  g.forEach(s => {
    const x = s.t1 + da * ORA_MS, pieno = s.t1 + a * ORA_MS, y = Math.min(pieno, s.stop);
    if (y - x < (pieno - x) * 0.7 || !coperta(x, y)) return;
    r.n++; r.con += minimo(x, y) < 70 ? 1 : 0;
  });
  return r;
}

// Il confronto: le stesse 6 ore della giornata nei giorni in cui non hai fatto sport (dopo l'ultimo viaggio)
const giornoRoma = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
function senzaSport(g, tutte, da, a) {
  const reali = tutte.filter(s => !s.viaggio), conSport = new Set(reali.map(s => giornoRoma(s.t0))), ora = Date.now(), r = { n: 0, con: 0 };
  if (!reali.length) return r;
  const ritorno = Math.max(0, ...tutte.filter(s => s.viaggio).map(s => s.t1)), primo = Math.max(ritorno + 24 * ORA_MS, reali[0].t0);
  const orario = f => quantile(g.map(s => f(s) - romaMs(giornoRoma(s.t0) + ' 00:00')), 0.5), inizio = orario(s => s.t0), fine = orario(s => s.t1);
  const x0 = da === null ? inizio : fine + da * ORA_MS, y0 = da === null ? fine : fine + a * ORA_MS;
  for (let t = primo; t < ora; t += 24 * ORA_MS) {
    const k = giornoRoma(t), mezzanotte = romaMs(k + ' 00:00'), x = mezzanotte + x0, y = mezzanotte + y0;
    if (conSport.has(k) || y > ora || !coperta(x, y)) continue;
    r.n++; r.con += minimo(x, y) < 70 ? 1 : 0;
  }
  return r;
}

/* Oltre le 6 ore pesano pasti, boli e sonno: si mostra solo ogni quante ore arriva un'ipo, accanto alle ore lontane da qualunque seduta. */
function cartaDopo(g, ipo, pochi) {
  const conta = (da, a) => ({ ore: letture(da, a).length / 12, ipo: ipo.filter(e => e.t >= da && e.t < a).length });
  const somma = l => l.reduce((x, f) => ({ ore: x.ore + f.ore, ipo: x.ipo + f.ipo }), { ore: 0, ipo: 0 });
  const tardi = somma(g.map(s => conta(s.t1 + ORE_DOPO * ORA_MS, Math.max(s.t1 + ORE_DOPO * ORA_MS, Math.min(s.t1 + 24 * ORA_MS, s.stop)))));
  const lontano = somma(g.map((s, i) => conta(s.t1 + 24 * ORA_MS, Math.max(s.t1 + 24 * ORA_MS, g[i + 1] ? g[i + 1].t0 : Date.now()))));
  const ogni = f => f.ipo ? `un'ipo ogni ${Math.round(f.ore / f.ipo)} ore` : 'nessuna ipo';
  const frase = tardi.ore >= 48 && lontano.ore >= 24 ? `Da 6 a 24 ore dopo lo sport: <strong>${ogni(tardi)}</strong>. Lontano dallo sport: <strong>${ogni(lontano)}</strong>. Qui dentro ci sono anche pasti, boli e sonno: per ora è solo un'indicazione, avrà più senso con più mesi.` : '';
  return `<div class="card">
    <div class="card-title"><span>IL RESTO DELLA GIORNATA</span></div>
    ${frase ? `<div class="item-sub sp-t">${frase}</div>` : ''}
    ${pochi.length ? `<div class="item-sub sp-t">Ancora senza riquadro: ${pochi.join(', ')}. Ne servono ${SEDUTE_MIN}.</div>` : ''}
    <details class="how sp-how"><summary>Come si legge</summary>
      <p>Si guarda da quando parti a 6 ore dopo la fine, o fino alla seduta successiva. Basta una lettura sotto 70.</p>
      <p>Parti, finisci e minimo dopo sono i valori di mezzo delle tue sedute: metà stanno sopra, metà sotto.</p>
      <p>Nelle 6 ore dopo c'è spesso anche la cena con il suo bolo. "Senza sport" sono le stesse ore nei giorni in cui non ti sei allenato, da quando sei tornato dal viaggio.</p>
      <p>"Cosa fare" viene dalle tue regole L-05, L-17 e L-23 e dalla tabella europea EASD/ISPAD. Sono zuccheri rapidi, segnati in CamAPS come trattamento ipo. I numeri cambiano con le tue sedute.</p>
      <p>Le sedute sono ancora poche: conta ciò che si ripete. Quelle in viaggio restano fuori dai conti.</p>
    </details>
  </div>`;
}

/* ---- Ultime sedute ---- */
function verdetto(s) {
  if (s.viaggio) return ['b-info', 'In viaggio'];
  if (s.tier === 'Senza_CGM') return ['b-info', 'Senza sensore'];
  if (s.sottoDurante) return ['b-bad', s.sottoDopo ? 'Sotto 70 durante e dopo' : 'Sotto 70 durante'];
  if (s.sottoDopo) return ['b-bad', s.primoSotto < 300000 ? 'Sotto 70 alla fine' : `Sotto 70 dopo ${durataBreve(s.primoSotto)}`];
  if (s.minDopo < 70) return ['b-bad', 'Sotto 70'];
  if (Number(s.minOver180Post2h) >= 30) return ['b-warn', 'Alta dopo'];
  return s.inCorso ? ['b-info', 'Ancora in corso'] : ['b-ok', 'Mai sotto 70'];
}

function elencoSedute(l) {
  const box = document.getElementById('sportList'), aperti = box.querySelector('.altri')?.open;
  if (box.querySelector('.sg-k input:focus')) return; // stai incollando la chiave: non si ridisegna sotto le dita
  const aperte = new Set([...box.querySelectorAll('.sp-det[open] .sg')].map(x => x.dataset.t)); // all'aggiornamento restano aperte
  sgSedute = Object.fromEntries(l.map(s => [s.t0, s]));
  if (!l.length) { box.innerHTML = '<div class="item-sub">Nessuna seduta.</div>'; return; }
  const voci = l.map(s => {
    const [cls, testo] = verdetto(s), giorno = new Date(s.t0).toLocaleDateString('it-IT', { weekday: 'short', timeZone: 'Europe/Rome' });
    const val = v => `<b class="${bgClass(v)}">${v ?? '--'}</b>`;
    const influenze = String(s.conf || '').split(', ').map(c => INFLUENZE[c]).filter(Boolean);
    const dettagli = [
      `Partenza alle ${String(s.dt).slice(11, 16)}, insulina attiva ${typeof s.iob === 'number' ? `${s.iob} U` : 'non ancora arrivata'}${s.ease ? ', Ease-off acceso' : ''}.`,
      isFinite(s.minDurante) ? `Punto più basso durante: ${s.minDurante}.` : '',
      s.choCorr > 0 ? `Carbo: ${s.choInteg || 0} g per lo sforzo, ${s.choCorr} g per correggere un calo.` : '',
      s.fc ? `Battito medio ${s.fc}${s.fcMax ? `, massimo ${s.fcMax}` : ''}${s.cardio > 0 ? `, con ${s.cardio} min di cardio` : ''}.` : '',
      influenze.length ? `Può aver influito: ${influenze.join(', ')}.` : ''
    ].filter(Boolean);
    return `<div class="item">
      <div class="item-top"><div class="item-title">${giorno} ${ddmm(String(s.dt))} · ${esc(s.note || s.sport)}, ${s.dur} min</div><span class="badge ${cls}">${testo}</span></div>
      ${s.viaggio ? '<div class="item-sub">Orari diversi dalla glicemia: non entra nei conti.</div>' : `<div class="sp-riga">Inizio ${val(s.bgPre)} · fine ${val(s.bgFine)} · minimo dopo ${val(s.minDopo)}</div>
      <div class="item-sub">${s.choTot > 0 ? `${s.choTot} g di carbo durante` : 'Nessun carbo durante'}${Number(s.minOver180Post2h) >= 30 ? `, poi risalita fino a ${s.piccoPost2h}` : ''}</div>
      <details class="sp-det"${aperte.has(String(s.t0)) ? ' open' : ''}><summary>Grafico e dettagli</summary>${s.tier === 'Senza_CGM' ? '' : `<div class="sg" data-t="${s.t0}"></div>`}${dettagli.map(d => `<div class="item-sub">${d}</div>`).join('')}</details>`}
    </div>`;
  });
  const altri = voci.slice(SEDUTE_SUBITO);
  box.innerHTML = voci.slice(0, SEDUTE_SUBITO).join('') + (altri.length ? `<details class="how altri"${aperti ? ' open' : ''}><summary>${altri.length === 1 ? "Un'altra seduta" : `Altre ${altri.length} sedute`}</summary><div class="list">${altri.join('')}</div></details>` : '');
}
