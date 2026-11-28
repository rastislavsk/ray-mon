// Auto sa asi nabíja (docs/navrhy/auto-nabija.html, D2 + R2 + T2 + N3 + P2, 24. 11. 2026). Auto sa appke neozýva, preto
// Durable Object účtu Huawei (worker/src/ucet.js) pri každom novom meraní posunie stav nabíjania (krokAuta): spotreba domu
// bez bojlera nad minimom nabíjačky dve merania za sebou = začalo, pod AUTO_NABIJA.skonciKw dve merania za sebou = skončilo.
// Pri zmene pošle telefónom push (texty v shared/messages-oznamenia.js). Appka si stav vezme cez /auto: dlaždica Auto
// na karte Teraz je počas nabíjania o behu s oranžovou ikonou (nie zelenou - tú majú spotrebiče, o ktorých appka vie
// naisto) a panel Auto ukáže beh, os dňa a behy za týždeň. Čisté funkcie - čas a dáta prichádzajú ako parametre.

import { AUTO_NABIJA, AUTO_SLNKO, BOJLER, MINUTES_PER_DAY, NABIJACKA_KW } from './config.js';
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

/**
 * Beh nabíjania: začiatok `m` a koniec `k` (ms; null - ešte sa nabíja), energia `wh` a z toho zo siete `whSiet`, výkon
 * auta pri poslednom meraní `kw` a energia po štvrťhodinách tarify `q` ([Wh, Wh zo siete], prvá je štvrťhodina začiatku).
 * @typedef {{ m: number, k: number | null, wh: number, whSiet: number, kw: number, q: Array<[number, number]> }} BehAuta
 */
/**
 * Stav v Durable Objecte: posledné meranie `at`, koľko meraní za sebou bolo nad / pod prahom a čas prvého z nich `od`,
 * dom bez bojlera tesne pred nabíjaním `zakladKw` (od neho sa ráta výkon auta) a behy za AUTO_NABIJA.dni dní.
 * @typedef {{ at: number, nad: number, pod: number, od: number | null, zakladKw: number, behy: BehAuta[] }} StavAuta
 */
/** Čo appka dostane z /auto: posledné meranie a behy. @typedef {{ at: number, behy: BehAuta[] }} AutoInfo */
/** Začiatok či koniec nabíjania pre oznámenie; `slnkoKw` - koľko z výkonu auta teraz dáva slnko. @typedef {{ zacal: boolean, beh: BehAuta, slnkoKw: number }} ZmenaAuta */

/** @type {StavAuta} */
export const AUTO_ZACIATOK = { at: 0, nad: 0, pod: 0, od: null, zakladKw: 0, behy: [] };

/** Na desatiny. @param {number} x */
const r1 = (x) => Math.round(x * 10) / 10;
/** Číslo, inak null. @param {unknown} x */
const cislo = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

/**
 * Pripočíta behu energiu za čas `od` - `po` (ms) pri výkone auta `kw`. Zo siete je to, čo dom berie zo siete, najviac
 * výkon auta (auto je posledné v rade - slnko je to, čo by inak odtieklo do siete). Celý úsek ide do štvrťhodiny
 * jeho stredu. @param {BehAuta} beh @param {number} od @param {number} po @param {number} kw @param {number} sietKw
 * @returns {BehAuta}
 */
function pripocitaj(beh, od, po, kw, sietKw) {
    const h = Math.max(0, po - od) / (60 * MIN);
    const wh = kw * h * 1000;
    const siet = Math.min(kw, Math.max(0, -sietKw)) * h * 1000;
    const i = Math.floor((od + po) / 2 / Q) - Math.floor(beh.m / Q);
    const q = beh.q.map((x) => /** @type {[number, number]} */ ([...x]));
    while (q.length <= i) q.push([0, 0]);
    q[i] = [r1(q[i][0] + wh), r1(q[i][1] + siet)];
    return { ...beh, wh: r1(beh.wh + wh), whSiet: r1(beh.whSiet + siet), kw: r1(kw), q };
}

/**
 * Stav nabíjania po novom meraní (R2): dom bez bojlera `domKw` (kW, null - meranie ho nevie) a dodávka do siete `sietKw`
 * (kladná dodávka, záporný odber) v čase `at` (ms). Začalo, keď je dom AUTO_NABIJA.merani merania za sebou aspoň
 * AUTO_SLNKO.minKw; skončilo, keď je toľko meraní za sebou pod AUTO_NABIJA.skonciKw. Merania musia ísť bez medzery nad
 * AUTO_NABIJA.medzeraMin - po nej sa počíta odznova a energia za medzeru sa nepripočíta. Beh začína prvým meraním nad
 * prahom a končí prvým pod ním. Vráti nový stav a zmenu na oznámenie (inak null).
 * @param {StavAuta | null | undefined} stav @param {{ at: number, domKw: number | null, sietKw: number | null }} m
 * @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }}
 */
export function krokAuta(stav, { at, domKw, sietKw }) {
    const s = stav ?? AUTO_ZACIATOK;
    if (domKw === null || sietKw === null || at <= s.at) return { stav: s, zmena: null };
    const behy = s.behy.filter((b) => (b.k ?? at) >= at - AUTO_NABIJA.dni * DEN).slice(-AUTO_NABIJA.maxBehov);
    const posl = behy[behy.length - 1];
    /** @type {Krok} */ const k = {
        s,
        behy,
        at,
        domKw,
        sietKw,
        spojite: s.at > 0 && at - s.at <= AUTO_NABIJA.medzeraMin * MIN,
        kw: Math.min(NABIJACKA_KW, Math.max(0, domKw - s.zakladKw)),
    };
    return posl && posl.k === null ? sBehom(k, posl) : bezBehu(k);
}

/**
 * Jedno meranie pre krokAuta: predošlý stav `s`, behy bez starých, či ide hneď po predošlom meraní (`spojite`) a výkon auta.
 * @typedef {{ s: StavAuta, behy: BehAuta[], at: number, domKw: number, sietKw: number, spojite: boolean, kw: number }} Krok
 */

/** Koľko meraní za sebou splnilo podmienku (po medzere sa počíta od jedného). @param {boolean} plati @param {Krok} k @param {number} predtym */
const zaSebou = (plati, k, predtym) => (plati ? (k.spojite ? predtym : 0) + 1 : 0);

/** Nenabíja sa: začne po AUTO_NABIJA.merani meraniach nad prahom. @param {Krok} k @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }} */
function bezBehu(k) {
    const { s, at } = k;
    const nad = zaSebou(k.domKw >= AUTO_SLNKO.minKw, k, s.nad);
    const od = nad === 1 ? at : nad ? s.od : null;
    if (nad < AUTO_NABIJA.merani || od === null) {
        const zakladKw = nad ? s.zakladKw : Math.min(k.domKw, AUTO_NABIJA.zakladMaxKw);
        return { stav: { at, nad, pod: 0, od, zakladKw, behy: k.behy }, zmena: null };
    }
    const beh = pripocitaj({ m: od, k: null, wh: 0, whSiet: 0, kw: 0, q: [] }, od, at, k.kw, k.sietKw);
    const slnkoKw = r1(Math.max(0, k.kw - Math.max(0, -k.sietKw)));
    return { stav: { at, nad: 0, pod: 0, od: null, zakladKw: s.zakladKw, behy: [...k.behy, beh] }, zmena: { zacal: true, beh, slnkoKw } };
}

/**
 * Nabíja sa (`posl` je otvorený beh): kým je dom nad AUTO_NABIJA.skonciKw, beh pribúda (po medzere sa energia
 * nepripočíta); po AUTO_NABIJA.merani meraniach pod ním sa uzavrie prvým z nich.
 * @param {Krok} k @param {BehAuta} posl @returns {{ stav: StavAuta, zmena: ZmenaAuta | null }}
 */
function sBehom(k, posl) {
    const { s, at } = k;
    const pod = zaSebou(k.domKw < AUTO_NABIJA.skonciKw, k, s.pod);
    const od = pod === 1 ? at : pod ? s.od : null;
    const dalej = k.spojite ? pripocitaj(posl, s.at, at, k.kw, k.sietKw) : { ...posl, kw: r1(k.kw) };
    const beh = pod ? posl : dalej;
    if (pod < AUTO_NABIJA.merani || od === null)
        return { stav: { at, nad: 0, pod, od, zakladKw: s.zakladKw, behy: [...k.behy.slice(0, -1), beh] }, zmena: null };
    const hotovy = { ...beh, k: od, kw: 0 };
    const zakladKw = Math.min(k.domKw, AUTO_NABIJA.zakladMaxKw);
    return {
        stav: { at, nad: 0, pod: 0, od: null, zakladKw, behy: [...k.behy.slice(0, -1), hotovy] },
        zmena: { zacal: false, beh: hotovy, slnkoKw: 0 },
    };
}

/** Má oznámenie v čase `at` prísť potichu (N3, AUTO_NABIJA.nocOd - nocDo)? @param {number} at @param {string} tz */
export function autoTiche(at, tz) {
    const h = Math.floor(localMinutes(new Date(at), tz) / 60);
    return h >= AUTO_NABIJA.nocOd || h < AUTO_NABIJA.nocDo;
}

/** Beh z odpovede Workera, inak null. @param {unknown} b @returns {BehAuta | null} */
function behZ(b) {
    if (!isObj(b)) return null;
    const [m, wh, whSiet, kw] = [b.m, b.wh, b.whSiet, b.kw].map(cislo);
    const k = b.k === null ? null : cislo(b.k);
    const q = Array.isArray(b.q) && b.q.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => cislo(y) !== null)) ? b.q : null;
    if (m === null || wh === null || whSiet === null || kw === null || (b.k !== null && k === null) || !q) return null;
    return { m, k, wh, whSiet, kw, q: /** @type {Array<[number, number]>} */ (q) };
}

/** Stav nabíjania z odpovede Workera (/auto), inak null. @param {unknown} raw @returns {AutoInfo | null} */
export function autoInfoZ(raw) {
    if (!isObj(raw) || cislo(raw.at) === null || !Array.isArray(raw.behy)) return null;
    const behy = raw.behy.map(behZ);
    return behy.every((b) => b !== null) ? { at: /** @type {number} */ (raw.at), behy: /** @type {BehAuta[]} */ (behy) } : null;
}

/**
 * Beh, ktorý sa práve nabíja: otvorený posledný beh, kým meranie nie je staršie než AUTO_NABIJA.platnostMin. Bez meraní
 * appka nevie, či sa ešte nabíja - nehovorí to. @param {AutoInfo | null | undefined} info @param {number} now @returns {BehAuta | null}
 */
export function nabijaSa(info, now) {
    const b = info?.behy[info.behy.length - 1];
    return info && b && b.k === null && now - info.at <= AUTO_NABIJA.platnostMin * MIN ? b : null;
}

/** km energie behu (kmOf: nadol na desiatky). @param {BehAuta} b */
export const kmBehu = (b) => kmOf(b.wh / 1000);

/** Čas v pásme elektrárne. @param {number} at @param {string} tz */
const hm = (at, tz) => minutesToTimeStr(localMinutes(new Date(at), tz));

export const AUTO_NABIJA_TEXTS = {
    nadpis: 'Auto',
    asiOd: (/** @type {string} */ cas) => `asi sa nabíja od ${cas}`,
    kw: (/** @type {number} */ kw) => `≈ ${fmt1(kw)} kW`,
    nenabija: 'Nenabíja sa',
    naposledy: (/** @type {string} */ kedy) => `Nenabíja sa · naposledy ${kedy}`,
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
    poznamka: (/** @type {number} */ kw) => `Auto sa appke neozýva. Že sa nabíja, appka odhaduje zo spotreby domu nad ${fmt1(kw)} kW.`,
    osPopis: 'Os dňa: výroba a nabíjanie auta',
};

/**
 * Dlaždica auta počas nabíjania (T2): veľké km, ktoré v behu pribudli, od kedy a akým výkonom. Oranžovú ikonu
 * a obrys robí `zapnuty: 'nabija'` (render/teraz.js). @param {BehAuta} b @param {string} tz
 */
export function autoDlazdicaNabija(b, tz) {
    const T = AUTO_NABIJA_TEXTS;
    return {
        velky: `+${kmBehu(b)}`,
        za: 'km',
        meno: T.nadpis,
        odr: [T.asiOd(hm(b.m, tz)), T.kw(b.kw)],
        // Na dlaždici len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): od kedy sa asi nabíja.
        mv: [male('start', hm(b.m, tz))],
        podiel: b.wh > 0 ? Math.round((100 * (b.wh - Math.min(b.wh, b.whSiet))) / b.wh) : null,
        zapnuty: /** @type {const} */ ('nabija'),
    };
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
 * Riadok pod nadpisom panelu: nabíja sa od kedy a akým výkonom, inak kedy naposledy. @param {BehAuta | null} teraz
 * @param {BehAuta | null} posl @param {Date} now @param {string} tz
 */
function podText(teraz, posl, now, tz) {
    const T = AUTO_NABIJA_TEXTS;
    if (teraz) return `${T.asiOd(hm(teraz.m, tz))} · ${T.kw(teraz.kw)}`;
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
 * Panel Auto (docs/navrhy/auto-nabija.html, P2; kostra docs/navrhy/teraz-panely-zladenie.html, C): čo sa deje teraz,
 * posledný beh veľkým číslom (km, pod nimi kWh a podiel slnka), os dňa s výrobou a behmi, energia dneška podľa zdroja
 * so súčtom, behy za týždeň, čo by dalo slnko dnes a koľko auto chytilo zo slnka za 7 dní (s úsporou podľa ceny pásma). @param {AutoInfo} info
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
    const pod = podText(teraz, posl, now, tz);
    const eDnes = energiaDnes(behy, { now, tz, tariff });
    return {
        nadpis: T.nadpis,
        pod: pod.charAt(0).toUpperCase() + pod.slice(1),
        nabija: !!teraz,
        os: {
            useky: useky(behy, { now, tz, tariff }),
            krivka: krivkaVyroby(vyroba),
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
        poznamka: T.poznamka(AUTO_SLNKO.minKw),
    };
}
