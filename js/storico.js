// Storico CGM da xDrip (30 giorni, a blocchi di 5 minuti) e calcolo di TIR, TBR, TAR, CV ed episodi di ipo.
/* ---------- STORICO CGM (solo xDrip) ----------
   Letture ridotte a una media ogni 5 minuti e tenute sul dispositivo: dopo la prima volta si scaricano solo le nuove.
   Si esclude Glooko: in Nightscout le sue letture prima del 10/12/2026 compaiono in più copie con orari spostati. */
const CGM_KEY = 'glucoai_cgm_5min_v1', PASSO = 300000, GIORNI_STORICO = 30;
const storico = { da: 0, v: [], stato: 'vuoto', fase: '', letto: 0 }; // v[i] = media nei 5 minuti da (da + i) * PASSO, 0 = manca

async function caricaStorico() {
  if (storico.stato === 'carico' || Date.now() - storico.letto < 10 * 60000) return;
  storico.stato = 'carico';
  const fine = Math.floor(Date.now() / PASSO), inizio = fine - GIORNI_STORICO * 288;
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
function ridisegnaStorico() { aggiorna('glicemia', 'sport'); }
function avvisoStorico() {
  if (storico.stato === 'errore') return '<div class="item-sub">Nightscout non risponde: storico della glicemia non disponibile. Riprova con ↻.</div>';
  if (storico.letto || storico.stato === 'parziale') return '';
  return `<div class="item-sub">Leggo lo storico della glicemia${storico.fase ? ' (' + storico.fase + ')' : ''}. Solo la prima volta serve qualche secondo.</div>`;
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
      ep.n = Math.max(ep.n, sotto); ep.min = Math.min(ep.min, v);
    } else { sotto = 0; if (ep && ++sopra >= 3) chiudi(); }
  });
  chiudi();
  return out;
}

