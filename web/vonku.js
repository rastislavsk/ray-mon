import { vonkuZWorkera } from './data.js';

const OBNOVA_MS = 60e3;
const PRIPAJANIE_MS = 10e3;

let dopyt = 0;
let naposledy = 0;

export async function obnovVonku(store) {
    const zdroj = store.get().zdroj;
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++dopyt;
    naposledy = Date.now();
    const r = await vonkuZWorkera(zdroj.pecat);
    const teraz = store.get().zdroj;
    if (!r || cislo !== dopyt || teraz?.sposob !== zdroj.sposob || teraz.nazov !== zdroj.nazov) return;
    store.setState({ vonku: r.vonku, vonkuKluc: r.kluc });
}

export function sledujVonku(store) {
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        const { tzChip, appSheet } = store.get();
        const krok = appSheet === 'vonku' ? PRIPAJANIE_MS : tzChip === 'vonku' ? OBNOVA_MS : Infinity;
        if (Date.now() - naposledy >= krok) void obnovVonku(store);
    }, PRIPAJANIE_MS);
}
