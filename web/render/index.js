import { PANELS } from '../../shared/config.js';
import { skyNow } from '../../shared/sky.js';
import { pocasieTeraz } from '../../shared/teraz.js';
import { loaded } from '../parts.js';
import { dashboard, isColumn, PARTS, partOf, ready, shows } from '../state.js';
import { renderHeader } from './header.js';
import { renderMozem } from './mozem.js';
import { sNaucenim } from './naucene.js';
import { renderTeraz } from './teraz.js';
import { show } from './write.js';

function renderSky(state, dom) {
    const dnes = shows(state, 'mozem') && !dashboard(state);
    const chvila = { ...state, previewMinutes: dnes ? (state.mzCas ?? null) : null };
    const sky = skyNow(chvila, state.liveSky, pocasieTeraz(chvila));
    dom.root.style.setProperty('--s1', sky.top);
    dom.root.style.setProperty('--s2', sky.bottom);
    dom.root.style.setProperty('--s3', sky.shade);
    dom.root.style.setProperty('--s4', sky.nav);
    dom.root.style.setProperty('--dl-sklo', sky.sklo);
    if (dom.themeColor.content !== sky.top) dom.themeColor.content = sky.top;
    dom.root.dataset.sky = sky.weather ?? 'offline';
    dom.root.toggleAttribute('data-calm', !state.liveSky);
}

function renderPanels(state, dom) {
    const dash = dashboard(state);
    dom.root.dataset.layout = state.layout;
    dom.root.toggleAttribute('data-dash', dash);
    dom.page.dataset.panel = state.panel;
    dom.page.dataset.dir = state.panelDir > 0 ? 'next' : 'prev';
    dom.dashTitle.classList.toggle('hidden', !dash);
    if (!shows(state, 'terazky') && !shows(state, 'mozem')) show(dom.wx, false);
    for (const p of PANELS) {
        const column = dash && isColumn(p);
        dom.panels[p].classList.toggle('hidden', !shows(state, p) || !ready(state, p));
        dom.panels[p].toggleAttribute('data-on', column && p === state.panel);
        if (column) dom.panels[p].tabIndex = -1;
        else dom.panels[p].removeAttribute('tabindex');
        if (column) dom.titles[p].setAttribute('aria-level', '2');
        else dom.titles[p].removeAttribute('aria-level');
        if (p === state.panel) dom.navs[p].setAttribute('aria-current', 'page');
        else dom.navs[p].removeAttribute('aria-current');
    }
}

function renderWait(state, dom) {
    const panel = PANELS.find((p) => shows(state, p) && !ready(state, p));
    const part = panel ? partOf(panel) : null;
    const st = part ? state.parts[part] : undefined;
    show(dom.wait, !!panel);
    show(dom.waitLoading, !st);
    show(dom.waitFail, !!st);
    show(dom.waitAgain, st === 'chyba');
    show(dom.waitRetry, st === 'chyba');
    show(dom.waitLater, st === 'koniec');
}

export function render(raw, dom) {
    const state = sNaucenim(raw);
    const casti = PARTS.map((part) => (state.parts[part] === 'ok' ? loaded[part]?.render : undefined));
     const chyby = [];
    for (const kresli of [renderSky, renderHeader, renderPanels, renderWait, renderMozem, renderTeraz, ...casti]) {
        try {
            kresli?.(state, dom);
        } catch (err) {
            chyby.push(err);
        }
    }
    if (chyby.length) throw chyby[0];
}
