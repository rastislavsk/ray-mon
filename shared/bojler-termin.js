// Bojler nahriaty do času (docs/navrhy/bojler-termin.html): termín a objem z Nastavenia, úseky ohrevu (príkon bojlera) a vstupy
// dňa od telefónu - čakaný prebytok bez bojlera a cena siete po štvrťhodinách (vstupTerminu v shared/plan-dna.js). Kedy bojler
// hreje, od 2. 12. 2026 rozhoduje plán ohrevu M2 (shared/bojler-m2.js, docs/navrhy/bojler-m2.html). Čisté funkcie.

import { BOJLER, BOJLER_TERMIN, DEVICES, MINUTES_PER_DAY } from './config.js';
import { DATE_RE, isObj } from './valid.js';

const T = BOJLER_TERMIN;
const MIN = 60 * 1000;
const STVRTI = MINUTES_PER_DAY / T.stvrtMin;
/** Príkon bojlera, kým ho zásuvka nezmerala pri ohreve (W). */
const PRIKON_W = /** @type {(typeof DEVICES)[number]} */ (DEVICES.find((d) => d.name === 'Bojler')).powerKw * 1000;

/**
 * Úseky ohrevu pre naučenú rýchlosť (R1): začatý úsek (`zac`: kedy, teplota a posledné hlásenie), posledné rýchlosti v °C za
 * hodinu (`r`) a príkon pri poslednom ohreve vo W (`p`).
 * @typedef {{ zac: { at: number, t: number, posl: number } | null, r: number[], p: number | null }} Rychlosti
 */

/** @type {Rychlosti} */
export const RYCHLOSTI_ZACIATOK = { zac: null, r: [], p: null };

/**
 * Hlásenie zásuvky do úsekov ohrevu: úsek začne, keď bojler hreje a teplomer hlási, a skončí, keď prestane hriať. Rýchlosť
 * úseku (rast teploty za hodinu) pribudne, len keď trval aspoň `minUsekMin` a voda stúpla aspoň o `minRastC`. Úsek
 * s medzerou v hláseniach dlhšou než BOJLER.tichoMin (zásuvka bez spojenia) či bez teploty sa zahodí.
 * @param {Rychlosti} s @param {{ hreje: boolean, t: number | null, w: number, at: number }} h @returns {Rychlosti}
 */
export function krokRychlosti(s, h) {
    const p = h.hreje ? Math.round(h.w) : s.p;
    const zac = s.zac !== null && h.at - s.zac.posl <= BOJLER.tichoMin * MIN ? s.zac : null;
    if (h.hreje && h.t !== null) return { ...s, p, zac: zac ? { ...zac, posl: h.at } : { at: h.at, t: h.t, posl: h.at } };
    const r = zac && !h.hreje && h.t !== null ? rychlostUseku(zac, h.t, h.at) : null;
    return { p, zac: null, r: r === null ? s.r : [...s.r, r].slice(-T.behov) };
}

/**
 * Rýchlosť skončeného úseku v °C za hodinu, alebo null, keď je krátky, bez rastu či nezmyselná.
 * @param {{ at: number, t: number }} zac @param {number} t @param {number} at
 */
function rychlostUseku(zac, t, at) {
    const min = (at - zac.at) / MIN;
    const rast = t - zac.t;
    const r = Math.round((rast / (min / 60)) * 10) / 10;
    return min >= T.minUsekMin && rast >= T.minRastC && r >= T.rychlostMin && r <= T.rychlostMax ? r : null;
}

/** Príkon bojlera pri ohreve vo W: naposledy zmeraný, inak z DEVICES. @param {Rychlosti | null | undefined} s */
export const prikonBojlera = (s) => s?.p ?? PRIKON_W;

/**
 * Termín (minúta dňa) z Nastavenia či od appky: celé minúty po `krokMin` od `odMin` do `doMin`, inak null.
 * @param {unknown} m @returns {number | null}
 */
export const terminZ = (m) =>
    typeof m === 'number' && Number.isInteger(m) && m >= T.odMin && m <= T.doMin && m % T.krokMin === 0 ? m : null;

/** Termín o krok neskôr (`smer` 1) či skôr (-1), v rozsahu. @param {number} m @param {1 | -1} smer */
export const posunTermin = (m, smer) => Math.min(T.doMin, Math.max(T.odMin, m + smer * T.krokMin));

/**
 * Objem bojlera v litroch (R2): celé litre po `objemKrokL` od `objemMinL` do `objemMaxL`, inak null (nezadaný).
 * @param {unknown} l @returns {number | null}
 */
export const objemZ = (l) =>
    typeof l === 'number' && Number.isInteger(l) && l >= T.objemMinL && l <= T.objemMaxL && l % T.objemKrokL === 0 ? l : null;

/**
 * Objem o krok vyššie (`smer` 1) či nižšie (-1): z nezadaného nahor `objemStartL`, pod `objemMinL` nezadaný.
 * @param {number | null} l @param {1 | -1} smer @returns {number | null}
 */
export function posunObjem(l, smer) {
    if (l === null) return smer > 0 ? T.objemStartL : null;
    if (smer < 0 && l <= T.objemMinL) return null;
    return Math.min(T.objemMaxL, l + smer * T.objemKrokL);
}

/**
 * Vstupy dňa od telefónu (D2): dátum, čakaný prebytok bez bojlera (kW) a cena siete po štvrťhodinách celého dňa. Od tarify
 * po zložkách (docs/navrhy/bojler-m2.html, C2) je cena bez paušálov a `slnko` hodnota kWh prebytku (cenyRiadenia). `vt`:
 * po štvrťhodinách 1 v drahom pásme tarify, inak 0 - vtedy bojler zo siete nehreje (docs/navrhy/bojler-najnizsia.html);
 * staršia appka ho neposiela.
 * @typedef {{ d: string, free: number[], cena: number[], slnko?: number, vt?: number[] }} Vstupy
 */

/**
 * Vstupy dňa z dopytu telefónu (nedôveryhodné), alebo null: dátum, dve polia po `STVRTI` čísel, prebytok 0 až 100 kW,
 * cena nezáporná. Čísla sa zaokrúhlia na tisíciny.
 * @param {unknown} raw @returns {Vstupy | null}
 */
export function vstupyZ(raw) {
    if (!isObj(raw) || typeof raw.d !== 'string' || !DATE_RE.test(raw.d)) return null;
    const pole = (/** @type {unknown} */ a, /** @type {number} */ max) =>
        Array.isArray(a) && a.length === STVRTI && a.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max)
            ? a.map((x) => Math.round(x * 1000) / 1000)
            : null;
    const free = pole(raw.free, 100);
    const cena = pole(raw.cena, 1e6);
    const slnko =
        typeof raw.slnko === 'number' && Number.isFinite(raw.slnko) && raw.slnko >= 0
            ? { slnko: Math.round(raw.slnko * 10000) / 10000 }
            : {};
    const vt = Array.isArray(raw.vt) && raw.vt.length === STVRTI && raw.vt.every((x) => x === 0 || x === 1) ? { vt: raw.vt } : {};
    return free && cena ? { d: raw.d, free, cena, ...slnko, ...vt } : null;
}

/**
 * Vstupy, ktoré telefón naposledy poslal: k nim kľúč stavu (predpoveď, behy spotrebičov) a kedy.
 * @typedef {Vstupy & { kluc: string, at: number }} Poslane
 */

/**
 * Poslať vstupy dňa Workerovi? Prvé, v inom dni, s inou cenou či inou predpoveďou alebo behmi spotrebičov (`kluc`) hneď,
 * inak zmenený prebytok najskôr po `posielanieMin` minútach od posledného poslania; nezmenené nikdy.
 * @param {Poslane | null} pred @param {Vstupy} v @param {string} kluc @param {number} at
 */
export function poslatVstupy(pred, v, kluc, at) {
    if (!pred || pred.d !== v.d || pred.kluc !== kluc || pred.cena.join() !== v.cena.join()) return true;
    return pred.free.join() !== v.free.join() && at - pred.at >= T.posielanieMin * MIN;
}

/**
 * Deň termínu v objekte (`tm:`): dátum a či už odišlo oznámenie, že v termíne zásuvka mlčala (budík objektu, terminAlarm).
 * @typedef {{ d: string, nasilu: boolean, hotovo: boolean, oznam: boolean, nahriata?: boolean }} DenTerminu
 */
