import Toybox.Application;
import Toybox.Lang;

// Campo dati GlucoAI per Fenix 7 Pro: la glicemia durante l'attività, chiesta al telefono ogni minuto.
// Non dà allarmi: quelli restano a CamAPS
class CampoApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }

    function getInitialView() {
        var g = new Letture();
        g.carica();
        return [Fonte.vista(g)];
    }
}
