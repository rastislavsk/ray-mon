import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pocetBehov, pocetBehovZ } from '../shared/bezi.js';
import { bojlerInfoZ } from '../shared/bojler.js';
import { PANEL_DNI } from '../shared/config.js';
import {
    casti,
    ciarySkaly,
    dniPanela,
    krivkaVyroby,
    krokSkaly,
    kwhDna,
    PANEL_TEXTS,
    rozlozCiary,
    skala,
    skalaKw,
    spoluKwh,
    uhniPopisky,
} from '../shared/teraz-panel.js';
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

test('dniPanela: 14 dní končiacich dneškom, časti v % vrchu skaly, najviac bez dneška', () => {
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
    // Najviac 5 kWh - vrch o 10 % vyššie (5,5 kWh), čiary 2 a 4 pod ním.
    assert.deepEqual(m.stlpce[13].casti, [{ tone: 'slnko', h: 90.9 }]);
    assert.deepEqual(
        m.skala.map((c) => [c.y, c.v, c.jed]),
        [
            [63.64, '2', ''],
            [27.27, '4', 'kWh'],
        ],
    );
    // 25. 11. je jedenásty stĺpec (od 15. 11.): 3 + 1 kWh z 5,5 kWh.
    assert.deepEqual(m.stlpce[10].casti, [
        { tone: 'slnko', h: 54.5 },
        { tone: 'siet', h: 18.2 },
    ]);
    // 60 kWh nabíjania: vrch 66 kWh, nie 100 (čiary 20, 40, 60).
    const auto = dniPanela([{ d: '2026-11-27', casti: [{ tone: 'siet', v: 60000 }] }], '2026-11-28', kwhDna);
    assert.deepEqual(auto?.stlpce[12].casti, [{ tone: 'siet', h: 90.9 }]);
    assert.deepEqual(
        auto?.skala.map((c) => c.v),
        ['20', '40', '60'],
    );
    // Počty behov po celých: jeden beh má čiaru len pri 1, nie pri 0,5.
    const behy = dniPanela([{ d: '2026-11-27', casti: [{ tone: 'beh', v: 1 }] }], '2026-11-28', (n) => `${n}×`, {
        jed: '×',
        delitel: 1,
        minKrok: 1,
    });
    assert.deepEqual(
        behy?.skala.map((c) => [c.v, c.jed]),
        [['1', '×']],
    );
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

// Skala grafov v paneloch (docs/navrhy/teraz-grafy-skala.html, S2 + Kolo 3).

test('skala: okrúhly krok 1 - 2 - 5, najviac tri čiary, vrch zaokrúhlený nahor, jednotka pri hornej', () => {
    assert.deepEqual([0.3, 2.3, 5, 7.2, 40, 850].map(krokSkaly), [0.1, 1, 2, 5, 20, 500]);
    assert.deepEqual(skala(2.3, 'kW'), {
        hore: 3,
        ciary: [
            { y: 66.67, v: '1', jed: '' },
            { y: 33.33, v: '2', jed: '' },
            { y: 0, v: '3', jed: 'kW' },
        ],
    });
    assert.deepEqual(skala(2.3, 'kWh', { lenHore: true }).ciary, [{ y: 0, v: '3', jed: 'kWh' }]);
    assert.deepEqual(
        skala(1.5, 'kW').ciary.map((c) => c.v),
        ['0,5', '1', '1,5'],
    );
});

test('skalaKw: krivky majú nad vrchom desatinu výšky, pod 1 kW vo W', () => {
    assert.deepEqual(skalaKw(1.8), {
        hore: 2,
        ciary: [
            { y: 55, v: '1', jed: '' },
            { y: 10, v: '2', jed: 'kW' },
        ],
    });
    const w = skalaKw(0.085);
    assert.equal(w.hore, 0.1);
    assert.deepEqual(
        w.ciary.map((c) => [c.v, c.jed]),
        [
            ['50', ''],
            ['100', 'W'],
        ],
    );
    // Krivka v tej istej mierke: 1,8 kW pri vrchu 2 kW je 7,6 z 40.
    assert.equal(krivkaVyroby([1.8, 0], 2), 'M0 40 L0.5 7.6 L1.5 40 L96 40 Z');
});

test('ciarySkaly: teplota s dnom mimo nuly má čiaru aj pri dne, keď je okrúhle', () => {
    assert.deepEqual(
        ciarySkaly({ dole: -5, hore: 10, krok: krokSkaly(15), jed: '°C' }).map((c) => [c.y, c.v, c.jed]),
        [
            [100, '-5', ''],
            [66.67, '0', ''],
            [33.33, '5', ''],
            [0, '10', '°C'],
        ],
    );
    assert.deepEqual(
        ciarySkaly({ dole: 30, hore: 70, krok: krokSkaly(40), jed: '°C' }).map((c) => c.v),
        ['40', '60'],
    );
});

test('rozlozCiary: čiara skaly pri čiare s popiskom vypadne, popisok ide pod čiaru, keď nad ňou niečo leží', () => {
    const sk = ciarySkaly({ dole: 30, hore: 70, krok: 20, jed: '°C' }); // 40, 60 → 75, 25 %
    // Výška 104 px. Hranica 60 °C (25 %, 26 px) skryje čiaru 60. Najnižšie 55 °C (37,5 %, 39 px): nad ňou je čiara
    // hranice - popisok ide pod svoju čiaru.
    const r = rozlozCiary({
        hPx: 104,
        skala: sk,
        ciary: [
            { id: 'ciel', y: 25 },
            { id: 'dno', y: 37.5 },
        ],
    });
    assert.deepEqual(
        r.skala.map((c) => [c.v, c.jed]),
        [['40', '°C']],
        'jednotka prejde na čiaru, ktorá ostala',
    );
    assert.deepEqual(
        r.ciary.map((c) => [c.id, c.pod]),
        [
            ['ciel', false],
            ['dno', true],
        ],
    );
    // Najnižšie 45 °C (65 px): nad ňou voľno - popisok hore, čiara 40 (78 px) ostane.
    assert.deepEqual(rozlozCiary({ hPx: 104, skala: sk, ciary: [{ y: 62.5 }] }).ciary[0].pod, false);
    // Prekáža všade (krivka nad aj pod čiarou): popisok ostane hore a čiara skaly v jeho pásme vypadne.
    const sk10 = ciarySkaly({ dole: 30, hore: 70, krok: 10, jed: '°C' }); // 30 … 70 po 10
    const k = rozlozCiary({ hPx: 104, skala: sk10, ciary: [{ y: 62.5 }], krivka: () => [57, 70] });
    assert.equal(k.ciary[0].pod, false);
    assert.deepEqual(
        k.skala.map((c) => c.v),
        ['30', '40', '60', '70'],
    );
});

test('uhniPopisky: popisok mimo čiary a mimo druhého popisku, posun o najmenej', () => {
    // Výška 96 px, text 15 px: 22,1 °C pri 22,9 % leží na čiare nastavenej teploty (23,96 %) - posunie sa.
    const [a, b] = uhniPopisky(
        [
            { id: 'doma', y: 22.9 },
            { id: 'vonku', y: 70 },
        ],
        [23.96, 60],
        96,
    );
    assert.ok(Math.abs(((a.y - 23.96) * 96) / 100) >= 7.5, 'doma ďalej než polovica textu od čiary');
    assert.equal(b.y, 70, 'vonku nikde nezavadzia');
    const [c, d] = uhniPopisky([{ y: 50 }, { y: 52 }], [], 96);
    assert.equal(c.y, 50);
    assert.ok(Math.abs(d.y - c.y) * 0.96 >= 15, 'druhý popisok o výšku textu ďalej');
});
