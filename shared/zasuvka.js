import { MINUTES_PER_DAY, MOZEM_ITEMS, POCITADLO, ZASUVKA } from './config.js';
import { pocitadlo, pocitadloZ, starePocitadlo } from './pocitadlo.js';
import { doStvrte, zoSiete } from './slnko-spotrebicov.js';
import { localDateKey, localMinutes } from './solar.js';
import { behySpravy } from './bezi.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;

const ID_ZARIADENIA = /^[A-Za-z0-9-]{1,64}$/;

const cislo = (v) => typeof v === 'number' && Number.isFinite(v);

export const vecZasuvky = (vec) => typeof vec === 'string' && ZASUVKA.veci.includes(vec);

export function hlasenieZ(raw, at) {
    if (typeof raw.id !== 'string' || !ID_ZARIADENIA.test(raw.id) || !cislo(raw.w)) return null;
    return { id: raw.id, at, w: Math.max(0, raw.w), e: pocitadloZ(raw.e) };
}

function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

export function typickaDlzka(vec, behy) {
    if (behy.length >= ZASUVKA.typMinBehov) return Math.round(median(behy.map((b) => b.min)));
    return MOZEM_ITEMS.find((i) => i.id === vec)?.runMin ?? 60;
}

export function najkratsiBeh(vec, behy) {
    const dlzky = behy.map((b) => b.min).filter((min) => min >= ZASUVKA.najkratsiOdMin);
    if (dlzky.length >= ZASUVKA.typMinBehov) return Math.min(...dlzky);
    return MOZEM_ITEMS.find((i) => i.id === vec)?.runMin ?? 60;
}

const vypnuty = (vec, w) => {
     const prahy = ZASUVKA.koniecW;
    return w < (prahy[vec] ?? 0);
};

const minut = (od, po) => Math.round((po - od) / MIN);

export const minEnergia = (vec) => Math.round((MOZEM_ITEMS.find((i) => i.id === vec)?.runKwh ?? 1) * 1000 * ZASUVKA.minPodielWh);

export const potvrdeny = (beh) => beh.ok !== false;

const ukazany = (beh, at) => potvrdeny(beh) || beh.pod === null || minut(beh.pod, at) < ZASUVKA.pauzaMin;

const sPotvrdenim = (vec, beh, e) => ({ ...beh, ok: potvrdeny(beh) || e - beh.e0 >= minEnergia(vec) });

function uzavri(vec, s, beh, koniec, e) {
    const min = minut(beh.at, koniec);
    const wh = Math.round(Math.max(0, e - beh.e0));
    const zapis = { id: vec, d: beh.d, m: beh.m, k: beh.m + Math.min(MINUTES_PER_DAY, Math.max(1, min)) };
    if (min < ZASUVKA.minBehMin || wh < minEnergia(vec)) {
        return { zapis: null, zrus: zapis, skoncil: null, falosny: { min, wh }, behy: s.behy };
    }
    const hotovy = { min, wh, d: beh.d, m: beh.m, ...(beh.q ? { od: beh.at, q: beh.q } : {}) };
    return { zapis, zrus: null, skoncil: hotovy, behy: [...s.behy, hotovy].slice(-ZASUVKA.typBehov) };
}

export function krokZasuvky(vec, stary0, h0, tz, slnkoKw = null) {
    const p = pocitadlo(stary0, h0, POCITADLO.zasuvkaKw);
    const h = { ...h0, e: p.e };
    const stary = stary0 && posunute(stary0, p.posun);
    const { s: poTichu, out } = poMedzere(vec, stary, h);
    const s = { ...poTichu, id: h.id, at: h.at, w: h.w, e: h.e, ...starePocitadlo(p.eAt, h.at) };
    const r = s.beh
        ? vBehu(vec, s, sEnergiou(s.beh, { od: poTichu.at, wh: h.e - poTichu.e, h, slnkoKw }), h)
        : bezBehu(vec, s, stary, h, { tz, slnkoKw });
    if (!r.beh) return { ...out, ...r.vysledok, stav: r.stav };
    const k = r.beh.m + Math.min(MINUTES_PER_DAY, Math.max(typickaDlzka(vec, r.stav.behy), minut(r.beh.at, h.at) + 1));
    const zapis = { id: vec, d: r.beh.d, m: r.beh.m, k };
    if (ukazany(r.beh, h.at)) return { ...out, stav: r.stav, zapis };
    return { ...out, stav: r.stav, zrus: s.beh && ukazany(s.beh, poTichu.at) ? zapis : null };
}

function posunute(stav, posun) {
    const s = { ...stav, e: stav.e + posun, e0: stav.e0 + posun, beh: stav.beh && { ...stav.beh, e0: stav.beh.e0 + posun } };
    delete s.eAt;
    return s;
}

function sEnergiou(beh, { od, wh, h, slnkoKw }) {
    if (!beh.q) return beh;
    const e = Math.max(0, wh);
    const siet = zoSiete(e, Math.max(0, h.at - od) / (60 * MIN), slnkoKw);
    return { ...beh, q: doStvrte(beh.q, beh.at, (od + h.at) / 2, e, siet) };
}

function poMedzere(vec, stary, h) {
    const out = { zapis: null, zrus: null, skoncil: null };
    if (!stary) return { s: { id: h.id, at: h.at, w: 0, e: h.e, nad: 0, od: null, e0: h.e, beh: null, behy: [] }, out };
    if (h.at - stary.at <= ZASUVKA.tichoMin * MIN) return { s: stary, out };
    const ticho = { ...stary, beh: null, nad: 0, od: null };
    if (!stary.beh) return { s: ticho, out };
    const { behy, ...u } = uzavri(vec, stary, stary.beh, stary.beh.nad, stary.e);
    return { s: { ...ticho, behy }, out: u };
}

function bezBehu(vec, s, stary, h, { tz, slnkoKw }) {
    if (h.w < ZASUVKA.zapW) return { stav: { ...s, nad: 0, od: null }, beh: null };
    const od = s.od ?? h.at;
    const e0 = s.od === null ? (stary?.e ?? h.e) : s.e0;
    if (s.nad + 1 < ZASUVKA.potvrdenie) return { stav: { ...s, nad: s.nad + 1, od, e0 }, beh: null };
    const novy = {
        at: od,
        e0,
        d: localDateKey(new Date(od), tz),
        m: localMinutes(new Date(od), tz),
        nad: h.at,
        pod: null,
        ok: false,
        q: [],
    };
    const beh = sPotvrdenim(vec, sEnergiou(novy, { od: od - MIN, wh: h.e - e0, h, slnkoKw }), h.e);
    return { stav: { ...s, nad: 0, od: null, e0: h.e, beh }, beh };
}

function vBehu(vec, s, beh0, h) {
    const beh = sPotvrdenim(vec, beh0, h.e);
    if (h.w >= ZASUVKA.zapW) {
        const np = (beh.np ?? 0) + 1;
        const dalej = beh.pod === null || np >= ZASUVKA.drzanie ? { ...beh, nad: h.at, pod: null, np: 0 } : { ...beh, np };
        return { stav: { ...s, beh: dalej }, beh: dalej };
    }
    const pod = beh.pod ?? h.at;
    const ticho = minut(pod, h.at);
    const dlhy = !ZASUVKA.poVypnuti.includes(vec) && minut(beh.at, pod) >= ZASUVKA.podielNajkratsi * najkratsiBeh(vec, s.behy);
    if (ticho >= ZASUVKA.dlhaPauzaMin || (ticho >= ZASUVKA.pauzaMin && dlhy) || vypnuty(vec, h.w)) {
        const { behy, ...vysledok } = uzavri(vec, s, beh, pod, h.e);
        return { stav: { ...s, beh: null, behy }, beh: null, vysledok };
    }
    const pauza = { ...beh, pod, np: 0 };
    return { stav: { ...s, beh: pauza }, beh: pauza };
}

export const prijmiZasuvku = (stav, h) => !stav || stav.id === h.id || h.at - stav.at > ZASUVKA.tichoMin * MIN;

export const infoZasuviek = (zasuvky, d) =>
    Object.fromEntries(
        Object.entries(zasuvky).map(([vec, s]) => [
            vec,
            {
                at: s.at,
                w: s.w,
                bezi: !!s.beh && ukazany(s.beh, s.at),
                wh: s.beh ? Math.round(Math.max(0, s.e - s.beh.e0)) : 0,
                ...(s.beh?.q ? { od: s.beh.at, q: s.beh.q } : {}),
                dnes: s.behy.flatMap((b) =>
                    b.d === d && typeof b.m === 'number' ? [{ m: b.m, wh: b.wh, ...(b.q && b.od ? { od: b.od, q: b.q } : {}) }] : [],
                ),
            },
        ]),
    );

export function behyOznamenia(stav) {
    const behy = stav.behy.flatMap((b) =>
        typeof b.d === 'string' && typeof b.m === 'number' ? [{ d: b.d, m: b.m, k: b.m + b.min, wh: b.wh }] : [],
    );
    const posledny = behy.at(-1);
    return posledny ? behySpravy(behy, posledny) : [];
}

export function zasuvkyZ(raw) {
    if (!isObj(raw)) return {};
     const out = {};
    for (const [vec, z] of Object.entries(raw)) {
        if (!vecZasuvky(vec) || !isObj(z) || !cislo(z.at) || !cislo(z.w)) continue;
        const dnes = Array.isArray(z.dnes)
            ? z.dnes.flatMap((b) => (isObj(b) && cislo(b.m) && cislo(b.wh) ? [{ m: b.m, wh: Math.max(0, b.wh), ...stvrteZ(b) }] : []))
            : null;
        out[vec] = {
            at: z.at,
            w: z.w,
            bezi: z.bezi === true,
            ...(cislo(z.wh) ? { wh: Math.max(0, z.wh) } : {}),
            ...stvrteZ(z),
            ...(dnes ? { dnes } : {}),
        };
    }
    return out;
}

function stvrteZ(b) {
    const q = b.q;
    if (!cislo(b.od) || !Array.isArray(q)) return {};
    const ok = q.every((x) => Array.isArray(x) && x.length === 2 && cislo(x[0]) && cislo(x[1]) && x[0] >= 0 && x[1] >= 0);
    return ok ? { od: b.od, q:  (q) } : {};
}

export const meria = (zasuvky, vec, now) => {
    const z = zasuvky?.[vec];
    return !!z && now - z.at <= ZASUVKA.ozyvaMin * MIN;
};

export function sBeziacimiZasuvkami(list, zasuvky, d, tz) {
    return list.map((z) => {
        const info = zasuvky[z.id];
        if (!info?.bezi || z.d !== d || localDateKey(new Date(info.at), tz) !== d) return z;
        if (list.some((b) => b.id === z.id && b.d === d && b.m > z.m)) return z;
        return { ...z, k: Math.max(z.k, localMinutes(new Date(info.at), tz) + ZASUVKA.ozyvaMin) };
    });
}

export const koniecNevedno = (info, k, tz) => !!info?.bezi && k <= localMinutes(new Date(info.at), tz) + ZASUVKA.ozyvaMin;

export const prikonZasuviekKw = (zasuvky, now) =>
    Object.values(zasuvky ?? {}).reduce((sum, z) => sum + (now - z.at <= ZASUVKA.ozyvaMin * MIN ? z.w / 1000 : 0), 0);
