import { UCENIE_KLIMA } from '../shared/config.js';
import { klimaUkaz } from '../shared/klima.js';
import { localDateKey } from '../shared/solar.js';
import { naucene, staryVypocet } from '../shared/ucenie.js';
import { ucenieZWorkera } from './data.js';
import { loadUcenie, loadUcenieWorkera, saveUcenieOd, saveUcenieWorkera } from './storage.js';

let beziDopyt = null;

function mojModel(zdroj) {
    const u = loadUcenieWorkera();
    return zdroj && u?.z === zdroj.nazov ? u : null;
}

function opravOd(today) {
    const { od } = loadUcenie();
    if (od && od > today) saveUcenieOd(today);
}

function vTelefone(today) {
    const vstup = loadUcenie();
    return naucene({ dni: [], snimky: vstup.snimky, behy: vstup.behy, today, od: vstup.od });
}

function teloDopytu(u, vstup, snimka) {
    const odznova = u?.o ? { odznova: true } : {};
    if (u?.n) return { snimky: snimka ? [snimka] : [], ...odznova };
    return { snimky: vstup.snimky, behy: vstup.behy, od: vstup.od, ...odznova };
}

const aktualny = (u, today, snimka) => u.d === today && (u.s || !snimka) && !u.o && !u.k;

const nedostatocny = (u, chceKlimu, nowMs) =>
    ((chceKlimu && !u.model?.klima) || staryVypocet(u.model)) && nowMs - (u.t ?? 0) >= UCENIE_KLIMA.znovaMin * 60000;

async function zWorkera(zdroj, today, chceKlimu, fetchImpl) {
    const vstup = loadUcenie();
    const u = mojModel(zdroj);
    const snimka = vstup.snimky.find((s) => s.d === today) ?? null;
    const nowMs = Date.now();
    if (u && aktualny(u, today, !!snimka) && !nedostatocny(u, chceKlimu, nowMs)) return;
    const model = await ucenieZWorkera(zdroj.pecat, teloDopytu(u, vstup, snimka), fetchImpl);
    if (!model) {
        if (u) saveUcenieWorkera({ ...u, t: nowMs });
        return;
    }
    const o = loadUcenieWorkera()?.o === true && !u?.o;
    saveUcenieWorkera({ d: today, z: zdroj.nazov, s: !!snimka, n: true, o, t: nowMs, model });
}

export async function obnovUcenie(store, fetchImpl = fetch) {
    const s = store.get();
    const today = localDateKey(new Date(), s.site.timezone);
    const zdroj = s.zdroj?.sposob === 'huawei-northbound' ? s.zdroj : null;
    opravOd(today);
    if (zdroj) {
        const chceKlimu = s.doma.includes('klima') || klimaUkaz(s.klima ?? null, Date.now());
        beziDopyt ??= zWorkera(zdroj, today, chceKlimu, fetchImpl).finally(() => (beziDopyt = null));
        await beziDopyt;
    }
    const model = mojModel(zdroj)?.model ?? vTelefone(today);
    if (JSON.stringify(model) !== JSON.stringify(store.get().ucenie)) store.setState({ ucenie: model });
}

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
