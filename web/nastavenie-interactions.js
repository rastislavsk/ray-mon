// Poslucháče karty Nastavenie. Sprievodcu (aj riadky prehľadu, ktoré otvárajú jeho
// kroky) obsluhuje web/setup-wiring.js. Tu je len to, čím sa
// appka líši: krok späť cez jej históriu, karta po odložení panelov, Escape a ponuka
// prevziať nastavenie z otvoreného odkazu. Zbaľovanie sekcií a sekcie Čo máš doma, Oznámenia,
// Vzhľad a Appka: spotrebiče, ranný plán dňa, tón hlášok, živá obloha, Zdieľať appku a Vymazať údaje.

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
import { backAction } from '../shared/setup-flow.js';
import { applySettings, initSetupWiring, runSetupAction } from './setup-wiring.js';
import { prepniSpotrebic } from '../shared/doma.js';
import { nsOkno } from '../shared/nastavenie-doma.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { initZasuvky } from './nastavenie-zasuvky.js';
import { vypniOznamAuta, zmenOznamAuta } from './auto-nabija.js';
import { zmenOznamBojlera } from './bojler-oznam.js';
import { zmenOznamZasuvky } from './zasuvka-oznam.js';
import { bojlerPecat, ulozHranicuBojlera, ulozTerminBojlera, zdielajPecat } from './data.js';
import { nastavOznamenia, vypniOznamenia } from './oznamenia.js';
import { zacniOdznova } from './ucenie.js';
import { clearStored, saveDoma, saveIzbaPohodlie, saveKlimaNast, saveLook, saveTeplomer } from './storage.js';
import { zmenPohodlie } from '../shared/izba.js';
import { skriptVonku } from '../shared/vonku-skript.js';
import { obnovVonku } from './vonku.js';
import { stepBack } from './nav-back.js';
import { initSheet } from './sheet.js';
import { NS_FOLDS, panelChange } from './state.js';

/** @typedef {import('./state.js').Store} Store */
/** @typedef {import('./dom.js').Dom} Dom */

/**
 * @param {Store} store @param {Dom} dom @param {() => Promise<void>} refresh obnova dát, tá istá ako pri štarte
 */
export function initNastavenie(store, dom, refresh) {
    const app = {
        back: (/** @type {import('../shared/setup-flow.js').SetupPatch} */ patch) => stepBack(store, patch),
        refresh,
        // „Teraz nie, ukáž predpoveď“ otvorí kartu 7 dní.
        skip: () => panelChange(store.get().panel, '7dni'),
    };
    initSetupWiring(store, app, { ...dom, root: dom.setupRoot });
    // Escape v sprievodcovi je to isté ako jeho tlačidlo Späť: o obrazovku späť, z prvej do prehľadu.
    document.addEventListener('keydown', (e) => {
        const s = store.get();
        if (e.key !== 'Escape' || e.defaultPrevented || s.panel !== 'nastavenie' || !s.setupStep) return;
        e.preventDefault();
        runSetupAction(store, app, backAction(s));
    });
    dom.importAccept.addEventListener('click', () => {
        const s = store.get();
        if (!s.incoming) return;
        // Kto odkaz otvoril ako prvý, otázku na polohu už nepotrebuje.
        applySettings(store, s.incoming, refresh, { incoming: null, ...(s.known === 'nic' ? { setupStep: null } : {}) });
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
    initAppSheets(store, dom);
}

/**
 * Zbaliteľné sekcie (Elektráreň, Čo máš doma, Oznámenia, Vzhľad). Rozbalenie je krok navigácie, zbalenie
 * nadpisom ten istý krok ako tlačidlo Späť - inak by sekcia ostala v histórii a Späť by ju znovu rozbalilo.
 * @param {Store} store @param {Dom} dom
 */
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

/** Appka je v koreni, tam má aj service worker (sw.js). */
const APP = './';

/**
 * Čo máš doma (docs/navrhy/nastavenie-co-mas-doma.html): prepínač vec pridá či uberie a uloží (doma-v1), meno veci
 * otvorí jej okno (krok navigácie, docs/navrhy/nastavenie-doma-cisto.html, R2). Vypnutá vec vypne aj oznámenia tohto telefónu, ktoré k nej patria (P1) - inak by
 * chodili ďalej a vypínač by nebolo kde nájsť. Oznámenie o konci platí pre všetky zásuvky, preto sa vypne, len keď
 * zapnutý neostal žiadny spotrebič so zásuvkou.
 * @param {Store} store @param {Dom} dom
 */
function initDoma(store, dom) {
    dom.nsDoma.addEventListener('click', (e) => {
        const el = e.target instanceof Element ? e.target : null;
        const okno = el?.closest('[data-ns-okno]');
        const sheet = okno instanceof HTMLElement && nsOkno(okno.dataset.nsOkno);
        const nic = /** @type {const} */ ({ stav: 'nic', text: '', schranka: false });
        if (sheet) {
            const ui = { ...store.get().zasuvkyUi, chyba: null, pridana: null, zmaz: null };
            if (sheet === 'vonku') void obnovVonku(store);
            return store.setState({
                appSheet: sheet,
                zasuvkyUi: ui,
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
        store.setState({ doma });
        if (!doma.includes(id)) vypniOznamyVeci(store, id, doma);
    });
}

/**
 * Oznámenia vypnutej veci `id` (P1). @param {Store} store @param {string} id @param {readonly string[]} doma voľba po vypnutí
 */
function vypniOznamyVeci(store, id, doma) {
    const s = store.get();
    if (id === 'auto') vypniOznamAuta(store);
    if (id === 'bojler' && s.bojlerOznam) zmenOznamBojlera(store, false);
    if (id === 'bojler' && s.bojlerTerminOznam) zmenOznamBojlera(store, false, 'termin');
    const zasuvky = s.zasuvky ?? {};
    const inaZasuvka = ZASUVKA.veci.some((v) => v !== id && doma.includes(v) && !!zasuvky[v]);
    if (ZASUVKA.veci.includes(id) && s.zasuvkaOznam && !inaZasuvka) zmenOznamZasuvky(store, false);
}

/**
 * Okno veci: prepínače oznámení (P3) - tie isté ako v paneloch karty Teraz. Zatvorenie (krížik, Escape, ťuknutie vedľa)
 * je ten istý krok ako tlačidlo Späť.
 * @param {Store} store @param {Dom} dom
 */
function initOkno(store, dom) {
    // Z okna vlastnej zásuvky vedie zatvorenie späť na zoznam zásuviek (docs/navrhy/spotrebice-vlastne.html).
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

/**
 * Teplá voda v okne Bojler (docs/navrhy/bojler-termin.html, docs/navrhy/bojler-m2.html): objem, režim, Istota do a Pri slnku
 * najviac drží Worker a rozhoduje s nimi pri hlásení zásuvky. Kým sa ukladá, ďalšie ťuknutie nič nerobí; keď sa uložiť
 * nepodarí, vráti sa pôvodná hodnota.
 * @param {Store} store @param {Dom} dom
 */
function initTermin(store, dom) {
    /** @param {(t: import('../shared/nastavenie-bojler.js').TeplaVoda) => Partial<import('../shared/nastavenie-bojler.js').TeplaVoda>} zmena */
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
    /** Smer z tlačidla s `data-<kluc>`, inak null. @param {Event} e @param {string} kluc @returns {1 | -1 | null} */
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

/**
 * Učenie z histórie: „Začať odznova“ najprv otvorí potvrdenie (docs/navrhy/nastavenie-ucenie-vysvetlenie.html, P1) - okno je
 * krok navigácie, zatvorenie ten istý krok ako Späť. Až potom sa appka učí len z nových dní (web/ucenie.js).
 * @param {Store} store @param {Dom} dom
 */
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

/**
 * Bojler: teplomer (prepínač a adresa, teplomer-v1; heslo sa len prečíta
 * z poľa) a „Skopíruj skript“ - appka si od Workera vypýta pečať pre zásuvku, poskladá skript a dá ho do schránky.
 * Kde schránka nie je, skript ukáže v poli na ručné skopírovanie.
 * @param {Store} store @param {Dom} dom
 */
function initBojler(store, dom) {
    /** Starý skript nemá nový teplomer - pole s ním zmizne. @param {import('../shared/nastavenie-bojler.js').Teplomer} teplomer */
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
    // Hranica teploty (docs/navrhy/bojler-hranica.html): drží ju Worker, zásuvka ju dostane pri ďalšom hlásení.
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
        const pecat = await bojlerPecat(zdroj.pecat);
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

/**
 * Svetlo Shelly (docs/navrhy/svetlo-shelly.html): „Skopíruj adresu“ dá adresu s kľúčom pre Outbound WebSocket žiarovky
 * do schránky; kde schránka nie je, ostáva v poli na ručné skopírovanie.
 * @param {Store} store @param {Dom} dom
 */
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

/**
 * Teplomer v izbe (docs/navrhy/teplomer-doma.html): „Skopíruj adresu“ ako pri svetle a - / + hraníc pohodlia mapy, ktoré
 * sa hneď uložia v telefóne (izba-v1).
 * @param {Store} store @param {Dom} dom
 */
function initIzba(store, dom) {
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
        const kluc = /** @type {keyof import('../shared/izba.js').Pohodlie} */ (btn.dataset.izba);
        const p = store.get().izbaPohodlie;
        const novy = zmenPohodlie(p, kluc, p[kluc] + Number(btn.dataset.krok));
        if (novy === p) return;
        saveIzbaPohodlie(novy);
        store.setState({ izbaPohodlie: novy });
    });
}

/**
 * Teplomer vonku (docs/navrhy/teplomer-vonku.html): „Skopíruj skript“ poskladá skript s kľúčom od Workera a dá ho do
 * schránky; kde schránka nie je, ukáže ho v poli. Bez kľúča (Worker neodpovedal) si ho najprv vypýta.
 * @param {Store} store @param {Dom} dom
 */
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

/**
 * Klimatizácia Daikin (docs/navrhy/klima-daikin.html): adresa sa uloží pri opustení poľa (klima-v1), „Skopíruj skript“
 * si od Workera vypýta pečať (tá istá ako pre zásuvku bojlera), poskladá skript na Shelly a dá ho do schránky. Kde
 * schránka nie je, skript ukáže v poli na ručné skopírovanie.
 * @param {Store} store @param {Dom} dom
 */
function initKlima(store, dom) {
    dom.nsKlimaIp.addEventListener('change', () => {
        const ip = dom.nsKlimaIp.value.trim();
        if (ip === store.get().klimaNast.ip) return;
        saveKlimaNast({ ip });
        // Starý skript má starú adresu - pole s ním zmizne.
        store.setState({ klimaNast: { ip }, klimaSkript: { stav: 'nic', text: '', schranka: false } });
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
        const pecat = await bojlerPecat(zdroj.pecat);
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

/**
 * Zásuvka Shelly spotrebiča (docs/navrhy/pracka-zasuvka.html) a Shelly 3EM pri wallboxe (docs/navrhy/auto-shelly-3em.html):
 * spotrebič je ten, ktorého okno je otvorené, v okne Elektromobil je to skript wallboxu. „Skopíruj skript“ si od Workera
 * vypýta pečať (tá istá ako pre zásuvku bojlera), poskladá skript a dá ho do schránky. Kde schránka nie je, skript ukáže
 * v poli na ručné skopírovanie. Pole so skriptom zmizne pri každom otvorení okna (initDoma) - mohlo by byť pre iný spotrebič.
 * @param {Store} store @param {Dom} dom
 */
function initZasuvka(store, dom) {
    dom.nsZasuvkaSkript.addEventListener('click', async () => {
        const { zdroj, appSheet } = store.get();
        const zasuvkaVec = appSheet && ZASUVKA.veci.includes(appSheet) ? appSheet : null;
        if (!zdroj || (!zasuvkaVec && appSheet !== 'auto')) return;
        store.setState({ zasuvkaSkript: { stav: 'robim', text: '', schranka: false } });
        const pecat = await bojlerPecat(zdroj.pecat);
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

/**
 * Oznámenia: prepínač a hodina. Zapnutie, vypnutie a uloženie
 * (web/oznamenia.js), voľba platí v oboch.
 * @param {Store} store @param {Dom} dom
 */
function initOznam(store, dom) {
    /** @param {Partial<import('../shared/oznamenia.js').Oznamenia>} zmena */
    const nastav = async (zmena) => {
        const s = store.get();
        // Kým sa zapína, ďalšia zmena by sa po dobehnutí prepísala starou voľbou.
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

/**
 * Vzhľad (vzhlad-v1): tón, živá obloha len tejto. Ukladá sa len
 * zmena.
 * @param {Store} store @param {Dom} dom
 */
function initLook(store, dom) {
    /** @param {Partial<Pick<import('./state.js').AppState, 'voice' | 'liveSky'>>} patch */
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

/**
 * Okná sekcie Appka. Otvorenie je krok navigácie, zatvorenie (krížik, Escape, ťuknutie vedľa, Nechať
 * tak) ten istý krok ako tlačidlo Späť. Vymazať údaje po potvrdení zmaže všetko uložené
 * a obnoví stránku - appka naštartuje ako pri prvom otvorení. Adresu treba vyčistiť tiež: nesie uložené nastavenie a appka by ho po obnovení ponúkla prevziať.
 * @param {Store} store @param {Dom} dom
 */
function initAppSheets(store, dom) {
    const close = () => stepBack(store, { appSheet: null });
    // Pečať do odkazu platí len pár dní, preto si ju okno pri každom otvorení pýta nanovo.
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
        const sharePecat = await zdielajPecat(zdroj.pecat);
        // Kým Worker odpovedal, človek mohol voľbu zrušiť alebo okno zavrieť a otvoriť znova.
        const s = store.get();
        if (!s.shareKiosk || s.zdroj?.pecat !== zdroj.pecat) return;
        store.setState(sharePecat ? { sharePecat } : { ...bezMerania, shareKioskFail: true });
    });
    dom.nsResetOk.addEventListener('click', async () => {
        // Aj ranné oznámenie: inak by Worker telefón budil ďalej s nastavením, ktoré už nie je.
        await vypniOznamenia();
        clearStored();
        history.replaceState(null, '', location.pathname + location.search);
        location.reload();
    });
}
