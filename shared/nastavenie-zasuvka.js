import { ZASUVKA } from './config.js';
import { minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { localDateKey, localMinutes } from './solar.js';
import { meria } from './zasuvka.js';
import { krokyShelly } from './shelly-kroky.js';

export const ZASUVKA_NAST_TEXTS = {
    intro: 'Zásuvka každú minútu pošle appke, koľko spotrebič berie. Appka z toho vie, kedy beží a kedy dobehol. Zásuvku nikdy nevypne.',
    stav: 'Zásuvka',
    nikdy: 'ešte sa neozvala',
    ok: ( kedy) => `ozvala sa o ${kedy}`,
    mlci: ( kedy) => `neozýva sa od ${kedy}`,
    tlacidlo:  (['Skopíruj skript do zásuvky', 'Skopírovať skript do zásuvky']),
    robim: 'Pripravujem skript…',
    hotovo:  ([
        'Skript je v schránke. Vlož ho do zásuvky podľa krokov nižšie.',
        'Skript je v schránke. Vložte ho do zásuvky podľa krokov nižšie.',
    ]),
    rucne:  ([
        'Schránka nie je dostupná. Skopíruj skript z poľa nižšie.',
        'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.',
    ]),
    chyba:  ([
        'Skript sa nepodarilo pripraviť. Skús to znova o chvíľu.',
        'Skript sa nepodarilo pripraviť. Skúste to znova o chvíľu.',
    ]),
    kroky: krokyShelly('zasuvka', [
        [
            'V prehliadači otvor zásuvku so spotrebičom cez jej adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte zásuvku so spotrebičom cez jej adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        [
            'Každý spotrebič má vlastnú zásuvku a vlastný skript. Do zásuvky s bojlerom tento skript nepatrí.',
            'Každý spotrebič má vlastnú zásuvku a vlastný skript. Do zásuvky s bojlerom tento skript nepatrí.',
        ],
    ]),
};

function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

export function stavZasuvky(s, vec) {
    const T = ZASUVKA_NAST_TEXTS;
    const z = s.zasuvky?.[vec];
    if (!z) return { tone: 'wait', text: T.nikdy };
    const cas = kedy(z.at, s.now, s.site.timezone);
    return meria(s.zasuvky, vec, s.now.getTime()) ? { tone: 'ok', text: T.ok(cas) } : { tone: 'stale', text: T.mlci(cas) };
}

export function zasuvkaSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound') return null;
    const T = ZASUVKA_NAST_TEXTS;
    const v = ( t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const vec = s.zasuvkaVec ?? ZASUVKA.veci[0];
    const stav = stavZasuvky(s, vec);
    const sk = s.zasuvkaSkript ?? { stav: 'nic', text: '', schranka: false };
    const sprava = { nic: '', robim: T.robim, hotovo: v(sk.schranka ? T.hotovo : T.rucne), chyba: v(T.chyba), adresa: v(T.chyba) }[sk.stav];
    return {
        intro: T.intro,
        stavLabel: T.stav,
        stav,
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: sprava ? { text: sprava, chyba: sk.stav === 'chyba' || sk.stav === 'adresa' } : null,
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
