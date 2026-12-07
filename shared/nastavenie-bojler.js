// Nastavenie › Čo máš doma › Bojler (docs/navrhy/bojler-prebytky.html, časť 4; ohrev M2 docs/navrhy/bojler-m2.html, 2. 12. 2026):
// teplá voda (teplota, objem, kedy musí byť teplá, Pri slnku najviac), stav zásuvky, čo sa appka naučila, teplomer a skript
// do zásuvky. Len pri meraní cez Huawei Northbound (iné zdroje elektromer nemajú) a s bojlerom medzi spotrebičmi. Čistá
// funkcia - stav dostane, texty vráti.

import { BOJLER_M2, BOJLER_TERMIN, REZIMY_M2 } from './config.js';
import { bojlerStav } from './bojler.js';
import { posunHranicu, stupne, vodaTeraz } from './bojler-voda.js';
import { posunObjem, posunTermin } from './bojler-termin.js';
import { menoOdberu, posunNajnizsiu, posunSlnko } from './bojler-m2.js';
import { dovodTichaText, kedy, TEPLOMER_TEXTS } from './teplomer.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { isObj } from './valid.js';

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
    intro: 'Ray-mon hreje tak, aby bola voda pripravená na vaše zvyčajné odbery, čo najlacnejšie: najprv slnko, potom lacnejšia sieť, a čo najneskôr.',
    zasuvka: 'Zásuvka',
    nikdy: 'ešte sa neozvala',
    stavy: {
        hreje: 'hreje',
        caka: 'čaká',
        hotovo: 'voda nahriata',
        vypnuty: 'vypnutý ručne',
    },
    mlci: 'neozvala sa od',
    zapne: (/** @type {string} */ cas) => `zapne o ${cas}`,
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
        ip: 'Adresa teplomera v domácej sieti',
        heslo: 'Heslo teplomera (meno admin)',
        pozn: 'Heslo appka neuloží, ide len do skriptu zásuvky.',
        chyba: /** @type {[string, string]} */ (['Doplň adresu a heslo teplomera.', 'Doplňte adresu a heslo teplomera.']),
    },
    /** Teplota plného bojlera - hranica, ktorú stráži zásuvka (docs/navrhy/bojler-hranica.html, H2 + D1). */
    hranica: {
        label: 'Teplota vody',
        vypnuta: 'po termostat',
        bez: 'bez hranice hreje až po termostat',
        small: 'toľko má plný bojler na čidle',
        menej: 'Teplota vody: menej',
        viac: 'Teplota vody: viac',
        chyba: /** @type {[string, string]} */ ([
            'Hranicu sa nepodarilo uložiť, skús znova.',
            'Hranicu sa nepodarilo uložiť, skúste znova.',
        ]),
    },
    /** Kedy musí byť voda teplá (docs/navrhy/bojler-m2.html): plný bojler v čase a učenie navyše, alebo len učenie. */
    kedy: { label: 'Kedy musí byť teplá?', istota: 'Istota do času', ucenie: 'Len učenie' },
    /** Termín „Istoty“ (docs/navrhy/bojler-termin.html). */
    termin: {
        label: 'Istota do',
        small: 'plný bojler každý deň najneskôr vtedy, učenie navyše',
        menej: 'Istota do: skôr',
        viac: 'Istota do: neskôr',
    },
    /** Objem bojlera: energia plného bojlera (shared/bojler-m2.js). */
    objem: {
        label: 'Objem bojlera',
        nezadany: 'nezadaný',
        small: 'z typového štítku',
        zadaj: /** @type {[string, string]} */ ([
            `zadaj ho - kým nie je, appka ráta s ${BOJLER_TERMIN.objemStartL} l`,
            `zadajte ho - kým nie je, appka ráta s ${BOJLER_TERMIN.objemStartL} l`,
        ]),
        menej: 'Objem bojlera: menej',
        viac: 'Objem bojlera: viac',
    },
    /** Najnižšia teplota vody (docs/navrhy/bojler-najnizsia.html): pod ňou bojler dohreje, v drahej sieti nie. */
    najnizsia: {
        label: 'Najnižšia teplota',
        small: 'pod toľko na čidle hneď dohreje, v drahej sieti počká',
        menej: 'Najnižšia teplota: menej',
        viac: 'Najnižšia teplota: viac',
    },
    /** Najvyššia teplota pri ohreve zo slnka navyše (docs/navrhy/bojler-m2.html, 2.3). */
    slnko: {
        label: 'Pri slnku najviac',
        small: 'zo slnka priamo nahreje navyše až sem, nie nad termostat',
        menej: 'Pri slnku najviac: menej',
        viac: 'Pri slnku najviac: viac',
    },
    /** Čo sa appka naučila z odberov (BojlerM2). */
    ucenie: {
        label: 'Čo sa appka naučila',
        nic: 'zatiaľ žiadny zvyčajný odber - učí sa',
        priemer: (/** @type {string} */ kwh) => `priemerne ${kwh} kWh denne`,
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
    const od = stav === 'caka' && b.termin?.od != null ? `, ${T.zapne(minutesToTimeStr(b.termin.od))}` : '';
    return { tone: 'ok', text: `${kedy(b.kontaktAt, now, tz)} · ${T.stavy[stav]}${vykon}${od}` };
}

/**
 * Čo sa stalo s „Skopíruj skript“: pripravuje, je v schránke (či na ručné skopírovanie), nevyšlo, chýba heslo teplomera.
 * @param {BojlerSkript} sk @param {(t: string | [string, string]) => string} v text v tóne appky
 * @returns {{ text: string, chyba: boolean } | null}
 */
function spravaSkriptu(sk, v) {
    const T = BOJLER_TEXTS;
    const text = { nic: '', robim: T.robim, hotovo: v(sk.schranka ? T.hotovo : T.rucne), chyba: v(T.chyba), teplomer: v(T.teplomer.chyba) }[
        sk.stav
    ];
    return text ? { text, chyba: sk.stav === 'chyba' || sk.stav === 'teplomer' } : null;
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
    return { tone: 'ok', text: h === null ? text : `${text} · hranica ${stupne(h)}` };
}

/**
 * Riadok Teplota vody: hodnota, čo znamená a či sa dá ísť nižšie a vyššie (posunHranicu). Len keď sa zásuvka už ozvala -
 * hranicu drží Worker pri jej stave.
 * @param {BojlerInfo | null} b @param {'uklada' | 'chyba' | null} stav @param {(t: string | [string, string]) => string} v
 */
function riadokHranice(b, stav, v) {
    if (!b) return null;
    const T = BOJLER_TEXTS.hranica;
    const h = b.hranica ?? null;
    return {
        label: T.label,
        small: h === null ? T.bez : T.small,
        value: h === null ? T.vypnuta : stupne(h),
        menej: h !== null && stav !== 'uklada',
        viac: posunHranicu(h, 1) !== h && stav !== 'uklada',
        menejL: T.menej,
        viacL: T.viac,
        chyba: stav === 'chyba' ? v(T.chyba) : '',
    };
}

/**
 * Riadok s hodnotou a tlačidlami menej a viac (Teplota vody, Objem bojlera, Istota do, Pri slnku najviac).
 * @typedef {{ label: string, small: string, value: string, menej: boolean, viac: boolean, menejL: string, viacL: string }} RiadokKrok
 */
/**
 * Nastavenie teplej vody, ktoré drží Worker (`/bojler-termin`).
 * @typedef {{ termin: number, objem: number | null, rezim: import('./config.js').RezimM2, slnkoC: number, najnizsiaC: number }} TeplaVoda
 */

/**
 * Nastavenie teplej vody, ako ho appka ukáže (posledné od Workera; starší Worker termín ani M2 nemá - predvolené, objem nezadaný).
 * @param {BojlerInfo} b @returns {TeplaVoda}
 */
export const terminObjem = (b) => ({
    termin: b.termin?.min ?? BOJLER_TERMIN.predvolenyMin,
    objem: b.termin?.objem ?? null,
    rezim: b.m2?.rezim ?? 'istota',
    slnkoC: b.m2?.slnkoC ?? BOJLER_M2.slnkoC,
    najnizsiaC: b.m2?.najnizsiaC ?? BOJLER_M2.najnizsiaC,
});

/**
 * Stav bojlera s iným nastavením teplej vody - kým ho Worker potvrdí. Od staršieho Workera bez termínu začne s plánom,
 * ktorý nič nehovorí.
 * @param {BojlerInfo} b @param {TeplaVoda} t @returns {BojlerInfo}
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
    return {
        ...b,
        termin: { ...(b.termin ?? prazdny), min: t.termin, objem: t.objem },
        ...(b.m2 ? { m2: { ...b.m2, rezim: t.rezim, slnkoC: t.slnkoC, najnizsiaC: t.najnizsiaC } } : {}),
    };
}

/**
 * Teplá voda (docs/navrhy/bojler-m2.html, časť 6): Najnižšia teplota (docs/navrhy/bojler-najnizsia.html, hneď pod Teplotou
 * vody), Objem bojlera, Kedy musí byť teplá? (Istota do času / Len učenie), pri Istote čas, Pri slnku najviac. Len keď sa
 * zásuvka už ozvala - drží ich Worker pri jej stave. `chyba` po neúspešnom uložení.
 * @param {BojlerInfo | null} b @param {'uklada' | 'chyba' | null | undefined} stav @param {(t: string | [string, string]) => string} v
 * @returns {{ najnizsia: RiadokKrok, objem: RiadokKrok, kedy: { label: string, volby: Array<{ id: string, label: string, on: boolean }> },
 *   termin: RiadokKrok | null, slnko: RiadokKrok, chyba: string } | null}
 */
export function riadkyTerminu(b, stav, v) {
    if (!b) return null;
    const T = BOJLER_TEXTS;
    const { termin, objem, rezim, slnkoC, najnizsiaC } = terminObjem(b);
    const volne = stav !== 'uklada';
    return {
        najnizsia: riadokNajnizsej(najnizsiaC, volne),
        objem: {
            label: T.objem.label,
            small: objem === null ? v(T.objem.zadaj) : T.objem.small,
            value: objem === null ? T.objem.nezadany : `${objem} l`,
            menej: volne && objem !== null,
            viac: volne && posunObjem(objem, 1) !== objem,
            menejL: T.objem.menej,
            viacL: T.objem.viac,
        },
        kedy: { label: T.kedy.label, volby: REZIMY_M2.map((id) => ({ id, label: T.kedy[id], on: id === rezim })) },
        termin:
            rezim === 'istota'
                ? {
                      label: T.termin.label,
                      small: T.termin.small,
                      value: minutesToTimeStr(termin),
                      menej: volne && posunTermin(termin, -1) !== termin,
                      viac: volne && posunTermin(termin, 1) !== termin,
                      menejL: T.termin.menej,
                      viacL: T.termin.viac,
                  }
                : null,
        slnko: {
            label: T.slnko.label,
            small: T.slnko.small,
            value: stupne(slnkoC),
            menej: volne && posunSlnko(slnkoC, -1) !== slnkoC,
            viac: volne && posunSlnko(slnkoC, 1) !== slnkoC,
            menejL: T.slnko.menej,
            viacL: T.slnko.viac,
        },
        chyba: stav === 'chyba' ? v(T.terminChyba) : '',
    };
}

/**
 * Riadok Najnižšia teplota (docs/navrhy/bojler-najnizsia.html). @param {number} c @param {boolean} volne kým sa neukladá
 * @returns {RiadokKrok}
 */
function riadokNajnizsej(c, volne) {
    const T = BOJLER_TEXTS.najnizsia;
    return {
        label: T.label,
        small: T.small,
        value: stupne(c),
        menej: volne && posunNajnizsiu(c, -1) !== c,
        viac: volne && posunNajnizsiu(c, 1) !== c,
        menejL: T.menej,
        viacL: T.viac,
    };
}

/**
 * Riadok Čo sa appka naučila: zvyčajné odbery pracovných dní a ako často (z 7 dní) a priemerná energia bojlera za posledné dni.
 * Od staršieho Workera (bez M2) null. @param {BojlerInfo | null} b
 */
export function ucenieRiadok(b) {
    if (!b?.m2) return null;
    const T = BOJLER_TEXTS.ucenie;
    const odbery = b.m2.prac.map((u, i) => `${i ? '' : 'odber '}${menoOdberu(u.od)} ${Math.round(u.f * 7)} zo 7${i ? '' : ' dní'}`);
    const dni = (b.dni ?? []).slice(-7);
    const priemer = dni.length ? T.priemer(fmt1(dni.reduce((a, d) => a + d.wh, 0) / dni.length / 1000)) : '';
    return { label: T.label, small: [odbery.length ? odbery.join(', ') : T.nic, priemer].filter(Boolean).join(' · ') };
}

/**
 * Teplomer v sekcii bojlera: prepínač so stavom teploty, adresa a heslo.
 * @param {BojlerInfo | null} b @param {Teplomer} tp
 * @param {{ now: Date, site: { timezone: string } }} s
 */
function teplomerSekcia(b, tp, s) {
    const T = BOJLER_TEXTS.teplomer;
    return {
        label: T.label,
        small: stavTeplomera(b, tp.on, s.now, s.site.timezone),
        on: tp.on,
        ip: tp.ip,
        ipLabel: T.ip,
        hesloLabel: T.heslo,
        pozn: T.pozn,
    };
}

/**
 * Sekcia bojlera, alebo null, keď sa riadiť nedá (iný zdroj merania, bojler nie je doma).
 * @param {{ zdroj: { sposob: string } | null, doma: readonly string[], bojler: BojlerInfo | null,
 *   bojlerSkript: BojlerSkript, now: Date, site: { timezone: string }, voice: import('./messages-core.js').Voice, teplomer?: Teplomer,
 *   bojlerHranica?: 'uklada' | 'chyba' | null, bojlerTermin?: 'uklada' | 'chyba' | null }} s
 */
export function bojlerSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound' || !s.doma.includes('bojler')) return null;
    const T = BOJLER_TEXTS;
    const b = s.bojler;
    const v = (/** @type {string | [string, string]} */ t) => inVoice(t, s.voice);
    const sk = s.bojlerSkript;
    // `?? `: starý web/state.js z cache po nasadení teplomer nemá (CLAUDE.md, Nasadenie a cache).
    const tp = s.teplomer ?? teplomerZ(null);
    return {
        intro: T.intro,
        hranica: riadokHranice(b, s.bojlerHranica ?? null, v),
        termin: riadkyTerminu(b, s.bojlerTermin, v),
        zasuvka: T.zasuvka,
        stav: stavRiadenia(b, s.now, s.site.timezone),
        ucenie: ucenieRiadok(b),
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: spravaSkriptu(sk, v),
        // S1: teplomer v telefóne vypnutý, hoci zásuvka teplotu posielala - skript bez neho by ju prestal posielať.
        bezTeplomera: !tp.on && b?.voda ? TEPLOMER_TEXTS.skript : '',
        teplomer: teplomerSekcia(b, tp, s),
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
