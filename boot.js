const KEY = 'ray-mon-obloha-obnova';
const KEY_CHYBA = 'ray-mon-obloha-chyba';
const PO_STARTE_MS = 60000;

function firstTry(key) {
    try {
        if (sessionStorage.getItem(key)) return false;
        sessionStorage.setItem(key, '1');
        return true;
    } catch {
        return false;
    }
}

function loaded() {
    try {
        sessionStorage.removeItem(KEY);
    } catch {
    }
    const koniec = Date.now() + PO_STARTE_MS;
    const chyba = ( err) => {
        if (Date.now() < koniec) void poStarte(err);
    };
    addEventListener('error', (e) => chyba(e.error));
    addEventListener('unhandledrejection', (e) => chyba(e.reason));
}

function ownScripts() {
    return performance
        .getEntriesByType('resource')
        .map((entry) => new URL(entry.name))
        .filter((url) => url.origin === location.origin && url.pathname.endsWith('.js'));
}

async function obnov() {
    await Promise.all(ownScripts().map((url) => fetch(url, { cache: 'reload' })));
    location.reload();
}

async function poStarte(err) {
    const kod = err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError;
    if (!kod || /fetch|network|load failed/i.test(err.message) || !firstTry(KEY_CHYBA)) return;
    await obnov().catch(() => {});
}

async function recover(err) {
    console.error(err);
    if (firstTry(KEY)) {
        try {
            await obnov();
            return;
        } catch {
        }
    }
    if (document.querySelector('.svitanie-zasek')) {
        document.documentElement.dataset.start = 'chyba';
        document.querySelector('.tabs')?.setAttribute('inert', '');
    } else {
        const line = document.getElementById('hdr-status');
        if (line) line.textContent = 'appka sa nenačítala, skús to o chvíľu';
        document.getElementById('tz-stav')?.classList.remove('hidden');
    }
    document.getElementById('tz-svitanie')?.classList.add('hidden');
}

import('./app.js').then(loaded, recover);

export {};
