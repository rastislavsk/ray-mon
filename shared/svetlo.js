// Svetlo Shelly (docs/navrhy/svetlo-shelly.html, U1 + O1, 3. 12. 2026). Žiarovka Shelly Multicolor Bulb Gen3 sa sama
// pripojí WebSocketom k Durable Objectu `Svetlo` (worker/src/svetlo.js) a posiela mu svoj stav (NotifyFullStatus,
// NotifyStatus). Objekt z nich skladá stav, appka mení len farbu, bielu a jas (RGBCCT.Set) - zapnúť a vypnúť ostáva
// cloudu Shelly a vypínaču na stene, preto príkaz nikdy nenesie `on` a zhasnuté svetlo nemení nik. Čisté funkcie.

import { SVETLO } from './config.js';
import { minutesToTimeStr } from './format.js';
import { polite } from './messages-zaklad.js';
import { localMinutes } from './solar.js';
import { isObj } from './valid.js';

/** Komponent svetla žiarovky. */
const KOMPONENT = 'rgbcct:0';

/**
 * Stav svetla, ktorý drží Worker: kedy prišla posledná správa (`at`, ms), ID žiarovky, či svieti (`output`), režim farba
 * (`rgb`) či biela (`cct`), farba 0 – 255, teplota bielej v K, jas v % a príkon vo W. Appka dostane navyše `spojene` -
 * či je žiarovka práve pripojená. @typedef {{ at: number, id: string, output: boolean, mode: Rezim, rgb: number[],
 *   ct: number, jas: number, w: number | null }} SvetloInfo
 */
/** @typedef {SvetloInfo & { spojene: boolean }} SvetloStav */
/** @typedef {'rgb' | 'cct'} Rezim */
/** Príkaz appky: farba alebo biela, vždy s jasom. @typedef {{ mode: 'rgb', rgb: number[], jas: number } | { mode: 'cct', ct: number, jas: number }} Prikaz */

/** @param {unknown} v @param {number} min @param {number} max @returns {v is number} */
const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
/** @param {unknown} v */
const farbaZ = (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => vRozsahu(x, 0, 255)) ? v.map(Math.round) : null);

/** Stav pred prvou správou so svetlom. @param {number} nowMs @returns {SvetloInfo} */
const prazdny = (nowMs) => ({ at: nowMs, id: '', output: false, mode: 'rgb', rgb: [255, 255, 255], ct: SVETLO.ctMin, jas: 100, w: null });

/**
 * Hodnoty komponentu svetla zo správy cez doterajší stav: čo správa nemá alebo má zle, ostane.
 * @param {SvetloInfo} z @param {Record<string, unknown>} c @returns {SvetloInfo}
 */
const zlozSvetlo = (z, c) => ({
    ...z,
    output: typeof c.output === 'boolean' ? c.output : z.output,
    mode: c.mode === 'rgb' || c.mode === 'cct' ? c.mode : z.mode,
    rgb: farbaZ(c.rgb) ?? z.rgb,
    ct: vRozsahu(c.ct, SVETLO.ctMin, SVETLO.ctMax) ? Math.round(c.ct) : z.ct,
    jas: vRozsahu(c.brightness, 0, 100) ? Math.round(c.brightness) : z.jas,
    w: vRozsahu(c.apower, 0, 1000) ? c.apower : z.w,
});

/** ID žiarovky (`src` správy), inak null. @param {unknown} src */
const idZariadenia = (src) => (typeof src === 'string' && src ? src.slice(0, 64) : null);

/** Objekt zo správy žiarovky (JSON), inak null. @param {unknown} text @returns {Record<string, any> | null} */
function sprava(text) {
    try {
        const m = JSON.parse(String(text));
        return isObj(m) && !Array.isArray(m) ? m : null;
    } catch {
        return null;
    }
}

/**
 * Stav zložený z doterajšieho a správy žiarovky (JSON text z WebSocketu). Správa bez stavu svetla (odpoveď na príkaz, iná
 * udalosť) posunie len `at`; nezmysel je null - nič sa nezapíše.
 * @param {SvetloInfo | null} stary @param {unknown} text @param {number} nowMs @returns {SvetloInfo | null}
 */
export function zSpravy(stary, text, nowMs) {
    const m = sprava(text);
    if (!m) return null;
    const id = idZariadenia(m.src) ?? stary?.id ?? '';
    const c = isObj(m.params) && isObj(m.params[KOMPONENT]) ? m.params[KOMPONENT] : null;
    if (!c && !stary && !id) return null;
    const z = { ...(stary ?? prazdny(nowMs)), at: nowMs, id };
    return c ? zlozSvetlo(z, c) : z;
}

/**
 * Stav z úložiska Workera či z odpovede pre appku, alebo null. `spojene` chýba v úložisku - vtedy false.
 * @param {unknown} raw @returns {SvetloStav | null}
 */
export function svetloZ(raw) {
    if (!isObj(raw) || typeof raw.at !== 'number' || typeof raw.output !== 'boolean') return null;
    const rgb = farbaZ(raw.rgb);
    if (!rgb || (raw.mode !== 'rgb' && raw.mode !== 'cct')) return null;
    if (!vRozsahu(raw.ct, SVETLO.ctMin, SVETLO.ctMax) || !vRozsahu(raw.jas, 0, 100)) return null;
    return {
        at: raw.at,
        id: typeof raw.id === 'string' ? raw.id : '',
        output: raw.output,
        mode: raw.mode,
        rgb,
        ct: Math.round(/** @type {number} */ (raw.ct)),
        jas: Math.round(/** @type {number} */ (raw.jas)),
        w: vRozsahu(raw.w, 0, 1000) ? /** @type {number} */ (raw.w) : null,
        spojene: raw.spojene === true,
    };
}

/**
 * Príkaz appky z tela dopytu, alebo null. Jas sa drží od SVETLO.jasMin, aby príkaz svetlo nezhasol.
 * @param {unknown} raw @returns {Prikaz | null}
 */
export function prikazZ(raw) {
    if (!isObj(raw) || !vRozsahu(raw.jas, 0, 100)) return null;
    const jas = Math.max(SVETLO.jasMin, Math.round(/** @type {number} */ (raw.jas)));
    if (raw.mode === 'rgb') {
        const rgb = farbaZ(raw.rgb);
        return rgb ? { mode: 'rgb', rgb, jas } : null;
    }
    if (raw.mode === 'cct' && vRozsahu(raw.ct, SVETLO.ctMin, SVETLO.ctMax))
        return { mode: 'cct', ct: Math.round(/** @type {number} */ (raw.ct)), jas };
    return null;
}

/**
 * Volanie RGBCCT.Set pre žiarovku (JSON-RPC cez WebSocket). Bez `on` - zapnutie patrí cloudu Shelly a vypínaču.
 * @param {Prikaz} p @param {number} cislo poradie volania
 */
export function rpcNastav(p, cislo) {
    const farba = p.mode === 'rgb' ? { rgb: p.rgb } : { ct: p.ct };
    return {
        id: cislo,
        src: 'ray-mon',
        method: 'RGBCCT.Set',
        params: { id: 0, mode: p.mode, ...farba, brightness: p.jas, transition_duration: SVETLO.prechodS },
    };
}

/** Stav po príkaze, kým žiarovka nepotvrdí. @param {SvetloInfo} s @param {Prikaz} p @returns {SvetloInfo} */
export const poPrikaze = (s, p) => ({ ...s, mode: p.mode, jas: p.jas, ...(p.mode === 'rgb' ? { rgb: p.rgb } : { ct: p.ct }) });

/** Svieti žiarovka - je pripojená a zapnutá? Len vtedy jej appka mení farbu. @param {SvetloStav | null} s */
export const svieti = (s) => !!s && s.spojene && s.output;

/**
 * Približná farba bielej pri teplote v K (krivka čierneho telesa, Tanner Helland), 0 – 255.
 * @param {number} k @returns {number[]}
 */
export function farbaBielej(k) {
    const t = k / 100;
    const ohranic = (/** @type {number} */ v) => Math.round(Math.min(255, Math.max(0, v)));
    const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
    const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    return [ohranic(r), ohranic(g), ohranic(b)];
}

/** Farba, ktorou svetlo svieti (bez jasu). @param {SvetloInfo} s @returns {number[]} */
export const farbaSvetla = (s) => (s.mode === 'rgb' ? s.rgb : farbaBielej(s.ct));

/**
 * Odtieň (0 – 360) a sýtosť (0 – 1) farby - poloha bežca na kruhu farieb.
 * @param {number[]} rgb @returns {{ h: number, s: number }}
 */
export function rgbNaHs(rgb) {
    const [r, g, b] = rgb.map((x) => x / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (max === 0 || d === 0) return { h: 0, s: 0 };
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: d / max };
}

/**
 * Farba z kruhu: odtieň a sýtosť pri plnom jase (jas má žiarovka zvlášť).
 * @param {number} h @param {number} s @returns {number[]}
 */
export function hsNaRgb(h, s) {
    const f = (/** @type {number} */ n) => {
        const k = (n + h / 60) % 6;
        return 1 - s * Math.max(0, Math.min(k, 4 - k, 1));
    };
    return [f(5), f(3), f(1)].map((x) => Math.round(x * 255));
}

export const SVETLO_TEXTS = {
    nazov: 'Svetlo',
    farba: 'Farba',
    biela: 'Biela',
    jas: 'Jas',
    teplota: 'Teplota bielej',
    svieti: 'Svieti',
    nesvieti: 'Nesvieti',
    /** Prečo sa ovládanie nedá použiť: zapína ho cloud Shelly a vypínač, nie Ray-mon. */
    ked: /** @type {[string, string]} */ ([
        'Farbu zmeníš, keď svetlo svieti. Zapína ho vypínač alebo appka Shelly.',
        'Farbu zmeníte, keď svetlo svieti. Zapína ho vypínač alebo appka Shelly.',
    ]),
    neulozene: /** @type {[string, string]} */ ([
        'Zmena sa nedostala k svetlu. Skús to znova.',
        'Zmena sa nedostala k svetlu. Skúste to znova.',
    ]),
    kelvin: (/** @type {number} */ k) => `${k} K`,
    percent: (/** @type {number} */ p) => `${p} %`,
    /** Kruh farieb pre čítačku. */
    kruh: 'Farba svetla',
    /** Dom v scéne karty Teraz pre čítačku. */
    dom: 'Svetlo v dome',
};

/**
 * Riadok stavu v hlave panela (kostra panelov): svieti s príkonom za bodkou, inak nesvieti.
 * @param {SvetloStav} s
 */
export function stavSvetla(s) {
    const T = SVETLO_TEXTS;
    if (!svieti(s)) return T.nesvieti;
    return s.w === null ? T.svieti : `${T.svieti} · ${Math.round(s.w)} W`;
}

/**
 * Stav pripojenia v Nastavení › Čo máš doma: pripojená, alebo od kedy mlčí (vypnutá vypínačom je tiež bez spojenia).
 * @param {SvetloStav} s @param {Date} now @param {string} tz @returns {{ tone: string, text: string }}
 */
export function pripojenieSvetla(s, now, tz) {
    if (s.spojene) return { tone: 'ok', text: s.output ? 'pripojené · svieti' : 'pripojené · nesvieti' };
    return { tone: 'wait', text: `bez spojenia od ${minutesToTimeStr(localMinutes(new Date(s.at), tz))}` };
}

/**
 * Kopírovanie adresy pre žiarovku v Nastavení: `nic` ešte nebolo, `hotovo` je v schránke, `rucne` schránka nie je
 * dostupná (adresa je v poli na ručné skopírovanie). @typedef {'nic' | 'hotovo' | 'rucne'} SvetloKopia
 */

export const SVETLO_NAST_TEXTS = {
    intro: 'Žiarovka Shelly sa sama pripojí k appke. Appka jej mení farbu a jas, zapína ju vypínač alebo appka Shelly.',
    /** Kde sa svetlo ovláda - len pri žiarovke, ktorú Worker pozná, inak dom na karte Teraz nie je tlačidlo. */
    kde: /** @type {[string, string]} */ ([
        'Farbu a jas zmeníš ťuknutím na dom na karte Teraz.',
        'Farbu a jas zmeníte ťuknutím na dom na karte Teraz.',
    ]),
    stav: 'Žiarovka',
    nikdy: 'ešte sa nepripojila',
    adresa: 'Adresa pre žiarovku',
    tlacidlo: /** @type {[string, string]} */ (['Skopíruj adresu', 'Skopírovať adresu']),
    hotovo: 'Adresa je v schránke.',
    rucne: /** @type {[string, string]} */ ([
        'Schránka nie je dostupná. Skopíruj adresu z poľa.',
        'Schránka nie je dostupná. Skopírujte adresu z poľa.',
    ]),
    kroky: /** @type {Array<[string, string]>} */ ([
        [
            'V prehliadači otvor žiarovku cez jej adresu v domácej sieti a choď do Settings › Outbound WebSocket.',
            'V prehliadači otvorte žiarovku cez jej adresu v domácej sieti a choďte do Settings › Outbound WebSocket.',
        ],
        ['Zapni ho, do Server vlož skopírovanú adresu a ulož.', 'Zapnite ho, do Server vložte skopírovanú adresu a uložte.'],
        [
            'Žiarovka sa pripojí do minúty. Adresa je len pre túto domácnosť, nikomu ju neposielaj.',
            'Žiarovka sa pripojí do minúty. Adresa je len pre túto domácnosť, nikomu ju neposielajte.',
        ],
    ]),
};

/**
 * Časť okna Svetlo v Nastavení › Čo máš doma: stav pripojenia, adresa s kľúčom pre Outbound WebSocket žiarovky a kroky.
 * Polia môžu chýbať: starý web/state.js z cache po nasadení ich nemá.
 * @param {{ svetlo?: SvetloStav | null, svetloAdresa?: string, svetloKopia?: SvetloKopia, now: Date, site: { timezone: string },
 *   voice: import('./messages-core.js').Voice }} s
 */
export function svetloSekcia(s) {
    const T = SVETLO_NAST_TEXTS;
    const v = (/** @type {string | [string, string]} */ t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const kopia = s.svetloKopia ?? 'nic';
    return {
        intro: s.svetlo ? `${T.intro} ${v(T.kde)}` : T.intro,
        stavLabel: T.stav,
        stav: s.svetlo ? pripojenieSvetla(s.svetlo, s.now, s.site.timezone) : { tone: 'wait', text: T.nikdy },
        adresaLabel: T.adresa,
        adresa: s.svetloAdresa ?? '',
        tlacidlo: v(T.tlacidlo),
        sprava: kopia === 'hotovo' ? T.hotovo : kopia === 'rucne' ? v(T.rucne) : '',
        kroky: T.kroky.map(v),
    };
}
