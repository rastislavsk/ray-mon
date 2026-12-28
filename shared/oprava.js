import { CURRENCIES, installedKw, PANELY_ODBORNE, SETTINGS_LIMITS, TARIFF, TARIFF_TEMPLATES, TYPICAL_PLANT } from './config.js';
import { polite } from './messages-zaklad.js';
import { parseStoredSettings, parseStoredSite, totalPanels } from './settings.js';
import { parseStoredTariff } from './tariff.js';
import { isObj } from './valid.js';
import { parseZdroj } from './zdroje.js';

const CASTI =  (['poloha', 'plochy', 'panel', 'menic', 'tarifa', 'ceny', 'meranie', 'doma']);

export const castiNahrad = (n) => CASTI.filter((c) => n && c in n);

export function nahradyZ(raw) {
    const o = isObj(raw) ?  (raw) : {};
    return Object.fromEntries(CASTI.filter((c) => c in o).map((c) => [c, o[c]]));
}

export const bezCasti = (n, hotove) => Object.fromEntries(castiNahrad(n).flatMap((c) => (hotove.includes(c) ? [] : [[c, n?.[c]]])));

const [STRECHA] = TYPICAL_PLANT.strings;
const DOBRY = {
    site: { name: '-', lat: 0, lon: 0, elevationM: 0, timezone: 'UTC' },
    strings: [STRECHA],
    panelWp: TYPICAL_PLANT.panelWp,
    acLimitKw: TYPICAL_PLANT.acLimitKw,
};
const zostava = (patch) => parseStoredSettings({ ...DOBRY, ...patch })?.plant ?? null;

function opravPlochy(raw) {
    const plochy = Array.isArray(raw) ? raw.slice(0, SETTINGS_LIMITS.maxStrings).filter((x) => isObj(x)) : [];
    if (!plochy.length) return TYPICAL_PLANT.strings;
    return plochy.map((x) => {
        const pole = ( k) =>
            typeof x[k] === 'number' && zostava({ strings: [{ ...STRECHA, [k]: x[k] }] }) ? x[k] : STRECHA[k];
        return { panels: pole('panels'), azimuthDeg: pole('azimuthDeg'), tiltDeg: pole('tiltDeg') };
    });
}

function bezCien(raw) {
    if (!isObj(raw) || !Array.isArray(raw.bands)) return null;
    const bands = raw.bands.map((b) => (isObj(b) ? { id: b.id, name: b.name, level: b.level, price: null } : b));
    return parseStoredTariff({ ...raw, bands, zlozky: undefined });
}

function opravTarifu(raw) {
    const cela = parseStoredTariff(raw);
    if (cela) return { tariff: cela, cast: null };
    const rozvrh = bezCien(raw);
    if (rozvrh) return { tariff: rozvrh, cast: 'ceny' };
    const mena = CURRENCIES.find((c) => isObj(raw) && c === raw.currency) ?? TARIFF.currency;
    return { tariff: { ...TARIFF_TEMPLATES.jedna, currency: mena }, cast: 'tarifa' };
}

function tarifaZ(raw, predtym) {
    const t = opravTarifu(raw);
    const cast = 'tarifa' in predtym ? 'tarifa' : 'ceny' in predtym ? 'ceny' : null;
    if (!cast) return { ...t, povodna: raw ?? null };
    const vratena = parseStoredTariff(predtym[cast]);
    return vratena ? { tariff: vratena, cast: null, povodna: null } : { tariff: t.tariff, cast, povodna: predtym[cast] };
}

export function opravNastavenie(raw, predtym = {}) {
    if (!isObj(raw)) return null;
    const o =  (raw);
     const nahrady = {};
    const vezmi = (cast, v, citaj, nahrada) => {
        const vratena = cast in predtym ? citaj(predtym[cast]) : null;
        if (vratena !== null) return vratena;
        const dobra = citaj(v);
        if (dobra === null || cast in predtym) nahrady[cast] = cast in predtym ? predtym[cast] : (v ?? null);
        return dobra ?? nahrada();
    };
    const site = vezmi('poloha', o.site, parseStoredSite, () => null);
    const strings = vezmi(
        'plochy',
        o.strings,
        (v) => zostava({ strings: v })?.strings ?? null,
        () => opravPlochy(o.strings),
    );
    const panelWp = vezmi(
        'panel',
        o.panelWp,
        (v) => zostava({ panelWp: v })?.panelWp ?? null,
        () => TYPICAL_PLANT.panelWp,
    );
    const plant = { ...PANELY_ODBORNE, strings, panelWp, acLimitKw: 0 };
    const L = SETTINGS_LIMITS.acLimitKw;
    plant.acLimitKw = vezmi(
        'menic',
        o.acLimitKw,
        (v) => zostava({ acLimitKw: v })?.acLimitKw ?? null,
        () => Math.max(L.min, Math.min(L.max, Math.round(installedKw({ ...plant, acLimitKw: L.max }) * 10) / 10)),
    );
    if (['poloha', 'plochy', 'panel', 'menic'].every((c) => c in nahrady)) return null;

    const t = tarifaZ('tariff' in o ? o.tariff : TARIFF, predtym);
    if (t.cast) nahrady[t.cast] = t.povodna;
    const merania = ( v) => (v?.zdroj || v?.kiosk ? parseZdroj(v.zdroj, v.kiosk) :  (false));
    const zdroj = vezmi('meranie', { zdroj: o.zdroj, kiosk: o.kiosk }, merania, () =>  (false)) || null;
    return { site, plant, tariff: t.tariff, zdroj, nahrady };
}

const KROKY = {
    lokalita: ['poloha'],
    panel: ['panel'],
    smer: ['plochy'],
    sklon: ['plochy'],
    pocet: ['plochy'],
    dalsia: ['plochy'],
    menic: ['menic'],
    meranie: ['meranie'],
    pripoj: ['meranie'],
    tarifa: ['tarifa', 'ceny'],
    pasma: ['tarifa', 'ceny'],
    rozvrh: ['tarifa', 'ceny'],
    vynimky: ['tarifa', 'ceny'],
    ceny: ['tarifa', 'ceny'],
};

export function vyriesene(bolo, je, krok) {
    if (!krok) return CASTI.filter((c) => c !== 'doma');
    const ine = ( a,  b) => JSON.stringify(a) !== JSON.stringify(b);
    const zmenene =  ([
        ['poloha', ine(bolo.site, je.site)],
        ['plochy', ine(bolo.plant.strings, je.plant.strings)],
        ['panel', bolo.plant.panelWp !== je.plant.panelWp],
        ['menic', bolo.plant.acLimitKw !== je.plant.acLimitKw],
        ['tarifa', ine(bolo.tariff, je.tariff)],
        ['ceny', ine(bolo.tariff, je.tariff)],
        ['meranie', ine(bolo.zdroj, je.zdroj)],
    ]);
    return [...new Set([...(KROKY[krok] ?? []), ...zmenene.filter(([, z]) => z).map(([c]) => c)])];
}

export function krokOpravy(cast) {
    if (cast === 'doma') return null;
    return cast === 'poloha' ? 'lokalita' : cast === 'plochy' ? 'dalsia' : cast;
}

const NAHRADA = {
    plochy: (s) => {
        const n = totalPanels(s);
        return `Plochy panelov sa nepodarilo načítať. Zatiaľ počítam s ${n} ${n === 1 ? 'panelom' : 'panelmi'}, predpoveď môže byť nepresná.`;
    },
    panel: (s) => `Výkon panelu sa nepodarilo načítať. Zatiaľ počítam s ${Math.round(s.plant.panelWp)} Wp, predpoveď môže byť nepresná.`,
    menic: (s) =>
        `Výkon meniča sa nepodarilo načítať. Zatiaľ počítam s ${String(Math.round(s.plant.acLimitKw * 10) / 10).replace('.', ',')} kW, predpoveď môže byť nepresná.`,
    tarifa: (_, v) => `Tarifu sa nepodarilo načítať. Kým ju ${v ? 'nezadáte' : 'nezadáš'}, lacnú a drahú sieť nerozlíšim.`,
    ceny: (_, v) => `Ceny v tarife sa nepodarilo načítať. Rozvrh pásiem ostal, ${v ? 'doplňte' : 'doplň'} ceny.`,
    meranie: (_, v) => `Pripojenie merania sa nepodarilo načítať. Kým ho ${v ? 'nepripojíte' : 'nepripojíš'} znova, ukazujem len odhad.`,
    doma: (_, v) => `Zoznam Čo ${v ? 'máte' : 'máš'} doma sa nepodarilo načítať. Zatiaľ počítam s bežnými spotrebičmi.`,
};

const SERVER = {
    poloha: ['Poloha', 'poškodila', 'ju'],
    plochy: ['Panely', 'poškodili', 'ich'],
    panel: ['Panely', 'poškodili', 'ich'],
    menic: ['Výkon meniča', 'poškodil', 'ho'],
    tarifa: ['Tarifa', 'poškodila', 'ju'],
    ceny: ['Tarifa', 'poškodila', 'ju'],
    doma: ['Zoznam vecí doma', 'poškodil', 'ho'],
};

export function textOpravy(b, s, voice) {
    const [prva, ...dalsie] = b.casti;
    if (b.druh === 'server') {
        const mena = new Set(b.casti.map((c) => SERVER[c]?.[0]));
        const [co, sloveso, zameno] = (mena.size === 1 && SERVER[prva]) || ['Časť nastavenia', 'poškodila', 'ju'];
        return `${co} sa v tomto telefóne ${sloveso}. Obnovil som ${zameno} zo spoločného nastavenia.`;
    }
    if (dalsie.length || prva === 'poloha')
        return 'Časť nastavenia sa nepodarilo načítať. Zatiaľ počítam s náhradou, predpoveď môže byť nepresná.';
    return NAHRADA[prva](s, polite(voice));
}

export const textRiadku = (voice) => `Náhradná hodnota, ${polite(voice) ? 'skontrolujte' : 'skontroluj'} ju.`;

export const POLOHA_TEXT = 'Polohu sa nepodarilo načítať. Zadaj ju znova, panely, tarifa aj meranie ostali.';
