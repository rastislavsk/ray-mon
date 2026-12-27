import { minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { autoMeria } from './auto-nabija.js';
import { localDateKey, localMinutes } from './solar.js';
import { krokyShelly } from './shelly-kroky.js';

export const WALLBOX_TEXTS = {
    intro: 'Shelly 3EM na ističi wallboxu každú minútu pošle appke, koľko auto berie. Appka z toho vie, kedy sa nabíja a koľko. Nič nezapína ani nevypína.',
    stav: 'Shelly',
    nikdy: 'ešte sa neozval',
    ok: ( kedy) => `ozval sa o ${kedy}`,
    mlci: ( kedy) => `neozýva sa od ${kedy}`,
    tlacidlo:  (['Skopíruj skript do Shelly', 'Skopírovať skript do Shelly']),
    robim: 'Pripravujem skript…',
    hotovo:  ([
        'Skript je v schránke. Vlož ho do Shelly podľa krokov nižšie.',
        'Skript je v schránke. Vložte ho do Shelly podľa krokov nižšie.',
    ]),
    rucne:  ([
        'Schránka nie je dostupná. Skopíruj skript z poľa nižšie.',
        'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.',
    ]),
    chyba:  ([
        'Skript sa nepodarilo pripraviť. Skús to znova o chvíľu.',
        'Skript sa nepodarilo pripraviť. Skúste to znova o chvíľu.',
    ]),
    kroky: krokyShelly('wallbox', [
        [
            'V prehliadači otvor Shelly 3EM pri wallboxe cez jeho adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte Shelly 3EM pri wallboxe cez jeho adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
    ]),
};

function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

export function stavWallboxu(s) {
    const T = WALLBOX_TEXTS;
    const a = s.autoNabija ?? null;
    if (!a || !(a.at > 0)) return { tone: 'wait', text: T.nikdy };
    const cas = kedy(a.at, s.now, s.site.timezone);
    return autoMeria(a, s.now.getTime()) ? { tone: 'ok', text: T.ok(cas) } : { tone: 'stale', text: T.mlci(cas) };
}

export function wallboxSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound') return null;
    const T = WALLBOX_TEXTS;
    const v = ( t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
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
