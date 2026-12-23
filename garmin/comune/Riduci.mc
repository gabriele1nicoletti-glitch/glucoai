import Toybox.Lang;

// Risposta di xDrip o Nightscout, uguale per quadrante e campo dati
(:background)
module Riduci {
    // Tiene solo ora e valore: { "l" => [secondi, mg, secondi, mg...], "d" => direzione }
    function da(dati) {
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
