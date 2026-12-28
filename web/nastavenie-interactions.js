import {
    VOICES,
    WORKER_AUTO_MERANIE_URL,
    WORKER_BOJLER_URL,
    WORKER_KLIMA_URL,
    WORKER_VONKU_URL,
    WORKER_SPOTREBIC_URL,
    ZASUVKA,
} from '../shared/config.js';
import { posunHranicu } from '../shared/bojler-voda.js';
import { posunObjem, posunTermin } from '../shared/bojler-termin.js';
import { posunNajnizsiu, posunSlnko } from '../shared/bojler-m2.js';
import { sTerminom, terminObjem } from '../shared/nastavenie-bojler.js';
import { ADRESA_V_SIETI, adresaTeplomera, skriptBojlera } from '../shared/bojler-skript.js';
import { skriptKlimy } from '../shared/klima-skript.js';
import { skriptZasuvky } from '../shared/zasuvka-skript.js';
import { skriptAuta } from '../shared/auto-skript.js';
import { backAction, savedSettings } from '../shared/setup-flow.js';
import { sMeranim } from '../shared/settings.js';
import { neplati } from '../shared/pristup.js';
import { applySettings, initSetupWiring, runSetupAction } from './setup-wiring.js';
import { prepniSpotrebic } from '../shared/doma.js';
import { nsOkno } from '../shared/nastavenie-doma.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { initZasuvky } from './nastavenie-zasuvky.js';
import { zmenOznamAuta } from './auto-nabija.js';
import { zmenOznamBojlera } from './bojler-oznam.js';
import { zmenOznamZasuvky } from './zasuvka-oznam.js';
import { klucSkriptu, ulozHranicuBojlera, ulozTerminBojlera, zdielajPecat } from './data.js';
import { nastavOznamenia, vypniOznamenia } from './oznamenia.js';
import { initOdhlasenie } from './odhlasenie.js';
import { zacniOdznova } from './ucenie.js';
import { zmenCiel } from './klima-riadenie.js';
import { bezCasti } from '../shared/oprava.js';
import { clearStored, saveDoma, saveIzbaPohodlie, saveKlimaNast, saveLook, saveNahrady, saveTeplomer } from './storage.js';
import { zmenPohodlie } from '../shared/izba.js';
import { skriptVonku } from '../shared/vonku-skript.js';
import { obnovIzbu } from './izba.js';
import { obnovVonku, parujIzbu } from './vonku.js';
import { vypniOznamyVeci } from './doma-oznam.js';
import { zladDomacnost } from './domacnost.js';
import { stepBack } from './nav-back.js';
import { initSheet } from './sheet.js';
import { NS_FOLDS, panelChange } from './state.js';

export function initNastavenie(store, dom, refresh) {
    const app = {
        back: ( patch) => stepBack(store, patch),
        refresh,
        skip: () => panelChange(store.get().panel, '7dni'),
    };
    initSetupWiring(store, app, { ...dom, root: dom.setupRoot });
    document.addEventListener('keydown', (e) => {
        const s = store.get();
        if (e.key !== 'Escape' || e.defaultPrevented || s.panel !== 'nastavenie' || !s.setupStep) return;
        e.preventDefault();
        runSetupAction(store, app, backAction(s));
    });
    dom.importAccept.addEventListener('click', () => {
        const s = store.get();
        if (!s.incoming) return;
        const nove = s.known === 'elektraren' ? sMeranim(s.incoming, savedSettings(s), !neplati(s.pristup, s.zdroj)) : s.incoming;
        applySettings(store, nove, refresh, { incoming: null, ...(s.known === 'nic' ? { setupStep: null } : {}) });
    });
    dom.importDecline.addEventListener('click', () => store.setState({ incoming: null, linkError: null }));
    initFolds(store, dom);
    initDoma(store, dom);
    initBojler(store, dom);
    initUcenie(store, dom);
    initTermin(store, dom);
    initKlima(store, dom);
    initSvetlo(store, dom);
    initIzba(store, dom);
    initVonku(store, dom);
    initZasuvka(store, dom);
    initZasuvky(store, dom);
    initOkno(store, dom);
    initLook(store, dom);
    initOznam(store, dom);
    initAppSheets(store, dom, refresh);
    initOdhlasenie(store, dom);
}

function initFolds(store, dom) {
    for (const f of dom.nsFolds) {
        const key = NS_FOLDS.find((k) => k === f.key);
        if (!key) continue;
        f.head.addEventListener('click', () => {
            if (store.get().nsOpen === key) stepBack(store, { nsOpen: null });
            else store.setState({ nsOpen: key });
        });
    }
}

const APP = './';

function potvrdDoma(nahrady) {
    if (nahrady?.doma === undefined) return nahrady;
    const zvysok = bezCasti(nahrady, ['doma']);
    saveNahrady(zvysok);
    return zvysok;
}

function initDoma(store, dom) {
    dom.nsDoma.addEventListener('click', (e) => {
        const el = e.target instanceof Element ? e.target : null;
        const okno = el?.closest('[data-ns-okno]');
        const sheet = okno instanceof HTMLElement && nsOkno(okno.dataset.nsOkno);
        const nic =  ({ stav: 'nic', text: '', schranka: false });
        if (sheet) {
            const ui = { ...store.get().zasuvkyUi, chyba: null, pridana: null, zmaz: null };
            obnovTeplomer(store, sheet);
            return store.setState({
                appSheet: sheet,
                zasuvkyUi: ui,
                izbaParuje: 'nic',
                vonkuKopia: 'nic',
                vonkuText: '',
                ...(ZASUVKA.veci.includes(sheet) ? { zasuvkaSkript: nic } : {}),
            });
        }
        const btn = el?.closest('[data-device]');
        if (!(btn instanceof HTMLButtonElement) || btn.disabled || !btn.dataset.device) return;
        const id = btn.dataset.device;
        const doma = prepniSpotrebic(store.get().doma, id);
        saveDoma(doma);
        store.setState({ doma, nahrady: potvrdDoma(store.get().nahrady) });
        if (!doma.includes(id)) vypniOznamyVeci(store, id, doma);
    });
}

function initOkno(store, dom) {
    initSheet(dom.nsOkno, () => stepBack(store, { appSheet: klucOkna(store.get().appSheet) ? 'zasuvky' : null }));
    dom.nsOknoOznam.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-oznam]') : null;
        if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
        const s = store.get();
        const key = btn.dataset.oznam;
        if (key === 'bojler') zmenOznamBojlera(store, !s.bojlerOznam);
        else if (key === 'bojlerTermin') zmenOznamBojlera(store, !s.bojlerTerminOznam, 'termin');
        else if (key === 'zasuvka') zmenOznamZasuvky(store, !s.zasuvkaOznam);
        else if (key === 'z' || key === 'k') zmenOznamAuta(store, key, !(s.autoOznam ?? { z: false, k: false })[key]);
    });
}

function initTermin(store, dom) {
    const zmenTermin = async (zmena) => {
        const { zdroj, bojler, bojlerTermin } = store.get();
        if (!zdroj || !bojler || bojlerTermin === 'uklada') return;
        const pred = terminObjem(bojler);
        const nove = { ...pred, ...zmena(pred) };
        store.setState({ bojler: sTerminom(bojler, nove), bojlerTermin: 'uklada' });
        const r = await ulozTerminBojlera(zdroj.pecat, nove);
        const teraz = store.get().bojler;
        store.setState(
            r ? { bojler: r.bojler ?? teraz, bojlerTermin: null } : { bojler: teraz && sTerminom(teraz, pred), bojlerTermin: 'chyba' },
        );
    };
    const smer = (e, kluc) => {
        const btn = e.target instanceof Element ? e.target.closest(`[data-${kluc}]`) : null;
        return btn instanceof HTMLElement ? (btn.dataset[kluc] === '-1' ? -1 : 1) : null;
    };
    dom.nsTermin.addEventListener('click', (e) => {
        const rezim = e.target instanceof Element ? e.target.closest('[data-bojler-kedy]') : null;
        if (rezim instanceof HTMLElement) {
            void zmenTermin(() => ({ rezim: rezim.dataset.bojlerKedy === 'ucenie' ? 'ucenie' : 'istota' }));
            return;
        }
        const t = smer(e, 'termin');
        const o = smer(e, 'objem');
        const sl = smer(e, 'slnko');
        const n = smer(e, 'najnizsia');
        if (t) void zmenTermin((x) => ({ termin: posunTermin(x.termin, t) }));
        else if (o) void zmenTermin((x) => ({ objem: posunObjem(x.objem, o) }));
        else if (sl) void zmenTermin((x) => ({ slnkoC: posunSlnko(x.slnkoC, sl) }));
        else if (n) void zmenTermin((x) => ({ najnizsiaC: posunNajnizsiu(x.najnizsiaC, n) }));
    });
}

function initUcenie(store, dom) {
    const zavri = () => stepBack(store, { appSheet: null });
    dom.nsUcenieOdznova.addEventListener('click', () => store.setState({ appSheet: 'odznova' }));
    initSheet(dom.nsOdznovaSheet, zavri);
    dom.nsOdznovaCancel.addEventListener('click', zavri);
    dom.nsOdznovaOk.addEventListener('click', () => {
        zavri();
        void zacniOdznova(store);
    });
}

function initBojler(store, dom) {
    const ulozTeplomer = (teplomer) => {
        saveTeplomer(teplomer);
        store.setState({ teplomer, bojlerSkript: { stav: 'nic', text: '', schranka: false } });
    };
    dom.nsTeplomer.addEventListener('click', () => {
        const t = store.get().teplomer;
        ulozTeplomer({ ...t, on: !t.on });
    });
    dom.nsTeplomerIp.addEventListener('change', () => {
        const ip = dom.nsTeplomerIp.value.trim();
        if (ip !== store.get().teplomer.ip) ulozTeplomer({ ...store.get().teplomer, ip });
    });
    dom.nsHranica.addEventListener('click', async (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-hranica]') : null;
        const { zdroj, bojler, bojlerHranica } = store.get();
        if (!(btn instanceof HTMLElement) || !zdroj || !bojler || bojlerHranica === 'uklada') return;
        const hranica = posunHranicu(bojler.hranica ?? null, btn.dataset.hranica === '-1' ? -1 : 1);
        store.setState({ bojler: { ...bojler, hranica }, bojlerHranica: 'uklada' });
        const r = await ulozHranicuBojlera(zdroj.pecat, hranica);
        const teraz = store.get().bojler;
        store.setState(
            r
                ? { bojler: r.bojler ?? teraz, bojlerHranica: null }
                : { bojler: teraz && { ...teraz, hranica: bojler.hranica ?? null }, bojlerHranica: 'chyba' },
        );
    });
    dom.nsBojlerSkript.addEventListener('click', async () => {
        const { zdroj, teplomer } = store.get();
        if (!zdroj) return;
        const sTeplomerom = teplomer.on ? { ip: dom.nsTeplomerIp.value, heslo: dom.nsTeplomerHeslo.value } : null;
        if (sTeplomerom && !adresaTeplomera(sTeplomerom)) {
            store.setState({ bojlerSkript: { stav: 'teplomer', text: '', schranka: false } });
            return;
        }
        store.setState({ bojlerSkript: { stav: 'robim', text: '', schranka: false } });
        const pecat = await klucSkriptu(zdroj.pecat, 'bojler');
        const text = pecat && skriptBojlera({ url: WORKER_BOJLER_URL, pecat, teplomer: sTeplomerom });
        if (!text) {
            store.setState({ bojlerSkript: { stav: 'chyba', text: '', schranka: false } });
            return;
        }
        const schranka = await navigator.clipboard?.writeText(text).then(
            () => true,
            () => false,
        );
        store.setState({ bojlerSkript: { stav: 'hotovo', text, schranka: schranka === true } });
    });
}

function initSvetlo(store, dom) {
    dom.nsSvetloKopia.addEventListener('click', async () => {
        const adresa = store.get().svetloAdresa;
        if (!adresa) return;
        const ok = await navigator.clipboard?.writeText(adresa).then(
            () => true,
            () => false,
        );
        store.setState({ svetloKopia: ok === true ? 'hotovo' : 'rucne' });
    });
}

function obnovTeplomer(store, okno) {
    if (okno !== 'vonku' && okno !== 'izba') return;
    void obnovVonku(store);
    if (okno === 'izba') void obnovIzbu(store);
}

function initIzba(store, dom) {
    dom.nsIzbaParuj.addEventListener('click', () => void parujIzbu(store));
    dom.nsIzbaKopia.addEventListener('click', async () => {
        const adresa = store.get().izbaAdresa;
        if (!adresa) return;
        const ok = await navigator.clipboard?.writeText(adresa).then(
            () => true,
            () => false,
        );
        store.setState({ izbaKopia: ok === true ? 'hotovo' : 'rucne' });
    });
    dom.nsIzbaPohodlie.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-izba]') : null;
        if (!(btn instanceof HTMLButtonElement) || btn.disabled) return;
        const kluc =  (btn.dataset.izba);
        const p = store.get().izbaPohodlie;
        const novy = zmenPohodlie(p, kluc, p[kluc] + Number(btn.dataset.krok));
        if (novy === p) return;
        saveIzbaPohodlie(novy);
        store.setState({ izbaPohodlie: novy });
    });
}

function initVonku(store, dom) {
    dom.nsVonkuSkript.addEventListener('click', async () => {
        if (!store.get().vonkuKluc) await obnovVonku(store);
        const text = skriptVonku({ url: WORKER_VONKU_URL, pecat: store.get().vonkuKluc });
        if (!text) {
            store.setState({ vonkuKopia: 'chyba', vonkuText: '' });
            return;
        }
        const ok = await navigator.clipboard?.writeText(text).then(
            () => true,
            () => false,
        );
        store.setState(ok === true ? { vonkuKopia: 'hotovo', vonkuText: '' } : { vonkuKopia: 'rucne', vonkuText: text });
    });
}

function initKlima(store, dom) {
    dom.nsKlimaIp.addEventListener('change', () => {
        const ip = dom.nsKlimaIp.value.trim();
        if (ip === store.get().klimaNast.ip) return;
        saveKlimaNast({ ip });
        store.setState({ klimaNast: { ip }, klimaSkript: { stav: 'nic', text: '', schranka: false } });
    });
    dom.nsKlimaCiel.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-ciel]') : null;
        if (btn instanceof HTMLElement) void zmenCiel(store, btn.dataset.ciel === '-1' ? -1 : 1);
    });
    dom.nsKlimaSkript.addEventListener('click', async () => {
        const { zdroj } = store.get();
        if (!zdroj) return;
        const ip = dom.nsKlimaIp.value.trim();
        if (!ADRESA_V_SIETI.test(ip)) {
            store.setState({ klimaSkript: { stav: 'adresa', text: '', schranka: false } });
            return;
        }
        if (ip !== store.get().klimaNast.ip) {
            saveKlimaNast({ ip });
            store.setState({ klimaNast: { ip } });
        }
        store.setState({ klimaSkript: { stav: 'robim', text: '', schranka: false } });
        const pecat = await klucSkriptu(zdroj.pecat, 'klima');
        const text = pecat && skriptKlimy({ url: WORKER_KLIMA_URL, pecat, ip });
        if (!text) {
            store.setState({ klimaSkript: { stav: 'chyba', text: '', schranka: false } });
            return;
        }
        const schranka = await navigator.clipboard?.writeText(text).then(
            () => true,
            () => false,
        );
        store.setState({ klimaSkript: { stav: 'hotovo', text, schranka: schranka === true } });
    });
}

function initZasuvka(store, dom) {
    dom.nsZasuvkaSkript.addEventListener('click', async () => {
        const { zdroj, appSheet } = store.get();
        const zasuvkaVec = appSheet && ZASUVKA.veci.includes(appSheet) ? appSheet : null;
        if (!zdroj || (!zasuvkaVec && appSheet !== 'auto')) return;
        store.setState({ zasuvkaSkript: { stav: 'robim', text: '', schranka: false } });
        const pecat = await klucSkriptu(zdroj.pecat, zasuvkaVec ? `spotrebic:${zasuvkaVec}` : 'auto');
        const text =
            pecat &&
            (zasuvkaVec
                ? skriptZasuvky({ url: WORKER_SPOTREBIC_URL, pecat, vec: zasuvkaVec })
                : skriptAuta({ url: WORKER_AUTO_MERANIE_URL, pecat }));
        if (!text) {
            store.setState({ zasuvkaSkript: { stav: 'chyba', text: '', schranka: false } });
            return;
        }
        const schranka = await navigator.clipboard?.writeText(text).then(
            () => true,
            () => false,
        );
        store.setState({ zasuvkaSkript: { stav: 'hotovo', text, schranka: schranka === true } });
    });
}

function initOznam(store, dom) {
    const nastav = async (zmena) => {
        const s = store.get();
        if (s.oznamStav === 'caka') return;
        if (zmena.on || (zmena.hour !== undefined && s.oznamenia.on)) store.setState({ oznamStav: 'caka' });
        store.setState(await nastavOznamenia(s.oznamenia, zmena, { app: APP, timeZone: s.site.timezone }));
    };
    dom.nsOznam.addEventListener('click', () => nastav({ on: !store.get().oznamenia.on }));
    dom.nsOznamHour.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-hour]') : null;
        if (btn instanceof HTMLElement) nastav({ hour: Number(btn.dataset.hour) });
    });
}

function initLook(store, dom) {
    const look = (patch) => {
        saveLook(patch);
        store.setState(patch);
    };
    dom.nsLiveSky.addEventListener('click', () => look({ liveSky: !store.get().liveSky }));
    dom.nsVoice.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-voice]') : null;
        const voice = btn instanceof HTMLElement && VOICES.find((v) => v === btn.dataset.voice);
        if (voice) look({ voice });
    });
}

function initAppSheets(store, dom, refresh) {
    const close = () => stepBack(store, { appSheet: null });
    const bezMerania = { shareKiosk: false, sharePecat: null, shareKioskFail: false };
    dom.nsShare.addEventListener('click', () => store.setState({ appSheet: 'share', ...bezMerania }));
    dom.nsReset.addEventListener('click', () => store.setState({ appSheet: 'reset' }));
    initSheet(dom.nsShareSheet, close);
    initSheet(dom.nsResetSheet, close);
    dom.nsResetCancel.addEventListener('click', close);
    dom.nsShareSettings.addEventListener('change', () => store.setState({ shareSettings: dom.nsShareSettings.checked }));
    dom.nsShareKiosk.addEventListener('change', async () => {
        const { zdroj } = store.get();
        if (!dom.nsShareKiosk.checked || !zdroj) return store.setState(bezMerania);
        store.setState({ ...bezMerania, shareKiosk: true });
        const spolocne = zdroj.sposob !== 'huawei-northbound' || (await zladDomacnost(store, refresh, { prve: true }));
        const sharePecat = spolocne ? await zdielajPecat(store.get().zdroj?.pecat ?? zdroj.pecat) : null;
        const s = store.get();
        if (!s.shareKiosk || s.zdroj?.nazov !== zdroj.nazov) return;
        store.setState(sharePecat ? { sharePecat } : { ...bezMerania, shareKioskFail: true });
    });
    dom.nsResetOk.addEventListener('click', async () => {
        await vypniOznamenia();
        clearStored();
        history.replaceState(null, '', location.pathname + location.search);
        location.reload();
    });
}
