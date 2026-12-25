import { BOJLER, HISTORIA, PANEL_DNI } from './config.js';
import { parseBezi } from './bezi.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { DATE_RE, isObj } from './valid.js';

const MIN = 60 * 1000;

const r3 = (x) => Math.round(x * 1000) / 1000;
const cislo = (x) => typeof x === 'number' && Number.isFinite(x);

function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

export function domBezBojlera(vyrobaKw, sietKw, bojler, now, ineKw = 0) {
    if (!cislo(vyrobaKw) || !cislo(sietKw)) return null;
    const hreje = bojler && bojler.rele && now - bojler.kontaktAt <= BOJLER.tichoMin * MIN ? Math.max(0, bojler.w) / 1000 : 0;
    return r3(Math.max(0, vyrobaKw - sietKw - hreje - ineKw));
}

const najnovsie = (a) => [...a].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)).slice(-HISTORIA.dni);

function den(dni, d) {
    const x = dni.find((z) => z.d === d);
    return x ? { ...x, h: [...x.h] } : { d, h: Array.from({ length: 24 }, () => null), b: null };
}

const sDnom = (dni, novy) => najnovsie([...dni.filter((z) => z.d !== novy.d), novy]);

export function zapisMeranie({ hodina, dni }, { at, tz, vyrobaKw, domKw, bezKlimy = false }) {
    const d = localDateKey(new Date(at), tz);
    const hod = Math.floor(localMinutes(new Date(at), tz) / 60);
    if (hodina && at <= hodina.t) return { hodina, dni };
    const v = cislo(vyrobaKw) ? [r3(Math.max(0, vyrobaKw))] : [];
    const dom = cislo(domKw) ? [domKw] : [];
    if (hodina && hodina.d === d && hodina.hod === hod) {
        return { hodina: { ...hodina, t: at, v: [...hodina.v, ...v], dom: [...hodina.dom, ...dom] }, dni };
    }
    return { hodina: { d, hod, t: at, v, dom, ...(bezKlimy ? { k: true } : {}) }, dni: hodina ? uzavri(dni, hodina) : dni };
}

function uzavri(dni, h) {
    const x = den(dni, h.d);
    const n = Math.max(h.v.length, h.dom.length);
    const v = h.v.length ? r3(h.v.reduce((s, k) => s + k, 0) / h.v.length) : null;
    x.h[h.hod] = [v, h.dom.length ? r3(median(h.dom)) : null, n];
    if (h.k && x.kd === undefined) x.kd = h.hod;
    return sDnom(dni, x);
}

export function sBojlerom(dni, bojlerDen) {
    const x = den(dni, bojlerDen.den);
    x.b = {
        wh: Math.round(bojlerDen.behy.reduce((s, b) => s + b.wh, 0)),
        ws: Math.round(bojlerDen.behy.reduce((s, b) => s + Math.min(b.wh, b.whSiet), 0)),
        hotovo: bojlerDen.hotovo !== null,
    };
    return sDnom(dni, x);
}

export const bojlerDni = (dni) =>
    dni
        .filter((x) => x.b)
        .slice(-PANEL_DNI)
        .map((x) => {
            const b =  (x.b);
            return { d: x.d, wh: b.wh, ...(typeof b.ws === 'number' ? { ws: b.ws } : {}) };
        });

function hodinySnimky(hourly) {
     const k = Array.from({ length: 24 }, () => null);
     const c = Array.from({ length: 24 }, () => null);
     const v = Array.from({ length: 24 }, () => null);
    for (const p of hourly) {
        if (!Number.isInteger(p.hour) || p.hour < 0 || p.hour > 23) continue;
        k[p.hour] = r3(p.kw);
        c[p.hour] = p.cloud;
        v[p.hour] = p.rh ?? null;
    }
    return { k, c, v };
}

export function snimkaPredpovede(hist, forecast, date, nowMin) {
    if (nowMin < HISTORIA.snimkaOdMin || hist.some((s) => s.d === date)) return hist;
    const day = forecast?.days.find((x) => x.date === date);
    if (!day) return hist;
    const { k, c, v } = hodinySnimky(day.hourly);
    const t = cislo(day.tempMinC) && cislo(day.tempMaxC) ? Math.round(((day.tempMinC + day.tempMaxC) / 2) * 10) / 10 : null;
    return najnovsie([...hist, { d: date, m: nowMin, k, c, t, ...(v.some((x) => x !== null) ? { v } : {}) }]);
}

const hodiny = (a) => Array.isArray(a) && a.length === 24 && a.every((x) => x === null || cislo(x));

function platnaSnimka(x) {
    const { d, m, k, c, t } = x;
    return typeof d === 'string' && DATE_RE.test(d) && Number.isInteger(m) && hodiny(k) && hodiny(c) && (t === null || cislo(t));
}

export function parsePredpovedHist(raw) {
    if (!Array.isArray(raw)) return [];
     const out = [];
    for (const x of raw) {
        if (!isObj(x)) continue;
        const zaznam =  (x);
        if (!platnaSnimka(zaznam)) continue;
        const { d, m, k, c, t, v } = zaznam;
        const vlhkost = hodiny(v) ? { v } : {};
        if (!out.some((s) => s.d === d)) out.push({ d, m, k, c, t, ...vlhkost });
    }
    return najnovsie(out);
}

export function pridajBehy(hist, bezi, today) {
    const nova = parseBezi([...hist.filter((z) => z.d !== today), ...bezi.filter((z) => z.d === today)]);
    const dni = new Set([...new Set(nova.map((z) => z.d))].sort().slice(-HISTORIA.dni));
    return nova.filter((z) => dni.has(z.d));
}

const MAX_BEHOV = 600;

export function zlucSnimky(stare, nove, today) {
    const od = addDays(today, -HISTORIA.dni);
    const prijate = Array.isArray(nove) ? nove.slice(0, HISTORIA.dni + 1) : [];
    return parsePredpovedHist([...(Array.isArray(stare) ? stare : []), ...prijate]).filter((s) => s.d >= od && s.d <= today);
}

export function zlucBehy(stare, nove, today) {
    const od = addDays(today, -HISTORIA.dni);
    const prijate = parseBezi(Array.isArray(nove) ? nove.slice(0, MAX_BEHOV) : []).filter((z) => z.d < today && z.d >= od);
    return parseBezi([...prijate, ...parseBezi(stare)]);
}
