import { TYZDEN } from './config.js';
import { dayNameShort, weekDayName } from './format.js';
import { planDnaRowText, terazNudzaText, terazRiadokText, terazVecText } from './messages-core.js';
import { dayCtx, denCtx } from './mozem-jadro.js';
import { nudzoveCasy } from './nudza.js';
import { chosen, najlepsiDen } from './plan-dna.js';
import { skyWeather } from './sky.js';
import { localDateKey } from './solar.js';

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
