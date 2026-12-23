import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;
import Toybox.System;

// Chiede le letture a xDrip sul telefono e, se non risponde, a Nightscout
class ProLettura {
    private const XDRIP = "http://127.0.0.1:17580/sgv.json";
    private const NIGHTSCOUT = "https://34.30.169.26.sslip.io/api/v1/entries/sgv.json";
    private const BLOCCATA = 25; // domanda senza risposta: si riparte

    private var _g as Letture;
    private var _passati as Number = 0;
    private var _attesa as Number = 0;
    private var _aperta as Boolean = false;
    private var _falliti as Number = 0;

    function initialize(letture as Letture) { _g = letture; }

    // Chiamata ogni secondo dall'orologio
    function secondo() as Void {
        _passati++;
        if (_aperta ? _passati < BLOCCATA : _passati < _attesa) { return; }
        if (!telefono()) { chiudi(5); return; }
        _passati = 0;
        _aperta = true;
        var eta = _g.eta();
        // all'inizio e dopo un buco serve la storia per il grafico, poi bastano le ultime: risposta corta, più veloce
        Communications.makeWebRequest(XDRIP, { "count" => _g.l.size() < 20 || eta > 400 ? "45" : "4", "brief_mode" => "Y" }, opzioni(), method(:daXdrip));
    }

    static function telefono() as Boolean { return System.getDeviceSettings().phoneConnected; }

    private function opzioni() {
        return { :method => Communications.HTTP_REQUEST_METHOD_GET, :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON };
    }

    function daXdrip(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        if (prendi(codice, dati)) { _falliti = 0; chiudi(Calcoli.attesa(_g.eta())); return; }
        _falliti++;
        System.println("xDrip: codice " + codice);
        var eta = _g.eta();
        if (eta != null && eta < 75) { chiudi(5); return; } // il numero è ancora buono: si riprova xDrip
        Communications.makeWebRequest(NIGHTSCOUT, { "count" => "15", "find[device][$regex]" => "xDrip" }, opzioni(), method(:daNight));
    }

    function daNight(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        var ok = prendi(codice, dati);
        if (!ok) { System.println("Nightscout: codice " + codice); }
        chiudi(_falliti < 4 ? 6 : ok ? 12 : 30);
    }

    private function prendi(codice as Number, dati) as Boolean {
        var r = codice == 200 ? Riduci.da(dati) : null;
        if (r == null) { return false; }
        _g.aggiungi(r["l"], r["d"]);
        return true;
    }

    private function chiudi(attesa as Number) as Void {
        _aperta = false;
        _attesa = attesa;
        _passati = 0;
    }
}
