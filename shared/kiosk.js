// Parser verejného kiosk JSON z Huawei FusionSolar. Jediné miesto, kde vzniká formát `pv`.

import { KIOSK } from './config.js';

/**
 * Meranie. `od` doplní appka (shared/sucty.js), keď súčet obdobia dopočítala z celkovej výroby
 * a nesiaha na jeho začiatok: deň (`rok`, `mesiac`, `YYYY-MM-DD`) či čas (`den`, `HH:MM`), odkiaľ je.
 * `measuredAt` je čas merania od zdroja, ktorý krivku dňa nemá (výrobcovia cez API); kiosk ho
 * neposiela - čas merania je u neho posledný bod krivky. `sietKw` je výkon na odbernom mieste
 * z elektromera (kladný dodávka do siete, záporný odber), len pri zdrojoch, ktoré ho poznajú. `sietRok` je odber
 * a dodávka za posledných 12 mesiacov (kWh, Huawei Northbound s ročným súčtom, inak chýba) pre tarifu po zložkách.
 * @typedef {{ realTimePowerKw: number | null, dailyEnergyKwh: number | null, monthEnergyKwh: number | null,
 *   yearEnergyKwh: number | null, cumulativeEnergyKwh: number | null, stationName: string | null, sietKw?: number | null,
 *   sietRok?: { odberKwh: number, dodavkaKwh: number | null } | null, realCurveToday: Array<{ hour: number, kw: number }>, measuredAt?: string, updatedAt: string,
 *   od?: { rok?: string, mesiac?: string, den?: string } }} PvData
 */

/** Kiosk vracia vnútorné JSON ako HTML-escapovaný reťazec. `&amp;` ide posledný - inak by
 * text "&lt;", ktorý bol v názve naozaj, skončil ako "<" (dekódovaný dvakrát). @param {string} str */
export function decodeEntities(str) {
    return str
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

/**
 * Dnešná skutočná výroba v 5-minútových krokoch; preskočí prázdne hodnoty ('-', null).
 * @param {{ xAxis?: unknown[], activePower?: unknown[] } | null | undefined} powerCurve
 * @returns {Array<{ hour: number, kw: number }>}
 */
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

const numOrNull = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Prevedie vonkajšiu odpoveď kiosku na formát `pv`, ktorý appka zobrazuje.
 * @param {{ data?: string }} outer @param {Date} now
 * @returns {PvData}
 */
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

/**
 * Adresa dát kiosku z odkazu, ktorý vložil používateľ. Prijme odkaz na stránku kiosku
 * (kľúč `kk` býva za mriežkou) aj priamo adresu dát. Vráti null, keď to nie je kiosk
 * FusionSolar - server musí byť FusionSolar, kľúč len z písmen, číslic a `-_` a odkaz
 * nie dlhší než `KIOSK.maxLinkLength`.
 * @param {unknown} input @returns {string | null}
 */
export function kioskApiUrl(input) {
    if (typeof input !== 'string' || input.length > KIOSK.maxLinkLength) return null;
    /** @type {URL} */ let url;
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
