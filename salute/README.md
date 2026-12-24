# Salute

App personale da mettere sulla schermata Home: recupero, allenamento, esami, peso, pressione e visite.
Si entra con una parola o con il file personale: è una tenda contro chi passa per caso, non una serratura.
Sta nella stessa pubblicazione di GlucoAI ma è separata: icona, schermate e memoria sue.

- `index.html`, `app.css`: schermate e grafica
- `dati.js`: da dove arrivano i dati, conti, riferimenti degli esami, ogni quanto fare i controlli
- `schermo.js`: schede e disegni, missione del giorno
- `palestra.js`: sedute, progressione dei carichi, timer del riposo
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
3. Modifica `dati.json`: `esami` [{esame, giorno, valore, nota}], `misure` {giorno: {peso, sis, dia}}, `controlli` {voce: ultima data}, `turni` {giorno: M|P|N|L}, `schede` [{esame, testo, domanda}], `integratori` [{id, nome, dose, quando, giorni 0–6, mesi, perche, poi}], `spesa` [{nome, quando, cosa}], `evita` [{nome, perche}]. Sigle degli esami e dei controlli: tabelle `ES` e `CONTROLLI` in `dati.js`.
4. `node salute/strumenti/cifra.mjs chiudi frase.txt dati.json`, poi commit di `personali.json` soltanto e push su `main`.

L'app lo scarica all'apertura. Prende solo le voci cambiate rispetto all'ultima volta: le correzioni fatte sul telefono restano. Per i soli dati non serve aumentare `VERSIONE`.

## Storico da Intervals.icu
`storico` nei dati cifrati: `[giorno, attività, minuti, km, battito medio, titolo]`, una riga per attività. Le attività del periodo 1/4–3/8/2026 su Intervals sono registrate due volte: qui sono scritte una volta sola.
`zone`: soglia e minuti misurati nelle 7 zone di corsa, per periodo. `muscoli`: `{giorno: [gambe, schiena, petto, spalle, braccia, addome]}`. `km`: chilometri di una seduta, con la data e l'ora di Garmin come chiave.
I dati dal vivo non portano i chilometri: per le corse nuove si scrivono nell'app o qui.
