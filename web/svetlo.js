import { SVETLO } from '../shared/config.js';
import { poPrikaze, svieti } from '../shared/svetlo.js';
import { nastavSvetlo, svetloZWorkera } from './data.js';

let dopyt = 0;
let zmena = 0;
let caka = null;
let posiela = false;
let potvrdeny = null;

const pecatOf = (store) => {
    const z = store.get().zdroj;
    return z?.sposob === 'huawei-northbound' ? z.pecat : null;
};

export async function obnovSvetlo(store) {
    const pecat = pecatOf(store);
    if (!pecat || posiela || caka) return;
    const cislo = ++dopyt;
    const zmenaPred = zmena;
    const r = await svetloZWorkera(pecat);
    if (!r || cislo !== dopyt || zmenaPred !== zmena || pecatOf(store) !== pecat) return;
    store.setState({ svetlo: r.svetlo, svetloAdresa: r.adresa });
}

export function zmenSvetlo(store, prikaz) {
    const s = store.get().svetlo ?? null;
    if (!s || !svieti(s)) return;
    if (!posiela && !caka) potvrdeny = s;
    zmena++;
    caka = prikaz;
    store.setState({ svetlo: { ...s, ...poPrikaze(s, prikaz) }, svetloChyba: false });
    void posli(store);
}

async function posli(store) {
    if (posiela) return;
    posiela = true;
    try {
        while (caka) {
            const p = caka;
            caka = null;
            const pecat = pecatOf(store);
            const r = pecat ? await nastavSvetlo(pecat, p) : null;
            if (!r?.ok) {
                const svetlo = r?.svetlo ?? potvrdeny;
                store.setState({ svetloChyba: r ? 'svetlo' : 'server', ...(svetlo ? { svetlo } : {}) });
                caka = null;
            } else if (r.svetlo) potvrdeny = r.svetlo;
            await new Promise((ok) => setTimeout(ok, SVETLO.posielanieMs));
        }
    } finally {
        posiela = false;
    }
}

export function sledujSvetlo(store) {
    setInterval(() => {
        if (store.get().tzChip === 'svetlo' && document.visibilityState === 'visible') void obnovSvetlo(store);
    }, SVETLO.obnovaMs);
}
