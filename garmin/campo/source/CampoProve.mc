import Toybox.Lang;
import Toybox.Test;

(:test)
function maiOltreIlMinuto(logger as Test.Logger) as Boolean {
    for (var eta = 0; eta < 600; eta++) {
        var a = CampoLettura.attesa(eta, true);
        Test.assert(a >= 20 && a <= 65);
        if (eta <= 35) { Test.assertEqual(eta + a, 65); } // la domanda dopo parte appena la lettura compie un minuto
    }
    return CampoLettura.attesa(null, true) == 60 && CampoLettura.attesa(20, false) == 60 && CampoLettura.attesa(900, true) == 60;
}
