import {
    ADRESA_SESSION_KEY,
    BEHY_HIST_STORAGE_KEY,
    BEZI_STORAGE_KEY,
    BEZI_CAKA_STORAGE_KEY,
    KONCE_STORAGE_KEY,
    AUTO_OZNAM_STORAGE_KEY,
    BOJLER_OZNAM_STORAGE_KEY,
    BOJLER_TERMIN_OZNAM_STORAGE_KEY,
    CENY_BUDIK_STORAGE_KEY,
    CENY_VIDENE_STORAGE_KEY,
    VETRANIE_OZNAM_STORAGE_KEY,
    ZASUVKA_OZNAM_STORAGE_KEY,
    DAYLOG_STORAGE_KEY,
    DOMA_STORAGE_KEY,
    DOMACNOST_STORAGE_KEY,
    TEPLOMER_STORAGE_KEY,
    KLIMA_STORAGE_KEY,
    IZBA_STORAGE_KEY,
    LOOK_STORAGE_KEY,
    MERANIE_STORAGE_KEY,
    ZARIADENIA_STORAGE_KEY,
    OLD_STORAGE_KEYS,
    OPRAVA_STORAGE_KEY,
    PRIPOJ_PAMAT_STORAGE_KEY,
    ODBER_STORAGE_KEY,
    ODBER_ZMENA_STORAGE_KEY,
    OZNAMENIA_STORAGE_KEY,
    PREDPOVED_HIST_STORAGE_KEY,
    PRISTUP_STORAGE_KEY,
    RADAR_MODEL_STORAGE_KEY,
    RADAR_STORAGE_KEY,
    RANNA_TRIEDA_STORAGE_KEY,
    AUTO_DEN_STORAGE_KEY,
    SETTINGS_STORAGE_KEY,
    SITE_STORAGE_KEY,
    STORAGE_KEYS,
    SUCTY_STORAGE_KEY,
    TRASY_STORAGE_KEY,
    UCENIE_OD_STORAGE_KEY,
    UCENIE_WORKER_STORAGE_KEY,
    VYMAZANE_STORAGE_KEY,
    WEATHER_STORAGE_KEY,
} from '../shared/config.js';
import { rychlostZ } from '../shared/prehravanie.js';
import { autoDenZ } from '../shared/auto-slnko.js';
import { parseBezi, parseCaka, parseKonce } from '../shared/bezi.js';
import { parseDayLog } from '../shared/daylog.js';
import { parsePredpovedHist, pridajBehy, snimkaPredpovede } from '../shared/historia.js';
import { nauceneZ, staraKlima } from '../shared/ucenie.js';
import { DATE_RE, isObj } from '../shared/valid.js';
import { domaPoskodena, domaToStored, domaZOznameni, parseDoma } from '../shared/doma.js';
import { teplomerZ } from '../shared/nastavenie-bojler.js';
import { klimaNastZ } from '../shared/nastavenie-klima.js';
import { pohodlieZ } from '../shared/izba.js';
import { parseRanna } from '../shared/den-trieda.js';
import { odberZmenaZ } from '../shared/oznam-stav.js';
import { parseOznamenia } from '../shared/oznamenia.js';
import { parseUlozenyModel } from '../shared/radar-data.js';
import { parseOdmietnutie } from '../shared/pristup.js';
import { pamatZ, parseRytmus } from '../shared/zdroje.js';
import { zladeneZ } from '../shared/domacnost.js';
import { parseStoredWeather } from '../shared/schema.js';
import { parseSucty } from '../shared/sucty.js';
import { parseTrasy } from '../shared/trasy.js';
import { castiNahrad, nahradyZ, opravNastavenie } from '../shared/oprava.js';
import { checkSettings, DEFAULT_LOOK, lookToStored, parseLook, parseStoredSettings, parseStoredSite, toUser } from '../shared/settings.js';

function read(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function write(key, value) {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function loadRadar() {
    try {
        const o = JSON.parse(read(RADAR_STORAGE_KEY) ?? '{}');
        return { radarOblaky: o?.oblaky !== false, rychlost: rychlostZ(o?.rychlost) };
    } catch {
        return { radarOblaky: true, rychlost: 1 };
    }
}

export function loadRadarModel(nowMs, kluc) {
    try {
        return parseUlozenyModel(JSON.parse(read(RADAR_MODEL_STORAGE_KEY) ?? 'null'), nowMs, kluc);
    } catch {
        return null;
    }
}

export function saveRadarModel(at, kluc, model) {
    write(RADAR_MODEL_STORAGE_KEY, JSON.stringify({ at, kluc, model }));
}

export function saveRadar(oblaky, rychlost) {
    write(RADAR_STORAGE_KEY, JSON.stringify({ oblaky, rychlost }));
}

export function loadVlastnaAdresa() {
    try {
        return sessionStorage.getItem(ADRESA_SESSION_KEY);
    } catch {
        return null;
    }
}

export function saveVlastnaAdresa(adresa) {
    try {
        sessionStorage.setItem(ADRESA_SESSION_KEY, adresa);
    } catch {
    }
}

function readJson(key, parse, fallback) {
    const raw = read(key);
    if (!raw) return fallback;
    try {
        return parse(JSON.parse(raw));
    } catch {
        return fallback;
    }
}

export function loadSettings() {
    return readJson(SETTINGS_STORAGE_KEY, parseStoredSettings, null);
}

export function nacitajNastavenie() {
    const predtym = readJson(OPRAVA_STORAGE_KEY, nahradyZ, {});
    const o = readJson(SETTINGS_STORAGE_KEY, (raw) => opravNastavenie(raw, predtym), null);
    if (!o) return { saved: null, zachranene: null, nahrady: {} };
    const { site, nahrady, ...zvysok } = o;
    const doma = read(DOMA_STORAGE_KEY);
    if (domaPoskodena(doma)) nahrady.doma = doma;
    if (!site) return { saved: null, zachranene: zvysok, nahrady };
    const saved = { site, ...zvysok };
    if (castiNahrad(nahrady).length) {
        if (saveNahrady(nahrady)) saveSettings(saved);
    } else if (castiNahrad(predtym).length && saveSettings(saved)) saveNahrady({});
    return { saved, zachranene: null, nahrady };
}

export function saveNahrady(nahrady) {
    if (castiNahrad(nahrady).length) return write(OPRAVA_STORAGE_KEY, JSON.stringify(nahrady));
    try {
        localStorage.removeItem(OPRAVA_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}

export function loadSite() {
    return readJson(SITE_STORAGE_KEY, parseStoredSite, null);
}

export function saveSite(site) {
    return write(SITE_STORAGE_KEY, JSON.stringify(site));
}

export function saveSettings(settings) {
    if (checkSettings(settings).errors.length) return false;
    return write(SETTINGS_STORAGE_KEY, JSON.stringify(toUser(settings)));
}

export function loadDayLog() {
    return readJson(DAYLOG_STORAGE_KEY, parseDayLog, {});
}

export function saveDayLog(log) {
    return write(DAYLOG_STORAGE_KEY, JSON.stringify(log));
}

export function clearStored() {
    removeAll(STORAGE_KEYS);
    write(VYMAZANE_STORAGE_KEY, '1');
}

export function loadVymazane() {
    return read(VYMAZANE_STORAGE_KEY) !== null;
}

export function dropOldStored() {
    removeAll(OLD_STORAGE_KEYS);
}

function removeAll(keys) {
    for (const key of keys) {
        try {
            localStorage.removeItem(key);
        } catch {
        }
    }
}

export function loadLook() {
    return readJson(LOOK_STORAGE_KEY, parseLook, DEFAULT_LOOK);
}

export function saveLook(zmena) {
    return write(LOOK_STORAGE_KEY, JSON.stringify(lookToStored({ ...loadLook(), ...zmena })));
}

export function loadOdmietnutie() {
    return readJson(PRISTUP_STORAGE_KEY, parseOdmietnutie, null);
}

export function saveOdmietnutie(o) {
    if (o) return write(PRISTUP_STORAGE_KEY, JSON.stringify(o));
    try {
        localStorage.removeItem(PRISTUP_STORAGE_KEY);
        return true;
    } catch {
        return false;
    }
}

export function loadZariadenia() {
    return readJson(ZARIADENIA_STORAGE_KEY, (z) => z, null);
}

export function saveZariadenia(z) {
    return write(ZARIADENIA_STORAGE_KEY, JSON.stringify(z));
}

export function loadRytmus() {
    return readJson(MERANIE_STORAGE_KEY, parseRytmus, null);
}

export function saveRytmus(r) {
    return write(MERANIE_STORAGE_KEY, JSON.stringify(r));
}

export function loadSucty() {
    return readJson(SUCTY_STORAGE_KEY, parseSucty, null);
}

export function saveSucty(s) {
    return write(SUCTY_STORAGE_KEY, JSON.stringify(s));
}

export function loadStoredWeather() {
    return readJson(WEATHER_STORAGE_KEY, parseStoredWeather, null);
}

export function saveStoredWeather(weather) {
    return write(WEATHER_STORAGE_KEY, JSON.stringify(weather));
}

export function loadTrasy() {
    return readJson(TRASY_STORAGE_KEY, parseTrasy, null);
}

export function saveTrasy(t) {
    return write(TRASY_STORAGE_KEY, JSON.stringify(t));
}

export function loadRanna() {
    return readJson(RANNA_TRIEDA_STORAGE_KEY, parseRanna, null);
}

export function saveRanna(r) {
    return write(RANNA_TRIEDA_STORAGE_KEY, JSON.stringify(r));
}

export function loadAutoDen() {
    return readJson(AUTO_DEN_STORAGE_KEY, autoDenZ, null);
}

export function saveAutoDen(a) {
    return write(AUTO_DEN_STORAGE_KEY, JSON.stringify(a));
}

export function loadOznamenia() {
    return parseOznamenia(read(OZNAMENIA_STORAGE_KEY));
}

export function saveOznamenia(o) {
    return write(OZNAMENIA_STORAGE_KEY, JSON.stringify(o));
}

export const loadOdberZmena = () => readJson(ODBER_ZMENA_STORAGE_KEY, odberZmenaZ, null);
export const saveOdberZmena = (z) => (z ? write(ODBER_ZMENA_STORAGE_KEY, JSON.stringify(z)) : removeAll([ODBER_ZMENA_STORAGE_KEY]));

export function loadOdberAt() {
    const at = Number(read(ODBER_STORAGE_KEY));
    return Number.isFinite(at) ? at : 0;
}

export function saveOdberAt(at) {
    return write(ODBER_STORAGE_KEY, String(at));
}

export function loadDoma() {
    const raw = read(DOMA_STORAGE_KEY);
    if (raw !== null) return parseDoma(raw, !!loadKlimaNast().ip);
    const stare = domaZOznameni(read(OZNAMENIA_STORAGE_KEY));
    if (!stare) return parseDoma(null);
    saveDoma(stare);
    return stare;
}

export function saveDoma(devices) {
    return write(DOMA_STORAGE_KEY, JSON.stringify(domaToStored(devices)));
}

export function loadBezi() {
    return readJson(BEZI_STORAGE_KEY, parseBezi, []);
}

export function saveBezi(list, today) {
    const hist = readJson(BEHY_HIST_STORAGE_KEY, parseBezi,  ([]));
    write(BEHY_HIST_STORAGE_KEY, JSON.stringify(pridajBehy(hist, list, today)));
    return write(BEZI_STORAGE_KEY, JSON.stringify(list));
}

export function loadBeziCaka() {
    return readJson(BEZI_CAKA_STORAGE_KEY, parseCaka, []);
}

export function saveBeziCaka(caka) {
    return write(BEZI_CAKA_STORAGE_KEY, JSON.stringify(caka));
}

export function loadKonce() {
    return readJson(KONCE_STORAGE_KEY, parseKonce, []);
}

export function saveKonce(konce) {
    return write(KONCE_STORAGE_KEY, JSON.stringify(konce));
}

export function loadUcenie() {
    const od = read(UCENIE_OD_STORAGE_KEY);
    return {
        snimky: readJson(PREDPOVED_HIST_STORAGE_KEY, parsePredpovedHist, []),
        behy: readJson(BEHY_HIST_STORAGE_KEY, parseBezi, []),
        od: od && DATE_RE.test(od) ? od : null,
    };
}

export function loadUcenieWorkera() {
    return readJson(
        UCENIE_WORKER_STORAGE_KEY,
        ( x) =>
            x && typeof x.d === 'string' && typeof x.z === 'string'
                ? {
                      d: x.d,
                      z: x.z,
                      s: x.s === true,
                      n: x.n === true,
                      o: x.o === true,
                      k: staraKlima(x.model),
                      t: Number.isFinite(x.t) ? x.t : 0,
                      model: nauceneZ(x.model),
                  }
                : null,
        null,
    );
}

export function saveUcenieWorkera(u) {
    return write(UCENIE_WORKER_STORAGE_KEY, JSON.stringify(u));
}

export function saveUcenieOd(d) {
    return write(UCENIE_OD_STORAGE_KEY, d);
}

export function zapisSnimkuPredpovede(forecast, date, nowMin) {
    const hist = readJson(
        PREDPOVED_HIST_STORAGE_KEY,
        parsePredpovedHist,
         ([]),
    );
    const nova = snimkaPredpovede(hist, forecast, date, nowMin);
    if (nova !== hist) write(PREDPOVED_HIST_STORAGE_KEY, JSON.stringify(nova));
}

export function loadAutoOznam() {
    return readJson(
        AUTO_OZNAM_STORAGE_KEY,
        (v) => (isObj(v) && typeof v.z === 'boolean' && typeof v.k === 'boolean' ? { z: v.z, k: v.k } : { z: false, k: false }),
        { z: false, k: false },
    );
}

export function saveAutoOznam(o) {
    return write(AUTO_OZNAM_STORAGE_KEY, JSON.stringify({ z: o.z, k: o.k }));
}

export const loadCenyVidene = () => read(CENY_VIDENE_STORAGE_KEY) ?? '';
export const saveCenyVidene = (kluc) => write(CENY_VIDENE_STORAGE_KEY, kluc);
export const loadCenyBudik = () => read(CENY_BUDIK_STORAGE_KEY) ?? '';
export const saveCenyBudik = (podpis) => write(CENY_BUDIK_STORAGE_KEY, podpis);

export function loadBojlerOznam() {
    return readJson(BOJLER_OZNAM_STORAGE_KEY, (v) => v === true, false);
}

export function saveBojlerOznam(on) {
    return write(BOJLER_OZNAM_STORAGE_KEY, JSON.stringify(on));
}

export function loadBojlerTerminOznam() {
    return readJson(BOJLER_TERMIN_OZNAM_STORAGE_KEY, (v) => v === true, false);
}

export function saveBojlerTerminOznam(on) {
    return write(BOJLER_TERMIN_OZNAM_STORAGE_KEY, JSON.stringify(on));
}

export const loadVetranieOznam = () => readJson(VETRANIE_OZNAM_STORAGE_KEY, (v) => v === true, false);
export const saveVetranieOznam = (on) => write(VETRANIE_OZNAM_STORAGE_KEY, JSON.stringify(on));

export function loadZasuvkaOznam() {
    return readJson(ZASUVKA_OZNAM_STORAGE_KEY, (v) => v === true, false);
}

export function saveZasuvkaOznam(on) {
    return write(ZASUVKA_OZNAM_STORAGE_KEY, JSON.stringify(on));
}

export function loadTeplomer() {
    return readJson(TEPLOMER_STORAGE_KEY, teplomerZ, teplomerZ(null));
}

export function saveTeplomer(t) {
    return write(TEPLOMER_STORAGE_KEY, JSON.stringify(t));
}

export function loadPripojPamat() {
    return readJson(PRIPOJ_PAMAT_STORAGE_KEY, pamatZ, {});
}

export function savePripojPamat(pamat) {
    return write(PRIPOJ_PAMAT_STORAGE_KEY, JSON.stringify(pamat));
}

export function loadKlimaNast() {
    return readJson(KLIMA_STORAGE_KEY, klimaNastZ, klimaNastZ(null));
}

export function saveKlimaNast(k) {
    return write(KLIMA_STORAGE_KEY, JSON.stringify(k));
}

export function loadZladene(z) {
    return readJson(DOMACNOST_STORAGE_KEY, (raw) => zladeneZ(raw, z), null);
}

export function saveZladene(zladene) {
    return write(DOMACNOST_STORAGE_KEY, JSON.stringify(zladene));
}

export function loadIzbaPohodlie() {
    return readJson(IZBA_STORAGE_KEY, pohodlieZ, pohodlieZ(null));
}

export function saveIzbaPohodlie(p) {
    return write(IZBA_STORAGE_KEY, JSON.stringify(p));
}
