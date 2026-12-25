import { PRIPOMIENKA_CIEN } from './config.js';
import { addDays, localToUtc } from './solar.js';
import { ODBER_FAKTURA } from './tarifa-ceny.js';

const maCeny = (t) => t.bands.length > 0 && t.bands.every((b) => typeof b.price === 'number' && Number.isFinite(b.price));

function vyrocie(d, k) {
    const [y, m, den] = d.split('-').map(Number);
    const posledny = new Date(Date.UTC(y + k, m, 0)).getUTCDate();
    return `${y + k}-${String(m).padStart(2, '0')}-${String(Math.min(den, posledny)).padStart(2, '0')}`;
}

export function pripomienkaCien(t, dnes) {
    const P = PRIPOMIENKA_CIEN;
    if (!maCeny(t) || !t.potvrdene) return null;
    const zaklad = t.zuctovanie ?? t.potvrdene;
    const prve = Number(t.potvrdene.slice(0, 4)) - Number(zaklad.slice(0, 4)) - 1;
    let k = Math.max(0, prve);
    while (addDays(vyrocie(zaklad, k), -P.predDni) <= t.potvrdene) k++;
    const koniec = vyrocie(zaklad, k);
    const terminy = [addDays(koniec, -P.predDni), koniec, addDays(koniec, P.poDni)];
    return { koniec, terminy, stupen: terminy.filter((d) => d <= dnes).length };
}

export function potvrdCeny(t, dnes, zMerania = false) {
    if (!maCeny(t)) return t;
    const z = t.zlozky;
    const zFaktury = !!z && !!z.odberZ && !zMerania && (z.odberZ === ODBER_FAKTURA || z.odber !== null || z.dodavka !== null);
    return { ...t, potvrdene: dnes, ...(z && zFaktury ? { zlozky: { ...z, odberZ: ODBER_FAKTURA, odberD: dnes } } : {}) };
}

export const doplnPotvrdenie = (t, dnes) => (maCeny(t) && (!t.potvrdene || t.potvrdene > dnes) ? { ...t, potvrdene: dnes } : null);

export function datumText(d, rok = false) {
    const [y, m, den] = d.split('-').map(Number);
    return `${den}. ${m}.${rok ? ` ${y}` : ''}`;
}

export function textPripomienky(i, koniec) {
    const k = datumText(koniec);
    if (i === 0)
        return {
            title: 'Blíži sa vyúčtovanie elektriny',
            body: `Zúčtovacie obdobie končí ${k} Ak už poznáš nové ceny, prepíš ich v appke.`,
        };
    if (i === 1) return { title: 'Zúčtovacie obdobie dnes končí', body: 'Keď príde vyúčtovanie, prepíš v appke ceny a odber za rok.' };
    return {
        title: 'Ceny elektriny ešte nie sú nové',
        body: `Od zúčtovania ${k} si ceny v appke nepotvrdil. Skontroluj ich podľa vyúčtovania.`,
    };
}

export function textBubliny(p) {
    const k = datumText(p.koniec);
    if (p.stupen <= 1) return `Zúčtovacie obdobie končí ${k} Platia ceny ešte?`;
    if (p.stupen === 2) return 'Zúčtovacie obdobie dnes končí. Platia ceny ešte?';
    return `Ceny si od zúčtovania ${k} nepotvrdil. Platia ešte?`;
}

export function textNastavenia(p) {
    if (!p || p.stupen === 0) return null;
    const k = datumText(p.koniec);
    return p.stupen < 3
        ? { text: `Blíži sa zúčtovanie ${k}, skontroluj ceny`, tone: 'stale' }
        : { text: `Ceny nie sú nové po zúčtovaní ${k}`, tone: 'off' };
}

export function textTerminu(p) {
    if (!p) return null;
    const koniec = datumText(p.koniec, true);
    if (p.stupen > 0) return `Zúčtovanie ${koniec}: skontroluj ceny a ulož ich, ďalšia pripomienka príde o rok.`;
    return `Najbližšie zúčtovanie je ${koniec}, appka ti ${datumText(p.terminy[0])} pripomenie skontrolovať ceny.`;
}

export function zvoneniaCien(t, now, dnes, timezone) {
    const p = pripomienkaCien(t, dnes);
    if (!p) return [];
    return p.terminy
        .map((d, i) => ({ at: localToUtc(d, PRIPOMIENKA_CIEN.hodinaMin, timezone), ...textPripomienky(i, p.koniec) }))
        .filter((z) => z.at.getTime() > now.getTime())
        .map((z) => ({ ...z, at: z.at.toISOString() }));
}
