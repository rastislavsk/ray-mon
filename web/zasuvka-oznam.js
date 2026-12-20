import { WORKER_SPOTREBIC_OZNAM_URL } from '../shared/config.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { saveZasuvkaOznam } from './storage.js';

export async function zmenOznamZasuvky(store, on) {
    const { zdroj, zasuvkaOznamStav } = store.get();
    if (!zdroj || zasuvkaOznamStav === 'uklada') return;
    store.setState({ zasuvkaOznamStav: 'uklada' });
    const odber = await odberSTextom(on);
    const hotovo = () => {
        saveZasuvkaOznam(on);
        store.setState({ zasuvkaOznam: on, zasuvkaOznamStav: null });
    };
    if (odber === null || typeof odber === 'string') {
        if (!on) return hotovo();
        store.setState({ zasuvkaOznamStav: odber === 'zakazane' ? 'zakazane' : 'chyba' });
        return;
    }
    if (await posliSOdberom(WORKER_SPOTREBIC_OZNAM_URL, { pecat: zdroj.pecat, ...odber, on })) return hotovo();
    store.setState({ zasuvkaOznamStav: 'chyba' });
}

export async function obnovOznamZasuvky(store) {
    const { zdroj, zasuvkaOznam } = store.get();
    if (!zasuvkaOznam || !zdroj) return;
    const odber = await odberSTextom(false);
    if (odber && typeof odber !== 'string') await posliSOdberom(WORKER_SPOTREBIC_OZNAM_URL, { pecat: zdroj.pecat, ...odber, on: true });
}
