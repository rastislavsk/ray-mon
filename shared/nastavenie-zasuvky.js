import { ZASUVKY } from './config.js';
import { minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { ZASUVKA_NAST_TEXTS } from './nastavenie-zasuvka.js';
import { localDateKey, localMinutes } from './solar.js';
import { krokyShelly } from './shelly-kroky.js';

const OKNO_ZASUVKY = /^zv:([a-z0-9]{8})$/;

export const ZASUVKY_NAST_TEXTS = {
    nazov: 'Zásuvky',
    intro: `Zásuvky Shelly, ktoré appka len sleduje. Učí sa z nich, kedy a koľko berú, aby lepšie naplánovala deň a bojler. Najviac ${ZASUVKY.max}.`,
    ziadna: 'Zatiaľ žiadna zásuvka.',
    pridat: 'Pridať zásuvku',
    meno: 'Meno',
    menoPozn:  ([
        'Napríklad Kávovar, Xbox v detskej, Chladnička. Meno uvidíš na karte Teraz.',
        'Napríklad Kávovar, Xbox v detskej, Chladnička. Meno uvidíte na karte Teraz.',
    ]),
    plny: `Viac ako ${ZASUVKY.max} zásuviek pripojiť nejde.`,
    pridana:  ([
        (n) => `Zásuvka ${n} je pridaná. Ťukni na ňu a skopíruj skript.`,
        (n) => `Zásuvka ${n} je pridaná. Ťuknite na ňu a skopírujte skript.`,
    ]),
    uklada: 'Ukladám…',
    chyba:  ({
        meno: 'Zásuvka s takým menom už je.',
        plny: `Viac ako ${ZASUVKY.max} zásuviek pripojiť nejde.`,
        nie: 'Táto zásuvka už v zozname nie je.',
        zle: `Meno musí mať 1 až ${ZASUVKY.menoMax} znakov.`,
        siet: ['Nepodarilo sa uložiť. Skús to znova o chvíľu.', 'Nepodarilo sa uložiť. Skúste to znova o chvíľu.'],
    }),
    stav: 'Zásuvka Shelly',
    nikdy: 'ešte sa neozvala',
    ok: ( kedy,  w) => `ozvala sa o ${kedy} · ${Math.round(w)} W`,
    mlci: ( kedy) => `neozýva sa od ${kedy}`,
    ucenie: 'Učenie',
    ucenieDni: ( n) => `${n} z ${ZASUVKY.ucenieDni} dní merania`,
    naucene: ( n) => `naučené z ${n} dní, Plán dňa a bojler s ním rátajú`,
    premenovat: 'Premenovať',
    skript: 'Skript do zásuvky',
    kroky: krokyShelly('zasuvka', [
        [
            'V prehliadači otvor zásuvku cez jej adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte zásuvku cez jej adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        ['Do minúty sa tu ukáže, že sa ozvala.', 'Do minúty sa tu ukáže, že sa ozvala.'],
    ]),
    odstranit: 'Odstrániť zásuvku',
    naozaj: 'Odstrániť naozaj? Zmaže sa aj jej história a karta Teraz ju prestane ukazovať.',
    potvrdit: 'Áno, odstrániť',
    zrusit: 'Nechať',
};

export const klucOkna = (okno) => OKNO_ZASUVKY.exec(okno ?? '')?.[1] ?? null;

function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

export function stavVlastnej(z, now, tz) {
    const T = ZASUVKY_NAST_TEXTS;
    if (z.at === null) return { tone: 'wait', text: T.nikdy };
    const ozyva = now.getTime() - z.at <= ZASUVKY.ozyvaMin * 60000;
    return ozyva ? { tone: 'ok', text: T.ok(kedy(z.at, now, tz), z.w) } : { tone: 'stale', text: T.mlci(kedy(z.at, now, tz)) };
}

const hlasom =
    (s) =>
    (t) => (Array.isArray(t) ? t[polite(s.voice) ? 1 : 0] : t);

const UI0 = { uklada: false, chyba: null, pridana: null, zmaz: null };

export function zasuvkySekcia(s) {
    const T = ZASUVKY_NAST_TEXTS;
    const v = hlasom(s);
    const ui = s.zasuvkyUi ?? UI0;
    const zoznam = s.vlastne ?? [];
    const plny = zoznam.length >= ZASUVKY.max;
    const sprava = ui.chyba
        ? { text: v(T.chyba[ui.chyba]), chyba: true }
        : ui.pridana
          ? { text: v(T.pridana)(ui.pridana), chyba: false }
          : null;
    return {
        intro: T.intro,
        ziadna: zoznam.length ? '' : T.ziadna,
        polozky: zoznam.map((z) => ({ k: z.k, n: z.n, okno: `zv:${z.k}`, stav: stavVlastnej(z, s.now, s.site.timezone) })),
        pridat: plny ? null : { nadpis: T.pridat, menoLabel: T.meno, pozn: v(T.menoPozn), tlacidlo: T.pridat },
        plny: plny ? T.plny : '',
        busy: ui.uklada,
        sprava: ui.uklada ? { text: T.uklada, chyba: false } : sprava,
    };
}

export function zasuvkaOkno(s) {
    const k = klucOkna(s.appSheet);
    const z = k ? s.vlastne?.find((x) => x.k === k) : null;
    if (!z) return null;
    const T = ZASUVKY_NAST_TEXTS;
    const v = hlasom(s);
    const ui = s.zasuvkyUi ?? UI0;
    return {
        k: z.k,
        title: z.n,
        stavLabel: T.stav,
        stav: stavVlastnej(z, s.now, s.site.timezone),
        ucenieLabel: T.ucenie,
        ucenie: ucenieZasuvky(s, z),
        menoLabel: T.meno,
        meno: z.n,
        premenovat: T.premenovat,
        skriptNadpis: T.skript,
        ...skriptCast(s),
        kroky: T.kroky.map(v),
        odstranit: T.odstranit,
        naozaj: ui.zmaz === z.k ? { text: T.naozaj, potvrdit: T.potvrdit, zrusit: T.zrusit } : null,
        busy: ui.uklada,
        sprava: ui.uklada ? { text: T.uklada, chyba: false } : ui.chyba ? { text: v(T.chyba[ui.chyba]), chyba: true } : null,
    };
}

function ucenieZasuvky(s, z) {
    const T = ZASUVKY_NAST_TEXTS;
    const n = s.ucenie?.zasuvky?.find((x) => x.k === z.k);
    if (n) return T.naucene(n.dni);
    const zac = localDateKey(new Date(z.od), s.site.timezone);
    return T.ucenieDni(Math.min(ZASUVKY.ucenieDni, z.dni.filter((d) => d.d > zac).length));
}

function skriptCast(s) {
    const S = ZASUVKA_NAST_TEXTS;
    const v = hlasom(s);
    const sk = s.vlastnaSkript ?? { stav: 'nic', text: '', schranka: false };
    const sprava = { nic: '', robim: S.robim, hotovo: v(sk.schranka ? S.hotovo : S.rucne), chyba: v(S.chyba), adresa: v(S.chyba) }[sk.stav];
    return {
        tlacidlo: v(S.tlacidlo),
        robim: sk.stav === 'robim',
        skriptSprava: sprava ? { text: sprava, chyba: sk.stav === 'chyba' || sk.stav === 'adresa' } : null,
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
    };
}

export function suhrnZasuviek(s) {
    const zoznam = s.vlastne ?? [];
    if (!zoznam.length) return null;
    const tiche = zoznam.filter((z) => stavVlastnej(z, s.now, s.site.timezone).tone === 'stale');
    const pocet = String(zoznam.length);
    if (!tiche.length) return { tone: '', text: pocet };
    const co = tiche.length === 1 ? `${tiche[0].n} sa neozýva` : `${tiche.length} sa neozývajú`;
    return { tone: 'stale', text: `${pocet} · ${co}` };
}

export const zasuvkyMeraju = (s) => (s.vlastne ?? []).some((z) => stavVlastnej(z, s.now, s.site.timezone).tone === 'ok');
