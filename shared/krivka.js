import { localDateKey, localMinutes } from './solar.js';

export const KRIVKA = { ms: 15 * 60 * 1000 };

export function krivkaZBodov(body, now, tz) {
    const den = localDateKey(now, tz);
     const sum = new Map();
    for (const { t, kw } of body) {
        if (kw === null || !Number.isFinite(kw) || !Number.isFinite(t) || localDateKey(new Date(t), tz) !== den) continue;
        sum.set(t, (sum.get(t) ?? 0) + kw);
    }
    return {
        den,
        body: [...sum.entries()]
            .sort(([a], [b]) => a - b)
            .map(([t, kw]) =>  ([localMinutes(new Date(t), tz), Math.round(kw * 1000) / 1000])),
    };
}

export function krivkaDnes(krivka, kw, now, tz, meraneAt = now) {
    if (!krivka || krivka.den !== localDateKey(now, tz) || !Array.isArray(krivka.body) || !krivka.body.length) return [];
    const hour = ( min) => Number((min / 60).toFixed(4));
    const body = krivka.body.map(([min, v]) => ({ hour: hour(min), kw: v }));
    const teraz = localMinutes(meraneAt, tz);
    if (kw !== null && localDateKey(meraneAt, tz) === krivka.den && teraz > krivka.body[krivka.body.length - 1][0])
        body.push({ hour: hour(teraz), kw });
    return body;
}

export function polnoc(now, tz) {
    return now.getTime() - localMinutes(now, tz) * 60 * 1000 - now.getUTCSeconds() * 1000 - now.getUTCMilliseconds();
}
