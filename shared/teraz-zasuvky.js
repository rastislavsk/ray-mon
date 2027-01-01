import { MINUTES_PER_DAY, ZASUVKY } from './config.js';
import { fmt1 } from './format.js';
import { male } from './messages-teraz.js';
import { localDateKey } from './solar.js';
import { drahaDna, maDrahu } from './teraz-bojler.js';
import { casti, dniPanela, kwhDna, skalaKw, spoluKwh, VRCH_KRIVKY } from './teraz-panel.js';
import { kedyTicho, ktoMlci, TICHO_TEXTS } from './ticho.js';

const MIN = 60 * 1000;

export const TERAZ_ZASUVKY_TEXTS = {
    meno: 'Zásuvky',
    kw: 'kW',
    teraz: ( kw) => `${kw} kW teraz`,
    dnes: ( kwh) => `${kwh} kWh dnes`,
    zapnute: ( n) => (n === 1 ? '1 zapnutá' : n > 1 && n < 5 ? `${n} zapnuté` : `${n} zapnutých`),
    mlci: ( n) => `${n} sa neozýva`,
    vetaSpolu: 'Dnes všetky zásuvky spolu.',
    vetaJedna: ( kwh) => `Dnes, z toho ${kwh} kWh zo slnka.`,
    vetaBezSlnka: 'Dnes, všetko zo siete.',
    zapnuta: ( w) => `Zapnutá · ${Math.round(w)} W`,
    vypnuta: 'Vypnutá',
    neozvala: 'Ešte sa neozvala',
    neozyva: ( kedy) => `Neozýva sa od ${kedy}`,
    zoznamMlci: 'mlčí',
    zoznamNevieme: '–',
    zoznamDnes: ( kwh) => `${kwh} kWh dnes`,
};

const ozyva = (z, now) => z.at !== null && now - z.at <= ZASUVKY.ozyvaMin * MIN;
const zapnuta = (z, now) => ozyva(z, now) && z.w >= ZASUVKY.zapnutaW;

function energiaDnes(zs, dnes, tariff) {
    const jeDraha = drahaDna(tariff, dnes);
    const e = { slnko: 0, siet: 0, vt: 0 };
    for (const z of zs) {
        z.dnes?.h.forEach((wh, h) => {
            const s = Math.min(wh, z.dnes?.s[h] ?? 0);
            e.slnko += s;
            if (jeDraha(h * 60 + 30)) e.vt += wh - s;
            else e.siet += wh - s;
        });
    }
    return e;
}

const pct = (cast, spolu) => (spolu > 0 ? Math.round((100 * cast) / spolu) : null);

export function zasuvkyDlazdica(vlastne, now, tz, tariff, server) {
    const zs = (vlastne ?? []).filter((z) => z.at !== null);
    if (!zs.length) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const den = localDateKey(now, tz);
    const e = energiaDnes(zs, den, tariff);
    const spolu = e.slnko + e.siet + e.vt;
    const dnes = spoluKwh(casti(e, maDrahu(tariff, den))).replace(' kWh', '');
    const kw = fmt1(zs.reduce((s, z) => s + (ozyva(z, t) ? z.w : 0), 0) / 1000);
    const pocet = zs.filter((z) => zapnuta(z, t)).length;
    const tiche = zs.filter((z) => !ozyva(z, t));
    return {
        tone: tiche.length ? 'chyba' : 'tiche',
        riadi: 'vyp',
        velky: kw,
        za: T.kw,
        meno: T.meno,
        odr: [
            T.teraz(kw),
            T.dnes(dnes),
            T.zapnute(pocet),
            ...tiche.map((z) => (bezSpojenia(z, t, server) ? TICHO_TEXTS.bezSpojenia : T.mlci(z.n))),
        ],
        mv: [male('kwh', `${dnes} kWh`), male('zasuvka', String(pocet))],
        podiel: pct(e.slnko, spolu),
        draha: pct(e.vt, spolu) ?? 0,
        vykricnik: tiche.length > 0,
    };
}

export function krivkaPrikonu(zs) {
    const krok = ZASUVKY.bodMin;
    const n = MINUTES_PER_DAY / krok;
    const sucet = Array.from({ length: n }, (_, i) => {
        const m = i * krok;
        return zs.reduce((s, z) => {
            const b = z.body.filter(([bm]) => bm <= m && m - bm < ZASUVKY.ozyvaMin).at(-1);
            return s + (b ? b[1] : 0);
        }, 0);
    });
    const max = Math.max(...sucet);
    if (!(max > 0)) return null;
    const sk = skalaKw(max / 1000);
    const x = ( i) => Math.round(((i + 0.5) / n) * 960) / 10;
    const y = ( w) => Math.round((40 - (w / 1000 / sk.hore) * 40 * (1 - VRCH_KRIVKY)) * 10) / 10;
    return { d: `M0 40${sucet.map((w, i) => ` L${x(i)} ${y(w)}`).join('')} L96 40 Z`, skala: sk.ciary };
}

function dni14(zs, dnes) {
    const dni = new Map();
    const pridaj = ( d,  wh,  s) => {
        const x = dni.get(d) ?? { s: 0, wh: 0 };
        dni.set(d, { s: x.s + s, wh: x.wh + wh });
    };
    for (const z of zs) {
        z.dni.forEach((d) => pridaj(d.d, d.wh, d.s));
        if (z.dnes) pridaj(dnes, sum(z.dnes.h), sum(z.dnes.s));
    }
    const stlpce = [...dni].map(([d, x]) => ({
        d,
        casti: [
            { tone: 'slnko', v: Math.min(x.s, x.wh) },
            { tone: 'siet', v: Math.max(0, x.wh - x.s) },
        ],
    }));
    return dniPanela(stlpce, dnes, kwhDna);
}

const sum = ( a) => a.reduce((x, y) => x + y, 0);

const bezSpojenia = (z, t, server) => z.at !== null && ktoMlci(z.at, t, ZASUVKY.ozyvaMin, server) === 'spojenie';

function spolocne(zs, now, tz, tariff) {
    const dnes = localDateKey(now, tz);
    const e = energiaDnes(zs, dnes, tariff);
    const c = casti(e, maDrahu(tariff, dnes));
    return { e, energia: c, spolu: spoluKwh(c), dni: dni14(zs, dnes), krivka: krivkaPrikonu(zs) };
}

export function zasuvkyPanel(vlastne, now, tz, tariff, server) {
    const zs = vlastne ?? [];
    if (!zs.length) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const p = spolocne(zs, now, tz, tariff);
    const w = zs.reduce((s, z) => s + (ozyva(z, t) ? z.w : 0), 0);
    const posledna = Math.max(0, ...zs.map((z) => z.at ?? 0));
    return {
        nadpis: T.meno,
        pod:
            posledna && zs.every((z) => z.at === null || bezSpojenia(z, t, server))
                ? TICHO_TEXTS.spojenie(kedyTicho(posledna, now, tz))
                : `${T.zapnute(zs.filter((z) => zapnuta(z, t)).length)} · ${Math.round(w)} W`,
        velke: p.spolu,
        veta: T.vetaSpolu,
        krivka: p.krivka,
        zoznam: zs.map((z) => ({
            k: z.k,
            n: z.n,
            vec: `zv:${z.k}`,
            w: ozyva(z, t) ? `${Math.round(z.w)} W` : bezSpojenia(z, t, server) ? T.zoznamNevieme : T.zoznamMlci,
            ticho: !ozyva(z, t),
            kwh: T.zoznamDnes(fmt1(sum(z.dnes?.h ?? []) / 1000)),
        })),
        energia: p.energia,
        spolu: p.spolu,
        dni: p.dni,
    };
}

export function zasuvkaPanel(vlastne, k, now, tz, { tariff, server }) {
    const z = (vlastne ?? []).find((x) => x.k === k);
    if (!z) return null;
    const T = TERAZ_ZASUVKY_TEXTS;
    const t = now.getTime();
    const p = spolocne([z], now, tz, tariff);
    const stara = ( at) => (bezSpojenia(z, t, server) ? TICHO_TEXTS.spojenie : T.neozyva)(kedyTicho(at, now, tz));
    const pod = z.at === null ? T.neozvala : !ozyva(z, t) ? stara(z.at) : zapnuta(z, t) ? T.zapnuta(z.w) : T.vypnuta;
    return {
        nadpis: z.n,
        pod,
        velke: p.spolu,
        veta: p.e.slnko >= 50 ? T.vetaJedna(fmt1(p.e.slnko / 1000)) : T.vetaBezSlnka,
        krivka: p.krivka,
        zoznam: [],
        energia: p.energia,
        spolu: p.spolu,
        dni: p.dni,
    };
}
