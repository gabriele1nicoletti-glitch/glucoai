# Salute

App personale da mettere sulla schermata Home: recupero, allenamento, esami, peso, pressione e visite.
Si entra con una parola o con il file personale: è una tenda contro chi passa per caso, non una serratura.
Sta nella stessa pubblicazione di GlucoAI ma è separata: icona, schermate e memoria sue.

- `index.html`, `app.css`: schermate e grafica
- `dati.js`: da dove arrivano i dati, conti, riferimenti degli esami, ogni quanto fare i controlli
- `schermo.js`: schede e disegni, missione del giorno
- `palestra.js`: sedute a rotazione, timer del riposo, sedute contate
- `cannule.js`: mappa delle cannule, giorni di riposo di ogni punto e prossimo consigliato
- `avvio.js`: moduli, file personale, aggiornamento, installazione
- `numeri-*.woff2`: Barlow Condensed (licenza OFL)
- `sw.js`: apertura senza rete. **A ogni modifica aumenta `VERSIONE`**, altrimenti il telefono tiene i file vecchi
- `d3.js`: libreria dei grafici, solo le parti usate

- `personali.json`: esami, misure, visite, turni, integratori e note, **cifrati**
- `strumenti/cifra.mjs`: apre e richiude quel file

**Mai mettere qui valori personali in chiaro, e mai la frase segreta**: questa cartella è pubblica.

## Come aggiornare i dati personali (per Claude)

Gabriele vuole che le novità di salute dette in chat arrivino nell'app da sole.

1. Prendi la frase dalla sua dashboard privata "La mia salute": database, documento `salute/app/chiave` sotto i suoi dati utente. Salvala in un file fuori dal repository.
2. `node salute/strumenti/cifra.mjs apri frase.txt dati.json`
3. Modifica `dati.json`: `esami` [{esame, giorno, valore, nota}], `misure` {giorno: {peso, sis, dia}}, `controlli` {voce: ultima data}, `turni` {giorno: M|P|N|L}, `schede` [{esame, testo, domanda}], `integratori` [{id, nome, dose, quando, giorni 0–6, mesi, perche, poi}], `spesa` [{nome, quando, cosa}], `evita` [{nome, perche}], `piani` [{nome, nota, passi: [{quando, cosa}]}] (cosa fare in una situazione, scheda Io). `cannule` {"2030-01-31T08:00": "pancia_alta_s"} (ora di Roma; un valore vuoto toglie la voce), `fermi` {punto: motivo}, `sensore` punto o ""; i punti sono in `PUNTI` di `cannule.js`, con `_d` o `_s` per il lato. Sigle degli esami e dei controlli: tabelle `ES` e `CONTROLLI` in `dati.js`.
4. `node salute/strumenti/cifra.mjs chiudi frase.txt dati.json`, poi commit di `personali.json` soltanto e push su `main`.

L'app lo scarica all'apertura. Prende solo le voci cambiate rispetto all'ultima volta: le correzioni fatte sul telefono restano. Per i soli dati non serve aumentare `VERSIONE`.

## Sport: tutto automatico
In palestra non si scrive niente. I muscoli vengono dagli esercizi riconosciuti dall'orologio (un muscolo conta da 3 serie in su, perché qualche serie la sbaglia); se mancano, dalla seduta della scheda. Il tipo di seduta, che decide la rotazione, è quello proposto quel giorno (`viste`, si fissa alla prima apertura; `autoDal` è il primo giorno del conto) o quello corretto con un tocco (`scelte`).
`SPORT.gs`, nel progetto Apps Script di GlucoAI_DB, legge ogni ora un anno di attività da Intervals e i file dell'orologio, e scrive la tab `Salute_Sport`. `doGet` aggiunge `saluteSport` alla risposta solo se la richiesta porta il codice giusto (`&sport=`): il codice sta in `accesso` dentro `personali.json` cifrato, nello script c'è solo la sua impronta. **Non togliere `accesso` da `dati.json`.**
**Correzioni dette in chat.** Quando Gabriele racconta un allenamento diverso da quello del Garmin, si corregge in `dati.json` e vince sull'orologio: `muscoli` {giorno: {gambe: 12, addome: 3}} con le serie, oppure {giorno: ["gambe"]} se non le dice; `scelte` {giorno: gambe|schiena|spalle} se era una delle tre sedute; `km` {"2026-12-19 Corsa": 6.2}. Vale per tutto il giorno. Un elenco vuoto, o 0 per i chilometri, toglie la correzione. Basta il commit di `personali.json`, senza toccare `VERSIONE`. Se invece `carica()` impara un campo nuovo, aumenta anche `CODICE` in `dati.js`: così il telefono rilegge i dati che la versione vecchia aveva ignorato.
Formato di `saluteSport` e di `storico`: `[giorno, attività, minuti, km, battito medio, titolo, minuti nelle 7 zone, serie per muscolo]`, una riga per attività.
Quando arriva `saluteSport`, l'app usa quello e ignora lo storico cifrato. `zone`: soglia e minuti nelle 7 zone di corsa per periodo, usati finché non arrivano quelli dello script.

## Cannule
Quando Gabriele dice in chat di aver cambiato la cannula, si aggiunge a `cannule` in `dati.json` e, se il foglio è scrivibile, anche a `Note_Coda` con `[CAMBIO_POMPA]`. Lui può segnarla da solo toccando il punto: resta sul telefono.
