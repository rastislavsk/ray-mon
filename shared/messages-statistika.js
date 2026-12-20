import { EVERYDAY, TRASY } from './config.js';
import { dateParts, fmt1, fmtSum, plural } from './format.js';
import { koloZeme } from './trasy.js';
import { DATE_RE } from './valid.js';
import { MOZEM_SKY_TEXTS, polite, posterCo2Value, TERAZ_TEXTS } from './messages-core.js';

export const STATISTIKA_TEXTS = {
    title: 'Štatistika',
    periods: { dnes: 'Dnes', mesiac: 'Mesiac', rok: 'Rok', spolu: 'Spolu' },
    periodsLabel: 'Obdobie',
    loading: TERAZ_TEXTS.loading,
    retry: MOZEM_SKY_TEXTS.retry,
    note: 'Hodnota je to, čo by si za túto elektrinu zaplatil zo siete podľa svojej tarify. Koľko z nej si spotreboval sám, appka nevie.',
    pricesTitle: 'Doplň ceny v tarife',
    pricesText: 'Uvidíš, akú hodnotu má vyrobená elektrina v peniazoch.',
    pricesBtn: 'Doplniť ceny',
    measureTitle: 'Pripoj živé meranie',
    measureText:
        'Dnešok teraz len odhadujem z predpovede. Naozaj vyrobené kWh za dnes, mesiac, rok aj celý čas posiela menič, keď ho pripojíš v Nastavení.',
    measureBtn: 'Pripojiť meranie',
    measureOff:
        'Živé meranie teraz neodpovedá, dnešok len odhadujem z predpovede. Súčty za mesiac, rok aj celý čas sa ukážu, keď sa menič ozve.',
    setupSub: 'zatiaľ nemám čo počítať',
    setupTitle: 'Prázdna strecha, prázdna štatistika',
    setupText:
        'Bez panelov neviem, koľko si vyrobil za deň, mesiac ani rok. Zadaj ich a prípadne pripoj aj menič pre naozaj namerané čísla.',
    setupBtn: 'Nastaviť panely',
    laterTitle: 'Keď ich zadáš, uvidíš',
    laterText:
        'Vyrobené dnes, za mesiac, rok aj od spustenia · koľko je to kilometrov na e-bicykli a autom · najlepší deň · hodnota podľa tarify',
    askTitle: 'Kde máš strechu?',
    askText: 'Bez polohy neviem, kde tvoja strecha je, nieto koľko vyrobila. Zadaj ju v Nastavení a začnem počítať.',
    askBtn: 'Zadaj polohu',
};

const STATISTIKA_TEXTS_SLUSNE = {
    ...STATISTIKA_TEXTS,
    note: 'Hodnota je to, čo by ste za túto elektrinu zaplatili zo siete podľa svojej tarify. Koľko z nej ste spotrebovali sami, appka nevie.',
    pricesTitle: 'Doplňte ceny v tarife',
    pricesText: 'Uvidíte, akú hodnotu má vyrobená elektrina v peniazoch.',
    measureTitle: 'Pripojte živé meranie',
    measureText:
        'Dnešok teraz len odhadujem z predpovede. Naozaj vyrobené kWh za dnes, mesiac, rok aj celý čas posiela menič, keď ho pripojíte v Nastavení.',
    setupTitle: 'Štatistika potrebuje vaše panely',
    setupText:
        'Bez panelov neviem, koľko ste vyrobili za deň, mesiac ani rok. Zadajte ich a prípadne pripojte aj menič pre naozaj namerané čísla.',
    laterTitle: 'Keď ich zadáte, uvidíte',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kde je vaša strecha, ani koľko vyrobila. Zadajte ju v Nastavení a začnem počítať.',
    askBtn: 'Zadajte polohu',
};

export function odText(od) {
    if (!DATE_RE.test(od)) return `od ${od}`;
    const { day, month } = dateParts(od);
    return `od ${day}. ${month}.`;
}

const OD_OBDOBIA =  ([
    ['den', 'dnešok'],
    ['mesiac', 'mesiac'],
    ['rok', 'rok'],
]);

export function suctyOdNote(znacka, od) {
    const obd = OD_OBDOBIA.filter(([k]) => od?.[k]);
    if (!od || !obd.length) return '';
    const mena = obd.map(([, m]) => m);
    const zoznam = mena.length === 1 ? mena[0] : `${mena.slice(0, -1).join(', ')} ani ${mena[mena.length - 1]}`;
    const ody = [...new Set(obd.map(([k]) =>  (od[k])))];
    const kedy =
        ody.length === 1 ? `zatiaľ ${odText(ody[0])}` : obd.map(([k, m]) => `${m} ${odText( (od[k]))}`).join(', ');
    return `${znacka || 'Výrobca'} neposiela súčet za ${zoznam}. Rátam ${mena.length === 1 ? 'ho' : 'ich'} sám z celkovej výroby, ${kedy} – skôr som meranie nemal.`;
}

export function posterPayback(share) {
    const pct = Math.min(100, Math.floor(share * 100));
    return { pct, paid: pct >= 100 };
}

export function posterCarbonNote({ gridG, gridSource, pvG, pvSource, debtT, lifeYears }) {
    const base =
        `CO2eq za celý životný cyklus: kWh zo siete SR ${gridG} g (${gridSource}), ` +
        `zo slnka ${pvG} g (${pvSource}, prepočítané na výrobu v SR).`;
    return debtT === null
        ? base
        : `${base} Výroba týchto panelov aj s meničom stála asi ${fmt1(debtT)} t CO2eq, rozpočítaná na ${lifeYears} rokov prevádzky.`;
}

const MILNIKY = { route66: 'celá Route 66 v USA', transsib: 'celá Transsibírska magistrála' };

const TIMES = ['', 'raz', 'dvakrát', 'trikrát', 'štyrikrát', 'päťkrát', 'šesťkrát', 'sedemkrát', 'osemkrát', 'deväťkrát'];

const KOLO = ['prvého', 'druhého', 'tretieho', 'štvrtého', 'piateho', 'šiesteho', 'siedmeho', 'ôsmeho', 'deviateho', 'desiateho'];

const kmText = (km) => `${fmtSum(Math.round(km), 0)} km`;

function zemText(n) {
    if (n < 0.001) return 'menej ako 0,1 % cesty okolo Zeme';
    if (n < 0.01) return `${fmt1(Math.floor(n * 1000) / 10)} % cesty okolo Zeme`;
    if (n < 1) return `${Math.floor(n * 100)} % cesty okolo Zeme`;
    if (n >= 10) return `${Math.floor(n)}-krát okolo Zeme`;
    const t = Math.floor(n * 10) / 10;
    return Number.isInteger(t) ? `${TIMES[t]} okolo Zeme` : `${fmt1(t)}-krát okolo Zeme`;
}

function koloText(km) {
    const { kolo, chyba } = koloZeme(km);
    const zvysok = chyba >= 1000 ? Math.round(chyba / 1000) * 1000 : Math.max(10, Math.round(chyba / 10) * 10);
    return `do ${KOLO[kolo - 1] ?? `${kolo}.`} kola chýba ${kmText(zvysok)}`;
}

export function cestaText(c, km, period) {
    if (c.kind === 'mesiac') return c.spat ? 'na Mesiac a späť' : `až na Mesiac (${kmText(TRASY.mesiacKm)})`;
    if (c.kind === 'zem') return period === 'spolu' ? `${zemText(c.nasobok)} · ${koloText(km)}` : zemText(c.nasobok);
    if (c.kind === 'milnik') return `ako ${MILNIKY[ (c.id)]} (${kmText(c.km)})`;
    const ciel = `z domu do ${c.do}${c.spat ? ' a späť' : ''} (${kmText(c.km)})`;
    return { ako: `ako ${ciel}`, skoro: `skoro ako ${ciel}`, dalej: `ďalej než ${ciel}`, kus: `kus cesty ${ciel}` }[c.presne];
}

function summaryKick(d) {
    if (d.period === 'dnes') return 'Dnes na streche';
    if (d.period === 'spolu') return 'Od spustenia na streche';
    if (d.period === 'rok') return `Rok ${d.year} na streche`;
    return `${d.month.charAt(0).toUpperCase()}${d.month.slice(1)} na streche`;
}

const money = (v, currency) => `${fmtSum(v, v < 10 ? 2 : 0)} ${currency}`;

export function summaryMeter(d) {
    if ('payback' in d) {
        const p = posterPayback(d.payback);
        return { pct: p.pct, left: 'uhlík z výroby panelov', right: p.paid ? 'splatený' : `${p.pct} % splatené` };
    }
    return { pct: Math.max(0, Math.min(100, d.pct)), left: `z predpovede ${fmt1(d.forecastKwh)} kWh`, right: `${d.pct} %` };
}

export function summaryTexts(d, voice = 'drzy') {
    const kick = summaryKick(d);
    const heading = d.od ? `${kick} ${odText(d.od)}` : kick;
     const rows = [];
    if (d.kwh > 0) {
        rows.push({ t: `${fmtSum(Math.round(d.ebikeKm), 0)} km na e-bicykli`, s: ebikeSub(d.ebikeKm) });
        rows.push({ t: `${fmtSum(Math.round(d.km), 0)} km autom`, s: cestaText(d.cesta, d.km, d.period) });
    }
    if (d.rest)
        rows.push({ t: `Do večera ešte ~${fmt1(d.rest.kwh)} kWh`, s: `podľa predpovede, spolu by bolo ~${fmt1(d.rest.total)} kWh` });
    if (d.best) rows.push({ t: `Najlepší deň: ${bestDay(d.best)}`, s: `${fmt1(d.best.kwh)} kWh za jediný deň` });
    if (d.value !== null && d.kwh > 0) {
        const perDay = d.valuePerDay === null ? '' : ` · v priemere ${money(d.valuePerDay, d.currency)} za deň`;
        rows.push({ t: `Hodnota ~${fmtSum(d.value, 0)} ${d.currency}`, s: `toľko by sme za to dali sieti${perDay}` });
    }
    rows.push(...carbonRows(d));
    return { kick, heading, rows, note: summaryNote(d, voice) };
}

export function summaryEstimateTexts(d) {
     const rows = [];
    if (d.kwh > 0) {
        rows.push({ t: `~${fmtSum(Math.round(d.ebikeKm), 0)} km na e-bicykli`, s: 'ak vyjde predpoveď' });
        rows.push({ t: `~${fmtSum(Math.round(d.km), 0)} km autom`, s: cestaText(d.cesta, d.km, 'dnes') });
        if (d.value !== null) rows.push({ t: `Hodnota ~${money(d.value, d.currency)}`, s: 'toľko by sme za to dali sieti' });
    }
    return { kick: 'Dnes podľa predpovede', heading: 'Dnes podľa predpovede', rows };
}

function summaryNote(d, voice) {
    const key =  ({ dnes: 'den', mesiac: 'mesiac', rok: 'rok', spolu: null })[d.period];
    const od = d.od && key ? suctyOdNote(d.znacka, { [key]: d.od }) : '';
    const missing = d.missing
        ? `Za ${d.missing} ${plural(d.missing, ['deň', 'dni', 'dní'])} appka čísla nemá – vtedy ju nikto neotvoril.`
        : '';
    const value = d.value !== null && d.kwh > 0 ? statistikaTexts(voice).note : '';
    const carbon = d.kwh > 0 || d.payback !== null ? posterCarbonNote({ ...d.carbon, debtT: d.debtT }) : '';
    // Trasy sú z mapy OpenStreetMap a jej licencia (ODbL) chce, aby bol zdroj uvedený.
    const trasy = d.kwh > 0 && d.cesta.kind === 'mesto' ? 'Trasy autom sú z mapy OpenStreetMap a jej prispievateľov.' : '';
    return [od, missing, value, carbon, trasy].filter(Boolean).join(' ');
}

function carbonRows(d) {
    const p = d.payback === null ? null : posterPayback(d.payback);
    const co2 = `${posterCo2Value(d.co2Kg)} CO2eq menej`;
    if (d.kwh > 0 && d.period === 'spolu')
        return [{ t: co2, s: d.debtT === null ? 'než zo siete SR' : `výroba panelov aj meniča stála ~${fmt1(d.debtT)} t CO2eq` }];
    const paid =
        p && (p.paid ? 'uhlík z výroby panelov už je splatený' : `od spustenia panely splatili ${p.pct} % uhlíka zo svojej výroby`);
    if (d.kwh > 0) return [{ t: co2, s: paid || 'než zo siete SR, aj s uhlíkom z výroby panelov' }];
    if (!p || d.debtT === null) return [];
    return [
        {
            t: p.paid ? 'Uhlík z výroby panelov splatený' : `Od spustenia panely splatili ${p.pct} % uhlíka`,
            s: `z ~${fmt1(d.debtT)} t CO2eq, ktoré stála výroba panelov aj meniča`,
        },
    ];
}

const VESMIR = { mesiac: 'na Mesiac', webb: 'k teleskopu James Webb', venusa: 'k Venuši', mars: 'na Mars', slnko: 'k Slnku' };

function ebikeSub(km) {
    if (km >= TRASY.zemKm) return vesmirText(km);
    const days = Math.max(1, Math.floor(km / EVERYDAY.ebikeDenKm));
    const years = Math.floor(days / 365);
    const naCo = `do práce ${EVERYDAY.ebikeDenKm} km denne na`;
    if (years >= 1) return `${naCo} ${fmtSum(years, 0)} ${plural(years, ['rok', 'roky', 'rokov'])}`;
    return `${naCo} ${days} ${plural(days, ['deň', 'dni', 'dní'])}`;
}

function vesmirText(km) {
    const ciel = TRASY.vesmir.find((c) => km < c.km);
    if (!ciel) {
        const slnko = TRASY.vesmir[TRASY.vesmir.length - 1].km;
        const n = km / slnko;
        return `${n >= 10 ? Math.floor(n) : fmt1(Math.floor(n * 10) / 10)}-krát k Slnku`;
    }
    if (ciel.id === 'mesiacSpat') {
        const spat = Math.floor((100 * (km - TRASY.mesiacKm)) / TRASY.mesiacKm);
        return spat ? `na Mesiac a ${spat} % cesty späť` : 'až na Mesiac';
    }
    return `${Math.floor((100 * km) / ciel.km)} % cesty ${VESMIR[ (ciel.id)]}`;
}

function bestDay(b) {
    if (b.today) return 'dnes';
    const { day, month } = dateParts(b.date);
    return `${day}. ${month}.`;
}

export function statistikaTexts(voice = 'drzy') {
    return polite(voice) ? STATISTIKA_TEXTS_SLUSNE : STATISTIKA_TEXTS;
}
