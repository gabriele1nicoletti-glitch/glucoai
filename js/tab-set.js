// Il set di infusione, in Live (nell'app: Adesso). Qui non si scrive niente:
// QUANDO: il microinfusore registra il cambio del serbatoio, che arriva da Glooko e Nightscout entro circa mezz'ora.
// DOVE: le note [CAMBIO_POMPA] del foglio, che Claude scrive quando glielo dici. Solo nell'app: servono SET_NOTE e SET_EVITA.
const SET_ORE = 72, SET_RIPOSO = 28, SET_H = 3600000, SET_KEY = 'glucoai_set_v1'; // ore per set, giorni prima di tornare sullo stesso punto
const SET_VICINI = 5 * SET_H; // una nota e un cambio entro 5 ore sono lo stesso set
const setNote = typeof SET_NOTE === 'string' ? SET_NOTE : '';
const setDati = Object.assign({ cambi: [], siti: [], mano: [], solo: [], evita: typeof SET_EVITA === 'object' ? { ...SET_EVITA } : {}, sensore: '' }, leggiMemoria(SET_KEY));
const setSalva = () => scriviMemoria(SET_KEY, setDati);

// id senza lato: nome, zona, faccia, distanza dal centro, altezza
const SET_PUNTI = {
  pancia_alta: ['Pancia, sopra', 'pancia', 'davanti', 30, 158], pancia_lato: ['Pancia, di lato', 'pancia', 'davanti', 40, 194], pancia_bassa: ['Pancia, sotto', 'pancia', 'davanti', 27, 226],
  fianco: ['Fianco', 'fianco', 'davanti', 63, 226], coscia_alta: ['Coscia, alta', 'coscia', 'davanti', 37, 290], coscia_lato: ['Coscia, di lato', 'coscia', 'davanti', 58, 330],
  schiena: ['Schiena bassa', 'schiena', 'dietro', 32, 205], gluteo: ['Gluteo, in alto', 'gluteo', 'dietro', 38, 250], braccio: ['Braccio, dietro', 'braccio', 'dietro', 92, 138]
};
const SET_TUTTI = Object.keys(SET_PUNTI).flatMap(q => [q + '_d', q + '_s']);
const setParti = id => { const q = id.slice(0, -2), p = SET_PUNTI[q]; return { q, lato: id.slice(-1), nome: p[0], zona: p[1], faccia: p[2], dx: p[3], y: p[4] }; };
const setNome = id => { const p = setParti(id), [a, b] = p.nome.split(', '), f = ['pancia', 'coscia', 'schiena'].includes(p.zona); return `${a} ${p.lato === 'd' ? 'destr' : 'sinistr'}${f ? 'a' : 'o'}${b ? ', ' + b : ''}`; };
const setMin = t => t[0].toLowerCase() + t.slice(1);

// "sito:coscia_dx_ant_alta" diventa coscia_alta_d
function setSito(testo) {
  const s = (String(testo).match(/sito:\s*([a-z_]+)/i) || [])[1]?.toLowerCase();
  if (!s) return null;
  const lato = /(^|_)(dx|destr[ao])(_|$)/.test(s) ? 'd' : /(^|_)(sx|sinistr[ao])(_|$)/.test(s) ? 's' : null;
  const q = /pancia|addome/.test(s) ? (/alta|sopra/.test(s) ? 'pancia_alta' : /bassa|sotto/.test(s) ? 'pancia_bassa' : 'pancia_lato') : /fianco/.test(s) ? 'fianco'
    : /coscia/.test(s) ? (/lat/.test(s) ? 'coscia_lato' : 'coscia_alta') : /schiena|lomb/.test(s) ? 'schiena' : /glut/.test(s) ? 'gluteo' : /bracc/.test(s) ? 'braccio' : null;
  return lato && q ? `${q}_${lato}` : null;
}
// Il micro scrive più eventi per lo stesso cambio: quelli a meno di 3 ore contano come uno, vale l'ultimo
function setRaggruppa(tempi) {
  const out = [];
  tempi.filter(Boolean).sort((a, b) => a - b).forEach(t => { if (out.length && t - out[out.length - 1] < 3 * SET_H) out[out.length - 1] = t; else out.push(t); });
  return out;
}

let setLetto = 0, setInCorso = false;
async function caricaSet() {
  if (setInCorso || Date.now() - setLetto < 10 * 60000) return;
  setInCorso = true;
  try {
    const da = new Date(Date.now() - 90 * 24 * SET_H).toISOString();
    const r = await fetch(`${NIGHTSCOUT_URL}/api/v1/treatments.json?count=500&find[eventType][$regex]=${encodeURIComponent('^(Insulin|Site) Change$')}&find[created_at][$gte]=${da}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('risposta ' + r.status);
    setDati.cambi = setRaggruppa((await r.json()).map(e => Date.parse(e.created_at)));
    setLetto = Date.now();
  } catch (_) { /* senza rete restano i cambi già letti */ }
  if (setNote) try {
    const r = await fetch(setNote, { cache: 'no-store' }), t = await r.text();
    const l = [...t.matchAll(/"(\d{4}-\d\d-\d\d \d\d:\d\d)[^"]*","((?:[^"]|"")*CAMBIO_POMPA(?:[^"]|"")*)"/g)].map(m => ({ t: romaMs(m[1]), id: setSito(m[2]) })).filter(x => x.t);
    if (r.ok && l.length) setDati.siti = l;
  } catch (_) { /* restano i siti già letti */ }
  setSalva(); setInCorso = false; aggiorna('live');
}

// Tutti i set, dal più recente. Ognuno finisce quando comincia il successivo
function setLista() {
  const vicino = (l, t) => l.filter(x => Math.abs(x.ms - t) < SET_VICINI).sort((a, b) => Math.abs(a.ms - t) - Math.abs(b.ms - t))[0];
  const no = t => setDati.solo.some(s => Math.abs(s - t) < SET_VICINI), l = setDati.cambi.filter(t => !no(t)).map(ms => ({ ms, id: null }));
  setDati.siti.forEach(s => { const x = vicino(l, s.t); if (x) x.id = s.id || x.id; else if (!no(s.t)) l.push({ ms: s.t, id: s.id }); });
  setDati.mano.forEach(s => { const x = vicino(l, s.t); if (x) x.id = s.id; });
  l.sort((a, b) => b.ms - a.ms);
  return l.map((x, i) => ({ ...x, fine: i ? l[i - 1].ms : null }));
}

/* ---- Quale punto ---- */
const setGiorni = ms => (Date.now() - ms) / (24 * SET_H);
const setLibero = (l, f) => { const x = l.find(c => c.id && f(c.id)); return !x ? null : x.fine ? setGiorni(x.fine) : 0; };
function setStato(id, l) {
  if (l[0]?.id === id) return { stato: 'ora' };
  if (setDati.evita[id]) return { stato: 'fermo' };
  const g = setLibero(l, x => x === id);
  return { stato: g !== null && g < SET_RIPOSO ? 'riposo' : 'pronto', giorni: g };
}
// Il prossimo: riposato, lontano dal sensore, meglio dall'altro lato e in una zona diversa. Il braccio per ultimo: da soli si fatica
function setClassifica(l) {
  const qui = l[0]?.id && setParti(l[0].id), sens = setDati.sensore && setParti(setDati.sensore);
  return SET_TUTTI.map(id => {
    const p = setParti(id), s = setStato(id, l), zona = setLibero(l, x => setParti(x).zona === p.zona && setParti(x).lato === p.lato);
    if (s.stato === 'fermo' || s.stato === 'ora' || (sens && sens.zona === p.zona && sens.lato === p.lato)) return null;
    return { id, pronto: s.stato === 'pronto', voto: Math.min(60, s.giorni ?? 60) + Math.min(30, zona ?? 30) + (qui && p.lato !== qui.lato ? 20 : 0) + (qui && p.zona !== qui.zona ? 20 : 0) - (p.zona === 'braccio' ? 25 : 0) };
  }).filter(Boolean).sort((a, b) => b.pronto - a.pronto || b.voto - a.voto).map(x => x.id);
}

/* ---- Come va col passare dei giorni ---- */
function setTratto(da, a) {
  const i0 = Math.max(0, Math.ceil(da / PASSO) - storico.da), i1 = Math.ceil(a / PASSO) - storico.da, r = { n: 0, nel: 0, sopra: 0, attesi: Math.max(1, i1 - i0) };
  for (let i = i0; i < i1; i++) { const v = storico.v[i]; if (v) { r.n++; if (v > 180) r.sopra++; else if (v >= 70) r.nel++; } }
  return r;
}
// Primo giorno, secondo, terzo e oltre. Fuori i set in viaggio e i pezzi più corti di 6 ore
function setPerGiorno(l) {
  const casa = romaMs(VIAGGIO_FINO + ' 23:59'), out = [0, 1, 2].map(() => ({ set: 0, n: 0, nel: 0, sopra: 0 }));
  l.filter(x => x.ms > casa).forEach(x => out.forEach((o, g) => {
    const da = x.ms + g * 24 * SET_H, fine = x.fine ?? Date.now(), a = g < 2 ? Math.min(fine, da + 24 * SET_H) : fine;
    if (a - da < 6 * SET_H) return;
    const t = setTratto(da, a); if (t.n / t.attesi < 0.5) return;
    o.set++; o.n += t.n; o.nel += t.nel; o.sopra += t.sopra;
  }));
  return out;
}

/* ---- Disegno ---- */
const SET_SAGOMA = 'M160 2C162.4 2.3 171.8 1.7 175 4C178.2 6.3 179.7 11.2 180 16C180.3 20.8 176.7 29.2 177 34C177.3 38.8 177.6 42.8 182 46C186.4 49.2 196.6 51.7 204 54C211.4 56.3 221.2 57.1 228 60C234.8 62.9 241.6 66.8 246 72C250.4 77.2 253.1 84.6 255 92C256.9 99.4 257 109.3 258 118C259 126.7 259.7 137.3 261 146C262.3 154.7 263.9 163 266 172C268.1 181 271.6 192.3 274 202C276.4 211.7 279.2 223.6 281 232C282.8 240.4 283.2 247.5 285 254C286.8 260.5 290.5 266.2 292 272C293.5 277.8 295 285.2 294 290C293 294.8 288.9 301 286 302C283.1 303 278.4 300.2 276 296C273.6 291.8 272.3 282.5 271 276C269.7 269.5 270.1 264.4 268 256C265.9 247.6 261.2 234.3 258 224C254.8 213.7 250.7 201.4 248 192C245.3 182.6 243.3 175 241 166C238.7 157 236.1 144.7 234 136C231.9 127.3 229.3 113.3 228 112C226.7 110.7 226.8 121.5 226 128C225.2 134.5 224.5 144.3 223 152C221.5 159.7 218.5 168.6 217 176C215.5 183.4 213.8 190.9 214 198C214.2 205.1 216.1 212.6 218 220C219.9 227.4 223.7 235.6 226 244C228.3 252.4 230.5 262.3 232 272C233.5 281.7 235 293.4 235 304C235 314.6 233.8 327 232 338C230.2 349 226.4 362 224 372C221.6 382 218.6 390.3 217 400C215.4 409.7 214.5 426.8 214 432L180 432C180.5 427.5 183 413.7 183 404C183 394.3 181.5 383 180 372C178.5 361 175.9 347 174 336C172.1 325 169.8 312.4 168 304C166.2 295.6 164.3 288.2 163 284C161.7 279.8 160.5 279 160 278C159.5 279 158.3 279.8 157 284C155.7 288.2 153.8 295.6 152 304C150.2 312.4 147.9 325 146 336C144.1 347 141.5 361 140 372C138.5 383 137 394.3 137 404C137 413.7 139.5 427.5 140 432L106 432C105.5 426.8 104.6 409.7 103 400C101.4 390.3 98.4 382 96 372C93.6 362 89.8 349 88 338C86.2 327 85 314.6 85 304C85 293.4 86.5 281.7 88 272C89.5 262.3 91.7 252.4 94 244C96.3 235.6 100.1 227.4 102 220C103.9 212.6 105.8 205.1 106 198C106.2 190.9 104.5 183.4 103 176C101.5 168.6 98.5 159.7 97 152C95.5 144.3 94.8 134.5 94 128C93.2 121.5 93.3 110.7 92 112C90.7 113.3 88.1 127.3 86 136C83.9 144.7 81.3 157 79 166C76.7 175 74.7 182.6 72 192C69.3 201.4 65.2 213.7 62 224C58.8 234.3 54.1 247.6 52 256C49.9 264.4 50.3 269.5 49 276C47.7 282.5 46.4 291.8 44 296C41.6 300.2 36.9 303 34 302C31.1 301 27 294.8 26 290C25 285.2 26.5 277.8 28 272C29.5 266.2 33.2 260.5 35 254C36.8 247.5 37.2 240.4 39 232C40.8 223.6 43.6 211.7 46 202C48.4 192.3 51.9 181 54 172C56.1 163 57.7 154.7 59 146C60.3 137.3 61 126.7 62 118C63 109.3 63.1 99.4 65 92C66.9 84.6 69.6 77.2 74 72C78.4 66.8 85.2 62.9 92 60C98.8 57.1 108.6 56.3 116 54C123.4 51.7 133.6 49.2 138 46C142.4 42.8 142.7 38.8 143 34C143.3 29.2 139.7 20.8 140 16C140.3 11.2 141.8 6.3 145 4C148.2 1.7 157.6 2.3 160 2Z';
const SET_LINEE = {
  davanti: 'M160 62V118M112 100Q134 122 160 114Q186 122 208 100M160 130V180M112 252Q134 276 157 284M208 252Q186 276 163 284M138 62Q124 58 100 64M182 62Q196 58 220 64',
  dietro: 'M160 50V226M118 82Q128 118 148 122M202 82Q192 118 172 122M160 228V280M106 262Q112 292 134 292Q152 292 160 280Q168 292 186 292Q208 292 214 262M128 222Q144 232 160 228Q176 232 192 222',
};
let setAperti = {}, setFaccia = '', setScelto = '';
const setDurata = ore => ore < 1 ? 'meno di un\'ora' : ore < 48 ? `${Math.floor(ore)} ${Math.floor(ore) === 1 ? 'ora' : 'ore'}` : `${(ore / 24).toFixed(1).replace('.', ',')} giorni`;
const setQuando = ms => { const d = new Date(ms), o = { timeZone: 'Europe/Rome' }, g = x => x.toLocaleDateString('sv-SE', o), ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', ...o });
  return `${g(d) === g(new Date()) ? 'oggi' : g(d) === g(new Date(Date.now() + 24 * SET_H)) ? 'domani' : g(d) === g(new Date(Date.now() - 24 * SET_H)) ? 'ieri' : d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', ...o })} alle ${ora}`; };
function setCorpo(l, pross) {
  const davanti = setFaccia === 'davanti', R = 13, C = 2 * Math.PI * R;
  const punti = SET_TUTTI.filter(id => setParti(id).faccia === setFaccia).map(id => {
    const p = setParti(id), s = setStato(id, l), x = 160 + ((p.lato === 'd') === davanti ? -p.dx : p.dx), manca = Math.max(1, Math.round(SET_RIPOSO - (s.giorni || 0)));
    const dentro = s.stato === 'riposo' ? `<circle class="arco" r="${R}" transform="rotate(-90)" stroke-dasharray="${C * Math.min(1, s.giorni / SET_RIPOSO)} ${C}"/><text y="4.5">${manca}</text>`
      : s.stato === 'fermo' ? '<path class="croce" d="M-5-5 5 5M5-5-5 5"/>' : s.stato === 'ora' ? '<path class="goccia" d="M0-7C3.4-2.6 5 0 5 2.2A5 5 0 0 1-5 2.2C-5 0-3.4-2.6 0-7Z"/>' : id === pross ? '<path class="giu" d="M0-5V5M-4 1 0 5 4 1"/>' : '';
    return `<g class="punto ${s.stato}${id === pross ? ' pross' : ''}" data-set="punto" data-id="${id}" role="button" tabindex="0" aria-label="${setNome(id)}" transform="translate(${x} ${p.y})"><circle class="tocca" r="19"/>${id === setScelto ? `<circle class="anello" r="${R + 5}"/>` : ''}<circle class="base" r="${R}"/>${dentro}${id === setDati.sensore ? '<rect class="sens" x="7" y="-17" width="11" height="11" rx="3.5"/>' : ''}</g>`;
  }).join('');
  return `<svg viewBox="0 0 320 400" class="set-mappa" role="group" aria-label="Corpo visto da ${setFaccia}"><path class="sagoma" d="${SET_SAGOMA}"/><path class="pieghe" d="${SET_LINEE[setFaccia]}"/><text class="lato" x="4" y="22">${davanti ? 'destra' : 'sinistra'}</text><text class="lato" x="316" y="22" text-anchor="end">${davanti ? 'sinistra' : 'destra'}</text>${punti}</svg>`;
}
function setDescrivi(id, l, pross) {
  const s = setStato(id, l), g = Math.floor(s.giorni);
  if (s.stato === 'ora') return 'Il set di adesso è qui.';
  if (s.stato === 'fermo') return 'Da lasciare stare.';
  if (s.stato === 'riposo') { const m = Math.max(1, Math.round(SET_RIPOSO - s.giorni)); return `Riposa da ${g < 1 ? 'meno di un giorno' : g === 1 ? 'un giorno' : g + ' giorni'}. Pronto tra ${m === 1 ? 'un giorno' : m + ' giorni'}.`; }
  return `${id === pross ? 'È il prossimo consigliato' : 'Pronto'}. ${s.giorni === null ? 'Non risulta mai usato.' : `Libero da ${g} giorni.`}`;
}
function setMappa(l) {
  const pross = setClassifica(l)[0];
  if (!SET_TUTTI.includes(setScelto)) setScelto = pross;
  if (!setFaccia) setFaccia = setParti(setScelto).faccia;
  const s = setStato(setScelto, l), lk = (cosa, t) => `<button class="set-lk" data-set="${cosa}">${t}</button>`;
  return `<div class="set-facce">${['davanti', 'dietro'].map(x => `<button class="f-chip${x === setFaccia ? ' active' : ''}" data-set="faccia" data-id="${x}">${x === 'davanti' ? 'Davanti' : 'Dietro'}</button>`).join('')}</div>${setCorpo(l, pross)}
    <div class="set-leg"><span><i class="ora"></i>adesso</span><span><i class="pross"></i>prossimo</span><span><i></i>pronto</span><span><i class="riposo"></i>riposa, giorni che mancano</span><span><i class="fermo"></i>da evitare</span></div>
    <div class="set-scelta"><b>${setNome(setScelto)}</b><span>${setDescrivi(setScelto, l, pross)}</span>
    <div>${s.stato !== 'ora' && l.length ? lk('qui', 'Il set di adesso è qui') : ''}${s.stato !== 'ora' ? lk('evita', setDati.evita[setScelto] ? 'Si può usare di nuovo' : 'Da evitare') : ''}${lk('sensore', setDati.sensore === setScelto ? 'Il sensore non è più qui' : 'Qui ho il sensore')}</div></div>`;
}
function setAndamento(l) {
  const G = setPerGiorno(l), finiti = l.filter(x => x.fine && x.ms > romaMs(VIAGGIO_FINO + ' 23:59')), pc = (a, b) => Math.round(a / b * 100);
  const righe = G.map((g, i) => `<div class="set-g"><span>${['Primo giorno', 'Secondo', 'Dal terzo in poi'][i]}</span>${g.n ? `<div class="tir-bar-big">${barraRange(100 - pc(g.nel, g.n) - pc(g.sopra, g.n), pc(g.nel, g.n), pc(g.sopra, g.n))}</div><b>${pc(g.nel, g.n)}%</b>` : '<div class="item-sub">non ancora</div><b>--</b>'}</div>`).join('');
  const ultimi = l.slice(0, 6).map((x, i) => { const t = setTratto(x.ms, x.fine ?? Date.now()); return `<div class="set-u"><span>${ddmm(new Date(x.ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }))}${x.id ? ', ' + setMin(setNome(x.id)) : ''}</span><span>${i ? setDurata((x.fine - x.ms) / SET_H) : 'adesso'}${t.n / t.attesi >= 0.5 ? `, ${pc(t.nel, t.n)}% nel range` : ''}</span></div>`; }).join('');
  return `${storico.v.length ? `<div class="item-sub">Tempo tra 70 e 180, contando ${finiti.length + 1} set.</div>${righe}<div class="item-sub">Contano anche pasti e sport: con meno di 10 set è solo un indizio.</div>` : '<div class="item-sub">Leggo lo storico della glicemia…</div>'}
    <div class="set-ul">${ultimi}</div><button class="set-lk" data-set="solo">L'ultimo era solo il serbatoio, non il set</button>${setDati.solo.length ? '<button class="set-lk" data-set="annulla">Rimetti i cambi tolti</button>' : ''}`;
}
function renderSet() {
  const box = document.getElementById('setCard'), l = setLista(), c = l[0];
  box.style.display = c ? '' : 'none';
  if (!c) return;
  const ore = (Date.now() - c.ms) / SET_H, stato = ore >= SET_ORE ? 'bad' : ore >= SET_ORE - 12 ? 'warn' : 'ok', entro = c.ms + SET_ORE * SET_H;
  const det = (k, t, f) => `<details class="how" data-k="${k}"${setAperti[k] ? ' open' : ''}><summary>${t}</summary>${setAperti[k] ? f(l) : ''}</details>`;
  const pross = setNote && setClassifica(l)[0];
  box.innerHTML = `<div class="card-title"><span>SET DI INFUSIONE</span><span class="tag-sub">IN AUTOMATICO</span></div>
    <div class="set-su"><div><b>${setDurata(ore)}</b><span>${c.id ? setNome(c.id) : setNote ? 'Punto non segnato' : `messo ${setQuando(c.ms)}`}</span></div><div class="set-d">${ore >= SET_ORE ? 'Da cambiare' : 'Cambio entro'}<br><strong class="${stato === 'bad' ? 'c-red' : stato === 'warn' ? 'c-amber' : ''}">${ore >= SET_ORE ? `da ${setDurata(ore - SET_ORE)}` : setQuando(entro)}</strong></div></div>
    <div class="set-bar ${stato}"><i style="width:${Math.min(100, ore / SET_ORE * 100)}%"></i></div>
    ${ore >= SET_ORE ? '<div class="item-sub">Se l\'hai appena cambiato, qui arriva entro circa mezz\'ora.</div>' : ''}
    ${setNote ? det('mappa', `Prossimo: ${setMin(setNome(pross))}`, setMappa) : ''}${det('giorni', 'Come va col passare dei giorni', setAndamento)}`;
}
{
  const box = document.getElementById('setCard');
  box.addEventListener('toggle', e => { const d = e.target; if (!d.dataset?.k || d.open === !!setAperti[d.dataset.k]) return; setAperti[d.dataset.k] = d.open; if (d.open && d.dataset.k === 'giorni') caricaStorico(); renderSet(); }, true);
  const fai = e => {
    const b = e.target.closest('[data-set]'); if (!b) return;
    const c = setLista()[0], id = b.dataset.id;
    ({
      punto: () => { setScelto = id; },
      faccia: () => { setFaccia = id; if (setParti(setScelto).faccia !== id) setScelto = setClassifica(setLista()).find(x => setParti(x).faccia === id) || SET_TUTTI.find(x => setParti(x).faccia === id); },
      qui: () => { setDati.mano = setDati.mano.filter(x => Math.abs(x.t - c.ms) >= SET_VICINI).concat({ t: c.ms, id: setScelto }).slice(-40); setScelto = ''; setFaccia = ''; },
      evita: () => { if (setDati.evita[setScelto]) delete setDati.evita[setScelto]; else setDati.evita[setScelto] = 1; },
      sensore: () => { setDati.sensore = setDati.sensore === setScelto ? '' : setScelto; },
      solo: () => { setDati.solo.push(c.ms); }, annulla: () => { setDati.solo = []; }
    })[b.dataset.set]?.();
    setSalva(); renderSet();
  };
  box.addEventListener('click', fai);
  box.addEventListener('keydown', e => { if (e.target.matches('g[data-set]') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fai(e); } });
}
