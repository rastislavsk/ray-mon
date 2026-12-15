// Meno Shelly pre človeka (docs/navrhy/shelly-mena.html): meno zo Shelly, vec z appky, typ - nikdy systémové ID.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { menaShelly, veciShelly } from '../shared/shelly-mena.js';

const z = (/** @type {string} */ id, meno = '') => ({ id, meno });

test('meno zo Shelly má prednosť pred vecou z appky, tá pred typom', () => {
    const veci = veciShelly({
        bojler: 'shellyplugmg3-b',
        auto: { id: 'shelly3em63g3-a' },
        spotrebice: { pracka: { id: 'shellyplugmg3-p' }, umyvacka: undefined },
        zasuvky: [{ n: 'Kávovar', id: 'shellyplugmg3-k' }, { n: 'Ešte sa neozvala' }],
    });
    assert.deepEqual(
        menaShelly(
            [
                z('shellyplugmg3-k', ' Kuchyňa '),
                z('shellyplugmg3-k2'),
                z('shellyplugmg3-b'),
                z('shelly3em63g3-a'),
                z('shellyplugmg3-p'),
                z('shelly1g3-80b54e3ba0b8'),
                z('novinka-123'),
            ],
            veci,
        ),
        ['Kuchyňa', 'Shelly Plug M Gen3', 'Bojler', 'Elektromobil', 'Práčka', 'Shelly 1 Gen3', 'Shelly'],
    );
    assert.deepEqual(menaShelly([z('shellyplugmg3-k')], veci), ['Kávovar']);
    assert.equal(veciShelly({ auto: { id: null } }).size, 0);
});

test('rovnaké názvy rozlíši číslo, ktoré nezávisí od poradia', () => {
    const [a, b] = [z('shelly1g3-a'), z('shelly1g3-b')];
    assert.deepEqual(menaShelly([a, b]), ['Shelly 1 Gen3 (1)', 'Shelly 1 Gen3 (2)']);
    assert.deepEqual(menaShelly([b, a]), ['Shelly 1 Gen3 (2)', 'Shelly 1 Gen3 (1)']);
});
