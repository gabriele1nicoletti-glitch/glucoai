// Scheda SFIDA: giorni vinti di fila, calendario e record. Tutto si calcola dallo storico del sensore già sul telefono.
/* ---------- TAB SFIDA ----------
   Una regola sola: un giorno è vinto con almeno il 90% del tempo tra 70 e 180 e meno del 4% sotto 70.
   Il limite sotto 70 serve perché tenere bassa la media a forza di ipo non deve convenire.
   Un giorno con poco sensore (sotto il 70% delle letture) non conta e non interrompe la serie. */
const TIR_MIN = 90, IPO_MAX = 4, SENSORE_MIN = 0.7, TAPPE = [7, 14, 30], BLOCCHI_GIORNO = 288;
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
const durataTesto = min => min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}` : `${min} min`;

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
    out.push({ t: da, k: g.toLocaleDateString('sv-SE'), oggi, n: lette.length, sotto, sopra, tir, tbr, valido, vinto: valido && !oggi && tir >= TIR_MIN && tbr < IPO_MAX, restano: oggi ? Math.ceil((a - Date.now()) / PASSO) : 0 });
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

// Quanto si può ancora stare fuori oggi. I limiti si calcolano sulle letture che la giornata avrà alla fine
function margineOggi(o) {
  const tot = o.n + o.restano, fuori = o.sotto + o.sopra, maxFuori = Math.floor(tot * (100 - TIR_MIN) / 100 + 1e-9), maxSotto = Math.ceil(tot * IPO_MAX / 100) - 1;
  const troppeIpo = o.sotto > maxSotto, viva = !troppeIpo && fuori <= maxFuori;
  // vinta in anticipo: neanche restando fuori fino a mezzanotte si superano i due limiti
  return { min: (maxFuori - fuori) * 5, fuori: fuori * 5, maxFuori: maxFuori * 5, maxSotto: maxSotto * 5, troppeIpo, viva, vinta: viva && fuori + o.restano <= maxFuori && o.sotto + o.restano <= maxSotto };
}

// I giorni usciti dallo storico (90 giorni) restano salvati sul telefono, così i record non scendono. [vinto 3 o 0, tir, tbr, blocchi sotto 70]
const STELLE_KEY = 'glucoai_stelle_v1';
function conArchivio(G) {
  const a = leggiMemoria(STELLE_KEY) || {}, primo = G.length ? G[0].k : '9999';
  const vecchi = Object.keys(a).filter(k => k < primo).sort().map(k => ({ k, t: Date.parse(k + 'T00:00'), vinto: a[k][0] === 3, tir: a[k][1], tbr: a[k][2], sotto: a[k][3], valido: true, archivio: true }));
  // il primo giorno dello storico può essere tagliato a metà: se è già in archivio vale quello
  if (G.length && a[primo] && !G[0].oggi && G[0].n < BLOCCHI_GIORNO * 0.9) Object.assign(G[0], { vinto: a[primo][0] === 3, tir: a[primo][1], tbr: a[primo][2], sotto: a[primo][3], valido: true });
  G.forEach(g => { if (!g.oggi && g.valido) a[g.k] = [g.vinto ? 3 : 0, Math.round(g.tir * 10) / 10, Math.round(g.tbr * 10) / 10, g.sotto]; else delete a[g.k]; });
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

// Quattro record, senza punti né livelli. I massimi restano salvati sul telefono
const RECORD_KEY = 'glucoai_record_v1';
function recordSfida(S) {
  const ipo = episodiIpo(), inIpo = new Set(), salvati = leggiMemoria(RECORD_KEY) || {};
  ipo.forEach(e => { for (let t = e.t; t <= e.fine; t += PASSO) inIpo.add(Math.round(t / PASSO) - storico.da); });
  const senza = serieOre(i => !inIpo.has(i), 36), buoni = S.chiusi.filter(g => g.tbr < IPO_MAX), top = buoni.length ? buoni.reduce((a, b) => b.tir >= a.tir ? b : a) : null;
  const massimo = (id, v) => { const m = Math.max(v, salvati[id] || 0); salvati[id] = Math.round(m * 100) / 100; return m; };
  const ore = h => h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} g${Math.floor(h % 24) ? ` ${Math.floor(h % 24)} h` : ''}`;
  const serieMax = massimo('tre', S.serie.max), senzaMax = massimo('ipo', senza.max), giorno = massimo('giorno', top ? top.tir : 0);
  scriviMemoria(RECORD_KEY, salvati);
  return [
    ['Giorni vinti di fila', serieMax, `adesso ${S.serie.ora}`],
    ['Giorni vinti in tutto', S.chiusi.filter(g => g.vinto).length, `su ${S.chiusi.length} con il sensore`],
    ['Giorno migliore', giorno ? Math.floor(giorno) + '%' : '--', top && top.tir >= giorno - 0.05 ? `il ${ddmm(top.k)}` : 'nel range'],
    ['Più tempo senza ipo', ore(senzaMax), senza.ora >= senzaMax - 0.05 ? 'in corso adesso' : `adesso ${ore(senza.ora)}`]
  ];
}

function statoSfida() {
  const S0 = giorniSfida();
  if (!S0.length) return null;
  const G = conArchivio(S0), o = G[G.length - 1].oggi ? G[G.length - 1] : null, chiusi = G.filter(g => !g.oggi && g.valido);
  const sr = serie(G, g => g.vinto), tappa = TAPPE.find(t => sr.ora < t) || Math.floor(sr.ora / 30) * 30 + 30;
  return { G, o, m: o ? margineOggi(o) : null, serie: sr, tappa, chiusi };
}

// Com'è messa la giornata, in una frase
function fraseOggi(S) {
  const { o, m } = S, nuovo = S.serie.ora + 1 > S.serie.max;
  if (!o || o.n < 12) return 'La giornata è appena iniziata.';
  if (m.vinta) return `<strong class="c-green">Giorno vinto.</strong> Anche se esci dal range adesso, resti sopra il 90%.${nuovo ? (S.serie.max ? ' È il tuo nuovo record.' : ' È il primo.') : ''}`;
  if (m.viva) return `Per vincere il giorno puoi stare fuori range ancora <strong>${durataTesto(m.min)}</strong>.${nuovo ? (S.serie.max ? ' Sarebbe il tuo nuovo record.' : ' Sarebbe il primo.') : ''}`;
  return `${m.troppeIpo ? `Oggi il giorno non vale: sotto 70 per ${durataTesto(o.sotto * 5)}, il massimo è ${durataTesto(m.maxSotto)}.` : `Oggi il 90% non si raggiunge più: fuori range per ${durataTesto(m.fuori)}, il massimo è ${durataTesto(m.maxFuori)}.`} Domani si riparte dal giorno 1.`;
}

// Un quadretto per giorno: fatti, oggi, quelli che mancano
function palliniSerie(S) {
  const n = S.tappa <= 14 ? S.tappa : 0, fatti = S.serie.ora;
  if (!n) return `<div class="prog-track sf-p"><div class="prog-fill" style="width:${Math.min(100, fatti / S.tappa * 100)}%;background:var(--green)"></div></div>`;
  return `<div class="sf-dots" style="--n:${n}">${Array.from({ length: n }, (_, i) => {
    const cl = i < fatti ? 'ok' : i === fatti && S.o ? (S.m.vinta ? 'ok' : S.m.viva ? 'now' : 'no') : '';
    return `<span class="${cl}">${cl === 'ok' ? '✓' : i + 1}</span>`;
  }).join('')}</div>`;
}

// Riquadro breve in LIVE
function renderSfidaLive() {
  const box = document.getElementById('sfidaLive'), S = avvisoStorico() ? null : statoSfida();
  if (!S) { if (!box.innerHTML) box.style.display = 'none'; return; }
  box.style.display = '';
  box.innerHTML = `<div class="card-title"><span>SFIDA: ${S.tappa} GIORNI SOPRA IL ${TIR_MIN}%</span><span class="tag-sub">${S.o ? `OGGI ${Math.round(S.o.tir)}%` : '--'}</span></div>
    ${palliniSerie(S)}
    <div class="item-sub sf-t">${fraseOggi(S)}</div>`;
}

function renderSfida() {
  const box = document.getElementById('sfidaBox'), attesa = avvisoStorico(), S = attesa ? null : statoSfida();
  if (!S) { box.innerHTML = `<div class="card">${attesa || '<div class="item-sub">Nessuna lettura del sensore.</div>'}</div>`; return; }
  const { G, o, m } = S;

  // 1. La sfida e com'è messa oggi
  const riga = (ok, nome, valore, limite, quota) => `<div class="sf-r"><span class="sf-ok ${ok ? '' : 'no'}">${ok ? '✓' : '✕'}</span><div>
      <div class="sf-rt"><span>${nome}</span><strong>${valore}</strong></div>
      <div class="ready-track"><div style="width:${Math.min(100, quota).toFixed(0)}%;background:${ok ? 'var(--green)' : 'var(--red)'}"></div></div>
      <div class="item-sub">${limite}</div></div></div>`;
  const sfida = `<div class="card">
    <div class="card-title"><span>${S.tappa} GIORNI DI FILA SOPRA IL ${TIR_MIN}%</span><span class="tag-sub">${plurale(S.serie.ora, 'FATTO', 'FATTI')}</span></div>
    ${palliniSerie(S)}
    ${o ? `<div class="sf-h">Oggi, giorno ${S.serie.ora + 1}</div>
      ${riga(m.fuori <= m.maxFuori, 'Fuori range', durataTesto(m.fuori), `massimo ${durataTesto(m.maxFuori)}, cioè il ${100 - TIR_MIN}% della giornata`, m.fuori / m.maxFuori * 100)}
      ${riga(!m.troppeIpo, 'Di cui sotto 70', durataTesto(o.sotto * 5), `massimo ${durataTesto(m.maxSotto)}`, o.sotto * 5 / m.maxSotto * 100)}` : ''}
    <div class="spunto" style="margin:12px 0 0">${fraseOggi(S)}</div>
  </div>`;

  const regole = `<div class="card">
    <div class="card-title"><span>LE REGOLE</span></div>
    <ol class="sf-regole">
      <li>Un giorno va da mezzanotte a mezzanotte. È <strong>vinto</strong> se stai tra 70 e 180 almeno il ${TIR_MIN}% del tempo e sotto 70 meno di un'ora.</li>
      <li>La sfida si vince con <strong>${S.tappa} giorni vinti di fila</strong>. Se ne perdi uno riparti dal giorno 1, il record resta.</li>
      <li>Un giorno con troppi buchi del sensore non conta e non interrompe la serie.</li>
    </ol>
    <div class="item-sub sf-t">Se sei basso mangia subito: pochi minuti fuori range non fanno perdere il giorno. Un bolo in più per salvarlo invece può portarti sotto 70.</div>
  </div>`;

  // 2. Calendario: ultime 5 settimane, da lunedì, con la percentuale nel range di ogni giorno
  const ult = G[G.length - 1], ini = new Date(ult.t); ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7) - 28);
  const mappa = new Map(G.map(g => [g.k, g])), celle = [];
  for (let i = 0; i < 35; i++) {
    const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i), g = mappa.get(d.toLocaleDateString('sv-SE'));
    const cl = !g ? 'vuoto' : g.oggi ? 'oggi' : !g.valido ? 'poco' : g.vinto ? 'vinto' : g.tbr >= IPO_MAX ? 'basso' : g.tir >= 70 ? 'buono' : '';
    celle.push(`<div class="sf-c ${cl}"><span>${d.getDate()}</span><b>${g && g.valido ? Math.floor(g.tir) : ''}</b></div>`);
  }
  const calendario = `<div class="card">
    <div class="card-title"><span>CALENDARIO</span><span class="tag-sub">% NEL RANGE</span></div>
    <div class="sf-cal">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<div class="sf-g">${x}</div>`).join('')}${celle.join('')}</div>
    <div class="legend"><span><i style="background:rgba(34,197,94,.75)"></i>vinto</span><span><i style="background:rgba(56,189,248,.55)"></i>almeno 70%</span><span><i style="background:rgba(239,68,68,.6)"></i>troppo sotto 70</span></div>
  </div>`;

  const record = `<div class="card">
    <div class="card-title"><span>I TUOI RECORD</span></div>
    <div class="grid-2">${recordSfida(S).map(([nome, v, sub]) => riquadro(nome, v, sub)).join('')}</div>
  </div>`;
  box.innerHTML = sfida + regole + calendario + record;
}
