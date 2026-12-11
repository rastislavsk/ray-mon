// Vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html): zoznam so stavom drží Durable Object účtu Huawei Northbound.
// Appka si ho vezme cez Worker `/zasuvky` pri každej obnove dát a tým istým dopytom ho mení (okno Zásuvky v Nastavení).
// Iné zdroje merania Durable Object nemajú.

import { vlastneZasuvky } from './data.js';

/**
 * Stav, ktorý modul potrebuje.
 * @typedef {{ get: () => { zdroj: import('../shared/zdroje.js').Zdroj | null, zasuvkyUi: import('../shared/nastavenie-zasuvky.js').ZasuvkyUi },
 *   setState: (patch: { vlastne?: import('../shared/zasuvky.js').ZasuvkaInfo[] | null,
 *     zasuvkyUi?: import('../shared/nastavenie-zasuvky.js').ZasuvkyUi }) => void }} Store
 */

/**
 * Stav, ktorý potrebuje obnova (refresh.js pozná len zdroj).
 * @typedef {{ get: () => { zdroj: import('../shared/zdroje.js').Zdroj | null },
 *   setState: (patch: { vlastne: import('../shared/zasuvky.js').ZasuvkaInfo[] }) => void }} ObnovaStore
 */

/** Poradie dopytov: odpoveď staršieho dopytu, ktorá príde po novšom, už nič neprepíše. */
let poslany = 0;

/** Je zdroj stále ten istý ako pri odoslaní? @param {ObnovaStore} store @param {import('../shared/zdroje.js').Zdroj} zdroj */
const tenIsty = (store, zdroj) => {
    const teraz = store.get().zdroj;
    return teraz?.sposob === zdroj.sposob && teraz.nazov === zdroj.nazov;
};

/**
 * Stav vlastných zásuviek z Workera. Pri inom zdroji merania nič; keď Worker neodpovie, ostáva posledný stav. Nikdy nehádže.
 * @param {ObnovaStore} store
 */
export async function obnovZasuvky(store) {
    const { zdroj } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++poslany;
    const r = await vlastneZasuvky(zdroj.pecat, null);
    if (r && cislo === poslany && tenIsty(store, zdroj)) store.setState({ vlastne: r.zasuvky });
}

/**
 * Zmena zoznamu z okna Zásuvky: kým sa ukladá, okno čaká; potom nový zoznam a správa (pridaná zásuvka či chyba).
 * Vracia, či zmena prešla. Nikdy nehádže.
 * @param {Store} store @param {import('../shared/zasuvky.js').Akcia} akcia
 */
export async function zmenZasuvky(store, akcia) {
    const { zdroj, zasuvkyUi } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound' || zasuvkyUi.uklada) return false;
    store.setState({ zasuvkyUi: { ...zasuvkyUi, uklada: true, chyba: null, pridana: null } });
    const cislo = ++poslany;
    const r = await vlastneZasuvky(zdroj.pecat, akcia);
    const ok = !!r && !r.chyba;
    const ui = store.get().zasuvkyUi;
    store.setState({
        ...(r && tenIsty(store, zdroj) && cislo === poslany ? { vlastne: r.zasuvky } : {}),
        zasuvkyUi: {
            ...ui,
            uklada: false,
            chyba: r ? r.chyba : 'siet',
            pridana: ok && akcia.a === 'pridaj' ? akcia.n : null,
            zmaz: ok ? null : ui.zmaz,
        },
    });
    return ok;
}
