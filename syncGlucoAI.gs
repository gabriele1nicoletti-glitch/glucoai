// ============================================================================
// GlucoAI — Motore Completo v2.9 (Nightscout + Intervals.icu + Note_Coda + Daily_Physio + HUD)
// ============================================================================

// Chiavi: Impostazioni progetto > Proprietà script (mai nel codice)
const SECRETS_ = PropertiesService.getScriptProperties().getProperties();
const CONFIG = {
  NIGHTSCOUT_URL: SECRETS_.NIGHTSCOUT_URL || '',
  INTERVALS_ATHLETE_ID: 'i663992',
  INTERVALS_API_KEY: SECRETS_.INTERVALS_API_KEY || '',
  TZ: 'Europe/Rome',
  DAYS_BACK: 31,
  DIA_MIN: 180,
  PEAK_MIN: 55,
  FALLBACK_BASAL_UH: 0.82,
  NOTE_MATCH_MIN: 90,
  // Periodi all'estero (primo e ultimo giorno): gli orari dello sport non combaciano con pasti e glicemia,
  // quindi quelle sessioni restano nel foglio ma non entrano nelle statistiche
  GLOOKO_RICARICATO_MS: 1797342000000,
  VIAGGI: [['2026-11-14', '2026-12-08']],
  TELEGRAM_BOT_TOKEN: SECRETS_.TELEGRAM_BOT_TOKEN || '',
  TELEGRAM_CHAT_ID: SECRETS_.TELEGRAM_CHAT_ID || ''
};
// ============================================================================
// ENTRY POINT TRIGGER (ogni 15 minuti)
// ============================================================================
function syncGlucoAI(e) { if (!giroDovuto_(e)) return;
  // Prima si importano le righe di Claude_Inbox: partendo allo stesso minuto, il loro giro troverebbe il blocco occupato
  try { importClaudeInbox(); } catch (err) { Logger.log('Claude_Inbox: ' + err); }
  // Un solo giro alla volta, così due esecuzioni non scrivono insieme sugli stessi fogli
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { Logger.log('Sync saltato: un altro giro è ancora in corso'); return; }
  try {
    eseguiSync_(SpreadsheetApp.getActiveSpreadsheet(), false); giroFatto_();
  } catch (err) {
    // Nightscout incompleto: ci si ferma prima di scrivere, i dati già nel foglio restano
    if (!/^NIGHTSCOUT/.test(String(err && err.message))) throw err;
    Logger.log(err.message);
  } finally {
    lock.releaseLock();
  }
}

// Secondi di ogni fase, scritti in HUD_CACHE!D1: Google ferma lo script dopo 6 minuti e così si vede dove va il tempo
function segnaTempo_(ss, tempi, fase, t0) {
  tempi.push(fase + ' ' + Math.round((Date.now() - t0) / 1000));
  try { ss.getSheetByName('HUD_CACHE').getRange('D1').setValue('v2.9 ' + fmtDate_(new Date(t0), 'dd/MM HH:mm') + ' | ' + tempi.join(' | ')); SpreadsheetApp.flush(); } catch (_) {}
}

function eseguiSync_(ss, prova) {
  const now = new Date();
  const nowMs = now.getTime();
  const tempi = [], segna = fase => segnaTempo_(ss, tempi, fase, nowMs);
  const sinceMs = nowMs - CONFIG.DAYS_BACK * 86400000;

  ensureCoreSheets_(ss);
  try { scriviInfoProgetto_(ss); } catch (err) { Logger.log('Info_Progetto: ' + err); }

  // 1. Fetch dati esterni
  const sgvs = fetchNightscoutSGVs_(sinceMs, nowMs);
  segna('glicemie');
  const treatments = fetchNightscoutTreatments_(sinceMs, nowMs);
  segna('boli');
  const basalRef = calcBasalRef_(treatments, nowMs);
  const setChanges = unisciCambiSet_(extractCannulaChanges_(treatments), ss);
  const intervals = fetchIntervalsData_(sinceMs, nowMs, ss);

  segna('intervals');

  // 2. Elaborazione Sport (prima dei Pasti, così Pasti conosce gli orari Sport)
  const sportResult = syncSportSheet_(ss, intervals.activities, sgvs, treatments, basalRef);
  try { scriviSportEventiCarbo_(ss, sinceMs); } catch (err) { Logger.log('Sport_Eventi_Carbo: ' + err); }

  segna('sport');
  // 3. Elaborazione Pasti (con finestra Ipo_Tardiva troncata da Sport/Pasto successivo + Time_to_Peak_min)
  const pastiResult = syncPastiSheet_(ss, treatments, sgvs, sportResult.startsMs, sinceMs, sportResult.rows);

  // 4. Aggancio automatico Note_Coda -> Pasti / Sport + ordinamento decrescente
  applicaNoteCoda_(ss);
  try { chiudiNoteGenerali_(ss, nowMs); } catch (err) { Logger.log('Note generali: ' + err); }
  ordinaFoglioDecrescente_(ss.getSheetByName('Sport'), 'ID_Attivita');

  segna('pasti e note');

  // Rileggi Pasti e Sport puliti/aggiornati (con Descrizione e Note_Chat)
  const pastiRows = readSheetObjects_(ss.getSheetByName('Pasti')).filter(p => !inViaggio_(parseDateMs_(p.Data_Ora)));
  const sportRows = readSheetObjects_(ss.getSheetByName('Sport'));

  // 5. Analytics 7G / 14G / 30G + Errori ricorrenti
  const analytics = {
    '7': buildWindowAnalytics_(sgvs, pastiRows, sportRows, basalRef, nowMs, 7),
    '14': buildWindowAnalytics_(sgvs, pastiRows, sportRows, basalRef, nowMs, 14),
    '30': buildWindowAnalytics_(sgvs, pastiRows, sportRows, basalRef, nowMs, 30)
  };
  const topErrors = buildTopErrors_(pastiRows, sportRows, analytics['30'], nowMs);
  analytics['30'].topErrors = topErrors;
  analytics['14'].topErrors = topErrors;
  analytics['7'].topErrors = topErrors;

  // 6. Aggiorna Daily_Physio e AI_MEMORY (con Segnali_Rilevati). Spenti per il test: Check_14gg, L29
  syncDailyPhysio_(ss, intervals.summary, sportRows, sgvs, treatments, setChanges, now);
  const physioRows = readSheetObjects_(ss.getSheetByName('Daily_Physio'));
  syncAIMemory_(ss, analytics['14'], basalRef, pastiRows, sportRows, physioRows, topErrors, now);

  // 7. Controllo sospetta alterazione cannula -> Alert ntfy (con anti-falso-allarme e cooldown 6h)
  if (!prova) checkCannulaAlertTelegram_(ss, sgvs, treatments, pastiRows, basalRef, nowMs);

  // 8. Aggiorna HUD_CACHE (nascosto)
  const cgm24h = buildCGM24h_(sgvs, nowMs);
  writeHudCache_(ss, intervals.summary, analytics, cgm24h, buildApp_(pastiRows, sportRows, now, treatments));

  segna('app');
  // 9. Dashboard (un errore qui non deve bloccare il resto)
  try { scriviDashboard_(ss, sgvs, treatments, analytics['14'], setChanges, now, pastiResult.episodi, sportRows); } catch (err) { Logger.log('Dashboard: ' + err); }
  segna('dashboard');

  // 10. Riepilogo Telegram: domenica dalle 20, una volta sola
  if (!prova) {
    try { riepilogoSettimanale_(ss, sgvs, sportRows, now, false, pastiResult.episodi, treatments); } catch (err) { Logger.log('Riepilogo: ' + err); }
  }
}

// ============================================================================
// WEBAPP API (doGet) — Servita a index.html
// ============================================================================
const APP_URL = 'https://script.google.com/macros/s/AKfycbxmbF5gsfh2SMA7RR8OEIwF68zLtNTeEX9hCkMcVv-qIVhe-mv0zeBq5DD5fyuJpYkPwQ/exec';
const APP_SORGENTE = 'https://gabriele1nicoletti-glitch.github.io/glucoai/';

// Serve l'app completa: stessa grafica di GitHub, con l'indirizzo dei dati già giusto
function paginaApp_() {
  const cache = CacheService.getScriptCache();
  let html = cache.get('APP_HTML');
  if (!html) {
    const r = UrlFetchApp.fetch(APP_SORGENTE, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return HtmlService.createHtmlOutput('<p>App momentaneamente non disponibile. Riprova tra qualche minuto.</p>');
    html = r.getContentText('UTF-8')
      .replace(/const DEFAULT_WEBAPP_URL = '[^']*';/, "const DEFAULT_WEBAPP_URL = '" + APP_URL + "';")
      .replace(/function getWebAppUrl\(\) \{/, 'function getWebAppUrl() {\n  return DEFAULT_WEBAPP_URL;')
      .replace('<head>', '<head><base href="' + APP_SORGENTE + '">')
      .replace('</head>', '<style>#btnSettings,#settingsBox{display:none!important}</style></head>');
    if (html.length < 95000) cache.put('APP_HTML', html, 3600);
  }
  return HtmlService.createHtmlOutput(html)
    .setTitle('GlucoAI 360°')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doGet(e) {
  if (!(e && e.parameter && (e.parameter.callback || e.parameter.dati))) return paginaApp_();
  let payload = {};
  try {
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('HUD_CACHE');
    const cache = {};
    if (sh && sh.getLastRow() >= 1) {
      sh.getDataRange().getValues().forEach(r => {
        if (r[0] && r[1]) { try { cache[String(r[0]).trim()] = JSON.parse(r[1]); } catch (_) {} }
      });
    }
    // Nomi attesi da index.html
    payload = Object.assign({
      intervals: cache.HUD_INTERVALS || {},
      analytics: cache.HUD_ANALYTICS || {},
      cgm24h: cache.HUD_CGM24H || [],
      lessons: cache.HUD_LESSONS || []
    }, cache.HUD_APP || {});
  } catch (err) {
    payload = { error: 'Dati non disponibili' };
  }

  const json = JSON.stringify(payload);
  const cb = e && e.parameter && e.parameter.callback;
  if (cb && /^[a-zA-Z0-9_$.]+$/.test(cb)) {
    return ContentService.createTextOutput(cb + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// Pacchetto per l'app: eventi 24 ore, medie per pasto e sport, ultime sedute
function buildApp_(pastiRows, sportRows, now, treatments) {
  const num = v => toNum_(v, null);
  const nomi = { Run: 'Corsa', WeightTraining: 'Pesi', Walk: 'Camminata', Hike: 'Escursione', Ride: 'Bici' };
  const nome = s => s.Profilo_Fisiologico === 'Forza_Cardio' ? 'Pesi + cardio' : nomi[s.Disciplina] || s.Disciplina;
  const da = now.getTime() - 86400000;
  const eventi = pastiRows.map(p => ({
    t: parseDateMs_(p.Data_Ora), dt: p.Data_Ora, type: 'pasto', fascia: String(p.Fascia).replace(/_/g, ' '),
    desc: p.Descrizione === 'Pasto NS' ? 'senza nome' : p.Descrizione,
    cho: num(p.CHO_g) || 0, bolo: num(p.Bolo_U) || 0, esito: p.Esito, note: ''
  })).concat(sportRows.map(s => ({
    t: parseDateMs_(s.Data_Ora), dt: s.Data_Ora, type: 'sport', fascia: String(s.Profilo_Fisiologico).replace(/_/g, ' '),
    desc: nome(s), dur: num(s.Durata_min), delta: num(s.Delta_Durante), tier: s.Tier_Dato
  }))).filter(x => x.t >= da).sort((a, b) => b.t - a.t);
  return {
    updatedAt: fmtDate_(now, 'yyyy-MM-dd HH:mm'),
    events24h: eventi,
    mealStats: buildMealStatsPayload_(pastiRows),
    sportStats: buildSportStatsPayload_(sportRows),
    sportDays: sportRows.filter(s => parseDateMs_(s.Data_Ora) >= now.getTime() - 31 * 86400000).map(s => ({
      d: String(s.Data_Ora).slice(0, 10), m: num(s.Durata_min) || 0, f: s.Profilo_Fisiologico === 'Forza' || s.Profilo_Fisiologico === 'Forza_Cardio' ? 1 : 0
    })),
    ultimoEvento: fmtDate_(new Date((treatments || []).reduce((m, t) => t.insulin > 0 || t.carbs > 0 ? Math.max(m, t.ms) : m, 0)), 'yyyy-MM-dd HH:mm'),
    insulinaFino: treatments ? fmtDate_(new Date(ultimoDatoInsulina_(treatments) || 0), 'yyyy-MM-dd HH:mm') : '',
    dietMeals: pastiRows.filter(p => parseDateMs_(p.Data_Ora) >= now.getTime() - 32 * 86400000).map(p => ({
      d: String(p.Data_Ora).slice(0, 10), h: String(p.Data_Ora).slice(11, 16), f: p.Fascia, c: num(p.CHO_g) || 0, r: num(p.CHO_Reali_g)
    })),
    recentSport: sportRows.slice(0, 30).map(s => ({
      dt: s.Data_Ora, disc: s.Disciplina, prof: s.Profilo_Fisiologico, dur: num(s.Durata_min), tier: s.Tier_Dato,
      note: nome(s), iob: num(s.IOB_Pre) === null ? '-- ' : num(s.IOB_Pre), bgPre: num(s.BG_Pre), bgFine: num(s.BG_Fine),
      delta: num(s.Delta_Durante), min6h: num(s.Min_Post_Attribuibile) ?? num(s.BG_Min_6h), fin: num(s.Finestra_Post_min), pulita: String(s.Uscita_Pulita || ''), piccoPost2h: num(s.BG_Picco_Post_2h), minOver180Post2h: num(s.Min_Over180_Post_2h), choTot: num(s.CHO_tot) || 0, minDur: num(s.BG_Min_Durante), inv: num(s.Min_Inversione), ease: String(s.EaseOff || ''),
      choCorr: num(s.CHO_Correzione_g) || 0, choInteg: num(s.CHO_Integrazione_g) || 0,
      conf: String(s.Confondenti || '').replace(/_/g, ' '), fc: num(s.FC_Media), fcMax: num(s.FC_Max), cardio: num(s.Min_Cardio), cardioDet: String(s.Cardio_Dettaglio || '')
    }))
  };
}

// ============================================================================
// FETCH NIGHTSCOUT (SGV xDrip prioritario + fallback Glooko/Connect su buchi >10m)
// ============================================================================
function fetchNightscoutSGVs_(sinceMs, nowMs) {
  const xdrip = [], fallback = [], MAX = 20000, GIORNO = 86400000, BUCO = 10 * 60000;
  const url = (da, a, regex) => `${CONFIG.NIGHTSCOUT_URL}/api/v1/entries/sgv.json?find[date][$gte]=${da}&find[date][$lt]=${a}&find[device][$regex]=${encodeURIComponent(regex)}&count=${MAX}`;
  const leggi = (urls, dove, scarta) => fetchNightscoutTutti_(urls, MAX).forEach(data => data.forEach(e => {
    const sgv = Number(e.sgv), dt = Number(e.date);
    if (!sgv || sgv < 20 || sgv > 500 || !dt || (scarta && scarta(e, dt))) return;
    dove.push({ t: dt, v: sgv });
  }));

  // 1. xDrip: poche letture, orari giusti
  const urlX = [], arch = archivio_('cgm', sinceMs, nowMs);
  for (let da = arch.da; da < nowMs; da += 6 * GIORNO) urlX.push(url(da, Math.min(da + 6 * GIORNO, nowMs + 60000), '^(?!.*(glooko|connect))'));
  leggi(urlX, xdrip);
  xdrip.sort((a, b) => a.t - b.t);

  // 2. Glooko pesa il triplo: si chiede solo dove xDrip manca da oltre 10 minuti (buchi vicini in un'unica richiesta)
  const buchi = [];
  let prec = arch.da;
  xdrip.map(p => p.t).concat(nowMs).forEach(t => {
    if (t - prec > BUCO) {
      const u = buchi[buchi.length - 1];
      if (u && prec - u[1] < 2 * 3600000 && t - u[0] < 3 * GIORNO) u[1] = t; else buchi.push([prec, t]);
    }
    prec = t;
  });
  const urlG = [];
  buchi.forEach(b => { for (let da = b[0]; da < b[1]; da += 2 * GIORNO) urlG.push(url(Math.floor(da), Math.floor(Math.min(da + 2 * GIORNO, b[1])), 'glooko|connect')); });
  // Il 15/12/2026 Glooko ha ricaricato lo storico con gli orari giusti: le copie più vecchie, spostate di ore, si scartano
  leggi(urlG, fallback, (e, dt) => dt < CONFIG.GLOOKO_RICARICATO_MS && Number(e.srvModified) < CONFIG.GLOOKO_RICARICATO_MS);

  const all = xdrip.slice();
  fallback.forEach(p => {
    if (findNearestSGV_(xdrip, p.t, BUCO) === null) all.push(p);
  });
  all.sort((a, b) => a.t - b.t);
  const clean = [];
  for (let i = 0; i < all.length; i++) {
    if (!clean.length || (all[i].t - clean[clean.length - 1].t) >= 45000) {
      clean.push(all[i]);
    }
  }
  return arch.unisci(clean);
}

function fetchNightscoutTreatments_(sinceMs, nowMs) {
  const raw = [], urls = [], arch = archivio_('boli', sinceMs, nowMs);
  const stepMs = 7 * 86400000;
  for (let start = arch.da; start < nowMs; start += stepMs) {
    const end = Math.min(start + stepMs, nowMs + 60000);
    urls.push(`${CONFIG.NIGHTSCOUT_URL}/api/v1/treatments.json?find[created_at][$gte]=${encodeURIComponent(new Date(start).toISOString())}&find[created_at][$lt]=${encodeURIComponent(new Date(end).toISOString())}&count=5000`);
  }
  fetchNightscoutTutti_(urls, 5000).forEach(data => data.forEach(t => raw.push(t)));

  const parsed = arch.unisci(raw.map(t => {
    const ms = t.mills ? Number(t.mills) : Date.parse(t.created_at);
    return {
      id: String(t._id || ''),
      ms: ms,
      eventType: String(t.eventType || ''),
      enteredBy: String(t.enteredBy || ''),
      carbs: Number(t.carbs) || 0,
      insulin: Number(t.insulin) || 0,
      rate: t.rate !== undefined && t.rate !== null ? Number(t.rate) : (t.absolute !== undefined && t.absolute !== null ? Number(t.absolute) : null),
      duration: Number(t.duration) || 0,
      notes: String(t.notes || '')
    };
  }).filter(t => !isNaN(t.ms)));

  // Le vecchie fonti glooko-vm/termux duplicano (a +60 min) i dati di nightscout-connect:
  // si tengono solo nei giorni in cui connect non ha basale
  const giorno = ms => fmtDate_(new Date(ms), 'yyyy-MM-dd');
  const giorniConnect = new Set(parsed
    .filter(t => /connect/i.test(t.enteredBy) && t.eventType === 'Temp Basal')
    .map(t => giorno(t.ms)));
  const validi = parsed.filter(t => !/^glooko-(m|vm|termux)$/i.test(t.enteredBy) || !giorniConnect.has(giorno(t.ms)));
  parsed.length = 0;
  Array.prototype.push.apply(parsed, validi);

  // FX Watcher anticipa Glooko: i suoi eventi valgono solo finché non arriva lo stesso periodo da Glooko
  const isFx = t => /fx-?watcher/i.test(t.enteredBy);
  const glooko = parsed.filter(t => /connect/i.test(t.enteredBy) && (t.insulin > 0 || t.carbs > 0 || t.eventType === 'Temp Basal'));
  const fineGlooko = glooko.reduce((m, t) => Math.max(m, t.ms), 0);
  const senzaDoppi = parsed.filter(t => !isFx(t) || (t.ms > fineGlooko && !glooko.some(g =>
    Math.abs(g.ms - t.ms) <= 5 * 60000 && ((t.insulin > 0 && g.insulin === t.insulin) || (t.carbs > 0 && g.carbs === t.carbs)))));
  parsed.length = 0;
  Array.prototype.push.apply(parsed, senzaDoppi);

  parsed.sort((a, b) => {
    const pa = a.enteredBy.toLowerCase().includes('connect') ? 0 : 1;
    const pb = b.enteredBy.toLowerCase().includes('connect') ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.ms - b.ms;
  });

  const seenIds = new Set();
  const seenKeys = new Set();
  const dedup = [];
  parsed.forEach(t => {
    if (t.id && seenIds.has(t.id)) return;
    if (t.id) seenIds.add(t.id);
    const isLegacy = /^glooko-(m|vm)$/i.test(t.enteredBy);
    const bucket = Math.round(t.ms / 180000);
    const key = `${t.eventType}|${bucket}|${round1_(t.carbs)}|${round1_(t.insulin)}|${t.rate === null ? '' : round2_(t.rate)}`;
    if (seenKeys.has(key)) return;
    if (isLegacy && seenKeys.has(`${t.eventType}|${bucket - 1}|${round1_(t.carbs)}|${round1_(t.insulin)}|${t.rate === null ? '' : round2_(t.rate)}`)) return;
    seenKeys.add(key);
    dedup.push(t);
  });

  dedup.sort((a, b) => a.ms - b.ms);

  // Bolo interrotto e reinserito (stessi carbo entro 5 min, uno dei due con insulina minima o nulla):
  // i carbo si contano una volta sola, l'insulina di entrambi resta
  const conCarbo = dedup.filter(t => t.carbs > 0);
  for (let i = 1; i < conCarbo.length; i++) {
    const a = conCarbo[i - 1], b = conCarbo[i];
    if (b.ms - a.ms > 5 * 60000 || a.carbs !== b.carbs) continue;
    const mx = Math.max(a.insulin, b.insulin), mn = Math.min(a.insulin, b.insulin);
    if (mx <= 0 || mn >= Math.max(0.3, mx * 0.25)) continue;
    (a.insulin <= b.insulin ? a : b).carbs = 0;
  }
  return dedup;
}

// Estrae cambi set/reservoir puliti (deduplicando doppi scatti entro 15 min)
function extractCannulaChanges_(treatments) {
  const raw = treatments
    .filter(t => /insulin\s*change|site\s*change/i.test(t.eventType) && (/reservoir|site|cannula|set/i.test(t.notes) || /site\s*change/i.test(t.eventType)))
    .map(t => t.ms)
    .sort((a, b) => a - b);

  const cleanMs = [];
  raw.forEach(ms => {
    if (!cleanMs.length || (ms - cleanMs[cleanMs.length - 1]) > 15 * 60000) {
      cleanMs.push(ms);
    }
  });
  return cleanMs;
}

// ============================================================================
// FETCH INTERVALS.ICU (Attività + Wellness con CTL/ATL/TSB/HRV/RHR/Sonno_h)
// ============================================================================
function fetchIntervalsData_(sinceMs, nowMs, ss) {
  const oldest = fmtDate_(new Date(sinceMs), 'yyyy-MM-dd');
  const newest = fmtDate_(new Date(nowMs + 86400000), 'yyyy-MM-dd');
  const auth = 'Basic ' + Utilities.base64Encode('API_KEY:' + CONFIG.INTERVALS_API_KEY);
  const opts = { headers: { Authorization: auth }, muteHttpExceptions: true };

  const actUrl = `https://intervals.icu/api/v1/athlete/${CONFIG.INTERVALS_ATHLETE_ID}/activities?oldest=${oldest}&newest=${newest}`;
  const wellUrl = `https://intervals.icu/api/v1/athlete/${CONFIG.INTERVALS_ATHLETE_ID}/wellness?oldest=${oldest}&newest=${newest}`;

  const activities = fetchJsonSafe_(actUrl, opts);
  // Intervals restituisce anche la previsione di domani: si tengono solo i giorni fino a oggi
  const oggi = fmtDate_(new Date(nowMs), 'yyyy-MM-dd');
  const wellnessRaw = fetchJsonSafe_(wellUrl, opts);
  const wellness = Array.isArray(wellnessRaw) ? wellnessRaw.filter(w => String(w.id).slice(0, 10) <= oggi) : wellnessRaw;

  let summary = {};
  const sleepByDay = {};
  if (Array.isArray(wellness) && wellness.length) {
    wellness.sort((a, b) => String(a.id).localeCompare(String(b.id)));
    wellness.forEach(w => {
      const dKey = String(w.id || '').slice(0, 10);
      if (dKey && typeof w.sleepSecs === 'number' && w.sleepSecs > 0) {
        sleepByDay[dKey] = round1_(w.sleepSecs / 3600);
      }
    });

    const last = wellness[wellness.length - 1];
    const ctls = wellness.map(w => w.ctl).filter(v => typeof v === 'number');
    const hrvs = wellness.map(w => w.hrv).filter(v => typeof v === 'number' && v > 0);
    const rhrs = wellness.map(w => w.restingHR).filter(v => typeof v === 'number' && v > 0);
    const sleeps = Object.keys(sleepByDay).map(k => sleepByDay[k]);
    const ctl = typeof last.ctl === 'number' ? round1_(last.ctl) : null;
    const atl = typeof last.atl === 'number' ? round1_(last.atl) : null;
    const tsb = (ctl !== null && atl !== null) ? round1_(ctl - atl) : null;
    const acwr = (ctl && atl !== null) ? round2_(atl / ctl) : null;
    const lastKey = String(last.id || '').slice(0, 10);

    summary = {
      ctl: ctl,
      atl: atl,
      tsb: tsb,
      acwr: acwr,
      ctlAvg30: ctls.length ? round1_(avg_(ctls)) : null,
      hrv: hrvs.length ? round1_(hrvs[hrvs.length - 1]) : null,
      hrvAvg30: hrvs.length ? round1_(avg_(hrvs)) : null,
      rhr: rhrs.length ? Math.round(rhrs[rhrs.length - 1]) : null,
      rhrAvg30: rhrs.length ? round1_(avg_(rhrs)) : null,
      sleepH: sleepByDay[lastKey] ?? (sleeps.length ? sleeps[sleeps.length - 1] : null),
      sleepAvg30: sleeps.length ? round1_(avg_(sleeps)) : null,
      sleepByDay: sleepByDay,
      loadSeries: wellness.filter(w => typeof w.ctl === 'number' && typeof w.atl === 'number').map(w => ({ d: String(w.id).slice(5), c: round1_(w.ctl), a: round1_(w.atl) })),
      rhrSeries: wellness.filter(w => typeof w.restingHR === 'number' && w.restingHR > 0).map(w => ({ d: String(w.id).slice(5), v: Math.round(w.restingHR) })),
      hrvSeries: wellness.filter(w => typeof w.hrv === 'number' && w.hrv > 0).map(w => ({ d: String(w.id).slice(5), v: round1_(w.hrv) }))
    };
  } else {
    const shCache = ss.getSheetByName('HUD_CACHE');
    if (shCache && shCache.getLastRow() >= 1) {
      const row = shCache.getDataRange().getValues().find(r => r[0] === 'HUD_INTERVALS');
      if (row && row[1]) { try { summary = JSON.parse(row[1]); } catch (_) {} }
    }
  }

  return {
    activities: Array.isArray(activities) ? activities : [],
    summary: summary
  };
}

// ============================================================================
// MODELLO INSULINICO (Basale 30G + IOB esponenziale NovoRapid DIA 180 / Peak 55)
// ============================================================================
function calcBasalRef_(treatments, nowMs) {
  const since = nowMs - 30 * 86400000;
  let totalU = 0, totalH = 0;
  treatments.forEach(t => {
    if (t.eventType === 'Temp Basal' && t.ms >= since && t.rate !== null && t.duration > 0) {
      const h = t.duration / 60;
      totalU += t.rate * h;
      totalH += h;
    }
  });
  return totalH >= 24 ? round2_(totalU / totalH) : CONFIG.FALLBACK_BASAL_UH;
}

function iobFraction_(dtMin) {
  const td = CONFIG.DIA_MIN;
  const tp = CONFIG.PEAK_MIN;
  if (dtMin <= 0) return 1;
  if (dtMin >= td) return 0;
  const tau = tp * (1 - tp / td) / (1 - 2 * tp / td);
  const a = 2 * tau / td;
  const S = 1 / (1 - a + (1 + a) * Math.exp(-td / tau));
  const term = ((dtMin * dtMin) / (tau * td * (1 - a)) - dtMin / tau - 1) * Math.exp(-dtMin / tau) + 1;
  return Math.max(0, Math.min(1, 1 - S * (1 - a) * term));
}

// Insulina attiva come la mostra CamAPS: solo boli, calo lineare in DIA_MIN (verificato il 22-23/12/2026).
// iobFraction_ resta solo per capire quale bolo ha causato un'ipo.
function calcIOBAt_(targetMs, treatments) {
  let iob = 0;
  treatments.forEach(t => {
    const min = (targetMs - t.ms) / 60000;
    if (t.insulin > 0 && min >= 0 && min < CONFIG.DIA_MIN) iob += t.insulin * (1 - min / CONFIG.DIA_MIN);
  });
  return round2_(iob);
}

function calcInsulinDuring_(startMs, endMs, treatments) {
  let total = 0;
  for (let i = 0; i < treatments.length; i++) {
    const t = treatments[i];
    if (t.ms > endMs) break;
    if (t.insulin > 0 && t.ms >= startMs && t.ms <= endMs) {
      total += t.insulin;
    } else if (t.eventType === 'Temp Basal' && t.rate !== null && t.duration > 0) {
      const segStart = Math.max(t.ms, startMs);
      const segEnd = Math.min(t.ms + t.duration * 60000, endMs);
      if (segEnd > segStart) {
        total += t.rate * ((segEnd - segStart) / 3600000);
      }
    }
  }
  return round2_(total);
}

// Unisce ai cambi set di Glooko quelli annotati come [CAMBIO_POMPA] in Note_Coda (Glooko arriva solo a fine giornata)
function unisciCambiSet_(cambiMs, ss) {
  const sh = ss.getSheetByName('Note_Coda');
  const out = cambiMs.slice();
  if (sh && sh.getLastRow() >= 2) {
    sh.getDataRange().getValues().slice(1).forEach(r => {
      if (!/^\s*\[CAMBIO_POMPA\]/i.test(String(r[2] || ''))) return;
      const ms = parseDateMs_(r[0]);
      if (!isNaN(ms) && !cambiMs.some(c => Math.abs(c - ms) <= 3 * 3600000)) out.push(ms);
    });
  }
  return out.sort((a, b) => a - b);
}

// Fine dell'ultimo segmento di basale ricevuto da Glooko
function ultimoDatoInsulina_(treatments) {
  return treatments.reduce((mx, t) => (t.eventType === 'Temp Basal' && t.duration > 0)
    ? Math.max(mx, t.ms + t.duration * 60000) : mx, 0);
}

// '' = dati presenti, 'In attesa' = Glooko non ancora arrivato, 'n.d.' = dati mancanti
function statoInsulina_(treatments, startMs, endMs) {
  let coperto = 0;
  treatments.forEach(t => {
    if (t.eventType !== 'Temp Basal' || !(t.duration > 0)) return;
    const a = Math.max(t.ms, startMs), b = Math.min(t.ms + t.duration * 60000, endMs);
    if (b > a) coperto += b - a;
  });
  if (coperto >= 0.5 * (endMs - startMs)) return '';
  return ultimoDatoInsulina_(treatments) < endMs ? 'In attesa' : 'n.d.';
}

// Metriche di calo da CGM: inversione, pendenza max e nadir (da start a fine +30 min)
function calcRunDropMetrics_(sgvs, startMs, endMs) {
  const MIN = 60000;
  const win = sliceSGV_(sgvs, startMs, endMs + 30 * MIN);
  if (win.length < 3) return { minInv: '', slopeMax: '', minNadir: '' };

  // Picco e inversione: solo durante l'attività
  let peak = win[0], inv = null;
  win.forEach(p => { if (p.t <= endMs && p.v > peak.v) peak = p; });
  for (const p of win) {
    if (p.t > peak.t && p.t <= endMs && peak.v - p.v >= 5) { inv = p; break; }
  }

  // Nadir e pendenza massima su coppie a 8-18 min
  let nadir = win[0], maxDrop = 0;
  for (let a = 0; a < win.length; a++) {
    if (win[a].v < nadir.v) nadir = win[a];
    for (let b = a + 1; b < win.length; b++) {
      const dt = (win[b].t - win[a].t) / MIN;
      if (dt > 18) break;
      if (dt >= 8) maxDrop = Math.min(maxDrop, (win[b].v - win[a].v) / dt);
    }
  }

  return {
    minInv: inv ? Math.round((inv.t - startMs) / MIN) : '',
    slopeMax: round2_(maxDrop),
    minNadir: Math.round((nadir.t - startMs) / MIN)
  };
}

// ============================================================================
// SYNC SPORT (27 colonne + Dato_Affidabile / Con_Confondenti + CHO Corr/Integ)
// ============================================================================
function syncSportSheet_(ss, activities, sgvs, treatments, basalRef) {
  const sh = ss.getSheetByName('Sport');
  const headers = [
    'ID_Attivita', 'Data_Ora', 'Disciplina', 'Profilo_Fisiologico', 'Durata_min',
    'Dislivello_m', 'FC_Media', 'Load', 'IOB_Pre', 'BG_Pre', 'BG_Picco_Durante',
    'BG_Min_6h', 'CHO_h', 'EaseOff', 'Uscita_Pulita', 'Confondenti', 'Note_Chat',
    'Insulina_Durante_U', 'Tier_Dato', 'CHO_tot', 'BG_Fine', 'Delta_Durante',
    'BG_Min_Durante', 'BG_Min_Post_6h', 'Basale_Rel_pct', 'CHO_Correzione_g', 'CHO_Integrazione_g',
    'Min_Inversione', 'Slope_Max_Calo', 'Min_Nadir_Post', 'Min_Post_Attribuibile', 'Finestra_Post_min', 'BG_Picco_Post_2h', 'Min_Over180_Post_2h', 'FC_Max', 'Min_Cardio', 'Cardio_Dettaglio'
  ];
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  ensureHeaders_(sh, headers);

  const existingMap = new Map();
  if (sh.getLastRow() >= 2) {
    const oldVals = sh.getDataRange().getValues();
    for (let r = 1; r < oldVals.length; r++) {
      const id = String(oldVals[r][0] || '').trim();
      if (id) existingMap.set(id, oldVals[r]);
    }
  }

  const mainMealsMs = extractMainMealTimestamps_(treatments); activities = pesiConCardio_(activities, existingMap, headers.indexOf('Cardio_Dettaglio'));
  const excludeRe = /yoga|stretch|meditat|breath|relax|mobility|pilates/i;

  activities.forEach(a => {
    const id = String(a.id || '').trim();
    const type = String(a.type || '');
    const durSec = Number(a.moving_time || a.elapsed_time || 0);
    const durMin = Math.round(durSec / 60);
    if (!id || durMin < 20 || excludeRe.test(type) || excludeRe.test(String(a.name || ''))) return;

    const startMs = a.start_date
      ? Date.parse(a.start_date)
      : (a.start_date_local ? Utilities.parseDate(String(a.start_date_local).slice(0, 19), CONFIG.TZ, "yyyy-MM-dd'T'HH:mm:ss").getTime() : NaN);
    if (isNaN(startMs)) return;
    const endMs = startMs + Math.max(durSec, Number(a.elapsed_time || durSec)) * 1000;
    const elev = Math.round(Number(a.total_elevation_gain || 0));
    const hr = a.average_heartrate ? Math.round(Number(a.average_heartrate)) : '';
    const load = a.icu_training_load ? Math.round(Number(a.icu_training_load)) : '';

    let profilo = 'FC_Non_Disponibile';
    if (/weight|strength|crossfit|gym|workout/i.test(type)) {
      profilo = 'Forza';
    } else if (elev >= 350 || (hr && hr >= 145) || (durMin >= 45 && (elev / (durMin / 60)) >= 250)) {
      profilo = 'Misto_Dislivello_Z3_Z5';
    } else if (hr) {
      profilo = 'Aerobico_Z1_Z2';
    }

    const statoIns = statoInsulina_(treatments, startMs - 120 * 60000, endMs);
    const iobPre = calcIOBAt_(startMs, treatments, basalRef);
    const insDur = calcInsulinDuring_(startMs, endMs, treatments);
    const expectedBasal = basalRef * (durMin / 60);
    const basRelPct = expectedBasal > 0 ? Math.round((insDur / expectedBasal) * 100) : '';

    let choTot = 0, choCorr = 0, choInteg = 0;
    treatments.forEach(t => {
      if (t.carbs > 0 && t.ms >= startMs - 15 * 60000 && t.ms <= endMs) {
        const hasBigBolus = treatments.some(b => b.insulin >= 1.5 && Math.abs(b.ms - t.ms) <= 15 * 60000);
        if (!hasBigBolus || t.ms >= startMs) {
          choTot += t.carbs;
          const bgAtCarb = findNearestSGV_(sgvs, t.ms, 10 * 60000);
          const bgBefore15 = findNearestSGV_(sgvs, t.ms - 15 * 60000, 10 * 60000);
          const drop15 = (bgAtCarb !== null && bgBefore15 !== null) ? (bgAtCarb - bgBefore15) : 0;
          const isCorrection = (bgAtCarb !== null && (bgAtCarb < 90 || (bgAtCarb <= 135 && drop15 <= -15)));
          if (isCorrection) choCorr += t.carbs;
          else choInteg += t.carbs;
        }
      }
    });
    choTot = round1_(choTot);
    choCorr = round1_(choCorr);
    choInteg = round1_(choInteg);
    const choH = (profilo !== 'Forza' && durMin >= 45) ? round1_(choTot / (durMin / 60)) : '';

    const bgPre = findNearestSGV_(sgvs, startMs, 15 * 60000);
    const duringPts = sliceSGV_(sgvs, startMs, endMs);
    const prePts = sliceSGV_(sgvs, startMs - 30 * 60000, startMs);
    const post6hPts = sliceSGV_(sgvs, endMs, endMs + 6 * 3600000);
    // Dopo lo sport il minimo conta solo finché agisce lo sport: la finestra si chiude 30 min dopo il primo bolo
    // successivo (quando quell'insulina inizia a lavorare), altrimenti a 6 h
    const primoBolo = treatments.find(t => t.insulin >= 0.3 && t.eventType !== 'Temp Basal' && t.ms > endMs && t.ms < endMs + 6 * 3600000);
    const fineAttrib = Math.min(primoBolo ? primoBolo.ms + 30 * 60000 : endMs + 6 * 3600000, prossimaAttivita_(activities, endMs));
    const attribPts = sliceSGV_(sgvs, endMs, fineAttrib);
    try { SPORT_EVENTI_.push.apply(SPORT_EVENTI_, eventiCarbo_(id, startMs, endMs, primoBolo, treatments, sgvs)); } catch (e) { Logger.log('eventiCarbo: ' + e); }

    let bgPicco = '', bgFine = '', deltaDur = '', bgMinDur = '', bgMinPost6h = '', bgMin6h = '';
    let uscitaPulita = '', tier = 'Senza_CGM', bgMinAttrib = '', finestraPost = '', post2h = { picco: '', min180: '', rimbalzo: false };
    const conf = [];
    const viaggio = inViaggio_(startMs);

    if (bgPre !== null && duringPts.length >= 4) {
      bgPicco = Math.max.apply(null, duringPts.map(p => p.v));
      bgMinDur = Math.min.apply(null, duringPts.map(p => p.v));
      bgFine = duringPts[duringPts.length - 1].v;
      deltaDur = Math.round(bgFine - bgPre);
      bgMinPost6h = post6hPts.length ? Math.min.apply(null, post6hPts.map(p => p.v)) : bgMinDur;
      bgMin6h = Math.min(bgMinDur, bgMinPost6h);
      bgMinAttrib = attribPts.length ? Math.min.apply(null, attribPts.map(p => p.v)) : bgMinDur;
      finestraPost = Math.round((fineAttrib - endMs) / 60000);

      if (!statoIns && iobPre >= 1.5) conf.push('IOB_Pre_Alto');
      if (mainMealsMs.some(m => m >= startMs - 120 * 60000 && m < startMs - 15 * 60000)) {
        conf.push('Pasto_Pre_Sport');
      }
      const preSwing = prePts.length >= 2 ? (Math.max.apply(null, prePts.map(p => p.v)) - Math.min.apply(null, prePts.map(p => p.v))) : 0;
      if (bgPre < 85 || bgPre > 180 || preSwing > 35) conf.push('BG_Instabile_Pre');

      const camapsConf = (profilo === 'Forza')
        ? (basRelPct >= 250 && bgPre >= 180)
        : (basRelPct >= 120);
      if (!statoIns && camapsConf) conf.push('CamAPS_Insulina_Durante');
      if (statoIns === 'n.d.') conf.push('Insulina_Non_Disponibile');

      if (!statoIns && profilo !== 'Forza' && durMin >= 60 && choTot === 0 && bgMinDur >= 70 && deltaDur >= -15) {
        conf.push('Possibile_CHO_Non_Loggato');
      }

      if (viaggio) conf.push('Fuso_Viaggio');

      tier = statoIns === 'In attesa' ? 'In_Attesa' : (conf.length === 0 ? 'Dato_Affidabile' : 'Con_Confondenti');
      post2h = calcPiccoPost2h_(sgvs, endMs, primoBolo ? primoBolo.ms : null); uscitaPulita = (bgMinDur >= 70 && bgMinAttrib >= 70 && bgPicco <= 200 && !post2h.rimbalzo) ? 'SI' : 'NO';
      if (viaggio) uscitaPulita = '';
    }

    const drop = tier === 'Senza_CGM'
      ? { minInv: '', slopeMax: '', minNadir: '' }
      : calcRunDropMetrics_(sgvs, startMs, endMs);

    const prev = existingMap.get(id);
    const prevEase = prev ? prev[13] : '';
    const defaultName = String(a.name || type).trim();
    const prevNote = prev && String(prev[16] || '').trim() ? String(prev[16]).trim() : defaultName;

    existingMap.set(id, [
      id,
      fmtDate_(new Date(startMs), 'yyyy-MM-dd HH:mm'),
      type,
      a.cardioMin >= BATTITO.MIN ? 'Forza_Cardio' : profilo,
      durMin,
      elev,
      hr,
      load,
      statoIns || iobPre,
      bgPre !== null ? bgPre : '',
      bgPicco,
      bgMin6h,
      choH === '' ? '' : (statoIns || choH),
      prevEase,
      uscitaPulita,
      conf.join(', '),
      prevNote,
      statoIns || insDur,
      tier,
      statoIns || choTot,
      bgFine,
      deltaDur,
      bgMinDur,
      bgMinPost6h,
      statoIns || basRelPct,
      statoIns || choCorr,
      statoIns || choInteg,
      drop.minInv,
      drop.slopeMax,
      drop.minNadir,
      bgMinAttrib,
      finestraPost, post2h.picco, post2h.min180, a.max_heartrate ? Math.round(Number(a.max_heartrate)) : '', a.cardioMin, a.cardioTesto
    ]);
  });

  // Tutte le righe alla stessa larghezza dell'header: setValues fallirebbe dopo il clearContent
  const rows = Array.from(existingMap.values())
    .map(r => headers.map((_, i) => (r[i] === undefined ? '' : r[i])))
    .sort((a, b) => (parseDateMs_(b[1]) || 0) - (parseDateMs_(a[1]) || 0));
  rewriteSheetRows_(sh, headers, rows);

  const startsMs = rows.map(r => parseDateMs_(r[1])).filter(ms => !isNaN(ms) && !inViaggio_(ms)).sort((a, b) => a - b);
  return { rows: rows.filter(r => !inViaggio_(parseDateMs_(r[1]))), startsMs: startsMs };
}

function inViaggio_(ms) {
  const g = isNaN(ms) ? '' : fmtDate_(new Date(ms), 'yyyy-MM-dd');
  return (CONFIG.VIAGGI || []).some(v => g >= v[0] && g <= v[1]);
}

// Quota di intervalli da 5 minuti con almeno una lettura del sensore
function coperturaCGM_(sgvs, startMs, endMs) {
  const P = 5 * 60000, attesi = Math.floor((endMs - startMs) / P);
  if (attesi < 1) return 0;
  return Math.min(1, new Set(sliceSGV_(sgvs, startMs, endMs).map(p => Math.floor((p.t - startMs) / P))).size / attesi);
}

// ============================================================================
// SYNC PASTI (18 colonne: ogni ipo tardiva è assegnata a un solo pasto)
// ============================================================================
// Episodi <70 (letture entro 30 min = stesso episodio) assegnati al pasto il cui bolo agiva di più nell'ora precedente
function assegnaIpo_(sgvs, meals, sportStartsMs) {
  const episodi = [];
  let cur = null;
  sgvs.forEach(p => {
    if (p.v >= 70) return;
    if (cur && p.t - cur.end <= 30 * 60000) {
      cur.end = p.t;
      cur.min = Math.min(cur.min, p.v);
    } else {
      cur = { start: p.t, end: p.t, min: p.v };
      episodi.push(cur);
    }
  });
  const out = new Map();
  out.episodi = episodi;
  episodi.forEach(ep => {
    let best = null, bestEff = -1;
    meals.forEach(m => {
      const d = (ep.start - m.ms) / 60000;
      if (m.bolusU <= 0 || d < 60 || d > 300) return;
      if (sportStartsMs.some(t => t > m.ms + 20 * 60000 && t <= ep.start)) return;
      const eff = m.bolusU * (iobFraction_(d - 60) - iobFraction_(d));
      if (eff >= bestEff) { best = m; bestEff = eff; }
    });
    ep.pasto = best ? { ms: best.ms, cho: round1_(best.cho), u: best.bolusU } : null;
    if (best) out.set(best.id, Math.min(ep.min, out.has(best.id) ? out.get(best.id) : 999));
  });
  return out;
}

// Assorbimento lento CamAPS: quote uguali a 0 U ogni 30 min = un solo pasto
function unisciQuoteLente_(carbEvents) {
  const out = [];
  carbEvents.forEach(ev => {
    const prec = out.find(o => ev.insulin === 0 && o.insulin === 0 && o.quota === ev.carbs && Math.abs(ev.ms - o.ultimaMs - 30 * 60000) <= 90000);
    if (prec) { prec.carbs += ev.carbs; prec.ultimaMs = ev.ms; }
    else out.push({ id: ev.id, ms: ev.ms, carbs: ev.carbs, insulin: ev.insulin, quota: ev.carbs, ultimaMs: ev.ms });
  });
  return out;
}

function syncPastiSheet_(ss, treatments, sgvs, sportStartsMs, sinceMs, sportRighe) {
  const sh = ss.getSheetByName('Pasti');
  const headers = [
    'ID_Evento', 'Data_Ora', 'Fascia', 'Descrizione', 'CHO_g', 'PreBolo_min',
    'Bolo_U', 'BG_Pre', 'BG_Picco', 'Time_to_Peak_min', 'BG_Min_4_5h',
    'Tempo_Rientro_140_min', 'Ipo_Tardiva', 'Esito', 'Confondenti', 'Note_Chat',
    'CHO_Reali_g', 'Evento_Catena'
  ];
  if (sh.getMaxColumns() < headers.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
  }
  ensureHeaders_(sh, headers);

  const existingMap = new Map();
  if (sh.getLastRow() >= 2) {
    const oldVals = sh.getDataRange().getValues();
    for (let r = 1; r < oldVals.length; r++) {
      const id = String(oldVals[r][0] || '').trim();
      if (id) existingMap.set(id, oldVals[r]);
    }
  }

  const extra = new Map(Array.from(existingMap.entries()).map(([id, r]) => [id + '|extra', r.slice()]));

  const carbEvents = unisciQuoteLente_(treatments.filter(t => t.carbs > 0));
  const bolusEvents = treatments.filter(t => t.insulin > 0).map((b, idx) => ({ idx: idx, ms: b.ms, u: b.insulin }));
  const meals = [];

  carbEvents.forEach(ev => {
    const last = meals.length ? meals[meals.length - 1] : null;
    if (last && (ev.ms - last.lastMs) <= 30 * 60000) {
      last.cho += ev.carbs;
      last.lastMs = ev.ms;
    } else {
      meals.push({
        id: ev.id || ('meal_' + ev.ms),
        ms: ev.ms,
        lastMs: ev.ms,
        cho: ev.carbs,
        bolusU: 0
      });
    }
  });

  const usedBoluses = new Set();
  meals.forEach(m => {
    const candidates = bolusEvents.filter(b => !usedBoluses.has(b.idx) && (m.ms - b.ms) <= 25 * 60000 && (b.ms - m.lastMs) <= 15 * 60000);
    if (!candidates.length) return;
    const mIdx = meals.indexOf(m);
    const nextM = mIdx < meals.length - 1 ? meals[mIdx + 1] : null;
    const assigned = [];
    candidates.forEach(b => {
      if (nextM && Math.abs(nextM.ms - b.ms) < Math.abs(m.lastMs - b.ms)) return;
      usedBoluses.add(b.idx);
      assigned.push(b);
    });
    if (assigned.length) {
      m.bolusU = round1_(assigned.reduce((s, b) => s + b.u, 0));
    }
  });

  const mainMealStartsMs = meals
    .filter(m => m.cho >= 20 && m.bolusU > 0)
    .map(m => m.ms)
    .sort((a, b) => a - b);

  const ipoAssegnate = assegnaIpo_(sgvs, meals, sportStartsMs);

  // Righe della finestra che non corrispondono più a un pasto (doppioni, quote unite): passano nota e descrizione al pasto vicino
  const idPasti = new Set(meals.map(m => m.id));
  Array.from(existingMap.keys()).forEach(id => {
    const r = existingMap.get(id);
    const ms = parseDateMs_(r[1]);
    if (idPasti.has(id) || isNaN(ms) || ms < sinceMs + 86400000) return;
    const vicino = meals.filter(m => Math.abs(m.ms - ms) <= 90 * 60000).sort((a, b) => Math.abs(a.ms - ms) - Math.abs(b.ms - ms))[0];
    const conTesto = (r[3] && r[3] !== 'Pasto NS') || r[15] || (r[16] !== '' && r[16] !== undefined);
    if (conTesto && !vicino) return;
    if (conTesto) {
      const d = existingMap.get(vicino.id) || [];
      if (!d[3] || d[3] === 'Pasto NS') d[3] = r[3];
      if (!d[15]) d[15] = r[15];
      if (d[16] === '' || d[16] === undefined) d[16] = r[16];
      if (d[5] === '' || d[5] === undefined) d[5] = r[5];
      existingMap.set(vicino.id, d);
    }
    existingMap.delete(id);
  });

  meals.forEach(m => {
    const dt = new Date(m.ms);
    const h = Number(fmtDate_(dt, 'H'));
    const min = Number(fmtDate_(dt, 'm'));
    const bgPre = findNearestSGV_(sgvs, m.ms, 15 * 60000);

    let fascia = 'Spuntino';
    // Carbo presi durante lo sport (senza bolo): sono integrazione, non uno spuntino da valutare
    const inSport = m.bolusU === 0 && (sportRighe || []).some(r => {
      const a = parseDateMs_(r[1]), dur = Number(r[4]) || 0;
      return !isNaN(a) && m.ms >= a - 20 * 60000 && m.ms <= a + dur * 60000 + 10 * 60000;
    });
    if (inSport) {
      fascia = 'Carbo_Sport';
    } else if (bgPre !== null && bgPre < 75 && m.bolusU === 0 && m.cho <= 25) {
      fascia = 'Correzione_Ipo';
    } else if (m.cho >= 20 && m.bolusU > 0) {
      if (h >= 15 && h < 19 && m.cho < 50) fascia = 'Spuntino'; else if (h >= 5 && h < 11) fascia = 'Colazione';
      else if ((h >= 11 && h < 16) || (h === 16 && min < 30)) fascia = 'Pranzo';
      else fascia = 'Cena';
    }

    const post4h = sliceSGV_(sgvs, m.ms, m.ms + 240 * 60000);
    let bgPicco = '', ttpMin = '', bgMin45 = '', rientro = '', ipoTardiva = '', esito = 'No_CGM';
    const conf = [];

    if (bgPre !== null && post4h.length >= 8) {
      let peakPt = post4h[0];
      post4h.forEach(p => { if (p.v > peakPt.v) peakPt = p; });
      bgPicco = peakPt.v;
      ttpMin = Math.max(0, Math.round((peakPt.t - m.ms) / 60000));

      if (bgPicco <= 140) {
        rientro = 0;
      } else {
        const retPt = post4h.find(p => p.t >= peakPt.t && p.v <= 140);
        rientro = retPt ? Math.round((retPt.t - m.ms) / 60000) : '>240';
      }

      let winEndMs = m.ms + 300 * 60000;
      const nextSport = sportStartsMs.find(t => t > m.ms + 20 * 60000 && t < winEndMs);
      const nextMeal = mainMealStartsMs.find(t => t > m.ms + 60 * 60000 && t < winEndMs);

      if (nextSport && (!nextMeal || nextSport <= nextMeal)) {
        winEndMs = nextSport;
        conf.push('Sport_Post');
      } else if (nextMeal) {
        winEndMs = nextMeal;
        conf.push('Pasto_Succ');
      }

      if (bgPre < 70) conf.push('Partenza_Ipo');
      else if (bgPre > 180) conf.push('Partenza_Alta');

      const tardivePts = sliceSGV_(sgvs, m.ms + 60 * 60000, winEndMs);
      bgMin45 = tardivePts.length ? Math.min.apply(null, tardivePts.map(p => p.v)) : '';

      const isHypo = ipoAssegnate.has(m.id);
      if (isHypo) bgMin45 = ipoAssegnate.get(m.id);
      ipoTardiva = isHypo ? 'SI' : 'NO';

      if (fascia === 'Correzione_Ipo') esito = 'Correzione_Ipo';
      else if (isHypo) esito = 'Ipo_Tardiva';
      else if (bgPicco > 180) esito = 'Picco_Alto';
      else if (bgMin45 !== '' && bgMin45 < 70) esito = 'Non_Valutabile'; // ipo nella finestra, ma di un altro evento
      else esito = 'Pulito';

      // "Pulito" solo se si è visto davvero: pasto concluso, sensore presente, nessuna ipo nelle 5 ore (anche dopo sport o altro pasto)
      const orac = Date.now();
      const parziale = coperturaCGM_(sgvs, m.ms, Math.min(m.ms + 240 * 60000, orac)) < 0.7;
      if (parziale) conf.push('CGM_Parziale');
      if (esito === 'Pulito') {
        const ipoDopo = sliceSGV_(sgvs, bgPre < 70 ? m.ms + 60 * 60000 : m.ms, m.ms + 300 * 60000).some(p => p.v < 70);
        if (ipoDopo) { esito = 'Non_Valutabile'; conf.push('Ipo_Dopo'); }
        else if (orac < m.ms + 270 * 60000) esito = 'In_Corso';
        else if (parziale || bgMin45 === '') esito = 'Non_Valutabile';
        // Tenuto su da carbo senza bolo presi sotto 100: non è il bolo ad aver funzionato
        else if (meals.some(x => x.bolusU === 0 && x.ms > m.lastMs && x.ms <= m.ms + 270 * 60000 && (findNearestSGV_(sgvs, x.ms, 15 * 60000) ?? 999) < 100)) {
          esito = 'Non_Valutabile'; conf.push('Carbo_Soccorso');
        }
      }
      // Pochi grammi: la curva dipende da altro
      if (m.cho < 10 && (esito === 'Pulito' || esito === 'Picco_Alto')) { esito = 'Non_Valutabile'; conf.push('Carbo_Minimi'); }
    } else if (Date.now() - m.ms < 45 * 60000) {
      esito = 'In_Corso'; // appena mangiato: le letture non sono ancora abbastanza
    }
    // In viaggio l'orario del pasto è quello locale e il sensore segna quello reale: il confronto non vale
    if (inViaggio_(m.ms)) { esito = 'Non_Valutabile'; ipoTardiva = ''; conf.push('Fuso_Viaggio'); }

    const prev = existingMap.get(m.id);
    const prevDesc = prev && prev[3] && prev[3] !== 'Pasto NS' ? prev[3] : 'Pasto NS';
    const prevPreBolo = (prev && prev[5] !== '' && prev[5] !== undefined) ? prev[5] : ''; // 0 minuti è un dato valido
    const prevNote = prev && prev[15] ? prev[15] : '';
    const prevReali = prev && prev[16] !== undefined ? prev[16] : '';
    const fineCatena = m.ms + 240 * 60000;
    const catena = meals.some(x => x.ms > m.lastMs && x.ms <= fineCatena) || sportStartsMs.some(t => t > m.ms && t <= fineCatena);

    existingMap.set(m.id, [
      m.id,
      fmtDate_(dt, 'yyyy-MM-dd HH:mm'),
      fascia,
      prevDesc,
      round1_(m.cho),
      prevPreBolo,
      m.bolusU,
      bgPre !== null ? bgPre : '',
      bgPicco,
      ttpMin,
      bgMin45,
      rientro,
      ipoTardiva,
      esito,
      conf.join(', '),
      prevNote,
      prevReali,
      catena ? 'SI' : 'NO'
    ]);
  });

  // Stessa larghezza per tutte le righe: setValues fallirebbe dopo il clearContent
  const rows = Array.from(existingMap.values())
    .map(r => headers.map((_, i) => (r[i] === undefined ? '' : r[i])))
    .sort((a, b) => (parseDateMs_(b[1]) || 0) - (parseDateMs_(a[1]) || 0));
  scriviPasti_(sh, headers, rows, extra);
  return { rows: rows, episodi: ipoAssegnate.episodi };
}

// Scrive le 18 colonne di Pasti e riporta accanto a ogni pasto le colonne di L29, che prima andavano perse a ogni giro.
// Delta_BG_45m è una formula e non si tocca.
function scriviPasti_(sh, headers, rows, precedenti) {
  const largh = Math.max(headers.length, sh.getLastColumn());
  const intest = sh.getRange(1, 1, 1, largh).getValues()[0];
  const vecchie = Math.max(0, sh.getLastRow() - 1);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rows.length) sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
  if (vecchie > rows.length) sh.getRange(rows.length + 2, 1, vecchie - rows.length, headers.length).clearContent();
  for (let c = headers.length; c < largh; c++) {
    if (!intest[c] || intest[c] === 'Delta_BG_45m') continue;
    const col = rows.map(r => { const p = precedenti.get(String(r[0]) + '|extra'); return [p && p[c] !== undefined ? p[c] : '']; });
    if (col.length) sh.getRange(2, c + 1, col.length, 1).setValues(col);
    if (vecchie > rows.length) sh.getRange(rows.length + 2, c + 1, vecchie - rows.length, 1).clearContent();
  }
}

// ============================================================================
// NOTE_CODA -> PASTI / SPORT (match ±90 min + auto PreBolo_min / EaseOff)
// ============================================================================
// Legge i carbo reali da una nota: "72 g carbo reali", "47g CHO reali", "reali:72", "Carbo reali 53,9 g"
function choRealiDaTesto_(txt) {
  const t = String(txt || '');
  const m = t.match(/reali\s*[:=]\s*(\d{1,3}(?:[.,]\d)?)/i)
    || t.match(/(?:^|[^\d.,-])(\d{1,3}(?:[.,]\d)?)\s*g\s*(?:di\s*)?(?:cho|carbo\w*)\s+reali/i)
    || t.match(/(?:cho|carbo\w*)\s+reali\s+(?:circa\s+)?(\d{1,3}(?:[.,]\d)?)(?!\d)(?!\s*[-–]\s*\d)\s*g/i);
  return m ? Number(m[1].replace(',', '.')) : null;
}

// Minuti di pre-bolo davvero fatti. Un intervallo ("15-20 min") è un consiglio, non un dato: si ignora
function preBoloDaTesto_(txt) {
  const t = String(txt || '');
  if (/(?:zero|senza|nessun|mancato)\s+pre[-\s]?bolo/i.test(t)) return 0;
  const m = t.match(/pre[-\s]?bolo\s*(?:di\s*)?[:=]?\s*(\d{1,2})(?!\d)(?!\s*[-–]\s*\d)\s*(?:m\b|min)/i);
  return m ? Number(m[1]) : null;
}

// Note di tipo Generale: chiuse dopo 48 ore. L'ultimo cambio cannula resta visibile; l'età del set si legge comunque dalle note archiviate
function chiudiNoteGenerali_(ss, nowMs) {
  const sh = ss.getSheetByName('Note_Coda');
  if (!sh || sh.getLastRow() < 2) return;
  const v = sh.getDataRange().getValues();
  const pompa = r => /^\s*\[CAMBIO_POMPA\]/i.test(String(r[2] || ''));
  const ultimo = v.slice(1).filter(pompa).reduce((m, r) => Math.max(m, parseDateMs_(r[0]) || 0), 0);
  for (let i = 1; i < v.length; i++) {
    const ms = parseDateMs_(v[i][0]);
    if (v[i][1] !== 'Generale' || v[i][4] !== 'Aperta' || isNaN(ms) || nowMs - ms < 48 * 3600000) continue;
    if (pompa(v[i]) && ms === ultimo) continue;
    sh.getRange(i + 1, 5).setValue('Archiviata');
  }
}

function applicaNoteCoda_(ss) {
  const shCoda = ss.getSheetByName('Note_Coda');
  if (!shCoda || shCoda.getLastRow() < 2) return;
  const coda = shCoda.getDataRange().getValues();
  const maxDiffMs = CONFIG.NOTE_MATCH_MIN * 60000;

  const targets = {
    Pasto: { sh: ss.getSheetByName('Pasti'), idCol: 'ID_Evento', descCol: 'Descrizione', extraCol: 'PreBolo_min' },
    Sport: { sh: ss.getSheetByName('Sport'), idCol: 'ID_Attivita', descCol: null, extraCol: 'EaseOff' }
  };

  Object.keys(targets).forEach(k => {
    const t = targets[k];
    if (!t.sh || t.sh.getLastRow() < 2) return;
    t.vals = t.sh.getDataRange().getValues();
    t.hdr = t.vals[0];
    t.iId = t.hdr.indexOf(t.idCol);
    t.iDt = t.hdr.indexOf('Data_Ora');
    t.iDesc = t.descCol ? t.hdr.indexOf(t.descCol) : -1;
    t.iExtra = t.extraCol ? t.hdr.indexOf(t.extraCol) : -1;
    t.iNote = t.hdr.indexOf('Note_Chat');
    // Si scrivono solo le celle cambiate: riscrivere tutto cancellerebbe le note aggiunte nel frattempo e la formula di Pasti
    t.set = (r, c, val) => { t.vals[r][c] = val; t.sh.getRange(r + 1, c + 1).setValue(val); };
  });

  for (let i = 1; i < coda.length; i++) {
    const [dtRaw, tipoRaw, descRaw, notaRaw, statoRaw, idAbbRaw] = coda[i];
    const tipo = String(tipoRaw || '').trim();
    const desc = String(descRaw || '').trim();
    const nota = String(notaRaw || '').trim();
    const stato = String(statoRaw || '').trim();
    const idAbb = String(idAbbRaw || '').trim();
    const t = targets[tipo];
    if (!t || !t.vals) continue;

    if (stato === 'Abbinata' && idAbb) {
      const rIdx = t.vals.findIndex((r, idx) => idx > 0 && String(r[t.iId]) === idAbb);
      if (rIdx > 0) {
        if (t.iDesc >= 0 && desc && (!t.vals[rIdx][t.iDesc] || t.vals[rIdx][t.iDesc] === 'Pasto NS')) {
          t.set(rIdx, t.iDesc, desc);
        }
        if (t.iNote >= 0 && nota) {
          const cur = String(t.vals[rIdx][t.iNote] || '').trim();
          if (!cur) t.set(rIdx, t.iNote, nota);
        }
        const reali = tipo === 'Pasto' ? (choRealiDaTesto_(desc) ?? choRealiDaTesto_(nota)) : null;
        const iReali = t.hdr.indexOf('CHO_Reali_g');
        if (reali !== null && iReali >= 0 && t.vals[rIdx][iReali] === '') t.set(rIdx, iReali, reali);
        const preB = tipo === 'Pasto' ? preBoloDaTesto_(`${desc} ${nota}`) : null;
        if (preB !== null && t.iExtra >= 0 && t.vals[rIdx][t.iExtra] === '') t.set(rIdx, t.iExtra, preB);
      }
      continue;
    }

    // 'In attesa' = nota preparata prima del pasto: si aggancia quando il pasto arriva da Glooko
    if (stato !== 'Aperta' && stato !== 'In attesa') continue;

    const msCoda = parseDateMs_(dtRaw);
    if (isNaN(msCoda)) continue;

    // Pasto previsto: i grammi digitati devono somigliare a quelli della nota, così non si aggancia a una correzione di ipo
    const mPrev = stato === 'In attesa' && tipo === 'Pasto' ? `${desc} ${nota}`.match(/(\d{1,3})\s*g\s*(?:di\s*)?carbo/i) : null;
    const iCho = t.vals[0].indexOf('CHO_g');

    let bestIdx = -1, bestDiff = maxDiffMs + 1;
    for (let r = 1; r < t.vals.length; r++) {
      if (mPrev && iCho >= 0 && Math.abs(toNum_(t.vals[r][iCho]) - Number(mPrev[1])) > Number(mPrev[1]) / 2) continue;
      const diff = Math.abs((parseDateMs_(t.vals[r][t.iDt]) || 0) - msCoda);
      if (diff <= maxDiffMs && diff < bestDiff) {
        bestDiff = diff;
        bestIdx = r;
      }
    }
    if (bestIdx < 0) continue;

    if (t.iDesc >= 0 && desc) t.set(bestIdx, t.iDesc, desc);
    if (t.iNote >= 0 && (nota || (tipo === 'Sport' && desc))) {
      const toAdd = (tipo === 'Sport' && desc && nota) ? `${desc} — ${nota}` : (nota || desc);
      const cur = String(t.vals[bestIdx][t.iNote] || '').trim();
      const snippet = toAdd.slice(0, 30);
      if (!cur) t.set(bestIdx, t.iNote, toAdd);
      else if (!cur.includes(snippet)) t.set(bestIdx, t.iNote, cur + ' | ' + toAdd);
    }

    const fullText = `${desc} ${nota}`;
    if (tipo === 'Pasto' && t.iExtra >= 0) {
      const preB = preBoloDaTesto_(fullText);
      if (preB !== null) t.set(bestIdx, t.iExtra, preB);
    }
    if (tipo === 'Sport' && t.iExtra >= 0 && /ease[-\s]?off/i.test(fullText)) {
      t.set(bestIdx, t.iExtra, /no\s*ease|senza\s*ease/i.test(fullText) ? 'NO' : 'SI');
    }

    shCoda.getRange(i + 1, 5, 1, 2).setValues([['Abbinata', t.vals[bestIdx][t.iId]]]);
  }
}

// Estrae eventuale sito anatomico (es. Addome_DX) annotato in Note_Coda
function getSiteFromNoteCoda_(ss, dayStartMs, dayEndMs) {
  const shCoda = ss.getSheetByName('Note_Coda');
  if (!shCoda || shCoda.getLastRow() < 2) return '';
  const rows = shCoda.getDataRange().getValues().slice(1);
  // Solo le note di cambio cannula: prima bastava "sx" o "braccio" in una nota qualsiasi, anche di nuoto
  const cambi = rows.map(r => ({ ms: parseDateMs_(r[0]), testo: String(r[2] || '').trim() }))
    .filter(x => !isNaN(x.ms) && x.ms <= dayEndMs && /^\[CAMBIO_POMPA\]/i.test(x.testo))
    .sort((a, b) => b.ms - a.ms);
  return cambi.length ? cambi[0].testo : '';
}

// ============================================================================
// ANALYTICS (7G / 14G / 30G) + IPO REALI + TOP ERRORI 30G
// ============================================================================
function buildWindowAnalytics_(sgvs, pastiRows, sportRows, basalRef, nowMs, days) {
  const startMs = nowMs - days * 86400000;
  const grezzi = sgvs.filter(p => p.t >= startMs);
  const cop = filtraGiorniCoperti_(grezzi, startMs, nowMs);
  const pts = cop.pts;
  if (!pts.length) {
    return { actualDays: 0, basalRef: basalRef, tir: 0, titr: 0, tbr: 0, cv: 0, gri: 0, gmi: 0, ipoTotali: 0, overtreatment: 0, reboundPct: 0, score: 0, dailyBars: [], slots: [] };
  }

  const n = pts.length;
  let cVLow = 0, cLow = 0, cIn = 0, cTight = 0, cHigh = 0, cVHigh = 0, sum = 0;
  const dayBuckets = {};
  const slotBuckets = [
    { l: 'Notte 00–06', from: 0, to: 6, arr: [] },
    { l: 'Mattina 06–12', from: 6, to: 12, arr: [] },
    { l: 'Pom 12–18', from: 12, to: 18, arr: [] },
    { l: 'Sera 18–24', from: 18, to: 24, arr: [] }
  ];

  pts.forEach(p => {
    const v = p.v;
    sum += v;
    if (v < 54) cVLow++;
    else if (v < 70) cLow++;
    else if (v <= 180) { cIn++; if (v <= 140) cTight++; }
    else if (v <= 250) cHigh++;
    else cVHigh++;

    const dt = new Date(p.t);
    const dKey = fmtDate_(dt, 'yyyy-MM-dd');
    if (!dayBuckets[dKey]) dayBuckets[dKey] = { label: fmtDate_(dt, 'dd/MM'), b: 0, i: 0, a: 0, tot: 0 };
    dayBuckets[dKey].tot++;
    if (v < 70) dayBuckets[dKey].b++;
    else if (v <= 180) dayBuckets[dKey].i++;
    else dayBuckets[dKey].a++;

    const h = Number(fmtDate_(dt, 'H'));
    const sl = slotBuckets[Math.min(3, Math.floor(h / 6))];
    sl.arr.push(v);
  });

  const mean = sum / n;
  const variance = pts.reduce((acc, p) => acc + Math.pow(p.v - mean, 2), 0) / n;
  const sd = Math.sqrt(variance);

  const tir = round1_((cIn / n) * 100);
  const titr = round1_((cTight / n) * 100);
  const tbr = round1_(((cVLow + cLow) / n) * 100);
  const vLowPct = (cVLow / n) * 100;
  const lowPct = (cLow / n) * 100;
  const highPct = (cHigh / n) * 100;
  const vHighPct = (cVHigh / n) * 100;
  const cv = round1_((sd / mean) * 100);
  const gri = Math.min(100, Math.round(3.0 * (vLowPct + 0.8 * lowPct) + 1.6 * (vHighPct + 0.5 * highPct)));
  const gmi = round1_(3.31 + 0.02392 * mean);

  const hypos = detectRealHypos_(cop.grezzi);
  const ipoTotali = hypos.length;
  const overtreatment = hypos.filter(h => h.rebound).length;
  const reboundPct = ipoTotali ? Math.round((overtreatment / ipoTotali) * 100) : 0;

  const score = Math.max(0, Math.min(100, Math.round(
    tir - Math.max(0, tbr - 4) * 3.5 - Math.max(0, cv - 36) * 1.2 - Math.min(10, overtreatment * 1.5)
  )));

  const dailyBars = Object.keys(dayBuckets).sort().map(k => {
    const d = dayBuckets[k];
    return {
      d: d.label,
      b: Math.round((d.b / d.tot) * 100),
      i: Math.round((d.i / d.tot) * 100),
      a: Math.round((d.a / d.tot) * 100)
    };
  });

  const slots = slotBuckets.map(s => {
    const tot = s.arr.length || 1;
    return {
      l: s.l,
      tir: Math.round((s.arr.filter(v => v >= 70 && v <= 180).length / tot) * 100),
      tbr: round1_((s.arr.filter(v => v < 70).length / tot) * 100),
      tar: Math.round((s.arr.filter(v => v > 180).length / tot) * 100),
      mean: s.arr.length ? Math.round(avg_(s.arr)) : 0
    };
  });

  return {
    actualDays: dailyBars.length,
    giorniEsclusi: cop.esclusi,
    basalRef: basalRef,
    tir: tir,
    titr: titr,
    tbr: tbr,
    cv: cv,
    gri: gri,
    gmi: gmi,
    ipoTotali: ipoTotali,
    overtreatment: overtreatment,
    reboundPct: reboundPct,
    score: score,
    dailyBars: dailyBars,
    slots: slots
  };
}

// CGM ricampionato a 5 min (così ogni ora pesa uguale) ed esclusione dei giorni coperti meno del 50%
function filtraGiorniCoperti_(grezzi, startMs, nowMs) {
  const PASSO = 5 * 60000;
  const bins = new Map();
  grezzi.forEach(p => {
    const k = Math.floor(p.t / PASSO);
    const b = bins.get(k) || { s: 0, n: 0 };
    b.s += p.v; b.n++;
    bins.set(k, b);
  });
  const tutti = Array.from(bins.entries()).map(([k, b]) => ({ t: k * PASSO, v: Math.round(b.s / b.n), g: fmtDate_(new Date(k * PASSO), 'yyyy-MM-dd') }));
  const conta = {};
  tutti.forEach(p => { conta[p.g] = (conta[p.g] || 0) + 1; });
  const ok = new Set(), esclusi = [];
  for (let d = startMs; d < nowMs + 86400000; d += 86400000) {
    const g = fmtDate_(new Date(Math.min(d, nowMs)), 'yyyy-MM-dd');
    if (ok.has(g) || esclusi.indexOf(g) >= 0) continue;
    const a = Utilities.parseDate(g + ' 00:00', CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
    const attesi = (Math.min(a + 86400000, nowMs) - Math.max(a, startMs)) / PASSO;
    if (attesi > 0 && (conta[g] || 0) / attesi >= 0.5) ok.add(g); else esclusi.push(g);
  }
  return {
    pts: tutti.filter(p => ok.has(p.g)),
    grezzi: grezzi.filter(p => ok.has(fmtDate_(new Date(p.t), 'yyyy-MM-dd'))),
    esclusi: esclusi
  };
}

function detectRealHypos_(pts) {
  const hypos = [];
  let inLow = false, lowStart = 0, lastLow = 0, lowCount = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.v < 70) {
      if (!inLow) {
        inLow = true; lowStart = p.t; lastLow = p.t; lowCount = 1;
      } else {
        lastLow = p.t; lowCount++;
      }
    } else if (inLow && (p.t - lastLow) >= 30 * 60000) {
      if ((lastLow - lowStart) >= 12 * 60000 || lowCount >= 12) {
        hypos.push({ start: lowStart, end: lastLow, rebound: false });
      }
      inLow = false;
    }
  }
  if (inLow && ((lastLow - lowStart) >= 12 * 60000 || lowCount >= 12)) {
    hypos.push({ start: lowStart, end: lastLow, rebound: false });
  }

  hypos.forEach(h => {
    const post = sliceSGV_(pts, h.end, h.end + 180 * 60000);
    h.rebound = post.some(p => p.v > 180);
  });
  return hypos;
}

function buildTopErrors_(pastiRows, sportRows, stats30, nowMs) {
  const since30 = nowMs - 30 * 86400000;
  const p30 = pastiRows.filter(p => (parseDateMs_(p.Data_Ora) || 0) >= since30 && p.Esito !== 'No_CGM' && p.Esito !== 'In_Corso' && p.Fascia !== 'Correzione_Ipo');
  const s30 = sportRows.filter(s => (parseDateMs_(s.Data_Ora) || 0) >= since30 && !inViaggio_(parseDateMs_(s.Data_Ora)) && s.Tier_Dato !== 'Senza_CGM' && toNum_(s.IOB_Pre, null) !== null);

  const errors = [];

  ['Colazione', 'Pranzo', 'Cena'].forEach(fascia => {
    const grp = p30.filter(p => p.Fascia === fascia);
    if (grp.length < 3) return;
    // Il picco conta come errore del pasto solo se si partiva sotto 180: se si era già alti il problema nasce prima
    const partSotto = grp.filter(p => toNum_(p.BG_Pre, 999) <= 180);
    const picchi = partSotto.filter(p => toNum_(p.BG_Picco, 0) > 180).length;
    const pctPicco = partSotto.length ? Math.round((picchi / partSotto.length) * 100) : 0;
    if (partSotto.length >= 3 && pctPicco >= 40) {
      errors.push({ label: `Picco >180 a ${fascia}`, count: picchi, total: partSotto.length, pct: pctPicco, area: 'Pasti' });
    }
    const ipoPulite = grp.filter(p => p.Ipo_Tardiva === 'SI' && !String(p.Confondenti || '').includes('Sport_Post')).length;
    const pctIpo = Math.round((ipoPulite / grp.length) * 100);
    if (pctIpo >= 25) {
      errors.push({ label: `Ipo tardiva a ${fascia}`, count: ipoPulite, total: grp.length, pct: pctIpo, area: 'Pasti' });
    }
  });

  // Pasti principali iniziati già sopra 180
  const principali = p30.filter(p => ['Colazione', 'Pranzo', 'Cena'].includes(p.Fascia));
  if (principali.length >= 6) {
    const alti = principali.filter(p => toNum_(p.BG_Pre, 0) > 180).length;
    const pctAlti = Math.round(alti / principali.length * 100);
    if (pctAlti >= 20) errors.push({ label: 'Pasto iniziato sopra 180', count: alti, total: principali.length, pct: pctAlti, area: 'Pasti' });
    // Altro bolo entro 3 ore da un pasto principale (stacking)
    const tutti = pastiRows.filter(p => (parseDateMs_(p.Data_Ora) || 0) >= since30 && toNum_(p.Bolo_U, 0) > 0);
    const conExtra = principali.filter(p => {
      const t0 = parseDateMs_(p.Data_Ora);
      return tutti.some(q => { const t = parseDateMs_(q.Data_Ora); return t > t0 + 10 * 60000 && t <= t0 + 180 * 60000; });
    }).length;
    const pctExtra = Math.round(conExtra / principali.length * 100);
    if (pctExtra >= 25) errors.push({ label: 'Altro bolo entro 3 ore dal pasto', count: conExtra, total: principali.length, pct: pctExtra, area: 'Pasti' });
  }

  if (s30.length >= 2) {
    const highIob = s30.filter(s => toNum_(s.IOB_Pre, 0) >= 1.5).length;
    const pctIob = Math.round((highIob / s30.length) * 100);
    if (pctIob >= 30) {
      errors.push({ label: 'Sport iniziato con IOB >=1.5U', count: highIob, total: s30.length, pct: pctIob, area: 'Sport' });
    }
  }

  if (stats30.ipoTotali >= 3 && stats30.overtreatment > 0) {
    errors.push({
      label: 'Rimbalzo >180 dopo ipo (overtreatment)',
      count: stats30.overtreatment,
      total: stats30.ipoTotali,
      pct: stats30.reboundPct,
      area: 'Ipo'
    });
  }

  errors.sort((a, b) => (b.pct * Math.log(b.total + 1)) - (a.pct * Math.log(a.total + 1)));
  return errors.slice(0, 6);
}

// ============================================================================
// CHECK_14GG, DAILY_PHYSIO & AI_MEMORY (con Segnali_Rilevati)
// ============================================================================
function syncCheck14gg_(ss, a14, sportRows, now) {
  const sh = ss.getSheetByName('Check_14gg');
  const headers = [
    'Data_Check', 'Finestra_Giorni', 'TIR_pct', 'TBR_70_pct', 'CV_pct',
    'Ipo_Totali', 'Overtreatment_Count', 'Sport_Puliti_pct',
    'Punteggio_Sicurezza_100', 'Delta_vs_Media_4sett', 'Focus_Settimana'
  ];
  ensureHeaders_(sh, headers);

  const todayKey = fmtDate_(now, 'yyyy-MM-dd');
  const since14 = now.getTime() - 14 * 86400000;
  const sp14 = sportRows.filter(s => (parseDateMs_(s.Data_Ora) || 0) >= since14 && s.Tier_Dato !== 'Senza_CGM');
  const spPulitiPct = sp14.length ? Math.round((sp14.filter(s => s.Uscita_Pulita === 'SI').length / sp14.length) * 100) : 0;

  const byDay = new Map();
  if (sh.getLastRow() >= 2) {
    sh.getDataRange().getValues().slice(1).forEach(r => {
      const k = r[0] instanceof Date ? fmtDate_(r[0], 'yyyy-MM-dd') : String(r[0] || '').trim().slice(0, 10);
      if (!k || toNum_(r[5], 0) > 150) return;
      byDay.set(k, r);
    });
  }

  const prevScores = Array.from(byDay.entries())
    .filter(([k]) => k !== todayKey)
    .slice(-28)
    .map(([, r]) => toNum_(r[8], null))
    .filter(v => v !== null);
  const delta4w = prevScores.length ? round1_(a14.score - avg_(prevScores)) : 0;

  let focus = 'Mantieni stabilità e pre-bolo mattutino';
  if (a14.tbr > 4) focus = 'Priorità: ridurre TBR (<4%) e IOB pre-sport';
  else if (a14.cv > 36) focus = 'Priorità: ridurre CV% (<36%) e picchi colazione';
  else if (a14.tir < 70) focus = 'Priorità: alzare TIR (>70%) su pasti principali';

  byDay.set(todayKey, [
    todayKey, 14, a14.tir, a14.tbr, a14.cv, a14.ipoTotali, a14.overtreatment,
    spPulitiPct, a14.score, delta4w, focus
  ]);

  const rows = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(e => e[1]);
  rewriteSheetRows_(sh, headers, rows);
}

function syncDailyPhysio_(ss, iv, sportRows, sgvs, treatments, setChangesMs, now) {
  const sh = ss.getSheetByName('Daily_Physio');
  const headers = [
    'Data', 'Giorni_Set', 'Sito_Set', 'Sonno_h', 'CTL', 'ATL', 'TSB',
    'HRV', 'RHR', 'Load_Giorno', 'Basale_Media_24h', 'TIR_24h', 'TBR_Notte_00_06', 'CV_24h'
  ];
  ensureHeaders_(sh, headers);

  const todayKey = fmtDate_(now, 'yyyy-MM-dd');
  const dayStartMs = Utilities.parseDate(todayKey + ' 00:00', CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
  const nowMs = now.getTime();

  // Giorni dall'ultimo cambio set/reservoir rilevato
  const lastSetMs = setChangesMs.filter(ms => ms <= nowMs).pop();
  const giorniSet = lastSetMs ? round1_((nowMs - lastSetMs) / 86400000) : '';
  const sitoSet = getSiteFromNoteCoda_(ss, dayStartMs, nowMs);
  const sleepH = (iv.sleepByDay && iv.sleepByDay[todayKey] !== undefined) ? iv.sleepByDay[todayKey] : ''; // niente sonno di ieri al posto di quello di oggi

  const metriche = (daMs, aMs) => {
    const day = sgvs.filter(p => p.t >= daMs && p.t <= aMs);
    const night = day.filter(p => p.t < daMs + 6 * 3600000);
    const out = { tir: '', cv: '', tbrN: '', bas: 'In attesa' };
    if (day.length >= 12) {
      const mean = avg_(day.map(p => p.v));
      const sd = Math.sqrt(day.reduce((acc, p) => acc + Math.pow(p.v - mean, 2), 0) / day.length);
      out.tir = round1_((day.filter(p => p.v >= 70 && p.v <= 180).length / day.length) * 100);
      out.cv = mean > 0 ? round1_((sd / mean) * 100) : '';
    }
    if (night.length >= 6) out.tbrN = round1_((night.filter(p => p.v < 70).length / night.length) * 100);
    let totU = 0, totH = 0;
    treatments.forEach(t => {
      if (t.eventType !== 'Temp Basal' || t.rate === null || !(t.duration > 0)) return;
      const s = Math.max(t.ms, daMs), e = Math.min(t.ms + t.duration * 60000, aMs);
      if (e > s) { totU += t.rate * ((e - s) / 3600000); totH += (e - s) / 3600000; }
    });
    if (totH >= 2) out.bas = round2_(totU / totH);
    return out;
  };
  const mOggi = metriche(dayStartMs, nowMs);

  const loadDay = sportRows
    .filter(s => String(s.Data_Ora || '').slice(0, 10) === todayKey)
    .reduce((acc, s) => acc + toNum_(s.Load, 0), 0);

  const byDay = new Map();
  if (sh.getLastRow() >= 2) {
    sh.getDataRange().getValues().slice(1).forEach(r => {
      const k = r[0] instanceof Date ? fmtDate_(r[0], 'yyyy-MM-dd') : String(r[0] || '').trim().slice(0, 10);
      if (k) byDay.set(k, r);
    });
  }

  byDay.set(todayKey, [
    todayKey,
    giorniSet,
    sitoSet,
    sleepH,
    iv.ctl ?? '',
    iv.atl ?? '',
    iv.tsb ?? '',
    iv.hrv ?? '',
    iv.rhr ?? '',
    loadDay || 0,
    mOggi.bas,
    mOggi.tir,
    mOggi.tbrN,
    mOggi.cv
  ]);

  // Glooko può arrivare anche dopo 48 ore: si completano gli ultimi 3 giorni
  for (let k = 1; k <= 3; k++) {
    const key = fmtDate_(new Date(dayStartMs - (k * 24 - 12) * 3600000), 'yyyy-MM-dd');
    const r = byDay.get(key);
    if (!r) continue;
    const inizio = Utilities.parseDate(key + ' 00:00', CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
    const fine = k === 1 ? dayStartMs : Utilities.parseDate(fmtDate_(new Date(inizio + 36 * 3600000), 'yyyy-MM-dd') + ' 00:00', CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
    const mI = metriche(inizio, fine - 1);
    r[10] = mI.bas; r[11] = mI.tir; r[12] = mI.tbrN; r[13] = mI.cv;
    if (iv.sleepByDay && iv.sleepByDay[key] !== undefined) r[3] = iv.sleepByDay[key];
    r[2] = getSiteFromNoteCoda_(ss, inizio, fine - 1);
  }

  const rows = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(e => e[1]);
  rewriteSheetRows_(sh, headers, rows);
}

function syncAIMemory_(ss, a14, basalRef, pastiRows, sportRows, physioRows, topErrors, now) {
  const sh = ss.getSheetByName('AI_MEMORY');
  const headers = ['Area', 'Voce', 'In breve', 'Su quanti dati', 'Affidabilità', 'Aggiornato'];
  const nowStr = fmtDate_(now, 'dd/MM HH:mm');
  const affid = n => n >= 12 ? 'Alta' : n >= 6 ? 'Media' : n >= 3 ? 'Bassa' : 'Insufficiente';
  const it = v => (v === null || v === undefined || v === '') ? 'n.d.' : String(v).replace('.', ',');
  const segno = v => (v === null || v === undefined) ? 'n.d.' : (v > 0 ? '+' : '') + it(v);
  const durata = x => (x === null || x === undefined) ? 'n.d.' : x >= 60 ? Math.floor(x / 60) + ' h' + (Math.round(x % 60) ? ' ' + Math.round(x % 60) + ' min' : '') : Math.round(x) + ' min';
  const rows = [];
  const add = (area, voce, testo, n, nTxt) => rows.push([area, voce, testo, nTxt, affid(n), nowStr]);

  const gg = a14.actualDays;
  add('Glicemia', 'Ultimi 14 giorni', `Nel range ${it(a14.tir)}% (obiettivo sopra 70%). Sotto 70: ${it(a14.tbr)}% (obiettivo sotto 4%). Variabilità ${it(a14.cv)}% (obiettivo fino a 36%). Media stimata (GMI) ${it(a14.gmi)}%.`, gg, gg + ' giorni');
  if ((a14.slots || []).length) add('Glicemia', 'Per fascia oraria', a14.slots.map(x => `${x.l.replace(/\s.*/, '').replace(/^Pom$/, 'Pomeriggio')}: ${it(x.tir)}% nel range, ${it(x.tbr)}% sotto 70`).join(' · '), gg, gg + ' giorni');
  add('Glicemia', 'Ipoglicemie', `${a14.ipoTotali} episodi in 14 giorni; ${a14.overtreatment} seguiti da un rimbalzo sopra 180 entro 3 ore (${it(a14.reboundPct)}%).`, a14.ipoTotali, a14.ipoTotali + ' episodi');
  add('CamAPS', 'Basale media', `${it(basalRef)} U/h negli ultimi 30 giorni.`, gg, '30 giorni');

  const mealStats = buildMealStatsPayload_(pastiRows);
  ['Colazione', 'Pranzo', 'Cena', 'Spuntino'].forEach(f => {
    const x = mealStats[f];
    if (!x.n) return;
    add('Pasti', f, `${x.puliti} su ${x.n} senza picco sopra 180 né ipo (${Math.round(x.puliti / x.n * 100)}%). Picco tipico ${it(x.piccoMed)} mg/dL (${segno(x.deltaMed)}) dopo ${durata(x.ttpMed)}; sotto 140 dopo ${durata(x.rientroMed)}. Carbo tipici ${it(x.choMed)} g.`, x.n, x.n + ' pasti');
  });

  const sportStats = buildSportStatsPayload_(sportRows);
  const nomiProf = { Forza: 'Pesi', Forza_Cardio: 'Pesi con cardio', Aerobico_Z1_Z2: 'Aerobico leggero', Misto_Dislivello_Z3_Z5: 'Intenso o in salita' };
  Object.keys(nomiProf).forEach(prof => {
    const st = sportStats[prof];
    if (!st || !st.total) return;
    const g = (lbl, x) => x.n ? `${lbl} (${x.n}): variazione ${segno(x.deltaMed)}, minimo dopo ${it(x.min6hMed)}` : `${lbl}: nessuna`;
    const fuel = prof !== 'Forza' && st.choHMed !== null ? ` Carbo durante: ${it(st.choHMed)} g/h.` : '';
    add('Sport', nomiProf[prof], `${g('Con meno di 1,5 U attive', st.lowIob)}. ${g('Con 1,5 U o più', st.highIob)}.${fuel} Senza fattori di disturbo: ${st.tierA} su ${st.total}.`, st.total, st.total + ' sessioni');
  });

  const spiega = e => /^Picco/.test(e.label) ? 'pasti partiti sotto 180 e saliti sopra 180 nelle 4 ore dopo'
    : /^Pasto iniziato/.test(e.label) ? 'pasti principali iniziati con glicemia già sopra 180'
    : /^Altro bolo/.test(e.label) ? 'pasti principali seguiti da un altro bolo entro 3 ore'
    : /^Ipo tardiva/.test(e.label) ? 'pasti seguiti da glicemia sotto 70 tra 1 e 5 ore dopo'
      : /^Sport/.test(e.label) ? 'sessioni iniziate con 1,5 U o più di insulina attiva'
        : 'ipo seguite da glicemia sopra 180 entro 3 ore';
  topErrors.forEach(e => add('Errori ricorrenti', e.label.replace('>=1.5U', '≥1,5 U').replace(' (overtreatment)', ''), `${e.pct}%: ${e.count} su ${e.total} ${spiega(e)}, ultimi 30 giorni.`, e.total, e.total + ' casi'));

  detectPhysioSignals_(physioRows, pastiRows).forEach(sig => add('Segnali', String(sig.key).replace(/_/g, ' '), sig.text, sig.n, sig.n + ' casi'));

  rewriteSheetRows_(sh, headers, rows);
  sh.setColumnWidth(1, 130); sh.setColumnWidth(2, 170); sh.setColumnWidth(3, 640); sh.setColumnWidths(4, 3, 115);
  sh.getRange(1, 1, Math.max(2, rows.length + 1), 6).setWrap(true).setVerticalAlignment('middle');
}

function detectPhysioSignals_(physioRows, pastiRows) {
  const out = [];
  const valid = physioRows.filter(r => toNum_(r.Basale_Media_24h, null) !== null);

  // 1. Segnale età cannula (Giorni_Set >= 3 vs <= 2)
  const gEarly = valid.filter(r => toNum_(r.Giorni_Set, null) !== null && toNum_(r.Giorni_Set) <= 2.5).map(r => toNum_(r.Basale_Media_24h));
  const gLate = valid.filter(r => toNum_(r.Giorni_Set, null) !== null && toNum_(r.Giorni_Set) > 2.5).map(r => toNum_(r.Basale_Media_24h));
  if (gEarly.length >= 6 && gLate.length >= 6) {
    const mE = avg_(gEarly), mL = avg_(gLate);
    const diffPct = Math.round(((mL - mE) / mE) * 100);
    if (Math.abs(diffPct) >= 12) {
      out.push({
        key: 'Cannula_Eta_Basale',
        text: `Set >2.5gg (n=${gLate.length}) vs <=2.5gg (n=${gEarly.length}): basale ${diffPct > 0 ? '+' : ''}${diffPct}% (${round2_(mL)} vs ${round2_(mE)} U/h)`,
        n: gEarly.length + gLate.length
      });
    }
  }

  // 2. Segnale sonno (<6.5h vs >=7h) su basale 24h
  const sShort = valid.filter(r => toNum_(r.Sonno_h, null) !== null && toNum_(r.Sonno_h) < 6.5).map(r => toNum_(r.Basale_Media_24h));
  const sGood = valid.filter(r => toNum_(r.Sonno_h, null) !== null && toNum_(r.Sonno_h) >= 7.0).map(r => toNum_(r.Basale_Media_24h));
  if (sShort.length >= 6 && sGood.length >= 6) {
    const mS = avg_(sShort), mG = avg_(sGood);
    const diffPct = Math.round(((mS - mG) / mG) * 100);
    if (Math.abs(diffPct) >= 12) {
      out.push({
        key: 'Sonno_Basale',
        text: `Sonno <6.5h (n=${sShort.length}) vs >=7h (n=${sGood.length}): basale ${diffPct > 0 ? '+' : ''}${diffPct}% (${round2_(mS)} vs ${round2_(mG)} U/h)`,
        n: sShort.length + sGood.length
      });
    }
  }

  // 3. Segnale Time_to_Peak su colazione/pranzo/cena (picco precoce <=75m vs tardivo >=150m)
  const ttps = pastiRows.filter(p => p.Fascia !== 'Correzione_Ipo' && toNum_(p.Time_to_Peak_min, null) !== null);
  if (ttps.length >= 15) {
    const earlyPk = ttps.filter(p => toNum_(p.Time_to_Peak_min) <= 75).length;
    const latePk = ttps.filter(p => toNum_(p.Time_to_Peak_min) >= 150).length;
    const pctEarly = Math.round((earlyPk / ttps.length) * 100);
    const pctLate = Math.round((latePk / ttps.length) * 100);
    if (pctEarly >= 35 || pctLate >= 35) {
      out.push({
        key: 'Dinamica_Picco_Pasti',
        text: `Picchi <=75m: ${pctEarly}% (${earlyPk}/${ttps.length}) · Picchi >=150m (code/grassi): ${pctLate}% (${latePk}/${ttps.length})`,
        n: ttps.length
      });
    }
  }

  return out;
}

function buildSportStatsPayload_(sportRows) {
  const out = {};
  ['Forza', 'Forza_Cardio', 'Aerobico_Z1_Z2', 'Misto_Dislivello_Z3_Z5'].forEach(prof => {
    const valid = sportRows.filter(s => s.Profilo_Fisiologico === prof && !inViaggio_(parseDateMs_(s.Data_Ora)) && s.Tier_Dato !== 'Senza_CGM' && toNum_(s.Delta_Durante, null) !== null);
    const tierA = valid.filter(s => s.Tier_Dato === 'Dato_Affidabile');
    const low = valid.filter(s => toNum_(s.IOB_Pre, null) !== null && toNum_(s.IOB_Pre, 0) < 1.5);
    const high = valid.filter(s => toNum_(s.IOB_Pre, 0) >= 1.5);
    const summarize = grp => ({
      n: grp.length,
      deltaMed: median_(grp.map(x => toNum_(x.Delta_Durante, null))),
      min6hMed: median_(grp.map(x => toNum_(x.Min_Post_Attribuibile, toNum_(x.BG_Min_Post_6h, null)))),
      insMed: median_(grp.map(x => toNum_(x.Insulina_Durante_U, null)))
    });
    out[prof] = {
      total: valid.length,
      tierA: tierA.length,
      tierAStats: summarize(tierA),
      lowIob: summarize(low),
      highIob: summarize(high),
      choHMed: median_(valid.map(x => toNum_(x.CHO_h, null))),
      choTotMed: median_(valid.map(x => toNum_(x.CHO_tot, null)))
    };
  });
  return out;
}

function buildMealStatsPayload_(pastiRows) {
  const out = {};
  const da30 = Date.now() - 30 * 86400000;
  ['Colazione', 'Pranzo', 'Cena', 'Spuntino'].forEach(f => {
    const valid = pastiRows.filter(p => p.Fascia === f && parseDateMs_(p.Data_Ora) >= da30 && p.Esito !== 'No_CGM' && p.Esito !== 'In_Corso' && !/CGM_Parziale/.test(String(p.Confondenti)) && toNum_(p.BG_Picco, null) !== null);
    const puliti = valid.filter(p => p.Esito === 'Pulito').length;
    const picchi = valid.map(p => toNum_(p.BG_Picco, null));
    const ttps = valid.map(p => toNum_(p.Time_to_Peak_min, null));
    const deltas = valid.map(p => {
      const pre = toNum_(p.BG_Pre, null), pk = toNum_(p.BG_Picco, null);
      return (pre !== null && pk !== null) ? pk - pre : null;
    });
    const rientri = valid.map(p => p.Tempo_Rientro_140_min === '>240' ? 240 : toNum_(p.Tempo_Rientro_140_min, null));
    const chos = valid.map(p => toNum_(p.CHO_g, null));
    out[f] = {
      n: valid.length,
      puliti: puliti,
      piccoMed: median_(picchi),
      ttpMed: median_(ttps),
      deltaMed: median_(deltas),
      rientroMed: median_(rientri),
      choMed: median_(chos)
    };
  });
  return out;
}

// ============================================================================
// HUD_CACHE & UTILITIES
// ============================================================================
function buildCGM24h_(sgvs, nowMs) {
  const start = nowMs - 24 * 3600000;
  const pts = sgvs.filter(p => p.t >= start);
  const sampled = [];
  for (let i = 0; i < pts.length; i++) {
    if (!sampled.length || (pts[i].t - sampled[sampled.length - 1].t) >= 4.5 * 60000 || i === pts.length - 1) {
      sampled.push({ t: pts[i].t, v: pts[i].v });
    }
  }
  return sampled;
}

// Regole di servizio (assistente, dati, automazioni): restano nel foglio ma non si mostrano nell'app
const REGOLE_INTERNE_ = /^(comunicazione|dati|tecnica|architettura)\b|automazione|dati fc|bilancio carbo/i;

function writeHudCache_(ss, intervalsSummary, analytics, cgm24h, app) {
  const lezioni = readSheetObjects_(ss.getSheetByName('Lezioni_Apprese')).filter(l => l.ID && l.Stato !== 'Superata' && !REGOLE_INTERNE_.test(String(l.Area))).map(l => ({
    ID: l.ID, Area: l.Area, Stato: l.Stato, Conferme_n: l.Conferme_n, Azione_Operativa: l.Azione_Operativa, Pattern_Osservato: l.Pattern_Osservato
  }));
  // Una cella tiene al massimo 50.000 caratteri: se l'elenco cresce si tolgono i pasti più vecchi, prima di cancellare qualcosa
  let appTxt = JSON.stringify(app || {});
  while (appTxt.length > 49000 && app.dietMeals && app.dietMeals.length) {
    app.dietMeals = app.dietMeals.slice(0, -20);
    appTxt = JSON.stringify(app);
  }
  let sh = ss.getSheetByName('HUD_CACHE');
  if (!sh) sh = ss.insertSheet('HUD_CACHE');
  sh.clearContents();
  sh.getRange(1, 1, 5, 2).setValues([
    ['HUD_INTERVALS', JSON.stringify(intervalsSummary || {})],
    ['HUD_ANALYTICS', JSON.stringify(analytics || {})],
    ['HUD_CGM24H', JSON.stringify(cgm24h || [])],
    ['HUD_APP', appTxt],
    ['HUD_LESSONS', JSON.stringify(lezioni)]
  ]);
  if (!sh.isSheetHidden()) sh.hideSheet();
}

// ============================================================================
// DASHBOARD (prima scheda del foglio, visibile a chi ha il link)
// ============================================================================
const STILE = {
  PETROLIO: '#0a6780', CHIARO: '#e6f1f4', PAGINA: '#f2f7f9', RIGA: '#f6fafb', LINEA: '#d9e4e8',
  TESTO: '#22343a', GRIGIO: '#5d7078', ROSSO: '#b3261e', VERDE: '#1e7d46', GIALLO: '#e0a100',
  TITOLI: 'Montserrat', CORPO: 'Roboto', LAYOUT: '4', LISTE: 46, MARGINE: 250
};

// Info_Progetto: riscritto solo quando cambia la versione del testo
const INFO_PROGETTO_ = [["T","GlucoAI — come funziona, metodo e prossimi passi"],["U","Sistema personale che raccoglie e analizza da solo glicemia, insulina, pasti, sport e recupero (versione 2.8, dicembre 2026)"],["B"],["S","1. COS'È"],["R","Cosa fa","Ogni 15 minuti uno script (Google Apps Script) scarica i dati del sensore e del microinfusore (Nightscout e CamAPS FX tramite Glooko), gli allenamenti e il recupero (Intervals.icu e Garmin), e li trasforma in tabelle, grafici e regole."],["R","Dove si vede","In questo foglio (scheda Dashboard), nell'app web GlucoAI 360° (link pubblico, sempre aggiornata) e in un riepilogo su Telegram la domenica sera."],["R","Cosa si inserisce a mano","Solo le eccezioni, nel foglio Note_Coda: carbo reali diversi da quelli inseriti, minuti di pre-bolo, cambio set con il sito, alcol, malattia, stress. Tutto il resto è automatico."],["R","Avvisi","Messaggio Telegram se la glicemia resta sopra 200 per 2 ore senza scendere, senza pasti recenti e con la basale molto sopra la media: possibile problema del set."],["B"],["S","2. PERCHÉ"],["R","Obiettivo","Capire perché arrivano i picchi dopo i pasti, le ipoglicemie tardive e le oscillazioni durante e dopo lo sport, invece di guardare solo le medie dei report standard."],["R","Meno fatica mentale","Trasformare i dati in poche regole pratiche, verificate sui propri numeri."],["R","Esempio concreto","Dopo 2–3 giorni il set può assorbire peggio: CamAPS alza la basale senza avvisare e la glicemia resta alta. Il sistema tiene conto dell'età del set, confronta la basale con la media e manda l'avviso."],["B"],["S","3. METODO (N-OF-1)"],["R","Premessa","I dati osservati mostrano associazioni, non cause. Per avvicinarsi alle cause il sistema usa quattro accorgimenti."],["R","Separare i fattori di disturbo","Ogni pasto e ogni sessione di sport viene valutato da solo: si segnalano pasti ravvicinati, sport dopo il pasto, partenza bassa o alta, insulina attiva. Dopo lo sport il minimo viene misurato solo fino al bolo successivo, così un pasto preso dopo non rovina un'uscita pulita."],["R","Ordine nel tempo","Si guarda cosa c'era prima dell'evento e cosa succede dopo: insulina attiva prima dello sport e calo successivo; sonno, HRV, battito a riposo e carico, confrontati con la glicemia dello stesso giorno."],["R","Verifica sul campo","Ogni regola nasce come Ipotesi, si prova cambiando una sola cosa e diventa Validata solo con almeno 5 casi puliti, di cui almeno 4 riusciti (foglio Lezioni_Apprese)."],["R","Qualità dei dati","I giorni coperti dal sensore per meno del 50% sono esclusi. Lo stesso pasto inserito due volte (bolo interrotto e ripetuto) conta una volta. Se l'insulina non è ancora arrivata da Glooko il dato è \"In attesa\", mai zero."],["B"],["S","4. I FOGLI"],["H","Foglio","A cosa serve","Aggiornamento"],["R","Dashboard","Quadro del momento: glicemia, ipoglicemie, età del set, grafici delle 24 ore e dei 14 giorni, ipo della sera, test in corso, note aperte.","Automatico, ogni 15 min"],["R","AI_MEMORY","Riassunto in parole semplici dei numeri chiave (glicemia per fascia, pasti, sport, errori ricorrenti). È la sintesi che legge l'assistente AI.","Automatico, ogni 15 min"],["R","Pasti","Ogni pasto con carbo, bolo, picco, tempo al picco, rientro sotto 140, ipo tardiva ed esito.","Automatico, ogni 15 min"],["R","Sport","Ogni sessione con insulina attiva prima, variazione durante, minimo dopo (solo la parte dovuta allo sport), carbo per correggere e carbo per alimentare lo sforzo.","Automatico, ogni 15 min"],["R","Daily_Physio","Una riga al giorno: sonno, carico, HRV, battito a riposo, età del set, basale, tempo nel range.","Automatico, ogni 15 min"],["R","Check_14gg","Storico dei controlli sui 14 giorni: range, ipo, variabilità, punteggio.","Automatico, ogni 15 min"],["R","Lezioni_Apprese","Le regole pratiche con stato (Ipotesi, In test, Attiva, Validata), evidenza e numero di conferme.","Revisione periodica"],["R","Sfide_e_Soluzioni","Riassunto per la visita. Le strategie in prova stanno solo in Lezioni_Apprese.","Solo prima delle visite"],["R","Controllo_Dati","Elenco dei dati sospetti da controllare prima di usarli nelle analisi.","Automatico, formule"],["R","Prontuario, Pasto, Impostazioni","Alimenti e carbo, calcolo dei carbo di un pasto, valori della pompa. Le strategie stanno in Lezioni_Apprese.","A mano"],["R","Note_Coda","Unico punto per inserire le eccezioni: si agganciano da sole al pasto o allo sport entro 90 minuti.","A mano, solo eccezioni"],["B"],["S","5. DOVE STA ANDANDO"],["R","Già fatto (dicembre 2026)","App web pubblica con schede Live, Glicemia, Salute, Sport e Regole; indice di recupero da HRV, battito, sonno e carico; confronto tra sonno, sport e glicemia; riepilogo Telegram settimanale; avviso per il set; esclusione dei giorni poco coperti e dei doppioni; minimo dopo lo sport limitato alla parte dovuta allo sport."],["R","Prossime 2–4 settimane","Registrare sempre minuti di pre-bolo e carbo reali, per verificare la regola sul pre-bolo; curva insulina/carbo per taglia del pasto (sotto 40 g, 40–70 g, oltre 70 g) sui soli pasti isolati; sezione dedicata alla sera (ipo serali e boli ravvicinati); note inserite dal telefono con un messaggio, senza aprire il foglio."],["R","1–3 mesi","Primo confronto affidabile tra recupero (sonno, HRV, carico) e sensibilità all'insulina, quando ci saranno abbastanza giorni; resoconto mensile in PDF da portare al diabetologo; confronto prima/dopo di ogni cambio di impostazioni CamAPS (rapporti, target) con gli stessi criteri."],["R","3–6 mesi","Avviso anticipato del rischio di ipo serale nei giorni di sport, con soglie ricavate dai propri dati; stima dei carbo da prendere durante corsa e salita in base a durata, intensità, insulina attiva e glicemia di partenza, confrontando le uscite simili già fatte; prontuario dei pasti abituali con la risposta glicemica tipica di ciascuno."],["R","6–12 mesi","Spostamento dello storico in un vero database se Google Fogli diventa stretto; valutazione con il diabetologo di eventuali cambi (insulina più rapida, nuove impostazioni) misurati con lo stesso metodo; versione dell'app da condividere con il centro diabetologico."],["R","Cosa non farà","Non calcola né eroga dosi da solo e non sostituisce le indicazioni del diabetologo."],["B"],["N","Documento personale di supporto per il colloquio con il diabetologo. Dati e modelli non sono un dispositivo medico."]];
function scriviInfoProgetto_(ss) {
  const VERS = '6';
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('INFO_V') === VERS) return;
  const sh = ss.getSheetByName('Info_Progetto');
  if (!sh) return;
  const R = INFO_PROGETTO_;
  if (sh.getMaxRows() < R.length) sh.insertRowsAfter(sh.getMaxRows(), R.length - sh.getMaxRows());
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).breakApart();
  sh.clear();
  if (sh.getMaxColumns() < 3) sh.insertColumnsAfter(sh.getMaxColumns(), 3 - sh.getMaxColumns());
  sh.setHiddenGridlines(true);
  sh.setColumnWidth(1, 230); sh.setColumnWidth(2, 720); sh.setColumnWidth(3, 170);
  sh.getRange(1, 1, R.length, 3).setValues(R.map(r => [r[1] || '', r[2] || '', r[3] || '']))
    .setFontFamily(STILE.CORPO).setFontSize(10).setFontColor(STILE.TESTO).setVerticalAlignment('middle').setWrap(true).setBackground('#ffffff');
  R.forEach((r, i) => {
    const n = i + 1, rg = sh.getRange(n, 1, 1, 3);
    if (r[0] === 'T') { rg.merge().setBackground(STILE.PETROLIO).setFontColor('#ffffff').setFontFamily(STILE.TITOLI).setFontSize(18).setFontWeight('bold'); sh.setRowHeight(n, 46); }
    else if (r[0] === 'U') { rg.merge().setBackground(STILE.PETROLIO).setFontColor('#ffffff'); sh.setRowHeight(n, 26); }
    else if (r[0] === 'S') { rg.merge().setBackground(STILE.CHIARO).setFontColor(STILE.PETROLIO).setFontFamily(STILE.TITOLI).setFontSize(12).setFontWeight('bold'); sh.setRowHeight(n, 30); }
    else if (r[0] === 'H') { rg.setFontWeight('bold').setFontColor(STILE.GRIGIO).setBorder(null, null, true, null, null, null, STILE.LINEA, SpreadsheetApp.BorderStyle.SOLID); }
    else if (r[0] === 'R') {
      if (!r[3]) sh.getRange(n, 2, 1, 2).merge();
      // altezza in base alla lunghezza del testo (le celle unite non si adattano da sole)
      sh.setRowHeight(n, Math.max(30, Math.ceil(String(r[2]).length / (r[3] ? 105 : 130)) * 16 + 14));
      sh.getRange(n, 1).setFontWeight('bold');
      sh.getRange(n, 3).setFontColor(STILE.GRIGIO);
      rg.setBorder(null, null, true, null, null, null, STILE.LINEA, SpreadsheetApp.BorderStyle.SOLID);
    }
    else if (r[0] === 'N') { rg.merge().setFontColor(STILE.GRIGIO).setFontStyle('italic'); }
    else sh.setRowHeight(n, 10);
  });
  props.setProperty('INFO_V', VERS);
}

function costruisciDashboard_(sh, dati) {
  sh.getCharts().forEach(c => sh.removeChart(c));
  const tutto = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  tutto.breakApart();
  sh.clear();
  if (sh.getMaxColumns() < 10) sh.insertColumnsAfter(sh.getMaxColumns(), 10 - sh.getMaxColumns());
  if (sh.getMaxColumns() > 10) sh.deleteColumns(11, sh.getMaxColumns() - 10);
  if (sh.getMaxRows() > 130) sh.deleteRows(131, sh.getMaxRows() - 130);
  sh.setHiddenGridlines(true);
  sh.setTabColor(STILE.PETROLIO);
  // Colonna A vuota come margine: il contenuto sta nelle colonne B–I, più centrato sullo schermo
  sh.setColumnWidth(1, STILE.MARGINE);
  sh.setColumnWidths(2, 8, 118);
  sh.setColumnWidth(10, STILE.MARGINE);
  sh.setRowHeights(1, 130, 21);
  sh.getRange(1, 1, 130, 10).setBackground(STILE.PAGINA).setFontFamily(STILE.CORPO).setFontSize(11)
    .setFontColor(STILE.TESTO).setVerticalAlignment('middle');
  sh.getRange(1, 1, 2, 10).setBackground(STILE.PETROLIO);
  const D = { getRange: (r, c, a, b) => sh.getRange(r, c + 1, a || 1, b || 1) };
  [1, 2, 12, 29].forEach(r => D.getRange(r, 1, 1, 8).merge().setHorizontalAlignment('center'));
  D.getRange(1, 1, 2, 9).setFontColor('#ffffff');
  D.getRange(1, 1).setFontFamily(STILE.TITOLI).setFontSize(22).setFontWeight('bold');
  sh.setRowHeight(1, 50); sh.setRowHeight(2, 28); sh.setRowHeight(3, 14); sh.setRowHeight(7, 12); sh.setRowHeight(11, 14);
  [4, 8].forEach(r => {
    for (let c = 1; c <= 7; c += 2) {
      [0, 1, 2].forEach(k => D.getRange(r + k, c, 1, 2).merge());
      D.getRange(r, c, 3, 2).setBackground('#ffffff').setHorizontalAlignment('center')
        .setBorder(null, true, null, true, false, null, STILE.PAGINA, SpreadsheetApp.BorderStyle.SOLID_THICK);
      D.getRange(r, c, 1, 2).setBorder(true, null, null, null, null, null, STILE.PETROLIO, SpreadsheetApp.BorderStyle.SOLID_THICK);
      D.getRange(r, c).setFontColor(STILE.GRIGIO).setFontSize(10);
      D.getRange(r + 1, c).setFontFamily(STILE.TITOLI).setFontSize(22).setFontWeight('bold');
      D.getRange(r + 2, c).setFontColor(STILE.GRIGIO).setFontSize(9);
    }
    sh.setRowHeight(r, 30); sh.setRowHeight(r + 1, 42); sh.setRowHeight(r + 2, 28);
  });
  [12, 29].forEach(r => {
    D.getRange(r, 1).setFontFamily(STILE.TITOLI).setFontSize(13).setFontWeight('bold').setFontColor(STILE.PETROLIO);
    sh.setRowHeight(r, 30);
  });
  const base = (tipo, rng, riga, col, w) => sh.newChart().setChartType(tipo).addRange(rng).setNumHeaders(1)
    .setPosition(riga, col + 1, 0, 2).setOption('width', w).setOption('height', 320)
    .setOption('fontName', STILE.CORPO).setOption('legend', { position: 'top' }).setOption('backgroundColor', '#ffffff');
  sh.insertChart(base(Charts.ChartType.LINE, dati.getRange('A1:D290'), 13, 1, 942)
    .setOption('colors', [STILE.PETROLIO, STILE.ROSSO, STILE.GIALLO])
    .setOption('series', { 0: { lineWidth: 3 }, 1: { lineWidth: 1 }, 2: { lineWidth: 1 } })
    .setOption('vAxis', { viewWindow: { min: 40, max: 300 }, title: 'mg/dL' })
    .setOption('hAxis', { format: 'HH:mm', slantedText: false })
    .build());
  sh.insertChart(base(Charts.ChartType.COLUMN, dati.getRange('F1:I15'), 30, 1, 586)
    .setOption('isStacked', true)
    .setOption('colors', [STILE.ROSSO, '#5aa9a0', STILE.GIALLO])
    .setOption('vAxis', { viewWindow: { min: 0, max: 100 }, title: '% del tempo' })
    .build());
  sh.insertChart(base(Charts.ChartType.COLUMN, dati.getRange('K1:L5'), 30, 6, 350)
    .setOption('colors', [STILE.ROSSO])
    .setOption('vAxis', { viewWindow: { min: 0 }, title: '% del tempo sotto 70' })
    .setOption('legend', { position: 'none' })
    .build());
}

// Ipoglicemie iniziate tra le 18 e le 24 negli ultimi 14 giorni, con bolo, pasto e sport collegati
function ipoSerali_(episodi, treatments, sportRows, nowMs, giorni) {
  const fineDati = ultimoDatoInsulina_(treatments);
  return (episodi || [])
    .filter(e => e.start >= nowMs - (giorni || 14) * 86400000 && e.end - e.start >= 12 * 60000 && Number(fmtDate_(new Date(e.start), 'H')) >= 18)
    .map(e => {
      const g = fmtDate_(new Date(e.start), 'yyyy-MM-dd');
      return {
        ms: e.start, min: e.min, pasto: e.pasto, attesa: e.start > fineDati,
        durata: Math.round((e.end - e.start) / 60000),
        boli: treatments.filter(t => t.insulin > 0 && t.ms >= e.start - 4 * 3600000 && t.ms <= e.start).length,
        sport: sportRows.filter(x => String(x.Data_Ora).slice(0, 10) === g && (parseDateMs_(x.Data_Ora) || Infinity) < e.start)
      };
    })
    .sort((a, b) => b.ms - a.ms);
}

function nomeSport_(d) {
  return ({ Run: 'corsa', WeightTraining: 'pesi', Walk: 'camminata', Hike: 'escursione', Ride: 'bici' })[d] || String(d).toLowerCase();
}

function scriviDashboard_(ss, sgvs, treatments, a14, setChanges, now, episodi, sportRows) {
  const nowMs = now.getTime();
  const f = (ms, p) => fmtDate_(new Date(ms), p || 'dd/MM HH:mm');
  const it = v => String(v).replace('.', ',');
  const pct = v => it(v) + '%';
  const corto = (t, n) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? x.slice(0, n - 1) + '…' : x; };
  const day0 = Utilities.parseDate(f(nowMs, 'yyyy-MM-dd') + ' 00:00', CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
  const oggi = filtraGiorniCoperti_(sgvs.filter(p => p.t >= day0), day0, nowMs).pts;
  const quota = fn => oggi.length ? round1_(oggi.filter(fn).length / oggi.length * 100) : null;
  const ult = sgvs.length ? sgvs[sgvs.length - 1] : null;
  const slots = a14.slots || [];
  const peggiore = slots.slice().sort((a, b) => b.tbr - a.tbr)[0];

  // 1. Dati dei grafici (foglio nascosto)
  let dati = ss.getSheetByName('DASH_DATI');
  if (!dati) { dati = ss.insertSheet('DASH_DATI', ss.getSheets().length); dati.hideSheet(); }
  const curva = new Map();
  sgvs.filter(p => p.t >= nowMs - 86400000).forEach(p => curva.set(Math.floor(p.t / 300000), p.v));
  const g1 = [['Ora', 'Glicemia', 'Limite 70', 'Limite 180']];
  for (let k = Math.floor(nowMs / 300000) - 288; k <= Math.floor(nowMs / 300000); k++) {
    g1.push([new Date(k * 300000), curva.has(k) ? curva.get(k) : '', 70, 180]);
  }
  while (g1.length < 290) g1.push(['', '', '', '']);
  const g2 = [['Giorno', 'Sotto 70', 'Nel range', 'Sopra 180']].concat((a14.dailyBars || []).slice(-14).map(d => [d.d, d.b, d.i, d.a]));
  while (g2.length < 15) g2.push(['', '', '', '']);
  const g3 = [['Fascia', 'Sotto 70']].concat(slots.map(x => [x.l.replace(/\s.*/, ''), x.tbr]));
  while (g3.length < 5) g3.push(['', '']);
  dati.getRange('A2:A290').setNumberFormat('HH:mm');
  dati.getRange('F1:F15').setNumberFormat('@');
  dati.getRange(1, 1, g1.length, 4).setValues(g1);
  dati.getRange(1, 6, 15, 4).setValues(g2);
  dati.getRange(1, 11, 5, 2).setValues(g3);
  dati.getRange('N1').setValue('Layout');

  // 2. Schede in alto
  let sh = ss.getSheetByName('Dashboard');
  const nuovo = !sh;
  if (nuovo) sh = ss.insertSheet('Dashboard', 0);
  if (nuovo || String(dati.getRange(1, 15).getValue()) !== STILE.LAYOUT) {
    costruisciDashboard_(sh, dati);
    dati.getRange(1, 15).setValue(STILE.LAYOUT);
  }
  const D = { getRange: (r, c, a, b) => sh.getRange(r, c + 1, a || 1, b || 1) };
  const scheda = (r, c, nome, valore, sotto, colore) => {
    [nome, valore, sotto || ''].forEach((x, k) => D.getRange(r + k, c).setNumberFormat('@').setValue(x));
    D.getRange(r + 1, c).setFontColor(colore || STILE.PETROLIO);
  };
  D.getRange(1, 1).setNumberFormat('@').setValue('GlucoAI');
  D.getRange(2, 1).setNumberFormat('@').setValue('Aggiornato il ' + f(nowMs, 'dd/MM/yyyy') + ' alle ' + f(nowMs, 'HH:mm') + ', poi ogni 30 minuti');
  const ls = setChanges.filter(ms => ms <= nowMs).pop();
  const ore = ls ? (nowMs - ls) / 3600000 : null;
  const oggiIn = quota(p => p.v >= 70 && p.v <= 180), oggiLow = quota(p => p.v < 70);
  scheda(4, 1, 'Glicemia', ult ? ult.v + ' mg/dL' : 'n.d.', ult ? 'Letta alle ' + f(ult.t, 'HH:mm') : '', ult && ult.v < 70 ? STILE.ROSSO : STILE.PETROLIO);
  scheda(4, 3, 'Nel range, 14 giorni', pct(a14.tir), 'Obiettivo: sopra 70%', a14.tir >= 70 ? STILE.VERDE : STILE.PETROLIO);
  scheda(4, 5, 'Sotto 70, 14 giorni', pct(a14.tbr), 'Obiettivo: sotto 4%', a14.tbr > 4 ? STILE.ROSSO : STILE.VERDE);
  scheda(4, 7, 'Età del set', ls ? (ore < 24 ? Math.round(ore) + ' ore' : it(round1_(ore / 24)) + ' giorni') : 'n.d.', ls ? 'Da cambiare entro ' + f(ls + 72 * 3600000) : '', ore > 72 ? STILE.ROSSO : STILE.PETROLIO);
  scheda(8, 1, 'Nel range oggi', oggiIn === null ? 'n.d.' : pct(oggiIn), 'Tra 70 e 180 mg/dL');
  scheda(8, 3, 'Sotto 70 oggi', oggiLow === null ? 'n.d.' : pct(oggiLow), 'Dalla mezzanotte', oggiLow > 4 ? STILE.ROSSO : STILE.PETROLIO);
  scheda(8, 5, 'Ipoglicemie, 14 giorni', String(a14.ipoTotali), a14.overtreatment + ' con rimbalzo sopra 180');
  scheda(8, 7, 'Fascia più a rischio', peggiore ? peggiore.l.replace(/\s.*/, '') : 'n.d.', peggiore ? pct(peggiore.tbr) + ' del tempo sotto 70' : '');
  D.getRange(12, 1).setValue('Ultime 24 ore');
  D.getRange(29, 1).setValue('Ultimi 14 giorni, e tempo sotto 70 per fascia oraria');

  // 3. Elenchi in basso
  const R = [];
  const sez = t => R.push(['S', t, '', '']);
  const riga = (a, b, c) => R.push(['R', a, b || '', c || '']);

  const sera = ipoSerali_(episodi, treatments, sportRows, nowMs);
  sez('Ipoglicemie della sera, ultimi 14 giorni');
  if (sera.length) {
    const noti = sera.filter(e => !e.attesa);
    riga('In sintesi', sera.length + (sera.length === 1 ? ' episodio' : ' episodi'),
      'Con 2 o più boli nelle 4 ore prima: ' + noti.filter(e => e.boli >= 2).length + ' su ' + noti.length + '. Nei giorni con sport: ' + sera.filter(e => e.sport.length).length + ' su ' + sera.length + '.');
    sera.slice(0, 8).forEach(e => {
      const p = e.attesa ? (e.pasto ? 'Pasto delle ' + f(e.pasto.ms, 'HH:mm') + ' (' + it(e.pasto.cho) + ' g, ' + it(e.pasto.u) + ' U), dati successivi in attesa' : 'Pasti e boli in attesa di Glooko')
        : e.pasto ? 'Pasto delle ' + f(e.pasto.ms, 'HH:mm') + ' (' + it(e.pasto.cho) + ' g, ' + it(e.pasto.u) + ' U), ' + e.boli + (e.boli === 1 ? ' bolo' : ' boli') + ' nelle 4 ore prima'
          : 'Nessun pasto con bolo collegato, ' + e.boli + (e.boli === 1 ? ' bolo' : ' boli') + ' nelle 4 ore prima';
      const sp = e.sport.length ? '. Sport: ' + e.sport.map(x => nomeSport_(x.Disciplina) + ' alle ' + String(x.Data_Ora).slice(11, 16)).join(', ') : '. Nessuno sport prima';
      riga(f(e.ms), 'Minimo ' + e.min + ', ' + e.durata + ' min', p + sp);
    });
  } else riga('Nessun episodio');

  sez('Test in corso');
  const lez = readSheetObjects_(ss.getSheetByName('Lezioni_Apprese')).filter(l => /^(ipotesi|in test)$/i.test(String(l.Stato).trim()));
  lez.forEach(l => riga(l.ID + ' ' + String(l.Area).replace(/_/g, ' '), l.Conferme_n + (Number(l.Conferme_n) === 1 ? ' conferma' : ' conferme'), corto(l.Azione_Operativa, 170)));
  if (!lez.length) riga('Nessun test attivo');
  sez('Note aperte');
  const note = readSheetObjects_(ss.getSheetByName('Note_Coda')).filter(n => n.Stato === 'Aperta').slice(-8);
  note.forEach(n => { const ms = parseDateMs_(n.Data_Ora); riga(isNaN(ms) ? String(n.Data_Ora) : f(ms), n.Tipo, corto(String(n.Descrizione).replace(/^\s*\[(PASTO|SPORT)\]\s*/i, ''), 170)); });
  if (!note.length) riga('Nessuna nota aperta');
  sez('Stato dei dati');
  const ui = ultimoDatoInsulina_(treatments);
  riga('Insulina e carbo', ui ? 'Fino al ' + f(ui) : 'n.d.', 'Glooko li invia a fine giornata: fino ad allora i valori risultano "In attesa".');
  riga('Giorni di sensore usati', String(a14.actualDays), (a14.giorniEsclusi || []).length ? 'Esclusi perché coperti meno del 50%: ' + a14.giorniEsclusi.map(g => g.slice(8) + '/' + g.slice(5, 7)).join(', ') : 'Nessun giorno escluso.');

  const area = D.getRange(STILE.LISTE, 1, 60, 8);
  area.breakApart();
  area.clear();
  area.setNumberFormat('@').setFontFamily(STILE.CORPO).setFontSize(10).setFontColor(STILE.TESTO).setVerticalAlignment('middle').setBackground(STILE.PAGINA);
  sh.setRowHeights(STILE.LISTE, 60, 21);
  D.getRange(STILE.LISTE, 1, R.length, 8).setValues(R.map(r => [r[1], '', r[2], '', r[3], '', '', '']));
  R.forEach((r, k) => {
    const n = STILE.LISTE + k;
    if (r[0] === 'S') {
      D.getRange(n, 1, 1, 8).merge().setFontFamily(STILE.TITOLI).setFontSize(12).setFontWeight('bold').setFontColor('#ffffff').setBackground(STILE.PETROLIO);
      sh.setRowHeight(n, 32);
    } else {
      D.getRange(n, 1, 1, 8).setBackground('#ffffff').setBorder(null, null, true, null, null, null, STILE.LINEA, SpreadsheetApp.BorderStyle.SOLID);
      D.getRange(n, 1, 1, 2).merge().setWrap(true).setFontWeight('bold');
      D.getRange(n, 3, 1, 2).merge().setWrap(true);
      D.getRange(n, 5, 1, 4).merge().setWrap(true).setFontColor(STILE.GRIGIO);
      sh.setRowHeight(n, r[3].length > 130 ? 62 : r[3].length > 65 || r[1].length > 30 ? 46 : 32);
    }
  });
}

// ============================================================================
// RIEPILOGO SETTIMANALE TELEGRAM
// ============================================================================
function inviaTelegram_(html, immagine) {
  const token = String(CONFIG.TELEGRAM_BOT_TOKEN || '').trim(), chat = String(CONFIG.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chat) return false;
  const base = 'https://api.telegram.org/bot' + token;
  if (immagine && html.length <= 1000) {
    const r = UrlFetchApp.fetch(base + '/sendPhoto', {
      method: 'post', muteHttpExceptions: true,
      payload: { chat_id: chat, caption: html, parse_mode: 'HTML', photo: immagine }
    });
    if (r.getResponseCode() === 200) return true;
  }
  const res = UrlFetchApp.fetch(base + '/sendMessage', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ chat_id: chat, text: html, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  return res.getResponseCode() === 200;
}

const GIORNI_ = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const MESI_ = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

function datiSettimana_(sgvs, a, b) {
  const c = filtraGiorniCoperti_(sgvs.filter(p => p.t >= a && p.t < b), a, b);
  if (!c.pts.length) return null;
  const q = (arr, fn) => arr.length ? round1_(arr.filter(fn).length / arr.length * 100) : 0;
  const ok = p => p.v >= 70 && p.v <= 180, giu = p => p.v < 70, su = p => p.v > 180;
  const ipo = detectRealHypos_(c.grezzi);
  const gg = {};
  c.pts.forEach(p => { (gg[p.g] = gg[p.g] || []).push(p); });
  return {
    tir: q(c.pts, ok), tbr: q(c.pts, giu), tar: q(c.pts, su),
    ipo: ipo.length, rimb: ipo.filter(h => h.rebound).length,
    fasce: ['notte', 'mattina', 'pomeriggio', 'sera'].map((n, i) => ({ n: n, tbr: q(c.pts.filter(p => Math.floor(Number(fmtDate_(new Date(p.t), 'H')) / 6) === i), giu) })),
    giorni: Object.keys(gg).sort().map(g => ({ g: g, dow: new Date(g + 'T12:00:00Z').getUTCDay(), n: Number(g.slice(8)), tir: q(gg[g], ok), tbr: q(gg[g], giu), tar: q(gg[g], su) }))
  };
}

function testoRiepilogo_(ss, w, p, sportRows, episodi, treatments, nowMs) {
  const SETT = 7 * 86400000;
  const it = v => String(v).replace('.', ',');
  const int = v => Math.round(v);
  const d1 = new Date(fmtDate_(new Date(nowMs - SETT + 86400000), 'yyyy-MM-dd') + 'T12:00:00Z'), d2 = new Date(fmtDate_(new Date(nowMs), 'yyyy-MM-dd') + 'T12:00:00Z');
  const periodo = d1.getUTCDate() + (d1.getUTCMonth() === d2.getUTCMonth() ? '' : ' ' + MESI_[d1.getUTCMonth()]) + '-' + d2.getUTCDate() + ' ' + MESI_[d2.getUTCMonth()];
  const barra = v => { const n = Math.max(0, Math.min(10, Math.round(v / 10))); return '▰'.repeat(n) + '▱'.repeat(10 - n); };

  // Frase di apertura: confronto con la settimana prima
  let apertura;
  if (!p) apertura = 'Prima settimana con dati sufficienti.';
  else {
    const su = w.tir - p.tir, giu = w.tbr - p.tbr;
    const punti = x => { const n = it(round1_(Math.abs(x))); return n + (n === '1' ? ' punto' : ' punti'); };
    if (su >= 1 && giu <= -0.5) apertura = 'Meglio della settimana prima: ' + punti(su) + ' in più nel range e ' + punti(giu) + ' in meno sotto 70.';
    else if (su <= -1 && giu >= 0.5) apertura = 'Più difficile della settimana prima: ' + punti(su) + ' in meno nel range e ' + punti(giu) + ' in più sotto 70.';
    else if (giu <= -0.5) apertura = 'Meno ipoglicemie della settimana prima: ' + punti(giu) + ' in meno sotto 70.';
    else if (giu >= 0.5) apertura = 'Più tempo in ipoglicemia della settimana prima: ' + punti(giu) + ' in più sotto 70.';
    else if (su >= 1) apertura = punti(su) + ' in più nel range rispetto alla settimana prima.';
    else if (su <= -1) apertura = punti(su) + ' in meno nel range rispetto alla settimana prima.';
    else apertura = 'In linea con la settimana prima.';
  }

  const oggiParziale = Number(fmtDate_(new Date(nowMs), 'H')) < 20 ? fmtDate_(new Date(nowMs), 'yyyy-MM-dd') : '';
  const top = w.giorni.filter(d => d.g !== oggiParziale).sort((a, b) => b.tir - a.tir)[0];
  const sp = sportRows.filter(x => { const ms = parseDateMs_(x.Data_Ora); return ms >= nowMs - SETT && ms <= nowMs; });
  const min = sp.reduce((t, x) => t + toNum_(x.Durata_min, 0), 0);
  const peg = w.fasce.slice().sort((a, b) => b.tbr - a.tbr)[0];
  const sera = ipoSerali_(episodi, treatments, sportRows, nowMs, 7).filter(e => !e.attesa);
  const vicini = sera.filter(e => e.boli >= 2).length;

  const bene = [];
  if (w.tir >= 70) bene.push('Sei sopra l\'obiettivo del 70% nel range');
  if (top) bene.push('Giorno migliore: ' + GIORNI_[top.dow] + ' ' + top.n + ', ' + int(top.tir) + '% nel range');
  if (sp.length) bene.push(sp.length + (sp.length === 1 ? ' allenamento' : ' allenamenti') + ', ' + (min >= 60 ? Math.floor(min / 60) + ' h ' : '') + (min % 60) + ' min');

  const peso = [];
  if (w.ipo) peso.push(w.ipo + (w.ipo === 1 ? ' ipoglicemia' : ' ipoglicemie') + (w.rimb ? ', ' + w.rimb + ' con risalita sopra 180' : ''));
  if (peg.tbr > 4) peso.push('Momento peggiore: ' + peg.n + ', ' + int(peg.tbr) + '% del tempo sotto 70');
  if (vicini) peso.push('Ipo serali con almeno 2 boli nelle 4 ore prima: ' + vicini + ' su ' + sera.length);
  if (w.tar > 25) peso.push(int(w.tar) + '% del tempo sopra 180');

  // Un solo obiettivo, preso dalle regole già validate da Gabriele
  const lez = {};
  readSheetObjects_(ss.getSheetByName('Lezioni_Apprese')).forEach(l => { lez[l.ID] = l.Stato; });
  let prova = 'Continua così.';
  if (w.tbr > 4 && vicini >= 1 && vicini >= sera.length / 2 && lez['L-09'] === 'Validata') prova = 'La sera, niente boli ravvicinati: almeno 2,5-3 ore tra l\'uno e l\'altro, salvo un nuovo pasto (L-09).';
  else if (w.ipo >= 3 && w.rimb / w.ipo >= 0.4 && lez['L-17'] === 'Validata') prova = 'Nelle ipo lievi a riposo: 10-15 g e 15 minuti di attesa prima di ripetere (L-17).';
  else if (w.tir < 70 && lez['L-01'] === 'Validata') prova = 'Pre-bolo di 15-20 minuti a colazione e pranzo con amidi o zuccheri, se parti sopra 100-110 (L-01).';
  else if (w.tbr > 4) prova = 'Guarda nella dashboard le ipo della fascia ' + peg.n + '.';

  const r = ['<b>La tua settimana, ' + periodo + '</b>', apertura, '',
    '<b>' + int(w.tir) + '%</b> nel range', barra(w.tir),
    'Sotto 70: <b>' + it(w.tbr) + '%</b> (obiettivo 4%)', 'Sopra 180: <b>' + it(w.tar) + '%</b>'];
  if (bene.length) r.push('', '✅ <b>È andato bene</b>', ...bene.map(x => '• ' + x));
  if (peso.length) r.push('', '⚠️ <b>Ha pesato</b>', ...peso.map(x => '• ' + x));
  r.push('', '🎯 <b>Da provare</b>', prova, '', '<a href="https://docs.google.com/spreadsheets/d/' + ss.getId() + '">Apri la dashboard</a>');
  return r.join('\n');
}

function graficoSettimana_(w) {
  const t = Charts.newDataTable()
    .addColumn(Charts.ColumnType.STRING, 'Giorno').addColumn(Charts.ColumnType.NUMBER, 'Sotto 70')
    .addColumn(Charts.ColumnType.NUMBER, 'Nel range').addColumn(Charts.ColumnType.NUMBER, 'Sopra 180');
  w.giorni.slice(-7).forEach(d => t.addRow([GIORNI_[d.dow].slice(0, 3) + ' ' + d.n, d.tbr, d.tir, d.tar]));
  return Charts.newColumnChart().setDataTable(t.build()).setStacked().setDimensions(1000, 560)
    .setColors([STILE.ROSSO, '#5aa9a0', STILE.GIALLO])
    .setOption('title', 'Come hai passato ogni giorno (% del tempo)')
    .setOption('titleTextStyle', { color: STILE.PETROLIO, fontSize: 26, bold: true })
    .setOption('legend', { position: 'bottom', textStyle: { fontSize: 20, color: STILE.TESTO } })
    .setOption('hAxis', { textStyle: { fontSize: 20, color: STILE.TESTO } })
    .setOption('vAxis', { viewWindow: { min: 0, max: 100 }, ticks: [0, 50, 100], textStyle: { fontSize: 18, color: STILE.GRIGIO }, gridlines: { color: STILE.LINEA } })
    .setOption('chartArea', { left: 70, top: 70, width: 900, height: 380 })
    .setOption('bar', { groupWidth: '68%' }).setOption('backgroundColor', '#ffffff')
    .build().getAs('image/png').setName('settimana.png');
}

function riepilogoSettimanale_(ss, sgvs, sportRows, now, subito, episodi, treatments) {
  const oggi = fmtDate_(now, 'yyyy-MM-dd');
  const domenica = new Date(oggi + 'T12:00:00Z').getUTCDay() === 0;
  if (!subito && (!domenica || Number(fmtDate_(now, 'H')) < 20)) return false;
  const props = PropertiesService.getScriptProperties();
  if (!subito && props.getProperty('ULTIMO_RIEPILOGO') === oggi) return false;
  const SETT = 7 * 86400000, n = now.getTime();
  const w = datiSettimana_(sgvs, n - SETT, n);
  if (!w) return false;
  let img = null;
  try { img = graficoSettimana_(w); } catch (err) { Logger.log('Grafico: ' + err); }
  const testo = testoRiepilogo_(ss, w, datiSettimana_(sgvs, n - 2 * SETT, n - SETT), sportRows, episodi, treatments, n);
  if (!inviaTelegram_(testo, img)) return false;
  props.setProperty('ULTIMO_RIEPILOGO', oggi);
  return true;
}

function ensureCoreSheets_(ss) {
  ['AI_MEMORY', 'Lezioni_Apprese', 'Note_Coda', 'Pasti', 'Sport', 'Check_14gg', 'Daily_Physio', 'HUD_CACHE'].forEach(name => {
    if (!ss.getSheetByName(name)) ss.insertSheet(name);
  });
}

function ensureHeaders_(sh, headers) {
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
}

function rewriteSheetRows_(sh, headers, rows) {
  const maxCols = Math.max(headers.length, sh.getLastColumn() || headers.length);
  // Prima si scrive sopra, poi si puliscono solo le righe in più: se Google ferma lo script a metà, i dati ci sono ancora
  if (!rows.length) return;
  const vecchie = sh.getLastRow() - 1;
  sh.getRange(1, 1, rows.length + 1, headers.length).setValues([headers].concat(rows));
  if (vecchie > rows.length) sh.getRange(rows.length + 2, 1, vecchie - rows.length, maxCols).clearContent();
}

function ordinaFoglioDecrescente_(sh, idColName) {
  if (!sh || sh.getLastRow() < 3) return;
  const vals = sh.getDataRange().getValues();
  const hdr = vals[0];
  const iId = hdr.indexOf(idColName);
  const iDt = hdr.indexOf('Data_Ora');
  const map = new Map();
  for (let r = 1; r < vals.length; r++) {
    const id = String(vals[r][iId] || '').trim();
    if (id) map.set(id, vals[r]);
  }
  const rows = Array.from(map.values()).sort((a, b) => (parseDateMs_(b[iDt]) || 0) - (parseDateMs_(a[iDt]) || 0));
  rewriteSheetRows_(sh, hdr, rows);
}

function readSheetObjects_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  const vals = sh.getDataRange().getValues();
  const hdr = vals[0];
  return vals.slice(1).map(r => {
    const obj = {};
    hdr.forEach((h, i) => {
      obj[h] = (r[i] instanceof Date) ? fmtDate_(r[i], 'yyyy-MM-dd HH:mm') : r[i];
    });
    return obj;
  });
}

function extractMainMealTimestamps_(treatments) {
  const carbs = treatments.filter(t => t.carbs >= 20);
  const boluses = treatments.filter(t => t.insulin > 0);
  return carbs
    .filter(c => boluses.some(b => Math.abs(b.ms - c.ms) <= 25 * 60000))
    .map(c => c.ms);
}

function findNearestSGV_(sgvs, targetMs, maxDiffMs) {
  let lo = 0, hi = sgvs.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sgvs[mid].t < targetMs) lo = mid + 1;
    else hi = mid;
  }
  let best = null, bestDiff = maxDiffMs + 1;
  [lo - 1, lo, lo + 1].forEach(idx => {
    if (idx >= 0 && idx < sgvs.length) {
      const d = Math.abs(sgvs[idx].t - targetMs);
      if (d < bestDiff) { bestDiff = d; best = sgvs[idx].v; }
    }
  });
  return best;
}

// Picco e minuti >180 nei 120 min post-sport, troncati al primo bolo (stesso criterio di Finestra_Post_min).
// Restituisce '' se la finestra e' < 30 min o se i dati CGM coprono meno di ~50%.
function calcPiccoPost2h_(sgvs, endMs, primoBoloMs) {
  let cut = endMs + 120 * 60000;
  if (primoBoloMs && primoBoloMs < cut) cut = primoBoloMs;
  const winMin = (cut - endMs) / 60000;
  const vuoto = { picco: '', min180: '', rimbalzo: false };
  if (winMin < 30) return vuoto;
  const pts = sliceSGV_(sgvs, endMs + 1, cut).filter(p => Number.isFinite(p.v));
  if (pts.length < winMin / 10) return vuoto;
  let picco = -Infinity, min180 = 0;
  for (let i = 0; i < pts.length; i++) {
    if (pts[i].v > picco) picco = pts[i].v;
    if (i > 0 && pts[i].v > 180) {
      const dt = (pts[i].t - pts[i - 1].t) / 60000;
      if (dt > 0 && dt <= 15) min180 += dt;
    }
  }
  picco = Math.round(picco);
  min180 = Math.round(min180);
  return { picco: picco, min180: min180, rimbalzo: picco > 190 || min180 >= 30 };
}

// ============================================================================
// SPORT_EVENTI_CARBO: 1 riga = 1 assunzione carbo da -60 min a +120 min attorno all'attivita'
// (post troncato al primo bolo, come Finestra_Post_min). Min_Relativo: da inizio per PRE/DURANTE, da fine per POST.
// Esito_Timing: TROPPO_TARDI se BG <80 al momento o <70 dopo 30 min; TROPPO_PRESTO_O_ECCESSO se >180 o +60 dopo 30 min.
// ============================================================================
const SPORT_EVENTI_ = [];
function eventiCarbo_(id, startMs, endMs, primoBolo, treatments, sgvs) {
  const da = startMs - 60 * 60000, a = endMs + 120 * 60000;
  const out = [];
  treatments.forEach(t => {
    if (!(Number(t.carbs) > 0) || t.ms < da || t.ms > a) return;
    if (primoBolo && t.ms >= primoBolo.ms) return;
    const fase = t.ms < startMs ? 'PRE' : (t.ms <= endMs ? 'DURANTE' : 'POST');
    const minRel = Math.round((t.ms - (fase === 'POST' ? endMs : startMs)) / 60000);
    const bolo = treatments.filter(b => b.insulin > 0 && b.eventType !== 'Temp Basal' && Math.abs(b.ms - t.ms) <= 10 * 60000)
      .reduce((s, b) => s + Number(b.insulin), 0);
    const bg = findNearestSGV_(sgvs, t.ms, 10 * 60000);
    const bg15 = findNearestSGV_(sgvs, t.ms - 15 * 60000, 10 * 60000);
    const bg30 = findNearestSGV_(sgvs, t.ms + 30 * 60000, 10 * 60000);
    const slope = (bg !== null && bg15 !== null) ? Math.round((bg - bg15) / 15 * 10) / 10 : '';
    let esito = '';
    if (bolo >= 0.3) esito = 'PASTO_BOLATO';
    else if (bg !== null && bg30 !== null) {
      if (bg < 80 || bg30 < 70) esito = 'TROPPO_TARDI';
      else if (bg30 > 180 || bg30 - bg > 60) esito = 'TROPPO_PRESTO_O_ECCESSO';
      else esito = 'CENTRATO';
    }
    out.push([id, fmtDate_(new Date(t.ms), 'yyyy-MM-dd HH:mm'), fase, minRel, Number(t.carbs), Math.round(bolo * 100) / 100,
      bg === null ? '' : bg, slope, bg30 === null ? '' : bg30, esito]);
  });
  return out;
}

function scriviSportEventiCarbo_(ss, sinceMs) {
  const headers = ['ID_Attivita', 'Ora_Carbo', 'Fase', 'Min_Relativo', 'Carbo_g', 'Bolo_U', 'BG_Al_Momento', 'Slope_15m', 'BG_Dopo_30m', 'Esito_Timing'];
  const sh = ss.getSheetByName('Sport_Eventi_Carbo') || ss.insertSheet('Sport_Eventi_Carbo');
  let vecchie = [];
  if (sh.getLastRow() >= 2) {
    vecchie = sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues()
      .filter(r => r[0] && parseDateMs_(r[1]) < sinceMs);
  }
  const righe = SPORT_EVENTI_.concat(vecchie).sort((x, y) => (parseDateMs_(y[1]) || 0) - (parseDateMs_(x[1]) || 0));
  sh.clearContents();
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  if (righe.length) sh.getRange(2, 1, righe.length, headers.length).setValues(righe);
  sh.setFrozenRows(1);
}

function sliceSGV_(sgvs, startMs, endMs) {
  if (!sgvs.length || endMs < startMs) return [];
  let lo = 0, hi = sgvs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sgvs[mid].t < startMs) lo = mid + 1;
    else hi = mid;
  }
  const out = [];
  for (let i = lo; i < sgvs.length && sgvs[i].t <= endMs; i++) out.push(sgvs[i]);
  return out;
}

// Nightscout: un secondo tentativo, poi errore. Meglio saltare un giro che riscrivere i fogli con dati mancanti
function fetchNightscout_(url, max) {
  let d = fetchJsonSafe_(url);
  if (!Array.isArray(d)) { Utilities.sleep(2000); d = fetchJsonSafe_(url); }
  if (!Array.isArray(d)) throw new Error('NIGHTSCOUT non risponde: giro saltato, i dati nel foglio non cambiano');
  if (d.length >= max) Logger.log('Nightscout: raggiunto il limite di ' + max + ' righe, possibili dati mancanti');
  return d;
}

// Più richieste insieme (4 alla volta): il giro resta lontano dal limite di 6 minuti di Google. Chi fallisce si riprova da solo
function fetchNightscoutTutti_(urls, max) {
  const out = [];
  for (let i = 0; i < urls.length; i += 4) {
    const gruppo = urls.slice(i, i + 4);
    let risposte = [];
    try { risposte = UrlFetchApp.fetchAll(gruppo.map(u => ({ url: u, muteHttpExceptions: true }))); } catch (err) { Logger.log('fetchAll: ' + err); }
    gruppo.forEach((u, k) => {
      let d = null;
      try { if (risposte[k] && risposte[k].getResponseCode() === 200) d = JSON.parse(risposte[k].getContentText()); } catch (_) {}
      if (!Array.isArray(d)) d = fetchNightscout_(u, max);
      else if (d.length >= max) Logger.log('Nightscout: raggiunto il limite di ' + max + ' righe, possibili dati mancanti');
      out.push(d);
    });
  }
  return out;
}

function fetchJsonSafe_(url, opts) {
  try {
    const res = UrlFetchApp.fetch(url, Object.assign({ muteHttpExceptions: true }, opts || {}));
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      return JSON.parse(res.getContentText());
    }
  } catch (err) {
    Logger.log('Fetch error on ' + url + ': ' + err);
  }
  return null;
}

const DATE_LETTE_ = {};
function parseDateMs_(v) {
  if (!v) return NaN;
  if (v instanceof Date) return v.getTime();
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) {
    const k = s.slice(0, 16);
    if (DATE_LETTE_[k] === undefined) DATE_LETTE_[k] = Utilities.parseDate(k, CONFIG.TZ, 'yyyy-MM-dd HH:mm').getTime();
    return DATE_LETTE_[k];
  }
  return Date.parse(s);
}

// Formattazione locale veloce: il fuso si chiede a Google una sola volta per ogni ora
const OFFSET_ = {};
function fmtDate_(d, pattern) {
  const ms = d.getTime();
  const k = Math.floor(ms / 3600000);
  if (OFFSET_[k] === undefined) {
    const z = Utilities.formatDate(d, CONFIG.TZ, 'Z');
    OFFSET_[k] = (z.charAt(0) === '-' ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(3, 5))) * 60000;
  }
  const l = new Date(ms + OFFSET_[k]);
  const p2 = n => (n < 10 ? '0' : '') + n;
  return pattern.replace(/yyyy|MM|dd|HH|mm|H|m/g, x => ({
    yyyy: l.getUTCFullYear(), MM: p2(l.getUTCMonth() + 1), dd: p2(l.getUTCDate()),
    HH: p2(l.getUTCHours()), mm: p2(l.getUTCMinutes()), H: l.getUTCHours(), m: l.getUTCMinutes()
  })[x]);
}

function toNum_(v, fallback) {
  if (v === '' || v === null || v === undefined) return fallback;
  if (typeof v === 'number') return isNaN(v) ? fallback : v;
  const n = parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? fallback : n;
}

function avg_(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function median_(arr) {
  const clean = arr.filter(v => typeof v === 'number' && !isNaN(v)).sort((a, b) => a - b);
  if (!clean.length) return null;
  const m = Math.floor(clean.length / 2);
  const val = clean.length % 2 ? clean[m] : (clean[m - 1] + clean[m]) / 2;
  return round1_(val);
}

function round1_(n) { return Math.round(n * 10) / 10; }
function round2_(n) { return Math.round(n * 100) / 100; }
function checkCannulaAlertTelegram_(ss, sgvs, treatments, pastiRows, basalRef, nowMs) {
  const token = String(CONFIG.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(CONFIG.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId || basalRef <= 0) return;

  const props = PropertiesService.getScriptProperties();
  const lastAlertMs = Number(props.getProperty('LAST_CANNULA_ALERT_MS') || '0');
  const cooldownMs = 6 * 3600000;
  if (nowMs - lastAlertMs < cooldownMs) return;

  const winStartMs = nowMs - 120 * 60000;
  const pts2h = sliceSGV_(sgvs, winStartMs, nowMs);
  if (pts2h.length < 10) return;

  const allHigh = pts2h.every(p => p.v > 200);
  const bgNow = pts2h[pts2h.length - 1].v;
  const bg2hAgo = pts2h[0].v;
  if (!allHigh || bgNow < (bg2hAgo - 15)) return;

  // Glooko arriva in blocco a fine giornata: senza basale recente l'avviso si basa sul solo CGM
  const basaleRecente = treatments.some(t =>
    t.eventType === 'Temp Basal' && t.rate !== null && t.ms + t.duration * 60000 >= winStartMs + 60 * 60000 && t.ms <= nowMs);
  const bas2h = calcInsulinDuring_(winStartMs, nowMs, treatments) / 2;
  if (basaleRecente && bas2h < basalRef * 1.7) return;

  const recentMeal = pastiRows.some(p => {
    const ms = parseDateMs_(p.Data_Ora);
    return !isNaN(ms) && ms >= (nowMs - 90 * 60000) && ms <= nowMs && toNum_(p.CHO_g, 0) >= 20;
  });
  if (recentMeal) return;

  const msg = !basaleRecente
    ? `⚠️ GlucoAI — Glicemia alta che non scende\nBG ${bgNow} mg/dL, >200 da 2h. Basale e pasti recenti non ancora disponibili: se non è un pasto, verifica set/sito.`
    : `⚠️ GlucoAI — Sospetta alterazione cannula\nBG ${bgNow} mg/dL fermo >200 da 2h · Basale ${round2_(bas2h)} U/h (rif ${basalRef}) senza pasti recenti. Verifica set/sito.`;
  try {
    UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: chatId,
        text: msg
      }),
      muteHttpExceptions: true
    });
    props.setProperty('LAST_CANNULA_ALERT_MS', String(nowMs));
  } catch (err) {
    Logger.log('Telegram error: ' + err);
  }
}
