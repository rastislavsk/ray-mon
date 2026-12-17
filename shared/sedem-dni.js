// Karta 7 dní (docs/navrhy/7dni-karta-tyzden.html, finálny návrh, 17. 12. 2026): nadpis podľa toho, koľko spotreby týždňa
// pokryje slnko, tlačidlo Týždeň a riadky dní s počasím, kopcom výroby po hodinách a kWh. Výrobu, okná na veľké
// spotrebiče aj zdroje berie z detailu dní (sedemDetail v shared/sedem-detail.js), súčty týždňa zo shared/sedem-tyzden.js -
// karta, týždeň aj detail dňa tak ukazujú tie isté čísla. Čisté funkcie, čas aj dáta prichádzajú v parametroch.

import { installedKw, KOPEC, SEDEM_NADPIS } from './config.js';
import { dateParts, dayNameShort, weekDayName, weekDayShort } from './format.js';
import { sedemGuessText, sedemRowText, sedemTitle, sedemWeekText, teplotyText, voiceTexts } from './messages.js';
import { sunWindows } from './mozem-jadro.js';
import { offlineLead } from './mozem-sky.js';
import { ikonaDna, slovoIkony } from './sedem-detail.js';
import { hodinyTyzdna, suctyTyzdna } from './sedem-tyzden.js';

/**
 * @typedef {import('./day-plan.js').PlanInput & { zdroj: unknown, loading: boolean,
 *   known: import('./settings.js').Known }} SedemInput
 * @typedef {SedemInput & { forecast: import('./solar.js').Forecast }} SedemData vstup s predpoveďou
 * @typedef {import('./sedem-detail.js').SedemDetail} SedemDetail
 */

/** Zaokrúhlenie na desatinu - kratší zápis, oko rozdiel nevidí. @param {number} v */
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Meno dňa v riadku: „Dnes“, „Zajtra“, potom skratka s dňom v mesiaci („So 4.“), ako
 * v predpovedi počasia. @param {string} date @param {number} index
 */
export function rowName(date, index) {
    return index < 2 ? weekDayShort(date, index) : `${dayNameShort(date)} ${dateParts(date).day}.`;
}

/**
 * Prehľad karty. `kind`: `ask` (appka nepozná polohu), `loading` (prvé načítanie), `offline`
 * (bez predpovede), `ok`. Pri známej polohe bez panelov (`known: 'poloha'`) karta počíta
 * s typickou strechou, ktorú má vo vstupe, a priznáva to (`estimate`). Bez internetu ukazuje
 * poslednú známu predpoveď, ak nejakú má (`lastKnown`).
 * @param {SedemInput} input @param {SedemDetail | null} sd detail dní tej istej predpovede, bez nej null
 * @param {{ online?: boolean, voice?: import('./messages.js').Voice }} [opts] či má telefón internet a tón hlášok
 */
export function sedemModel(input, sd, { online = true, voice = 'drzy' } = {}) {
    const SEDEM_TEXTS = voiceTexts(voice).SEDEM_TEXTS;
    const estimate = input.known === 'poloha';
    const base = {
        kind: /** @type {'ask' | 'loading' | 'offline' | 'ok'} */ ('ok'),
        estimate,
        title: SEDEM_TEXTS.weekTitle,
        week: /** @type {ReturnType<typeof tyzdenTlacidlo> | null} */ (null),
        sub: '',
        retry: false,
        ask: false,
        guess: /** @type {string | null} */ (null),
        rows: /** @type {ReturnType<typeof riadky>['rows']} */ ([]),
        hours: /** @type {ReturnType<typeof riadky>['hours']} */ ([]),
    };
    if (input.known === 'nic') return { ...base, kind: /** @type {const} */ ('ask'), ask: true };
    if (!sd || !sd.dni.length) {
        if (input.loading) return { ...base, kind: /** @type {const} */ ('loading'), sub: SEDEM_TEXTS.loading };
        return { ...base, kind: /** @type {const} */ ('offline'), sub: offlineLead(input, online, voice), retry: true };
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

/** Čo v týždni prevažuje podľa % spotreby zo slnka (SEDEM_NADPIS). @param {number} pct @returns {'siet' | 'napoly' | 'slnko'} */
export const prevahaTyzdna = (pct) => (pct < SEDEM_NADPIS.napolyOd ? 'siet' : pct <= SEDEM_NADPIS.napolyDo ? 'napoly' : 'slnko');

/**
 * Tlačidlo Týždeň: výroba, koľko pokryje slnko, poznámky a podiely pásu slnko / sieť / drahá sieť.
 * @param {ReturnType<typeof suctyTyzdna>} s @param {boolean} lastKnown @param {boolean} estimate
 */
function tyzdenTlacidlo({ kwh, spotreba, pct }, lastKnown, estimate) {
    return {
        ...sedemWeekText({ kwh, pct, lastKnown, estimate }),
        zdroje: /** @type {const} */ (['slnko', 'siet', 'draha'])
            .map((k) => ({ k, podiel: spotreba.spolu > 0 ? r1((spotreba[k] / spotreba.spolu) * 100) : 0 }))
            .filter((z) => z.podiel > 0),
    };
}

/**
 * Riadky dní: meno, teplota od až do, ikona počasia (tá istá ako v detaile dňa), kopec výroby, celé kWh a znenie pre
 * čítačku; k nim hodiny osi spoločnej pre celý týždeň (poloha v % šírky kopca). Mierka výkonu je tiež jedna.
 * @param {SedemDetail} sd @param {boolean} estimate
 */
function riadky(sd, estimate) {
    const os = hodinyTyzdna(sd);
    const maxKw = Math.max(KOPEC.minKw, ...sd.dni.flatMap((d) => d.pol.map((p) => p.vyroba)));
    const podiel = (/** @type {number} */ h) => (h - os.od) / (os.po - os.od);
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

/**
 * Kopec výroby dňa ako cesty SVG (viewBox KOPEC): celý kopec a zelené časti - okná na veľké spotrebiče (sunWindows).
 * Body sú stredy polhodín, kraje sa medzi nimi dopočítajú priamkou, takže zelená časť leží presne na obryse kopca.
 * @param {ReadonlyArray<{ vyroba: number }>} pol @param {Array<{ from: number, to: number }>} windows okná v minútach dňa
 * @param {{ od: number, po: number }} os hodiny osi @param {number} maxKw vrch mierky
 */
export function kopec(pol, windows, os, maxKw) {
    const K = KOPEC;
    const x = (/** @type {number} */ h) => r1(((h - os.od) / (os.po - os.od)) * K.w);
    const y = (/** @type {number} */ kw) => r1(K.zaklad - (kw / maxKw) * K.vyska);
    const stred = (/** @type {number} */ i) => (i + 0.5) / 2;
    const hodnota = (/** @type {number} */ h) => {
        const i = Math.max(0, Math.min(pol.length - 2, Math.floor(h * 2 - 0.5)));
        const t = Math.max(0, Math.min(1, h * 2 - 0.5 - i));
        return pol[i].vyroba + (pol[i + 1].vyroba - pol[i].vyroba) * t;
    };
    const cesta = (/** @type {number} */ od, /** @type {number} */ po) => {
        const body = pol.flatMap((p, i) => (stred(i) > od && stred(i) < po ? [`L${x(stred(i))} ${y(p.vyroba)}`] : []));
        return `M${x(od)} ${K.zaklad}V${y(hodnota(od))}${body.join('')}L${x(po)} ${y(hodnota(po))}V${K.zaklad}Z`;
    };
    const green = windows
        .map((w) => ({ od: Math.max(os.od, w.from / 60), po: Math.min(os.po, w.to / 60) }))
        .filter((w) => w.po > w.od)
        .map((w) => cesta(w.od, w.po));
    return { all: cesta(os.od, os.po), green };
}

/** @typedef {ReturnType<typeof sedemModel>} SedemModel */
