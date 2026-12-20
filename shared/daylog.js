import { DAYLOG } from './config.js';
import { addDays } from './solar.js';
import { DATE_RE } from './valid.js';

export function parseDayLog(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const entries = Object.entries(raw).filter(([d, v]) => DATE_RE.test(d) && typeof v === 'number' && Number.isFinite(v) && v >= 0);
    return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)).slice(-DAYLOG.limit));
}

export function recordDay(log, date, nowMin, kwh) {
    if (nowMin < DAYLOG.fromMin || typeof kwh !== 'number' || !Number.isFinite(kwh) || kwh < 0) return log;
    if (log[date] !== undefined && log[date] >= kwh) return log;
    return parseDayLog({ ...log, [date]: kwh });
}

export function lastDays(log, today, count) {
    return Array.from({ length: count }, (_, i) => {
        const date = addDays(today, i - count + 1);
        return { date, kwh: log[date] ?? null };
    });
}

export function monthDays(log, today) {
    return lastDays(log, today, Number(today.slice(8, 10)));
}

export function yearDays(log, today) {
    const [y, m, d] = today.split('-').map(Number);
    return lastDays(log, today, Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1);
}
