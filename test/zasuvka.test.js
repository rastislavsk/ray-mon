// Spotrebič na zásuvke Shelly (docs/navrhy/pracka-zasuvka.html): rozoznanie behu z minútových hlásení a skript zásuvky.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { WORKER_SPOTREBIC_URL, ZASUVKA } from '../shared/config.js';
import { skriptZasuvky } from '../shared/zasuvka-skript.js';
import {
    hlasenieZ,
    infoZasuviek,
    koniecNevedno,
    krokZasuvky,
    meria,
    minEnergia,
    prijmiZasuvku,
    prikonZasuviekKw,
    sBeziacimiZasuvkami,
    typickaDlzka,
    najkratsiBeh,
    vecZasuvky,
    zasuvkyZ,
} from '../shared/zasuvka.js';

const TZ = 'Europe/Bratislava';
const MIN = 60 * 1000;
/** 26. 11. 2026 10:00 miestneho času. */
const T0 = Date.parse('2026-11-26T09:00:00Z');
const ID = 'shellyplugmg3-abc123';

/**
 * Pustí hlásenia (príkon W po minútach od T0, energia rastie s príkonom) a vráti posledný stav a všetky výsledky.
 * @param {number[]} watty @param {import('../shared/zasuvka.js').StavZasuvky | null} [zaciatok] @param {string} [vec]
 * @param {number | null} [slnkoKw] diel slnka spotrebiča pri každom hlásení
 */
function pust(watty, zaciatok = null, vec = 'pracka', slnkoKw = /** @type {number | null} */ (null)) {
    let stav = zaciatok;
    let e = 1000;
    /** @type {import('../shared/zasuvka.js').KrokZasuvky[]} */ const kroky = [];
    watty.forEach((w, i) => {
        e += w / 60;
        const r = krokZasuvky(vec, stav, { id: ID, at: T0 + i * MIN, w, e }, TZ, slnkoKw);
        kroky.push(r);
        stav = r.stav;
    });
    return { stav, kroky, posledny: kroky[kroky.length - 1] };
}

test('hlasenieZ: zariadenie, príkon a energia, inak null', () => {
    assert.deepEqual(hlasenieZ({ id: ID, w: 2100.5, e: 5 }, T0), { id: ID, at: T0, w: 2100.5, e: 5 });
    assert.deepEqual(hlasenieZ({ id: ID, w: -3, e: -1 }, T0), { id: ID, at: T0, w: 0, e: 0 });
    assert.equal(hlasenieZ({ id: 'zle id!', w: 1, e: 1 }, T0), null);
    assert.equal(hlasenieZ({ id: ID, w: '1', e: 1 }, T0), null);
    assert.equal(hlasenieZ({ id: ID, w: 1, e: Infinity }, T0), null);
    assert.equal(vecZasuvky('pracka'), true);
    assert.equal(vecZasuvky('bojler'), false);
});

test('krokZasuvky: beh začne po ZASUVKA.potvrdenie hláseniach nad prahom, od prvého z nich, ukáže sa po minEnergia', () => {
    assert.equal(minEnergia('pracka'), 100);
    assert.equal(minEnergia('umyvacka'), 110);
    const { kroky, stav } = pust([2, 2, 2000, 2000, 2000, 2000]);
    assert.equal(kroky[2].zapis, null, 'jedno hlásenie nad prahom ešte nie je beh');
    // Beh trvá, ale 2 × 33 Wh je pod minEnergia: appka o ňom ešte nevie.
    assert.ok(kroky[3].stav.beh);
    assert.equal(kroky[3].zapis, null);
    assert.equal(infoZasuviek({ pracka: /** @type {any} */ (kroky[3].stav) }, '2026-11-26').pracka.bezi, false);
    // Od 100 Wh: začal o 10:02, koniec podľa programu práčky (120 min).
    assert.equal(kroky[4].zapis, null);
    assert.deepEqual(kroky[5].zapis, { id: 'pracka', d: '2026-11-26', m: 10 * 60 + 2, k: 12 * 60 + 2 });
    assert.equal(stav?.beh?.at, T0 + 2 * MIN);
    // Bežiaci beh so zmeranou energiou od začiatku, dnešné skončené behy zatiaľ žiadne.
    const info = infoZasuviek({ pracka: /** @type {any} */ (stav) }, '2026-11-26');
    // Bez rozdelenia slnka je celá energia zo siete, po štvrťhodinách od začiatku behu.
    assert.deepEqual(
        { ...info.pracka, wh: undefined },
        { at: T0 + 5 * MIN, w: 2000, bezi: true, wh: undefined, od: T0 + 2 * MIN, q: [[133.3, 133.3]], dnes: [] },
    );
    assert.equal(info.pracka.wh, Math.round((stav?.e ?? 0) - (stav?.beh?.e0 ?? 0)));
    // Jedno hlásenie nad prahom a potom pod ním nič nezačne.
    assert.equal(pust([2000, 3, 2000, 3]).stav?.beh, null);
});

test('krokZasuvky: energia behu po štvrťhodinách, zo slnka najviac diel spotrebiča; skončený beh ich nesie appke', () => {
    // Práčka 2 kW od 10:02, slnko pre ňu 1,5 kW: zo siete 0,5 kW. 10:15 je nová štvrťhodina.
    const watty = [2, 2, ...Array(20).fill(2000), ...Array(ZASUVKA.dlhaPauzaMin + 1).fill(0)];
    const { kroky, stav } = pust(watty, null, 'pracka', 1.5);
    const bezi = kroky[21].stav.beh;
    assert.equal(bezi?.q?.length, 2, 'dve štvrťhodiny: 10:00 a 10:15');
    const [wh, siet] = (bezi?.q ?? []).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
    assert.ok(Math.abs(wh - 20 * (2000 / 60)) < 1, 'celá energia behu (desatiny Wh sa zaokrúhľujú)');
    assert.ok(Math.abs(siet - 20 * (500 / 60)) < 1, 'zo siete len príkon nad slnkom');
    const hotovy = stav?.behy[stav.behy.length - 1];
    assert.equal(hotovy?.od, T0 + 2 * MIN);
    const info = infoZasuviek({ pracka: /** @type {any} */ (stav) }, '2026-11-26').pracka;
    assert.deepEqual(info.dnes?.[0].q, hotovy?.q);
    assert.deepEqual(zasuvkyZ({ pracka: info }).pracka.dnes?.[0].q, hotovy?.q, 'appka ich prečíta');
    assert.deepEqual(zasuvkyZ({ pracka: { ...info, od: T0, q: [[1, -1]] } }).pracka.q, undefined, 'záporné nie');
    // Beh spred 9. 12. 2026 bez štvrťhodín ich nedostane ani potom.
    const stary = /** @type {any} */ ({ ...kroky[10].stav, beh: { ...kroky[10].stav.beh, q: undefined } });
    const dalej = krokZasuvky('pracka', stary, { id: ID, at: T0 + 11 * MIN, w: 2000, e: stary.e + 33 }, TZ, 1.5);
    assert.equal(dalej.stav.beh?.q, undefined);
});

test('krokZasuvky (K2): krátka pauza na začiatku programu beh neskončí, krátka pauza po typickej dĺžke áno', () => {
    // 20 min pranie, 10 min pauza (namáčanie), pranie ďalej: jeden beh.
    const pauza = pust([...Array(20).fill(500), ...Array(10).fill(3), ...Array(5).fill(500)]);
    assert.ok(pauza.stav?.beh, 'beh trvá');
    assert.equal(pauza.kroky.filter((k) => k.skoncil).length, 0);
    // Sušička 90 min (aspoň 0,7 programu), potom ticho s elektronikou (8 W): skončí po ZASUVKA.pauzaMin minútach, koniec je
    // prvá chvíľa pod prahom.
    const hotovo = pust([...Array(90).fill(500), ...Array(ZASUVKA.pauzaMin + 1).fill(8)], null, 'susicka');
    const k = hotovo.kroky.findIndex((x) => x.skoncil);
    assert.equal(k, 90 + ZASUVKA.pauzaMin);
    assert.deepEqual(hotovo.kroky[k].zapis, { id: 'susicka', d: '2026-11-26', m: 600, k: 690 });
    assert.equal(hotovo.kroky[k].skoncil?.min, 90);
    assert.ok(Math.abs((hotovo.kroky[k].skoncil?.wh ?? 0) - 750) <= 9, 'energia behu z počítadla');
    assert.deepEqual(hotovo.stav?.behy, [hotovo.kroky[k].skoncil]);
    assert.equal(hotovo.stav?.beh, null);
});

test('krokZasuvky (K2): dlhá pauza skončí beh vždy, krátky beh sa zmaže', () => {
    const dlha = pust([...Array(20).fill(500), ...Array(ZASUVKA.dlhaPauzaMin + 1).fill(8)]);
    const k = dlha.kroky.find((x) => x.skoncil);
    assert.equal(k?.skoncil?.min, 20);
    // 3 minúty nad prahom s veľkým príkonom - zapísaný beh po konci zmizne (kratší než ZASUVKA.minBehMin).
    const kratky = pust([3000, 3000, 3000, ...Array(ZASUVKA.dlhaPauzaMin + 1).fill(0)]);
    assert.ok(kratky.kroky[2].zapis, 'po 100 Wh zapísaný');
    const z = kratky.kroky.find((x) => x.zrus);
    assert.deepEqual(z?.zrus, { id: 'pracka', d: '2026-11-26', m: 600, k: 603 });
    assert.equal(z?.skoncil, null);
    assert.deepEqual(z?.falosny?.min, 3);
    assert.deepEqual(kratky.stav?.behy, []);
    // Beh spred 3. 12. 2026 (bez `ok`) platí ako potvrdený: s malou energiou sa zo spoločných behov zmaže.
    const zac = /** @type {any} */ (pust([100, 100]).stav);
    let st = { ...zac, beh: { ...zac.beh, ok: undefined } };
    /** @type {any} */ let z2 = null;
    for (let i = 2; i < 2 + ZASUVKA.dlhaPauzaMin + 2 && !z2; i++) {
        const r = krokZasuvky('pracka', st, { id: ID, at: T0 + i * MIN, w: 0, e: zac.e }, TZ);
        st = r.stav;
        if (r.falosny) z2 = r;
    }
    assert.deepEqual(z2?.zrus, { id: 'pracka', d: '2026-11-26', m: 600, k: 602 });
});

test('krokZasuvky: falošný beh umývačky (3. 12. 2026) sa nikdy neukáže, jeden skok pauzu nepreruší', () => {
    // Zo zberu priebehov (zp:umyvacka:2026-12-03T07:59): 2 min 866 W, potom 2,3 W so skokmi 84 W v 14. a 26. minúte.
    const w = Array(58).fill(2.3);
    w[0] = 866;
    w[1] = 865.5;
    w[14] = 84;
    w[26] = 84;
    const { kroky, stav } = pust(w, null, 'umyvacka');
    assert.ok(
        kroky.every((k) => !k.zapis && !k.zrus && !k.skoncil),
        'appka o behu nevedela',
    );
    // Skoky čerpadla pauzu neprerušili: koniec po ZASUVKA.dlhaPauzaMin od 2. minúty (predtým až v 57.).
    const f = kroky.findIndex((k) => k.falosny);
    assert.equal(f, 2 + ZASUVKA.dlhaPauzaMin);
    assert.equal(kroky[f].falosny?.min, 2);
    assert.ok((kroky[f].falosny?.wh ?? 0) < minEnergia('umyvacka'));
    assert.equal(stav?.beh, null);
    assert.deepEqual(stav?.behy, []);
    // Dve hlásenia nad prahom za sebou pauzu prerušia: beh pokračuje.
    const dve = pust([...Array(20).fill(500), 3, 3, 84, 84, ...Array(10).fill(3)]);
    assert.equal(dve.stav?.beh?.nad, T0 + 23 * MIN);
    assert.equal(dve.stav?.beh?.pod, T0 + 24 * MIN);
});

test('krokZasuvky: bežiaci beh dlhší než typický sa predlžuje, typická dĺžka z behov zásuvky', () => {
    const behy = [
        { min: 40, wh: 300 },
        { min: 50, wh: 400 },
        { min: 60, wh: 500 },
    ];
    assert.equal(typickaDlzka('pracka', behy.slice(0, 2)), 120, 'pod ZASUVKA.typMinBehov program z MOZEM_ITEMS');
    assert.equal(typickaDlzka('pracka', behy), 50);
    assert.equal(typickaDlzka('susicka', [...behy, { min: 70, wh: 1 }]), 55);
    const zac = { id: ID, at: T0 - MIN, w: 0, e: 1000, nad: 0, od: null, e0: 1000, beh: null, behy };
    const r = pust(Array(70).fill(500), zac);
    // Začal o 10:00, typicky 50 min - po 69 minútach koniec o minútu po teraz.
    assert.deepEqual(r.posledny.zapis, { id: 'pracka', d: '2026-11-26', m: 600, k: 670 });
    // Po 0,7 najkratšieho behu (0,7 × 40 = 28 min) stačí krátka pauza.
    const k = pust([...Array(40).fill(500), ...Array(ZASUVKA.pauzaMin + 1).fill(8)], zac, 'susicka');
    assert.equal(k.kroky.find((x) => x.skoncil)?.skoncil?.min, 40);
});

test('najkratsiBeh (2a): najkratší z behov aspoň ZASUVKA.najkratsiOdMin minút, inak program', () => {
    const behy = [88, 10, 28, 74].map((min) => ({ min, wh: 1 }));
    assert.equal(najkratsiBeh('pracka', behy), 28, 'kúsok 10 min sa nepočíta');
    assert.equal(najkratsiBeh('pracka', behy.slice(0, 3)), 120, 'dva behy nad hranicou nestačia, program z MOZEM_ITEMS');
});

test('krokZasuvky (2a + 4): krátke pranie zo 6. 12. 2026 skončí hneď po vypnutí, pauza v 11. minúte ho nerozdelí', () => {
    // Priebeh zo zberu zp: 6. 12. 2026 08:45 (zjednodušený): 11 min pranie, 7 min pauza 8,5 W so skokom 30 W, pranie do
    // 31. minúty, potom elektronika 8 W dve minúty a pohotovosť 1,6 W. Predtým čakal ZASUVKA.dlhaPauzaMin.
    const behy = [88, 28, 88, 74].map((min) => ({ min, wh: 600 }));
    const zac = { id: ID, at: T0 - MIN, w: 0, e: 1000, nad: 0, od: null, e0: 1000, beh: null, behy };
    const priebeh = [...Array(11).fill(500), 8.5, 8.5, 30, 8.5, 8.5, 8.5, 8.5, ...Array(13).fill(500), 8, 8, 1.6, 1.6];
    const r = pust(priebeh, zac);
    const konce = r.kroky.filter((x) => x.skoncil);
    assert.equal(konce.length, 1, 'jeden beh');
    assert.equal(r.kroky.indexOf(konce[0]), 33, 'koniec pri prvom hlásení pod ZASUVKA.koniecW');
    assert.equal(konce[0].skoncil?.min, 31);
    // Umývačka ZASUVKA.koniecW nemá (po konci drží 5 W): krátky program skončí po ZASUVKA.pauzaMin, lebo 0,7 × 46 < 47.
    const umyvacka = [102, 47, 46].map((min) => ({ min, wh: 600 }));
    const u = pust([...Array(47).fill(800), ...Array(ZASUVKA.pauzaMin + 1).fill(5)], { ...zac, behy: umyvacka }, 'umyvacka');
    assert.equal(
        u.kroky.findIndex((x) => x.skoncil),
        47 + ZASUVKA.pauzaMin,
    );
});

test('krokZasuvky: práčku krátka pauza neskončí (ZASUVKA.poVypnuti), až vypnutie alebo dlhá pauza', () => {
    // Pranie zo 7. 12. 2026 13:10 (zjednodušené): 32 min ohrev, 17 min pauza 8,4 W, pranie do 60. minúty, ďalších 7 min 8,2 W
    // s jedným skokom, pranie do 77. minúty a vypnutie. Najkratší beh 25 min by ho skončil už v 37. minúte.
    const behy = [94, 25, 31].map((min) => ({ min, wh: 600 }));
    const zac = { id: ID, at: T0 - MIN, w: 0, e: 1000, nad: 0, od: null, e0: 1000, beh: null, behy };
    const pranie = [...Array(32).fill(2090), ...Array(17).fill(8.4), ...Array(11).fill(40)];
    const r = pust([...pranie, 8.2, 8.2, 8.2, 8.2, 8.2, 28.5, 7.9, ...Array(10).fill(68), 7.9, 7.1, 1.3, 1.4], zac);
    const konce = r.kroky.flatMap((x, i) => (x.skoncil ? [{ i, min: x.skoncil.min }] : []));
    assert.deepEqual(konce, [{ i: 79, min: 77 }], 'jeden beh');
    // Práčka, ktorá po konci ostane zapnutá, skončí po ZASUVKA.dlhaPauzaMin.
    const zapnuta = pust([...Array(40).fill(500), ...Array(ZASUVKA.dlhaPauzaMin + 1).fill(8)], zac);
    assert.equal(
        zapnuta.kroky.findIndex((x) => x.skoncil),
        40 + ZASUVKA.dlhaPauzaMin,
    );
});

test('krokZasuvky: medzera v hláseniach uzavrie beh poslednou chvíľou s príkonom', () => {
    const { stav } = pust(Array(30).fill(500));
    const e = /** @type {any} */ (stav).e;
    const r = krokZasuvky('pracka', stav, { id: ID, at: T0 + (29 + ZASUVKA.tichoMin + 1) * MIN, w: 0, e }, TZ);
    assert.deepEqual(r.zapis, { id: 'pracka', d: '2026-11-26', m: 600, k: 629 });
    assert.equal(r.skoncil?.min, 29);
    assert.equal(r.stav.beh, null);
    // Bez behu medzera len vynuluje počítanie nad prahom.
    const nad = krokZasuvky('pracka', null, { id: ID, at: T0, w: 500, e: 1 }, TZ).stav;
    const po = krokZasuvky('pracka', nad, { id: ID, at: T0 + (ZASUVKA.tichoMin + 1) * MIN, w: 500, e: 2 }, TZ);
    assert.equal(po.stav.beh, null);
    assert.equal(po.stav.nad, 1);
});

test('sBeziacimiZasuvkami: beh dlhší než typický ostane bežať aj o minútu po hlásení (9. 12. 2026)', () => {
    const dlhy = pust(Array(130).fill(900), null, 'susicka');
    const zapis = /** @type {import('../shared/bezi.js').Zapis} */ (dlhy.posledny.zapis);
    const at = T0 + 129 * MIN;
    const nowMin = 10 * 60 + 130;
    assert.equal(nowMin < zapis.k, false, 'bez úpravy by telefón o minútu neskôr beh skončil');
    const info = infoZasuviek({ susicka: /** @type {any} */ (dlhy.stav) }, zapis.d);
    const [z] = sBeziacimiZasuvkami([zapis], info, zapis.d, TZ);
    assert.equal(z.k, 10 * 60 + 129 + ZASUVKA.ozyvaMin);
    assert.ok(nowMin < z.k);
    assert.equal(info.susicka.at, at);
    // Skončený beh, iný deň a starší beh toho istého spotrebiča ostanú.
    const skoncena = { susicka: { ...info.susicka, bezi: false } };
    assert.deepEqual(sBeziacimiZasuvkami([zapis], skoncena, zapis.d, TZ), [zapis]);
    assert.deepEqual(sBeziacimiZasuvkami([zapis], info, '2026-11-27', TZ), [zapis]);
    const starsi = { ...zapis, m: 300, k: 390 };
    assert.deepEqual(sBeziacimiZasuvkami([starsi, zapis], info, zapis.d, TZ)[0], starsi);
    assert.deepEqual(sBeziacimiZasuvkami([zapis], {}, zapis.d, TZ), [zapis]);
    // Koniec nevedno pri predĺženom behu, pri odhade podľa typickej dĺžky ďaleko za hlásením nie.
    assert.equal(koniecNevedno(info.susicka, z.k, TZ), true);
    assert.equal(koniecNevedno(info.susicka, z.k + 1, TZ), false);
    assert.equal(koniecNevedno(skoncena.susicka, z.k, TZ), false);
    assert.equal(koniecNevedno(null, z.k, TZ), false);
});

test('prijmiZasuvku, meria, prikonZasuviekKw, zasuvkyZ', () => {
    const s = /** @type {any} */ ({ id: ID, at: T0, w: 2000 });
    assert.equal(prijmiZasuvku(null, { id: 'ine', at: T0, w: 0, e: 0 }), true);
    assert.equal(prijmiZasuvku(s, { id: ID, at: T0 + MIN, w: 0, e: 0 }), true);
    assert.equal(prijmiZasuvku(s, { id: 'ine', at: T0 + MIN, w: 0, e: 0 }), false, 'iná zásuvka, kým sa prvá ozýva');
    assert.equal(prijmiZasuvku(s, { id: 'ine', at: T0 + (ZASUVKA.tichoMin + 1) * MIN, w: 0, e: 0 }), true);
    const info = { pracka: { at: T0, w: 2000, bezi: true } };
    assert.equal(meria(info, 'pracka', T0 + ZASUVKA.ozyvaMin * MIN), true);
    assert.equal(meria(info, 'pracka', T0 + (ZASUVKA.ozyvaMin + 1) * MIN), false);
    assert.equal(meria(info, 'susicka', T0), false);
    assert.equal(meria(undefined, 'pracka', T0), false);
    assert.equal(prikonZasuviekKw({ pracka: s, susicka: { ...s, at: T0 - 60 * MIN } }, T0), 2);
    assert.equal(prikonZasuviekKw(undefined, T0), 0);
    assert.deepEqual(zasuvkyZ({ pracka: { at: T0, w: 5, bezi: 1 }, bojler: { at: T0, w: 1 }, susicka: { at: 'x', w: 1 } }), {
        pracka: { at: T0, w: 5, bezi: false },
    });
    assert.deepEqual(zasuvkyZ(null), {});
});

test('skriptZasuvky: každú minútu pošle príkon a energiu, relé neprepína; zlý vstup null', () => {
    const PECAT = 'v1.abc_DEF-123.xyz';
    const kod = /** @type {string} */ (skriptZasuvky({ url: WORKER_SPOTREBIC_URL, pecat: PECAT, vec: 'pracka' }));
    assert.match(kod, /^\/\/ Práčka na zásuvke/);
    assert.doesNotMatch(kod, /=>|Switch\.Set/);
    const z = { apower: 2100.4, aenergy: { total: 5000.5 } };
    /** @type {any[]} */ const dopyty = [];
    /** @type {Array<() => void>} */ const casovace = [];
    const Shelly = {
        getDeviceInfo: () => ({ id: ID }),
        getComponentStatus: () => ({ ...z }),
        call: (/** @type {string} */ m, /** @type {any} */ p, /** @type {any} */ cb) => {
            assert.equal(m, 'HTTP.POST');
            assert.ok(p.body.length > 0);
            dopyty.push({ url: p.url, telo: JSON.parse(p.body) });
            cb({ code: 200, body: '{"ok":true}' }, 0, '');
        },
    };
    vm.runInNewContext(kod, {
        Shelly,
        Timer: { set: (/** @type {number} */ _ms, /** @type {boolean} */ _o, /** @type {() => void} */ f) => casovace.push(f) },
        JSON,
    });
    assert.deepEqual(dopyty, [{ url: WORKER_SPOTREBIC_URL, telo: { pecat: PECAT, id: ID, vec: 'pracka', w: 2100.4, e: 5000.5 } }]);
    z.apower = 3;
    casovace.forEach((f) => f());
    assert.equal(dopyty[1].telo.w, 3);
    assert.equal(skriptZasuvky({ url: WORKER_SPOTREBIC_URL, pecat: "x'y", vec: 'pracka' }), null);
    assert.equal(skriptZasuvky({ url: 'http://x', pecat: PECAT, vec: 'pracka' }), null);
    assert.equal(skriptZasuvky({ url: WORKER_SPOTREBIC_URL, pecat: PECAT, vec: 'bojler' }), null);
});
