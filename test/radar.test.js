import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADAR, radarModelUrl, radarSatelitUrl } from '../shared/config.js';
import {
    bajtNaDbz,
    blokyParam,
    dazdVBode,
    detailBody,
    dbzNaBajt,
    hdf5Bloky,
    hraniceOblasti,
    laea,
    mapaBodov,
    mercX,
    mercY,
    mmNaDbz,
    modelBody,
    modelSnimky,
    oblakySatelitu,
    oblakyZMasky,
    podielSnehu,
    satelitCasy,
    oblastBlokov,
    ocisti,
    parseUlozenyModel,
    pohyb,
    pohybBajty,
    radarBloky,
    telaBlokov,
    vlozBlok,
    vyrez,
    zjemni,
} from '../shared/radar-data.js';
import {
    dazdLut,
    farbaBajtu,
    farbaDbz,
    hhmm,
    krokovMinulost,
    krokovSpolu,
    legendaPrechod,
    obnovitRadar,
    osRadaru,
    pasOsi,
    typZrazok,
    popisChvile,
    textMeskania,
    radarKrok,
    radarTag,
    upravStyl,
} from '../shared/radar.js';

const CAS = Date.UTC(2026, 10, 7, 7, 30);
const POLNOC = Date.UTC(2026, 10, 6, 23, 0);

test('laea: rohy mriežky OPERA zo zadania súboru', () => {
    const [c1, r1] = laea(-10.4345768386404, 31.7462153182675);
    assert.ok(Math.abs(c1) < 0.01 && Math.abs(r1 - RADAR.riadky) < 0.01);
    const [c2, r2] = laea(57.8119647501499, 67.6210371071631);
    assert.ok(Math.abs(c2 - RADAR.stlpce) < 0.01 && Math.abs(r2) < 0.01);
});

test('radarBloky: Slovensko má bloky, miesto mimo Európy nie', () => {
    const bloky = radarBloky(48.48, 18.12);
    assert.ok(bloky && bloky.length >= 2 && bloky.length <= 4);
    assert.ok(bloky.every((b) => b.row % RADAR.blokRiadky === 0 && b.col % RADAR.blokStlpce === 0));
    assert.equal(blokyParam([{ row: 2280, col: 1760 }]), '2280_1760');
    assert.equal(radarBloky(-33.9, 151.2), null);
});

test('oblastBlokov: výrez obsahuje polohu a mapa bodov mieri do plochy', () => {
    const [lat, lon] = [48.48, 18.12];
    const o = oblastBlokov(/** @type {NonNullable<ReturnType<typeof radarBloky>>} */ (radarBloky(lat, lon)));
    assert.ok(mercX(lon) > o.x0 && mercX(lon) < o.x1 && mercY(lat) > o.y0 && mercY(lat) < o.y1);
    const mapa = mapaBodov(o);
    assert.equal(mapa.length, o.w * o.h);
    assert.ok(mapa.filter((v) => v >= 0).length > mapa.length / 2);
    assert.ok(mapa.every((v) => v < o.pw * o.ph));
});

test('hraniceOblasti: obdĺžnik okolo výrezu, juhozápad a severovýchod', () => {
    const [[w, s], [e, n]] = hraniceOblasti(oblastBlokov([{ row: 2280, col: 1760 }]));
    assert.ok(w < e && s < n);
    assert.ok(Math.abs(mercX(w) - oblastBlokov([{ row: 2280, col: 1760 }]).x0) < 1e-9);
    assert.ok(n > 45 && n < 60);
});

test('bajty sily: pod prahom nič, nad ním tam a späť', () => {
    assert.equal(dbzNaBajt(-9999000), 0);
    assert.equal(dbzNaBajt(RADAR.dbz.prah - 0.1), 0);
    assert.equal(dbzNaBajt(1000), 255);
    assert.ok(Math.abs(bajtNaDbz(dbzNaBajt(35)) - 35) < 0.2);
    assert.equal(mmNaDbz(0), 0);
    assert.ok(Math.abs(mmNaDbz(1) - 23) < 0.1);
});

test('hdf5Bloky: nájde B-tree dát, preskočí iné TREE a bez neho vráti null', () => {
    const buf = new ArrayBuffer(200);
    const b = new Uint8Array(buf);
    const v = new DataView(buf);
    /** @param {number} o @param {number} typ */
    const tree = (o, typ) => {
        b.set([84, 82, 69, 69, typ, 0], o);
        v.setUint16(o + 6, 1, true);
    };
    tree(10, 0);
    tree(50, 1);
    v.setUint32(74, 1234, true);
    v.setBigUint64(82, 760n, true);
    v.setBigUint64(90, 880n, true);
    v.setBigUint64(106, 9999n, true);
    assert.deepEqual(hdf5Bloky(buf), [{ size: 1234, row: 760, col: 880, addr: 9999 }]);
    assert.equal(hdf5Bloky(new ArrayBuffer(100)), null);
});

test('hdf5Bloky: odrezaný index je null', () => {
    const buf = new ArrayBuffer(60);
    new Uint8Array(buf).set([84, 82, 69, 69, 1, 0], 0);
    new DataView(buf).setUint16(6, 10, true);
    assert.equal(hdf5Bloky(buf), null);
});

test('telaBlokov: rozloží odpoveď Workera', () => {
    const meta = new TextEncoder().encode(JSON.stringify([{ row: 0, col: 880, size: 3 }]));
    const buf = new ArrayBuffer(4 + meta.length + 3);
    new DataView(buf).setUint32(0, meta.length, true);
    new Uint8Array(buf).set(meta, 4);
    new Uint8Array(buf).set([7, 8, 9], 4 + meta.length);
    const [b] = telaBlokov(buf);
    assert.deepEqual([b.row, b.col, [...b.data]], [0, 880, [7, 8, 9]]);
});

test('vlozBlok a vyrez: hodnota sa dostane z bloku na správne miesto', () => {
    const o = { x0: 0, y0: 0, x1: 1, y1: 1, w: 2, h: 1, riadok: 0, stlpec: 0, pw: RADAR.blokStlpce, ph: RADAR.blokRiadky };
    const blok = new Float64Array(RADAR.blokRiadky * RADAR.blokStlpce).fill(-9999000);
    blok[2 * RADAR.blokStlpce + 3] = 40;
    const plocha = new Uint8Array(o.pw * o.ph);
    vlozBlok(blok, 0, 0, plocha, o);
    const f = vyrez(plocha, Int32Array.from([2 * o.pw + 3, -1]), o);
    assert.equal(f[0], dbzNaBajt(40));
    assert.equal(f[1], 0);
});

test('ocisti: súvislý dážď ostane, osamelý bod a malý ostrov zmiznú', () => {
    const w = 60;
    const h = 40;
    const f = new Uint8Array(w * h);
    for (let y = 5; y < 20; y++) for (let x = 5; x < 25; x++) f[y * w + x] = 50;
    f[30 * w + 40] = 200;
    for (let y = 30; y < 33; y++) for (let x = 10; x < 13; x++) f[y * w + x] = 50;
    const g = ocisti(f, w, h);
    assert.equal(g[10 * w + 10], 50);
    assert.equal(g[30 * w + 40], 0);
    assert.equal(g[31 * w + 11], 0);
});

test('pohyb: nájde posun pásu dažďa, v miestach bez dažďa dá priemer', () => {
    const w = 200;
    const h = 120;
    /** @param {number} posun */
    const pas = (posun) => {
        const f = new Uint8Array(w * h);
        for (let y = 40; y < 80; y++) for (let x = 60 + posun; x < 120 + posun; x++) f[y * w + x] = 120;
        return f;
    };
    const p = pohyb([[pas(0), pas(8)]], w, h, 4);
    const stred = Math.round(60 / p.g) * p.gx + Math.round(90 / p.g);
    assert.ok(Math.abs(p.dx[stred] - 2) < 0.6, `dx ${p.dx[stred]}`);
    assert.ok(Math.abs(p.dy[stred]) < 0.3);
    const b = pohybBajty(p);
    assert.equal(b.length, p.dx.length * 2);
    assert.ok(b[stred * 2] > 127);
});

test('pohyb: bez dažďa stojí na mieste', () => {
    const f = new Uint8Array(100 * 80);
    const p = pohyb([[f, f]], 100, 80, 4);
    assert.ok(p.dx.every((v) => v === 0) && p.dy.every((v) => v === 0));
});

test('dazdVBode: najsilnejšie okolie a kraj obrázka', () => {
    const o = { w: 10, h: 10 };
    const f = new Uint8Array(100);
    f[55] = 90;
    assert.equal(dazdVBode(f, /** @type {any} */ (o), [4, 4], 1), 90);
    assert.equal(dazdVBode(f, /** @type {any} */ (o), [0, 0], 1), 0);
    assert.equal(dazdVBode(f, /** @type {any} */ (o), [-5, 50]), 0);
});

test('modelBody a adresa modelu', () => {
    const o = oblastBlokov([{ row: 2280, col: 1760 }]);
    const body = modelBody(o);
    assert.equal(body.length, RADAR.modelBodyX * RADAR.modelBodyY);
    assert.ok(body[0].lat > body[body.length - 1].lat);
    assert.ok(body[0].lon < body[RADAR.modelBodyX - 1].lon);
    const u = radarModelUrl(body.slice(0, 2));
    assert.match(u, /latitude=[\d.]+,[\d.]+&longitude=/);
    assert.match(u, /models=icon_eu/);
});

test('modelSnimky: poskladá hodiny a cudziu odpoveď odmietne', () => {
    const hrube = RADAR.modelBodyX * RADAR.modelBodyY;
    const n = hrube + RADAR.detailBody ** 2;
    const bod = {
        hourly: { time: [100, 3700], precipitation: [1, null], cloud_cover: [50, 60], snowfall: [0.7, 0], temperature_2m: [-1, null] },
    };
    const m = modelSnimky(Array.from({ length: n }, () => bod));
    assert.deepEqual(m?.casy, [100000, 3700000]);
    assert.equal(m?.dazd[1][0], 0);
    assert.equal(m?.oblaky[1][0], 60);
    assert.equal(m?.sneh[0][0], 1, '1 mm vody = 0,7 cm snehu');
    assert.equal(m?.sneh[1][0], 0, 'bez zrážok a bez teploty dážď');
    assert.equal(m?.dazd[0].length, hrube);
    assert.equal(m?.detail.oblaky[0].length, RADAR.detailBody ** 2, 'za hrubou mriežkou je detail');
    assert.equal(m?.detail.sneh[0][0], 1);
    assert.equal(modelSnimky(Array.from({ length: hrube }, () => bod)), null, 'odpoveď bez detailu je cudzia');
    const bezSnehu = { hourly: { ...bod.hourly, snowfall: undefined } };
    assert.equal(modelSnimky(Array.from({ length: n }, () => bezSnehu)), null, 'odpoveď bez snehu je cudzia');
    assert.equal(modelSnimky({ hourly: {} }), null);
    assert.equal(modelSnimky(Array.from({ length: n }, () => ({}))), null);
    assert.equal(modelSnimky(Array.from({ length: n }, (_, i) => (i ? { hourly: { time: [1] } } : bod))), null);
});

test('parseUlozenyModel: platí pre ten istý výrez, deň a čas obnovy', () => {
    const bodov = RADAR.modelBodyX * RADAR.modelBodyY;
    const riadok = Array.from({ length: bodov }, () => 1);
    const d = Array.from({ length: RADAR.detailBody ** 2 }, () => 1);
    const detail = { dazd: [d, d], oblaky: [d, d], sneh: [d, d] };
    const model = { casy: [1000, 3601000], dazd: [riadok, riadok], oblaky: [riadok, riadok], sneh: [riadok, riadok], detail };
    const at = 2000;
    const ok = { at, kluc: 'x', model };
    assert.deepEqual(parseUlozenyModel(ok, at + 1000, 'x'), { at, model });
    assert.equal(parseUlozenyModel(ok, at + 1000, 'y'), null);
    assert.equal(parseUlozenyModel(ok, at + RADAR.modelObnovaMs, 'x'), null);
    assert.equal(parseUlozenyModel(ok, at - 1, 'x'), null);
    assert.equal(parseUlozenyModel({ ...ok, at, model: { ...model, casy: [at - 864e5] } }, at + 1, 'x'), null);
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, dazd: [riadok] } }, at + 1000, 'x'), null);
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, oblaky: [riadok, [1]] } }, at + 1000, 'x'), null);
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, casy: [] } }, at + 1000, 'x'), null);
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, sneh: undefined } }, at + 1000, 'x'), null, 'uložený staršou appkou');
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, detail: undefined } }, at + 1000, 'x'), null, 'bez detailu');
    assert.equal(parseUlozenyModel({ ...ok, model: { ...model, detail: { ...detail, sneh: [riadok, riadok] } } }, at + 1000, 'x'), null);
    assert.equal(parseUlozenyModel(null, at, 'x'), null);
});

test('detailBody: štvorec so stredom v polohe, krok v km, po riadkoch od severu', () => {
    const { body, okraj } = detailBody(48.66, 18.05);
    const n = RADAR.detailBody;
    assert.equal(body.length, n * n);
    assert.ok(body[0].lat > body[n * n - 1].lat, 'prvý riadok je na severe');
    assert.ok(body[0].lon < body[n - 1].lon);
    // Krok medzi susednými bodmi v km (rovinne, na tak malej ploche stačí).
    const km = (/** @type {{ lat: number, lon: number }} */ a, /** @type {{ lat: number, lon: number }} */ b) =>
        Math.hypot((b.lon - a.lon) * 111.32 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 110.57);
    assert.ok(Math.abs(km(body[0], body[1]) - RADAR.detailKrokKm) < 0.5);
    assert.ok(Math.abs(km(body[0], body[n]) - RADAR.detailKrokKm) < 0.5);
    // Stred štvorca je poloha.
    assert.ok(Math.abs((okraj.x0 + okraj.x1) / 2 - mercX(18.05)) < 1e-12);
    assert.ok(Math.abs((okraj.y0 + okraj.y1) / 2 - mercY(48.66)) < 1e-12);
});

test('podielSnehu a typZrazok: zo snehu modelu, bez zrážok z teploty', () => {
    assert.equal(podielSnehu(1, 0.7, 5), 1);
    assert.equal(podielSnehu(1, 0.35, 5), 0.5);
    assert.equal(podielSnehu(1, 0, -5), 0, 'model povie dážď, teplota nerozhoduje');
    assert.equal(podielSnehu(1, 2, 0), 1, 'nad 1 sa neide');
    assert.equal(podielSnehu(0, 0, -3), 1);
    assert.equal(podielSnehu(0, 0, 1), 0.5);
    assert.equal(podielSnehu(0, 0, 4), 0);
    assert.equal(podielSnehu(0, 0, NaN), 0);
    assert.equal(typZrazok(0.2), 0);
    assert.equal(typZrazok(RADAR.sneh.zmiesaneOd), 1);
    assert.equal(typZrazok(RADAR.sneh.snehOd), 2);
});

test('mmNaDbz: sneh z tej istej vody odráža viac ako dážď', () => {
    assert.equal(mmNaDbz(0.05, 1), 0);
    assert.ok(mmNaDbz(1, 1) > mmNaDbz(1));
    assert.ok(Math.abs(mmNaDbz(1, 1) - 33) < 0.1);
    assert.ok(mmNaDbz(1, 0.5) > mmNaDbz(1) && mmNaDbz(1, 0.5) < mmNaDbz(1, 1));
});

test('zjemni: zachová rozsah a roztiahne mriežku', () => {
    const o = zjemni([0, 0, 100, 100], 2, 2, 4);
    assert.equal(o.length, 64);
    assert.equal(o[0], 0);
    assert.equal(o[63], 100);
});

test('čas: meno snímky je v UTC a krok ide dole', () => {
    assert.equal(radarTag(CAS), '20261107T0730');
    assert.equal(radarKrok(CAS + 4 * 60000), CAS);
    assert.equal(hhmm(CAS, 60), '08:30');
    assert.equal(hhmm(Date.UTC(2026, 10, 7, 23, 30), 60), '00:30');
    assert.equal(krokovSpolu, 2 * krokovMinulost);
});

test('osRadaru: dve hodiny dozadu aj dopredu', () => {
    const o = osRadaru('2h', CAS, POLNOC, 60);
    assert.equal(o.pocet, 48);
    assert.equal(o.teraz, 24);
    assert.deepEqual(
        o.znacky.map((z) => z.text),
        ['06:30', '07:30', 'Teraz', '09:30', '10:30'],
    );
});

test('osRadaru: Dnes má teraz, Zajtra nie', () => {
    assert.equal(osRadaru('dnes', CAS, POLNOC, 60).teraz, 8.5);
    assert.equal(osRadaru('zajtra', CAS, POLNOC, 60).teraz, null);
    assert.equal(osRadaru('dnes', CAS + 864e5, POLNOC, 60).teraz, 23);
});

test('popisChvile: vek od chvíle teraz, predpoveď, model a meškanie', () => {
    const o = (/** @type {number} */ min) => CAS + min * 60000;
    const p = (/** @type {import('../shared/radar.js').RadarRozsah} */ r, /** @type {number} */ poz, /** @type {number} */ now) =>
        popisChvile(r, poz, { terazMs: CAS, polnocMs: POLNOC, posunMin: 60, nowMs: now });
    // Najnovšia snímka je 10 min stará, nie „Teraz“.
    assert.deepEqual(p('2h', 24, o(10)), { cas: '08:30', druh: 'Pred 10 min · meranie', predpoved: false, meska: false });
    assert.deepEqual(p('2h', 12, o(10)), { cas: '07:30', druh: 'Pred 1 h 10 min · meranie', predpoved: false, meska: false });
    assert.deepEqual(p('2h', 20, o(0)), { cas: '08:10', druh: 'Pred 20 min · meranie', predpoved: false, meska: false });
    assert.equal(p('2h', 24, o(0)).druh, 'Pred 1 min · meranie', 'meranie nikdy nie je z budúcnosti');
    // Predpoveď od teraz: prvé kroky už môžu byť za nami.
    assert.deepEqual(p('2h', 41, o(10)), { cas: '09:55', druh: 'O 1 h 15 min · predpoveď', predpoved: true, meska: false });
    assert.equal(p('2h', 25, o(10)).druh, 'Pred 5 min · predpoveď');
    assert.equal(p('2h', 26, o(10)).druh, 'Teraz · predpoveď');
    // Meškanie len pri najnovšej snímke.
    assert.equal(p('2h', 24, o(RADAR.meskaMin)).meska, false);
    assert.equal(p('2h', 24, o(RADAR.meskaMin)).druh, `Pred ${RADAR.meskaMin} min · meranie`);
    assert.equal(p('2h', 24, o(RADAR.meskaMin + 1)).meska, true);
    assert.equal(p('2h', 24, o(91)).druh, 'Pred 1 h 31 min · zastarané meranie');
    assert.equal(p('2h', 23, o(40)).meska, false);
    assert.deepEqual(p('dnes', 12, o(10)), { cas: '12:00', druh: 'Dnes · predpoveď modelu', predpoved: true, meska: false });
    assert.deepEqual(p('zajtra', 6, o(10)), { cas: '06:00', druh: 'Zajtra · predpoveď modelu', predpoved: true, meska: false });
});

test('farby: rastú s dažďom, bez dažďa priehľadné', () => {
    assert.equal(farbaDbz(8)[3], 0);
    assert.equal(farbaDbz(70)[3], 1);
    const lut = dazdLut();
    assert.equal(lut.length, 256 * 4 * 3, 'riadok na dážď, zmiešané a sneh');
    for (const typ of [0, 1, 2]) {
        assert.equal(lut[typ * 1024 + 3], 0, 'bez zrážok priehľadné');
        assert.equal(lut[typ * 1024 + 255 * 4 + 3], 255);
    }
    assert.match(farbaBajtu(0), /^rgb\(/);
    assert.notEqual(farbaBajtu(120, 2), farbaBajtu(120, 0), 'sneh má inú farbu ako dážď');
    assert.match(legendaPrechod(0), /^linear-gradient\(90deg, #/);
    assert.notEqual(legendaPrechod(2), legendaPrechod(0));
    // Sneh silnie skôr: pri 25 dBZ je už výraznejší ako dážď.
    assert.ok(farbaDbz(25, 2)[3] > farbaDbz(25, 0)[3]);
});

test('upravStyl: drobnosti preč, mená po slovensky, farby appky', () => {
    const layers = [
        { id: 'background', type: 'background' },
        { id: 'ne', source: 'ne2_shaded', type: 'raster' },
        { id: 'water', type: 'fill' },
        { id: 'poi_r1', type: 'symbol' },
        { id: 'boundary_country', type: 'line' },
        { id: 'highway_motorway', type: 'line' },
        { id: 'other_line', type: 'line' },
        { id: 'waterway_river', type: 'line' },
        { id: 'place_city', type: 'symbol', layout: { 'text-field': 'x', 'text-variable-anchor': ['top'], 'icon-image': 'y' } },
        { id: 'place_country', type: 'symbol', layout: { 'text-field': 'x' } },
        { id: 'sym', type: 'symbol', layout: {} },
    ];
    const s = upravStyl({ version: 8, layers });
    /** @param {string} id */
    const l = (id) => s.layers.find((/** @type {{ id: string }} */ x) => x.id === id);
    assert.equal(l('poi_r1'), undefined);
    assert.equal(l('background'), undefined);
    assert.equal(l('ne').layout.visibility, 'none');
    assert.equal(l('water').paint['fill-color'], RADAR.mapa.voda);
    assert.equal(l('boundary_country').paint['line-color'], RADAR.mapa.hranica);
    assert.equal(l('highway_motorway').paint['line-color'], RADAR.mapa.cesta);
    assert.equal(l('other_line').paint, undefined);
    assert.equal(l('waterway_river').paint['line-color'], RADAR.mapa.voda);
    assert.equal(l('place_city').layout['text-anchor'], 'top');
    assert.equal(l('place_city').layout['icon-image'], undefined);
    assert.equal(l('place_country').layout['text-anchor'], 'center');
    assert.deepEqual(l('place_country').layout['text-field'][1], ['get', 'name:sk']);
});

test('pasOsi: bez dažďa nič, sila ide do výšky', () => {
    assert.deepEqual(pasOsi([0, 0]), []);
    const p = pasOsi([0, 255]);
    assert.deepEqual(p, [{ poz: 1, vyska: 1, bajt: 255, typ: 0 }]);
    assert.equal(pasOsi([10, 20], [0, 2])[1].typ, 2);
});

test('obnovitRadar: až keď mala vyjsť ďalšia snímka, najviac raz za pokus', () => {
    const t = Date.UTC(2026, 10, 27, 10, 0);
    const min = 60000;
    const caka = (RADAR.krokMin + RADAR.zverejnenieMin) * min;
    assert.equal(obnovitRadar(0, 0, t), false, 'bez snímky čaká prvé načítanie');
    assert.equal(obnovitRadar(t, t, t + caka - 1), false, 'ďalšia ešte nevyšla');
    assert.equal(obnovitRadar(t, t, t + caka), true);
    assert.equal(obnovitRadar(t, t + caka, t + caka + RADAR.obnovaPokusMs - 1), false, 'pokus pred chvíľou');
    assert.equal(obnovitRadar(t, t + caka, t + caka + RADAR.obnovaPokusMs), true, 'snímka neprišla, skúsi znova');
});

test('satelitCasy: od najnovšej, ktorá už asi vyšla, cez celú minulosť osi po 15 minútach', () => {
    const now = Date.UTC(2026, 10, 23, 18, 51);
    const casy = satelitCasy(now);
    // 18:51 - 20 min = 18:31, snímka 18:30.
    assert.equal(casy.at(-1), Date.UTC(2026, 10, 23, 18, 30));
    assert.equal(casy[0], Date.UTC(2026, 10, 23, 16, 30));
    assert.equal(casy.length, RADAR.minulostMin / RADAR.satelit.krokMin + 1);
    assert.ok(casy.every((t, i) => i === 0 || t - casy[i - 1] === RADAR.satelit.krokMin * 60000));
});

test('radarSatelitUrl: výrez v metroch EPSG:3857, pomer strán a čas na minúty', () => {
    const u = new URL(radarSatelitUrl({ x0: 0.5, y0: 0.25, x1: 0.75, y1: 0.5 }, Date.UTC(2026, 10, 23, 18, 45, 30)));
    assert.equal(u.origin, new URL(RADAR.satelit.url).origin);
    assert.equal(u.searchParams.get('layers'), RADAR.satelit.vrstva);
    assert.equal(u.searchParams.get('crs'), 'EPSG:3857');
    const [minx, miny, maxx, maxy] = String(u.searchParams.get('bbox')).split(',').map(Number);
    assert.deepEqual([minx, miny], [0, 0]);
    assert.ok(Math.abs(maxx - 10018754) < 2 && Math.abs(maxy - 10018754) < 2);
    assert.equal(u.searchParams.get('width'), String(RADAR.satelit.sirka));
    assert.equal(u.searchParams.get('height'), String(RADAR.satelit.sirka));
    assert.equal(u.searchParams.get('time'), '2026-11-23T18:45:00Z');
});

test('oblakyZMasky: biela je oblak, zelená a modrá jasno, priehľadné nič; okraj je mäkký', () => {
    const w = 12;
    const h = 3;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            // Vľavo oblak, vpravo zelená zem, posledný stĺpec modrá voda.
            rgba.set(x < 6 ? [255, 255, 255, 255] : x < 11 ? [0, 200, 0, 255] : [0, 0, 255, 255], p);
        }
    const f = oblakyZMasky(rgba, w, h, 1);
    assert.equal(f[0], 255);
    assert.equal(f[w - 1], 0);
    assert.ok(f[5] < 255 && f[5] > 127, 'pri okraji slabne');
    assert.ok(f[6] > 0 && f[6] < 128, 'za okrajom ešte trochu');
    assert.deepEqual([...oblakyZMasky(new Uint8Array([255, 255, 255, 0]), 1, 1, 1)], [0]);
});

test('oblakySatelitu: satelit drží do teraz, potom a pred prvou snímkou sa prelieva do modelu', () => {
    const m = 60000;
    const casy = [0, 15 * m, 30 * m];
    const teraz = 50 * m;
    assert.equal(oblakySatelitu([], 0, teraz), null);
    assert.deepEqual(oblakySatelitu(casy, 20 * m, teraz), { a: 1, b: 2, f: 1 / 3, vaha: 1 });
    assert.deepEqual(oblakySatelitu(casy, 15 * m, teraz), { a: 1, b: 2, f: 0, vaha: 1 });
    // Po poslednej snímke do teraz posledná snímka naplno.
    assert.deepEqual(oblakySatelitu(casy, teraz, teraz), { a: 2, b: 2, f: 0, vaha: 1 });
    const p = RADAR.satelit.prechodMin * m;
    assert.equal(oblakySatelitu(casy, teraz + p / 2, teraz)?.vaha, 0.5);
    assert.equal(oblakySatelitu(casy, teraz + p, teraz), null);
    assert.deepEqual(oblakySatelitu(casy, -p / 4, teraz), { a: 0, b: 0, f: 0, vaha: 0.75 });
    assert.equal(oblakySatelitu(casy, -p, teraz), null);
});

test('textMeskania: čas poslednej snímky v miestnom čase', () => {
    assert.equal(textMeskania(CAS, 60), 'Radar OPERA mešká. Posledné meranie je z 08:30.');
});
