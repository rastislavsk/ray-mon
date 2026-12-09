// Denník dňa bojlera v paneli Bojler dnes (docs/navrhy/bojler-hlasky.html, D: U3 + R1 + F2, 9. 12. 2026): v zbalenej časti
// Prečo práve vtedy všetky dnešné zmeny - kedy, čo sa stalo a prečo - a nad čiarou „teraz“ to, čo príde: najbližší ohrev plánu,
// zvyčajný odber a drahá sieť. Graf 48 h (čiara percent a pás dôvodu, docs/navrhy/bojler-historia.html) je zrušený. Záznamy
// drží Worker (`bdg:`, pridajZaznam v shared/bojler-m2.js). Čistá funkcia - čas a pásmo ako parameter.

import { menoOdberu } from './bojler-m2.js';
import { minutesToTimeStr, plural } from './format.js';
import { localDateKey, localMinutes } from './solar.js';

/** @typedef {import('./bojler-m2.js').ZaznamM2} ZaznamM2 */
/** @typedef {import('./bojler-m2.js').DovodM2} DovodM2 */
/** Zdroj, ktorým bojler hrial (farba bodky ako úsek pásu), alebo null pri vypnutí. @typedef {'slnko' | 'siet' | 'vt' | null} Zdroj */

/** Pred ktorým odberom (menoOdberu): „pred večerom“. */
const PRED = /** @type {Record<string, string>} */ ({
    ráno: 'ránom',
    'na obed': 'obedom',
    poobede: 'poobedím',
    večer: 'večerom',
    'v noci': 'nocou',
});
/** Do ktorého odberu: „do večera“. */
const DO = /** @type {Record<string, string>} */ ({
    ráno: 'rána',
    'na obed': 'obeda',
    poobede: 'poobedia',
    večer: 'večera',
    'v noci': 'noci',
});

/** Odber v minúte dňa slovom za „pred“: „večerom“. @param {number} min */
export const predOdberom = (min) => PRED[menoOdberu(min)];
/** Odber v minúte dňa slovom za „do“: „večera“. @param {number} min */
export const doOdberu = (min) => DO[menoOdberu(min)];

export const DENNIK_TEXTS = {
    nazov: 'Prečo práve vtedy',
    /** Vpravo v zbalenom riadku: koľko zmien dnes. */
    pocet: (/** @type {number} */ n) => `dnes ${n} ${plural(n, ['zmena', 'zmeny', 'zmien'])}`,
    teraz: (/** @type {string} */ cas) => `teraz ${cas}`,
    vypol: 'vypol',
    zapol: {
        plan: (/** @type {number} */ p) => `zapol podľa plánu pri ${p} %`,
        slnko: (/** @type {number} */ p) => `zapol zo slnka pri ${p} %`,
        rucne: 'zapol ručne',
        ine: 'zapol',
    },
    /** Prečo zapol. */
    precoZapol: {
        plan: (/** @type {string | null} */ kedy) => (kedy ? `najlacnejší čas pred ${kedy}` : 'najlacnejší čas pred odberom'),
        slnko: 'prebytok stačil na bojler',
        najnizsia: (/** @type {string} */ t, /** @type {number} */ min) => `voda klesla na ${t}, pod najnižšiu ${min} °C`,
        rucne: 'riadi Shelly',
        ine: (/** @type {number} */ p) => `bojler mal ${p} %`,
    },
    /** Prečo vypol (dôvod záznamu, ktorý ho vypol). */
    precoVypol: {
        plny: 'na zvyčajné odbery je teplej vody dosť',
        caka: (/** @type {string | null} */ dalsi) => (dalsi ? `úsek plánu skončil, ďalší o ${dalsi}` : 'úsek plánu skončil'),
        slnko: 'prebytok klesol pod polovicu príkonu',
        bezSlnka: (/** @type {string | null} */ kam) =>
            kam ? `predpoveď sľubovala slnko, neprišlo – presunuté na ${kam}` : 'predpoveď sľubovala slnko, neprišlo',
        hranica: (/** @type {string | null} */ t) => (t ? `voda má ${t}, hranica z Nastavenia` : 'voda dosiahla hranicu z Nastavenia'),
        najnizsia: (/** @type {string | null} */ t) => (t ? `voda má znova ${t}` : 'voda je znova nad najnižšou'),
        rucne: 'ručne v Shelly',
        plan: 'podľa plánu',
    },
    termostat: { co: 'termostat vypol', preco: 'voda nahriata, teplotu môžeš upraviť na bojleri' },
    /** Čo príde (F2). */
    plan: { co: 'zapne podľa plánu', preco: (/** @type {string} */ doC) => `do ${doC}` },
    odber: { co: 'zvyčajný odber', preco: (/** @type {number} */ p) => `treba asi ${p} %` },
    draha: { co: 'drahá sieť', preco: (/** @type {string} */ doC) => `do ${doC} zo siete nehreje` },
};

/** Teplota záznamu (desatiny °C) ako „43 °C“, bez nej null. @param {number | null} t */
const stupneZ = (t) => (t === null ? null : `${Math.round(t / 10)} °C`);

/**
 * Riadok denníka: čas, zdroj (bodka), čo sa stalo a prečo; budúci je slabší. Čiara „teraz“ má len `cara`.
 * @typedef {{ cas: string, zdroj: Zdroj, co: string, preco: string, buduce?: boolean } | { cara: string }} RiadokDennika
 */

/**
 * Čo príde dnes (F2), minúty dňa: najbližší úsek plánu [od, do], zvyčajný odber (minúta a percentá plného) a drahá sieť [od, do].
 * @typedef {{ plan: [number, number] | null, odber: { min: number, p: number } | null, draha: [number, number] | null }} Buduce
 */

/**
 * Denník pre panel. Bez dnešných zmien aj bez toho, čo príde, null.
 * @param {ZaznamM2[]} historia @param {Date} now @param {string} tz
 * @param {{ buduce: Buduce, hotovo: number | null, najnizsiaC: number, odbery: number[], zdroj: (m: number) => Zdroj }} k
 * `hotovo` minúta, keď dnes vypol termostat; `odbery` minúty dnešných zvyčajných odberov (pre „pred večerom“); `zdroj` čím
 * bojler hrial v minúte dňa.
 */
export function dennikPanela(historia, now, tz, k) {
    const dnes = localDateKey(now, tz);
    const teraz = localMinutes(now, tz);
    const minuta = (/** @type {ZaznamM2} */ z) => localMinutes(new Date(z[0] * 60000), tz);
    const zmeny = historia
        .map((z, i) => ({ z, pred: historia[i - 1] }))
        .filter(({ z, pred }) => localDateKey(new Date(z[0] * 60000), tz) === dnes && (pred ? pred[3] !== z[3] : z[3] === 1))
        .map(({ z }) => ({ m: minuta(z), z }));
    // Kedy plán po vypnutí zapol znova: najbližšie zapnutie podľa plánu, pri poslednom vypnutí najbližší úsek plánu.
    const dalsiPlan = (/** @type {number} */ m) => {
        const z = zmeny.find((x) => x.m > m && x.z[3] === 1 && x.z[4] === 'plan');
        const od = z ? z.m : k.buduce.plan?.[0];
        return od == null ? null : minutesToTimeStr(od);
    };
    const kedy = (/** @type {number} */ m) => {
        const o = k.odbery.find((x) => x > m);
        return o === undefined ? null : predOdberom(o);
    };
    const minule = zmeny.map(({ m, z }) => ({ m, r: riadok(z, m, k, dalsiPlan, kedy) }));
    if (k.hotovo !== null && k.hotovo <= teraz)
        minule.push({ m: k.hotovo, r: { cas: minutesToTimeStr(k.hotovo), zdroj: null, ...DENNIK_TEXTS.termostat } });
    minule.sort((a, b) => b.m - a.m);
    const buduce = buducie(k.buduce, teraz);
    if (!minule.length && !buduce.length) return null;
    return {
        nazov: DENNIK_TEXTS.nazov,
        pocet: minule.length ? DENNIK_TEXTS.pocet(minule.length) : '',
        /** @type {RiadokDennika[]} */
        riadky: [...buduce, { cara: DENNIK_TEXTS.teraz(minutesToTimeStr(teraz)) }, ...minule.map((x) => x.r)],
    };
}

/**
 * Riadok jednej zmeny: zapol (zdroj z behu, percentá) či vypol, a prečo.
 * @param {ZaznamM2} z @param {number} m minúta dňa @param {{ najnizsiaC: number, zdroj: (m: number) => Zdroj }} k
 * @param {(m: number) => string | null} dalsiPlan @param {(m: number) => string | null} kedy
 * @returns {RiadokDennika}
 */
function riadok(z, m, k, dalsiPlan, kedy) {
    const T = DENNIK_TEXTS;
    const [, p, t, zapnute, dovod] = z;
    const cas = minutesToTimeStr(m);
    if (zapnute === 1) {
        const P = T.precoZapol;
        const co =
            dovod === 'plan' ? T.zapol.plan(p) : dovod === 'slnko' ? T.zapol.slnko(p) : dovod === 'rucne' ? T.zapol.rucne : T.zapol.ine;
        const preco =
            dovod === 'plan'
                ? P.plan(kedy(m))
                : dovod === 'slnko'
                  ? P.slnko
                  : dovod === 'najnizsia' && t !== null
                    ? P.najnizsia(/** @type {string} */ (stupneZ(t)), k.najnizsiaC)
                    : dovod === 'rucne'
                      ? P.rucne
                      : P.ine(p);
        return { cas, zdroj: k.zdroj(m) ?? (dovod === 'slnko' ? 'slnko' : 'siet'), co, preco };
    }
    return { cas, zdroj: null, co: T.vypol, preco: precoVypol(dovod, stupneZ(t), dalsiPlan(m)) };
}

/** Prečo vypol. @param {DovodM2} dovod @param {string | null} t @param {string | null} dalsi */
function precoVypol(dovod, t, dalsi) {
    const V = DENNIK_TEXTS.precoVypol;
    if (dovod === 'caka') return V.caka(dalsi);
    if (dovod === 'bezSlnka') return V.bezSlnka(dalsi);
    if (dovod === 'hranica') return V.hranica(t);
    if (dovod === 'najnizsia') return V.najnizsia(t);
    return V[dovod];
}

/**
 * Budúce riadky nad čiarou „teraz“, najneskorší hore: drahá sieť, zvyčajný odber, najbližší ohrev plánu (každé len dnes a po teraz).
 * @param {Buduce} b @param {number} teraz @returns {RiadokDennika[]}
 */
function buducie(b, teraz) {
    const T = DENNIK_TEXTS;
    /** @type {Array<{ m: number, r: RiadokDennika }>} */
    const r = [];
    if (b.plan && b.plan[0] > teraz)
        r.push({
            m: b.plan[0],
            r: {
                cas: minutesToTimeStr(b.plan[0]),
                zdroj: null,
                co: T.plan.co,
                preco: T.plan.preco(minutesToTimeStr(b.plan[1])),
                buduce: true,
            },
        });
    if (b.odber && b.odber.min > teraz)
        r.push({
            m: b.odber.min,
            r: { cas: minutesToTimeStr(b.odber.min), zdroj: null, co: T.odber.co, preco: T.odber.preco(b.odber.p), buduce: true },
        });
    if (b.draha && b.draha[0] > teraz)
        r.push({
            m: b.draha[0],
            r: {
                cas: minutesToTimeStr(b.draha[0]),
                zdroj: 'vt',
                co: T.draha.co,
                preco: T.draha.preco(minutesToTimeStr(b.draha[1])),
                buduce: true,
            },
        });
    return r.sort((a, c) => c.m - a.m).map((x) => x.r);
}
