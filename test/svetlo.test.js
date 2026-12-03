// Svetlo Shelly (docs/navrhy/svetlo-shelly.html): stav zo správ žiarovky, príkaz appky, farby kruhu a texty. Správy majú
// tvar ako zo žiarovky Shelly Multicolor Bulb Gen3 (firmvér 2.2.1, 3. 12. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SVETLO } from '../shared/config.js';
import {
    farbaBielej,
    farbaSvetla,
    hsNaRgb,
    poPrikaze,
    prikazZ,
    pripojenieSvetla,
    rgbNaHs,
    rpcNastav,
    stavSvetla,
    svetloZ,
    svieti,
    SVETLO_TEXTS,
    zSpravy,
} from '../shared/svetlo.js';

const TZ = 'Europe/Bratislava';
const NOW = Date.parse('2026-12-03T11:00:00Z');
const PLNY = {
    src: 'shellycolorblbg3-48f6',
    method: 'NotifyFullStatus',
    params: { 'rgbcct:0': { id: 0, mode: 'rgb', output: true, brightness: 100, rgb: [255, 9, 0], ct: 2700, apower: 2.9 } },
};

test('stav zo správ žiarovky: plný stav, zmena, odpoveď a nezmysel', () => {
    const s = zSpravy(null, JSON.stringify(PLNY), NOW);
    assert.deepEqual(s, { at: NOW, id: 'shellycolorblbg3-48f6', output: true, mode: 'rgb', rgb: [255, 9, 0], ct: 2700, jas: 100, w: 2.9 });
    const z = zSpravy(
        s,
        JSON.stringify({ method: 'NotifyStatus', params: { 'rgbcct:0': { mode: 'cct', ct: 4500.4, brightness: 30 } } }),
        NOW + 1,
    );
    assert.deepEqual(z, { ...s, at: NOW + 1, mode: 'cct', ct: 4500, jas: 30 }, 'čo správa nemá, ostane');
    // Zlé hodnoty sa nepoužijú.
    const zle = zSpravy(
        s,
        JSON.stringify({ params: { 'rgbcct:0': { mode: 'x', ct: 9000, rgb: [300, 0, 0], brightness: -1, apower: 'x', output: 1 } } }),
        NOW + 2,
    );
    assert.deepEqual(zle, { ...s, at: NOW + 2 });
    // Odpoveď na príkaz posunie len čas.
    assert.deepEqual(zSpravy(s, JSON.stringify({ id: 1, src: 'shellycolorblbg3-48f6', result: {} }), NOW + 3), { ...s, at: NOW + 3 });
    assert.equal(zSpravy(null, JSON.stringify({ id: 1, result: {} }), NOW), null, 'bez stavu a bez ID nič');
    const lenId = zSpravy(null, JSON.stringify({ src: 'x', method: 'NotifyEvent' }), NOW);
    assert.equal(lenId?.id, 'x');
    assert.equal(lenId?.ct, SVETLO.ctMin);
    assert.equal(zSpravy(s, '{', NOW), null);
    assert.equal(zSpravy(s, '[]', NOW), null);
});

test('stav pre appku: platný, bez spojenia a zlý', () => {
    const s = /** @type {any} */ (zSpravy(null, JSON.stringify(PLNY), NOW));
    assert.deepEqual(svetloZ({ ...s, spojene: true }), { ...s, spojene: true });
    assert.equal(svetloZ(s)?.spojene, false);
    assert.equal(svetloZ({ ...s, w: null })?.w, null);
    assert.equal(svetloZ({ ...s, id: 3 })?.id, '');
    for (const zly of [
        null,
        { ...s, at: 'x' },
        { ...s, output: 1 },
        { ...s, rgb: [1, 2] },
        { ...s, mode: 'x' },
        { ...s, ct: 1 },
        { ...s, jas: 200 },
    ])
        assert.equal(svetloZ(zly), null);
});

test('príkaz appky: farba a biela s jasom, bez zapínania', () => {
    assert.deepEqual(prikazZ({ mode: 'rgb', rgb: [10.4, 20, 30], jas: 55.5 }), { mode: 'rgb', rgb: [10, 20, 30], jas: 56 });
    assert.deepEqual(prikazZ({ mode: 'cct', ct: 3000, jas: 0 }), { mode: 'cct', ct: 3000, jas: SVETLO.jasMin });
    for (const zly of [
        null,
        { mode: 'rgb', rgb: [1], jas: 5 },
        { mode: 'cct', ct: 100, jas: 5 },
        { mode: 'rgb', rgb: [1, 2, 3] },
        { mode: 'x', jas: 5 },
    ])
        assert.equal(prikazZ(zly), null);
    const rgb = rpcNastav({ mode: 'rgb', rgb: [1, 2, 3], jas: 40 }, 7);
    assert.deepEqual(rgb, {
        id: 7,
        src: 'ray-mon',
        method: 'RGBCCT.Set',
        params: { id: 0, mode: 'rgb', rgb: [1, 2, 3], brightness: 40, transition_duration: SVETLO.prechodS },
    });
    assert.equal('on' in rgb.params, false);
    assert.deepEqual(rpcNastav({ mode: 'cct', ct: 5000, jas: 40 }, 8).params.ct, 5000);
    const s = /** @type {any} */ (zSpravy(null, JSON.stringify(PLNY), NOW));
    assert.deepEqual(poPrikaze(s, { mode: 'cct', ct: 5000, jas: 40 }), { ...s, mode: 'cct', ct: 5000, jas: 40 });
    assert.deepEqual(poPrikaze(s, { mode: 'rgb', rgb: [0, 0, 255], jas: 10 }), { ...s, rgb: [0, 0, 255], jas: 10 });
});

test('farby: kruh tam a späť, biela podľa teploty', () => {
    for (const rgb of [
        [255, 0, 0],
        [0, 255, 0],
        [0, 0, 255],
        [255, 128, 0],
        [128, 255, 255],
    ]) {
        const { h, s } = rgbNaHs(rgb);
        hsNaRgb(h, s).forEach((x, i) => assert.ok(Math.abs(x - rgb[i]) <= 1, `${rgb} -> ${h}, ${s}`));
    }
    assert.deepEqual(rgbNaHs([0, 0, 0]), { h: 0, s: 0 });
    assert.deepEqual(rgbNaHs([200, 200, 200]), { h: 0, s: 0 });
    assert.deepEqual(hsNaRgb(0, 0), [255, 255, 255]);
    const tepla = farbaBielej(SVETLO.ctMin);
    const studena = farbaBielej(SVETLO.ctMax);
    assert.equal(tepla[0], 255);
    assert.ok(tepla[2] < 100 && studena[2] > 240, 'teplá je žltšia, studená modrejšia');
    assert.deepEqual(farbaBielej(1500)[2], 0);
    const s = /** @type {any} */ (zSpravy(null, JSON.stringify(PLNY), NOW));
    assert.deepEqual(farbaSvetla(s), [255, 9, 0]);
    assert.deepEqual(farbaSvetla({ ...s, mode: 'cct' }), tepla);
});

test('texty: svieti s príkonom, nesvieti a pripojenie v Nastavení', () => {
    const s = /** @type {any} */ ({ ...zSpravy(null, JSON.stringify(PLNY), NOW), spojene: true });
    assert.equal(svieti(s), true);
    assert.equal(svieti(null), false);
    assert.equal(stavSvetla(s), 'Svieti · 3 W');
    assert.equal(stavSvetla({ ...s, w: null }), SVETLO_TEXTS.svieti);
    assert.equal(stavSvetla({ ...s, output: false }), SVETLO_TEXTS.nesvieti);
    assert.equal(stavSvetla({ ...s, spojene: false }), SVETLO_TEXTS.nesvieti);
    const now = new Date(NOW);
    assert.deepEqual(pripojenieSvetla(s, now, TZ), { tone: 'ok', text: 'pripojené · svieti' });
    assert.deepEqual(pripojenieSvetla({ ...s, output: false }, now, TZ), { tone: 'ok', text: 'pripojené · nesvieti' });
    assert.deepEqual(pripojenieSvetla({ ...s, spojene: false }, now, TZ), { tone: 'wait', text: 'bez spojenia od 12:00' });
    assert.equal(SVETLO_TEXTS.kelvin(2700), '2700 K');
    assert.equal(SVETLO_TEXTS.percent(5), '5 %');
});
