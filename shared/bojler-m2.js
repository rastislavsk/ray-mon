// Ohrev vody M2 „Energia v zásobníku“ (docs/navrhy/bojler-m2.html, časť 2; rozhodnuté 2. 12. 2026). Worker si vedie, koľko
// kWh tepla je v bojleri nad teplotou studenej vody (E): pripočíta, čo zmerala zásuvka, odpočíta naučené straty. Kotvy
// opravujú odhad - plný (čidlo na cieli, termostat vypol) a prudký pokles spodného čidla (veľký odber). Koľko kWh odber vzal,
// dopočíta pri ďalšej kotve „plný“. Z denných záznamov odberov sa učí profil dňa (pracovný deň / víkend) a plán vyberie
// najlacnejšie štvrťhodiny na `horizontH` hodín dopredu tak, aby pred každým zvyčajným odberom bolo v bojleri dosť.
// Čisté funkcie - čas, merania aj nastavenie prichádzajú ako parametre. Volá ich Durable Object účtu (worker/src/ucet.js).

import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { minutesToTimeStr } from './format.js';
import { weekdayOf } from './tariff.js';
import { DATE_RE, isObj } from './valid.js';

const M = BOJLER_M2;
const MIN = 60 * 1000;
const HOD = 60 * MIN;
const STVRT = BOJLER_TERMIN.stvrtMin;
const STVRTI = MINUTES_PER_DAY / STVRT;

/** Veľký odber v dni: minúta dňa a Wh. @typedef {[number, number]} Odber */
/**
 * Záznam dňa: dátum, či je víkend, veľké odbery, drobné (Wh) a najnižšia teplota spodného čidla (°C, chýba v dňoch bez čidla
 * a v starších záznamoch) - z nej je teplota studenej vody.
 * @typedef {{ d: string, v: boolean, o: Odber[], m: number, t?: number }} DenM2
 */
/**
 * Stav modelu medzi hláseniami zásuvky: teplo `E` (Wh nad studenou vodou), čas a počítadlo energie zásuvky pri poslednom
 * hlásení (`at`, `e`, Wh) a jej príkon (`w`), straty `k` (W/°C), teplota studenej vody `ts` a termostatu `tt` (°C, null kým
 * nevypol pri čidle), posledná kotva „plný“ (`kotva`: kedy, E, dodané a straty od nej), veľké odbery od nej (`odbery`, ms),
 * teploty za posledných BOJLER_M2.odberMin minút (`okno`), posledný veľký odber (`poOdbere`, druhý pokles hneď po ňom nie je
 * ďalší odber), začiatok pokoja bez ohrevu a odberu (`pokoj`, učenie `k`), drobné odbery Wh za hodinu (`drobne`), kedy prišla
 * posledná teplota (`tAt`) a či je bojler po veľkom odbere rozvrstvený (`vrstvy`: dole studená, hore ešte teplá voda - kým
 * nezohreje, čidlo teplo zhora neobmedzí).
 * @typedef {{ E: number, at: number, e: number | null, w: number, k: number, ts: number, tt: number | null,
 *   kotva: { at: number, E: number, dod: number, str: number } | null, odbery: number[], okno: Array<[number, number]>,
 *   poOdbere: { at: number, min: number } | null, pokoj: { at: number, t: number } | null, drobne: number, tAt: number,
 *   vrstvy?: boolean }} StavM2
 */
/** Zvyčajný odber v profile dňa: od a do (minúty dňa), Wh a ako často býva (podiel dní). @typedef {{ od: number, do: number, wh: number, f: number }} Udalost */
/** Profil dňa. @typedef {{ prac: Udalost[], vik: Udalost[], dni: number }} ProfilM2 */

/** @param {number} x @param {number} a @param {number} b */
const orez = (x, a, b) => Math.min(b, Math.max(a, x));
/** @param {number} x */
const r1 = (x) => Math.round(x * 10) / 10;

/** Tepelná kapacita bojlera vo Wh na °C. @param {number} objemL */
export const kapacita = (objemL) => objemL * M.whNaLiterC;

/** Wh nad studenou vodou pri teplote `tC`. @param {number} objemL @param {number} tC @param {number} ts */
export const teploWh = (objemL, tC, ts) => Math.max(0, kapacita(objemL) * (tC - ts));

/** Stav na začiatku: prázdny bojler s predvolenými stratami a studenou vodou. @param {number} at @returns {StavM2} */
export const stavZaciatok = (at) => ({
    E: 0,
    at,
    e: null,
    w: 0,
    k: M.kWnaC,
    ts: M.studenaC,
    tt: null,
    kotva: null,
    odbery: [],
    okno: [],
    poOdbere: null,
    pokoj: null,
    drobne: M.drobneWhH,
    tAt: 0,
});

/** Je deň víkend? @param {string} d */
export const vikend = (d) => weekdayOf(d) >= 6;

/**
 * Teplota plného bojlera: hranica z Nastavenia, bez nej teplota, pri ktorej termostat vypína (na čidle), inak BOJLER_M2.cielC.
 * Termostat hranicu neobmedzí (6. 12. 2026: naučených 65 °C zrušilo zvýšenie hranice na 70 °C) - keď vypne skôr, bojler je
 * plný aj tak (kotva v krokM2).
 * @param {number | null} hranica @param {StavM2} s
 */
export const cielTeploty = (hranica, s) => hranica ?? s.tt ?? M.cielC;

/**
 * Teplota studenej vody: najnižšia teplota spodného čidla za BOJLER_M2.studenaDni dní (po veľkom odbere je pri ňom voda
 * z vodovodu), orezaná na BOJLER_M2.studenaRozsah. Kým dní s teplotou nie je BOJLER_M2.studenaMinDni (odber ešte nemusel
 * byť), nie nad BOJLER_M2.studenaC.
 * @param {DenM2[]} dni @param {string} dnes
 */
export function studenaVoda(dni, dnes) {
    const od = addDays(dnes, -M.studenaDni);
    const t = dni.filter((x) => x.d > od && x.d <= dnes && typeof x.t === 'number').map((x) => /** @type {number} */ (x.t));
    const min = t.length < M.studenaMinDni ? Math.min(M.studenaC, ...t) : Math.min(...t);
    return orez(min, M.studenaRozsah[0], M.studenaRozsah[1]);
}

/**
 * Energia dodaná zásuvkou od posledného hlásenia (Wh): z počítadla, keď dáva zmysel, inak príkon × čas.
 * @param {StavM2} s @param {{ at: number, eWh: number | null, w: number }} h @param {number} hod
 */
function dodane(s, h, hod) {
    const zPrikonu = Math.max(0, s.w) * hod;
    if (h.eWh === null || s.e === null) return zPrikonu;
    const d = h.eWh - s.e;
    // Počítadlo po reštarte zásuvky začína od nuly - vtedy príkon × čas.
    return d >= 0 && d <= M.maxW * hod + 50 ? d : zPrikonu;
}

/**
 * Straty za `hod` hodín pri teple `E` (Wh): k × (priemerná teplota vody − okolie).
 * @param {StavM2} s @param {number} E @param {number} objemL @param {number} hod
 */
export const straty = (s, E, objemL, hod) => s.k * Math.max(0, s.ts + E / kapacita(objemL) - M.okolieC) * hod;

/**
 * Kotva „plný“: E je plný bojler. Čo sa od predošlej kotvy minulo navyše proti odhadu, rozdelí: drobné podľa naučenej
 * rýchlosti (bez veľkých odberov sa ňou učí), zvyšok rovným dielom veľkým odberom, ktoré čidlo videlo. Veľkosť odberov
 * dopíše do záznamov ich dňa (zapísané sú od chvíle, keď ich čidlo videlo, s 0 Wh), drobné do dňa kotvy.
 * @param {StavM2} s @param {DenM2[]} dni @param {number} at @param {number} plny @param {string} tz
 * @returns {{ s: StavM2, dni: DenM2[] }}
 */
export function kotvaPlny(s, dni, at, plny, tz) {
    let nove = dni;
    let drobne = s.drobne;
    if (s.kotva) {
        const spotreba = Math.max(0, s.kotva.E + s.kotva.dod - s.kotva.str - plny);
        const hod = (at - s.kotva.at) / HOD;
        const n = s.odbery.length;
        const m = n ? Math.min(spotreba, s.drobne * hod) : spotreba;
        if (!n && hod >= 3) drobne = orez(s.drobne + M.ucenie * (spotreba / hod - s.drobne), 0, 300);
        const kazdy = n ? (spotreba - m) / n : 0;
        for (const o of s.odbery) {
            const min = localMinutes(new Date(o), tz);
            nove = pripis(nove, o, tz, (d) => ({ ...d, o: d.o.map(([m, w]) => (m === min ? [m, Math.round(kazdy)] : [m, w])) }));
        }
        nove = pripis(nove, at, tz, (d) => ({ ...d, m: Math.round(d.m + m) }));
    }
    return { s: { ...s, E: plny, drobne, kotva: { at, E: plny, dod: 0, str: 0 }, odbery: [] }, dni: nove };
}

/**
 * Záznamy dní s upraveným dňom okamihu `at` (chýbajúci pribudne), najviac BOJLER_M2.dni najnovších.
 * @param {DenM2[]} dni @param {number} at @param {string} tz @param {(d: DenM2) => DenM2} fn
 */
function pripis(dni, at, tz, fn) {
    const d = localDateKey(new Date(at), tz);
    const stary = dni.find((x) => x.d === d) ?? { d, v: vikend(d), o: [], m: 0 };
    return [...dni.filter((x) => x.d !== d), fn(stary)].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-M.dni);
}

/**
 * Hlásenie zásuvky do modelu (každú minútu): E += dodané − straty, kotvy a učenie. `t` je teplota spodného čidla (null bez
 * teplomera či keď mlčí), `hranica` z Nastavenia (null - po termostat). Teplota studenej vody je z denných záznamov (studenaVoda).
 * Vracia nový stav a záznamy dní.
 * @param {StavM2} s0 @param {DenM2[]} dni
 * @param {{ at: number, eWh: number | null, w: number, rele: boolean, t: number | null }} h
 * @param {{ objemL: number, hranica: number | null, tz: string }} n
 * @returns {{ s: StavM2, dni: DenM2[] }}
 */
export function krokM2(s0, dni, h, n) {
    const s = { ...s0, ts: studenaVoda(dni, localDateKey(new Date(h.at), n.tz)) };
    const hod = orez((h.at - s.at) / HOD, 0, 24);
    const dod = dodane(s, h, hod);
    const str = straty(s, s.E, n.objemL, hod);
    const cielT = cielTeploty(n.hranica, s);
    const plny = teploWh(n.objemL, cielT, s.ts);
    const x = {
        ...s,
        E: orez(s.E + dod - str, 0, Math.max(plny, s.E)),
        at: h.at,
        e: h.eWh,
        w: h.rele ? h.w : 0,
        kotva: s.kotva ? { ...s.kotva, dod: s.kotva.dod + dod, str: s.kotva.str + str } : null,
        // Ohrev bojler premieša - vrstvy po odbere sú preč.
        vrstvy: dod > 5 ? false : s.vrstvy === true,
    };
    const r = h.t === null ? { s: x, dni } : sTeplotou(x, dni, { at: h.at, t: h.t }, { ...n, cielT, dod });
    // Termostat vypol (relé ostalo zapnuté, príkon klesol): bojler je plný pri teplote termostatu.
    return s.w >= BOJLER.hotovoW && h.rele && h.w < BOJLER.hotovoW ? poVypnuti(r.s, r.dni, h, n) : r;
}

/**
 * Krok s teplotou čidla: deň je pozorovaný (aj bez odberu sa ráta do toho, ako často odber býva) a pamätá si najnižšiu teplotu
 * čidla (studenaVoda), teplota spodného čidla je dolná hranica tepla (2. 12. 2026: bez toho ostalo E po prvotnom učení nízko,
 * hoci čidlo ukazovalo 60 °C, a appka hlásila, že voda nestihne termín) a mimo ohrevu a vrstiev po odbere aj horná s rezervou
 * BOJLER_M2.rozchodPodiel plného; kým čidlo nie je na cieli, bojler nie je plný (BOJLER_M2.nedohriataPodiel). Veľký odber sa
 * do dňa zapíše hneď (veľkosť dopíše kotva „plný“) a čidlo na cieli je kotva.
 * @param {StavM2} s @param {DenM2[]} dni @param {{ at: number, t: number }} h
 * @param {{ objemL: number, tz: string, cielT: number, dod: number }} n @returns {{ s: StavM2, dni: DenM2[] }}
 */
function sTeplotou(s, dni, h, n) {
    const tMin = Math.round(h.t * 10) / 10;
    let nove = pripis(dni, h.at, n.tz, (d) => (typeof d.t === 'number' && d.t <= tMin ? d : { ...d, t: tMin }));
    const plny = teploWh(n.objemL, n.cielT, s.ts);
    const zCidla = teploWh(n.objemL, Math.min(h.t, n.cielT), s.ts);
    // Spodné čidlo je najstudenšie miesto bojlera: voda v ňom má priemerne aspoň jeho teplotu - E nemôže byť menej.
    let E = Math.max(s.E, zCidla);
    if (n.dod <= 5 && !s.vrstvy) E = Math.min(E, zCidla + M.rozchodPodiel * plny);
    if (h.t < n.cielT - M.kotvaC) E = Math.min(E, M.nedohriataPodiel * plny);
    const r = teplota({ ...s, E }, h, n);
    if (r.odber) nove = pripis(nove, h.at, n.tz, (d) => ({ ...d, o: [...d.o, [localMinutes(new Date(h.at), n.tz), 0]] }));
    return r.plny ? kotvaPlny(r.s, nove, h.at, teploWh(n.objemL, n.cielT, r.s.ts), n.tz) : { s: r.s, dni: nove };
}

/**
 * Spotreba bojlera po dňoch pre učenie potreby bojlera (shared/ucenie.js): veľké odbery a drobné zo záznamov dní a straty
 * plného bojlera za 24 h pri naučených `k` - toľko energie treba za deň dodať, aby bol bojler znova plný. Drobné sa
 * pripisujú dňu kotvy „plný“, deň bez nej ich má v ďalšom; medián dní to vyrovná.
 * @param {DenM2[]} dni @param {StavM2} s @param {number} plnyC teplota plného bojlera (cielTeploty)
 * @returns {Array<{ d: string, wh: number }>}
 */
export function spotrebaDniM2(dni, s, plnyC) {
    const stratyDen = s.k * Math.max(0, plnyC - M.okolieC) * 24;
    return dni.map((x) => ({ d: x.d, wh: Math.round(x.o.reduce((a, [, wh]) => a + wh, 0) + x.m + stratyDen) }));
}

/**
 * Termostat vypol: kotva „plný“ pri teplote čidla, ktorú si zapamätá ako teplotu termostatu (pri plnom bojleri ju čidlo ukazuje).
 * @param {StavM2} s @param {DenM2[]} dni @param {{ at: number, t: number | null }} h
 * @param {{ objemL: number, hranica: number | null, tz: string }} n @returns {{ s: StavM2, dni: DenM2[] }}
 */
function poVypnuti(s, dni, h, n) {
    const x = { ...s, tt: h.t !== null && h.t >= BOJLER.vodaMinC ? h.t : s.tt };
    return kotvaPlny(x, dni, h.at, teploWh(n.objemL, cielTeploty(n.hranica, x), x.ts), n.tz);
}

/**
 * Teplota čidla v kroku: veľký odber (prudký pokles - E najviac to, čo je nad čidlom, bojler je rozvrstvený), učenie strát
 * a či čidlo práve dosiahlo cieľ (kotva „plný“).
 * @param {StavM2} s @param {{ at: number, t: number }} h @param {{ cielT: number, objemL: number, dod: number }} n
 * @returns {{ s: StavM2, plny: boolean, odber: boolean }}
 */
function teplota(s, { at, t }, { cielT, objemL, dod }) {
    const okno = [...s.okno.filter(([a]) => at - a <= M.odberMin * MIN), /** @type {[number, number]} */ ([at, t])];
    const predtym = s.okno.length ? s.okno[s.okno.length - 1][1] : null;
    const hore = Math.max(...okno.map(([, x]) => x));
    const nedavno = s.odbery.some((o) => at - o <= M.odberMin * MIN) || (s.poOdbere !== null && at - s.poOdbere.at <= M.odberMin * MIN);
    const odber = hore - t >= M.odberC && !nedavno;
    let x = { ...s, okno, tAt: at };
    x = { ...x, poOdbere: s.poOdbere && at - s.poOdbere.at <= 3 * HOD ? s.poOdbere : null };
    x = { ...x, ...ucStraty(x, { at, t }, { cielT, objemL }, dod > 5 || odber) };
    if (odber) {
        const zvysok = (1 - M.podielPodCidlom) * teploWh(objemL, hore, x.ts);
        x = { ...x, E: Math.min(x.E, zvysok), odbery: [...x.odbery, at], poOdbere: { at, min: t }, vrstvy: true };
    }
    // Čidlo práve dosiahlo cieľ - alebo je na ňom a kotva ešte nebola (prvé hlásenie s teplomerom).
    const plny = t >= cielT - M.kotvaC && ((predtym !== null && predtym < cielT - M.kotvaC) || !s.kotva);
    return { s: x, plny, odber };
}

/**
 * Učenie strát z pokoja (bez ohrevu a odberu aspoň BOJLER_M2.pokojMinH hodín, bojler blízko plného - spodné čidlo vtedy
 * ukazuje priemernú teplotu): k = pokles za hodinu × kapacita / (teplota − okolie). Pokoj dlhší než 8 h sa vyhodnotí a začne znova.
 * @param {StavM2} s @param {{ at: number, t: number }} h @param {{ cielT: number, objemL: number }} n @param {boolean} rusi
 * @returns {Partial<StavM2>}
 */
function ucStraty(s, { at, t }, { cielT, objemL }, rusi) {
    const p = s.pokoj;
    const hod = p ? (at - p.at) / HOD : 0;
    const k = p && (rusi || hod >= 8) ? kZPokoja(s.k, p, { t, hod, cielT, objemL }) : s.k;
    if (rusi) return { k, pokoj: null };
    return { k, pokoj: !p || hod >= 8 ? { at, t } : p };
}

/**
 * Straty z jedného pokoja, keď sa dajú merať: aspoň BOJLER_M2.pokojMinH hodín, začal blízko plného a čidlo klesalo
 * 0,1 °C až BOJLER_M2.stratyMaxC za hodinu (spodné čidlo klesá aj pri drobných odberoch - rýchlejší pokles nie sú straty).
 * @param {number} k @param {{ at: number, t: number }} p @param {{ t: number, hod: number, cielT: number, objemL: number }} m
 */
function kZPokoja(k, p, { t, hod, cielT, objemL }) {
    const pokles = (p.t - t) / Math.max(hod, 1e-9);
    if (hod < M.pokojMinH || p.t < cielT - 5 || pokles < 0.1 || pokles > M.stratyMaxC) return k;
    const zMerania = (pokles * kapacita(objemL)) / Math.max(1, (p.t + t) / 2 - M.okolieC);
    return r1(orez(k + M.ucenie * (zMerania - k), M.kRozsah[0], M.kRozsah[1]));
}

/** Vážený kvantil. @param {Array<[number, number]>} hodnoty [hodnota, váha] @param {number} q */
function kvantil(hodnoty, q) {
    const s = [...hodnoty].sort((a, b) => a[0] - b[0]);
    const spolu = s.reduce((a, [, w]) => a + w, 0);
    let acc = 0;
    for (const [x, w] of s) {
        acc += w;
        if (acc >= q * spolu - 1e-9) return x;
    }
    return s[s.length - 1][0];
}

/**
 * Profil dňa z denných záznamov (BOJLER_M2): pre každú polhodinu podiel dní (vážený vekom), v ktorých bol veľký odber do
 * `oknoMin` od nej; súvislé polhodiny aspoň `pohodlie` sú jeden zvyčajný odber - od (10 % odberov skôr nebýva) do, Wh, ktoré
 * stačia v `kvantil` dní, a ako často. Víkend z pracovných dní, kým víkendových nie je `minVikend`.
 * @param {DenM2[]} dni @param {string} dnes @returns {ProfilM2}
 */
export function profilM2(dni, dnes) {
    const vaha = (/** @type {string} */ d) => 0.5 ** ((Date.parse(dnes) - Date.parse(d)) / 86400000 / M.polcasDni);
    const pre = (/** @type {boolean} */ v) => {
        const vlastne = dni.filter((x) => x.v === v && x.d <= dnes);
        return udalosti(v && vlastne.length < M.minVikend ? dni.filter((x) => !x.v && x.d <= dnes) : vlastne, vaha);
    };
    return { prac: pre(false), vik: pre(true), dni: dni.length };
}

/**
 * Zvyčajné odbery z dní jedného typu. @param {DenM2[]} dni @param {(d: string) => number} vaha @returns {Udalost[]}
 */
function udalosti(dni, vaha) {
    const spolu = dni.reduce((a, x) => a + vaha(x.d), 0);
    if (!spolu) return [];
    const blizko = (/** @type {DenM2} */ x, /** @type {number} */ c) => x.o.some(([m]) => Math.abs(m - c) <= M.oknoMin);
    const f = Array.from({ length: 48 }, (_, i) => dni.reduce((a, x) => a + (blizko(x, i * 30 + 15) ? vaha(x.d) : 0), 0) / spolu);
    return useky(f).flatMap(([i, j]) => udalost(dni, vaha, f, i, j));
}

/**
 * Úseky polhodín, v ktorých odber býva aspoň v BOJLER_M2.pohodlie dní; polhodina pod hranicou medzi dvoma častými patrí
 * do toho istého úseku (časy sa deň čo deň trochu líšia). @param {number[]} f @returns {Array<[number, number]>}
 */
function useky(f) {
    const casto = (/** @type {number} */ i) => i >= 0 && i < f.length && f[i] >= M.pohodlie - 1e-9;
    /** @type {Array<[number, number]>} */ const out = [];
    for (let i = 0; i < f.length; i++) {
        if (!casto(i) || casto(i - 1) || casto(i - 2)) continue;
        let j = i;
        while (casto(j + 1) || casto(j + 2)) j++;
        out.push([i, j]);
    }
    return out;
}

/**
 * Zvyčajný odber z úseku polhodín `i` až `j`: od, do, Wh a ako často; bez odberov v okne nič.
 * @param {DenM2[]} dni @param {(d: string) => number} vaha @param {number[]} f @param {number} i @param {number} j @returns {Udalost[]}
 */
function udalost(dni, vaha, f, i, j) {
    const od = i * 30 + 15 - M.oknoMin;
    const doM = j * 30 + 15 + M.oknoMin;
    const casy = dni.flatMap((x) =>
        x.o.filter(([m]) => m >= od && m <= doM).map(([m]) => /** @type {[number, number]} */ ([m, vaha(x.d)])),
    );
    const sucty = dni.flatMap((x) => {
        const wh = x.o.filter(([m]) => m >= od && m <= doM).reduce((a, [, w]) => a + w, 0);
        return wh > 0 ? [/** @type {[number, number]} */ ([wh, vaha(x.d)])] : [];
    });
    if (!casy.length) return [];
    return [
        {
            od: Math.floor(kvantil(casy, 0.1) / STVRT) * STVRT,
            do: Math.min(MINUTES_PER_DAY, Math.ceil((kvantil(casy, 0.9) + 30) / STVRT) * STVRT),
            wh: sucty.length ? Math.round(kvantil(sucty, M.kvantil)) : 0,
            f: Math.round(Math.max(...f.slice(i, j + 1)) * 100) / 100,
        },
    ];
}

/**
 * Požiadavka plánu: štvrťhodina (od dnešnej polnoci), koľko Wh musí byť v bojleri pred ňou, koľko sa v nej minie a odkiaľ je.
 * @typedef {{ q: number, wh: number, minie: number, druh: 'odber' | 'termin' }} Poziadavka
 */

/**
 * Vstup plánu. `now` (ms) a `tz`, stav, objem a teplota plného (`plny` Wh), príkon (W), profil, režim a termín (minúta dňa,
 * `terminDnes`: dnes už splnený), vstupy dňa od telefónu (prebytok bez bojlera kW, cena siete po štvrťhodinách, hodnota kWh
 * prebytku `slnko`), či čidlo mlčí (rezerva dvojnásobná) a drahá sieť po štvrťhodinách dňa (`vt`, 1 = drahé pásmo; bez nej
 * null) - vtedy plán nehreje nikdy (docs/navrhy/bojler-najnizsia.html).
 * @typedef {{ now: number, tz: string, s: StavM2, objemL: number, plny: number, prikonW: number, profil: ProfilM2,
 *   rezim: import('./config.js').RezimM2, terminMin: number, terminDnes: boolean, cidloMlci: boolean,
 *   vstupy: { d: string, free: number[], cena: number[], slnko?: number } | null, vt?: number[] | null }} VstupPlanu
 */

/** Rezerva pred odberom (Wh). @param {ProfilM2} p @param {boolean} cidloMlci */
export const rezerva = (p, cidloMlci) => (p.dni < M.istychDni ? M.rezervaStartWh : M.rezervaWh) * (cidloMlci ? 2 : 1);

/**
 * Požiadavky na `horizontH` hodín: zvyčajné odbery z profilu podľa typu dňa a pri „Istote“ plný bojler v termíne (dnešný,
 * keď ešte nie je splnený). Pri „Len učení“ bez jediného naučeného odberu drží plný bojler v termíne, kým sa nenaučí.
 * @param {VstupPlanu} v @param {number} q0 štvrťhodina teraz @returns {Poziadavka[]}
 */
export function poziadavky(v, q0) {
    const dnes = localDateKey(new Date(v.now), v.tz);
    const koniec = q0 + (M.horizontH * 60) / STVRT;
    const rez = rezerva(v.profil, v.cidloMlci);
    const nic = !v.profil.prac.length && !v.profil.vik.length;
    const termin = v.rezim === 'istota' || nic;
    /** @type {Poziadavka[]} */ const out = [];
    for (let off = 0; off * STVRTI < koniec; off++) {
        // Viac než plný bojler mať nejde - väčší odber dostane plný.
        for (const u of vikend(addDays(dnes, off)) ? v.profil.vik : v.profil.prac)
            if (u.wh > 0)
                out.push({
                    q: off * STVRTI + u.od / STVRT,
                    wh: Math.min(u.wh + rez, v.plny),
                    minie: Math.min(u.wh, v.plny),
                    druh: 'odber',
                });
        if (termin && !(off === 0 && v.terminDnes))
            out.push({ q: off * STVRTI + v.terminMin / STVRT, wh: v.plny, minie: 0, druh: 'termin' });
    }
    return out.filter((r) => r.q > q0 && r.q < koniec).sort((a, b) => a.q - b.q);
}

/**
 * Plán ohrevu (docs/navrhy/bojler-m2.html, 2.3): od prvej požiadavky, ktorej chýba energia, vyberá najlacnejšiu štvrťhodinu
 * pred ňou (cena = podiel slnka × hodnota prebytku + zvyšok × cena siete, zaťažená stratami do požiadavky; pri rovnakej cene
 * neskoršiu), kým sú všetky splnené. Plný bojler sa už nehreje zo siete. Čo sa stihnúť nedá, je v `nestihne`.
 * @param {VstupPlanu} v
 * @returns {{ q0: number, stvrte: number[], nestihne: Poziadavka[], poziadavky: Poziadavka[], E: number[] }}
 */
export function planM2(v) {
    const q0 = Math.floor(localMinutes(new Date(v.now), v.tz) / STVRT);
    const N = (M.horizontH * 60) / STVRT;
    const p = { v, q0, N, req: poziadavky(v, q0), krokWh: (v.prikonW * STVRT) / 60 };
    const ceny = cenyPlanu(v, q0, N);
    /** @type {Set<number>} */ const vybrate = new Set();
    /** @type {Set<Poziadavka>} */ const vzdane = new Set();
    /** @type {Map<Poziadavka, Set<number>>} */ const zbytocne = new Map();
    let sim = simuluj(p, vybrate);
    for (let krok = 0; krok < 4 * N; krok++) {
        // Plný je bojler do jednej štvrťhodiny ohrevu pod plným - ohrev sa pri ňom zastaví, dohreje termostat.
        const chyba = p.req.find((r) => !vzdane.has(r) && (sim.pred.get(r) ?? 0) < Math.min(r.wh, v.plny - p.krokWh) - 1);
        if (!chyba) break;
        const preskoc = zbytocne.get(chyba) ?? new Set();
        const naj = najlacnejsia(p, ceny, chyba.q - q0, (i) => vybrate.has(i) || preskoc.has(i) || sim.E[i] > v.plny - p.krokWh / 2);
        if (naj < 0) {
            vzdane.add(chyba);
            continue;
        }
        vybrate.add(naj);
        const nova = simuluj(p, vybrate);
        const krokWh = p.krokWh;
        // Štvrťhodina, po ktorej by bojler pred požiadavkou aj tak narazil na plný (napr. pred iným odberom), nepomôže.
        if ((nova.pred.get(chyba) ?? 0) - (sim.pred.get(chyba) ?? 0) < krokWh * 0.3) {
            vybrate.delete(naj);
            zbytocne.set(chyba, preskoc.add(naj));
        } else sim = nova;
    }
    return { q0, stvrte: [...vybrate].map((i) => q0 + i).sort((x, y) => x - y), nestihne: [...vzdane], poziadavky: p.req, E: sim.E };
}

/**
 * Cena kWh ohrevu v každej štvrťhodine plánu: podiel slnka × hodnota prebytku + zvyšok × cena siete. Slnko len dnes
 * (vstupy sú na deň), bez vstupov všade rovnako. V drahej sieti nekonečno - plán ju nevyberie nikdy (rozvrh pásiem
 * dneška platí aj zajtra).
 * @param {VstupPlanu} v @param {number} q0 @param {number} N
 */
function cenyPlanu(v, q0, N) {
    const pKw = v.prikonW / 1000;
    return Array.from({ length: N }, (_, i) => {
        const a = q0 + i;
        if (v.vt?.[a % STVRTI] === 1) return Infinity;
        if (!v.vstupy) return 1;
        const slnko = a < STVRTI ? Math.min(1, (v.vstupy.free[a % STVRTI] * BOJLER_TERMIN.neistota) / pKw) : 0;
        return slnko * (v.vstupy.slnko ?? 0) + (1 - slnko) * v.vstupy.cena[a % STVRTI];
    });
}

/**
 * Najlacnejšia štvrťhodina pred požiadavkou `r` (index v pláne), ktorú `vynechaj` nevylúči - cena zaťažená stratami do
 * požiadavky, pri rovnakej neskoršia. Žiadna -1.
 * @param {{ v: VstupPlanu }} p @param {number[]} ceny @param {number} r @param {(i: number) => boolean} vynechaj
 */
function najlacnejsia({ v }, ceny, r, vynechaj) {
    const lambda = v.s.k / kapacita(v.objemL);
    const cenaPre = (/** @type {number} */ i) => ceny[i] * (1 + (lambda * (r - i) * STVRT) / 60);
    let naj = -1;
    for (let i = 0; i < r; i++) if (Number.isFinite(ceny[i]) && !vynechaj(i) && (naj < 0 || cenaPre(i) <= cenaPre(naj) + 1e-9)) naj = i;
    return naj;
}

/**
 * Teplo v bojleri na začiatku každej štvrťhodiny plánu a pred každou požiadavkou.
 * @param {{ v: VstupPlanu, q0: number, N: number, req: Poziadavka[], krokWh: number }} p @param {Set<number>} vybrate
 */
function simuluj({ v, q0, N, req, krokWh }, vybrate) {
    let E = v.s.E;
    /** @type {number[]} */ const out = [];
    /** @type {Map<Poziadavka, number>} */ const pred = new Map();
    const hod = STVRT / 60;
    for (let i = 0; i < N; i++) {
        for (const r of req) if (r.q === q0 + i) pred.set(r, E);
        out.push(E);
        for (const r of req) if (r.q === q0 + i) E -= r.minie;
        if (vybrate.has(i)) E = Math.min(Math.max(E, v.plny), E + krokWh);
        E = Math.max(0, E - straty(v.s, E, v.objemL, hod) - v.s.drobne * hod);
    }
    return { E: out, pred };
}

/**
 * Má byť bojler zapnutý (2.4)? V ručnom režime relé, ako je. Inak podľa plánu, alebo zo slnka navyše: prebytok bez bojlera
 * aspoň `slnkoPodiel` príkonu (zapnutý drží do `slnkoVypPodiel`) a teplo pod stropom pri slnku - najviac toľko nad plný,
 * koľko sa do 24 h minie. Vracia aj, či hreje zo slnka nad plný (zásuvke vtedy ide hranica „Pri slnku najviac“) a prečo
 * (`dovod`, DovodM2 - pre históriu rozhodnutí a log).
 * S čidlom a hranicou (`cidlo`, docs/navrhy/bojler-m2-cidlo.html, C, 6. 12. 2026) plán hreje, kým voda nie je nahriata
 * (`nahriata`, strazVodu - hranica s hysterézou BOJLER.vodaHystC, takže po nahriatí nezapne ani ďalší úsek plánu), a ohrev,
 * ktorý plán začal, dohreje aj za koniec úseku (`dohrev`); odhad tepla na to nestačí - 4. a 5. 12. 2026 vypol pri 55 a 50 °C.
 * Bez čidla plán hreje pod plný a vypnutý bojler zapne až pol štvrťhodiny ohrevu pod plným (5. 12. 2026 na hranici plného
 * zapínal a vypínal každú minútu).
 * V drahej sieti (`vt`) plán ani najnižšia teplota nehreje nikdy, zo slnka áno (docs/navrhy/bojler-najnizsia.html). Mimo nej
 * voda pod najnižšou teplotou (`pod`, podNajnizsou) hreje, aj keď plán nie - po slnku, ktoré má prednosť.
 * Slnečná štvrťhodina plánu bez skutočného prebytku (`bezSlnka`, docs/navrhy/bojler-overenie-slnka.html) nehreje - Worker ju
 * vylúči a plán ohrev presunie; dôvod `bezSlnka`.
 * @param {{ rucne: boolean, rele: boolean, planTeraz: boolean, E: number, plny: number, strop: number, spotreba24: number,
 *   prebytokKw: number | null, prikonW: number, cidlo: boolean, nahriata: boolean, dohrev: boolean, vt: boolean, pod: boolean,
 *   bezSlnka?: boolean }} v
 * @returns {{ zapni: boolean, slnkom: boolean, dovod: DovodM2 }}
 */
export function rozhodniM2(v) {
    if (v.rucne) return { zapni: v.rele, slnkom: false, dovod: 'rucne' };
    const krokWh = (v.prikonW * STVRT) / 60;
    const plnyOdhad = v.E >= v.plny - krokWh;
    if (!v.vt && planHreje(v, krokWh)) return { zapni: true, slnkom: false, dovod: 'plan' };
    if (slnkoHreje(v)) return { zapni: true, slnkom: plnyOdhad, dovod: 'slnko' };
    if (!v.vt && v.pod && !v.nahriata) return { zapni: true, slnkom: false, dovod: 'najnizsia' };
    return { zapni: false, slnkom: false, dovod: dovodVypnuteho(v, plnyOdhad, krokWh) };
}

/**
 * Prečo bojler nehreje: drahá sieť zastavila plán, jeho dohrev či ohrev pod najnižšou teplotou (`vt`, docs/navrhy/bojler-hlasky.html),
 * slnečná štvrťhodina plánu bez skutočného slnka (`bezSlnka`), plný, alebo plán hreje neskôr.
 * @param {Parameters<typeof rozhodniM2>[0]} v @param {boolean} plnyOdhad @param {number} krokWh @returns {DovodM2}
 */
function dovodVypnuteho(v, plnyOdhad, krokWh) {
    const plny = plnyOdhad || (v.cidlo && v.nahriata);
    if (!plny && vtBrani(v, krokWh)) return 'vt';
    if (v.bezSlnka && v.planTeraz && !v.vt && !plny) return 'bezSlnka';
    return plny ? 'plny' : 'caka';
}

/**
 * Bráni drahá sieť ohrevu, ktorý by inak bežal - plánu, jeho dohrevu či ohrevu pod najnižšou teplotou?
 * @param {Parameters<typeof rozhodniM2>[0]} v @param {number} krokWh
 */
const vtBrani = (v, krokWh) => v.vt && (planHreje(v, krokWh) || (v.pod && !v.nahriata));

/**
 * Hreje plán? S čidlom, kým voda nie je nahriata (aj ohrev, ktorý plán začal, za koniec úseku), bez neho pod plný - vypnutý
 * bojler až pol štvrťhodiny ohrevu pod plným. @param {Parameters<typeof rozhodniM2>[0]} v @param {number} krokWh
 */
const planHreje = (v, krokWh) => {
    const teraz = v.planTeraz && !v.bezSlnka;
    return v.cidlo ? (teraz || v.dohrev) && !v.nahriata : teraz && v.E < v.plny - (v.rele ? 0 : krokWh / 2);
};

/**
 * Hreje slnko navyše? Prebytok aspoň BOJLER_M2.slnkoPodiel príkonu (zapnutý drží do slnkoVypPodiel) a teplo pod stropom.
 * @param {Parameters<typeof rozhodniM2>[0]} v
 */
function slnkoHreje(v) {
    const prah = (v.rele ? M.slnkoVypPodiel : M.slnkoPodiel) * (v.prikonW / 1000);
    return v.prebytokKw !== null && v.prebytokKw >= prah - 1e-9 && v.E < Math.min(v.strop, v.plny + v.spotreba24);
}

/**
 * Je voda pod najnižšou teplotou (docs/navrhy/bojler-najnizsia.html)? Pod ňou áno; a kým voda od poklesu pod ňu (`drzi`:
 * predošlé hlásenie bolo pod najnižšou) nemá o BOJLER.vodaHystC viac - aj keď medzitým hrialo slnko či plán alebo ohrev
 * prerušila drahá sieť (11. 12. 2026 slnko prevzalo ohrev a po ňom bojler vypol pri 40,0 a 43,6 °C). Bez teploty nie.
 * @param {number | null} t @param {number} najnizsiaC @param {boolean} drzi
 */
export const podNajnizsou = (t, najnizsiaC, drzi) => t !== null && (t < najnizsiaC || (drzi && t < najnizsiaC + BOJLER.vodaHystC));

/**
 * Prečo bojler hreje či nie (história rozhodnutí, docs/navrhy/bojler-historia.html): `plan` štvrťhodina plánu, `slnko` prebytok
 * navyše, `plny` bojler je plný, `caka` plán hreje neskôr, `hranica` voda dosiahla hranicu, `rucne` ručný režim, `najnizsia`
 * voda klesla pod najnižšiu teplotu (docs/navrhy/bojler-najnizsia.html), `bezSlnka` slnečná štvrťhodina plánu bez skutočného
 * prebytku (docs/navrhy/bojler-overenie-slnka.html), `vt` drahá sieť zastavila ohrev zo siete (docs/navrhy/bojler-hlasky.html).
 * @typedef {'plan' | 'slnko' | 'plny' | 'caka' | 'hranica' | 'rucne' | 'najnizsia' | 'bezSlnka' | 'vt'} DovodM2
 */
/** Záznam histórie: minúta od epochy, percentá plného, teplota čidla (desatiny °C, null bez nej), zapnuté (1/0), dôvod. @typedef {[number, number, number | null, 0 | 1, DovodM2]} ZaznamM2 */

/**
 * História rozhodnutí (`bdg:`): nový záznam, keď od posledného prešlo aspoň BOJLER_M2.historiaKrokMin minút alebo sa zmenilo
 * zapnutie či dôvod; drží sa BOJLER_M2.historiaH hodín. Nezmenená história je to isté pole (volajúci ju nezapisuje).
 * @param {ZaznamM2[]} zoznam @param {ZaznamM2} z @returns {ZaznamM2[]}
 */
export function pridajZaznam(zoznam, z) {
    const posl = zoznam[zoznam.length - 1];
    if (posl && z[0] - posl[0] < M.historiaKrokMin && posl[3] === z[3] && posl[4] === z[4]) return zoznam;
    return [...zoznam.filter((x) => z[0] - x[0] < M.historiaH * 60), z];
}

/** Všetky dôvody rozhodnutia. @type {DovodM2[]} */
export const DOVODY_M2 = ['plan', 'slnko', 'plny', 'caka', 'hranica', 'rucne', 'najnizsia', 'bezSlnka', 'vt'];

/** História z úložiska (nedôveryhodná) - len platné záznamy. @param {unknown} raw @returns {ZaznamM2[]} */
export function historiaM2Z(raw) {
    if (!Array.isArray(raw)) return [];
    const num = (/** @type {unknown} */ x) => typeof x === 'number' && Number.isFinite(x);
    const dovody = DOVODY_M2;
    return raw.filter(
        (x) =>
            Array.isArray(x) &&
            x.length === 5 &&
            num(x[0]) &&
            num(x[1]) &&
            (x[2] === null || num(x[2])) &&
            (x[3] === 0 || x[3] === 1) &&
            dovody.includes(x[4]),
    );
}

/*
 * Overenie slnka a stabilný plán (docs/navrhy/bojler-overenie-slnka.html, 7. 12. 2026): 7. 12. plán preskakoval medzi
 * takmer rovnako drahými úsekmi, o 11:11 trafil práve bežiacu štvrťhodinu a dohrev z nej spravil 32 minút ohrevu zo siete
 * až na hranicu - predpoveď sľubovala slnko, dom pritom bral zo siete 4 až 12 kW.
 */

/** Štvrťhodiny plánu a kedy v ňom prvý raz boli (epocha v štvrťhodinách → ms). @typedef {Record<string, number>} StabilitaM2 */

/**
 * Stabilita plánu (`bps:`): pre štvrťhodinu teraz a nasledujúcu, ktoré sú v pláne, kedy v ňom boli prvý raz (pokiaľ v ňom
 * ostali bez prestávky). `q0` je štvrťhodina teraz v číslovaní plánu, `eq0` tá istá od epochy.
 * @param {StabilitaM2 | null | undefined} stara @param {number[]} stvrte @param {number} q0 @param {number} eq0 @param {number} at
 * @returns {StabilitaM2}
 */
export function stabilitaPlanu(stara, stvrte, q0, eq0, at) {
    /** @type {StabilitaM2} */ const out = {};
    for (const i of [0, 1]) if (stvrte.includes(q0 + i)) out[eq0 + i] = typeof stara?.[eq0 + i] === 'number' ? stara[eq0 + i] : at;
    return out;
}

/**
 * Smie úsek plánu začať? Štvrťhodina teraz je v pláne aspoň BOJLER_M2.stabilMin minút a z nej neprešlo BOJLER_M2.startDoMin
 * minút (neskôr počká na ďalšiu). Ohrev, ktorý plán už začal, toto nepotrebuje.
 * @param {StabilitaM2} stab @param {number} eq0 @param {number} at
 */
export function startPlanu(stab, eq0, at) {
    const od = stab[eq0];
    const vStvrti = (at - eq0 * STVRT * MIN) / MIN;
    return typeof od === 'number' && at - od >= M.stabilMin * MIN - 1 && vStvrti < M.startDoMin;
}

/**
 * Dohrev až po nahriatie len za posledným úsekom pred požiadavkou: medzi teraz a najbližšou požiadavkou už v pláne nie je
 * žiadna štvrťhodina. Bez požiadavky nie.
 * @param {number[]} stvrte @param {Poziadavka[]} poziadavky @param {number} q0
 */
export function dohrevPovoleny(stvrte, poziadavky, q0) {
    const r = poziadavky.find((p) => p.q > q0);
    return !!r && !stvrte.some((q) => q > q0 && q < r.q);
}

/**
 * Podiel príkonu, ktorý v štvrťhodine dňa `q` pokryje predpovedaný prebytok (s BOJLER_TERMIN.neistota); zajtra a bez vstupov 0.
 * @param {{ free: number[] } | null} vstupy @param {number} q @param {number} prikonW
 */
export const podielSlnka = (vstupy, q, prikonW) =>
    vstupy && q >= 0 && q < STVRTI ? Math.min(1, ((vstupy.free[q] ?? 0) * BOJLER_TERMIN.neistota) / Math.max(0.1, prikonW / 1000)) : 0;

/** Je štvrťhodina plánu slnečná (predpoveď pokryje aspoň BOJLER_M2.slnkoPlanPodiel príkonu)? @param {{ free: number[] } | null} vstupy @param {number} q @param {number} prikonW */
export const slnecna = (vstupy, q, prikonW) => podielSlnka(vstupy, q, prikonW) >= M.slnkoPlanPodiel - 1e-9;

/**
 * Je skutočné slnko? Prebytok bez bojlera aspoň BOJLER_M2.slnkoOverPodiel príkonu, zapnutý drží do slnkoDrzPodiel; bez
 * čerstvého merania nie.
 * @param {number | null} prebytokKw @param {number} prikonW @param {boolean} rele
 */
export const jeSlnko = (prebytokKw, prikonW, rele) =>
    prebytokKw !== null && prebytokKw >= (rele ? M.slnkoDrzPodiel : M.slnkoOverPodiel) * (prikonW / 1000) - 1e-9;

/** Oprava predpovede (`bkr:`): násobok `k`, kedy sa naposledy učila (`at`) a z ktorého merania (`m`). @typedef {{ k: number, at: number, m: number }} OpravaM2 */

/**
 * Násobok predpovede teraz: naučený pomer sa za BOJLER_TERMIN.korekciaMin minút od posledného učenia vytratí k 1.
 * @param {OpravaM2 | null | undefined} o @param {number} at
 */
export const nasobokTeraz = (o, at) => (o ? 1 + (o.k - 1) * Math.max(0, 1 - (at - o.at) / (BOJLER_TERMIN.korekciaMin * MIN)) : 1);

/**
 * Učenie opravy z nového merania: pomer skutočného a čakaného prebytku teraz (len keď čakaný je aspoň
 * BOJLER_TERMIN.korekciaOdKw), 0 až korekciaMax, krokom BOJLER_M2.korekciaUcenie. To isté meranie sa neráta dvakrát.
 * @param {OpravaM2 | null | undefined} stara
 * @param {{ at: number, meranieAt: number, prebytokKw: number | null, cakanyKw: number | null }} v
 * @returns {OpravaM2 | null}
 */
export function ucOpravu(stara, { at, meranieAt, prebytokKw, cakanyKw }) {
    if (prebytokKw === null || cakanyKw === null || cakanyKw < BOJLER_TERMIN.korekciaOdKw || stara?.m === meranieAt) return stara ?? null;
    const r = orez(Math.max(0, prebytokKw) / cakanyKw, 0, BOJLER_TERMIN.korekciaMax);
    const k = stara ? nasobokTeraz(stara, at) + M.korekciaUcenie * (r - nasobokTeraz(stara, at)) : r;
    return { k: Math.round(k * 1000) / 1000, at, m: meranieAt };
}

/**
 * Vstupy dňa opravené tým, čo slnko robí naozaj: prebytok od štvrťhodiny `q0` krát násobok, ktorý sa do
 * BOJLER_TERMIN.korekciaMin minút vytratí, a štvrťhodiny, v ktorých slnko neprišlo (`bez`), bez prebytku. Bez zmeny tie isté.
 * @template {{ free: number[] }} V
 * @param {V | null} vstupy @param {number} k násobok teraz @param {number} q0 @param {number[]} bez
 * @returns {V | null}
 */
export function opraveneVstupy(vstupy, k, q0, bez) {
    if (!vstupy || (Math.abs(k - 1) < 1e-9 && !bez.length)) return vstupy;
    const free = vstupy.free.map((f, q) => {
        if (bez.includes(q)) return 0;
        if (q < q0) return f;
        const vaha = Math.max(0, 1 - ((q - q0) * STVRT) / BOJLER_TERMIN.korekciaMin);
        return Math.round(f * (1 + (k - 1) * vaha) * 1000) / 1000;
    });
    return { ...vstupy, free };
}

/** Oprava predpovede z úložiska (nedôveryhodná), alebo null. @param {unknown} raw @returns {OpravaM2 | null} */
export function opravaZ(raw) {
    if (!isObj(raw)) return null;
    const o = /** @type {Record<string, unknown>} */ (raw);
    return [o.k, o.at, o.m].every((x) => typeof x === 'number' && Number.isFinite(x)) ? /** @type {OpravaM2} */ (raw) : null;
}

/** Štvrťhodiny dňa `d`, v ktorých slnko neprišlo (`bsl:`, nedôveryhodné). @param {unknown} raw @param {string} d @returns {number[]} */
export function bezSlnkaZ(raw, d) {
    if (!isObj(raw)) return [];
    const o = /** @type {Record<string, unknown>} */ (raw);
    return o.d === d && Array.isArray(o.q) ? o.q.filter((q) => Number.isInteger(q) && q >= 0 && q < STVRTI) : [];
}

/** Stabilita plánu z úložiska (nedôveryhodná). @param {unknown} raw @returns {StabilitaM2} */
export function stabilitaZ(raw) {
    if (!isObj(raw)) return {};
    /** @type {StabilitaM2} */ const out = {};
    for (const [q, v] of Object.entries(/** @type {Record<string, unknown>} */ (raw)))
        if (typeof v === 'number' && Number.isFinite(v)) out[q] = v;
    return out;
}

/** Koľko Wh sa podľa profilu minie do 24 h od štvrťhodiny `q0` (odbery + drobné). @param {Poziadavka[]} req @param {number} q0 @param {number} drobne */
export const spotreba24 = (req, q0, drobne) =>
    req.filter((r) => r.q - q0 < (24 * 60) / STVRT).reduce((a, r) => a + r.minie, 0) + drobne * 24;

/**
 * Stav modelu z úložiska (nedôveryhodný), alebo null. @param {unknown} raw @returns {StavM2 | null}
 */
export function stavM2Z(raw) {
    if (!isObj(raw)) return null;
    const o = /** @type {Record<string, unknown>} */ (raw);
    const num = (/** @type {unknown} */ x) => typeof x === 'number' && Number.isFinite(x);
    if (!num(o.E) || !num(o.at) || !num(o.k) || !num(o.ts) || !num(o.drobne)) return null;
    return /** @type {StavM2} */ (raw);
}

/** Záznamy dní z úložiska (nedôveryhodné) - len platné. @param {unknown} raw @returns {DenM2[]} */
export function dniM2Z(raw) {
    if (!Array.isArray(raw)) return [];
    const num = (/** @type {unknown} */ x) => typeof x === 'number' && Number.isFinite(x);
    return raw.filter(
        (x) =>
            isObj(x) &&
            typeof x.d === 'string' &&
            DATE_RE.test(x.d) &&
            typeof x.v === 'boolean' &&
            num(x.m) &&
            Array.isArray(x.o) &&
            x.o.every((/** @type {unknown} */ p) => Array.isArray(p) && p.length === 2 && p.every(num)) &&
            (x.t === undefined || num(x.t)),
    );
}

/**
 * Prvotné učenie z dát, ktoré Worker už má (docs/navrhy/bojler-m2.html, časť 4): teploty čidla po 5 minútach (`bt:`,
 * [minúta od epochy, desatiny °C]) a energia bojlera po dňoch (`bdn:`). Energiu dňa rozloží na 5-minútové úseky, v ktorých
 * teplota stúpala (vtedy hrial), a koniec ohrevu nad BOJLER.vodaMinC berie ako vypnutie termostatom. Potom pustí tie isté
 * kroky ako živé hlásenia (krokM2) - odbery, ich veľkosť pri kotvách, studenú vodu aj straty sa naučí rovnako.
 * @param {{ bt: Array<[number, number]>, bdn: Array<{ d: string, wh: number }>, objemL: number, hranica: number | null, tz: string, now: number }} v
 * @returns {{ s: StavM2, dni: DenM2[] }}
 */
export function zaciatokM2(v) {
    const body = v.bt
        .filter((b) => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]))
        .map(([m, t]) => /** @type {[number, number]} */ ([m * MIN, t / 10]))
        .sort((a, b) => a[0] - b[0]);
    if (!body.length) return { s: stavZaciatok(v.now), dni: [] };
    const hreje = body.map(([, t], i) => i > 0 && t - body[i - 1][1] >= 0.3 && body[i][0] - body[i - 1][0] <= 10 * MIN);
    /** @type {Map<string, number>} */ const krokov = new Map();
    body.forEach(([at], i) => {
        if (hreje[i]) krokov.set(localDateKey(new Date(at), v.tz), (krokov.get(localDateKey(new Date(at), v.tz)) ?? 0) + 1);
    });
    const whDna = new Map(v.bdn.map((x) => [x.d, x.wh]));
    let s = stavZaciatok(body[0][0]);
    /** @type {DenM2[]} */ let dni = [];
    let e = 0;
    body.forEach(([at, t], i) => {
        const d = localDateKey(new Date(at), v.tz);
        const wh = hreje[i] ? (whDna.get(d) ?? 0) / (krokov.get(d) ?? 1) : 0;
        e += wh;
        // Koniec ohrevu (aspoň dva úseky rastu - jeden môže byť šum čidla) nad BOJLER.vodaMinC: termostat vypol (krokM2 to
        // spozná z príkonu pri zapnutom relé).
        const koniec = !hreje[i] && i > 1 && hreje[i - 1] && hreje[i - 2] && t >= BOJLER.vodaMinC;
        const w = hreje[i] ? (wh * HOD) / Math.max(MIN, at - body[i - 1][0]) : 0;
        if (koniec) s = { ...s, w: Math.max(s.w, BOJLER.hotovoW) };
        ({ s, dni } = krokM2(s, dni, { at, eWh: e, w, rele: hreje[i] || koniec, t }, { objemL: v.objemL, hranica: v.hranica, tz: v.tz }));
    });
    return { s: { ...s, e: null, w: 0, at: v.now }, dni };
}

/** „Pri slnku najviac“ (°C) z Nastavenia: po BOJLER_M2.slnkoKrokC v rozsahu, inak null. @param {unknown} c @returns {number | null} */
export const slnkoZ = (c) =>
    typeof c === 'number' && Number.isInteger(c) && c >= M.slnkoMinC && c <= M.slnkoMaxC && c % M.slnkoKrokC === 0 ? c : null;

/** „Pri slnku najviac“ o krok vyššie či nižšie, v rozsahu. @param {number} c @param {1 | -1} smer */
export const posunSlnko = (c, smer) => Math.min(M.slnkoMaxC, Math.max(M.slnkoMinC, c + smer * M.slnkoKrokC));

/** Najnižšia teplota (°C) z Nastavenia: po BOJLER_M2.najnizsiaKrokC v rozsahu, inak null. @param {unknown} c @returns {number | null} */
export const najnizsiaZ = (c) =>
    typeof c === 'number' && Number.isInteger(c) && c >= M.najnizsiaMinC && c <= M.najnizsiaMaxC && c % M.najnizsiaKrokC === 0 ? c : null;

/** Najnižšia teplota o krok vyššie či nižšie, v rozsahu. @param {number} c @param {1 | -1} smer */
export const posunNajnizsiu = (c, smer) => Math.min(M.najnizsiaMaxC, Math.max(M.najnizsiaMinC, c + smer * M.najnizsiaKrokC));

/**
 * Nastavenie M2 z úložiska (nedôveryhodné): režim, „Pri slnku najviac“ a najnižšia teplota, inak predvolené (Istota,
 * BOJLER_M2.slnkoC, BOJLER_M2.najnizsiaC).
 * @param {unknown} raw @returns {{ rezim: import('./config.js').RezimM2, slnkoC: number, najnizsiaC: number }}
 */
export function nastavenieM2Z(raw) {
    const o = isObj(raw) ? /** @type {Record<string, unknown>} */ (raw) : {};
    return {
        rezim: o.rezim === 'ucenie' ? 'ucenie' : 'istota',
        slnkoC: slnkoZ(o.slnkoC) ?? M.slnkoC,
        najnizsiaC: najnizsiaZ(o.najnizsiaC) ?? M.najnizsiaC,
    };
}

/** Meno odberu podľa času, keď začína. @param {number} min */
export function menoOdberu(min) {
    if (min < 9 * 60) return 'ráno';
    if (min < 15 * 60) return 'na obed';
    if (min < 17 * 60) return 'poobede';
    if (min < 22 * 60) return 'večer';
    return 'v noci';
}

/** Pred ktorým odberom (menoOdberu): „pred večerom“. */
const PRED = /** @type {Record<string, string>} */ ({
    ráno: 'ránom',
    'na obed': 'obedom',
    poobede: 'poobedím',
    večer: 'večerom',
    'v noci': 'nocou',
});
/** Do ktorého odberu: „do večera“. */
const DO = /** @type {Record<string, string>} */ ({
    ráno: 'rána',
    'na obed': 'obeda',
    poobede: 'poobedia',
    večer: 'večera',
    'v noci': 'noci',
});

/** Odber v minúte dňa slovom za „pred“: „večerom“. @param {number} min */
export const predOdberom = (min) => PRED[menoOdberu(min)];
/** Odber v minúte dňa slovom za „do“: „večera“. @param {number} min */
export const doOdberu = (min) => DO[menoOdberu(min)];

/**
 * Odhad percent plného bojlera v štvrťhodine odberu `qOdber`, keď plán ohreje svoje štvrťhodiny od teraz (`q0`) do nej - každá
 * o `krokWh` (docs/navrhy/bojler-hlasky.html, O1). Straty a drobné odbery nezráta, najviac 100 %.
 * @param {{ E: number, plny: number, stvrte: number[], q0: number, qOdber: number, krokWh: number }} o
 */
export function odhadPct({ E, plny, stvrte, q0, qOdber, krokWh }) {
    if (plny <= 0) return 0;
    const n = stvrte.filter((q) => q >= q0 && q < qOdber).length;
    return Math.round((100 * Math.min(plny, E + n * krokWh)) / plny);
}

/**
 * Najbližší súvislý úsek plánu, ktorý ešte neskončil: [od, do] v minútach dňa, alebo null.
 * @param {number[]} stvrte štvrťhodiny dňa @param {number} teraz minúta dňa
 * @returns {[number, number] | null}
 */
export function blokPlanu(stvrte, teraz) {
    const q = [...stvrte].sort((a, b) => a - b).filter((x) => (x + 1) * STVRT > teraz);
    if (!q.length) return null;
    let k = 0;
    while (k + 1 < q.length && q[k + 1] === q[k] + 1) k++;
    return [q[0] * STVRT, (q[k] + 1) * STVRT];
}

/**
 * Plán a požiadavky ako text do logu Workera (na vyšetrenie): úseky ohrevu „06:00-07:30“ (zajtra s „+1 “) a požiadavky
 * „17:30 odber 7,2/8,1 kWh“ (minie sa / musí byť v bojleri).
 * @param {number[]} stvrte štvrťhodiny od polnoci dňa plánu @param {Poziadavka[]} poziadavky @param {number} q0 štvrťhodina teraz
 */
export function planDoLogu(stvrte, poziadavky, q0) {
    const cas = (/** @type {number} */ q) => `${q >= STVRTI ? '+1 ' : ''}${minutesToTimeStr(((q % STVRTI) * STVRT) % MINUTES_PER_DAY)}`;
    const kwh = (/** @type {number} */ wh) => (Math.round(wh / 100) / 10).toFixed(1);
    /** @type {string[]} */ const useky = [];
    const q = stvrte.filter((x) => x >= q0).sort((a, b) => a - b);
    for (let i = 0; i < q.length; i++) {
        let j = i;
        while (j + 1 < q.length && q[j + 1] === q[j] + 1) j++;
        useky.push(`${cas(q[i])}-${cas(q[j] + 1).replace('+1 ', '')}`);
        i = j;
    }
    return { useky, poziadavky: poziadavky.filter((r) => r.q > q0).map((r) => `${cas(r.q)} ${r.druh} ${kwh(r.minie)}/${kwh(r.wh)} kWh`) };
}
