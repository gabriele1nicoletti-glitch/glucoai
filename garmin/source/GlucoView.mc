import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Time.Gregorian;
import Toybox.WatchUi;

class GlucoView extends WatchUi.WatchFace {
    private const VECCHIO = 600;  // dopo 10 minuti il numero è grigio: non deve sembrare quello di adesso
    private const PERSO = 1800;   // dopo 30 minuti non si mostra più
    private const GIORNI = ["DOM", "LUN", "MAR", "MER", "GIO", "VEN", "SAB"];
    private const MESI = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];
    private const CENTRO = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
    private const SINISTRA = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;

    private var _g as Letture;
    private var _spinta as GlucoSpinta;
    private var _fOra, _fGluco, _fMedio, _fPiccolo;

    function initialize(letture as Letture, spinta as GlucoSpinta) {
        WatchFace.initialize();
        _g = letture;
        _spinta = spinta;
    }

    function onLayout(dc as Graphics.Dc) as Void {
        var h = dc.getHeight();
        _fOra = carattere(h * 0.235, Graphics.FONT_NUMBER_MILD);
        _fGluco = carattere(h * 0.32, Graphics.FONT_NUMBER_HOT);
        _fMedio = carattere(h * 0.105, Graphics.FONT_SMALL);
        _fPiccolo = carattere(h * 0.08, Graphics.FONT_XTINY);
    }

    private function carattere(alto as Float, riserva as Graphics.FontDefinition) {
        var f = Graphics.getVectorFont({ :face => ["RobotoCondensedBold", "RobotoCondensedRegular", "RobotoRegular"], :size => alto.toNumber() });
        return f == null ? riserva : f;
    }

    private function colore(mg as Number) as Number {
        if (mg < 70) { return 0xFF0000; }
        return mg <= 180 ? 0x55FF55 : mg <= 250 ? 0xFFAA00 : 0xFF5500;
    }

    private function scrivi(dc as Graphics.Dc, x, y, font, testo as String, col as Number, dove) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, testo, dove);
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        _spinta.cerca();
        var w = dc.getWidth(), h = dc.getHeight(), cx = w / 2;
        dc.setColor(0xFFFFFF, 0x000000);
        dc.clear();
        if (dc has :setAntiAlias) { dc.setAntiAlias(true); }

        var d = Gregorian.info(Time.now(), Time.FORMAT_SHORT), t = System.getClockTime();
        scrivi(dc, cx, h * 0.075, _fPiccolo, GIORNI[d.day_of_week - 1] + " " + d.day + " " + MESI[d.month - 1], 0xAAAAAA, CENTRO);
        scrivi(dc, cx, h * 0.205, _fOra, t.hour.format("%02d") + ":" + t.min.format("%02d"), 0xFFFFFF, CENTRO);
        glicemia(dc, w, h * 0.445);
        grafico(dc, w * 0.1, h * 0.6, w * 0.8, h * 0.175);

        // battito e passi, uno per lato
        var hr = Fonte.battito(), p = Fonte.passi(), y = h * 0.85;
        cuore(dc, w * 0.265, y, w * 0.028);
        scrivi(dc, w * 0.315, y, _fMedio, hr == null ? "--" : hr.toString(), 0xFFFFFF, SINISTRA);
        orme(dc, w * 0.525, y, w * 0.03);
        scrivi(dc, w * 0.575, y, _fMedio, p == null ? "--" : migliaia(p), 0xFFFFFF, SINISTRA);

        var b = System.getSystemStats().battery.toNumber();
        scrivi(dc, cx, h * 0.94, _fPiccolo, b + "%", b < 15 ? 0xFF0000 : 0xAAAAAA, CENTRO);
    }

    // Variazione ed età a sinistra, numero al centro, freccia a destra
    private function glicemia(dc as Graphics.Dc, w as Number, y as Float) as Void {
        var cx = w / 2, eta = _g.eta();
        if (eta == null || eta >= PERSO) {
            scrivi(dc, cx, y, _fGluco, "---", 0x555555, CENTRO);
            scrivi(dc, cx, y + w * 0.115, _fPiccolo, eta == null ? "aspetto xDrip" : "nessun dato da " + eta / 60 + " min", 0xFFAA00, CENTRO);
            return;
        }
        var mg = _g.l[1], vecchio = eta >= VECCHIO, testo = mg.toString(), col = vecchio ? 0x555555 : colore(mg);
        if (mg < 70 && !vecchio) { // bassa: bianco su rosso, si vede anche con poca luce
            var tw = dc.getTextWidthInPixels(testo, _fGluco) + w * 0.07;
            dc.setColor(0xFF0000, Graphics.COLOR_TRANSPARENT);
            dc.fillRoundedRectangle(cx - tw / 2, y - w * 0.125, tw, w * 0.25, w * 0.04);
            col = 0xFFFFFF;
        }
        scrivi(dc, cx, y, _fGluco, testo, col, CENTRO);

        var min = eta / 60, d = _g.delta(), sx = w * 0.145;
        if (vecchio) { scrivi(dc, sx, y - w * 0.05, _fPiccolo, "vecchio", 0xFFAA00, CENTRO); }
        else if (d != null) { scrivi(dc, sx, y - w * 0.05, _fMedio, (d >= 0 ? "+" : "") + d, 0xFFFFFF, CENTRO); }
        scrivi(dc, sx, y + w * 0.05, _fPiccolo, min < 1 ? "ora" : min + " min", vecchio ? 0xFFAA00 : 0xAAAAAA, CENTRO);

        var gradi = vecchio ? null : angolo(_g.direzione);
        if (gradi == null) { return; }
        var fx = w * 0.855, r = w * 0.062;
        dc.setColor(colore(mg), Graphics.COLOR_TRANSPARENT);
        if (_g.direzione.find("Double") != null) {
            freccia(dc, fx - r * 0.75, y, r, gradi);
            freccia(dc, fx + r * 0.75, y, r, gradi);
        } else {
            freccia(dc, fx, y, r, gradi);
        }
    }

    // Ultime 3 ore: fascia 70-180 sullo sfondo, una tacca ogni ora
    private function grafico(dc as Graphics.Dc, x0 as Float, y0 as Float, w as Float, h as Float) as Void {
        var ora = Time.now().value(), basso = 40.0, alto = 300.0, k = h / (alto - basso), px = null, py = null, pt = 0;
        dc.setColor(0x005500, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(x0, y0 + k * (alto - 180), w, k * 110);
        dc.setColor(0x555555, Graphics.COLOR_TRANSPARENT);
        dc.setPenWidth(1);
        for (var o = 1; o < 3; o++) { dc.drawLine(x0 + w * o / 3, y0, x0 + w * o / 3, y0 + h); }
        dc.setPenWidth(3);
        var l = _g.l;
        for (var i = 0; i < l.size(); i += 2) {
            var q = (ora - l[i]) / 10800.0;
            if (q > 1) { break; }
            if (q < 0) { q = 0.0; }
            var v = l[i + 1] < basso ? basso : l[i + 1] > alto ? alto : l[i + 1];
            var x = x0 + w * (1 - q), y = y0 + k * (alto - v);
            dc.setColor(colore(l[i + 1]), Graphics.COLOR_TRANSPARENT);
            if (px != null && pt - l[i] < 720) { dc.drawLine(px, py, x, y); } // buco oltre 12 minuti: niente linea
            else { dc.fillCircle(x, y, 2); }
            px = x; py = y; pt = l[i];
        }
        if (l.size() > 0) {
            dc.setColor(0xFFFFFF, Graphics.COLOR_TRANSPARENT);
            var q0 = (ora - l[0]) / 10800.0, v0 = l[1] < basso ? basso : l[1] > alto ? alto : l[1];
            if (q0 <= 1) { dc.fillCircle(x0 + w * (1 - (q0 < 0 ? 0 : q0)), y0 + k * (alto - v0), 4); }
        }
        dc.setPenWidth(1);
    }

    private function migliaia(n as Number) as String {
        return n < 1000 ? n.toString() : n / 1000 + "." + (n % 1000).format("%03d");
    }

    private function cuore(dc as Graphics.Dc, x as Float, y as Float, r as Float) as Void {
        dc.setColor(0xFF0055, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(x - r * 0.55, y - r * 0.4, r * 0.65);
        dc.fillCircle(x + r * 0.55, y - r * 0.4, r * 0.65);
        dc.fillPolygon([[x - r * 1.12, y - r * 0.1], [x + r * 1.12, y - r * 0.1], [x, y + r * 1.2]]);
    }

    private function orme(dc as Graphics.Dc, x as Float, y as Float, r as Float) as Void {
        dc.setColor(0x00AAFF, Graphics.COLOR_TRANSPARENT);
        dc.fillEllipse(x - r * 0.5, y + r * 0.05, r * 0.4, r * 0.7);
        dc.fillCircle(x - r * 0.5, y + r * 1.15, r * 0.3);
        dc.fillEllipse(x + r * 0.5, y - r * 0.6, r * 0.4, r * 0.7);
        dc.fillCircle(x + r * 0.5, y + r * 0.5, r * 0.3);
    }

    // Gradi: 0 = destra, 90 = su
    private function angolo(dir as String) as Number? {
        if (dir.equals("Flat")) { return 0; }
        if (dir.equals("FortyFiveUp")) { return 45; }
        if (dir.equals("FortyFiveDown")) { return -45; }
        if (dir.equals("SingleUp") || dir.equals("DoubleUp")) { return 90; }
        if (dir.equals("SingleDown") || dir.equals("DoubleDown")) { return -90; }
        return null;
    }

    private function freccia(dc as Graphics.Dc, cx as Float, cy as Float, r as Float, gradi as Number) as Void {
        var forma = [[1, 0], [0.05, 0.8], [0.05, 0.27], [-1, 0.27], [-1, -0.27], [0.05, -0.27], [0.05, -0.8]];
        var a = Math.toRadians(gradi), c = Math.cos(a), s = Math.sin(a), pt = [] as Array;
        for (var i = 0; i < forma.size(); i++) {
            var px = forma[i][0] * r, py = forma[i][1] * r;
            pt.add([cx + px * c - py * s, cy - (px * s + py * c)]);
        }
        dc.fillPolygon(pt);
    }
}
