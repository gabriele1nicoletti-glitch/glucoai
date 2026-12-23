// Pezzi grafici e colori usati in più schede (riquadri, barre, colore della glicemia).
function bgClass(v) {
  if (v === null || v === undefined) return '';
  if (v < 70) return 'c-red';
  if (v <= 180) return 'c-green';
  return 'c-amber';
}

function tierBadgeClass(tier) {
  if (tier === 'Dato_Affidabile') return 'b-ok';
  if (tier === 'Con_Confondenti') return 'b-warn';
  return 'b-info';
}

function pctRange(series) {
  const vals = (series || []).map(p => Number(p.v)).filter(v => !isNaN(v));
  if (vals.length < 4) return null;
  return { p25: Math.round(quantile(vals, 0.25)), p75: Math.round(quantile(vals, 0.75)) };
}

// Pezzi usati in più schede
const riquadro = (lbl, val, sub, cls = 'sm') => `<div class="kpi"><div class="lbl">${lbl}</div><div class="val ${cls}">${val}</div><div class="sub">${sub}</div></div>`;
const barraRange = (b, i, a) => `<div class="bar-b" style="width:${b}%"></div><div class="bar-i" style="width:${i}%"></div><div class="bar-a" style="width:${a}%"></div>`;
// Dentro una seduta di pesi il cardio si riconosce dal battito: "Forza" sono i pesi, riscaldamento compreso, "Forza_Cardio" sono pesi con almeno 20 minuti di cardio
const conPesi = prof => /^Forza/.test(prof || '');
const nomeProfilo = prof => ({ Forza: 'Pesi', 'Forza Cardio': 'Pesi con cardio' })[pulito(prof)] || pulito(prof);
const variazione = v => v === null || v === undefined ? '--' : (v >= 0 ? `+${v}` : `${v}`);

