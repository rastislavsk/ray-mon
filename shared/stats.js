import { MINUTES_PER_DAY } from './config.js';
import { localDateKey } from './solar.js';
import { dayProgress } from './chart-model.js';
import { odText } from './messages-statistika.js';
import { bandAt, scheduleFor } from './tariff.js';

export const STATS_PERIODS = ['dnes', 'mesiac', 'rok', 'spolu'];

export const MONTHS = [
    'január',
    'február',
    'marec',
    'apríl',
    'máj',
    'jún',
    'júl',
    'august',
    'september',
    'október',
    'november',
    'december',
];
export const MONTHS_IN = [
    'januári',
    'februári',
    'marci',
    'apríli',
    'máji',
    'júni',
    'júli',
    'auguste',
    'septembri',
    'októbri',
    'novembri',
    'decembri',
];

export function energyByBand(points, tariff, dateKey) {
    const schedule = scheduleFor(tariff, dateKey);
     const out = new Map();
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const hours = b.hour - a.hour;
        if (!(hours > 0) || !Number.isFinite(a.kw) || !Number.isFinite(b.kw)) continue;
        const mid = Math.min(((a.hour + b.hour) / 2) * 60, MINUTES_PER_DAY - 1);
        const id = bandAt(tariff, schedule, mid).id;
        out.set(id, (out.get(id) || 0) + ((a.kw + b.kw) / 2) * hours);
    }
    return out;
}

export function averagePrice(byBand, tariff) {
    if (tariff.bands.some((b) => b.price === null)) return null;
    let kwh = 0;
    let money = 0;
    for (const [id, e] of byBand) {
        const band = tariff.bands.find((b) => b.id === id);
        kwh += e;
        money += e *  (band ? band.price : 0);
    }
    return kwh > 0 ? money / kwh : null;
}

function sumMaps(maps) {
     const out = new Map();
    for (const m of maps) for (const [id, e] of m) out.set(id, (out.get(id) || 0) + e);
    return out;
}

const valueOf = (kwh, price) => (kwh === null || price === null ? null : kwh * price);

function prices({ tariff, pv, forecast }, today) {
    const days = forecast ? forecast.days : [];
    const fromForecast = averagePrice(sumMaps(days.map((d) => energyByBand(d.hourly, tariff, d.date))), tariff);
    const fromCurve = averagePrice(energyByBand(pv ? pv.realCurveToday : [], tariff, today), tariff);
    return { today: fromCurve ?? fromForecast, long: fromForecast ?? fromCurve };
}

export function longPrice(input) {
    return prices(input, localDateKey(input.now, input.site.timezone)).long;
}

function perDayOf(kwh, od, today, dni) {
    if (kwh === null) return null;
    return kwh / (od ? Math.round((Date.parse(today) - Date.parse(od)) / 86400000) + 1 : dni);
}

const sOd = (heading, od) => ({ heading: od ? `${heading} ${odText(od)}` : heading, od: od ? odText(od) : null });

function entries(pv, today, price) {
    const [year, month, day] = today.split('-').map(Number);
    const dayOfYear = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000) + 1;
    const d = pv?.dailyEnergyKwh ?? null;
    const m = pv?.monthEnergyKwh ?? null;
    const y = pv?.yearEnergyKwh ?? null;
    const all = pv?.cumulativeEnergyKwh ?? null;
    const od = pv?.od ?? {};
    const monthName = MONTHS[month - 1];
    return {
        dnes: { period: 'dnes', label: 'Dnes', ...sOd('Vyrobené dnes', od.den), kwh: d, value: valueOf(d, price.today), perDay: null },
        mesiac: {
            period: 'mesiac',
            label: monthName.charAt(0).toUpperCase() + monthName.slice(1),
            ...sOd(`Vyrobené v ${MONTHS_IN[month - 1]}`, od.mesiac),
            kwh: m,
            value: valueOf(m, price.long),
            perDay: perDayOf(m, od.mesiac, today, day),
        },
        rok: {
            period: 'rok',
            label: `Rok ${year}`,
            ...sOd(`Vyrobené v roku ${year}`, od.rok),
            kwh: y,
            value: valueOf(y, price.long),
            perDay: perDayOf(y, od.rok, today, dayOfYear),
        },
        spolu: {
            period: 'spolu',
            label: 'Od spustenia',
            heading: 'Vyrobené od spustenia',
            kwh: all,
            value: valueOf(all, price.long),
            perDay: null,
            od: null,
        },
    };
}

function statusOf({ pv, loading, zdroj }) {
    if (pv) return 'live';
    if (loading) return 'loading';
    return zdroj ? 'offline' : 'none';
}

export function statsModel(input, period) {
    const { tariff, pv, forecast } = input;
    const today = localDateKey(input.now, input.site.timezone);
    const all = entries(pv, today, prices(input, today));
    const days = forecast ? forecast.days : [];
    const todayForecast = days.find((d) => d.date === today) || null;
    return {
        status: statusOf(input),
        priced: !tariff.bands.some((b) => b.price === null),
        currency: tariff.currency,
        hero: all[period],
        progress: period === 'dnes' && todayForecast && todayForecast === days[0] ? dayProgress(todayForecast, pv) : null,
        forecastToday: todayForecast && {
            kwh: todayForecast.kwhTotal,
            value: valueOf(todayForecast.kwhTotal, averagePrice(energyByBand(todayForecast.hourly, tariff, today), tariff)),
        },
    };
}
