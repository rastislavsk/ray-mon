// Rozdelenie slnka medzi merané spotrebiče (docs/navrhy/slnko-spotrebicov.html, shared/slnko-spotrebicov.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_NABIJA, BOJLER, KLIMA, SLNKO_SPOTREBICOV, TARIFF, ZASUVKA } from '../shared/config.js';
import {
    doStvrte,
    pasmo,
    prikonySpotrebicov,
    podielDomu,
    rozdelSlnko,
    slnkoPre,
    slnkoTeraz,
    zdrojeBehu,
    zoSiete,
} from '../shared/slnko-spotrebicov.js';

const MIN = 60000;
const NOW = Date.parse('2026-12-08T15:11:00Z'); // 16:11 SEČ
const nic = { klima: 0, bojler: 0, zasuvky: [], auto: 0 };

test('rozdelSlnko: po zotmení slnko nedostane nikto, aj keď meranie siete ešte nevidí rozbeh auta', () => {
    // 8. 12. 2026 16:08: auto 9,9 kW, meranie Huawei ešte s odberom domu 8,9 kW (zaostáva), výroba 0.
    const r = rozdelSlnko(0, -8.9, { ...nic, auto: 9.9 });
    assert.deepEqual(r, { kw: {}, volne: 0, d: 0 });
    assert.equal(slnkoPre({ at: NOW, sl: r }, 'auto', NOW), 0);
    // Meranie spred rozbehu (dom 0,5 kW zo siete) - to isté.
    assert.deepEqual(rozdelSlnko(0, -0.5, { ...nic, auto: 9.9 }), { kw: {}, volne: 0, d: 0 });
});

test('rozdelSlnko: slnko nad zvyškom domu v poradí klíma, bojler, zásuvky podľa začiatku, auto', () => {
    assert.deepEqual(SLNKO_SPOTREBICOV.poradie, ['klima', 'bojler', 'zasuvky', 'auto']);
    // Výroba 12 kW, zvyšok domu 0,5 kW, bojler 2 kW, auto 9,9 kW: zo siete 0,4 kW.
    const r = rozdelSlnko(12, 12 - 0.5 - 2 - 9.9, { ...nic, bojler: 2, auto: 9.9 });
    assert.deepEqual(r, { kw: { bojler: 2, auto: 9.5 }, volne: 0, d: 1 }, 'spolu 11,5 kW - nič sa nestratí ani neráta dvakrát');
    // Málo slnka: dostane ho klíma, potom bojler, sušička (zapnutá skôr) pred práčkou, auto nič.
    const p = {
        klima: 0.8,
        bojler: 2,
        zasuvky: [
            { vec: 'pracka', kw: 2, od: 2000 },
            { vec: 'susicka', kw: 1, od: 1000 },
            { vec: 'umyvacka', kw: 0, od: null },
        ],
        auto: 7,
    };
    const m = rozdelSlnko(5, 5 - 0.4 - 12.8, p);
    assert.deepEqual(m, { kw: { klima: 0.8, bojler: 2, 'z:susicka': 1, 'z:pracka': 0.8 }, volne: 0, d: 1 });
    // Prebytok nad všetkým ostane voľný - dostane ho spotrebič, ktorý sa rozbehol po meraní.
    const v = rozdelSlnko(6, 3.5, { ...nic, bojler: 2 });
    assert.deepEqual(v, { kw: { bojler: 2 }, volne: 3.5, d: 1 });
    assert.equal(slnkoPre({ at: NOW, sl: v }, 'bojler', NOW), 5.5);
    assert.equal(slnkoPre({ at: NOW, sl: v }, 'z:pracka', NOW), 3.5);
    assert.equal(rozdelSlnko(null, 1, nic), null, 'bez merania nič');
    assert.equal(rozdelSlnko(1, Number.NaN, nic), null);
});

test('slnkoPre: staré či chýbajúce rozdelenie je null - všetko zo siete', () => {
    const sl = { kw: { auto: 3 }, volne: 0 };
    assert.equal(slnkoPre({ at: NOW, sl }, 'auto', NOW + SLNKO_SPOTREBICOV.platnostMin * MIN), 3);
    assert.equal(slnkoPre({ at: NOW, sl }, 'auto', NOW + SLNKO_SPOTREBICOV.platnostMin * MIN + 1), null);
    assert.equal(slnkoPre({ at: NOW }, 'auto', NOW), null, 'meranie spred nasadenia');
    assert.equal(slnkoPre(undefined, 'auto', NOW), null);
    assert.equal(zoSiete(100, 1 / 60, null), 100);
    assert.equal(zoSiete(100, 1 / 60, 3), 50);
    assert.equal(zoSiete(100, 1 / 60, 10), 0);
    assert.equal(slnkoTeraz(9.9, null), 0);
    assert.equal(slnkoTeraz(9.9, 0), 0);
    assert.equal(slnkoTeraz(9.9, 12), 9.9);
});

test('prikonySpotrebicov: len zapnuté a ozvané, zásuvky so začiatkom behu', () => {
    const p = prikonySpotrebicov(
        {
            klima: { at: NOW - KLIMA.tichoMin * MIN, pow: true, w: 800 },
            bojler: { kontaktAt: NOW - MIN, rele: true, w: 2100 },
            zasuvky: {
                pracka: { at: NOW - MIN, w: 1900, beh: { at: NOW - 30 * MIN } },
                susicka: { at: NOW - (ZASUVKA.ozyvaMin + 1) * MIN, w: 900, beh: null },
            },
            auto: { at: NOW - AUTO_NABIJA.ozyvaMin * MIN, w: 7200 },
        },
        NOW,
    );
    assert.deepEqual(p, { klima: 0.8, bojler: 2.1, zasuvky: [{ vec: 'pracka', kw: 1.9, od: NOW - 30 * MIN }], auto: 7.2 });
    const vyp = prikonySpotrebicov(
        {
            klima: { at: NOW, pow: false, w: 800 },
            bojler: { kontaktAt: NOW - (BOJLER.tichoMin + 1) * MIN, rele: true, w: 2100 },
            auto: { at: 0, w: 7200 },
        },
        NOW,
    );
    assert.deepEqual(vyp, nic);
    assert.deepEqual(prikonySpotrebicov({}, NOW), nic);
});

test('doStvrte a zdrojeBehu: energia po štvrťhodinách, slnko, sieť a drahá sieť podľa tarify', () => {
    const od = Date.parse('2026-12-08T06:20:00Z'); // 7:20 SEČ, štvrťhodina 7:15
    let q = doStvrte([], od, od + 5 * MIN, 100, 40);
    q = doStvrte(q, od, od + 20 * MIN, 200, 200); // 7:40 - štvrťhodina 7:30
    assert.deepEqual(q, [
        [100, 40],
        [200, 200],
    ]);
    const e = zdrojeBehu(od, q, TARIFF, 'Europe/Bratislava');
    assert.equal(e.slnko, 60);
    assert.equal(e.slnko + e.siet + e.vt, 300);
    assert.equal(zdrojeBehu(od, q, null, 'Europe/Bratislava').vt, 0, 'bez tarify nič drahé');
    assert.equal(pasmo(null, od, 'Europe/Bratislava'), null);
});

test('podielDomu: vlastné zásuvky sú dom - zo slnka toľko, koľko slnko kryje zvyšok domu', () => {
    // Výroba 0,3 kW, odber zo siete 0,5 kW: dom 0,8 kW, zo slnka 37,5 %.
    const r = rozdelSlnko(0.3, -0.5, nic);
    assert.equal(r?.d, 0.375);
    assert.equal(podielDomu({ at: NOW, sl: r }, NOW), 0.375);
    // Bez spotreby domu: so slnkom celé, v tme nič.
    assert.equal(rozdelSlnko(1, 1, nic)?.d, 1);
    // Staré či žiadne rozdelenie a meranie spred 11. 12. 2026 (bez d): všetko zo siete.
    assert.equal(podielDomu({ at: NOW - (SLNKO_SPOTREBICOV.platnostMin + 1) * 60000, sl: r }, NOW), null);
    assert.equal(podielDomu({ at: NOW, sl: { kw: {}, volne: 0 } }, NOW), null);
    assert.equal(podielDomu(null, NOW), null);
});
