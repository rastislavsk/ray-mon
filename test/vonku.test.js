// Teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html): skript do Shelly, párovanie tlačidlom, viac Shelly, body,
// dni, okno Vonku a časť okna v Nastavení. Obsah správ BTHome je podľa dokumentácie Shelly - na teplomere neoverené.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { VONKU } from '../shared/config.js';
import { pripojenieVonku, VONKU_NAST_TEXTS, vonkuSekcia } from '../shared/nastavenie-vonku.js';
import {
    dniVonku,
    hlasenieVonkuZ,
    infoVonku,
    krokVonku,
    pridajBodVonku,
    rosnyBod,
    signal,
    VONKU_TEXTS,
    vonkuPanel,
    vonkuStavZ,
    vonkuTicho,
} from '../shared/vonku.js';
import { skriptVonku } from '../shared/vonku-skript.js';

const TZ = 'Europe/Bratislava';
const NOW = Date.parse('2026-12-15T12:00:00Z'); // 13:00 miestne
const MIN = 60e3;
const A = '7c:c6:b6:00:00:01';
const B = '7c:c6:b6:00:00:02';

/** Správa BTHome ako reťazec v Shelly: `.at(i)` vracia bajt. @param {number[]} bajty */
const bth = (...bajty) => ({ length: bajty.length, at: (/** @type {number} */ i) => bajty[i] });
/** Bežná správa: poradie, batéria, vlhkosť, (tlačidlo), teplota v desatinách. */
const sprava = (/** @type {number} */ p, /** @type {number} */ t10, /** @type {number} */ h, stlacene = false) => {
    const t = t10 < 0 ? t10 + 65536 : t10;
    return bth(0x40, 0, p, 1, 100, 0x2e, h, ...(stlacene ? [0x3a, 1] : []), 0x45, t & 255, t >> 8);
};

/** Skript v napodobnenom Shelly. @param {{ ble?: object, meno?: string | null }} [o] */
function shelly({ ble = { enable: true }, meno = 'Záhrada' } = {}) {
    const text = skriptVonku({ url: 'https://w.test/vonku', pecat: 'v1.abc' });
    assert.ok(text);
    const s = {
        ms: 0,
        /** @type {any[]} */ poslane: [],
        /** @type {any[]} */ odpovede: [],
        /** @type {any} */ pocul: null,
        /** @type {any} */ krok: null,
        starty: 0,
        meno,
        bezi: true,
    };
    vm.runInNewContext(text, {
        JSON,
        Math,
        Date: { now: () => s.ms },
        Timer: { set: (/** @type {number} */ ms, /** @type {boolean} */ stale, /** @type {any} */ f) => void (s.krok = f) },
        Shelly: {
            getDeviceInfo: () => ({ id: 'shelly1g3-x' }),
            getComponentConfig: (/** @type {string} */ k) => (k === 'sys' ? { device: { name: s.meno } } : ble),
            call: (/** @type {string} */ m, /** @type {any} */ p, /** @type {any} */ f) => {
                assert.equal(m, 'HTTP.POST');
                s.poslane.push({ url: p.url, ...JSON.parse(p.body) });
                s.odpovede.push(f);
            },
        },
        BLE: {
            Scanner: {
                SCAN_RESULT: 2,
                INFINITE_SCAN: -1,
                Start: () => void s.starty++,
                Subscribe: (/** @type {any} */ f) => void (s.pocul = f),
                isRunning: () => s.bezi,
            },
        },
    });
    const prijmi = (/** @type {object} */ data, addr = A, rssi = -70) => s.pocul(2, { addr, rssi, service_data: { fcd2: data } });
    return { s, prijmi, ok: () => s.odpovede.shift()({ code: 200 }), zle: () => s.odpovede.shift()(null, -1) };
}

test('skript: číta BTHome a raz za minútu pošle posledné meranie každého teplomera', () => {
    const { s, prijmi, ok } = shelly();
    assert.equal(s.starty, 1);
    // Hneď po spustení povie, že počúva.
    assert.deepEqual(s.poslane[0], {
        url: 'https://w.test/vonku',
        pecat: 'v1.abc',
        id: 'shelly1g3-x',
        m: 'Záhrada',
        bt: true,
        x: false,
        n: [],
    });
    ok();
    prijmi(sprava(1, -30, 80));
    s.ms = 40e3;
    prijmi(sprava(2, -34, 82));
    prijmi(sprava(9, 215, 40), B, -90);
    s.pocul(1, null);
    s.pocul(2, { addr: A, rssi: -1 });
    s.pocul(2, { addr: A, rssi: -1, service_data: { abcd: 'x' } });
    s.ms = 60e3;
    s.krok();
    assert.deepEqual(s.poslane[1].n, [
        { a: A, t: -3.4, h: 82, b: 100, r: -70, k: false, s: 20 },
        { a: B, t: 21.5, h: 40, b: 100, r: -90, k: false, s: 20 },
    ]);
    // Čo už poslal, druhý raz nepošle.
    ok();
    s.krok();
    assert.deepEqual(s.poslane[2].n, []);
    // Počúvanie, ktoré niečo zastavilo, spustí znova; nové meno Shelly pošle bez reštartu.
    ok();
    s.bezi = false;
    s.meno = 'Terasa';
    s.krok();
    assert.deepEqual([s.starty, s.poslane[2].m, s.poslane[3].m], [2, 'Záhrada', 'Terasa']);
});

test('skript: stlačenie tlačidla ide hneď, nedoručené znova', () => {
    const { s, prijmi, ok, zle } = shelly({ meno: null });
    ok();
    prijmi(sprava(3, 12, 90, true));
    assert.equal(s.poslane.length, 2);
    assert.deepEqual([s.poslane[1].m, s.poslane[1].n[0].k, s.poslane[1].n[0].t], ['', true, 1.2]);
    zle();
    prijmi(sprava(4, 13, 90));
    s.krok();
    assert.deepEqual([s.poslane[2].n[0].k, s.poslane[2].n[0].t], [true, 1.3], 'nové meranie so starým stlačením');
    zle();
    s.krok();
    assert.equal(s.poslane[3].n[0].k, true, 'bez nového merania pošle staré');
    // Stlačenie počas posielania počká na odpoveď.
    prijmi(sprava(5, 13, 90, true));
    assert.equal(s.poslane.length, 4);
    ok();
    assert.equal(s.poslane[4].n[0].k, true);
});

test('skript: šifrované zariadenie, vypnutý Bluetooth, iné správy a zlé vstupy', () => {
    const { s, prijmi, ok } = shelly({ ble: { enable: false } });
    assert.equal(s.poslane[0].bt, false);
    ok();
    prijmi(bth(0x41, 1, 2, 3));
    prijmi(bth(0x20, 0, 1)); // iná verzia BTHome
    prijmi(bth(0x40, 0, 1, 0x05, 1, 2, 3, 0x45, 1, 0)); // neznáma hodnota pred teplotou
    prijmi(bth(0x40, 0x2e, 50, 0x45, 1)); // neúplná teplota
    prijmi(bth(0x40, 2, 0x9c, 0xff, 3, 0x88, 0x13), B); // teplota a vlhkosť po stotinách
    s.krok();
    assert.equal(s.poslane[1].x, true);
    assert.deepEqual(
        s.poslane[1].n.map((/** @type {any} */ x) => [x.a, x.t, x.h]),
        [[B, -1, 50]],
    );
    assert.equal(skriptVonku({ url: 'http://w.test', pecat: 'v1.a' }), null);
    assert.equal(skriptVonku({ url: 'https://w.test', pecat: "v1.a'" }), null);
    assert.equal(skriptVonku({ url: 'https://w.test', pecat: '' }), null);
});

/** Hlásenie z jedného Shelly. @param {object[]} n @param {object} [o] @param {number} [now] */
const hlas = (n, o = {}, now = NOW) => /** @type {any} */ (hlasenieVonkuZ({ id: 'g1', m: 'Garáž', bt: true, x: false, n, ...o }, now));
const M = { a: A, t: -3.4, h: 82, b: 100, r: -70, k: false, s: 0 };

test('hlásenie: zlé merania sa vynechajú, bez ID nič', () => {
    const h = hlas([{ ...M, s: 20, r: 'x', b: 300 }, { ...M, t: 99 }, { ...M, a: 'zle' }, { ...M, h: null }, { ...M, s: -1 }, 'x']);
    assert.deepEqual(h.n, [{ a: A, at: NOW - 20e3, t: -3.4, rh: 82, bat: null, r: -127, k: false }]);
    assert.equal(hlasenieVonkuZ({ n: [] }, NOW), null);
    assert.equal(hlasenieVonkuZ(null, NOW), null);
    assert.deepEqual(hlasenieVonkuZ({ id: 'g', bt: false, x: true }, NOW), { id: 'g', meno: '', bt: false, sif: true, n: [] });
});

test('párovanie: teplomer platí až po stlačení tlačidla, cudzí sa zahodí, výmena až keď starý mlčí', () => {
    let { stav, nove } = krokVonku(null, hlas([M]), NOW);
    assert.deepEqual([stav.a, nove, stav.at], [null, false, 0]);
    ({ stav, nove } = krokVonku(
        stav,
        hlas([
            { ...M, k: true },
            { ...M, a: B, t: 20 },
        ]),
        NOW,
    ));
    assert.deepEqual([stav.a, stav.t, stav.rh, stav.bat, nove], [A, -3.4, 82, 100, true]);
    // Sused stlačil svoj teplomer.
    const sused = krokVonku(stav, hlas([{ ...M, a: B, t: 20, k: true }], {}, NOW + MIN), NOW + MIN);
    assert.deepEqual([sused.stav.a, sused.stav.t, sused.nove], [A, -3.4, false]);
    // Starý mlčí - nový ho nahradí aj bez batérie v správe.
    const neskor = NOW + (VONKU.tichoMin + 1) * MIN;
    const novy = krokVonku(stav, hlas([{ ...M, a: B, t: 1, b: null, k: true }], {}, neskor), neskor).stav;
    assert.deepEqual([novy.a, novy.t, novy.bat], [B, 1, null]);
    // Batéria, ktorú ten istý teplomer raz nepovie, ostane.
    assert.equal(krokVonku(stav, hlas([{ ...M, b: null }], {}, NOW + MIN), NOW + MIN).stav.bat, 100);
});

test('viac Shelly: platí najnovšie meranie, každé má svoj signál, dávno tiché zmizne', () => {
    let s = krokVonku(null, hlas([{ ...M, k: true }]), NOW).stav;
    // Druhé Shelly pošle tú istú správu o chvíľu neskôr: staršie meranie nič nezmení.
    let r = krokVonku(s, hlas([{ ...M, t: 5, s: 30, r: -90 }], { id: 'g2', m: '' }, NOW + 10e3), NOW + 10e3);
    assert.deepEqual([r.nove, r.stav.t, r.stav.gw.g2.r, r.stav.gw.g1.r], [false, -3.4, -90, -70]);
    // Shelly, ktoré teplomer nepočuje, si pamätá posledný signál.
    r = krokVonku(r.stav, hlas([], { id: 'g2', m: '' }, NOW + MIN), NOW + MIN);
    assert.deepEqual([r.stav.gw.g2.vid, r.stav.gw.g2.r], [NOW + MIN, -90]);
    s = r.stav;
    for (let i = 3; i < 10; i++) s = krokVonku(s, hlas([], { id: `g${i}` }, NOW + i * MIN), NOW + i * MIN).stav;
    assert.equal(Object.keys(s.gw).length, VONKU.maxBran);
    const potom = NOW + (VONKU.branaDni + 1) * 24 * 60 * MIN;
    assert.deepEqual(Object.keys(krokVonku(s, hlas([], {}, potom), potom).stav.gw), ['g1']);
});

const stavV = (/** @type {number} */ at, t = -3.4, rh = 82) => /** @type {any} */ ({ a: A, at, t, rh, bat: 90, gw: {} });

test('body raz za 5 minút a uzavreté dni po hodinách', () => {
    let body = pridajBodVonku([], stavV(NOW - 49 * 60 * MIN));
    body = pridajBodVonku(body, stavV(NOW - 14 * 60 * MIN, -5, 90)); // včera 23:00
    body = pridajBodVonku(body, stavV(NOW - 14 * 60 * MIN + 30 * MIN, -6, 94));
    assert.equal(body.length, 3);
    const rovnake = pridajBodVonku(body, stavV(NOW - 14 * 60 * MIN + 32 * MIN));
    assert.equal(rovnake, body, 'skôr než bodMin nič');
    body = pridajBodVonku(body, stavV(NOW));
    assert.equal(body.length, 3, 'bod starší ako 48 h je preč');
    const dni = dniVonku([], body, NOW, TZ);
    assert.equal(dni.length, 1);
    assert.deepEqual([dni[0].d, dni[0].t[23], dni[0].rh[23], dni[0].t[10], dni[0].lo, dni[0].hi], ['2026-12-14', -5.5, 92, null, -6, -5]);
    assert.equal(dniVonku(dni, body, NOW, TZ), dni, 'deň, ktorý už je, sa neprepíše');
    const info = infoVonku(
        { ...stavV(NOW), gw: { g1: { meno: '', vid: NOW, at: NOW, r: -70, bt: true, sif: false } } },
        { body, dni },
        NOW,
        TZ,
    );
    assert.deepEqual(info.body, [[780, -3.4, 82]]);
    assert.deepEqual(info.dni, [{ d: '2026-12-14', lo: -6, hi: -5 }]);
    assert.deepEqual([info.par, info.gw[0].meno], [true, 'Shelly']);
    assert.deepEqual(vonkuStavZ(JSON.parse(JSON.stringify(info))), info);
});

test('stav z odpovede: zlé časti sa vynechajú', () => {
    assert.equal(vonkuStavZ(null), null);
    assert.equal(vonkuStavZ({ at: 1, t: 'x', rh: 1 }), null);
    assert.deepEqual(
        vonkuStavZ({
            at: 1,
            t: 2,
            rh: 3,
            bat: 'x',
            gw: [{}, { meno: 'a', vid: 1, at: 0 }],
            body: [
                [1, 2],
                [1, 2, 3],
            ],
            dni: [{ d: 1 }],
        }),
        {
            par: false,
            at: 1,
            t: 2,
            rh: 3,
            bat: null,
            gw: [{ meno: 'a', vid: 1, at: 0, r: null, bt: true, sif: false }],
            body: [[1, 2, 3]],
            dni: [],
        },
    );
    assert.deepEqual(vonkuStavZ({ at: 1, t: 2, rh: 3 })?.body, []);
});

const GW = { meno: 'Garáž', vid: NOW, at: NOW - MIN, r: -70, bt: true, sif: false };
const INFO = {
    par: true,
    at: NOW - 2 * MIN,
    t: -3.4,
    rh: 82,
    bat: 100,
    gw: [GW],
    body: /** @type {Array<[number, number, number]>} */ ([
        [0, -5, 90],
        [5, -5.1, 91],
        [360, -6.8, 94],
        [365, -6.7, 94],
    ]),
    dni: [
        { d: '2026-11-20', lo: -20, hi: 20 },
        { d: '2026-12-13', lo: -2, hi: 6 },
        { d: '2026-12-14', lo: -6, hi: -1 },
    ],
};
const hodiny = (/** @type {number} */ t) => Array.from({ length: 24 }, (_, hour) => ({ hour, temp: t - hour / 10, rh: 80 }));
const DAYS = [
    { date: '2026-12-15', hourly: hodiny(-2) },
    { date: '2026-12-16', hourly: hodiny(-5) },
];

test('okno Vonku: čísla, krivky s predpoveďou do polnoci, 14 dní a podrobnosti', () => {
    const o = vonkuPanel(INFO, DAYS, new Date(NOW), TZ);
    assert.deepEqual([o.nadpis, o.pod, o.upozorni, o.ticho], ['Vonku', 'Meranie 12:58', false, false]);
    assert.deepEqual([o.t, o.rh, o.dnes], ['−3,4', '82', 'dnes −6,8 až −3,4']);
    const g = /** @type {NonNullable<typeof o.graf>} */ (o.graf);
    assert.equal(g.teraz, 54.2);
    assert.equal(g.t.d.match(/M/g)?.length, 3, 'medzera nad 20 min čiaru preruší');
    assert.equal(g.t.predpoved.match(/[ML]/g)?.length, 12, 'teraz a 11 hodín do polnoci');
    assert.match(g.t.predpoved, /L300 \d/);
    assert.deepEqual(
        g.rh.skala.map((c) => [c.v, c.jed]),
        [
            ['60', ''],
            ['80', ''],
            ['100', '%'],
        ],
    );
    assert.deepEqual(
        g.legenda.map((l) => l.k),
        ['t', 'rh', 'p'],
    );
    const d = /** @type {NonNullable<typeof o.dni>} */ (o.dni);
    assert.equal(d.stlpce.length, 14);
    assert.deepEqual(
        d.stlpce.map((s) => s.h > 0),
        [...Array(11).fill(false), true, true, true],
    );
    assert.equal(d.text, 'Najchladnejšie −6,8 °C, najteplejšie 6,0 °C', 'deň spred 14 dní sa neráta');
    assert.deepEqual(o.podrobnosti, [
        ['Rosný bod', '−6,0 °C'],
        ['Batéria', '100 %'],
        ['Číta ho', 'Garáž · signál dobrý'],
        ['Posledné meranie', '12:58'],
    ]);
});

test('okno Vonku: mlčiaci teplomer, slabá batéria, bez predpovede a bez dát', () => {
    const tichy = vonkuPanel({ ...INFO, at: NOW - 24 * 60 * MIN, body: [], dni: [], bat: 10, gw: [] }, null, new Date(NOW), TZ);
    assert.deepEqual([tichy.pod, tichy.upozorni, tichy.ticho], ['Neozýva sa od 14. 12. 13:00 · batéria 10 %', true, true]);
    assert.deepEqual([tichy.graf, tichy.dni, tichy.dnes], [null, null, VONKU_TEXTS.teplota]);
    assert.equal(tichy.podrobnosti.length, 3);
    const bez = vonkuPanel({ ...INFO, bat: null, rh: 0, gw: [{ ...GW, r: null }] }, [], new Date(NOW), TZ);
    assert.deepEqual(
        bez.graf?.legenda.map((l) => l.k),
        ['t', 'rh'],
    );
    assert.deepEqual(bez.podrobnosti[0], ['Číta ho', 'Garáž']);
    // Len predpoveď po teraz: bez hodiny pred teraz začína prvou ďalšou.
    const pred = vonkuPanel(INFO, [{ date: '2026-12-15', hourly: [{ hour: 20, temp: 1, rh: 50 }, { hour: 21 }] }], new Date(NOW), TZ);
    assert.equal(pred.graf?.t.predpoved.match(/[ML]/g)?.length, 1);
    assert.equal(vonkuPanel({ ...INFO, t: -0.04 }, [], new Date(NOW), TZ).t, '0,0');
    const tiche = vonkuPanel({ ...INFO, at: NOW - 30 * 60 * MIN, body: [] }, [], new Date(NOW), TZ);
    assert.equal(tiche.dni?.stlpce.at(-1)?.h, 0, 'dnes bez merania');
});

test('rosný bod, signál a ticho', () => {
    assert.equal(rosnyBod(20, 50), 9.3);
    assert.equal(rosnyBod(5, 100), 5);
    assert.deepEqual([signal(-60), signal(-80), signal(-95)], ['signál dobrý', 'signál slabší', 'signál slabý']);
    assert.equal(vonkuTicho({ at: NOW - 16 * MIN }, NOW), true);
    assert.equal(vonkuTicho({ at: NOW - 14 * MIN }, NOW), false);
});

test('Nastavenie: stav pri pripájaní, meranie, ticho a ktoré Shelly teplomer počujú', () => {
    const T = VONKU_NAST_TEXTS;
    const now = new Date(NOW);
    const stav = (/** @type {any} */ s, /** @type {any} */ voice = 'drzy') => pripojenieVonku(s, now, TZ, voice);
    assert.deepEqual(stav(null), { tone: 'wait', text: T.nikdy });
    assert.equal(stav({ ...INFO, gw: [] }).text, T.nikdy);
    assert.equal(stav({ ...INFO, par: false }).text, T.stlac[0]);
    assert.equal(stav({ ...INFO, par: false }, 'slusny').text, T.stlac[1]);
    assert.equal(stav({ ...INFO, par: false, gw: [{ ...GW, sif: true }] }).text, T.sifrovane);
    assert.equal(stav({ ...INFO, par: false, gw: [{ ...GW, bt: false }] }).text, T.bluetooth);
    assert.deepEqual(stav(INFO), { tone: 'ok', text: 'meranie 12:58 · batéria 100 %' });
    assert.deepEqual(stav({ ...INFO, bat: 9 }).tone, 'wait');
    assert.equal(stav({ ...INFO, bat: null }).text, 'meranie 12:58');
    assert.deepEqual(stav({ ...INFO, at: NOW - 60 * MIN }), { tone: 'stale', text: 'neozýva sa od 12:00' });

    const s = { vonku: INFO, now, site: { timezone: TZ }, voice: /** @type {const} */ ('drzy') };
    const gw = [
        { ...GW, meno: 'a', at: NOW - 30 * MIN },
        { ...GW, meno: 'b', bt: false, at: 0 },
        { ...GW, meno: 'c', vid: NOW - 60 * MIN, at: 1 },
        GW,
    ];
    const m = vonkuSekcia({ ...s, vonku: { ...INFO, gw } });
    assert.deepEqual(
        m.brany.map((b) => [b.meno, b.tone, b.text]),
        [
            ['Garáž', 'ok', 'signál dobrý · 12:59'],
            ['a', 'wait', T.nepocuje],
            ['c', 'stale', 'neozýva sa od 12:00'],
            ['b', 'stale', T.btVypnuty],
        ],
    );
    assert.deepEqual([m.sprava, m.skript, m.kroky.length, m.branyNadpis], [null, '', 5, T.brany]);
    const bez = vonkuSekcia({ ...s, vonku: null, vonkuKopia: 'rucne', vonkuText: 'x' });
    assert.deepEqual([bez.brany, bez.branyNadpis, bez.skript, bez.sprava], [[], '', 'x', { text: T.sprava.rucne[0], chyba: false }]);
    assert.deepEqual(vonkuSekcia({ ...s, vonkuKopia: 'chyba' }).sprava, { text: T.sprava.chyba[0], chyba: true });
    assert.equal(vonkuSekcia({ ...s, vonkuKopia: 'rucne' }).skript, '');
});
