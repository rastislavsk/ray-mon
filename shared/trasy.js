import { TRASY } from './config.js';
import { MESTA } from './trasy-mesta.js';
import { isObj } from './valid.js';

const MENO = new Map(MESTA.map(([id, meno]) => [id, meno]));

export const zaokruhli = (p) => ({ lat: Math.round(p.lat * 100) / 100, lon: Math.round(p.lon * 100) / 100 });

export function vzdusneKm(a, b) {
    const r = Math.PI / 180;
    const x =
        Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
    return 12742 * Math.asin(Math.sqrt(x));
}

export function mestaPre(doma) {
    return MESTA.map(([id, , lat, lon]) => ({ id, lat, lon, km: vzdusneKm(doma, { lat, lon }) }))
        .filter((m) => m.km > 2 && m.km <= TRASY.dosahKm)
        .sort((a, b) => a.km - b.km)
        .slice(0, TRASY.najviacMiest)
        .map(({ id, lat, lon }) => ({ id, lat, lon }));
}

export function osrmAdresa(doma, mesta) {
    const body = [doma, ...mesta].map((p) => `${p.lon},${p.lat}`).join(';');
    return `${TRASY.osrmUrl}${body}?sources=0&annotations=distance`;
}

const prichytenie = (w) => (isObj(w) && typeof w.distance === 'number' ? w.distance : Infinity);

export function trasyZTabulky(json, mesta) {
    if (!isObj(json) || json.code !== 'Ok' || !Array.isArray(json.distances) || !Array.isArray(json.distances[0])) return null;
    if (!Array.isArray(json.destinations) || json.destinations.length !== mesta.length + 1) return null;
    if (!Array.isArray(json.sources) || prichytenie(json.sources[0]) > TRASY.prichytenieM) return [];
    const riadok = json.distances[0];
    const ciele = json.destinations;
    return mesta.flatMap((m, i) => {
        const m2 = riadok[i + 1];
        return typeof m2 === 'number' && m2 > 0 && prichytenie(ciele[i + 1]) <= TRASY.prichytenieM
            ? [{ id: m.id, km: Math.round(m2 / 1000) }]
            : [];
    });
}

export function parseZoznam(raw) {
    if (!Array.isArray(raw)) return null;
    return raw.filter(
        (t) => isObj(t) && typeof t.id === 'string' && MENO.has(t.id) && typeof t.km === 'number' && Number.isFinite(t.km) && t.km > 0,
    );
}

export function parseTrasy(raw) {
    if (!isObj(raw) || typeof raw.lat !== 'number' || typeof raw.lon !== 'number') return null;
    const trasy = parseZoznam(raw.trasy);
    return trasy && { lat: raw.lat, lon: raw.lon, trasy };
}

export function trasyPre(ulozene, site) {
    const p = zaokruhli(site);
    return ulozene && ulozene.lat === p.lat && ulozene.lon === p.lon ? ulozene.trasy : null;
}

function hash(s) {
    let h = 2166136261;
    for (const ch of s) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619);
    return h >>> 0;
}

export function vyberCestu(km, trasy, semienko) {
    if (km >= TRASY.mesiacKm) return { kind: 'mesiac', spat: km >= 2 * TRASY.mesiacKm };
    const mesta = trasy.flatMap((t) => {
        const meno =  (MENO.get(t.id));
        return [
            { kind:  ('mesto'), do: meno, km: t.km, spat: false },
            { kind:  ('mesto'), do: meno, km: 2 * t.km, spat: true },
        ];
    });
    const milniky = TRASY.milniky.map((m) => ({ kind:  ('milnik'), ...m }));
    const sedia = [...mesta, ...milniky].filter((c) => Math.abs(km / c.km - 1) <= TRASY.tolerancia);
    if (sedia.length) {
        const c = sedia[hash(semienko) % sedia.length];
        return c.kind === 'mesto' ? { ...c, presne: 'ako' } : c;
    }
    if (km >= TRASY.zemOdKm || !mesta.length) return { kind: 'zem', nasobok: km / TRASY.zemKm };
    const najblizsia = mesta.reduce((a, b) => (Math.abs(Math.log(km / b.km)) < Math.abs(Math.log(km / a.km)) ? b : a));
    const presne = km > najblizsia.km ? 'dalej' : km >= najblizsia.km / 2 ? 'skoro' : 'kus';
    return { ...najblizsia, presne };
}

export function koloZeme(km) {
    const kolo = Math.floor(km / TRASY.zemKm) + 1;
    return { kolo, chyba: kolo * TRASY.zemKm - km };
}
