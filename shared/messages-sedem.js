// Texty karty 7 dní (prehľad, detail dňa a týždňa).
// Appka ich sťahuje až s kartou 7 dní (web/parts.js); spoločný vstup do všetkých
// textov je messages.js. Čisté funkcie bez DOM.

import { fmt1, fmtSum, kwpRoughText, minutesToTimeStr, weekDateLabel } from './format.js';
import { DETAIL_DNA } from './config.js';
import { endHm, MOZEM_SKY_TEXTS, polite, stupne, TERAZ_TEXTS } from './messages-core.js';

/** @typedef {import('./messages-core.js').Voice} Voice */

const hm = minutesToTimeStr;

// ---- Karta 7 dní -----------------------------------------------------
// Čísla počíta shared/sedem-dni.js a shared/sedem-tyzden.js, tu sú len texty (docs/navrhy/7dni-karta-tyzden.html).

/** Pevné texty karty: nadpisy, popisky čísel, tlačidlá a výzvy. */
export const SEDEM_TEXTS = {
    back: '7 dní',
    weekTitle: 'Týždeň',
    legenda: { vyroba: 'výroba', velke: 'stačí na veľké spotrebiče' },
    mapaZaHodinu: 'za hodinu',
    mapaPodiel: 'dom zo slnka',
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
    detailTukni: 'ťukni na hodinu',
    detailSpotreba: 'Spotreba',
    detailKto: 'Čo koľko minie',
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
    detailLegenda: { navyse: 'navyše', jasna: 'jasno' },
    detailVeci: { klima: 'Klíma', dom: 'Dom', bojler: 'Bojler', spotrebice: 'Spotrebiče' },
};

/** @type {typeof SEDEM_TEXTS} */
const SEDEM_TEXTS_SLUSNE = {
    ...SEDEM_TEXTS,
    guessTitle: 'Najlepší deň platí, kWh sú len odhad',
    guessBtn: 'Zadajte panely',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kedy u vás bude svietiť. Zadajte ju v Nastavení a poviem vám, ktorý deň je na veľké pranie.',
    askBtn: 'Zadajte polohu',
    detailTukni: 'ťuknite na hodinu',
};

/** Nadpis karty podľa toho, z čoho dom v týždni žije. */
const NADPISY = { siet: 'Sieť ťahá, slnko pomáha.', napoly: 'Slnko a sieť napoly.', slnko: 'Slnko ťahá, sieť pomáha.' };
const NADPISY_SLUSNE = { siet: 'Viac zo siete ako zo slnka.', napoly: 'Slnko a sieť napoly.', slnko: 'Viac zo slnka ako zo siete.' };

/** Nadpis karty. @param {keyof typeof NADPISY} prevaha @param {Voice} [voice] */
export const sedemTitle = (prevaha, voice = 'drzy') => (polite(voice) ? NADPISY_SLUSNE : NADPISY)[prevaha];

/**
 * Tlačidlo Týždeň (otvára detail týždňa): „Týždeň 57 kWh“ a „· slnko pokryje 19 %“. Bez internetu ukazuje poslednú známu
 * predpoveď a povie to, pri typickej streche tiež.
 * @param {{ kwh: number, pct: number, lastKnown: boolean, estimate: boolean }} d
 */
export function sedemWeekText({ kwh, pct, lastKnown, estimate }) {
    const notes = [lastKnown ? SEDEM_TEXTS.lastKnown : '', estimate ? SEDEM_TEXTS.typical : ''].filter(Boolean);
    return {
        kwh: `${SEDEM_TEXTS.weekTitle} ${estimate ? '~' : ''}${fmtSum(kwh, 0)} kWh`,
        text: ['', `slnko pokryje ${pct}\u00a0%`, ...notes].join(' · '),
    };
}

/** Teplota dňa „0° až 5°“, bez teploty v dátach ''. @param {number | null} tmin @param {number | null} tmax */
export const teplotyText = (tmin, tmax) => (tmin === null || tmax === null ? '' : `${stupne(tmin)} až ${stupne(tmax)}`);

/** Výzva pri typickej streche: deň platí, kWh nie. Výkon zhruba ako na karte Môžem?. @param {number} kwp @param {Voice} [voice] */
export function sedemGuessText(kwp, voice = 'drzy') {
    if (polite(voice))
        return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od vašich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
    return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od tvojich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
}

/** Okná na veľké spotrebiče slovom pre čítačku. @param {Array<{ from: number, to: number }>} windows */
export function sedemWindowsText(windows) {
    if (!windows.length) return 'na veľké spotrebiče slnko nestačí';
    return `na veľké spotrebiče slnko stačí od ${windows.map((w) => `${hm(w.from)} do ${endHm(w.to)}`).join(' a od ')}`;
}

/**
 * Celé znenie riadku dňa pre čítačku obrazovky. Začína tým, čo je v riadku napísané (meno, teplota a kWh, v tomto poradí
 * a bez ničoho medzi tým): kto ovláda telefón hlasom, povie to, čo vidí (WCAG 2.5.3). Až potom celé meno dňa, ak je iné,
 * počasie, okno na veľké spotrebiče a odhad pre typickú strechu.
 * @param {{ shown: string, temps: string, kwh: string, name: string, word: string, windows: Array<{ from: number, to: number }>, estimate: boolean }} d
 */
export function sedemRowText({ shown, temps, kwh, name, word, windows, estimate }) {
    const parts = [
        shown,
        temps,
        `${kwh} kWh`,
        name === shown ? '' : name,
        word,
        sedemWindowsText(windows),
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
    const zrazky = sneh ? 'sneh' : mm >= DETAIL_DNA.dazdTextMm ? `dážď ${Math.max(1, Math.round(mm))} mm` : '';
    return [word ?? '', teplotyText(tmin, tmax), zrazky].filter(Boolean).join(' · ');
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

/** Koľko pôjde do siete za deň, za týždeň v celých kWh (`cele`). @param {number} kwh @param {{ dnes?: boolean, cele?: boolean }} [opts] */
export function detailVon(kwh, { dnes = false, cele = false } = {}) {
    if (kwh < DETAIL_DNA.vonMinKwh) return 'Do siete nepôjde takmer nič.';
    return `Do siete ${dnes ? 'dnes pôjde spolu' : 'pôjde'} asi ${cele ? fmtSum(Math.round(kwh), 0) : fmt1(kwh)} kWh.`;
}

/**
 * Čísla zvolenej hodiny nad grafom na jednom riadku: „12 – 13 h“, slnko, spotreba domu a koľko ide do siete či zo siete.
 * @param {{ hod: number, vyroba: number, spotreba: number, slnko: number }} d kW, priemer hodiny
 */
export function detailOdcitanie({ hod, vyroba, spotreba, slnko }) {
    const von = vyroba - slnko;
    const dnu = spotreba - slnko;
    const siet = von > dnu ? `do siete ${fmt1(von)}` : `zo siete ${fmt1(dnu)}`;
    return { nadpis: `${hod} – ${hod + 1} h`, text: `slnko ${fmt1(vyroba)} · dom ${fmt1(spotreba)} · ${siet} kW` };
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

/** Veta pod veľkým číslom týždňa. @param {{ pct: number, slnko: number, spolu: number }} d celé čísla */
export const tyzdenVeta = ({ pct, slnko, spolu }) =>
    `Slnko pokryje ${pct}\u00a0% týždňa, asi ${fmtSum(slnko, 0)} z ${fmtSum(spolu, 0)}\u00a0kWh.`;

/** Zvolené políčko mapy: „Nedeľa 12 – 13 h“ a „· výroba 2,5 kWh“. @param {{ meno: string, hod: number, kwh: number }} d */
export const mapaOdcitanie = ({ meno, hod, kwh }) => ({ nadpis: `${meno} ${hod} – ${hod + 1} h`, text: `· výroba ${fmt1(kwh)} kWh` });

/**
 * Popis mapy hodín pre čítačku: najsilnejšia hodina každého dňa a koľko z jeho spotreby pokryje slnko.
 * @param {Array<{ meno: string, hod: number, kwh: number, pct: number }>} dni
 */
export function mapaPopis(dni) {
    const den = (/** @type {typeof dni[number]} */ d) =>
        `${d.meno} ${d.kwh >= 0.05 ? `najviac ${fmt1(d.kwh)} kWh ${d.hod} – ${d.hod + 1} h` : 'takmer nič'}, dom zo slnka ${d.pct} %`;
    return `Výroba po hodinách. ${dni.map(den).join('. ')}.`;
}

/** Pevné texty karty v danom tóne. @param {Voice} [voice] */
export function sedemTexts(voice = 'drzy') {
    return polite(voice) ? SEDEM_TEXTS_SLUSNE : SEDEM_TEXTS;
}
