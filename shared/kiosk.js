import { KIOSK } from './config.js';

export function decodeEntities(str) {
    return str
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

export function extractRealCurveToday(powerCurve) {
    if (!powerCurve || !Array.isArray(powerCurve.xAxis) || !Array.isArray(powerCurve.activePower)) return [];
    const points = [];
    for (let i = 0; i < powerCurve.xAxis.length; i++) {
        const raw = powerCurve.activePower[i];
        if (raw === undefined || raw === null || raw === '-') continue;
        const kw = Number(raw);
        if (!Number.isFinite(kw)) continue;
        const [hh, mm] = String(powerCurve.xAxis[i]).split(':').map(Number);
        if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
        points.push({ hour: Number((hh + mm / 60).toFixed(4)), kw });
    }
    return points;
}

const numOrNull = ( v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseKiosk(outer, now) {
    if (!outer || typeof outer.data !== 'string') throw new Error('kiosk: chýba pole data');
    const inner = JSON.parse(decodeEntities(outer.data));
    const kpi = inner.realKpi || {};
    return {
        realTimePowerKw: numOrNull(kpi.realTimePower),
        dailyEnergyKwh: numOrNull(kpi.dailyEnergy),
        monthEnergyKwh: numOrNull(kpi.monthEnergy),
        yearEnergyKwh: numOrNull(kpi.yearEnergy),
        cumulativeEnergyKwh: numOrNull(kpi.cumulativeEnergy),
        stationName:
            inner.stationOverview && typeof inner.stationOverview.stationName === 'string' ? inner.stationOverview.stationName : null,
        realCurveToday: extractRealCurveToday(inner.powerCurve),
        updatedAt: now.toISOString(),
    };
}

export function kioskApiUrl(input) {
    if (typeof input !== 'string' || input.length > KIOSK.maxLinkLength) return null;
     let url;
    try {
        url = new URL(input.trim());
    } catch {
        return null;
    }
    const host = url.hostname.toLowerCase();
    const okHost = host === KIOSK.hostSuffix || host.endsWith(`.${KIOSK.hostSuffix}`);
    if (url.protocol !== 'https:' || !okHost || url.port) return null;
    const kk = /[?&]kk=([A-Za-z0-9_-]{4,128})(?:[&#]|$)/.exec(`${url.search}${url.hash.replace(/^#[^?]*/, '')}`);
    return kk ? `https://${host}${KIOSK.apiPath}?kk=${kk[1]}` : null;
}
