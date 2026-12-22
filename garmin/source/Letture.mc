import Toybox.Application;
import Toybox.Lang;
import Toybox.Time;

// Le letture delle ultime 3 ore, dalla più nuova: [secondi, mg, secondi, mg...]
class Letture {
    private const ORE3 = 10800;
    private const MAX = 200; // 100 letture

    var l as Array = [];
    var direzione as String = "";

    function initialize() {}

    function carica() as Void {
        var s = Application.Storage.getValue("l"), d = Application.Storage.getValue("d");
        if (s instanceof Array) { aggiungi(s, d); }
    }

    function eta() as Number? {
        if (l.size() == 0) { return null; }
        var s = Time.now().value() - l[0];
        return s < 0 ? 0 : s;
    }

    // Unisce due elenchi già in ordine, senza doppioni (le due strade portano le stesse letture)
    function aggiungi(n, dir) as Void {
        if (!(n instanceof Array) || n.size() < 2) { return; }
        var ora = Time.now().value(), nuova = l.size() == 0 || n[0] > l[0] + 20;
        var u = [], i = 0, j = 0;
        while ((i < n.size() || j < l.size()) && u.size() < MAX) {
            var daN = j >= l.size() || (i < n.size() && n[i] >= l[j]);
            var t = daN ? n[i] : l[j], v = daN ? n[i + 1] : l[j + 1];
            if (daN) { i += 2; } else { j += 2; }
            if (t > ora + 120 || ora - t > ORE3) { continue; }
            if (u.size() > 0 && u[u.size() - 2] - t < 20) { continue; }
            u.add(t);
            u.add(v);
        }
        l = u;
        if (nuova || (n[0] - (l.size() > 0 ? l[0] : 0)).abs() < 20) { direzione = dir instanceof String ? dir : ""; }
        if (nuova) {
            Application.Storage.setValue("l", l);
            Application.Storage.setValue("d", direzione);
        }
    }

    // Variazione riportata a 5 minuti, sulla lettura di 4-11 minuti prima
    function delta() as Number? {
        for (var i = 2; i < l.size(); i += 2) {
            var min = (l[0] - l[i]) / 60.0;
            if (min > 11) { return null; }
            if (min >= 4) {
                var x = (l[1] - l[i + 1]) * 5.0 / min;
                return (x < 0 ? x - 0.5 : x + 0.5).toNumber();
            }
        }
        return null;
    }
}
