// Nastavenie › Bojler (shared/nastavenie-bojler.js, ohrev M2 docs/navrhy/bojler-m2.html) a stav bojlera z Workera (shared/bojler.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bojlerInfoZ } from '../shared/bojler.js';
import { BOJLER, SITE } from '../shared/config.js';
import { menoOdberu } from '../shared/bojler-m2.js';
import { BOJLER_TEXTS, bojlerSekcia, sTerminom, teplomerZ, terminObjem, ucenieRiadok } from '../shared/nastavenie-bojler.js';
import { TEPLOMER_TEXTS, teplomerVarovanie } from '../shared/teplomer.js';

const NOW = new Date('2026-11-15T11:00:00Z'); // 12:00 SEČ
const MIN = 60000;
const NB = { sposob: 'huawei-northbound' };
const PRAHY = { zapKw: 2.3, vypKw: 2 };
const NIC = /** @type {const} */ ({ stav: 'nic', text: '', schranka: false });
/** @param {object} [o] */
const stav = (o = {}) => ({
    zdroj: NB,
    doma: ['bojler'],
    bojler: null,
    bojlerSkript: NIC,
    now: NOW,
    site: SITE,
    voice: /** @type {const} */ ('drzy'),
    ...o,
});
/** Termín od Workera. */
const TM = {
    min: 960,
    objem: null,
    rychlost: 8,
    zdroj: /** @type {const} */ ('odhad'),
    najneskor: null,
    stvrte: [],
    od: null,
    dohreje: null,
    nasilu: false,
    nestihla: false,
    hotova: false,
};
/** Model M2 od Workera. */
const M2 = {
    pct: 40,
    plnyWh: 9000,
    rezim: 'istota',
    slnkoC: 75,
    stvrte: [],
    odbery: [],
    dalsi: null,
    prac: [],
    vik: [],
    dni: 10,
    dniVik: 4,
};
const info = (/** @type {object} */ o = {}) => ({
    kontaktAt: NOW.getTime() - MIN,
    rele: true,
    w: 2210,
    prebytokKw: 2.6,
    prahy: PRAHY,
    den: null,
    ...o,
});

test('sekcia len pri Huawei Northbound a s bojlerom doma', () => {
    assert.equal(bojlerSekcia(stav({ zdroj: { sposob: 'huawei-kiosk' } })), null);
    assert.equal(bojlerSekcia(stav({ zdroj: null })), null);
    assert.equal(bojlerSekcia(stav({ doma: ['pracka'] })), null);
    const s = bojlerSekcia(stav());
    assert.ok(s);
    assert.deepEqual([s.intro, s.hranica, s.termin, s.ucenie], [BOJLER_TEXTS.intro, null, null, null]);
    assert.deepEqual(s.stav, { tone: 'wait', text: BOJLER_TEXTS.nikdy });
    assert.equal(s.kroky.length, 5);
    assert.equal(s.sprava, null);
});

test('stav zásuvky: hreje, čaká (s časom plánu), nahriata, mlčí včera', () => {
    const t = (/** @type {object} */ o) => /** @type {any} */ (bojlerSekcia(stav({ bojler: info(o) }))).stav;
    assert.deepEqual(t({}), { tone: 'ok', text: '11:59 · hreje 2,2 kW' });
    assert.deepEqual(t({ rele: false, w: 0, prebytokKw: 1.1 }), { tone: 'ok', text: '11:59 · čaká' });
    assert.deepEqual(t({ rele: false, w: 0, termin: { ...TM, od: 855 } }), { tone: 'ok', text: '11:59 · čaká, zapne o 14:15' });
    assert.deepEqual(t({ w: 2 }), { tone: 'ok', text: '11:59 · voda nahriata' });
    assert.deepEqual(t({ kontaktAt: NOW.getTime() - 20 * MIN }), { tone: 'stale', text: 'neozvala sa od 11:40' });
    assert.deepEqual(t({ kontaktAt: NOW.getTime() - 24 * 60 * MIN }), { tone: 'stale', text: 'neozvala sa od 14. 11. 12:00' });
});

test('príprava skriptu a vykanie', () => {
    const s = (/** @type {object} */ sk, voice = 'drzy') =>
        /** @type {any} */ (bojlerSekcia(stav({ bojlerSkript: { ...NIC, ...sk }, voice })));
    assert.deepEqual([s({ stav: 'robim' }).robim, s({ stav: 'robim' }).sprava.text], [true, BOJLER_TEXTS.robim]);
    assert.deepEqual(s({ stav: 'chyba' }).sprava, { text: BOJLER_TEXTS.chyba[0], chyba: true });
    const hotovo = s({ stav: 'hotovo', text: 'kod', schranka: true });
    assert.deepEqual([hotovo.sprava.text, hotovo.skript], [BOJLER_TEXTS.hotovo[0], '']);
    const rucne = s({ stav: 'hotovo', text: 'kod', schranka: false }, 'slusny');
    assert.deepEqual([rucne.sprava.text, rucne.skript, rucne.tlacidlo], [BOJLER_TEXTS.rucne[1], 'kod', BOJLER_TEXTS.tlacidlo[1]]);
    assert.equal(rucne.kroky[0], BOJLER_TEXTS.kroky[0][1]);
});

test('stav bojlera z Workera: kontrola tvaru, záznam dňa len s platnými behmi', () => {
    assert.equal(bojlerInfoZ(null), null);
    assert.equal(bojlerInfoZ({ kontaktAt: 'x', rele: true, w: 1 }), null);
    const beh = { od: 600, do: null, wh: 100, whSiet: 5, e0: 1, hrejeMin: 3 };
    const b = bojlerInfoZ({
        kontaktAt: 1,
        rele: true,
        w: 2200,
        prebytokKw: 'x',
        prahy: { zapKw: 2.5, vypKw: 2.2 },
        den: { den: '2026-11-15', behy: [beh, { od: 'x' }], hotovo: 700, posledneAt: 2 },
    });
    assert.deepEqual(b, {
        kontaktAt: 1,
        rele: true,
        w: 2200,
        prebytokKw: null,
        prahy: { zapKw: 2.5, vypKw: 2.2 },
        den: { den: '2026-11-15', behy: [beh], hotovo: 700, posledneAt: 2 },
        rucne: false,
    });
    // Štvrťhodiny behu (docs/navrhy/bojler-panel.html, D2): celé prejdú, pokazené sa zahodia a beh ostane bez nich.
    const sQ = (/** @type {unknown} */ q) =>
        bojlerInfoZ({ kontaktAt: 1, rele: true, w: 1, den: { den: 'd', behy: [{ ...beh, q }], posledneAt: 1 } })?.den?.behy[0];
    assert.deepEqual(
        sQ([
            [50, 5],
            [50, 0],
        ])?.q,
        [
            [50, 5],
            [50, 0],
        ],
    );
    assert.deepEqual(sQ([[50, 'x']]), beh);
    assert.deepEqual(sQ('x'), beh);
    assert.equal(bojlerInfoZ({ kontaktAt: 1, rele: false, w: 0, rucne: true })?.rucne, true);
    assert.equal(bojlerInfoZ({ kontaktAt: 1, rele: false, w: 0, prebytokKw: 1, den: { den: 5 } })?.den, null);
    assert.equal(bojlerInfoZ({ kontaktAt: 1, rele: false, w: 0, den: { den: 'd', behy: [], posledneAt: 1 } })?.den?.hotovo, null);
});

test('teplomer: prepínač, adresa a riadok so stavom teploty', () => {
    const tp = (/** @type {object} */ o) => /** @type {any} */ (bojlerSekcia(stav(o))).teplomer;
    assert.deepEqual(tp({}), {
        label: 'Mám teplomer v bojleri',
        small: 'zásuvka prečíta teplotu vody zo Shelly s Add-onom',
        on: false,
        ip: '',
        ipLabel: 'Adresa teplomera v domácej sieti',
        hesloLabel: 'Heslo teplomera (meno admin)',
        pozn: 'Heslo appka neuloží, ide len do skriptu zásuvky.',
    });
    const on = { teplomer: { on: true, ip: '10.10.10.50' } };
    assert.equal(tp({ ...on, bojler: info() }).small, 'zatiaľ bez teploty – vlož skript do zásuvky znova');
    assert.equal(tp({ ...on, bojler: info({ voda: { t: 60.5, at: NOW.getTime() - MIN } }) }).small, 'voda 61 °C o 11:59');
    assert.equal(
        tp({ ...on, bojler: info({ voda: { t: 60.5, at: NOW.getTime() - 40 * MIN } }) }).small,
        'neodpovedá od 11:20 – skontroluj adresu a heslo',
    );
    // Zásuvka povie, prečo teplotu nemá (docs/navrhy/bojler-teplomer-dovod.html).
    const stara = { voda: { t: 60.5, at: NOW.getTime() - 40 * MIN } };
    assert.equal(
        tp({ ...on, bojler: info({ ...stara, vodaTicho: 'bez' }) }).small,
        'bez teploty od 11:20 – skript v zásuvke je bez teplomera, skopíruj nový so zapnutým teplomerom',
    );
    assert.equal(
        tp({ ...on, bojler: info({ ...stara, vodaTicho: 'http:500' }) }).small,
        'bez teploty od 11:20 – teplomer vrátil chybu 500',
    );
    assert.equal(
        tp({ ...on, bojler: info({ ...stara, vodaTicho: 'http:429' }) }).small,
        'bez teploty od 11:20 – teplomer po zlých heslách zablokoval prihlásenie, skopíruj skript so správnym heslom',
    );
    assert.equal(tp({ ...on, bojler: info({ ...stara, vodaTicho: 'nevie' }) }).small, 'neodpovedá od 11:20 – skontroluj adresu a heslo');
    assert.equal(
        tp({ ...on, bojler: info({ vodaTicho: 'heslo' }) }).small,
        'zatiaľ bez teploty – teplomer odmieta heslo, skopíruj skript so správnym heslom',
    );
    assert.equal(tp({ bojler: info({ vodaTicho: 'bez' }) }).small, 'zásuvka prečíta teplotu vody zo Shelly s Add-onom');
    for (const d of ['siet', 'snimac', 'odpoved'])
        assert.match(tp({ ...on, bojler: info({ vodaTicho: d }) }).small, /^zatiaľ bez teploty – teplomer /);
    const chyba = /** @type {any} */ (bojlerSekcia(stav({ ...on, bojlerSkript: { stav: 'teplomer', text: '', schranka: false } })));
    assert.deepEqual(chyba.sprava, { text: 'Doplň adresu a heslo teplomera.', chyba: true });
    assert.deepEqual(teplomerZ({ on: true, ip: '10.10.10.50', heslo: 'x' }), { on: true, ip: '10.10.10.50' });
    assert.deepEqual(teplomerZ('nič'), { on: false, ip: '' });
});

test('stav bojlera z Workera: teplota vody a dnešné body len s platným tvarom', () => {
    assert.equal(bojlerInfoZ({ ...info(), vodaTicho: 'heslo' })?.vodaTicho, 'heslo');
    assert.equal(bojlerInfoZ({ ...info(), vodaTicho: 5 })?.vodaTicho, undefined);
    const z = bojlerInfoZ({ ...info(), rucne: false, voda: { t: 60.5, at: 5 }, teploty: [[600, 44], [605, 'x'], [610]] });
    assert.deepEqual([z?.voda, z?.teploty], [{ t: 60.5, at: 5 }, [[600, 44]]]);
    const bez = bojlerInfoZ({ ...info(), voda: { t: '60' }, teploty: 'nie' });
    assert.equal(bez && 'voda' in bez, false);
    assert.equal(bez && 'teploty' in bez, false);
});

test('teplota vody (hranica, H2 + D1): po termostat, kým ju človek nenastaví; posun, krajné hodnoty a chyba uloženia', () => {
    const h = (/** @type {object} */ o) => /** @type {any} */ (bojlerSekcia(stav(o))).hranica;
    const vyp = h({ bojler: info() });
    assert.deepEqual(
        [vyp.label, vyp.value, vyp.small, vyp.menej, vyp.viac],
        ['Teplota vody', 'po termostat', BOJLER_TEXTS.hranica.bez, false, true],
    );
    const na60 = h({ bojler: info({ hranica: 60 }) });
    assert.deepEqual([na60.value, na60.small, na60.menej, na60.viac], ['60 °C', BOJLER_TEXTS.hranica.small, true, true]);
    assert.equal(h({ bojler: info({ hranica: BOJLER.vodaMaxC }) }).viac, false);
    const uklada = h({ bojler: info({ hranica: 60 }), bojlerHranica: 'uklada' });
    assert.deepEqual([uklada.menej, uklada.viac], [false, false]);
    assert.equal(h({ bojler: info(), bojlerHranica: 'chyba' }).chyba, 'Hranicu sa nepodarilo uložiť, skús znova.');
    assert.equal(h({ bojler: null }), null);
});

test('teplá voda (docs/navrhy/bojler-m2.html): objem, kedy, Istota do, Pri slnku najviac, ukladanie a chyba', () => {
    const T = BOJLER_TEXTS;
    const riadky = (/** @type {object} */ o) => /** @type {any} */ (bojlerSekcia(stav(o))).termin;
    assert.equal(riadky({ bojler: null }), null, 'kým sa zásuvka neozvala');
    // Starší Worker termín ani M2 neposiela: predvolené, Istota.
    const bez = riadky({ bojler: info() });
    assert.deepEqual(
        [bez.objem.value, bez.objem.small, bez.objem.menej, bez.termin.value, bez.termin.small, bez.slnko.value, bez.chyba],
        ['nezadaný', T.objem.zadaj[0], false, '18:00', T.termin.small, '75 °C', ''],
    );
    assert.deepEqual(
        bez.kedy.volby.map((/** @type {any} */ v) => [v.id, v.label, v.on]),
        [
            ['istota', 'Istota do času', true],
            ['ucenie', 'Len učenie', false],
        ],
    );
    assert.equal(riadky({ voice: 'slusny', bojler: info() }).objem.small, T.objem.zadaj[1]);
    const zadany = riadky({ bojler: info({ termin: { ...TM, objem: 300, min: 1320 }, m2: { ...M2, slnkoC: 90 } }) });
    assert.deepEqual(
        [zadany.objem.value, zadany.objem.small, zadany.objem.viac, zadany.termin.viac, zadany.termin.menej, zadany.slnko.viac],
        ['300 l', T.objem.small, false, false, true, false],
    );
    // Len učenie: čas zmizne.
    const ucenie = riadky({ bojler: info({ termin: TM, m2: { ...M2, rezim: 'ucenie', slnkoC: 50 } }) });
    assert.deepEqual([ucenie.termin, ucenie.slnko.menej, ucenie.kedy.volby[1].on], [null, false, true]);
    assert.equal(riadky({ bojler: info({ termin: { ...TM, min: 360 } }) }).termin.menej, false);
    const uklada = riadky({ bojler: info({ termin: { ...TM, objem: 160 } }), bojlerTermin: 'uklada' });
    assert.deepEqual([uklada.termin.menej, uklada.termin.viac, uklada.objem.menej, uklada.slnko.viac], [false, false, false, false]);
    assert.equal(riadky({ bojler: info(), bojlerTermin: 'chyba' }).chyba, T.terminChyba[0]);
    // Kým Worker nepotvrdí: nové hodnoty v stave bojlera, aj od staršieho Workera.
    assert.deepEqual(terminObjem(info()), { termin: 1080, objem: null, rezim: 'istota', slnkoC: 75, najnizsiaC: 45 });
    const nove = { termin: 990, objem: 160, rezim: /** @type {const} */ ('ucenie'), slnkoC: 70, najnizsiaC: 40 };
    const novy = /** @type {any} */ (sTerminom(/** @type {any} */ (info()), nove));
    assert.deepEqual([novy.termin.min, novy.termin.objem, novy.termin.hotova, novy.m2], [990, 160, false, undefined]);
    const sM2 = /** @type {any} */ (sTerminom(/** @type {any} */ (info({ termin: TM, m2: M2 })), nove));
    assert.deepEqual([sM2.termin.min, sM2.m2.rezim, sM2.m2.slnkoC, sM2.m2.najnizsiaC], [990, 'ucenie', 70, 40]);
    // Najnižšia teplota (docs/navrhy/bojler-najnizsia.html): prvý riadok, predvolená 45 °C, na krajoch rozsahu bez tlačidla.
    assert.deepEqual(
        [bez.najnizsia.label, bez.najnizsia.small, bez.najnizsia.value, bez.najnizsia.menej, bez.najnizsia.viac],
        [T.najnizsia.label, T.najnizsia.small, '45 °C', true, true],
    );
    const dole = riadky({ bojler: info({ termin: TM, m2: { ...M2, najnizsiaC: 30 } }) });
    assert.deepEqual([dole.najnizsia.value, dole.najnizsia.menej, dole.najnizsia.viac], ['30 °C', false, true]);
    assert.equal(riadky({ bojler: info({ termin: TM, m2: { ...M2, najnizsiaC: 60 } }) }).najnizsia.viac, false);
    assert.equal(uklada.najnizsia.viac, false);
});

test('čo sa appka naučila: zvyčajné odbery z 7 dní a priemerná energia, bez M2 nič', () => {
    assert.equal(ucenieRiadok(null), null);
    assert.equal(ucenieRiadok(/** @type {any} */ (info())), null);
    const prac = [
        { od: 1050, do: 1200, wh: 6000, f: 0.86 },
        { od: 660, do: 840, wh: 4000, f: 0.43 },
    ];
    const dni = [
        { d: '2026-11-14', wh: 7000 },
        { d: '2026-11-15', wh: 7200 },
    ];
    assert.deepEqual(ucenieRiadok(/** @type {any} */ (info({ m2: { ...M2, prac }, dni }))), {
        label: 'Čo sa appka naučila',
        small: 'odber večer 6 zo 7 dní, na obed 3 zo 7 · priemerne 7,1 kWh denne',
    });
    assert.equal(ucenieRiadok(/** @type {any} */ (info({ m2: M2 })))?.small, BOJLER_TEXTS.ucenie.nic);
    assert.deepEqual([300, 600, 960, 1100, 1350].map(menoOdberu), ['ráno', 'na obed', 'poobede', 'večer', 'v noci']);
});

test('stav bojlera z Workera: model M2 len s platnými číslami', () => {
    /** Model M2 po kontrole tvaru. @param {object} m @returns {any} */
    const m2 = (m) => /** @type {any} */ (bojlerInfoZ({ ...info(), m2: { ...M2, ...m } })).m2;
    const z = m2({
        stvrte: [56, 57, 'x', 200],
        odbery: [{ od: 1050, do: 1200, wh: 5000, f: 0.8 }, { od: 'x' }],
        dalsi: { min: 1050, wh: 5000, zajtra: true },
    });
    assert.deepEqual([z.stvrte, z.odbery.length, z.dalsi], [[56, 57], 1, { min: 1050, wh: 5000, zajtra: true }]);
    assert.equal(m2({ pct: 'x' }), undefined);
    const bez = m2({ rezim: 'ucenie', dalsi: { min: 'x' }, dniVik: 'x', stvrte: 'x', prac: 'x' });
    assert.deepEqual([bez.rezim, bez.dalsi, bez.dniVik, bez.stvrte, bez.prac], ['ucenie', null, 0, [], []]);
});

test('upozornenie: teplomer neposiela teplotu (docs/navrhy/bojler-teplomer-varovanie.html, D2 + V1 + S1)', () => {
    const stara = { voda: { t: 52, at: NOW.getTime() - 40 * MIN } };
    assert.equal(teplomerVarovanie(info(), NOW, SITE.timezone), null, 'bez teplomera nič');
    assert.equal(teplomerVarovanie(info({ voda: { t: 52, at: NOW.getTime() - MIN } }), NOW, SITE.timezone), null, 'čerstvá teplota');
    const mlci = info({ ...stara, kontaktAt: NOW.getTime() - 60 * MIN });
    assert.equal(teplomerVarovanie(mlci, NOW, SITE.timezone), null, 'mlčiacu zásuvku hlási dlaždica sama');
    assert.deepEqual(teplomerVarovanie(info({ ...stara, vodaTicho: 'bez' }), NOW, SITE.timezone), {
        nadpis: 'Teplomer neposiela teplotu',
        text: 'od 11:20 – skript v zásuvke je bez teplomera, skopíruj nový so zapnutým teplomerom',
        tlacidlo: 'Opraviť v Nastavení',
    });
    assert.equal(teplomerVarovanie(info(stara), NOW, SITE.timezone)?.text, 'od 11:20 – skontroluj adresu a heslo teplomera');
    // S1: teplomer v telefóne vypnutý, hoci zásuvka teplotu posielala.
    const s = (/** @type {object} */ o) => /** @type {any} */ (bojlerSekcia(stav(o))).bezTeplomera;
    assert.equal(s({ bojler: info(stara) }), TEPLOMER_TEXTS.skript);
    assert.equal(s({ bojler: info(stara), teplomer: { on: true, ip: '10.10.10.50' } }), '');
    assert.equal(s({ bojler: info() }), '', 'teplomer nikdy nebol');
});
