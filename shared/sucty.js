import { addDays } from './solar.js';
import { isObj } from './valid.js';

const NOC = '21:00';

const POLE =  ({ rok: 'yearEnergyKwh', mesiac: 'monthEnergyKwh', den: 'dailyEnergyKwh' });

export const suctyZdroj = (zdroj) => `${zdroj.sposob}|${zdroj.nazov}`;

function zaciatok(obd, kluc) {
    if (obd === 'rok') return `${kluc}-01-01`;
    return obd === 'mesiac' ? `${kluc}-01` : kluc;
}

function kotva(obd, stara, m) {
    if (m.vyrobca !== null) return { kluc: m.kluc, kwh0: m.vyrobca, cum0: m.cum, od: null };
    if (stara && stara.kluc === m.kluc && m.cum >= stara.cum0) return stara;
    return novaKotva(obd, m);
}

function novaKotva(obd, m) {
    const prvy = zaciatok(obd, m.kluc);
    const p = m.posledne;
    if (p && p.den === addDays(prvy, -1) && m.cum >= p.cum && (obd !== 'den' || p.cas >= NOC))
        return { kluc: m.kluc, kwh0: 0, cum0: p.cum, od: null };
    if (obd !== 'den' && m.dnesKwh !== null && m.dnesKwh <= m.cum)
        return { kluc: m.kluc, kwh0: 0, cum0: m.cum - m.dnesKwh, od: m.dnes === prvy ? null : m.dnes };
    return { kluc: m.kluc, kwh0: 0, cum0: m.cum, od: obd === 'den' ? m.cas : m.dnes };
}

export function doplnSucty(sucty, zdroj, pv, dnes, cas) {
    const cum = pv.cumulativeEnergyKwh;
    if (cum === null) return { pv, sucty };
    const stare = sucty && sucty.zdroj === zdroj ? sucty : null;
    const t = { cum, posledne: stare?.posledne ?? null, dnes, cas, dnesKwh: pv.dailyEnergyKwh };
    const kluce = { rok: dnes.slice(0, 4), mesiac: dnes.slice(0, 7), den: dnes };
    const out = { ...pv };
     const od = {};
     const kotvy =  ({});
    for (const obd of  (['rok', 'mesiac', 'den'])) {
        const k = kotva(obd, stare?.[obd], { ...t, kluc: kluce[obd], vyrobca: pv[POLE[obd]] });
        kotvy[obd] = k;
        out[POLE[obd]] = Math.max(0, Math.round((k.kwh0 + cum - k.cum0) * 100) / 100);
        if (k.od) od[obd] = k.od;
    }
    if (Object.keys(od).length) out.od = od;
    return { pv: out, sucty: { zdroj, posledne: { den: dnes, cas, cum }, ...kotvy } };
}

const isKotva = (k) =>
    isObj(k) &&
    typeof k.kluc === 'string' &&
    Number.isFinite(k.kwh0) &&
    Number.isFinite(k.cum0) &&
    (k.od === null || typeof k.od === 'string');

export function parseSucty(raw) {
    if (!isObj(raw) || typeof raw.zdroj !== 'string' || !isObj(raw.posledne)) return null;
    const p = raw.posledne;
    if (typeof p.den !== 'string' || typeof p.cas !== 'string' || !Number.isFinite(p.cum)) return null;
    if (!isKotva(raw.rok) || !isKotva(raw.mesiac) || !isKotva(raw.den)) return null;
    return  (raw);
}
