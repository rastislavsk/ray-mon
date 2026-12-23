import {
    CLEAR_SKY,
    DAYLIGHT_PAD_MIN,
    FORECAST_DAYS_SHOWN,
    MINUTES_PER_DAY,
    OPEN_METEO_RADIATION,
    POCASIE,
    powerThresholds,
} from './config.js';

const toRad = ( deg) => (deg * Math.PI) / 180;
const toDeg = ( rad) => (rad * 180) / Math.PI;
const clamp = ( v,  lo,  hi) => Math.max(lo, Math.min(hi, v));
const round = ( v,  digits) => Number(v.toFixed(digits));

export function solarPosition(dateUtc, latDeg, lonDeg) {
    const startOfYear = Date.UTC(dateUtc.getUTCFullYear(), 0, 1);
    const dayOfYear = Math.floor((dateUtc.getTime() - startOfYear) / 86400000) + 1;
    const hourUtc = dateUtc.getUTCHours() + dateUtc.getUTCMinutes() / 60;
    const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hourUtc - 12) / 24);

    const eqTimeMin =
        229.18 *
        (0.000075 +
            0.001868 * Math.cos(gamma) -
            0.032077 * Math.sin(gamma) -
            0.014615 * Math.cos(2 * gamma) -
            0.040849 * Math.sin(2 * gamma));
    const declRad =
        0.006918 -
        0.399912 * Math.cos(gamma) +
        0.070257 * Math.sin(gamma) -
        0.006758 * Math.cos(2 * gamma) +
        0.000907 * Math.sin(2 * gamma) -
        0.002697 * Math.cos(3 * gamma) +
        0.00148 * Math.sin(3 * gamma);

    const trueSolarTimeMin = hourUtc * 60 + eqTimeMin + 4 * lonDeg;
    const hourAngleDeg = trueSolarTimeMin / 4 - 180;
    const latRad = toRad(latDeg);
    const hourAngleRad = toRad(hourAngleDeg);

    const sinElevation = Math.sin(latRad) * Math.sin(declRad) + Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
    const elevationRad = Math.asin(clamp(sinElevation, -1, 1));
    const elevationDeg = toDeg(elevationRad);

    let azimuthDeg = 180;
    if (elevationDeg > 0) {
        const cosAzimuth = (Math.sin(declRad) - Math.sin(elevationRad) * Math.sin(latRad)) / (Math.cos(elevationRad) * Math.cos(latRad));
        const azRad = Math.acos(clamp(cosAzimuth, -1, 1));
        azimuthDeg = hourAngleDeg > 0 ? 360 - toDeg(azRad) : toDeg(azRad);
    }
    return { elevationDeg, azimuthDeg };
}

export function poaIrradiance(irr, sun, panel, albedo) {
    if (sun.elevationDeg <= 0) return 0;
    const elevationRad = toRad(sun.elevationDeg);
    const tiltRad = toRad(panel.tiltDeg);
    const azDiffRad = toRad(sun.azimuthDeg - panel.azimuthDeg);
    const cosAoi = Math.sin(elevationRad) * Math.cos(tiltRad) + Math.cos(elevationRad) * Math.sin(tiltRad) * Math.cos(azDiffRad);
    const beam = Math.max(0, irr.dni * cosAoi);
    const diffuseIso = (irr.dhi * (1 + Math.cos(tiltRad))) / 2;
    const ground = (irr.ghi * albedo * (1 - Math.cos(tiltRad))) / 2;
    return Math.max(0, beam + diffuseIso + ground);
}

export function plantAcKw(irr, tempC, sun, plant) {
    if (sun.elevationDeg <= 0) return 0;
    let dcWatts = 0;
    for (const s of plant.strings) {
        const poa = poaIrradiance(irr, sun, s, plant.albedo);
        const cellTemp = tempC + ((plant.noctC - 20) / 800) * poa;
        const tempFactor = 1 + (plant.tempCoefPctPerC / 100) * (cellTemp - 25);
        dcWatts += s.panels * plant.panelWp * (poa / 1000) * Math.max(0, tempFactor);
    }
    const acKw = (dcWatts / 1000) * plant.systemEfficiency;
    return clamp(acKw, 0, plant.acLimitKw);
}

export function forecastAcKw(
     irr,
     tempC,
     dateUtc,
     site,
     plant,
) {
    return plantAcKw(irr, tempC, solarPosition(dateUtc, site.lat, site.lon), plant);
}

export function clearSkyIrradiance(elevationDeg, siteElevationM) {
    if (elevationDeg <= 0.5) return { ghi: 0, dni: 0, dhi: 0 };
    const zenithDeg = 90 - elevationDeg;
    const cosZ = Math.cos(toRad(zenithDeg));
    const airMass = 1 / (cosZ + 0.50572 * Math.pow(96.07995 - zenithDeg, -1.6364));
    const hkm = Math.max(0, siteElevationM) / 1000;
    const dni = 1353 * ((1 - 0.14 * hkm) * Math.pow(CLEAR_SKY.tau, Math.pow(airMass, 0.678)) + 0.14 * hkm);
    const dhi = CLEAR_SKY.dhiFraction * dni * cosZ;
    return { ghi: dni * cosZ + dhi, dni, dhi };
}

export function clearSkyAcKw(dateUtc, site, plant, ambientC = 25) {
    const sun = solarPosition(dateUtc, site.lat, site.lon);
    return plantAcKw(clearSkyIrradiance(sun.elevationDeg, site.elevationM), ambientC, sun, plant);
}

const FORMATS = new Map();

function formatsFor(timezone) {
    let f = FORMATS.get(timezone);
    if (!f) {
        f = {
            hour: new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hour12: false }),
            hm: new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }),
            date: new Intl.DateTimeFormat('en-CA', { timeZone: timezone }),
        };
        FORMATS.set(timezone, f);
    }
    return f;
}

export function localHour(dateUtc, timezone) {
    const parts = formatsFor(timezone).hour.formatToParts(dateUtc);
    const hour = parts.find((p) => p.type === 'hour');
    return Number(hour ? hour.value : 0) % 24;
}

export function localMinutes(dateUtc, timezone) {
    const parts = formatsFor(timezone).hm.formatToParts(dateUtc);
    const num = ( type) => Number((parts.find((p) => p.type === type) || { value: 0 }).value);
    return (num('hour') % 24) * 60 + num('minute');
}

export function localDateKey(dateUtc, timezone) {
    return formatsFor(timezone).date.format(dateUtc);
}

export function localToUtc(dateKey, minutes, timezone) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const wall = Date.UTC(y, m - 1, d, 0, minutes);
    let t = wall;
    for (let i = 0; i < 2; i++) {
        const [ly, lm, ld] = localDateKey(new Date(t), timezone).split('-').map(Number);
        t += wall - Date.UTC(ly, lm - 1, ld, 0, localMinutes(new Date(t), timezone));
    }
    return new Date(t);
}

export function addDays(dateKey, days) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const DAY_WINDOW = { beforeMs: 14 * 3600000, afterMs: 38 * 3600000 };

function localDayTimes(dateKey, timezone, stepMin) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const midnightUtc = Date.UTC(y, m - 1, d);
     const out = [];
    for (let t = midnightUtc - DAY_WINDOW.beforeMs; t < midnightUtc + DAY_WINDOW.afterMs; t += stepMin * 60000) {
        const date = new Date(t);
        if (localDateKey(date, timezone) === dateKey) out.push(date);
    }
    return out;
}

export const SUNRISE_ELEVATION_DEG = -0.833;

export function sunUp(dateUtc, site) {
    return solarPosition(dateUtc, site.lat, site.lon).elevationDeg > SUNRISE_ELEVATION_DEG;
}

const slnkoDni = new Map();
const SLNKO_DNI_MAX = 64;

export function sunTimes(site, dateKey) {
    const kluc = `${site.lat}|${site.lon}|${site.timezone}|${dateKey}`;
    const mam = slnkoDni.get(kluc);
    if (mam) return { ...mam };
    const out = spocitajSlnko(site, dateKey);
    if (slnkoDni.size >= SLNKO_DNI_MAX) slnkoDni.clear();
    slnkoDni.set(kluc, out);
    return { ...out };
}

function spocitajSlnko(site, dateKey) {
    const up = ( t) => sunUp(t, site);
    const times = localDayTimes(dateKey, site.timezone, 10);
     const out = { rise: null, set: null };
    for (let i = 1; i < times.length; i++) {
        const was = up(times[i - 1]);
        if (was === up(times[i])) continue;
        let t = times[i - 1].getTime();
        while (t < times[i].getTime() && up(new Date(t)) === was) t += 60000;
        const minute = localMinutes(new Date(t), site.timezone);
        if (was) out.set ??= minute;
        else out.rise ??= minute;
    }
    return out;
}

export function daylightSpan(site, dateKey) {
    const { rise, set } = sunTimes(site, dateKey);
    if (rise === null || set === null || set <= rise) return { from: 0, to: MINUTES_PER_DAY };
    return {
        from: Math.max(0, Math.floor((rise - DAYLIGHT_PAD_MIN) / 60) * 60),
        to: Math.min(MINUTES_PER_DAY, Math.ceil((set + DAYLIGHT_PAD_MIN) / 60) * 60),
    };
}

export function orientationShare(site, plane, albedo) {
     const samples = [];
    for (let month = 0; month < 12; month++) {
        for (let half = 0; half < 48; half++) {
            const sun = solarPosition(new Date(Date.UTC(2026, month, 15, 0, half * 30)), site.lat, site.lon);
            if (sun.elevationDeg > 0) samples.push({ sun, irr: clearSkyIrradiance(sun.elevationDeg, site.elevationM) });
        }
    }
    const energy = ( p) => samples.reduce((sum, s) => sum + poaIrradiance(s.irr, s.sun, p, albedo), 0);
    const toEquator = site.lat < 0 ? 0 : 180;
    let best = 0;
    for (let tilt = 0; tilt <= 90; tilt += 5) best = Math.max(best, energy({ tiltDeg: tilt, azimuthDeg: toEquator }));
    return best > 0 ? Math.min(1, energy(plane) / best) : 0;
}

export function daypartFor(dateUtc, timezone) {
    const h = localHour(dateUtc, timezone);
    if (h >= 12 && h < 17) return 'poobede';
    if (h >= 17 && h < 20) return 'podvečer';
    return 'neskôr';
}

export function hourlySeries(entries, timezone) {
    return entries
        .map((h) => ({
            hour: localHour(h.dateUtc, timezone),
            kw: round(h.acKw, 2),
            cloud: Number.isFinite(h.cloudPct) ? Math.round( (h.cloudPct)) : null,
            precip: h.precip,
            ...(h.precip === 'dazd' ? { mm: round(h.mm, 1) } : {}),
        }))
        .sort((a, b) => a.hour - b.hour);
}

function buildDay(dayKey, entries, site, plant) {
     const entryByHour = new Map();
    for (const e of entries) {
        const hour = localHour(e.dateUtc, site.timezone);
        if (!entryByHour.has(hour)) entryByHour.set(hour, e);
    }
    const hourly = hourlySeries(entries, site.timezone).map((h) => {
        const entry = entryByHour.get(h.hour);
        if (!entry) return { ...h, clearKw: 0 };
        const clearKw = round(clearSkyAcKw(entry.dateUtc, site, plant, entry.tempC), 2);
        const rh = entry.rh === null ? {} : { rh: Math.round(entry.rh) };
        return Number.isFinite(entry.tempC) ? { ...h, clearKw, temp: round(entry.tempC, 1), ...rh } : { ...h, clearKw, ...rh };
    });
    let peak = hourly[0] || { hour: null, kw: 0 };
    for (const h of hourly) if (h.kw > peak.kw) peak = h;
    const cloudVals = hourly.map((h) => h.cloud).filter((c) => c != null);
    const temps = entries.map((e) => e.tempC).filter(Number.isFinite);
    return {
        date: dayKey,
        hourly,
        kwhTotal: round(
            hourly.reduce((s, h) => s + h.kw, 0),
            1,
        ),
        clearKwhTotal: round(
            hourly.reduce((s, h) => s + h.clearKw, 0),
            1,
        ),
        peakKw: round(peak.kw, 2),
        peakHour: peak.hour,
        cloudAvgPct: cloudVals.length ? Math.round(cloudVals.reduce((a, b) => a + b, 0) / cloudVals.length) : null,
        tempMinC: temps.length ? round(Math.min(...temps), 1) : null,
        tempMaxC: temps.length ? round(Math.max(...temps), 1) : null,
    };
}

function strongerWindowAhead(hourly, todayKey, nowHourStart, timezone, th) {
    const none = {
        strongerWindowAhead: false,
        windowDaypart:  (null),
        peakKw:  (null),
        hoursAhead:  (null),
    };
    const currentHour = hourly.find((h) => h.dateUtc.getTime() === nowHourStart);
    const baselineKw = currentHour ? currentHour.acKw : 0;
    const futureToday = hourly.filter((h) => h.localDate === todayKey && h.dateUtc.getTime() > nowHourStart);
    if (!futureToday.length) return none;
    let peak = futureToday[0];
    for (const h of futureToday) if (h.acKw > peak.acKw) peak = h;
    if (peak.acKw < th.highKw || peak.acKw < baselineKw + th.marginKw) return none;
    return {
        strongerWindowAhead: true,
        windowDaypart: daypartFor(peak.dateUtc, timezone),
        peakKw: round(peak.acKw, 2),
        hoursAhead: Math.round((peak.dateUtc.getTime() - nowHourStart) / 3600000),
    };
}

export function alignToLocalHours(hours, timezone) {
    const out = [];
    for (let i = 0; i < hours.length; i++) {
        const minute = localMinutes(hours[i].dateUtc, timezone) % 60;
        if (minute === 0) out.push(hours[i]);
        else if (i > 0) out.push(between(hours[i - 1], hours[i], (60 - minute) / 60));
    }
    return out;
}

function between(a, b, t) {
    const mix = ( x,  y) => x + (y - x) * t;
    return {
        dateUtc: new Date(mix(a.dateUtc.getTime(), b.dateUtc.getTime())),
        irr: { ghi: mix(a.irr.ghi, b.irr.ghi), dni: mix(a.irr.dni, b.irr.dni), dhi: mix(a.irr.dhi, b.irr.dhi) },
        tempC: mix(a.tempC, b.tempC),
        cloudPct: a.cloudPct === null || b.cloudPct === null ? null : mix(a.cloudPct, b.cloudPct),
        rh: a.rh === null || b.rh === null ? null : mix(a.rh, b.rh),
        precip: b.precip,
        mm: b.mm,
    };
}

export function buildForecast(data, now, site, plant) {
    const tz = site.timezone;
    const hourly = forecastHours(data, site, plant);
    const todayKey = localDateKey(now, tz);
    const nowHourStart = now.getTime() - (localMinutes(now, tz) % 60) * 60000 - (now.getTime() % 60000);
    const th = powerThresholds(plant);
    const hoursOf = ( key) => hourly.filter((h) => h.localDate === key);
    const tomorrowEntries = hoursOf(addDays(todayKey, 1));
    const tomorrowPeakKw = tomorrowEntries.reduce((max, h) => Math.max(max, h.acKw), 0);
    return {
        ...strongerWindowAhead(hourly, todayKey, nowHourStart, tz, th),
        tomorrowSunny: tomorrowPeakKw >= th.highKw,
        tomorrowPeakKw: round(tomorrowPeakKw, 2),
        hourlyToday: hourlySeries(hoursOf(todayKey), tz),
        hourlyTomorrow: hourlySeries(tomorrowEntries, tz),
        days: Array.from({ length: FORECAST_DAYS_SHOWN }, (_, i) => {
            const key = addDays(todayKey, i);
            return buildDay(key, hoursOf(key), site, plant);
        }),
        updatedAt: now.toISOString(),
    };
}

function forecastHours(data, site, plant) {
    const {
        time,
        temperature_2m: tempArr,
        cloud_cover: cloudArr,
        precipitation: rainArr,
        snowfall: snowArr,
        relative_humidity_2m: rhArr,
    } = data.hourly;
    const ghiArr = data.hourly[OPEN_METEO_RADIATION.ghi];
    const dniArr = data.hourly[OPEN_METEO_RADIATION.dni];
    const dhiArr = data.hourly[OPEN_METEO_RADIATION.dhi];
    const weather = time.map((t, i) => ({
        dateUtc: new Date(`${t}Z`),
        irr: { ghi: ghiArr[i], dni: dniArr[i], dhi: dhiArr[i] },
        tempC: tempArr[i],
        cloudPct: cloudArr ? cloudArr[i] : null,
        rh: Number.isFinite(rhArr?.[i]) ?  (rhArr?.[i]) : null,
        precip: precipOf(rainArr?.[i], snowArr?.[i]),
        mm: Number(rainArr?.[i]) || 0,
    }));
    return alignToLocalHours(weather, site.timezone).map((w) => ({
        dateUtc: w.dateUtc,
        acKw: forecastAcKw(w.irr, w.tempC, w.dateUtc, site, plant),
        localDate: localDateKey(w.dateUtc, site.timezone),
        cloudPct: w.cloudPct,
        tempC: w.tempC,
        rh: w.rh,
        precip: w.precip,
        mm: w.mm,
    }));
}

export function precipOf(mm, cm) {
    if (Number.isFinite(cm) &&  (cm) >= POCASIE.snehCm) return 'sneh';
    return Number.isFinite(mm) &&  (mm) >= POCASIE.dazdMm ? 'dazd' : null;
}
