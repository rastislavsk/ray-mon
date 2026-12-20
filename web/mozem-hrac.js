import { dnesHraOd, dnesHraPosun } from '../shared/prehravanie.js';
import { localMinutes } from '../shared/solar.js';
import { shows } from './state.js';

export function initHrac(store) {
    let poz = 0;
    let zapisane = null;
    let posledny = 0;
    let beh = 0;

    const tik = (t) => {
        beh = 0;
        const s = store.get();
        if (!s.mzHra) return;
        const p = dnesHraPosun(poz, (t - posledny) / 1000, s.rychlost);
        posledny = t;
        poz = p.poz;
        const min = Math.floor(poz);
        if (!p.koniec) beh = requestAnimationFrame(tik);
        if (min !== zapisane || p.koniec) {
            zapisane = min;
            store.setState({ mzCas: min, mzHra: !p.koniec });
        }
    };

    store.subscribe((s, prev) => {
        if (s.mzHra && !prev.mzHra) {
            poz = dnesHraOd(s.mzCas, localMinutes(s.now, s.site.timezone));
            zapisane = s.mzCas;
            posledny = performance.now();
            if (!beh) beh = requestAnimationFrame(tik);
            return;
        }
        if (!s.mzHra) return;
        if (s.mzCas !== zapisane || !shows(s, 'mozem')) queueMicrotask(() => store.setState({ mzHra: false }));
    });
}
