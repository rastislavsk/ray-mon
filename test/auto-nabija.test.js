// Nabíjanie auta zo Shelly 3EM (docs/navrhy/auto-shelly-3em.html): stav z hlásení, body príkonu, dlaždica, panel, skript
// a texty oznámení (shared/auto-nabija.js, shared/auto-skript.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
    AUTO_NABIJA_TEXTS,
    AUTO_ZACIATOK,
    autoDetail,
    autoDlazdicaMlci,
    autoDlazdicaNabija,
    autoInfoZ,
    autoMeria,
    autoMlci,
    autoTiche,
    bodyAutaDna,
    hlasenieAutaZ,
    krivkaAuta,
    krokAuta,
    nabijaSa,
    prijmiAuto,
    pridajBodAuta,
    prikonAutaKw,
    stavAutaZ,
} from '../shared/auto-nabija.js';
import { skriptAuta } from '../shared/auto-skript.js';
import { ALL_DAYS, ALL_MONTHS, AUTO_NABIJA, SITE, TARIFF, WORKER_AUTO_MERANIE_URL } from '../shared/config.js';
import { autoZmenaText } from '../shared/messages-oznamenia.js';

const MIN = 60000;
const TZ = SITE.timezone;
const T0 = Date.parse('2026-11-24T12:00:00Z'); // 13:00 SEČ
const ID = 'shelly3em63g3-abc123';

/**
 * Prejde hlásenia [minúta od T0, príkon W, počítadlo Wh, diel slnka auta kW | null] a vráti posledný stav a všetky zmeny.
 * @param {Array<[number, number, number, number | null]>} hlasenia @param {import('../shared/auto-nabija.js').StavAuta} [od]
 */
function prejdi(hlasenia, od = AUTO_ZACIATOK) {
    let stav = od;
    /** @type {import('../shared/auto-nabija.js').ZmenaAuta[]} */ const zmeny = [];
    for (const [m, w, e, sietKw] of hlasenia) {
        const r = krokAuta(stav, { id: ID, at: T0 + m * MIN, w, e, f: [w / 3, w / 3, w / 3] }, sietKw);
        stav = r.stav;
        if (r.zmena) zmeny.push(r.zmena);
    }
    return { stav, zmeny };
}

/** Začiatok nabíjania: 13:01 a 13:02 pri 7,2 kW, slnko pre auto 5 kW (zo siete 2,2 kW). @type {Array<[number, number, number, number | null]>} */
const ZACIATOK = [
    [0, 0, 1000, 2],
    [1, 7200, 1000, 5],
    [2, 7200, 1120, 5],
];

test('nabíjanie: začne po dvoch hláseniach nad prahom, energia z počítadla, zo slnka najviac diel auta', () => {
    const { stav, zmeny } = prejdi(ZACIATOK);
    assert.equal(zmeny.length, 1);
    const z = zmeny[0];
    assert.equal(z.zacal, true);
    assert.equal(z.beh.m, T0 + MIN, 'začiatok je prvé hlásenie nad prahom');
    assert.equal(z.beh.k, null);
    assert.equal(z.beh.kw, 7.2);
    // 120 Wh za minútu, zo siete 2,2 kW × 1 min = 36,7 Wh.
    assert.equal(z.beh.wh, 120);
    assert.equal(z.beh.whSiet, 36.7);
    assert.equal(z.slnkoKw, 5);
    assert.equal(stav.behy.length, 1);
    assert.equal(stav.id, ID);
    assert.deepEqual(stav.f, [2400, 2400, 2400]);
});

test('nabíjanie: jedno hlásenie nad prahom nič nezačne, ani hlásenie po medzere; bez rozdelenia slnka všetko zo siete', () => {
    const kratke = prejdi([
        [0, 0, 1000, 2],
        [1, 7200, 1000, 0],
        [2, 50, 1120, 2],
    ]);
    assert.equal(kratke.zmeny.length, 0);
    const medzera = prejdi([
        [0, 7200, 1000, 0],
        [AUTO_NABIJA.tichoMin + 1, 7200, 3000, 0],
    ]);
    assert.equal(medzera.zmeny.length, 0, 'medzi hláseniami vyše AUTO_NABIJA.tichoMin - počíta sa odznova');
    const bez = prejdi(ZACIATOK.map(([m, w, e]) => [m, w, e, null]));
    assert.equal(bez.zmeny[0].beh.whSiet, 120);
    assert.equal(bez.zmeny[0].slnkoKw, 0);
    assert.equal(krokAuta(bez.stav, { id: ID, at: T0, w: 0, e: 0, f: [] }, null).stav, bez.stav, 'staršie hlásenie nič');
});

test('nabíjanie (R2): krátka prestávka beh nepreruší, prestávka AUTO_NABIJA.pauzaMin ho skončí jej začiatkom', () => {
    const kratka = prejdi([...ZACIATOK, [3, 7200, 1240, 5], [4, 50, 1250, 1], [10, 50, 1260, 1], [11, 7200, 1380, 0]]);
    assert.equal(kratka.zmeny.length, 1, 'len začiatok');
    assert.equal(kratka.stav.behy[0].k, null);
    assert.equal(kratka.stav.pod, null);
    assert.equal(kratka.stav.behy[0].wh, 380);
    const pauza = AUTO_NABIJA.pauzaMin;
    const dlha = prejdi([
        ...ZACIATOK,
        [3, 7200, 1240, 5],
        ...Array.from({ length: pauza + 1 }, (_, i) => /** @type {[number, number, number, number]} */ ([4 + i, 30, 1240 + i, 1])),
    ]);
    assert.equal(dlha.zmeny.length, 2);
    const koniec = dlha.zmeny[1];
    assert.equal(koniec.zacal, false);
    assert.equal(koniec.beh.k, T0 + 4 * MIN, 'koniec je prvé hlásenie pod prahom');
    assert.equal(koniec.beh.kw, 0);
    assert.equal(dlha.stav.behy[0].k, T0 + 4 * MIN);
});

test('nabíjanie: medzera v hláseniach či reštart počítadla beh uzavrie bez oznámenia; staré behy po AUTO_NABIJA.dni preč', () => {
    const { stav } = prejdi(ZACIATOK);
    const po = krokAuta(stav, { id: ID, at: T0 + 30 * MIN, w: 0, e: 5000, f: [] }, null);
    assert.equal(po.zmena, null);
    assert.equal(po.stav.behy[0].k, T0 + 2 * MIN, 'posledná chvíľa s príkonom');
    const restart = krokAuta(stav, { id: ID, at: T0 + 3 * MIN, w: 7200, e: 10, f: [] }, null);
    assert.equal(restart.stav.behy[0].k, T0 + 2 * MIN);
    assert.equal(restart.stav.nad, 1);
    const stary = { ...AUTO_ZACIATOK, behy: [{ ...stav.behy[0], k: T0 }] };
    const neskor = krokAuta(stary, { id: ID, at: T0 + (AUTO_NABIJA.dni + 1) * 24 * 60 * MIN, w: 0, e: 0, f: [] }, null);
    assert.equal(neskor.stav.behy.length, 0);
});

test('hlásenie 3EM: platné, opačne zapojené v absolútnej hodnote, pokazené null', () => {
    assert.deepEqual(hlasenieAutaZ({ id: ID, w: -7200, e: 1000, f: [-2400, 2400, 2400] }, T0), {
        id: ID,
        at: T0,
        w: 7200,
        e: 1000,
        f: [2400, 2400, 2400],
    });
    assert.deepEqual(hlasenieAutaZ({ id: ID, w: 10, e: -1, f: ['x'] }, T0)?.f, []);
    assert.equal(hlasenieAutaZ({ id: ID, w: 10, e: -1 }, T0)?.e, 0);
    assert.equal(hlasenieAutaZ({ id: 'a b', w: 0, e: 0 }, T0), null);
    assert.equal(hlasenieAutaZ({ id: ID, w: 'x', e: 0 }, T0), null);
    assert.equal(hlasenieAutaZ({ id: ID, w: 0, e: null }, T0), null);
});

test('stav z úložiska: nový ostane, odhad spred Shelly dá len behy s uzavretým posledným (H2), pokazený začiatok', () => {
    const { stav } = prejdi(ZACIATOK);
    assert.deepEqual(stavAutaZ(stav), stav);
    const odhad = { at: T0 + 5 * MIN, nad: 0, pod: 0, od: null, zakladKw: 0.5, behy: [{ ...stav.behy[0] }, 1] };
    const s = stavAutaZ(odhad);
    assert.equal(s.id, null);
    assert.equal(s.at, 0);
    assert.equal(s.behy.length, 1);
    assert.equal(s.behy[0].k, T0 + 5 * MIN);
    assert.equal(stavAutaZ(null), AUTO_ZACIATOK);
    assert.equal(stavAutaZ({ behy: 'x' }), AUTO_ZACIATOK);
    assert.equal(stavAutaZ({ behy: [] }).behy.length, 0);
});

test('jedno zariadenie: iné až keď prvé mlčí', () => {
    const { stav } = prejdi(ZACIATOK);
    const iny = { id: 'iny-1', at: T0 + 3 * MIN, w: 0, e: 0, f: [] };
    assert.equal(prijmiAuto(stav, iny), false);
    assert.equal(prijmiAuto(stav, { ...iny, at: T0 + (AUTO_NABIJA.ozyvaMin + 3) * MIN }), true);
    assert.equal(prijmiAuto(AUTO_ZACIATOK, iny), true);
    assert.equal(prijmiAuto(stav, { ...iny, id: ID }), true);
});

test('body príkonu (P2): krok AUTO_NABIJA.bodKrokMin, hrana hneď, staré preč; dnešné po minútach dňa', () => {
    let body = pridajBodAuta([], T0, 0);
    body = pridajBodAuta(body, T0 + MIN, 0);
    assert.equal(body.length, 1, 'bez zmeny len po kroku');
    body = pridajBodAuta(body, T0 + 2 * MIN, 7200);
    assert.equal(body.length, 2, 'začiatok odberu hneď');
    assert.equal(pridajBodAuta(body, T0 + 2 * MIN, 0), body, 'tá istá minúta nič');
    body = pridajBodAuta(body, T0 + (2 + AUTO_NABIJA.bodKrokMin) * MIN, 7000);
    assert.equal(body.length, 3);
    const neskor = pridajBodAuta(body, T0 + (AUTO_NABIJA.bodyDni * 24 * 60 + 3) * MIN, 0);
    assert.equal(neskor.length, 2, 'staršie ako AUTO_NABIJA.bodyDni preč');
    assert.deepEqual(bodyAutaDna(body, new Date(T0), TZ), [
        [780, 0],
        [782, 7200],
        [787, 7000],
    ]);
    assert.deepEqual(bodyAutaDna(body, new Date(T0 + 24 * 60 * MIN), TZ), []);
});

test('krivka príkonu: čiara v mierke, medzera ju preruší; bez nabíjania null', () => {
    assert.equal(krivkaAuta([[780, 50]], 5), null);
    assert.equal(krivkaAuta([[780, 7200]], 0), null);
    assert.equal(
        krivkaAuta(
            [
                [780, 0],
                [785, 7200],
                [840, 3600],
            ],
            7.2,
        ),
        'M52 40 L52.3 4 M56 22',
    );
});

test('Shelly sa ozýva, mlčí, príkon do spotreby domu nepatrí', () => {
    assert.equal(autoMeria({ at: T0 }, T0 + AUTO_NABIJA.ozyvaMin * MIN), true);
    assert.equal(autoMeria({ at: T0 }, T0 + (AUTO_NABIJA.ozyvaMin + 1) * MIN), false);
    assert.equal(autoMeria({ at: 0 }, T0), false);
    assert.equal(autoMeria(null, T0), false);
    assert.equal(autoMlci({ at: T0 }, T0 + 60 * MIN), true);
    assert.equal(autoMlci({ at: 0 }, T0), false);
    assert.equal(prikonAutaKw({ at: T0, w: 7200 }, T0), 7.2);
    assert.equal(prikonAutaKw({ at: T0, w: 7200 }, T0 + 60 * MIN), 0);
    assert.equal(prikonAutaKw(null, T0), 0);
});

test('skriptAuta: triphase aj monophase, absolútny príkon a energia s vrátenou; zlý vstup null', () => {
    const PECAT = 'v1.abc_DEF-123.xyz';
    const kod = /** @type {string} */ (skriptAuta({ url: WORKER_AUTO_MERANIE_URL, pecat: PECAT }));
    assert.match(kod, /^\/\/ Wallbox/);
    assert.doesNotMatch(kod, /=>|Switch\.Set|,\s*[}\]]/);
    /** @param {Record<string, any>} komponenty */
    const spusti = (komponenty) => {
        /** @type {any[]} */ const dopyty = [];
        /** @type {Array<() => void>} */ const casovace = [];
        const Shelly = {
            getDeviceInfo: () => ({ id: ID }),
            getComponentStatus: (/** @type {string} */ typ, /** @type {number} */ i) => komponenty[`${typ}:${i}`] ?? null,
            call: (/** @type {string} */ m, /** @type {any} */ p, /** @type {any} */ cb) => {
                assert.equal(m, 'HTTP.POST');
                assert.ok(p.body.length > 0);
                dopyty.push({ url: p.url, telo: JSON.parse(p.body) });
                cb({ code: 200, body: '{"ok":true}' }, 0, '');
            },
        };
        vm.runInNewContext(kod, {
            Shelly,
            Timer: { set: (/** @type {number} */ _ms, /** @type {boolean} */ _o, /** @type {() => void} */ f) => casovace.push(f) },
            JSON,
        });
        casovace.forEach((f) => f());
        return dopyty;
    };
    const tri = spusti({
        'em:0': { total_act_power: 7200.5, a_act_power: 2400, b_act_power: 2400.5, c_act_power: 2400 },
        'emdata:0': { total_act: 15000, total_act_ret: 2 },
    });
    assert.equal(tri.length, 2, 'hneď a po minúte');
    assert.deepEqual(tri[0], {
        url: WORKER_AUTO_MERANIE_URL,
        telo: { pecat: PECAT, id: ID, w: 7200.5, e: 15002, f: [2400, 2400.5, 2400] },
    });
    const jedna = spusti({
        'em1:0': { act_power: -3600 },
        'em1:1': { act_power: 0 },
        'em1:2': { act_power: 0 },
        'em1data:0': { total_act_energy: 100, total_act_ret_energy: 900 },
        'em1data:1': { total_act_energy: 5 },
    });
    assert.deepEqual(jedna[0].telo, { pecat: PECAT, id: ID, w: 3600, e: 1005, f: [-3600, 0, 0] });
    assert.deepEqual(spusti({ 'em:0': { total_act_power: 10 } })[0].telo.e, 0, 'bez emdata energia 0');
    assert.equal(skriptAuta({ url: WORKER_AUTO_MERANIE_URL, pecat: "x'y" }), null);
    assert.equal(skriptAuta({ url: 'http://x', pecat: PECAT }), null);
});

test('oznámenie v noci potichu (N3)', () => {
    assert.equal(autoTiche(Date.parse('2026-11-24T21:30:00Z'), TZ), true, '22:30');
    assert.equal(autoTiche(Date.parse('2026-11-24T04:30:00Z'), TZ), true, '5:30');
    assert.equal(autoTiche(Date.parse('2026-11-24T05:00:00Z'), TZ), false, '6:00');
    assert.equal(autoTiche(T0, TZ), false);
});

const BEH = {
    m: T0 - 60 * MIN,
    k: null,
    wh: 7200,
    whSiet: 2700,
    kw: 7.2,
    q: /** @type {Array<[number, number]>} */ ([
        [1800, 0],
        [1800, 900],
        [1800, 900],
        [1800, 900],
    ]),
};

/** Odpoveď Workera s behom a čerstvým hlásením. @param {import('../shared/auto-nabija.js').BehAuta[]} behy @param {number} [at] */
const info = (behy, at = T0) => ({ at, w: 7200, f: [2400, 2400, 2400], behy, body: /** @type {Array<[number, number]>} */ ([]) });

test('odpoveď Workera: platná prejde, pokazená je null', () => {
    assert.deepEqual(autoInfoZ(info([BEH])), info([BEH]));
    assert.deepEqual(autoInfoZ({ at: T0, behy: [BEH] }), { at: T0, w: 0, f: [], behy: [BEH], body: [] }, 'od staršieho Workera');
    assert.deepEqual(autoInfoZ({ ...info([]), f: ['x'], body: [[1, 2], [1], 'x'] }), { ...info([]), f: [], body: [[1, 2]] });
    assert.equal(autoInfoZ(null), null);
    assert.equal(autoInfoZ({ at: 'x', behy: [] }), null);
    assert.equal(autoInfoZ({ at: T0, behy: [{ ...BEH, q: [[1]] }] }), null);
    assert.equal(autoInfoZ({ at: T0, behy: [{ ...BEH, k: 'x' }] }), null);
    assert.equal(autoInfoZ({ at: T0, behy: [{ ...BEH, wh: null }] }), null);
    assert.equal(autoInfoZ({ at: T0, behy: [1] }), null);
});

test('nabíja sa: len otvorený beh, kým sa Shelly ozýva', () => {
    assert.equal(nabijaSa(info([BEH]), T0 + 5 * MIN), BEH);
    assert.equal(nabijaSa(info([BEH]), T0 + (AUTO_NABIJA.ozyvaMin + 1) * MIN), null, 'Shelly mlčí - appka nevie');
    assert.equal(nabijaSa(info([{ ...BEH, k: T0 }]), T0), null);
    assert.equal(nabijaSa(null, T0), null);
    assert.equal(nabijaSa(info([]), T0), null);
});

test('dlaždica počas nabíjania (T1): km behu, od kedy, príkon a podiel slnka; Shelly mlčí', () => {
    assert.deepEqual(autoDlazdicaNabija(BEH, TZ), {
        velky: '+40',
        za: 'km',
        meno: 'Auto',
        odr: ['nabíja sa od 12:00', '7,2 kW'],
        mv: [
            { zn: 'start', t: '12:00' },
            { zn: 'kwh', t: '7,2 kW' },
        ],
        podiel: 63,
        zapnuty: true,
    });
    assert.equal(autoDlazdicaNabija({ ...BEH, wh: 0 }, TZ).podiel, null);
    assert.deepEqual(autoDlazdicaMlci(info([]), T0 + 12 * MIN), {
        tone: 'chyba',
        meno: 'Off-line',
        mv: [{ zn: 'ticho', t: '12 min' }],
        odr: [AUTO_NABIJA_TEXTS.bezSpojenia, '12 min'],
    });
    assert.equal(autoDlazdicaMlci(info([]), T0 + 125 * MIN).mv[0].t, '2 h');
});

/** VT 12:00 - 12:30, inak NT. @type {import('../shared/config.js').Tariff} */
const VT = {
    ...TARIFF,
    bands: [
        { id: 'nt', name: 'NT', level: 'lacna', price: 0.1 },
        { id: 'vt', name: 'VT', level: 'draha', price: 0.2 },
    ],
    schedules: [
        {
            days: ALL_DAYS,
            months: ALL_MONTHS,
            changes: [
                { from: '00:00', band: 'nt' },
                { from: '12:00', band: 'vt' },
                { from: '12:30', band: 'nt' },
            ],
        },
    ],
};

test('panel Auto počas nabíjania: riadok stavu, beh, energia podľa zdroja s VT, os a súčty', () => {
    const now = new Date(T0);
    const vcera = {
        m: T0 - 24 * 60 * MIN,
        k: T0 - 23 * 60 * MIN,
        wh: 6000,
        whSiet: 6000,
        kw: 0,
        q: /** @type {Array<[number, number]>} */ ([[6000, 6000]]),
    };
    const d = autoDetail(
        {
            ...info([vcera, BEH]),
            body: [
                [775, 7200],
                [780, 7200],
            ],
        },
        { now, tz: TZ, tariff: VT, slnko: { kwh: 13.4, km: 80 }, vyroba: Array.from({ length: 96 }, (_, i) => (i > 30 && i < 66 ? 3 : 0)) },
    );
    assert.equal(d.nabija, true);
    assert.equal(d.pod, 'Nabíja sa od 12:00 · 7,2 kW');
    assert.equal(d.beh?.km, '+40');
    assert.equal(d.beh?.veta, `7,2 kWh ${AUTO_NABIJA_TEXTS.vTomto} · 63 % zo slnka`);
    // Energia dnes: včerajší beh do nej nepatrí, súčet vpravo v riadku Energia dnes.
    assert.equal(d.spolu, '7,2 kWh');
    assert.equal(d.behyPocet, '2');
    assert.deepEqual(
        d.energia.map((c) => [c.tone, c.wh]),
        [
            ['slnko', 4500],
            ['siet', 1800],
            ['vt', 900],
        ],
    );
    assert.equal(d.behy.length, 2);
    assert.equal(d.behy[0].cas, 'dnes 12:00');
    assert.equal(d.behy[1].cas, 'včera 13:00');
    assert.equal(d.behy[1].kwh, '6,0 kWh', 'kWh behu, nie km');
    assert.match(d.behy[1].sr, /6,0 kWh zo siete/);
    assert.deepEqual(d.slnkoDnes, { l: 'Slnko by dnes dalo', v: '~80 km · 13,4 kWh' });
    assert.equal(d.tyzden.v, '~20 km · ušetrené ≈ 0,72 €', '4,5 kWh zo slnka, 2,7 kWh v VT po 0,2 a 1,8 kWh v NT po 0,1');
    assert.ok(d.os.krivka?.startsWith('M0 40'));
    assert.equal(d.os.teraz, 54.17);
    assert.ok(d.os.useky.some((u) => u.tone === 'vt'));
    assert.ok(d.os.useky.every((u) => u.left >= 0 && u.left + u.width <= 100.01));
    // 7,2 kW: skala do 10 kW (5, 10), čiara 7,2 / 10 výšky nad osou.
    assert.equal(d.os.auto, 'M51.7 14.1 L52 14.1', 'príkon auta v mierke s výrobou');
    assert.deepEqual(
        d.os.skala.map((c) => [c.v, c.jed]),
        [
            ['5', ''],
            ['10', 'kW'],
        ],
    );
    assert.deepEqual(d.podrobnosti, [
        { l: AUTO_NABIJA_TEXTS.prikon, v: '7,2 kW' },
        { l: AUTO_NABIJA_TEXTS.fazy, v: '2,4 · 2,4 · 2,4 kW' },
        { l: AUTO_NABIJA_TEXTS.ozval, v: 'dnes 13:00' },
    ]);
    assert.equal(d.poznamka, AUTO_NABIJA_TEXTS.meria);
});

test('panel Auto po nabíjaní a bez behov', () => {
    const now = new Date(T0 + 3 * 60 * MIN);
    const hotovy = { ...BEH, k: T0 };
    const d = autoDetail(info([hotovy], T0 + 3 * 60 * MIN), { now, tz: TZ, tariff: null, slnko: null, vyroba: null });
    assert.equal(d.nabija, false);
    assert.equal(d.pod, 'Nenabíja sa · naposledy dnes 13:00');
    assert.equal(d.beh?.veta, '7,2 kWh 12:00 – 13:00 · 63 % zo slnka');
    assert.deepEqual(
        d.energia.map((c) => c.tone),
        ['slnko', 'siet'],
    );
    assert.equal(d.os.krivka, null);
    assert.equal(d.slnkoDnes, null);
    assert.equal(d.tyzden.v, '~20 km', 'bez tarify bez úspory');
    const prazdny = autoDetail(info([], 0), { now, tz: TZ, tariff: null, slnko: null, vyroba: [0, 0] });
    assert.equal(prazdny.pod, 'Nenabíja sa');
    assert.deepEqual(prazdny.podrobnosti, [], 'Shelly sa ešte neozval');
    assert.equal(prazdny.beh, null);
    assert.equal(prazdny.spolu, '0,0 kWh');
    assert.equal(prazdny.os.krivka, null);
    const stary = autoDetail(info([{ ...BEH, m: T0 - 3 * 24 * 60 * MIN, k: T0 - 3 * 24 * 60 * MIN + 60 * MIN }], T0 + 3 * 60 * MIN), {
        now,
        tz: TZ,
        tariff: null,
        slnko: null,
        vyroba: null,
    });
    assert.equal(stary.pod, 'Nenabíja sa · naposledy So 14:00');
    const bezMerania = autoDetail(info([BEH], T0 - 60 * MIN), { now, tz: TZ, tariff: null, slnko: null, vyroba: null });
    assert.equal(bezMerania.nabija, false, 'otvorený beh, keď Shelly mlčí, sa neukáže ako nabíjanie');
    assert.equal(bezMerania.beh, null);
    assert.equal(bezMerania.pod, 'Shelly pri wallboxe sa neozýva od dnes 12:00');
    assert.deepEqual(bezMerania.podrobnosti, [{ l: AUTO_NABIJA_TEXTS.ozval, v: 'dnes 12:00' }]);
});

test('texty oznámení o nabíjaní', () => {
    assert.deepEqual(autoZmenaText({ zacal: true, beh: BEH, slnkoKw: 3.6 }, TZ), {
        title: 'Auto sa nabíja',
        body: 'Od 12:00, 7,2 kW. Slnko teraz dáva 50 %.',
    });
    assert.match(autoZmenaText({ zacal: true, beh: BEH, slnkoKw: 7.2 }, TZ).body, /Celé teraz zo slnka/);
    assert.match(autoZmenaText({ zacal: true, beh: BEH, slnkoKw: 0 }, TZ).body, /Teraz zo siete/);
    assert.match(autoZmenaText({ zacal: true, beh: { ...BEH, kw: 0 }, slnkoKw: 0 }, TZ).body, /Teraz zo siete/);
    assert.deepEqual(autoZmenaText({ zacal: false, beh: { ...BEH, k: T0 }, slnkoKw: 0 }, TZ), {
        title: 'Nabíjanie auta skončilo',
        body: '12:00 – 13:00 · 7,2 kWh ≈ 40 km\n63 % zo slnka',
    });
    assert.equal(
        autoZmenaText({ zacal: false, beh: { ...BEH, k: T0, wh: 0, whSiet: 0 }, slnkoKw: 0 }, TZ).body,
        '12:00 – 13:00 · 0,0 kWh\n0 % zo slnka',
    );
});

test('oznámenie o nabíjaní nesie všetky dnešné nabíjania so súčtom', () => {
    const rano = { ...BEH, m: T0 - 4 * 60 * MIN, k: T0 - 2 * 60 * MIN, wh: 12440, whSiet: 12440 };
    const vcera = { ...rano, m: rano.m - 24 * 60 * MIN, k: rano.k - 24 * 60 * MIN };
    // Cez polnoc: patrí dňu, v ktorom skončilo.
    const noc = { ...rano, m: T0 - 14 * 60 * MIN, k: T0 - 12 * 60 * MIN, wh: 5000, whSiet: 5000 };
    const behy = [vcera, noc, rano, BEH];
    assert.equal(
        autoZmenaText({ zacal: true, beh: BEH, slnkoKw: 3.6 }, TZ, [vcera, rano, BEH]).body,
        'Od 12:00, 7,2 kW. Slnko teraz dáva 50 %.\nDnes už:\n09:00 – 11:00 · 12,4 kWh ≈ 70 km',
    );
    assert.equal(
        autoZmenaText({ zacal: false, beh: { ...BEH, k: T0 }, slnkoKw: 0 }, TZ, behy).body,
        [
            '12:00 – 13:00 · 7,2 kWh ≈ 40 km',
            '09:00 – 11:00 · 12,4 kWh ≈ 70 km',
            '23:00 – 01:00 · 5,0 kWh ≈ 30 km',
            'Spolu 24,6 kWh ≈ 140 km · 18 % zo slnka',
        ].join('\n'),
    );
});

test('panel Auto: posledných 14 dní po dňoch začiatku, súčet zo slnka len za 7 dní', () => {
    const now = new Date(T0 + 3 * 60 * MIN);
    const pred10 = { ...BEH, m: T0 - 10 * 24 * 60 * MIN, k: T0 - 10 * 24 * 60 * MIN + 60 * MIN };
    const d = autoDetail(info([pred10, { ...BEH, k: T0 }], now.getTime()), { now, tz: TZ, tariff: null, slnko: null, vyroba: null });
    assert.ok(d.dni);
    assert.equal(d.dni.stlpce.length, 14);
    assert.deepEqual(
        d.dni.stlpce[13].casti.map((c) => c.tone),
        ['slnko', 'siet'],
        'dnešné nabíjanie, bez drahého pásma sieť bez VT',
    );
    assert.equal(d.dni.stlpce[3].casti.length, 2, 'nabíjanie pred desiatimi dňami');
    assert.equal(d.tyzden.v, '~20 km', 'nabíjanie spred 10 dní do súčtu za 7 dní nepatrí');
    assert.equal(d.behyPocet, '2');
});
