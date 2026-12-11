// Vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html): zoznam, hlásenia po hodinách, stav pre appku a skript.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { PANEL_DNI, SITE, WORKER_ZASUVKA_URL, ZASUVKY } from '../shared/config.js';
import {
    akciaZ,
    infoZasuviek,
    klucZasuvky,
    menoZasuvky,
    prijmiZasuvku,
    prikonVlastnychKw,
    vlastneZ,
    zapisHlasenie,
    zmenZoznam,
} from '../shared/zasuvky.js';
import { skriptZasuvky } from '../shared/zasuvky-skript.js';

const TZ = SITE.timezone;
const MIN = 60000;
/** 5. 9. 2026 10:57 miestneho času (letný čas, UTC+2). */
const T0 = Date.UTC(2026, 8, 5, 8, 57);
const ID = 'shellyplugsg3-abc123';
const nuly = () => Array.from({ length: 24 }, () => 0);

test('menoZasuvky: bez riadiacich znakov a nových riadkov, zlúčené medzery, najviac ZASUVKY.menoMax znakov', () => {
    assert.equal(menoZasuvky('  Xbox   v detskej '), 'Xbox v detskej');
    assert.equal(menoZasuvky('Rúra\n\u2028alert(1)'), 'Rúra alert(1)', 'nový riadok by v skripte vyskočil z komentára');
    assert.equal(menoZasuvky('ž'.repeat(ZASUVKY.menoMax)), 'ž'.repeat(ZASUVKY.menoMax), 'počítajú sa znaky, nie bajty');
    assert.equal(menoZasuvky('a'.repeat(ZASUVKY.menoMax + 1)), null);
    assert.equal(menoZasuvky(' \t '), null);
    assert.equal(menoZasuvky(5), null);
});

test('akciaZ: pridať, premenovať a odstrániť z dopytu appky, inak null', () => {
    assert.deepEqual(akciaZ({ a: 'pridaj', n: ' Kávovar ' }), { a: 'pridaj', n: 'Kávovar' });
    assert.deepEqual(akciaZ({ a: 'premenuj', k: 'abcd1234', n: 'TV' }), { a: 'premenuj', k: 'abcd1234', n: 'TV' });
    assert.deepEqual(akciaZ({ a: 'zmaz', k: 'abcd1234', n: 'ignoruje sa' }), { a: 'zmaz', k: 'abcd1234' });
    assert.equal(akciaZ({ a: 'pridaj', n: '' }), null);
    assert.equal(akciaZ({ a: 'premenuj', k: 'abcd1234' }), null);
    assert.equal(akciaZ({ a: 'zmaz', k: 'ABCD1234' }), null, 'kľúč len malými');
    assert.equal(akciaZ({ a: 'iné', k: 'abcd1234' }), null);
    assert.equal(akciaZ('pridaj'), null);
    assert.equal(klucZasuvky('abcd123'), false);
});

test('zmenZoznam: najviac ZASUVKY.max, meno raz, zmena len existujúcej zásuvky', () => {
    const p = (/** @type {string} */ kluc) => ({ kluc, now: T0 });
    let r = zmenZoznam([], { a: 'pridaj', n: 'Pekáreň' }, p('aaaa0001'));
    assert.deepEqual(r, { zoznam: [{ k: 'aaaa0001', n: 'Pekáreň', od: T0 }], chyba: null });
    r = zmenZoznam(r.zoznam, { a: 'pridaj', n: 'TV' }, p('aaaa0002'));
    assert.equal(zmenZoznam(r.zoznam, { a: 'pridaj', n: 'pekáreň' }, p('x')).chyba, 'meno', 'bez ohľadu na veľké písmená');
    assert.equal(zmenZoznam(r.zoznam, { a: 'premenuj', k: 'aaaa0002', n: 'PEKÁREŇ' }, p('x')).chyba, 'meno');
    assert.equal(zmenZoznam(r.zoznam, { a: 'premenuj', k: 'aaaa0001', n: 'pekáreň' }, p('x')).chyba, null, 'svoje meno inak');
    const tv = zmenZoznam(r.zoznam, { a: 'premenuj', k: 'aaaa0002', n: 'Televízor' }, p('x'));
    assert.deepEqual(
        tv.zoznam.map((z) => z.n),
        ['Pekáreň', 'Televízor'],
    );
    assert.deepEqual(zmenZoznam(tv.zoznam, { a: 'zmaz', k: 'aaaa0001' }, p('x')).zoznam, [{ k: 'aaaa0002', n: 'Televízor', od: T0 }]);
    assert.equal(zmenZoznam(tv.zoznam, { a: 'zmaz', k: 'bbbb0001' }, p('x')).chyba, 'nie');
    const plny = Array.from({ length: ZASUVKY.max }, (_, i) => ({ k: `k${String(i).padStart(7, '0')}`, n: `Z${i}`, od: T0 }));
    assert.equal(zmenZoznam(plny, { a: 'pridaj', n: 'Ďalšia' }, p('x')).chyba, 'plny');
});

test('zapisHlasenie: energia z počítadla po hodinách miestneho času, zo slnka podiel domu', () => {
    const h = (/** @type {number} */ min, /** @type {number} */ e, w = 600, id = ID) => ({ id, at: T0 + min * MIN, w, e });
    const s0 = zapisHlasenie(null, h(0, 1000), 0.5, TZ);
    assert.deepEqual(s0.dni, [{ d: '2026-09-05', h: nuly(), s: nuly() }], 'prvé hlásenie nemá od čoho rátať, deň už je');
    assert.deepEqual(s0.b, [[10 * 60 + 57, 600]]);
    // 10:57 → 11:02, 100 Wh: 3 minúty v 10. hodine, 2 v 11.; slnko polovica.
    const s1 = zapisHlasenie(s0, h(5, 1100), 0.5, TZ);
    const d = s1.dni[0];
    assert.equal(d.d, '2026-09-05');
    assert.equal(d.h[10], 60);
    assert.equal(d.h[11], 40);
    assert.equal(d.s[10], 30);
    assert.equal(d.s[11], 20);
    assert.equal(s1.b.length, 2);
    // Bez rozdelenia slnka všetko zo siete; bod najskôr o ZASUVKY.bodMin minút.
    const s2 = zapisHlasenie(s1, h(7, 1150), null, TZ);
    assert.equal(s2.dni[0].h[11], 90);
    assert.equal(s2.dni[0].s[11], 20);
    assert.equal(s2.b.length, 2);
    // Medzera, iné zariadenie a reštart počítadla sa nerozpočítajú.
    const medzera = zapisHlasenie(s2, h(7 + ZASUVKY.medzeraMin + 1, 2000), 1, TZ);
    assert.deepEqual(medzera.dni, s2.dni);
    assert.deepEqual(zapisHlasenie(s2, h(12, 1200, 600, 'ine-id'), 1, TZ).dni, s2.dni);
    const restart = zapisHlasenie(s2, h(12, 5), 1, TZ);
    assert.deepEqual(restart.dni, s2.dni);
    assert.equal(restart.e, 5, 'od reštartu sa ráta nanovo');
});

test('zapisHlasenie: cez polnoc do dvoch dní, body len dnešné, dni najviac ZASUVKY.dni', () => {
    const t = Date.UTC(2026, 8, 5, 21, 58); // 23:58
    const stary = {
        id: ID,
        at: t,
        w: 40,
        e: 0,
        bd: '2026-09-05',
        b: /** @type {Array<[number, number]>} */ ([[1438, 40]]),
        dni: Array.from({ length: ZASUVKY.dni }, (_, i) => ({ d: `2026-07-${String(i + 1).padStart(2, '0')}`, h: nuly(), s: nuly() })),
    };
    const s = zapisHlasenie(stary, { id: ID, at: t + 4 * MIN, w: 40, e: 40 }, 0, TZ);
    assert.equal(s.dni.length, ZASUVKY.dni);
    assert.deepEqual(
        s.dni.slice(-2).map((d) => d.d),
        ['2026-09-05', '2026-09-06'],
    );
    assert.equal(s.dni.at(-2)?.h[23], 20);
    assert.equal(s.dni.at(-1)?.h[0], 20);
    assert.deepEqual(s.b, [[2, 40]]);
    assert.equal(s.bd, '2026-09-06');
});

test('prijmiZasuvku a prikonVlastnychKw: jedno zariadenie na zásuvku, do domu nejde, kým sa ozýva', () => {
    const s = { id: ID, at: T0, w: 1500, e: 0, bd: '', b: [], dni: [] };
    assert.equal(prijmiZasuvku(null, { id: 'x', at: T0 }), true);
    assert.equal(prijmiZasuvku(s, { id: ID, at: T0 + MIN }), true);
    assert.equal(prijmiZasuvku(s, { id: 'ine', at: T0 + MIN }), false);
    assert.equal(prijmiZasuvku(s, { id: 'ine', at: T0 + (ZASUVKY.ozyvaMin + 1) * MIN }), true);
    assert.equal(prikonVlastnychKw([s, undefined, { ...s, w: 500 }], T0 + MIN), 2);
    assert.equal(prikonVlastnychKw([s], T0 + (ZASUVKY.ozyvaMin + 1) * MIN), 0);
});

test('infoZasuviek: posledné hlásenie, dnešné body a hodiny, PANEL_DNI dní pred dneškom', () => {
    const h = nuly().map((_, i) => (i === 9 ? 100 : 0));
    const dni = Array.from({ length: 20 }, (_, i) => ({ d: `2026-08-${String(i + 10).padStart(2, '0')}`, h, s: nuly() }));
    const s = { id: ID, at: T0, w: 85, e: 0, bd: '2026-09-05', b: /** @type {Array<[number, number]>} */ ([[600, 85]]) };
    const zoznam = [
        { k: 'aaaa0001', n: 'Xbox', od: 0 },
        { k: 'aaaa0002', n: 'Kávovar', od: 0 },
    ];
    const stavy = { aaaa0001: { ...s, dni: [...dni, { d: '2026-09-05', h, s: h }] } };
    const [x, k] = infoZasuviek(zoznam, stavy, T0 + MIN, TZ);
    assert.equal(x.at, T0);
    assert.equal(x.w, 85);
    assert.deepEqual(x.body, [[600, 85]]);
    assert.deepEqual(x.dnes, { h, s: h });
    assert.equal(x.dni.length, PANEL_DNI);
    assert.deepEqual(x.dni.at(-1), { d: '2026-08-29', wh: 100, s: 0 });
    assert.deepEqual(k, { k: 'aaaa0002', n: 'Kávovar', od: 0, at: null, w: 0, body: [], dnes: null, dni: [] });
    // Zajtra: dnešok je včera, body nie sú, mlčiaca zásuvka má príkon 0.
    const [z] = infoZasuviek(zoznam, stavy, T0 + 24 * 60 * MIN, TZ);
    assert.equal(z.w, 0);
    assert.deepEqual(z.body, []);
    assert.equal(z.dnes, null);
    assert.equal(z.dni.at(-1)?.d, '2026-09-05');
});

test('skriptZasuvky: každú minútu pošle kľúč, príkon a energiu, relé neprepína; zlý vstup null', () => {
    const PECAT = 'v1.abc_DEF-123.xyz';
    const v = { url: WORKER_ZASUVKA_URL, pecat: PECAT, kluc: 'abcd1234', meno: 'Xbox v detskej' };
    const kod = /** @type {string} */ (skriptZasuvky(v));
    assert.match(kod, /^\/\/ Xbox v detskej \(appka Ray-mon\)/);
    assert.doesNotMatch(kod, /=>|Switch\.Set|,\s*[}\]]/);
    const z = { apower: 85.4, aenergy: { total: 120.5 } };
    /** @type {any[]} */ const dopyty = [];
    /** @type {Array<[number, () => void]>} */ const casovace = [];
    vm.runInNewContext(kod, {
        Shelly: {
            getDeviceInfo: () => ({ id: ID }),
            getComponentStatus: () => ({ ...z }),
            call: (/** @type {string} */ m, /** @type {any} */ p) => {
                assert.equal(m, 'HTTP.POST');
                dopyty.push({ url: p.url, telo: JSON.parse(p.body) });
            },
        },
        Timer: { set: (/** @type {number} */ ms, /** @type {boolean} */ _o, /** @type {() => void} */ f) => casovace.push([ms, f]) },
        JSON,
    });
    assert.deepEqual(dopyty, [{ url: WORKER_ZASUVKA_URL, telo: { pecat: PECAT, id: ID, z: 'abcd1234', w: 85.4, e: 120.5 } }]);
    assert.equal(casovace[0][0], MIN);
    z.aenergy = /** @type {any} */ (undefined);
    casovace[0][1]();
    assert.equal(dopyty[1].telo.e, 0);
    assert.equal(skriptZasuvky({ ...v, pecat: "x'y" }), null);
    assert.equal(skriptZasuvky({ ...v, url: 'http://x' }), null);
    assert.equal(skriptZasuvky({ ...v, kluc: 'x' }), null);
    assert.equal(skriptZasuvky({ ...v, meno: '' }), null);
});

test('vlastneZ: odpoveď Workera pre appku - zlé zásuvky a polia vypadnú, najviac ZASUVKY.max', () => {
    const h = nuly();
    const dobra = {
        k: 'aaaa0001',
        n: ' Xbox ',
        od: 1,
        at: 2,
        w: 85,
        body: [[600, 85], ['x', 1], [1]],
        dnes: { h, s: h },
        dni: [{ d: '2026-12-10', wh: 500, s: 100 }, { d: 5 }],
    };
    assert.deepEqual(vlastneZ([dobra]), [
        {
            k: 'aaaa0001',
            n: 'Xbox',
            od: 1,
            at: 2,
            w: 85,
            body: [[600, 85]],
            dnes: { h, s: h },
            dni: [{ d: '2026-12-10', wh: 500, s: 100 }],
        },
    ]);
    const bez = vlastneZ([{ ...dobra, at: null, body: 'x', dni: null, dnes: { h: [1] } }]);
    assert.deepEqual(bez?.[0], { k: 'aaaa0001', n: 'Xbox', od: 1, at: null, w: 85, body: [], dnes: null, dni: [] });
    assert.deepEqual(vlastneZ([{ ...dobra, k: 'X' }, { ...dobra, n: '' }, { ...dobra, w: 'x' }, { ...dobra, at: 'x' }, null]), []);
    assert.equal(vlastneZ(Array.from({ length: ZASUVKY.max + 2 }, () => dobra))?.length, ZASUVKY.max);
    assert.equal(vlastneZ({}), null);
});
