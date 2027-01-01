import { spolocneZ } from '../shared/domacnost.js';
import {
    geocodeUrl,
    openMeteoUrl,
    TIMEOUT,
    WEATHER_CACHE_MS,
    WEATHER_KEEP_MS,
    WORKER_AUTO_URL,
    WORKER_KLIMA_RIADENIE_URL,
    WORKER_KLIMA_STAV_URL,
    WORKER_VETRANIE_URL,
    WORKER_BEZI_URL,
    WORKER_BOJLER_PECAT_URL,
    WORKER_ODHLAS_URL,
    WORKER_BOJLER_REZIM_URL,
    WORKER_BOJLER_HRANICA_URL,
    WORKER_BOJLER_PLAN_URL,
    WORKER_BOJLER_TERMIN_URL,
    WORKER_BOJLER_STAV_URL,
    WORKER_HISTORIA_URL,
    WORKER_PRIPOJ_URL,
    WORKER_PV_URL,
    WORKER_SVETLO_STAV_URL,
    WORKER_IZBA_PARUJ_URL,
    WORKER_IZBA_STAV_URL,
    WORKER_VONKU_STAV_URL,
    WORKER_SVETLO_URL,
    WORKER_TRASY_URL,
    WORKER_UCENIE_URL,
    WORKER_ZDIELAJ_URL,
    WORKER_DOMACNOST_URL,
    WORKER_ZASUVKY_URL,
} from '../shared/config.js';
import { skriptyZ } from '../shared/odhlasenie.js';
import { autoInfoZ } from '../shared/auto-nabija.js';
import { klimaStavZ } from '../shared/klima.js';
import { skuskaZ } from '../shared/klima-riadenie.js';
import { svetloZ } from '../shared/svetlo.js';
import { izbaStavZ } from '../shared/izba.js';
import { vonkuStavZ } from '../shared/vonku.js';
import { pocetBehovZ } from '../shared/bezi.js';
import { ineZ } from '../shared/ine-shelly.js';
import { zasuvkyZ } from '../shared/zasuvka.js';
import { vlastneZ } from '../shared/zasuvky.js';
import { bojlerInfoZ } from '../shared/bojler.js';
import { nauceneZ, parseHistoria } from '../shared/ucenie.js';
import { validateForecast, validatePv } from '../shared/schema.js';
import { parseGeocode } from '../shared/settings.js';
import { buildForecast } from '../shared/solar.js';
import { parseZoznam, zaokruhli } from '../shared/trasy.js';
import { isObj, objs, textOf } from '../shared/valid.js';
import { SERVER_ZACIATOK } from '../shared/ticho.js';
import { vetranieZ } from '../shared/vetranie.js';
import { isIso, isPecat } from '../shared/zdroje.js';
import { loadStoredWeather, saveStoredWeather } from './storage.js';

const kodOf = (body) => (isObj(body) && typeof body.kod === 'string' && /^[a-z]+(:[A-Za-z0-9 ]{1,20})?$/.test(body.kod) ? body.kod : '');

class Odmietnute extends Error {
    constructor(kod) {
        super('výrobca prístup odmietol');
        this.kod = kod;
    }
}

async function getJson(url, fetchImpl) {
    const res = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT.appMs) });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return res.json();
}

const validPv = (pv) => (pv && validatePv(pv).length === 0 ?  (pv) : null);

const spojenie = { ...SERVER_ZACIATOK };

export const spojenieServera = () => ({ ...spojenie });

export async function maInternet(fetchImpl = fetch) {
    try {
        await fetchImpl('./verzia.json', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT.appMs) });
        return true;
    } catch {
        return false;
    }
}

function zapisOdpoved(res) {
    if (!res.ok && res.status !== 502 && res.status >= 500) {
        spojenie.zle = Date.now();
        return;
    }
    spojenie.zije = Date.now();
    if (res.ok) spojenie.at = spojenie.zije;
}

async function postWorker(url, body, fetchImpl) {
    const dovod = ( d) => console.warn(`server: ${new URL(url).pathname} ${d}`);
    try {
        const res = await fetchImpl(url, { method: 'POST', body, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT.appMs) });
        zapisOdpoved(res);
        if (!res.ok) dovod(res.status);
        return res;
    } catch (err) {
        spojenie.zle = Date.now();
        dovod(err instanceof Error ? err.name : typeof err);
        throw err;
    }
}

async function loadPv(zdroj, fetchImpl) {
    const res = await postWorker(WORKER_PV_URL, zdroj.pecat, fetchImpl);
    if (res.status === 400) throw new Odmietnute(kodOf(await res.json().catch(() => null)));
    if (!res.ok) throw new Error(`HTTP ${res.status} meranie`);
    const body = await res.json();
    const pv = validPv(body.pv);
    if (!pv) throw new Error('Meranie neprišlo v platnom tvare');
    const pecat = typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null;
    return { pv, pecat, bojler: bojlerInfoZ(body.bojler), citanie: body.citanie === true };
}

export async function klucSkriptu(pecat, na, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_PECAT_URL, JSON.stringify({ pecat, na }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return body && typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null;
    } catch {
        return null;
    }
}

export async function historiaZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_HISTORIA_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? parseHistoria(body.dni) : null;
    } catch {
        return null;
    }
}

export async function ucenieZWorkera(pecat, telo, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_UCENIE_URL, JSON.stringify({ ...telo, pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? nauceneZ(body.ucenie) : null;
    } catch {
        return null;
    }
}

export async function spolocneBehy(pecat, d, zmeny, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BEZI_URL, JSON.stringify({ pecat, d, zmeny }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && Array.isArray(body.bezi)
            ? { bezi: body.bezi, zasuvky: zasuvkyZ(body.zasuvky), dni: pocetBehovZ(body.dni), ine: ineZ(body.ine, Date.now()) }
            : null;
    } catch {
        return null;
    }
}

export async function ulozHranicuBojlera(pecat, hranica, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_HRANICA_URL, JSON.stringify({ pecat, hranica }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

export async function ulozTerminBojlera(pecat, t, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_TERMIN_URL, JSON.stringify({ pecat, ...t }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

export async function posliPlanBojlera(pecat, vstupy, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_PLAN_URL, JSON.stringify({ pecat, ...vstupy }), fetchImpl);
        return res.ok;
    } catch {
        return false;
    }
}

export async function ulozRezimBojlera(pecat, rucne, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_REZIM_URL, JSON.stringify({ pecat, rucne }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && body.ok === true ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

export async function stavAuta(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_AUTO_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'auto' in body ? { auto: autoInfoZ(body.auto) } : null;
    } catch {
        return null;
    }
}

export async function ulozRiadenieKlimy(pecat, telo, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_KLIMA_RIADENIE_URL, JSON.stringify({ pecat, ...telo }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? { riadenie: skuskaZ(body.riadenie) } : null;
    } catch {
        return null;
    }
}

export async function akciaVetrania(pecat, akcia, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_VETRANIE_URL, JSON.stringify({ pecat, ...akcia }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? vetranieZ(body.vetranie) : null;
    } catch {
        return null;
    }
}

export async function stavKlimy(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_KLIMA_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'klima' in body ? { klima: klimaStavZ(body.klima) } : null;
    } catch {
        return null;
    }
}

export async function vlastneZasuvky(pecat, akcia, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_ZASUVKY_URL, JSON.stringify({ pecat, ...(akcia ? { akcia } : {}) }), fetchImpl);
        const body = res.ok || res.status === 409 ? await res.json() : null;
        const zasuvky = isObj(body) ? vlastneZ(body.zasuvky) : null;
        if (!zasuvky || !isObj(body)) return null;
        const chyba = res.status === 409 ? (['meno', 'plny', 'nie'].find((c) => c === body.chyba) ?? 'nie') : null;
        return { zasuvky, chyba:  (chyba) };
    } catch {
        return null;
    }
}

export async function svetloZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_SVETLO_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'svetlo' in body ? { svetlo: svetloZ(body.svetlo), adresa: textOf(body.adresa) } : null;
    } catch {
        return null;
    }
}

export async function izbaZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_IZBA_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'izba' in body ? { izba: izbaStavZ(body.izba), adresa: textOf(body.adresa) } : null;
    } catch {
        return null;
    }
}

export async function parujIzbuVoWorkeri(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_IZBA_PARUJ_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? vonkuStavZ(body.vonku) : null;
    } catch {
        return null;
    }
}

export async function vonkuZWorkera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_VONKU_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'vonku' in body ? { vonku: vonkuStavZ(body.vonku), kluc: textOf(body.kluc) } : null;
    } catch {
        return null;
    }
}

export async function nastavSvetlo(pecat, prikaz, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_SVETLO_URL, JSON.stringify({ pecat, prikaz }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) ? { ok: body.ok === true, svetlo: svetloZ(body.svetlo) } : null;
    } catch {
        return null;
    }
}

export async function stavBojlera(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_BOJLER_STAV_URL, JSON.stringify({ pecat }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        return isObj(body) && 'bojler' in body ? { bojler: bojlerInfoZ(body.bojler) } : null;
    } catch {
        return null;
    }
}

export async function odhlas(telo, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_ODHLAS_URL, JSON.stringify(telo), fetchImpl);
        const body = await res.json();
        if (!res.ok) return { chyba: kodOf(body), status: res.status };
        const pecat = typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : '';
        return telo.heslo !== undefined && !pecat ? { chyba: '', status: 0 } : { skripty: skriptyZ(body.skripty), pecat };
    } catch {
        return { chyba: '', status: 0 };
    }
}

export async function domacnostZWorkera(pecat, zmena, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_DOMACNOST_URL, JSON.stringify({ pecat, ...(zmena ? { zmena } : {}) }), fetchImpl);
        const body = res.ok ? await res.json() : null;
        if (!isObj(body)) return null;
        const nastavenie = spolocneZ(body.nastavenie);
        return body.nastavenie && !nastavenie ? null : { nastavenie };
    } catch {
        return null;
    }
}

export async function zdielajPecat(pecat, fetchImpl = fetch) {
    try {
        const res = await postWorker(WORKER_ZDIELAJ_URL, pecat, fetchImpl);
        const body = res.ok ? await res.json() : null;
        return body && typeof body.pecat === 'string' && isPecat(body.pecat) ? body.pecat : null;
    } catch {
        return null;
    }
}

export async function stiahniTrasy(site, fetchImpl = fetch) {
    const p = zaokruhli(site);
    try {
        const res = await postWorker(WORKER_TRASY_URL, JSON.stringify(p), fetchImpl);
         const body = res.ok ? await res.json() : null;
        const trasy = parseZoznam(isObj(body) ? body.trasy : null);
        return trasy && { ...p, trasy };
    } catch {
        return null;
    }
}

export async function pripojZdroj(sposob, udaje, fetchImpl = fetch, pecat = '') {
    try {
        const res = await postWorker(WORKER_PRIPOJ_URL, JSON.stringify(pecat ? { sposob, udaje, pecat } : { sposob, udaje }), fetchImpl);
         const body = await res.json().catch(() => null);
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

let weather;

function keptWeather(url, now) {
    if (weather === undefined) weather = loadStoredWeather();
    if (!weather || weather.url !== url) return null;
    const age = now.getTime() - weather.at;
    return age >= 0 && age < WEATHER_KEEP_MS ? weather : null;
}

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

function forecastFrom(json, now, s) {
    try {
        const f = buildForecast(json, now, s.site, s.plant);
        return validateForecast(f).length === 0 ? f : null;
    } catch {
        return null;
    }
}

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
        citanie: live?.citanie ?? false,
    };
}

export function keptForecast(settings, now) {
    const kept = keptWeather(openMeteoUrl(settings.site), now);
    return kept ? forecastFrom(kept.json, now, settings) : null;
}

export async function searchPlaces(query, fetchImpl = fetch) {
    return parseGeocode(await getJson(geocodeUrl(query), fetchImpl));
}
