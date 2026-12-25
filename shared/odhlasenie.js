import { MOZEM_ITEMS } from './config.js';
import { isObj } from './valid.js';

export const ODHLASENIE_START = { krok: 'nacitava', skripty: [], chyba: '' };

export const ODHLASENIE_TEXTS = {
    riadok: 'Odhlásiť ostatné zariadenia',
    small: 'staré telefóny, odkazy a skripty stratia prístup',
    ask: 'Odhlásiť ostatné zariadenia?',
    text: [
        'Prístup ostane len tomuto telefónu. Ostatné telefóny aj ľudia s tvojím odkazom ho hneď stratia, aj s oznámeniami z domácnosti.',
        'Prístup ostane len tomuto telefónu. Ostatné telefóny aj ľudia s vaším odkazom ho hneď stratia, aj s oznámeniami z domácnosti.',
    ],
    nacitava: 'Zisťujem, či niektoré Shelly nemá starý skript…',
    stare: ( mena) => `Starý skript majú: ${mena}.`,
    stareText: [
        'Po odhlásení prestanú hlásiť. Najprv im vlož nový skript v časti Čo máš doma.',
        'Po odhlásení prestanú hlásiť. Najprv im vložte nový skript v časti Čo máte doma.',
    ],
    stareBojler: [
        'Po odhlásení prestanú hlásiť a bojler nebude hriať. Najprv im vlož nový skript v časti Čo máš doma.',
        'Po odhlásení prestanú hlásiť a bojler nebude hriať. Najprv im vložte nový skript v časti Čo máte doma.',
    ],
    vlozit: 'Vložiť nové skripty',
    ajTak: 'Odhlásiť aj tak',
    bezia: 'Shelly s novým skriptom, svetlo a teplomery bežia ďalej.',
    heslo: 'Heslo k účtu Huawei Northbound',
    ok: 'Odhlásiť ostatné',
    robim: 'Odhlasujem…',
    cancel: 'Nechať tak',
    hotovo: 'Ostatní sú odhlásení',
    hotovoText: [
        'Prístup má už len tento telefón. Ďalší telefón domácnosti pripojíš v Nastavení heslom k účtu Huawei. Odkaz na pozeranie treba poslať nový.',
        'Prístup má už len tento telefón. Ďalší telefón domácnosti pripojíte v Nastavení heslom k účtu Huawei. Odkaz na pozeranie treba poslať nový.',
    ],
    hotovoOk: 'Hotovo',
    chyby: {
        heslo: 'Huawei heslo neprijal. Nikto nebol odhlásený.',
        pokusy: ['Priveľa pokusov s heslom. Skús to o hodinu.', 'Priveľa pokusov s heslom. Skúste to o hodinu.'],
        huawei: [
            'Huawei teraz neodpovedá. Nikto nebol odhlásený, skús to neskôr.',
            'Huawei teraz neodpovedá. Nikto nebol odhlásený, skúste to neskôr.',
        ],
        server: ['Server neodpovedal. Skús to o chvíľu znova.', 'Server neodpovedal. Skúste to o chvíľu znova.'],
        pozera: 'Tento telefón meranie len pozerá, ostatných odhlásiť nemôže.',
        odhlasene: [
            'Tento telefón bol odhlásený. Pripoj ho znova heslom k účtu Huawei.',
            'Tento telefón bol odhlásený. Pripojte ho znova heslom k účtu Huawei.',
        ],
    },
};

const vTone = (t, voice) => (typeof t === 'string' ? t : t[voice === 'slusny' ? 1 : 0]);

function menoSkriptu({ na, meno }) {
    if (meno) return meno;
    if (na === 'klima') return 'klíma';
    return (MOZEM_ITEMS.find((i) => i.id === na.replace('spotrebic:', ''))?.device ?? 'zásuvka').toLowerCase();
}

export function skriptyZ(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((s) =>
        isObj(s) && typeof s.na === 'string' ? [{ na: s.na, ...(typeof s.meno === 'string' && s.meno ? { meno: s.meno } : {}) }] : [],
    );
}

export function chybaOdhlasenia(status, kod) {
    if (status === 403) return 'pozera';
    if (status === 429 || kod === 'odhlasenie:pokusy') return 'pokusy';
    if (kod === 'odhlasene') return 'odhlasene';
    if (status === 400 && kod.startsWith('prihlasenie')) return 'heslo';
    return status === 502 ? 'huawei' : 'server';
}

function spravaOkna(o, voice) {
    const T = ODHLASENIE_TEXTS;
    if (o.krok !== 'skripty') return o.chyba ? { nadpis: '', text: vTone(T.chyby[o.chyba], voice) } : null;
    const bojler = o.skripty.some((s) => s.na === 'bojler');
    return { nadpis: T.stare(o.skripty.map(menoSkriptu).join(', ')), text: vTone(bojler ? T.stareBojler : T.stareText, voice) };
}

const TLACIDLO = {
    nacitava: '',
    skripty: ODHLASENIE_TEXTS.vlozit,
    heslo: ODHLASENIE_TEXTS.ok,
    robim: ODHLASENIE_TEXTS.robim,
    hotovo: ODHLASENIE_TEXTS.hotovoOk,
    koniec: '',
};

export function odhlasenieModel(o, voice) {
    const T = ODHLASENIE_TEXTS;
    const hotovo = o.krok === 'hotovo';
    const pyta = o.krok === 'heslo' || o.krok === 'robim';
    return {
        nadpis: hotovo ? T.hotovo : T.ask,
        text: vTone(hotovo ? T.hotovoText : T.text, voice),
        pozn: o.krok === 'nacitava' ? T.nacitava : pyta ? T.bezia : '',
        sprava: spravaOkna(o, voice),
        heslo: pyta ? T.heslo : '',
        ok: TLACIDLO[o.krok],
        zamknute: o.krok === 'robim',
        cancel: hotovo ? '' : T.cancel,
        ajTak: o.krok === 'skripty' ? T.ajTak : '',
    };
}
