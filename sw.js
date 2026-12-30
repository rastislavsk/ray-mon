import {
    ODBERY,
    OZNAMENIA,
    openMeteoUrl,
    VETRANIE,
    WORKER_BOJLER_PLAN_URL,
    WORKER_OZNAMENIA_URL,
    WORKER_PRIPOMEN_URL,
    WORKER_VETRANIE_URL,
} from './shared/config.js';
import { oznameniaTexts } from './shared/messages-core.js';
import { cielPushu, klikUrl, klikZnacka, swNotice, swVstupy, vapidKeyBytes } from './shared/oznamenia.js';
import { VETRANIE_TEXTS } from './shared/vetranie.js';

const ROOT = new URL('./', import.meta.url).href;
const BADGE = new URL('badge-96.png', ROOT).href;
const TAG = { plan: 'plan-dna', remind: 'pripomienka' };

async function citaj(name, fallback) {
    const res = await (await caches.open(OZNAMENIA.cache)).match(name);
    return res ? res.json() : fallback;
}

async function zapis(name, value) {
    await (await caches.open(OZNAMENIA.cache)).put(name, new Response(JSON.stringify(value)));
}

const ziskaj = (url, init = {}) => fetch(url, { ...init, signal: AbortSignal.timeout(OZNAMENIA.timeoutMs) });

const ukazOznamenie = (tag, n, extra = {}) =>
    self.registration.showNotification(n.title, { body: n.body, badge: BADGE, tag, renotify: true, ...extra });

async function ukaz() {
    let z = null;
    try {
        z = await citaj(OZNAMENIA.mirror, null);
        if (!z) throw new Error('bez nastavenia');
        const weather = await (await ziskaj(openMeteoUrl(z.site))).json();
        const n = swNotice(z, await citaj(OZNAMENIA.reminders, []), weather, new Date(), await citaj(OZNAMENIA.vyhlad, null));
        await zapis(OZNAMENIA.reminders, n.keep);
        await zapis(OZNAMENIA.vyhlad, n.vyhlad);
        const actions = n.remind
            ? [
                  { action: 'pripomen', title: n.remind.label },
                  { action: 'otvor', title: oznameniaTexts(z.voice).open },
              ]
            : [];
        const ciel = n.vec ? { udalost: 'pripomen', vec: n.vec } : { udalost: 'plan' };
        await ukazOznamenie(n.reminder ? TAG.remind : TAG.plan, n, {
            data: { app: z.app, remind: n.remind, voice: z.voice, ciel },
            actions,
        });
        await posliVstupyBojlera(z, weather);
    } catch {
        return ukazOznamenie(TAG.plan, oznameniaTexts(z?.voice).fail, { data: { app: z?.app ?? './' } });
    }
}

async function posliVstupyBojlera(z, weather) {
    try {
        const v = swVstupy(z, weather, new Date());
        if (v) await ziskaj(WORKER_BOJLER_PLAN_URL, { method: 'POST', body: JSON.stringify({ pecat: z.pecat, ...v }) });
    } catch {
    }
}

async function pripomen(data) {
    try {
        const sub = await self.registration.pushManager.getSubscription();
        const res =
            sub &&
            (await ziskaj(WORKER_PRIPOMEN_URL, { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, at: data.remind.at }) }));
        if (!res || !res.ok) throw new Error('neprijaté');
        await zapis(OZNAMENIA.reminders, [...(await citaj(OZNAMENIA.reminders, [])), { id: data.remind.id, at: data.remind.at }]);
    } catch {
        await ukazOznamenie(TAG.remind, oznameniaTexts(data.voice).remindFail, { data: { app: data.app } });
    }
}

async function odpovedzVetranie(ano, otazka) {
    try {
        const ulozena = await (await caches.open(VETRANIE.cache)).match(VETRANIE.pecat);
        if (!ulozena) throw new Error('bez pečate');
        const telo = { pecat: await ulozena.json(), co: 'odpoved', id: otazka.vetranie, ano };
        const res = await ziskaj(WORKER_VETRANIE_URL, { method: 'POST', body: JSON.stringify(telo) });
        if (!res.ok) throw new Error('neprijaté');
        await povedzOknam(OZNAMENIA.vetranie);
    } catch {
        await ukazText({ ...otazka, body: VETRANIE_TEXTS.neulozene });
    }
}

async function klik(action, data) {
    if (action === 'pripomen' && data?.remind) return pripomen(data);
    const adresa = new URL(data?.app ?? './', ROOT);
    const url = adresa.origin === new URL(ROOT).origin ? adresa : new URL(ROOT);
    const appka = ( u) => new URL(u).pathname.replace(/index\.html$/, '') === url.pathname;
    const okna = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const okno = okna.find((c) => appka(c.url));
    const ciel = data?.ciel ?? { udalost: 'plan' };
    if (!okno) return self.clients.openWindow(klikUrl(url.href, ciel));
    okno.postMessage(klikZnacka(ciel));
    return okno.focus();
}

async function obnovOdber(e) {
    const z = await citaj(OZNAMENIA.mirror, null);
    const cache = await caches.open(ODBERY.cache);
    const o = (await (await cache.match(ODBERY.subor))?.json()) ?? null;
    if (!z && !o) return;
    const sub =
        e.newSubscription ??
        (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes() }));
    const { endpoint } = sub;
    const { keys } = sub.toJSON();
    const posli = (url, telo) => ziskaj(url, { method: 'POST', body: JSON.stringify(telo) }).then((r) => r.ok);
    const ranne = z ? posli(WORKER_OZNAMENIA_URL, { endpoint, on: true, hour: z.hour, tz: z.site.timezone }) : null;
    const domacnost = (o?.poslat ?? []).map(({ url, telo }) => posli(url, { ...telo, endpoint, keys, predosly: o.endpoint }));
    const [, ...prijate] = await Promise.allSettled([ranne, ...domacnost]);
    if (o && prijate.every((r) => r.status === 'fulfilled' && r.value))
        await cache.put(ODBERY.subor, new Response(JSON.stringify({ ...o, endpoint })));
}

self.addEventListener('install', () => self.skipWaiting());
async function ukazText(d) {
    const u = await upozornenie(d);
    await ukazOznamenie(d.tag, u && d.bezZvonenia === true ? { ...d, body: `${d.body}\n${u.text}` } : d, {
        data: { app: './', ciel: cielPushu(d.tag), ...(u ? { upozornenie: u } : {}), ...(d.vetranie ? { otazka: d } : {}) },
        ...(Array.isArray(d.akcie) ? { actions: d.akcie } : {}),
        ...(d.tiche === true ? { silent: true } : {}),
        ...(d.bezZvonenia === true ? { renotify: false } : {}),
        ...(Number.isFinite(d.at) ? { timestamp: d.at } : {}),
    });
}

async function upozornenie(d) {
    if (d.tag !== OZNAMENIA.bojler) return null;
    const den = new Date().toDateString();
    if (d.bezZvonenia !== true) return { text: `${d.title}.`, den };
    const [stara] = await self.registration.getNotifications({ tag: d.tag });
    const u = stara?.data?.upozornenie;
    return u?.den === den ? u : null;
}

function obsah(data) {
    try {
        const d = data?.json();
        return d && typeof d.title === 'string' && typeof d.body === 'string' && typeof d.tag === 'string' ? d : null;
    } catch {
        return null;
    }
}

async function povedzOknam(tag) {
    const okna = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const okno of okna) okno.postMessage(tag);
}

self.addEventListener('push', (e) => {
    const d = obsah(e.data);
    const okna = d && (d.vetranie ? OZNAMENIA.vetranie : [OZNAMENIA.bojler, OZNAMENIA.auto].find((t) => t === d.tag));
    e.waitUntil(d ? Promise.all([ukazText(d), okna ? povedzOknam(okna) : null]) : ukaz());
});
self.addEventListener('pushsubscriptionchange', (e) => e.waitUntil(obnovOdber(e).catch(() => null)));
self.addEventListener('notificationclick', (e) => {
    if (e.action || !e.notification.data?.otazka) e.notification.close();
    const { otazka } = e.notification.data ?? {};
    e.waitUntil(otazka && e.action ? odpovedzVetranie(e.action === 'vetranie-ano', otazka) : klik(e.action, e.notification.data));
});
