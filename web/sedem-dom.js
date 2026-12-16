// Spotreba domu dneška z histórie Workera pre detail dneška na karte 7 dní (docs/navrhy/7dni-detail-dna.html, A): hodiny,
// ktoré už prešli, ukáže graf namerané, nie naučené. Len pri Huawei Northbound - iný zdroj merania históriu vo Workeri nemá.
// Pýta sa, len keď je detail dneška otvorený, a najviac raz za DETAIL_DNA.domObnovaMin minút (aj keď sa nepodarí).
// Výsledok ide do stavu (`domDnes`), kreslí ho render karty.

import { DETAIL_DNA } from '../shared/config.js';
import { localDateKey } from '../shared/solar.js';
import { domZHistorie } from './auto-den.js';
import { historiaZWorkera } from './data.js';
import { shows } from './state.js';

/** @typedef {import('./state.js').Store} Store */

/**
 * Sleduje stav a pri otvorenom detaile dneška stiahne históriu Workera, keď je stará či z iného dňa.
 * @param {Store} store @param {typeof fetch} [fetchImpl]
 */
export function sledujDomDnes(store, fetchImpl = fetch) {
    let pokusAt = -Infinity;
    let bezi = false;
    store.subscribe(async (s) => {
        const now = Date.now();
        const d = bezi || now - pokusAt < DETAIL_DNA.domObnovaMin * 60000 ? null : naRade(s, now);
        if (!d || s.zdroj?.sposob !== 'huawei-northbound') return;
        bezi = true;
        pokusAt = now;
        const dni = await historiaZWorkera(s.zdroj.pecat, fetchImpl);
        bezi = false;
        if (dni) store.setState({ domDnes: { d, h: domZHistorie(store.get(), d, dni), at: now } });
    });
}

/**
 * Dátum dneška, keď je otvorený detail dneška a história v stave nie je z dneška či je staršia než
 * DETAIL_DNA.domObnovaMin; inak null. @param {import('./state.js').AppState} s @param {number} now
 */
function naRade(s, now) {
    if (!s.forecast || !shows(s, '7dni') || s.weekDetail !== 'day') return null;
    const d = localDateKey(new Date(now), s.site.timezone);
    if (s.forecast.days[Math.min(s.weekDay, s.forecast.days.length - 1)]?.date !== d) return null;
    return s.domDnes?.d === d && now - s.domDnes.at < DETAIL_DNA.domObnovaMin * 60000 ? null : d;
}
