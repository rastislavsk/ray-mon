// Spoločná kostra panelov dlaždíc karty Teraz (docs/navrhy/teraz-panely-zladenie.html, C + súčet, 28. 11. 2026):
// spotrebič, bojler, auto a klíma majú rovnaké veci na rovnakom mieste - hlava, veľké číslo, os 0 - 24 h, akcia,
// Energia dnes so súčtom, potom zbalené behy, 14 dní, nastavenie a prečo. Tu sú texty kostry a výpočty, ktoré
// panely zdieľajú. Čisté funkcie.

import { PANEL_DNI } from './config.js';
import { dateParts, dayNameShort, fmt1 } from './format.js';
import { addDays } from './solar.js';

export const PANEL_TEXTS = {
    energia: 'Energia dnes',
    behy: 'Behy',
    nabijania: 'Nabíjania',
    dni14: 'Posledných 14 dní',
    nastavenie: 'Nastavenie',
    preco: 'Prečo práve vtedy',
    zapnute: 'zapnuté',
    vypnute: 'vypnuté',
    /** Riadok pod energiou spotrebiča bez merania: koľkokrát dnes a že je to odhad. */
    odhad: (/** @type {number} */ n) => `${n}× dnes · odhad podľa typického programu`,
    /** To isté, keď energiu všetkých behov zmerala zásuvka Shelly. */
    zmerane: (/** @type {number} */ n) => `${n}× dnes · zmerala zásuvka`,
    /** Koľko behov dnes - vpravo v zbalenom riadku Behy. */
    dnes: (/** @type {number} */ n) => `${n} dnes`,
    /** Pod stĺpcami 14 dní: deň s najväčšou hodnotou („Najviac v stredu 25. 11.: 4,2 kWh“). */
    najviac: (/** @type {string} */ kedy, /** @type {string} */ hodnota) => `Najviac ${kedy}: ${hodnota}`,
    /** „v stredu“ - deň v týždni v 6. páde (podľa getUTCDay). */
    vDen: ['v nedeľu', 'v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu'],
    /** Zdroje energie: slnko, sieť a sieť v drahom pásme tarify - vo všetkých paneloch rovnako. */
    zdroj: { slnko: 'slnko', siet: 'sieť', vt: 'drahá sieť' },
    /** To isté pre čítačku. */
    zdrojSr: { slnko: 'zo slnka', siet: 'zo siete', vt: 'zo siete v drahom pásme' },
};

/** @typedef {'slnko' | 'siet' | 'vt'} Ton */

/**
 * Časti energie podľa zdroja: Wh (šírka v pásiku), kWh textom, popis a to isté pre čítačku. Bez drahého pásma
 * v tarife (`sVt` false) je sieť jedna časť.
 * @param {{ slnko: number, siet: number, vt: number }} e @param {boolean} sVt
 */
export function casti(e, sVt) {
    const T = PANEL_TEXTS;
    const tony = /** @type {Ton[]} */ (sVt ? ['slnko', 'siet', 'vt'] : ['slnko', 'siet']);
    return tony.map((tone) => {
        const wh = Math.max(0, tone === 'siet' && !sVt ? e.siet + e.vt : e[tone]);
        return { tone, wh, v: `${fmt1(wh / 1000)} kWh`, l: T.zdroj[tone], sr: T.zdrojSr[tone] };
    });
}

/**
 * Súčet energie vpravo v riadku Energia dnes, „4,5 kWh“ - zo zaokrúhlených častí, aby 3,6 a 0,2 dali 3,8, nie 3,9.
 * @param {Array<{ wh: number }>} c časti podľa zdroja (casti)
 */
export const spoluKwh = (c) => `${fmt1(c.reduce((sum, x) => sum + Math.round(x.wh / 100), 0) / 10)} kWh`;

/**
 * Krivka výroby dneška nad osou panelu (plocha v SVG 0 - 96 × 0 - 40, štvrťhodiny), bez výroby null. Mierka je najväčšia
 * výroba, alebo `mierka` (kW), keď je nad ňou ešte iná čiara (príkon auta).
 * @param {number[] | null} vyroba kW po štvrťhodinách od polnoci @param {number} [mierka]
 */
export function krivkaVyroby(vyroba, mierka = 0) {
    if (!vyroba || !(Math.max(...vyroba) > 0)) return null;
    const max = Math.max(mierka, ...vyroba);
    const y = (/** @type {number} */ kw) => Math.round((40 - (kw / max) * 36) * 10) / 10;
    return `M0 40${vyroba.map((kw, i) => ` L${i + 0.5} ${y(kw)}`).join('')} L96 40 Z`;
}

/**
 * Deň v stĺpcoch 14 dní: dátum a časti podľa zdroja (`tone` slnko / siet / vt, bez zdroja `hotovo`, behy `beh`) s hodnotou.
 * @typedef {{ d: string, casti: Array<{ tone: string, v: number }> }} DenStlpca
 */

/**
 * Posledných 14 dní v kostre panelov (docs/navrhy/teraz-panely-zladenie.html, C): stĺpce končiace dneškom (dnešok nie je
 * celý, preto je zvýraznený), časti podľa zdroja v % najväčšieho dňa, skratky dní pod každým druhým a deň s najväčšou
 * hodnotou (bez dneška) slovom. Deň, ktorý v `dni` nie je, má nulu. Bez jediného nenulového dňa null.
 * @param {DenStlpca[]} dni @param {string} dnes @param {(v: number) => string} hodnota text hodnoty („4,2 kWh“, „2×“)
 */
export function dniPanela(dni, dnes, hodnota) {
    const datumy = Array.from({ length: PANEL_DNI }, (_, i) => addDays(dnes, i - PANEL_DNI + 1));
    const den = (/** @type {string} */ d) => dni.find((x) => x.d === d)?.casti.filter((c) => c.v > 0) ?? [];
    const spolu = datumy.map((d) => den(d).reduce((s, c) => s + c.v, 0));
    const max = Math.max(...spolu);
    if (!(max > 0)) return null;
    const pct = (/** @type {number} */ v) => Math.round((v / max) * 1000) / 10;
    let top = 0;
    for (let i = 1; i < PANEL_DNI - 1; i++) if (spolu[i] > spolu[top]) top = i;
    const { day, month, dow } = dateParts(datumy[top]);
    return {
        stlpce: datumy.map((d, i) => ({ casti: den(d).map((c) => ({ tone: c.tone, h: pct(c.v) })), dnes: i === PANEL_DNI - 1 })),
        popisky: datumy.map((d, i) => (i % 2 === 1 ? dayNameShort(d) : '')),
        najviac: spolu[top] > 0 ? PANEL_TEXTS.najviac(`${PANEL_TEXTS.vDen[dow]} ${day}. ${month}.`, hodnota(spolu[top])) : '',
    };
}

/** kWh z Wh pre stĺpce 14 dní, „4,2 kWh“. @param {number} wh */
export const kwhDna = (wh) => `${fmt1(wh / 1000)} kWh`;
