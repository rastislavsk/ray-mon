// Vstupy dňa pre termín bojlera (docs/navrhy/bojler-termin.html, D2): telefón po obnove dát spočíta z Plánu dňa čakaný
// prebytok bez bojlera a cenu siete po štvrťhodinách (vstupTerminu v shared/plan-dna.js) a pošle ich Workerovi, keď sa
// zmenili - najviac raz za BOJLER_TERMIN.posielanieMin minút, nový deň, nová predpoveď či iné behy spotrebičov hneď
// (poslatVstupy v shared/bojler-termin.js). Z nich Worker vyberá, kedy bojler hreje aj zo siete. Len pri Huawei Northbound
// a bojleri, ktorý riadi zásuvka.

import { poslatVstupy } from '../shared/bojler-termin.js';
import { vstupTerminu } from '../shared/plan-dna.js';
import { bojlerRiadeny } from '../shared/teraz-bojler.js';
import { naucenaPredpoved } from '../shared/ucenie.js';
import { posliPlanBojlera } from './data.js';

/** Úložisko stavu, ako ho modul potrebuje. @typedef {import('./refresh.js').RefreshStore} Store */

/** Čo telefón naposledy poslal (v tejto karte prehliadača). @type {import('../shared/bojler-termin.js').Poslane | null} */
let poslane = null;

/**
 * Pošle vstupy dňa, keď je na rade. Predpoveď s učením, tak ako ju kreslí appka (sNaucenim vo web/render/index.js).
 * Keď Worker neodpovie, skúsi to pri ďalšej obnove znova. Nikdy nehádže.
 * @param {Store} store @param {Date} [now] @param {typeof fetch} [fetchImpl]
 */
export async function posliVstupyBojlera(store, now = new Date(), fetchImpl = fetch) {
    const s = store.get();
    const pecat = s.zdroj?.sposob === 'huawei-northbound' ? s.zdroj.pecat : null;
    const v = pecat && s.bojler && bojlerRiadeny(s.bojler, now) ? vstupy(s, now) : null;
    if (!pecat || !v) return;
    if (!poslatVstupy(poslane, v, v.kluc, now.getTime())) return;
    const pred = poslane;
    poslane = { ...v, at: now.getTime() };
    if (!(await posliPlanBojlera(pecat, { d: v.d, free: v.free, cena: v.cena, slnko: v.slnko, vt: v.vt }, fetchImpl))) poslane = pred;
}

/**
 * Vstupy dňa a kľúč stavu, pri ktorého zmene sa posielajú hneď (nová predpoveď, behy spotrebičov dnes); bez nich null.
 * @param {ReturnType<Store['get']>} s @param {Date} now
 */
function vstupy(s, now) {
    const v = vstupTerminu({ ...s, now, forecast: naucenaPredpoved(s.forecast, s.ucenie) }, s.doma ?? []);
    return v && { ...v, kluc: JSON.stringify([s.forecast?.updatedAt ?? '', (s.bezi ?? []).filter((z) => z.d === v.d)]) };
}
