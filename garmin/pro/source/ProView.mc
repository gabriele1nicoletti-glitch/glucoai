import Toybox.Activity;
import Toybox.FitContributor;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Time;
import Toybox.WatchUi;

// Tre aspetti secondo lo spazio: pagina intera, mezza pagina (tutti e due col grafico) e campo piccolo
class ProView extends WatchUi.DataField {
    private const VECCHIO = 600;  // come nel quadrante: dopo 10 minuti è grigio
    private const PERSO = 1800;   // e dopo 30 non si mostra più
    private const VUOTO = 0xFFFF; // per il file FIT: qui il valore non c'è
    private const PRIMA = 3600;   // secondi di storia nel grafico
    private const FRA = 15;       // minuti della proiezione
    private const CENTRO = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
    private const SINISTRA = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;

    private var _g as Letture;
    private var _lettura as ProLettura;
    private var _fit as FitContributor.Field;
    protected var _battito as Number?, _durata as Number?;
    private var _tipo as Number = 0; // 0 piccolo, 1 mezza pagina, 2 pagina intera
    private var _fNumero, _fRiga, _fPiccolo;
    private var _w as Number = 0, _h as Number = 0, _su as Boolean = true;
    private var _r as Float = 0.0, _cx as Float = 0.0, _y1 as Float = 0.0, _y2 as Float?;

    function initialize(letture as Letture) {
        DataField.initialize();
        _g = letture;
        _lettura = new ProLettura(letture);
        // Con questo nome Intervals.icu riconosce la glicemia e la disegna insieme al battito
        _fit = createField("Bloodglucose", 0, FitContributor.DATA_TYPE_UINT16, { :mesgType => FitContributor.MESG_TYPE_RECORD, :units => "mg/dL" });
        _fit.setData(VUOTO);
    }

    // Ogni secondo, anche quando si guarda un'altra pagina dell'attività
    function compute(info as Activity.Info) as Void {
        if (!Fonte.finta(_g)) { _lettura.secondo(); }
        var eta = _g.eta();
        _fit.setData(eta == null || eta >= VECCHIO ? VUOTO : _g.l[1]);
        _battito = info.currentHeartRate;
        _durata = info.timerTime;
    }

    // A parte, così le foto di prova possono cambiarli
    function sfondo() { return getBackgroundColor(); }
    function bordi() { return getObscurityFlags(); }

    function onLayout(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight(), o = bordi();
        var su = (o & OBSCURE_TOP) != 0, giu = (o & OBSCURE_BOTTOM) != 0, sx = (o & OBSCURE_LEFT) != 0, dx = (o & OBSCURE_RIGHT) != 0;
        _w = w; _h = h;
        _tipo = w < 200 || h < w * 0.4 ? 0 : h < w * 0.75 ? 1 : 2;
        _fPiccolo = carattere(w * 0.072, false);
        if (_tipo == 2) {
            _cx = w * 0.5; _y1 = h * 0.255; _y2 = h * 0.43;
            misura(dc, h * 0.34, w * 0.72);
            _fRiga = carattere(h * 0.09, false);
            return;
        }
        if (_tipo == 1) { // il grafico sta dalla parte larga del cerchio, il numero verso il bordo
            _su = !(giu && !su);
            _cx = w * 0.56; _y1 = h * (_su ? 0.36 : 0.64); _y2 = null;
            misura(dc, h * 0.52, w * 0.5);
            _fRiga = carattere(w * 0.085, false);
            return;
        }
        // Piccolo: può essere un terzo di pagina o un ottavo, le misure si ricavano dallo spazio
        var taglio = su != giu, largo = w * (taglio && sx && dx ? 0.66 : sx || dx ? 0.8 : 0.92);
        _cx = w * (sx == dx ? 0.5 : sx ? 0.55 : 0.45);
        var due = h >= 70, cy = h * (!taglio ? 0.5 : su ? 0.57 : 0.43);
        var corpo = misura(dc, min(h * (due ? 0.62 : 0.95), w * 0.5), largo), riga = max(corpo * 0.36, 17.0);
        _fRiga = carattere(riga, false);
        _y1 = due ? cy - riga * 0.5 : cy;
        _y2 = due ? _y1 + corpo * 0.42 + riga * 0.55 : null;
    }

    private function min(a, b) { return a < b ? a : b; }
    private function max(a, b) { return a > b ? a : b; }

    // Il numero più grande che sta nello spazio insieme alla freccia
    private function misura(dc as Graphics.Dc, corpo as Float, largo as Float) as Float {
        while (corpo > 14) {
            _fNumero = carattere(corpo, true);
            _r = corpo * 0.2;
            if (dc.getTextWidthInPixels("288", _fNumero) + _r * 2.6 <= largo) { break; }
            corpo *= 0.94;
        }
        return corpo;
    }

    private function carattere(alto as Float, numero as Boolean) {
        var f = Graphics.getVectorFont({ :face => ["RobotoCondensedBold", "RobotoCondensedRegular", "RobotoRegular"], :size => alto.toNumber() });
        if (f != null) { return f; }
        // Orologio senza caratteri a misura libera: il più grande di quelli fissi che ci sta
        var fissi = numero ? [Graphics.FONT_NUMBER_THAI_HOT, Graphics.FONT_NUMBER_HOT, Graphics.FONT_NUMBER_MEDIUM, Graphics.FONT_NUMBER_MILD, Graphics.FONT_MEDIUM, Graphics.FONT_SMALL] : [Graphics.FONT_SMALL, Graphics.FONT_TINY];
        for (var i = 0; i < fissi.size(); i++) { if (Graphics.getFontHeight(fissi[i]) <= alto * 1.25) { return fissi[i]; } }
        return Graphics.FONT_XTINY;
    }

    // Stesse soglie del quadrante, con tinte più scure se la pagina è bianca
    private function colore(mg as Number, nero as Boolean) as Number {
        return mg < 70 ? 0xFF0000 : mg <= 180 ? (nero ? 0x55FF55 : 0x00AA00) : mg <= 250 && nero ? 0xFFAA00 : 0xFF5500;
    }

    private function scrivi(dc as Graphics.Dc, x, y, font, testo as String, col as Number, dove) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, testo, dove);
    }

    private function circa(v as Number) as String { return v <= 40 ? "<40" : "~" + v; }
    private function segno(d as Number) as String { return (d >= 0 ? "+" : "") + d; }

    function onUpdate(dc as Graphics.Dc) as Void {
        var eta = _g.eta(), nero = sfondo() == 0x000000, testo = nero ? 0xFFFFFF : 0x000000, avviso = nero ? 0xFFAA00 : 0xFF5500;
        var spento = nero ? 0x555555 : 0xAAAAAA, perso = eta == null || eta >= PERSO, vecchio = !perso && eta >= VECCHIO;
        var bassa = !perso && !vecchio && _g.l[1] < 70, rosso = bassa && _tipo == 0;
        dc.setColor(testo, rosso ? 0xFF0000 : sfondo()); // piccolo e bassa: tutto il campo rosso
        dc.clear();
        if (dc has :setAntiAlias) { dc.setAntiAlias(true); }
        var fra = perso || vecchio ? null : Calcoli.fra(_g.l, eta, FRA);
        if (_tipo == 2 || (_tipo == 1 && !perso)) { grafico(dc, nero, fra); }
        if (_tipo == 2) { contorno(dc, testo, avviso, fra); }

        var staccato = !Fonte.finta(_g) && !ProLettura.telefono();
        if (perso) {
            scrivi(dc, _cx, _y1, _fNumero, "---", spento, CENTRO);
            var perche = staccato ? "telefono staccato" : eta == null ? "aspetto xDrip" : "fermo da " + eta / 60 + " min";
            if (_tipo == 1) { scrivi(dc, _w * 0.5, _h * (_su ? 0.8 : 0.2), _fRiga, perche, avviso, CENTRO); }
            else if (_y2 != null) { scrivi(dc, _cx, _y2, _tipo == 0 && staccato ? _fPiccolo : _fRiga, perche, avviso, CENTRO); }
            return;
        }

        var mg = _g.l[1], numero = mg.toString(), minuti = eta / 60, tw = dc.getTextWidthInPixels(numero, _fNumero);
        var gradi = vecchio ? null : Freccia.angolo(_g.direzione), doppia = _g.direzione.find("Double") != null;
        var col = vecchio ? spento : bassa ? 0xFFFFFF : colore(mg, nero);
        var coda = vecchio && _tipo == 0 && _y2 == null ? minuti + "'" : null; // il più piccolo: al posto della freccia i minuti di ritardo
        var cw = coda != null ? dc.getTextWidthInPixels(coda, _fRiga) + _r * 0.4 : gradi == null ? 0 : _r * 2.6;
        var x = _cx - (tw + cw) / 2;
        if (bassa && !rosso) { // con il grafico è rosso solo il riquadro del numero
            var alto = _h * (_tipo == 2 ? 0.25 : 0.42);
            dc.setColor(0xFF0000, Graphics.COLOR_TRANSPARENT);
            dc.fillRoundedRectangle(x - _r * 0.5, _y1 - alto / 2, tw + cw + _r, alto, _r * 0.6);
        }
        scrivi(dc, x, _y1, _fNumero, numero, col, SINISTRA);
        if (coda != null) { scrivi(dc, x + tw + _r * 0.4, _y1, _fRiga, coda, avviso, SINISTRA); }
        if (gradi != null) {
            var fx = x + tw + _r * 1.6, k = doppia ? _r * 0.8 : _r;
            dc.setColor(col, Graphics.COLOR_TRANSPARENT);
            if (doppia) { Freccia.disegna(dc, fx - k * 0.7, _y1, k, gradi); Freccia.disegna(dc, fx + k * 0.7, _y1, k, gradi); }
            else { Freccia.disegna(dc, fx, _y1, k, gradi); }
        }

        var d = _g.delta(), tempo = minuti < 1 ? "ora" : minuti + " min", tinta = vecchio ? avviso : rosso ? 0xFFFFFF : testo;
        if (_tipo == 1) { // variazione ed età a sinistra, come nel quadrante
            var lx = _w * 0.225, dy = _h * (_su ? 0.085 : -0.085); // i minuti, più larghi, dalla parte larga del cerchio
            if (!vecchio && d != null) { scrivi(dc, lx, _y1 - dy, _fRiga, segno(d), tinta, CENTRO); }
            scrivi(dc, lx, _y1 + (vecchio ? 0 : dy), _fPiccolo, tempo, minuti < 3 ? (nero ? 0xAAAAAA : 0x555555) : avviso, CENTRO);
        } else if (_y2 != null) {
            var riga = (d == null ? "" : segno(d) + "   ") + tempo;
            if (vecchio) { riga = "vecchio  " + tempo; }
            else if (_tipo == 0 && !bassa && fra != null && fra < 70) { riga = circa(fra) + " fra " + FRA + "'"; tinta = avviso; } // nel piccolo la proiezione compare solo se serve
            scrivi(dc, _cx, _y2, _fRiga, riga, tinta, CENTRO);
        }
    }

    // Pagina intera: in alto il tempo dell'attività, in basso proiezione e battito
    private function contorno(dc as Graphics.Dc, testo as Number, avviso as Number, fra as Number?) as Void {
        if (_durata != null) {
            var s = _durata / 1000, o = s / 3600;
            var t = (o > 0 ? o + ":" + (s / 60 % 60).format("%02d") : (s / 60).toString()) + ":" + (s % 60).format("%02d");
            scrivi(dc, _w * 0.5, _h * 0.075, _fRiga, t, testo, CENTRO);
        }
        if (fra != null) { scrivi(dc, _w * 0.5, _h * 0.825, _fPiccolo, "fra " + FRA + " min " + circa(fra), fra < 70 || fra > 250 ? avviso : testo, CENTRO); }
        if (_battito != null) {
            var n = _battito.toString(), r = _w * 0.024, x = _w * 0.5 - (dc.getTextWidthInPixels(n, _fRiga) + r * 3) / 2, y = _h * 0.92;
            dc.setColor(0xFF0055, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(x + r * 0.45, y - r * 0.4, r * 0.65);
            dc.fillCircle(x + r * 1.55, y - r * 0.4, r * 0.65);
            dc.fillPolygon([[x - r * 0.12, y - r * 0.1], [x + r * 2.12, y - r * 0.1], [x + r, y + r * 1.2]]);
            scrivi(dc, x + r * 3, y, _fRiga, n, testo, SINISTRA);
        }
    }

    // Ultima ora e, a puntini, dove si arriva continuando così. Fascia verde = 70-180
    private function grafico(dc as Graphics.Dc, nero as Boolean, fra as Number?) as Void {
        var x0 = _w * (_tipo == 2 ? 0.07 : 0.09), w = _w - 2 * x0, h = _h * (_tipo == 2 ? 0.26 : 0.32);
        var y0 = _h * (_tipo == 2 ? 0.505 : _su ? 0.65 : 0.03);
        var ora = Time.now().value(), tutto = (PRIMA + FRA * 60).toFloat(), xOra = x0 + w * PRIMA / tutto;
        var l = _g.l, basso = 50.0, alto = 200.0; // la scala si allarga solo se serve
        for (var i = 0; i < l.size() && ora - l[i] <= PRIMA; i += 2) { alto = max(alto, l[i + 1] + 10.0); basso = min(basso, l[i + 1] - 5.0); }
        if (fra != null) { alto = max(alto, fra + 10.0); basso = min(basso, fra - 5.0); }
        var k = h / (alto - basso);
        dc.setColor(nero ? 0x005500 : 0xAAFFAA, Graphics.COLOR_TRANSPARENT);
        dc.fillRectangle(x0, y0 + k * (alto - 180), w, k * 110);
        dc.setColor(nero ? 0x555555 : 0xAAAAAA, Graphics.COLOR_TRANSPARENT);
        dc.setPenWidth(1);
        dc.drawLine(xOra, y0, xOra, y0 + h);
        dc.drawLine(xOra - w * 1800 / tutto, y0, xOra - w * 1800 / tutto, y0 + h);
        dc.setPenWidth(3);
        var px = 0.0, py = 0.0, pt = 0;
        for (var i = 0; i < l.size(); i += 2) {
            var q = ora - l[i];
            if (q > PRIMA) { break; }
            var x = xOra - w * max(q, 0) / tutto, y = y0 + k * (alto - l[i + 1]);
            dc.setColor(colore(l[i + 1], nero), Graphics.COLOR_TRANSPARENT);
            if (pt > 0 && pt - l[i] < 720) { dc.drawLine(px, py, x, y); } // buco oltre 12 minuti: niente linea
            else { dc.fillCircle(x, y, 2); }
            px = x; py = y; pt = l[i];
        }
        dc.setPenWidth(1);
        if (l.size() == 0 || ora - l[0] > PRIMA) { return; }
        var xu = xOra - w * max(ora - l[0], 0) / tutto, yu = y0 + k * (alto - l[1]);
        if (fra != null) {
            for (var i = 1; i <= 5; i++) {
                var v = l[1] + (fra - l[1]) * i / 5.0;
                dc.setColor(colore(v.toNumber(), nero), Graphics.COLOR_TRANSPARENT);
                dc.fillCircle(xu + (x0 + w - xu) * i / 5.0, y0 + k * (alto - v), 2);
            }
        }
        dc.setColor(nero ? 0xFFFFFF : 0x000000, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(xu, yu, 4);
    }
}
