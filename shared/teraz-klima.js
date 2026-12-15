// Karta Teraz a klimatizácia Daikin (docs/navrhy/klima-daikin.html, B + Z1): dlaždica Klíma (príkon, vonku / nastavená,
// dnešné kWh, pásik slnko / sieť / drahé pásmo ako pri ostatných spotrebičoch) a panel Klíma (graf dňa, energia dneška,
// 14 dní, rok a podrobnosti). Čisté funkcie - stav dostanú, texty a čísla vrátia.

import { MINUTES_PER_DAY } from './config.js';
import { dateParts, dayNameShort, fmt1 } from './format.js';
import { klimaSpojena } from './klima.js';
import { male } from './messages-teraz.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { drahaDna, maDrahu } from './teraz-bojler.js';
import { casti, ciarySkaly, krokSkaly, PANEL_TEXTS, rozlozCiary, skala, spoluKwh, uhniPopisky } from './teraz-panel.js';
import { vonkuTicho } from './vonku.js';

/** @typedef {import('./klima.js').KlimaStav} KlimaStav */
/** @typedef {import('./config.js').Tariff} Tariff */
/** @typedef {import('./vonku.js').VonkuStav} VonkuStav */

const MIN = 60 * 1000;

export const TERAZ_KLIMA_TEXTS = {
    meno: 'Klíma',
    /** Meno dlaždice podľa režimu na Daikine (docs/navrhy/teraz-klima-rezim.html): vypnutá Off, bez spojenia Off-line. */
    menoRezim: { kurenie: 'Kúrenie', chladenie: 'Chladenie', auto: 'Auto', susenie: 'Sušenie', ventilator: 'Vetranie' },
    menoVypnuta: 'Off',
    menoMlci: 'Off-line',
    ventilatorSr: (/** @type {string} */ ako) => `ventilátor ${ako}`,
    kw: 'kW',
    dnesKwh: (/** @type {string} */ kwh) => `dnes ${kwh} kWh`,
    mlci: 'klimatizácia mlčí',
    bezSpojenia: 'skript alebo Wi-Fi',
    rezim: { kurenie: 'kúri', chladenie: 'chladí', auto: 'automaticky', susenie: 'suší', ventilator: 'vetrá' },
    pod: (/** @type {string} */ rezim, /** @type {string} */ nast, /** @type {string} */ kw) => `${rezim} na ${nast} · ${kw} kW`,
    vypnuta: 'vypnutá',
    neozyva: (/** @type {string} */ ako) => `neozýva sa ${ako}`,
    doma: 'doma',
    vonku: 'vonku',
    nastavene: 'nastavené',
    kwhHodina: 'kWh za hodinu',
    /** Veta pod teplotou doma (veľké číslo panela). */
    vonkuVeta: (/** @type {string} */ t) => `Vonku ${t}`,
    vonkuVlhkost: (/** @type {string} */ t, /** @type {number} */ rh) => `Vonku ${t} · vlhkosť ${rh} %`,
    /** Spárovaný teplomer mlčí, číslo dáva bežiaca klíma. */
    vonkuZKlimy: (/** @type {string} */ t) => `Vonku ${t}, meria klíma`,
    bezi: (/** @type {string} */ ako) => `Beží ${ako}`,
    vcera: (/** @type {string} */ kwh) => `včera ${kwh} kWh`,
    rok: 'Tento rok a minulý',
    kurenieRok: (/** @type {number} */ r) => `kúrenie ${r}`,
    chladenieRok: (/** @type {number} */ r) => `chladenie ${r}`,
    mesiacPozn: (/** @type {string} */ mesiac, /** @type {string} */ teraz, /** @type {string} */ minuly) =>
        `${mesiac} zatiaľ ${teraz} kWh, celý minulý ${minuly} kWh. Svetlejšie stĺpce sú minulý rok.`,
    podrobnosti: 'Podrobnosti',
    riadky: {
        rezim: 'Režim',
        kompresor: 'Kompresor',
        stoji: 'stojí',
        ventilator: 'Ventilátor',
        lamely: 'Lamely',
        hybu: 'pohybujú sa',
        stoja: 'stoja',
        chyba: 'Chyba',
        ziadna: 'žiadna',
        wifi: 'Wi-Fi adaptéra',
        adapter: 'Firmvér adaptéra',
        udaje: 'Údaje',
        pred: (/** @type {string} */ ako) => `pred ${ako}`,
    },
    /** Ventilátor (`f_rate`): A automaticky, B tichý, 3 až 7 stupne 1 až 5. */
    ventilator: (/** @type {string} */ f) =>
        f === 'A' ? 'automaticky' : f === 'B' ? 'tichý' : /^[3-7]$/.test(f) ? `stupeň ${Number(f) - 2}` : f,
    rezimDlho: { kurenie: 'kúrenie', chladenie: 'chladenie', auto: 'automaticky', susenie: 'sušenie', ventilator: 'ventilátor' },
    mesiace: ['Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún', 'Júl', 'August', 'September', 'Október', 'November', 'December'],
    mesiaceSkratka: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'],
};

/** Teplota bez slov: „2°“, „23,5°“, bez údaja „–“. @param {number | null} t */
const st = (t) => (t === null ? '–' : `${Number.isInteger(t) ? String(t) : fmt1(t).replace(/,0$/, '')}°`);

/** Teplota s jednotkou: „21,6 °C“, „2 °C“. @param {number} t */
const tep = (t) => `${Number.isInteger(t) ? String(t) : fmt1(t).replace(/,0$/, '')} °C`;

/** Ako dlho: „18 min“, „3 h“. @param {number} ms */
const ticho = (ms) => (ms < 60 * MIN ? `${Math.max(0, Math.floor(ms / MIN))} min` : `${Math.floor(ms / (60 * MIN))} h`);

/** kWh z Wh s jedným desatinným miestom. @param {number} wh */
const kwh = (wh) => fmt1(wh / 1000);

/** Dnešné hodiny (Wh), keď sú z dneška, inak null. @param {KlimaStav} k @param {string} dnes */
const hodinyDnes = (k, dnes) => (k.hod && k.hod.d === dnes ? k.hod : null);

/**
 * Energia dneška podľa zdroja vo Wh: zo slnka (zdroje hodín od Workera), zo siete mimo drahého pásma a v ňom. Hodina
 * bez zdroja je celá zo siete; pásmo hodiny určuje jej polovica (tarifa sa mení po štvrťhodinách, Daikin hlási hodiny).
 * @param {KlimaStav} k @param {string} dnes @param {Tariff | null} tariff
 */
function energiaDnes(k, dnes, tariff) {
    const hod = hodinyDnes(k, dnes);
    const jeDraha = drahaDna(tariff, dnes);
    const e = { slnko: 0, siet: 0, vt: 0 };
    hod?.k.forEach((wh, h) => {
        const z = k.zdroje[h] ?? null;
        const slnko = z ? Math.min(wh, z[0]) : 0;
        e.slnko += slnko;
        if (jeDraha(h * 60 + 30)) e.vt += wh - slnko;
        else e.siet += wh - slnko;
    });
    return e;
}

/**
 * Ventilátor na dlaždicu: A automaticky, B tichý, `f_rate` 3 až 7 ako stupeň 1 až 5; iné a bez údaja null.
 * @param {string | null} f
 */
const ventilatorStupen = (f) => (f === 'A' || f === 'B' ? f : f && /^[3-7]$/.test(f) ? String(Number(f) - 2) : null);

/**
 * Teplota z čidla klímy, len keď je zapnutá: vypnutá drží poslednú hodnotu (14. 12. 2026), appka ju neukáže.
 * @param {KlimaStav} k @param {number | null} t
 */
const cidlo = (k, t) => (k.pow ? t : null);

/**
 * Teplota vonku (docs/navrhy/teplomer-namiesto-klimy.html, V1 + Z1): zo spárovaného teplomera, kým sa ozýva, aj s vlhkosťou;
 * inak z čidla zapnutej klímy, inak null. `ticho`: teplomer je spárovaný, ale mlčí.
 * @param {KlimaStav} k @param {VonkuStav | null | undefined} vonku @param {number} nowMs
 * @returns {{ t: number | null, rh: number | null, ticho: boolean }}
 */
function teplotaVonku(k, vonku, nowMs) {
    const ticho = !!vonku?.par && vonkuTicho(vonku, nowMs);
    if (vonku?.par && !ticho) return { t: vonku.t, rh: vonku.rh, ticho };
    return { t: cidlo(k, k.vonkuC), rh: null, ticho };
}

/** Veta pod teplotou doma. @param {ReturnType<typeof teplotaVonku>} v */
function vonkuVeta({ t, rh, ticho }) {
    const T = TERAZ_KLIMA_TEXTS;
    if (t === null) return '';
    if (rh !== null) return T.vonkuVlhkost(tep(t), rh);
    return ticho ? T.vonkuZKlimy(tep(t)) : T.vonkuVeta(tep(t));
}

/**
 * Body krivky vonku celý deň z jedného zdroja (čidlá sú na rôznych miestach, striedanie by kreslilo skoky): keď má dnešok
 * bod spárovaného teplomera, z neho (výpadok je medzera), inak z klímy. `posledna`: popisok pri teraz, tichý teplomer ho nemá.
 * @param {KlimaStav} k @param {VonkuStav | null | undefined} vonku @param {Date} now @param {string} tz
 * @returns {{ body: Array<[number, number]>, posledna: number | null }}
 */
function krivkaVonku(k, vonku, now, tz) {
    const zKlimy = bodyTeploty(k.body, 2);
    if (!vonku?.par) return { body: zKlimy, posledna: cidlo(k, zKlimy.at(-1)?.[1] ?? null) };
    // Posledné meranie býva novšie ako posledný bod (ten je raz za VONKU.bodMin).
    const at = new Date(vonku.at);
    /** @type {Array<[number, number]>} */ const body = vonku.body.map((b) => [b[0], b[1]]);
    if (localDateKey(at, tz) === localDateKey(now, tz)) body.push([localMinutes(at, tz), vonku.t]);
    if (!body.length) return { body: zKlimy, posledna: cidlo(k, zKlimy.at(-1)?.[1] ?? null) };
    return { body, posledna: vonkuTicho(vonku, now.getTime()) ? null : vonku.t };
}

/**
 * Dlaždica Klíma (B): príkon veľkým číslom, odrážky „vonku / nastavená“ len hodnotami a „dnes … kWh“, pásik slnko /
 * sieť / drahé pásmo (`podiel`, `draha` v %, kým dnes nič nespotrebovala null). Kompresor beží = zapnutá (`riadi` bezi,
 * biely kruh, Z1). Skript mlčí dlhšie ako KLIMA.tichoMin - tón `chyba` (jantárový rám) a ako dlho.
 * Teplota vonku je z teplomera vonku (`vonku`), bez neho z klímy (teplotaVonku).
 * @param {KlimaStav} k @param {Date} now @param {string} tz @param {Tariff | null} tariff @param {VonkuStav | null} [vonku]
 * Na dlaždici sú len čísla (docs/navrhy/teraz-dlazdice-cisla.html, B): pod menom teplota vonku a nastavená so značkami (`mv`),
 * dnešné kWh sú v paneli; slová (`odr`) číta čítačka. Meno je režim nastavený na Daikine, vypnutá Off, bez spojenia
 * Off-line; zapnutá ukáže vpravo hore ventilátor (`vent`: A, B tichý, 1 až 5 stupeň), docs/navrhy/teraz-klima-rezim.html.
 * @returns {{ tone: string, riadi: string, zn?: import('./messages-teraz.js').Znacka, velky: string, za?: string, meno: string, odr: string[],
 *   mv: import('./messages-teraz.js').MaleCislo[], podiel: number | null, draha: number, vent?: string | null }}
 */
export function klimaDlazdica(k, now, tz, tariff, vonku) {
    const T = TERAZ_KLIMA_TEXTS;
    const dnes = localDateKey(now, tz);
    const e = energiaDnes(k, dnes, tariff);
    const spolu = e.slnko + e.siet + e.vt;
    const pasik = {
        podiel: spolu > 0 ? Math.round((100 * e.slnko) / spolu) : null,
        draha: spolu > 0 ? Math.round((100 * e.vt) / spolu) : 0,
    };
    const dnesKwh = T.dnesKwh(kwh(spolu));
    if (!klimaSpojena(k, now.getTime())) {
        return {
            tone: 'chyba',
            riadi: 'mlci',
            zn: 'ticho',
            velky: ticho(now.getTime() - k.at),
            meno: T.menoMlci,
            odr: [T.mlci, T.bezSpojenia],
            mv: [],
            ...pasik,
        };
    }
    const bezi = k.pow && (k.hz ?? 0) > 0;
    const vent = k.pow ? ventilatorStupen(k.ventilator) : null;
    const tv = teplotaVonku(k, vonku, now.getTime()).t;
    return {
        tone: 'tiche',
        riadi: bezi ? 'bezi' : 'vyp',
        velky: fmt1((k.w ?? 0) / 1000),
        za: T.kw,
        meno: k.pow ? T.menoRezim[k.rezim] : T.menoVypnuta,
        odr: [`${st(tv)} / ${st(k.stempC)}`, dnesKwh, ...(vent && k.ventilator ? [T.ventilatorSr(T.ventilator(k.ventilator))] : [])],
        vent,
        mv: [male('vonku', st(tv)), male('doma', st(k.stempC))],
        ...pasik,
    };
}

// Graf dňa: viewBox W × H pre krivky teplôt; medzera dlhšia ako MEDZERA_MIN preruší čiaru.
const W = 288;
const H = 96;
const MEDZERA_MIN = 20;

/**
 * Krivka jednej teploty z bodov: úseky čiary vo viewBoxe a posledná teplota (bez bodov prázdna a null).
 * @param {Array<[number, number]>} b [minúta dňa, °C] @param {(m: number) => number} x @param {(t: number) => number} y
 */
function krivka(b, x, y) {
    /** @type {Array<Array<[number, number]>>} */ const useky = [];
    b.forEach((p, i) => {
        if (i === 0 || p[0] - b[i - 1][0] > MEDZERA_MIN) useky.push([p]);
        else useky[useky.length - 1].push(p);
    });
    const d = useky.map((u) => u.map(([m, t], i) => `${i ? 'L' : 'M'}${x(m)} ${y(t)}`).join('')).join('');
    return { d, posledna: b.length ? b[b.length - 1][1] : null };
}

/** Percentá s dvomi desatinnými miestami. @param {number} a @param {number} b */
const pct = (a, b) => Math.round((a / b) * 10000) / 100;

/** Body jednej teploty: [minúta dňa, °C] bez chýbajúcich. @param {import('./klima.js').BodyDna} body @param {1 | 2} i */
const bodyTeploty = (body, i) => /** @type {Array<[number, number]>} */ (body.filter((b) => b[i] !== null).map((b) => [b[0], b[i]]));

/** Rozsah osi teplôt po 5 °C s rezervou 2 °C; bez hodnôt 0 až 30. @param {number[]} hodnoty */
function rozsah(hodnoty) {
    if (!hodnoty.length) return { dole: 0, hore: 30 };
    return { dole: Math.floor((Math.min(...hodnoty) - 2) / 5) * 5, hore: Math.ceil((Math.max(...hodnoty) + 2) / 5) * 5 };
}

/**
 * Popisky kriviek pri teraz (y v % výšky). Nesmú sa prekryť navzájom ani ležať na vodorovnej čiare (`ciary`, y v %):
 * posunú sa o najmenej, koľko treba (docs/navrhy/teraz-grafy-skala.html, Kolo 3).
 * @param {Array<{ id: string, t: number | null }>} krivky @param {(t: number) => number} y @param {number[]} ciary
 */
function popiskyKriviek(krivky, y, ciary) {
    const T = TERAZ_KLIMA_TEXTS;
    const p = krivky.flatMap((x) =>
        x.t === null ? [] : [{ id: x.id, y: pct(y(x.t), H), text: `${x.id === 'doma' ? T.doma : T.vonku} ${st(x.t)}` }],
    );
    return uhniPopisky(p, ciary, H);
}

/**
 * Stĺpce energie po hodinách v % vrchu skaly (najmenej 2 kWh) a jej horná čiara - graf má len 40 px.
 * @param {{ k: number[], c: number[] } | null} hod
 */
function stlpceHodin(hod) {
    const k = hod?.k ?? Array.from({ length: 24 }, () => 0);
    const c = hod?.c ?? k.map(() => 0);
    const sk = skala(Math.max(2, ...k.map((wh) => wh / 1000)), 'kWh', { lenHore: true });
    const max = sk.hore * 1000;
    return { stlpce: k.map((wh, h) => ({ k: pct(wh - c[h], max), c: pct(c[h], max) })), skala: sk.ciary };
}

/** Približná šírka popisku (px pri písme 0,7 rem) - krivka pod ním odsunie popisok pod čiaru. @param {string} text */
const sirkaPopisku = (text) => text.length * 6.5;

/**
 * Graf dňa (panel Klíma): krivky teploty doma a vonku z bodov Workera, čiara nastavenej teploty, stĺpce energie za
 * každú hodinu (kúrenie a chladenie, `k` a `c` v % výšky) a čiarka teraz (% šírky dňa). Popisky v % výšky. Bez bodov
 * aj bez hodín null.
 * @param {KlimaStav} k @param {string} dnes @param {number} terazMin @param {ReturnType<typeof krivkaVonku>} zv
 */
function grafDna(k, dnes, terazMin, zv) {
    const T = TERAZ_KLIMA_TEXTS;
    const hod = hodinyDnes(k, dnes);
    const doma = bodyTeploty(k.body, 1);
    const vonku = zv.body;
    if (!doma.length && !vonku.length && !hod) return null;
    const nast = k.stempC === null ? [] : [k.stempC];
    const { dole, hore } = rozsah([...doma, ...vonku].map((b) => b[1]).concat(nast));
    const x = (/** @type {number} */ m) => Math.round((m / MINUTES_PER_DAY) * W * 10) / 10;
    const y = (/** @type {number} */ t) => Math.round(((hore - t) / (hore - dole)) * H * 10) / 10;
    const kd = krivka(doma, x, y);
    const kv = krivka(vonku, x, y);
    const nula = dole < 0 && hore > 0 ? pct(y(0), H) : null;
    // Skala teplôt (docs/navrhy/teraz-grafy-skala.html, S2) a popisok nastavenej teploty vľavo bez prekryvu s ňou a krivkami.
    const r = rozlozCiary({
        hPx: H,
        skala: ciarySkaly({ dole, hore, krok: krokSkaly(hore - dole), jed: '°C' }),
        ciary: nast.map((t) => ({ y: pct(y(t), H), text: `${T.nastavene} ${st(t)}` })),
        krivka: (c) => {
            const doMin = (sirkaPopisku(c.text) / W) * MINUTES_PER_DAY;
            return [...doma, ...vonku].filter(([m]) => m <= doMin).map(([, t]) => pct(y(t), H));
        },
    });
    const nastavena = r.ciary[0] ?? null;
    const popisky = popiskyKriviek(
        [
            { id: 'doma', t: cidlo(k, kd.posledna) },
            { id: 'vonku', t: zv.posledna },
        ],
        y,
        [...r.skala.map((c) => c.y), ...(nastavena ? [nastavena.y] : []), ...(nula === null ? [] : [nula])],
    );
    const hodiny = stlpceHodin(hod);
    return {
        w: W,
        h: H,
        doma: kd.d,
        vonku: kv.d,
        nastavena,
        nula,
        skala: r.skala,
        popisky,
        stlpce: hodiny.stlpce,
        skalaHodin: hodiny.skala,
        teraz: pct(terazMin, MINUTES_PER_DAY),
        popis: popisky.map((p) => p.text).join(', '),
    };
}
/**
 * 14 dní stĺpcami (najstarší vľavo, dnešok vpravo a nie je celý), skratky dní a deň s najväčšou spotrebou. Bez dát null.
 * @param {KlimaStav} k @param {string} dnes
 */
function dni14(k, dnes) {
    if (!k.dni || k.dni.d !== dnes) return null;
    const dni = k.dni.k.map((wh, i) => ({ d: addDays(dnes, -i), wh })).reverse();
    const sk = skala(Math.max(1, ...dni.map((x) => x.wh)) / 1000, 'kWh');
    const max = sk.hore * 1000;
    const top = dni.slice(0, -1).reduce((a, b) => (b.wh > a.wh ? b : a), dni[0]);
    const { day, month, dow } = dateParts(top.d);
    return {
        stlpce: dni.map((x, i) => ({ h: pct(x.wh, max), dnes: i === dni.length - 1 })),
        popisky: dni.map((x, i) => (i % 2 === 1 ? dayNameShort(x.d) : '')),
        skala: sk.ciary,
        najviac: top.wh > 0 ? PANEL_TEXTS.najviac(`${PANEL_TEXTS.vDen[dow]} ${day}. ${month}.`, `${kwh(top.wh)} kWh`) : '',
    };
}

/**
 * Tento rok a minulý po mesiacoch (výška v % najväčšieho mesiaca, kúrenie a chladenie zvlášť), súčty roka a veta
 * o tomto mesiaci. Mesiace po dnešnom tohto roka nie sú. Bez dát null.
 * @param {KlimaStav} k @param {string} dnes
 */
function rokModel(k, dnes) {
    const r = k.rok;
    if (!r || r.r !== Number(dnes.slice(0, 4))) return null;
    const T = TERAZ_KLIMA_TEXTS;
    const mesiac = Number(dnes.slice(5, 7)) - 1;
    const sk = skala(Math.max(1, ...r.k, ...r.kMin) / 1000, 'kWh');
    const max = sk.hore * 1000;
    const stlpec = (/** @type {number} */ wh, /** @type {number} */ c) => ({ k: pct(wh - c, max), c: pct(c, max) });
    const tento = r.k.slice(0, mesiac + 1);
    const chladenie = r.c.slice(0, mesiac + 1).reduce((a, b) => a + b, 0);
    const kurenie = tento.reduce((a, b) => a + b, 0) - chladenie;
    return {
        mesiace: r.k.map((wh, i) => ({
            m: T.mesiaceSkratka[i],
            minuly: stlpec(r.kMin[i], r.cMin[i]),
            tento: i <= mesiac ? stlpec(wh, r.c[i]) : null,
        })),
        skala: sk.ciary,
        sucty: [
            { tone: 'kurenie', v: `${Math.round(kurenie / 1000).toLocaleString('sk-SK')} kWh`, l: T.kurenieRok(r.r) },
            { tone: 'chladenie', v: `${Math.round(chladenie / 1000).toLocaleString('sk-SK')} kWh`, l: T.chladenieRok(r.r) },
        ],
        pozn: T.mesiacPozn(T.mesiace[mesiac], String(Math.round(r.k[mesiac] / 1000)), String(Math.round(r.kMin[mesiac] / 1000))),
    };
}

/** Riadok pod nadpisom: čo robí, alebo že je vypnutá či mlčí. @param {KlimaStav} k @param {Date} now */
function podText(k, now) {
    const T = TERAZ_KLIMA_TEXTS;
    if (!klimaSpojena(k, now.getTime())) return T.neozyva(ticho(now.getTime() - k.at));
    if (!k.pow) return T.vypnuta;
    const r = T.rezim[k.rezim];
    return T.pod(r.charAt(0).toUpperCase() + r.slice(1), k.stempC === null ? '–' : `${fmt1(k.stempC)} °C`, fmt1((k.w ?? 0) / 1000));
}

/** Podrobnosti: všetko, čo adaptér hlási a appka inde neukazuje. @param {KlimaStav} k @param {Date} now */
function podrobnosti(k, now) {
    const T = TERAZ_KLIMA_TEXTS;
    const R = T.riadky;
    /** @type {Array<[string, string]>} */ const riadky = [
        [R.rezim, k.pow ? T.rezimDlho[k.rezim] : T.vypnuta],
        [R.kompresor, k.hz ? `${k.hz} Hz` : R.stoji],
    ];
    if (k.ventilator) riadky.push([R.ventilator, T.ventilator(k.ventilator)]);
    if (k.lamely !== null) riadky.push([R.lamely, k.lamely ? R.hybu : R.stoja]);
    if (k.chyba !== null) riadky.push([R.chyba, k.chyba === 0 ? R.ziadna : String(k.chyba)]);
    if (k.wifi !== null) riadky.push([R.wifi, `${k.wifi} dBm`.replace('-', '−')]);
    if (k.fw) riadky.push([R.adapter, k.fw]);
    riadky.push([R.udaje, R.pred(ticho(now.getTime() - k.at))]);
    return riadky;
}

/**
 * Panel Klíma (docs/navrhy/klima-daikin.html; kostra docs/navrhy/teraz-panely-zladenie.html, C): nadpis, čo robí,
 * teplota doma veľkým číslom a pod ňou vonku, graf dňa, energia dneška podľa zdroja (VT len pri tarife s drahým pásmom)
 * so súčtom, ako dlho dnes beží a včerajšok, 14 dní, rok a podrobnosti. Teplota vonku a vlhkosť sú z teplomera vonku.
 * @param {KlimaStav} k @param {Date} now @param {string} tz @param {Tariff | null} tariff @param {VonkuStav | null} [vonku]
 */
export function klimaDetail(k, now, tz, tariff, vonku) {
    const T = TERAZ_KLIMA_TEXTS;
    const dnes = localDateKey(now, tz);
    const beh = k.behMin === null ? '' : T.bezi(k.behMin >= 60 ? `${Math.floor(k.behMin / 60)} h ${k.behMin % 60} min` : `${k.behMin} min`);
    const e = energiaDnes(k, dnes, tariff);
    const vcera = k.vcera === null ? '' : T.vcera(kwh(k.vcera));
    return {
        nadpis: T.meno,
        pod: podText(k, now),
        velke: cidlo(k, k.domaC) === null ? '' : tep(/** @type {number} */ (k.domaC)),
        veta: vonkuVeta(teplotaVonku(k, vonku, now.getTime())),
        graf: grafDna(k, dnes, localMinutes(now, tz), krivkaVonku(k, vonku, now, tz)),
        energia: casti(e, maDrahu(tariff, dnes)),
        spolu: spoluKwh(casti(e, maDrahu(tariff, dnes))),
        beh: beh ? [beh, vcera].filter(Boolean).join(' · ') : vcera.charAt(0).toUpperCase() + vcera.slice(1),
        dni: dni14(k, dnes),
        rok: rokModel(k, dnes),
        podrobnosti: podrobnosti(k, now),
    };
}
