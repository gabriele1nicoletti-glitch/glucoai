// Mappa delle cannule: dove l'hai messa, da quanto riposa ogni punto e dove conviene metterla la prossima volta.
// S.cannule: {quando: punto}. S.fermi: {punto: motivo}, zone da lasciare stare. S.sensore: punto del sensore. I dati veri stanno solo sul telefono e in personali.json cifrato.
const ORE_SET = 72, RIPOSO = 28; // ore per cannula, giorni prima di tornare sullo stesso punto
// id senza lato: nome, zona, faccia, distanza dal centro, altezza
const PUNTI = {
  pancia_alta: ['Pancia, sopra', 'pancia', 'davanti', 30, 158], pancia_lato: ['Pancia, di lato', 'pancia', 'davanti', 40, 194], pancia_bassa: ['Pancia, sotto', 'pancia', 'davanti', 27, 226],
  fianco: ['Fianco', 'fianco', 'davanti', 63, 226], coscia_alta: ['Coscia, alta', 'coscia', 'davanti', 37, 290], coscia_lato: ['Coscia, di lato', 'coscia', 'davanti', 58, 330],
  schiena: ['Schiena bassa', 'schiena', 'dietro', 32, 205], gluteo: ['Gluteo, in alto', 'gluteo', 'dietro', 38, 250], braccio: ['Braccio, dietro', 'braccio', 'dietro', 92, 138],
};
const TUTTI = Object.keys(PUNTI).flatMap((q) => [q + '_d', q + '_s']);
const parti = (id) => { const q = id.slice(0, -2); return {q, lato: id.at(-1), nome: PUNTI[q][0], zona: PUNTI[q][1], faccia: PUNTI[q][2]}; };
const FEMMINILI = ['pancia', 'coscia', 'schiena'];
const nomePunto = (id) => { const p = parti(id), [a, b] = p.nome.split(', '), l = p.lato === 'd' ? 'destr' : 'sinistr'; return `${a} ${l}${FEMMINILI.includes(p.zona) ? 'a' : 'o'}${b ? ', ' + b : ''}`; };
const msRoma = (t) => { const u = Date.parse(t + ':00Z'), r = Date.parse(new Date(u).toLocaleString('sv-SE', {timeZone: 'Europe/Rome'}).replace(' ', 'T') + 'Z'); return u - (r - u); };
const adessoRoma = (ms = Date.now()) => new Date(ms).toLocaleString('sv-SE', {timeZone: 'Europe/Rome'}).slice(0, 16).replace(' ', 'T');
// Dalla più recente. Ognuna finisce quando comincia la successiva
const cannule = conta('cannule', () => { const l = Object.entries(S.cannule).filter(([, p]) => TUTTI.includes(p)).map(([t, p]) => ({t, p, ms: msRoma(t)})).filter((x) => x.ms <= Date.now() + 60000).sort((a, b) => b.ms - a.ms); return l.map((x, i) => ({...x, fine: i ? l[i - 1].ms : null})); });
const giorniDa = (ms) => (Date.now() - ms) / 86400000;
// Da quanti giorni un punto è libero: null se non risulta mai usato
const liberoDa = (filtro) => { const x = cannule().find((c) => filtro(c.p)); return !x ? null : x.fine ? giorniDa(x.fine) : 0; };
function statoPunto(id) {
  const c = cannule()[0];
  if (c && c.p === id) return {stato: 'ora', ore: (Date.now() - c.ms) / 3600000};
  if (S.fermi[id]) return {stato: 'fermo', motivo: S.fermi[id]};
  const g = liberoDa((p) => p === id);
  return g !== null && g < RIPOSO ? {stato: 'riposo', giorni: g} : {stato: 'pronto', giorni: g};
}
// Il prossimo: pronto, lontano dal sensore, meglio se dall'altro lato e in una zona diversa. Il braccio per ultimo: da soli si fatica
function classifica() {
  const c = cannule()[0], qui = c && parti(c.p), sens = S.sensore && parti(S.sensore);
  const l = TUTTI.map((id) => {
    const p = parti(id), s = statoPunto(id), zona = liberoDa((x) => parti(x).zona === p.zona && parti(x).lato === p.lato);
    if (s.stato === 'fermo' || s.stato === 'ora' || (sens && sens.zona === p.zona && sens.lato === p.lato)) return null;
    return {id, pronto: s.stato === 'pronto', voto: Math.min(60, s.giorni ?? 60) + Math.min(30, zona ?? 30) + (qui && p.lato !== qui.lato ? 20 : 0) + (qui && p.zona !== qui.zona ? 20 : 0) - (p.zona === 'braccio' ? 25 : 0)};
  }).filter(Boolean);
  return l.sort((a, b) => b.pronto - a.pronto || b.voto - a.voto).map((x) => x.id);
}
const prossimoPunto = () => classifica()[0] ?? null;
const giornoOra = (ms) => { const d = new Date(ms), t = d.toLocaleDateString('it-IT', {weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome'}); return `${t} alle ${d.toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome'})}`; };
const durata = (ore) => ore < 1 ? 'meno di un\'ora' : ore < 48 ? `${Math.floor(ore)} ${Math.floor(ore) === 1 ? 'ora' : 'ore'}` : `${it(ore / 24)} giorni`;
const scadenzaSet = () => { const c = cannule()[0]; if (!c) return null; const ore = (Date.now() - c.ms) / 3600000; return {...c, ore, entro: c.ms + ORE_SET * 3600000, stato: ore >= ORE_SET ? 'bad' : ore >= ORE_SET - 12 ? 'warn' : 'ok'}; };

const SAGOMA = 'M160 2C162.4 2.3 171.8 1.7 175 4C178.2 6.3 179.7 11.2 180 16C180.3 20.8 176.7 29.2 177 34C177.3 38.8 177.6 42.8 182 46C186.4 49.2 196.6 51.7 204 54C211.4 56.3 221.2 57.1 228 60C234.8 62.9 241.6 66.8 246 72C250.4 77.2 253.1 84.6 255 92C256.9 99.4 257 109.3 258 118C259 126.7 259.7 137.3 261 146C262.3 154.7 263.9 163 266 172C268.1 181 271.6 192.3 274 202C276.4 211.7 279.2 223.6 281 232C282.8 240.4 283.2 247.5 285 254C286.8 260.5 290.5 266.2 292 272C293.5 277.8 295 285.2 294 290C293 294.8 288.9 301 286 302C283.1 303 278.4 300.2 276 296C273.6 291.8 272.3 282.5 271 276C269.7 269.5 270.1 264.4 268 256C265.9 247.6 261.2 234.3 258 224C254.8 213.7 250.7 201.4 248 192C245.3 182.6 243.3 175 241 166C238.7 157 236.1 144.7 234 136C231.9 127.3 229.3 113.3 228 112C226.7 110.7 226.8 121.5 226 128C225.2 134.5 224.5 144.3 223 152C221.5 159.7 218.5 168.6 217 176C215.5 183.4 213.8 190.9 214 198C214.2 205.1 216.1 212.6 218 220C219.9 227.4 223.7 235.6 226 244C228.3 252.4 230.5 262.3 232 272C233.5 281.7 235 293.4 235 304C235 314.6 233.8 327 232 338C230.2 349 226.4 362 224 372C221.6 382 218.6 390.3 217 400C215.4 409.7 214.5 426.8 214 432L180 432C180.5 427.5 183 413.7 183 404C183 394.3 181.5 383 180 372C178.5 361 175.9 347 174 336C172.1 325 169.8 312.4 168 304C166.2 295.6 164.3 288.2 163 284C161.7 279.8 160.5 279 160 278C159.5 279 158.3 279.8 157 284C155.7 288.2 153.8 295.6 152 304C150.2 312.4 147.9 325 146 336C144.1 347 141.5 361 140 372C138.5 383 137 394.3 137 404C137 413.7 139.5 427.5 140 432L106 432C105.5 426.8 104.6 409.7 103 400C101.4 390.3 98.4 382 96 372C93.6 362 89.8 349 88 338C86.2 327 85 314.6 85 304C85 293.4 86.5 281.7 88 272C89.5 262.3 91.7 252.4 94 244C96.3 235.6 100.1 227.4 102 220C103.9 212.6 105.8 205.1 106 198C106.2 190.9 104.5 183.4 103 176C101.5 168.6 98.5 159.7 97 152C95.5 144.3 94.8 134.5 94 128C93.2 121.5 93.3 110.7 92 112C90.7 113.3 88.1 127.3 86 136C83.9 144.7 81.3 157 79 166C76.7 175 74.7 182.6 72 192C69.3 201.4 65.2 213.7 62 224C58.8 234.3 54.1 247.6 52 256C49.9 264.4 50.3 269.5 49 276C47.7 282.5 46.4 291.8 44 296C41.6 300.2 36.9 303 34 302C31.1 301 27 294.8 26 290C25 285.2 26.5 277.8 28 272C29.5 266.2 33.2 260.5 35 254C36.8 247.5 37.2 240.4 39 232C40.8 223.6 43.6 211.7 46 202C48.4 192.3 51.9 181 54 172C56.1 163 57.7 154.7 59 146C60.3 137.3 61 126.7 62 118C63 109.3 63.1 99.4 65 92C66.9 84.6 69.6 77.2 74 72C78.4 66.8 85.2 62.9 92 60C98.8 57.1 108.6 56.3 116 54C123.4 51.7 133.6 49.2 138 46C142.4 42.8 142.7 38.8 143 34C143.3 29.2 139.7 20.8 140 16C140.3 11.2 141.8 6.3 145 4C148.2 1.7 157.6 2.3 160 2Z';
const LINEE = {
  davanti: 'M160 62V118M112 100Q134 122 160 114Q186 122 208 100M160 130V180M112 252Q134 276 157 284M208 252Q186 276 163 284M138 62Q124 58 100 64M182 62Q196 58 220 64',
  dietro: 'M160 50V226M118 82Q128 118 148 122M202 82Q192 118 172 122M160 228V280M106 262Q112 292 134 292Q152 292 160 280Q168 292 186 292Q208 292 214 262M128 222Q144 232 160 228Q176 232 192 222',
};
let faccia = '', scelto = '';
function scegliPunto(id) { scelto = id; disegni.cannule($('#cannule')); }
const legenda = (cls, testo) => el('span', '', el('i', cls), testo);

function corpo(prossimo) {
  const s = d3.create('svg').attr('viewBox', '0 0 320 432').attr('role', 'group').attr('aria-label', `Corpo visto da ${faccia}`), davanti = faccia === 'davanti';
  const f = s.append('defs').append('linearGradient').attr('id', 'sfuma').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  for (const [o, c] of [['0%', '#000'], ['11%', '#fff'], ['74%', '#fff']]) f.append('stop').attr('offset', o).attr('stop-color', c); f.append('stop').attr('offset', '100%').attr('stop-color', '#000');
  s.select('defs').append('mask').attr('id', 'taglio').append('rect').attr('width', 320).attr('height', 432).attr('fill', 'url(#sfuma)');
  const g = s.append('g').attr('mask', 'url(#taglio)');
  g.append('path').attr('class', 'sagoma').attr('d', SAGOMA); g.append('path').attr('class', 'pieghe').attr('d', LINEE[faccia]);
  if (davanti) g.append('ellipse').attr('class', 'pieghe').attr('cx', 160).attr('cy', 194).attr('rx', 2.6).attr('ry', 3.6);
  // Visto da davanti la tua destra è a sinistra dell'immagine, da dietro è a destra
  s.append('text').attr('class', 'lato').attr('x', 4).attr('y', 22).text(davanti ? 'destra' : 'sinistra');
  s.append('text').attr('class', 'lato').attr('x', 316).attr('y', 22).attr('text-anchor', 'end').text(davanti ? 'sinistra' : 'destra');
  for (const id of TUTTI.filter((x) => parti(x).faccia === faccia)) {
    const p = parti(id), st = statoPunto(id), [, , , dx, y] = PUNTI[p.q], x = 160 + ((p.lato === 'd') === davanti ? -dx : dx), R = 13;
    const b = s.append('g').attr('class', `punto ${st.stato === 'riposo' ? 'dorme' : st.stato}${id === prossimo ? ' prossimo' : ''}${id === scelto ? ' scelto' : ''}`).attr('transform', `translate(${x} ${y})`).attr('role', 'button').attr('tabindex', 0).attr('aria-pressed', id === scelto).attr('aria-label', `${nomePunto(id)}: ${descrivi(id, prossimo)}`);
    b.append('circle').attr('class', 'tocca').attr('r', 19);
    if (id === prossimo || st.stato === 'ora') b.append('circle').attr('class', 'onda').attr('r', R);
    if (id === scelto) b.append('circle').attr('class', 'anello').attr('r', R + 5);
    b.append('circle').attr('class', 'base').attr('r', R);
    if (st.stato === 'riposo') { const C = 2 * Math.PI * R; b.append('circle').attr('class', 'arco').attr('r', R).attr('transform', 'rotate(-90)').attr('stroke-dasharray', `${C * Math.min(1, st.giorni / RIPOSO)} ${C}`); b.append('text').attr('y', 4.5).text(Math.max(1, Math.round(RIPOSO - st.giorni))); }
    if (st.stato === 'fermo') b.append('path').attr('class', 'croce').attr('d', 'M-5-5 5 5M5-5-5 5');
    if (st.stato === 'ora') b.append('path').attr('class', 'goccia').attr('d', 'M0-7C3.4-2.6 5 0 5 2.2A5 5 0 0 1-5 2.2C-5 0-3.4-2.6 0-7Z');
    if (id === prossimo) b.append('path').attr('class', 'freccia2').attr('d', 'M0-5V5M-4 1 0 5 4 1');
    if (id === S.sensore) b.append('rect').attr('class', 'sens').attr('x', 7).attr('y', -17).attr('width', 11).attr('height', 11).attr('rx', 3.5);
    b.on('click', () => scegliPunto(id)).on('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); scegliPunto(id); } });
  }
  return s.node();
}
function descrivi(id, prossimo) {
  const s = statoPunto(id), mai = s.giorni === null;
  if (s.stato === 'ora') return `la cannula è qui da ${durata(s.ore)}.`;
  if (s.stato === 'fermo') return `da lasciare stare. ${s.motivo}`;
  if (s.stato === 'riposo') { const m = Math.max(1, Math.round(RIPOSO - s.giorni)); return `riposa da ${s.giorni < 1 ? 'meno di un giorno' : Math.floor(s.giorni) === 1 ? 'un giorno' : `${Math.floor(s.giorni)} giorni`}. Pronto tra ${m === 1 ? 'un giorno' : `${m} giorni`}.`; }
  return `${id === prossimo ? 'è il prossimo consigliato' : 'pronto'}. ${mai ? 'Non risulta mai usato.' : `Libero da ${Math.floor(s.giorni)} giorni.`}`;
}
disegni.cannule = (box) => {
  const pr = prossimoPunto(), c = scadenzaSet();
  if (!TUTTI.includes(scelto)) scelto = pr || (c && c.p) || TUTTI[0];
  if (!faccia) faccia = parti(scelto).faccia;
  const figli = [el('h2', '', 'Cannule')], salva = (fa) => { const prima = JSON.stringify(S); fa(); scrivi(); scelto = ''; faccia = ''; disegni.cannule(box); daRifare.add('oggi'); esito(box.querySelector('.esito'), 'Segnata.', false, prima); };
  if (c) { const i = el('i'), t = el('span', 'barra2 ' + c.stato, i); i.style.width = Math.min(100, c.ore / ORE_SET * 100) + '%'; figli.push(el('div', 'r1', el('span', 'n1', nomePunto(c.p)), el('b', '', durata(c.ore))), t, el('p', 'st ' + c.stato, c.ore >= ORE_SET ? `Da cambiare: le 72 ore sono finite ${giornoOra(c.entro)}` : `Cambio entro ${giornoOra(c.entro)}`)); }
  figli.push(el('div', 'chip due-scelte', ...['davanti', 'dietro'].map((x) => { const b = bottone(x[0].toUpperCase() + x.slice(1), '', () => { faccia = x; if (parti(scelto).faccia !== x) scelto = classifica().find((q) => parti(q).faccia === x) || TUTTI.find((q) => parti(q).faccia === x); disegni.cannule(box); }); b.setAttribute('aria-pressed', x === faccia); return b; })));
  const mappa = el('div', 'mappa'); mappa.append(corpo(pr)); figli.push(mappa);
  figli.push(el('p', 'legmappa', legenda('ora', 'adesso'), legenda('pross', 'prossimo'), legenda('pronto', 'pronto'), legenda('dorme', 'riposa: giorni che mancano'), legenda('fermo', 'da evitare')));
  const st = statoPunto(scelto), d = descrivi(scelto, pr), info = el('div', 'scelta', el('h3', '', nomePunto(scelto)), el('p', '', d[0].toUpperCase() + d.slice(1)));
  if (scelto !== pr && pr) info.append(bottone(`Torna al consigliato: ${nomePunto(pr)[0].toLowerCase() + nomePunto(pr).slice(1)}`, 'lk', () => { faccia = parti(pr).faccia; scegliPunto(pr); }));
  if (st.stato !== 'ora') {
    if (st.stato !== 'fermo') {
      const q = el('input'); Object.assign(q, {type: 'datetime-local', value: adessoRoma(), max: adessoRoma()}); const id = scelto;
      info.append(el('label', 'quando', 'Messa il', q), bottone('L\'ho messa qui', 'btn pieno largo', () => { const t = q.value.slice(0, 16); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) || msRoma(t) > Date.now() + 60000) return esito(box.querySelector('.esito'), 'Controlla data e ora.', true); salva(() => { S.cannule[t] = id; }); }));
    }
    const id = scelto;
    info.append(el('div', 'altro', bottone(S.fermi[id] ? 'Si può usare di nuovo' : 'Da evitare', 'lk', () => { if (S.fermi[id]) delete S.fermi[id]; else S.fermi[id] = 'L\'hai tolto tu.'; scrivi(); if (S.fermi[id]) scelto = ''; disegni.cannule(box); daRifare.add('oggi'); }),
      bottone(S.sensore === id ? 'Il sensore non è più qui' : 'Qui ho il sensore', 'lk', () => { S.sensore = S.sensore === id ? '' : id; scrivi(); disegni.cannule(box); daRifare.add('oggi'); })));
  }
  const p = el('p', 'esito'); p.hidden = true; p.setAttribute('role', 'status'); info.append(p); figli.push(info);
  // Com'è andata con ogni cannula: media dei giorni in cui a mezzogiorno era quella
  const l = cannule().slice(0, 8);
  if (l.length) figli.push(el('details', '', el('summary', '', 'Le ultime'), el('ul', 'righe', ...l.map((x) => {
    const fine = x.fine ?? Date.now(), g = Object.keys(S.tir).filter((k) => { const m = msRoma(k + 'T12:00'); return m >= x.ms && m <= fine && k < giorno(); }), tir = media(g.map((k) => S.tir[k].i));
    return el('li', '', el('div', 'r1', el('span', 'n1', nomePunto(x.p)), el('b', '', x.fine ? durata((fine - x.ms) / 3600000) : 'adesso')), nota(`Dal ${gma(x.t)}${tir === null ? '' : `, ${it(tir, 0)}% nel range`}`));
  })), nota('La percentuale dipende anche da cibo e sport: con pochi cambi è solo un indizio.')));
  figli.push(nota(`Un punto torna pronto dopo ${RIPOSO} giorni, come chiedono le regole FITTER per le iniezioni. Pelle arrossata, dura o gonfia: scegline un altro.`));
  box.replaceChildren(...figli);
};
// Riga nella scheda Oggi
disegni.cannulaoggi = (box) => {
  const c = scadenzaSet(), pr = prossimoPunto(); box.hidden = !c; if (!c) return;
  const b = el('button', 'tutta', el('span', '', el('span', 'n1', 'Cannula'), el('small', 'nota', c.ore >= ORE_SET - 12 && pr ? `Prossima: ${nomePunto(pr)[0].toLowerCase() + nomePunto(pr).slice(1)}` : `${nomePunto(c.p)}, da ${durata(c.ore)}`)), el('span', 'st ' + c.stato, c.ore >= ORE_SET ? 'da cambiare' : `cambio tra ${durata(ORE_SET - c.ore)}`)); b.type = 'button';
  b.onclick = () => vai('misure', 'cannule'); box.replaceChildren(b);
};
