import Toybox.Background;
import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;
import Toybox.System;

// Lettura di riserva, ogni 5 minuti
(:background)
class GlucoSfondo extends System.ServiceDelegate {
    private const XDRIP = "http://127.0.0.1:17580/sgv.json";
    private const NIGHTSCOUT = "https://34.30.169.26.sslip.io/api/v1/entries/sgv.json";

    function initialize() { ServiceDelegate.initialize(); }

    function onTemporalEvent() as Void {
        Communications.makeWebRequest(XDRIP, { "count" => "37", "brief_mode" => "Y" }, opzioni(), method(:daXdrip));
    }

    private function opzioni() {
        return { :method => Communications.HTTP_REQUEST_METHOD_GET, :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON };
    }

    function daXdrip(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        var r = codice == 200 ? riduci(dati) : null;
        if (r != null) { Background.exit(r); }
        System.println("xDrip: codice " + codice);
        // poche letture: qui la memoria è poca, il resto del grafico è già salvato
        Communications.makeWebRequest(NIGHTSCOUT, { "count" => "12", "find[device][$regex]" => "xDrip" }, opzioni(), method(:daNight));
    }

    function daNight(codice as Number, dati as Dictionary or String or PersistedContent.Iterator or Null) as Void {
        System.println("Nightscout: codice " + codice);
        Background.exit(codice == 200 ? riduci(dati) : null);
    }

    // Tiene solo ora e valore: { "l" => [secondi, mg, secondi, mg...], "d" => direzione }
    static function riduci(dati) {
        if (!(dati instanceof Array)) { return null; }
        var l = [], dir = "";
        for (var i = 0; i < dati.size(); i++) {
            var r = dati[i];
            if (!(r instanceof Dictionary)) { continue; }
            var d = r["date"], v = r["sgv"];
            if (d == null || v == null || !(d has :toLong) || !(v has :toNumber)) { continue; }
            var mg = v.toNumber();
            if (mg == null || mg < 20 || mg > 600) { continue; }
            if (l.size() == 0 && r["direction"] instanceof String) { dir = r["direction"]; }
            l.add((d.toLong() / 1000).toNumber());
            l.add(mg);
        }
        return l.size() == 0 ? null : { "l" => l, "d" => dir };
    }
}
