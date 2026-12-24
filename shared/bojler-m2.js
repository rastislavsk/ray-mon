import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { minutesToTimeStr } from './format.js';
import { weekdayOf } from './tariff.js';
import { DATE_RE, isObj } from './valid.js';

const M = BOJLER_M2;
const MIN = 60 * 1000;
const HOD = 60 * MIN;
const STVRT = BOJLER_TERMIN.stvrtMin;
const STVRTI = MINUTES_PER_DAY / STVRT;

const orez = (x, a, b) => Math.min(b, Math.max(a, x));
const r1 = (x) => Math.round(x * 10) / 10;

export const kapacita = (objemL) => objemL * M.whNaLiterC;

export const teploWh = (objemL, tC, ts) => Math.max(0, kapacita(objemL) * (tC - ts));

export const stavZaciatok = (at) => ({
    E: 0,
    at,
    e: null,
    w: 0,
    k: M.kWnaC,
    ts: M.studenaC,
    tt: null,
    kotva: null,
    odbery: [],
    okno: [],
    poOdbere: null,
    pokoj: null,
    drobne: M.drobneWhH,
    tAt: 0,
});

export const vikend = (d) => weekdayOf(d) >= 6;

export const cielTeploty = (hranica, s) => hranica ?? s.tt ?? M.cielC;

export function studenaVoda(dni, dnes) {
    const od = addDays(dnes, -M.studenaDni);
    const t = dni.filter((x) => x.d > od && x.d <= dnes && typeof x.t === 'number').map((x) =>  (x.t));
    const min = t.length < M.studenaMinDni ? Math.min(M.studenaC, ...t) : Math.min(...t);
    return orez(min, M.studenaRozsah[0], M.studenaRozsah[1]);
}

function dodane(s, h, hod) {
    const zPrikonu = Math.max(0, s.w) * hod;
    if (h.eWh === null || s.e === null) return zPrikonu;
    const d = h.eWh - s.e;
    return d >= 0 && d <= M.maxW * hod + 50 ? d : zPrikonu;
}

export const straty = (s, E, objemL, hod) => s.k * Math.max(0, s.ts + E / kapacita(objemL) - M.okolieC) * hod;

export function kotvaPlny(s, dni, at, plny, tz) {
    let nove = dni;
    let drobne = s.drobne;
    if (s.kotva) {
        const spotreba = Math.max(0, s.kotva.E + s.kotva.dod - s.kotva.str - plny);
        const hod = (at - s.kotva.at) / HOD;
        const n = s.odbery.length;
        const m = n ? Math.min(spotreba, s.drobne * hod) : spotreba;
        if (!n && hod >= 3) drobne = orez(s.drobne + M.ucenie * (spotreba / hod - s.drobne), 0, 300);
        const kazdy = n ? (spotreba - m) / n : 0;
        for (const o of s.odbery) {
            const min = localMinutes(new Date(o), tz);
            nove = pripis(nove, o, tz, (d) => ({ ...d, o: d.o.map(([m, w]) => (m === min ? [m, Math.round(kazdy)] : [m, w])) }));
        }
        nove = pripis(nove, at, tz, (d) => ({ ...d, m: Math.round(d.m + m) }));
    }
    return { s: { ...s, E: plny, drobne, kotva: { at, E: plny, dod: 0, str: 0 }, odbery: [] }, dni: nove };
}

function pripis(dni, at, tz, fn) {
    const d = localDateKey(new Date(at), tz);
    const stary = dni.find((x) => x.d === d) ?? { d, v: vikend(d), o: [], m: 0 };
    return [...dni.filter((x) => x.d !== d), fn(stary)].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-M.dni);
}

export function krokM2(s0, dni, h, n) {
    const s = { ...s0, ts: studenaVoda(dni, localDateKey(new Date(h.at), n.tz)) };
    const hod = orez((h.at - s.at) / HOD, 0, 24);
    const dod = dodane(s, h, hod);
    const str = straty(s, s.E, n.objemL, hod);
    const cielT = cielTeploty(n.hranica, s);
    const plny = teploWh(n.objemL, cielT, s.ts);
    const x = {
        ...s,
        E: orez(s.E + dod - str, 0, Math.max(plny, s.E)),
        at: h.at,
        e: h.eWh,
        w: h.rele ? h.w : 0,
        kotva: s.kotva ? { ...s.kotva, dod: s.kotva.dod + dod, str: s.kotva.str + str } : null,
        vrstvy: dod > 5 ? false : s.vrstvy === true,
    };
    const r = h.t === null ? { s: x, dni } : sTeplotou(x, dni, { at: h.at, t: h.t }, { ...n, cielT, dod });
    return s.w >= BOJLER.hotovoW && h.rele && h.w < BOJLER.hotovoW ? poVypnuti(r.s, r.dni, h, n) : r;
}

function sTeplotou(s, dni, h, n) {
    const tMin = Math.round(h.t * 10) / 10;
    let nove = pripis(dni, h.at, n.tz, (d) => (typeof d.t === 'number' && d.t <= tMin ? d : { ...d, t: tMin }));
    const plny = teploWh(n.objemL, n.cielT, s.ts);
    const zCidla = teploWh(n.objemL, Math.min(h.t, n.cielT), s.ts);
    let E = Math.max(s.E, zCidla);
    if (n.dod <= 5 && !s.vrstvy) E = Math.min(E, zCidla + M.rozchodPodiel * plny);
    if (h.t < n.cielT - M.kotvaC) E = Math.min(E, M.nedohriataPodiel * plny);
    const r = teplota({ ...s, E }, h, n);
    if (r.odber) nove = pripis(nove, h.at, n.tz, (d) => ({ ...d, o: [...d.o, [localMinutes(new Date(h.at), n.tz), 0]] }));
    return r.plny ? kotvaPlny(r.s, nove, h.at, teploWh(n.objemL, n.cielT, r.s.ts), n.tz) : { s: r.s, dni: nove };
}

function poVypnuti(s, dni, h, n) {
    const x = { ...s, tt: h.t !== null && h.t >= BOJLER.vodaMinC ? h.t : s.tt };
    return kotvaPlny(x, dni, h.at, teploWh(n.objemL, cielTeploty(n.hranica, x), x.ts), n.tz);
}

function teplota(s, { at, t }, { cielT, objemL, dod }) {
    const okno = [...s.okno.filter(([a]) => at - a <= M.odberMin * MIN),  ([at, t])];
    const predtym = s.okno.length ? s.okno[s.okno.length - 1][1] : null;
    const hore = Math.max(...okno.map(([, x]) => x));
    const nedavno = s.odbery.some((o) => at - o <= M.odberMin * MIN) || (s.poOdbere !== null && at - s.poOdbere.at <= M.odberMin * MIN);
    const odber = hore - t >= M.odberC && !nedavno;
    let x = { ...s, okno, tAt: at };
    x = { ...x, poOdbere: s.poOdbere && at - s.poOdbere.at <= 3 * HOD ? s.poOdbere : null };
    x = { ...x, ...ucStraty(x, { at, t }, { cielT, objemL }, dod > 5 || odber) };
    if (odber) {
        const zvysok = (1 - M.podielPodCidlom) * teploWh(objemL, hore, x.ts);
        x = { ...x, E: Math.min(x.E, zvysok), odbery: [...x.odbery, at], poOdbere: { at, min: t }, vrstvy: true };
    }
    const plny = t >= cielT - M.kotvaC && ((predtym !== null && predtym < cielT - M.kotvaC) || !s.kotva);
    return { s: x, plny, odber };
}

function ucStraty(s, { at, t }, { cielT, objemL }, rusi) {
    const p = s.pokoj;
    const hod = p ? (at - p.at) / HOD : 0;
    const k = p && (rusi || hod >= 8) ? kZPokoja(s.k, p, { t, hod, cielT, objemL }) : s.k;
    if (rusi) return { k, pokoj: null };
    return { k, pokoj: !p || hod >= 8 ? { at, t } : p };
}

function kZPokoja(k, p, { t, hod, cielT, objemL }) {
    const pokles = (p.t - t) / Math.max(hod, 1e-9);
    if (hod < M.pokojMinH || p.t < cielT - 5 || pokles < 0.1 || pokles > M.stratyMaxC) return k;
    const zMerania = (pokles * kapacita(objemL)) / Math.max(1, (p.t + t) / 2 - M.okolieC);
    return r1(orez(k + M.ucenie * (zMerania - k), M.kRozsah[0], M.kRozsah[1]));
}

function kvantil(hodnoty, q) {
    const s = [...hodnoty].sort((a, b) => a[0] - b[0]);
    const spolu = s.reduce((a, [, w]) => a + w, 0);
    let acc = 0;
    for (const [x, w] of s) {
        acc += w;
        if (acc >= q * spolu - 1e-9) return x;
    }
    return s[s.length - 1][0];
}

export function profilM2(dni, dnes) {
    const vaha = ( d) => 0.5 ** ((Date.parse(dnes) - Date.parse(d)) / 86400000 / M.polcasDni);
    const pre = ( v) => {
        const vlastne = dni.filter((x) => x.v === v && x.d <= dnes);
        return udalosti(v && vlastne.length < M.minVikend ? dni.filter((x) => !x.v && x.d <= dnes) : vlastne, vaha);
    };
    return { prac: pre(false), vik: pre(true), dni: dni.length };
}

function udalosti(dni, vaha) {
    const spolu = dni.reduce((a, x) => a + vaha(x.d), 0);
    if (!spolu) return [];
    const blizko = ( x,  c) => x.o.some(([m]) => Math.abs(m - c) <= M.oknoMin);
    const f = Array.from({ length: 48 }, (_, i) => dni.reduce((a, x) => a + (blizko(x, i * 30 + 15) ? vaha(x.d) : 0), 0) / spolu);
    return useky(f).flatMap(([i, j]) => udalost(dni, vaha, f, i, j));
}

function useky(f) {
    const casto = ( i) => i >= 0 && i < f.length && f[i] >= M.pohodlie - 1e-9;
     const out = [];
    for (let i = 0; i < f.length; i++) {
        if (!casto(i) || casto(i - 1) || casto(i - 2)) continue;
        let j = i;
        while (casto(j + 1) || casto(j + 2)) j++;
        out.push([i, j]);
    }
    return out;
}

function udalost(dni, vaha, f, i, j) {
    const od = i * 30 + 15 - M.oknoMin;
    const doM = j * 30 + 15 + M.oknoMin;
    const casy = dni.flatMap((x) =>
        x.o.filter(([m]) => m >= od && m <= doM).map(([m]) =>  ([m, vaha(x.d)])),
    );
    const sucty = dni.flatMap((x) => {
        const wh = x.o.filter(([m]) => m >= od && m <= doM).reduce((a, [, w]) => a + w, 0);
        return wh > 0 ? [ ([wh, vaha(x.d)])] : [];
    });
    if (!casy.length) return [];
    return [
        {
            od: Math.floor(kvantil(casy, 0.1) / STVRT) * STVRT,
            do: Math.min(MINUTES_PER_DAY, Math.ceil((kvantil(casy, 0.9) + 30) / STVRT) * STVRT),
            wh: sucty.length ? Math.round(kvantil(sucty, M.kvantil)) : 0,
            f: Math.round(Math.max(...f.slice(i, j + 1)) * 100) / 100,
        },
    ];
}

export const rezerva = (p, cidloMlci) => (p.dni < M.istychDni ? M.rezervaStartWh : M.rezervaWh) * (cidloMlci ? 2 : 1);

export function poziadavky(v, q0) {
    const dnes = localDateKey(new Date(v.now), v.tz);
    const koniec = q0 + (M.horizontH * 60) / STVRT;
    const rez = rezerva(v.profil, v.cidloMlci);
    const nic = !v.profil.prac.length && !v.profil.vik.length;
    const termin = v.rezim === 'istota' || nic;
     const out = [];
    for (let off = 0; off * STVRTI < koniec; off++) {
        for (const u of vikend(addDays(dnes, off)) ? v.profil.vik : v.profil.prac)
            if (u.wh > 0)
                out.push({
                    q: off * STVRTI + u.od / STVRT,
                    wh: Math.min(u.wh + rez, v.plny),
                    minie: Math.min(u.wh, v.plny),
                    druh: 'odber',
                });
        if (termin && !(off === 0 && v.terminDnes))
            out.push({ q: off * STVRTI + v.terminMin / STVRT, wh: v.plny, minie: 0, druh: 'termin' });
    }
    return out.filter((r) => r.q > q0 && r.q < koniec).sort((a, b) => a.q - b.q);
}

export function planM2(v) {
    const q0 = Math.floor(localMinutes(new Date(v.now), v.tz) / STVRT);
    const N = (M.horizontH * 60) / STVRT;
    const p = { v, q0, N, req: poziadavky(v, q0), krokWh: (v.prikonW * STVRT) / 60 };
    const ceny = cenyPlanu(v, q0, N);
     const vybrate = new Set();
     const vzdane = new Set();
     const zbytocne = new Map();
    let sim = simuluj(p, vybrate);
    for (let krok = 0; krok < 4 * N; krok++) {
        const chyba = p.req.find((r) => !vzdane.has(r) && (sim.pred.get(r) ?? 0) < Math.min(r.wh, v.plny - p.krokWh) - 1);
        if (!chyba) break;
        const preskoc = zbytocne.get(chyba) ?? new Set();
        const naj = najlacnejsia(p, ceny, chyba.q - q0, (i) => vybrate.has(i) || preskoc.has(i) || sim.E[i] > v.plny - p.krokWh / 2);
        if (naj < 0) {
            vzdane.add(chyba);
            continue;
        }
        vybrate.add(naj);
        const nova = simuluj(p, vybrate);
        const krokWh = p.krokWh;
        if ((nova.pred.get(chyba) ?? 0) - (sim.pred.get(chyba) ?? 0) < krokWh * 0.3) {
            vybrate.delete(naj);
            zbytocne.set(chyba, preskoc.add(naj));
        } else sim = nova;
    }
    return { q0, stvrte: [...vybrate].map((i) => q0 + i).sort((x, y) => x - y), nestihne: [...vzdane], poziadavky: p.req, E: sim.E };
}

function cenyPlanu(v, q0, N) {
    const pKw = v.prikonW / 1000;
    return Array.from({ length: N }, (_, i) => {
        const a = q0 + i;
        if (v.vt?.[a % STVRTI] === 1) return Infinity;
        if (!v.vstupy) return 1;
        const slnko = a < STVRTI ? Math.min(1, (v.vstupy.free[a % STVRTI] * BOJLER_TERMIN.neistota) / pKw) : 0;
        return slnko * (v.vstupy.slnko ?? 0) + (1 - slnko) * v.vstupy.cena[a % STVRTI];
    });
}

function najlacnejsia({ v }, ceny, r, vynechaj) {
    const lambda = v.s.k / kapacita(v.objemL);
    const cenaPre = ( i) => ceny[i] * (1 + (lambda * (r - i) * STVRT) / 60);
    let naj = -1;
    for (let i = 0; i < r; i++) if (Number.isFinite(ceny[i]) && !vynechaj(i) && (naj < 0 || cenaPre(i) <= cenaPre(naj) + 1e-9)) naj = i;
    return naj;
}

function simuluj({ v, q0, N, req, krokWh }, vybrate) {
    let E = v.s.E;
     const out = [];
     const pred = new Map();
    const hod = STVRT / 60;
    for (let i = 0; i < N; i++) {
        for (const r of req) if (r.q === q0 + i) pred.set(r, E);
        out.push(E);
        for (const r of req) if (r.q === q0 + i) E -= r.minie;
        if (vybrate.has(i)) E = Math.min(Math.max(E, v.plny), E + krokWh);
        E = Math.max(0, E - straty(v.s, E, v.objemL, hod) - v.s.drobne * hod);
    }
    return { E: out, pred };
}

export function rozhodniM2(v) {
    if (v.rucne) return { zapni: v.rele, slnkom: false, dovod: 'rucne' };
    const krokWh = (v.prikonW * STVRT) / 60;
    const plnyOdhad = v.E >= v.plny - krokWh;
    if (!v.vt && planHreje(v, krokWh)) return { zapni: true, slnkom: false, dovod: 'plan' };
    if (slnkoHreje(v)) return { zapni: true, slnkom: plnyOdhad, dovod: 'slnko' };
    if (!v.vt && v.pod && !v.nahriata) return { zapni: true, slnkom: false, dovod: 'najnizsia' };
    return { zapni: false, slnkom: false, dovod: dovodVypnuteho(v, plnyOdhad, krokWh) };
}

function dovodVypnuteho(v, plnyOdhad, krokWh) {
    const plny = plnyOdhad || (v.cidlo && v.nahriata);
    if (!plny && vtBrani(v, krokWh)) return 'vt';
    if (v.bezSlnka && v.planTeraz && !v.vt && !plny) return 'bezSlnka';
    return plny ? 'plny' : 'caka';
}

const vtBrani = (v, krokWh) => v.vt && (planHreje(v, krokWh) || (v.pod && !v.nahriata));

const planHreje = (v, krokWh) => {
    const teraz = v.planTeraz && !v.bezSlnka;
    return v.cidlo ? (teraz || v.dohrev) && !v.nahriata : teraz && v.E < v.plny - (v.rele ? 0 : krokWh / 2);
};

function slnkoHreje(v) {
    const prah = (v.rele ? M.slnkoVypPodiel : M.slnkoPodiel) * (v.prikonW / 1000);
    return v.prebytokKw !== null && v.prebytokKw >= prah - 1e-9 && v.E < Math.min(v.strop, v.plny + v.spotreba24);
}

export const podNajnizsou = (t, najnizsiaC, drzi) => t !== null && (t < najnizsiaC || (drzi && t < najnizsiaC + BOJLER.vodaHystC));

export function pridajZaznam(zoznam, z) {
    const posl = zoznam[zoznam.length - 1];
    if (posl && z[0] - posl[0] < M.historiaKrokMin && posl[3] === z[3] && posl[4] === z[4]) return zoznam;
    return [...zoznam.filter((x) => z[0] - x[0] < M.historiaH * 60), z];
}

export const DOVODY_M2 = ['plan', 'slnko', 'plny', 'caka', 'hranica', 'rucne', 'najnizsia', 'bezSlnka', 'vt'];

export function historiaM2Z(raw) {
    if (!Array.isArray(raw)) return [];
    const num = ( x) => typeof x === 'number' && Number.isFinite(x);
    const dovody = DOVODY_M2;
    return raw.filter(
        (x) =>
            Array.isArray(x) &&
            x.length === 5 &&
            num(x[0]) &&
            num(x[1]) &&
            (x[2] === null || num(x[2])) &&
            (x[3] === 0 || x[3] === 1) &&
            dovody.includes(x[4]),
    );
}

export function stabilitaPlanu(stara, stvrte, q0, eq0, at) {
     const out = {};
    for (const i of [0, 1]) if (stvrte.includes(q0 + i)) out[eq0 + i] = typeof stara?.[eq0 + i] === 'number' ? stara[eq0 + i] : at;
    return out;
}

export function startPlanu(stab, eq0, at) {
    const od = stab[eq0];
    const vStvrti = (at - eq0 * STVRT * MIN) / MIN;
    return typeof od === 'number' && at - od >= M.stabilMin * MIN - 1 && vStvrti < M.startDoMin;
}

export function dohrevPovoleny(stvrte, poziadavky, q0) {
    const r = poziadavky.find((p) => p.q > q0);
    return !!r && !stvrte.some((q) => q > q0 && q < r.q);
}

export const podielSlnka = (vstupy, q, prikonW) =>
    vstupy && q >= 0 && q < STVRTI ? Math.min(1, ((vstupy.free[q] ?? 0) * BOJLER_TERMIN.neistota) / Math.max(0.1, prikonW / 1000)) : 0;

export const slnecna = (vstupy, q, prikonW) => podielSlnka(vstupy, q, prikonW) >= M.slnkoPlanPodiel - 1e-9;

export const jeSlnko = (prebytokKw, prikonW, rele) =>
    prebytokKw !== null && prebytokKw >= (rele ? M.slnkoDrzPodiel : M.slnkoOverPodiel) * (prikonW / 1000) - 1e-9;

export const nasobokTeraz = (o, at) => (o ? 1 + (o.k - 1) * Math.max(0, 1 - (at - o.at) / (BOJLER_TERMIN.korekciaMin * MIN)) : 1);

export function ucOpravu(stara, { at, meranieAt, prebytokKw, cakanyKw }) {
    if (prebytokKw === null || cakanyKw === null || cakanyKw < BOJLER_TERMIN.korekciaOdKw || stara?.m === meranieAt) return stara ?? null;
    const r = orez(Math.max(0, prebytokKw) / cakanyKw, 0, BOJLER_TERMIN.korekciaMax);
    const k = stara ? nasobokTeraz(stara, at) + M.korekciaUcenie * (r - nasobokTeraz(stara, at)) : r;
    return { k: Math.round(k * 1000) / 1000, at, m: meranieAt };
}

export function opraveneVstupy(vstupy, k, q0, bez) {
    if (!vstupy || (Math.abs(k - 1) < 1e-9 && !bez.length)) return vstupy;
    const free = vstupy.free.map((f, q) => {
        if (bez.includes(q)) return 0;
        if (q < q0) return f;
        const vaha = Math.max(0, 1 - ((q - q0) * STVRT) / BOJLER_TERMIN.korekciaMin);
        return Math.round(f * (1 + (k - 1) * vaha) * 1000) / 1000;
    });
    return { ...vstupy, free };
}

export function opravaZ(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    return [o.k, o.at, o.m].every((x) => typeof x === 'number' && Number.isFinite(x)) ?  (raw) : null;
}

export function bezSlnkaZ(raw, d) {
    if (!isObj(raw)) return [];
    const o =  (raw);
    return o.d === d && Array.isArray(o.q) ? o.q.filter((q) => Number.isInteger(q) && q >= 0 && q < STVRTI) : [];
}

export function stabilitaZ(raw) {
    if (!isObj(raw)) return {};
     const out = {};
    for (const [q, v] of Object.entries( (raw)))
        if (typeof v === 'number' && Number.isFinite(v)) out[q] = v;
    return out;
}

export const spotreba24 = (req, q0, drobne) =>
    req.filter((r) => r.q - q0 < (24 * 60) / STVRT).reduce((a, r) => a + r.minie, 0) + drobne * 24;

export function stavM2Z(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    const num = ( x) => typeof x === 'number' && Number.isFinite(x);
    if (!num(o.E) || !num(o.at) || !num(o.k) || !num(o.ts) || !num(o.drobne)) return null;
    return  (raw);
}

export function dniM2Z(raw) {
    if (!Array.isArray(raw)) return [];
    const num = ( x) => typeof x === 'number' && Number.isFinite(x);
    return raw.filter(
        (x) =>
            isObj(x) &&
            typeof x.d === 'string' &&
            DATE_RE.test(x.d) &&
            typeof x.v === 'boolean' &&
            num(x.m) &&
            Array.isArray(x.o) &&
            x.o.every(( p) => Array.isArray(p) && p.length === 2 && p.every(num)) &&
            (x.t === undefined || num(x.t)),
    );
}

export function zaciatokM2(v) {
    const body = v.bt
        .filter((b) => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]))
        .map(([m, t]) =>  ([m * MIN, t / 10]))
        .sort((a, b) => a[0] - b[0]);
    if (!body.length) return { s: stavZaciatok(v.now), dni: [] };
    const hreje = body.map(([, t], i) => i > 0 && t - body[i - 1][1] >= 0.3 && body[i][0] - body[i - 1][0] <= 10 * MIN);
     const krokov = new Map();
    body.forEach(([at], i) => {
        if (hreje[i]) krokov.set(localDateKey(new Date(at), v.tz), (krokov.get(localDateKey(new Date(at), v.tz)) ?? 0) + 1);
    });
    const whDna = new Map(v.bdn.map((x) => [x.d, x.wh]));
    let s = stavZaciatok(body[0][0]);
     let dni = [];
    let e = 0;
    body.forEach(([at, t], i) => {
        const d = localDateKey(new Date(at), v.tz);
        const wh = hreje[i] ? (whDna.get(d) ?? 0) / (krokov.get(d) ?? 1) : 0;
        e += wh;
        const koniec = !hreje[i] && i > 1 && hreje[i - 1] && hreje[i - 2] && t >= BOJLER.vodaMinC;
        const w = hreje[i] ? (wh * HOD) / Math.max(MIN, at - body[i - 1][0]) : 0;
        if (koniec) s = { ...s, w: Math.max(s.w, BOJLER.hotovoW) };
        ({ s, dni } = krokM2(s, dni, { at, eWh: e, w, rele: hreje[i] || koniec, t }, { objemL: v.objemL, hranica: v.hranica, tz: v.tz }));
    });
    return { s: { ...s, e: null, w: 0, at: v.now }, dni };
}

export const slnkoZ = (c) =>
    typeof c === 'number' && Number.isInteger(c) && c >= M.slnkoMinC && c <= M.slnkoMaxC && c % M.slnkoKrokC === 0 ? c : null;

export const posunSlnko = (c, smer) => Math.min(M.slnkoMaxC, Math.max(M.slnkoMinC, c + smer * M.slnkoKrokC));

export const najnizsiaZ = (c) =>
    typeof c === 'number' && Number.isInteger(c) && c >= M.najnizsiaMinC && c <= M.najnizsiaMaxC && c % M.najnizsiaKrokC === 0 ? c : null;

export const posunNajnizsiu = (c, smer) => Math.min(M.najnizsiaMaxC, Math.max(M.najnizsiaMinC, c + smer * M.najnizsiaKrokC));

export function nastavenieM2Z(raw) {
    const o = isObj(raw) ?  (raw) : {};
    return {
        rezim: o.rezim === 'ucenie' ? 'ucenie' : 'istota',
        slnkoC: slnkoZ(o.slnkoC) ?? M.slnkoC,
        najnizsiaC: najnizsiaZ(o.najnizsiaC) ?? M.najnizsiaC,
    };
}

export function menoOdberu(min) {
    if (min < 9 * 60) return 'ráno';
    if (min < 15 * 60) return 'na obed';
    if (min < 17 * 60) return 'poobede';
    if (min < 22 * 60) return 'večer';
    return 'v noci';
}

const PRED =  ({
    ráno: 'ránom',
    'na obed': 'obedom',
    poobede: 'poobedím',
    večer: 'večerom',
    'v noci': 'nocou',
});
const DO =  ({
    ráno: 'rána',
    'na obed': 'obeda',
    poobede: 'poobedia',
    večer: 'večera',
    'v noci': 'noci',
});

export const predOdberom = (min) => PRED[menoOdberu(min)];
export const doOdberu = (min) => DO[menoOdberu(min)];

export function odhadPct({ E, plny, stvrte, q0, qOdber, krokWh }) {
    if (plny <= 0) return 0;
    const n = stvrte.filter((q) => q >= q0 && q < qOdber).length;
    return Math.round((100 * Math.min(plny, E + n * krokWh)) / plny);
}

export function pctNestihne({ E, plny, stvrte, q0, minulo, qTermin, krokWh }) {
    if (plny <= 0 || qTermin <= q0) return null;
    const n = stvrte.filter((q) => q >= q0 && q < qTermin).length - (stvrte.includes(q0) ? minulo / STVRT : 0);
    const bude = E + n * krokWh;
    return bude < plny - 1.5 * krokWh ? Math.round((100 * bude) / plny) : null;
}

export function blokPlanu(stvrte, teraz) {
    const q = [...stvrte].sort((a, b) => a - b).filter((x) => (x + 1) * STVRT > teraz);
    if (!q.length) return null;
    let k = 0;
    while (k + 1 < q.length && q[k + 1] === q[k] + 1) k++;
    return [q[0] * STVRT, (q[k] + 1) * STVRT];
}

export function planDoLogu(stvrte, poziadavky, q0) {
    const cas = ( q) => `${q >= STVRTI ? '+1 ' : ''}${minutesToTimeStr(((q % STVRTI) * STVRT) % MINUTES_PER_DAY)}`;
    const kwh = ( wh) => (Math.round(wh / 100) / 10).toFixed(1);
     const useky = [];
    const q = stvrte.filter((x) => x >= q0).sort((a, b) => a - b);
    for (let i = 0; i < q.length; i++) {
        let j = i;
        while (j + 1 < q.length && q[j + 1] === q[j] + 1) j++;
        useky.push(`${cas(q[i])}-${cas(q[j] + 1).replace('+1 ', '')}`);
        i = j;
    }
    return { useky, poziadavky: poziadavky.filter((r) => r.q > q0).map((r) => `${cas(r.q)} ${r.druh} ${kwh(r.minie)}/${kwh(r.wh)} kWh`) };
}
