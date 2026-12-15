import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOJLER } from '../shared/config.js';
import { DOMA_TEXTS, domaSekcia, domaUcinne, NS_OKNA, zamknuteVeci } from '../shared/nastavenie-doma.js';
import { SVETLO_NAST_TEXTS } from '../shared/svetlo.js';

const NOW = new Date('2026-11-26T09:30:00Z');
const MIN = 60 * 1000;
const nic = { stav: /** @type {const} */ ('nic'), text: '', schranka: false };

/** @param {any} [patch] @returns {any} */
const stav = (patch = {}) => ({
    zdroj: { sposob: 'huawei-northbound' },
    doma: ['pracka', 'umyvacka', 'bojler', 'auto', 'klima'],
    now: NOW,
    site: { timezone: 'Europe/Bratislava' },
    voice: 'drzy',
    appSheet: null,
    bojler: null,
    bojlerPrahy: { zapKw: 2.3, vypKw: 2 },
    bojlerSkript: nic,
    ...patch,
});

/** Bojler, ktorý zásuvka riadi (ozvala sa pred minútou). @param {any} [patch] */
const bojler = (patch = {}) => ({
    kontaktAt: NOW.getTime() - MIN,
    rele: false,
    w: 0,
    prebytokKw: 1.4,
    prahy: { zapKw: 2.3, vypKw: 2 },
    rucne: false,
    behy: [],
    ...patch,
});

/** @param {any} m @param {string} id */
const vec = (m, id) => m.veci.find((/** @type {any} */ v) => v.id === id);

test('domaSekcia: veci s prepínačom, pripojenia len pri zapnutej veci a Huawei Northbound', () => {
    const m = domaSekcia(stav(), 'Čo máš doma');
    assert.equal(m.title, 'Čo máš doma');
    assert.deepEqual(
        m.veci.map((/** @type {any} */ v) => [v.id, v.name, v.on]),
        [
            ['pracka', 'Práčka', true],
            ['umyvacka', 'Umývačka', true],
            ['susicka', 'Sušička', false],
            ['auto', 'Elektromobil', true],
            ['bojler', 'Bojler', true],
            ['klima', 'Klimatizácia', true],
            ['svetlo', 'Svetlo', false],
            ['izba', 'Teplomer v izbe', false],
            ['vonku', 'Teplomer vonku', false],
            ['zasuvky', 'Zásuvky', false],
        ],
    );
    // P1: podnadpis je počet, aby sa zmestil na jeden riadok.
    assert.equal(m.hint, '5 vecí');
    assert.equal(m.note, DOMA_TEXTS.note);
    // L1: vypnutá sušička zásuvku nemá.
    assert.deepEqual([vec(m, 'susicka').pripojenia, vec(m, 'susicka').okno], [[], null]);
    // R2: zapnutá vec s pripojeniami má okno, riadok pod menom len keď je čo povedať.
    assert.deepEqual(
        m.veci.map((/** @type {any} */ v) => [v.id, v.okno, v.suhrn]),
        [
            ['pracka', 'pracka', null],
            ['umyvacka', 'umyvacka', null],
            ['susicka', null, null],
            ['auto', 'auto', null],
            ['bojler', 'bojler', null],
            ['klima', 'klima', null],
            ['svetlo', null, null],
            ['izba', null, null],
            ['vonku', null, null],
            ['zasuvky', null, null],
        ],
    );
    assert.deepEqual(
        vec(m, 'pracka').pripojenia.map((/** @type {any} */ p) => [p.cast, p.label, p.stav.text]),
        [['zasuvka', 'Zásuvka Shelly', 'nepripojená']],
    );
    assert.deepEqual(
        vec(m, 'bojler').pripojenia.map((/** @type {any} */ p) => [p.cast, p.stav.text]),
        [
            ['bojler', 'nepripojené'],
            ['teplomer', 'nepripojený'],
        ],
    );
    assert.deepEqual(vec(m, 'klima').pripojenia[0].stav, { tone: 'wait', text: 'nepripojená' });
    assert.deepEqual(
        vec(m, 'auto').pripojenia.map((/** @type {any} */ p) => [p.cast, p.label, p.stav]),
        [
            ['wallbox', 'Shelly pri wallboxe', { tone: 'wait', text: 'ešte sa neozval' }],
            ['auto', 'Oznámenia o nabíjaní', { tone: 'wait', text: 'vypnuté' }],
        ],
    );
    assert.equal(m.okno, null);
    // Iné meranie: zoznam bez pripojení.
    const kiosk = domaSekcia(stav({ zdroj: { sposob: 'huawei-kiosk' } }), 'x');
    assert.ok(kiosk.veci.every((/** @type {any} */ v) => v.pripojenia.length === 0 && v.okno === null));
    assert.equal(domaSekcia(stav({ doma: [] }), 'x').hint, 'zatiaľ nič');
    assert.equal(domaSekcia(stav({ doma: ['bojler'] }), 'x').hint, 'Bojler');
    assert.equal(domaSekcia(stav({ doma: ['bojler', 'auto'] }), 'x').hint, '2 veci');
    assert.equal(domaSekcia(stav({ voice: 'slusny', doma: ['pracka'] }), 'x').veci[0].name, 'Práčka');
});

test('domaSekcia: stav pripojení - zásuvka beží, oznámenia auta, teplomer, a čo sa neozýva v podnadpise', () => {
    const zasuvky = {
        pracka: { at: NOW.getTime() - MIN, w: 1900, bezi: true },
        umyvacka: { at: NOW.getTime() - 2 * MIN, w: 2, bezi: false },
    };
    const m = domaSekcia(stav({ zasuvky, autoOznam: { z: true, k: false } }), 'x');
    assert.deepEqual(vec(m, 'pracka').pripojenia[0].stav, { tone: 'ok', text: 'beží · 1,9 kW' });
    // Spotrebič, ktorý beží, to má aj pod menom; zásuvka, ktorá sa len ozvala, nie.
    assert.deepEqual(vec(m, 'pracka').suhrn, { tone: 'ok', text: 'beží · 1,9 kW' });
    assert.equal(vec(m, 'umyvacka').suhrn, null);
    assert.deepEqual(vec(m, 'umyvacka').pripojenia[0].stav, { tone: 'ok', text: 'ozvala sa o 10:28' });
    assert.deepEqual(vec(m, 'auto').pripojenia[1].stav, { tone: 'ok', text: 'začiatok' });
    assert.equal(domaSekcia(stav({ autoOznam: { z: false, k: true } }), 'x').veci[3].pripojenia[1].stav.text, 'koniec');
    assert.equal(domaSekcia(stav({ autoOznam: { z: true, k: true } }), 'x').veci[3].pripojenia[1].stav.text, 'začiatok a koniec');
    // Shelly pri wallboxe: ozýva sa - elektromobil sa vypnúť nedá (L5b); mlčí - povie to riadok pod menom.
    const meria = domaSekcia(stav({ doma: [], autoNabija: { at: NOW.getTime() - MIN } }), 'x');
    assert.deepEqual([vec(meria, 'auto').on, vec(meria, 'auto').zamknute], [true, 'meria ho Shelly']);
    assert.deepEqual(vec(meria, 'auto').pripojenia[0].stav, { tone: 'ok', text: 'ozval sa o 10:29' });
    const wbTicho = domaSekcia(stav({ autoNabija: { at: NOW.getTime() - 60 * MIN } }), 'x');
    assert.deepEqual(vec(wbTicho, 'auto').suhrn, { tone: 'stale', text: 'Shelly pri wallboxe · neozýva sa od 09:30' });
    // Teplomer: kým nemá teplotu, čaká; s teplotou a hranicou ok.
    const tp = { on: true, ip: '10.10.10.50' };
    const caka = domaSekcia(stav({ teplomer: tp, bojler: bojler() }), 'x');
    assert.equal(vec(caka, 'bojler').pripojenia[1].stav.tone, 'wait');
    const voda = { t: 54, at: NOW.getTime() - MIN };
    const teplo = domaSekcia(stav({ teplomer: tp, bojler: bojler({ voda, hranica: 60 }) }), 'x');
    assert.deepEqual(vec(teplo, 'bojler').pripojenia[1].stav, { tone: 'ok', text: 'voda 54 °C o 10:29 · hranica 60 °C' });
    const bezHranice = domaSekcia(stav({ teplomer: tp, bojler: bojler({ voda }) }), 'x');
    assert.deepEqual(vec(bezHranice, 'bojler').pripojenia[1].stav, { tone: 'ok', text: 'voda 54 °C o 10:29' });
    // L10: čo sa neozýva, povie podnadpis.
    const ticho = { pracka: { at: NOW.getTime() - 3 * 24 * 60 * MIN, w: 0, bezi: false } };
    const tiche = domaSekcia(stav({ zasuvky: ticho }), 'x');
    assert.equal(tiche.hint, '5 vecí · práčka sa neozýva');
    assert.equal(vec(tiche, 'pracka').suhrn.tone, 'stale');
    assert.equal(domaSekcia(stav({ doma: ['pracka'], zasuvky: ticho }), 'x').hint, 'Práčka sa neozýva');
    const klima = { at: NOW.getTime() - 60 * MIN };
    assert.equal(domaSekcia(stav({ zasuvky: ticho, klima }), 'x').hint, '5 vecí · 2 sa neozývajú');
    // Pri veci s viacerými pripojeniami povie riadok pod menom aj, ktoré mlčí.
    const tichyTeplomer = domaSekcia(stav({ teplomer: tp, bojler: bojler({ voda: undefined }) }), 'x');
    assert.equal(vec(tichyTeplomer, 'bojler').suhrn.tone, '');
    const staraVoda = { t: 50, at: NOW.getTime() - 3 * 60 * MIN };
    const mlci = vec(
        domaSekcia(stav({ teplomer: tp, bojler: bojler({ kontaktAt: NOW.getTime() - 3 * 60 * MIN, voda: staraVoda }) }), 'x'),
        'bojler',
    );
    assert.equal(mlci.suhrn.tone, 'stale');
    assert.match(mlci.suhrn.text, /^Riadenie zo zásuvky · /);
});

test('L5b: bojler, ktorý riadi zásuvka, a klimatizácia, ktorej Shelly sa ozval, sa vypnúť nedajú', () => {
    const s = stav({ doma: ['pracka'], bojler: bojler(), klima: { at: NOW.getTime() - MIN } });
    assert.deepEqual(Object.keys(zamknuteVeci(s)), ['bojler', 'klima']);
    assert.deepEqual(domaUcinne(s), ['pracka', 'bojler', 'klima']);
    const m = domaSekcia(s, 'x');
    assert.deepEqual([vec(m, 'bojler').on, vec(m, 'bojler').zamknute], [true, DOMA_TEXTS.zamknute.bojler]);
    assert.deepEqual([vec(m, 'klima').on, vec(m, 'klima').zamknute], [true, DOMA_TEXTS.zamknute.klima]);
    assert.equal(vec(m, 'pracka').zamknute, '');
    assert.deepEqual(vec(m, 'bojler').suhrn, { tone: '', text: DOMA_TEXTS.zamknute.bojler });
    assert.equal(vec(m, 'bojler').pripojenia[0].stav.tone, 'ok');
    // Zásuvka, ktorá mlčí dlhšie než BOJLER.riadenyHod, bojler nedrží.
    const dlho = bojler({ kontaktAt: NOW.getTime() - (BOJLER.riadenyHod * 60 + 1) * MIN });
    assert.deepEqual(zamknuteVeci(stav({ bojler: dlho })), {});
});

test('okno veci (R2): meno veci, oznámenia (P3) a časti s nadpisom; bez veci či pri inom meraní nie je', () => {
    assert.ok(NS_OKNA.includes('susicka'));
    const z = domaSekcia(stav({ appSheet: 'pracka', zasuvkaOznam: true, zasuvkaOznamStav: 'uklada' }), 'x').okno;
    assert.ok(z);
    assert.deepEqual([z.title, z.oznamNadpis, z.casti, z.busy, z.chyba], ['Práčka', 'Oznámenia', { zasuvka: 'Zásuvka Shelly' }, true, '']);
    assert.deepEqual(
        z.prepinace.map((p) => [p.key, p.on, p.small]),
        [['zasuvka', true, DOMA_TEXTS.zasuvkaOznamPozn]],
    );
    assert.ok(z.zasuvka && !z.bojler && !z.klima);
    // Sušička je vypnutá - jej okno nie je.
    assert.equal(domaSekcia(stav({ appSheet: 'susicka' }), 'x').okno, null);
    assert.equal(domaSekcia(stav({ appSheet: 'share' }), 'x').okno, null);
    assert.equal(domaSekcia(stav({ appSheet: 'bojler', zdroj: { sposob: 'huawei-kiosk' } }), 'x').okno, null);
});

/** Okno veci zo stavu; test spadne, keď nie je. @param {any} patch */
function okno(patch) {
    const o = domaSekcia(stav(patch), 'x').okno;
    assert.ok(o);
    return o;
}

test('okno veci: bojler (riadenie, teplomer), auto a klimatizácia', () => {
    const b = okno({ appSheet: 'bojler', bojlerOznam: false, bojlerOznamStav: 'zakazane' });
    // Riadenie aj teplomer sú v jednom okne bojlera.
    assert.deepEqual(
        [b.title, b.casti, b.chyba],
        ['Bojler', { bojler: 'Riadenie zo zásuvky', teplomer: 'Teplomer' }, 'Oznámenia appka nemá povolené.'],
    );
    assert.ok(b.bojler);
    // Zamknutý bojler má okno, aj keď ho človek v zozname nemá.
    assert.ok(okno({ doma: [], appSheet: 'bojler', bojler: bojler() }).bojler);
    const a = okno({ appSheet: 'auto', autoOznam: { z: false, k: true }, autoOznamStav: 'chyba' });
    assert.deepEqual(
        a.prepinace.map((p) => [p.key, p.on]),
        [
            ['z', false],
            ['k', true],
        ],
    );
    assert.equal(a.chyba, 'Nepodarilo sa uložiť. Skús to znova.');
    assert.deepEqual([a.title, a.oznamNadpis, a.casti], ['Elektromobil', 'Oznámenia', { wallbox: 'Shelly pri wallboxe' }]);
    assert.equal(a.zasuvka?.stavLabel, 'Shelly', 'Shelly pri wallboxe na mieste zásuvky');
    const k = okno({ appSheet: 'klima' });
    assert.deepEqual(
        [k.title, k.oznamNadpis, k.casti, k.prepinace.length, !!k.klima],
        ['Klimatizácia', '', { klima: 'Shelly, ktoré ju číta' }, 0, true],
    );
});

test('okno veci bojler: aj oznámenie o termíne, keď sa zásuvka ozvala (docs/navrhy/bojler-termin.html, P1)', () => {
    const b = okno({ appSheet: 'bojler', bojler: bojler(), bojlerTerminOznam: true, bojlerTerminOznamStav: 'chyba' });
    assert.deepEqual(
        b.prepinace.map((p) => [p.key, p.label, p.on]),
        [
            ['bojler', 'Oznámiť zapnutie a vypnutie', false],
            ['bojlerTermin', 'Oznámiť, keď voda nestihne 18:00', true],
        ],
    );
    assert.equal(b.chyba, 'Nepodarilo sa to uložiť, skús znova.');
    assert.equal(okno({ appSheet: 'bojler', bojler: null }).prepinace.length, 1, 'bez zásuvky len zapnutie a vypnutie');
});

test('svetlo Shelly: pripojená žiarovka sa vypnúť nedá, okno má stav a adresu pre žiarovku', () => {
    const svetlo = {
        at: NOW.getTime() - 5 * MIN,
        id: 'x',
        output: true,
        mode: 'rgb',
        rgb: [255, 0, 0],
        ct: 2700,
        jas: 50,
        w: 3,
        spojene: false,
    };
    assert.deepEqual(zamknuteVeci(stav({ svetlo })), { svetlo: DOMA_TEXTS.zamknute.svetlo });
    const m = domaSekcia(stav({ svetlo }), 'Čo máš doma');
    assert.deepEqual(
        [vec(m, 'svetlo').on, vec(m, 'svetlo').okno, vec(m, 'svetlo').suhrn],
        [true, 'svetlo', { tone: '', text: DOMA_TEXTS.zamknute.svetlo }],
    );
    assert.equal(vec(m, 'svetlo').pripojenia[0].stav.text, 'bez spojenia od 10:25');
    const o = okno({ appSheet: 'svetlo', svetlo, svetloAdresa: 'wss://w/svetlo-ws?k=v1.abc', svetloKopia: 'rucne', voice: 'slusny' });
    assert.deepEqual([o.title, o.casti], ['Svetlo', { svetlo: 'Žiarovka Shelly' }]);
    assert.deepEqual(
        [o.svetlo?.adresa, o.svetlo?.sprava, o.svetlo?.stav.tone, o.svetlo?.kroky.length],
        ['wss://w/svetlo-ws?k=v1.abc', 'Schránka nie je dostupná. Skopírujte adresu z poľa.', 'wait', 3],
    );
    // Pripojená žiarovka: úvod povie, kde sa svetlo ovláda (dom na karte Teraz je vtedy tlačidlo).
    assert.equal(o.svetlo?.intro, `${SVETLO_NAST_TEXTS.intro} ${SVETLO_NAST_TEXTS.kde[1]}`);
    // Zapnutá vec bez žiarovky: ešte sa nepripojila, adresa príde od Workera, dom ešte nereaguje - bez vety o ňom.
    const n = okno({ doma: ['svetlo'], appSheet: 'svetlo', svetloKopia: 'hotovo' });
    assert.deepEqual([n.svetlo?.stav.text, n.svetlo?.adresa, n.svetlo?.sprava], ['ešte sa nepripojila', '', 'Adresa je v schránke.']);
    assert.equal(n.svetlo?.intro, SVETLO_NAST_TEXTS.intro);
    assert.equal(okno({ doma: ['svetlo'], appSheet: 'svetlo' }).svetlo?.sprava, '');
    // Pri inom meraní okno nie je.
    assert.equal(domaSekcia(stav({ doma: ['svetlo'], appSheet: 'svetlo', zdroj: { sposob: 'huawei-kiosk' } }), 'x').okno, null);
});

test('teplomer v izbe: pripojený sa vypnúť nedá, okno má stav, adresu a hranice pohodlia; mlčiaci je v podnadpise', () => {
    const izba = { at: NOW.getTime() - 5 * MIN, id: 'x', t: 21.4, rh: 48, bat: 87, usb: false, body: [] };
    assert.deepEqual(zamknuteVeci(stav({ izba })), { izba: DOMA_TEXTS.zamknute.izba });
    const m = domaSekcia(stav({ izba }), 'Čo máš doma');
    assert.deepEqual(
        [vec(m, 'izba').on, vec(m, 'izba').okno, vec(m, 'izba').suhrn],
        [true, 'izba', { tone: '', text: DOMA_TEXTS.zamknute.izba }],
    );
    assert.equal(vec(m, 'izba').pripojenia[0].stav.text, 'meranie 10:25 · batéria 87 %');
    const o = okno({ appSheet: 'izba', izba, izbaAdresa: 'wss://w/izba-ws?k=v1.abc' });
    assert.deepEqual([o.title, o.casti], ['Teplomer v izbe', { izba: 'Teplomer Shelly H&T' }]);
    assert.deepEqual([o.izba?.adresa, o.izba?.polia.length, o.svetlo], ['wss://w/izba-ws?k=v1.abc', 4, null]);
    // Zapnutý bez teplomera: ešte sa nepripojil.
    assert.equal(okno({ doma: ['izba'], appSheet: 'izba' }).izba?.stav.text, 'ešte sa nepripojil');
    // Teplomer, ktorý dlho mlčí, povie podnadpis aj riadok pod menom.
    const ticho = domaSekcia(stav({ izba: { ...izba, at: NOW.getTime() - 5 * 60 * MIN } }), 'x');
    assert.match(ticho.hint, /teplomer v izbe sa neozýva/);
    assert.equal(vec(ticho, 'izba').suhrn.tone, 'stale');
});

test('teplomer vonku: spárovaný sa vypnúť nedá, okno má stav a skript; kým nie je spárovaný, vypnúť sa dá', () => {
    const at = NOW.getTime() - MIN;
    const gw = [{ meno: 'Garáž', vid: at, at, r: -70, bt: true, sif: false }];
    const vonku = { par: true, at, t: -3.4, rh: 82, bat: 100, gw, body: [], dni: [] };
    assert.deepEqual(zamknuteVeci(stav({ vonku })), { vonku: DOMA_TEXTS.zamknute.vonku });
    assert.deepEqual(zamknuteVeci(stav({ vonku: { ...vonku, par: false } })), {});
    const o = okno({ appSheet: 'vonku', vonku });
    assert.deepEqual([o.title, o.casti, o.izba], ['Teplomer vonku', { vonku: 'Teplomer Shelly BLU H&T' }, null]);
    assert.deepEqual([o.vonku?.stav.tone, o.vonku?.brany.length], ['ok', 1]);
    assert.equal(okno({ doma: ['vonku'], appSheet: 'vonku' }).vonku?.stav.text, 'ešte sa neozval');
    const ticho = domaSekcia(stav({ vonku: { ...vonku, at: NOW.getTime() - 60 * MIN } }), 'x');
    assert.equal(vec(ticho, 'vonku').suhrn.tone, 'stale');
});
