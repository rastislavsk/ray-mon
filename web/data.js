// Načítanie dát. Predpoveď sa počíta tu v prehliadači z počasia Open-Meteo pre lokalitu
// z nastavenia. Živé meranie stiahne Worker od výrobcu meniča, ktorý si používateľ pripojil;
// bez pripojeného merania meranie nie je. Neplatné dáta sa správajú ako chýbajúce.

import {
    geocodeUrl,
    openMeteoUrl,
    TIMEOUT,
    WEATHER_CACHE_MS,
    WEATHER_KEEP_MS,
    WORKER_AUTO_URL,
    WORKER_KLIMA_STAV_URL,
    WORKER_BEZI_URL,
    WORKER_BOJLER_PECAT_URL,
    WORKER_BOJLER_REZIM_URL,
    WORKER_BOJLER_HRANICA_URL,
    WORKER_BOJLER_PLAN_URL,
    WORKER_BOJLER_TERMIN_URL,
    WORKER_BOJLER_STAV_URL,
    WORKER_HISTORIA_URL,
    WORKER_PRIPOJ_URL,
    WORKER_PV_URL,
    WORKER_SVETLO_STAV_URL,
    WORKER_IZBA_STAV_URL,
    WORKER_VONKU_STAV_URL,
    WORKER_SVETLO_URL,
    WORKER_TRASY_URL,
    WORKER_UCENIE_URL,
    WORKER_ZDIELAJ_URL,
    WORKER_ZASUVKY_URL,
} from '../shared/config.js';
import { autoInfoZ } from '../shared/auto-nabija.js';
import { klimaStavZ } from '../shared/klima.js';
import { svetloZ } from '../shared/svetlo.js';
import { izbaStavZ } from '../shared/izba.js';
import { vonkuStavZ } from '../shared/vonku.js';
import { pocetBehovZ } from '../shared/bezi.js';
import { zasuvkyZ } from '../shared/zasuvka.js';
import { vlastneZ } from '../shared/zasuvky.js';
import { bojlerInfoZ } from '../shared/bojler.js';
import { nauceneZ, parseHistoria } from '../shared/ucenie.js';
import { validateForecast, validatePv } from '../shared/schema.js';
import { parseGeocode } from '../shared/settings.js';
import { buildForecast } from '../shared/solar.js';
import { parseZoznam, zaokruhli } from '../shared/trasy.js';
import { isObj, objs, textOf } from '../shared/valid.js';
import { isIso, isPecat } from '../shared/zdroje.js';
import { loadStoredWeather, saveStoredWeather } from './storage.js';

/** @typedef {import('../shared/settings.js').Settings} Settings */
/**
 * `pvFailed` odlišuje "meranie sa nepodarilo" od "meranie nie je" (bez pripojeného merania) - pri
 * prvom si appka na chvíľu nechá posledné meranie, pri druhom nemá čo nechávať. `pecat` je nový
 * zapečatený prístup, keď ho Worker pri meraní vydal (obnovený token, alebo zapečatený holý odkaz
 * na kiosk z nastavení spred zapečatenia) - appka si ho uloží namiesto starého. `odmietnute` je
 * krok a kód chyby (aj prázdny), keď výrobca prístup odmietol - nie výpadok, ale zlý či neplatný
 * prístup (shared/pristup.js); inak null. `bojler` je stav bojlera na prebytky, keď ho Worker
 * k meraniu pribalil (shared/bojler.js).
 * @typedef {{ pv: import('../shared/kiosk.js').PvData | null, pvFailed: boolean, pecat: string | null,
 *   odmietnute: string | null, forecast: import('../shared/solar.js').Forecast | null,
 *   bojler: import('../shared/bojler.js').BojlerInfo | null }} DataResult
 */

/** Krok a kód chyby od výrobcu z odpovede Workera (napr. `prihlasenie:20400`); len krátky text bez tajomstiev. @param {unknown} body */
const kodOf = (body) => (isObj(body) && typeof body.kod === 'string' && /^[a-z]+(:[A-Za-z0-9 ]{1,20})?$/.test(body.kod) ? body.kod : '');

/** Výrobca prístup odmietol (Worker odpovedal 400); `kod` je krok a kód chyby od neho. */
class Odmietnute extends Error {
    /** @param {string} kod */
    constructor(kod) {
        super('výrobca prístup odmietol');
        this.kod = kod;
    }
}

/** @param {string} url @param {typeof fetch} fetchImpl */
async function getJson(url, fetchImpl) {
    const res = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT.appMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res.json();
}

/** @param {unknown} pv */
const validPv = (pv) => (pv && validatePv(pv).length === 0 ? /** @type {import('../shared/kiosk.js').PvData} */ (pv) : null);

/**
 * POST na Workera s textom v tele - taká požiadavka nepotrebuje predbežnú CORS kontrolu a prístup
 * sa nedostane do adresy, ktorá končí v logoch.
 * @param {string} url @param {string} body @param {typeof fetch} fetchImpl
 */
function postWorker(url, body, fetchImpl) {
    return fetchImpl(url, { method: 'POST', body, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT.appMs) });
}

/**
 * Živé meranie z pripojeného meniča. Telo je zapečatený prístup (alebo holý odkaz na kiosk).
 * @param {import('../shared/zdroje.js').Zdroj} zdroj @param {typeof fetch} fetchImpl
 */
async function loadPv(zdroj, fetchImpl) {
    const res = await postWorker(WORKER_PV_URL, zdroj.pecat, fetchImpl);
    if (res.status === 400) throw new Odmietnute(kodOf(await res.json().catch(() => null)));
    if (!res.ok) throw new Error(`HTTP ${res.status} meranie`);
    const body = await res.json();
    const pv = validPv(body.pv);
    if (!pv) throw new Error('Meranie neprišlo v platnom tvare');
    return { pv, pecat: typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null, bojler: bojlerInfoZ(body.bojler) };
}

/**
 * Pečať do skriptu zásuvky s bojlerom (Worker `/bojler-pecat`), alebo null, keď ju Worker nevydá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl] @returns {Promise<string | null>}
 */
export async function bojlerPecat(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_PECAT_URL, pecat, fetchImpl);
        const body = res.ok ? await res.json() : null;
        return body && typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null;
    } catch {
        return null;
    }
}

/**
 * História elektrárne od Workera (`/historia`): dni po hodinách aj s dneškom do poslednej uzavretej hodiny, alebo null,
 * keď to nevyšlo. Na večerný prepis auta zo slnka (web/auto-den.js).
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<import('../shared/historia.js').DenHistorie[] | null>}
 */
export async function historiaZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_HISTORIA_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? parseHistoria(body.dni) : null;
    } catch {
        return null;
    }
}

/**
 * Model učenia Plánu dňa od Workera (`/ucenie`, docs/navrhy/ucenie-vo-workeri.html), ten istý pre všetky telefóny
 * domácnosti, alebo null, keď to nevyšlo. `telo`: snímky predpovede, pri prechode aj behy a od kedy sa učí, `odznova`.
 * @param {string} pecat zapečatený prístup tejto appky @param {Record<string, unknown>} telo @param {typeof fetch} [fetchImpl]
 * @returns {Promise<import('../shared/ucenie.js').Naucene | null>}
 */
export async function ucenieZWorkera(pecat, telo, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_UCENIE_URL, JSON.stringify({ ...telo, pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? nauceneZ(body.ucenie) : null;
    } catch {
        return null;
    }
}

/**
 * Spoločné behy „Už beží“ domácnosti (Worker `/bezi`, docs/navrhy/bezi-spolocne.html): pošle zmeny tohto telefónu
 * a vráti dnešné behy všetkých telefónov (nedôveryhodné, prečistí shared/bezi.js) so stavom zásuviek spotrebičov
 * (docs/navrhy/pracka-zasuvka.html; starší Worker ho nemá - prázdny) a počtami behov za 14 dní (`dni`, starší Worker
 * ich nemá - prázdne), alebo null, keď to nevyšlo.
 * @param {string} pecat zapečatený prístup tejto appky @param {string} d dnešok @param {import('../shared/bezi.js').Zmena[]} zmeny
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ bezi: unknown[], zasuvky: Record<string, import('../shared/zasuvka.js').ZasuvkaInfo>, dni: Record<string, number[]> } | null>}
 */
export async function spolocneBehy(pecat, d, zmeny, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BEZI_URL, JSON.stringify({ pecat, d, zmeny }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && Array.isArray(body.bezi)
            ? { bezi: body.bezi, zasuvky: zasuvkyZ(body.zasuvky), dni: pocetBehovZ(body.dni) }
            : null;
    } catch {
        return null;
    }
}

/**
 * Hranica teploty vody (Worker `/bojler-hranica`, docs/navrhy/bojler-hranica.html): °C alebo null - bez hranice. Vráti
 * stav bojlera s ňou (`bojler` null, keď sa zásuvka ešte neozvala), alebo null, keď sa uložiť nepodarilo.
 * @param {string} pecat zapečatený prístup tejto appky @param {number | null} hranica @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ bojler: import('../shared/bojler.js').BojlerInfo | null } | null>}
 */
export async function ulozHranicuBojlera(pecat, hranica, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_HRANICA_URL, JSON.stringify({ pecat, hranica }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

/**
 * Nastavenie teplej vody (Worker `/bojler-termin`, docs/navrhy/bojler-termin.html, docs/navrhy/bojler-m2.html): termín (minúta
 * dňa), objem (litre či null), režim a Pri slnku najviac. Vráti stav bojlera s nimi (`bojler` null, keď sa zásuvka ešte
 * neozvala), alebo null, keď sa uložiť nepodarilo.
 * @param {string} pecat zapečatený prístup tejto appky @param {import('../shared/nastavenie-bojler.js').TeplaVoda} t
 * @param {typeof fetch} [fetchImpl] @returns {Promise<{ bojler: import('../shared/bojler.js').BojlerInfo | null } | null>}
 */
export async function ulozTerminBojlera(pecat, t, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_TERMIN_URL, JSON.stringify({ pecat, ...t }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

/**
 * Vstupy dňa pre termín bojlera (Worker `/bojler-plan`, D2): čakaný prebytok a cena po štvrťhodinách. Vráti, či ich Worker
 * prijal; nikdy nehádže.
 * @param {string} pecat zapečatený prístup tejto appky @param {import('../shared/bojler-termin.js').Vstupy} vstupy
 * @param {typeof fetch} [fetchImpl]
 */
export async function posliPlanBojlera(pecat, vstupy, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_PLAN_URL, JSON.stringify({ pecat, ...vstupy }), fetchImpl);
        return res.ok;
    } catch {
        return false;
    }
}

/**
 * Režim bojlera (Worker `/bojler-rezim`): ručne alebo riadi appka. Vráti stav bojlera s novým režimom
 * (`bojler` null, keď sa zásuvka ešte neozvala), alebo null, keď sa uložiť nepodarilo.
 * @param {string} pecat zapečatený prístup tejto appky @param {boolean} rucne @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ bojler: import('../shared/bojler.js').BojlerInfo | null } | null>}
 */
export async function ulozRezimBojlera(pecat, rucne, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_REZIM_URL, JSON.stringify({ pecat, rucne }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

/**
 * Nabíjanie auta (Worker `/auto`, docs/navrhy/auto-nabija.html): `{ auto }` - stav a behy (null, kým Durable Object nič
 * nenameral), alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ auto: import('../shared/auto-nabija.js').AutoInfo | null } | null>}
 */
export async function stavAuta(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_AUTO_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'auto' in body ? { auto: autoInfoZ(body.auto) } : null;
    } catch {
        return null;
    }
}

/**
 * Klimatizácia Daikin (Worker `/klima-stav`, docs/navrhy/klima-daikin.html): `{ klima }` - posledné hlásenie s dnešnými
 * bodmi a zdrojmi hodín (null, kým sa skript na Shelly neozval), alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ klima: import('../shared/klima.js').KlimaStav | null } | null>}
 */
export async function stavKlimy(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_KLIMA_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'klima' in body ? { klima: klimaStavZ(body.klima) } : null;
    } catch {
        return null;
    }
}

/**
 * Vlastné zásuvky (Worker `/zasuvky`, docs/navrhy/spotrebice-vlastne.html): stav všetkých, s `akcia` najprv zmena zoznamu.
 * `chyba`, keď zmena neprešla (plný zoznam, meno už je, zásuvka nie je). Null, keď Worker neodpovie či odpoveď nesedí.
 * @param {string} pecat zapečatený prístup tejto appky @param {import('../shared/zasuvky.js').Akcia | null} akcia
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ zasuvky: import('../shared/zasuvky.js').ZasuvkaInfo[], chyba: 'meno' | 'plny' | 'nie' | null } | null>}
 */
export async function vlastneZasuvky(pecat, akcia, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_ZASUVKY_URL, JSON.stringify({ pecat, ...(akcia ? { akcia } : {}) }), fetchImpl);
        const body = res.ok || res.status === 409 ? await res.json() : null;
        const zasuvky = isObj(body) ? vlastneZ(body.zasuvky) : null;
        if (!zasuvky || !isObj(body)) return null;
        const chyba = res.status === 409 ? (['meno', 'plny', 'nie'].find((c) => c === body.chyba) ?? 'nie') : null;
        return { zasuvky, chyba: /** @type {'meno' | 'plny' | 'nie' | null} */ (chyba) };
    } catch {
        return null;
    }
}

/**
 * Svetlo Shelly (Worker `/svetlo-stav`, docs/navrhy/svetlo-shelly.html): `{ svetlo, adresa }` - stav žiarovky (null, kým sa
 * nepripojila) a adresa s kľúčom pre jej Outbound WebSocket, alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ svetlo: import('../shared/svetlo.js').SvetloStav | null, adresa: string } | null>}
 */
export async function svetloZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_SVETLO_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'svetlo' in body ? { svetlo: svetloZ(body.svetlo), adresa: textOf(body.adresa) } : null;
    } catch {
        return null;
    }
}

/**
 * Teplomer v izbe (Worker `/izba-stav`, docs/navrhy/teplomer-doma.html): `{ izba, adresa }` - posledné meranie s bodmi (null,
 * kým sa teplomer nepripojil) a adresa s kľúčom pre jeho Outbound WebSocket, alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ izba: import('../shared/izba.js').IzbaStav | null, adresa: string } | null>}
 */
export async function izbaZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_IZBA_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'izba' in body ? { izba: izbaStavZ(body.izba), adresa: textOf(body.adresa) } : null;
    } catch {
        return null;
    }
}

/**
 * Teplomer vonku (Worker `/vonku-stav`, docs/navrhy/teplomer-vonku.html): `{ vonku, kluc }` - posledné meranie s bodmi (null,
 * kým sa skript neozval) a kľúč do skriptu, alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ vonku: import('../shared/vonku.js').VonkuStav | null, kluc: string } | null>}
 */
export async function vonkuZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_VONKU_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'vonku' in body ? { vonku: vonkuStavZ(body.vonku), kluc: textOf(body.kluc) } : null;
    } catch {
        return null;
    }
}

/**
 * Zmena farby, bielej či jasu svetla (Worker `/svetlo`): `{ ok, svetlo }` - `ok` false, keď svetlo nesvieti či nie je
 * pripojené -, alebo null, keď Worker neodpovedal.
 * @param {string} pecat @param {import('../shared/svetlo.js').Prikaz} prikaz @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ ok: boolean, svetlo: import('../shared/svetlo.js').SvetloStav | null } | null>}
 */
export async function nastavSvetlo(pecat, prikaz, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_SVETLO_URL, JSON.stringify({ pecat, prikaz }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? { ok: body.ok === true, svetlo: svetloZ(body.svetlo) } : null;
    } catch {
        return null;
    }
}

/**
 * Posledné hlásenie zásuvky s bojlerom (Worker `/bojler-stav`) bez merania: `{ bojler }` (null, keď sa zásuvka ešte
 * neozvala), alebo null, keď ho Worker nedá.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ bojler: import('../shared/bojler.js').BojlerInfo | null } | null>}
 */
export async function stavBojlera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'bojler' in body ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

/**
 * Pečať do odkazu Zdieľať appku: ten istý prístup k meraniu, ale len na ZDIELANIE.platiDni dní.
 * Nikdy nehádže - keď ju Worker nevydá, je null a odkaz ide bez merania.
 * @param {string} pecat zapečatený prístup tejto appky @param {typeof fetch} [fetchImpl]
 * @returns {Promise<string | null>}
 */
export async function zdielajPecat(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_ZDIELAJ_URL, pecat, fetchImpl);
        const body = res.ok ? await res.json() : null;
        return body && typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null;
    } catch {
        return null;
    }
}

/**
 * Trasy autom z domu pre podnadpis „km autom“ (shared/trasy.js): poloha ide Workeru v tele,
 * zaokrúhlená. Nikdy nehádže - keď to nevyjde, null a plagát počíta s cestou okolo Zeme.
 * @param {import('../shared/config.js').Site} site @param {typeof fetch} [fetchImpl]
 * @returns {Promise<import('../shared/trasy.js').UlozeneTrasy | null>}
 */
export async function stiahniTrasy(site, fetchImpl = fetch) {
    const p = zaokruhli(site);
    try {
        const res = await postWorker(WORKER_TRASY_URL, JSON.stringify(p), fetchImpl);
        /** @type {unknown} */ const body = res.ok ? await res.json() : null;
        const trasy = parseZoznam(isObj(body) ? body.trasy : null);
        return trasy && { ...p, trasy };
    } catch {
        return null;
    }
}

/**
 * Pripojenie merania zo sprievodcu: údaje z formulára ide overiť Worker. Nikdy nehádže - vráti
 * nájdené elektrárne, alebo druh chyby, ktorý sprievodca ukáže.
 * Pri obnove prístupu ide aj stará pečať (`pecat`) - Worker z nej doplní, čo človek nezadáva znova.
 * @param {string} sposob id spôsobu (shared/zdroje.js) @param {Record<string, string>} udaje @param {typeof fetch} [fetchImpl]
 * @param {string} [pecat]
 * @returns {Promise<{ stanice: import('../shared/setup-flow.js').Stanica[] } | { chyba: 'udaje' | 'vyrobca' | 'server', kod?: string }>}
 */
export async function pripojZdroj(sposob, udaje, fetchImpl = fetch, pecat = '') {
    try {
        const res = await postWorker(WORKER_PRIPOJ_URL, JSON.stringify(pecat ? { sposob, udaje, pecat } : { sposob, udaje }), fetchImpl);
        /** @type {unknown} */ const body = await res.json().catch(() => null);
        const kod = kodOf(body);
        if (res.status === 400) return { chyba: 'udaje', kod };
        if (!res.ok) return { chyba: res.status === 502 ? 'vyrobca' : 'server', kod };
        return {
            stanice: objs(isObj(body) ? body.stanice : null).flatMap((x) =>
                typeof x.pecat === 'string' && isPecat(x.pecat)
                    ? [
                          {
                              nazov: textOf(x.nazov).slice(0, 80),
                              pecat: x.pecat,
                              pv: validPv(x.pv),
                              ...(isIso(x.platiDo) ? { platiDo: x.platiDo } : {}),
                          },
                      ]
                    : [],
            ),
        };
    } catch {
        return { chyba: 'server' };
    }
}

// Posledné stiahnuté počasie. Predpoveď sa z neho prepočítava pri každej obnove (mení sa „teraz“),
// nové sa sťahuje až po WEATHER_CACHE_MS alebo pre inú lokalitu. Pri výpadku ostáva staré. Odkladá
// sa aj v prehliadači, takže appka po otvorení nezačína od nuly; staršie než WEATHER_KEEP_MS sa
// nepoužije vôbec - ani pri výpadku by sa už nemalo tváriť ako predpoveď.
/** @type {import('../shared/schema.js').StoredWeather | null | undefined} undefined = z prehliadača ešte nečítané */
let weather;

/**
 * Počasie z tejto adresy, ak nie je staršie než WEATHER_KEEP_MS. Prvý raz ho vezme z prehliadača.
 * Záporný vek znamená, že sa hodiny telefónu posunuli dozadu - také sa nepoužije.
 * @param {string} url @param {Date} now
 */
function keptWeather(url, now) {
    if (weather === undefined) weather = loadStoredWeather();
    if (!weather || weather.url !== url) return null;
    const age = now.getTime() - weather.at;
    return age >= 0 && age < WEATHER_KEEP_MS ? weather : null;
}

/** @param {import('../shared/config.js').Site} site @param {Date} now @param {typeof fetch} fetchImpl */
async function loadWeather(site, now, fetchImpl) {
    const url = openMeteoUrl(site);
    const kept = keptWeather(url, now);
    if (kept && now.getTime() - kept.at < WEATHER_CACHE_MS) return kept.json;
    try {
        const json = await getJson(url, fetchImpl);
        weather = { url, at: now.getTime(), json };
        saveStoredWeather(weather);
        return json;
    } catch (err) {
        if (kept) return kept.json;
        throw err;
    }
}

/** Predpoveď z počasia; čokoľvek nečakané v dátach znamená „predpoveď nie je“. @param {any} json @param {Date} now @param {Pick<Settings, 'site' | 'plant'>} s */
function forecastFrom(json, now, s) {
    try {
        const f = buildForecast(json, now, s.site, s.plant);
        return validateForecast(f).length === 0 ? f : null;
    } catch {
        return null;
    }
}

/**
 * Dáta pre dané nastavenie. Nikdy nehádže - čo chýba, je null a appka to ukáže. Tarifa
 * dáta nemení (predpoveď ani meranie od nej nezávisia), preto ju netreba.
 * @param {Pick<Settings, 'site' | 'plant' | 'zdroj'>} settings @param {Date} now @param {typeof fetch} [fetchImpl] @returns {Promise<DataResult>}
 */
export async function loadData(settings, now, fetchImpl = fetch) {
    const [pvRes, weatherRes] = await Promise.allSettled([
        settings.zdroj ? loadPv(settings.zdroj, fetchImpl) : Promise.resolve(null),
        loadWeather(settings.site, now, fetchImpl),
    ]);
    const live = pvRes.status === 'fulfilled' ? pvRes.value : null;
    const forecast = weatherRes.status === 'fulfilled' ? forecastFrom(weatherRes.value, now, settings) : null;
    const odmietnute = pvRes.status === 'rejected' && pvRes.reason instanceof Odmietnute ? pvRes.reason.kod : null;
    return {
        pv: live && live.pv,
        pvFailed: pvRes.status === 'rejected',
        pecat: live && live.pecat,
        odmietnute,
        forecast,
        bojler: live && live.bojler,
    };
}

/**
 * Predpoveď z počasia, ktoré už appka má (aj odložené v prehliadači), bez siete. Appka ju ukáže
 * hneď po otvorení, kým loadData stiahne čerstvé dáta. null, keď pre lokalitu nič nemá alebo je
 * staršie než WEATHER_KEEP_MS.
 * @param {Pick<Settings, 'site' | 'plant'>} settings @param {Date} now
 * @returns {import('../shared/solar.js').Forecast | null}
 */
export function keptForecast(settings, now) {
    const kept = keptWeather(openMeteoUrl(settings.site), now);
    return kept ? forecastFrom(kept.json, now, settings) : null;
}

/**
 * Vyhľadanie lokality podľa názvu. Pri chybe siete hádže - formulár to ohlási.
 * @param {string} query @param {typeof fetch} [fetchImpl]
 */
export async function searchPlaces(query, fetchImpl = fetch) {
    return parseGeocode(await getJson(geocodeUrl(query), fetchImpl));
}
