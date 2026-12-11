// Vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html, Kolo 3 a 4, 11. 12. 2026): zásuvky Shelly s menom od človeka
// (kávovar, Xbox v detskej, chladnička…), ktoré appka len sleduje - nič im neradí ani neplánuje. Odkryjú časť spotreby
// domu: appka sa učí, kedy a koľko berú, aby lepšie odhadla voľné slnko pre Plán dňa a bojler. Práčka, sušička
// a umývačka na zásuvke sú iná vec (shared/zasuvka.js). Čisté funkcie - zoznam a stavy drží Durable Object účtu
// (worker/src/ucet.js), čas a náhodu dostanú v parametroch.

import { PANEL_DNI, ZASUVKY } from './config.js';
import { localDateKey, localMinutes } from './solar.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;

/** Zásuvka v zozname: kľúč (Worker ho vymyslí), meno od človeka a kedy pribudla (ms). @typedef {{ k: string, n: string, od: number }} Zasuvka */
/** Deň zásuvky: energia po hodinách miestneho dňa (Wh) a z nej zo slnka (Wh). @typedef {{ d: string, h: number[], s: number[] }} DenZasuvky */
/**
 * Stav zásuvky: zariadenie Shelly, posledné hlásenie (čas, príkon W, počítadlo Wh), body príkonu dňa `bd` ([minúta, W])
 * a dni s energiou po hodinách.
 * @typedef {{ id: string, at: number, w: number, e: number, bd: string, b: Array<[number, number]>, dni: DenZasuvky[] }} StavZasuvky
 */
/**
 * Zmena zoznamu od appky: pridať (meno), premenovať (kľúč, meno), odstrániť (kľúč).
 * @typedef {{ a: 'pridaj', n: string } | { a: 'premenuj', k: string, n: string } | { a: 'zmaz', k: string }} Akcia
 */
/**
 * Zásuvka pre appku: zo zoznamu, posledné hlásenie (`at` null, kým sa neozvala), body dňa, dnešné hodiny a dni
 * (spolu Wh a zo slnka Wh, najviac PANEL_DNI, bez dneška).
 * @typedef {Zasuvka & { at: number | null, w: number, body: Array<[number, number]>, dnes: { h: number[], s: number[] } | null,
 *   dni: Array<{ d: string, wh: number, s: number }> }} ZasuvkaInfo
 */

/** Kľúč zásuvky: 8 malých písmen a číslic. */
const KLUC = /^[a-z0-9]{8}$/;

/** Je to kľúč zásuvky? @param {unknown} v @returns {v is string} */
export const klucZasuvky = (v) => typeof v === 'string' && KLUC.test(v);

/**
 * Meno od človeka: bez riadiacich znakov a oddeľovačov riadkov (meno ide do komentára skriptu - nový riadok by z neho
 * vyskočil), medzery zlúčené, 1 až ZASUVKY.menoMax znakov; inak null.
 * @param {unknown} raw @returns {string | null}
 */
export function menoZasuvky(raw) {
    if (typeof raw !== 'string') return null;
    const n = raw
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return n && [...n].length <= ZASUVKY.menoMax ? n : null;
}

/**
 * Zmena zoznamu z dopytu appky (nedôveryhodného); zlá null.
 * @param {unknown} raw @returns {Akcia | null}
 */
export function akciaZ(raw) {
    if (!isObj(raw)) return null;
    const n = menoZasuvky(raw.n);
    if (raw.a === 'pridaj') return n ? { a: 'pridaj', n } : null;
    if (!klucZasuvky(raw.k)) return null;
    if (raw.a === 'premenuj') return n ? { a: 'premenuj', k: raw.k, n } : null;
    return raw.a === 'zmaz' ? { a: 'zmaz', k: raw.k } : null;
}

/** Je meno už v zozname (bez ohľadu na veľké písmená), okrem zásuvky `k`? @param {Zasuvka[]} z @param {string} n @param {string} [k] */
const menoJe = (z, n, k) => z.some((x) => x.k !== k && x.n.toLocaleLowerCase('sk') === n.toLocaleLowerCase('sk'));

/**
 * Zmení zoznam. Nový kľúč dá `kluc` (Worker ho vymyslí náhodne). Chyba: plný zoznam (ZASUVKY.max), meno, ktoré už
 * v zozname je, či zásuvka, ktorá v ňom nie je.
 * @param {Zasuvka[]} zoznam @param {Akcia} akcia @param {{ kluc: string, now: number }} p
 * @returns {{ zoznam: Zasuvka[], chyba: null } | { zoznam: Zasuvka[], chyba: 'plny' | 'meno' | 'nie' }}
 */
export function zmenZoznam(zoznam, akcia, { kluc, now }) {
    if (akcia.a === 'pridaj') {
        if (zoznam.length >= ZASUVKY.max) return { zoznam, chyba: 'plny' };
        if (menoJe(zoznam, akcia.n)) return { zoznam, chyba: 'meno' };
        return { zoznam: [...zoznam, { k: kluc, n: akcia.n, od: now }], chyba: null };
    }
    if (!zoznam.some((z) => z.k === akcia.k)) return { zoznam, chyba: 'nie' };
    if (akcia.a === 'zmaz') return { zoznam: zoznam.filter((z) => z.k !== akcia.k), chyba: null };
    if (menoJe(zoznam, akcia.n, akcia.k)) return { zoznam, chyba: 'meno' };
    const n = akcia.n;
    return { zoznam: zoznam.map((z) => (z.k === akcia.k ? { ...z, n } : z)), chyba: null };
}

/**
 * Smie zásuvka `h.id` hlásiť? Prvá, tá istá, alebo iná, keď prvá mlčí dlhšie ako ZASUVKY.ozyvaMin - jedno meno meria
 * jedna zásuvka (iná dostane 409).
 * @param {StavZasuvky | null | undefined} stav @param {{ id: string, at: number }} h
 */
export const prijmiZasuvku = (stav, h) => !stav || stav.id === h.id || h.at - stav.at > ZASUVKY.ozyvaMin * MIN;

const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10;
const nuly = () => Array.from({ length: 24 }, () => 0);

/**
 * Pripočíta energiu `wh` (Wh, z toho `podiel` zo slnka) úseku [od, po) do dní po hodinách miestneho času - úsek cez
 * celú hodinu sa rozdelí podľa času.
 * @param {DenZasuvky[]} dni @param {{ od: number, po: number, wh: number, podiel: number }} u @param {string} tz
 */
function rozpocitaj(dni, { od, po, wh, podiel }, tz) {
    const out = dni.map((d) => ({ ...d, h: [...d.h], s: [...d.s] }));
    for (let t = od; t < po;) {
        const m = localMinutes(new Date(t), tz);
        const hranica = Math.min(po, t - (t % MIN) + (60 - (m % 60)) * MIN);
        const kus = (wh * (hranica - t)) / (po - od);
        const d = localDateKey(new Date(t), tz);
        let den = out.find((x) => x.d === d);
        if (!den) {
            den = { d, h: nuly(), s: nuly() };
            out.push(den);
        }
        const hod = Math.floor(m / 60);
        den.h[hod] = r1(den.h[hod] + kus);
        den.s[hod] = r1(den.s[hod] + kus * podiel);
        t = hranica;
    }
    return out.sort((a, b) => a.d.localeCompare(b.d)).slice(-ZASUVKY.dni);
}

/**
 * Jedno hlásenie zásuvky (príkon `w` W, počítadlo `e` Wh): energia od predošlého hlásenia tej istej zásuvky ide do hodín,
 * zo slnka podiel `podiel` (podielDomu; bez neho nič). Medzera dlhšia než ZASUVKY.medzeraMin, iné zariadenie či
 * počítadlo, ktoré kleslo (reštart zásuvky), sa nerozpočíta. Bod príkonu najviac každých ZASUVKY.bodMin minút, len dnes.
 * Deň hlásenia je v dňoch aj bez energie (TV celý deň vypnutý) - učenie z neho vie, že sa v ten deň merala.
 * @param {StavZasuvky | null | undefined} stary @param {{ id: string, at: number, w: number, e: number }} h
 * @param {number | null} podiel @param {string} tz @returns {StavZasuvky}
 */
export function zapisHlasenie(stary, h, podiel, tz) {
    const dni0 = stary?.dni ?? [];
    const wh = stary && pokracuje(stary, h) ? h.e - stary.e : 0;
    const bd = localDateKey(new Date(h.at), tz);
    const s0 = dni0.some((d) => d.d === bd) ? dni0 : [...dni0, { d: bd, h: nuly(), s: nuly() }].slice(-ZASUVKY.dni);
    const dni = stary && wh > 0 ? rozpocitaj(s0, { od: stary.at, po: h.at, wh, podiel: podiel ?? 0 }, tz) : s0;
    const b = pridajBod(stary?.bd === bd ? stary.b : [], localMinutes(new Date(h.at), tz), Math.round(h.w));
    return { id: h.id, at: h.at, w: Math.round(h.w), e: h.e, bd, b, dni };
}

/**
 * Nadväzuje hlásenie na predošlé tej istej zásuvky: to isté zariadenie, neskôr, medzera najviac ZASUVKY.medzeraMin
 * a počítadlo nekleslo. @param {StavZasuvky} s @param {{ id: string, at: number, e: number }} h
 */
const pokracuje = (s, h) => s.id === h.id && h.at > s.at && h.at - s.at <= ZASUVKY.medzeraMin * MIN && h.e >= s.e;

/**
 * Bod príkonu dňa, najviac každých ZASUVKY.bodMin minút. @param {Array<[number, number]>} b @param {number} m @param {number} w
 * @returns {Array<[number, number]>}
 */
function pridajBod(b, m, w) {
    const posledny = b.at(-1);
    return posledny && m - posledny[0] < ZASUVKY.bodMin ? b : [...b, [m, w]];
}

/** Ozýva sa zásuvka? @param {StavZasuvky | null | undefined} s @param {number} now */
const ozyva = (s, now) => !!s && now - s.at <= ZASUVKY.ozyvaMin * MIN;

/**
 * Príkon vlastných zásuviek, ktoré sa ozývajú (kW) - do spotreby domu na učenie nepatrí, učí sa zvlášť.
 * @param {Array<StavZasuvky | null | undefined>} stavy @param {number} now
 */
export const prikonVlastnychKw = (stavy, now) => stavy.reduce((sum, s) => sum + (s && ozyva(s, now) ? s.w / 1000 : 0), 0);

const sucet = (/** @type {number[]} */ a) => r1(a.reduce((x, y) => x + y, 0));

/**
 * Zásuvky pre appku: zoznam s posledným hlásením, dnešnými bodmi a hodinami a s PANEL_DNI dňami pred dneškom.
 * @param {Zasuvka[]} zoznam @param {Record<string, StavZasuvky | null | undefined>} stavy @param {number} now @param {string} tz
 * @returns {ZasuvkaInfo[]}
 */
export function infoZasuviek(zoznam, stavy, now, tz) {
    const dnes = localDateKey(new Date(now), tz);
    return zoznam.map((z) => {
        const s = stavy[z.k];
        const den = s?.dni.find((d) => d.d === dnes);
        return {
            ...z,
            at: s ? s.at : null,
            w: s && ozyva(s, now) ? s.w : 0,
            body: s?.bd === dnes ? s.b : [],
            dnes: den ? { h: den.h, s: den.s } : null,
            dni: (s?.dni ?? [])
                .filter((d) => d.d < dnes)
                .slice(-PANEL_DNI)
                .map((d) => ({ d: d.d, wh: sucet(d.h), s: sucet(d.s) })),
        };
    });
}

/** Konečné číslo. @param {unknown} v @returns {v is number} */
const cislo = (v) => typeof v === 'number' && Number.isFinite(v);
/** 24 čísel. @param {unknown} v @returns {v is number[]} */
const hodiny = (v) => Array.isArray(v) && v.length === 24 && v.every(cislo);

/**
 * Jedna zásuvka z odpovede Workera (nedôveryhodnej), inak null. @param {unknown} z @returns {ZasuvkaInfo | null}
 */
function vlastnaZ(z) {
    if (!isObj(z) || !klucZasuvky(z.k) || !cislo(z.od) || (z.at !== null && !cislo(z.at)) || !cislo(z.w)) return null;
    const n = menoZasuvky(z.n);
    if (!n) return null;
    const dnes = isObj(z.dnes) && hodiny(z.dnes.h) && hodiny(z.dnes.s) ? { h: z.dnes.h, s: z.dnes.s } : null;
    return { k: z.k, n, od: z.od, at: z.at, w: z.w, body: bodyZ(z.body), dnes, dni: dniZ(z.dni) };
}

/** Body príkonu dňa z odpovede, zlé vypadnú. @param {unknown} raw @returns {Array<[number, number]>} */
const bodyZ = (raw) =>
    (Array.isArray(raw) ? raw : [])
        .filter((b) => Array.isArray(b) && b.length === 2 && cislo(b[0]) && cislo(b[1]))
        .map((b) => [b[0], b[1]]);

/** Dni z odpovede, zlé vypadnú. @param {unknown} raw @returns {ZasuvkaInfo['dni']} */
const dniZ = (raw) =>
    (Array.isArray(raw) ? raw : [])
        .filter((d) => isObj(d) && typeof d.d === 'string' && cislo(d.wh) && cislo(d.s))
        .map((d) => ({ d: String(d.d), wh: Number(d.wh), s: Number(d.s) }));

/**
 * Vlastné zásuvky z odpovede Workera `/zasuvky` (nedôveryhodnej): zlé položky vypadnú, najviac ZASUVKY.max; nie pole null.
 * @param {unknown} raw @returns {ZasuvkaInfo[] | null}
 */
export function vlastneZ(raw) {
    if (!Array.isArray(raw)) return null;
    return raw
        .map(vlastnaZ)
        .filter((z) => z !== null)
        .slice(0, ZASUVKY.max);
}
