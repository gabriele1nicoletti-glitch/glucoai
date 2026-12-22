import Toybox.Activity;
import Toybox.ActivityMonitor;
import Toybox.Lang;

// I dati dell'orologio. Nelle foto di prova questo file è sostituito da prova/finti
module Fonte {
    function riempi(letture as Letture) as Void {}

    function battito() as Number? {
        var a = Activity.getActivityInfo();
        if (a != null && a.currentHeartRate != null) { return a.currentHeartRate; }
        var h = ActivityMonitor.getHeartRateHistory(1, true).next();
        return h == null || h.heartRate == ActivityMonitor.INVALID_HR_SAMPLE ? null : h.heartRate;
    }

    function passi() as Number? { return ActivityMonitor.getInfo().steps; }
}
