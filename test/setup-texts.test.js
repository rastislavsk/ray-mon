import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLANT, SITE, TARIFF, TARIFF_TEMPLATES } from '../shared/config.js';
import { editTabs, nastavenieModel, nastavenieRows, setupCta } from '../shared/nastavenie.js';
import { odmietnute } from '../shared/pristup.js';
import { typicalSettings } from '../shared/settings.js';
import { emptySettings, SETUP_STEPS } from '../shared/setup.js';
import { setupInit } from '../shared/setup-flow.js';
import * as T from '../shared/setup-texts.js';
import { fixtureData, FIXED_NOW } from './helpers.js';

const KIOSK = 'https://region01eu5.fusionsolar.huawei.com/pvmswebsite/nologin/assets/build/index.html#/kiosk?kk=Abc123xyz';
const ZDROJ = { sposob: 'huawei-kiosk', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', nazov: 'Dvorany' };
const OWNER = { site: SITE, plant: PLANT, tariff: TARIFF, zdroj: ZDROJ };

/** @param {any} [patch] @returns {any} */
function state(patch = {}) {
    const known = patch.known ?? 'elektraren';
    const start = known === 'elektraren' ? OWNER : known === 'poloha' ? typicalSettings(SITE) : emptySettings();
    const phone = {
        voice: 'drzy',
        doma: ['pracka', 'auto'],
        oznamenia: { on: false, hour: 9 },
        oznamStav: 'ok',
        shareSettings: false,
        shareKiosk: false,
        shareKioskFail: false,
    };
    return { now: FIXED_NOW, known, ...start, ...setupInit(start, known), pv: null, loading: false, pristup: null, ...phone, ...patch };
}

test('texty obrazoviek: privítanie, celkový výkon, tri plochy a menič s výkonom panelov', () => {
    assert.equal(T.textsFor(state({ known: 'nic' }), OWNER, 'lokalita').title, 'Kde máš elektráreň?');
    assert.equal(T.textsFor(state(), OWNER, 'lokalita').title, 'Kde je tvoja elektráreň?');
    assert.equal(T.textsFor(state({ setupKwp: 10 }), OWNER, 'panel').title, 'Aký výkon má celá elektráreň?');
    const three = { ...OWNER, plant: { ...PLANT, strings: [...PLANT.strings, PLANT.strings[0]] } };
    assert.equal(T.textsFor(state(), three, 'dalsia').title, 'Tri plochy sú maximum');
    assert.match(T.textsFor(state(), OWNER, 'menic').lead, /^Panely majú spolu 10,44 kWp\./);
    assert.match(T.textsFor(state(), emptySettings(), 'menic').lead, /^Výkon meniča/);
    assert.equal(T.textsFor(state(), OWNER, 'suhrn').title, 'Skontroluj a ulož');
});

test('riadok nad postupom, postup a riadok nad titulkom', () => {
    assert.equal(T.stepLabel(state({ known: 'nic' }), 'lokalita'), 'Vitaj');
    assert.equal(T.stepLabel(state(), 'smer'), 'Krok 3 z 7 · Strecha');
    assert.equal(T.stepLabel(state({ setupReturn: 'prehlad' }), 'menic'), 'Úprava · Menič');
    assert.equal(T.stepLabel(state(), 'odkaz'), 'Nastavenie z odkazu');
    assert.equal(T.stepLabel(state(), 'start'), 'Moja elektráreň');
    assert.equal(T.progressSection(state(), 'ceny'), 5);
    assert.equal(T.progressSection(state({ setupReturn: 'suhrn' }), 'ceny'), -1);
    assert.equal(T.subText(state(), OWNER, 'sklon', 1), 'Plocha 2 z 2');
    assert.equal(T.subText(state(), emptySettings(), 'sklon', 0), 'Plocha 1');
    const wk = { ...TARIFF, schedules: [TARIFF.schedules[0], { ...TARIFF.schedules[0], days: [6, 7] }] };
    assert.equal(T.subText(state({ setupSched: 1 }), { ...OWNER, tariff: wk }, 'rozvrh', 0), 'Rozvrh · Víkend');
    assert.equal(T.subText(state(), OWNER, 'menic', 0), '');
});

test('tlačidlá dole podľa kroku a úpravy', () => {
    const f = (/** @type {any} */ s, /** @type {any} */ step, ready = true) => T.footModel(s, OWNER, step, ready);
    assert.equal(f(state({ known: 'nic' }), 'lokalita').next, 'Nastaviť panely');
    assert.equal(f(state({ known: 'nic' }), 'lokalita').backShown, false);
    assert.equal(f(state(), 'dalsia').next, 'Nie, to je všetko');
    assert.equal(f(state({ setupLive: false }), 'meranie').next, 'Preskočiť');
    assert.equal(f(state(), 'meranie').next, 'Ďalej');
    assert.equal(f(state(), 'start').back, 'Neskôr');
    assert.equal(f(state({ setupReturn: 'suhrn' }), 'menic').next, 'Späť na zhrnutie');
    // Úprava z prehľadu bez zmeny sa uložiť nedá.
    const edit = f(state({ setupReturn: 'prehlad' }), 'menic');
    assert.deepEqual([edit.next, edit.nextOff, edit.back, edit.close], ['Uložiť zmenu', true, 'Zrušiť', 'Zrušiť úpravu']);
    assert.equal(f(state(), 'ceny', false).nextOff, true);
});

test('hlásenia: vyhľadávanie, kiosk, menič a dopočítaný výkon panelu', () => {
    assert.equal(T.geoNote({ status: 'loading', results: [] }), 'Hľadám…');
    assert.match(String(T.geoNote({ status: 'error', results: [] })), /nefunguje/);
    assert.match(String(T.geoNote({ status: 'done', results: [] })), /Nič som nenašiel/);
    assert.equal(T.geoNote({ status: 'idle', results: [] }), null);
    assert.equal(T.kioskNote('', false), null);
    assert.equal(T.kioskNote(KIOSK, true)?.err, false);
    assert.equal(T.kioskNote('x', false)?.err, true);
    assert.equal(T.menicModel(OWNER, 10).note?.text, 'Menič je o trochu menší než panely. To je bežné a skoro nič to nestojí.');
    assert.equal(T.menicModel(OWNER, 12).note?.text, 'Menič zvládne plný výkon panelov.');
    assert.match(String(T.menicModel(OWNER, 5).note?.text), /orezávať špičky na 5 kW/);
    assert.equal(T.menicModel(emptySettings(), NaN).note, null);
    assert.equal(T.derivedNote(state(), OWNER), null);
    assert.equal(T.derivedNote(state({ setupKwp: 10.44 }), OWNER)?.text, 'Spolu 24 panelov a 10,44 kWp, teda 435 Wp na panel.');
    assert.equal(T.derivedNote(state({ setupKwp: 10 }), { ...OWNER, plant: { ...PLANT, panelWp: 3480 } })?.err, true);
});

test('polia, výkony a kvalita smeru', () => {
    assert.equal(T.fieldText(7.5), '7,5');
    assert.equal(T.fieldText(NaN), '');
    assert.equal(T.fieldText(null), '');
    assert.equal(T.kwText(10), '10 kW');
    assert.equal(T.dirName(100), '100°');
    assert.equal(T.effectivePick('chip', 412, [400, 435]), 'other');
    assert.equal(T.effectivePick('chip', 435, [400, 435]), 'chip');
    assert.deepEqual(T.quality(0.97), { label: 'Výborné', tier: 'green', pct: 97 });
    assert.equal(T.quality(0.9).label, 'Dobré');
    assert.equal(T.quality(0.75).tier, 'amber');
    assert.equal(T.quality(0.5).tier, 'red');
    assert.equal(T.panelsLine(state(), OWNER, 0).strong, '6,96 kWp');
    assert.match(T.panelsLine(state({ setupKwp: 10 }), OWNER, 0).text, /dopočítam/);
    assert.deepEqual(T.panelsLine(state(), emptySettings(SITE), 0), { text: '', strong: '' });
    assert.deepEqual(T.roofRows(OWNER)[1], { az: 90, title: 'Plocha 2 · Východ', sub: '40° · 8 panelov · 3,48 kWp' });
});

test('poloha a odkaz: východ a západ slnka, čo je v odkaze, ponuka prevziať', () => {
    const c = T.placeCard(OWNER, FIXED_NOW);
    assert.equal(c?.date, 'dnes, 5. 9.');
    assert.match(String(c?.rise), /^\d\d:\d\d$/);
    assert.equal(T.placeCard(emptySettings(), FIXED_NOW), null);
    assert.deepEqual(T.linkPreview(OWNER), {
        name: SITE.name,
        kwp: '10,44 kWp',
        meta: '2 plochy (juh, východ) · 24 panelov · menič 10 kW · so živým meraním',
    });
    assert.match(T.linkPreview({ ...OWNER, zdroj: null, plant: { ...PLANT, strings: [PLANT.strings[0]] } }).meta, /^1 plocha \(juh\)/);
    assert.equal(T.importOfferText(OWNER, 'nic'), 'Dvorany nad Nitrou · 10,44 kWp · so živým meraním.');
    assert.match(T.importOfferText({ ...OWNER, zdroj: null }, 'elektraren'), /kWp\. Nahradí tvoje doterajšie nastavenie\.$/);
});

test('tarifa: mená rozvrhov, hodiny pásiem, šablóny a kontrola cien', () => {
    const base = TARIFF.schedules[0];
    const t = {
        ...TARIFF,
        schedules: [
            base,
            { ...base, days: [6, 7] },
            { ...base, months: [6, 7, 8] },
            { ...base, months: [1, 3] },
            { ...base, days: [1, 2] },
        ],
    };
    assert.deepEqual(
        t.schedules.map((_, i) => T.schedLabel(t, i)),
        ['Pracovné dni', 'Víkend', 'Jún – august', 'Jan, mar', 'Výnimka 4'],
    );
    assert.equal(T.schedDetail(t, 0), 'keď neplatí výnimka');
    assert.equal(T.schedDetail(t, 1), 'So – Ne · celý rok');
    assert.equal(T.schedDetail(t, 4), 'Po, Ut · celý rok');
    assert.equal(T.schedDetail({ ...t, schedules: [base, { ...base, days: [1, 2, 3, 4, 5] }] }, 1), 'Po – Pi · celý rok');
    assert.equal(T.schedLabel({ ...t, schedules: [base, { ...base, months: [6] }] }, 0), 'Zvyšok roka');
    assert.equal(T.schedLabel(TARIFF, 0), 'Každý deň');
    assert.equal(T.schedDetail(TARIFF, 0), 'každý deň · celý rok');
    assert.equal(T.bandHoursText(TARIFF, base), 'NT 20 h · VT 4 h');
    assert.equal(T.scheduleTemplates(TARIFF).length, 3);
    assert.equal(T.scheduleTemplates(TARIFF_TEMPLATES.viac).length, 1);
    assert.match(T.priceCheck(TARIFF_TEMPLATES.jedna).text, /jednej cene/);
    assert.match(T.priceCheck(TARIFF).text, /Bez cien/);
    const half = { ...TARIFF, bands: [{ ...TARIFF.bands[0], price: 0.1 }, TARIFF.bands[1]] };
    assert.match(T.priceCheck(half).text, /Doplň ceny/);
    const ok = {
        ...TARIFF,
        bands: [
            { ...TARIFF.bands[0], price: 0.1 },
            { ...TARIFF.bands[1], price: 0.2 },
        ],
    };
    assert.deepEqual([T.priceCheck(ok).ok, T.priceCheck(ok).fix, T.priceCheck(ok).auto?.length], [true, false, 2]);
    const clash = {
        ...TARIFF,
        bands: [
            { ...TARIFF.bands[0], price: 0.3 },
            { ...TARIFF.bands[1], price: 0.2 },
        ],
    };
    assert.equal(T.priceCheck(clash).fix, true);
    assert.match(T.priceCheck(clash).text, /^Podľa cien by NT bolo drahé a VT bolo lacné, máš to inak\.$/);
});

test('karta elektrárne a riadky zhrnutia', () => {
    const h = T.plantHero(OWNER);
    assert.equal(h?.kwp, 10.44);
    assert.equal(h?.planes, 'Plochy panelov: juh 16 panelov, východ 8 panelov');
    assert.equal(h?.south, false);
    assert.equal(T.plantHero({ ...OWNER, site: { ...OWNER.site, lat: -33.9 } })?.south, true);
    assert.equal(T.plantHero(emptySettings()), null);
    assert.deepEqual([0, 44, 180, 200, 359, -45].map(T.dirShort), ['S', 'SV', 'J', 'J', 'S', 'SZ']);
    const rows = T.summaryRows(OWNER, state({ setupPick: { wp: 'guess', ac: 'guess' } }));
    assert.deepEqual(
        rows.map((r) => r.key),
        ['lokalita', 'panel', 'roof:0', 'roof:1', 'menic', 'meranie', 'tarifa'],
    );
    assert.equal(rows[1].guess, true);
    assert.equal(rows[4].guess, true);
    assert.equal(rows[6].extra, 'bez cien');
    const kwp = T.summaryRows({ ...emptySettings(), zdroj: null }, state({ setupKwp: 5 }));
    assert.deepEqual([kwp[1].extra, kwp[1].guess, kwp[1].value, kwp[2].extra], ['dopočítané z 5,00 kWp', false, '–', '–']);
    assert.equal(kwp[0].value, '–');
});

test('prehľad: výzva len bez panelov, riadky a karta elektrárne', () => {
    const cta = setupCta(state({ known: 'poloha' }));
    assert.equal(cta?.title, 'Ešte 6 krokov a appka bude tvoja');
    assert.deepEqual(cta?.steps, [true, false, false, false, false, false, false]);
    assert.equal(cta?.stepsLabel, 'Hotový 1 zo 7 krokov');
    assert.match(String(cta?.text), new RegExp(`^Poloha ${SITE.name} je hotová\\. Ďalej panely.* preskočíš tlačidlom Neviem\\.$`));
    assert.match(String(setupCta(state({ known: 'poloha' }), 'slusny')?.text), /preskočíte tlačidlom Neviem\.$/);
    assert.equal(cta?.link, 'Mám odkaz s nastavením');
    assert.equal(setupCta(state()), null);
    const { pv } = fixtureData();
    const m = nastavenieModel(state({ pv }));
    assert.equal(m.title, 'Moja elektráreň');
    assert.equal(m.hero?.kwp, '10,44');
    assert.equal(m.hero?.planes, 'Plochy panelov: juh 16 panelov, východ 8 panelov');
    assert.deepEqual(
        m.elektraren.rows.map((r) => [r.label, r.value, r.extra, r.edit, r.start]),
        [
            ['Poloha', SITE.name, '', 'lokalita', false],
            ['Panely', '2 plochy · 24 × 435 Wp', '', 'panel', false],
            ['Menič', '10 kW', '', 'menic', false],
            ['Živé meranie', 'Huawei', '', 'meranie', false],
            ['Tarifa', '2 pásma · lacno 20 h', 'bez cien', 'tarifa', false],
        ],
    );
    assert.deepEqual(m.elektraren.rows[3].status, { tone: 'ok', text: 'pripojené · 13:00' });
    assert.equal(m.elektraren.hint, 'Poloha, panely, menič, meranie a tarifa');
    assert.equal(m.elektraren.odkaz?.label, 'Prevziať nastavenie z odkazu');
    assert.equal(m.elektraren.sprievodca?.label, 'Prejsť sprievodcom znova');
    assert.equal(m.pristup, null);
    assert.equal(nastavenieRows(state({ zdroj: null }))[3].value, 'bez merania, odhad z predpovede');
    const guess = nastavenieRows(state({ setupPick: { wp: 'guess', ac: 'guess' } }));
    assert.deepEqual([guess[1].guess, guess[2].guess], [true, true]);
    const poloha = nastavenieModel(state({ known: 'poloha' }));
    assert.equal(poloha.hero, null);
    assert.deepEqual([poloha.elektraren.odkaz, poloha.elektraren.sprievodca], [null, null]);
    assert.deepEqual(
        poloha.elektraren.rows.map((r) => [r.value, r.edit, r.start]),
        [
            [SITE.name, 'lokalita', false],
            ['nezadané', null, true],
            ['nezadaný', null, true],
            ['nepripojené, nepovinné', null, true],
            ['nezadaná', null, true],
        ],
    );
    assert.deepEqual(poloha.elektraren.warnings, []);
    const one = nastavenieRows(state({ plant: { ...PLANT, strings: [PLANT.strings[0]], panelWp: NaN } }));
    assert.match(one[1].value, /^1 plocha · \d+ × – Wp$/);
});

test('prehľad: neplatný prístup k meraniu je navrchu, v podnadpise aj v riadku merania', () => {
    const b = odmietnute(odmietnute(null, ZDROJ, FIXED_NOW, '', false), ZDROJ, FIXED_NOW, '', false);
    const m = nastavenieModel(state({ pristup: b }));
    assert.equal(m.pristup?.druh, 'neplati');
    assert.equal(m.pristup?.nadpis, 'Meranie treba pripojiť znova');
    assert.deepEqual([m.elektraren.hint, m.elektraren.hintErr], ['Meranie treba pripojiť znova', true]);
    assert.deepEqual(m.elektraren.rows[3].status, { tone: 'off', text: 'prístup neplatí' });
});

test('prehľad: Čo máš doma, Oznámenia, Vzhľad a Appka v oboch tónoch', () => {
    const m = nastavenieModel(state());
    assert.equal(m.doma.title, 'Čo máš doma');
    assert.equal(m.doma.hint, '2 veci');
    assert.deepEqual(
        m.doma.veci.filter((d) => d.on).map((d) => [d.id, d.name]),
        [
            ['pracka', 'Práčka'],
            ['auto', 'Elektromobil'],
        ],
    );
    assert.equal(nastavenieModel(state({ doma: [] })).doma.hint, 'zatiaľ nič');
    assert.equal(m.oznamenia.hint, 'Ráno plán dňa: kedy pustiť ktorý spotrebič');
    assert.deepEqual(
        m.oznamenia.hours.map((h) => [h.label, h.on]),
        [
            ['7:00', false],
            ['8:00', false],
            ['9:00', true],
        ],
    );
    assert.equal(m.oznamenia.uses, 'Ráta so spotrebičmi z položky Čo máš doma.');
    assert.equal(m.oznamenia.stav, '');
    const on = nastavenieModel(state({ oznamenia: { on: true, hour: 7 }, oznamStav: 'caka' }));
    assert.deepEqual([on.oznamenia.hint, on.oznamenia.busy, on.oznamenia.stav], ['Ráno o 7:00 plán dňa', true, 'Zapínam…']);
    assert.equal(m.vzhlad.hint, 'Tón hlášok: drzý');
    assert.deepEqual(
        m.vzhlad.voices.map((v) => [v.label, v.on]),
        [
            ['Drzý', true],
            ['Slušný', false],
        ],
    );
    assert.deepEqual([m.share.options, m.share.kioskShown], [true, false]);
    assert.equal(nastavenieModel(state({ shareSettings: true })).share.kioskShown, true);
    assert.match(m.share.kiosk, /do 7 dní/);
    assert.match(nastavenieModel(state({ shareKioskFail: true })).share.kiosk, /pribaliť nedá/);
    assert.equal(nastavenieModel(state({ known: 'poloha' })).share.options, false);
    assert.equal(m.clear.title, 'Vymazať údaje');
    assert.equal(m.credit.length, 2);
    const p = nastavenieModel(state({ voice: 'slusny' }));
    assert.equal(p.doma.title, 'Čo máte doma');
    assert.equal(p.doma.note, 'Plán dňa a ranné oznámenie rátajú len so zapnutým.');
    assert.equal(p.oznamenia.uses, 'Ráta so spotrebičmi z položky Čo máte doma.');
    assert.equal(p.vzhlad.hint, 'Tón hlášok: slušný');
    assert.match(p.share.text, /pošlite odkaz\.$/);
    assert.match(p.share.kiosk, /vašu výrobu$/);
    assert.match(String(p.elektraren.sprievodca?.small), /prejdete krok po kroku$/);
});

test('záložky pri úprave z prehľadu: panely, plocha a tarifa', () => {
    const edit = state({ setupReturn: 'prehlad' });
    const roof = editTabs(edit, OWNER, 'sklon');
    assert.deepEqual(
        roof.group?.map((t) => [t.step, t.on]),
        [
            ['panel', false],
            ['dalsia', true],
            ['menic', false],
        ],
    );
    assert.equal(roof.roof, true);
    assert.equal(roof.tariff, null);
    const tariff = editTabs(edit, OWNER, 'rozvrh');
    assert.deepEqual(
        tariff.tariff?.map((t) => t.label),
        ['Typ', 'Rozvrh', 'Výnimky', 'Ceny'],
    );
    assert.equal(tariff.group, null);
    // Zo zhrnutia sprievodcu len kroky plochy, bez skupiny panelov.
    assert.equal(editTabs(state({ setupReturn: 'suhrn' }), OWNER, 'smer').group, null);
    assert.deepEqual(editTabs(state(), OWNER, 'smer'), { group: null, roof: false, tariff: null });
});

test('sprievodca nespomína ciferník ani prstenec - žiadna appka ho nemá, tarifu ukazuje pás plánu dňa', () => {
    const s = state();
    const draft = s.settingsDraft;
    const dial = /ciferník|prstenec|prstenc/i;
    for (const step of SETUP_STEPS) {
        const t = T.textsFor(s, draft, step);
        assert.doesNotMatch(`${t.title} ${t.lead}`, dial, step);
    }
    assert.doesNotMatch(T.TARIFF_DUNNO, dial);
    const one = { ...TARIFF, bands: [TARIFF.bands[0]] };
    assert.doesNotMatch(T.priceCheck(one).text, dial);
    assert.match(T.textsFor(s, draft, 'tarifa').lead, /pás plánu dňa/);
});

/** Tarifa s cenami, po zložkách s virtuálnou batériou. @param {object} [z] @param {object} [x] */
const poZlozkach = (z = {}, x = {}) => ({
    ...TARIFF,
    bands: TARIFF.bands.map((b) => ({ ...b, komodita: 0.13, price: 0.2 })),
    zlozky: { dist: 0.05, popDod: 135, popDist: 138, prebytok: /** @type {const} */ ('vb'), vykup: null, odber: null, dodavka: null, ...z },
    ...x,
});
const NB_ZDROJ = { sposob: 'huawei-northbound', pecat: ZDROJ.pecat, nazov: 'Dvorany' };

test('prehľad: pripomienka cien pri Tarife a v podnadpise, jantárová počas, červená po poslednej', () => {
    // FIXED_NOW je 5. 9. 2026; zúčtovanie 10. 9. -> prvá pripomienka 3. 9., tretia 17. 9.
    const tariff = poZlozkach({}, { zuctovanie: '2025-09-10', potvrdene: '2025-12-01' });
    const m = nastavenieModel(state({ tariff }));
    const tarifa = m.elektraren.rows[4];
    assert.deepEqual(
        [tarifa.value, tarifa.extra, tarifa.status],
        ['', '', { tone: 'stale', text: 'Blíži sa zúčtovanie 10. 9., skontroluj ceny' }],
    );
    assert.deepEqual([m.elektraren.hint, m.elektraren.hintErr, m.elektraren.hintStale], ['Skontroluj ceny v tarife', false, true]);
    const po = nastavenieModel(state({ tariff: { ...tariff, zuctovanie: '2025-08-25' } }));
    assert.deepEqual(po.elektraren.rows[4].status, { tone: 'off', text: 'Ceny nie sú nové po zúčtovaní 25. 8.' });
    assert.deepEqual([po.elektraren.hint, po.elektraren.hintErr], ['Ceny v tarife nie sú po zúčtovaní nové', true]);
    const bez = nastavenieModel(state({ tariff: { ...tariff, potvrdene: '2026-09-04' } }));
    assert.equal(bez.elektraren.rows[4].status, null);
    assert.equal(nastavenieRows(state({ tariff, now: undefined }))[4].status, null);
});

test('Vyúčtovanie na obrazovke Ceny: meranie, faktúra, po prechode zo zdroja s meraním', () => {
    const dnes = '2026-12-02';
    const merane = poZlozkach(
        { odber: 7892, dodavka: 5310, odberZ: 'huawei-northbound', odberD: '2026-11-30' },
        { potvrdene: dnes, zuctovanie: '2026-03-31' },
    );
    const a = T.vyuctovanieModel({ ...OWNER, tariff: merane, zdroj: NB_ZDROJ }, dnes);
    assert.deepEqual(a, {
        odber: false,
        dodavka: false,
        vety: [
            'Za posledný rok 7 892 kWh zo siete a 5 310 kWh do siete, z merania Huawei.',
            'Najbližšie zúčtovanie je 31. 3. 2027, appka ti 24. 3. pripomenie skontrolovať ceny.',
        ],
    });
    const bezDodavky = T.vyuctovanieModel(
        { ...OWNER, tariff: { ...merane, zlozky: { ...merane.zlozky, dodavka: null } }, zdroj: NB_ZDROJ },
        dnes,
    );
    assert.equal(bezDodavky.vety[0], 'Za posledný rok 7 892 kWh zo siete, z merania Huawei.');
    const prechod = T.vyuctovanieModel({ ...OWNER, tariff: merane, zdroj: ZDROJ }, dnes);
    assert.deepEqual(
        [prechod.odber, prechod.dodavka, prechod.vety[0]],
        [true, true, 'Naposledy z merania Huawei 30. 11. 2026, skontroluj podľa faktúry.'],
    );
    const nic = T.vyuctovanieModel({ ...OWNER, tariff: poZlozkach({ prebytok: 'nic' }), zdroj: null }, dnes);
    assert.deepEqual(nic, { odber: true, dodavka: false, vety: ['Odber za rok nájdeš na vyúčtovaní.'] });
    const vb = T.vyuctovanieModel({ ...OWNER, tariff: poZlozkach(), zdroj: null }, dnes);
    assert.deepEqual(vb.vety, ['Odber a dodávku za rok nájdeš na vyúčtovaní.']);
    assert.deepEqual(T.vyuctovanieModel({ ...OWNER, tariff: TARIFF, zdroj: null }, dnes).vety, ['Odber za rok nájdeš na vyúčtovaní.']);
});
