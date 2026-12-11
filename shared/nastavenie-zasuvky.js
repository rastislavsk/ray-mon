// Nastavenie › Čo máš doma › Zásuvky (docs/navrhy/spotrebice-vlastne.html, Kolo 4): okno so zoznamom vlastných zásuviek
// a pridaním novej, a okno jednej zásuvky (stav, premenovanie, skript, odstránenie). Len pri meraní Huawei Northbound -
// zoznam drží Durable Object účtu. Meno píše človek, preto texty s ním sú bez rodu (rozhodnuté 11. 12. 2026).
// Čisté funkcie - stav dostanú, texty vrátia.

import { ZASUVKY } from './config.js';
import { minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { ZASUVKA_NAST_TEXTS } from './nastavenie-zasuvka.js';
import { localDateKey, localMinutes } from './solar.js';

/** Okno jednej zásuvky: `zv:` a jej kľúč (krok navigácie ako okno veci). */
const OKNO_ZASUVKY = /^zv:([a-z0-9]{8})$/;

export const ZASUVKY_NAST_TEXTS = {
    nazov: 'Zásuvky',
    intro: `Zásuvky Shelly, ktoré appka len sleduje. Učí sa z nich, kedy a koľko berú, aby lepšie naplánovala deň a bojler. Najviac ${ZASUVKY.max}.`,
    ziadna: 'Zatiaľ žiadna zásuvka.',
    pridat: 'Pridať zásuvku',
    meno: 'Meno',
    menoPozn: /** @type {[string, string]} */ ([
        'Napríklad Kávovar, Xbox v detskej, Chladnička. Meno uvidíš na karte Teraz.',
        'Napríklad Kávovar, Xbox v detskej, Chladnička. Meno uvidíte na karte Teraz.',
    ]),
    plny: `Viac ako ${ZASUVKY.max} zásuviek pripojiť nejde.`,
    pridana: /** @type {[(n: string) => string, (n: string) => string]} */ ([
        (n) => `Zásuvka ${n} je pridaná. Ťukni na ňu a skopíruj skript.`,
        (n) => `Zásuvka ${n} je pridaná. Ťuknite na ňu a skopírujte skript.`,
    ]),
    uklada: 'Ukladám…',
    chyba: /** @type {Record<'meno' | 'plny' | 'nie' | 'zle' | 'siet', string | [string, string]>} */ ({
        meno: 'Zásuvka s takým menom už je.',
        plny: `Viac ako ${ZASUVKY.max} zásuviek pripojiť nejde.`,
        nie: 'Táto zásuvka už v zozname nie je.',
        zle: `Meno musí mať 1 až ${ZASUVKY.menoMax} znakov.`,
        siet: ['Nepodarilo sa uložiť. Skús to znova o chvíľu.', 'Nepodarilo sa uložiť. Skúste to znova o chvíľu.'],
    }),
    stav: 'Zásuvka Shelly',
    nikdy: 'ešte sa neozvala',
    ok: (/** @type {string} */ kedy, /** @type {number} */ w) => `ozvala sa o ${kedy} · ${Math.round(w)} W`,
    mlci: (/** @type {string} */ kedy) => `neozýva sa od ${kedy}`,
    ucenie: 'Učenie',
    ucenieDni: (/** @type {number} */ n) => `${n} z ${ZASUVKY.ucenieDni} dní merania`,
    naucene: (/** @type {number} */ n) => `naučené z ${n} dní, Plán dňa a bojler s ním rátajú`,
    premenovat: 'Premenovať',
    skript: 'Skript do zásuvky',
    kroky: /** @type {Array<[string, string]>} */ ([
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

/**
 * Stav zmeny zoznamu v okne: čo sa ukladá (`uklada`), chyba poslednej zmeny a čerstvo pridaná zásuvka (meno na správu).
 * `zmaz`: zásuvka, pri ktorej sa pýta, či ju naozaj odstrániť.
 * @typedef {{ uklada: boolean, chyba: keyof typeof ZASUVKY_NAST_TEXTS.chyba | null, pridana: string | null, zmaz: string | null }} ZasuvkyUi
 */

/** Kľúč zásuvky z okna `zv:<kľúč>`, inak null. @param {string | null | undefined} okno */
export const klucOkna = (okno) => OKNO_ZASUVKY.exec(okno ?? '')?.[1] ?? null;

/** Čas: „10:32“ dnes, inak aj s dátumom. @param {number} at @param {Date} now @param {string} tz */
function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

/**
 * Riadok o zásuvke: ešte sa neozvala, ozvala sa (s príkonom) alebo mlčí; tón ako stav merania.
 * @param {import('./zasuvky.js').ZasuvkaInfo} z @param {Date} now @param {string} tz @returns {{ tone: string, text: string }}
 */
export function stavVlastnej(z, now, tz) {
    const T = ZASUVKY_NAST_TEXTS;
    if (z.at === null) return { tone: 'wait', text: T.nikdy };
    const ozyva = now.getTime() - z.at <= ZASUVKY.ozyvaMin * 60000;
    return ozyva ? { tone: 'ok', text: T.ok(kedy(z.at, now, tz), z.w) } : { tone: 'stale', text: T.mlci(kedy(z.at, now, tz)) };
}

/**
 * Stav, z ktorého sa okná skladajú. `vlastne` chýba, kým appka zoznam od Workera nemá (alebo starý web/state.js z cache).
 * @typedef {{ zdroj: { sposob: string } | null, vlastne?: import('./zasuvky.js').ZasuvkaInfo[] | null, zasuvkyUi?: ZasuvkyUi,
 *   vlastnaSkript?: import('./nastavenie-klima.js').KlimaSkript, now: Date, site: { timezone: string },
 *   voice: import('./messages-core.js').Voice, appSheet?: string | null, ucenie?: import('./ucenie.js').Naucene | null }} ZasuvkyState
 */

/** Text podľa tónu (tykanie, vykanie). @param {ZasuvkyState} s */
const hlasom =
    (s) =>
    /** @template T @param {T | [T, T]} t @returns {T} */
    (t) => (Array.isArray(t) ? t[polite(s.voice) ? 1 : 0] : t);

/** Prázdny stav okna. @type {ZasuvkyUi} */
const UI0 = { uklada: false, chyba: null, pridana: null, zmaz: null };

/**
 * Okno Zásuvky: zoznam so stavom každej, pridanie novej (kým nie je plný zoznam) a správa o poslednej zmene.
 * @param {ZasuvkyState} s
 */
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

/**
 * Okno jednej zásuvky (`zv:<kľúč>`): stav, meno na premenovanie, skript s krokmi a odstránenie (najprv sa pýta).
 * Zásuvka, ktorá v zozname nie je, null.
 * @param {ZasuvkyState} s
 */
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

/**
 * Riadok Učenie: kým model od Workera zásuvku nepozná, koľko celých dní (po dni, keď pribudla) sa už merala z
 * ZASUVKY.ucenieDni; potom z koľkých dní je naučená.
 * @param {ZasuvkyState} s @param {import('./zasuvky.js').ZasuvkaInfo} z
 */
function ucenieZasuvky(s, z) {
    const T = ZASUVKY_NAST_TEXTS;
    const n = s.ucenie?.zasuvky?.find((x) => x.k === z.k);
    if (n) return T.naucene(n.dni);
    const zac = localDateKey(new Date(z.od), s.site.timezone);
    return T.ucenieDni(Math.min(ZASUVKY.ucenieDni, z.dni.filter((d) => d.d > zac).length));
}

/**
 * Skript do zásuvky v okne: tlačidlo, či sa pripravuje, správa a text na ručné skopírovanie (kde schránka nie je).
 * @param {ZasuvkyState} s
 */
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

/**
 * Riadok Zásuvky v zozname Čo máš doma: počet a ktorá mlčí (pri jednej tichej jej meno). Bez zásuviek null.
 * @param {ZasuvkyState} s @returns {{ tone: string, text: string } | null}
 */
export function suhrnZasuviek(s) {
    const zoznam = s.vlastne ?? [];
    if (!zoznam.length) return null;
    const tiche = zoznam.filter((z) => stavVlastnej(z, s.now, s.site.timezone).tone === 'stale');
    const pocet = String(zoznam.length);
    if (!tiche.length) return { tone: '', text: pocet };
    const co = tiche.length === 1 ? `${tiche[0].n} sa neozýva` : `${tiche.length} sa neozývajú`;
    return { tone: 'stale', text: `${pocet} · ${co}` };
}

/** Ozýva sa niektorá zásuvka? Vtedy sa Zásuvky v Čo máš doma vypnúť nedajú (L5b). @param {ZasuvkyState} s */
export const zasuvkyMeraju = (s) => (s.vlastne ?? []).some((z) => stavVlastnej(z, s.now, s.site.timezone).tone === 'ok');
