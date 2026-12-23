import Toybox.Lang;

// Nelle foto di prova questa cartella è sostituita da finti
module Fonte {
    function vista(letture as Letture) { return new CampoView(letture); }
    function finta(letture as Letture) as Boolean { return false; }
}
