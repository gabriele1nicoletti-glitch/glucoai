import Toybox.Lang;

module Calcoli {
    // Secondi alla prossima domanda. Le letture arrivano a multipli di 60 secondi dalla precedente:
    // si chiede in quel momento, poi in fretta per una decina di secondi, più una volta a metà minuto
    function attesa(eta as Number?) as Number {
        if (eta == null) { return 5; }
        if (eta >= 600) { return 20; } // sensore fermo: niente fretta
        var p = eta % 60;
        if (eta < 58 || p >= 30) { return p >= 60 ? 1 : 61 - p; }
        return p < 12 ? 1 : 30 - p;
    }

    // mg/dL al minuto, retta sugli ultimi 12 minuti. l = [secondi, mg, secondi, mg...] dalla più nuova
    function velocita(l as Array) as Float? {
        var n = 0, sx = 0.0, sy = 0.0, sxx = 0.0, sxy = 0.0, x = 0.0;
        for (var i = 0; i < l.size(); i += 2) {
            var q = (l[i] - l[0]) / 60.0;
            if (q < -12.5) { break; }
            x = q;
            n++; sx += x; sy += l[i + 1]; sxx += x * x; sxy += x * l[i + 1];
        }
        if (n < 3 || x > -4) { return null; }
        var d = n * sxx - sx * sx;
        return d == 0 ? null : (n * sxy - sx * sy) / d;
    }

    // Dove si arriva fra tot minuti continuando così. Solo un'indicazione: è una linea retta
    function fra(l as Array, eta as Number?, minuti as Number) as Number? {
        if (eta == null || eta > 360) { return null; }
        var v = velocita(l);
        if (v == null) { return null; }
        var p = l[1] + v * (eta / 60.0 + minuti);
        return p < 40 ? 40 : p > 400 ? 400 : (p + 0.5).toNumber();
    }
}
