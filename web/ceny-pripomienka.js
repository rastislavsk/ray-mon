import { WORKER_CENY_URL } from '../shared/config.js';
import { localDateKey } from '../shared/solar.js';
import { doplnPotvrdenie, potvrdCeny, pripomienkaCien, zvoneniaCien } from '../shared/tarifa-pripomienka.js';
import { stepEdit } from '../shared/setup-flow.js';
import { lenPozera, odberZoZdroja } from '../shared/zdroje.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { panelChange } from './state.js';
import { loadCenyBudik, loadCenyVidene, saveCenyBudik, saveCenyVidene, saveSettings } from './storage.js';

const dnes = (s) => localDateKey(new Date(), s.site.timezone);

function ulozTarifu(store, tariff) {
    const s = store.get();
    saveSettings({ site: s.site, plant: s.plant, tariff, zdroj: s.zdroj });
    store.setState({ tariff, ...(s.setupStep ? {} : { settingsDraft: { ...s.settingsDraft, tariff } }) });
}

export function initCenyPripomienka(store) {
    const s = store.get();
    if (s.known !== 'elektraren' || lenPozera(s.zdroj)) return;
    const doplnena = doplnPotvrdenie(s.tariff, dnes(s));
    if (doplnena) ulozTarifu(store, doplnena);
    const p = pripomienkaCien(store.get().tariff, dnes(s));
    const kluc = p && p.stupen > 0 ? `${p.koniec}|${p.stupen}` : '';
    if (kluc && kluc !== loadCenyVidene()) {
        saveCenyVidene(kluc);
        store.setState({ cenyBublina: true });
    }
    let tarifa = store.get().tariff;
    void posliBudik(store);
    store.subscribe((st) => {
        if (st.tariff === tarifa) return;
        tarifa = st.tariff;
        void posliBudik(store);
    });
}

async function posliBudik(store) {
    const s = store.get();
    if (s.known !== 'elektraren' || lenPozera(s.zdroj)) return;
    const odber = await odberSTextom(false);
    if (odber === null || typeof odber === 'string') return;
    const now = new Date();
    const zvonenia = zvoneniaCien(s.tariff, now, localDateKey(now, s.site.timezone), s.site.timezone);
    const podpis = JSON.stringify([odber.endpoint, zvonenia]);
    if (podpis === loadCenyBudik()) return;
    if (await posliSOdberom(WORKER_CENY_URL, { ...odber, zvonenia })) saveCenyBudik(podpis);
}

export function initCenyBublina(store, dom) {
    dom.cenyBublinaUprav.addEventListener('click', () => {
        const s = store.get();
        store.setState({ ...panelChange(s.panel, 'nastavenie'), nsOpen: 'elektraren', ...stepEdit(s, 'ceny', true), cenyBublina: false });
    });
    dom.cenyBublinaOk.addEventListener('click', () => {
        const s = store.get();
        const d = dnes(s);
        store.setState({ cenyBublina: false });
        ulozTarifu(store, potvrdCeny(s.tariff, d, odberZoZdroja(s.tariff, s.zdroj, d)));
    });
}
