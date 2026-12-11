// Nastavenie › Čo máš doma › Zásuvky (docs/navrhy/spotrebice-vlastne.html, Kolo 4): riadok, okno so zoznamom a okno jednej zásuvky.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZASUVKY } from '../shared/config.js';
import { domaSekcia, nsOkno, zamknuteVeci } from '../shared/nastavenie-doma.js';
import { klucOkna, stavVlastnej, ZASUVKY_NAST_TEXTS, zasuvkaOkno, zasuvkySekcia } from '../shared/nastavenie-zasuvky.js';
import { ZASUVKA_NAST_TEXTS } from '../shared/nastavenie-zasuvka.js';

const NOW = new Date('2026-12-11T11:00:00Z'); // 12:00 v Bratislave
const MIN = 60 * 1000;
const TZ = 'Europe/Bratislava';
const T = ZASUVKY_NAST_TEXTS;

/** @param {string} k @param {string} n @param {number | null} at @param {number} [w] */
const zas = (k, n, at, w = 0) => ({ k, n, od: 0, at, w, body: [], dnes: null, dni: [] });
const ZOZNAM = [
    zas('aaaa0001', 'Pekáreň', NOW.getTime() - MIN, 620),
    zas('aaaa0002', 'Kávovar', NOW.getTime() - 4 * 60 * MIN),
    zas('aaaa0003', 'TV', null),
];
const UI = { uklada: false, chyba: null, pridana: null, zmaz: null };

/** @param {any} [patch] @returns {any} */
const stav = (patch = {}) => ({
    zdroj: { sposob: 'huawei-northbound' },
    doma: ['zasuvky'],
    now: NOW,
    site: { timezone: TZ },
    voice: 'drzy',
    appSheet: null,
    bojler: null,
    bojlerSkript: { stav: 'nic', text: '', schranka: false },
    vlastne: ZOZNAM,
    zasuvkyUi: UI,
    ...patch,
});

test('stavVlastnej a klucOkna: ozvala sa s príkonom, mlčí, ešte nie; okno zv:<kľúč>', () => {
    assert.deepEqual(stavVlastnej(ZOZNAM[0], NOW, TZ), { tone: 'ok', text: 'ozvala sa o 11:59 · 620 W' });
    assert.deepEqual(stavVlastnej(ZOZNAM[1], NOW, TZ), { tone: 'stale', text: 'neozýva sa od 08:00' });
    assert.deepEqual(stavVlastnej({ ...ZOZNAM[1], at: NOW.getTime() - 26 * 60 * MIN }, NOW, TZ).text, 'neozýva sa od 10. 12. 10:00');
    assert.deepEqual(stavVlastnej(ZOZNAM[2], NOW, TZ), { tone: 'wait', text: T.nikdy });
    assert.equal(klucOkna('zv:aaaa0001'), 'aaaa0001');
    assert.equal(klucOkna('zasuvky'), null);
    assert.equal(klucOkna(null), null);
    assert.equal(nsOkno('zv:aaaa0001'), 'zv:aaaa0001');
    assert.equal(nsOkno('zasuvky'), 'zasuvky');
    assert.equal(nsOkno('zv:X'), null);
    assert.equal(nsOkno(5), null);
});

test('Čo máš doma: riadok Zásuvky s počtom a tichou, okno aj bez zásuvky, zamknutý kým sa niektorá ozýva', () => {
    const z = (/** @type {any} */ s) => domaSekcia(s, 'Čo máš doma').veci.find((/** @type {any} */ v) => v.id === 'zasuvky');
    assert.deepEqual([z(stav()).okno, z(stav()).suhrn], ['zasuvky', { tone: 'stale', text: '3 · Kávovar sa neozýva' }]);
    assert.equal(domaSekcia(stav(), 'x').hint, 'Zásuvky sa neozýva', 'jediná vec, ktorá mlčí');
    assert.deepEqual(zamknuteVeci(stav()), { zasuvky: 'ozývajú sa' });
    const dveTiche = stav({ vlastne: [ZOZNAM[1], { ...ZOZNAM[1], k: 'aaaa0009', n: 'Xbox' }] });
    assert.equal(z(dveTiche).suhrn.text, '2 · 2 sa neozývajú');
    assert.deepEqual(zamknuteVeci(dveTiche), {});
    const ticho = stav({ vlastne: [ZOZNAM[2]] });
    assert.deepEqual(z(ticho).suhrn, { tone: '', text: '1' });
    // Bez zásuvky: okno, aby sa dalo pridať; vypnuté či iný zdroj okno nemá.
    assert.deepEqual([z(stav({ vlastne: null })).okno, z(stav({ vlastne: null })).suhrn], ['zasuvky', null]);
    assert.equal(z(stav({ doma: [], vlastne: [] })).okno, null);
    assert.equal(z(stav({ zdroj: { sposob: 'huawei-kiosk' } })).okno, null);
    // Vypnúť sa nedá, aj keď okno nie je (iný zdroj) - riadok povie prečo.
    assert.deepEqual(z(stav({ doma: [], zdroj: { sposob: 'huawei-kiosk' } })).suhrn, { tone: '', text: 'ozývajú sa' });
});

test('okno Zásuvky: zoznam s oknami, pridanie kým nie je plný, správy', () => {
    const m = /** @type {any} */ (domaSekcia(stav({ appSheet: 'zasuvky' }), 'x').okno);
    assert.equal(m.title, 'Zásuvky');
    assert.equal(m.vlastna, null);
    assert.deepEqual(
        m.zasuvky.polozky.map((/** @type {any} */ p) => [p.n, p.okno, p.stav.tone]),
        [
            ['Pekáreň', 'zv:aaaa0001', 'ok'],
            ['Kávovar', 'zv:aaaa0002', 'stale'],
            ['TV', 'zv:aaaa0003', 'wait'],
        ],
    );
    assert.equal(m.zasuvky.ziadna, '');
    assert.equal(m.zasuvky.pridat.tlacidlo, T.pridat);
    assert.equal(m.zasuvky.sprava, null);
    const prazdne = zasuvkySekcia(stav({ vlastne: null, zasuvkyUi: undefined }));
    assert.equal(prazdne.ziadna, T.ziadna);
    const plny = zasuvkySekcia(stav({ vlastne: Array.from({ length: ZASUVKY.max }, (_, i) => zas(`k000000${i}`, `Z${i}`, null)) }));
    assert.deepEqual([plny.pridat, plny.plny], [null, T.plny]);
    assert.deepEqual(zasuvkySekcia(stav({ zasuvkyUi: { ...UI, uklada: true } })).sprava, { text: T.uklada, chyba: false });
    assert.deepEqual(zasuvkySekcia(stav({ zasuvkyUi: { ...UI, chyba: 'meno' } })).sprava, { text: T.chyba.meno, chyba: true });
    assert.deepEqual(zasuvkySekcia(stav({ zasuvkyUi: { ...UI, pridana: 'Rúra' } })).sprava, {
        text: 'Zásuvka Rúra je pridaná. Ťukni na ňu a skopíruj skript.',
        chyba: false,
    });
    const vy = zasuvkySekcia(stav({ voice: 'slusny', zasuvkyUi: { ...UI, chyba: 'siet' } }));
    assert.match(vy.sprava?.text ?? '', /Skúste/);
    assert.match(vy.pridat?.pozn ?? '', /uvidíte/);
});

test('okno jednej zásuvky: stav, meno, skript, odstránenie s otázkou; zásuvka mimo zoznamu nič', () => {
    const o = /** @type {any} */ (domaSekcia(stav({ appSheet: 'zv:aaaa0001' }), 'x').okno);
    assert.equal(o.id, 'zv:aaaa0001');
    assert.equal(o.title, 'Pekáreň');
    assert.equal(o.zasuvky, null);
    const v = o.vlastna;
    assert.deepEqual(
        [v.k, v.meno, v.stav.tone, v.tlacidlo, v.robim, v.skriptSprava, v.skript, v.naozaj, v.sprava],
        ['aaaa0001', 'Pekáreň', 'ok', ZASUVKA_NAST_TEXTS.tlacidlo[0], false, null, '', null, null],
    );
    assert.equal(v.kroky.length, T.kroky.length);
    const rucne = zasuvkaOkno(stav({ appSheet: 'zv:aaaa0001', vlastnaSkript: { stav: 'hotovo', text: 'var X', schranka: false } }));
    assert.deepEqual([rucne?.skript, rucne?.skriptSprava?.chyba], ['var X', false]);
    const chyba = zasuvkaOkno(stav({ appSheet: 'zv:aaaa0001', vlastnaSkript: { stav: 'chyba', text: '', schranka: false } }));
    assert.equal(chyba?.skriptSprava?.chyba, true);
    const zmaz = zasuvkaOkno(stav({ appSheet: 'zv:aaaa0001', zasuvkyUi: { ...UI, zmaz: 'aaaa0001', chyba: 'nie' } }));
    assert.deepEqual(zmaz?.naozaj, { text: T.naozaj, potvrdit: T.potvrdit, zrusit: T.zrusit });
    assert.deepEqual(zmaz?.sprava, { text: T.chyba.nie, chyba: true });
    assert.deepEqual(zasuvkaOkno(stav({ appSheet: 'zv:aaaa0001', zasuvkyUi: { ...UI, uklada: true } }))?.sprava, {
        text: T.uklada,
        chyba: false,
    });
    // Odstránená zásuvka (či zlý kľúč) okno nemá; okno Zásuvky pri vypnutých zásuvkách tiež nie.
    assert.equal(domaSekcia(stav({ appSheet: 'zv:bbbb0001' }), 'x').okno, null);
    assert.equal(domaSekcia(stav({ appSheet: 'zasuvky', doma: [], vlastne: [] }), 'x').okno, null);
    assert.equal(zasuvkaOkno(stav({ appSheet: 'zasuvky' })), null);
});

test('okno zásuvky: riadok Učenie - celé dni merania, potom z koľkých dní je naučená', () => {
    const den = (/** @type {string} */ d) => ({ d, wh: 100, s: 0 });
    // Pribudla 9. 12. (od: 0 je 1. 1. 1970 - všetky dni celé), preto vlastné `od`.
    const od = Date.parse('2026-12-09T10:00:00Z');
    const z = { ...ZOZNAM[0], od, dni: [den('2026-12-09'), den('2026-12-10')] };
    const okno = (/** @type {any} */ patch) => zasuvkaOkno(stav({ appSheet: 'zv:aaaa0001', vlastne: [z], ...patch }));
    assert.equal(okno({})?.ucenieLabel, T.ucenie);
    assert.equal(okno({})?.ucenie, T.ucenieDni(1), 'deň, keď pribudla, nie je celý');
    const vela = { ...z, od: 0, dni: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'].map(den) };
    assert.equal(okno({ vlastne: [vela] })?.ucenie, T.ucenieDni(ZASUVKY.ucenieDni), 'najviac 3 z 3, kým model nepríde');
    const ucenie = { zasuvky: [{ k: 'aaaa0001', dni: 4, prac: [], vik: [], podiel: { prac: 1, vik: 1 } }] };
    assert.equal(okno({ ucenie })?.ucenie, T.naucene(4));
});
