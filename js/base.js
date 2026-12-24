// Indirizzi, costanti e utilità di base. Caricato per primo.
const DEFAULT_WEBAPP_URL = 'https://script.google.com/macros/s/AKfycbxmbF5gsfh2SMA7RR8OEIwF68zLtNTeEX9hCkMcVv-qIVhe-mv0zeBq5DD5fyuJpYkPwQ/exec';
const NIGHTSCOUT_URL = 'https://34.30.169.26.sslip.io';
const STORAGE_KEY = 'glucoai_webapp_url_v3';

if (/[?&]setup\b/.test(location.search)) document.documentElement.classList.add('setup');
const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Gli orari del foglio sono sempre quelli di Roma, anche se il telefono è su un altro fuso
function romaMs(dt) {
  const u = Date.parse(String(dt).slice(0, 16).replace(' ', 'T') + ':00Z');
  return u ? 2 * u - Date.parse(new Date(u).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).replace(' ', 'T') + 'Z') : NaN;
}
const pulito = v => String(v ?? '--').replace(/_/g, ' ').replace(/Z(\d) Z(\d)/, 'Z$1–Z$2');

const ARROWS = {
  DoubleUp: '⇈', SingleUp: '↑', FortyFiveUp: '↗', Flat: '→',
  FortyFiveDown: '↘', SingleDown: '↓', DoubleDown: '⇊', NONE: ''
};

let state = { win: '14', lessonFilter: 'ALL', hud: null, live: null };

function sanitizeUrl(u) {
  if (!u) return DEFAULT_WEBAPP_URL;
  const cleaned = String(u).trim().replace(/^https?:/i, m => m.toLowerCase());
  return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(cleaned) ? cleaned : DEFAULT_WEBAPP_URL;
}

function getWebAppUrl() {
  const saved = localStorage.getItem(STORAGE_KEY);
  const clean = sanitizeUrl(saved);
  if (saved && saved !== clean) localStorage.setItem(STORAGE_KEY, clean);
  return clean;
}

function showError(msg) {
  const el = document.getElementById('errBanner');
  if (!msg) { el.style.display = 'none'; return; }
  el.textContent = msg;
  el.style.display = 'block';
}

