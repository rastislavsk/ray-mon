import { carbonFacts } from './carbon.js';
import { EVERYDAY } from './config.js';
import { fmt1, fmtSum } from './format.js';
import { monthDays, yearDays } from './daylog.js';
import { summaryEstimateTexts, summaryMeter, summaryTexts } from './messages.js';
import { localDateKey, localMinutes } from './solar.js';
import { longPrice, MONTHS, statsModel } from './stats.js';
import { trasyPre, vyberCestu } from './trasy.js';
import { menoZnacky } from './zdroje.js';

export function periodDays(dayLog, live, today, period) {
    if (period !== 'mesiac' && period !== 'rok') return [];
    const log = live === null ? dayLog : { ...dayLog, [today]: Math.max(live, dayLog[today] ?? 0) };
    return period === 'rok' ? yearDays(log, today) : monthDays(log, today);
}

export function bestOf(days) {
     let best = null;
    let known = 0;
    for (const d of days) {
        if (d.kwh === null) continue;
        known++;
        if (!best || d.kwh > best.kwh) best = { date: d.date, kwh: d.kwh };
    }
    return known >= 2 && best && best.kwh > 0 ? best : null;
}

export function yearMonths(days, today) {
    const sums = Array.from({ length: 12 }, (_, i) => {
        const month = `${today.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
        const inMonth = days.filter((d) => d.date.startsWith(month));
        const known = inMonth.filter((d) => d.kwh !== null);
        return {
            month,
            kwh: known.length ? known.reduce((s, d) => s +  (d.kwh), 0) : null,
            partial: known.length > 0 && known.length < inMonth.length,
            future: month > today.slice(0, 7),
        };
    });
    const max = Math.max(0, ...sums.map((m) => m.kwh ?? 0));
    return sums.map((m) => ({
        ...m,
        frac: m.kwh === null || max <= 0 ? null : m.kwh / max,
        best: max > 0 && m.kwh === max,
    }));
}
function monthCells(days, today) {
    const max = Math.max(0, ...days.map((d) => d.kwh ?? 0));
    const [y, m] = today.split('-').map(Number);
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = days.map((d) => ({ date: d.date, frac: d.kwh === null || max <= 0 ? null : d.kwh / max, future: false }));
    for (let day = days.length + 1; day <= length; day++)
        cells.push({ date: `${today.slice(0, 8)}${String(day).padStart(2, '0')}`, frac: null, future: true });
    return cells;
}

export function restToday(input, today, kwh) {
    const day = input.forecast?.days.find((d) => d.date === today);
    if (!day) return null;
    const h = localMinutes(input.now, input.site.timezone) / 60;
    let rest = 0;
    for (let i = 1; i < day.hourly.length; i++) {
        const a = day.hourly[i - 1];
        const b = day.hourly[i];
        if (b.hour <= h || !(b.hour > a.hour)) continue;
        const from = Math.max(a.hour, h);
        const kwFrom = a.kw + ((b.kw - a.kw) * (from - a.hour)) / (b.hour - a.hour);
        rest += ((kwFrom + b.kw) / 2) * (b.hour - from);
    }
    return rest >= 0.1 ? { kwh: rest, total: kwh + rest } : null;
}

const cestaOf = (input, km, today, period) => vyberCestu(km, trasyPre(input.trasy ?? null, input.site) ?? [], `${today}|${period}`);

export const bigText = (kwh) => (kwh === null ? '–' : fmtSum(kwh < 100 ? Math.round(kwh * 10) / 10 : Math.round(kwh), kwh < 100 ? 1 : 0));

function vizOf(period, s, days, today, payback) {
    if (period === 'mesiac') return { kind: 'days', days: monthCells(days, today) };
    if (period === 'rok') return { kind: 'months', months: yearMonths(days, today) };
    if (period === 'spolu') return payback === null ? null : { kind: 'meter', ...summaryMeter({ payback }) };
    return s.progress && s.forecastToday
        ? { kind: 'meter', ...summaryMeter({ pct: s.progress.pct, forecastKwh: s.forecastToday.kwh }) }
        : null;
}

function odFacts(input, period, days) {
    const od = { dnes: input.pv?.od?.den, mesiac: input.pv?.od?.mesiac, rok: input.pv?.od?.rok, spolu: undefined }[period] ?? null;
    return {
        missing: days.filter((d) => d.kwh === null && (!od || d.date >= od)).length,
        od,
        znacka: input.zdroj ? menoZnacky(input.zdroj.sposob) : '',
    };
}

export function summaryModel(input, period, voice = 'drzy') {
    const s = statsModel(input, period);
    const base = { status: s.status, priced: s.priced, viz: null, note: '', facts: null };
    const { pv } = input;
    if (pv && s.status === 'live') return { ...base, ...liveOf(input, pv, period, s, voice) };
    const f = s.forecastToday;
    if (!f)
        return {
            ...base,
            kind:  ('none'),
            period,
            periods: false,
            kick: '',
            heading: '',
            kwh: null,
            big: '',
            rows: [],
        };
    const km = f.kwh * EVERYDAY.evKmPerKwh;
    const t = summaryEstimateTexts({
        kwh: f.kwh,
        ebikeKm: f.kwh * EVERYDAY.ebikeKmPerKwh,
        km,
        cesta: cestaOf(input, km, localDateKey(input.now, input.site.timezone), 'dnes'),
        value: f.value,
        currency: s.currency,
    });
    return {
        ...base,
        kind:  ('estimate'),
        period:  ('dnes'),
        periods: false,
        kick: t.kick,
        heading: t.heading,
        kwh: f.kwh,
        big: `~${fmt1(f.kwh)}`,
        rows: t.rows,
    };
}

function liveOf(input, pv, period, s, voice) {
    const today = localDateKey(input.now, input.site.timezone);
    const days = periodDays(input.dayLog, pv.dailyEnergyKwh ?? null, today, period);
    const knownSum = days.reduce((sum, d) => sum + (d.kwh ?? 0), 0);
    const kwh = s.hero.kwh ?? (period === 'mesiac' || period === 'rok' ? knownSum : null);
    const head = { kind:  ('live'), period, periods: true, kwh, big: bigText(kwh) };
    const carbon = carbonFacts(kwh ?? 0, pv.cumulativeEnergyKwh ?? null, input.plant);
    const viz = vizOf(period, s, days, today, carbon.payback);
    if (kwh === null) return { ...head, kick: '', heading: '', viz, rows: [], note: '', facts: null };
    const facts = factsOf(input, { period, s, days, today, kwh, carbon });
    const t = summaryTexts(facts, voice);
    return { ...head, kick: t.kick, heading: t.heading, viz, rows: t.rows, note: t.note, facts };
}

function valueOf(input, s, kwh) {
    if (s.hero.kwh !== null) return s.hero.value;
    const price = longPrice(input);
    return price === null ? null : kwh * price;
}

function factsOf(input, { period, s, days, today, kwh, carbon }) {
    const value = valueOf(input, s, kwh);
    const best = bestOf(days);
    const perDay = s.hero.perDay;
    const km = kwh * EVERYDAY.evKmPerKwh;
    return {
        period,
        month: MONTHS[Number(today.slice(5, 7)) - 1],
        year: today.slice(0, 4),
        kwh,
        ebikeKm: kwh * EVERYDAY.ebikeKmPerKwh,
        km,
        cesta: cestaOf(input, km, today, period),
        best: best && { ...best, today: best.date === today },
        value,
        valuePerDay: value !== null && perDay !== null && kwh > 0 ? (value * perDay) / kwh : null,
        currency: input.tariff.currency,
        rest: period === 'dnes' ? restToday(input, today, kwh) : null,
        ...odFacts(input, period, days),
        ...carbon,
    };
}
