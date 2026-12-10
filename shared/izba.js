// Teplomer a vlhkomer v izbe (docs/navrhy/teplomer-doma.html, P1 + S1 + O3 + C1 + N1, 8. 12. 2026). Shelly H&T Gen3 sa
// sám pripojí WebSocketom k Durable Objectu `Izba` (worker/src/izba.js), keď sa zobudí, a pošle svoj stav (NotifyFullStatus,
// NotifyStatus): teplotu, vlhkosť a batériu. Objekt drží posledné meranie a body za `IZBA.bodyHod` hodín. Appka ich ukáže
// v okne Doma po ťuknutí na dom karty Teraz ako mapu pohodlia (teplota × vlhkosť) s hranicami z Nastavenia. Čisté funkcie.

import { HISTORIA, IZBA } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { polite } from './messages-zaklad.js';
import { localDateKey, localMinutes } from './solar.js';
import { isObj } from './valid.js';

/**
 * Posledné meranie, ktoré drží Worker: kedy prišlo (`at`, ms), ID teplomera, teplota v °C, vlhkosť v %, batéria v %
 * (null, kým ju nepovedal) a či ide z USB. @typedef {{ at: number, id: string, t: number, rh: number, bat: number | null,
 *   usb: boolean }} IzbaInfo
 */
/** Bod dňa: čas (ms), teplota, vlhkosť. @typedef {[number, number, number]} IzbaBod */
/** Stav pre appku: posledné meranie a body. @typedef {IzbaInfo & { body: IzbaBod[] }} IzbaStav */
/** Hranice pohodlia z Nastavenia. @typedef {{ tOd: number, tDo: number, rhOd: number, rhDo: number }} Pohodlie */
/**
 * Deň teploty v izbe po hodinách (°C, hodina bez merania null) - zber pre učenie klímy s teplotou v izbe
 * (docs/navrhy/ucenie-klima.html, V3, 10. 12. 2026). @typedef {{ d: string, t: Array<number | null> }} DenIzby
 */

/** @param {unknown} v @param {number} min @param {number} max @returns {v is number} */
const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
/** Teplota na desatinu. @param {number} t */
const r1 = (t) => Math.round(t * 10) / 10;

/** Objekt zo správy teplomera (JSON), inak null. @param {unknown} text @returns {Record<string, any> | null} */
function sprava(text) {
    try {
        const m = JSON.parse(String(text));
        return isObj(m) && !Array.isArray(m) ? m : null;
    } catch {
        return null;
    }
}

/**
 * Meranie zložené z doterajšieho a správy teplomera (JSON text z WebSocketu). Čo správa nemá alebo má zle, ostane. Prvé
 * meranie musí mať teplotu aj vlhkosť; správa bez nich (udalosť, odpoveď) nič nemení - null, nič sa nezapíše.
 * @param {IzbaInfo | null} stary @param {unknown} text @param {number} nowMs @returns {IzbaInfo | null}
 */
export function izbaZSpravy(stary, text, nowMs) {
    const m = sprava(text);
    const h = m && isObj(m.params) ? hodnoty(m.params) : null;
    const nove = h ? Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) : {};
    if (!m || !Object.keys(nove).length) return null;
    const z = stary ?? prve(h, nowMs);
    if (!z) return null;
    const id = typeof m.src === 'string' && m.src ? m.src.slice(0, 64) : z.id;
    return /** @type {IzbaInfo} */ ({ ...z, ...nove, at: nowMs, id });
}

/**
 * Prvé meranie: len s teplotou aj vlhkosťou. @param {ReturnType<typeof hodnoty> | null} h @param {number} nowMs
 * @returns {IzbaInfo | null}
 */
const prve = (h, nowMs) => (h?.t != null && h.rh != null ? { at: nowMs, id: '', t: h.t, rh: h.rh, bat: null, usb: false } : null);

/**
 * Hodnoty komponentov teplomera zo správy (API Gen2): teplota, vlhkosť, batéria a USB; čo chýba či je zlé, je null.
 * @param {Record<string, any>} p
 */
function hodnoty(p) {
    const tc = p['temperature:0']?.tC;
    const vl = p['humidity:0']?.rh;
    /** @type {Record<string, any>} */
    const dp = isObj(p['devicepower:0']) ? p['devicepower:0'] : {};
    const pct = dp.battery?.percent;
    const ext = dp.external?.present;
    return {
        t: vRozsahu(tc, -40, 80) ? r1(tc) : null,
        rh: vRozsahu(vl, 0, 100) ? Math.round(vl) : null,
        bat: vRozsahu(pct, 0, 100) ? Math.round(pct) : null,
        usb: typeof ext === 'boolean' ? ext : null,
    };
}

/** Meranie z úložiska Workera či odpovede, alebo null. @param {unknown} raw @returns {IzbaInfo | null} */
export function izbaZ(raw) {
    if (!isObj(raw) || typeof raw.at !== 'number' || !vRozsahu(raw.t, -40, 80) || !vRozsahu(raw.rh, 0, 100)) return null;
    return {
        at: raw.at,
        id: typeof raw.id === 'string' ? raw.id : '',
        t: raw.t,
        rh: raw.rh,
        bat: vRozsahu(raw.bat, 0, 100) ? raw.bat : null,
        usb: raw.usb === true,
    };
}

/** Body z úložiska či odpovede: len platné, podľa času. @param {unknown} raw @returns {IzbaBod[]} */
export function bodyZ(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((b) => Array.isArray(b) && typeof b[0] === 'number' && vRozsahu(b[1], -40, 80) && vRozsahu(b[2], 0, 100))
        .map((b) => /** @type {IzbaBod} */ ([b[0], b[1], b[2]]))
        .sort((a, b) => a[0] - b[0]);
}

/** Stav pre appku z odpovede Workera, alebo null. @param {unknown} raw @returns {IzbaStav | null} */
export function izbaStavZ(raw) {
    const i = izbaZ(raw);
    return i && isObj(raw) ? { ...i, body: bodyZ(raw.body) } : null;
}

/**
 * Body s novým meraním: najviac jeden za IZBA.bodMin (novší prepíše posledný), staršie ako IZBA.bodyHod sa zahodia.
 * @param {IzbaBod[]} body @param {IzbaInfo} m @returns {IzbaBod[]}
 */
export function pridajBod(body, m) {
    const od = m.at - IZBA.bodyHod * 3600e3;
    const posl = body.at(-1);
    const zvysok = posl && m.at - posl[0] < IZBA.bodMin * 60e3 ? body.slice(0, -1) : body;
    return [...zvysok.filter((b) => b[0] >= od && b[0] < m.at), [m.at, m.t, m.rh]];
}

/**
 * Dni izby s novými bodmi: každý celý deň pred dneškom, ktorý body pokrývajú a dni ho ešte nemajú, po hodinách. Hodina
 * je priemer jej bodov; bez bodu platí posledná teplota pred ňou, najviac IZBA.tichoMin (na batérii teplomer hlási len
 * zmenu). Najviac HISTORIA.dni dní. Keď nepribudlo nič, vráti to isté pole.
 * @param {DenIzby[]} dni @param {IzbaBod[]} body @param {number} nowMs @param {string} tz @returns {DenIzby[]}
 */
export function dniIzby(dni, body, nowMs, tz) {
    const dnes = localDateKey(new Date(nowMs), tz);
    const ma = new Set(dni.map((x) => x.d));
    /** @type {Map<string, Array<number[]>>} */ const nove = new Map();
    for (const [at, t] of body) {
        const d = localDateKey(new Date(at), tz);
        if (d >= dnes || ma.has(d)) continue;
        let h = nove.get(d);
        if (!h) nove.set(d, (h = Array.from({ length: 24 }, () => [])));
        h[Math.floor(localMinutes(new Date(at), tz) / 60)].push(t);
    }
    if (!nove.size) return dni;
    const pridane = [...nove].map(([d, h]) => {
        // Posledná teplota pred dňom - z nej sa pokračuje, keď prvé hodiny dňa nemajú bod.
        const pred = body.filter((b) => localDateKey(new Date(b[0]), tz) < d).at(-1);
        let posl = pred ? pred[1] : null;
        let ticho = 0;
        const t = h.map((x) => {
            if (x.length) {
                posl = Math.round((x.reduce((a, b) => a + b, 0) / x.length) * 10) / 10;
                ticho = 0;
                return posl;
            }
            ticho += 60;
            return ticho <= IZBA.tichoMin ? posl : null;
        });
        return { d, t };
    });
    return [...dni, ...pridane].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-HISTORIA.dni);
}

/** Dni izby z úložiska: len platné. @param {unknown} raw @returns {DenIzby[]} */
export function dniIzbyZ(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(
        (x) =>
            isObj(x) &&
            typeof x.d === 'string' &&
            Array.isArray(x.t) &&
            x.t.length === 24 &&
            x.t.every((/** @type {unknown} */ v) => v === null || typeof v === 'number'),
    );
}

/**
 * Hranice pohodlia z úložiska telefónu: celé čísla v IZBA.rozsah, „od“ menšie ako „do“; inak predvolené.
 * @param {unknown} raw @returns {Pohodlie}
 */
export function pohodlieZ(raw) {
    const P = IZBA.pohodlie;
    if (!isObj(raw)) return { ...P };
    const [tMin, tMax] = IZBA.rozsah.t;
    const [rMin, rMax] = IZBA.rozsah.rh;
    const ok = (/** @type {unknown} */ v, /** @type {number} */ a, /** @type {number} */ b) => vRozsahu(v, a, b) && Number.isInteger(v);
    const t = ok(raw.tOd, tMin, tMax) && ok(raw.tDo, tMin, tMax) && Number(raw.tOd) < Number(raw.tDo);
    const rh = ok(raw.rhOd, rMin, rMax) && ok(raw.rhDo, rMin, rMax) && Number(raw.rhOd) < Number(raw.rhDo);
    return {
        tOd: t ? /** @type {number} */ (raw.tOd) : P.tOd,
        tDo: t ? /** @type {number} */ (raw.tDo) : P.tDo,
        rhOd: rh ? /** @type {number} */ (raw.rhOd) : P.rhOd,
        rhDo: rh ? /** @type {number} */ (raw.rhDo) : P.rhDo,
    };
}

/**
 * Nová hranica z poľa v Nastavení: celé číslo v rozsahu, ktoré ostane od druhej hranice aspoň o 1. Nezmysel nechá pôvodné.
 * @param {Pohodlie} p @param {keyof Pohodlie} kluc @param {number} hodnota @returns {Pohodlie}
 */
export function zmenPohodlie(p, kluc, hodnota) {
    const v = Math.round(hodnota);
    const [a, b] = kluc.startsWith('t') ? IZBA.rozsah.t : IZBA.rozsah.rh;
    if (!Number.isFinite(v) || v < a || v > b) return p;
    const novy = { ...p, [kluc]: v };
    return novy.tOd < novy.tDo && novy.rhOd < novy.rhDo ? novy : p;
}

export const IZBA_TEXTS = {
    /** Nadpis okna po ťuknutí na dom, keď je v ňom teplomer. */
    nazov: 'Doma',
    meranie: (/** @type {string} */ cas) => `Meranie ${cas}`,
    ticho: (/** @type {string} */ cas) => `Neozýva sa od ${cas}`,
    bateria: (/** @type {number} */ p) => `batéria ${p} %`,
    dnes: (/** @type {string} */ od, /** @type {string} */ po) => `dnes ${od} – ${po}`,
    stav: { dobre: 'v pohodlí', sucho: 'suchý vzduch', vlhko: 'vlhko', chladno: 'chladno', teplo: 'teplo' },
    jednotkaT: '°C',
    jednotkaRh: '%',
    teplota: 'Teplota',
    vlhkost: 'Vlhkosť',
    pohodlie: 'pohodlie',
    stopa: 'dnes od 0:00',
    /** Mapa pre čítačku. */
    mapa: (/** @type {string} */ t, /** @type {number} */ rh, /** @type {string} */ stav) =>
        `Mapa pohodlia: ${t} °C, vlhkosť ${rh} %, ${stav}`,
    podrobnosti: 'Podrobnosti',
    bateriaL: 'Batéria',
    usb: 'z USB',
    posledne: 'Posledné meranie',
    /** Nadpis Svetla pod teplomerom a rozbaľovanie farby (P1). */
    svetlo: 'Svetlo',
    farba: 'Farba a biela',
    /** Dom v scéne karty Teraz pre čítačku, keď je v ňom teplomer. */
    dom: 'Doma: teplota, vlhkosť a svetlo',
    domBezSvetla: 'Doma: teplota a vlhkosť',
};

/** Neozýva sa teplomer dlhšie ako IZBA.tichoMin? @param {IzbaInfo} i @param {number} nowMs */
export const izbaTicho = (i, nowMs) => nowMs - i.at > IZBA.tichoMin * 60e3;

/** Batéria pod 15 % (na batériách). @param {IzbaInfo} i */
const slabaBateria = (i) => !i.usb && i.bat !== null && i.bat <= 15;

/** Čas merania miestne. @param {number} ms @param {string} tz */
const cas = (ms, tz) => minutesToTimeStr(localMinutes(new Date(ms), tz));

/**
 * Kde je meranie voči hraniciam: najprv vlhkosť (na tú sa dá niečo urobiť - vetrať, vlhčiť), potom teplota.
 * @param {number} t @param {number} rh @param {Pohodlie} p @returns {keyof typeof IZBA_TEXTS.stav}
 */
export function stavPohodlia(t, rh, p) {
    if (rh < p.rhOd) return 'sucho';
    if (rh > p.rhDo) return 'vlhko';
    if (t < p.tOd) return 'chladno';
    if (t > p.tDo) return 'teplo';
    return 'dobre';
}

/**
 * Rozsah osi: predvolený, rozšírený po celé párne čísla, aby sa do neho zmestili hodnoty a hranice.
 * @param {number[]} zaklad @param {number[]} hodnoty @param {number} okraj @param {number} krok
 */
function os(zaklad, hodnoty, okraj, krok) {
    const od = Math.min(zaklad[0], ...hodnoty.map((h) => h - okraj));
    const po = Math.max(zaklad[1], ...hodnoty.map((h) => h + okraj));
    return [Math.floor(od / krok) * krok, Math.ceil(po / krok) * krok];
}

/** Body na osi (popisky) od `od` po `po` po `krok`. @param {number} od @param {number} po @param {number} krok */
const delenie = (od, po, krok) => Array.from({ length: Math.floor((po - od) / krok) + 1 }, (_, i) => od + i * krok);

/**
 * Okno Doma (O3): hlava, veľké čísla, mapa pohodlia a podrobnosti. Mapa má vodorovne vlhkosť, zvislo teplotu, súradnice
 * v percentách plochy (0 vľavo hore); zelené pole sú hranice pohodlia, stopa body dneška, bod posledné meranie.
 * @param {IzbaStav} s @param {Pohodlie} p @param {Date} now @param {string} tz
 */
export function izbaPanel(s, p, now, tz) {
    const T = IZBA_TEXTS;
    const ticho = izbaTicho(s, now.getTime());
    const dnes = localDateKey(now, tz);
    const body = s.body.filter((b) => localDateKey(new Date(b[0]), tz) === dnes);
    const teploty = [...body.map((b) => b[1]), s.t];
    const vlhkosti = [...body.map((b) => b[2]), s.rh];
    const [tOd, tDo] = os(IZBA.mapa.t, [...teploty, p.tOd, p.tDo], 1, 2);
    const [rOd, rDo] = os(IZBA.mapa.rh, [...vlhkosti, p.rhOd, p.rhDo], 5, 10);
    const x = (/** @type {number} */ rh) => Math.round(((rh - rOd) / (rDo - rOd)) * 1000) / 10;
    const y = (/** @type {number} */ t) => Math.round(((tDo - t) / (tDo - tOd)) * 1000) / 10;
    const stav = stavPohodlia(s.t, s.rh, p);
    const pod = ticho ? T.ticho(cas(s.at, tz)) : T.meranie(cas(s.at, tz));
    const bat = slabaBateria(s) ? T.bateria(/** @type {number} */ (s.bat)) : '';
    return {
        nadpis: T.nazov,
        pod: bat ? `${pod} · ${bat}` : pod,
        upozorni: ticho || !!bat,
        ticho,
        t: fmt1(s.t),
        rh: String(s.rh),
        jednotkaT: T.jednotkaT,
        jednotkaRh: T.jednotkaRh,
        dnes: T.dnes(fmt1(Math.min(...teploty)), fmt1(Math.max(...teploty))),
        stav,
        stavText: T.stav[stav],
        mapa: {
            popis: T.mapa(fmt1(s.t), s.rh, T.stav[stav]),
            zona: { x1: x(p.rhOd), x2: x(p.rhDo), y1: y(p.tDo), y2: y(p.tOd) },
            stopa: body.map((b) => [x(b[2]), y(b[1])]),
            bod: { x: x(s.rh), y: y(s.t) },
            osX: delenie(rOd, rDo, 20).map((v) => ({ x: x(v), text: `${v} %` })),
            osY: delenie(tOd, tDo, 4).map((v) => ({ y: y(v), text: `${v}°` })),
            legenda: { pohodlie: T.pohodlie, stopa: T.stopa },
        },
        podrobnosti: {
            nadpis: T.podrobnosti,
            riadky: [...(s.usb || s.bat !== null ? [[T.bateriaL, s.usb ? T.usb : `${s.bat} %`]] : []), [T.posledne, cas(s.at, tz)]],
        },
    };
}

/**
 * Stav pripojenia v Nastavení › Čo máš doma: kedy meral (a batéria), alebo od kedy sa neozýva.
 * @param {IzbaInfo} i @param {Date} now @param {string} tz @returns {{ tone: string, text: string }}
 */
export function pripojenieIzby(i, now, tz) {
    if (izbaTicho(i, now.getTime())) return { tone: 'stale', text: `neozýva sa od ${cas(i.at, tz)}` };
    const bat = i.usb ? '' : i.bat === null ? '' : ` · batéria ${i.bat} %`;
    return { tone: slabaBateria(i) ? 'wait' : 'ok', text: `meranie ${cas(i.at, tz)}${bat}` };
}

/** Kopírovanie adresy pre teplomer (ako pri svetle). @typedef {import('./svetlo.js').SvetloKopia} IzbaKopia */

export const IZBA_NAST_TEXTS = {
    intro: 'Teplomer Shelly sa sám pripojí k appke a pošle meranie vždy, keď sa zobudí. Teplotu a vlhkosť ukáže ťuknutie na dom na karte Teraz.',
    stav: 'Teplomer',
    nikdy: 'ešte sa nepripojil',
    adresa: 'Adresa pre teplomer',
    tlacidlo: /** @type {[string, string]} */ (['Skopíruj adresu', 'Skopírovať adresu']),
    hotovo: 'Adresa je v schránke.',
    rucne: /** @type {[string, string]} */ ([
        'Schránka nie je dostupná. Skopíruj adresu z poľa.',
        'Schránka nie je dostupná. Skopírujte adresu z poľa.',
    ]),
    kroky: /** @type {Array<[string, string]>} */ ([
        [
            'Stlač tlačidlo teplomera, aby sa zobudil. V prehliadači ho otvor cez jeho adresu v domácej sieti a choď do Settings › Outbound WebSocket.',
            'Stlačte tlačidlo teplomera, aby sa zobudil. V prehliadači ho otvorte cez jeho adresu v domácej sieti a choďte do Settings › Outbound WebSocket.',
        ],
        ['Zapni ho, do Server vlož skopírovanú adresu a ulož.', 'Zapnite ho, do Server vložte skopírovanú adresu a uložte.'],
        [
            'Teplomer sa ozve, keď sa nabudúce zobudí. Adresa je len pre túto domácnosť, nikomu ju neposielaj.',
            'Teplomer sa ozve, keď sa nabudúce zobudí. Adresa je len pre túto domácnosť, nikomu ju neposielajte.',
        ],
    ]),
    pohodlie: 'Pohodlie na mape',
    pohodlieNote: 'Zelené pole na mape v okne Doma. Platí pre tento telefón.',
    tOd: 'Teplota od',
    tDo: 'Teplota do',
    rhOd: 'Vlhkosť od',
    rhDo: 'Vlhkosť do',
    menej: (/** @type {string} */ co) => `${co}: menej`,
    viac: (/** @type {string} */ co) => `${co}: viac`,
};

/** Polia hraníc pohodlia v Nastavení po poradí. @type {Array<{ kluc: keyof Pohodlie, jednotka: string }>} */
const POLIA = [
    { kluc: 'tOd', jednotka: '°C' },
    { kluc: 'tDo', jednotka: '°C' },
    { kluc: 'rhOd', jednotka: '%' },
    { kluc: 'rhDo', jednotka: '%' },
];

/**
 * Časť okna veci Teplomer v izbe v Nastavení: stav, adresa s kľúčom pre Outbound WebSocket, kroky a hranice pohodlia.
 * Polia môžu chýbať: starý web/state.js z cache po nasadení ich nemá.
 * @param {{ izba?: IzbaStav | null, izbaAdresa?: string, izbaKopia?: IzbaKopia, izbaPohodlie?: Pohodlie, now: Date,
 *   site: { timezone: string }, voice: import('./messages-core.js').Voice }} s
 */
export function izbaSekcia(s) {
    const T = IZBA_NAST_TEXTS;
    const v = (/** @type {string | [string, string]} */ t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const kopia = s.izbaKopia ?? 'nic';
    const p = s.izbaPohodlie ?? pohodlieZ(null);
    return {
        intro: T.intro,
        stavLabel: T.stav,
        stav: s.izba ? pripojenieIzby(s.izba, s.now, s.site.timezone) : { tone: 'wait', text: T.nikdy },
        adresaLabel: T.adresa,
        adresa: s.izbaAdresa ?? '',
        tlacidlo: v(T.tlacidlo),
        sprava: kopia === 'hotovo' ? T.hotovo : kopia === 'rucne' ? v(T.rucne) : '',
        kroky: T.kroky.map(v),
        pohodlie: T.pohodlie,
        pohodlieNote: T.pohodlieNote,
        polia: POLIA.map(({ kluc, jednotka }) => ({
            kluc,
            label: T[kluc],
            text: `${p[kluc]} ${jednotka}`,
            menej: zmenPohodlie(p, kluc, p[kluc] - 1) !== p,
            viac: zmenPohodlie(p, kluc, p[kluc] + 1) !== p,
            menejLabel: T.menej(T[kluc]),
            viacLabel: T.viac(T[kluc]),
        })),
    };
}
