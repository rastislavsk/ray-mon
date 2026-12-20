import { solarG } from './carbon.js';
import { CARBON, PREDPOVED_HODINY } from './config.js';
import { bestDayIndex } from './chart-model.js';
import { fmt1, fmtSum, weekDayName, weekDayShort } from './format.js';
import { akoKebyAko, DNES_BUBLINY, DNES_TEXTS, dnesBublinaTitle, hm } from './messages-core.js';
import { skyWeather } from './sky.js';
import { localDateKey, localMinutes, sunTimes } from './solar.js';
import { dnesCards, todayOf } from './teraz.js';

export const BUBLINY =  (['velke', 'strecha', 'eq', 'predpoved', 'oblacnost', 'slnko', 'lepsie']);
export function dnesBublina(kind, input, sky, d) {
    if (!d || !input.forecast || !todayOf(input)) return null;
    const karta = d.karty.find((k) => k.kind === kind) ?? null;
    const pole = {
        velke: () => velke(input, sky, d),
        strecha: () => strecha(input, sky, d),
        eq: () => eq(sky),
        predpoved: () => (karta?.kind === 'predpoved' ? predpoved(input, karta, denPasu(d)) : null),
        oblacnost: () => oblacnost(input, denPasu(d)),
        slnko: () => (karta?.kind === 'slnko' ? slnko(input, karta) : null),
        lepsie: () => lepsie(input),
    };
    return pole[kind]();
}

const denPasu = (d) => (d.faza === 'vecer' && d.tomorrow ? 1 : 0);

const teraz = (input) => localMinutes(input.now, input.site.timezone);

function velke(input, sky, d) {
    if (d.faza === 'vecer') return null;
    const nowMin = teraz(input);
    const w = sky.window;
    const okno = w ? { od: w.from, do: w.to } : null;
    const stav = !w ? 'koniec' : w.from > nowMin ? 'wait' : w.to > nowMin ? 'go' : 'koniec';
    const { rise, set } = sunTimes(input.site, localDateKey(input.now, input.site.timezone));
    const veci = (sky.plan?.rows ?? [])
        .filter((r) => r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap')
        .map((r) => ({ id: r.id, name: r.name, cas: hm(r.start), slnko: r.kind === 'sun' }));
    return {
        kind:  ('velke'),
        q: DNES_TEXTS.velke,
        title: dnesBublinaTitle({ kind: 'velke', okno, stav:  (stav) }),
        okno,
        oknoText: okno ? `${hm(okno.od)} – ${hm(okno.do)}` : '',
        nowMin,
        den: { rise, set },
        veci,
        pozn: veci.length ? DNES_BUBLINY.planDna : DNES_BUBLINY.bezVeci,
    };
}

function strecha(input, sky, d) {
    const cards = dnesCards({ ...input, previewMinutes: null });
    if (!sky.day || !cards) return null;
    const t = cards.today;
    const vecer = d.faza === 'vecer';
    const fc = t.forecastKwh ?? 0;
    const cisla = vecer
        ? [{ value: `~${fmtSum(Math.round(fc), 0)}`, label: DNES_BUBLINY.predpoved }]
        : [
              { value: fmt1(t.doneKwh), label: DNES_BUBLINY.nabehlo },
              { value: `~${fmtSum(Math.max(0, Math.round(fc - t.doneKwh)), 0)}`, label: DNES_BUBLINY.ePride },
          ];
    const namerane = input.pv ? input.pv.realCurveToday : [];
    return {
        kind:  ('strecha'),
        q: DNES_TEXTS.zoStrechy,
        title: dnesBublinaTitle({ kind: 'strecha', vecer, kwh: vecer ? (d.grade ?? sky.day.value) : sky.day.value }),
        cisla,
        predpoved: input.forecast ? input.forecast.hourlyToday.map((h) => ({ hour: h.hour, kw: h.kw })) : [],
        namerane: namerane.map((p) => ({ hour: p.hour, kw: p.kw })),
        nowMin: vecer ? null : teraz(input),
    };
}

function eq(sky) {
    if (!sky.day) return null;
    const co2 = { gridG: CARBON.gridG, solarG: solarG(), zdroj: CARBON.gridSource };
    return {
        kind:  ('eq'),
        q: DNES_TEXTS.akoKeby,
        title: dnesBublinaTitle({ kind: 'eq', kwh: sky.day.value }),
        riadky: sky.day.eq.map((e) => ({ ...e, ako: akoKebyAko(e.ikona, co2) })),
    };
}

function hodinyDna(input, i) {
    const day =  (input.forecast?.days[i]);
    const { rise, set } = sunTimes(input.site, day.date);
    const od = rise === null ? PREDPOVED_HODINY.od : Math.ceil(rise / 60);
    const po = set === null ? PREDPOVED_HODINY.do - 1 : Math.floor(set / 60);
    const krok = Math.max(1, Math.round((po - od) / 5));
    const hodiny = [];
    for (let h = od; h <= po && hodiny.length < 6; h += krok) hodiny.push(h);
    return { day, hodiny };
}

function predpoved(input, k, i) {
    const { day, hodiny } = hodinyDna(input, i);
    const body = hodiny.flatMap((hour) => {
        const h = day.hourly.find((x) => x.hour === hour);
        if (!h) return [];
        return [
            {
                hour,
                cas: `${hour}:00`,
                weather: h.cloud === null ? null : skyWeather(h.cloud),
                temp: Number.isFinite(h.temp) ? `${Math.round( (h.temp))}°` : null,
                zrazky: h.precip ? DNES_BUBLINY.zrazky[h.precip] : null,
            },
        ];
    });
    return {
        kind:  ('predpoved'),
        q: k.title,
        title: dnesBublinaTitle({ kind: 'predpoved', popis: k.popis, min: k.min, max: k.max }),
        hodiny: body,
        pozn: body.some((b) => b.zrazky) ? '' : DNES_BUBLINY.bezZrazok,
    };
}

function oblacnost(input, i) {
    const day = input.forecast?.days[i];
    if (!day || day.cloudAvgPct === null) return null;
    const { rise, set } = sunTimes(input.site, day.date);
    const od = rise === null ? PREDPOVED_HODINY.od : Math.floor(rise / 60);
    const po = set === null ? PREDPOVED_HODINY.do - 1 : Math.floor(set / 60);
    const hodiny = day.hourly.flatMap((h) => (h.hour >= od && h.hour <= po && h.cloud !== null ? [{ hour: h.hour, pct: h.cloud }] : []));
    const max = hodiny.reduce((a, h) => (!a || h.pct > a.pct ? h : a),  (null));
    return {
        kind:  ('oblacnost'),
        q: DNES_TEXTS.oblacnost,
        title: dnesBublinaTitle({ kind: 'oblacnost', priemer: day.cloudAvgPct, max }),
        hodiny,
        pozn: DNES_BUBLINY.oblacnost,
    };
}

function slnko(input, k) {
    const hourly = input.forecast ? input.forecast.hourlyToday : [];
    const stlpce = k.stlpce.map((s) => {
        const kw = hourly.find((h) => h.hour === s.hour)?.kw ?? 0;
        return { hour: s.hour, kw, text: fmt1(kw), max: s.max, preslo: s.preslo };
    });
    return {
        kind:  ('slnko'),
        q: k.title,
        title: dnesBublinaTitle({ kind: 'slnko', hodiny: k.value, kw: k.text }),
        stlpce,
        pozn: DNES_BUBLINY.slnko,
    };
}

function lepsie(input) {
    const days = input.forecast ? input.forecast.days : [];
    if (!days.length) return null;
    const b = bestDayIndex(days);
    const meno = b === 0 ? 'dnešok' : b === 1 ? 'zajtrajšok' : weekDayName(days[b].date, b).toLowerCase();
    const kwh = ( x) => `~${fmtSum(Math.round(x), 0)} kWh`;
    return {
        kind:  ('lepsie'),
        q: DNES_TEXTS.later,
        title: dnesBublinaTitle({ kind: 'lepsie', den: meno, kwh: kwh(days[b].kwhTotal) }),
        dni: days.map((d, i) => ({
            name: weekDayShort(d.date, i),
            kwh: d.kwhTotal,
            text: fmtSum(Math.round(d.kwhTotal), 0),
            max: i === b,
        })),
        pozn: DNES_BUBLINY.dni,
    };
}

