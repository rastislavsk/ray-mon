// E2E karty Nastavenie: prehľad elektrárne a sprievodca nastavením.
// Sprievodca: shared/setup-flow.js, web/setup-wiring.js.
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { RING } from '../../shared/chart-model.js';
import {
    PLANT,
    PRISTUP_STORAGE_KEY,
    SETTINGS_STORAGE_KEY,
    SITE,
    SITE_STORAGE_KEY,
    TARIFF,
    TARIFF_TEMPLATES,
    KLIMA_STORAGE_KEY,
    WORKER_KLIMA_STAV_URL,
    WORKER_KLIMA_URL,
    WORKER_SVETLO_STAV_URL,
    WORKER_IZBA_STAV_URL,
    WORKER_VONKU_STAV_URL,
    WORKER_VONKU_URL,
    WORKER_SVETLO_URL,
    SVETLO,
    WORKER_SPOTREBIC_URL,
    WORKER_ZASUVKA_URL,
    WORKER_ZASUVKY_URL,
    AUTO_OZNAM_STORAGE_KEY,
    DOMA_STORAGE_KEY,
    WORKER_AUTO_OZNAM_URL,
    TEPLOMER_STORAGE_KEY,
    OZNAMENIA,
    BEZI_CAKA_STORAGE_KEY,
    WORKER_BEZI_URL,
    WORKER_AUTO_URL,
    WORKER_UCENIE_URL,
    PREDPOVED_HIST_STORAGE_KEY,
    BEHY_HIST_STORAGE_KEY,
    UCENIE_OD_STORAGE_KEY,
    UCENIE_WORKER_STORAGE_KEY,
    WORKER_BOJLER_PECAT_URL,
    WORKER_BOJLER_STAV_URL,
    WORKER_BOJLER_REZIM_URL,
    WORKER_BOJLER_HRANICA_URL,
    WORKER_BOJLER_TERMIN_URL,
    WORKER_BOJLER_URL,
    WORKER_PRIPOJ_URL,
    WORKER_PV_URL,
    SHARE_HASH_KEY,
    SHARE_LINK_VERSION,
    PRIPOJENIE_BUBLINA_MS,
} from '../../shared/config.js';
import { pripojenieText } from '../../shared/messages-core.js';
import { AUTO_NABIJA_TEXTS, autoDetail, autoDlazdicaNabija } from '../../shared/auto-nabija.js';
import { WALLBOX_TEXTS } from '../../shared/nastavenie-auto.js';
import { skriptBojlera } from '../../shared/bojler-skript.js';
import { klimaStavZ, zHlasenia } from '../../shared/klima.js';
import { DOMA_TEXTS } from '../../shared/nastavenie-doma.js';
import { skriptVonku } from '../../shared/vonku-skript.js';
import { signal, VONKU_TEXTS, vonkuPanel } from '../../shared/vonku.js';
import { VONKU_NAST_TEXTS } from '../../shared/nastavenie-vonku.js';
import { skriptKlimy } from '../../shared/klima-skript.js';
import { KLIMA_NAST_TEXTS } from '../../shared/nastavenie-klima.js';
import { SVETLO_NAST_TEXTS, SVETLO_TEXTS, stavSvetla, svetloZ } from '../../shared/svetlo.js';
import { IZBA_NAST_TEXTS, IZBA_TEXTS, izbaPanel, pohodlieZ } from '../../shared/izba.js';
import { ZASUVKA_NAST_TEXTS } from '../../shared/nastavenie-zasuvka.js';
import { TERAZ_BEZI, terazBehDlhsiText, terazBehVecText, vetaDlazdice } from '../../shared/messages-teraz.js';
import { skriptZasuvky } from '../../shared/zasuvka-skript.js';
import { skriptZasuvky as skriptVlastnej } from '../../shared/zasuvky-skript.js';
import { ZASUVKY_NAST_TEXTS } from '../../shared/nastavenie-zasuvky.js';
import { TERAZ_ZASUVKY_TEXTS, zasuvkaPanel, zasuvkyDlazdica, zasuvkyPanel } from '../../shared/teraz-zasuvky.js';
import { klimaDetail, klimaDlazdica } from '../../shared/teraz-klima.js';
import { DOMA_DEVICES, domaToStored } from '../../shared/doma.js';
import { BOJLER_TEXTS, bojlerSekcia } from '../../shared/nastavenie-bojler.js';
import { ucenieSekcia, UCENIE_TEXTS } from '../../shared/nastavenie-ucenie.js';
import { TEPLOMER_TEXTS, teplomerVarovanie } from '../../shared/teplomer.js';
import { klimaWh, naucene } from '../../shared/ucenie.js';
import { bojlerDetail, bojlerDlazdica, TERAZ_BOJLER_TEXTS, tokDetail } from '../../shared/teraz-bojler.js';
import { PANEL_TEXTS } from '../../shared/teraz-panel.js';
import { pripomienkaCien, textBubliny } from '../../shared/tarifa-pripomienka.js';
import { scenaModel } from '../../shared/teraz-scena.js';
import { kwpText, minutesToTimeStr } from '../../shared/format.js';
import { mozemSkyModel } from '../../shared/mozem-sky.js';
import { odmietnute, pristupModel } from '../../shared/pristup.js';
import { settingsFrom, settingsFromLink, shareUrl, toUser } from '../../shared/settings.js';
import { addDays, buildForecast, localDateKey, localMinutes } from '../../shared/solar.js';
import { cenyTexty, HESLO_OKO, LINK_ERRORS, vyuctovanieModel } from '../../shared/setup-texts.js';
import { prazdneZlozky, sCenami } from '../../shared/tarifa-ceny.js';
import { FIXED_NOW, fixture, fixtureData } from '../helpers.js';

const { pv } = fixtureData();
const weather = fixture('open-meteo.json');
const TEST_KIOSK = 'https://region01eu5.fusionsolar.huawei.com/pvmswebsite/nologin/assets/build/index.html#/kiosk?kk=Test1234';
/** Pripojené meranie v testoch: zapečatený prístup ku kiosku, Worker naň odpovedá nameraným pv z fixtures. */
const TEST_ZDROJ = { sposob: 'huawei-kiosk', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
const OWNER = { site: SITE, plant: PLANT, tariff: TARIFF, zdroj: TEST_ZDROJ };
const IGNORED_CONSOLE = /Failed to load resource|net::ERR_FAILED/;
/** Vyhľadávanie miest: Dvorany (pre ne sú fixtures počasia) a jedno mesto navyše. */
const GEOCODE = {
    results: [
        {
            name: SITE.name,
            latitude: SITE.lat,
            longitude: SITE.lon,
            elevation: SITE.elevationM,
            timezone: SITE.timezone,
            country: 'Slovensko',
        },
        {
            name: 'Dvory nad Žitavou',
            latitude: 47.99,
            longitude: 18.26,
            elevation: 116,
            timezone: 'Europe/Bratislava',
            country: 'Slovensko',
        },
    ],
};

/**
 * Otvorí appku s pevným časom a dátami z fixtures. Bez `settings: null` má uložené Dvorany
 * s kioskom; so `site` pozná len polohu.
 * @param {import('@playwright/test').Page} page
 * @param {{ settings?: typeof OWNER | null, site?: typeof SITE | null, hash?: string }} [opts]
 */
async function openObloha(
    page,
    { settings = OWNER, site = null, hash = '', bojler = /** @type {object | null} */ (null), pvNavyse = /** @type {object} */ ({}) } = {},
) {
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => msg.type() === 'error' && !IGNORED_CONSOLE.test(msg.text()) && errors.push(msg.text()));
    await page.route(/cdnjs\.cloudflare\.com/, (route) => route.abort());
    // Stav bojlera na prebytky pribalí Worker k meraniu, keď ho zásuvka hlási.
    const meranie = { ...pv, ...pvNavyse };
    await page.route(WORKER_PV_URL, (route) => route.fulfill({ json: bojler ? { pv: meranie, bojler } : { pv: meranie } }));
    // Pripojenie v sprievodcovi: Worker nájde jednu elektráreň so zapečateným prístupom.
    await page.route(WORKER_PRIPOJ_URL, (route) =>
        route.fulfill({ json: { stanice: [{ nazov: 'Dvorany', pecat: TEST_ZDROJ.pecat, pv: pv }] } }),
    );
    await page.route(/api\.open-meteo\.com/, (route) => route.fulfill({ json: weather }));
    // Neskôr pridaná trasa má prednosť - vyhľadávanie miest je tiež na api.open-meteo.com.
    await page.route(/geocoding-api\.open-meteo\.com/, (route) => route.fulfill({ json: GEOCODE }));
    /** @param {string} key @param {string} value */
    const uloz = (key, value) => page.addInitScript(([k, v]) => localStorage.getItem(k) || localStorage.setItem(k, v), [key, value]);
    if (settings) await uloz(SETTINGS_STORAGE_KEY, JSON.stringify(toUser(settings)));
    if (site) await uloz(SITE_STORAGE_KEY, JSON.stringify(site));
    await page.clock.setFixedTime(FIXED_NOW);
    await page.goto(`/${hash}`);
    await expect(page.locator('#page')).toHaveAttribute('data-panel', /.+/);
    return errors;
}

/**
 * Popisky grafu, ktoré ležia na vodorovnej čiare - skala, cieľ, nastavená teplota, nula (docs/navrhy/teraz-grafy-skala.html,
 * Kolo 3: žiadny text na čiare). Vráti „text × čiara“ pre každý prekryv.
 * @param {import('@playwright/test').Page} page @param {string} graf selektor grafu
 */
async function popiskyNaCiarach(page, graf) {
    return page.locator(graf).evaluate((g) => {
        const texty = [...g.querySelectorAll('.bj-voda-ct, .bj-voda-t, .kl-nast-t, .kl-t')];
        const ciary = [...g.querySelectorAll('.pn-sk, .bj-voda-ciel, .kl-nast, .kl-nula')];
        return texty.flatMap((t) => {
            const a = t.getBoundingClientRect();
            return ciary
                .filter((c) => {
                    const b = c.getBoundingClientRect();
                    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
                })
                .map((c) => `${t.textContent} × ${c.className}`);
        });
    });
}

/** @param {import('@playwright/test').Page} page */
async function nastavenie(page) {
    await page.locator('#nav-nastavenie').click();
    // Riadky elektrárne sú v zbalenej sekcii - testy tu pracujú s nimi, tak ju rozbalí (ak je).
    // Karta sa sťahuje až po štarte; čaká, kým je na nej prehľad alebo sprievodca.
    await expect(page.locator('#ns-home:visible, #wizard:visible')).toHaveCount(1);
    const head = page.locator('#ns-fold-elektraren');
    if ((await head.isVisible()) && (await head.getAttribute('aria-expanded')) !== 'true') await head.click();
}
/** @param {import('@playwright/test').Page} page */
const dalej = (page) => page.locator('#wz-next').click();
/** Uložené nastavenie v tvare úložiska. @param {import('@playwright/test').Page} page */
const ulozene = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), SETTINGS_STORAGE_KEY);
/** Obrazovka sprievodcu, ktorá je vidieť. @param {import('@playwright/test').Page} page @param {string} step */
const obrazovka = (page, step) => expect(page.locator(`#wz-${step}`)).toBeVisible();

/** @param {import('@playwright/test').Page} page @param {string} query @param {string} name */
async function vyberMiesto(page, query, name) {
    await page.locator('#wz-place').fill(query);
    await page.locator('.geo-pick', { hasText: name }).click();
}

/** Plocha: smer, sklon, počet. @param {import('@playwright/test').Page} page @param {{ az: number, tilt: number, panels: number }} x */
async function plocha(page, { az, tilt, panels }) {
    await obrazovka(page, 'smer');
    await page.locator(`[data-setup-az="${az}"]`).click();
    await expect(page.locator(`[data-setup-az="${az}"]`)).toHaveAttribute('aria-checked', 'true');
    await dalej(page);
    await page.locator(`[data-setup-tilt="${tilt}"]`).click();
    await expect(page.locator('#wz-tilt')).toHaveValue(String(tilt));
    await dalej(page);
    await page.locator('#wz-panels').fill(String(panels));
    await expect(page.locator('#wz-panel-grid rect.pv')).toHaveCount(panels);
    await dalej(page);
}

/** Bod na kruhu rozvrhu tarify pre minútu dňa (poludnie hore, polomer RING.rDay vo viewBoxe 264). @param {import('@playwright/test').Page} page @param {number} minutes */
async function bodNaKruhu(page, minutes) {
    const box = await page.locator('#wz-tariff-ring').boundingBox();
    if (!box) throw new Error('kruh rozvrhu nie je vidno');
    const r = (RING.rDay / 264) * box.width;
    const rad = ((minutes / 1440) * 2 + 0.5) * Math.PI;
    return { x: box.x + box.width / 2 + r * Math.cos(rad), y: box.y + box.height / 2 + r * Math.sin(rad) };
}

/** Ťah prstom po kruhu cez CDP - naozajstný dotyk, z ktorého prehliadač robí aj pointer udalosti.
 * @param {import('@playwright/test').Page} page @param {number[]} minutes body ťahu */
async function malujPrstom(page, minutes) {
    await page.locator('#wz-tariff-ring').scrollIntoViewIfNeeded();
    const cdp = await page.context().newCDPSession(page);
    const points = [];
    for (const m of minutes) points.push(await bodNaKruhu(page, m));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] });
    for (const p of points.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('sprievodca od nuly', () => {
    test.use({ hasTouch: true });

    test('celý sprievodca: poloha, 2 plochy, menič, bez merania, dve pásma maľované prstom, ceny', async ({ page }) => {
        test.slow();
        const errors = await openObloha(page, { settings: null });
        await nastavenie(page);
        await obrazovka(page, 'lokalita');
        await expect(page.locator('#wz-step')).toHaveText('Vitaj');
        await expect(page.locator('#wz-next')).toBeDisabled();
        await vyberMiesto(page, 'Dvo', SITE.name);
        await expect(page.locator('#wz-place-card')).toContainText('východ');
        await dalej(page);

        // Poloha je uložená, sprievodca pokračuje panelmi.
        await obrazovka(page, 'panel');
        await expect(page.locator('#wz-step')).toHaveText('Krok 2 z 7 · Panely');
        await expect(page.locator('#wz-prog i')).toHaveCount(7);
        expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), SITE_STORAGE_KEY)).toEqual(SITE);
        await expect(page.locator('#wz-next')).toBeDisabled();
        await page.locator('[data-setup-wp="435"]').click();
        await dalej(page);
        await plocha(page, { az: 180, tilt: 35, panels: 16 });
        await obrazovka(page, 'dalsia');
        await page.locator('#wz-roof-add').click();
        await expect(page.locator('#wz-sub')).toHaveText('Plocha 2 z 2');
        await plocha(page, { az: 90, tilt: 20, panels: 8 });
        await expect(page.locator('#wz-roofs .wz-row')).toHaveCount(2);
        await expect(page.locator('#wz-next')).toHaveText('Nie, to je všetko');
        await dalej(page);
        await obrazovka(page, 'menic');
        await page.locator('[data-setup-ac="10"]').click();
        await dalej(page);
        await obrazovka(page, 'meranie');
        await page.locator('#wz-live-no').click();
        await expect(page.locator('#wz-next')).toHaveText('Preskočiť');
        await dalej(page);

        // Tarifa: dve pásma, rozvrh maľovaný prstom - lacné pásmo cez obed.
        await obrazovka(page, 'tarifa');
        await page.locator('[data-setup-kind="dvoj"]').click();
        await dalej(page);
        await obrazovka(page, 'rozvrh');
        await page.locator('[data-setup-brush="nt"]').click();
        // Šablóna: lacno 22:00 - 6:00, inak drahé.
        await expect(page.locator('#wz-ivals li')).toHaveCount(2);
        await malujPrstom(page, [727, 760, 800, 832]);
        await expect(page.locator('#wz-ivals li')).toHaveCount(4);
        await expect(page.locator('#wz-ivals')).toContainText('12:00 – 14:00');
        await ocakavajKartu(page, 'nastavenie');
        await obrazovka(page, 'rozvrh');
        await dalej(page);
        await obrazovka(page, 'vynimky');
        await dalej(page);
        await obrazovka(page, 'ceny');
        // Tarifa po zložkách (C2): elektrina po pásmach, distribúcia, virtuálna batéria.
        await page.locator('[data-setup-komodita="nt"]').fill('0,12');
        await page.locator('[data-setup-komodita="vt"]').fill('0,2');
        await page.locator('[data-setup-zlozka="dist"]').fill('0,05');
        await page.locator('[data-setup-prebytok="vb"]').click();
        await expect(page.locator('[data-setup-prebytok="vb"]')).toHaveAttribute('aria-pressed', 'true');
        const dvoj = TARIFF_TEMPLATES.dvoj;
        const zlozky = { ...prazdneZlozky(), dist: 0.05, prebytok: /** @type {const} */ ('vb') };
        const ocakavana = sCenami({ ...dvoj, bands: dvoj.bands.map((b, i) => ({ ...b, komodita: i ? 0.2 : 0.12 })), zlozky });
        await expect(page.locator('#wz-price-check')).toContainText(/** @type {string} */ (cenyTexty(ocakavana).prebytok));
        await dalej(page);

        await obrazovka(page, 'suhrn');
        const kwp = kwpText((24 * 435) / 1000);
        await expect(page.locator('#wz-summary .kwp')).toHaveText(kwp.replace(' kWp', ' kWp'));
        expect(await ulozene(page)).toBeNull();
        await expect(page.locator('#wz-next')).toHaveText('Uložiť a prepočítať');
        await dalej(page);

        await expect(page.locator('#ns-home')).toBeVisible();
        await expect(page.locator('#ns-note')).toHaveText('Uložené. Prepočítavam predpoveď.');
        await expect(page.locator('#ns-hero .kwp')).toHaveText(kwp);
        const stored = await ulozene(page);
        expect(stored.strings).toEqual([
            { panels: 16, azimuthDeg: 180, tiltDeg: 35 },
            { panels: 8, azimuthDeg: 90, tiltDeg: 20 },
        ]);
        expect([stored.panelWp, stored.acLimitKw, stored.zdroj]).toEqual([435, 10, null]);
        expect(stored.tariff.schedules[0].changes).toEqual([
            { from: '00:00', band: 'nt' },
            { from: '06:00', band: 'vt' },
            { from: '12:00', band: 'nt' },
            { from: '14:00', band: 'vt' },
            { from: '22:00', band: 'nt' },
        ]);
        expect(stored.tariff.bands.map((/** @type {any} */ b) => b.price)).toEqual([0.17, 0.25]);
        expect(stored.tariff.zlozky.prebytok).toBe('vb');

        // Karta Môžem? odpovedá z novej strechy - bez výzvy a bez odhadu typickej strechy.
        const saved = settingsFrom(stored);
        await expect(page.locator('#hdr-setup')).toBeHidden();
        await page.locator('#nav-mozem').click();
        const m = mozemSkyModel({
            ...saved,
            now: FIXED_NOW,
            loading: false,
            known: 'elektraren',
            pv: null,
            forecast: buildForecast(weather, FIXED_NOW, saved.site, saved.plant),
        });
        await expect(page.locator('#mz-word')).toHaveText(m.word);
        await expect(page.locator('#mz-karty [data-kind="strecha"] .k-val')).toHaveText(m.day?.value ?? '');
        await expect(page.locator('#mz-guess')).toBeHidden();
        expect(errors).toEqual([]);
    });
});

test('riadok Živé meranie: stav má farbu podľa tónu, značka ostáva tlmená', async ({ page }) => {
    const errors = await openObloha(page);
    await nastavenie(page);
    const riadok = page.locator('#ns-rows [data-setup-edit="meranie"] small');
    /** Farba CSS premennej, ako ju vypočíta prehliadač. @param {string} name */
    const farba = (name) =>
        page.evaluate((n) => {
            const el = document.body.appendChild(document.createElement('i'));
            el.style.color = `var(${n})`;
            const c = getComputedStyle(el).color;
            el.remove();
            return c;
        }, name);
    /** @param {string} tone @param {string} text @param {string} name */
    const stav = async (tone, text, name) => {
        await expect(riadok).toHaveText(`Huawei · ${text}`);
        await expect(riadok.locator('[data-tone]')).toHaveAttribute('data-tone', tone);
        await expect(riadok.locator('[data-tone]')).toHaveText(text);
        await expect(riadok.locator('[data-tone]')).toHaveCSS('color', await farba(name));
        await expect(riadok).toHaveCSS('color', await farba('--dim'));
    };
    const znova = async () => {
        await page.reload();
        await expect(page.locator('#page')).toHaveAttribute('data-panel', /.+/);
        await nastavenie(page);
    };
    await stav('ok', 'pripojené · 13:00', '--yes');

    // Appka sa 30 minút nedostala k dátam: Worker stále posiela čas stiahnutia 13:00.
    await page.clock.setFixedTime(new Date(FIXED_NOW.getTime() + 30 * 60e3));
    await znova();
    await stav('stale', 'bez spojenia · 13:00', '--amber-text');

    // Bez posledného uloženého merania (nastavenie vráti openObloha) a bez odpovede Workera.
    await page.route(WORKER_PV_URL, (route) => route.abort());
    await page.evaluate(() => localStorage.clear());
    await znova();
    await stav('off', 'nepripojené', '--costly-text');
    expect(errors).toEqual([]);
});

/** @param {import('@playwright/test').Page} page @param {string} panel */
async function ocakavajKartu(page, panel) {
    await expect(page.locator(`#panel-${panel}`)).toBeVisible();
    await expect(page.locator(`#nav-${panel}`)).toHaveAttribute('aria-current', 'page');
}

test('uložené nastavenie: prehľad, sprievodca a úprava', async ({ page }) => {
    const errors = await openObloha(page);
    await nastavenie(page);
    await expect(page.locator('#ns-home h2')).toHaveText('Moja elektráreň');
    await expect(page.locator('#ns-cta')).toBeHidden();
    await expect(page.locator('#ns-hero .kwp')).toHaveText('10,44 kWp');
    // V karte je len ružica plôch a výkon - panely, menič ani výroba za jasného dňa nie.
    await expect(page.locator('#ns-hero')).not.toContainText('menič');
    await expect(page.locator('#ns-hero')).not.toContainText('kWh');
    await expect(page.locator('#ns-hero .planes-compass')).toHaveAttribute('aria-label', /juh 16 panelov, východ 8 panelov/);
    await expect(page.locator('#ns-rows .it')).toHaveText([
        /Poloha.*Dvorany nad Nitrou/,
        /Panely.*2 plochy · 24 × 435 Wp/,
        /Menič.*10 kW/,
        /Živé meranie.*Huawei · pripojené · 13:00/,
        /Tarifa.*2 pásma · lacno 20 h/,
    ]);

    // Panely: záložky Výkon, Plochy a Menič; zmena meniča sa uloží hneď.
    await page.locator('#ns-rows [data-setup-edit="panel"]').click();
    await obrazovka(page, 'panel');
    await expect(page.locator('#wz-step')).toHaveText('Úprava · Panely');
    await expect(page.locator('[data-setup-wp="435"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#wz-next')).toBeDisabled();
    await page.locator('#wz-group-tabs [data-setup-tab="dalsia"]').click();
    await expect(page.locator('#wz-roofs .wz-row')).toHaveCount(2);
    await page.locator('[data-setup-roof-edit="1"]').click();
    await expect(page.locator('[data-setup-az="90"]')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#wz-group-tabs [data-setup-tab="menic"]').click();
    await page.locator('[data-setup-ac="8"]').click();
    await expect(page.locator('#wz-next')).toHaveText('Uložiť zmenu');
    await dalej(page);
    expect((await ulozene(page)).acLimitKw).toBe(8);

    // Zrušenie úpravy nechá, ako bolo.
    await page.locator('#ns-rows [data-setup-edit="tarifa"]').click();
    await page.locator('[data-setup-kind="jedna"]').click();
    await page.locator('#wz-back').click();
    await expect(page.locator('#ns-rows')).toContainText('2 pásma · lacno 20 h');
    expect(errors).toEqual([]);
});

test('pripojenie kľúčom (Fox ESS) z prehľadu: návod, skryté pole, pripojenie a uloženie len pečate', async ({ page }) => {
    const errors = await openObloha(page);
    /** @type {string[]} */ const bodies = [];
    page.on('request', (r) => r.url() === WORKER_PRIPOJ_URL && bodies.push(r.postData() || ''));
    await nastavenie(page);
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    await obrazovka(page, 'znacka');
    // Fox ESS nikto neoveril na skutočnom meniči: odznak Beta a veta pod zoznamom; Huawei odznak nemá.
    await expect(page.locator('[data-setup-znacka="foxess"]')).toHaveAttribute('data-beta');
    await expect(page.locator('[data-setup-znacka="huawei"]')).not.toHaveAttribute('data-beta');
    await expect(page.locator('[data-setup-znacka="fronius"]')).not.toHaveAttribute('data-beta');
    await expect(page.locator('#wz-beta')).toBeVisible();
    await page.locator('[data-setup-znacka="foxess"]').click();
    await obrazovka(page, 'pripoj');
    await expect(page.locator('#wz-title')).toHaveText('Kľúč z FoxESS Cloud');
    await expect(page.locator('#wz-kroky li')).toHaveCount(3);
    const pole = page.locator('[data-setup-pole="kluc"]');
    await expect(pole).toHaveAttribute('type', 'password');
    await expect(page.locator('#wz-pripojit')).toBeDisabled();
    await pole.fill('tajny-kluc-fox');
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-stanice [data-setup-stanica="0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(bodies[0])).toEqual({ sposob: 'foxess-kluc', udaje: { kluc: 'tajny-kluc-fox' } });
    await expect(page.locator('#wz-next')).toHaveText('Uložiť zmenu');
    await dalej(page);
    await expect(page.locator('#ns-rows')).toContainText('Fox ESS · pripojené');
    const stored = await ulozene(page);
    expect(stored.zdroj).toEqual({ sposob: 'foxess-kluc', pecat: TEST_ZDROJ.pecat, nazov: 'Dvorany' });
    expect(JSON.stringify(stored)).not.toContain('tajny-kluc-fox');
    expect(errors).toEqual([]);
});

test('nové pripojenie merania: bublina na karte Teraz počká na ňu a sama zhasne', async ({ page }) => {
    const errors = await openObloha(page);
    // Každé pripojenie dá novú pečať - appka tak pozná, že nejde o to isté meranie uložené znova.
    await page.route(WORKER_PRIPOJ_URL, (route) =>
        route.fulfill({ json: { stanice: [{ nazov: 'Dvorany', pecat: 'v1.NovaPecat0123456789abcdefgh', pv }] } }),
    );
    await nastavenie(page);
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    await page.locator('[data-setup-znacka="foxess"]').click();
    await page.locator('[data-setup-pole="kluc"]').fill('tajny-kluc-fox');
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-stanice [data-setup-stanica="0"]')).toHaveAttribute('aria-pressed', 'true');
    await dalej(page);
    // V Nastavení bublina nie je - čaká na kartu Teraz.
    await expect(page.locator('#ns-rows')).toContainText('Fox ESS · pripojené');
    await expect(page.locator('#pripojene')).toBeHidden();
    await page.locator('#nav-terazky').click();
    await expect(page.locator('#pripojene')).toBeVisible();
    await expect(page.locator('#pripojene-title')).toHaveText('Meranie pripojené');
    await expect(page.locator('#pripojene-text')).toHaveText(pripojenieText('zive', 'Fox ESS · Dvorany').text);
    await expect(page.locator('#pripojene')).toBeHidden({ timeout: PRIPOJENIE_BUBLINA_MS + 3000 });
    expect(errors).toEqual([]);
});

test('Huawei API účet od inštalatéra: správa na skopírovanie, server len FusionSolar, po uložení bez druhého merania', async ({ page }) => {
    const errors = await openObloha(page);
    /** @type {string[]} */ const pripoj = [];
    let merania = 0;
    page.on('request', (r) => {
        if (r.url() === WORKER_PRIPOJ_URL) pripoj.push(r.postData() || '');
        if (r.url() === WORKER_PV_URL) merania++;
    });
    await nastavenie(page);
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    await page.locator('[data-setup-znacka="huawei"]').click();
    await obrazovka(page, 'sposob');
    await expect(page.locator('[data-setup-sposob="huawei-northbound"] .tag.top')).toHaveText('najbezpečnejšie');
    await page.locator('[data-setup-sposob="huawei-northbound"]').click();
    await obrazovka(page, 'pripoj');
    await expect(page.locator('#wz-sprava')).toBeVisible();
    await expect(page.locator('#wz-sprava-text')).toContainText('Northbound API účtu');
    await expect(page.locator('#wz-sprava-copy')).toHaveAttribute('data-setup-copy', /Northbound Management/);
    await page.locator('[data-setup-pole="meno"]').fill('api-dvorany');
    await page.locator('[data-setup-pole="heslo"]').fill('tajne-heslo');
    await expect(page.locator('[data-setup-pole="heslo"]')).toHaveAttribute('type', 'password');
    // Oko: ťuknutie heslo ukáže, ďalšie skryje; popis pre čítačku hovorí, čo spraví.
    const oko = page.locator('[data-oko][aria-controls="wz-pole-heslo"]');
    await expect(oko).toHaveAttribute('aria-label', HESLO_OKO.ukaz);
    await oko.click();
    await expect(page.locator('[data-setup-pole="heslo"]')).toHaveAttribute('type', 'text');
    await expect(oko).toHaveAttribute('aria-label', HESLO_OKO.skry);
    await page.locator('#wz-pola').screenshot({ path: test.info().outputPath('heslo-oko.png') });
    await oko.click();
    await expect(page.locator('[data-setup-pole="heslo"]')).toHaveAttribute('type', 'password');
    expect((await new AxeBuilder({ page }).include('#wz-pola').analyze()).violations).toEqual([]);
    await page.locator('[data-setup-pole="server"]').fill('example.com');
    await expect(page.locator('#wz-pripoj-note')).toHaveClass(/err/);
    await expect(page.locator('#wz-pripojit')).toBeDisabled();
    await page.locator('[data-setup-pole="server"]').fill('eu5.fusionsolar.huawei.com');
    await expect(page.locator('#wz-pripojit')).toBeEnabled();
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-stanice [data-setup-stanica="0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(pripoj[0])).toEqual({
        sposob: 'huawei-northbound',
        udaje: { meno: 'api-dvorany', heslo: 'tajne-heslo', server: 'eu5.fusionsolar.huawei.com' },
    });
    const predUlozenim = merania;
    await dalej(page);
    await expect(page.locator('#ns-rows')).toContainText('Huawei · pripojené');
    // Meranie z pripojenia stačí - Huawei by druhé do 5 minút odmietol.
    await page.waitForTimeout(500);
    expect(merania, 'po uložení sa appka hneď znova nepýta').toBe(predUlozenim);
    const stored = await ulozene(page);
    expect(stored.zdroj.sposob).toBe('huawei-northbound');
    expect(JSON.stringify(stored)).not.toContain('tajne-heslo');
    // Server si telefón zapamätá (bez mena a hesla) a pri ďalšom pripájaní ním pole vyplní.
    const vsetko = JSON.stringify(await page.evaluate(() => ({ ...localStorage })));
    expect(vsetko).not.toContain('tajne-heslo');
    expect(vsetko).not.toContain('api-dvorany');
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    await page.locator('[data-setup-znacka="huawei"]').click();
    await page.locator('[data-setup-sposob="huawei-northbound"]').click();
    await expect(page.locator('[data-setup-pole="server"]')).toHaveValue('eu5.fusionsolar.huawei.com');
    await expect(page.locator('[data-setup-pole="meno"]')).toHaveValue('');
    await expect(page.locator('[data-setup-pole="heslo"]')).toHaveValue('');
    expect(errors).toEqual([]);
});

test('Huawei API účet: odmietnuté prihlásenie ukáže kód a možnú príčinu (relácia v Shelly)', async ({ page }) => {
    const errors = await openObloha(page);
    await page.route(WORKER_PRIPOJ_URL, (route) => route.fulfill({ status: 400, json: { chyba: 'udaje', kod: 'prihlasenie:20400' } }));
    await nastavenie(page);
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    await page.locator('[data-setup-znacka="huawei"]').click();
    await page.locator('[data-setup-sposob="huawei-northbound"]').click();
    await page.locator('[data-setup-pole="meno"]').fill('api-dvorany');
    await page.locator('[data-setup-pole="heslo"]').fill('tajne-heslo');
    await page.locator('[data-setup-pole="server"]').fill('eu5.fusionsolar.huawei.com');
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-pripoj-note')).toHaveClass(/err/);
    await expect(page.locator('#wz-pripoj-note')).toContainText('kód 20400');
    await expect(page.locator('#wz-pripoj-note')).toContainText('Shelly');
    expect(errors).toEqual([]);
});

test('Solis a Deye: správa pre podporu, štyri polia Deye, pripojenie bez uloženia hesla', async ({ page }) => {
    const errors = await openObloha(page);
    /** @type {string[]} */ const pripoj = [];
    page.on('request', (r) => r.url() === WORKER_PRIPOJ_URL && pripoj.push(r.postData() || ''));
    await nastavenie(page);
    await page.locator('#ns-rows [data-setup-edit="meranie"]').click();
    await page.locator('[data-setup-zmen]').click();
    // Solis: kľúč od podpory, hotová správa.
    await page.locator('[data-setup-znacka="solis"]').click();
    await obrazovka(page, 'pripoj');
    await expect(page.locator('#wz-title')).toHaveText('Kľúč od podpory Solis');
    await expect(page.locator('#wz-sprava-text')).toContainText('API prístupu');
    await page.locator('#wz-back').click();
    // Deye: vlastná aplikácia, e-mail a heslo.
    await page.locator('[data-setup-znacka="deye"]').click();
    await obrazovka(page, 'pripoj');
    await expect(page.locator('#wz-pola input')).toHaveCount(4);
    await expect(page.locator('[data-setup-pole="email"]')).toHaveAttribute('type', 'email');
    await expect(page.locator('[data-setup-pole="heslo"]')).toHaveAttribute('type', 'password');
    await page.locator('[data-setup-pole="appId"]').fill('202406270000000');
    await page.locator('[data-setup-pole="appSecret"]').fill('app-tajne');
    await page.locator('[data-setup-pole="email"]').fill('a@b.sk');
    await expect(page.locator('#wz-pripojit')).toBeDisabled();
    await page.locator('[data-setup-pole="heslo"]').fill('moje-heslo');
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-stanice [data-setup-stanica="0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(pripoj[0]).sposob).toBe('deye-aplikacia');
    await dalej(page);
    await expect(page.locator('#ns-rows')).toContainText('Deye · pripojené');
    expect(JSON.stringify(await ulozene(page))).not.toContain('moje-heslo');
    expect(errors).toEqual([]);
});

test.describe('prístup k meraniu neplatí či vyprší', () => {
    /** Odmietnutie, ktoré appka po otvorení nájde v úložisku: dve za sebou, práve teraz. */
    const zaDve = odmietnute(odmietnute(null, TEST_ZDROJ, FIXED_NOW, '', false), TEST_ZDROJ, FIXED_NOW, '', false);
    const m = /** @type {any} */ (pristupModel({ zdroj: TEST_ZDROJ, pristup: zaDve, now: FIXED_NOW, timezone: SITE.timezone }));

    test('Teraz povie prečo a vedie do Nastavenia; Skúsiť znova a Pripojiť znova', async ({ page }) => {
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [PRISTUP_STORAGE_KEY, JSON.stringify(zaDve)]);
        const errors = await openObloha(page);
        let volania = 0;
        await page.route(WORKER_PV_URL, (route) => {
            volania++;
            return route.fulfill({ status: 400, json: { chyba: 'udaje' } });
        });
        await page.locator('#nav-terazky').click();
        await expect(page.locator('#tz-note-text')).toContainText(m.riadok);
        await page.locator('#tz-note-btn').click();
        await expect(page.locator('#ns-pristup')).toBeVisible();
        await expect(page.locator('#ns-pristup')).toContainText(m.karta.text);
        await expect(page.locator('#ns-rows')).toContainText(m.stav);
        expect(volania, 'odmietnutý prístup sa po otvorení neskúša hneď znova').toBe(0);
        // Skúsiť znova sa opýta hneď; keď to nepomôže, povie to.
        await page.locator('#ns-pristup [data-pristup-skus]').click();
        await expect(page.locator('#ns-pristup')).toContainText('Huawei prístup stále neprijíma.');
        expect(volania).toBe(1);
        // Pripojiť znova: formulár kiosku s dôvodom navrchu.
        await page.locator('#ns-pristup [data-setup-znova]').click();
        await obrazovka(page, 'pripoj');
        await expect(page.locator('#wz-title')).toHaveText(m.sprievodca.nadpis);
        await expect(page.locator('#wz-kroky')).toBeHidden();
        // Každé pripojenie vydá novú pečať (náhodný vektor šifry), aj s tým istým odkazom.
        await page.route(WORKER_PRIPOJ_URL, (route) =>
            route.fulfill({ json: { stanice: [{ nazov: 'Dvorany', pecat: 'v1.NovaPecat0123456789abcdefgh', pv }] } }),
        );
        await page.locator('[data-setup-pole="odkaz"]').fill(TEST_KIOSK);
        await page.locator('#wz-pripojit').click();
        await dalej(page);
        // Nové pripojenie: hlásenie zmizne.
        await expect(page.locator('#ns-pristup')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('Deye: týždeň vopred pripomenie obnovu, tá pýta len heslo', async ({ page }) => {
        const platiDo = new Date(FIXED_NOW.getTime() + 5 * 864e5 - 60_000).toISOString();
        const deye = { sposob: 'deye-aplikacia', pecat: TEST_ZDROJ.pecat, nazov: 'Chata', platiDo };
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: deye } });
        /** @type {string[]} */ const pripoj = [];
        const nova = new Date(FIXED_NOW.getTime() + 60 * 864e5).toISOString();
        await page.route(WORKER_PRIPOJ_URL, (route) => {
            pripoj.push(route.request().postData() || '');
            return route.fulfill({ json: { stanice: [{ nazov: 'Chata', pecat: 'v1.NovaPecat0123456789abcdefgh', pv, platiDo: nova }] } });
        });
        const v = /** @type {any} */ (pristupModel({ zdroj: deye, pristup: null, now: FIXED_NOW, timezone: SITE.timezone }));
        await nastavenie(page);
        await expect(page.locator('#ns-pristup')).toContainText(v.karta.nadpis);
        await expect(page.locator('#ns-rows')).toContainText(v.stav);
        await page.locator('#ns-pristup [data-setup-znova]').click();
        await obrazovka(page, 'pripoj');
        await expect(page.locator('#wz-title')).toHaveText(v.sprievodca.nadpis);
        await expect(page.locator('#wz-pola input')).toHaveCount(1);
        await page.locator('[data-setup-pole="heslo"]').fill('nove-heslo');
        await page.locator('#wz-pripojit').click();
        await expect(page.locator('#wz-stanice [data-setup-stanica="0"]')).toHaveAttribute('aria-pressed', 'true');
        expect(JSON.parse(pripoj[0])).toEqual({ sposob: 'deye-aplikacia', udaje: { heslo: 'nove-heslo' }, pecat: deye.pecat });
        await dalej(page);
        await expect(page.locator('#ns-pristup')).toBeHidden();
        expect((await ulozene(page)).zdroj.platiDo).toBe(nova);
        expect(JSON.stringify(await ulozene(page))).not.toContain('nove-heslo');
        expect(errors).toEqual([]);
    });
});

test('„Neviem“: bežný panel, menič ako panely a jedna cena, v zhrnutí označené ako odhad', async ({ page }) => {
    const errors = await openObloha(page, { settings: null, site: SITE });
    await nastavenie(page);
    await page.locator('#ns-cta-btn').click();
    await obrazovka(page, 'panel');
    await page.locator('[data-setup-wp="guess"]').click();
    await expect(page.locator('#wz-wp-guess')).toHaveText(
        'Počítam s bežnými 430 Wp. V zhrnutí to bude označené ako odhad, kedykoľvek to opravíš.',
    );
    await dalej(page);
    for (let i = 0; i < 4; i++) await dalej(page);
    await obrazovka(page, 'menic');
    await page.locator('[data-setup-ac="guess"]').click();
    await expect(page.locator('#wz-ac-guess')).toBeVisible();
    await expect(page.locator('[data-setup-ac="4"]')).toHaveCount(0);
    await dalej(page);
    await dalej(page);
    await obrazovka(page, 'tarifa');
    await page.locator('[data-setup-kind="dunno"]').click();
    await expect(page.locator('#wz-tariff-dunno')).toBeVisible();
    await expect(page.locator('[data-setup-kind="jedna"]')).toHaveAttribute('aria-pressed', 'true');
    await dalej(page);
    await obrazovka(page, 'ceny');
    await dalej(page);
    await obrazovka(page, 'suhrn');
    await expect(page.locator('#wz-summary [data-setup-edit="panel"]')).toContainText('430 Wp');
    await expect(page.locator('#wz-summary [data-setup-edit="panel"] .est')).toHaveText('odhad · oprav, keď zistíš');
    await expect(page.locator('#wz-summary [data-setup-edit="menic"]')).toContainText('4 kW');
    await expect(page.locator('#wz-summary [data-setup-edit="tarifa"]')).toContainText('Jedna cena celý deň');
    await dalej(page);
    const stored = await ulozene(page);
    expect([stored.panelWp, stored.acLimitKw, stored.tariff.bands.length]).toEqual([430, 4, 1]);
    expect(errors).toEqual([]);
});

test.describe('prevzatie nastavenia z odkazu', () => {
    const LINK = shareUrl('https://rastislavsk.github.io/ray-mon/', OWNER, true);
    const HASH = `#${LINK.split('#')[1]}`;

    test('odkaz vložený v sprievodcovi: náhľad, zhrnutie a uloženie až po potvrdení', async ({ page }) => {
        const errors = await openObloha(page, { settings: null });
        await nastavenie(page);
        await page.locator('#wz-welcome [data-setup-go="odkaz"]').click();
        await obrazovka(page, 'odkaz');
        await page.locator('#wz-link').fill('https://example.com/nieco');
        await expect(page.locator('#wz-link-note')).toBeVisible();
        await expect(page.locator('#wz-next')).toBeDisabled();
        await page.locator('#wz-link').fill(LINK);
        await expect(page.locator('#wz-link-preview')).toContainText('Dvorany nad Nitrou');
        await expect(page.locator('#wz-link-preview')).toContainText('so živým meraním');
        await dalej(page);
        await obrazovka(page, 'suhrn');
        expect(await ulozene(page)).toBeNull();
        await dalej(page);
        await expect(page.locator('#ns-hero .kwp')).toHaveText('10,44 kWp');
        expect(await ulozene(page)).toEqual(toUser(OWNER));
        expect(errors).toEqual([]);
    });

    // Appka pridaná na plochu iPhonu nevidí úložisko Safari - prenesie si len adresu.
    test('odkaz v adrese: ponuka na každej karte, po prevzatí uložené a adresa ho nesie ďalej', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, hash: HASH });
        await expect(page.locator('#import-offer')).toBeVisible();
        await expect(page.locator('#import-offer-text')).toHaveText('Dvorany nad Nitrou · 10,44 kWp · so živým meraním.');
        expect(new URL(page.url()).hash, 'pridanie na plochu pred rozhodnutím si odkaz prenesie').toBe(HASH);
        await page.locator('#import-accept').click();
        await expect(page.locator('#import-offer')).toBeHidden();
        expect(await ulozene(page)).toEqual(toUser(OWNER));
        await expect(page.locator('#hdr-status')).toHaveText('13:00 · živé meranie');
        expect(settingsFromLink(page.url()), 'adresa nesie nastavenie, prístup k meraniu nie').toEqual({ ...OWNER, zdroj: null });
        expect(errors).toEqual([]);
    });

    // Karty majú spoločné úložisko, no každá vlastnú adresu: stará karta nesie nastavenie
    // z chvíle, keď ho zapísala, a prevzatie po obnovení by novšie nastavenie prepísalo starším.
    test('stará karta po zmene nastavenia inde: vlastnú adresu neponúkne, cudzí odkaz v tej istej karte áno', async ({ page }) => {
        const errors = await openObloha(page);
        const novsie = { ...OWNER, plant: { ...OWNER.plant, panelWp: OWNER.plant.panelWp + 10 } };
        await page.evaluate(([k, v]) => localStorage.setItem(k, v), [SETTINGS_STORAGE_KEY, JSON.stringify(toUser(novsie))]);
        await page.reload();
        await expect(page.locator('#hdr-status')).toHaveText('13:00 · živé meranie');
        await expect(page.locator('#import-offer')).toBeHidden();
        expect(await ulozene(page)).toEqual(toUser(novsie));
        expect(settingsFromLink(page.url()), 'adresa nesie novšie uložené').toEqual({ ...novsie, zdroj: null });
        // Odkaz s iným nastavením otvorený v tej istej karte appka zapísaný nemá - ponúkne ho.
        await page.goto(page.url().split('#')[0] + HASH);
        await page.reload();
        await expect(page.locator('#import-offer')).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('odkaz, ktorý appka nevie prevziať: povie prečo a len Zavrieť; vložený v sprievodcovi tiež', async ({ page }) => {
        const novsi = `#${SHARE_HASH_KEY}=${Buffer.from(JSON.stringify({ v: SHARE_LINK_VERSION + 1, ...toUser(OWNER) })).toString('base64url')}`;
        const errors = await openObloha(page, { settings: null, hash: novsi });
        await expect(page.locator('#import-offer')).toBeVisible();
        await expect(page.locator('#import-offer-title')).toHaveText(LINK_ERRORS.novsi.title);
        await expect(page.locator('#import-offer-text')).toHaveText(LINK_ERRORS.novsi.text);
        await expect(page.locator('#import-accept')).toBeHidden();
        await expect(page.locator('#import-decline')).toHaveText('Zavrieť');
        await page.locator('#import-decline').click();
        await expect(page.locator('#import-offer')).toBeHidden();
        expect(new URL(page.url()).hash).toBe('');
        expect(await ulozene(page)).toBeNull();

        await nastavenie(page);
        await page.locator('#wz-welcome [data-setup-go="odkaz"]').click();
        await obrazovka(page, 'odkaz');
        await page.locator('#wz-link').fill(`https://rastislavsk.github.io/ray-mon/${novsi}`);
        await expect(page.locator('#wz-link-note')).toHaveText(LINK_ERRORS.novsi.paste);
        await page.locator('#wz-link').fill(LINK.slice(0, -12));
        await expect(page.locator('#wz-link-note')).toHaveText(LINK_ERRORS.poskodeny.paste);
        expect(errors).toEqual([]);
    });

    test('odmietnutie nič neuloží a adresa ostane holá', async ({ page }) => {
        await openObloha(page, { settings: null, hash: HASH });
        await page.locator('#import-decline').click();
        await expect(page.locator('#import-offer')).toBeHidden();
        expect(await ulozene(page)).toBeNull();
        expect(new URL(page.url()).hash).toBe('');
    });
});

test.describe('len poloha', () => {
    /** Animácie výzvy: meno a počet opakovaní. @param {import('@playwright/test').Page} page */
    const pulz = (page) =>
        page.locator('#ns-cta').evaluate((el) =>
            el.getAnimations().map((a) => ({
                name: /** @type {CSSAnimation} */ (a).animationName,
                iterations: a.effect?.getComputedTiming().iterations,
            })),
        );

    test('výzva „Ešte 6 krokov“: postup 1 zo 7, biela, trikrát zapulzuje a vedie na panely', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        await expect(page.locator('#ns-cta-title')).toHaveText('Ešte 6 krokov a appka bude tvoja');
        await expect(page.locator('#ns-cta-steps')).toHaveAttribute('aria-label', 'Hotový 1 zo 7 krokov');
        await expect(page.locator('#ns-cta-steps i.on')).toHaveCount(1);
        await expect(page.locator('#ns-cta-steps i')).toHaveCount(7);
        await expect(page.locator('#ns-cta-text')).toHaveText(new RegExp(`^Poloha ${SITE.name} je hotová\.`));
        expect(await page.locator('#ns-cta').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
        expect(await pulz(page)).toEqual([{ name: 'pulse-card', iterations: 3 }]);
        await expect.poll(() => pulz(page), { timeout: 6000 }).toEqual([]);
        await expect(page.locator('#ns-hero')).toBeHidden();
        await expect(page.locator('#ns-rows .it')).toHaveText([
            /Dvorany nad Nitrou/,
            /nezadané/,
            /nezadaný/,
            /nepripojené, nepovinné/,
            /nezadaná/,
        ]);
        await page.locator('#ns-cta-btn').click();
        await obrazovka(page, 'panel');
        expect(errors).toEqual([]);
    });

    test('pri útlme pohybu výzva nepulzuje', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        await expect(page.locator('#ns-cta')).toBeVisible();
        expect(await pulz(page)).toEqual([]);
    });

    test('„Zadaj panely ›“ v hlavičke otvorí krok s panelmi, Späť vráti do prehľadu Nastavenia', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, site: SITE });
        await page.locator('#hdr-setup').click();
        await ocakavajKartu(page, 'nastavenie');
        await obrazovka(page, 'panel');
        await page.goBack();
        await expect(page.locator('#ns-cta')).toBeVisible();
        await page.goBack();
        await ocakavajKartu(page, 'terazky');
        // Aj tlačidlo „Zadaj panely“ na karte.
        await page.getByRole('button', { name: 'Zadaj panely', exact: true }).click();
        await obrazovka(page, 'panel');
        expect(errors).toEqual([]);
    });

    test('zmena polohy z prehľadu uloží len polohu', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        await page.locator('#ns-rows [data-setup-edit="lokalita"]').click();
        await vyberMiesto(page, 'Dvo', 'Dvory nad Žitavou');
        await dalej(page);
        await expect(page.locator('#ns-rows')).toContainText('Dvory nad Žitavou');
        expect(await ulozene(page)).toBeNull();
        expect(errors).toEqual([]);
    });
});

test.describe('pohyb v sprievodcovi', () => {
    test.use({ hasTouch: true });

    /** Ťah prstom do strán nad prvkom. @param {import('@playwright/test').Page} page @param {string} sel @param {number} dx */
    async function tah(page, sel, dx) {
        await page.locator(sel).evaluate((el, d) => {
            const box = el.getBoundingClientRect();
            const s = { x: box.left + box.width / 2, y: box.top + Math.min(box.height / 2, 20) };
            const touch = (/** @type {number} */ x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: s.y });
            const fire = (/** @type {string} */ type, /** @type {Touch[]} */ t, /** @type {Touch[]} */ c) =>
                el.dispatchEvent(new TouchEvent(type, { touches: t, changedTouches: c, bubbles: true, cancelable: true }));
            const a = touch(s.x);
            const b = touch(s.x + d);
            fire('touchstart', [a], [a]);
            fire('touchmove', [b], [b]);
            fire('touchend', [], [b]);
        }, dx);
    }

    test('Späť v telefóne a Escape idú o krok späť, z prvého kroku do prehľadu; ťah kartu neprepne', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        await page.locator('#ns-cta-btn').click();
        await page.locator('[data-setup-wp="435"]').click();
        await dalej(page);
        await dalej(page);
        await obrazovka(page, 'sklon');
        await page.goBack();
        await obrazovka(page, 'smer');
        await page.keyboard.press('Escape');
        await obrazovka(page, 'panel');
        // Ťah do strán počas sprievodcu kartu neprepne.
        await tah(page, '#wz-title', -150);
        await tah(page, '#wz-title', 150);
        await ocakavajKartu(page, 'nastavenie');
        await obrazovka(page, 'panel');
        await page.goBack();
        await expect(page.locator('#ns-cta')).toBeVisible();
        await expect(page.locator('#wizard')).toBeHidden();
        // Ani mimo sprievodcu ťah karty nelistuje - len ťuknutie v navigácii.
        await tah(page, '#ns-cta', 150);
        await ocakavajKartu(page, 'nastavenie');
        expect(errors).toEqual([]);
    });

    test('rozpísaný sprievodca sa pri odchode z karty nestratí', async ({ page }) => {
        const errors = await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        await page.locator('#ns-cta-btn').click();
        await page.locator('[data-setup-wp="450"]').click();
        await dalej(page);
        await page.locator('[data-setup-az="135"]').click();
        await page.locator('#nav-7dni').click();
        await nastavenie(page);
        await obrazovka(page, 'smer');
        await expect(page.locator('[data-setup-az="135"]')).toHaveAttribute('aria-checked', 'true');
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-setup-wp="450"]')).toHaveAttribute('aria-pressed', 'true');
        expect(errors).toEqual([]);
    });

    test('maľovanie po kruhu tarify prstom kartu neprelistuje', async ({ page }) => {
        const errors = await openObloha(page);
        await nastavenie(page);
        await page.locator('#ns-rows [data-setup-edit="tarifa"]').click();
        await page.locator('#wz-tariff-tabs [data-setup-tab="rozvrh"]').click();
        await page.locator('[data-setup-brush="vt"]').click();
        const pred = await page.locator('#wz-ivals li').count();
        await malujPrstom(page, [120, 150, 180, 220]);
        await expect(page.locator('#wz-ivals li')).not.toHaveCount(pred);
        await expect(page.locator('#wz-ivals')).toContainText('02:00 – 03:45');
        await ocakavajKartu(page, 'nastavenie');
        await obrazovka(page, 'rozvrh');
        expect(errors).toEqual([]);
    });
});

/**
 * Prejde celého sprievodcu (od úvodu po zhrnutie, s tromi pásmami a výnimkou na časť roka) a na
 * každej obrazovke zavolá `check`. Začína pri známej polohe v prehľade Nastavenia.
 * @param {import('@playwright/test').Page} page @param {(name: string) => Promise<void>} check
 */
async function kazdaObrazovka(page, check) {
    await check('prehľad');
    await page.locator('#ns-cta-btn').click();
    await obrazovka(page, 'panel');
    // Z panelov späť na polohu a úvod - aj tie sú obrazovky sprievodcu.
    await page.locator('#wz-back').click();
    await obrazovka(page, 'lokalita');
    await check('lokalita');
    await page.locator('#wz-back').click();
    await obrazovka(page, 'start');
    await check('start');
    await page.locator('#wz-start [data-setup-go="odkaz"]').click();
    await obrazovka(page, 'odkaz');
    await check('odkaz');
    await page.locator('#wz-back').click();
    await page.locator('#wz-next').click();
    await obrazovka(page, 'lokalita');
    await dalej(page);
    await obrazovka(page, 'panel');
    await page.locator('[data-setup-wp="other"]').click();
    await page.locator('#wz-wp').fill('440');
    await check('panel');
    for (const step of ['smer', 'sklon', 'pocet', 'dalsia']) {
        await dalej(page);
        await obrazovka(page, step);
        await check(step);
    }
    await dalej(page);
    await page.locator('[data-setup-ac="other"]').click();
    await check('menic');
    await page.locator('#wz-ac').fill('5');
    await dalej(page);
    await page.locator('#wz-live-yes').click();
    await check('meranie');
    await dalej(page);
    await obrazovka(page, 'znacka');
    await check('znacka');
    await page.locator('[data-setup-znacka="huawei"]').click();
    await page.locator('[data-setup-sposob="huawei-kiosk"]').click();
    await obrazovka(page, 'pripoj');
    await page.locator('[data-setup-pole="odkaz"]').fill(TEST_KIOSK);
    await check('pripoj');
    await page.locator('#wz-pripojit').click();
    await expect(page.locator('#wz-stanice')).toBeVisible();
    await check('pripojene');
    await dalej(page);
    await page.locator('[data-setup-kind="viac"]').click();
    await check('tarifa');
    for (const step of ['pasma', 'rozvrh']) {
        await dalej(page);
        await obrazovka(page, step);
        await check(step);
    }
    await dalej(page);
    await page.locator('[data-setup-exc="season"]').click();
    await check('vynimky');
    await dalej(page);
    await check('ceny');
    await dalej(page);
    await obrazovka(page, 'suhrn');
    await check('suhrn');
}

test('prístupnosť: prehľad a každá obrazovka sprievodcu bez vážnych nálezov axe', async ({ page }) => {
    test.slow();
    const errors = await openObloha(page, { settings: null, site: SITE });
    await nastavenie(page);
    /** @type {Record<string, string[]>} */
    const nalezy = {};
    await kazdaObrazovka(page, async (name) => {
        const r = await new AxeBuilder({ page }).disableRules(['meta-viewport']).analyze();
        const vazne = r.violations
            .filter((v) => v.impact === 'serious' || v.impact === 'critical')
            .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
        if (vazne.length) nalezy[name] = vazne;
    });
    expect(nalezy).toEqual({});
    expect(errors).toEqual([]);
});

for (const settings of [OWNER, null]) {
    test(`prístupnosť: ${settings ? 'prehľad uloženej elektrárne' : 'otázka na polohu pri prvom otvorení'} bez vážnych nálezov axe`, async ({
        page,
    }) => {
        await openObloha(page, { settings });
        await nastavenie(page);
        const r = await new AxeBuilder({ page }).disableRules(['meta-viewport']).analyze();
        expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    });
}

/** Ovládacie prvky karty Nastavenie, ktoré sú nižšie ako 44 px, vytŕčajú z okna alebo nezmestia
 * text, a či je stránka širšia než okno. Beží v prehliadači. */
function zlePrvky() {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push(`stránka je širšia (${document.documentElement.scrollWidth})`);
    const sel = ['button', 'input', 'select', 'summary'].map((t) => `#panel-nastavenie ${t}`).join(', ');
    for (const el of document.querySelectorAll(sel)) {
        const box = el.getBoundingClientRect();
        if (!box.width) continue;
        const id = el.id || (el.textContent ?? '').trim().slice(0, 20);
        if (box.height < 43.5) out.push(`${id}: výška ${box.height}`);
        if (box.left < -0.5 || box.right > innerWidth + 0.5) out.push(`${id}: mimo okna`);
        if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1) out.push(`${id}: text sa nezmestí`);
    }
    return out;
}

for (const width of [320, 390]) {
    test(`šírka ${width} px: tlačidlá, polia a riadky aspoň 44 px, nič sa neoreže`, async ({ page }) => {
        test.slow();
        await page.setViewportSize({ width, height: 800 });
        const errors = await openObloha(page, { settings: null, site: SITE });
        await nastavenie(page);
        /** @type {string[]} */
        const zle = [];
        await kazdaObrazovka(page, async (name) => {
            const chyby = await page.evaluate(zlePrvky);
            for (const c of chyby) zle.push(`${name}: ${c}`);
        });
        expect(zle).toEqual([]);
        expect(errors).toEqual([]);
    });
}

test.describe('bojler na prebytky', () => {
    const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
    const PECAT_ZASUVKY = 'v1.Zasuvka0123456789abcdefgh';
    /** Zásuvka sa ozvala pred minútou a bojler hreje. */
    const BOJLER_INFO = {
        kontaktAt: FIXED_NOW.getTime() - 60000,
        rele: true,
        w: 2210,
        prebytokKw: 2.6,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
    };

    /** @param {import('@playwright/test').Page} page */
    async function otvor(page) {
        // Schránka: test si skopírovaný text odloží, prehliadač bez povolenia by ho zahodil.
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ t) => /** @type {any} */ ((window.__schranka = t), Promise.resolve()) },
            });
        });
        await page.route(WORKER_BOJLER_PECAT_URL, (route) => route.fulfill({ json: { pecat: PECAT_ZASUVKY } }));
        // Sekcia je len s bojlerom v Čo máš doma.
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: BOJLER_INFO });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        // Meno bojlera otvorí jeho okno - riadenie aj teplomer (docs/navrhy/nastavenie-doma-cisto.html, R2).
        await page.locator('#ns-doma [data-ns-okno="bojler"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Bojler');
        await expect(page.locator('#ns-bojler-riadenie-h')).toHaveText(DOMA_TEXTS.pripojenie.bojler);
        return errors;
    }

    test('stav zásuvky, teplá voda a skript do schránky', async ({ page }) => {
        const errors = await otvor(page);
        const sekcia = page.locator('#ns-bojler');
        await expect(sekcia).toBeVisible();
        const model = /** @type {any} */ (
            bojlerSekcia({
                zdroj: NB_ZDROJ,
                doma: ['bojler'],
                bojler: BOJLER_INFO,
                bojlerSkript: { stav: 'nic', text: '', schranka: false },
                now: FIXED_NOW,
                site: SITE,
                voice: 'drzy',
            })
        );
        await expect(page.locator('#ns-bojler-stav')).toHaveText(model.stav.text);
        await expect(page.locator('#ns-bojler-intro')).toHaveText(model.intro);
        // Teplá voda (docs/navrhy/bojler-m2.html, bojler-najnizsia.html): najnižšia teplota, objem, kedy, Istota do, Pri slnku najviac.
        await expect(page.locator('#ns-termin .prah-v')).toHaveText(
            [model.termin.najnizsia.value, model.termin.objem.value, model.termin.termin?.value, model.termin.slnko.value].filter(Boolean),
        );
        await expect(page.locator('[data-bojler-kedy="istota"]')).toHaveAttribute('aria-pressed', 'true');
        await page.locator('#ns-bojler-skript').click();
        await expect(page.locator('#ns-bojler-sprava')).toHaveText(BOJLER_TEXTS.hotovo[0]);
        const skript = await page.evaluate(() => /** @type {any} */ (window).__schranka);
        expect(skript).toBe(skriptBojlera({ url: WORKER_BOJLER_URL, pecat: PECAT_ZASUVKY }));
        await expect(page.locator('#ns-bojler-text')).toBeHidden();
        await expect(page.locator('#ns-bojler-tepl-h')).toHaveText(DOMA_TEXTS.pripojenie.teplomer);
        const axe = await new AxeBuilder({ page }).include('#ns-okno').analyze();
        expect(axe.violations).toEqual([]);
        // Zatvorenie vráti fokus na riadok, ktorý okno otvoril.
        await page.keyboard.press('Escape');
        await expect(page.locator('#ns-okno')).toBeHidden();
        await expect(page.locator('#ns-doma [data-ns-okno="bojler"]')).toBeFocused();
        expect(errors).toEqual([]);
    });

    test('teplomer neposiela teplotu (docs/navrhy/bojler-teplomer-varovanie.html): „!“ a rám, upozornenie v paneli, cesta do Nastavenia', async ({
        page,
    }) => {
        // Teplotu naposledy pred 40 minútami, zásuvka hlási skript bez teplomera; v telefóne je teplomer vypnutý.
        const info = { ...BOJLER_INFO, rucne: false, voda: { t: 52.4, at: FIXED_NOW.getTime() - 40 * 60000 }, vodaTicho: 'bez' };
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: info });
        const v = /** @type {NonNullable<ReturnType<typeof teplomerVarovanie>>} */ (teplomerVarovanie(info, FIXED_NOW, SITE.timezone));
        // D2: jantárový rám a „!“ pri ikone, slovom pre čítačku.
        const dl = page.locator('#tz-dlazdice [data-vec="bojler"]');
        await expect(dl).toHaveAttribute('data-tone', 'chyba');
        await expect(dl.locator('.odz[data-varovanie]')).toHaveText('!');
        await expect(dl.locator('.sr')).toContainText(v.text);
        // V1: v paneli rámček s dôvodom a tlačidlom.
        await dl.click();
        await expect(page.locator('#tz-bojler-var')).toBeVisible();
        await expect(page.locator('#tz-bojler-var-n')).toHaveText(v.nadpis);
        await expect(page.locator('#tz-bojler-var-t')).toHaveText(v.text);
        expect((await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze()).violations).toEqual([]);
        await page.locator('#tz-bojler-sheet').screenshot({ path: test.info().outputPath('bojler-varovanie.png') });
        // Tlačidlo: Nastavenie s rozbaleným Čo máš doma a otvoreným oknom Bojler.
        await page.locator('#tz-bojler-var-btn').click();
        await expect(page.locator('#tz-bojler-sheet')).toBeHidden();
        await expect(page.locator('#page')).toHaveAttribute('data-panel', 'nastavenie');
        await expect(page.locator('#ns-okno-title')).toHaveText('Bojler');
        await expect(page.locator('#ns-fold-doma')).toHaveAttribute('aria-expanded', 'true');
        // S1: teplomer v telefóne vypnutý, hoci zásuvka teplotu posielala.
        await expect(page.locator('#ns-bojler-bez')).toHaveText(TEPLOMER_TEXTS.skript);
        await expect(page.locator('#ns-teplomer-small')).toHaveText(`bez teploty ${v.text}`);
        await page.locator('#ns-teplomer').click();
        await expect(page.locator('#ns-bojler-bez')).toBeHidden();
        // Späť zatvorí okno a vráti na Teraz (okno a sekcia boli jeden krok).
        await page.goBack();
        await expect(page.locator('#page')).toHaveAttribute('data-panel', 'terazky');
        expect(errors).toEqual([]);
    });

    test('teplomer (docs/navrhy/bojler-teplota.html): teplota na dlaždici, krivka v paneli a skript s teplomerom', async ({ page }) => {
        // Teplomer hlási 52,4 °C, dnes ráno voda vychladla a teraz ju slnko ohrieva.
        const teraz = localMinutes(FIXED_NOW, SITE.timezone);
        const teploty = /** @type {Array<[number, number]>} */ (
            Array.from({ length: 49 }, (_, i) => [teraz - (48 - i) * 5, 44 + (i / 48) * 8.4])
        );
        const info = { ...BOJLER_INFO, rucne: false, voda: { t: 52.4, at: FIXED_NOW.getTime() - 60000 }, teploty, hranica: 60 };
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ t) => /** @type {any} */ ((window.__schranka = t), Promise.resolve()) },
            });
        });
        await page.route(WORKER_BOJLER_PECAT_URL, (route) => route.fulfill({ json: { pecat: PECAT_ZASUVKY } }));
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: info });
        // T1: veľké číslo dlaždice je teplota vody.
        const dl = page.locator('#tz-dlazdice [data-vec="bojler"]');
        await expect(dl.locator('.velky')).toHaveText(bojlerDlazdica(info, FIXED_NOW, SITE.timezone).velky);
        await expect(dl.locator('.velky')).toHaveText('52 °C');
        // P1: krivka teploty v paneli Bojler dnes.
        await dl.click();
        const d = bojlerDetail(info, FIXED_NOW, SITE.timezone);
        const voda = page.locator('#tz-bojler-voda');
        await expect(voda).toBeVisible();
        await expect(voda).toHaveAccessibleName(/** @type {NonNullable<typeof d.voda>} */ (d.voda).popis);
        await expect(voda.locator('.bj-voda-c')).toHaveCount(1);
        await expect(voda.locator('.bj-voda-t')).toHaveText('52 °C');
        await expect(voda.locator('.bj-voda-ct')).toHaveText('hranica 60 °C');
        // Skala (docs/navrhy/teraz-grafy-skala.html, S2): čísla v pruhu vpravo, žiadny popisok na čiare.
        await expect(voda.locator('.pn-sk-t').first()).toBeVisible();
        expect(await popiskyNaCiarach(page, '#tz-bojler-voda')).toEqual([]);
        expect((await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze()).violations).toEqual([]);
        await page.locator('#tz-bojler-sheet').screenshot({ path: test.info().outputPath('bojler-dnes.png') });
        await page.keyboard.press('Escape');
        // N2: prepínač ukáže adresu a heslo; bez hesla skript nebude, s heslom ponesie teplomer.
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        await page.locator('#ns-doma [data-ns-okno="bojler"]').click();
        await expect(page.locator('#ns-bojler-riadenie')).toBeVisible();
        const prepinac = page.locator('#ns-teplomer');
        await expect(page.locator('#ns-teplomer-small')).toHaveText(
            BOJLER_TEXTS.teplomer.voda('52 °C', minutesToTimeStr(localMinutes(new Date(info.voda.at), SITE.timezone))),
        );
        await expect(page.locator('#ns-teplomer-polia')).toBeHidden();
        await prepinac.click();
        await expect(prepinac).toHaveAttribute('aria-checked', 'true');
        await expect(page.locator('#ns-teplomer-polia')).toBeVisible();
        await page.locator('#ns-teplomer-ip').fill('10.10.10.50');
        await page.locator('#ns-teplomer-heslo').click();
        expect(await page.evaluate((k) => localStorage.getItem(k), TEPLOMER_STORAGE_KEY)).toBe(
            JSON.stringify({ on: true, ip: '10.10.10.50' }),
        );
        await page.locator('#ns-bojler-skript').click();
        await expect(page.locator('#ns-bojler-sprava')).toHaveText(BOJLER_TEXTS.teplomer.chyba[0]);
        // H2 (docs/navrhy/bojler-hranica.html): Teplota vody 60 °C, o krok vyššie ide Workeru.
        /** @type {unknown[]} */ const hranice = [];
        await page.route(WORKER_BOJLER_HRANICA_URL, (route) => {
            const h = JSON.parse(route.request().postData() ?? '{}').hranica;
            hranice.push(h);
            return route.fulfill({ json: { ok: true, bojler: { ...info, hranica: h } } });
        });
        await expect(page.locator('#ns-hranica-v')).toHaveText('60 °C');
        await expect(page.locator('#ns-hranica-small')).toHaveText(BOJLER_TEXTS.hranica.small);
        await page.locator('#ns-hranica-viac').click();
        await expect(page.locator('#ns-hranica-v')).toHaveText('61 °C');
        expect(hranice).toEqual([61]);
        await page.locator('#ns-teplomer-heslo').fill('Tajne-heslo1');
        // Oko heslo ukáže a pole ostane vo fokuse; po odchode z poľa sa heslo skryje samo.
        const oko = page.locator('[data-oko][aria-controls="ns-teplomer-heslo"]');
        await oko.click();
        await expect(page.locator('#ns-teplomer-heslo')).toHaveAttribute('type', 'text');
        await expect(page.locator('#ns-teplomer-heslo')).toBeFocused();
        await page.locator('#ns-teplomer-ip').focus();
        await expect(page.locator('#ns-teplomer-heslo')).toHaveAttribute('type', 'password');
        await page.locator('#ns-bojler-skript').click();
        await expect(page.locator('#ns-bojler-sprava')).toHaveText(BOJLER_TEXTS.hotovo[0]);
        const skript = await page.evaluate(() => /** @type {any} */ (window).__schranka);
        expect(skript).toBe(
            skriptBojlera({
                url: WORKER_BOJLER_URL,
                pecat: PECAT_ZASUVKY,
                teplomer: { ip: '10.10.10.50', heslo: 'Tajne-heslo1' },
            }),
        );
        expect(JSON.stringify(await page.evaluate(() => ({ ...localStorage })))).not.toContain('Tajne-heslo1');
        await page.locator('#ns-okno').screenshot({ path: test.info().outputPath('nastavenie-teplomer.png') });
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        expect(errors).toEqual([]);
    });

    test('pri inom meraní veci nemajú pripojenia, len prepínač', async ({ page }) => {
        const errors = await openObloha(page);
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        await expect(page.locator('#ns-doma [data-device]')).toHaveCount(DOMA_DEVICES.length);
        await expect(page.locator('#ns-doma [data-ns-okno]')).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('sklo v Nastavení nerozmazáva pozadie - sekcia zbalená mimo obrazovky by v Chrome ostala bez textu', async ({ page }) => {
        const errors = await openObloha(page, { settings: OWNER });
        await page.locator('#nav-nastavenie').click();
        await expect(page.locator('#ns-fold-doma')).toBeVisible();
        const rozmazane = await page
            .locator('#panel-nastavenie .glass')
            .evaluateAll((els) => els.filter((e) => getComputedStyle(e).backdropFilter !== 'none').map((e) => e.id || e.className));
        expect(rozmazane).toEqual([]);
        expect(await page.locator('#panel-nastavenie .fold.glass').count()).toBe(5);
        expect(errors).toEqual([]);
    });

    test('Čo máš doma: všetky sekcie rovnako vysoké, pripojenia až v okne veci (docs/navrhy/nastavenie-doma-cisto.html)', async ({
        page,
    }) => {
        // Všetko zapnuté a zásuvka práčky mlčí tri dni - najdlhší podnadpis.
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored([...DOMA_DEVICES]))],
        );
        await page.route(WORKER_BEZI_URL, (route) =>
            route.fulfill({
                json: { bezi: [], zasuvky: { pracka: { at: FIXED_NOW.getTime() - 3 * 24 * 3600 * 1000, w: 0, bezi: false } } },
            }),
        );
        await page.setViewportSize({ width: 360, height: 800 });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await page.locator('#nav-nastavenie').click();
        const hlavy = page.locator('#ns-home .fold-head');
        await expect(hlavy).toHaveCount(5);
        await expect(page.locator('#ns-doma-hint')).toHaveText(
            `${DOMA_TEXTS.pocet(DOMA_DEVICES.length)} · ${DOMA_TEXTS.neozyva('práčka')}`,
        );
        const vysky = await hlavy.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
        expect(new Set(vysky).size, `výšky ${vysky}`).toBe(1);
        // P1: podnadpis je jeden riadok.
        const hint = await page
            .locator('#ns-doma-hint')
            .evaluate((e) => [e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight)]);
        expect(hint[0]).toBeLessThan(hint[1] * 1.5);
        // R2: zoznam má len veci, pripojenia sú až v okne.
        await page.locator('#ns-fold-doma').click();
        await expect(page.locator('#ns-doma [data-device]')).toHaveCount(DOMA_DEVICES.length);
        await expect(page.locator('#ns-doma')).not.toContainText(DOMA_TEXTS.pripojenie.zasuvka);
        await expect(page.locator('#ns-doma [data-ns-okno="pracka"]')).toContainText(ZASUVKA_NAST_TEXTS.mlci(''));
        await page.locator('section.fold:has(#ns-fold-doma)').screenshot({ path: test.info().outputPath('co-mas-doma.png') });
        expect((await new AxeBuilder({ page }).include('#ns-doma').analyze()).violations).toEqual([]);
        // Prepínač vedľa mena vec vypne bez otvorenia okna.
        await page.locator('#ns-doma [data-device="umyvacka"]').click();
        await expect(page.locator('#ns-okno')).toBeHidden();
        await expect(page.locator('#ns-doma [data-device="umyvacka"]')).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('#ns-doma [data-ns-okno="umyvacka"]')).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('Čo máš doma: bojler riadený zásuvkou sa vypnúť nedá (L5b), vypnutý elektromobil vypne oznámenia (P1)', async ({ page }) => {
        // V zozname bojler nie je, zásuvka ho však riadi - karta Teraz ho ukazuje, Nastavenie tiež.
        await page.addInitScript(
            ([k, v, ka, va]) => {
                localStorage.setItem(k, v);
                localStorage.setItem(ka, va);
            },
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['auto'])), AUTO_OZNAM_STORAGE_KEY, JSON.stringify({ z: true, k: false })],
        );
        await page.route(WORKER_AUTO_OZNAM_URL, (route) => route.fulfill({ json: { ok: true } }));
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: BOJLER_INFO });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        const bojler = page.locator('#ns-doma [data-device="bojler"]');
        await expect(bojler).toHaveAttribute('aria-checked', 'true');
        await expect(bojler).toBeDisabled();
        await expect(page.locator('#ns-doma [data-ns-okno="bojler"]')).toContainText(DOMA_TEXTS.zamknute.bojler);
        // P3: oznámenia auta sú v okne elektromobilu, v zozname nie (R2).
        await expect(page.locator('#ns-doma [data-ns-okno="auto"]')).not.toContainText('začiatok');
        await page.locator('#ns-doma [data-ns-okno="auto"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Elektromobil');
        await expect(page.locator('#ns-okno-oznam-h')).toHaveText(DOMA_TEXTS.oznamenia);
        await expect(page.locator('#ns-okno-oznam [data-oznam="z"]')).toHaveAttribute('aria-checked', 'true');
        // Shelly pri wallboxe (docs/navrhy/auto-shelly-3em.html): na mieste zásuvky, so skriptom.
        await expect(page.locator('#ns-zasuvka-h')).toHaveText(DOMA_TEXTS.pripojenie.wallbox);
        await expect(page.locator('#ns-zasuvka-stav')).toHaveText(WALLBOX_TEXTS.nikdy);
        await page.keyboard.press('Escape');
        // P1: vypnutý elektromobil vypne aj oznámenia tohto telefónu.
        await page.locator('#ns-doma [data-device="auto"]').click();
        await expect(page.locator('#ns-doma [data-device="auto"]')).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('#ns-doma [data-ns-okno="auto"]')).toHaveCount(0);
        await expect
            .poll(() => page.evaluate((k) => localStorage.getItem(k), AUTO_OZNAM_STORAGE_KEY))
            .toBe(JSON.stringify({ z: false, k: false }));
        expect(errors).toEqual([]);
    });

    test('karta Teraz: smer toku, dlaždica Bojler a panel Bojler dnes', async ({ page }) => {
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['pracka', 'bojler']))],
        );
        // Dnes od 10:40 dva behy, druhý beží; zásuvka sa ozvala pred minútou a bojler hreje.
        const den = {
            den: '2026-09-05',
            behy: [
                { od: 640, do: 685, wh: 1650, whSiet: 0, e0: 1000, hrejeMin: 45 },
                { od: 705, do: null, wh: 2050, whSiet: 120, e0: 2650, hrejeMin: 55 },
            ],
            hotovo: null,
            posledneAt: FIXED_NOW.getTime() - 60000,
        };
        // Včerajší deň bojlera z histórie (`dni` od Workera) pre riadok Posledných 14 dní.
        const info = { ...BOJLER_INFO, den, dni: [{ d: '2026-09-04', wh: 4200, ws: 900 }] };
        const errors = await openObloha(page, {
            settings: { ...OWNER, zdroj: NB_ZDROJ },
            bojler: info,
            pvNavyse: { sietKw: 0.4, measuredAt: FIXED_NOW.toISOString() },
        });
        // Scéna toku energie (docs/navrhy/teraz-tok-energie.html) je len kresba, čísla sú v poli toku pod pásom dní
        // (docs/navrhy/teraz-pole-noc-bezi.html, 1A): bez slov, vetu dostane čítačka. Ťuknutie na pole aj na scénu
        // otvorí panel Elektrina teraz.
        const s = scenaModel({ vyrobaKw: pv.realTimePowerKw, odhad: false, sietKw: 0.4 });
        const scena = page.locator('#tz-scena');
        const pole = page.locator('#tz-tok');
        await expect(scena).toHaveAccessibleName(s.popis);
        await expect(scena.locator('.sc-bod[data-smer="von"]')).toHaveCount(s.body);
        await expect(pole).toHaveAccessibleName(s.popis);
        await expect(pole.locator('.tp-u b')).toHaveText([`${s.vyroba}`, `${s.dom}`, `${s.siet?.kw}`]);
        await expect(pole.locator('.tp-v[data-smer]')).toHaveCount(2);
        await expect(pole.locator('.tp-v').last()).toHaveAttribute('data-smer', 'von');
        await pole.click();
        const tokSheet = page.locator('#tz-tok-sheet');
        await expect(tokSheet).toBeVisible();
        const td = /** @type {NonNullable<ReturnType<typeof tokDetail>>} */ (
            tokDetail({ vyrobaKw: pv.realTimePowerKw, sietKw: 0.4, meraneAt: FIXED_NOW.getTime() }, FIXED_NOW, SITE.timezone)
        );
        await expect(page.locator('#tz-tok-ttl')).toHaveText(td.nadpis);
        await expect(page.locator('#tz-tok-pod')).toHaveText(td.pod);
        await expect(page.locator('#tz-tok-graf > svg')).toHaveAttribute('aria-label', td.popis);
        await expect(page.locator('#tz-tok-graf .tok-bod')).toHaveCount(2);
        expect((await new AxeBuilder({ page }).include('#tz-tok-sheet').analyze()).violations).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(tokSheet).toBeHidden();
        await expect(scena).toBeFocused();
        await scena.click();
        await expect(tokSheet).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(tokSheet).toBeHidden();
        // Iný deň má v tom istom poli tok celého dňa (docs/navrhy/teraz-pole-ine-dni.html, B): dlaždice sú dnes aj zajtra na tej istej výške.
        const hore = () => page.locator('#tz-dlazdice').evaluate((el) => Math.round(el.getBoundingClientRect().top + scrollY));
        const dnes = await hore();
        await page.locator('#tz-hreben-dni [data-den="1"]').click();
        await expect(pole).toHaveAttribute('data-den', '');
        await expect(pole).toBeDisabled();
        expect(await hore()).toBe(dnes);
        await page.locator('#tz-hreben-dni [data-den="0"]').click();
        await expect(pole).not.toHaveAttribute('data-den');
        await expect(pole).toBeEnabled();
        // Všetky dlaždice v tvare Bojlera (A3): s veľkým číslom.
        await expect(page.locator('#tz-dlazdice .dl .velky')).toHaveCount(await page.locator('#tz-dlazdice .dl').count());
        const t = bojlerDlazdica(info, FIXED_NOW, SITE.timezone);
        const dl = page.locator('#tz-dlazdice [data-vec="bojler"]');
        await expect(dl).toHaveAttribute('data-tone', t.tone);
        await expect(dl).toContainText(t.meno);
        // Na oko len čísla so značkami, slová má čítačka (docs/navrhy/teraz-dlazdice-cisla.html, B).
        await expect(dl.locator('.mv > span')).toHaveText(t.mv.map((x) => x.t));
        await expect(dl.locator('.mv ~ .sr')).toHaveText(t.odr.map((x) => `, ${x}`).join(''));
        // Bojler hreje, preto má plný biely kruh ikony so žiarou (docs/navrhy/teraz-zapnuty-farba.html, F1); značka, kto ho riadi, pri ikone nie je.
        await expect(dl.locator('.dl-ico > :not(.vi)')).toHaveCount(0);
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        await expect(dl.locator('.dl-ico')).toHaveCSS('background-color', 'rgb(242, 245, 251)');
        await expect(dl.locator('.dl-ico')).toHaveCSS('box-shadow', 'rgba(242, 245, 251, 0.65) 0px 0px 16px 0px');
        // Zapnutá dlaždica má ten istý biely obrys ako zvolený deň v páse dní.
        const obrysDna = await page.locator('.hreben-dni button[aria-pressed="true"]').evaluate((el) => getComputedStyle(el).boxShadow);
        expect(obrysDna).toContain('inset');
        await expect(dl).toHaveCSS('box-shadow', obrysDna);
        await expect(page.locator('#tz-co [data-vec="bojler"]'), 'bojler, ktorý riadi zásuvka, appka neradí').toHaveCount(1);
        await dl.click();
        const sheet = page.locator('#tz-bojler-sheet');
        await expect(sheet).toBeVisible();
        await expect(page.locator('#tz-vec-sheet')).toBeHidden();
        // Panel A (docs/navrhy/bojler-panel.html) v kostre panelov (docs/navrhy/teraz-panely-zladenie.html, C): tarifa
        // s drahým pásmom, energia je slnko, sieť a drahá sieť so súčtom vpravo.
        const d = bojlerDetail(info, FIXED_NOW, SITE.timezone, null, TARIFF);
        expect(d.energia.map((c) => c.tone)).toEqual(['slnko', 'siet', 'vt']);
        await expect(page.locator('#tz-bojler-ttl')).toHaveText('Bojler');
        await expect(page.locator('#tz-bojler-pod')).toHaveText(d.pod);
        await expect(page.locator('#tz-bojler-energia .pn-en-n')).toHaveText(`${PANEL_TEXTS.energia}${d.spolu}`);
        await expect(page.locator('#tz-bojler-energia .bj-zdroje b')).toHaveText(d.energia.map((c) => c.v));
        await expect(page.locator('#tz-bojler-energia .bj-zdroje small')).toHaveText(d.energia.map((c) => c.l));
        await expect(page.locator('#tz-bojler-energia .bj-hrial')).toHaveText(d.hrial);
        await expect(page.locator('#tz-bojler-pas .bj-pas i:not([data-plan])')).toHaveCount(d.pas.useky.length);
        await expect(page.locator('#tz-bojler-pas .bj-osi span')).toHaveText(['0', '6', '12', '18', '24']);
        // Behy sú zbalené pod nadpisom s počtom, ťuknutie ich rozbalí.
        const behy = page.locator('#tz-bojler-behy p');
        await expect(page.locator('#tz-bojler-behy-d summary span')).toHaveText([d.behyNadpis, d.behyPocet]);
        await expect(behy.first()).toBeHidden();
        await page.locator('#tz-bojler-behy-d summary').click();
        await expect(behy).toHaveCount(2);
        // Riadok behu: čas, pásik podľa zdroja a kWh spolu, na jeden riadok a všetky rovnako vysoké; čítačka dostane zdroje.
        await expect(behy.locator('> span:first-child')).toHaveText(d.behy.map((r) => r.cas));
        await expect(behy.locator('b')).toHaveText(d.behy.map((r) => r.kwh));
        await expect(behy.locator('.sr')).toHaveText(d.behy.map((r) => `, ${r.sr}`));
        const vysky = await behy.evaluateAll((ps) => ps.map((p) => p.getBoundingClientRect().height));
        expect(new Set(vysky).size, 'riadky behov rovnako vysoké').toBe(1);
        await expect(page.locator('#tz-bojler-pas .bj-teraz')).toHaveCount(1);
        await expect(page.locator('#tz-bojler-energia .bj-hrial')).toContainText('včera 4,2 kWh');
        await page.locator('#tz-bojler-dni-d summary').click();
        await expect(page.locator('#tz-bojler-dni .pn-dni-st span')).toHaveCount(14);
        await expect(page.locator('#tz-bojler-dni .bj-hrial')).toHaveText(d.dni?.najviac ?? '');
        // Čo riadi bojler a oznámenia sú zbalené v Nastavení, vpravo kto riadi.
        await expect(page.locator('#tz-bojler-nast-d summary span')).toHaveText([
            PANEL_TEXTS.nastavenie,
            TERAZ_BOJLER_TEXTS.rezim.riadi(false),
        ]);
        await expect(page.locator('#tz-bojler-rezim')).toBeHidden();
        await page.locator('#tz-bojler-nast-d summary').click();
        await expect(page.locator('#tz-bojler-rezim')).toBeVisible();
        await expect(page.locator('#tz-bojler-rezim-n')).toHaveText(TERAZ_BOJLER_TEXTS.rezim.nazov);
        const axe = await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze();
        expect(axe.violations).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        expect(errors).toEqual([]);
    });
    test('auto sa nabíja (docs/navrhy/auto-shelly-3em.html): biely kruh ikony, dlaždica o behu a panel Auto; push ho obnoví hneď', async ({
        page,
    }) => {
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['pracka', 'auto']))],
        );
        const t = FIXED_NOW.getTime();
        // Nabíja sa od pred hodinou, polovica zo slnka; včera večer celé zo siete.
        const beh = {
            m: t - 3600000,
            k: null,
            wh: 7200,
            whSiet: 3600,
            kw: 7.2,
            q: [
                [1800, 900],
                [1800, 900],
                [1800, 900],
                [1800, 900],
            ],
        };
        const vcera = { m: t - 18 * 3600000, k: t - 15 * 3600000, wh: 20000, whSiet: 20000, kw: 0, q: [[20000, 20000]] };
        let auto = { at: t - 60000, w: 7200, f: [2400, 2400, 2400], behy: [vcera, beh], body: [[600, 7200]] };
        /** @type {string[]} */
        const dopyty = [];
        await page.route(WORKER_AUTO_URL, (route) => {
            dopyty.push(route.request().postData() ?? '');
            return route.fulfill({ json: { auto } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dl = page.locator('#tz-dlazdice [data-vec="auto"]');
        const t2 = autoDlazdicaNabija(beh, SITE.timezone);
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        await expect(dl.locator('.dl-ico')).toHaveCSS('background-color', 'rgb(242, 245, 251)');
        await expect(dl.locator('.dl-ico')).toHaveCSS('box-shadow', 'rgba(242, 245, 251, 0.65) 0px 0px 16px 0px');
        await expect(dl.locator('.velky')).toHaveText(`${t2.velky} ${t2.za}`);
        // Na oko len čísla so značkami, slová má čítačka (docs/navrhy/teraz-dlazdice-cisla.html, B).
        await expect(dl.locator('.mv > span')).toHaveText(t2.mv.map((x) => x.t));
        await expect(dl.locator('.mv ~ .sr')).toHaveText(t2.odr.map((x) => `, ${x}`).join(''));
        expect(JSON.parse(dopyty[0])).toEqual({ pecat: NB_ZDROJ.pecat });
        await dl.click();
        const sheet = page.locator('#tz-auto-sheet');
        await expect(sheet).toBeVisible();
        await expect(page.locator('#tz-vec-sheet')).toBeHidden();
        const d = autoDetail(auto, { now: FIXED_NOW, tz: SITE.timezone, tariff: TARIFF, slnko: null, vyroba: null });
        await expect(page.locator('#tz-auto-pod')).toHaveText(d.pod);
        await expect(sheet.locator('.vec-ico')).toHaveCSS('background-color', 'rgb(242, 245, 251)');
        // Posledný beh je veľké číslo, energia je za celý dnešok so súčtom (docs/navrhy/teraz-panely-zladenie.html, C).
        await expect(page.locator('#tz-auto-velke')).toHaveText(`${d.beh?.km} km`);
        await expect(page.locator('#tz-auto-veta')).toHaveText(d.beh?.veta ?? '');
        await expect(page.locator('#tz-auto-energia .pn-en-n')).toHaveText(`${PANEL_TEXTS.energia}${d.spolu}`);
        await expect(page.locator('#tz-auto-energia .bj-zdroje b')).toHaveText(d.energia.map((c) => c.v));
        await expect(page.locator('#tz-auto-os .bj-pas i')).toHaveCount(d.os.useky.length);
        // Plocha výroby a nad ňou čiara príkonu auta (P2); mierku dáva výroba dneška, ktorú model v teste nemá.
        await expect(page.locator('#tz-auto-os .au-krivka path')).toHaveCount(2);
        await expect(page.locator('#tz-auto-os .au-prikon')).toHaveAttribute('d', /^M\d/);
        await expect(page.locator('#tz-auto-os .bj-osi span')).toHaveText(['0', '6', '12', '18', '24']);
        const behy = page.locator('#tz-auto-behy p');
        await expect(page.locator('#tz-auto-behy-d summary span')).toHaveText([PANEL_TEXTS.nabijania, d.behyPocet]);
        await expect(page.locator('#tz-auto-nast-d summary span')).toHaveText([PANEL_TEXTS.nastavenie, PANEL_TEXTS.vypnute]);
        await expect(page.locator('#tz-auto-podr-d summary span')).toHaveText(AUTO_NABIJA_TEXTS.podrobnosti);
        await expect(page.locator('#tz-auto-podr p b')).toHaveText(d.podrobnosti.map((r) => r.v));
        await expect(behy.locator('> span:first-child')).toHaveText(d.behy.map((r) => r.cas));
        await expect(behy.locator('b')).toHaveText(d.behy.map((r) => r.kwh));
        await expect(page.locator('#tz-auto-sucty p b').last()).toHaveText(d.tyzden.v);
        await expect(page.locator('#tz-auto-oznam-z')).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('#tz-auto-oznam-k')).toHaveAttribute('aria-checked', 'false');
        await expect(page.locator('#tz-auto-pozn')).toHaveText(d.poznamka);
        expect((await new AxeBuilder({ page }).include('#tz-auto-sheet').analyze()).violations).toEqual([]);
        await page.locator('#tz-auto-sheet').screenshot({ path: test.info().outputPath('auto-panel.png') });
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(dl).toBeFocused();
        // Push o konci nabíjania: appka si stav stiahne hneď, dlaždica sa vráti k slnku dňa a nie je zapnutá.
        auto = { ...auto, at: t, w: 0, behy: [vcera, { ...beh, k: t - 60000, kw: 0 }] };
        await page.evaluate((x) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: x })), OZNAMENIA.auto);
        await expect(dl).not.toHaveAttribute('data-zapnuty');
        await dl.click();
        await expect(page.locator('#tz-auto-pod')).toHaveText(/^Nenabíja sa · naposledy dnes /);
        await page.keyboard.press('Escape');
        expect(errors).toEqual([]);
    });

    test('dlaždica Bojler sa prekreslí s hlásením zásuvky, nečaká na meranie; push zmeny ohrevu ju obnoví hneď', async ({ page }) => {
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        /** @type {object} */
        let stav = { ...BOJLER_INFO, rele: false, w: 0, kontaktAt: FIXED_NOW.getTime() };
        /** @type {string[]} */
        const dopyty = [];
        await page.route(WORKER_BOJLER_STAV_URL, (route) => {
            dopyty.push(route.request().postData() ?? '');
            return route.fulfill({ json: { bojler: stav } });
        });
        let merania = 0;
        page.on('request', (r) => r.url() === WORKER_PV_URL && merania++);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: BOJLER_INFO });
        const dl = page.locator('#tz-dlazdice [data-vec="bojler"]');
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        // Minútová obnova (tu návrat z pozadia): meranie ešte nie je na rade, stav bojlera príde z /bojler-stav.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        // Prvý riadok je stav zo zásuvky; druhý (kedy zapne) ráta appka z predpovede.
        const vyp = bojlerDlazdica(/** @type {any} */ (stav), FIXED_NOW, SITE.timezone);
        await expect(dl.locator('.mv ~ .sr')).toContainText(vyp.odr[0]);
        await expect(dl).not.toHaveAttribute('data-zapnuty', '');
        expect(JSON.parse(dopyty[0])).toEqual({ pecat: NB_ZDROJ.pecat });
        expect(merania, 'na meranie sa appka znova nepýta').toBe(1);
        // Push o zmene ohrevu: service worker pošle oknu správu a appka si stav stiahne hneď.
        stav = { ...BOJLER_INFO, kontaktAt: FIXED_NOW.getTime() };
        await page.evaluate((d) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: d })), OZNAMENIA.bojler);
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        expect(dopyty).toHaveLength(2);
        expect(errors).toEqual([]);
    });

    test('spoločné behy: beh z druhého telefónu príde s obnovou dát, „Nastaviť“ ide hneď Workeru, nepotvrdená zmena čaká', async ({
        page,
    }) => {
        // docs/navrhy/bezi-spolocne.html: Worker podvrhnutý zoznamom, ktorý drží aj „druhý telefón“.
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['pracka', 'umyvacka']))],
        );
        const d = '2026-09-05';
        const umyvacka = { id: 'umyvacka', d, m: 12 * 60, k: 14 * 60 + 30 };
        /** @type {object[]} */ let spolocne = [umyvacka];
        /** @type {any[]} */ const dopyty = [];
        let vypadok = false;
        await page.route(WORKER_BEZI_URL, (route) => {
            const telo = JSON.parse(route.request().postData() ?? '{}');
            dopyty.push(telo);
            if (vypadok) return route.fulfill({ status: 503, json: { chyba: 'server' } });
            for (const z of telo.zmeny) spolocne = [...spolocne.filter((b) => /** @type {any} */ (b).id !== z.id), ...z.behy];
            return route.fulfill({ json: { bezi: spolocne } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const umDl = page.locator('#tz-co [data-vec="umyvacka"]');
        const prDl = page.locator('#tz-co [data-vec="pracka"]');
        await expect(umDl, 'umývačku zapol druhý telefón').toHaveAttribute('data-zapnuty', '');
        expect(dopyty[0]).toEqual({ pecat: NB_ZDROJ.pecat, d, zmeny: [] });
        // „Už beží“ a „Nastaviť“ na tomto telefóne ide Workeru hneď, s behmi práčky.
        await prDl.click();
        await page.locator('#tz-vec-zapol').click();
        await page.locator('#tz-vec-ok').click();
        await expect.poll(() => dopyty.at(-1)?.zmeny?.[0]?.id).toBe('pracka');
        expect(dopyty.at(-1).zmeny[0].behy).toHaveLength(1);
        await expect(prDl).toHaveAttribute('data-zapnuty', '');
        expect(await page.evaluate((k) => localStorage.getItem(k), BEZI_CAKA_STORAGE_KEY)).toBe('[]');
        // Druhý telefón umývačku zrušil: po návrate do appky zmizne aj tu.
        spolocne = spolocne.filter((b) => /** @type {any} */ (b).id !== 'umyvacka');
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect(umDl).not.toHaveAttribute('data-zapnuty');
        await expect(prDl).toHaveAttribute('data-zapnuty', '');
        // Bez Workera: „Nebeží“ platí v telefóne a čaká; odpoveď Workera s práčkou ju potom neprepíše, zmena ide znova.
        vypadok = true;
        await prDl.click();
        await page.locator('#tz-vec-zrus').click();
        await expect(prDl).not.toHaveAttribute('data-zapnuty');
        await expect
            .poll(() => page.evaluate((k) => localStorage.getItem(k), BEZI_CAKA_STORAGE_KEY))
            .toBe(JSON.stringify([{ id: 'pracka', d }]));
        vypadok = false;
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), BEZI_CAKA_STORAGE_KEY)).toBe('[]');
        expect(dopyty.at(-1).zmeny).toEqual([{ id: 'pracka', d, behy: [] }]);
        expect(spolocne).toEqual([]);
        await expect(prDl).not.toHaveAttribute('data-zapnuty');
        expect(errors).toEqual([]);
    });

    test('spotrebič na zásuvke beží dlhšie ako zvyčajne: ostane zapnutý, dlaždica s príkonom a detail od začiatku', async ({ page }) => {
        // docs/navrhy/zasuvka-dlhsi-beh.html (9. 12. 2026): Worker za typickou dĺžkou zapíše koniec minútu po hlásení zásuvky,
        // telefón o tú minútu neskôr ho mal za skončený. Hlásenie 12:59, koniec 13:00 a telefón o 13:00.
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['pracka', 'susicka']))],
        );
        const beh = { id: 'susicka', d: '2026-09-05', m: 10 * 60 + 50, k: 13 * 60 };
        const zasuvky = { susicka: { at: FIXED_NOW.getTime() - 60000, w: 900, bezi: true, wh: 2400, dnes: [] } };
        await page.route(WORKER_BEZI_URL, (route) => route.fulfill({ json: { bezi: [beh], zasuvky, dni: {} } }));
        await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dl = page.locator('#tz-co [data-vec="susicka"]');
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        const t = terazBehDlhsiText({ start: beh.m }, 900);
        await expect(dl.locator('.velky')).toHaveText(`${t.velky} ${t.za}`);
        await expect(dl.locator('.velky .zn')).toHaveAttribute('data-zn', 'kwh');
        await expect(dl.locator('.mv span')).toHaveText([t.mv[0].t]);
        await dl.click();
        await expect(page.locator('#tz-vec-cas')).toHaveText(terazBehVecText({ start: beh.m, end: beh.k }, 'Sušička', true, true).cas);
        await expect(page.locator('#tz-vec-veta')).toHaveText(vetaDlazdice(t.odr));
        await expect(page.locator('#tz-vec-why')).toHaveText(TERAZ_BEZI.zasuvka.whyDlhsi);
    });

    test('spotrebič na zásuvke (U1): detail práčky bez „Už beží“, so zmeraným príkonom a oznámením; Nastavenie so skriptom', async ({
        page,
    }) => {
        // docs/navrhy/pracka-zasuvka.html: Worker podvrhnutý behom práčky zo zásuvky a stavom zásuvky.
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ x) => /** @type {any} */ ((window.__schranka = x), Promise.resolve()) },
            });
        });
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['pracka', 'susicka']))],
        );
        const beh = { id: 'pracka', d: '2026-09-05', m: 12 * 60, k: 14 * 60 };
        // Zásuvka zmerala bežiaci beh, Worker posiela aj počty behov za 14 dní (docs/navrhy/teraz-panely-zladenie.html).
        const zasuvky = { pracka: { at: FIXED_NOW.getTime() - 60000, w: 2100, bezi: true, wh: 1400, dnes: [] } };
        const dni = { pracka: [0, 1, 0, 2, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1] };
        await page.route(WORKER_BEZI_URL, (route) => route.fulfill({ json: { bezi: [beh], zasuvky, dni } }));
        await page.route(WORKER_BOJLER_PECAT_URL, (route) => route.fulfill({ json: { pecat: PECAT_ZASUVKY } }));
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const prDl = page.locator('#tz-co [data-vec="pracka"]');
        await expect(prDl).toHaveAttribute('data-zapnuty', '');
        await prDl.click();
        // Príkon zo zásuvky je na konci riadku pod nadpisom, oznámenie o konci v zbalenom Nastavení.
        await expect(page.locator('#tz-vec-kedy')).toHaveText(/ · 2,1 kW$/);
        await expect(page.locator('#tz-vec-zapis')).toBeHidden();
        // Energia zmeraná zásuvkou (bez „≈“) a riadok Posledných 14 dní s behmi.
        await expect(page.locator('#tz-vec-energia .pn-en-n b')).toHaveText('1,4 kWh');
        await expect(page.locator('#tz-vec-energia .bj-hrial')).toHaveText(PANEL_TEXTS.zmerane(1));
        await expect(page.locator('#tz-vec-dni-d summary')).toHaveText(PANEL_TEXTS.dni14);
        await page.locator('#tz-vec-dni-d summary').click();
        await expect(page.locator('#tz-vec-dni .pn-dni-st span')).toHaveCount(14);
        await expect(page.locator('#tz-vec-dni .pn-dni-st span[data-dnes] i[data-tone="beh"]')).toHaveCount(1);
        await expect(page.locator('#tz-vec-nast-d summary span')).toHaveText([PANEL_TEXTS.nastavenie, PANEL_TEXTS.vypnute]);
        await page.locator('#tz-vec-nast-d summary').click();
        await expect(page.locator('#tz-vec-oznam')).toBeVisible();
        await expect(page.locator('#tz-vec-oznam-t')).toHaveText(TERAZ_BEZI.zasuvka.oznam);
        await expect(page.locator('#tz-vec-oznam')).toHaveAttribute('aria-checked', 'false');
        await page.locator('#tz-vec-sheet').screenshot({ path: test.info().outputPath('zasuvka-detail.png') });
        expect((await new AxeBuilder({ page }).include('#tz-vec-sheet').analyze()).violations).toEqual([]);
        await page.keyboard.press('Escape');
        // Sušička zásuvku nemá: „Už beží“ ostáva.
        await page.locator('#tz-co [data-vec="susicka"]').click();
        await expect(page.locator('#tz-vec-zapol')).toBeVisible();
        await expect(page.locator('#tz-vec-nast-d')).toBeHidden();
        await expect(page.locator('#tz-vec-kedy')).not.toContainText('kW');
        await page.keyboard.press('Escape');
        // Nastavenie: zásuvka práčky sa ozvala, skript pre sušičku.
        // Nastavenie: každá zásuvka pod svojím spotrebičom, umývačka (vypnutá) zásuvku nemá (L1).
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        // R2: pod menom len to, čo stojí za reč - práčka beží, nepripojená zásuvka sušičky až v okne.
        await expect(page.locator('#ns-doma [data-ns-okno="pracka"]')).toContainText(DOMA_TEXTS.bezi(2100));
        await expect(page.locator('#ns-doma [data-ns-okno="susicka"]')).not.toContainText(DOMA_TEXTS.nepripojena);
        await expect(page.locator('#ns-doma [data-ns-okno="umyvacka"]')).toHaveCount(0);
        await page.locator('#ns-doma [data-ns-okno="pracka"]').click();
        await expect(page.locator('#ns-zasuvka-stav')).toHaveText(/^ozvala sa o \d\d:\d\d$/);
        await expect(page.locator('#ns-okno-oznam [data-oznam="zasuvka"]')).toHaveAttribute('aria-checked', 'false');
        await page.keyboard.press('Escape');
        await page.locator('#ns-doma [data-ns-okno="susicka"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Sušička');
        await expect(page.locator('#ns-zasuvka-h')).toHaveText(DOMA_TEXTS.pripojenie.zasuvka);
        await expect(page.locator('#ns-zasuvka-stav')).toHaveText(ZASUVKA_NAST_TEXTS.nikdy);
        await page.locator('#ns-zasuvka-skript').click();
        await expect(page.locator('#ns-zasuvka-sprava')).toHaveText(ZASUVKA_NAST_TEXTS.hotovo[0]);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(
            skriptZasuvky({ url: WORKER_SPOTREBIC_URL, pecat: PECAT_ZASUVKY, vec: 'susicka' }),
        );
        await expect(page.locator('#ns-zasuvka-kroky li')).toHaveCount(ZASUVKA_NAST_TEXTS.kroky.length);
        await page.locator('#ns-okno').screenshot({ path: test.info().outputPath('zasuvka-nastavenie.png') });
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        // Vypnutá sušička svoje okno stratí (L1).
        await page.keyboard.press('Escape');
        await page.locator('#ns-doma [data-device="susicka"]').click();
        await expect(page.locator('#ns-doma [data-ns-okno="susicka"]')).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('vlastné zásuvky: pridať, otvoriť, skript, premenovať a odstrániť v okne Zásuvky', async ({ page }) => {
        // docs/navrhy/spotrebice-vlastne.html, Kolo 4. Worker podvrhnutý: drží zoznam a mení ho ako Durable Object.
        const T = ZASUVKY_NAST_TEXTS;
        const zas = (/** @type {string} */ k, /** @type {string} */ n, /** @type {number | null} */ at) => ({
            k,
            n,
            od: 0,
            at,
            w: 0,
            body: [],
            dnes: null,
            dni: [],
        });
        let zoznam = [zas('aaaa0001', 'Kávovar', FIXED_NOW.getTime() - 4 * 3600000)];
        let dalsi = 2;
        await page.route(WORKER_ZASUVKY_URL, (route) => {
            const a = JSON.parse(route.request().postData() ?? '{}').akcia;
            if (a?.a === 'pridaj' && zoznam.some((z) => z.n.toLowerCase() === a.n.toLowerCase()))
                return route.fulfill({ status: 409, json: { zasuvky: zoznam, chyba: 'meno' } });
            if (a?.a === 'pridaj') zoznam = [...zoznam, zas(`aaaa000${dalsi++}`, a.n, null)];
            if (a?.a === 'premenuj') zoznam = zoznam.map((z) => (z.k === a.k ? { ...z, n: a.n } : z));
            if (a?.a === 'zmaz') zoznam = zoznam.filter((z) => z.k !== a.k);
            return route.fulfill({ json: { zasuvky: zoznam } });
        });
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ t) => /** @type {any} */ ((window.__schranka = t), Promise.resolve()) },
            });
        });
        await page.route(WORKER_BOJLER_PECAT_URL, (route) => route.fulfill({ json: { pecat: PECAT_ZASUVKY } }));
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['zasuvky']))]);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        const riadok = page.locator('#ns-doma [data-ns-okno="zasuvky"]');
        await expect(riadok).toContainText('1 · Kávovar sa neozýva');
        await riadok.click();
        await expect(page.locator('#ns-okno-title')).toHaveText(T.nazov);
        await expect(page.locator('#ns-zasuvky-intro')).toHaveText(T.intro);
        await expect(page.locator('#ns-okno-oznam-h')).toBeHidden();
        await expect(page.locator('#ns-zasuvka')).toBeHidden();
        // Pridať: prázdne meno neprejde, nové áno, rovnaké meno znova nie.
        await page.locator('#ns-zasuvky-pridat').click();
        await expect(page.locator('#ns-zasuvky-sprava')).toHaveText(T.chyba.zle);
        await page.locator('#ns-zasuvky-meno').fill('  Rúra ');
        await page.locator('#ns-zasuvky-pridat').click();
        await expect(page.locator('#ns-zasuvky-sprava')).toHaveText(T.pridana[0]('Rúra'));
        await expect(page.locator('#ns-zasuvky-meno')).toHaveValue('');
        await expect(page.locator('#ns-zasuvky-zoznam [data-ns-okno]')).toHaveText([/Kávovar.*neozýva sa od/, /Rúra.*ešte sa neozvala/]);
        await page.locator('#ns-zasuvky-meno').fill('rúra');
        await page.locator('#ns-zasuvky-meno').press('Enter');
        await expect(page.locator('#ns-zasuvky-sprava')).toHaveText(T.chyba.meno);
        await expect(page.locator('#ns-zasuvky-sprava')).toHaveClass(/err/);
        await page.locator('#ns-okno').screenshot({ path: test.info().outputPath('zasuvky-okno.png') });
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        // Otvoriť zásuvku: skript s jej kľúčom a menom, premenovanie.
        await page.locator('#ns-zasuvky-zoznam [data-ns-okno="zv:aaaa0002"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Rúra');
        await expect(page.locator('#ns-zasuvky')).toBeHidden();
        await expect(page.locator('#ns-vlastna-stav')).toHaveText(T.nikdy);
        await expect(page.locator('#ns-vlastna-ucenie')).toHaveText(T.ucenieDni(0));
        await expect(page.locator('#ns-zasuvky-sprava')).toBeHidden();
        await page.locator('#ns-vlastna-skript').click();
        await expect(page.locator('#ns-vlastna-skript-sprava')).toHaveText(ZASUVKA_NAST_TEXTS.hotovo[0]);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(
            skriptVlastnej({ url: WORKER_ZASUVKA_URL, pecat: PECAT_ZASUVKY, kluc: 'aaaa0002', meno: 'Rúra' }),
        );
        await expect(page.locator('#ns-vlastna-kroky li')).toHaveCount(T.kroky.length);
        await page.locator('#ns-vlastna-meno').fill('Pekáreň');
        await page.locator('#ns-vlastna-premenovat').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Pekáreň');
        await page.locator('#ns-okno').screenshot({ path: test.info().outputPath('zasuvka-vlastna.png') });
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        // Zatvorenie vedie na zoznam, nie von.
        await page.keyboard.press('Escape');
        await expect(page.locator('#ns-okno-title')).toHaveText(T.nazov);
        await expect(page.locator('#ns-zasuvky-zoznam [data-ns-okno]')).toHaveText([/Kávovar/, /Pekáreň/]);
        // Odstrániť: najprv sa pýta, „Nechať“ nič nespraví, „Áno“ odstráni a vráti na zoznam.
        await page.locator('#ns-zasuvky-zoznam [data-ns-okno="zv:aaaa0002"]').click();
        await page.locator('#ns-vlastna-zmaz').click();
        await expect(page.locator('#ns-vlastna-naozaj-t')).toHaveText(T.naozaj);
        await page.locator('#ns-vlastna-nie').click();
        await expect(page.locator('#ns-vlastna-naozaj')).toBeHidden();
        await page.locator('#ns-vlastna-zmaz').click();
        await page.locator('#ns-vlastna-ano').click();
        await expect(page.locator('#ns-okno-title')).toHaveText(T.nazov);
        await expect(page.locator('#ns-zasuvky-zoznam [data-ns-okno]')).toHaveText([/Kávovar/]);
        // Späť z okna Zásuvky zavrie okno.
        await page.keyboard.press('Escape');
        await expect(page.locator('#ns-okno')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('vlastné zásuvky na karte Teraz: dlaždica, panel so zoznamom a panel jednej zásuvky', async ({ page }) => {
        // docs/navrhy/spotrebice-vlastne.html, Kolo 4, variant 2. FIXED_NOW je 13:00 miestneho času.
        const t = FIXED_NOW.getTime();
        const hod = (/** @type {Record<number, number>} */ m) => Array.from({ length: 24 }, (_, i) => m[i] ?? 0);
        const body = /** @type {Array<[number, number]>} */ (Array.from({ length: 30 }, (_, i) => [630 + i * 5, i < 4 ? 1800 : 620]));
        const zasuvky = [
            {
                k: 'aaaa0001',
                n: 'Pekáreň',
                od: 0,
                at: t - 60000,
                w: 620,
                body,
                dnes: { h: hod({ 10: 600, 11: 620, 12: 620 }), s: hod({ 10: 500, 11: 620, 12: 400 }) },
                dni: [{ d: '2026-09-03', wh: 1500, s: 900 }],
            },
            { k: 'aaaa0002', n: 'Kávovar', od: 0, at: t - 3 * 3600000, w: 0, body: [], dnes: { h: hod({ 7: 60 }), s: hod({}) }, dni: [] },
        ];
        await page.route(WORKER_ZASUVKY_URL, (route) => route.fulfill({ json: { zasuvky } }));
        // Len pri prvom načítaní - na konci testu sa voľba zmení a stránka obnoví.
        await page.addInitScript(
            ([k, v]) => localStorage.getItem(k) || localStorage.setItem(k, v),
            [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['zasuvky']))],
        );
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dl = page.locator('#tz-co [data-vec="zasuvky"]');
        await expect(dl).toHaveAttribute('data-stlpec', 'p');
        const d = /** @type {NonNullable<ReturnType<typeof zasuvkyDlazdica>>} */ (
            zasuvkyDlazdica(zasuvky, FIXED_NOW, 'Europe/Bratislava', OWNER.tariff)
        );
        await expect(dl.locator('.velky')).toHaveText(`${d.velky} ${d.za}`);
        await expect(dl.locator('.mv > span')).toHaveText(d.mv.map((m) => m.t));
        // Kávovar mlčí: jantárový rám s výkričníkom.
        await expect(dl).toHaveAttribute('data-tone', 'chyba');
        await expect(dl.locator('[data-varovanie]')).toHaveCount(1);
        await dl.screenshot({ path: test.info().outputPath('zasuvky-dlazdica.png') });
        await dl.click();
        const p = /** @type {NonNullable<ReturnType<typeof zasuvkyPanel>>} */ (
            zasuvkyPanel(zasuvky, FIXED_NOW, 'Europe/Bratislava', OWNER.tariff)
        );
        await expect(page.locator('#tz-zasuvky-ttl')).toHaveText(TERAZ_ZASUVKY_TEXTS.meno);
        await expect(page.locator('#tz-zasuvky-pod')).toHaveText(p.pod);
        await expect(page.locator('#tz-zasuvky-velke')).toHaveText(p.velke);
        await expect(page.locator('#tz-zasuvky-graf .au-krivka')).toHaveCount(1);
        await expect(page.locator('#tz-zasuvky-zoznam [data-zv]')).toHaveText([/Pekáreň.*620 W/, /Kávovar.*mlčí/]);
        await expect(page.locator('#tz-zasuvky-energia .pn-en-n b')).toHaveText(p.spolu);
        await page.locator('#tz-zasuvky-sheet').screenshot({ path: test.info().outputPath('zasuvky-panel.png') });
        expect((await new AxeBuilder({ page }).include('#tz-zasuvky-sheet').analyze()).violations).toEqual([]);
        // Panel jednej zásuvky; zatvorenie vedie na zoznam, ďalšie zavrie panel.
        await page.locator('#tz-zasuvky-zoznam [data-zv="zv:aaaa0001"]').click();
        const j = /** @type {NonNullable<ReturnType<typeof zasuvkaPanel>>} */ (
            zasuvkaPanel(zasuvky, 'aaaa0001', FIXED_NOW, 'Europe/Bratislava', OWNER.tariff)
        );
        await expect(page.locator('#tz-zasuvky-ttl')).toHaveText('Pekáreň');
        await expect(page.locator('#tz-zasuvky-pod')).toHaveText(j.pod);
        await expect(page.locator('#tz-zasuvky-veta')).toHaveText(j.veta);
        await expect(page.locator('#tz-zasuvky-zoznam [data-zv]')).toHaveCount(0);
        await page.locator('#tz-zasuvky-dni-d summary').click();
        await expect(page.locator('#tz-zasuvky-dni .pn-dni-st span')).toHaveCount(14);
        await page.locator('#tz-zasuvky-sheet').screenshot({ path: test.info().outputPath('zasuvka-panel.png') });
        expect((await new AxeBuilder({ page }).include('#tz-zasuvky-sheet').analyze()).violations).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(page.locator('#tz-zasuvky-ttl')).toHaveText(TERAZ_ZASUVKY_TEXTS.meno);
        await page.keyboard.press('Escape');
        await expect(page.locator('#tz-zasuvky-sheet')).toBeHidden();
        // Bez Zásuviek v Čo máš doma (a bez zásuvky, ktorá sa ozýva) dlaždica nie je.
        zasuvky[0].at = t - 3 * 3600000;
        await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ devices: [], v: 2 })), DOMA_STORAGE_KEY);
        await page.reload();
        await expect(page.locator('#tz-co')).toBeVisible();
        await expect(dl).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('učenie vo Workeri: model príde hotový, prvý dopyt nesie dáta telefónu, „Začať odznova“ ide Workeru', async ({ page }) => {
        // docs/navrhy/ucenie-vo-workeri.html: Worker podvrhnutý modelom, ktorý by sa telefón sám nenaučil (12 dní).
        const d = '2026-09-05';
        const vcera = '2026-09-04';
        const hod = (/** @type {number | null} */ x) => Array.from({ length: 24 }, () => x);
        const snimkaVcera = { d: vcera, m: 360, k: hod(1), c: hod(20), t: 12 };
        const behVcera = { id: 'pracka', d: vcera, m: 600, k: 720 };
        await page.addInitScript(
            ([kluce, hodnoty]) => kluce.forEach((k, i) => localStorage.getItem(k) || localStorage.setItem(k, hodnoty[i])),
            [
                [DOMA_STORAGE_KEY, PREDPOVED_HIST_STORAGE_KEY, BEHY_HIST_STORAGE_KEY, UCENIE_OD_STORAGE_KEY],
                [JSON.stringify(domaToStored(['pracka'])), JSON.stringify([snimkaVcera]), JSON.stringify([behVcera]), '2026-08-01'],
            ],
        );
        const model = { ...naucene({ dni: [], snimky: [], behy: [], today: d, od: null }), dni: 12 };
        // Zamračené naučené od 9:00 do 11:00, jasno a polojasno ešte nie.
        model.oprava[2].splice(9, 3, 0.7, 0.9, 1.1);
        /** @type {any[]} */ const dopyty = [];
        await page.route(WORKER_UCENIE_URL, (route) => {
            const telo = JSON.parse(route.request().postData() ?? '{}');
            dopyty.push(telo);
            return route.fulfill({ json: { ucenie: { ...model, od: telo.odznova ? d : null } } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect.poll(() => dopyty.length).toBe(1);
        // Prvýkrát telefón pošle všetko, čo sa naučil sám: snímky (aj dnešnú), behy a od kedy sa učí.
        expect(dopyty[0].pecat).toBe(NB_ZDROJ.pecat);
        expect(dopyty[0].snimky.map((/** @type {any} */ s) => s.d)).toEqual([vcera, d]);
        expect(dopyty[0].behy).toEqual([behVcera]);
        expect(dopyty[0].od).toBe('2026-08-01');
        await page.locator('#nav-nastavenie').click();
        const ucenie = page.locator('#ns-fold-ucenie');
        if ((await ucenie.getAttribute('aria-expanded')) !== 'true') await ucenie.click();
        await expect(page.locator('#ns-ucenie-dni'), 'model od Workera, nie z telefónu').toHaveText(UCENIE_TEXTS.dni(12));
        // Grafy s osami a vetou, zbalené Ako sa appka učí (V2); dieliky dní len kým sa neučí (D).
        await expect(page.locator('#ns-ucenie-postup')).toBeHidden();
        // Súhrn nad grafmi (docs/navrhy/nastavenie-ucenie-suhrn.html): veta a riadky tabuľky z toho istého modelu.
        const suhrn = ucenieSekcia({ ucenie: model, doma: ['pracka'], spolocne: true, hranica: null }).suhrn;
        await expect(page.locator('#ns-ucenie-suhrn .ns-ucenie-veta')).toHaveText(suhrn?.veta ?? '');
        await expect(page.locator('#ns-ucenie-suhrn tbody th')).toHaveText(suhrn?.riadky.map((r) => r.nazov) ?? []);
        await expect(page.locator('#ns-ucenie-suhrn tbody td:last-child')).toHaveText(suhrn?.riadky.map((r) => r.naucene) ?? []);
        await expect(page.locator('#ns-ucenie-grafy .ns-ucenie-veta')).toHaveText([UCENIE_TEXTS.strechaVeta, UCENIE_TEXTS.domVeta]);
        const strecha = page.locator('#ns-ucenie-grafy figure').first();
        await expect(strecha.locator('text')).toHaveText(['+50 %', '0 %', '−50 %', '7', '12', '17 h']);
        await expect(strecha.locator('li')).toHaveText(['Jasno – málo dní', 'Polojasno – málo dní', 'Zamračené']);
        await expect(strecha.locator('polyline')).toHaveCount(1);
        await expect(strecha.locator('circle[data-k="2"]')).toHaveCount(3);
        await expect(page.locator('#ns-ucenie-kroky li')).toHaveText(UCENIE_TEXTS.ako.kroky);
        await expect(page.locator('#ns-ucenie-kroky')).toBeHidden();
        await page.locator('#ns-ucenie-ako-h').click();
        await expect(page.locator('#ns-ucenie-kroky')).toBeVisible();
        // Obnova dát v ten istý deň sa Workera nepýta znova.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        // Najprv potvrdenie (docs/navrhy/nastavenie-ucenie-vysvetlenie.html, P1): Nechať tak ani Späť nič nepošlú.
        const okno = page.locator('#ns-odznova-sheet');
        await page.locator('#ns-ucenie-odznova').click();
        await expect(okno).toBeVisible();
        await expect(page.locator('#ns-odznova-text')).toHaveText(
            ucenieSekcia({ ucenie: model, doma: [], spolocne: true, hranica: null }).okno.text,
        );
        await page.locator('#ns-odznova-cancel').click();
        await expect(okno).toBeHidden();
        await page.locator('#ns-ucenie-odznova').click();
        await page.goBack();
        await expect(okno).toBeHidden();
        await expect(page.locator('#ns-ucenie-dni'), 'Späť ostane v Nastavení').toBeVisible();
        expect(dopyty.length, 'bez potvrdenia nič neodišlo').toBe(1);
        await page.locator('#ns-ucenie-odznova').click();
        await page.locator('#ns-odznova-ok').click();
        await expect(okno).toBeHidden();
        await expect.poll(() => dopyty.length).toBe(2);
        // Ďalej len dnešná snímka a „Začať odznova“ pre celú domácnosť.
        expect(dopyty[1].odznova).toBe(true);
        expect(dopyty[1].behy).toBeUndefined();
        expect(dopyty[1].snimky.map((/** @type {any} */ s) => s.d)).toEqual([d]);
        await expect
            .poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), UCENIE_WORKER_STORAGE_KEY))
            .toMatchObject({ d, z: NB_ZDROJ.nazov, s: true, n: true, o: false, model: { od: d } });
        expect(errors).toEqual([]);
    });

    test('učenie: klíma od Workera má v Nastavení krivku, čiaru stropu a vetu „klíma nestačí“ (docs/navrhy/ucenie-klima.html, S3)', async ({
        page,
    }) => {
        const d = '2026-09-05';
        const vzor = /** @type {import('../../shared/ucenie.js').NaucenaKlima} */ ({
            ua: 0.3,
            zaklad: 16,
            maxW: 0,
            b: 0,
            oprava: 0,
            vcera: null,
            body: [],
            dni: 0,
        });
        // Dni ob deň (bez zotrvačnosti) so spotrebou podľa vzoru: dom 0,3 kW na stupeň pod 16 °C.
        const klima = [-2, 0, 2, 4, 6, 8, 10].map((t, i) => {
            const e = Math.round(klimaWh(vzor, t));
            return { d: addDays(d, -1 - 2 * i), e, c: 0, h: Array(24).fill(Math.round(e / 24)), t, n: 288, s: null, p: true };
        });
        const model = { ...naucene({ dni: [], snimky: [], behy: [], today: d, od: null, klima }), dni: 12 };
        // Telefón má dnešný model so starou klímou (priamka spred C + B) - nový si musí vypýtať hneď, nie až zajtra.
        const stara = {
            d,
            z: NB_ZDROJ.nazov,
            s: true,
            n: true,
            o: false,
            model: { ...model, klima: { a: 600, zaklad: 18, b: 0, oprava: 0, tvar: Array(24).fill(1 / 24), body: [], dni: 7 } },
        };
        await page.addInitScript(
            ([kluce, hodnoty]) => kluce.forEach((k, i) => localStorage.getItem(k) || localStorage.setItem(k, hodnoty[i])),
            [
                [DOMA_STORAGE_KEY, UCENIE_WORKER_STORAGE_KEY],
                [JSON.stringify(domaToStored(['klima'])), JSON.stringify(stara)],
            ],
        );
        let dopyty = 0;
        await page.route(WORKER_UCENIE_URL, (route) => {
            dopyty++;
            return route.fulfill({ json: { ucenie: model } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect.poll(() => dopyty, 'model so starou klímou si telefón vypýta znova').toBe(1);
        await page.locator('#nav-nastavenie').click();
        const ucenie = page.locator('#ns-fold-ucenie');
        if ((await ucenie.getAttribute('aria-expanded')) !== 'true') await ucenie.click();
        const g = ucenieSekcia({ ucenie: model, doma: ['klima'], spolocne: true, hranica: null }).grafy?.klima;
        const graf = page.locator('#ns-ucenie-grafy figure').filter({ hasText: UCENIE_TEXTS.klima });
        await expect(graf.locator('.ns-ucenie-veta')).toHaveText(g?.veta ?? '');
        await expect(graf.locator('.ns-ucenie-veta')).toContainText('klíma nestačí');
        await expect(graf.locator('line.strop')).toHaveAttribute('x1', String(g?.strop?.x));
        await expect(graf.locator('polyline')).toHaveAttribute('points', g?.ciara ?? '');
        await graf.screenshot({ path: test.info().outputPath('klima-graf.png') });
        expect(errors).toEqual([]);
    });

    test('učenie: dnešný model bez klímy, ktorú domácnosť má, si telefón vypýta znova (najviac raz za hodinu)', async ({ page }) => {
        const d = '2026-09-05';
        const klima = [-2, 0, 2, 4, 6].map((t, i) => {
            const e = 20000 - 1000 * t;
            return { d: addDays(d, -1 - 2 * i), e, c: 0, h: Array(24).fill(Math.round(e / 24)), t, n: 288, s: null, p: true };
        });
        const sKlimou = { ...naucene({ dni: [], snimky: [], behy: [], today: d, od: null, klima }), dni: 12 };
        // Model prišiel ráno, skôr než Worker mal dni klímy (10. 12. 2026).
        const bez = { d, z: NB_ZDROJ.nazov, s: true, n: true, o: false, model: { ...sKlimou, klima: null } };
        await page.addInitScript(
            ([kluce, hodnoty]) => kluce.forEach((k, i) => localStorage.getItem(k) || localStorage.setItem(k, hodnoty[i])),
            [
                [DOMA_STORAGE_KEY, UCENIE_WORKER_STORAGE_KEY],
                [JSON.stringify(domaToStored(['klima'])), JSON.stringify(bez)],
            ],
        );
        let dopyty = 0;
        await page.route(WORKER_UCENIE_URL, (route) => {
            dopyty++;
            return route.fulfill({ json: { ucenie: sKlimou } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect.poll(() => dopyty).toBe(1);
        await expect
            .poll(() =>
                page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.model?.klima?.ua ?? null, UCENIE_WORKER_STORAGE_KEY),
            )
            .toBe(sKlimou.klima?.ua);
        // Ďalšia obnova dát už nič nepýta - model klímu má.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await page.waitForTimeout(500);
        expect(dopyty).toBe(1);
        expect(errors).toEqual([]);
    });

    test('ručný režim: prepínač v paneli Bojler dnes uloží režim a dlaždica prestane radiť', async ({ page }) => {
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        /** @type {any[]} */ const ulozene = [];
        let zlyhaj = false;
        await page.route(WORKER_BOJLER_REZIM_URL, (route) => {
            const telo = JSON.parse(route.request().postData() ?? '{}');
            ulozene.push(telo);
            return zlyhaj
                ? route.fulfill({ status: 503, json: { chyba: 'server' } })
                : route.fulfill({ json: { ok: true, bojler: { ...BOJLER_INFO, rucne: telo.rucne } } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: BOJLER_INFO });
        const R = TERAZ_BOJLER_TEXTS.rezim;
        await page.locator('#tz-dlazdice [data-vec="bojler"]').click();
        // Čo riadi bojler je v zbalenom Nastavení (docs/navrhy/teraz-panely-zladenie.html, C).
        await page.locator('#tz-bojler-nast-d summary').click();
        const appka = page.locator('[data-bojler-rezim="appka"]');
        const rucne = page.locator('[data-bojler-rezim="rucne"]');
        await expect(appka).toHaveText(R.appka);
        await expect(appka).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#tz-bojler-rezim-t')).toHaveText(R.popisAppka);
        await expect(page.locator('#tz-bojler-rezim')).toHaveAttribute('data-rucne', 'false');
        await rucne.click();
        await expect(rucne).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('#tz-bojler-rezim'), 'biela plocha prejde pod Shelly').toHaveAttribute('data-rucne', 'true');
        // Worker uložil: na chvíľu zelené „Uložené“ namiesto popisu, potom sa popis vráti sám.
        const ok = page.locator('#tz-bojler-rezim-ok');
        await expect(ok).toBeVisible();
        await expect(ok).toHaveText(R.ulozene(true));
        await expect(page.locator('#tz-bojler-rezim-t')).toBeHidden();
        await expect(ok).toBeHidden();
        await expect(page.locator('#tz-bojler-rezim-t')).toHaveText(R.popisRucne);
        expect(ulozene).toEqual([{ pecat: NB_ZDROJ.pecat, rucne: true }]);
        const info = { ...BOJLER_INFO, rucne: true };
        await expect(page.locator('#tz-bojler-pod')).toHaveText(bojlerDetail(info, FIXED_NOW, SITE.timezone).pod);
        expect((await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze()).violations).toEqual([]);
        // Obnovenie stránky pred ďalším meraním: režim drží (uložený rytmus nesie nový stav bojlera).
        await page.reload();
        await expect(page.locator('#tz-dlazdice [data-vec="bojler"]')).toHaveAttribute('data-tone', 'tiche');
        await page.locator('#tz-dlazdice [data-vec="bojler"]').click();
        await expect(page.locator('#tz-bojler-nast-v')).toHaveText(R.riadi(true));
        await page.locator('#tz-bojler-nast-d summary').click();
        await expect(rucne).toHaveAttribute('aria-pressed', 'true');
        // Nepodarí sa uložiť: prepínač sa vráti a povie to.
        zlyhaj = true;
        await appka.click();
        await expect(page.locator('#tz-bojler-rezim-chyba')).toHaveText(R.chyba);
        await expect(ok, 'neuložené nepotvrdí').toBeHidden();
        await expect(rucne).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Escape');
        const t = bojlerDlazdica(info, FIXED_NOW, SITE.timezone);
        const dl = page.locator('#tz-dlazdice [data-vec="bojler"]');
        await expect(dl).toHaveAttribute('data-tone', 'tiche');
        await expect(dl).toContainText(t.meno);
        // Na oko len čísla so značkami, slová má čítačka (docs/navrhy/teraz-dlazdice-cisla.html, B).
        await expect(dl.locator('.mv > span')).toHaveText(t.mv.map((x) => x.t));
        await expect(dl.locator('.mv ~ .sr')).toHaveText(t.odr.map((x) => `, ${x}`).join(''));
        // Ručný režim dlaždica nehovorí (značka pri ikone zrušená 26. 11. 2026), povie ho panel Bojler dnes.
        await expect(dl.locator('.dl-ico > :not(.vi)')).toHaveCount(0);
        await expect(dl).not.toContainText('ručne');
        expect(errors).toEqual([]);
    });

    test('denník dňa (docs/navrhy/bojler-hlasky.html, U3 + R1 + F2): v zbalenej časti Prečo dnešné zmeny s dôvodom', async ({ page }) => {
        const m = Math.floor(FIXED_NOW.getTime() / 60000);
        /** @type {import('../../shared/bojler-m2.js').ZaznamM2[]} */
        const historia = [
            [m - 26 * 60, 40, 300, 0, 'caka'],
            [m - 24 * 60, 45, 310, 1, 'plan'],
            [m - 20 * 60, 98, 640, 0, 'plny'],
            [m - 90, 30, 200, 1, 'plan'],
            [m - 30, 70, 450, 0, 'caka'],
        ];
        const info = { ...BOJLER_INFO, rucne: false, historia };
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: info });
        await page.locator('#tz-dlazdice [data-vec="bojler"]').click();
        const h = /** @type {NonNullable<ReturnType<typeof bojlerDetail>['dennik']>} */ (
            bojlerDetail(info, FIXED_NOW, SITE.timezone).dennik
        );
        const d = page.locator('#tz-bojler-preco-d');
        await expect(d).toBeVisible();
        await expect(page.locator('#tz-bojler-preco-n')).toHaveText(h.nazov);
        // Predvolene zbalená.
        await expect(page.locator('.bj-dennik')).toBeHidden();
        await d.locator('summary').click();
        await expect(page.locator('.bj-dennik li')).toHaveCount(h.riadky.length);
        const prvy = /** @type {{ cas: string, co: string, preco: string }} */ (h.riadky.find((r) => !('cara' in r)));
        await expect(page.locator('.bj-dennik li').filter({ hasText: prvy.preco }).first()).toContainText(prvy.co);
        expect((await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze()).violations).toEqual([]);
        await d.scrollIntoViewIfNeeded();
        await page.locator('#tz-bojler-sheet').screenshot({ path: test.info().outputPath('bojler-historia.png') });
        expect(errors).toEqual([]);
    });

    test('termín a teplá voda (docs/navrhy/bojler-m2.html): čiara a texty v paneli, oznámenie, Istota do, objem a režim v Nastavení', async ({
        page,
    }) => {
        const termin = {
            min: 960,
            objem: null,
            rychlost: 8,
            zdroj: 'odhad',
            najneskor: 765,
            stvrte: [],
            od: 780,
            dohreje: 1005,
            nasilu: true,
            nestihla: false,
            hotova: false,
        };
        const info = { ...BOJLER_INFO, rucne: false, voda: { t: 46, at: FIXED_NOW.getTime() - 60000 }, termin };
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DOMA_STORAGE_KEY, JSON.stringify(domaToStored(['bojler']))]);
        await page.addInitScript(
            ([k, v]) => localStorage.setItem(k, v),
            [TEPLOMER_STORAGE_KEY, JSON.stringify({ on: true, ip: '10.10.10.50' })],
        );
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, bojler: info });
        await page.locator('#tz-dlazdice [data-vec="bojler"]').click();
        const d = bojlerDetail(/** @type {any} */ (info), FIXED_NOW, SITE.timezone);
        await expect(page.locator('#tz-bojler-pod')).toHaveText(d.pod);
        await expect(page.locator('#tz-bojler-pod')).toHaveText('Hreje, aby stihol 16:00 · 2,2 kW');
        await expect(page.locator('#tz-bojler-veta')).toHaveText(d.veta);
        await expect(page.locator('#tz-bojler-pas .bj-termin b')).toHaveText('16:00');
        await page.locator('#tz-bojler-nast-d summary').click();
        await expect(page.locator('#tz-bojler-nast-v')).toHaveText('riadi Ray-mon · do 16:00');
        await expect(page.locator('#tz-bojler-termin-oznam-t')).toHaveText('Oznámiť, keď voda nestihne 16:00');
        await expect(page.locator('#tz-bojler-termin-oznam')).toHaveAttribute('aria-checked', 'false');
        expect((await new AxeBuilder({ page }).include('#tz-bojler-sheet').analyze()).violations).toEqual([]);
        await page.locator('#tz-bojler-sheet').screenshot({ path: test.info().outputPath('bojler-termin.png') });
        await page.keyboard.press('Escape');
        // Nastavenie › Teplá voda: Istota do o krok neskôr ide Workeru s objemom, režimom a Pri slnku najviac.
        /** @type {unknown[]} */ const poslane = [];
        await page.route(WORKER_BOJLER_TERMIN_URL, (route) => {
            const b = JSON.parse(route.request().postData() ?? '{}');
            poslane.push([b.termin, b.objem, b.rezim, b.slnkoC, b.najnizsiaC]);
            return route.fulfill({ json: { ok: true, bojler: { ...info, termin: { ...termin, min: b.termin, objem: b.objem } } } });
        });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        await page.locator('#ns-doma [data-ns-okno="bojler"]').click();
        const riadok = page.locator('#ns-termin');
        await expect(riadok.locator('.prah-v')).toHaveText(['45 °C', 'nezadaný', '16:00', '75 °C']);
        await riadok.locator('[data-termin="1"]').click();
        await expect(riadok.locator('.prah-v')).toHaveText(['45 °C', 'nezadaný', '16:30', '75 °C']);
        expect(poslane).toEqual([[990, null, 'istota', 75, 45]]);
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        await page.locator('#ns-okno').screenshot({ path: test.info().outputPath('nastavenie-termin.png') });
        // Objem z nezadaného 150 l, Len učenie skryje čas (Worker bez M2 režim nevráti - appka ho drží, kým nepotvrdí).
        await riadok.locator('[data-objem="1"]').click();
        await expect(riadok.locator('.prah-v').nth(1)).toHaveText('150 l');
        await riadok.locator('[data-slnko="-1"]').click();
        // Najnižšia teplota (docs/navrhy/bojler-najnizsia.html) o krok vyššie - Worker bez M2 ju (ani Pri slnku najviac)
        // nevráti, appka ide od predvolených.
        await riadok.locator('[data-najnizsia="1"]').click();
        await expect.poll(() => poslane.length).toBe(4);
        expect(poslane).toEqual([
            [990, null, 'istota', 75, 45],
            [990, 150, 'istota', 75, 45],
            [990, 150, 'istota', 70, 45],
            [990, 150, 'istota', 75, 50],
        ]);
        expect(errors).toEqual([]);
    });
});

test.describe('klimatizácia Daikin (docs/navrhy/klima-daikin.html)', () => {
    const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
    const PECAT_SHELLY = 'v1.Shelly0123456789abcdefgh';
    const t = FIXED_NOW.getTime();
    const hod = (/** @type {number} */ n) => Array.from({ length: 24 }, (_, i) => (i < n ? 12 : 0)).join('/');
    const nuly = Array.from({ length: 24 }, () => 0).join('/');
    const teraz = localMinutes(FIXED_NOW, SITE.timezone);
    /** Stav, ako ho dá Worker: skutočné odpovede adaptéra, body za posledné 3 hodiny, pred minútou. */
    const KLIMA = {
        ...zHlasenia(
            {
                s: 'ret=OK,htemp=22.0,hhum=-,otemp=2.0,err=0,cmpfreq=68,mompow=12',
                c: 'ret=OK,pow=1,mode=4,stemp=23.5,f_rate=A,f_dir=0',
                d: `ret=OK,curr_day_heat=${hod(Math.floor(teraz / 60))},prev_1day_heat=${hod(24)},curr_day_cool=${nuly},prev_1day_cool=${nuly}`,
                w: 'ret=OK,week_heat=129/267/198/174/153/96/86/97/107/136/155/167/174/153,week_cool=0/0/0/0/0/0/0/0/0/0/0/0/0/0',
                t: 'ret=OK,today_runtime=677',
                r:
                    'ret=OK,curr_year_heat=8513/6343/3448/1976/415/0/0/0/30/1330/3748/0,prev_year_heat=8447/7887/4258/1839/1033/0/0/0/77/1808/4410/6824,' +
                    'curr_year_cool=0/0/0/3/9/229/121/690/6/0/0/0,prev_year_cool=0/0/0/5/7/12/12/20/8/1/0/0',
                b: 'ret=OK,ver=4_2_303,radio1=-56',
            },
            null,
            t - 60000,
            SITE.timezone,
        ),
        body: Array.from({ length: 37 }, (_, i) => [teraz - (36 - i) * 5, 21.6 + (i % 4) * 0.1, 1 + i / 36, 1200]),
        zdroje: Array.from({ length: 24 }, (_, i) => (i >= 9 && i < 12 ? [600, 600] : null)),
    };

    test('učenie: klíma, ktorej Shelly sa ozýva, hoci nie je v Čo máš doma - telefón si model s ňou vypýta a Nastavenie ju ukáže', async ({
        page,
    }) => {
        const d = localDateKey(FIXED_NOW, SITE.timezone);
        const dniK = [-2, 0, 2, 4, 6].map((tc, i) => {
            const e = 20000 - 1000 * tc;
            return { d: addDays(d, -1 - 2 * i), e, c: 0, h: Array(24).fill(Math.round(e / 24)), t: tc, n: 288, s: null, p: true };
        });
        const sKlimou = { ...naucene({ dni: [], snimky: [], behy: [], today: d, od: null, klima: dniK }), dni: 12 };
        const bez = { d, z: NB_ZDROJ.nazov, s: true, n: true, o: false, model: { ...sKlimou, klima: null } };
        await page.addInitScript(
            ([kluce, hodnoty]) => kluce.forEach((k, i) => localStorage.getItem(k) || localStorage.setItem(k, hodnoty[i])),
            [
                [DOMA_STORAGE_KEY, UCENIE_WORKER_STORAGE_KEY],
                [JSON.stringify(domaToStored(['pracka'])), JSON.stringify(bez)],
            ],
        );
        await page.route(WORKER_KLIMA_STAV_URL, (route) => route.fulfill({ json: { klima: KLIMA } }));
        let dopyty = 0;
        await page.route(WORKER_UCENIE_URL, (route) => {
            dopyty++;
            return route.fulfill({ json: { ucenie: sKlimou } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect(page.locator('#tz-dlazdice [data-vec="klima"]')).toBeVisible();
        // Stav klímy príde s obnovou dát - pri ďalšej sa telefón Workera spýta.
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await expect.poll(() => dopyty).toBe(1);
        await page.locator('#nav-nastavenie').click();
        const ucenie = page.locator('#ns-fold-ucenie');
        if ((await ucenie.getAttribute('aria-expanded')) !== 'true') await ucenie.click();
        await expect(page.locator('#ns-ucenie-grafy figure').filter({ hasText: UCENIE_TEXTS.klima })).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('dlaždica Klíma pod autom, biely kruh, panel s grafom, 14 dňami, rokom a podrobnosťami', async ({ page }) => {
        /** @type {string[]} */
        const dopyty = [];
        await page.route(WORKER_KLIMA_STAV_URL, (route) => {
            dopyty.push(route.request().postData() ?? '');
            return route.fulfill({ json: { klima: KLIMA } });
        });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const k = /** @type {import('../../shared/klima.js').KlimaStav} */ (klimaStavZ(KLIMA));
        const m = klimaDlazdica(k, FIXED_NOW, SITE.timezone, TARIFF);
        const dl = page.locator('#tz-dlazdice [data-vec="klima"]');
        await expect(dl).toHaveAttribute('data-stlpec', 'p');
        await expect(dl).toHaveAttribute('data-zapnuty', '');
        await expect(dl.locator('.velky')).toHaveText(`${m.velky} ${m.za}`);
        await expect(dl.locator('b')).toHaveText(m.meno);
        // Ventilátor automaticky (f_rate A): „A“ vpravo hore, na výške ikony.
        await expect(dl.locator('.dl-vent')).toHaveAttribute('data-vent', 'A');
        await expect(dl.locator('.dl-vent')).toHaveText('A');
        // Na oko len čísla so značkami, slová má čítačka (docs/navrhy/teraz-dlazdice-cisla.html, B).
        await expect(dl.locator('.mv > span')).toHaveText(m.mv.map((x) => x.t));
        await expect(dl.locator('.mv ~ .sr')).toHaveText(m.odr.map((x) => `, ${x}`).join(''));
        expect(JSON.parse(dopyty[0])).toEqual({ pecat: NB_ZDROJ.pecat });
        // Nič nepretečie: riadky dlaždice sú užšie ako ona.
        const pretek = await dl.evaluate(
            (el) => [...el.querySelectorAll('.velky, b, .mv > span')].filter((x) => x.scrollWidth > x.clientWidth + 0.5).length,
        );
        expect(pretek).toBe(0);
        await dl.click();
        const sheet = page.locator('#tz-klima-sheet');
        await expect(sheet).toBeVisible();
        const d = klimaDetail(k, FIXED_NOW, SITE.timezone, TARIFF);
        await expect(page.locator('#tz-klima-ttl')).toHaveText(d.nadpis);
        await expect(page.locator('#tz-klima-pod')).toHaveText(d.pod);
        await expect(page.locator('#tz-klima-graf .kl-c')).toHaveCount(2);
        await expect(page.locator('#tz-klima-graf .kl-hod span')).toHaveCount(24);
        await expect(page.locator('#tz-klima-graf .kl-t')).toHaveText((d.graf?.popisky ?? []).map((p) => p.text));
        await expect(page.locator('#tz-klima-energia .bj-zdroje b')).toHaveText(d.energia.map((c) => c.v));
        // Kostra panelov (docs/navrhy/teraz-panely-zladenie.html, C): teplota doma veľkým číslom, súčet energie vpravo,
        // 14 dní, rok a podrobnosti zbalené.
        await expect(page.locator('#tz-klima-velke')).toHaveText(d.velke);
        await expect(page.locator('#tz-klima-veta')).toHaveText(d.veta);
        await expect(page.locator('#tz-klima-energia .pn-en-n')).toHaveText(`${PANEL_TEXTS.energia}${d.spolu}`);
        await expect(page.locator('#tz-klima-energia .bj-hrial')).toHaveText(d.beh);
        await expect(page.locator('#tz-klima-dni-d summary')).toHaveText(PANEL_TEXTS.dni14);
        await expect(page.locator('#tz-klima-dni')).toBeHidden();
        await expect(page.locator('#tz-klima-dni .kl-dni i')).toHaveCount(14);
        await expect(page.locator('#tz-klima-rok .bj-zdroje b')).toHaveText((d.rok?.sucty ?? []).map((s) => s.v));
        await sheet.evaluate((el) => [el, ...el.querySelectorAll('.sheet-in')].forEach((x) => x.scrollTo(0, 0)));
        await page.locator('#tz-klima-sheet').screenshot({ path: test.info().outputPath('klima-panel.png') });
        await expect(page.locator('#tz-klima-graf .kl-tep .pn-sk-t').last()).toContainText('°C');
        expect(await popiskyNaCiarach(page, '#tz-klima-graf')).toEqual([]);
        await page.locator('#tz-klima-podr-d summary').click();
        await expect(page.locator('#tz-klima-podr p b')).toHaveText(d.podrobnosti.map((r) => r[1]));
        expect((await new AxeBuilder({ page }).include('#tz-klima-sheet').analyze()).violations).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expect(dl).toBeFocused();
        expect(errors).toEqual([]);
    });

    test('teplomer vonku: dlaždica a panel Klíma majú teplotu a vlhkosť z neho (320 px)', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 780 });
        const vonku = {
            par: true,
            at: t - 60000,
            t: -12.4,
            rh: 100,
            bat: 100,
            gw: [],
            body: Array.from({ length: 150 }, (_, i) => [i * 5, -14 + i / 100, 90]),
            dni: [],
        };
        await page.route(WORKER_KLIMA_STAV_URL, (route) => route.fulfill({ json: { klima: KLIMA } }));
        await page.route(WORKER_VONKU_STAV_URL, (route) => route.fulfill({ json: { vonku, kluc: 'v1.klucVonku' } }));
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const k = /** @type {import('../../shared/klima.js').KlimaStav} */ (klimaStavZ(KLIMA));
        const v = /** @type {import('../../shared/vonku.js').VonkuStav} */ (/** @type {unknown} */ (vonku));
        const dl = page.locator('#tz-dlazdice [data-vec="klima"]');
        await expect(dl.locator('.mv > span')).toHaveText(klimaDlazdica(k, FIXED_NOW, SITE.timezone, TARIFF, v).mv.map((x) => x.t));
        const pretek = await dl.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return [...el.querySelectorAll('.mv, .mv > span')].filter(
                (x) => x.scrollWidth > x.clientWidth + 0.5 || x.getBoundingClientRect().right > r.right,
            ).length;
        });
        expect(pretek).toBe(0);
        await dl.click();
        const d = klimaDetail(k, FIXED_NOW, SITE.timezone, TARIFF, v);
        await expect(page.locator('#tz-klima-veta')).toHaveText(d.veta);
        await expect(page.locator('#tz-klima-graf .kl-c[data-k="vonku"]')).toHaveAttribute('d', d.graf?.vonku ?? '');
        await expect(page.locator('#tz-klima-graf .kl-t')).toHaveText((d.graf?.popisky ?? []).map((p) => p.text));
        expect(await popiskyNaCiarach(page, '#tz-klima-graf')).toEqual([]);
        await page.screenshot({ path: test.info().outputPath('klima-teplomer.png') });
        expect(errors).toEqual([]);
    });

    test('Nastavenie: adresa klimatizácie a skript na Shelly do schránky', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ x) => /** @type {any} */ ((window.__schranka = x), Promise.resolve()) },
            });
        });
        await page.route(WORKER_BOJLER_PECAT_URL, (route) => route.fulfill({ json: { pecat: PECAT_SHELLY } }));
        await page.route(WORKER_KLIMA_STAV_URL, (route) => route.fulfill({ json: { klima: KLIMA } }));
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        // Klimatizácia v zozname nie je, ale jej Shelly sa ozýva: je zapnutá a vypnúť sa nedá (L5b).
        const klima = page.locator('#ns-doma [data-device="klima"]');
        await expect(klima).toHaveAttribute('aria-checked', 'true');
        await expect(klima).toBeDisabled();
        await page.locator('#ns-doma [data-ns-okno="klima"]').click();
        const sekcia = page.locator('#ns-klima');
        await expect(sekcia).toBeVisible();
        await expect(page.locator('#ns-okno-title')).toHaveText('Klimatizácia');
        await expect(page.locator('#ns-klima-h')).toHaveText(DOMA_TEXTS.pripojenie.klima);
        await expect(page.locator('#ns-klima-stav')).toHaveText(/^ozvala sa o \d\d:\d\d$/);
        // Bez adresy skript nebude.
        await page.locator('#ns-klima-skript').click();
        await expect(page.locator('#ns-klima-sprava')).toHaveText(KLIMA_NAST_TEXTS.adresa[0]);
        await page.locator('#ns-klima-ip').fill('10.10.10.148');
        // Adresa sa uloží pri opustení poľa; okno zdola sa potom zmenší (zmizne hláška) a tlačidlo poskočí.
        await page.locator('#ns-klima-ip').blur();
        await page.locator('#ns-klima-skript').click();
        await expect(page.locator('#ns-klima-sprava')).toHaveText(KLIMA_NAST_TEXTS.hotovo[0]);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(
            skriptKlimy({ url: WORKER_KLIMA_URL, pecat: PECAT_SHELLY, ip: '10.10.10.148' }),
        );
        expect(await page.evaluate((x) => localStorage.getItem(x), KLIMA_STORAGE_KEY)).toBe(JSON.stringify({ ip: '10.10.10.148' }));
        await expect(page.locator('#ns-klima-kroky li')).toHaveCount(KLIMA_NAST_TEXTS.kroky.length);
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        expect(errors).toEqual([]);
    });
});

// Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, B1): FIXED_NOW je 5. 9. 2026, zúčtovanie 10. 9. -
// prvá pripomienka 3. 9. už nastala.
test.describe('pripomienka cien', () => {
    const cenovaTarifa = {
        ...TARIFF,
        bands: TARIFF.bands.map((b) => ({ ...b, price: 0.2 })),
        zuctovanie: '2025-09-10',
        potvrdene: '2025-12-01',
    };
    const SPLATNE = { ...OWNER, tariff: cenovaTarifa };

    test('bublina raz ku pripomienke; „Je to aktuálne“ ceny potvrdí a ďalšie otvorenie ju neukáže', async ({ page }) => {
        const errors = await openObloha(page, { settings: SPLATNE });
        const p = /** @type {import('../../shared/tarifa-pripomienka.js').Pripomienka} */ (pripomienkaCien(cenovaTarifa, '2026-09-05'));
        await expect(page.locator('#ceny-bublina')).toBeVisible();
        await expect(page.locator('#ceny-bublina-text')).toHaveText(textBubliny(p));
        await page.locator('#ceny-bublina-ok').click();
        await expect(page.locator('#ceny-bublina')).toBeHidden();
        expect((await ulozene(page)).tariff.potvrdene).toBe('2026-09-05');
        await page.reload();
        await expect(page.locator('#page')).toHaveAttribute('data-panel', /.+/);
        await expect(page.locator('#ceny-bublina')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('„Upraviť“ otvorí obrazovku Ceny so skupinou Vyúčtovanie; uloženie ceny potvrdí', async ({ page }) => {
        const errors = await openObloha(page, { settings: SPLATNE });
        await page.locator('#ceny-bublina-uprav').click();
        await obrazovka(page, 'ceny');
        await expect(page.locator('#ceny-bublina')).toBeHidden();
        await expect(page.locator('[data-setup-zuctovanie]')).toHaveValue('2025-09-10');
        // Meranie z kiosku odber za rok neposiela: pole z faktúry je, dodávka nie (prebytok nie je virtuálna batéria).
        await expect(page.locator('[data-setup-rok="odber"]')).toBeVisible();
        await expect(page.locator('[data-setup-rok="dodavka"]')).toHaveCount(0);
        const model = vyuctovanieModel(SPLATNE, '2026-09-05');
        for (const veta of model.vety) await expect(page.locator('#wz-price-check')).toContainText(veta);
        await page.locator('[data-setup-rok="odber"]').fill('7 892');
        await dalej(page);
        const t = (await ulozene(page)).tariff;
        expect([t.potvrdene, t.zlozky.odber, t.zlozky.odberZ]).toEqual(['2026-09-05', 7892, 'faktura']);
        expect(errors).toEqual([]);
    });
});

// Svetlo Shelly (docs/navrhy/svetlo-shelly.html, U1 + O1): dom v scéne otvorí panel Svetlo, okná majú farbu svetla.
test.describe('svetlo Shelly', () => {
    const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
    const SVIETI = {
        at: FIXED_NOW.getTime() - 60e3,
        id: 'shellycolorblbg3-abc',
        output: true,
        mode: 'rgb',
        rgb: [255, 0, 0],
        ct: 2700,
        jas: 80,
        w: 3,
        spojene: true,
    };
    const ADRESA = 'wss://ray-mon.test/svetlo-ws?k=v1.kluc';

    /**
     * Worker so svetlom: začne stavom `zaciatok`, zmena ho prepíše (ako objekt vo Workeri), zmeny si zapíše.
     * @param {import('@playwright/test').Page} page @param {object | null} zaciatok
     */
    async function sWorkerom(page, zaciatok) {
        /** @type {any[]} */
        const prikazy = [];
        let svetlo = zaciatok;
        await page.route(WORKER_SVETLO_STAV_URL, (route) => route.fulfill({ json: { svetlo, adresa: ADRESA } }));
        await page.route(WORKER_SVETLO_URL, (route) => {
            const telo = JSON.parse(route.request().postData() ?? '{}');
            prikazy.push(telo.prikaz);
            svetlo = svetlo && { ...svetlo, ...telo.prikaz };
            return route.fulfill({ json: { ok: true, svetlo } });
        });
        return prikazy;
    }

    test('dom otvorí panel Svetlo: kruh farieb, biela, jas, okná vo farbe svetla; scéna mimo domu Elektrinu teraz', async ({ page }) => {
        const prikazy = await sWorkerom(page, SVIETI);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dom = page.locator('#tz-dom');
        await expect(dom).toBeVisible();
        await expect(dom).toHaveAccessibleName(SVETLO_TEXTS.dom);
        // O1: okná domu svietia farbou svetla aj cez deň.
        await expect(page.locator('#tz-scena-kresba .sc-okna[data-svetlo] rect').first()).toHaveAttribute('fill', 'rgb(255 0 0)');
        // Dom leží na kresbe domu (CSS ráta polohu z rozmerov scény).
        const b = await dom.boundingBox();
        const k = await page.locator('#tz-scena-kresba .sc-dom').boundingBox();
        expect(b && k && Math.abs(b.x - k.x) < 3 && Math.abs(b.y - k.y) < 3, JSON.stringify({ b, k })).toBe(true);
        await page.screenshot({ path: test.info().outputPath('svetlo-scena.png') });
        await dom.click();
        const sheet = page.locator('#tz-svetlo-sheet');
        await expect(sheet).toBeVisible();
        await expect(page.locator('#tz-svetlo-ttl')).toHaveText(SVETLO_TEXTS.nazov);
        await expect(page.locator('#tz-svetlo-pod')).toHaveText(stavSvetla(/** @type {any} */ (svetloZ(SVIETI))));
        await expect(page.locator('#tz-svetlo-kruh')).toBeVisible();
        await expect(page.locator('#tz-svetlo-ct-r')).toBeHidden();
        await expect(page.locator('#tz-svetlo-jas-txt')).toHaveText('80 %');
        await page.screenshot({ path: test.info().outputPath('svetlo-panel.png') });
        // Ťuk na pravý kraj kruhu: odtieň 90° (žltozelená), plná sýtosť, jas ostáva.
        const kruh = /** @type {{ x: number, y: number, width: number, height: number }} */ (
            await page.locator('#tz-svetlo-kruh').boundingBox()
        );
        await page.mouse.click(kruh.x + kruh.width - 2, kruh.y + kruh.height / 2);
        await expect.poll(() => prikazy.at(-1)).toMatchObject({ mode: 'rgb', jas: 80 });
        expect(prikazy.at(-1).rgb[0]).toBeGreaterThan(100);
        expect(prikazy.at(-1).rgb[1]).toBe(255);
        expect(prikazy.at(-1).rgb[2]).toBeLessThan(20);
        expect(
            prikazy.every((p) => !('on' in p)),
            'appka nezapína',
        ).toBe(true);
        // Biela s teplotou.
        await page.locator('[data-svetlo-rezim="cct"]').click();
        await expect(page.locator('#tz-svetlo-ct-r')).toBeVisible();
        await expect(page.locator('#tz-svetlo-kruh')).toBeHidden();
        await page.locator('#tz-svetlo-ct').fill(String(SVETLO.ctMax));
        await expect.poll(() => prikazy.at(-1)).toMatchObject({ mode: 'cct', ct: SVETLO.ctMax });
        await page.locator('#tz-svetlo-jas').fill('30');
        await expect.poll(() => prikazy.at(-1)).toMatchObject({ mode: 'cct', jas: 30 });
        await expect(page.locator('#tz-svetlo-jas-txt')).toHaveText('30 %');
        expect((await new AxeBuilder({ page }).include('#tz-svetlo-sheet').analyze()).violations).toEqual([]);
        // Späť zatvorí panel a vráti fokus na dom.
        await page.goBack();
        await expect(sheet).toBeHidden();
        // Scéna mimo domu ďalej otvára Elektrinu teraz.
        await page.locator('#tz-scena').click({ position: { x: 40, y: 40 } });
        await expect(page.locator('#tz-svetlo-sheet')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('zhasnuté svetlo: panel povie, že nesvieti, ovládanie je vypnuté a nič sa nepošle', async ({ page }) => {
        const prikazy = await sWorkerom(page, { ...SVIETI, output: false });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect(page.locator('#tz-scena-kresba .sc-okna[data-svetlo]')).toHaveCount(0);
        await page.locator('#tz-dom').click();
        await expect(page.locator('#tz-svetlo-pod')).toHaveText(SVETLO_TEXTS.nesvieti);
        await expect(page.locator('#tz-svetlo-msg')).toHaveText(SVETLO_TEXTS.ked[0]);
        await expect(page.locator('#tz-svetlo-jas')).toBeDisabled();
        await expect(page.locator('[data-svetlo-rezim="cct"]')).toBeDisabled();
        const kruh = /** @type {{ x: number, y: number, width: number, height: number }} */ (
            await page.locator('#tz-svetlo-kruh').boundingBox()
        );
        await page.mouse.click(kruh.x + kruh.width / 2, kruh.y + 5);
        await page.waitForTimeout(300);
        expect(prikazy).toEqual([]);
        expect(errors).toEqual([]);
    });

    test('bez žiarovky dom nie je tlačidlo; Nastavenie dá adresu pre žiarovku do schránky', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ x) => /** @type {any} */ ((window.__schranka = x), Promise.resolve()) },
            });
        });
        await sWorkerom(page, null);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await expect(page.locator('#tz-scena')).toBeVisible();
        await expect(page.locator('#tz-dom')).toBeHidden();
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        const svetlo = page.locator('#ns-doma [data-device="svetlo"]');
        await expect(svetlo).toHaveAttribute('aria-checked', 'false');
        await svetlo.click();
        await page.locator('#ns-doma [data-ns-okno="svetlo"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Svetlo');
        await expect(page.locator('#ns-svetlo-stav')).toHaveText(SVETLO_NAST_TEXTS.nikdy);
        await expect(page.locator('#ns-svetlo-adresa')).toHaveValue(ADRESA);
        await page.locator('#ns-svetlo-kopia').click();
        await expect(page.locator('#ns-svetlo-sprava')).toHaveText(SVETLO_NAST_TEXTS.hotovo);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(ADRESA);
        expect(errors).toEqual([]);
    });
});

// Teplomer v izbe Shelly H&T (docs/navrhy/teplomer-doma.html, P1 + O3 + N1): dom otvorí okno Doma s mapou pohodlia, svetlo
// je pod ním so zbalenou farbou; v Nastavení vec Teplomer v izbe s adresou a hranicami pohodlia.
test.describe('teplomer v izbe', () => {
    const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
    const T0 = FIXED_NOW.getTime();
    const IZBA_STAV = {
        at: T0 - 6 * 60e3,
        id: 'shellyhtg3-abc',
        t: 21.4,
        rh: 48,
        bat: 87,
        usb: false,
        body: [
            [T0 - 3 * 3600e3, 19.6, 44],
            [T0 - 2 * 3600e3, 20.3, 46],
            [T0 - 6 * 60e3, 21.4, 48],
        ],
    };
    const SVIETI = { at: T0 - 60e3, id: 'b', output: true, mode: 'rgb', rgb: [255, 0, 0], ct: 2700, jas: 80, w: 3, spojene: true };
    const ADRESA = 'wss://ray-mon.test/izba-ws?k=v1.kluc';

    /** @param {import('@playwright/test').Page} page @param {object | null} izba @param {object | null} svetlo */
    async function sWorkerom(page, izba, svetlo) {
        await page.route(WORKER_IZBA_STAV_URL, (route) => route.fulfill({ json: { izba, adresa: ADRESA } }));
        await page.route(WORKER_SVETLO_STAV_URL, (route) => route.fulfill({ json: { svetlo, adresa: 'wss://x' } }));
    }

    test('dom otvorí okno Doma: teplota, vlhkosť, mapa pohodlia, pod ním svetlo so zbalenou farbou', async ({ page }) => {
        await sWorkerom(page, IZBA_STAV, SVIETI);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dom = page.locator('#tz-dom');
        await expect(dom).toHaveAccessibleName(IZBA_TEXTS.dom);
        await dom.click();
        const o = izbaPanel(/** @type {any} */ (IZBA_STAV), pohodlieZ(null), FIXED_NOW, 'Europe/Bratislava');
        await expect(page.locator('#tz-svetlo-ttl')).toHaveText(IZBA_TEXTS.nazov);
        await expect(page.locator('#tz-svetlo-pod')).toHaveText(o.pod);
        await expect(page.locator('#tz-izba-t')).toHaveText(`${o.t}${o.jednotkaT}`);
        await expect(page.locator('#tz-izba-rh')).toHaveText(`${o.rh}${o.jednotkaRh}`);
        await expect(page.locator('#tz-izba-stav')).toHaveText(o.stavText);
        await expect(page.locator('#tz-izba-dnes')).toHaveText(o.dnes);
        await expect(page.locator('#tz-izba-mapa')).toHaveAttribute('aria-label', o.mapa.popis);
        await expect(page.locator('#tz-izba-mapa .iz-stopa')).toHaveCount(1);
        await expect(page.locator('#tz-svetlo-hl-n')).toHaveText(SVETLO_TEXTS.nazov);
        await expect(page.locator('#tz-svetlo-kruh')).toBeHidden();
        await expect(page.locator('#tz-svetlo-jas')).toBeVisible();
        await page.screenshot({ path: test.info().outputPath('doma-okno.png') });
        await page.locator('#tz-svetlo-viac-n').click();
        await expect(page.locator('#tz-svetlo-kruh')).toBeVisible();
        expect((await new AxeBuilder({ page }).include('#tz-svetlo-sheet').analyze()).violations).toEqual([]);
        await page.goBack();
        await expect(page.locator('#tz-svetlo-sheet')).toBeHidden();
        expect(errors).toEqual([]);
    });

    test('bez svetla: dom otvorí len teplomer; teplomer, ktorý mlčí, má stlmené čísla a jantárový riadok', async ({ page }) => {
        await sWorkerom(page, { ...IZBA_STAV, at: T0 - 5 * 3600e3 }, null);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        const dom = page.locator('#tz-dom');
        await expect(dom).toHaveAccessibleName(IZBA_TEXTS.domBezSvetla);
        await dom.click();
        await expect(page.locator('#tz-izba')).toBeVisible();
        await expect(page.locator('#tz-svetlo-cast')).toBeHidden();
        await expect(page.locator('#tz-izba')).toHaveAttribute('data-ticho', '');
        await expect(page.locator('#tz-svetlo-pod')).toHaveAttribute('data-upozorni', '');
        expect(errors).toEqual([]);
    });

    test('Nastavenie: Teplomer v izbe s adresou do schránky; hranice pohodlia sa uložia a pohnú poľom na mape', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ x) => /** @type {any} */ ((window.__schranka = x), Promise.resolve()) },
            });
        });
        await sWorkerom(page, IZBA_STAV, null);
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ } });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        // Pripojený teplomer sa vypnúť nedá (L5b).
        await expect(page.locator('#ns-doma [data-device="izba"]')).toHaveAttribute('aria-checked', 'true');
        await page.locator('#ns-doma [data-ns-okno="izba"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Teplomer v izbe');
        await expect(page.locator('#ns-izba-adresa')).toHaveValue(ADRESA);
        await page.locator('#ns-izba-kopia').click();
        await expect(page.locator('#ns-izba-sprava')).toHaveText(IZBA_NAST_TEXTS.hotovo);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(ADRESA);
        const plus = page.locator('#ns-izba-pohodlie [data-izba="rhDo"][data-krok="1"]');
        await plus.click();
        await plus.click();
        await expect(page.locator('#ns-izba-pohodlie .prah-v').nth(3)).toHaveText('62 %');
        expect(await page.evaluate(() => localStorage.getItem('izba-v1'))).toBe(JSON.stringify({ tOd: 20, tDo: 24, rhOd: 40, rhDo: 62 }));
        expect((await new AxeBuilder({ page }).include('#ns-izba').analyze()).violations).toEqual([]);
        expect(errors).toEqual([]);
    });
});

// Teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html): obloha otvorí okno Vonku, elektráreň s vedením Elektrinu
// teraz; bez spárovaného teplomera celá scéna Elektrinu teraz. V Nastavení skript do Shelly a ktoré Shelly teplomer počujú.
test.describe('teplomer vonku', () => {
    const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: 'v1.TestPecat0123456789abcdefgh', nazov: 'Dvorany' };
    const T0 = FIXED_NOW.getTime();
    // Najdlhšie meno, aké Worker prijme (40 znakov): v podrobnostiach sa zalomí.
    const GW = { meno: 'Technická miestnosť pri garáži na prízemí', vid: T0, at: T0 - 60e3, r: -70, bt: true, sif: false };
    const VONKU = {
        par: true,
        at: T0 - 60e3,
        t: -13.4,
        rh: 82,
        bat: 100,
        gw: [GW],
        body: Array.from({ length: 150 }, (_, i) => [i * 5, -16 + i / 60, 95 - i / 12]),
        dni: Array.from({ length: 13 }, (_, i) => ({
            d: `2026-0${i < 9 ? 8 : 9}-${String(i < 9 ? 23 + i : i - 8).padStart(2, '0')}`,
            lo: -18 + i,
            hi: -9 + i,
        })),
    };
    const KLUC = 'v1.klucVonku';
    const PV = { sietKw: 1.2, measuredAt: new Date(T0 - 60e3).toISOString() };

    /** @param {import('@playwright/test').Page} page @param {object | null} vonku */
    const sWorkerom = (page, vonku) => page.route(WORKER_VONKU_STAV_URL, (route) => route.fulfill({ json: { vonku, kluc: KLUC } }));

    for (const width of [390, 320]) {
        test(`obloha otvorí okno Vonku, elektráreň Elektrinu teraz (šírka ${width} px)`, async ({ page }) => {
            await page.setViewportSize({ width, height: 780 });
            await sWorkerom(page, VONKU);
            const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, pvNavyse: PV });
            await expect(page.locator('#tz-scena')).toHaveAccessibleName(VONKU_TEXTS.obloha);
            await page.locator('#tz-scena').click({ position: { x: 150, y: 40 } });
            const sheet = page.locator('#tz-vonku-sheet');
            await expect(sheet).toBeVisible();
            const o = vonkuPanel(/** @type {any} */ (VONKU), null, FIXED_NOW, 'Europe/Bratislava');
            await expect(page.locator('#tz-vonku-pod')).toHaveText(o.pod);
            await expect(page.locator('#tz-vonku-t')).toHaveText(`${o.t}°C`);
            await expect(page.locator('#tz-vonku-rh')).toHaveText('82%');
            await expect(page.locator('#tz-vonku-dnes')).toHaveText(o.dnes);
            await expect(page.locator('#tz-vonku-graf .vo-pred').first()).toHaveAttribute('d', /^M/);
            await page.screenshot({ path: test.info().outputPath('vonku.png') });
            await page.locator('#tz-vonku-dni-n').click();
            await page.locator('#tz-vonku-podr-n').click();
            await expect(page.locator('#tz-vonku-dni .vo-dni i')).toHaveCount(14);
            await expect(page.locator('#tz-vonku-podr')).toContainText(`${GW.meno} · ${signal(GW.r)}`);
            await page.locator('#tz-vonku-podr').screenshot({ path: test.info().outputPath('podrobnosti.png') });
            // Nič nevytŕča z okna.
            const trci = await sheet.evaluate((el) => {
                const r = el.getBoundingClientRect();
                return [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > r.right + 0.5).map((x) => x.className);
            });
            expect(trci).toEqual([]);
            expect((await new AxeBuilder({ page }).include('#tz-vonku-sheet').analyze()).violations).toEqual([]);
            await page.goBack();
            await expect(sheet).toBeHidden();
            await page.locator('#tz-elektraren').click({ position: { x: 20, y: 60 } });
            await expect(page.locator('#tz-tok-sheet')).toBeVisible();
            await page.goBack();
            await expect(page.locator('#tz-tok-sheet')).toBeHidden();
            expect(errors).toEqual([]);
        });
    }

    test('bez spárovaného teplomera otvára celá scéna Elektrinu teraz', async ({ page }) => {
        await sWorkerom(page, { ...VONKU, par: false });
        await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, pvNavyse: PV });
        await expect(page.locator('#tz-scena')).toBeVisible();
        await expect(page.locator('#tz-elektraren')).toBeHidden();
        await page.locator('#tz-scena').click({ position: { x: 150, y: 40 } });
        await expect(page.locator('#tz-tok-sheet')).toBeVisible();
    });

    test('Nastavenie: skript do schránky, výzva stlačiť tlačidlo a po spárovaní Shelly, ktoré teplomer počujú', async ({ page }) => {
        await page.addInitScript(() => {
            Object.defineProperty(navigator, 'clipboard', {
                value: { writeText: (/** @type {string} */ x) => /** @type {any} */ ((window.__schranka = x), Promise.resolve()) },
            });
        });
        await sWorkerom(page, { ...VONKU, par: false });
        const errors = await openObloha(page, { settings: { ...OWNER, zdroj: NB_ZDROJ }, pvNavyse: PV });
        await page.locator('#nav-nastavenie').click();
        await page.locator('#ns-fold-doma').click();
        await page.locator('#ns-doma [data-device="vonku"]').click();
        await page.locator('#ns-doma [data-ns-okno="vonku"]').click();
        await expect(page.locator('#ns-okno-title')).toHaveText('Teplomer vonku');
        await expect(page.locator('#ns-vonku-stav')).toHaveText(VONKU_NAST_TEXTS.stlac[0]);
        await page.locator('#ns-vonku-skript').click();
        await expect(page.locator('#ns-vonku-sprava')).toHaveText(VONKU_NAST_TEXTS.sprava.hotovo[0]);
        expect(await page.evaluate(() => /** @type {any} */ (window).__schranka)).toBe(skriptVonku({ url: WORKER_VONKU_URL, pecat: KLUC }));
        // Po spárovaní sa okno samo obnoví pri ďalšom otvorení.
        await page.goBack();
        await sWorkerom(page, VONKU);
        await page.locator('#ns-doma [data-ns-okno="vonku"]').click();
        await expect(page.locator('#ns-vonku-stav')).toHaveText('meranie 12:59 · batéria 100 %');
        await expect(page.locator('#ns-vonku-brany .it')).toHaveCount(1);
        await page.screenshot({ path: test.info().outputPath('nastavenie.png'), fullPage: true });
        expect((await new AxeBuilder({ page }).include('#ns-okno').analyze()).violations).toEqual([]);
        await expect(page.locator('#ns-doma [data-device="vonku"]')).toBeDisabled();
        expect(errors).toEqual([]);
    });
});
