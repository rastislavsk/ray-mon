import { menicStoji } from './chart-model.js';
import { HVIEZDY, POCASIE, SKY } from './config.js';
import { hviezdy } from './hviezdy.js';
import { mesiacNaOblohe, mesiacVPoli } from './mesiac.js';
import { bajtNaDbz, dbzNaMm, podielSnehu } from './radar-data.js';
import { skyWeather } from './sky.js';

function silaDazda(h) {
    if (h.precip !== 'dazd') return null;
    const { slaby, dazd, silny } = POCASIE.dazdSila;
    if (!Number.isFinite(h.mm)) return 'dazd';
    const mm =  (h.mm);
    if (mm >= silny) return 'silny';
    if (mm >= dazd) return 'dazd';
    return mm >= slaby ? 'slaby' : 'mrholenie';
}

function zrazkyZRadaru(h, bajt, temp) {
    if (!bajt) return { zrazky: null, dazd: null };
    const sneh = h.precip ? h.precip === 'sneh' : podielSnehu(0, 0, temp ?? NaN) >= 0.5;
    if (sneh) return { zrazky: 'sneh', dazd: null };
    return { zrazky: 'dazd', dazd: silaDazda({ ...h, precip: 'dazd', mm: dbzNaMm(bajtNaDbz(bajt)) }) };
}

export function jasZMerania(merane) {
    const podiel = podielZMerania(merane);
    if (podiel === null) return null;
    if (podiel >= POCASIE.jasno) return 'jasno';
    return podiel < POCASIE.zamracene ? 'zamracene' : 'polojasno';
}

function podielZMerania(merane) {
    if (!merane || !Number.isFinite(merane.kw) || !(merane.clearKw >= POCASIE.istyPodiel * merane.installedKw)) return null;
    return menicStoji(merane.kw, merane.clearKw) ? null : merane.kw / merane.clearKw;
}

const do01 = (x) => Math.min(1, Math.max(0, x));

function zamracenostZ(cloud, podiel, zrazky) {
    if (zrazky) return 1;
    if (podiel !== null) return do01((POCASIE.jasno - podiel) / (POCASIE.jasno - POCASIE.zamracene));
    return do01((cloud - SKY.clearPct) / (SKY.overcastPct - SKY.clearPct));
}

function mesiacVNoci(t, noc, site, pole) {
    const m = noc ? mesiacNaOblohe(t, site.lat, site.lon) : null;
    if (!m || m.vyska < HVIEZDY.minVyska) return { mesiac: null, jasOblohy: 0 };
    return { mesiac: mesiacVPoli(m, pole), jasOblohy: m.faza };
}

export function pocasie({ point, zrazkyPoint, noc, chvila, site, merane, radar = null, temp, pole = HVIEZDY }) {
    if (!point || point.cloud === null) return null;
    const podiel = noc ? null : podielZMerania(merane);
    const jas = (!noc && jasZMerania(merane)) || skyWeather(point.cloud);
    const h = zrazkyPoint ?? point;
    const { zrazky, dazd } = radar === null ? { zrazky: h.precip ?? null, dazd: silaDazda(h) } : zrazkyZRadaru(h, radar, temp);
    const krok = HVIEZDY.krokMin * 60000;
    const t = new Date(Math.round(chvila.getTime() / krok) * krok);
    const { mesiac, jasOblohy } = mesiacVNoci(t, noc, site, pole);
    return {
        jas,
        zamracenost: zamracenostZ(point.cloud, podiel, zrazky !== null),
        zrazky,
        dazd,
        noc,
        mesiac,
        hviezdy: noc ? hviezdy({ chvila: t, lat: site.lat, lon: site.lon, oblacnost: point.cloud, mesiac: jasOblohy, pole }) : null,
        pole,
    };
}
