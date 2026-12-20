import { BUBLINY } from '../shared/dnes-bubliny.js';
import { dnesOsMinuta } from '../shared/dnes-nebo.js';
import { dalsiaRychlost } from '../shared/prehravanie.js';
import { localMinutes } from '../shared/solar.js';
import { bindKarty } from './mozem-karty.js';
import { initHrac } from './mozem-hrac.js';
import { sledujObzor } from './mozem-obzor.js';
import { stepBack } from './nav-back.js';
import { initSheet } from './sheet.js';
import { shows } from './state.js';
import { bindDayScrub } from './teraz-gestures.js';

const MZ_BUBLINY = ['dnes', 'zajtra', ...BUBLINY];

export function initMozem(store, dom, refresh) {
    dom.mzRetry.addEventListener('click', () => {
        store.setState({ loading: true });
        refresh({ skus: true });
    });
    dom.mzKarty.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-bublina]') : null;
        const kind = btn instanceof HTMLElement ? btn.dataset.bublina : null;
        const chip = MZ_BUBLINY.find((c) => c === kind);
        if (chip) store.setState({ mzChip: chip, panel: 'mozem' });
    });
    initSheet(dom.mzTriedaSheet, () => stepBack(store, { mzChip: null }));
    initSheet(dom.mzBublinaSheet, () => stepBack(store, { mzChip: null }));
    bindKarty(dom.mzKarty, dom.mzBodky, [dom.mzPasSpat, dom.mzPasDalej]);
    sledujObzor(dom.panels.mozem, dom.mzOs, dom.wx);
    initOs(store, dom);
}

function initOs(store, dom) {
    const nowMin = () => localMinutes(store.get().now, store.get().site.timezone);
    bindDayScrub(dom.mzOs, {
        active: () => {
            const s = store.get();
            return shows(s, 'mozem') && s.known !== 'nic' && !!s.forecast;
        },
        current: () => store.get().mzCas ?? null,
        nowMin,
        preview: (min) => store.setState({ mzCas: min, panel: 'mozem' }),
        reset: () => store.setState({ mzCas: null }),
        naCas: (rel) => dnesOsMinuta(rel, nowMin()),
    });
    initHrac(store);
    dom.mzHraj.addEventListener('click', () => store.setState({ mzHra: !store.get().mzHra, panel: 'mozem' }));
    dom.mzRychlost.addEventListener('click', () => store.setState({ rychlost: dalsiaRychlost(store.get().rychlost), panel: 'mozem' }));
    dom.mzOdtlacok.addEventListener('click', () => {
        store.setState({ mzCas: null });
        dom.mzOs.focus();
    });
}
