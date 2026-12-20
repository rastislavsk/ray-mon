import { beziaci } from '../shared/bezi.js';
import { WORKER_KONIEC_URL } from '../shared/config.js';
import { koniecNotice } from '../shared/oznamenia.js';
import { localDateKey, localMinutes, localToUtc } from '../shared/solar.js';
import { odberSTextom, posliSOdberom } from './oznamenia.js';

export function objednajKoniec(store, id, pytaj = false) {
    void posli(store, id, pytaj);
}

async function posli(store, id, pytaj) {
    const odber = await odberSTextom(pytaj);
    if (odber === null) return;
    if (typeof odber === 'string') {
        store.setState({ koniecOznam: { id, stav: odber } });
        return;
    }
    const s = store.get();
    const now = new Date();
    const tz = s.site.timezone;
    const d = localDateKey(now, tz);
    const beh = beziaci(s.bezi ?? [], id, d, localMinutes(now, tz));
    const text = beh ? koniecNotice({ ...s, now }, { id, devices: s.doma }) : null;
    const ok = await posliSOdberom(WORKER_KONIEC_URL, {
        ...odber,
        id,
        at: beh ? localToUtc(d, beh.k, tz).toISOString() : null,
        ...(text ?? {}),
    });
    if (beh) store.setState({ koniecOznam: { id, stav: ok ? 'ok' : 'chyba' } });
}
