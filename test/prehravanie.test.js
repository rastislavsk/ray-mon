import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DNES_OS, MINUTES_PER_DAY, PREHRAVANIE } from '../shared/config.js';
import { DNES_KONIEC, dalsiaRychlost, dnesHraOd, dnesHraPosun, rychlostZ } from '../shared/prehravanie.js';

test('rýchlosť sa ťuknutím prepína 1× → 2× → 3× → 1×', () => {
    assert.deepEqual(
        PREHRAVANIE.rychlosti.map((r) => dalsiaRychlost(r)),
        [2, 3, 1],
    );
});

test('uložená rýchlosť platí len z ponuky, inak 1×', () => {
    assert.equal(rychlostZ(3), 3);
    assert.equal(rychlostZ(4), 1);
    assert.equal(rychlostZ('2'), 1);
    assert.equal(rychlostZ(undefined), 1);
});

test('koniec posuvníka je posledný krok dňa ako pri ťahu prstom', () => {
    assert.equal(DNES_KONIEC, MINUTES_PER_DAY - DNES_OS.krokMin);
});

test('Play ide od bežca, bez zvoleného času od teraz, z konca dňa od začiatku (K1)', () => {
    assert.equal(dnesHraOd(600, 780), 600);
    assert.equal(dnesHraOd(null, 780), 780);
    assert.equal(dnesHraOd(DNES_KONIEC, 780), 0);
    assert.equal(dnesHraOd(null, MINUTES_PER_DAY - 1), 0);
});

test('pri 1× pol hodiny za sekundu (T2), 2× a 3× násobok', () => {
    const krok = PREHRAVANIE.maxKrokS;
    const zaKrok = krok * PREHRAVANIE.dnesHodinZaS * 60;
    assert.equal(PREHRAVANIE.dnesHodinZaS * 60, 30);
    assert.deepEqual(dnesHraPosun(600, krok, 1), { poz: 600 + zaKrok, koniec: false });
    assert.equal(dnesHraPosun(600, krok, 3).poz, 600 + 3 * zaKrok);
    // Sekunda po sekunde v snímkach: pri 2× hodina za sekundu.
    let poz = 600;
    for (let i = 0; i < 60; i++) poz = dnesHraPosun(poz, 1 / 60, 2).poz;
    assert.ok(Math.abs(poz - 660) < 1e-9);
});

test('dlhá pauza medzi snímkami (appka v pozadí) neskočí, záporný čas nič neposunie', () => {
    const max = dnesHraPosun(600, PREHRAVANIE.maxKrokS, 1).poz;
    assert.equal(dnesHraPosun(600, 30, 1).poz, max);
    assert.equal(dnesHraPosun(600, -1, 1).poz, 600);
});

test('na konci dňa zastane na poslednom kroku', () => {
    assert.deepEqual(dnesHraPosun(DNES_KONIEC - 1, PREHRAVANIE.maxKrokS, 3), { poz: DNES_KONIEC, koniec: true });
    assert.equal(dnesHraPosun(DNES_KONIEC - 10, 0.01, 1).koniec, false);
});
