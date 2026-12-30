import { ODBERY, OZNAMENIA, VETRANIE, WORKER_OZNAMENIA_URL } from '../shared/config.js';
import { odberTrebaObnovit, vapidKeyBytes } from '../shared/oznamenia.js';
import { loadOdberAt, loadVymazane, saveOdberAt, saveOznamenia } from './storage.js';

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

async function zrusRanne(sub) {
    const body = JSON.stringify({ endpoint: sub.endpoint, on: false });
    return (await doLimitu(fetch(WORKER_OZNAMENIA_URL, { method: 'POST', body })).catch(() => null))?.ok === true;
}

async function zrusOdber(sub) {
    await zrusRanne(sub);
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
        return sKlucmi(sub);
    } catch {
        return 'chyba';
    }
}

function sKlucmi(sub) {
    const keys = sub.toJSON().keys;
    return keys?.p256dh && keys.auth ? { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } : 'chyba';
}

export async function odberPriStarte() {
    if (oznamStav() !== 'ok' || Notification.permission !== 'granted') return 'zakazane';
    try {
        const sub = await odber();
        if (sub) return sKlucmi(sub);
        return navigator.onLine ? sKlucmi(await prihlas('./')) : 'offline';
    } catch {
        return navigator.onLine ? 'chyba' : 'offline';
    }
}

export async function zapisOdber(url, body) {
    try {
        const { ok, status } = await doLimitu(fetch(url, { method: 'POST', body: JSON.stringify(body) }));
        if (ok) return 'ok';
        return status === 409 ? 'plno' : status === 400 || status === 403 ? 'odmietnute' : 'chyba';
    } catch {
        return 'chyba';
    }
}

export const posliSOdberom = async (url, body) => (await zapisOdber(url, body)) === 'ok';

function cakajNaAktivny(reg) {
    return new Promise((resolve) => {
        if (reg.active) return resolve(reg.active);
        const sw =  (reg.installing ?? reg.waiting);
        sw.addEventListener('statechange', () => sw.state === 'activated' && resolve(sw));
    });
}

async function vypniRanne() {
    try {
        for (const { sub } of await doLimitu(odbery())) if (!(await zrusRanne(sub))) return false;
    } catch {
        return false;
    }
    await zmazCache(OZNAMENIA.cache);
    return true;
}

const zmazCache = async (meno) => {
    if ('caches' in window) await doLimitu(caches.delete(meno)).catch(() => null);
};

export async function vymazOznamenia() {
    for (const meno of [OZNAMENIA.cache, ODBERY.cache, VETRANIE.cache]) await zmazCache(meno);
    for (const { sub } of await doLimitu(odbery()).catch(() => [])) await zrusOdber(sub).catch(() => null);
}

export async function nastavOznamenia(o, zmena, { app, timeZone }) {
    const next = { ...o, ...zmena };
     let stav = oznamStav();
    if (zmena.on === false) {
        if (!(await vypniRanne())) {
            next.on = true;
            stav = 'chyba';
        }
    } else if (next.on && (zmena.on === true || (zmena.hour !== undefined && zmena.hour !== o.hour))) {
        const res = await zapniOznamenia({ app, hour: next.hour, timeZone });
        stav = res === 'zatvorene' ? 'ok' : res;
        if (res !== 'ok' && zmena.on === true) next.on = false;
        if (res !== 'ok' && zmena.on !== true) next.hour = o.hour;
    }
    saveOznamenia(next);
    return { oznamenia: next, oznamStav: stav };
}

export async function initOznamZosulad(store) {
    if (store.get().known === 'nic' && loadVymazane()) return vymazOznamenia();
    if (!store.get().oznamenia.on) return;
    const bol = await odber().catch(() => null);
    const teraz = await odberPriStarte();
    if (teraz === 'offline') return;
    if (typeof teraz !== 'string') {
        if (!bol || odberTrebaObnovit(loadOdberAt(), Date.now())) ranneCaka = true;
        return dorucRanne(store);
    }
    const next = { ...store.get().oznamenia, on: false };
    saveOznamenia(next);
    store.setState({ oznamenia: next, oznamStav: teraz });
}

let ranneCaka = false;
let ranneNaposledy = 0;

async function dorucRanne(store) {
    if (!ranneCaka || Date.now() - ranneNaposledy < ODBERY.znovaMs) return;
    ranneNaposledy = Date.now();
    const { oznamenia: o, site } = store.get();
    const sub = o.on ? await odber().catch(() => null) : null;
    if (!sub || !(await posliOdber(sub, o.hour, site.timezone).catch(() => false))) return;
    const s = store.get();
    if (s.site.timezone === site.timezone && s.oznamenia.hour === o.hour) ranneCaka = false;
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
        if (pasmo && pasmo !== s.site.timezone) {
            ranneCaka = true;
            ranneNaposledy = 0;
            saveOdberAt(0);
        }
        pasmo = s.site.timezone;
    };
    mirror(store.get());
    store.subscribe((s) => {
        mirror(s);
        void dorucRanne(store);
    });
}

