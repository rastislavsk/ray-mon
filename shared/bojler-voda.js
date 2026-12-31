import { BOJLER, BOJLER_CIDLO, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { fmt1 } from './format.js';
import { localDateKey, localMinutes } from './solar.js';
import { ciarySkaly, krokSkaly, rozlozCiary } from './teraz-panel.js';

const MIN = 60 * 1000;

export function teplotaZ(t) {
    if (typeof t !== 'number' || !Number.isFinite(t) || t < -20 || t > 110) return null;
    return Math.round(t * 10) / 10;
}

export function dovodTicha(hlasenie) {
    if (teplotaZ(hlasenie.t) !== null) return null;
    if (!('t' in hlasenie)) return 'bez';
    if (typeof hlasenie.t === 'number') return 'snimac';
    const te = hlasenie.te;
    return typeof te === 'string' && /^(siet|heslo|snimac|odpoved|http:\d{3})$/.test(te) ? te : 'nevie';
}

export function pridajTeplotu(body, t, nowMs) {
    const min = Math.floor(nowMs / MIN);
    const posledny = body[body.length - 1];
    if (t === null || (posledny && min - posledny[0] < BOJLER.vodaKrokMin)) return body;
    const od = min - BOJLER.vodaDni * MINUTES_PER_DAY;
    return [...body.filter(([m]) => m > od), [min, Math.round(t * 10)]];
}

export function teplotyDna(body, now, tz) {
    const dnes = localDateKey(now, tz);
    return body
        .map(([m, t]) => ({ d: new Date(m * MIN), t: t / 10 }))
        .filter((b) => localDateKey(b.d, tz) === dnes)
        .map((b) => [localMinutes(b.d, tz), b.t]);
}

export const vodaTeraz = (b, nowMs) => (b.voda && nowMs - b.voda.at <= BOJLER.tichoMin * MIN ? b.voda : null);

export const stupne = (t) => `${Math.round(t)} °C`;

export const hranicaZ = (h) => (typeof h === 'number' && Number.isInteger(h) && h >= BOJLER.vodaMinC && h <= BOJLER.vodaMaxC ? h : null);

export function posunHranicu(h, smer) {
    if (h === null) return smer > 0 ? BOJLER.vodaStartC : null;
    if (smer < 0 && h <= BOJLER.vodaMinC) return null;
    return Math.min(BOJLER.vodaMaxC, h + smer);
}

export function strazVodu(nad, t, hranica) {
    if (hranica === null || t === null) return false;
    if (t >= hranica) return true;
    return t > hranica - BOJLER.vodaHystC && nad;
}

export function krokCidla(stary, { t, rele, w, at, objemL }) {
    const C = BOJLER_CIDLO;
    if (t === null) return stary ? { ...stary, at } : null;
    const nove = { ref: t, od: at, wh: 0, min: 0, at, stoji: false };
    if (!stary) return nove;
    const pohyb = Math.abs(t - stary.ref);
    if (stary.stoji) return pohyb >= C.vratC ? nove : { ...stary, at };
    if (pohyb >= C.pohybC || at - stary.od > C.oknoH * 60 * MIN) return nove;
    const dt = Math.min(BOJLER.tichoMin, Math.max(0, (at - stary.at) / MIN));
    const hreje = rele && w >= BOJLER.hotovoW;
    const wh = stary.wh + (hreje ? (w * dt) / 60 : 0);
    const min = stary.min + (hreje ? dt : 0);
    return { ...stary, at, wh, min, stoji: min >= C.minHreje && wh >= C.ohrevC * objemL * BOJLER_TERMIN.whNaLiterC };
}

const W = 288;
const H = 96;
const MEDZERA_MIN = 20;
const VYSKA_PX = 104;
const KRAJ_PCT = 12;

export function krivkaVody(teploty, hranica, najnizsia = null) {
    if (teploty.length < 2) return null;
    const hodnoty = teploty.map(([, t]) => t);
    const dole = Math.min(30, Math.floor((Math.min(...hodnoty) - 2) / 5) * 5);
    const hore = Math.max(70, Math.ceil((Math.max(...hodnoty) + 2) / 5) * 5);
    const x = ( m) => Math.round((m / MINUTES_PER_DAY) * W * 10) / 10;
    const y = ( t) => Math.round(((hore - t) / (hore - dole)) * H * 10) / 10;
     const useky = [];
    teploty.forEach((b, i) => {
        if (i === 0 || b[0] - teploty[i - 1][0] > MEDZERA_MIN) useky.push([b]);
        else useky[useky.length - 1].push(b);
    });
    const ciara = ( u) => u.map(([m, t], i) => `${i ? 'L' : 'M'}${x(m)} ${y(t)}`).join('');
    const [mPosl, tPosl] = teploty[teploty.length - 1];
    const pct = ( t) => Math.round((y(t) / H) * 10000) / 100;
    const vnutri = ( t) => t !== null && t > dole && t < hore;
    const ciaryC = [
        ...(vnutri(hranica)
            ? [{ id: 'ciel', y: pct( (hranica)), text: `hranica ${stupne( (hranica))}` }]
            : []),
        ...(vnutri(najnizsia)
            ? [{ id: 'dno', y: pct( (najnizsia)), text: `najnižšie ${stupne( (najnizsia))}` }]
            : []),
    ];
    const r = rozlozCiary({
        hPx: VYSKA_PX,
        skala: ciarySkaly({ dole, hore, krok: krokSkaly(hore - dole), jed: '°C' }),
        ciary: ciaryC,
        krivka: (c) => teploty.filter(([m]) => x(m) >= W - c.text.length * 6.5).map(([, t]) => pct(t)),
    });
    const bodX = Math.round((x(mPosl) / W) * 10000) / 100;
    return {
        w: W,
        h: H,
        ciary: useky.map(ciara),
        plochy: useky.map((u) => `${ciara(u)}L${x(u[u.length - 1][0])} ${H}L${x(u[0][0])} ${H}Z`),
        ciel: r.ciary.find((c) => c.id === 'ciel') ?? null,
        dno: r.ciary.find((c) => c.id === 'dno') ?? null,
        skala: r.skala,
        bod: {
            x: x(mPosl),
            y: y(tPosl),
            text: stupne(tPosl),
            kraj: bodX < KRAJ_PCT ?  ('l') : bodX > 100 - KRAJ_PCT ?  ('r') : null,
        },
        popis: `Teplota vody dnes od ${fmt1(Math.min(...hodnoty))} do ${fmt1(Math.max(...hodnoty))} °C, naposledy ${fmt1(tPosl)} °C.`,
    };
}
