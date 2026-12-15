// Cloudflare Worker: živé meranie pre appku. Prehliadač by sa na servery výrobcov meničov priamo
// nedostal, preto sa ich pýta tento Worker. Prístupy ani nastavenie elektrárne neukladá - prístup
// k meraniu drží appka zapečatený (worker/src/pecat.js), Worker ho pri každom meraní otvorí.
// Jediné, čo si pamätá, sú odbery ranného oznámenia: adresa, kam telefón zobudiť, hodina
// a časové pásmo (worker/src/oznamenia.js), a budí ich plánovaným behom každú štvrťhodinu.
//
// POST /pripoj: údaje z formulára sprievodcu -> nájdené elektrárne, každá so zapečateným prístupom.
// Pri obnove prístupu príde aj stará pečať - z nej sa doplní, čo človek nemusí zadávať znova.
// POST /pv: zapečatený prístup -> meranie vo formáte `pv`. Prijme aj holý odkaz na kiosk, ktorý
// posielali appky spred zapečatenia - vtedy k meraniu pribalí aj zapečatený prístup, appka si ho
// uloží namiesto odkazu.
// POST /zdielaj: zapečatený prístup -> ten istý prístup s platnosťou ZDIELANIE.platiDni dní, do
// odkazu Zdieľať appku. Kto odkaz otvorí včas, dostane pri prvom meraní (/pv) trvalú pečať.
// POST /trasy: poloha -> trasy autom do miest pre kartu Štatistika (worker/src/trasy.js).
// GET /radar/<snímka>?b=<bloky>: kúsky radarového súboru OPERA pre kartu Radar (worker/src/radar.js).
// POST /bojler: skript v zásuvke Shelly s bojlerom sa každú minútu pýta, či ho má zapnúť
// (docs/navrhy/bojler-prebytky.html). POST /bojler-pecat: pečať telefónu -> menšia pečať do skriptu.
// POST /koniec: oznámenie o konci programu spotrebiča - budík v Durable Object (worker/src/budik.js).
// POST /pripomienka-cien: tri termíny ročnej pripomienky cien pre ten istý budík (docs/navrhy/tarifa-odber-pripomienka.html).
// POST /bojler-stav: pečať telefónu -> posledné hlásenie zásuvky s bojlerom, bez merania (worker/src/ucet.js).
// POST /bojler-hranica: telefón nastaví hranicu teploty vody, ktorú zásuvka stráži (worker/src/ucet.js).
// POST /bojler-oznamenia: telefón si zapne či vypne oznámenia o zapnutí a vypnutí bojlera (worker/src/ucet.js).
// POST /historia: pečať telefónu -> história elektrárne pre učenie Plánu dňa (worker/src/ucet.js, shared/historia.js).
// POST /bezi: pečať telefónu, dnešok a zmeny „Už beží“ -> dnešné behy všetkých telefónov domácnosti (worker/src/ucet.js).
// POST /ucenie: pečať telefónu, snímky predpovede a „Začať odznova“ -> model učenia Plánu dňa (worker/src/ucet.js).
// POST /auto-meranie: skript v Shelly 3EM pri wallboxe posiela príkon a energiu (docs/navrhy/auto-shelly-3em.html).
// POST /auto: pečať telefónu -> stav, behy a body príkonu nabíjania auta, bez merania (worker/src/ucet.js).
// POST /auto-oznamenia: telefón si zapne či vypne oznámenia o začiatku a konci nabíjania auta (worker/src/ucet.js).
// POST /klima: skript na Shelly posiela odpovede lokálneho API klimatizácie Daikin (docs/navrhy/klima-daikin.html).
// POST /klima-stav: pečať telefónu -> stav klimatizácie s dnešnými bodmi a zdrojmi hodín (worker/src/ucet.js).
// POST /spotrebic: skript v zásuvke Shelly so spotrebičom posiela príkon a energiu (docs/navrhy/pracka-zasuvka.html).
// POST /spotrebic-oznamenia: telefón si zapne či vypne oznámenie o konci behu zo zásuvky (worker/src/ucet.js).
// GET /svetlo-ws?k=<kľúč>: WebSocket žiarovky Shelly (docs/navrhy/svetlo-shelly.html, worker/src/svetlo.js).
// POST /svetlo-stav: pečať telefónu -> stav svetla a adresa s kľúčom pre žiarovku. POST /svetlo: farba, biela a jas.
// GET /izba-ws?k=<kľúč>: WebSocket teplomera Shelly H&T (docs/navrhy/teplomer-doma.html, worker/src/izba.js).
// POST /izba-stav: pečať telefónu -> posledné meranie teplomera s bodmi a adresa s kľúčom pre teplomer.
// POST /vonku: skript na Shelly posiela merania teplomera vonku z Bluetooth (docs/navrhy/teplomer-vonku.html).
// POST /vonku-stav: pečať telefónu -> posledné meranie vonku s bodmi a dňami a kľúč do skriptu (worker/src/ucet.js).
//
// Huawei Northbound meria cez Durable Object účtu (worker/src/ucet.js): telefón a zásuvka by sa inak
// navzájom odhlasovali. Ten si pamätá aj reláciu a stav bojlera; heslo nie.

import {
    WORKER_AUTO_OZNAM_PATH,
    WORKER_AUTO_MERANIE_PATH,
    WORKER_AUTO_PATH,
    WORKER_BOJLER_PATH,
    WORKER_BOJLER_PECAT_PATH,
    WORKER_BOJLER_OZNAM_PATH,
    WORKER_BOJLER_REZIM_PATH,
    WORKER_BOJLER_HRANICA_PATH,
    WORKER_BOJLER_PLAN_PATH,
    WORKER_BOJLER_TERMIN_OZNAM_PATH,
    WORKER_BOJLER_TERMIN_PATH,
    WORKER_BEZI_PATH,
    WORKER_BOJLER_STAV_PATH,
    WORKER_HISTORIA_PATH,
    WORKER_KLIMA_PATH,
    WORKER_KLIMA_STAV_PATH,
    WORKER_KONIEC_PATH,
    WORKER_CENY_PATH,
    WORKER_OZNAMENIA_PATH,
    WORKER_PRIPOJ_PATH,
    WORKER_PRIPOMEN_PATH,
    WORKER_PV_PATH,
    WORKER_RADAR_PATH,
    WORKER_SPOTREBIC_OZNAM_PATH,
    WORKER_SPOTREBIC_PATH,
    WORKER_ZASUVKA_PATH,
    WORKER_ZASUVKY_PATH,
    WORKER_SVETLO_PATH,
    WORKER_SVETLO_STAV_PATH,
    WORKER_SVETLO_WS_PATH,
    WORKER_IZBA_STAV_PATH,
    WORKER_IZBA_WS_PATH,
    WORKER_VONKU_PATH,
    WORKER_VONKU_STAV_PATH,
    WORKER_TRASY_PATH,
    WORKER_UCENIE_PATH,
    WORKER_ZDIELAJ_PATH,
    ZDIELANIE,
    REZIMY_M2,
} from '../../shared/config.js';
import { objemZ, terminZ, vstupyZ } from '../../shared/bojler-termin.js';
import { najnizsiaZ, slnkoZ } from '../../shared/bojler-m2.js';
import { hranicaZ } from '../../shared/bojler-voda.js';
import { kioskApiUrl } from '../../shared/kiosk.js';
import { isObj } from '../../shared/valid.js';
import { akciaZ } from '../../shared/zasuvky.js';
import { ulozCeny, ulozKoniec } from './budik.js';
import { budenie, ulozOdber, ulozPripomienku } from './oznamenia.js';
import { otvor, pecatKey, zapecat } from './pecat.js';
import { handleRadar } from './radar.js';
import { trasy } from './trasy.js';
import { klucOdberu, platnyOdber } from './webpush.js';
import { ZdrojChyba, ZDROJE } from './zdroje.js';

export { Budik } from './budik.js';
export { UcetHuawei } from './ucet.js';
export { Svetlo } from './svetlo.js';
export { Izba } from './izba.js';

/**
 * `LIMIT`: obmedzenie počtu volaní z jednej adresy (väzba `ratelimits` vo wrangler.toml).
 * `UCTY`: Durable Objects účtov Huawei Northbound (worker/src/ucet.js). Bez nich (testy) Worker
 * meria priamo a bojler nevie riadiť.
 * @typedef {{ idFromName: (n: string) => unknown, get: (id: unknown) => { fetch: (url: string, init: RequestInit) => Promise<Response> } }} UctyNs
 * `BUDIK`: Durable Objects budíkov konca programu (worker/src/budik.js), jeden na odber telefónu.
 * `SVETLA`: Durable Objects svetla Shelly (worker/src/svetlo.js), `IZBY` teplomera v izbe (worker/src/izba.js), jeden na účet
 * Huawei Northbound.
 * @typedef {{ idFromName: (n: string) => unknown, get: (id: unknown) => { fetch: (input: string | Request, init?: RequestInit) => Promise<Response> } }} ObjektyNs
 * @typedef {{ PECAT_KLUC?: string, LIMIT?: { limit: (o: { key: string }) => Promise<{ success: boolean }> }, UCTY?: UctyNs, BUDIK?: UctyNs,
 *   SVETLA?: ObjektyNs, IZBY?: ObjektyNs } & import('./oznamenia.js').OznamEnv} Env
 */

const HEADERS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
};

// Najdlhšie telo požiadavky. Odkaz na kiosk má okolo stovky znakov, údaje z formulára tiež málo.
const MAX_BODY = 10000;
/** /ucenie: pri prechode telefón pošle naraz všetky svoje snímky predpovede a behy (HISTORIA.dni dní, asi 25 kB). */
const MAX_BODY_UCENIE = 60000;

/** @param {number} status @param {unknown} body */
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });

/**
 * Chyba ako odpoveď. Bez podrobností - tie by mohli obsahovať odkaz či kľúč, a ten do odpovedí
 * ani logov nepatrí. Výnimkou je `kod`: krok a kód chyby od výrobcu (napr. `prihlasenie:20400`),
 * podľa ktorého appka povie, čo presne výrobca odmietol. Ten ide aj do logu Workera.
 * @param {unknown} err
 */
function chyba(err) {
    const kod = err instanceof ZdrojChyba ? err.kod : '';
    const druh = err instanceof ZdrojChyba && err.druh === 'udaje' ? 'udaje' : 'vyrobca';
    console.log(`zdroj: ${druh}${kod ? ` (${kod})` : ''}`);
    return json(druh === 'udaje' ? 400 : 502, kod ? { chyba: druh, kod } : { chyba: druh });
}

/**
 * Úspešné meranie do logu: spôsob a či chýbal výkon - inak sa pri odpovedi 200 nedá zistiť, prečo
 * appka ukazuje odhad. Bez prístupu a hodnôt merania.
 * @param {string} sposob @param {import('../../shared/kiosk.js').PvData} pv
 */
function zalogujMeranie(sposob, pv) {
    console.log(`meranie: ${sposob}${pv.realTimePowerKw === null ? ' (bez výkonu)' : ''}`);
}

/**
 * Telo požiadavky ako text, najviac `max` znakov; dlhšie je null. Telo, ktoré podľa hlavičky nemôže byť krátke
 * (znak v UTF-8 má najviac 3 bajty na jednotku UTF-16), sa ani nečíta - inak by ho Worker celé držal v pamäti.
 * @param {Request} request @param {number} [max]
 */
async function telo(request, max = MAX_BODY) {
    if (Number(request.headers.get('content-length')) > 3 * max) return null;
    const text = await request.text();
    return text.length <= max ? text : null;
}

/**
 * Pečať, ktorú si appka po meraní uloží namiesto doterajšej, alebo nič. Novú treba, keď sa prístup
 * zmenil (nový token), a keď appka merala s pečaťou zo zdieľaného odkazu - tá sa pri prvom meraní
 * vymení za trvalú.
 * @param {Promise<CryptoKey>} key @param {{ sposob: string, pristup: Record<string, unknown>, platiDo?: number }} obsah
 * @param {Record<string, unknown> | undefined} zmeneny prístup, ktorý vrátilo meranie
 */
async function novaPecat(key, obsah, zmeneny) {
    const pristup = zmeneny ?? (obsah.platiDo === undefined ? null : obsah.pristup);
    return pristup ? zapecat(key, { sposob: obsah.sposob, pristup }) : undefined;
}

/** Meno objektu účtu a svetla: server a meno účtu Huawei. @param {Record<string, unknown>} pristup */
const menoUctu = (pristup) => `${String(pristup.server)}|${String(pristup.meno)}`;

/**
 * Dopyt na Durable Object účtu Huawei, do ktorého prístup patrí (server a meno). Chybu zdroja
 * vráti ako ZdrojChyba, akoby merala sama.
 * @param {UctyNs} ucty @param {Record<string, unknown>} pristup @param {string} path @param {Date} now @param {object} [navyse]
 * @returns {Promise<any>}
 */
async function ucet(ucty, pristup, path, now, navyse = {}) {
    const stub = ucty.get(ucty.idFromName(menoUctu(pristup)));
    const res = await stub.fetch(`https://ucet${path}`, {
        method: 'POST',
        body: JSON.stringify({ ...navyse, pristup, now: now.toISOString() }),
    });
    const body = /** @type {any} */ (await res.json());
    if (body.chyba) throw new ZdrojChyba(body.chyba.druh, body.chyba.kod);
    return body;
}

/**
 * Meranie Huawei Northbound cez Durable Object účtu: k meraniu aj stav bojlera, keď ho zásuvka hlási.
 * @param {UctyNs} ucty @param {Promise<CryptoKey>} key @param {{ sposob: string, pristup: Record<string, unknown>, platiDo?: number }} obsah @param {Date} now
 */
async function pvCezUcet(ucty, key, obsah, now) {
    const r = await ucet(ucty, obsah.pristup, '/pv', now);
    zalogujMeranie(obsah.sposob, r.pv);
    return json(200, { pv: r.pv, pecat: await novaPecat(key, obsah, r.pristup), ...(r.bojler ? { bojler: r.bojler } : {}) });
}

/**
 * POST /pv: meranie zo zapečateného prístupu (text v tele), alebo z holého odkazu na kiosk.
 * @param {Request} request @param {Env} env @param {Date} now @param {typeof fetch} fetchImpl
 */
export async function handlePv(request, env, now, fetchImpl) {
    const body = await telo(request);
    if (body === null) return json(400, { chyba: 'udaje' });
    const key = pecatKey(env.PECAT_KLUC);
    const ctx = { now, fetchImpl };
    if (kioskApiUrl(body)) {
        try {
            const { pv } = await ZDROJE['huawei-kiosk'].meraj({ odkaz: body }, ctx);
            const pecat = key ? await zapecat(key, { sposob: 'huawei-kiosk', pristup: { odkaz: body } }) : undefined;
            zalogujMeranie('huawei-kiosk', pv);
            return json(200, { pv, pecat });
        } catch (err) {
            return chyba(err);
        }
    }
    const obsah = key && (await otvor(key, body, now));
    const zdroj = obsah && ZDROJE[obsah.sposob];
    if (!obsah || !zdroj) return json(400, { chyba: 'udaje' });
    try {
        if (obsah.sposob === 'huawei-northbound' && env.UCTY) return await pvCezUcet(env.UCTY, key, obsah, now);
        const res = await zdroj.meraj(obsah.pristup, ctx);
        const pecat = await novaPecat(key, obsah, res.pristup);
        zalogujMeranie(obsah.sposob, res.pv);
        return json(200, { pv: res.pv, pecat });
    } catch (err) {
        return chyba(err);
    }
}

/**
 * Požiadavka na pripojenie z tela: známy spôsob, údaje ako texty a nepovinne stará pečať.
 * Čokoľvek iné je null.
 * @param {string | null} body
 * @returns {{ sposob: string, zdroj: import('./zdroje.js').Zdroj, udaje: Record<string, string>, pecat: string } | null}
 */
function pripojReq(body) {
    /** @type {unknown} */ let req;
    try {
        req = JSON.parse(body ?? '');
    } catch {
        return null;
    }
    if (!isObj(req) || typeof req.sposob !== 'string' || !Object.hasOwn(ZDROJE, req.sposob) || !isObj(req.udaje)) return null;
    const udaje = Object.entries(req.udaje);
    if (!udaje.every((u) => typeof u[1] === 'string')) return null;
    return {
        sposob: req.sposob,
        zdroj: ZDROJE[req.sposob],
        udaje: Object.fromEntries(udaje.map(([k, v]) => [k, String(v)])),
        pecat: typeof req.pecat === 'string' ? req.pecat : '',
    };
}

/**
 * Údaje formulára doplnené zo starej pečate toho istého spôsobu (obnova prístupu: Deye pýta len
 * heslo). Čo človek zadal, má prednosť; cudzia či neplatná pečať nič nedoplní.
 * @param {NonNullable<ReturnType<typeof pripojReq>>} req @param {Promise<CryptoKey>} key @param {Date} now
 */
async function sPecatou(req, key, now) {
    const stara = req.pecat && req.zdroj.zPecate ? await otvor(key, req.pecat, now) : null;
    if (!stara || stara.sposob !== req.sposob || !req.zdroj.zPecate) return req.udaje;
    const z = Object.entries(req.zdroj.zPecate(stara.pristup)).filter(([, v]) => v);
    return { ...Object.fromEntries(z), ...req.udaje };
}

/**
 * POST /pripoj: `{ sposob, udaje, pecat? }` v tele (JSON ako text). Overí údaje u výrobcu a vráti
 * nájdené elektrárne - meno, zapečatený prístup, čo práve namerala a dokedy prístup platí.
 * @param {Request} request @param {Env} env @param {Date} now @param {typeof fetch} fetchImpl
 */
export async function handlePripoj(request, env, now, fetchImpl) {
    const key = pecatKey(env.PECAT_KLUC);
    if (!key) return json(503, { chyba: 'server' });
    const req = pripojReq(await telo(request));
    if (!req) return json(400, { chyba: 'udaje' });
    try {
        const najdene = await req.zdroj.pripoj(await sPecatou(req, key, now), { now, fetchImpl });
        const stanice = await Promise.all(
            najdene.map(async (n) => ({
                nazov: n.nazov,
                pecat: await zapecat(key, { sposob: req.sposob, pristup: n.pristup }),
                pv: n.pv,
                platiDo: n.platiDo,
            })),
        );
        return json(200, { stanice });
    } catch (err) {
        return chyba(err);
    }
}

/**
 * POST /zdielaj: zapečatený prístup (alebo holý odkaz na kiosk spred zapečatenia) v tele -> pečať
 * toho istého prístupu s platnosťou ZDIELANIE.platiDni dní. Výrobcu sa nepýta.
 * @param {Request} request @param {Env} env @param {Date} now
 */
export async function handleZdielaj(request, env, now) {
    const key = pecatKey(env.PECAT_KLUC);
    if (!key) return json(503, { chyba: 'server' });
    const body = await telo(request);
    const obsah =
        body === null ? null : kioskApiUrl(body) ? { sposob: 'huawei-kiosk', pristup: { odkaz: body } } : await otvor(key, body, now);
    if (!obsah || !ZDROJE[obsah.sposob]) return json(400, { chyba: 'udaje' });
    const platiDo = now.getTime() + ZDIELANIE.platiDni * 24 * 3600 * 1000;
    return json(200, { pecat: await zapecat(key, { sposob: obsah.sposob, pristup: obsah.pristup, platiDo }) });
}

// Čo pečať pre zásuvku nesie: na meranie stačí prístup bez relácie a bez toho, čo si meranie
// zapamätá samo (krivka, časy) - to drží Durable Object účtu. Skript ju posiela s každým dopytom.
const BOJLER_PRISTUP = ['server', 'meno', 'heslo', 'plant', 'nazov', 'devs', 'dns', 'meters', 'devsAt', 'dnsAt', 'metersAt'];

/**
 * POST /bojler-pecat: pečať telefónu v tele -> pečať do skriptu zásuvky. Len Huawei Northbound,
 * iné zdroje elektromer nemajú.
 * @param {Request} request @param {Env} env @param {Date} now
 */
export async function handleBojlerPecat(request, env, now) {
    const key = pecatKey(env.PECAT_KLUC);
    if (!key || !env.UCTY) return json(503, { chyba: 'server' });
    const body = await telo(request);
    const obsah = body === null ? null : await otvor(key, body, now);
    if (!obsah || obsah.sposob !== 'huawei-northbound' || obsah.platiDo !== undefined) return json(400, { chyba: 'udaje' });
    const pristup = Object.fromEntries(Object.entries(obsah.pristup).filter(([k]) => BOJLER_PRISTUP.includes(k)));
    return json(200, { pecat: await zapecat(key, { sposob: obsah.sposob, pristup }) });
}

/**
 * JSON od zásuvky či appky s pečaťou Huawei Northbound (nie odkazom na zdieľanie): telo a otvorená pečať,
 * alebo `obsah` null, keď telo či pečať nesedí.
 * @param {Request} request @param {Promise<CryptoKey>} key @param {Date} now
 * @returns {Promise<{ req: any, obsah: Awaited<ReturnType<typeof otvor>> }>}
 */
async function dopytBojlera(request, key, now, max = MAX_BODY) {
    /** @type {any} */ let req = null;
    try {
        req = JSON.parse((await telo(request, max)) ?? '');
    } catch {
        return { req: null, obsah: null };
    }
    const obsah = isObj(req) && typeof req.pecat === 'string' ? await otvor(key, req.pecat, now) : null;
    const nb = !!obsah && obsah.sposob === 'huawei-northbound' && obsah.platiDo === undefined;
    return { req, obsah: nb ? obsah : null };
}

/**
 * Cesta, ktorú vybavuje Durable Object účtu Huawei Northbound: JSON s pečaťou telefónu či zásuvky (nie odkazom na
 * zdieľanie), z ktorého `dopyt` vyberie, čo ide do objektu (null = zlé telo, 400), a `odpoved` z výsledku objektu
 * zloží odpoveď. Bez kľúča pečate či objektov 503, chyba zdroja ako pri meraní (chyba).
 * @param {string} path cesta v objekte (worker/src/ucet.js) @param {(req: any) => object | null} dopyt
 * @param {(r: any, pecat: (sposob: string, polia: string[]) => Promise<string>) => Response | Promise<Response>} odpoved
 *   `pecat` vydá kľúč iného spôsobu s vybranými poľami prístupu @param {number} [max] najdlhšie telo
 * @returns {(request: Request, env: Env, now: Date) => Promise<Response>}
 */
function cezUcet(path, dopyt, odpoved, max = MAX_BODY) {
    return async (request, env, now) => {
        const key = pecatKey(env.PECAT_KLUC);
        if (!key || !env.UCTY) return json(503, { chyba: 'server' });
        const { req, obsah } = await dopytBojlera(request, key, now, max);
        const navyse = obsah ? dopyt(req) : null;
        if (!obsah || !navyse) return json(400, { chyba: 'udaje' });
        try {
            const r = await ucet(env.UCTY, obsah.pristup, path, now, navyse);
            return await odpoved(r, (sposob, polia) =>
                zapecat(key, { sposob, pristup: Object.fromEntries(polia.map((k) => [k, obsah.pristup[k]])) }),
            );
        } catch (err) {
            return chyba(err);
        }
    };
}

/** Dopyt bez ničoho navyše - stačí pečať. */
const lenPecat = () => ({});
/** Odpoveď po zápise. */
const ok = () => json(200, { ok: true });
/** Výsledok objektu, ktorý hlásil úspech (`ok`), inak zlé hlásenie. @param {any} r */
const okAleboZle = (r) => (r.ok ? ok() : json(400, { chyba: 'udaje' }));
/** Odpoveď s poslednými hodnotami bojlera po zmene nastavenia. @param {any} r */
const okSBojlerom = (r) => json(200, { ok: true, bojler: r.bojler ?? null });

/**
 * Odber oznámení telefónu (bojler, spotrebič na zásuvke): adresa, kľúče a `on` - zapnúť či vypnúť; bez kľúčov
 * len vypnúť. Inak null.
 * @param {any} req
 */
function odberOznamu(req) {
    const keys = klucOdberu(req.keys);
    if (!platnyOdber(req.endpoint) || typeof req.on !== 'boolean' || (req.on && !keys)) return null;
    return { endpoint: req.endpoint, keys, on: req.on };
}

/**
 * Odber oznámení o nabíjaní z dopytu appky: adresa, kľúče (bez nich len vypnutie oboch) a voľby `z`, `k`; inak null.
 * @param {any} req
 */
function odberAuta(req) {
    const keys = klucOdberu(req.keys);
    if (!platnyOdber(req.endpoint) || typeof req.z !== 'boolean' || typeof req.k !== 'boolean') return null;
    return (req.z || req.k) && !keys ? null : { endpoint: req.endpoint, keys, z: req.z, k: req.k };
}

/**
 * POST /bojler: `{ pecat, id, rele, w, e, zapKw, vypKw, t?, te? }` od skriptu zásuvky (ID zariadenia, stav relé, príkon vo W,
 * počítadlo energie vo Wh, prahy a s teplomerom teplota vody v °C, docs/navrhy/bojler-teplota.html, a prečo ju nemá,
 * docs/navrhy/bojler-teplomer-dovod.html; `t` chýba úplne len skriptu bez teplomera) -> `{ zapni, rucne,
 * prebytokKw, maxC, minC }` (hranica teploty a návrat). V ručnom režime je `zapni` stav relé, takže ho nezmení ani starší
 * skript, ktorý `rucne` nepozná. Rozhoduje Durable Object účtu (shared/bojler.js). Hlásenie od iného zariadenia, než ktoré
 * bojler riadi, či bez merania príkonu -> 409 (zariadenieBojlera v shared/bojler.js).
 */
export const handleBojler = cezUcet(
    '/bojler',
    (req) => ({ id: req.id, rele: req.rele, w: req.w, e: req.e, prahy: { zapKw: req.zapKw, vypKw: req.vypKw }, t: req.t, te: req.te }),
    (r) =>
        // Iné zariadenie než to, ktoré bojler riadi (docs/navrhy/bojler-jedno-zariadenie.html): skript to berie ako ticho.
        // Hranicu teploty (docs/navrhy/bojler-hranica.html) si skript zásuvky pamätá a stráži ju aj bez Workera.
        r.odmietnute
            ? json(409, { chyba: 'zariadenie' })
            : json(200, {
                  zapni: r.zapni === true,
                  rucne: r.rucne === true,
                  prebytokKw: r.prebytokKw ?? null,
                  maxC: r.maxC ?? null,
                  minC: r.minC ?? null,
              }),
);

/**
 * POST /bojler-oznamenia: `{ pecat, endpoint, keys, on }` od appky (pečať telefónu) -> `{ ok }`. Zapne (`on`) či vypne
 * tomuto telefónu oznámenia o zapnutí a vypnutí bojlera (docs/navrhy/spotrebic-koniec-opakovanie.html); posiela ich
 * Durable Object účtu pri hlásení zásuvky.
 */
export const handleBojlerOznam = cezUcet('/oznam', odberOznamu, ok);

/**
 * POST /auto-oznamenia: `{ pecat, endpoint, keys, z, k }` od appky (pečať telefónu) -> `{ ok }`. Tomuto telefónu zapne
 * oznámenia o začiatku (`z`) a konci (`k`) nabíjania auta; bez oboch ich vypne (docs/navrhy/auto-nabija.html).
 */
export const handleAutoOznam = cezUcet('/auto-oznam', odberAuta, ok);

/**
 * POST /auto: `{ pecat }` od appky (pečať telefónu) -> `{ auto }`, stav a behy nabíjania auta (null, kým objekt nič
 * nenameral). Appka sa pýta pri každej obnove dát, na Huawei nejde nič.
 */
export const handleAuto = cezUcet('/auto', lenPecat, (r) => json(200, { auto: r.auto ?? null }));

/**
 * POST /auto-meranie: `{ pecat, id, w, e, f }` od skriptu v Shelly 3EM pri wallboxe (docs/navrhy/auto-shelly-3em.html) ->
 * `{ ok }`. Beh nabíjania z hlásení rozozná Durable Object účtu (shared/auto-nabija.js). Zlé hlásenie -> 400, iné
 * zariadenie, kým sa prvé ozýva -> 409.
 */
export const handleAutoMeranie = cezUcet(
    '/auto-meranie',
    (req) => ({ id: req.id, w: req.w, e: req.e, f: req.f }),
    (r) => (r.odmietnute ? json(409, { chyba: 'zariadenie' }) : okAleboZle(r)),
);

/** Polia hlásenia klimatizácie: surové odpovede lokálneho API Daikin (shared/klima-skript.js). */
const KLIMA_ODPOVEDE = ['s', 'c', 'd', 'w', 't', 'r', 'b'];

/**
 * POST /klima: `{ pecat, id, s, c, d?, w?, t?, r?, b? }` od skriptu na Shelly (docs/navrhy/klima-daikin.html): surové
 * odpovede lokálneho API klimatizácie Daikin -> `{ ok }`. Stav z nich skladá Durable Object účtu (shared/klima.js).
 * Hlásenie bez stavu či teplôt -> 400.
 */
export const handleKlima = cezUcet(
    '/klima',
    (req) => ({ odpovede: Object.fromEntries(KLIMA_ODPOVEDE.filter((k) => typeof req[k] === 'string').map((k) => [k, req[k]])) }),
    okAleboZle,
);

/**
 * POST /spotrebic: `{ pecat, id, vec, w, e }` od skriptu v zásuvke so spotrebičom (docs/navrhy/pracka-zasuvka.html) ->
 * `{ ok }`. Beh z hlásení rozozná Durable Object účtu (shared/zasuvka.js). Zlé hlásenie -> 400, iná zásuvka toho istého
 * spotrebiča, kým sa prvá ozýva -> 409.
 */
export const handleSpotrebic = cezUcet(
    '/spotrebic',
    (req) => ({ vec: req.vec, id: req.id, w: req.w, e: req.e }),
    (r) => (r.odmietnute ? json(409, { chyba: 'zariadenie' }) : okAleboZle(r)),
);

/**
 * POST /zasuvka: `{ pecat, id, z, w, e }` od skriptu vo vlastnej zásuvke (docs/navrhy/spotrebice-vlastne.html, kľúč zásuvky `z`)
 * -> `{ ok }`. Zlé hlásenie -> 400, zásuvka, ktorá v zozname nie je (odstránená) -> 404, iná zásuvka s tým istým kľúčom,
 * kým sa prvá ozýva -> 409.
 */
export const handleZasuvka = cezUcet(
    '/zasuvka',
    (req) => ({ z: req.z, id: req.id, w: req.w, e: req.e }),
    (r) => (r.odmietnute ? json(409, { chyba: 'zariadenie' }) : r.nie ? json(404, { chyba: 'zasuvka' }) : okAleboZle(r)),
);

/**
 * POST /zasuvky: `{ pecat, akcia? }` od appky (docs/navrhy/spotrebice-vlastne.html) -> `{ zasuvky }`, stav všetkých vlastných
 * zásuviek. S `akcia` (pridať, premenovať, odstrániť; shared/zasuvky.js akciaZ) najprv zmení zoznam; keď zmena neprejde
 * (plný zoznam, meno už je, zásuvka nie je), 409 s `chyba` a stavom. Zlá akcia -> 400.
 */
export const handleZasuvky = cezUcet(
    '/zasuvky',
    (req) => {
        if (req.akcia === undefined) return {};
        const akcia = akciaZ(req.akcia);
        return akcia ? { akcia } : null;
    },
    (r) => json(r.nevyslo ? 409 : 200, { zasuvky: r.zasuvky ?? [], ...(r.nevyslo ? { chyba: r.nevyslo } : {}) }),
);

/**
 * POST /spotrebic-oznamenia: `{ pecat, endpoint, keys, on }` od appky (pečať telefónu) -> `{ ok }`. Zapne (`on`) či
 * vypne tomuto telefónu oznámenie o konci behu spotrebiča na zásuvke (docs/navrhy/pracka-zasuvka.html).
 */
export const handleSpotrebicOznam = cezUcet('/spotrebic-oznam', odberOznamu, ok);

/**
 * POST /klima-stav: `{ pecat }` od appky (pečať telefónu) -> `{ klima }`, posledné hlásenie klimatizácie s dnešnými
 * bodmi a zdrojmi hodín (null, kým sa skript neozval). Appka sa pýta pri každej obnove dát, na Huawei nejde nič.
 */
export const handleKlimaStav = cezUcet('/klima-stav', lenPecat, (r) => json(200, { klima: r.klima ?? null }));

/**
 * POST /bojler-rezim: `{ pecat, rucne }` od appky (pečať telefónu, nie odkaz na zdieľanie) -> `{ ok, bojler }`.
 * V ručnom režime skript v zásuvke relé neprepína, len hlási (docs/navrhy/teraz-auto-tok.html).
 */
export const handleBojlerRezim = cezUcet('/rezim', (req) => (typeof req.rucne === 'boolean' ? { rucne: req.rucne } : null), okSBojlerom);

/**
 * POST /bojler-hranica: `{ pecat, hranica }` od appky (pečať telefónu) -> `{ ok, bojler }`. Hranica teploty vody v °C (celé
 * číslo v rozsahu BOJLER.vodaMinC až vodaMaxC) alebo null - bez hranice (docs/navrhy/bojler-hranica.html).
 */
export const handleBojlerHranica = cezUcet(
    '/hranica',
    (req) => (req.hranica === null || hranicaZ(req.hranica) !== null ? { hranica: req.hranica } : null),
    okSBojlerom,
);

/**
 * POST /bojler-termin: `{ pecat, termin, objem, rezim?, slnkoC?, najnizsiaC? }` od appky (pečať telefónu) -> `{ ok, bojler }`. Termín (minúta
 * dňa po BOJLER_TERMIN.krokMin v rozsahu), objem bojlera v litroch či null (docs/navrhy/bojler-termin.html) a pri ohreve M2
 * (docs/navrhy/bojler-m2.html) režim (`istota` / `ucenie`) a „Pri slnku najviac“ (°C) - staršia appka ich neposiela.
 */
export const handleBojlerTermin = cezUcet(
    '/termin',
    (req) => {
        const ok =
            terminZ(req.termin) !== null &&
            (req.objem === null || objemZ(req.objem) !== null) &&
            (req.rezim === undefined || REZIMY_M2.includes(req.rezim)) &&
            (req.slnkoC === undefined || slnkoZ(req.slnkoC) !== null) &&
            (req.najnizsiaC === undefined || najnizsiaZ(req.najnizsiaC) !== null);
        return ok ? { termin: req.termin, objem: req.objem, rezim: req.rezim, slnkoC: req.slnkoC, najnizsiaC: req.najnizsiaC } : null;
    },
    okSBojlerom,
);

/**
 * POST /bojler-plan: `{ pecat, d, free, cena, slnko?, vt? }` od appky (pečať telefónu) -> `{ ok }`. Vstupy dňa po štvrťhodinách -
 * čakaný prebytok bez bojlera, cena siete a drahá sieť (D2, docs/navrhy/bojler-termin.html, bojler-najnizsia.html); z nich
 * Worker vyberá, kedy bojler hreje aj zo siete.
 */
export const handleBojlerPlan = cezUcet(
    '/plan',
    (req) => {
        const vstupy = vstupyZ(req);
        return vstupy ? { vstupy } : null;
    },
    ok,
);

/**
 * POST /bojler-termin-oznamenia: `{ pecat, endpoint, keys, on }` od appky (pečať telefónu) -> `{ ok }`. Zapne (`on`) či vypne
 * tomuto telefónu oznámenie, že voda nestihne byť v termíne nahriata (P1, docs/navrhy/bojler-termin.html).
 */
export const handleBojlerTerminOznam = cezUcet('/termin-oznam', odberOznamu, ok);

/**
 * POST /bojler-stav: `{ pecat }` od appky (pečať telefónu) -> `{ bojler }`, posledné hlásenie zásuvky (null, keď sa
 * ešte neozvala). Appka sa pýta každú minútu, aby dlaždica Bojler nečakala na meranie Huawei (raz za 5 minút).
 */
export const handleBojlerStav = cezUcet('/stav', lenPecat, (r) => json(200, { bojler: r.bojler ?? null }));

/**
 * POST /historia: `{ pecat }` od appky (pečať telefónu, nie odkaz na zdieľanie) -> `{ dni, klima, vonku }`, história
 * elektrárne pre učenie Plánu dňa (docs/navrhy/plan-dna-ucenie.html) a dni klímy a teplomera vonku na porovnanie čidiel. Len Huawei Northbound - iné zdroje Durable Object nemajú.
 */
export const handleHistoria = cezUcet('/historia', lenPecat, (r) => json(200, { dni: r.dni, klima: r.klima, vonku: r.vonku }));

/** Dátum YYYY-MM-DD. */
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

/**
 * POST /bezi: `{ pecat, d, zmeny }` od appky (pečať telefónu) -> `{ bezi, zasuvky, dni }`, dnešné behy „Už beží“ všetkých
 * telefónov domácnosti (docs/navrhy/bezi-spolocne.html) a stav zásuviek spotrebičov (docs/navrhy/pracka-zasuvka.html).
 * `d` je dnešok telefónu, `zmeny` behy spotrebičov, ktoré sa na ňom zmenili (shared/bezi.js). Len Huawei Northbound -
 * iné zdroje Durable Object nemajú.
 */
export const handleBezi = cezUcet(
    '/bezi',
    (req) => (typeof req.d === 'string' && DATUM.test(req.d) ? { d: req.d, zmeny: req.zmeny ?? [] } : null),
    (r) => json(200, { bezi: r.bezi, zasuvky: r.zasuvky ?? {}, dni: r.dni ?? {} }),
);

/**
 * POST /ucenie: `{ pecat, snimky?, behy?, od?, odznova? }` od appky (pečať telefónu) -> `{ ucenie }`, model učenia Plánu
 * dňa, ten istý pre všetky telefóny domácnosti (docs/navrhy/ucenie-vo-workeri.html). Telefón pošle snímku predpovede
 * dneška, raz pri prechode aj všetky svoje snímky, behy a „Začať odznova“; `odznova: true` sa učí od dneška. Dáta
 * prečistí Durable Object. Len Huawei Northbound - iné zdroje Durable Object nemajú.
 */
export const handleUcenie = cezUcet(
    '/ucenie',
    ({ snimky, behy, od, odznova }) => ({ snimky, behy, od, odznova }),
    (r) => json(200, { ucenie: r.ucenie }),
    MAX_BODY_UCENIE,
);

/** Odpoveď na uloženie odberu či pripomienky podľa stavu. @param {number} status */
const oznamOdpoved = (status) => json(status, status === 200 ? { ok: true } : { chyba: status === 400 ? 'udaje' : 'server' });

/**
 * Uloženie odberu či pripomienky. Zlyhaný zápis do KV (denný limit zápisov) je 503 s hlavičkami
 * CORS, nie holá chyba Workera.
 * @param {(body: string | null) => Promise<number>} uloz @param {Request} request
 */
const oznam = async (uloz, request) => oznamOdpoved(await uloz(await telo(request)).catch(() => 503));

/**
 * Zariadenia Shelly, ktoré sa samy pripoja WebSocketom (Outbound WebSocket) k objektu domácnosti: väzba objektov, cesta
 * WebSocketu a spôsob v pečati zariadenia - nesie len server a meno účtu (bez hesla), nič nemeria.
 * @type {Record<'svetlo' | 'izba', { env: 'SVETLA' | 'IZBY', ws: string, sposob: string }>}
 */
const WS_ZARIADENIA = {
    svetlo: { env: 'SVETLA', ws: WORKER_SVETLO_WS_PATH, sposob: 'svetlo' },
    izba: { env: 'IZBY', ws: WORKER_IZBA_WS_PATH, sposob: 'izba' },
};

/**
 * GET /svetlo-ws či /izba-ws ?k=<kľúč>: žiarovka či teplomer Shelly sa pripojí WebSocketom (docs/navrhy/svetlo-shelly.html,
 * docs/navrhy/teplomer-doma.html). Kľúč je pečať so serverom a menom účtu - podľa nich ide spojenie do objektu tej domácnosti.
 * @param {'svetlo' | 'izba'} druh @param {Request} request @param {Env} env @param {Date} now
 */
export async function handleWsZariadenia(druh, request, env, now) {
    const z = WS_ZARIADENIA[druh];
    const ns = env[z.env];
    const key = pecatKey(env.PECAT_KLUC);
    if (!key || !ns) return json(503, { chyba: 'server' });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json(426, { chyba: 'udaje' });
    const k = new URL(request.url).searchParams.get('k') ?? '';
    const obsah = k ? await otvor(key, k, now) : null;
    if (!obsah || obsah.sposob !== z.sposob) return json(403, { chyba: 'udaje' });
    const stub = ns.get(ns.idFromName(menoUctu(obsah.pristup)));
    return stub.fetch(new Request(`https://${druh}/ws`, request));
}

/**
 * Cesta objektu zariadenia pre appku (pečať telefónu Huawei Northbound): `cesta` v objekte a jeho odpoveď s adresou
 * s kľúčom, ktorú si zariadenie nastaví ako Outbound WebSocket.
 * @param {'svetlo' | 'izba'} druh @param {string} cesta @param {(req: any) => object | null} dopyt
 * @param {(r: any, adresa: () => Promise<string>) => Promise<Response>} odpoved
 * @returns {(request: Request, env: Env, now: Date) => Promise<Response>}
 */
function cezZariadenie(druh, cesta, dopyt, odpoved) {
    const z = WS_ZARIADENIA[druh];
    return async (request, env, now) => {
        const ns = env[z.env];
        const key = pecatKey(env.PECAT_KLUC);
        if (!key || !ns) return json(503, { chyba: 'server' });
        const { req, obsah } = await dopytBojlera(request, key, now);
        const navyse = obsah ? dopyt(req) : null;
        if (!obsah || !navyse) return json(400, { chyba: 'udaje' });
        const pristup = { server: obsah.pristup.server, meno: obsah.pristup.meno };
        const stub = ns.get(ns.idFromName(menoUctu(pristup)));
        const res = await stub.fetch(`https://${druh}${cesta}`, { method: 'POST', body: JSON.stringify(navyse) });
        const adresa = async () => {
            const u = new URL(z.ws, request.url.replace(/^http/, 'ws'));
            u.searchParams.set('k', await zapecat(key, { sposob: z.sposob, pristup }));
            return u.href;
        };
        return odpoved(await res.json(), adresa);
    };
}

/**
 * POST /svetlo-stav: `{ pecat }` od appky -> `{ svetlo, adresa }`, stav svetla (null, kým sa žiarovka nepripojila) a adresa
 * s kľúčom, ktorú si žiarovka nastaví ako Outbound WebSocket.
 */
export const handleSvetloStav = cezZariadenie('svetlo', '/stav', lenPecat, async (r, adresa) =>
    json(200, { svetlo: r.svetlo ?? null, adresa: await adresa() }),
);

/**
 * POST /svetlo: `{ pecat, prikaz }` od appky (prikaz: `{ mode, rgb | ct, jas }`, shared/svetlo.js) -> `{ ok, svetlo }`.
 * `ok` false, keď svetlo nesvieti či nie je pripojené - zapnúť ho appka nevie.
 */
export const handleSvetlo = cezZariadenie(
    'svetlo',
    '/nastav',
    (req) => (isObj(req.prikaz) ? { prikaz: req.prikaz } : null),
    async (r) => json(200, { ok: r.ok === true, svetlo: r.svetlo ?? null }),
);

/**
 * POST /izba-stav: `{ pecat }` od appky -> `{ izba, adresa }`, posledné meranie teplomera v izbe s bodmi (null, kým sa
 * nepripojil) a adresa s kľúčom pre jeho Outbound WebSocket (docs/navrhy/teplomer-doma.html).
 */
export const handleIzbaStav = cezZariadenie('izba', '/stav', lenPecat, async (r, adresa) =>
    json(200, { izba: r.izba ?? null, adresa: await adresa() }),
);

/** Spôsob v kľúči skriptu teplomera vonku: nesie len server, meno účtu a elektráreň, bez hesla - nič nemeria. */
const VONKU_SPOSOB = 'vonku';

/**
 * POST /vonku: `{ pecat, id, m, bt, x, n }` od skriptu na Shelly (shared/vonku-skript.js) -> `{ ok }`. Stav skladá Durable
 * Object účtu (shared/vonku.js). Kľúč nie je pečať telefónu ani zásuvky. Zlé hlásenie či kľúč -> 400.
 * @param {Request} request @param {Env} env @param {Date} now
 */
export async function handleVonku(request, env, now) {
    const key = pecatKey(env.PECAT_KLUC);
    if (!key || !env.UCTY) return json(503, { chyba: 'server' });
    /** @type {any} */ let req = null;
    try {
        req = JSON.parse((await telo(request)) ?? '');
    } catch {
        return json(400, { chyba: 'udaje' });
    }
    const obsah = isObj(req) && typeof req.pecat === 'string' ? await otvor(key, req.pecat, now) : null;
    if (!obsah || obsah.sposob !== VONKU_SPOSOB) return json(400, { chyba: 'udaje' });
    const { id, m, bt, x, n } = req;
    return okAleboZle(await ucet(env.UCTY, obsah.pristup, '/vonku', now, { hlasenie: { id, m, bt, x, n } }));
}

/**
 * POST /vonku-stav: `{ pecat }` od appky (pečať telefónu) -> `{ vonku, kluc }`, posledné meranie teplomera vonku s dnešnými
 * bodmi a rozsahmi dní (null, kým sa skript neozval) a kľúč do skriptu.
 */
export const handleVonkuStav = cezUcet('/vonku-stav', lenPecat, async (r, pecat) =>
    json(200, { vonku: r.vonku ?? null, kluc: await pecat(VONKU_SPOSOB, ['server', 'meno', 'plant']) }),
);

/**
 * Cesty POST. `limit`: počet volaní z jednej adresy je obmedzený - pripojenie by sa inak dalo
 * použiť na skúšanie cudzích hesiel u výrobcov a odbery na zapĺňanie úložiska. Meranie (/pv)
 * obmedzené nie je: pýta sa každú minútu z každej otvorenej appky a bez platnej pečate nič nespraví.
 * @type {Record<string, { limit: boolean, run: (request: Request, env: Env, now: Date, fetchImpl: typeof fetch) => Promise<Response> }>}
 */
const CESTY = {
    [WORKER_PV_PATH]: { limit: false, run: handlePv },
    [WORKER_PRIPOJ_PATH]: { limit: true, run: handlePripoj },
    [WORKER_ZDIELAJ_PATH]: { limit: true, run: handleZdielaj },
    // Zásuvka sa pýta každú minútu a bez platnej pečate nič nespraví, ako meranie.
    [WORKER_BOJLER_PATH]: { limit: false, run: handleBojler },
    [WORKER_BOJLER_PECAT_PATH]: { limit: true, run: handleBojlerPecat },
    [WORKER_BOJLER_REZIM_PATH]: { limit: true, run: handleBojlerRezim },
    [WORKER_BOJLER_HRANICA_PATH]: { limit: true, run: handleBojlerHranica },
    [WORKER_BOJLER_TERMIN_PATH]: { limit: true, run: handleBojlerTermin },
    // Telefón posiela, keď sa vstupy zmenia, najviac raz za BOJLER_TERMIN.posielanieMin minút.
    [WORKER_BOJLER_PLAN_PATH]: { limit: true, run: handleBojlerPlan },
    [WORKER_BOJLER_TERMIN_OZNAM_PATH]: { limit: true, run: handleBojlerTerminOznam },
    // Appka sa pýta každú minútu, bez platnej pečate nič nespraví (ako meranie).
    [WORKER_BOJLER_STAV_PATH]: { limit: false, run: handleBojlerStav },
    [WORKER_OZNAMENIA_PATH]: { limit: true, run: (request, env) => oznam((body) => ulozOdber(body, env), request) },
    [WORKER_PRIPOMEN_PATH]: { limit: true, run: (request, env, now) => oznam((body) => ulozPripomienku(body, env, now), request) },
    [WORKER_KONIEC_PATH]: { limit: true, run: (request, env, now) => oznam((body) => ulozKoniec(body, env, now), request) },
    // Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, O2): ten istý budík, tri termíny naraz.
    [WORKER_CENY_PATH]: { limit: true, run: (request, env, now) => oznam((body) => ulozCeny(body, env, now), request) },
    [WORKER_BOJLER_OZNAM_PATH]: { limit: true, run: handleBojlerOznam },
    // Appka sa pýta pri každej obnove dát, bez platnej pečate nič nespraví (ako meranie).
    [WORKER_AUTO_PATH]: { limit: false, run: handleAuto },
    // Shelly 3EM pri wallboxe hlási každú minútu, bez platnej pečate nič nespraví (ako zásuvka).
    [WORKER_AUTO_MERANIE_PATH]: { limit: false, run: handleAutoMeranie },
    [WORKER_AUTO_OZNAM_PATH]: { limit: true, run: handleAutoOznam },
    // Skript na Shelly hlási každú minútu, appka sa pýta pri každej obnove; bez platnej pečate nič nespraví.
    [WORKER_KLIMA_PATH]: { limit: false, run: handleKlima },
    [WORKER_KLIMA_STAV_PATH]: { limit: false, run: handleKlimaStav },
    [WORKER_SPOTREBIC_PATH]: { limit: false, run: handleSpotrebic },
    [WORKER_SPOTREBIC_OZNAM_PATH]: { limit: true, run: handleSpotrebicOznam },
    // Vlastná zásuvka hlási každú minútu, appka sa pýta pri každej obnove; bez platnej pečate nič nespraví.
    [WORKER_ZASUVKA_PATH]: { limit: false, run: handleZasuvka },
    [WORKER_ZASUVKY_PATH]: { limit: false, run: handleZasuvky },
    // Počas ťahania po kruhu farieb niekoľko príkazov za sekundu; bez platnej pečate nič nespraví (ako meranie).
    [WORKER_SVETLO_PATH]: { limit: false, run: handleSvetlo },
    [WORKER_SVETLO_STAV_PATH]: { limit: false, run: handleSvetloStav },
    [WORKER_IZBA_STAV_PATH]: { limit: false, run: handleIzbaStav },
    // Skript na Shelly hlási každú minútu, appka sa pýta pri každej obnove; bez platnej pečate nič nespraví.
    [WORKER_VONKU_PATH]: { limit: false, run: handleVonku },
    [WORKER_VONKU_STAV_PATH]: { limit: false, run: handleVonkuStav },
    [WORKER_HISTORIA_PATH]: { limit: true, run: handleHistoria },
    // Appka sa pýta pri každej obnove dát, bez platnej pečate nič nespraví (ako meranie).
    [WORKER_BEZI_PATH]: { limit: false, run: handleBezi },
    // Raz za deň, so snímkou predpovede a pri „Začať odznova“.
    [WORKER_UCENIE_PATH]: { limit: true, run: handleUcenie },
    [WORKER_TRASY_PATH]: {
        limit: true,
        run: async (request, env, now, fetchImpl) => {
            const r = await trasy(await telo(request), fetchImpl);
            return json(r.status, r.body);
        },
    },
};

/**
 * Smie táto adresa volať cestu? Bez väzby (testy, miestny beh) a pri jej chybe áno - výpadok
 * počítadla nemá zastaviť appku.
 * @param {Request} request @param {Env} env @param {string} path
 */
async function vLimite(request, env, path) {
    if (!env.LIMIT) return true;
    const adresa = request.headers.get('cf-connecting-ip') ?? '';
    return env.LIMIT.limit({ key: `${path}:${adresa}` }).then(
        (r) => r.success,
        () => true,
    );
}

/** @param {Request} request @param {Env} [env] @param {Date} [now] @param {typeof fetch} [fetchImpl] */
export async function handleRequest(request, env = {}, now = new Date(), fetchImpl = fetch) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
    const path = new URL(request.url).pathname;
    if (path === WORKER_SVETLO_WS_PATH) return handleWsZariadenia('svetlo', request, env, now);
    if (path === WORKER_IZBA_WS_PATH) return handleWsZariadenia('izba', request, env, now);
    const cesta = Object.hasOwn(CESTY, path) ? CESTY[path] : null;
    if (!cesta) return json(404, { error: 'neznáma cesta' });
    if (request.method !== 'POST') return json(405, { error: 'nepovolená metóda' });
    if (cesta.limit && !(await vLimite(request, env, path))) return json(429, { chyba: 'server' });
    return cesta.run(request, env, now, fetchImpl);
}

export default {
    /** @param {Request} request @param {Env} env @param {{ waitUntil: (p: Promise<unknown>) => void }} ctx */
    fetch(request, env, ctx) {
        if (!new URL(request.url).pathname.startsWith(WORKER_RADAR_PATH)) return handleRequest(request, env);
        const cache = /** @type {any} */ (globalThis.caches).default;
        return handleRadar(request, { fetchImpl: fetch, cache, waitUntil: (p) => ctx.waitUntil(p) });
    },
    /**
     * Plánovaný beh (cron vo wrangler.toml): zobudí telefóny, ktorým nastal čas oznámenia.
     * @param {{ scheduledTime: number }} controller @param {Env} env @param {{ waitUntil: (p: Promise<unknown>) => void }} ctx
     */
    scheduled(controller, env, ctx) {
        ctx.waitUntil(budenie(env, new Date(controller.scheduledTime), fetch));
    },
};
