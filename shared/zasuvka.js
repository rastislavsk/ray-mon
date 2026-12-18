// Spotrebič na zásuvke Shelly (docs/navrhy/pracka-zasuvka.html, A + U1 + K2 + S2): z minútových hlásení zásuvky
// (príkon a počítadlo energie) rozozná beh práčky, sušičky či umývačky. Beh ide do spoločných behov „Už beží“
// (shared/bezi.js) - kým beží, s koncom podľa typickej dĺžky, po skončení so skutočným. Zásuvka nič neprepína.
// Čisté funkcie: Durable Object účtu (worker/src/ucet.js) drží stav a čas dáva v parametroch.

import { MINUTES_PER_DAY, MOZEM_ITEMS, ZASUVKA } from './config.js';
import { doStvrte, zoSiete } from './slnko-spotrebicov.js';
import { localDateKey, localMinutes } from './solar.js';
import { behySpravy } from './bezi.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;

/** ID zariadenia Shelly (napr. shellyplugmg3-8cbfea9a1b2c): len písmená, číslice a pomlčky. */
const ID_ZARIADENIA = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Beh, ktorý práve beží: začiatok (ms), počítadlo energie na začiatku (Wh), miestny deň a minúta začiatku, posledná
 * chvíľa s príkonom (ms) a prvá chvíľa pod prahom (ms), kým príkon znova nestúpne; počas pauzy hlásenia nad prahom za
 * sebou (`np`) a či už nameral energiu na potvrdenie (`ok`, beh spred 3. 12. 2026 ho nemá a platí ako potvrdený).
 * `q`: energia po štvrťhodinách od tej, v ktorej beh začal, [Wh, Wh zo siete] (shared/slnko-spotrebicov.js) - beh spred
 * 9. 12. 2026 ho nemá.
 * @typedef {{ at: number, e0: number, d: string, m: number, nad: number, pod: number | null, np?: number, ok?: boolean,
 *   q?: Array<[number, number]> }} BehZasuvky
 */
/**
 * Stav jednej zásuvky: zariadenie, posledné hlásenie (čas, príkon W, energia Wh), hlásenia nad prahom za sebou pred
 * začiatkom behu (`nad`, prvé z nich `od` s energiou `e0`), beh a dokončené behy (dĺžka v minútach, energia Wh, miestny
 * deň a minúta začiatku - tie od 28. 11. 2026, staršie ich nemajú; od 9. 12. 2026 aj začiatok `od` (ms) a štvrťhodiny `q`).
 * @typedef {{ id: string, at: number, w: number, e: number, nad: number, od: number | null, e0: number,
 *   beh: BehZasuvky | null, behy: Array<{ min: number, wh: number, d?: string, m?: number, od?: number, q?: Array<[number, number]> }> }} StavZasuvky
 */
/** Hlásenie zásuvky: zariadenie, čas, príkon (W) a počítadlo energie (Wh). @typedef {{ id: string, at: number, w: number, e: number }} Hlasenie */
/**
 * Stav zásuvky pre appku: posledné hlásenie, príkon a či spotrebič beží; zmeraná energia bežiaceho behu (`wh`) a dnešných
 * skončených behov podľa minúty začiatku (`dnes`) pre panel spotrebiča - od staršieho Workera chýbajú. Pri behu so
 * štvrťhodinami aj jeho začiatok `od` (ms) a `q` - z nich appka vie slnko, sieť a drahú sieť (zdrojeBehu).
 * @typedef {{ m: number, wh: number, od?: number, q?: Array<[number, number]> }} BehInfo
 * @typedef {{ at: number, w: number, bezi: boolean, wh?: number, od?: number, q?: Array<[number, number]>, dnes?: BehInfo[] }} ZasuvkaInfo
 */

/** Konečné číslo. @param {unknown} v @returns {v is number} */
const cislo = (v) => typeof v === 'number' && Number.isFinite(v);

/** Môže byť spotrebič na zásuvke? @param {unknown} vec @returns {vec is string} */
export const vecZasuvky = (vec) => typeof vec === 'string' && ZASUVKA.veci.includes(vec);

/**
 * Hlásenie od skriptu (nedôveryhodné): zariadenie, príkon a energia, inak null.
 * @param {{ id: unknown, w: unknown, e: unknown }} raw @param {number} at @returns {Hlasenie | null}
 */
export function hlasenieZ(raw, at) {
    if (typeof raw.id !== 'string' || !ID_ZARIADENIA.test(raw.id) || !cislo(raw.w) || !cislo(raw.e)) return null;
    return { id: raw.id, at, w: Math.max(0, raw.w), e: Math.max(0, raw.e) };
}

/** Medián. @param {number[]} a */
function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

/**
 * Typická dĺžka behu spotrebiča (min): medián posledných behov zo zásuvky, kým ich nie je ZASUVKA.typMinBehov, program
 * z MOZEM_ITEMS. @param {string} vec @param {StavZasuvky['behy']} behy
 */
export function typickaDlzka(vec, behy) {
    if (behy.length >= ZASUVKA.typMinBehov) return Math.round(median(behy.map((b) => b.min)));
    return MOZEM_ITEMS.find((i) => i.id === vec)?.runMin ?? 60;
}

/**
 * Najkratší beh spotrebiča (min) na rozoznanie konca (2a): najkratší z posledných behov aspoň ZASUVKA.najkratsiOdMin
 * minút - kratší kúsok (napr. rozdelený beh) by hranicu stiahol. Kým ich nie je ZASUVKA.typMinBehov, program z MOZEM_ITEMS.
 * Medián nie: pri krátkych aj dlhých programoch leží medzi nimi a krátky program by čakal ZASUVKA.dlhaPauzaMin.
 * @param {string} vec @param {StavZasuvky['behy']} behy
 */
export function najkratsiBeh(vec, behy) {
    const dlzky = behy.map((b) => b.min).filter((min) => min >= ZASUVKA.najkratsiOdMin);
    if (dlzky.length >= ZASUVKA.typMinBehov) return Math.min(...dlzky);
    return MOZEM_ITEMS.find((i) => i.id === vec)?.runMin ?? 60;
}

/** Je príkon spotrebiča pod hranicou vypnutia (4, ZASUVKA.koniecW)? @param {string} vec @param {number} w */
const vypnuty = (vec, w) => {
    /** @type {Record<string, number>} */ const prahy = ZASUVKA.koniecW;
    return w < (prahy[vec] ?? 0);
};

/** Celé minúty medzi dvoma chvíľami (ms). @param {number} od @param {number} po */
const minut = (od, po) => Math.round((po - od) / MIN);

/**
 * Najmenšia energia behu (Wh): ZASUVKA.minPodielWh energie programu z MOZEM_ITEMS. Menej je falošný beh (otvorenie
 * dvierok, krátky ohrev bez programu). @param {string} vec
 */
export const minEnergia = (vec) => Math.round((MOZEM_ITEMS.find((i) => i.id === vec)?.runKwh ?? 1) * 1000 * ZASUVKA.minPodielWh);

/** Je beh potvrdený energiou? Beh bez `ok` (spred 3. 12. 2026) áno. @param {BehZasuvky} beh */
const potvrdeny = (beh) => beh.ok !== false;

/** Beh s `ok` podľa energie od začiatku po `e`. @param {string} vec @param {BehZasuvky} beh @param {number} e */
const sPotvrdenim = (vec, beh, e) => ({ ...beh, ok: potvrdeny(beh) || e - beh.e0 >= minEnergia(vec) });

/**
 * Výsledok kroku: nový stav, beh na zápis do spoločných behov (beží alebo práve skončil), beh na zmazanie (príliš
 * krátky, už zapísaný), skončený beh na oznámenie (dĺžka v min, energia Wh) a zahodený falošný beh (príliš krátky
 * alebo s malou energiou, `falosny`).
 * @typedef {{ stav: StavZasuvky, zapis: import('./bezi.js').Zapis | null, zrus: import('./bezi.js').Zapis | null,
 *   skoncil: { min: number, wh: number } | null, falosny?: { min: number, wh: number } | null }} KrokZasuvky
 */

/**
 * Uzavrie beh v chvíli `koniec` s energiou `e` (Wh): skutočný zápis, alebo pri behu kratšom než ZASUVKA.minBehMin či
 * s energiou pod `minEnergia` zahodenie - zapísaný (potvrdený) beh sa zo spoločných behov zmaže.
 * @param {string} vec @param {StavZasuvky} s @param {BehZasuvky} beh @param {number} koniec @param {number} e
 * @returns {Omit<KrokZasuvky, 'stav'> & { behy: StavZasuvky['behy'] }}
 */
function uzavri(vec, s, beh, koniec, e) {
    const min = minut(beh.at, koniec);
    const wh = Math.round(Math.max(0, e - beh.e0));
    const zapis = { id: vec, d: beh.d, m: beh.m, k: beh.m + Math.min(MINUTES_PER_DAY, Math.max(1, min)) };
    if (min < ZASUVKA.minBehMin || wh < minEnergia(vec)) {
        return { zapis: null, zrus: potvrdeny(beh) ? zapis : null, skoncil: null, falosny: { min, wh }, behy: s.behy };
    }
    const hotovy = { min, wh, d: beh.d, m: beh.m, ...(beh.q ? { od: beh.at, q: beh.q } : {}) };
    return { zapis, zrus: null, skoncil: hotovy, behy: [...s.behy, hotovy].slice(-ZASUVKA.typBehov) };
}

/**
 * Jedno hlásenie zásuvky spotrebiča `vec` (K2). Bez behu: príkon aspoň ZASUVKA.zapW v ZASUVKA.potvrdenie hláseniach za
 * sebou začne beh od prvého z nich. Počas behu: príkon pod prahom aspoň ZASUVKA.pauzaMin minút ho skončí, keď trval
 * aspoň ZASUVKA.podielNajkratsi najkratšieho behu (inak je to pauza programu), po ZASUVKA.dlhaPauzaMin minútach vždy,
 * pod ZASUVKA.koniecW hneď; spotrebič v ZASUVKA.poVypnuti (práčka) krátka pauza neskončí nikdy. Koniec je prvá chvíľa
 * pod prahom. Pauzu preruší až ZASUVKA.drzanie hlásení nad prahom za sebou. Medzera v hláseniach nad
 * ZASUVKA.tichoMin beh uzavrie poslednou chvíľou s príkonom. Bežiaci beh sa zapisuje, až keď nameral `minEnergia`,
 * s koncom podľa typickej dĺžky, najskôr o minútu po teraz. Energia behu ide po štvrťhodinách, zo slnka najviac diel
 * spotrebiča `slnkoKw` (slnkoPre), bez neho všetko zo siete.
 * @param {string} vec @param {StavZasuvky | null} stary @param {Hlasenie} h @param {string} tz
 * @param {number | null} [slnkoKw] @returns {KrokZasuvky}
 */
export function krokZasuvky(vec, stary, h, tz, slnkoKw = null) {
    const { s: poTichu, out } = poMedzere(vec, stary, h);
    const s = { ...poTichu, id: h.id, at: h.at, w: h.w, e: h.e };
    const r = s.beh
        ? vBehu(vec, s, sEnergiou(s.beh, { od: poTichu.at, wh: h.e - poTichu.e, h, slnkoKw }), h)
        : bezBehu(vec, s, stary, h, { tz, slnkoKw });
    if (!r.beh || !potvrdeny(r.beh)) return { ...out, ...r.vysledok, stav: r.stav };
    const k = r.beh.m + Math.min(MINUTES_PER_DAY, Math.max(typickaDlzka(vec, r.stav.behy), minut(r.beh.at, h.at) + 1));
    return { ...out, stav: r.stav, zapis: { id: vec, d: r.beh.d, m: r.beh.m, k } };
}

/**
 * Beh s energiou `wh` od chvíle `od` po hlásenie `h` v štvrťhodine stredu úseku; beh bez `q` (spred 9. 12. 2026) ostane.
 * @param {BehZasuvky} beh @param {{ od: number, wh: number, h: Hlasenie, slnkoKw: number | null }} u @returns {BehZasuvky}
 */
function sEnergiou(beh, { od, wh, h, slnkoKw }) {
    if (!beh.q) return beh;
    const e = Math.max(0, wh);
    const siet = zoSiete(e, Math.max(0, h.at - od) / (60 * MIN), slnkoKw);
    return { ...beh, q: doStvrte(beh.q, beh.at, (od + h.at) / 2, e, siet) };
}

/**
 * Stav pred hlásením: po medzere nad ZASUVKA.tichoMin uzavretý beh (poslednou chvíľou s príkonom) a vynulované počítanie.
 * @param {string} vec @param {StavZasuvky | null} stary @param {Hlasenie} h
 * @returns {{ s: StavZasuvky, out: Omit<KrokZasuvky, 'stav'> }}
 */
function poMedzere(vec, stary, h) {
    const out = { zapis: null, zrus: null, skoncil: null };
    if (!stary) return { s: { id: h.id, at: h.at, w: 0, e: h.e, nad: 0, od: null, e0: h.e, beh: null, behy: [] }, out };
    if (h.at - stary.at <= ZASUVKA.tichoMin * MIN) return { s: stary, out };
    const ticho = { ...stary, beh: null, nad: 0, od: null };
    if (!stary.beh) return { s: ticho, out };
    const { behy, ...u } = uzavri(vec, stary, stary.beh, stary.beh.nad, stary.e);
    return { s: { ...ticho, behy }, out: u };
}

/**
 * Krok bez behu: hlásenia nad prahom za sebou; po ZASUVKA.potvrdenie z nich beh od prvého, s energiou od neho.
 * @param {string} vec @param {StavZasuvky} s @param {StavZasuvky | null} stary @param {Hlasenie} h
 * @param {{ tz: string, slnkoKw: number | null }} k @returns {{ stav: StavZasuvky, beh: BehZasuvky | null, vysledok?: Partial<KrokZasuvky> }}
 */
function bezBehu(vec, s, stary, h, { tz, slnkoKw }) {
    if (h.w < ZASUVKA.zapW) return { stav: { ...s, nad: 0, od: null }, beh: null };
    const od = s.od ?? h.at;
    const e0 = s.od === null ? (stary?.e ?? h.e) : s.e0;
    if (s.nad + 1 < ZASUVKA.potvrdenie) return { stav: { ...s, nad: s.nad + 1, od, e0 }, beh: null };
    const novy = {
        at: od,
        e0,
        d: localDateKey(new Date(od), tz),
        m: localMinutes(new Date(od), tz),
        nad: h.at,
        pod: null,
        ok: false,
        q: [],
    };
    // Počítadlo `e0` je z hlásenia minútu pred prvým nad prahom - energia od neho patrí aj tej minúte.
    const beh = sPotvrdenim(vec, sEnergiou(novy, { od: od - MIN, wh: h.e - e0, h, slnkoKw }), h.e);
    return { stav: { ...s, nad: 0, od: null, e0: h.e, beh }, beh };
}

/**
 * Krok počas behu (K2): príkon nad prahom beh drží, počas pauzy až ZASUVKA.drzanie hlásení za sebou (jeden skok čerpadla
 * pauzu nepreruší); pod ním aspoň ZASUVKA.pauzaMin minút ho skončí, keď trval aspoň ZASUVKA.podielNajkratsi najkratšieho
 * behu (2a, nie pri ZASUVKA.poVypnuti), po ZASUVKA.dlhaPauzaMin minútach vždy a pod ZASUVKA.koniecW spotrebiča hneď (4) -
 * koniec je prvá chvíľa pod prahom.
 * @param {string} vec @param {StavZasuvky} s @param {BehZasuvky} beh0 @param {Hlasenie} h
 * @returns {{ stav: StavZasuvky, beh: BehZasuvky | null, vysledok?: Partial<KrokZasuvky> }}
 */
function vBehu(vec, s, beh0, h) {
    const beh = sPotvrdenim(vec, beh0, h.e);
    if (h.w >= ZASUVKA.zapW) {
        const np = (beh.np ?? 0) + 1;
        const dalej = beh.pod === null || np >= ZASUVKA.drzanie ? { ...beh, nad: h.at, pod: null, np: 0 } : { ...beh, np };
        return { stav: { ...s, beh: dalej }, beh: dalej };
    }
    const pod = beh.pod ?? h.at;
    const ticho = minut(pod, h.at);
    const dlhy = !ZASUVKA.poVypnuti.includes(vec) && minut(beh.at, pod) >= ZASUVKA.podielNajkratsi * najkratsiBeh(vec, s.behy);
    if (ticho >= ZASUVKA.dlhaPauzaMin || (ticho >= ZASUVKA.pauzaMin && dlhy) || vypnuty(vec, h.w)) {
        const { behy, ...vysledok } = uzavri(vec, s, beh, pod, h.e);
        return { stav: { ...s, beh: null, behy }, beh: null, vysledok };
    }
    const pauza = { ...beh, pod, np: 0 };
    return { stav: { ...s, beh: pauza }, beh: pauza };
}

/**
 * Smie hlásiť toto zariadenie? Kým sa iné zariadenie toho istého spotrebiča ozýva (ZASUVKA.tichoMin), nie - spotrebič
 * meria jedna zásuvka. @param {StavZasuvky | null} stav @param {Hlasenie} h
 */
export const prijmiZasuvku = (stav, h) => !stav || stav.id === h.id || h.at - stav.at > ZASUVKA.tichoMin * MIN;

/**
 * Stav zásuviek pre appku z toho, čo drží Durable Object: posledné hlásenie, príkon, či beží, energia bežiaceho behu
 * a dnešné (`d`) skončené behy s energiou.
 * @param {Record<string, StavZasuvky>} zasuvky @param {string} d @returns {Record<string, ZasuvkaInfo>}
 */
export const infoZasuviek = (zasuvky, d) =>
    Object.fromEntries(
        Object.entries(zasuvky).map(([vec, s]) => [
            vec,
            {
                at: s.at,
                w: s.w,
                bezi: !!s.beh && potvrdeny(s.beh),
                wh: s.beh ? Math.round(Math.max(0, s.e - s.beh.e0)) : 0,
                ...(s.beh?.q ? { od: s.beh.at, q: s.beh.q } : {}),
                dnes: s.behy.flatMap((b) =>
                    b.d === d && typeof b.m === 'number' ? [{ m: b.m, wh: b.wh, ...(b.q && b.od ? { od: b.od, q: b.q } : {}) }] : [],
                ),
            },
        ]),
    );

/**
 * Behy zásuvky do oznámenia o konci posledného z nich: dnešné skončené s energiou, najnovší prvý (behySpravy).
 * @param {StavZasuvky} stav
 */
export function behyOznamenia(stav) {
    const behy = stav.behy.flatMap((b) =>
        typeof b.d === 'string' && typeof b.m === 'number' ? [{ d: b.d, m: b.m, k: b.m + b.min, wh: b.wh }] : [],
    );
    const posledny = behy.at(-1);
    return posledny ? behySpravy(behy, posledny) : [];
}

/**
 * Stav zásuviek od Workera (nedôveryhodný): len spotrebiče zo ZASUVKA.veci s číslami, inak prázdny.
 * @param {unknown} raw @returns {Record<string, ZasuvkaInfo>}
 */
export function zasuvkyZ(raw) {
    if (!isObj(raw)) return {};
    /** @type {Record<string, ZasuvkaInfo>} */ const out = {};
    for (const [vec, z] of Object.entries(raw)) {
        if (!vecZasuvky(vec) || !isObj(z) || !cislo(z.at) || !cislo(z.w)) continue;
        const dnes = Array.isArray(z.dnes)
            ? z.dnes.flatMap((b) => (isObj(b) && cislo(b.m) && cislo(b.wh) ? [{ m: b.m, wh: Math.max(0, b.wh), ...stvrteZ(b) }] : []))
            : null;
        out[vec] = {
            at: z.at,
            w: z.w,
            bezi: z.bezi === true,
            ...(cislo(z.wh) ? { wh: Math.max(0, z.wh) } : {}),
            ...stvrteZ(z),
            ...(dnes ? { dnes } : {}),
        };
    }
    return out;
}

/**
 * Začiatok a štvrťhodiny behu od Workera (nedôveryhodné): `od` a `q` s dvojicami nezáporných čísel, inak nič.
 * @param {Record<string, unknown>} b @returns {{ od?: number, q?: Array<[number, number]> }}
 */
function stvrteZ(b) {
    const q = b.q;
    if (!cislo(b.od) || !Array.isArray(q)) return {};
    const ok = q.every((x) => Array.isArray(x) && x.length === 2 && cislo(x[0]) && cislo(x[1]) && x[0] >= 0 && x[1] >= 0);
    return ok ? { od: b.od, q: /** @type {Array<[number, number]>} */ (q) } : {};
}

/**
 * Meria spotrebič zásuvka (ozvala sa pred najviac ZASUVKA.ozyvaMin minútami)? Vtedy appka pri ňom nemá „Už beží“ (U1).
 * @param {Record<string, ZasuvkaInfo> | undefined} zasuvky @param {string} vec @param {number} now
 */
export const meria = (zasuvky, vec, now) => {
    const z = zasuvky?.[vec];
    return !!z && now - z.at <= ZASUVKA.ozyvaMin * MIN;
};

/**
 * Behy dňa `d` s koncom podľa zásuvky: posledný beh spotrebiča, ktorého zásuvka hlási, že beží, platí aspoň
 * ZASUVKA.ozyvaMin minút po jej poslednom hlásení. Worker beh dlhší než typický zapisuje s koncom minútu po hlásení
 * (krokZasuvky), a telefón, ktorý dáta stiahol o minútu neskôr, by ho mal za skončený (9. 12. 2026).
 * @param {import('./bezi.js').Zapis[]} list @param {Record<string, ZasuvkaInfo>} zasuvky @param {string} d @param {string} tz
 * @returns {import('./bezi.js').Zapis[]}
 */
export function sBeziacimiZasuvkami(list, zasuvky, d, tz) {
    return list.map((z) => {
        const info = zasuvky[z.id];
        if (!info?.bezi || z.d !== d || localDateKey(new Date(info.at), tz) !== d) return z;
        if (list.some((b) => b.id === z.id && b.d === d && b.m > z.m)) return z;
        return { ...z, k: Math.max(z.k, localMinutes(new Date(info.at), tz) + ZASUVKA.ozyvaMin) };
    });
}

/**
 * Beží spotrebič dlhšie, než sa čakalo, a koniec nevedno (docs/navrhy/zasuvka-dlhsi-beh.html)? Zásuvka hlási beh a jeho
 * koniec `k` (minúta dňa) je najviac ZASUVKA.ozyvaMin po jej poslednom hlásení - taký koniec je len to, čo dal
 * sBeziacimiZasuvkami alebo Worker za typickou dĺžkou (krokZasuvky), nie odhad.
 * @param {ZasuvkaInfo | null} info @param {number} k @param {string} tz
 */
export const koniecNevedno = (info, k, tz) => !!info?.bezi && k <= localMinutes(new Date(info.at), tz) + ZASUVKA.ozyvaMin;

/**
 * Príkon spotrebičov na zásuvkách, ktoré sa ozývajú (kW) - do spotreby domu nepatrí, ako bojler.
 * @param {Record<string, StavZasuvky> | undefined} zasuvky @param {number} now
 */
export const prikonZasuviekKw = (zasuvky, now) =>
    Object.values(zasuvky ?? {}).reduce((sum, z) => sum + (now - z.at <= ZASUVKA.ozyvaMin * MIN ? z.w / 1000 : 0), 0);
