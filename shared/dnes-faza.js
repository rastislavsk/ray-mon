import { HOUR_RANGE } from './chart-model.js';
import { PLAN_DNA, PREDPOVED_HODINY } from './config.js';
import { DEN_TRIEDY, denTriedaDna, denTriedaVeci, silnyDen } from './den-trieda.js';
import { weekDayName } from './format.js';
import {
    DEN_NAZVY,
    DEN_STUPNICA,
    denVysvetlenieText,
    DNES_TEXTS,
    dnesCountText,
    dnesGradeText,
    dnesLepsieText,
    CASTI_DNA,
    dnesNabehloText,
    dnesPlanText,
    dnesPopisText,
    dnesSlnkoText,
    dnesZajtraText,
    MOZEM_ITEM_TEXTS,
    stupne,
} from './messages-core.js';
import { skyWeather } from './sky.js';
import { localDateKey, localMinutes, sunTimes } from './solar.js';
import { dnesCards, todayOf } from './teraz.js';

export function dnesFaza(input, den, window, { voice = 'drzy', devices = PLAN_DNA.devices } = {}) {
    const cards = den && dnesCards({ ...input, previewMinutes: null }, voice);
    if (!den || !cards) return null;
    const lepsie = lepsieOf(input, den.cls, devices, cards.wait);
    const predpoved = predpovedOf(input, 0);
    const oblacnost = oblacnostOf(input, 0);
    const slnko = slnkoOf(input);
    const pas = (k) => k.flatMap((x) => (x ? [x] : []));
    const base = {
        faza: den.faza,
        chip: DEN_NAZVY[den.cls],
        kick: '',
         count: null,
         grade: null,
         nabehlo: null,
        line: '',
         karty: pas([predpoved, oblacnost, slnko, lepsie]),
         tomorrow: null,
    };
    if (den.faza === 'rano') return { ...base, line: dnesPlanText(window) };
    if (den.faza === 'den') {
        const d = cezDen(input, window, cards.today);
        return { ...base, count: d.count, line: d.line, nabehlo: d.nabehlo };
    }
    const t = cards.today;
    const grade = dnesGradeText(t.doneKwh, t.forecastKwh);
    const tomorrow = tomorrowOf(input, devices, voice);
    return {
        ...base,
        chip: '',
        kick: DNES_TEXTS.grade,
        grade: grade.value,
        line: grade.line,
        karty: tomorrow ? pas([predpovedOf(input, 1), oblacnostOf(input, 1)]) : [lepsie],
        tomorrow,
    };
}

function cezDen(input, window, t) {
    const nowMin = localMinutes(input.now, input.site.timezone);
    const kind = !window ? null : window.from > nowMin ? 'wait' : window.to > nowMin ? 'go' : null;
    const nabehlo = t.forecastKwh === null ? null : { text: dnesNabehloText(t), pct: t.pct };
    return {
        count: window && kind ? dnesCountText(kind, window, kind === 'go' ? window.to - nowMin : window.from - nowMin) : null,
        nabehlo,
        line: kind ? '' : t.window,
    };
}

function lepsieOf(input, cls, devices, wait) {
    const days = input.forecast ? input.forecast.days : [];
    const data = input.forecast ? { ...input, forecast: input.forecast } : null;
    const i = data ? days.findIndex((_, k) => k > 0 && silnyDen(denTriedaDna(data, k, devices))) : -1;
    const next = i > 0 ? { name: weekDayName(days[i].date, i), kwh: days[i].kwhTotal } : null;
    return { kind: 'lepsie', title: DNES_TEXTS.later, ...dnesLepsieText({ wait, todayStrong: !!todayOf(input) && silnyDen(cls), next }) };
}

function denneHodiny(input) {
    if (!todayOf(input) || !input.forecast) return [];
    const { rise, set } = sunTimes(input.site, localDateKey(input.now, input.site.timezone));
    const from = rise === null ? HOUR_RANGE.min : Math.floor(rise / 60);
    const to = set === null ? HOUR_RANGE.max - 1 : Math.floor(set / 60);
    const nowMin = localMinutes(input.now, input.site.timezone);
    return input.forecast.hourlyToday
        .filter((h) => h.hour >= from && h.hour <= to)
        .map((h) => ({ ...h, preslo: (h.hour + 1) * 60 <= nowMin }));
}

function predpovedOf(input, i) {
    const day = todayOf(input) && input.forecast ? input.forecast.days[i] : null;
    if (!day || day.tempMinC === null || day.tempMaxC === null) return null;
    const weather = day.cloudAvgPct === null ? null : skyWeather(day.cloudAvgPct);
    const mokre = day.hourly.filter((h) => h.precip && h.hour >= PREDPOVED_HODINY.od && h.hour < PREDPOVED_HODINY.do);
    const sneh = mokre.filter((h) => h.precip === 'sneh').length;
    const cast = ( hour) => CASTI_DNA.filter((c) => c.od <= hour).at(-1)?.slovo ?? '';
    const casti = new Set(mokre.map((h) => cast(h.hour)));
    const zrazky = mokre.length
        ? {
              druh:  (sneh * 2 > mokre.length ? 'sneh' : 'dazd'),
              cast: casti.size === 1 ? [...casti][0] : null,
          }
        : null;
    return {
        kind: 'predpoved',
        title: i === 0 ? DNES_TEXTS.predpoved : DNES_TEXTS.predpovedZajtra,
        popis: dnesPopisText({ weather, zrazky }),
        weather,
        min: stupne(day.tempMinC),
        max: stupne(day.tempMaxC),
    };
}

function oblacnostOf(input, i) {
    const pct = todayOf(input) && input.forecast ? (input.forecast.days[i]?.cloudAvgPct ?? null) : null;
    return pct === null ? null : { kind: 'oblacnost', title: DNES_TEXTS.oblacnost, value: `${pct} %`, pct };
}

function slnkoOf(input) {
    const hodiny = denneHodiny(input);
    const top = hodiny.reduce((a, h) => (h.kw > a.kw ? h : a), { hour: -1, kw: 0 });
    if (top.hour < 0) return null;
    const stlpce = hodiny.map((h) => ({
        hour: h.hour,
        pct: Math.round((100 * h.kw) / top.kw),
        max: h.hour === top.hour,
        preslo: h.preslo,
    }));
    return { kind: 'slnko', title: DNES_TEXTS.slnko, ...dnesSlnkoText({ from: top.hour * 60, kw: top.kw }), stlpce };
}

function tomorrowOf(input, devices, voice) {
    const next = todayOf(input) && input.forecast ? input.forecast.days[1] : null;
    if (!next || !input.forecast) return null;
    const data = { ...input, forecast: input.forecast };
    const cls = denTriedaDna(data, 1, devices);
    return { cls, ...dnesZajtraText({ cls, kwh: next.kwhTotal }, voice) };
}

export function denVysvetlenie(input, kedy, { voice = 'drzy', devices = PLAN_DNA.devices } = {}) {
    if (kedy === 'zajtra' && !(todayOf(input) && input.forecast?.days[1])) return null;
    const { cls, veci } = denTriedaVeci(input, devices, kedy === 'dnes' ? null : 1);
    return {
        cls,
        chip: kedy === 'dnes' ? DEN_NAZVY[cls] : `zajtra ${DEN_NAZVY[cls]}`,
        ...denVysvetlenieText(cls, kedy, voice),
        veci: veci.map((v) => ({ ...v, name: MOZEM_ITEM_TEXTS[v.id]?.name ?? v.id })),
        stupnicaTitle: DNES_TEXTS.stupnica,
        stupnica: DEN_TRIEDY.map((c) => ({ cls: c, ...DEN_STUPNICA[c], on: c === cls })).reverse(),
    };
}

const dnesText = (sky, d) => (!sky.day ? sky.lead : d?.faza === 'vecer' ? (d.grade ?? '') : '');

export function dnesKarty(sky, d) {
    const dnes = {
        kind: 'dnes',
        title: d?.kick || DNES_TEXTS.dnes,
        chip: d?.chip ?? '',
        cls: sky.den ? sky.den.cls : null,
        word: sky.word,
        text: dnesText(sky, d),
    };
    if (!d) return sky.word ? [dnes] : [];
    const vecer = d.faza === 'vecer';
    return [dnes, vecer ? null : velkeOf(d), zajtraOf(d.tomorrow), ...strechaOf(sky.day, d), ...d.karty].flatMap((k) => (k ? [k] : []));
}

function strechaOf(day, d) {
    if (!day) return [];
    return [
        {
            kind: 'strecha',
            title: day.label,
            value: d.grade ?? day.value,
            text: d.faza === 'vecer' ? d.line : (d.nabehlo?.text ?? DNES_TEXTS.celyDen),
            pct: d.nabehlo?.pct ?? null,
        },
        { kind: 'eq', title: DNES_TEXTS.akoKeby, eq: day.eq },
    ];
}

function velkeOf(d) {
    if (d.count) return { kind: 'velke', title: DNES_TEXTS.velke, value: d.count.value, text: d.count.text };
    return d.line ? { kind: 'velke', title: DNES_TEXTS.velke, value: '', text: d.line } : null;
}

function zajtraOf(t) {
    return t ? { kind: 'zajtra', title: t.kick, chip: t.chip, cls: t.cls, word: t.word, text: t.text } : null;
}

