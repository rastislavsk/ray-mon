import {
    ODBERY,
    WORKER_AUTO_OZNAM_URL,
    WORKER_BOJLER_OZNAM_URL,
    WORKER_BOJLER_TERMIN_OZNAM_URL,
    WORKER_SPOTREBIC_OZNAM_URL,
    WORKER_TELEFON_ELEKTRAREN_URL,
    WORKER_VETRANIE_OZNAM_URL,
} from '../shared/config.js';
import { poZmeneElektrarne } from '../shared/oznam-stav.js';
import { odberPriStarte, odberSTextom, zapisOdber } from './oznamenia.js';
import {
    loadOdberZmena,
    saveAutoOznam,
    saveBojlerOznam,
    saveBojlerTerminOznam,
    saveOdberZmena,
    saveVetranieOznam,
    saveZasuvkaOznam,
} from './storage.js';

const DRUHY = {
    bojler: { url: WORKER_BOJLER_OZNAM_URL, on: 'bojlerOznam', stav: 'bojlerOznamStav', save: saveBojlerOznam, vypnute: false },
    termin: {
        url: WORKER_BOJLER_TERMIN_OZNAM_URL,
        on: 'bojlerTerminOznam',
        stav: 'bojlerTerminOznamStav',
        save: saveBojlerTerminOznam,
        vypnute: false,
    },
    zasuvka: { url: WORKER_SPOTREBIC_OZNAM_URL, on: 'zasuvkaOznam', stav: 'zasuvkaOznamStav', save: saveZasuvkaOznam, vypnute: false },
    vetranie: { url: WORKER_VETRANIE_OZNAM_URL, on: 'vetranieOznam', stav: 'vetranieOznamStav', save: saveVetranieOznam, vypnute: false },
    auto: {
        url: WORKER_AUTO_OZNAM_URL,
        on: 'autoOznam',
        stav: 'autoOznamStav',
        save: saveAutoOznam,
        vypnute: { z: false, k: false },
    },
};
const MENA =  (Object.keys(DRUHY));

const pecatNb = (zdroj) => (zdroj?.sposob === 'huawei-northbound' ? zdroj.pecat : null);
const volba = (s, m) =>  (s[DRUHY[m].on] ?? DRUHY[m].vypnute);
const zapnute = (v) => (typeof v === 'object' ? v.z || v.k : v);
const pribudlo = (nova, stara) =>
    typeof nova === 'object' && typeof stara === 'object' ? (nova.z && !stara.z) || (nova.k && !stara.k) : zapnute(nova) && !zapnute(stara);
const telo = (v) => (typeof v === 'object' ? { z: v.z, k: v.k } : { on: v });

function uloz(store, m, v, stav = null) {
    DRUHY[m].save(v);
    store.setState( ({ [DRUHY[m].on]: v, [DRUHY[m].stav]: stav }));
}

 let rad = Promise.resolve();
const vRade = (fn) => {
    const p = rad.then(fn);
    rad = p.catch(() => null);
    return p;
};

export async function zmenOznam(store, m, nova) {
    const { stav } = DRUHY[m];
    const s = store.get();
    if (s[stav] === 'uklada') return;
    if (!pecatNb(s.zdroj)) return zapnute(nova) ? undefined : uloz(store, m, nova);
    store.setState( ({ [stav]: 'uklada' }));
    const odber = await odberSTextom(pribudlo(nova, volba(s, m)));
    const vysledok = await vRade(async () => {
        if (odber === null || typeof odber === 'string') return zapnute(nova) ? (odber ?? 'chyba') : 'ok';
        if (!(await dokonciZmenu(store))) return 'chyba';
        const pecat = pecatNb(store.get().zdroj);
        return pecat ? zapisOdber(DRUHY[m].url, { pecat, ...odber, ...telo(nova) }) : 'chyba';
    });
    if (vysledok === 'ok') uloz(store, m, nova);
    else store.setState( ({ [stav]: vysledok === 'odmietnute' ? 'chyba' : vysledok }));
    void vRade(() => odloz(store));
}

export const zmenOznamAuta = (store, cast, on) =>
    zmenOznam(store, 'auto', { ...(store.get().autoOznam ?? { z: false, k: false }), [cast]: on });

export function vypniOznam(store, m) {
    if (zapnute(volba(store.get(), m))) void zmenOznam(store, m, DRUHY[m].vypnute);
}

async function poslednaAdresa() {
    try {
        const r = await (await caches.open(ODBERY.cache)).match(ODBERY.subor);
        const adresa = r && (await r.json()).endpoint;
        return typeof adresa === 'string' ? adresa : undefined;
    } catch {
        return undefined;
    }
}

async function obnov(store) {
    const mena = MENA.filter((m) => zapnute(volba(store.get(), m)));
    if (!mena.length || !pecatNb(store.get().zdroj)) return true;
    const odber = await odberPriStarte();
    if (odber === 'offline') return false;
    if (typeof odber === 'string') {
        for (const m of mena) uloz(store, m, DRUHY[m].vypnute, odber);
        return true;
    }
    const predosla = await poslednaAdresa();
    const adresa = predosla && predosla !== odber.endpoint ? { ...odber, predosly: predosla } : odber;
    const vysledky = [];
    for (const m of mena) vysledky.push(await posliZapnute(store, m, adresa));
    return !vysledky.includes('chyba');
}

async function posliZapnute(store, m, adresa) {
    const v = volba(store.get(), m);
    const pecat = pecatNb(store.get().zdroj);
    if (!pecat || !zapnute(v)) return 'ok';
    const r = await zapisOdber(DRUHY[m].url, { pecat, ...adresa, ...telo(v) });
    if (r === 'plno') uloz(store, m, DRUHY[m].vypnute, 'plno');
    return r;
}

let odlozene;

function naPoslanie(s) {
    const pecat = pecatNb(s.zdroj);
    if (!pecat) return [];
    return MENA.filter((m) => zapnute(volba(s, m))).map((m) => ({ url: DRUHY[m].url, telo: { pecat, ...telo(volba(s, m)) } }));
}

async function odloz(store) {
    if (treba || !('caches' in window)) return;
    const poslat = naPoslanie(store.get());
    const text = JSON.stringify(poslat);
    if (text === odlozene) return;
    try {
        const odber = poslat.length ? await odberSTextom(false) : null;
        if (odber && typeof odber !== 'string')
            await (await caches.open(ODBERY.cache)).put(ODBERY.subor, new Response(JSON.stringify({ endpoint: odber.endpoint, poslat })));
        else await caches.delete(ODBERY.cache);
        odlozene = text;
    } catch {
    }
}

async function porovnaj(dopyt) {
    try {
        const res = await fetch(WORKER_TELEFON_ELEKTRAREN_URL, {
            method: 'POST',
            body: JSON.stringify(dopyt),
            signal: AbortSignal.timeout(15000),
        });
        if (res.status === 400) return { stara: null, nova: null };
        return res.ok ? await res.json() : null;
    } catch {
        return null;
    }
}

async function znackyZmeny(z, nova) {
    const odber = await odberSTextom(false);
    const endpoint = odber && typeof odber !== 'string' ? odber.endpoint : undefined;
    const znacky = z.znacka ? [z.znacka] : [];
     let novaZnacka = null;
    for (const stara of z.odhlas.length ? z.odhlas : [undefined]) {
        const r = await porovnaj({ stara, nova: nova ?? undefined, endpoint });
        if (!r) return null;
        if (r.stara) znacky.push(r.stara);
        novaZnacka = r.nova;
    }
    return { znacky, nova: novaZnacka };
}

function vypniVsetky(store) {
     const bolo = {};
    for (const m of MENA) {
        const v = volba(store.get(), m);
        if (!zapnute(v)) continue;
        bolo[m] = v;
        uloz(store, m, DRUHY[m].vypnute);
    }
    return bolo;
}

function vratVolby(store, volby) {
    for (const m of MENA) if (volby[m] !== undefined && !zapnute(volba(store.get(), m))) uloz(store, m, volby[m]);
}

async function dokonciZmenu(store) {
    const z = loadOdberZmena();
    const nova = pecatNb(store.get().zdroj);
    if (!z || (!z.odhlas.length && !nova)) return true;
    const r = await znackyZmeny(z, nova);
    if (!r) return false;
    if (JSON.stringify(loadOdberZmena()) !== JSON.stringify(z) || pecatNb(store.get().zdroj) !== nova) return false;
    if (r.nova && r.znacky.includes(r.nova)) {
        vratVolby(store, z.volby);
        saveOdberZmena(null);
        return true;
    }
    const volby = { ...z.volby, ...vypniVsetky(store) };
    saveOdberZmena(nova ? null : { odhlas: [], znacka: r.znacky.at(-1) ?? null, volby });
    return true;
}

let treba = true;
let naposledy = 0;
let bezi = false;

async function zosulad(store) {
    bezi = true;
    naposledy = Date.now();
    await vRade(async () => {
        treba = !((await dokonciZmenu(store)) && (await obnov(store)));
        await odloz(store);
    }).catch(() => null);
    bezi = false;
}

export function zmenaElektrarne(store, stary) {
    const s = store.get();
    if ((stary?.pecat ?? null) === (s.zdroj?.pecat ?? null)) return;
    const zapnuteNiektore = MENA.some((m) => zapnute(volba(s, m)));
    const zmena = poZmeneElektrarne(loadOdberZmena(), zapnuteNiektore ? pecatNb(stary) : null);
    if (!zmena) return;
    saveOdberZmena(zmena);
    treba = true;
    void zosulad(store);
}

export function initOznamDomacnosti(store) {
    void zosulad(store);
    store.subscribe(() => {
        if (bezi) return;
        if (treba) {
            if (Date.now() - naposledy >= ODBERY.znovaMs) void zosulad(store);
        } else if (JSON.stringify(naPoslanie(store.get())) !== odlozene) void vRade(() => odloz(store));
    });
}
