// História rozhodnutí bojlera v paneli (docs/navrhy/bojler-historia.html, H1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORIA_TEXTS, historiaPanela } from '../shared/bojler-historia.js';
import { bojlerInfoZ } from '../shared/bojler.js';

const TZ = 'Europe/Bratislava';
// Streda 2. 12. 2026, 18:15 miestneho času.
const NOW = new Date('2026-12-02T17:15:00Z');
/** Minúta od epochy pre miestny čas. @param {string} iso */
const m = (iso) => Math.floor(Date.parse(iso) / 60000);

test('história: včera a dnes na osi, pás dôvodu, legenda a posledné zmeny', () => {
    /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */
    const h = [
        [m('2026-12-01T09:00:00+01:00'), 40, 300, 0, 'caka'],
        [m('2026-12-01T10:30:00+01:00'), 45, 310, 1, 'plan'],
        [m('2026-12-01T14:15:00+01:00'), 98, 640, 0, 'plny'],
        [m('2026-12-02T14:15:00+01:00'), 30, 200, 1, 'plan'],
        [m('2026-12-02T14:35:00+01:00'), 45, 450, 0, 'caka'],
        [m('2026-12-02T15:45:00+01:00'), 55, 500, 1, 'slnko'],
        [m('2026-12-02T17:30:00+01:00'), 98, 640, 0, 'hranica'],
    ];
    const p = historiaPanela(h, NOW, TZ, 1080);
    assert.ok(p);
    assert.deepEqual([p.nazov, p.hodiny], [HISTORIA_TEXTS.nazov, '48 h']);
    assert.deepEqual(
        p.dni.map((d) => d.nazov),
        ['Včera', 'Dnes'],
    );
    // Včera: od 9:00 čaká, 10:30 plán, 14:15 plný do polnoci.
    assert.deepEqual(
        p.dni[0].pas.map((u) => u.dovod),
        ['caka', 'plan', 'plny'],
    );
    assert.equal(p.dni[0].pas[2].left + p.dni[0].pas[2].width, 100);
    // Dnes začína stavom z večera včera (plný) a končí teraz (18:15).
    assert.deepEqual(
        p.dni[1].pas.map((u) => u.dovod),
        ['plny', 'plan', 'caka', 'slnko', 'hranica'],
    );
    assert.equal(p.dni[1].ciara[0][0], 0);
    assert.deepEqual(
        p.legenda.map((l) => l.dovod),
        ['plan', 'slnko', 'caka', 'plny', 'hranica'],
    );
    assert.deepEqual(
        p.zmeny.map((z) => [z.cas, z.text, z.pod]),
        [
            ['17:30', 'vypol', 'voda dosiahla hranicu teploty'],
            ['15:45', 'zapol zo slnka', 'bojler na 55 %'],
            ['14:35', 'vypol', 'teraz netreba, plán hreje neskôr'],
            ['14:15', 'zapol podľa plánu', 'bojler na 30 %'],
        ],
    );
    // Posledné vypnutie „čaká“ povie, kedy plán zapne znova.
    const caka = historiaPanela(h.slice(0, 5), NOW, TZ, 1080);
    assert.equal(caka?.zmeny[0].pod, 'teraz netreba, podľa plánu znova o 18:00');
    assert.equal(historiaPanela(h.slice(0, 5), NOW, TZ)?.zmeny[0].pod, HISTORIA_TEXTS.preco.caka);
    assert.deepEqual(
        historiaPanela(h.slice(0, 3), NOW, TZ)?.zmeny.map((z) => z.text),
        ['vypol včera', 'zapol podľa plánu včera'],
    );
    assert.equal(historiaPanela([], NOW, TZ), null);
});

test('stav bojlera z Workera: história len s platnými záznamami', () => {
    const b = bojlerInfoZ({
        kontaktAt: 1,
        rele: false,
        w: 0,
        historia: [
            [1, 2, null, 0, 'plny'],
            [1, 2, 3, 5, 'plan'],
        ],
    });
    assert.deepEqual(b?.historia, [[1, 2, null, 0, 'plny']]);
    assert.equal(bojlerInfoZ({ kontaktAt: 1, rele: false, w: 0, historia: [] })?.historia, undefined);
});
