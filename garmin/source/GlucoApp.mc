import Toybox.Application;
import Toybox.Background;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// Quadrante GlucoAI per Fenix 7 Pro. La glicemia arriva da due strade:
// 1. WatchDrip+ sul telefono la manda a ogni lettura (GlucoSpinta)
// 2. ogni 5 minuti, il minimo che Garmin concede, il quadrante la chiede a xDrip o a Nightscout (GlucoSfondo)
(:background)
class GlucoApp extends Application.AppBase {
    private var _letture; // solo in primo piano

    function initialize() { AppBase.initialize(); }

    function getInitialView() {
        _letture = new Letture();
        _letture.carica();
        Fonte.riempi(_letture);
        var ultima = Background.getLastTemporalEventTime();
        if (ultima == null || Time.now().value() - (ultima as Time.Moment).value() > 300) { Background.registerForTemporalEvent(Time.now()); }
        else { Background.registerForTemporalEvent(new Time.Duration(300)); }
        return [new GlucoView(_letture, new GlucoSpinta(_letture))];
    }

    function getServiceDelegate() { return [new GlucoSfondo()]; }

    function onBackgroundData(dati) as Void {
        Background.registerForTemporalEvent(new Time.Duration(300));
        if (_letture == null || !(dati instanceof Dictionary)) { return; }
        _letture.aggiungi(dati["l"], dati["d"]);
        WatchUi.requestUpdate();
    }
}
