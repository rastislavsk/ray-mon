import { VYHLAD } from './config.js';
import { forecastDayPlan } from './day-plan.js';
import { weekDayName } from './format.js';
import { vyhladNoticeText } from './messages-core.js';
import { dayCtx } from './mozem-jadro.js';
import { chosen, najlepsiDen, planDna } from './plan-dna.js';
import { localDateKey } from './solar.js';

export function dniVyhladu(input, devices) {
    const list = chosen(devices);
    const { forecast } = input;
    if (!forecast || !list.length) return { dnes: false, dni: [] };
    const ctx = dayCtx(input);
    return {
        dnes: planDna(ctx, input, devices).some((r) => r.kind === 'sun'),
        dni: ctx.later.map(({ day, index }, i) => {
            const dctx = {
                ...ctx,
                nowMin: 0,
                plan: forecastDayPlan({ ...input, forecast }, index),
                weakToday: day.peakKw < ctx.th.weakPeakKw,
            };
            return {
                name: weekDayName(day.date, i + 1),
                date: day.date,
                index: i + 1,
                slnko: najlepsiDen(dctx, input.tariff.currency, list).length > 0,
            };
        }),
    };
}

export function prvyBeh(dni) {
    const i = dni.findIndex((d) => !d.slnko);
    if (i < 0) return null;
    let pocet = 0;
    while (i + pocet < dni.length && !dni[i + pocet].slnko) pocet++;
    const d = dni[i];
    return { name: d.name, date: d.date, index: d.index, pocet, pred: i > 0 ? dni[i - 1].name : null };
}

const vystraha = (dnes, b) => dnes && !!b && b.index <= Math.min(b.pocet, VYHLAD.maxDni);

export function vyhladZmena(posledny, beh, dnesKey) {
    if (!posledny || posledny.date <= dnesKey) return null;
    if (!beh) return 'zmizli';
    if (beh.date !== posledny.date) return beh.date > posledny.date ? 'neskor' : 'skor';
    if (beh.pocet !== posledny.pocet) return beh.pocet > posledny.pocet ? 'dlhsie' : 'kratsie';
    return null;
}

export function vyhladOznamenia(input, devices, posledny, voice = 'drzy') {
    const { dnes, dni } = dniVyhladu(input, devices);
    const beh = prvyBeh(dni);
    const dnesKey = localDateKey(input.now, input.site.timezone);
    const zmena = vyhladZmena(posledny, beh, dnesKey);
    const povie = zmena || vystraha(dnes, beh) ? beh : null;
    if (!zmena && !povie) return { text: null, vyhlad: posledny && posledny.date > dnesKey ? posledny : null };
    const predtym = zmena ? (dni.find((d) => d.date === posledny?.date)?.name ?? null) : null;
    return {
        text: vyhladNoticeText({ beh: povie, zmena, predtym, dnes, pracka: devices.includes('pracka') }, voice),
        vyhlad: povie && { date: povie.date, pocet: povie.pocet },
    };
}
