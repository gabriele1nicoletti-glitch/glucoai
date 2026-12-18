// Scheda REGOLE (errori ricorrenti e lezioni).
/* ---------- TAB 5: REGOLE ---------- */
function renderRegole() {
  const all = state.hud?.lessons || [];
  const filtered = all.filter(l => {
    if (state.lessonFilter === 'Validata') return l.Stato === 'Validata';
    if (state.lessonFilter === 'OTHER') return l.Stato !== 'Validata';
    return true;
  });
  document.getElementById('lessonsCount').textContent = `${filtered.length}/${all.length}`;
  document.getElementById('lessonsList').innerHTML = filtered.length ? filtered.map(l => `
    <details class="lesson">
      <summary>
        <div class="item-top">
          <div class="item-title">${l.ID} · ${esc(pulito(l.Area))}</div>
          <span class="badge ${l.Stato === 'Validata' ? 'b-ok' : 'b-warn'}">${l.Stato} (${l.Conferme_n})</span>
        </div>
        <div class="lesson-action">→ ${esc(l.Azione_Operativa)}</div>
      </summary>
      <div class="lesson-pattern">${esc(l.Pattern_Osservato)}</div>
    </details>
  `).join('') : '<div class="item-sub">Nessuna regola in questa categoria.</div>';
}

// Si disegna solo la scheda aperta; le altre quando vengono aperte
