import Toybox.Activity;
import Toybox.FitContributor;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

class CampoView extends WatchUi.DataField {
    private const VECCHIO = 600;  // come nel quadrante: dopo 10 minuti è grigio
    private const PERSO = 1800;   // e dopo 30 non si mostra più
    private const VUOTO = 0xFFFF; // per il file FIT: qui il valore non c'è
    private const CENTRO = Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER;
    private const SINISTRA = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;

    private var _g as Letture;
    private var _lettura as CampoLettura;
    private var _fit as FitContributor.Field;
    private var _fNumero, _fRiga;
    private var _r as Float = 0.0, _cx as Float = 0.0, _y1 as Float = 0.0, _y2 as Float?;

    function initialize(letture as Letture) {
        DataField.initialize();
        _g = letture;
        _lettura = new CampoLettura(letture);
        // Con questo nome Intervals.icu riconosce la glicemia e la disegna insieme al battito
        _fit = createField("Bloodglucose", 0, FitContributor.DATA_TYPE_UINT16, { :mesgType => FitContributor.MESG_TYPE_RECORD, :units => "mg/dL" });
        _fit.setData(VUOTO);
    }

    // Ogni secondo, anche quando si guarda un'altra pagina dell'attività
    function compute(info as Activity.Info) as Void {
        if (!Fonte.finta(_g)) { _lettura.secondo(); }
        var eta = _g.eta();
        _fit.setData(eta == null || eta >= VECCHIO ? VUOTO : _g.l[1]);
    }

    // Bordi tagliati dallo schermo tondo e colore della pagina: a parte perché le foto di prova li cambiano
    function posto() { return getObscurityFlags(); }
    function sfondo() { return getBackgroundColor(); }

    // Lo stesso campo può essere tutto lo schermo o un ottavo: le misure si ricavano dallo spazio
    function onLayout(dc as Graphics.Dc) as Void {
        var w = dc.getWidth(), h = dc.getHeight(), o = posto();
        var su = (o & OBSCURE_TOP) != 0, giu = (o & OBSCURE_BOTTOM) != 0, sx = (o & OBSCURE_LEFT) != 0, dx = (o & OBSCURE_RIGHT) != 0;
        var taglio = su != giu, largo = w * (taglio && sx && dx ? 0.66 : sx || dx ? 0.8 : 0.92);
        _cx = w * (sx == dx ? 0.5 : sx ? 0.55 : 0.45);
        var due = h >= 70, cy = h * (!taglio ? 0.5 : su ? 0.57 : 0.43), corpo = h * (due ? 0.62 : 0.95);
        if (corpo > w * 0.5) { corpo = w * 0.5; }
        while (corpo > 14) {
            _fNumero = carattere(corpo, Graphics.FONT_NUMBER_MILD);
            _r = corpo * 0.2;
            if (dc.getTextWidthInPixels("288", _fNumero) + _r * 2.6 <= largo) { break; }
            corpo *= 0.94;
        }
        var riga = corpo * 0.36;
        if (riga < 17) { riga = 17.0; }
        _fRiga = carattere(riga, Graphics.FONT_XTINY);
        _y1 = due ? cy - riga * 0.5 : cy;
        _y2 = due ? _y1 + corpo * 0.42 + riga * 0.55 : null;
    }

    private function carattere(alto as Float, riserva as Graphics.FontDefinition) {
        var f = Graphics.getVectorFont({ :face => ["RobotoCondensedBold", "RobotoCondensedRegular", "RobotoRegular"], :size => alto.toNumber() });
        return f == null ? riserva : f;
    }

    // Stesse soglie del quadrante, con tinte più scure se la pagina è bianca
    private function colore(mg as Number, nero as Boolean) as Number {
        return mg <= 180 ? (nero ? 0x55FF55 : 0x00AA00) : mg <= 250 && nero ? 0xFFAA00 : 0xFF5500;
    }

    private function scrivi(dc as Graphics.Dc, x, y, font, testo as String, col as Number, dove) as Void {
        dc.setColor(col, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, testo, dove);
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        var eta = _g.eta(), nero = sfondo() == 0x000000, testo = nero ? 0xFFFFFF : 0x000000, avviso = nero ? 0xFFAA00 : 0xFF5500;
        var spento = nero ? 0x555555 : 0xAAAAAA, perso = eta == null || eta >= PERSO, vecchio = !perso && eta >= VECCHIO;
        var bassa = !perso && !vecchio && _g.l[1] < 70;
        dc.setColor(testo, bassa ? 0xFF0000 : sfondo()); // bassa: tutto il campo rosso
        dc.clear();
        if (dc has :setAntiAlias) { dc.setAntiAlias(true); }
        if (perso) {
            scrivi(dc, _cx, _y1, _fNumero, "---", spento, CENTRO);
            if (_y2 != null) { scrivi(dc, _cx, _y2, _fRiga, eta == null ? "aspetto xDrip" : "fermo da " + eta / 60 + " min", avviso, CENTRO); }
            return;
        }

        var mg = _g.l[1], numero = mg.toString(), min = eta / 60;
        var gradi = vecchio ? null : Freccia.angolo(_g.direzione), doppia = _g.direzione.find("Double") != null;
        var col = vecchio ? spento : bassa ? 0xFFFFFF : colore(mg, nero), tw = dc.getTextWidthInPixels(numero, _fNumero);
        var coda = vecchio && _y2 == null ? min + "'" : null; // campo piccolo: al posto della freccia i minuti di ritardo
        var cw = coda != null ? dc.getTextWidthInPixels(coda, _fRiga) + _r * 0.4 : gradi == null ? 0 : _r * 2.6;
        var x = _cx - (tw + cw) / 2;
        scrivi(dc, x, _y1, _fNumero, numero, col, SINISTRA);
        if (coda != null) { scrivi(dc, x + tw + _r * 0.4, _y1, _fRiga, coda, avviso, SINISTRA); }
        if (gradi != null) {
            var fx = x + tw + _r * 1.6, k = doppia ? _r * 0.8 : _r;
            dc.setColor(col, Graphics.COLOR_TRANSPARENT);
            if (doppia) { Freccia.disegna(dc, fx - k * 0.7, _y1, k, gradi); Freccia.disegna(dc, fx + k * 0.7, _y1, k, gradi); }
            else { Freccia.disegna(dc, fx, _y1, k, gradi); }
        }
        if (_y2 == null) { return; }
        var d = _g.delta(), tempo = min < 1 ? "ora" : min + " min";
        scrivi(dc, _cx, _y2, _fRiga, vecchio ? "vecchio  " + tempo : (d == null ? "" : (d >= 0 ? "+" : "") + d + "   ") + tempo, vecchio ? avviso : bassa ? 0xFFFFFF : testo, CENTRO);
    }
}
