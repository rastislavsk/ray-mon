// Nastavenie › Čo máš doma › Bojler na prebytky (docs/navrhy/bojler-prebytky.html, časť 4): prahy,
// stav zásuvky a skript do nej. Len pri meraní cez Huawei Northbound (iné zdroje elektromer
// nemajú) a s bojlerom medzi spotrebičmi. Čistá funkcia - stav dostane, texty vráti.

import { BOJLER, BOJLER_TERMIN } from './config.js';
import { bojlerStav } from './bojler.js';
import { posunHranicu, stupne, vodaTeraz } from './bojler-voda.js';
import { posunObjem, posunTermin } from './bojler-termin.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { localDateKey, localMinutes } from './solar.js';
import { isObj } from './valid.js';

/** @typedef {import('./bojler.js').Prahy} Prahy */
/** @typedef {import('./bojler.js').BojlerInfo} BojlerInfo */
/**
 * Príprava skriptu: `nic` ešte nebola, `robim` appka pýta pečať, `hotovo` skript je v schránke
 * (a v `text` na ručné skopírovanie), `chyba` nevyšlo, `teplomer` chýba adresa či heslo teplomera.
 * @typedef {{ stav: 'nic' | 'robim' | 'hotovo' | 'chyba' | 'teplomer', text: string, schranka: boolean }} BojlerSkript
 */
/**
 * Teplomer v bojleri (docs/navrhy/bojler-teplota.html, N2): či ho človek má a jeho adresa v domácej sieti. Heslo
 * appka nedrží - je len v poli formulára a v skripte.
 * @typedef {{ on: boolean, ip: string }} Teplomer
 */

/** Teplomer z úložiska, alebo vypnutý bez adresy. @param {unknown} raw @returns {Teplomer} */
export function teplomerZ(raw) {
    const o = isObj(raw) ? /** @type {Record<string, unknown>} */ (raw) : {};
    return { on: o.on === true, ip: typeof o.ip === 'string' ? o.ip.slice(0, 63) : '' };
}

/** @param {string | [string, string]} t @param {import('./messages-core.js').Voice} voice */
const inVoice = (t, voice) => (typeof t === 'string' ? t : t[polite(voice) ? 1 : 0]);

export const BOJLER_TEXTS = {
    intro: 'Zásuvka Shelly s bojlerom ho zapne, keď strecha posiela do siete dosť, a vypne, keď prebytok klesne. Beží aj bez telefónu.',
    zap: 'Zapni od',
    vyp: 'Vypni pod',
    prahSmall: 'prebytok bez bojlera, dve merania po sebe',
    menej: 'Menej',
    viac: 'Viac',
    zasuvka: 'Zásuvka',
    nikdy: 'ešte sa neozvala',
    stavy: {
        hreje: 'hreje',
        caka: 'čaká na prebytok',
        hotovo: 'voda nahriata',
        vypnuty: 'vypnutý ručne',
    },
    mlci: 'neozvala sa od',
    ine: /** @type {[string, string]} */ ([
        'Zásuvka má prahy {zap} a {vyp} kW. Skopíruj skript znova.',
        'Zásuvka má prahy {zap} a {vyp} kW. Skopírujte skript znova.',
    ]),
    tlacidlo: /** @type {[string, string]} */ (['Skopíruj skript do zásuvky', 'Skopírovať skript do zásuvky']),
    robim: 'Pripravujem skript…',
    hotovo: /** @type {[string, string]} */ ([
        'Skript je v schránke. Vlož ho do zásuvky podľa krokov nižšie.',
        'Skript je v schránke. Vložte ho do zásuvky podľa krokov nižšie.',
    ]),
    rucne: /** @type {[string, string]} */ ([
        'Schránka nie je dostupná. Skopíruj skript z poľa nižšie.',
        'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.',
    ]),
    chyba: /** @type {[string, string]} */ ([
        'Skript sa nepodarilo pripraviť. Skús to znova o chvíľu.',
        'Skript sa nepodarilo pripraviť. Skúste to znova o chvíľu.',
    ]),
    teplomer: {
        label: 'Mám teplomer v bojleri',
        small: 'zásuvka prečíta teplotu vody zo Shelly s Add-onom',
        voda: (/** @type {string} */ t, /** @type {string} */ kedy) => `voda ${t} o ${kedy}`,
        mlci: (/** @type {string} */ kedy) => `neodpovedá od ${kedy} – skontroluj adresu a heslo`,
        caka: 'zatiaľ bez teploty – vlož skript do zásuvky znova',
        /** Teplota neprišla a zásuvka povedala prečo (docs/navrhy/bojler-teplomer-dovod.html, dovodTicha). */
        bezOd: (/** @type {string} */ kedy, /** @type {string} */ dovod) => `bez teploty od ${kedy} – ${dovod}`,
        bezNikdy: (/** @type {string} */ dovod) => `zatiaľ bez teploty – ${dovod}`,
        /** @type {Record<string, string>} */
        dovody: {
            bez: 'skript v zásuvke je bez teplomera, skopíruj nový so zapnutým teplomerom',
            heslo: 'teplomer odmieta heslo, skopíruj skript so správnym heslom',
            siet: 'teplomer v sieti neodpovedá, skontroluj adresu a či má prúd',
            snimac: 'teplomer nečíta snímač, skontroluj Add-on a kábel snímača',
            odpoved: 'teplomer poslal nezrozumiteľnú odpoveď',
        },
        http: (/** @type {string} */ kod) => `teplomer vrátil chybu ${kod}`,
        ip: 'Adresa teplomera v domácej sieti',
        heslo: 'Heslo teplomera (meno admin)',
        pozn: 'Heslo appka neuloží, ide len do skriptu zásuvky.',
        chyba: /** @type {[string, string]} */ (['Doplň adresu a heslo teplomera.', 'Doplňte adresu a heslo teplomera.']),
    },
    /** Hranica teploty (docs/navrhy/bojler-hranica.html, H2 + D1). */
    hranica: {
        label: 'Hriať do',
        vypnuta: 'vypnutá',
        bez: 'hreje až po termostat',
        znova: (/** @type {string} */ t) => `znova zapne pod ${t}`,
        menej: 'Hriať do: menej',
        viac: 'Hriať do: viac',
        chyba: /** @type {[string, string]} */ ([
            'Hranicu sa nepodarilo uložiť, skús znova.',
            'Hranicu sa nepodarilo uložiť, skúste znova.',
        ]),
    },
    /** Termín nahriatia (docs/navrhy/bojler-termin.html). */
    termin: {
        label: 'Nahriata do',
        small: 'keď slnko nestačí, aj zo siete',
        bez: 'podľa naučenej spotreby, odhad',
        menej: 'Nahriata do: skôr',
        viac: 'Nahriata do: neskôr',
    },
    /** Objem bojlera (R2): rýchlosť ohrevu, kým sa appka nenaučí z behov. */
    objem: {
        label: 'Objem bojlera',
        nezadany: 'nezadaný',
        small: 'kým sa appka nenaučí rýchlosť ohrevu',
        zadaj: /** @type {[string, string]} */ (['zadaj objem pre presnejší odhad', 'zadajte objem pre presnejší odhad']),
        naucena: (/** @type {string} */ r) => `naučené: ohrev ${r} °C za hodinu`,
        menej: 'Objem bojlera: menej',
        viac: 'Objem bojlera: viac',
    },
    terminChyba: /** @type {[string, string]} */ (['Nepodarilo sa uložiť, skús znova.', 'Nepodarilo sa uložiť, skúste znova.']),
    kroky: /** @type {Array<[string, string]>} */ ([
        [
            'V prehliadači otvor zásuvku cez jej adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte zásuvku cez jej adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        [
            'V zásuvke vypni rozvrhy, ktoré bojler zapínajú či vypínajú. Inak by sa s riadením bili.',
            'V zásuvke vypnite rozvrhy, ktoré bojler zapínajú či vypínajú. Inak by sa s riadením bili.',
        ],
        ['Riadenie vypneš tak, že skript v zásuvke zastavíš.', 'Riadenie vypnete tak, že skript v zásuvke zastavíte.'],
    ]),
};

/** Čas kontaktu: „o 10:32“ dnes, inak aj s dátumom. @param {number} at @param {Date} now @param {string} tz */
function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

/**
 * Riadok o zásuvke: kedy sa ozvala a čo robí bojler; tón ako stav merania (`ok` beží, `stale`
 * mlčí, `wait` ešte sa neozvala - tlmené). Píše ho okno bojlera aj riadok Riadenie zo zásuvky v Čo máš doma.
 * @param {BojlerInfo | null} b @param {Date} now @param {string} tz
 */
export function stavRiadenia(b, now, tz) {
    const T = BOJLER_TEXTS;
    if (!b) return { tone: 'wait', text: T.nikdy };
    const stav = bojlerStav(b, now.getTime());
    if (stav === 'mlci') return { tone: 'stale', text: `${T.mlci} ${kedy(b.kontaktAt, now, tz)}` };
    const vykon = stav === 'hreje' ? ` ${fmt1(b.w / 1000)} kW` : '';
    const prebytok = stav === 'caka' && b.prebytokKw !== null ? ` (teraz ${fmt1(b.prebytokKw)} kW)` : '';
    return { tone: 'ok', text: `${kedy(b.kontaktAt, now, tz)} · ${T.stavy[stav]}${vykon}${prebytok}` };
}

/**
 * Prečo zásuvka teplotu neposlala, slovom (docs/navrhy/bojler-teplomer-dovod.html), alebo '' - dôvod nie je či ho starší
 * skript nevie povedať. @param {BojlerInfo | null} b
 */
function dovodTichaText(b) {
    const T = BOJLER_TEXTS.teplomer;
    const d = b?.vodaTicho ?? '';
    return d.startsWith('http:') ? T.http(d.slice('http:'.length)) : (T.dovody[d] ?? '');
}

/**
 * Riadok pod prepínačom teplomera: posledná teplota, alebo odkedy je bez teploty a prečo; bez teplomera čo robí.
 * @param {BojlerInfo | null} b @param {boolean} on @param {Date} now @param {string} tz
 */
function stavTeplomera(b, on, now, tz) {
    const T = BOJLER_TEXTS.teplomer;
    const voda = b ? vodaTeraz(b, now.getTime()) : null;
    if (voda) return T.voda(stupne(voda.t), kedy(voda.at, now, tz));
    const dovod = dovodTichaText(b);
    if (b?.voda) return dovod ? T.bezOd(kedy(b.voda.at, now, tz), dovod) : T.mlci(kedy(b.voda.at, now, tz));
    if (!on) return T.small;
    return dovod ? T.bezNikdy(dovod) : T.caka;
}

/**
 * Riadok Teplomer v Čo máš doma (pri zapnutom teplomeri): posledná teplota s hranicou, odkedy mlčí, alebo že teplotu ešte
 * nemá. @param {BojlerInfo | null} b @param {Date} now @param {string} tz @returns {{ tone: string, text: string }}
 */
export function teplomerRiadok(b, now, tz) {
    const voda = b ? vodaTeraz(b, now.getTime()) : null;
    const text = stavTeplomera(b, true, now, tz);
    if (!voda) return { tone: b?.voda || dovodTichaText(b) ? 'stale' : 'wait', text };
    const h = b?.hranica ?? null;
    return { tone: 'ok', text: h === null ? text : `${text} · ${BOJLER_TEXTS.hranica.label.toLowerCase()} ${stupne(h)}` };
}

/**
 * Riadok Hriať do: hodnota, čo z nej plynie a či sa dá ísť nižšie a vyššie (posunHranicu). Len keď sa zásuvka už ozvala -
 * hranicu drží Worker pri jej stave.
 * @param {BojlerInfo | null} b @param {'uklada' | 'chyba' | null} stav @param {(t: string | [string, string]) => string} v
 */
function riadokHranice(b, stav, v) {
    if (!b) return null;
    const T = BOJLER_TEXTS.hranica;
    const h = b.hranica ?? null;
    return {
        label: T.label,
        small: h === null ? T.bez : T.znova(stupne(h - BOJLER.vodaHystC)),
        value: h === null ? T.vypnuta : stupne(h),
        menej: h !== null && stav !== 'uklada',
        viac: posunHranicu(h, 1) !== h && stav !== 'uklada',
        menejL: T.menej,
        viacL: T.viac,
        chyba: stav === 'chyba' ? v(T.chyba) : '',
    };
}

/**
 * Riadok s hodnotou a tlačidlami menej a viac (Hriať do, Nahriata do, Objem bojlera).
 * @typedef {{ label: string, small: string, value: string, menej: boolean, viac: boolean, menejL: string, viacL: string }} RiadokKrok
 */

/**
 * Termín a objem, ako ich appka ukáže (posledné od Workera; starší Worker termín nemá - predvolený, objem nezadaný).
 * @param {BojlerInfo} b
 */
export const terminObjem = (b) => ({ termin: b.termin?.min ?? BOJLER_TERMIN.predvolenyMin, objem: b.termin?.objem ?? null });

/**
 * Stav bojlera s inými hodnotami termínu a objemu - kým ich Worker potvrdí. Od staršieho Workera bez termínu začne s plánom,
 * ktorý nič nehovorí.
 * @param {BojlerInfo} b @param {{ termin: number, objem: number | null }} t @returns {BojlerInfo}
 */
export function sTerminom(b, t) {
    /** @type {import('./bojler.js').TerminInfo} */
    const prazdny = {
        min: t.termin,
        objem: t.objem,
        rychlost: BOJLER_TERMIN.rychlostC,
        zdroj: 'odhad',
        najneskor: null,
        stvrte: [],
        od: null,
        dohreje: null,
        nasilu: false,
        nestihla: false,
        hotova: false,
    };
    return { ...b, termin: { ...(b.termin ?? prazdny), min: t.termin, objem: t.objem } };
}

/**
 * Riadky termínu (docs/navrhy/bojler-termin.html): Nahriata do vždy, Objem bojlera len s teplomerom - bez neho sa ráta
 * z naučenej spotreby (R3). Len keď sa zásuvka už ozvala - drží ich Worker pri jej stave. `chyba` po neúspešnom uložení.
 * @param {BojlerInfo | null} b @param {boolean} sTeplomerom @param {'uklada' | 'chyba' | null | undefined} stav
 * @param {(t: string | [string, string]) => string} v
 * @returns {{ termin: RiadokKrok, objem: RiadokKrok | null, chyba: string } | null}
 */
export function riadkyTerminu(b, sTeplomerom, stav, v) {
    if (!b) return null;
    const T = BOJLER_TEXTS;
    const { termin, objem } = terminObjem(b);
    const volne = stav !== 'uklada';
    return {
        termin: {
            label: T.termin.label,
            small: sTeplomerom ? T.termin.small : T.termin.bez,
            value: minutesToTimeStr(termin),
            menej: volne && posunTermin(termin, -1) !== termin,
            viac: volne && posunTermin(termin, 1) !== termin,
            menejL: T.termin.menej,
            viacL: T.termin.viac,
        },
        objem: sTeplomerom ? riadokObjemu(b, objem, volne, v) : null,
        chyba: stav === 'chyba' ? v(T.terminChyba) : '',
    };
}

/**
 * Riadok Objem bojlera: hodnota a čo z nej plynie - naučená rýchlosť ohrevu, alebo že sa objem používa, kým sa appka nenaučí.
 * @param {BojlerInfo} b @param {number | null} objem @param {boolean} volne neukladá sa @param {(t: string | [string, string]) => string} v
 * @returns {RiadokKrok}
 */
function riadokObjemu(b, objem, volne, v) {
    const T = BOJLER_TEXTS.objem;
    const naucena = b.termin?.zdroj === 'naucena' ? b.termin.rychlost : null;
    return {
        label: T.label,
        small: naucena !== null ? T.naucena(fmt1(naucena)) : objem === null ? v(T.zadaj) : T.small,
        value: objem === null ? T.nezadany : `${objem} l`,
        menej: volne && objem !== null,
        viac: volne && posunObjem(objem, 1) !== objem,
        menejL: T.menej,
        viacL: T.viac,
    };
}

/**
 * Teplomer v sekcii bojlera: prepínač so stavom teploty, adresa, heslo a hranica teploty.
 * @param {BojlerInfo | null} b @param {Teplomer} tp
 * @param {{ now: Date, site: { timezone: string }, bojlerHranica?: 'uklada' | 'chyba' | null }} s
 * @param {(t: string | [string, string]) => string} v
 */
function teplomerSekcia(b, tp, s, v) {
    const T = BOJLER_TEXTS.teplomer;
    return {
        label: T.label,
        small: stavTeplomera(b, tp.on, s.now, s.site.timezone),
        on: tp.on,
        ip: tp.ip,
        ipLabel: T.ip,
        hesloLabel: T.heslo,
        pozn: T.pozn,
        hranica: riadokHranice(b, s.bojlerHranica ?? null, v),
    };
}

/**
 * Sekcia bojlera, alebo null, keď sa riadiť nedá (iný zdroj merania, bojler nie je doma).
 * @param {{ zdroj: { sposob: string } | null, doma: readonly string[], bojler: BojlerInfo | null, bojlerPrahy: Prahy,
 *   bojlerSkript: BojlerSkript, now: Date, site: { timezone: string }, voice: import('./messages-core.js').Voice, teplomer?: Teplomer,
 *   bojlerHranica?: 'uklada' | 'chyba' | null, bojlerTermin?: 'uklada' | 'chyba' | null }} s
 */
export function bojlerSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound' || !s.doma.includes('bojler')) return null;
    const T = BOJLER_TEXTS;
    const p = s.bojlerPrahy;
    const prah = (/** @type {'zapKw' | 'vypKw'} */ k, /** @type {string} */ label) => ({
        key: k,
        label,
        value: `${fmt1(p[k])} kW`,
        menej: p[k] > BOJLER.minKw + (k === 'zapKw' ? BOJLER.medzeraKw : 0) + 1e-9,
        viac: p[k] < BOJLER.maxKw - (k === 'vypKw' ? BOJLER.medzeraKw : 0) - 1e-9,
    });
    const b = s.bojler;
    const v = (/** @type {string | [string, string]} */ t) => inVoice(t, s.voice);
    const ine =
        b && Math.abs(b.prahy.zapKw - p.zapKw) + Math.abs(b.prahy.vypKw - p.vypKw) > 1e-9
            ? v(T.ine).replace('{zap}', fmt1(b.prahy.zapKw)).replace('{vyp}', fmt1(b.prahy.vypKw))
            : '';
    const sk = s.bojlerSkript;
    const sprava = {
        nic: '',
        robim: T.robim,
        hotovo: v(sk.schranka ? T.hotovo : T.rucne),
        chyba: v(T.chyba),
        teplomer: v(T.teplomer.chyba),
    }[sk.stav];
    // `?? `: starý web/state.js z cache po nasadení teplomer nemá (CLAUDE.md, Nasadenie a cache).
    const tp = s.teplomer ?? teplomerZ(null);
    return {
        intro: T.intro,
        prahSmall: T.prahSmall,
        menej: T.menej,
        viac: T.viac,
        prahy: [prah('zapKw', T.zap), prah('vypKw', T.vyp)],
        zasuvka: T.zasuvka,
        stav: stavRiadenia(b, s.now, s.site.timezone),
        ine,
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: sprava ? { text: sprava, chyba: sk.stav === 'chyba' || sk.stav === 'teplomer' } : null,
        teplomer: teplomerSekcia(b, tp, s, v),
        termin: riadkyTerminu(b, tp.on, s.bojlerTermin, v),
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
