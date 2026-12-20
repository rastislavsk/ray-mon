import { EVERYDAY, installedKw, MOZEM_GROUPS, MOZEM_ITEMS, PLAN_DNA, TARIFF_LIMITS } from './config.js';
import { freshPowerKw, pvFreshness } from './hero-model.js';
import { pad2 } from './format.js';
import { co2SavedKg } from './carbon.js';
import {
    denWord,
    dnesDayText,
    MOZEM_GROUP_NAMES,
    mozemHeroText,
    mozemItemText,
    mozemListTitle,
    mozemStripText,
    mozemTileNote,
    mozemTileValue,
    planGroupNote,
    planTileText,
    voiceTexts,
} from './messages-core.js';
import { localDateKey, sunUp } from './solar.js';
import { planDnaModel } from './plan-dna.js';
import { denFaza, denSlovo, denTrieda, rannaFor } from './den-trieda.js';
import { dayCtx, itemAnswer, itemCost, laterDay, planWindows } from './mozem-jadro.js';

export function stripGeometry(w, nowMin, span) {
    const a = span.from;
    const b = span.to;
    const pct = ( m) => Math.round(Math.max(0, Math.min(1, (m - a) / (b - a))) * 1000) / 10;
    const geo = { left: w ? pct(w.from) : 0, width: w ? Math.round((pct(w.to) - pct(w.from)) * 10) / 10 : 0, now: pct(nowMin) };
    return { ...geo, from: a, to: b };
}

function planState(rows, sunState) {
    const sun = rows.filter((r) => r.kind === 'sun');
    if (sun.some((r) => r.now)) return 'go';
    if (sun.length) return 'wait';
    return sunState === 'slabo' ? 'slabo' : 'none';
}

function planHero(rows) {
    const next = rows.find((r) => r.kind === 'sun' && !r.now);
    const cheap = rows.find((r) => r.kind === 'cheap');
    return {
        now: rows.filter((r) => r.kind === 'sun' && r.now).map((r) => r.name),
        next: next && next.kind === 'sun' ? { name: next.name, start: next.start } : null,
        cheap: cheap && cheap.kind === 'cheap' ? { name: cheap.name, start: cheap.start } : null,
    };
}

function dayState(windows, nowMin, sun) {
    const cur = windows.find((w) => w.from <= nowMin && nowMin < w.to);
    if (cur) return { state: 'go', window: cur };
    const next = windows.find((w) => w.from > nowMin);
    if (next) return { state: 'wait', window: next };
    const last = windows.filter((w) => w.to <= nowMin).pop() || null;
    return { state: !last && sun ? 'slabo' : 'none', window: last };
}

function denOf(input, devices, ranna) {
    const measured = !!input.pv && input.pv.realCurveToday.length > 0;
    const rano = rannaFor(ranna, localDateKey(input.now, input.site.timezone), devices);
    return denSlovo(denTrieda(input, devices), denFaza(input), rano, measured);
}

function emptyHead(loading, noPanels, voice) {
     const state = noPanels ? 'bezpanelov' : loading ? 'loading' : 'offline';
    const hero = mozemHeroText(state, null, voice);
    return {
        state,
        word: voiceTexts(voice).MOZEM_WORDS[state],
        hero,
        say: hero.lead,
        strip: null,
    };
}

export function mozemModel(input, { voice = 'drzy', devices = PLAN_DNA.devices, ranna } = {}) {
    const known = input.known || 'elektraren';
    const estimate = known === 'poloha';
    const noPanels = known === 'nic';
    const ctx = input.forecast && !noPanels ? dayCtx(input) : null;
    const items = mozemItems(input, ctx, voice);
    const plan = ctx ? planDnaModel(input, { devices, voice }) : null;
    const rows = plan ? plan.rows : [];
    const head = ctx
        ? dayHead(input, ctx, voice, estimate ? installedKw(input.plant) : null, { rows, den: denOf(input, devices, ranna) })
        : { ...emptyHead(input.loading, noPanels, voice), facts: null, den: null };
    return {
        ...head,
        day: dnesDayModel(input, ctx),
        estimate,
        items,
        plan,
        list: head.state === 'loading' ? null : { title: mozemListTitle(estimate), estimate },
        groups: planGroups(items, head.strip, rows),
    };
}

function planGroups(items, strip, rows) {
    if (!rows.length) return groupsOf(items, strip);
    const shown = MOZEM_GROUPS.flatMap((g) => {
        const own = rows.filter((r) => g.items.includes(r.id));
        return own.length ? [{ g, own }] : [];
    });
    const halves = shown.filter(({ g }) => g.size === 'half');
    const lonely = halves.length % 2 ? halves[halves.length - 1].g : null;
    return shown.map(({ g, own }) => {
        const first = planTileText(own[0]);
        const name = MOZEM_GROUP_NAMES[ (g.id)];
        const base = { id: g.id, size: g === lonely ? 'wide' : g.size, name, items: g.items, value: first.value, tone: first.tone };
        if (own.length === 1) return { ...base, key: own[0].id, note: first.note, bar: null, sheet: null };
        const tiles = own.map((r) => ({ id: r.id, name: r.name, ...planTileText(r) }));
        const sheetRows = tiles.flatMap((t) => {
            const it = items.find((i) => i.id === t.id);
            return it ? [{ ...it, short: t.short, tone: t.tone }] : [];
        });
        return {
            ...base,
            key: g.id,
            note: planGroupNote(tiles),
            bar: g.size === 'wide' ? barOf(strip) : null,
            sheet: { title: `${name}: ${first.value}`, lead: strip?.text ?? '', rows: sheetRows },
        };
    });
}

const RANK = { go: 0, wait: 1, cheap: 2, later: 3, none: 4, unk: 5 };

function groupsOf(items, strip) {
    return MOZEM_GROUPS.map((g) => {
        const own = items.filter((it) => g.items.includes(it.id));
        const best = own.reduce((a, b) => (RANK[b.answer.kind] < RANK[a.answer.kind] ? b : a));
        const name = MOZEM_GROUP_NAMES[ (g.id)];
        const value = mozemTileValue(best.answer, best.short);
        const base = { id: g.id, size: g.size, name, items: g.items };
        if (own.length === 1) {
            return { ...base, key: best.id, value, tone: best.tone, note: mozemTileNote(best.answer), bar: null, sheet: null };
        }
        const note = own
            .filter((it) => it.tone !== best.tone)
            .map((it) => `${it.name} ${it.short}`)
            .join(' · ');
        return {
            ...base,
            key: g.id,
            value,
            tone: best.tone,
            note,
            bar: g.size === 'wide' ? barOf(strip) : null,
            sheet: { title: `${name}: ${value}`, lead: strip?.text ?? '', rows: own },
        };
    });
}

function barOf(strip) {
    if (!strip || !strip.width) return null;
    const label = ( m) => `${Math.floor(m / 60)}:${pad2(m % 60)}`;
    const ticks = [strip.from, (strip.from + strip.to) / 2, strip.to].map(label);
    return { left: strip.left, width: strip.width, now: strip.now, ticks };
}

function mozemItems(input, ctx, voice = 'drzy') {
    return MOZEM_ITEMS.map((item) => {
         const answer = ctx ? itemAnswer(item, ctx) : { kind: 'unk' };
        const text = mozemItemText(item, answer, ctx && { ctx, cost: itemCost(item, ctx) }, voice);
        return { id: item.id, ...text, title: `${text.name}: ${text.short}`, answer };
    });
}

function dayHead(input, ctx, voice, typicalKwp, { rows, den }) {
    const general = planWindows(ctx.plan, (s) => s.tier === 'green');
    const sun = dayState(general, ctx.nowMin, sunUp(input.now, input.site));
    const { window } = sun;
    const state = rows.length ? planState(rows, sun.state) : sun.state;
    const nextDay = laterDay(ctx, ctx.th.lowKw, true).day;
    const facts = heroFacts(input, ctx);
    const slot = ctx.plan[Math.floor(ctx.nowMin / TARIFF_LIMITS.stepMin)];
    const plan = rows.length ? planHero(rows) : null;
    const sunLeft = sun.state === 'go' || sun.state === 'wait';
    const data = { ctx, window, nextDay, ...facts, typicalKwp, plan, sunLeft };
    return {
        state,
        word: denWord(den, voice),
        den,
        hero: mozemHeroText(state, data, voice),
        say: mozemHeroText(state, { ...data, plan: null }, voice).lead,
        strip: { ...stripGeometry(window, ctx.nowMin, ctx.span), text: mozemStripText(sun.state, { ctx, window, nextDay }) },
        facts: {
            level: slot.level,
            window,
            liveKw: facts.live ? facts.kwNow : null,
            planKw: Number.isFinite(slot.kw) ? slot.kw : 0,
        },
    };
}

function heroFacts(input, ctx) {
    const slot = ctx.plan[Math.floor(ctx.nowMin / TARIFF_LIMITS.stepMin)];
    const live = freshPowerKw(input);
    const tomorrow = ctx.later.find((x) => x.index === 1);
    return {
        live: live !== null,
        silentSince: silentSince(input),
        ...todayFacts(input),
        kwNow: live ?? (slot && Number.isFinite(slot.kw) ? slot.kw : 0),
        tomorrowKwh: tomorrow ? tomorrow.day.kwhTotal : null,
    };
}

function silentSince({ now, pv, site, pokusAt }) {
    if (!pv) return null;
    const fresh = pvFreshness({ now, pv, site, pokusAt });
    return fresh.stale ? fresh.time : null;
}

function todayFacts({ pv, forecast }) {
    const kwh = pv ? pv.dailyEnergyKwh : null;
    if (Number.isFinite(kwh)) return { measured: true, todayKwh:  (kwh) };
    return { measured: false, todayKwh: forecast?.days[0]?.kwhTotal ?? null };
}

export function dnesDay({ now, site, pv, forecast }) {
    const day = forecast?.days.find((d) => d.date === localDateKey(now, site.timezone));
    if (!day) return null;
    const measured = pv && Number.isFinite(pv.dailyEnergyKwh) ?  (pv.dailyEnergyKwh) : null;
    const kwh = measured !== null && denFaza({ now, site }) === 'vecer' ? measured : Math.max(day.kwhTotal, measured ?? 0);
    return { kwh, ebikeKm: kwh * EVERYDAY.ebikeKmPerKwh, km: kwh * EVERYDAY.evKmPerKwh, co2Kg: co2SavedKg(kwh) };
}

function dnesDayModel(input, ctx) {
    const d = ctx && dnesDay(input);
    return d ? dnesDayText(d) : null;
}
