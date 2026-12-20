import { installedKw, KOPEC, SEDEM_NADPIS } from './config.js';
import { dateParts, dayNameShort, weekDayName, weekDayShort } from './format.js';
import { sedemGuessText, sedemRowText, sedemTitle, sedemWeekText, teplotyText, voiceTexts } from './messages.js';
import { sunWindows } from './mozem-jadro.js';
import { offlineLead } from './mozem-sky.js';
import { ikonaDna, slovoIkony } from './sedem-detail.js';
import { hodinyTyzdna, suctyTyzdna } from './sedem-tyzden.js';

const r1 = (v) => Math.round(v * 10) / 10;

export function rowName(date, index) {
    return index < 2 ? weekDayShort(date, index) : `${dayNameShort(date)} ${dateParts(date).day}.`;
}

export function sedemModel(input, sd, { online = true, voice = 'drzy' } = {}) {
    const SEDEM_TEXTS = voiceTexts(voice).SEDEM_TEXTS;
    const estimate = input.known === 'poloha';
    const base = {
        kind:  ('ok'),
        estimate,
        title: SEDEM_TEXTS.weekTitle,
        week:  (null),
        sub: '',
        retry: false,
        ask: false,
        guess:  (null),
        rows:  ([]),
        hours:  ([]),
    };
    if (input.known === 'nic') return { ...base, kind:  ('ask'), ask: true };
    if (!sd || !sd.dni.length) {
        if (input.loading) return { ...base, kind:  ('loading'), sub: SEDEM_TEXTS.loading };
        return { ...base, kind:  ('offline'), sub: offlineLead(input, online, voice), retry: true };
    }
    const sucty = suctyTyzdna(sd);
    return {
        ...base,
        title: sedemTitle(prevahaTyzdna(sucty.pct), voice),
        week: tyzdenTlacidlo(sucty, !online, estimate),
        guess: estimate ? sedemGuessText(installedKw(input.plant), voice) : null,
        ...riadky(sd, estimate),
    };
}

export const prevahaTyzdna = (pct) => (pct < SEDEM_NADPIS.napolyOd ? 'siet' : pct <= SEDEM_NADPIS.napolyDo ? 'napoly' : 'slnko');

function tyzdenTlacidlo({ kwh, spotreba, pct }, lastKnown, estimate) {
    return {
        ...sedemWeekText({ kwh, pct, lastKnown, estimate }),
        zdroje:  (['slnko', 'siet', 'draha'])
            .map((k) => ({ k, podiel: spotreba.spolu > 0 ? r1((spotreba[k] / spotreba.spolu) * 100) : 0 }))
            .filter((z) => z.podiel > 0),
    };
}

function riadky(sd, estimate) {
    const os = hodinyTyzdna(sd);
    const maxKw = Math.max(KOPEC.minKw, ...sd.dni.flatMap((d) => d.pol.map((p) => p.vyroba)));
    const podiel = ( h) => (h - os.od) / (os.po - os.od);
    return {
        hours: os.popisky.map((h) => ({ text: String(h), left: r1(podiel(h) * 100) })),
        rows: sd.dni.map((d, i) => {
            const { day } = d;
            const windows = sunWindows(d.plan);
            const weather = ikonaDna(day);
            const shown = rowName(day.date, i);
            const kwh = `${estimate ? '~' : ''}${Math.round(day.kwhTotal)}`;
            const temps = teplotyText(day.tempMinC, day.tempMaxC);
            return {
                index: i,
                name: shown,
                temps,
                weather,
                kwh,
                hill: { ...kopec(d.pol, windows, os, maxKw), ticks: os.popisky.map((h) => r1(podiel(h) * KOPEC.w)) },
                label: sedemRowText({ shown, temps, kwh, name: weekDayName(day.date, i), word: slovoIkony(weather), windows, estimate }),
            };
        }),
    };
}

export function kopec(pol, windows, os, maxKw) {
    const K = KOPEC;
    const x = ( h) => r1(((h - os.od) / (os.po - os.od)) * K.w);
    const y = ( kw) => r1(K.zaklad - (kw / maxKw) * K.vyska);
    const stred = ( i) => (i + 0.5) / 2;
    const hodnota = ( h) => {
        const i = Math.max(0, Math.min(pol.length - 2, Math.floor(h * 2 - 0.5)));
        const t = Math.max(0, Math.min(1, h * 2 - 0.5 - i));
        return pol[i].vyroba + (pol[i + 1].vyroba - pol[i].vyroba) * t;
    };
    const cesta = ( od,  po) => {
        const body = pol.flatMap((p, i) => (stred(i) > od && stred(i) < po ? [`L${x(stred(i))} ${y(p.vyroba)}`] : []));
        return `M${x(od)} ${K.zaklad}V${y(hodnota(od))}${body.join('')}L${x(po)} ${y(hodnota(po))}V${K.zaklad}Z`;
    };
    const green = windows
        .map((w) => ({ od: Math.max(os.od, w.from / 60), po: Math.min(os.po, w.to / 60) }))
        .filter((w) => w.po > w.od)
        .map((w) => cesta(w.od, w.po));
    return { all: cesta(os.od, os.po), green };
}

