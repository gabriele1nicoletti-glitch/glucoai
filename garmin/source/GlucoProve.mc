import Toybox.Lang;
import Toybox.Test;
import Toybox.Time;

(:test)
function rispostaXdrip(logger as Test.Logger) as Boolean {
    var ora = Time.now().value(), ms = ora.toLong() * 1000, g = new Letture();
    var r = GlucoSfondo.riduci([{ "date" => ms - 30000, "sgv" => 72, "direction" => "SingleDown" }, { "date" => ms - 330000, "sgv" => 84 }]);
    g.aggiungi(r["l"], r["d"]);
    Test.assertEqual(g.l[1], 72);
    Test.assertEqual(g.delta(), -12);
    return g.direzione.equals("SingleDown") && g.eta() >= 29 && g.eta() <= 32;
}

(:test)
function rispostePessime(logger as Test.Logger) as Boolean {
    Test.assert(GlucoSfondo.riduci(null) == null);
    Test.assert(GlucoSfondo.riduci([]) == null);
    Test.assert(GlucoSfondo.riduci([{ "sgv" => 100 }, { "date" => null, "sgv" => 90 }, "x", { "date" => 1797974801776l, "sgv" => 5 }]) == null);
    Test.assert(GlucoSpinta.leggi("") == null);
    Test.assert(GlucoSpinta.leggi("{\"bg\":{}}") == null);
    Test.assert(GlucoSpinta.leggi("{\"bg\":{\"val\":\"???\",\"time\":1797974801776}}") == null);
    var g = new Letture();
    g.aggiungi(null, null);
    return g.eta() == null && g.delta() == null;
}

(:test)
function messaggioWatchdrip(logger as Test.Logger) as Boolean {
    var a = GlucoSpinta.leggi("{\"bg\":{\"delta\":\"+0.0\",\"isHigh\":false,\"isLow\":false,\"isStale\":false,\"time\":1713000682601,\"trend\":\"FortyFiveUp\",\"val\":\"7.0\"},\"external\":{},\"pump\":{\"bat\":0.0},\"status\":{\"bat\":91,\"isMgdl\":false,\"now\":1713000719017},\"treatment\":{}}");
    Test.assertEqual(a["l"][0], 1713000682);
    Test.assertEqual(a["l"][1], 126);
    Test.assert(a["d"].equals("FortyFiveUp"));
    var b = GlucoSpinta.leggi("{\"status\": {\"isMgdl\": true}, \"bg\": {\"val\": \"68\", \"time\": 1713000682601, \"trend\": \"Flat\"}}");
    return b["l"][1] == 68;
}

(:test)
function dueStradeSenzaDoppioni(logger as Test.Logger) as Boolean {
    var g = new Letture(), ora = Time.now().value();
    g.aggiungi([ora - 60, 150], "Flat");
    g.aggiungi([ora - 61, 150, ora - 360, 140, ora - 660, 130], "Flat");
    Test.assertEqual(g.l.size(), 6);
    g.aggiungi([ora - 900, 90], "DoubleDown"); // più vecchia: non cambia né il numero né la freccia
    Test.assertEqual(g.l[1], 150);
    Test.assertEqual(g.l.size(), 8);
    g.aggiungi([ora - 20000, 90], "Flat");
    return g.l.size() == 8 && g.direzione.equals("Flat");
}
