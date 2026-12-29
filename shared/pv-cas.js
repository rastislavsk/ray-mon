import { STALE_PV_MS } from './config.js';
import { localDateKey, localMinutes } from './solar.js';

const MIN = 60 * 1000;

export const TICHO = { mlciMin: 20, platiMs: 35 * MIN, minKw: 0.1, hodiny: [9, 15] };

export const casMerania = (t, now) => new Date(Number.isFinite(t) && t > 0 ? Math.min(t, now.getTime()) : now.getTime()).toISOString();

export function casZ(v) {
    const n = typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)) ? Number(v) : NaN;
    if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
    return typeof v === 'string' && /T.*(Z|[+-]\d{2}:?\d{2})$/.test(v) ? Date.parse(v) : NaN;
}

export function casBezPasma(text, now, pasma) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(typeof text === 'string' ? text : '');
    if (!m) return NaN;
    const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
    const utc = Date.UTC(y, mo - 1, d, h, mi, s);
    const mozne = pasma.map((tz) => utc - posun(new Date(utc), tz)).filter((t) => t <= now.getTime() + 5 * MIN);
    return mozne.find((t) => now.getTime() - t <= STALE_PV_MS) ?? mozne[0] ?? NaN;
}

function posun(at, tz) {
    const den = ( z) => Date.parse(`${localDateKey(at, z)}T00:00:00Z`) + localMinutes(at, z) * MIN;
    return den(tz) - den('UTC');
}

export function bezStarychSuctov(pv, now, tz) {
    const vtedy = localDateKey(new Date(pv.measuredAt ?? pv.updatedAt), tz);
    const dnes = localDateKey(now, tz);
    return vtedy === dnes ? pv : { ...pv, ...inySuctovyDen(pv, vtedy, dnes, null) };
}

function inySuctovyDen(pv, vtedy, dnes, k) {
    const nove = ( v) => (v === null ? null : k);
    return {
        dailyEnergyKwh: nove(pv.dailyEnergyKwh),
        monthEnergyKwh: vtedy.slice(0, 7) === dnes.slice(0, 7) ? pv.monthEnergyKwh : nove(pv.monthEnergyKwh),
        yearEnergyKwh: vtedy.slice(0, 4) === dnes.slice(0, 4) ? pv.yearEnergyKwh : nove(pv.yearEnergyKwh),
    };
}

export function pvDnes(pv, now, tz) {
    if (!pv) return pv;
    const at = new Date(pv.updatedAt);
    const [vtedy, dnes] = [localDateKey(at, tz), localDateKey(now, tz)];
    if (vtedy >= dnes) return pv;
    const k = now.getTime() - at.getTime() <= STALE_PV_MS ? 0 : null;
    return { ...pv, ...inySuctovyDen(pv, vtedy, dnes, k), realCurveToday: [] };
}

const cezDen = (min) => min >= TICHO.hodiny[0] * 60 && min < TICHO.hodiny[1] * 60;

export function tichoOd(kw, krivka, now, tz) {
    if (kw === null || !krivka?.at || !Array.isArray(krivka.body)) return null;
    if (krivka.den !== localDateKey(now, tz) || now.getTime() - krivka.at > TICHO.platiMs) return null;
    const min = localMinutes(now, tz);
    if (kw < TICHO.minKw && !cezDen(min)) return null;
    const posledny = krivka.body.at(-1)?.[0] ?? 0;
    if (localMinutes(new Date(krivka.at), tz) - posledny <= TICHO.mlciMin) return null;
    return now.getTime() - (min - posledny) * MIN;
}

export function lenCerstve(pv, now) {
    if (!pv.measuredAt || now.getTime() - Date.parse(pv.measuredAt) <= TICHO.mlciMin * MIN) return pv;
    return { ...pv, realTimePowerKw: null, sietKw: null };
}
