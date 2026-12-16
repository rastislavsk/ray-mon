// Karta 7 dní (shared/sedem-dni.js)
// (weekStatsModel, weekListModel, dayDetailMessage, weekMessage) a okno z plánu dňa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestDayIndex, weekListModel, weekStatsModel } from '../shared/chart-model.js';
import { installedKw, PLANT, powerThresholds, SITE, TARIFF } from '../shared/config.js';
import { dayHourTiers, dayPlan, forecastDayPlan } from '../shared/day-plan.js';
import { kwpRoughText } from '../shared/format.js';
import {
    SEDEM_TEXTS,
    sedemBarsText,
    sedemGuessText,
    sedemHeatText,
    sedemRowText,
    sedemSumText,
    sedemTitle,
    sedemWindowsText,
    weekMessage,
} from '../shared/messages.js';
import { planWindows } from '../shared/mozem-jadro.js';
import { dayWeather, rowName, sedemModel, sedemWeekModel, sunWindows, WEEK_HEAT, windowBand } from '../shared/sedem-dni.js';
import { typicalSettings } from '../shared/settings.js';
import { FIXED_NOW, fixtureData, pvAt } from './helpers.js';

const { forecast } = fixtureData();
/** @type {import('../shared/sedem-dni.js').SedemData} */
const input = {
    now: FIXED_NOW,
    site: SITE,
    plant: PLANT,
    tariff: TARIFF,
    zdroj: { sposob: 'huawei-kiosk', pecat: 'v1.test-pecat-0123456789', nazov: '' },
    loading: false,
    known: 'elektraren',
    pv: pvAt(FIXED_NOW),
    forecast,
};
const m = (/** @type {number} */ h, /** @type {number} */ min = 0) => h * 60 + min;

test('rowName: Dnes, Zajtra, potom skratka dňa s dňom v mesiaci', () => {
    assert.deepEqual(
        forecast.days.map((d, i) => rowName(d.date, i)),
        ['Dnes', 'Zajtra', 'Po 7.', 'Ut 8.', 'St 9.', 'Št 10.', 'Pi 11.'],
    );
});

test('dayWeather: stav z oblačnosti tou istou hranicou ako obloha, bez oblačnosti nič', () => {
    assert.equal(dayWeather({ cloudAvgPct: 12 }), 'jasno');
    assert.equal(dayWeather({ cloudAvgPct: 30 }), 'polojasno');
    assert.equal(dayWeather({ cloudAvgPct: 69 }), 'polojasno');
    assert.equal(dayWeather({ cloudAvgPct: 70 }), 'zamracene');
    assert.equal(dayWeather({ cloudAvgPct: null }), null);
    // Vo fixtures sú všetky tri stavy.
    assert.deepEqual([...new Set(forecast.days.map(dayWeather))].sort(), ['jasno', 'polojasno', 'zamracene']);
});

test('windowBand: poloha okna v páse cez produkčné okno 5-21 h, orezanie, prázdny pás bez okna', () => {
    assert.deepEqual(windowBand([{ from: m(9), to: m(17) }]), [{ left: 25, width: 50 }]);
    assert.deepEqual(windowBand([{ from: m(4), to: m(6) }]), [{ left: 0, width: 6.3 }]);
    assert.deepEqual(windowBand([{ from: m(22), to: m(23) }]), []);
    assert.deepEqual(windowBand([]), []);
    assert.equal(
        windowBand([
            { from: m(8), to: m(10) },
            { from: m(11), to: m(15) },
        ]).length,
        2,
    );
});

test('forecastDayPlan: dnešok je presne dayPlan, iný deň z predpovede toho dňa a jeho pásma tarify', () => {
    assert.deepEqual(forecastDayPlan(input, 0), dayPlan(input));
    const plan = forecastDayPlan(input, 3);
    assert.equal(plan.length, 96);
    const day = forecast.days[3];
    // Výkon v strede štvrťhodiny z predpovede toho dňa; zelená presne tam, kde je nad hranicou.
    const noon = plan[m(12) / 15];
    assert.ok(Math.abs(noon.kw - (day.hourly[12].kw * 0.875 + day.hourly[13].kw * 0.125)) < 1e-9);
    const th = powerThresholds(PLANT);
    assert.ok(plan.every((s) => (s.tier === 'green') === s.kw >= th.lowKw));
    assert.equal(plan[m(2) / 15].night, true);
    assert.equal(plan[m(13) / 15].night, false);
    // Hodinová farba (dayHourTiers) sedí s plánom v celú hodinu.
    const tiers = dayHourTiers(day, TARIFF, PLANT);
    assert.equal(tiers[12] === 'green', plan[m(12) / 15].tier === 'green');
});

test('bestDayIndex: najviac kWh, pri zhode skorší', () => {
    assert.equal(bestDayIndex(forecast.days), 5);
    assert.equal(bestDayIndex([{ kwhTotal: 3 }, { kwhTotal: 5 }, { kwhTotal: 5 }]), 1);
    assert.equal(weekStatsModel(forecast.days, null, false).best.kwh, forecast.days[5].kwhTotal);
});

test('sedemModel: nadpis s najlepším dňom, súčet, 7 riadkov s kWh a oknom z plánu', () => {
    const s = sedemModel(input);
    assert.equal(s.kind, 'ok');
    assert.equal(s.title, 'Veľké pranie? Štvrtok.');
    const stats = weekStatsModel(forecast.days, input.pv, forecast.tomorrowSunny);
    assert.equal(s.sum, `Spolu 7 dní asi ${Math.round(stats.totalKwh)} kWh`);
    assert.equal(s.guess, null);
    const list = weekListModel(forecast.days, -1);
    assert.deepEqual(
        s.rows.map((r) => r.kwh),
        list.map((r) => `${r.kwh} kWh`),
    );
    assert.deepEqual(
        s.rows.map((r) => r.best),
        [false, false, false, false, false, true, false],
    );
    // Okno v riadku Dnes je zelený úsek plánu dňa - ten istý ako na kartách Môžem? a Teraz.
    const today = planWindows(dayPlan(input), (x) => x.tier === 'green');
    assert.deepEqual(s.rows[0].band, windowBand(today));
    assert.equal(
        s.rows[5].label,
        `${s.rows[5].name}, 63 kWh, Štvrtok, jasno, ${sedemWindowsText(sunWindows(forecastDayPlan(input, 5)))}, najlepší deň`,
    );
    assert.equal(s.rows[2].weather, 'zamracene');
});

test('sedemModel: najlepší je dnešok - „Dnes.“; bez okna celý týždeň nadpis to povie', () => {
    const days = forecast.days.map((d, i) => (i === 0 ? { ...d, kwhTotal: 99 } : d));
    assert.equal(sedemModel({ ...input, forecast: { ...forecast, days } }).title, 'Veľké pranie? Dnes.');
    const cloudy = { ...forecast, hourlyToday: forecast.hourlyToday.map((p) => ({ ...p, kw: 0.5 })) };
    cloudy.days = forecast.days.map((d) => ({ ...d, hourly: d.hourly.map((p) => ({ ...p, kw: Math.min(p.kw, 1) })) }));
    const s = sedemModel({ ...input, pv: null, forecast: cloudy });
    assert.equal(s.title, 'Veľké pranie? Tento týždeň slnko nestačí.');
    assert.ok(s.rows.every((r) => r.band.length === 0 && r.label.includes('bez okna')));
});

test('sedemModel: bez polohy výzva, načítavanie pokojne, bez dát príčina a Skúsiť znova', () => {
    const ask = sedemModel({ ...input, known: 'nic' });
    assert.equal(ask.kind, 'ask');
    assert.equal(ask.ask, true);
    assert.equal(ask.rows.length, 0);
    const loading = sedemModel({ ...input, forecast: null, loading: true });
    assert.equal(loading.kind, 'loading');
    assert.equal(loading.sub, SEDEM_TEXTS.loading);
    assert.equal(loading.retry, false);
    const offline = sedemModel({ ...input, forecast: null, pv: null }, { online: false });
    assert.equal(offline.kind, 'offline');
    assert.equal(offline.retry, true);
    assert.match(offline.sub, /^Nie je internet/);
    assert.equal(offline.rows.length, 0, 'žiadne vymyslené čísla');
    assert.equal(offline.sum, '');
});

test('sedemModel: bez internetu s predpoveďou je to posledná známa predpoveď', () => {
    const s = sedemModel(input, { online: false });
    assert.equal(s.kind, 'ok');
    assert.match(s.sum, / · posledná známa predpoveď$/);
});

test('sedemModel: poloha bez panelov - typická strecha, odhad v riadkoch a výzva', () => {
    const typical = typicalSettings(SITE);
    const f = fixtureData(FIXED_NOW).forecast;
    const s = sedemModel({ ...input, ...typical, known: 'poloha', pv: null, forecast: f });
    assert.equal(s.estimate, true);
    assert.match(s.sum, / · typická strecha$/);
    assert.equal(s.guess, sedemGuessText(installedKw(typical.plant)));
    assert.match(/** @type {string} */ (s.guess), /typickú strechu asi 5 kWp\.$/);
    assert.ok(s.rows.every((r) => r.kwh.startsWith('~') && r.label.endsWith('odhad pre typickú strechu')));
});

test('sedemWeekModel: čísla zo súhrnu, 7 stĺpcov, mapa 7 × hodiny, hláška weekMessage', () => {
    const w = sedemWeekModel(input);
    const stats = weekStatsModel(forecast.days, input.pv, forecast.tomorrowSunny);
    assert.equal(w.range, '5.9. – 11.9.');
    assert.deepEqual(w.nums, [
        { value: String(Math.round(stats.totalKwh)), label: 'kWh spolu' },
        { value: '46,7', label: 'kWh na deň' },
        { value: stats.best.label, label: 'najlepší deň' },
    ]);
    assert.equal(w.bars.length, 7);
    assert.deepEqual(
        w.bars.filter((b) => b.best).map((b) => b.name),
        ['Št'],
    );
    const top = w.bars.find((b) => b.best);
    assert.ok(top && w.bars.every((b) => b.h <= top.h));
    assert.equal(w.heat.cells.length, 7 * 17);
    assert.equal(w.heat.h, WEEK_HEAT.top + 7 * (WEEK_HEAT.rowH + WEEK_HEAT.gap));
    // Zelené políčko = hodina, keď slnko stačí (dayHourTiers).
    const tiers = dayHourTiers(forecast.days[0], TARIFF, PLANT);
    assert.equal(w.heat.cells[12 - 5].sun, tiers[12] === 'green');
    assert.equal(w.heat.cells[0].sun, false);
    assert.deepEqual(w.message, weekMessage(forecast.days));
    assert.match(w.barsText, /^Výroba po dňoch: Dnes 61 kWh, .* Najlepší deň: štvrtok\.$/);
    assert.match(w.heatText, /^Hodiny, keď slnko stačí na veľké spotrebiče: Dnes od 8 do 18 h, /);
    assert.equal(sedemWeekModel({ ...input, known: 'poloha' }).range, '5.9. – 11.9. · typická strecha');
});

test('texty karty 7 dní', () => {
    assert.equal(sedemTitle('Sobota'), 'Veľké pranie? Sobota.');
    assert.equal(sedemTitle(null), 'Veľké pranie? Tento týždeň slnko nestačí.');
    assert.equal(
        sedemSumText({ totalKwh: 1213.6, lastKnown: true, estimate: true }),
        'Spolu 7 dní asi 1 214 kWh · posledná známa predpoveď · typická strecha',
    );
    assert.equal(
        sedemGuessText(4.8),
        `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od tvojich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(4.8)}.`,
    );
    assert.equal(sedemWindowsText([]), 'bez okna');
    assert.equal(
        sedemWindowsText([
            { from: m(10, 15), to: m(12) },
            { from: m(13), to: m(24) },
        ]),
        'okno 10:15 až 12:00 a 13:00 až 24:00',
    );
    assert.equal(
        sedemRowText({
            shown: 'So 5.',
            name: 'Sobota',
            word: 'polojasno',
            kwh: 36,
            windows: [{ from: m(10, 15), to: m(14, 30) }],
            best: false,
            estimate: false,
        }),
        'So 5., 36 kWh, Sobota, polojasno, okno 10:15 až 14:30',
    );
    assert.equal(
        sedemRowText({ shown: 'Dnes', name: 'Dnes', word: null, kwh: 3, windows: [], best: true, estimate: true }),
        'Dnes, 3 kWh, bez okna, najlepší deň, odhad pre typickú strechu',
    );
    assert.equal(
        sedemBarsText(
            [
                { name: 'Dnes', kwh: 5 },
                { name: 'Zajtra', kwh: 7 },
            ],
            'Zajtra',
        ),
        'Výroba po dňoch: Dnes 5 kWh, Zajtra 7 kWh. Najlepší deň: zajtra.',
    );
    assert.equal(
        sedemHeatText([
            { name: 'Dnes', hours: [9, 10, 11] },
            { name: 'Zajtra', hours: [] },
        ]),
        'Hodiny, keď slnko stačí na veľké spotrebiče: Dnes od 9 do 12 h, Zajtra vôbec.',
    );
});
