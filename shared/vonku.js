import { HISTORIA, IZBA, MINUTES_PER_DAY, PANEL_DNI, VONKU } from './config.js';
import { dayNameShort, fmt1, minutesToTimeStr } from './format.js';
import { menaShelly } from './shelly-mena.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { ciarySkaly, krokSkaly, PANEL_TEXTS } from './teraz-panel.js';
import { ktoMlci, TICHO_TEXTS } from './ticho.js';
import { isObj, objs } from './valid.js';

const MIN = 60e3;
const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const r1 = (n) => Math.round(n * 10) / 10;
const ADRESA = /^[0-9a-f:]{12,17}$/i;

function paketZ(x, nowMs) {
    if (typeof x.a !== 'string' || !ADRESA.test(x.a)) return null;
    if (!vRozsahu(x.t, VONKU.minC, VONKU.maxC) || !vRozsahu(x.h, 0, 100) || !vRozsahu(x.s, 0, 600)) return null;
    return {
        a: x.a.toLowerCase(),
        at: nowMs - Math.round(x.s * 1000),
        t: r1(x.t),
        rh: Math.round(x.h),
        bat: vRozsahu(x.b, 0, 100) ? Math.round(x.b) : null,
        r: vRozsahu(x.r, -127, 20) ? Math.round(x.r) : -127,
        k: x.k === true,
    };
}

export function hlasenieVonkuZ(raw, nowMs) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    if (typeof o.id !== 'string' || !o.id) return null;
    const n = objs(o.n)
        .slice(0, VONKU.maxPaketov)
        .flatMap((x) => paketZ(x, nowMs) ?? []);
    return { id: o.id.slice(0, 64), meno: typeof o.m === 'string' ? o.m.slice(0, 40) : '', bt: o.bt !== false, sif: o.x === true, n };
}

export const vonkuTicho = (s, nowMs) => nowMs - s.at > VONKU.tichoMin * MIN;

function sparuj(z, h, izba, nowMs) {
    const stlaceny = h.n.find((x) => x.k && x.a !== izba);
    return stlaceny && (!z.a || vonkuTicho(z, nowMs)) ? stlaceny.a : z.a;
}

function krokIzby(z, h, nowMs) {
    if (!z.izba) return { izba: undefined, meranie: null };
    const stlaceny = nowMs < z.izba.po ? h.n.find((x) => x.k && x.a !== z.a) : undefined;
    const izba = stlaceny ? { a: stlaceny.a, at: 0, po: 0 } : z.izba;
    const m = h.n.find((x) => x.a === izba.a);
    return m && m.at > izba.at ? { izba: { ...izba, at: m.at }, meranie: m } : { izba, meranie: null };
}

const prazdny = () => ({ a: null, at: 0, t: 0, rh: 0, bat: null, gw: {} });

export function parujIzbu(stary, nowMs) {
    const z = stary ?? prazdny();
    return { ...z, izba: { a: z.izba?.a ?? null, at: z.izba?.at ?? 0, po: nowMs + IZBA.parujMin * MIN } };
}

function brany(z, h, m, nowMs) {
    const stara = z.gw[h.id];
    const nova = { meno: h.meno, vid: nowMs, at: m?.at ?? stara?.at ?? 0, r: m?.r ?? stara?.r ?? null, bt: h.bt, sif: h.sif };
    const ine = Object.entries(z.gw)
        .filter(([id, g]) => id !== h.id && nowMs - g.vid < VONKU.branaDni * MINUTES_PER_DAY * MIN)
        .sort((a, b) => b[1].vid - a[1].vid)
        .slice(0, VONKU.maxBran - 1);
    return Object.fromEntries([[h.id, nova], ...ine]);
}

export function krokVonku(stary, h, nowMs) {
    const z = stary ?? prazdny();
    const { izba, meranie } = krokIzby(z, h, nowMs);
    const a = sparuj(z, h, izba?.a, nowMs);
    const vIzbe = izba ? { izba } : {};
    const m = h.n.find((x) => x.a === a);
    const gw = brany(z, h, m, nowMs);
    if (!m || m.at <= z.at) return { stav: { ...z, a, gw, ...vIzbe }, nove: false, izba: meranie };
    const bat = m.bat ?? (a === z.a ? z.bat : null);
    return { stav: { a, at: m.at, t: m.t, rh: m.rh, bat, gw, ...vIzbe }, nove: true, izba: meranie };
}

export function pridajBodVonku(body, s) {
    const min = Math.floor(s.at / MIN);
    const posl = body.at(-1);
    if (posl && min - posl[0] < VONKU.bodMin) return body;
    return [...body.filter((b) => b[0] > min - VONKU.bodyHod * 60), [min, Math.round(s.t * 10), s.rh]];
}

const priemer = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);

function denZBodov(d, bb) {
    const hodiny = ( i) =>
        Array.from({ length: 24 }, (_, h) => priemer(bb.filter(([x]) => x === h).map(([, b]) => b[i])));
    const t = bb.map(([, b]) => b[1]);
    return {
        d,
        t: hodiny(1).map((x) => (x === null ? null : x / 10)),
        rh: hodiny(2),
        lo: Math.min(...t) / 10,
        hi: Math.max(...t) / 10,
    };
}

export function dniVonku(dni, body, nowMs, tz) {
    const dnes = localDateKey(new Date(nowMs), tz);
    const ma = new Set(dni.map((x) => x.d));
     const poDnoch = new Map();
    for (const b of body) {
        const at = new Date(b[0] * MIN);
        const d = localDateKey(at, tz);
        if (d >= dnes || ma.has(d)) continue;
        const bb = poDnoch.get(d) ?? [];
        bb.push([Math.floor(localMinutes(at, tz) / 60), b]);
        poDnoch.set(d, bb);
    }
    if (!poDnoch.size) return dni;
    const nove = [...poDnoch].map(([d, bb]) => denZBodov(d, bb));
    return [...dni, ...nove].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-HISTORIA.dni);
}

export function infoVonku(s, { body, dni, veci }, nowMs, tz) {
    const mena = menaShelly(
        Object.entries(s.gw).map(([id, g]) => ({ id, meno: g.meno })),
        veci,
    );
    const dnes = localDateKey(new Date(nowMs), tz);
    const od = nowMs / MIN - MINUTES_PER_DAY - 60;
    return {
        par: s.a !== null && s.at > 0,
        at: s.at,
        t: s.t,
        rh: s.rh,
        bat: s.bat,
        gw: Object.values(s.gw).map((g, i) => ({ ...g, meno: mena[i] })),
        body: body.flatMap(([m, t, rh]) => {
            const at = new Date(m * MIN);
            return m > od && localDateKey(at, tz) === dnes ? [ ([localMinutes(at, tz), t / 10, rh])] : [];
        }),
        dni: dni.slice(1 - PANEL_DNI).map(({ d, lo, hi }) => ({ d, lo, hi })),
        ...(s.izba ? { izba: { par: s.izba.a !== null, po: s.izba.po } } : {}),
    };
}

function branaZ(g) {
    if (typeof g.meno !== 'string' || typeof g.vid !== 'number' || typeof g.at !== 'number') return [];
    return [{ meno: g.meno, vid: g.vid, at: g.at, r: typeof g.r === 'number' ? g.r : null, bt: g.bt !== false, sif: g.sif === true }];
}

const jeBod = (b) => Array.isArray(b) && b.length === 3 && b.every((x) => typeof x === 'number');

export function vonkuStavZ(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    if (![o.at, o.t, o.rh].every((x) => typeof x === 'number')) return null;
    return {
        par: o.par === true,
        at: o.at,
        t: o.t,
        rh: o.rh,
        bat: typeof o.bat === 'number' ? o.bat : null,
        gw: objs(o.gw).flatMap(branaZ),
        body: Array.isArray(o.body) ? o.body.filter(jeBod) : [],
        dni: objs(o.dni).flatMap(({ d, lo, hi }) =>
            typeof d === 'string' && typeof lo === 'number' && typeof hi === 'number' ? [{ d, lo, hi }] : [],
        ),
        ...(isObj(o.izba) ? { izba: { par: o.izba.par === true, po: typeof o.izba.po === 'number' ? o.izba.po : 0 } } : {}),
    };
}

export const VONKU_TEXTS = {
    nazov: 'Vonku',
    meranie: ( cas) => `Meranie ${cas}`,
    ticho: ( cas) => `Neozýva sa od ${cas}`,
    bateria: ( p) => `batéria ${p} %`,
    dnes: ( od,  po) => `dnes ${od} až ${po}`,
    vlhkost: 'vlhkosť',
    teplota: 'teplota',
    predpoved: 'predpoveď',
    jednotkaT: '°C',
    jednotkaRh: '%',
    podrobnosti: 'Podrobnosti',
    dni14: PANEL_TEXTS.dni14,
    rozsah: ( lo,  hi) => `Najchladnejšie ${lo} °C, najteplejšie ${hi} °C`,
    rosny: 'Rosný bod',
    bateriaL: 'Batéria',
    cita: 'Číta ho',
    posledne: 'Posledné meranie',
    signal: { dobry: 'signál dobrý', slabsi: 'signál slabší', slaby: 'signál slabý' },
    obloha: 'Vonku: teplota a vlhkosť',
    graf: ( t,  rh) => `Teplota a vlhkosť vonku dnes, naposledy ${t} °C a ${rh} %`,
};

const cislo = (t) => fmt1(r1(t) || 0).replace('-', '−');

export function signal(r) {
    const T = VONKU_TEXTS.signal;
    if (r >= VONKU.signal[0]) return T.dobry;
    return r >= VONKU.signal[1] ? T.slabsi : T.slaby;
}

export function kedyVonku(ms, now, tz) {
    const d = localDateKey(new Date(ms), tz);
    const cas = minutesToTimeStr(localMinutes(new Date(ms), tz));
    return d === localDateKey(now, tz) ? cas : `${Number(d.slice(8))}. ${Number(d.slice(5, 7))}. ${cas}`;
}

export const slabaBateriaVonku = (s) => s.bat !== null && s.bat <= 15;

export function rosnyBod(t, rh) {
    if (rh <= 0) return null;
    const g = Math.log(rh / 100) + (17.62 * t) / (243.12 + t);
    return r1((243.12 * g) / (17.62 - g));
}

function predpoved(days, dnes, nowMin, co) {
    const hodiny = ( d) => days?.find((x) => x.date === d)?.hourly ?? [];
     const body = [];
    const pridaj = ( m,  v) => {
        if (typeof v === 'number' && Number.isFinite(v)) body.push([m, v]);
    };
    for (const h of hodiny(dnes)) pridaj(h.hour * 60, h[co]);
    pridaj(MINUTES_PER_DAY, hodiny(addDays(dnes, 1)).find((h) => h.hour === 0)?.[co]);
    const dalej = body.filter((b) => b[0] > nowMin);
    const pred = body.filter((b) => b[0] <= nowMin).at(-1);
    if (!dalej.length || !pred) return dalej;
    const k = (nowMin - pred[0]) / (dalej[0][0] - pred[0]);
    return [[nowMin, pred[1] + k * (dalej[0][1] - pred[1])], ...dalej];
}

const GRAF = { w: 300, hT: 96, hRh: 56 };

function krivka(body, pred, os, h) {
    const x = ( m) => r1((m / MINUTES_PER_DAY) * GRAF.w);
    const y = ( v) => r1(((os.hore - v) / (os.hore - os.dole)) * h);
    const cesta = ( b,  medzera) =>
        b.map(([m, v], i) => `${i && m - b[i - 1][0] <= medzera ? 'L' : 'M'}${x(m)} ${y(v)}`).join('');
    return { h, d: cesta(body, VONKU.medzeraMin), predpoved: cesta(pred, 120), skala: ciarySkaly(os) };
}

function osTeploty(v) {
    const [min, max] = [Math.min(...v), Math.max(...v)];
    const stred = (min + max) / 2;
    const [lo, hi] = [Math.min(min, stred - 2.5), Math.max(max, stred + 2.5)];
    const krok = Math.max(1, krokSkaly(hi - lo));
    return { dole: Math.floor(lo / krok) * krok, hore: Math.ceil(hi / krok) * krok, krok, jed: '°C' };
}

function osVlhkosti(v) {
    const dole = Math.floor(Math.min(60, ...v) / 20) * 20;
    return { dole, hore: 100, krok: (100 - dole) / 2, jed: '%' };
}

function grafDna(s, body, days, dnes, nowMin) {
    const pt = predpoved(days, dnes, nowMin, 'temp');
    const prh = predpoved(days, dnes, nowMin, 'rh');
    if (!body.length && !pt.length) return null;
    const t =  (body.map((b) => [b[0], b[1]]));
    const rh =  (body.map((b) => [b[0], b[2]]));
    const hodnoty = ( a,  b) => [...a, ...b].map((x) => x[1]);
    return {
        w: GRAF.w,
        popis: VONKU_TEXTS.graf(cislo(s.t), s.rh),
        teraz: Math.round((nowMin / MINUTES_PER_DAY) * 1000) / 10,
        t: krivka(t, pt, osTeploty(hodnoty(t, pt)), GRAF.hT),
        rh: krivka(rh, prh, osVlhkosti(hodnoty(rh, prh)), GRAF.hRh),
        legenda: [
            { k: 't', text: VONKU_TEXTS.teplota },
            { k: 'rh', text: VONKU_TEXTS.vlhkost },
            ...(pt.length ? [{ k: 'p', text: VONKU_TEXTS.predpoved }] : []),
        ],
    };
}

function dni14(s, dnes, teplotyDnes) {
    const stare = s.dni.filter((x) => x.d < dnes && x.d > addDays(dnes, -PANEL_DNI));
    if (!stare.length) return null;
    const dni = teplotyDnes.length ? [...stare, { d: dnes, lo: Math.min(...teplotyDnes), hi: Math.max(...teplotyDnes) }] : stare;
    const os = osTeploty(dni.flatMap((x) => [x.lo, x.hi]));
    const y = ( v) => r1(((os.hore - v) / (os.hore - os.dole)) * 100);
    return {
        skala: ciarySkaly(os),
        stlpce: Array.from({ length: PANEL_DNI }, (_, i) => {
            const d = addDays(dnes, i - PANEL_DNI + 1);
            const x = dni.find((q) => q.d === d);
            return {
                dnes: d === dnes,
                popisok: i % 2 ? dayNameShort(d) : '',
                top: x ? y(x.hi) : 0,
                h: x ? Math.max(3, r1(y(x.lo) - y(x.hi))) : 0,
            };
        }),
        text: VONKU_TEXTS.rozsah(cislo(Math.min(...dni.map((x) => x.lo))), cislo(Math.max(...dni.map((x) => x.hi)))),
    };
}

function podrobnosti(s, kedy) {
    const T = VONKU_TEXTS;
    const rosny = rosnyBod(s.t, s.rh);
    const g = s.gw.filter((x) => x.at > 0).sort((a, b) => b.at - a.at)[0];
     const riadky = [];
    if (rosny !== null) riadky.push([T.rosny, `${cislo(rosny)} °C`]);
    if (s.bat !== null) riadky.push([T.bateriaL, `${s.bat} %`]);
    if (g) riadky.push([T.cita, g.r === null ? g.meno : `${g.meno} · ${signal(g.r)}`]);
    return [...riadky,  ([T.posledne, kedy])];
}

export function vonkuPanel(s, days, now, tz, server) {
    const T = VONKU_TEXTS;
    const dnes = localDateKey(now, tz);
    const ticho = vonkuTicho(s, now.getTime());
    const kedy = kedyVonku(s.at, now, tz);
    const bezSpojenia = ktoMlci(s.at, now.getTime(), VONKU.tichoMin, server) === 'spojenie';
    const at = new Date(s.at);
    const posledny =  ([localMinutes(at, tz), s.t, s.rh]);
    const body = localDateKey(at, tz) === dnes ? [...s.body, posledny] : s.body;
    const teploty = body.map((b) => b[1]);
    const bat = slabaBateriaVonku(s) ? ` · ${T.bateria( (s.bat))}` : '';
    return {
        nadpis: T.nazov,
        pod: (bezSpojenia ? TICHO_TEXTS.spojenie(kedy) : ticho ? T.ticho(kedy) : T.meranie(kedy)) + bat,
        upozorni: ticho || !!bat,
        ticho,
        t: cislo(s.t),
        rh: String(s.rh),
        dnes: teploty.length ? T.dnes(cislo(Math.min(...teploty)), cislo(Math.max(...teploty))) : T.teplota,
        graf: grafDna(s, body, days, dnes, localMinutes(now, tz)),
        dni: dni14(s, dnes, teploty),
        podrobnosti: podrobnosti(s, kedy),
    };
}
