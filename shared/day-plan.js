import { MINUTES_PER_DAY, powerThresholds, TARIFF_LIMITS } from './config.js';
import { dayKwAt, interpolate } from './chart-model.js';
import { localDateKey, localMinutes, sunUp } from './solar.js';
import { bandAt, scheduleFor, smartTier } from './tariff.js';

const SLOT = TARIFF_LIMITS.stepMin;

export function planAt(input, minutes) {
    const { now, tariff, site, pv, forecast } = input;
    const startMin = Math.floor(minutes / SLOT) * SLOT;
    const nowMinutes = localMinutes(now, site.timezone);
    const band = bandAt(tariff, scheduleFor(tariff, localDateKey(now, site.timezone)), startMin);
    const mid = startMin + SLOT / 2;
    const kw = dayKwAt(mid, pv ? pv.realCurveToday : null, forecast ? forecast.hourlyToday : null, nowMinutes);
    const at = new Date(now.getTime() + (mid - nowMinutes) * 60000);
    return {
        startMin,
        min: SLOT,
        band,
        level: band.level,
        kw,
        tier: smartTier(band.level, kw, powerThresholds(input.plant)),
        night: !sunUp(at, site),
    };
}

export function dayPlan(input) {
    return Array.from({ length: MINUTES_PER_DAY / SLOT }, (_, i) => planAt(input, i * SLOT));
}

export function forecastDayPlan(input, index) {
    const { now, tariff, site, forecast } = input;
    const day = forecast.days[index];
    const todayKey = localDateKey(now, site.timezone);
    if (day.date === todayKey) return dayPlan(input);
    const schedule = scheduleFor(tariff, day.date);
    const th = powerThresholds(input.plant);
    const nowMinutes = localMinutes(now, site.timezone);
    const offset = Math.round((Date.parse(day.date) - Date.parse(todayKey)) / 86400000);
    return Array.from({ length: MINUTES_PER_DAY / SLOT }, (_, i) => {
        const startMin = i * SLOT;
        const band = bandAt(tariff, schedule, startMin);
        const mid = startMin + SLOT / 2;
        const kw = interpolate(day.hourly, mid / 60, 'kw');
        const at = new Date(now.getTime() + (offset * MINUTES_PER_DAY + mid - nowMinutes) * 60000);
        return { startMin, min: SLOT, band, level: band.level, kw, tier: smartTier(band.level, kw, th), night: !sunUp(at, site) };
    });
}

