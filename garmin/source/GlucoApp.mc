import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

// GlucoAI per Fenix 7 Pro: ora e glicemia, aggiornate ogni minuto finché l'app resta aperta.
class GlucoApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }

    function getInitialView() {
        var dati = new GlucoDati();
        return [new GlucoView(dati), new GlucoTasti(dati)];
    }
}

// START: aggiorna subito. BACK: esce.
class GlucoTasti extends WatchUi.BehaviorDelegate {
    private var _dati as GlucoDati;

    function initialize(dati as GlucoDati) {
        BehaviorDelegate.initialize();
        _dati = dati;
    }

    function onSelect() as Boolean {
        _dati.chiedi();
        return true;
    }
}
