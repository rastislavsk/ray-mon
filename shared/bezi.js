import { BEZI, HISTORIA, MINUTES_PER_DAY, MOZEM_ITEMS, PANEL_DNI } from './config.js';
import { addDays } from './solar.js';
import { isObj } from './valid.js';

const DATUM = /^\d{4}-\d{2}-\d{2}$/;

export const daSaZapisat = (id) => BEZI.veci.includes(id);

export const zoZvysku = (id) => BEZI.zvysok.includes(id);

const dlzka = (id) => MOZEM_ITEMS.find((i) => i.id === id)?.runMin ?? 0;

const cele = (x, od, po) => Number.isInteger(x) &&  (x) >= od &&  (x) <= po;

export function parseBezi(raw) {
    if (!Array.isArray(raw)) return [];
     const out = [];
    for (const x of raw) {
        if (!isObj(x)) continue;
        const { id, d, m, k } =  (x);
        if (typeof id !== 'string' || !daSaZapisat(id) || typeof d !== 'string' || !DATUM.test(d) || !cele(m, 0, MINUTES_PER_DAY - 1))
            continue;
        const koniec = k === undefined ? m + dlzka(id) : k;
        if (!cele(koniec, m + 1, m + MINUTES_PER_DAY)) continue;
        const i = out.findIndex((z) => z.id === id && z.d === d && z.m === m);
        if (i >= 0) out.splice(i, 1);
        out.push({ id, d, m, k: koniec });
    }
    return out.sort((a, b) => (a.d === b.d ? a.m - b.m : a.d < b.d ? -1 : 1));
}

export const beziaci = (list, id, d, nowMin) => list.find((z) => z.id === id && z.d === d && nowMin < z.k) ?? null;

export function behySpravy(behy, posledny) {
    const den = ( b) => addDays(b.d, Math.floor(b.k / MINUTES_PER_DAY));
    const poradie = ( b) => b.k % MINUTES_PER_DAY;
    return behy.filter((b) => den(b) === den(posledny) && poradie(b) <= poradie(posledny)).sort((a, b) => poradie(b) - poradie(a));
}

const medzi = (x, od, po) => Math.max(od, Math.min(po, x));

export function navrhBehu(list, id, d, nowMin, min = null) {
    const b = beziaci(list, id, d, nowMin);
    if (zoZvysku(id)) {
        const k = nowMin + medzi(min ?? (b ? b.k - nowMin : dlzka(id)), BEZI.minZvysokMin, BEZI.maxZvysokMin);
        return { id, d, m: medzi(k - dlzka(id), 0, nowMin), k };
    }
    const m = medzi(min ?? (b ? b.m : nowMin), 0, nowMin);
    return { id, d, m, k: m + (b ? b.k - b.m : dlzka(id)) };
}

export function nastav(list, id, d, nowMin, min) {
    const b = beziaci(list, id, d, nowMin);
    return [...list.filter((z) => z.d === d && z !== b), navrhBehu(list, id, d, nowMin, min)];
}

export function zrus(list, id, d, nowMin) {
    return list.filter((z) => !(z.id === id && z.d === d && nowMin < z.k));
}

export function vratBehy(list, id, d, behy) {
    return parseBezi([...list.filter((z) => !(z.id === id && z.d === d)), ...behy]);
}

export function pocetBehov(list, d) {
    const od = addDays(d, 1 - PANEL_DNI);
     const out = {};
    for (const z of list) {
        if (z.d < od || z.d > d) continue;
        out[z.id] ??= Array.from({ length: PANEL_DNI }, () => 0);
        out[z.id][PANEL_DNI - 1 - Math.round((Date.parse(d) - Date.parse(z.d)) / 86400000)]++;
    }
    return out;
}

export function pocetBehovZ(raw) {
    if (!isObj(raw)) return {};
     const out = {};
    for (const [id, v] of Object.entries(raw))
        if (daSaZapisat(id) && Array.isArray(v) && v.length === PANEL_DNI && v.every((n) => cele(n, 0, 99))) out[id] = v;
    return out;
}

export const behyVeci = (list, id, d) => list.filter((z) => z.id === id && z.d === d);

const vecDna = (id, d) => typeof id === 'string' && daSaZapisat(id) && typeof d === 'string' && DATUM.test(d);

export function parseCaka(raw) {
    if (!Array.isArray(raw)) return [];
     const out = [];
    for (const x of raw) {
        if (!isObj(x) || !vecDna(x.id, x.d) || out.some((c) => c.id === x.id && c.d === x.d)) continue;
        out.push({ id:  (x.id), d:  (x.d) });
    }
    return out;
}

export function zmenyOkoloDneska(zmeny, dnes) {
    const dni = [addDays(dnes, -1), dnes, addDays(dnes, 1)];
    return Array.isArray(zmeny) ? zmeny.filter((z) => isObj(z) && typeof z.d === 'string' && dni.includes(z.d)) : [];
}

export function zapisZmeny(list, zmeny, d) {
    let out = parseBezi(list);
    for (const z of Array.isArray(zmeny) ? zmeny.slice(0, BEZI.veci.length) : []) {
        if (!isObj(z) || !vecDna(z.id, z.d)) continue;
        const id =  (z.id);
        const den =  (z.d);
        out = [...out.filter((b) => !(b.id === id && b.d === den)), ...behyVeci(parseBezi(z.behy), id, den)];
    }
    const [od, po] = [addDays(d, -HISTORIA.dni), addDays(d, 1)];
    return parseBezi(out.filter((b) => b.d >= od && b.d <= po));
}

export function prevezmi(lokalne, spolocne, caka, d) {
    const moje = new Set(caka.filter((c) => c.d === d).map((c) => c.id));
    const zWorkera = parseBezi(spolocne).filter((z) => z.d === d && !moje.has(z.id));
    return parseBezi([...zWorkera, ...lokalne.filter((z) => z.d === d && moje.has(z.id))]);
}

export function parseKonce(raw) {
    if (!Array.isArray(raw)) return [];
     const out = [];
    for (const x of raw) {
        if (!isObj(x) || !vecDna(x.id, x.d) || out.some((o) => o.id === x.id)) continue;
        if (x.k !== null && !cele(x.k, 1, 2 * MINUTES_PER_DAY)) continue;
        out.push( ({ id: x.id, d: x.d, k: x.k, ok: x.ok === true }));
    }
    return out;
}

export function koncePoslat(konce, list, d, nowMin, meria) {
    const nechaj = konce.filter((o) => o.d === d && !meria(o.id) && !(o.ok && o.k !== null && o.k <= nowMin));
    const inak = ( o) => !o.ok || (beziaci(list, o.id, d, nowMin)?.k ?? null) !== o.k;
    return { poslat: nechaj.filter(inak).map((o) => o.id), konce: nechaj };
}
