import { neededParts, PARTS } from './state.js';

export const loaded = {};

const IMPORTS = {
    sedem: () => import('./part-sedem.js'),
    radar: () => import('./part-radar.js'),
    statistika: () => import('./part-statistika.js'),
    nastavenie: () => import('./part-nastavenie.js'),
};

const started = new Set();

const KEY = 'ray-mon-obloha-obnova-casti';

function recovered() {
    try {
        return !!sessionStorage.getItem(KEY);
    } catch {
        return true;
    }
}

async function load(part, store, dom, refresh) {
    started.add(part);
    const mod = await IMPORTS[part]();
    mod.init(store, dom, refresh);
    loaded[part] = mod;
    store.setState({ parts: { ...store.get().parts, [part]: 'ok' } });
}

function loadLater(part, store, dom, refresh) {
    load(part, store, dom, refresh).then(
        () => {
            if (!PARTS.every((p) => store.get().parts[p] === 'ok')) return;
            try {
                sessionStorage.removeItem(KEY);
            } catch {
            }
        },
        (err) => {
            console.error(err);
            store.setState({ parts: { ...store.get().parts, [part]: recovered() ? 'koniec' : 'chyba' } });
        },
    );
}

async function recover(store) {
    try {
        sessionStorage.setItem(KEY, '1');
        const own = performance
            .getEntriesByType('resource')
            .map((entry) => new URL(entry.name))
            .filter((url) => url.origin === location.origin && url.pathname.endsWith('.js'));
        await Promise.all(own.map((url) => fetch(url, { cache: 'reload' })));
        location.reload();
    } catch {
        const parts = store.get().parts;
        store.setState({ parts: Object.fromEntries(PARTS.map((p) => [p, parts[p] === 'chyba' ? 'koniec' : parts[p]])) });
    }
}

export async function initParts(store, dom, refresh) {
    await Promise.all(neededParts(store.get()).map((part) => load(part, store, dom, refresh)));
    store.subscribe((state) => {
        for (const part of neededParts(state)) if (!started.has(part)) loadLater(part, store, dom, refresh);
    });
    dom.waitRetry.addEventListener('click', () => recover(store));
}

const PRELOAD_AFTER_MS = 1000;

export function preloadParts(store, dom, refresh) {
    const rest = () => {
        for (const part of PARTS) if (!started.has(part)) loadLater(part, store, dom, refresh);
    };
    const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(rest, { timeout: 2000 }) : rest());
    requestAnimationFrame(() => setTimeout(idle, PRELOAD_AFTER_MS));
}
