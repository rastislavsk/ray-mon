// Výpočty dňa, na ktorých stojí karta Môžem? (shared/mozem.js) aj Plán dňa (shared/plan-dna.js):
// okná so slnkom, kontext dňa a odpoveď pre jednu vec. Čisté funkcie bez DOM. Sú zvlášť od modelu
// karty, aby Plán dňa a trieda dňa nemuseli importovať kartu, ktorá importuje ich.

import { DEVICES, EVERYDAY, HOUSE_BASE_KW, MOZEM_ITEMS, PLAN_ZIVE, powerThresholds, TARIFF_LIMITS } from './config.js';
import { dayPlan, forecastDayPlan } from './day-plan.js';
import { domBezBojlera } from './historia.js';
import { domSKlimou } from './ucenie.js';
import { weekDayName } from './format.js';
import { daylightSpan, localDateKey, localMinutes } from './solar.js';
import { bandAt, scheduleFor } from './tariff.js';

/** @typedef {(typeof import('./config.js').MOZEM_ITEMS)[number]} MozemItem */
/** @typedef {import('./day-plan.js').PlanSlot} PlanSlot */
/** @typedef {import('./day-plan.js').PlanInput} PlanInput */
/** @typedef {import('./messages.js').Voice} Voice */
/** @typedef {{ from: number, to: number }} Window úsek dňa v minútach od polnoci, `to` je bez neho */
/**
 * Najbližší iný deň, keď slnko stačí: meno pre text („Zajtra“, „Pondelok“), poradie v predpovedi
 * (1 = zajtra) a kedy začína.
 * @typedef {{ name: string, date: string, index: number, start: number }} LaterDay
 */
/**
 * Odpoveď pre jednu vec. Pri `go` je `until` posledný štart, pri ktorom ťažké úseky programu
 * (`heat` v MOZEM_ITEMS) ešte chytia slnko, a `share` podiel energie programu pusteného teraz,
 * ktorý pokryje strecha (pri aute null).
 * @typedef {{ kind: 'go', end: number, until: number, km: number | null, share: number | null }
 *   | { kind: 'wait', start: number }
 *   | { kind: 'cheap', next: LaterDay | null }
 *   | { kind: 'later', day: LaterDay, weakSkipped: boolean }
 *   | { kind: 'none' } | { kind: 'unk' }} Answer
 */
/**
 * Čo o dni vie celá karta - vstup pre texty.
 * `span` je deň so slnkom (daylightSpan) - os pásu dňa, tá istá ako os grafu dňa na karte Teraz.
 * @typedef {{ nowMin: number, span: import('./solar.js').Span, plan: PlanSlot[], th: import('./config.js').PowerThresholds, draha: boolean,
 *   cheap: boolean, price: number | null, currency: string, weakToday: boolean,
 *   later: Array<{ day: import('./solar.js').ForecastDay, index: number }>, zive: Zive, dom: number[] }} DayCtx
 * `dom`: spotreba domu po hodinách dneška (naučená z histórie, shared/ucenie.js, inak HOUSE_BASE_KW).
 */

/**
 * Živé meranie pre rozpočet dňa (docs/navrhy/plan-dna-zive-data.html, kroky 2 a 4): výkon panelov teraz a základ domu
 * z elektromera (dom bez bežiacich spotrebičov a bojlera), oboje null, keď ich appka nemá alebo sú staré. Platí len pre
 * kontext teraz (`nowMin` toho istého merania) - kópie kontextu pre celý deň od polnoci (iné dni, trieda dňa) ho nevidia.
 * @typedef {{ nowMin: number, vyrobaKw: number | null, zakladKw: number | null }} Zive
 */

const SLOT_H = TARIFF_LIMITS.stepMin / 60;
const STEP = TARIFF_LIMITS.stepMin;
/** Najmenší podiel programu zo slnka, pri ktorom karta ešte povie „teraz“. */
const MIN_SUN_SHARE = 0.5;

/**
 * Súvislé úseky plánu dňa, v ktorých platí podmienka.
 * @param {PlanSlot[]} plan @param {(s: PlanSlot) => boolean} ok @returns {Window[]}
 */
export function planWindows(plan, ok) {
    /** @type {Window[]} */ const out = [];
    for (const s of plan) {
        if (!ok(s)) continue;
        const last = out[out.length - 1];
        if (last && last.to === s.startMin) last.to += s.min;
        else out.push({ from: s.startMin, to: s.startMin + s.min });
    }
    return out;
}

/** Okná na veľké veci: zelené úseky plánu dňa. @param {import('./day-plan.js').PlanSlot[]} plan @returns {Window[]} */
export function sunWindows(plan) {
    return planWindows(plan, (s) => s.tier === 'green');
}

/**
 * Kedy iný deň slnko stačí: od prvej po poslednú hodinu predpovede nad hranicou výkonu.
 * @param {import('./solar.js').ForecastDay} day @param {number} minKw @returns {Window | null}
 */
export function dayWindow(day, minKw) {
    const hours = day.hourly.filter((p) => p.kw >= minKw).map((p) => p.hour);
    return hours.length ? { from: Math.min(...hours) * 60, to: Math.max(...hours) * 60 } : null;
}

/** Spotrebič z DEVICES k veci karty. @param {string | null} name */
const deviceOf = (name) => DEVICES.find((d) => d.name === name) || null;

/**
 * Najbližší iný deň, keď slnko spotrebič pokryje. Slabý deň preskočí spotrebiče, ktoré sa
 * v slabý deň neodporúčajú (weakDay v DEVICES).
 * @param {DayCtx} ctx @param {number} minKw @param {boolean} weakOk
 * @returns {{ day: LaterDay | null, weakSkipped: boolean }}
 */
export function laterDay(ctx, minKw, weakOk) {
    let weakSkipped = false;
    for (const { day, index } of ctx.later) {
        if (!weakOk && day.peakKw < ctx.th.weakPeakKw) {
            weakSkipped = true;
            continue;
        }
        const w = dayWindow(day, minKw);
        if (w) return { day: { name: weekDayName(day.date, index), date: day.date, index, start: w.from }, weakSkipped };
    }
    return { day: null, weakSkipped };
}

/**
 * Koľko km auto chytí zo slnka od teraz do konca okna: výkon plánu, najviac príkon nabíjačky.
 * @param {DayCtx} ctx @param {number} end @param {number} powerKw
 */
export function kmFromSun(ctx, end, powerKw) {
    const kwh = ctx.plan
        .filter((s) => s.startMin + s.min > ctx.nowMin && s.startMin < end && Number.isFinite(s.kw))
        .reduce((sum, s) => sum + Math.min(Math.max(0, s.kw - HOUSE_BASE_KW), powerKw) * SLOT_H, 0);
    return kmOf(kwh);
}

/** Km z energie pre auto, zaokrúhlené nadol na desiatky. @param {number} kwh */
export const kmOf = (kwh) => Math.floor((kwh * EVERYDAY.evKmPerKwh) / 10) * 10;

/**
 * Odber programu po minútach od štartu: ťažké úseky (`heat`) berú plný príkon, zvyšok `runKwh`
 * sa rozloží rovnomerne na ostatný čas.
 * @param {MozemItem} item @param {number} powerKw
 * @returns {Array<{ heavy: boolean, kw: number }>}
 */
export function programDraw(item, powerKw) {
    const runMin = item.runMin ?? 0;
    const heat = item.heat ?? [[0, runMin]];
    const heavyMin = heat.reduce((sum, [from, to]) => sum + to - from, 0);
    const lightMin = runMin - heavyMin;
    const lightKw = lightMin > 0 ? Math.max(0, (item.runKwh ?? 0) - (powerKw * heavyMin) / 60) / (lightMin / 60) : 0;
    return Array.from({ length: runMin }, (_, m) => {
        const heavy = heat.some(([from, to]) => m >= from && m < to);
        return { heavy, kw: heavy ? powerKw : lightKw };
    });
}

/**
 * Výkon, ktorý v minúte dňa ostáva spotrebičom: výroba z plánu dňa bez spotreby domu.
 * Mimo plánu alebo bez údaja 0.
 * @param {DayCtx} ctx @param {number} m
 */
export function freeKw(ctx, m) {
    const slot = ctx.plan[Math.floor(m / STEP)];
    // Štvrťhodina teraz a tá, od ktorej plán púšťa („teraz“), idú z merania (krok 4), nie z predpovede.
    const zivo =
        ziveTeraz(ctx) &&
        ctx.zive.vyrobaKw !== null &&
        m >= Math.floor(ctx.nowMin / STEP) * STEP &&
        m < Math.ceil(ctx.nowMin / STEP) * STEP + STEP;
    const kw = zivo ? /** @type {number} */ (ctx.zive.vyrobaKw) : slot?.kw;
    return slot && Number.isFinite(kw) ? Math.max(0, kw - domKw(ctx, m)) : 0;
}

/** Je kontext ten istý „teraz“, v ktorom appka merala? @param {DayCtx} ctx */
const ziveTeraz = (ctx) => ctx.zive.nowMin === ctx.nowMin;

/**
 * Spotreba domu v minúte dňa: základ z elektromera celý PLAN_ZIVE.plnaMin minút od teraz, do PLAN_ZIVE.doMin sa vráti
 * k spotrebe domu tej hodiny (krok 2; naučená z histórie, inak HOUSE_BASE_KW). Bez merania a v minulosti tá hodina.
 * @param {DayCtx} ctx @param {number} m
 */
function domKw(ctx, m) {
    const zaklad = ctx.dom[Math.floor(m / 60) % 24];
    const za = m - ctx.nowMin;
    if (!ziveTeraz(ctx) || ctx.zive.zakladKw === null || za < 0) return zaklad;
    const w = za <= PLAN_ZIVE.plnaMin ? 1 : Math.max(0, (PLAN_ZIVE.doMin - za) / (PLAN_ZIVE.doMin - PLAN_ZIVE.plnaMin));
    return zaklad + (ctx.zive.zakladKw - zaklad) * w;
}

/**
 * Koľko minút je meranie staré: od `measuredAt` (zdroje cez API), inak od posledného bodu krivky dňa - kiosk čas merania
 * neposiela (PvData). Meranie „z budúcnosti“ či bez času nie je čerstvé (Infinity).
 * @param {import('./kiosk.js').PvData} pv @param {Date} now @param {number} nowMin
 */
function vekMerania(pv, now, nowMin) {
    if (pv.measuredAt) return (now.getTime() - Date.parse(pv.measuredAt)) / 60000;
    const last = pv.realCurveToday.at(-1);
    const vek = last ? nowMin - last.hour * 60 : NaN;
    return vek >= 0 ? vek : Infinity;
}

/**
 * Živé meranie pre rozpočet (Zive): výkon panelov, keď meranie nie je staršie než PLAN_ZIVE.meranieMin, a základ domu
 * = dom bez bojlera (shared/historia.js) bez odberu spotrebičov, ktoré človek zapol a práve bežia (programDraw).
 * @param {PlanInput} input @param {number} nowMin @returns {Zive}
 */
export function ziveMeranie(input, nowMin) {
    const pv = input.pv;
    const now = input.now.getTime();
    if (!pv || !(vekMerania(pv, input.now, nowMin) <= PLAN_ZIVE.meranieMin) || typeof pv.realTimePowerKw !== 'number')
        return { nowMin, vyrobaKw: null, zakladKw: null };
    const dom = domBezBojlera(pv.realTimePowerKw, pv.sietKw, input.bojler, now);
    if (dom === null) return { nowMin, vyrobaKw: pv.realTimePowerKw, zakladKw: null };
    const dnes = localDateKey(input.now, input.site.timezone);
    const bezi = (input.bezi ?? []).filter((z) => z.d === dnes && z.m <= nowMin && nowMin < z.k);
    const spotrebice = bezi.reduce((sum, z) => {
        const item = /** @type {MozemItem} */ (MOZEM_ITEMS.find((i) => i.id === z.id));
        return sum + (programDraw(item, deviceOf(item.device)?.powerKw ?? 0)[nowMin - z.m]?.kw ?? 0);
    }, 0);
    const zaklad = Math.min(PLAN_ZIVE.domMax, Math.max(PLAN_ZIVE.domMin, dom - spotrebice));
    return { nowMin, vyrobaKw: pv.realTimePowerKw, zakladKw: Math.round(zaklad * 1000) / 1000 };
}

/**
 * Od akej výroby slnko spotrebič utiahne: nad spotrebou domu musí ostať jeho príkon, pri aute
 * silné slnko (highKw) - nabíjačka pod ním ťahá zo siete.
 * @param {MozemItem} item @param {(typeof DEVICES)[number]} device @param {DayCtx} ctx
 */
export const sunMinKw = (item, device, ctx) => (item.runMin === null ? ctx.th.highKw : device.powerKw) + HOUSE_BASE_KW;

/**
 * Odpoveď pre spotrebič: teraz áno, neskôr dnes, lacno zo siete, iný deň, alebo nie.
 * Neskoršie slnko ešte dnes vyhrá nad lacnou sieťou - teraz by sa platilo, potom nie.
 * @param {MozemItem} item @param {DayCtx} ctx @returns {Answer}
 */
export function itemAnswer(item, ctx) {
    const device = deviceOf(item.device);
    if (!device) return { kind: 'unk' };
    const minKw = sunMinKw(item, device, ctx);
    const usable = device.weakDay || !ctx.weakToday;
    const today = usable ? todayAnswer(item, device.powerKw, minKw, ctx) : null;
    if (today) return today;
    const later = laterDay(ctx, minKw, device.weakDay);
    if (device.cheapGrid && ctx.cheap) return { kind: 'cheap', next: later.day };
    return later.day ? { kind: 'later', day: later.day, weakSkipped: later.weakSkipped || !usable } : { kind: 'none' };
}

/** Koniec posledného ťažkého úseku programu v minútach od štartu. @param {MozemItem} item */
const heatEnd = (item) => Math.max(...(item.heat ?? [[0, item.runMin ?? 0]]).map(([, to]) => to));

/**
 * Koľko energie programu pusteného o `start` pokryje strecha (0 až 1): minúta sa ráta, keď
 * výroba nad spotrebou domu pokryje celý odber programu v nej (programDraw). Po konci plánu dňa
 * už slnko nie je.
 * @param {MozemItem} item @param {number} powerKw @param {DayCtx} ctx @param {number} start
 */
export function sunShare(item, powerKw, ctx, start) {
    let sun = 0;
    let all = 0;
    programDraw(item, powerKw).forEach(({ kw }, m) => {
        all += kw;
        if (freeKw(ctx, start + m) >= kw) sun += kw;
    });
    return all > 0 ? sun / all : 1;
}

/**
 * Odpoveď z dnešného plánu: slnko stačí teraz, alebo príde ešte dnes. Inak null.
 * @param {MozemItem} item @param {number} powerKw @param {number} minKw @param {DayCtx} ctx
 * @returns {Answer | null}
 */
function todayAnswer(item, powerKw, minKw, ctx) {
    const windows = planWindows(ctx.plan, (s) => Number.isFinite(s.kw) && s.kw >= minKw);
    const cur = windows.find((w) => w.from <= ctx.nowMin && ctx.nowMin < w.to);
    if (cur) {
        if (item.runMin === null) return { kind: 'go', end: cur.to, until: cur.to, km: kmFromSun(ctx, cur.to, powerKw), share: null };
        const share = sunShare(item, powerKw, ctx, ctx.nowMin);
        // Keď by strecha nepokryla ani polovicu, „áno“ by klamalo - odpovedá iný deň alebo lacná sieť.
        if (share < MIN_SUN_SHARE) return null;
        return { kind: 'go', end: cur.to, until: cur.to - heatEnd(item), km: null, share };
    }
    const next = windows.find((w) => w.from > ctx.nowMin);
    return next ? { kind: 'wait', start: next.from } : null;
}

/** Cena behu zo siete teraz, alebo null bez ceny. @param {MozemItem} item @param {DayCtx} ctx */
export function itemCost(item, ctx) {
    const device = deviceOf(item.device);
    if (!device || ctx.price === null) return null;
    return (item.runKwh ?? device.powerKw) * ctx.price;
}

/**
 * Kontext dňa pre odpovede a texty.
 * @param {PlanInput} input @returns {DayCtx}
 */
export function dayCtx(input) {
    const { now, site, tariff, forecast } = input;
    const nowMin = localMinutes(now, site.timezone);
    const today = localDateKey(now, site.timezone);
    const band = bandAt(tariff, scheduleFor(tariff, today), nowMin);
    const days = forecast ? forecast.days : [];
    const th = powerThresholds(input.plant);
    return {
        nowMin,
        span: daylightSpan(site, today),
        plan: dayPlan(input),
        th,
        draha: band.level === 'draha',
        cheap: band.level === 'lacna',
        price: band.price,
        currency: tariff.currency,
        weakToday: !!days[0] && days[0].date === today && days[0].peakKw < th.weakPeakKw,
        later: days.map((day, index) => ({ day, index })).filter((x) => x.day.date > today),
        zive: ziveMeranie(input, nowMin),
        // Dom aj s klimatizáciou podľa predpovede dneška (dom sa učí bez nej, docs/navrhy/ucenie-klima.html).
        dom: domSKlimou(input.ucenie, days, today),
    };
}

/**
 * Kontext iného dňa predpovede (`index` vo `forecast.days`) pre plán od polnoci: plán toho dňa, slabý deň a spotreba domu
 * s klimatizáciou v ten deň (domSKlimou jeho dátumu - dom dneška má inú klímu a v sobotu by plánoval ako v pracovný deň).
 * Živé meranie patrí len dnešku, iný deň ho nevidí. `ctx` je kontext dneška (dayCtx).
 * @param {DayCtx} ctx @param {PlanInput & { forecast: import('./solar.js').Forecast }} input @param {number} index @returns {DayCtx}
 */
export function denCtx(ctx, input, index) {
    const day = input.forecast.days[index];
    return {
        ...ctx,
        nowMin: 0,
        plan: forecastDayPlan(input, index),
        weakToday: day.peakKw < ctx.th.weakPeakKw,
        zive: { nowMin: -1, vyrobaKw: null, zakladKw: null },
        dom: domSKlimou(input.ucenie, input.forecast.days, day.date),
    };
}
