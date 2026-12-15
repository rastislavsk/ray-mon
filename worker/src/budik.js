// Oznámenie o konci programu (docs/navrhy/spotrebic-koniec-opakovanie.html): POST /koniec od appky po „Už beží“, zmene
// zvyšku či „Nebeží“. Durable Object `Budik` (jeden na odber telefónu) si drží konce behov po spotrebičoch a alarmom
// pošle v čase konca push s textom - presne, nie až pri štvrťhodinovom budení. Text skladá appka v chvíli zápisu; Worker
// ho len zašifruje pre telefón. Zápisy, plán ani polohu Worker nevidí. Bez času (`at: null`) budík spotrebiča zruší.
// Ten istý objekt drží aj ročnú pripomienku cien (POST /pripomienka-cien, docs/navrhy/tarifa-odber-pripomienka.html, O2):
// najviac tri budíky `k:ceny0` – `k:ceny2` so značkou OZNAMENIA.ceny, nový zoznam od telefónu nahradí starý.

import { BEZI, OZNAMENIA, PRIPOMIENKA_CIEN, PUSH_TEXT } from '../../shared/config.js';
import { klucOdberu, platnyOdber, posliPush, vapidKlic } from './webpush.js';

/**
 * Budík jedného spotrebiča či pripomienky cien: kedy (ms), kam a čo povedať. `tag`: značka oznámenia (pripomienka cien);
 * bez nej `koniec-<spotrebič>`.
 * @typedef {{ at: number, endpoint: string, keys: { p256dh: string, auth: string }, title: string, body: string, tag?: string }} Zvonenie
 */
/** Úložisko Durable Object, ako ho Budik používa. @typedef {{ get: (k: string) => Promise<any>, put: (k: string, v: unknown) => Promise<void>, delete: (k: string) => Promise<unknown>, list: (o: { prefix: string }) => Promise<Map<string, any>>, setAlarm: (t: number) => Promise<void>, deleteAlarm: () => Promise<void> }} Uloziste */

/** Krátky text bez riadiacich znakov, inak null. @param {unknown} s */
const text = (s) => (typeof s === 'string' && s.length > 0 && s.length <= PUSH_TEXT.maxText && !/[\x00-\x1f]/.test(s) ? s : null);

/** Text oznámenia: smie mať viac riadkov (dnešné behy spotrebiča), inak ako `text`. @param {unknown} s */
const telo = (s) => (typeof s === 'string' && text(s.replaceAll('\n', ' ')) ? s : null);

/**
 * POST /koniec: `{ endpoint, keys, id, at, title, body }`. Vráti stav odpovede: 200 uložené či zrušené, 400 zlé údaje,
 * 503 Worker nemá objekt budíkov alebo kľúč VAPID.
 * @param {string | null} raw telo požiadavky @param {{ BUDIK?: any, VAPID_JWK?: string }} env @param {Date} now
 */
export async function ulozKoniec(raw, env, now) {
    if (!env.BUDIK || !env.VAPID_JWK) return 503;
    const req = dopyt(raw);
    const keys = klucOdberu(req?.keys);
    if (!req || !keys) return 400;
    const z = req.at === null ? null : zvonenie(req, keys, now);
    if (z === undefined) return 400;
    const stub = env.BUDIK.get(env.BUDIK.idFromName(req.endpoint));
    const res = await stub.fetch('https://budik/', { method: 'POST', body: JSON.stringify({ id: req.id, z }) });
    return res.ok ? 200 : 503;
}

/**
 * Telo POST /koniec s adresou odberu známej push služby a spotrebičom, ktorý sa dá zapísať, inak null.
 * @param {string | null} raw @returns {any}
 */
function dopyt(raw) {
    try {
        const req = JSON.parse(raw ?? '');
        return req && platnyOdber(req.endpoint) && typeof req.id === 'string' && BEZI.veci.includes(req.id) ? req : null;
    } catch {
        return null;
    }
}

/**
 * Budík z požiadavky: čas konca najviac PUSH_TEXT.maxDopreduH hodín dopredu (a nie viac než minútu dozadu), nadpis aj
 * text. Keď niečo nesedí, undefined.
 * @param {any} req @param {Zvonenie['keys']} keys @param {Date} now @returns {Zvonenie | undefined}
 */
function zvonenie(req, keys, now) {
    const at = typeof req.at === 'string' ? Date.parse(req.at) : NaN;
    const title = text(req.title);
    const body = telo(req.body);
    const ahead = at - now.getTime();
    if (!Number.isFinite(at) || ahead < -60000 || ahead > PUSH_TEXT.maxDopreduH * 3600000 || !title || !body) return undefined;
    return { at, endpoint: req.endpoint, keys, title, body };
}

/** Najviac toľko pripomienok cien (týždeň pred koncom obdobia, v deň konca, týždeň po). */
const CENY_MAX = 3;

/**
 * POST /pripomienka-cien: `{ endpoint, keys, zvonenia: [{ at, title, body }] }` - prázdny zoznam budíky zruší. Vráti stav
 * odpovede: 200 uložené, 400 zlé údaje, 503 Worker nemá objekt budíkov alebo kľúč VAPID.
 * @param {string | null} raw telo požiadavky @param {{ BUDIK?: any, VAPID_JWK?: string }} env @param {Date} now
 */
export async function ulozCeny(raw, env, now) {
    if (!env.BUDIK || !env.VAPID_JWK) return 503;
    const req = dopytCien(raw);
    const keys = klucOdberu(req?.keys);
    if (!req || !keys) return 400;
    const ceny = req.zvonenia.map((/** @type {any} */ z) => zvonenieCien(z, req.endpoint, keys, now));
    if (ceny.some((/** @type {Zvonenie | undefined} */ z) => !z)) return 400;
    const stub = env.BUDIK.get(env.BUDIK.idFromName(req.endpoint));
    const res = await stub.fetch('https://budik/', { method: 'POST', body: JSON.stringify({ ceny }) });
    return res.ok ? 200 : 503;
}

/**
 * Telo POST /pripomienka-cien s adresou odberu známej push služby a najviac CENY_MAX budíkmi, inak null.
 * @param {string | null} raw @returns {any}
 */
function dopytCien(raw) {
    try {
        const req = JSON.parse(raw ?? '');
        return req && platnyOdber(req.endpoint) && Array.isArray(req.zvonenia) && req.zvonenia.length <= CENY_MAX ? req : null;
    } catch {
        return null;
    }
}

/**
 * Budík pripomienky cien: najviac PRIPOMIENKA_CIEN.maxDopreduDni dní dopredu (a nie viac než minútu dozadu), s textom.
 * @param {any} z @param {string} endpoint @param {Zvonenie['keys']} keys @param {Date} now @returns {Zvonenie | undefined}
 */
function zvonenieCien(z, endpoint, keys, now) {
    const at = typeof z?.at === 'string' ? Date.parse(z.at) : NaN;
    const title = text(z?.title);
    const body = text(z?.body);
    const ahead = at - now.getTime();
    if (!Number.isFinite(at) || ahead < -60000 || ahead > PRIPOMIENKA_CIEN.maxDopreduDni * 86400000 || !title || !body) return undefined;
    return { at, endpoint, keys, title, body, tag: OZNAMENIA.ceny };
}

export class Budik {
    /** @param {{ storage: Uloziste }} state @param {{ VAPID_JWK?: string }} env @param {typeof fetch} [fetchImpl] @param {() => Date} [hodiny] */
    constructor(state, env, fetchImpl, hodiny) {
        this.storage = state.storage;
        this.env = env;
        /** @type {typeof fetch} */
        this.fetchImpl = fetchImpl ?? ((u, i) => fetch(u, i));
        this.hodiny = hodiny ?? (() => new Date());
    }

    /**
     * Uloží či zruší budík spotrebiča (`id`, `z`), alebo nahradí pripomienky cien (`ceny`), a nastaví alarm na najbližší.
     * @param {Request} request
     */
    async fetch(request) {
        const req = /** @type {{ id: string, z: Zvonenie | null } | { ceny: Zvonenie[] }} */ (await request.json());
        if ('ceny' in req) {
            for (const k of (await this.storage.list({ prefix: 'k:ceny' })).keys()) await this.storage.delete(k);
            for (const [i, z] of req.ceny.entries()) await this.storage.put(`k:ceny${i}`, z);
        } else if (req.z) await this.storage.put(`k:${req.id}`, req.z);
        else await this.storage.delete(`k:${req.id}`);
        await this.nastav();
        return new Response('ok');
    }

    /** Alarm: pošle, čomu nastal čas (aj o chvíľu skôr - alarm nemusí prísť na milisekundu), a nastaví ďalší. */
    async alarm() {
        const now = this.hodiny();
        const klic = this.env.VAPID_JWK ? await vapidKlic(this.env.VAPID_JWK) : null;
        for (const [k, z] of await this.storage.list({ prefix: 'k:' })) {
            const zv = /** @type {Zvonenie} */ (z);
            if (zv.at > now.getTime() + 30000) continue;
            await this.storage.delete(k);
            if (!klic) continue;
            const data = { title: zv.title, body: zv.body, tag: zv.tag ?? `koniec-${k.slice(2)}` };
            const status = await posliPush(zv.endpoint, klic, now, this.fetchImpl, { data, keys: zv.keys }).catch(() => 0);
            console.log(`${zv.tag ?? 'koniec'}: push ${status}`);
        }
        await this.nastav();
    }

    /** Alarm na najbližší budík, bez budíkov žiadny. */
    async nastav() {
        const casy = [...(await this.storage.list({ prefix: 'k:' })).values()].map((z) => /** @type {Zvonenie} */ (z).at);
        if (casy.length) await this.storage.setAlarm(Math.min(...casy));
        else await this.storage.deleteAlarm();
    }
}
