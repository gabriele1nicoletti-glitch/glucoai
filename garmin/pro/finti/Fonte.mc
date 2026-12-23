import Toybox.Activity;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Time;
import Toybox.WatchUi;

// Solo per le foto di prova: costruisci.sh mette qui valore, pendenza al minuto, direzione, ritardo e pagina
module Fonte {
    const MG = 128;
    const PEND = 0.0;
    const DIR = "Flat";
    const RIT = 1;
    const PAG = 1;

    function vista(letture as Letture) { return new Provino(letture); }

    function finta(letture as Letture) as Boolean {
        var ora = Time.now().value() - RIT * 60 - 5, l = [];
        for (var i = 0; i < 32; i++) {
            var m = i * 2, v = m < 25 ? MG - PEND * m : MG - PEND * 25 + (m - 25) * (PEND >= 0 ? 0.8 : -0.8);
            l.add(ora - m * 60); l.add(v.toNumber() + (i % 3 == 1 ? 1 : 0));
        }
        letture.l = [];
        letture.aggiungi(l, DIR);
        return true;
    }
}

// Lo stesso campo in tutti i posti di una pagina da 1, 2, 3, 4 o 7, in alto su nero e in basso su bianco
class Provino extends ProView {
    private var _o as Number = 15, _f as Number = 0;

    function initialize(letture as Letture) { ProView.initialize(letture); }
    function getObscurityFlags() as WatchUi.DataField.Obscurity { return _o as WatchUi.DataField.Obscurity; }
    function getBackgroundColor() as Graphics.ColorValue { return _f as Graphics.ColorValue; }
    function onLayout(dc as Graphics.Dc) as Void {}

    function compute(info as Activity.Info) as Void {
        ProView.compute(info);
        _battito = 134;
        _durata = 2537000;
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var S = OBSCURE_LEFT, D = OBSCURE_RIGHT, A = OBSCURE_TOP | S | D, B = OBSCURE_BOTTOM | S | D, p = Fonte.PAG;
        dc.setColor(0x555555, 0x555555);
        dc.clear();
        if (p == 1 || p == 10) { pezzo(dc, 0, 0, 260, 260, 15, p == 1 ? 0 : 0xFFFFFF); }
        else if (p == 2) { pezzo(dc, 0, 0, 260, 129, A, 0); pezzo(dc, 0, 131, 260, 129, B, 0xFFFFFF); }
        else if (p == 3) { pezzo(dc, 0, 0, 260, 86, A, 0); pezzo(dc, 0, 87, 260, 86, S | D, 0); pezzo(dc, 0, 174, 260, 86, B, 0xFFFFFF); }
        else if (p == 4) {
            pezzo(dc, 0, 0, 260, 86, A, 0); pezzo(dc, 0, 87, 129, 86, S, 0);
            pezzo(dc, 131, 87, 129, 86, D, 0xFFFFFF); pezzo(dc, 0, 174, 260, 86, B, 0xFFFFFF);
        } else {
            pezzo(dc, 0, 0, 260, 56, A, 0); pezzo(dc, 0, 57, 129, 48, S, 0); pezzo(dc, 131, 57, 129, 48, D, 0);
            pezzo(dc, 0, 106, 260, 48, S | D, 0); pezzo(dc, 0, 155, 129, 48, S, 0xFFFFFF); pezzo(dc, 131, 155, 129, 48, D, 0xFFFFFF); pezzo(dc, 0, 204, 260, 56, B, 0xFFFFFF);
        }
    }

    private function pezzo(dc as Graphics.Dc, x, y, w, h, o as Number, f as Number) as Void {
        _o = o; _f = f;
        var b = Graphics.createBufferedBitmap({ :width => w, :height => h }).get() as Graphics.BufferedBitmap;
        ProView.onLayout(b.getDc());
        ProView.onUpdate(b.getDc());
        dc.drawBitmap(x, y, b);
    }
}
