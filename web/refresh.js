import { OZNAMENIA, REFRESH, STALE_PV_MS } from '../shared/config.js';
import { checkTariff } from '../shared/tariff.js';
import { recordDay } from '../shared/daylog.js';
import { denFaza, denTrieda, recordRanna } from '../shared/den-trieda.js';
import { minutesToTimeStr } from '../shared/format.js';
import { neplati, odmietnute, znovaDue } from '../shared/pristup.js';
import { localDateKey, localMinutes } from '../shared/solar.js';
import { doplnSucty, suctyZdroj } from '../shared/sucty.js';
import { odberSaZmenil, sOdberom } from '../shared/tarifa-ceny.js';
import { bojlerRiadeny } from '../shared/teraz-bojler.js';
import { dalsiRytmus, lenPozera, pvDue, rytmusOf, rytmusSBojlerom } from '../shared/zdroje.js';
import { keptForecast, loadData, stavBojlera } from './data.js';
import {
    loadOdmietnutie,
    loadRytmus,
    loadSettings,
    loadSucty,
    saveDayLog,
    zapisSnimkuPredpovede,
    saveRanna,
    saveOdmietnutie,
    saveRytmus,
    saveSettings,
    saveSucty,
} from './storage.js';
import { obnovAutoDen } from './auto-den.js';
import { posliVstupyBojlera } from './bojler-plan.js';
import { obnovUcenie } from './ucenie.js';
import { zladDomacnost } from './domacnost.js';
import { zladBehy } from './bezi-spolocne.js';
import { zladKonce } from './koniec.js';
import { obnovAuto } from './auto-nabija.js';
import { obnovKlimu } from './klima.js';
import { posliPredpovedKlime } from './klima-riadenie.js';
import { obnovZasuvky } from './zasuvky.js';
import { obnovSvetlo } from './svetlo.js';
import { obnovIzbu } from './izba.js';
import { obnovRadarTeraz } from './radar-teraz.js';
import { obnovVonku } from './vonku.js';
import { obnovZapamatane, zapisSpojenie } from './zariadenia.js';

export function nextPv(prev, result, now) {
    if (result.pv || !result.pvFailed || !prev) return result.pv;
    return now.getTime() - Date.parse(prev.updatedAt) <= STALE_PV_MS ? prev : null;
}

function sSuctami(pv, zdroj, site) {
    if (!pv || !zdroj) return pv;
    const at = new Date(pv.updatedAt);
    const cas = minutesToTimeStr(localMinutes(at, site.timezone));
    const { pv: plne, sucty } = doplnSucty(loadSucty(), suctyZdroj(zdroj), pv, localDateKey(at, site.timezone), cas);
    if (sucty) saveSucty(sucty);
    return plne;
}

function novyDennik(log, pv, site) {
    if (!pv) return log;
    const at = new Date(pv.updatedAt);
    return recordDay(log, localDateKey(at, site.timezone), localMinutes(at, site.timezone), pv.dailyEnergyKwh);
}

export function newPecat(teraz, pecat, citanie = false) {
    if (!teraz.zdroj || teraz.known !== 'elektraren') return {};
    if (teraz.zdroj.pecat === pecat && (!citanie || lenPozera(teraz.zdroj))) return {};
    const zdroj = { ...teraz.zdroj, pecat, ...(citanie ? { citanie:  (true) } : {}) };
    saveSettings({ site: teraz.site, plant: teraz.plant, tariff: teraz.tariff, zdroj });
    return { zdroj };
}

function novyOdber(teraz, pv, due, now) {
    if (!due || !pv?.sietRok || !teraz.zdroj || teraz.known !== 'elektraren') return {};
    const tariff = sOdberom(teraz.tariff, pv.sietRok, teraz.zdroj.sposob, localDateKey(now, teraz.site.timezone));
    if (!odberSaZmenil(teraz.tariff, tariff) || checkTariff(tariff).errors.length) return {};
    saveSettings({ site: teraz.site, plant: teraz.plant, tariff, zdroj: teraz.zdroj });
    return { tariff };
}

function nextPristup(teraz, result, now, skus) {
    if (!teraz.zdroj) return {};
    if (result.odmietnute !== null) {
        const pristup = odmietnute(teraz.pristup, teraz.zdroj, now, result.odmietnute, skus);
        saveOdmietnutie(pristup);
        return { pristup };
    }
    if (!result.pv || !teraz.pristup) return {};
    saveOdmietnutie(null);
    return { pristup: null };
}

function nextMeranie(teraz, result, now, skus) {
    const pristup = nextPristup(teraz, result, now, skus);
    const zamietnute = !!pristup.pristup && neplati(pristup.pristup, teraz.zdroj);
    return { pv: zamietnute ? null : nextPv(teraz.pv, result, now), ...pristup };
}

function pvNow(s, zdroj, skus, lastAt) {
    if (!zdroj || skus) return true;
    const at = new Date();
    return znovaDue(s.pristup, zdroj, at, lastAt) ?? pvDue(zdroj, s.pv, at, lastAt);
}

function zUloziska(s) {
    const ulozeny = s.known === 'elektraren' && s.zdroj ? loadSettings()?.zdroj : null;
    const ten = ulozeny && s.zdroj && ulozeny.sposob === s.zdroj.sposob && ulozeny.nazov === s.zdroj.nazov;
    const zdroj = ten && ulozeny.pecat !== s.zdroj?.pecat ? { zdroj: ulozeny } : {};
    const odm = loadOdmietnutie();
    const pristup = odm && JSON.stringify(odm) !== JSON.stringify(s.pristup) ? { pristup: odm } : {};
    return { ...zdroj, ...pristup };
}

function bezDopytu(teraz, rytmus) {
    const ine = rytmus?.pv;
    if (!ine || neplati(teraz.pristup, teraz.zdroj)) return { pv: teraz.pv };
    const novsie = !teraz.pv || Date.parse(ine.updatedAt) > Date.parse(teraz.pv.updatedAt);
    if (!novsie) return { pv: teraz.pv, ...(teraz.bojler ? {} : { bojler: rytmus.bojler }) };
    return { pv: sSuctami(ine, teraz.zdroj, teraz.site), bojler: rytmus.bojler };
}

async function stiahni(s, settings, skus) {
    const { zdroj } = settings;
    const rytmus = rytmusOf(loadRytmus(), zdroj);
    const due = pvNow(s, zdroj, skus, rytmus?.at ?? 0);
    if (due && zdroj) saveRytmus(dalsiRytmus(rytmus, zdroj, new Date(), null));
    const [result, cerstvy] = await Promise.all([
        loadData({ ...settings, zdroj: due ? zdroj : null }, new Date()),
        due ? {} : cerstvyBojler(zdroj, s.bojler ?? rytmus?.bojler, new Date()),
    ]);
    if (due && zdroj && result.pv) saveRytmus(dalsiRytmus(rytmus, zdroj, new Date(), result.pv, result.bojler));
    return { due, rytmus, result, cerstvy };
}

async function cerstvyBojler(zdroj, bojler, now) {
    if (!zdroj || !bojlerRiadeny(bojler ?? null, now)) return {};
    const novy = (await stavBojlera(zdroj.pecat))?.bojler;
    if (!novy) return {};
    const rytmus = rytmusSBojlerom(loadRytmus(), zdroj, novy);
    if (rytmus) saveRytmus(rytmus);
    return { bojler: novy };
}

function obnovZariadenia(store) {
    void obnovSvetlo(store);
    void obnovIzbu(store);
    void obnovVonku(store);
    return {
        behy: zladBehy(store),
        auto: obnovAuto(store),
        klima: obnovKlimu(store),
        zasuvky: obnovZasuvky(store),
    };
}

export function createRefresh(store) {
    let bezi = null;
    const obnov = async ({ site, plant, zdroj }, skus) => {
        if (!store.get().forecast) {
            const forecast = keptForecast({ site, plant }, new Date());
            if (forecast) store.setState({ forecast });
        }
        obnovZapamatane(store);
        void obnovRadarTeraz(store);
        const zariadenia = obnovZariadenia(store);
        const stiahnute = await stiahni(store.get(), { site, plant, zdroj }, skus);
        const { due, rytmus, cerstvy } = stiahnute;
        const result = { ...stiahnute.result, pv: sSuctami(stiahnute.result.pv, zdroj, site) };
        const teraz = store.get();
        if (teraz.site !== site || teraz.plant !== plant || teraz.zdroj !== zdroj) return;
        const now = new Date();
        const meranie = due ? nextMeranie(teraz, result, now, skus) : bezDopytu(teraz, rytmus);
        const dayLog = novyDennik(teraz.dayLog, result.pv, site);
        if (dayLog !== teraz.dayLog) saveDayLog(dayLog);
        zapisSnimkuPredpovede(result.forecast, localDateKey(now, site.timezone), localMinutes(now, site.timezone));
        const pecat = teraz.zdroj ? newPecat(teraz, result.pecat ?? teraz.zdroj.pecat, result.citanie) : {};
        const odber = novyOdber({ ...teraz, ...pecat }, result.pv, due, now);
        const bojler = result.pv && due ? { bojler: result.bojler } : cerstvy;
        store.setState({
            forecast: result.forecast,
            loading: false,
            now,
            pokusAt: now.getTime(),
            dayLog,
            ...pecat,
            ...odber,
            ...meranie,
            ...bojler,
        });
        zapamatajRannu(store);
        void obnovUcenie(store).then(() => Promise.all([obnovAutoDen(store), posliVstupyBojlera(store)]));
        void zariadenia.behy.then(() => zladKonce( (store)));
        void zariadenia.klima.then(() => posliPredpovedKlime(store));
        void zapisSpojenie(store, Object.values(zariadenia));
        void zladDomacnost( (store), refresh);
    };
    const refresh = ({ skus = false } = {}) => {
        if (store.get().known === 'nic') return Promise.resolve();
        const prevzate = zUloziska(store.get());
        if (Object.keys(prevzate).length) store.setState(prevzate);
        const { site, plant, zdroj } = store.get();
        if (bezi && bezi.site === site && bezi.plant === plant && bezi.zdroj === zdroj) return bezi.promise;
        const promise = obnov({ site, plant, zdroj }, skus).finally(() => {
            if (bezi && bezi.promise === promise) bezi = null;
        });
        bezi = { site, plant, zdroj, promise };
        return promise;
    };
    return refresh;
}

function zapamatajRannu(store) {
    const s = store.get();
    if (!s.forecast) return;
    const devices = s.doma;
    const date = localDateKey(s.now, s.site.timezone);
    const ranna = recordRanna(s.ranna, { date, devices, cls: denTrieda(s, devices), faza: denFaza(s) });
    if (ranna === s.ranna) return;
    saveRanna(ranna);
    store.setState({ ranna });
}

export function startTicks(store, refresh) {
    setInterval(() => !document.hidden && store.setState({ now: new Date() }), REFRESH.clockMs);
    setInterval(() => !document.hidden && refresh(), REFRESH.dataMs);
    document.addEventListener('visibilitychange', () => !document.hidden && refresh());
    navigator.serviceWorker?.addEventListener(
        'message',
        (e) => [OZNAMENIA.bojler, OZNAMENIA.auto, OZNAMENIA.vetranie].includes(e.data) && !document.hidden && refresh(),
    );
}
