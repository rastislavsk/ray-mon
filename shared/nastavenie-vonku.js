// Nastavenie › Čo máš doma › Teplomer vonku (docs/navrhy/teplomer-vonku.html): či meria, skript do Shelly, kroky a ktoré
// Shelly teplomer počujú. Len pri meraní Huawei Northbound - stav drží Durable Object účtu. Čisté funkcie.

import { VONKU } from './config.js';
import { polite } from './messages-zaklad.js';
import { kedyVonku, signal, slabaBateriaVonku, VONKU_TEXTS, vonkuTicho } from './vonku.js';

/**
 * Kopírovanie skriptu: ešte nie, je v schránke, treba ho skopírovať z poľa (schránka nie je), alebo chýba kľúč.
 * @typedef {'nic' | 'hotovo' | 'rucne' | 'chyba'} VonkuKopia
 */

export const VONKU_NAST_TEXTS = {
    intro: 'Teplomer vysiela meranie cez Bluetooth. Appke ho pošle skript v Shelly, ktoré je k nemu najbližšie a je stále zapnuté. Teplotu a vlhkosť ukáže ťuknutie na oblohu na karte Teraz.',
    stav: 'Teplomer',
    nikdy: 'ešte sa neozval',
    stlac: /** @type {[string, string]} */ ([
        'Shelly počúva - krátko stlač tlačidlo na teplomere',
        'Shelly počúva - krátko stlačte tlačidlo na teplomere',
    ]),
    bluetooth: 'Shelly so skriptom má vypnutý Bluetooth',
    sifrovane: 'Shelly počuje šifrované zariadenie. Ak je to tento teplomer, šifrovanie sa vypína v appke Shelly.',
    meranie: (/** @type {string} */ cas) => `meranie ${cas}`,
    ticho: (/** @type {string} */ cas) => `neozýva sa od ${cas}`,
    tlacidlo: /** @type {[string, string]} */ (['Skopíruj skript do Shelly', 'Skopírovať skript do Shelly']),
    sprava: {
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
    },
    kroky: /** @type {Array<[string, string]>} */ ([
        [
            'V prehliadači otvor Shelly, ktoré je k teplomeru najbližšie, cez jeho adresu v domácej sieti a v Settings › Bluetooth zapni Bluetooth.',
            'V prehliadači otvorte Shelly, ktoré je k teplomeru najbližšie, cez jeho adresu v domácej sieti a v Settings › Bluetooth zapnite Bluetooth.',
        ],
        [
            'Choď do Scripts › Create script, vlož skopírovaný text a ulož ho.',
            'Choďte do Scripts › Create script, vložte skopírovaný text a uložte ho.',
        ],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        [
            'Krátko stlač tlačidlo na teplomere. Appka si ho tým zapamätá a cudzie teplomery v okolí nechá tak.',
            'Krátko stlačte tlačidlo na teplomere. Appka si ho tým zapamätá a cudzie teplomery v okolí nechá tak.',
        ],
        [
            'Keď je signál slabý, vlož ten istý skript aj do ďalšieho Shelly. Platí najnovšie meranie.',
            'Keď je signál slabý, vložte ten istý skript aj do ďalšieho Shelly. Platí najnovšie meranie.',
        ],
    ]),
    brany: 'Ktoré Shelly ho počujú',
    nepocuje: 'teplomer nepočuje',
    btVypnuty: 'má vypnutý Bluetooth',
};

/** @typedef {import('./vonku.js').VonkuStav} VonkuStav */
/** @typedef {import('./messages-core.js').Voice} Voice */

/** Kým teplomer nie je spárovaný: čo treba urobiť. @param {VonkuStav} s @param {Voice} voice */
function nesparovany(s, voice) {
    const T = VONKU_NAST_TEXTS;
    if (!s.gw.some((g) => g.bt)) return T.bluetooth;
    return s.gw.some((g) => g.sif) ? T.sifrovane : T.stlac[polite(voice) ? 1 : 0];
}

/**
 * Riadok teplomera: čo treba pri pripájaní, kedy meral (a batéria), alebo odkedy sa neozýva.
 * @param {VonkuStav | null | undefined} s @param {Date} now @param {string} tz @param {Voice} voice
 * @returns {{ tone: string, text: string }}
 */
export function pripojenieVonku(s, now, tz, voice) {
    const T = VONKU_NAST_TEXTS;
    if (!s || !s.gw.length) return { tone: 'wait', text: T.nikdy };
    if (!s.par) return { tone: 'wait', text: nesparovany(s, voice) };
    const kedy = kedyVonku(s.at, now, tz);
    if (vonkuTicho(s, now.getTime())) return { tone: 'stale', text: T.ticho(kedy) };
    const bat = s.bat === null ? '' : ` · ${VONKU_TEXTS.bateria(s.bat)}`;
    return { tone: slabaBateriaVonku(s) ? 'wait' : 'ok', text: T.meranie(kedy) + bat };
}

/** Riadok Shelly, ktoré má skript. @param {import('./vonku.js').Brana} g @param {Date} now @param {string} tz */
function riadokBrany(g, now, tz) {
    const T = VONKU_NAST_TEXTS;
    if (now.getTime() - g.vid > VONKU.tichoMin * 60e3) return { meno: g.meno, tone: 'stale', text: T.ticho(kedyVonku(g.vid, now, tz)) };
    if (!g.bt) return { meno: g.meno, tone: 'stale', text: T.btVypnuty };
    if (g.r === null || vonkuTicho(g, now.getTime())) return { meno: g.meno, tone: 'wait', text: T.nepocuje };
    return { meno: g.meno, tone: 'ok', text: `${signal(g.r)} · ${kedyVonku(g.at, now, tz)}` };
}

/**
 * Časť okna veci Teplomer vonku. Polia môžu chýbať: starý web/state.js z cache po nasadení ich nemá.
 * @param {{ vonku?: VonkuStav | null, vonkuKopia?: VonkuKopia, vonkuText?: string, now: Date, site: { timezone: string },
 *   voice: Voice }} s
 */
export function vonkuSekcia(s) {
    const T = VONKU_NAST_TEXTS;
    const v = (/** @type {[string, string]} */ t) => t[polite(s.voice) ? 1 : 0];
    const kopia = s.vonkuKopia ?? 'nic';
    const brany = s.vonku?.par ? [...s.vonku.gw].sort((a, b) => b.at - a.at) : [];
    return {
        intro: T.intro,
        stavLabel: T.stav,
        stav: pripojenieVonku(s.vonku, s.now, s.site.timezone, s.voice),
        tlacidlo: v(T.tlacidlo),
        sprava: kopia === 'nic' ? null : { text: v(T.sprava[kopia]), chyba: kopia === 'chyba' },
        skript: kopia === 'rucne' ? (s.vonkuText ?? '') : '',
        kroky: T.kroky.map(v),
        branyNadpis: brany.length ? T.brany : '',
        brany: brany.map((g) => riadokBrany(g, s.now, s.site.timezone)),
    };
}
