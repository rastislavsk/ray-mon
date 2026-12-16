// Texty karty 7 dní a denné a týždenné hlášky (detail dňa a týždňa).
// Appka ich sťahuje až s kartou 7 dní (web/parts.js); spoločný vstup do všetkých
// textov je messages.js. Čisté funkcie bez DOM.

import { fmt1, fmtSum, kwpRoughText, minutesToTimeStr, weekDateLabel, weekDayLabel } from './format.js';
import { DETAIL_DNA } from './config.js';
import { endHm, MOZEM_SKY_TEXTS, polite, spanText, stupne, TERAZ_TEXTS } from './messages-core.js';

/** @typedef {import('./messages-core.js').Voice} Voice */

const hm = minutesToTimeStr;

/**
 * Správa pod týždenným prehľadom: najsilnejší a najslabší deň.
 * @param {Array<{date: string, kwhTotal: number}>} days
 * @returns {{ title: string, body: string }}
 */
export function weekMessage(days) {
    let best = days[0];
    let worst = days[0];
    days.forEach((d) => {
        if (d.kwhTotal > best.kwhTotal) best = d;
        if (d.kwhTotal < worst.kwhTotal) worst = d;
    });
    const bestLabel = weekDayLabel(best.date, days.indexOf(best));
    let body = `${bestLabel} má vyjsť najlepšie (${fmt1(best.kwhTotal)} kWh).`;
    if (worst !== best) {
        body += ` Najslabšie bude ${weekDayLabel(worst.date, days.indexOf(worst)).toLowerCase()} (${fmt1(worst.kwhTotal)} kWh).`;
    }
    return { title: `Najsilnejší deň: ${bestLabel}`, body };
}

// ---- Karta 7 dní -----------------------------------------------------
// Predpoveď, okno na veľké veci aj najlepší deň počíta jadro
// (weekStatsModel, weekListModel, plán dňa); tu sú len texty nového vzhľadu (shared/sedem-dni.js).

/** Pevné texty karty: nadpisy, popisky čísel, tlačidlá a výzvy. */
export const SEDEM_TEXTS = {
    question: 'Veľké pranie?',
    hint: 'Zelený pás ukazuje, odkedy dokedy slnko stačí na veľké spotrebiče, zelená linka pod číslom najlepší deň týždňa. Ťukni na deň.',
    back: '7 dní',
    weekTitle: 'Týždeň',
    bars: 'Výroba po dňoch · kWh',
    heat: 'Hodina × deň',
    heatNote: 'Zelené políčko = v tú hodinu slnko stačí na veľké spotrebiče.',
    noWindow: 'bez okna',
    kwhSum: 'kWh spolu',
    kwhAvg: 'kWh na deň',
    best: 'najlepší deň',
    typical: 'typická strecha',
    lastKnown: 'posledná známa predpoveď',
    loading: TERAZ_TEXTS.loading,
    retry: MOZEM_SKY_TEXTS.retry,
    guessTitle: 'Najlepší deň sedí, kWh nie',
    guessBtn: 'Zadať moje panely',
    askTitle: 'Kde máš strechu?',
    askText: 'Bez polohy neviem, kedy u teba bude svietiť. Zadaj ju v Nastavení a poviem ti, ktorý deň je na veľké pranie.',
    askBtn: 'Zadaj polohu',
    // Detail dňa (docs/navrhy/7dni-detail-dna.html, A).
    detailGraf: 'Z čoho dom žije',
    detailTukni: 'ťukni na hodinu',
    detailSpotreba: 'Spotreba',
    detailKto: 'Kto koľko minie',
    detailKedy: 'Kedy čo zapnúť',
    detailPocasie: 'Počasie podrobne',
    detailVychod: 'Východ a západ',
    detailOblacnost: 'Oblačnosť',
    detailVlhkost: 'Vlhkosť',
    detailZrazky: 'Zrážky',
    detailSneh: 'sneh',
    detailJasna: 'Jasná obloha by dala',
    detailAuto: 'Auto zo slnka',
    detailZdroje: { slnko: 'slnko', siet: 'sieť', draha: 'drahá sieť' },
    detailLegenda: { navyse: 'navyše', jasna: 'jasná obloha' },
    detailVeci: { klima: 'Klíma', dom: 'Dom', bojler: 'Bojler', spotrebice: 'Spotrebiče' },
};

/** @type {typeof SEDEM_TEXTS} */
const SEDEM_TEXTS_SLUSNE = {
    ...SEDEM_TEXTS,
    hint: 'Zelený pás ukazuje, odkedy dokedy slnko stačí na veľké spotrebiče, zelená linka pod číslom najlepší deň týždňa. Ťuknite na deň.',
    guessTitle: 'Najlepší deň platí, kWh sú len odhad',
    guessBtn: 'Zadajte panely',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kedy u vás bude svietiť. Zadajte ju v Nastavení a poviem vám, ktorý deň je na veľké pranie.',
    askBtn: 'Zadajte polohu',
    detailTukni: 'ťuknite na hodinu',
};

/**
 * Nadpis karty: najlepší deň na veľké pranie (deň s najväčšou výrobou). Keď slnko na veľké
 * spotrebiče nestačí ani v jeden deň týždňa, nadpis to povie namiesto mena dňa.
 * @param {string | null} name „Dnes“, „Zajtra“, „Štvrtok“; null = okno nemá žiadny deň
 */
export function sedemTitle(name) {
    return `${SEDEM_TEXTS.question} ${name === null ? 'Tento týždeň slnko nestačí.' : `${name}.`}`;
}

/**
 * Tlačidlo so súčtom týždňa (otvára detail týždňa). Bez internetu ukazuje poslednú známu
 * predpoveď a povie to, pri typickej streche tiež.
 * @param {{ totalKwh: number, lastKnown: boolean, estimate: boolean }} d
 */
export function sedemSumText({ totalKwh, lastKnown, estimate }) {
    const notes = [lastKnown ? SEDEM_TEXTS.lastKnown : '', estimate ? SEDEM_TEXTS.typical : ''].filter(Boolean);
    return [`Spolu 7 dní asi ${fmtSum(Math.round(totalKwh), 0)} kWh`, ...notes].join(' · ');
}

/** Výzva pri typickej streche: deň platí, kWh nie. Výkon zhruba ako na karte Môžem?. @param {number} kwp @param {Voice} [voice] */
export function sedemGuessText(kwp, voice = 'drzy') {
    if (polite(voice))
        return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od vašich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
    return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od tvojich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
}

/** Okná dňa slovom: „10:15 až 14:30“, viac okien spojí „a“, bez okna „bez okna“. @param {Array<{ from: number, to: number }>} windows */
export function sedemWindowsText(windows) {
    if (!windows.length) return SEDEM_TEXTS.noWindow;
    return `okno ${windows.map((w) => `${hm(w.from)} až ${endHm(w.to)}`).join(' a ')}`;
}

/**
 * Celé znenie riadku dňa pre čítačku obrazovky. Začína tým, čo je v riadku napísané (`shown` a kWh,
 * v tomto poradí a bez ničoho medzi tým): kto ovláda telefón hlasom, povie to, čo vidí (WCAG 2.5.3).
 * Až potom celé meno dňa, ak je iné, počasie, okno - a či je to najlepší deň a odhad pre typickú strechu.
 * @param {{ shown: string, name: string, word: string | null, kwh: number, windows: Array<{ from: number, to: number }>, best: boolean, estimate: boolean }} d
 */
export function sedemRowText({ shown, name, word, kwh, windows, best, estimate }) {
    const parts = [
        shown,
        `${kwh} kWh`,
        name === shown ? '' : name,
        word,
        sedemWindowsText(windows),
        best ? SEDEM_TEXTS.best : '',
        estimate ? 'odhad pre typickú strechu' : '',
    ];
    return parts.filter(Boolean).join(', ');
}

// ---- Detail dňa (docs/navrhy/7dni-detail-dna.html, A) -----------------------------------

/** Odkiaľ pôjde spotrebič v riadku „Kedy čo zapnúť“. */
const ZDROJ_VECI = { slnko: 'zo slnka', cast: 'časť zo slnka', lacna: 'lacná sieť', siet: 'sieť', draha: 'drahá sieť' };

/**
 * Riadok pod nadpisom detailu dňa: počasie slovom, teplota od až do a dážď v mm či sneh, keď je
 * („zamračené · 8° až 11° · dážď 4 mm“). Čo v dátach nie je, vypadne.
 * @param {{ word: string | null, tmin: number | null, tmax: number | null, mm: number, sneh: boolean }} d
 */
export function detailPodnadpis({ word, tmin, tmax, mm, sneh }) {
    const teplota = tmin === null || tmax === null ? '' : `${stupne(tmin)} až ${stupne(tmax)}`;
    const zrazky = sneh ? 'sneh' : mm >= DETAIL_DNA.dazdTextMm ? `dážď ${Math.max(1, Math.round(mm))} mm` : '';
    return [word ?? '', teplota, zrazky].filter(Boolean).join(' · ');
}

/** Veta pod veľkým číslom: koľko z dňa pokryje slnko. @param {{ slnko: number, spolu: number }} d */
export function detailVeta({ slnko, spolu }) {
    const pct = spolu > 0 ? Math.round((slnko / spolu) * 100) : 0;
    return `Slnko pokryje ${pct} % dňa, asi ${Math.round(slnko)} z ${Math.round(spolu)} kWh.`;
}

/** Dnešok: koľko už nabehlo a aká je predpoveď na celý deň. @param {number} done @param {number} predpoved */
export function detailNabehlo(done, predpoved) {
    return `Už nabehlo ${fmt1(done)} kWh, predpoveď na celý deň je ${fmt1(predpoved)}.`;
}

/** Koľko pôjde do siete za deň. @param {number} kwh @param {boolean} dnes */
export function detailVon(kwh, dnes) {
    if (kwh < DETAIL_DNA.vonMinKwh) return 'Do siete nepôjde takmer nič.';
    return `Do siete ${dnes ? 'dnes pôjde spolu' : 'pôjde'} asi ${fmt1(kwh)} kWh.`;
}

/**
 * Čísla zvolenej hodiny nad grafom: „12:00 – 13:00“ a pod tým slnko, spotreba domu a koľko ide do siete či zo siete.
 * @param {{ hod: number, vyroba: number, spotreba: number, slnko: number }} d kW, priemer hodiny
 */
export function detailOdcitanie({ hod, vyroba, spotreba, slnko }) {
    const von = vyroba - slnko;
    const dnu = spotreba - slnko;
    const siet = von > dnu ? `do siete ${fmt1(von)}` : `zo siete ${fmt1(dnu)}`;
    return { nadpis: spanText({ from: hod * 60, to: hod * 60 + 60 }), text: `slnko ${fmt1(vyroba)} · dom ${fmt1(spotreba)} · ${siet} kW` };
}

/**
 * Kedy a z čoho pôjde spotrebič: „10:45 – 12:45 · zo slnka“, iný deň „Piatok 10:45 · časť zo slnka“, „beží od 9:00“,
 * „8:00 – 10:00 · dobehlo“, bez času „kedykoľvek“, a keď sa nezmestí celý týždeň „tento týždeň nie“.
 * @param {import('./sedem-detail.js').KedyVec} k
 */
export function detailKedyText(k) {
    if (k.stav === 'nie') return 'tento týždeň nie';
    if (k.od === null) return 'kedykoľvek · sieť';
    const zdroj = k.zdroj ? ZDROJ_VECI[k.zdroj] : '';
    if (k.stav === 'bezi') return [`beží od ${hm(k.od)}`, zdroj].filter(Boolean).join(' · ');
    const cas = k.den ? `${k.den} ${hm(k.od)}` : `${hm(k.od)} – ${endHm(k.do ?? k.od)}`;
    return [cas, k.stav === 'dobehol' ? 'dobehlo' : zdroj].filter(Boolean).join(' · ');
}

/**
 * Popis grafu dňa pre čítačku: najsilnejšia polhodina výroby, kedy slnko pokryje celú spotrebu a kedy ide drahá sieť.
 * @param {{ maxKw: number, maxOd: number, slnko: string[], draha: string[] }} d
 */
export function detailGrafPopis({ maxKw, maxOd, slnko, draha }) {
    return [
        'Výroba a spotreba po polhodinách.',
        maxKw >= 0.05 ? `Výroba najviac ${fmt1(maxKw)} kW o ${hm(maxOd)}.` : 'Výroba takmer žiadna.',
        slnko.length ? `Slnko pokryje celú spotrebu ${slnko.join(', ')}.` : 'Celú spotrebu slnko nepokryje v žiadnej polhodine.',
        draha.length ? `Drahá sieť ${draha.join(', ')}.` : '',
    ]
        .filter(Boolean)
        .join(' ');
}

/** Rozsah dátumov týždňa: „5.9. – 11.9.“. @param {string} first @param {string} last */
export function sedemRangeText(first, last) {
    return `${weekDateLabel(first)} – ${weekDateLabel(last)}`;
}

/**
 * Popis stĺpcov týždňa pre čítačku: výroba každého dňa a najlepší deň.
 * @param {Array<{ name: string, kwh: number }>} days @param {string} bestName
 */
export function sedemBarsText(days, bestName) {
    return `Výroba po dňoch: ${days.map((d) => `${d.name} ${d.kwh} kWh`).join(', ')}. Najlepší deň: ${bestName.toLowerCase()}.`;
}

/**
 * Popis mapy hodina × deň pre čítačku: v ktorých hodinách slnko stačí na veľké spotrebiče.
 * @param {Array<{ name: string, hours: number[] }>} days zelené hodiny každého dňa
 */
export function sedemHeatText(days) {
    const day = (/** @type {{ name: string, hours: number[] }} */ d) =>
        d.hours.length ? `${d.name} od ${Math.min(...d.hours)} do ${Math.max(...d.hours) + 1} h` : `${d.name} vôbec`;
    return `Hodiny, keď slnko stačí na veľké spotrebiče: ${days.map(day).join(', ')}.`;
}

/** Pevné texty karty v danom tóne. @param {Voice} [voice] */
export function sedemTexts(voice = 'drzy') {
    return polite(voice) ? SEDEM_TEXTS_SLUSNE : SEDEM_TEXTS;
}
