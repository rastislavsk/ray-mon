// Nabíjanie auta zo Shelly 3EM na ističi wallboxu (docs/navrhy/auto-shelly-3em.html, A + R2 + T1 + P2 + O1 + H2, 6. 12. 2026).
// Skript v 3EM (shared/auto-skript.js) každú minútu pošle príkon, fázy a počítadlo energie; Durable Object účtu
// (worker/src/ucet.js) z hlásení posunie stav nabíjania (krokAuta) a body príkonu (pridajBodAuta). Pri začiatku a konci pošle
// telefónom push (texty v shared/messages-oznamenia.js). Appka si stav vezme cez /auto: dlaždica Auto na karte Teraz je
// počas nabíjania zapnutá ako spotrebič a panel Auto ukáže beh, os dňa s príkonom auta nad výrobou a behy. Podiel slnka je
// z merania Huawei: auto je posledné v rade, zo siete je najviac to, čo dom berie zo siete. Čisté funkcie - čas a dáta
// prichádzajú ako parametre.

import { AUTO_NABIJA, BOJLER, MINUTES_PER_DAY } from './config.js';
import { dayNameShort, fmt1, minutesToTimeStr } from './format.js';
import { male } from './messages-teraz.js';
import { money } from './messages-zaklad.js';
import { kmOf } from './mozem-jadro.js';
import { localDateKey, localMinutes } from './solar.js';
import { bandAt, scheduleFor } from './tariff.js';
import { maDrahu } from './teraz-bojler.js';
import { casti, dniPanela, krivkaVyroby, kwhDna, PANEL_TEXTS, spoluKwh } from './teraz-panel.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;
const DEN = MINUTES_PER_DAY * MIN;
const Q = BOJLER.qMin * MIN;

/** ID zariadenia Shelly (napr. shelly3em63g3-8cbfea9a1b2c): len písmená, číslice a pomlčky. */
const ID_ZARIADENIA = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Beh nabíjania: začiatok `m` a koniec `k` (ms; null - ešte sa nabíja), energia `wh` a z toho zo siete `whSiet`, príkon
 * auta pri poslednom hlásení `kw` a energia po štvrťhodinách tarify `q` ([Wh, Wh zo siete], prvá je štvrťhodina začiatku).
 * @typedef {{ m: number, k: number | null, wh: number, whSiet: number, kw: number, q: Array<[number, number]> }} BehAuta
 */
/** Hlásenie 3EM: zariadenie, čas, príkon spolu (W), počítadlo energie (Wh) a príkon po fázach (W). @typedef {{ id: string, at: number, w: number, e: number, f: number[] }} HlasenieAuta */
/**
 * Stav v Durable Objecte: zariadenie a posledné hlásenie (bez Shelly `id` null a `at` 0), koľko hlásení za sebou bolo nad
 * AUTO_NABIJA.zapW pred začiatkom behu (`nad`, prvé z nich `od` s počítadlom `e0`), začiatok prestávky v behu (`pod`)
 * a behy za AUTO_NABIJA.dni dní.
 * @typedef {{ id: string | null, at: number, w: number, e: number, f: number[], nad: number, od: number | null, e0: number,
 *   pod: number | null, behy: BehAuta[] }} StavAuta
 */
/** Body príkonu auta: [minúta od 1970, W]. @typedef {Array<[number, number]>} BodyAuta */
/**
 * Čo appka dostane z /auto: posledné hlásenie Shelly (`at` 0 - ešte sa neozval), príkon spolu a po fázach, behy a dnešné
 * body príkonu [minúta dňa, W].
 * @typedef {{ at: number, w: number, f: number[], behy: BehAuta[], body: Array<[number, number]> }} AutoInfo
 */
/** Začiatok či koniec nabíjania pre oznámenie; `slnkoKw` - koľko z príkonu auta teraz dáva slnko. @typedef {{ zacal: boolean, beh: BehAuta, slnkoKw: number }} ZmenaAuta */

/** @type {StavAuta} */
export const AUTO_ZACIATOK = { id: null, at: 0, w: 0, e: 0, f: [], nad: 0, od: null, e0: 0, pod: null, behy: [] };

/** Na desatiny. @param {number} x */
const r1 = (x) => Math.round(x * 10) / 10;
/** Číslo, inak null. @param {unknown} x */
const cislo = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/**
 * Hlásenie od skriptu (nedôveryhodné), inak null. Príkon a fázy berie v absolútnej hodnote - 3EM zapojený opačne ukazuje
 * odber záporne (skript preto posiela aj počítadlo vrátenej energie). @param {Record<string, unknown>} raw @param {number} at
 * @returns {HlasenieAuta | null}
 */
export function hlasenieAutaZ(raw, at) {
    const w = cislo(raw.w);
    const e = cislo(raw.e);
    if (typeof raw.id !== 'string' || !ID_ZARIADENIA.test(raw.id) || w === null || e === null) return null;
    const f = Array.isArray(raw.f) ? raw.f.slice(0, 3).map(cislo) : [];
    return {
        id: raw.id,
        at,
        w: Math.abs(w),
        e: Math.max(0, e),
        f: f.every((x) => x !== null) ? f.map((x) => Math.abs(/** @type {number} */ (x))) : [],
    };
}

/** Beh z uloženého stavu či odpovede Workera, inak null. @param {unknown} b @returns {BehAuta | null} */
function behZ(b) {
    if (!isObj(b)) return null;
    const [m, wh, whSiet, kw] = [b.m, b.wh, b.whSiet, b.kw].map(cislo);
    const k = b.k === null ? null : cislo(b.k);
    const q = Array.isArray(b.q) && b.q.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => cislo(y) !== null)) ? b.q : null;
    if (m === null || wh === null || whSiet === null || kw === null || (b.k !== null && k === null) || !q) return null;
    return { m, k, wh, whSiet, kw, q: /** @type {Array<[number, number]>} */ (q) };
}

/**
 * Stav z úložiska objektu. Stav odhadu zo spotreby domu (pred 6. 12. 2026, bez `id`) dá len svoje behy (H2) - otvorený
 * beh uzavrie posledným meraním odhadu, nech nevisí ako nabíjanie. @param {unknown} raw @returns {StavAuta}
 */
export function stavAutaZ(raw) {
    if (!isObj(raw) || !Array.isArray(raw.behy)) return AUTO_ZACIATOK;
    const behy = /** @type {BehAuta[]} */ (raw.behy.map(behZ).filter((b) => b !== null));
    if (typeof raw.id === 'string') return { ...AUTO_ZACIATOK, ...raw, behy };
    const at = cislo(raw.at) ?? 0;
    return { ...AUTO_ZACIATOK, behy: behy.map((b) => (b.k === null ? { ...b, k: Math.max(b.m, at), kw: 0 } : b)) };
}

/**
 * Prijme objekt hlásenie zariadenia `h`? Auto meria jedno zariadenie: iné až vtedy, keď prvé mlčí dlhšie než
 * AUTO_NABIJA.ozyvaMin. @param {StavAuta} s @param {HlasenieAuta} h
 */
export const prijmiAuto = (s, h) => !s.id || s.id === h.id || h.at - s.at > AUTO_NABIJA.ozyvaMin * MIN;

/**
 * Pripočíta behu energiu `wh` za čas `od` - `po` (ms) pri príkone auta `kw`. Zo siete je to, čo dom berie zo siete
 * (`sietKw` z merania Huawei, kladná dodávka, záporný odber), najviac energia auta; bez merania všetko zo siete. Celý
 * úsek ide do štvrťhodiny jeho stredu.
 * @param {BehAuta} beh @param {{ od: number, po: number, wh: number, kw: number, sietKw: number | null }} u @returns {BehAuta}
 */
function pripocitaj(beh, { od, po, wh, kw, sietKw }) {
    const h = Math.max(0, po - od) / (60 * MIN);
    const siet = sietKw === null ? wh : Math.min(wh, Math.max(0, -sietKw) * h * 1000);
    const i = Math.max(0, Math.floor((od + po) / 2 / Q) - Math.floor(beh.m / Q));
    const q = beh.q.map((x) => /** @type {[number, number]} */ ([...x]));
    while (q.length <= i) q.push([0, 0]);
    q[i] = [r1(q[i][0] + wh), r1(q[i][1] + siet)];
    return { ...beh, wh: r1(beh.wh + wh), whSiet: r1(beh.whSiet + siet), kw: r1(kw), q };
}

/** Koľko z príkonu auta `kw` dáva slnko pri dodávke do siete `sietKw` (bez merania nič). @param {number} kw @param {number | null} sietKw */
const slnkoTeraz = (kw, sietKw) => (sietKw === null ? 0 : r1(Math.max(0, kw - Math.max(0, -sietKw))));

/**
 * Stav nabíjania po hlásení 3EM `h` (R2). Bez behu: príkon aspoň AUTO_NABIJA.zapW v AUTO_NABIJA.potvrdenie hláseniach
 * za sebou začne beh od prvého z nich. V behu: príkon pod AUTO_NABIJA.vypW je prestávka; prestávka aspoň
 * AUTO_NABIJA.pauzaMin minút beh skončí jej začiatkom, kratšia ho nepreruší. Energia je rozdiel počítadla medzi hláseniami;
 * medzera nad AUTO_NABIJA.tichoMin (alebo počítadlo, ktoré kleslo - reštart) sa nepočíta a otvorený beh uzavrie poslednou
 * chvíľou s príkonom, bez oznámenia. `sietKw`: dodávka do siete z merania Huawei, ak je čerstvé, inak null.
 * @param {StavAuta} s @param {HlasenieAuta} h @param {number | null} sietKw
 * @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }}
 */
export function krokAuta(s, h, sietKw) {
    if (h.at <= s.at) return { stav: s, zmena: null };
    const spojite = s.id !== null && h.at - s.at <= AUTO_NABIJA.tichoMin * MIN && h.e >= s.e;
    const behy = s.behy.filter((b) => (b.k ?? h.at) >= h.at - AUTO_NABIJA.dni * DEN).slice(-AUTO_NABIJA.maxBehov);
    const posl = behy[behy.length - 1];
    const otvoreny = posl && posl.k === null ? posl : null;
    const zaklad = { id: h.id, at: h.at, w: h.w, e: h.e, f: h.f };
    if (otvoreny && spojite) return vBehu(s, { behy, beh: otvoreny, h, zaklad, sietKw });
    // Po medzere sa otvorený beh uzavrie poslednou chvíľou s príkonom.
    const uzavrete = otvoreny ? [...behy.slice(0, -1), { ...otvoreny, k: Math.max(otvoreny.m, s.pod ?? s.at), kw: 0 }] : behy;
    return predBehom(s, { behy: uzavrete, h, zaklad, sietKw, spojite });
}

/**
 * Hlásenie bez behu: počíta hlásenia nad AUTO_NABIJA.zapW za sebou, po AUTO_NABIJA.potvrdenie začne beh od prvého z nich
 * s energiou od jeho počítadla. @param {StavAuta} s
 * @param {{ behy: BehAuta[], h: HlasenieAuta, zaklad: Pick<StavAuta, 'id' | 'at' | 'w' | 'e' | 'f'>, sietKw: number | null, spojite: boolean }} k
 * @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }}
 */
function predBehom(s, { behy, h, zaklad, sietKw, spojite }) {
    const nad = h.w >= AUTO_NABIJA.zapW ? (spojite ? s.nad : 0) + 1 : 0;
    const od = nad === 1 ? h.at : nad ? s.od : null;
    const e0 = nad === 1 ? h.e : s.e0;
    if (nad < AUTO_NABIJA.potvrdenie || od === null) return { stav: { ...zaklad, nad, od, e0, pod: null, behy }, zmena: null };
    const beh = pripocitaj(
        { m: od, k: null, wh: 0, whSiet: 0, kw: 0, q: [] },
        { od, po: h.at, wh: Math.max(0, h.e - e0), kw: h.w / 1000, sietKw },
    );
    return {
        stav: { ...zaklad, nad: 0, od: null, e0: 0, pod: null, behy: [...behy, beh] },
        zmena: { zacal: true, beh, slnkoKw: slnkoTeraz(beh.kw, sietKw) },
    };
}

/**
 * Hlásenie počas behu `beh` hneď po predošlom: energia pribudne, príkon pod AUTO_NABIJA.vypW začne či predĺži prestávku,
 * dosť dlhá prestávka beh uzavrie jej začiatkom. @param {StavAuta} s
 * @param {{ behy: BehAuta[], beh: BehAuta, h: HlasenieAuta, zaklad: Pick<StavAuta, 'id' | 'at' | 'w' | 'e' | 'f'>, sietKw: number | null }} k
 * @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }}
 */
function vBehu(s, { behy, beh, h, zaklad, sietKw }) {
    const dalej = pripocitaj(beh, { od: s.at, po: h.at, wh: h.e - s.e, kw: h.w / 1000, sietKw });
    const pod = h.w >= AUTO_NABIJA.vypW ? null : (s.pod ?? h.at);
    const stav = { ...zaklad, nad: 0, od: null, e0: 0, pod };
    if (pod === null || h.at - pod < AUTO_NABIJA.pauzaMin * MIN)
        return { stav: { ...stav, behy: [...behy.slice(0, -1), dalej] }, zmena: null };
    const hotovy = { ...dalej, k: pod, kw: 0 };
    return { stav: { ...stav, pod: null, behy: [...behy.slice(0, -1), hotovy] }, zmena: { zacal: false, beh: hotovy, slnkoKw: 0 } };
}

/**
 * Pridá bod príkonu auta (P2): najviac raz za AUTO_NABIJA.bodKrokMin minút, pri začiatku či konci odberu (prah
 * AUTO_NABIJA.vypW) hneď, aby krivka mala hrany. Body staršie než AUTO_NABIJA.bodyDni dní zahodí.
 * @param {BodyAuta} body @param {number} at @param {number} w @returns {BodyAuta}
 */
export function pridajBodAuta(body, at, w) {
    const min = Math.floor(at / MIN);
    const posl = body[body.length - 1];
    const skok = posl && posl[1] >= AUTO_NABIJA.vypW !== w >= AUTO_NABIJA.vypW;
    if (posl && min <= posl[0]) return body;
    if (posl && !skok && min - posl[0] < AUTO_NABIJA.bodKrokMin) return body;
    const od = min - AUTO_NABIJA.bodyDni * MINUTES_PER_DAY;
    return [...body.filter(([m]) => m > od), [min, Math.round(w)]];
}

/** Dnešné body pre appku: [minúta dňa, W]. @param {BodyAuta} body @param {Date} now @param {string} tz @returns {Array<[number, number]>} */
export function bodyAutaDna(body, now, tz) {
    const dnes = localDateKey(now, tz);
    return body.filter(([m]) => localDateKey(new Date(m * MIN), tz) === dnes).map(([m, w]) => [localMinutes(new Date(m * MIN), tz), w]);
}

/** Ozýva sa Shelly pri wallboxe (hlásenie najviac AUTO_NABIJA.ozyvaMin staré)? @param {{ at: number } | null | undefined} s @param {number} now */
export const autoMeria = (s, now) => !!s && s.at > 0 && now - s.at <= AUTO_NABIJA.ozyvaMin * MIN;

/** Shelly sa už ozval, ale teraz mlčí (Off-line). @param {{ at: number } | null | undefined} s @param {number} now */
export const autoMlci = (s, now) => !!s && s.at > 0 && !autoMeria(s, now);

/** Príkon auta v kW, kým sa Shelly ozýva - do spotreby domu nepatrí, ako bojler. @param {{ at: number, w: number } | null | undefined} s @param {number} now */
export const prikonAutaKw = (s, now) => (s && autoMeria(s, now) ? s.w / 1000 : 0);

/** Má oznámenie v čase `at` prísť potichu (N3, AUTO_NABIJA.nocOd - nocDo)? @param {number} at @param {string} tz */
export function autoTiche(at, tz) {
    const h = Math.floor(localMinutes(new Date(at), tz) / 60);
    return h >= AUTO_NABIJA.nocOd || h < AUTO_NABIJA.nocDo;
}

/** Stav nabíjania z odpovede Workera (/auto), inak null. @param {unknown} raw @returns {AutoInfo | null} */
export function autoInfoZ(raw) {
    if (!isObj(raw) || cislo(raw.at) === null || !Array.isArray(raw.behy)) return null;
    const behy = raw.behy.map(behZ);
    if (!behy.every((b) => b !== null)) return null;
    const f = Array.isArray(raw.f) && raw.f.every((x) => cislo(x) !== null) ? /** @type {number[]} */ (raw.f) : [];
    const body = Array.isArray(raw.body)
        ? /** @type {Array<[number, number]>} */ (
              raw.body.filter((b) => Array.isArray(b) && b.length === 2 && b.every((x) => cislo(x) !== null))
          )
        : [];
    return { at: /** @type {number} */ (raw.at), w: cislo(raw.w) ?? 0, f, behy: /** @type {BehAuta[]} */ (behy), body };
}

/**
 * Beh, ktorý sa práve nabíja: otvorený posledný beh, kým sa Shelly ozýva. @param {AutoInfo | null | undefined} info
 * @param {number} now @returns {BehAuta | null}
 */
export function nabijaSa(info, now) {
    const b = info?.behy[info.behy.length - 1];
    return info && b && b.k === null && autoMeria(info, now) ? b : null;
}

/** km energie behu (kmOf: nadol na desiatky). @param {BehAuta} b */
export const kmBehu = (b) => kmOf(b.wh / 1000);

/** Čas v pásme elektrárne. @param {number} at @param {string} tz */
const hm = (at, tz) => minutesToTimeStr(localMinutes(new Date(at), tz));

/** Ako dlho mlčí: „12 min“, „3 h“. @param {number} ms */
const ticho = (ms) => (ms < 60 * MIN ? `${Math.max(0, Math.floor(ms / MIN))} min` : `${Math.floor(ms / (60 * MIN))} h`);

export const AUTO_NABIJA_TEXTS = {
    nadpis: 'Auto',
    od: (/** @type {string} */ cas) => `nabíja sa od ${cas}`,
    kw: (/** @type {number} */ kw) => `${fmt1(kw)} kW`,
    nenabija: 'Nenabíja sa',
    naposledy: (/** @type {string} */ kedy) => `Nenabíja sa · naposledy ${kedy}`,
    mlci: (/** @type {string} */ kedy) => `Shelly pri wallboxe sa neozýva od ${kedy}`,
    menoMlci: 'Off-line',
    bezSpojenia: 'Shelly pri wallboxe sa neozýva',
    vTomto: 'v tomto behu',
    zoSlnka: (/** @type {number} */ pct) => `${pct} % zo slnka`,
    dnes: 'dnes',
    vcera: 'včera',
    slnkoDnes: 'Slnko by dnes dalo',
    tyzden: 'Zo slnka za 7 dní',
    usetrene: (/** @type {string} */ suma) => `ušetrené ≈ ${suma}`,
    oznamZ: 'Oznámiť začiatok',
    oznamK: 'Oznámiť koniec',
    zakazane: 'Oznámenia sú v prehliadači zakázané. Povoľ ich v nastavení stránky.',
    chyba: 'Nepodarilo sa uložiť. Skús to znova.',
    podrobnosti: 'Podrobnosti',
    prikon: 'Príkon teraz',
    fazy: 'Fázy L1 · L2 · L3',
    ozval: 'Shelly sa ozval',
    meria: 'Meria Shelly 3EM na ističi wallboxu.',
    osPopis: 'Os dňa: výroba, príkon auta a nabíjanie',
};

/**
 * Dlaždica auta počas nabíjania (T1): veľké km, ktoré v behu pribudli, a malé čísla od kedy a akým príkonom. Biely kruh
 * zapnutého spotrebiča robí `zapnuty` (render/teraz.js). @param {BehAuta} b @param {string} tz
 */
export function autoDlazdicaNabija(b, tz) {
    const T = AUTO_NABIJA_TEXTS;
    return {
        velky: `+${kmBehu(b)}`,
        za: 'km',
        meno: T.nadpis,
        odr: [T.od(hm(b.m, tz)), T.kw(b.kw)],
        // Na dlaždici len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): od kedy a akým príkonom.
        mv: [male('start', hm(b.m, tz)), male('kwh', T.kw(b.kw))],
        podiel: b.wh > 0 ? Math.round((100 * (b.wh - Math.min(b.wh, b.whSiet))) / b.wh) : null,
        zapnuty: true,
    };
}

/**
 * Dlaždica auta, keď Shelly pri wallboxe mlčí: jantárový rám (`tone` chyba), meno Off-line a ako dlho mlčí; veľké číslo
 * ostáva auto zo slnka. @param {AutoInfo} info @param {number} now
 */
export function autoDlazdicaMlci(info, now) {
    const T = AUTO_NABIJA_TEXTS;
    const dlho = ticho(now - info.at);
    return { tone: 'chyba', meno: T.menoMlci, mv: [male('ticho', dlho)], odr: [T.bezSpojenia, dlho] };
}

/** @typedef {import('./config.js').Tariff} Tariff */
/** @typedef {import('./teraz-panel.js').Ton} Ton */

/** Pásmo tarify v čase `at` (bez tarify null). @param {Tariff | null} tariff @param {number} at @param {string} tz */
function pasmo(tariff, at, tz) {
    if (!tariff) return null;
    const d = new Date(at);
    return bandAt(tariff, scheduleFor(tariff, localDateKey(d, tz)), Math.min(localMinutes(d, tz), MINUTES_PER_DAY - 1));
}

/**
 * Energia behu podľa zdroja vo Wh: slnko, sieť mimo drahého pásma a sieť v drahom pásme (po štvrťhodinách `q`),
 * a koľko by stálo zo siete to, čo dalo slnko (cena pásma v tej štvrťhodine). @param {BehAuta} b @param {Tariff | null} tariff
 * @param {string} tz
 */
function energiaBehu(b, tariff, tz) {
    const q0 = Math.floor(b.m / Q);
    return b.q.reduce(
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

/** Kedy: „dnes 13:20“, „včera 22:05“, inak skratka dňa. @param {number} at @param {Date} now @param {string} tz */
function kedy(at, now, tz) {
    const T = AUTO_NABIJA_TEXTS;
    const d = localDateKey(new Date(at), tz);
    const dnes = localDateKey(now, tz);
    const vcera = localDateKey(new Date(now.getTime() - DEN), tz);
    return `${d === dnes ? T.dnes : d === vcera ? T.vcera : dayNameShort(d)} ${hm(at, tz)}`;
}

/** Pozícia minúty dňa na osi 0 - 24 h v %. @param {number} m */
const naOsi = (m) => Math.round((Math.min(MINUTES_PER_DAY, Math.max(0, m)) / MINUTES_PER_DAY) * 10000) / 100;

/**
 * Úseky dnešných behov na osi 0 - 24 h po štvrťhodinách: v každej najprv slnko, potom sieť (v drahom pásme `vt`).
 * @param {BehAuta[]} behy @param {{ now: Date, tz: string, tariff: Tariff | null }} k
 */
function useky(behy, { now, tz, tariff }) {
    const polnoc = now.getTime() - localMinutes(now, tz) * MIN - (now.getTime() % MIN);
    /** @type {Array<{ left: number, width: number, tone: Ton }>} */ const out = [];
    for (const b of behy) {
        const q0 = Math.floor(b.m / Q);
        const koniec = b.k ?? now.getTime();
        b.q.forEach(([wh, siet], i) => {
            const od = Math.max(b.m, (q0 + i) * Q);
            const po = Math.min(koniec, (q0 + i + 1) * Q);
            if (po <= od || wh <= 0) return;
            const delenie = od + (po - od) * (1 - Math.min(1, siet / wh));
            const tonSiet = pasmo(tariff, od, tz)?.level === 'draha' ? 'vt' : 'siet';
            for (const [a, z, tone] of /** @type {Array<[number, number, Ton]>} */ ([
                [od, delenie, 'slnko'],
                [delenie, po, tonSiet],
            ])) {
                const l = naOsi((a - polnoc) / MIN);
                const w = Math.round((naOsi((z - polnoc) / MIN) - l) * 100) / 100;
                if (w > 0) out.push({ left: l, width: w, tone });
            }
        });
    }
    return out;
}

/**
 * Riadok pod nadpisom panelu: nabíja sa od kedy a akým príkonom, Shelly mlčí od kedy, inak kedy naposledy.
 * @param {BehAuta | null} teraz @param {BehAuta | null} posl @param {{ info: AutoInfo, now: Date, tz: string }} k
 */
function podText(teraz, posl, { info, now, tz }) {
    const T = AUTO_NABIJA_TEXTS;
    if (teraz) return `${T.od(hm(teraz.m, tz))} · ${T.kw(teraz.kw)}`;
    if (autoMlci(info, now.getTime())) return T.mlci(kedy(info.at, now, tz));
    return posl ? T.naposledy(kedy(/** @type {number} */ (posl.k), now, tz)) : T.nenabija;
}

/**
 * Posledný beh v paneli ako veľké číslo: km a pod nimi kWh, kedy (počas nabíjania „v tomto behu“) a podiel slnka.
 * @param {BehAuta} b @param {{ slnko: number, siet: number, vt: number }} e @param {{ teraz: boolean, tz: string }} k
 */
function behModel(b, e, { teraz, tz }) {
    const T = AUTO_NABIJA_TEXTS;
    const kedy = teraz ? T.vTomto : `${hm(b.m, tz)} – ${hm(/** @type {number} */ (b.k), tz)}`;
    const slnko = b.wh > 0 ? T.zoSlnka(Math.round((100 * e.slnko) / b.wh)) : '';
    return {
        km: `+${kmBehu(b)}`,
        veta: [`${fmt1(b.wh / 1000)} kWh ${kedy}`, slnko].filter(Boolean).join(' · '),
    };
}

/**
 * Energia nabíjaní po dňoch začiatku behu pre riadok Posledných 14 dní: slnko, sieť a drahá sieť (Wh).
 * @param {BehAuta[]} behy @param {{ tz: string, tariff: Tariff | null }} k @returns {import('./teraz-panel.js').DenStlpca[]}
 */
function dniAuta(behy, { tz, tariff }) {
    /** @type {Map<string, { slnko: number, siet: number, vt: number }>} */ const dni = new Map();
    for (const b of behy) {
        const d = localDateKey(new Date(b.m), tz);
        const e = energiaBehu(b, tariff, tz);
        const s = dni.get(d) ?? { slnko: 0, siet: 0, vt: 0 };
        dni.set(d, { slnko: s.slnko + e.slnko, siet: s.siet + e.siet, vt: s.vt + e.vt });
    }
    return [...dni].map(([d, e]) => ({
        d,
        casti: [
            { tone: 'slnko', v: e.slnko },
            { tone: 'siet', v: e.siet },
            { tone: 'vt', v: e.vt },
        ],
    }));
}

/**
 * Energia dneška podľa zdroja vo Wh: štvrťhodiny behov, ktoré patria dnešku (nočné nabíjanie cez polnoc len jeho dnešná časť).
 * @param {BehAuta[]} behy @param {{ now: Date, tz: string, tariff: Tariff | null }} k
 */
function energiaDnes(behy, { now, tz, tariff }) {
    const polnoc = now.getTime() - localMinutes(now, tz) * MIN - (now.getTime() % MIN);
    return behy.reduce(
        (e, b) => {
            const q0 = Math.floor(b.m / Q);
            const dnes = { ...b, q: b.q.map((x, i) => ((q0 + i + 1) * Q > polnoc ? x : /** @type {[number, number]} */ ([0, 0]))) };
            const x = energiaBehu(dnes, tariff, tz);
            return { slnko: e.slnko + x.slnko, siet: e.siet + x.siet, vt: e.vt + x.vt };
        },
        { slnko: 0, siet: 0, vt: 0 },
    );
}

/**
 * Krivka príkonu auta nad osou panelu (P2): čiara v SVG 0 - 96 × 0 - 40 (štvrťhodiny), v mierke `maxKw` spoločnej
 * s výrobou. Medzera v bodoch nad dva kroky čiaru preruší. Bez bodu s príkonom null.
 * @param {Array<[number, number]>} body [minúta dňa, W] @param {number} maxKw
 */
export function krivkaAuta(body, maxKw) {
    if (!(maxKw > 0) || !body.some(([, w]) => w >= AUTO_NABIJA.vypW)) return null;
    const x = (/** @type {number} */ m) => Math.round((m / 15) * 10) / 10;
    const y = (/** @type {number} */ w) => Math.round((40 - (Math.min(w / 1000, maxKw) / maxKw) * 36) * 10) / 10;
    return body.map(([m, w], i) => `${i === 0 || m - body[i - 1][0] > 2 * AUTO_NABIJA.bodKrokMin ? 'M' : 'L'}${x(m)} ${y(w)}`).join(' ');
}

/**
 * Podrobnosti panela (P2): príkon teraz, po fázach (keď ich 3EM posiela a ozýva sa) a kedy sa Shelly ozval.
 * @param {AutoInfo} info @param {Date} now @param {string} tz @returns {Array<{ l: string, v: string }>}
 */
function podrobnosti(info, now, tz) {
    const T = AUTO_NABIJA_TEXTS;
    if (!(info.at > 0)) return [];
    const meria = autoMeria(info, now.getTime());
    return [
        ...(meria ? [{ l: T.prikon, v: T.kw(info.w / 1000) }] : []),
        ...(meria && info.f.length === 3 ? [{ l: T.fazy, v: info.f.map((w) => fmt1(w / 1000)).join(' · ') + ' kW' }] : []),
        { l: T.ozval, v: kedy(info.at, now, tz) },
    ];
}

/**
 * Panel Auto (docs/navrhy/auto-shelly-3em.html, P2; kostra docs/navrhy/teraz-panely-zladenie.html, C): čo sa deje teraz,
 * posledný beh veľkým číslom (km, pod nimi kWh a podiel slnka), os dňa s výrobou, čiarou príkonu auta a behmi, energia
 * dneška podľa zdroja so súčtom, behy, 14 dní, čo by dalo slnko dnes a koľko auto chytilo zo slnka za 7 dní (s úsporou
 * podľa ceny pásma) a podrobnosti s fázami. @param {AutoInfo} info
 * @param {{ now: Date, tz: string, tariff: Tariff | null, slnko: { kwh: number, km: number } | null, vyroba: number[] | null }} k
 */
export function autoDetail(info, { now, tz, tariff, slnko, vyroba }) {
    const T = AUTO_NABIJA_TEXTS;
    const teraz = nabijaSa(info, now.getTime());
    const behy = info.behy.filter((b) => b.k !== null || b === teraz);
    const posl = behy[behy.length - 1] ?? null;
    const sVt = maDrahu(tariff, localDateKey(now, tz));
    const e = posl ? energiaBehu(posl, tariff, tz) : null;
    // Worker drží nabíjania AUTO_NABIJA.dni dní (pre 14 dní), súčet zo slnka je za posledných 7.
    const tyzden = behy
        .filter((b) => b.m >= now.getTime() - 7 * DEN)
        .reduce(
            (s, b) => {
                const x = energiaBehu(b, tariff, tz);
                return { kwh: s.kwh + x.slnko / 1000, uspora: s.uspora + x.uspora };
            },
            { kwh: 0, uspora: 0 },
        );
    const pod = podText(teraz, posl, { info, now, tz });
    const eDnes = energiaDnes(behy, { now, tz, tariff });
    // Výroba aj príkon auta v jednej mierke - čiara ukáže, ako auto sledovalo slnko.
    const maxKw = Math.max(0, ...(vyroba ?? []), ...info.body.map(([, w]) => w / 1000));
    return {
        nadpis: T.nadpis,
        pod: pod.charAt(0).toUpperCase() + pod.slice(1),
        nabija: !!teraz,
        os: {
            useky: useky(behy, { now, tz, tariff }),
            krivka: krivkaVyroby(vyroba, maxKw),
            auto: krivkaAuta(info.body, maxKw),
            teraz: naOsi(localMinutes(now, tz)),
            popis: T.osPopis,
        },
        beh: posl && e ? behModel(posl, e, { teraz: posl === teraz, tz }) : null,
        energia: casti(eDnes, sVt),
        spolu: spoluKwh(casti(eDnes, sVt)),
        dni: dniPanela(dniAuta(behy, { tz, tariff }), localDateKey(now, tz), kwhDna),
        behyNadpis: PANEL_TEXTS.nabijania,
        behyPocet: String(behy.length),
        behy: [...behy].reverse().map((b) => {
            const x = energiaBehu(b, tariff, tz);
            const c = casti(x, sVt);
            return {
                cas: kedy(b.m, now, tz),
                km: `${kmBehu(b)} km`,
                casti: c.map(({ tone, wh }) => ({ tone, wh })),
                sr: c
                    .filter((k) => k.wh > 0)
                    .map((k) => `${k.v} ${k.sr}`)
                    .join(', '),
            };
        }),
        slnkoDnes: slnko ? { l: T.slnkoDnes, v: `${slnko.km ? '~' : ''}${slnko.km} km · ${fmt1(slnko.kwh)} kWh` } : null,
        tyzden: {
            l: T.tyzden,
            v: `~${kmOf(tyzden.kwh)} km` + (tariff && tyzden.uspora > 0 ? ` · ${T.usetrene(money(tyzden.uspora, tariff.currency))}` : ''),
        },
        podrobnostiNadpis: T.podrobnosti,
        podrobnosti: podrobnosti(info, now, tz),
        poznamka: T.meria,
    };
}
