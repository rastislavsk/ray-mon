import { autoDnes, autoKrok, domDnes } from '../shared/auto-slnko.js';
import { daylightSpan, localDateKey, localMinutes } from '../shared/solar.js';
import { domSKlimou, klimaKw, naucenaPredpoved } from '../shared/ucenie.js';
import { historiaZWorkera } from './data.js';
import { loadAutoDen, saveAutoDen } from './storage.js';

export async function obnovAutoDen(store, fetchImpl = fetch) {
    const s = store.get();
    if (!s.forecast || !(s.doma ?? []).includes('auto')) return;
    const now = new Date();
    const tz = s.site.timezone;
    const d = localDateKey(now, tz);
    const ulozene = loadAutoDen();
    const krok = autoKrok(ulozene, { d, nowMin: localMinutes(now, tz), zapad: daylightSpan(s.site, d).to });
    if (!krok) {
        if (ulozene && JSON.stringify(ulozene) !== JSON.stringify(s.autoDen ?? null)) store.setState({ autoDen: ulozene });
        return;
    }
    const dom = krok === 'vecer' ? await domVecer(store, d, fetchImpl) : null;
    if (dom === undefined) return;
    const teraz = { ...store.get(), now };
    const input = { ...teraz, forecast: naucenaPredpoved(teraz.forecast, teraz.ucenie) };
    const autoDen = { d, ...autoDnes(input, dom), vecer: krok === 'vecer' };
    saveAutoDen(autoDen);
    store.setState({ autoDen });
}

async function domVecer(store, d, fetchImpl) {
    const s = store.get();
    const dni = s.zdroj?.sposob === 'huawei-northbound' ? await historiaZWorkera(s.zdroj.pecat, fetchImpl) : [];
    if (!dni) return undefined;
    return domZHistorie(s, d, dni);
}

export function domZHistorie(s, d, dni) {
    const naucena = klimaKw(s.ucenie, s.forecast?.days, d);
    const hod = s.klima?.hod?.d === d ? s.klima.hod.k : null;
    const klima = naucena.map((kw, h) => (hod ? hod[h] / 1000 : kw));
    return domDnes(domSKlimou(s.ucenie, s.forecast?.days, d), dni, s.bezi ?? [], d, klima);
}
