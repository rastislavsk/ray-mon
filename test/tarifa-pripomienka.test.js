import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TARIFF } from '../shared/config.js';
import {
    datumText,
    doplnPotvrdenie,
    potvrdCeny,
    pripomienkaCien,
    textBubliny,
    textNastavenia,
    textPripomienky,
    textTerminu,
    zvoneniaCien,
} from '../shared/tarifa-pripomienka.js';
import { prazdneZlozky } from '../shared/tarifa-ceny.js';

/** Tarifa s cenami. @param {object} [x] @returns {import('../shared/config.js').Tariff} */
const sCenami = (x = {}) => ({ ...TARIFF, bands: TARIFF.bands.map((b) => ({ ...b, price: 0.2 })), ...x });

test('pripomienka: týždeň pred koncom obdobia, v deň konca a týždeň po ňom', () => {
    const t = sCenami({ zuctovanie: '2026-03-31', potvrdene: '2026-12-02' });
    const p = pripomienkaCien(t, '2026-12-02');
    assert.deepEqual(p, { koniec: '2027-03-31', terminy: ['2027-03-24', '2027-03-31', '2027-04-07'], stupen: 0 });
    assert.equal(pripomienkaCien(t, '2027-03-24')?.stupen, 1);
    assert.equal(pripomienkaCien(t, '2027-03-31')?.stupen, 2);
    assert.equal(pripomienkaCien(t, '2027-04-07')?.stupen, 3);
    assert.equal(pripomienkaCien(t, '2027-09-01')?.stupen, 3, 'bez potvrdenia ostáva po poslednej');
});

test('pripomienka: potvrdenie po prvej pripomienke zruší ten rok, ďalšia o rok', () => {
    const t = sCenami({ zuctovanie: '2026-03-31', potvrdene: '2027-03-26' });
    assert.equal(pripomienkaCien(t, '2027-03-31')?.koniec, '2028-03-31');
    assert.equal(pripomienkaCien(t, '2027-03-31')?.stupen, 0);
    // Potvrdené presne v deň prvej pripomienky: tá sa tiež počíta ako vybavená.
    assert.equal(pripomienkaCien(sCenami({ zuctovanie: '2026-03-31', potvrdene: '2027-03-24' }), '2027-03-24')?.koniec, '2028-03-31');
    // Starý koniec obdobia, potvrdenie o niekoľko rokov neskôr.
    assert.equal(pripomienkaCien(sCenami({ zuctovanie: '2019-06-30', potvrdene: '2026-12-02' }), '2026-12-02')?.koniec, '2027-06-30');
});

test('pripomienka bez konca obdobia: výročie potvrdenia (F1)', () => {
    const p = pripomienkaCien(sCenami({ potvrdene: '2026-12-02' }), '2027-11-25');
    assert.deepEqual(p, { koniec: '2027-12-02', terminy: ['2027-11-25', '2027-12-02', '2027-12-09'], stupen: 1 });
});

test('pripomienka: 29. 2. v nepriestupnom roku je 28. 2.; bez cien či bez potvrdenia nič', () => {
    assert.equal(pripomienkaCien(sCenami({ zuctovanie: '2024-02-29', potvrdene: '2026-12-02' }), '2026-12-02')?.koniec, '2027-02-28');
    assert.equal(pripomienkaCien(TARIFF, '2026-12-02'), null);
    assert.equal(pripomienkaCien(sCenami(), '2026-12-02'), null);
    assert.equal(pripomienkaCien({ ...TARIFF, bands: [], potvrdene: '2026-12-02' }, '2026-12-02'), null);
});

test('potvrdCeny: deň potvrdenia; odber z faktúry či z merania, ktoré už nebeží, dostane dnešok', () => {
    assert.equal(potvrdCeny(sCenami(), '2026-12-02').potvrdene, '2026-12-02');
    assert.equal(potvrdCeny(TARIFF, '2026-12-02'), TARIFF, 'tarifa bez cien');
    const z = { ...prazdneZlozky(), odber: 7892, odberZ: 'huawei-northbound', odberD: '2026-11-01' };
    const preslo = potvrdCeny(sCenami({ zlozky: z }), '2026-12-02');
    assert.deepEqual([preslo.zlozky?.odberZ, preslo.zlozky?.odberD], ['faktura', '2026-12-02']);
    const meria = potvrdCeny(sCenami({ zlozky: z }), '2026-12-02', true);
    assert.deepEqual([meria.zlozky?.odberZ, meria.zlozky?.odberD], ['huawei-northbound', '2026-11-01']);
    const prazdne = potvrdCeny(sCenami({ zlozky: prazdneZlozky() }), '2026-12-02');
    assert.equal(prazdne.zlozky?.odberZ, undefined);
});

test('doplnPotvrdenie: stará tarifa s cenami dostane dnešok, inak nič', () => {
    assert.equal(doplnPotvrdenie(sCenami(), '2026-12-02')?.potvrdene, '2026-12-02');
    assert.equal(doplnPotvrdenie(sCenami({ potvrdene: '2026-01-01' }), '2026-12-02'), null);
    assert.equal(doplnPotvrdenie(TARIFF, '2026-12-02'), null);
});

test('texty pripomienky: oznámenia, bublina, Nastavenie a veta pod Vyúčtovaním', () => {
    assert.equal(datumText('2027-03-31'), '31. 3.');
    assert.equal(datumText('2027-03-31', true), '31. 3. 2027');
    assert.deepEqual(textPripomienky(0, '2027-03-31'), {
        title: 'Blíži sa vyúčtovanie elektriny',
        body: 'Zúčtovacie obdobie končí 31. 3. Ak už poznáš nové ceny, prepíš ich v appke.',
    });
    assert.equal(textPripomienky(1, '2027-03-31').title, 'Zúčtovacie obdobie dnes končí');
    assert.match(textPripomienky(2, '2027-03-31').body, /Od zúčtovania 31\. 3\. si ceny v appke nepotvrdil/);
    const p = /** @type {import('../shared/tarifa-pripomienka.js').Pripomienka} */ ({
        koniec: '2027-03-31',
        terminy: ['2027-03-24', '2027-03-31', '2027-04-07'],
        stupen: 0,
    });
    assert.equal(textBubliny({ ...p, stupen: 1 }), 'Zúčtovacie obdobie končí 31. 3. Platia ceny ešte?');
    assert.equal(textBubliny({ ...p, stupen: 2 }), 'Zúčtovacie obdobie dnes končí. Platia ceny ešte?');
    assert.match(textBubliny({ ...p, stupen: 3 }), /od zúčtovania 31\. 3\. nepotvrdil/);
    assert.deepEqual(textNastavenia({ ...p, stupen: 1 }), { text: 'Blíži sa zúčtovanie 31. 3., skontroluj ceny', tone: 'stale' });
    assert.deepEqual(textNastavenia({ ...p, stupen: 3 }), { text: 'Ceny nie sú nové po zúčtovaní 31. 3.', tone: 'off' });
    assert.equal(textNastavenia(p), null);
    assert.equal(textNastavenia(null), null);
    assert.equal(textTerminu(p), 'Najbližšie zúčtovanie je 31. 3. 2027, appka ti 24. 3. pripomenie skontrolovať ceny.');
    assert.equal(textTerminu({ ...p, stupen: 2 }), 'Zúčtovanie 31. 3. 2027: skontroluj ceny a ulož ich, ďalšia pripomienka príde o rok.');
    assert.equal(textTerminu(null), null);
});

test('zvoneniaCien: budúce termíny o 9:00 miestneho času s textom, bez pripomienky prázdne', () => {
    const t = sCenami({ zuctovanie: '2026-03-31', potvrdene: '2026-12-02' });
    const z = zvoneniaCien(t, new Date('2026-12-02T12:00:00Z'), '2026-12-02', 'Europe/Bratislava');
    assert.deepEqual(
        z.map((x) => x.at),
        ['2027-03-24T08:00:00.000Z', '2027-03-31T07:00:00.000Z', '2027-04-07T07:00:00.000Z'],
    );
    assert.equal(z[0].title, 'Blíži sa vyúčtovanie elektriny');
    // V deň druhej pripomienky po 9:00 ostáva len tretia.
    const neskor = zvoneniaCien(t, new Date('2027-03-31T10:00:00Z'), '2027-03-31', 'Europe/Bratislava');
    assert.deepEqual(
        neskor.map((x) => x.title),
        ['Ceny elektriny ešte nie sú nové'],
    );
    assert.deepEqual(zvoneniaCien(TARIFF, new Date(), '2026-12-02', 'Europe/Bratislava'), []);
});
