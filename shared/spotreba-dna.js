// Spotreba domácnosti za celý iný deň predpovede: z čoho sa skladá a koľko je spolu. Ráta s ňou tok iného dňa na karte
// Teraz (docs/navrhy/teraz-pole-ine-dni.html) aj detail dňa na karte 7 dní (docs/navrhy/7dni-detail-dna.html, A) - obe
// musia ukázať to isté číslo. Čisté funkcie, čas a dáta prichádzajú v parametroch.

import { programDraw } from './mozem-jadro.js';
import { chosen } from './plan-dna.js';
import { bojlerRiadeny } from './teraz-bojler.js';
import { domSKlimou, klimaKw, potrebaBojlera, teplotaDna } from './ucenie.js';

/** Súčet poľa. @param {number[]} a */
const suma = (a) => a.reduce((x, y) => x + y, 0);

/**
 * Ráta deň s bojlerom? Keď je v Čo máš doma, alebo ho riadi zásuvka (vtedy ho volajúci zo spotrebičov plánu vynecháva).
 * @param {import('./day-plan.js').PlanInput} input @param {readonly string[]} devices
 */
export const maBojler = (input, devices) => devices.includes('bojler') || (!!input.bojler && bojlerRiadeny(input.bojler, input.now));

/**
 * Spotrebiče, s ktorými radí Plán dňa: veci doma bez bojlera, ktorý riadi zásuvka - ten má vlastnú dlaždicu a deň s ním
 * ráta zvlášť (maBojler). `?? null`: starý web/state.js z cache po nasadení pole bojler nemá.
 * @param {readonly string[]} doma @param {import('./bojler.js').BojlerInfo | null | undefined} bojler @param {Date} now
 */
export const spotrebicePlanu = (doma, bojler, now) => (bojlerRiadeny(bojler ?? null, now) ? doma.filter((d) => d !== 'bojler') : doma);

/** Energia typického programu spotrebiča v kWh - toľko, koľko odoberie programDraw. @param {{ item: import('./plan-dna.js').MozemItem, device: { powerKw: number } }} v */
export const energiaProgramu = ({ item, device }) => suma(programDraw(item, device.powerKw).map((x) => x.kw)) / 60;

/**
 * Spotreba za deň `day` v kWh po častiach: dom bez klimatizácie (naučený profil s vlastnými zásuvkami, bez učenia
 * HOUSE_BASE_KW), klimatizácia podľa predpovede dňa (klimaKw), bojler podľa naučenej potreby pri teplote dňa
 * (potrebaBojlera, keď ho deň má - maBojler) a typický program každého ďalšieho spotrebiča Plánu dňa, lebo plán iného
 * dňa ich rozvrhne všetky (zo slnka alebo núdzovo). Auto v pláne nie je, nie je ani tu.
 * @param {import('./day-plan.js').PlanInput} input @param {import('./solar.js').ForecastDay} day @param {readonly string[]} devices
 */
export function spotrebaDna(input, day, devices) {
    const days = input.forecast?.days;
    const klima = suma(klimaKw(input.ucenie, days, day.date));
    const domSKlimouKwh = suma(domSKlimou(input.ucenie, days, day.date));
    const bojler = maBojler(input, devices) ? potrebaBojlera(input.ucenie, teplotaDna(day)) / 1000 : 0;
    const spotrebice = suma(
        chosen(devices)
            .filter(({ item }) => item.id !== 'bojler')
            .map(energiaProgramu),
    );
    return { dom: domSKlimouKwh - klima, klima, bojler, spotrebice, spolu: domSKlimouKwh + bojler + spotrebice };
}
