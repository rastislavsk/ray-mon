// Huawei Northbound API: prevod odpovedí podľa príkladov z oficiálnej referencie SmartPVMS Plant
// V600R024C10 Northbound Interface Reference-V6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    checkNbLogin,
    NB,
    nbPv,
    nbServer,
    parseNbDevDns,
    parseNbDevices,
    parseNbDevReal,
    parseNbHistory,
    parseNbMeters,
    parseNbSiet,
    parseNbStationReal,
    parseNbStations,
    parseNbSietRok,
    parseNbStationYear,
} from '../shared/huawei-nb.js';
import { validatePv } from '../shared/schema.js';
import { udajeNote } from '../shared/setup-texts.js';
import { VyrobcaChyba } from '../shared/vyrobca.js';
import { udajeOk } from '../shared/zdroje.js';

const NOW = new Date('2026-09-05T11:00:00Z');

test('nbServer: len servery FusionSolar cez https, aj zadané bez https://', () => {
    assert.equal(nbServer('eu5.fusionsolar.huawei.com'), 'eu5.fusionsolar.huawei.com');
    assert.equal(nbServer(' https://EU5.fusionsolar.huawei.com/thirdData/login '), 'eu5.fusionsolar.huawei.com');
    assert.equal(nbServer('fusionsolar.huawei.com'), 'fusionsolar.huawei.com');
    for (const bad of [
        'example.com',
        'eu5.fusionsolar.huawei.com.example.com',
        'http://eu5.fusionsolar.huawei.com',
        'eu5.fusionsolar.huawei.com:8080',
        '',
        42,
        'x'.repeat(300),
    ])
        assert.equal(nbServer(bad), null, String(bad));
    assert.equal(udajeOk('huawei-northbound', { meno: 'a', heslo: 'b', server: 'eu5.fusionsolar.huawei.com' }), true);
    assert.equal(udajeOk('huawei-northbound', { meno: 'a', heslo: 'b', server: 'example.com' }), false);
    assert.equal(udajeNote('huawei-northbound', { server: 'example.com' })?.err, true);
    assert.equal(udajeNote('huawei-northbound', { server: 'eu5.fusionsolar.huawei.com' }), null);
});

test('prihlásenie: úspech prejde, zlé údaje hádžu s kódom', () => {
    checkNbLogin({ success: true, data: null, failCode: 0, params: null, message: null });
    assert.throws(
        () => checkNbLogin({ data: null, failCode: 20400, message: '', params: { currentTime: 1593777870514 }, success: false }),
        (e) => e instanceof VyrobcaChyba && e.kod === '20400' && e.zamietol,
    );
    assert.throws(() => checkNbLogin('nie json'), VyrobcaChyba);
});

test('zoznam elektrární a meničov podľa príkladov z referencie', () => {
    const stations = {
        success: true,
        data: {
            list: [
                { plantCode: 'NE=12345678', plantName: 'NMplant1', capacity: 146.5 },
                { plantCode: 'NE=23456789', plantName: 'plant2', capacity: 123.3 },
                { plantName: 'bez id' },
            ],
            pageCount: 1,
            pageNo: 1,
            pageSize: 100,
            total: 2,
        },
        failCode: 0,
        message: 'get plant list success',
    };
    assert.deepEqual(parseNbStations(stations), [
        { plant: 'NE=12345678', nazov: 'NMplant1' },
        { plant: 'NE=23456789', nazov: 'plant2' },
    ]);
    const devices = {
        success: true,
        data: [
            { id: -214543629611879, devName: '5fbfk4', stationCode: 'NE=12345678', devTypeId: 1, invType: 'SUN2000-17KTL' },
            { id: -214091680973855, devName: '6fbfk11', stationCode: 'NE=12345678', devTypeId: 1 },
            { id: 5, devName: 'meter', stationCode: 'NE=12345678', devTypeId: 17 },
            { id: 7, devName: 'dom', stationCode: 'NE=23456789', devTypeId: 38 },
            // Menič s batériou (PV&ESS) od SmartPVMS 26.2.0.
            { id: 8, devName: 'garaz', stationCode: 'NE=23456789', devTypeId: 23093 },
            { id: 9, devName: 'bateria', stationCode: 'NE=23456789', devTypeId: 39 },
        ],
        failCode: 0,
    };
    assert.deepEqual(parseNbDevices(devices), {
        'NE=12345678': { 1: [-214543629611879, -214091680973855] },
        'NE=23456789': { 38: [7], 23093: [8] },
    });
    assert.throws(
        () => parseNbDevices({ success: false, data: null, failCode: 20009 }),
        (e) => e instanceof VyrobcaChyba && e.kod === '20009' && !e.zamietol,
    );
});

test('elektromer: typ 17 aj 47, active_power vo W, kladný dodávka do siete, záporný odber', () => {
    const devices = {
        success: true,
        failCode: 0,
        data: [
            { id: 1, stationCode: 'NE=1', devTypeId: 1 },
            { id: 5, stationCode: 'NE=1', devTypeId: 47, devName: 'Meter-1' },
            { id: 6, stationCode: 'NE=2', devTypeId: 17 },
            { id: 7, stationCode: 'NE=2', devTypeId: 62 },
        ],
    };
    assert.deepEqual(parseNbMeters(devices), { 'NE=1': { 47: [5] }, 'NE=2': { 17: [6] } });
    assert.deepEqual(parseNbDevices(devices), { 'NE=1': { 1: [1] } }, 'elektromer nie je menič');
    // Skutočná odpoveď z 15. 11. 2026 10:44: dom 2,9 kW, výroba 1,5 kW, zo siete 1,4 kW.
    const real = { success: true, failCode: 0, data: [{ devId: 5, dataItemMap: { active_power: -1409, active_cap: 18653.5 } }] };
    assert.equal(parseNbSiet([real], [5]), -1.409);
    assert.equal(parseNbSiet([{ success: true, data: [{ devId: 5, dataItemMap: { active_power: '2350.4' } }] }], [5]), 2.35);
    assert.equal(parseNbSiet([real], [9]), null);
});

test('meranie: výkon meničov elektrárne, súčty z elektrárne, inak z meničov', () => {
    const dev = (/** @type {number} */ devId, /** @type {Record<string, number>} */ m) => ({ devId, dataItemMap: m });
    const devReal = {
        success: true,
        failCode: 0,
        data: [
            dev(1, { active_power: 3.2, day_cap: 10, total_cap: 900 }),
            dev(2, { active_power: 1.1, day_cap: 4, total_cap: 100 }),
            dev(9, { active_power: 99 }),
        ],
    };
    const sum = parseNbDevReal([devReal], [1, 2]);
    assert.deepEqual(sum, { kw: 4.300000000000001, day: 14, total: 1000 });
    assert.deepEqual(parseNbDevReal([devReal], [42]), { kw: null, day: null, total: null });
    const stationReal = {
        success: true,
        failCode: 0,
        data: [
            { stationCode: 'NE=1', dataItemMap: { day_power: 18.2, month_power: 410.5, total_power: 9876.4, real_health_state: 3 } },
            { stationCode: 'NE=2', dataItemMap: { day_power: 1 } },
            // Tak ako v príklade referencie 26.2.0: čísla ako text, N/A je neplatná hodnota.
            { stationCode: 'NE=4', dataItemMap: { day_power: '16770.0', month_power: '35100.0', total_power: 'N/A' } },
        ],
    };
    const station = parseNbStationReal(stationReal, 'NE=1');
    assert.deepEqual(station, { day: 18.2, month: 410.5, total: 9876.4 });
    assert.deepEqual(parseNbStationReal(stationReal, 'NE=4'), { day: 16770, month: 35100, total: null });
    const pv = nbPv(sum, station, 'Dvorany', NOW);
    assert.deepEqual(validatePv(pv), []);
    assert.deepEqual(
        [pv.realTimePowerKw, pv.dailyEnergyKwh, pv.monthEnergyKwh, pv.cumulativeEnergyKwh, pv.stationName],
        [sum.kw, 18.2, 410.5, 9876.4, 'Dvorany'],
    );
    // Krivku dňa Northbound nemá: čas merania nesie measuredAt.
    assert.deepEqual([pv.realCurveToday, pv.measuredAt], [[], NOW.toISOString()]);
    // Elektráreň bez súčtov: z meničov.
    const bez = nbPv(sum, parseNbStationReal(stationReal, 'NE=3'), '', NOW);
    assert.deepEqual([bez.dailyEnergyKwh, bez.monthEnergyKwh, bez.cumulativeEnergyKwh, bez.stationName], [14, null, 1000, null]);
    assert.throws(
        () => parseNbDevReal([{ success: false, failCode: 407 }], [1]),
        (e) => e instanceof VyrobcaChyba && e.kod === String(NB.tooFrequent) && !e.zamietol,
    );
});

test('odber a dodávka za posledný rok: tento rok + zvyšok minulého, bez minulého natiahnutý', () => {
    const riadok = (/** @type {string} */ k, /** @type {number} */ r, /** @type {object} */ m) => ({
        stationCode: k,
        collectTime: Date.UTC(r, 0, 1) - 3600000,
        dataItemMap: m,
    });
    const json = {
        success: true,
        failCode: 0,
        data: [
            riadok('NE=1', 2025, { buyPower: 8000, ongrid_power: 7000 }),
            riadok('NE=1', 2026, { buyPower: '6000', ongrid_power: 6500 }),
            riadok('NE=2', 2026, { buyPower: 3000 }),
            riadok('NE=3', 2026, { PVYield: 10 }),
        ],
    };
    // 1. 7. 2026: uplynulo 181 z 365 dní.
    const now = new Date('2026-07-01T00:00:00Z');
    const f = 181 / 365;
    assert.deepEqual(parseNbSietRok(json, 'NE=1', now), {
        odberKwh: Math.round(6000 + 8000 * (1 - f)),
        dodavkaKwh: Math.round(6500 + 7000 * (1 - f)),
    });
    assert.deepEqual(parseNbSietRok(json, 'NE=2', now), { odberKwh: Math.round(3000 / f), dodavkaKwh: null });
    assert.equal(parseNbSietRok(json, 'NE=3', now), null, 'bez elektromera');
    assert.equal(parseNbSietRok(json, 'NE=2', new Date('2026-01-10T00:00:00Z')), null, 'po pár dňoch roka sa nenaťahuje');
});

test('rok: tohtoročné PVYield (inak inverter_power), minuloročné nie', () => {
    const json = {
        success: true,
        failCode: 0,
        data: [
            { stationCode: 'NE=1', collectTime: Date.UTC(2025, 0, 1) - 3600000, dataItemMap: { PVYield: 9100 } },
            { stationCode: 'NE=1', collectTime: Date.UTC(2026, 0, 1) - 3600000, dataItemMap: { PVYield: '4321.5', inverter_power: 4300 } },
            { stationCode: 'NE=2', collectTime: Date.UTC(2026, 0, 1) - 3600000, dataItemMap: { inverter_power: 288760 } },
            { stationCode: 'NE=3', collectTime: Date.UTC(2025, 0, 1) - 3600000, dataItemMap: { PVYield: 50 } },
        ],
    };
    const now = new Date('2026-10-22T11:00:00Z');
    assert.equal(parseNbStationYear(json, 'NE=1', now), 4321.5);
    assert.equal(parseNbStationYear(json, 'NE=2', now), 288760);
    assert.equal(parseNbStationYear(json, 'NE=3', now), null, 'tento rok ešte nič');
    assert.throws(() => parseNbStationYear({ success: false, failCode: 401, data: null }, 'NE=1', now), VyrobcaChyba);
});

test('priebeh dňa: devDn meničov, 5-minútové body sčítané cez meniče, len dnes, za nimi aktuálny výkon', () => {
    const zoznam = {
        success: true,
        data: [
            { id: 1, devDn: 'NE=1', stationCode: 'NE=9', devTypeId: 38 },
            { id: 2, devDn: 'NE=2', stationCode: 'NE=9', devTypeId: 1 },
            { id: 3, devDn: 'NE=3', stationCode: 'NE=9', devTypeId: 17 },
            { id: 4, stationCode: 'NE=9', devTypeId: 38 },
        ],
    };
    assert.deepEqual(parseNbDevDns(zoznam), { 'NE=9': { 38: ['NE=1'], 1: ['NE=2'] } });
    // 5. 9. 2026 13:00 SELČ. Dva meniče v tom istom čase zberu sa sčítajú, včerajšok a prázdna hodnota nie.
    const now = new Date('2026-09-05T11:00:00Z');
    const bod = (/** @type {string} */ dn, /** @type {number} */ t, /** @type {unknown} */ kw) => ({
        devDn: dn,
        collectTime: t,
        dataItems: { active_power: kw },
    });
    const ráno = Date.UTC(2026, 8, 5, 6, 0);
    const krivka = parseNbHistory(
        [
            { success: true, data: [bod('NE=1', ráno, 1), bod('NE=1', Date.UTC(2026, 8, 4, 17, 0), 2), bod('NE=1', ráno + 300000, 'N/A')] },
            { success: true, data: [bod('NE=2', ráno, '0.5'), { devDn: 'NE=2' }] },
        ],
        now,
    );
    assert.deepEqual(krivka, { den: '2026-09-05', body: [[480, 1.5]] });
    assert.throws(() => parseNbHistory([{ success: false, failCode: 407 }], now), VyrobcaChyba);
});
