import { incomingSettings, linkHash, readLink } from './shared/settings.js';
import { neplati } from './shared/pristup.js';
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
    loadVetranieOznam,
    loadZasuvkaOznam,
    loadAutoOznam,
    loadRanna,
    loadTrasy,
    loadLook,
    loadRadar,
    loadOdmietnutie,
    loadPripojPamat,
    loadOznamenia,
    nacitajNastavenie,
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
import { initVetraniePecat, obnovOznamVetrania } from './web/vetranie.js';
import { obnovOznamZasuvky } from './web/zasuvka-oznam.js';
import { collectDom } from './web/dom.js';
import { initChyba } from './web/chyba.js';
import { initCenyBublina, initCenyPripomienka } from './web/ceny-pripomienka.js';
import { initOprava, initOpravaBublina } from './web/oprava.js';
import { initInteractions } from './web/interactions.js';
import { initParts, preloadParts } from './web/parts.js';
import { render } from './web/render/index.js';
import { initialState, layoutOf } from './web/state.js';

const dom = collectDom();
initChyba(dom);
const { saved, zachranene, nahrady } = nacitajNastavenie();
const site = saved || zachranene ? null : loadSite();
const hash = linkHash(location.pathname, location.hash, loadVlastnaAdresa(), saved !== null || zachranene !== null || loadVymazane());
const link = readLink(hash);
const linked = link?.settings ?? null;
const odmietnutie = loadOdmietnutie();
const incoming = incomingSettings(linked, saved, !neplati(odmietnutie, saved?.zdroj ?? null));
dropOldStored();
const store = createStore(
    initialState(new Date(), {
        saved,
        site,
        zachranene,
        nahrady,
        incoming,
        linkError: link?.error ?? null,
        dayLog: loadDayLog(),
        ranna: loadRanna(),
        trasy: loadTrasy(),
        online: navigator.onLine,
        pristup: odmietnutie,
        look: loadLook(),
        ...loadRadar(),
        layout: layoutOf(window.innerWidth),
        oznamenia: loadOznamenia(),
        oznamStav: oznamStav(),
        doma: loadDoma(),
        bezi: loadBezi(),
        bojlerOznam: loadBojlerOznam(),
        bojlerTerminOznam: loadBojlerTerminOznam(),
        autoOznam: loadAutoOznam(),
        teplomer: loadTeplomer(),
        klimaNast: loadKlimaNast(),
        izbaPohodlie: loadIzbaPohodlie(),
        zasuvkaOznam: loadZasuvkaOznam(),
        vetranieOznam: loadVetranieOznam(),
        pripojPamat: loadPripojPamat(),
    }),
);

initUrlMirror(store);
initOznamZrkadlo(store, './');
initOznamZosulad(store);
obnovOznamBojlera(store);
obnovOznamAuta(store);
obnovOznamZasuvky(store);
obnovOznamVetrania(store);
initVetraniePecat(store);
initCenyPripomienka(store);
initCenyBublina(store, dom);
initOpravaBublina(store, dom);
const refresh = initInteractions(store, dom);
await initParts(store, dom, refresh);
store.subscribe((state) => render(state, dom));
render(store.get(), dom);
initOznamKlik(store, dom);
initHesloOko();
initBezZoomu();
refresh();
void initOprava(store, refresh);
preloadParts(store, dom, refresh);
