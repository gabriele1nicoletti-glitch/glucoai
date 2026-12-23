import Toybox.Application;
import Toybox.Lang;

// Campo dati GlucoAI Pro: la glicemia durante l'attività, pochi secondi dopo che arriva sul telefono.
// La spinta di WatchDrip+ che usa il quadrante qui non si può avere: Garmin non dà le Complications ai campi dati.
// Non dà allarmi: quelli restano a CamAPS
class ProApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }

    function getInitialView() {
        var g = new Letture();
        g.carica();
        return [Fonte.vista(g)];
    }
}
