// Detail dňa na karte 7 dní (docs/navrhy/7dni-detail-dna.html, A): deň po minútach, súčty ako tok iného dňa na karte
// Teraz, dohriatie bojlera zo siete (odhad), pás dní, texty a okrajové stavy. K tomu oprava: iný deň Plánu dňa
// a týždňa na karte Teraz ráta so spotrebou domu svojho dňa (denCtx), nie dneška.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DAYS, ALL_MONTHS, BOJLER, DETAIL_DNA, PLAN_DNA, PLANT, SITE, TARIFF } from '../shared/config.js';
import { forecastDayPlan } from '../shared/day-plan.js';
import { detailGrafPopis, detailKedyText, detailOdcitanie, detailPodnadpis, detailVeta, detailVon } from '../shared/messages.js';
import { dayCtx, denCtx } from '../shared/mozem-jadro.js';
import { planDnaModel } from '../shared/plan-dna.js';
import { detailDna, dohrevZoSiete, GRAF, ikonaDna, odcitanieHodiny, pasDni, sedemDetail, zrazkyDna } from '../shared/sedem-detail.js';
import { spotrebaDna, spotrebicePlanu } from '../shared/spotreba-dna.js';
import { dniTyzdna } from '../shared/tyzden.js';
import { domSKlimou, potrebaBojlera, teplotaDna } from '../shared/ucenie.js';
import { FIXED_NOW, fixtureData, pvAt } from './helpers.js';

const { forecast } = fixtureData();
const VECI = ['pracka', 'umyvacka', 'susicka', 'bojler', 'auto'];
/** Hodiny dňa s tou istou hodnotou. @param {number} kw */
const hodiny = (kw) => Array.from({ length: 24 }, () => kw);
/** Naučený model: dom v pracovný deň a cez víkend, bojler 6 kWh. @param {number} prac @param {number} vik */
const naucene = (prac, vik) =>
    /** @type {import('../shared/ucenie.js').Naucene} */ (
        /** @type {unknown} */ ({
            dni: 20,
            od: null,
            oprava: [],
            dom: { prac: hodiny(prac), vik: hodiny(vik) },
            bojler: { pasma: [null, null, null], vsetky: 6000 },
        })
    );
/** @type {import('../shared/sedem-detail.js').DetailInput} */
const input = {
    now: FIXED_NOW,
    site: SITE,
    plant: PLANT,
    tariff: TARIFF,
    zdroj: null,
    loading: false,
    known: 'elektraren',
    pv: pvAt(FIXED_NOW),
    forecast,
    doma: VECI,
    ucenie: naucene(0.5, 0.4),
};
/** Bojler, ktorý riadi zásuvka (ozval sa pred chvíľou). */
const riadeny = /** @type {import('../shared/bojler.js').BojlerInfo} */ (
    /** @type {unknown} */ ({
        kontaktAt: FIXED_NOW.getTime() - 60000,
        rele: false,
        w: 0,
        prebytokKw: 0,
        prahy: { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw },
        den: null,
        rucne: false,
    })
);
/** Tarifa s jednou cenou celý deň (bez drahého pásma). */
const jedna = /** @type {import('../shared/config.js').Tariff} */ ({
    currency: '€',
    bands: [{ id: 'j', name: 'Cena', level: 'bezna', price: null }],
    schedules: [{ days: ALL_DAYS, months: ALL_MONTHS, changes: [{ from: '00:00', band: 'j' }] }],
});
const blizko = (/** @type {number} */ a, /** @type {number} */ b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('denCtx: iný deň má svoj plán a dom svojho dátumu, živé meranie nevidí', () => {
    const i = { ...input, ucenie: naucene(3, 0.4) };
    const dnes = dayCtx(i);
    const pondelok = denCtx(dnes, i, 2);
    assert.deepEqual(pondelok.dom, domSKlimou(i.ucenie, forecast.days, forecast.days[2].date));
    assert.deepEqual(pondelok.dom, hodiny(3));
    assert.deepEqual(dnes.dom, hodiny(0.4), 'dnes je sobota');
    assert.deepEqual(pondelok.plan, forecastDayPlan(i, 2));
    assert.equal(pondelok.nowMin, 0);
    assert.notEqual(pondelok.zive.nowMin, pondelok.nowMin);
});

test('oprava: týždeň na karte Teraz plánuje iný deň so spotrebou domu toho dňa, nie dneška', () => {
    const i = { ...input, ucenie: naucene(3, 0.4) };
    const dni = dniTyzdna(i, PLAN_DNA.devices);
    assert.deepEqual(dni[0].ctx.dom, hodiny(0.4));
    assert.deepEqual(dni[1].ctx.dom, hodiny(0.4), 'nedeľa');
    assert.deepEqual(dni[2].ctx.dom, hodiny(3), 'pondelok je pracovný deň');
    // So sobotnou spotrebou by sa práčka v pondelok pustila skôr - s pondelkovou neskôr alebo vôbec.
    const sDneskom = dniTyzdna({ ...i, ucenie: naucene(0.4, 0.4) }, PLAN_DNA.devices)[2].slnko.find((r) => r.id === 'pracka');
    const sPondelkom = dni[2].slnko.find((r) => r.id === 'pracka');
    assert.ok(sDneskom);
    assert.ok(!sPondelkom || sPondelkom.start > sDneskom.start, `${sPondelkom?.start} > ${sDneskom.start}`);
});

test('oprava: Plán dňa dá vec na ďalší deň len vtedy, keď sa zmestí pri spotrebe domu toho dňa', () => {
    // Dnes večer nič, nedeľa bez slnka, cez týždeň dom zje všetko slnko - práčka nesmie ísť na pondelok.
    const now = new Date('2026-09-05T20:00:00+02:00');
    const days = forecast.days.map((d, k) =>
        k === 1 ? { ...d, kwhTotal: 0, peakKw: 0, hourly: d.hourly.map((p) => ({ ...p, kw: 0 })) } : d,
    );
    const i = { ...input, now, pv: null, forecast: { ...forecast, days }, ucenie: naucene(12, 0.3) };
    const rows = planDnaModel(i, { devices: PLAN_DNA.devices })?.rows ?? [];
    const inyDen = rows.flatMap((r) => (r.kind === 'later' ? [r.day.index] : []));
    assert.ok(
        inyDen.every((k) => [0, 6].includes(new Date(`${days[k].date}T12:00:00Z`).getUTCDay())),
        `len víkend: ${inyDen}`,
    );
    // So sobotnou spotrebou (bez opravy) by išla na pondelok.
    const bez = planDnaModel({ ...i, ucenie: naucene(0.3, 0.3) }, { devices: PLAN_DNA.devices })?.rows ?? [];
    assert.ok(bez.some((r) => r.kind === 'later' && r.day.index === 2));
});

test('sedemDetail: súčet iného dňa je ten istý ako tok dňa na karte Teraz (spotrebaDna), po častiach', () => {
    for (const b of [null, riadeny]) {
        const i = { ...input, bojler: b };
        const devices = spotrebicePlanu(VECI, b, FIXED_NOW);
        const sd = sedemDetail(i, devices);
        for (const k of [1, 3, 6]) {
            const d = sd.dni[k];
            const s = spotrebaDna(i, forecast.days[k], devices);
            blizko(d.spotreba.spolu, s.spolu);
            blizko(d.spotreba.slnko + d.spotreba.siet + d.spotreba.draha, d.spotreba.spolu);
            const kto = Object.fromEntries(d.kto.map((x) => [x.id, x.kwh]));
            blizko(kto.bojler, potrebaBojlera(i.ucenie, teplotaDna(forecast.days[k])) / 1000);
            blizko(kto.dom, s.dom);
            blizko(kto.spotrebice, s.spotrebice);
            assert.equal(d.pol.length, 48);
        }
    }
});

test('sedemDetail: os jedna pre celý týždeň, nad každou polhodinou a jasnou oblohou, krok mriežky', () => {
    const sd = sedemDetail(input, VECI);
    const najviac = Math.max(...sd.dni.flatMap((d) => d.pol.flatMap((p) => [p.vyroba, p.spotreba])));
    assert.ok(sd.maxKw >= najviac);
    assert.ok(sd.maxKw >= Math.max(...forecast.days.flatMap((d) => d.hourly.map((h) => h.clearKw))));
    assert.ok(DETAIL_DNA.krokyKw.includes(sd.krok));
    assert.ok(sd.maxKw / sd.krok <= DETAIL_DNA.ciar);
    const g = detailDna(input, sd, 3).graf;
    assert.equal(g.ciary.length, sd.maxKw / sd.krok);
    assert.match(g.ciary[g.ciary.length - 1].text, / kW$/);
    assert.equal(g.stlpce.length, 48);
    assert.equal(g.tuk.length, 24);
    assert.equal(g.bloky.length, 8);
    assert.equal(g.h, GRAF.hore + GRAF.vyska + GRAF.spodok);
    // Stĺpec: slnko dole, nad ním sieť; výroba navyše len keď je výroby viac ako spotreby.
    const poludnie = g.stlpce[24];
    assert.equal(poludnie.casti[0].tone, 'slnko');
    assert.ok(poludnie.casti.some((c) => c.tone === 'navyse'));
    assert.ok(
        g.stlpce[4].casti.every((c) => c.tone !== 'slnko'),
        'v noci nič zo slnka',
    );
    assert.ok(g.jasna.startsWith('M'));
});

test('detailDna: dnešok - teraz v grafe, nabehlo a predpoveď, hodiny, ktoré prešli, nameraný dom', () => {
    const sd = sedemDetail(input, VECI);
    const d = detailDna(input, sd, 0);
    assert.equal(d.title, 'Dnes 5.9.');
    assert.match(d.veta, /^Už nabehlo 31,7 kWh, predpoveď na celý deň je 61,4\. Slnko pokryje \d+ % dňa, asi \d+ z \d+ kWh\.$/);
    assert.ok(d.graf.teraz !== null && d.graf.teraz > 0);
    assert.match(d.velke, /^\d+,\d$/);
    assert.equal(detailDna(input, sd, 3).graf.teraz, null);
    // História Workera: hodiny pred 13:00 sú namerané, ďalšie naučené.
    const h = hodiny(5);
    const zHistorie = sedemDetail({ ...input, domDnes: { d: '2026-09-05', h } }, VECI);
    const ranna = zHistorie.dni[0].pol[2 * 4];
    const poobede = zHistorie.dni[0].pol[2 * 20];
    blizko(ranna.spotreba - sd.dni[0].pol[8].spotreba, 4.6);
    blizko(poobede.spotreba, sd.dni[0].pol[40].spotreba);
    // História z iného dňa sa nepoužije.
    assert.deepEqual(sedemDetail({ ...input, domDnes: { d: '2026-09-04', h } }, VECI).dni[0].pol, sd.dni[0].pol);
});

test('detailDna: kedy čo zapnúť - dnes podľa Plánu dňa aj s tým, čo beží; iný deň ako karta Teraz', () => {
    const bezi = [{ id: 'pracka', d: '2026-09-05', m: 12 * 60, k: 14 * 60 }];
    const sd = sedemDetail({ ...input, bezi }, VECI);
    const dnes = detailDna({ ...input, bezi }, sd, 0).kedy;
    assert.match(dnes.find((k) => k.id === 'pracka')?.text ?? '', /^beží od 12:00/);
    assert.ok(dnes.every((k) => k.id !== 'bojler'));
    const sobota = detailDna(input, sd, 3).kedy;
    assert.deepEqual(
        sobota.map((k) => k.meno),
        ['Umývačka', 'Práčka', 'Sušička'].filter((m) => sobota.some((k) => k.meno === m)),
    );
    assert.ok(
        sobota.every((k) => /^\d\d:\d\d – \d\d:\d\d · /.test(k.text)),
        JSON.stringify(sobota),
    );
    // Bez spotrebičov doma nie je čo radiť.
    assert.deepEqual(detailDna(input, sedemDetail(input, []), 3).kedy, []);
});

test('detailDna: spotreba po zdrojoch, čo koľko minie, auto, počasie podrobne', () => {
    const sd = sedemDetail(input, VECI);
    const d = detailDna(input, sd, 3);
    assert.deepEqual(
        d.spotreba.zdroje.map((z) => z.k),
        ['slnko', 'siet', 'draha'],
    );
    blizko(
        d.spotreba.zdroje.reduce((a, z) => a + z.podiel, 0),
        100,
        0.2,
    );
    assert.equal(d.kto[0].sirka, 100);
    assert.ok(d.kto.every((k, j) => j === 0 || k.kwh <= d.kto[j - 1].kwh));
    assert.ok(d.spotreba.auto !== null && d.spotreba.auto > 0);
    assert.deepEqual(
        d.pocasie.map((p) => p.k),
        ['Východ a západ', 'Oblačnosť', 'Zrážky', 'Jasná obloha by dala'],
    );
    assert.match(d.popis, /^Výroba a spotreba po polhodinách\. Výroba najviac \d+,\d kW o \d\d:\d\d\./);
    // Bez auta doma riadok nie je.
    assert.equal(detailDna(input, sedemDetail({ ...input, doma: ['pracka'] }, ['pracka']), 3).spotreba.auto, null);
});

test('detailDna: okrajové stavy - typická strecha, tarifa bez drahej siete, predpoveď z cache bez teploty a vlhkosti', () => {
    const typ = { ...input, known: /** @type {const} */ ('poloha') };
    const t = detailDna(typ, sedemDetail(typ, VECI), 2);
    assert.match(t.sub, / · typická strecha$/);
    assert.equal(t.odhad, true);
    const bezVt = { ...input, tariff: jedna };
    const v = detailDna(bezVt, sedemDetail(bezVt, VECI), 3);
    assert.deepEqual(
        v.spotreba.zdroje.map((z) => z.k),
        ['slnko', 'siet'],
    );
    const stara = {
        ...forecast,
        days: forecast.days.map((d) => ({
            ...d,
            tempMinC: null,
            tempMaxC: null,
            hourly: d.hourly.map(({ hour, kw, cloud, clearKw }) => ({ hour, kw, cloud, clearKw })),
        })),
    };
    const s = { ...input, forecast: stara };
    const o = detailDna(s, sedemDetail(s, VECI), 2);
    assert.ok(o.graf.bloky.every((b) => b.teplota === null));
    assert.deepEqual(
        o.pocasie.map((p) => p.k),
        ['Východ a západ', 'Oblačnosť', 'Jasná obloha by dala'],
    );
    assert.equal(o.sub, 'zamračené');
    assert.equal(pasDni(sedemDetail(s, VECI), 2)[2].teploty, null);
    assert.match(pasDni(sedemDetail(s, VECI), 2)[2].label, /^Po, Pondelok 7\.9\./);
    // Bez učenia dom ide z HOUSE_BASE_KW, bojler z predvolenej potreby - detail aj tak počíta.
    const bez = { ...input, ucenie: null };
    assert.ok(detailDna(bez, sedemDetail(bez, VECI), 3).kto.length >= 2);
});

test('pasDni: skratka, ikona, najvyššia a najnižšia teplota a znenie pre čítačku od toho, čo je vidno', () => {
    const p = pasDni(sedemDetail(input, VECI), 2);
    assert.equal(p.length, 7);
    assert.equal(p[2].current, true);
    assert.equal(p[2].ikona, 'dazd');
    assert.equal(p[2].label, `Po ${p[2].teploty?.max} ${p[2].teploty?.min}, Pondelok 7.9., dážď`);
    assert.deepEqual(p[0].teploty, {
        max: `${Math.round(Number(forecast.days[0].tempMaxC))}°`,
        min: `${Math.round(Number(forecast.days[0].tempMinC))}°`,
    });
});

test('zrážky a ikony: dážď v mm, sneh v hodinách, ikona dňa od prahu, bez oblačnosti nič', () => {
    const den = forecast.days[0];
    const hod = (/** @type {object} */ o) => den.hourly.map((h, k) => (k >= 10 && k < 14 ? { ...h, ...o } : h));
    assert.deepEqual(zrazkyDna({ ...den, hourly: hod({ precip: 'dazd', mm: 1 }) }), { mm: 4, snehHod: 0, znamy: true });
    assert.equal(ikonaDna({ ...den, hourly: hod({ precip: 'dazd', mm: 1 }) }), 'dazd');
    assert.equal(ikonaDna({ ...den, hourly: hod({ precip: 'dazd', mm: 0.5 }) }), 'jasno');
    assert.equal(ikonaDna({ ...den, hourly: hod({ precip: 'sneh' }) }), 'sneh');
    assert.equal(ikonaDna({ ...den, cloudAvgPct: null }), null);
    assert.equal(
        zrazkyDna({ ...den, hourly: den.hourly.map(({ hour, kw, cloud, clearKw }) => ({ hour, kw, cloud, clearKw })) }).znamy,
        false,
    );
});

test('dohrevZoSiete: celá energia v najlacnejších štvrťhodinách mimo drahej siete, pred termínom, neskôr', () => {
    const plan = forecastDayPlan(input, 3);
    const nic = Array.from({ length: 1440 }, () => 0);
    const out = dohrevZoSiete(plan, nic, 3, 2, 18 * 60);
    blizko(out.reduce((a, b) => a + b, 0) / 60, 3);
    assert.ok(out.every((kw, m) => kw === 0 || plan[Math.floor(m / 15)].level !== 'draha'));
    // Jedna cena celý deň: posledné štvrťhodiny pred termínom 18:00.
    const jednaPlan = forecastDayPlan({ ...input, tariff: jedna }, 3);
    const j = dohrevZoSiete(jednaPlan, nic, 1, 2, 18 * 60);
    assert.deepEqual(
        j.flatMap((kw, m) => (kw > 0 ? [m] : [])),
        Array.from({ length: 30 }, (_, k) => 17 * 60 + 30 + k),
    );
    // Štvrťhodiny, keď hreje zo slnka, vynechá.
    const hreje = nic.map((_, m) => (m >= 17 * 60 + 45 && m < 18 * 60 ? 2 : 0));
    assert.equal(dohrevZoSiete(jednaPlan, hreje, 0.5, 2, 18 * 60)[17 * 60 + 50], 0);
});

test('odcitanieHodiny: bez hodiny výzva, s hodinou jej čísla v tóne', () => {
    const sd = sedemDetail(input, VECI);
    assert.deepEqual(odcitanieHodiny(sd, 3, null), { nadpis: '', text: 'ťukni na hodinu' });
    assert.equal(odcitanieHodiny(sd, 3, null, 'slusny').text, 'ťuknite na hodinu');
    const h = odcitanieHodiny(sd, 3, 12);
    assert.equal(h.nadpis, '12 – 13 h');
    assert.match(h.text, /^slnko \d+,\d · dom \d+,\d · do siete \d+,\d kW$/);
    assert.match(odcitanieHodiny(sd, 3, 2).text, /zo siete/);
});

test('texty detailu dňa', () => {
    assert.equal(detailPodnadpis({ word: 'zamračené', tmin: 8.4, tmax: 11, mm: 3.6, sneh: false }), 'zamračené · 8° až 11° · dážď 4 mm');
    assert.equal(detailPodnadpis({ word: null, tmin: -2, tmax: 1, mm: 0, sneh: true }), '−2° až 1° · sneh');
    assert.equal(detailPodnadpis({ word: 'jasno', tmin: null, tmax: null, mm: 0.3, sneh: false }), 'jasno');
    assert.equal(detailVeta({ slnko: 10.6, spolu: 35.8 }), 'Slnko pokryje 30 % dňa, asi 11 z 36 kWh.');
    assert.equal(detailVeta({ slnko: 0, spolu: 0 }), 'Slnko pokryje 0 % dňa, asi 0 z 0 kWh.');
    assert.equal(detailVon(1.7), 'Do siete pôjde asi 1,7 kWh.');
    assert.equal(detailVon(1.7, { dnes: true }), 'Do siete dnes pôjde spolu asi 1,7 kWh.');
    assert.equal(detailVon(8.6, { cele: true }), 'Do siete pôjde asi 9 kWh.');
    assert.equal(detailVon(0.2), 'Do siete nepôjde takmer nič.');
    assert.deepEqual(detailOdcitanie({ hod: 9, vyroba: 0.4, spotreba: 1.2, slnko: 0.4 }), {
        nadpis: '9 – 10 h',
        text: 'slnko 0,4 · dom 1,2 · zo siete 0,8 kW',
    });
    /** @type {import('../shared/sedem-detail.js').KedyVec} */
    const k = { id: 'pracka', meno: 'Práčka', od: 645, do: 765, den: null, zdroj: 'slnko', stav: 'plan' };
    assert.equal(detailKedyText(k), '10:45 – 12:45 · zo slnka');
    assert.equal(detailKedyText({ ...k, den: 'Piatok', zdroj: 'cast' }), 'Piatok 10:45 · časť zo slnka');
    assert.equal(detailKedyText({ ...k, stav: 'bezi', zdroj: 'lacna' }), 'beží od 10:45 · lacná sieť');
    assert.equal(detailKedyText({ ...k, stav: 'dobehol' }), '10:45 – 12:45 · dobehlo');
    assert.equal(detailKedyText({ ...k, do: 1440, zdroj: 'draha' }), '10:45 – 24:00 · drahá sieť');
    assert.equal(detailKedyText({ ...k, od: null, do: null, zdroj: null }), 'kedykoľvek · sieť');
    assert.equal(detailKedyText({ ...k, stav: 'nie' }), 'tento týždeň nie');
    assert.equal(
        detailGrafPopis({ maxKw: 3.6, maxOd: 750, slnko: ['10:00 – 13:30'], draha: ['07:30 – 08:30'] }),
        'Výroba a spotreba po polhodinách. Výroba najviac 3,6 kW o 12:30. Slnko pokryje celú spotrebu 10:00 – 13:30. Drahá sieť 07:30 – 08:30.',
    );
    assert.equal(
        detailGrafPopis({ maxKw: 0, maxOd: 0, slnko: [], draha: [] }),
        'Výroba a spotreba po polhodinách. Výroba takmer žiadna. Celú spotrebu slnko nepokryje v žiadnej polhodine.',
    );
});
