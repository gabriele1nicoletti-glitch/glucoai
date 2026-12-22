import Toybox.Lang;
import Toybox.Math;
import Toybox.Time;

// Solo per le foto di prova: costruisci.sh mette qui valore, direzione e ritardo
module Fonte {
    const MG = 128;
    const DIR = "Flat";
    const RIT = 1;

    function riempi(letture as Letture) as Void {
        var ora = Time.now().value() - RIT * 60, l = [], su = DIR.find("Up") != null ? -1 : DIR.find("Down") != null ? 1 : 0;
        letture.l = [];
        for (var i = 0; i < 80; i++) {
            var k = i < 14 ? i : 14;
            l.add(ora - i * 130);
            l.add((MG + su * 5 * k + (i == 0 ? 0 : 30 * Math.sin(i / 9.0))).toNumber());
        }
        letture.aggiungi(l, DIR);
    }

    function battito() as Number? { return 72; }
    function passi() as Number? { return 8432; }
}
