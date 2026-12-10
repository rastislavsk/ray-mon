// Karta Teraz a bojler na prebytky (docs/navrhy/bojler-prebytky.html, časť 3): smer toku pod číslom,
// dlaždica Bojler podľa toho, čo hlási zásuvka (variant A, len stav), a panel „Bojler dnes“
// (docs/navrhy/bojler-panel.html, A) s teplotou a behmi na jednej osi, energiou podľa zdroja a behmi. Čisté funkcie - stav dostanú, texty a čísla vrátia.

import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { blokPlanu, doOdberu, menoOdberu, predOdberom } from './bojler-m2.js';
import { dennikPanela } from './bojler-historia.js';
import { bojlerStav, suctyDna } from './bojler.js';
import { krivkaVody, stupne, vodaTeraz } from './bojler-voda.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { male } from './messages-teraz.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { bandAt, bandById, scheduleFor } from './tariff.js';
import { casti, dniPanela, kwhDna, PANEL_TEXTS, spoluKwh } from './teraz-panel.js';
import { teplomerVarovanie } from './teplomer.js';

/** @typedef {import('./bojler.js').BojlerInfo} BojlerInfo */

const MIN = 60 * 1000;

// Pás dňa v paneli: celý deň (os zdieľa s krivkou teploty), popisky každých 6 hodín.
const PAS = { odMin: 0, doMin: MINUTES_PER_DAY, krokMin: 6 * 60 };

export const TERAZ_BOJLER_TEXTS = {
    von: 'do siete',
    dnu: 'zo siete',
    meno: 'Bojler',
    hreje: 'hreje zo slnka',
    hrejeSiet: 'hreje aj zo siete',
    caka: 'nehreje',
    hotovo: 'nahriata',
    /** Voda dosiahla hranicu teploty (docs/navrhy/bojler-hranica.html). */
    hotovoNa: (/** @type {string} */ t) => `nahriata na ${t}`,
    mlci: 'zásuvka mlčí',
    od: 'od',
    zapneOkolo: 'ďalší ohrev okolo',
    /** Čo plán čaká od bojlera (docs/navrhy/plan-dna-zive-data.html): kedy dohreje, alebo že dnes nie. Za stavom v paneli. */
    plan: {
        dohreje: (/** @type {string} */ cas) => `dohreje okolo ${cas}`,
        nedohreje: 'slnko ho dnes asi nedohreje',
    },
    dnesZoSlnka: 'dnes zo slnka',
    o: 'o',
    bezSpojenia: 'skript alebo Wi-Fi',
    hrejeRucne: 'hreje',
    vypnuty: 'vypnutý',
    dnesKwh: (/** @type {string} */ kwh) => `dnes ${kwh} kWh`,
    dnesKwhSlnko: (/** @type {string} */ kwh) => `dnes ${kwh} kWh zo slnka`,
    /** Príkon zásuvky teraz na konci riadku pod nadpisom panelu. */
    kw: (/** @type {number} */ w) => `${fmt1(w / 1000)} kW`,
    detailPod: {
        hreje: 'hreje od',
        caka: 'čaká na prebytok',
        hotovo: 'voda nahriata o',
        hotovoNa: (/** @type {string} */ t) => `voda nahriata na ${t}`,
        mlci: 'zásuvka sa neozýva od',
        vypnuty: 'vypnutý od',
        vypnutyBez: 'vypnutý',
        hrejeBez: 'hreje',
        nic: 'dnes ešte nehrial',
    },
    /**
     * Riadok pod nadpisom: čo bojler robí a prečo (docs/navrhy/bojler-hlasky.html, 9. 12. 2026). Pri ohreve M2 podľa dôvodu
     * rozhodnutia (`m2.dovod`), mlčiaca zásuvka, termostat, hranica a ručný režim vždy.
     */
    stav: {
        plan: (/** @type {string} */ od, /** @type {string | null} */ kedy) => `Hreje od ${od} · najlacnejší čas pred ${kedy ?? 'odberom'}`,
        slnko: (/** @type {string} */ od) => `Hreje zo slnka od ${od}`,
        najnizsia: (/** @type {string} */ od, /** @type {number} */ c) => `Hreje od ${od} · voda klesla pod ${c} °C`,
        navyse: (/** @type {number} */ c) => `Hreje navyše zo slnka, najviac do ${c} °C`,
        dohrev: (/** @type {string | null} */ t) =>
            t ? `Dohrieva po pláne, kým voda nemá ${t}` : 'Dohrieva po pláne, kým voda nie je nahriata',
        dalsi: (/** @type {string} */ c) => `Nehreje · ďalší ohrev o ${c}`,
        nehreje: 'Nehreje',
        dost: (/** @type {string | null} */ kedy) => (kedy ? `Nehreje · teplej vody je dosť do ${kedy}` : 'Nehreje · teplej vody je dosť'),
        bezSlnka: (/** @type {string | null} */ c) =>
            c ? `Nehreje · slnko neprišlo, ohrev presunutý na ${c}` : 'Nehreje · slnko neprišlo',
        draha: (/** @type {string | null} */ c) => (c ? `Nehreje · drahá sieť do ${c}` : 'Nehreje · drahá sieť'),
        hranica: (/** @type {string} */ t) => `Nehreje · voda má ${t}, hranica z Nastavenia`,
        termostat: (/** @type {string} */ c) => `Termostat bojlera (nie appka) vypol o ${c}. Teplotu môžeš upraviť na bojleri.`,
        nic: (/** @type {string | null} */ c) => (c ? `Dnes ešte nehrial · ďalší ohrev o ${c}` : 'Dnes ešte nehrial'),
        mlci: (/** @type {string} */ c) => `Zásuvka sa neozýva od ${c} · nevieme, či hreje`,
        rucneHreje: (/** @type {string | null} */ od) => (od ? `Hreje od ${od} · riadi Shelly` : 'Hreje · riadi Shelly'),
        rucneVyp: (/** @type {string | null} */ od) => (od ? `Vypnutý od ${od} · riadi Shelly` : 'Vypnutý · riadi Shelly'),
    },
    /** Riadok pod energiou: koľkokrát a ako dlho dnes hrial. */
    zapnutyHrial: (/** @type {number} */ n, /** @type {string} */ hrial) => `${n}× zapnutý · hrial ${hrial}`,
    /** Za riadkom pod energiou: včerajšok z histórie. */
    vcera: (/** @type {string} */ kwh) => `včera ${kwh}`,
    teraz: 'teraz',
    rezim: {
        nazov: 'Čo riadi bojler?',
        appka: 'Ray-mon',
        rucne: 'Shelly',
        popisRucne: 'Zapína sa ručne alebo časovačom v appke Shelly. Ray-mon len zapisuje, čo bojler robí.',
        popisAppka: 'Hreje na tvoje zvyčajné odbery čo najlacnejšie: slnko, lacnejšia sieť, čo najneskôr. V drahej sieti zo siete nehreje.',
        chyba: 'Režim sa nepodarilo uložiť, ostal pôvodný.',
        ulozene: (/** @type {boolean} */ rucne) => `Uložené · riadi ${rucne ? 'Shelly' : 'Ray-mon'}`,
        /** Vpravo v zbalenom riadku Nastavenie: kto bojler riadi. */
        riadi: (/** @type {boolean} */ rucne) => `riadi ${rucne ? 'Shelly' : 'Ray-mon'}`,
    },
    /** Termín nahriatia (docs/navrhy/bojler-termin.html): riadok stavu, veta pod teplotou a pre čítačku na dlaždici. */
    termin: {
        hreje: (/** @type {string} */ t) => `hreje, aby stihol ${t}`,
        nestihla: (/** @type {string} */ t) => `nestihla ${t} · hreje`,
        nahriataOkolo: (/** @type {string} */ c) => `nahriata okolo ${c}`,
        nestihne: (/** @type {string} */ t, /** @type {string} */ c) => `${t} nestihne, nahriata okolo ${c}`,
        zoSiete: (/** @type {string} */ od, /** @type {string} */ t) =>
            `keď slnko nepríde, od ${od} hreje aj zo siete. Do ${t} bude nahriata`,
        /** Po termíne už nič nové nezapne (docs/navrhy/bojler-po-termine.html). */
        poTermine: (/** @type {string} */ t) => `po ${t} už dnes nezapne, nahreje zajtra`,
    },
    /** Vypínač oznámení o zapnutí a vypnutí bojlera (docs/navrhy/spotrebic-koniec-opakovanie.html). */
    oznam: {
        termin: (/** @type {string} */ t) => `Oznámiť, keď voda nestihne ${t}`,
        /** Pri „Len učení“ (docs/navrhy/bojler-m2.html) termín nie je - oznámenie povie, keď voda nebude pripravená na odber. */
        odber: 'Oznámiť, keď voda nebude pripravená na odber',
        nazov: 'Oznámiť zapnutie a vypnutie',
        zakazane: 'Oznámenia appka nemá povolené.',
        chyba: 'Nepodarilo sa to uložiť, skús znova.',
    },
    /** Ohrev M2 (docs/navrhy/bojler-m2.html): veľké číslo sú percentá plného bojlera, veta a riadok naučených odberov. */
    m2: {
        pct: (/** @type {number} */ p) => `${p} %`,
        plneho: 'plného bojlera',
        treba: (/** @type {string} */ kedy, /** @type {number} */ p) => `na ${kedy} treba asi ${p} %`,
        zajtra: (/** @type {string} */ kedy, /** @type {number} */ p) => `zajtra ${kedy} treba asi ${p} %`,
        dohreje: (/** @type {string} */ od, /** @type {string} */ doC, /** @type {string} */ zdroj = '') =>
            `Dohreje ${od} – ${doC}${zdroj ? ` ${zdroj}` : ''}.`,
        /** Odkiaľ úsek plánu hreje (docs/navrhy/bojler-hlasky.html, S1). */
        zdroj: { slnko: 'zo slnka', siet: 'v lacnej sieti' },
        nestihne: (/** @type {string} */ kedy, /** @type {number} */ p, /** @type {string} */ doC, /** @type {number} */ bude) =>
            `na ${kedy} treba ${p} %, do ${doC} bude asi ${bude} %. Dnes sa bojler nestihne nahriať na nastavenú teplotu.`,
        dost: 'Vody je dosť, dnes už hriať netreba.',
        termin: (/** @type {string} */ t) => `Do ${t} bude mať voda nastavenú teplotu`,
        uci: (/** @type {number} */ n, /** @type {number} */ z) => `Ešte sa učí tvoje odbery (${n} z ${z} dní), hreje s rezervou.`,
        kedy: { ráno: 'ráno', 'na obed': 'obed', poobede: 'poobedie', večer: 'večer', 'v noci': 'noc' },
        casto: 'skoro každý deň',
        obcas: 'občas',
        odbery: 'zvyčajné odbery',
    },
    tokNadpis: 'Elektrina teraz',
    tokPod: 'meranie elektromera o',
    panely: 'panely',
    dom: 'dom',
};

/**
 * Riadi zásuvka bojler? Áno, keď sa za posledných BOJLER.riadenyHod hodín ozvala - inak (skript
 * zastavený, zásuvka preč) appka radí s bojlerom ako s každým iným spotrebičom.
 * @param {BojlerInfo | null} b @param {Date} now
 */
export const bojlerRiadeny = (b, now) => !!b && now.getTime() - b.kontaktAt < BOJLER.riadenyHod * 60 * MIN;

/**
 * Smer toku na odbernom mieste vedľa stavu merania (docs/navrhy/teraz-auto-tok.html, T1): šípky od domu
 * k stĺpu (`von`, do siete) alebo od stĺpu k domu (`dnu`, zo siete), koľko kW a to isté slovom pre čítačku.
 * Bez elektromera či pri takmer nule nič.
 * @param {number | null | undefined} sietKw kladné dodávka
 * @returns {{ smer: 'von' | 'dnu', kw: string, slovo: string } | null}
 */
export function tokSiete(sietKw) {
    if (typeof sietKw !== 'number' || Math.abs(sietKw) < 0.05) return null;
    const T = TERAZ_BOJLER_TEXTS;
    return sietKw > 0 ? { smer: 'von', kw: `${fmt1(sietKw)} kW`, slovo: T.von } : { smer: 'dnu', kw: `${fmt1(-sietKw)} kW`, slovo: T.dnu };
}

/** Čas, za ktorý bodka prejde po vedení jeden krok (s): viac kW tečie rýchlejšie. @param {number} kw */
const krok = (kw) => Math.round(Math.max(0.35, 2.4 - 0.4 * Math.max(0, kw)) * 100) / 100;

/**
 * Panel Elektrina teraz (T3): panely → dom → stĺp s hodnotami a rýchlosťou bodiek na oboch vedeniach.
 * Dom je výroba mínus dodávka (plus odber) - batériu appka nepozná. Bez smeru toku null.
 * @param {{ vyrobaKw: number | null, sietKw: number | null | undefined, meraneAt: number }} v @param {Date} now @param {string} tz
 */
export function tokDetail({ vyrobaKw, sietKw, meraneAt }, now, tz) {
    const tok = tokSiete(sietKw);
    if (!tok || typeof sietKw !== 'number') return null;
    const T = TERAZ_BOJLER_TEXTS;
    const vyroba = Math.max(0, vyrobaKw ?? 0);
    const dom = Math.max(0, vyroba - sietKw);
    const uzly = [
        { id: /** @type {const} */ ('slnko'), kw: `${fmt1(vyroba)} kW`, l: T.panely },
        { id: /** @type {const} */ ('dom'), kw: `${fmt1(dom)} kW`, l: T.dom },
        { id: /** @type {const} */ ('stlp'), kw: tok.kw, l: tok.slovo },
    ];
    return {
        nadpis: T.tokNadpis,
        pod: `${T.tokPod} ${cas(meraneAt, now, tz)}`,
        smer: tok.smer,
        uzly,
        // Bez výroby (noc) po prvom vedení nič netečie.
        krokSlnko: vyroba >= 0.05 ? krok(vyroba) : null,
        krokSiet: krok(Math.abs(sietKw)),
        popis: uzly.map((u) => `${u.l} ${u.kw}`).join(', '),
    };
}

/** Čas kontaktu ako „14:05“, alebo s dátumom, keď nebol dnes. @param {number} at @param {Date} now @param {string} tz */
function cas(at, now, tz) {
    const d = new Date(at);
    const hhmm = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return hhmm;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${hhmm}`;
}

/** Ako dlho sa zásuvka neozvala: „18 min“, „3 h“. @param {number} ms */
const ticho = (ms) => (ms < 60 * MIN ? `${Math.floor(ms / MIN)} min` : `${Math.floor(ms / (60 * MIN))} h`);

/** Záznam dnešného dňa (záznam spred polnoci je včerajší). @param {BojlerInfo} b @param {Date} now @param {string} tz */
const dnes = (b, now, tz) => (b.den && b.den.den === localDateKey(now, tz) ? b.den : null);

/**
 * Kedy termostat vypol bojler v behu `beh` (minúty), alebo null.
 * @param {import('./bojler.js').Den} den @param {{ od: number, do: number | null }} beh @param {number} koniec
 */
const hotovoV = (den, beh, koniec) => (den.hotovo !== null && den.hotovo >= beh.od && den.hotovo <= koniec ? den.hotovo : null);

/** Odrážka „od 10:55“, alebo nič, keď čas nie je. @param {number | null | undefined} m */
const odText = (m) => (m == null ? [] : [`${TERAZ_BOJLER_TEXTS.od} ${minutesToTimeStr(m)}`]);

/**
 * Podiel dnešnej energie bojlera zo slnka v % pre pásik dlaždice, kým dnes nehrial null (pásik je prázdny).
 * @param {import('./bojler.js').Den | null} den
 */
function podielDnes(den) {
    const s = den ? suctyDna(den) : null;
    const spolu = s ? s.slnkoKwh + s.sietKwh : 0;
    return s && spolu > 0 ? Math.round((100 * s.slnkoKwh) / spolu) : null;
}

/** @typedef {import('./config.js').Tariff} Tariff */
/** Je minúta `m` v drahom pásme tarify? @typedef {(m: number) => boolean} JeDraha */

/** Drahé pásmo tarify v deň `den` (bez tarify nikdy). @param {Tariff | null} tariff @param {string} den @returns {JeDraha} */
export function drahaDna(tariff, den) {
    if (!tariff) return () => false;
    const schedule = scheduleFor(tariff, den);
    return (m) => bandAt(tariff, schedule, Math.min(m, MINUTES_PER_DAY - 1)).level === 'draha';
}

/** Má tarifa v deň `den` drahé pásmo? Pri jednosadzbovej panel VT neukáže. @param {Tariff | null} tariff @param {string} den */
export const maDrahu = (tariff, den) =>
    !!tariff && scheduleFor(tariff, den).changes.some((c) => bandById(tariff, c.band).level === 'draha');

/**
 * Koľko Wh behu išlo zo siete a koľko z toho v drahom pásme tarify (docs/navrhy/bojler-panel.html, D2). Beh so štvrťhodinami
 * (`q`) to vie presne, beh od staršieho Workera len odhadom (D1): odber zo siete sa rozloží rovnomerne na čas behu
 * (`od` až `do`, bežiaci beh po teraz).
 * @param {import('./bojler.js').Beh} beh @param {JeDraha} jeDraha @param {number} teraz minúta dňa
 */
function sietBehu(beh, jeDraha, teraz) {
    const siet = Math.min(beh.wh, beh.whSiet);
    let vt = 0;
    if (beh.q) {
        const q0 = Math.floor(beh.od / BOJLER.qMin);
        vt = beh.q.reduce((sum, [, wh], i) => sum + (jeDraha((q0 + i) * BOJLER.qMin) ? wh : 0), 0);
    } else {
        const doMin = Math.max(beh.od + 1, beh.do ?? teraz);
        let n = 0;
        for (let m = beh.od; m < doMin; m++) if (jeDraha(m)) n++;
        vt = (siet * n) / (doMin - beh.od);
    }
    return { siet, vt: Math.min(siet, vt) };
}

/**
 * Energia dňa podľa zdroja vo Wh: zo slnka, zo siete mimo drahého pásma a zo siete v drahom pásme.
 * @param {import('./bojler.js').Den} den @param {Tariff | null} tariff @param {number} teraz minúta dňa
 */
function energiaDna(den, tariff, teraz) {
    const jeDraha = drahaDna(tariff, den.den);
    return den.behy.reduce(
        (e, beh) => {
            const { siet, vt } = sietBehu(beh, jeDraha, teraz);
            return { slnko: e.slnko + beh.wh - siet, siet: e.siet + siet - vt, vt: e.vt + vt };
        },
        { slnko: 0, siet: 0, vt: 0 },
    );
}

/**
 * Koľko dnešnej energie bojlera išlo zo siete v drahom pásme tarify, v % pre červenú časť pásika dlaždice
 * (docs/navrhy/plan-dna-oznamenie-vt.html, P1). Kým dnes nehrial, 0.
 * @param {BojlerInfo} b @param {Date} now @param {string} tz @param {Tariff} tariff
 */
export function bojlerDrahaDnes(b, now, tz, tariff) {
    const den = dnes(b, now, tz);
    if (!den) return 0;
    const e = energiaDna(den, tariff, localMinutes(now, tz));
    const spolu = e.slnko + e.siet + e.vt;
    return spolu > 0 ? Math.round((100 * e.vt) / spolu) : 0;
}

/**
 * Dlaždica nahriatej vody: koľko išlo dnes zo slnka a kedy bola voda nahriata. S teplomerom je veľké číslo teplota
 * a kWh zo slnka idú do odrážky. Keď vodu zastavila hranica teploty, povie „nahriata na 60 °C“.
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {boolean} sVodou
 */
function dlazdicaHotovo(b, den, sVodou) {
    const T = TERAZ_BOJLER_TEXTS;
    const kedy = den?.hotovo ?? null;
    const kwh = fmt1(den ? suctyDna(den).slnkoKwh : 0);
    const prva = naHranici(b)
        ? T.hotovoNa(stupne(/** @type {number} */ (b.hranica)))
        : kedy === null
          ? T.hotovo
          : `${T.hotovo} ${T.o} ${minutesToTimeStr(kedy)}`;
    return {
        tone: 'tiche',
        riadi: 'caka',
        velky: `${kwh} kWh`,
        odr: [prva, sVodou ? T.dnesKwhSlnko(kwh) : T.dnesZoSlnka],
    };
}

/** Zastavila bojler hranica teploty (relé vypnuté, voda nahriata na hranicu)? @param {BojlerInfo} b */
const naHranici = (b) => !b.rele && !!b.nahriata && typeof b.hranica === 'number';

/** Dlaždica bojlera, ktorý hreje. @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den */
function dlazdicaHreje(b, den) {
    // Hreje, ale prebytok bojler nepokryje (napr. pod prechádzajúcim oblakom): aj zo siete.
    const zoSlnka = b.prebytokKw === null || b.prebytokKw >= b.w / 1000 - 0.05;
    return {
        tone: zoSlnka ? 'go' : 'next',
        riadi: 'bezi',
        velky: `${fmt1(b.w / 1000)} kW`,
        odr: [hrejeSlovo(b, zoSlnka), ...odText(den?.behy.find((x) => x.do === null)?.od)],
    };
}

/**
 * Čo robí hrejúci bojler slovom pre čítačku: kvôli termínu (docs/navrhy/bojler-termin.html), zo slnka, či aj zo siete.
 * @param {BojlerInfo} b @param {boolean} zoSlnka
 */
function hrejeSlovo(b, zoSlnka) {
    const t = terminTeraz(b);
    if (t?.nasilu) return TERAZ_BOJLER_TEXTS.termin.hreje(minutesToTimeStr(t.min));
    return zoSlnka ? TERAZ_BOJLER_TEXTS.hreje : TERAZ_BOJLER_TEXTS.hrejeSiet;
}

/** Kedy sa relé naposledy vyplo: koniec posledného behu dneška, alebo null. @param {import('./bojler.js').Den | null} den */
const vypnuteOd = (den) => {
    const posledny = den?.behy[den.behy.length - 1];
    return posledny && posledny.do !== null ? posledny.do : null;
};

/**
 * Dlaždica v ručnom režime (docs/navrhy/teraz-auto-tok.html, ručný režim): na skle, bez rady -
 * hreje (príkon a od kedy), voda nahriata (dnešné kWh spolu) alebo vypnutý (od kedy). Že je to ručne, povie
 * panel Bojler dnes (Čo riadi bojler?), dlaždica nie (značka pri ikone zrušená 26. 11. 2026).
 * @param {BojlerInfo} b @param {'hreje' | 'hotovo' | 'caka' | 'vypnuty'} stav @param {import('./bojler.js').Den | null} den
 */
function dlazdicaRucne(b, stav, den) {
    const T = TERAZ_BOJLER_TEXTS;
    if (stav === 'hreje')
        return {
            tone: 'tiche',
            riadi: 'bezi',
            velky: `${fmt1(b.w / 1000)} kW`,
            odr: [T.hrejeRucne, ...odText(den?.behy.find((x) => x.do === null)?.od)],
        };
    if (stav === 'hotovo') {
        // Veľké číslo je odber teraz (ako pri Hreje a Vypnutý), dnešné kWh až v odrážke.
        const s = den ? suctyDna(den) : null;
        return {
            tone: 'tiche',
            riadi: 'caka',
            velky: `${fmt1(b.w / 1000)} kW`,
            odr: [T.hotovo, T.dnesKwh(fmt1(s ? s.slnkoKwh + s.sietKwh : 0))],
        };
    }
    return { tone: 'tiche', riadi: 'vyp', velky: '0 kW', odr: [T.vypnuty, ...odText(vypnuteOd(den))] };
}

/**
 * Dlaždica Bojler (docs/navrhy/teraz-dlazdice-odrazky.html): tón ako ostatné dlaždice (`go` hreje, `next`
 * čaká, `tiche` nahriata, `chyba` mlčí), stav relé (`bezi` - dlaždica je zapnutá, zelená ikona; `caka`, `vyp`, `mlci`), veľké
 * číslo, meno, pásik (koľko dnes išlo zo slnka, `podiel` v %, kým dnes nehrial null) a najviac dve odrážky. Keď
 * Plán dňa vie, kedy zásuvka bojler zapne (`plan`, docs/navrhy/plan-dna-zive-data.html), čakajúci bojler povie
 * „zapne okolo …“ namiesto prahu.
 * S teplomerom (docs/navrhy/bojler-teplota.html, T1) je veľké číslo teplota vody, keď ju zásuvka hlási.
 * @param {BojlerInfo} b @param {Date} now @param {string} tz @param {import('./plan-dna.js').BojlerPlan | null} [plan]
 * Na dlaždici sú len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): pod menom malé čísla (`mv`) - dnešné kWh, pri čakaní
 * aj kedy zapne (prah v kW nie), pri nahriatej vode bez teplomera (veľké číslo sú kWh zo slnka) kedy bola nahriata;
 * mlčiaca zásuvka má pri veľkom čísle značku ticha (`zn`). Slová (`odr`) číta čítačka.
 * Teplomer, ktorý neposiela teplotu (docs/navrhy/bojler-teplomer-varovanie.html, D2): jantárový rám (`tone` chyba)
 * a odznak „!“ pri ikone (`vykricnik`), slovom upozornenie medzi odrážkami.
 * @returns {DlazdicaBojlera & { vykricnik?: boolean }}
 */
export function bojlerDlazdica(b, now, tz, plan = null) {
    const d = dlazdicaBezVarovania(b, now, tz, plan);
    const v = teplomerVarovanie(b, now, tz);
    return v ? { ...d, tone: 'chyba', vykricnik: true, odr: [...d.odr, `${v.nadpis} ${v.text}`] } : d;
}

/**
 * Dlaždica bojlera bez upozornenia na teplomer (bojlerDlazdica).
 * @typedef {{ tone: string, riadi: string, zn?: import('./messages-teraz.js').Znacka, velky: string, meno: string, odr: string[],
 *   mv: import('./messages-teraz.js').MaleCislo[], podiel: number | null }} DlazdicaBojlera
 * @param {BojlerInfo} b @param {Date} now @param {string} tz @param {import('./plan-dna.js').BojlerPlan | null} plan
 * @returns {DlazdicaBojlera}
 */
function dlazdicaBezVarovania(b, now, tz, plan) {
    const T = TERAZ_BOJLER_TEXTS;
    const stav = bojlerStav(b, now.getTime());
    const meno = T.meno;
    const den = dnes(b, now, tz);
    const podiel = podielDnes(den);
    if (stav === 'mlci')
        return {
            tone: 'chyba',
            riadi: 'mlci',
            zn: 'ticho',
            velky: ticho(now.getTime() - b.kontaktAt),
            meno,
            odr: [T.mlci, T.bezSpojenia],
            mv: [],
            podiel,
        };
    const voda = vodaTeraz(b, now.getTime());
    /** @template {{ velky: string }} D @param {D} d @returns {D} */
    const sVodou = (d) => (voda ? { ...d, velky: stupne(voda.t) } : d);
    const s = den ? suctyDna(den) : null;
    const mv = s ? [male('kwh', `${fmt1(s.slnkoKwh + s.sietKwh)} kWh`)] : [];
    if (b.rucne) return { ...sVodou(dlazdicaRucne(b, stav, den)), meno, mv, podiel };
    if (stav === 'caka') return { ...sVodou(dlazdicaCaka(b, plan, s)), meno, podiel };
    if (stav === 'hotovo') {
        // Bez teplomera je veľké číslo kWh zo slnka - pod menom je potom, kedy bola voda nahriata.
        const kedy = den?.hotovo ?? null;
        const mvHotovo = voda ? mv : kedy === null ? [] : [male('koniec', minutesToTimeStr(kedy))];
        return { ...sVodou(dlazdicaHotovo(b, den, !!voda)), meno, mv: mvHotovo, podiel };
    }
    return { ...sVodou(dlazdicaHreje(b, den)), meno, mv, podiel };
}

/**
 * Dlaždica bojlera, ktorý čaká na slnko: veľké číslo je odber ako v ostatných stavoch, pod menom dnešné kWh (kým dnes
 * nehrial, nie - nula nič nepovie) a kedy zapne, keď to plán vie (`plan`); pri akom prebytku, povie len odrážka. Prah
 * v kW na dlaždici nie je: je skoro rovnaký ako príkon bojlera a pôsobil ako jeho výkon (29. 11. 2026).
 * @param {BojlerInfo} b @param {import('./plan-dna.js').BojlerPlan | null} plan
 * @param {{ slnkoKwh: number, sietKwh: number } | null} s súčty dneška
 */
function dlazdicaCaka(b, plan, s) {
    const T = TERAZ_BOJLER_TEXTS;
    const zapne = plan?.zapne != null ? minutesToTimeStr(plan.zapne) : null;
    const kwh = s ? s.slnkoKwh + s.sietKwh : 0;
    return {
        tone: 'next',
        riadi: 'caka',
        velky: '0 kW',
        odr: zapne ? [T.caka, `${T.zapneOkolo} ${zapne}`] : [T.caka],
        mv: [...(kwh > 0 ? [male('kwh', `${fmt1(kwh)} kWh`)] : []), ...(zapne ? [male('start', zapne)] : [])],
    };
}

/** Pozícia minúty na páse v % (orezaná na pás). @param {number} m */
const naPase = (m) => Math.round(((Math.min(PAS.doMin, Math.max(PAS.odMin, m)) - PAS.odMin) * 10000) / (PAS.doMin - PAS.odMin)) / 100;

/** @typedef {'slnko' | 'siet' | 'vt' | 'hotovo'} Ton */

/**
 * Kusy jedného behu v minútach: zo slnka, zo siete (v drahom pásme `vt`) a po nahriatí vody. So štvrťhodinami (D2)
 * po štvrťhodinách - v každej najprv slnko, potom sieť; štvrťhodina bez energie je po nahriatí. Beh od staršieho
 * Workera ako predtým: slnko, na konci ohrevu sieť, potom po nahriatí.
 * @param {import('./bojler.js').Den} den @param {import('./bojler.js').Beh} b @param {number} terazMin @param {JeDraha} jeDraha
 * @returns {Array<[number, number, Ton]>}
 */
function kusyBehu(den, b, terazMin, jeDraha) {
    const koniec = b.do ?? terazMin;
    if (b.q) {
        const q0 = Math.floor(b.od / BOJLER.qMin);
        return b.q.flatMap(([wh, siet], i) => {
            const zac = (q0 + i) * BOJLER.qMin;
            const od = Math.max(b.od, zac);
            const po = Math.min(koniec, zac + BOJLER.qMin);
            if (po <= od) return [];
            if (wh <= 0) return [/** @type {[number, number, Ton]} */ ([od, po, 'hotovo'])];
            const delenie = od + (po - od) * (1 - Math.min(1, siet / wh));
            return /** @type {Array<[number, number, Ton]>} */ ([
                [od, delenie, 'slnko'],
                [delenie, po, jeDraha(zac) ? 'vt' : 'siet'],
            ]);
        });
    }
    const hotovo = hotovoV(den, b, koniec) ?? koniec;
    const siet = b.wh > 0 ? Math.min(1, b.whSiet / b.wh) : 0;
    const delenie = b.od + (hotovo - b.od) * (1 - siet);
    return [
        [b.od, delenie, 'slnko'],
        [delenie, hotovo, 'siet'],
        [hotovo, koniec, 'hotovo'],
    ];
}

/**
 * Dohriatie, ktoré čaká plán, ako úsek pásu obrysom (`plan`): od teraz či od zapnutia po dohriatie. Bez plánu, pri nahriatej
 * vode a keď ho slnko dnes nedohreje, nič.
 * @param {import('./plan-dna.js').BojlerPlan | null} plan @param {number} terazMin
 * @param {boolean} [zoSiete] dohriatie kvôli termínu (docs/navrhy/bojler-termin.html) - obrys v farbe siete
 * @returns {Array<{ left: number, width: number, tone: string, plan: boolean }>}
 */
function planUsek(plan, terazMin, zoSiete = false) {
    if (!plan || plan.nahriaty || plan.dohreje === null) return [];
    const zac = Math.max(terazMin, plan.zapne ?? terazMin);
    const width = Math.round((naPase(plan.dohreje) - naPase(zac)) * 100) / 100;
    return width > 0 ? [{ left: naPase(zac), width, tone: zoSiete ? 'siet' : 'slnko', plan: true }] : [];
}

/**
 * Pás dňa v paneli na osi 0 - 24 h, tej istej ako krivka teploty: úseky behov v % pásu (zo slnka, zo siete, zo siete
 * v drahom pásme, po nahriatí vody; susedné kusy tej istej farby zlúčené), čiarka teraz a popisky hodín. Za teraz
 * je obrysom (`plan`) dohriatie, ktoré čaká plán (od teraz či od zapnutia po dohriatie) - plné je, čo sa stalo.
 * @param {import('./bojler.js').Den | null} den @param {number} terazMin @param {Tariff | null} tariff
 * @param {import('./plan-dna.js').BojlerPlan | null} [plan] @param {boolean} [zoSiete] plán kvôli termínu
 */
function pasDna(den, terazMin, tariff, plan = null, zoSiete = false) {
    /** @type {Array<[number, number, Ton]>} */ const kusy = [];
    if (den) {
        const jeDraha = drahaDna(tariff, den.den);
        for (const [od, po, tone] of den.behy.flatMap((b) => kusyBehu(den, b, terazMin, jeDraha))) {
            const posl = kusy[kusy.length - 1];
            if (po <= od) continue;
            if (posl && posl[2] === tone && Math.abs(posl[1] - od) < 0.01) posl[1] = po;
            else kusy.push([od, po, tone]);
        }
    }
    /** @type {Array<{ left: number, width: number, tone: string, plan?: boolean }>} */
    const useky = kusy
        .filter(([od, po]) => naPase(po) > naPase(od))
        .map(([od, po, tone]) => ({ left: naPase(od), width: Math.round((naPase(po) - naPase(od)) * 100) / 100, tone }));
    useky.push(...planUsek(plan, terazMin, zoSiete));
    const ticks = [];
    for (let m = PAS.odMin; m <= PAS.doMin; m += PAS.krokMin) ticks.push({ at: naPase(m), label: String(m / 60) });
    return { useky, teraz: naPase(terazMin), ticks };
}

/** Prvé písmeno veľké. @param {string} t */
const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Riadok pod nadpisom panelu: čo bojler robí teraz a prečo (docs/navrhy/bojler-hlasky.html).
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {Date} now @param {string} tz
 * @param {Tariff | null} tariff
 */
function podDetail(b, den, now, tz, tariff) {
    const stav = bojlerStav(b, now.getTime());
    const od = den?.behy.find((x) => x.do === null)?.od;
    const odC = od == null ? null : minutesToTimeStr(od);
    const k = {
        stav,
        odC,
        teraz: localMinutes(now, tz),
        dnes: localDateKey(now, tz),
        voda: vodaTeraz(b, now.getTime())?.t ?? null,
        hranica: hranicaText(b),
        tariff,
    };
    if (stav === 'mlci') return TERAZ_BOJLER_TEXTS.stav.mlci(cas(b.kontaktAt, now, tz));
    return (
        podVzdy(b, den, stav) ??
        podRucne(b, den, stav, odC) ??
        (b.m2 && !b.rucne ? podM2(b.m2, den, k) : null) ??
        velke(podStavu(stav, den))
    );
}

/** Hranica teploty slovom („60 °C“), bez nej null. @param {BojlerInfo} b */
const hranicaText = (b) => (typeof b.hranica === 'number' ? stupne(b.hranica) : null);

/**
 * Riadok stavu, ktorý platí v každom režime: termín (staršie riadenie), hranica teploty a termostat. Inak null.
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {string} stav
 */
function podVzdy(b, den, stav) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (stav === 'hreje') return podTerminu(b);
    if (stav !== 'hotovo') return null;
    if (!b.rucne && naHranici(b)) return S.hranica(stupne(/** @type {number} */ (b.hranica)));
    // Relé zapnuté, ale bojler neberie: vypol termostat na bojleri, nie appka.
    return b.rele && den?.hotovo != null ? S.termostat(minutesToTimeStr(den.hotovo)) : null;
}

/**
 * Hreje kvôli termínu (staršie riadenie, docs/navrhy/bojler-termin.html): nestihla ho či hreje nasilu. Inak null.
 * @param {BojlerInfo} b
 */
function podTerminu(b) {
    const t = terminTeraz(b);
    if (t?.nestihla) return velke(TERAZ_BOJLER_TEXTS.termin.nestihla(minutesToTimeStr(t.min)));
    return t?.nasilu ? velke(TERAZ_BOJLER_TEXTS.termin.hreje(minutesToTimeStr(t.min))) : null;
}

/**
 * Riadok stavu v ručnom režime (riadi Shelly): hreje či vypnutý, od kedy. Inak null.
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {string} stav @param {string | null} odC
 */
function podRucne(b, den, stav, odC) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (b.rucne && stav === 'hreje') return S.rucneHreje(odC);
    if (stav !== 'vypnuty') return null;
    const v = vypnuteOd(den);
    return S.rucneVyp(v === null ? null : minutesToTimeStr(v));
}

/**
 * Riadok pod nadpisom pri ohreve M2 podľa dôvodu rozhodnutia (`m2.dovod`): prečo hreje (plán, slnko, najnižšia teplota), prečo
 * nie (drahá sieť, vody je dosť, slnko neprišlo, plán hreje neskôr). Keď dôvod nič nepovie (starší Worker), null.
 * @param {import('./bojler.js').BojlerM2} m @param {import('./bojler.js').Den | null} den
 * @param {{ stav: string, odC: string | null, teraz: number, dnes: string, voda: number | null, hranica: string | null,
 *   tariff: Tariff | null }} k
 */
function podM2(m, den, k) {
    if (k.stav !== 'hreje') return podM2Nehreje(m, den, k);
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (m.navyse) return S.navyse(m.slnkoC);
    if (m.dohrev) return S.dohrev(k.hranica);
    const odber = m.odbery.find((u) => u.od > k.teraz)?.od;
    if (k.odC === null) return null;
    if (m.dovod === 'plan') return S.plan(k.odC, odber === undefined ? null : predOdberom(odber));
    if (m.dovod === 'slnko') return S.slnko(k.odC);
    return m.dovod === 'najnizsia' ? S.najnizsia(k.odC, m.najnizsiaC) : null;
}

/**
 * Prečo bojler pri ohreve M2 nehreje: drahá sieť (plán čaká, alebo voda pod najnižšou), vody je dosť, slnko neprišlo, plán
 * hreje neskôr. Inak null.
 * @param {import('./bojler.js').BojlerM2} m @param {import('./bojler.js').Den | null} den
 * @param {{ teraz: number, dnes: string, voda: number | null, tariff: Tariff | null }} k
 */
function podM2Nehreje(m, den, { teraz, dnes, voda, tariff }) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    const blok = blokPlanu(m.stvrte, teraz);
    const dalsi = blok && blok[0] > teraz ? minutesToTimeStr(blok[0]) : null;
    const draha = drahaTeraz(m, { teraz, dnes, voda, tariff });
    if (draha || m.dovod === 'vt') return S.draha(draha);
    if (m.dovod === 'plny') return S.dost(m.dalsi && !m.dalsi.zajtra ? doOdberu(m.dalsi.min) : null);
    if (m.dovod === 'bezSlnka') return S.bezSlnka(dalsi);
    return m.dovod === 'caka' ? podCaka(den, dalsi) : null;
}

/**
 * Koniec drahej siete, ktorá teraz bojleru bráni hriať zo siete (plán čaká, alebo voda pod najnižšou), inak null.
 * @param {import('./bojler.js').BojlerM2} m @param {{ teraz: number, dnes: string, voda: number | null, tariff: Tariff | null }} k
 */
function drahaTeraz(m, { teraz, dnes, voda, tariff }) {
    const draha = drahyUsek(tariff, dnes, teraz);
    const brani = m.dovod === 'caka' || m.dovod === 'vt' || (voda !== null && voda < m.najnizsiaC);
    return draha && draha[0] <= teraz && brani ? minutesToTimeStr(draha[1]) : null;
}

/**
 * Plán hreje neskôr: kedy (bez úseku dnes len „Nehreje“), a keď dnes ešte nehrial, povie aj to.
 * @param {import('./bojler.js').Den | null} den @param {string | null} dalsi
 */
function podCaka(den, dalsi) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (!den?.behy.length) return S.nic(dalsi);
    return dalsi ? S.dalsi(dalsi) : S.nehreje;
}

/**
 * Drahé pásmo tarify, v ktorom je minúta `teraz`, alebo najbližšie dnes po nej: [od, do] v minútach dňa. Bez tarify, bez dňa
 * a bez drahého pásma do konca dňa null.
 * @param {Tariff | null} tariff @param {string} den @param {number} teraz
 * @returns {[number, number] | null}
 */
function drahyUsek(tariff, den, teraz) {
    if (!tariff) return null;
    const jeDraha = drahaDna(tariff, den);
    let od = teraz;
    while (od > 0 && jeDraha(od - 1) && jeDraha(teraz)) od--;
    while (od < MINUTES_PER_DAY && !jeDraha(od)) od++;
    if (od >= MINUTES_PER_DAY) return null;
    let po = od;
    while (po < MINUTES_PER_DAY && jeDraha(po)) po++;
    return [od, po];
}

/**
 * Včerajšia energia bojlera z histórie (`dni` od Workera), bez nej prázdne.
 * @param {BojlerInfo} b @param {string} dnes
 */
function vceraText(b, dnes) {
    const v = b.dni?.find((x) => x.d === addDays(dnes, -1));
    return v ? TERAZ_BOJLER_TEXTS.vcera(kwhDna(v.wh)) : '';
}

/**
 * Posledných 14 dní bojlera (docs/navrhy/teraz-panely-zladenie.html): staršie dni z histórie (slnko a sieť, keď deň vie,
 * koľko išlo zo siete, inak bez zdroja), dnešok z jeho záznamu (`e`, s drahým pásmom). Od staršieho Workera (bez `dni`) null.
 * @param {BojlerInfo} b @param {{ slnko: number, siet: number, vt: number } | null} e @param {string} dnes
 */
function dniBojlera(b, e, dnes) {
    if (!b.dni) return null;
    const stare = b.dni
        .filter((x) => x.d < dnes)
        .map((x) => ({
            d: x.d,
            casti:
                x.ws === undefined
                    ? [{ tone: 'hotovo', v: x.wh }]
                    : [
                          { tone: 'slnko', v: x.wh - Math.min(x.wh, x.ws) },
                          { tone: 'siet', v: Math.min(x.wh, x.ws) },
                      ],
        }));
    const teraz = e
        ? [
              {
                  d: dnes,
                  casti: [
                      { tone: 'slnko', v: e.slnko },
                      { tone: 'siet', v: e.siet },
                      { tone: 'vt', v: e.vt },
                  ],
              },
          ]
        : [];
    return dniPanela([...stare, ...teraz], dnes, kwhDna);
}

/**
 * Riadok pod energiou: koľkokrát a ako dlho dnes hrial. Kým dnes nehrial, prázdny - povie to už riadok pod nadpisom.
 * @param {import('./bojler.js').Den | null} den
 */
function hrialText(den) {
    const s = den ? suctyDna(den) : null;
    if (!s?.zapnuti) return '';
    return TERAZ_BOJLER_TEXTS.zapnutyHrial(s.zapnuti, s.min >= 60 ? `${Math.floor(s.min / 60)} h ${s.min % 60} min` : `${s.min} min`);
}

/**
 * Príkon zásuvky na konci riadku pod nadpisom panelu, len keď bojler naozaj berie (pri nahriatej vode termostat vypol).
 * @param {BojlerInfo} b @param {Date} now
 */
const prikon = (b, now) => (bojlerStav(b, now.getTime()) === 'hreje' && b.w > 0 ? ` · ${TERAZ_BOJLER_TEXTS.kw(b.w)}` : '');

/**
 * Čo čaká plán od bojlera, pod teplotou vody: kedy dohreje, alebo že dnes nie. Pri nahriatej vode a bez
 * plánu prázdne.
 * @param {import('./plan-dna.js').BojlerPlan | null} plan
 */
function planText(plan) {
    const T = TERAZ_BOJLER_TEXTS.plan;
    if (!plan || plan.nahriaty) return '';
    return plan.dohreje === null ? T.nedohreje : T.dohreje(minutesToTimeStr(plan.dohreje));
}

/**
 * Termín nahriatia, ako ho Worker vyhodnotil, keď platí: riadi Ray-mon a voda ešte nie je nahriata. Inak null.
 * @param {BojlerInfo} b
 */
const terminTeraz = (b) => (b.termin && !b.rucne && !b.termin.hotova ? b.termin : null);

/**
 * Veta pod teplotou s termínom (docs/navrhy/bojler-termin.html): hreje kvôli nemu - kedy bude nahriata, či ho stihne;
 * čaká - od kedy bude hriať aj zo siete; po termíne nehreje - dnes už nezapne (docs/navrhy/bojler-po-termine.html). Bez
 * termínu, ktorý platí, null - ostáva veta plánu.
 * @param {BojlerInfo} b @param {'hreje' | 'hotovo' | 'caka' | 'vypnuty' | 'mlci'} stav @param {number} teraz minúta dňa
 */
function terminText(b, stav, teraz) {
    const splneny = b.termin && !b.rucne && b.termin.hotova && stav === 'caka' && teraz >= b.termin.min;
    return splneny
        ? TERAZ_BOJLER_TEXTS.termin.poTermine(minutesToTimeStr(/** @type {number} */ (b.termin?.min)))
        : terminVeta(b, stav, teraz);
}

/**
 * Veta termínu, ktorý ešte platí (nie je splnený), alebo null.
 * @param {BojlerInfo} b @param {'hreje' | 'hotovo' | 'caka' | 'vypnuty' | 'mlci'} stav @param {number} teraz minúta dňa
 */
function terminVeta(b, stav, teraz) {
    const T = TERAZ_BOJLER_TEXTS.termin;
    const t = terminTeraz(b);
    if (!t) return null;
    const termin = minutesToTimeStr(t.min);
    if (stav !== 'hreje' && stav !== 'mlci' && teraz >= t.min && !t.nasilu) return T.poTermine(termin);
    if (stav === 'hreje' && t.dohreje !== null) {
        const kedy = minutesToTimeStr(t.dohreje);
        return t.dohreje > t.min && !t.nestihla ? T.nestihne(termin, kedy) : T.nahriataOkolo(kedy);
    }
    return stav === 'caka' && t.od !== null ? T.zoSiete(minutesToTimeStr(t.od), termin) : null;
}

/**
 * Čo bojler robí teraz, keď sa zásuvka ozýva.
 * @param {'hreje' | 'hotovo' | 'caka' | 'vypnuty'} stav @param {import('./bojler.js').Den | null} den
 */
function podStavu(stav, den) {
    const T = TERAZ_BOJLER_TEXTS.detailPod;
    const bezi = den?.behy.find((x) => x.do === null);
    if (stav === 'vypnuty') {
        const od = vypnuteOd(den);
        return od === null ? T.vypnutyBez : `${T.vypnuty} ${minutesToTimeStr(od)}`;
    }
    if (stav === 'hotovo' && den?.hotovo != null) return `${T.hotovo} ${minutesToTimeStr(den.hotovo)}`;
    // Hreje, hoci záznam dňa beh ešte nemá (Worker ho práve začal): bez času.
    if (stav === 'hreje') return bezi ? `${T.hreje} ${minutesToTimeStr(bezi.od)}` : T.hrejeBez;
    return den?.behy.length ? T.caka : T.nic;
}

/**
 * Kde sa končí otvorený beh: hreje - „teraz“; termostat vypol - kedy bola voda nahriata; zásuvka mlčí -
 * jej posledné hlásenie. Relé ostáva zapnuté, preto sa beh v zázname ešte neuzavrel.
 * @param {BojlerInfo} b @param {import('./bojler.js').Den} den @param {import('./bojler.js').Beh} x @param {Date} now @param {string} tz
 */
function koniecBehu(b, den, x, now, tz) {
    const stav = bojlerStav(b, now.getTime());
    if (stav === 'mlci') return minutesToTimeStr(localMinutes(new Date(b.kontaktAt), tz));
    const nahriata = stav === 'hotovo' ? hotovoV(den, x, Number.POSITIVE_INFINITY) : null;
    return nahriata === null ? TERAZ_BOJLER_TEXTS.teraz : minutesToTimeStr(nahriata);
}

/**
 * Riadok behu: od - do, pásik podľa zdroja (`casti`) a koľko kWh spolu; čítačka dostane kWh po zdrojoch (`sr`).
 * @param {import('./bojler.js').Beh} x
 * @param {{ b: BojlerInfo, den: import('./bojler.js').Den, now: Date, tz: string, jeDraha: JeDraha, sVt: boolean }} k
 */
function behRiadok(x, { b, den, now, tz, jeDraha, sVt }) {
    const { siet, vt } = sietBehu(x, jeDraha, localMinutes(now, tz));
    const c = casti({ slnko: x.wh - siet, siet: siet - vt, vt }, sVt);
    return {
        cas: `${minutesToTimeStr(x.od)} – ${x.do === null ? koniecBehu(b, den, x, now, tz) : minutesToTimeStr(x.do)}`,
        kwh: `${fmt1(x.wh / 1000)} kWh`,
        casti: c.map(({ tone, wh }) => ({ tone, wh })),
        sr: c
            .filter((k) => k.wh > 0)
            .map((k) => `${k.v} ${k.sr}`)
            .join(', '),
    };
}

/**
 * Dohriatie, ktoré čaká plán, je kvôli termínu (zo siete): bojler už hreje nasilu, alebo plán zapne až v čase, od ktorého by
 * Worker hrial aj zo siete.
 * @param {BojlerInfo} b @param {import('./plan-dna.js').BojlerPlan | null} plan
 */
function zoSieteKvoliTerminu(b, plan) {
    const t = terminTeraz(b);
    return !!t && (t.nasilu || (t.od !== null && plan?.zapne != null && plan.zapne >= t.od));
}

/**
 * Veta pod teplotou: s termínom, ktorý platí, čo z neho plynie (terminText), inak čo čaká plán.
 * @param {BojlerInfo} b @param {import('./plan-dna.js').BojlerPlan | null} plan @param {Date} now @param {number} teraz minúta dňa
 */
const vetaPanela = (b, plan, now, teraz) => velke(terminText(b, bojlerStav(b, now.getTime()), teraz) ?? planText(plan));

/**
 * Čiara termínu na osi panela (docs/navrhy/bojler-termin.html): kde (v % pásu), čas a či ho bojler nestihol (koralová).
 * V ručnom režime a od staršieho Workera null.
 * @param {BojlerInfo} b
 */
function terminOs(b) {
    // Pri „Len učení“ termín nie je (docs/navrhy/bojler-m2.html).
    if (!b.termin || b.rucne || b.m2?.rezim === 'ucenie') return null;
    return { at: naPase(b.termin.min), cas: minutesToTimeStr(b.termin.min), nestihla: b.termin.nestihla };
}

/** Koľko % plného treba na najbližší zvyčajný odber (bez neho 0). @param {import('./bojler.js').BojlerM2} m */
const trebaPct = (m) => (m.dalsi && m.plnyWh > 0 ? Math.round((100 * m.dalsi.wh) / m.plnyWh) : 0);

/**
 * Veta pod percentami (ohrev M2, docs/navrhy/bojler-hlasky.html): koľko treba na najbližší zvyčajný odber a kedy dohreje
 * (najbližší úsek plánu dnes), alebo že vody je dosť. Pri Istote do času pred termínom termín, kým sa appka učí (bez odberu)
 * koľko dní už má.
 * @param {BojlerInfo} b @param {import('./bojler.js').BojlerM2} m @param {number} teraz minúta dňa
 * @param {boolean} sVt tarifa má dnes drahé pásmo
 */
function vetaM2(b, m, teraz, sVt) {
    const T = TERAZ_BOJLER_TEXTS.m2;
    const blok = blokPlanu(m.stvrte, teraz);
    const dohreje = blok ? T.dohreje(minutesToTimeStr(blok[0]), minutesToTimeStr(blok[1]), zdrojUseku(m, blok, sVt)) : '';
    const termin = vetaTerminu(b, m, teraz, dohreje);
    if (termin) return termin;
    const d = m.dalsi;
    if (!d) return m.dni < BOJLER_M2.istychDni ? `${T.plneho}. ${T.uci(m.dni, BOJLER_M2.istychDni)}` : `${T.plneho}.`;
    const p = trebaPct(m);
    const nestihne = vetaNestihne(d, p);
    if (nestihne) return `${T.plneho}, ${nestihne}`;
    const treba = d.zajtra ? T.zajtra(menoOdberu(d.min), p) : T.treba(T.kedy[menoOdberu(d.min)], p);
    const potom = blok ? dohreje : (vetaZajtra(m, sVt) ?? (m.pct >= p ? T.dost : ''));
    return `${T.plneho}, ${treba}.${potom ? ` ${potom}` : ''}`;
}

/**
 * Plán do dnešného odberu nestihne (O1): koľko bude mať v čase odberu. Bez odhadu od Workera či keď stihne, null.
 * @param {{ min: number, zajtra: boolean, pct?: number }} d @param {number} p koľko treba
 */
function vetaNestihne(d, p) {
    if (d.zajtra || d.pct === undefined || d.pct >= p) return null;
    const T = TERAZ_BOJLER_TEXTS.m2;
    return T.nestihne(T.kedy[menoOdberu(d.min)], p, minutesToTimeStr(d.min), d.pct);
}

/**
 * Odkiaľ úsek plánu hreje (S1): zo slnka, keď je väčšina jeho štvrťhodín slnečná, inak z lacnej siete (len pri tarife s drahým
 * pásmom - inak je sieť jedna). Od staršieho Workera (bez `slnecne`) nič.
 * @param {import('./bojler.js').BojlerM2} m @param {[number, number]} blok @param {boolean} sVt
 */
function zdrojUseku(m, blok, sVt) {
    if (!m.slnecne) return '';
    const T = TERAZ_BOJLER_TEXTS.m2.zdroj;
    const q = m.stvrte.filter((x) => x * BOJLER_TERMIN.stvrtMin >= blok[0] && x * BOJLER_TERMIN.stvrtMin < blok[1]);
    const slnko = q.filter((x) => m.slnecne?.includes(x)).length;
    if (2 * slnko > q.length) return T.slnko;
    return sVt ? T.siet : '';
}

/**
 * Úsek plánu zajtra (Z1), keď dnes už žiadny nie je: „Dohreje 4:00 – 5:00 v lacnej sieti.“ Zajtrajšok Worker za slnečný nepovažuje
 * (predpoveď má len na dnes). Bez zajtrajších štvrťhodín null.
 * @param {import('./bojler.js').BojlerM2} m @param {boolean} sVt
 */
function vetaZajtra(m, sVt) {
    const blok = m.dalsi?.zajtra && m.zajtraStvrte ? blokPlanu(m.zajtraStvrte, 0) : null;
    if (!blok) return null;
    return TERAZ_BOJLER_TEXTS.m2.dohreje(minutesToTimeStr(blok[0]), minutesToTimeStr(blok[1]), sVt ? TERAZ_BOJLER_TEXTS.m2.zdroj.siet : '');
}

/**
 * Veta pri Istote do času pred termínom: kedy bude mať voda nastavenú teplotu a kedy dohreje. Inak null.
 * @param {BojlerInfo} b @param {import('./bojler.js').BojlerM2} m @param {number} teraz @param {string} dohreje veta úseku plánu
 */
function vetaTerminu(b, m, teraz, dohreje) {
    const T = TERAZ_BOJLER_TEXTS.m2;
    if (m.rezim !== 'istota' || !b.termin || b.termin.hotova || teraz >= b.termin.min) return null;
    const termin = T.termin(minutesToTimeStr(b.termin.min));
    return `${T.plneho}. ${dohreje ? `${termin}, ${dohreje.charAt(0).toLowerCase()}${dohreje.slice(1)}` : `${termin}.`}`;
}

/**
 * Veľké číslo a veta panela: pri ohreve M2 percentá plného bojlera a čo treba na najbližší odber (v ručnom režime veta
 * plánu), inak teplota vody (bez teplomera prázdne) a veta termínu či plánu.
 * @param {BojlerInfo} b @param {import('./plan-dna.js').BojlerPlan | null} plan @param {Date} now @param {number} teraz
 * @param {boolean} sVt
 */
function velkeAVeta(b, plan, now, teraz, sVt) {
    const voda = vodaTeraz(b, now.getTime());
    const velke = b.m2 ? TERAZ_BOJLER_TEXTS.m2.pct(b.m2.pct) : voda ? stupne(voda.t) : '';
    return { velke, veta: b.m2 && !b.rucne ? vetaM2(b, b.m2, teraz, sVt) : vetaPanela(b, plan, now, teraz) };
}

/**
 * Riadok naučených odberov nad pásom (ohrev M2): úseky na osi, svetlé skoro každý deň (aspoň 60 % dní), tmavšie občas,
 * a legenda pod grafom. Bez M2 či v ručnom režime null.
 * @param {BojlerInfo} b
 */
function odberyOs(b) {
    if (!b.m2 || b.rucne) return null;
    const T = TERAZ_BOJLER_TEXTS.m2;
    return {
        useky: b.m2.odbery.map((u) => ({ left: naPase(u.od), width: Math.max(1, naPase(u.do) - naPase(u.od)), casto: u.f >= 0.6 })),
        legenda: { casto: T.casto, obcas: T.obcas, nazov: T.odbery },
    };
}

/**
 * Časti panela pri ohreve M2: naučené odbery nad pásom, text oznámenia a denník dňa (docs/navrhy/bojler-hlasky.html).
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {Date} now @param {string} tz @param {Tariff | null} tariff
 */
const m2Casti = (b, den, now, tz, tariff) => ({
    odbery: odberyOs(b),
    oznam: oznamText(b),
    dennik: dennikBojlera(b, den, now, tz, tariff),
});

/**
 * Denník dňa (D: U3 + R1 + F2): dnešné zmeny z histórie rozhodnutí s bodkou zdroja z behov a, keď riadi Ray-mon, čo príde -
 * najbližší úsek plánu, zvyčajný odber dnes a drahá sieť.
 * @param {BojlerInfo} b @param {import('./bojler.js').Den | null} den @param {Date} now @param {string} tz @param {Tariff | null} tariff
 */
function dennikBojlera(b, den, now, tz, tariff) {
    const teraz = localMinutes(now, tz);
    const jeDraha = drahaDna(tariff, localDateKey(now, tz));
    return dennikPanela(b.historia ?? [], now, tz, {
        buduce:
            b.m2 && !b.rucne
                ? buduceM2(b.m2, teraz, localDateKey(now, tz), tariff)
                : { plan: null, planZdroj: null, odber: null, draha: null },
        hotovo: den?.hotovo ?? null,
        najnizsiaC: b.m2?.najnizsiaC ?? BOJLER_M2.najnizsiaC,
        odbery: (b.m2?.odbery ?? []).map((u) => u.od),
        zdroj: (min) => zdrojBehu(den, min, teraz, jeDraha),
        drahaDo: (min) => (jeDraha(min) ? (drahyUsek(tariff, localDateKey(now, tz), min)?.[1] ?? null) : null),
    });
}

/**
 * Čo príde dnes pri ohreve M2: najbližší úsek plánu, zvyčajný odber a drahá sieť.
 * @param {import('./bojler.js').BojlerM2} m @param {number} teraz @param {string} dnes @param {Tariff | null} tariff
 * @returns {import('./bojler-historia.js').Buduce}
 */
const buduceM2 = (m, teraz, dnes, tariff) => ({
    plan: blokPlanu(m.stvrte, teraz),
    planZdroj: zdrojBuduceho(m, teraz, maDrahu(tariff, dnes)),
    odber: m.dalsi && !m.dalsi.zajtra ? { min: m.dalsi.min, p: trebaPct(m) } : null,
    draha: drahyUsek(tariff, dnes, teraz),
});

/**
 * Odkiaľ bude hriať najbližší úsek plánu pre budúci riadok denníka: slnko, lacná sieť, alebo nevedno (starší Worker, jedna sieť).
 * @param {import('./bojler.js').BojlerM2} m @param {number} teraz @param {boolean} sVt
 * @returns {'slnko' | 'siet' | null}
 */
function zdrojBuduceho(m, teraz, sVt) {
    const blok = blokPlanu(m.stvrte, teraz);
    const z = blok ? zdrojUseku(m, blok, sVt) : '';
    return z === TERAZ_BOJLER_TEXTS.m2.zdroj.slnko ? 'slnko' : z ? 'siet' : null;
}

/**
 * Čím bojler hrial v minúte dňa: beh, v ktorom minúta je, zo slnka, keď slnko dalo aspoň polovicu (so štvrťhodinami tá
 * štvrťhodina, inak celý beh), inak sieť (v drahom pásme `vt`). Mimo behu null.
 * @param {import('./bojler.js').Den | null} den @param {number} min @param {number} teraz @param {JeDraha} jeDraha
 * @returns {import('./bojler-historia.js').Zdroj}
 */
function zdrojBehu(den, min, teraz, jeDraha) {
    const beh = den?.behy.find((x) => x.od <= min && min <= (x.do ?? teraz));
    if (!beh) return null;
    const q = beh.q?.[Math.max(0, Math.floor(min / BOJLER.qMin) - Math.floor(beh.od / BOJLER.qMin))];
    const [wh, siet] = q ?? [beh.wh, beh.whSiet];
    if (wh > 0 && siet / wh <= 0.5) return 'slnko';
    return jeDraha(min) ? 'vt' : 'siet';
}

/**
 * Text vypínača oznámenia o pripravenej vode: pri Istote termín, pri „Len učení“ odber; v ručnom režime a bez termínu null.
 * @param {BojlerInfo} b
 */
function oznamText(b) {
    if (b.rucne || !b.termin) return null;
    return b.m2?.rezim === 'ucenie' ? TERAZ_BOJLER_TEXTS.oznam.odber : TERAZ_BOJLER_TEXTS.oznam.termin(minutesToTimeStr(b.termin.min));
}

/** Krivka vody s hranicou a najnižšou teplotou (docs/navrhy/bojler-najnizsia.html). @param {BojlerInfo} b */
const krivkaBojlera = (b) => krivkaVody(b.teploty ?? [], b.hranica ?? null, b.m2?.najnizsiaC ?? null);

/**
 * Panel Bojler v kostre panelov (docs/navrhy/teraz-panely-zladenie.html, C): nadpis, čo sa deje teraz s príkonom
 * zásuvky (`pod`), veľké číslo (`velke`: pri ohreve M2 percentá plného bojlera, inak teplota vody, bez teplomera prázdne) a pod
 * ním, čo treba a kedy dohreje (`veta`), naučené odbery nad pásom (`odbery`), text oznámenia (`oznam`), krivka
 * teploty vody dnes (`voda`, P1 v docs/navrhy/bojler-teplota.html, bez teplomera null) a pod ňou pás behov na tej istej
 * osi 0 - 24 h s dohriatím podľa plánu obrysom, energia dňa podľa zdroja (VT len pri tarife s drahým pásmom) so súčtom,
 * koľkokrát a ako dlho hrial, behy a čo riadi bojler. Pred veľkým číslom upozornenie, že teplomer neposiela teplotu, s
 * tlačidlom do Nastavenia (`varovanie`, docs/navrhy/bojler-teplomer-varovanie.html, V1), inak null.
 * @param {BojlerInfo} b @param {Date} now @param {string} tz @param {import('./plan-dna.js').BojlerPlan | null} [plan]
 * @param {Tariff | null} [tariff]
 */
export function bojlerDetail(b, now, tz, plan = null, tariff = null) {
    const T = TERAZ_BOJLER_TEXTS;
    const den = dnes(b, now, tz);
    const teraz = localMinutes(now, tz);
    const sVt = maDrahu(tariff, localDateKey(now, tz));
    const jeDraha = drahaDna(tariff, localDateKey(now, tz));
    const e = den ? energiaDna(den, tariff, teraz) : { slnko: 0, siet: 0, vt: 0 };
    return {
        nadpis: T.meno,
        pod: podDetail(b, den, now, tz, tariff) + prikon(b, now),
        varovanie: teplomerVarovanie(b, now, tz),
        ...velkeAVeta(b, plan, now, teraz, sVt),
        termin: terminOs(b),
        ...m2Casti(b, den, now, tz, tariff),
        voda: krivkaBojlera(b),
        rezim: { rucne: b.rucne, popis: b.rucne ? T.rezim.popisRucne : T.rezim.popisAppka },
        pas: pasDna(den, teraz, tariff, plan, zoSieteKvoliTerminu(b, plan)),
        energia: casti(e, sVt),
        spolu: spoluKwh(casti(e, sVt)),
        hrial: velke([hrialText(den), vceraText(b, localDateKey(now, tz))].filter(Boolean).join(' · ')),
        dni: dniBojlera(b, den ? e : null, localDateKey(now, tz)),
        behyNadpis: PANEL_TEXTS.behy,
        behyPocet: den?.behy.length ? PANEL_TEXTS.dnes(den.behy.length) : '',
        behy: den ? den.behy.map((x) => behRiadok(x, { b, den, now, tz, jeDraha, sVt })) : [],
    };
}
