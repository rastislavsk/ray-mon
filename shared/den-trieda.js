import { DEN_TRIEDA, PLAN_DNA } from './config.js';
import { forecastDayPlan } from './day-plan.js';
import { dayCtx } from './mozem-jadro.js';
import { chosen, najlepsiDen } from './plan-dna.js';
import { localDateKey, localMinutes, sunTimes } from './solar.js';
import { DATE_RE } from './valid.js';

export const DEN_TRIEDY = ['vyborny', 'dobry', 'slaby', 'nanic'];

export const silnyDen = (cls) => cls === 'vyborny' || cls === 'dobry';

export function denTrieda(input, devices) {
    return rozbor(dnesCtx(input), input.tariff.currency, devices).cls;
}

export function denTriedaDna(input, index, devices) {
    return rozbor(dnaCtx(input, index), input.tariff.currency, devices).cls;
}

export function denTriedaVeci(input, devices, index = null) {
    const ctx = index === null || !input.forecast ? dnesCtx(input) : dnaCtx({ ...input, forecast: input.forecast }, index);
    return rozbor(ctx, input.tariff.currency, devices);
}

const dnesCtx = (input) => ({ ...dayCtx(input), nowMin: 0 });

function dnaCtx(input, index) {
    const ctx = dayCtx(input);
    const day = input.forecast.days[index];
    return { ...ctx, nowMin: 0, plan: forecastDayPlan(input, index), weakToday: day.peakKw < ctx.th.weakPeakKw };
}

function rozbor(ctx, currency, devices) {
    const own = chosen(devices);
    const list = own.length ? own : chosen(PLAN_DNA.devices);
    const rows = najlepsiDen(ctx, currency, list);
    const veci = list.map(({ item }) => ({ id: item.id, ok: rows.some((r) => r.id === item.id) }));
    const fit = rows.length;
    if (!fit) return { cls: 'nanic', veci };
    if (fit < list.length) return { cls: 'slaby', veci };
    const slabsi = { ...ctx, plan: ctx.plan.map((s) => ({ ...s, kw: s.kw * DEN_TRIEDA.reserve })) };
    return { cls: najlepsiDen(slabsi, currency, list).length === list.length ? 'vyborny' : 'dobry', veci };
}

export function denFaza({ now, site }) {
    const { rise, set } = sunTimes(site, localDateKey(now, site.timezone));
    const m = localMinutes(now, site.timezone);
    if (rise !== null && m < rise) return 'rano';
    if (set !== null && m >= set) return 'vecer';
    return 'den';
}

const devicesKey = (devices) => [...devices].sort().join(',');

export function recordRanna(prev, { date, devices, cls, faza }) {
    const key = devicesKey(devices);
    const final = faza !== 'rano';
    if (!prev || prev.date !== date || prev.devices !== key) return { date, devices: key, cls, final };
    if (prev.final) return prev;
    if (final) return { ...prev, final };
    return prev.cls === cls ? prev : { ...prev, cls };
}

export function rannaFor(r, date, devices) {
    return r && r.date === date && r.devices === devicesKey(devices) ? r.cls : null;
}

export function parseRanna(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const r =  (raw);
    if (typeof r.date !== 'string' || !DATE_RE.test(r.date) || typeof r.devices !== 'string') return null;
    if (!DEN_TRIEDY.includes( (r.cls))) return null;
    return { date: r.date, devices: r.devices, cls:  (r.cls), final: r.final === true };
}

export function denSlovo(cls, faza, ranna, measured) {
    const f = faza === 'vecer' && !measured ? 'rano' : faza;
    const change = f === 'den' && ranna && ranna !== cls ? (DEN_TRIEDY.indexOf(cls) < DEN_TRIEDY.indexOf(ranna) ? 'lepsi' : 'horsi') : null;
    return { cls, faza: f, change };
}
