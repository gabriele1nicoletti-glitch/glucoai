// Storico CGM da xDrip (fino a 90 giorni, a blocchi di 5 minuti) e calcolo di TIR, TBR, TAR, CV ed episodi di ipo.
/* ---------- STORICO CGM (solo xDrip) ----------
   Letture ridotte a una media ogni 5 minuti e tenute sul dispositivo: dopo la prima volta si scaricano solo le nuove.
   Si esclude Glooko: in Nightscout le sue letture prima del 10/12/2026 compaiono in più copie con orari spostati. */
const CGM_KEY = 'glucoai_cgm_5min_v2', PASSO = 300000, GIORNI_STORICO = 90;
const PRIMO_DATO = Date.UTC(2026, 10, 22); // prima non c'è nulla in Nightscout: inutile chiederlo
const storico = { da: 0, v: [], stato: 'vuoto', fase: '', letto: 0 }; // v[i] = media nei 5 minuti da (da + i) * PASSO, 0 = manca

async function caricaStorico() {
  if (storico.stato === 'carico' || Date.now() - storico.letto < 10 * 60000) return;
  storico.stato = 'carico';
  try { localStorage.removeItem('glucoai_cgm_5min_v1'); } catch (_) { /* la vecchia copia da 30 giorni non serve più */ }
  const fine = Math.floor(Date.now() / PASSO), inizio = Math.max(fine - GIORNI_STORICO * 288, PRIMO_DATO / PASSO);
  if (!storico.v.length) {
    const m = leggiMemoria(CGM_KEY);
    if (m && Array.isArray(m.v)) { storico.da = m.da; storico.v = m.v; }
  }
  const tieni = Math.max(0, inizio - storico.da);
  storico.v = storico.v.slice(tieni);
  if (!storico.v.length) storico.da = inizio; else storico.da += tieni;
  // si riparte un'ora prima dell'ultimo dato, dal più vecchio al più nuovo: se la rete cade non restano buchi
  let b = Math.max(inizio, storico.da + storico.v.length - 12);
  const blocchi = Math.ceil((fine + 1 - b) / 2016);
  try {
    for (let k = 1; b <= fine; k++) {
      const z = Math.min(b + 2016, fine + 1);
      storico.fase = blocchi > 1 ? `${k} di ${blocchi}` : '';
      ridisegnaStorico();
      const filtro = `find[date][$gte]=${b * PASSO}&find[date][$lt]=${z * PASSO}&find[device][$regex]=^(?!.*(glooko|connect))&count=12000`;
      const r = await fetch(`${NIGHTSCOUT_URL}/api/v1/entries/sgv.csv?${encodeURI(filtro).replace(/\^/g, '%5E')}`, { cache: 'no-store' });
      if (!r.ok) throw new Error('Nightscout ' + r.status);
      const somma = {};
      for (const m of (await r.text()).matchAll(/",(\d{12,}),(\d+)/g)) {
        const i = Math.floor(m[1] / PASSO) - storico.da, s = somma[i] || (somma[i] = [0, 0]);
        if (m[2] >= 39) { s[0] += Number(m[2]); s[1]++; }
      }
      for (let i = b - storico.da; i < z - storico.da; i++) { const s = somma[i]; storico.v[i] = s && s[1] ? Math.round(s[0] / s[1]) : 0; }
      b = z;
    }
    storico.letto = Date.now();
    storico.stato = 'ok';
  } catch (_) {
    storico.stato = storico.v.length ? 'parziale' : 'errore';
  }
  scriviMemoria(CGM_KEY, { da: storico.da, v: storico.v });
  ridisegnaStorico();
}
function ridisegnaStorico() { aggiorna('live', 'glicemia', 'sport', 'sfida'); }
function avvisoStorico() {
  if (storico.stato === 'errore') return '<div class="item-sub">Nightscout non risponde: storico della glicemia non disponibile. Riprova con ↻.</div>';
  if (storico.letto || storico.stato === 'parziale') return '';
  return `<div class="item-sub">Leggo lo storico della glicemia${storico.fase ? ' (' + storico.fase + ')' : ''}. La prima volta può servire fino a un minuto.</div>`;
}

// Metriche su [da, a), pesate sul tempo perché ogni valore copre 5 minuti. fascia: [ora inizio, ora fine)
function metriche(da, a, fascia) {
  const i0 = Math.ceil(da / PASSO) - storico.da, i1 = Math.ceil(a / PASSO) - storico.da, x = [];
  let attesi = 0;
  for (let i = i0; i < i1; i++) {
    if (fascia) { const h = new Date((storico.da + i) * PASSO).getHours(); if (h < fascia[0] || h >= fascia[1]) continue; }
    attesi++;
    if (storico.v[i]) x.push(storico.v[i]);
  }
  if (!x.length) return null;
  const m = media(x), q = f => x.filter(f).length / x.length * 100;
  return {
    copertura: x.length / attesi, media: m, cv: Math.sqrt(media(x.map(v => (v - m) ** 2))) / m * 100,
    tir: q(v => v >= 70 && v <= 180), tbr: q(v => v < 70), tbr54: q(v => v < 54), tar: q(v => v > 180)
  };
}

// Episodio di ipo (consenso internazionale): sotto 70 per almeno 15 minuti, finisce dopo 15 minuti da 70 in su
function episodiIpo() {
  const out = [];
  let sotto = 0, sopra = 0, vuoti = 0, ep = null;
  const chiudi = () => { if (ep && ep.n >= 3) out.push(ep); ep = null; sotto = 0; };
  storico.v.forEach((v, i) => {
    if (!v) { if (++vuoti > 6) chiudi(); return; }
    vuoti = 0;
    if (v < 70) {
      sopra = 0; sotto++;
      if (!ep) ep = { t: (storico.da + i) * PASSO, n: 0, min: v };
      ep.fine = (storico.da + i) * PASSO;
      ep.n = Math.max(ep.n, sotto); ep.min = Math.min(ep.min, v);
    } else { sotto = 0; if (ep && ++sopra >= 3) chiudi(); }
  });
  chiudi();
  return out;
}

/* Finestra scelta in alto. 7, 14 e 30 giorni arrivano da Google; 1, 3 e 90 si calcolano qui, sulle sole letture xDrip,
   con le stesse regole: ogni 5 minuti pesa uguale e i giorni con meno di metà delle letture restano fuori. */
const FINESTRE_LOCALI = ['1', '3', '90'];
function finestra(win) {
  return FINESTRE_LOCALI.includes(win) ? analisiLocale(Number(win)) : state.hud?.analytics?.[win];
}
function analisiLocale(giorni) {
  if (!storico.v.length || avvisoStorico()) return null;
  const ora = Date.now(), inizio = ora - giorni * GIORNO_MS, r1 = x => Math.round(x * 10) / 10;
  const primo = storico.v.findIndex(v => v > 0);
  if (primo < 0) return null;
  const da = Math.max(inizio, (storico.da + primo) * PASSO), perGiorno = new Map();
  for (let i = Math.ceil(da / PASSO); i * PASSO < ora; i++) {
    const d = new Date(i * PASSO), k = giorni === 1 ? 'ultime 24 ore' : d.toLocaleDateString('sv-SE'); // 1G è un blocco unico a cavallo di due date
    if (!perGiorno.has(k)) perGiorno.set(k, { attesi: 0, x: [] });
    const g = perGiorno.get(k), v = storico.v[i - storico.da];
    g.attesi++;
    if (v) g.x.push([d.getHours(), v]);
  }
  const validi = [], esclusi = [];
  let attesiValidi = 0; // le finestre sono mobili: il primo giorno e oggi sono parziali, quindi si conta il tempo e non le date
  perGiorno.forEach((g, k) => { const ok = g.x.length / g.attesi >= 0.5; (ok ? validi : esclusi).push([k, g.x]); if (ok) attesiValidi += g.attesi; });
  const x = validi.flatMap(([, l]) => l.map(e => e[1]));
  if (!x.length) return null;
  const quota = (l, f) => l.filter(f).length / l.length * 100, m = media(x);
  const tir = r1(quota(x, v => v >= 70 && v <= 180)), tbr = r1(quota(x, v => v < 70)), tbr54 = quota(x, v => v < 54);
  const cv = r1(Math.sqrt(media(x.map(v => (v - m) ** 2))) / m * 100);
  const alto = quota(x, v => v > 180 && v <= 250), moltoAlto = quota(x, v => v > 250);
  const ipo = episodiIpo().filter(e => e.t >= da);
  const rimbalzi = ipo.filter(e => {
    const i0 = Math.floor(e.fine / PASSO) + 1 - storico.da;
    return storico.v.slice(i0, i0 + 36).some(v => v > 180);
  }).length;
  const barre = l => ({ b: Math.round(quota(l, v => v < 70)), i: Math.round(quota(l, v => v >= 70 && v <= 180)), a: Math.round(quota(l, v => v > 180)) });
  return {
    locale: true, dal: da, tir, tbr, tbr54, cv, media: Math.round(m), actualDays: Math.max(1, Math.round(attesiValidi / 288)), giorniEsclusi: esclusi.map(e => e[0]),
    titr: r1(quota(x, v => v >= 70 && v <= 140)),
    gri: Math.min(100, Math.round(3 * (tbr54 + 0.8 * quota(x, v => v >= 54 && v < 70)) + 1.6 * (moltoAlto + 0.5 * alto))),
    gmi: r1(3.31 + 0.02392 * m), ipoTotali: ipo.length, overtreatment: rimbalzi, reboundPct: ipo.length ? Math.round(rimbalzi / ipo.length * 100) : 0,
    score: Math.max(0, Math.min(100, Math.round(tir - Math.max(0, tbr - 4) * 3.5 - Math.max(0, cv - 36) * 1.2 - Math.min(10, rimbalzi * 1.5)))),
    basalRef: state.hud?.analytics?.['30']?.basalRef ?? '--', topErrors: state.hud?.analytics?.['30']?.topErrors || [],
    dailyBars: validi.map(([k, l]) => ({ d: ddmm(k), ...barre(l.map(e => e[1])) })),
    slots: [['Notte 00–06', 0], ['Mattina 06–12', 6], ['Pom 12–18', 12], ['Sera 18–24', 18]].map(([l, h]) => {
      const f = validi.flatMap(([, q]) => q.filter(e => e[0] >= h && e[0] < h + 6).map(e => e[1]));
      return f.length ? { l, tir: Math.round(quota(f, v => v >= 70 && v <= 180)), tbr: r1(quota(f, v => v < 70)), tar: Math.round(quota(f, v => v > 180)), mean: Math.round(media(f)) } : { l, tir: 0, tbr: 0, tar: 0, mean: '--' };
    })
  };
}
