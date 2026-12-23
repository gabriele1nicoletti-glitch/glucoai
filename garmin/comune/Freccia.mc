import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;

// La freccia della tendenza, uguale nel quadrante e nel campo dati
module Freccia {
    // Gradi: 0 = destra, 90 = su
    function angolo(dir as String) as Number? {
        if (dir.equals("Flat")) { return 0; }
        if (dir.equals("FortyFiveUp")) { return 45; }
        if (dir.equals("FortyFiveDown")) { return -45; }
        if (dir.equals("SingleUp") || dir.equals("DoubleUp")) { return 90; }
        if (dir.equals("SingleDown") || dir.equals("DoubleDown")) { return -90; }
        return null;
    }

    function disegna(dc as Graphics.Dc, cx as Float, cy as Float, r as Float, gradi as Number) as Void {
        var forma = [[1, 0], [0.05, 0.8], [0.05, 0.27], [-1, 0.27], [-1, -0.27], [0.05, -0.27], [0.05, -0.8]];
        var a = Math.toRadians(gradi), c = Math.cos(a), s = Math.sin(a), pt = [] as Array;
        for (var i = 0; i < forma.size(); i++) {
            var px = forma[i][0] * r, py = forma[i][1] * r;
            pt.add([cx + px * c - py * s, cy - (px * s + py * c)]);
        }
        dc.fillPolygon(pt);
    }
}
