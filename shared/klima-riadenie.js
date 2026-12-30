import { KLIMA_RIADENIE, UCENIE_KLIMA, VONKU } from './config.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { pamatDni, prikonKurenia } from './ucenie.js';
import { isObj } from './valid.js';
import { vetraSa } from './vetranie.js';

const R = KLIMA_RIADENIE;
const MIN = 60 * 1000;

const orez = (x, r) => Math.min(r[1], Math.max(r[0], x));
const r1 = (x) => Math.round(x * 10) / 10;
const pol = (x) => Math.round(x * 2) / 2;
const priemer = (a) => a.reduce((x, y) => x + y, 0) / a.length;

export const pasmoIzby = (ciel) => [r1(ciel - R.pasmoC / 2), r1(ciel + R.pasmoC / 2)];

export const cielZ = (c) => (typeof c === 'number' && c >= R.cielMin && c <= R.cielMax && c % R.cielKrok === 0 ? c : null);

export const posunCiel = (c, smer) => orez(c + smer * R.cielKrok, [R.cielMin, R.cielMax]);

export function predpovedZ(raw) {
    if (!isObj(raw) || typeof raw.od !== 'number' || !Number.isFinite(raw.od)) return null;
    const pole = ( a,  od,  po) =>
        Array.isArray(a) && a.length > 0 && a.length <= 96 && a.every((x) => typeof x === 'number' && x >= od && x <= po) ? a : null;
    const t = pole(raw.t, -50, 60);
    const rh = pole(raw.rh, 0, 100);
    return t && rh && t.length === rh.length ? { od: raw.od, t, rh } : null;
}

export function naucKrivku({ klima, snimky, vonku, izba, today, k }) {
    const { dni, koniec } = pamatDni(klima, snimky, vonku, today);
    const doma = new Map(izba.map((x) => [x.d, x.t.filter((t) => t !== null)]));
    const body = klima.flatMap((x) => {
        const t = doma.get(x.d) ?? [];
        const F = dni.get(x.d);
        if (x.s === null || F === undefined || t.length < UCENIE_KLIMA.minHodin || x.d >= today) return [];
        const teplo = priemer(t);
        const vek = (Date.parse(today) - Date.parse(x.d)) / 86400000;
        return [{ x: teplo - F, y: x.s - teplo, w: 0.5 ** (vek / 14) }];
    });
    if (!koniec || body.length < R.minDni) return null;
    const w = body.reduce((s, p) => s + p.w, 0);
    const mx = body.reduce((s, p) => s + p.w * p.x, 0) / w;
    const my = body.reduce((s, p) => s + p.w * p.y, 0) / w;
    const xx = body.reduce((s, p) => s + p.w * (p.x - mx) ** 2, 0);
    if (xx / w < 1) return null;
    const b = orez(body.reduce((s, p) => s + p.w * (p.x - mx) * (p.y - my), 0) / xx, [0, 1.5]);
    const model = k ? { ua: k.ua, zaklad: k.zaklad, maxW: k.maxW } : null;
    return { d: today, a: Math.round((my - b * mx) * 100) / 100, b: Math.round(b * 1000) / 1000, n: body.length, koniec, k: model };
}

export function bezVetrania(izba, useky, tz) {
    const hodiny = new Set(
        useky.flatMap(([od, po]) =>
            [od, po - 1].map((m) => {
                const at = new Date(m * MIN);
                return `${localDateKey(at, tz)} ${Math.floor(localMinutes(at, tz) / 60)}`;
            }),
        ),
    );
     let pred = null;
    return izba.map((x) => ({
        ...x,
        t: x.t.map((t, h) => {
            if (t === null || (pred !== null && hodiny.has(`${x.d} ${h}`))) return t === null ? null : pred;
            pred = t;
            return t;
        }),
    }));
}

export function pamatTeraz(krivka, body, { min, dnes, polnoc }) {
    const [d, konc] = krivka.koniec;
    let od = polnoc - ((Date.parse(dnes) - Date.parse(addDays(d, 1))) / 86400000) * 1440;
    let F = konc;
    for (const [m, t] of body) {
        if (m <= od || m > min) continue;
        F += (t / 10 - F) * (1 - Math.exp(-(m - od) / (UCENIE_KLIMA.pamatH * 60)));
        od = m;
    }
    return F;
}

const tlakPary = (t) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));

export function namraza(t, rh, hz) {
    const vymennik = t - R.chladicNaHz * hz;
    return vymennik >= 0 ? 0 : Math.max(0, (tlakPary(t) * rh) / 100 - tlakPary(vymennik));
}

export const rizikoZ = (hPa) => (hPa >= R.riziko[1] ? 'vysoke' : hPa >= R.riziko[0] ? 'stredne' : 'nizke');

const jeNoc = (m) => m >= R.nocOd || m < R.nocDo;

export function nocZPredpovede(p, krivka, pamat, { now, polnocMs }, hz) {
    if (!p) return null;
    const m = (now - polnocMs) / MIN;
    const den = m < R.nocDo ? -1 : 0;
    const od = Math.max(now, polnocMs + (den * 1440 + R.nocOd) * MIN);
    const po = polnocMs + ((den + 1) * 1440 + R.nocDo) * MIN;
     const teploty = [];
    let riziko = 0;
    p.t.forEach((t, i) => {
        const at = p.od + i * 60 * MIN;
        if (at + 60 * MIN <= od || at >= po) return;
        teploty.push(t);
        const h = krivka.k ? prikonKurenia(krivka.k, t, pamat) * R.hzNaKw : hz;
        riziko = Math.max(riziko, namraza(t, p.rh[i], h));
    });
    return teploty.length ? { t: r1(priemer(teploty)), riziko: rizikoZ(riziko) } : null;
}

function zmenaPamate(p, pamat, now) {
    if (!p) return 0;
    let F = pamat;
    for (let h = 1; h <= R.dopreduH; h++) {
        const t = p.t[Math.floor((now - p.od) / (60 * MIN)) + h];
        if (t === undefined) break;
        F += (t - F) / UCENIE_KLIMA.pamatH;
    }
    return F - pamat;
}

function teplotaDaikinu({ ciel, izba, pamat, krivka, predpoved, now, prihriat }) {
    const [od, po] = pasmoIzby(ciel);
    const zaklad = ciel + krivka.a + krivka.b * (ciel - pamat);
    const dopredu = orez(-krivka.b * zmenaPamate(predpoved, pamat, now), [-R.maxDopreduC, R.maxDopreduC]);
    const mimo = izba === null ? 0 : r1(orez(izba, [od, po]) - izba);
    const zIzby = orez(R.izbaKrat * mimo, [-R.maxIzbaC, R.maxIzbaC]);
    const vecer = prihriat ? R.prihriatC : 0;
     const dovod = mimo ? 'izba' : vecer ? 'prihriatie' : Math.abs(dopredu) >= 0.25 ? 'predpoved' : 'krivka';
    return { c: orez(zaklad + dopredu + zIzby + vecer, R.stempC), dovod };
}

function podHranicou(pod, { izba, ciel, now, minuta, vetra }) {
    const hranica = pasmoIzby(ciel)[0] - (jeNoc(minuta) ? R.nocRezervaC : 0);
    return !vetra && izba !== null && izba < r1(hranica) ? (pod ?? now) : null;
}

const drziVentilator = (stary, vetra) =>
    vetra && stary ? { f: stary.f, fAt: stary.fAt, dF: stary.dF, pod: null, auto: stary.auto } : null;

function ventilator(stary, v) {
    const { now } = v;
    const pred = stary ?? { f: null, fAt: now, dF:  ('ticho'), pod: null, auto: null };
    const pod = podHranicou(pred.pod, v);
    const nestiha = pod !== null && now - pod >= R.nestihaMin * MIN;
     const dovod = v.riziko === 'vysoke' ? 'namraza' : nestiha ? 'nestiha' : null;
    if (dovod) return { f: 'A', fAt: pred.f === 'A' ? pred.fAt : now, dF: dovod, pod, auto: now };
    const drzi = drziVentilator(stary, v.vetra);
    if (drzi) return drzi;
    if (pred.f === 'A' && now - Number(pred.auto) < R.automatMin * MIN) return { f: 'A', fAt: pred.fAt, dF: pred.dF, pod, auto: pred.auto };
    return { f: 'B', fAt: pred.f === 'B' ? pred.fAt : now, dF: 'ticho', pod, auto: pred.auto };
}

export function navrhni(stary, v) {
    const { now, polnocMs, pamat, krivka, predpoved, ciel, izba, vetra = false } = v;
    const minuta = Math.floor((now - polnocMs) / MIN);
    const riziko = rizikoZ(namraza(v.vonku.t, v.vonku.rh, v.hz));
    const noc = nocZPredpovede(predpoved, krivka, pamat, { now, polnocMs }, v.hz);
    const vecer = minuta >= R.prihriatOd && minuta < R.nocOd;
    const prihriat = vecer && !!noc && (noc.riziko === 'vysoke' || noc.t < pamat - R.chladnejsieC);
    const { c, dovod } = teplotaDaikinu({ ciel, izba, pamat, krivka, predpoved, now, prihriat });
    const f = ventilator(stary, { izba, ciel, riziko, now, minuta, vetra });
    if (!stary) return { navrh: { st: pol(c), stAt: now, dS: dovod, ...f }, riziko, noc };
    const zmen = !vetra && Math.abs(c - stary.st) > R.krokC / 2 + 0.1 && now - stary.stAt >= R.krokMin * MIN;
    const teplota = zmen
        ? { st: stary.st + Math.sign(c - stary.st) * R.krokC, stAt: now, dS: dovod }
        : { st: stary.st, stAt: stary.stAt, dS: stary.dS };
    return { navrh: { ...teplota, ...f }, riziko, noc };
}

export function pridajZaznamSkusky(zaznam, n, { min, st, f, izba }) {
    const z = zaznam.at(-1);
    const rovnaky = z && z[1] === n.st && z[2] === n.f && z[5] === st && z[6] === f;
    if (rovnaky && min - z[0] < 60) return zaznam;
     const novy = [min, n.st, n.f, n.dS, n.dF, st, f, izba];
    return [...zaznam.filter((x) => x[0] > min - R.zaznamDni * 1440), novy].slice(-R.zaznamMax);
}

export function suhrnSkusky(zaznam, min) {
    if (!zaznam.length) return null;
    let [spolu, sDaikinom, rozdiel, appka, clovek] = [0, 0, 0, 0, 0];
    zaznam.forEach((z, i) => {
        const dlho = Math.min((zaznam[i + 1]?.[0] ?? min) - z[0], 120);
        spolu += dlho;
        if (z[2] === 'A') appka += dlho;
        if (z[6] !== 'B') clovek += dlho;
        if (z[5] !== null) {
            sDaikinom += dlho;
            rozdiel += dlho * (z[1] - z[5]);
        }
    });
    if (spolu <= 0) return null;
    return {
        dni: Math.ceil((min - zaznam[0][0]) / 1440),
        rozdiel: sDaikinom ? r1(rozdiel / sDaikinom) : 0,
        autoAppka: Math.round((100 * appka) / spolu),
        autoDaikin: Math.round((100 * clovek) / spolu),
    };
}

export function noveNastavenie(stare, req) {
    const s = stare ?? { ciel: R.cielC, predpoved: null, izba: [] };
    return { ciel: cielZ(req.ciel) ?? s.ciel, predpoved: req.predpoved ?? s.predpoved, izba: req.izba.length ? req.izba : s.izba };
}

const zive = (x, at) => !!x && at - x.at < VONKU.tichoMin * MIN;

const platnostPravidiel = (stary, min) => ({ pravidla: R.pravidla, od: stary?.pravidla === R.pravidla ? (stary.od ?? min) : min });

export function krokSkusky(v) {
    const { nast, krivka, klima, vonku, at, dnes } = v;
    const izba = v.izba && zive(v.izba, at) ? v.izba.t : null;
    const min = Math.floor(at / MIN);
    const verzia = platnostPravidiel(v.stary, min);
    const bez = ( stav) => ({
        stav: { ...verzia, den: dnes, krivka, izba, stav, navrh: null, riziko: null, noc: null, pamat: null },
        zaznam: v.zaznam,
    });
    if (!klima.pow || klima.rezim !== 'kurenie') return bez('nekuri');
    if (!krivka) return bez('ucenie');
    if (!vonku?.a || !zive(vonku, at)) return bez('vonku');
    const polnoc = min - v.minuta;
    const pamat = pamatTeraz(krivka, v.body, { min, dnes, polnoc });
    const r = navrhni(v.stary?.navrh ?? null, {
        ...{ ciel: nast.ciel, izba, vonku, hz: klima.hz ?? 0, pamat, krivka, predpoved: nast.predpoved },
        ...{ now: at, polnocMs: polnoc * MIN, vetra: vetraSa(v.vetrania, min) },
    });
    return {
        stav: { ...verzia, den: dnes, krivka, izba, stav: 'ok', ...r, pamat: r1(pamat) },
        zaznam: pridajZaznamSkusky(v.zaznam, r.navrh, { min, st: klima.stempC, f: klima.ventilator, izba }),
    };
}

export function infoSkusky(nast, s, zaznam, min) {
    const { stav, navrh, riziko, noc, pamat, izba } = s ?? {
        stav: 'ucenie',
        navrh: null,
        riziko: null,
        noc: null,
        pamat: null,
        izba: null,
    };
    const dni = s?.krivka?.n ?? 0;
    return {
        ...{ ciel: nast.ciel, stav, navrh, riziko, noc, dni, pamat, izba },
        zaznam: zmenySkusky(zaznam, min),
        suhrn: suhrnSkusky(
            zaznam.filter((z) => z[0] >= (s?.od ?? 0)),
            min,
        ),
    };
}

export const zmenySkusky = (zaznam, min, hodin = 24) =>
    zaznam.filter((z, i) => {
        const p = zaznam[i - 1];
        return z[0] > min - hodin * 60 && (!p || p[1] !== z[1] || p[2] !== z[2] || p[5] !== z[5] || p[6] !== z[6]);
    });

const RIZIKA = ['nizke', 'stredne', 'vysoke'];
const DOVODY_T = ['krivka', 'predpoved', 'izba', 'prihriatie'];
const DOVODY_F = ['ticho', 'namraza', 'nestiha'];
const cislo = (x) => typeof x === 'number' && Number.isFinite(x);
const cisloAleboNic = (x) => x === null || cislo(x);
const f = (v) => v === 'A' || v === 'B';

const zaznamOk = (z) =>
    Array.isArray(z) &&
    z.length === 8 &&
    cislo(z[0]) &&
    cislo(z[1]) &&
    f(z[2]) &&
    DOVODY_T.includes(z[3]) &&
    DOVODY_F.includes(z[4]) &&
    cisloAleboNic(z[5]) &&
    (z[6] === null || typeof z[6] === 'string') &&
    cisloAleboNic(z[7]);

const navrhZ = (n) =>
    isObj(n) && [n.st, n.stAt, n.fAt].every(cislo) && f(n.f) && DOVODY_T.includes(String(n.dS)) && DOVODY_F.includes(String(n.dF))
        ?  ( (n))
        : null;

const nocZ = (n) => (isObj(n) && cislo(n.t) && RIZIKA.includes(String(n.riziko)) ?  (n) : null);
const suhrnZ = (s) => (isObj(s) && [s.dni, s.rozdiel, s.autoAppka, s.autoDaikin].every(cislo) ?  (s) : null);

export function skuskaZ(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    const ciel = cielZ(o.ciel);
    if (ciel === null || !['ok', 'nekuri', 'vonku', 'ucenie'].includes(o.stav)) return null;
    const navrh = navrhZ(o.navrh);
    const cisloZ = ( x) => (cislo(x) ? x : null);
    return {
        ciel,
        stav: o.stav === 'ok' && !navrh ? 'ucenie' : o.stav,
        navrh,
        riziko: RIZIKA.includes(o.riziko) ? o.riziko : null,
        noc: nocZ(o.noc),
        dni: cisloZ(o.dni) ?? 0,
        pamat: cisloZ(o.pamat),
        izba: cisloZ(o.izba),
        zaznam: Array.isArray(o.zaznam) ? o.zaznam.filter(zaznamOk) : [],
        suhrn: suhrnZ(o.suhrn),
    };
}
