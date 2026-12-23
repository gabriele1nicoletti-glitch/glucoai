// Dati: glicemia live da Nightscout, ultimi dati salvati sul dispositivo, dati da Google (Apps Script).
async function fetchLiveCGM() {
  try {
    const r = await fetch(`${NIGHTSCOUT_URL}/api/v1/entries/sgv.json?count=12`, { cache: 'no-store' });
    if (!r.ok) return;
    const arr = await r.json();
    const xdrip = arr.filter(e => {
      const d = String(e.device || '').toLowerCase();
      return e.sgv && !d.includes('glooko') && !d.includes('connect');
    });
    if (!xdrip.length) return;
    xdrip.sort((a, b) => b.date - a.date);
    const cur = xdrip[0];
    // variazione su circa 5 minuti: se l'ultima lettura utile è più lontana non si mostra
    const prev = xdrip.find(e => cur.date - e.date >= 4 * 60000 && cur.date - e.date <= 11 * 60000);
    state.live = {
      sgv: cur.sgv,
      arrow: ARROWS[cur.direction] || '',
      delta: prev ? Math.round(cur.sgv - prev.sgv) : null,
      t: cur.date
    };
  } catch (_) {
    // rete assente: renderLiveHero aggiorna comunque l'età del dato
  } finally { renderLiveHero(); }
  fetchBoli();
}

// Boli delle ultime 3 ore. FX Watcher vale solo finché Glooko non copre lo stesso periodo: nessun bolo contato due volte
const DURATA_INS_MIN = 180;
async function fetchBoli() {
  try {
    const da = new Date(Date.now() - 8 * 3600000).toISOString();
    const r = await fetch(`${NIGHTSCOUT_URL}/api/v1/treatments.json?count=300&find[created_at][$gte]=${da}`, { cache: 'no-store' });
    if (!r.ok) return;
    const ev = (await r.json()).map(e => ({ t: Date.parse(e.created_at), u: Number(e.insulin) || 0, da: String(e.enteredBy || '') })).filter(e => e.t);
    const glooko = ev.filter(e => /connect/i.test(e.da)), fine = Math.max(0, ...glooko.map(e => e.t));
    state.boli = ev.filter(e => e.u > 0 && (!/fx-?watcher/i.test(e.da) || (e.t > fine && !glooko.some(g => g.u === e.u && Math.abs(g.t - e.t) <= 300000))));
    state.boliLetti = Date.now();
  } catch (_) { /* rete assente: dopo 10 minuti renderLiveHero nasconde il valore */ }
  renderLiveHero();
}

// Ultimi dati ricevuti, tenuti solo su questo dispositivo: l'app si apre subito mentre arrivano i nuovi
const HUD_KEY = 'glucoai_ultimi_dati_v1';
function leggiMemoria(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }
function scriviMemoria(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* memoria piena o bloccata: si va avanti senza */ } }

function scriviSync() {
  const u = String(state.hud?.updatedAt || ''), oggi = new Date().toLocaleDateString('sv-SE');
  document.getElementById('syncBadge').textContent = u ? 'Sync ' + (u.slice(0, 10) === oggi ? '' : ddmm(u) + ' ') + u.slice(11, 16) : 'Sync --:--';
}
function erroreHUD(msg) {
  const u = String(state.hud?.updatedAt || '');
  showError(msg + (u ? ` Intanto vedi i dati del ${ddmm(u)} alle ${u.slice(11, 16)}.` : ''));
}

let hudInCorso = false, hudChiesto = 0;
function fetchHUD() {
  if (hudInCorso) return;
  hudInCorso = true;
  hudChiesto = Date.now();
  showError('');
  const baseUrl = getWebAppUrl();
  const cbName = 'glucoHudCb_' + Date.now() + '_' + Math.floor(Math.random() * 1e5);
  const sep = baseUrl.indexOf('?') === -1 ? '?' : '&';
  const script = document.createElement('script');
  let done = false;

  const cleanup = () => {
    hudInCorso = false;
    if (script.parentNode) script.parentNode.removeChild(script);
    window[cbName] = () => {}; // una risposta in ritardo non deve dare errore
  };

  const timer = setTimeout(() => {
    if (done) return;
    done = true;
    cleanup();
    erroreHUD('Google non ha risposto in 30 secondi: riprova con ↻.');
  }, 30000);

  window[cbName] = payload => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    cleanup();
    if (!payload || !payload.analytics) { erroreHUD('Google ha risposto senza dati: riprova tra poco.'); return; }
    state.hud = payload;
    scriviMemoria(HUD_KEY, payload);
    scriviSync();
    renderAll();
  };

  script.onerror = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    cleanup();
    erroreHUD('Dati da Google non raggiungibili: controlla la connessione o la pubblicazione di Apps Script.');
  };

  script.src = `${baseUrl}${sep}callback=${encodeURIComponent(cbName)}&_t=${Date.now()}`;
  document.body.appendChild(script);
}

const DATO_VECCHIO_MIN = 15;

