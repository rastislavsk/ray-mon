// Huawei FusionSolar, Northbound API (verzia V6): účet len na čítanie, ktorý zriaďuje inštalatér.
// Podľa oficiálnej referencie SmartPVMS Plant V600R024C10 Northbound Interface Reference-V6
// (https://support.huawei.com/enterprise/en/doc/EDOC1100316809), overené proti najnovšej SmartPVMS
// 26.2.0 Northbound API Reference (EDOC1100589815): adresy, prevod odpovedí na formát `pv`
// a chybové kódy. Sieť je vo Workeri (worker/src/zdroje.js).
//
// Huawei prísne obmedzuje dopyty: prihlásenie 5-krát za 10 minút (token platí 30 minút), dáta
// v reálnom čase raz za 5 minút. Worker preto token drží v pečati a meria raz za 5 minút.
//
// Priebeh dňa (nameranú krivku) dáva len historické rozhranie zariadení: 5-minútové body jedného
// meniča za najviac 24 hodín na dopyt. Limit je (počet meničov / 600) dopytov za sekundu na účet,
// pri jednom meniči teda raz za 10 minút. Worker sa pýta najviac raz za KRIVKA.ms (shared/krivka.js).

import { KIOSK, SITE } from './config.js';
import { krivkaZBodov } from './krivka.js';
import { isObj, objs, textOf } from './valid.js';
import { VyrobcaChyba } from './vyrobca.js';
import { odberZaRok } from './tarifa-ceny.js';

/** @typedef {import('./kiosk.js').PvData} PvData */

/** Cesty rozhrania a chybové kódy z „Error Code List“. */
export const NB = {
    login: '/thirdData/login',
    stations: '/thirdData/stations',
    // Starší zoznam elektrární (kapitola Historical Interfaces) - záloha, keď nový účet nemá povolený.
    stationsOld: '/thirdData/getStationList',
    devList: '/thirdData/getDevList',
    devReal: '/thirdData/getDevRealKpi',
    stationReal: '/thirdData/getStationRealKpi',
    // Ročné dáta elektrární (SmartPVMS 26.2.0, Report): každý rok od postavenia, aj tento. Reálne
    // dáta rok nemajú. Limit je 25 dopytov denne na účet, preto sa Worker pýta najviac raz za rokMs
    // a medzitým appka rok dorátava z celkovej výroby (shared/sucty.js).
    stationYear: '/thirdData/getKpiStationYear',
    rokMs: 6 * 60 * 60 * 1000,
    // 5-minútové dáta meniča (SmartPVMS 26.2.0, Historical Device Data API) - priebeh dňa.
    // Zariadenie sa v ňom určuje textovým `devDn` zo zoznamu zariadení, nie číselným id.
    devHistory: '/rest/openapi/pvms/nbi/v1/device/history',
    // Pásmo elektrárne na „dnes“ a hodiny krivky - rozhranie ho neposiela, appka je pre Slovensko.
    pasmo: SITE.timezone,
    // Typy zariadení, ktoré sú meniče: string inverter, residential inverter a menič s batériou
    // (PV&ESS, od SmartPVMS 26.2.0). Všetky posielajú active_power, day_cap a total_cap.
    inverterTypes: [1, 38, 23093],
    // Elektromer na odbernom mieste: grid meter a power sensor (domáci DTSU666-H). `active_power`
    // je vo W (menič kW), kladný je dodávka do siete, záporný odber - overené na skutočnej
    // elektrárni 15. 11. 2026 (dom 2,9 kW, výroba 1,5 kW, elektromer -1409 W).
    meterTypes: [17, 47],
    // Token je platný 30 minút; Worker ho vymení o niečo skôr, nech nevyprší počas merania.
    tokenMs: 25 * 60 * 1000,
    // Dáta v reálnom čase dovolí Huawei raz za 5 minút na účet. Telefón aj zásuvka s bojlerom
    // medzitým dostanú posledné meranie (worker/src/ucet.js).
    meranieMs: 5 * 60 * 1000,
    notLoggedIn: 305,
    tooFrequent: 407,
    // Zlé meno či heslo, zablokovaný či vypršaný účet (20400), obmedzené prihlásenie (20403),
    // neexistujúci, zakázaný či vypršaný systém (20001-20003), chýbajúce oprávnenie (401).
    badLogin: [401, 20001, 20002, 20003, 20400, 20403],
};

/** Chyba rozhrania s kódom `failCode`; údaje zamietajú len kódy prihlásenia, ostatné sú výpadok. @param {number} failCode */
const chyba = (failCode) => new VyrobcaChyba('Huawei Northbound failCode', failCode, NB.badLogin.includes(failCode));

/**
 * Server FusionSolar z toho, čo človek zadal (adresa alebo len meno servera, napr.
 * `eu5.fusionsolar.huawei.com`), alebo null. Len servery FusionSolar - ten istý zoznam ako
 * pri kiosku, aby sa z Workera nedala spraviť proxy na čokoľvek iné.
 * @param {unknown} input @returns {string | null}
 */
export function nbServer(input) {
    if (typeof input !== 'string') return null;
    const text = input.trim().toLowerCase();
    if (!text || text.length > 200) return null;
    /** @type {URL} */ let url;
    try {
        url = new URL(text.includes('://') ? text : `https://${text}`);
    } catch {
        return null;
    }
    const host = url.hostname;
    const ok = host === KIOSK.hostSuffix || host.endsWith(`.${KIOSK.hostSuffix}`);
    return url.protocol === 'https:' && ok && !url.port ? host : null;
}

/** `data` z obálky odpovede; neúspech hádže s kódom chyby. @param {unknown} json */
function data(json) {
    if (!isObj(json)) throw chyba(-1);
    const o = /** @type {Record<string, unknown>} */ (json);
    if (o.success !== true) throw chyba(typeof o.failCode === 'number' ? o.failCode : -1);
    return o.data;
}

/** Overí odpoveď prihlásenia (token je v hlavičke, nie v tele). @param {unknown} json */
export function checkNbLogin(json) {
    data(json);
}

/**
 * Elektrárne na účte: id a meno. Nové rozhranie (stations) ich má v `data.list` ako `plantCode`
 * a `plantName`; staršie (getStationList) v `data` (bez stránkovania) alebo `data.list` ako
 * `stationCode` a `stationName`.
 * @param {unknown} json @returns {Array<{ plant: string, nazov: string }>}
 */
export function parseNbStations(json) {
    const d = data(json);
    return objs(Array.isArray(d) ? d : isObj(d) ? d.list : null)
        .map((p) => ({ plant: p.plantCode ?? p.stationCode, nazov: p.plantName ?? p.stationName }))
        .flatMap((p) => (typeof p.plant === 'string' && p.plant ? [{ plant: p.plant, nazov: textOf(p.nazov) }] : []));
}

/** Je to typ zariadenia, ktorý appka berie ako menič (NB.inverterTypes)? @param {unknown} typ @returns {typ is number} */
const jeMenic = (typ) => typeof typ === 'number' && NB.inverterTypes.includes(typ);

/** Je to elektromer na odbernom mieste (NB.meterTypes)? @param {unknown} typ @returns {typ is number} */
const jeElektromer = (typ) => typeof typ === 'number' && NB.meterTypes.includes(typ);

/**
 * Číselné id zariadení vybraného druhu zo zoznamu zariadení, po elektrárňach a typoch.
 * @param {unknown} json @param {(typ: unknown) => typ is number} druh @returns {Record<string, Record<string, number[]>>}
 */
function idsPodlaTypu(json, druh) {
    const d = data(json);
    /** @type {Record<string, Record<string, number[]>>} */ const out = {};
    for (const dev of objs(d)) {
        const { devTypeId: typ, id } = dev;
        if (!druh(typ) || typeof id !== 'number' || !Number.isSafeInteger(id)) continue;
        const byType = (out[textOf(dev.stationCode)] ??= {});
        (byType[typ] ??= []).push(id);
    }
    return out;
}

/**
 * Meniče elektrární zo zoznamu zariadení, po elektrárňach a typoch: `{ plantCode: { 1: [id…] } }`.
 * @param {unknown} json @returns {Record<string, Record<string, number[]>>}
 */
export const parseNbDevices = (json) => idsPodlaTypu(json, jeMenic);

/**
 * Elektromery elektrární zo zoznamu zariadení, po elektrárňach a typoch: `{ plantCode: { 47: [id] } }`.
 * @param {unknown} json @returns {Record<string, Record<string, number[]>>}
 */
export const parseNbMeters = (json) => idsPodlaTypu(json, jeElektromer);

/**
 * Textové id meničov (`devDn`) zo zoznamu zariadení, po elektrárňach a typoch:
 * `{ plantCode: { 38: ['NE=…'] } }` - historické rozhranie ich chce namiesto číselných id.
 * @param {unknown} json @returns {Record<string, Record<string, string[]>>}
 */
export const parseNbDevDns = (json) => dnsPodlaTypu(json, jeMenic);

/**
 * Textové id (`devDn`) zariadení vybraného druhu zo zoznamu zariadení, po elektrárňach a typoch.
 * @param {unknown} json @param {(typ: unknown) => typ is number} druh @returns {Record<string, Record<string, string[]>>}
 */
function dnsPodlaTypu(json, druh) {
    const d = data(json);
    /** @type {Record<string, Record<string, string[]>>} */ const out = {};
    for (const dev of objs(d)) {
        const { devTypeId: typ, devDn } = dev;
        if (!druh(typ) || typeof devDn !== 'string' || !devDn) continue;
        const byType = (out[textOf(dev.stationCode)] ??= {});
        (byType[typ] ??= []).push(devDn);
    }
    return out;
}

/**
 * Číslo z hodnoty dátovej položky. Huawei ich podľa typu v referencii posiela ako čísla, no
 * v príkladoch reálnych dát elektrárne ako text (`"day_power":"10000"`) - prijme sa oboje.
 * Prázdny text a `N/A` (neplatná hodnota) sú null.
 * @param {unknown} v @returns {number | null}
 */
function num(v) {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * Výkon meničov (`active_power`, kW) a ich dnešná a celková výroba (`day_cap`, `total_cap`,
 * kWh) z odpovedí getDevRealKpi (jedna na typ meniča), sčítané cez meniče s id z `ids` - jedna
 * odpoveď nesie meniče všetkých elektrární naraz. Čo neposlal ani jeden, je null.
 * @param {unknown[]} jsons @param {number[]} ids @returns {{ kw: number | null, day: number | null, total: number | null }}
 */
export function parseNbDevReal(jsons, ids) {
    const rows = jsons.flatMap((json) => objs(data(json)));
    const maps = rows.flatMap((x) => (typeof x.devId === 'number' && ids.includes(x.devId) && isObj(x.dataItemMap) ? [x.dataItemMap] : []));
    /** @param {string} key */
    const sum = (key) => {
        const v = maps.map((m) => num(m[key])).filter((x) => x !== null);
        return v.length ? v.reduce((a, b) => a + b, 0) : null;
    };
    return { kw: sum('active_power'), day: sum('day_cap'), total: sum('total_cap') };
}

/**
 * Výkon na odbernom mieste v kW z odpovedí getDevRealKpi elektromerov (`active_power` vo W):
 * kladný dodávka do siete, záporný odber. Elektromery s id z `ids` sa sčítajú; keď nič neposlali, null.
 * @param {unknown[]} jsons @param {number[]} ids @returns {number | null}
 */
export function parseNbSiet(jsons, ids) {
    const w = parseNbDevReal(jsons, ids).kw;
    return w === null ? null : Math.round(w) / 1000;
}

/**
 * Výroba elektrárne z getStationRealKpi: dnes, mesiac a celkovo (`day_power`, `month_power`,
 * `total_power`, kWh). @param {unknown} json @param {string} plant
 * @returns {{ day: number | null, month: number | null, total: number | null }}
 */
export function parseNbStationReal(json, plant) {
    const d = data(json);
    const mapa = objs(d).find((x) => x.stationCode === plant)?.dataItemMap;
    /** @type {Record<string, unknown>} */ const m = isObj(mapa) ? mapa : {};
    return { day: num(m.day_power), month: num(m.month_power), total: num(m.total_power) };
}

/**
 * Tohtoročná výroba elektrárne z getKpiStationYear (kWh), alebo null, keď ju Huawei neposlal.
 * Výroba panelov je `PVYield`; staršie `inverter_power` referencia volá nejednoznačným, berie sa
 * len bez neho. Rok je ten, ktorého začiatok (`collectTime`, polnoc 1. 1. v pásme elektrárne) je
 * najneskôr pred `now` - deň rezervy pokryje časové pásmo.
 * @param {unknown} json @param {string} plant @param {Date} now @returns {number | null}
 */
export function parseNbStationYear(json, plant, now) {
    const d = data(json);
    const rok = now.getUTCFullYear();
    /** Začína sa riadok v roku `rok`? @param {unknown} t */
    const vRoku = (t) => typeof t === 'number' && Number.isFinite(t) && new Date(t + 24 * 60 * 60 * 1000).getUTCFullYear() === rok;
    const m = objs(d).find((x) => x.stationCode === plant && vRoku(x.collectTime) && isObj(x.dataItemMap))?.dataItemMap;
    return isObj(m) ? (num(m.PVYield) ?? num(m.inverter_power)) : null;
}

/**
 * Odber zo siete (`buyPower`) a dodávka do siete (`ongrid_power`) za posledných 12 mesiacov z tej istej odpovede
 * getKpiStationYear (riadok za každý rok od postavenia elektrárne, odberZaRok v shared/tarifa-ceny.js). Z nich appka
 * rozpočíta ročné poplatky tarify a pozná ročnú bilanciu virtuálnej batérie. Bez elektromera Huawei odber nepošle - null.
 * @param {unknown} json @param {string} plant @param {Date} now @returns {{ odberKwh: number, dodavkaKwh: number | null } | null}
 */
export function parseNbSietRok(json, plant, now) {
    const rok = now.getUTCFullYear();
    /** Riadok elektrárne za rok `r` (začiatok roka v pásme elektrárne, deň rezervy). @param {number} r */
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

/**
 * Krivka dňa z odpovedí historického rozhrania (jedna na menič): `active_power` (kW) v čase zberu
 * (`collectTime`), sčítaný cez meniče (krivkaZBodov).
 * @param {unknown[]} jsons @param {Date} now @returns {import('./krivka.js').Krivka}
 */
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

/**
 * Meranie elektrárne: výkon z meničov, súčty z elektrárne (keď ich neposlala, z meničov).
 * @param {{ kw: number | null, day: number | null, total: number | null }} dev
 * @param {{ day: number | null, month: number | null, total: number | null }} station
 * @param {string} nazov @param {Date} now @returns {PvData}
 */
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
