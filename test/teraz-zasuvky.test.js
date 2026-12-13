// Vlastné zásuvky na karte Teraz (docs/navrhy/spotrebice-vlastne.html, Kolo 4, variant 2): dlaždica a panely.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANEL_DNI, TARIFF, ZASUVKY } from '../shared/config.js';
import { krivkaPrikonu, TERAZ_ZASUVKY_TEXTS, zasuvkaPanel, zasuvkyDlazdica, zasuvkyPanel } from '../shared/teraz-zasuvky.js';

const TZ = 'Europe/Bratislava';
const NOW = new Date('2026-12-11T11:00:00Z'); // 12:00
const MIN = 60 * 1000;
const T = TERAZ_ZASUVKY_TEXTS;
const nuly = () => Array.from({ length: 24 }, () => 0);
/** Hodiny s energiou v hodine `h`. @param {Record<number, number>} m */
const hod = (m) => nuly().map((_, i) => m[i] ?? 0);

/** @param {Partial<import('../shared/zasuvky.js').ZasuvkaInfo>} p @returns {import('../shared/zasuvky.js').ZasuvkaInfo} */
const zas = (p) => ({ k: 'aaaa0001', n: 'Pekáreň', od: 0, at: NOW.getTime() - MIN, w: 620, body: [], dnes: null, dni: [], ...p });

const PEKAREN = zas({
    body: [
        [690, 1800],
        [695, 620],
        [700, 620],
    ],
    // 11. hodina 900 Wh, z toho 700 zo slnka; 7. hodina 100 Wh zo siete - jej stred 7:30 je v drahom pásme.
    dnes: { h: hod({ 11: 900, 7: 100 }), s: hod({ 11: 700 }) },
    dni: [{ d: '2026-12-10', wh: 1200, s: 400 }],
});
const XBOX = zas({ k: 'aaaa0002', n: 'Xbox', w: 5, body: [[600, 85]], dnes: { h: hod({ 10: 85 }), s: nuly() } });
const KAVOVAR = zas({ k: 'aaaa0003', n: 'Kávovar', at: NOW.getTime() - 4 * 60 * MIN, w: 1200, dnes: { h: hod({ 7: 50 }), s: nuly() } });

test('zasuvkyDlazdica: príkon tých, čo sa ozývajú, kWh dnes, počet zapnutých, pásik; tichá zásuvka dá rám a výkričník', () => {
    const d = /** @type {NonNullable<ReturnType<typeof zasuvkyDlazdica>>} */ (zasuvkyDlazdica([PEKAREN, XBOX], NOW, TZ, TARIFF));
    assert.equal(d.velky, '0,6', '620 + 5 W');
    assert.equal(d.za, 'kW');
    assert.equal(d.meno, T.meno);
    assert.deepEqual(d.mv, [
        { zn: 'kwh', t: '1,1 kWh' },
        { zn: 'zasuvka', t: '1' },
    ]);
    assert.deepEqual(d.odr, ['0,6 kW teraz', '1,1 kWh dnes', '1 zapnutá']);
    assert.equal(d.tone, 'tiche');
    assert.equal(d.vykricnik, false);
    // 1 085 Wh: slnko 700, 7. hodina (stred 7:30) je VT.
    assert.equal(d.podiel, Math.round((100 * 700) / 1085));
    assert.equal(d.draha, Math.round((100 * 100) / 1085));
    const ticho = /** @type {NonNullable<ReturnType<typeof zasuvkyDlazdica>>} */ (zasuvkyDlazdica([PEKAREN, KAVOVAR], NOW, TZ, TARIFF));
    assert.equal(ticho.velky, '0,6', 'tichá sa do príkonu neráta');
    assert.deepEqual([ticho.tone, ticho.vykricnik], ['chyba', true]);
    assert.ok(ticho.odr.includes(T.mlci('Kávovar')));
    // Kým sa žiadna neozvala, dlaždica nie je; bez energie pásik nemá podiel.
    assert.equal(zasuvkyDlazdica([zas({ at: null })], NOW, TZ, TARIFF), null);
    assert.equal(zasuvkyDlazdica(null, NOW, TZ, TARIFF), null);
    const bez = zasuvkyDlazdica([zas({ dnes: null, w: 0 })], NOW, TZ, TARIFF);
    assert.deepEqual([bez?.podiel, bez?.draha, bez?.mv?.[1].t], [null, 0, '0']);
});

test('zapnute: slovenský tvar počtu', () => {
    assert.deepEqual([0, 1, 2, 4, 5].map(T.zapnute), ['0 zapnutých', '1 zapnutá', '2 zapnuté', '4 zapnuté', '5 zapnutých']);
});

test('krivkaPrikonu: súčet zásuviek po krokoch, bod drží najviac ZASUVKY.ozyvaMin minút; bez príkonu null', () => {
    const kp = krivkaPrikonu([PEKAREN, XBOX]);
    assert.ok(kp);
    const k = kp.d;
    // Najviac 1 800 W - skala do 2 kW (1, 2).
    assert.deepEqual(
        kp.skala.map((c) => [c.y, c.v, c.jed]),
        [
            [55, '1', ''],
            [10, '2', 'kW'],
        ],
    );
    assert.match(k, /^M0 40 L/);
    assert.match(k, / L96 40 Z$/);
    const body = [...k.matchAll(/ L([\d.]+ [\d.]+)/g)].map((m) => m[1]).slice(0, -1);
    assert.equal(body.length, 1440 / ZASUVKY.bodMin);
    // 11:30 (bod 138) je najväčší - 1 800 W z 2 kW skaly.
    assert.equal(body[138].split(' ')[1], '7.6');
    // Xbox o 10:00 drží do 10:09, v 10:10 už nie.
    assert.notEqual(body[121].split(' ')[1], '40');
    assert.equal(body[122].split(' ')[1], '40');
    assert.equal(krivkaPrikonu([zas({ body: [] })]), null);
});

test('zasuvkyPanel: zapnuté a príkon, kWh dnes spolu, zoznam s tichou, energia so zdrojmi, 14 dní', () => {
    const p = /** @type {NonNullable<ReturnType<typeof zasuvkyPanel>>} */ (zasuvkyPanel([PEKAREN, XBOX, KAVOVAR], NOW, TZ, TARIFF));
    assert.equal(p.nadpis, T.meno);
    assert.equal(p.pod, '1 zapnutá · 625 W');
    assert.equal(p.velke, '1,2 kWh', 'ten istý súčet ako Energia dnes');
    assert.equal(p.veta, T.vetaSpolu);
    assert.ok(p.krivka);
    assert.deepEqual(
        p.zoznam.map((z) => [z.n, z.vec, z.w, z.ticho, z.kwh]),
        [
            ['Pekáreň', 'zv:aaaa0001', '620 W', false, '1,0 kWh dnes'],
            ['Xbox', 'zv:aaaa0002', '5 W', false, '0,1 kWh dnes'],
            ['Kávovar', 'zv:aaaa0003', T.zoznamMlci, true, '0,1 kWh dnes'],
        ],
    );
    assert.deepEqual(
        p.energia.map((c) => [c.tone, c.wh]),
        [
            ['slnko', 700],
            ['siet', 285],
            ['vt', 150],
        ],
    );
    assert.equal(p.spolu, '1,2 kWh');
    assert.equal(p.dni?.stlpce.length, PANEL_DNI);
    assert.equal(zasuvkyPanel([], NOW, TZ, TARIFF), null);
    assert.equal(zasuvkyPanel(undefined, NOW, TZ, TARIFF), null);
});

test('zasuvkaPanel: stav zásuvky, kWh dnes a koľko zo slnka; mimo zoznamu null', () => {
    const p = zasuvkaPanel([PEKAREN, XBOX], 'aaaa0001', NOW, TZ, TARIFF);
    assert.deepEqual([p?.nadpis, p?.pod, p?.velke, p?.veta, p?.zoznam], ['Pekáreň', T.zapnuta(620), '1,0 kWh', T.vetaJedna('0,7'), []]);
    assert.equal(zasuvkaPanel([XBOX], 'aaaa0002', NOW, TZ, TARIFF)?.pod, T.vypnuta);
    assert.equal(zasuvkaPanel([XBOX], 'aaaa0002', NOW, TZ, TARIFF)?.veta, T.vetaBezSlnka);
    assert.equal(zasuvkaPanel([KAVOVAR], 'aaaa0003', NOW, TZ, TARIFF)?.pod, T.neozyva('08:00'));
    const vcera = zas({ at: NOW.getTime() - 26 * 60 * MIN });
    assert.equal(zasuvkaPanel([vcera], 'aaaa0001', NOW, TZ, TARIFF)?.pod, T.neozyva('10. 12. 10:00'));
    assert.equal(zasuvkaPanel([zas({ at: null })], 'aaaa0001', NOW, TZ, TARIFF)?.pod, T.neozvala);
    assert.equal(zasuvkaPanel([PEKAREN], 'bbbb0001', NOW, TZ, TARIFF), null);
});
