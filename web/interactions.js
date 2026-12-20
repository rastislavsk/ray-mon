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

function initNavigation(store, dom) {
    store.subscribe((state, prev) => {
        if (state.panel !== prev.panel && !dashboard(state)) window.scrollTo(0, 0);
    });
    const go = ( to) => {
        if (dashboard(store.get()) && isColumn(to)) {
            store.setState({ panel: to });
            dom.panels[to].focus();
            history.replaceState({ ...history.state, step: navStep(store.get()) }, '');
            return;
        }
        store.setState(panelChange(store.get().panel, to));
        if (dashboard(store.get())) dom.panels[to].focus();
    };
    for (const p of PANELS) dom.navs[p].addEventListener('click', () => go(p));
    const toSetup = [dom.setup, dom.mzGuessBtn, dom.mzAskBtn, dom.tzGuessBtn, dom.tzAskBtn, dom.tzNoteBtn, dom.sdGuessBtn, dom.sdAskBtn];
    toSetup.push(dom.stAskBtn, dom.stSetupBtn, dom.stMeasureBtn, dom.stPricesBtn, dom.tipBtn);
    const toPanels = () => {
        if (store.get().panel !== 'nastavenie') go('nastavenie');
        if (store.get().known === 'poloha') store.setState(setupStart(store.get()));
    };
    for (const btn of toSetup) btn.addEventListener('click', toPanels);
    let bublina;
    trackHistory(store, {
        step: navStep,
        same: sameNavStep,
        parse: navStepFrom,
        change: navChange,
        home: (s) => navStep({ ...s, ...panelChange(s.panel, 'terazky') }),
        karta: (n) => (n.dash ? 'prehlad' : n.panel),
        kraj: () => {
            store.setState({ spatBublina: true });
            clearTimeout(bublina);
            bublina = setTimeout(() => store.setState({ spatBublina: false }), SPAT.bublinaMs);
        },
    });
}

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

function initPripojene(store, dom) {
    let timer;
    const zhasni = () => {
        clearTimeout(timer);
        timer = undefined;
        store.setState({ meranieBublina: '' });
    };
    store.subscribe((state, prev) => {
        if (!state.meranieBublina && obnovaMerania(prev, state)) queueMicrotask(() => store.setState({ meranieBublina: 'obnovene' }));
        else if (timer === undefined && pripojenieOf(state)) timer = setTimeout(zhasni, PRIPOJENIE_BUBLINA_MS);
    });
    dom.pripojene.addEventListener('click', zhasni);
}

function initLayout(store) {
    const update = () => store.setState({ layout: layoutOf(window.innerWidth) });
    for (const px of Object.values(LAYOUT_PX)) window.matchMedia(`(min-width: ${px}px)`).addEventListener('change', update);
}

export function initInteractions(store, dom) {
    initNavigation(store, dom);
    initStavTip(store, dom);
    initPripojene(store, dom);
    initLayout(store);
    const refresh = createRefresh(store);
    initMozem(store, dom, refresh);
    initTeraz(store, dom, refresh);
    store.subscribe((s, prev) => {
        if (s.radarOblaky !== prev.radarOblaky || s.rychlost !== prev.rychlost) saveRadar(s.radarOblaky, s.rychlost);
    });
    startTicks(store, refresh);
    window.addEventListener('offline', () => store.setState({ online: false }));
    window.addEventListener('online', () => {
        store.setState({ online: true });
        refresh();
    });
    return refresh;
}
