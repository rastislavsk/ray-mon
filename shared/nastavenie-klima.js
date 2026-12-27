import { minutesToTimeStr } from './format.js';
import { klimaSpojena } from './klima.js';
import { polite } from './messages-core.js';
import { localDateKey, localMinutes } from './solar.js';
import { cielRiadok } from './teraz-klima-riadenie.js';
import { isObj } from './valid.js';
import { krokyShelly } from './shelly-kroky.js';

export function klimaNastZ(raw) {
    const o = isObj(raw) ?  (raw) : {};
    return { ip: typeof o.ip === 'string' ? o.ip.slice(0, 63) : '' };
}

export const KLIMA_NAST_TEXTS = {
    intro: 'Shelly v domácej sieti každú minútu prečíta stav klimatizácie a pošle ho appke. Klimatizáciu nijako neriadi.',
    ip: 'Adresa klimatizácie v domácej sieti',
    stav: 'Klimatizácia',
    nikdy: 'ešte sa neozvala',
    ok: ( kedy) => `ozvala sa o ${kedy}`,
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
    adresa:  ([
        'Doplň adresu klimatizácie - štyri čísla oddelené bodkami.',
        'Doplňte adresu klimatizácie - štyri čísla oddelené bodkami.',
    ]),
    kroky: krokyShelly('shelly', [
        [
            'V prehliadači otvor Shelly, ktoré má klimatizáciu čítať, cez jeho adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte Shelly, ktoré má klimatizáciu čítať, cez jeho adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        [
            'Hodí sa Shelly, ktoré je v sieti stále zapnuté, napr. to s teplomerom v bojleri. Do zásuvky s bojlerom ani so spotrebičom skript nepatrí.',
            'Hodí sa Shelly, ktoré je v sieti stále zapnuté, napr. to s teplomerom v bojleri. Do zásuvky s bojlerom ani so spotrebičom skript nepatrí.',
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

export function stavKlimy(k, now, tz) {
    const T = KLIMA_NAST_TEXTS;
    if (!k) return { tone: 'wait', text: T.nikdy };
    return klimaSpojena(k, now.getTime())
        ? { tone: 'ok', text: T.ok(kedy(k.at, now, tz)) }
        : { tone: 'stale', text: T.mlci(kedy(k.at, now, tz)) };
}

export function klimaSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound') return null;
    const T = KLIMA_NAST_TEXTS;
    const v = ( t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const stav = stavKlimy(s.klima ?? null, s.now, s.site.timezone);

    const sk = s.klimaSkript ?? { stav: 'nic', text: '', schranka: false };
    const sprava = { nic: '', robim: T.robim, hotovo: v(sk.schranka ? T.hotovo : T.rucne), chyba: v(T.chyba), adresa: v(T.adresa) }[
        sk.stav
    ];
    return {
        intro: T.intro,
        ipLabel: T.ip,
        ip: s.klimaNast?.ip ?? '',
        stavLabel: T.stav,
        stav,
        ciel: cielRiadok(s.klima, s.klimaCiel),
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: sprava ? { text: sprava, chyba: sk.stav === 'chyba' || sk.stav === 'adresa' } : null,
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
