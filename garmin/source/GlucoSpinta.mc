import Toybox.Complications;
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// Riceve la glicemia che WatchDrip+ manda dal telefono, tramite l'app per orologio WatchdripSync
class GlucoSpinta {
    private const NOME = "watchdrip";
    private var _letture as Letture;
    private var _id = null;

    function initialize(letture as Letture) {
        _letture = letture;
        Complications.registerComplicationChangeCallback(method(:cambiata));
        cerca();
    }

    // Richiamata ogni minuto finché non la trova: WatchdripSync può essere installata dopo il quadrante
    function cerca() as Void {
        if (_id != null) { return; }
        var tutte = Complications.getComplications(), c = tutte.next();
        while (c != null) {
            if (uguale(c.longLabel) || uguale(c.shortLabel)) {
                _id = c.complicationId;
                Complications.subscribeToUpdates(_id);
                System.println("WatchdripSync trovata");
                cambiata(_id);
                return;
            }
            c = tutte.next();
        }
    }

    private function uguale(nome) as Boolean { return nome instanceof String && nome.toLower().find(NOME) != null; }

    function cambiata(id as Complications.Id) as Void {
        try {
            var v = Complications.getComplication(id).value;
            var r = v instanceof String ? leggi(v) : null;
            if (r == null) { System.println("WatchdripSync: dato non letto"); return; }
            _letture.aggiungi(r["l"], r["d"]);
            WatchUi.requestUpdate();
        } catch (e) {
            _id = null; // app tolta dall'orologio: si torna alla lettura ogni 5 minuti
        }
    }

    // {"bg":{"delta":"+1","time":1713000682601,"trend":"Flat","val":"128",...},"status":{"isMgdl":true,...},...}
    static function leggi(s as String) {
        var i = s.find("\"bg\"");
        if (i == null) { return null; }
        var bg = s.substring(i + 4, s.length()), f = bg.find("}");
        if (f != null) { bg = bg.substring(0, f); }
        var val = campo(bg, "val"), ora = campo(bg, "time"), dir = campo(bg, "trend");
        if (val == null || ora == null) { return null; }
        var mg = val.toFloat(), t = ora.toLong();
        if (mg == null || t == null) { return null; }
        if ("false".equals(campo(s, "isMgdl"))) { mg = mg * 18.018; }
        mg = (mg + 0.5).toNumber();
        if (mg < 20 || mg > 600) { return null; }
        if (t > 100000000000l) { t = t / 1000; }
        return { "l" => [t.toNumber(), mg], "d" => dir == null ? "" : dir };
    }

    // Valore di un campo, con o senza virgolette
    static function campo(s as String, nome as String) as String? {
        var i = s.find("\"" + nome + "\"");
        if (i == null) { return null; }
        s = s.substring(i + nome.length() + 2, s.length());
        var c = s.toCharArray(), da = 0;
        while (da < c.size() && (c[da] == ':' || c[da] == ' ' || c[da] == '"')) { da++; }
        var a = da;
        while (a < c.size() && c[a] != '"' && c[a] != ',' && c[a] != '}') { a++; }
        return a > da ? s.substring(da, a) : null;
    }
}
