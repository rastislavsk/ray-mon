import { HISTORIA, KLIMA, MINUTES_PER_DAY } from './config.js';
import { skuskaZ } from './klima-riadenie.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { DATE_RE, isObj } from './valid.js';
import { vetranieZ } from './vetranie.js';

const MIN = 60 * 1000;

const REZIMY = { 0: 'auto', 1: 'auto', 7: 'auto', 2: 'susenie', 3: 'chladenie', 4: 'kurenie', 6: 'ventilator' };

export function daikin(text) {
    if (typeof text !== 'string' || !text.startsWith('ret=OK')) return null;
     const o = {};
    for (const kus of text.split(',')) {
        const i = kus.indexOf('=');
        if (i > 0) o[kus.slice(0, i)] = kus.slice(i + 1);
    }
    return o;
}

function cislo(v) {
    if (v === undefined || v === '' || (v.startsWith('-') && !/^-\d/.test(v))) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function teplota(v) {
    const t = cislo(v);
    return t !== null && t >= KLIMA.minC && t <= KLIMA.maxC ? Math.round(t * 10) / 10 : null;
}

function rad(v, n) {
    if (typeof v !== 'string') return null;
    const a = v.split('/').map((x) => cislo(x));
    if (a.length < n || a.slice(0, n).some((x) => x === null || x < 0)) return null;
    return a.slice(0, n).map((x) =>  (x) * KLIMA.jednotkaWh);
}

const spolu = (a, b) => a.map((x, i) => x + b[i]);

export function zHlasenia(raw, stary, nowMs, tz) {
    const o = isObj(raw) ? raw : {};
    const s = daikin(o.s);
    const c = daikin(o.c);
    if (!s || !c || (c.pow !== '0' && c.pow !== '1')) return null;
    const dnes = localDateKey(new Date(nowMs), tz);
    const st = stary ?? null;
    const odp = (v) => daikin(v) ?? {};
    const stavTeraz = teraz(s, c);
    return {
        at: nowMs,
        ...stavTeraz,
        hzR: rozsahHz(st?.hzR, stavTeraz.hz),
        ...ventilatorZ(odp(o.m), st),
        ...hodiny(odp(o.d), dnes, st),
        dni: dniZ(odp(o.w), dnes, st),
        behMin: behZ(odp(o.t), st),
        rok: rokZ(odp(o.r), Number(dnes.slice(0, 4)), st),
        ...zakladZ(odp(o.b), st),
    };
}

function zVypisu(v) {
    if (!v || !/^(2[bd]|3\d)(3\d)*$/i.test(v)) return null;
    const n = Number((v.match(/../g) ?? []).map((x) => String.fromCharCode(parseInt(x, 16))).join(''));
    return Number.isFinite(n) ? n : null;
}

function ventilatorZ(m, st) {
    const ot = zVypisu(m.fan);
    const vymennik = zVypisu(m.hetmp);
    const stare = st?.otMin ?? null;
    return { ot, otMin: ot === null ? stare : Math.min(ot, stare ?? ot), vymennikC: vymennik === null ? null : vymennik / 10 };
}

const rozsahHz = (r, hz) => (hz === null ? (r ?? null) : r ? [Math.min(r[0], hz), Math.max(r[1], hz)] : [hz, hz]);

function teraz(s, c) {
    const mompow = cislo(s.mompow);
    const lamely = cislo(c.f_dir);
    return {
        pow: c.pow === '1',
        rezim: REZIMY[c.mode] ?? 'auto',
        stempC: teplota(c.stemp),
        domaC: teplota(s.htemp),
        vonkuC: teplota(s.otemp),
        hz: cislo(s.cmpfreq),
        w: mompow === null ? null : mompow * KLIMA.jednotkaWh,
        ventilator: c.f_rate || null,
        lamely: lamely === null ? null : lamely > 0,
        chyba: cislo(s.err),
    };
}

function par(o, heat, cool, n) {
    const h = rad(o[heat], n);
    const c = rad(o[cool], n);
    return h && c ? { k: spolu(h, c), c } : null;
}

function hodiny(d, dnes, st) {
    const p = par(d, 'curr_day_heat', 'curr_day_cool', 24);
    if (!p) return hodinyZoStarych(dnes, st);
    const v = par(d, 'prev_1day_heat', 'prev_1day_cool', 24);
    return { hod: { d: dnes, ...p }, vcera: v ? sum(v.k) : null, vh: v ? { d: addDays(dnes, -1), ...v } : (st?.vh ?? null) };
}

function hodinyZoStarych(dnes, st) {
    const hod = st?.hod?.d === dnes ? st.hod : null;
    return { hod, vcera: hod ? (st?.vcera ?? null) : null, vh: st?.vh ?? null };
}

function dniZ(w, dnes, st) {
    const p = par(w, 'week_heat', 'week_cool', 14);
    if (p) return { d: dnes, ...p };
    return st?.dni?.d === dnes ? st.dni : null;
}
function behZ(t, st) {
    const m = cislo(t.today_runtime);
    return m !== null && m >= 0 ? m : (st?.behMin ?? null);
}

function rokZ(r, rok, st) {
    const t = par(r, 'curr_year_heat', 'curr_year_cool', 12);
    const m = par(r, 'prev_year_heat', 'prev_year_cool', 12);
    if (t && m) return { r: rok, k: t.k, c: t.c, kMin: m.k, cMin: m.c };
    return st?.rok?.r === rok ? st.rok : null;
}
function zakladZ(b, st) {
    const wifi = cislo(b.radio1);
    const fw = /^[\d_]+$/.test(b.ver ?? '') ? b.ver.replace(/_/g, '.') : null;
    return { wifi: wifi ?? st?.wifi ?? null, fw: fw ?? st?.fw ?? null };
}

export function pridajBod(body, k, nowMs) {
    const min = Math.floor(nowMs / MIN);
    const posledny = body[body.length - 1];
    if (posledny && min - posledny[0] < KLIMA.bodKrokMin) return body;
    const od = min - KLIMA.bodyDni * MINUTES_PER_DAY;
    const d = ( t) => (t === null ? null : Math.round(t * 10));
    const vent = [k.ot ?? null, k.otMin ?? null, d(k.vymennikC ?? null)];
    const ide = k.pow ? [d(k.stempC), k.ventilator, k.hz, k.hzR?.[0] ?? k.hz, k.hzR?.[1] ?? k.hz, ...vent] : [null];
    const bod =  ([min, d(k.domaC), d(k.vonkuC), k.w, ...ide]);
    return [...body.filter(([m]) => m > od), bod];
}

export const poBode = (k) => ({ ...k, hzR: null, otMin: null });

export function dniKlimy({ stare, k, stary, body }, nowMs, tz) {
    const dnes = localDateKey(new Date(nowMs), tz);
    const vcera = addDays(dnes, -1);
    const presne = k.vh?.d === vcera;
    if (!treba(stare, vcera, presne)) return stare;
    const poDnoch = bodyPoDnoch(stare.length ? body.filter(([m]) => m >= nowMs / MIN - 2 * MINUTES_PER_DAY) : body, tz);
    const hodVcera = presne ? k.vh : hodinyDna(stary, vcera);
    const dni = stare.length ? [vcera] : Array.from({ length: KLIMA.uciDni }, (_, i) => addDays(dnes, -1 - i));
    const nove = dni.flatMap((d) => {
        const z = zaznamDna(d, poDnoch.get(d), sucetDna(k.dni, d), d === vcera ? hodVcera : null);
        return z ? [{ ...z, p: d === vcera && presne }] : [];
    });
    if (!nove.length) return stare;
    const zmenene = new Set(nove.map((x) => x.d));
    return [...stare.filter((x) => !zmenene.has(x.d)), ...nove].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-HISTORIA.dni);
}

function treba(stare, vcera, presne) {
    const ma = stare.find((x) => x.d === vcera);
    return !stare.length || !ma || (!ma.p && presne);
}

const hodinyDna = (st, d) => (st?.hod?.d === d ? st.hod : null);

function sucetDna(dni, d) {
    if (!dni) return null;
    const i = Math.round((Date.parse(dni.d) - Date.parse(d)) / 86400000);
    return i >= 0 && i < dni.k.length ? { e: dni.k[i], c: dni.c[i] } : null;
}

function zaznamDna(d, b, sucet, hod) {
    const teploty = { ...teplotyZBodov(b), ...rezimDna(b) };
    if (hod) return { d, e: sum(hod.k), c: sum(hod.c), h: hod.k, ...teploty };
    const h = b ? hodinyZBodov(b.w, sucet?.e ?? null) : null;
    if (!h && !sucet) return null;
    return { d, e: sucet ? sucet.e : sum( (h)), c: sucet ? sucet.c : null, h, ...teploty };
}

const prazdneHodiny = () => Array.from({ length: 24 }, () => []);
function teplotyZBodov(b) {
    if (!b) return { t: null, n: 0, s: null };
    return { t: priemer(b.t), n: b.t.length, th: b.th.map(priemer), s: priemer(b.s) };
}

function rezimDna(b) {
    if (!b?.r.some((h) => h.length)) return {};
    const cisla = (h, i) => h.flatMap((x) => (typeof x[i] === 'number' ? [ (x[i])] : []));
    const stred = ( i,  delit) => b.r.map((h) => priemer(cisla(h, i).map((x) => x / delit)));
    const nuly = ( i) => b.r.map((h) => (cisla(h, i).length ? cisla(h, i).filter((x) => x === 0).length : null));
    return {
        r: {
            f: b.r.map((h) => najcastejsie(h.map((x) => x[5] ?? null))),
            s: stred(4, 10),
            d: stred(1, 10),
            hz: stred(6, 1),
            hx: b.r.map((h) => (cisla(h, 8).length ? Math.max(...cisla(h, 8)) : null)),
            z: nuly(7),
            o: stred(9, 1),
            v: stred(11, 10),
            oz: nuly(10),
        },
    };
}

function najcastejsie(a) {
     const pocet = new Map();
    for (const x of a) if (x !== null) pocet.set(x, (pocet.get(x) ?? 0) + 1);
    return [...pocet].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}

const sum = (a) => a.reduce((x, y) => x + y, 0);
const priemer = (a) => (a.length ? Math.round((sum(a) / a.length) * 10) / 10 : null);

function bodyPoDnoch(body, tz) {
     const out = new Map();
    for (const bod of body) {
        const [m, , vonku, w, stemp] = bod;
        const at = new Date(m * MIN);
        const d = localDateKey(at, tz);
        let x = out.get(d);
        if (!x) out.set(d, (x = { t: [], th: prazdneHodiny(), s: [], w: prazdneHodiny(), r: Array.from({ length: 24 }, () => []) }));
        const hod = Math.floor(localMinutes(at, tz) / 60);
        if (vonku !== null && stemp !== null) {
            x.t.push(vonku / 10);
            x.th[hod].push(vonku / 10);
        }
        if (typeof stemp === 'number') x.s.push(stemp / 10);
        if (w !== null) x.w[hod].push(w);
        if (typeof bod[5] === 'string') x.r[hod].push(bod);
    }
    return out;
}

function hodinyZBodov(w, e) {
    if (w.every((x) => !x.length)) return null;
    const h = w.map((x) => (x.length ? sum(x) / x.length : 0));
    const k = e !== null && sum(h) > 0 ? e / sum(h) : 1;
    return h.map((x) => Math.round(x * k));
}

export function bodyDna(body, now, tz) {
    const dnes = localDateKey(now, tz);
     const out = [];
    for (const [m, doma, vonku, w, stemp] of body) {
        const d = new Date(m * MIN);
        if (localDateKey(d, tz) !== dnes) continue;
        const t = ( x) => (x === null || stemp === null ? null : x / 10);
        out.push([localMinutes(d, tz), t(doma), t(vonku), w]);
    }
    return out;
}

export function slnkoKlimy(hodK, den) {
    return hodK.map((wh, h) => {
        const s = den?.h[h];
        if (!s || s[0] === null || s[1] === null) return null;
        const bezKlimy = den && den.kd !== undefined && h >= den.kd;
        const prebytok = s[0] * 1000 - (bezKlimy ? s[1] * 1000 : Math.max(0, s[1] * 1000 - wh));
        const slnko = Math.round(Math.min(wh, Math.max(0, prebytok)));
        return [slnko, wh - slnko];
    });
}

export function klimaStavZ(raw) {
    if (!isObj(raw) || typeof raw.at !== 'number' || typeof raw.pow !== 'boolean' || typeof raw.rezim !== 'string') return null;
    const n = ( v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const rezim =  (raw.rezim);
    return {
        at: raw.at,
        pow: raw.pow,
        rezim: Object.values(REZIMY).includes(rezim) ? rezim : 'auto',
        stempC: n(raw.stempC),
        domaC: n(raw.domaC),
        vonkuC: n(raw.vonkuC),
        hz: n(raw.hz),
        w: n(raw.w),
        ventilator: typeof raw.ventilator === 'string' ? raw.ventilator : null,
        lamely: typeof raw.lamely === 'boolean' ? raw.lamely : null,
        chyba: n(raw.chyba),
        behMin: n(raw.behMin),
        hod: datovanyZ(raw.hod, 24),
        vcera: n(raw.vcera),
        dni: datovanyZ(raw.dni, 14),
        rok: rokStavZ(raw.rok),
        wifi: n(raw.wifi),
        fw: typeof raw.fw === 'string' ? raw.fw : null,
        body: Array.isArray(raw.body) ? raw.body.filter(bodOk) : [],
        zdroje: Array.isArray(raw.zdroje) && raw.zdroje.length === 24 ? raw.zdroje.map(zdrojZ) : [],
        riadenie: skuskaZ(raw.riadenie),
        vetranie: vetranieZ(raw.vetranie),
    };
}

const radZ = (v, n) => (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? v : null);

function datovanyZ(o, n) {
    if (!isObj(o) || typeof o.d !== 'string' || !DATE_RE.test(o.d)) return null;
    const k = radZ(o.k, n);
    const c = radZ(o.c, n);
    return k && c ? { d: o.d, k, c } : null;
}

function rokStavZ(o) {
    if (!isObj(o) || typeof o.r !== 'number') return null;
    const [k, c, kMin, cMin] = [o.k, o.c, o.kMin, o.cMin].map((v) => radZ(v, 12));
    return k && c && kMin && cMin ? { r: o.r, k, c, kMin, cMin } : null;
}
const bodOk = (b) =>
    Array.isArray(b) &&
    b.length === 4 &&
    typeof b[0] === 'number' &&
    b.slice(1).every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)));

const zdrojZ = (z) =>
    Array.isArray(z) && z.length === 2 && z.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= 0) ? [z[0], z[1]] : null;

export const klimaSpojena = (k, nowMs) => nowMs - k.at <= KLIMA.tichoMin * MIN;

export const klimaUkaz = (k, nowMs) => !!k && nowMs - k.at < KLIMA.ukazHod * 60 * MIN;
