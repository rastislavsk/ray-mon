// Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, F1 + B1 + O2, 2. 12. 2026). Pri štarte appky:
// starej tarife s cenami doplní dnešok ako deň potvrdenia, ukáže bublinu, keď nastala pripomienka, ku ktorej ešte nebola
// (B1), a pošle budíku vo Workeri termíny oznámení (O2) - pri štarte a pri každej zmene tarify, len keď sa niečo zmenilo
// a telefón má odber oznámení (na povolenie sa nepýta). Termíny počíta shared/tarifa-pripomienka.js.

import { WORKER_CENY_URL } from '../shared/config.js';
import { localDateKey } from '../shared/solar.js';
import { doplnPotvrdenie, potvrdCeny, pripomienkaCien, zvoneniaCien } from '../shared/tarifa-pripomienka.js';
import { stepEdit } from '../shared/setup-flow.js';
import { odberZoZdroja } from '../shared/zdroje.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { panelChange } from './state.js';
import { loadCenyBudik, loadCenyVidene, saveCenyBudik, saveCenyVidene, saveSettings } from './storage.js';

/** @typedef {import('./state.js').Store} Store */
/** @typedef {import('./state.js').AppState} AppState */

/** Dnešný deň v elektrárni. @param {AppState} s */
const dnes = (s) => localDateKey(new Date(), s.site.timezone);

/** Uloží tarifu do nastavenia aj stavu (aj do rozpísaného, kým sprievodca nie je otvorený). @param {Store} store @param {AppState['tariff']} tariff */
function ulozTarifu(store, tariff) {
    const s = store.get();
    saveSettings({ site: s.site, plant: s.plant, tariff, zdroj: s.zdroj });
    store.setState({ tariff, ...(s.setupStep ? {} : { settingsDraft: { ...s.settingsDraft, tariff } }) });
}

/**
 * Pri štarte appky: doplní deň potvrdenia starej tarife, rozhodne o bublinke a pošle termíny budíku. Pri každej zmene tarify
 * termíny pošle znova (len keď sú iné, než naposledy). @param {Store} store
 */
export function initCenyPripomienka(store) {
    const s = store.get();
    if (s.known !== 'elektraren') return;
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

/**
 * Pošle Workeru termíny pripomienok s textami (O2). Telefón bez odberu oznámení nič neposiela; čo už Worker má, neposiela
 * znova. @param {Store} store
 */
async function posliBudik(store) {
    const s = store.get();
    if (s.known !== 'elektraren') return;
    const odber = await odberSTextom(false);
    if (odber === null || typeof odber === 'string') return;
    const now = new Date();
    const zvonenia = zvoneniaCien(s.tariff, now, localDateKey(now, s.site.timezone), s.site.timezone);
    const podpis = JSON.stringify([odber.endpoint, zvonenia]);
    if (podpis === loadCenyBudik()) return;
    if (await posliSOdberom(WORKER_CENY_URL, { ...odber, zvonenia })) saveCenyBudik(podpis);
}

/**
 * Tlačidlá bubliny: „Upraviť“ otvorí obrazovku Ceny (jeden krok navigácie, z ťuknutia), „Je to aktuálne“ ceny potvrdí.
 * @param {Store} store @param {{ cenyBublinaUprav: HTMLButtonElement, cenyBublinaOk: HTMLButtonElement }} dom
 */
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
