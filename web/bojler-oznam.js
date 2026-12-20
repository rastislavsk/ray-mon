import { WORKER_BOJLER_OZNAM_URL, WORKER_BOJLER_TERMIN_OZNAM_URL } from '../shared/config.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';
import { saveBojlerOznam, saveBojlerTerminOznam } from './storage.js';

const DRUHY = {
    zmeny: {
        url: WORKER_BOJLER_OZNAM_URL,
        on:  ('bojlerOznam'),
        stav:  ('bojlerOznamStav'),
        save: saveBojlerOznam,
    },
    termin: {
        url: WORKER_BOJLER_TERMIN_OZNAM_URL,
        on:  ('bojlerTerminOznam'),
        stav:  ('bojlerTerminOznamStav'),
        save: saveBojlerTerminOznam,
    },
};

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

export async function obnovOznamBojlera(store) {
    const s = store.get();
    const zapnute =  (Object.values(DRUHY)).filter((d) => s[d.on]);
    if (!zapnute.length || !s.zdroj) return;
    const odber = await odberSTextom(false);
    if (!odber || typeof odber === 'string') return;
    for (const d of zapnute) await posliSOdberom(d.url, { pecat: s.zdroj.pecat, ...odber, on: true });
}
