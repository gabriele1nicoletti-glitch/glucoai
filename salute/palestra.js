// Palestra: tre sedute a rotazione e il timer del riposo. Qui non si scrive niente: la seduta si conta da sola quando il Garmin registra i pesi.
// esercizio: [nome, serie, ripetizioni da, a, riposo in secondi, 'sec' se si contano i secondi]
const SEDUTE = {
  gambe: ['Gambe', [['Squat', 4, 6, 8, 150], ['Stacco rumeno', 3, 8, 10, 120], ['Affondi bulgari, per gamba', 3, 8, 10, 90], ['Leg curl', 3, 10, 12, 75], ['Polpacci', 3, 12, 15, 60], ['Gambe alla sbarra', 3, 10, 15, 60]]],
  schiena: ['Schiena e bicipiti', [['Trazioni zavorrate', 4, 6, 8, 150], ['Rematore su panca inclinata', 3, 8, 10, 105], ['Pulley basso', 3, 10, 12, 90], ['Face pull', 3, 12, 15, 60], ['Curl con manubri', 3, 10, 12, 60], ['Captain\'s chair', 3, 12, 15, 60]]],
  spalle: ['Spalle e tricipiti', [['Military press', 4, 6, 8, 150], ['Panca inclinata con manubri', 3, 8, 10, 105], ['Alzate laterali', 4, 12, 15, 60], ['Alzate posteriori', 3, 12, 15, 60], ['Tricipiti al cavo', 3, 10, 12, 60], ['Plank', 3, 45, 60, 60, 'sec']]],
};
const bottone = (testo, cls, fa) => { const b = el('button', cls, testo); b.type = 'button'; b.onclick = fa; return b; };

// Riposo: conta anche se cambi scheda, tiene acceso lo schermo e vibra alla fine
let fineRiposo = 0, orologio = 0, schermo = null;
async function tieniAcceso() { try { if (navigator.wakeLock && !schermo && !document.hidden) { schermo = await navigator.wakeLock.request('screen'); schermo.addEventListener('release', () => { schermo = null; }); } } catch { /* non permesso: pazienza */ } }
function fermaRiposo() { clearInterval(orologio); $('#riposo').hidden = true; if (schermo) schermo.release().catch(() => {}); }
function battiti() {
  const m = Math.ceil((fineRiposo - Date.now()) / 1000);
  if (m <= 0) { fermaRiposo(); if (navigator.vibrate) navigator.vibrate([250, 120, 250]); return; }
  $('#riposo').hidden = false; $('#riposo b').textContent = minSec(m);
}
const minSec = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
function riposo(sec) { fineRiposo = Date.now() + sec * 1000; clearInterval(orologio); orologio = setInterval(battiti, 250); battiti(); tieniAcceso(); }
$('#riposo-meno').onclick = () => { fineRiposo -= 15000; battiti(); };
$('#riposo-piu').onclick = () => { fineRiposo += 15000; battiti(); };
$('#riposo-via').onclick = fermaRiposo;

const listaEsercizi = (t, meno) => el('ul', 'elenco', ...SEDUTE[t][1].map((e) => {
  const b = bottone('', 'esercizio', () => riposo(e[4]));
  b.append(el('span', '', e[0]), el('b', '', `${Math.max(2, e[1] - (meno ? 1 : 0))} × ${e[2]}–${e[3]}${e[5] ? ' s' : ''}`), el('small', '', minSec(e[4])));
  b.setAttribute('aria-label', `${e[0]}: fai partire ${minSec(e[4])} di riposo`); return el('li', '', b);
}));
function scegliSeduta(k, t) { S.scelte[k] = t; scrivi(); ridisegna(); }

disegni.palestra = (box) => {
  const k = giorno(), G = giorniPesi(), t = tipoDel(k), fatta = G[k], leggera = missione(k).tipo === 'scarico' || smonto(k), figli = [el('header', 'capo', el('h1', '', 'Palestra'))];
  figli.push(el('div', 'card sed giusta', el('div', 'r1', el('h2', '', SEDUTE[t][0]), el('span', 'st ok', fatta ? 'fatta oggi' : 'tocca a questa')), listaEsercizi(t, leggera),
    nota(`${leggera ? 'Giornata leggera: una serie in meno. ' : ''}Tocca un esercizio e parte il suo riposo. Carico: quello che ti lascia 1–2 ripetizioni di margine.`)));
  figli.push(el('div', 'card righe', ...Object.keys(SEDUTE).filter((x) => x !== t).map((x) => el('details', '', el('summary', '', el('span', 'n1', SEDUTE[x][0])), listaEsercizi(x, leggera), bottone('Oggi faccio questa', 'btn vuoto', () => { scegliSeduta(k, x); window.scrollTo(0, 0); })))));
  const l = Object.keys(G).filter((x) => G[x].fonte && x <= k).sort().reverse().slice(0, 8);
  figli.push(el('h2', 'tit', 'Sedute contate'), l.length ? el('div', 'card righe', ...l.map((x) => {
    const g = G[x], nome = g.tipo ? SEDUTE[g.tipo][0] : Object.keys(g.muscoli).map((q) => GRUPPI[q]).join(', '), testa = [el('span', 'n1', nome), el('span', 'nota', `${gm(x)}, ${g.fonte === 'mano' ? 'corretta' : `${it(g.minuti, 0)} min`}`)];
    if (!g.tipo) return el('div', 'contata r1', ...testa);
    const viste = g.fonte === 'garmin' ? `L'orologio ha visto: ${Object.entries(g.muscoli).sort((a, b) => b[1] - a[1]).map(([q, n]) => `${GRUPPI[q].toLowerCase()} ${n} serie`).join(', ')}. Se la seduta era un'altra, tocca quella giusta.` : 'Contata secondo la scheda. Se hai fatto altro, tocca quella giusta.';
    return el('details', '', el('summary', '', ...testa), nota(viste), el('div', 'chip', ...Object.keys(SEDUTE).map((q) => { const b = bottone(SEDUTE[q][0], '', () => scegliSeduta(x, q)); b.setAttribute('aria-pressed', q === g.tipo); return b; })));
  })) : el('div', 'card', el('p', '', 'Non devi scrivere niente. Quando il Garmin registra i pesi, conto la seduta da solo.')));
  box.replaceChildren(...figli);
};
