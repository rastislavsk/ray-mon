import { SVETLO } from './config.js';
import { polite } from './messages-zaklad.js';
import { bezServera, kedyTicho, TICHO_TEXTS } from './ticho.js';
import { isObj } from './valid.js';

const KOMPONENT = 'rgbcct:0';

const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const farbaZ = (v) => (Array.isArray(v) && v.length === 3 && v.every((x) => vRozsahu(x, 0, 255)) ? v.map(Math.round) : null);

const prazdny = (nowMs) => ({ at: nowMs, id: '', output: false, mode: 'rgb', rgb: [255, 255, 255], ct: SVETLO.ctMin, jas: 100, w: null });

const zlozSvetlo = (z, c) => ({
    ...z,
    output: typeof c.output === 'boolean' ? c.output : z.output,
    mode: c.mode === 'rgb' || c.mode === 'cct' ? c.mode : z.mode,
    rgb: farbaZ(c.rgb) ?? z.rgb,
    ct: vRozsahu(c.ct, SVETLO.ctMin, SVETLO.ctMax) ? Math.round(c.ct) : z.ct,
    jas: vRozsahu(c.brightness, 0, 100) ? Math.round(c.brightness) : z.jas,
    w: vRozsahu(c.apower, 0, 1000) ? c.apower : z.w,
});

const idZariadenia = (src) => (typeof src === 'string' && src ? src.slice(0, 64) : null);

function sprava(text) {
    try {
        const m = JSON.parse(String(text));
        return isObj(m) && !Array.isArray(m) ? m : null;
    } catch {
        return null;
    }
}

function komponentZ(m) {
    if (isObj(m.params) && isObj(m.params[KOMPONENT])) return m.params[KOMPONENT];
    return isObj(m.result) && 'output' in m.result ? m.result : null;
}

export function zSpravy(stary, text, nowMs) {
    const m = sprava(text);
    if (!m) return null;
    const id = idZariadenia(m.src) ?? stary?.id ?? '';
    const c = komponentZ(m);
    if (!c && !stary && !id) return null;
    const z = { ...(stary ?? prazdny(nowMs)), at: nowMs, id };
    return c ? zlozSvetlo(z, c) : z;
}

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
        ct: Math.round( (raw.ct)),
        jas: Math.round( (raw.jas)),
        w: vRozsahu(raw.w, 0, 1000) ?  (raw.w) : null,
        spojene: raw.spojene === true,
        ...(raw.neiste === true ? { neiste:  (true) } : {}),
    };
}

export function prikazZ(raw) {
    if (!isObj(raw) || !vRozsahu(raw.jas, 0, 100)) return null;
    const jas = Math.max(SVETLO.jasMin, Math.round( (raw.jas)));
    if (raw.mode === 'rgb') {
        const rgb = farbaZ(raw.rgb);
        return rgb ? { mode: 'rgb', rgb, jas } : null;
    }
    if (raw.mode === 'cct' && vRozsahu(raw.ct, SVETLO.ctMin, SVETLO.ctMax))
        return { mode: 'cct', ct: Math.round( (raw.ct)), jas };
    return null;
}

export function rpcNastav(p, cislo) {
    const farba = p.mode === 'rgb' ? { rgb: p.rgb } : { ct: p.ct };
    return {
        id: cislo,
        src: 'ray-mon',
        method: 'RGBCCT.Set',
        params: { id: 0, mode: p.mode, ...farba, brightness: p.jas, transition_duration: SVETLO.prechodS },
    };
}

export const rpcStav = (cislo) => ({ id: cislo, src: 'ray-mon', method: 'RGBCCT.GetStatus', params: { id: 0 } });

export function odpovedZ(text) {
    const m = sprava(text);
    if (!m || typeof m.id !== 'number' || 'method' in m) return null;
    return { id: m.id, ok: !('error' in m) };
}

export const poPrikaze = (s, p) => ({ ...s, mode: p.mode, jas: p.jas, ...(p.mode === 'rgb' ? { rgb: p.rgb } : { ct: p.ct }) });

export const svieti = (s) => !!s && s.spojene && !s.neiste && s.output;

export function farbaBielej(k) {
    const t = k / 100;
    const ohranic = ( v) => Math.round(Math.min(255, Math.max(0, v)));
    const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
    const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    return [ohranic(r), ohranic(g), ohranic(b)];
}

export const farbaSvetla = (s) => (s.mode === 'rgb' ? s.rgb : farbaBielej(s.ct));

export function rgbNaHs(rgb) {
    const [r, g, b] = rgb.map((x) => x / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (max === 0 || d === 0) return { h: 0, s: 0 };
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: d / max };
}

export function hsNaRgb(h, s) {
    const f = ( n) => {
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
    neodpoveda: 'Neodpovedá · možno je vypnuté vypínačom',
    ked:  ([
        'Farbu zmeníš, keď svetlo svieti. Zapína ho vypínač alebo appka Shelly.',
        'Farbu zmeníte, keď svetlo svieti. Zapína ho vypínač alebo appka Shelly.',
    ]),
    neulozene:  ([
        'Zmena sa nedostala k svetlu. Skús to znova.',
        'Zmena sa nedostala k svetlu. Skúste to znova.',
    ]),
    nepotvrdene:  ([
        'Svetlo zmenu nepotvrdilo. Skontroluj vypínač a skús to znova.',
        'Svetlo zmenu nepotvrdilo. Skontrolujte vypínač a skúste to znova.',
    ]),
    kelvin: ( k) => `${k} K`,
    percent: ( p) => `${p} %`,
    kruh: 'Farba svetla',
    dom: 'Svetlo v dome',
};

export function stavSvetla(s, now, tz, server) {
    const T = SVETLO_TEXTS;
    if (server?.at && bezServera(server, now.getTime())) return TICHO_TEXTS.spojenie(kedyTicho(server.at, now, tz));
    if (s.spojene && s.neiste) return T.neodpoveda;
    if (!svieti(s)) return T.nesvieti;
    return s.w === null ? T.svieti : `${T.svieti} · ${Math.round(s.w)} W`;
}

export function pripojenieSvetla(s, now, tz) {
    const kedy = kedyTicho(s.at, now, tz);
    if (s.spojene && s.neiste) return { tone: 'wait', text: `neodpovedá od ${kedy}` };
    if (s.spojene) return { tone: 'ok', text: s.output ? 'pripojené · svieti' : 'pripojené · nesvieti' };
    return { tone: 'wait', text: `bez spojenia od ${kedy}` };
}

export const SVETLO_NAST_TEXTS = {
    intro: 'Žiarovka Shelly sa sama pripojí k appke. Appka jej mení farbu a jas, zapína ju vypínač alebo appka Shelly.',
    kde:  ([
        'Farbu a jas zmeníš ťuknutím na dom na karte Teraz.',
        'Farbu a jas zmeníte ťuknutím na dom na karte Teraz.',
    ]),
    stav: 'Žiarovka',
    nikdy: 'ešte sa nepripojila',
    adresa: 'Adresa pre žiarovku',
    tlacidlo:  (['Skopíruj adresu', 'Skopírovať adresu']),
    hotovo: 'Adresa je v schránke.',
    rucne:  ([
        'Schránka nie je dostupná. Skopíruj adresu z poľa.',
        'Schránka nie je dostupná. Skopírujte adresu z poľa.',
    ]),
    kroky:  ([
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

export function svetloSekcia(s) {
    const T = SVETLO_NAST_TEXTS;
    const v = ( t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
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
