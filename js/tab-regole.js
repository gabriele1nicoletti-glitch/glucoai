// Scheda REGOLE (errori ricorrenti e lezioni).
/* ---------- TAB 5: REGOLE ---------- */
// Quanto è affidabile ogni regola, dalla colonna Forza di Lezioni_Apprese. Forte: almeno 5 casi misurati, quasi tutti d'accordo.
// Media: i dati vanno in quella direzione ma sono pochi o confusi. Debole: un caso, nessuna misura, oppure dati contrari
const FORZE = { Forte: ['b-ok', 0], Media: ['b-warn', 1], Debole: ['b-bad', 2] };
const forza = l => FORZE[l.Forza] ? l.Forza : '', posto = l => FORZE[l.Forza] ? FORZE[l.Forza][1] : 3;   // senza Forza si mostra lo stato
const FASI = { 'In pausa': 'in pausa', 'In test': 'in prova' };

function renderRegole() {
  const all = (state.hud?.lessons || []).slice().sort((a, b) => posto(a) - posto(b));
  const filtered = FORZE[state.lessonFilter] ? all.filter(l => forza(l) === state.lessonFilter) : all;
  const quante = f => all.filter(l => forza(l) === f).length;
  document.getElementById('lessonsCount').textContent = `${filtered.length}/${all.length}`;
  document.getElementById('lessonsIntro').innerHTML = all.some(l => l.Forza)
    ? `Forti <b>${quante('Forte')}</b>, medie <b>${quante('Media')}</b>, deboli <b>${quante('Debole')}</b>. Contano i casi misurati nei tuoi dati, e tutte si possono cambiare.` : '';
  document.getElementById('lessonsList').innerHTML = filtered.length ? filtered.map(l => `
    <details class="lesson">
      <summary>
        <div class="item-top">
          <div class="item-title">${l.ID} · ${esc(pulito(l.Area))}</div>
          <span class="badge ${forza(l) ? FORZE[l.Forza][0] : 'b-warn'}">${forza(l) || esc(l.Stato)}${forza(l) && FASI[l.Stato] ? `, ${FASI[l.Stato]}` : ''}</span>
        </div>
        <div class="lesson-action">→ ${esc(l.Azione_Operativa)}</div>
        ${l.Perche ? `<div class="item-sub mt">${esc(l.Perche)}</div>` : ''}
      </summary>
      <div class="lesson-pattern">${esc(l.Pattern_Osservato)}</div>
    </details>
  `).join('') : '<div class="item-sub">Nessuna regola in questa categoria.</div>';
}

// Si disegna solo la scheda aperta; le altre quando vengono aperte
