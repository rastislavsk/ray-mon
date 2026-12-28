import { klimaUkaz } from '../shared/klima.js';
import { posunCiel } from '../shared/klima-riadenie.js';
import { localDateKey, localMinutes } from '../shared/solar.js';
import { nastavuje } from '../shared/zdroje.js';
import { ulozRiadenieKlimy } from './data.js';

let poslane = null;

export function predpovedHodin(days, now, tz) {
    const od = Math.floor(now.getTime() / 60000) * 60000 - localMinutes(now, tz) * 60000;
    const i = days.findIndex((d) => d.date === localDateKey(now, tz));
    if (i < 0) return null;
     const t = [];
     const rh = [];
    for (const den of days.slice(i, i + 2)) {
        for (let h = 0; h < 24; h++) {
            const x = den.hourly.find((y) => y.hour === h);
            if (typeof x?.temp !== 'number' || typeof x.rh !== 'number') return t.length ? { od, t, rh } : null;
            t.push(x.temp);
            rh.push(x.rh);
        }
    }
    return { od, t, rh };
}

export async function posliPredpovedKlime(store, now = new Date(), fetchImpl = fetch) {
    const s = store.get();
    if (!s.zdroj || !nastavuje(s.zdroj) || !s.forecast || !klimaUkaz(s.klima ?? null, now.getTime())) return;
    const kluc = JSON.stringify([s.zdroj.nazov, s.forecast.updatedAt ?? '', localDateKey(now, s.site.timezone)]);
    if (kluc === poslane) return;
    const predpoved = predpovedHodin(s.forecast.days, now, s.site.timezone);
    if (!predpoved) return;
    const pred = poslane;
    poslane = kluc;
    if (!(await ulozRiadenieKlimy(s.zdroj.pecat, { predpoved }, fetchImpl))) poslane = pred;
}

export async function zmenCiel(store, smer) {
    const { zdroj, klima, klimaCiel } = store.get();
    const stara = klima?.riadenie;
    if (zdroj?.sposob !== 'huawei-northbound' || !klima || !stara || klimaCiel === 'uklada') return;
    const ciel = posunCiel(stara.ciel, smer);
    store.setState({ klima: { ...klima, riadenie: { ...stara, ciel } }, klimaCiel: 'uklada' });
    const r = await ulozRiadenieKlimy(zdroj.pecat, { ciel });
    const teraz = store.get().klima;
    const riadenie = r ? (r.riadenie ?? { ...stara, ciel }) : stara;
    store.setState({ klima: teraz && { ...teraz, riadenie }, klimaCiel: r ? null : 'chyba' });
}
