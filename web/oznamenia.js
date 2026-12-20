import { OZNAMENIA, WORKER_OZNAMENIA_URL } from '../shared/config.js';
import { odberTrebaObnovit, vapidKeyBytes } from '../shared/oznamenia.js';
import { loadOdberAt, saveOdberAt, saveOznamenia } from './storage.js';

const APPKY = ['./', 'obloha/'];

const swUrl = (app) => new URL(`../${app}sw.js`, import.meta.url).href;

async function registracia(app) {
    const url = swUrl(app);
    const reg = await navigator.serviceWorker.getRegistration(url);
    return reg && reg.scope === new URL('./', url).href ? reg : null;
}

const doLimitu = (p) =>
    Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('časový limit')), OZNAMENIA.timeoutMs))]);

export function oznamStav() {
    const nav =  (navigator);
    const vie = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!vie) return nav.standalone === false ? 'plocha' : 'nepodporuje';
    return Notification.permission === 'denied' ? 'zakazane' : 'ok';
}

async function odbery() {
    if (!('serviceWorker' in navigator)) return [];
    const najdene = await Promise.all(
        APPKY.map(async (app) => {
            const sub = await (await registracia(app))?.pushManager.getSubscription();
            return sub ? [{ app, sub }] : [];
        }),
    );
    return najdene.flat();
}

const odber = async () => (await odbery())[0]?.sub ?? null;

async function zrusOdber(sub) {
    const body = JSON.stringify({ endpoint: sub.endpoint, on: false });
    await doLimitu(fetch(WORKER_OZNAMENIA_URL, { method: 'POST', body })).catch(() => null);
    await doLimitu(sub.unsubscribe());
}

async function posliOdber(sub, hour, timeZone) {
    const body = JSON.stringify({ endpoint: sub.endpoint, on: true, hour, tz: timeZone });
    const res = await doLimitu(fetch(WORKER_OZNAMENIA_URL, { method: 'POST', body }));
    if (res.ok) saveOdberAt(Date.now());
    return res.ok;
}

export async function zapniOznamenia({ app, hour, timeZone }) {
    try {
        const perm = await Notification.requestPermission();
        if (perm === 'denied') return 'zakazane';
        if (perm !== 'granted') return 'zatvorene';
        const sub = await prihlas(app);
        if (!(await posliOdber(sub, hour, timeZone))) return 'chyba';
        for (const ine of await odbery()) if (ine.app !== app) await zrusOdber(ine.sub).catch(() => null);
        return 'ok';
    } catch {
        return 'chyba';
    }
}

async function prihlas(app) {
    const url = swUrl(app);
    const reg = await navigator.serviceWorker.register(url, { type: 'module', updateViaCache: 'none', scope: new URL('./', url).href });
    await doLimitu(cakajNaAktivny(reg));
    return (
        (await reg.pushManager.getSubscription()) ??
        (await doLimitu(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() })))
    );
}

export async function odberSTextom(pytaj) {
    if (oznamStav() !== 'ok') return 'zakazane';
    try {
        let sub = Notification.permission === 'granted' ? await odber() : null;
        if (!sub && !pytaj) return null;
        if (!sub) {
            if ((await Notification.requestPermission()) !== 'granted') return 'zakazane';
            sub = await prihlas('./');
        }
        const keys = sub.toJSON().keys;
        return keys?.p256dh && keys.auth ? { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } : 'chyba';
    } catch {
        return 'chyba';
    }
}

export async function posliSOdberom(url, body) {
    try {
        return (await doLimitu(fetch(url, { method: 'POST', body: JSON.stringify(body) }))).ok;
    } catch {
        return false;
    }
}

function cakajNaAktivny(reg) {
    return new Promise((resolve) => {
        if (reg.active) return resolve(reg.active);
        const sw =  (reg.installing ?? reg.waiting);
        sw.addEventListener('statechange', () => sw.state === 'activated' && resolve(sw));
    });
}

export async function vypniOznamenia() {
    try {
        for (const { sub } of await doLimitu(odbery())) await zrusOdber(sub);
        if ('caches' in window) await doLimitu(caches.delete(OZNAMENIA.cache));
    } catch {
    }
}

export async function nastavOznamenia(o, zmena, { app, timeZone }) {
    const next = { ...o, ...zmena };
     let stav = oznamStav();
    if (zmena.on === false) await vypniOznamenia();
    else if (next.on && (zmena.on === true || (zmena.hour !== undefined && zmena.hour !== o.hour))) {
        const res = await zapniOznamenia({ app, hour: next.hour, timeZone });
        stav = res === 'zatvorene' ? 'ok' : res;
        if (res !== 'ok' && zmena.on === true) next.on = false;
        if (res !== 'ok' && zmena.on !== true) next.hour = o.hour;
    }
    saveOznamenia(next);
    return { oznamenia: next, oznamStav: stav };
}

export async function initOznamZosulad(store) {
    const o = store.get().oznamenia;
    if (!o.on) return;
    const granted = 'Notification' in window && Notification.permission === 'granted';
    const sub = granted ? await odber().catch(() => null) : null;
    if (sub) {
        if (odberTrebaObnovit(loadOdberAt(), Date.now())) await posliOdber(sub, o.hour, store.get().site.timezone).catch(() => false);
        return;
    }
    const next = { ...store.get().oznamenia, on: false };
    saveOznamenia(next);
    store.setState({ oznamenia: next });
}

export function initOznamZrkadlo(store, app) {
    let posledne = '';
    let pasmo = '';
    const mirror = (s) => {
        if (!s.oznamenia.on || s.known === 'nic' || !('caches' in window)) {
            posledne = '';
            pasmo = '';
            return;
        }
        const { hour } = s.oznamenia;
        const bojler = s.bojler && { ...s.bojler, teploty: undefined };
        const pecat = s.zdroj?.sposob === 'huawei-northbound' ? s.zdroj.pecat : null;
        const z = {
            site: s.site,
            plant: s.plant,
            tariff: s.tariff,
            devices: s.doma,
            voice: s.voice,
            app,
            hour,
            ucenie: s.ucenie,
            bojler,
            pecat,
        };
        const text = JSON.stringify(z);
        if (text === posledne) return;
        posledne = text;
        caches
            .open(OZNAMENIA.cache)
            .then((c) => c.put(OZNAMENIA.mirror, new Response(text)))
            .catch(() => {
                posledne = '';
            });
        if (pasmo && pasmo !== s.site.timezone)
            odber()
                .then((sub) => sub && posliOdber(sub, hour, s.site.timezone))
                .catch(() => null);
        pasmo = s.site.timezone;
    };
    mirror(store.get());
    store.subscribe(mirror);
}

