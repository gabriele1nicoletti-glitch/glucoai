// Apre e richiude i dati personali di Salute. La frase non va mai scritta in questo repository.
// node cifra.mjs apri  <file con la frase> <dati in chiaro da creare>
// node cifra.mjs chiudi <file con la frase> <dati in chiaro da leggere>
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {webcrypto as w, randomBytes} from 'node:crypto';
const qui = new URL('../personali.json', import.meta.url), [cosa, fFrase, fDati] = process.argv.slice(2), giri = 600000;
const frase = readFileSync(fFrase, 'utf8').toLowerCase().replace(/[^a-zàèéìòù]+/g, ' ').trim(), b = (x) => Buffer.from(x).toString('base64'), d = (x) => Buffer.from(x, 'base64');
async function chiave(sale, n) {
  const k = await w.subtle.importKey('raw', Buffer.from(frase), 'PBKDF2', false, ['deriveKey']);
  return w.subtle.deriveKey({name: 'PBKDF2', hash: 'SHA-256', salt: sale, iterations: n}, k, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
const c = existsSync(qui) ? JSON.parse(readFileSync(qui, 'utf8')) : null;
const aperto = c && JSON.parse(Buffer.from(await w.subtle.decrypt({name: 'AES-GCM', iv: d(c.iv)}, await chiave(d(c.sale), c.giri), d(c.dati)).catch(() => { console.error('La frase non apre personali.json: non cambio nulla.'); process.exit(1); })));
if (cosa === 'apri') { writeFileSync(fDati, JSON.stringify(aperto, null, 1)); console.log('Aperto, aggiornato il', aperto.aggiornato); }
else if (cosa === 'chiudi') {
  const f = JSON.parse(readFileSync(fDati, 'utf8')); if (f.app !== 'salute') throw new Error('Non sono dati di Salute');
  f.aggiornato = new Date().toISOString();
  const sale = c ? d(c.sale) : randomBytes(16), iv = randomBytes(12); // il sale resta lo stesso: la chiave già sul telefono continua ad andare
  const dati = await w.subtle.encrypt({name: 'AES-GCM', iv}, await chiave(sale, giri), Buffer.from(JSON.stringify(f)));
  writeFileSync(qui, JSON.stringify({v: 1, giri, sale: b(sale), iv: b(iv), dati: b(dati)}) + '\n'); console.log('Chiuso', f.aggiornato);
} else console.log('Usa: apri oppure chiudi');
