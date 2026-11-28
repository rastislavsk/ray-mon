// Prehrávanie posuvníka dňa na karte Dnes (docs/navrhy/dnes-prehravanie.html, B + T2 + K1 + R1): Play pustí deň od
// bežca (alebo od teraz) a každá snímka posunie zvolený čas `mzCas` - obloha, výkon aj počasie idú s ním, ako pri ťahu
// prstom. Na konci dňa zastane, ďalšie Play ide od začiatku. Kto čas zmení inak (prst, odtlačok, iná karta), prehrávanie
// zastaví. Výpočet je v shared/prehravanie.js, kreslí render/mozem.js.

import { dnesHraOd, dnesHraPosun } from '../shared/prehravanie.js';
import { localMinutes } from '../shared/solar.js';
import { shows } from './state.js';

/** @param {import('./state.js').Store} store */
export function initHrac(store) {
    /** Poloha prehrávania (minúta dňa, nezaokrúhlená). */
    let poz = 0;
    /** Čas, ktorý naposledy zapísal tento prehrávač - iný znamená, že ho zmenil niekto iný. @type {number | null} */
    let zapisane = null;
    let posledny = 0;
    let beh = 0;

    /** @param {number} t */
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
        // Zápis až po tomto prekreslení: vnorený setState by ostatní odberatelia dostali skôr než tento stav.
        if (s.mzCas !== zapisane || !shows(s, 'mozem')) queueMicrotask(() => store.setState({ mzHra: false }));
    });
}
