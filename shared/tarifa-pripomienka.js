// Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, F1 + B1 + O2, 2. 12. 2026). Ceny elektriny sa menia
// s vyúčtovaním, preto appka okolo konca zúčtovacieho obdobia trikrát pripomenie, nech ich človek skontroluje: týždeň pred
// koncom, v deň konca a týždeň po ňom. Uloženie obrazovky Ceny alebo „Je to aktuálne“ (`potvrdene`) pripomienky toho roka
// zruší. Bez zadaného konca obdobia (`zuctovanie`) sa berie výročie posledného potvrdenia (F1). Pripomína sa každá tarifa
// s cenami - aj celková cena sa mení s vyúčtovaním. Čisté funkcie, dnešok a čas prichádzajú ako parametre.

import { PRIPOMIENKA_CIEN } from './config.js';
import { addDays, localToUtc } from './solar.js';
import { ODBER_FAKTURA } from './tarifa-ceny.js';

/** @typedef {import('./config.js').Tariff} Tariff */

/**
 * Stav pripomienky: koniec obdobia, ktorého sa týka (`koniec`), tri termíny a koľko z nich už nastalo (`stupen` 0 – 3).
 * @typedef {{ koniec: string, terminy: [string, string, string], stupen: number }} Pripomienka
 */

/** Má tarifa ceny pri všetkých pásmach? Bez nich nie je čo pripomínať. @param {Tariff} t */
const maCeny = (t) => t.bands.length > 0 && t.bands.every((b) => typeof b.price === 'number' && Number.isFinite(b.price));

/** Výročie dátumu o `k` rokov; 29. 2. v nepriestupnom roku je 28. 2. @param {string} d @param {number} k */
function vyrocie(d, k) {
    const [y, m, den] = d.split('-').map(Number);
    const posledny = new Date(Date.UTC(y + k, m, 0)).getUTCDate();
    return `${y + k}-${String(m).padStart(2, '0')}-${String(Math.min(den, posledny)).padStart(2, '0')}`;
}

/**
 * Pripomienka tarify v deň `dnes`: koniec obdobia je najbližšie výročie konca zúčtovania (bez neho potvrdenia), ktorého prvá
 * pripomienka príde až po poslednom potvrdení. Tarifa bez cien či bez potvrdenia null.
 * @param {Tariff} t @param {string} dnes @returns {Pripomienka | null}
 */
export function pripomienkaCien(t, dnes) {
    const P = PRIPOMIENKA_CIEN;
    if (!maCeny(t) || !t.potvrdene) return null;
    const zaklad = t.zuctovanie ?? t.potvrdene;
    const prve = Number(t.potvrdene.slice(0, 4)) - Number(zaklad.slice(0, 4)) - 1;
    let k = Math.max(0, prve);
    while (addDays(vyrocie(zaklad, k), -P.predDni) <= t.potvrdene) k++;
    const koniec = vyrocie(zaklad, k);
    /** @type {[string, string, string]} */
    const terminy = [addDays(koniec, -P.predDni), koniec, addDays(koniec, P.poDni)];
    return { koniec, terminy, stupen: terminy.filter((d) => d <= dnes).length };
}

/**
 * Tarifa s cenami potvrdenými dnes. Odber z faktúry dostane dnešný deň, aj odber, ktorý ostal z merania, ktoré už nebeží
 * (`zMerania` false) - človek ho pri potvrdení videl v poliach z faktúry. Tarifa bez cien ostáva, ako je.
 * @param {Tariff} t @param {string} dnes @param {boolean} [zMerania] @returns {Tariff}
 */
export function potvrdCeny(t, dnes, zMerania = false) {
    if (!maCeny(t)) return t;
    const z = t.zlozky;
    const zFaktury = !!z && !!z.odberZ && !zMerania && (z.odberZ === ODBER_FAKTURA || z.odber !== null || z.dodavka !== null);
    return { ...t, potvrdene: dnes, ...(z && zFaktury ? { zlozky: { ...z, odberZ: ODBER_FAKTURA, odberD: dnes } } : {}) };
}

/**
 * Stará tarifa s cenami, ktorá ešte nemá deň potvrdenia, ho dostane dnes (pripomienka o rok). Inak null - netreba nič meniť.
 * @param {Tariff} t @param {string} dnes @returns {Tariff | null}
 */
export const doplnPotvrdenie = (t, dnes) => (maCeny(t) && !t.potvrdene ? { ...t, potvrdene: dnes } : null);

/** Dátum „31. 3.“, s rokom „31. 3. 2027“. @param {string} d @param {boolean} [rok] */
export function datumText(d, rok = false) {
    const [y, m, den] = d.split('-').map(Number);
    return `${den}. ${m}.${rok ? ` ${y}` : ''}`;
}

/**
 * Text oznámenia `i`-tej pripomienky (0 – 2) ku koncu obdobia `koniec`.
 * @param {number} i @param {string} koniec @returns {{ title: string, body: string }}
 */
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

/** Veta bubliny v appke po `stupen`-tej pripomienke (1 – 3). @param {Pripomienka} p */
export function textBubliny(p) {
    const k = datumText(p.koniec);
    if (p.stupen <= 1) return `Zúčtovacie obdobie končí ${k} Platia ceny ešte?`;
    if (p.stupen === 2) return 'Zúčtovacie obdobie dnes končí. Platia ceny ešte?';
    return `Ceny si od zúčtovania ${k} nepotvrdil. Platia ešte?`;
}

/**
 * Text pri Tarife v Nastavení: počas pripomienok jantárový (`tone: 'stale'`), po poslednej červený (`off`). Inak null.
 * @param {Pripomienka | null} p @returns {{ text: string, tone: 'stale' | 'off' } | null}
 */
export function textNastavenia(p) {
    if (!p || p.stupen === 0) return null;
    const k = datumText(p.koniec);
    return p.stupen < 3
        ? { text: `Blíži sa zúčtovanie ${k}, skontroluj ceny`, tone: 'stale' }
        : { text: `Ceny nie sú nové po zúčtovaní ${k}`, tone: 'off' };
}

/**
 * Veta pod skupinou Vyúčtovanie na obrazovke Ceny: kedy príde pripomienka, a keď už prišla, že uložením cien ďalšia príde
 * až o rok. @param {Pripomienka | null} p
 */
export function textTerminu(p) {
    if (!p) return null;
    const koniec = datumText(p.koniec, true);
    if (p.stupen > 0) return `Zúčtovanie ${koniec}: skontroluj ceny a ulož ich, ďalšia pripomienka príde o rok.`;
    return `Najbližšie zúčtovanie je ${koniec}, appka ti ${datumText(p.terminy[0])} pripomenie skontrolovať ceny.`;
}

/**
 * Budíky pripomienok pre Worker (O2): termíny, ktoré ešte len prídu, o PRIPOMIENKA_CIEN.hodinaMin miestneho času, s textom.
 * Tarifa bez pripomienky prázdny zoznam (Worker budíky zruší).
 * @param {Tariff} t @param {Date} now @param {string} dnes @param {string} timezone
 * @returns {Array<{ at: string, title: string, body: string }>}
 */
export function zvoneniaCien(t, now, dnes, timezone) {
    const p = pripomienkaCien(t, dnes);
    if (!p) return [];
    return p.terminy
        .map((d, i) => ({ at: localToUtc(d, PRIPOMIENKA_CIEN.hodinaMin, timezone), ...textPripomienky(i, p.koniec) }))
        .filter((z) => z.at.getTime() > now.getTime())
        .map((z) => ({ ...z, at: z.at.toISOString() }));
}
