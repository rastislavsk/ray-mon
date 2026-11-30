// Bojler nahriaty do času (docs/navrhy/bojler-termin.html): rýchlosť ohrevu, potrebný čas, výber štvrťhodín a rozhodnutie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    RYCHLOSTI_ZACIATOK,
    korekciaPrebytku,
    krokRychlosti,
    objemZ,
    poslatVstupy,
    posunObjem,
    posunTermin,
    potrebaMin,
    prikonBojlera,
    rozhodniTermin,
    rychlostOhrevu,
    sRezervou,
    terminZ,
    vodaNahriata,
    vstupyZ,
    vyberStvrte,
} from '../shared/bojler-termin.js';
import { bojlerZmenaText, terminText } from '../shared/messages-oznamenia.js';
import { BOJLER, BOJLER_TERMIN as T } from '../shared/config.js';

const MIN = 60 * 1000;
const t0 = Date.UTC(2026, 10, 28, 9, 0);
const STVRTI = 96;
const pole = (/** @type {number} */ x) => Array.from({ length: STVRTI }, () => x);

test('úseky ohrevu: rýchlosť pribudne po skončení dosť dlhého úseku s rastom teploty', () => {
    let s = krokRychlosti(RYCHLOSTI_ZACIATOK, { hreje: true, t: 40, w: 2100, at: t0 });
    assert.deepEqual(s.zac, { at: t0, t: 40, posl: t0 });
    assert.equal(s.p, 2100);
    for (let min = 10; min <= 50; min += 10) s = krokRychlosti(s, { hreje: true, t: 40 + min / 10, w: 2050, at: t0 + min * MIN });
    assert.equal(s.zac?.at, t0, 'úsek pokračuje');
    assert.equal(s.zac?.posl, t0 + 50 * MIN);
    s = krokRychlosti(s, { hreje: false, t: 48, w: 0, at: t0 + 60 * MIN });
    assert.deepEqual(s, { zac: null, r: [8], p: 2050 }, 'z 40 na 48 °C za hodinu, príkon ostáva posledný pri ohreve');
});

test('úseky ohrevu: krátky, bez rastu, s medzerou či bez teploty sa nepočítajú; drží sa posledných BOJLER_TERMIN.behov', () => {
    const hreje = (
        /** @type {import('../shared/bojler-termin.js').Rychlosti} */ s,
        /** @type {number} */ min,
        /** @type {number | null} */ t,
    ) => krokRychlosti(s, { hreje: true, t, w: 2000, at: t0 + min * MIN });
    const stoj = (
        /** @type {import('../shared/bojler-termin.js').Rychlosti} */ s,
        /** @type {number} */ min,
        /** @type {number | null} */ t,
    ) => krokRychlosti(s, { hreje: false, t, w: 0, at: t0 + min * MIN });
    assert.deepEqual(stoj(hreje(RYCHLOSTI_ZACIATOK, 0, 40), 10, 45).r, [], 'kratší než minUsekMin');
    assert.deepEqual(stoj(hreje(RYCHLOSTI_ZACIATOK, 0, 40), 30, 40.5).r, [], 'rast pod minRastC');
    assert.deepEqual(stoj(hreje(RYCHLOSTI_ZACIATOK, 0, 40), 30, 70).r, [], 'nezmyselne rýchlo');
    assert.deepEqual(stoj(hreje(RYCHLOSTI_ZACIATOK, 0, 40), 30, null).r, [], 'na konci bez teploty');
    const sMedzerou = hreje(hreje(RYCHLOSTI_ZACIATOK, 0, 40), BOJLER.tichoMin + 5, 50);
    assert.equal(sMedzerou.zac?.at, t0 + (BOJLER.tichoMin + 5) * MIN, 'po medzere začína nový úsek');
    assert.equal(stoj({ ...RYCHLOSTI_ZACIATOK, zac: { at: t0, t: 40, posl: t0 } }, 60, 50).zac, null);
    assert.deepEqual(stoj({ ...RYCHLOSTI_ZACIATOK, zac: { at: t0, t: 40, posl: t0 } }, BOJLER.tichoMin + 1, 50).r, [], 'medzera');
    assert.equal(hreje(hreje(RYCHLOSTI_ZACIATOK, 0, 40), 5, null).zac, null, 'teplomer zmĺkol');
    assert.equal(stoj(RYCHLOSTI_ZACIATOK, 0, 40).p, null, 'bez ohrevu príkon nevie');
    const plny = { zac: { at: t0, t: 40, posl: t0 + 50 * MIN }, r: Array.from({ length: T.behov }, (_, i) => i + 5), p: 2000 };
    assert.deepEqual(stoj(plny, 60, 50).r.slice(-2), [T.behov + 4, 10]);
    assert.equal(stoj(plny, 60, 50).r.length, T.behov);
});

test('rýchlosť ohrevu: naučená od minBehov, inak z objemu, inak odhad', () => {
    assert.deepEqual(rychlostOhrevu({ zac: null, r: [8, 10, 9.5, 30], p: 2000 }, 160), { cZaH: 9.8, zdroj: 'naucena' });
    assert.deepEqual(rychlostOhrevu({ zac: null, r: [8, 10, 9], p: 2000 }, null), { cZaH: 9, zdroj: 'naucena' });
    assert.deepEqual(rychlostOhrevu({ zac: null, r: [8], p: 2000 }, 160), { cZaH: 10.7, zdroj: 'objem' });
    assert.deepEqual(rychlostOhrevu(null, 200), { cZaH: 8.6, zdroj: 'objem' }, 'príkon z DEVICES');
    assert.deepEqual(rychlostOhrevu(undefined, null), { cZaH: T.rychlostC, zdroj: 'odhad' });
    assert.equal(prikonBojlera(null), 2000);
    assert.equal(prikonBojlera({ zac: null, r: [], p: 1800 }), 1800);
});

test('termín a objem: rozsah, krok a posun', () => {
    assert.equal(terminZ(960), 960);
    assert.deepEqual(
        [terminZ(959), terminZ(T.odMin - 30), terminZ(T.doMin + 30), terminZ('960'), terminZ(960.5)],
        [null, null, null, null, null],
    );
    assert.equal(posunTermin(960, 1), 990);
    assert.equal(posunTermin(T.odMin, -1), T.odMin);
    assert.equal(posunTermin(T.doMin, 1), T.doMin);
    assert.equal(objemZ(160), 160);
    assert.deepEqual([objemZ(165), objemZ(20), objemZ(310), objemZ(null)], [null, null, null, null]);
    assert.equal(posunObjem(null, 1), T.objemStartL);
    assert.equal(posunObjem(null, -1), null);
    assert.equal(posunObjem(T.objemMinL, -1), null);
    assert.equal(posunObjem(160, -1), 150);
    assert.equal(posunObjem(T.objemMaxL, 1), T.objemMaxL);
});

test('vstupy dňa: len celé polia s rozumnými číslami', () => {
    const ok = { d: '2026-11-28', free: pole(1.23456), cena: pole(0.2) };
    assert.deepEqual(vstupyZ(ok), { d: '2026-11-28', free: pole(1.235), cena: pole(0.2) });
    assert.equal(vstupyZ(null), null);
    assert.equal(vstupyZ({ ...ok, d: '28. 11.' }), null);
    assert.equal(vstupyZ({ ...ok, free: pole(1).slice(1) }), null);
    assert.equal(vstupyZ({ ...ok, free: [...pole(1).slice(1), -1] }), null);
    assert.equal(vstupyZ({ ...ok, cena: [...pole(1).slice(1), Number.NaN] }), null);
    assert.equal(vstupyZ({ ...ok, cena: 'x' }), null);
});

test('korekcia prebytku: pomer skutočného a čakaného, orezaný; pri malom čakanom 1', () => {
    assert.equal(korekciaPrebytku(1, 2), 0.5);
    assert.equal(korekciaPrebytku(6, 2), T.korekciaMax);
    assert.equal(korekciaPrebytku(-1, 2), 0);
    assert.equal(korekciaPrebytku(1, 0.1), 1);
    assert.equal(korekciaPrebytku(null, 2), 1);
    assert.equal(korekciaPrebytku(1, undefined), 1);
});

test('potrebný čas: z teploty až po cieľ, bez teploty z chýbajúcej energie; nahriata nič', () => {
    const v = { t: 52, ciel: 60, rychlost: 8, nahriata: false, zostavaWh: 0, prikonW: 2000 };
    assert.equal(potrebaMin(v), 60);
    assert.equal(potrebaMin({ ...v, t: 57 }), 23, 'pásmo hysterézy pod cieľom nestačí');
    assert.equal(potrebaMin({ ...v, t: 61 }), 0);
    assert.equal(potrebaMin({ ...v, t: 57, nahriata: true }), 0, 'z hranice ešte nevychladla');
    assert.equal(potrebaMin({ ...v, t: null, zostavaWh: 3000 }), 90);
    assert.equal(potrebaMin({ ...v, t: null, zostavaWh: -100 }), 0);
    assert.equal(sRezervou(60), 87);
    assert.equal(sRezervou(0), 0);
});

test('výber štvrťhodín: slnko zadarmo, inak najlacnejšia sieť; neskôr pri rovnakej cene; prvá len zvyškom', () => {
    const cena = pole(0.2);
    for (let q = 32; q < 40; q++) cena[q] = 0.3; // drahé pásmo 8:00 - 10:00
    for (let q = 52; q < 60; q++) cena[q] = 0.1; // lacné 13:00 - 15:00
    const free = pole(0);
    free[44] = 2.5; // 11:00 slnko
    free[45] = 2.5;
    const o = {
        nowMin: 7 * 60 + 50,
        terminMin: 960,
        potrebaMin: 60,
        vstupy: { d: 'x', free, cena },
        korekcia: 1,
        prikonKw: 2,
        rychlost: 8,
    };
    // Slnko 2,5 × 0,8 = 2 kW pokryje celý príkon -> dve štvrťhodiny zadarmo, potom dve lacné čo najbližšie termínu.
    assert.deepEqual(vyberStvrte(o), [44, 45, 58, 59]);
    // Korekcia 0 (zamračené) slnko teraz zruší, o 3 hodiny sa vytratí - 11:00 je už 3 h 10 min po teraz, ostáva.
    assert.deepEqual(vyberStvrte({ ...o, korekcia: 0 }), [44, 45, 58, 59]);
    assert.deepEqual(vyberStvrte({ ...o, nowMin: 10 * 60 + 50, korekcia: 0 }), [56, 57, 58, 59], 'slnko o 10 min zrušené');
    assert.deepEqual(vyberStvrte({ ...o, potrebaMin: 0 }), []);
    // Viac, než sa do termínu zmestí: všetky.
    assert.equal(vyberStvrte({ ...o, nowMin: 15 * 60 + 20, potrebaMin: 90 }).length, 3);
    // Rovnaká cena: čo najbližšie termínu (chladnutie). Prvá štvrťhodina sa ráta len zvyškom (15:10 -> 5 min).
    const rovna = { ...o, vstupy: { d: 'x', free: pole(0), cena: pole(0.2) }, nowMin: 15 * 60 + 10, potrebaMin: 30 };
    assert.deepEqual(vyberStvrte(rovna), [62, 63], 'chladnutie: čo najneskôr');
    assert.deepEqual(vyberStvrte({ ...rovna, potrebaMin: 45 }), [61, 62, 63]);
    assert.deepEqual(vyberStvrte({ ...rovna, potrebaMin: 50 }), [60, 61, 62, 63], 'z prvej len 5 minút');
});

const VODA = { t: 52, ciel: 60, rychlost: 8, nahriata: false, zostavaWh: 0, prikonW: 2000 };
const zaklad = {
    d: '2026-11-28',
    nowMin: 600,
    terminMin: 960,
    den: null,
    rucne: false,
    voda: VODA,
    vstupy: null,
    prebytokKw: 0,
    hreje: false,
    hrialDnes: false,
};

test('termín L1: do najneskoršej chvíle čaká, potom nasilu až do nahriatia', () => {
    const r = rozhodniTermin(zaklad);
    // 60 min × 1,2 + 15 = 87 min pred 16:00 = 14:33.
    assert.deepEqual([r.nasilu, r.najneskor, r.od, r.dohreje, r.oznam], [false, 873, 873, null, null]);
    assert.deepEqual(r.den, { d: '2026-11-28', nasilu: false, hotovo: false, oznam: false });
    const l = rozhodniTermin({ ...zaklad, nowMin: 873 });
    assert.deepEqual([l.nasilu, l.dohreje, l.den.nasilu], [true, 933, true]);
    // Nasilu drží aj v pásme hysterézy, až po cieľ.
    const d = rozhodniTermin({ ...zaklad, nowMin: 900, den: l.den, voda: { ...VODA, t: 57 } });
    assert.deepEqual([d.nasilu, d.dohreje], [true, 923]);
    const hotovo = rozhodniTermin({ ...zaklad, nowMin: 925, den: d.den, voda: { ...VODA, t: 60 } });
    assert.deepEqual([hotovo.nasilu, hotovo.den.nasilu, hotovo.najneskor], [false, false, null]);
    // Iný deň začína nanovo.
    assert.equal(rozhodniTermin({ ...zaklad, den: { ...l.den, d: '2026-11-27' } }).den.nasilu, false);
});

test('termín: voda dnes po ohreve nahriata - do polnoci nič zo siete, ani keď vychladne; bez ohrevu dnes sa nepamätá', () => {
    // Termostat vypol pod hranicou (relé zapnuté, bojler nehreje): nahriata.
    const vypol = rozhodniTermin({ ...zaklad, nowMin: 900, hrialDnes: true, voda: { ...VODA, t: 57, nahriata: true } });
    assert.deepEqual([vypol.nasilu, vypol.den.nahriata, vypol.najneskor], [false, true, null]);
    // Relé vypnuté, voda pod cieľom: predtým nasilu znova (každú minútu dokola), teraz nič - ani v termíne.
    const potom = rozhodniTermin({ ...zaklad, nowMin: 901, den: vypol.den, voda: { ...VODA, t: 57 } });
    assert.deepEqual([potom.nasilu, potom.najneskor, potom.dohreje], [false, null, null]);
    const vTermine = rozhodniTermin({ ...zaklad, nowMin: 960, den: potom.den, voda: { ...VODA, t: 40 } });
    assert.deepEqual([vTermine.nasilu, vTermine.nestihla, vTermine.oznam, vTermine.den.hotovo], [false, false, null, true]);
    // Nový deň začína nanovo.
    assert.equal(rozhodniTermin({ ...zaklad, d: '2026-11-29', nowMin: 900, den: vTermine.den, voda: { ...VODA, t: 40 } }).nasilu, true);
    // Nahriata bez dnešného ohrevu (z včerajška v pásme hranice) sa nepamätá: keď vychladne, termín ju dohreje.
    const zVcera = rozhodniTermin({ ...zaklad, nowMin: 900, voda: { ...VODA, t: 57, nahriata: true } });
    assert.equal(zVcera.den.nahriata, undefined);
    assert.equal(rozhodniTermin({ ...zaklad, nowMin: 901, den: zVcera.den, voda: { ...VODA, t: 40 } }).nasilu, true);
});

test('termín L3: zapne v najlacnejšej štvrťhodine podľa vstupov, inak čaká', () => {
    const free = pole(0);
    free[40] = 2.5;
    free[41] = 2.5;
    free[42] = 2.5;
    free[43] = 2.5;
    free[44] = 2.5;
    const vstupy = { d: '2026-11-28', free, cena: pole(0.2) };
    const r = rozhodniTermin({ ...zaklad, vstupy, prebytokKw: 2.5 });
    // 87 min: päť štvrťhodín slnka (75 min) a jedna sieťová čo najbližšie termínu.
    assert.deepEqual(r.stvrte, [40, 41, 42, 43, 44, 63]);
    assert.equal(r.nasilu, true, '10:00 je slnko a je v pláne');
    assert.equal(r.den.nasilu, false, 'štvrťhodina plánu nie je nasilu do nahriatia');
    const neskor = rozhodniTermin({ ...zaklad, nowMin: 540, vstupy, prebytokKw: 0 });
    assert.equal(neskor.nasilu, false, 'o 9:00 čaká na slnko o 10:00');
    assert.equal(neskor.od, 600);
});

test('termín: oznámenie, keď to nestihne (N2) a keď nestihla; ďalší deň a ručný režim', () => {
    const studena = { ...VODA, t: 30 };
    // 30 °C, 8 °C/h: 225 min, o 14:00 dohreje 17:45 - hreje nasilu, nestihne.
    const r = rozhodniTermin({ ...zaklad, nowMin: 840, voda: studena });
    assert.deepEqual([r.nasilu, r.oznam, r.dohreje, r.den.oznam], [true, 'nestihne', 1065, true]);
    const znova = rozhodniTermin({ ...zaklad, nowMin: 841, voda: studena, den: r.den });
    assert.equal(znova.oznam, null, 'najviac jedno za deň');
    // V termíne nahriata nie je: oznámi a dohrieva, aj keď predtým nehrial.
    const t = rozhodniTermin({ ...zaklad, nowMin: 960, voda: studena });
    assert.deepEqual([t.nasilu, t.nestihla, t.oznam, t.najneskor], [true, true, 'nestihla', null]);
    assert.deepEqual(t.den, { d: '2026-11-28', nasilu: true, hotovo: true, oznam: true });
    const dalej = rozhodniTermin({ ...zaklad, nowMin: 1000, voda: studena, den: t.den });
    assert.deepEqual([dalej.nasilu, dalej.oznam], [true, null]);
    // Po vyhodnotenom termíne a nahriatí už nič nové nezapne.
    const vecer = rozhodniTermin({ ...zaklad, nowMin: 1100, voda: studena, den: { ...t.den, nasilu: false } });
    assert.deepEqual([vecer.nasilu, vecer.nestihla, vecer.oznam], [false, false, null]);
    // V termíne nahriata: vyhodnotené, nič. Stupeň pod cieľom nestačí.
    const ok = rozhodniTermin({ ...zaklad, nowMin: 965, voda: { ...VODA, t: 60 } });
    assert.deepEqual([ok.nasilu, ok.den.hotovo, ok.oznam], [false, true, null]);
    assert.deepEqual([rozhodniTermin({ ...zaklad, nowMin: 965, voda: { ...VODA, t: 59 } }).nestihla], [true]);
    const rucne = rozhodniTermin({ ...zaklad, nowMin: 900, rucne: true, den: l1(zaklad) });
    assert.deepEqual([rucne.nasilu, rucne.den.nasilu, rucne.najneskor], [false, false, null]);
    // Hreje zo slnka a nestihne: aj tak oznámi, odhad je.
    const slnko = rozhodniTermin({
        ...zaklad,
        nowMin: 840,
        voda: { ...VODA, t: 44 },
        hreje: true,
        den: { d: '2026-11-28', nasilu: false, hotovo: false, oznam: true },
    });
    assert.deepEqual([slnko.nasilu, slnko.oznam, slnko.dohreje], [true, null, 960]);
});

/** Deň termínu, keď už bojler hreje nasilu. @param {typeof zaklad} z */
const l1 = (z) => rozhodniTermin({ ...z, nowMin: 900 }).den;

test('poslať vstupy: prvé, iný deň, iná cena či iný kľúč hneď; zmenený prebytok najskôr po posielanieMin, rovnaký nikdy', () => {
    const v = { d: '2026-11-28', free: pole(1), cena: pole(0.2) };
    assert.equal(poslatVstupy(null, v, 'k', t0), true);
    const pred = { ...v, kluc: 'k', at: t0 };
    assert.equal(poslatVstupy(pred, v, 'k', t0 + 60 * MIN), false, 'nezmenené');
    assert.equal(poslatVstupy(pred, { ...v, d: '2026-11-29' }, 'k', t0), true);
    assert.equal(poslatVstupy(pred, v, 'iny', t0), true, 'nová predpoveď či behy');
    assert.equal(poslatVstupy(pred, { ...v, cena: pole(0.3) }, 'k', t0), true);
    const ine = { ...v, free: pole(1.5) };
    assert.equal(poslatVstupy(pred, ine, 'k', t0 + (T.posielanieMin - 1) * MIN), false);
    assert.equal(poslatVstupy(pred, ine, 'k', t0 + T.posielanieMin * MIN), true);
});

test('nahriata pre termín: hranica, termostat vypol, bez teplomera termostat dnes už vypol', () => {
    const v = { naHranici: false, rele: false, hreje: false, t: 50, hotovoDnes: false };
    assert.equal(vodaNahriata(v), false);
    assert.equal(vodaNahriata({ ...v, naHranici: true }), true);
    assert.equal(vodaNahriata({ ...v, rele: true }), true, 'relé zapnuté, nehreje');
    assert.equal(vodaNahriata({ ...v, rele: true, hreje: true }), false);
    assert.equal(vodaNahriata({ ...v, t: null, hotovoDnes: true }), true);
    assert.equal(vodaNahriata({ ...v, hotovoDnes: true }), false, 's teplomerom rozhoduje teplota');
});

test('texty oznámení termínu: nestihne, nestihla, zásuvka mlčí; zapnutie kvôli termínu', () => {
    const info = {
        min: 960,
        objem: null,
        rychlost: 8,
        zdroj: /** @type {const} */ ('odhad'),
        najneskor: null,
        stvrte: [],
        od: null,
        dohreje: 1005,
        nasilu: true,
        nestihla: false,
        hotova: false,
    };
    const TZ = 'Europe/Bratislava';
    assert.deepEqual(terminText({ druh: 'nestihne', info, t: 47.4 }, TZ), {
        title: 'Voda nestihne 16:00',
        body: 'Má 47 °C, bojler hreje. Nahriata okolo 16:45.',
    });
    assert.deepEqual(terminText({ druh: 'nestihla', info: { ...info, dohreje: null }, t: null }, TZ), {
        title: 'Voda sa nestihla nahriať do 16:00',
        body: 'Bojler hreje.',
    });
    assert.deepEqual(terminText({ druh: 'ticho', info, t: 49, kontaktAt: Date.UTC(2026, 10, 28, 12, 52) }, TZ), {
        title: 'Voda sa nestihla nahriať do 16:00',
        body: 'Zásuvka bojlera sa neozýva od 13:52. Naposledy 49 °C.',
    });
    assert.equal(terminText({ druh: 'ticho', info, t: null }, TZ).body, 'Zásuvka bojlera sa neozýva.');
    assert.deepEqual(bojlerZmenaText({ zapol: true, dovod: 'termin', kw: 0.1, hranica: null, termin: 960 }), {
        title: 'Bojler sa zapol',
        body: 'Aby bola voda do 16:00 nahriata, hreje aj zo siete.',
    });
});
