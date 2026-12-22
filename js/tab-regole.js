// Scheda REGOLE (errori ricorrenti e lezioni).
/* ---------- TAB 5: REGOLE ---------- */
// Il metodo chiede almeno 5 conferme: sotto, una regola non si mostra come validata
const CONFERME_MIN = 5;
const validata = l => l.Stato === 'Validata' && Number(l.Conferme_n) >= CONFERME_MIN;
const statoRegola = l => l.Stato === 'Validata' && !validata(l) ? `In uso, prove preliminari (${Number(l.Conferme_n) || 0} su ${CONFERME_MIN})` : `${l.Stato} (${l.Conferme_n})`;

function renderRegole() {
  const all = state.hud?.lessons || [];
  const filtered = all.filter(l => {
    if (state.lessonFilter === 'Validata') return validata(l);
    if (state.lessonFilter === 'OTHER') return !validata(l);
    return true;
  });
  document.getElementById('lessonsCount').textContent = `${filtered.length}/${all.length}`;
  document.getElementById('lessonsList').innerHTML = filtered.length ? filtered.map(l => `
    <details class="lesson">
      <summary>
        <div class="item-top">
          <div class="item-title">${l.ID} · ${esc(pulito(l.Area))}</div>
          <span class="badge ${validata(l) ? 'b-ok' : 'b-warn'}">${statoRegola(l)}</span>
        </div>
        <div class="lesson-action">→ ${esc(l.Azione_Operativa)}</div>
      </summary>
      <div class="lesson-pattern">${esc(l.Pattern_Osservato)}</div>
    </details>
  `).join('') : '<div class="item-sub">Nessuna regola in questa categoria.</div>';
}

// Si disegna solo la scheda aperta; le altre quando vengono aperte
