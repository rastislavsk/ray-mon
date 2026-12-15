// Teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html, 15. 12. 2026). Každú minútu vyšle meranie cez Bluetooth
// (BTHome), počuje ho každé Shelly v dosahu a skript v ňom (shared/vonku-skript.js) ho pošle Workeru. Durable Object
// `UcetHuawei` drží posledné meranie a ktoré Shelly teplomer počujú (`vo:`), body (`vb:`) a dni po hodinách (`vd:`, pre
// učenie klímy). Teplomer domácnosti je ten, na ktorom človek stlačil tlačidlo - cudzie v okolí sa zahodia. Čisté funkcie.

import { HISTORIA, MINUTES_PER_DAY, PANEL_DNI, VONKU } from './config.js';
import { dayNameShort, fmt1, minutesToTimeStr } from './format.js';
import { menaShelly } from './shelly-mena.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { ciarySkaly, krokSkaly, PANEL_TEXTS } from './teraz-panel.js';
import { isObj, objs } from './valid.js';

/**
 * Meranie jedného teplomera z hlásenia: adresa, kedy (ms), °C, %, batéria v %, sila signálu (dBm), stlačené tlačidlo.
 * @typedef {{ a: string, at: number, t: number, rh: number, bat: number | null, r: number, k: boolean }} Paket
 */
/**
 * Hlásenie skriptu: ID a meno Shelly, či má zapnutý Bluetooth, či počulo šifrované zariadenie a merania.
 * @typedef {{ id: string, meno: string, bt: boolean, sif: boolean, n: Paket[] }} Hlasenie
 */
/**
 * Shelly so skriptom: kedy sa ozvalo (`vid`), kedy teplomer naposledy počulo (`at`, 0 nikdy) a ako silno.
 * @typedef {{ meno: string, vid: number, at: number, r: number | null, bt: boolean, sif: boolean }} Brana
 */
/**
 * Stav vo Workeri; `a` je adresa spárovaného teplomera (null, kým žiadny).
 * @typedef {{ a: string | null, at: number, t: number, rh: number, bat: number | null, gw: Record<string, Brana> }} StavVonku
 */
/** Bod: minúta od 1970, teplota v desatinách °C, vlhkosť v %. @typedef {[number, number, number]} BodVonku */
/**
 * Deň po hodinách: priemer teploty a vlhkosti (hodina bez bodu null), najnižšia a najvyššia teplota.
 * @typedef {{ d: string, t: Array<number | null>, rh: Array<number | null>, lo: number, hi: number }} DenVonku
 */
/** Dnešný bod pre appku: minúta dňa, °C, %. @typedef {[number, number, number]} BodDna */
/**
 * Stav pre appku. `par`: teplomer je spárovaný (bez neho platí len `gw`); `dni` predošlé dni s rozsahom teploty.
 * @typedef {{ par: boolean, at: number, t: number, rh: number, bat: number | null, gw: Brana[], body: BodDna[],
 *   dni: Array<{ d: string, lo: number, hi: number }> }} VonkuStav
 */

const MIN = 60e3;
/** @param {unknown} v @param {number} min @param {number} max @returns {v is number} */
const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
/** @param {number} n */
const r1 = (n) => Math.round(n * 10) / 10;
/** Adresa Bluetooth zo skriptu. */
const ADRESA = /^[0-9a-f:]{12,17}$/i;

/** Meranie z hlásenia, alebo null. @param {Record<string, any>} x @param {number} nowMs @returns {Paket | null} */
function paketZ(x, nowMs) {
    if (typeof x.a !== 'string' || !ADRESA.test(x.a)) return null;
    if (!vRozsahu(x.t, VONKU.minC, VONKU.maxC) || !vRozsahu(x.h, 0, 100) || !vRozsahu(x.s, 0, 600)) return null;
    return {
        a: x.a.toLowerCase(),
        at: nowMs - Math.round(x.s * 1000),
        t: r1(x.t),
        rh: Math.round(x.h),
        bat: vRozsahu(x.b, 0, 100) ? Math.round(x.b) : null,
        r: vRozsahu(x.r, -127, 20) ? Math.round(x.r) : -127,
        k: x.k === true,
    };
}

/**
 * Hlásenie skriptu: `{ id, m, bt, x, n: [{ a, t, h, b, r, s, k }] }` (`s` sekundy od merania). Bez ID null; zlé merania sa
 * vynechajú. @param {unknown} raw @param {number} nowMs @returns {Hlasenie | null}
 */
export function hlasenieVonkuZ(raw, nowMs) {
    if (!isObj(raw)) return null;
    const o = /** @type {Record<string, any>} */ (raw);
    if (typeof o.id !== 'string' || !o.id) return null;
    const n = objs(o.n)
        .slice(0, VONKU.maxPaketov)
        .flatMap((x) => paketZ(x, nowMs) ?? []);
    return { id: o.id.slice(0, 64), meno: typeof o.m === 'string' ? o.m.slice(0, 40) : '', bt: o.bt !== false, sif: o.x === true, n };
}

/** Neozýva sa dlhšie ako VONKU.tichoMin? @param {{ at: number }} s @param {number} nowMs */
export const vonkuTicho = (s, nowMs) => nowMs - s.at > VONKU.tichoMin * MIN;

/**
 * Adresa teplomera po hlásení: stlačenie tlačidla ho spáruje, keď žiadny nie je alebo ten doterajší mlčí (výmena).
 * @param {StavVonku} z @param {Hlasenie} h @param {number} nowMs
 */
function sparuj(z, h, nowMs) {
    const stlaceny = h.n.find((x) => x.k);
    return stlaceny && (!z.a || vonkuTicho(z, nowMs)) ? stlaceny.a : z.a;
}

/**
 * Shelly po hlásení; tie, ktoré sa dlho neozvali, sa zahodia.
 * @param {StavVonku} z @param {Hlasenie} h @param {Paket | undefined} m @param {number} nowMs @returns {Record<string, Brana>}
 */
function brany(z, h, m, nowMs) {
    const stara = z.gw[h.id];
    const nova = { meno: h.meno, vid: nowMs, at: m?.at ?? stara?.at ?? 0, r: m?.r ?? stara?.r ?? null, bt: h.bt, sif: h.sif };
    const ine = Object.entries(z.gw)
        .filter(([id, g]) => id !== h.id && nowMs - g.vid < VONKU.branaDni * MINUTES_PER_DAY * MIN)
        .sort((a, b) => b[1].vid - a[1].vid)
        .slice(0, VONKU.maxBran - 1);
    return Object.fromEntries([[h.id, nova], ...ine]);
}

/**
 * Stav po hlásení. Ten istý teplomer môže počuť viac Shelly - platí najnovšie meranie. `nove`: prišlo novšie meranie.
 * @param {StavVonku | null | undefined} stary @param {Hlasenie} h @param {number} nowMs
 * @returns {{ stav: StavVonku, nove: boolean }}
 */
export function krokVonku(stary, h, nowMs) {
    const z = stary ?? { a: null, at: 0, t: 0, rh: 0, bat: null, gw: {} };
    const a = sparuj(z, h, nowMs);
    const m = h.n.find((x) => x.a === a);
    const gw = brany(z, h, m, nowMs);
    if (!m || m.at <= z.at) return { stav: { ...z, a, gw }, nove: false };
    return { stav: { a, at: m.at, t: m.t, rh: m.rh, bat: m.bat ?? (a === z.a ? z.bat : null), gw }, nove: true };
}

/**
 * Body s novým meraním: najviac jeden za VONKU.bodMin, staršie ako VONKU.bodyHod preč. Keď netreba, to isté pole.
 * @param {BodVonku[]} body @param {StavVonku} s @returns {BodVonku[]}
 */
export function pridajBodVonku(body, s) {
    const min = Math.floor(s.at / MIN);
    const posl = body.at(-1);
    if (posl && min - posl[0] < VONKU.bodMin) return body;
    return [...body.filter((b) => b[0] > min - VONKU.bodyHod * 60), [min, Math.round(s.t * 10), s.rh]];
}

/** Priemer zaokrúhlený na celé, bez hodnôt null. @param {number[]} a */
const priemer = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

/** Deň z jeho bodov. @param {string} d @param {Array<[number, BodVonku]>} bb [hodina, bod] @returns {DenVonku} */
function denZBodov(d, bb) {
    const hodiny = (/** @type {1 | 2} */ i) =>
        Array.from({ length: 24 }, (_, h) => priemer(bb.filter(([x]) => x === h).map(([, b]) => b[i])));
    const t = bb.map(([, b]) => b[1]);
    return {
        d,
        t: hodiny(1).map((x) => (x === null ? null : x / 10)),
        rh: hodiny(2),
        lo: Math.min(...t) / 10,
        hi: Math.max(...t) / 10,
    };
}

/**
 * Dni s uzavretými dňami z bodov: každý deň pred dneškom, ktorý v nich ešte nie je. Najviac HISTORIA.dni. Volá sa pri
 * prvom meraní nového dňa - Intl na každom bode by pri každom hlásení stál procesor zbytočne.
 * @param {DenVonku[]} dni @param {BodVonku[]} body @param {number} nowMs @param {string} tz @returns {DenVonku[]}
 */
export function dniVonku(dni, body, nowMs, tz) {
    const dnes = localDateKey(new Date(nowMs), tz);
    const ma = new Set(dni.map((x) => x.d));
    /** @type {Map<string, Array<[number, BodVonku]>>} */ const poDnoch = new Map();
    for (const b of body) {
        const at = new Date(b[0] * MIN);
        const d = localDateKey(at, tz);
        if (d >= dnes || ma.has(d)) continue;
        const bb = poDnoch.get(d) ?? [];
        bb.push([Math.floor(localMinutes(at, tz) / 60), b]);
        poDnoch.set(d, bb);
    }
    if (!poDnoch.size) return dni;
    const nove = [...poDnoch].map(([d, bb]) => denZBodov(d, bb));
    return [...dni, ...nove].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-HISTORIA.dni);
}

/**
 * Stav pre appku: meranie, Shelly s menom pre človeka (menaShelly), dnešné body a rozsahy predošlých dní. `veci`: čo ktoré
 * Shelly v appke meria (veciShelly).
 * @param {StavVonku} s @param {{ body: BodVonku[], dni: DenVonku[], veci?: Map<string, string> }} d @param {number} nowMs
 * @param {string} tz @returns {VonkuStav}
 */
export function infoVonku(s, { body, dni, veci }, nowMs, tz) {
    const mena = menaShelly(
        Object.entries(s.gw).map(([id, g]) => ({ id, meno: g.meno })),
        veci,
    );
    const dnes = localDateKey(new Date(nowMs), tz);
    const od = nowMs / MIN - MINUTES_PER_DAY - 60;
    return {
        par: s.a !== null && s.at > 0,
        at: s.at,
        t: s.t,
        rh: s.rh,
        bat: s.bat,
        gw: Object.values(s.gw).map((g, i) => ({ ...g, meno: mena[i] })),
        body: body.flatMap(([m, t, rh]) => {
            const at = new Date(m * MIN);
            return m > od && localDateKey(at, tz) === dnes ? [/** @type {BodDna} */ ([localMinutes(at, tz), t / 10, rh])] : [];
        }),
        dni: dni.slice(1 - PANEL_DNI).map(({ d, lo, hi }) => ({ d, lo, hi })),
    };
}

/** Shelly z odpovede. @param {Record<string, any>} g @returns {Brana[]} */
function branaZ(g) {
    if (typeof g.meno !== 'string' || typeof g.vid !== 'number' || typeof g.at !== 'number') return [];
    return [{ meno: g.meno, vid: g.vid, at: g.at, r: typeof g.r === 'number' ? g.r : null, bt: g.bt !== false, sif: g.sif === true }];
}

/** Bod z odpovede? @param {unknown} b @returns {b is BodDna} */
const jeBod = (b) => Array.isArray(b) && b.length === 3 && b.every((x) => typeof x === 'number');

/** Stav z odpovede Workera, alebo null, kým sa žiadne Shelly neozvalo. @param {unknown} raw @returns {VonkuStav | null} */
export function vonkuStavZ(raw) {
    if (!isObj(raw)) return null;
    const o = /** @type {Record<string, any>} */ (raw);
    if (![o.at, o.t, o.rh].every((x) => typeof x === 'number')) return null;
    return {
        par: o.par === true,
        at: o.at,
        t: o.t,
        rh: o.rh,
        bat: typeof o.bat === 'number' ? o.bat : null,
        gw: objs(o.gw).flatMap(branaZ),
        body: Array.isArray(o.body) ? o.body.filter(jeBod) : [],
        dni: objs(o.dni).flatMap(({ d, lo, hi }) =>
            typeof d === 'string' && typeof lo === 'number' && typeof hi === 'number' ? [{ d, lo, hi }] : [],
        ),
    };
}

export const VONKU_TEXTS = {
    nazov: 'Vonku',
    meranie: (/** @type {string} */ cas) => `Meranie ${cas}`,
    ticho: (/** @type {string} */ cas) => `Neozýva sa od ${cas}`,
    bateria: (/** @type {number} */ p) => `batéria ${p} %`,
    dnes: (/** @type {string} */ od, /** @type {string} */ po) => `dnes ${od} až ${po}`,
    vlhkost: 'vlhkosť',
    teplota: 'teplota',
    predpoved: 'predpoveď',
    jednotkaT: '°C',
    jednotkaRh: '%',
    podrobnosti: 'Podrobnosti',
    dni14: PANEL_TEXTS.dni14,
    rozsah: (/** @type {string} */ lo, /** @type {string} */ hi) => `Najchladnejšie ${lo} °C, najteplejšie ${hi} °C`,
    rosny: 'Rosný bod',
    bateriaL: 'Batéria',
    cita: 'Číta ho',
    posledne: 'Posledné meranie',
    signal: { dobry: 'signál dobrý', slabsi: 'signál slabší', slaby: 'signál slabý' },
    /** Obloha v scéne karty Teraz pre čítačku. */
    obloha: 'Vonku: teplota a vlhkosť',
    graf: (/** @type {string} */ t, /** @type {number} */ rh) => `Teplota a vlhkosť vonku dnes, naposledy ${t} °C a ${rh} %`,
};

/** Teplota na desatinu s mínusom z písma appky. @param {number} t */
const cislo = (t) => fmt1(r1(t) || 0).replace('-', '−');

/** Slovo pre silu signálu v dBm. @param {number} r */
export function signal(r) {
    const T = VONKU_TEXTS.signal;
    if (r >= VONKU.signal[0]) return T.dobry;
    return r >= VONKU.signal[1] ? T.slabsi : T.slaby;
}

/** Čas „12:58“, z iného dňa aj s dátumom. @param {number} ms @param {Date} now @param {string} tz */
export function kedyVonku(ms, now, tz) {
    const d = localDateKey(new Date(ms), tz);
    const cas = minutesToTimeStr(localMinutes(new Date(ms), tz));
    return d === localDateKey(now, tz) ? cas : `${Number(d.slice(8))}. ${Number(d.slice(5, 7))}. ${cas}`;
}

/** Batéria pod 15 %. @param {{ bat: number | null }} s */
export const slabaBateriaVonku = (s) => s.bat !== null && s.bat <= 15;

/** Rosný bod v °C (Magnusov vzorec), pri nulovej vlhkosti null. @param {number} t @param {number} rh */
export function rosnyBod(t, rh) {
    if (rh <= 0) return null;
    const g = Math.log(rh / 100) + (17.62 * t) / (243.12 + t);
    return r1((243.12 * g) / (17.62 - g));
}

/** @typedef {{ date: string, hourly: Array<{ hour: number, temp?: number, rh?: number }> }} DenPredpovede */
/** Bod krivky: minúta dňa a hodnota. @typedef {[number, number]} BodKrivky */

/**
 * Predpoveď od teraz do polnoci po hodinách; začína hodnotou tejto chvíle medzi dvomi hodinami, polnoc je nultá hodina
 * zajtrajška. @param {DenPredpovede[] | null | undefined} days @param {string} dnes @param {number} nowMin
 * @param {'temp' | 'rh'} co @returns {BodKrivky[]}
 */
function predpoved(days, dnes, nowMin, co) {
    const hodiny = (/** @type {string} */ d) => days?.find((x) => x.date === d)?.hourly ?? [];
    /** @type {BodKrivky[]} */ const body = [];
    const pridaj = (/** @type {number} */ m, /** @type {number | undefined} */ v) => {
        if (typeof v === 'number' && Number.isFinite(v)) body.push([m, v]);
    };
    for (const h of hodiny(dnes)) pridaj(h.hour * 60, h[co]);
    pridaj(MINUTES_PER_DAY, hodiny(addDays(dnes, 1)).find((h) => h.hour === 0)?.[co]);
    const dalej = body.filter((b) => b[0] > nowMin);
    const pred = body.filter((b) => b[0] <= nowMin).at(-1);
    if (!dalej.length || !pred) return dalej;
    const k = (nowMin - pred[0]) / (dalej[0][0] - pred[0]);
    return [[nowMin, pred[1] + k * (dalej[0][1] - pred[1])], ...dalej];
}

/** Rozmery kriviek vo viewBoxe (šírka sa naťahuje). */
const GRAF = { w: 300, hT: 96, hRh: 56 };

/**
 * Krivka nameraných a predpovedaných hodnôt: cesty SVG a čiary skaly. Medzera v bodoch nad VONKU.medzeraMin čiaru preruší.
 * @param {BodKrivky[]} body @param {BodKrivky[]} pred @param {{ dole: number, hore: number, krok: number, jed: string }} os
 * @param {number} h
 */
function krivka(body, pred, os, h) {
    const x = (/** @type {number} */ m) => r1((m / MINUTES_PER_DAY) * GRAF.w);
    const y = (/** @type {number} */ v) => r1(((os.hore - v) / (os.hore - os.dole)) * h);
    const cesta = (/** @type {BodKrivky[]} */ b, /** @type {number} */ medzera) =>
        b.map(([m, v], i) => `${i && m - b[i - 1][0] <= medzera ? 'L' : 'M'}${x(m)} ${y(v)}`).join('');
    return { h, d: cesta(body, VONKU.medzeraMin), predpoved: cesta(pred, 120), skala: ciarySkaly(os) };
}

/** Os teploty s okrúhlym krokom, aspoň 5 °C - pokojný deň by inak vyzeral ako hory. @param {number[]} v */
function osTeploty(v) {
    const [min, max] = [Math.min(...v), Math.max(...v)];
    const stred = (min + max) / 2;
    const [lo, hi] = [Math.min(min, stred - 2.5), Math.max(max, stred + 2.5)];
    const krok = Math.max(1, krokSkaly(hi - lo));
    return { dole: Math.floor(lo / krok) * krok, hore: Math.ceil(hi / krok) * krok, krok, jed: '°C' };
}

/** Os vlhkosti: po 100 %, dole celé dvadsiatky. @param {number[]} v */
function osVlhkosti(v) {
    const dole = Math.floor(Math.min(60, ...v) / 20) * 20;
    return { dole, hore: 100, krok: (100 - dole) / 2, jed: '%' };
}

/**
 * Krivky dneška s predpoveďou do polnoci, alebo null, keď niet čo kresliť.
 * @param {VonkuStav} s @param {BodDna[]} body @param {DenPredpovede[] | null | undefined} days @param {string} dnes @param {number} nowMin
 */
function grafDna(s, body, days, dnes, nowMin) {
    const pt = predpoved(days, dnes, nowMin, 'temp');
    const prh = predpoved(days, dnes, nowMin, 'rh');
    if (!body.length && !pt.length) return null;
    const t = /** @type {BodKrivky[]} */ (body.map((b) => [b[0], b[1]]));
    const rh = /** @type {BodKrivky[]} */ (body.map((b) => [b[0], b[2]]));
    const hodnoty = (/** @type {BodKrivky[]} */ a, /** @type {BodKrivky[]} */ b) => [...a, ...b].map((x) => x[1]);
    return {
        w: GRAF.w,
        popis: VONKU_TEXTS.graf(cislo(s.t), s.rh),
        teraz: Math.round((nowMin / MINUTES_PER_DAY) * 1000) / 10,
        t: krivka(t, pt, osTeploty(hodnoty(t, pt)), GRAF.hT),
        rh: krivka(rh, prh, osVlhkosti(hodnoty(rh, prh)), GRAF.hRh),
        legenda: [
            { k: 't', text: VONKU_TEXTS.teplota },
            { k: 'rh', text: VONKU_TEXTS.vlhkost },
            ...(pt.length ? [{ k: 'p', text: VONKU_TEXTS.predpoved }] : []),
        ],
    };
}

/**
 * Posledných 14 dní ako rozsah od najnižšej po najvyššiu teplotu (v % výšky), vpravo dnešok. Bez uzavretého dňa null.
 * @param {VonkuStav} s @param {string} dnes @param {number[]} teplotyDnes
 */
function dni14(s, dnes, teplotyDnes) {
    const stare = s.dni.filter((x) => x.d < dnes && x.d > addDays(dnes, -PANEL_DNI));
    if (!stare.length) return null;
    const dni = teplotyDnes.length ? [...stare, { d: dnes, lo: Math.min(...teplotyDnes), hi: Math.max(...teplotyDnes) }] : stare;
    const os = osTeploty(dni.flatMap((x) => [x.lo, x.hi]));
    const y = (/** @type {number} */ v) => r1(((os.hore - v) / (os.hore - os.dole)) * 100);
    return {
        skala: ciarySkaly(os),
        stlpce: Array.from({ length: PANEL_DNI }, (_, i) => {
            const d = addDays(dnes, i - PANEL_DNI + 1);
            const x = dni.find((q) => q.d === d);
            return {
                dnes: d === dnes,
                popisok: i % 2 ? dayNameShort(d) : '',
                top: x ? y(x.hi) : 0,
                h: x ? Math.max(3, r1(y(x.lo) - y(x.hi))) : 0,
            };
        }),
        text: VONKU_TEXTS.rozsah(cislo(Math.min(...dni.map((x) => x.lo))), cislo(Math.max(...dni.map((x) => x.hi)))),
    };
}

/** Podrobnosti: rosný bod, batéria, ktoré Shelly teplomer počulo naposledy a kedy. @param {VonkuStav} s @param {string} kedy */
function podrobnosti(s, kedy) {
    const T = VONKU_TEXTS;
    const rosny = rosnyBod(s.t, s.rh);
    const g = s.gw.filter((x) => x.at > 0).sort((a, b) => b.at - a.at)[0];
    /** @type {Array<[string, string]>} */ const riadky = [];
    if (rosny !== null) riadky.push([T.rosny, `${cislo(rosny)} °C`]);
    if (s.bat !== null) riadky.push([T.bateriaL, `${s.bat} %`]);
    if (g) riadky.push([T.cita, g.r === null ? g.meno : `${g.meno} · ${signal(g.r)}`]);
    return [...riadky, /** @type {[string, string]} */ ([T.posledne, kedy])];
}

/**
 * Okno Vonku: hlava, veľké čísla, krivky teploty a vlhkosti dneška s predpoveďou do polnoci, 14 dní a podrobnosti.
 * @param {VonkuStav} s @param {DenPredpovede[] | null | undefined} days @param {Date} now @param {string} tz
 */
export function vonkuPanel(s, days, now, tz) {
    const T = VONKU_TEXTS;
    const dnes = localDateKey(now, tz);
    const ticho = vonkuTicho(s, now.getTime());
    const kedy = kedyVonku(s.at, now, tz);
    // Posledné meranie býva novšie ako posledný bod (ten je raz za VONKU.bodMin).
    const at = new Date(s.at);
    const posledny = /** @type {BodDna} */ ([localMinutes(at, tz), s.t, s.rh]);
    const body = localDateKey(at, tz) === dnes ? [...s.body, posledny] : s.body;
    const teploty = body.map((b) => b[1]);
    const bat = slabaBateriaVonku(s) ? ` · ${T.bateria(/** @type {number} */ (s.bat))}` : '';
    return {
        nadpis: T.nazov,
        pod: (ticho ? T.ticho(kedy) : T.meranie(kedy)) + bat,
        upozorni: ticho || !!bat,
        ticho,
        t: cislo(s.t),
        rh: String(s.rh),
        dnes: teploty.length ? T.dnes(cislo(Math.min(...teploty)), cislo(Math.max(...teploty))) : T.teplota,
        graf: grafDna(s, body, days, dnes, localMinutes(now, tz)),
        dni: dni14(s, dnes, teploty),
        podrobnosti: podrobnosti(s, kedy),
    };
}
