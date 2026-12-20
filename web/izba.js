import { izbaZWorkera } from './data.js';

let dopyt = 0;

export async function obnovIzbu(store) {
    const z = store.get().zdroj;
    const pecat = z?.sposob === 'huawei-northbound' ? z.pecat : null;
    if (!pecat) return;
    const cislo = ++dopyt;
    const r = await izbaZWorkera(pecat);
    if (!r || cislo !== dopyt) return;
    store.setState({ izba: r.izba, izbaAdresa: r.adresa });
}
