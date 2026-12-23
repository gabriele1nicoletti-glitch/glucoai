// Scheda SFIDA: serie di giorni, stelle, livello, calendario, record e medaglie. Tutto si calcola dallo storico del sensore già sul telefono.
/* ---------- TAB SFIDA ----------
   Un giorno vale da 0 a 3 stelle: ★ almeno 70% nel range, ★★ almeno 80%, ★★★ almeno 90%.
   Con il 4% o più di tempo sotto 70 vale al massimo ★: tenere bassa la media a forza di ipo non deve convenire.
   La serie conta i giorni da ★★★ di fila. Un giorno con poco sensore (sotto il 70% delle letture) non conta e non spezza. */
const STELLE = [70, 80, 90], IPO_MAX = 4, SENSORE_MIN = 0.7, TAPPE = [7, 14, 30], BLOCCHI_GIORNO = 288;
const LIVELLI = [0, 10, 25, 45, 70, 100, 135, 175, 220, 270, 330, 400];
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
const durataTesto = min => min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}` : `${min} min`;

function stelleDi(tir, tbr) {
  const n = STELLE.filter(s => tir >= s).length;
  return tbr >= IPO_MAX ? Math.min(1, n) : n;
}

// Un elemento per giorno, dal primo con letture a oggi
function giorniSfida() {
  const primo = storico.v.findIndex(v => v > 0), out = [];
  if (primo < 0) return out;
  const g = new Date((storico.da + primo) * PASSO); g.setHours(0, 0, 0, 0);
  for (; g.getTime() <= Date.now(); g.setDate(g.getDate() + 1)) {
    const da = g.getTime(), a = new Date(g.getFullYear(), g.getMonth(), g.getDate() + 1).getTime(), oggi = a > Date.now();
    const i0 = Math.round(da / PASSO) - storico.da, x = storico.v.slice(Math.max(0, i0), Math.max(0, i0 + Math.round((a - da) / PASSO)));
    const lette = x.filter(v => v > 0), sotto = lette.filter(v => v < 70).length, sopra = lette.filter(v => v > 180).length;
    const attese = oggi ? Math.max(1, Math.floor((Date.now() - da) / PASSO)) : Math.round((a - da) / PASSO);
    const tir = lette.length ? (lette.length - sotto - sopra) / lette.length * 100 : 0, tbr = lette.length ? sotto / lette.length * 100 : 0;
    const valido = lette.length / attese >= SENSORE_MIN;
    out.push({ t: da, k: g.toLocaleDateString('sv-SE'), oggi, n: lette.length, sotto, sopra, tir, tbr, valido, stelle: valido && !oggi ? stelleDi(tir, tbr) : null });
  }
  return out;
}

// Serie di giorni consecutivi che rispettano una condizione; i giorni con poco sensore si saltano
function serie(giorni, ok) {
  let ora = 0, max = 0, fine = null;
  giorni.forEach(g => {
    if (g.oggi || !g.valido) return;
    ora = ok(g) ? ora + 1 : 0;
    if (ora > max) { max = ora; fine = g; }
  });
  return { ora, max, fine };
}

// Margini di oggi: minuti fuori range che restano, sul giorno intero, prima di perdere ogni stella.
// Le ipo non sono un margine da spendere: oltre il limite le stelle alte sono perse e basta
function margini(o) {
  const troppeIpo = o.sotto >= BLOCCHI_GIORNO * IPO_MAX / 100;
  return STELLE.map((s, i) => {
    const min = (Math.floor(BLOCCHI_GIORNO * (100 - s) / 100) - o.sotto - o.sopra) * 5, perIpo = i > 0 && troppeIpo;
    return { stelle: i + 1, min, perIpo, viva: min >= 0 && !perIpo };
  });
}

// Le stelle dei giorni usciti dallo storico (90 giorni) restano salvate sul telefono, così livello e record non scendono
const STELLE_KEY = 'glucoai_stelle_v1';
function conArchivio(G) {
  const a = leggiMemoria(STELLE_KEY) || {}, primo = G.length ? G[0].k : '9999';
  const vecchi = Object.keys(a).filter(k => k < primo).sort().map(k => ({ k, t: Date.parse(k + 'T00:00'), stelle: a[k][0], tir: a[k][1], tbr: a[k][2], sotto: a[k][3], valido: true, archivio: true }));
  // il primo giorno dello storico può essere tagliato a metà: se è già in archivio vale quello
  if (G.length && a[primo] && !G[0].oggi && G[0].n < BLOCCHI_GIORNO * 0.9) Object.assign(G[0], { stelle: a[primo][0], tir: a[primo][1], tbr: a[primo][2], sotto: a[primo][3], valido: true });
  G.forEach(g => { if (!g.oggi && g.valido) a[g.k] = [g.stelle, Math.round(g.tir * 10) / 10, Math.round(g.tbr * 10) / 10, g.sotto]; else delete a[g.k]; });
  scriviMemoria(STELLE_KEY, a);
  return vecchi.concat(G);
}

// Serie di blocchi da 5 minuti in cui ok(i, v) è vero: la più lunga e quella ancora aperta, in ore.
// Un buco del sensore più lungo di bucoMax blocchi interrompe la serie
function serieOre(ok, bucoMax) {
  let ini = -1, ult = -1, max = 0;
  const chiudi = () => { if (ini >= 0) max = Math.max(max, (ult - ini + 1) / 12); ini = -1; };
  storico.v.forEach((v, i) => {
    if (!v) { if (ini >= 0 && i - ult > bucoMax) chiudi(); return; }
    if (ok(i, v)) { if (ini < 0) ini = i; ult = i; } else chiudi();
  });
  const ora = ini < 0 ? 0 : (ult - ini + 1) / 12;
  return { ora, max: Math.max(max, ora) };
}

// Record con tre soglie (bronzo, argento, oro). Nessuna premia la glicemia bassa: contano il range e le ore senza ipo
const RECORD_KEY = 'glucoai_record_v1';
function medaglie(S) {
  const { chiusi, tre, due } = S, ipo = episodiIpo(), inIpo = new Set();
  ipo.forEach(e => { for (let t = e.t; t <= e.fine; t += PASSO) inIpo.add(Math.round(t / PASSO) - storico.da); });
  const range = serieOre((i, v) => v >= 70 && v <= 180, 6), senza = serieOre(i => !inIpo.has(i), 36);
  const buoni = chiusi.filter(g => g.tbr < IPO_MAX), top = buoni.length ? buoni.reduce((a, b) => b.tir >= a.tir ? b : a) : null;
  let sett = null;
  for (let i = 6; i < chiusi.length; i++) {
    const w = chiusi.slice(i - 6, i + 1), m = media(w.map(g => g.tir)), sotto = media(w.map(g => g.tbr));
    if (w[6].t - w[0].t < 9 * GIORNO_MS && sotto < IPO_MAX && (!sett || m >= sett.m)) sett = { m, da: w[0].k, a: w[6].k };
  }
  const notte = g => { if (g.archivio) return false; const i = Math.round(g.t / PASSO) - storico.da, x = storico.v.slice(Math.max(0, i), Math.max(0, i + 72)).filter(v => v > 0); return x.length >= 50 && x.every(v => v >= 70 && v <= 180); };
  const pesi = (state.hud?.recentSport || []).filter(s => s.prof === 'Forza').map(s => { const a = Date.parse(String(s.dt).replace(' ', 'T')); return { a, b: a + Number(s.dur) * 60000 + 6 * ORA_MS }; })
    .filter(s => s.b < Date.now() && (metriche(s.a, s.b)?.copertura || 0) >= SENSORE_MIN).sort((x, y) => x.a - y.a);
  let sp = 0, spMax = 0; pesi.forEach(s => { sp = ipo.some(e => e.t >= s.a && e.t < s.b) ? 0 : sp + 1; spMax = Math.max(spMax, sp); });
  const ore = h => h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} g${Math.floor(h % 24) ? ` ${Math.floor(h % 24)} h` : ''}`, pc = v => Math.floor(v) + '%', gg = n => plurale(n, 'giorno', 'giorni');
  const salvati = leggiMemoria(RECORD_KEY) || {};
  const L = [
    { id: 'range', nome: 'Di fila nel range', v: range.max, ora: range.ora, soglie: [12, 24, 48], fmt: ore },
    { id: 'ipo', nome: 'Senza ipo', v: senza.max, ora: senza.ora, soglie: [24, 72, 168], fmt: ore },
    { id: 'giorno', nome: 'Giorno migliore', v: top ? top.tir : 0, soglie: [80, 90, 97], fmt: pc, quando: top && `il ${ddmm(top.k)}` },
    { id: 'sett', nome: 'Settimana migliore', v: sett ? sett.m : 0, soglie: [70, 80, 90], fmt: pc, quando: sett && `${ddmm(sett.da)}–${ddmm(sett.a)}`, vuoto: `serve una settimana con meno del ${IPO_MAX}% sotto 70` },
    { id: 'tre', nome: 'Serie da ★★★', v: tre.max, ora: tre.ora, soglie: [2, 4, 7], fmt: gg },
    { id: 'due', nome: 'Serie da almeno ★★', v: due.max, ora: due.ora, soglie: [3, 7, 14], fmt: gg },
    { id: 'pesi', nome: 'Pesi senza ipo dopo', v: spMax, ora: sp, soglie: [1, 3, 5], fmt: n => plurale(n, 'seduta', 'sedute'), vuoto: pesi.length ? `ipo entro 6 ore in ${pesi.length} su ${pesi.length}` : 'nessuna seduta recente' },
    { id: 'notti', nome: 'Notti tutte nel range', v: chiusi.filter(notte).length, soglie: [5, 15, 40], fmt: n => plurale(n, 'notte', 'notti') }
  ];
  L.forEach(r => {
    if (salvati[r.id] > r.v + 0.05) { r.v = salvati[r.id]; r.quando = ''; }
    salvati[r.id] = Math.round(r.v * 100) / 100;
    r.m = r.soglie.filter(s => r.v >= s).length;
    r.verso = r.m < 3 ? Math.min(100, r.v / r.soglie[r.m] * 100) : 100;
    r.vivo = r.ora > 0 && r.ora >= r.v - 0.05;
  });
  scriviMemoria(RECORD_KEY, salvati);
  return L;
}

function statoSfida() {
  const S0 = giorniSfida();
  if (!S0.length) return null;
  const G = conArchivio(S0);
  const o = G[G.length - 1].oggi ? G[G.length - 1] : null, chiusi = G.filter(g => !g.oggi && g.valido);
  const tre = serie(G, g => g.stelle === 3), due = serie(G, g => g.stelle >= 2), M = o ? margini(o) : [];
  const viva = !!(o && M[2].viva), tot = chiusi.reduce((s, g) => s + g.stelle, 0);
  let liv = 0; while (liv + 1 < LIVELLI.length && tot >= LIVELLI[liv + 1]) liv++;
  const tappa = TAPPE.find(t => tre.ora < t) || Math.floor(tre.ora / 30) * 30 + 30;
  return { G, o, M, tre, due, viva, tot, liv: liv + 1, daLiv: LIVELLI[liv], aLiv: LIVELLI[liv + 1] || null, tappa, chiusi };
}

const stelleHtml = (n, cls = '') => `<span class="st ${cls}">${[1, 2, 3].map(i => `<i class="${n >= i ? 'on' : ''}">★</i>`).join('')}</span>`;

// Frase del giorno: sempre la stella più alta ancora raggiungibile, mai "giornata persa"
function fraseOggi(S) {
  const o = S.o, alta = S.M.filter(m => m.viva).pop();
  if (!o || o.n < 12) return 'La giornata è appena iniziata.';
  if (!alta) return 'Oggi niente stelle: domani si riparte da zero, i record restano.';
  const perche = alta.stelle === 3 ? 'In gioco ' : S.M[2].perIpo ? 'Oggi troppo tempo sotto 70: resta in gioco ' : 'Le tre stelle sono andate, resta in gioco ';
  return `${perche}<strong>${'★'.repeat(alta.stelle)}</strong>. Margine fuori range: <strong>${durataTesto(alta.min)}</strong>.`;
}

// Pallini della serie: giorni fatti, oggi, giorni che mancano alla tappa
function palliniSerie(S) {
  const n = S.tappa <= 14 ? S.tappa : 0;
  if (!n) return `<div class="prog-track sf-p"><div class="prog-fill" style="width:${Math.min(100, S.tre.ora / S.tappa * 100)}%;background:var(--amber)"></div></div>`;
  return `<div class="sf-dots" style="--n:${n}">${Array.from({ length: n }, (_, i) =>
    `<span class="${i < S.tre.ora ? 'ok' : i === S.tre.ora && S.o ? (S.viva ? 'now' : 'no') : ''}">${i < S.tre.ora ? '✓' : i + 1}</span>`).join('')}</div>`;
}

// Riquadro breve in LIVE
function renderSfidaLive() {
  const box = document.getElementById('sfidaLive'), S = avvisoStorico() ? null : statoSfida();
  if (!S) { if (!box.innerHTML) box.style.display = 'none'; return; }
  box.style.display = '';
  box.innerHTML = `<div class="card-title"><span>SFIDA ${S.tappa} GIORNI DA ★★★</span><span class="tag-sub">LIVELLO ${S.liv}</span></div>
    ${palliniSerie(S)}
    <div class="item-sub sf-t">${S.o ? `Oggi <strong>${Math.round(S.o.tir)}%</strong> nel range, ${f1(S.o.tbr)}% sotto 70. ` : ''}${fraseOggi(S)}</div>`;
}

function renderSfida() {
  const box = document.getElementById('sfidaBox'), attesa = avvisoStorico(), S = attesa ? null : statoSfida();
  if (!S) { box.innerHTML = `<div class="card">${attesa || '<div class="item-sub">Nessuna lettura del sensore.</div>'}</div>`; return; }
  const { G, o, M, tre, due, chiusi } = S;

  // 1. Serie e giornata
  const giro = o ? Math.min(100, o.tir) : 0, colore = !o ? 'var(--dim)' : S.viva ? 'var(--green)' : M[0].viva ? 'var(--amber)' : 'var(--dim)', C = 2 * Math.PI * 50;
  const riga = m => {
    const max = Math.floor(BLOCCHI_GIORNO * (100 - STELLE[m.stelle - 1]) / 100) * 5, persa = !m.viva;
    return `<div class="sf-m ${persa ? 'persa' : ''}"><span class="sf-ms">${'★'.repeat(m.stelle)}</span>
      <div class="ready-track"><div style="width:${persa ? 0 : Math.max(3, m.min / max * 100)}%;background:${m.stelle === 3 ? 'var(--green)' : m.stelle === 2 ? 'var(--accent)' : 'var(--purple)'}"></div></div>
      <span class="sf-mv">${persa ? (m.perIpo ? 'troppo sotto 70' : 'esaurito') : durataTesto(m.min)}</span></div>`;
  };
  const oggi = `<div class="card">
    <div class="card-title"><span>OGGI</span><span class="tag-sub">${o ? 'FINO A ORA' : '--'}</span></div>
    <div class="ready-top">
      <div class="ready-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="rgba(148,163,184,.15)" stroke-width="10"/>
        <circle cx="60" cy="60" r="50" fill="none" stroke="${colore}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${(C * giro / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>
        <text x="60" y="64" text-anchor="middle" fill="#f8fafc" font-size="28" font-weight="800">${o ? Math.round(o.tir) + '%' : '--'}</text>
        <text x="60" y="82" text-anchor="middle" fill="#94a3b8" font-size="11">nel range</text></svg></div>
      <div><div class="ready-lvl">${stelleHtml(o ? (M.filter(m => m.viva).pop()?.stelle || 0) : 0, 'gr')}</div>
        <div class="item-sub">${fraseOggi(S)}</div>
        <div class="item-sub">Sotto 70: <strong class="${o && M[2].perIpo ? 'c-red' : ''}">${o ? durataTesto(o.sotto * 5) : '--'}</strong> (limite 55 min)</div></div>
    </div>
    ${o ? `<div class="sf-h">Margine fuori range che resta oggi</div>${M.slice().reverse().map(riga).join('')}` : ''}
  </div>`;

  // 2. Serie
  const conOggi = tre.ora + (S.viva ? 1 : 0);
  const serieCard = `<div class="card">
    <div class="card-title"><span>SERIE DA ★★★</span><span class="tag-sub">RECORD ${tre.max}</span></div>
    <div class="sf-serie"><div class="sf-n">${tre.ora}</div><div><div class="ready-lvl">${tre.ora === 1 ? 'giorno' : 'giorni'} di fila</div>
      <div class="item-sub">${S.viva ? `Se oggi tieni arrivi a <strong>${conOggi}</strong>. ` : ''}Prossima tappa: <strong>${S.tappa} giorni</strong>.</div></div></div>
    ${palliniSerie(S)}
    <div class="item-sub sf-t">Serie più facile, almeno ★★: <strong>${due.ora}</strong> di fila, record ${due.max}.</div>
  </div>`;

  // 3. Livello
  const quota = S.aLiv ? (S.tot - S.daLiv) / (S.aLiv - S.daLiv) * 100 : 100;
  const livello = `<div class="card">
    <div class="card-title"><span>LIVELLO ${S.liv}</span><span class="tag-sub">${S.tot} ★ IN TUTTO</span></div>
    <div class="prog-track sf-p"><div class="prog-fill" style="width:${quota.toFixed(0)}%;background:var(--amber)"></div></div>
    <div class="item-sub sf-t">${S.aLiv ? `Mancano <strong>${plurale(S.aLiv - S.tot, 'stella', 'stelle')}</strong> al livello ${S.liv + 1}.` : 'Livello massimo.'} Le stelle prese non si perdono più.</div>
  </div>`;

  // 4. Calendario: ultime 5 settimane, da lunedì
  const ult = G[G.length - 1], ini = new Date(ult.t); ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7) - 28);
  const mappa = new Map(G.map(g => [g.k, g])), celle = [];
  for (let i = 0; i < 35; i++) {
    const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i), g = mappa.get(d.toLocaleDateString('sv-SE'));
    const cl = !g ? 'vuoto' : g.oggi ? 'oggi' : !g.valido ? 'poco' : 's' + g.stelle;
    celle.push(`<div class="sf-c ${cl}"><b>${d.getDate()}</b><span>${g && !g.oggi && g.valido ? '★'.repeat(g.stelle) || '·' : ''}</span></div>`);
  }
  const u7 = chiusi.slice(-7), p7 = chiusi.slice(-14, -7), som = a => a.reduce((s, g) => s + g.stelle, 0);
  const calendario = `<div class="card">
    <div class="card-title"><span>CALENDARIO</span><span class="tag-sub">ULTIMI 7: ${som(u7)}/${u7.length * 3} ★</span></div>
    <div class="sf-cal">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<div class="sf-g">${x}</div>`).join('')}${celle.join('')}</div>
    ${p7.length === 7 ? `<div class="item-sub sf-t">Nei 7 giorni validi precedenti erano ${som(p7)}.</div>` : ''}
  </div>`;

  // 5. Medaglie: record e livelli da bronzo a oro. Una medaglia presa resta
  const L = medaglie(S), punti = L.reduce((s, r) => s + r.m, 0);
  const vicina = L.filter(r => r.m < 3 && r.v > 0).sort((a, b) => b.verso - a.verso)[0];
  const med = `<div class="card">
    <div class="card-title"><span>RECORD E MEDAGLIE</span><span class="tag-sub">${punti} PUNTI SU ${L.length * 3}</span></div>
    ${vicina ? `<div class="spunto">La più vicina: <strong>${vicina.nome}</strong>. ${['Bronzo', 'Argento', 'Oro'][vicina.m]} a ${vicina.fmt(vicina.soglie[vicina.m])}, il tuo record è ${vicina.fmt(vicina.v)}.</div>` : ''}
    <div class="grid-2">${L.map(r => `<div class="sf-md ${r.vivo ? 'viva' : ''}">
      <div class="sf-mt"><span class="sf-mi m${r.m}">${r.m ? '★' : ''}</span>${r.nome}</div>
      <div class="sf-mx">${r.v ? r.fmt(r.v) : '--'}</div>
      <div class="prog-track"><div class="prog-fill" style="width:${r.verso.toFixed(0)}%;background:${r.m === 3 ? '#fbbf24' : 'var(--accent)'}"></div></div>
      <div class="item-sub">${r.m < 3 ? `${['Bronzo', 'Argento', 'Oro'][r.m]} a ${r.fmt(r.soglie[r.m])}` : 'Oro preso'}${!r.v && r.vuoto ? `<br>${r.vuoto}` : r.ora === undefined ? '' : r.vivo ? '<br><span class="c-amber">in corso adesso</span>' : `<br>adesso ${r.fmt(r.ora)}`}${r.quando ? `<br>${r.quando}` : ''}</div>
    </div>`).join('')}</div>
  </div>`;

  const regole = `<div class="card"><details class="how" style="margin:0;border:0;padding:0"><summary>Come si vince</summary>
    <p>★ almeno 70% della giornata tra 70 e 180, ★★ almeno 80%, ★★★ almeno 90%. Con il ${IPO_MAX}% o più sotto 70 (circa un'ora) il giorno vale al massimo ★.</p>
    <p>Lo zucchero per un'ipo non toglie mai punti. Un bolo in più per salvare la giornata invece non conviene: se dopo scendi, perdi più di quello che hai guadagnato.</p>
    <p>Conta il giorno da mezzanotte a mezzanotte, solo con le letture di xDrip. Se il sensore ha letto meno del 70% del tempo, il giorno non conta e non spezza la serie. Lo storico parte dal ${ddmm(G[0].k)}/${G[0].k.slice(0, 4)}.</p></details></div>`;
  box.innerHTML = oggi + serieCard + livello + calendario + med + regole;
}
