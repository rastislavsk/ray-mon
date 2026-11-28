// Poslucháče. Každý končí volaním setState; nikto tu nekreslí do DOM.

import { LAYOUT_PX, PANELS, PRIPOJENIE_BUBLINA_MS, SPAT } from '../shared/config.js';
import { trackHistory } from './nav-history.js';
import { createRefresh, startTicks } from './refresh.js';
import { setupStart } from '../shared/setup-flow.js';
import { initMozem } from './mozem-interactions.js';
import { obnovaMerania } from '../shared/hlavicka.js';
import { pripojenieOf } from './render/header.js';
import { saveRadar } from './storage.js';
import { initTeraz } from './teraz-interactions.js';
import { dashboard, isColumn, layoutOf, navChange, navStep, navStepFrom, panelChange, sameNavStep } from './state.js';

/** @typedef {import('./state.js').Store} Store */
/** @typedef {import('./dom.js').Dom} Dom */

/**
 * Navigácia, štítok „Zadaj panely ›“ a výzvy na kartách (všetky vedú do Nastavenia) a tlačidlo
 * Späť. Karty sa ťahom prsta nelistujú, len ťuknutím v navigácii (dni v detaile karty 7 dní
 * listuje web/day-pager.js, viď sedem-interactions.js). V prehľade so stĺpcami navigácia
 * neprepína obrazovku, ale presunie fokus na stĺpec (a stránku k nemu, keď nie je vidieť).
 * @param {Store} store @param {Dom} dom
 */
function initNavigation(store, dom) {
    // Iná karta začína navrchu (aj cez Späť). V prehľade so stĺpcami sa
    // stránka nehýbe - k stĺpcu ju posunie fokus.
    store.subscribe((state, prev) => {
        if (state.panel !== prev.panel && !dashboard(state)) window.scrollTo(0, 0);
    });
    const go = (/** @type {import('./state.js').Panel} */ to) => {
        if (dashboard(store.get()) && isColumn(to)) {
            // Len iný aktívny stĺpec: panel veci, náhľad aj detail v ostatných stĺpcoch ostávajú.
            store.setState({ panel: to });
            dom.panels[to].focus();
            // Nie je to krok navigácie, no položka histórie si stĺpec pamätá - Späť zo Štatistiky či
            // Nastavenia sa tak vráti na stĺpec, z ktorého človek odišiel.
            history.replaceState({ ...history.state, step: navStep(store.get()) }, '');
            return;
        }
        store.setState(panelChange(store.get().panel, to));
        if (dashboard(store.get())) dom.panels[to].focus();
    };
    for (const p of PANELS) dom.navs[p].addEventListener('click', () => go(p));
    const toSetup = [dom.setup, dom.mzGuessBtn, dom.mzAskBtn, dom.tzGuessBtn, dom.tzAskBtn, dom.tzNoteBtn, dom.sdGuessBtn, dom.sdAskBtn];
    toSetup.push(dom.stAskBtn, dom.stSetupBtn, dom.stMeasureBtn, dom.stPricesBtn, dom.tipBtn);
    // Kto pozná len polohu, ide rovno na krok sprievodcu s panelmi. Sú to dva kroky navigácie -
    // Späť z panelov vráti do prehľadu Nastavenia, ako keby ich otvoril odtiaľ.
    const toPanels = () => {
        if (store.get().panel !== 'nastavenie') go('nastavenie');
        if (store.get().known === 'poloha') store.setState(setupStart(store.get()));
    };
    for (const btn of toSetup) btn.addEventListener('click', toPanels);
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let bublina;
    trackHistory(store, {
        step: navStep,
        same: sameNavStep,
        parse: navStepFrom,
        change: navChange,
        home: (s) => navStep({ ...s, ...panelChange(s.panel, 'terazky') }),
        // V prehľade sú všetky stĺpce jedna karta - Späť medzi nimi neskáče na Teraz.
        karta: (n) => (n.dash ? 'prehlad' : n.panel),
        // Späť na štartovú položku: bublina „Ďalším stlačením sa appka zatvorí“, ďalšie Späť appku zavrie.
        kraj: () => {
            store.setState({ spatBublina: true });
            clearTimeout(bublina);
            bublina = setTimeout(() => store.setState({ spatBublina: false }), SPAT.bublinaMs);
        },
    });
}

/**
 * Bublina s vysvetlením stavu merania: ťuknutie na bodku a čas ju otvorí aj zavrie, ťuknutie
 * kamkoľvek mimo nej (priehľadná vrstva pod ňou, aby nič pod bublinou nespustilo) a Escape ju
 * zavrú. Tlačidlo v nej vedie do Nastavenia (initNavigation) a bublinu tiež zavrie.
 * @param {Store} store @param {Dom} dom
 */
function initStavTip(store, dom) {
    const close = () => store.setState({ stavTip: false });
    dom.live.addEventListener('click', () => store.setState({ stavTip: !store.get().stavTip }));
    dom.tipBg.addEventListener('click', close);
    dom.tipBtn.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !store.get().stavTip) return;
        close();
        dom.live.focus();
    });
}

/**
 * Bublina „Meranie pripojené“ či „Meranie sa obnovilo“: keď sa meranie vráti z výpadku, appka si ju
 * poznačí (obnovaMerania). Zhasne sama PRIPOJENIE_BUBLINA_MS po tom, ako sa ukázala, alebo hneď po
 * ťuknutí. Ukáže sa raz - zhasnutie zruší jej čakanie (meranieBublina).
 * @param {Store} store @param {Dom} dom
 */
function initPripojene(store, dom) {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const zhasni = () => {
        clearTimeout(timer);
        timer = undefined;
        store.setState({ meranieBublina: '' });
    };
    store.subscribe((state, prev) => {
        // Zápis až po tomto prekreslení: vnorený setState by ostatní odberatelia (render) dostali
        // skôr než tento stav a ten by bublinu po ňom zase skryl.
        if (!state.meranieBublina && obnovaMerania(prev, state)) queueMicrotask(() => store.setState({ meranieBublina: 'obnovene' }));
        else if (timer === undefined && pripojenieOf(state)) timer = setTimeout(zhasni, PRIPOJENIE_BUBLINA_MS);
    });
    dom.pripojene.addEventListener('click', zhasni);
}

/**
 * Rozloženie podľa šírky okna: pri otočení tabletu či zmene okna sa prepne hneď. Stav (otvorený
 * detail, náhľad, sprievodca) sa pri tom nemení, mení sa len to, čo je kde.
 * @param {Store} store
 */
function initLayout(store) {
    const update = () => store.setState({ layout: layoutOf(window.innerWidth) });
    for (const px of Object.values(LAYOUT_PX)) window.matchMedia(`(min-width: ${px}px)`).addEventListener('change', update);
}

/**
 * Poslucháče jadra appky. Karty 7 dní, Štatistika a Nastavenie majú vlastné, prihlási ich
 * web/parts.js, keď sa ich kód načíta.
 * @param {Store} store @param {Dom} dom @returns {() => Promise<void>} obnova dát
 */
export function initInteractions(store, dom) {
    initNavigation(store, dom);
    initStavTip(store, dom);
    initPripojene(store, dom);
    initLayout(store);
    const refresh = createRefresh(store);
    initMozem(store, dom, refresh);
    initTeraz(store, dom, refresh);
    // Voľby Radaru a rýchlosť prehrávania si pamätá telefón. Rýchlosť mení aj karta Dnes, preto sa ukladá tu v jadre.
    store.subscribe((s, prev) => {
        if (s.radarOblaky !== prev.radarOblaky || s.rychlost !== prev.rychlost) saveRadar(s.radarOblaky, s.rychlost);
    });
    startTicks(store, refresh);
    // Bez internetu karty povedia, prečo nemajú dáta; keď sa vráti, dáta sa hneď obnovia.
    window.addEventListener('offline', () => store.setState({ online: false }));
    window.addEventListener('online', () => {
        store.setState({ online: true });
        refresh();
    });
    return refresh;
}
