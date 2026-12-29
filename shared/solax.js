import { PASMO } from './config.js';
import { bezStarychSuctov, casBezPasma, casMerania } from './pv-cas.js';
import { isObj } from './valid.js';

export const SOLAX = { api: 'https://www.solaxcloud.com/proxyApp/proxy/api/getRealtimeInfo.do' };

export function solaxUrl(token, sn) {
    if (typeof token !== 'string' || typeof sn !== 'string') return null;
    if (!/^[A-Za-z0-9]{20,40}$/.test(token) || !/^[A-Za-z0-9]{6,20}$/.test(sn)) return null;
    return `${SOLAX.api}?tokenId=${token}&sn=${sn}`;
}

const num = ( v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseSolax(json, now) {
    if (!isObj(json) || json.success !== true || !isObj(json.result)) throw new Error('SolaX: neúspešná odpoveď');
    const r = json.result;
    const dc = ['powerdc1', 'powerdc2', 'powerdc3', 'powerdc4'].map((k) => num(r[k])).filter((v) => v !== null);
    const watts = dc.length ? dc.reduce((a, b) => a + b, 0) : num(r.acpower);
     const pv = {
        realTimePowerKw: watts === null ? null : watts / 1000,
        dailyEnergyKwh: num(r.yieldtoday),
        monthEnergyKwh: null,
        yearEnergyKwh: null,
        cumulativeEnergyKwh: num(r.yieldtotal),
        stationName: null,
        realCurveToday: [],
        measuredAt: casMerania(casBezPasma(r.uploadTime, now, [PASMO, 'UTC', 'Asia/Shanghai']), now),
        updatedAt: now.toISOString(),
    };
    return bezStarychSuctov(pv, now, PASMO);
}
