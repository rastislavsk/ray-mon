import { hlavickaModel, pripojenieBublina } from '../../shared/hlavicka.js';
import { shows } from '../state.js';
import { voiceTexts } from '../../shared/messages-core.js';

export function renderHeader(state, dom) {
    const m = hlavickaModel(state, state.voice);
    dom.place.textContent = m.place;
    dom.setup.classList.toggle('hidden', !m.setup || !!state.zachranene);
    dom.setup.textContent = voiceTexts(state.voice).HEADER_TEXTS.setup;
    dom.spatBublina.classList.toggle('hidden', !state.spatBublina);
    dom.spatBublina.textContent = voiceTexts(state.voice).HEADER_TEXTS.spat;
    renderPripojene(state, dom);
}

function renderPripojene(state, dom) {
    const b = pripojenieOf(state);
    dom.pripojene.classList.toggle('hidden', !b);
    dom.pripojeneTitle.textContent = b?.nadpis ?? '';
    dom.pripojeneText.textContent = b?.text ?? '';
}

export function pripojenieOf(state) {
    return shows(state, 'terazky') ? pripojenieBublina({ ...state, caka: state.meranieBublina }) : null;
}
