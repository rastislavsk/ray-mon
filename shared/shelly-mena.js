// Meno Shelly pre človeka (docs/navrhy/shelly-mena.html, A, 15. 12. 2026): meno zo Shelly (do zariadenia ho pošle prepínač
// „Sync device name“ v appke Shelly), bez neho vec, ktorú Shelly v appke meria či riadi, inak typ. Systémové ID nikdy.

import { MOZEM_ITEMS } from './config.js';

/** Typ podľa začiatku systémového ID (pred pomlčkou). Neznámy typ je len „Shelly“. @type {Record<string, string>} */
const TYPY = {
    shelly1g3: 'Shelly 1 Gen3',
    shelly1pmg3: 'Shelly 1PM Gen3',
    shelly1minig3: 'Shelly 1 Mini Gen3',
    shelly1pmminig3: 'Shelly 1PM Mini Gen3',
    shelly2pmg3: 'Shelly 2PM Gen3',
    shelly3em63g3: 'Shelly 3EM-63 Gen3',
    shellyblugwg3: 'Shelly BLU Gateway Gen3',
    shellyplugmg3: 'Shelly Plug M Gen3',
    shellyplugsg3: 'Shelly Plug S Gen3',
};
const AUTO = 'Elektromobil';

/** Zariadenie so systémovým ID. @typedef {{ id?: string | null } | null | undefined} SId */

/**
 * Čo ktoré Shelly v appke meria či riadi: ID → názov veci.
 * @param {{ bojler?: string | null, auto?: SId, spotrebice?: Record<string, SId>, zasuvky?: Array<{ n: string, id?: string }> }} v
 *   `bojler` ID zásuvky bojlera, `spotrebice` podľa id veci, `zasuvky` vlastné s menom od človeka
 * @returns {Map<string, string>}
 */
export function veciShelly(v) {
    /** @type {Array<[string | null | undefined, string | null | undefined]>} */ const dvojice = [
        ...(v.zasuvky ?? []).map((z) => /** @type {[string | undefined, string]} */ ([z.id, z.n])),
        ...MOZEM_ITEMS.map((i) => /** @type {[string | null | undefined, string | null]} */ ([v.spotrebice?.[i.id]?.id, i.device])),
        [v.auto?.id, AUTO],
        [v.bojler, MOZEM_ITEMS.find((i) => i.id === 'bojler')?.device],
    ];
    return new Map(dvojice.flatMap(([id, n]) => (id && n ? [/** @type {[string, string]} */ ([id, n])] : [])));
}

/**
 * Mená viacerých Shelly v tom istom poradí. Rovnaké náhradné názvy (dve zásuvky bez mena) rozlíši poradové číslo.
 * @param {Array<{ id: string, meno: string }>} zariadenia @param {Map<string, string>} [veci] @returns {string[]}
 */
export function menaShelly(zariadenia, veci = new Map()) {
    const mena = zariadenia.map(({ id, meno }) => meno.trim() || veci.get(id) || TYPY[id.split('-')[0].toLowerCase()] || 'Shelly');
    // Číslo podľa ID, nie podľa poradia v zozname - to sa mení podľa toho, kto sa ozval naposledy.
    const rovnake = (/** @type {number} */ i) =>
        zariadenia
            .filter((_, j) => mena[j] === mena[i])
            .map((z) => z.id)
            .sort();
    return mena.map((m, i) => (rovnake(i).length > 1 ? `${m} (${rovnake(i).indexOf(zariadenia[i].id) + 1})` : m));
}
