// Bojler nahriaty do času (docs/navrhy/bojler-termin.html): úseky ohrevu, termín a objem, vstupy dňa a texty oznámení.
// Výber štvrťhodín nahradil plán M2 (shared/bojler-m2.js, test/bojler-m2.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    RYCHLOSTI_ZACIATOK,
    krokRychlosti,
    objemZ,
    poslatVstupy,
    posunObjem,
    posunTermin,
    terminZ,
    vstupyZ,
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
    // Drahá sieť (docs/navrhy/bojler-najnizsia.html): len 0 a 1 po štvrťhodinách, inak sa vynechá.
    const vt = pole(0).map((_, i) => (i < 4 ? 1 : 0));
    assert.deepEqual(vstupyZ({ ...ok, vt })?.vt, vt);
    assert.equal(vstupyZ({ ...ok, vt: pole(2) })?.vt, undefined);
    assert.equal(vstupyZ({ ...ok, vt: vt.slice(1) })?.vt, undefined);
});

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
