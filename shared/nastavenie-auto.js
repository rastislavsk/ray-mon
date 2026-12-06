// Nastavenie › Čo máš doma › Elektromobil › Shelly pri wallboxe (docs/navrhy/auto-shelly-3em.html, A): kedy sa Shelly 3EM
// na ističi wallboxu naposledy ozval a skript do neho. Len pri meraní Huawei Northbound - beh rozozná Durable Object účtu.
// Model má ten istý tvar ako zásuvka spotrebiča (shared/nastavenie-zasuvka.js), kreslí ho to isté miesto okna veci.
// Čistá funkcia - stav dostane, texty vráti.

import { minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { autoMeria } from './auto-nabija.js';
import { localDateKey, localMinutes } from './solar.js';

export const WALLBOX_TEXTS = {
    intro: 'Shelly 3EM na ističi wallboxu každú minútu pošle appke, koľko auto berie. Appka z toho vie, kedy sa nabíja a koľko. Nič nezapína ani nevypína.',
    stav: 'Shelly',
    nikdy: 'ešte sa neozval',
    ok: (/** @type {string} */ kedy) => `ozval sa o ${kedy}`,
    mlci: (/** @type {string} */ kedy) => `neozýva sa od ${kedy}`,
    tlacidlo: /** @type {[string, string]} */ (['Skopíruj skript do Shelly', 'Skopírovať skript do Shelly']),
    robim: 'Pripravujem skript…',
    hotovo: /** @type {[string, string]} */ ([
        'Skript je v schránke. Vlož ho do Shelly podľa krokov nižšie.',
        'Skript je v schránke. Vložte ho do Shelly podľa krokov nižšie.',
    ]),
    rucne: /** @type {[string, string]} */ ([
        'Schránka nie je dostupná. Skopíruj skript z poľa nižšie.',
        'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.',
    ]),
    chyba: /** @type {[string, string]} */ ([
        'Skript sa nepodarilo pripraviť. Skús to znova o chvíľu.',
        'Skript sa nepodarilo pripraviť. Skúste to znova o chvíľu.',
    ]),
    kroky: /** @type {Array<[string, string]>} */ ([
        [
            'V prehliadači otvor Shelly 3EM pri wallboxe cez jeho adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte Shelly 3EM pri wallboxe cez jeho adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
    ]),
};

/** Čas: „10:32“ dnes, inak aj s dátumom. @param {number} at @param {Date} now @param {string} tz */
function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

/**
 * Riadok o Shelly pri wallboxe: kedy sa ozval; tón ako stav merania (`ok` hlási, `stale` mlčí, `wait` ešte sa neozval).
 * @param {{ autoNabija?: { at: number } | null, now: Date, site: { timezone: string } }} s
 */
export function stavWallboxu(s) {
    const T = WALLBOX_TEXTS;
    const a = s.autoNabija ?? null;
    if (!a || !(a.at > 0)) return { tone: 'wait', text: T.nikdy };
    const cas = kedy(a.at, s.now, s.site.timezone);
    return autoMeria(a, s.now.getTime()) ? { tone: 'ok', text: T.ok(cas) } : { tone: 'stale', text: T.mlci(cas) };
}

/**
 * Časť Shelly pri wallboxe v okne Elektromobil, alebo null pri inom zdroji merania než Huawei Northbound. Skript chystá
 * to isté tlačidlo ako pri zásuvke (`zasuvkaSkript` v stave). Polia môžu chýbať: starý web/state.js z cache po nasadení
 * ich nemá (CLAUDE.md, Nasadenie a cache).
 * @param {{ zdroj: { sposob: string } | null, autoNabija?: { at: number } | null,
 *   zasuvkaSkript?: import('./nastavenie-klima.js').KlimaSkript, now: Date, site: { timezone: string },
 *   voice: import('./messages-core.js').Voice }} s
 */
export function wallboxSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound') return null;
    const T = WALLBOX_TEXTS;
    const v = (/** @type {string | [string, string]} */ t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const sk = s.zasuvkaSkript ?? { stav: 'nic', text: '', schranka: false };
    const sprava = { nic: '', robim: T.robim, hotovo: v(sk.schranka ? T.hotovo : T.rucne), chyba: v(T.chyba), adresa: v(T.chyba) }[sk.stav];
    return {
        intro: T.intro,
        stavLabel: T.stav,
        stav: stavWallboxu(s),
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: sprava ? { text: sprava, chyba: sk.stav === 'chyba' || sk.stav === 'adresa' } : null,
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
