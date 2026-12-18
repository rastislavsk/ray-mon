// Detail dňa na karte 7 dní (docs/navrhy/7dni-detail-dna.html, A „Z čoho dom v ten deň žije“, 16. 12. 2026): pás 7 dní,
// výroba dňa s vetou, koľko z dňa pokryje slnko, graf 0 – 24 h po polhodinách (spotreba zo slnka, zo siete a z drahej
// siete, výroba navyše, jasná obloha), spotreba po zdrojoch, čo koľko minie, kedy čo zapnúť a počasie podrobne.
//
// Deň po minútach: výroba je plán dňa (pri dnešku nameraná krivka, potom predpoveď s učením), spotreba je dom
// s klimatizáciou toho dňa (domSKlimou; dnešok v hodinách, ktoré prešli, z histórie Workera, ak ju appka má), spotrebiče
// Plánu dňa v časoch, ktoré im plán dá (iný deň ako na karte Teraz: najlepsiDen + nudzoveCasy), a bojler. Slnko pokryje
// v každej minúte, čo stihne, zvyšok ide zo siete a podľa pásma tarify z drahej. Súčty iného dňa sú tie isté ako tok dňa
// na karte Teraz (spotrebaDna). Čisté funkcie, čas aj dáta prichádzajú v parametroch.

import { autoDna } from './auto-slnko.js';
import { BOJLER_TERMIN, DETAIL_DNA, MINUTES_PER_DAY, POCASIE, PRICE_LEVELS, TARIFF_LIMITS, TYZDEN } from './config.js';
import { dayNameShort, fmt1, minutesToTimeStr, weekDayLong } from './format.js';
import {
    detailGrafPopis,
    detailKedyText,
    detailNabehlo,
    detailOdcitanie,
    detailPodnadpis,
    detailVeta,
    detailVon,
    SKY_WORDS,
    stupne,
    voiceTexts,
} from './messages.js';
import { dayCtx, denCtx, programDraw } from './mozem-jadro.js';
import { bojlerDna, bojlerInyDen, chosen, najlepsiDen, planDnaModel, vec, volne } from './plan-dna.js';
import { skyWeather } from './sky.js';
import { localDateKey, sunTimes } from './solar.js';
import { maBojler } from './spotreba-dna.js';
import { bojlerRiadeny } from './teraz-bojler.js';
import { nudzoveCasy } from './tyzden.js';
import { klimaKw, potrebaBojlera, teplotaDna } from './ucenie.js';

/**
 * Vstup detailu: to isté, čo karta 7 dní, a k tomu spotrebiče doma (state.doma), auto zo slnka dneška (`autoDen`)
 * a spotreba domu dneška po hodinách z histórie Workera (`domDnes`, web/sedem-dom.js).
 * @typedef {import('./sedem-dni.js').SedemData & { doma?: readonly string[], autoDen?: import('./auto-slnko.js').AutoDen | null,
 *   domDnes?: DomDnes | null }} DetailInput
 */
/** Spotreba domu dneška `d` po hodinách (kW), v hodinách, ktoré prešli, nameraná. @typedef {{ d: string, h: number[] }} DomDnes */
/** Ikona počasia: obloha dňom, v noci mesiac, dážď a sneh. @typedef {import('./sky.js').SkyWeather | 'noc' | 'noc-polojasno' | 'dazd' | 'sneh'} IkonaPocasia */
/** Zdroj, z ktorého pôjde spotrebič. @typedef {'slnko' | 'cast' | 'lacna' | 'siet' | 'draha'} ZdrojVeci */
/**
 * Riadok „Kedy čo zapnúť“: spotrebič, kedy (od, do v minútach dňa; iný deň `den`) a z čoho - alebo že beží, dobehol
 * či sa tento týždeň nezmestí (`stav`).
 * @typedef {{ id: string, meno: string, od: number | null, do: number | null, den: string | null, zdroj: ZdrojVeci | null,
 *   stav: 'plan' | 'bezi' | 'dobehol' | 'nie' }} KedyVec
 */

const DEN = MINUTES_PER_DAY;
const STEP = TARIFF_LIMITS.stepMin;
const POL = 30;

/**
 * Rozmery grafu (viewBox, docs/navrhy/7dni-graf-dna.html): navrchu ikony a teploty, pod nimi plocha grafu `vyska` od `hore`
 * cez celú šírku `w` - čísla osi stoja v nej, `cisloNad` nad svojou čiarou - a pod ňou hodiny.
 */
export const GRAF = { w: 304, hore: 62, vyska: 165, cisloNad: 3, hodinyY: 15, ikonyY: 5, teplotyY: 41, spodok: 18 };

/** Súčet poľa. @param {number[]} a */
const suma = (a) => a.reduce((x, y) => x + y, 0);
/** Zaokrúhlenie na desatinu. @param {number} v */
const r1 = (v) => Math.round(v * 10) / 10;
/** Číslo, alebo nula. @param {number | undefined} v */
const cislo = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Dážď za deň (mm, len hodiny s dažďom) a koľko hodín sneží. @param {import('./solar.js').ForecastDay} day */
export function zrazkyDna(day) {
    const mm = suma(day.hourly.map((h) => (h.precip === 'dazd' ? cislo(h.mm) : 0)));
    return {
        mm: r1(mm),
        snehHod: day.hourly.filter((h) => h.precip === 'sneh').length,
        znamy: day.hourly.some((h) => h.precip !== undefined),
    };
}

/**
 * Ikona dňa: sneh či dážď, keď ho je dosť (DETAIL_DNA), inak obloha z priemernej oblačnosti. Bez oblačnosti null.
 * @param {import('./solar.js').ForecastDay} day @returns {import('./sky.js').SkyWeather | 'dazd' | 'sneh' | null}
 */
export function ikonaDna(day) {
    const z = zrazkyDna(day);
    if (z.snehHod >= DETAIL_DNA.snehHod) return 'sneh';
    if (z.mm >= DETAIL_DNA.dazdIkonaMm) return 'dazd';
    return day.cloudAvgPct === null ? null : skyWeather(day.cloudAvgPct);
}

/**
 * Ikona a teplota po troch hodinách nad grafom: sneh či dážď v ktorejkoľvek hodine, inak obloha z priemernej
 * oblačnosti (v noci mesiac), teplota je priemer hodín, ktoré ju majú (predpoveď z cache ju nemá - null).
 * @param {import('./solar.js').ForecastDay} day @param {{ rise: number | null, set: number | null }} slnko
 */
function trojhodiny(day, slnko) {
    return Array.from({ length: 8 }, (_, i) => {
        const hod = day.hourly.filter((h) => h.hour >= i * 3 && h.hour < i * 3 + 3);
        const oblaky = hod.flatMap((h) => (h.cloud === null ? [] : [h.cloud]));
        const teploty = hod.flatMap((h) => (typeof h.temp === 'number' && Number.isFinite(h.temp) ? [h.temp] : []));
        const stred = (i * 3 + 1.5) * 60;
        const noc = slnko.rise !== null && slnko.set !== null && (stred < slnko.rise || stred > slnko.set);
        /** @type {IkonaPocasia | null} */
        let ikona = null;
        if (hod.some((h) => h.precip === 'sneh')) ikona = 'sneh';
        else if (hod.some((h) => h.precip === 'dazd' && cislo(h.mm) >= POCASIE.dazdMm)) ikona = 'dazd';
        else if (oblaky.length) {
            const w = skyWeather(suma(oblaky) / oblaky.length);
            ikona = noc && w !== 'zamracene' ? (w === 'jasno' ? 'noc' : 'noc-polojasno') : w;
        }
        return { ikona, teplota: teploty.length ? Math.round(suma(teploty) / teploty.length) : null };
    });
}

/**
 * Odkiaľ pôjde spotrebič: zo slnka (aspoň DETAIL_DNA.slnkoPodiel), časť zo slnka (aspoň TYZDEN.minPodiel), inak sieť
 * podľa pásma (drahá, keď z nej pôjde aspoň polovica).
 * @param {number} podiel @param {number} draha @param {import('./config.js').PriceLevel | undefined} level @returns {ZdrojVeci}
 */
function zdrojVeci(podiel, draha, level) {
    if (podiel >= DETAIL_DNA.slnkoPodiel) return 'slnko';
    if (podiel >= TYZDEN.minPodiel) return 'cast';
    if (draha >= 0.5) return 'draha';
    return level === 'lacna' ? 'lacna' : 'siet';
}

/** Spotrebič, ktorý v ten deň beží: kedy a jeho odber. @typedef {{ id: string, start: number }} Beh */
/** Pásmo tarify v minúte dňa. @typedef {(m: number) => import('./config.js').PriceLevel | undefined} Pasmo */

/** Meno spotrebiča. @param {string} id */
const menoVeci = (id) => vec(id).device.name;

/**
 * Spotrebiče dneška podľa Plánu dňa (planDnaModel): čo človek dnes zapol (beží, dobehol), čo plán dá na dnešok
 * a čo na iný deň či vôbec. @param {DetailInput} input @param {readonly string[]} devices @param {Pasmo} pasmo
 */
function spotrebiceDnes(input, devices, pasmo) {
    const p = planDnaModel(input, { devices });
    /** @type {Beh[]} */ const behy = [];
    /** @type {KedyVec[]} */ const kedy = [];
    for (const b of (p?.behy ?? []).filter((x) => x.id !== 'bojler')) {
        behy.push({ id: b.id, start: b.start });
        const zdroj = zdrojVeci(b.podiel, b.draha, pasmo(b.start));
        kedy.push({
            id: b.id,
            meno: menoVeci(b.id),
            od: b.start,
            do: b.end,
            den: null,
            zdroj,
            stav: b.kind === 'run' ? 'bezi' : 'dobehol',
        });
    }
    for (const r of (p?.rows ?? []).filter((x) => x.id !== 'bojler')) {
        if (r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap') behy.push({ id: r.id, start: r.start });
        kedy.push(kedyPlanu(r, pasmo));
    }
    return { behy, kedy };
}

/**
 * Riadok „Kedy čo zapnúť“ z riadku Plánu dňa: dnes od – do, iný deň od, alebo tento týždeň nie.
 * @param {import('./plan-dna.js').PlanRow} r @param {Pasmo} pasmo @returns {KedyVec}
 */
function kedyPlanu(r, pasmo) {
    /** @type {KedyVec} */ const k = { id: r.id, meno: menoVeci(r.id), od: null, do: null, den: null, zdroj: null, stav: 'nie' };
    if (r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap') {
        const koniec = r.start + (vec(r.id).item.runMin ?? 0);
        return { ...k, od: r.start, do: koniec, zdroj: zdrojVeci(r.podiel, r.draha, pasmo(r.start)), stav: 'plan' };
    }
    if (r.kind === 'later')
        return { ...k, od: r.day.start, do: r.end, den: r.day.name, zdroj: zdrojVeci(r.podiel, r.draha, undefined), stav: 'plan' };
    return k;
}

/**
 * Spotrebiče iného dňa tak ako na karte Teraz: najprv čo sa zmestí na slnko (najlepsiDen), zvyšok núdzovo (nudzoveCasy).
 * Spotrebič bez rady času graf kreslí od DETAIL_DNA.bezCasuMin.
 * @param {DetailInput} input @param {import('./mozem-jadro.js').DayCtx} ctx @param {readonly string[]} devices @param {Pasmo} pasmo
 */
function spotrebiceInyDen(input, ctx, devices, pasmo) {
    const list = chosen(devices);
    const slnko = najlepsiDen(ctx, input.tariff.currency, list);
    const zvysok = list.map(({ item }) => item.id).filter((id) => !slnko.some((r) => r.id === id));
    const casy = [
        ...slnko.map((r) => ({ id: r.id, start: r.start, end: r.end, podiel: r.podiel, draha: r.draha })),
        ...nudzoveCasy(ctx, slnko, zvysok),
    ].filter((c) => c.id !== 'bojler');
    return {
        behy: casy.map((c) => ({ id: c.id, start: c.start ?? DETAIL_DNA.bezCasuMin })),
        kedy: casy.map((c) => ({
            id: c.id,
            meno: menoVeci(c.id),
            od: c.start,
            do: c.end,
            den: null,
            zdroj: c.start === null ? null : zdrojVeci(c.podiel, c.draha, pasmo(c.start)),
            stav: /** @type {const} */ ('plan'),
        })),
    };
}

/**
 * Spotrebiče dňa: čo pobeží (pre graf) a riadky „Kedy čo zapnúť“ podľa času, iný deň a „nie“ na konci. Bojler tu nie je,
 * ráta sa zvlášť.
 * @param {DetailInput} input @param {import('./mozem-jadro.js').DayCtx} ctx @param {boolean} dnes @param {readonly string[]} devices
 */
function spotrebiceDna(input, ctx, dnes, devices) {
    /** @type {Pasmo} */ const pasmo = (m) => ctx.plan[Math.floor((m % DEN) / STEP)]?.level;
    const sp = dnes ? spotrebiceDnes(input, devices, pasmo) : spotrebiceInyDen(input, ctx, devices, pasmo);
    const poradie = (/** @type {KedyVec} */ k) => (k.den === null ? 0 : DEN * 2) + (k.od ?? DEN * 4);
    return { behy: sp.behy, kedy: [...sp.kedy].sort((a, b) => poradie(a) - poradie(b)) };
}

/**
 * Odber spotrebičov po minútach dňa. Program, ktorý ide cez polnoc, dobehne na začiatku dňa - je to typický deň.
 * @param {Beh[]} behy
 */
function odberSpotrebicov(behy) {
    const out = new Array(DEN).fill(0);
    for (const b of behy) {
        const { item, device } = vec(b.id);
        programDraw(item, device.powerKw).forEach(({ kw }, m) => (out[(((b.start + m) % DEN) + DEN) % DEN] += kw));
    }
    return out;
}

/**
 * Dohriatie bojlera zo siete - odhad (návrh A): energiu `kwh`, ktorú bojler v ten deň nedostal zo slnka, rozloží po
 * jeho príkone do najlacnejších štvrťhodín dňa mimo drahej siete (cena pásma, bez nej poradie úrovní), radšej pred
 * termínom plného bojlera (`terminMin`) a pri rovnakej cene neskôr - tak vyberá ohrev M2 vo Workeri. Kedy presne bojler
 * dohreje, appka vopred nevie (rozhoduje Worker podľa naučených odberov a teplomera). Štvrťhodiny, v ktorých už hreje zo
 * slnka (`hreje`), vynechá.
 * @param {import('./day-plan.js').PlanSlot[]} plan @param {number[]} hreje @param {number} kwh @param {number} kw @param {number} terminMin
 */
export function dohrevZoSiete(plan, hreje, kwh, kw, terminMin) {
    const out = new Array(DEN).fill(0);
    const cena = (/** @type {import('./day-plan.js').PlanSlot} */ s) => s.band.price ?? PRICE_LEVELS.indexOf(s.level) + 1;
    const pred = (/** @type {number} */ q) => (q * STEP < terminMin ? 0 : 1);
    const stvrte = plan
        .map((_, q) => q)
        .filter((q) => plan[q].level !== 'draha' && !hreje.slice(q * STEP, (q + 1) * STEP).some((x) => x > 0))
        .sort((a, b) => cena(plan[a]) - cena(plan[b]) || pred(a) - pred(b) || b - a);
    let ostava = kwh;
    for (const q of stvrte) {
        if (ostava <= 1e-9) break;
        const e = Math.min(ostava, (kw * STEP) / 60);
        out.fill((e * 60) / STEP, q * STEP, (q + 1) * STEP);
        ostava -= e;
    }
    return out;
}

/**
 * Deň, ktorý detail práve ráta: vstup, kontext dňa, deň predpovede, či je dnešok a spotrebiče Plánu dňa.
 * @typedef {{ input: DetailInput, ctx: import('./mozem-jadro.js').DayCtx, day: import('./solar.js').ForecastDay, dnes: boolean,
 *   devices: readonly string[] }} Ratany
 */

/**
 * Bojler po minútach dňa. Riadený zásuvkou: dnes to, čo s ním ráta Plán dňa (záznam zásuvky, potom simulácia aj s plánom
 * M2 - bojlerDna); iný deň simulácia z prebytku (bojlerInyDen, najviac naučená potreba) a zvyšok potreby dohrev zo siete
 * (odhad, dohrevZoSiete). Bez zásuvky celá potreba dohrevom zo siete. Deň bez bojlera nuly.
 * @param {Ratany} r @param {number[]} spotrebice odber spotrebičov po minútach
 */
function bojlerDnaDetail({ input, ctx, day, dnes, devices }, spotrebice) {
    const nic = new Array(DEN).fill(0);
    if (!maBojler(input, devices)) return nic;
    const potreba = potrebaBojlera(input.ucenie, teplotaDna(day)) / 1000;
    const riadeny = !!input.bojler && bojlerRiadeny(input.bojler, input.now);
    const free = volne(ctx, []).map((kw, m) => Math.max(0, kw - spotrebice[m]));
    if (riadeny && dnes) return bojlerDna(ctx, input, free) ?? nic;
    const sim = riadeny ? (bojlerInyDen(input, day.date, free) ?? nic) : nic;
    // Simulácia meria raz za pár minút a môže potrebu kúsok prehnať - viac, ako potrebuje, bojler nenahreje.
    let spolu = 0;
    const slnko = sim.map((kw) => {
        const x = Math.max(0, Math.min(kw, (potreba - spolu) * 60));
        spolu += x / 60;
        return x;
    });
    const termin = input.bojler?.termin?.min ?? BOJLER_TERMIN.predvolenyMin;
    const siet = dohrevZoSiete(ctx.plan, slnko, Math.max(0, potreba - spolu), vec('bojler').device.powerKw, termin);
    return slnko.map((kw, m) => kw + siet[m]);
}

/**
 * Spotreba domu s klímou po hodinách dňa `d` (`dom`, domSKlimou): pri dnešku hodiny, ktoré už prešli, z histórie Workera
 * (`domDnes`), keď ju appka má. @param {DetailInput} input @param {number[]} dom @param {string} d @param {number | null} nowMin
 */
function domDna(input, dom, d, nowMin) {
    const zDomu = input.domDnes?.d === d ? input.domDnes.h : null;
    if (!zDomu || nowMin === null) return dom;
    return dom.map((kw, h) => (h < Math.floor(nowMin / 60) && Number.isFinite(zDomu[h]) ? zDomu[h] : kw));
}

/**
 * Jeden deň detailu: deň po minútach a z neho polhodiny grafu a súčty.
 * @param {DetailInput} input @param {number} index @param {import('./mozem-jadro.js').DayCtx} dnesCtx @param {readonly string[]} devices
 */
function denDetail(input, index, dnesCtx, devices) {
    const days = input.forecast.days;
    const day = days[index];
    const dnes = day.date === localDateKey(input.now, input.site.timezone);
    const ctx = dnes ? dnesCtx : denCtx(dnesCtx, input, index);
    const nowMin = dnes ? dnesCtx.nowMin : null;
    const dom = domDna(input, ctx.dom, day.date, nowMin);
    const sp = spotrebiceDna(input, ctx, dnes, devices);
    const spot = odberSpotrebicov(sp.behy);
    const boj = bojlerDnaDetail({ input, ctx, day, dnes, devices }, spot);
    const pol = Array.from({ length: DEN / POL }, () => ({ vyroba: 0, spotreba: 0, slnko: 0, siet: 0, draha: 0 }));
    for (let m = 0; m < DEN; m++) {
        const slot = ctx.plan[Math.floor(m / STEP)];
        const vyroba = Math.max(0, cislo(slot?.kw));
        const spotreba = dom[Math.floor(m / 60)] + spot[m] + boj[m];
        const zo = Math.min(vyroba, spotreba);
        const p = pol[Math.floor(m / POL)];
        p.vyroba += vyroba / POL;
        p.spotreba += spotreba / POL;
        p.slnko += zo / POL;
        if (slot?.level === 'draha') p.draha += (spotreba - zo) / POL;
        else p.siet += (spotreba - zo) / POL;
    }
    const kwh = (/** @type {'vyroba' | 'spotreba' | 'slnko' | 'siet' | 'draha'} */ k) => suma(pol.map((p) => p[k])) / 2;
    const klima = suma(klimaKw(input.ucenie, days, day.date));
    /** @type {Array<{ id: 'klima' | 'dom' | 'bojler' | 'spotrebice', kwh: number }>} */
    const kto = [
        { id: 'klima', kwh: klima },
        { id: 'dom', kwh: suma(dom) - klima },
        { id: 'bojler', kwh: suma(boj) / 60 },
        { id: 'spotrebice', kwh: suma(spot) / 60 },
    ];
    const ktoMinie = kto.filter((k) => k.kwh >= 0.05);
    return {
        day,
        index,
        dnes,
        nowMin,
        plan: ctx.plan,
        pol,
        vyroba: kwh('vyroba'),
        spotreba: { spolu: kwh('spotreba'), slnko: kwh('slnko'), siet: kwh('siet'), draha: kwh('draha') },
        kto: ktoMinie.sort((a, b) => b.kwh - a.kwh),
        kedy: sp.kedy,
        auto: (input.doma ?? devices).includes('auto') ? autoKm(input, index, dnes, ctx.dom) : null,
    };
}

/**
 * Auto zo slnka v km: dnes to, čo telefón ráno zamrazil a večer prepísal (autoDen), iný deň odhad z predpovede (autoDna).
 * Bez km null. @param {DetailInput} input @param {number} index @param {boolean} dnes @param {number[]} dom
 */
function autoKm(input, index, dnes, dom) {
    const km = dnes ? (input.autoDen?.d === input.forecast.days[index].date ? input.autoDen.km : 0) : autoDna(input, index, dom).km;
    return km > 0 ? km : null;
}

/** @typedef {ReturnType<typeof denDetail>} DenDetail */

/**
 * Detail všetkých dní predpovede naraz - os grafu je jedna pre celý týždeň (najvyššia polhodina výroby či spotreby
 * a jasnej oblohy) a pás dní hore potrebuje každý deň. `devices`: spotrebiče, s ktorými ráta Plán dňa (ako na karte
 * Teraz - bojler riadený zásuvkou tam nie je).
 * @param {DetailInput} input @param {readonly string[]} devices
 */
export function sedemDetail(input, devices) {
    const dnesCtx = dayCtx(input);
    const dni = input.forecast.days.map((_, i) => denDetail(input, i, dnesCtx, devices));
    const max = Math.max(
        0.5,
        ...dni.flatMap((d) => d.pol.flatMap((p) => [p.vyroba, p.spotreba])),
        ...input.forecast.days.flatMap((d) => d.hourly.map((h) => cislo(h.clearKw))),
    );
    const krok = DETAIL_DNA.krokyKw.find((k) => Math.ceil(max / k) <= DETAIL_DNA.ciar) ?? DETAIL_DNA.krokyKw[DETAIL_DNA.krokyKw.length - 1];
    return { dni, krok, maxKw: Math.ceil(max / krok) * krok };
}

/** @typedef {ReturnType<typeof sedemDetail>} SedemDetail */

/** Počasie ikony slovom pre čítačku, bez ikony ''. @param {ReturnType<typeof ikonaDna>} ikona */
export const slovoIkony = (ikona) => (ikona === 'dazd' ? 'dážď' : ikona === 'sneh' ? 'sneh' : ikona ? SKY_WORDS[ikona] : '');

/**
 * Pás 7 dní nad detailom: skratka, ikona počasia, najvyššia a pod ňou najnižšia teplota dňa (kWh tu pod ikonou počasia
 * vyzerali ako teplota, 18. 12. 2026), bez teplôt v dátach null, a znenie pre čítačku - začína tým, čo je vidno (WCAG 2.5.3).
 * @param {SedemDetail} sd @param {number} sel
 */
export function pasDni(sd, sel) {
    return sd.dni.map((d) => {
        const kratko = dayNameShort(d.day.date);
        const ikona = ikonaDna(d.day);
        const { tempMinC, tempMaxC } = d.day;
        const teploty = tempMinC === null || tempMaxC === null ? null : { max: stupne(tempMaxC), min: stupne(tempMinC) };
        return {
            index: d.index,
            kratko,
            ikona,
            teploty,
            current: d.index === sel,
            label: [teploty ? `${kratko} ${teploty.max} ${teploty.min}` : kratko, weekDayLong(d.day.date, d.index), slovoIkony(ikona)]
                .filter(Boolean)
                .join(', '),
        };
    });
}

/**
 * Model zobrazeného dňa: nadpis s počasím, veľké číslo výroby s vetou, graf, spotreba po zdrojoch, čo koľko minie,
 * kedy čo zapnúť a počasie podrobne. Texty v tóne `voice`.
 * @param {DetailInput} input @param {SedemDetail} sd @param {number} index @param {import('./messages.js').Voice} [voice]
 */
export function detailDna(input, sd, index, voice = 'drzy') {
    const T = voiceTexts(voice).SEDEM_TEXTS;
    const d = sd.dni[index];
    const { day } = d;
    const slnko = sunTimes(input.site, day.date);
    const odhad = input.known === 'poloha';
    const s = d.spotreba;
    return {
        title: weekDayLong(day.date, index),
        sub: [podnadpisDna(day), odhad ? T.typical : ''].filter(Boolean).join(' · '),
        odhad,
        velke: d.dnes ? fmt(d.vyroba) : String(Math.round(day.kwhTotal)),
        veta: [nabehloDnes(input, d), detailVeta({ slnko: s.slnko, spolu: s.spolu })].filter(Boolean).join(' '),
        graf: grafModel(sd, d, slnko),
        popis: detailGrafPopis(grafPopis(d)),
        spotreba: {
            spolu: fmt(s.spolu),
            zdroje: [
                { k: /** @type {const} */ ('slnko'), kwh: s.slnko },
                { k: /** @type {const} */ ('siet'), kwh: s.siet },
                ...(input.tariff.bands.some((b) => b.level === 'draha') ? [{ k: /** @type {const} */ ('draha'), kwh: s.draha }] : []),
            ].map((x) => ({ ...x, text: `${fmt(x.kwh)} kWh`, podiel: s.spolu > 0 ? Math.round((x.kwh / s.spolu) * 1000) / 10 : 0 })),
            von: detailVon(Math.max(0, d.vyroba - s.slnko), { dnes: d.dnes }),
            auto: d.auto,
        },
        kto: d.kto.map((k) => ({ ...k, text: fmt(k.kwh), sirka: Math.round((k.kwh / d.kto[0].kwh) * 1000) / 10 })),
        kedy: d.kedy.map((k) => ({ id: k.id, meno: k.meno, text: detailKedyText(k) })),
        pocasie: pocasieDna(T, day, slnko),
    };
}

/** Riadok pod nadpisom: počasie slovom, teplota od až do, dážď či sneh. @param {import('./solar.js').ForecastDay} day */
function podnadpisDna(day) {
    const z = zrazkyDna(day);
    const word = day.cloudAvgPct === null ? null : SKY_WORDS[skyWeather(day.cloudAvgPct)];
    return detailPodnadpis({ word, tmin: day.tempMinC, tmax: day.tempMaxC, mm: z.mm, sneh: z.snehHod >= DETAIL_DNA.snehHod });
}

/** Pri dnešku koľko už nabehlo a aká je predpoveď dňa (ako na karte Dnes), inak nič. @param {DetailInput} input @param {DenDetail} d */
function nabehloDnes(input, d) {
    const done = d.dnes && input.pv ? input.pv.dailyEnergyKwh : null;
    return done !== null && Number.isFinite(done) ? detailNabehlo(done, d.day.kwhTotal) : '';
}

/**
 * Počasie podrobne: východ a západ slnka, oblačnosť, vlhkosť, zrážky a čo by dala jasná obloha. Čo predpoveď nemá
 * (z cache bez vlhkosti či zrážok), vypadne.
 * @param {ReturnType<typeof voiceTexts>['SEDEM_TEXTS']} T @param {import('./solar.js').ForecastDay} day
 * @param {{ rise: number | null, set: number | null }} slnko
 */
function pocasieDna(T, day, slnko) {
    const z = zrazkyDna(day);
    const rh = day.hourly.flatMap((h) => (typeof h.rh === 'number' && Number.isFinite(h.rh) ? [h.rh] : []));
    return [
        slnko.rise !== null && slnko.set !== null ? { k: T.detailVychod, v: `${hm(slnko.rise)} – ${hm(slnko.set)}` } : null,
        day.cloudAvgPct === null ? null : { k: T.detailOblacnost, v: `${Math.round(day.cloudAvgPct)} %` },
        rh.length ? { k: T.detailVlhkost, v: `${Math.round(suma(rh) / rh.length)} %` } : null,
        z.znamy ? { k: T.detailZrazky, v: `${fmt(z.mm)} mm${z.snehHod ? ` · ${T.detailSneh}` : ''}` } : null,
        day.clearKwhTotal > 0 ? { k: T.detailJasna, v: `${Math.round(day.clearKwhTotal)} kWh` } : null,
    ].filter((x) => x !== null);
}

/** Desatina s čiarkou. @param {number} v */
const fmt = (v) => fmt1(r1(v));
const hm = minutesToTimeStr;

/**
 * Čo graf povie čítačke: najsilnejšia polhodina výroby, kedy slnko pokryje celý dom a kedy ide drahá sieť.
 * @param {DenDetail} d
 */
function grafPopis(d) {
    const naj = d.pol.reduce((a, p, i) => (p.vyroba > d.pol[a].vyroba ? i : a), 0);
    /** Súvislé úseky polhodín, ktoré spĺňajú podmienku. @param {(p: DenDetail['pol'][number]) => boolean} ok */
    const useky = (ok) => {
        /** @type {Array<{ od: number, do: number }>} */ const out = [];
        d.pol.forEach((p, i) => {
            if (!ok(p)) return;
            const last = out[out.length - 1];
            if (last && last.do === i * POL) last.do += POL;
            else out.push({ od: i * POL, do: i * POL + POL });
        });
        return out.map((u) => `${hm(u.od)} – ${hm(u.do)}`);
    };
    return {
        maxKw: d.pol[naj].vyroba,
        maxOd: naj * POL,
        slnko: useky((p) => p.spotreba > 0 && p.slnko >= p.spotreba * 0.95),
        draha: useky((p) => p.draha >= 0.05),
    };
}

/**
 * Graf dňa v súradniciach viewBox (GRAF): stĺpec na polhodinu - slnko dole, nad ním sieť a drahá sieť, výroba navyše
 * obrysom -, prerušovaná jasná obloha, čiary osi s kW, hodiny, ikony a teploty po troch hodinách, „teraz“ pri dnešku
 * a plochy na ťuknutie po hodinách.
 * @param {SedemDetail} sd @param {DenDetail} d @param {{ rise: number | null, set: number | null }} slnko východ a západ slnka
 */
function grafModel(sd, d, slnko) {
    const G = GRAF;
    const w = G.w / (DEN / POL);
    const y = (/** @type {number} */ kw) => r1(G.hore + G.vyska - (Math.min(sd.maxKw, kw) / sd.maxKw) * G.vyska);
    const zaklad = G.hore + G.vyska;
    const stlpce = d.pol.map((p, i) => {
        const x = r1(i * w + 0.5);
        const sirka = r1(w - 1);
        /** @type {Array<{ tone: 'slnko' | 'siet' | 'draha' | 'navyse', y: number, h: number }>} */ const casti = [];
        const cast = (/** @type {'slnko' | 'siet' | 'draha' | 'navyse'} */ tone, /** @type {number} */ od, /** @type {number} */ po) => {
            if (po - od > 0.02) casti.push({ tone, y: y(po), h: r1(y(od) - y(po)) });
        };
        cast('slnko', 0, p.slnko);
        cast('siet', p.slnko, p.slnko + p.siet);
        cast('draha', p.slnko + p.siet, p.spotreba);
        cast('navyse', p.spotreba, p.vyroba);
        return { hod: Math.floor(i / 2), x, w: sirka, casti };
    });
    const jasne = d.day.hourly.filter((h) => cislo(h.clearKw) > 0);
    const jasna = jasne.length
        ? `M${r1((jasne[0].hour - 0.5) * 2 * w)} ${zaklad}` +
          jasne.map((h) => `L${r1((h.hour + 0.5) * 2 * w)} ${y(cislo(h.clearKw))}`).join('') +
          `L${r1((jasne[jasne.length - 1].hour + 1.5) * 2 * w)} ${zaklad}`
        : '';
    const ciary = Array.from({ length: Math.round(sd.maxKw / sd.krok) }, (_, i) => (i + 1) * sd.krok).map((kw) => ({
        y: y(kw),
        text: `${kw}${kw === sd.maxKw ? ' kW' : ''}`,
    }));
    return {
        w: G.w,
        h: zaklad + G.spodok,
        zaklad,
        stlpce,
        jasna,
        ciary,
        hodiny: [0, 6, 12, 18, 24].map((h) => ({
            x: r1(h * 2 * w),
            text: String(h),
            kotva: h === 0 ? 'start' : h === 24 ? 'end' : 'middle',
        })),
        teraz: d.nowMin === null ? null : r1((d.nowMin / POL) * w),
        tuk: Array.from({ length: 24 }, (_, h) => ({ hod: h, x: r1(h * 2 * w), w: r1(2 * w) })),
        bloky: trojhodiny(d.day, slnko).map((b, i) => ({
            ...b,
            x: r1((i * 6 + 3) * w),
            ikonaX: r1((i * 6 + 3) * w - 12),
            teplota: b.teplota === null ? null : stupne(b.teplota),
        })),
    };
}

/**
 * Čísla zvolenej hodiny nad grafom: výroba, spotreba a koľko ide do siete či zo siete (kW, priemer hodiny).
 * Bez zvolenej hodiny výzva ťuknúť. @param {SedemDetail} sd @param {number} index @param {number | null} hod
 * @param {import('./messages.js').Voice} [voice]
 */
export function odcitanieHodiny(sd, index, hod, voice = 'drzy') {
    const T = voiceTexts(voice).SEDEM_TEXTS;
    const d = sd.dni[index];
    if (hod === null || !d) return { nadpis: '', text: T.detailTukni };
    const [a, b] = [d.pol[hod * 2], d.pol[hod * 2 + 1]];
    const priemer = (/** @type {'vyroba' | 'spotreba' | 'slnko'} */ k) => (a[k] + b[k]) / 2;
    return detailOdcitanie({ hod, vyroba: priemer('vyroba'), spotreba: priemer('spotreba'), slnko: priemer('slnko') });
}
