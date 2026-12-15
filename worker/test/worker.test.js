import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AUTO_NABIJA, BOJLER, ZDIELANIE } from '../../shared/config.js';
import {
    handleAuto,
    handleAutoMeranie,
    handleAutoOznam,
    handleKlima,
    handleKlimaStav,
    handleZasuvka,
    handleZasuvky,
    handleSpotrebic,
    handleSpotrebicOznam,
    handleBezi,
    handleBojler,
    handleBojlerOznam,
    handleBojlerPecat,
    handleBojlerRezim,
    handleBojlerHranica,
    handleBojlerPlan,
    handleBojlerTermin,
    handleBojlerTerminOznam,
    handleBojlerStav,
    handleHistoria,
    handlePripoj,
    handlePv,
    handleRequest,
    handleUcenie,
    handleSvetlo,
    handleSvetloStav,
    handleIzbaStav,
    handleVonku,
    handleVonkuStav,
} from '../src/index.js';
import { Svetlo } from '../src/svetlo.js';
import { Izba } from '../src/izba.js';
import { naucene } from '../../shared/ucenie.js';
import { autoTiche } from '../../shared/auto-nabija.js';
import { NB } from '../../shared/huawei-nb.js';
import { UcetHuawei } from '../src/ucet.js';
import { otvor, pecatKey, zapecat } from '../src/pecat.js';
import { odberTelefonu, rozsifruj, vapidTest } from './push-pomoc.js';

const fixture = (/** @type {string} */ name) => readFileSync(new URL(`../../test/fixtures/${name}`, import.meta.url), 'utf8');
const NOW = new Date('2026-09-05T11:00:00Z');
// Tajný kľúč len pre testy (32 bajtov v base64); skutočný je v nastavení Workera.
const ENV = { PECAT_KLUC: btoa('0123456789abcdef0123456789abcdef') };
const INY = { PECAT_KLUC: btoa('fedcba9876543210fedcba9876543210') };

/** Podvrhnutý fetch: stačí mu adresa, typ `fetch` mu dá toto jediné pretypovanie. @param {(url: string) => Promise<Response>} fn */
const asFetch = (fn) => /** @type {typeof fetch} */ (/** @type {unknown} */ (fn));

/** @param {Record<string, string | null>} routes */
function fakeFetch(routes) {
    return asFetch(async (url) => {
        const body = routes[url];
        if (body === undefined) return new Response('not found', { status: 404 });
        if (body === null) return new Response('boom', { status: 500 });
        return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    });
}

const KIOSK_PAGE = 'https://region01eu5.fusionsolar.huawei.com/pvmswebsite/nologin/assets/build/index.html#/kiosk?kk=Abc123xyz';
const KIOSK_API = 'https://region01eu5.fusionsolar.huawei.com/rest/pvms/web/kiosk/v1/station-kiosk-file?kk=Abc123xyz';
const post = (/** @type {string} */ path, /** @type {string} */ body) => new Request(`https://w.test${path}`, { method: 'POST', body });
const pvRequest = (/** @type {string} */ body) => post('/pv', body);
const pripojRequest = (/** @type {unknown} */ body) => post('/pripoj', JSON.stringify(body));
const kioskOk = () => fakeFetch({ [KIOSK_API]: fixture('kiosk.json') });

test('pečať: zapečatený prístup sa otvorí len tým istým kľúčom a nedá sa v ňom nič prečítať', async () => {
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const pecat = await zapecat(key, { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    assert.match(pecat, /^v1\.[A-Za-z0-9_-]+$/);
    assert.ok(!pecat.includes('Abc123xyz'));
    assert.notEqual(await zapecat(key, { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } }), pecat, 'zakaždým iný vektor');
    assert.deepEqual(await otvor(key, pecat, NOW), { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    const iny = /** @type {Promise<CryptoKey>} */ (pecatKey(INY.PECAT_KLUC));
    assert.equal(await otvor(iny, pecat, NOW), null);
    assert.equal(await otvor(key, `${pecat.slice(0, -2)}AA`, NOW), null, 'pozmenený balíček');
    assert.equal(await otvor(key, 'v2.abc', NOW), null);
    assert.equal(pecatKey(undefined), null);
    assert.throws(() => pecatKey(btoa('kratky')), /32 bajtov/);
});

test('POST /pripoj: kiosk nájde elektráreň, vráti jej meno, meranie a zapečatený prístup', async () => {
    /** @type {string[]} */ const calls = [];
    const f = kioskOk();
    const spy = asFetch(async (url) => (calls.push(url), f(url)));
    const res = await handleRequest(pripojRequest({ sposob: 'huawei-kiosk', udaje: { odkaz: KIOSK_PAGE } }), ENV, NOW, spy);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const { stanice } = await res.json();
    assert.equal(stanice.length, 1);
    assert.equal(stanice[0].pv.realTimePowerKw, 6.412);
    assert.ok(stanice[0].nazov, 'meno elektrárne z kiosku');
    assert.equal(stanice[0].nazov, stanice[0].pv.stationName);
    assert.deepEqual(calls, [KIOSK_API]);

    // Zapečatený prístup funguje na meranie.
    const meranie = await handleRequest(pvRequest(stanice[0].pecat), ENV, NOW, kioskOk());
    assert.equal(meranie.status, 200);
    const body = await meranie.json();
    assert.equal(body.pv.realTimePowerKw, 6.412);
    assert.equal(body.pecat, undefined, 'prístup sa neobnovil, appka si nechá ten svoj');
});

test('POST /pripoj: zlé údaje 400 bez sťahovania, výpadok výrobcu 502, bez kľúča Workera 503', async () => {
    let called = false;
    const never = asFetch(async () => ((called = true), new Response('{}')));
    for (const body of [
        { sposob: 'huawei-kiosk', udaje: { odkaz: 'https://example.com/?kk=Abc123xyz' } },
        { sposob: 'neznamy', udaje: {} },
        { sposob: 'huawei-kiosk' },
        { sposob: 'huawei-kiosk', udaje: { odkaz: 42 } },
    ]) {
        const res = await handlePripoj(pripojRequest(body), ENV, NOW, never);
        assert.equal(res.status, 400);
        assert.deepEqual(await res.json(), { chyba: 'udaje' });
    }
    assert.equal((await handlePripoj(post('/pripoj', 'nie json'), ENV, NOW, never)).status, 400);
    assert.equal(called, false);

    const req = () => pripojRequest({ sposob: 'huawei-kiosk', udaje: { odkaz: KIOSK_PAGE } });
    const down = await handlePripoj(req(), ENV, NOW, fakeFetch({ [KIOSK_API]: null }));
    assert.equal(down.status, 502);
    assert.ok(!(await down.text()).includes('Abc123xyz'));
    // Kiosk s neplatným kľúčom odpovedá, len bez dát - to sú zlé údaje, nie výpadok.
    const junk = await handlePripoj(req(), ENV, NOW, fakeFetch({ [KIOSK_API]: '{"nie":"kiosk"}' }));
    assert.equal(junk.status, 400);
    assert.equal((await handlePripoj(req(), {}, NOW, kioskOk())).status, 503);
});

test('POST /pv: holý odkaz na kiosk (appka spred zapečatenia) vráti pv aj zapečatený prístup', async (t) => {
    const log = t.mock.method(console, 'log', () => {});
    const res = await handleRequest(pvRequest(KIOSK_PAGE), ENV, NOW, kioskOk());
    // Úspešné meranie je v logu so spôsobom, bez odkazu.
    assert.deepEqual(
        log.mock.calls.map((c) => c.arguments[0]),
        ['meranie: huawei-kiosk'],
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const body = await res.json();
    assert.equal(body.pv.realTimePowerKw, 6.412);
    assert.equal(body.pv.updatedAt, NOW.toISOString());
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    assert.deepEqual(await otvor(key, body.pecat, NOW), { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    // Bez kľúča Workera meria ďalej, len bez pečate.
    const bezKluca = await (await handleRequest(pvRequest(KIOSK_PAGE), {}, NOW, kioskOk())).json();
    assert.equal(bezKluca.pv.realTimePowerKw, 6.412);
    assert.equal(bezKluca.pecat, undefined);
});

test('POST /pv: cudzí odkaz, cudzia pečať či príliš dlhé telo 400 bez sťahovania, výpadok 502', async () => {
    let called = false;
    const never = asFetch(async () => ((called = true), new Response('{}')));
    const cudzia = await zapecat(/** @type {Promise<CryptoKey>} */ (pecatKey(INY.PECAT_KLUC)), {
        sposob: 'huawei-kiosk',
        pristup: { odkaz: KIOSK_PAGE },
    });
    for (const body of ['https://example.com/?kk=Abc123xyz', cudzia, 'v1.nezmysel', 'x'.repeat(20000)])
        assert.equal((await handlePv(pvRequest(body), ENV, NOW, never)).status, 400);
    assert.equal(called, false);
    const down = await handlePv(pvRequest(KIOSK_PAGE), ENV, NOW, fakeFetch({ [KIOSK_API]: null }));
    assert.equal(down.status, 502);
    assert.ok(!(await down.text()).includes('Abc123xyz'));
});

test('POST /pv: neplatný kľúč kiosku (404) sa neopakuje, výpadok servera áno', async () => {
    /** @type {string[]} */ const calls = [];
    /** @param {number} status */
    const kiosk = (status) => asFetch(async (url) => (calls.push(url), new Response('x', { status })));
    assert.equal((await handlePv(pvRequest(KIOSK_PAGE), ENV, NOW, kiosk(404))).status, 502);
    assert.equal(calls.length, 1, 'druhý pokus by dopadol rovnako');
    calls.length = 0;
    assert.equal((await handlePv(pvRequest(KIOSK_PAGE), ENV, NOW, kiosk(503))).status, 502);
    assert.equal(calls.length, 2);
});

test('iné cesty 404, iné metódy 405, OPTIONS 204', async () => {
    assert.equal((await handleRequest(new Request('https://w.test/'), ENV, NOW)).status, 404);
    assert.equal((await handleRequest(new Request('https://w.test/status'), ENV, NOW)).status, 404);
    assert.equal((await handleRequest(new Request('https://w.test/pv'), ENV, NOW)).status, 405);
    assert.equal((await handleRequest(new Request('https://w.test/pripoj'), ENV, NOW)).status, 405);
    const options = await handleRequest(new Request('https://w.test/pripoj', { method: 'OPTIONS' }), ENV, NOW);
    assert.equal(options.status, 204);
    assert.equal(options.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
});

/**
 * Podvrhnutý server výrobcu: odpoveď podľa začiatku adresy, zapamätá si volania.
 * @param {Array<[string, number, unknown]>} routes [začiatok adresy, status, JSON]
 */
function vyrobca(routes) {
    /** @type {Array<{ url: string, init: any }>} */ const calls = [];
    const impl = /** @type {typeof fetch} */ (
        /** @type {unknown} */ (
            async (/** @type {string} */ url, /** @type {any} */ init) => {
                calls.push({ url, init });
                const r = routes.find(([prefix]) => url.startsWith(prefix));
                if (!r) return new Response('not found', { status: 404 });
                return new Response(JSON.stringify(r[2]), { status: r[1], headers: { 'content-type': 'application/json' } });
            }
        )
    );
    return { impl, calls };
}

/** Pripojí a hneď zmeria prvú nájdenú elektráreň. @param {unknown} body @param {typeof fetch} impl */
async function pripojAMeraj(body, impl) {
    const res = await handlePripoj(pripojRequest(body), ENV, NOW, impl);
    const json = await res.json();
    if (res.status !== 200) return { status: res.status, json };
    const meranie = await handlePv(pvRequest(json.stanice[0].pecat), ENV, NOW, impl);
    return { status: 200, json, meranie: await meranie.json() };
}

const FOX_LIST = { errno: 0, result: { data: [{ deviceSN: '60BH1234', stationName: 'Dvorany' }] } };
const FOX_REAL = { errno: 0, result: [{ deviceSN: '60BH1234', datas: [{ variable: 'pvPower', unit: 'kW', value: 3.4 }] }] };
const FOX_GEN = { errno: 0, result: { today: 18.2, month: 410.5, cumulative: 9876.4 } };

test('Fox ESS: kľúč nájde menič, meria podpísanými požiadavkami len na foxesscloud.com', async () => {
    const f = vyrobca([
        ['https://www.foxesscloud.com/op/v0/device/list', 200, FOX_LIST],
        ['https://www.foxesscloud.com/op/v1/device/real/query', 200, FOX_REAL],
        ['https://www.foxesscloud.com/op/v0/device/generation?sn=60BH1234', 200, FOX_GEN],
    ]);
    const r = await pripojAMeraj({ sposob: 'foxess-kluc', udaje: { kluc: 'tajny-kluc' } }, f.impl);
    assert.equal(r.status, 200);
    assert.equal(r.json.stanice[0].nazov, 'Dvorany');
    assert.equal(r.json.stanice[0].pv.realTimePowerKw, 3.4);
    assert.ok(!r.json.stanice[0].pecat.includes('tajny'), 'kľúč nie je v pečati čitateľný');
    assert.deepEqual([r.meranie.pv.realTimePowerKw, r.meranie.pv.dailyEnergyKwh, r.meranie.pv.cumulativeEnergyKwh], [3.4, 18.2, 9876.4]);
    assert.ok(f.calls.every((c) => c.url.startsWith('https://www.foxesscloud.com/op/')));
    assert.ok(f.calls.every((c) => c.init.headers.token === 'tajny-kluc' && /^[0-9a-f]{32}$/.test(c.init.headers.signature)));
    const real = f.calls.find((c) => c.url.endsWith('/real/query'));
    assert.deepEqual(JSON.parse(real?.init.body), { sns: ['60BH1234'], variables: ['pvPower'] });
});

test('Fox ESS: zlý kľúč 400, priveľa dopytov a výpadok 502', async () => {
    const zly = vyrobca([['https://www.foxesscloud.com/', 200, { errno: 41809, msg: 'illegal token' }]]);
    assert.equal((await pripojAMeraj({ sposob: 'foxess-kluc', udaje: { kluc: 'x' } }, zly.impl)).status, 400);
    const casto = vyrobca([['https://www.foxesscloud.com/', 200, { errno: 40400 }]]);
    assert.equal((await pripojAMeraj({ sposob: 'foxess-kluc', udaje: { kluc: 'x' } }, casto.impl)).status, 502);
    const dole = vyrobca([['https://www.foxesscloud.com/', 503, {}]]);
    assert.equal((await pripojAMeraj({ sposob: 'foxess-kluc', udaje: { kluc: 'x' } }, dole.impl)).status, 502);
    assert.equal((await pripojAMeraj({ sposob: 'foxess-kluc', udaje: { kluc: '' } }, dole.impl)).status, 400);
});

const SOLAX_OK = {
    success: true,
    exception: 'Query success!',
    result: { acpower: 3100, yieldtoday: 13.6, yieldtotal: 31120.6, powerdc1: 3300 },
};

test('SolaX: token a číslo modulu, adresa sa skladá len zo servera SolaX', async () => {
    const f = vyrobca([['https://www.solaxcloud.com/proxyApp/proxy/api/getRealtimeInfo.do?tokenId=', 200, SOLAX_OK]]);
    const udaje = { token: '20200722185111234567890', sn: 'SXABCDEFGH' };
    const r = await pripojAMeraj({ sposob: 'solax-token', udaje }, f.impl);
    assert.equal(r.status, 200);
    assert.deepEqual([r.meranie.pv.realTimePowerKw, r.meranie.pv.dailyEnergyKwh], [3.3, 13.6]);
    assert.equal(
        f.calls[0].url,
        'https://www.solaxcloud.com/proxyApp/proxy/api/getRealtimeInfo.do?tokenId=20200722185111234567890&sn=SXABCDEFGH',
    );
    const zly = vyrobca([['https://www.solaxcloud.com/', 200, { success: false, exception: 'tokenId error', result: null }]]);
    assert.equal((await pripojAMeraj({ sposob: 'solax-token', udaje }, zly.impl)).status, 400);
    // Údaje, z ktorých by sa dala poskladať iná adresa, sa ani nepošlú.
    const never = vyrobca([]);
    assert.equal((await pripojAMeraj({ sposob: 'solax-token', udaje: { ...udaje, sn: 'x&y=1' } }, never.impl)).status, 400);
    assert.equal(never.calls.length, 0);
});

test('Victron: token nájde inštalácie, výkon z diagnostiky, zlý token 400', async () => {
    const B = 'https://vrmapi.victronenergy.com/v2';
    const diag = { success: true, records: [{ dbusServiceType: 'solarcharger', dbusPath: '/Yield/Power', rawValue: 2400 }] };
    const f = vyrobca([
        [`${B}/users/me`, 200, { success: true, user: { id: 22 } }],
        [
            `${B}/users/22/installations`,
            200,
            {
                success: true,
                records: [
                    { idSite: 7, name: 'Chata' },
                    { idSite: 8, name: 'Dom' },
                ],
            },
        ],
        [`${B}/installations/7/diagnostics`, 200, diag],
        [`${B}/installations/8/diagnostics`, 503, {}],
    ]);
    const r = await pripojAMeraj({ sposob: 'victron-token', udaje: { token: 'vrm-token' } }, f.impl);
    assert.equal(r.status, 200);
    assert.deepEqual(
        r.json.stanice.map((/** @type {any} */ s) => [s.nazov, s.pv && s.pv.realTimePowerKw]),
        [
            ['Chata', 2.4],
            ['Dom', null],
        ],
        'elektráreň, ktorá práve neodpovedá, sa ukáže bez merania',
    );
    assert.equal(r.meranie.pv.realTimePowerKw, 2.4);
    assert.ok(f.calls.every((c) => c.url.startsWith(B) && c.init.headers['x-authorization'] === 'Token vrm-token'));
    const zly = vyrobca([[`${B}/users/me`, 401, { success: false, errors: 'Not logged in', error_code: 'not_logged_in' }]]);
    assert.equal((await pripojAMeraj({ sposob: 'victron-token', udaje: { token: 'zly' } }, zly.impl)).status, 400);
});

// ---- Huawei Northbound --------------------------------------------------------------------

const NB_HOST = 'https://eu5.fusionsolar.huawei.com';

/** Ročné dáta elektrárne: každý rok od postavenia; collectTime je polnoc 1. 1. v pásme elektrárne (SEČ). */
const NB_ROKY = [
    { stationCode: 'NE=1', collectTime: Date.UTC(2025, 0, 1) - 3600000, dataItemMap: { PVYield: 9100, inverter_power: 9050 } },
    { stationCode: 'NE=1', collectTime: Date.UTC(2026, 0, 1) - 3600000, dataItemMap: { PVYield: 4321.5 } },
];

/** 5-minútové body meniča (SEČ, NOW je 13:00): včerajší večer (do dneška nepatrí) a dnešné ráno a obed. */
const NB_HISTORIA = [
    { devDn: 'NE=11', collectTime: Date.UTC(2026, 8, 4, 17, 0), dataItems: { active_power: 0.4 } },
    { devDn: 'NE=11', collectTime: Date.UTC(2026, 8, 5, 6, 0), dataItems: { active_power: 1.2 } },
    { devDn: 'NE=11', collectTime: Date.UTC(2026, 8, 5, 6, 5), dataItems: { active_power: null } },
    { devDn: 'NE=11', collectTime: Date.UTC(2026, 8, 5, 10, 50), dataItems: { active_power: 4.0 } },
];

/** Dáta getDevRealKpi: menič 11 a elektromer 5 (W). @param {number} sietW */
const nbReal = (sietW) => [
    { devId: 11, dataItemMap: { active_power: 4.2, day_cap: 20, total_cap: 5000 } },
    { devId: 5, dataItemMap: { active_power: sietW, active_cap: 18653.5 } },
];

/**
 * Podvrhnutý server Northbound. Prihlásenie vráti token v hlavičke `xsrf-token`, dáta len
 * s platným tokenom (inak failCode 305). `tokeny` je poradie tokenov, ktoré prihlásenia vydajú.
 * @param {{ heslo?: string, tokeny?: string[], platne?: string[], realFail?: number }} [opts]
 */
/**
 * Podvrhnutý fetch, ktorý pushe na push službu (oznámenia bojlera) zapíše a odpovie im stavom `status()`, ostatné pošle ďalej.
 * @param {typeof fetch} dalej @param {() => number} status
 */
function sPushom(dalej, status) {
    /** @type {Array<{ url: string, init: any }>} */ const pushe = [];
    const impl = /** @type {typeof fetch} */ (
        /** @type {unknown} */ (
            async (/** @type {string} */ url, /** @type {any} */ init) => {
                if (!url.startsWith('https://fcm.googleapis.com/')) return dalej(url, init);
                pushe.push({ url, init });
                return new Response(null, { status: status() });
            }
        )
    );
    return { impl, pushe };
}

function northbound(
    {
        heslo = 'tajne',
        tokeny = ['t1', 't2'],
        platne,
        realFail,
        loginFail,
        stationsFail,
        stareFail,
        devTyp = 38,
        rokFail,
        historiaFail,
        elektromer = false,
        sietW = () => -1409,
    } = /** @type {any} */ ({}),
) {
    /** @type {Array<{ path: string, body: any, token: string | null, cookie: string | null }>} */ const calls = [];
    let prihlasenia = 0;
    const valid = new Set(platne ?? tokeny);
    const ok = (/** @type {unknown} */ data) => Response.json({ success: true, failCode: 0, data });
    const fail = (/** @type {number} */ failCode) => Response.json({ success: false, failCode, data: null });
    /** Odpovede dátových ciest (s platným tokenom). @type {Record<string, () => Response>} */
    const data = {
        '/thirdData/stations': () => (stationsFail ? fail(stationsFail) : ok({ list: [{ plantCode: 'NE=1', plantName: 'Dvorany' }] })),
        // Starší zoznam (Historical Interfaces): bez stránkovania, stationCode a stationName.
        '/thirdData/getStationList': () =>
            stareFail ? fail(stareFail) : ok([{ stationCode: 'NE=1', stationName: 'Dvorany', capacity: 0.01 }]),
        '/thirdData/getDevList': () =>
            ok([
                { id: 11, devDn: 'NE=11', stationCode: 'NE=1', devTypeId: devTyp },
                ...(elektromer ? [{ id: 5, devDn: 'NE=5', stationCode: 'NE=1', devTypeId: 47 }] : []),
            ]),
        '/rest/openapi/pvms/nbi/v1/device/history': () => (historiaFail ? fail(historiaFail) : ok(NB_HISTORIA)),
        '/thirdData/getDevRealKpi': () => (realFail ? fail(realFail) : ok(nbReal(sietW()))),
        '/thirdData/getStationRealKpi': () =>
            ok([{ stationCode: 'NE=1', dataItemMap: { day_power: 21.5, month_power: 400, total_power: 5100 } }]),
        '/thirdData/getKpiStationYear': () => (rokFail ? fail(rokFail) : ok(NB_ROKY)),
    };
    /** @param {any} body */
    const login = (body) => {
        if (loginFail) return fail(loginFail);
        if (body.systemCode !== heslo) return fail(20400);
        const headers = new Headers({ 'xsrf-token': tokeny[prihlasenia++] ?? 'tX', 'content-type': 'application/json' });
        // Huawei CloudWAF a relácia nastavujú cookies, ako pri skutočnom serveri.
        headers.append('set-cookie', 'HWWAFSESID=waf1; path=/');
        headers.append('set-cookie', 'XSRF-TOKEN=xc; Path=/; Secure; HttpOnly');
        return new Response(JSON.stringify({ success: true, failCode: 0, data: null }), { headers });
    };
    const impl = /** @type {typeof fetch} */ (
        /** @type {unknown} */ (
            async (/** @type {string} */ url, /** @type {any} */ init) => {
                const path = url.replace(NB_HOST, '');
                const body = init.body ? JSON.parse(init.body) : null;
                const token = init.headers?.['xsrf-token'] ?? null;
                calls.push({ path, body, token, cookie: init.headers?.cookie ?? null });
                if (!url.startsWith(NB_HOST)) return new Response('x', { status: 404 });
                if (path === '/thirdData/login') return login(body);
                if (!valid.has(token)) return fail(305);
                return data[path] ? data[path]() : fail(20004);
            }
        )
    );
    return { impl, calls, prihlasenia: () => prihlasenia };
}

const NB_UDAJE = { meno: 'api-dvorany', heslo: 'tajne', server: 'eu5.fusionsolar.huawei.com' };

test('Huawei Northbound: prihlásenie, elektrárne, meniče a meranie jedným dopytom na druh', async () => {
    const s = northbound();
    const res = await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl);
    assert.equal(res.status, 200);
    const { stanice } = await res.json();
    assert.equal(stanice.length, 1);
    assert.equal(stanice[0].nazov, 'Dvorany');
    assert.deepEqual([stanice[0].pv.realTimePowerKw, stanice[0].pv.dailyEnergyKwh, stanice[0].pv.monthEnergyKwh], [4.2, 21.5, 400]);
    assert.ok(!stanice[0].pecat.includes('tajne'));
    assert.deepEqual(
        s.calls.map((c) => c.path),
        [
            '/thirdData/login',
            '/thirdData/stations',
            '/thirdData/getDevList',
            '/thirdData/getStationRealKpi',
            '/thirdData/getDevRealKpi',
            '/thirdData/getKpiStationYear',
            '/rest/openapi/pvms/nbi/v1/device/history',
        ],
    );
    assert.equal(stanice[0].pv.yearEnergyKwh, 4321.5, 'tohtoročné PVYield');
    assert.ok(
        s.calls.slice(1).every((c) => c.token === 't1'),
        'dáta s tokenom z hlavičky prihlásenia',
    );
    assert.deepEqual(s.calls.find((c) => c.path === '/thirdData/getDevRealKpi')?.body, { devIds: '11', devTypeId: 38 });
    // Meranie hneď potom: token z pečate, žiadne ďalšie prihlásenie, pečať sa nemení.
    const meranie = await (await handlePv(pvRequest(stanice[0].pecat), ENV, NOW, s.impl)).json();
    assert.equal(meranie.pv.realTimePowerKw, 4.2);
    assert.equal(meranie.pecat, undefined);
    assert.equal(s.prihlasenia(), 1);
});

test('Huawei Northbound: elektromer (47) do merania, staršej pečati sa doplní raz', async () => {
    const s = northbound({ elektromer: true });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    assert.equal(stanice[0].pv.sietKw, -1.409, 'W na kW, záporný odber');
    assert.equal(stanice[0].pv.realTimePowerKw, 4.2, 'elektromer sa k výkonu meničov nepripočíta');
    const real = s.calls.filter((c) => c.path === '/thirdData/getDevRealKpi').map((c) => c.body);
    assert.deepEqual(real, [
        { devIds: '11', devTypeId: 38 },
        { devIds: '5', devTypeId: 47 },
    ]);
    // Bez elektromera pole sietKw v meraní nie je.
    const bez = northbound();
    const r = await (await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, bez.impl)).json();
    assert.equal('sietKw' in r.stanice[0].pv, false);
    // Pečať spred elektromera (bez `meters`): zoznam zariadení sa vypýta raz a elektromer sa zapečatí.
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const pristup = {
        ...NB_UDAJE,
        plant: 'NE=1',
        nazov: 'Dvorany',
        devs: { 38: [11] },
        dns: { 38: ['NE=11'] },
        token: 't1',
        tokenAt: NOW.getTime(),
        krivkaAt: NOW.getTime(),
        rokAt: NOW.getTime(),
    };
    const stara = await zapecat(key, { sposob: 'huawei-northbound', pristup });
    const m = await (await handlePv(pvRequest(stara), ENV, NOW, s.impl)).json();
    assert.equal(m.pv.sietKw, -1.409);
    const nova = await otvor(key, m.pecat, NOW);
    assert.deepEqual(nova?.pristup.meters, { 47: [5] });
    const zoznamy = s.calls.filter((c) => c.path === '/thirdData/getDevList').length;
    await handlePv(pvRequest(m.pecat), ENV, NOW, s.impl);
    assert.equal(s.calls.filter((c) => c.path === '/thirdData/getDevList').length, zoznamy, 'druhý raz už nie');
});

test('Huawei Northbound: s elektromerom ide do histórie len menič, nič do logu', async (t) => {
    const log = t.mock.method(console, 'log', () => {});
    const s = northbound({ elektromer: true, platne: ['t1'] });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    let pecat = stanice[0].pecat;
    for (const min of [5, 10, 15, 20]) {
        const r = await (await handlePv(pvRequest(pecat), ENV, new Date(NOW.getTime() + min * 60 * 1000), s.impl)).json();
        pecat = r.pecat ?? pecat;
    }
    const historie = s.calls.filter((c) => c.path === '/rest/openapi/pvms/nbi/v1/device/history').map((c) => c.body.devDn);
    assert.deepEqual(historie, ['NE=11', 'NE=11'], 'pri pripojení a o 15 minút, elektromer nikdy');
    assert.ok(
        log.mock.calls.every((c) => !String(c.arguments[0]).startsWith('porovnanie')),
        'bez riadkov porovnania',
    );
});

test('Huawei Northbound: priebeh dňa z device/history najviac raz za 15 minút, medzitým posledná krivka a aktuálny bod', async () => {
    const s = northbound({ platne: ['t1'] });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    const historie = () => s.calls.filter((c) => c.path === '/rest/openapi/pvms/nbi/v1/device/history');
    // Pri pripojení: menič podľa devDn, od polnoci (SEČ) po teraz.
    assert.equal(historie().length, 1);
    const body = historie()[0].body;
    assert.deepEqual([body.devDn, body.devTypeId, body.endTime], ['NE=11', 38, NOW.getTime()]);
    assert.ok(body.startTime <= Date.UTC(2026, 8, 4, 22, 0) && body.startTime > Date.UTC(2026, 8, 4, 21, 50), 'od polnoci SEČ');
    // Dnešné body (bez včerajška a bez prázdnej hodnoty) a za nimi aktuálny výkon o 13:00.
    const dnes = [
        { hour: 8, kw: 1.2 },
        { hour: 12.8333, kw: 4 },
        { hour: 13, kw: 4.2 },
    ];
    assert.deepEqual(stanice[0].pv.realCurveToday, dnes);
    const o = (/** @type {number} */ min) => new Date(NOW.getTime() + min * 60 * 1000);
    // Do 15 minút sa na históriu nepýta: zapečatená krivka a aktuálny bod, pečať bez zmeny.
    const skoro = await (await handlePv(pvRequest(stanice[0].pecat), ENV, o(10), s.impl)).json();
    assert.equal(historie().length, 1);
    assert.equal(skoro.pecat, undefined);
    assert.deepEqual(skoro.pv.realCurveToday, [...dnes.slice(0, 2), { hour: 13.1667, kw: 4.2 }]);
    // Po 15 minútach znova, s novým časom v pečati.
    const potom = await (await handlePv(pvRequest(stanice[0].pecat), ENV, o(15), s.impl)).json();
    assert.equal(historie().length, 2);
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    assert.equal((await otvor(await key, potom.pecat, NOW))?.pristup.krivkaAt, o(15).getTime());
    // Účet bez povoleného rozhrania: meranie prejde bez krivky a ďalší pokus až o 15 minút.
    const bez = northbound({ historiaFail: 401, platne: ['t1'] });
    const r = await (await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, bez.impl)).json();
    assert.equal(r.stanice[0].pv.realTimePowerKw, 4.2);
    assert.deepEqual(r.stanice[0].pv.realCurveToday, []);
    await handlePv(pvRequest(r.stanice[0].pecat), ENV, o(10), bez.impl);
    assert.equal(bez.calls.filter((c) => c.path === '/rest/openapi/pvms/nbi/v1/device/history').length, 1);
    // Pečať spred krivky dňa (meniče bez devDn): zoznam zariadení raz, potom krivka.
    const stara = await zapecat(key, {
        sposob: 'huawei-northbound',
        pristup: {
            ...NB_UDAJE,
            token: 't1',
            tokenAt: NOW.getTime(),
            rokAt: NOW.getTime(),
            plant: 'NE=1',
            nazov: 'Dvorany',
            devs: { 38: [11] },
        },
    });
    const m = northbound({ platne: ['t1'] });
    const prve = await (await handlePv(pvRequest(stara), ENV, NOW, m.impl)).json();
    assert.deepEqual(prve.pv.realCurveToday, dnes);
    assert.deepEqual((await otvor(await key, prve.pecat, NOW))?.pristup.dns, { 38: ['NE=11'] });
    await handlePv(pvRequest(prve.pecat), ENV, o(5), m.impl);
    assert.equal(m.calls.filter((c) => c.path === '/thirdData/getDevList').length, 1, 'zoznam zariadení len raz');
});

test('Huawei Northbound: rok z getKpiStationYear najviac raz za 6 hodín, bez neho meria ďalej', async () => {
    const s = northbound({ platne: ['t1'] });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    const roky = () => s.calls.filter((c) => c.path === '/thirdData/getKpiStationYear').length;
    const o = (/** @type {number} */ min) => new Date(NOW.getTime() + min * 60 * 1000);
    // Do 6 hodín od pripojenia sa na rok nepýta (token 25 minút - po ňom by sa prihlasoval, preto
    // v tomto teste platí stále ten istý).
    const skoro = await (await handlePv(pvRequest(stanice[0].pecat), ENV, o(10), s.impl)).json();
    assert.equal(skoro.pv.yearEnergyKwh, null);
    assert.equal(roky(), 1);
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const pristup = (await otvor(await key, stanice[0].pecat, NOW))?.pristup;
    assert.equal(pristup?.rokAt, NOW.getTime());
    const pecat = await zapecat(key, { sposob: 'huawei-northbound', pristup: { ...pristup, tokenAt: o(6 * 60).getTime() } });
    const potom = await (await handlePv(pvRequest(pecat), ENV, o(6 * 60), s.impl)).json();
    assert.equal(potom.pv.yearEnergyKwh, 4321.5);
    assert.equal(roky(), 2);
    assert.equal((await otvor(await key, potom.pecat, NOW))?.pristup.rokAt, o(6 * 60).getTime());
    // Účet bez povoleného rozhrania: meranie prejde, rok ostane prázdny a ďalší pokus až o 6 hodín.
    const bez = northbound({ rokFail: 401 });
    const r = await (await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, bez.impl)).json();
    assert.equal(r.stanice[0].pv.realTimePowerKw, 4.2);
    assert.equal(r.stanice[0].pv.yearEnergyKwh, null);
});

test('Huawei Northbound: vypršaný token aj odhlásenie (305) znamenajú jedno nové prihlásenie a novú pečať', async () => {
    const s = northbound();
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    // O pol hodiny neskôr: token je starší než 25 minút, Worker sa prihlási vopred.
    const neskor = new Date(NOW.getTime() + 30 * 60 * 1000);
    const po = await (await handlePv(pvRequest(stanice[0].pecat), ENV, neskor, s.impl)).json();
    assert.equal(po.pv.realTimePowerKw, 4.2);
    assert.match(po.pecat, /^v1\./);
    assert.equal(s.prihlasenia(), 2);
    // Huawei reláciu zrušil skôr (305): prihlási sa raz znova a meria.
    const zrusena = northbound({ platne: ['t1'] });
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const pecat = await zapecat(key, {
        sposob: 'huawei-northbound',
        pristup: { ...NB_UDAJE, token: 'stary', tokenAt: NOW.getTime(), plant: 'NE=1', nazov: 'Dvorany', devs: { 38: [11] } },
    });
    const res = await (await handlePv(pvRequest(pecat), ENV, NOW, zrusena.impl)).json();
    assert.equal(res.pv.realTimePowerKw, 4.2);
    assert.ok(res.pecat, 'nový token v novej pečati');
    assert.equal(zrusena.prihlasenia(), 1);
});

test('Huawei Northbound: menič s batériou (23093) - pripojenie ho nájde, staršej pečati sa doplní raz', async () => {
    const s = northbound({ devTyp: 23093 });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    assert.equal(stanice[0].pv.realTimePowerKw, 4.2);
    assert.deepEqual(s.calls.find((c) => c.path === '/thirdData/getDevRealKpi')?.body, { devIds: '11', devTypeId: 23093 });
    // Pečať spred opravy: elektráreň bez meničov. Prvé meranie si zoznam vypýta a zapečatí.
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const stara = await zapecat(key, {
        sposob: 'huawei-northbound',
        pristup: { ...NB_UDAJE, token: 't1', tokenAt: NOW.getTime(), plant: 'NE=1', nazov: 'Dvorany', devs: {} },
    });
    const m = northbound({ devTyp: 23093, platne: ['t1'] });
    const prve = await (await handlePv(pvRequest(stara), ENV, NOW, m.impl)).json();
    assert.equal(prve.pv.realTimePowerKw, 4.2);
    assert.equal((await otvor(await key, prve.pecat, NOW))?.pristup.devs['23093'][0], 11);
    const druhe = await (await handlePv(pvRequest(prve.pecat), ENV, NOW, m.impl)).json();
    assert.equal(druhe.pv.realTimePowerKw, 4.2);
    assert.equal(m.calls.filter((c) => c.path === '/thirdData/getDevList').length, 1, 'zoznam zariadení len raz');
    // Elektráreň naozaj bez meniča: zoznam sa vypýta raz a potom už nie.
    const bez = northbound({ devTyp: 17, platne: ['t1'] });
    const r1 = await (await handlePv(pvRequest(stara), ENV, NOW, bez.impl)).json();
    assert.equal(r1.pv.realTimePowerKw, null);
    await handlePv(pvRequest(r1.pecat), ENV, NOW, bez.impl);
    assert.equal(bez.calls.filter((c) => c.path === '/thirdData/getDevList').length, 1);
});

test('Huawei Northbound: zlé heslo a cudzí server 400, limit 407 je výpadok (502)', async () => {
    const zle = await handlePripoj(
        pripojRequest({ sposob: 'huawei-northbound', udaje: { ...NB_UDAJE, heslo: 'zle' } }),
        ENV,
        NOW,
        northbound().impl,
    );
    assert.equal(zle.status, 400);
    const never = northbound();
    for (const server of ['example.com', 'eu5.fusionsolar.huawei.com.example.com']) {
        const res = await handlePripoj(
            pripojRequest({ sposob: 'huawei-northbound', udaje: { ...NB_UDAJE, server } }),
            ENV,
            NOW,
            never.impl,
        );
        assert.equal(res.status, 400);
    }
    assert.equal(never.calls.length, 0);
    const limit = northbound({ realFail: 407 });
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, limit.impl)
    ).json();
    assert.equal(stanice[0].pv, null, 'pripojenie prejde, meranie príde neskôr');
    assert.equal((await handlePv(pvRequest(stanice[0].pecat), ENV, NOW, limit.impl)).status, 502);
});

test('Huawei Northbound: cookies z prihlásenia idú s každým dopytom, aj zapečatené na meranie', async () => {
    const s = northbound();
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, s.impl)
    ).json();
    assert.ok(s.calls.slice(1).every((c) => c.cookie === 'HWWAFSESID=waf1; XSRF-TOKEN=xc'));
    s.calls.length = 0;
    await handlePv(pvRequest(stanice[0].pecat), ENV, NOW, s.impl);
    assert.ok(s.calls.length > 0 && s.calls.every((c) => c.cookie === 'HWWAFSESID=waf1; XSRF-TOKEN=xc'));
});

test('Huawei Northbound: chyba nesie krok a kód od Huawei (nič tajné), staršie rozhranie zoznamu ako záloha', async () => {
    const pripoj = async (/** @type {any} */ opts) => {
        const res = await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, northbound(opts).impl);
        return { status: res.status, body: await res.json() };
    };
    assert.deepEqual(await pripoj({ loginFail: 20400 }), { status: 400, body: { chyba: 'udaje', kod: 'prihlasenie:20400' } });
    assert.deepEqual(await pripoj({ loginFail: 407 }), { status: 502, body: { chyba: 'vyrobca', kod: 'prihlasenie:407' } });
    // Nový zoznam účet nemá povolený: staršie getStationList elektráreň nájde.
    const zaloha = northbound({ stationsFail: 401 });
    const res = await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, zaloha.impl);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).stanice[0].nazov, 'Dvorany');
    assert.deepEqual(zaloha.calls.map((c) => c.path).slice(0, 3), ['/thirdData/login', '/thirdData/stations', '/thirdData/getStationList']);
    // Nevyjde ani staršie: kód nového rozhrania.
    assert.deepEqual(await pripoj({ stationsFail: 401, stareFail: 401 }), { status: 400, body: { chyba: 'udaje', kod: 'zoznam:401' } });
    // Priveľa dopytov: staršie sa neskúša, dopadlo by rovnako.
    const casto = northbound({ stationsFail: 407 });
    const r407 = await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, casto.impl);
    assert.deepEqual([r407.status, await r407.json()], [502, { chyba: 'vyrobca', kod: 'zoznam:407' }]);
    assert.ok(!casto.calls.some((c) => c.path === '/thirdData/getStationList'));
});

test('Huawei Northbound: pripojenie po 305 (účet sa prihlásil aj inde) sa raz prihlási znova', async () => {
    const pripoj = (/** @type {typeof fetch} */ impl) =>
        handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), ENV, NOW, impl);
    // Prvý token Huawei hneď zrušil, druhý platí.
    const raz = northbound({ platne: ['t2'] });
    const res = await pripoj(raz.impl);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).stanice[0].nazov, 'Dvorany');
    assert.equal(raz.prihlasenia(), 2);
    // Zruší aj druhý: len jedno opakovanie, potom kód 305 pre appku.
    const stale = northbound({ platne: [] });
    const r2 = await pripoj(stale.impl);
    assert.deepEqual([r2.status, await r2.json()], [502, { chyba: 'vyrobca', kod: 'zoznam:305' }]);
    assert.equal(stale.prihlasenia(), 2);
});

// ---- Solis a Deye -------------------------------------------------------------------------

const SOLIS_OK = {
    code: '0',
    msg: 'success',
    data: {
        page: {
            records: [
                { id: 1308675217944611083, stationName: 'Dvorany', power: 5.772, powerStr: 'kW', dayEnergy: 31.3, dayEnergyStr: 'kWh' },
            ],
        },
    },
};

test('Solis: podpísaná požiadavka na port 13333, elektráreň podľa id, zlý kľúč 400', async () => {
    const f = vyrobca([['https://www.soliscloud.com:13333/v1/api/userStationList', 200, SOLIS_OK]]);
    const r = await pripojAMeraj({ sposob: 'solis-kluc', udaje: { keyId: '1300386381676565707', secret: 'tajne' } }, f.impl);
    assert.equal(r.status, 200);
    assert.equal(r.json.stanice[0].nazov, 'Dvorany');
    assert.deepEqual([r.meranie.pv.realTimePowerKw, r.meranie.pv.dailyEnergyKwh], [5.772, 31.3]);
    const h = f.calls[0].init.headers;
    assert.match(h.authorization, /^API 1300386381676565707:[A-Za-z0-9+/]{27}=$/, 'HmacSHA1 v base64');
    assert.match(h['content-md5'], /^[A-Za-z0-9+/]{22}==$/);
    assert.match(h.date, /^[A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/);
    assert.equal(f.calls[0].init.method, 'POST');
    const zly = vyrobca([['https://www.soliscloud.com:13333/', 200, { code: 'R0000', msg: 'No authority' }]]);
    const zle = await pripojAMeraj({ sposob: 'solis-kluc', udaje: { keyId: 'x', secret: 'y' } }, zly.impl);
    assert.deepEqual([zle.status, zle.json], [400, { chyba: 'udaje', kod: 'zoznam:R0000' }], 'kód od Solis ide do appky');
    assert.equal((await pripojAMeraj({ sposob: 'solis-kluc', udaje: { keyId: '', secret: 'y' } }, zly.impl)).status, 400);
});

test('Deye: heslo ide len ako SHA-256 a do pečate nie, meria výkon a dnešok tokenom', async () => {
    const B = 'https://eu1-developer.deyecloud.com';
    const f = vyrobca([
        [`${B}/v1.0/account/token?appId=202406270000000`, 200, { success: true, code: '1000000', accessToken: 'deye-token' }],
        [
            `${B}/v1.0/station/list`,
            200,
            {
                success: true,
                code: '1000000',
                stationList: [{ id: 10, name: 'Chata', installedCapacity: 10, regionTimezone: 'Europe/Bratislava' }],
            },
        ],
        [`${B}/v1.0/station/latest`, 200, { success: true, code: '1000000', generationPower: 3400 }],
        [`${B}/v1.0/station/history`, 200, { success: true, code: '1000000', stationDataItems: [{ generationValue: 18.2 }] }],
    ]);
    const udaje = { appId: '202406270000000', appSecret: 'app-tajne', email: 'a@b.sk', heslo: 'moje-heslo' };
    const r = await pripojAMeraj({ sposob: 'deye-aplikacia', udaje }, f.impl);
    assert.equal(r.status, 200);
    assert.deepEqual(
        [r.json.stanice[0].nazov, r.json.stanice[0].pv.realTimePowerKw, r.json.stanice[0].pv.dailyEnergyKwh],
        ['Chata', 3.4, 18.2],
    );
    const login = JSON.parse(f.calls[0].init.body);
    assert.equal(login.password, createHash('sha256').update('moje-heslo').digest('hex'));
    assert.ok(!JSON.stringify(f.calls).includes('moje-heslo'), 'heslo nikam neodišlo v čitateľnej podobe');
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = await otvor(key, r.json.stanice[0].pecat, NOW);
    assert.ok(
        obsah && !JSON.stringify(obsah).includes('moje-heslo') && !JSON.stringify(obsah).includes(login.password),
        'v pečati nie je heslo ani jeho hash',
    );
    assert.equal(obsah?.pristup.token, 'deye-token');
    assert.equal(r.meranie.pv.realTimePowerKw, 3.4);
    const history = f.calls.filter((c) => c.url.endsWith('/v1.0/station/history')).at(-1);
    assert.equal(JSON.parse(history?.init.body).granularity, 2);
    assert.equal(history?.init.headers.authorization, 'Bearer deye-token');
    assert.equal(r.json.stanice[0].platiDo, new Date(NOW.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString(), 'token platí 60 dní');
    const zly = vyrobca([[`${B}/v1.0/account/token`, 200, { success: false, code: '2101019', msg: 'auth failed' }]]);
    const zle = await pripojAMeraj({ sposob: 'deye-aplikacia', udaje }, zly.impl);
    assert.deepEqual([zle.status, zle.json], [400, { chyba: 'udaje', kod: 'prihlasenie:2101019' }], 'kód od Deye ide do appky');
});

test('Deye: obnova prístupu len heslom, aplikáciu a e-mail Worker doplní zo starej pečate', async () => {
    const B = 'https://eu1-developer.deyecloud.com';
    const f = vyrobca([
        [`${B}/v1.0/account/token`, 200, { success: true, code: '1000000', accessToken: 'deye-token' }],
        [
            `${B}/v1.0/station/list`,
            200,
            { success: true, code: '1000000', stationList: [{ id: 10, name: 'Chata', installedCapacity: 10 }] },
        ],
        [`${B}/v1.0/station/`, 200, { success: true, code: '1000000' }],
    ]);
    const udaje = { appId: '202406270000000', appSecret: 'app-tajne', email: 'a@b.sk', heslo: 'moje-heslo' };
    const r = { json: await (await handlePripoj(pripojRequest({ sposob: 'deye-aplikacia', udaje }), ENV, NOW, f.impl)).json() };
    f.calls.length = 0;
    const obnova = await handlePripoj(
        pripojRequest({ sposob: 'deye-aplikacia', udaje: { heslo: 'nove-heslo' }, pecat: r.json.stanice[0].pecat }),
        ENV,
        NOW,
        f.impl,
    );
    assert.equal(obnova.status, 200);
    assert.equal(f.calls[0].url, `${B}/v1.0/account/token?appId=202406270000000`);
    assert.deepEqual(JSON.parse(f.calls[0].init.body), {
        appSecret: 'app-tajne',
        email: 'a@b.sk',
        password: createHash('sha256').update('nove-heslo').digest('hex'),
    });
    // Bez pečate, s pečaťou iného spôsobu či iného Workera nič nedoplní.
    const kiosk = await zapecat(/** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC)), {
        sposob: 'huawei-kiosk',
        pristup: { appId: 'x' },
    });
    for (const pecat of ['', kiosk, r.json.stanice[0].pecat.slice(0, -4) + 'AAAA']) {
        const res = await handlePripoj(pripojRequest({ sposob: 'deye-aplikacia', udaje: { heslo: 'h' }, pecat }), ENV, NOW, f.impl);
        assert.equal(res.status, 400);
    }
});

// ---- Krivka dňa pri meraní cez API (Fox ESS, Solis, Deye, Victron) ---------------------------

/** Čas v ms z miestneho času 5. 9. (SELČ = UTC+2). @param {number} h @param {number} [m] */
const sel = (h, m = 0) => Date.UTC(2026, 8, 5, h - 2, m);
const POLNOC = Date.UTC(2026, 8, 4, 22);

const DEYE_B = 'https://eu1-developer.deyecloud.com';
const VRM = 'https://vrmapi.victronenergy.com/v2';
/** @type {Array<{ sposob: string, udaje: Record<string, string>, routes: any[], krivka: (c: any) => boolean, poziadavka: (c: any) => void, kw: number }>} */
const KRIVKA_PRIPADY = [
    {
        sposob: 'foxess-kluc',
        udaje: { kluc: 'k' },
        routes: [
            [
                'https://www.foxesscloud.com/op/v0/device/history/query',
                200,
                {
                    errno: 0,
                    result: [
                        {
                            deviceSN: '60BH1234',
                            datas: [{ variable: 'pvPower', unit: 'kW', data: [{ time: '2026-09-05 06:00:00', value: 1.5 }] }],
                        },
                    ],
                },
            ],
            ['https://www.foxesscloud.com/op/v0/device/list', 200, FOX_LIST],
            ['https://www.foxesscloud.com/op/v1/device/real/query', 200, FOX_REAL],
            ['https://www.foxesscloud.com/op/v0/device/generation', 200, FOX_GEN],
        ],
        krivka: (c) => c.url.endsWith('/history/query'),
        poziadavka: (c) =>
            assert.deepEqual(JSON.parse(c.init.body), { sn: '60BH1234', variables: ['pvPower'], begin: POLNOC, end: NOW.getTime() }),
        kw: 3.4,
    },
    {
        sposob: 'solis-kluc',
        udaje: { keyId: '1300386381676565707', secret: 'tajne' },
        routes: [
            [
                'https://www.soliscloud.com:13333/v1/api/stationDay',
                200,
                { code: '0', data: [{ time: sel(8), power: 1500, powerStr: 'W' }] },
            ],
            ['https://www.soliscloud.com:13333/v1/api/userStationList', 200, SOLIS_OK],
        ],
        krivka: (c) => c.url.endsWith('/stationDay'),
        poziadavka: (c) => {
            const body = JSON.parse(c.init.body);
            assert.deepEqual([body.money, body.time, body.timeZone], ['EUR', '2026-09-05', 1]);
            assert.match(c.init.headers.authorization, /^API 1300386381676565707:/);
        },
        kw: 5.772,
    },
    {
        sposob: 'deye-aplikacia',
        udaje: { appId: '202406270000000', appSecret: 'app-tajne', email: 'a@b.sk', heslo: 'moje-heslo' },
        routes: [
            [`${DEYE_B}/v1.0/account/token`, 200, { success: true, code: '1000000', accessToken: 'deye-token' }],
            [
                `${DEYE_B}/v1.0/station/list`,
                200,
                { success: true, stationList: [{ id: 10, name: 'Chata', installedCapacity: 10, regionTimezone: 'Europe/Bratislava' }] },
            ],
            [`${DEYE_B}/v1.0/station/latest`, 200, { success: true, generationPower: 3400 }],
            // Jedna odpoveď na obe zrnitosti: dnešok (generationValue) aj body dňa (generationPower).
            [
                `${DEYE_B}/v1.0/station/history`,
                200,
                { success: true, stationDataItems: [{ generationValue: 18.2, generationPower: 1500, timeStamp: sel(8) / 1000 }] },
            ],
        ],
        krivka: (c) => c.url.endsWith('/station/history') && JSON.parse(c.init.body).granularity === 1,
        poziadavka: (c) => assert.deepEqual(JSON.parse(c.init.body), { stationId: 10, granularity: 1, startAt: '2026-09-05' }),
        kw: 3.4,
    },
    {
        sposob: 'victron-token',
        udaje: { token: 'vrm-token' },
        routes: [
            [`${VRM}/users/me`, 200, { success: true, user: { id: 22 } }],
            [`${VRM}/users/22/installations`, 200, { success: true, records: [{ idSite: 7, name: 'Chata' }] }],
            [
                `${VRM}/installations/7/diagnostics`,
                200,
                { success: true, records: [{ dbusServiceType: 'solarcharger', dbusPath: '/Yield/Power', rawValue: 2400 }] },
            ],
            [`${VRM}/installations/7/stats`, 200, { success: true, records: { Pb: [[sel(8), 0.25]], Pc: [[sel(8), 0.125]] } }],
        ],
        krivka: (c) => c.url.includes('/stats?'),
        poziadavka: (c) =>
            assert.ok(
                c.url.endsWith(
                    `/installations/7/stats?type=solar_yield&interval=15mins&start=${POLNOC / 1000}&end=${NOW.getTime() / 1000}`,
                ),
            ),
        kw: 2.4,
    },
];

/** Krivka jednej značky: pri pripojení, do 15 minút bez dopytu, po nich znova. @param {(typeof KRIVKA_PRIPADY)[number]} p */
async function overKrivku(p) {
    const o = (/** @type {number} */ min) => new Date(NOW.getTime() + min * 60 * 1000);
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const f = vyrobca(p.routes);
    const pocet = () => f.calls.filter(p.krivka).length;
    const res = await handlePripoj(pripojRequest({ sposob: p.sposob, udaje: p.udaje }), ENV, NOW, f.impl);
    const { stanice } = await res.json();
    // Pri pripojení: priebeh dňa (8:00 → 1,5 kW) a za ním aktuálny výkon o 13:00.
    assert.equal(pocet(), 1, p.sposob);
    p.poziadavka(f.calls.find(p.krivka));
    assert.deepEqual(
        stanice[0].pv.realCurveToday,
        [
            { hour: 8, kw: 1.5 },
            { hour: 13, kw: p.kw },
        ],
        p.sposob,
    );
    // Do 15 minút len zapečatená krivka a aktuálny bod, pečať bez zmeny.
    const skoro = await (await handlePv(pvRequest(stanice[0].pecat), ENV, o(10), f.impl)).json();
    assert.equal(pocet(), 1, p.sposob);
    assert.equal(skoro.pecat, undefined, p.sposob);
    assert.deepEqual(
        skoro.pv.realCurveToday,
        [
            { hour: 8, kw: 1.5 },
            { hour: 13.1667, kw: p.kw },
        ],
        p.sposob,
    );
    // Po 15 minútach znova, s novým časom v pečati.
    const potom = await (await handlePv(pvRequest(stanice[0].pecat), ENV, o(15), f.impl)).json();
    assert.equal(pocet(), 2, p.sposob);
    assert.equal((await otvor(await key, potom.pecat, NOW))?.pristup.krivkaAt, o(15).getTime(), p.sposob);
}

test('krivka dňa: Fox ESS, Solis, Deye a Victron - priebeh dňa pri pripojení, potom najviac raz za 15 minút', async () => {
    for (const p of KRIVKA_PRIPADY) await overKrivku(p);
    // Rozhranie histórie nevyjde (Fox ESS bez neho): meranie prejde, krivka je prázdna.
    const bez = vyrobca([
        ['https://www.foxesscloud.com/op/v0/device/history/query', 503, {}],
        ['https://www.foxesscloud.com/op/v0/device/list', 200, FOX_LIST],
        ['https://www.foxesscloud.com/op/v1/device/real/query', 200, FOX_REAL],
        ['https://www.foxesscloud.com/op/v0/device/generation', 200, FOX_GEN],
    ]);
    const r = await (await handlePripoj(pripojRequest({ sposob: 'foxess-kluc', udaje: { kluc: 'k' } }), ENV, NOW, bez.impl)).json();
    assert.equal(r.stanice[0].pv.realTimePowerKw, 3.4);
    assert.deepEqual(r.stanice[0].pv.realCurveToday, []);
});

test('POST /zdielaj: pečať do odkazu platí ZDIELANIE.platiDni dní, prvé meranie ju vymení za trvalú', async () => {
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const trvala = await zapecat(key, { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    const res = await handleRequest(post('/zdielaj', trvala), ENV, NOW);
    assert.equal(res.status, 200);
    const { pecat } = await res.json();
    const platiDo = NOW.getTime() + ZDIELANIE.platiDni * 24 * 3600 * 1000;
    assert.deepEqual(await otvor(key, pecat, NOW), { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE }, platiDo });
    assert.equal(await otvor(key, pecat, new Date(platiDo)), null, 'po platnosti sa neotvorí');

    // Včas: meranie prejde a appka dostane trvalú pečať namiesto dočasnej.
    const vcas = await handleRequest(pvRequest(pecat), ENV, new Date(platiDo - 1000), kioskOk());
    assert.equal(vcas.status, 200);
    const nova = (await vcas.json()).pecat;
    assert.deepEqual(await otvor(key, nova, new Date(platiDo + 1e9)), { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    // Neskoro: 400 bez sťahovania, appka vyzve pripojiť meranie znova.
    const neskoro = await handleRequest(
        pvRequest(pecat),
        ENV,
        new Date(platiDo),
        asFetch(async () => assert.fail('nesmie sťahovať')),
    );
    assert.equal(neskoro.status, 400);
    // Trvalá pečať sa pri meraní nemení - kiosk nový prístup nevracia.
    assert.equal((await (await handleRequest(pvRequest(trvala), ENV, NOW, kioskOk())).json()).pecat, undefined);

    // Holý odkaz na kiosk (appka spred zapečatenia) sa do odkazu zapečatí tiež.
    const zKiosku = await (await handleRequest(post('/zdielaj', KIOSK_PAGE), ENV, NOW)).json();
    assert.equal((await otvor(key, zKiosku.pecat, NOW))?.platiDo, platiDo);
    assert.equal((await handleRequest(post('/zdielaj', 'v1.cudzie'), ENV, NOW)).status, 400);
    assert.equal((await handleRequest(post('/zdielaj', 'x'.repeat(10001)), ENV, NOW)).status, 400);
    // Telo, ktoré je podľa hlavičky príliš dlhé, sa ani nečíta.
    const velke = new Request('https://w.test/zdielaj', { method: 'POST', body: trvala, headers: { 'content-length': '30001' } });
    assert.equal((await handleRequest(velke, ENV, NOW)).status, 400);
    assert.equal((await handleRequest(post('/zdielaj', trvala), {}, NOW)).status, 503);
});

test('obmedzenie počtu volaní: pripojenie, zdieľanie a odbery 429 nad limit, meranie nie; chyba počítadla nič nezastaví', async () => {
    /** @type {string[]} */ const keys = [];
    const plny = { ...ENV, LIMIT: { limit: async (/** @type {{ key: string }} */ o) => (keys.push(o.key), { success: false }) } };
    const zAdresy = (/** @type {string} */ path) =>
        new Request(`https://w.test${path}`, { method: 'POST', body: 'x', headers: { 'cf-connecting-ip': '203.0.113.7' } });
    for (const path of ['/pripoj', '/zdielaj', '/oznamenia', '/pripomen', '/spotrebic-oznamenia']) {
        const res = await handleRequest(zAdresy(path), plny, NOW);
        assert.equal(res.status, 429, path);
        assert.equal(res.headers.get('access-control-allow-origin'), '*', 'appka musí odpoveď vidieť');
    }
    assert.deepEqual(keys, [
        '/pripoj:203.0.113.7',
        '/zdielaj:203.0.113.7',
        '/oznamenia:203.0.113.7',
        '/pripomen:203.0.113.7',
        '/spotrebic-oznamenia:203.0.113.7',
    ]);
    assert.equal((await handleRequest(zAdresy('/pv'), plny, NOW)).status, 400, 'meranie sa nepočíta');
    assert.equal(keys.length, 5);
    const pokazeny = { ...ENV, LIMIT: { limit: async () => Promise.reject(new Error('výpadok')) } };
    assert.equal((await handleRequest(zAdresy('/zdielaj'), pokazeny, NOW)).status, 400, 'prešlo ďalej, zlé telo');
});

// ---- Durable Object účtu Huawei a bojler na prebytky -------------------------------------

/** Úložisko Durable Object v pamäti (get/put ako v Cloudflare, hodnoty sa kopírujú). */
function uloziste() {
    /** @type {Map<string, unknown>} */ const m = new Map();
    return {
        m,
        get: async (/** @type {string} */ k) => structuredClone(m.get(k)),
        put: async (/** @type {any} */ k, /** @type {unknown} */ v) => {
            for (const [a, b] of Object.entries(typeof k === 'string' ? { [k]: v } : k)) m.set(a, structuredClone(b));
        },
        delete: async (/** @type {string} */ k) => m.delete(k),
    };
}

/** Menný priestor Durable Objects ako v Cloudflare: jeden objekt na meno. @param {typeof fetch} impl @param {object} [denv] */
function ucty(impl, denv = {}) {
    /** @type {Map<string, { o: UcetHuawei, u: ReturnType<typeof uloziste> }>} */ const objekty = new Map();
    return {
        objekty,
        idFromName: (/** @type {string} */ n) => n,
        get: (/** @type {any} */ id) => {
            if (!objekty.has(id)) {
                const u = uloziste();
                objekty.set(id, { o: new UcetHuawei({ storage: u }, denv, impl), u });
            }
            const { o } = /** @type {{ o: UcetHuawei }} */ (objekty.get(id));
            return { fetch: (/** @type {string} */ url, /** @type {RequestInit} */ init) => o.fetch(new Request(url, init)) };
        },
    };
}

const po = (/** @type {number} */ min) => new Date(NOW.getTime() + min * 60000);
const bojlerReq = (/** @type {object} */ body) => post('/bojler', JSON.stringify(body));

/** Pripojí elektráreň s elektromerom a vráti pečať telefónu, pečať zásuvky a prostredie s objektmi. */
async function sBojlerom(/** @type {any} */ opts = {}, /** @type {object} */ denv = {}) {
    const nb = northbound({ elektromer: true, ...opts });
    const s = { ...nb, ...sPushom(nb.impl, opts.pushStatus ?? (() => 201)) };
    const env = { ...ENV, UCTY: ucty(s.impl, denv) };
    const { stanice } = await (
        await handlePripoj(pripojRequest({ sposob: 'huawei-northbound', udaje: NB_UDAJE }), env, NOW, s.impl)
    ).json();
    const r = await (await handleBojlerPecat(post('/bojler-pecat', stanice[0].pecat), env, NOW)).json();
    return { s, env, telefon: stanice[0].pecat, zasuvka: r.pecat };
}

test('Durable Object: telefón aj zásuvka merajú z jedného prihlásenia, Huawei najviac raz za 5 minút', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom();
    const real = () => s.calls.filter((c) => c.path === '/thirdData/getDevRealKpi').length;
    const pred = real();
    for (let min = 1; min <= 12; min++) {
        const m = await (await handlePv(pvRequest(telefon), env, po(min), s.impl)).json();
        assert.equal(m.pv.sietKw, -1.409);
        const b = await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1000 }), env, po(min));
        assert.equal(b.status, 200);
    }
    assert.equal(s.prihlasenia(), 1, 'žiadne ďalšie prihlásenie, zásuvka nemá token v pečati');
    // Objekt meria prvý raz v 1. minúte, potom v 6. a 11. - zakaždým menič aj elektromer.
    assert.equal(real() - pred, 3 * 2);
});

test('M2: história rozhodnutí v objekte a jeden riadok do logu pri každom hlásení zásuvky', async () => {
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 2500 });
    /** @type {string[]} */ const riadky = [];
    const log = console.log;
    console.log = (/** @type {unknown} */ x) => void riadky.push(String(x));
    try {
        await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 50 }), env, po(1));
        await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2200, e: 30, t: 50.5 }), env, po(2));
    } finally {
        console.log = log;
    }
    const zaznamy = riadky.map((r) => JSON.parse(r)).filter((o) => o.bojler);
    assert.equal(zaznamy.length, 2);
    assert.deepEqual([zaznamy[0].bojler.zapni, zaznamy[0].bojler.dovod, zaznamy[0].bojler.t], [true, 'slnko', 50]);
    assert.equal(typeof zaznamy[0].model.k, 'number');
    // Nastavenie z Nastavenia je v riadku logu - predvolené: Istota do 18:00, najnižšia 45 °C, pri slnku 75 °C.
    assert.deepEqual(zaznamy[0].nast, { rezim: 'istota', termin: 1080, najnizsiaC: 45, slnkoC: 75, objemL: 150 });
    const { u } = /** @type {{ u: { m: Map<string, unknown> } }} */ ([...env.UCTY.objekty.values()][0]);
    const kluc = [...u.m.keys()].find((k) => k.startsWith('bdg:'));
    const historia = /** @type {unknown[][]} */ (u.m.get(/** @type {string} */ (kluc)));
    assert.equal(historia.length, 1, 'bez zmeny do 5 minút jeden záznam');
    assert.deepEqual(historia[0].slice(2), [500, 1, 'slnko']);
    // Telefón dostane históriu so stavom bojlera (časť Prečo v paneli).
    const stav = (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(3))).json()).bojler;
    assert.deepEqual(stav.historia, historia);
});

test('M2 s čidlom: ohrev, ktorý začal plán, dohreje na hranicu za posledným úsekom pred požiadavkou; termostat ho zastaví', async () => {
    // Bez slnka: dom berie zo siete aj pri ohreve.
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => -2500 });
    await handleBojlerHranica(post('/bojler-hranica', JSON.stringify({ pecat: telefon, hranica: 65 })), env, po(0));
    const hlas = async (/** @type {number} */ min, /** @type {object} */ o) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, e: 1000 + min * 36, t: 55, ...o }), env, po(min))).json();
    // 13:01, voda 55 °C: bez slnka a mimo úseku plánu nehreje.
    assert.equal((await hlas(1, { rele: false, w: 0 })).zapni, false);
    const { u } = /** @type {{ u: { m: Map<string, unknown> } }} */ ([...env.UCTY.objekty.values()][0]);
    const kluc = /** @type {string} */ ([...u.m.keys()].find((k) => k.startsWith('bdg:')));
    const klucPlanu = /** @type {string} */ ([...u.m.keys()].find((k) => k.startsWith('bmp:')));
    // Uložený plán s tým istým kľúčom, len iné štvrťhodiny (kľúč sa v ďalších minútach nemení).
    const stvrte = (/** @type {number[]} */ q) => u.m.set(klucPlanu, { .../** @type {object} */ (u.m.get(klucPlanu)), stvrte: q });
    const stav = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler;
    // Posledné rozhodnutie bol plán (úsek práve skončil) a bojler hreje; do termínu 18:00 ďalší úsek nie je: dohreje.
    stvrte([]);
    u.m.set(kluc, [[Math.floor(po(2).getTime() / 60000), 90, 550, 1, 'plan']]);
    assert.equal((await hlas(3, { rele: true, w: 2200 })).zapni, true);
    assert.deepEqual([(await stav(3)).m2.dovod, (await stav(3)).m2.hrialo], ['plan', 'plan']);
    // Pred termínom príde ešte úsek 15:00: tento ohrev za koniec úseku nepokračuje (docs/navrhy/bojler-overenie-slnka.html).
    stvrte([60]);
    assert.equal((await hlas(4, { rele: true, w: 2200 })).zapni, false);
    assert.equal((await stav(4)).m2.dovod, 'caka');
    // Termostat vypol (relé zapnuté, príkon 0): dohrev končí.
    stvrte([]);
    u.m.set(kluc, [[Math.floor(po(4).getTime() / 60000), 90, 550, 1, 'plan']]);
    assert.equal((await hlas(5, { rele: true, w: 0 })).zapni, false);
    // Voda na hranici: nahriata, plán nehreje.
    u.m.set(kluc, [[Math.floor(po(5).getTime() / 60000), 99, 640, 1, 'plan']]);
    assert.equal((await hlas(6, { rele: true, w: 2200, t: 65 })).zapni, false);
});

test('M2: zásuvka zapne bojler zo slnka, keď prebytok pokryje príkon, a telefón vidí stav aj model', async () => {
    let w = 2500;
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => w });
    const pytaj = async (/** @type {number} */ min, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 5000 + min * 30 }), env, po(min))).json();
    const r = await pytaj(1, false);
    assert.deepEqual([r.zapni, r.prebytokKw], [true, 2.5]);
    // Bojler beží: elektromer ukáže len 0,3 kW, prebytok bez bojlera je 2,5 kW - drží.
    w = 300;
    assert.equal((await pytaj(6, true)).zapni, true);
    const m = await (await handlePv(pvRequest(telefon), env, po(7), s.impl)).json();
    assert.equal(m.bojler.rele, true);
    assert.equal(m.bojler.den.behy.length, 1);
    assert.deepEqual([typeof m.bojler.m2.pct, m.bojler.m2.rezim, m.bojler.m2.slnkoC], ['number', 'istota', 75]);
});

test('ručný režim: appka ho uloží, zásuvka dostane stav relé a rucne, telefón ho vidí; zdieľaný odkaz nie', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    const rezim = (/** @type {string} */ pecat, /** @type {unknown} */ rucne) =>
        handleBojlerRezim(post('/bojler-rezim', JSON.stringify({ pecat, rucne })), env, po(1));
    // Zásuvka sa ešte neozvala: režim sa uloží, stav bojlera zatiaľ nie je.
    assert.deepEqual(await (await rezim(telefon, true)).json(), { ok: true, bojler: null });
    // Človek zapol bojler v appke Shelly pri slabom prebytku: Worker ho nechá zapnutý.
    const r = await (await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2200, e: 1 }), env, po(2))).json();
    assert.deepEqual([r.zapni, r.rucne], [true, true]);
    const m = await (await handlePv(pvRequest(telefon), env, po(3), s.impl)).json();
    assert.equal(m.bojler.rucne, true);
    // Späť k riadeniu: stav bojlera príde hneď s novým režimom.
    const spat = await (await rezim(telefon, false)).json();
    assert.deepEqual([spat.ok, spat.bojler.rucne, spat.bojler.rele], [true, false, true]);
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, telefon, NOW));
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah.pristup, platiDo: po(60).getTime() });
    assert.equal((await rezim(zdielana, true)).status, 400, 'zo zdieľaného odkazu nie');
    assert.equal((await rezim(telefon, 'ano')).status, 400);
    assert.equal((await handleBojlerRezim(post('/bojler-rezim', 'nie json'), env, NOW)).status, 400);
    assert.equal((await handleBojlerRezim(post('/bojler-rezim', JSON.stringify({ pecat: telefon, rucne: true })), ENV, NOW)).status, 503);
    const cez = await handleRequest(post('/bojler-rezim', JSON.stringify({ pecat: telefon, rucne: false })), env, po(4));
    assert.equal(cez.status, 200);
});

test('stav bojlera: telefón dostane posledné hlásenie zásuvky bez merania na Huawei; zdieľaný odkaz nie', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    const stav = async (/** @type {string} */ pecat, /** @type {number} */ min) =>
        handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat })), env, po(min));
    const volania = () => s.calls.length;
    // Zásuvka sa ešte neozvala.
    assert.deepEqual(await (await stav(telefon, 1)).json(), { bojler: null });
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2200, e: 1 }), env, po(2));
    const pred = volania();
    const b = (await (await stav(telefon, 3)).json()).bojler;
    assert.deepEqual([b.rele, b.w, b.kontaktAt], [true, 2200, po(2).getTime()]);
    assert.equal(volania(), pred, 'na Huawei nejde nič');
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 2 }), env, po(4));
    assert.equal((await (await stav(telefon, 4)).json()).bojler.rele, false, 'zmena hneď, nečaká na meranie');
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, telefon, NOW));
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah.pristup, platiDo: po(60).getTime() });
    assert.equal((await stav(zdielana, 5)).status, 400, 'zo zdieľaného odkazu nie');
    assert.equal((await handleBojlerStav(post('/bojler-stav', 'nie json'), env, NOW)).status, 400);
    assert.equal((await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    const cez = await handleRequest(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(6));
    assert.equal(cez.status, 200);
});

test('teplomer: zásuvka pošle teplotu vody, objekt drží bod každých 5 minút a telefón dostane dnešné body', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    const hlas = (/** @type {number} */ min, /** @type {unknown} */ t) =>
        handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t }), env, po(min));
    for (let min = 1; min <= 11; min++) assert.equal((await hlas(min, 50 + min / 10)).status, 200);
    // Teplomer neodpovedal (null) a nezmysel: posledná teplota ostáva.
    await hlas(12, null);
    await hlas(13, 'x');
    const b = (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(13))).json()).bojler;
    assert.deepEqual(b.voda, { t: 51.1, at: po(11).getTime() });
    assert.equal(b.teploty.length, 3, 'body v 1., 6. a 11. minúte');
    assert.equal(b.teploty[0][1], 50.1);
    const m = await (await handlePv(pvRequest(telefon), env, po(14), s.impl)).json();
    assert.equal(m.bojler.teploty.length, 3, 'aj s meraním');
    const rezim = await (
        await handleBojlerRezim(post('/bojler-rezim', JSON.stringify({ pecat: telefon, rucne: true })), env, po(15))
    ).json();
    assert.equal(rezim.bojler.teploty.length, 3, 'aj po zmene režimu');
    // Prečo teplota neprišla (docs/navrhy/bojler-teplomer-dovod.html): starší skript nevie, nový povie, skript bez teplomera
    // ju neposiela vôbec; s teplotou dôvod zmizne.
    const ticho = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler.vodaTicho;
    assert.equal(await ticho(16), 'nevie');
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: null, te: 'heslo' }), env, po(17));
    assert.equal(await ticho(17), 'heslo');
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1 }), env, po(18));
    assert.equal(await ticho(18), 'bez');
    await hlas(19, 52);
    assert.equal(await ticho(19), undefined);
});

test('hranica teploty: telefón ju nastaví, Worker ju pošle zásuvke a pri nej bojler nepustí', async () => {
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    const hranica = (/** @type {unknown} */ h, /** @type {string} */ pecat = telefon) =>
        handleBojlerHranica(post('/bojler-hranica', JSON.stringify({ pecat, hranica: h })), env, po(1));
    // Zásuvka sa ešte neozvala: hranica sa uloží, stav nie je.
    assert.deepEqual(await (await hranica(60)).json(), { ok: true, bojler: null });
    const hlas = async (/** @type {number} */ min, /** @type {number} */ t, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 1, t, zapKw: 2.3, vypKw: 2 }), env, po(min))).json();
    const r = await hlas(2, 61, false);
    assert.deepEqual([r.zapni, r.maxC, r.minC], [false, 60, 55]);
    assert.equal((await hlas(7, 61, false)).zapni, false, 'voda je nahriata');
    const stav = (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(8))).json()).bojler;
    assert.deepEqual([stav.hranica, stav.nahriata], [60, true]);
    // Bez hranice ide podľa prebytku.
    const bez = await (await hranica(null)).json();
    assert.deepEqual([bez.ok, bez.bojler.hranica], [true, null]);
    assert.equal((await hlas(12, 61, false)).maxC, null);
    assert.equal((await hranica(39)).status, 400, 'mimo rozsahu');
    assert.equal((await hranica('60')).status, 400);
    assert.equal(
        (await handleBojlerHranica(post('/bojler-hranica', JSON.stringify({ pecat: telefon, hranica: 60 })), ENV, NOW)).status,
        503,
    );
    const cez = await handleRequest(post('/bojler-hranica', JSON.stringify({ pecat: telefon, hranica: 60 })), env, po(13));
    assert.equal(cez.status, 200);
});

// ---- Termín nahriatia (docs/navrhy/bojler-termin.html) ----------------------------------------
// NOW je 13:00 miestneho času (780. minúta dňa), predvolený termín 16:00.

test('M2 Istota: bez slnka hreje zo siete, aby bol bojler plný v termíne; keď nestihne, oznámi to raz', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100, pushStatus: () => 201 }, { VAPID_JWK: await vapidTest() });
    // Termín 16:00 výslovne (predvolený je od 2. 12. 2026 18:00), scenáre rátajú s 13:00 - 16:00.
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(0));
    const { ua, keys } = await odberTelefonu();
    const FCM = 'https://fcm.googleapis.com/fcm/send/termin1';
    await handleBojlerOznam(post('/bojler-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: true })), env, po(0));
    await handleBojlerTerminOznam(
        post('/bojler-termin-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: true })),
        env,
        po(0),
    );
    const hlas = async (/** @type {number} */ min, /** @type {number} */ t, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: min * 30, t }), env, po(min))).json();
    const stav = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler;
    let videne = 0;
    const nove = async () => {
        const out = [];
        for (const p of s.pushe.slice(videne)) out.push(JSON.parse(await rozsifruj(p.init.body, ua, keys.auth)));
        videne = s.pushe.length;
        return out.map((o) => `${o.title}: ${o.body}`);
    };
    // 13:00, voda 15 °C (150 l): do 16:00 je 12 štvrťhodín po 0,55 kWh - plný bojler (60 °C) nestihne. Hreje hneď a oznámi to.
    assert.equal((await hlas(1, 15, false)).zapni, true);
    const b = await stav(1);
    assert.deepEqual([b.termin.min, b.termin.nasilu, b.termin.stvrte.slice(0, 3)], [960, true, [52, 53, 54]]);
    assert.ok(b.m2.pct < 50);
    // Údaje pre hlášky panela (docs/navrhy/bojler-hlasky.html, W1): bez vstupov dňa nič slnečné, príznaky a zajtrajšok sú.
    assert.deepEqual([b.m2.slnecne, Array.isArray(b.m2.zajtraStvrte), b.m2.navyse, b.m2.dohrev], [[], true, false, false]);
    assert.deepEqual(await nove(), ['Voda nestihne 16:00: Má 15 °C, bojler hreje.']);
    assert.equal((await hlas(2, 15, true)).zapni, true);
    assert.deepEqual(await nove(), ['Bojler sa zapol: Hreje v najlacnejšom čase, do 16:00.'], 'nestihne len raz za deň');
});

test('M2: vstupy dňa od telefónu - hreje v lacných štvrťhodinách čo najneskôr; zlé vstupy 400', async () => {
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    // Termín 16:00 výslovne (predvolený je od 2. 12. 2026 18:00), scenáre rátajú s 13:00 - 16:00.
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(0));
    const cena = Array.from({ length: 96 }, (_, q) => (q >= 52 && q < 56 ? 0.05 : 0.3));
    const plan = (/** @type {object} */ o) =>
        handleBojlerPlan(
            post('/bojler-plan', JSON.stringify({ pecat: telefon, d: '2026-09-05', free: Array(96).fill(0), cena, slnko: 0.1, ...o })),
            env,
            po(0),
        );
    assert.deepEqual(await (await plan({})).json(), { ok: true });
    assert.equal((await plan({ cena: cena.slice(1) })).status, 400);
    assert.equal((await plan({ d: 'dnes' })).status, 400);
    // Starší deň nové vstupy neprepíše.
    assert.equal((await plan({ d: '2026-09-04', cena: Array(96).fill(0) })).status, 200);
    // 54 °C: do plného v 16:00 chýbajú asi dve štvrťhodiny - najneskoršie lacné (13:30 - 14:00), teraz nie.
    const r = await (await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 54 }), env, po(1))).json();
    assert.equal(r.zapni, false);
    const b = (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(2))).json()).bojler;
    assert.deepEqual(b.termin.stvrte, [54, 55]);
    assert.equal(b.termin.od, 54 * 15);
    assert.equal((await handleBojlerPlan(post('/bojler-plan', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    assert.equal(
        (
            await handleRequest(
                post('/bojler-plan', JSON.stringify({ pecat: telefon, d: '2026-09-05', free: Array(96).fill(0), cena })),
                env,
                po(3),
            )
        ).status,
        200,
    );
});

test('overenie slnka (docs/navrhy/bojler-overenie-slnka.html): slnečný úsek plánu bez slnka nezapne, plán ho presunie', async () => {
    let sietW = 3000;
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => sietW });
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(-3));
    // Predpoveď: 12:45 - 13:30 prebytok 3 kW, inak nič; sieť všade rovnako drahá.
    const free = Array.from({ length: 96 }, (_, q) => (q >= 51 && q < 54 ? 3 : 0));
    await handleBojlerPlan(
        post('/bojler-plan', JSON.stringify({ pecat: telefon, d: '2026-09-05', free, cena: Array(96).fill(0.3), slnko: 0.05 })),
        env,
        po(-3),
    );
    const hlas = async (/** @type {number} */ min, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 1 + min * 37, t: 54 }), env, po(min))).json();
    const stav = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler;
    const { u } = /** @type {{ u: { m: Map<string, unknown> } }} */ ([...env.UCTY.objekty.values()][0]);
    const kluc = (/** @type {string} */ k) => u.m.get(/** @type {string} */ ([...u.m.keys()].find((x) => x.startsWith(k))));
    // 12:58: slnko svieti, ako predpoveď sľúbila (oprava 1), hreje zo slnka navyše; plán má 13:00 - 13:30.
    assert.equal((await hlas(-2, false)).zapni, true);
    assert.deepEqual((await stav(-2)).termin.stvrte, [52, 53]);
    assert.equal(/** @type {{ k: number }} */ (kluc('bkr:')).k, 1);
    // 13:01: štvrťhodina 13:00 je v pláne 3 minúty a slnko je - zapne podľa plánu.
    assert.deepEqual([(await hlas(1, true)).zapni, (await stav(1)).m2.dovod], [true, 'plan']);
    // 13:03 prišiel mrak: nové meranie, dom berie zo siete. Oprava sa učí len polovicou (0,5), štvrťhodina ostáva slnečná -
    // overenie slnka bojler vypne a štvrťhodinu vylúči.
    sietW = -2500;
    assert.deepEqual([(await hlas(3, true)).zapni, (await stav(3)).m2.dovod], [false, 'bezSlnka']);
    assert.deepEqual(kluc('bsl:'), { d: '2026-09-05', q: [52] });
    assert.equal(/** @type {{ k: number }} */ (kluc('bkr:')).k, 0.5);
    // Plán ohrev presunie mimo vylúčenej štvrťhodiny.
    await hlas(4, false);
    const po4 = (await stav(4)).termin.stvrte;
    assert.ok(po4.length > 0 && !po4.includes(52), JSON.stringify(po4));
});

test('meranie Huawei tesne po zapnutí bojler ešte nemá: platí prebytok spred zapnutia a oprava predpovede sa z neho neučí', async () => {
    // Elektromer ukazuje 3 kW dodávky stále - ako keby číslo od Huawei bolo spred zapnutia (15. 12. 2026).
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 3000 });
    const vstupy = { pecat: telefon, d: '2026-09-05', free: Array(96).fill(3), cena: Array(96).fill(0.3), slnko: 0.05 };
    await handleBojlerPlan(post('/bojler-plan', JSON.stringify(vstupy)), env, po(-3));
    const hlas = async (/** @type {number} */ min, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 1 + min * 37, t: 54 }), env, po(min))).json();
    const { u } = /** @type {{ u: { m: Map<string, unknown> } }} */ ([...env.UCTY.objekty.values()][0]);
    const oprava = () =>
        /** @type {{ k: number }} */ (u.m.get(/** @type {string} */ ([...u.m.keys()].find((x) => x.startsWith('bkr:'))))).k;
    await hlas(-2, false);
    await hlas(1, false);
    // Zásuvka prepla po hlásení o 13:01, nové meranie je z 13:03.
    assert.equal((await hlas(2, true)).prebytokKw, 3);
    assert.equal((await hlas(3, true)).prebytokKw, 3, 'nie 5,2 kW');
    assert.equal(oprava(), 1);
    // Meranie o 5 minút neskôr už platí.
    assert.equal((await hlas(8, true)).prebytokKw, 5.2);
    assert.ok(oprava() > 1);
});

test('termín, objem a režim z Nastavenia: Worker ich uloží, stav ich hneď ukáže; zlé hodnoty 400', async () => {
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    const nastav = (/** @type {unknown} */ termin, /** @type {unknown} */ objem, /** @type {object} */ o = {}) =>
        handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin, objem, ...o })), env, po(1));
    assert.deepEqual(await (await nastav(1080, null)).json(), { ok: true, bojler: null }, 'zásuvka sa ešte neozvala');
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 54 }), env, po(2));
    const b = (await (await nastav(900, 200, { rezim: 'ucenie', slnkoC: 70 })).json()).bojler;
    assert.deepEqual([b.termin.min, b.termin.objem, b.m2.rezim, b.m2.slnkoC], [900, 200, 'ucenie', 70]);
    // Staršia appka režim neposiela - ostáva.
    const s = (await (await nastav(960, 200)).json()).bojler;
    assert.deepEqual([s.termin.min, s.m2.rezim, s.m2.slnkoC], [960, 'ucenie', 70]);
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 54 }), env, po(3));
    const p = (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(3))).json()).bojler;
    assert.deepEqual([p.m2.rezim, p.termin.objem], ['ucenie', 200]);
    for (const [t, o, x] of [
        [959, null, {}],
        [300, null, {}],
        [960, 165, {}],
        ['960', null, {}],
        [960, null, { rezim: 'iny' }],
        [960, null, { slnkoC: 77 }],
    ])
        assert.equal((await nastav(t, o, x)).status, 400);
    assert.equal(
        (await handleRequest(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(4))).status,
        200,
    );
});

test('najnižšia teplota (docs/navrhy/bojler-najnizsia.html): pod ňou dohreje mimo drahej siete, v nej čaká; nastavenie z appky', async () => {
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100 });
    // Termín 22:00: plán pri rovnakej cene hreje čo najneskôr, o 14:00 ešte nie.
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 1320, objem: null })), env, po(0));
    // Drahá sieť 13:00 - 14:00 (štvrťhodiny 52 - 55).
    const vt = Array.from({ length: 96 }, (_, q) => (q >= 52 && q < 56 ? 1 : 0));
    const plan = await handleBojlerPlan(
        post('/bojler-plan', JSON.stringify({ pecat: telefon, d: '2026-09-05', free: Array(96).fill(0), cena: Array(96).fill(0.2), vt })),
        env,
        po(0),
    );
    assert.equal(plan.status, 200);
    const hlas = async (/** @type {number} */ min, /** @type {number} */ t, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 1, t }), env, po(min))).json();
    const stav = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler;
    assert.equal((await hlas(1, 40, false)).zapni, false, 'v drahej sieti nehreje ani pod najnižšou');
    assert.deepEqual([(await stav(1)).m2.dovod, (await stav(1)).m2.najnizsiaC], ['vt', 45]);
    assert.equal((await hlas(61, 40, false)).zapni, true, 'po drahej sieti dohreje');
    assert.equal((await stav(61)).m2.dovod, 'najnizsia');
    assert.equal((await hlas(62, 47, true)).zapni, true, 'drží do najnižšej + BOJLER.vodaHystC');
    assert.equal((await hlas(63, 50, true)).zapni, false);
    assert.equal((await hlas(64, 47, false)).zapni, false, 'nad najnižšou nezapne');
    // Nastavenie: 50 °C uloží, 47 °C nie je krok.
    const nastav = (/** @type {unknown} */ c) =>
        handleBojlerTermin(
            post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 1320, objem: null, najnizsiaC: c })),
            env,
            po(65),
        );
    assert.equal((await (await nastav(50)).json()).bojler.m2.najnizsiaC, 50);
    assert.equal((await nastav(47)).status, 400);
    assert.equal((await hlas(66, 47, false)).zapni, true, 'pod novou najnižšou');
});

test('najnižšia teplota: keď medzitým hrialo slnko, ohrev drží do najnižšej + BOJLER.vodaHystC (11. 12. 2026)', async () => {
    let sietW = 100;
    const { env, telefon, zasuvka } = await sBojlerom({ sietW: () => sietW });
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 1320, objem: null })), env, po(0));
    const hlas = async (/** @type {number} */ min, /** @type {number} */ t, /** @type {boolean} */ rele) =>
        (await handleBojler(bojlerReq({ pecat: zasuvka, rele, w: rele ? 2200 : 0, e: 1, t }), env, po(min))).json();
    const dovod = async (/** @type {number} */ min) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).bojler.m2.dovod;
    assert.equal((await hlas(1, 38, false)).zapni, true);
    assert.equal(await dovod(1), 'najnizsia');
    // Meranie Huawei v 6. minúte: prebytok, ohrev prevezme slnko.
    sietW = 2500;
    assert.equal((await hlas(6, 46, true)).zapni, true);
    assert.equal(await dovod(6), 'slnko');
    // V 11. minúte slnko zmizlo pri 48 °C - najnižšia (45) + 5 °C ešte nie je.
    sietW = -2000;
    assert.equal((await hlas(11, 48, true)).zapni, true, 'drží do najnižšej + BOJLER.vodaHystC');
    assert.equal(await dovod(11), 'najnizsia');
    assert.equal((await hlas(12, 50.5, true)).zapni, false);
    assert.equal((await hlas(13, 47, false)).zapni, false, 'po dohriatí nad najnižšou nezapne');
});

test('termín: zásuvka v termíne mlčí - budík objektu pošle oznámenie raz; ozývajúca sa zásuvka nie', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100, pushStatus: () => 201 }, { VAPID_JWK: await vapidTest() });
    // Termín 16:00 výslovne (predvolený je od 2. 12. 2026 18:00), scenáre rátajú s 13:00 - 16:00.
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(0));
    const { ua, keys } = await odberTelefonu();
    const FCM = 'https://fcm.googleapis.com/fcm/send/termin2';
    const odber = (/** @type {object} */ o) =>
        handleBojlerTerminOznam(
            post('/bojler-termin-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: true, ...o })),
            env,
            po(0),
        );
    assert.deepEqual(await (await odber({})).json(), { ok: true });
    assert.equal((await odber({ keys: null })).status, 400);
    const { o, u } = /** @type {{ o: UcetHuawei, u: ReturnType<typeof uloziste> }} */ ([...env.UCTY.objekty.values()][0]);
    /** @type {number[]} */ const alarmy = [];
    o.alarmy = { setAlarm: async (/** @type {number} */ at) => void alarmy.push(at) };
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 54, zapKw: 2.3, vypKw: 2 }), env, po(1));
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1, t: 54, zapKw: 2.3, vypKw: 2 }), env, po(2));
    // Termín 16:00 + BOJLER.tichoMin, nastavený raz.
    assert.deepEqual(alarmy, [po(180 + BOJLER.tichoMin).getTime()]);
    const plant = /** @type {{ plant: string }} */ (u.m.get('ta')).plant;
    // Ešte sa ozýva: nič.
    await o.terminAlarm(plant, po(5));
    assert.equal(s.pushe.length, 0);
    await o.terminAlarm(plant, po(195));
    await o.terminAlarm(plant, po(196));
    assert.equal(s.pushe.length, 1, 'raz za deň');
    const text = JSON.parse(await rozsifruj(s.pushe[0].init.body, ua, keys.auth));
    assert.deepEqual(
        [text.title, text.body],
        ['Voda sa nestihla nahriať do 16:00', 'Zásuvka bojlera sa neozýva od 13:02. Naposledy 54 °C.'],
    );
    // Alarm bez uloženého budíka nič neurobí; s ním zavolá kontrolu termínu pre jeho elektráreň.
    /** @type {string[]} */ const kontroly = [];
    o.terminAlarm = async (/** @type {string} */ p) => void kontroly.push(p);
    u.m.delete('ta');
    await o.alarm();
    u.m.set('ta', { plant, at: 0 });
    await o.alarm();
    assert.deepEqual(kontroly, [plant]);
});

test('oznámenia bojlera: telefón si ich zapne, pri každej zmene ohrevu príde push s dôvodom; vypnuté či neplatné nechodia', async () => {
    let status = 201;
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 100, pushStatus: () => status }, { VAPID_JWK: await vapidTest() });
    // Termín 16:00 výslovne (predvolený je od 2. 12. 2026 18:00), scenáre rátajú s 13:00 - 16:00.
    await handleBojlerTermin(post('/bojler-termin', JSON.stringify({ pecat: telefon, termin: 960, objem: null })), env, po(0));
    const { ua, keys } = await odberTelefonu();
    const FCM = 'https://fcm.googleapis.com/fcm/send/bojler1';
    const oznam = (/** @type {object} */ o) =>
        handleBojlerOznam(post('/bojler-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: true, ...o })), env, po(1));
    assert.deepEqual(await (await oznam({})).json(), { ok: true });
    const hlas = (/** @type {number} */ min, /** @type {boolean} */ rele, /** @type {number} */ w) =>
        handleBojler(bojlerReq({ pecat: zasuvka, rele, w, e: min }), env, po(min));
    /** Texty pushov, ktoré prišli od posledného volania. */
    let videne = 0;
    const nove = async () => {
        const out = [];
        for (const p of s.pushe.slice(videne)) out.push(JSON.parse(await rozsifruj(p.init.body, ua, keys.auth)).body);
        videne = s.pushe.length;
        return out;
    };
    // Úsek plánu zapne, až keď je štvrťhodina v pláne aspoň 3 minúty (docs/navrhy/bojler-overenie-slnka.html): o 12:59 už plán
    // má štvrťhodinu 13:00, o 13:02 ho zapne.
    await hlas(-1, false, 0);
    await hlas(2, false, 0);
    assert.deepEqual(await nove(), [], 'prvé hlásenia nič nemenia');
    await hlas(3, true, 2200);
    assert.deepEqual(await nove(), ['Hreje v najlacnejšom čase, do 16:00.']);
    await hlas(4, true, 2200);
    assert.deepEqual(await nove(), [], 'bez zmeny bez oznámenia');
    await hlas(5, true, 10);
    assert.deepEqual(await nove(), ['Voda je nahriata (termostat).']);
    await hlas(6, true, 2100);
    assert.deepEqual(await nove(), ['Voda chladne, termostat znova kúri.']);
    await hlas(30, false, 0);
    assert.deepEqual(await nove(), ['Zásuvka nemala spojenie, vypla sa pre istotu.']);
    // Vypnuté: nechodia.
    await oznam({ on: false });
    await hlas(31, true, 2200);
    assert.deepEqual(await nove(), []);
    // Odber, ktorý push služba už nepozná, Worker zabudne.
    await oznam({});
    status = 410;
    await hlas(32, false, 0);
    assert.equal((await nove()).length, 1);
    await hlas(33, true, 2200);
    assert.deepEqual(await nove(), [], 'neplatný odber zmazaný');
    // Zlé dopyty.
    assert.equal((await oznam({ keys: null })).status, 400);
    assert.equal((await oznam({ endpoint: 'https://zly.example/x' })).status, 400);
    assert.equal((await oznam({ on: 'ano' })).status, 400);
    assert.equal((await handleBojlerOznam(post('/bojler-oznamenia', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    const cez = await handleRequest(
        post('/bojler-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: false })),
        env,
        po(40),
    );
    assert.equal(cez.status, 200);
});

test('nabíjanie auta: objekt ho spozná z hlásení Shelly 3EM, pošle push o začiatku a konci tomu, kto chce, telefón vidí behy', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => -3000, pushStatus: () => 201 }, { VAPID_JWK: await vapidTest() });
    const { ua, keys } = await odberTelefonu();
    const FCM = 'https://fcm.googleapis.com/fcm/send/auto1';
    const oznam = (/** @type {object} */ o) =>
        handleAutoOznam(
            post('/auto-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, z: true, k: false, ...o })),
            env,
            po(1),
        );
    assert.deepEqual(await (await oznam({})).json(), { ok: true });
    let videne = 0;
    const nove = async () => {
        const out = [];
        for (const p of s.pushe.slice(videne)) out.push(JSON.parse(await rozsifruj(p.init.body, ua, keys.auth)));
        videne = s.pushe.length;
        return out;
    };
    const ID = 'shelly3em63g3-abc';
    let e = 1000;
    const hlas = (/** @type {number} */ min, /** @type {number} */ w, id = ID) => {
        if (id === ID) e += w / 60;
        return handleAutoMeranie(
            post('/auto-meranie', JSON.stringify({ pecat: zasuvka, id, w, e, f: [w / 3, w / 3, w / 3] })),
            env,
            po(min),
        );
    };
    assert.deepEqual(await (await hlas(2, 6800)).json(), { ok: true });
    assert.deepEqual(await nove(), [], 'jedno hlásenie nestačí');
    // Meranie Huawei s autom: výroba 4,2 kW, dom berie zo siete 3 kW, auto 6,8 kW - zvyšok domu 0,4 kW, auto dostane 3,8 kW.
    await handlePv(pvRequest(telefon), env, po(2.2), s.impl);
    assert.equal((await hlas(2.5, 6800, 'iny-3em')).status, 409, 'iné zariadenie, kým sa prvé ozýva');
    await hlas(3, 6800);
    const zac = await nove();
    assert.equal(zac.length, 1);
    assert.equal(zac[0].title, 'Auto sa nabíja');
    assert.equal(zac[0].tag, 'auto');
    assert.match(zac[0].body, /6,8 kW\. Slnko teraz dáva 56 %\./);
    assert.equal(zac[0].tiche === true, autoTiche(po(3).getTime(), NB.pasmo));
    const stav = await (await handleAuto(post('/auto', JSON.stringify({ pecat: telefon })), env, po(4))).json();
    assert.equal(stav.auto.behy.length, 1);
    assert.equal(stav.auto.behy[0].k, null);
    assert.equal(stav.auto.at, po(3).getTime());
    assert.equal(stav.auto.w, 6800);
    assert.equal(stav.auto.body.length, 1, 'bod pri začiatku odberu');
    // Koniec chce len iný telefón: tento ho po zmene volieb nedostane, začiatok už nie.
    await oznam({ z: false, k: true });
    for (let m = 4; m <= 4 + AUTO_NABIJA.pauzaMin; m++) await hlas(m, 20);
    const kon = await nove();
    assert.equal(kon.length, 1);
    assert.equal(kon[0].title, 'Nabíjanie auta skončilo');
    assert.match(kon[0].body, /^13:02 – 13:04 · 0,1 kWh\n55 % zo slnka$/);
    // Vypnuté obe: nič.
    await oznam({ z: false, k: false, keys: null });
    await hlas(30, 6800);
    await hlas(31, 6800);
    assert.deepEqual(await nove(), []);
});

test('nabíjanie auta: bez hlásenia Shelly /auto nič, zlé dopyty a bez objektov', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const ID = 'shelly3em63g3-abc';
    const FCM = 'https://fcm.googleapis.com/fcm/send/auto1';
    const { keys } = await odberTelefonu();
    const oznam = (/** @type {object} */ o) =>
        handleAutoOznam(
            post('/auto-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, z: true, k: false, ...o })),
            env,
            po(1),
        );
    assert.deepEqual(await (await handleAuto(post('/auto', JSON.stringify({ pecat: telefon })), env, po(1))).json(), { auto: null });
    assert.equal(
        (await handleAutoMeranie(post('/auto-meranie', JSON.stringify({ pecat: zasuvka, id: ID, w: 'x', e: 1 })), env, po(32))).status,
        400,
    );
    assert.equal(
        (await handleAutoMeranie(post('/auto-meranie', JSON.stringify({ pecat: 'x', id: ID, w: 1, e: 1 })), env, NOW)).status,
        400,
    );
    assert.equal((await oznam({ keys: null })).status, 400);
    assert.equal((await oznam({ endpoint: 'https://zly.example/x' })).status, 400);
    assert.equal((await oznam({ z: 'ano' })).status, 400);
    assert.equal((await handleAuto(post('/auto', JSON.stringify({ pecat: 'x' })), env, NOW)).status, 400);
    assert.equal((await handleAuto(post('/auto', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    assert.equal((await handleAutoOznam(post('/auto-oznamenia', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    const cez = await handleRequest(post('/auto-meranie', JSON.stringify({ pecat: zasuvka, id: ID, w: 0, e: 1 })), env, po(40));
    assert.equal(cez.status, 200);
});

test('klimatizácia: skript na Shelly hlási odpovede adaptéra, telefón dostane stav s bodmi a zdrojmi hodín', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const hod = Array.from({ length: 24 }, (_, i) => (i < 3 ? 12 : 0)).join('/');
    const nuly = Array.from({ length: 24 }, () => 0).join('/');
    const hlasenie = {
        pecat: zasuvka,
        id: 'shelly1g3-abc',
        s: 'ret=OK,htemp=22.0,hhum=-,otemp=2.0,err=0,cmpfreq=68,mompow=12',
        c: 'ret=OK,pow=1,mode=4,stemp=23.5,f_rate=A,f_dir=0',
        d: `ret=OK,curr_day_heat=${hod},prev_1day_heat=${hod},curr_day_cool=${nuly},prev_1day_cool=${nuly}`,
        x: 'neznáme pole sa zahodí',
    };
    const stavKlimy = async (/** @type {number} */ min) =>
        (await (await handleKlimaStav(post('/klima-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json()).klima;
    assert.equal(await stavKlimy(0), null, 'kým sa skript neozval');
    const r = await handleKlima(post('/klima', JSON.stringify(hlasenie)), env, po(1));
    assert.deepEqual(await r.json(), { ok: true });
    await handleKlima(
        post('/klima', JSON.stringify({ ...hlasenie, s: hlasenie.s.replace('mompow=12', 'mompow=15'), d: undefined })),
        env,
        po(2),
    );
    const k = await stavKlimy(3);
    assert.equal(k.w, 1500);
    assert.equal(k.domaC, 22);
    assert.equal(k.at, po(2).getTime());
    assert.equal(k.body.length, 1, 'bod najviac každých 5 minút');
    assert.equal(k.hod.k[0], 1200, 'hodiny ostanú z prvého hlásenia');
    assert.equal(k.zdroje.length, 24);
    // Zlé dopyty a bez objektov.
    assert.equal((await handleKlima(post('/klima', JSON.stringify({ pecat: zasuvka, s: hlasenie.s })), env, po(4))).status, 400);
    assert.equal((await handleKlima(post('/klima', JSON.stringify({ ...hlasenie, pecat: 'x' })), env, po(4))).status, 400);
    assert.equal((await handleKlima(post('/klima', JSON.stringify(hlasenie)), ENV, po(4))).status, 503);
    assert.equal((await handleKlimaStav(post('/klima-stav', JSON.stringify({ pecat: 'x' })), env, po(4))).status, 400);
    assert.equal((await handleKlimaStav(post('/klima-stav', JSON.stringify({ pecat: telefon })), ENV, po(4))).status, 503);
    assert.equal((await handleRequest(post('/klima', JSON.stringify(hlasenie)), env, po(5))).status, 200);
    assert.equal((await handleRequest(post('/klima-stav', JSON.stringify({ pecat: telefon })), env, po(5))).status, 200);
    // Po polnoci dnešné hodiny nie sú.
    const zajtra = await (await handleKlimaStav(post('/klima-stav', JSON.stringify({ pecat: telefon })), env, po(24 * 60))).json();
    assert.equal(zajtra.klima.hod, null);
    assert.deepEqual(zajtra.klima.zdroje, []);
});

/**
 * Učenie vlastnej zásuvky vo Workeri (docs/navrhy/spotrebice-vlastne.html): zásuvka pribudla pred 10 dňami a merala 4 celé
 * dni - model ju pozná a uloží sa (`um:`). @param {any} env @param {string} telefon @param {any} u @param {string} plant @param {string} k
 */
async function overUcenieZasuvky(env, telefon, u, plant, k) {
    const dnes = new Date(NOW.getTime() + 2 * 3600000).toISOString().slice(0, 10);
    const pred = (/** @type {number} */ n) => new Date(Date.parse(dnes) - n * 86400000).toISOString().slice(0, 10);
    u.m.set(`zl:${plant}`, [{ k, n: 'Pekáreň', od: NOW.getTime() - 10 * 86400000 }]);
    const st0 = u.m.get(`zv:${plant}:${k}`);
    const h = Array.from({ length: 24 }, () => 100);
    u.m.set(`zv:${plant}:${k}`, { ...st0, dni: [1, 2, 3, 4].map((n) => ({ d: pred(n), h, s: h })) });
    const ucenie = async () => (await (await handleUcenie(post('/ucenie', JSON.stringify({ pecat: telefon })), env, po(8))).json()).ucenie;
    const m = await ucenie();
    assert.equal(m.zasuvky.length, 1);
    assert.deepEqual([m.zasuvky[0].k, m.zasuvky[0].dni, m.zasuvky[0].prac[0]], [k, 4, 0.1]);
    assert.equal(u.m.has(`um:${plant}`), true);
}

test('vlastné zásuvky: appka pridá, premenuje a odstráni, skript hlási energiu, dom je bez nich', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const zasuvky = async (/** @type {object} */ navyse, /** @type {number} */ min) => {
        const r = await handleZasuvky(post('/zasuvky', JSON.stringify({ pecat: telefon, ...navyse })), env, po(min));
        return { status: r.status, ...(await r.json()) };
    };
    const hlas = (/** @type {object} */ h, /** @type {number} */ min) =>
        handleZasuvka(post('/zasuvka', JSON.stringify({ pecat: zasuvka, id: 'shellyplugsg3-1', w: 1500, e: 1000, ...h })), env, po(min));
    assert.deepEqual(await zasuvky({}, 0), { status: 200, zasuvky: [] });
    const p = await zasuvky({ akcia: { a: 'pridaj', n: 'Pekáreň' } }, 0);
    assert.equal(p.status, 200);
    const k = p.zasuvky[0].k;
    assert.match(k, /^[a-z0-9]{8}$/);
    assert.equal(p.zasuvky[0].at, null, 'kým sa neozvala');
    const dvakrat = await zasuvky({ akcia: { a: 'pridaj', n: 'pekáreň' } }, 0);
    assert.equal(dvakrat.status, 409);
    assert.equal(dvakrat.chyba, 'meno');
    assert.equal(dvakrat.zasuvky.length, 1);
    assert.equal((await zasuvky({ akcia: { a: 'pridaj' } }, 0)).status, 400);
    // Hlásenia: zlé, neznáma zásuvka, prvé a o 5 minút; iné zariadenie, kým sa prvé ozýva, 409.
    assert.equal((await hlas({ z: k, w: 'x' }, 1)).status, 400);
    assert.equal((await hlas({ z: 'zzzz9999' }, 1)).status, 404);
    assert.equal((await hlas({ z: k }, 1)).status, 200);
    assert.equal((await hlas({ z: k, e: 1100 }, 6)).status, 200);
    assert.equal((await hlas({ z: k, id: 'ine' }, 7)).status, 409);
    const st = (await zasuvky({}, 7)).zasuvky[0];
    assert.equal(st.at, po(6).getTime());
    assert.equal(st.w, 1500);
    assert.equal(st.body.length, 2);
    assert.equal(
        st.dnes.h.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0),
        100,
    );
    // Dom bez vlastných zásuviek, ktoré sa ozývajú.
    const { o, u } = /** @type {{ o: UcetHuawei, u: any }} */ ([...env.UCTY.objekty.values()][0]);
    const plant = [...u.m.keys()].find((/** @type {string} */ x) => x.startsWith('zl:')).slice(3);
    const pv = /** @type {any} */ ({ realTimePowerKw: 3, sietKw: 0 });
    assert.equal(await o.domKw(plant, pv, po(7)), 1.5);
    assert.equal(await o.domKw(plant, pv, po(60)), 3, 'zásuvka mlčí');
    await overUcenieZasuvky(env, telefon, u, plant, k);
    // Premenovať a odstrániť - odstránená stratí stav a jej hlásenia neprejdú, model učenia sa prepočíta.
    const tv = await zasuvky({ akcia: { a: 'premenuj', k, n: 'Rúra' } }, 8);
    assert.equal(tv.zasuvky[0].n, 'Rúra');
    assert.equal(tv.zasuvky[0].w, 1500);
    assert.deepEqual((await zasuvky({ akcia: { a: 'zmaz', k } }, 9)).zasuvky, []);
    assert.equal(u.m.has(`zv:${plant}:${k}`), false);
    assert.equal(u.m.has(`um:${plant}`), false);
    assert.equal((await hlas({ z: k }, 10)).status, 404);
    assert.equal((await zasuvky({ akcia: { a: 'zmaz', k } }, 10)).chyba, 'nie');
    // Cesty v handleRequest a bez objektov.
    assert.equal((await handleRequest(post('/zasuvky', JSON.stringify({ pecat: telefon })), env, po(11))).status, 200);
    assert.equal(
        (await handleRequest(post('/zasuvka', JSON.stringify({ pecat: zasuvka, z: k, id: 'a', w: 1, e: 1 })), env, po(11))).status,
        404,
    );
    assert.equal((await handleZasuvky(post('/zasuvky', JSON.stringify({ pecat: telefon })), ENV, po(11))).status, 503);
});

test('spotrebič na zásuvke: beh z hlásení ide do spoločných behov, pri konci push tomu, kto chce', async () => {
    // Dočasný zber priebehu príkonu (priebehZasuvky): skončený beh ide do KV pod zp:.
    /** @type {Map<string, string>} */ const kv = new Map();
    const ODBERY = { put: async (/** @type {string} */ k, /** @type {string} */ v) => void kv.set(k, v) };
    const { s, env, telefon, zasuvka } = await sBojlerom({ pushStatus: () => 201 }, { VAPID_JWK: await vapidTest(), ODBERY });
    const { ua, keys } = await odberTelefonu();
    const FCM = 'https://fcm.googleapis.com/fcm/send/pracka1';
    const oznam = (/** @type {object} */ o) =>
        handleSpotrebicOznam(
            post('/spotrebic-oznamenia', JSON.stringify({ pecat: telefon, endpoint: FCM, keys, on: true, ...o })),
            env,
            po(0),
        );
    assert.deepEqual(await (await oznam({})).json(), { ok: true });
    let e = 1000;
    const hlas = (/** @type {number} */ min, /** @type {number} */ w, id = 'shellyplugmg3-pracka') => {
        e += w / 60;
        return handleSpotrebic(post('/spotrebic', JSON.stringify({ pecat: zasuvka, id, vec: 'pracka', w, e })), env, po(min));
    };
    const bezi = async (/** @type {number} */ min) =>
        (await handleBezi(post('/bezi', JSON.stringify({ pecat: telefon, d: '2026-09-05', zmeny: [] })), env, po(min))).json();
    assert.deepEqual(await (await hlas(0, 2)).json(), { ok: true });
    await hlas(1, 2000);
    await hlas(2, 2000);
    await hlas(3, 2000);
    // Beží, ale necelých 100 Wh je pod najmenšou energiou behu (shared/zasuvka.js, minEnergia): appka o ňom ešte nevie.
    assert.deepEqual((await bezi(4)).bezi, []);
    await hlas(4, 2000);
    // Začala o 13:01, koniec podľa programu práčky (120 min).
    const b = await bezi(5);
    assert.deepEqual(b.bezi, [{ id: 'pracka', d: '2026-09-05', m: 13 * 60 + 1, k: 15 * 60 + 1 }]);
    const { wh, q, ...pracka } = b.zasuvky.pracka; // bez merania Huawei je energia po štvrťhodinách celá zo siete
    const cakane = { at: po(4).getTime(), w: 2000, bezi: true, od: po(1).getTime(), dnes: [] };
    assert.deepEqual([pracka, wh >= 0, q.length, q[0][0] === q[0][1]], [cakane, true, 1, true]);
    // Počty behov za 14 dní pre panel spotrebiča (docs/navrhy/teraz-panely-zladenie.html): dnešok je posledný.
    assert.deepEqual(b.dni.pracka, [...Array(13).fill(0), 1]);
    // Iná zásuvka pre práčku, kým sa prvá ozýva: 409. Zlé hlásenie 400.
    assert.equal((await hlas(5, 5, 'shellyplugmg3-ina')).status, 409);
    assert.equal(
        (await handleSpotrebic(post('/spotrebic', JSON.stringify({ pecat: zasuvka, id: 'x', vec: 'bojler', w: 1, e: 1 })), env, po(3)))
            .status,
        400,
    );
    assert.equal(
        (await handleSpotrebic(post('/spotrebic', JSON.stringify({ pecat: 'x', id: 'x', vec: 'pracka', w: 1, e: 1 })), env, po(3))).status,
        400,
    );
    for (let m = 5; m <= 90; m++) await hlas(m, 500);
    assert.equal(s.pushe.length, 0);
    for (let m = 91; m <= 96; m++) await hlas(m, 8);
    // Skončila o 14:31 (prvá chvíľa pod prahom; elektronika 8 W, preto po ZASUVKA.pauzaMin), push s textom konca programu.
    assert.deepEqual((await bezi(97)).bezi, [{ id: 'pracka', d: '2026-09-05', m: 781, k: 871 }]);
    assert.equal(s.pushe.length, 1);
    const priebeh = JSON.parse(kv.get(`zp:pracka:${po(1).toISOString()}`) ?? 'null');
    assert.deepEqual([priebeh.b.length, ...priebeh.b.slice(1, 3).flat()], [96, 1, 2000, 2, 2000]);
    assert.deepEqual(priebeh.skoncil.min, 90);
    const push = JSON.parse(await rozsifruj(s.pushe[0].init.body, ua, keys.auth));
    assert.match(push.body, /^Pranie je hotové\.\n13:01 – 14:31 · 0,9 kWh$/);
    assert.deepEqual({ ...push, body: '' }, { title: 'Práčka dobehla', body: '', tag: 'koniec-pracka' });
    // Vypnuté oznámenie: ďalší beh bez pushu.
    await oznam({ on: false, keys: null });
    for (let m = 100; m <= 200; m++) await hlas(m, 500);
    for (let m = 201; m <= 240; m++) await hlas(m, 0);
    assert.equal(s.pushe.length, 1);
    assert.equal((await bezi(241)).bezi.length, 2);
});

test('spotrebič na zásuvke: zlé dopyty 400, bez objektov 503', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const oznam = (/** @type {object} */ o) =>
        handleSpotrebicOznam(
            post(
                '/spotrebic-oznamenia',
                JSON.stringify({ pecat: telefon, endpoint: 'https://fcm.googleapis.com/fcm/send/x', on: true, ...o }),
            ),
            env,
            po(0),
        );
    const e = 1;
    assert.equal((await oznam({ keys: null })).status, 400);
    assert.equal((await oznam({ on: 'ano' })).status, 400);
    assert.equal((await handleSpotrebic(post('/spotrebic', JSON.stringify({ pecat: zasuvka })), ENV, po(1))).status, 503);
    assert.equal((await handleSpotrebicOznam(post('/spotrebic-oznamenia', JSON.stringify({ pecat: telefon })), ENV, po(1))).status, 503);
    assert.equal(
        (
            await handleRequest(
                post('/spotrebic', JSON.stringify({ pecat: zasuvka, id: 'shellyplugmg3-pracka', vec: 'pracka', w: 0, e })),
                env,
                po(300),
            )
        ).status,
        200,
    );
});

test('pečať zásuvky: len Huawei Northbound, bez relácie a krivky, krátka; zlé dopyty 400, bez objektov 503', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = await otvor(key, zasuvka, NOW);
    assert.deepEqual(Object.keys(obsah?.pristup ?? {}).sort(), ['devs', 'dns', 'heslo', 'meno', 'meters', 'nazov', 'plant', 'server']);
    assert.ok(zasuvka.length < 1500, `skript ju posiela každú minútu (${zasuvka.length} znakov)`);
    const kiosk = await zapecat(key, { sposob: 'huawei-kiosk', pristup: { odkaz: KIOSK_PAGE } });
    assert.equal((await handleBojlerPecat(post('/bojler-pecat', kiosk), env, NOW)).status, 400);
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah?.pristup ?? {}, platiDo: po(60).getTime() });
    assert.equal((await handleBojlerPecat(post('/bojler-pecat', zdielana), env, NOW)).status, 400, 'zo zdieľaného odkazu nie');
    assert.equal((await handleBojler(post('/bojler', 'nie json'), env, NOW)).status, 400);
    assert.equal((await handleBojler(bojlerReq({ pecat: kiosk }), env, NOW)).status, 400);
    assert.equal((await handleBojler(bojlerReq({ pecat: zasuvka }), ENV, NOW)).status, 503);
    assert.equal((await handleBojlerPecat(post('/bojler-pecat', telefon), ENV, NOW)).status, 503);
    const cez = await handleRequest(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 0 }), env, po(1));
    assert.equal(cez.status, 200);
});

test('Durable Object: zlé heslo zásuvky nezastaví rozhodovanie, bez merania zo slnka nehreje', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => 3000 });
    // Voda na hranici - zo siete netreba nič, hreje len zo slnka navyše.
    await handleBojlerHranica(post('/bojler-hranica', JSON.stringify({ pecat: telefon, hranica: 60 })), env, po(0));
    const ok = await (await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2200, e: 1, t: 61 }), env, po(1))).json();
    assert.deepEqual([ok.zapni, ok.maxC], [true, 75], 'beží zo slnka, prebytok 5,2 kW - zásuvka dostane hranicu pri slnku');
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, zasuvka, NOW));
    const zle = await zapecat(key, { sposob: 'huawei-northbound', pristup: { ...obsah.pristup, heslo: 'zle', meno: 'iny-ucet' } });
    const r = await handleBojler(bojlerReq({ pecat: zle, rele: true, w: 2200, e: 1, t: 61 }), env, po(2));
    assert.equal(r.status, 200, 'chybu merania objekt prehltne a rozhoduje z posledného');
    assert.equal((await r.json()).zapni, false, 'iný účet nemá žiadne meranie');
    // Pôvodný účet: meranie z 1. minúty platí do 16. minúty, potom bez nového merania vypne.
    const neskor = northbound({ elektromer: true, realFail: 407, platne: ['t1'] });
    const objekt = env.UCTY.objekty.get(`${NB_UDAJE.server}|${NB_UDAJE.meno}`);
    assert.ok(objekt);
    objekt.o.fetchImpl = neskor.impl;
    const hlas = async (/** @type {number} */ min) =>
        (await (await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2200, e: 1, t: 61 }), env, po(min))).json()).zapni;
    assert.equal(await hlas(10), true);
    assert.equal(await hlas(17), false);
    // Pripojenie a prvé meranie objektu (pečať zásuvky token nemá); ďalšie už z objektu.
    assert.equal(s.prihlasenia(), 2);
});

test('história: Durable Object skladá hodiny z meraní a deň bojlera, telefón ju dostane cez /historia', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom({ sietW: () => -1409 });
    const historia = async (/** @type {string} */ pecat, /** @type {number} */ m) =>
        handleHistoria(post('/historia', JSON.stringify({ pecat })), env, po(m));
    assert.deepEqual(await (await historia(telefon, 0)).json(), { dni: [], klima: [], vonku: [] }, 'zatiaľ nič');
    // 13:01 a 13:06 miestneho času: dve merania, 14:01 uzavrie hodinu 13. Bojler hreje 2 kW - do domu nepatrí.
    const pv = (await (await handlePv(pvRequest(telefon), env, po(1), s.impl)).json()).pv;
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2000, e: 100 }), env, po(2));
    await handlePv(pvRequest(telefon), env, po(6), s.impl);
    await handlePv(pvRequest(telefon), env, po(61), s.impl);
    const { dni } = await (await historia(telefon, 62)).json();
    assert.equal(dni.length, 1);
    assert.equal(dni[0].d, '2026-09-05');
    const dom = Math.round((pv.realTimePowerKw + 1.409) * 1000) / 1000;
    const bezBojlera = Math.round((pv.realTimePowerKw + 1.409 - 2) * 1000) / 1000;
    assert.deepEqual(dni[0].h[13], [pv.realTimePowerKw, Math.round(((dom + bezBojlera) / 2) * 1000) / 1000, 2]);
    assert.equal(dni[0].b, null);
    // Dni bojlera pre panel (docs/navrhy/teraz-panely-zladenie.html): kým sa deň neskončil, žiadne.
    const stav = async (/** @type {number} */ m) =>
        (await (await handleBojlerStav(post('/bojler-stav', JSON.stringify({ pecat: telefon })), env, po(m))).json()).bojler;
    assert.deepEqual((await stav(63)).dni, []);
    // Prvý dopyt zásuvky na druhý deň uzavrie deň bojlera.
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 10, e: 1300 }), env, po(30));
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 1300 }), env, po(13 * 60));
    const dalsi = (await (await historia(telefon, 13 * 60 + 1)).json()).dni;
    assert.deepEqual(dalsi[0].b, { wh: 1200, ws: 3, hotovo: true });
    assert.deepEqual((await stav(13 * 60 + 2)).dni, [{ d: '2026-09-05', wh: 1200, ws: 3 }], 'deň bojlera ide appke so stavom');
    assert.deepEqual(dalsi[0].h[13], dni[0].h[13], 'hodiny ostali');
    // Iba pečať telefónu Northbound, nie zdieľaný odkaz; bez Durable Objects 503.
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, telefon, NOW));
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah.pristup, platiDo: po(60).getTime() });
    assert.equal((await historia(zdielana, 1)).status, 400);
    assert.equal((await handleHistoria(post('/historia', 'nie json'), env, NOW)).status, 400);
    assert.equal((await handleHistoria(post('/historia', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    assert.equal((await handleRequest(post('/historia', JSON.stringify({ pecat: telefon })), env, po(14 * 60))).status, 200);
});

test('učenie: Worker počíta model raz za deň a všetky telefóny účtu dostanú ten istý (/ucenie)', async () => {
    const { s, env, telefon } = await sBojlerom();
    const D = '2026-09-05';
    const VCERA = '2026-09-04';
    const ucenie = async (/** @type {string} */ pecat, /** @type {object} */ telo, /** @type {number} */ m) =>
        handleUcenie(post('/ucenie', JSON.stringify({ pecat, ...telo })), env, po(m));
    // Meranie založí objekt; potom prvý dopyt bez ničoho - predvolený model.
    await handlePv(pvRequest(telefon), env, po(0), s.impl);
    const prazdny = (await (await ucenie(telefon, {}, 1)).json()).ucenie;
    assert.deepEqual(prazdny, naucene({ dni: [], snimky: [], behy: [], today: D, od: null }));
    const { u } = /** @type {any} */ ([...env.UCTY.objekty.values()][0]);
    const plant = [...u.m.keys()].find((/** @type {string} */ k) => k.startsWith('m:')).slice(2);
    assert.equal(u.m.get(`um:${plant}`).d, D, 'model uložený na dnešok');
    // Telefón pri prechode pošle svoje snímky, behy a od kedy sa učí; dnešný beh do /ucenie nepatrí.
    const hod = (/** @type {number | null} */ x) => Array.from({ length: 24 }, () => x);
    const snimka = (/** @type {string} */ d, /** @type {number} */ k) => ({ d, m: 360, k: hod(k), c: hod(10), t: 12 });
    const behVcera = { id: 'pracka', d: VCERA, m: 600, k: 720 };
    const r1 = await ucenie(
        telefon,
        { snimky: [snimka(VCERA, 1), snimka(D, 1)], behy: [behVcera, { id: 'pracka', d: D, m: 600, k: 720 }], od: '2026-08-01' },
        2,
    );
    assert.equal(r1.status, 200);
    const m1 = (await r1.json()).ucenie;
    assert.equal(m1.od, '2026-08-01');
    assert.deepEqual(
        u.m.get(`hs:${plant}`).map((/** @type {any} */ x) => x.d),
        [VCERA, D],
    );
    assert.deepEqual(u.m.get(`bz:${plant}`), [behVcera]);
    // Druhý telefón (iná pečať toho istého účtu) so svojou snímkou včerajška: platí prvá, model je ten istý.
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, telefon, NOW));
    const druhy = await zapecat(key, { sposob: 'huawei-northbound', pristup: { ...obsah.pristup, tokenAt: 0 } });
    const m2 = (await (await ucenie(druhy, { snimky: [snimka(VCERA, 3)], od: '2026-07-01' }, 3)).json()).ucenie;
    assert.deepEqual(m2, m1);
    assert.equal(u.m.get(`hs:${plant}`)[0].k[0], 1, 'snímku včerajška nič neprepíše');
    // V ten istý deň sa model len prečíta - zmena histórie bez nového dňa ho neprepočíta.
    const ulozeny = u.m.get(`um:${plant}`);
    u.m.set(`hd:${plant}`, [{ d: VCERA, h: hod(null), b: { wh: 3000, hotovo: true } }]);
    assert.deepEqual((await (await ucenie(telefon, {}, 4)).json()).ucenie, m1);
    assert.equal(u.m.get(`um:${plant}`), ulozeny);
    // „Začať odznova“ z hociktorého telefónu: celá domácnosť sa učí od dneška.
    const m3 = (await (await ucenie(druhy, { odznova: true }, 5)).json()).ucenie;
    assert.equal(m3.od, D);
    assert.equal((await (await ucenie(telefon, { od: '2026-08-01' }, 6)).json()).ucenie.od, D, 'staršie od z prechodu nič nevráti');
    // Iba pečať telefónu Northbound, nie zdieľaný odkaz; bez Durable Objects 503.
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah.pristup, platiDo: po(60).getTime() });
    assert.equal((await ucenie(zdielana, {}, 7)).status, 400);
    assert.equal((await handleUcenie(post('/ucenie', JSON.stringify({ pecat: telefon })), ENV, NOW)).status, 503);
    assert.equal((await handleRequest(post('/ucenie', JSON.stringify({ pecat: telefon })), env, po(8))).status, 200);
});

test('učenie: potreba bojlera z energie dní zo zásuvky (hd:), dnešný model spred nej sa prepočíta hneď', async () => {
    const { s, env, telefon } = await sBojlerom();
    const ucenie = async (/** @type {number} */ m) =>
        (await (await handleUcenie(post('/ucenie', JSON.stringify({ pecat: telefon })), env, po(m))).json()).ucenie;
    await handlePv(pvRequest(telefon), env, po(0), s.impl);
    assert.equal((await ucenie(1)).bojler.vsetky, null, 'bez dní zásuvky nič');
    const { u } = /** @type {any} */ ([...env.UCTY.objekty.values()][0]);
    const plant = [...u.m.keys()].find((/** @type {string} */ k) => k.startsWith('m:')).slice(2);
    const dni = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04'].map((d, i) => ({
        d,
        h: Array(24).fill(null),
        b: { wh: 7000 + i * 1000, hotovo: false },
    }));
    u.m.set(`hd:${plant}`, dni);
    // Model uložený dnes ešte s odhadom z M2 (`m2`, bez `zas`) neplatí.
    u.m.set(`um:${plant}`, { d: '2026-09-05', model: u.m.get(`um:${plant}`).model, m2: true });
    assert.equal((await ucenie(2)).bojler.vsetky, 8500);
    assert.equal(u.m.get(`um:${plant}`).zas, true);
});

test('učenie: zmena histórie staršieho dňa zahodí model, prepočíta sa pri ďalšom dopyte', async () => {
    const { s, env, telefon, zasuvka } = await sBojlerom();
    const ucenie = async (/** @type {number} */ m) => handleUcenie(post('/ucenie', JSON.stringify({ pecat: telefon })), env, po(m));
    await handlePv(pvRequest(telefon), env, po(0), s.impl);
    await ucenie(1);
    const { u } = /** @type {any} */ ([...env.UCTY.objekty.values()][0]);
    const plant = [...u.m.keys()].find((/** @type {string} */ k) => k.startsWith('m:')).slice(2);
    // Hodina dneška sa uzavrie: model ostáva.
    await handlePv(pvRequest(telefon), env, po(61), s.impl);
    assert.ok(u.m.get(`um:${plant}`));
    // Deň bojlera sa skončí (prvý dopyt zásuvky na druhý deň): model zmizne.
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: true, w: 2000, e: 100 }), env, po(62));
    await handleBojler(bojlerReq({ pecat: zasuvka, rele: false, w: 0, e: 900 }), env, po(13 * 60));
    assert.equal(u.m.get(`um:${plant}`), null);
    assert.equal((await (await ucenie(13 * 60 + 1)).json()).ucenie.bojler.vsetky, null);
    assert.equal(u.m.get(`um:${plant}`).d, '2026-09-06');
    // Beh staršieho dňa cez /bezi zahodí model tiež; dnešný nie.
    const bezi = (/** @type {string} */ d, /** @type {number} */ m) =>
        handleBezi(
            post(
                '/bezi',
                JSON.stringify({
                    pecat: telefon,
                    d: '2026-09-06',
                    zmeny: [{ id: 'pracka', d, behy: [{ id: 'pracka', d, m: 600, k: 700 }] }],
                }),
            ),
            env,
            po(m),
        );
    await bezi('2026-09-06', 13 * 60 + 2);
    assert.ok(u.m.get(`um:${plant}`));
    await bezi('2026-09-05', 13 * 60 + 3);
    assert.equal(u.m.get(`um:${plant}`), null);
});

test('jedno zariadenie: bojler riadi prvá zásuvka s ID, iné a bez merania príkonu dostanú 409', async () => {
    const { env, zasuvka } = await sBojlerom({ sietW: () => 2500 });
    const hlas = (/** @type {object} */ telo, /** @type {number} */ min) =>
        handleBojler(bojlerReq({ pecat: zasuvka, rele: false, e: 100, ...telo }), env, po(min));
    // Shelly 1 Gen3 s teplomerom príkon nemeria: nič nezapíše, ani bez ID.
    assert.equal((await hlas({ id: 'shelly1g3-aa' }, 1)).status, 409);
    assert.equal((await hlas({}, 1)).status, 409);
    // Starý skript bez ID prejde, kým nie je nič pripnuté.
    assert.equal((await hlas({ w: 0 }, 2)).status, 200);
    assert.equal((await hlas({ id: 'plugmg3-a', w: 0 }, 3)).status, 200, 'prvá s ID sa pripne');
    assert.equal((await hlas({ id: 'plugmg3-b', w: 0 }, 4)).status, 409, 'druhá zásuvka nie');
    assert.equal((await hlas({ w: 0 }, 4)).status, 409, 'ani starý skript bez ID');
    const r = await hlas({ id: 'plugmg3-a', w: 0 }, 5);
    assert.deepEqual([r.status, (await r.json()).rucne], [200, false]);
    // Pripnutá mlčí BOJLER.riadenyHod hodín: nahradí ju iná.
    assert.equal((await hlas({ id: 'plugmg3-b', w: 0 }, 5 + BOJLER.riadenyHod * 60)).status, 200);
    assert.equal((await hlas({ id: 'plugmg3-a', w: 0 }, 6 + BOJLER.riadenyHod * 60)).status, 409);
});

test('spoločné behy: telefón zapíše „Už beží“, druhý telefón ho dostane cez /bezi, staršie dni zmiznú', async () => {
    // Počty behov za 14 dní (`dni`) overuje test zásuvky spotrebiča, tu len behy a zásuvky.
    const bez = (/** @type {any} */ o) => ({ bezi: o.bezi, zasuvky: o.zasuvky });
    const { env, telefon } = await sBojlerom();
    const D = '2026-09-05';
    const bezi = async (/** @type {object} */ telo) => handleBezi(post('/bezi', JSON.stringify({ pecat: telefon, ...telo })), env, po(1));
    assert.deepEqual(bez(await (await bezi({ d: D })).json()), { bezi: [], zasuvky: {} }, 'zatiaľ nič');
    const beh = { id: 'pracka', d: D, m: 600, k: 720 };
    const vcera = { id: 'umyvacka', d: '2026-09-04', m: 600, k: 720 };
    assert.deepEqual(bez(await (await bezi({ d: '2026-09-04', zmeny: [{ id: 'umyvacka', d: '2026-09-04', behy: [vcera] }] })).json()), {
        bezi: [vcera],
        zasuvky: {},
    });
    assert.deepEqual(
        bez(await (await bezi({ d: D, zmeny: [{ id: 'pracka', d: D, behy: [beh] }] })).json()),
        { bezi: [beh], zasuvky: {} },
        'telefón dostane len dnešok',
    );
    // Objekt drží behy HISTORIA.dni dní pre učenie Plánu dňa (docs/navrhy/ucenie-vo-workeri.html).
    const { u } = /** @type {any} */ ([...env.UCTY.objekty.values()][0]);
    const bz = [...u.m.keys()].find((/** @type {string} */ k) => k.startsWith('bz:'));
    assert.deepEqual(u.m.get(bz), [vcera, beh]);
    // Druhý telefón (iná pečať toho istého účtu) len číta.
    const key = /** @type {Promise<CryptoKey>} */ (pecatKey(ENV.PECAT_KLUC));
    const obsah = /** @type {any} */ (await otvor(key, telefon, NOW));
    const druhy = await zapecat(key, { sposob: 'huawei-northbound', pristup: { ...obsah.pristup, tokenAt: 0 } });
    const r = await handleRequest(post('/bezi', JSON.stringify({ pecat: druhy, d: D })), env, po(2));
    assert.deepEqual(bez(await r.json()), { bezi: [beh], zasuvky: {} });
    // „Nebeží“ z druhého telefónu.
    await handleBezi(post('/bezi', JSON.stringify({ pecat: druhy, d: D, zmeny: [{ id: 'pracka', d: D, behy: [] }] })), env, po(3));
    assert.deepEqual(bez(await (await bezi({ d: D })).json()), { bezi: [], zasuvky: {} });
    // Bez dňa, so zdieľaným odkazom či bez Durable Objects nie.
    assert.equal((await bezi({ d: '5. 9.' })).status, 400);
    const zdielana = await zapecat(key, { sposob: 'huawei-northbound', pristup: obsah.pristup, platiDo: po(60).getTime() });
    assert.equal((await handleBezi(post('/bezi', JSON.stringify({ pecat: zdielana, d: D })), env, po(1))).status, 400);
    assert.equal((await handleBezi(post('/bezi', JSON.stringify({ pecat: telefon, d: D })), ENV, NOW)).status, 503);
});

// ---- Svetlo Shelly (docs/navrhy/svetlo-shelly.html) ----------------------------------------

/** Spojenie so žiarovkou v pamäti: čo jej objekt poslal. */
function spojenie() {
    /** @type {any[]} */ const poslane = [];
    return { poslane, readyState: 1, send: (/** @type {string} */ d) => void poslane.push(JSON.parse(d)), close() {} };
}

/** Menný priestor objektov svetla; `spojenia` sú otvorené WebSockety objektu (pripojenie WebSocketPair Node nevie). */
function svetla() {
    /** @type {ReturnType<typeof spojenie>[]} */ const spojenia = [];
    const u = uloziste();
    const o = new Svetlo({ storage: u, acceptWebSocket() {}, getWebSockets: () => spojenia });
    /** @type {string[]} */ const mena = [];
    return {
        o,
        u,
        spojenia,
        mena,
        idFromName: (/** @type {string} */ n) => (mena.push(n), n),
        get: () => ({ fetch: (/** @type {any} */ url, /** @type {RequestInit} */ init) => o.fetch(new Request(url, init)) }),
    };
}

const STAV_ZIAROVKY = {
    src: 'shellycolorblbg3-abc',
    method: 'NotifyFullStatus',
    params: { ts: 1, 'rgbcct:0': { id: 0, mode: 'rgb', output: true, brightness: 80, rgb: [255, 9, 0], ct: 2700, apower: 2.9 } },
};

test('svetlo: žiarovka hlási stav cez WebSocket, appka mení farbu, zhasnuté svetlo nezapína', async () => {
    const { env, telefon } = await sBojlerom();
    const sv = svetla();
    const envS = { ...env, SVETLA: sv };
    const stav = async () => await (await handleSvetloStav(post('/svetlo-stav', JSON.stringify({ pecat: telefon })), envS, po(1))).json();
    const prvy = await stav();
    assert.equal(prvy.svetlo, null, 'kým sa žiarovka nepripojila');
    assert.match(prvy.adresa, /^wss:\/\/w\.test\/svetlo-ws\?k=v1\./);
    assert.deepEqual(sv.mena, ['eu5.fusionsolar.huawei.com|api-dvorany'], 'objekt toho istého účtu ako UcetHuawei');
    // Kľúč v adrese nesie len server a meno, nie heslo.
    const kluc = new URL(prvy.adresa).searchParams.get('k') ?? '';
    assert.deepEqual((await otvor(pecatKey(ENV.PECAT_KLUC), kluc, NOW))?.pristup, {
        server: 'eu5.fusionsolar.huawei.com',
        meno: 'api-dvorany',
    });

    const ws = spojenie();
    sv.spojenia.push(ws);
    await sv.o.webSocketMessage(ws, JSON.stringify(STAV_ZIAROVKY));
    await sv.o.webSocketMessage(
        ws,
        JSON.stringify({ src: 'shellycolorblbg3-abc', method: 'NotifyStatus', params: { 'rgbcct:0': { brightness: 60 } } }),
    );
    await sv.o.webSocketMessage(ws, 'nezmysel');
    await sv.o.webSocketMessage(ws, new ArrayBuffer(2));
    const s = (await stav()).svetlo;
    assert.deepEqual(
        { ...s, at: 0 },
        { at: 0, id: 'shellycolorblbg3-abc', output: true, mode: 'rgb', rgb: [255, 9, 0], ct: 2700, jas: 60, w: 2.9, spojene: true },
    );

    const nastav = async (/** @type {unknown} */ prikaz) =>
        await (await handleSvetlo(post('/svetlo', JSON.stringify({ pecat: telefon, prikaz })), envS, po(2))).json();
    const r = await nastav({ mode: 'cct', ct: 4000, jas: 0 });
    assert.equal(r.ok, true);
    assert.deepEqual(
        ws.poslane.at(-1),
        {
            id: 1,
            src: 'ray-mon',
            method: 'RGBCCT.Set',
            params: { id: 0, mode: 'cct', ct: 4000, brightness: 1, transition_duration: 0.5 },
        },
        'bez on, jas aspoň 1 %',
    );
    assert.equal(r.svetlo.mode, 'cct');
    assert.equal(r.svetlo.spojene, true);
    assert.equal((await nastav({ mode: 'rgb', rgb: [0, 0, 255], jas: 50 })).ok, true);
    assert.equal((await nastav({ mode: 'cct', ct: 9000, jas: 50 })).ok, false, 'mimo rozsahu žiarovky');

    // Zhasnuté vypínačom či v appke Shelly: nič sa nepošle.
    await sv.o.webSocketMessage(ws, JSON.stringify({ method: 'NotifyStatus', params: { 'rgbcct:0': { output: false } } }));
    const pocet = ws.poslane.length;
    assert.equal((await nastav({ mode: 'rgb', rgb: [0, 255, 0], jas: 50 })).ok, false);
    assert.equal(ws.poslane.length, pocet);
    // Bez spojenia tiež nie a stav povie, že spojená nie je.
    ws.readyState = 3;
    assert.equal((await stav()).svetlo.spojene, false);
    sv.o.webSocketClose(ws, 1006);

    // Zlé dopyty.
    assert.equal((await handleSvetlo(post('/svetlo', JSON.stringify({ pecat: telefon })), envS, po(3))).status, 400);
    assert.equal((await handleSvetloStav(post('/svetlo-stav', JSON.stringify({ pecat: 'x' })), envS, po(3))).status, 400);
    assert.equal((await handleSvetloStav(post('/svetlo-stav', JSON.stringify({ pecat: telefon })), env, po(3))).status, 503);
    assert.equal((await handleRequest(post('/svetlo-stav', JSON.stringify({ pecat: telefon })), envS, po(3))).status, 200);
});

test('svetlo: WebSocket žiarovky len s platným kľúčom svetla', async () => {
    const { env, telefon } = await sBojlerom();
    /** @type {Request[]} */ const prislo = [];
    const SVETLA = {
        idFromName: (/** @type {string} */ n) => n,
        get: () => ({ fetch: async (/** @type {any} */ r) => (prislo.push(r), new Response('ok')) }),
    };
    const envS = { ...env, SVETLA };
    const { adresa } = await (
        await handleSvetloStav(post('/svetlo-stav', JSON.stringify({ pecat: telefon })), { ...envS, SVETLA: svetla() }, po(1))
    ).json();
    const ws = (/** @type {string} */ url, upgrade = 'websocket') => new Request(url.replace(/^ws/, 'http'), { headers: { upgrade } });
    assert.equal((await handleRequest(ws(adresa), envS, po(1))).status, 200);
    assert.equal(new URL(prislo[0].url).pathname, '/ws');
    assert.equal((await handleRequest(ws(adresa, 'h2c'), envS, po(1))).status, 426);
    assert.equal((await handleRequest(ws('https://w.test/svetlo-ws?k=v1.zle'), envS, po(1))).status, 403);
    // Pečať telefónu nie je kľúč svetla.
    assert.equal((await handleRequest(ws(`https://w.test/svetlo-ws?k=${telefon}`), envS, po(1))).status, 403);
    assert.equal((await handleRequest(ws(adresa), env, po(1))).status, 503);
});

// ---- Teplomer v izbe Shelly H&T Gen3 (docs/navrhy/teplomer-doma.html, C1) ----------------------------------------

/** Menný priestor objektov teplomera v pamäti. */
function izby() {
    const u = uloziste();
    const o = new Izba({ storage: u, acceptWebSocket() {}, getWebSockets: () => [] });
    return {
        o,
        idFromName: (/** @type {string} */ n) => n,
        get: () => ({ fetch: (/** @type {any} */ url, /** @type {RequestInit} */ init) => o.fetch(new Request(url, init)) }),
    };
}

/** Stav teplomera po prebudení (tvar podľa API Gen2: temperature:0, humidity:0, devicepower:0). */
const STAV_TEPLOMERA = {
    src: 'shellyhtg3-abc',
    method: 'NotifyFullStatus',
    params: {
        ts: 1,
        'temperature:0': { id: 0, tC: 21.43, tF: 70.6 },
        'humidity:0': { id: 0, rh: 47.6 },
        'devicepower:0': { id: 0, battery: { V: 5.9, percent: 87 }, external: { present: false } },
    },
};

test('izba: teplomer pošle stav cez WebSocket, appka dostane meranie, body a adresu', async () => {
    const { env, telefon } = await sBojlerom();
    const iz = izby();
    const envI = { ...env, IZBY: iz };
    const stav = async () => await (await handleIzbaStav(post('/izba-stav', JSON.stringify({ pecat: telefon })), envI, po(1))).json();
    const prvy = await stav();
    assert.equal(prvy.izba, null, 'kým sa teplomer nepripojil');
    assert.match(prvy.adresa, /^wss:\/\/w\.test\/izba-ws\?k=v1\./);
    const ws = spojenie();
    await iz.o.webSocketMessage(ws, JSON.stringify(STAV_TEPLOMERA));
    await iz.o.webSocketMessage(ws, JSON.stringify({ method: 'NotifyStatus', params: { 'humidity:0': { rh: 51 } } }));
    await iz.o.webSocketMessage(ws, JSON.stringify({ method: 'NotifyEvent', params: { events: [] } }));
    await iz.o.webSocketMessage(ws, 'nezmysel');
    await iz.o.webSocketMessage(ws, new ArrayBuffer(2));
    const s = (await stav()).izba;
    assert.deepEqual({ ...s, at: 0, body: s.body.length }, { at: 0, id: 'shellyhtg3-abc', t: 21.4, rh: 51, bat: 87, usb: false, body: 1 });
    assert.deepEqual(s.body[0].slice(1), [21.4, 51], 'dve správy hneď po sebe sú jeden bod');
    iz.o.webSocketClose(ws, 1005);
    // Kľúč teplomera nie je kľúč svetla a naopak.
    const kluc = new URL(prvy.adresa).searchParams.get('k') ?? '';
    const ws2 = (/** @type {string} */ url) => new Request(url, { headers: { upgrade: 'websocket' } });
    assert.equal((await handleRequest(ws2(`https://w.test/svetlo-ws?k=${kluc}`), { ...envI, SVETLA: svetla() }, po(1))).status, 403);
    /** @type {Request[]} */ const prislo = [];
    const IZBY = {
        idFromName: (/** @type {string} */ n) => n,
        get: () => ({ fetch: async (/** @type {any} */ r) => (prislo.push(r), new Response('ok')) }),
    };
    assert.equal((await handleRequest(ws2(`https://w.test/izba-ws?k=${kluc}`), { ...env, IZBY }, po(1))).status, 200);
    assert.equal(new URL(prislo[0].url).pathname, '/ws');
    assert.equal((await handleRequest(ws2(`https://w.test/izba-ws?k=${kluc}`), env, po(1))).status, 503);
    assert.equal((await handleIzbaStav(post('/izba-stav', JSON.stringify({ pecat: telefon })), env, po(1))).status, 503);
    assert.equal((await handleRequest(post('/izba-stav', JSON.stringify({ pecat: telefon })), envI, po(1))).status, 200);
});

test('teplomer vonku: skript hlási kľúčom bez hesla, tlačidlo spáruje, appka dostane meranie, body a dni', async () => {
    const { env, telefon, zasuvka } = await sBojlerom();
    const stav = async (/** @type {number} */ min) =>
        await (await handleVonkuStav(post('/vonku-stav', JSON.stringify({ pecat: telefon })), env, po(min))).json();
    const prvy = await stav(0);
    assert.equal(prvy.vonku, null, 'kým sa skript neozval');
    const kluc = await otvor(pecatKey(env.PECAT_KLUC), prvy.kluc, NOW);
    assert.deepEqual([kluc?.sposob, Object.keys(kluc?.pristup ?? {}).sort()], ['vonku', ['meno', 'plant', 'server']], 'bez hesla');
    const hlas = (/** @type {number} */ min, /** @type {object} */ n, /** @type {object} */ navyse = {}) =>
        handleVonku(
            post(
                '/vonku',
                JSON.stringify({
                    pecat: prvy.kluc,
                    id: 'shelly1g3-a',
                    m: 'Garáž',
                    bt: true,
                    x: false,
                    n: [{ a: '7c:c6:b6:00:00:01', t: -3.4, h: 82, b: 100, r: -70, k: false, s: 0, ...n }],
                    ...navyse,
                }),
            ),
            env,
            po(min),
        );
    assert.equal((await hlas(1, {})).status, 200);
    assert.deepEqual([(await stav(1)).vonku.par, (await stav(1)).vonku.gw[0].meno], [false, 'Garáž']);
    // Bez mena v Shelly typ, nikdy systémové ID.
    assert.equal((await hlas(1, {}, { m: '' })).status, 200);
    assert.equal((await stav(1)).vonku.gw[0].meno, 'Shelly 1 Gen3');
    assert.equal((await hlas(2, { k: true })).status, 200);
    assert.equal((await hlas(3, { t: -3 })).status, 200);
    const s = (await stav(3)).vonku;
    assert.deepEqual([s.par, s.t, s.rh, s.bat, s.body.length, s.dni], [true, -3, 82, 100, 1, []]);
    // Prvé meranie ďalšieho dňa uzavrie včerajšok.
    assert.equal((await hlas(24 * 60, { t: 1 })).status, 200);
    const zajtra = (await stav(24 * 60)).vonku;
    assert.deepEqual([zajtra.dni.length, zajtra.dni[0].lo, zajtra.dni[0].hi, zajtra.body.length], [1, -3.4, -3.4, 1]);
    // Uzavretý deň po hodinách ide s históriou - na porovnanie čidla klímy a teplomera (docs/navrhy/teplomer-namiesto-klimy.html).
    const h = await (await handleHistoria(post('/historia', JSON.stringify({ pecat: telefon })), env, po(24 * 60))).json();
    assert.deepEqual([h.vonku.length, h.vonku[0].t[13], h.vonku[0].rh[13], h.klima], [1, -3.4, 82, []]);
    // Kľúč skriptu neotvorí nič iné a pečať telefónu či zásuvky nehlási.
    assert.equal((await handleVonkuStav(post('/vonku-stav', JSON.stringify({ pecat: prvy.kluc })), env, po(4))).status, 400);
    assert.equal((await hlas(4, {}, { pecat: telefon })).status, 400);
    assert.equal((await hlas(4, {}, { pecat: zasuvka })).status, 400);
    assert.equal((await hlas(4, {}, { pecat: 5 })).status, 400);
    assert.equal((await hlas(4, {}, { id: '' })).status, 400);
    assert.equal((await handleVonku(post('/vonku', '{'), env, po(4))).status, 400);
    assert.equal((await handleVonku(post('/vonku', '{}'), ENV, po(4))).status, 503);
    assert.equal((await handleRequest(post('/vonku', JSON.stringify({ pecat: prvy.kluc, id: 'x' })), env, po(5))).status, 200);
    assert.equal((await handleRequest(post('/vonku-stav', JSON.stringify({ pecat: telefon })), env, po(5))).status, 200);
});
