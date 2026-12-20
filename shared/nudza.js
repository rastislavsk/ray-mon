import { DEVICES, MINUTES_PER_DAY, MOZEM_ITEMS, PLAN_DNA, PREDPOVED_HODINY, TARIFF_LIMITS, TYZDEN } from './config.js';
import { freeKw, programDraw } from './mozem-jadro.js';

const STEP = TARIFF_LIMITS.stepMin;
const DAY_MIN = MINUTES_PER_DAY;

export function podielSlnka(draw, free, start) {
    let all = 0;
    let sun = 0;
    draw.forEach(({ kw }, m) => {
        all += kw;
        sun += Math.min(kw, Math.max(0, free[start + m] ?? 0));
    });
    return all > 0 ? sun / all : 0;
}

export function podielDrahy(draw, free, start, plan) {
    let all = 0;
    let draha = 0;
    draw.forEach(({ kw }, m) => {
        all += kw;
        const slot = plan[Math.floor(((start + m) % DAY_MIN) / STEP)];
        if (slot?.level === 'draha') draha += kw - Math.min(kw, Math.max(0, free[start + m] ?? 0));
    });
    return all > 0 ? draha / all : 0;
}

export function vec(id) {
    const item =  (MOZEM_ITEMS.find((i) => i.id === id));
    return { item, device:  (DEVICES.find((d) => d.name === item.device)) };
}

export function volne(ctx, slnko, rezerva = null) {
    const free = Array.from({ length: DAY_MIN }, (_, m) => freeKw(ctx, m) - (rezerva?.[m] ?? 0));
    for (const r of slnko) {
        const { item, device } = vec(r.id);
        const draw = programDraw(item, device.powerKw);
        for (let m = r.start; m < Math.min(r.end, DAY_MIN); m++) free[m] = Math.max(0, free[m] - (draw[m - r.start]?.kw ?? 0));
    }
    return free;
}

export function cheapFrom(ctx, from, minMin = 0) {
    for (const slot of ctx.plan) {
        if (slot.startMin < from || slot.level !== 'lacna') continue;
        let end = slot.startMin;
        while (end < DAY_MIN && ctx.plan[end / STEP].level === 'lacna') end += STEP;
        if (end - slot.startMin >= minMin || end === DAY_MIN) return slot.startMin;
    }
    return null;
}

export function nudzoveCasy(ctx, slnko, ids) {
    const free = volne(ctx, slnko);
    const from0 = Math.ceil(ctx.nowMin / STEP) * STEP;
     const ends = Object.fromEntries(slnko.map((r) => [r.id, r.end]));
    return PLAN_DNA.order
        .filter((id) => ids.includes(id))
        .map((id) => {
            const after = PLAN_DNA.after[id];
            const n =
                after && ids.includes(after) && ends[after] === undefined
                    ? { id, start: null, end: null, podiel: 0, draha: 0, zdroj:  ('siet') }
                    : after && ends[after] !== undefined
                      ? hnedPo(id, ctx, free, Math.max(from0, ends[after]))
                      : nudzovyCas(id, ctx, free, from0);
            if (n.end !== null) ends[id] = n.end;
            return n;
        })
        .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
}

function hnedPo(id, ctx, free, start) {
    const { item, device } = vec(id);
    const draw = programDraw(item, device.powerKw);
    const podiel = podielSlnka(draw, free, start);
    const draha = podielDrahy(draw, free, start, ctx.plan);
    draw.forEach(({ kw }, m) => (free[start + m] = Math.max(0, (free[start + m] ?? 0) - kw)));
    const vLacnom = ctx.plan[Math.floor(start / STEP) % ctx.plan.length]?.level === 'lacna';
    const zdroj = podiel >= TYZDEN.minPodiel ? 'slnko' : vLacnom ? 'lacna' : 'bezna';
    return { id, start, end: start + draw.length, podiel, draha, zdroj };
}

const VAHA =  ({ lacna: 1, bezna: 2, draha: 3 });

function nudzovyCas(id, ctx, free, from) {
    const { item, device } = vec(id);
    const lacna = cheapFrom(ctx, from, device.cheapGrid ? PLAN_DNA.lacnaMinMin : 0);
     const jedno = { id, start: null, end: null, podiel: 0, draha: 0, zdroj: 'siet' };
    const draw = programDraw(item, device.powerKw);
    const cena = ( slot) => slot.band.price ?? VAHA[slot.level];
    const jednaCena = ctx.plan.every((slot) => cena(slot) === cena(ctx.plan[0]));
    const v = vyber(starty(draw, ctx, free, from), { lacnaSiet: device.cheapGrid, jednaCena });
    if (!v) return lacna === null ? jedno : { id, start: lacna, end: lacna + draw.length, podiel: 0, draha: 0, zdroj: 'lacna' };
    if (v.zdroj === 'siet') return jedno;
    const vLacnom = ctx.plan[v.start / STEP].level === 'lacna';
    if (v.zdroj === 'rovnako' && !vLacnom) return jedno;
    const draha = podielDrahy(draw, free, v.start, ctx.plan);
    draw.forEach(({ kw }, m) => (free[v.start + m] = Math.max(0, free[v.start + m] - kw)));
    return {
        id,
        start: v.start,
        end: v.start + draw.length,
        podiel: v.podiel,
        draha,
        zdroj: v.zdroj === 'slnko' ? 'slnko' : vLacnom ? 'lacna' : 'bezna',
    };
}

function starty(draw, ctx, free, from) {
     const out = [];
    for (let start = from; start + draw.length <= DAY_MIN; start += STEP) {
        let cena = 0;
        draw.forEach(({ kw }, m) => {
            const slot = ctx.plan[Math.floor((start + m) / STEP)];
            cena += (kw - Math.min(kw, free[start + m])) * (slot.band.price ?? VAHA[slot.level]);
        });
        out.push({ start, podiel: podielSlnka(draw, free, start), cena });
    }
    return out;
}

function vyber(moznosti, { lacnaSiet, jednaCena }) {
    if (!moznosti.length) return null;
    const slnko = moznosti.reduce((a, b) => (b.podiel > a.podiel + 1e-9 ? b : a));
    if (!lacnaSiet && slnko.podiel >= TYZDEN.minPodiel) return { ...slnko, zdroj:  ('slnko') };
    if (jednaCena) return { ...slnko, zdroj: slnko.podiel > 0 ?  ('slnko') :  ('siet') };
    const min = Math.min(...moznosti.map((m) => m.cena));
    const lacne = moznosti.filter((m) => m.cena - min < 1e-9);
    const lacno = lacne.find((m) => m.start >= PREDPOVED_HODINY.od * 60 && m.start < PREDPOVED_HODINY.do * 60) ?? lacne[0];
    if (lacno.podiel >= TYZDEN.minPodiel) return { ...lacno, zdroj:  ('slnko') };
    return { ...lacno, zdroj: lacne.length < moznosti.length ?  ('cena') :  ('rovnako') };
}
