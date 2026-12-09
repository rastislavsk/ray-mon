// Karta Teraz a bojler na prebytky: smer toku, dlaždica a panel Bojler dnes (shared/teraz-bojler.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DAYS, ALL_MONTHS, SITE, TARIFF } from '../shared/config.js';
import {
    bojlerDetail,
    bojlerDlazdica,
    bojlerDrahaDnes,
    bojlerRiadeny,
    TERAZ_BOJLER_TEXTS,
    tokDetail,
    tokSiete,
} from '../shared/teraz-bojler.js';

const NOW = new Date('2026-11-15T13:00:00Z'); // 14:00 SEČ
const MIN = 60000;
const TZ = SITE.timezone;
const PRAHY = { zapKw: 2.3, vypKw: 2 };
/** Dva behy: prvý zo slnka, druhý beží od 12:30 a časť bola zo siete. */
const DEN = {
    den: '2026-11-15',
    behy: [
        { od: 640, do: 685, wh: 1650, whSiet: 0, e0: 1000, hrejeMin: 45 },
        { od: 750, do: null, wh: 2200, whSiet: 220, e0: 2650, hrejeMin: 60 },
    ],
    hotovo: null,
    posledneAt: NOW.getTime() - MIN,
};
const info = (/** @type {object} */ o = {}) => ({
    kontaktAt: NOW.getTime() - MIN,
    rele: true,
    w: 2210,
    prebytokKw: 2.6,
    prahy: PRAHY,
    den: DEN,
    rucne: false,
    ...o,
});

/** VT 13:00 - 14:00, inak NT. @type {import('../shared/config.js').Tariff} */
const VT = {
    ...TARIFF,
    schedules: [
        {
            days: ALL_DAYS,
            months: ALL_MONTHS,
            changes: [
                { from: '00:00', band: 'nt' },
                { from: '13:00', band: 'vt' },
                { from: '14:00', band: 'nt' },
            ],
        },
    ],
};

test('dlaždica Bojler: červená časť pásika - odber zo siete behov v drahom pásme, bez štvrťhodín rozložený na čas behu', () => {
    const vt = VT;
    // Druhý beh 12:30 - 14:00 (teraz) vzal zo siete 220 Wh, dve tretiny jeho času je VT: 147 Wh z 3850 Wh dňa.
    assert.equal(bojlerDrahaDnes(info(), NOW, TZ, vt), 4);
    assert.equal(bojlerDrahaDnes(info(), NOW, TZ, TARIFF), 0, 'cez deň NT');
    assert.equal(bojlerDrahaDnes(info({ den: null }), NOW, TZ, vt), 0, 'dnes nehrial');
});

test('smer toku: do siete, zo siete, okolo nuly a bez elektromera nič', () => {
    assert.deepEqual(tokSiete(0.4), { smer: 'von', kw: '0,4 kW', slovo: 'do siete' });
    assert.deepEqual(tokSiete(-1.409), { smer: 'dnu', kw: '1,4 kW', slovo: 'zo siete' });
    assert.equal(tokSiete(0.02), null);
    assert.equal(tokSiete(null), null);
    assert.equal(tokSiete(undefined), null);
});

test('panel Elektrina teraz: panely, dom a sieť, bodky rýchlejšie pri väčšom toku', () => {
    const at = NOW.getTime() - 2 * MIN;
    /** @param {number | null} vyrobaKw @param {number} sietKw */
    const detail = (vyrobaKw, sietKw) =>
        /** @type {NonNullable<ReturnType<typeof tokDetail>>} */ (tokDetail({ vyrobaKw, sietKw, meraneAt: at }, NOW, TZ));
    const von = detail(6.4, 2.4);
    assert.deepEqual(
        von.uzly.map((u) => [u.id, u.kw, u.l]),
        [
            ['slnko', '6,4 kW', 'panely'],
            ['dom', '4,0 kW', 'dom'],
            ['stlp', '2,4 kW', 'do siete'],
        ],
    );
    assert.equal(von.smer, 'von');
    assert.equal(von.popis, 'panely 6,4 kW, dom 4,0 kW, do siete 2,4 kW');
    assert.equal(von.pod, 'meranie elektromera o 13:58');
    // Odber: dom berie zo slnka aj zo siete.
    const dnu = detail(0.8, -1.2);
    assert.deepEqual([dnu.smer, dnu.uzly[1].kw, dnu.uzly[2].l], ['dnu', '2,0 kW', 'zo siete']);
    assert.ok(von.krokSiet < dnu.krokSiet, '2,4 kW tečie rýchlejšie ako 1,2 kW');
    assert.equal(detail(20, 15).krokSiet, 0.35, 'najrýchlejšie');
    // V noci po prvom vedení nič netečie, výroba bez údaja je nula.
    const noc = detail(null, -0.3);
    assert.deepEqual([noc.krokSlnko, noc.uzly[0].kw, noc.uzly[1].kw], [null, '0,0 kW', '0,3 kW']);
    assert.equal(tokDetail({ vyrobaKw: 3, sietKw: 0.01, meraneAt: at }, NOW, TZ), null);
    assert.equal(tokDetail({ vyrobaKw: 3, sietKw: null, meraneAt: at }, NOW, TZ), null);
});

test('riadi zásuvka: len keď sa ozvala za posledný deň', () => {
    assert.equal(bojlerRiadeny(null, NOW), false);
    assert.equal(bojlerRiadeny(info(), NOW), true);
    assert.equal(bojlerRiadeny(info({ kontaktAt: NOW.getTime() - 25 * 60 * MIN }), NOW), false);
});

test('dlaždica: hreje zo slnka, hreje so sieťou, čaká, nahriata, mlčí - meno Bojler a odrážky', () => {
    assert.deepEqual(bojlerDlazdica(info(), NOW, TZ), {
        tone: 'go',
        riadi: 'bezi',
        velky: '2,2 kW',
        meno: 'Bojler',
        odr: ['hreje zo slnka', 'od 12:30'],
        // Na dlaždici len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): dnešné kWh.
        mv: [{ zn: 'kwh', t: '3,9 kWh' }],
        podiel: 94,
    });
    const oblak = bojlerDlazdica(info({ prebytokKw: 1.2, den: null }), NOW, TZ);
    assert.deepEqual([oblak.tone, oblak.odr], ['next', ['hreje aj zo siete']]);
    // Pásik: koľko dnes išlo zo slnka; kým dnes nehrial, je prázdny.
    assert.equal(oblak.podiel, null);
    // Veľké číslo je odber bojlera, prebytok, pri ktorom zapne, je v odrážke.
    assert.deepEqual(bojlerDlazdica(info({ rele: false, w: 0, prebytokKw: -0.4 }), NOW, TZ), {
        tone: 'next',
        riadi: 'caka',
        velky: '0 kW',
        meno: 'Bojler',
        odr: ['nehreje'],
        // Pod menom dnešné kWh, nie prah v kW - vyzeral ako výkon bojlera.
        mv: [{ zn: 'kwh', t: '3,9 kWh' }],
        podiel: 94,
    });
    // Keď plán vie, kedy zásuvka zapne, je pod menom čas.
    const plan = { zapne: 690, dohreje: null, nahriaty: false };
    assert.deepEqual(bojlerDlazdica(info({ rele: false, w: 0, prebytokKw: -0.4 }), NOW, TZ, plan).mv, [
        { zn: 'kwh', t: '3,9 kWh' },
        { zn: 'start', t: '11:30' },
    ]);
    // Kým dnes nehrial, nula kWh nič nepovie: len čas, bez plánu nič.
    assert.deepEqual(bojlerDlazdica(info({ rele: false, w: 0, prebytokKw: -0.4, den: null }), NOW, TZ, plan).mv, [
        { zn: 'start', t: '11:30' },
    ]);
    assert.deepEqual(bojlerDlazdica(info({ rele: false, w: 0, prebytokKw: -0.4, den: null }), NOW, TZ).mv, []);
    const hotovo = bojlerDlazdica(info({ w: 3, den: { ...DEN, hotovo: 835 } }), NOW, TZ);
    // Bez teplomera je veľké číslo kWh zo slnka a pod menom, kedy bola voda nahriata.
    assert.deepEqual(
        [hotovo.tone, hotovo.velky, hotovo.odr, hotovo.mv],
        ['tiche', '3,6 kWh', ['nahriata o 13:55', 'dnes zo slnka'], [{ zn: 'koniec', t: '13:55' }]],
    );
    // Záznam zo včera sa nepočíta.
    const vcera = bojlerDlazdica(info({ w: 3, den: { ...DEN, den: '2026-11-14' } }), NOW, TZ);
    assert.deepEqual([vcera.velky, vcera.odr, vcera.mv], ['0,0 kWh', ['nahriata', 'dnes zo slnka'], []]);
    // Tichá zásuvka.
    assert.deepEqual(bojlerDlazdica(info({ kontaktAt: NOW.getTime() - 18 * MIN }), NOW, TZ), {
        tone: 'chyba',
        riadi: 'mlci',
        zn: 'ticho',
        velky: '18 min',
        meno: 'Bojler',
        odr: ['zásuvka mlčí', 'skript alebo Wi-Fi'],
        mv: [],
        podiel: 94,
    });
    assert.equal(bojlerDlazdica(info({ kontaktAt: NOW.getTime() - 130 * MIN }), NOW, TZ).velky, '2 h');
});

test('ručný režim: dlaždica na skle bez rady so značkou ručne - hreje, voda nahriata, vypnutý; mlčí ako vždy', () => {
    const rucne = (/** @type {object} */ o = {}) => bojlerDlazdica(info({ rucne: true, ...o }), NOW, TZ);
    assert.deepEqual(rucne(), {
        tone: 'tiche',
        riadi: 'bezi',
        velky: '2,2 kW',
        meno: 'Bojler',
        odr: ['hreje', 'od 12:30'],
        mv: [{ zn: 'kwh', t: '3,9 kWh' }],
        podiel: 94,
    });
    assert.deepEqual(rucne({ den: null }).odr, ['hreje']);
    // Termostat vypol: veľké číslo je odber teraz, dnešné kWh spolu (zo slnka aj zo siete) v odrážke.
    assert.deepEqual(rucne({ w: 3 }), {
        tone: 'tiche',
        riadi: 'caka',
        velky: '0,0 kW',
        meno: 'Bojler',
        odr: ['nahriata', 'dnes 3,9 kWh'],
        mv: [{ zn: 'kwh', t: '3,9 kWh' }],
        podiel: 94,
    });
    assert.deepEqual(rucne({ w: 3, den: null }).odr, ['nahriata', 'dnes 0,0 kWh']);
    const vyp = { rele: false, w: 0, den: { ...DEN, behy: [DEN.behy[0]] } };
    assert.deepEqual(rucne(vyp), {
        tone: 'tiche',
        riadi: 'vyp',
        velky: '0 kW',
        meno: 'Bojler',
        odr: ['vypnutý', 'od 11:25'],
        mv: [{ zn: 'kwh', t: '1,6 kWh' }],
        podiel: 100,
    });
    assert.deepEqual(rucne({ rele: false, w: 0, den: null }).odr, ['vypnutý']);
    const ticho = rucne({ kontaktAt: NOW.getTime() - 18 * MIN });
    assert.equal(ticho.odr[0], 'zásuvka mlčí');
});

test('Čo riadi bojler? (Shelly / Ray-mon): riadok pod nadpisom a prepínač s popisom', () => {
    const auto = bojlerDetail(info(), NOW, TZ);
    assert.deepEqual(auto.rezim, { rucne: false, popis: TERAZ_BOJLER_TEXTS.rezim.popisAppka });
    const r = bojlerDetail(info({ rucne: true }), NOW, TZ);
    // Riadok stavu povie, že riadi Shelly (docs/navrhy/bojler-hlasky.html); na jeho konci je príkon zásuvky.
    assert.equal(r.pod, 'Hreje od 12:30 · riadi Shelly · 2,2 kW');
    assert.deepEqual([TERAZ_BOJLER_TEXTS.rezim.riadi(true), TERAZ_BOJLER_TEXTS.rezim.riadi(false)], ['riadi Shelly', 'riadi Ray-mon']);
    assert.equal(r.rezim.rucne, true);
    assert.match(r.rezim.popis, /appke Shelly/);
    assert.deepEqual(
        [TERAZ_BOJLER_TEXTS.rezim.nazov, TERAZ_BOJLER_TEXTS.rezim.rucne, TERAZ_BOJLER_TEXTS.rezim.appka],
        ['Čo riadi bojler?', 'Shelly', 'Ray-mon'],
    );
    assert.deepEqual(
        [TERAZ_BOJLER_TEXTS.rezim.ulozene(true), TERAZ_BOJLER_TEXTS.rezim.ulozene(false)],
        ['Uložené · riadi Shelly', 'Uložené · riadi Ray-mon'],
    );
    const vyp = bojlerDetail(info({ rucne: true, rele: false, w: 0, den: { ...DEN, behy: [DEN.behy[0]] } }), NOW, TZ);
    assert.equal(vyp.pod, 'Vypnutý od 11:25 · riadi Shelly');
    assert.equal(bojlerDetail(info({ rucne: true, rele: false, w: 0, den: null }), NOW, TZ).pod, 'Vypnutý · riadi Shelly');
    assert.equal(bojlerDetail(info({ den: null }), NOW, TZ).pod, 'Hreje · 2,2 kW');
});

test('panel Bojler dnes (A): pás na osi 0 - 24 h, energia podľa zdroja a behy', () => {
    const d = bojlerDetail(info(), NOW, TZ);
    assert.equal(d.nadpis, 'Bojler');
    assert.equal(d.pod, 'Hreje od 12:30 · 2,2 kW');
    // Súčet zo zaokrúhlených častí: 3,6 + 0,2.
    assert.equal(d.spolu, '3,8 kWh');
    // Bez tarify (či pri jednosadzbovej) je sieť jedna časť.
    assert.deepEqual(
        d.energia.map((c) => [c.tone, c.v, c.l]),
        [
            ['slnko', '3,6 kWh', 'slnko'],
            ['siet', '0,2 kWh', 'sieť'],
        ],
    );
    assert.equal(d.hrial, '2× zapnutý · hrial 1 h 45 min');
    assert.equal(d.behyNadpis, 'Behy');
    assert.equal(d.behyPocet, '2 dnes');
    assert.deepEqual(d.behy, [
        {
            cas: '10:40 – 11:25',
            kwh: '1,6 kWh',
            casti: [
                { tone: 'slnko', wh: 1650 },
                { tone: 'siet', wh: 0 },
            ],
            sr: '1,6 kWh zo slnka',
        },
        {
            cas: '12:30 – teraz',
            kwh: '2,2 kWh',
            casti: [
                { tone: 'slnko', wh: 1980 },
                { tone: 'siet', wh: 220 },
            ],
            sr: '2,0 kWh zo slnka, 0,2 kWh zo siete',
        },
    ]);
    // Pás 0-24 h ako krivka teploty: prvý beh celý zo slnka, druhý zo slnka a na konci 10 % zo siete; teraz 14:00.
    assert.equal(d.pas.teraz, 58.33);
    assert.deepEqual(
        d.pas.useky.map((u) => u.tone),
        ['slnko', 'slnko', 'siet'],
    );
    assert.deepEqual(d.pas.useky[0], { left: 44.44, width: 3.13, tone: 'slnko' });
    assert.deepEqual(
        d.pas.ticks.map((t) => t.label),
        ['0', '6', '12', '18', '24'],
    );
    // Tarifa s drahým pásmom: tretia časť VT, bez štvrťhodín odhadom (dve tretiny druhého behu sú VT).
    const vt = bojlerDetail(info(), NOW, TZ, null, VT);
    assert.deepEqual(
        vt.energia.map((c) => [c.tone, c.v, c.l]),
        [
            ['slnko', '3,6 kWh', 'slnko'],
            ['siet', '0,1 kWh', 'sieť'],
            ['vt', '0,1 kWh', 'drahá sieť'],
        ],
    );
    assert.equal(vt.behy[1].sr, '2,0 kWh zo slnka, 0,1 kWh zo siete, 0,1 kWh zo siete v drahom pásme');
});

test('panel so štvrťhodinami (D2): VT presne, sieť na páse tam, kde naozaj bola', () => {
    // Beh 12:30 - teraz (14:00) po štvrťhodinách, zo siete len 13:15 - 13:30 a 13:45 - 14:00 (obe VT).
    const q = /** @type {Array<[number, number]>} */ ([
        [370, 0],
        [370, 0],
        [370, 0],
        [370, 120],
        [370, 0],
        [350, 100],
    ]);
    const beh = { od: 750, do: null, wh: 2200, whSiet: 220, e0: 2650, hrejeMin: 60, q };
    const b = info({ den: { ...DEN, behy: [DEN.behy[0], beh] } });
    const d = bojlerDetail(b, NOW, TZ, null, VT);
    assert.deepEqual(
        d.energia.map((c) => c.v),
        ['3,6 kWh', '0,0 kWh', '0,2 kWh'],
    );
    assert.equal(bojlerDrahaDnes(b, NOW, TZ, VT), 6, 'všetkých 220 Wh zo siete bolo vo VT');
    assert.equal(bojlerDrahaDnes(b, NOW, TZ, TARIFF), 0);
    // Na páse: prvý beh, slnko druhého, VT na konci štvrťhodiny 13:15, slnko, VT na konci poslednej.
    assert.deepEqual(
        d.pas.useky.map((u) => u.tone),
        ['slnko', 'slnko', 'vt', 'slnko', 'vt'],
    );
    // Štvrťhodina bez energie (voda nahriata) je sivá.
    const nahriata = bojlerDetail(info({ den: { ...DEN, behy: [{ ...beh, q: [...q.slice(0, 5), [0, 0]] }] } }), NOW, TZ);
    assert.equal(nahriata.pas.useky.at(-1)?.tone, 'hotovo');
    // Bez drahého pásma je to bežná sieť.
    assert.deepEqual(
        bojlerDetail(b, NOW, TZ, null, TARIFF).pas.useky.map((u) => u.tone),
        ['slnko', 'slnko', 'siet', 'slnko', 'siet'],
    );
});

test('panel: nahriata voda, mlčiaca zásuvka a deň bez behov', () => {
    const hotovo = bojlerDetail(info({ w: 2, den: { ...DEN, hotovo: 835 } }), NOW, TZ);
    // Relé zapnuté, bojler neberie: vypol termostat, nie appka.
    assert.equal(hotovo.pod, 'Termostat bojlera (nie appka) vypol o 13:55. Teplotu môžeš upraviť na bojleri.');
    // Relé ostalo zapnuté, beh je otvorený: koniec je čas nahriatia, nie „teraz“.
    assert.equal(hotovo.behy[1].cas, '12:30 – 13:55');
    assert.equal(bojlerDetail(info({ w: 2 }), NOW, TZ).behy[1].cas, '12:30 – teraz', 'nahriatie bez času v zázname');
    assert.deepEqual(hotovo.pas.useky.at(-1)?.tone, 'hotovo');
    const mlci = bojlerDetail(info({ kontaktAt: NOW.getTime() - 20 * MIN }), NOW, TZ);
    assert.deepEqual([mlci.pod, mlci.behy[1].cas], ['Zásuvka sa neozýva od 13:40 · nevieme, či hreje', '12:30 – 13:40']);
    const vcera = bojlerDetail(info({ kontaktAt: NOW.getTime() - 22 * 60 * MIN }), NOW, TZ);
    assert.equal(vcera.pod, 'Zásuvka sa neozýva od 14. 11. 16:00 · nevieme, či hreje');
    const caka = bojlerDetail(info({ rele: false, w: 0, den: { ...DEN, behy: [DEN.behy[0]] } }), NOW, TZ);
    assert.equal(caka.pod, 'Čaká na prebytok');
    const nic = bojlerDetail(info({ rele: false, w: 0, den: null }), NOW, TZ);
    assert.deepEqual([nic.pod, nic.behy, nic.hrial, nic.energia.map((c) => c.v)], ['Dnes ešte nehrial', [], '', ['0,0 kWh', '0,0 kWh']]);
    // Na osi 0 - 24 h je teraz vždy, aj večer.
    assert.equal(bojlerDetail(info({ den: null }), new Date('2026-11-15T20:00:00Z'), TZ).pas.teraz, 87.5);
});

test('teplomer (T1): veľké číslo je teplota vody, kým ju zásuvka hlási; nahriata má kWh zo slnka v odrážke', () => {
    const voda = { t: 52.4, at: NOW.getTime() - MIN };
    assert.equal(bojlerDlazdica(info({ voda }), NOW, TZ).velky, '52 °C');
    assert.equal(bojlerDlazdica(info({ voda, rele: false, w: 0 }), NOW, TZ).velky, '52 °C');
    assert.equal(bojlerDlazdica(info({ voda, rucne: true }), NOW, TZ).velky, '52 °C');
    const hotovo = bojlerDlazdica(info({ voda, w: 3, den: { ...DEN, hotovo: 835 } }), NOW, TZ);
    assert.deepEqual([hotovo.velky, hotovo.odr], ['52 °C', ['nahriata o 13:55', 'dnes 3,6 kWh zo slnka']]);
    // Stará teplota (teplomer mlčí) sa neukáže, mlčiaca zásuvka ukazuje ticho ako vždy.
    assert.equal(bojlerDlazdica(info({ voda: { t: 52, at: NOW.getTime() - 20 * MIN } }), NOW, TZ).velky, '2,2 kW');
    assert.equal(bojlerDlazdica(info({ voda, kontaktAt: NOW.getTime() - 18 * MIN }), NOW, TZ).velky, '18 min');
});

test('teplomer (P1): krivka v paneli a plán s teplotou vody', () => {
    const voda = { t: 47.6, at: NOW.getTime() - MIN };
    const teploty = /** @type {Array<[number, number]>} */ ([
        [600, 44],
        [605, 44.5],
        [835, 47.6],
    ]);
    const d = bojlerDetail(info({ voda, teploty, rele: false, w: 0 }), NOW, TZ, { zapne: 870, dohreje: 900, nahriaty: false });
    // Teplota vody je veľké číslo a pod ním plán; riadok stavu ju neopakuje.
    assert.deepEqual([d.pod, d.velke, d.veta], ['Čaká na prebytok', '48 °C', 'Dohreje okolo 15:00']);
    assert.equal(d.voda?.bod.text, '48 °C');
    const nedohreje = bojlerDetail(info({ voda }), NOW, TZ, { zapne: null, dohreje: null, nahriaty: false });
    assert.equal(nedohreje.veta, 'Slnko ho dnes asi nedohreje');
    assert.equal(nedohreje.voda, null, 'bez bodov krivka nie je');
    assert.equal(bojlerDetail(info(), NOW, TZ, { zapne: null, dohreje: 900, nahriaty: false }).veta, 'Dohreje okolo 15:00');
    assert.equal(bojlerDetail(info(), NOW, TZ, { zapne: null, dohreje: 900, nahriaty: true }).veta, '');
    assert.equal(bojlerDetail(info(), NOW, TZ).velke, '', 'bez teplomera veľké číslo nie je');
});

test('hranica teploty: nahriata na hranicu na dlaždici aj v paneli, čiara hranice na krivke', () => {
    const voda = { t: 60.2, at: NOW.getTime() - MIN };
    const b = info({ voda, rele: false, w: 0, nahriata: true, hranica: 60 });
    const dl = bojlerDlazdica(b, NOW, TZ);
    assert.deepEqual([dl.velky, dl.odr[0]], ['60 °C', 'nahriata na 60 °C']);
    const teploty = /** @type {Array<[number, number]>} */ ([
        [800, 58],
        [805, 60.2],
    ]);
    const d = bojlerDetail({ ...b, teploty }, NOW, TZ);
    assert.equal(d.pod, 'Nehreje · voda má 60 °C, hranica z Nastavenia');
    assert.equal(d.voda?.ciel?.text, 'hranica 60 °C');
});

test('panel Bojler: posledných 14 dní z histórie a včerajšok v riadku pod energiou, starší Worker bez nich', () => {
    const dni = [
        { d: '2026-11-13', wh: 3000 },
        { d: '2026-11-14', wh: 4200, ws: 1200 },
    ];
    const d = bojlerDetail(info({ dni }), NOW, TZ);
    assert.equal(d.hrial, '2× zapnutý · hrial 1 h 45 min · včera 4,2 kWh');
    assert.ok(d.dni);
    // Staršie dni bez údaja zo siete sú bez zdroja, včerajšok slnko a sieť, dnešok zo záznamu dňa.
    assert.deepEqual(
        d.dni.stlpce.slice(-3).map((s) => s.casti.map((c) => c.tone)),
        [['hotovo'], ['slnko', 'siet'], ['slnko', 'siet']],
    );
    assert.equal(d.dni.najviac, 'Najviac v sobotu 14. 11.: 4,2 kWh');
    assert.equal(bojlerDetail(info(), NOW, TZ).dni, null);
    assert.equal(bojlerDetail(info({ dni, den: null }), NOW, TZ).hrial, 'Včera 4,2 kWh');
});

test('termín (docs/navrhy/bojler-termin.html): čiara na osi, riadok stavu, veta a plán zo siete obrysom', () => {
    const tm = (/** @type {object} */ o = {}) => ({
        min: 960,
        objem: null,
        rychlost: 8,
        zdroj: 'odhad',
        najneskor: 873,
        stvrte: [],
        od: 873,
        dohreje: null,
        nasilu: false,
        nestihla: false,
        hotova: false,
        ...o,
    });
    const detail = (/** @type {object} */ o, /** @type {any} */ plan = null) => bojlerDetail(/** @type {any} */ (info(o)), NOW, TZ, plan);
    const caka = detail({ rele: false, w: 0, termin: tm() }, { zapne: 873, dohreje: 933, nahriaty: false });
    assert.equal(caka.veta, 'Keď slnko nepríde, od 14:33 hreje aj zo siete. Do 16:00 bude nahriata');
    assert.deepEqual(caka.termin, { at: 66.67, cas: '16:00', nestihla: false });
    assert.deepEqual(caka.pas.useky.at(-1), { left: 60.63, width: 4.16, tone: 'siet', plan: true });
    // Plán zapne skôr, než by hrial zo siete (slnko): obrys slnka.
    assert.equal(
        detail({ rele: false, w: 0, termin: tm() }, { zapne: 860, dohreje: 920, nahriaty: false }).pas.useky.at(-1)?.tone,
        'slnko',
    );
    const hreje = detail({ termin: tm({ nasilu: true, dohreje: 933 }) });
    assert.deepEqual([hreje.pod, hreje.veta], ['Hreje, aby stihol 16:00 · 2,2 kW', 'Nahriata okolo 15:33']);
    assert.equal(detail({ termin: tm({ nasilu: true, dohreje: 1005 }) }).veta, '16:00 nestihne, nahriata okolo 16:45');
    const nestihla = detail({ termin: tm({ nasilu: true, nestihla: true, dohreje: 1005 }) });
    assert.deepEqual(
        [nestihla.pod, nestihla.veta, nestihla.termin?.nestihla],
        ['Nestihla 16:00 · hreje · 2,2 kW', 'Nahriata okolo 16:45', true],
    );
    // Nahriata: termín nič nehovorí, ostáva veta plánu; ručne bez čiary.
    assert.equal(detail({ rele: false, w: 0, termin: tm({ hotova: true }) }, { zapne: null, dohreje: null, nahriaty: true }).veta, '');
    assert.equal(detail({ rucne: true, termin: tm() }).termin, null);
    assert.equal(detail({ rele: false, w: 0 }).termin, null, 'starší Worker');
    // Po termíne (docs/navrhy/bojler-po-termine.html, NOW je 14:00): vychladnutá voda sa dnes už nezapne.
    const po = detail(
        { rele: false, w: 0, termin: tm({ min: 840, najneskor: null, od: null }) },
        { zapne: null, dohreje: null, nahriaty: false },
    );
    assert.equal(po.veta, 'Po 14:00 už dnes nezapne, nahreje zajtra');
    // Voda dnes už nahriata a po termíne: to isté.
    const splneny = detail(
        { rele: false, w: 0, termin: tm({ min: 840, najneskor: null, od: null, hotova: true }) },
        { zapne: null, dohreje: null, nahriaty: true },
    );
    assert.equal(splneny.veta, 'Po 14:00 už dnes nezapne, nahreje zajtra');
    assert.equal(detail({ termin: tm({ min: 840, nasilu: true, nestihla: true, dohreje: 900 }) }).veta, 'Nahriata okolo 15:00');
    const dl = bojlerDlazdica(/** @type {any} */ (info({ termin: tm({ nasilu: true }) })), NOW, TZ);
    assert.equal(dl.odr[0], TERAZ_BOJLER_TEXTS.termin.hreje('16:00'));
});

test('teplomer neposiela teplotu: dlaždica s rámom a „!“ (D2), panel s upozornením (V1)', () => {
    const b = info({ voda: { t: 52, at: NOW.getTime() - 40 * MIN }, vodaTicho: 'heslo' });
    const d = bojlerDlazdica(b, NOW, TZ);
    assert.deepEqual([d.tone, d.vykricnik], ['chyba', true]);
    assert.match(d.odr[d.odr.length - 1], /^Teplomer neposiela teplotu od 13:20 – teplomer odmieta heslo/);
    assert.equal(bojlerDetail(b, NOW, TZ).varovanie?.tlacidlo, 'Opraviť v Nastavení');
    const ok = info({ voda: { t: 52, at: NOW.getTime() - MIN } });
    assert.equal(bojlerDlazdica(ok, NOW, TZ).vykricnik, undefined);
    assert.equal(bojlerDetail(ok, NOW, TZ).varovanie, null);
});

test('ohrev M2 v paneli: percentá plného, čo treba a kedy dohreje, naučené odbery, oznámenie podľa režimu', () => {
    const tm = {
        min: 960,
        objem: 160,
        rychlost: 8,
        zdroj: 'odhad',
        najneskor: null,
        stvrte: [],
        od: null,
        dohreje: null,
        nasilu: false,
        nestihla: false,
        hotova: false,
    };
    const m2 = {
        pct: 35,
        plnyWh: 9000,
        rezim: 'istota',
        slnkoC: 75,
        stvrte: [40, 57, 58, 59, 60, 61],
        odbery: [
            { od: 1050, do: 1230, wh: 6000, f: 0.8 },
            { od: 660, do: 840, wh: 3000, f: 0.4 },
        ],
        dalsi: { min: 1050, wh: 6000, zajtra: false },
        prac: [],
        vik: [],
        dni: 20,
        dniVik: 6,
    };
    const b = /** @type {any} */ (info({ rele: false, w: 0, termin: tm, m2 }));
    const d = bojlerDetail(b, NOW, TZ);
    assert.equal(d.velke, '35 %');
    // Istota do času pred termínom: termín a kedy dohreje (docs/navrhy/bojler-hlasky.html).
    assert.equal(d.veta, 'plného bojlera. Do 16:00 bude mať voda nastavenú teplotu, dohreje 14:15 – 15:30.');
    const uc = bojlerDetail(/** @type {any} */ (info({ rele: false, w: 0, termin: tm, m2: { ...m2, rezim: 'ucenie' } })), NOW, TZ);
    assert.equal(uc.veta, 'plného bojlera, na večer treba asi 67 %. Dohreje 14:15 – 15:30.');
    assert.deepEqual(
        d.odbery?.useky.map((u) => u.casto),
        [true, false],
    );
    assert.equal(d.oznam, TERAZ_BOJLER_TEXTS.oznam.termin('16:00'));
    assert.ok(d.termin);
    // Len učenie: bez čiary termínu, oznámenie o odbere; zajtrajší odber bez plánu dnes.
    const u = bojlerDetail(
        /** @type {any} */ (info({ termin: tm, m2: { ...m2, rezim: 'ucenie', stvrte: [], dalsi: { min: 420, wh: 3000, zajtra: true } } })),
        NOW,
        TZ,
    );
    assert.deepEqual(
        [u.termin, u.oznam, u.veta],
        [null, TERAZ_BOJLER_TEXTS.oznam.odber, 'plného bojlera, zajtra ráno treba asi 33 %. Vody je dosť, dnes už hriať netreba.'],
    );
    const malo = bojlerDetail(/** @type {any} */ (info({ termin: tm, m2: { ...m2, pct: 10, rezim: 'ucenie', stvrte: [] } })), NOW, TZ);
    assert.equal(malo.veta, 'plného bojlera, na večer treba asi 67 %.');
    const nic = bojlerDetail(/** @type {any} */ (info({ termin: tm, m2: { ...m2, rezim: 'ucenie', stvrte: [], dalsi: null } })), NOW, TZ);
    assert.equal(nic.veta, 'plného bojlera.');
    const uci = bojlerDetail(
        /** @type {any} */ (info({ termin: tm, m2: { ...m2, rezim: 'ucenie', stvrte: [], dalsi: null, dni: 5 } })),
        NOW,
        TZ,
    );
    assert.equal(uci.veta, 'plného bojlera. Ešte sa učí tvoje odbery (5 z 14 dní), hreje s rezervou.');
    // Ručný režim: veta plánu, bez odberov a oznámenia.
    const r = bojlerDetail(/** @type {any} */ (info({ rucne: true, termin: tm, m2 })), NOW, TZ);
    assert.deepEqual([r.odbery, r.oznam, r.velke], [null, null, '35 %']);
});

test('riadok stavu pri ohreve M2 podľa dôvodu (docs/navrhy/bojler-hlasky.html) a denník v paneli', () => {
    // Teraz 14:00. Plán 15:00 - 15:30, zvyčajný odber 18:00, drahá sieť 13:30 - 15:00.
    const m2 = {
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
    /** VT 13:30 - 15:00. @type {import('../shared/config.js').Tariff} */
    const vt = {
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
    const pod = (/** @type {object} */ m, /** @type {object} */ o = {}, t = /** @type {any} */ (null)) =>
        bojlerDetail(/** @type {any} */ (info({ m2: { ...m2, ...m }, ...o })), NOW, TZ, null, t).pod;
    assert.equal(pod({ dovod: 'plan' }), 'Hreje od 12:30 · najlacnejší čas pred večerom · 2,2 kW');
    assert.equal(pod({ dovod: 'plan', odbery: [] }), 'Hreje od 12:30 · najlacnejší čas pred odberom · 2,2 kW');
    assert.equal(pod({ dovod: 'slnko' }), 'Hreje zo slnka od 12:30 · 2,2 kW');
    assert.equal(pod({ dovod: 'najnizsia' }), 'Hreje od 12:30 · voda klesla pod 45 °C · 2,2 kW');
    // Dôvod, ktorý nič nepovie, a hreje bez behu v zázname: ako predtým.
    assert.equal(pod({ dovod: 'caka' }), 'Hreje od 12:30 · 2,2 kW');
    assert.equal(pod({ dovod: 'plan' }, { den: null }), 'Hreje · 2,2 kW');
    const vyp = { rele: false, w: 0 };
    assert.equal(pod({ dovod: 'caka' }, vyp), 'Nehreje · ďalší ohrev o 15:00');
    assert.equal(pod({ dovod: 'caka', stvrte: [] }, vyp), 'Nehreje');
    assert.equal(pod({ dovod: 'caka' }, { ...vyp, den: null }), 'Dnes ešte nehrial · ďalší ohrev o 15:00');
    assert.equal(pod({ dovod: 'caka', stvrte: [] }, { ...vyp, den: null }), 'Dnes ešte nehrial');
    assert.equal(pod({ dovod: 'plny' }, vyp), 'Nehreje · teplej vody je dosť do večera');
    assert.equal(pod({ dovod: 'plny', dalsi: { min: 420, wh: 1, zajtra: true } }, vyp), 'Nehreje · teplej vody je dosť');
    assert.equal(pod({ dovod: 'bezSlnka' }, vyp), 'Nehreje · slnko neprišlo, ohrev presunutý na 15:00');
    assert.equal(pod({ dovod: 'bezSlnka', stvrte: [] }, vyp), 'Nehreje · slnko neprišlo');
    assert.equal(pod({ dovod: 'hranica' }, vyp), 'Čaká na prebytok', 'hranica bez nahriatej vody: ako predtým');
    // Drahá sieť: plán čaká, alebo voda pod najnižšou - zo siete teraz nehreje.
    assert.equal(pod({ dovod: 'caka' }, vyp, vt), 'Nehreje · drahá sieť do 15:00');
    const studena = { ...vyp, voda: { t: 40, at: NOW.getTime() - MIN } };
    assert.equal(pod({ dovod: 'plny' }, studena, vt), 'Nehreje · drahá sieť do 15:00');
    assert.equal(pod({ dovod: 'plny' }, vyp, vt), 'Nehreje · teplej vody je dosť do večera');

    // Denník: dnešné zmeny s bodkou zdroja z behov a čo príde (drahá sieť už beží, preto nad čiarou nie je).
    const h = /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */ ([
        [Math.floor(Date.parse('2026-11-15T10:40:00+01:00') / MIN), 30, 400, 1, 'slnko'],
        [Math.floor(Date.parse('2026-11-15T11:25:00+01:00') / MIN), 50, 500, 0, 'slnko'],
        [Math.floor(Date.parse('2026-11-15T12:30:00+01:00') / MIN), 50, 500, 1, 'plan'],
    ]);
    const d = bojlerDetail(/** @type {any} */ (info({ m2: { ...m2, dovod: 'plan' }, historia: h })), NOW, TZ, null, vt).dennik;
    assert.deepEqual(
        d?.riadky.map((r) => ('cara' in r ? r.cara : `${r.cas} ${r.zdroj} ${r.co}`)),
        [
            '18:00 null zvyčajný odber',
            '15:00 null zapne podľa plánu',
            'teraz 14:00',
            '12:30 slnko zapol podľa plánu pri 50 %',
            '11:25 null vypol',
            '10:40 slnko zapol zo slnka pri 30 %',
        ],
    );
    // Beh so štvrťhodinami: zdroj štvrťhodiny; väčšinou zo siete v drahom pásme je vt.
    const q = /** @type {Array<[number, number]>} */ ([
        [500, 500],
        [500, 500],
        [500, 500],
        [500, 500],
        [500, 500],
        [500, 0],
    ]);
    const den = { ...DEN, behy: [DEN.behy[0], { ...DEN.behy[1], q }] };
    const h2 = /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */ ([
        [Math.floor(Date.parse('2026-11-15T13:30:00+01:00') / MIN), 60, 500, 0, 'caka'],
        [Math.floor(Date.parse('2026-11-15T13:35:00+01:00') / MIN), 60, 500, 1, 'plan'],
        [Math.floor(Date.parse('2026-11-15T13:50:00+01:00') / MIN), 60, 500, 0, 'caka'],
        [Math.floor(Date.parse('2026-11-15T13:55:00+01:00') / MIN), 60, 500, 1, 'plan'],
    ]);
    const z = bojlerDetail(/** @type {any} */ (info({ den, m2, historia: h2 })), NOW, TZ, null, vt).dennik;
    assert.deepEqual(
        z?.riadky.filter((r) => !('cara' in r) && !r.buduce).map((r) => ('cara' in r ? '' : r.zdroj)),
        ['slnko', null, 'vt'],
    );
    // Ručný režim: denník bez budúcich riadkov.
    const r = bojlerDetail(/** @type {any} */ (info({ rucne: true, m2, historia: h })), NOW, TZ, null, vt).dennik;
    assert.ok(r && !r.riadky.some((x) => 'buduce' in x && x.buduce));
});
