// Karta 7 dní (shared/sedem-dni.js) a detail týždňa (shared/sedem-tyzden.js) podľa docs/navrhy/7dni-karta-tyzden.html:
// nadpis podľa podielu slnka, tlačidlo Týždeň, kopce výroby so zelenými oknami, mapa hodín. Čísla karty, týždňa a detailu
// dňa musia sedieť.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestDayIndex } from '../shared/chart-model.js';
import { installedKw, KOPEC, MAPA_TYZDNA, PLANT, powerThresholds, SITE, TARIFF } from '../shared/config.js';
import { dayPlan, forecastDayPlan } from '../shared/day-plan.js';
import { kwpRoughText } from '../shared/format.js';
import {
    mapaOdcitanie,
    mapaPopis,
    SEDEM_TEXTS,
    sedemGuessText,
    sedemRowText,
    sedemTitle,
    sedemWeekText,
    sedemWindowsText,
    teplotyText,
    tyzdenVeta,
} from '../shared/messages.js';
import { sunWindows } from '../shared/mozem-jadro.js';
import { detailDna, ikonaDna, sedemDetail } from '../shared/sedem-detail.js';
import { kopec, prevahaTyzdna, rowName, sedemModel } from '../shared/sedem-dni.js';
import { celeCasti, farbaHodiny, hodinyTyzdna, odcitanieMapy, suctyTyzdna, tyzdenModel, vyrobaHodiny } from '../shared/sedem-tyzden.js';
import { typicalSettings } from '../shared/settings.js';
import { FIXED_NOW, fixtureData, pvAt } from './helpers.js';

const VECI = ['pracka', 'umyvacka', 'susicka', 'bojler', 'auto'];
const { forecast } = fixtureData();
/** @type {import('../shared/sedem-detail.js').DetailInput} */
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
    doma: VECI,
};
const sd = sedemDetail(input, VECI);
const m = (/** @type {number} */ h, /** @type {number} */ min = 0) => h * 60 + min;
const suma = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
/** Predpoveď so slnkom stiahnutým na `k`. @param {number} k */
const slabsia = (k) => ({
    ...forecast,
    hourlyToday: forecast.hourlyToday.map((p) => ({ ...p, kw: p.kw * k })),
    days: forecast.days.map((d) => ({ ...d, kwhTotal: d.kwhTotal * k, hourly: d.hourly.map((p) => ({ ...p, kw: p.kw * k })) })),
});

test('rowName: Dnes, Zajtra, potom skratka dňa s dňom v mesiaci', () => {
    assert.deepEqual(
        forecast.days.map((d, i) => rowName(d.date, i)),
        ['Dnes', 'Zajtra', 'Po 7.', 'Ut 8.', 'St 9.', 'Št 10.', 'Pi 11.'],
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
});

test('bestDayIndex: najviac kWh, pri zhode skorší', () => {
    assert.equal(bestDayIndex(forecast.days), 5);
    assert.equal(bestDayIndex([{ kwhTotal: 3 }, { kwhTotal: 5 }, { kwhTotal: 5 }]), 1);
});

test('nadpis: pod 40 % ťahá sieť, 40 až 60 % napoly, nad 60 % slnko, v oboch tónoch', () => {
    assert.deepEqual([0, 39, 40, 60, 61, 100].map(prevahaTyzdna), ['siet', 'siet', 'napoly', 'napoly', 'slnko', 'slnko']);
    assert.equal(sedemTitle('siet'), 'Sieť ťahá, slnko pomáha.');
    assert.equal(sedemTitle('napoly'), 'Slnko a sieť napoly.');
    assert.equal(sedemTitle('slnko'), 'Slnko ťahá, sieť pomáha.');
    assert.equal(sedemTitle('siet', 'slusny'), 'Viac zo siete ako zo slnka.');
    assert.equal(sedemTitle('napoly', 'slusny'), 'Slnko a sieť napoly.');
    assert.equal(sedemTitle('slnko', 'slusny'), 'Viac zo slnka ako zo siete.');
    // Ten istý týždeň so zlomkom slnka.
    assert.equal(sedemModel(input, sd).title, 'Slnko ťahá, sieť pomáha.');
    const zima = { ...input, pv: null, forecast: slabsia(0.1) };
    assert.equal(sedemModel(zima, sedemDetail(zima, VECI)).title, 'Sieť ťahá, slnko pomáha.');
});

test('karta: súčet týždňa je súčet riadkov, percento a zdroje sú z detailu dní', () => {
    const s = sedemModel(input, sd);
    assert.equal(s.kind, 'ok');
    assert.equal(s.guess, null);
    assert.equal(s.rows.length, 7);
    const spolu = suma(s.rows.map((r) => Number(r.kwh)));
    assert.equal(s.week?.kwh, `Týždeň ${spolu} kWh`);
    const pct = Math.round((suma(sd.dni.map((d) => d.spotreba.slnko)) / suma(sd.dni.map((d) => d.spotreba.spolu))) * 100);
    assert.equal(s.week?.text, ` · slnko pokryje ${pct}\u00a0%`);
    assert.ok(Math.abs(suma((s.week?.zdroje ?? []).map((z) => z.podiel)) - 100) < 0.3);
    // Riadok má ikonu detailu dňa aj s dažďom a teplotu; čítačke začína tým, čo je vidno.
    s.rows.forEach((r, i) => assert.equal(r.weather, ikonaDna(forecast.days[i])));
    assert.equal(s.rows[2].weather, 'dazd');
    assert.equal(s.rows[0].temps, teplotyText(forecast.days[0].tempMinC, forecast.days[0].tempMaxC));
    const r = s.rows[5];
    assert.equal(r.label, `${r.name}, ${r.temps}, 63 kWh, Štvrtok, jasno, ${sedemWindowsText(sunWindows(forecastDayPlan(input, 5)))}`);
});

test('kopce: jedna mierka a os pre týždeň, zelená časť je okno na veľké spotrebiče, bez okna žiadna', () => {
    const s = sedemModel(input, sd);
    const os = hodinyTyzdna(sd);
    assert.deepEqual(
        s.hours.map((h) => h.text),
        os.popisky.map(String),
    );
    assert.ok(s.hours.every((h) => h.left > 0 && h.left < 100));
    /** Najvyšší bod kopca (najmenšie y). @param {string} d */
    const vrch = (d) => Math.min(...[...d.matchAll(/L[\d.]+ ([\d.]+)/g)].map((x) => Number(x[1])));
    const vrchy = s.rows.map((r) => vrch(r.hill.all));
    assert.equal(Math.min(...vrchy), KOPEC.zaklad - KOPEC.vyska, 'najsilnejší deň siaha po vrch');
    const maxima = sd.dni.map((d) => Math.max(...d.pol.map((p) => p.vyroba)));
    assert.equal(vrchy.indexOf(Math.min(...vrchy)), maxima.indexOf(Math.max(...maxima)));
    s.rows.forEach((r, i) => assert.equal(r.hill.green.length, sunWindows(forecastDayPlan(input, i)).length));

    // Dve okná za deň, orezané na os; výška na kraji okna leží na obryse.
    const pol = Array.from({ length: 48 }, (_, i) => ({ vyroba: i >= 16 && i < 32 ? 4 : 0 }));
    const k = kopec(
        pol,
        [
            { from: m(4), to: m(9) },
            { from: m(12), to: m(13) },
            { from: m(20), to: m(21) },
        ],
        { od: 6, po: 18 },
        4,
    );
    assert.equal(k.green.length, 2);
    assert.ok(k.green[0].startsWith(`M0 ${KOPEC.zaklad}V${KOPEC.zaklad}`));
    assert.ok(k.green[1].startsWith(`M${KOPEC.w / 2} ${KOPEC.zaklad}V${KOPEC.zaklad - KOPEC.vyska}`));

    const tma = { ...input, pv: null, forecast: slabsia(0.02) };
    const t = sedemModel(tma, sedemDetail(tma, VECI));
    assert.ok(t.rows.every((r) => r.hill.green.length === 0 && r.label.endsWith('na veľké spotrebiče slnko nestačí')));
});

test('hodiny týždňa: od prvej po poslednú hodinu s výrobou, popisky po 3 či 4 hodinách, bez výroby náhradné', () => {
    /** @param {number} od @param {number} po */
    const tyzden = (od, po) =>
        /** @type {import('../shared/sedem-detail.js').SedemDetail} */ (
            /** @type {unknown} */ ({
                dni: [{ pol: Array.from({ length: 48 }, (_, i) => ({ vyroba: i >= od * 2 && i < po * 2 ? 1 : 0 })) }],
            })
        );
    assert.deepEqual(hodinyTyzdna(tyzden(7, 17)), { od: 7, po: 17, popisky: [9, 12, 15] });
    assert.deepEqual(hodinyTyzdna(tyzden(5, 21)), { od: 5, po: 21, popisky: [8, 12, 16, 20] });
    assert.deepEqual(hodinyTyzdna(tyzden(0, 0)), { od: 8, po: 16, popisky: [9, 12, 15] });
});

test('stavy karty: bez polohy výzva, načítavanie pokojne, bez dát príčina a Skúsiť znova', () => {
    const ask = sedemModel({ ...input, known: 'nic' }, null);
    assert.equal(ask.kind, 'ask');
    assert.equal(ask.ask, true);
    assert.equal(ask.rows.length, 0);
    const loading = sedemModel({ ...input, forecast: null, loading: true }, null);
    assert.equal(loading.kind, 'loading');
    assert.equal(loading.title, 'Týždeň');
    assert.equal(loading.sub, SEDEM_TEXTS.loading);
    assert.equal(loading.retry, false);
    const offline = sedemModel({ ...input, forecast: null, pv: null }, null, { online: false });
    assert.equal(offline.kind, 'offline');
    assert.equal(offline.retry, true);
    assert.match(offline.sub, /^Nie je internet/);
    assert.equal(offline.rows.length, 0, 'žiadne vymyslené čísla');
    assert.equal(offline.week, null);
});

test('bez internetu s predpoveďou je to posledná známa predpoveď', () => {
    const s = sedemModel(input, sd, { online: false });
    assert.equal(s.kind, 'ok');
    assert.match(s.week?.text ?? '', / · posledná známa predpoveď$/);
});

test('poloha bez panelov: typická strecha, odhad v riadkoch, v týždni a výzva', () => {
    const typical = typicalSettings(SITE);
    const i = { ...input, ...typical, known: /** @type {const} */ ('poloha'), pv: null };
    const odhad = sedemDetail(i, VECI);
    const s = sedemModel(i, odhad);
    assert.equal(s.estimate, true);
    assert.match(s.week?.text ?? '', / · typická strecha$/);
    assert.match(s.week?.kwh ?? '', /^Týždeň ~\d+ kWh$/);
    assert.equal(s.guess, sedemGuessText(installedKw(typical.plant)));
    assert.ok(s.rows.every((r) => r.kwh.startsWith('~') && r.label.endsWith('odhad pre typickú strechu')));
    const w = tyzdenModel(i, odhad);
    assert.equal(w.odhad, true);
    assert.equal(w.rozsah, '5.9. – 11.9. · typická strecha');
});

test('týždeň: výroba a percento ako na karte, zdroje aj Čo koľko minie dajú presne spotrebu', () => {
    const w = tyzdenModel(input, sd);
    const { kwh, pct } = suctyTyzdna(sd);
    assert.equal(w.rozsah, '5.9. – 11.9.');
    assert.equal(w.velke, String(kwh));
    assert.ok(sedemModel(input, sd).week?.text.includes(`${pct}\u00a0%`));
    const spolu = Number(w.spotreba.spolu);
    assert.equal(spolu, Math.round(suma(sd.dni.map((d) => d.spotreba.spolu))));
    assert.equal(suma(w.spotreba.zdroje.map((z) => z.kwh)), spolu);
    assert.equal(suma(w.kto.map((k) => k.kwh)), spolu);
    assert.deepEqual(
        w.kto.map((k) => k.kwh),
        w.kto.map((k) => k.kwh).sort((a, b) => b - a),
    );
    assert.equal(w.veta, tyzdenVeta({ pct, slnko: w.spotreba.zdroje[0].kwh, spolu }));
    assert.match(w.spotreba.von, /^Do siete pôjde asi \d+ kWh\.$/);
    // Tarifa bez drahého pásma ho neukáže.
    const jedna = { ...input, tariff: { ...TARIFF, bands: TARIFF.bands.map((b) => ({ ...b, level: /** @type {const} */ ('bezna') })) } };
    assert.deepEqual(
        tyzdenModel(jedna, sedemDetail(jedna, VECI)).spotreba.zdroje.map((z) => z.k),
        ['slnko', 'siet'],
    );
});

test('mapa hodín: stĺpec je deň, riadok hodina, farba výroba, pod dňom to isté % ako v detaile dňa', () => {
    const { mapa } = tyzdenModel(input, sd);
    const { od, po } = hodinyTyzdna(sd);
    assert.equal(mapa.policka.length, 7 * (po - od));
    assert.deepEqual(
        mapa.dni.map((d) => d.meno),
        ['So', 'Ne', 'Po', 'Ut', 'St', 'Št', 'Pi'],
    );
    mapa.dni.forEach((d, i) => assert.ok(detailDna(input, sd, i).veta.includes(`Slnko pokryje ${d.pct} dňa`), d.pct));
    const naj = mapa.policka.reduce((a, p) => (vyrobaHodiny(sd.dni[p.d], p.h) > vyrobaHodiny(sd.dni[a.d], a.h) ? p : a));
    assert.equal(naj.farba, `rgb(${MAPA_TYZDNA.stupne[2].join(',')})`);
    assert.equal(mapa.skala.farby.length, MAPA_TYZDNA.skala);
    assert.equal(mapa.skala.farby[0], MAPA_TYZDNA.prazdna);
    assert.ok(mapa.policka.every((p) => p.x >= 0 && p.x + p.w <= mapa.w && p.y + p.v <= mapa.h));
    // Dlhý deň má nízke riadky a popisok len pri každej druhej hodine.
    assert.ok(mapa.hodiny.length < po - od ? mapa.policka[0].v < MAPA_TYZDNA.riadokPopisok : true);
    assert.match(mapa.popis, /^Výroba po hodinách\. Dnes najviac [\d,]+ kWh \d+ – \d+ h, dom zo slnka \d+ %\. Zajtra /);

    assert.equal(farbaHodiny(0.01, 5), MAPA_TYZDNA.prazdna);
    assert.equal(farbaHodiny(2.5, 5), `rgb(${MAPA_TYZDNA.stupne[1].join(',')})`);
});

test('čítanie mapy: bez políčka výzva v tóne, s políčkom deň, hodina a výroba', () => {
    assert.deepEqual(odcitanieMapy(sd, null), { nadpis: '', text: 'ťukni na hodinu' });
    assert.equal(odcitanieMapy(sd, null, 'slusny').text, 'ťuknite na hodinu');
    assert.equal(odcitanieMapy(sd, { d: 9, h: 12 }).nadpis, '', 'deň, ktorý v predpovedi nie je');
    const o = odcitanieMapy(sd, { d: 5, h: 12 });
    assert.deepEqual(o, mapaOdcitanie({ meno: 'Štvrtok', hod: 12, kwh: vyrobaHodiny(sd.dni[5], 12) }));
    assert.equal(mapaOdcitanie({ meno: 'Nedeľa', hod: 12, kwh: 2.51 }).nadpis, 'Nedeľa 12 – 13 h');
    assert.equal(mapaOdcitanie({ meno: 'Nedeľa', hod: 12, kwh: 2.51 }).text, '· výroba 2,5 kWh');
});

test('celeCasti: súčet sedí, chýbajúce dostane najväčší zvyšok', () => {
    assert.deepEqual(celeCasti([48.4, 176.4, 20.2], 245), [48, 177, 20]);
    assert.deepEqual(celeCasti([0, 0], 0), [0, 0]);
    assert.deepEqual(celeCasti([1, 1, 1], 10), [4, 3, 3]);
});

test('texty karty a týždňa', () => {
    assert.deepEqual(sedemWeekText({ kwh: 1214, pct: 19, lastKnown: true, estimate: true }), {
        kwh: 'Týždeň ~1\u00a0214 kWh',
        text: ' · slnko pokryje 19\u00a0% · posledná známa predpoveď · typická strecha',
    });
    assert.equal(
        sedemGuessText(4.8),
        `Ktorý deň je najlepší, viem z počasia. Koľko kWh, záleží od tvojich panelov. Teraz ukazujem typickú strechu ${kwpRoughText(4.8)}.`,
    );
    assert.equal(tyzdenVeta({ pct: 19, slnko: 48, spolu: 245 }), 'Slnko pokryje 19\u00a0% týždňa, asi 48 z 245\u00a0kWh.');
    assert.equal(teplotyText(null, 5), '');
    assert.equal(sedemWindowsText([]), 'na veľké spotrebiče slnko nestačí');
    assert.equal(
        sedemWindowsText([
            { from: m(10, 15), to: m(12) },
            { from: m(13), to: m(24) },
        ]),
        'na veľké spotrebiče slnko stačí od 10:15 do 12:00 a od 13:00 do 24:00',
    );
    assert.equal(
        sedemRowText({ shown: 'Dnes', temps: '', kwh: '~3', name: 'Dnes', word: '', windows: [], estimate: true }),
        'Dnes, ~3 kWh, na veľké spotrebiče slnko nestačí, odhad pre typickú strechu',
    );
    assert.equal(
        mapaPopis([
            { meno: 'Dnes', hod: 12, kwh: 2.5, pct: 21 },
            { meno: 'Zajtra', hod: 8, kwh: 0, pct: 0 },
        ]),
        'Výroba po hodinách. Dnes najviac 2,5 kWh 12 – 13 h, dom zo slnka 21 %. Zajtra takmer nič, dom zo slnka 0 %.',
    );
});
