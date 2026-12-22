import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

class GlucoView extends WatchUi.View {
    private const VECCHIO = 600; // dopo 10 minuti il numero diventa grigio: non deve sembrare quello di adesso
    private var _dati as GlucoDati;
    private var _timer as Timer.Timer = new Timer.Timer();

    function initialize(dati as GlucoDati) {
        View.initialize();
        _dati = dati;
    }

    function onShow() as Void {
        _dati.chiedi();
        _timer.start(method(:giro), 10000, true);
    }

    function onHide() as Void { _timer.stop(); }

    function giro() as Void {
        _dati.forseChiedi();
        WatchUi.requestUpdate();
    }

    private function colore(mg as Number) as Number {
        if (mg < 70) { return Graphics.COLOR_RED; }
        return mg <= 180 ? Graphics.COLOR_GREEN : Graphics.COLOR_ORANGE;
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight(), cx = w / 2;
        var centro = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var t = System.getClockTime();
        dc.drawText(cx, h * 0.13, Graphics.FONT_MEDIUM, t.hour.format("%02d") + ":" + t.min.format("%02d"), centro);

        var eta = _dati.eta();
        if (eta == null) {
            dc.drawText(cx, h * 0.45, Graphics.FONT_SMALL, _dati.errore == 0 ? "Leggo xDrip..." : "Nessun dato", centro);
            if (_dati.errore != 0) {
                dc.drawText(cx, h * 0.58, Graphics.FONT_XTINY, "Accendi xDrip Web Service", centro);
                dc.drawText(cx, h * 0.68, Graphics.FONT_XTINY, "errore " + _dati.errore, centro);
            }
            return;
        }

        var mg = _dati.letture[0][1], vecchio = eta >= VECCHIO, y = h * 0.37;
        var testo = mg.toString(), font = Graphics.FONT_NUMBER_HOT;
        var gradi = vecchio ? null : angolo(_dati.direzione);
        var doppia = _dati.direzione.find("Double") != null;
        var x = gradi == null ? cx : cx - w * (doppia ? 0.13 : 0.1);
        dc.setColor(vecchio ? Graphics.COLOR_DK_GRAY : colore(mg), Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, testo, centro);
        if (gradi != null) {
            var r = w * 0.065, fx = x + dc.getTextWidthInPixels(testo, font) / 2 + w * (doppia ? 0.14 : 0.1);
            if (doppia) {
                freccia(dc, fx - r * 0.75, y, r, gradi);
                freccia(dc, fx + r * 0.75, y, r, gradi);
            } else {
                freccia(dc, fx, y, r, gradi);
            }
        }

        // sotto il numero: variazione ed età del dato
        var min = eta / 60, d = _dati.delta(), riga = min < 1 ? "adesso" : min + " min fa";
        if (vecchio) { riga = "VECCHIO: " + riga; }
        else if (d != null) { riga = (d >= 0 ? "+" : "") + d + "  " + riga; }
        dc.setColor(vecchio ? Graphics.COLOR_YELLOW : Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        dc.drawText(cx, h * 0.58, Graphics.FONT_TINY, riga, centro);

        grafico(dc, w * 0.16, h * 0.67, w * 0.68, h * 0.2);
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        var fonte = _dati.errore != 0 ? "no segnale" : _dati.daNightscout ? "internet" : "xDrip";
        dc.drawText(cx, h * 0.925, Graphics.FONT_XTINY, fonte + "  " + System.getSystemStats().battery.toNumber() + "%", centro);
    }

    // Ultime 3 ore, con le linee a 70 e 180
    private function grafico(dc as Graphics.Dc, x0 as Float, y0 as Float, w as Float, h as Float) as Void {
        var ora = Time.now().value(), basso = 40.0, alto = 260.0, k = h / (alto - basso);
        dc.setPenWidth(1);
        dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.drawLine(x0, y0 + k * (alto - 180), x0 + w, y0 + k * (alto - 180));
        dc.setColor(Graphics.COLOR_DK_RED, Graphics.COLOR_TRANSPARENT);
        dc.drawLine(x0, y0 + k * (alto - 70), x0 + w, y0 + k * (alto - 70));
        for (var i = 0; i < _dati.letture.size(); i++) {
            var p = _dati.letture[i], q = (ora - p[0]) / 10800.0;
            if (q < 0 || q > 1) { continue; }
            var v = p[1] < basso ? basso : p[1] > alto ? alto : p[1];
            dc.setColor(colore(p[1]), Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(x0 + w * (1 - q), y0 + k * (alto - v), 2);
        }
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
        var forma = [[1, 0], [0.1, 0.75], [0.1, 0.25], [-1, 0.25], [-1, -0.25], [0.1, -0.25], [0.1, -0.75]];
        var a = Math.toRadians(gradi), c = Math.cos(a), s = Math.sin(a), pt = [] as Array;
        for (var i = 0; i < forma.size(); i++) {
            var px = forma[i][0] * r, py = forma[i][1] * r;
            pt.add([cx + px * c - py * s, cy - (px * s + py * c)]);
        }
        dc.fillPolygon(pt);
    }
}
