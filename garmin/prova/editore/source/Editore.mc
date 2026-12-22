import Toybox.Application;
import Toybox.Complications;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

// Finge WatchdripSync: pubblica una lettura riconoscibile, 111 in salita
class Editore extends Application.AppBase {
    function initialize() { AppBase.initialize(); }
    function onStart(s) {
        var t = Time.now().value().toLong() * 1000;
        Complications.updateComplication(0, { :value => "{\"bg\":{\"delta\":\"+3\",\"isStale\":false,\"time\":" + t + ",\"trend\":\"FortyFiveUp\",\"val\":\"111\"},\"status\":{\"isMgdl\":true}}" });
        System.println("editore: pubblicato");
    }
    function getInitialView() { return [new WatchUi.View()]; }
}
