// Učenie Plánu dňa z histórie (docs/navrhy/plan-dna-ucenie.html, rozhodnuté 19. 11. 2026: tabuľky s váhou podľa veku).
// Pri Huawei Northbound model počíta Worker (Durable Object účtu, raz za deň) a telefóny domácnosti ho dostanú hotový
// (docs/navrhy/ucenie-vo-workeri.html, 24. 11. 2026); telefón s iným zdrojom merania ho počíta sám. Nie je to neurónová sieť, ale pár desiatok čísel z histórie jednej domácnosti:
// a) o koľko sa strecha líši od predpovede podľa hodiny a oblačnosti, b) spotreba domu bez spotrebičov po hodinách
// v pracovný deň a cez víkend, c) koľko energie potrebuje bojler podľa teploty dňa, d) koľko kúri a chladí klimatizácia
// podľa teploty vonku (docs/navrhy/ucenie-klima.html, C + B + S3 + T3 + S1, 10. 12. 2026 - dom je od vtedy bez nej). Model nemá vlastný stav - každý
// deň sa prepočíta z histórie (shared/historia.js), takže „Začať odznova“ len posunie deň, od ktorého sa učí. Bez
// histórie vráti presne predvolené hodnoty. Čisté funkcie, čas a dáta prichádzajú v parametroch.

import { HISTORIA, HOUSE_BASE_KW, KLIMA_STROJ, MOZEM_ITEMS, PLAN_ZIVE, UCENIE, UCENIE_KLIMA, ZASUVKY } from './config.js';
import { addDays } from './solar.js';
import { DATE_RE, isObj } from './valid.js';

/** @typedef {import('./historia.js').DenHistorie} DenHistorie */
/** @typedef {import('./historia.js').SnimkaPredpovede} SnimkaPredpovede */
/**
 * Čo sa appka naučila: z koľkých dní (\`dni\`) a od ktorého (\`od\`, null = odjakživa), násobok predpovede po
 * triedach oblačnosti a hodinách (\`oprava[trieda][hodina]\`, 1 = bez opravy), spotreba domu po hodinách (kW) v pracovný
 * deň a cez víkend, potreba bojlera (Wh) po pásmach teploty a za všetky dni (null = nenaučené) a klimatizácia
 * (NaucenaKlima; null, kým nie je UCENIE.minDni jej dní, a od staršieho Workera chýba).
 * @typedef {{ dni: number, od: string | null, oprava: number[][], dom: { prac: number[], vik: number[] },
 *   bojler: { pasma: Array<number | null>, vsetky: number | null }, klima?: NaucenaKlima | null, zasuvky?: NaucenaZasuvka[] }} Naucene
 */
/**
 * Vlastná zásuvka (docs/navrhy/spotrebice-vlastne.html): z koľkých celých dní merania, odber po hodinách (kW) v pracovný
 * deň a cez víkend a `podiel` - akú váhu majú v naučenom dome dni, keď sa už merala (Worker ju od vtedy z domu odpočíta,
 * staršie dni ju v dome majú). Plán ráta s profilom krát podiel, takže sa nič nezaráta dvakrát.
 * @typedef {{ k: string, dni: number, prac: number[], vik: number[], podiel: { prac: number, vik: number } }} NaucenaZasuvka
 */
/**
 * Dni vlastnej zásuvky od Workera: kľúč, deň, keď pribudla (`zac`, ten nie je celý), a dni s Wh po hodinách.
 * @typedef {{ k: string, zac: string, dni: Array<{ d: string, h: number[] }> }} DniZasuvky
 */
/**
 * Klimatizácia (C + B + S3): strata tepla domu `ua` kW na stupeň pod `zaklad` °C, druhá najväčšia nameraná hodina klímy
 * `maxW` (W, zdvíha strop z KLIMA_STROJ), chladenie `b` Wh za deň na stupeň nad UCENIE_KLIMA.chladOd, rozdiel čidla
 * vonkajšej jednotky oproti predpovedi `oprava` °C (T3), priemer posledného dňa s teplotou `vcera` ([deň, °C], pre
 * zotrvačnosť dneška), dni grafu `body` ([°C, kWh]) a z koľkých dní (`dni`). Teplota vo vzorci je v mierke čidla jednotky.
 * @typedef {{ ua: number, zaklad: number, maxW: number, b: number, oprava: number, vcera: [string, number] | null,
 *   body: Array<[number, number]>, dni: number }} NaucenaKlima
 */
/** @typedef {import('./klima.js').DenKlimy} DenKlimy */

/** @param {number} x @param {number[]} rozsah */
const orez = (x, [od, po]) => Math.min(po, Math.max(od, x));
/** @param {number} x */
const r3 = (x) => Math.round(x * 1000) / 1000;
/** @param {unknown} x @returns {x is number} */
const cislo = (x) => typeof x === 'number' && Number.isFinite(x);

/** @param {number[]} a */
function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/** Trieda oblačnosti: 0 jasno, 1 polojasno, 2 zamračené. @param {number} pct */
export const triedaOblacnosti = (pct) => (pct < UCENIE.oblacnost[0] ? 0 : pct < UCENIE.oblacnost[1] ? 1 : 2);
/** Pásmo teploty dňa pre bojler: 0 zima, 1 prechodné, 2 teplo. @param {number} c */
const pasmoTeploty = (c) => (c < UCENIE.teploty[0] ? 0 : c < UCENIE.teploty[1] ? 1 : 2);
/** Je deň (YYYY-MM-DD) víkend? @param {string} d */
export const vikend = (d) => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());

/** Váha dňa `d` podľa veku: deň starý UCENIE.polcasDni dní váži polovicu. @param {string} today @param {string} d */
const vahaDna = (today, d) => 2 ** (-(Date.parse(today) - Date.parse(d)) / 86400000 / UCENIE.polcasDni);

/** Vážený priemer v políčkach tabuľky: súčet váh, vážených hodnôt a počet dní. */
function tabulka() {
    return { w: 0, x: 0, n: 0 };
}

/**
 * Model učenia z histórie. Počítajú sa dokončené dni pred dneškom, nie staršie než HISTORIA.dni a nie pred \`od\`.
 * `klima`: dni klimatizácie od Workera (shared/klima.js dniKlimy). Keď sú, dom sa učí bez nej (S1): hodina, v ktorej je
 * dom ešte s klímou, sa očistí jej hodinou, a keď ju deň nemá, do domu sa ráta, len kým nie je UCENIE.minDni čistých dní.
 * `bojler`: spotreba bojlera po dňoch z modelu M2 vo Workeri (spotrebaDniM2 v shared/bojler-m2.js), teplota dňa je zo snímky.
 * @param {{ dni: DenHistorie[], snimky: SnimkaPredpovede[], behy: import('./bezi.js').Zapis[], today: string, od: string | null,
 *   klima?: DenKlimy[], zasuvky?: DniZasuvky[], bojler?: Array<{ d: string, wh: number }> }} h
 * @returns {Naucene}
 */
export function naucene({ dni, snimky, behy, today, od, klima = [], zasuvky = [], bojler: bojlerM2 = [] }) {
    const zaciatok = addDays(today, -HISTORIA.dni);
    const platny = (/** @type {string} */ d) => d < today && d >= zaciatok && (!od || d >= od);
    const oprava = [0, 1, 2].map(() => Array.from({ length: 24 }, tabulka));
    const dom = { prac: Array.from({ length: 24 }, tabulka), vik: Array.from({ length: 24 }, tabulka) };
    /** @type {Array<{ wh: number, t: number | null }>} */ const bojler = [];
    /** @type {Set<string>} */ const pouzite = new Set();
    /** Dni s váhou v dome (0, keď sa z dňa dom neučil) - z nich podiel vlastných zásuviek. @type {Array<{ d: string, vaha: number }>} */
    const domDni = [];
    const kDni = new Map(klima.map((k) => [k.d, k]));
    const platne = dni.filter((x) => platny(x.d));
    const ciste = (/** @type {DenHistorie} */ w) => w.kd !== undefined || !!kDni.get(w.d)?.h;
    const prisne = klima.length > 0 && platne.filter(ciste).length >= UCENIE.minDni;
    for (const w of platne) {
        const vaha = vahaDna(today, w.d);
        const s = snimky.find((x) => x.d === w.d) ?? null;
        const domW = domBezKlimy(w, kDni.get(w.d), prisne);
        const domN = domDna(vikend(w.d) ? dom.vik : dom.prac, w, behy, vaha, domW);
        domDni.push({ d: w.d, vaha: vaha * Math.sign(domN) });
        if (opravaDna(oprava, w, s, vaha) + domN > 0) pouzite.add(w.d);
    }
    for (const b of bojlerM2.filter((x) => platny(x.d))) {
        bojler.push({ wh: b.wh, t: snimky.find((x) => x.d === b.d)?.t ?? null });
        pouzite.add(b.d);
    }
    const priemer = (/** @type {{ w: number, x: number, n: number }} */ p, /** @type {number} */ inak, /** @type {number[]} */ rozsah) =>
        p.n >= UCENIE.minDni ? r3(orez(p.x / p.w, rozsah)) : inak;
    return {
        dni: pouzite.size,
        od,
        oprava: oprava.map((riadok) => riadok.map((p) => priemer(p, 1, UCENIE.oprava))),
        dom: {
            prac: dom.prac.map((p) => priemer(p, HOUSE_BASE_KW, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax])),
            vik: dom.vik.map((p) => priemer(p, HOUSE_BASE_KW, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax])),
        },
        bojler: potrebaZDni(bojler),
        klima: nauceneKlimy(
            klima.filter((k) => platny(k.d)),
            snimky,
            today,
        ),
        zasuvky: zasuvky.flatMap((z) => nauceneZasuvky(z, platny, today, domDni)),
    };
}

/**
 * Vlastná zásuvka (docs/navrhy/spotrebice-vlastne.html): z celých dní merania (po dni, keď pribudla) odber po hodinách,
 * novší deň váži viac; víkend bez dní berie pracovný deň a naopak. Od ZASUVKY.ucenieDni dní, inak nič - dovtedy je
 * zásuvka v odhade ako súčasť domu. `podiel`: váha dní domu, keď sa zásuvka merala, z váhy všetkých dní domu.
 * @param {DniZasuvky} z @param {(d: string) => boolean} platny @param {string} today
 * @param {Array<{ d: string, vaha: number }>} domDni @returns {NaucenaZasuvka[]}
 */
function nauceneZasuvky(z, platny, today, domDni) {
    const cele = z.dni.filter((x) => x.d > z.zac && platny(x.d) && x.h.length === 24);
    if (cele.length < ZASUVKY.ucenieDni) return [];
    const meral = new Set(cele.map((x) => x.d));
    /** @param {boolean} vik */
    const profil = (vik) => {
        const dni = cele.filter((x) => vikend(x.d) === vik);
        const w = dni.reduce((s, x) => s + vahaDna(today, x.d), 0);
        return w > 0
            ? Array.from({ length: 24 }, (_, h) => r3(dni.reduce((s, x) => s + vahaDna(today, x.d) * x.h[h], 0) / w / 1000))
            : null;
    };
    /** @param {boolean} vik */
    const podiel = (vik) => {
        const dni = domDni.filter((x) => vikend(x.d) === vik);
        const w = dni.reduce((s, x) => s + x.vaha, 0);
        return w > 0 ? r3(dni.filter((x) => meral.has(x.d)).reduce((s, x) => s + x.vaha, 0) / w) : 0;
    };
    const prac = profil(false);
    const vik = profil(true);
    const nic = Array.from({ length: 24 }, () => 0);
    return [
        { k: z.k, dni: cele.length, prac: prac ?? vik ?? nic, vik: vik ?? prac ?? nic, podiel: { prac: podiel(false), vik: podiel(true) } },
    ];
}

/**
 * Spotreba domu bez klimatizácie v hodine dňa `w` (S1): od hodiny `kd` je dom bez nej už z Workera, pred ňou sa od neho
 * odpočíta hodina klimatizácie (`k.h`). Deň bez nej: v prísnom režime (dosť čistých dní) null - hodina sa nepočíta.
 * @param {DenHistorie} w @param {DenKlimy | undefined} k @param {boolean} prisne
 * @returns {(hod: number, kw: number) => number | null}
 */
function domBezKlimy(w, k, prisne) {
    return (hod, kw) => {
        if (w.kd !== undefined && hod >= w.kd) return kw;
        if (k?.h) return Math.max(0, kw - k.h[hod] / 1000);
        return prisne ? null : kw;
    };
}

/**
 * Riadok tabuľky stroja (KLIMA_STROJ) pri teplote `t`: lineárne medzi riadkami, za krajmi krajný. Vráti [výkon, príkon] kW.
 * @param {number} t @returns {[number, number]}
 */
function stroj(t) {
    const tab = KLIMA_STROJ.tabulka;
    if (t <= tab[0][0]) return [tab[0][1], tab[0][2]];
    for (let i = 1; i < tab.length; i++) {
        const [t1, q1, p1] = tab[i];
        if (t <= t1) {
            const [t0, q0, p0] = tab[i - 1];
            const k = (t - t0) / (t1 - t0);
            return [q0 + (q1 - q0) * k, p0 + (p1 - p0) * k];
        }
    }
    const posledny = tab[tab.length - 1];
    return [posledny[1], posledny[2]];
}

/**
 * COP klímy a strop elektriny hodiny (kW) pri teplote `t` (S3): väčšie zo stropu tepla tabuľky / COP a najväčšej nameranej
 * hodiny `maxW`. @param {number} t @param {number} maxW @returns {{ cop: number, strop: number }}
 */
function strojPri(t, maxW) {
    const [q, p] = stroj(t);
    const cop = (q / p) * KLIMA_STROJ.copPomer;
    return { cop, strop: Math.max((q * KLIMA_STROJ.stropPomer) / cop, maxW / 1000) };
}

/**
 * Elektrina kúrenia v hodine (kW): teplo ua × (základ − teplota s posunom zotrvačnosti `teff`) / COP pri teplote hodiny
 * `t`, najviac strop. @param {{ ua: number, zaklad: number, maxW: number }} k @param {number} t @param {number} teff
 */
function kurenieHodiny(k, t, teff) {
    const { cop, strop } = strojPri(t, k.maxW);
    return Math.min((k.ua * Math.max(0, k.zaklad - teff)) / cop, strop);
}

/** Posun teploty hodiny zotrvačnosťou domu (B): podiel rozdielu priemeru predošlého dňa a dňa. @param {number | null} predosla @param {number} priemer */
const posun = (predosla, priemer) => (predosla === null ? 0 : UCENIE_KLIMA.zotrvacnost * (predosla - priemer));

/** Druhá najväčšia hodina klímy zo všetkých dní (Wh) - jedna podivná hodina strop nezdvihne. @param {Array<number[] | null>} hodiny */
function maxHodina(hodiny) {
    const naj = [0, 0];
    for (const h of hodiny)
        for (const x of h ?? [])
            if (x > naj[0]) [naj[0], naj[1]] = [x, naj[0]];
            else if (x > naj[1]) naj[1] = x;
    return naj[1];
}

/**
 * Teploty dňa klímy po hodinách v mierke čidla: z čidla (hodina bez bodu = priemer dňa), keď má deň aspoň
 * UCENIE_KLIMA.minBodov bodov, inak všetky hodiny = predpoveď dňa + rozdiel `oprava`. Bez oboch null.
 * @param {DenKlimy} k @param {number | null} snimka @param {number} oprava @returns {{ priemer: number, hod: number[] } | null}
 */
function teplotyDna(k, snimka, oprava) {
    if (k.t !== null && k.n >= UCENIE_KLIMA.minBodov) {
        const t = k.t;
        return { priemer: t, hod: Array.from({ length: 24 }, (_, h) => k.th?.[h] ?? t) };
    }
    if (snimka === null) return null;
    return { priemer: snimka + oprava, hod: Array.from({ length: 24 }, () => snimka + oprava) };
}

/**
 * Základ a strata tepla s najmenšou chybou (C + S3). Hodiny všetkých dní idú do typovaných polí raz (teplota s posunom
 * zotrvačnosti, počet hodín / COP, počet hodín × strop), základ sa hľadá najprv po 4 × UCENIE_KLIMA.zakladKrok a potom o 2 kroky a o krok vedľa najlepšieho -
 * studený kód bezplatného Workera (10 ms) by celú mriežku nestihol. Pre každý základ `ua` váženými najmenšími štvorcami
 * bez stropu (kúrenie dňa je ua × súčet (z − teff) / COP), chyba so stropom.
 * @param {Array<{ hod: number[], teff: number, kur: number, vaha: number }>} body @param {number} maxW
 * @returns {{ ua: number, zaklad: number }}
 */
function najlepsiZaklad(body, maxW) {
    const K = UCENIE_KLIMA;
    // Hodiny dňa so zhodnou teplotou (na pol stupňa) sú jedna skupina s počtom hodín - deň bez hodín čidla je jedna.
    /** @type {number[]} */ const od = [0];
    // COP a strop pri teplote (na pol stupňa) sa rátajú raz - teploty sa v dňoch opakujú.
    /** @type {Map<number, { cop: number, strop: number }>} */ const pri = new Map();
    const strojT2 = (/** @type {number} */ t2) => pri.get(t2) ?? pri.set(t2, strojPri(t2 / 2, maxW)).get(t2);
    /** @type {number[][]} */ const sk = [[], [], []];
    for (const b of body) {
        /** @type {Map<number, number>} */ const pocet = new Map();
        for (const th of b.hod) pocet.set(Math.round(th * 2), (pocet.get(Math.round(th * 2)) ?? 0) + 1);
        for (const [t2, n] of pocet) {
            const s = /** @type {{ cop: number, strop: number }} */ (strojT2(t2));
            sk[0].push(t2 / 2 + b.teff);
            sk[1].push(n / s.cop);
            sk[2].push(n * s.strop);
        }
        od.push(sk[0].length);
    }
    const [teff, ncop, nstrop] = sk.map((x) => Float64Array.from(x));
    /** @param {number} z */
    const skus = (z) => {
        let xx = 0;
        let xy = 0;
        for (let j = 0; j < body.length; j++) {
            let fx = 0;
            for (let i = od[j]; i < od[j + 1]; i++) if (z > teff[i]) fx += (z - teff[i]) * ncop[i];
            xx += body[j].vaha * fx * fx;
            xy += body[j].vaha * fx * body[j].kur;
        }
        const ua = xx > 0 ? orez(xy / xx / 1000, [0, K.maxUa]) : 0;
        let chyba = 0;
        for (let j = 0; j < body.length; j++) {
            let kw = 0;
            for (let i = od[j]; i < od[j + 1]; i++) if (z > teff[i]) kw += Math.min(ua * (z - teff[i]) * ncop[i], nstrop[i]);
            chyba += body[j].vaha * (body[j].kur - kw * 1000) ** 2;
        }
        return { ua, zaklad: z, chyba };
    };
    let naj = skus(K.zaklad[1]);
    for (let z = K.zaklad[0]; z < K.zaklad[1]; z += 4 * K.zakladKrok) {
        const x = skus(z);
        if (x.chyba < naj.chyba) naj = x;
    }
    // Spresnenie okolo najlepšieho: o 2 kroky, potom o krok.
    for (const krok of [2 * K.zakladKrok, K.zakladKrok]) {
        const stred = naj.zaklad;
        for (const z of [stred - krok, stred + krok]) {
            const x = z >= K.zaklad[0] && z <= K.zaklad[1] ? skus(z) : naj;
            if (x.chyba < naj.chyba) naj = x;
        }
    }
    return naj;
}

/**
 * Klimatizácia z jej dní (C + B + S3 + T3): rozdiel čidla oproti predpovedi z dní, ktoré majú oboje, teploty dňa po
 * hodinách (teplotyDna) a strop z tabuľky stroja zdvihnutý druhou najväčšou nameranou hodinou. Pre každý základ
 * z UCENIE_KLIMA.zaklad sa nájde `ua` váženými najmenšími štvorcami bez stropu, chyba sa ráta so stropom a vyhrá základ
 * s najmenšou. Cieľ dňa je kúrenie (energia − chladenie). COP a strop každej hodiny sa rátajú raz - bezplatný Worker má
 * 10 ms. Chladenie zvlášť nad UCENIE_KLIMA.chladOd. Menej ako UCENIE.minDni dní s teplotou: null.
 * @param {DenKlimy[]} klima @param {SnimkaPredpovede[]} snimky @param {string} today @returns {NaucenaKlima | null}
 */
function nauceneKlimy(klima, snimky, today) {
    const K = UCENIE_KLIMA;
    const dni = klima.flatMap((k) => (k.e === null ? [] : [{ k, e: k.e, s: snimky.find((x) => x.d === k.d)?.t ?? null }]));
    const cidlo = (/** @type {DenKlimy} */ k) => k.t !== null && k.n >= K.minBodov;
    const par = dni.filter((x) => cidlo(x.k) && x.s !== null);
    const vahyPar = par.reduce((a, x) => a + vahaDna(today, x.k.d), 0);
    const rozdiel = par.reduce((a, x) => a + vahaDna(today, x.k.d) * (Number(x.k.t) - Number(x.s)), 0);
    const oprava = par.length >= UCENIE.minDni ? orez(rozdiel / vahyPar, K.oprava) : 0;
    const maxW = maxHodina(klima.map((k) => k.h));
    /** Teploty všetkých dní klímy (aj bez energie - predošlý deň pre zotrvačnosť). */
    const teploty = new Map(klima.map((k) => [k.d, teplotyDna(k, snimky.find((x) => x.d === k.d)?.t ?? null, oprava)]));
    const body = dni.flatMap((x) => {
        const t = teploty.get(x.k.d);
        if (!t) return [];
        const chlad = x.k.c ?? 0;
        const predosla = teploty.get(addDays(x.k.d, -1))?.priemer ?? null;
        return [
            {
                d: x.k.d,
                t: t.priemer,
                hod: t.hod,
                teff: posun(predosla, t.priemer),
                kur: Math.max(0, x.e - chlad),
                chlad,
                vaha: vahaDna(today, x.k.d),
                e: x.e,
            },
        ];
    });
    if (body.length < UCENIE.minDni) return null;
    // Strata tepla len z UCENIE_KLIMA.dniHodin najnovších dní - staršie pri polčase váhy skoro nevážia a stáli by procesor.
    const naj = najlepsiZaklad([...body].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, K.dniHodin), maxW);
    let xx = 0;
    let xy = 0;
    for (const b of body) {
        const x = Math.max(0, b.t - K.chladOd);
        xx += b.vaha * x * x;
        xy += b.vaha * x * b.chlad;
    }
    // Najnovší deň s teplotou (dni nemusia prísť zoradené).
    /** @type {[string, number] | null} */ let vcera = null;
    for (const [d, t] of teploty) if (t && (!vcera || d > vcera[0])) vcera = [d, Math.round(t.priemer * 10) / 10];
    return {
        ua: r3(naj.ua),
        zaklad: naj.zaklad,
        maxW: Math.round(maxW),
        b: Math.round(xx > 0 ? orez(xy / xx, [0, K.maxWh]) : 0),
        oprava: Math.round(oprava * 10) / 10,
        vcera,
        body: body.slice(-K.bodov).map((b) => /** @type {[number, number]} */ ([Math.round(b.t * 10) / 10, Math.round(b.e / 10) / 100])),
        dni: body.length,
    };
}

/** Chladenie za deň (Wh) pri priemere dňa `t`. @param {NaucenaKlima} k @param {number} t */
const chladenieWh = (k, t) => k.b * Math.max(0, t - UCENIE_KLIMA.chladOd);

/**
 * Energia klimatizácie za deň (Wh) pri stálej teplote `t` v mierke čidla vonkajšej jednotky (graf a riadky v Nastavení).
 * @param {NaucenaKlima} k @param {number} t
 */
export const klimaWh = (k, t) => 24 * 1000 * kurenieHodiny(k, t, t) + chladenieWh(k, t);

/**
 * Pod akou teplotou (celé °C, v rozsahu osi grafu UCENIE_KLIMA.os) klíma nestačí - teplo, ktoré dom pri stálej teplote
 * stratí, je nad stropom. Keď strop v rozsahu nezaberie nikde, null.
 * @param {NaucenaKlima} k @returns {number | null}
 */
export function klimaNestaci(k) {
    const [od, po] = UCENIE_KLIMA.os;
    let hranica = null;
    for (let t = od; t <= po; t++) {
        const { cop, strop } = strojPri(t, k.maxW);
        if ((k.ua * Math.max(0, k.zaklad - t)) / cop > strop) hranica = t + 1;
    }
    return hranica;
}

/** Priemerná teplota dňa predpovede (°C), ako ju berie snímka predpovede; bez nej null. @param {{ tempMinC: number | null, tempMaxC: number | null } | null | undefined} day */
export const teplotaDna = (day) => (day && cislo(day.tempMinC) && cislo(day.tempMaxC) ? (day.tempMinC + day.tempMaxC) / 2 : null);

/**
 * Priemer dňa pred `d` v mierke čidla pre zotrvačnosť: z predpovede + rozdiel, inak posledný deň modelu, keď je to
 * práve predošlý deň; inak null. @param {NaucenaKlima} k
 * @param {readonly import('./solar.js').ForecastDay[] | null | undefined} days @param {string} d
 */
function predoslaTeplota(k, days, d) {
    const vcera = addDays(d, -1);
    const zPredpovede = teplotaDna(days?.find((x) => x.date === vcera));
    if (zPredpovede !== null) return zPredpovede + k.oprava;
    return k.vcera?.[0] === vcera ? k.vcera[1] : null;
}

/**
 * Klimatizácia po hodinách dňa `d` (kW) z predpovede `days` (C + B + T3): teplota hodiny z predpovede (hodina bez nej
 * = priemer dňa) + naučený rozdiel čidla, posun zotrvačnosťou podľa predošlého dňa - z predpovede, inak priemer
 * posledného dňa modelu, keď je to práve predošlý deň. Chladenie dňa sa rozloží rovnomerne. Bez naučenej klímy či
 * teploty dňa nuly.
 * @param {Naucene | null | undefined} n @param {readonly import('./solar.js').ForecastDay[] | null | undefined} days
 * @param {string} d @returns {number[]}
 */
export function klimaKw(n, days, d) {
    const k = n?.klima;
    const den = days?.find((x) => x.date === d);
    const priemer = teplotaDna(den);
    if (!k || !den || priemer === null) return Array.from({ length: 24 }, () => 0);
    const predosla = predoslaTeplota(k, days, d);
    const t = priemer + k.oprava;
    const hod = Array.from({ length: 24 }, () => t);
    for (const h of den.hourly) if (cislo(h.temp) && h.hour >= 0 && h.hour < 24) hod[h.hour] = h.temp + k.oprava;
    const chlad = chladenieWh(k, t) / 24 / 1000;
    return hod.map((th) => r3(kurenieHodiny(k, th, th + posun(predosla, t)) + chlad));
}

/**
 * Spotreba domu po hodinách v deň `d` aj s klimatizáciou pri predpovedi `days` a s vlastnými zásuvkami - s tým rátajú
 * Plán dňa, tok iného dňa a auto zo slnka (dom sa učí bez klímy, docs/navrhy/ucenie-klima.html, a bez zásuviek, ktoré sa
 * ozývajú, docs/navrhy/spotrebice-vlastne.html). Zásuvka ide krát svoj podiel - zvyšok jej odberu je ešte v dome.
 * @param {Naucene | null | undefined} n @param {readonly import('./solar.js').ForecastDay[] | null | undefined} days @param {string} d
 */
export function domSKlimou(n, days, d) {
    const k = klimaKw(n, days, d);
    const typ = vikend(d) ? 'vik' : 'prac';
    const z = (/** @type {number} */ h) => (n?.zasuvky ?? []).reduce((s, x) => s + x[typ][h] * x.podiel[typ], 0);
    return domProfil(n, d).map((kw, h) => r3(kw + k[h] + z(h)));
}

/**
 * Pomer meranie / predpoveď dňa do tabuľky opravy: hodiny po snímke predpovede, s predpoveďou aspoň UCENIE.minKw
 * a dosť meraniami. Vráti počet použitých hodín.
 * @param {Array<Array<{ w: number, x: number, n: number }>>} t @param {DenHistorie} w @param {SnimkaPredpovede | null} s @param {number} vaha
 */
function opravaDna(t, w, s, vaha) {
    if (!s) return 0;
    let n = 0;
    w.h.forEach((x, hod) => {
        const f = s.k[hod];
        const c = s.c[hod];
        if (!x || x[0] === null || x[2] < UCENIE.minMerani || f === null || f < UCENIE.minKw || c === null || hod * 60 < s.m) return;
        const p = t[triedaOblacnosti(c)][hod];
        p.w += vaha;
        p.x += vaha * orez(x[0] / f, UCENIE.pomer);
        p.n++;
        n++;
    });
    return n;
}

/**
 * Je hodina histórie `x` bežná spotreba domu? Dosť meraní (UCENIE.minMerani) a medián domu najviac PLAN_ZIVE.domMax -
 * nad ním nabíjalo auto (appka ho nevie zmerať) alebo bežalo niečo veľké, čo do bežnej spotreby nepatrí. To isté
 * pravidlo má učenie (`domDna`) aj večerný prepis auta (`domDnes` v shared/auto-slnko.js).
 * @param {import('./historia.js').SuhrnHodiny | null | undefined} x
 * @returns {x is import("./historia.js").SuhrnHodiny & [number | null, number, number]}
 */
export function hodinaDomu(x) {
    return !!x && x[1] !== null && x[2] >= UCENIE.minMerani && x[1] <= PLAN_ZIVE.domMax;
}

/**
 * Spotreba domu dňa do tabuľky: len bežné hodiny (`hodinaDomu` - bez nabíjania auta a veľkých odberov nad
 * PLAN_ZIVE.domMax), bez hodín, keď bežal spotrebič z „Už beží“ (jeho odber by sa rátal ako dom). Dom hodiny je bez
 * klimatizácie (`domW`, null = hodina sa nepočíta). Vráti počet použitých hodín.
 * @param {Array<{ w: number, x: number, n: number }>} t @param {DenHistorie} w @param {import('./bezi.js').Zapis[]} behy @param {number} vaha
 * @param {(hod: number, kw: number) => number | null} domW
 */
function domDna(t, w, behy, vaha, domW) {
    const dnes = behy.filter((z) => z.d === w.d);
    let n = 0;
    w.h.forEach((x, hod) => {
        const kw = x && x[1] !== null ? domW(hod, x[1]) : null;
        if (kw === null || !hodinaDomu([x?.[0] ?? null, kw, x?.[2] ?? 0])) return;
        if (dnes.some((z) => z.m < (hod + 1) * 60 && z.k > hod * 60)) return;
        t[hod].w += vaha;
        t[hod].x += vaha * kw;
        t[hod].n++;
        n++;
    });
    return n;
}

/**
 * Potreba bojlera zo spotreby dní podľa M2 (odbery, drobné a straty): medián po pásmach teploty a za všetky dni, každý
 * od UCENIE.minDniBojler dní. Predtým sa brali len dni, keď bojler vypol termostat - pri hranici a M2 ho vypína zásuvka
 * skôr, takže sa takmer žiadny deň nezarátal (14. 12. 2026).
 * @param {Array<{ wh: number, t: number | null }>} dni
 */
function potrebaZDni(dni) {
    const z = (/** @type {number[]} */ a) => (a.length >= UCENIE.minDniBojler ? Math.round(orez(median(a), UCENIE.bojlerWh)) : null);
    return {
        pasma: [0, 1, 2].map((p) => z(dni.filter((x) => x.t !== null && pasmoTeploty(x.t) === p).map((x) => x.wh))),
        vsetky: z(dni.map((x) => x.wh)),
    };
}

/** Potreba bojlera, kým sa appka nenaučí: energia programu bojlera z MOZEM_ITEMS. */
const PREDVOLENA_POTREBA_WH = (MOZEM_ITEMS.find((i) => i.id === 'bojler')?.runKwh ?? 0) * 1000;

/**
 * Koľko Wh potrebuje bojler v deň s teplotou \`tempC\`: naučené pre to pásmo, inak za všetky dni, inak predvolené.
 * @param {Naucene | null | undefined} n @param {number | null} tempC
 */
export function potrebaBojlera(n, tempC) {
    const pasmo = n && cislo(tempC) ? n.bojler.pasma[pasmoTeploty(tempC)] : null;
    return pasmo ?? n?.bojler.vsetky ?? PREDVOLENA_POTREBA_WH;
}

/** Spotreba domu po hodinách v deň \`d\` (YYYY-MM-DD), naučená, inak HOUSE_BASE_KW. @param {Naucene | null | undefined} n @param {string} d */
export function domProfil(n, d) {
    return n ? (vikend(d) ? n.dom.vik : n.dom.prac) : Array.from({ length: 24 }, () => HOUSE_BASE_KW);
}

/**
 * Predpoveď opravená tým, čo sa appka naučila (a): výkon každej hodiny krát násobok jej hodiny a oblačnosti, v dni
 * nikdy nad bezoblačný strop (\`clearKw\`) - iba ak ho prekročila už predpoveď. Súčty dní sa prepočítajú. Bez učenia
 * či bez opravy tá istá predpoveď.
 * @param {import('./solar.js').Forecast | null} forecast @param {Naucene | null | undefined} n
 * @returns {import('./solar.js').Forecast | null}
 */
export function naucenaPredpoved(forecast, n) {
    if (!forecast || !n || n.oprava.every((r) => r.every((k) => k === 1))) return forecast;
    /** @template {import('./solar.js').HourPoint & { clearKw?: number }} T @param {T} p @returns {T} */
    const bod = (p) => {
        const k = p.cloud === null ? 1 : n.oprava[triedaOblacnosti(p.cloud)][Math.floor(p.hour) % 24];
        const kw = p.kw * k;
        return { ...p, kw: r3(p.clearKw === undefined ? kw : Math.min(kw, Math.max(p.kw, p.clearKw))) };
    };
    const days = forecast.days.map((d) => {
        const hourly = d.hourly.map(bod);
        const peak = hourly.reduce((best, h) => (h.kw > best.kw ? h : best), hourly[0] ?? { hour: null, kw: 0 });
        return {
            ...d,
            hourly,
            kwhTotal: Math.round(hourly.reduce((sum, h) => sum + h.kw, 0) * 10) / 10,
            peakKw: Math.round(peak.kw * 100) / 100,
            peakHour: peak.hour,
        };
    });
    return { ...forecast, hourlyToday: forecast.hourlyToday.map(bod), hourlyTomorrow: forecast.hourlyTomorrow.map(bod), days };
}

/** Súhrn hodiny z úložiska či od Workera. @param {unknown} x */
const suhrn = (x) =>
    x === null ||
    (Array.isArray(x) && x.length === 3 && (x[0] === null || cislo(x[0])) && (x[1] === null || cislo(x[1])) && Number.isInteger(x[2]));

/**
 * História dní od Workera či z úložiska. Dáta sú nedôveryhodné: deň, ktorý nesedí, vypadne.
 * @param {unknown} raw @returns {DenHistorie[]}
 */
export function parseHistoria(raw) {
    if (!Array.isArray(raw)) return [];
    return /** @type {DenHistorie[]} */ (
        raw.filter((x) => {
            if (!isObj(x)) return false;
            const { d, h, b } = /** @type {Record<string, unknown>} */ (x);
            const bOk =
                b === null || (isObj(b) && cislo(/** @type {any} */ (b).wh) && typeof (/** @type {any} */ (b).hotovo) === 'boolean');
            return typeof d === 'string' && DATE_RE.test(d) && Array.isArray(h) && h.length === 24 && h.every(suhrn) && bOk;
        })
    ).slice(-HISTORIA.dni);
}

/** @param {unknown} a @param {number} n @returns {a is number[]} */
const cisla = (a, n) => Array.isArray(a) && a.length === n && a.every(cislo);
/** @param {unknown} x @returns {x is number | null} */
const cisloAleboNic = (x) => x === null || cislo(x);

/**
 * Klimatizácia z modelu od Workera či z úložiska, len v platnom tvare, inak null - aj starý tvar priamky (M2, `a` a `tvar`
 * spred C + B). @param {unknown} raw @returns {NaucenaKlima | null}
 */
function klimaZ(raw) {
    if (!isObj(raw)) return null;
    const { ua, zaklad, maxW, b, oprava, vcera, body, dni } = /** @type {Record<string, any>} */ (raw);
    const bodyOk = Array.isArray(body) && body.every((x) => Array.isArray(x) && x.length === 2 && cislo(x[0]) && cislo(x[1]));
    const vceraOk = vcera === null || (Array.isArray(vcera) && vcera.length === 2 && DATE_RE.test(String(vcera[0])) && cislo(vcera[1]));
    if (![ua, zaklad, maxW, b, oprava].every(cislo) || !vceraOk || !bodyOk || !Number.isInteger(dni)) return null;
    const K = UCENIE_KLIMA;
    return {
        ua: orez(ua, [0, K.maxUa]),
        zaklad: orez(zaklad, K.zaklad),
        maxW: Math.max(0, maxW),
        b: orez(b, [0, K.maxWh]),
        oprava: orez(oprava, K.oprava),
        vcera,
        body: body.slice(-K.bodov),
        dni,
    };
}

/**
 * Riadok do logu Workera o učení (`/ucenie`): či sa model počítal, od kedy (`od`, „Začať odznova“) a z koľkých dní sa učil, dni klímy (všetky, s energiou,
 * s čidlom aspoň UCENIE_KLIMA.minBodov bodov, s teplotou po hodinách), snímky predpovede a čo vyšlo z klímy (null = nenaučená).
 * @param {Naucene} model @param {DenKlimy[]} klima @param {SnimkaPredpovede[]} snimky @param {boolean} pocital
 */
export function zaznamUcenia(model, klima, snimky, pocital) {
    const k = model.klima;
    return {
        pocital,
        od: model.od,
        dni: model.dni,
        klimaDni: klima.length,
        sEnergiou: klima.filter((x) => x.e !== null).length,
        sCidlom: klima.filter((x) => x.t !== null && x.n >= UCENIE_KLIMA.minBodov).length,
        poHodinach: klima.filter((x) => x.th).length,
        snimky: snimky.length,
        snimkyKlimy: klima.filter((x) => snimky.some((s) => s.d === x.d && s.t !== null)).length,
        klima: k ? { ua: k.ua, zaklad: k.zaklad, maxW: k.maxW, oprava: k.oprava, dni: k.dni } : null,
    };
}

/**
 * Má uložený model klimatizáciu v starom tvare (priamka M2)? Worker ho potom prepočíta a telefón si ho vypýta znova,
 * nečaká do zajtra. @param {unknown} model
 */
export const staraKlima = (model) => isObj(model) && isObj(model.klima) && !klimaZ(model.klima);

/** Má model od Workera či z úložiska tvar Naucene? @param {unknown} raw */
function tvarNaucene(raw) {
    if (!isObj(raw)) return false;
    const { dni, od, oprava, dom, bojler } = /** @type {Record<string, any>} */ (raw);
    const odOk = od === null || DATE_RE.test(String(od));
    const opravaOk = Array.isArray(oprava) && oprava.length === 3 && oprava.every((r) => cisla(r, 24));
    const domOk = isObj(dom) && cisla(dom.prac, 24) && cisla(dom.vik, 24);
    return Number.isInteger(dni) && dni >= 0 && odOk && opravaOk && domOk && tvarBojlera(bojler);
}

/** @param {unknown} b */
function tvarBojlera(b) {
    if (!isObj(b)) return false;
    const { pasma, vsetky } = /** @type {Record<string, unknown>} */ (b);
    return Array.isArray(pasma) && pasma.length === 3 && pasma.every(cisloAleboNic) && cisloAleboNic(vsetky);
}

/**
 * Naučený model od Workera, z úložiska telefónu (docs/navrhy/ucenie-vo-workeri.html) či zo zrkadla pre service worker
 * (shared/oznamenia.js, docs/navrhy/plan-dna-oznamenie-vt.html, O2). Dáta sú nedôveryhodné: čo nemá tvar Naucene, je
 * null - appka potom počíta sama, ranné oznámenie bez učenia. Hodnoty sa orežú na rozsahy, aké dáva naucene.
 * @param {unknown} raw @returns {Naucene | null}
 */
export function nauceneZ(raw) {
    if (!tvarNaucene(raw)) return null;
    const { dni, od, oprava, dom, bojler, klima } = /** @type {Naucene} */ (raw);
    const domKw = (/** @type {number[]} */ a) => a.map((x) => orez(x, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax]));
    const wh = (/** @type {number | null} */ x) => (x === null ? null : orez(x, UCENIE.bojlerWh));
    return {
        dni,
        od,
        oprava: oprava.map((r) => r.map((/** @type {number} */ k) => orez(k, UCENIE.oprava))),
        dom: { prac: domKw(dom.prac), vik: domKw(dom.vik) },
        bojler: { pasma: bojler.pasma.map(wh), vsetky: wh(bojler.vsetky) },
        klima: klimaZ(klima),
        zasuvky: zasuvkyZ(/** @type {Record<string, unknown>} */ (raw).zasuvky),
    };
}

/**
 * Naučené vlastné zásuvky z nedôveryhodných dát: zlé vypadnú, odber orezaný na PLAN_ZIVE.domMax, podiel na 0 až 1.
 * @param {unknown} raw @returns {NaucenaZasuvka[]}
 */
function zasuvkyZ(raw) {
    const kw = (/** @type {number[]} */ a) => a.map((x) => orez(x, [0, PLAN_ZIVE.domMax]));
    const p = (/** @type {unknown} */ x) => (cislo(x) ? orez(x, [0, 1]) : 0);
    return (Array.isArray(raw) ? raw : [])
        .filter(
            (z) =>
                isObj(z) && typeof z.k === 'string' && Number.isInteger(z.dni) && cisla(z.prac, 24) && cisla(z.vik, 24) && isObj(z.podiel),
        )
        .map((z) => ({ k: z.k, dni: z.dni, prac: kw(z.prac), vik: kw(z.vik), podiel: { prac: p(z.podiel.prac), vik: p(z.podiel.vik) } }));
}

/**
 * Od ktorého dňa sa domácnosť učí („Začať odznova“), keď ho Worker drží: neskorší z toho, čo má, a čo poslal telefón
 * pri prechode (jeho ucenie-od-v1). Deň po dnešku (`today`) či nezmysel sa neráta.
 * @param {unknown} stare @param {unknown} zTelefonu @param {string} today @returns {string | null}
 */
export function spolocneOd(stare, zTelefonu, today) {
    const den = (/** @type {unknown} */ x) => (typeof x === 'string' && DATE_RE.test(x) && x <= today ? x : null);
    const a = den(stare);
    const b = den(zTelefonu);
    return a && b ? (a > b ? a : b) : (a ?? b);
}
