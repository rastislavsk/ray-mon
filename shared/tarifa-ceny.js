import { PRIPOMIENKA_CIEN, TARIFA_ZLOZKY } from './config.js';

export const prazdneZlozky = () => ({ dist: null, popDod: null, popDist: null, prebytok: 'nic', vykup: null, odber: null, dodavka: null });

const r4 = (x) => Math.round(x * 10000) / 10000;

export function poZlozkach(t) {
    return !!t.zlozky && t.bands.every((b) => typeof b.komodita === 'number' && Number.isFinite(b.komodita));
}

export const odberRoka = (z) => (z.odber && z.odber > 0 ? z.odber : TARIFA_ZLOZKY.odberKwh);

export const poplatkyNaKwh = (z) => ((z.popDod ?? 0) + (z.popDist ?? 0)) / odberRoka(z);

export function sCenami(t) {
    if (!poZlozkach(t)) return t;
    const z = t.zlozky;
    const navyse = (z.dist ?? 0) + poplatkyNaKwh(z);
    return { ...t, bands: t.bands.map((b) => ({ ...b, price: r4( (b.komodita) + navyse) })) };
}

export const ODBER_FAKTURA = 'faktura';

export const dniMedzi = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export function sOdberom(t, rok, sposob, dnes) {
    const z = t.zlozky ?? prazdneZlozky();
    const odber = Math.round(rok.odberKwh);
    const dodavka = rok.dodavkaKwh === null ? null : Math.round(rok.dodavkaKwh);
    return sCenami({ ...t, zlozky: { ...z, odber, dodavka, odberZ: sposob, odberD: dnes } });
}

export function odberSaZmenil(t, novy) {
    const a = t.zlozky;
    const b =  (novy.zlozky);
    return !a || a.odber !== b.odber || a.dodavka !== b.dodavka || a.odberZ !== b.odberZ || a.odberD !== b.odberD;
}

export function odberZMerania(z, sposob, vieRok, dnes) {
    return (
        vieRok &&
        !!sposob &&
        z.odberZ === sposob &&
        z.odber !== null &&
        !!z.odberD &&
        dniMedzi(z.odberD, dnes) <= PRIPOMIENKA_CIEN.cerstveDni
    );
}

export function sOdberomFaktury(t, kluc, n) {
    const z = t.zlozky ?? prazdneZlozky();
    const hodnota = Number.isNaN(n) ? null : Math.round(n);
    return sCenami({ ...t, zlozky: { ...z, [kluc]: hodnota, odberZ: ODBER_FAKTURA } });
}

export function cenyRiadenia(t) {
    if (!poZlozkach(t)) return { slnko: 0, siet: Object.fromEntries(t.bands.map((b) => [b.id, b.price])) };
    const z = t.zlozky;
    const dist = z.dist ?? 0;
    const komodita = t.bands.map((b) =>  (b.komodita));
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

export function odberZaRok({ tento, minuly }, uplynulo) {
    if (!tento || tento.odber === null) return null;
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
