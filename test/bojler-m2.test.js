// Ohrev vody M2 „Energia v zásobníku“ (docs/navrhy/bojler-m2.html): stav, kotvy, učenie, profil dňa, plán a rozhodnutie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOJLER_M2 as M, BOJLER_TERMIN } from '../shared/config.js';
import {
    bezSlnkaZ,
    cielTeploty,
    dohrevPovoleny,
    jeSlnko,
    nasobokTeraz,
    opraveneVstupy,
    opravaZ,
    podielSlnka,
    slnecna,
    stabilitaPlanu,
    stabilitaZ,
    startPlanu,
    ucOpravu,
    dniM2Z,
    historiaM2Z,
    kotvaPlny,
    krokM2,
    najnizsiaZ,
    nastavenieM2Z,
    planDoLogu,
    podNajnizsou,
    planM2,
    posunNajnizsiu,
    posunSlnko,
    pridajZaznam,
    poziadavky,
    profilM2,
    rezerva,
    rozhodniM2,
    slnkoZ,
    spotreba24,
    spotrebaDniM2,
    stavM2Z,
    stavZaciatok,
    studenaVoda,
    teploWh,
    zaciatokM2,
} from '../shared/bojler-m2.js';

const TZ = 'Europe/Bratislava';
const MIN = 60 * 1000;
const HOD = 60 * MIN;
// Utorok 1. 12. 2026, 00:00 miestneho času (UTC+1).
const POLNOC = Date.parse('2026-12-01T00:00:00+01:00');
const N = { objemL: 160, hranica: 65, tz: TZ };
const PLNY = teploWh(160, 65, M.studenaC);

/** Hlásenie zásuvky. @param {number} at @param {object} [o] */
const h = (at, o = {}) => ({ at, eWh: null, w: 0, rele: false, t: null, ...o });

test('teplo a cieľ: kapacita z objemu, cieľ hranica (termostat ju neobmedzí), bez nej termostat, bez oboch BOJLER_M2.cielC', () => {
    assert.equal(Math.round(teploWh(160, 65, 13)), 9676);
    assert.equal(teploWh(160, 10, 13), 0);
    const s = stavZaciatok(0);
    assert.equal(cielTeploty(65, s), 65);
    assert.equal(cielTeploty(70, { ...s, tt: 65 }), 70);
    assert.equal(cielTeploty(null, { ...s, tt: 62.9 }), 62.9);
    assert.equal(cielTeploty(null, s), M.cielC);
});

test('krok: E += dodané z počítadla − straty; počítadlo po reštarte či bez neho príkon × čas', () => {
    let s = { ...stavZaciatok(POLNOC), E: 5000, e: 1000 };
    ({ s } = krokM2(s, [], h(POLNOC + HOD, { eWh: 3200, w: 2200, rele: true }), N));
    const str = M.kWnaC * (M.studenaC + 5000 / (160 * M.whNaLiterC) - M.okolieC);
    assert.ok(Math.abs(s.E - (5000 + 2200 - str)) < 1);
    // Reštart zásuvky: počítadlo od nuly -> príkon pri poslednom hlásení × čas.
    const r = krokM2(s, [], h(POLNOC + 2 * HOD, { eWh: 10, w: 2200, rele: true }), N).s;
    assert.ok(r.E > s.E + 2000);
    // Bez počítadla a s vypnutým relé nič nepribudne.
    const bez = krokM2({ ...s, w: 0, e: null }, [], h(POLNOC + 3 * HOD), N).s;
    assert.ok(bez.E < s.E);
});

test('veľký odber: prudký pokles čidla zapíše odber (0 Wh) a E zníži na to, čo je nad čidlom; kotva dopočíta veľkosť', () => {
    let s = stavZaciatok(POLNOC);
    /** @type {import('../shared/bojler-m2.js').DenM2[]} */ let dni = [];
    // Čidlo na hranici: prvé hlásenie s teplomerom je kotva „plný“.
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 17 * HOD, { t: 64.5 }), N));
    assert.ok(s.kotva);
    assert.ok(Math.abs(s.E - PLNY) < 1);
    // Kúpanie 18:00: za 10 minút z 64 na 30 °C.
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 18 * HOD, { t: 64 }), N));
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 18 * HOD + 10 * MIN, { t: 30 }), N));
    assert.equal(s.odbery.length, 1);
    assert.ok(s.E <= (1 - M.podielPodCidlom) * teploWh(160, 64.5, M.studenaC) + 1);
    assert.deepEqual(dni[0].o, [[18 * 60 + 10, 0]]);
    // Druhý pokles hneď za ním nie je ďalší odber.
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 18 * HOD + 15 * MIN, { t: 14 }), N));
    assert.equal(s.odbery.length, 1);
    // Deň si pamätá najnižšiu teplotu čidla - z nej je studená voda (kým nie je týždeň dní, nie nad BOJLER_M2.studenaC).
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 22 * HOD, { t: 20 }), N));
    assert.deepEqual([dni[0].t, s.ts], [14, M.studenaC]);
    // Ohrev 6 kWh a čidlo znova na hranici: kotva rozdelí spotrebu - drobné a zvyšok odberu.
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 26 * HOD, { t: 40, eWh: 0 }), N));
    ({ s, dni } = krokM2(s, dni, h(POLNOC + 28 * HOD, { t: 64.6, eWh: 6000, w: 2200, rele: true }), N));
    assert.equal(s.odbery.length, 0);
    const odber = dni.find((d) => d.d === '2026-12-01')?.o[0][1] ?? 0;
    assert.ok(odber > 3000 && odber < 7000, `odber ${odber} Wh`);
    assert.ok((dni.find((d) => d.d === '2026-12-02')?.m ?? 0) > 0);
});

test('termostat vypol pri zapnutom relé: kotva „plný“ pri teplote čidla, ktorú si zapamätá', () => {
    let s = { ...stavZaciatok(POLNOC), E: 3000, w: 2200, kotva: { at: POLNOC - 20 * HOD, E: 9000, dod: 2000, str: 500 } };
    let dni = /** @type {import('../shared/bojler-m2.js').DenM2[]} */ ([]);
    ({ s, dni } = krokM2(s, dni, h(POLNOC + MIN, { t: 62.9, rele: true, w: 10, eWh: null }), { ...N, hranica: null }));
    assert.equal(s.tt, 62.9);
    assert.ok(Math.abs(s.E - teploWh(160, 62.9, s.ts)) < 1);
    // Bez odberov sa spotreba od predošlej kotvy učí ako drobné.
    assert.ok(s.drobne !== M.drobneWhH);
    assert.ok(dni[0].m > 0);
    // Bez teploty termostat nič nenaučí, kotva ide na cieľ.
    let x = { ...stavZaciatok(POLNOC), w: 2200 };
    ({ s: x } = krokM2(x, [], h(POLNOC + MIN, { rele: true, w: 0 }), N));
    assert.deepEqual([x.tt, Math.round(x.E)], [null, Math.round(PLNY)]);
});

test('straty sa učia z pokoja pri plnom bojleri, pokles nad BOJLER_M2.stratyMaxC (drobné odbery) nie', () => {
    const kotva = { at: POLNOC, E: PLNY, dod: 0, str: 0 };
    let s = { ...stavZaciatok(POLNOC), E: PLNY, kotva, okno: /** @type {Array<[number, number]>} */ ([[POLNOC, 64.5]]) };
    for (let i = 1; i <= 9; i++) ({ s } = krokM2(s, [], h(POLNOC + i * HOD, { t: 64.5 - 0.6 * i }), N));
    assert.notEqual(s.k, M.kWnaC);
    let r = { ...stavZaciatok(POLNOC), E: PLNY, kotva, okno: /** @type {Array<[number, number]>} */ ([[POLNOC, 64.5]]) };
    for (let i = 1; i <= 9; i++) ({ s: r } = krokM2(r, [], h(POLNOC + i * HOD, { t: 64.5 - 1.5 * i }), N));
    assert.equal(r.k, M.kWnaC);
});

test('kotva bez predošlej len nastaví plný; záznamy dní najviac BOJLER_M2.dni', () => {
    const r = kotvaPlny(stavZaciatok(0), [], POLNOC, 9000, TZ);
    assert.deepEqual([r.s.E, r.dni.length], [9000, 0]);
    const dni = Array.from({ length: M.dni + 5 }, (_, i) => ({
        d: `2026-0${1 + Math.floor(i / 28)}-${String((i % 28) + 1).padStart(2, '0')}`,
        v: false,
        o: [],
        m: 0,
    }));
    const s = { ...stavZaciatok(0), kotva: { at: POLNOC - HOD, E: 9000, dod: 500, str: 100 } };
    assert.equal(kotvaPlny(s, dni, POLNOC, 9000, TZ).dni.length, M.dni);
});

test('spotreba dní pre učenie potreby bojlera: veľké odbery + drobné + straty plného bojlera za 24 h', () => {
    const s = { ...stavZaciatok(0), k: 1.5 };
    const dni = [
        {
            d: '2026-12-01',
            v: false,
            o: /** @type {Array<[number, number]>} */ ([
                [420, 1500],
                [1200, 800],
            ]),
            m: 300,
        },
        { d: '2026-12-02', v: false, o: [], m: 0 },
    ];
    // Straty: 1,5 W/°C × (65 − okolie) × 24 h.
    const straty = 1.5 * (65 - M.okolieC) * 24;
    assert.deepEqual(spotrebaDniM2(dni, s, 65), [
        { d: '2026-12-01', wh: Math.round(2600 + straty) },
        { d: '2026-12-02', wh: Math.round(straty) },
    ]);
    assert.equal(spotrebaDniM2(dni, s, M.okolieC - 5)[1].wh, 0, 'pod okolím bez strát');
});

/** Deň s odbermi. @param {string} d @param {Array<[number, number]>} o */
const den = (d, o, v = false) => ({ d, v, o, m: 300 });

test('profil: odber vo väčšine dní je zvyčajný (od 10 % odberov, veľkosť na 9 z 10 dní), ojedinelý nie; víkend z pracovných', () => {
    const dni = [
        den('2026-11-23', [[17 * 60 + 40, 5000]]),
        den('2026-11-24', [[18 * 60 + 10, 6000]]),
        den('2026-11-25', [
            [19 * 60 + 30, 4000],
            [3 * 60, 3000],
        ]),
        den('2026-11-26', [[17 * 60 + 50, 5500]]),
        den('2026-11-27', []),
        den('2026-11-28', [[11 * 60, 2000]], true),
    ];
    const p = profilM2(dni, '2026-11-30');
    assert.equal(p.prac.length, 1, 'nočný odber raz za 5 dní nie');
    const u = p.prac[0];
    assert.ok(u.od >= 17 * 60 && u.od <= 18 * 60, `od ${u.od}`);
    assert.ok(u.wh >= 5500 && u.wh <= 6000);
    assert.ok(u.f >= 0.6);
    assert.deepEqual(p.vik, p.prac, 'jeden víkendový deň nestačí');
    assert.deepEqual(profilM2([], '2026-11-30'), { prac: [], vik: [], dni: 0 });
});

/** Vstup plánu o `hod` hodín po polnoci 1. 12. @param {number} hod @param {object} [o] */
const vstup = (hod, o = {}) => ({
    now: POLNOC + hod * HOD,
    tz: TZ,
    s: { ...stavZaciatok(0), E: 2000 },
    objemL: 160,
    plny: PLNY,
    prikonW: 2200,
    profil: { prac: [{ od: 17 * 60 + 30, do: 20 * 60, wh: 5000, f: 0.8 }], vik: [], dni: 20 },
    rezim: /** @type {import('../shared/config.js').RezimM2} */ ('ucenie'),
    terminMin: 960,
    terminDnes: false,
    cidloMlci: false,
    vstupy: null,
    ...o,
});

test('požiadavky: zvyčajné odbery s rezervou, plný v termíne pri Istote, bez profilu termín aj pri učení', () => {
    const r = poziadavky(vstup(6), 24);
    assert.deepEqual(
        r.map((x) => [x.q, x.druh]),
        [
            [70, 'odber'],
            [166, 'odber'],
        ],
    );
    assert.equal(r[0].wh, 5000 + M.rezervaWh);
    const ist = poziadavky(vstup(6, { rezim: 'istota' }), 24);
    assert.deepEqual(
        ist.filter((x) => x.druh === 'termin').map((x) => x.q),
        [64, 160],
        'dnes aj zajtra do 36 h',
    );
    const nic = poziadavky(vstup(6, { profil: { prac: [], vik: [], dni: 0 } }), 24);
    assert.deepEqual(
        nic.map((x) => x.druh),
        ['termin', 'termin'],
    );
    assert.equal(rezerva({ prac: [], vik: [], dni: 3 }, true), 2 * M.rezervaStartWh);
    // Odber väčší než plný bojler: požiadavka je plný.
    const velky = poziadavky(vstup(6, { profil: { prac: [{ od: 1080, do: 1200, wh: 20000, f: 1 }], vik: [], dni: 20 } }), 24);
    assert.equal(velky[0].wh, PLNY);
});

test('plán: najlacnejšie štvrťhodiny pred odberom, pri rovnakej cene neskôr; slnko podľa hodnoty prebytku', () => {
    const p = planM2(vstup(6));
    const dnes = p.stvrte.filter((q) => q < 96);
    assert.ok(dnes.length >= 6 && dnes.every((q) => q < 70), JSON.stringify(dnes));
    assert.equal(dnes[dnes.length - 1], 69, 'čo najneskôr pred 17:30');
    assert.deepEqual(p.nestihne, []);
    // Lacná noc 22:00 - 6:00 (dnes do 6:00 už je preč) a slnko 10:00 - 14:00 lacnejšie ako sieť.
    const cena = Array.from({ length: 96 }, (_, q) => (q < 24 || q >= 88 ? 0.18 : 0.21));
    const free = Array.from({ length: 96 }, (_, q) => (q >= 40 && q < 56 ? 3 : 0));
    const sl = planM2(vstup(6, { vstupy: { d: '2026-12-01', free, cena, slnko: 0.15 } }));
    assert.ok(
        sl.stvrte.filter((q) => q < 70).every((q) => q >= 40 && q < 56),
        JSON.stringify(sl.stvrte),
    );
    // Prebytok bez hodnoty (výkup nič) - slnko je zadarmo.
    const zadarmo = planM2(vstup(6, { vstupy: { d: '2026-12-01', free, cena } }));
    assert.ok(zadarmo.stvrte.filter((q) => q < 70).every((q) => q >= 40 && q < 56));
});

test('plán: nestihnuteľný termín vzdá, zbytočné štvrťhodiny (bojler by bol pred nimi plný) nepridá', () => {
    const p = planM2(vstup(15, { rezim: 'istota', s: { ...stavZaciatok(0), E: 0 } }));
    assert.ok(p.nestihne.some((r) => r.druh === 'termin' && r.q === 64));
    assert.ok(p.stvrte.includes(60) && p.stvrte.includes(63));
    // Plný bojler dnes nič nepotrebuje - dohrieva až pred zajtrajším termínom.
    const plny = planM2(vstup(6, { s: { ...stavZaciatok(0), E: PLNY }, profil: { prac: [], vik: [], dni: 20 }, terminMin: 420 }));
    assert.ok(
        plny.stvrte.every((q) => q >= 96 && q < 124),
        JSON.stringify(plny.stvrte),
    );
});

test('rozhodnutie: ručne nič, plán zapne pod plným, slnko navyše do stropu s hysterézou', () => {
    const z = {
        rucne: false,
        rele: false,
        planTeraz: false,
        E: 5000,
        plny: PLNY,
        strop: 12000,
        spotreba24: 6000,
        prebytokKw: null,
        prikonW: 2200,
        cidlo: false,
        nahriata: false,
        dohrev: false,
    };
    assert.deepEqual(rozhodniM2({ ...z, rucne: true, rele: true }), { zapni: true, slnkom: false, dovod: 'rucne' });
    assert.deepEqual(rozhodniM2({ ...z, planTeraz: true }), { zapni: true, slnkom: false, dovod: 'plan' });
    assert.deepEqual(rozhodniM2({ ...z, planTeraz: true, E: PLNY }), { zapni: false, slnkom: false, dovod: 'plny' });
    assert.deepEqual(rozhodniM2({ ...z, prebytokKw: 2.0 }), { zapni: true, slnkom: false, dovod: 'slnko' });
    assert.equal(rozhodniM2({ ...z, prebytokKw: 1.5 }).zapni, false, 'pod 90 % príkonu nezapne');
    assert.equal(rozhodniM2({ ...z, rele: true, prebytokKw: 1.5 }).zapni, true, 'zapnutý drží do polovice');
    assert.deepEqual(rozhodniM2({ ...z, E: PLNY + 100, prebytokKw: 3 }), { zapni: true, slnkom: true, dovod: 'slnko' });
    assert.equal(rozhodniM2({ ...z, E: PLNY + 100, spotreba24: 50, prebytokKw: 3 }).zapni, false, 'navyše len čo sa minie');
    assert.equal(
        spotreba24(
            [
                { q: 70, wh: 6000, minie: 5000, druh: 'odber' },
                { q: 200, wh: 1, minie: 9, druh: 'odber' },
            ],
            24,
            10,
        ),
        5240,
    );
});

test('overenie slnka: slnečná štvrťhodina plánu bez skutočného prebytku nehreje, dohrev a slnko navyše áno', () => {
    const z = {
        rucne: false,
        rele: false,
        planTeraz: true,
        E: 5000,
        plny: PLNY,
        strop: 12000,
        spotreba24: 6000,
        prebytokKw: 0.2,
        prikonW: 2200,
        cidlo: true,
        nahriata: false,
        dohrev: false,
        vt: false,
        pod: false,
    };
    assert.deepEqual(rozhodniM2({ ...z, bezSlnka: true }), { zapni: false, slnkom: false, dovod: 'bezSlnka' });
    assert.deepEqual(rozhodniM2({ ...z, bezSlnka: false }), { zapni: true, slnkom: false, dovod: 'plan' });
    assert.equal(rozhodniM2({ ...z, bezSlnka: true, dohrev: true }).dovod, 'plan', 'dohrev za posledným úsekom ide ďalej');
    assert.equal(rozhodniM2({ ...z, bezSlnka: true, nahriata: true }).dovod, 'plny');
    assert.equal(rozhodniM2({ ...z, bezSlnka: true, prebytokKw: 2.1 }).dovod, 'slnko', 'skutočné slnko navyše hreje');
    assert.equal(rozhodniM2({ ...z, bezSlnka: true, pod: true, t: 40 }).dovod, 'najnizsia', 'najnižšia teplota má prednosť');
    assert.equal(rozhodniM2({ ...z, bezSlnka: true, planTeraz: false }).dovod, 'caka');
    assert.equal(rozhodniM2({ ...z, cidlo: false, bezSlnka: true }).zapni, false, 'aj bez čidla');
});

test('slnečná štvrťhodina a skutočné slnko: predpoveď s neistotou, hysteréza, bez merania nie', () => {
    const v = { free: Array.from({ length: 96 }, (_, q) => (q === 44 ? 2 : q === 45 ? 1 : 0)) };
    assert.equal(podielSlnka(v, 44, 2000), Math.min(1, (2 * BOJLER_TERMIN.neistota) / 2));
    assert.equal(slnecna(v, 44, 2000), true);
    assert.equal(slnecna(v, 45, 2000), false, '1 kW × 0,8 je menej ako polovica 2 kW');
    assert.equal(slnecna(v, 120, 2000), false, 'zajtra slnko neráta');
    assert.equal(slnecna(null, 44, 2000), false);
    assert.equal(jeSlnko(1.1, 2200, false), true);
    assert.equal(jeSlnko(1.0, 2200, false), false);
    assert.equal(jeSlnko(0.6, 2200, true), true, 'zapnutý drží do štvrtiny príkonu');
    assert.equal(jeSlnko(null, 2200, true), false);
});

test('stabilný plán: úsek začne po 3 minútach v pláne a nie v druhej polovici štvrťhodiny', () => {
    const eq = Math.floor(POLNOC / (15 * MIN)) + 44; // 11:00
    const t = (/** @type {number} */ m) => POLNOC + 11 * HOD + m * MIN;
    // 10:58 plán prvý raz má 11:00 (štvrťhodina teraz je 10:45 - q0 43).
    let st = stabilitaPlanu({}, [44, 45], 43, eq - 1, t(-2));
    assert.deepEqual(st, { [eq]: t(-2) });
    st = stabilitaPlanu(st, [44, 45], 44, eq, t(0));
    assert.deepEqual(st, { [eq]: t(-2), [eq + 1]: t(0) });
    assert.equal(startPlanu(st, eq, t(0)), false, '2 minúty v pláne');
    assert.equal(startPlanu(st, eq, t(1)), true);
    // Plán štvrťhodinu stratí a znova nájde: počíta sa odznova.
    st = stabilitaPlanu(st, [45], 44, eq, t(2));
    st = stabilitaPlanu(st, [44, 45], 44, eq, t(3));
    assert.equal(st[eq], t(3));
    assert.equal(startPlanu(st, eq, t(5)), false);
    assert.equal(startPlanu(st, eq, t(6)), true);
    // 11:11 (ako 7. 12. 2026): plán práve pridal 11:00 - do konca štvrťhodiny nezačne.
    const neskoro = stabilitaPlanu({}, [44], 44, eq, t(11));
    assert.equal(startPlanu(neskoro, eq, t(14)), false);
    assert.deepEqual(stabilitaZ({ a: 1, b: 'x', c: Number.NaN }), { a: 1 });
    assert.deepEqual(stabilitaZ(null), {});
});

test('dohrev len za posledným úsekom pred požiadavkou', () => {
    const req = [
        { q: 57, wh: 4900, minie: 2900, druh: /** @type {const} */ ('odber') },
        { q: 68, wh: PLNY, minie: 0, druh: /** @type {const} */ ('termin') },
    ];
    assert.equal(dohrevPovoleny([45, 46, 60], req, 47), true, 'do odberu 14:15 už úsek nie je');
    assert.equal(dohrevPovoleny([45, 50, 60], req, 47), false, 'pred odberom ešte úsek o 12:30');
    assert.equal(dohrevPovoleny([60], req, 58), false, 'po odbere úsek 15:00 pred termínom');
    assert.equal(dohrevPovoleny([60], req, 62), true);
    assert.equal(dohrevPovoleny([], [], 10), false, 'bez požiadavky nie');
});

test('oprava predpovede: pomer skutočného a čakaného prebytku, vytratí sa za 3 hodiny, štvrťhodiny bez slnka', () => {
    const at = POLNOC + 11 * HOD;
    assert.equal(ucOpravu(null, { at, meranieAt: 1, prebytokKw: 1, cakanyKw: 0.2 }), null, 'pri malom čakanom prebytku nie');
    assert.equal(ucOpravu(null, { at, meranieAt: 1, prebytokKw: null, cakanyKw: 2 }), null);
    const o = /** @type {import('../shared/bojler-m2.js').OpravaM2} */ (ucOpravu(null, { at, meranieAt: 1, prebytokKw: -4, cakanyKw: 2 }));
    assert.deepEqual(o, { k: 0, at, m: 1 }, 'dom berie zo siete: slnko nie je');
    assert.equal(ucOpravu(o, { at: at + MIN, meranieAt: 1, prebytokKw: 5, cakanyKw: 2 }), o, 'to isté meranie raz');
    const o2 = /** @type {import('../shared/bojler-m2.js').OpravaM2} */ (ucOpravu(o, { at, meranieAt: 2, prebytokKw: 5, cakanyKw: 2 }));
    assert.equal(o2.k, M.korekciaUcenie * BOJLER_TERMIN.korekciaMax, 'najviac korekciaMax, krokom učenia');
    assert.equal(nasobokTeraz(o, at + 90 * MIN), 0.5);
    assert.equal(nasobokTeraz(o, at + 4 * HOD), 1);
    assert.equal(nasobokTeraz(null, at), 1);
    const v = { d: '2026-12-01', free: Array.from({ length: 96 }, () => 2), cena: [], slnko: 0.1 };
    assert.equal(opraveneVstupy(v, 1, 44, []), v, 'bez opravy tie isté');
    const ov = /** @type {typeof v} */ (opraveneVstupy(v, 0, 44, [40]));
    assert.deepEqual([ov.free[40], ov.free[43], ov.free[44], ov.free[50], ov.free[56], ov.free[60]], [0, 2, 0, 1, 2, 2]);
    assert.equal(opraveneVstupy(null, 0, 44, []), null);
    assert.deepEqual(opravaZ({ k: 1, at: 2, m: 3 }), { k: 1, at: 2, m: 3 });
    assert.equal(opravaZ({ k: 'x', at: 2, m: 3 }), null);
    assert.equal(opravaZ(null), null);
    assert.deepEqual(bezSlnkaZ({ d: '2026-12-01', q: [44, 'x', 200, 45] }, '2026-12-01'), [44, 45]);
    assert.deepEqual(bezSlnkaZ({ d: '2026-11-30', q: [44] }, '2026-12-01'), [], 'zo včera nie');
    assert.deepEqual(bezSlnkaZ(null, '2026-12-01'), []);
});

test('prvotné učenie z teplôt a energie po dňoch: odbery, kotvy a stav', () => {
    /** @type {Array<[number, number]>} */ const bt = [];
    const m0 = (POLNOC - 2 * 24 * HOD) / MIN;
    // Dva dni: ohrev 10:00 - 13:00 z 20 na 63 °C, večer kúpanie 18:00, inak pokles 0,3 °C za hodinu.
    for (let d = 0; d < 2; d++)
        for (let m = 0; m < 24 * 60; m += 5) {
            const at = m0 + d * 24 * 60 + m;
            const t =
                m < 600
                    ? 20
                    : m < 780
                      ? 20 + (43 * (m - 600)) / 180
                      : m < 1080
                        ? 63 - (0.3 * (m - 780)) / 60
                        : m < 1090
                          ? 61.5 - 3.5 * (m - 1080)
                          : 20;
            bt.push([at, Math.round(t * 10)]);
        }
    const z = zaciatokM2({
        bt,
        bdn: [
            { d: '2026-11-29', wh: 8000 },
            { d: '2026-11-30', wh: 8000 },
        ],
        objemL: 160,
        hranica: 65,
        tz: TZ,
        now: POLNOC,
    });
    assert.equal(z.dni.length, 2);
    assert.ok(
        z.dni.every((d) => d.o.length === 1),
        JSON.stringify(z.dni),
    );
    assert.ok((z.dni[0].o[0][1] ?? 0) > 0, 'veľkosť prvého odberu dopočítala kotva druhého dňa');
    assert.equal(z.s.at, POLNOC);
    assert.ok(z.s.tt !== null && z.s.tt > 60);
    assert.deepEqual(zaciatokM2({ bt: [], bdn: [], objemL: 160, hranica: null, tz: TZ, now: 5 }).s, stavZaciatok(5));
});

test('z úložiska: stav, dni a nastavenie len platné; „Pri slnku najviac“ po krokoch', () => {
    assert.equal(stavM2Z(null), null);
    assert.equal(stavM2Z({ E: 'x' }), null);
    const s = stavZaciatok(1);
    assert.equal(stavM2Z(s), s);
    assert.deepEqual(dniM2Z('x'), []);
    assert.deepEqual(
        dniM2Z([den('2026-11-30', [[60, 1]]), { d: 'zly', v: false, o: [], m: 0 }, { d: '2026-11-30', v: false, o: [[1]], m: 0 }]).length,
        1,
    );
    assert.deepEqual(nastavenieM2Z(null), { rezim: 'istota', slnkoC: M.slnkoC, najnizsiaC: M.najnizsiaC });
    assert.deepEqual(nastavenieM2Z({ rezim: 'ucenie', slnkoC: 80, najnizsiaC: 50 }), { rezim: 'ucenie', slnkoC: 80, najnizsiaC: 50 });
    assert.deepEqual(nastavenieM2Z({ rezim: 'x', slnkoC: 77, najnizsiaC: 47 }), {
        rezim: 'istota',
        slnkoC: M.slnkoC,
        najnizsiaC: M.najnizsiaC,
    });
    // Najnižšia teplota (docs/navrhy/bojler-najnizsia.html): po 5 °C od 30 do 60.
    assert.deepEqual([najnizsiaZ(25), najnizsiaZ(65), najnizsiaZ(42), najnizsiaZ('45'), najnizsiaZ(35)], [null, null, null, null, 35]);
    assert.deepEqual([posunNajnizsiu(M.najnizsiaMaxC, 1), posunNajnizsiu(M.najnizsiaMinC, -1), posunNajnizsiu(45, 1)], [60, 30, 50]);
    assert.equal(slnkoZ(45), null);
    assert.equal(slnkoZ(95), null);
    assert.equal(slnkoZ(70), 70);
    assert.equal(posunSlnko(M.slnkoMaxC, 1), M.slnkoMaxC);
    assert.equal(posunSlnko(75, -1), 70);
});

test('spodné čidlo je dolná hranica tepla aj po kotve (60 °C na čidle nie je poloprázdny bojler)', () => {
    const s = { ...stavZaciatok(POLNOC), E: 3000, kotva: { at: POLNOC - 20 * HOD, E: 9000, dod: 0, str: 0 } };
    const r = krokM2(s, [], h(POLNOC + MIN, { t: 60 }), N).s;
    assert.ok(Math.abs(r.E - teploWh(160, 60, M.studenaC)) < 5, `E ${r.E}`);
});

test('história rozhodnutí: záznam každých 5 min alebo pri zmene, 48 h; dôvod rozhodnutia', () => {
    /** @type {import('../shared/bojler-m2.js').ZaznamM2[]} */ let h = [];
    h = pridajZaznam(h, [1000, 50, 600, 1, 'plan']);
    const ista = pridajZaznam(h, [1002, 51, 601, 1, 'plan']);
    assert.equal(ista, h, 'bez zmeny do 5 minút nič');
    h = pridajZaznam(h, [1003, 51, 601, 0, 'caka']);
    h = pridajZaznam(h, [1008, 52, 602, 0, 'caka']);
    assert.equal(h.length, 3);
    h = pridajZaznam(h, [1000 + 48 * 60, 90, 640, 0, 'plny']);
    assert.deepEqual(
        h.map((z) => z[0]),
        [1003, 1008, 1000 + 48 * 60],
        'starší než 48 h preč',
    );
    assert.deepEqual(historiaM2Z([[1, 2, null, 0, 'slnko'], [1, 2, 3, 2, 'plan'], [1, 2, 3, 1, 'iny'], 'x']), [[1, 2, null, 0, 'slnko']]);
    assert.deepEqual(historiaM2Z(null), []);
    const z = {
        rucne: false,
        rele: false,
        planTeraz: false,
        E: 5000,
        plny: PLNY,
        strop: 12000,
        spotreba24: 6000,
        prebytokKw: null,
        prikonW: 2200,
    };
    assert.deepEqual(
        [rozhodniM2({ ...z, rucne: true }).dovod, rozhodniM2({ ...z, planTeraz: true }).dovod, rozhodniM2({ ...z, prebytokKw: 3 }).dovod],
        ['rucne', 'plan', 'slnko'],
    );
    assert.deepEqual([rozhodniM2(z).dovod, rozhodniM2({ ...z, E: PLNY }).dovod], ['caka', 'plny']);
});

test('plán do logu: úseky ohrevu a požiadavky slovom, zajtra s +1', () => {
    const p = planDoLogu(
        [50, 60, 61, 62, 120, 121, 125],
        [
            { q: 70, wh: 8076, minie: 7176, druh: 'odber' },
            { q: 168, wh: 8076, minie: 0, druh: 'termin' },
            { q: 40, wh: 1, minie: 1, druh: 'odber' },
        ],
        55,
    );
    assert.deepEqual(p, {
        useky: ['15:00-15:45', '+1 06:00-06:30', '+1 07:15-07:30'],
        poziadavky: ['17:30 odber 7.2/8.1 kWh', '+1 18:00 termin 0.0/8.1 kWh'],
    });
});

test('studená voda: najnižšia teplota čidla za 30 dní, orezaná; kým nie je týždeň dní, nie nad BOJLER_M2.studenaC', () => {
    const dni = (/** @type {Array<[string, number]>} */ t) => t.map(([d, x]) => ({ d, v: false, o: [], m: 0, t: x }));
    assert.equal(studenaVoda([], '2026-12-06'), M.studenaC);
    // Dva dni bez veľkého odberu (čidlo nekleslo pod 40 °C) - 6. 12. 2026 sa model naučil 19 – 25 °C.
    assert.equal(
        studenaVoda(
            dni([
                ['2026-12-05', 40],
                ['2026-12-06', 41],
            ]),
            '2026-12-06',
        ),
        M.studenaC,
    );
    assert.equal(studenaVoda(dni([['2026-12-05', 12.5]]), '2026-12-06'), 12.5);
    const tyzden = Array.from({ length: 8 }, (_, i) => /** @type {[string, number]} */ ([`2026-12-0${i + 1}`, 30 - i]));
    assert.equal(studenaVoda(dni(tyzden), '2026-12-08'), M.studenaRozsah[1]);
    assert.equal(studenaVoda(dni([...tyzden, ['2026-11-01', 9]]), '2026-12-08'), M.studenaRozsah[1], 'starší ako 30 dní nie');
    assert.equal(studenaVoda(dni([...tyzden, ['2026-11-20', 3]]), '2026-12-08'), M.studenaRozsah[0]);
    // Model berie studenú vodu zo záznamov dní.
    const s = krokM2(stavZaciatok(POLNOC), dni([['2026-11-30', 12.5]]), h(POLNOC + HOD, { t: 40 }), N).s;
    assert.equal(s.ts, 12.5);
});

test('čidlo obmedzí odhad tepla zhora: mimo ohrevu najviac o tretinu plného, po veľkom odbere až po ohrev nie; pod cieľom nie plný', () => {
    const plny = teploWh(160, 65, M.studenaC);
    const zCidla = (/** @type {number} */ t) => teploWh(160, t, M.studenaC);
    // 5. 12. 2026 ráno: čidlo 28 °C, model 81 % - po pomalom odbere v noci, ktorý nebol „veľký“.
    let s = { ...stavZaciatok(POLNOC), E: 0.81 * plny };
    s = krokM2(s, [], h(POLNOC + MIN, { t: 28 }), N).s;
    assert.ok(Math.abs(s.E - (zCidla(28) + M.rozchodPodiel * plny)) < 2, `E ${s.E}`);
    // Pri ohreve čidlo zhora neobmedzuje (energiu meria zásuvka).
    s = { ...stavZaciatok(POLNOC), E: 0.81 * plny, w: 2200, e: 0 };
    s = krokM2(s, [], h(POLNOC + MIN, { t: 28, eWh: 36, w: 2200, rele: true }), N).s;
    assert.ok(s.E > 0.8 * plny);
    // Po veľkom odbere je dole studená a hore teplá voda - kým nezohreje, čidlo E zhora neobmedzí.
    let v = { ...stavZaciatok(POLNOC), E: plny, okno: /** @type {Array<[number, number]>} */ ([[POLNOC, 62]]) };
    v = krokM2(v, [], h(POLNOC + 10 * MIN, { t: 30 }), N).s;
    assert.equal(v.vrstvy, true);
    const poOdbere = v.E;
    v = krokM2(v, [], h(POLNOC + 40 * MIN, { t: 19 }), N).s;
    assert.ok(v.E > zCidla(19) + M.rozchodPodiel * plny && Math.abs(v.E - poOdbere) < 50, `E ${v.E}`);
    v = krokM2({ ...v, w: 2200, e: 0 }, [], h(POLNOC + 50 * MIN, { t: 20, eWh: 360, w: 2200, rele: true }), N).s;
    assert.equal(v.vrstvy, false);
    // Čidlo pod cieľom: bojler nie je plný, aj keď odhad tepla áno (4. 12. 2026: 100 % pri 55 °C a hranici 65 °C).
    const p = krokM2({ ...stavZaciatok(POLNOC), E: plny, w: 2200, e: 0 }, [], h(POLNOC + MIN, { t: 55, eWh: 36, w: 2200, rele: true }), N);
    assert.ok(p.s.E <= M.nedohriataPodiel * plny + 1);
});

test('4. 12. 2026: ohrev podľa plánu dohreje na hranicu, nie po odhad plného pri 55 °C', () => {
    const n = { objemL: 160, hranica: 65, tz: TZ };
    const dni = [{ d: '2026-11-30', v: false, o: [], m: 0, t: 12.5 }];
    const plny = teploWh(160, 65, 12.5);
    // 11:58 čidlo 12,9 °C, model 23 %; plán zapol. Potom 2,17 kW a čidlo stúpa ako v logu (3 h na 55 °C).
    let s = { ...stavZaciatok(POLNOC + 11 * HOD), E: 1866, e: 0 };
    let e = 0;
    const rozhodni = (/** @type {object} */ o) =>
        rozhodniM2({ rucne: false, rele: true, E: s.E, plny, strop: plny * 1.3, spotreba24: 1000, prebytokKw: null, prikonW: 2170, ...o });
    for (let m = 1; m <= 180; m++) {
        e += 2170 / 60;
        const t = 12.9 + (42.1 * m) / 180;
        ({ s } = krokM2(s, dni, h(POLNOC + 12 * HOD + m * MIN, { t, eWh: e, w: 2170, rele: true }), n));
    }
    // 14:57: čidlo 55 °C - predtým 100 % a vypol; teraz nie je plný a plán (už mimo úseku) hreje ďalej.
    assert.ok(Math.round((100 * s.E) / plny) < 100);
    const r = rozhodni({ planTeraz: false, cidlo: true, nahriata: false, dohrev: true });
    assert.deepEqual(r, { zapni: true, slnkom: false, dovod: 'plan' });
    // Voda na hranici: nahriata - vypne a ďalší úsek plánu nezapne, kým nevychladne o BOJLER.vodaHystC (strazVodu).
    assert.deepEqual(rozhodni({ planTeraz: true, cidlo: true, nahriata: true, dohrev: true }), {
        zapni: false,
        slnkom: false,
        dovod: 'plny',
    });
    // Termostat vypol skôr (relé zapnuté, príkon 0): dohrev nie je - Worker ho vtedy nepošle, plán bez úseku nezapne.
    assert.equal(rozhodni({ planTeraz: false, cidlo: true, nahriata: false, dohrev: false }).zapni, false);
});

test('5. 12. 2026: na hranici plného už nezapína a nevypína každú minútu', () => {
    const z = { rucne: false, planTeraz: true, plny: PLNY, strop: 12000, spotreba24: 6000, prebytokKw: null, prikonW: 2200 };
    // Bez čidla: vypnutý bojler kúsok pod plným (straty za minútu) plán nezapne, zapnutý hreje po plný.
    assert.equal(rozhodniM2({ ...z, rele: false, E: PLNY - 30, cidlo: false, nahriata: false, dohrev: false }).zapni, false);
    assert.equal(rozhodniM2({ ...z, rele: true, E: PLNY - 30, cidlo: false, nahriata: false, dohrev: false }).zapni, true);
    assert.equal(rozhodniM2({ ...z, rele: false, E: PLNY - 400, cidlo: false, nahriata: false, dohrev: false }).zapni, true);
    // S čidlom rozhoduje voda, nie odhad: pod hranicou hreje aj pri odhade „plný“.
    assert.equal(rozhodniM2({ ...z, rele: false, E: PLNY, cidlo: true, nahriata: false, dohrev: false }).zapni, true);
});

test('drahá sieť a najnižšia teplota (docs/navrhy/bojler-najnizsia.html): plán ju nevyberie, rozhodnutie v nej nehreje zo siete', () => {
    // Drahá sieť 15:00 - 18:00 (štvrťhodiny 60 - 71): plán pred odberom 17:30 hreje skôr, dnes ani zajtra nie v nej.
    const vt = Array.from({ length: 96 }, (_, q) => (q >= 60 && q < 72 ? 1 : 0));
    const p = planM2(vstup(6, { vt }));
    assert.ok(p.stvrte.length > 0 && p.stvrte.every((q) => vt[q % 96] === 0), JSON.stringify(p.stvrte));
    assert.equal(p.stvrte.filter((q) => q < 96).pop(), 59, 'čo najneskôr pred drahou sieťou');
    // Celý deň drahý: plán to vzdá.
    assert.deepEqual(planM2(vstup(6, { vt: Array(96).fill(1) })).stvrte, []);
    const z = {
        rucne: false,
        rele: false,
        planTeraz: false,
        E: 5000,
        plny: PLNY,
        strop: 12000,
        spotreba24: 6000,
        prebytokKw: null,
        prikonW: 2200,
        cidlo: true,
        nahriata: false,
        dohrev: false,
        vt: false,
        pod: false,
    };
    // Drahá sieť zastavila plán či ohrev pod najnižšou: dôvod `vt` (docs/navrhy/bojler-hlasky.html, V1).
    assert.deepEqual(rozhodniM2({ ...z, vt: true, planTeraz: true }), { zapni: false, slnkom: false, dovod: 'vt' });
    assert.equal(rozhodniM2({ ...z, vt: true }).dovod, 'caka', 'v drahej sieti bez plánu len čaká');
    assert.equal(rozhodniM2({ ...z, vt: true, planTeraz: true, E: PLNY }).dovod, 'plny', 'plný má prednosť');
    assert.equal(rozhodniM2({ ...z, vt: true, rele: true, dohrev: true }).zapni, false, 'ani dohrev plánu');
    assert.equal(rozhodniM2({ ...z, vt: true, prebytokKw: 3 }).dovod, 'slnko', 'zo slnka áno');
    assert.deepEqual(rozhodniM2({ ...z, pod: true }), { zapni: true, slnkom: false, dovod: 'najnizsia' });
    assert.deepEqual(rozhodniM2({ ...z, pod: true, vt: true }), { zapni: false, slnkom: false, dovod: 'vt' });
    assert.equal(rozhodniM2({ ...z, pod: true, nahriata: true }).zapni, false, 'nad hranicou nie');
    assert.equal(rozhodniM2({ ...z, pod: true, planTeraz: true }).dovod, 'plan', 'plán má prednosť');
    assert.equal(rozhodniM2({ ...z, pod: true, prebytokKw: 3 }).dovod, 'slnko', 'slnko pred sieťou');
    // Pod najnižšou: s hysterézou len pre ohrev, ktorý pre ňu začal; bez teploty nie.
    assert.deepEqual(
        [podNajnizsou(44.9, 45, false), podNajnizsou(45, 45, false), podNajnizsou(49.9, 45, true), podNajnizsou(50, 45, true)],
        [true, false, true, false],
    );
    assert.equal(podNajnizsou(null, 45, true), false);
});
