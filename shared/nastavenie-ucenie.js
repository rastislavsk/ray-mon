// Nastavenie › Učenie z histórie (docs/navrhy/plan-dna-ucenie.html, variant B; vysvetlenie a potvrdenie
// docs/navrhy/nastavenie-ucenie-vysvetlenie.html, P1 + V2 + D, 30. 11. 2026): z koľkých dní sa appka učí, čo sa naučila -
// strecha oproti predpovedi, krivka pre každú oblačnosť (docs/navrhy/nastavenie-ucenie-tri-krivky.html, 16. 12. 2026), a spotreba domu v pracovný deň ako malé grafy s osami a porovnaním s tým, s čím appka
// ráta bez učenia -, zbalené „Ako sa appka učí“ a „Začať odznova“ s potvrdením. Nad grafmi je súhrn
// (docs/navrhy/nastavenie-ucenie-suhrn.html, S2 + S3 + B1, 30. 11. 2026): veta a tabuľka „bez učenia → naučené“ - strecha
// po triedach oblačnosti, dom za deň, bojler po pásmach teploty vonku. Klimatizácia (docs/navrhy/ucenie-klima.html, N2,
// 10. 12. 2026) má riadky pri UCENIE_KLIMA.riadky °C a graf energie za deň podľa teploty vonku. Čistá funkcia nad modelom
// učenia (shared/ucenie.js); kreslí web/render/nastavenie.js.

import { HISTORIA, HOUSE_BASE_KW, UCENIE, UCENIE_KLIMA } from './config.js';
import { fmt1 } from './format.js';
import { dniSlovo } from './messages-zaklad.js';
import { klimaNestaci, klimaWh, potrebaBojlera } from './ucenie.js';

/** @typedef {import('./ucenie.js').Naucene} Naucene */

/** Počet s tvarom slova deň; dniSlovo je pre 1 a viac dní, nula je „0 dní“. @param {number} n */
const dni = (n) => `${n} ${n === 0 ? 'dní' : dniSlovo(n)}`;
/** Stupne bez zbytočnej desatiny: „18“, „17,5“. @param {number} t */
const stupne = (t) => (Number.isInteger(t) ? `${t}` : fmt1(t));
/** Stupne s naozajstným mínusom: „−6“, „17,5“. @param {number} t */
const minus = (t) => `${t < 0 ? '−' : ''}${stupne(Math.abs(t))}`;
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
    strecha: 'Strecha oproti predpovedi',
    strechaPopis:
        'Oprava predpovede po hodinách od 7:00 do 17:00 za jasna, polojasna a zamračena: nad čiarou strecha dáva viac, pod ňou menej.',
    strechaVeta:
        'Prerušovaná čiara je predpoveď: nad ňou strecha dáva viac, ako sľúbila, pod ňou menej. O toľko appka predpoveď posunie. ' +
        `Hodina má bod, keď je na ňu aspoň ${dni(UCENIE.minDni)}.`,
    triedy: ['Jasno', 'Polojasno', 'Zamračené'],
    triedaMalo: (/** @type {string} */ t) => `${t} – málo dní`,
    dom: 'Spotreba domu samého · pracovný deň',
    domPopis: 'Spotreba domu bez spotrebičov po hodinách v pracovný deň.',
    domVeta:
        'Bez bojlera, klímy, nabíjania auta a spotrebičov, o ktorých appka vie, že bežali. Plán dňa im dáva len slnko nad krivkou. ' +
        `Prerušovaná čiara je ${fmt1(HOUSE_BASE_KW)} kW, s ktorými appka ráta bez učenia.`,
    domMax: (/** @type {string} */ kw, /** @type {number} */ hod) => `${kw} kW o ${hod}:00`,
    klima: 'Klíma za deň podľa teploty vonku',
    klimaPopis: 'Energia klímy za deň podľa priemernej teploty vonku: bodky sú dni, čiara je to, s čím appka ráta.',
    klimaVeta: (/** @type {number} */ zaklad, /** @type {boolean} */ chladi, /** @type {number | null} */ nestaci = null) =>
        `Každá bodka je jeden deň, čiara je to, s čím appka ráta. Nad ${stupne(zaklad)} °C klíma nekúri` +
        (chladi ? `, nad ${UCENIE_KLIMA.chladOd} °C chladí.` : ', v lete pribudne chladenie.') +
        // Číslo a °C sa nezalomia od seba.
        (nestaci === null ? '' : ` Pod ${minus(nestaci)}\u00a0°C klíma nestačí.`),
    klimaBod: (/** @type {number} */ t, /** @type {string} */ kwh) => `pri ${stupne(t)} °C ${kwh} kWh`,
    stupne: (/** @type {number} */ t) => `${t}`,
    stupneKoniec: (/** @type {number} */ t) => `${t} °C`,
    hodiny: (/** @type {number} */ h) => `${h}`,
    hodinyKoniec: (/** @type {number} */ h) => `${h} h`,
    suhrn: {
        veta: (/** @type {number} */ n, /** @type {boolean} */ bojler, /** @type {boolean} */ klima = false) => {
            const casti = [
                'o koľko sa strecha líši od predpovede',
                'koľko berie dom sám',
                ...(klima ? ['koľko kúri klíma'] : []),
                ...(bojler ? ['koľko energie za deň potrebuje bojler'] : []),
            ];
            return `Za ${dni(n)} sa appka naučila, ${casti.slice(0, -1).join(', ')} a ${casti.at(-1)}. S týmito číslami ráta predpoveď aj Plán dňa.`;
        },
        bez: 'bez učenia',
        naucene: 'naučené',
        triedy: ['Strecha, jasno', 'Strecha, polojasno', 'Strecha, zamračené'],
        domPrac: 'Dom, pracovný deň',
        domVik: 'Dom, víkend',
        klima: (/** @type {number} */ t) => `Klíma, vonku ${t} °C`,
        bojler: 'Bojler',
        pasmo: (/** @type {string} */ p) => `Bojler, vonku ${p}`,
        pasma: ['pod 5 °C', '5 – 15 °C', 'nad 15 °C'],
        maloDni: 'málo dní',
        nula: '0 %',
        kwh: (/** @type {number} */ kwh) => `${fmt1(kwh)} kWh`,
        poznStrecha: 'Strecha: o koľko dá za deň viac či menej, ako sľúbila predpoveď.',
        poznKlima: 'Klíma: koľko spotrebuje za deň pri tejto priemernej teplote vonku.',
        // B1: kam bojler hreje, berie sa z Nastavenia (Hriať do); bez hranice po termostat.
        poznBojler: (/** @type {number | null} */ hranica) =>
            `Bojler: koľko energie za deň spotrebuje, aby bola voda nahriata ${hranica === null ? 'po termostat' : `do ${hranica} °C`}, ` +
            'podľa priemernej teploty vonku v ten deň.',
    },
    ako: {
        nadpis: 'Ako sa appka učí',
        kroky: [
            'Ráno si uloží predpoveď dňa.',
            'Cez deň ukladá výrobu a spotrebu domu po hodinách.',
            'Hotový deň porovná s predpoveďou, zvlášť za jasna, polojasna a zamračena, a zapíše, koľko bral dom, klíma a bojler.',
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

/**
 * Váha hodiny pri priemere opravy strechy za deň: koľko hodina vyrobí v typický jasný deň (sínus od 5:00 do 20:00),
 * poludnie váži viac ako ráno. Ten istý pre každý deň - súhrn nemá závisieť od dátumu.
 */
const VAHA_HODINY = Array.from({ length: 24 }, (_, h) => Math.max(0, Math.sin((Math.PI * (h + 0.5 - 5)) / 15)));

/** Hodiny grafu strechy (od 7:00 do 17:00). */
const HODINY = Array.from({ length: 11 }, (_, i) => 7 + i);
/** Rozmery malých grafov vo viewBoxe: kresba po `spodok`, pod ňou hodiny na riadku `os`. */
export const UCENIE_GRAF = { w: 260, h: 94, hore: 18, spodok: 74, os: 91 };
const G = UCENIE_GRAF;
/**
 * Graf strechy vo viewBoxe: čiara predpovede vo výške `stred`, násobok o 1 väčší je o `mierka` vyššie, popisky percent
 * končia na `popis`, čiary idú od `od` po `po`, hodiny od `x0` po `x1` a ich popisky sú na riadku `os`.
 */
export const STRECHA_GRAF = { w: 260, h: 112, stred: 50, mierka: 76, popis: 34, od: 40, po: 256, x0: 44, x1: 248, os: 108 };
const S = STRECHA_GRAF;

/**
 * Sekcia Učenie z histórie (vlastná sekcia karty Nastavenie, docs/navrhy/nastavenie-co-mas-doma.html). Kým sa appka neučí
 * (menej ako UCENIE.minDni dní), sú tam dieliky dní a vysvetlenie. Grafy sú, až keď sa appka z UCENIE.minDni dní naučila.
 * `spolocne`: učenie počíta Worker pre celú domácnosť (Huawei Northbound), `hranica`: Hriať do z Nastavenia (°C), bez nej null.
 * @param {{ ucenie: Naucene | null, doma: readonly string[], spolocne: boolean, hranica: number | null }} state
 */
export function ucenieSekcia({ ucenie, doma, spolocne, hranica }) {
    const T = UCENIE_TEXTS;
    const n = ucenie?.dni ?? 0;
    const naucene = n >= UCENIE.minDni;
    // Klíma len keď je doma a appka ju má naučenú (docs/navrhy/ucenie-klima.html, N2).
    const klima = doma.includes('klima') ? klimaModelu(ucenie) : null;
    return {
        nazov: T.nazov,
        dni: naucene ? T.dni(n) : T.zDni(n),
        // Dieliky dní, kým sa neučí (D).
        postup: naucene ? null : { dieliky: Array.from({ length: UCENIE.minDni }, (_, i) => i < n), text: T.zostava(UCENIE.minDni - n) },
        zatial: naucene ? '' : T.zatial,
        suhrn: ucenie && naucene ? suhrnUcenia(ucenie, doma.includes('bojler'), hranica, klima) : null,
        // Grafy až keď je čo ukázať - dovtedy by boli ploché.
        grafy: ucenie && naucene ? grafyUcenia(ucenie, klima) : null,
        ako: { ...T.ako, pouzitie: spolocne ? `${T.ako.pouzitie} ${T.ako.spolocne}` : T.ako.pouzitie },
        odznova: T.odznova,
        okno: { ask: T.okno.ask, text: T.okno.text(n, spolocne), ok: T.okno.ok, cancel: T.okno.cancel },
    };
}

/** Naučená klíma z modelu (od staršieho Workera chýba). @param {Naucene | null} u */
const klimaModelu = (u) => u?.klima ?? null;

/**
 * Grafy sekcie: strecha za každej oblačnosti, dom v pracovný deň a klíma, keď je doma naučená.
 * @param {Naucene} ucenie @param {import('./ucenie.js').NaucenaKlima | null} klima
 */
function grafyUcenia(ucenie, klima) {
    const T = UCENIE_TEXTS;
    return {
        strecha: { nazov: T.strecha, popis: T.strechaPopis, veta: T.strechaVeta, ...grafStrechy(ucenie.oprava) },
        dom: { nazov: T.dom, popis: T.domPopis, veta: T.domVeta, ...grafDomu(ucenie.dom.prac) },
        klima: klima
            ? {
                  nazov: T.klima,
                  popis: T.klimaPopis,
                  veta: T.klimaVeta(klima.zaklad, klima.b > 0, klimaNestaci(klima)),
                  ...grafKlimy(klima),
              }
            : null,
    };
}

/** Na desatinu - súradnice v SVG. @param {number} x */
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * Krivky opravy predpovede pre jasno, polojasno a zamračené (poradie tried modelu, `k` je trieda). Hodina s násobkom presne
 * 1 nie je naučená - krivka sa tam preruší (`useky`), trieda bez jedinej naučenej hodiny má v legende „málo dní“ (`malo`),
 * rovnako ako v tabuľke súhrnu. Čiary sú na krajoch opravy (UCENIE.oprava) a na predpovedi (`zaklad`).
 * @param {number[][]} oprava násobky po triedach a hodinách
 */
function grafStrechy(oprava) {
    const T = UCENIE_TEXTS;
    const y = (/** @type {number} */ v) => r1(S.stred - (v - 1) * S.mierka);
    const x = (/** @type {number} */ i) => r1(S.x0 + (i / (HODINY.length - 1)) * (S.x1 - S.x0));
    const krivky = oprava.map((o, k) => {
        /** @type {Array<Array<{ x: number, y: number }>>} */ const useky = [];
        HODINY.forEach((hod, i) => {
            if (o[hod] === 1) return;
            if (i === 0 || o[HODINY[i - 1]] === 1) useky.push([]);
            useky[useky.length - 1].push({ x: x(i), y: y(o[hod]) });
        });
        const malo = o.every((v) => v === 1);
        return { k, useky, malo, nazov: malo ? T.triedaMalo(T.triedy[k]) : T.triedy[k] };
    });
    return {
        krivky,
        ciary: [UCENIE.oprava[1], 1, UCENIE.oprava[0]].map((v) => ({
            y: y(v),
            t: v === 1 ? T.suhrn.nula : percento(v - 1),
            zaklad: v === 1,
        })),
        os: [0, 5, 10].map((i, n) => ({ x: x(i), t: n === 2 ? T.hodinyKoniec(HODINY[i]) : T.hodiny(HODINY[i]) })),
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

/** Rozsah teploty v grafe klímy (°C) a krok bodov krivky. */
const KLIMA_OS = UCENIE_KLIMA.os;
const KLIMA_KROK = 0.5;

/**
 * Graf klímy (N2): bodka za každý deň (teplota, kWh), krivka - s čím appka ráta pri stálej teplote, s poklesom COP pri
 * 0 °C a stropom - po KLIMA_KROK °C od -10 do 25 °C, zvislá čiara pri teplote, pod ktorou klíma nestačí (S3, inak null),
 * značka a popiska pri 0 °C a teploty -10, 0, 10 a 20 °C pod kresbou.
 * @param {import('./ucenie.js').NaucenaKlima} k
 */
function grafKlimy(k) {
    const kwh = (/** @type {number} */ t) => klimaWh(k, t) / 1000;
    const teploty = Array.from(
        { length: Math.round((KLIMA_OS[1] - KLIMA_OS[0]) / KLIMA_KROK) + 1 },
        (_, i) => KLIMA_OS[0] + i * KLIMA_KROK,
    );
    const max = Math.max(1, ...teploty.map(kwh), ...k.body.map(([, e]) => e));
    const tx = (/** @type {number} */ t) =>
        Math.round(((Math.min(KLIMA_OS[1], Math.max(KLIMA_OS[0], t)) - KLIMA_OS[0]) / (KLIMA_OS[1] - KLIMA_OS[0])) * G.w);
    const ky = (/** @type {number} */ e) => Math.round(G.spodok - (Math.min(e, max) / max) * (G.spodok - G.hore));
    const ciara = teploty.map((t) => `${tx(t)},${ky(kwh(t))}`).join(' ');
    const t0 = UCENIE_KLIMA.riadky[0];
    const nestaci = klimaNestaci(k);
    return {
        body: k.body.map(([t, e]) => ({ x: tx(t), y: ky(e) })),
        ciara,
        strop: nestaci === null ? null : { x: tx(nestaci) },
        znacka: { x: tx(t0), y: ky(kwh(t0)) },
        popiska: {
            x: Math.max(48, Math.min(G.w - 48, tx(t0) + 40)),
            y: Math.max(G.hore - 8, ky(kwh(t0)) - 10),
            t: UCENIE_TEXTS.klimaBod(t0, fmt1(kwh(t0))),
        },
        os: [-10, 0, 10, 20].map((t) => ({
            x: Math.max(8, Math.min(G.w - 16, tx(t))),
            t: t === 20 ? UCENIE_TEXTS.stupneKoniec(t) : UCENIE_TEXTS.stupne(t),
        })),
    };
}

/**
 * Súhrn nad grafmi (S2 + S3 + B1): veta, riadky „bez učenia → naučené“ a poznámka. `tone` je smer rozdielu strechy
 * (viac / menej, farbu má ako stĺpce grafu), inak null.
 * @param {Naucene} n @param {boolean} bojler je bojler doma @param {number | null} hranica
 * @param {import('./ucenie.js').NaucenaKlima | null} klima naučená klíma, keď je doma
 */
function suhrnUcenia(n, bojler, hranica, klima) {
    const T = UCENIE_TEXTS.suhrn;
    /** @typedef {{ nazov: string, bez: string, naucene: string, tone: 'viac' | 'menej' | null }} Riadok */
    /** @type {Riadok[]} */
    const strecha = n.oprava.map((/** @type {number[]} */ o, i) => {
        // Trieda, v ktorej nie je ani jedna naučená hodina (všade 1 - bez opravy), má málo dní.
        if (o.every((x) => x === 1)) return { nazov: T.triedy[i], bez: T.nula, naucene: T.maloDni, tone: null };
        const vaha = VAHA_HODINY.reduce((a, w) => a + w, 0);
        const d = VAHA_HODINY.reduce((a, w, h) => a + w * o[h], 0) / vaha - 1;
        const nula = Math.round(d * 100) === 0;
        return {
            nazov: T.triedy[i],
            bez: T.nula,
            naucene: nula ? T.nula : percento(d),
            tone: nula ? null : d > 0 ? /** @type {const} */ ('viac') : /** @type {const} */ ('menej'),
        };
    });
    const bezDom = T.kwh(HOUSE_BASE_KW * 24);
    const sucet = (/** @type {number[]} */ kw) => T.kwh(kw.reduce((a, x) => a + x, 0));
    const bezBojler = T.kwh(potrebaBojlera(null, null) / 1000);
    const pasma = n.bojler.pasma.flatMap((wh, i) =>
        wh === null ? [] : [{ nazov: T.pasmo(T.pasma[i]), bez: bezBojler, naucene: T.kwh(wh / 1000), tone: null }],
    );
    const vsetky = n.bojler.vsetky;
    const bojlerRiadky = pasma.length
        ? pasma
        : [{ nazov: T.bojler, bez: bezBojler, naucene: vsetky === null ? T.maloDni : T.kwh(vsetky / 1000), tone: null }];
    /** @type {Riadok[]} */
    const riadky = [
        ...strecha,
        { nazov: T.domPrac, bez: bezDom, naucene: sucet(n.dom.prac), tone: null },
        { nazov: T.domVik, bez: bezDom, naucene: sucet(n.dom.vik), tone: null },
        ...(klima
            ? UCENIE_KLIMA.riadky.map((t) => ({ nazov: T.klima(t), bez: T.kwh(0), naucene: T.kwh(klimaWh(klima, t) / 1000), tone: null }))
            : []),
        ...(bojler ? bojlerRiadky : []),
    ];
    return {
        veta: T.veta(n.dni, bojler, !!klima),
        hlavicka: [T.bez, T.naucene],
        riadky,
        pozn: [T.poznStrecha, ...(klima ? [T.poznKlima] : []), ...(bojler ? [T.poznBojler(hranica)] : [])].join(' '),
    };
}
