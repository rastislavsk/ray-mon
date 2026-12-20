import { MINUTES_PER_DAY, PLAN_DNA, PREDPOVED_HODINY, TARIFF_LIMITS, TYZDEN } from './config.js';
import { dayNameShort, weekDayName } from './format.js';
import { planDnaRowText, terazNudzaText, terazRiadokText, terazVecText } from './messages-core.js';
import { dayCtx, denCtx, programDraw } from './mozem-jadro.js';
import { cheapFrom, chosen, najlepsiDen, podielDrahy, podielSlnka, vec, volne } from './plan-dna.js';
import { skyWeather } from './sky.js';
import { localDateKey } from './solar.js';

const STEP = TARIFF_LIMITS.stepMin;

export function dniTyzdna(input, devices) {
    const { forecast } = input;
    const list = chosen(devices);
    if (!forecast || !list.length || forecast.days[0]?.date !== localDateKey(input.now, input.site.timezone)) return [];
    const ctx = dayCtx(input);
    return forecast.days.slice(0, TYZDEN.dni).map((day, index) => {
        const dctx = index === 0 ? ctx : denCtx(ctx, { ...input, forecast }, index);
        return { day, index, name: weekDayName(day.date, index), ctx: dctx, slnko: najlepsiDen(dctx, input.tariff.currency, list) };
    });
}

export function hrebenModel(dni) {
    if (dni.length < 2) return null;
    const { span, th, nowMin } = dni[0].ctx;
    const x = ( m) => Math.round(((m - span.from) / (span.to - span.from)) * 1000) / 1000;
    const okna = (plan) => {
         const o = [];
        for (const s of plan) {
            if (s.night || !(s.kw >= th.lowKw)) continue;
            const od = Math.max(span.from, s.startMin);
            const po = Math.min(span.to, s.startMin + s.min);
            if (po <= od) continue;
            const last = o[o.length - 1];
            if (last && last[1] === od) last[1] = po;
            else o.push([od, po]);
        }
        return o.map(([od, po]) => ({ zac: x(od), kon: x(po) }));
    };
    return {
        teraz: nowMin >= span.from && nowMin <= span.to ? x(nowMin) : null,
        dni: dni.map((d) => ({
            den: dayNameShort(d.day.date),
            name: d.name,
            pocasie: d.day.cloudAvgPct === null ? null : skyWeather(d.day.cloudAvgPct),
            nad: d.ctx.plan.some((s) => !s.night && s.kw >= th.lowKw),
            okna: okna(d.ctx.plan),
        })),
    };
}

export function dalsieSlnko(dni, id) {
    const d = dni.slice(1).find((x) => x.slnko.some((r) => r.id === id));
    return d ? { name: d.name, kratko: dayNameShort(d.day.date), index: d.index } : null;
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
    for (let start = from; start + draw.length <= MINUTES_PER_DAY; start += STEP) {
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

function usek(span, od, po) {
    if (po <= span.from || od >= span.to) return null;
    const pct = ( m) =>
        Math.round(((Math.max(span.from, Math.min(span.to, m)) - span.from) / (span.to - span.from)) * 1000) / 10;
    return { left: pct(od), width: Math.round((pct(po) - pct(od)) * 10) / 10 };
}

export function nudzaRiadok(n, { name, span, den, potom }, voice) {
    const t = terazNudzaText({ ...n, dnes: !den, potom }, voice);
    const u = n.start !== null && n.end !== null ? usek(span, n.start, n.end) : null;
    return {
        riadok: {
            id: n.id,
            name,
            kind:  ('nudza'),
            ...(n.start === null ? {} : { zn:  ('start') }),
            cas: t.cas,
            odr: t.odr,
            mv: t.mv,
            podiel: Math.round(n.podiel * 100),
            draha: Math.round(n.draha * 100),
        },
        detail: {
            id: n.id,
            name,
            tone: '',
            den,
            kedy: t.kedy,
            cas: t.odDo,
            why: t.why,
            slot: u && { ...u, tone: n.zdroj === 'slnko' ?  ('part') :  ('cheap'), dnes: !den },
        },
    };
}

export function denInyModel(d, devices, voice = 'drzy') {
    const { span } = d.ctx;
    const den = { name: d.name, date: d.day.date, index: d.index };
    const slnko = [...d.slnko]
        .sort((a, b) => a.start - b.start)
        .map((r) => {
            const t = planDnaRowText(r, voice);
            const row = {
                id: r.id,
                kind: 'later',
                day: { ...den, start: r.start },
                end: r.end,
                after: r.after,
                podiel: r.podiel,
                draha: r.draha,
                name: t.name,
                why: t.why,
            };
            const u = usek(span, r.start, r.end);
            return {
                riadok: {
                    id: r.id,
                    name: t.name,
                    kind:  ('later'),
                    ...terazRiadokText(row),
                    podiel: Math.round(r.podiel * 100),
                    draha: Math.round(r.draha * 100),
                },
                detail: {
                    id: r.id,
                    name: t.name,
                    tone: '',
                    den: d.name,
                    ...terazVecText(row, false),
                    slot: u && { ...u, tone:  ('go'), dnes: false },
                },
            };
        });
    const zvysok = chosen(devices)
        .map(({ item }) => item.id)
        .filter((id) => !d.slnko.some((r) => r.id === id));
    const nudza = nudzoveCasy(d.ctx, d.slnko, zvysok).map((n) =>
        nudzaRiadok(n, { name: planDnaRowText({ id: n.id, kind: 'none' }, voice).name, span, den: d.name, potom: null }, voice),
    );
    return {
        riadky: [...slnko, ...nudza].map((x) => x.riadok),
        veci: [...slnko, ...nudza].map((x) => x.detail),
    };
}
