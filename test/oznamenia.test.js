import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DAYS, ALL_MONTHS, OZNAMENIA, PLAN_DNA, PLANT, SITE, TARIFF } from '../shared/config.js';
import { bojlerZmenaText, koniecText, oznameniaTexts, planNoticeText } from '../shared/messages.js';
import {
    cielPushu,
    klikCiel,
    klikUrl,
    klikZnacka,
    koniecNotice,
    klikZAdresy,
    morningDue,
    odberTrebaObnovit,
    oznameniaDefault,
    oznamOvladanie,
    parseOznamenia,
    planNotice,
    reminderNotice,
    swInput,
    swVstupy,
    swNotice,
    vapidKeyBytes,
} from '../shared/oznamenia.js';
import { dayCtx } from '../shared/mozem-jadro.js';
import { planDna } from '../shared/plan-dna.js';
import { buildForecast } from '../shared/solar.js';
import { naucenaPredpoved } from '../shared/ucenie.js';
import { fixture, fixtureData } from './helpers.js';

/** Tarifa Dvorian s cenami: NT lacné, VT drahé. */
const PRICED = { ...TARIFF, bands: TARIFF.bands.map((b) => ({ ...b, price: b.id === 'nt' ? 0.14 : 0.19 })) };
/** Jedna cena celý deň, bez ceny a bez lacného pásma. @type {import('../shared/config.js').Tariff} */
const FLAT = {
    currency: '€',
    bands: [{ id: 'j', name: 'Cena', level: 'bezna', price: null }],
    schedules: [{ days: ALL_DAYS, months: ALL_MONTHS, changes: [{ from: '00:00', band: 'j' }] }],
};
const DEVICES = [...PLAN_DNA.devices, 'auto'];
/** Miestny čas 5. 9. 2026 v Bratislave (letný čas). @param {string} hm */
const at = (hm) => new Date(`2026-09-05T${hm}:00+02:00`);
/** Vstup bez merania, ako ho má service worker. @param {Date} now @param {object} [extra] */
const input = (now, extra = {}) => ({
    now,
    site: SITE,
    plant: PLANT,
    tariff: PRICED,
    pv: null,
    forecast: fixtureData(now).forecast,
    ...extra,
});

test('ťuknutie na oznámenie: značka v adrese sa dá prečítať a odstrániť, cudzia sa nepočíta', () => {
    const appka = 'https://priklad.sk/ray-mon/';
    const plan = { udalost: 'plan' };
    assert.deepEqual(klikZAdresy(klikUrl(appka)), { adresa: '/ray-mon/', ciel: plan });
    assert.deepEqual(klikZAdresy(`${appka}?a=1&z=oznamenie#nastavenie=x`), { adresa: '/ray-mon/?a=1#nastavenie=x', ciel: plan });
    const koniec = klikZAdresy(klikUrl(appka, { udalost: 'koniec', vec: 'pracka' }));
    assert.deepEqual(koniec, { adresa: '/ray-mon/', ciel: { udalost: 'koniec', vec: 'pracka' } });
    assert.equal(klikZAdresy(appka), null);
    assert.equal(klikZAdresy(`${appka}?z=ine`), null);
    assert.equal(klikZAdresy(`${appka}?a=1`), null);
});

test('ťuknutie na oznámenie: plán má holú značku ako staršia appka, spotrebič svoju; neznáma značka appky je plán', () => {
    assert.equal(klikZnacka({ udalost: 'plan' }), OZNAMENIA.klik);
    for (const ciel of /** @type {const} */ ([
        { udalost: 'koniec', vec: 'umyvacka' },
        { udalost: 'pripomen', vec: 'auto' },
        { udalost: 'bojler', vec: 'bojler' },
        { udalost: 'ceny', vec: 'tarifa' },
    ]))
        assert.deepEqual(klikCiel(klikZnacka(ciel)), ciel);
    assert.deepEqual(klikCiel(`${OZNAMENIA.klik}:nieco:pracka`), { udalost: 'plan' }, 'z novšieho service workera');
    assert.deepEqual(klikCiel(`${OZNAMENIA.klik}:koniec:<b>`), { udalost: 'plan' });
    assert.deepEqual(klikCiel(`${OZNAMENIA.klik}:koniec:pracka:x`), { udalost: 'plan' });
    assert.equal(klikCiel('ine:koniec:pracka'), null);
    assert.equal(klikCiel(OZNAMENIA.bojler), null, 'správa o zmene ohrevu nie je ťuknutie');
    assert.equal(klikCiel(null), null);
});

test('cielPushu: koniec programu a zmena ohrevu bojlera podľa značky, inak plán', () => {
    assert.deepEqual(cielPushu('koniec-susicka'), { udalost: 'koniec', vec: 'susicka' });
    assert.deepEqual(cielPushu(OZNAMENIA.bojler), { udalost: 'bojler', vec: 'bojler' });
    assert.deepEqual(cielPushu(OZNAMENIA.ceny), { udalost: 'ceny', vec: 'tarifa' });
    assert.deepEqual(cielPushu('ine'), { udalost: 'plan' });
});

test('parseOznamenia: predvolene vypnuté o 9:00, poškodené a neznáme hodnoty nahradí, nič nezahodí celé', () => {
    assert.deepEqual(parseOznamenia(null), { on: false, hour: 9 });
    assert.equal(OZNAMENIA.hour, 9);
    assert.deepEqual(parseOznamenia('{zle'), oznameniaDefault());
    assert.deepEqual(parseOznamenia('"text"'), oznameniaDefault());
    // Spotrebiče zo staršej verzie sa tu ignorujú - presúva ich shared/doma.js.
    assert.deepEqual(parseOznamenia(JSON.stringify({ on: true, hour: 7, devices: ['pracka', 'bojler'] })), { on: true, hour: 7 });
    assert.deepEqual(parseOznamenia(JSON.stringify({ on: 'ano', hour: 13 })), { on: false, hour: 9 });
});

test('odberTrebaObnovit: po OZNAMENIA.obnovDni dňoch, bez záznamu hneď; Worker ho drží dlhšie', () => {
    const den = 24 * 3600 * 1000;
    assert.ok(odberTrebaObnovit(0, 1e12));
    assert.ok(!odberTrebaObnovit(1e12, 1e12 + OZNAMENIA.obnovDni * den - 1));
    assert.ok(odberTrebaObnovit(1e12, 1e12 + OZNAMENIA.obnovDni * den));
    assert.ok(OZNAMENIA.odberDni > 2 * OZNAMENIA.obnovDni);
});

test('morningDue: prvá štvrťhodina zvolenej hodiny v pásme telefónu', () => {
    const tz = 'Europe/Bratislava';
    assert.ok(morningDue(at('09:00'), tz, 9));
    assert.ok(morningDue(at('09:14'), tz, 9));
    assert.ok(!morningDue(at('09:15'), tz, 9));
    assert.ok(!morningDue(at('08:59'), tz, 9));
    assert.ok(morningDue(at('08:00'), 'Europe/London', 7), '8:00 v Bratislave je 7:00 v Londýne');
});

test('ranné oznámenie o 9:00 za jasna: nadpis s koncom slnka, poradie od teraz, bez auta a bez cien', () => {
    const n = planNotice(input(at('09:00')), { devices: DEVICES });
    assert.equal(n.title, 'Dnes slnko do 17:30');
    // Auto v Pláne dňa nie je, ani keď ho človek má doma (docs/navrhy/auto-mimo-planu.html).
    assert.match(n.body, /^Práčka 09:00 · umývačka \d\d:\d\d · sušička \d\d:\d\d\.$/);
    assert.doesNotMatch(n.body, /€/);
    assert.ok(n.remind && n.remind.id !== 'pracka' && n.remind.at > 9 * 60, 'pripomienka najbližšieho, ktorý nie je na rade hneď');
});

test('ranné oznámenie: večer, zamračený deň a týždeň bez slnka', () => {
    const vecer = planNotice(input(at('19:50')), { devices: DEVICES });
    assert.equal(vecer.title, 'Dnes slnko na spotrebiče nestačí');
    assert.equal(vecer.body, 'Práčka, sušička a umývačka radšej zajtra.');
    assert.equal(vecer.remind, null);
    const { forecast } = fixtureData(at('09:00'));
    const scale = (/** @type {number} */ k) => ({
        ...forecast,
        hourlyToday: forecast.hourlyToday.map((p) => ({ ...p, kw: p.kw * k })),
        days: forecast.days.map((d) => ({
            ...d,
            hourly: d.hourly.map((p) => ({ ...p, kw: p.kw * k })),
            peakKw: d.peakKw * k,
            kwhTotal: d.kwhTotal * k,
        })),
    });
    const tyzden = planNotice(input(at('09:00'), { forecast: scale(0.01), tariff: FLAT }), { devices: DEVICES });
    assert.equal(tyzden.title, 'Tento týždeň slnko nestačí');
    assert.equal(tyzden.body, 'Pusti ich, keď treba, najlepšie v lacnom pásme.');
    assert.equal(
        planNotice(input(at('09:00'), { forecast: scale(0.01), tariff: FLAT }), { devices: DEVICES, voice: 'slusny' }).body.slice(0, 7),
        'Pustite',
    );
});

test('planNoticeText: deň v pláne ako časť vety („v stredu“, „vo štvrtok“), bojler v lacnom pásme', () => {
    const day = (/** @type {string} */ name, /** @type {number} */ index) => ({ name, index, start: 540 });
    const t = planNoticeText({
        rows: [
            { id: 'pracka', kind: 'later', day: day('Streda', 4) },
            { id: 'susicka', kind: 'later', day: day('Štvrtok', 5) },
            { id: 'bojler', kind: 'cheap', start: 1320 },
        ],
        sunEnd: null,
        weak: true,
    });
    assert.equal(t.title, 'Dnes zamračené celý deň');
    assert.equal(t.body, 'Práčka radšej v stredu. Sušička radšej vo štvrtok. Bojler v lacnom pásme od 22:00.');
    assert.equal(
        planNoticeText({
            rows: [{ id: 'pracka', kind: 'sun', start: 480, end: 600, after: null, currency: '€' }],
            sunEnd: 690,
            weak: false,
        }).title,
        'Dnes slnko len dopoludnia',
    );
});

test('pripomienka: teraz, keď je na rade; inak povie, čo sa zmenilo', () => {
    const teraz = reminderNotice(input(at('10:30')), { id: 'umyvacka' });
    assert.equal(teraz?.title, 'Umývačka · teraz');
    assert.match(teraz?.body ?? '', /^Oba ohrevy chytia slnko\. Dobehne o \d\d:\d\d\.$/);
    assert.equal(reminderNotice(input(at('19:50')), { id: 'susicka' })?.title, 'Sušička radšej zajtra');
    // Auto v pláne nie je - stará pripomienka auta nič nepovie, oznámenie ukáže plán dňa.
    assert.equal(reminderNotice(input(at('19:50')), { id: 'auto' }), null);
});

test('koniec programu: čo je hotové, pri praní aj sušička podľa plánu v chvíli zápisu', () => {
    const d = '2026-09-05';
    // Práčka beží od 10:00 do 12:00 - sušička ide hneď po nej, za jasného poludnia zo slnka.
    const pranie = koniecNotice(input(at('10:00'), { bezi: [{ id: 'pracka', d, m: 600, k: 720 }] }), { id: 'pracka', devices: DEVICES });
    assert.deepEqual(pranie, { title: 'Práčka dobehla', body: 'Pranie je hotové. Sušička má teraz slnko.\n10:00 – 12:00' });
    // Večer už slnko nie je.
    const vecer = koniecNotice(input(at('19:00'), { bezi: [{ id: 'pracka', d, m: 1140, k: 1260 }] }), { id: 'pracka', devices: DEVICES });
    assert.equal(vecer.body, 'Pranie je hotové. Sušička pôjde zo siete.\n19:00 – 21:00');
    // Oznámenie nahradí predošlé, preto nesie aj skorší dnešný beh tej istej práčky.
    const behy = [
        { id: 'pracka', d, m: 480, k: 550 },
        { id: 'umyvacka', d, m: 500, k: 600 },
        { id: 'pracka', d, m: 1140, k: 1260 },
    ];
    const druhe = koniecNotice(input(at('19:00'), { bezi: behy }), { id: 'pracka', devices: ['pracka'] });
    assert.equal(druhe.body, 'Pranie je hotové.\n19:00 – 21:00\n08:00 – 09:10');
    // Bez sušičky doma či bez predpovede len to, čo je hotové.
    assert.equal(koniecNotice(input(at('10:00')), { id: 'pracka', devices: ['pracka'] }).body, 'Pranie je hotové.');
    assert.equal(koniecNotice(input(at('10:00'), { forecast: null }), { id: 'pracka', devices: DEVICES }).body, 'Pranie je hotové.');
    assert.deepEqual(koniecNotice(input(at('10:00')), { id: 'umyvacka', devices: DEVICES }), {
        title: 'Umývačka dobehla',
        body: 'Riad je umytý.',
    });
    assert.equal(koniecText({ id: 'susicka', name: 'Sušička', caka: null }).body, 'Sušenie je hotové.');
    assert.equal(koniecText({ id: 'iny', name: 'Iný', caka: null }).body, 'Program skončil.');
});

test('bojler: zapol sa či vypol sa a prečo', () => {
    const t = (/** @type {any} */ z) => bojlerZmenaText(z);
    assert.deepEqual(t({ zapol: true, dovod: 'appka', kw: 2.6 }), { title: 'Bojler sa zapol', body: 'Prebytok 2,6 kW · riadi Ray-mon' });
    assert.deepEqual(t({ zapol: false, dovod: 'appka', kw: 1.8 }), { title: 'Bojler sa vypol', body: 'Prebytok klesol na 1,8 kW.' });
    assert.equal(t({ zapol: false, dovod: 'appka', kw: null }).body, 'Prebytok klesol.');
    assert.equal(t({ zapol: false, dovod: 'termostat', kw: 3 }).body, 'Voda je nahriata (termostat).');
    assert.equal(t({ zapol: true, dovod: 'termostat', kw: 3 }).body, 'Voda chladne, termostat znova kúri.');
    assert.equal(t({ zapol: true, dovod: 'rucne', kw: 0.4 }).body, 'Prepnutý ručne v Shelly.');
    assert.equal(t({ zapol: false, dovod: 'spojenie', kw: null }).body, 'Zásuvka nemala spojenie, vypla sa pre istotu.');
});

test('swNotice: ranné oznámenie s tlačidlom Pripomeň, v čase pripomienky pripomienka', () => {
    const weather = fixture('open-meteo.json');
    /** @type {import('../shared/oznamenia.js').Zrkadlo} */
    const z = { site: SITE, plant: PLANT, tariff: PRICED, devices: DEVICES, voice: 'drzy', app: 'obloha/', hour: 9 };
    const rano = swNotice(z, [], weather, at('09:00'));
    assert.equal(rano.title, 'Dnes slnko do 17:30');
    assert.ok(rano.remind);
    assert.match(rano.remind.label, /^Pripomeň o \d\d:\d\d$/);
    const remindAt = new Date(rano.remind.at);
    assert.equal(rano.remind.label, oznameniaTexts().remind((remindAt.getTime() - at('00:00').getTime()) / 60000));
    const stara = { id: 'pracka', at: at('06:00').toISOString() };
    const pripomienka = swNotice(z, [stara, { id: rano.remind.id, at: rano.remind.at }], weather, remindAt);
    assert.match(pripomienka.title, / · teraz$/);
    assert.equal(pripomienka.reminder, true, 'pripomienka má vlastnú značku v lište');
    assert.equal(pripomienka.vec, rano.remind.id, 'po ťuknutí ožije jej spotrebič');
    assert.equal(rano.reminder, false);
    assert.equal(rano.vec, null);
    assert.equal(pripomienka.remind, null);
    assert.deepEqual(pripomienka.keep, [], 'odoslaná aj stará pripomienka zmizli');
    const neskor = { id: 'susicka', at: at('15:00').toISOString() };
    assert.deepEqual(swNotice(z, [neskor], weather, at('09:00')).keep, [neskor], 'budúca ostáva');
});

test('swInput: oznámenie ráta s učením a bojlerom zo zrkadla tak ako karta Teraz (24. 11. 2026 sa nezhodli)', () => {
    const weather = fixture('open-meteo.json');
    const now = at('07:00');
    const hodiny = (/** @type {number} */ x) => Array.from({ length: 24 }, () => x);
    /** @type {import('../shared/ucenie.js').Naucene} */
    const ucenie = {
        dni: 10,
        od: null,
        oprava: [hodiny(0.6), hodiny(0.6), hodiny(0.6)],
        dom: { prac: hodiny(0.6), vik: hodiny(0.6) },
        bojler: { pasma: [null, null, null], vsetky: 2500 },
    };
    // Bojler riadi zásuvka v ručnom režime, včera večer naposledy hlásila.
    const bojler = {
        kontaktAt: at('00:00').getTime() - 2 * 3600 * 1000,
        rele: false,
        w: 0,
        prebytokKw: null,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
        rucne: true,
    };
    const devices = [...DEVICES, 'bojler'];
    /** @type {import('../shared/oznamenia.js').Zrkadlo} */
    const z = { site: SITE, plant: PLANT, tariff: PRICED, devices, voice: 'drzy', app: './', hour: 7, ucenie, bojler };
    const sw = swInput(z, weather, now);
    // Appka: predpoveď opravená učením (sNaucenim), učenie aj bojler v stave.
    const forecast = naucenaPredpoved(buildForecast(weather, now, SITE, PLANT), ucenie);
    const appka = { now, site: SITE, plant: PLANT, tariff: PRICED, pv: null, forecast, ucenie, bojler };
    const plan = (/** @type {any} */ i) => planDna(dayCtx(i), i, devices);
    assert.deepEqual(plan(sw), plan(appka));
    assert.ok(!plan(sw).some((r) => r.id === 'bojler'), 'bojler riadený zásuvkou nie je vec na zapnutie');
    // Zrkadlo zo staršej appky či poškodené: bez učenia a bez bojlera, bojler je zas bežný spotrebič.
    const stare = swInput({ ...z, ucenie: /** @type {any} */ ({ dni: 'x' }), bojler: undefined }, weather, now);
    assert.deepEqual([stare.ucenie, stare.bojler], [null, null]);
    assert.ok(plan(stare).some((r) => r.id === 'bojler'));
});

test('oznamOvladanie: hláška a zámok sekcie Oznámenia, rovnaké', () => {
    assert.deepEqual(oznamOvladanie('elektraren', 'ok', false), { stav: 'ok', blocked: false, busy: false });
    assert.deepEqual(oznamOvladanie('nic', 'ok', false), { stav: 'bezElektrarne', blocked: true, busy: false });
    assert.deepEqual(oznamOvladanie('poloha', 'zakazane', false), { stav: 'zakazane', blocked: true, busy: false });
    assert.equal(oznamOvladanie('poloha', 'zakazane', true).blocked, false, 'zapnuté sa dá vždy vypnúť');
    assert.deepEqual(oznamOvladanie('elektraren', 'caka', true), { stav: 'caka', blocked: true, busy: true }, 'kým sa zapína, nič');
    assert.equal(oznamOvladanie('elektraren', 'chyba', false).blocked, false, 'po chybe sa dá skúsiť znova');
    for (const k of ['ok', 'caka', 'plocha', 'zakazane', 'nepodporuje', 'bezElektrarne', 'chyba'])
        assert.equal(typeof oznameniaTexts().stav[/** @type {keyof ReturnType<typeof oznameniaTexts>['stav']} */ (k)], 'string', k);
});

test('kľúč VAPID má 65 bajtov', () => {
    const key = vapidKeyBytes();
    assert.equal(key.length, 65);
    assert.equal(key[0], 4, 'nekomprimovaný bod P-256');
});

test('swVstupy: ráno vstupy dňa pre termín bojlera, keď má pečať a bojler riadi zásuvka; inak null (docs/navrhy/bojler-termin.html)', () => {
    const weather = fixture('open-meteo.json');
    const now = at('07:00');
    const bojler = {
        kontaktAt: now.getTime() - 60000,
        rele: false,
        w: 0,
        prebytokKw: null,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
        rucne: false,
    };
    /** @type {import('../shared/oznamenia.js').Zrkadlo} */
    const z = {
        site: SITE,
        plant: PLANT,
        tariff: PRICED,
        devices: [...DEVICES, 'bojler'],
        voice: 'drzy',
        app: './',
        hour: 7,
        bojler,
        pecat: 'v1.abc',
    };
    const v = swVstupy(z, weather, now);
    assert.ok(v);
    assert.equal(v.free.length, 96);
    assert.ok(
        v.free.some((kw) => kw > 0),
        'cez deň prebytok',
    );
    assert.ok(
        v.cena.every((c) => PRICED.bands.some((b) => b.price === c)),
        'ceny z tarify',
    );
    assert.equal(swVstupy({ ...z, pecat: null }, weather, now), null);
    assert.equal(swVstupy({ ...z, bojler: { ...bojler, rucne: true } }, weather, now), null, 'ručne nič');
    assert.equal(swVstupy({ ...z, bojler: { ...bojler, kontaktAt: 0 } }, weather, now), null, 'zásuvka dávno mlčí');
});
