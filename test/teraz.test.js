import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installedKw, PLANT, SITE, TARIFF, TYPICAL_PLANT } from '../shared/config.js';
import { TERAZ_BEZI } from '../shared/messages-teraz.js';
import { kwpRoughText } from '../shared/format.js';
import { heroModel, pvFreshness } from '../shared/hero-model.js';
import {
    mozemGuessText,
    mozemOfflineText,
    TERAZ_TEXTS,
    terazBublinaText,
    terazSourceText,
    terazTodayText,
    terazTypicalText,
    terazWindowText,
    terazZaText,
} from '../shared/messages.js';
import { mesiacNaOblohe, mesiacVPoli } from '../shared/mesiac.js';
import { mozemModel } from '../shared/mozem.js';
import { odmietnute } from '../shared/pristup.js';
import { typicalSettings } from '../shared/settings.js';
import { coZapnutModel, dnesCards, pocasieTeraz, terazModel } from '../shared/teraz.js';
import { planDnaModel } from '../shared/plan-dna.js';
import { fixtureData, pvAt } from './helpers.js';

/** Miestny čas 5. 9. 2026 v Bratislave (letný čas). @param {string} hm */
const at = (hm) => new Date(`2026-09-05T${hm}:00+02:00`);

/**
 * Vstup karty: Dvorany s kioskom, meranie a predpoveď ako v danej chvíli.
 * @param {Date} now @param {object} [extra] @returns {import('../shared/teraz.js').TerazInput}
 */
function input(now, extra = {}) {
    const { forecast } = fixtureData(now);
    return {
        now,
        site: SITE,
        plant: PLANT,
        tariff: TARIFF,
        zdroj: { sposob: 'huawei-kiosk', pecat: 'v1.test-pecat-0123456789', nazov: '' },
        loading: false,
        known: 'elektraren',
        pv: pvAt(now),
        forecast,
        previewMinutes: null,
        ...extra,
    };
}

/** Vstup pri známej polohe bez panelov: typická strecha, ako ho skladá appka. @param {Date} now */
function guessInput(now) {
    const typical = typicalSettings(SITE);
    const { forecast } = fixtureData(now);
    return /** @type {import('../shared/teraz.js').TerazInput} */ ({
        now,
        ...typical,
        loading: false,
        known: 'poloha',
        pv: null,
        forecast,
        previewMinutes: null,
    });
}

/** @param {number} h @param {number} [m] */
const hm = (h, m = 0) => h * 60 + m;

test('kwpRoughText: výkon strechy na celé kWp s „asi“, najmenej 1', () => {
    assert.equal(kwpRoughText(5.22), 'asi 5 kWp');
    assert.equal(kwpRoughText(10.44), 'asi 10 kWp');
    assert.equal(kwpRoughText(7.5), 'asi 8 kWp');
    assert.equal(kwpRoughText(0.3), 'asi 1 kWp');
    // Výzva karty Môžem? aj veta karty Teraz píšu zaokrúhlené číslo, výpočet ostáva presný.
    assert.equal(installedKw(TYPICAL_PLANT), 5.22);
    assert.match(mozemGuessText(installedKw(TYPICAL_PLANT)), /typickou strechou asi 5 kWp\./);
    assert.equal(terazTypicalText(installedKw(TYPICAL_PLANT)), 'typická strecha asi 5 kWp v tvojej obci, nie tvoja');
});

test('heroModel.source: živé meranie, nameraná krivka, predpoveď, bez výkonu null', () => {
    const live = input(at('13:00'));
    assert.equal(heroModel(live).source, 'live');
    assert.equal(heroModel({ ...live, previewMinutes: hm(10) }).source, 'measured');
    assert.equal(heroModel({ ...live, previewMinutes: hm(15) }).source, 'forecast');
    assert.equal(heroModel({ ...live, pv: null, forecast: null }).source, null);
});

test('terazModel o 13:00: číslo teraz, čo zapnúť z Plánu dňa, pás odporúčaní pre kartu Dnes', () => {
    const i = input(at('13:00'));
    const m = terazModel(i);
    const hero = heroModel(i);
    assert.equal(m.kind, 'ok');
    assert.equal(m.title, 'Teraz');
    assert.equal(m.num, hero.powerText);
    assert.equal(m.sub, '', 'pod číslom nie je veta');
    assert.equal(m.retry, false);
    assert.equal(m.guess, false);
    const cards = dnesCards(i);
    assert.ok(cards && m.co && m.os);
    const base = mozemModel(i);
    const rows = base.plan?.rows ?? [];
    // Zvolený je dnešok a odznaky „potom až…“ nie sú - v predpovedi z fixtures majú slnko všetky dni.
    // Auto predvolene doma nie je (PLAN_DNA.devices) - dlaždica auta zo slnka nie je.
    assert.deepEqual(m.co, { ...coZapnutModel(rows, { nowMin: hm(13) }), den: null, auto: null });
    assert.equal(m.hreben?.zvoleny, 0);
    assert.deepEqual(
        m.co.hore.dlazdice.map((d) => d.id),
        ['pracka', 'umyvacka'],
    );
    assert.deepEqual(
        m.veci.map((v) => v.id),
        rows.map((r) => r.id),
    );
    assert.deepEqual(
        terazModel(i, { devices: ['bojler'] }).veci.map((v) => v.name),
        ['Bojler'],
        'len spotrebiče doma',
    );
    assert.equal(
        cards.today.line,
        terazTodayText({ forecastKwh: 61.4, doneKwh: /** @type {number} */ (i.pv?.dailyEnergyKwh), measured: true }),
    );
    assert.equal(cards.today.pct, Math.round((100 * /** @type {number} */ (i.pv?.dailyEnergyKwh)) / 61.4));
});

test('terazModel: detail spotrebiča - kedy, od-do, prečo, deň a úsek na osi dňa', () => {
    const m = terazModel(input(at('13:00')));
    const pracka = m.veci.find((v) => v.id === 'pracka');
    assert.deepEqual(
        { ...pracka, slot: undefined },
        {
            id: 'pracka',
            name: 'Práčka',
            tone: 'go',
            den: '',
            kedy: 'Teraz zo slnka',
            cas: '13:00 – 15:00',
            why: 'Ohrev chytí slnko.',
            slot: undefined,
            useky: [],
            energia: null,
            dni: null,
            zapis: { stav: 'moze', hotove: [], cas: null },
        },
    );
    assert.ok(pracka?.slot && pracka.slot.left > 0 && pracka.slot.width > 0);
    assert.equal(pracka?.slot?.tone, 'go');
    assert.equal(pracka?.slot?.dnes, true);
    const susicka = m.veci.find((v) => v.id === 'susicka');
    assert.equal(susicka?.tone, '');
    assert.equal(susicka?.kedy, 'Dnes zo slnka');
    const vecer = terazModel(input(at('19:50')), { devices: ['pracka', 'bojler', 'auto'] });
    assert.deepEqual(
        vecer.veci.map((v) => [v.id, v.tone, v.kedy, v.cas]),
        [
            // Kúsok NT 20:00 – 20:30 je pre bojler krátky (PLAN_DNA.lacnaMinMin), ide do ďalšieho. Auto detail nemá.
            ['bojler', '', 'Dnes z lacnej siete', '21:30 – 22:30'],
            ['pracka', '', 'Najmenej zo siete', '20:00 – 22:00'],
        ],
    );
});

test('detail spotrebiča večer: iný deň s dňom pri čase, lacná sieť modrá, noc mimo osi', () => {
    const vecer = terazModel(input(at('19:50')), { devices: ['pracka', 'bojler'] });
    // Dnes: lacná sieť modrá, bez dňa pri čase.
    assert.equal(vecer.veci[1].den, '');
    assert.equal(vecer.veci[1].slot?.tone, 'cheap');
    // Iný deň (zvolený v hrebeni): deň pri čase a úsek na tej istej osi, bez „teraz“.
    const zajtra = terazModel(input(at('19:50')), { devices: ['pracka', 'bojler'], den: 1 });
    const pracka = zajtra.veci.find((v) => v.id === 'pracka');
    assert.equal(pracka?.den, 'Zajtra');
    assert.equal(pracka?.kedy, 'Zajtra zo slnka');
    assert.equal(pracka?.slot?.dnes, false);
    assert.equal(pracka?.slot?.tone, 'go');
    // Os je celý deň 0 - 24 h (docs/navrhy/teraz-panely-zladenie.html): lacná sieť v noci je na nej po polnoc.
    const noc = terazModel(input(at('23:00')), { devices: ['bojler'] });
    assert.equal(noc.veci[0].cas, '23:30 – 07:30');
    assert.equal(noc.veci[0].slot?.left, Math.round(((23 * 60 + 30) / 1440) * 1000) / 10);
    assert.equal(noc.veci[0].slot?.tone, 'cheap');
});

test('terazModel: os dňa detailu spotrebiča - celý deň 0 - 24 h po šiestich hodinách, teraz je na nej aj v noci', () => {
    const os = terazModel(input(at('13:00'))).os;
    assert.deepEqual(
        os?.ticks.map((t) => [t.label, t.at]),
        [
            ['0', 0],
            ['6', 25],
            ['12', 50],
            ['18', 75],
            ['24', 100],
        ],
    );
    assert.equal(os?.now, Math.round(((13 * 60) / 1440) * 1000) / 10);
    assert.equal(terazModel(input(at('23:00'))).os?.now, Math.round(((23 * 60) / 1440) * 1000) / 10);
});

test('terazModel: meranie mlčí - odhad z krivky dňa, povie odkedy; plán a odporúčanie z predpovede', () => {
    // Posledné meranie o 11:40, teraz je 13:00.
    const stale = { ...pvAt(at('11:40')) };
    const i = input(at('13:00'), { pv: stale });
    const m = terazModel(i);
    const hero = heroModel(i);
    // heroModel ráta to isté: staré číslo z kiosku sa netvári ako výkon teraz.
    assert.equal(m.num, hero.powerText);
    assert.equal(hero.source, 'forecast');
    assert.ok(Number.isFinite(stale.realTimePowerKw));
    assert.notEqual(Number(m.num), stale.realTimePowerKw);
    // Odhad povie pás pod číslom. Čas je posledný bod krivky, ten istý, aký ukazuje riadok stavu merania.
    const since = pvFreshness({ now: at('13:00'), pv: stale, site: SITE }).time;
    assert.deepEqual(m.note, {
        title: TERAZ_TEXTS.noteTitle,
        text: `Meranie neodpovedá od ${since}. Kým sa neozve, číslo počíta z počasia.`,
        btn: '',
        znova: false,
    });
    // Kiosk nastavený, meranie vôbec neprišlo.
    assert.equal(terazModel(input(at('13:00'), { pv: null })).note?.text, 'Meranie neodpovedá. Kým sa neozve, číslo počíta z počasia.');
});

test('terazModel: bez merania pás odhadu vedie k pripojeniu, s meraním pás nie je', () => {
    const bez = input(at('13:00'), { pv: null, zdroj: null });
    const m = terazModel(bez);
    assert.deepEqual(m.note, { title: TERAZ_TEXTS.noteTitle, text: TERAZ_TEXTS.noteText, btn: TERAZ_TEXTS.noteBtn, znova: false });
    assert.deepEqual(terazModel(bez, { voice: 'slusny' }).note, {
        title: 'Odhad z predpovede, nie vaša strecha',
        text: 'Appka nemá údaje z vášho meniča. Číslo počíta z počasia.',
        btn: TERAZ_TEXTS.noteBtn,
        znova: false,
    });
    // Zvolený čas pás nechá, aj keď ide do minulosti.
    assert.deepEqual(terazModel({ ...bez, previewMinutes: hm(9) }).note, m.note);
    // Živé meranie: pás nie je, ani pri zvolenom čase v budúcnosti.
    assert.equal(terazModel(input(at('13:00'))).note, null);
    assert.equal(terazModel(input(at('13:00'), { previewMinutes: hm(15) })).note, null);
    // Typická strecha má vlastnú výzvu, pás odhadu nie.
    assert.equal(terazModel(guessInput(at('13:00'))).note, null);
});

test('terazModel: výrobca prístup odmietol - pás povie prečo a vedie k opätovnému pripojeniu', () => {
    const zdroj = { sposob: 'huawei-northbound', pecat: 'v1.AbCdEfGhIjKlMnOpQrStUvWxYz012345', nazov: '' };
    const now = at('13:00');
    const pristup = odmietnute(odmietnute(null, zdroj, now, '', false), zdroj, now, 'prihlasenie:20400', false);
    const i = input(now, { zdroj, pv: null, pristup });
    assert.deepEqual(terazModel(i).note, {
        title: TERAZ_TEXTS.noteTitle,
        text: 'Huawei prestal prijímať prístup. Kým meranie nepripojíš znova, číslo počíta z počasia.',
        btn: TERAZ_TEXTS.noteAgainBtn,
        znova: true,
    });
    assert.match(terazModel(i, { voice: 'slusny' }).note?.text ?? '', /Kým meranie nepripojíte znova/);
});

test('terazModel: noc - výkon 0, bez vety pod číslom, okno, ktoré už bolo, a lacná sieť', () => {
    const vecer = terazModel(input(at('21:00')));
    assert.equal(vecer.num, '0');
    assert.equal(vecer.sub, '');
    assert.match(dnesCards(input(at('21:00')))?.today.window ?? '', /^Okno na veľké veci bolo /);
    const noc = terazModel(input(at('02:00')));
    assert.equal(noc.sub, '');
    assert.match(dnesCards(input(at('02:00')))?.today.window ?? '', /^Okno na veľké veci \d/);
});

test('terazModel: načítavanie, bez dát, bez polohy', () => {
    const loading = terazModel(input(at('13:00'), { pv: null, forecast: null, loading: true }));
    assert.equal(loading.kind, 'loading');
    assert.equal(loading.num, '');
    assert.equal(loading.retry, false);
    assert.equal(loading.sub, '');

    const off = terazModel(input(at('13:00'), { pv: null, forecast: null }));
    assert.equal(off.kind, 'offline');
    assert.equal(off.num, '–');
    assert.equal(off.retry, true);
    assert.equal(off.sub, mozemOfflineText({ online: true, zdroj: true, pvOk: false, pvSince: null }));
    assert.equal(off.co, null);
    assert.equal(off.os, null);
    assert.equal(
        terazModel(input(at('13:00'), { pv: null, forecast: null }), { online: false }).sub,
        mozemOfflineText({ online: false, zdroj: true, pvOk: false, pvSince: null }),
    );

    const ask = terazModel(input(at('13:00'), { known: 'nic' }));
    assert.equal(ask.kind, 'ask');
    assert.equal(ask.ask, true);
});

test('terazModel: poloha bez panelov - typická strecha s „~“ a výzva, výpočet ako pre uloženú typickú strechu', () => {
    const g = guessInput(at('13:00'));
    const m = terazModel(g);
    assert.equal(m.estimate, true);
    assert.equal(m.guess, true);
    assert.equal(m.num, `~${heroModel(g).powerText}`);
    assert.equal(m.sub, 'typická strecha asi 5 kWp v tvojej obci, nie tvoja');
    assert.ok(m.co, 'čo zapnúť aj z typickej strechy');
    assert.match(dnesCards(g)?.today.line ?? '', /podľa nej už asi/);
});

test('terazModel: predpoveď z iného dňa (po polnoci pred obnovou) netvrdí dnešok ani jasnú oblohu', () => {
    const i = input(at('13:00'));
    const zajtra = { ...i, now: new Date(at('13:00').getTime() + 86400000), pv: null, zdroj: null };
    const m = terazModel(zajtra);
    assert.equal(dnesCards(zajtra)?.today.line, '');
    assert.equal(dnesCards(zajtra)?.today.pct, null);
    assert.equal(m.sub, '');
});

test('texty karty Teraz', () => {
    assert.equal(terazSourceText('live'), 'živé meranie');
    assert.equal(terazSourceText('measured'), 'namerané');
    assert.equal(terazSourceText('forecast'), 'odhad z predpovede');
    assert.equal(terazWindowText({ from: hm(9, 15), to: hm(16, 45) }, false), 'Okno na veľké veci 09:15 – 16:45.');
    assert.equal(terazWindowText({ from: hm(9), to: hm(17) }, true), 'Okno na veľké veci bolo 09:00 – 17:00.');
    assert.equal(terazWindowText(null, false), 'Okno na veľké veci dnes nebude.');
    assert.equal(terazTodayText({ forecastKwh: 61.4, doneKwh: 31.7, measured: true }), 'Predpoveď 61,4 kWh, už nabehlo 31,7 kWh.');
    assert.equal(terazTodayText({ forecastKwh: 30, doneKwh: 12.04, measured: false }), 'Predpoveď 30,0 kWh, podľa nej už asi 12,0 kWh.');
});

test('terazModel: počasie v pozadí - z merania cez deň, z predpovede v noci, vždy teraz', () => {
    // 13:00: menič meria; keď dáva len zlomok jasnej oblohy, je zamračené, hoci predpoveď hovorí jasno.
    const i = input(at('13:00'));
    const den = terazModel(i).pocasie;
    assert.equal(den?.noc, false);
    assert.equal(den?.zrazky, null);
    assert.equal(den?.mesiac, null);
    const slabo = { ...i, pv: { ...i.pv, realTimePowerKw: 0.3 } };
    assert.equal(terazModel(slabo).pocasie?.jas, 'zamracene');
    // Zvolený čas v grafe dňa pozadie nemení.
    assert.deepEqual(terazModel({ ...slabo, previewMinutes: 18 * 60 }).pocasie, terazModel(slabo).pocasie);
    // 22:30: noc, s hviezdami nad elektrárňou.
    const noc = terazModel(input(at('22:30'))).pocasie;
    assert.equal(noc?.noc, true);
    assert.ok(Array.isArray(noc?.hviezdy));
    assert.equal(den?.hviezdy, null);
    // Bez predpovede kresba nie je.
    assert.equal(terazModel({ ...i, forecast: null }).pocasie, null);
});

test('pocasieTeraz: počasie v zvolenej chvíli - Mesiac, hviezdy aj jas idú za časom', () => {
    const slabo = { ...input(at('13:00')), pv: { ...input(at('13:00')).pv, realTimePowerKw: 0.3 } };
    assert.deepEqual(pocasieTeraz(slabo), terazModel(slabo).pocasie);
    assert.equal(pocasieTeraz(slabo)?.jas, 'zamracene', 'teraz z merania');
    // O 18:00 dopredu podľa predpovede (jasný deň).
    assert.equal(pocasieTeraz({ ...slabo, previewMinutes: 18 * 60 })?.jas, 'jasno');
    const noc = pocasieTeraz(input(at('22:30')));
    const neskor = pocasieTeraz({ ...input(at('22:30')), previewMinutes: 23 * 60 + 32 });
    assert.notDeepEqual(neskor?.hviezdy, noc?.hviezdy);
    // O 23:32 je Mesiac ešte pod obzorom, nad ránom stojí v poli.
    assert.equal(neskor?.mesiac, null);
    const rano = pocasieTeraz({ ...input(at('22:30')), previewMinutes: 4 * 60 });
    assert.deepEqual(rano?.mesiac, mesiacVPoli(mesiacNaOblohe(at('04:00'), SITE.lat, SITE.lon)));
    assert.equal(pocasieTeraz({ ...slabo, forecast: null }), null);
    assert.equal(pocasieTeraz({ ...slabo, known: 'nic' }), null);
});

// ---- Nová karta Teraz (docs/navrhy/teraz-navrh-2.html) ----

const VSETKO = ['pracka', 'umyvacka', 'susicka', 'auto', 'bojler'];
/** Riadky Plánu dňa v danej chvíli. @param {ReturnType<typeof input>} i */
const riadky = (i) => planDnaModel(i, { devices: VSETKO })?.rows ?? [];
/** @param {string} hm */
const minuta = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));

test('čo zapnúť na poludnie: tri dlaždice zo slnka, zvyšok dneška za nimi podľa času', () => {
    const m = coZapnutModel(riadky(input(at('13:00'))), { nowMin: minuta('13:00') });
    assert.deepEqual(
        m.hore.dlazdice.map((d) => [d.id, d.tone]),
        [
            ['pracka', 'go'],
            ['umyvacka', 'go'],
            ['bojler', 'go'],
        ],
    );
    // Dlaždica ako Bojler (docs/navrhy/teraz-dlazdice-odrazky.html): veľké číslo, meno, odrážky - čo urobiť a odkiaľ.
    assert.deepEqual(
        [m.hore.dlazdice[0].pred, m.hore.dlazdice[0].velky, m.hore.dlazdice[0].meno, m.hore.dlazdice[0].odr],
        ['', '13:00', 'Práčka', ['zapni teraz', 'zo slnka']],
    );
    assert.equal(m.hore.dalsi, null);
    assert.deepEqual(
        m.riadky.map((r) => [r.id, r.cas, r.odr]),
        [['susicka', '15:00', ['po práčke']]],
    );
});

test('čo zapnúť večer: lacná sieť teraz s koncom pásma', () => {
    const rows = riadky(input(at('21:20')));
    const m = coZapnutModel(rows, { nowMin: minuta('21:20') });
    const dl = (/** @type {typeof m} */ x, /** @type {string} */ id) => {
        const d = x.hore.dlazdice.find((y) => y.id === id);
        return d && [d.pred, d.velky, d.meno, d.odr];
    };
    assert.equal(dl(m, 'auto'), undefined, 'auto v Pláne dňa nie je');
    assert.deepEqual(dl(m, 'bojler'), ['do', '22:30', 'Bojler', ['zapni teraz', 'lacná elektrina']]);
    // Čo čaká na iný deň, v mriežke nie je - núdzové časy dodáva karta (shared/tyzden.js).
    assert.deepEqual(m.riadky, []);
    // Slušný tón.
    const slusne = coZapnutModel(rows, { nowMin: minuta('21:20') }, 'slusny');
    assert.deepEqual(dl(slusne, 'bojler'), ['do', '22:30', 'Bojler', ['zapnite teraz', 'lacná elektrina']]);
});

test('čo zapnúť v noci: teraz nič, najbližšia vec s odpočtom, lacné pásmo cez polnoc', () => {
    const m = coZapnutModel(riadky(input(at('23:00'))), { nowMin: minuta('23:00') });
    // Pásik v noci: všetko zo siete.
    assert.deepEqual(m.hore.dalsi, {
        id: 'bojler',
        name: 'Bojler',
        zn: 'start',
        cas: '23:30',
        odr: ['za 30 min', 'lacná elektrina'],
        // Na dlaždici len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): lacné pásmo dokedy je.
        mv: [{ zn: 'koniec', t: '07:30' }],
        podiel: 0,
        draha: 0,
    });
    assert.deepEqual(m.riadky, [], 'auto v Pláne dňa nie je');
});

test('čo zapnúť: počkaj na slnko, núdzové časy a odznak „potom“, bez riadkov nič', () => {
    /** @type {any[]} */
    const rows = [
        { id: 'pracka', name: 'Práčka', kind: 'sun', start: 9 * 60, end: 11 * 60, after: null, podiel: 0.6, draha: 0.1 },
        { id: 'bojler', name: 'Bojler', kind: 'sun', start: 12 * 60, end: 13 * 60, after: null, podiel: 1, draha: 0 },
        {
            id: 'umyvacka',
            name: 'Umývačka',
            kind: 'later',
            day: { name: 'Streda', date: '2026-09-09', index: 3, start: 8 * 60 },
            end: 10 * 60 + 30,
            after: null,
            podiel: 1,
            draha: 0,
        },
        { id: 'susicka', name: 'Sušička', kind: 'none' },
    ];
    const nudza = [
        {
            id: 'umyvacka',
            name: 'Umývačka',
            kind: 'nudza',
            cas: '12:00',
            odr: ['polovica zo slnka', 'celá v stredu'],
            mv: [],
            podiel: 50,
            draha: 20,
        },
    ];
    const potom = { bojler: { text: 'potom až v stredu', kratko: 'St', dlho: true } };
    const m = coZapnutModel(rows, { nowMin: 7 * 60 + 30, nudza, potom }, 'slusny');
    // Slnko pokryje len 60 % prania: pásik to ukáže a odrážka povie slovom.
    assert.deepEqual(m.hore.dalsi, {
        id: 'pracka',
        name: 'Práčka',
        zn: 'start',
        cas: '09:00',
        odr: ['za 1 h 30 min', 'väčšina zo slnka'],
        mv: [
            { zn: 'slnko', t: '60\u00a0%' },
            { zn: 'koniec', t: '11:00' },
        ],
        podiel: 60,
        // Zvyšok 40 %: 10 % v drahom pásme, 30 % v lacnom - pásik má tri farby.
        draha: 10,
    });
    // Zvyšok dneška podľa času, potom núdzové časy - jedna mriežka, bez nadpisov.
    assert.deepEqual(m.riadky[0], {
        id: 'bojler',
        name: 'Bojler',
        kind: 'sun',
        zn: 'start',
        cas: '12:00',
        // Odznak je na dlaždici skratka dňa pri ikone, veta ostáva čítačke a detailu.
        odr: ['dobehne 13:00'],
        mv: [{ zn: 'koniec', t: '13:00' }],
        podiel: 100,
        draha: 0,
        potom: potom.bojler,
    });
    assert.deepEqual(m.riadky.slice(1), nudza);
    // Bez núdzových časov sa veci na iný deň a „tento týždeň nie“ v mriežke neukážu.
    assert.equal(coZapnutModel(rows, { nowMin: 7 * 60 + 30 }).riadky.length, 1);
    // Dlaždica toho, čo ide teraz zo slnka, nesie odznak; lacná sieť nie. Plná značka štartu = teraz.
    const ide = coZapnutModel(rows, { nowMin: 12 * 60, potom });
    const bojler = ide.hore.dlazdice.find((d) => d.id === 'bojler');
    assert.deepEqual(
        [bojler?.zn, bojler?.odr, bojler?.mv, bojler?.potom, bojler?.podiel],
        ['teraz', ['zapni teraz', 'zo slnka'], [{ zn: 'koniec', t: '13:00' }], potom.bojler, 100],
    );
    // Práčka ďalej dnes (najbližšie je bojler): druhá odrážka povie, koľko dá slnko; odznak ju nahradí.
    const skoro = [{ ...rows[1], start: 6 * 60 }, rows[0]];
    const rano = coZapnutModel(skoro, { nowMin: 5 * 60 });
    assert.deepEqual(rano.riadky[0], {
        id: 'pracka',
        name: 'Práčka',
        kind: 'sun',
        zn: 'start',
        cas: '09:00',
        odr: ['dobehne 11:00', 'väčšina zo slnka'],
        mv: [
            { zn: 'slnko', t: '60\u00a0%' },
            { zn: 'koniec', t: '11:00' },
        ],
        podiel: 60,
        draha: 10,
        potom: null,
    });
    const ranoPotom = coZapnutModel(skoro, { nowMin: 5 * 60, potom: { pracka: potom.bojler } });
    assert.deepEqual([ranoPotom.riadky[0].odr, ranoPotom.riadky[0].potom], [['dobehne 11:00', 'väčšina zo slnka'], potom.bojler]);
    // Práčka teraz: v dlaždici „väčšina zo slnka“ namiesto „zo slnka“.
    const pranie = coZapnutModel(rows, { nowMin: 9 * 60 });
    assert.deepEqual(pranie.hore.dlazdice[0].odr, ['zapni teraz', 'väčšina zo slnka']);
    const nic = coZapnutModel([], { nowMin: 22 * 60 });
    assert.deepEqual([nic.hore.dlazdice, nic.hore.dalsi, nic.riadky], [[], null, []]);
});

test('čo zapnúť večer po praní: sušička zo siete nie je „zo slnka“, ani keď je na rade teraz', () => {
    // Práčka dobehla o 17:00, o 20:35 je tma - sušičku plán dá hneď, celú zo siete.
    const i = input(at('20:35'), { bezi: [{ id: 'pracka', d: '2026-09-05', m: 15 * 60, k: 17 * 60 }] });
    const rows = riadky(i);
    assert.deepEqual(
        rows.filter((r) => r.id === 'susicka').map((r) => r.kind),
        ['siet'],
    );
    const m = coZapnutModel(rows, { nowMin: minuta('20:35') });
    const susicka = m.hore.dlazdice.find((d) => d.id === 'susicka');
    assert.deepEqual([susicka?.tone, susicka?.velky, susicka?.odr, susicka?.potom], ['siet', '20:45', ['zapni teraz', 'zo siete'], null]);
    // Detail a odčítanie grafu povedia to isté.
    const t = terazModel(i);
    assert.equal(t.veci.find((v) => v.id === 'susicka')?.kedy, 'Teraz zo siete');
    // Keď ešte nie je na rade, ide ako ďalšia vec s odpočtom - tiež zo siete.
    const skor = coZapnutModel(rows, { nowMin: minuta('20:00') });
    assert.deepEqual(skor.hore.dalsi?.odr, ['za 45 min', 'zo siete']);
});

test('čas do niečoho', () => {
    assert.equal(terazZaText(45), '45 min');
    assert.equal(terazZaText(120), '2 h');
    assert.equal(terazZaText(95), '1 h 35 min');
});

/** Behy „Už beží“ 5. 9. 2026: umývačka od 12:00 (beží o 13:00), práčka od 9:30 (dobehla). */
const ZAPISY = [
    { id: 'umyvacka', d: '2026-09-05', m: hm(12), k: hm(14, 30) },
    { id: 'pracka', d: '2026-09-05', m: hm(9, 30), k: hm(11, 30) },
];
/** Detail spotrebiča z modelu, ktorý tam musí byť. @param {ReturnType<typeof terazModel>} m @param {string} id */
function detail(m, id) {
    const v = m.veci.find((x) => x.id === id);
    if (!v) throw new Error(`model nemá ${id}`);
    return v;
}

test('spotrebič beží: dlaždica „beží“ hore; dobehnutý má dlaždicu s ďalším časom a odrážkou „dnes už 1×“', () => {
    const co = terazModel(input(at('13:00'), { bezi: ZAPISY })).co;
    if (!co) throw new Error('bez Čo zapnúť');
    assert.deepEqual(
        co.bezi.map((t) => ({ ...t, podiel: t.podiel > 0 })),
        [
            {
                id: 'umyvacka',
                tone: 'bezi',
                meno: 'Umývačka',
                pred: 'do',
                zn: 'koniec',
                velky: '14:30',
                odr: ['beží', 'ešte 1 h 30 min'],
                mv: [{ zn: 'zostava', t: '1 h 30 min' }],
                podiel: true,
                draha: 0,
            },
        ],
    );
    assert.equal('hotovo' in co, false, 'dobehnutý vlastnú dlaždicu nemá');
    const dlazdice = [...co.hore.dlazdice, ...(co.hore.dalsi ? [co.hore.dalsi] : []), ...co.riadky];
    assert.ok(!dlazdice.some((t) => t.id === 'umyvacka'), 'čo beží, sa nerozvrhuje');
    const pracka = dlazdice.find((t) => t.id === 'pracka');
    if (!pracka) throw new Error('práčka nemá ďalší čas');
    // Na dlaždici odznak „1×“ pri ikone, veta „dnes už 1×“ pre čítačku a detail.
    assert.deepEqual(pracka.potom, { text: 'dnes už 1×', kratko: '1×', dlho: false });
});

test('spotrebič beží: detail so zápisom, krémový úsek na osi; zapísať sa dajú len práčka, sušička a umývačka', () => {
    const m = terazModel(input(at('13:00'), { bezi: ZAPISY }));
    const umyvacka = detail(m, 'umyvacka');
    assert.deepEqual(
        { ...umyvacka, slot: undefined, why: undefined, useky: undefined, energia: undefined, dni: undefined },
        {
            id: 'umyvacka',
            name: 'Umývačka',
            tone: 'bezi',
            den: '',
            kedy: 'Beží',
            cas: '12:00 – 14:30',
            why: undefined,
            slot: undefined,
            useky: undefined,
            energia: undefined,
            dni: undefined,
            zapis: { stav: 'bezi', hotove: [], cas: { zvysok: null, od: '12:00', max: '13:00', konci: 'skončí o 14:30' } },
        },
    );
    assert.equal(umyvacka.slot && umyvacka.slot.tone, 'bezi');
    const pracka = detail(m, 'pracka');
    assert.deepEqual('zapis' in pracka && pracka.zapis, {
        stav: 'moze',
        hotove: [{ text: 'Dnes už prala', cas: '09:30 – 11:30' }],
        cas: null,
    });
    const susicka = detail(m, 'susicka');
    assert.equal('zapis' in susicka && susicka.zapis && susicka.zapis.stav, 'moze');
    assert.equal('zapis' in detail(terazModel(input(at('13:00')), { devices: ['bojler'] }), 'bojler'), false);
    // Práčka zapnutá práve teraz: zvyšok programu, prvý beh dňa v hotových.
    const prave = detail(
        terazModel(input(at('13:00'), { bezi: [ZAPISY[1], { id: 'pracka', d: '2026-09-05', m: hm(13), k: hm(15) }] })),
        'pracka',
    );
    assert.equal(prave.why, 'Nastav, koľko ukazuje práčka.');
    assert.deepEqual('zapis' in prave && prave.zapis, {
        stav: 'bezi',
        hotove: [{ text: 'Dnes už prala', cas: '09:30 – 11:30' }],
        cas: { zvysok: { h: 2, m: 0 }, od: null, max: '13:00', konci: 'skončí o 15:00' },
    });
    const kratko = detail(
        terazModel(input(at('13:00'), { bezi: [{ id: 'susicka', d: '2026-09-05', m: hm(11, 35), k: hm(13, 5) }] })),
        'susicka',
    );
    assert.deepEqual('zapis' in kratko && kratko.zapis?.cas?.zvysok, { h: 0, m: 5 });
});

test('detail spotrebiča: dnešné behy plné na osi, energia dnes odhadom z typického programu', () => {
    const m = terazModel(input(at('13:00'), { bezi: ZAPISY }));
    /** @param {string} id */
    const dnes = (id) => {
        const v = detail(m, id);
        return { useky: 'useky' in v ? (v.useky ?? []) : [], energia: 'energia' in v ? (v.energia ?? null) : null };
    };
    // Na osi je plné len to, čo už bežalo (12:00 až teraz 13:00); energia podľa toho, koľko z programu prešlo.
    assert.deepEqual(
        dnes('umyvacka').useky.map((u) => [u.left, u.width]),
        [[50, 4.2]],
    );
    assert.equal(dnes('umyvacka').energia?.suhrn, '1× dnes · odhad podľa typického programu');
    // Dobehnuté pranie 9:30 – 11:30: celý typický program (1 kWh).
    assert.equal(dnes('pracka').energia?.spolu, '≈ 1,0 kWh');
    assert.deepEqual(
        dnes('pracka').useky.map((u) => [u.left, u.width]),
        [[39.6, 8.3]],
    );
    assert.equal(dnes('susicka').energia, null, 'bez behov dnes energia nie je');
});

test('spotrebič na zásuvke (U1): bez „Už beží“ a nastavenia času, so zmeraným príkonom; zásuvka, ktorá mlčí, nie', () => {
    const teraz = at('13:00').getTime();
    const zasuvky = { pracka: { at: teraz - 60000, w: 2100, bezi: true }, umyvacka: { at: teraz - 60000, w: 3, bezi: false } };
    const m = terazModel(input(at('13:00'), { bezi: [{ id: 'pracka', d: '2026-09-05', m: hm(12), k: hm(14) }], zasuvky }));
    assert.deepEqual('zapis' in detail(m, 'pracka') && detail(m, 'pracka').zapis, { stav: 'meria', hotove: [], cas: null, w: 2100 });
    assert.deepEqual('zapis' in detail(m, 'umyvacka') && detail(m, 'umyvacka').zapis, { stav: 'meria', hotove: [], cas: null, w: 3 });
    assert.equal('zapis' in detail(m, 'susicka') && detail(m, 'susicka').zapis?.stav, 'moze');
    const stara = { pracka: { at: teraz - 60 * 60000, w: 0, bezi: false } };
    const mlci = terazModel(input(at('13:00'), { zasuvky: stara }));
    assert.equal('zapis' in detail(mlci, 'pracka') && detail(mlci, 'pracka').zapis?.stav, 'moze');
    assert.equal(detail(m, 'pracka').why, TERAZ_BEZI.zasuvka.why);
    // Príkon zo zásuvky ide na koniec riadku pod nadpisom detailu, keď spotrebič nebeží, nie je.
    assert.equal(TERAZ_BEZI.zasuvka.kw(2100), '2,1 kW');
    assert.equal(TERAZ_BEZI.zasuvka.kw(3), '');
});

test('spotrebič na zásuvke beží dlhšie ako zvyčajne (V2 + D2): dlaždica s príkonom a začiatkom, detail od začiatku', () => {
    const teraz = at('13:00').getTime();
    // Worker zapísal koniec minútu po hlásení (za typickou dĺžkou), telefón ho predĺžil o ZASUVKA.ozyvaMin.
    const zasuvky = { susicka: { at: teraz - 60000, w: 900, bezi: true } };
    const beh = { id: 'susicka', d: '2026-09-05', m: hm(10) + 50, k: hm(12) + 59 + 10 };
    const m = terazModel(input(at('13:00'), { bezi: [beh], zasuvky }));
    const dl = m.co?.bezi.find((b) => b.id === 'susicka');
    assert.deepEqual(dl && { zn: dl.zn, velky: dl.velky, za: 'za' in dl ? dl.za : null, mv: dl.mv }, {
        zn: 'kwh',
        velky: '0,9',
        za: 'kW',
        mv: [{ zn: 'start', t: '10:50' }],
    });
    const v = detail(m, 'susicka');
    assert.equal(v.cas, 'od 10:50');
    assert.equal(v.why, TERAZ_BEZI.zasuvka.whyDlhsi);
    // Koniec ďaleko za hlásením je odhad podľa typickej dĺžky: dlaždica s koncom ako doteraz.
    const odhad = terazModel(input(at('13:00'), { bezi: [{ ...beh, k: hm(14) }], zasuvky }));
    assert.equal(odhad.co?.bezi.find((b) => b.id === 'susicka')?.zn, 'koniec');
    assert.equal(detail(odhad, 'susicka').cas, '10:50 – 14:00');
    // Úsek na osi končí na teraz, nie na predĺženom konci.
    const w = (/** @type {any} */ x) => x.slot.width;
    assert.ok(w(v) < w(detail(terazModel(input(at('13:00'), { bezi: [{ ...beh, k: hm(13) + 1 }], zasuvky: {} })), 'susicka')) + 0.5);
});

test('spotrebič na zásuvke so štvrťhodinami: slnko a sieť zo zmeranej energie, nie z Plánu dňa - aj pásik dlaždice', () => {
    const teraz = at('13:00').getTime();
    const behy = [
        { id: 'pracka', d: '2026-09-05', m: hm(9), k: hm(11) },
        { id: 'pracka', d: '2026-09-05', m: hm(12), k: hm(14) },
    ];
    // Ranné pranie celé zo slnka, bežiace: prvá štvrťhodina zo siete, druhá zo slnka.
    const zasuvky = {
        pracka: {
            at: teraz - 60000,
            w: 2100,
            bezi: true,
            wh: 600,
            od: at('12:00').getTime(),
            q: /** @type {Array<[number, number]>} */ ([
                [400, 400],
                [200, 0],
            ]),
            dnes: [{ m: hm(9), wh: 900, od: at('09:00').getTime(), q: /** @type {Array<[number, number]>} */ ([[900, 0]]) }],
        },
    };
    const m = terazModel(input(at('13:00'), { bezi: behy, zasuvky }));
    const v = detail(m, 'pracka');
    const e = 'energia' in v ? v.energia : null;
    assert.deepEqual(
        e?.casti.map((c) => [c.tone, c.v]),
        [
            ['slnko', '1,1 kWh'],
            ['siet', '0,4 kWh'],
            ['vt', '0,0 kWh'],
        ],
    );
    assert.equal(e?.spolu, '1,5 kWh');
    assert.deepEqual(
        ('useky' in v ? (v.useky ?? []) : []).map((u) => u.tone),
        ['slnko', 'siet'],
        'ráno prevládalo slnko, teraz sieť',
    );
    assert.equal(m.co?.bezi.find((t) => t.id === 'pracka')?.podiel, 33, 'pásik bežiacej práčky podľa merania');
});

test('detail spotrebiča bez merania: podiel slnka z Plánu dňa (0 až 1) rozdelí odhad energie', () => {
    // Pri 13:00 v septembri je na pranie od 12:00 slnko - nie takmer všetko zo siete ako pri podiele delenom 100.
    const v = detail(terazModel(input(at('13:00'), { bezi: [{ id: 'pracka', d: '2026-09-05', m: hm(9, 30), k: hm(11, 30) }] })), 'pracka');
    const e = 'energia' in v ? v.energia : null;
    const slnko = e?.casti.find((c) => c.tone === 'slnko')?.wh ?? 0;
    assert.ok(slnko > 500, `zo slnka ${slnko} Wh z 1 kWh`);
});

test('nastavenie času: po „Už beží“ návrh, ktorý ešte nie je uložený - kolieska práčky, čas zapnutia umývačky', () => {
    const cas = (/** @type {any} */ m, /** @type {string} */ id) => {
        const v = detail(m, id);
        return 'zapis' in v ? v.zapis?.cas : undefined;
    };
    const pracka = cas(terazModel(input(at('13:00'), { vecNavrh: { id: 'pracka', min: 155 } })), 'pracka');
    assert.deepEqual(pracka, { zvysok: { h: 2, m: 35 }, od: null, max: '13:00', konci: 'skončí o 15:35' });
    // Návrh patrí len svojmu spotrebiču.
    assert.equal(cas(terazModel(input(at('13:00'), { vecNavrh: { id: 'pracka', min: 155 } })), 'susicka'), null);
    // Umývačka zapnutá dávno už dobehla.
    const umyvacka = cas(terazModel(input(at('13:00'), { vecNavrh: { id: 'umyvacka', min: hm(9) } })), 'umyvacka');
    assert.deepEqual(umyvacka, { zvysok: null, od: '09:00', max: '13:00', konci: 'dobehla o 11:30' });
});

test('terazBublinaText: čo sa nastavilo a či príde oznámenie o konci', () => {
    assert.equal(terazBublinaText('pracka', { k: hm(17, 15) }, hm(14), 'ok'), 'Práčka skončí o 17:15 · dám vedieť');
    assert.equal(terazBublinaText('susicka', { k: hm(17, 15) }, hm(14), null), 'Sušička skončí o 17:15');
    assert.equal(terazBublinaText('pracka', { k: hm(17, 15) }, hm(14), 'zakazane'), 'Práčka skončí o 17:15 · oznámenie nepríde');
    assert.equal(terazBublinaText('umyvacka', { k: hm(12) }, hm(14), 'ok'), 'Umývačka dobehla o 12:00');
    assert.equal(terazBublinaText('pracka', null, hm(14), 'ok'), 'Práčka nebeží');
});

test('detail spotrebiča na zásuvke: energia zmeraná zásuvkou bez „≈“, 14 dní behov od Workera s dneškom z telefónu', () => {
    const teraz = at('13:00').getTime();
    const behy = [
        { id: 'pracka', d: '2026-09-05', m: hm(9), k: hm(11) },
        { id: 'pracka', d: '2026-09-05', m: hm(12), k: hm(14) },
    ];
    const zasuvky = { pracka: { at: teraz - 60000, w: 2100, bezi: true, wh: 600, dnes: [{ m: hm(9), wh: 900 }] } };
    const behyDni = { pracka: [...Array(13).fill(1), 0] };
    const v = detail(terazModel(input(at('13:00'), { bezi: behy, zasuvky, behyDni })), 'pracka');
    const e = 'energia' in v ? v.energia : null;
    assert.equal(e?.spolu, '1,5 kWh', 'skončený 0,9 kWh a bežiaci 0,6 kWh zo zásuvky');
    assert.equal(e?.suhrn, '2× dnes · zmerala zásuvka');
    const dni = 'dni' in v ? v.dni : null;
    assert.deepEqual(
        dni?.stlpce.slice(-2).map((s) => s.casti),
        [[{ tone: 'beh', h: 45.5 }], [{ tone: 'beh', h: 90.9 }]],
        'dnes 2 behy z telefónu, nie 0 od Workera',
    );
    // Beh, ktorý zásuvka nezmerala (starší Worker bez `dnes`), je odhad.
    const odhad = detail(
        terazModel(input(at('13:00'), { bezi: behy, zasuvky: { pracka: { at: teraz - 60000, w: 2100, bezi: true, wh: 600 } } })),
        'pracka',
    );
    assert.equal('energia' in odhad && odhad.energia?.suhrn, '2× dnes · odhad podľa typického programu');
    assert.equal('dni' in odhad && odhad.dni, null, 'bez počtov od Workera riadok 14 dní nie je');
});
