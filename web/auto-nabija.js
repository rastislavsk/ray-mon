import { WORKER_AUTO_OZNAM_URL } from '../shared/config.js';
import { stavAuta } from './data.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { saveAutoOznam } from './storage.js';

let poslany = 0;

export async function obnovAuto(store) {
    const { zdroj } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++poslany;
    const r = await stavAuta(zdroj.pecat);
    const teraz = store.get().zdroj;
    if (!r || cislo !== poslany || teraz?.sposob !== zdroj.sposob || teraz.nazov !== zdroj.nazov) return;
    store.setState({ autoNabija: r.auto });
}

export async function zmenOznamAuta(store, druh, on) {
    const { autoOznam = { z: false, k: false } } = store.get();
    await nastavOznamAuta(store, { ...autoOznam, [druh]: on }, on);
}

export async function vypniOznamAuta(store) {
    const o = store.get().autoOznam;
    if (o && (o.z || o.k)) await nastavOznamAuta(store, { z: false, k: false }, false);
}

async function nastavOznamAuta(store, novy, on) {
    const { zdroj, autoOznamStav = null } = store.get();
    if (!zdroj || autoOznamStav === 'uklada') return;
    const zapnute = novy.z || novy.k;
    store.setState({ autoOznamStav: 'uklada' });
    const odber = await odberSTextom(on);
    const hotovo = () => {
        saveAutoOznam(novy);
        store.setState({ autoOznam: novy, autoOznamStav: null });
    };
    if (odber === null || typeof odber === 'string') {
        if (!zapnute) return hotovo();
        store.setState({ autoOznamStav: odber === 'zakazane' ? 'zakazane' : 'chyba' });
        return;
    }
    if (await posliSOdberom(WORKER_AUTO_OZNAM_URL, { pecat: zdroj.pecat, ...odber, ...novy })) return hotovo();
    store.setState({ autoOznamStav: 'chyba' });
}

export async function obnovOznamAuta(store) {
    const { zdroj, autoOznam } = store.get();
    if (!zdroj || !autoOznam || !(autoOznam.z || autoOznam.k)) return;
    const odber = await odberSTextom(false);
    if (odber && typeof odber !== 'string') await posliSOdberom(WORKER_AUTO_OZNAM_URL, { pecat: zdroj.pecat, ...odber, ...autoOznam });
}
