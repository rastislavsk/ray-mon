import { PREVIEW, SWIPE } from '../shared/config.js';

const AXIS_PX = 8;

function rangeOf(chart) {
    return { min: Number(chart.getAttribute('aria-valuemin')), max: Number(chart.getAttribute('aria-valuemax')) };
}

function previewAt(chart, h, clientX) {
    if (!h.active()) return;
    const svg = chart.querySelector('svg');
    const box = (svg || chart).getBoundingClientRect();
    const rel = (clientX - box.left) / (box.width || 1);
    const min = h.naCas(rel);
    if (h.current() === min) return;
    if (min === null) h.reset();
    else h.preview(min);
}

function bindTouch(chart, h) {
    let start = null;
    chart.addEventListener(
        'touchstart',
        (e) => {
            start =
                e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, scrollY: window.scrollY, axis: null } : null;
        },
        { passive: true },
    );
    chart.addEventListener(
        'touchmove',
        (e) => {
            if (!start || e.touches.length !== 1) return void (start = null);
            const t = e.touches[0];
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            if (!start.axis && Math.hypot(dx, dy) >= AXIS_PX) start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            if (start.axis === 'x') previewAt(chart, h, t.clientX);
        },
        { passive: true },
    );
    chart.addEventListener('touchcancel', () => (start = null), { passive: true });
    chart.addEventListener('touchend', (e) => {
        const from = start;
        start = null;
        if (!from || from.axis || e.changedTouches.length !== 1) return;
        const t = e.changedTouches[0];
        if (window.scrollY === from.scrollY && Math.hypot(t.clientX - from.x, t.clientY - from.y) < SWIPE.minDistPx)
            previewAt(chart, h, t.clientX);
    });
}

function bindPointer(chart, h) {
    let drag = false;
    chart.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        drag = true;
        chart.setPointerCapture(e.pointerId);
        previewAt(chart, h, e.clientX);
    });
    chart.addEventListener('pointermove', (e) => e.pointerType !== 'touch' && drag && previewAt(chart, h, e.clientX));
    for (const type of ['pointerup', 'pointercancel']) chart.addEventListener(type, () => (drag = false));
}

function bindKeys(chart, h) {
    chart.addEventListener('keydown', (e) => {
        if (!h.active()) return;
        if (e.key === 'Escape') {
            if (h.current() === null) return;
            e.preventDefault();
            return h.reset();
        }
        const step = PREVIEW.keyStepMin;
        const from = h.current() ?? Math.floor(h.nowMin() / step) * step;
        const r = rangeOf(chart);
        const to = {
            ArrowLeft: from - step,
            ArrowDown: from - step,
            ArrowRight: from + step,
            ArrowUp: from + step,
            Home: r.min,
            End: r.max,
        };
        if (!(e.key in to)) return;
        e.preventDefault();
        h.preview(Math.max(r.min, Math.min(r.max, to[e.key])));
    });
}

export function bindDayScrub(chart, hooks) {
    bindTouch(chart, hooks);
    bindPointer(chart, hooks);
    bindKeys(chart, hooks);
}
