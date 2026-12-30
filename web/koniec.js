import { beziaci, koncePoslat } from '../shared/bezi.js';
import { WORKER_KONIEC_URL } from '../shared/config.js';
import { koniecNotice } from '../shared/oznamenia.js';
import { localDateKey, localMinutes, localToUtc } from '../shared/solar.js';
import { meria } from '../shared/zasuvka.js';
import { odberSTextom, zapisOdber } from './oznamenia.js';
import { loadKonce, saveKonce } from './storage.js';

let rad = Promise.resolve();

export function objednajKoniec(store, id, pytaj = false) {
    void objednaj(store, id, pytaj);
}

async function objednaj(store, id, pytaj) {
    const odber = await odberSTextom(pytaj);
    if (odber === null) return;
    if (typeof odber === 'string') {
        store.setState({ koniecOznam: { id, stav: odber } });
        return;
    }
    await posli(store, id, odber);
}

function posli(store, id, odber) {
    const uloha = async () => {
        const s = store.get();
        const now = new Date();
        const tz = s.site.timezone;
        const d = localDateKey(now, tz);
        const beh = beziaci(s.bezi ?? [], id, d, localMinutes(now, tz));
        const text = beh ? koniecNotice({ ...s, now }, { id, devices: s.doma }) : null;
        const zapis = { id, d, k: beh?.k ?? null };
        const ostatne = () => loadKonce().filter((o) => o.id !== id);
        saveKonce([...ostatne(), { ...zapis, ok: false }]);
        const at = beh ? localToUtc(d, beh.k, tz).toISOString() : null;
        const stav = await zapisOdber(WORKER_KONIEC_URL, { ...odber, id, at, ...(text ?? {}) });
        if (stav !== 'chyba') saveKonce([...ostatne(), ...(stav === 'ok' && beh ? [{ ...zapis, ok: true }] : [])]);
        if (beh) store.setState({ koniecOznam: { id, stav: stav === 'ok' ? 'ok' : 'chyba' } });
    };
    return (rad = rad.then(uloha, uloha));
}

export async function zladKonce(store) {
    const stare = loadKonce();
    if (!stare.length) return;
    const s = store.get();
    const now = new Date();
    const tz = s.site.timezone;
    const zoZasuvky = ( id) => meria(s.zasuvky, id, now.getTime());
    const { poslat, konce } = koncePoslat(stare, s.bezi ?? [], localDateKey(now, tz), localMinutes(now, tz), zoZasuvky);
    if (konce.length !== stare.length) saveKonce(konce);
    if (!poslat.length) return;
    const odber = await odberSTextom(false);
    if (odber === null || odber === 'zakazane') return void saveKonce([]);
    if (typeof odber === 'string') return;
    for (const id of poslat) await posli(store, id, odber);
}
