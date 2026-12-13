// Vlastné zásuvky na karte Teraz (docs/navrhy/spotrebice-vlastne.html, Kolo 4, variant 2): jedna dlaždica Zásuvky
// (príkon všetkých teraz, kWh dnes a počet zapnutých), panel so zoznamom a panel jednej zásuvky v kostre panelov
// (docs/navrhy/teraz-panely-zladenie.html, C). Appka zásuvky len sleduje - nič neradí. Meno je od človeka, texty bez rodu.
// Čisté funkcie - stav a čas dostanú.

import { MINUTES_PER_DAY, ZASUVKY } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { male } from './messages-teraz.js';
import { localDateKey, localMinutes } from './solar.js';
import { drahaDna, maDrahu } from './teraz-bojler.js';
import { casti, dniPanela, kwhDna, skalaKw, spoluKwh, VRCH_KRIVKY } from './teraz-panel.js';

const MIN = 60 * 1000;

export const TERAZ_ZASUVKY_TEXTS = {
    meno: 'Zásuvky',
    kw: 'kW',
    teraz: (/** @type {string} */ kw) => `${kw} kW teraz`,
    dnes: (/** @type {string} */ kwh) => `${kwh} kWh dnes`,
    zapnute: (/** @type {number} */ n) => (n === 1 ? '1 zapnutá' : n > 1 && n < 5 ? `${n} zapnuté` : `${n} zapnutých`),
    mlci: (/** @type {string} */ n) => `${n} sa neozýva`,
    vetaSpolu: 'Dnes všetky zásuvky spolu.',
    vetaJedna: (/** @type {string} */ kwh) => `Dnes, z toho ${kwh} kWh zo slnka.`,
    vetaBezSlnka: 'Dnes, všetko zo siete.',
    zapnuta: (/** @type {number} */ w) => `Zapnutá · ${Math.round(w)} W`,
    vypnuta: 'Vypnutá',
    neozvala: 'Ešte sa neozvala',
    neozyva: (/** @type {string} */ kedy) => `Neozýva sa od ${kedy}`,
    zoznamMlci: 'mlčí',
    zoznamDnes: (/** @type {string} */ kwh) => `${kwh} kWh dnes`,
};

/** @typedef {import('./zasuvky.js').ZasuvkaInfo} ZasuvkaInfo */

/** Ozýva sa zásuvka? @param {ZasuvkaInfo} z @param {number} now */
const ozyva = (z, now) => z.at !== null && now - z.at <= ZASUVKY.ozyvaMin * MIN;
/** Je zapnutá (ozýva sa a berie aspoň ZASUVKY.zapnutaW)? @param {ZasuvkaInfo} z @param {number} now */
const zapnuta = (z, now) => ozyva(z, now) && z.w >= ZASUVKY.zapnutaW;

/**
 * Energia dneška podľa zdroja (Wh): zo slnka, zo siete a zo siete v drahom pásme tarify (`vt`, ako pri klíme).
 * @param {ZasuvkaInfo[]} zs @param {string} dnes @param {import('./config.js').Tariff} tariff
 */
function energiaDnes(zs, dnes, tariff) {
    const jeDraha = drahaDna(tariff, dnes);
    const e = { slnko: 0, siet: 0, vt: 0 };
    for (const z of zs) {
        z.dnes?.h.forEach((wh, h) => {
            const s = Math.min(wh, z.dnes?.s[h] ?? 0);
            e.slnko += s;
            if (jeDraha(h * 60 + 30)) e.vt += wh - s;
            else e.siet += wh - s;
        });
    }
    return e;
}

/** Podiel v % (pásik), bez energie null. @param {number} cast @param {number} spolu */
const pct = (cast, spolu) => (spolu > 0 ? Math.round((100 * cast) / spolu) : null);

/**
 * Dlaždica Zásuvky (variant 2): veľké číslo príkon všetkých, čo sa ozývajú (kW), malé čísla kWh dnes a počet zapnutých,
 * pásik slnko / sieť / drahá sieť. Keď niektorá zásuvka, ktorá sa už ozvala, mlčí, jantárový rám a výkričník. Bez
 * jedinej zásuvky, ktorá sa kedy ozvala, null.
 * @param {ZasuvkaInfo[] | null | undefined} vlastne @param {Date} now @param {string} tz @param {import('./config.js').Tariff} tariff
 */
export function zasuvkyDlazdica(vlastne, now, tz, tariff) {
    const zs = (vlastne ?? []).filter((z) => z.at !== null);
    if (!zs.length) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const den = localDateKey(now, tz);
    const e = energiaDnes(zs, den, tariff);
    const spolu = e.slnko + e.siet + e.vt;
    // Ten istý súčet ako Energia dnes v paneli - zo zaokrúhlených častí.
    const dnes = spoluKwh(casti(e, maDrahu(tariff, den))).replace(' kWh', '');
    const kw = fmt1(zs.reduce((s, z) => s + (ozyva(z, t) ? z.w : 0), 0) / 1000);
    const pocet = zs.filter((z) => zapnuta(z, t)).length;
    const tiche = zs.filter((z) => !ozyva(z, t));
    return {
        tone: tiche.length ? 'chyba' : 'tiche',
        riadi: 'vyp',
        velky: kw,
        za: T.kw,
        meno: T.meno,
        odr: [T.teraz(kw), T.dnes(dnes), T.zapnute(pocet), ...tiche.map((z) => T.mlci(z.n))],
        mv: [male('kwh', `${dnes} kWh`), male('zasuvka', String(pocet))],
        podiel: pct(e.slnko, spolu),
        draha: pct(e.vt, spolu) ?? 0,
        vykricnik: tiche.length > 0,
    };
}

/**
 * Krivka príkonu dňa (plocha v SVG 0 - 96 × 0 - 40 ako krivka výroby) so skalou (docs/navrhy/teraz-grafy-skala.html, S2):
 * súčet zásuviek po ZASUVKY.bodMin minútach, každá drží svoj posledný bod najviac ZASUVKY.ozyvaMin minút. Bez príkonu null.
 * @param {ZasuvkaInfo[]} zs
 */
export function krivkaPrikonu(zs) {
    const krok = ZASUVKY.bodMin;
    const n = MINUTES_PER_DAY / krok;
    const sucet = Array.from({ length: n }, (_, i) => {
        const m = i * krok;
        return zs.reduce((s, z) => {
            const b = z.body.filter(([bm]) => bm <= m && m - bm < ZASUVKY.ozyvaMin).at(-1);
            return s + (b ? b[1] : 0);
        }, 0);
    });
    const max = Math.max(...sucet);
    if (!(max > 0)) return null;
    const sk = skalaKw(max / 1000);
    const x = (/** @type {number} */ i) => Math.round(((i + 0.5) / n) * 960) / 10;
    const y = (/** @type {number} */ w) => Math.round((40 - (w / 1000 / sk.hore) * 40 * (1 - VRCH_KRIVKY)) * 10) / 10;
    return { d: `M0 40${sucet.map((w, i) => ` L${x(i)} ${y(w)}`).join('')} L96 40 Z`, skala: sk.ciary };
}

/** Posledných 14 dní: dni zásuviek sčítané, slnko a sieť; dnešok z hodín. @param {ZasuvkaInfo[]} zs @param {string} dnes */
function dni14(zs, dnes) {
    /** @type {Map<string, { s: number, wh: number }>} */
    const dni = new Map();
    const pridaj = (/** @type {string} */ d, /** @type {number} */ wh, /** @type {number} */ s) => {
        const x = dni.get(d) ?? { s: 0, wh: 0 };
        dni.set(d, { s: x.s + s, wh: x.wh + wh });
    };
    for (const z of zs) {
        z.dni.forEach((d) => pridaj(d.d, d.wh, d.s));
        if (z.dnes) pridaj(dnes, sum(z.dnes.h), sum(z.dnes.s));
    }
    const stlpce = [...dni].map(([d, x]) => ({
        d,
        casti: [
            { tone: 'slnko', v: Math.min(x.s, x.wh) },
            { tone: 'siet', v: Math.max(0, x.wh - x.s) },
        ],
    }));
    return dniPanela(stlpce, dnes, kwhDna);
}

const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);

/** Čas: „10:32“ dnes, inak aj s dátumom. @param {number} at @param {Date} now @param {string} tz */
function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

/** Spoločné časti panelov: energia so súčtom a 14 dní. @param {ZasuvkaInfo[]} zs @param {Date} now @param {string} tz @param {import('./config.js').Tariff} tariff */
function spolocne(zs, now, tz, tariff) {
    const dnes = localDateKey(now, tz);
    const e = energiaDnes(zs, dnes, tariff);
    const c = casti(e, maDrahu(tariff, dnes));
    return { e, energia: c, spolu: spoluKwh(c), dni: dni14(zs, dnes), krivka: krivkaPrikonu(zs) };
}

/**
 * Panel Zásuvky (ťuk na dlaždicu): koľko je zapnutých a príkon, kWh dnes spolu, krivka príkonu, zoznam (ťuk otvorí zásuvku),
 * energia a 14 dní. Bez zásuvky null.
 * @param {ZasuvkaInfo[] | null | undefined} vlastne @param {Date} now @param {string} tz @param {import('./config.js').Tariff} tariff
 */
export function zasuvkyPanel(vlastne, now, tz, tariff) {
    const zs = vlastne ?? [];
    if (!zs.length) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const p = spolocne(zs, now, tz, tariff);
    const w = zs.reduce((s, z) => s + (ozyva(z, t) ? z.w : 0), 0);
    return {
        nadpis: T.meno,
        pod: `${T.zapnute(zs.filter((z) => zapnuta(z, t)).length)} · ${Math.round(w)} W`,
        velke: p.spolu,
        veta: T.vetaSpolu,
        krivka: p.krivka,
        zoznam: zs.map((z) => ({
            k: z.k,
            n: z.n,
            vec: `zv:${z.k}`,
            w: ozyva(z, t) ? `${Math.round(z.w)} W` : T.zoznamMlci,
            ticho: !ozyva(z, t),
            kwh: T.zoznamDnes(fmt1(sum(z.dnes?.h ?? []) / 1000)),
        })),
        energia: p.energia,
        spolu: p.spolu,
        dni: p.dni,
    };
}

/**
 * Panel jednej zásuvky (`zv:<kľúč>`, kostra panelov): stav s príkonom, kWh dnes a koľko zo slnka, krivka príkonu,
 * energia a 14 dní. Zásuvka mimo zoznamu null.
 * @param {ZasuvkaInfo[] | null | undefined} vlastne @param {string} k @param {Date} now @param {string} tz
 * @param {import('./config.js').Tariff} tariff
 */
export function zasuvkaPanel(vlastne, k, now, tz, tariff) {
    const z = (vlastne ?? []).find((x) => x.k === k);
    if (!z) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const p = spolocne([z], now, tz, tariff);
    const pod = z.at === null ? T.neozvala : !ozyva(z, t) ? T.neozyva(kedy(z.at, now, tz)) : zapnuta(z, t) ? T.zapnuta(z.w) : T.vypnuta;
    return {
        nadpis: z.n,
        pod,
        velke: p.spolu,
        veta: p.e.slnko >= 50 ? T.vetaJedna(fmt1(p.e.slnko / 1000)) : T.vetaBezSlnka,
        krivka: p.krivka,
        zoznam: [],
        energia: p.energia,
        spolu: p.spolu,
        dni: p.dni,
    };
}
