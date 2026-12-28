import { poslatVstupy } from '../shared/bojler-termin.js';
import { vstupTerminu } from '../shared/plan-dna.js';
import { bojlerRiadeny } from '../shared/teraz-bojler.js';
import { naucenaPredpoved } from '../shared/ucenie.js';
import { nastavuje } from '../shared/zdroje.js';
import { posliPlanBojlera } from './data.js';

let poslane = null;

export async function posliVstupyBojlera(store, now = new Date(), fetchImpl = fetch) {
    const s = store.get();
    const pecat = s.zdroj && nastavuje(s.zdroj) ? s.zdroj.pecat : null;
    const v = pecat && s.bojler && bojlerRiadeny(s.bojler, now) ? vstupy(s, now) : null;
    if (!pecat || !v) return;
    if (!poslatVstupy(poslane, v, v.kluc, now.getTime())) return;
    const pred = poslane;
    poslane = { ...v, at: now.getTime() };
    if (!(await posliPlanBojlera(pecat, { d: v.d, free: v.free, cena: v.cena, slnko: v.slnko, vt: v.vt }, fetchImpl))) poslane = pred;
}

function vstupy(s, now) {
    const v = vstupTerminu({ ...s, now, forecast: naucenaPredpoved(s.forecast, s.ucenie) }, s.doma ?? []);
    return v && { ...v, kluc: JSON.stringify([s.forecast?.updatedAt ?? '', (s.bezi ?? []).filter((z) => z.d === v.d)]) };
}
