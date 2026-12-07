// História rozhodnutí bojlera v paneli Bojler dnes (docs/navrhy/bojler-historia.html, H1, 2. 12. 2026): včera a dnes na osi
// 0 - 24 h - čiara percent plného bojlera a pod ňou pás dôvodu (plán, slnko, čaká, plný, čaká na slnko, najnižšia, hranica, ručne) - a posledné zmeny
// slovom. Záznamy drží Worker (`bdg:`, pridajZaznam v shared/bojler-m2.js). Čistá funkcia - čas a pásmo ako parameter.

import { MINUTES_PER_DAY } from './config.js';
import { minutesToTimeStr } from './format.js';
import { addDays, localDateKey, localMinutes } from './solar.js';

/** @typedef {import('./bojler-m2.js').ZaznamM2} ZaznamM2 */
/** @typedef {import('./bojler-m2.js').DovodM2} DovodM2 */

export const HISTORIA_TEXTS = {
    nazov: 'Prečo práve vtedy',
    hodiny: '48 h',
    dni: { vcera: 'Včera', dnes: 'Dnes' },
    plny: 'plný',
    /** Pás dôvodu - legenda pod grafom. */
    dovody: /** @type {Record<DovodM2, string>} */ ({
        plan: 'hreje podľa plánu',
        slnko: 'zo slnka',
        caka: 'čaká',
        plny: 'plný',
        hranica: 'na hranici',
        rucne: 'ručne',
        najnizsia: 'pod najnižšou',
        bezSlnka: 'čaká na slnko',
    }),
    zapol: /** @type {Record<DovodM2, string>} */ ({
        plan: 'zapol podľa plánu',
        slnko: 'zapol zo slnka',
        caka: 'zapol',
        plny: 'zapol',
        hranica: 'zapol',
        rucne: 'zapol ručne',
        najnizsia: 'zapol, voda pod najnižšou',
        bezSlnka: 'zapol',
    }),
    vypol: 'vypol',
    vcera: 'včera',
    naPct: (/** @type {number} */ p) => `bojler na ${p} %`,
    preco: /** @type {Record<DovodM2, string>} */ ({
        plan: 'podľa plánu',
        slnko: 'prebytok klesol',
        caka: 'teraz netreba, plán hreje neskôr',
        plny: 'na zvyčajné odbery je teplej vody dosť',
        hranica: 'voda dosiahla hranicu teploty',
        rucne: 'ručne v Shelly',
        najnizsia: 'voda je znova nad najnižšou',
        bezSlnka: 'slnko neprišlo, plán hreje inokedy',
    }),
    znova: (/** @type {string} */ cas) => `teraz netreba, podľa plánu znova o ${cas}`,
};

/** Pás legendy v stálom poradí; čaká na slnko, najnižšia, hranica a ručne len keď v histórii sú. @type {DovodM2[]} */
const PORADIE = ['plan', 'slnko', 'caka', 'plny', 'bezSlnka', 'najnizsia', 'hranica', 'rucne'];
/** Koľko posledných zmien ukázať. */
const ZMENY = 4;

/** Pozícia minúty dňa v % osi. @param {number} m */
const naOsi = (m) => Math.round((m / MINUTES_PER_DAY) * 10000) / 100;

/**
 * História pre panel. Bez záznamov null. `termin.od` je najbližšia štvrťhodina plánu (minúta dňa) - posledné vypnutie
 * „čaká“ povie, kedy plán zapne znova.
 * @param {ZaznamM2[]} historia @param {Date} now @param {string} tz @param {number | null} [planOd]
 */
export function historiaPanela(historia, now, tz, planOd = null) {
    if (!historia.length) return null;
    const T = HISTORIA_TEXTS;
    const dnes = localDateKey(now, tz);
    const teraz = localMinutes(now, tz);
    const den = (/** @type {ZaznamM2} */ z) => localDateKey(new Date(z[0] * 60000), tz);
    const minuta = (/** @type {ZaznamM2} */ z) => localMinutes(new Date(z[0] * 60000), tz);
    const dni = [
        { d: addDays(dnes, -1), nazov: T.dni.vcera, koniec: MINUTES_PER_DAY },
        { d: dnes, nazov: T.dni.dnes, koniec: teraz },
    ].map(({ d, nazov, koniec }) => {
        const pred = historia.filter((z) => den(z) < d).pop();
        const body = /** @type {Array<{ m: number, z: ZaznamM2 }>} */ ([
            ...(pred ? [{ m: 0, z: pred }] : []),
            ...historia.filter((z) => den(z) === d).map((z) => ({ m: minuta(z), z })),
        ]);
        const pas = body
            .map((b, i) => ({ od: b.m, do: Math.min(koniec, body[i + 1]?.m ?? koniec), dovod: b.z[4] }))
            .filter((u) => u.do > u.od)
            .map((u) => ({ left: naOsi(u.od), width: Math.round((naOsi(u.do) - naOsi(u.od)) * 100) / 100, dovod: u.dovod }));
        return { nazov, ciara: body.map((b) => /** @type {[number, number]} */ ([naOsi(b.m), b.z[1]])), pas };
    });
    const pouzite = new Set(historia.map((z) => z[4]));
    return {
        nazov: T.nazov,
        hodiny: T.hodiny,
        plny: T.plny,
        dni,
        legenda: PORADIE.filter((d) => PORADIE.indexOf(d) < 4 || pouzite.has(d)).map((d) => ({ dovod: d, text: T.dovody[d] })),
        zmeny: zmenyHistorie(historia, minuta, planOd, (z) => den(z) !== dnes),
    };
}

/**
 * Posledné zmeny zapnutia, najnovšia prvá: kedy (zmena spred dneška má za slovom „včera“), čo a prečo.
 * @param {ZaznamM2[]} historia @param {(z: ZaznamM2) => number} minuta @param {number | null} planOd
 * @param {(z: ZaznamM2) => boolean} vcera
 */
function zmenyHistorie(historia, minuta, planOd, vcera) {
    const T = HISTORIA_TEXTS;
    const zmeny = historia.filter((z, i) => i > 0 && z[3] !== historia[i - 1][3]);
    return zmeny
        .slice(-ZMENY)
        .reverse()
        .map((z, i) => {
            const cas = minutesToTimeStr(minuta(z));
            const kedy = vcera(z) ? ` ${T.vcera}` : '';
            if (z[3] === 1) return { cas, text: T.zapol[z[4]] + kedy, pod: T.naPct(z[1]) };
            const znova = i === 0 && z[4] === 'caka' && planOd !== null;
            const pod = znova ? T.znova(minutesToTimeStr(/** @type {number} */ (planOd))) : T.preco[z[4]];
            return { cas, text: T.vypol + kedy, pod };
        });
}
