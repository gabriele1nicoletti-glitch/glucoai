// Avvio: quale scheda disegnare, pulsanti, primo caricamento e aggiornamento ogni minuto. Caricato per ultimo.
const SCHEDE = {
  live: [renderLiveHero, renderSet, renderSfidaLive, renderChart24h, renderEvents24h],
  glicemia: [renderGlicemia, renderGiornoTipo, renderTappeto, renderDopo, renderSettimane],
  salute: [renderSalute],
  sport: [renderSport],
  sfida: [renderSfida],
  regole: [renderRegole]
};
const daDisegnare = new Set();
let schedaAperta = 'live';
function disegna() {
  if (!state.hud || !daDisegnare.delete(schedaAperta)) return;
  SCHEDE[schedaAperta].forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
  if (schedaAperta !== 'salute' && schedaAperta !== 'regole') virgole('tab-' + schedaAperta);
}
function aggiorna(...nomi) { nomi.forEach(n => daDisegnare.add(n)); disegna(); }
function renderAll() { aggiorna(...Object.keys(SCHEDE)); }

// Numeri con la virgola, solo nei testi (gli stili non si toccano)
function virgole(id) {
  const w = document.createTreeWalker(document.getElementById(id), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const t = w.currentNode, n = t.nodeValue.replace(/(\d)\.(\d)/g, '$1,$2'); if (n !== t.nodeValue) t.nodeValue = n; }
}

let larghezzaPrec = document.documentElement.clientWidth;
window.addEventListener('resize', () => {
  const l = document.documentElement.clientWidth;
  if (!state.hud || l === larghezzaPrec) return;
  larghezzaPrec = l;
  aggiorna('live', 'glicemia', 'salute');
});

// Event listeners
document.querySelectorAll('.pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.pill').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.win = btn.dataset.win;
    if (FINESTRE_LOCALI.includes(state.win)) caricaStorico();
    aggiorna('glicemia');
  });
});

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    schedaAperta = btn.dataset.tab;
    document.body.dataset.scheda = schedaAperta;
    if (['glicemia', 'sport', 'sfida'].includes(schedaAperta)) caricaStorico();
    document.getElementById('tab-' + schedaAperta).classList.add('active');
    disegna();
    window.scrollTo(0, 0);
  });
});

document.getElementById('sfidaLive').addEventListener('click', () => document.querySelector('[data-tab=sfida]').click());

document.querySelectorAll('#lessonFilters .f-chip').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#lessonFilters .f-chip').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.lessonFilter = btn.dataset.filter;
    renderRegole();
  });
});

document.getElementById('btnSettings').addEventListener('click', () => {
  const box = document.getElementById('settingsBox');
  box.classList.toggle('open');
  document.getElementById('urlInput').value = getWebAppUrl();
});

document.getElementById('btnSaveUrl').addEventListener('click', () => {
  const clean = sanitizeUrl(document.getElementById('urlInput').value);
  localStorage.setItem(STORAGE_KEY, clean);
  document.getElementById('urlInput').value = clean;
  document.getElementById('settingsBox').classList.remove('open');
  fetchHUD();
});

document.getElementById('btnResetUrl').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  document.getElementById('urlInput').value = DEFAULT_WEBAPP_URL;
  document.getElementById('settingsBox').classList.remove('open');
  fetchHUD();
});

document.getElementById('btnRefresh').addEventListener('click', () => {
  fetchLiveCGM();
  fetchHUD();
  storico.letto = 0;
  if (schedaAperta !== 'regole') caricaStorico();
});

// Init
state.hud = leggiMemoria(HUD_KEY);
if (state.hud) { scriviSync(); renderAll(); }
fetchLiveCGM();
fetchHUD();
caricaStorico();
caricaSet();

// Con l'app in secondo piano non si scarica nulla; al ritorno si aggiorna subito
const HUD_OGNI_MS = 15 * 60000;
function giro() {
  if (document.hidden) return;
  fetchLiveCGM();
  if (Date.now() - hudChiesto > HUD_OGNI_MS) fetchHUD();
  if (schedaAperta === 'live' || schedaAperta === 'sfida') caricaStorico(); // al massimo ogni 10 minuti
  if (schedaAperta === 'live') caricaSet();
}
setInterval(giro, 60000);
document.addEventListener('visibilitychange', giro);
