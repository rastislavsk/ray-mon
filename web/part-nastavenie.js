import { renderImportOffer, renderNastavenie } from './render/nastavenie.js';

export { initNastavenie as init } from './nastavenie-interactions.js';

export function render(state, dom) {
    renderNastavenie(state, dom);
    renderImportOffer(state, dom);
}
