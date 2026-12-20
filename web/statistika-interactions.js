import { STATS_PERIODS } from '../shared/stats.js';
import { trasyPre, zaokruhli } from '../shared/trasy.js';
import { stiahniTrasy } from './data.js';
import { shows } from './state.js';
import { saveTrasy } from './storage.js';

export function initStatistika(store, dom, refresh) {
    dom.stPoster.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-period]') : null;
        const period = btn instanceof HTMLElement && STATS_PERIODS.find((p) => p === btn.dataset.period);
        if (period) store.setState({ statsPeriod: period });
    });
    dom.stRetry.addEventListener('click', () => {
        store.setState({ loading: true });
        refresh({ skus: true });
    });
    store.subscribe(() => trasyKeTreba(store));
    trasyKeTreba(store);
}

const pytane = new Set();

async function trasyKeTreba(store) {
    const s = store.get();
    if (s.known === 'nic' || !shows(s, 'statistika') || trasyPre(s.trasy, s.site)) return;
    const p = zaokruhli(s.site);
    const kluc = `${p.lat},${p.lon}`;
    if (pytane.has(kluc)) return;
    pytane.add(kluc);
    const trasy = await stiahniTrasy(s.site);
    if (!trasy || !trasyPre(trasy, store.get().site)) return;
    saveTrasy(trasy);
    store.setState({ trasy });
}
