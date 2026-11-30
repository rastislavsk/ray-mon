// Nastavenie › Učenie z histórie (docs/navrhy/plan-dna-ucenie.html, variant B; vysvetlenie a potvrdenie
// docs/navrhy/nastavenie-ucenie-vysvetlenie.html, P1 + V2 + D, 30. 11. 2026): z koľkých dní sa appka učí, čo sa naučila -
// strecha oproti predpovedi za jasna a spotreba domu v pracovný deň ako malé grafy s osami a porovnaním s tým, s čím appka
// ráta bez učenia, potreba bojlera -, zbalené „Ako sa appka učí“ a „Začať odznova“ s potvrdením. Čistá funkcia nad modelom
// učenia (shared/ucenie.js); kreslí web/render/nastavenie.js.

import { HISTORIA, HOUSE_BASE_KW, UCENIE } from './config.js';
import { fmt1 } from './format.js';
import { dniSlovo } from './messages-zaklad.js';
import { potrebaBojlera } from './ucenie.js';

/** @typedef {import('./ucenie.js').Naucene} Naucene */

/** Počet s tvarom slova deň; dniSlovo je pre 1 a viac dní, nula je „0 dní“. @param {number} n */
const dni = (n) => `${n} ${n === 0 ? 'dní' : dniSlovo(n)}`;
/** Percento so znamienkom: „+12 %“, „−20 %“. @param {number} d rozdiel od 1 */
const percento = (d) => `${d < 0 ? '−' : '+'}${Math.abs(Math.round(d * 100))} %`;

/** Texty sekcie. */
export const UCENIE_TEXTS = {
    nazov: 'Učenie z histórie',
    dni,
    /** Podnadpis, kým sa appka ešte neučí (D): „3 z 5 dní“. */
    zDni: (/** @type {number} */ n) => `${n} z ${dni(UCENIE.minDni)}`,
    zostava: (/** @type {number} */ n) => `ešte ${dni(n)}`,
    zatial: `Appka si pamätá, ako dni naozaj dopadli. Od ${UCENIE.minDni} dní začne podľa toho opravovať predpoveď a plán.`,
    strecha: 'Strecha oproti predpovedi, keď je jasno',
    strechaPopis: 'Oprava predpovede za jasna po hodinách od 7:00 do 17:00: nad čiarou strecha dáva viac, pod ňou menej.',
    strechaVeta: 'Čiara je predpoveď: nad ňou strecha dáva viac, ako sľúbila, pod ňou menej. O toľko appka predpoveď posunie.',
    dom: 'Spotreba domu samého · pracovný deň',
    domPopis: 'Spotreba domu bez spotrebičov po hodinách v pracovný deň.',
    domVeta:
        'Bez bojlera, nabíjania auta a spotrebičov, o ktorých appka vie, že bežali. Plán dňa im dáva len slnko nad krivkou. ' +
        `Prerušovaná čiara je ${fmt1(HOUSE_BASE_KW)} kW, s ktorými appka ráta bez učenia.`,
    domMax: (/** @type {string} */ kw, /** @type {number} */ hod) => `${kw} kW o ${hod}:00`,
    hodiny: (/** @type {number} */ h) => `${h}`,
    hodinyKoniec: (/** @type {number} */ h) => `${h} h`,
    bojlerNic: `Bojler: zatiaľ ráta s ${fmt1(potrebaBojlera(null, null) / 1000)} kWh za deň.`,
    bojler: (/** @type {string[]} */ casti) =>
        `Bojler za deň: ${casti.join(' · ')} (pred učením ${fmt1(potrebaBojlera(null, null) / 1000)})`,
    pasma: ['pod 5 °C', '5 – 15 °C', 'nad 15 °C'],
    kwh: (/** @type {number} */ wh) => `~${fmt1(wh / 1000)} kWh`,
    ako: {
        nadpis: 'Ako sa appka učí',
        kroky: [
            'Ráno si uloží predpoveď dňa.',
            'Cez deň ukladá výrobu a spotrebu domu po hodinách.',
            'Hotový deň porovná s predpoveďou, zvlášť za jasna, polojasna a zamračena, a zapíše, koľko bral dom a bojler.',
            `Ráta posledných ${HISTORIA.dni} dní, deň starý ${UCENIE.polcasDni} dní váži polovicu. ` +
                `Hodinu opraví až od ${UCENIE.minDni} dní, najviac o polovicu.`,
        ],
        pouzitie: 'Ráta s tým predpoveď na kartách Teraz a Dnes, Plán dňa, ranné oznámenie, dlaždica Auto a termín bojlera.',
        spolocne: 'Všetky telefóny domácnosti majú to isté učenie.',
        kedy: 'Začni odznova, keď sa doma niečo zmení – nové panely, tieň, iné kúrenie.',
    },
    odznova: 'Začať odznova',
    okno: {
        ask: 'Začať učenie odznova?',
        text: (/** @type {number} */ n, /** @type {boolean} */ spolocne) =>
            `${n ? `Appka prestane rátať s tým, čo sa naučila za ${dni(n)}, a začne sa` : 'Appka sa začne'} učiť od dneška` +
            `${spolocne ? ' – na všetkých telefónoch domácnosti' : ''}. ` +
            `Prvých ${dni(UCENIE.minDni)} bude rátať ako na začiatku, bez opravy. Vrátiť sa to nedá.`,
        ok: 'Začať odznova',
        cancel: 'Nechať tak',
    },
};

/** Hodiny grafu strechy (od 7:00 do 17:00). */
const HODINY = Array.from({ length: 11 }, (_, i) => 7 + i);
/** Rozmery malých grafov vo viewBoxe: kresba po `spodok`, pod ňou hodiny na riadku `os`. */
export const UCENIE_GRAF = { w: 260, h: 94, stred: 40, mierka: 70, hore: 18, spodok: 74, os: 91, kraj: 16 };
const G = UCENIE_GRAF;

/**
 * Sekcia Učenie z histórie (vlastná sekcia karty Nastavenie, docs/navrhy/nastavenie-co-mas-doma.html). Kým sa appka neučí
 * (menej ako UCENIE.minDni dní), sú tam dieliky dní a vysvetlenie. Grafy sú, až keď sa appka z UCENIE.minDni dní naučila.
 * `spolocne`: učenie počíta Worker pre celú domácnosť (Huawei Northbound).
 * @param {{ ucenie: Naucene | null, doma: readonly string[], spolocne: boolean }} state
 */
export function ucenieSekcia({ ucenie, doma, spolocne }) {
    const T = UCENIE_TEXTS;
    const n = ucenie?.dni ?? 0;
    const naucene = n >= UCENIE.minDni;
    return {
        nazov: T.nazov,
        dni: naucene ? T.dni(n) : T.zDni(n),
        // Dieliky dní, kým sa neučí (D).
        postup: naucene ? null : { dieliky: Array.from({ length: UCENIE.minDni }, (_, i) => i < n), text: T.zostava(UCENIE.minDni - n) },
        zatial: naucene ? '' : T.zatial,
        // Grafy až keď je čo ukázať - dovtedy by boli ploché.
        grafy:
            ucenie && naucene
                ? {
                      strecha: { nazov: T.strecha, popis: T.strechaPopis, veta: T.strechaVeta, ...grafStrechy(ucenie.oprava[0]) },
                      dom: { nazov: T.dom, popis: T.domPopis, veta: T.domVeta, ...grafDomu(ucenie.dom.prac) },
                  }
                : null,
        bojler: doma.includes('bojler') ? bojlerText(ucenie) : '',
        ako: { ...T.ako, pouzitie: spolocne ? `${T.ako.pouzitie} ${T.ako.spolocne}` : T.ako.pouzitie },
        odznova: T.odznova,
        okno: { ask: T.okno.ask, text: T.okno.text(n, spolocne), ok: T.okno.ok, cancel: T.okno.cancel },
    };
}

/** Stred popisky v grafe tak, aby text nevyšiel z kresby. @param {number} x */
const vKresbe = (x) => Math.round(Math.max(G.kraj, Math.min(G.w - G.kraj, x)));

/**
 * Stĺpce opravy za jasna: od stredovej čiary (predpoveď) hore (strecha dáva viac, `viac`) či dole, výška podľa rozdielu
 * od 1. Najväčší stĺpec hore a dole má popisku s percentom, pod kresbou sú hodiny 7, 12 a 17.
 * @param {number[]} oprava násobky po hodinách
 */
function grafStrechy(oprava) {
    const sirka = G.w / HODINY.length;
    const stlpce = HODINY.map((hod, i) => {
        const d = Math.max(-0.5, Math.min(0.5, oprava[hod] - 1));
        const h = Math.round(Math.abs(d) * G.mierka * 10) / 10;
        return { x: Math.round(i * sirka + 2), w: Math.round(sirka - 4), y: d >= 0 ? G.stred - h : G.stred, h, viac: d >= 0, hod, d };
    });
    /** Popiska najväčšieho stĺpca jedným smerom, keď je rozdiel aspoň 1 %. @param {1 | -1} smer */
    const popiska = (smer) => {
        const c = stlpce.reduce((a, b) => (b.d * smer > a.d * smer ? b : a));
        if (c.d * smer < 0.01) return null;
        const y = smer > 0 ? Math.max(G.hore - 8, c.y - 4) : Math.min(G.spodok + 9, c.y + c.h + 11);
        return { x: vKresbe(c.x + c.w / 2), y: Math.round(y), t: percento(c.d) };
    };
    const os = [0, 5, 10].map((i, k) => ({
        x: vKresbe(stlpce[i].x + stlpce[i].w / 2),
        t: k === 2 ? UCENIE_TEXTS.hodinyKoniec(HODINY[i]) : UCENIE_TEXTS.hodiny(HODINY[i]),
    }));
    return {
        stlpce: stlpce.map(({ d: _d, ...c }) => c),
        popisky: [popiska(1), popiska(-1)].flatMap((p) => (p ? [p] : [])),
        os,
    };
}

/**
 * Krivka spotreby domu po hodinách (body čiary vo viewBoxe), výška prerušovanej čiary, s čím appka ráta bez učenia
 * (HOUSE_BASE_KW), popiska najvyššej hodiny a hodiny 0, 6, 12, 18 a 24 pod kresbou.
 * @param {number[]} dom kW po hodinách
 */
function grafDomu(dom) {
    const max = Math.max(...dom, HOUSE_BASE_KW, 0.5);
    const y = (/** @type {number} */ kw) => Math.round(G.spodok - (kw / max) * (G.spodok - G.hore));
    const x = (/** @type {number} */ hod) => Math.round((hod / 23) * G.w);
    const body = dom.map((kw, hod) => `${x(hod)},${y(kw)}`).join(' ');
    const hod = dom.indexOf(Math.max(...dom));
    return {
        body,
        // Výška prerušovanej čiary; čo znamená, povie veta pod grafom - popiska v kresbe by sa krížila s krivkou.
        zakladY: y(HOUSE_BASE_KW),
        max: {
            x: Math.round(Math.max(44, Math.min(G.w - 44, x(hod)))),
            y: Math.max(G.hore - 8, y(dom[hod]) - 6),
            t: UCENIE_TEXTS.domMax(fmt1(dom[hod]), hod),
        },
        os: [0, 6, 12, 18, 24].map((h) => ({
            x: Math.round(Math.max(4, Math.min(G.w - 14, (h / 24) * G.w))),
            t: h === 24 ? UCENIE_TEXTS.hodinyKoniec(h) : UCENIE_TEXTS.hodiny(h),
        })),
    };
}

/** Potreba bojlera, ktorú sa appka naučila, po pásmach teploty, inak za všetky dni. @param {Naucene | null} n */
function bojlerText(n) {
    const T = UCENIE_TEXTS;
    if (!n) return T.bojlerNic;
    const casti = n.bojler.pasma.flatMap((wh, i) => (wh === null ? [] : [`${T.pasma[i]} ${T.kwh(wh)}`]));
    if (casti.length) return T.bojler(casti);
    return n.bojler.vsetky === null ? T.bojlerNic : T.bojler([T.kwh(n.bojler.vsetky)]);
}
