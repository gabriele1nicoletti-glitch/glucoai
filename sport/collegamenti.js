// Dati che arrivano da soli: glicemia da Nightscout, sport da Intervals.icu.
// Con la chiave di Intervals ci sono anche percorso e battito; senza, l'elenco arriva dal foglio GlucoAI.
{
const $ = id => document.getElementById(id), P5 = 300000, GIORNI = 90;
const FOGLIO = 'https://script.google.com/macros/s/AKfycbxmbF5gsfh2SMA7RR8OEIwF68zLtNTeEX9hCkMcVv-qIVhe-mv0zeBq5DD5fyuJpYkPwQ/exec';
const NS_BASE = 'https://34.30.169.26.sslip.io', PRIMO_DATO = Date.UTC(2026, 10, 22), FINE_VIAGGIO = '2026-12-09';
const leggi = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }, scrivi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* memoria piena: si va avanti senza */ } };
const K = { ns: 'sport_nightscout', ic: 'sport_intervals', cgm: 'sport_cgm_v1', att: 'sport_attivita_v1', per: 'sport_percorsi_v1' };
const ns = () => leggi(K.ns) || NS_BASE, chiave = () => leggi(K.ic) || '';
const autoIc = () => ({ headers: { Authorization: 'Basic ' + btoa('API_KEY:' + chiave()) }, cache: 'no-store' });
// Gli orari del foglio sono di Roma, anche se il telefono è su un altro fuso
const romaMs = dt => { const u = Date.parse(String(dt).slice(0, 16).replace(' ', 'T') + ':00Z'); return 2 * u - Date.parse(new Date(u).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).replace(' ', 'T') + 'Z'); };
const quando = t => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------- glicemia ---------- */
// La prima volta si riparte dalla memoria di GlucoAI, se c'è: stesso formato, stesso indirizzo
let cgm = leggi(K.cgm) || (ns() === NS_BASE && leggi('glucoai_cgm_5min_v2')) || { da: 0, v: [] };
async function prendiGlicemia() {
  const fine = Math.floor(Date.now() / P5), inizio = Math.max(fine - GIORNI * 288, ns() === NS_BASE ? PRIMO_DATO / P5 : 0), taglia = Math.max(0, inizio - cgm.da);
  let v = cgm.v.slice(taglia), da = v.length ? cgm.da + taglia : inizio;
  for (let b = Math.max(inizio, da + v.length - 12); b <= fine; b += 2016) {
    const z = Math.min(b + 2016, fine + 1), q = `find[date][$gte]=${b * P5}&find[date][$lt]=${z * P5}&find[device][$regex]=^(?!.*(glooko|connect))&count=12000`;
    const r = await fetch(`${ns()}/api/v1/entries/sgv.csv?${encodeURI(q).replace(/\^/g, '%5E')}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('risposta ' + r.status);
    const s = {}; for (const m of (await r.text()).matchAll(/",(\d{12,}),(\d+)/g)) if (m[2] >= 39) { const x = s[Math.floor(m[1] / P5) - da] ||= [0, 0]; x[0] += +m[2]; x[1]++; }
    for (let i = b - da; i < z - da; i++) v[i] = s[i] ? Math.round(s[i][0] / s[i][1]) : 0;
    cgm = { da, v }; mostra();
  }
  scrivi(K.cgm, cgm);
}
const letture = () => { const o = []; cgm.v.forEach((x, i) => { if (x) o.push([(cgm.da + i) * P5, x]); }); return o; };

/* ---------- sport ---------- */
let att = leggi(K.att) || [], percorsi = leggi(K.per) || {};
async function daIntervals() {
  const g = t => new Date(t).toLocaleDateString('sv-SE'), r = await fetch(`https://intervals.icu/api/v1/athlete/0/activities?oldest=${g(Date.now() - GIORNI * 864e5)}&newest=${g(Date.now() + 864e5)}`, autoIc());
  if (r.status === 401 || r.status === 403) { localStorage.removeItem(K.ic); $('ic').placeholder = 'Incolla la chiave'; throw new Error('la chiave non è giusta, incollala di nuovo'); }
  if (!r.ok) throw new Error('risposta ' + r.status);
  return (await r.json()).filter(a => a.start_date && (a.elapsed_time || a.moving_time) >= 600).map(a => { const s = Date.parse(a.start_date); return { id: String(a.id), sport: nomeSport(a.type), inizio: s, fine: s + (a.elapsed_time || a.moving_time) * 1000, punti: [], ic: true }; });
}
function dalFoglio() { // stesso indirizzo dell'app GlucoAI
  return new Promise((ok, no) => {
    const n = 'sportCb_' + Date.now(), s = document.createElement('script'), via = f => x => { clearTimeout(t); s.remove(); window[n] = () => {}; f(x); }, t = setTimeout(() => via(no)(new Error('Google non risponde')), 30000);
    window[n] = via(d => Array.isArray(d?.recentSport) ? ok(d.recentSport.filter(a => a.dt >= FINE_VIAGGIO && a.dur >= 10).map(a => { const i = romaMs(a.dt); return { id: 'f' + i, sport: nomeSport(a.disc), inizio: i, fine: i + a.dur * 60000, punti: [] }; })) : no(new Error('elenco vuoto')));
    s.onerror = () => via(no)(new Error('foglio non raggiungibile')); s.src = `${FOGLIO}?callback=${n}&_t=${Date.now()}`; document.body.append(s);
  });
}
async function prendiSport() { const a = chiave() ? await daIntervals() : await dalFoglio(); att = a.sort((x, y) => y.inizio - x.inizio); scrivi(K.att, att); mostra(); }
// Percorso e battito si scaricano solo quando si apre un'attività, e restano sul telefono
async function carica(a) {
  if (!a.ic || !chiave()) return false;
  try {
    if (!percorsi[a.id]) {
      const r = await fetch(`https://intervals.icu/api/v1/activity/${encodeURIComponent(a.id)}/streams.json?types=time,latlng,heartrate`, autoIc()); if (!r.ok) return false;
      const S = Object.fromEntries((await r.json()).map(s => [s.type, s])), T = S.time?.data || [], L = S.latlng, F = S.heartrate?.data || [];
      const ll = i => !L ? [] : L.data2 ? [L.data[i], L.data2[i]] : Array.isArray(L.data?.[i]) ? L.data[i] : [], k = Math.max(1, Math.ceil(T.length / 250)), x = n => typeof n === 'number' ? +n.toFixed(5) : null;
      percorsi[a.id] = T.map((t, i) => [t, x(ll(i)[0]), x(ll(i)[1]), F[i] || null]).filter((_, i) => i % k === 0 || i === T.length - 1);
      const vivi = new Set(att.map(z => z.id)); for (const id in percorsi) if (!vivi.has(id)) delete percorsi[id];
      scrivi(K.per, percorsi);
    }
    a.punti = percorsi[a.id].map(([t, la, lo, fc]) => ({ t: a.inizio + t * 1000, la: la ?? undefined, lo: lo ?? undefined, fc: fc ?? undefined }));
    return a.punti.length > 0;
  } catch (_) { a.chiesto = false; return false; }
}

/* ---------- insieme ---------- */
function mostra() {
  const G = letture(), con = att.filter(a => fra(G, a.inizio, a.fine).length); // senza glicemia non c'è niente da mettere in relazione
  if (con.length) mettiDati({ attivita: con, glicemia: G, carica, testo: 'Aggiornato da solo, ultima glicemia ' + quando(G.at(-1)[0]) });
  if (G.length) $('statoNs').textContent = `Collegato. ${G.length.toLocaleString('it-IT')} letture, ultima ${quando(G.at(-1)[0])}.`;
  if (att.length) $('statoIc').textContent = chiave() ? `Collegato. ${att.length} attività, con percorso e battito.` : `${att.length} attività arrivate attraverso GlucoAI, senza percorso.`;
}
let inCorso = false, fatto = 0;
async function aggiorna() {
  if (inCorso || document.hidden) return; inCorso = true;
  const [g, s] = await Promise.allSettled([prendiGlicemia(), prendiSport()]);
  mostra(); const vecchi = ' Vedi gli ultimi dati salvati.';
  if (g.status === 'rejected') $('statoNs').textContent = `Nightscout non risponde (${g.reason.message}).` + (cgm.v.length ? vecchi : '');
  if (s.status === 'rejected') $('statoIc').textContent = `Sport non aggiornato: ${s.reason.message}.` + (att.length ? vecchi : '');
  fatto = Date.now(); inCorso = false;
}
$('ns').value = ns(); $('ic').placeholder = chiave() ? 'Chiave salvata' : 'Incolla la chiave';
$('fNs').onsubmit = e => { e.preventDefault(); const u = $('ns').value.trim().replace(/\/+$/, ''); if (!/^https:\/\/[^\s/]+/.test(u)) { $('statoNs').textContent = 'L\'indirizzo deve iniziare con https://'; return; } if (u !== ns()) { scrivi(K.ns, u); cgm = { da: 0, v: [] }; } aggiorna(); };
$('fIc').onsubmit = e => { e.preventDefault(); const k = $('ic').value.trim(); if (!k) return; scrivi(K.ic, k); $('ic').value = ''; $('ic').placeholder = 'Chiave salvata'; att = []; aggiorna(); };
mostra(); aggiorna();
setInterval(() => { if (Date.now() - fatto > 5 * 60000) aggiorna(); }, 60000);
document.addEventListener('visibilitychange', () => { if (Date.now() - fatto > 60000) aggiorna(); });
}
