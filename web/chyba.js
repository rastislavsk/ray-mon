import { chybaKodu } from '../shared/chyba-appky.js';
import { TIMEOUT, WORKER_CHYBA_URL } from '../shared/config.js';
import { obnovSubory } from './obnov.js';

const posli = (ch) =>
    fetch(WORKER_CHYBA_URL, { method: 'POST', body: JSON.stringify(ch), signal: AbortSignal.timeout(TIMEOUT.appMs) }).catch(() => {});

export function initChyba(dom) {
    const ohlasene = new Set();
    const chyba = ( err) => {
        const ch = chybaKodu(err);
        if (!ch || ohlasene.has(ch.miesto)) return;
        ohlasene.add(ch.miesto);
        dom.chybaBublina.classList.remove('hidden');
        void posli(ch);
    };
    addEventListener('error', (e) => chyba(e.error));
    addEventListener('unhandledrejection', (e) => chyba(e.reason));
    dom.chybaZavri.addEventListener('click', () => dom.chybaBublina.classList.add('hidden'));
    dom.chybaObnov.addEventListener('click', () =>
        obnovSubory().catch(() => {
            dom.chybaText.classList.add('hidden');
            dom.chybaOffline.classList.remove('hidden');
        }),
    );
}
