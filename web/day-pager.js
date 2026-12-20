import { DAY_PAGER } from '../shared/config.js';
import { pagerAxis, pagerOffset, pagerSettleMs, pagerTarget, pagerVelocity } from '../shared/day-pager.js';

const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function createBand({ track, hlava, commit }) {
    let anim = null;
    let shown = 0;

    const move = (x) => {
        shown = x;
        track.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
    };

    const clear = () => {
        for (const el of track.querySelectorAll(':scope > .pager-ghost')) el.remove();
        track.style.transition = '';
        move(0);
    };

    return {
        move,
        place(el, dir, width) {
            for (const n of [el, ...el.querySelectorAll('[id]')]) n.removeAttribute('id');
            el.style.transform = '';
            el.style.transition = '';
            el.classList.add('pager-ghost');
            el.style.left = `${dir * (width + DAY_PAGER.gapPx)}px`;
            el.inert = true;
            el.setAttribute('aria-hidden', 'true');
            track.append(el);
        },
        settle(x, to, from, width) {
            const done = () => {
                if (anim) clearTimeout(anim.timer);
                anim = null;
                if (to !== from) commit(to);
                clear();
            };
            const ms = reducedMotion() ? 0 : pagerSettleMs(x - shown, width);
            if (!ms) return done();
            if (to !== from) hlava(to);
            track.style.transition = `transform ${ms}ms ${EASE}`;
            move(x);
            anim = { timer: window.setTimeout(done, ms + 30), done };
        },
        finish: () => anim?.done(),
    };
}

function follow(target, move, end) {
    const onEnd = () => end(false);
    const onCancel = () => end(true);
    target.addEventListener('touchmove', move, { passive: false });
    target.addEventListener('touchend', onEnd);
    target.addEventListener('touchcancel', onCancel);
    return () => {
        target.removeEventListener('touchmove', move);
        target.removeEventListener('touchend', onEnd);
        target.removeEventListener('touchcancel', onCancel);
    };
}

function neighbors({ index, count }, track, band, snapshot) {
    const width = track.clientWidth;
    const has = { prev: index > 0, next: index < count - 1 };
    const dirs = [has.prev ? -1 : 0, has.next ? 1 : 0].filter(Boolean);
    snapshot(dirs.map((dir) => index + dir)).forEach((el, i) => band.place(el, dirs[i], width));
    return { width, has };
}

function bindTouch(area, track, band, day, snapshot) {
    let drag = null;

    const end = (cancel) => {
        const g = drag;
        drag = null;
        if (!g) return;
        g.stop();
        if (g.axis !== 'x') return;
        const dir = cancel ? 0 : pagerTarget(g.offset, pagerVelocity(g.samples), g.width, g.has);
        band.settle(-dir * (g.width + DAY_PAGER.gapPx), g.day.index + dir, g.day.index, g.width);
    };

    const move = (ev) => {
        const e =  (ev);
        const g = drag;
        if (!g) return;
        if (e.touches.length !== 1) return end(true);
        const t = e.touches[0];
        const dx = t.clientX - g.x;
        if (!g.axis) {
            g.axis = pagerAxis(dx, t.clientY - g.y);
            if (g.axis === 'y') return end(true);
            if (!g.axis) return;
            Object.assign(g, neighbors(g.day, track, band, snapshot));
        }
        if (e.cancelable) e.preventDefault();
        g.offset = pagerOffset(dx, g.width, g.has);
        band.move(g.offset);
        g.samples.push({ t: e.timeStamp, x: t.clientX });
        if (g.samples.length > 12) g.samples.shift();
    };

    area.addEventListener(
        'touchstart',
        (e) => {
            end(true);
            band.finish();
            const d = e.touches.length === 1 ? day() : null;
            if (!d || !e.target) return;
            const t = e.touches[0];
            const samples = [{ t: e.timeStamp, x: t.clientX }];
            const stop = follow(e.target, move, end);
            drag = {
                x: t.clientX,
                y: t.clientY,
                axis: null,
                day: d,
                width: 0,
                has: { prev: false, next: false },
                offset: 0,
                samples,
                stop,
            };
        },
        { passive: true },
    );
}

export function initDayPager({ area, keys, track, day, snapshot, hlava, commit }) {
    const band = createBand({ track, hlava, commit });
    bindTouch(area, track, band, day, snapshot);

    function goTo(to) {
        band.finish();
        const d = day();
        if (!d || to === d.index || to < 0 || to >= d.count) return;
        if (reducedMotion()) return commit(to);
        const width = track.clientWidth;
        const dir = to > d.index ? 1 : -1;
        band.place(snapshot([to])[0], dir, width);
        band.settle(-dir * (width + DAY_PAGER.gapPx), to, d.index, width);
    }

    keys.addEventListener('keydown', (e) => {
        const d = day();
        if (!d || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
        e.preventDefault();
        goTo(d.index + (e.key === 'ArrowRight' ? 1 : -1));
    });

    return { goTo };
}
