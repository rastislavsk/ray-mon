import { ZASUVKA } from '../shared/config.js';
import { vypniOznamAuta } from './auto-nabija.js';
import { zmenOznamBojlera } from './bojler-oznam.js';
import { zmenOznamZasuvky } from './zasuvka-oznam.js';

export function vypniOznamyVeci(store, id, doma) {
    const s = store.get();
    if (id === 'auto') vypniOznamAuta(store);
    if (id === 'bojler' && s.bojlerOznam) zmenOznamBojlera(store, false);
    if (id === 'bojler' && s.bojlerTerminOznam) zmenOznamBojlera(store, false, 'termin');
    const zasuvky = s.zasuvky ?? {};
    const inaZasuvka = ZASUVKA.veci.some((v) => v !== id && doma.includes(v) && !!zasuvky[v]);
    if (ZASUVKA.veci.includes(id) && s.zasuvkaOznam && !inaZasuvka) zmenOznamZasuvky(store, false);
}
