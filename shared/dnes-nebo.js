import { DNES_OS, HVIEZDY, MINUTES_PER_DAY } from './config.js';
import { fmt1 } from './format.js';
import { heroModel } from './hero-model.js';
import { dnesNeboText, hm, terazSourceText } from './messages-core.js';
import { daylightSpan, localDateKey, localMinutes, sunTimes } from './solar.js';
import { pocasieTeraz } from './teraz.js';

const pct = (m) => Math.round((Math.max(0, Math.min(MINUTES_PER_DAY, m)) / MINUTES_PER_DAY) * 1000) / 10;

export function dnesNeboModel(input, cas, voice = 'drzy') {
    if (input.known === 'nic' || !input.forecast) return null;
    const chvila = { ...input, previewMinutes: cas };
    const hero = heroModel(chvila, voice);
    const druh = cas === null ? 'teraz' : hero.source === 'measured' ? 'namerane' : 'predpoved';
    const cislo = Number.isFinite(hero.power) ? fmt1(hero.power) : '–';
    const kw = input.known === 'poloha' && Number.isFinite(hero.power) ? `~${cislo}` : cislo;
    const zdroj = druh === 'teraz' && hero.source && hero.source !== 'live' ? terazSourceText(hero.source) : '';
    const d = denSvetla(input);
    return {
        kw,
        druh,
        ...dnesNeboText({ druh, min: hero.minutes, zdroj, kw: cislo }),
        pocasie: pocasieTeraz(chvila, HVIEZDY.dnes),
        slnko: slnkoNaDrahe(d.svetlo, hero.minutes),
        os: {
            min: hero.minutes,
            bezec: pct(hero.minutes),
            teraz: pct(localMinutes(input.now, input.site.timezone)),
            zvolene: cas !== null,
            den: { od: pct(d.svetlo.from), do: pct(d.svetlo.to) },
            vychod: d.vychod,
            zapad: d.zapad,
        },
    };
}

function slnkoNaDrahe(svetlo, t) {
    const f = (t - svetlo.from) / (svetlo.to - svetlo.from);
    if (f < 0 || f > 1) return null;
    return { f: Math.round(f * 1000) / 1000, h: Math.round(Math.sin(Math.PI * f) * 1000) / 1000 };
}

function denSvetla({ now, site }) {
    const den = localDateKey(now, site.timezone);
    const { rise, set } = sunTimes(site, den);
    if (rise === null || set === null || set <= rise) return { svetlo: daylightSpan(site, den), vychod: '', zapad: '' };
    return { svetlo: { from: rise, to: set }, vychod: hm(rise), zapad: hm(set) };
}

export function dnesOsMinuta(rel, nowMin) {
    const krok = DNES_OS.krokMin;
    const min = Math.min(MINUTES_PER_DAY - krok, Math.round((Math.max(0, Math.min(1, rel)) * MINUTES_PER_DAY) / krok) * krok);
    return Math.abs(min - nowMin) <= DNES_OS.prilepMin ? null : min;
}

