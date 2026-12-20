import { fmt1, fmtSum, kwpRoughText, minutesToTimeStr, weekDateLabel } from './format.js';
import { DETAIL_DNA } from './config.js';
import { endHm, MOZEM_SKY_TEXTS, polite, stupne, TERAZ_TEXTS } from './messages-core.js';

const hm = minutesToTimeStr;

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

const SEDEM_TEXTS_SLUSNE = {
    ...SEDEM_TEXTS,
    guessTitle: 'Najlepší deň platí, kWh sú len odhad',
    guessBtn: 'Zadajte panely',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kedy u vás bude svietiť. Zadajte ju v Nastavení a poviem vám, ktorý deň je na veľké pranie.',
    askBtn: 'Zadajte polohu',
    detailTukni: 'ťuknite na hodinu',
};

const NADPISY = { siet: 'Sieť ťahá, slnko pomáha.', napoly: 'Slnko a sieť napoly.', slnko: 'Slnko ťahá, sieť pomáha.' };
const NADPISY_SLUSNE = { siet: 'Viac zo siete ako zo slnka.', napoly: 'Slnko a sieť napoly.', slnko: 'Viac zo slnka ako zo siete.' };

export const sedemTitle = (prevaha, voice = 'drzy') => (polite(voice) ? NADPISY_SLUSNE : NADPISY)[prevaha];

export function sedemWeekText({ kwh, pct, lastKnown, estimate }) {
    const notes = [lastKnown ? SEDEM_TEXTS.lastKnown : '', estimate ? SEDEM_TEXTS.typical : ''].filter(Boolean);
    return {
        kwh: `${SEDEM_TEXTS.weekTitle} ${estimate ? '~' : ''}${fmtSum(kwh, 0)} kWh`,
        text: ['', `slnko pokryje ${pct}\u00a0%`, ...notes].join(' · '),
    };
}

export const teplotyText = (tmin, tmax) => (tmin === null || tmax === null ? '' : `${stupne(tmin)} až ${stupne(tmax)}`);

export function sedemGuessText(kwp, voice = 'drzy') {
    if (polite(voice))
        return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od vašich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
    return `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od tvojich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(kwp)}.`;
}

export function sedemWindowsText(windows) {
    if (!windows.length) return 'na veľké spotrebiče slnko nestačí';
    return `na veľké spotrebiče slnko stačí od ${windows.map((w) => `${hm(w.from)} do ${endHm(w.to)}`).join(' a od ')}`;
}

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

const ZDROJ_VECI = { slnko: 'zo slnka', cast: 'časť zo slnka', lacna: 'lacná sieť', siet: 'sieť', draha: 'drahá sieť' };

export function detailPodnadpis({ word, tmin, tmax, mm, sneh }) {
    const zrazky = sneh ? 'sneh' : mm >= DETAIL_DNA.dazdTextMm ? `dážď ${Math.max(1, Math.round(mm))} mm` : '';
    return [word ?? '', teplotyText(tmin, tmax), zrazky].filter(Boolean).join(' · ');
}

export function detailVeta({ slnko, spolu }) {
    const pct = spolu > 0 ? Math.round((slnko / spolu) * 100) : 0;
    return `Slnko pokryje ${pct} % dňa, asi ${Math.round(slnko)} z ${Math.round(spolu)} kWh.`;
}

export function detailNabehlo(done, predpoved) {
    return `Už nabehlo ${fmt1(done)} kWh, predpoveď na celý deň je ${fmt1(predpoved)}.`;
}

export function detailVon(kwh, { dnes = false, cele = false } = {}) {
    if (kwh < DETAIL_DNA.vonMinKwh) return 'Do siete nepôjde takmer nič.';
    return `Do siete ${dnes ? 'dnes pôjde spolu' : 'pôjde'} asi ${cele ? fmtSum(Math.round(kwh), 0) : fmt1(kwh)} kWh.`;
}

export function detailOdcitanie({ hod, vyroba, spotreba, slnko }) {
    const von = vyroba - slnko;
    const dnu = spotreba - slnko;
    const siet = von > dnu ? `do siete ${fmt1(von)}` : `zo siete ${fmt1(dnu)}`;
    return { nadpis: `${hod} – ${hod + 1} h`, text: `slnko ${fmt1(vyroba)} · dom ${fmt1(spotreba)} · ${siet} kW` };
}

export function detailKedyText(k) {
    if (k.stav === 'nie') return 'tento týždeň nie';
    if (k.od === null) return 'kedykoľvek · sieť';
    const zdroj = k.zdroj ? ZDROJ_VECI[k.zdroj] : '';
    if (k.stav === 'bezi') return [`beží od ${hm(k.od)}`, zdroj].filter(Boolean).join(' · ');
    const cas = k.den ? `${k.den} ${hm(k.od)}` : `${hm(k.od)} – ${endHm(k.do ?? k.od)}`;
    return [cas, k.stav === 'dobehol' ? 'dobehlo' : zdroj].filter(Boolean).join(' · ');
}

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

export function sedemRangeText(first, last) {
    return `${weekDateLabel(first)} – ${weekDateLabel(last)}`;
}

export const tyzdenVeta = ({ pct, slnko, spolu }) =>
    `Slnko pokryje ${pct}\u00a0% týždňa, asi ${fmtSum(slnko, 0)} z ${fmtSum(spolu, 0)}\u00a0kWh.`;

export const mapaOdcitanie = ({ meno, hod, kwh }) => ({ nadpis: `${meno} ${hod} – ${hod + 1} h`, text: `· výroba ${fmt1(kwh)} kWh` });

export function mapaPopis(dni) {
    const den = ( d) =>
        `${d.meno} ${d.kwh >= 0.05 ? `najviac ${fmt1(d.kwh)} kWh ${d.hod} – ${d.hod + 1} h` : 'takmer nič'}, dom zo slnka ${d.pct} %`;
    return `Výroba po hodinách. ${dni.map(den).join('. ')}.`;
}

export function sedemTexts(voice = 'drzy') {
    return polite(voice) ? SEDEM_TEXTS_SLUSNE : SEDEM_TEXTS;
}
