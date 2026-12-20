import { MOZEM_ITEMS } from './config.js';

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

export function veciShelly(v) {
     const dvojice = [
        ...(v.zasuvky ?? []).map((z) =>  ([z.id, z.n])),
        ...MOZEM_ITEMS.map((i) =>  ([v.spotrebice?.[i.id]?.id, i.device])),
        [v.auto?.id, AUTO],
        [v.bojler, MOZEM_ITEMS.find((i) => i.id === 'bojler')?.device],
    ];
    return new Map(dvojice.flatMap(([id, n]) => (id && n ? [ ([id, n])] : [])));
}

export function menaShelly(zariadenia, veci = new Map()) {
    const mena = zariadenia.map(({ id, meno }) => meno.trim() || veci.get(id) || TYPY[id.split('-')[0].toLowerCase()] || 'Shelly');
    const rovnake = ( i) =>
        zariadenia
            .filter((_, j) => mena[j] === mena[i])
            .map((z) => z.id)
            .sort();
    return mena.map((m, i) => (rovnake(i).length > 1 ? `${m} (${rovnake(i).indexOf(zariadenia[i].id) + 1})` : m));
}
