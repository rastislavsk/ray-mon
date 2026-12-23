import { MENIC_STOJI, MINUTES_PER_DAY, PLAN_ZIVE } from './config.js';

export const HOUR_RANGE = { min: 5, max: 21 };

export function interpolate(pts, x, field = 'kw', xField = 'hour') {
    if (!pts.length) return 0;
    if (x <= pts[0][xField]) return pts[0][field];
    const last = pts[pts.length - 1];
    if (x >= last[xField]) return last[field];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (x >= a[xField] && x <= b[xField]) {
            const t = (x - a[xField]) / (b[xField] - a[xField] || 1);
            return a[field] + (b[field] - a[field]) * t;
        }
    }
    return last[field];
}

export const RING = { viewBox: 240, rDay: 106 };

export function ringPoint(r, minutes) {
    const rad = ((minutes / MINUTES_PER_DAY) * 2 + 0.5) * Math.PI;
    const c = RING.viewBox / 2;
    return { x: c + r * Math.cos(rad), y: c + r * Math.sin(rad) };
}

export function minutesFromAngle(dx, dy) {
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
    return Math.round((((deg + 360) % 360) / 360) * MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

export function dayRingModel(plan) {
    const runs = [];
    for (const s of plan) {
        const last = runs[runs.length - 1];
        if (last && last.cls === s.tier) last.min += s.min;
        else runs.push({ startMin: s.startMin, min: s.min, cls: s.tier });
    }
    if (runs.length === 1 && runs[0].min === MINUTES_PER_DAY) {
        const half = MINUTES_PER_DAY / 2;
        runs.splice(0, 1, { startMin: 0, min: half, cls: runs[0].cls }, { startMin: half, min: half, cls: runs[0].cls });
    }
    return runs.map((s) => {
        const to = s.startMin + s.min;
        return {
            cls: s.cls,
            start: ringPoint(RING.rDay, s.startMin),
            end: ringPoint(RING.rDay, to === MINUTES_PER_DAY ? to - 0.01 : to),
            large: s.min > MINUTES_PER_DAY / 2 ? 1 : 0,
        };
    });
}

export function tariffRingModel(segs) {
    const r = RING.rDay;
    const cut = ( m) => ({ a: ringPoint(r - 15, m), b: ringPoint(r + 15, m) });
    return {
        arcs: dayRingModel(segs),
        cuts: segs.length > 1 ? segs.map((s) => cut(s.startMin)) : [],
        ticks: Array.from({ length: 24 }, (_, h) => ({ a: ringPoint(r + 16, h * 60), b: ringPoint(h % 6 ? r + 20 : r + 24, h * 60) })),
        hours: Array.from({ length: 8 }, (_, i) => ({ label: String(i * 3), at: ringPoint(r - 32, i * 180) })),
    };
}

export function realCurveBoundary(realCurve, nowMinutes) {
    if (!realCurve || !realCurve.length) return null;
    return Math.min(realCurve[realCurve.length - 1].hour * 60, nowMinutes);
}

export const menicStoji = (kw, moznoKw) => kw < MENIC_STOJI * moznoKw;

export function opravaPredpovede(realCurve, hourly, nowMinutes) {
    const od = realCurveBoundary(realCurve, nowMinutes);
    if (od === null || !realCurve || !hourly || !hourly.length) return null;
    const body = realCurve
        .filter((p) => p.hour * 60 > od - PLAN_ZIVE.oknoMin && p.hour * 60 <= od)
        .map((p) => ({ kw: p.kw, fc: interpolate(hourly, p.hour, 'kw') }))
        .filter((p) => !menicStoji(p.kw, p.fc));
    if (body.length < PLAN_ZIVE.minBodov) return null;
    const real = body.reduce((s, p) => s + p.kw, 0) / body.length;
    const fc = body.reduce((s, p) => s + p.fc, 0) / body.length;
    if (fc < PLAN_ZIVE.minKw) return null;
    const k = Math.min(PLAN_ZIVE.kMax, Math.max(PLAN_ZIVE.kMin, real / fc));
    return Math.abs(k - 1) < PLAN_ZIVE.prah ? null : { k, od };
}

function nasobok(o, minutes) {
    if (!o) return 1;
    const za = minutes - o.od;
    const w = za <= PLAN_ZIVE.plnaMin ? 1 : Math.max(0, (PLAN_ZIVE.doMin - za) / (PLAN_ZIVE.doMin - PLAN_ZIVE.plnaMin));
    return 1 + (o.k - 1) * w;
}

export function dayKwAt(minutes, realCurve, hourlyToday, nowMinutes) {
    const boundary = realCurveBoundary(realCurve, nowMinutes);
    if (boundary !== null && minutes <= boundary) return interpolate(realCurve ?? [], minutes / 60, 'kw');
    if (!hourlyToday || !hourlyToday.length) return NaN;
    return interpolate(hourlyToday, minutes / 60, 'kw') * nasobok(opravaPredpovede(realCurve, hourlyToday, nowMinutes), minutes);
}

export function bestDayIndex(days) {
    return days.reduce((best, d, i) => (d.kwhTotal > days[best].kwhTotal ? i : best), 0);
}

export function dayProgress(today, pv) {
    const realKwh = pv && Number.isFinite(pv.dailyEnergyKwh) ? pv.dailyEnergyKwh : null;
    return realKwh !== null && today.kwhTotal > 0 ? { realKwh, pct: Math.round((100 * realKwh) / today.kwhTotal) } : null;
}

export const COMPASS = { viewBox: 300, rInner: 74, rOuter: 124, rLabel: 99, rSun: 138, sectorDeg: 45 };

export function compassPoint(azDeg, r, c = COMPASS.viewBox / 2) {
    const rad = (azDeg * Math.PI) / 180;
    return { x: c + r * Math.sin(rad), y: c - r * Math.cos(rad) };
}

export const PLANES_ROSE = { viewBox: 118, rRing: 45, rMin: 8, rMax: 23, rLabel: 53, sectorDeg: 33, tick: 3 };

const angDist = (a, b) => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
};

export function planesRoseModel(strings, south) {
    const { viewBox, rRing, rMin, rMax, rLabel, sectorDeg, tick } = PLANES_ROSE;
    const c = viewBox / 2;
    const at = ( az,  r) => compassPoint(az, r, c);
    const groups = [];
    const panels = ( p) => (Number.isFinite(p) && p > 0 ? p : 0);
    for (const s of [...strings].sort((p, q) => panels(q.panels) - panels(p.panels))) {
        const g = groups.find((x) => angDist(x.az, s.azimuthDeg) < sectorDeg);
        if (g) g.panels += panels(s.panels);
        else groups.push({ az: s.azimuthDeg, panels: panels(s.panels) });
    }
    const max = Math.max(...groups.map((g) => g.panels), 0);
    const half = sectorDeg / 2;
    const wedges = groups
        .map((g) => {
            const r1 = rMin + (rMax - rMin) * (max > 0 ? Math.sqrt(g.panels / max) : 0);
            const side = Math.abs(Math.sin((g.az * Math.PI) / 180));
            const text = String(g.panels);
            return {
                r0: rMin,
                r1,
                outer: [at(g.az - half, r1), at(g.az + half, r1)],
                inner: [at(g.az + half, rMin), at(g.az - half, rMin)],
                num: { ...at(g.az, r1 + 7 + side * text.length * 4.2), text },
                main: max > 0 && g.panels === max,
            };
        })
        .sort((p, q) => Number(p.main) - Number(q.main));
    const noon = south ? 0 : 180;
    const letters = new Map([[0, 'dim']]);
    for (const g of groups) letters.set((Math.round((((g.az % 360) + 360) % 360) / 45) % 8) * 45, 'strong');
    letters.set(noon, 'sun');
    return {
        c,
        rRing,
        wedges,
        ticks: Array.from({ length: 8 }, (_, i) => ({ a: at(i * 45, rRing - tick), b: at(i * 45, rRing + tick), major: i % 2 === 0 })),
        noonArc: [at(90, rRing), at(noon, rRing), at(270, rRing)],
        noonSweep: south ? 0 : 1,
        sun: at(noon, rLabel),
        letters: [...letters].map(([az, kind]) => ({ ...at(az, rLabel), az, kind })),
    };
}

export function compassModel(azDeg, south) {
    const { rInner, rOuter, rLabel, rSun, sectorDeg, viewBox } = COMPASS;
    const half = sectorDeg / 2;
    const sectors = Array.from({ length: 360 / sectorDeg }, (_, i) => {
        const az = i * sectorDeg;
        const label = compassPoint(az, rLabel);
        return {
            az,
            on: az === azDeg,
            outer: [compassPoint(az - half, rOuter), compassPoint(az + half, rOuter)],
            inner: [compassPoint(az + half, rInner), compassPoint(az - half, rInner)],
            button: { left: (label.x / viewBox) * 100, top: (label.y / viewBox) * 100 },
        };
    });
    const noon = south ? 0 : 180;
    return {
        sectors,
        rInner,
        rOuter,
        rSun,
        sunPath: [compassPoint(90, rSun), compassPoint(noon, rSun), compassPoint(270, rSun)],
        sunSweep: south ? 0 : 1,
        sun: compassPoint(noon, rSun),
        rotateDeg: azDeg - 180,
    };
}

export function tiltModel(tiltDeg) {
    const pivot = { x: 250, y: 112 };
    const rad = (tiltDeg * Math.PI) / 180;
    const at = ( r,  a = rad) => ({ x: pivot.x - r * Math.cos(a), y: pivot.y - r * Math.sin(a) });
    const end = at(104);
    return {
        pivot,
        end,
        ground: 172,
        wallLeft: 150,
        mid: { x: (pivot.x + end.x) / 2, y: (pivot.y + end.y) / 2 },
        arc: tiltDeg > 2 ? { from: at(40, 0), to: at(40), r: 40 } : null,
        label: { ...at(60, rad / 2), y: at(60, rad / 2).y + 4 },
        sun: { x: 296, y: 30 },
    };
}

export function panelGridModel(count) {
    const shown = Math.max(0, Math.min(Number.isFinite(count) ? count : 0, 40));
    const cols = 10;
    const size = { w: 24, h: 34, gap: 5 };
    const cells = Array.from({ length: shown }, (_, i) => ({
        x: (i % cols) * (size.w + size.gap) + 3,
        y: Math.floor(i / cols) * (size.h + size.gap) + 3,
    }));
    const rows = Math.max(1, Math.ceil(shown / cols));
    const more = Number.isFinite(count) && count > shown ? count - shown : 0;
    return { cells, w: size.w, h: size.h, width: 296, height: rows * (size.h + size.gap) + 6 + (more ? 14 : 0), more };
}
