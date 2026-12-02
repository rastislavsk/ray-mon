// Tarifa po zložkách (docs/navrhy/bojler-m2.html, C2): elektrina od dodávateľa po pásmach, distribúcia za kWh,
// ročné poplatky a čo človek dostane za prebytok do siete. Z nich appka dopočíta celkovú cenu kWh, ktorú berie
// Štatistika a všetko, čo stojí na cene pásma (`price`), a ceny pre riadenie ohrevu - bez paušálov, ktoré sa
// pri ohreve nemenia. Staršia tarifa má len celkovú cenu: tá platí ďalej, zložky chýbajú. Čisté funkcie.

import { TARIFA_ZLOZKY } from './config.js';

/** @typedef {import('./config.js').Tariff} Tariff */
/** @typedef {import('./config.js').Band} Band */
/** @typedef {import('./config.js').Zlozky} Zlozky */

/** Zložky, kým človek nič nezadal. @returns {Zlozky} */
export const prazdneZlozky = () => ({ dist: null, popDod: null, popDist: null, prebytok: 'nic', vykup: null, odber: null, dodavka: null });

/** @param {number} x */
const r4 = (x) => Math.round(x * 10000) / 10000;

/** Má tarifa zložky a pri každom pásme elektrinu od dodávateľa? @param {Tariff} t @returns {t is Tariff & { zlozky: Zlozky }} */
export function poZlozkach(t) {
    return !!t.zlozky && t.bands.every((b) => typeof b.komodita === 'number' && Number.isFinite(b.komodita));
}

/** kWh zo siete za rok, na ktoré sa rozpočítajú poplatky: z merania, inak odhad. @param {Zlozky} z */
export const odberRoka = (z) => (z.odber && z.odber > 0 ? z.odber : TARIFA_ZLOZKY.odberKwh);

/** Ročné poplatky na kWh odberu zo siete. @param {Zlozky} z */
export const poplatkyNaKwh = (z) => ((z.popDod ?? 0) + (z.popDist ?? 0)) / odberRoka(z);

/**
 * Tarifa s celkovou cenou pásiem dopočítanou zo zložiek: elektrina + distribúcia + ročné poplatky na kWh odberu.
 * Tarifa bez zložiek (alebo s neúplnými) ostáva, ako je - celková cena je tá, ktorú človek zadal.
 * @param {Tariff} t @returns {Tariff}
 */
export function sCenami(t) {
    if (!poZlozkach(t)) return t;
    const z = t.zlozky;
    const navyse = (z.dist ?? 0) + poplatkyNaKwh(z);
    return { ...t, bands: t.bands.map((b) => ({ ...b, price: r4(/** @type {number} */ (b.komodita) + navyse) })) };
}

/**
 * Tarifa s odberom a dodávkou za posledný rok z merania (kWh). Zložky dostane aj tarifa, ktorá ich ešte nemá -
 * aby človek pri ich zadaní hneď videl celkovú cenu podľa skutočného odberu. Celková cena sa prepočíta.
 * @param {Tariff} t @param {{ odberKwh: number, dodavkaKwh: number | null }} rok @returns {Tariff}
 */
export function sOdberom(t, rok) {
    const z = t.zlozky ?? prazdneZlozky();
    return sCenami({
        ...t,
        zlozky: { ...z, odber: Math.round(rok.odberKwh), dodavka: rok.dodavkaKwh === null ? null : Math.round(rok.dodavkaKwh) },
    });
}

/**
 * Ceny pre riadenie spotreby (docs/navrhy/bojler-m2.html, časť 1) v mene tarify za kWh: `siet` po pásmach je elektrina
 * a distribúcia bez ročných poplatkov, `slnko` to, o čo človek príde, keď kWh prebytku spotrebuje doma namiesto
 * poslania do siete. Virtuálna batéria odpočíta pripísanú kWh napoly z každého pásma (Greenlogy, odpočet 50:50
 * NT/VT) - kým za rok odoberie viac, než dodá, je kWh prebytku cenou priemeru elektriny pásiem. Keď za rok dodá
 * viac (batéria sa nikdy neminie), elektrinu zo siete kryje batéria: sieť stojí len distribúciu a prebytok nič.
 * Výkup je jeho cena, „nič“ nula. Tarifa bez zložiek: sieť je celková cena pásma (aj s poplatkami), slnko nič.
 * Bez ceny pásma null.
 * @param {Tariff} t @returns {{ slnko: number, siet: Record<string, number | null> }}
 */
export function cenyRiadenia(t) {
    if (!poZlozkach(t)) return { slnko: 0, siet: Object.fromEntries(t.bands.map((b) => [b.id, b.price])) };
    const z = t.zlozky;
    const dist = z.dist ?? 0;
    const komodita = t.bands.map((b) => /** @type {number} */ (b.komodita));
    const vbPrebytok = z.prebytok === 'vb' && z.odber !== null && z.dodavka !== null && z.dodavka >= z.odber;
    const siet = Object.fromEntries(t.bands.map((b, i) => [b.id, r4(vbPrebytok ? dist : komodita[i] + dist)]));
    const slnko =
        z.prebytok === 'vb'
            ? vbPrebytok
                ? 0
                : komodita.reduce((a, x) => a + x, 0) / komodita.length
            : z.prebytok === 'vykup'
              ? (z.vykup ?? 0)
              : 0;
    return { slnko: r4(slnko), siet };
}

/**
 * Odber a dodávka za posledných 12 mesiacov z ročných súčtov elektrárne (Huawei getKpiStationYear: `buyPower`,
 * `ongrid_power` za každý rok od postavenia): tento rok + zvyšok minulého podľa uplynutej časti roka. Bez minulého
 * roka sa tento rok natiahne na celý, keď je za ním aspoň mesiac. Inak null.
 * @param {{ tento: { odber: number | null, dodavka: number | null } | null, minuly: { odber: number | null, dodavka: number | null } | null }} roky
 * @param {number} uplynulo uplynutá časť tohto roka (0 – 1)
 * @returns {{ odberKwh: number, dodavkaKwh: number | null } | null}
 */
export function odberZaRok({ tento, minuly }, uplynulo) {
    if (!tento || tento.odber === null) return null;
    /** @param {number | null} a @param {number | null | undefined} b */
    const spolu = (a, b) => {
        if (a === null) return null;
        if (b !== null && b !== undefined) return a + b * (1 - uplynulo);
        return uplynulo >= 1 / 12 ? a / uplynulo : null;
    };
    const odberKwh = spolu(tento.odber, minuly?.odber);
    if (odberKwh === null) return null;
    return {
        odberKwh: Math.round(odberKwh),
        dodavkaKwh: ((x) => (x === null ? null : Math.round(x)))(spolu(tento.dodavka, minuly?.dodavka)),
    };
}
