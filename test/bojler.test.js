// Bojler na prebytky: rozhodovanie s hysterézou a záznam dňa (shared/bojler.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    bojlerInfoZ,
    bojlerStav,
    PAMAT_ZACIATOK,
    prahyZ,
    prebytokBezBojlera,
    meranieZaostava,
    prebytokPriMerani,
    rozhodni,
    suctyDna,
    zariadenieBojlera,
    zaznamenaj,
    zmenaOhrevu,
    zmenaPrikonu,
} from '../shared/bojler.js';
import { BOJLER } from '../shared/config.js';
import { bojlerZmenaText } from '../shared/messages-oznamenia.js';

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 10, 15, 9, 0); // 10:00 SEČ
const PRAHY = { zapKw: 2.3, vypKw: 2.0 };

/**
 * Pustí rozhodovanie cez merania po 5 minútach (zásuvka sa pýta každú minútu) a vráti, kedy bolo
 * relé zapnuté. Relé poslúchne rozhodnutie hneď, príkon zapnutého bojlera je 2200 W.
 * @param {number[]} exportKw dodávka do siete bez bojlera v jednotlivých meraniach
 */
function simuluj(exportKw) {
    let pamat = PAMAT_ZACIATOK;
    let rele = false;
    /** @type {boolean[]} */ const stav = [];
    exportKw.forEach((bez, i) => {
        for (let m = 0; m < 5; m++) {
            const now = T0 + (i * 5 + m) * MIN;
            const w = rele ? 2200 : 0;
            const r = rozhodni(pamat, { rele, w, sietKw: bez - w / 1000, meranieAt: T0 + i * 5 * MIN, now, prahy: PRAHY });
            pamat = r.pamat;
            rele = r.zapni;
        }
        stav.push(rele);
    });
    return stav;
}

test('prebytok bez bojlera: dodávka do siete a k nej príkon zapnutého bojlera', () => {
    assert.equal(prebytokBezBojlera(0.1, true, 2200), 2.3);
    assert.equal(prebytokBezBojlera(-1.4, false, 2200), -1.4, 'vypnuté relé nič neberie');
    assert.equal(prebytokBezBojlera(1, true, -5), 1);
});

test('prebytok pri meraní: meranie spred zapnutia či vypnutia ráta s príkonom bojlera spred zmeny (14. 12. 2026)', () => {
    const M = 60000;
    /** @param {number} min @param {boolean} rele @param {number} w @returns {import('../shared/bojler.js').BojlerInfo} */
    const b = (min, rele, w) => ({
        kontaktAt: min * M,
        rele,
        w,
        prebytokKw: null,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
        rucne: false,
    });
    // 10:30:41 rozhodol zapnúť, 10:31:42 zásuvka hreje 2251 W; meranie siete je z 10:28:43, keď bojler nehrial.
    const zapol = zmenaPrikonu(b(630, false, 0), true, 2251);
    assert.deepEqual(zapol, { at: 630 * M, w: 0, kw: null });
    assert.equal(prebytokPriMerani(-0.537, 628 * M, true, 2251, zapol), -0.537, 'nie 1,7 kW');
    // Meranie v tom istom hlásení, po ktorom zásuvka prepla, je ešte bez bojlera.
    assert.equal(prebytokPriMerani(-0.537, 630 * M, true, 2251, zapol), -0.537);
    // Nové meranie po zapnutí už bojler má.
    assert.equal(prebytokPriMerani(-2.59, 639 * M, true, 2257, zapol), -0.333);
    // Ďalšie hlásenie bez zmeny zmenu drží.
    assert.equal(zmenaPrikonu({ ...b(631, true, 2251), zmenaPrikonu: zapol }, true, 2239), zapol);
    // Vypnutie: meranie spred neho bojler ešte mal - jeho príkon sa pripočíta, nie nula.
    const vypol = zmenaPrikonu(b(649, true, 2262.8), false, 0);
    assert.deepEqual(vypol, { at: 649 * M, w: 2262.8, kw: null });
    assert.equal(prebytokPriMerani(-2.011, 649 * M, false, 0, vypol), 0.252);
    assert.equal(prebytokPriMerani(0.669, 651 * M, false, 0, vypol), 0.669);
    // Termostat vypol pri zapnutom relé: zmena aj bez prepnutia relé.
    assert.deepEqual(zmenaPrikonu(b(700, true, 2200), true, 3), { at: 700 * M, w: 2200, kw: null });
    // Bez predošlého hlásenia či bez zmeny ako predtým.
    assert.equal(zmenaPrikonu(null, true, 2200), undefined);
    assert.equal(prebytokPriMerani(0.1, 5, true, 2200, undefined), 2.3);
});

test('meranie stiahnuté tesne po zmene ohrevu ju ešte nemá - platí prebytok spred nej', () => {
    const M = 60 * 1000;
    // 15. 12. 2026 po západe slnka: zapol o 15:45:37, meranie z 15:49:37 bojler ešte nemalo, to z 15:55:37 áno.
    const zapol = { at: 945 * M, w: 0, kw: -1.276 };
    assert.equal(prebytokPriMerani(-1.276, 944 * M, true, 2178.3, zapol), -1.276);
    assert.equal(prebytokPriMerani(-1.366, 949 * M, true, 2173.7, zapol), -1.276, 'nie +0,808 kW');
    assert.equal(prebytokPriMerani(-3.535, 955 * M, true, 2166.2, zapol), -1.369);
    // Vypnutie o 14:17:37: meranie o 2 minúty bojler ešte malo.
    const vypol = { at: 857 * M, w: 2277.1, kw: -1.079 };
    assert.equal(prebytokPriMerani(-3.35, 859 * M, false, 0, vypol), -1.079, 'nie -3,35 kW');
    assert.equal(prebytokPriMerani(-1.043, 865 * M, false, 0, vypol), -1.043);
    // Zapnutie zo slnka býva hneď po meraní: ďalšie príde o 5 minút a platí, na oblak sa nečaká dlhšie.
    assert.equal(meranieZaostava(950 * M, zapol), false);
    assert.equal(meranieZaostava(945 * M, zapol), false, 'meranie spred zmeny');
    assert.equal(meranieZaostava(949 * M, undefined), false);
    // Druhá zmena krátko po prvej drží ďalej prebytok, ktorý platil pred prvou.
    const druha = zmenaPrikonu(
        { kontaktAt: 949 * M, rele: true, w: 2170, prebytokKw: -1.276, prahy: { zapKw: 2.3, vypKw: 2 }, den: null, rucne: false },
        false,
        0,
    );
    assert.equal(prebytokPriMerani(-1.366, 949 * M, false, 0, druha), -1.276, 'nie 0,804 kW');
});

test('prahy zo skriptu: v rozsahu a s medzerou, inak predvolené', () => {
    const pred = { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw };
    assert.deepEqual(prahyZ({ zapKw: 2.5, vypKw: 2.3 }), { zapKw: 2.5, vypKw: 2.3 });
    assert.deepEqual(prahyZ({ zapKw: 2.3, vypKw: 2.2 }), pred, 'medzera menšia než 0,2');
    assert.deepEqual(prahyZ({ zapKw: 9, vypKw: 2 }), pred);
    assert.deepEqual(prahyZ(null), pred);
    assert.deepEqual(prahyZ({ zapKw: '2', vypKw: 1 }), pred);
});

test('zapne po dvoch meraniach nad 2,3 kW, vypne po dvoch pod 2,0 kW (bez bojlera)', () => {
    // 2,4 kW dvakrát: zapne v druhom meraní. Potom 2,1 kW drží, 1,9 vypne v druhom meraní pod prahom.
    assert.deepEqual(simuluj([1, 2.4, 2.4, 2.1, 2.1, 1.9, 1.9, 1.9]), [false, false, true, true, true, true, false, false]);
    // Jedno meranie nad prahom nestačí.
    assert.deepEqual(simuluj([2.5, 1, 2.5, 1]), [false, false, false, false]);
});

test('beží aspoň 15 minút a po vypnutí čaká aspoň 10 minút', () => {
    // Hneď po zapnutí prebytok spadne: dve merania pod prahom (10 min) nestačia, vypne až po 15 min.
    const r = simuluj([2.5, 2.5, 0, 0, 0]);
    assert.deepEqual(r, [false, true, true, true, false]);
    // Pauza: vypnuté o 10:25 (koniec 5. merania), ďalšie zapnutie najskôr o 10:35.
    let pamat = { ...PAMAT_ZACIATOK, rele: false, zmenaAt: T0, nad: 1, meranieAt: T0 };
    const zap = (/** @type {number} */ now, /** @type {number} */ meranieAt) =>
        rozhodni(pamat, { rele: false, w: 0, sietKw: 3, meranieAt, now, prahy: PRAHY });
    const skoro = zap(T0 + 5 * MIN, T0 + 5 * MIN);
    assert.equal(skoro.zapni, false, 'dve merania, ale len 5 min od vypnutia');
    pamat = skoro.pamat;
    assert.equal(zap(T0 + 10 * MIN, T0 + 5 * MIN).zapni, true, 'to isté meranie, už 10 min');
});

test('bez elektromera, so starým meraním či po ručnom prepnutí', () => {
    const v = { rele: true, w: 2200, sietKw: 1, meranieAt: T0, now: T0, prahy: PRAHY };
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, sietKw: null }).zapni, false);
    const stare = rozhodni(PAMAT_ZACIATOK, { ...v, now: T0 + 16 * MIN });
    assert.deepEqual([stare.zapni, stare.prebytokKw], [false, null]);
    // Ručne zapnuté relé: čas zmeny je teraz, takže beží aspoň 15 minút aj pri slabom prebytku.
    let pamat = PAMAT_ZACIATOK;
    for (let i = 0; i < 3; i++) {
        const r = rozhodni(pamat, { ...v, sietKw: -2, meranieAt: T0 + i * 5 * MIN, now: T0 + i * 5 * MIN });
        pamat = r.pamat;
        assert.equal(r.zapni, true, `meranie ${i}`);
    }
    assert.equal(rozhodni(pamat, { ...v, sietKw: -2, meranieAt: T0 + 15 * MIN, now: T0 + 15 * MIN }).zapni, false);
    // To isté meranie znova nezvýši počítadlo.
    const a = rozhodni(PAMAT_ZACIATOK, { ...v, rele: false, w: 0, sietKw: 3 });
    const b = rozhodni(a.pamat, { ...v, rele: false, w: 0, sietKw: 3, now: T0 + MIN });
    assert.deepEqual([a.pamat.nad, b.pamat.nad], [1, 1]);
});

test('ručný režim: relé ostane, ako je - pri slabom aj silnom prebytku a so starým meraním', () => {
    const v = { rele: true, w: 2200, sietKw: -2, meranieAt: T0, now: T0, prahy: PRAHY, rucne: true };
    let pamat = PAMAT_ZACIATOK;
    for (let i = 0; i < 6; i++) {
        const r = rozhodni(pamat, { ...v, meranieAt: T0 + i * 5 * MIN, now: T0 + i * 5 * MIN });
        pamat = r.pamat;
        assert.equal(r.zapni, true, `zapnutý ručne, meranie ${i}`);
    }
    assert.equal(pamat.pod, 6, 'počítanie beží ďalej');
    // Po návrate k riadeniu appka vypne hneď - prebytok bol dlho pod prahom a beh trval dosť.
    assert.equal(rozhodni(pamat, { ...v, rucne: false, meranieAt: T0 + 30 * MIN, now: T0 + 30 * MIN }).zapni, false);
    const vyp = rozhodni(PAMAT_ZACIATOK, { ...v, rele: false, w: 0, sietKw: 5 });
    assert.equal(vyp.zapni, false, 'vypnutý ručne ostane vypnutý aj pri prebytku');
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, now: T0 + 30 * MIN }).zapni, true, 'staré meranie ho v ručnom režime nevypne');
});

test('záznam dňa: behy, energia z počítadla, podiel zo siete, nahriata voda a nový deň', () => {
    const tz = 'Europe/Bratislava';
    const v = (/** @type {number} */ min, /** @type {object} */ o) => ({
        now: new Date(T0 + min * MIN),
        tz,
        rele: true,
        w: 2200,
        energiaWh: 1000,
        slnkoKw: 2.2,
        ...o,
    });
    let den = zaznamenaj(null, v(0, { rele: false, w: 0 }));
    assert.deepEqual(den.behy, []);
    den = zaznamenaj(den, v(1, {}));
    assert.equal(den.behy.length, 1);
    assert.equal(den.behy[0].od, 10 * 60 + 1);
    // 30 minút, z toho 10 so slnkom pre bojler len 1,2 kW: zo siete ide 1 kW, nie celý bojler.
    for (let m = 2; m <= 31; m++) den = zaznamenaj(den, v(m, { energiaWh: 1000 + ((m - 1) * 2200) / 60, slnkoKw: m > 21 ? 1.2 : 2.2 }));
    assert.equal(Math.round(den.behy[0].wh), 1100);
    assert.equal(Math.round(den.behy[0].whSiet), Math.round((10 * 1000) / 60));
    assert.equal(Math.round(den.behy[0].hrejeMin), 30);
    // Termostat vypol: relé zapnuté, príkon ~0.
    den = zaznamenaj(den, v(32, { w: 3, energiaWh: 2140 }));
    assert.equal(den.hotovo, 10 * 60 + 32);
    assert.equal(bojlerStav({ kontaktAt: T0, rele: true, w: 3, prebytokKw: 2, prahy: PRAHY, den }, T0), 'hotovo');
    den = zaznamenaj(den, v(40, { rele: false, w: 0, energiaWh: 2140 }));
    assert.equal(den.behy[0].do, 10 * 60 + 40);
    assert.equal(den.hotovo, 10 * 60 + 32, 'po vypnutí ostane');
    den = zaznamenaj(den, v(50, { energiaWh: 2140 }));
    assert.equal(den.behy.length, 2, 'druhé zapnutie');
    den = zaznamenaj(den, v(51, { energiaWh: 2180 }));
    assert.equal(den.hotovo, null, 'znova hreje');
    const s = suctyDna(den);
    assert.equal(s.zapnuti, 2);
    assert.equal(Math.round(s.sietKwh * 1000), Math.round((10 * 1000) / 60));
    assert.ok(Math.abs(s.slnkoKwh + s.sietKwh - 1.18) < 0.01);
    // Polnoc: bežiaci beh pokračuje v novom dni od 0:00, starý deň sa zahodí.
    const noc = zaznamenaj(den, { ...v(0, { energiaWh: 5000 }), now: new Date(Date.UTC(2026, 10, 15, 23, 1)) });
    assert.equal(noc.den, '2026-11-16');
    assert.deepEqual([noc.behy.length, noc.behy[0].od, noc.hotovo], [1, 0, null]);
    const noc2 = zaznamenaj({ ...den, behy: [] }, { ...v(0, { rele: false }), now: new Date(Date.UTC(2026, 10, 15, 23, 1)) });
    assert.deepEqual(noc2.behy, []);
    assert.equal(noc.behy[0].q?.length, 1, 'beh po polnoci má štvrťhodiny od začiatku');
});

test('záznam dňa: termostat po nahriatí zapne znova pri zapnutom relé - nový beh, nie pokračovanie', () => {
    const tz = 'Europe/Bratislava';
    const v = (/** @type {number} */ min, /** @type {object} */ o) => ({
        now: new Date(T0 + min * MIN),
        tz,
        rele: true,
        w: 2200,
        energiaWh: 1000,
        slnkoKw: 2.2,
        ...o,
    });
    // Ohrev 10:31 - 11:01 (1100 Wh), potom voda nahriata, relé ostáva zapnuté.
    let den = zaznamenaj(null, v(31, {}));
    for (let m = 32; m <= 61; m++) den = zaznamenaj(den, v(m, { energiaWh: 1000 + ((m - 31) * 2200) / 60 }));
    den = zaznamenaj(den, v(62, { w: 3, energiaWh: 2100 }));
    den = zaznamenaj(den, v(150, { w: 3, energiaWh: 2105 }));
    assert.deepEqual([den.behy.length, den.hotovo], [1, 10 * 60 + 62]);
    // Termostat zapol o 12:31: prvý beh skončí v čase nahriatia, nový začína teraz.
    den = zaznamenaj(den, v(151, { energiaWh: 2140 }));
    assert.equal(den.behy.length, 2);
    assert.deepEqual([den.behy[0].od, den.behy[0].do], [10 * 60 + 31, 10 * 60 + 62]);
    assert.deepEqual([den.behy[1].od, den.behy[1].do], [10 * 60 + 151, null]);
    assert.equal(Math.round(den.behy[1].wh), 35, 'energia od posledného dopytu patrí novému behu');
    assert.equal(den.hotovo, null);
    assert.ok(Math.abs(den.behy[0].wh + den.behy[1].wh - 1140) < 0.5, 'nič sa nestratí ani nezráta dvakrát');
    assert.equal(suctyDna(den).zapnuti, 2);
    // Ďalší dopyt už pokračuje v novom behu.
    den = zaznamenaj(den, v(152, { energiaWh: 2176 }));
    assert.deepEqual([den.behy.length, Math.round(den.behy[1].wh)], [2, 71]);
});

test('záznam dňa: energia a odber zo siete po štvrťhodinách (D2) sedia so súčtom behu', () => {
    const tz = 'Europe/Bratislava';
    const v = (/** @type {number} */ min, /** @type {object} */ o) => ({
        now: new Date(T0 + min * MIN),
        tz,
        rele: true,
        w: 2200,
        energiaWh: 1000,
        slnkoKw: 2.2,
        ...o,
    });
    // Beh od 10:01, 40 minút po 36,7 Wh; zo siete 1 kW v dopytoch o 10:22 - 10:31.
    let den = zaznamenaj(null, v(1, {}));
    for (let m = 2; m <= 41; m++)
        den = zaznamenaj(den, v(m, { energiaWh: 1000 + ((m - 1) * 2200) / 60, slnkoKw: m >= 22 && m <= 31 ? 1.2 : 2.2 }));
    const beh = den.behy[0];
    const q = /** @type {Array<[number, number]>} */ (beh.q);
    // Dopyt patrí štvrťhodine minúty pred ním: 10:00-10:15, 10:15-10:30, 10:30-10:45.
    assert.equal(q.length, 3);
    assert.ok(Math.abs(q.reduce((s, x) => s + x[0], 0) - beh.wh) < 0.5);
    assert.ok(Math.abs(q.reduce((s, x) => s + x[1], 0) - beh.whSiet) < 0.5);
    assert.deepEqual(
        q.map((x) => Math.round(x[1])),
        [0, 150, 17],
    );
    // Beh od staršieho Workera (bez `q`) štvrťhodiny nezačne - nesedeli by s celým behom.
    const stary = { ...den, behy: [{ od: beh.od, do: null, wh: beh.wh, whSiet: beh.whSiet, e0: beh.e0, hrejeMin: beh.hrejeMin }] };
    assert.equal(zaznamenaj(stary, v(42, { energiaWh: 2600 })).behy[0].q, undefined);
});

test('zmena ohrevu pre oznámenie: zapol, vypol a prečo; bez zmeny či prvé hlásenie nič', () => {
    /** @param {number} min @param {boolean} rele @param {number} w @param {boolean} [rucne] @returns {import('../shared/bojler.js').BojlerInfo} */
    const b = (min, rele, w, rucne = false) => ({
        kontaktAt: min * 60000,
        rele,
        w,
        prebytokKw: 2.4,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
        rucne,
    });
    assert.equal(zmenaOhrevu(null, b(1, true, 2000)), null);
    assert.equal(zmenaOhrevu(b(1, true, 2000), b(2, true, 1900)), null);
    assert.equal(zmenaOhrevu(b(1, false, 0), b(2, true, 10)), null, 'relé zapnuté, ale voda nahriata - nehreje');
    assert.deepEqual(zmenaOhrevu(b(1, false, 0), b(2, true, 2000)), { zapol: true, dovod: 'appka', kw: 2.4, hranica: null, termin: null });
    assert.deepEqual(zmenaOhrevu(b(1, true, 2000), b(2, false, 0)), { zapol: false, dovod: 'appka', kw: 2.4, hranica: null, termin: null });
    assert.equal(zmenaOhrevu(b(1, true, 2000), b(2, true, 20))?.dovod, 'termostat');
    assert.equal(zmenaOhrevu(b(1, true, 20), b(2, true, 2000))?.dovod, 'termostat');
    assert.equal(zmenaOhrevu(b(1, false, 0, true), b(2, true, 2000, true))?.dovod, 'rucne');
    assert.equal(zmenaOhrevu(b(1, true, 2000, true), b(2, false, 0, true))?.dovod, 'rucne');
    assert.equal(zmenaOhrevu(b(1, true, 2000), b(2 + BOJLER.tichoMin, false, 0))?.dovod, 'spojenie');
    assert.equal(zmenaOhrevu(b(1, false, 0), b(2 + BOJLER.tichoMin, true, 2000))?.dovod, 'appka', 'zapnutie po výpadku je appka');
});

test('stav dlaždice: mlčí, hreje, nahriata, čaká', () => {
    const b = { kontaktAt: T0, rele: true, w: 2200, prebytokKw: 2.5, prahy: PRAHY, den: null, rucne: false };
    assert.equal(bojlerStav(b, T0 + MIN), 'hreje');
    assert.equal(bojlerStav({ ...b, rele: false }, T0), 'caka');
    assert.equal(bojlerStav({ ...b, rele: false, rucne: true }, T0), 'vypnuty');
    assert.equal(bojlerStav(b, T0 + 16 * MIN), 'mlci');
});

test('hranica teploty (docs/navrhy/bojler-hranica.html): nahriatu vodu nepustí, stav je nahriata, oznámenie s hranicou', () => {
    const v = { rele: false, w: 0, sietKw: 3, meranieAt: T0, now: T0, prahy: PRAHY };
    // Dve merania nad prahom by zaplo - s nahriatou vodou nie.
    const p1 = rozhodni(PAMAT_ZACIATOK, v).pamat;
    const nad = { ...v, meranieAt: T0 + 5 * MIN, now: T0 + 20 * MIN };
    assert.equal(rozhodni(p1, nad).zapni, true);
    assert.equal(rozhodni(p1, { ...nad, nahriata: true }).zapni, false);
    // Hreje a voda dosiahla hranicu: vypne hneď, aj pred minimálnym behom.
    const hreje = rozhodni(PAMAT_ZACIATOK, { ...v, rele: true, w: 2200 }).pamat;
    assert.equal(rozhodni(hreje, { ...v, rele: true, w: 2200, now: T0 + MIN, nahriata: true }).zapni, false);
    // V ručnom režime hranica nič neprepína.
    assert.equal(rozhodni(hreje, { ...v, rele: true, w: 2200, now: T0 + MIN, nahriata: true, rucne: true }).zapni, true);
    const b = { kontaktAt: T0, rele: false, w: 0, prebytokKw: 2.5, prahy: PRAHY, den: null, rucne: false };
    assert.equal(bojlerStav({ ...b, nahriata: true, hranica: 60 }, T0), 'hotovo');
    const stary = { ...b, rele: true, w: 2200 };
    assert.deepEqual(zmenaOhrevu(stary, { ...b, kontaktAt: T0 + MIN, nahriata: true, hranica: 60 }), {
        zapol: false,
        dovod: 'hranica',
        kw: 2.5,
        hranica: 60,
        termin: null,
    });
    // Už bola nahriata (napr. ručne zapnutá a vypnutá): dôvod nie je hranica.
    assert.equal(zmenaOhrevu({ ...stary, nahriata: true }, { ...b, kontaktAt: T0 + MIN, nahriata: true, hranica: 60 })?.dovod, 'appka');
});

/** Termín od Workera (docs/navrhy/bojler-termin.html). @param {object} [o] */
const termin = (o = {}) => ({
    min: 960,
    objem: null,
    rychlost: 8,
    zdroj: 'odhad',
    najneskor: 891,
    stvrte: [],
    od: 891,
    dohreje: null,
    nasilu: false,
    nestihla: false,
    hotova: false,
    ...o,
});

test('po termíne (docs/navrhy/bojler-po-termine.html): prebytok nič nové nezapne, bežiaci ohrev dobehne, nestihnutý dohreje', () => {
    const v = { rele: false, w: 0, sietKw: 3, meranieAt: T0, now: T0, prahy: PRAHY, poTermine: true };
    // Dve merania nad prahom by pred termínom zapli - po ňom nie, ani keď voda vychladla (nie je nahriata).
    const p1 = rozhodni(PAMAT_ZACIATOK, v).pamat;
    const nad = { ...v, meranieAt: T0 + 5 * MIN, now: T0 + 20 * MIN };
    assert.equal(rozhodni(p1, { ...nad, poTermine: false }).zapni, true);
    assert.equal(rozhodni(p1, nad).zapni, false);
    // Ohrev, ktorý beží, prebytok nechá dobehnúť; termostat vypol (relé zapnuté, príkon ~0) - vypne a už nezapne.
    const hreje = { ...v, rele: true, w: 2200 };
    assert.equal(rozhodni(PAMAT_ZACIATOK, hreje).zapni, true);
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...hreje, w: 10 }).zapni, false);
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...hreje, nahriata: true }).zapni, false, 'na hranici');
    // Nestihnutý termín dohrieva nasilu aj bez prebytku; ručný režim nič neprepína.
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, sietKw: -1, nasilu: true }).zapni, true);
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, rucne: true, rele: true, w: 10 }).zapni, true);
});

test('termín (docs/navrhy/bojler-termin.html): nasilu zapne aj bez prebytku a merania, nie nahriatu vodu ani ručne', () => {
    const v = { rele: false, w: 0, sietKw: 0.1, meranieAt: T0, now: T0, prahy: PRAHY, nasilu: true };
    assert.equal(rozhodni(PAMAT_ZACIATOK, v).zapni, true);
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, sietKw: null }).zapni, true, 'bez merania');
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, nahriata: true }).zapni, false);
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, rucne: true }).zapni, false, 'ručne relé neprepína');
    assert.equal(rozhodni(PAMAT_ZACIATOK, { ...v, sietKw: null, rucne: true, rele: true, w: 2000 }).zapni, true);
    // Zapol ho termín: dôvod v oznámení je termín, nie prebytok.
    const b = { kontaktAt: T0, rele: false, w: 0, prebytokKw: 0.1, prahy: PRAHY, den: null, rucne: false };
    const stary = { ...b, termin: termin({ nasilu: true }) };
    assert.deepEqual(zmenaOhrevu(stary, { ...b, kontaktAt: T0 + MIN, rele: true, w: 2000 }), {
        zapol: true,
        dovod: 'termin',
        kw: 0.1,
        hranica: null,
        termin: 960,
    });
    assert.equal(zmenaOhrevu({ ...stary, rucne: true }, { ...b, kontaktAt: T0 + MIN, rele: true, w: 2000, rucne: true })?.dovod, 'rucne');
});

test('termín od Workera: len platný tvar, štvrťhodiny len celé indexy dňa; od staršieho Workera nič', () => {
    const raw = { kontaktAt: T0, rele: false, w: 0, prahy: PRAHY, den: null };
    assert.deepEqual(
        bojlerInfoZ({ ...raw, termin: termin({ stvrte: [44, 44.5, -1, 96, 63], objem: 160 }) })?.termin,
        termin({ stvrte: [44, 63], objem: 160 }),
    );
    assert.equal(bojlerInfoZ({ ...raw, termin: termin({ zdroj: 'iny' }) })?.termin, undefined);
    assert.equal(bojlerInfoZ({ ...raw, termin: termin({ min: '960' }) })?.termin, undefined);
    assert.equal(bojlerInfoZ({ ...raw, termin: 'nie' })?.termin, undefined);
    assert.deepEqual(
        bojlerInfoZ({ ...raw, termin: { ...termin(), stvrte: 'x', najneskor: null, nasilu: 1 } })?.termin,
        termin({ najneskor: null }),
    );
});

test('zariadenieBojlera: riadi jedna zásuvka s meraním, po BOJLER.riadenyHod ticha ju nahradí iná', () => {
    const H = 60 * MIN;
    const z = (/** @type {string | null} */ p, /** @type {number | null} */ k, /** @type {object} */ h, now = T0) =>
        zariadenieBojlera(p, k, /** @type {any} */ ({ id: undefined, w: 0, ...h }), now);
    // Bez merania príkonu (Shelly 1 Gen3) nikdy.
    assert.deepEqual(z(null, null, { id: 'shelly1g3-a', w: undefined }), { prijmi: false, pripni: null });
    assert.deepEqual(z(null, null, { w: Number.NaN }), { prijmi: false, pripni: null });
    // Nič pripnuté: bez ID prejde, s ID sa pripne.
    assert.deepEqual(z(null, null, {}), { prijmi: true, pripni: null });
    assert.deepEqual(z(null, null, { id: 'plug-a' }), { prijmi: true, pripni: 'plug-a' });
    assert.deepEqual(z(null, null, { id: 'zlé id!' }), { prijmi: true, pripni: null }, 'neplatné ID ako bez ID');
    // Pripnutá sa ozýva: len ona.
    assert.deepEqual(z('plug-a', T0 - H, { id: 'plug-a' }), { prijmi: true, pripni: null });
    assert.deepEqual(z('plug-a', T0 - H, { id: 'plug-b' }), { prijmi: false, pripni: null });
    assert.deepEqual(z('plug-a', T0 - H, {}), { prijmi: false, pripni: null });
    // Pripnutá mlčí: nahradí ju iná s ID, bez ID nie.
    const ticho = T0 - BOJLER.riadenyHod * H;
    assert.deepEqual(z('plug-a', ticho, { id: 'plug-b' }), { prijmi: true, pripni: 'plug-b' });
    assert.deepEqual(z('plug-a', ticho, { id: 'plug-a' }), { prijmi: true, pripni: null });
    assert.deepEqual(z('plug-a', ticho, {}), { prijmi: false, pripni: null });
    assert.deepEqual(z('plug-a', null, { id: 'plug-b' }), { prijmi: true, pripni: 'plug-b' });
});

test('zmena ohrevu pri M2: koniec úseku plánu nie je „prebytok klesol“ - povie, kedy zapne znova', () => {
    const tm = {
        min: 1080,
        objem: 160,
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
    const m2 = {
        pct: 70,
        plnyWh: 8000,
        rezim: /** @type {const} */ ('istota'),
        slnkoC: 75,
        stvrte: [],
        odbery: [],
        dalsi: null,
        prac: [],
        vik: [],
        dni: 7,
        dniVik: 2,
    };
    /** @param {number} min @param {boolean} rele @param {number} w @param {object} [o] @returns {import('../shared/bojler.js').BojlerInfo} */
    const b = (min, rele, w, o = {}) => ({
        kontaktAt: min * 60000,
        rele,
        w,
        prebytokKw: -3.8,
        prahy: { zapKw: 2.3, vypKw: 2 },
        den: null,
        rucne: false,
        m2,
        ...o,
    });
    const hrial = b(1, true, 2200, { termin: { ...tm, nasilu: true } });
    const z = zmenaOhrevu(hrial, b(2, false, 0, { termin: { ...tm, od: 945 } }));
    assert.deepEqual([z?.dovod, z?.termin], ['planKoniec', 945]);
    assert.equal(bojlerZmenaText(/** @type {any} */ (z)).body, 'Teraz netreba, podľa plánu znova o 15:45.');
    const dost = zmenaOhrevu(hrial, b(2, false, 0, { termin: tm }));
    assert.equal(bojlerZmenaText(/** @type {any} */ (dost)).body, 'Na zvyčajné odbery je teplej vody dosť.');
    // Hrial zo slnka (nie podľa plánu): prebytok klesol.
    const slnko = zmenaOhrevu(b(1, true, 2200, { termin: tm }), b(2, false, 0, { termin: tm }));
    assert.equal(slnko?.dovod, 'appka');
    // Vypol, lebo je plný (5. 12. 2026 to hlásilo „Prebytok klesol“): voda je nahriata.
    const plny = zmenaOhrevu(
        b(1, true, 2200, { m2: { ...m2, dovod: 'plny', hrialo: 'plan' } }),
        b(2, false, 0, { m2: { ...m2, hrialo: 'plan' } }),
    );
    assert.equal(bojlerZmenaText(/** @type {any} */ (plny)).body, 'Voda je nahriata, viac netreba.');
    // Hrial podľa plánu, ktorý skončil skôr, než bol plný: koniec plánu, aj keď posledné hlásenie už nebolo v pláne.
    const koniec = zmenaOhrevu(b(1, true, 2200, { m2: { ...m2, dovod: 'caka' } }), b(2, false, 0, { m2: { ...m2, hrialo: 'plan' } }));
    assert.equal(koniec?.dovod, 'planKoniec');
    const zoSlnka = zmenaOhrevu(b(1, true, 2200, { m2: { ...m2, dovod: 'caka' } }), b(2, false, 0, { m2: { ...m2, hrialo: 'slnko' } }));
    assert.equal(zoSlnka?.dovod, 'appka');
    // Dôvody prejdú cez appku, neznáme nie.
    const info = bojlerInfoZ({ ...b(2, false, 0), m2: { ...m2, dovod: 'plny', hrialo: 'x' } });
    assert.deepEqual([info?.m2?.dovod, info?.m2?.hrialo], ['plny', undefined]);
    // Najnižšia teplota (docs/navrhy/bojler-najnizsia.html): zapol pod ňou, vypol nad ňou; od staršieho Workera predvolená.
    const n = { ...m2, najnizsiaC: 45 };
    const pod = /** @type {any} */ (zmenaOhrevu(b(1, false, 0, { m2: n }), b(2, true, 2200, { m2: { ...n, dovod: 'najnizsia' } })));
    assert.deepEqual([pod.dovod, pod.najnizsia], ['najnizsia', 45]);
    assert.equal(bojlerZmenaText(/** @type {any} */ (pod)).body, 'Voda klesla pod 45 °C, dohrieva ju.');
    const nad = zmenaOhrevu(b(1, true, 2200, { m2: { ...n, dovod: 'najnizsia' } }), b(2, false, 0, { m2: { ...n, dovod: 'caka' } }));
    assert.equal(bojlerZmenaText(/** @type {any} */ (nad)).body, 'Voda má znova viac ako 45 °C.');
    // 14. 12. 2026: relé prepne až po odpovedi - o 10:30 rozhodla najnižšia, o 10:31 pri zapnutí už (falošne) slnko;
    // o 10:49 rozhodol „čakať“, o 10:50 relé vyplo. Dôvod je z rozhodnutia, ktoré prepnutie spôsobilo.
    const n40 = { ...m2, najnizsiaC: 40 };
    const zapol = /** @type {any} */ (
        zmenaOhrevu(b(630, false, 0, { m2: { ...n40, dovod: 'najnizsia' } }), b(631, true, 2251, { m2: { ...n40, dovod: 'slnko' } }))
    );
    assert.equal(bojlerZmenaText(zapol).body, 'Voda klesla pod 40 °C, dohrieva ju.');
    const vypol = zmenaOhrevu(
        b(649, true, 2262, { m2: { ...n40, dovod: 'caka', hrialo: 'najnizsia' } }),
        b(650, false, 0, { m2: { ...n40, dovod: 'caka', hrialo: 'najnizsia' } }),
    );
    assert.equal(bojlerZmenaText(/** @type {any} */ (vypol)).body, 'Voda má znova viac ako 40 °C.');
    // Drahú sieť povie aj rozhodnutie pred vypnutím.
    const vt = zmenaOhrevu(
        b(649, true, 2262, { m2: { ...n40, dovod: 'vt', hrialo: 'najnizsia' } }),
        b(650, false, 0, { m2: { ...n40, dovod: 'caka', hrialo: 'najnizsia' } }),
    );
    assert.equal(vt?.dovod, 'draha');
    assert.equal(/** @type {any} */ (bojlerInfoZ({ ...b(2, false, 0), m2: { ...m2, najnizsiaC: 47 } })).m2.najnizsiaC, 45);
    assert.equal(/** @type {any} */ (bojlerInfoZ({ ...b(2, false, 0), m2: { ...m2, najnizsiaC: 50 } })).m2.najnizsiaC, 50);
});
