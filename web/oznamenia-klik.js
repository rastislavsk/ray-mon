import { OZNAMENIA } from '../shared/config.js';
import { klikCiel, klikZAdresy } from '../shared/oznamenia.js';
import { zOznamenia } from './state.js';

export function initOznamKlik(store, dom) {
    let limit;
    let caka = false;
    const zhasni = () => {
        clearTimeout(limit);
        caka = false;
        store.setState({ tzOziv: null });
    };
    const ukaz = () => {
        if (!store.get().tzOziv) caka = false;
        const el =  (dom.tzCo.querySelector('[data-oziv]'));
        if (!caka || !el || dom.tzCo.classList.contains('hidden')) return;
        caka = false;
        if (el.dataset.oziv === 'plan') dom.tzCo.scrollIntoView({ block: 'start' });
        else el.scrollIntoView({ block: 'center' });
        clearTimeout(limit);
        limit = setTimeout(zhasni, OZNAMENIA.ozivMs);
    };
    const otvor = (ciel) => {
        if (document.hidden) return void document.addEventListener('visibilitychange', () => otvor(ciel), { once: true });
        store.setState({ tzOziv: null });
        caka = true;
        clearTimeout(limit);
        limit = setTimeout(zhasni, OZNAMENIA.ozivCakaMs);
        store.setState({ ...zOznamenia(store.get(), ciel), ...(ciel.udalost === 'ceny' ? { cenyBublina: true } : {}) });
    };
    store.subscribe(ukaz);
    navigator.serviceWorker?.addEventListener('message', (e) => {
        const ciel = klikCiel(e.data);
        if (ciel) otvor(ciel);
    });
    const k = klikZAdresy(location.href);
    if (k === null) return;
    history.replaceState(history.state, '', k.adresa);
    otvor(k.ciel);
}
