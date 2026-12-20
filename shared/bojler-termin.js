import { BOJLER, BOJLER_TERMIN, DEVICES, MINUTES_PER_DAY } from './config.js';
import { DATE_RE, isObj } from './valid.js';

const T = BOJLER_TERMIN;
const MIN = 60 * 1000;
const STVRTI = MINUTES_PER_DAY / T.stvrtMin;
const PRIKON_W =  (DEVICES.find((d) => d.name === 'Bojler')).powerKw * 1000;

export const RYCHLOSTI_ZACIATOK = { zac: null, r: [], p: null };

export function krokRychlosti(s, h) {
    const p = h.hreje ? Math.round(h.w) : s.p;
    const zac = s.zac !== null && h.at - s.zac.posl <= BOJLER.tichoMin * MIN ? s.zac : null;
    if (h.hreje && h.t !== null) return { ...s, p, zac: zac ? { ...zac, posl: h.at } : { at: h.at, t: h.t, posl: h.at } };
    const r = zac && !h.hreje && h.t !== null ? rychlostUseku(zac, h.t, h.at) : null;
    return { p, zac: null, r: r === null ? s.r : [...s.r, r].slice(-T.behov) };
}

function rychlostUseku(zac, t, at) {
    const min = (at - zac.at) / MIN;
    const rast = t - zac.t;
    const r = Math.round((rast / (min / 60)) * 10) / 10;
    return min >= T.minUsekMin && rast >= T.minRastC && r >= T.rychlostMin && r <= T.rychlostMax ? r : null;
}

export const prikonBojlera = (s) => s?.p ?? PRIKON_W;

export const terminZ = (m) =>
    typeof m === 'number' && Number.isInteger(m) && m >= T.odMin && m <= T.doMin && m % T.krokMin === 0 ? m : null;

export const posunTermin = (m, smer) => Math.min(T.doMin, Math.max(T.odMin, m + smer * T.krokMin));

export const objemZ = (l) =>
    typeof l === 'number' && Number.isInteger(l) && l >= T.objemMinL && l <= T.objemMaxL && l % T.objemKrokL === 0 ? l : null;

export function posunObjem(l, smer) {
    if (l === null) return smer > 0 ? T.objemStartL : null;
    if (smer < 0 && l <= T.objemMinL) return null;
    return Math.min(T.objemMaxL, l + smer * T.objemKrokL);
}

export function vstupyZ(raw) {
    if (!isObj(raw) || typeof raw.d !== 'string' || !DATE_RE.test(raw.d)) return null;
    const pole = ( a,  max) =>
        Array.isArray(a) && a.length === STVRTI && a.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= max)
            ? a.map((x) => Math.round(x * 1000) / 1000)
            : null;
    const free = pole(raw.free, 100);
    const cena = pole(raw.cena, 1e6);
    const slnko =
        typeof raw.slnko === 'number' && Number.isFinite(raw.slnko) && raw.slnko >= 0
            ? { slnko: Math.round(raw.slnko * 10000) / 10000 }
            : {};
    const vt = Array.isArray(raw.vt) && raw.vt.length === STVRTI && raw.vt.every((x) => x === 0 || x === 1) ? { vt: raw.vt } : {};
    return free && cena ? { d: raw.d, free, cena, ...slnko, ...vt } : null;
}

export function poslatVstupy(pred, v, kluc, at) {
    if (!pred || pred.d !== v.d || pred.kluc !== kluc || pred.cena.join() !== v.cena.join()) return true;
    return pred.free.join() !== v.free.join() && at - pred.at >= T.posielanieMin * MIN;
}

