import { shareHash } from '../shared/settings.js';
import { savedSettings } from '../shared/setup-flow.js';
import { lenPozera } from '../shared/zdroje.js';
import { saveVlastnaAdresa } from './storage.js';

export * from './storage.js';

export function initUrlMirror(store) {
     let zapisana = null;
    const mirror = (s) => {
        if (s.incoming || s.linkError) return;
        const hash = shareHash(s.known === 'elektraren' && !lenPozera(s.zdroj) ? savedSettings(s) : null, false, true);
        if (location.hash !== hash) history.replaceState(history.state, '', location.pathname + location.search + hash);
        const adresa = location.pathname + hash;
        if (adresa !== zapisana) saveVlastnaAdresa((zapisana = adresa));
    };
    mirror(store.get());
    store.subscribe(mirror);
}
