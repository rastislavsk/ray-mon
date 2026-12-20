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
