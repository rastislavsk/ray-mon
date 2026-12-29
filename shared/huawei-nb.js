import { KIOSK, PASMO, PRISTUP } from './config.js';
import { krivkaZBodov } from './krivka.js';
import { isObj, objs, textOf } from './valid.js';
import { VyrobcaChyba } from './vyrobca.js';
import { odberZaRok } from './tarifa-ceny.js';

export const NB = {
    login: '/thirdData/login',
    stations: '/thirdData/stations',
    stationsOld: '/thirdData/getStationList',
    devList: '/thirdData/getDevList',
    devReal: '/thirdData/getDevRealKpi',
    stationReal: '/thirdData/getStationRealKpi',
    stationYear: '/thirdData/getKpiStationYear',
    rokMs: 6 * 60 * 60 * 1000,
    devHistory: '/rest/openapi/pvms/nbi/v1/device/history',
    pasmo: PASMO,
    inverterTypes: [1, 38, 23093],
    meterTypes: [17, 47],
    tokenMs: 25 * 60 * 1000,
    meranieMs: 5 * 60 * 1000,
    zoznamMs: 24 * 60 * 60 * 1000,
    zoznamTichoMs: 3 * 60 * 60 * 1000,
    zoznamHodiny: [9, 15],
    notLoggedIn: 305,
    tooFrequent: 407,
    badLogin: [401, 20001, 20002, 20003, 20400, 20403],
};

const chyba = (failCode) => new VyrobcaChyba('Huawei Northbound failCode', failCode, NB.badLogin.includes(failCode));

export function nbServer(input) {
    if (typeof input !== 'string') return null;
    const text = input.trim().toLowerCase();
    if (!text || text.length > 200) return null;
     let url;
    try {
        url = new URL(text.includes('://') ? text : `https://${text}`);
    } catch {
        return null;
    }
    const host = url.hostname;
    const ok = host === KIOSK.hostSuffix || host.endsWith(`.${KIOSK.hostSuffix}`);
    return url.protocol === 'https:' && ok && !url.port ? host : null;
}

export const cakaPrihlasenie = (p, z, tokenAt, now) =>
    !!p && p.z === z && tokenAt <= p.at && now - p.at < (p.n >= PRISTUP.odmietnutia ? PRISTUP.skusMs : NB.meranieMs);

function data(json) {
    if (!isObj(json)) throw chyba(-1);
    const o =  (json);
    if (o.success !== true) throw chyba(typeof o.failCode === 'number' ? o.failCode : -1);
    return o.data;
}

export function checkNbLogin(json) {
    data(json);
}

export function parseNbStations(json) {
    const d = data(json);
    return objs(Array.isArray(d) ? d : isObj(d) ? d.list : null)
        .map((p) => ({ plant: p.plantCode ?? p.stationCode, nazov: p.plantName ?? p.stationName }))
        .flatMap((p) => (typeof p.plant === 'string' && p.plant ? [{ plant: p.plant, nazov: textOf(p.nazov) }] : []));
}

const jeMenic = (typ) => typeof typ === 'number' && NB.inverterTypes.includes(typ);

const jeElektromer = (typ) => typeof typ === 'number' && NB.meterTypes.includes(typ);

function idsPodlaTypu(json, druh) {
    const d = data(json);
     const out = {};
    for (const dev of objs(d)) {
        const { devTypeId: typ, id } = dev;
        if (!druh(typ) || typeof id !== 'number' || !Number.isSafeInteger(id)) continue;
        const byType = (out[textOf(dev.stationCode)] ??= {});
        (byType[typ] ??= []).push(id);
    }
    return out;
}

export const parseNbDevices = (json) => idsPodlaTypu(json, jeMenic);

export const parseNbMeters = (json) => idsPodlaTypu(json, jeElektromer);

export const parseNbDevDns = (json) => dnsPodlaTypu(json, jeMenic);

function dnsPodlaTypu(json, druh) {
    const d = data(json);
     const out = {};
    for (const dev of objs(d)) {
        const { devTypeId: typ, devDn } = dev;
        if (!druh(typ) || typeof devDn !== 'string' || !devDn) continue;
        const byType = (out[textOf(dev.stationCode)] ??= {});
        (byType[typ] ??= []).push(devDn);
    }
    return out;
}

function num(v) {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

export function parseNbDevReal(jsons, ids) {
    const rows = jsons.flatMap((json) => objs(data(json)));
    const maps = rows.flatMap((x) => (typeof x.devId === 'number' && ids.includes(x.devId) && isObj(x.dataItemMap) ? [x.dataItemMap] : []));
    const sum = (key) => {
        const v = maps.map((m) => num(m[key])).filter((x) => x !== null);
        return v.length ? v.reduce((a, b) => a + b, 0) : null;
    };
    return { kw: sum('active_power'), day: sum('day_cap'), total: sum('total_cap') };
}

export function parseNbSiet(jsons, ids) {
    const w = parseNbDevReal(jsons, ids).kw;
    return w === null ? null : Math.round(w) / 1000;
}

export function parseNbStationReal(json, plant) {
    const d = data(json);
    const mapa = objs(d).find((x) => x.stationCode === plant)?.dataItemMap;
     const m = isObj(mapa) ? mapa : {};
    return { day: num(m.day_power), month: num(m.month_power), total: num(m.total_power) };
}

export function parseNbStationYear(json, plant, now) {
    const d = data(json);
    const rok = now.getUTCFullYear();
    const vRoku = (t) => typeof t === 'number' && Number.isFinite(t) && new Date(t + 24 * 60 * 60 * 1000).getUTCFullYear() === rok;
    const m = objs(d).find((x) => x.stationCode === plant && vRoku(x.collectTime) && isObj(x.dataItemMap))?.dataItemMap;
    return isObj(m) ? (num(m.PVYield) ?? num(m.inverter_power)) : null;
}

export function parseNbSietRok(json, plant, now) {
    const rok = now.getUTCFullYear();
    const riadok = (r) => {
        const x = objs(data(json)).find(
            (y) =>
                y.stationCode === plant &&
                typeof y.collectTime === 'number' &&
                new Date(y.collectTime + 24 * 60 * 60 * 1000).getUTCFullYear() === r,
        );
        return x && isObj(x.dataItemMap) ? { odber: num(x.dataItemMap.buyPower), dodavka: num(x.dataItemMap.ongrid_power) } : null;
    };
    const zaciatok = Date.UTC(rok, 0, 1);
    const uplynulo = Math.min(1, (now.getTime() - zaciatok) / (Date.UTC(rok + 1, 0, 1) - zaciatok));
    return odberZaRok({ tento: riadok(rok), minuly: riadok(rok - 1) }, uplynulo);
}

export function parseNbHistory(jsons, now) {
    const rows = jsons.flatMap((json) => {
        const d = data(json);
        return Array.isArray(d) ? d.filter((r) => isObj(r) && isObj(r.dataItems)) : [];
    });
    return krivkaZBodov(
        rows.map((r) => ({ t: Number(r.collectTime), kw: num(r.dataItems.active_power) })),
        now,
        NB.pasmo,
    );
}

export function nbPv(dev, station, nazov, now) {
    return {
        realTimePowerKw: dev.kw,
        dailyEnergyKwh: station.day ?? dev.day,
        monthEnergyKwh: station.month,
        yearEnergyKwh: null,
        cumulativeEnergyKwh: station.total ?? dev.total,
        stationName: nazov || null,
        realCurveToday: [],
        measuredAt: now.toISOString(),
        updatedAt: now.toISOString(),
    };
}
