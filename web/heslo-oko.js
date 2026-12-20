import { HESLO_OKO } from '../shared/setup-texts.js';

const OKO_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>' +
    '<path class="oko-ciara" d="M4 4l16 16"/></svg>';

export const okoHtml = (inputId) =>
    `<button type="button" class="oko" data-oko aria-controls="${inputId}" aria-label="${HESLO_OKO.ukaz}">${OKO_SVG}</button>`;

const poleOka = (btn) => {
    const el = document.getElementById(btn.getAttribute('aria-controls') || '');
    return el instanceof HTMLInputElement ? el : null;
};

function nastav(btn, vidno) {
    const pole = poleOka(btn);
    if (!pole) return;
    pole.type = vidno ? 'text' : 'password';
    btn.dataset.vidno = String(vidno);
    btn.setAttribute('aria-label', vidno ? HESLO_OKO.skry : HESLO_OKO.ukaz);
}

function skryVsetky() {
    for (const btn of document.querySelectorAll('[data-oko][data-vidno="true"]')) nastav( (btn), false);
}

export function initHesloOko() {
    for (const btn of document.querySelectorAll('[data-oko]:empty')) btn.outerHTML = okoHtml(btn.getAttribute('aria-controls') || '');
    document.addEventListener('mousedown', (e) => {
        if (e.target instanceof Element && e.target.closest('[data-oko]')) e.preventDefault();
    });
    document.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-oko]') : null;
        if (btn instanceof HTMLElement) nastav(btn, btn.dataset.vidno !== 'true');
    });
    document.addEventListener('focusout', (e) => {
        const z = e.target instanceof Element ? e.target.closest('.heslo') : null;
        if (!z || (e.relatedTarget instanceof Node && z.contains(e.relatedTarget))) return;
        const btn = z.querySelector('[data-oko]');
        if (btn instanceof HTMLElement) nastav(btn, false);
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') skryVsetky();
    });
}
