import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// Letture della glicemia. Prima xDrip sul telefono (veloce, senza internet); se non risponde, Nightscout.
class GlucoDati {
    // brief_mode: l'ultima lettura più una ogni 5 minuti circa, quanto basta per il grafico di 3 ore
    private const XDRIP = "http://127.0.0.1:17580/sgv.json";
    private const NIGHTSCOUT = "https://34.30.169.26.sslip.io/api/v1/entries/sgv.json";
    private const ATTESA_MAX = 40; // secondi: oltre, una richiesta senza risposta si considera persa

    var letture as Array = [];      // [secondi, mg/dL], dalla più nuova alla più vecchia
    var direzione as String = "";
    var errore as Number = 0;       // 0 = tutto bene
    var daNightscout as Boolean = false;

    private var _inCorso as Boolean = false;
    private var _ultima as Number = 0;

    function initialize() {}

    function eta() as Number? {
        if (letture.size() == 0) { return null; }
        var s = Time.now().value() - (letture[0] as Array)[0];
        return s < 0 ? 0 : s;
    }

    // Si chiede solo quando può esserci una lettura nuova: meno batteria
    function forseChiedi() as Void {
        var e = eta();
        if (Time.now().value() - _ultima >= 20 && (e == null || e >= 60)) { chiedi(); }
    }

    function chiedi() as Void {
        var ora = Time.now().value();
        if (_inCorso && ora - _ultima < ATTESA_MAX) { return; }
        _inCorso = true;
        _ultima = ora;
        Communications.makeWebRequest(XDRIP, { "count" => "37", "brief_mode" => "Y" }, opzioni(), method(:daXdrip));
    }

    private function opzioni() as Dictionary {
        return {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        };
    }

    function daXdrip(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        if (codice == 200 && salva(dati, false)) { fine(0, false); return; }
        System.println("xDrip: codice " + codice + (dati instanceof Array ? ", letture " + dati.size() : ", risposta non valida"));
        // poche letture: una risposta lunga di Nightscout non entra nella memoria dell'orologio
        Communications.makeWebRequest(NIGHTSCOUT, { "count" => "40", "find[device][$regex]" => "xDrip" }, opzioni(), method(:daNight));
    }

    function daNight(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        if (codice == 200 && salva(dati, true)) { fine(0, true); return; }
        fine(codice == 200 ? -1 : codice, daNightscout);
    }

    private function fine(codice as Number, night as Boolean) as Void {
        errore = codice;
        daNightscout = night;
        _inCorso = false;
        WatchUi.requestUpdate();
    }

    // Vero se c'è almeno una lettura valida. Con Nightscout si aggiungono alle vecchie, per non perdere il grafico
    function salva(dati, unisci as Boolean) as Boolean {
        if (!(dati instanceof Array)) { return false; }
        var nuove = [] as Array, dir = "";
        for (var i = 0; i < dati.size(); i++) {
            var r = dati[i];
            if (!(r instanceof Dictionary)) { continue; }
            var d = r["date"], v = r["sgv"];
            if (d == null || v == null || !(d has :toLong) || !(v has :toNumber)) { continue; }
            var mg = v.toNumber();
            if (mg == null || mg < 20 || mg > 600) { continue; }
            if (nuove.size() == 0 && r["direction"] instanceof String) { dir = r["direction"]; }
            nuove.add([(d.toLong() / 1000).toNumber(), mg]);
        }
        if (nuove.size() == 0) { return false; }
        // una risposta più vecchia di quella già mostrata non la sostituisce
        if (letture.size() > 0 && nuove[0][0] < letture[0][0]) { return true; }
        if (unisci) {
            var limite = nuove[nuove.size() - 1][0];
            for (var j = 0; j < letture.size() && nuove.size() < 60; j++) {
                if (letture[j][0] < limite) { nuove.add(letture[j]); }
            }
        }
        letture = nuove;
        direzione = dir;
        return true;
    }

    // Variazione riportata a 5 minuti, sulla lettura di 4-11 minuti prima
    function delta() as Number? {
        for (var i = 1; i < letture.size(); i++) {
            var min = (letture[0][0] - letture[i][0]) / 60.0;
            if (min > 11) { return null; }
            if (min >= 4) {
                var x = (letture[0][1] - letture[i][1]) * 5.0 / min;
                return (x < 0 ? x - 0.5 : x + 0.5).toNumber();
            }
        }
        return null;
    }
}
