import Toybox.Lang;
import Toybox.Test;
import Toybox.Time;

(:test)
function letturaXdrip(logger as Test.Logger) as Boolean {
    var g = new GlucoDati(), ora = Time.now().value().toLong() * 1000;
    Test.assert(g.salva([{ "date" => ora - 30000, "sgv" => 72, "direction" => "SingleDown" }, { "date" => ora - 330000, "sgv" => 84 }], false));
    Test.assertEqual(g.letture[0][1], 72);
    Test.assertEqual(g.delta(), -12);
    Test.assert(g.eta() >= 29 && g.eta() <= 32);
    return g.direzione.equals("SingleDown");
}

(:test)
function rispostePessime(logger as Test.Logger) as Boolean {
    var g = new GlucoDati();
    Test.assert(!g.salva(null, false));
    Test.assert(!g.salva([], false));
    Test.assert(!g.salva([{ "sgv" => 100 }, { "date" => null, "sgv" => 90 }, "x"], false));
    Test.assert(!g.salva([{ "date" => 1797974801776l, "sgv" => 5 }], false));
    return g.eta() == null && g.delta() == null;
}

(:test)
function nonTornaIndietro(logger as Test.Logger) as Boolean {
    var g = new GlucoDati(), ora = Time.now().value().toLong() * 1000;
    g.salva([{ "date" => ora, "sgv" => 150, "direction" => "Flat" }], false);
    g.salva([{ "date" => ora - 600000, "sgv" => 90, "direction" => "Flat" }], true);
    return g.letture[0][1] == 150;
}
