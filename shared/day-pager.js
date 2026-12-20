import { DAY_PAGER } from './config.js';

export function pagerAxis(dx, dy) {
    if (Math.hypot(dx, dy) < DAY_PAGER.lockPx) return null;
    return Math.abs(dx) > DAY_PAGER.axisRatio * Math.abs(dy) ? 'x' : 'y';
}

export function pagerOffset(dx, width, has) {
    const step = width + DAY_PAGER.gapPx;
    const free = dx > 0 ? (has.prev ? step : 0) : has.next ? step : 0;
    const over = Math.abs(dx) - free;
    if (over <= 0) return dx;
    const r = Math.min(DAY_PAGER.rubberMax * width, width * (1 - 1 / ((over / width) * DAY_PAGER.rubberK + 1)));
    return Math.sign(dx) * (free + r);
}

export function pagerVelocity(samples) {
    const last = samples[samples.length - 1];
    if (!last) return 0;
    const from = samples.find((s) => last.t - s.t <= DAY_PAGER.velocityMs) ?? last;
    const first = from === last && samples.length > 1 ? samples[samples.length - 2] : from;
    return last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0;
}

export function pagerTarget(offset, velocity, width, has) {
    let dir = 0;
    if (Math.abs(velocity) > DAY_PAGER.flickPxMs) {
        if (Math.sign(velocity) === Math.sign(offset) || offset === 0) dir = velocity < 0 ? 1 : -1;
    } else if (Math.abs(offset) > DAY_PAGER.commit * width) dir = offset < 0 ? 1 : -1;
    if (dir === 1 && !has.next) return 0;
    if (dir === -1 && !has.prev) return 0;
    return dir;
}

export function pagerSettleMs(distance, width) {
    const k = width > 0 ? Math.min(1, Math.abs(distance) / width) : 1;
    return Math.round(DAY_PAGER.minMs + (DAY_PAGER.maxMs - DAY_PAGER.minMs) * k);
}
