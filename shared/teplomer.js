// Teplomer v bojleri, ktorý neposiela teplotu (docs/navrhy/bojler-teplomer-dovod.html a bojler-teplomer-varovanie.html,
// 29. 11. 2026): dôvod slovom a upozornenie pre dlaždicu a panel Bojler na karte Teraz aj pre Nastavenie. Vlastný modul,
// aby ho karta Teraz aj Nastavenie čítali bez kruhového importu. Čisté funkcie - stav a čas dostanú.

import { bojlerStav } from './bojler.js';
import { vodaTeraz } from './bojler-voda.js';
import { minutesToTimeStr } from './format.js';
import { localDateKey, localMinutes } from './solar.js';

/** @typedef {import('./bojler.js').BojlerInfo} BojlerInfo */

export const TEPLOMER_TEXTS = {
    /** Prečo zásuvka teplotu neposlala (dovodTicha v shared/bojler-voda.js). @type {Record<string, string>} */
    dovody: {
        bez: 'skript v zásuvke je bez teplomera, skopíruj nový so zapnutým teplomerom',
        heslo: 'teplomer odmieta heslo, skopíruj skript so správnym heslom',
        siet: 'teplomer v sieti neodpovedá, skontroluj adresu a či má prúd',
        snimac: 'teplomer nečíta snímač, skontroluj Add-on a kábel snímača',
        odpoved: 'teplomer poslal nezrozumiteľnú odpoveď',
        // Shelly po opakovaných zlých heslách na čas odmieta každého; skript sa ho potom chvíľu nepýta (BOJLER.teplomerPauzaMin).
        'http:429': 'teplomer po zlých heslách zablokoval prihlásenie, skopíruj skript so správnym heslom',
    },
    http: (/** @type {string} */ kod) => `teplomer vrátil chybu ${kod}`,
    /** Upozornenie na karte Teraz (D2 + V1). */
    nadpis: 'Teplomer neposiela teplotu',
    od: (/** @type {string} */ kedy, /** @type {string} */ dovod) => `od ${kedy} – ${dovod}`,
    neznamy: 'skontroluj adresu a heslo teplomera',
    tlacidlo: 'Opraviť v Nastavení',
    /** Hláška pri skripte bez teplomera (S1). */
    skript: 'Zásuvka doteraz posielala teplotu vody. Skript bez teplomera ju prestane posielať – zapni Mám teplomer v bojleri a vyplň heslo.',
};

/** Čas kontaktu: „10:32“ dnes, inak aj s dátumom. @param {number} at @param {Date} now @param {string} tz */
export function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

/**
 * Prečo zásuvka teplotu neposlala, slovom, alebo '' - dôvod nie je či ho starší skript nevie povedať.
 * @param {BojlerInfo | null} b
 */
export function dovodTichaText(b) {
    const T = TEPLOMER_TEXTS;
    const d = b?.vodaTicho ?? '';
    return T.dovody[d] ?? (d.startsWith('http:') ? T.http(d.slice('http:'.length)) : '');
}

/**
 * Upozornenie, že teplomer neposiela teplotu (D2 + V1): Worker už mal od teplomera teplotu, posledná je staršia než
 * BOJLER.tichoMin a zásuvka sa ozýva (keď mlčí, dlaždica to hovorí sama). Inak null. Text je od kedy a prečo - ten istý
 * dôvod ako v Nastavení. @param {BojlerInfo} b @param {Date} now @param {string} tz
 * @returns {{ nadpis: string, text: string, tlacidlo: string } | null}
 */
export function teplomerVarovanie(b, now, tz) {
    if (!b.voda || vodaTeraz(b, now.getTime()) || bojlerStav(b, now.getTime()) === 'mlci') return null;
    const T = TEPLOMER_TEXTS;
    return { nadpis: T.nadpis, text: T.od(kedy(b.voda.at, now, tz), dovodTichaText(b) || T.neznamy), tlacidlo: T.tlacidlo };
}
