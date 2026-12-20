import { MINUTES_PER_DAY } from './config.js';

const WEEK_DAYS_SHORT = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];
const WEEK_DAYS_LONG = ['Nedeľa', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota'];
const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'máj', 'jún', 'júl', 'aug', 'sep', 'okt', 'nov', 'dec'];

export function pad2(n) {
    return String(n).padStart(2, '0');
}

export function minutesToTimeStr(minutes) {
    const m = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

export function timeStrToMinutes(str) {
    const [h, m] = str.split(':').map(Number);
    return h * 60 + m;
}

export function hoursText(min) {
    return `${String(Math.round((min / 60) * 100) / 100).replace('.', ',')} h`;
}

export function fmt1(n) {
    return n.toFixed(1).replace('.', ',');
}

export function fmt2(n) {
    return n.toFixed(2).replace('.', ',');
}

export function fmtSum(n, decimals) {
    if (Math.abs(n) < 1000) return n.toFixed(decimals).replace('.', ',');
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function kwpText(kwp) {
    return `${fmt2(kwp)} kWp`;
}

export function kwpRoughText(kwp) {
    return `asi ${Math.max(1, Math.round(kwp))} kWp`;
}

export function dateParts(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return { day: d, month: m, dow };
}

export function dayNameShort(dateStr) {
    return WEEK_DAYS_SHORT[dateParts(dateStr).dow];
}

export function monthNameShort(month) {
    return MONTHS_SHORT[Number(month.slice(5, 7)) - 1];
}

export function weekDayShort(dateStr, index) {
    if (index === 0) return 'Dnes';
    if (index === 1) return 'Zajtra';
    return WEEK_DAYS_SHORT[dateParts(dateStr).dow];
}

export function weekDateLabel(dateStr) {
    const { day, month } = dateParts(dateStr);
    return `${day}.${month}.`;
}

export function weekDayName(dateStr, index) {
    if (index < 2) return weekDayShort(dateStr, index);
    return WEEK_DAYS_LONG[dateParts(dateStr).dow];
}

export function weekDayLong(dateStr, index) {
    return `${weekDayName(dateStr, index)} ${weekDateLabel(dateStr)}`;
}

export function escapeHtml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function weekDayPosition(dateStr, index, count) {
    return `${weekDayLong(dateStr, index)}, deň ${index + 1} zo ${count}`;
}

export function plural(n, [one, few, many]) {
    if (n === 1) return one;
    return n >= 2 && n <= 4 ? few : many;
}
