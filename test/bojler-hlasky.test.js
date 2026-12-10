// Hlášky panela Bojler dnes s údajmi z Workera (docs/navrhy/bojler-hlasky.html, druhá časť: W1 + S1 + Z1 + O1 + N1 + V1 + Ozn1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DAYS, ALL_MONTHS, SITE, TARIFF } from '../shared/config.js';
import { blokPlanu, odhadPct } from '../shared/bojler-m2.js';
import { bojlerInfoZ, zmenaOhrevu } from '../shared/bojler.js';
import { bojlerZmenaText } from '../shared/messages-oznamenia.js';
import { bojlerDetail } from '../shared/teraz-bojler.js';

const NOW = new Date('2026-11-15T13:00:00Z'); // 14:00 SEČ
const MIN = 60000;
const TZ = SITE.timezone;
const DEN = {
    den: '2026-11-15',
    behy: [{ od: 750, do: null, wh: 2200, whSiet: 220, e0: 2650, hrejeMin: 60 }],
    hotovo: null,
    posledneAt: NOW.getTime() - MIN,
};
/** Plán 15:00 - 15:30 (štvrťhodiny 60, 61), odber 18:00. */
const M2 = {
    pct: 40,
    plnyWh: 9000,
    rezim: 'ucenie',
    slnkoC: 75,
    najnizsiaC: 45,
    stvrte: [60, 61],
    odbery: [{ od: 1080, do: 1200, wh: 4500, f: 0.8 }],
    dalsi: { min: 1080, wh: 4500, zajtra: false },
    prac: [],
    vik: [],
    dni: 20,
    dniVik: 6,
};
const info = (/** @type {object} */ o = {}) =>
    /** @type {any} */ ({
        kontaktAt: NOW.getTime() - MIN,
        rele: false,
        w: 0,
        prebytokKw: 0,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: DEN,
        rucne: false,
        ...o,
    });
/** VT 13:30 - 15:00. @type {import('../shared/config.js').Tariff} */
const VT = {
    ...TARIFF,
    schedules: [
        {
            days: ALL_DAYS,
            months: ALL_MONTHS,
            changes: [
                { from: '00:00', band: 'nt' },
                { from: '13:30', band: 'vt' },
                { from: '15:00', band: 'nt' },
            ],
        },
    ],
};

test('úsek plánu a odhad percent v odbere (O1)', () => {
    assert.deepEqual(blokPlanu([62, 60, 61, 70], 0), [900, 945]);
    assert.deepEqual(blokPlanu([60, 61], 920), [915, 930]);
    assert.equal(blokPlanu([60, 61], 930), null);
    // 4 kWh + 2 štvrťhodiny po 550 Wh pred odberom = 5,1 kWh z 9 kWh; po odbere sa nerátajú, najviac 100 %.
    assert.equal(odhadPct({ E: 4000, plny: 9000, stvrte: [60, 61, 80], q0: 56, qOdber: 72, krokWh: 550 }), 57);
    assert.equal(odhadPct({ E: 8800, plny: 9000, stvrte: [60, 61], q0: 56, qOdber: 72, krokWh: 550 }), 100);
    assert.equal(odhadPct({ E: 1, plny: 0, stvrte: [], q0: 0, qOdber: 1, krokWh: 1 }), 0);
});

test('stav od Workera: nové polia M2 len platné', () => {
    const b = bojlerInfoZ({
        kontaktAt: 1,
        rele: false,
        w: 0,
        m2: {
            ...M2,
            dalsi: { ...M2.dalsi, pct: 55 },
            slnecne: [60, 'x', 200],
            zajtraStvrte: [16, 17],
            navyse: true,
            dohrev: 'nie',
            dovod: 'vt',
        },
    });
    const m = /** @type {import('../shared/bojler.js').BojlerM2} */ (b?.m2);
    assert.deepEqual([m.dalsi?.pct, m.slnecne, m.zajtraStvrte, m.navyse, m.dohrev, m.dovod], [55, [60], [16, 17], true, undefined, 'vt']);
    const stary = /** @type {import('../shared/bojler.js').BojlerM2} */ (bojlerInfoZ({ kontaktAt: 1, rele: false, w: 0, m2: M2 })?.m2);
    assert.deepEqual([stary.slnecne, stary.dalsi?.pct], [undefined, undefined]);
});

test('riadok stavu: nad plný, dohrev, drahá sieť zastavila ohrev (N1, V1)', () => {
    const hreje = { rele: true, w: 2200 };
    const pod = (/** @type {object} */ m, /** @type {object} */ o = {}, t = /** @type {any} */ (null)) =>
        bojlerDetail(info({ m2: { ...M2, ...m }, ...o }), NOW, TZ, null, t).pod;
    assert.equal(pod({ dovod: 'slnko', navyse: true }, hreje), 'Hreje navyše zo slnka, najviac do 75 °C · 2,2 kW');
    assert.equal(pod({ dovod: 'plan', dohrev: true }, { ...hreje, hranica: 60 }), 'Dohrieva po pláne, kým voda nemá 60 °C · 2,2 kW');
    assert.equal(pod({ dovod: 'plan', dohrev: true }, hreje), 'Dohrieva po pláne, kým voda nie je nahriata · 2,2 kW');
    assert.equal(pod({ dovod: 'vt' }, {}, VT), 'Nehreje · drahá sieť do 15:00');
    assert.equal(pod({ dovod: 'vt' }), 'Nehreje · drahá sieť', 'bez tarify bez času');
});

test('veta: zdroj úseku plánu, zajtrajší plán, nestihne (S1, Z1, O1)', () => {
    const veta = (/** @type {object} */ m, t = /** @type {any} */ (VT)) =>
        bojlerDetail(info({ m2: { ...M2, ...m } }), NOW, TZ, null, t).veta;
    assert.equal(veta({ slnecne: [60, 61] }), 'plného bojlera, na večer treba asi 50 %. Dohreje 15:00 – 15:30 zo slnka.');
    assert.equal(veta({ slnecne: [60] }), 'plného bojlera, na večer treba asi 50 %. Dohreje 15:00 – 15:30 v lacnej sieti.');
    assert.equal(veta({ slnecne: [] }, null), 'plného bojlera, na večer treba asi 50 %. Dohreje 15:00 – 15:30.', 'jedna sieť bez slova');
    assert.equal(veta({}), 'plného bojlera, na večer treba asi 50 %. Dohreje 15:00 – 15:30.', 'starší Worker');
    const zajtra = { stvrte: [], dalsi: { min: 420, wh: 2700, zajtra: true }, pct: 10 };
    assert.equal(
        veta({ ...zajtra, zajtraStvrte: [16, 17, 18, 19] }),
        'plného bojlera, zajtra ráno treba asi 30 %. Dohreje 04:00 – 05:00 v lacnej sieti.',
    );
    assert.equal(veta({ ...zajtra, zajtraStvrte: [16] }, null), 'plného bojlera, zajtra ráno treba asi 30 %. Dohreje 04:00 – 04:15.');
    assert.equal(veta({ ...zajtra, zajtraStvrte: [] }), 'plného bojlera, zajtra ráno treba asi 30 %.');
    assert.equal(
        veta({ dalsi: { ...M2.dalsi, pct: 45 } }),
        'plného bojlera, na večer treba 50 %, do 18:00 bude asi 45 %. Dnes sa bojler nestihne nahriať na nastavenú teplotu.',
    );
    assert.equal(
        veta({ dalsi: { ...M2.dalsi, pct: 60 }, slnecne: [] }),
        'plného bojlera, na večer treba asi 50 %. Dohreje 15:00 – 15:30 v lacnej sieti.',
    );
});

test('denník: budúci ohrev so zdrojom a vypnutie v drahej sieti (S1, V1)', () => {
    const h = /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */ ([
        [Math.floor(Date.parse('2026-11-15T12:30:00+01:00') / MIN), 30, null, 1, 'plan'],
        [Math.floor(Date.parse('2026-11-15T13:30:00+01:00') / MIN), 45, null, 0, 'vt'],
    ]);
    const dennik = (/** @type {object} */ m, t = /** @type {any} */ (VT)) =>
        bojlerDetail(info({ m2: { ...M2, ...m }, historia: h }), NOW, TZ, null, t).dennik?.riadky.map((r) =>
            'cara' in r ? r.cara : `${r.cas} ${r.zdroj} ${r.co} | ${r.preco}`,
        );
    assert.deepEqual(dennik({ slnecne: [60, 61] }), [
        '18:00 null zvyčajný odber | treba asi 50 %',
        '15:00 slnko zapne podľa plánu | zo slnka, ak príde prebytok',
        'teraz 14:00',
        '13:30 null vypol | začala drahá sieť, do 15:00 nehreje',
        '12:30 slnko zapol podľa plánu pri 30 % | najlacnejší čas pred večerom',
    ]);
    assert.equal(dennik({ slnecne: [] })?.[1], '15:00 siet zapne podľa plánu | v lacnej sieti');
    // Bez tarify drahú sieť nepozná: bez času.
    assert.equal(dennik({ slnecne: [] }, null)?.[3], '13:30 null vypol | začala drahá sieť');
});

test('oznámenie: zapol podľa plánu pred odberom do konca úseku, vypol pre drahú sieť (Ozn1, V1)', () => {
    const z = { zapol: true, dovod: /** @type {const} */ ('plan'), kw: null };
    assert.equal(bojlerZmenaText({ ...z, odber: 1080, koniec: 840 }).body, 'Hreje v najlacnejšom čase pred večerom, do 14:00.');
    assert.equal(bojlerZmenaText({ ...z, odber: null, koniec: 840 }).body, 'Hreje v najlacnejšom čase, do 14:00.');
    assert.equal(bojlerZmenaText(z).body, 'Hreje v najlacnejšom čase, aby bola voda pripravená.');
    const b = (/** @type {boolean} */ rele, /** @type {string} */ dovod, /** @type {string | null} */ hrialo) =>
        /** @type {any} */ ({ kontaktAt: 1, rele, w: rele ? 2200 : 0, prebytokKw: 0, rucne: false, m2: { ...M2, dovod, hrialo } });
    const vypol = zmenaOhrevu(b(true, 'najnizsia', 'najnizsia'), b(false, 'vt', 'najnizsia'));
    assert.equal(vypol?.dovod, 'draha');
    assert.equal(bojlerZmenaText(/** @type {any} */ (vypol)).body, 'Začala drahá sieť, zo siete teraz nehreje.');
});
