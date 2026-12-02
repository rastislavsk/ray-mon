import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TARIFF } from '../shared/config.js';
import {
    cenyRiadenia,
    dniMedzi,
    odberSaZmenil,
    odberZaRok,
    odberZMerania,
    poZlozkach,
    prazdneZlozky,
    sCenami,
    sOdberom,
    sOdberomFaktury,
} from '../shared/tarifa-ceny.js';
import { checkTariff, parseStoredTariff } from '../shared/tariff.js';
import { cenyTexty } from '../shared/setup-texts.js';

/** Tarifa z faktúry používateľa (Greenlogy + ZSD, 2. 12. 2026). @param {object} [z] */
const greenlogy = (z = {}) => ({
    ...TARIFF,
    bands: [
        { ...TARIFF.bands[0], komodita: 0.1297 },
        { ...TARIFF.bands[1], komodita: 0.1637 },
    ],
    zlozky: {
        ...prazdneZlozky(),
        dist: 0.0489,
        popDod: 135.84,
        popDist: 138.82,
        prebytok: /** @type {const} */ ('vb'),
        odber: 7892,
        dodavka: 7338,
        ...z,
    },
});

test('celková cena = elektrina + distribúcia + ročné poplatky na kWh odberu za rok', () => {
    const t = sCenami(greenlogy());
    // 274,66 € / 7 892 kWh = 0,0348 €.
    assert.deepEqual(
        t.bands.map((b) => b.price),
        [0.2134, 0.2474],
    );
    // Bez merania odberu odhad 4 000 kWh.
    assert.deepEqual(
        sCenami(greenlogy({ odber: null })).bands.map((b) => b.price),
        [0.2473, 0.2813],
    );
    // Staršia tarifa s celkovou cenou ostáva.
    const stara = { ...TARIFF, bands: TARIFF.bands.map((b) => ({ ...b, price: 0.2 })) };
    assert.equal(sCenami(stara), stara);
    assert.equal(poZlozkach(stara), false);
});

test('ceny riadenia: VB v deficite 50:50, VB v prebytku len distribúcia, výkup, nič, bez zložiek', () => {
    assert.deepEqual(cenyRiadenia(greenlogy()), { slnko: 0.1467, siet: { nt: 0.1786, vt: 0.2126 } });
    assert.deepEqual(cenyRiadenia(greenlogy({ dodavka: 9000 })), { slnko: 0, siet: { nt: 0.0489, vt: 0.0489 } });
    // Bez ročnej bilancie sa ráta s deficitom.
    assert.equal(cenyRiadenia(greenlogy({ dodavka: null })).slnko, 0.1467);
    assert.equal(cenyRiadenia(greenlogy({ prebytok: 'vykup', vykup: 0.05 })).slnko, 0.05);
    assert.equal(cenyRiadenia(greenlogy({ prebytok: 'vykup' })).slnko, 0);
    assert.equal(cenyRiadenia(greenlogy({ prebytok: 'nic' })).slnko, 0);
    const stara = { ...TARIFF, bands: TARIFF.bands.map((b, i) => ({ ...b, price: i ? 0.215 : 0.2057 })) };
    assert.deepEqual(cenyRiadenia(stara), { slnko: 0, siet: { nt: 0.2057, vt: 0.215 } });
});

test('odber za rok: s minulým rokom, natiahnutý, bez dát', () => {
    assert.deepEqual(odberZaRok({ tento: { odber: 6000, dodavka: null }, minuly: { odber: 8000, dodavka: 7000 } }, 0.5), {
        odberKwh: 10000,
        dodavkaKwh: null,
    });
    assert.deepEqual(odberZaRok({ tento: { odber: 1000, dodavka: 500 }, minuly: null }, 0.25), { odberKwh: 4000, dodavkaKwh: 2000 });
    assert.equal(odberZaRok({ tento: null, minuly: null }, 0.5), null);
    assert.equal(odberZaRok({ tento: { odber: 100, dodavka: 0 }, minuly: null }, 0.01), null);
});

const NB = 'huawei-northbound';

test('sOdberom: odber z merania aj do tarify bez zložiek, s odkiaľ a kedy, celková cena sa prepočíta', () => {
    const t = sOdberom(TARIFF, { odberKwh: 7891.6, dodavkaKwh: 7338.2 }, NB, '2026-12-02');
    assert.deepEqual(t.zlozky && [t.zlozky.odber, t.zlozky.dodavka, t.zlozky.odberZ, t.zlozky.odberD], [7892, 7338, NB, '2026-12-02']);
    assert.equal(sOdberom(TARIFF, { odberKwh: 100, dodavkaKwh: null }, NB, '2026-12-02').zlozky?.dodavka, null);
    assert.deepEqual(
        sOdberom(greenlogy({ odber: null }), { odberKwh: 7892, dodavkaKwh: 7338 }, NB, '2026-12-02').bands.map((b) => b.price),
        [0.2134, 0.2474],
    );
});

test('odberSaZmenil: zapíše sa pri zmene hodnoty, zdroja či dňa, inak nie', () => {
    const rok = { odberKwh: 7892, dodavkaKwh: 7338 };
    const dnes = sOdberom(greenlogy(), rok, NB, '2026-12-02');
    assert.equal(odberSaZmenil(dnes, sOdberom(dnes, rok, NB, '2026-12-02')), false);
    assert.equal(odberSaZmenil(dnes, sOdberom(dnes, rok, NB, '2026-12-03')), true);
    assert.equal(odberSaZmenil(dnes, sOdberom(dnes, { ...rok, odberKwh: 7900 }, NB, '2026-12-02')), true);
    assert.equal(odberSaZmenil(dnes, sOdberom(dnes, { ...rok, dodavkaKwh: null }, NB, '2026-12-02')), true);
    assert.equal(odberSaZmenil(TARIFF, dnes), true);
});

test('odberZMerania: čerstvý z merania, ktoré beží a odber vie posielať', () => {
    const z = { ...prazdneZlozky(), odber: 7892, odberZ: NB, odberD: '2026-11-20' };
    assert.equal(odberZMerania(z, NB, true, '2026-12-02'), true);
    assert.equal(odberZMerania(z, NB, true, '2026-12-05'), false, 'starší ako 14 dní');
    assert.equal(odberZMerania(z, NB, false, '2026-12-02'), false, 'spôsob odber nevie');
    assert.equal(odberZMerania(z, 'deye-aplikacia', true, '2026-12-02'), false, 'iný zdroj');
    assert.equal(odberZMerania(z, null, true, '2026-12-02'), false);
    assert.equal(odberZMerania({ ...z, odber: null }, NB, true, '2026-12-02'), false);
    assert.equal(odberZMerania({ ...z, odberD: undefined }, NB, true, '2026-12-02'), false);
    assert.equal(dniMedzi('2026-11-20', '2026-12-02'), 12);
});

test('sOdberomFaktury: odber z faktúry, prázdne pole bez hodnoty, celková cena sa prepočíta', () => {
    const t = sOdberomFaktury(greenlogy({ odber: null, odberZ: NB, odberD: '2026-11-01' }), 'odber', 7891.6);
    assert.deepEqual(t.zlozky && [t.zlozky.odber, t.zlozky.odberZ, t.zlozky.odberD], [7892, 'faktura', '2026-11-01']);
    assert.deepEqual(
        t.bands.map((b) => b.price),
        [0.2134, 0.2474],
    );
    assert.equal(sOdberomFaktury(TARIFF, 'dodavka', NaN).zlozky?.dodavka, null);
});

test('uložená tarifa po zložkách: prečíta sa, chybné zložky ju zahodia', () => {
    const t = parseStoredTariff(JSON.parse(JSON.stringify(greenlogy())));
    assert.deepEqual(
        t?.bands.map((b) => b.price),
        [0.2134, 0.2474],
    );
    assert.equal(t?.zlozky?.prebytok, 'vb');
    assert.equal(parseStoredTariff({ ...greenlogy(), zlozky: { ...greenlogy().zlozky, prebytok: 'iny' } }), null);
    assert.equal(parseStoredTariff({ ...greenlogy(), zlozky: { ...greenlogy().zlozky, dist: 'x' } }), null);
    assert.equal(parseStoredTariff({ ...greenlogy(), zlozky: { ...greenlogy().zlozky, popDod: -1 } }), null);
    assert.equal(parseStoredTariff({ ...greenlogy(), zlozky: { ...greenlogy().zlozky, odber: -1 } }), null);
    assert.equal(parseStoredTariff({ ...greenlogy(), zlozky: { ...greenlogy().zlozky, vykup: 99 } }), null);
    const zla = greenlogy();
    zla.bands[0] = { ...zla.bands[0], komodita: 99 };
    assert.ok(checkTariff(zla).errors.length);
});

test('texty Ceny: úspora slnka podľa prebytku, celková cena, staršia tarifa', () => {
    const vb = cenyTexty(sCenami(greenlogy()));
    assert.match(vb.prebytok ?? '', /napoly z NT a napoly z VT\. Slnko rovno do spotrebičov ušetrí 0,03 € v NT a 0,07 € vo VT na kWh\./);
    assert.match(vb.celkom ?? '', /asi 0,21 € v NT a 0,25 € vo VT - ročné poplatky appka rozpočíta na 7 892 kWh odberu za rok/);
    assert.match(cenyTexty(sCenami(greenlogy({ odber: null }))).celkom ?? '', /na odhad 4 000 kWh, doplň odber z faktúry/);
    assert.match(cenyTexty(sCenami(greenlogy({ dodavka: 9000 }))).prebytok ?? '', /dodáš viac.*ušetrí 0,05 € v NT/);
    assert.match(cenyTexty(sCenami(greenlogy({ prebytok: 'vykup', vykup: 0.05 }))).prebytok ?? '', /dostaneš 0,05 €/);
    assert.match(
        cenyTexty(sCenami(greenlogy({ prebytok: 'nic', popDod: null, popDist: null }))).celkom ?? '',
        /asi 0,18 € v NT a 0,21 € vo VT\. Tieto/,
    );
    const jedna = sCenami({
        ...greenlogy(),
        bands: [{ id: 'j', name: 'Cena', level: /** @type {const} */ ('bezna'), price: null, komodita: 0.15 }],
    });
    assert.match(cenyTexty(jedna).prebytok ?? '', /z ceny elektriny\. Slnko rovno do spotrebičov ušetrí 0,05 € na kWh/);
    const p3 = { id: 'p', name: 'Špička', level: /** @type {const} */ ('draha'), price: null, komodita: 0.2 };
    const tri = sCenami({ ...greenlogy(), bands: [...greenlogy().bands, p3] });
    assert.match(cenyTexty(tri).prebytok ?? '', /rovným dielom z každého pásma.* v NT, .* vo VT a .* v Špička/);
    const stara = { ...TARIFF, bands: TARIFF.bands.map((b) => ({ ...b, price: 0.2 })) };
    assert.match(cenyTexty(stara).stara ?? '', /Teraz máš celkovú cenu NT 0,20 · VT 0,20 €\/kWh/);
    assert.equal(cenyTexty(TARIFF).stara, null);
});

test('uložená tarifa: dátumy pripomienky a odkiaľ je odber sa prečítajú, zlé sa zahodia bez straty tarify', () => {
    const t = parseStoredTariff({
        ...greenlogy({ odberZ: 'faktura', odberD: '2026-12-02' }),
        zuctovanie: '2026-03-31',
        potvrdene: '2026-12-02',
    });
    assert.deepEqual(
        [t?.zuctovanie, t?.potvrdene, t?.zlozky?.odberZ, t?.zlozky?.odberD],
        ['2026-03-31', '2026-12-02', 'faktura', '2026-12-02'],
    );
    const zle = parseStoredTariff({ ...greenlogy({ odberZ: 'Zlé <b>', odberD: '2026-13-45' }), zuctovanie: 'včera', potvrdene: 5 });
    assert.ok(zle);
    assert.deepEqual([zle.zuctovanie, zle.potvrdene, zle.zlozky?.odberZ, zle.zlozky?.odberD], [undefined, undefined, undefined, undefined]);
});
