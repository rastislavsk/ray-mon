import { VETRANIE } from '../shared/config.js';
import { znackaVetrania } from '../shared/vetranie.js';
import { akciaVetrania } from './data.js';

const pecatNb = (store) => {
    const { zdroj } = store.get();
    return zdroj?.sposob === 'huawei-northbound' ? zdroj.pecat : null;
};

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
