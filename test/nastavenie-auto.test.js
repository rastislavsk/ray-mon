import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WALLBOX_TEXTS, wallboxSekcia } from '../shared/nastavenie-auto.js';

const NOW = new Date('2026-11-26T09:30:00Z');
const MIN = 60 * 1000;
const zaklad = {
    zdroj: { sposob: 'huawei-northbound' },
    now: NOW,
    site: { timezone: 'Europe/Bratislava' },
    voice: /** @type {const} */ ('drzy'),
};

test('wallboxSekcia: len pri Huawei Northbound; stav Shelly pri wallboxe, správy a kroky v tóne', () => {
    assert.equal(wallboxSekcia({ ...zaklad, zdroj: { sposob: 'huawei-kiosk' } }), null);
    assert.equal(wallboxSekcia({ ...zaklad, zdroj: null }), null);
    const s = wallboxSekcia(zaklad);
    assert.ok(s);
    assert.deepEqual(s.stav, { tone: 'wait', text: 'ešte sa neozval' });
    assert.deepEqual(wallboxSekcia({ ...zaklad, autoNabija: { at: 0 } })?.stav, { tone: 'wait', text: 'ešte sa neozval' });
    assert.equal(s.sprava, null);
    assert.equal(s.tlacidlo, 'Skopíruj skript do Shelly');
    assert.equal(s.kroky.length, WALLBOX_TEXTS.kroky.length);
    assert.deepEqual(wallboxSekcia({ ...zaklad, autoNabija: { at: NOW.getTime() - 2 * MIN } })?.stav, {
        tone: 'ok',
        text: 'ozval sa o 10:28',
    });
    assert.deepEqual(wallboxSekcia({ ...zaklad, autoNabija: { at: NOW.getTime() - 3 * 24 * 60 * MIN } })?.stav, {
        tone: 'stale',
        text: 'neozýva sa od 23. 11. 10:30',
    });
});

test('wallboxSekcia: skript - schránka, ručné skopírovanie, chyba a tón', () => {
    const slusne = { ...zaklad, voice: /** @type {const} */ ('slusny') };
    const hotovo = wallboxSekcia({ ...slusne, zasuvkaSkript: { stav: 'hotovo', text: 'skript', schranka: false } });
    assert.deepEqual(hotovo?.sprava, { text: 'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.', chyba: false });
    assert.equal(hotovo?.skript, 'skript');
    assert.equal(hotovo?.tlacidlo, 'Skopírovať skript do Shelly');
    const vSchranke = wallboxSekcia({ ...zaklad, zasuvkaSkript: { stav: 'hotovo', text: 'x', schranka: true } });
    assert.deepEqual([vSchranke?.skript, vSchranke?.sprava?.chyba], ['', false]);
    assert.equal(wallboxSekcia({ ...zaklad, zasuvkaSkript: { stav: 'robim', text: '', schranka: false } })?.robim, true);
    assert.equal(wallboxSekcia({ ...zaklad, zasuvkaSkript: { stav: 'chyba', text: '', schranka: false } })?.sprava?.chyba, true);
    assert.equal(wallboxSekcia({ ...zaklad, zasuvkaSkript: { stav: 'adresa', text: '', schranka: false } })?.sprava?.chyba, true);
});
