// Stránka appky sa nezväčšuje ako v appkách z obchodu (16. 12. 2026). Chrome stačí značka viewport
// v index.html a `touch-action: pan-x pan-y` (css/zaklad.css), Safari na iPhone `user-scalable=no`
// ignoruje - zväčšenie dvoma prstami ohlási vlastnou udalosťou `gesturestart` a tú tu zrušíme. Mapa
// karty Radar si dva prsty rieši sama (MapLibre, `touch-action: none`), tú necháme tak.
// Kto zväčšenie potrebuje, má väčšie písmo v systéme (appka ho zvláda, e2e „väčšie písmo v systéme“).

/** Prvky, kde zväčšovanie dvoma prstami patrí appke, nie stránke. */
const SVOJ_ZOOM = '.rd-mapa';

export function initBezZoomu() {
    for (const typ of ['gesturestart', 'gesturechange']) {
        document.addEventListener(
            typ,
            (e) => {
                if (e.target instanceof Element && e.target.closest(SVOJ_ZOOM)) return;
                e.preventDefault();
            },
            { passive: false },
        );
    }
}
