// Teplomer v izbe Shelly H&T (docs/navrhy/teplomer-doma.html, C1): posledné meranie s bodmi drží Durable Object vo Workeri,
// appka si ho berie cez `/izba-stav` pri každej obnove dát a pri otvorení okna Doma. Teplomer spí a meria zriedka, takže
// častejšie pýtať sa netreba. Iné zdroje merania teplomer nemajú.

import { izbaZWorkera } from './data.js';

/**
 * Stav, ktorý modul potrebuje.
 * @typedef {{ get: () => { zdroj: import('../shared/zdroje.js').Zdroj | null },
 *   setState: (patch: { izba?: import('../shared/izba.js').IzbaStav | null, izbaAdresa?: string }) => void }} Store
 */

/** Poradie dopytov: odpoveď staršieho dopytu neprepíše novšiu. */
let dopyt = 0;

/**
 * Meranie teplomera z Workera. Keď Worker neodpovie, ostáva posledné. Nikdy nehádže.
 * @param {Store} store
 */
export async function obnovIzbu(store) {
    const z = store.get().zdroj;
    const pecat = z?.sposob === 'huawei-northbound' ? z.pecat : null;
    if (!pecat) return;
    const cislo = ++dopyt;
    const r = await izbaZWorkera(pecat);
    if (!r || cislo !== dopyt) return;
    store.setState({ izba: r.izba, izbaAdresa: r.adresa });
}
