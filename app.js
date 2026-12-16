// Štart: DOM, stav z uloženého nastavenia,
// prekreslenie pri každej zmene, poslucháče, prvé načítanie dát.

import { incomingSettings, linkHash, readLink } from './shared/settings.js';
import { initUrlMirror } from './web/settings-store.js';
import { createStore } from './web/store.js';
import {
    dropOldStored,
    loadDayLog,
    loadTeplomer,
    loadKlimaNast,
    loadIzbaPohodlie,
    loadDoma,
    loadBezi,
    loadBojlerOznam,
    loadBojlerTerminOznam,
    loadZasuvkaOznam,
    loadAutoOznam,
    loadRanna,
    loadTrasy,
    loadLook,
    loadRadar,
    loadOdmietnutie,
    loadPripojPamat,
    loadOznamenia,
    loadSettings,
    loadSite,
    loadVlastnaAdresa,
    loadVymazane,
} from './web/storage.js';
import { initOznamZosulad, initOznamZrkadlo, oznamStav } from './web/oznamenia.js';
import { initOznamKlik } from './web/oznamenia-klik.js';
import { initHesloOko } from './web/heslo-oko.js';
import { initBezZoomu } from './web/bez-zoomu.js';
import { obnovOznamBojlera } from './web/bojler-oznam.js';
import { obnovOznamAuta } from './web/auto-nabija.js';
import { obnovOznamZasuvky } from './web/zasuvka-oznam.js';
import { collectDom } from './web/dom.js';
import { initCenyBublina, initCenyPripomienka } from './web/ceny-pripomienka.js';
import { initInteractions } from './web/interactions.js';
import { initParts, preloadParts } from './web/parts.js';
import { render } from './web/render/index.js';
import { initialState, layoutOf } from './web/state.js';

const dom = collectDom();
// Uložená elektráreň; bez nej aspoň poloha (typická strecha).
const saved = loadSettings();
const site = saved ? null : loadSite();
// Odkaz s nastavením (#nastavenie=…): appka ho ponúkne prevziať, sama ho neuloží
// appka. To isté, čo je už uložené, sa neponúka.
// Odkaz, ktorý appka nevie prevziať, nezmizne potichu - ponuka povie prečo (linkError). Adresa,
// ktorú appka v tejto karte zapísala sama, odkazom nie je - po obnovení nesie staré nastavenie.
// Ani vlastná adresa z histórie prehliadača, keď je uložené novšie alebo boli údaje vymazané.
const hash = linkHash(location.pathname, location.hash, loadVlastnaAdresa(), saved !== null || loadVymazane());
const link = readLink(hash);
const linked = link?.settings ?? null;
const incoming = incomingSettings(linked, saved);
// Dáta, ktoré appky už nepoužívajú (zápisy „Pustil/a som“), v telefóne nenechávame.
dropOldStored();
const store = createStore(
    initialState(new Date(), {
        saved,
        site,
        incoming,
        linkError: link?.error ?? null,
        dayLog: loadDayLog(),
        ranna: loadRanna(),
        trasy: loadTrasy(),
        online: navigator.onLine,
        // Prístup k meraniu, ktorý výrobca odmietol - appka po otvorení neskúša zlé heslo hneď znova.
        pristup: loadOdmietnutie(),
        // Tón hlášok a živá obloha, vzhlad-v1.
        look: loadLook(),
        ...loadRadar(),
        // Rozloženie podľa šírky okna (shared/config.js, LAYOUT_PX); pri jej zmene ho prepne interactions.js.
        layout: layoutOf(window.innerWidth),
        // Ranné oznámenie a spotrebiče doma - voľby telefónu.
        oznamenia: loadOznamenia(),
        oznamStav: oznamStav(),
        doma: loadDoma(),
        // Čo človek dnes zapol („Už beží“) - Plán dňa s tým ráta.
        bezi: loadBezi(),
        bojlerOznam: loadBojlerOznam(),
        bojlerTerminOznam: loadBojlerTerminOznam(),
        autoOznam: loadAutoOznam(),
        teplomer: loadTeplomer(),
        klimaNast: loadKlimaNast(),
        izbaPohodlie: loadIzbaPohodlie(),
        zasuvkaOznam: loadZasuvkaOznam(),
        // Server Huawei z posledného pripojenia - sprievodca ním vyplní formulár.
        pripojPamat: loadPripojPamat(),
    }),
);

// Adresa nesie uložené nastavenie - appka pridaná na plochu iPhonu si ho tak prenesie zo Safari.
initUrlMirror(store);
// Service worker ranného oznámenia nevidí localStorage - appka mu nastavenie odkladá sama.
initOznamZrkadlo(store, './');
initOznamZosulad(store);
obnovOznamBojlera(store);
obnovOznamAuta(store);
obnovOznamZasuvky(store);
// Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html): bublina a termíny oznámení pre budík vo Workeri.
initCenyPripomienka(store);
initCenyBublina(store, dom);
// Poslucháči (aj zápis krokov do histórie) sa prihlásia pred prekreslením: nový krok sa tak zapíše
// skôr, než render posunie stránku (detail karty 7 dní začína hore). Prehliadač si pri zápise
// pamätá posun opúšťanej položky a po Späť ho obnoví - musí to byť posun prehľadu, nie nula.
const refresh = initInteractions(store, dom);
// Karty 7 dní, Štatistika a Nastavenie sa sťahujú až keď treba (web/parts.js). Prvé vykreslenie
// počká len na tie, ktoré úvodná obrazovka ukazuje - na telefóne na žiadnu.
await initParts(store, dom, refresh);
store.subscribe((state) => render(state, dom));
render(store.get(), dom);
// Až po prvom prekreslení: história už beží (Späť zbalí plán) a plán dňa sa dá hľadať na stránke.
initOznamKlik(store, dom);
// Oko v poliach s heslom (sprievodca pripojenia, teplomer bojlera).
initHesloOko();
initBezZoomu();
refresh();
preloadParts(store, dom, refresh);
