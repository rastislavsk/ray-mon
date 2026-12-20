import { HISTORIA, HOUSE_BASE_KW, UCENIE, UCENIE_KLIMA } from './config.js';
import { fmt1 } from './format.js';
import { dniSlovo } from './messages-zaklad.js';
import { klimaNestaci, klimaWh, potrebaBojlera } from './ucenie.js';

const dni = (n) => `${n} ${n === 0 ? 'dní' : dniSlovo(n)}`;
const stupne = (t) => (Number.isInteger(t) ? `${t}` : fmt1(t));
const minus = (t) => `${t < 0 ? '−' : ''}${stupne(Math.abs(t))}`;
const percento = (d) => `${d < 0 ? '−' : '+'}${Math.abs(Math.round(d * 100))} %`;

export const UCENIE_TEXTS = {
    nazov: 'Učenie z histórie',
    dni,
    zDni: ( n) => `${n} z ${dni(UCENIE.minDni)}`,
    zostava: ( n) => `ešte ${dni(n)}`,
    zatial: `Appka si pamätá, ako dni naozaj dopadli. Od ${UCENIE.minDni} dní začne podľa toho opravovať predpoveď a plán.`,
    strecha: 'Strecha oproti predpovedi',
    strechaPopis:
        'Oprava predpovede po hodinách od 7:00 do 17:00 za jasna, polojasna a zamračena: nad čiarou strecha dáva viac, pod ňou menej.',
    strechaVeta:
        'Prerušovaná čiara je predpoveď: nad ňou strecha dáva viac, ako sľúbila, pod ňou menej. O toľko appka predpoveď posunie. ' +
        `Hodina má bod, keď je na ňu aspoň ${dni(UCENIE.minDni)}.`,
    triedy: ['Jasno', 'Polojasno', 'Zamračené'],
    triedaMalo: ( t) => `${t} – málo dní`,
    dom: 'Spotreba domu samého · pracovný deň',
    domPopis: 'Spotreba domu bez spotrebičov po hodinách v pracovný deň.',
    domVeta:
        'Bez bojlera, klímy, nabíjania auta a spotrebičov, o ktorých appka vie, že bežali. Plán dňa im dáva len slnko nad krivkou. ' +
        `Prerušovaná čiara je ${fmt1(HOUSE_BASE_KW)} kW, s ktorými appka ráta bez učenia.`,
    domMax: ( kw,  hod) => `${kw} kW o ${hod}:00`,
    klima: 'Klíma za deň podľa teploty vonku',
    klimaPopis: 'Energia klímy za deň podľa priemernej teploty vonku: bodky sú dni, čiara je to, s čím appka ráta.',
    klimaVeta: ( zaklad,  chladi,  nestaci = null) =>
        `Každá bodka je jeden deň, čiara je to, s čím appka ráta. Nad ${stupne(zaklad)} °C klíma nekúri` +
        (chladi ? `, nad ${UCENIE_KLIMA.chladOd} °C chladí.` : ', v lete pribudne chladenie.') +
        (nestaci === null ? '' : ` Pod ${minus(nestaci)}\u00a0°C klíma nestačí.`),
    klimaBod: ( t,  kwh) => `pri ${stupne(t)} °C ${kwh} kWh`,
    stupne: ( t) => `${t}`,
    stupneKoniec: ( t) => `${t} °C`,
    hodiny: ( h) => `${h}`,
    hodinyKoniec: ( h) => `${h} h`,
    suhrn: {
        veta: ( n,  bojler,  klima = false) => {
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
        klima: ( t) => `Klíma, vonku ${t} °C`,
        bojler: 'Bojler',
        pasmo: ( p) => `Bojler, vonku ${p}`,
        pasma: ['pod 5 °C', '5 – 15 °C', 'nad 15 °C'],
        maloDni: 'málo dní',
        nula: '0 %',
        kwh: ( kwh) => `${fmt1(kwh)} kWh`,
        poznStrecha: 'Strecha: o koľko dá za deň viac či menej, ako sľúbila predpoveď.',
        poznKlima: 'Klíma: koľko spotrebuje za deň pri tejto priemernej teplote vonku.',
        poznBojler: ( hranica) =>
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
        text: ( n,  spolocne) =>
            `${n ? `Appka prestane rátať s tým, čo sa naučila za ${dni(n)}, a začne sa` : 'Appka sa začne'} učiť od dneška` +
            `${spolocne ? ' – na všetkých telefónoch domácnosti' : ''}. ` +
            `Prvých ${dni(UCENIE.minDni)} bude rátať ako na začiatku, bez opravy. Vrátiť sa to nedá.`,
        ok: 'Začať odznova',
        cancel: 'Nechať tak',
    },
};

const VAHA_HODINY = Array.from({ length: 24 }, (_, h) => Math.max(0, Math.sin((Math.PI * (h + 0.5 - 5)) / 15)));

const HODINY = Array.from({ length: 11 }, (_, i) => 7 + i);
export const UCENIE_GRAF = { w: 260, h: 94, hore: 18, spodok: 74, os: 91 };
const G = UCENIE_GRAF;
export const STRECHA_GRAF = { w: 260, h: 112, stred: 50, mierka: 76, popis: 34, od: 40, po: 256, x0: 44, x1: 248, os: 108 };
const S = STRECHA_GRAF;

export function ucenieSekcia({ ucenie, doma, spolocne, hranica }) {
    const T = UCENIE_TEXTS;
    const n = ucenie?.dni ?? 0;
    const naucene = n >= UCENIE.minDni;
    const klima = doma.includes('klima') ? klimaModelu(ucenie) : null;
    return {
        nazov: T.nazov,
        dni: naucene ? T.dni(n) : T.zDni(n),
        postup: naucene ? null : { dieliky: Array.from({ length: UCENIE.minDni }, (_, i) => i < n), text: T.zostava(UCENIE.minDni - n) },
        zatial: naucene ? '' : T.zatial,
        suhrn: ucenie && naucene ? suhrnUcenia(ucenie, doma.includes('bojler'), hranica, klima) : null,
        grafy: ucenie && naucene ? grafyUcenia(ucenie, klima) : null,
        ako: { ...T.ako, pouzitie: spolocne ? `${T.ako.pouzitie} ${T.ako.spolocne}` : T.ako.pouzitie },
        odznova: T.odznova,
        okno: { ask: T.okno.ask, text: T.okno.text(n, spolocne), ok: T.okno.ok, cancel: T.okno.cancel },
    };
}

const klimaModelu = (u) => u?.klima ?? null;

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

const r1 = (x) => Math.round(x * 10) / 10;

function grafStrechy(oprava) {
    const T = UCENIE_TEXTS;
    const y = ( v) => r1(S.stred - (v - 1) * S.mierka);
    const x = ( i) => r1(S.x0 + (i / (HODINY.length - 1)) * (S.x1 - S.x0));
    const krivky = oprava.map((o, k) => {
         const useky = [];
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

function grafDomu(dom) {
    const max = Math.max(...dom, HOUSE_BASE_KW, 0.5);
    const y = ( kw) => Math.round(G.spodok - (kw / max) * (G.spodok - G.hore));
    const x = ( hod) => Math.round((hod / 23) * G.w);
    const body = dom.map((kw, hod) => `${x(hod)},${y(kw)}`).join(' ');
    const hod = dom.indexOf(Math.max(...dom));
    return {
        body,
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

const KLIMA_OS = UCENIE_KLIMA.os;
const KLIMA_KROK = 0.5;

function grafKlimy(k) {
    const kwh = ( t) => klimaWh(k, t) / 1000;
    const teploty = Array.from(
        { length: Math.round((KLIMA_OS[1] - KLIMA_OS[0]) / KLIMA_KROK) + 1 },
        (_, i) => KLIMA_OS[0] + i * KLIMA_KROK,
    );
    const max = Math.max(1, ...teploty.map(kwh), ...k.body.map(([, e]) => e));
    const tx = ( t) =>
        Math.round(((Math.min(KLIMA_OS[1], Math.max(KLIMA_OS[0], t)) - KLIMA_OS[0]) / (KLIMA_OS[1] - KLIMA_OS[0])) * G.w);
    const ky = ( e) => Math.round(G.spodok - (Math.min(e, max) / max) * (G.spodok - G.hore));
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

function suhrnUcenia(n, bojler, hranica, klima) {
    const T = UCENIE_TEXTS.suhrn;
    const strecha = n.oprava.map(( o, i) => {
        if (o.every((x) => x === 1)) return { nazov: T.triedy[i], bez: T.nula, naucene: T.maloDni, tone: null };
        const vaha = VAHA_HODINY.reduce((a, w) => a + w, 0);
        const d = VAHA_HODINY.reduce((a, w, h) => a + w * o[h], 0) / vaha - 1;
        const nula = Math.round(d * 100) === 0;
        return {
            nazov: T.triedy[i],
            bez: T.nula,
            naucene: nula ? T.nula : percento(d),
            tone: nula ? null : d > 0 ?  ('viac') :  ('menej'),
        };
    });
    const bezDom = T.kwh(HOUSE_BASE_KW * 24);
    const sucet = ( kw) => T.kwh(kw.reduce((a, x) => a + x, 0));
    const bezBojler = T.kwh(potrebaBojlera(null, null) / 1000);
    const pasma = n.bojler.pasma.flatMap((wh, i) =>
        wh === null ? [] : [{ nazov: T.pasmo(T.pasma[i]), bez: bezBojler, naucene: T.kwh(wh / 1000), tone: null }],
    );
    const vsetky = n.bojler.vsetky;
    const bojlerRiadky = pasma.length
        ? pasma
        : [{ nazov: T.bojler, bez: bezBojler, naucene: vsetky === null ? T.maloDni : T.kwh(vsetky / 1000), tone: null }];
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
