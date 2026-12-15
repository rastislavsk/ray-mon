import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    WORKER_PRIPOJ_URL,
    WORKER_PV_URL,
    WORKER_TRASY_URL,
    WORKER_IZBA_STAV_URL,
    WORKER_VONKU_STAV_URL,
    WORKER_ZASUVKY_URL,
    geocodeUrl,
    openMeteoUrl,
    PLANT,
    SITE,
    TYPICAL_PLANT,
    WEATHER_CACHE_MS,
} from '../shared/config.js';
import { izbaZWorkera, vonkuZWorkera, loadData, pripojZdroj, searchPlaces, stiahniTrasy, vlastneZasuvky } from '../web/data.js';
import { FIXED_NOW, fakeFetch, fixture, fixtureData } from './helpers.js';

/** Iná elektráreň než Dvorany - na overenie, že sa sťahuje pre ňu. */
const OTHER_SITE = { name: 'Sevilla', lat: 37.39, lon: -5.98, elevationM: 10, timezone: 'Europe/Madrid' };

const weatherJson = fixture('open-meteo.json');
const { pv } = fixtureData();

test('bez merania: Worker sa ani nevolá, predpoveď je počítaná v prehliadači', async () => {
    const f = fakeFetch({ [openMeteoUrl(SITE)]: weatherJson });
    const r = await loadData({ site: SITE, plant: PLANT, zdroj: null }, FIXED_NOW, f.impl);
    assert.deepEqual(f.calls, [openMeteoUrl(SITE)]);
    assert.equal(r.pv, null);
    assert.equal(r.pvFailed, false, 'bez pripojenia meranie nie je, ale nezlyhalo');
    assert.deepEqual(r.forecast, fixtureData().forecast);
});

test('iná lokalita: predpoveď je pre jej zostavu', async () => {
    const later = new Date(FIXED_NOW.getTime() + 2 * WEATHER_CACHE_MS);
    const f = fakeFetch({ [openMeteoUrl(OTHER_SITE)]: weatherJson });
    const r = await loadData({ site: OTHER_SITE, plant: TYPICAL_PLANT, zdroj: null }, later, f.impl);
    assert.deepEqual(f.calls, [openMeteoUrl(OTHER_SITE)]);
    assert.equal(r.pv, null);
    assert.ok(r.forecast && r.forecast.days.length === 7);
    assert.notDeepEqual(r.forecast, fixtureData().forecast);
});

test('počasie sa drží v pamäti; pri výpadku ostáva staré, pri zlých dátach predpoveď nie je', async () => {
    const t0 = new Date(FIXED_NOW.getTime() + 10 * WEATHER_CACHE_MS);
    const settings = { site: SITE, plant: PLANT, zdroj: null };
    const first = fakeFetch({ [openMeteoUrl(SITE)]: weatherJson });
    await loadData(settings, t0, first.impl);
    const again = fakeFetch({});
    const cached = await loadData(settings, new Date(t0.getTime() + 60_000), again.impl);
    assert.ok(!again.calls.includes(openMeteoUrl(SITE)), 'do hodiny sa počasie nesťahuje znova');
    assert.ok(cached.forecast);
    // Po vypršaní sa skúsi znova; výpadok nechá staré počasie.
    const down = fakeFetch({});
    const stale = await loadData(settings, new Date(t0.getTime() + 2 * WEATHER_CACHE_MS), down.impl);
    assert.ok(down.calls.includes(openMeteoUrl(SITE)));
    assert.ok(stale.forecast);
    // Nezmyselná odpoveď: predpoveď nie je, appka nespadne.
    const broken = fakeFetch({ [openMeteoUrl(OTHER_SITE)]: { hourly: { time: 'x' } } });
    const r = await loadData(
        { site: OTHER_SITE, plant: TYPICAL_PLANT, zdroj: null },
        new Date(t0.getTime() + 5 * WEATHER_CACHE_MS),
        broken.impl,
    );
    assert.equal(r.forecast, null);
});

test('searchPlaces vráti lokality, pri chybe hádže', async () => {
    const hit = {
        results: [
            { name: 'Nitra', latitude: 48.31, longitude: 18.09, elevation: 150, timezone: 'Europe/Bratislava', country: 'Slovensko' },
        ],
    };
    const ok = fakeFetch({ [geocodeUrl('Nitra')]: hit });
    const results = await searchPlaces('Nitra', ok.impl);
    assert.equal(results.length, 1);
    assert.equal(results[0].site.name, 'Nitra');
    await assert.rejects(searchPlaces('Nitra', fakeFetch({}).impl));
});

test('pripojené meranie: zapečatený prístup ide Workeru v tele POST, nová pečať sa vráti', async () => {
    const zdroj = { sposob: 'huawei-kiosk', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', nazov: 'Dvorany' };
    const kiosk = 'https://region01eu5.fusionsolar.huawei.com/pvmswebsite/nologin/assets/build/index.html#/kiosk?kk=Abc123xyz';
    const nova = 'v1.NovaPecatOdWorkera0123456789';
    /** @type {Array<{ url: string, init: any }>} */ const calls = [];
    const impl = /** @type {typeof fetch} */ (
        /** @type {unknown} */ (
            async (/** @type {string} */ url, /** @type {any} */ init) => {
                calls.push({ url, init });
                if (url === WORKER_PV_URL) return { ok: true, status: 200, json: async () => ({ pv, pecat: nova }) };
                return { ok: true, status: 200, json: async () => weatherJson };
            }
        )
    );
    const r = await loadData({ site: OTHER_SITE, plant: TYPICAL_PLANT, zdroj }, FIXED_NOW, impl);
    assert.deepEqual(r.pv, pv);
    assert.equal(r.pecat, nova);
    const post = calls.find((c) => c.url === WORKER_PV_URL);
    assert.ok(post);
    assert.equal(post.init.method, 'POST');
    assert.equal(post.init.body, zdroj.pecat);
    // Nastavenie spred zapečatenia: holý odkaz na kiosk ide tou istou cestou.
    calls.length = 0;
    await loadData({ site: OTHER_SITE, plant: TYPICAL_PLANT, zdroj: { ...zdroj, pecat: kiosk } }, FIXED_NOW, impl);
    assert.equal(calls.find((c) => c.url === WORKER_PV_URL)?.init.body, kiosk);
    assert.ok(!calls.some((c) => c.url.includes('Abc123xyz')), 'odkaz nie je v žiadnej adrese');
    // Každá požiadavka má časový limit - zaseknuté spojenie nesmie čakať donekonečna.
    assert.ok(
        calls.every((c) => c.init.signal instanceof AbortSignal),
        'požiadavka bez časového limitu',
    );
    assert.equal(r.pvFailed, false);

    const down = fakeFetch({ [openMeteoUrl(OTHER_SITE)]: weatherJson });
    const failed = await loadData({ site: OTHER_SITE, plant: TYPICAL_PLANT, zdroj }, FIXED_NOW, down.impl);
    assert.equal(failed.pv, null);
    assert.equal(failed.pecat, null);
    assert.equal(failed.pvFailed, true, 'výpadok merania sa odlíši od chýbajúceho merania');
    assert.ok(failed.forecast, 'výpadok merania predpoveď nezhodí');
});

test('meranie vráti nezmysel: meranie nie je, predpoveď áno; nezmyselná pečať sa zahodí', async () => {
    const zdroj = { sposob: 'huawei-kiosk', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', nazov: 'Dvorany' };
    const f = fakeFetch({ [WORKER_PV_URL]: { pv: { nezmysel: 1 } }, [openMeteoUrl(SITE)]: weatherJson });
    const r = await loadData({ site: SITE, plant: PLANT, zdroj }, FIXED_NOW, f.impl);
    assert.equal(r.pv, null);
    assert.ok(r.forecast);
    const g = fakeFetch({ [WORKER_PV_URL]: { pv, pecat: 'https://example.com' }, [openMeteoUrl(SITE)]: weatherJson });
    assert.equal((await loadData({ site: SITE, plant: PLANT, zdroj }, FIXED_NOW, g.impl)).pecat, null);
});

test('pripojZdroj: údaje idú Workeru v tele, odpoveď sa preverí, chyby majú druh', async () => {
    /** @param {number} status @param {unknown} body */
    const worker = (status, body) => {
        /** @type {any[]} */ const calls = [];
        const impl = /** @type {typeof fetch} */ (
            /** @type {unknown} */ (
                async (/** @type {string} */ url, /** @type {any} */ init) => {
                    calls.push({ url, init });
                    return { ok: status < 300, status, json: async () => body };
                }
            )
        );
        return { impl, calls };
    };
    const st = { nazov: 'Dvorany', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', pv };
    const ok = worker(200, { stanice: [st, { nazov: 1, pecat: 'zla' }, { nazov: 'Bez merania', pecat: st.pecat, pv: { x: 1 } }] });
    const r = await pripojZdroj('huawei-kiosk', { odkaz: 'https://k' }, ok.impl);
    assert.deepEqual(r, { stanice: [st, { nazov: 'Bez merania', pecat: st.pecat, pv: null }] });
    assert.equal(ok.calls[0].url, WORKER_PRIPOJ_URL);
    assert.equal(ok.calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(ok.calls[0].init.body), { sposob: 'huawei-kiosk', udaje: { odkaz: 'https://k' } });
    assert.deepEqual(await pripojZdroj('x', {}, worker(400, { chyba: 'udaje' }).impl), { chyba: 'udaje', kod: '' });
    assert.deepEqual(await pripojZdroj('x', {}, worker(502, { chyba: 'vyrobca' }).impl), { chyba: 'vyrobca', kod: '' });
    assert.deepEqual(await pripojZdroj('x', {}, worker(503, { chyba: 'server' }).impl), { chyba: 'server', kod: '' });
    // Kód chyby od výrobcu prejde, len ak má očakávaný tvar.
    assert.deepEqual(await pripojZdroj('x', {}, worker(400, { chyba: 'udaje', kod: 'prihlasenie:20400' }).impl), {
        chyba: 'udaje',
        kod: 'prihlasenie:20400',
    });
    assert.deepEqual(await pripojZdroj('x', {}, worker(400, { chyba: 'udaje', kod: '<script>' }).impl), { chyba: 'udaje', kod: '' });
    const padne = /** @type {typeof fetch} */ (/** @type {unknown} */ (async () => Promise.reject(new TypeError('siet'))));
    assert.deepEqual(await pripojZdroj('x', {}, padne), { chyba: 'server' });
    // Obnova prístupu: stará pečať ide s údajmi; dátum platnosti prejde, len keď je to čas.
    const obnova = worker(200, {
        stanice: [
            { ...st, platiDo: '2026-12-20T12:00:00.000Z' },
            { ...st, platiDo: 'zajtra' },
        ],
    });
    const ro = await pripojZdroj('deye-aplikacia', { heslo: 'h' }, obnova.impl, st.pecat);
    assert.deepEqual(JSON.parse(obnova.calls[0].init.body), { sposob: 'deye-aplikacia', udaje: { heslo: 'h' }, pecat: st.pecat });
    assert.deepEqual(ro, { stanice: [{ ...st, platiDo: '2026-12-20T12:00:00.000Z' }, st] });
});

test('výrobca prístup odmietol (400): odlíši sa od výpadku a nesie kód chyby', async () => {
    const zdroj = { sposob: 'huawei-northbound', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', nazov: 'Dvorany' };
    /** @param {number} status @param {unknown} body */
    const worker = (status, body) =>
        /** @type {typeof fetch} */ (
            /** @type {unknown} */ (
                async (/** @type {string} */ url) =>
                    url === WORKER_PV_URL
                        ? { ok: false, status, json: async () => body }
                        : { ok: true, status: 200, json: async () => weatherJson }
            )
        );
    const s = { site: SITE, plant: PLANT, zdroj };
    const odm = await loadData(s, FIXED_NOW, worker(400, { chyba: 'udaje', kod: 'meranie:20400' }));
    assert.deepEqual([odm.pv, odm.pvFailed, odm.odmietnute], [null, true, 'meranie:20400']);
    assert.ok(odm.forecast);
    assert.equal((await loadData(s, FIXED_NOW, worker(400, { chyba: 'udaje', kod: '<x>' }))).odmietnute, '', 'nezmyselný kód sa zahodí');
    assert.equal((await loadData(s, FIXED_NOW, worker(502, { chyba: 'vyrobca' }))).odmietnute, null, 'výpadok nie je odmietnutie');
    assert.equal((await loadData({ ...s, zdroj: null }, FIXED_NOW, worker(400, {}))).odmietnute, null);
});

test('stiahniTrasy: poloha zaokrúhlená, neznáme mestá vypadnú, výpadok je null', async () => {
    const f = fakeFetch({
        [WORKER_TRASY_URL]: {
            trasy: [
                { id: 'brno', km: 244 },
                { id: 'atlantida', km: 3 },
            ],
        },
    });
    assert.deepEqual(await stiahniTrasy({ ...SITE, lat: 48.4812, lon: 18.1249 }, f.impl), {
        lat: 48.48,
        lon: 18.12,
        trasy: [{ id: 'brno', km: 244 }],
    });
    assert.equal(await stiahniTrasy(SITE, fakeFetch({}).impl), null, 'Worker odpovedal chybou');
    assert.equal(await stiahniTrasy(SITE, fakeFetch({ [WORKER_TRASY_URL]: { trasy: 'x' } }).impl), null);
    const pada = /** @type {typeof fetch} */ (/** @type {unknown} */ (async () => Promise.reject(new Error('offline'))));
    assert.equal(await stiahniTrasy(SITE, pada), null, 'bez siete');
});

test('izbaZWorkera: meranie teplomera s bodmi a adresa; výpadok a zlá odpoveď sú null', async () => {
    const izba = { at: 1, id: 'shellyhtg3-abc', t: 21.4, rh: 48, bat: 87, usb: false, body: [[1, 21.4, 48]] };
    const ok = fakeFetch({ [WORKER_IZBA_STAV_URL]: { izba, adresa: 'wss://w.test/izba-ws?k=x' } });
    assert.deepEqual(await izbaZWorkera('v1.p', ok.impl), { izba, adresa: 'wss://w.test/izba-ws?k=x' });
    const nic = fakeFetch({ [WORKER_IZBA_STAV_URL]: { izba: null, adresa: 5 } });
    assert.deepEqual(await izbaZWorkera('v1.p', nic.impl), { izba: null, adresa: '' });
    assert.equal(await izbaZWorkera('v1.p', fakeFetch({ [WORKER_IZBA_STAV_URL]: { x: 1 } }).impl), null);
    assert.equal(await izbaZWorkera('v1.p', fakeFetch({}).impl), null);
    const hadze = /** @type {typeof fetch} */ (
        async () => {
            throw new Error('sieť');
        }
    );
    assert.equal(await izbaZWorkera('v1.p', hadze), null);
});

test('vlastneZasuvky: stav a zmena zoznamu od Workera, chyba zmeny (409), inak null', async () => {
    const z = { k: 'aaaa0001', n: 'Xbox', od: 0, at: null, w: 0, body: [], dnes: null, dni: [] };
    /** @type {any[]} */ const tela = [];
    /** @param {number} status @param {unknown} body */
    const f = (status, body) =>
        /** @type {typeof fetch} */ (
            /** @type {unknown} */ (
                async (/** @type {string} */ url, /** @type {RequestInit} */ init) => {
                    assert.equal(url, WORKER_ZASUVKY_URL);
                    tela.push(JSON.parse(String(init.body)));
                    return { ok: status === 200, status, json: async () => body };
                }
            )
        );
    assert.deepEqual(await vlastneZasuvky('p', null, f(200, { zasuvky: [z] })), { zasuvky: [z], chyba: null });
    assert.deepEqual(tela[0], { pecat: 'p' }, 'bez akcie len stav');
    const akcia = /** @type {const} */ ({ a: 'pridaj', n: 'Xbox' });
    assert.deepEqual(await vlastneZasuvky('p', akcia, f(409, { zasuvky: [z], chyba: 'meno' })), { zasuvky: [z], chyba: 'meno' });
    assert.deepEqual(tela[1], { pecat: 'p', akcia });
    assert.equal((await vlastneZasuvky('p', akcia, f(409, { zasuvky: [], chyba: 'iné' })))?.chyba, 'nie');
    assert.equal(await vlastneZasuvky('p', null, f(500, {})), null);
    assert.equal(await vlastneZasuvky('p', null, f(200, { zasuvky: 'x' })), null);
    assert.equal(await vlastneZasuvky('p', null, f(200, null)), null);
    const pada = /** @type {typeof fetch} */ (/** @type {unknown} */ (async () => Promise.reject(new Error('sieť'))));
    assert.equal(await vlastneZasuvky('p', null, pada), null);
});

test('teplomer vonku z Workera: stav a kľúč do skriptu, zlá odpoveď null', async () => {
    const vonku = { par: true, at: 1, t: -3.4, rh: 82, bat: 100, gw: [], body: [], dni: [] };
    const ok = fakeFetch({ [WORKER_VONKU_STAV_URL]: { vonku, kluc: 'v1.k' } });
    assert.deepEqual(await vonkuZWorkera('v1.p', ok.impl), { vonku, kluc: 'v1.k' });
    assert.deepEqual(await vonkuZWorkera('v1.p', fakeFetch({ [WORKER_VONKU_STAV_URL]: { vonku: null } }).impl), { vonku: null, kluc: '' });
    assert.equal(await vonkuZWorkera('v1.p', fakeFetch({ [WORKER_VONKU_STAV_URL]: { x: 1 } }).impl), null);
    assert.equal(await vonkuZWorkera('v1.p', fakeFetch({ [WORKER_VONKU_STAV_URL]: null }).impl), null);
});
