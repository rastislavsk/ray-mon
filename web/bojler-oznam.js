// Oznámenia bojlera: vypínače v paneli Bojler prihlásia či odhlásia odber tohto telefónu vo Workeri. Dva druhy - zapnutie
// a vypnutie ohrevu (`zmeny`, docs/navrhy/spotrebic-koniec-opakovanie.html) a voda nestihne byť v termíne nahriata
// (`termin`, P1 v docs/navrhy/bojler-termin.html). Durable Object účtu pošle push s textom (worker/src/ucet.js).
// Voľba patrí telefónu (BOJLER_OZNAM_STORAGE_KEY, BOJLER_TERMIN_OZNAM_STORAGE_KEY); kreslí ju render/teraz.js.

import { WORKER_BOJLER_OZNAM_URL, WORKER_BOJLER_TERMIN_OZNAM_URL } from '../shared/config.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { saveBojlerOznam, saveBojlerTerminOznam } from './storage.js';

/** @typedef {import('./state.js').Store} Store */
/** @typedef {'zmeny' | 'termin'} DruhOznamu */

/** Kam ide odber, kde je voľba v stave a v telefóne. */
const DRUHY = {
    zmeny: {
        url: WORKER_BOJLER_OZNAM_URL,
        on: /** @type {const} */ ('bojlerOznam'),
        stav: /** @type {const} */ ('bojlerOznamStav'),
        save: saveBojlerOznam,
    },
    termin: {
        url: WORKER_BOJLER_TERMIN_OZNAM_URL,
        on: /** @type {const} */ ('bojlerTerminOznam'),
        stav: /** @type {const} */ ('bojlerTerminOznamStav'),
        save: saveBojlerTerminOznam,
    },
};

/**
 * Vypínač: zapnutie si vypýta povolenie a odber, Worker ho uloží; až potom je zapnuté. Vypnutie odber vo Workeri zruší -
 * telefón bez odberu či bez povolenia ho tam nemá, je vypnuté hneď. Čo zlyhá, povie stav druhu (`bojlerOznamStav`,
 * `bojlerTerminOznamStav`).
 * @param {Store} store @param {boolean} on @param {DruhOznamu} [druh]
 */
export async function zmenOznamBojlera(store, on, druh = 'zmeny') {
    const d = DRUHY[druh];
    const s = store.get();
    if (!s.zdroj || s[d.stav] === 'uklada') return;
    store.setState({ [d.stav]: 'uklada' });
    const odber = await odberSTextom(on);
    const hotovo = () => {
        d.save(on);
        store.setState({ [d.on]: on, [d.stav]: null });
    };
    if (odber === null || typeof odber === 'string') {
        if (!on) return hotovo();
        store.setState({ [d.stav]: odber === 'zakazane' ? 'zakazane' : 'chyba' });
        return;
    }
    if (await posliSOdberom(d.url, { pecat: s.zdroj.pecat, ...odber, on })) return hotovo();
    store.setState({ [d.stav]: 'chyba' });
}

/**
 * Pri štarte: zapnuté oznámenia pošle Workeru znova - push služba mohla odber medzičasom vymeniť. Bez povolenia sa nepýta.
 * @param {Store} store
 */
export async function obnovOznamBojlera(store) {
    const s = store.get();
    const zapnute = /** @type {Array<(typeof DRUHY)[DruhOznamu]>} */ (Object.values(DRUHY)).filter((d) => s[d.on]);
    if (!zapnute.length || !s.zdroj) return;
    const odber = await odberSTextom(false);
    if (!odber || typeof odber === 'string') return;
    for (const d of zapnute) await posliSOdberom(d.url, { pecat: s.zdroj.pecat, ...odber, on: true });
}
