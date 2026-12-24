import { VETRANIE, WORKER_VETRANIE_OZNAM_URL } from '../shared/config.js';
import { znackaVetrania } from '../shared/vetranie.js';
import { akciaVetrania } from './data.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { saveVetranieOznam } from './storage.js';

const pecatNb = (store) => {
    const { zdroj } = store.get();
    return zdroj?.sposob === 'huawei-northbound' ? zdroj.pecat : null;
};

export async function zmenOznamVetrania(store, on) {
    const pecat = pecatNb(store);
    if (!pecat || store.get().vetranieOznamStav === 'uklada') return;
    store.setState({ vetranieOznamStav: 'uklada' });
    const odber = await odberSTextom(on);
    const jeOdber = odber !== null && typeof odber !== 'string';
    const ok = jeOdber ? await posliSOdberom(WORKER_VETRANIE_OZNAM_URL, { pecat, ...odber, on }) : !on;
    if (ok) saveVetranieOznam(on);
    store.setState(
        ok ? { vetranieOznam: on, vetranieOznamStav: null } : { vetranieOznamStav: odber === 'zakazane' ? 'zakazane' : 'chyba' },
    );
}

export async function obnovOznamVetrania(store) {
    const pecat = pecatNb(store);
    if (!pecat || !store.get().vetranieOznam) return;
    const odber = await odberSTextom(false);
    if (odber && typeof odber !== 'string') await posliSOdberom(WORKER_VETRANIE_OZNAM_URL, { pecat, ...odber, on: true });
}

export function initVetraniePecat(store) {
    if (!('caches' in window)) return;
     let posledna;
    const uloz = () => {
        const pecat = store.get().vetranieOznam ? pecatNb(store) : null;
        if (pecat === posledna) return;
        posledna = pecat;
        const hotovo = pecat
            ? caches.open(VETRANIE.cache).then((c) => c.put(VETRANIE.pecat, new Response(JSON.stringify(pecat))))
            : caches.delete(VETRANIE.cache);
        hotovo.catch(() => (posledna = undefined));
    };
    uloz();
    store.subscribe(uloz);
}

async function zavriOtazku(id) {
    try {
        const reg = await navigator.serviceWorker?.getRegistration('./');
        for (const n of (await reg?.getNotifications({ tag: znackaVetrania(id) })) ?? []) n.close();
    } catch {
    }
}

export async function zapisVetranie(store, akcia) {
    const pecat = pecatNb(store);
    if (!pecat || store.get().vetranieStav === 'uklada') return;
    store.setState({ vetranieStav: 'uklada' });
    const vetranie = await akciaVetrania(pecat, akcia);
    const { klima } = store.get();
    store.setState(vetranie ? { klima: klima && { ...klima, vetranie }, vetranieStav: null } : { vetranieStav: 'chyba' });
    if (vetranie && akcia.co === 'odpoved') await zavriOtazku(akcia.id);
}
