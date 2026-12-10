// Denník dňa bojlera v paneli (docs/navrhy/bojler-hlasky.html, U3 + R1 + F2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DENNIK_TEXTS, dennikPanela } from '../shared/bojler-historia.js';
import { doOdberu, predOdberom } from '../shared/bojler-m2.js';
import { bojlerInfoZ } from '../shared/bojler.js';

const TZ = 'Europe/Bratislava';
// Streda 2. 12. 2026, 12:20 miestneho času.
const NOW = new Date('2026-12-02T11:20:00Z');
/** Minúta od epochy pre miestny čas. @param {string} iso */
const m = (iso) => Math.floor(Date.parse(iso) / 60000);
/** @type {import('../shared/bojler-historia.js').Buduce} */
const ZIADNE = { plan: null, planZdroj: null, odber: null, draha: null };
const K = { buduce: ZIADNE, hotovo: null, najnizsiaC: 45, odbery: [1080], zdroj: () => null };

/** Riadky bez čiary ako [čas, čo, prečo]. @param {ReturnType<typeof dennikPanela>} d */
const riadky = (d) => (d?.riadky ?? []).map((r) => ('cara' in r ? r.cara : [r.cas, r.co, r.preco]));

test('denník: dnešné zmeny od najnovšej, čo príde nad čiarou teraz, bodka zdroja', () => {
    /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */
    const h = [
        [m('2026-12-01T20:00:00+01:00'), 90, 600, 0, 'plny'],
        [m('2026-12-02T06:10:00+01:00'), 40, 430, 1, 'najnizsia'],
        [m('2026-12-02T06:15:00+01:00'), 42, 440, 1, 'najnizsia'],
        [m('2026-12-02T06:50:00+01:00'), 48, 480, 0, 'najnizsia'],
        [m('2026-12-02T11:15:00+01:00'), 48, 470, 1, 'slnko'],
        [m('2026-12-02T11:45:00+01:00'), 55, 520, 0, 'slnko'],
    ];
    const d = dennikPanela(h, NOW, TZ, {
        ...K,
        buduce: { plan: [780, 840], planZdroj: null, odber: { min: 1080, p: 70 }, draha: [1230, 1290] },
        zdroj: (min) => (min === 675 ? 'slnko' : null),
    });
    assert.deepEqual([d?.nazov, d?.pocet], [DENNIK_TEXTS.nazov, 'dnes 4 zmeny']);
    assert.deepEqual(riadky(d), [
        ['20:30', 'drahá sieť', 'do 21:30 zo siete nehreje'],
        ['18:00', 'zvyčajný odber', 'treba asi 70 %'],
        ['13:00', 'zapne podľa plánu', 'do 14:00'],
        'teraz 12:20',
        ['11:45', 'vypol', 'prebytok klesol pod polovicu príkonu'],
        ['11:15', 'zapol zo slnka pri 48 %', 'prebytok stačil na bojler'],
        ['06:50', 'vypol', 'voda má znova 48 °C'],
        ['06:10', 'zapol', 'voda klesla na 43 °C, pod najnižšiu 45 °C'],
    ]);
    const r = /** @type {any[]} */ (d?.riadky);
    assert.deepEqual(
        r.map((x) => x.zdroj),
        ['vt', null, null, undefined, null, 'slnko', null, 'siet'],
    );
    assert.deepEqual(
        r.map((x) => !!x.buduce),
        [true, true, true, false, false, false, false, false],
    );
});

test('denník: plán, čaká na plán, slnko neprišlo, hranica, termostat, ručne', () => {
    /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */
    const h = [
        [m('2026-12-02T07:00:00+01:00'), 30, null, 1, 'plan'],
        [m('2026-12-02T07:30:00+01:00'), 45, null, 0, 'caka'],
        [m('2026-12-02T09:00:00+01:00'), 45, null, 1, 'plan'],
        [m('2026-12-02T09:30:00+01:00'), 60, null, 0, 'bezSlnka'],
        [m('2026-12-02T10:00:00+01:00'), 60, null, 1, 'rucne'],
        [m('2026-12-02T10:10:00+01:00'), 60, null, 0, 'rucne'],
        [m('2026-12-02T10:20:00+01:00'), 60, null, 1, 'plny'],
        [m('2026-12-02T10:30:00+01:00'), 99, 600, 0, 'hranica'],
        [m('2026-12-02T10:40:00+01:00'), 99, null, 1, 'plan'],
        [m('2026-12-02T10:50:00+01:00'), 99, null, 0, 'plny'],
        [m('2026-12-02T11:00:00+01:00'), 99, null, 1, 'plan'],
        [m('2026-12-02T11:10:00+01:00'), 99, null, 0, 'najnizsia'],
        [m('2026-12-02T11:20:00+01:00'), 99, null, 1, 'plan'],
        [m('2026-12-02T11:30:00+01:00'), 99, null, 0, 'hranica'],
    ];
    const d = dennikPanela(h, NOW, TZ, { ...K, hotovo: 700, odbery: [], buduce: { ...ZIADNE, plan: [900, 960] } });
    assert.deepEqual(riadky(d).slice(1), [
        'teraz 12:20',
        ['11:40', 'termostat vypol', 'voda nahriata, teplotu môžeš upraviť na bojleri'],
        ['11:30', 'vypol', 'voda dosiahla hranicu z Nastavenia'],
        ['11:20', 'zapol podľa plánu pri 99 %', 'najlacnejší čas pred odberom'],
        ['11:10', 'vypol', 'voda je znova nad najnižšou'],
        ['11:00', 'zapol podľa plánu pri 99 %', 'najlacnejší čas pred odberom'],
        ['10:50', 'vypol', 'na zvyčajné odbery je teplej vody dosť'],
        ['10:40', 'zapol podľa plánu pri 99 %', 'najlacnejší čas pred odberom'],
        ['10:30', 'vypol', 'voda má 60 °C, hranica z Nastavenia'],
        ['10:20', 'zapol', 'bojler mal 60 %'],
        ['10:10', 'vypol', 'ručne v Shelly'],
        ['10:00', 'zapol ručne', 'riadi Shelly'],
        ['09:30', 'vypol', 'predpoveď sľubovala slnko, neprišlo – presunuté na 10:40'],
        ['09:00', 'zapol podľa plánu pri 45 %', 'najlacnejší čas pred odberom'],
        ['07:30', 'vypol', 'úsek plánu skončil, ďalší o 09:00'],
        ['07:00', 'zapol podľa plánu pri 30 %', 'najlacnejší čas pred odberom'],
    ]);
    // Bez ďalšieho plánu dnes: úsek plánu skončil bez času.
    const posledne = dennikPanela(h.slice(0, 2), NOW, TZ, { ...K, odbery: [1080] });
    assert.deepEqual(riadky(posledne).slice(1), [
        ['07:30', 'vypol', 'úsek plánu skončil'],
        ['07:00', 'zapol podľa plánu pri 30 %', 'najlacnejší čas pred večerom'],
    ]);
    assert.deepEqual(riadky(dennikPanela(h.slice(0, 4), NOW, TZ, K))[1], ['09:30', 'vypol', 'predpoveď sľubovala slnko, neprišlo']);
    // Bez zmien dnes aj bez toho, čo príde, nič; minulosť bez dneška len s budúcim riadkom.
    assert.equal(dennikPanela([], NOW, TZ, K), null);
    const len = dennikPanela([], NOW, TZ, { ...K, buduce: { ...ZIADNE, odber: { min: 1080, p: 40 } } });
    assert.deepEqual([len?.pocet, riadky(len)], ['', [['18:00', 'zvyčajný odber', 'treba asi 40 %'], 'teraz 12:20']]);
    // Čo už prešlo, nad čiaru nepatrí.
    assert.equal(
        dennikPanela([], NOW, TZ, { ...K, buduce: { plan: [700, 760], planZdroj: null, odber: { min: 600, p: 1 }, draha: [450, 510] } }),
        null,
    );
    assert.deepEqual([DENNIK_TEXTS.pocet(1), DENNIK_TEXTS.pocet(5)], ['dnes 1 zmena', 'dnes 5 zmien']);
});

test('odber slovom: pred večerom, do rána', () => {
    assert.deepEqual(
        [420, 720, 960, 1080, 1350].map((x) => [predOdberom(x), doOdberu(x)]),
        [
            ['ránom', 'rána'],
            ['obedom', 'obeda'],
            ['poobedím', 'poobedia'],
            ['večerom', 'večera'],
            ['nocou', 'noci'],
        ],
    );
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
