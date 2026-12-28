import { DOMA_DEVICES } from './doma.js';
import { parseStoredSettings } from './settings.js';
import { ODBER_FAKTURA, poZlozkach } from './tarifa-ceny.js';
import { parseStoredTariff } from './tariff.js';
import { isObj } from './valid.js';

const CASTI =  (['elektraren', 'tarifa', 'doma']);

function elektrarenZ(raw) {
    const { site, strings, panelWp, acLimitKw } =  (isObj(raw) ? raw : {});
    const s = parseStoredSettings({ site, strings, panelWp, acLimitKw });
    return s && { site: s.site, strings: s.plant.strings, panelWp: s.plant.panelWp, acLimitKw: s.plant.acLimitKw };
}

const CAST_Z = {
    elektraren: elektrarenZ,
    tarifa: (raw) => parseStoredTariff(raw),
    doma: (raw) => (Array.isArray(raw) ? DOMA_DEVICES.filter((d) => raw.includes(d)) : null),
};

export function zmenaZ(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    const dane = CASTI.filter((c) => o[c] !== undefined);
    const von = Object.fromEntries(dane.map((c) => [c, CAST_Z[c](o[c])]));
    return dane.length && dane.every((c) => von[c] !== null) ?  (von) : null;
}

export function spolocneZ(raw) {
    const o = isObj(raw) ?  (raw) : {};
    const n = zmenaZ(o.n);
    return n && uplne(n) && typeof o.at === 'number' && o.at > 0 ? { at: o.at, n } : null;
}

const uplne = (n) => CASTI.every((c) => n[c] !== undefined);

export function poZmene(stare, zmena, now) {
    const n = { ...stare?.n, ...zmena };
    return uplne(n) ? { at: Math.max(now, (stare?.at ?? 0) + 1), n } : stare;
}

const kanon = (v) =>
    JSON.stringify(v, (_, x) =>
        isObj(x) && !Array.isArray(x)
            ? Object.fromEntries(
                  Object.entries(x)
                      .filter(([, y]) => y !== null && y !== undefined)
                      .sort(([a], [b]) => (a < b ? -1 : 1)),
              )
            : x,
    );

function bezOdberu(t) {
    const z = t.zlozky;
    if (!z || z.odberZ === ODBER_FAKTURA) return t;
    const zlozky = { ...z, odber: null, dodavka: null, odberZ: null, odberD: null };
    return { ...t, zlozky, bands: poZlozkach(t) ? t.bands.map((b) => ({ ...b, price: null })) : t.bands };
}

export function odtlacky(n) {
    const cista = ( c) => CAST_Z[c](n[c]) ?? n[c];
    const tarifa =  (cista('tarifa'));
    return { elektraren: kanon(cista('elektraren')), tarifa: kanon(bezOdberu(tarifa)), doma: kanon(cista('doma')) };
}

export const nastavenieTelefonu = ({ site, plant, tariff, doma }) => ({
    elektraren: { site, strings: plant.strings, panelWp: plant.panelWp, acLimitKw: plant.acLimitKw },
    tarifa: tariff,
    doma: [...doma],
});

export function zladeneZ(raw, z) {
    const o = isObj(raw) ?  (raw) : {};
    const ok = o.z === z && Number.isFinite(o.at) && isObj(o.k) && CASTI.every((c) => typeof o.k[c] === 'string');
    return ok ?  ({ z, at: o.at, k: o.k }) : null;
}

export function zladenie({ moje, spolocne, zladene, z, pozera, prve = false }) {
    const mam = odtlacky(moje);
    const stare = zladene ?? { z, at: 0, k: mam };
    const zmenene = pozera ? [] : CASTI.filter((c) => mam[c] !== stare.k[c]);
    if (!spolocne) return { posli: !pozera && (prve || zmenene.length) ? moje : null, prevezmi: null, zladene: stare };
    const posli = zmenene.length ?  (Object.fromEntries(zmenene.map((c) => [c, moje[c]]))) : null;
    if (spolocne.at === stare.at) return { posli, prevezmi: null, zladene: stare };
    const ich = odtlacky(spolocne.n);
    const nove = CASTI.filter((c) => !zmenene.includes(c));
    const ine = nove.filter((c) => ich[c] !== mam[c]);
    return {
        posli,
        prevezmi: ine.length ?  (Object.fromEntries(ine.map((c) => [c, spolocne.n[c]]))) : null,
        zladene: { z, at: spolocne.at, k: { ...stare.k, ...Object.fromEntries(nove.map((c) => [c, ich[c]])) } },
    };
}
