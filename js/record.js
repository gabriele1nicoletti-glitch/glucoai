// RECORD PERSONALI (scheda Glicemia): record su tutto lo storico xDrip, con medaglie. Per gioco, ma con numeri veri.
/* Nessun premio per la glicemia bassa: contano il tempo tra 70 e 180 e le ore senza ipo.
   L'oro di giornata e settimana vale solo con meno del 4% sotto 70. */
const MEDAGLIE = ['🔒', '🥉', '🥈', '🥇'];
const COPERTURA_MIN = 0.7, BUCO_RANGE = 6, BUCO_IPO = 36; // buchi del sensore oltre 30 minuti (range) o 3 ore (ipo) interrompono la serie
const giornoMese = t => new Date(t).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
const durataH = h => h < 48 ? `${f1(h)} h` : h % 24 < 1 ? `${Math.floor(h / 24)} giorni` : `${Math.floor(h / 24)} g ${Math.floor(h % 24)} h`;

// Serie di blocchi da 5 minuti in cui ok(i) è vero. Restituisce la più lunga e quella ancora aperta
function serieOre(ok, bucoMax) {
  let ini = -1, ult = -1, best = { h: 0 };
  const chiudi = () => { const h = ini < 0 ? 0 : (ult - ini + 1) / 12; if (h > best.h) best = { h, da: (storico.da + ini) * PASSO, a: (storico.da + ult) * PASSO }; };
  storico.v.forEach((v, i) => {
    if (!v) { if (ini >= 0 && i - ult > bucoMax) { chiudi(); ini = -1; } return; }
    if (ok(i, v)) { if (ini < 0) ini = i; ult = i; } else { chiudi(); ini = -1; }
  });
  chiudi();
  return { best, ora: ini < 0 ? 0 : (ult - ini + 1) / 12 };
}

function calcolaRecord() {
  const ora = Date.now(), ipo = episodiIpo(), H = ORA_MS;
  const inIpo = new Set();
  ipo.forEach(e => { for (let i = e.t / PASSO; i <= e.fine / PASSO; i++) inIpo.add(i - storico.da); });
  const range = serieOre((i, v) => v >= 70 && v <= 180, BUCO_RANGE), senza = serieOre(i => !inIpo.has(i), BUCO_IPO);

  // giorni di calendario interi, oggi escluso
  const primo = storico.v.findIndex(v => v > 0), giorni = [];
  const g = new Date((storico.da + primo) * PASSO); g.setHours(0, 0, 0, 0);
  const oggi = new Date(ora); oggi.setHours(0, 0, 0, 0);
  while (g < oggi) {
    const da = g.getTime(); g.setDate(g.getDate() + 1);
    const m = metriche(da, g.getTime());
    giorni.push(m && m.copertura >= COPERTURA_MIN ? { da, a: g.getTime(), ...m } : { da, a: g.getTime(), tir: null });
  }
  const meglio = l => l.reduce((b, x) => x && x.tir !== null && (!b || x.tir >= b.tir) ? x : b, null);
  const settimane = giorni.slice(6).map((d, i) => { const da = giorni[i].da, m = metriche(da, d.a); return m && m.copertura >= COPERTURA_MIN ? { da, a: d.a, ...m } : null; });
  const mOggi = metriche(oggi.getTime(), ora), m7 = metriche(ora - 7 * GIORNO_MS, ora);
  const giorno = meglio(giorni), sett = meglio(settimane.concat(m7 && m7.copertura >= COPERTURA_MIN ? { da: ora - 7 * GIORNO_MS, a: ora, ...m7 } : null));

  // giorni di fila con entrambi gli obiettivi: almeno 70% nel range e meno del 4% sotto 70
  let fila = 0, filaBest = { n: 0 };
  giorni.forEach(d => { fila = d.tir !== null && d.tir >= 70 && d.tbr < 4 ? fila + 1 : 0; if (fila > filaBest.n) filaBest = { n: fila, a: d.da }; });

  // sedute di pesi di fila senza ipo dall'inizio fino a 6 ore dopo la fine
  let pesi = 0, pesiBest = { n: 0 }, pesiTot = 0;
  (state.hud?.recentSport || []).filter(s => s.prof === 'Forza').map(s => { const t0 = Date.parse(String(s.dt).replace(' ', 'T')); return { t0, fine: t0 + Number(s.dur) * 60000 + 6 * H }; })
    .filter(s => s.fine <= ora && (metriche(s.t0, s.fine)?.copertura || 0) >= COPERTURA_MIN).sort((a, b) => a.t0 - b.t0)
    .forEach(s => { pesiTot++; pesi = ipo.some(e => e.t >= s.t0 && e.t < s.fine) ? 0 : pesi + 1; if (pesi > pesiBest.n) pesiBest = { n: pesi, a: s.t0 }; });

  const pc = v => f1(v) + '%', gg = n => n === 1 ? '1 giorno' : `${n} giorni`, sd = n => n === 1 ? '1 seduta' : `${n} sedute`;
  // valore record, valore adesso, soglie di bronzo argento oro, come si scrive, quando
  return {
    dal: (storico.da + primo) * PASSO,
    lista: [
      { nome: 'Di fila nel range', v: range.best.h, ora: range.ora, soglie: [12, 24, 48], fmt: durataH, quando: range.best.da && giornoMese(range.best.da) },
      { nome: 'Senza ipo', v: senza.best.h, ora: senza.ora, soglie: [24, 48, 96], fmt: durataH, quando: senza.best.da && giornoMese(senza.best.da) },
      { nome: 'Miglior giornata', v: giorno ? giorno.tir : 0, ora: mOggi ? mOggi.tir : 0, oraLbl: 'oggi', presto: ora - oggi < 18 * H, soglie: [80, 90, 97], fmt: pc, quando: giorno && giornoMese(giorno.da), tbr: giorno && giorno.tbr },
      { nome: 'Miglior settimana', v: sett ? sett.tir : 0, ora: m7 ? m7.tir : 0, oraLbl: 'ultimi 7 giorni', soglie: [70, 80, 90], fmt: pc, quando: sett && `${giornoMese(sett.da)}–${giornoMese(sett.a - 1)}`, tbr: sett && sett.tbr },
      { nome: 'Giorni perfetti di fila', nota: '70% nel range e meno del 4% sotto 70', v: filaBest.n, ora: fila, oraLbl: 'fino a ieri', soglie: [1, 3, 7], fmt: gg, quando: filaBest.a && giornoMese(filaBest.a) },
      { nome: 'Pesi senza ipo dopo', nota: pesiTot ? `nessuna ipo fino a 6 ore dopo, su ${sd(pesiTot)}` : 'nessuna ipo fino a 6 ore dopo', v: pesiBest.n, ora: pesi, soglie: [1, 3, 5], fmt: sd, quando: pesiBest.a && giornoMese(pesiBest.a) }
    ].map(r => {
      let m = r.soglie.filter(s => r.v >= s).length;
      if (m === 3 && r.tbr >= 4) m = 2;
      return { ...r, m, inCorso: r.v > 0 && !r.presto && r.ora >= r.v - 0.05 }; // la giornata conta solo dalle 18: al mattino è quasi sempre alta
    })
  };
}

function renderRecord() {
  const box = document.getElementById('recordBox'), badge = document.getElementById('recordBadge'), attesa = avvisoStorico();
  if (attesa || !storico.v.some(v => v > 0)) { box.innerHTML = attesa || '<div class="item-sub">Servono dati del sensore.</div>'; return; }
  const R = calcolaRecord(), L = R.lista, punti = L.reduce((s, r) => s + r.m, 0);
  badge.textContent = `${punti} PUNTI SU ${L.length * 3}`;
  const vivo = L.find(r => r.inCorso), vicino = L.filter(r => !r.inCorso && r.v > 0 && r.ora > 0).sort((a, b) => b.ora / b.v - a.ora / a.v)[0], chiuso = L.find(r => !r.m);
  const spunto = vivo ? `🔥 Record in corso adesso: <strong>${vivo.nome.toLowerCase()}</strong>, ${vivo.fmt(Math.max(vivo.v, vivo.ora))}.`
    : vicino ? `Il più vicino da battere: <strong>${vicino.nome.toLowerCase()}</strong>. Sei a ${vicino.fmt(vicino.ora)}, il record è ${vicino.fmt(vicino.v)}.` : 'Tutto da scrivere: il primo record è il più facile.';
  box.innerHTML = `<div class="spunto">${spunto}${chiuso ? `<br>🔒 Ancora da sbloccare: <strong>${chiuso.nome.toLowerCase()}</strong>.` : ''}</div>` + L.map(r => {
    const dopo = r.m < 3 ? ` · ${MEDAGLIE[r.m + 1]} a ${r.fmt(r.soglie[r.m])}${r.m === 2 && r.tbr !== undefined ? ' con meno del 4% sotto 70' : ''}` : '';
    return `<div class="rec-r">
      <div class="rec-m">${MEDAGLIE[r.m]}</div>
      <div class="rec-c">
        <div class="item-top"><div class="item-title">${r.nome}</div><strong class="rec-v">${r.v ? r.fmt(r.v) : '--'}</strong></div>
        <div class="cross-bar"><div style="width:${r.v ? limita(r.ora / r.v * 100, 0, 100).toFixed(0) : 0}%${r.inCorso ? ';background:var(--amber)' : ''}"></div></div>
        <div class="item-sub">${r.inCorso ? (r.oraLbl === 'oggi' ? `🔥 oggi ${r.fmt(r.ora)}, lo stai battendo` : '🔥 in corso') : `${r.oraLbl || 'adesso'} ${r.fmt(r.ora)}`}${r.quando ? ` · record del ${r.quando}` : ''}${dopo}${r.nota ? `<br>${r.nota}` : ''}</div>
      </div>
    </div>`;
  }).join('') + `<div class="item-sub mt">Su tutto lo storico del sensore, dal ${giornoMese(R.dal)}: il periodo scelto in alto non conta.</div>`;
}
