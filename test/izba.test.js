// Teplomer v izbe (docs/navrhy/teplomer-doma.html, O3 + C1 + N1): meranie zo správ Shelly H&T Gen3, body dňa, hranice
// pohodlia, okno Doma s mapou a časť okna v Nastavení. Správy majú tvar podľa API Gen2 (temperature:0, humidity:0,
// devicepower:0) - na zariadení ešte neoverené.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IZBA } from '../shared/config.js';
import {
    bodyZ,
    dniIzby,
    dniIzbyZ,
    IZBA_NAST_TEXTS,
    IZBA_TEXTS,
    izbaPanel,
    izbaSekcia,
    izbaStavZ,
    izbaTicho,
    izbaZ,
    izbaZSpravy,
    pohodlieZ,
    pridajBod,
    pripojenieIzby,
    stavPohodlia,
    zmenPohodlie,
} from '../shared/izba.js';

const TZ = 'Europe/Bratislava';
const NOW = Date.parse('2026-12-08T13:32:00Z'); // 14:32 miestne
const PLNY = {
    src: 'shellyhtg3-abc',
    method: 'NotifyFullStatus',
    params: {
        'temperature:0': { id: 0, tC: 21.43 },
        'humidity:0': { id: 0, rh: 47.6 },
        'devicepower:0': { id: 0, battery: { V: 5.9, percent: 87 }, external: { present: false } },
    },
};
const P = { ...IZBA.pohodlie };

test('meranie zo správ teplomera: plný stav, zmena, udalosť a nezmysel', () => {
    const m = izbaZSpravy(null, JSON.stringify(PLNY), NOW);
    assert.deepEqual(m, { at: NOW, id: 'shellyhtg3-abc', t: 21.4, rh: 48, bat: 87, usb: false });
    const z = izbaZSpravy(m, JSON.stringify({ method: 'NotifyStatus', params: { 'temperature:0': { tC: 22 } } }), NOW + 1);
    assert.deepEqual(z, { ...m, at: NOW + 1, t: 22 }, 'čo správa nemá, ostane');
    const usb = izbaZSpravy(m, JSON.stringify({ params: { 'devicepower:0': { external: { present: true } } } }), NOW + 2);
    assert.equal(usb?.usb, true);
    assert.equal(izbaZSpravy(m, JSON.stringify({ params: { 'temperature:0': { tC: 200 } } }), NOW), null, 'zlá hodnota');
    assert.equal(izbaZSpravy(m, JSON.stringify({ method: 'NotifyEvent', params: { events: [] } }), NOW), null);
    assert.equal(izbaZSpravy(m, JSON.stringify({ id: 1, result: {} }), NOW), null);
    assert.equal(izbaZSpravy(null, JSON.stringify({ params: { 'temperature:0': { tC: 20 } } }), NOW), null, 'prvé meranie bez vlhkosti');
    assert.equal(izbaZSpravy(null, '{', NOW), null);
    assert.equal(izbaZSpravy(null, '[]', NOW), null);
});

test('meranie a body z úložiska; nový bod najviac raz za bodMin, staré preč', () => {
    const m = /** @type {any} */ (izbaZSpravy(null, JSON.stringify(PLNY), NOW));
    assert.deepEqual(izbaZ(m), m);
    assert.deepEqual(izbaZ({ ...m, bat: 'x', usb: 1, id: 5 }), { ...m, bat: null, usb: false, id: '' });
    assert.equal(izbaZ({ ...m, t: 'x' }), null);
    assert.equal(izbaZ(null), null);
    assert.deepEqual(bodyZ([[2, 20, 40], [1, 21, 41], 'x', [3, 'x', 1]]), [
        [1, 21, 41],
        [2, 20, 40],
    ]);
    assert.deepEqual(bodyZ(null), []);
    assert.deepEqual(izbaStavZ({ ...m, body: [[1, 20, 40]] })?.body, [[1, 20, 40]]);
    assert.equal(izbaStavZ({}), null);
    const min = 60e3;
    let b = pridajBod([], m);
    b = pridajBod(b, { ...m, at: NOW + 2 * min, t: 22 });
    assert.deepEqual(b, [[NOW + 2 * min, 22, 48]], 'do bodMin sa posledný prepíše');
    b = pridajBod(b, { ...m, at: NOW + (2 + IZBA.bodMin) * min });
    assert.equal(b.length, 2);
    b = pridajBod(b, { ...m, at: NOW + IZBA.bodyHod * 3600e3 + 3 * min });
    assert.equal(b.length, 2, 'staršie ako bodyHod preč');
});

test('hranice pohodlia: platné, zlé a zmena z Nastavenia', () => {
    assert.deepEqual(pohodlieZ(null), P);
    assert.deepEqual(pohodlieZ({ tOd: 19, tDo: 23, rhOd: 35, rhDo: 55 }), { tOd: 19, tDo: 23, rhOd: 35, rhDo: 55 });
    assert.deepEqual(pohodlieZ({ tOd: 24, tDo: 20, rhOd: 35, rhDo: 55 }), { ...P, rhOd: 35, rhDo: 55 }, 'od nad do');
    assert.deepEqual(pohodlieZ({ tOd: 19.5, tDo: 23, rhOd: 5, rhDo: 55 }), P);
    assert.deepEqual(zmenPohodlie(P, 'tOd', 18.6), { ...P, tOd: 19 });
    assert.deepEqual(zmenPohodlie(P, 'tOd', 24), P, 'od musí ostať pod do');
    assert.deepEqual(zmenPohodlie(P, 'rhDo', 90), P, 'mimo rozsahu');
    assert.deepEqual(zmenPohodlie(P, 'rhDo', NaN), P);
    assert.deepEqual(zmenPohodlie(P, 'rhDo', 65), { ...P, rhDo: 65 });
});

test('stav pohodlia: najprv vlhkosť, potom teplota', () => {
    assert.equal(stavPohodlia(22, 50, P), 'dobre');
    assert.equal(stavPohodlia(18, 30, P), 'sucho');
    assert.equal(stavPohodlia(26, 70, P), 'vlhko');
    assert.equal(stavPohodlia(18, 50, P), 'chladno');
    assert.equal(stavPohodlia(25, 50, P), 'teplo');
});

test('okno Doma: čísla, dnešné minimum a maximum, mapa pohodlia', () => {
    const m = /** @type {any} */ (izbaZSpravy(null, JSON.stringify(PLNY), NOW));
    const vcera = NOW - 24 * 3600e3;
    const s = {
        ...m,
        body: [
            [vcera, 10, 90],
            [NOW - 3600e3, 19.1, 45],
            [NOW, 21.4, 48],
        ],
    };
    const o = izbaPanel(s, P, new Date(NOW), TZ);
    assert.equal(o.nadpis, IZBA_TEXTS.nazov);
    assert.equal(o.pod, 'Meranie 14:32');
    assert.equal(o.upozorni, false);
    assert.equal(o.t, '21,4');
    assert.equal(o.rh, '48');
    assert.equal(o.dnes, 'dnes 19,1 – 21,4', 'včerajšok sa neráta');
    assert.equal(o.stavText, IZBA_TEXTS.stav.dobre);
    assert.equal(o.mapa.stopa.length, 2);
    // Osi 16 – 28 °C a 20 – 80 %: pole 20 – 24 °C, 40 – 60 %.
    assert.deepEqual(o.mapa.zona, { x1: 33.3, x2: 66.7, y1: 33.3, y2: 66.7 });
    assert.deepEqual(
        o.mapa.osX.map((v) => v.text),
        ['20 %', '40 %', '60 %', '80 %'],
    );
    assert.deepEqual(
        o.mapa.osY.map((v) => v.text),
        ['16°', '20°', '24°', '28°'],
    );
    assert.match(o.mapa.popis, /21,4 °C, vlhkosť 48 %, v pohodlí/);
    assert.deepEqual(o.podrobnosti.riadky, [
        ['Batéria', '87 %'],
        ['Posledné meranie', '14:32'],
    ]);
    // Meranie mimo osi ich rozšíri.
    const mimo = izbaPanel({ ...s, t: 30.2, rh: 15, body: [] }, P, new Date(NOW), TZ);
    assert.deepEqual(mimo.mapa.osY.at(-1)?.text, '32°');
    assert.equal(mimo.mapa.osX[0].text, '10 %');
    assert.equal(mimo.stav, 'sucho');
    // Ticho a slabá batéria.
    const ticho = izbaPanel({ ...s, at: NOW - (IZBA.tichoMin + 1) * 60e3, bat: 8 }, P, new Date(NOW), TZ);
    assert.equal(ticho.ticho, true);
    assert.equal(ticho.upozorni, true);
    assert.match(ticho.pod, /^Neozýva sa od 10:31 · batéria 8 %$/);
    const usb = izbaPanel({ ...s, usb: true, bat: 5 }, P, new Date(NOW), TZ);
    assert.equal(usb.upozorni, false, 'z USB batéria nevadí');
    assert.deepEqual(usb.podrobnosti.riadky[0], ['Batéria', IZBA_TEXTS.usb]);
    assert.equal(izbaPanel({ ...s, bat: null }, P, new Date(NOW), TZ).podrobnosti.riadky.length, 1);
});

test('Nastavenie: stav pripojenia, adresa, kroky a hranice', () => {
    const m = /** @type {any} */ (izbaZSpravy(null, JSON.stringify(PLNY), NOW));
    assert.equal(izbaTicho(m, NOW), false);
    assert.deepEqual(pripojenieIzby(m, new Date(NOW), TZ), { tone: 'ok', text: 'meranie 14:32 · batéria 87 %' });
    assert.deepEqual(pripojenieIzby({ ...m, usb: true }, new Date(NOW), TZ), { tone: 'ok', text: 'meranie 14:32' });
    assert.equal(pripojenieIzby({ ...m, bat: 10 }, new Date(NOW), TZ).tone, 'wait');
    assert.deepEqual(pripojenieIzby(m, new Date(NOW + 5 * 3600e3), TZ), { tone: 'stale', text: 'neozýva sa od 14:32' });
    const base = { now: new Date(NOW), site: { timezone: TZ }, voice: /** @type {const} */ ('drzy') };
    const nic = izbaSekcia(base);
    assert.deepEqual(nic.stav, { tone: 'wait', text: IZBA_NAST_TEXTS.nikdy });
    assert.equal(nic.adresa, '');
    assert.equal(nic.sprava, '');
    assert.deepEqual(
        nic.polia.map((p) => [p.kluc, p.text]),
        [
            ['tOd', '20 °C'],
            ['tDo', '24 °C'],
            ['rhOd', '40 %'],
            ['rhDo', '60 %'],
        ],
    );
    assert.equal(nic.polia[0].menejLabel, 'Teplota od: menej');
    // Na kraji rozsahu a pri druhej hranici sa ďalej nedá.
    const kraj = izbaSekcia({ ...base, izbaPohodlie: { tOd: 10, tDo: 11, rhOd: 40, rhDo: 80 } });
    assert.deepEqual(
        kraj.polia.map((p) => [p.menej, p.viac]),
        [
            [false, false],
            [false, true],
            [true, true],
            [true, false],
        ],
    );
    const s = izbaSekcia({
        ...base,
        izba: { ...m, body: [] },
        izbaAdresa: 'wss://x',
        izbaKopia: 'hotovo',
        izbaPohodlie: { ...P, tOd: 19 },
    });
    assert.equal(s.stav.tone, 'ok');
    assert.equal(s.sprava, IZBA_NAST_TEXTS.hotovo);
    assert.equal(s.polia[0].text, '19 °C');
    assert.equal(s.tlacidlo, IZBA_NAST_TEXTS.tlacidlo[0]);
    const vy = izbaSekcia({ ...base, voice: 'slusny', izbaKopia: 'rucne' });
    assert.equal(vy.sprava, IZBA_NAST_TEXTS.rucne[1]);
    assert.equal(vy.kroky[0], IZBA_NAST_TEXTS.kroky[0][1]);
});

test('dniIzby: celé dni pred dneškom po hodinách, bez bodu posledná teplota najviac IZBA.tichoMin (V3)', () => {
    const h = (/** @type {string} */ iso) => Date.parse(iso);
    /** @type {import('../shared/izba.js').IzbaBod[]} */
    const body = [
        [h('2026-12-06T22:30:00Z'), 20, 50], // 23:30 miestne 6. 12.
        [h('2026-12-07T05:10:00Z'), 21, 50], // 6:10
        [h('2026-12-07T05:40:00Z'), 22, 50],
        [h('2026-12-08T10:00:00Z'), 23, 50], // dnes
    ];
    const dni = dniIzby([], body, NOW, TZ);
    assert.deepEqual(
        dni.map((x) => x.d),
        ['2026-12-06', '2026-12-07'],
    );
    const d7 = dni[1].t;
    assert.equal(d7[0], 20, 'pokračuje teplota z predošlého dňa');
    assert.equal(d7[3], 20);
    assert.equal(d7[4], null, 'po 4 h ticha nevedno');
    assert.equal(d7[6], 21.5, 'priemer bodov hodiny');
    assert.equal(d7[10], 21.5);
    assert.equal(d7[11], null);
    assert.equal(dni[0].t[0], null, 'pred prvým bodom nič');
    assert.equal(dniIzby(dni, body, NOW, TZ), dni, 'nič nové');
    assert.deepEqual(dniIzbyZ(JSON.parse(JSON.stringify(dni))), dni);
    assert.deepEqual(dniIzbyZ([{ d: 'x', t: [1] }, null, 5]), []);
    assert.deepEqual(dniIzbyZ('x'), []);
});
