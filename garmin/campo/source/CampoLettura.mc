import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;
import Toybox.System;

// Chiede le letture a xDrip sul telefono e, se non risponde, a Nightscout
class CampoLettura {
    private const XDRIP = "http://127.0.0.1:17580/sgv.json";
    private const NIGHTSCOUT = "https://34.30.169.26.sslip.io/api/v1/entries/sgv.json";
    private const BLOCCATA = 60; // richiesta senza risposta da un minuto: si riparte

    private var _g as Letture;
    private var _passati as Number = 0;
    private var _attesa as Number = 0;
    private var _aperta as Boolean = false;

    function initialize(letture as Letture) { _g = letture; }

    // Secondi alla prossima domanda: appena può esserci una lettura nuova, mai oltre un minuto
    static function attesa(eta as Number?, risposta as Boolean) as Number {
        if (!risposta || eta == null || eta >= 600) { return 60; } // telefono lontano o sensore fermo: niente fretta
        return eta < 45 ? 65 - eta : 30;
    }

    // Chiamata ogni secondo dall'orologio
    function secondo() as Void {
        _passati++;
        if (_aperta ? _passati < BLOCCATA : _passati < _attesa) { return; }
        _passati = 0;
        _aperta = true;
        Communications.makeWebRequest(XDRIP, { "count" => "15", "brief_mode" => "Y" }, opzioni(), method(:daXdrip));
    }

    private function opzioni() {
        return { :method => Communications.HTTP_REQUEST_METHOD_GET, :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON };
    }

    function daXdrip(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        if (prendi(codice, dati)) { return; }
        System.println("xDrip: codice " + codice);
        Communications.makeWebRequest(NIGHTSCOUT, { "count" => "15", "find[device][$regex]" => "xDrip" }, opzioni(), method(:daNight));
    }

    function daNight(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        if (prendi(codice, dati)) { return; }
        System.println("Nightscout: codice " + codice);
        chiudi(false);
    }

    private function prendi(codice as Number, dati) as Boolean {
        var r = codice == 200 ? Riduci.da(dati) : null;
        if (r == null) { return false; }
        _g.aggiungi(r["l"], r["d"]);
        chiudi(true);
        return true;
    }

    private function chiudi(risposta as Boolean) as Void {
        _aperta = false;
        _attesa = attesa(_g.eta(), risposta);
        _passati = 0;
    }
}
