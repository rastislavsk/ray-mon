import { DETAIL_DNA } from '../shared/config.js';
import { localDateKey } from '../shared/solar.js';
import { domZHistorie } from './auto-den.js';
import { historiaZWorkera } from './data.js';
import { shows } from './state.js';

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

function naRade(s, now) {
    if (!s.forecast || !shows(s, '7dni')) return null;
    const d = localDateKey(new Date(now), s.site.timezone);
    if (!s.forecast.days.some((x) => x.date === d)) return null;
    return s.domDnes?.d === d && now - s.domDnes.at < DETAIL_DNA.domObnovaMin * 60000 ? null : d;
}
