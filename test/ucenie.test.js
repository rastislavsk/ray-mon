// Učenie Plánu dňa z histórie (shared/ucenie.js) a jeho sekcia v Nastavení (shared/nastavenie-ucenie.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORIA, HOUSE_BASE_KW, PLAN_ZIVE, PLANT, SITE, TARIFF, UCENIE, UCENIE_KLIMA } from '../shared/config.js';
import { addDays } from '../shared/solar.js';
import {
    domProfil,
    domSKlimou,
    klimaKw,
    klimaNestaci,
    klimaWh,
    naucenaPredpoved,
    naucene,
    nauceneZ,
    parseHistoria,
    potrebaBojlera,
    spolocneOd,
    staraKlima,
    teplotaDna,
    zaznamUcenia,
    triedaOblacnosti,
    vikend,
} from '../shared/ucenie.js';
import { ucenieSekcia, UCENIE_TEXTS } from '../shared/nastavenie-ucenie.js';
import { dayCtx, freeKw } from '../shared/mozem-jadro.js';
import { fixtureData } from './helpers.js';

const DNES = '2026-11-19'; // štvrtok
/** Deň histórie: výroba `v` a dom `dom` v hodinách 8-16, bojler. @param {string} d @param {object} [o] */
function den(d, { v = 3, dom = 0.5, n = 12, b = null } = /** @type {any} */ ({})) {
    const h = Array.from({ length: 24 }, (_, hod) => (hod >= 8 && hod <= 16 ? [v, dom, n] : null));
    return /** @type {import('../shared/historia.js').DenHistorie} */ ({ d, h, b });
}
/** Snímka predpovede: `k` kW pri oblačnosti `c` v hodinách 8-16, teplota `t`. @param {string} d @param {object} [o] */
function snimka(d, { k = 4, c = 10, t = 10, m = 300 } = {}) {
    const hod = (/** @type {number} */ x) => Array.from({ length: 24 }, (_, i) => (i >= 8 && i <= 16 ? x : null));
    return { d, m, k: hod(k), c: hod(c), t };
}
const dni = (/** @type {number} */ n, /** @type {(d: string) => any} */ f) => Array.from({ length: n }, (_, i) => f(addDays(DNES, -1 - i)));

test('bez histórie: presne predvolené hodnoty', () => {
    const n = naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null });
    assert.equal(n.dni, 0);
    assert.ok(n.oprava.every((r) => r.every((k) => k === 1)));
    assert.ok(n.dom.prac.every((kw) => kw === HOUSE_BASE_KW));
    assert.deepEqual(n.bojler, { pasma: [null, null, null], vsetky: null });
    assert.equal(potrebaBojlera(n, 3), 2000);
    assert.equal(potrebaBojlera(null, null), 2000);
    assert.deepEqual(domProfil(null, DNES), Array(24).fill(HOUSE_BASE_KW));
    const { forecast } = fixtureData();
    assert.equal(naucenaPredpoved(forecast, n), forecast, 'bez opravy tá istá predpoveď');
    assert.equal(naucenaPredpoved(null, n), null);
});

test('oprava predpovede: pomer meranie / predpoveď po hodinách a oblačnosti, od minDni dní, s váhou podľa veku', () => {
    // Za jasna dáva strecha 3 z predpovedaných 4 kW.
    const n = naucene({
        dni: dni(UCENIE.minDni, (d) => den(d)),
        snimky: dni(UCENIE.minDni, (d) => snimka(d)),
        behy: [],
        today: DNES,
        od: null,
    });
    assert.equal(n.dni, UCENIE.minDni);
    assert.equal(n.oprava[0][10], 0.75);
    assert.equal(n.oprava[1][10], 1, 'polojasno sa ešte neučilo');
    assert.equal(n.oprava[0][18], 1, 'hodina bez dát');
    // O deň menej: políčko ešte neplatí.
    const malo = naucene({
        dni: dni(UCENIE.minDni - 1, (d) => den(d)),
        snimky: dni(UCENIE.minDni, (d) => snimka(d)),
        behy: [],
        today: DNES,
        od: null,
    });
    assert.equal(malo.oprava[0][10], 1);
    // Novší deň váži viac: včera 4 kW, staršie 2 kW - výsledok bližšie k 1.
    const vahy = naucene({
        dni: dni(UCENIE.minDni, (d) => den(d, { v: d === addDays(DNES, -1) ? 4 : 2 })),
        snimky: dni(UCENIE.minDni, (d) => snimka(d)),
        behy: [],
        today: DNES,
        od: null,
    });
    assert.ok(vahy.oprava[0][10] > 0.6 && vahy.oprava[0][10] < 0.75);
    // Orezanie, slabá predpoveď, málo meraní, hodina pred snímkou, oblačnosť bez údaja.
    const veľa = naucene({
        dni: dni(UCENIE.minDni, (d) => den(d, { v: 40 })),
        snimky: dni(UCENIE.minDni, (d) => snimka(d)),
        behy: [],
        today: DNES,
        od: null,
    });
    assert.equal(veľa.oprava[0][10], UCENIE.oprava[1]);
    const slaba = naucene({ dni: dni(9, (d) => den(d)), snimky: dni(9, (d) => snimka(d, { k: 0.1 })), behy: [], today: DNES, od: null });
    assert.equal(slaba.oprava[0][10], 1);
    const riedko = naucene({ dni: dni(9, (d) => den(d, { n: 2 })), snimky: dni(9, (d) => snimka(d)), behy: [], today: DNES, od: null });
    assert.equal(riedko.oprava[0][10], 1);
    assert.equal(riedko.dni, 0, 'deň bez použiteľnej hodiny sa nepočíta');
    const neskoro = naucene({
        dni: dni(9, (d) => den(d)),
        snimky: dni(9, (d) => snimka(d, { m: 12 * 60 })),
        behy: [],
        today: DNES,
        od: null,
    });
    assert.deepEqual([neskoro.oprava[0][10], neskoro.oprava[0][13]], [1, 0.75], 'hodiny pred snímkou nie');
    const bezOblacnosti = dni(9, (d) => ({ ...snimka(d), c: Array(24).fill(null) }));
    assert.equal(naucene({ dni: dni(9, (d) => den(d)), snimky: bezOblacnosti, behy: [], today: DNES, od: null }).oprava[0][10], 1);
});

test('spotreba domu: hodina nad PLAN_ZIVE.domMax (nabíjanie auta) sa nezaráta, presne na domMax áno', () => {
    const historia = dni(21, (d) => den(d, { dom: 0.3 }));
    const auto = historia.map((x) => ({
        ...x,
        h: x.h.map((s, hod) =>
            s && hod === 10 ? [s[0], PLAN_ZIVE.domMax + 0.5, s[2]] : s && hod === 11 ? [s[0], PLAN_ZIVE.domMax, s[2]] : s,
        ),
    }));
    const n = naucene({ dni: auto, snimky: [], behy: [], today: DNES, od: null });
    assert.equal(n.dom.prac[10], HOUSE_BASE_KW, 'nad domMax sa neučí');
    assert.equal(n.dom.prac[11], PLAN_ZIVE.domMax, 'presne domMax sa učí');
});

test('okno učenia: len dokončené dni, nie staršie než HISTORIA.dni, nie pred „Začať odznova“', () => {
    const vsetky = [den(DNES, { v: 1 }), ...dni(HISTORIA.dni + 10, (d) => den(d))];
    const snimky = [snimka(DNES), ...dni(HISTORIA.dni + 10, (d) => snimka(d))];
    assert.equal(naucene({ dni: vsetky, snimky, behy: [], today: DNES, od: null }).dni, HISTORIA.dni);
    assert.equal(naucene({ dni: vsetky, snimky, behy: [], today: DNES, od: addDays(DNES, -3) }).dni, 3);
    assert.equal(naucene({ dni: vsetky, snimky, behy: [], today: DNES, od: DNES }).dni, 0);
});

test('spotreba domu: po hodinách zvlášť pracovný deň a víkend, bez hodín, keď bežal spotrebič', () => {
    const historia = dni(21, (d) => den(d, { dom: vikend(d) ? 1.2 : 0.3 }));
    const behy = dni(21, (d) => ({ id: 'pracka', d, m: 10 * 60 + 30, k: 12 * 60 }));
    const pokazena = historia.map((x) => ({ ...x, h: x.h.map((s, hod) => (s && (hod === 10 || hod === 11) ? [s[0], 2.5, s[2]] : s)) }));
    const n = naucene({ dni: pokazena, snimky: [], behy, today: DNES, od: null });
    assert.deepEqual([n.dom.prac[9], n.dom.vik[9]], [0.3, 1.2]);
    assert.deepEqual([n.dom.prac[10], n.dom.prac[11]], [HOUSE_BASE_KW, HOUSE_BASE_KW], 'počas práčky sa neučí');
    assert.equal(n.dom.prac[3], HOUSE_BASE_KW, 'noc bez meraní');
    assert.equal(domProfil(n, '2026-11-21')[9], 1.2, 'sobota');
    assert.equal(domProfil(n, DNES)[9], 0.3);
    assert.deepEqual([vikend('2026-11-22'), vikend('2026-11-23')], [true, false]);
});

test('potreba bojlera: medián energie dní zo zásuvky, po pásmach teploty, len dni v okne učenia', () => {
    const wh = [3400, 3600, 3500, 2600, 2400, 2500, 9000];
    const t = [0, 1, 2, 10, 11, 12, 20];
    const sBojlerom = (/** @type {string} */ d, /** @type {number} */ x) => den(d, { b: { wh: x, hotovo: false } });
    const bojler = wh.map((x, i) => sBojlerom(addDays(DNES, -1 - i), x));
    const snimky = t.map((x, i) => snimka(addDays(DNES, -1 - i), { t: x }));
    // Dnešok a deň pred „Začať odznova“ sa nerátajú.
    const mimo = [sBojlerom(DNES, 100), sBojlerom(addDays(DNES, -30), 100)];
    const n = naucene({ dni: [...bojler, ...mimo], snimky, behy: [], today: DNES, od: addDays(DNES, -20) });
    assert.deepEqual(n.bojler, { pasma: [3500, 2500, null], vsetky: 3400 });
    assert.equal(n.dni, wh.length, 'dni bojlera sa rátajú do dní učenia');
    assert.equal(potrebaBojlera(n, 2), 3500);
    assert.equal(potrebaBojlera(n, 25), 3400, 'v teple ešte nenaučené - za všetky dni');
    assert.equal(potrebaBojlera(n, null), 3400);
    const bezTeploty = naucene({ dni: bojler, snimky: [], behy: [], today: DNES, od: null });
    assert.deepEqual(bezTeploty.bojler.pasma, [null, null, null]);
    assert.equal(bezTeploty.bojler.vsetky, 3400);
    const bezZasuvky = naucene({ dni: dni(7, (d) => den(d, { b: null })), snimky: [], behy: [], today: DNES, od: null });
    assert.equal(bezZasuvky.bojler.vsetky, null);
    // December 2026: 7,95 kWh za deň sa nesmie orezať (strop bol 6 kWh).
    const zima = naucene({ dni: dni(5, (d) => sBojlerom(d, 7950)), snimky: [], behy: [], today: DNES, od: null });
    assert.equal(zima.bojler.vsetky, 7950);
    const obrovsky = naucene({ dni: dni(5, (d) => sBojlerom(d, 20000)), snimky: [], behy: [], today: DNES, od: null });
    assert.equal(obrovsky.bojler.vsetky, UCENIE.bojlerWh[1]);
});

test('naučená predpoveď: hodiny krát násobok ich oblačnosti, nikdy nad bezoblačný strop, súčty dní prepočítané', () => {
    const { forecast } = fixtureData();
    const oprava = [0, 1, 2].map((t) => Array.from({ length: 24 }, (_, h) => (t === 0 && h >= 9 && h <= 15 ? 0.5 : t === 2 ? 1.5 : 1)));
    const n = /** @type {any} */ ({
        dni: 10,
        od: null,
        oprava,
        dom: { prac: [], vik: [] },
        bojler: { pasma: [null, null, null], vsetky: null },
    });
    const f = /** @type {import('../shared/solar.js').Forecast} */ (naucenaPredpoved(forecast, n));
    const bod = forecast.hourlyToday.find((p) => p.hour === 12 && p.cloud !== null && p.cloud < UCENIE.oblacnost[0]);
    if (bod) assert.equal(f.hourlyToday.find((p) => p.hour === 12)?.kw, Math.round(bod.kw * 0.5 * 1000) / 1000);
    for (const [i, d] of f.days.entries()) {
        const povodny = forecast.days[i];
        assert.equal(d.kwhTotal, Math.round(d.hourly.reduce((s, h) => s + h.kw, 0) * 10) / 10);
        d.hourly.forEach((h, j) => assert.ok(h.kw <= Math.max(povodny.hourly[j].kw, povodny.hourly[j].clearKw) + 1e-9, 'strop'));
        assert.equal(d.peakKw, Math.round(Math.max(...d.hourly.map((h) => h.kw)) * 100) / 100);
    }
    assert.deepEqual([triedaOblacnosti(0), triedaOblacnosti(50), triedaOblacnosti(90)], [0, 1, 2]);
});

test('parseHistoria: od Workera či z úložiska len platné dni', () => {
    const ok = den('2026-11-18', { b: { wh: 1000, hotovo: true } });
    assert.deepEqual(parseHistoria(null), []);
    assert.deepEqual(
        parseHistoria([
            ok,
            null,
            { ...ok, d: '18. 11.' },
            { ...ok, h: [] },
            { ...ok, h: Array(24).fill([1, 2]) },
            { ...ok, b: { wh: 'x', hotovo: true } },
            { ...ok, d: '2026-11-17', b: null },
        ]),
        [ok, { ...ok, d: '2026-11-17', b: null }],
    );
    assert.equal(parseHistoria(Array.from({ length: HISTORIA.dni + 3 }, (_, i) => den(addDays(DNES, -i)))).length, HISTORIA.dni);
});

test('nauceneZ: model od Workera či z úložiska len v tvare naucene, hodnoty orezané', () => {
    const ok = naucene({ dni: dni(21, (d) => den(d, { b: { wh: 2500, hotovo: true } })), snimky: [], behy: [], today: DNES, od: null });
    assert.deepEqual(nauceneZ(ok), ok);
    assert.deepEqual(nauceneZ(JSON.parse(JSON.stringify({ ...ok, od: '2026-11-01' }))), { ...ok, od: '2026-11-01' });
    for (const zly of [
        null,
        'x',
        { ...ok, dni: -1 },
        { ...ok, dni: 1.5 },
        { ...ok, od: '1. 11.' },
        { ...ok, oprava: ok.oprava.slice(1) },
        { ...ok, oprava: [[1], ...ok.oprava.slice(1)] },
        { ...ok, dom: { prac: ok.dom.prac, vik: [] } },
        { ...ok, dom: null },
        { ...ok, bojler: null },
        { ...ok, bojler: { pasma: [null, null], vsetky: null } },
        { ...ok, bojler: { pasma: [null, null, 'x'], vsetky: null } },
        { ...ok, bojler: { pasma: [null, null, null], vsetky: 'x' } },
    ])
        assert.equal(nauceneZ(zly), null);
    const mimo = nauceneZ({
        ...ok,
        oprava: ok.oprava.map((r) => r.map(() => 9)),
        dom: { prac: ok.dom.prac.map(() => -1), vik: ok.dom.vik },
        bojler: { pasma: [1e9, null, 1], vsetky: 2500 },
    });
    assert.ok(mimo?.oprava.every((r) => r.every((k) => k === UCENIE.oprava[1])));
    assert.ok(mimo?.dom.prac.every((kw) => kw === PLAN_ZIVE.domMin));
    assert.deepEqual(mimo?.bojler, { pasma: [UCENIE.bojlerWh[1], null, UCENIE.bojlerWh[0]], vsetky: 2500 });
});

test('spolocneOd: neskorší deň zo Workera a z telefónu, nič po dnešku', () => {
    assert.equal(spolocneOd(null, null, DNES), null);
    assert.equal(spolocneOd('2026-11-01', null, DNES), '2026-11-01');
    assert.equal(spolocneOd(undefined, '2026-11-02', DNES), '2026-11-02');
    assert.equal(spolocneOd('2026-11-01', '2026-11-02', DNES), '2026-11-02');
    assert.equal(spolocneOd('2026-11-03', '2026-11-02', DNES), '2026-11-03');
    assert.equal(spolocneOd('2026-11-03', '2026-11-25', DNES), '2026-11-03');
    assert.equal(spolocneOd('x', 5, DNES), null);
});

test('plán dňa: spotreba domu a potreba bojlera z učenia', () => {
    // 5. 9. 2026 je sobota - platí spotreba domu cez víkend.
    const now = new Date('2026-09-05T10:00:00+02:00');
    const { forecast } = fixtureData(now);
    const ucenie = /** @type {any} */ ({
        dni: 20,
        od: null,
        oprava: [0, 1, 2].map(() => Array(24).fill(1)),
        dom: { prac: Array(24).fill(1.4), vik: Array(24).fill(0.2) },
        bojler: { pasma: [null, null, null], vsetky: 3000 },
    });
    const i = { now, site: SITE, plant: PLANT, tariff: TARIFF, loading: false, pv: null, forecast, ucenie };
    const ctx = dayCtx(i);
    assert.equal(ctx.dom[12], 0.2);
    const slot = ctx.plan[Math.floor((13 * 60) / 15)].kw;
    assert.equal(freeKw(ctx, 13 * 60), Math.max(0, slot - 0.2));
});

test('Nastavenie: učenie z histórie - dni, súhrn, grafy a začať odznova', () => {
    const bez = ucenieSekcia({ ucenie: null, doma: [], spolocne: false, hranica: null });
    assert.deepEqual([bez.dni, bez.grafy, bez.suhrn, bez.odznova], ['0 z 5 dní', null, null, 'Začať odznova']);
    assert.deepEqual(bez.postup, { dieliky: [false, false, false, false, false], text: 'ešte 5 dní' });
    assert.match(bez.zatial, /^Appka si pamätá/);
    assert.equal(bez.okno.text, 'Appka sa začne učiť od dneška. Prvých 5 dní bude rátať ako na začiatku, bez opravy. Vrátiť sa to nedá.');
    const zaciatok = ucenieSekcia({
        ucenie: { ...naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null }), dni: 3 },
        doma: ['bojler'],
        spolocne: true,
        hranica: 65,
    });
    assert.deepEqual(
        [zaciatok.nazov, zaciatok.dni, zaciatok.zatial, zaciatok.suhrn],
        [UCENIE_TEXTS.nazov, '3 z 5 dní', UCENIE_TEXTS.zatial, null],
    );
    assert.deepEqual(zaciatok.postup, { dieliky: [true, true, true, false, false], text: 'ešte 2 dni' });
    assert.equal(zaciatok.grafy, null, 'kým sa nenaučila, grafy nie sú');
    assert.match(zaciatok.ako.pouzitie, /Všetky telefóny domácnosti/);
    assert.match(
        zaciatok.okno.text,
        /^Appka prestane rátať s tým, čo sa naučila za 3 dni, a začne sa učiť od dneška – na všetkých telefónoch/,
    );
    const oprava = [0, 1, 2].map(() => Array(24).fill(1));
    oprava[0][8] = 1.2;
    oprava[0][9] = 1.1;
    oprava[0][15] = 0.7;
    oprava[2][12] = 0.5;
    const n = /** @type {any} */ ({
        dni: 23,
        od: null,
        oprava,
        dom: { prac: Array.from({ length: 24 }, (_, h) => (h === 19 ? 0.9 : 0.3)), vik: Array(24).fill(0.5) },
        bojler: { pasma: [3400, 2600, null], vsetky: 3000 },
    });
    const s = ucenieSekcia({ ucenie: n, doma: ['pracka', 'bojler'], spolocne: false, hranica: 65 });
    assert.deepEqual([s.dni, s.zatial, s.postup], ['23 dní', '', null]);
    assert.doesNotMatch(s.ako.pouzitie, /domácnosti/);
    assert.match(s.okno.text, /za 23 dní, a začne sa učiť od dneška\. Prvých/);
    const g = /** @type {NonNullable<typeof s.grafy>} */ (s.grafy);
    // Krivka pre každú oblačnosť (nastavenie-ucenie-tri-krivky.html): nenaučená hodina ju preruší, trieda bez hodín má málo dní.
    assert.deepEqual(
        g.strecha.krivky.map((c) => [c.nazov, c.malo, c.useky.map((u) => u.length)]),
        [
            ['Jasno', false, [2, 1]],
            ['Polojasno – málo dní', true, []],
            ['Zamračené', false, [1]],
        ],
    );
    const [hore, predpoved, dole] = g.strecha.ciary;
    assert.deepEqual(
        g.strecha.ciary.map((c) => [c.t, c.zaklad]),
        [
            ['+50 %', false],
            ['0 %', true],
            ['−50 %', false],
        ],
    );
    const [[b8], [b15]] = g.strecha.krivky[0].useky;
    assert.ok(hore.y < b8.y && b8.y < predpoved.y && predpoved.y < b15.y && b15.y < dole.y, 'viac nad čiarou, menej pod ňou');
    assert.deepEqual(g.strecha.krivky[2].useky[0][0], { x: g.strecha.os[1].x, y: dole.y }, 'polovica o 12:00 leží na −50 %');
    assert.deepEqual(
        g.strecha.os.map((o) => o.t),
        ['7', '12', '17 h'],
    );
    const ploche = ucenieSekcia({
        ucenie: { ...n, oprava: [0, 1, 2].map(() => Array(24).fill(1)) },
        doma: [],
        spolocne: false,
        hranica: null,
    }).grafy;
    assert.ok(
        ploche?.strecha.krivky.every((c) => c.malo && !c.useky.length),
        'bez opravy žiadna krivka',
    );
    assert.equal(g.dom.max.t, '0,9 kW o 19:00');
    assert.equal(g.dom.body.split(' ').length, 24);
    assert.ok(g.dom.zakladY > g.dom.max.y, 'čiara bez učenia je pod špičkou');
    assert.match(UCENIE_TEXTS.domVeta, /Prerušovaná čiara je 0,4 kW/);
    assert.deepEqual(
        g.dom.os.map((o) => o.t),
        ['0', '6', '12', '18', '24 h'],
    );
    assert.equal(UCENIE_TEXTS.dni(1), '1 deň');
});

/** Súhrn sekcie, keď ho appka má (v testoch vždy). @param {Parameters<typeof ucenieSekcia>[0]} x */
const suhrn = (x) => /** @type {NonNullable<ReturnType<typeof ucenieSekcia>['suhrn']>} */ (ucenieSekcia(x).suhrn);

test('Nastavenie: súhrn učenia - strecha za deň, dom, bojler do hranice (S2 + S3 + B1)', () => {
    const oprava = [0, 1, 2].map(() => Array(24).fill(1));
    oprava[0][8] = 1.2;
    oprava[0][15] = 0.7;
    const n = /** @type {any} */ ({
        dni: 23,
        od: null,
        oprava,
        dom: { prac: Array.from({ length: 24 }, (_, h) => (h === 19 ? 0.9 : 0.3)), vik: Array(24).fill(0.5) },
        bojler: { pasma: [3400, 2600, null], vsetky: 3000 },
    });
    const s = ucenieSekcia({ ucenie: n, doma: ['pracka', 'bojler'], spolocne: false, hranica: 65 });
    // Strecha za deň vážená jasným dňom, dom za deň, bojler po pásmach teploty vonku do hranice.
    const sh = /** @type {NonNullable<typeof s.suhrn>} */ (s.suhrn);
    assert.equal(
        sh.veta,
        'Za 23 dní sa appka naučila, o koľko sa strecha líši od predpovede, koľko berie dom sám a koľko energie za deň ' +
            'potrebuje bojler. S týmito číslami ráta predpoveď aj Plán dňa.',
    );
    assert.deepEqual(sh.hlavicka, ['bez učenia', 'naučené']);
    assert.deepEqual(
        sh.riadky.map((r) => [r.nazov, r.bez, r.naucene, r.tone]),
        [
            ['Strecha, jasno', '0 %', '−1 %', 'menej'],
            ['Strecha, polojasno', '0 %', 'málo dní', null],
            ['Strecha, zamračené', '0 %', 'málo dní', null],
            ['Dom, pracovný deň', '9,6 kWh', '7,8 kWh', null],
            ['Dom, víkend', '9,6 kWh', '12,0 kWh', null],
            ['Bojler, vonku pod 5 °C', '2,0 kWh', '3,4 kWh', null],
            ['Bojler, vonku 5 – 15 °C', '2,0 kWh', '2,6 kWh', null],
        ],
    );
    assert.equal(
        sh.pozn,
        'Strecha: o koľko dá za deň viac či menej, ako sľúbila predpoveď. Bojler: koľko energie za deň spotrebuje, aby bola ' +
            'voda nahriata do 65 °C, podľa priemernej teploty vonku v ten deň.',
    );
    // Poludnie váži viac ako ráno: +20 % o 12:00 je viac ako +20 % o 7:00; pod 0,5 % je „0 %“.
    const jasno = (/** @type {number} */ hod, /** @type {number} */ x) => {
        const o = Array(24).fill(1);
        o[hod] = x;
        return suhrn({ ucenie: { ...n, oprava: [o, o, o] }, doma: [], spolocne: false, hranica: null }).riadky[0];
    };
    assert.deepEqual([jasno(12, 1.2).naucene, jasno(12, 1.2).tone, jasno(7, 1.2).naucene], ['+2 %', 'viac', '+1 %']);
    assert.deepEqual([jasno(7, 1.04).naucene, jasno(7, 1.04).tone], ['0 %', null]);
    const inyBojler = (/** @type {any} */ bojler, /** @type {number | null} */ hranica) =>
        suhrn({ ucenie: { ...n, bojler }, doma: ['bojler'], spolocne: false, hranica });
    assert.deepEqual(inyBojler({ pasma: [null, null, null], vsetky: 2800 }, null).riadky[5], {
        nazov: 'Bojler',
        bez: '2,0 kWh',
        naucene: '2,8 kWh',
        tone: null,
    });
    assert.equal(inyBojler({ pasma: [null, null, null], vsetky: null }, null).riadky[5].naucene, 'málo dní');
    assert.match(inyBojler({ pasma: [null, null, null], vsetky: null }, null).pozn, /nahriata po termostat,/);
    const bezBojlera = suhrn({ ucenie: n, doma: ['pracka'], spolocne: false, hranica: 65 });
    assert.equal(bezBojlera.riadky.length, 5, 'bez bojlera doma ani jeho riadky');
    assert.equal(bezBojlera.pozn, 'Strecha: o koľko dá za deň viac či menej, ako sľúbila predpoveď.');
    assert.match(bezBojlera.veta, /od predpovede a koľko berie dom sám\. S týmito/);
});

test('nauceneZ: model zo zrkadla pre ranné oznámenie, poškodený null', () => {
    const n = naucene({ dni: [], snimky: [], behy: [], today: '2026-11-24', od: null });
    assert.equal(nauceneZ(JSON.parse(JSON.stringify(n))) !== null, true);
    assert.equal(nauceneZ({ ...n, od: '2026-11-01' }) !== null, true);
    for (const zle of [
        null,
        'x',
        { ...n, dni: '3' },
        { ...n, od: 'vcera' },
        { ...n, oprava: [[1]] },
        { ...n, dom: { prac: [], vik: [] } },
    ]) {
        assert.equal(nauceneZ(zle), null);
    }
    assert.equal(nauceneZ({ ...n, bojler: { pasma: ['x'], vsetky: null } }), null);
    assert.equal(nauceneZ({ ...n, bojler: { pasma: [], vsetky: 'x' } }), null);
    assert.equal(nauceneZ({ ...n, bojler: null }), null);
});

// --- Klimatizácia v učení zvlášť (docs/navrhy/ucenie-klima.html, C + B + S3 + T3 + S1 + N2, 10. 12. 2026) ---

/** Model, z ktorého testy vyrábajú dni klímy: dom stráca 0,3 kW na stupeň pod 16 °C, strop len z tabuľky stroja. */
const VZOR = /** @type {import('../shared/ucenie.js').NaucenaKlima} */ ({
    ua: 0.3,
    zaklad: 16,
    maxW: 0,
    b: 0,
    oprava: 0,
    vcera: null,
    body: [],
    dni: 0,
});
/**
 * Deň klímy so stálou teplotou čidla `t` (null = bez čidla): energia podľa VZOR + chladenie `c`, hodiny rovnomerne.
 * Dni sú ob deň, aby ich zotrvačnosť neposúvala (predošlý deň nemá záznam).
 * @param {string} d @param {{ t?: number | null, c?: number, n?: number, h?: boolean }} [o]
 * @returns {import('../shared/klima.js').DenKlimy}
 */
function denKlimy(d, { t = 5, c = 0, n = 288, h = true } = {}) {
    const e = Math.round(klimaWh(VZOR, t ?? 5)) + c;
    return { d, e, c, h: h ? Array.from({ length: 24 }, () => Math.round(e / 24)) : null, t, n, s: 22, p: true };
}
/** Deň predpovede s priemerom `t` (min a max ± 1 °C) a hodinami `hod` ([hodina, °C]). @param {string} date @param {number} t @param {Array<[number, number]>} [hod] */
const denPredpovede = (date, t, hod = []) =>
    /** @type {import('../shared/solar.js').ForecastDay} */ ({
        date,
        hourly: hod.map(([hour, temp]) => ({ hour, kw: 0, cloud: null, clearKw: 0, temp })),
        kwhTotal: 0,
        clearKwhTotal: 0,
        peakKw: 0,
        peakHour: null,
        cloudAvgPct: null,
        tempMinC: t - 1,
        tempMaxC: t + 1,
    });
/** Dni klímy ob deň pred dneškom. @param {number[]} teploty @param {object} [o] */
const obDen = (teploty, o = {}) => teploty.map((t, i) => denKlimy(addDays(DNES, -1 - 2 * i), { ...o, t }));

test('klíma: strata tepla, základ a rozdiel čidla oproti predpovedi sa naučia z dní (C + T3)', () => {
    const teploty = [5, 0, 1, 3, 4, 6, 7, 8, 10, 12];
    const klima = obDen(teploty);
    // Predpoveď o stupeň chladnejšia, než meria vonkajšia jednotka.
    const snimky = klima.map((k) => snimka(k.d, { t: Number(k.t) - 1 }));
    const n = naucene({ dni: [], snimky, behy: [], today: DNES, od: null, klima });
    const k = /** @type {NonNullable<typeof n.klima>} */ (n.klima);
    assert.equal(k.ua, 0.3);
    assert.equal(k.zaklad, 16);
    assert.equal(k.b, 0);
    assert.equal(k.oprava, 1);
    assert.equal(k.dni, 10);
    assert.deepEqual(k.vcera, [addDays(DNES, -1), 5]);
    // Druhá najväčšia hodina - deň pri 0 °C má všetky hodiny rovnaké, takže aj druhá je z neho.
    assert.equal(k.maxW, Math.round(Math.round(klimaWh(VZOR, 0)) / 24));
    assert.deepEqual(k.body[0], [5, Math.round(klimaWh(VZOR, 5) / 10) / 100]);
    // Predpoveď 4 °C je na čidle 5 °C a včerajšok mal tiež 5 °C - bez posunu, celý deň ako pri stálych 5 °C.
    const days = [denPredpovede(DNES, 4)];
    const kw = klimaKw(n, days, DNES);
    assert.ok(Math.abs(kw.reduce((a, b) => a + b, 0) - klimaWh(k, 5) / 1000) < 0.01);
    assert.deepEqual(klimaKw(n, days, addDays(DNES, 1)), Array(24).fill(0), 'deň, ktorý predpoveď nemá');
    assert.deepEqual(klimaKw(n, [{ ...days[0], tempMinC: null }], DNES), Array(24).fill(0));
    assert.deepEqual(klimaKw(null, days, DNES), Array(24).fill(0));
    const s = domSKlimou(n, days, DNES);
    assert.equal(s[7], Math.round((HOUSE_BASE_KW + kw[7]) * 1000) / 1000);
    assert.deepEqual(domSKlimou(n, null, DNES), domProfil(n, DNES));
    assert.equal(teplotaDna({ tempMinC: 2, tempMaxC: 8 }), 5);
    assert.equal(teplotaDna({ tempMinC: null, tempMaxC: 8 }), null);
    assert.equal(teplotaDna(undefined), null);
});

test('klíma: po hodinách s poklesom COP pri 0 °C, zotrvačnosť domu a strop (C + B + S3)', () => {
    const k = { ...VZOR, vcera: null };
    const n = /** @type {any} */ ({ ...naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null }), klima: k });
    // Hodina o 3:00 je mrazivá: klíma v nej berie viac než cez deň.
    const kw = klimaKw(n, [denPredpovede(DNES, 6, [[3, -2]])], DNES);
    assert.ok(kw[3] > kw[12]);
    // Námraza: pri 0 °C je COP nižší ako pri −5 °C, za stupeň straty pri 0 °C viac elektriny.
    assert.ok(klimaWh(k, 0) / 16 > klimaWh(k, -5) / 21);
    // Zotrvačnosť: po studenom dni z predpovede kúri viac, po teplom menej; bez predošlého dňa nič.
    const sucet = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
    const sam = sucet(klimaKw(n, [denPredpovede(DNES, 5)], DNES));
    const poStudenom = sucet(klimaKw(n, [denPredpovede(addDays(DNES, -1), -5), denPredpovede(DNES, 5)], DNES));
    const poTeplom = sucet(klimaKw(n, [denPredpovede(addDays(DNES, -1), 12), denPredpovede(DNES, 5)], DNES));
    assert.ok(poStudenom > sam && poTeplom < sam);
    // Dnešok bez včerajška v predpovedi berie posledný deň modelu, ale len keď je to naozaj včerajšok.
    const sVcerom = { ...n, klima: { ...k, vcera: [addDays(DNES, -1), -5] } };
    assert.equal(sucet(klimaKw(sVcerom, [denPredpovede(DNES, 5)], DNES)), poStudenom);
    const stareVcera = { ...n, klima: { ...k, vcera: [addDays(DNES, -3), -5] } };
    assert.equal(sucet(klimaKw(stareVcera, [denPredpovede(DNES, 5)], DNES)), sam);
    // Strop: pri −15 °C dom chce 9,3 kW tepla, klíma dá len strop tabuľky; nameraná hodina 3 kW ho zdvihne.
    const mraz = klimaKw(n, [denPredpovede(DNES, -15)], DNES);
    assert.ok(mraz[0] < (0.3 * 31) / 2.5, 'pod stropom');
    assert.ok(klimaKw({ ...n, klima: { ...k, maxW: 3000 } }, [denPredpovede(DNES, -15)], DNES)[0] === 3);
    assert.equal(klimaNestaci(k), -1, 'pri −2 °C chce viac, než tabuľka dovolí');
    assert.equal(klimaNestaci({ ...k, maxW: 5000 }), null);
    assert.equal(klimaNestaci({ ...k, ua: 0 }), null);
});

test('klíma: hodiny z čidla, deň bez čidla berie predpoveď + rozdiel, chladenie nad chladOd, málo dní null', () => {
    const dniK = [
        ...obDen([0, 2, 4, 6, 8]),
        // Bez čidla (výpadok): predpoveď 9 °C + naučený rozdiel 1 °C = 10 °C.
        { ...denKlimy(addDays(DNES, -11), { t: 10 }), t: null, n: 0 },
        // Málo bodov čidla tiež ako bez neho.
        { ...denKlimy(addDays(DNES, -13), { t: 12 }), n: UCENIE_KLIMA.minBodov - 1 },
        // Leto: 26 °C, 4 kWh chladenia.
        denKlimy(addDays(DNES, -15), { t: 26, c: 4000 }),
        // Bez energie sa nepočíta.
        { ...denKlimy(addDays(DNES, -17)), e: null },
    ];
    const snimky = dniK.map((x) => snimka(x.d, { t: (x.t ?? 10) - 1 }));
    // Deň s hodinami čidla: priemer 2 °C, ale hodiny 0 – 11 pri 4 °C a hodina bez bodu = priemer.
    dniK[1] = { ...dniK[1], th: Array.from({ length: 24 }, (_, h) => (h < 12 ? 4 : null)) };
    const n = naucene({ dni: [], snimky, behy: [], today: DNES, od: null, klima: dniK });
    const k = /** @type {NonNullable<typeof n.klima>} */ (n.klima);
    assert.equal(k.dni, 8);
    assert.equal(k.b, 1000, '4 kWh pri 4 °C nad začiatkom chladenia');
    assert.ok(Math.abs(k.ua - 0.3) < 0.03, `ua ${k.ua}`);
    assert.ok(
        k.body.some(([t]) => t === 10),
        'deň bez čidla na predpovedi + rozdiel',
    );
    assert.equal(naucene({ dni: [], snimky, behy: [], today: DNES, od: null, klima: dniK.slice(0, 4) }).klima, null);
    // Bez rozdielu (menej ako minDni dní s čidlom aj predpoveďou) je oprava 0 a deň bez čidla aj snímky vypadne.
    const bezSnimok = naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null, klima: dniK });
    assert.equal(bezSnimok.klima?.oprava, 0);
    assert.equal(bezSnimok.klima?.dni, 6);
    // Teplé dni bez kúrenia a bez hodín: strata 0, strop len z tabuľky.
    const teple = obDen([19, 20, 21, 19, 20], { h: false }).map((x) => ({ ...x, e: 0 }));
    const t = naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null, klima: teple }).klima;
    assert.equal(t?.ua, 0);
    assert.equal(t?.maxW, 0);
});

test('spotreba domu bez klímy (S1): od kd z Workera, pred ním očistená hodinami klímy, deň bez nich vypadne', () => {
    // Dni s klímou: dom 1,5 kW, z toho 1 kW klíma v hodinách 8-16.
    const kH = Array.from({ length: 24 }, (_, h) => (h >= 8 && h <= 16 ? 1000 : 0));
    // Týždeň, aby bolo aspoň UCENIE.minDni pracovných dní.
    const sKlimou = dni(7, (d) => den(d, { dom: 1.5 }));
    const klima = sKlimou.map((x) => ({ ...denKlimy(x.d), h: kH }));
    // Staršie dni bez záznamu klímy: dom s klímou 2 kW - v prísnom režime vypadnú.
    const stare = Array.from({ length: 7 }, (_, i) => den(addDays(DNES, -8 - i), { dom: 2 }));
    const n = naucene({ dni: [...sKlimou, ...stare], snimky: [], behy: [], today: DNES, od: null, klima });
    assert.equal(n.dom.prac[10], 0.5);
    // Deň po nasadení (kd = 0): dom je už bez klímy, nič sa neodpočíta.
    const ciste = dni(7, (d) => ({ ...den(d, { dom: 0.6 }), kd: 0 }));
    const n2 = naucene({ dni: ciste, snimky: [], behy: [], today: DNES, od: null, klima: ciste.map((x) => ({ ...denKlimy(x.d), h: kH })) });
    assert.equal(n2.dom.prac[10], 0.6);
    // Menej čistých dní ako minDni: staré dni sa ešte rátajú.
    const malo = naucene({
        dni: [...sKlimou.slice(0, 2), ...stare],
        snimky: [],
        behy: [],
        today: DNES,
        od: null,
        klima: klima.slice(0, 2),
    });
    assert.ok(malo.dom.prac[10] > 0.5);
    // Bez klímy doma (žiadne jej dni) sa nič nemení.
    assert.equal(naucene({ dni: stare, snimky: [], behy: [], today: DNES, od: null }).dom.prac[10], 2);
});

test('nauceneZ: klíma od Workera v platnom tvare orezaná, poškodená či stará priamka null, starší Worker bez nej', () => {
    const n = naucene({ dni: [], snimky: [], behy: [], today: DNES, od: null, klima: obDen([0, 2, 4, 6, 8]) });
    const z = nauceneZ(JSON.parse(JSON.stringify(n)));
    assert.deepEqual(z?.klima, n.klima);
    const orezane = nauceneZ({ ...n, klima: { ...n.klima, ua: 99, oprava: 20, maxW: -5 } })?.klima;
    assert.deepEqual([orezane?.ua, orezane?.oprava, orezane?.maxW], [UCENIE_KLIMA.maxUa, UCENIE_KLIMA.oprava[1], 0]);
    assert.equal(nauceneZ({ ...n, klima: { ...n.klima, vcera: ['vcera', 1] } })?.klima, null);
    assert.equal(nauceneZ({ ...n, klima: { ...n.klima, vcera: null } })?.klima?.vcera, null);
    assert.equal(nauceneZ({ ...n, klima: { ...n.klima, body: [[1]] } })?.klima, null);
    // Model spred C + B (priamka M2) klímu nemá a Worker aj telefón ho prepočítajú hneď.
    const priamka = { ...n, klima: { a: 600, zaklad: 18, b: 0, oprava: 0, tvar: Array(24).fill(1 / 24), body: [], dni: 5 } };
    assert.equal(nauceneZ(priamka)?.klima, null);
    assert.equal(staraKlima(priamka), true);
    assert.equal(staraKlima(n), false);
    assert.equal(staraKlima({ ...n, klima: null }), false);
    assert.equal(staraKlima(null), false);
    const stary = { ...n, klima: undefined };
    assert.equal(nauceneZ(stary)?.klima, null);
});

test('plán dňa: dom aj s klímou podľa predpovede dňa', () => {
    const now = new Date('2026-09-05T10:00:00+02:00');
    const { forecast } = fixtureData(now);
    const klima = [0, 2, 4, 6, 8].map((t, i) => denKlimy(addDays('2026-09-05', -1 - 2 * i), { t }));
    const ucenie = naucene({ dni: [], snimky: [], behy: [], today: '2026-09-05', od: null, klima });
    const i = { now, site: SITE, plant: PLANT, tariff: TARIFF, loading: false, pv: null, forecast, ucenie };
    assert.deepEqual(dayCtx(i).dom, domSKlimou(ucenie, forecast?.days, '2026-09-05'));
});

test('Nastavenie: klíma v súhrne a graf s krivkou, stropom a vetou, keď je doma a naučená (N2 + S3)', () => {
    const klima = obDen([-2, 0, 2, 4, 6, 8, 10]);
    const n = naucene({ dni: dni(6, (d) => den(d)), snimky: [], behy: [], today: DNES, od: null, klima });
    const k = /** @type {NonNullable<typeof n.klima>} */ (n.klima);
    const s = ucenieSekcia({ ucenie: n, doma: ['klima', 'bojler'], spolocne: true, hranica: null });
    const sh = /** @type {NonNullable<typeof s.suhrn>} */ (s.suhrn);
    assert.match(sh.veta, /koľko berie dom sám, koľko kúri klíma a koľko energie za deň potrebuje bojler\./);
    const riadky = sh.riadky.filter((r) => r.nazov.startsWith('Klíma'));
    assert.deepEqual(
        riadky.map((r) => [r.nazov, r.bez, r.naucene]),
        [
            ['Klíma, vonku 0 °C', '0,0 kWh', UCENIE_TEXTS.suhrn.kwh(klimaWh(k, 0) / 1000)],
            ['Klíma, vonku 10 °C', '0,0 kWh', UCENIE_TEXTS.suhrn.kwh(klimaWh(k, 10) / 1000)],
        ],
    );
    assert.match(sh.pozn, /Klíma: koľko spotrebuje za deň pri tejto priemernej teplote vonku\. Bojler:/);
    const g = /** @type {NonNullable<NonNullable<typeof s.grafy>['klima']>} */ (s.grafy?.klima);
    assert.equal(g.nazov, UCENIE_TEXTS.klima);
    const nestaci = klimaNestaci(k);
    assert.notEqual(nestaci, null, 'dom zo VZOR pri −10 °C klíma neutiahne');
    assert.equal(g.veta, UCENIE_TEXTS.klimaVeta(16, false, nestaci));
    assert.ok(g.strop && g.strop.x > 0);
    assert.equal(g.body.length, 7);
    assert.deepEqual(
        g.os.map((o) => o.t),
        ['-10', '0', '10', '20 °C'],
    );
    assert.equal(g.ciara.split(' ').length, 71, 'krivka po pol stupni od −10 do 25 °C');
    assert.match(UCENIE_TEXTS.klimaVeta(17.5, true), /Nad 17,5 °C klíma nekúri, nad 22 °C chladí\.$/);
    assert.match(UCENIE_TEXTS.klimaVeta(9.5, false, -6), /v lete pribudne chladenie\. Pod −6\u00a0°C klíma nestačí\.$/);
    // Klíma, ktorá stačí všade: bez čiary stropu.
    const silna = ucenieSekcia({ ucenie: { ...n, klima: { ...k, maxW: 9000 } }, doma: ['klima'], spolocne: true, hranica: null });
    assert.equal(silna.grafy?.klima?.strop, null);
    // Bez klímy doma ani riadky, ani graf.
    const bez = ucenieSekcia({ ucenie: n, doma: ['bojler'], spolocne: true, hranica: null });
    assert.equal(bez.grafy?.klima, null);
    assert.ok(!bez.suhrn?.riadky.some((r) => r.nazov.startsWith('Klíma')));
    assert.ok(!bez.suhrn?.veta.includes('klíma'));
});

test('zaznamUcenia: riadok do logu Workera - z čoho sa klíma učí a čo vyšlo', () => {
    const klima = [...obDen([0, 2, 4, 6, 8]), { ...denKlimy(addDays(DNES, -11)), e: null, n: 0, th: Array(24).fill(null) }];
    const snimky = [snimka(klima[0].d, { t: 1 })];
    const n = naucene({ dni: [], snimky, behy: [], today: DNES, od: null, klima });
    const z = zaznamUcenia(n, klima, snimky, true);
    assert.deepEqual(
        { ...z, klima: z.klima && Object.keys(z.klima) },
        {
            pocital: true,
            od: null,
            dni: 0,
            klimaDni: 6,
            sEnergiou: 5,
            sCidlom: 5,
            poHodinach: 1,
            snimky: 1,
            bojler: { pasma: [null, null, null], vsetky: null },
            snimkyKlimy: 1,
            klima: ['ua', 'zaklad', 'maxW', 'oprava', 'dni'],
        },
    );
    assert.equal(zaznamUcenia({ ...n, klima: null }, [], [], false).klima, null);
});
