// Učenie Plánu dňa v telefóne (docs/navrhy/plan-dna-ucenie.html, docs/navrhy/ucenie-vo-workeri.html). Pri Huawei
// Northbound model počíta Worker a všetky telefóny domácnosti dostanú ten istý: telefón sa pýta raz za deň, keď má novú
// snímku predpovede dneška (Worker berie prvú) a pri „Začať odznova“. Prvýkrát mu pošle aj všetko, čo sa naučil sám
// (snímky, behy, od kedy sa učí). Kým model od Workera nemá, alebo pri inom zdroji merania, ho počíta sám zo snímok
// a behov v telefóne (shared/ucenie.js). Model ide do stavu; karty ho vidia cez render a Plán dňa.

import { UCENIE_KLIMA } from '../shared/config.js';
import { klimaUkaz } from '../shared/klima.js';
import { localDateKey } from '../shared/solar.js';
import { naucene } from '../shared/ucenie.js';
import { ucenieZWorkera } from './data.js';
import { loadUcenie, loadUcenieWorkera, saveUcenieOd, saveUcenieWorkera } from './storage.js';

/** Úložisko stavu, ako ho učenie potrebuje. @typedef {import('./refresh.js').RefreshStore} Store */

/** Dopyt na Workera, ktorý práve beží - obnova dát každú minútu naň počká a druhý nepošle. @type {Promise<void> | null} */
let beziDopyt = null;

/** Model od Workera pre toto meranie (iná elektráreň má iný). @param {{ nazov: string } | null} zdroj */
function mojModel(zdroj) {
    const u = loadUcenieWorkera();
    return zdroj && u?.z === zdroj.nazov ? u : null;
}

/** Model z toho, čo má telefón (iný zdroj merania, alebo kým nemá model od Workera). @param {string} today */
function vTelefone(today) {
    const vstup = loadUcenie();
    return naucene({ dni: vstup.historia?.dni ?? [], snimky: vstup.snimky, behy: vstup.behy, today, od: vstup.od });
}

/**
 * Čo poslať Workeru: dnešnú snímku predpovede, prvýkrát (`n`) všetko, čo sa telefón naučil sám, a čakajúce „Začať odznova“.
 * @param {import('./storage.js').UcenieWorkera | null} u @param {ReturnType<typeof loadUcenie>} vstup
 * @param {import('../shared/historia.js').SnimkaPredpovede | null} snimka
 */
function teloDopytu(u, vstup, snimka) {
    const odznova = u?.o ? { odznova: true } : {};
    if (u?.n) return { snimky: snimka ? [snimka] : [], ...odznova };
    return { snimky: vstup.snimky, behy: vstup.behy, od: vstup.od, ...odznova };
}

/**
 * Má telefón dnešný model, ktorý netreba obnoviť? Nie, keď Worker ešte nemá dnešnú snímku, čaká „Začať odznova“ alebo
 * má model klímu v starom tvare (priamka spred C + B, `k` z úložiska - vypýta sa hneď, nie až zajtra).
 * @param {import('./storage.js').UcenieWorkera} u @param {string} today @param {boolean} snimka má telefón dnešnú snímku
 */
const aktualny = (u, today, snimka) => u.d === today && (u.s || !snimka) && !u.o && !u.k;

/**
 * Chýba v modeli klíma, ktorú má domácnosť v Čo máš doma, a od posledného dopytu prešlo UCENIE_KLIMA.znovaMin minút?
 * @param {import('./storage.js').UcenieWorkera} u @param {boolean} chceKlimu @param {number} nowMs
 */
const bezKlimy = (u, chceKlimu, nowMs) => chceKlimu && !u.model?.klima && nowMs - (u.t ?? 0) >= UCENIE_KLIMA.znovaMin * 60000;

/**
 * Model od Workera: pošle, čo Worker ešte nemá, a uloží, čo vrátil. Bez odpovede ostáva, čo telefón mal.
 * @param {import('../shared/zdroje.js').Zdroj} zdroj @param {string} today @param {boolean} chceKlimu je klíma v Čo máš doma
 * @param {typeof fetch} fetchImpl
 */
async function zWorkera(zdroj, today, chceKlimu, fetchImpl) {
    const vstup = loadUcenie();
    const u = mojModel(zdroj);
    const snimka = vstup.snimky.find((s) => s.d === today) ?? null;
    const nowMs = Date.now();
    if (u && aktualny(u, today, !!snimka) && !bezKlimy(u, chceKlimu, nowMs)) return;
    const model = await ucenieZWorkera(zdroj.pecat, teloDopytu(u, vstup, snimka), fetchImpl);
    // Bez odpovede ostáva, čo telefón mal - s časom pokusu, nech sa kvôli klíme nepýta pri každej obnove.
    if (!model) {
        if (u) saveUcenieWorkera({ ...u, t: nowMs });
        return;
    }
    // „Začať odznova“ stlačené počas dopytu čaká na ďalší.
    const o = loadUcenieWorkera()?.o === true && !u?.o;
    saveUcenieWorkera({ d: today, z: zdroj.nazov, s: !!snimka, n: true, o, t: nowMs, model });
}

/**
 * Prepočíta model učenia: pri Huawei Northbound z Workera (najviac jeden dopyt naraz), inak v telefóne.
 * @param {Store} store @param {typeof fetch} [fetchImpl]
 */
export async function obnovUcenie(store, fetchImpl = fetch) {
    const s = store.get();
    const today = localDateKey(new Date(), s.site.timezone);
    const zdroj = s.zdroj?.sposob === 'huawei-northbound' ? s.zdroj : null;
    if (zdroj) {
        // Klíma je doma, aj keď nie je zapnutá v Čo máš doma, ale jej Shelly sa ozýva (L5b, ako dlaždica a Nastavenie).
        const chceKlimu = s.doma.includes('klima') || klimaUkaz(s.klima ?? null, Date.now());
        beziDopyt ??= zWorkera(zdroj, today, chceKlimu, fetchImpl).finally(() => (beziDopyt = null));
        await beziDopyt;
    }
    const model = mojModel(zdroj)?.model ?? vTelefone(today);
    if (JSON.stringify(model) !== JSON.stringify(store.get().ucenie)) store.setState({ ucenie: model });
}

/**
 * „Začať odznova“ v Nastavení: appka sa učí až od dneška - pri Huawei Northbound celá domácnosť (Worker). Kým to
 * Worker nepotvrdí, čaká to v úložisku a telefón zatiaľ počíta sám.
 * @param {Store} store
 */
export async function zacniOdznova(store) {
    const s = store.get();
    saveUcenieOd(localDateKey(new Date(), s.site.timezone));
    if (s.zdroj?.sposob === 'huawei-northbound') {
        const u = mojModel(s.zdroj);
        saveUcenieWorkera({ d: u?.d ?? '', z: s.zdroj.nazov, s: u?.s ?? false, n: u?.n ?? false, o: true, model: null });
    }
    await beziDopyt;
    return obnovUcenie(store);
}
