import { ZASUVKA } from '../shared/config.js';
import { vypniOznam } from './oznam-domacnosti.js';

export function vypniOznamyVeci(store, id, doma) {
    const s = store.get();
    if (id === 'auto') vypniOznam(store, 'auto');
    if (id === 'bojler') for (const m of  (['bojler', 'termin'])) vypniOznam(store, m);
    const zasuvky = s.zasuvky ?? {};
    const inaZasuvka = ZASUVKA.veci.some((v) => v !== id && doma.includes(v) && !!zasuvky[v]);
    if (ZASUVKA.veci.includes(id) && !inaZasuvka) vypniOznam(store, 'zasuvka');
}
