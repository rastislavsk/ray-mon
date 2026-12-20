import { PANELY_ODBORNE, SETTINGS_LIMITS, SETUP, TARIFF_TEMPLATES } from './config.js';
import { checkSettings, checkSite, totalPanels } from './settings.js';
import { checkTariff } from './tariff.js';
import { inRange } from './valid.js';

export const SETUP_STEPS = [
    'start',
    'odkaz',
    'lokalita',
    'panel',
    'smer',
    'sklon',
    'pocet',
    'dalsia',
    'menic',
    'meranie',
    'znacka',
    'sposob',
    'pripoj',
    'tarifa',
    'pasma',
    'rozvrh',
    'vynimky',
    'ceny',
    'suhrn',
];

export const SETUP_SECTIONS = [
    { name: 'Poloha', steps: ['lokalita'] },
    { name: 'Panely', steps: ['panel'] },
    { name: 'Strecha', steps: ['smer', 'sklon', 'pocet', 'dalsia'] },
    { name: 'Menič', steps: ['menic'] },
    { name: 'Meranie', steps: ['meranie', 'znacka', 'sposob', 'pripoj'] },
    { name: 'Tarifa', steps: ['tarifa', 'pasma', 'rozvrh', 'vynimky', 'ceny'] },
    { name: 'Kontrola', steps: ['suhrn'] },
];

export function setupSection(step) {
    return SETUP_SECTIONS.findIndex((s) => s.steps.includes(step));
}

export const ROOF_STEPS =  (['smer', 'sklon', 'pocet']);

export const TARIFF_STEPS =  (['tarifa', 'pasma', 'rozvrh', 'vynimky', 'ceny']);

export function tariffSteps(kind) {
    if (kind === 'jedna') return ['tarifa', 'ceny'];
    return kind === 'viac' ? [...TARIFF_STEPS] : ['tarifa', 'rozvrh', 'vynimky', 'ceny'];
}

const NEXT = {
    start: 'lokalita',
    odkaz: 'suhrn',
    lokalita: 'panel',
    smer: 'sklon',
    sklon: 'pocet',
    dalsia: 'menic',
    menic: 'meranie',
    meranie: 'tarifa',
    pripoj: 'tarifa',
    ceny: 'suhrn',
};
const PREV = {
    odkaz: 'start',
    lokalita: 'start',
    panel: 'lokalita',
    sklon: 'smer',
    pocet: 'sklon',
    menic: 'dalsia',
    meranie: 'menic',
    znacka: 'meranie',
    sposob: 'znacka',
    tarifa: 'meranie',
    suhrn: 'ceny',
};

export function nextSetupPlace({ step, roof }, roofCount, kind = 'dvoj') {
    const t = tariffSteps(kind);
    if (t.includes(step) && step !== 'ceny') return { step: t[t.indexOf(step) + 1], roof };
    if (step === 'panel') return { step: 'smer', roof: 0 };
    if (step === 'pocet') return roof < roofCount - 1 ? { step: 'smer', roof: roof + 1 } : { step: 'dalsia', roof };
    const next = NEXT[step];
    return next ? { step: next, roof } : null;
}

export function prevSetupPlace({ step, roof }, roofCount, kind = 'dvoj') {
    const t = tariffSteps(kind);
    if (t.includes(step) && step !== 'tarifa') return { step: t[t.indexOf(step) - 1], roof };
    if (step === 'smer') return roof > 0 ? { step: 'pocet', roof: roof - 1 } : { step: 'panel', roof: 0 };
    if (step === 'dalsia') return { step: 'pocet', roof: Math.max(0, roofCount - 1) };
    const prev = PREV[step];
    return prev ? { step: prev, roof } : null;
}

export function newRoof(lat) {
    return { panels: SETUP.newRoof.panels, azimuthDeg: lat < 0 ? 0 : 180, tiltDeg: SETUP.newRoof.tiltDeg };
}

export function emptySettings(site = { name: '', lat: NaN, lon: NaN, elevationM: 0, timezone: '' }) {
    return {
        site,
        plant: { ...PANELY_ODBORNE, strings: [newRoof(site.lat)], panelWp: NaN, acLimitKw: NaN },
        tariff: TARIFF_TEMPLATES.jedna,
        zdroj: null,
    };
}

export function resolveDraft(draft, totalKwp) {
    if (totalKwp === null) return draft;
    const panels = totalPanels(draft);
    const panelWp = panels > 0 && Number.isFinite(totalKwp) ? Math.round((totalKwp * 10000) / panels) / 10 : NaN;
    return { ...draft, plant: { ...draft.plant, panelWp } };
}

function siteOk(s) {
     const errors = [];
    checkSite(s.site, errors);
    return !!s.site.name && errors.length === 0;
}

export function setupStepOk({ step, roof }, draft, { totalKwp }) {
    const L = SETTINGS_LIMITS;
    const x = draft.plant.strings[roof];
    const checks = {
        lokalita: () => siteOk(draft),
        panel: () => (totalKwp === null ? inRange(draft.plant.panelWp, L.panelWp) : inRange(totalKwp, L.totalKwp)),
        sklon: () => !!x && inRange(x.tiltDeg, L.tiltDeg),
        pocet: () => !!x && Number.isInteger(x.panels) && inRange(x.panels, L.panels),
        dalsia: () => inRange(draft.plant.panelWp, L.panelWp),
        menic: () => inRange(draft.plant.acLimitKw, L.acLimitKw),
        znacka: () => false,
        sposob: () => false,
        pripoj: () => !!draft.zdroj,
        pasma: () => checkTariff(draft.tariff).errors.length === 0,
        rozvrh: () => checkTariff(draft.tariff).errors.length === 0,
        vynimky: () => checkTariff(draft.tariff).errors.length === 0,
        ceny: () => checkTariff(draft.tariff).errors.length === 0,
        suhrn: () => checkSettings(draft).errors.length === 0,
    };
    const check = checks[step];
    return check ? check() : true;
}
