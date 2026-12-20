const KEY = 'ray-mon-obloha-obnova';

function firstTry() {
    try {
        if (sessionStorage.getItem(KEY)) return false;
        sessionStorage.setItem(KEY, '1');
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
}

function ownScripts() {
    return performance
        .getEntriesByType('resource')
        .map((entry) => new URL(entry.name))
        .filter((url) => url.origin === location.origin && url.pathname.endsWith('.js'));
}

async function recover(err) {
    console.error(err);
    if (firstTry()) {
        try {
            await Promise.all(ownScripts().map((url) => fetch(url, { cache: 'reload' })));
            location.reload();
            return;
        } catch {
        }
    }
    const line = document.getElementById('hdr-status');
    if (line) line.textContent = 'appka sa nenačítala, skús to o chvíľu';
    document.getElementById('tz-stav')?.classList.remove('hidden');
    document.getElementById('tz-svitanie')?.classList.add('hidden');
}

import('./app.js').then(loaded, recover);

export {};
