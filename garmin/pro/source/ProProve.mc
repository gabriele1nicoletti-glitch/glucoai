import Toybox.Lang;
import Toybox.Test;

(:test)
function agganciataAlMinuto(logger as Test.Logger) as Boolean {
    for (var eta = 0; eta < 600; eta++) {
        var a = Calcoli.attesa(eta);
        Test.assert(a >= 1 && a <= 61);
        var dopo = (eta + a) % 60;
        if (eta < 58 || eta % 60 >= 30) { Test.assertEqual(dopo, 1); } // un secondo dopo il minuto
    }
    return Calcoli.attesa(null) == 5 && Calcoli.attesa(900) == 20 && Calcoli.attesa(65) == 2 && Calcoli.attesa(75) == 15;
}

(:test)
function proiezione(logger as Test.Logger) as Boolean {
    var l = [];
    for (var i = 0; i < 8; i++) { l.add(100000 - i * 120); l.add(110 + i * 4); } // scende di 2 al minuto
    var v = Calcoli.velocita(l);
    Test.assert(v > -2.01 && v < -1.99);
    Test.assertEqual(Calcoli.fra(l, 0, 15), 80);
    Test.assertEqual(Calcoli.fra(l, 60, 15), 78);
    Test.assert(Calcoli.fra(l, 400, 15) == null && Calcoli.fra(l, null, 15) == null);
    Test.assert(Calcoli.fra([100000, 110], 0, 15) == null && Calcoli.fra([], 0, 15) == null);
    Test.assert(Calcoli.fra([100000, 110, 99940, 100, 99880, 90], 0, 15) == null); // troppo poco tempo per una tendenza
    return Calcoli.fra([100000, 60, 99700, 90, 99400, 120], 0, 15) == 40;
}
