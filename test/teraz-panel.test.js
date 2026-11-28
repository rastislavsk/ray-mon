import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pocetBehov, pocetBehovZ } from '../shared/bezi.js';
import { bojlerInfoZ } from '../shared/bojler.js';
import { PANEL_DNI } from '../shared/config.js';
import { casti, dniPanela, krivkaVyroby, kwhDna, PANEL_TEXTS, spoluKwh } from '../shared/teraz-panel.js';
import { zasuvkyZ } from '../shared/zasuvka.js';

// Kostra panelov dlaždíc karty Teraz (docs/navrhy/teraz-panely-zladenie.html, C + súčet).

test('casti a súčet: drahá sieť všade, súčet zo zaokrúhlených častí', () => {
    const c = casti({ slnko: 3630, siet: 180, vt: 0 }, true);
    assert.deepEqual(
        c.map((x) => [x.tone, x.v, x.l]),
        [
            ['slnko', '3,6 kWh', 'slnko'],
            ['siet', '0,2 kWh', 'sieť'],
            ['vt', '0,0 kWh', 'drahá sieť'],
        ],
    );
    assert.equal(spoluKwh(c), '3,8 kWh', '3,6 + 0,2, nie 3,8 zo súčtu Wh zaokrúhleného inak');
    assert.equal(spoluKwh(casti({ slnko: 0, siet: 100, vt: 50 }, false)), '0,2 kWh', 'bez drahého pásma jedna sieť');
    assert.equal(krivkaVyroby(null), null);
    assert.equal(krivkaVyroby([0, 0]), null);
});

test('dniPanela: 14 dní končiacich dneškom, časti v % najväčšieho dňa, najviac bez dneška', () => {
    const m = dniPanela(
        [
            {
                d: '2026-11-25',
                casti: [
                    { tone: 'slnko', v: 3000 },
                    { tone: 'siet', v: 1000 },
                ],
            },
            { d: '2026-11-27', casti: [{ tone: 'siet', v: 2000 }] },
            { d: '2026-11-28', casti: [{ tone: 'slnko', v: 5000 }] },
            { d: '2026-11-01', casti: [{ tone: 'slnko', v: 9000 }] },
        ],
        '2026-11-28',
        kwhDna,
    );
    assert.ok(m);
    assert.equal(m.stlpce.length, PANEL_DNI);
    assert.equal(m.stlpce[13].dnes, true);
    assert.deepEqual(m.stlpce[13].casti, [{ tone: 'slnko', h: 100 }]);
    // 25. 11. je jedenásty stĺpec (od 15. 11.): 3 + 1 kWh z 5 kWh.
    assert.deepEqual(m.stlpce[10].casti, [
        { tone: 'slnko', h: 60 },
        { tone: 'siet', h: 20 },
    ]);
    assert.deepEqual(m.stlpce[0].casti, [], 'deň mimo 14 dní a bez dát má nulu');
    assert.equal(m.popisky[0], '');
    assert.equal(m.popisky[1], 'Po');
    assert.equal(m.najviac, 'Najviac v stredu 25. 11.: 4,0 kWh');
    assert.equal(dniPanela([], '2026-11-28', kwhDna), null);
    assert.equal(dniPanela([{ d: '2026-11-28', casti: [{ tone: 'beh', v: 2 }] }], '2026-11-28', (n) => `${n}×`)?.najviac, '');
    assert.equal(PANEL_TEXTS.najviac('v piatok 4. 9.', '2×'), 'Najviac v piatok 4. 9.: 2×');
});

test('počty behov za 14 dní: Worker ich zráta, telefón prečistí', () => {
    const list = [
        { id: 'pracka', d: '2026-11-28', m: 600, k: 720 },
        { id: 'pracka', d: '2026-11-28', m: 800, k: 920 },
        { id: 'pracka', d: '2026-11-20', m: 600, k: 720 },
        { id: 'susicka', d: '2026-11-01', m: 600, k: 690 },
    ];
    const p = pocetBehov(list, '2026-11-28');
    assert.deepEqual(p.pracka, [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 2], '20. 11. je osem dní pred dneškom');
    assert.equal(p.susicka, undefined, 'beh mimo 14 dní sa nezráta');
    assert.deepEqual(pocetBehovZ({ ...p, bojler: p.pracka, umyvacka: [1, 2], susicka: Array(14).fill(-1) }), { pracka: p.pracka });
    assert.deepEqual(pocetBehovZ(null), {});
});

test('od Workera: dni bojlera a zmeraná energia zásuviek, starší Worker ich nemá', () => {
    const b = { kontaktAt: 1, rele: true, w: 2000, prahy: { zapKw: 2.3, vypKw: 2 }, den: null };
    assert.deepEqual(
        bojlerInfoZ({
            ...b,
            dni: [
                { d: '2026-11-27', wh: 4200, ws: 800 },
                { d: 'x', wh: 1 },
                { d: '2026-11-26', wh: 3000 },
            ],
        })?.dni,
        [
            { d: '2026-11-27', wh: 4200, ws: 800 },
            { d: '2026-11-26', wh: 3000 },
        ],
    );
    assert.equal(bojlerInfoZ(b)?.dni, undefined);
    assert.deepEqual(zasuvkyZ({ pracka: { at: 5, w: 2000, bezi: true, wh: 420, dnes: [{ m: 600, wh: 900 }, { m: 'x' }] } }), {
        pracka: { at: 5, w: 2000, bezi: true, wh: 420, dnes: [{ m: 600, wh: 900 }] },
    });
    assert.deepEqual(zasuvkyZ({ pracka: { at: 5, w: 3 } }), { pracka: { at: 5, w: 3, bezi: false } });
});
