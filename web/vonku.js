import { parujIzbuVoWorkeri, vonkuZWorkera } from './data.js';
import { obnovIzbu } from './izba.js';

const OBNOVA_MS = 60e3;
const PRIPAJANIE_MS = 10e3;

let dopyt = 0;
let naposledy = 0;
let izbaNaposledy = 0;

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

export async function parujIzbu(store) {
    const zdroj = store.get().zdroj;
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++dopyt;
    store.setState({ izbaParuje: 'posiela' });
    const vonku = await parujIzbuVoWorkeri(zdroj.pecat);
    if (!vonku) return store.setState({ izbaParuje: 'chyba' });
    store.setState(cislo === dopyt ? { izbaParuje: 'nic', vonku } : { izbaParuje: 'nic' });
}

export function sledujVonku(store) {
    setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        const { tzChip, appSheet } = store.get();
        const pripaja = appSheet === 'vonku' || appSheet === 'izba';
        const krok = pripaja ? PRIPAJANIE_MS : tzChip === 'vonku' ? OBNOVA_MS : Infinity;
        if (Date.now() - naposledy >= krok) void obnovVonku(store);
        const krokIzby = appSheet === 'izba' ? PRIPAJANIE_MS : tzChip === 'svetlo' ? OBNOVA_MS : Infinity;
        if (Date.now() - izbaNaposledy >= krokIzby) {
            izbaNaposledy = Date.now();
            void obnovIzbu(store);
        }
    }, PRIPAJANIE_MS);
}
