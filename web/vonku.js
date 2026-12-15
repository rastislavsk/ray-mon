// Teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html): posledné meranie s bodmi a kľúč do skriptu drží Durable
// Object účtu, appka si ich berie cez `/vonku-stav` pri každej obnove dát, pri otvorení okna Vonku a kým je okno (aj okno
// v Nastavení) otvorené, každú minútu - tak často teplomer meria. Iné zdroje merania teplomer nemajú.

import { vonkuZWorkera } from './data.js';

/**
 * Stav, ktorý modul potrebuje.
 * @typedef {{ get: () => { zdroj: import('../shared/zdroje.js').Zdroj | null, tzChip?: string | null, appSheet?: string | null },
 *   setState: (patch: { vonku?: import('../shared/vonku.js').VonkuStav | null, vonkuKluc?: string }) => void }} Store
 */

/** Ako často sa appka pýta, kým je okno otvorené. */
const OBNOVA_MS = 60e3;
/** Pri pripájaní v Nastavení častejšie, aby človek hneď videl, či stlačenie tlačidla zabralo. */
const PRIPAJANIE_MS = 10e3;

/** Poradie dopytov: odpoveď staršieho dopytu neprepíše novšiu. */
let dopyt = 0;
let naposledy = 0;

/**
 * Meranie vonku z Workera. Keď Worker neodpovie, ostáva posledné. Nikdy nehádže.
 * @param {Store} store
 */
export async function obnovVonku(store) {
    const zdroj = store.get().zdroj;
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++dopyt;
    naposledy = Date.now();
    const r = await vonkuZWorkera(zdroj.pecat);
    const teraz = store.get().zdroj;
    if (!r || cislo !== dopyt || teraz?.sposob !== zdroj.sposob || teraz.nazov !== zdroj.nazov) return;
    store.setState({ vonku: r.vonku, vonkuKluc: r.kluc });
}

/** Kým je okno Vonku či okno Teplomer vonku v Nastavení na obrazovke, berie čerstvé meranie. @param {Store} store */
export function sledujVonku(store) {
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        const { tzChip, appSheet } = store.get();
        const krok = appSheet === 'vonku' ? PRIPAJANIE_MS : tzChip === 'vonku' ? OBNOVA_MS : Infinity;
        if (Date.now() - naposledy >= krok) void obnovVonku(store);
    }, PRIPAJANIE_MS);
}
