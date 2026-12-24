# Salute

App personale da mettere sulla schermata Home: recupero, allenamento, esami, peso, pressione e visite.
Sta nella stessa pubblicazione di GlucoAI ma è separata: icona, schermate e memoria sue.

- `index.html`, `app.css`: schermate e grafica
- `dati.js`: da dove arrivano i dati, conti, riferimenti degli esami, ogni quanto fare i controlli
- `schermo.js`: disegni, moduli, installazione
- `sw.js`: apertura senza rete. **A ogni modifica aumenta `VERSIONE`**, altrimenti il telefono tiene i file vecchi
- `d3.js`: libreria dei grafici, solo le parti usate

**Mai mettere qui valori personali**: questa cartella è pubblica. Esami, misure, visite e note stanno solo nel telefono, incollati dalla chat o caricati dal file `salute-dati.json`.
