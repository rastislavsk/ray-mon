// Oko v poli s heslom: ťuknutie heslo ukáže, ďalšie skryje (A, 29. 11. 2026). Odkryté heslo sa samo skryje,
// keď človek pole opustí alebo appka odíde do pozadia - aby neostalo na displeji. Prepína sa len typ poľa
// v DOM, ako pri <details>: do stavu appky to nepatrí, nič iné to nečíta a heslo sa nikam neukladá.

import { HESLO_OKO } from '../shared/setup-texts.js';

/** Oko, pri odkrytom hesle prečiarknuté (`.oko-ciara`, css/sprievodca.css). */
const OKO_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>' +
    '<path class="oko-ciara" d="M4 4l16 16"/></svg>';

/** Tlačidlo oka za poľom s heslom. @param {string} inputId */
export const okoHtml = (inputId) =>
    `<button type="button" class="oko" data-oko aria-controls="${inputId}" aria-label="${HESLO_OKO.ukaz}">${OKO_SVG}</button>`;

/** Pole, ktoré oko ovláda. @param {HTMLElement} btn */
const poleOka = (btn) => {
    const el = document.getElementById(btn.getAttribute('aria-controls') || '');
    return el instanceof HTMLInputElement ? el : null;
};

/** Ukáže či skryje heslo. @param {HTMLElement} btn @param {boolean} vidno */
function nastav(btn, vidno) {
    const pole = poleOka(btn);
    if (!pole) return;
    pole.type = vidno ? 'text' : 'password';
    btn.dataset.vidno = String(vidno);
    btn.setAttribute('aria-label', vidno ? HESLO_OKO.skry : HESLO_OKO.ukaz);
}

/** Skryje všetky odkryté heslá. */
function skryVsetky() {
    for (const btn of document.querySelectorAll('[data-oko][data-vidno="true"]')) nastav(/** @type {HTMLElement} */ (btn), false);
}

/** Poslucháče oka v celej stránke - polia sprievodcu vznikajú v renderi, preto cez delegovanie. */
export function initHesloOko() {
    // Statické oká (index.html) dostanú ikonu a popis tu, aby boli na jednom mieste s tými z renderu.
    for (const btn of document.querySelectorAll('[data-oko]:empty')) btn.outerHTML = okoHtml(btn.getAttribute('aria-controls') || '');
    // Ťuknutie na oko nesmie zobrať fokus poľu: klávesnica ostane otvorená a pole sa pri tom neskryje.
    document.addEventListener('mousedown', (e) => {
        if (e.target instanceof Element && e.target.closest('[data-oko]')) e.preventDefault();
    });
    document.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-oko]') : null;
        if (btn instanceof HTMLElement) nastav(btn, btn.dataset.vidno !== 'true');
    });
    // Fokus odišiel z poľa aj z jeho oka (iné pole, zatvorené okno): heslo sa skryje.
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
