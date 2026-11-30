// Bojler nahriaty do času (docs/navrhy/bojler-termin.html, L3 + D2, R1 + R2, N2, P1): bojler hreje čo najlacnejšie, ale
// najneskôr v termíne z Nastavenia musí byť voda nahriata. Rozhoduje Worker pri každom hlásení zásuvky. Telefón mu posiela
// vstupy dňa po štvrťhodinách - čakaný prebytok bez bojlera a cenu siete (vstupTerminu v shared/plan-dna.js) - a Worker z nich
// vyberie najlacnejšie štvrťhodiny (L3). Keď vstupy nie sú alebo nestačia, zapne najneskôr vtedy, keď by ešte stihol (L1).
// Čisté funkcie - čas, teplota aj vstupy prichádzajú ako parametre.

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

/** Medián neprázdneho poľa. @param {number[]} a */
function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/**
 * Rýchlosť ohrevu v °C za hodinu a odkiaľ je: naučená z úsekov (R1, od `minBehov`), inak z objemu bojlera a príkonu (R2),
 * inak opatrný odhad `rychlostC`.
 * @param {Rychlosti | null | undefined} s @param {number | null} objemL
 * @returns {{ cZaH: number, zdroj: 'naucena' | 'objem' | 'odhad' }}
 */
export function rychlostOhrevu(s, objemL) {
    if (s && s.r.length >= T.minBehov) return { cZaH: Math.round(median(s.r) * 10) / 10, zdroj: 'naucena' };
    if (objemL === null) return { cZaH: T.rychlostC, zdroj: 'odhad' };
    const prikon = s?.p ?? PRIKON_W;
    return { cZaH: Math.round((prikon / (T.whNaLiterC * objemL)) * 10) / 10, zdroj: 'objem' };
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
 * Vstupy dňa od telefónu (D2): dátum, čakaný prebytok bez bojlera (kW) a cena siete po štvrťhodinách celého dňa.
 * @typedef {{ d: string, free: number[], cena: number[] }} Vstupy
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
    return free && cena ? { d: raw.d, free, cena } : null;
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
 * Pomer skutočného prebytku bez bojlera k čakanému v tejto štvrťhodine - o koľko sa deň mýli oproti tomu, čo telefón čakal.
 * Pri čakanom prebytku pod `korekciaOdKw` či bez merania 1.
 * @param {number | null} skutocnyKw @param {number | undefined} cakanyKw
 */
export function korekciaPrebytku(skutocnyKw, cakanyKw) {
    if (skutocnyKw === null || cakanyKw === undefined || cakanyKw < T.korekciaOdKw) return 1;
    return Math.min(T.korekciaMax, Math.max(0, skutocnyKw / cakanyKw));
}

/**
 * Koľko minút ešte bojler potrebuje hriať (bez rezervy). S teplotou (R1, R2): rozdiel k cieľu / rýchlosť - do termínu má byť
 * voda na cieli, pásmo BOJLER.vodaHystC pod ním nestačí (30. 11. 2026). Bez teploty (R3): čo dnes ešte chýba z naučenej
 * potreby / príkon. Nahriata voda (termostat vypol či hranica, ktorú voda dosiahla a z jej pásma ešte nevychladla) nepotrebuje nič.
 * @param {{ t: number | null, ciel: number, rychlost: number, nahriata: boolean, zostavaWh: number, prikonW: number }} v
 */
export function potrebaMin(v) {
    if (v.nahriata) return 0;
    if (v.t === null) return Math.max(0, Math.round((v.zostavaWh / v.prikonW) * 60));
    const chyba = v.ciel - v.t;
    return chyba <= 0 ? 0 : Math.round((chyba / v.rychlost) * 60);
}

/**
 * Je voda pre termín nahriata? Voda na hranici teploty, termostat vypol (relé zapnuté, bojler nehreje), alebo bez teplomera
 * termostat dnes už vypol a odvtedy bojler nehreje.
 * @param {{ naHranici: boolean, rele: boolean, hreje: boolean, t: number | null, hotovoDnes: boolean }} v
 */
export const vodaNahriata = (v) => v.naHranici || (v.rele && !v.hreje) || (v.t === null && !v.hreje && v.hotovoDnes);

/** Potrebný čas s rezervou: × `rezerva` + `rezervaMin`, nula ostáva nulou. @param {number} min */
export const sRezervou = (min) => (min > 0 ? Math.round(min * T.rezerva + T.rezervaMin) : 0);

/**
 * L3: najlacnejšie štvrťhodiny od teraz do termínu, ktoré spolu dajú `potrebaMin` minút ohrevu. Cena štvrťhodiny = čo pôjde
 * zo siete (príkon mínus čakané slnko krát `neistota`, prebytok opravený `korekcia`, ktorá sa vytratí za `korekciaMin`) × cena
 * siete, k tomu chladnutie vody do termínu (`strataC`) za najnižšiu cenu. Pri rovnakej cene neskoršia - dovtedy sa ukáže, aké
 * slnko naozaj bude. Prvá štvrťhodina sa ráta len zvyškom. Vráti indexy štvrťhodín vzostupne; keď je potreba väčšia než čas
 * do termínu, všetky.
 * @param {{ nowMin: number, terminMin: number, potrebaMin: number, vstupy: Vstupy, korekcia: number, prikonKw: number,
 *   rychlost: number }} o
 * @returns {number[]}
 */
export function vyberStvrte(o) {
    if (o.potrebaMin <= 0) return [];
    const k = T.stvrtMin;
    const q0 = Math.floor(o.nowMin / k);
    const qN = Math.floor(o.terminMin / k);
    const rozsah = Array.from({ length: Math.max(0, qN - q0) }, (_, i) => q0 + i);
    const minCena = Math.min(...rozsah.map((q) => o.vstupy.cena[q]));
    const kandidati = rozsah.map((q) => {
        const za = Math.max(0, q * k - o.nowMin);
        const kor = 1 + (o.korekcia - 1) * Math.max(0, 1 - za / T.korekciaMin);
        const slnko = Math.min(o.prikonKw, Math.max(0, o.vstupy.free[q] * kor * T.neistota));
        const doTerminu = (o.terminMin - (q + 1) * k) / 60;
        const chlad = T.strataC * doTerminu * (o.prikonKw / o.rychlost) * minCena;
        return { q, min: Math.min(k, (q + 1) * k - o.nowMin), cena: (o.prikonKw - slnko) * o.vstupy.cena[q] + chlad };
    });
    kandidati.sort((a, b) => a.cena - b.cena || b.q - a.q);
    /** @type {number[]} */ const vybrate = [];
    let spolu = 0;
    for (const c of kandidati) {
        if (spolu >= o.potrebaMin) break;
        vybrate.push(c.q);
        spolu += c.min;
    }
    return vybrate.sort((a, b) => a - b);
}

/**
 * Termín dňa vo Workeri: dátum, či bojler hreje nasilu, kým nebude nahriata (`nasilu` - od najneskoršej chvíle či po
 * nestihnutom termíne), či sa termín už vyhodnotil (`hotovo`), či už odišlo oznámenie (`oznam`, najviac jedno za deň) a či
 * bojler vodu dnes už nahrial (`nahriata`, 30. 11. 2026) - potom je termín do polnoci splnený, nech voda vychladne akokoľvek.
 * @typedef {{ d: string, nasilu: boolean, hotovo: boolean, oznam: boolean, nahriata?: boolean }} DenTerminu
 */

/**
 * Čo termín znamená pre bojler teraz a čo appke ukázať. `nasilu`: zapnúť bez ohľadu na prebytok. `najneskor` (minúta dňa,
 * L1) a `stvrte` (L3) je plán, `od` prvá minúta, od ktorej by hrial aj zo siete, `dohreje` odhad nahriatia (bez rezervy;
 * null, keď nie je čo hriať). `oznam`: oznámenie, ktoré poslať teraz - `nestihne` (hreje kvôli termínu, ale podľa odhadu
 * dohreje viac než `nestihneMin` po ňom, N2) či `nestihla` (v termíne nahriata nie je). Po termíne už nič nové nezapne, len
 * dobehne ohrev, ktorý nestihol. Keď voda dnes po ohreve (`hrialDnes`) bola nahriata, termín je splnený do polnoci a zo siete
 * už nič nehreje, ani keď vychladne (možnosť 1, 30. 11. 2026) - inak by termostat, ktorý vypne pod hranicou, zapínal a vypínal
 * relé každú minútu. V ručnom režime nič.
 * @param {{ d: string, nowMin: number, terminMin: number, den: DenTerminu | null, rucne: boolean, voda: Parameters<typeof potrebaMin>[0],
 *   vstupy: Vstupy | null, prebytokKw: number | null, hreje: boolean, hrialDnes: boolean }} o
 * @returns {{ nasilu: boolean, najneskor: number | null, stvrte: number[], od: number | null, dohreje: number | null,
 *   nestihla: boolean, oznam: 'nestihne' | 'nestihla' | null, den: DenTerminu }}
 */
export function rozhodniTermin(o) {
    const dn = o.den && o.den.d === o.d ? o.den : { d: o.d, nasilu: false, hotovo: false, oznam: false };
    if (o.rucne) return { ...NIC, den: { ...dn, nasilu: false } };
    const potreba = potrebaMin(o.voda);
    const poTermine = o.nowMin >= o.terminMin;
    if (dn.nahriata || potreba <= 0) {
        const nahriata = dn.nahriata || o.hrialDnes ? { nahriata: true } : {};
        return { ...NIC, den: { ...dn, nasilu: false, hotovo: dn.hotovo || poTermine, ...nahriata } };
    }
    return poTermine ? vTermine(o, dn, potreba) : predTerminom(o, dn, potreba);
}

/** Výsledok, keď termín nič nežiada. */
const NIC = { nasilu: false, najneskor: null, stvrte: [], od: null, dohreje: null, nestihla: false, oznam: null };

/** Odhad nahriatia (minúta dňa, najviac koniec dňa). @param {{ nowMin: number }} o @param {number} potreba */
const dohrejeV = (o, potreba) => Math.min(MINUTES_PER_DAY, o.nowMin + potreba);

/**
 * Po termíne: pri prvom hlásení vyhodnotí, či voda nahriata nie je - vtedy oznámi a dohrieva nasilu. Potom len dobehne,
 * čo hreje nasilu.
 * @param {Parameters<typeof rozhodniTermin>[0]} o @param {DenTerminu} dn @param {number} potreba
 */
function vTermine(o, dn, potreba) {
    const nestihla = !dn.hotovo;
    const nasilu = dn.nasilu || nestihla;
    const oznam = nestihla && !dn.oznam ? 'nestihla' : null;
    const den = { ...dn, nasilu, hotovo: true, oznam: dn.oznam || !!oznam };
    return { ...NIC, nasilu, dohreje: dohrejeV(o, potreba), nestihla: nasilu, oznam: /** @type {'nestihla' | null} */ (oznam), den };
}

/**
 * Pred termínom: L3 (najlacnejšie štvrťhodiny zo vstupov) a L1 (najneskoršia chvíľa, potom nasilu až do nahriatia).
 * Keď hreje a podľa odhadu nestihne, oznámi to (N2).
 * @param {Parameters<typeof rozhodniTermin>[0]} o @param {DenTerminu} dn @param {number} potreba
 */
function predTerminom(o, dn, potreba) {
    const najneskor = o.terminMin - sRezervou(potreba);
    const stvrte = o.vstupy ? planL3(o, o.vstupy, potreba) : [];
    const lastny = dn.nasilu || o.nowMin >= najneskor;
    const nasilu = lastny || stvrte.includes(Math.floor(o.nowMin / T.stvrtMin));
    const od = Math.max(o.nowMin, Math.min(najneskor, stvrte.length ? stvrte[0] * T.stvrtMin : najneskor));
    const dohreje = dohrejeV(o, potreba);
    const hreje = nasilu || o.hreje;
    const oznam = hreje && dohreje > o.terminMin + T.nestihneMin && !dn.oznam ? 'nestihne' : null;
    const den = { ...dn, nasilu: lastny, oznam: dn.oznam || !!oznam };
    return {
        nasilu,
        najneskor,
        stvrte,
        od,
        dohreje: hreje ? dohreje : null,
        nestihla: false,
        oznam: /** @type {'nestihne' | null} */ (oznam),
        den,
    };
}

/** Štvrťhodiny L3 pre potrebu s rezervou. @param {Parameters<typeof rozhodniTermin>[0]} o @param {Vstupy} vstupy @param {number} potreba */
const planL3 = (o, vstupy, potreba) =>
    vyberStvrte({
        nowMin: o.nowMin,
        terminMin: o.terminMin,
        potrebaMin: sRezervou(potreba),
        vstupy,
        korekcia: korekciaPrebytku(o.prebytokKw, vstupy.free[Math.floor(o.nowMin / T.stvrtMin)]),
        prikonKw: o.voda.prikonW / 1000,
        rychlost: o.voda.rychlost,
    });
