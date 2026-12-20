import { AUTO_NABIJA, BOJLER, KLIMA, MINUTES_PER_DAY, SLNKO_SPOTREBICOV, ZASUVKA } from './config.js';
import { localDateKey, localMinutes } from './solar.js';
import { bandAt, scheduleFor } from './tariff.js';

const MIN = 60 * 1000;
const Q = BOJLER.qMin * MIN;
const r3 = ( x) => Math.round(x * 1000) / 1000;
const r1 = ( x) => Math.round(x * 10) / 10;

export function prikonySpotrebicov({ klima, bojler, zasuvky, auto }, now) {
    const kw = ( w) => Math.max(0, w ?? 0) / 1000;
    const cerstve = ( at,  min) => at > 0 && now - at <= min * MIN;
    return {
        klima: klima && klima.pow && cerstve(klima.at, KLIMA.tichoMin) ? kw(klima.w) : 0,
        bojler: bojler && bojler.rele && cerstve(bojler.kontaktAt, BOJLER.tichoMin) ? kw(bojler.w) : 0,
        zasuvky: Object.entries(zasuvky ?? {}).flatMap(([vec, z]) =>
            cerstve(z.at, ZASUVKA.ozyvaMin) ? [{ vec, kw: kw(z.w), od: z.beh?.at ?? null }] : [],
        ),
        auto: auto && cerstve(auto.at, AUTO_NABIJA.ozyvaMin) ? kw(auto.w) : 0,
    };
}

export function rozdelSlnko(vyrobaKw, sietKw, p) {
    if (!cislo(vyrobaKw) || !cislo(sietKw)) return null;
    const zasuvky = [...p.zasuvky]
        .sort((a, b) => (a.od ?? Infinity) - (b.od ?? Infinity))
        .map((z) =>  ([`z:${z.vec}`, z.kw]));
     const skupiny = {
        klima: [['klima', p.klima]],
        bojler: [['bojler', p.bojler]],
        zasuvky,
        auto: [['auto', p.auto]],
    };
    const rad = SLNKO_SPOTREBICOV.poradie
        .flatMap((s) => skupiny[s] ?? [])
        .map(([k, kw]) =>  ([k, Math.max(0, kw)]));
    const spolu = rad.reduce((s, [, kw]) => s + kw, 0);
    const vyroba = Math.max(0, vyrobaKw);
    const zvysok = Math.max(0, vyroba - sietKw - spolu);
    let volne = Math.max(0, vyroba - zvysok);
     const kw = {};
    for (const [k, prikon] of rad) {
        const diel = Math.min(prikon, volne);
        if (diel > 0) kw[k] = r3(diel);
        volne -= diel;
    }
    const d = zvysok > 0 ? Math.min(1, vyroba / zvysok) : vyroba > 0 ? 1 : 0;
    return { kw, volne: r3(Math.max(0, volne)), d: r3(d) };
}

export function slnkoPre(meranie, kluc, now) {
    const sl = meranie?.sl;
    if (!meranie || !sl || now - meranie.at > SLNKO_SPOTREBICOV.platnostMin * MIN) return null;
    return r3((sl.kw[kluc] ?? 0) + sl.volne);
}

export function podielDomu(meranie, now) {
    const d = meranie?.sl?.d;
    return meranie && typeof d === 'number' && now - meranie.at <= SLNKO_SPOTREBICOV.platnostMin * MIN ? d : null;
}

export const zoSiete = (wh, hod, slnkoKw) => (slnkoKw === null ? wh : Math.min(wh, Math.max(0, wh - slnkoKw * hod * 1000)));

export const slnkoTeraz = (kw, slnkoKw) => (slnkoKw === null ? 0 : r1(Math.max(0, Math.min(kw, slnkoKw))));

export function doStvrte(q, od, at, wh, siet) {
    const i = Math.max(0, Math.floor(at / Q) - Math.floor(od / Q));
    const nove = q.map((x) =>  ([...x]));
    while (nove.length <= i) nove.push([0, 0]);
    nove[i] = [r1(nove[i][0] + Math.max(0, wh)), r1(nove[i][1] + Math.max(0, siet))];
    return nove;
}

export function pasmo(tariff, at, tz) {
    if (!tariff) return null;
    const d = new Date(at);
    return bandAt(tariff, scheduleFor(tariff, localDateKey(d, tz)), Math.min(localMinutes(d, tz), MINUTES_PER_DAY - 1));
}

export function zdrojeBehu(od, q, tariff, tz) {
    const q0 = Math.floor(od / Q);
    return q.reduce(
        (e, [wh, siet], i) => {
            const p = pasmo(tariff, (q0 + i) * Q, tz);
            const s = Math.min(wh, siet);
            const vt = p?.level === 'draha' ? s : 0;
            return {
                slnko: e.slnko + wh - s,
                siet: e.siet + s - vt,
                vt: e.vt + vt,
                uspora: e.uspora + ((wh - s) / 1000) * (p?.price ?? 0),
            };
        },
        { slnko: 0, siet: 0, vt: 0, uspora: 0 },
    );
}

const cislo = (v) => typeof v === 'number' && Number.isFinite(v);
