// Slnko pre merané spotrebiče (docs/navrhy/slnko-spotrebicov.html, možnosť 3, 9. 12. 2026). Pri každom meraní Huawei
// Durable Object účtu rozdelí slnko, ktoré ostane po zvyšku domu (spotreba domu bez meraných spotrebičov), medzi
// klimatizáciu, bojler, spotrebiče na zásuvkách a auto v poradí SLNKO_SPOTREBICOV.poradie. Každý spotrebič potom pri svojom
// hlásení počíta energiu zo slnka najviac podľa svojho dielu - nič sa nepočíta dvakrát a bez výroby (v noci) nedostane
// slnko nikto, aj keď meranie siete zaostáva za rozbehom spotrebiča. Energia behu sa drží po štvrťhodinách tarify
// ([Wh, Wh zo siete]), z nich appka vie slnko, sieť a drahú sieť. Čisté funkcie - čas a dáta dostanú.

import { AUTO_NABIJA, BOJLER, KLIMA, MINUTES_PER_DAY, SLNKO_SPOTREBICOV, ZASUVKA } from './config.js';
import { localDateKey, localMinutes } from './solar.js';
import { bandAt, scheduleFor } from './tariff.js';

const MIN = 60 * 1000;
const Q = BOJLER.qMin * MIN;
const r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;
const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10;

/**
 * Rozdelenie slnka pri jednom meraní: diel každého spotrebiča v kW (`kw`, kľúče `klima`, `bojler`, `z:<spotrebič>`, `auto`)
 * a slnko, ktoré neostalo nikomu (`volne`). `d`: podiel zvyšku domu zo slnka (0 až 1) - z neho majú slnko vlastné zásuvky,
 * ktoré sú súčasťou domu (docs/navrhy/spotrebice-vlastne.html); meranie spred 11. 12. 2026 ho nemá.
 * @typedef {{ kw: Record<string, number>, volne: number, d?: number }} RozdelenieSlnka
 */
/**
 * Príkon meraných spotrebičov v chvíli merania (kW, čo sa neozýva, je 0); zásuvky so začiatkom behu `od` (ms, bez behu null).
 * @typedef {{ klima: number, bojler: number, zasuvky: Array<{ vec: string, kw: number, od: number | null }>, auto: number }} PrikonySpotrebicov
 */

/**
 * Príkon meraných spotrebičov z posledných hlásení, ktoré drží Worker: klimatizácia zapnutá a ozvaná pred najviac
 * KLIMA.tichoMin, bojler so zapnutým relé pred najviac BOJLER.tichoMin (ako domBezBojlera), zásuvky pred ZASUVKA.ozyvaMin
 * a auto pred AUTO_NABIJA.ozyvaMin minútami. @param {{ klima?: { at: number, pow: boolean, w: number | null } | null,
 *   bojler?: { kontaktAt: number, rele: boolean, w: number } | null,
 *   zasuvky?: Record<string, { at: number, w: number, beh: { at: number } | null }> | null, auto?: { at: number, w: number } | null }} s
 * @param {number} now @returns {PrikonySpotrebicov}
 */
export function prikonySpotrebicov({ klima, bojler, zasuvky, auto }, now) {
    const kw = (/** @type {number | null} */ w) => Math.max(0, w ?? 0) / 1000;
    const cerstve = (/** @type {number} */ at, /** @type {number} */ min) => at > 0 && now - at <= min * MIN;
    return {
        klima: klima && klima.pow && cerstve(klima.at, KLIMA.tichoMin) ? kw(klima.w) : 0,
        bojler: bojler && bojler.rele && cerstve(bojler.kontaktAt, BOJLER.tichoMin) ? kw(bojler.w) : 0,
        zasuvky: Object.entries(zasuvky ?? {}).flatMap(([vec, z]) =>
            cerstve(z.at, ZASUVKA.ozyvaMin) ? [{ vec, kw: kw(z.w), od: z.beh?.at ?? null }] : [],
        ),
        auto: auto && cerstve(auto.at, AUTO_NABIJA.ozyvaMin) ? kw(auto.w) : 0,
    };
}

/**
 * Rozdelí slnko: spotreba domu je výroba mínus dodávka do siete (`sietKw` kladná dodávka, záporný odber), zvyšok domu
 * je ona bez meraných spotrebičov a slnko pre ne je výroba nad zvyškom domu. Dostávajú ho v poradí SLNKO_SPOTREBICOV.poradie
 * (zásuvky medzi sebou podľa začiatku behu), každý najviac svoj príkon. Bez merania null.
 * @param {number | null} vyrobaKw @param {number | null} sietKw @param {PrikonySpotrebicov} p @returns {RozdelenieSlnka | null}
 */
export function rozdelSlnko(vyrobaKw, sietKw, p) {
    if (!cislo(vyrobaKw) || !cislo(sietKw)) return null;
    const zasuvky = [...p.zasuvky]
        .sort((a, b) => (a.od ?? Infinity) - (b.od ?? Infinity))
        .map((z) => /** @type {[string, number]} */ ([`z:${z.vec}`, z.kw]));
    /** @type {Record<string, Array<[string, number]>>} */ const skupiny = {
        klima: [['klima', p.klima]],
        bojler: [['bojler', p.bojler]],
        zasuvky,
        auto: [['auto', p.auto]],
    };
    const rad = SLNKO_SPOTREBICOV.poradie
        .flatMap((s) => skupiny[s] ?? [])
        .map(([k, kw]) => /** @type {[string, number]} */ ([k, Math.max(0, kw)]));
    const spolu = rad.reduce((s, [, kw]) => s + kw, 0);
    const vyroba = Math.max(0, vyrobaKw);
    const zvysok = Math.max(0, vyroba - sietKw - spolu);
    let volne = Math.max(0, vyroba - zvysok);
    /** @type {Record<string, number>} */ const kw = {};
    for (const [k, prikon] of rad) {
        const diel = Math.min(prikon, volne);
        if (diel > 0) kw[k] = r3(diel);
        volne -= diel;
    }
    const d = zvysok > 0 ? Math.min(1, vyroba / zvysok) : vyroba > 0 ? 1 : 0;
    return { kw, volne: r3(Math.max(0, volne)), d: r3(d) };
}

/**
 * Koľko kW slnka smie spotrebič `kluc` počítať: jeho diel a k nemu slnko, ktoré neostalo nikomu (spotrebič, ktorý sa
 * rozbehol po meraní). Rozdelenie staršie než SLNKO_SPOTREBICOV.platnostMin minút či žiadne - null (všetko zo siete).
 * @param {{ at: number, sl?: RozdelenieSlnka | null } | null | undefined} meranie @param {string} kluc @param {number} now
 */
export function slnkoPre(meranie, kluc, now) {
    const sl = meranie?.sl;
    if (!meranie || !sl || now - meranie.at > SLNKO_SPOTREBICOV.platnostMin * MIN) return null;
    return r3((sl.kw[kluc] ?? 0) + sl.volne);
}

/**
 * Podiel zo slnka pre vlastnú zásuvku (súčasť domu): `d` z rozdelenia, ktoré nie je staršie než SLNKO_SPOTREBICOV.platnostMin
 * minút. Bez neho null (všetko zo siete). @param {{ at: number, sl?: RozdelenieSlnka | null } | null | undefined} meranie
 * @param {number} now
 */
export function podielDomu(meranie, now) {
    const d = meranie?.sl?.d;
    return meranie && typeof d === 'number' && now - meranie.at <= SLNKO_SPOTREBICOV.platnostMin * MIN ? d : null;
}

/**
 * Energia zo siete (Wh) z energie `wh` za `hod` hodín, keď spotrebič smie počítať `slnkoKw` slnka; bez rozdelenia všetko.
 * @param {number} wh @param {number} hod @param {number | null} slnkoKw
 */
export const zoSiete = (wh, hod, slnkoKw) => (slnkoKw === null ? wh : Math.min(wh, Math.max(0, wh - slnkoKw * hod * 1000)));

/** Koľko z príkonu `kw` dáva slnko (bez rozdelenia nič). @param {number} kw @param {number | null} slnkoKw */
export const slnkoTeraz = (kw, slnkoKw) => (slnkoKw === null ? 0 : r1(Math.max(0, Math.min(kw, slnkoKw))));

/**
 * Pripočíta energiu `wh` a z nej `siet` zo siete do štvrťhodiny chvíle `at` behu, ktorý začal v `od` (ms). Nové pole.
 * @param {Array<[number, number]>} q @param {number} od @param {number} at @param {number} wh @param {number} siet
 * @returns {Array<[number, number]>}
 */
export function doStvrte(q, od, at, wh, siet) {
    const i = Math.max(0, Math.floor(at / Q) - Math.floor(od / Q));
    const nove = q.map((x) => /** @type {[number, number]} */ ([...x]));
    while (nove.length <= i) nove.push([0, 0]);
    nove[i] = [r1(nove[i][0] + Math.max(0, wh)), r1(nove[i][1] + Math.max(0, siet))];
    return nove;
}

/** @typedef {import('./config.js').Tariff} Tariff */

/** Pásmo tarify v čase `at` (bez tarify null). @param {Tariff | null} tariff @param {number} at @param {string} tz */
export function pasmo(tariff, at, tz) {
    if (!tariff) return null;
    const d = new Date(at);
    return bandAt(tariff, scheduleFor(tariff, localDateKey(d, tz)), Math.min(localMinutes(d, tz), MINUTES_PER_DAY - 1));
}

/**
 * Energia behu podľa zdroja vo Wh zo štvrťhodín `q` behu, ktorý začal v `od` (ms): slnko, sieť mimo drahého pásma a sieť
 * v drahom pásme, a koľko by stálo zo siete to, čo dalo slnko (cena pásma v tej štvrťhodine).
 * @param {number} od @param {Array<[number, number]>} q @param {Tariff | null} tariff @param {string} tz
 */
export function zdrojeBehu(od, q, tariff, tz) {
    const q0 = Math.floor(od / Q);
    return q.reduce(
        (e, [wh, siet], i) => {
            const p = pasmo(tariff, (q0 + i) * Q, tz);
            const s = Math.min(wh, siet);
            const vt = p?.level === 'draha' ? s : 0;
            return {
                slnko: e.slnko + wh - s,
                siet: e.siet + s - vt,
                vt: e.vt + vt,
                uspora: e.uspora + ((wh - s) / 1000) * (p?.price ?? 0),
            };
        },
        { slnko: 0, siet: 0, vt: 0, uspora: 0 },
    );
}

/** Konečné číslo. @param {unknown} v @returns {v is number} */
const cislo = (v) => typeof v === 'number' && Number.isFinite(v);
