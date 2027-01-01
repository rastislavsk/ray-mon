import { autoInfoZ } from '../shared/auto-nabija.js';
import { bojlerInfoZ } from '../shared/bojler.js';
import { klimaStavZ } from '../shared/klima.js';
import { localDateKey } from '../shared/solar.js';
import { isObj } from '../shared/valid.js';
import { zasuvkyZ } from '../shared/zasuvka.js';
import { vlastneZ } from '../shared/zasuvky.js';
import { maInternet, spojenieServera } from './data.js';
import { loadZariadenia, saveZariadenia } from './storage.js';

export function obnovZapamatane(store) {
    const s = store.get();
    if (s.server?.at || s.zdroj?.sposob !== 'huawei-northbound') return;
    const z = loadZariadenia();
    if (!isObj(z) || z.nazov !== s.zdroj.nazov) return;
    store.setState(doplnky(s, z, z.d === localDateKey(new Date(), s.site.timezone)));
}

function doplnky(s, z, dnesne) {
    const auto = autoInfoZ(z.auto);
    const vlastne = vlastneZ(z.vlastne);
    const zasuvky = Object.entries(zasuvkyZ(z.zasuvky));
     const patch = {};
    if (!s.bojler) patch.bojler = bojlerInfoZ(z.bojler);
    if (!s.klima) patch.klima = klimaStavZ(z.klima);
    if (!s.autoNabija) patch.autoNabija = auto && !dnesne ? { ...auto, body: [] } : auto;
    if (!s.vlastne) patch.vlastne = vlastne && !dnesne ? vlastne.map((v) => ({ ...v, dnes: null, body: [] })) : vlastne;
    if (!Object.keys(s.zasuvky ?? {}).length)
        patch.zasuvky = Object.fromEntries(zasuvky.map(([id, v]) => [id, dnesne ? v : { ...v, dnes: [], bezi: false }]));
    return patch;
}

export async function zapisSpojenie(store, hotove) {
    await Promise.allSettled(hotove);
    const server = spojenieServera();
    const mlci = server.zle > server.zije;
    store.setState({ server: { ...server, internet: mlci ? await maInternet() : null } });
    const s = store.get();
    if (mlci || s.zdroj?.sposob !== 'huawei-northbound') return;
    saveZariadenia({
        nazov: s.zdroj.nazov,
        d: localDateKey(new Date(), s.site.timezone),
        bojler: s.bojler ?? null,
        klima: s.klima ?? null,
        auto: s.autoNabija ?? null,
        vlastne: s.vlastne ?? null,
        zasuvky: s.zasuvky ?? {},
    });
}
