import { DEVICES, EVERYDAY, HOUSE_BASE_KW, MOZEM_ITEMS, PLAN_ZIVE, powerThresholds, TARIFF_LIMITS } from './config.js';
import { dayPlan, forecastDayPlan } from './day-plan.js';
import { domBezBojlera } from './historia.js';
import { domSKlimou } from './ucenie.js';
import { weekDayName } from './format.js';
import { daylightSpan, localDateKey, localMinutes } from './solar.js';
import { bandAt, scheduleFor } from './tariff.js';

const SLOT_H = TARIFF_LIMITS.stepMin / 60;
const STEP = TARIFF_LIMITS.stepMin;
const MIN_SUN_SHARE = 0.5;

export function planWindows(plan, ok) {
     const out = [];
    for (const s of plan) {
        if (!ok(s)) continue;
        const last = out[out.length - 1];
        if (last && last.to === s.startMin) last.to += s.min;
        else out.push({ from: s.startMin, to: s.startMin + s.min });
    }
    return out;
}

export function sunWindows(plan) {
    return planWindows(plan, (s) => s.tier === 'green');
}

export function dayWindow(day, minKw) {
    const hours = day.hourly.filter((p) => p.kw >= minKw).map((p) => p.hour);
    return hours.length ? { from: Math.min(...hours) * 60, to: Math.max(...hours) * 60 } : null;
}

const deviceOf = (name) => DEVICES.find((d) => d.name === name) || null;

export function laterDay(ctx, minKw, weakOk) {
    let weakSkipped = false;
    for (const { day, index } of ctx.later) {
        if (!weakOk && day.peakKw < ctx.th.weakPeakKw) {
            weakSkipped = true;
            continue;
        }
        const w = dayWindow(day, minKw);
        if (w) return { day: { name: weekDayName(day.date, index), date: day.date, index, start: w.from }, weakSkipped };
    }
    return { day: null, weakSkipped };
}

export function kmFromSun(ctx, end, powerKw) {
    const kwh = ctx.plan
        .filter((s) => s.startMin + s.min > ctx.nowMin && s.startMin < end && Number.isFinite(s.kw))
        .reduce((sum, s) => sum + Math.min(Math.max(0, s.kw - HOUSE_BASE_KW), powerKw) * SLOT_H, 0);
    return kmOf(kwh);
}

export const kmOf = (kwh) => Math.floor((kwh * EVERYDAY.evKmPerKwh) / 10) * 10;

export function programDraw(item, powerKw) {
    const runMin = item.runMin ?? 0;
    const heat = item.heat ?? [[0, runMin]];
    const heavyMin = heat.reduce((sum, [from, to]) => sum + to - from, 0);
    const lightMin = runMin - heavyMin;
    const lightKw = lightMin > 0 ? Math.max(0, (item.runKwh ?? 0) - (powerKw * heavyMin) / 60) / (lightMin / 60) : 0;
    return Array.from({ length: runMin }, (_, m) => {
        const heavy = heat.some(([from, to]) => m >= from && m < to);
        return { heavy, kw: heavy ? powerKw : lightKw };
    });
}

export function freeKw(ctx, m) {
    const slot = ctx.plan[Math.floor(m / STEP)];
    const zivo =
        ziveTeraz(ctx) &&
        ctx.zive.vyrobaKw !== null &&
        m >= Math.floor(ctx.nowMin / STEP) * STEP &&
        m < Math.ceil(ctx.nowMin / STEP) * STEP + STEP;
    const kw = zivo ?  (ctx.zive.vyrobaKw) : slot?.kw;
    const volny = slot ? kw - domKw(ctx, m) : 0;
    return Number.isFinite(volny) ? Math.max(0, volny) : 0;
}

const ziveTeraz = (ctx) => ctx.zive.nowMin === ctx.nowMin;

function domKw(ctx, m) {
    const zaklad = ctx.dom[Math.floor(m / 60) % 24];
    const za = m - ctx.nowMin;
    if (!ziveTeraz(ctx) || ctx.zive.zakladKw === null || za < 0) return zaklad;
    const w = za <= PLAN_ZIVE.plnaMin ? 1 : Math.max(0, (PLAN_ZIVE.doMin - za) / (PLAN_ZIVE.doMin - PLAN_ZIVE.plnaMin));
    return zaklad + (ctx.zive.zakladKw - zaklad) * w;
}

function vekMerania(pv, now, nowMin) {
    if (pv.measuredAt) return (now.getTime() - Date.parse(pv.measuredAt)) / 60000;
    const last = pv.realCurveToday.at(-1);
    const vek = last ? nowMin - last.hour * 60 : NaN;
    return vek >= 0 ? vek : Infinity;
}

export function ziveMeranie(input, nowMin) {
    const pv = input.pv;
    const now = input.now.getTime();
    if (!pv || !(vekMerania(pv, input.now, nowMin) <= PLAN_ZIVE.meranieMin) || typeof pv.realTimePowerKw !== 'number')
        return { nowMin, vyrobaKw: null, zakladKw: null };
    const dom = domBezBojlera(pv.realTimePowerKw, pv.sietKw, input.bojler, now);
    if (dom === null) return { nowMin, vyrobaKw: pv.realTimePowerKw, zakladKw: null };
    const dnes = localDateKey(input.now, input.site.timezone);
    const bezi = (input.bezi ?? []).filter((z) => z.d === dnes && z.m <= nowMin && nowMin < z.k);
    const spotrebice = bezi.reduce((sum, z) => {
        const item =  (MOZEM_ITEMS.find((i) => i.id === z.id));
        return sum + (programDraw(item, deviceOf(item.device)?.powerKw ?? 0)[nowMin - z.m]?.kw ?? 0);
    }, 0);
    const zaklad = Math.min(PLAN_ZIVE.domMax, Math.max(PLAN_ZIVE.domMin, dom - spotrebice));
    return { nowMin, vyrobaKw: pv.realTimePowerKw, zakladKw: Math.round(zaklad * 1000) / 1000 };
}

export const sunMinKw = (item, device, ctx) => (item.runMin === null ? ctx.th.highKw : device.powerKw) + HOUSE_BASE_KW;

export function itemAnswer(item, ctx) {
    const device = deviceOf(item.device);
    if (!device) return { kind: 'unk' };
    const minKw = sunMinKw(item, device, ctx);
    const usable = device.weakDay || !ctx.weakToday;
    const today = usable ? todayAnswer(item, device.powerKw, minKw, ctx) : null;
    if (today) return today;
    const later = laterDay(ctx, minKw, device.weakDay);
    if (device.cheapGrid && ctx.cheap) return { kind: 'cheap', next: later.day };
    return later.day ? { kind: 'later', day: later.day, weakSkipped: later.weakSkipped || !usable } : { kind: 'none' };
}

const heatEnd = (item) => Math.max(...(item.heat ?? [[0, item.runMin ?? 0]]).map(([, to]) => to));

export function sunShare(item, powerKw, ctx, start) {
    let sun = 0;
    let all = 0;
    programDraw(item, powerKw).forEach(({ kw }, m) => {
        all += kw;
        if (freeKw(ctx, start + m) >= kw) sun += kw;
    });
    return all > 0 ? sun / all : 1;
}

function todayAnswer(item, powerKw, minKw, ctx) {
    const windows = planWindows(ctx.plan, (s) => Number.isFinite(s.kw) && s.kw >= minKw);
    const cur = windows.find((w) => w.from <= ctx.nowMin && ctx.nowMin < w.to);
    if (cur) {
        if (item.runMin === null) return { kind: 'go', end: cur.to, until: cur.to, km: kmFromSun(ctx, cur.to, powerKw), share: null };
        const share = sunShare(item, powerKw, ctx, ctx.nowMin);
        if (share < MIN_SUN_SHARE) return null;
        return { kind: 'go', end: cur.to, until: cur.to - heatEnd(item), km: null, share };
    }
    const next = windows.find((w) => w.from > ctx.nowMin);
    return next ? { kind: 'wait', start: next.from } : null;
}

export function itemCost(item, ctx) {
    const device = deviceOf(item.device);
    if (!device || ctx.price === null) return null;
    return (item.runKwh ?? device.powerKw) * ctx.price;
}

export function dayCtx(input) {
    const { now, site, tariff, forecast } = input;
    const nowMin = localMinutes(now, site.timezone);
    const today = localDateKey(now, site.timezone);
    const band = bandAt(tariff, scheduleFor(tariff, today), nowMin);
    const days = forecast ? forecast.days : [];
    const th = powerThresholds(input.plant);
    return {
        nowMin,
        span: daylightSpan(site, today),
        plan: dayPlan(input),
        th,
        draha: band.level === 'draha',
        cheap: band.level === 'lacna',
        price: band.price,
        currency: tariff.currency,
        weakToday: !!days[0] && days[0].date === today && days[0].peakKw < th.weakPeakKw,
        later: days.map((day, index) => ({ day, index })).filter((x) => x.day.date > today),
        zive: ziveMeranie(input, nowMin),
        dom: domSKlimou(input.ucenie, days, today),
    };
}

export function denCtx(ctx, input, index) {
    const day = input.forecast.days[index];
    return {
        ...ctx,
        nowMin: 0,
        plan: forecastDayPlan(input, index),
        weakToday: day.peakKw < ctx.th.weakPeakKw,
        zive: { nowMin: -1, vyrobaKw: null, zakladKw: null },
        dom: domSKlimou(input.ucenie, input.forecast.days, day.date),
    };
}
