// Učenie vlastných zásuviek (docs/navrhy/spotrebice-vlastne.html): profil po hodinách od ZASUVKY.ucenieDni celých dní,
// podiel podľa váhy dní domu, keď sa merala, pripočítanie v domSKlimou a čítanie modelu od Workera.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOUSE_BASE_KW, PLAN_ZIVE, UCENIE, ZASUVKY } from '../shared/config.js';
import { addDays } from '../shared/solar.js';
import { domSKlimou, naucene, nauceneZ } from '../shared/ucenie.js';

const TODAY = '2026-12-11'; // piatok
const h24 = (/** @type {number} */ x) => Array.from({ length: 24 }, () => x);
/** Deň histórie domu so spotrebou `kw` každú hodinu (dosť meraní). @param {string} d @param {number} kw */
const denDomu = (d, kw) => ({ d, h: h24(0).map(() => /** @type {[number, number, number]} */ ([0, kw, 12])) });

/** Dni domu za posledných `n` dní pred dneškom. @param {number} n */
const domDni = (n) => Array.from({ length: n }, (_, i) => denDomu(addDays(TODAY, -1 - i), 0.5));

/** Zásuvka, ktorá pribudla `zac` a merala dni `dni` so 100 Wh každú hodinu (cez víkend 200). @param {string} zac @param {string[]} dni */
const zasuvka = (zac, dni) => ({
    k: 'aaaa0001',
    zac,
    dni: dni.map((d) => ({ d, h: h24([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) ? 200 : 100) })),
});

test('naucene: zásuvka až od ZASUVKY.ucenieDni celých dní; deň, keď pribudla, nie je celý', () => {
    const dni = domDni(20);
    // Pribudla v pondelok 7. 12., merala 7. - 10. 12.: celé sú 8. - 10. = 3 dni.
    const z = zasuvka('2026-12-07', ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']);
    const n = naucene({ dni, snimky: [], behy: [], today: TODAY, od: null, zasuvky: [z] });
    assert.equal(n.zasuvky?.length, 1);
    const x = /** @type {NonNullable<typeof n.zasuvky>} */ (n.zasuvky)[0];
    assert.equal(x.dni, ZASUVKY.ucenieDni);
    assert.deepEqual(x.prac, h24(0.1));
    assert.deepEqual(x.vik, h24(0.1), 'bez víkendových dní berie pracovné');
    // Podiel: váha 8. - 10. 12. z váhy všetkých pracovných dní domu (víkend žiadny meraný deň).
    const vaha = (/** @type {string} */ d) => 2 ** (-(Date.parse(TODAY) - Date.parse(d)) / 86400000 / UCENIE.polcasDni);
    const prac = dni.map((w) => w.d).filter((d) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()));
    const ocak = ['2026-12-08', '2026-12-09', '2026-12-10'].reduce((s, d) => s + vaha(d), 0) / prac.reduce((s, d) => s + vaha(d), 0);
    assert.equal(x.podiel.prac, Math.round(ocak * 1000) / 1000);
    assert.equal(x.podiel.vik, 0);
    // Dva celé dni nestačia; dni mimo okna a dnešok sa nerátajú.
    const malo = zasuvka('2026-12-08', ['2026-12-08', '2026-12-09', '2026-12-10', TODAY]);
    assert.deepEqual(naucene({ dni, snimky: [], behy: [], today: TODAY, od: null, zasuvky: [malo] }).zasuvky, []);
    assert.deepEqual(naucene({ dni, snimky: [], behy: [], today: TODAY, od: '2026-12-10', zasuvky: [z] }).zasuvky, []);
});

test('naucene: víkend aj pracovný deň zvlášť; bez dní domu podiel 0', () => {
    const z = zasuvka('2026-12-03', ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']);
    const n = naucene({ dni: [], snimky: [], behy: [], today: TODAY, od: null, zasuvky: [z] });
    const x = /** @type {NonNullable<typeof n.zasuvky>} */ (n.zasuvky)[0];
    assert.deepEqual([x.prac[0], x.vik[0]], [0.1, 0.2]);
    assert.deepEqual(x.podiel, { prac: 0, vik: 0 });
    // Len víkendy (28. 11., 5. a 6. 12.).
    const lenVikend = zasuvka('2026-11-01', ['2026-11-28', '2026-12-05', '2026-12-06']);
    const v = naucene({ dni: [], snimky: [], behy: [], today: TODAY, od: null, zasuvky: [lenVikend] });
    assert.deepEqual(v.zasuvky?.[0].prac, h24(0.2), 'bez pracovných dní berie víkend');
});

test('domSKlimou: zásuvka krát podiel k naučenému domu; víkend podľa dňa', () => {
    const n = naucene({ dni: [], snimky: [], behy: [], today: TODAY, od: null });
    const s = { ...n, zasuvky: [{ k: 'aaaa0001', dni: 5, prac: h24(0.2), vik: h24(0.4), podiel: { prac: 0.5, vik: 0.25 } }] };
    assert.deepEqual(domSKlimou(s, null, '2026-12-11'), h24(HOUSE_BASE_KW + 0.1));
    assert.deepEqual(domSKlimou(s, null, '2026-12-12'), h24(HOUSE_BASE_KW + 0.1));
    assert.deepEqual(domSKlimou(n, null, '2026-12-11'), h24(HOUSE_BASE_KW), 'bez zásuviek ako predtým');
});

test('nauceneZ: zásuvky z modelu od Workera - zlé vypadnú, hodnoty orezané', () => {
    const n = naucene({ dni: [], snimky: [], behy: [], today: TODAY, od: null });
    const dobra = { k: 'aaaa0001', dni: 4, prac: h24(9), vik: h24(-1), podiel: { prac: 1.5, vik: 'x' } };
    const r = nauceneZ({ ...n, zasuvky: [dobra, { k: 1 }, { ...dobra, prac: [1] }, { ...dobra, podiel: null }, null] });
    assert.deepEqual(r?.zasuvky, [{ k: 'aaaa0001', dni: 4, prac: h24(PLAN_ZIVE.domMax), vik: h24(0), podiel: { prac: 1, vik: 0 } }]);
    assert.deepEqual(nauceneZ({ ...n, zasuvky: undefined })?.zasuvky, [], 'starší Worker zásuvky neposiela');
});
