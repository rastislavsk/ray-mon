import { initDayPager } from './day-pager.js';
import { closeDetail } from './nav-back.js';
import { sNaucenim } from './render/naucene.js';
import { renderHlavaDna, renderSedem } from './render/sedem.js';
import { sledujDomDnes } from './sedem-dom.js';
import { shows } from './state.js';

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
            const s = sNaucenim(store.get());
            const out = days.map((weekDay) => {
                renderSedem({ ...s, weekDay, weekHour: null }, dom);
                return  (dom.sdDayTrack.cloneNode(true));
            });
            renderSedem(s, dom);
            return out;
        },
        hlava: (index) => renderHlavaDna(sNaucenim(store.get()), index, dom),
        commit: (weekDay) => store.setState({ weekDay, weekHour: null }),
    });
    dom.sdDayStrip.addEventListener('click', (e) => {
        const chip = e.target instanceof Element ? e.target.closest('[data-day]') : null;
        if (chip instanceof HTMLElement) pager.goTo(Number(chip.dataset.day));
    });
}

const TUK_PX = 10;

function initVyber(store, dom) {
    const hodina = ( t) => (t instanceof Element ? t.closest('[data-h]') : null);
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
        const el = hodina(e.target);
        if (el && (dom.sdDayChart.contains(el) || dom.sdWeekMap.contains(el))) return;
        store.setState({ weekHour: null, weekCell: null });
    });
}

export function initSedem(store, dom, refresh) {
    initDays(store, dom);
    initVyber(store, dom);
    sledujDomDnes(store);
    dom.sdDays.addEventListener('click', (e) => {
        const row = e.target instanceof Element ? e.target.closest('[data-day]') : null;
        if (row instanceof HTMLElement)
            store.setState({ weekDetail: 'day', weekDay: Number(row.dataset.day), weekHour: null, panel: '7dni' });
    });
    dom.sdWeekStrip.addEventListener('click', (e) => {
        const chip = e.target instanceof Element ? e.target.closest('[data-day]') : null;
        if (chip instanceof HTMLElement) store.setState({ weekDetail: 'day', weekDay: Number(chip.dataset.day), weekHour: null });
    });
    dom.sdSum.addEventListener('click', () => store.setState({ weekDetail: 'week', weekCell: null, panel: '7dni' }));
    for (const btn of [dom.sdDayBack, dom.sdWeekBack]) btn.addEventListener('click', () => closeDetail(store));
    document.addEventListener('keydown', (e) => {
        const s = store.get();
        if (e.key !== 'Escape' || e.defaultPrevented || !shows(s, '7dni') || !s.weekDetail) return;
        if (document.querySelector('dialog:modal')) return;
        e.preventDefault();
        closeDetail(store);
    });
    dom.sdRetry.addEventListener('click', () => {
        store.setState({ loading: true });
        refresh({ skus: true });
    });
}
