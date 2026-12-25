import { WORKER_ZASUVKA_URL } from '../shared/config.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { nsOkno } from '../shared/nastavenie-doma.js';
import { menoZasuvky } from '../shared/zasuvky.js';
import { skriptZasuvky } from '../shared/zasuvky-skript.js';
import { klucSkriptu } from './data.js';
import { stepBack } from './nav-back.js';
import { zmenZasuvky } from './zasuvky.js';

const NIC =  ({ stav: 'nic', text: '', schranka: false });

const cisteUi = (store) => ({ ...store.get().zasuvkyUi, chyba: null, pridana: null, zmaz: null });

export function initZasuvky(store, dom) {
    dom.nsZasuvkyZoznam.addEventListener('click', (e) => {
        const el = e.target instanceof Element ? e.target.closest('[data-ns-okno]') : null;
        const okno = el instanceof HTMLElement ? nsOkno(el.dataset.nsOkno) : null;
        if (okno) store.setState({ appSheet: okno, vlastnaSkript: NIC, zasuvkyUi: cisteUi(store) });
    });
    const pridaj = async () => {
        const n = menoZasuvky(dom.nsZasuvkyMeno.value);
        if (!n) return store.setState({ zasuvkyUi: { ...cisteUi(store), chyba: 'zle' } });
        if (await zmenZasuvky(store, { a: 'pridaj', n })) dom.nsZasuvkyMeno.value = '';
    };
    dom.nsZasuvkyPridat.addEventListener('click', () => void pridaj());
    dom.nsZasuvkyMeno.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') void pridaj();
    });
    initVlastna(store, dom);
}

const otvorena = (store) => klucOkna(store.get().appSheet);

function initVlastna(store, dom) {
    const premenuj = () => {
        const k = otvorena(store);
        const n = menoZasuvky(dom.nsVlastnaMeno.value);
        if (!k) return;
        if (!n) return store.setState({ zasuvkyUi: { ...cisteUi(store), chyba: 'zle' } });
        void zmenZasuvky(store, { a: 'premenuj', k, n });
    };
    dom.nsVlastnaPremenovat.addEventListener('click', premenuj);
    dom.nsVlastnaMeno.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') premenuj();
    });
    dom.nsVlastnaSkript.addEventListener('click', () => void skript(store));
    dom.nsVlastnaZmaz.addEventListener('click', () => store.setState({ zasuvkyUi: { ...cisteUi(store), zmaz: otvorena(store) } }));
    dom.nsVlastnaNie.addEventListener('click', () => store.setState({ zasuvkyUi: cisteUi(store) }));
    dom.nsVlastnaAno.addEventListener('click', async () => {
        const k = otvorena(store);
        if (k && (await zmenZasuvky(store, { a: 'zmaz', k }))) stepBack(store, { appSheet: 'zasuvky' });
    });
}

async function skript(store) {
    const { zdroj, vlastne } = store.get();
    const k = otvorena(store);
    const z = vlastne?.find((x) => x.k === k);
    if (!zdroj || !z) return;
    store.setState({ vlastnaSkript: { stav: 'robim', text: '', schranka: false } });
    const pecat = await klucSkriptu(zdroj.pecat, `zasuvka:${z.k}`);
    const text = pecat && skriptZasuvky({ url: WORKER_ZASUVKA_URL, pecat, kluc: z.k, meno: z.n });
    if (!text) return store.setState({ vlastnaSkript: { stav: 'chyba', text: '', schranka: false } });
    const schranka = await navigator.clipboard?.writeText(text).then(
        () => true,
        () => false,
    );
    store.setState({ vlastnaSkript: { stav: 'hotovo', text, schranka: schranka === true } });
}
