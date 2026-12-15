// Nastavenie › Čo máš doma (docs/navrhy/nastavenie-co-mas-doma.html, A + L5b + P1 + P3, 27. 11. 2026; čistejšie
// docs/navrhy/nastavenie-doma-cisto.html, P1 + R2, 29. 11. 2026): zoznam vecí s prepínačom, podnadpis počtom vecí a meno
// zapnutej veci otvorí jej okno - oznámenia a všetky pripojenia (zásuvka Shelly, riadenie bojlera, teplomer, Shelly
// klimatizácie, Shelly pri wallboxe a oznámenia auta) pod sebou. Pripojenia sú len pri meraní Huawei Northbound - stav drží Durable Object účtu.
// Čistá funkcia - stav dostane, texty vráti.

import { ZASUVKA } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { klimaUkaz } from './klima.js';
import { voiceTexts } from './messages-core.js';
import { TERAZ_BEZI } from './messages-teraz.js';
import { AUTO_NABIJA_TEXTS, autoMeria } from './auto-nabija.js';
import { stavWallboxu, wallboxSekcia } from './nastavenie-auto.js';
import { bojlerSekcia, stavRiadenia, teplomerRiadok, terminObjem } from './nastavenie-bojler.js';
import { klimaSekcia, stavKlimy } from './nastavenie-klima.js';
import { pripojenieSvetla, SVETLO_NAST_TEXTS, svetloSekcia } from './svetlo.js';
import { IZBA_NAST_TEXTS, izbaSekcia, pripojenieIzby } from './izba.js';
import { pripojenieVonku, vonkuSekcia } from './nastavenie-vonku.js';
import { stavZasuvky, zasuvkaSekcia } from './nastavenie-zasuvka.js';
import { bojlerRiadeny, TERAZ_BOJLER_TEXTS } from './teraz-bojler.js';
import { DOMA_DEVICES } from './doma.js';
import { klucOkna, suhrnZasuviek, ZASUVKY_NAST_TEXTS, zasuvkaOkno, zasuvkyMeraju, zasuvkySekcia } from './nastavenie-zasuvky.js';

/**
 * Okná vecí v Nastavení (R2): jedno za vec - bojler, klimatizácia, svetlo, teplomer v izbe a vonku, auto, každý spotrebič so zásuvkou
 * a vlastné zásuvky; k tomu okno jednej vlastnej zásuvky `zv:<kľúč>` (docs/navrhy/spotrebice-vlastne.html).
 */
export const NS_OKNA = /** @type {const} */ (['bojler', 'klima', 'svetlo', 'izba', 'vonku', 'auto', 'zasuvky', ...ZASUVKA.veci]);
/** @typedef {(typeof NS_OKNA)[number] | `zv:${string}`} NsOkno */

/**
 * Okno z hodnoty (krok navigácie, `data-ns-okno`): známe okno veci či okno vlastnej zásuvky, inak null.
 * @param {unknown} v @returns {NsOkno | null}
 */
export function nsOkno(v) {
    if (typeof v !== 'string') return null;
    return NS_OKNA.find((o) => o === v) ?? (klucOkna(v) ? /** @type {NsOkno} */ (v) : null);
}

export const DOMA_TEXTS = {
    /** V Čo máš doma sa auto volá celým menom, inde v appke ostáva „Auto“. @type {Record<string, string>} */
    nazvy: {
        auto: 'Elektromobil',
        klima: 'Klimatizácia',
        svetlo: 'Svetlo',
        izba: 'Teplomer v izbe',
        vonku: 'Teplomer vonku',
        zasuvky: ZASUVKY_NAST_TEXTS.nazov,
    },
    nic: 'zatiaľ nič',
    /** Podnadpis (P1): počet zapnutých vecí, pri jednej jej meno - musí sa zmestiť na jeden riadok. */
    pocet: (/** @type {number} */ n) => `${n} ${n < 5 ? 'veci' : 'vecí'}`,
    neozyva: (/** @type {string} */ co) => `${co} sa neozýva`,
    neozyvaju: (/** @type {number} */ n) => `${n} sa neozývajú`,
    note: 'Plán dňa a ranné oznámenie rátajú len so zapnutým.',
    /** Prečo sa vec vypnúť nedá (L5b): kým sa jej zariadenie ozýva, karta Teraz ju ukazuje. */
    zamknute: {
        bojler: 'riadi ho zásuvka',
        klima: 'číta ju Shelly',
        svetlo: 'žiarovka je pripojená',
        izba: 'teplomer je pripojený',
        vonku: 'teplomer je pripojený',
        auto: 'meria ho Shelly',
        zasuvky: 'ozývajú sa',
    },
    pripojenie: {
        zasuvka: 'Zásuvka Shelly',
        bojler: 'Riadenie zo zásuvky',
        teplomer: 'Teplomer',
        klima: 'Shelly, ktoré ju číta',
        svetlo: 'Žiarovka Shelly',
        izba: 'Teplomer Shelly H&T',
        vonku: 'Teplomer Shelly BLU H&T',
        wallbox: 'Shelly pri wallboxe',
        auto: 'Oznámenia o nabíjaní',
    },
    /** Nadpis prepínačov oznámení v okne veci. */
    oznamenia: 'Oznámenia',
    nepripojena: 'nepripojená',
    nepripojene: 'nepripojené',
    nepripojeny: 'nepripojený',
    bezi: (/** @type {number} */ w) => `beží · ${fmt1(w / 1000)} kW`,
    auto: { vypnute: 'vypnuté', oba: 'začiatok a koniec', z: 'začiatok', k: 'koniec' },
    /** Oznámenie o konci platí pre všetky zásuvky (jeden odber telefónu). */
    zasuvkaOznamPozn: 'platí pre všetky zásuvky spotrebičov',
};

/** @typedef {{ tone: string, text: string }} Stav */
/** @typedef {'zasuvka' | 'bojler' | 'teplomer' | 'klima' | 'svetlo' | 'izba' | 'vonku' | 'wallbox' | 'auto'} Cast */
/** @typedef {{ cast: Cast, label: string, stav: Stav }} Pripojenie */
/** @typedef {{ key: 'bojler' | 'bojlerTermin' | 'zasuvka' | 'z' | 'k', label: string, small: string, on: boolean }} OznamPrepinac */

/**
 * Stav, z ktorého sa sekcia skladá. Polia môžu chýbať: starý web/state.js z cache po nasadení ich nemá.
 * @typedef {{ zdroj: { sposob: string } | null, doma: readonly string[], now: Date, site: { timezone: string },
 *   voice: import('./messages-core.js').Voice, appSheet?: string | null,
 *   bojler: import('./bojler.js').BojlerInfo | null,
 *   bojlerSkript: import('./nastavenie-bojler.js').BojlerSkript, teplomer?: import('./nastavenie-bojler.js').Teplomer,
 *   bojlerHranica?: 'uklada' | 'chyba' | null, bojlerTermin?: 'uklada' | 'chyba' | null, bojlerOznam?: boolean, bojlerOznamStav?: 'uklada' | 'zakazane' | 'chyba' | null,
 *   bojlerTerminOznam?: boolean, bojlerTerminOznamStav?: 'uklada' | 'zakazane' | 'chyba' | null,
 *   klima?: { at: number } | null, klimaNast?: { ip: string }, klimaSkript?: import('./nastavenie-klima.js').KlimaSkript,
 *   zasuvky?: Record<string, import('./zasuvka.js').ZasuvkaInfo>, zasuvkaSkript?: import('./nastavenie-klima.js').KlimaSkript,
 *   zasuvkaOznam?: boolean, zasuvkaOznamStav?: 'uklada' | 'zakazane' | 'chyba' | null,
 *   autoNabija?: { at: number } | null, autoOznam?: { z: boolean, k: boolean }, autoOznamStav?: 'uklada' | 'zakazane' | 'chyba' | null,
 *   svetlo?: import('./svetlo.js').SvetloStav | null, svetloAdresa?: string, svetloKopia?: import('./svetlo.js').SvetloKopia,
 *   izba?: import('./izba.js').IzbaStav | null, izbaAdresa?: string, izbaKopia?: import('./svetlo.js').SvetloKopia,
 *   vonku?: import('./vonku.js').VonkuStav | null, vonkuKopia?: import('./nastavenie-vonku.js').VonkuKopia, vonkuText?: string,
 *   izbaPohodlie?: import('./izba.js').Pohodlie, vlastne?: import('./zasuvky.js').ZasuvkaInfo[] | null,
 *   zasuvkyUi?: import('./nastavenie-zasuvky.js').ZasuvkyUi, vlastnaSkript?: import('./nastavenie-klima.js').KlimaSkript,
 *   ucenie?: import('./ucenie.js').Naucene | null }} DomaState
 */

/**
 * Veci, ktoré sa vypnúť nedajú (L5b): bojler, ktorý riadi zásuvka, klimatizácia, ktorej Shelly sa ozval, svetlo a teplomer
 * v izbe, ktoré sa pripojili, a elektromobil, kým sa ozýva Shelly pri wallboxe - karta Teraz ich vtedy ukazuje, nech je voľba akákoľvek. @param {DomaState} s @returns {Record<string, string>}
 */
export function zamknuteVeci(s) {
    const T = DOMA_TEXTS.zamknute;
    return {
        ...(bojlerRiadeny(s.bojler ?? null, s.now) ? { bojler: T.bojler } : {}),
        ...(klimaUkaz(s.klima ?? null, s.now.getTime()) ? { klima: T.klima } : {}),
        ...(s.svetlo ? { svetlo: T.svetlo } : {}),
        ...(s.izba ? { izba: T.izba } : {}),
        ...(s.vonku?.par ? { vonku: T.vonku } : {}),
        ...(autoMeria(s.autoNabija, s.now.getTime()) ? { auto: T.auto } : {}),
        ...(zasuvkyMeraju(s) ? { zasuvky: T.zasuvky } : {}),
    };
}

/** Čo má človek doma vrátane zamknutých vecí. @param {DomaState} s @returns {string[]} */
export const domaUcinne = (s) => [...new Set([...s.doma, ...Object.keys(zamknuteVeci(s))])];

/** Oznámenia auta jedným slovom. @param {{ z: boolean, k: boolean }} o @returns {Stav} */
function stavAuta(o) {
    const T = DOMA_TEXTS.auto;
    if (!o.z && !o.k) return { tone: 'wait', text: T.vypnute };
    return { tone: 'ok', text: o.z && o.k ? T.oba : o.z ? T.z : T.k };
}

/**
 * Riadok zásuvky spotrebiča: nepripojená, beží s príkonom, alebo kedy sa ozvala. @param {DomaState} s @param {string} vec
 * @returns {Stav}
 */
function riadokZasuvky(s, vec) {
    const z = s.zasuvky?.[vec];
    if (!z) return { tone: 'wait', text: DOMA_TEXTS.nepripojena };
    const stav = stavZasuvky(s, vec);
    return stav.tone === 'ok' && z.bezi ? { tone: 'ok', text: DOMA_TEXTS.bezi(z.w) } : stav;
}

/** Riadok žiarovky Shelly: pripojená, bez spojenia od, alebo ešte sa nepripojila. @param {DomaState} s @returns {Stav} */
const riadokSvetla = (s) =>
    s.svetlo ? pripojenieSvetla(s.svetlo, s.now, s.site.timezone) : { tone: 'wait', text: SVETLO_NAST_TEXTS.nikdy };

/**
 * Veci s jediným pripojením rovnakého mena: jeho riadok.
 * @type {Record<string, (s: DomaState) => Stav>}
 */
const JEDNO_PRIPOJENIE = {
    klima: (s) => (s.klima ? stavKlimy(s.klima, s.now, s.site.timezone) : { tone: 'wait', text: DOMA_TEXTS.nepripojena }),
    svetlo: riadokSvetla,
    izba: (s) => (s.izba ? pripojenieIzby(s.izba, s.now, s.site.timezone) : { tone: 'wait', text: IZBA_NAST_TEXTS.nikdy }),
    vonku: (s) => pripojenieVonku(s.vonku, s.now, s.site.timezone, s.voice),
};

/**
 * Pripojenia zapnutej veci (len Huawei Northbound).
 * @param {DomaState} s @param {string} id @returns {Pripojenie[]}
 */
function pripojenia(s, id) {
    const P = DOMA_TEXTS.pripojenie;
    const tz = s.site.timezone;
    if (ZASUVKA.veci.includes(id)) {
        return [{ cast: 'zasuvka', label: P.zasuvka, stav: riadokZasuvky(s, id) }];
    }
    if (id === 'bojler') {
        const b = s.bojler ?? null;
        return [
            { cast: 'bojler', label: P.bojler, stav: b ? stavRiadenia(b, s.now, tz) : { tone: 'wait', text: DOMA_TEXTS.nepripojene } },
            {
                cast: 'teplomer',
                label: P.teplomer,
                stav: s.teplomer?.on ? teplomerRiadok(b, s.now, tz) : { tone: 'wait', text: DOMA_TEXTS.nepripojeny },
            },
        ];
    }
    if (id === 'auto') {
        return [
            { cast: 'wallbox', label: P.wallbox, stav: stavWallboxu(s) },
            { cast: 'auto', label: P.auto, stav: stavAuta(s.autoOznam ?? { z: false, k: false }) },
        ];
    }
    const jedno = JEDNO_PRIPOJENIE[id];
    return jedno ? [{ cast: /** @type {Cast} */ (id), label: P[/** @type {Cast} */ (id)], stav: jedno(s) }] : [];
}

/**
 * Prepínače oznámení v okne (P3) a prečo sa zmena nepodarila. @param {DomaState} s @param {NsOkno} okno
 * @returns {{ prepinace: OznamPrepinac[], busy: boolean, chyba: string }}
 */
function oznamOkna(s, okno) {
    /** @param {'uklada' | 'zakazane' | 'chyba' | null | undefined} stav @param {{ zakazane: string, chyba: string }} T */
    const chyba = (stav, T) => (stav === 'zakazane' ? T.zakazane : stav === 'chyba' ? T.chyba : '');
    if (okno === 'bojler') {
        const T = TERAZ_BOJLER_TEXTS.oznam;
        // Oznámenie o nestihnutom termíne (docs/navrhy/bojler-termin.html, P1), keď zásuvka bojler riadi.
        const termin = s.bojler ? terminObjem(s.bojler).termin : null;
        return {
            prepinace: [
                { key: 'bojler', label: T.nazov, small: '', on: s.bojlerOznam ?? false },
                ...(termin === null
                    ? []
                    : [
                          {
                              key: /** @type {const} */ ('bojlerTermin'),
                              label: T.termin(minutesToTimeStr(termin)),
                              small: '',
                              on: s.bojlerTerminOznam ?? false,
                          },
                      ]),
            ],
            busy: s.bojlerOznamStav === 'uklada' || s.bojlerTerminOznamStav === 'uklada',
            chyba: chyba(s.bojlerOznamStav, T) || chyba(s.bojlerTerminOznamStav, T),
        };
    }
    if (okno === 'auto') {
        const T = AUTO_NABIJA_TEXTS;
        const o = s.autoOznam ?? { z: false, k: false };
        return {
            prepinace: [
                { key: 'z', label: T.oznamZ, small: '', on: o.z },
                { key: 'k', label: T.oznamK, small: '', on: o.k },
            ],
            busy: s.autoOznamStav === 'uklada',
            chyba: chyba(s.autoOznamStav, T),
        };
    }
    if (ZASUVKA.veci.includes(okno)) {
        const T = TERAZ_BEZI.zasuvka;
        return {
            prepinace: [{ key: 'zasuvka', label: T.oznam, small: DOMA_TEXTS.zasuvkaOznamPozn, on: s.zasuvkaOznam ?? false }],
            busy: s.zasuvkaOznamStav === 'uklada',
            chyba: chyba(s.zasuvkaOznamStav, T),
        };
    }
    return { prepinace: [], busy: false, chyba: '' };
}

/**
 * Časti okna zariadení, ktoré majú jedinú časť - žiarovka, teplomer v izbe a teplomer vonku (len Huawei Northbound).
 * @param {DomaState} s @param {NsOkno} id
 */
function sekciaZariadenia(s, id) {
    const nb = s.zdroj?.sposob === 'huawei-northbound';
    return {
        svetlo: nb && id === 'svetlo' ? svetloSekcia(s) : null,
        izba: nb && id === 'izba' ? izbaSekcia(s) : null,
        vonku: nb && id === 'vonku' ? vonkuSekcia(s) : null,
    };
}

/**
 * Otvorené okno veci (R2): nadpis je meno veci, pod ním oznámenia a všetky jej pripojenia s nadpisom časti. Okno, ktoré
 * k žiadnej zapnutej veci s pripojeniami nepatrí (vec vypnutá, iný zdroj merania), je null.
 * @param {DomaState} s @param {Array<{ id: string, name: string, okno: NsOkno | null, pripojenia: Pripojenie[] }>} veci
 */
function oknoModel(s, veci) {
    const id = nsOkno(s.appSheet);
    const vlastne = !!id && (id === 'zasuvky' || !!klucOkna(id));
    const vec = id && veci.find((v) => v.okno === (vlastne ? 'zasuvky' : id));
    if (!id || !vec) return null;
    if (vlastne) return oknoZasuviek(s, id);
    const ucinne = { ...s, doma: domaUcinne(s) };
    const oznam = oznamOkna(s, id);
    /** @type {Partial<Record<Cast, string>>} */
    const casti = Object.fromEntries(vec.pripojenia.filter((p) => p.cast !== 'auto').map((p) => [p.cast, p.label]));
    return {
        id,
        title: vec.name,
        oznamNadpis: oznam.prepinace.length ? DOMA_TEXTS.oznamenia : '',
        casti,
        ...oznam,
        bojler: id === 'bojler' ? bojlerSekcia(ucinne) : null,
        klima: id === 'klima' ? klimaSekcia(s) : null,
        ...sekciaZariadenia(s, id),
        zasuvka: casti.zasuvka ? zasuvkaSekcia({ ...s, zasuvkaVec: id }) : casti.wallbox ? wallboxSekcia(s) : null,
        zasuvky: null,
        vlastna: null,
    };
}

/**
 * Okno Zásuvky alebo okno jednej vlastnej zásuvky - bez oznámení a pripojení iných vecí. Zásuvka, ktorá v zozname nie je, null.
 * @param {DomaState} s @param {NsOkno} id
 */
function oknoZasuviek(s, id) {
    const vlastna = id === 'zasuvky' ? null : zasuvkaOkno(s);
    if (id !== 'zasuvky' && !vlastna) return null;
    return {
        id,
        title: vlastna ? vlastna.title : ZASUVKY_NAST_TEXTS.nazov,
        oznamNadpis: '',
        casti: /** @type {Partial<Record<Cast, string>>} */ ({}),
        prepinace: /** @type {OznamPrepinac[]} */ ([]),
        busy: false,
        chyba: '',
        bojler: null,
        klima: null,
        svetlo: null,
        izba: null,
        vonku: null,
        zasuvka: null,
        zasuvky: vlastna ? null : zasuvkySekcia(s),
        vlastna,
    };
}

/**
 * Riadok pod menom veci v zozname (R2), len keď je čo povedať: pripojenie, ktoré sa neozýva (pri viacerých s menom
 * pripojenia), prečo sa vec vypnúť nedá (L5b), alebo že spotrebič na zásuvke beží.
 * @param {string} zamknute @param {Pripojenie[]} pp @param {boolean} bezi spotrebič na zásuvke práve beží
 * @returns {Stav | null}
 */
function suhrnVeci(zamknute, pp, bezi) {
    const ticho = pp.find((p) => p.stav.tone === 'stale');
    if (ticho) return { tone: 'stale', text: pp.length > 1 ? `${ticho.label} · ${ticho.stav.text}` : ticho.stav.text };
    if (zamknute) return { tone: '', text: zamknute };
    const zasuvka = pp.find((p) => p.cast === 'zasuvka' && p.stav.tone === 'ok');
    return bezi && zasuvka ? zasuvka.stav : null;
}

/**
 * Podnadpis (P1) na jeden riadok: počet zapnutých vecí (pri jednej jej meno) a čo sa neozýva (L10). Jediná vec, ktorá
 * mlčí, je len „Bojler sa neozýva“ - meno by tam bolo dvakrát.
 * @param {Array<{ name: string }>} zapnute @param {Array<{ name: string }>} tiche
 */
function podnadpis(zapnute, tiche) {
    const T = DOMA_TEXTS;
    if (!zapnute.length) return T.nic;
    if (zapnute.length === 1) return tiche.length ? T.neozyva(zapnute[0].name) : zapnute[0].name;
    const pocet = T.pocet(zapnute.length);
    if (tiche.length > 1) return `${pocet} · ${T.neozyvaju(tiche.length)}`;
    return tiche.length ? `${pocet} · ${T.neozyva(tiche[0].name.toLowerCase())}` : pocet;
}

/**
 * Riadok Zásuvky (docs/navrhy/spotrebice-vlastne.html): okno aj bez jedinej zásuvky - v ňom sa pridávajú; pod menom počet
 * a ktorá mlčí, inak prečo sa vypnúť nedá. @param {DomaState} s @param {boolean} smie zapnuté pri meraní Huawei Northbound
 * @param {string} zamknute @returns {{ okno: NsOkno | null, suhrn: Stav | null }}
 */
function riadokZasuviek(s, smie, zamknute) {
    const okno = smie ? /** @type {NsOkno} */ ('zasuvky') : null;
    return { okno, suhrn: (okno && suhrnZasuviek(s)) || (zamknute ? { tone: '', text: zamknute } : null) };
}

/**
 * Sekcia Čo máš doma: podnadpis, riadky vecí (prepínač, okno veci, riadok pod menom) a otvorené okno.
 * @param {DomaState} s @param {string} title
 */
export function domaSekcia(s, title) {
    const T = DOMA_TEXTS;
    const names = voiceTexts(s.voice).MOZEM_ITEM_TEXTS;
    const meno = (/** @type {string} */ id) => T.nazvy[id] ?? names[id].name;
    const huawei = s.zdroj?.sposob === 'huawei-northbound';
    const zamk = zamknuteVeci(s);
    const ucinne = domaUcinne(s);
    const veci = DOMA_DEVICES.map((id) => {
        const on = ucinne.includes(id);
        const pp = on && huawei ? pripojenia(s, id) : [];
        const zamknute = zamk[id] ?? '';
        if (id === 'zasuvky') return { id, name: meno(id), on, zamknute, ...riadokZasuviek(s, on && huawei, zamknute), pripojenia: pp };
        const okno = (pp.length && nsOkno(id)) || null;
        return { id, name: meno(id), on, zamknute, okno, suhrn: suhrnVeci(zamknute, pp, !!s.zasuvky?.[id]?.bezi), pripojenia: pp };
    });
    const tiche = veci.filter((v) => v.pripojenia.some((p) => p.stav.tone === 'stale') || v.suhrn?.tone === 'stale');
    return {
        title,
        hint: podnadpis(
            veci.filter((v) => v.on),
            tiche,
        ),
        veci,
        note: T.note,
        okno: oknoModel(s, veci),
    };
}
