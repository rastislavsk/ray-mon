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
 * výroba, alebo `mierka` (kW, vrch skaly), keď je nad ňou ešte iná čiara či skala.
 * @param {number[] | null} vyroba kW po štvrťhodinách od polnoci @param {number} [mierka]
 */
export function krivkaVyroby(vyroba, mierka = 0) {
    if (!vyroba || !(Math.max(...vyroba) > 0)) return null;
    const max = Math.max(mierka, ...vyroba);
    const y = (/** @type {number} */ kw) => Math.round((40 - (kw / max) * 36) * 10) / 10;
    return `M0 40${vyroba.map((kw, i) => ` L${i + 0.5} ${y(kw)}`).join('')} L96 40 Z`;
}

/** Krivky nad osou panelov (výroba, príkon) majú v SVG 0 - 40 nad vrchom skaly 4 - desatinu výšky. */
export const VRCH_KRIVKY = 0.1;

/**
 * Čiara skaly grafu (docs/navrhy/teraz-grafy-skala.html, S2): `y` v % výšky zhora, číslo a jednotka (len pri hornej).
 * @typedef {{ y: number, v: string, jed: string }} CiaraSkaly
 */

/** Najviac čiar skaly v jednom grafe. */
const SKALA_CIAR = 3;

/** Číslo skaly bez zbytočných desatinných miest, „1,5“, „10“. @param {number} v */
const cisloSkaly = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Najmenší okrúhly krok skaly (1, 2 či 5 krát mocnina desiatky), pri ktorom rozpätie pokryje najviac SKALA_CIAR krokov.
 * @param {number} rozpatie > 0
 */
export function krokSkaly(rozpatie) {
    let krok = Math.pow(10, Math.floor(Math.log10(rozpatie)) - 1);
    for (;;) {
        for (const k of [1, 2, 5]) if (Math.ceil(rozpatie / (k * krok) - 1e-9) <= SKALA_CIAR) return k * krok;
        krok *= 10;
    }
}

/**
 * Čiary skaly od `dole` po `hore` po `krok` (dno len pri osi, ktorá nezačína nulou), jednotka pri hornej čiare.
 * `vrch`: časť výšky nad `hore` (krivky VRCH_KRIVKY, stĺpce 0).
 * @param {{ dole: number, hore: number, krok: number, jed: string, vrch?: number, lenHore?: boolean }} o
 * @returns {CiaraSkaly[]}
 */
export function ciarySkaly({ dole, hore, krok, jed, vrch = 0, lenHore = false }) {
    /** @type {number[]} */ const v = [];
    const prva = dole === 0 ? krok : Math.ceil(dole / krok - 1e-9) * krok;
    for (let x = prva; x <= hore + 1e-9; x += krok) v.push(Math.round(x * 1000) / 1000);
    const ciary = lenHore ? v.slice(-1) : v;
    const y = (/** @type {number} */ x) => Math.round((vrch + (1 - (x - dole) / (hore - dole)) * (1 - vrch)) * 10000) / 100;
    return ciary.map((x, i) => ({ y: y(x), v: cisloSkaly(x), jed: i === ciary.length - 1 ? jed : '' }));
}

/**
 * Skala od nuly pre najväčšiu hodnotu `max` (> 0): vrch zaokrúhlený nahor na krok (2,3 → 3) a čiary.
 * @param {number} max @param {string} jed @param {{ vrch?: number, lenHore?: boolean }} [o]
 */
export function skala(max, jed, o = {}) {
    const krok = krokSkaly(max);
    const hore = Math.ceil(max / krok - 1e-9) * krok;
    return { hore, ciary: ciarySkaly({ dole: 0, hore, krok, jed, ...o }) };
}

/**
 * Skala príkonu v kW (krivky nad osou panelov); pod 1 kW vo W, aby čísla neboli „0,05“. `hore` je vždy v kW.
 * @param {number} maxKw > 0
 */
export function skalaKw(maxKw) {
    if (maxKw >= 1) return skala(maxKw, 'kW', { vrch: VRCH_KRIVKY });
    const s = skala(maxKw * 1000, 'W', { vrch: VRCH_KRIVKY });
    return { hore: s.hore / 1000, ciary: s.ciary };
}

/** Výška textu popisku v grafe (px) s medzerou od čiary. */
const TEXT_PX = 15;
/** Čiara skaly bližšie než toľko px k čiare s popiskom vypadne - tá čiara je skalou sama. */
const BLIZKO_PX = 8;

/**
 * Popisky vodorovných čiar grafu (cieľ, najnižšie, nastavená) bez prekryvu so skalou a krivkou (docs/navrhy/
 * teraz-grafy-skala.html, Kolo 3): popisok je nad svojou čiarou; keď je v jeho pásme iná čiara či bod krivky, ide pod
 * čiaru (`pod`); keď prekáža aj tam, ostane hore a čiary skaly v jeho pásme vypadnú. Čiara skaly bližšie než BLIZKO_PX
 * k čiare s popiskom vypadne vždy. Všetko `y` v % výšky grafu `hPx`; `krivka` sú y bodov krivky pod popiskom.
 * @template {{ y: number }} C
 * @param {{ hPx: number, skala: CiaraSkaly[], ciary: C[], krivka?: (c: C) => number[] }} o
 * @returns {{ skala: CiaraSkaly[], ciary: Array<C & { pod: boolean }> }}
 */
export function rozlozCiary({ hPx, skala: s, ciary, krivka = () => [] }) {
    const px = (/** @type {number} */ y) => (y * hPx) / 100;
    let zostava = s.filter((k) => ciary.every((c) => Math.abs(px(k.y) - px(c.y)) >= BLIZKO_PX));
    const vysledok = ciary.map((c) => {
        const y = px(c.y);
        const pasma = { hore: [y - 1.5 - TEXT_PX, y - 1.5], dole: [y + 1.5, y + 1.5 + TEXT_PX] };
        const v =
            (/** @type {number[]} */ [a, b]) =>
            (/** @type {number} */ q) =>
                q > a && q < b;
        const ine = [...ciary.filter((x) => x !== c).map((x) => px(x.y))];
        const body = krivka(c).map(px);
        const volne = (/** @type {number[]} */ p, /** @type {boolean} */ sSkalou) =>
            p[0] >= -TEXT_PX && p[1] <= hPx + TEXT_PX && ![...ine, ...body, ...(sSkalou ? zostava.map((k) => px(k.y)) : [])].some(v(p));
        const pod = !volne(pasma.hore, true) && volne(pasma.dole, true);
        if (!volne(pod ? pasma.dole : pasma.hore, true)) zostava = zostava.filter((k) => !v(pasma.hore)(px(k.y)));
        return { ...c, pod };
    });
    // Jednotka ide na najvyššiu čiaru, ktorá ostala (horná mohla vypadnúť pri čiare cieľa).
    const jed = s.find((k) => k.jed)?.jed ?? '';
    const vrch = Math.min(...zostava.map((k) => k.y));
    return { skala: zostava.map((k) => ({ ...k, jed: k.y === vrch ? jed : '' })), ciary: vysledok };
}

/**
 * Popisky pri bodoch (teplota teraz) posunuté o najmenej, koľko treba, aby ich pásmo nezakrylo čiaru ani iný popisok.
 * Poradie: prvý popisok má prednosť. `y` a `prekazky` v % výšky grafu `hPx`.
 * @template {{ y: number }} P
 * @param {P[]} popisky @param {number[]} prekazky @param {number} hPx
 * @returns {P[]}
 */
export function uhniPopisky(popisky, prekazky, hPx) {
    const pol = TEXT_PX / 2 + 1; // pol textu a medzera od čiary
    /** @type {number[]} */ const polozene = [];
    return popisky.map((p) => {
        const y0 = (p.y * hPx) / 100;
        const volne = (/** @type {number} */ y) =>
            !prekazky.some((q) => Math.abs((q * hPx) / 100 - y) < pol) && !polozene.some((q) => Math.abs(q - y) < TEXT_PX);
        let y = y0;
        for (let d = 0; d <= hPx; d++) {
            const kand = [y0 - d, y0 + d].filter((q) => q >= pol - TEXT_PX && q <= hPx - pol + TEXT_PX);
            const n = kand.find(volne);
            if (n !== undefined) {
                y = n;
                break;
            }
        }
        polozene.push(y);
        return { ...p, y: Math.round((y / hPx) * 10000) / 100 };
    });
}

/** Vrch stĺpcov 14 dní je o toľko nad najväčším dňom - okrúhly krok skaly by 60 kWh natiahol až na 100. */
const DNI_REZERVA = 0.1;

/**
 * Najmenší okrúhly krok (1, 2 či 5 krát mocnina desiatky, aspoň `min`), pri ktorom sa pod `hore` zmestí najviac SKALA_CIAR
 * čiar - vrch stĺpcov 14 dní nie je na kroku, čiary končia pod ním.
 * @param {number} hore > 0 @param {number} [min]
 */
function krokPod(hore, min = 0) {
    let krok = Math.pow(10, Math.floor(Math.log10(hore)) - 1);
    for (;;) {
        for (const k of [1, 2, 5]) if (k * krok >= min && Math.floor(hore / (k * krok) + 1e-9) <= SKALA_CIAR) return k * krok;
        krok *= 10;
    }
}

/**
 * Deň v stĺpcoch 14 dní: dátum a časti podľa zdroja (`tone` slnko / siet / vt, bez zdroja `hotovo`, behy `beh`) s hodnotou.
 * @typedef {{ d: string, casti: Array<{ tone: string, v: number }> }} DenStlpca
 */

/**
 * Posledných 14 dní v kostre panelov (docs/navrhy/teraz-panely-zladenie.html, C): stĺpce končiace dneškom (dnešok nie je
 * celý, preto je zvýraznený), časti podľa zdroja v % vrchu (najväčší deň + DNI_REZERVA, 14. 12. 2026; čiary skaly z docs/navrhy/teraz-grafy-skala.html, S2), skratky dní
 * pod každým druhým a deň s najväčšou hodnotou (bez dneška) slovom. Deň, ktorý v `dni` nie je, má nulu. Bez jediného
 * nenulového dňa null.
 * @param {DenStlpca[]} dni @param {string} dnes @param {(v: number) => string} hodnota text hodnoty („4,2 kWh“, „2×“)
 * @param {{ jed: string, delitel: number, minKrok?: number }} [os] jednotka skaly, delenie hodnôt (Wh → kWh)
 *   a najmenší krok čiar (počty behov po celých)
 */
export function dniPanela(dni, dnes, hodnota, os = { jed: 'kWh', delitel: 1000 }) {
    const datumy = Array.from({ length: PANEL_DNI }, (_, i) => addDays(dnes, i - PANEL_DNI + 1));
    const den = (/** @type {string} */ d) => dni.find((x) => x.d === d)?.casti.filter((c) => c.v > 0) ?? [];
    const spolu = datumy.map((d) => den(d).reduce((s, c) => s + c.v, 0));
    const max = Math.max(...spolu);
    if (!(max > 0)) return null;
    const vrch = (max / os.delitel) * (1 + DNI_REZERVA);
    const hore = vrch * os.delitel;
    const sk = { ciary: ciarySkaly({ dole: 0, hore: vrch, krok: krokPod(vrch, os.minKrok), jed: os.jed }) };
    const pct = (/** @type {number} */ v) => Math.round((v / hore) * 1000) / 10;
    let top = 0;
    for (let i = 1; i < PANEL_DNI - 1; i++) if (spolu[i] > spolu[top]) top = i;
    const { day, month, dow } = dateParts(datumy[top]);
    return {
        stlpce: datumy.map((d, i) => ({ casti: den(d).map((c) => ({ tone: c.tone, h: pct(c.v) })), dnes: i === PANEL_DNI - 1 })),
        popisky: datumy.map((d, i) => (i % 2 === 1 ? dayNameShort(d) : '')),
        skala: sk.ciary,
        najviac: spolu[top] > 0 ? PANEL_TEXTS.najviac(`${PANEL_TEXTS.vDen[dow]} ${day}. ${month}.`, hodnota(spolu[top])) : '',
    };
}

/** kWh z Wh pre stĺpce 14 dní, „4,2 kWh“. @param {number} wh */
export const kwhDna = (wh) => `${fmt1(wh / 1000)} kWh`;
