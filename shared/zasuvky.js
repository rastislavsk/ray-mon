import { PANEL_DNI, POCITADLO, ZASUVKY } from './config.js';
import { casPocitadla, pocitadlo, starePocitadlo } from './pocitadlo.js';
import { localDateKey, localMinutes } from './solar.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;

const KLUC = /^[a-z0-9]{8}$/;

export const klucZasuvky = (v) => typeof v === 'string' && KLUC.test(v);

export function menoZasuvky(raw) {
    if (typeof raw !== 'string') return null;
    const n = raw
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return n && [...n].length <= ZASUVKY.menoMax ? n : null;
}

export function akciaZ(raw) {
    if (!isObj(raw)) return null;
    const n = menoZasuvky(raw.n);
    if (raw.a === 'pridaj') return n ? { a: 'pridaj', n } : null;
    if (!klucZasuvky(raw.k)) return null;
    if (raw.a === 'premenuj') return n ? { a: 'premenuj', k: raw.k, n } : null;
    return raw.a === 'zmaz' ? { a: 'zmaz', k: raw.k } : null;
}

const menoJe = (z, n, k) => z.some((x) => x.k !== k && x.n.toLocaleLowerCase('sk') === n.toLocaleLowerCase('sk'));

export function zmenZoznam(zoznam, akcia, { kluc, now }) {
    if (akcia.a === 'pridaj') {
        if (zoznam.length >= ZASUVKY.max) return { zoznam, chyba: 'plny' };
        if (menoJe(zoznam, akcia.n)) return { zoznam, chyba: 'meno' };
        return { zoznam: [...zoznam, { k: kluc, n: akcia.n, od: now }], chyba: null };
    }
    if (!zoznam.some((z) => z.k === akcia.k)) return { zoznam, chyba: 'nie' };
    if (akcia.a === 'zmaz') return { zoznam: zoznam.filter((z) => z.k !== akcia.k), chyba: null };
    if (menoJe(zoznam, akcia.n, akcia.k)) return { zoznam, chyba: 'meno' };
    const n = akcia.n;
    return { zoznam: zoznam.map((z) => (z.k === akcia.k ? { ...z, n } : z)), chyba: null };
}

export const prijmiZasuvku = (stav, h) => !stav || stav.id === h.id || h.at - stav.at > ZASUVKY.ozyvaMin * MIN;

const r1 = ( x) => Math.round(x * 10) / 10;
const nuly = () => Array.from({ length: 24 }, () => 0);

function rozpocitaj(dni, { od, po, wh, podiel }, tz) {
    if (wh <= 0) return dni;
    const out = dni.map((d) => ({ ...d, h: [...d.h], s: [...d.s] }));
    for (let t = od; t < po;) {
        const m = localMinutes(new Date(t), tz);
        const hranica = Math.min(po, t - (t % MIN) + (60 - (m % 60)) * MIN);
        const kus = (wh * (hranica - t)) / (po - od);
        const d = localDateKey(new Date(t), tz);
        let den = out.find((x) => x.d === d);
        if (!den) {
            den = { d, h: nuly(), s: nuly() };
            out.push(den);
        }
        const hod = Math.floor(m / 60);
        den.h[hod] = r1(den.h[hod] + kus);
        den.s[hod] = r1(den.s[hod] + kus * podiel);
        t = hranica;
    }
    return out.sort((a, b) => a.d.localeCompare(b.d)).slice(-ZASUVKY.dni);
}

export function zapisHlasenie(stary, h, podiel, tz) {
    const dni0 = stary?.dni ?? [];
    const p = pocitadlo(stary, h, POCITADLO.zasuvkaKw);
    const bd = localDateKey(new Date(h.at), tz);
    const s0 = dni0.some((d) => d.d === bd) ? dni0 : [...dni0, { d: bd, h: nuly(), s: nuly() }].slice(-ZASUVKY.dni);
    const dni =
        stary && pokracuje(stary, h)
            ? rozpocitaj(s0, { od: casPocitadla(stary), po: h.at, wh: p.e - stary.e - p.posun, podiel: podiel ?? 0 }, tz)
            : s0;
    const b = pridajBod(stary?.bd === bd ? stary.b : [], localMinutes(new Date(h.at), tz), Math.round(h.w));
    return { id: h.id, at: h.at, w: Math.round(h.w), e: p.e, ...starePocitadlo(p.eAt, h.at), bd, b, dni };
}

const pokracuje = (s, h) => s.id === h.id && h.at > casPocitadla(s) && h.at - casPocitadla(s) <= ZASUVKY.medzeraMin * MIN;

function pridajBod(b, m, w) {
    const posledny = b.at(-1);
    return posledny && m - posledny[0] < ZASUVKY.bodMin ? b : [...b, [m, w]];
}

const ozyva = (s, now) => !!s && now - s.at <= ZASUVKY.ozyvaMin * MIN;

export const prikonVlastnychKw = (stavy, now) => stavy.reduce((sum, s) => sum + (s && ozyva(s, now) ? s.w / 1000 : 0), 0);

const sucet = ( a) => r1(a.reduce((x, y) => x + y, 0));

export function infoZasuviek(zoznam, stavy, now, tz) {
    const dnes = localDateKey(new Date(now), tz);
    return zoznam.map((z) => {
        const s = stavy[z.k];
        const den = s?.dni.find((d) => d.d === dnes);
        return {
            ...z,
            at: s ? s.at : null,
            w: s && ozyva(s, now) ? s.w : 0,
            body: s?.bd === dnes ? s.b : [],
            dnes: den ? { h: den.h, s: den.s } : null,
            dni: (s?.dni ?? [])
                .filter((d) => d.d < dnes)
                .slice(-PANEL_DNI)
                .map((d) => ({ d: d.d, wh: sucet(d.h), s: sucet(d.s) })),
        };
    });
}

const cislo = (v) => typeof v === 'number' && Number.isFinite(v);
const hodiny = (v) => Array.isArray(v) && v.length === 24 && v.every(cislo);

function vlastnaZ(z) {
    if (!isObj(z) || !klucZasuvky(z.k) || !cislo(z.od) || (z.at !== null && !cislo(z.at)) || !cislo(z.w)) return null;
    const n = menoZasuvky(z.n);
    if (!n) return null;
    const dnes = isObj(z.dnes) && hodiny(z.dnes.h) && hodiny(z.dnes.s) ? { h: z.dnes.h, s: z.dnes.s } : null;
    return { k: z.k, n, od: z.od, at: z.at, w: z.w, body: bodyZ(z.body), dnes, dni: dniZ(z.dni) };
}

const bodyZ = (raw) =>
    (Array.isArray(raw) ? raw : [])
        .filter((b) => Array.isArray(b) && b.length === 2 && cislo(b[0]) && cislo(b[1]))
        .map((b) => [b[0], b[1]]);

const dniZ = (raw) =>
    (Array.isArray(raw) ? raw : [])
        .filter((d) => isObj(d) && typeof d.d === 'string' && cislo(d.wh) && cislo(d.s))
        .map((d) => ({ d: String(d.d), wh: Number(d.wh), s: Number(d.s) }));

export function vlastneZ(raw) {
    if (!Array.isArray(raw)) return null;
    return raw
        .map(vlastnaZ)
        .filter((z) => z !== null)
        .slice(0, ZASUVKY.max);
}
