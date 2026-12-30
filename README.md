# GlucoAI 360°

Web app personale per il diabete tipo 1: glicemia live, metriche CGM, salute, sport ed errori ricorrenti.
È statica: gira su GitHub Pages senza build e senza librerie.

## Com'è organizzata

```
index.html          struttura della pagina (schede, riquadri, pulsanti)
css/style.css       tutta la grafica
js/base.js          indirizzi (Apps Script, Nightscout) e utilità di base
js/dati.js          glicemia live da Nightscout, dati da Google, cache sul dispositivo
js/comuni.js        pezzi grafici usati da più schede, colori della glicemia
js/storico.js       storico CGM xDrip (fino a 90 giorni), finestre 1G, 3G e 90G, TIR/TBR/TAR/CV, episodi di ipo
js/tab-live.js      scheda Live
js/tab-set.js       set di infusione in Live: età e scadenza dal cambio serbatoio del micro (Nightscout), andamento per giorno di set
js/tab-glicemia.js  scheda Glicemia + confronto tra settimane
js/tab-salute.js    scheda Salute (nascosta) + funzioni comuni (f1, media, giorni, quantile)
js/tab-sport.js     scheda Sport: un riquadro per sport (cosa succede di solito, quando arrivano le ipo) e ultime sedute
js/sport-grafico.js dentro ogni seduta: percorso colorato (Intervals, con la chiave sul dispositivo) e grafico con le 6 ore dopo
js/tab-regole.js    scheda Regole (errori ricorrenti)
js/tab-sfida.js     scheda Sfida (giorni vinti, regole, calendario, record) e riquadro in Live
js/scoperte.js      riquadri di Glicemia calcolati dal sensore: giorno tipo, tutti i giorni ora per ora, cosa succede dopo
js/main.js          avvio, pulsanti, aggiornamento ogni minuto
```

I file JS si caricano **in quest'ordine** (vedi fondo di `index.html`) e condividono le stesse variabili: non cambiare l'ordine.

## Da dove arrivano i dati

```
CamAPS/Glooko ─┐
xDrip+ ────────┼─> Nightscout ──> storico CGM e glicemia live (diretto dal browser)
Intervals.icu ─┘        │
                        └─> Apps Script (syncGlucoAI, ogni 30 min) ─> Google Sheet GlucoAI_DB ─> web app /exec ─> pagina
```

## Dove cambiare le cose più comuni

| Cosa | Dove |
|---|---|
| Indirizzo Apps Script o Nightscout | `js/base.js` (in cima) |
| Soglie della glicemia (70 / 180) nei colori | `js/comuni.js` → `bgClass` |
| Calcolo TIR, TBR, TAR, CV | `js/storico.js` → `metriche` |
| Definizione di episodio di ipo | `js/storico.js` → `episodiIpo` |
| Soglie del confronto tra settimane | `js/tab-glicemia.js` → `renderSettimane` |
| Ore di sonno obiettivo | `js/tab-salute.js` → `TARGET_SONNO` |
| Ore controllate dopo lo sport e sedute minime | `js/tab-sport.js` → `ORE_DOPO`, `FINESTRE`, `SEDUTE_MIN` |
| Regola del giorno vinto e traguardi | `js/tab-sfida.js` → `TIR_MIN`, `IPO_MAX`, `TAPPE` |
| Ore per set, giorni di riposo di un punto | `js/tab-set.js` → `SET_ORE`, `SET_RIPOSO` |
| Giorni in viaggio, fuori dai conti sugli orari | `js/scoperte.js` → `VIAGGIO_FINO` |
| Affidabilità delle regole | colonne `Forza` e `Perche` di `Lezioni_Apprese`; ordine e colori in `js/tab-regole.js` |
| Colori e dimensioni | `css/style.css` |

## Provarla in locale

Dalla cartella del progetto:

```
python -m http.server 8000
```

poi apri http://localhost:8000. Funziona anche con doppio clic su `index.html`.
