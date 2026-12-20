import { daSaZapisat } from './bezi.js';
import { cenyRiadenia } from './tarifa-ceny.js';
import { simulujBojler } from './bojler.js';
import { DEVICES, MOZEM_ITEMS, PLAN_DNA, PRICE_LEVELS, TARIFF_LIMITS } from './config.js';
import { weekDayName } from './format.js';
import { bandAt, scheduleFor } from './tariff.js';
import { planDnaRowText, PLAN_DNA_NOTE, planTileText } from './messages-core.js';
import { dayCtx, denCtx, freeKw, programDraw } from './mozem-jadro.js';
import { NB } from './huawei-nb.js';
import { addDays, localDateKey } from './solar.js';
import { bojlerRiadeny } from './teraz-bojler.js';
import { potrebaBojlera } from './ucenie.js';

const STEP = TARIFF_LIMITS.stepMin;
const DAY_MIN = 24 * 60;

function sunStart(draw, free, from) {
    for (let start = from; start < DAY_MIN; start += STEP) {
        if (draw.every(({ heavy, kw }, m) => !heavy || (free[start + m] ?? 0) >= kw)) return start;
    }
    return null;
}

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

function cheapDraw(r) {
    const { item, device } = vec(r.id);
    return programDraw(item, device.powerKw);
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

function cheapRow(id, start, ctx, input) {
    if (start === null) return null;
    let end = start;
    while (end < DAY_MIN && ctx.plan[end / STEP].level === 'lacna') end += STEP;
    if (end === DAY_MIN) {
        const { tariff, now, site } = input;
        const schedule = scheduleFor(tariff, addDays(localDateKey(now, site.timezone), 1));
        let m = 0;
        while (m < DAY_MIN && bandAt(tariff, schedule, m).level === 'lacna') m += STEP;
        end += m;
    }
    return { id, kind: 'cheap', start, end, podiel: 0, draha: 0 };
}

export function behy(ctx, input, devices, rezerva = null) {
    const dnes = localDateKey(input.now, input.site.timezone);
    const free = volne(ctx, [], rezerva);
    return (input.bezi ?? [])
        .filter((z) => z.d === dnes && devices.includes(z.id) && daSaZapisat(z.id))
        .sort((a, b) => a.m - b.m)
        .map((z) => {
            const { item, device } = vec(z.id);
            const end = z.k ?? z.m +  (item.runMin);
            const kind = ctx.nowMin < end ?  ('run') :  ('done');
            const draw = programDraw(item, device.powerKw);
            const beh = {
                id: z.id,
                kind,
                start: z.m,
                end,
                podiel: podielSlnka(draw, free, z.m),
                draha: podielDrahy(draw, free, z.m, ctx.plan),
            };
            draw.forEach(({ kw }, m) => {
                if (z.m + m < DAY_MIN) free[z.m + m] = Math.max(0, free[z.m + m] - kw);
            });
            return beh;
        });
}

const behyPoBojleri = (ctx, input, devices, pred, boj) => (boj ? behy(ctx, input, devices, bojlerOdberDna(ctx, input, boj.odber)) : pred);

function bojlerOdberDna(ctx, input, buduci) {
    const odber = [...buduci];
    const den = input.bojler?.den;
    if (!den || den.den !== localDateKey(input.now, input.site.timezone)) return odber;
    for (const b of den.behy) {
        const koniec = Math.min(b.do ?? ctx.nowMin, ctx.nowMin);
        const kw = koniec > b.od ? b.wh / 1000 / ((koniec - b.od) / 60) : 0;
        for (let m = Math.max(0, b.od); m < koniec; m++) odber[m] = kw;
    }
    return odber;
}

function mokre(pred) {
     const out = {};
    for (const [id, after] of Object.entries(PLAN_DNA.after)) {
        const a = pred.filter((b) => b.id === after).at(-1);
        const ja = pred.filter((b) => b.id === id).at(-1);
        if (a && (!ja || ja.start < a.end)) out[id] = a.end;
    }
    return out;
}

export function planDna(ctx, input, devices) {
    return planDnaCely(ctx, input, devices).rows;
}

const zoSieteNatvrdo = (r) =>
    r.after && r.podiel < PLAN_DNA.zoSiete
        ? { id: r.id, kind: 'siet', start: r.start, end: r.end, after: r.after, podiel: r.podiel, draha: r.draha }
        : r;

function planDnaCely(ctx, input, devices) {
    const sim = bojlerPlanu(ctx, input);
    const pred = behy(ctx, input, devices);
    const list = chosen(devices).filter(
        ({ item }) => !(sim && item.id === 'bojler') && !pred.some((b) => b.id === item.id && b.kind === 'run'),
    );
     const rows = new Map();
    const from0 = Math.ceil(ctx.nowMin / STEP) * STEP;
    const cakaj = mokre(pred);
    const { slnko, boj, prebytok } = sim
        ? bojlerPrvy(ctx, input.tariff.currency, list, { pred, cakaj }, sim)
        : { slnko: najlepsiDen(ctx, input.tariff.currency, list, { pred, cakaj }), boj: null, prebytok: null };
    for (const r of slnko) rows.set(r.id, zoSieteNatvrdo(r));
    const rest = list.filter(({ item, device }) => {
        if (rows.has(item.id)) return false;
        const cheap = device.cheapGrid ? cheapRow(item.id, cheapFrom(ctx, from0, PLAN_DNA.lacnaMinMin), ctx, input) : null;
        if (cheap) rows.set(item.id, cheap);
        return !cheap;
    });
    for (const { item } of ineDni(ctx, input, rest, rows)) {
        const prev = rows.get(PLAN_DNA.after[item.id] ?? '');
        const from = prev?.kind === 'cheap' ? prev.start + (MOZEM_ITEMS.find((i) => i.id === prev.id)?.runMin ?? 0) : from0;
        rows.set(item.id, cheapRow(item.id, cheapFrom(ctx, from), ctx, input) ?? { id: item.id, kind: 'none' });
    }
    const free = volne(ctx, [...pred, ...slnko], boj?.odber);
    return {
        rows: list.map(({ item }) => {
            const r =  (rows.get(item.id));
            if (r.kind !== 'cheap') return r;
            const draw = cheapDraw(r);
            return { ...r, podiel: podielSlnka(draw, free, r.start), draha: podielDrahy(draw, free, r.start, ctx.plan) };
        }),
        bojler: boj ? { zapne: boj.zapne, dohreje: boj.dohreje, nahriaty: boj.nahriaty } : null,
        behy: behyPoBojleri(ctx, input, devices, pred, boj),
        prebytok,
    };
}

export function vstupTerminu(input, devices) {
    if (!input.forecast || input.bojler?.rucne) return null;
    const ctx = dayCtx(input);
    const { prebytok } = planDnaCely(ctx, input, devices);
    if (!prebytok) return null;
    const ceny = cenyRiadenia(input.tariff);
    const bezCien = input.tariff.bands.some((b) => ceny.siet[b.id] === null || !Number.isFinite(ceny.siet[b.id]));
    const r3 = ( x) => Math.round(x * 1000) / 1000;
    return {
        d: localDateKey(input.now, input.site.timezone),
        free: ctx.plan.map((_, q) => r3(prebytok.slice(q * STEP, (q + 1) * STEP).reduce((a, b) => a + b, 0) / STEP)),
        cena: ctx.plan.map((slot) => (bezCien ? PRICE_LEVELS.indexOf(slot.level) + 1 :  (ceny.siet[slot.band.id]))),
        slnko: bezCien ? 0 : ceny.slnko,
        vt: ctx.plan.map((slot) => (slot.level === 'draha' ? 1 : 0)),
    };
}

function bojlerPlanu(ctx, input) {
    const b = input.bojler;
    if (!b || !bojlerRiadeny(b, input.now)) return null;
    const o = simVstup(input, localDateKey(input.now, input.site.timezone), ctx.nowMin);
    return (free) => simulujBojler(free, b, o);
}

function simVstup(input, date, nowMin) {
    const den = input.forecast?.days.find((d) => d.date === date);
    const teplota = den && den.tempMinC !== null && den.tempMaxC !== null ? (den.tempMinC + den.tempMaxC) / 2 : null;
    return {
        nowMin,
        now: input.now.getTime(),
        dnes: date,
        potrebaWh: potrebaBojlera(input.ucenie, teplota),
        kw: vec('bojler').device.powerKw,
        krokMin: NB.meranieMs / 60000,
    };
}

export function bojlerDna(ctx, input, free) {
    const sim = bojlerPlanu(ctx, input);
    return sim ? bojlerOdberDna(ctx, input, sim(free).odber) : null;
}

export function bojlerInyDen(input, date, free) {
    const b = input.bojler;
    if (!b || !bojlerRiadeny(b, input.now)) return null;
    return simulujBojler(
        free,
        { ...b, rele: false, w: 0, den: null, nahriata: false, termin: undefined, m2: undefined },
        simVstup(input, date, 0),
    ).odber;
}

function bojlerPrvy(ctx, currency, list, { pred, cakaj }, sim) {
    const prve = najlepsiDen(ctx, currency, list, { pred, cakaj, rezerva: sim(volne(ctx, pred)).odber });
    const pranie = Object.entries(PLAN_DNA.after).flat();
    const pevne = prve.filter((r) => pranie.includes(r.id)).sort((a, b) => a.start - b.start);
    const prebytok = volne(ctx, [...pred, ...pevne]);
    const boj = sim(prebytok);
    const rest = list.filter(({ item }) => !pevne.some((r) => r.id === item.id));
    const ostatne = najlepsiDen(ctx, currency, rest, { pred: [...pred, ...pevne], cakaj, rezerva: boj.odber });
     const den = { ctx, currency, free: volne(ctx, pred) };
    const prane = pevne.map((r) => {
        const { item, device } = vec(r.id);
        const { podiel, draha } = polozit(item, device, r.start, den);
        return { ...r, podiel, draha };
    });
    const bez = najlepsiDen(ctx, currency, list, { pred, cakaj });
    const slnko = [...prane, ...ostatne].map((r) => {
        const b = bez.find((x) => x.id === r.id);
        return !r.after && b && r.start > b.start ? { ...r, poBojleri: true } : r;
    });
    return { slnko, boj, prebytok };
}

function ineDni(ctx, input, rest, rows) {
    const { forecast } = input;
    for (const { day, index } of ctx.later) {
        if (!rest.length || !forecast) break;
        const dctx = denCtx(ctx, { ...input, forecast }, index);
        for (const r of najlepsiDen(dctx, input.tariff.currency, rest)) {
            const at = { name: weekDayName(day.date, index), date: day.date, index, start: r.start };
            rows.set(r.id, { id: r.id, kind: 'later', day: at, end: r.end, after: r.after, podiel: r.podiel, draha: r.draha });
        }
        rest = rest.filter(({ item }) => !rows.has(item.id));
    }
    return rest;
}

export function najlepsiDen(ctx, currency, list, uz = {}) {
    const u = { pred: [], cakaj: {}, rezerva: null, ...uz };
    let best = rozvrh(ctx, currency, list, u);
    for (const order of poradia(list)) {
        const cand = rozvrh(ctx, currency, order, u);
        if (lepsi(cand, best)) best = cand;
    }
    return best.rows;
}

function rozvrh(ctx, currency, list, { pred, cakaj, rezerva }) {
     const day = { ctx, currency, free: volne(ctx, pred, rezerva) };
     const ends = {};
    const from0 = Math.ceil(ctx.nowMin / STEP) * STEP;
     const rows = [];
    for (const { item, device } of list) {
        const mokra = cakaj[item.id];
        const after = mokra === undefined ? waitsFor(item.id, list) : PLAN_DNA.after[item.id];
        const od = mokra ?? (after ? ends[after] : undefined);
        if (after && od === undefined) continue;
        const row = after
            ? polozit(item, device, Math.max(from0,  (od)), day)
            : device.weakDay || !ctx.weakToday
              ? onSun(item, device, from0, day)
              : null;
        if (!row) continue;
        ends[item.id] = row.end;
        rows.push({ ...row, after });
    }
    const gridKwh = day.free.reduce((sum, kw) => sum + Math.max(0, -kw), 0) / 60;
    return { rows, sun: rows.length, gridKwh };
}

function waitsFor(id, list) {
    const after = PLAN_DNA.after[id];
    return after && list.some(({ item }) => item.id === after) ? after : null;
}

function lepsi(a, b) {
    if (a.sun !== b.sun) return a.sun > b.sun;
    return a.gridKwh - b.gridKwh <= -PLAN_DNA.betterKwh;
}

function poradia(list) {
    if (list.length <= 1) return [list];
    return list.flatMap((x, i) => {
        const rest = list.filter((_, j) => j !== i);
        const waits = rest.some(({ item }) => item.id === PLAN_DNA.after[x.item.id]);
        return waits ? [] : poradia(rest).map((p) => [x, ...p]);
    });
}

export function chosen(devices) {
    return PLAN_DNA.order.flatMap((id) => {
        const item = MOZEM_ITEMS.find((i) => i.id === id);
        const device = item && DEVICES.find((d) => d.name === item.device);
        return item && device && devices.includes(id) ? [{ item, device }] : [];
    });
}

function onSun(item, device, from, day) {
    const start = sunStart(programDraw(item, device.powerKw), day.free, from);
    return start === null ? null : polozit(item, device, start, day);
}

function polozit(item, device, start, { ctx, currency, free }) {
    const draw = programDraw(item, device.powerKw);
    const podiel = podielSlnka(draw, free, start);
    const draha = podielDrahy(draw, free, start, ctx.plan);
    draw.forEach(({ kw }, m) => {
        if (start + m < DAY_MIN) free[start + m] -= kw;
    });
    const runMin =  (item.runMin);
    return { id: item.id, kind: 'sun', after: null, currency, start, end: start + runMin, podiel, draha };
}

export function planDnaModel(input, { devices = PLAN_DNA.devices, voice = 'drzy' } = {}) {
    if (!input.forecast || input.known === 'nic') return null;
    const ctx = dayCtx(input);
    const now = Math.ceil(ctx.nowMin / STEP) * STEP;
    const cely = planDnaCely(ctx, input, devices);
    const rows = cely.rows
        .sort((a, b) => rowOrder(a) - rowOrder(b))
        .map((row) => ({ ...row, ...planDnaRowText(row, voice), now: row.kind === 'sun' && row.start <= now }))
        .map((row) => ({ ...row, value: planTileText(row).value }));
    const beh = cely.behy.map((b) => ({ ...b, name: vec(b.id).device.name }));
    return { rows, note: PLAN_DNA_NOTE, behy: beh, bojler: cely.bojler };
}

function rowOrder(row) {
    if (row.kind === 'sun' || row.kind === 'siet' || row.kind === 'cheap') return row.start;
    return row.kind === 'later' ? DAY_MIN * (1 + row.day.index) + row.day.start : DAY_MIN * 99;
}
