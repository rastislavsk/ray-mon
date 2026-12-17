// Poslucháče karty 7 dní: otvorenie detailu dňa a týždňa, návrat do prehľadu
// (šípka späť, Escape), listovanie dní v detaile dňa, ťuknutie na hodinu v grafe dňa a v mape týždňa a „Skúsiť znova“. Každý končí volaním
// setState (alebo krokom v histórii); kreslí render/sedem.js. Tlačidlo Späť v telefóne rieši
// trackHistory - detail je krok navigácie, deň v ňom nie.

import { initDayPager } from './day-pager.js';
import { closeDetail } from './nav-back.js';
import { renderSedem } from './render/sedem.js';
import { sledujDomDnes } from './sedem-dom.js';
import { shows } from './state.js';

/** @typedef {import('./state.js').Store} Store */
/** @typedef {import('./dom.js').Dom} Dom */

/**
 * Listovanie dní v detaile dňa (web/day-pager.js, to isté): ťah prstom,
 * čipy dní a šípky na klávesnici. Susedný deň kreslí počas ťahu ten istý render karty ako deň na
 * obrazovke - na chvíľu so susedným dňom v stave, potom znova so skutočným. Stačí render karty
 * 7 dní, nie celej appky: kopíruje sa len pás dňa (a hlavný render by importoval túto časť späť). V prehľade so
 * stĺpcami listuje len ťah v stĺpci 7 dní - pás je v ňom.
 * @param {Store} store @param {Dom} dom
 */
function initDays(store, dom) {
    const pager = initDayPager({
        area: dom.sdDayPager,
        keys: dom.sdDay,
        track: dom.sdDayTrack,
        day: () => {
            const s = store.get();
            const count = s.forecast?.days.length ?? 0;
            if (!shows(s, '7dni') || s.weekDetail !== 'day' || !count) return null;
            return { index: Math.min(s.weekDay, count - 1), count };
        },
        snapshot: (days) => {
            const s = store.get();
            const out = days.map((weekDay) => {
                renderSedem({ ...s, weekDay, weekHour: null }, dom);
                return /** @type {HTMLElement} */ (dom.sdDayTrack.cloneNode(true));
            });
            renderSedem(s, dom);
            return out;
        },
        commit: (weekDay) => store.setState({ weekDay, weekHour: null }),
    });
    dom.sdDayStrip.addEventListener('click', (e) => {
        const chip = e.target instanceof Element ? e.target.closest('[data-day]') : null;
        if (chip instanceof HTMLElement) pager.goTo(Number(chip.dataset.day));
    });
}

/** Ťuknutie je dotyk či klik, ktorý sa medzi stlačením a pustením pohol najviac o toľkoto px. */
const TUK_PX = 10;

/**
 * Výber hodiny v grafe dňa (`weekHour`) a políčka v mape týždňa (`weekCell`): ťuknutie ukáže čísla, druhé ťuknutie na to
 * isté aj ťuknutie kdekoľvek mimo výber zruší. Posunutie stránky ho nechá - prehliadač vtedy dotyk zruší
 * (pointercancel) alebo sa prst pohol ďalej než TUK_PX. Ťuknutie mimo sa berie z pointer udalostí, nie z `click`:
 * Safari na iPhone `click` na neklikateľnom mieste na document nehlási, pointer udalosti áno.
 * @param {Store} store @param {Dom} dom
 */
function initVyber(store, dom) {
    const hodina = (/** @type {EventTarget | null} */ t) => (t instanceof Element ? t.closest('[data-h]') : null);
    dom.sdDayChart.addEventListener('click', (e) => {
        const el = hodina(e.target);
        if (!el) return;
        const h = Number(el.getAttribute('data-h'));
        store.setState({ weekHour: store.get().weekHour === h ? null : h });
    });
    dom.sdWeekMap.addEventListener('click', (e) => {
        const el = hodina(e.target);
        if (!el) return;
        const [d, h] = [Number(el.getAttribute('data-d')), Number(el.getAttribute('data-h'))];
        const c = store.get().weekCell;
        store.setState({ weekCell: c && c.d === d && c.h === h ? null : { d, h } });
    });
    /** Začiatok dotyku, z ktorého ešte môže byť ťuknutie. @type {{ id: number, x: number, y: number } | null} */
    let dotyk = null;
    document.addEventListener('pointerdown', (e) => {
        dotyk = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
    });
    document.addEventListener('pointercancel', () => (dotyk = null));
    document.addEventListener('pointerup', (e) => {
        const d = dotyk;
        dotyk = null;
        if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TUK_PX) return;
        const s = store.get();
        if (s.weekHour === null && s.weekCell === null) return;
        // Ťuknutie na hodinu rieši click vyššie.
        const el = hodina(e.target);
        if (el && (dom.sdDayChart.contains(el) || dom.sdWeekMap.contains(el))) return;
        store.setState({ weekHour: null, weekCell: null });
    });
}

/**
 * @param {Store} store @param {Dom} dom @param {(opts?: { skus?: boolean }) => Promise<void>} refresh obnova dát, tá istá ako pri štarte
 */
export function initSedem(store, dom, refresh) {
    initDays(store, dom);
    initVyber(store, dom);
    sledujDomDnes(store);
    dom.sdDays.addEventListener('click', (e) => {
        const row = e.target instanceof Element ? e.target.closest('[data-day]') : null;
        // Detail robí zo 7 dní aktívny stĺpec prehľadu (na telefóne je 7 dní aktívna karta).
        if (row instanceof HTMLElement)
            store.setState({ weekDetail: 'day', weekDay: Number(row.dataset.day), weekHour: null, panel: '7dni' });
    });
    dom.sdSum.addEventListener('click', () => store.setState({ weekDetail: 'week', weekCell: null, panel: '7dni' }));
    for (const btn of [dom.sdDayBack, dom.sdWeekBack]) btn.addEventListener('click', () => closeDetail(store));
    // Escape v detaile robí to isté ako „‹ 7 dní“. Na iných kartách si Escape berú ich prvky - v
    // prehľade so stĺpcami otvorený dialóg (panel s grafom dňa, okno sekcie Appka, …), ktorý zavrie najprv seba.
    document.addEventListener('keydown', (e) => {
        const s = store.get();
        if (e.key !== 'Escape' || e.defaultPrevented || !shows(s, '7dni') || !s.weekDetail) return;
        if (document.querySelector('dialog:modal')) return;
        e.preventDefault();
        closeDetail(store);
    });
    dom.sdRetry.addEventListener('click', () => {
        store.setState({ loading: true });
        // Ťukol človek: meranie sa opýta hneď, aj keď by inak čakalo na interval (shared/zdroje.js).
        refresh({ skus: true });
    });
}
