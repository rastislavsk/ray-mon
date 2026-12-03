// Svetlo Shelly (docs/navrhy/svetlo-shelly.html): stav žiarovky drží Durable Object vo Workeri, appka si ho berie cez
// `/svetlo-stav` pri každej obnove dát a kým je panel Svetlo otvorený, každých SVETLO.obnovaMs. Zmeny farby, bielej
// a jasu idú cez `/svetlo` jedna po druhej - kým beží jedna, ďalšie čakajú a pošle sa len posledná, takže ťahanie po
// kruhu nezahltí Worker. Stav v appke sa zmení hneď (svetlo potvrdí neskôr). Iné zdroje merania svetlo nemajú.

import { SVETLO } from '../shared/config.js';
import { poPrikaze, svieti } from '../shared/svetlo.js';
import { nastavSvetlo, svetloZWorkera } from './data.js';

/**
 * Stav, ktorý modul potrebuje.
 * @typedef {{ get: () => { zdroj: import('../shared/zdroje.js').Zdroj | null, svetlo?: import('../shared/svetlo.js').SvetloStav | null,
 *   tzChip?: string | null },
 *   setState: (patch: { svetlo?: import('../shared/svetlo.js').SvetloStav | null, svetloAdresa?: string, svetloChyba?: boolean }) => void }} Store
 */

/** Poradie dopytov na stav a posledná zmena: stav, ktorý sa začal pýtať pred zmenou, ju neprepíše. */
let dopyt = 0;
let zmena = 0;
/** Zmena, ktorá čaká na poslanie, a či sa práve posiela. @type {import('../shared/svetlo.js').Prikaz | null} */
let caka = null;
let posiela = false;

/** Pečať Huawei Northbound, inak null. @param {Store} store */
const pecatOf = (store) => {
    const z = store.get().zdroj;
    return z?.sposob === 'huawei-northbound' ? z.pecat : null;
};

/**
 * Stav svetla z Workera. Keď Worker neodpovie, ostáva posledný. Nikdy nehádže.
 * @param {Store} store
 */
export async function obnovSvetlo(store) {
    const pecat = pecatOf(store);
    if (!pecat || posiela || caka) return;
    const cislo = ++dopyt;
    const zmenaPred = zmena;
    const r = await svetloZWorkera(pecat);
    if (!r || cislo !== dopyt || zmenaPred !== zmena || pecatOf(store) !== pecat) return;
    store.setState({ svetlo: r.svetlo, svetloAdresa: r.adresa });
}

/**
 * Nová farba, biela či jas z panela: hneď v appke, Workeru keď dobehne predchádzajúca zmena. Zhasnutému svetlu nič.
 * @param {Store} store @param {import('../shared/svetlo.js').Prikaz} prikaz
 */
export function zmenSvetlo(store, prikaz) {
    const s = store.get().svetlo ?? null;
    if (!s || !svieti(s)) return;
    zmena++;
    caka = prikaz;
    store.setState({ svetlo: { ...s, ...poPrikaze(s, prikaz) }, svetloChyba: false });
    void posli(store);
}

/** Pošle čakajúce zmeny jednu po druhej (najviac raz za SVETLO.posielanieMs). @param {Store} store */
async function posli(store) {
    if (posiela) return;
    posiela = true;
    try {
        while (caka) {
            const p = caka;
            caka = null;
            const pecat = pecatOf(store);
            const r = pecat ? await nastavSvetlo(pecat, p) : null;
            if (!r?.ok) {
                // Svetlo medzitým zhaslo či sa odpojilo: appka ukáže, ako to naozaj je.
                store.setState({ svetloChyba: true, ...(r?.svetlo ? { svetlo: r.svetlo } : {}) });
                caka = null;
            }
            await new Promise((ok) => setTimeout(ok, SVETLO.posielanieMs));
        }
    } finally {
        posiela = false;
    }
}

/**
 * Kým je panel Svetlo otvorený a appka na obrazovke, pýta sa na stav každých SVETLO.obnovaMs - zmena vypínačom či
 * v appke Shelly sa tak ukáže hneď.
 * @param {Store} store
 */
export function sledujSvetlo(store) {
    setInterval(() => {
        if (store.get().tzChip === 'svetlo' && document.visibilityState === 'visible') void obnovSvetlo(store);
    }, SVETLO.obnovaMs);
}
