// Durable Object jedného účtu Huawei Northbound (návrh docs/navrhy/bojler-prebytky.html, možnosť C).
//
// Telefón aj zásuvka s bojlerom merajú z toho istého účtu. Huawei pri každom prihlásení zruší
// predchádzajúcu reláciu, dovolí 5 prihlásení za 10 minút a meranie raz za 5 minút - dve kópie
// pečate by sa navzájom odhlasovali a zamkli účet. Všetky merania účtu preto idú cez tento objekt:
// jeden token, Huawei sa pýta najviac raz za NB.meranieMs a ostatní dostanú to isté meranie.
//
// Ukladá: reláciu (token a cookies, platia 30 minút), čo meranie zistilo o elektrárni (zariadenia,
// krivku, časy dopytov - bez hesla), posledné meranie a pre bojler pamäť rozhodovania, posledný
// kontakt zásuvky, záznam dňa a režim (ručne / riadi appka). Heslo neukladá: prichádza vždy
// v pečati od telefónu či zásuvky. Pre oznámenia bojlera (docs/navrhy/spotrebic-koniec-opakovanie.html) aj odbery
// telefónov, ktoré si ich zapli - pri každej zmene ohrevu im pošle push s textom. Pre učenie Plánu dňa
// (docs/navrhy/plan-dna-ucenie.html) históriu: z každého nového merania hodinové súhrny výroby a spotreby domu
// bez bojlera a na konci dňa bojlera (shared/historia.js), najviac HISTORIA.dni dní. Telefón si ju stiahne cez /historia.
// Behy „Už beží“, ktoré si telefóny domácnosti zdieľajú (docs/navrhy/bezi-spolocne.html, shared/bezi.js), cez /bezi - za
// HISTORIA.dni dní, telefón dostane len dnešok. Model učenia (docs/navrhy/ucenie-vo-workeri.html, shared/ucenie.js) cez
// /ucenie: snímky predpovede od telefónov (`hs:`), od kedy sa učí (`uo:`) a model počítaný raz za deň (`um:`).
// Nabíjanie auta (docs/navrhy/auto-shelly-3em.html, shared/auto-nabija.js): skript v Shelly 3EM pri wallboxe hlási cez
// /auto-meranie, objekt drží stav a behy (`an:`) a body príkonu (`ab:`), pri začiatku a konci pošle push telefónom, ktoré
// si to zapli (`ao:`). Appka si stav vezme cez /auto.
// Klimatizácia Daikin (docs/navrhy/klima-daikin.html, shared/klima.js): skript na Shelly hlási cez /klima, objekt drží
// posledný stav (`kl:`) a body za KLIMA.bodyDni dní (`kt:`); appka si stav vezme cez /klima-stav.
// Teplomer vonku (docs/navrhy/teplomer-vonku.html, shared/vonku.js): skript na Shelly hlási cez /vonku, objekt drží stav
// (`vo:`), body (`vb:`) a dni po hodinách (`vd:`, pre učenie klímy); appka si stav vezme cez /vonku-stav.
// Spotrebiče na zásuvkách Shelly (docs/navrhy/pracka-zasuvka.html, shared/zasuvka.js): skript hlási cez /spotrebic, objekt
// drží stav zásuviek (`zs:`), beh zapíše do spoločných behov (`bz:`) a pri konci pošle push telefónom, ktoré ho chcú
// (`zo:`). Príkon zásuviek sa do spotreby domu nepočíta. Appka dostane stav zásuviek s /bezi.
// Panely dlaždíc karty Teraz (docs/navrhy/teraz-panely-zladenie.html): posledné dni bojlera z histórie (`bdn:`, zapíše sa
// pri konci dňa bojlera) idú appke so stavom bojlera, počty behov spotrebičov za PANEL_DNI dní s /bezi.
//
// Bez `cloudflare:workers` (Node by ho v testoch nenačítal): staršia podoba s `fetch`, ktorú
// Cloudflare podporuje ďalej. Telo dopytu je JSON od Workera, nie od používateľa.

import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY, MOZEM_ITEMS, OZNAMENIA, PUSH_TEXT, ZASUVKA } from '../../shared/config.js';
import {
    autoTiche,
    bodyAutaDna,
    hlasenieAutaZ,
    krokAuta,
    prijmiAuto,
    pridajBodAuta,
    prikonAutaKw,
    stavAutaZ,
} from '../../shared/auto-nabija.js';
import { bojlerStav, prahyZ, prebytokPriMerani, zaznamenaj, zariadenieBojlera, zmenaOhrevu, zmenaPrikonu } from '../../shared/bojler.js';
import { krokRychlosti, objemZ, prikonBojlera, RYCHLOSTI_ZACIATOK, terminZ, vstupyZ } from '../../shared/bojler-termin.js';
import {
    cielTeploty,
    dniM2Z,
    bezSlnkaZ,
    blokPlanu,
    dohrevPovoleny,
    historiaM2Z,
    jeSlnko,
    krokM2,
    nasobokTeraz,
    odhadPct,
    opraveneVstupy,
    opravaZ,
    slnecna,
    stabilitaPlanu,
    stabilitaZ,
    startPlanu,
    ucOpravu,
    nastavenieM2Z,
    planM2,
    planDoLogu,
    pridajZaznam,
    profilM2,
    rozhodniM2,
    podNajnizsou,
    spotreba24,
    spotrebaDniM2,
    stavM2Z,
    teploWh,
    vikend,
    zaciatokM2,
} from '../../shared/bojler-m2.js';
import { behyVeci, parseBezi, pocetBehov, zapisZmeny } from '../../shared/bezi.js';
import { dovodTicha, hranicaZ, pridajTeplotu, strazVodu, teplotaZ, teplotyDna } from '../../shared/bojler-voda.js';
import { bojlerDni, domBezBojlera, sBojlerom, zapisMeranie, zlucBehy, zlucSnimky } from '../../shared/historia.js';
import { NB } from '../../shared/huawei-nb.js';
import { bodyDna, dniKlimy, pridajBod, slnkoKlimy, zHlasenia } from '../../shared/klima.js';
import { dniVonku, hlasenieVonkuZ, infoVonku, krokVonku, pridajBodVonku } from '../../shared/vonku.js';
import { veciShelly } from '../../shared/shelly-mena.js';
import { addDays, localDateKey, localMinutes } from '../../shared/solar.js';
import { naucene, spolocneOd, staraKlima, zaznamUcenia } from '../../shared/ucenie.js';
import { autoZmenaText, bojlerZmenaText, koniecText, terminText } from '../../shared/messages-oznamenia.js';
import { podielDomu, prikonySpotrebicov, rozdelSlnko, slnkoPre } from '../../shared/slnko-spotrebicov.js';
import { behyOznamenia, hlasenieZ, infoZasuviek, krokZasuvky, prijmiZasuvku, prikonZasuviekKw, vecZasuvky } from '../../shared/zasuvka.js';
import {
    infoZasuviek as infoVlastnych,
    klucZasuvky,
    prijmiZasuvku as prijmiVlastnu,
    prikonVlastnychKw,
    zapisHlasenie,
    zmenZoznam,
} from '../../shared/zasuvky.js';
import { posliPush, vapidKlic } from './webpush.js';
import { ZdrojChyba, ZDROJE } from './zdroje.js';

/** @typedef {import('../../shared/kiosk.js').PvData} PvData */
/** @typedef {import('../../shared/bojler.js').BojlerInfo} BojlerInfo */

/** @typedef {import('../../shared/historia.js').DenHistorie} DenHistorie */
/** Odber telefónu s oznámeniami bojlera. @typedef {{ e: string, keys: { p256dh: string, auth: string } }} OdberBojlera */
/** Odber oznámení o nabíjaní auta: začiatok `z`, koniec `k`. @typedef {OdberBojlera & { z: boolean, k: boolean }} OdberAuta */
/** @typedef {{ get: (k: string) => Promise<unknown>, put: (k: string | Record<string, unknown>, v?: unknown) => Promise<void>, delete: (k: string) => Promise<boolean> }} Uloziste */

// Polia relácie: spoločné pre všetky elektrárne účtu. Heslo sa neukladá nikde.
const RELACIA = ['token', 'cookie', 'tokenAt'];
const BEZ_ULOZENIA = ['heslo', ...RELACIA];

/** @param {Record<string, unknown>} o @param {string[]} kluce */
const vyber = (o, kluce) => Object.fromEntries(Object.entries(o).filter(([k]) => kluce.includes(k)));
/** Číslo od zásuvky, inak 0. @param {unknown} v */
const cislo = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** @param {Record<string, unknown>} o @param {string[]} kluce */
const bez = (o, kluce) => Object.fromEntries(Object.entries(o).filter(([k]) => !kluce.includes(k)));

const STVRTI = MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin;

/**
 * Štvrťhodina plánu, ktorú zastavila hranica teploty, má v histórii rozhodnutí vlastný dôvod.
 * @param {ReturnType<typeof rozhodniM2>} r @param {boolean} vPlane @param {boolean} nahriata
 * @returns {ReturnType<typeof rozhodniM2>}
 */
const sHranicou = (r, vPlane, nahriata) => (vPlane && nahriata && !r.zapni && r.dovod !== 'rucne' ? { ...r, dovod: 'hranica' } : r);
const MIN = 60 * 1000;

/**
 * Stav pre plán M2: s čidlom a hranicou je bojler plný, až keď je voda nahriata (docs/navrhy/bojler-m2-cidlo.html, C,
 * 6. 12. 2026) - kým nie je (`nenahriata`), plán ho za plný nepokladá, aj keď to odhad tepla tvrdí, a pred požiadavkou na
 * plný naplánuje aspoň štvrťhodinu.
 * @param {import('../../shared/bojler-m2.js').StavM2} s @param {number} plny @param {number} krokWh @param {boolean} nenahriata
 */
const stavPrePlan = (s, plny, krokWh, nenahriata) => (nenahriata ? { ...s, E: Math.min(s.E, plny - krokWh - 2) } : s);

/**
 * Vstupy rozhodnutia M2 z hlásenia: ručný režim, relé, prebytok, čidlo a nahriatie, či ohrev, ktorý začal plán (posledné
 * rozhodnutie v histórii), beží ďalej (`dohrev`) - nie keď termostat vypol (relé zapnuté, príkon klesol) -, či je teraz drahá
 * sieť (`vt` z masky štvrťhodín dňa) a či je voda pod najnižšou teplotou (`pod`, docs/navrhy/bojler-najnizsia.html; `drzi`
 * z predošlého hlásenia, `drziNajnizsiu`).
 * Dohrev len za posledným úsekom pred požiadavkou (`dohrevPovoleny`, docs/navrhy/bojler-overenie-slnka.html).
 * @param {{ rucne: boolean, rele: boolean, w: number, t: number | null, prebytokKw: number | null, v: { nahriata: boolean },
 *   hrialo: import('../../shared/bojler-m2.js').DovodM2 | null, drzi: boolean }} x
 * @param {import('../../shared/bojler-m2.js').ZaznamM2[]} historia @param {boolean} cidlo
 * @param {{ vt: number[] | null, nowMin: number, najnizsiaC: number, plan: { stvrte: number[], poziadavky: Parameters<typeof dohrevPovoleny>[1] }, q0: number }} o
 */
function vstupRozhodnutia(x, historia, cidlo, o) {
    return {
        rucne: x.rucne,
        rele: x.rele,
        prebytokKw: x.prebytokKw,
        cidlo,
        nahriata: x.v.nahriata,
        dohrev: behPlanu(x, historia) && dohrevPovoleny(o.plan.stvrte, o.plan.poziadavky, o.q0),
        vt: o.vt?.[Math.floor(o.nowMin / BOJLER_TERMIN.stvrtMin)] === 1,
        pod: podNajnizsou(x.t, o.najnizsiaC, x.drzi),
    };
}

/**
 * Beží ohrev, ktorý začal plán? Posledné rozhodnutie v histórii je plán a zásuvka hreje (nie keď termostat vypol).
 * @param {{ rele: boolean, w: number }} x @param {import('../../shared/bojler-m2.js').ZaznamM2[]} historia
 */
const behPlanu = (x, historia) => historia.length > 0 && historia[historia.length - 1][4] === 'plan' && x.rele && x.w >= BOJLER.hotovoW;

/**
 * Kľúč plánu M2: pri jeho zmene sa plán prepočíta (ulozenyPlanM2), aj pri zmene opravy predpovede (`oprava`, vstupyM2).
 * @param {Parameters<UcetHuawei['ulozenyPlanM2']>[1] & { oprava: string }} o @param {import('../../shared/bojler-termin.js').Vstupy | null} vstupy
 * @param {number[] | null} vt
 */
function klucPlanu(o, vstupy, vt) {
    const sucet = vstupy ? [...vstupy.free, ...vstupy.cena, vstupy.slnko ?? 0].reduce((a, b) => a + b, 0) : null;
    const hodina = Math.floor(localMinutes(new Date(o.at), NB.pasmo) / 60);
    return JSON.stringify([
        o.d,
        hodina,
        o.s.kotva?.at ?? 0,
        o.s.odbery.length,
        o.dni.length,
        o.objemL,
        o.hranica,
        o.nast,
        o.terminMin,
        o.cidloMlci,
        sucet,
        o.nahriata,
        vt?.join('') ?? '',
        o.oprava,
    ]);
}

/**
 * Štvrťhodina dneška, v ktorej slnko neprišlo (dôvod `bezSlnka`), pribudne do `bsl:` - plán ju potom ráta bez prebytku.
 * @param {string} plant @param {import('../../shared/bojler-m2.js').DovodM2} dovod @param {number[]} bez @param {number} q @param {string} d
 */
const zapisBezSlnka = (plant, dovod, bez, q, d) =>
    dovod === 'bezSlnka' && !bez.includes(q) ? { [`bsl:${plant}`]: { d, q: [...bez, q] } } : {};

/** Hranica pre zásuvku: `maxC` a `minC` o BOJLER.vodaHystC nižšie (bez hranice obe null). @param {number | null} h */
const hranicaZasuvky = (h) => ({ maxC: h, minC: h === null ? null : h - BOJLER.vodaHystC });

/** Prečo bojler naposledy zapol (predošlé hlásenie), od staršieho Workera null. @param {BojlerInfo | undefined} stary */
const hrialoZ = (stary) => stary?.m2?.hrialo ?? null;

/**
 * Bola voda pri predošlom hlásení pod najnižšou teplotou (`podNajnizsou`)? Uložené rozhodnutie staršieho Workera ho nemá -
 * vtedy ako predtým: relé zapnuté a naposledy zaplo kvôli najnižšej.
 * @param {BojlerInfo | undefined} stary @param {boolean} rele
 */
const drziNajnizsiu = (stary, rele) => stary?.m2?.podNajnizsou ?? (rele && hrialoZ(stary) === 'najnizsia');

/**
 * Prebytok bez bojlera (kW) z merania, ktoré nie je staršie než BOJLER.tichoMin; inak null - zo slnka sa vtedy nehreje.
 * Meranie spred poslednej zmeny ohrevu (`zmena`) ráta s príkonom bojlera spred nej (prebytokPriMerani).
 * @param {number | null} sietKw @param {number} meranieAt @param {Date} now
 * @param {{ rele: boolean, w: number, zmena: import('../../shared/bojler.js').ZmenaPrikonu | undefined }} b
 */
const prebytokZ = (sietKw, meranieAt, now, { rele, w, zmena }) =>
    sietKw === null || now.getTime() - meranieAt > BOJLER.tichoMin * MIN ? null : prebytokPriMerani(sietKw, meranieAt, rele, w, zmena);

/**
 * Uložený plán M2 (`bmp:`): kľúč vstupov, z ktorých je (pri zmene sa prepočíta), deň, štvrťhodiny (od polnoci dňa `d`),
 * požiadavky a profil dňa.
 * @typedef {{ kluc: string, d: string, stvrte: number[], poziadavky: import('../../shared/bojler-m2.js').Poziadavka[],
 *   profil: import('../../shared/bojler-m2.js').ProfilM2 }} PlanM2
 */
/** @typedef {import('../../shared/bojler-m2.js').StavM2} StavM2 */

/**
 * Nový plán M2: profil z denných záznamov a najlacnejšie štvrťhodiny.
 * @param {{ kluc: string, d: string, at: number, s: StavM2, dni: import('../../shared/bojler-m2.js').DenM2[], objemL: number,
 *   plny: number, prikonW: number, nast: ReturnType<typeof nastavenieM2Z>, terminMin: number, cidloMlci: boolean,
 *   vstupy: import('../../shared/bojler-termin.js').Vstupy | null, vt: number[] | null }} o
 * @returns {PlanM2}
 */
function novyPlanM2(o) {
    const profil = profilM2(o.dni, o.d);
    const p = planM2({
        now: o.at,
        tz: NB.pasmo,
        s: o.s,
        objemL: o.objemL,
        plny: o.plny,
        prikonW: o.prikonW,
        profil,
        rezim: o.nast.rezim,
        terminMin: o.terminMin,
        terminDnes: false,
        cidloMlci: o.cidloMlci,
        vstupy: o.vstupy,
        vt: o.vt,
    });
    return { kluc: o.kluc, d: o.d, stvrte: p.stvrte, poziadavky: p.poziadavky, profil };
}

/**
 * Termín pre appku (TerminInfo) z plánu M2: termín a objem z Nastavenia, dnešné štvrťhodiny plánu, prvá ďalšia (`od`), či
 * teraz hreje podľa plánu (`nasilu`) a či je bojler plný (`hotova`). Panel a Plán dňa ho čítajú ako doteraz.
 * @param {{ terminMin: number, objemL: number, plan: PlanM2, q0: number, zapni: boolean, hotova: boolean }} o
 * @returns {import('../../shared/bojler.js').TerminInfo}
 */
function terminM2({ terminMin, objemL, plan, q0, zapni, hotova }) {
    const posun = q0 >= STVRTI ? STVRTI : 0;
    const dnes = plan.stvrte.map((q) => q - posun).filter((q) => q >= 0 && q < STVRTI);
    const dalsia = dnes.find((q) => q > q0 - posun);
    return {
        min: terminMin,
        objem: objemL,
        rychlost: BOJLER_TERMIN.rychlostC,
        zdroj: 'odhad',
        najneskor: null,
        stvrte: dnes,
        od: dalsia === undefined ? null : dalsia * BOJLER_TERMIN.stvrtMin,
        dohreje: null,
        nasilu: zapni && dnes.includes(q0 - posun),
        nestihla: false,
        hotova,
    };
}

/**
 * Dôvod rozhodnutia a príznaky pre appku: prečo naposledy zapol, či hreje zo slnka nad plný (`navyse`) a či dohrieva po úseku
 * plánu (`dohrev`, docs/navrhy/bojler-hlasky.html, N1); pre ďalšie hlásenie, či je voda pod najnižšou (`podNajnizsou`).
 * @param {{ zapni: boolean, slnkom: boolean, dovod: import('../../shared/bojler-m2.js').DovodM2 }} r @param {boolean} vPlane
 * @param {{ hrialo: import('../../shared/bojler-m2.js').DovodM2 | null }} x @param {boolean} pod
 */
const priznakyM2 = (r, vPlane, x, pod) => ({
    dovod: r.dovod,
    hrialo: r.zapni ? r.dovod : x.hrialo,
    podNajnizsou: pod,
    navyse: r.zapni && r.slnkom,
    dohrev: r.zapni && r.dovod === 'plan' && !vPlane,
});

/**
 * Pre oznámenie o zapnutí podľa plánu (docs/navrhy/bojler-hlasky.html, Ozn1): najbližší zvyčajný odber dnes a koniec úseku plánu
 * (minúty dňa). Bez M2 nič.
 * @param {import('../../shared/bojler.js').BojlerM2 | undefined} m2 @param {Date} now
 */
function planOznamenia(m2, now) {
    if (!m2) return {};
    const blok = blokPlanu(m2.stvrte, localMinutes(now, NB.pasmo));
    return { odber: m2.dalsi && !m2.dalsi.zajtra ? m2.dalsi.min : null, koniec: blok ? blok[1] : null };
}

/**
 * Čo appka ukáže z modelu M2 (BojlerM2): percentá plného bojlera, plán dnes (aj ktoré štvrťhodiny sú slnečné) a zajtra, zvyčajné
 * odbery dnešného typu dňa, najbližší odber s odhadom percent v ňom a čo sa naučila (docs/navrhy/bojler-hlasky.html, W1).
 * @param {{ s: StavM2, plny: number, plan: PlanM2, q0: number, nast: ReturnType<typeof nastavenieM2Z>,
 *   dni: import('../../shared/bojler-m2.js').DenM2[], vstupy: import('../../shared/bojler-termin.js').Vstupy | null,
 *   prikonW: number, krokWh: number }} o
 * @returns {import('../../shared/bojler.js').BojlerM2}
 */
function infoM2({ s, plny, plan, q0, nast, dni, vstupy, prikonW, krokWh }) {
    const posun = q0 >= STVRTI ? STVRTI : 0;
    const dnesD = posun ? addDays(plan.d, 1) : plan.d;
    const odbery = vikend(dnesD) ? plan.profil.vik : plan.profil.prac;
    const dalsi = plan.poziadavky.find((p) => p.q > q0 && p.druh === 'odber');
    const stvrte = plan.stvrte.map((q) => q - posun).filter((q) => q >= 0 && q < STVRTI);
    return {
        pct: plny > 0 ? Math.round((100 * s.E) / plny) : 0,
        plnyWh: Math.round(plny),
        rezim: nast.rezim,
        slnkoC: nast.slnkoC,
        najnizsiaC: nast.najnizsiaC,
        stvrte,
        slnecne: stvrte.filter((q) => slnecna(vstupy, q, prikonW)),
        zajtraStvrte: plan.stvrte.map((q) => q - posun - STVRTI).filter((q) => q >= 0 && q < STVRTI),
        odbery,
        dalsi: dalsi
            ? {
                  min: ((dalsi.q - posun) % STVRTI) * BOJLER_TERMIN.stvrtMin,
                  wh: dalsi.minie,
                  zajtra: dalsi.q - posun >= STVRTI,
                  pct: odhadPct({ E: s.E, plny, stvrte: plan.stvrte, q0, qOdber: dalsi.q, krokWh }),
              }
            : null,
        prac: plan.profil.prac,
        vik: plan.profil.vik,
        dni: dni.filter((x) => !x.v).length,
        dniVik: dni.filter((x) => x.v).length,
    };
}

/**
 * Meranie, ktoré sa Workeru vráti: meranie a prístup, ktorý si má volajúci zapečatiť (keď sa líši
 * od toho, čo poslal), alebo chyba zdroja.
 * @typedef {{ pv: PvData, pristup?: Record<string, unknown>, bojler?: BojlerInfo | null } | { chyba: { druh: 'udaje' | 'vyrobca', kod: string } }} Odpoved
 */

/**
 * DOČASNÉ (3. 12. 2026, s `priebehZasuvky`): riadok `zasuvka` do Workers Logs pri každom hlásení zásuvky spotrebiča.
 * @param {string} vec @param {import('../../shared/zasuvka.js').Hlasenie} h @param {import('../../shared/zasuvka.js').KrokZasuvky} r
 */
function logZasuvky(vec, h, r) {
    const beh = r.stav.beh;
    const zasuvka = {
        vec,
        w: h.w,
        e: h.e,
        beh: !!beh,
        pod: beh?.pod ?? null,
        skoncil: r.skoncil,
        zrus: !!r.zrus,
        falosny: r.falosny ?? null,
    };
    console.log(JSON.stringify({ zasuvka }));
}

/**
 * Náhodný kľúč novej vlastnej zásuvky (8 znakov a-z0-9), ktorý v zozname ešte nie je.
 * @param {Array<{ k: string }>} zoznam
 */
function novyKluc(zoznam) {
    for (;;) {
        const k = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
        if (!zoznam.some((z) => z.k === k)) return k;
    }
}

export class UcetHuawei {
    /** @param {{ storage: Uloziste }} state @param {{ VAPID_JWK?: string, ODBERY?: { put: (k: string, v: string, o?: object) => Promise<void> } }} env @param {typeof fetch} [fetchImpl] */
    constructor(state, env, fetchImpl) {
        this.storage = state.storage;
        /** Alarm objektu (budík termínu bojlera), keď ho prostredie má. @type {{ setAlarm?: (at: number) => Promise<void> }} */
        this.alarmy = /** @type {any} */ (state.storage);
        this.env = env ?? {};
        /** @type {typeof fetch} */
        this.fetchImpl = fetchImpl ?? ((u, i) => fetch(u, i));
        /** Meranie, ktoré práve beží, po elektrárňach - druhý dopyt naň počká. @type {Map<string, Promise<{ pv: PvData, pristup: Record<string, unknown> }>>} */
        this.bezi = new Map();
    }

    /** @param {Request} request */
    async fetch(request) {
        const req = /** @type {any} */ (await request.json());
        const now = new Date(req.now);
        try {
            const path = new URL(request.url).pathname;
            /** @type {Record<string, () => Promise<unknown>>} */
            const cesty = {
                '/bojler': () => this.bojler(req, now),
                '/rezim': () => this.rezim(req, now),
                '/hranica': () => this.hranica(req, now),
                '/termin': () => this.nastavTermin(req, now),
                '/plan': () => this.planBojlera(req),
                '/termin-oznam': () => this.terminOznam(req),
                '/stav': () => this.stav(req, now),
                '/oznam': () => this.oznam(req),
                '/historia': () => this.historia(req),
                '/bezi': () => this.behy(req),
                '/ucenie': () => this.ucenie(req, now),
                '/auto': () => this.auto(req, now),
                '/auto-meranie': () => this.autoMeranie(req, now),
                '/auto-oznam': () => this.autoOznam(req),
                '/klima': () => this.klima(req, now),
                '/klima-stav': () => this.klimaStav(req, now),
                '/vonku': () => this.vonku(req, now),
                '/vonku-stav': () => this.vonkuStav(req, now),
                '/spotrebic': () => this.spotrebic(req, now),
                '/spotrebic-oznam': () => this.spotrebicOznam(req),
                '/zasuvka': () => this.zasuvka(req, now),
                '/zasuvky': () => this.zasuvky(req, now),
            };
            const body = await (Object.hasOwn(cesty, path) ? cesty[path]() : this.pv(req.pristup, now));
            return Response.json(body);
        } catch (err) {
            const z = err instanceof ZdrojChyba ? err : new ZdrojChyba('vyrobca');
            return Response.json({ chyba: { druh: z.druh, kod: z.kod } });
        }
    }

    /**
     * Prístup na meranie: z pečate (heslo, meno, server) a navrch, čo objekt vie novšie - relácia
     * a zistené o elektrárni.
     * @param {Record<string, unknown>} pristup
     */
    async spojeny(pristup) {
        const plant = String(pristup.plant ?? '');
        const relacia = /** @type {Record<string, unknown> | undefined} */ (await this.storage.get('relacia'));
        const ulozeny = /** @type {Record<string, unknown> | undefined} */ (await this.storage.get(`p:${plant}`));
        const novsia = relacia && Number(relacia.tokenAt) > (Number(pristup.tokenAt) || 0);
        return { ...pristup, ...(ulozeny ?? {}), ...(novsia ? relacia : {}) };
    }

    /**
     * Meranie elektrárne: posledné, keď nie je staršie než NB.meranieMs, inak nové (jedno naraz).
     * @param {Record<string, unknown>} pristup @param {Date} now
     * @returns {Promise<{ pv: PvData, pristup: Record<string, unknown>, at: number }>}
     */
    async meraj(pristup, now) {
        const plant = String(pristup.plant ?? '');
        const posledne = /** @type {{ at: number, pv: PvData } | undefined} */ (await this.storage.get(`m:${plant}`));
        const p = await this.spojeny(pristup);
        if (posledne && now.getTime() - posledne.at < NB.meranieMs) return { pv: posledne.pv, pristup: p, at: posledne.at };
        let beh = this.bezi.get(plant);
        if (!beh) {
            beh = this.zmeraj(p, now).finally(() => this.bezi.delete(plant));
            this.bezi.set(plant, beh);
        }
        const r = await beh;
        return { ...r, at: now.getTime() };
    }

    /** Nové meranie cez zdroj Northbound a uloženie toho, čo zistilo. @param {Record<string, unknown>} p @param {Date} now */
    async zmeraj(p, now) {
        const res = await ZDROJE['huawei-northbound'].meraj(p, { now, fetchImpl: this.fetchImpl });
        const novy = res.pristup ?? p;
        const plant = String(p.plant ?? '');
        /** @type {Record<string, unknown>} */ const zapis = {
            [`m:${plant}`]: { at: now.getTime(), pv: res.pv, sl: await this.rozdelenieSlnka(plant, res.pv, now) },
            ...(await this.doHistorie(plant, res.pv, now)),
        };
        if (res.pristup) {
            zapis[`p:${plant}`] = bez(novy, BEZ_ULOZENIA);
            if (novy.tokenAt !== p.tokenAt) zapis.relacia = vyber(novy, RELACIA);
        }
        await this.storage.put(zapis);
        return { pv: res.pv, pristup: novy };
    }

    /**
     * Rozdelenie slnka medzi merané spotrebiče pri novom meraní (docs/navrhy/slnko-spotrebicov.html): príkony z ich
     * posledných hlásení. @param {string} plant @param {PvData} pv @param {Date} now
     */
    async rozdelenieSlnka(plant, pv, now) {
        const [klima, bojler, zasuvky, auto] = await Promise.all(['kl', 'b', 'zs', 'an'].map((k) => this.storage.get(`${k}:${plant}`)));
        const p = prikonySpotrebicov(
            {
                klima: /** @type {import('../../shared/klima.js').KlimaInfo | undefined} */ (klima) ?? null,
                bojler: /** @type {BojlerInfo | undefined} */ (bojler) ?? null,
                zasuvky: /** @type {Record<string, import('../../shared/zasuvka.js').StavZasuvky> | undefined} */ (zasuvky) ?? null,
                auto: auto ? stavAutaZ(auto) : null,
            },
            now.getTime(),
        );
        return rozdelSlnko(pv.realTimePowerKw, typeof pv.sietKw === 'number' ? pv.sietKw : null, p);
    }

    /** Diel slnka spotrebiča `kluc` z posledného merania (slnkoPre), inak null. @param {string} plant @param {string} kluc @param {Date} now */
    async slnkoSpotrebica(plant, kluc, now) {
        const m = /** @type {{ at: number, sl?: import('../../shared/slnko-spotrebicov.js').RozdelenieSlnka | null } | undefined} */ (
            await this.storage.get(`m:${plant}`)
        );
        return slnkoPre(m, kluc, now.getTime());
    }

    /**
     * Nové meranie do histórie (shared/historia.js): čo treba zapísať - bežiacu hodinu vždy, dni len keď sa hodina
     * uzavrela. Dom je bez bojlera podľa posledného hlásenia zásuvky.
     * @param {string} plant @param {PvData} pv @param {Date} now @returns {Promise<Record<string, unknown>>}
     */
    async doHistorie(plant, pv, now) {
        const hodina = /** @type {import('../../shared/historia.js').Hodina | undefined} */ (await this.storage.get(`hh:${plant}`));
        const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? [];
        const domKw = await this.domKw(plant, pv, now);
        const r = zapisMeranie(
            { hodina: hodina ?? null, dni },
            { at: now.getTime(), tz: NB.pasmo, vyrobaKw: pv.realTimePowerKw, domKw, bezKlimy: true },
        );
        // Uzavretá hodina staršieho dňa mení vstup modelu učenia - prepočíta sa pri ďalšom /ucenie.
        const minulyDen = r.dni !== dni && hodina && hodina.d !== r.hodina.d;
        return {
            [`hh:${plant}`]: r.hodina,
            ...(r.dni !== dni ? { [`hd:${plant}`]: r.dni } : {}),
            ...(minulyDen ? { [`um:${plant}`]: null } : {}),
        };
    }

    /**
     * Spotreba domu z merania bez bojlera, bez spotrebičov na zásuvkách, bez vlastných zásuviek, bez auta a bez
     * klimatizácie, ktoré sa ozývajú (posledné hlásenia). Vlastné zásuvky sa učia zvlášť (docs/navrhy/spotrebice-vlastne.html). Klimatizácia sa učí zvlášť (docs/navrhy/ucenie-klima.html, 10. 12. 2026).
     * @param {string} plant @param {PvData} pv @param {Date} now
     */
    async domKw(plant, pv, now) {
        const bojler = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const zasuvky = /** @type {Record<string, import('../../shared/zasuvka.js').StavZasuvky> | undefined} */ (
            await this.storage.get(`zs:${plant}`)
        );
        const auto = stavAutaZ(await this.storage.get(`an:${plant}`));
        const klima = /** @type {import('../../shared/klima.js').KlimaInfo | undefined} */ (await this.storage.get(`kl:${plant}`));
        const { stavy } = await this.vlastneZasuvky(plant);
        const ine =
            prikonZasuviekKw(zasuvky, now.getTime()) +
            prikonVlastnychKw(Object.values(stavy), now.getTime()) +
            prikonAutaKw(auto, now.getTime()) +
            prikonySpotrebicov({ klima: klima ?? null }, now.getTime()).klima;
        return domBezBojlera(pv.realTimePowerKw, pv.sietKw, bojler, now.getTime(), ine);
    }

    /**
     * Hlásenie Shelly 3EM pri wallboxe (docs/navrhy/auto-shelly-3em.html, shared/auto-nabija.js krokAuta): nový stav a beh,
     * bod príkonu a pri začiatku či konci push. Slnko je diel auta z rozdelenia pri poslednom meraní Huawei (slnkoPre).
     * Zlé hlásenie `ok` false, iné zariadenie, kým sa prvé ozýva, `odmietnute`.
     * @param {Record<string, unknown> & { pristup: Record<string, unknown> }} req @param {Date} now
     */
    async autoMeranie(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const h = hlasenieAutaZ(req, now.getTime());
        if (!h) return { ok: false };
        const stav = stavAutaZ(await this.storage.get(`an:${plant}`));
        if (!prijmiAuto(stav, h)) return { odmietnute: true };
        const r = krokAuta(stav, h, await this.slnkoSpotrebica(plant, 'auto', now));
        const body =
            /** @type {import('../../shared/auto-nabija.js').BodyAuta | undefined} */ (await this.storage.get(`ab:${plant}`)) ?? [];
        const nove = pridajBodAuta(body, h.at, h.w);
        await this.storage.put({ [`an:${plant}`]: r.stav, ...(nove === body ? {} : { [`ab:${plant}`]: nove }) });
        if (r.zmena) await this.oznamAuto(plant, r.zmena, r.stav.behy, now);
        return { ok: true };
    }

    /**
     * Stav nabíjania auta pre appku: posledné hlásenie Shelly (`at` 0, kým sa neozval), príkon spolu a po fázach, behy
     * a dnešné body príkonu (bez počítadiel rozhodovania). Na Huawei nejde nič.
     * @param {{ pristup: Record<string, unknown> }} req @param {Date} now
     */
    async auto(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const raw = await this.storage.get(`an:${plant}`);
        if (!raw) return { auto: null };
        const s = stavAutaZ(raw);
        const body =
            /** @type {import('../../shared/auto-nabija.js').BodyAuta | undefined} */ (await this.storage.get(`ab:${plant}`)) ?? [];
        return { auto: { at: s.at, w: s.w, f: s.f, behy: s.behy, body: bodyAutaDna(body, now, NB.pasmo) } };
    }

    /**
     * Oznámenia o nabíjaní auta od appky: odber telefónu so začiatkom (`z`) a koncom (`k`); bez oboch ho odoberie.
     * Najviac PUSH_TEXT.maxOdberov na elektráreň, najstarší ide preč.
     * @param {{ pristup: Record<string, unknown>, endpoint: string, keys: OdberBojlera['keys'] | null, z: boolean, k: boolean }} req
     */
    async autoOznam(req) {
        const kluc = `ao:${String(req.pristup.plant ?? '')}`;
        const stare = /** @type {OdberAuta[]} */ ((await this.storage.get(kluc)) ?? []).filter((o) => o.e !== req.endpoint);
        const novy = req.keys && (req.z || req.k) ? [{ e: req.endpoint, keys: req.keys, z: req.z, k: req.k }] : [];
        await this.storage.put(kluc, [...stare, ...novy].slice(-PUSH_TEXT.maxOdberov));
        return { ok: true };
    }

    /**
     * Push o začiatku či konci nabíjania telefónom, ktoré ho chcú; v noci potichu (autoTiche, N3).
     * Text nesie všetky dnešné nabíjania z `behy`.
     * @param {string} plant @param {import('../../shared/auto-nabija.js').ZmenaAuta} zmena
     * @param {import('../../shared/auto-nabija.js').BehAuta[]} behy @param {Date} now
     */
    async oznamAuto(plant, zmena, behy, now) {
        const kluc = `ao:${plant}`;
        const odbery = /** @type {OdberAuta[]} */ ((await this.storage.get(kluc)) ?? []);
        const komu = odbery.filter((o) => (zmena.zacal ? o.z : o.k));
        const tiche = autoTiche(now.getTime(), NB.pasmo) ? { tiche: true } : {};
        await this.posliVsetkym(kluc, odbery, komu, { ...autoZmenaText(zmena, NB.pasmo, behy), ...tiche, tag: OZNAMENIA.auto }, now);
    }

    /**
     * Push s textom (`data`) odberom `komu` zo zoznamu `odbery` pod kľúčom `kluc`. Odber, ktorý push služba už nepozná
     * (404, 410), zo zoznamu zmaže.
     * @template {OdberBojlera} T @param {string} kluc @param {T[]} odbery @param {T[]} komu
     * @param {Record<string, unknown>} data @param {Date} now
     */
    async posliVsetkym(kluc, odbery, komu, data, now) {
        if (!komu.length || !this.env.VAPID_JWK) return;
        const klic = await vapidKlic(this.env.VAPID_JWK);
        /** @type {string[]} */ const neplatne = [];
        for (const o of komu) {
            const status = await posliPush(o.e, klic, now, this.fetchImpl, { data, keys: o.keys }).catch(() => 0);
            if (status === 404 || status === 410) neplatne.push(o.e);
        }
        if (neplatne.length)
            await this.storage.put(
                kluc,
                odbery.filter((o) => !neplatne.includes(o.e)),
            );
    }

    /**
     * Záznam dňa bojlera sa skončil (prvý dopyt zásuvky v novom dni): jeho energia ide do histórie. Vráti, čo zapísať.
     * @param {string} plant @param {BojlerInfo | undefined} info predošlé hlásenie zásuvky @param {import('../../shared/bojler.js').Den} novy
     * @returns {Promise<Record<string, unknown>>}
     */
    async koniecDna(plant, info, novy) {
        const stary = info?.den;
        if (!stary || stary.den === novy.den) return {};
        const dni = sBojlerom(/** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? [], stary);
        return { [`hd:${plant}`]: dni, [`bdn:${plant}`]: bojlerDni(dni), [`um:${plant}`]: null };
    }

    /**
     * Posledné dni bojlera pre panel Bojler (riadok Posledných 14 dní): malý kľúč `bdn:`, aby sa pri každom stave bojlera
     * nečítala celá história. Prvýkrát ho dopočíta z histórie `hd:`.
     * @param {string} plant
     */
    async dniBojlera(plant) {
        const kluc = `bdn:${plant}`;
        const ulozene = /** @type {ReturnType<typeof bojlerDni> | undefined} */ (await this.storage.get(kluc));
        if (Array.isArray(ulozene)) return ulozene;
        const dni = bojlerDni(/** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? []);
        await this.storage.put(kluc, dni);
        return dni;
    }

    /**
     * História elektrárne pre telefón (učenie Plánu dňa): dni od najstaršieho. Bežiaca hodina v nej ešte nie je.
     * `klima` a `vonku` sú dni klímy (`kh:`) a teplomera vonku (`vd:`) po hodinách - appka ich nečíta, sú na porovnanie čidiel
     * pred prepnutím učenia (docs/navrhy/teplomer-namiesto-klimy.html, U1).
     * @param {{ pristup: Record<string, unknown> }} req
     */
    async historia(req) {
        const plant = String(req.pristup.plant ?? '');
        const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`));
        const klima = /** @type {import('../../shared/klima.js').DenKlimy[] | undefined} */ (await this.storage.get(`kh:${plant}`));
        const vonku = /** @type {import('../../shared/vonku.js').DenVonku[] | undefined} */ (await this.storage.get(`vd:${plant}`));
        return { dni: dni ?? [], klima: klima ?? [], vonku: vonku ?? [] };
    }

    /**
     * Spoločné behy „Už beží“ (shared/bezi.js): zmeny od telefónu zapíše, dni staršie než HISTORIA.dni zahodí a vráti
     * dnešné (`d`) behy všetkých telefónov a stav zásuviek spotrebičov (docs/navrhy/pracka-zasuvka.html). Bez zmien len číta - zapisuje sa, len keď sa niečo zmenilo. Zmena
     * staršieho dňa zahodí model učenia.
     * @param {{ pristup: Record<string, unknown>, d: string, zmeny: unknown }} req
     */
    async behy(req) {
        const plant = String(req.pristup.plant ?? '');
        const kluc = `bz:${plant}`;
        const stare = /** @type {import('../../shared/bezi.js').Zapis[] | undefined} */ (await this.storage.get(kluc)) ?? [];
        const bezi = zapisZmeny(stare, req.zmeny, req.d);
        if (JSON.stringify(bezi) !== JSON.stringify(stare)) {
            const minule = (/** @type {import('../../shared/bezi.js').Zapis[]} */ l) => JSON.stringify(l.filter((z) => z.d < req.d));
            await this.storage.put({ [kluc]: bezi, ...(minule(bezi) !== minule(stare) ? { [`um:${plant}`]: null } : {}) });
        }
        const zasuvky = /** @type {Record<string, import('../../shared/zasuvka.js').StavZasuvky> | undefined} */ (
            await this.storage.get(`zs:${plant}`)
        );
        return { bezi: bezi.filter((z) => z.d === req.d), zasuvky: infoZasuviek(zasuvky ?? {}, req.d), dni: pocetBehov(bezi, req.d) };
    }

    /**
     * Model učenia Plánu dňa pre telefón (docs/navrhy/ucenie-vo-workeri.html). Snímky predpovede (`snimky`, platí prvá
     * snímka dňa), behy z histórie telefónu (`behy`) a jeho „Začať odznova“ (`od`) pridá k tomu, čo má; `odznova` sa
     * učí od dneška. Model počíta naucene najviac raz za deň - pri prvom dopyte dňa a po zmene vstupov starších dní
     * (bezplatný Worker má 10 ms procesora, výpočet nad HISTORIA.dni dňami trvá niekoľko ms). Dnešok do modelu nevstupuje.
     * @param {{ pristup: Record<string, unknown>, snimky?: unknown, behy?: unknown, od?: unknown, odznova?: unknown }} req
     * @param {Date} now
     */
    async ucenie(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const today = localDateKey(now, NB.pasmo);
        const v = await this.vstupyUcenia(plant, req, today);
        const um = `um:${plant}`;
        const ulozeny = /** @type {{ d: string, model: import('../../shared/ucenie.js').Naucene, m2?: boolean } | null | undefined} */ (
            await this.storage.get(um)
        );
        // Model s klímou v starom tvare (priamka spred C + B) či bojlerom spred spotreby z M2 (`m2`) sa prepočíta hneď, nie až zajtra.
        let model = ulozeny?.d === today && ulozeny.m2 && !v.zmena && !staraKlima(ulozeny.model) ? ulozeny.model : null;
        const pocital = !model;
        const klima = /** @type {import('../../shared/klima.js').DenKlimy[] | undefined} */ (await this.storage.get(`kh:${plant}`)) ?? [];
        if (!model) {
            const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? [];
            const zasuvky = await this.dniZasuviek(plant);
            model = naucene({
                dni,
                snimky: v.snimky,
                behy: v.behy,
                today,
                od: v.od,
                klima,
                zasuvky,
                bojler: await this.spotrebaBojlera(plant),
            });
            v.zapis[um] = { d: today, model, m2: true };
        }
        if (Object.keys(v.zapis).length) await this.storage.put(v.zapis);
        // Na vyšetrenie, prečo appka klímu v Nastavení neukazuje (docs/navrhy/ucenie-klima.html): z čoho sa učí a čo vyšlo.
        console.log(JSON.stringify({ ucenie: zaznamUcenia(model, klima, v.snimky, pocital) }));
        return { ucenie: model };
    }

    /**
     * Spotreba bojlera po dňoch z modelu M2 (`bm:`, `bmd:`) pre učenie potreby bojlera; bez modelu nič.
     * @param {string} plant
     */
    async spotrebaBojlera(plant) {
        const s = stavM2Z(await this.storage.get(`bm:${plant}`));
        if (!s) return [];
        const hranica = hranicaZ(await this.storage.get(`bh:${plant}`));
        return spotrebaDniM2(dniM2Z(await this.storage.get(`bmd:${plant}`)), s, cielTeploty(hranica, s));
    }

    /**
     * Dni vlastných zásuviek pre učenie (docs/navrhy/spotrebice-vlastne.html): kľúč, deň, keď pribudla, a Wh po hodinách.
     * @param {string} plant @returns {Promise<import('../../shared/ucenie.js').DniZasuvky[]>}
     */
    async dniZasuviek(plant) {
        const { zoznam, stavy } = await this.vlastneZasuvky(plant);
        return zoznam.map((z) => ({
            k: z.k,
            zac: localDateKey(new Date(z.od), NB.pasmo),
            dni: (stavy[z.k]?.dni ?? []).map((d) => ({ d: d.d, h: d.h })),
        }));
    }

    /**
     * Vstupy modelu učenia s tým, čo poslal telefón: snímky (`hs:`), behy (`bz:`), od kedy sa učí (`uo:`), čo z nich
     * zapísať a či sa zmenilo niečo pred dneškom (vtedy treba model prepočítať).
     * @param {string} plant @param {{ snimky?: unknown, behy?: unknown, od?: unknown, odznova?: unknown }} req @param {string} today
     */
    async vstupyUcenia(plant, req, today) {
        const [hs, bz, uo] = [`hs:${plant}`, `bz:${plant}`, `uo:${plant}`];
        const stareS = (await this.storage.get(hs)) ?? [];
        const stareB = (await this.storage.get(bz)) ?? [];
        const stareOd = (await this.storage.get(uo)) ?? null;
        const snimky = zlucSnimky(stareS, req.snimky, today);
        const behy = zlucBehy(stareB, req.behy, today);
        const od = req.odznova === true ? today : spolocneOd(stareOd, req.od, today);
        const text = (/** @type {unknown} */ x) => JSON.stringify(x);
        const minule = (/** @type {unknown} */ l) =>
            text((Array.isArray(l) ? l : []).filter((/** @type {{ d: string }} */ x) => x.d < today));
        /** @type {Record<string, unknown>} */ const zapis = {
            ...(text(snimky) !== text(stareS) ? { [hs]: snimky } : {}),
            ...(text(behy) !== text(stareB) ? { [bz]: behy } : {}),
            ...(od !== stareOd ? { [uo]: od } : {}),
        };
        const zmena = minule(snimky) !== minule(stareS) || minule(behy) !== minule(stareB) || od !== stareOd;
        return { snimky, behy, od, zapis, zmena };
    }

    /**
     * Meranie pre telefón: meranie, prístup na zapečatenie (keď sa zmenil) a stav bojlera.
     * @param {Record<string, unknown>} pristup @param {Date} now @returns {Promise<Odpoved>}
     */
    async pv(pristup, now) {
        const r = await this.meraj(pristup, now);
        const bojler = await this.sTeplotami(String(pristup.plant ?? ''), now);
        const zmeneny = JSON.stringify(r.pristup) !== JSON.stringify(pristup);
        return { pv: r.pv, ...(zmeneny ? { pristup: r.pristup } : {}), bojler };
    }

    /**
     * Dopyt zásuvky: rozhodnutie a záznam dňa. Keď meranie nevyjde, rozhoduje z posledného
     * (rozhodni ho po BOJLER.tichoMin nechá vypnúť).
     * Teplotu vody (`t`) pošle len skript s teplomerom (docs/navrhy/bojler-teplota.html); bez nej ostáva posledná.
     * Hranicu teploty (docs/navrhy/bojler-hranica.html) stráži rovnako ako zásuvka a pošle jej ju (`maxC`, `minC`).
     * Bojler riadi jedno zariadenie (`bd:`, docs/navrhy/bojler-jedno-zariadenie.html): hlásenie iného či bez merania
     * príkonu sa odmietne (`odmietnute`) skôr, než sa čokoľvek zmeria či zapíše.
     * @param {{ pristup: Record<string, unknown>, id?: unknown, rele: unknown, w: unknown, e: unknown, prahy: unknown, t?: unknown, te?: unknown }} req
     * @param {Date} now
     */
    async bojler(req, now) {
        const plant = String(req.pristup.plant ?? '');
        if (!(await this.prijmiZariadenie(plant, req, now))) return { odmietnute: true };
        const { sietKw, vyrobaKw, meranieAt } = await this.meranieBojlera(req.pristup, plant, now);
        const rele = req.rele === true;
        const w = cislo(req.w);
        const prahy = prahyZ(req.prahy);
        const rucne = (await this.storage.get(`br:${plant}`)) === true;
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const v = await this.voda(plant, req.t, stary, now);
        const vodaTicho = dovodTicha(req);
        const energiaWh = cislo(req.e);
        const slnkoKw = await this.slnkoSpotrebica(plant, 'bojler', now);
        const den = zaznamenaj(stary?.den ?? null, { now, tz: NB.pasmo, rele, w, energiaWh, slnkoKw });
        const zmena = zmenaPrikonu(stary, rele, w);
        const m = await this.riadenieM2(plant, {
            now,
            rele,
            w,
            eWh: typeof req.e === 'number' && Number.isFinite(req.e) ? req.e : null,
            prebytokKw: prebytokZ(sietKw, meranieAt, now, { rele, w, zmena }),
            meranie: { sietKw, vyrobaKw, at: meranieAt },
            meranieAt,
            t: teplotaZ(req.t),
            v,
            sTeplomerom: stary?.voda != null,
            rucne,
            hrialo: hrialoZ(stary),
            drzi: drziNajnizsiu(stary, rele),
        });
        /** @type {BojlerInfo} */ const info = {
            kontaktAt: now.getTime(),
            rele,
            w,
            prebytokKw: m.prebytokKw,
            prahy,
            den,
            rucne,
            voda: v.voda,
            ...(vodaTicho ? { vodaTicho } : {}),
            hranica: v.hranica,
            nahriata: v.nahriata,
            termin: m.termin,
            m2: m.info,
            zmenaPrikonu: zmena,
        };
        await this.storage.put({
            [`b:${plant}`]: info,
            ...v.zapis,
            ...m.zapis,
            ...(await this.koniecDna(plant, stary, den)),
        });
        const ohrev = zmenaOhrevu(stary ?? null, info);
        if (ohrev) await this.oznamZmenu(plant, bojlerZmenaText({ ...ohrev, ...planOznamenia(info.m2, now) }), now);
        if (m.oznam) await this.oznamTermin(plant, m.oznam, now);
        await this.budikTerminu(plant, m.termin, now);
        return { zapni: m.zapni, rucne, prebytokKw: m.prebytokKw, tichoMin: BOJLER.tichoMin, maxC: m.maxC, minC: m.minC };
    }

    /**
     * Riadenie ohrevu M2 (docs/navrhy/bojler-m2.html, shared/bojler-m2.js) pri hlásení zásuvky: krok modelu (`bm:`, denné
     * záznamy `bmd:` - prvý raz z dát, ktoré objekt už má: `bt:`, `bdn:`), plán najlacnejších štvrťhodín (`bmp:`, prepočíta sa
     * len pri zmene vstupov, odbere či kotve, inak raz za hodinu - bezplatný Worker má 10 ms procesora) a rozhodnutie. Nastavenie:
     * objem (`bv:`), termín (`bc:`), režim a „Pri slnku najviac“ (`bn:`), vstupy dňa od telefónu (`bq:`). Oznámenie raz za
     * deň (`bmo:`): pri „Istote“, keď plný bojler v termíne už nestihne, pri „Len učení“, keď nestihne najbližší odber.
     * @param {string} plant
     * @param {{ now: Date, rele: boolean, w: number, eWh: number | null, t: number | null, sTeplomerom: boolean, rucne: boolean,
     *   prebytokKw: number | null, meranieAt: number, v: { voda: { t: number, at: number } | null, hranica: number | null,
     *   nahriata: boolean }, hrialo: import('../../shared/bojler-m2.js').DovodM2 | null, drzi: boolean,
     *   meranie?: { sietKw: number | null, vyrobaKw: number | null, at: number } }} x
     * `meranie` len do logu (historiaM2): z neho sa dá overiť, o koľko meranie Huawei zaostáva za zapnutím bojlera.
     */
    async riadenieM2(plant, x) {
        const at = x.now.getTime();
        const nowMin = localMinutes(x.now, NB.pasmo);
        const objemL = objemZ(await this.storage.get(`bv:${plant}`)) ?? BOJLER_TERMIN.objemStartL;
        const terminMin = terminZ(await this.storage.get(`bc:${plant}`)) ?? BOJLER_TERMIN.predvolenyMin;
        const nast = nastavenieM2Z(await this.storage.get(`bn:${plant}`));
        const m = await this.modelM2(plant, x, objemL);
        const { s, dni } = m;
        const plny = teploWh(objemL, cielTeploty(x.v.hranica, s), s.ts);
        const { prikonW, zapis: zapisR } = await this.prikonM2(plant, x);
        const krokWh = (prikonW * BOJLER_TERMIN.stvrtMin) / 60;
        const cidlo = x.t !== null && x.v.hranica !== null;
        const { vs, p, plan, q0, qDnes, d } = await this.planRiadenia(plant, x, {
            s,
            dni,
            objemL,
            plny,
            prikonW,
            nast,
            terminMin,
            krokWh,
            cidlo,
        });
        const vPlane = plan.stvrte.includes(q0);
        const historia = historiaM2Z(await this.storage.get(`bdg:${plant}`));
        const st = await this.stabilitaM2(plant, { at, plan, q0, x, historia, vstupy: vs.vstupy, qDnes, prikonW, d });
        const v = vstupRozhodnutia(x, historia, cidlo, { vt: p.vt, nowMin, najnizsiaC: nast.najnizsiaC, plan, q0 });
        const rozh = rozhodniM2({
            ...v,
            planTeraz: vPlane && !x.v.nahriata && st.zacat,
            bezSlnka: st.bezSlnka,
            E: s.E,
            plny,
            strop: teploWh(objemL, Math.min(nast.slnkoC, s.tt ?? nast.slnkoC), s.ts),
            spotreba24: spotreba24(plan.poziadavky, q0, s.drobne),
            prikonW,
        });
        const r = sHranicou(rozh, vPlane, x.v.nahriata);
        const hotova = cidlo ? x.v.nahriata : s.E >= plny - krokWh;
        const termin = terminM2({ terminMin, objemL, plan, q0, zapni: r.zapni, hotova });
        const oznam = await this.oznamM2(plant, { d: p.d, s, plan, q0, plny, krokWh, nast, rucne: x.rucne, termin, t: x.t });
        return {
            zapni: r.zapni,
            prebytokKw: x.prebytokKw,
            termin,
            info: { ...infoM2({ s, plny, plan, q0, nast, dni, vstupy: vs.vstupy, prikonW, krokWh }), ...priznakyM2(r, vPlane, x, v.pod) },
            oznam: oznam.oznam,
            ...hranicaZasuvky(r.slnkom ? nast.slnkoC : x.v.hranica),
            zapis: {
                ...m.zapis,
                ...vs.zapis,
                ...p.zapis,
                ...st.zapis,
                ...zapisBezSlnka(plant, r.dovod, vs.bez, qDnes, d),
                ...zapisR,
                ...oznam.zapis,
                ...this.historiaM2(plant, historia, { at, s, plny, r, q0, plan, x, oprava: vs, nast: { ...nast, terminMin, objemL } }),
            },
        };
    }

    /**
     * Plán M2 pri hlásení: vstupy dňa opravené tým, čo slnko robí naozaj (vstupyM2), a uložený či nový plán (ulozenyPlanM2).
     * `q0` je štvrťhodina teraz v číslovaní plánu (plán zo včera ju má o deň ďalej), `qDnes` od dnešnej polnoci.
     * @param {string} plant @param {Parameters<UcetHuawei['riadenieM2']>[1]} x
     * @param {{ s: StavM2, dni: import('../../shared/bojler-m2.js').DenM2[], objemL: number, plny: number, prikonW: number,
     *   nast: ReturnType<typeof nastavenieM2Z>, terminMin: number, krokWh: number, cidlo: boolean }} o
     */
    async planRiadenia(plant, x, o) {
        const at = x.now.getTime();
        const d = localDateKey(x.now, NB.pasmo);
        const qDnes = Math.floor(localMinutes(x.now, NB.pasmo) / BOJLER_TERMIN.stvrtMin);
        const vs = await this.vstupyM2(plant, { at, d, qDnes, meranieAt: x.meranieAt, prebytokKw: x.prebytokKw });
        const p = await this.ulozenyPlanM2(
            plant,
            {
                at,
                d,
                s: stavPrePlan(o.s, o.plny, o.krokWh, o.cidlo && !x.v.nahriata),
                dni: o.dni,
                objemL: o.objemL,
                plny: o.plny,
                prikonW: o.prikonW,
                nast: o.nast,
                terminMin: o.terminMin,
                cidloMlci: x.sTeplomerom && x.t === null,
                hranica: x.v.hranica,
                nahriata: x.v.nahriata,
            },
            vs,
        );
        const q0 = (p.d === p.plan.d ? 0 : STVRTI) + qDnes;
        return { vs, p, plan: p.plan, q0, qDnes, d };
    }

    /**
     * Stabilný plán a overenie slnka (docs/navrhy/bojler-overenie-slnka.html): úsek plánu začne, až keď je štvrťhodina v pláne
     * aspoň BOJLER_M2.stabilMin minút a neprešla jej polovica (`bps:`, ohrev, ktorý plán začal, pokračuje bez toho), a slnečná
     * štvrťhodina bez skutočného prebytku nezapne (`bezSlnka` - Worker ju potom vylúči v `bsl:`).
     * @param {string} plant
     * @param {{ at: number, plan: PlanM2, q0: number, x: Parameters<UcetHuawei['riadenieM2']>[1],
     *   historia: import('../../shared/bojler-m2.js').ZaznamM2[], vstupy: import('../../shared/bojler-termin.js').Vstupy | null,
     *   qDnes: number, prikonW: number, d: string }} o
     */
    async stabilitaM2(plant, o) {
        const eq0 = Math.floor(o.at / (BOJLER_TERMIN.stvrtMin * MIN));
        const stara = stabilitaZ(await this.storage.get(`bps:${plant}`));
        const stab = stabilitaPlanu(stara, o.plan.stvrte, o.q0, eq0, o.at);
        const bezi = behPlanu(o.x, o.historia);
        const zacat = bezi || startPlanu(stab, eq0, o.at);
        const vPlane = o.plan.stvrte.includes(o.q0);
        const bezSlnka = vPlane && zacat && slnecna(o.vstupy, o.qDnes, o.prikonW) && !jeSlnko(o.x.prebytokKw, o.prikonW, bezi);
        return { zacat, bezSlnka, zapis: JSON.stringify(stab) !== JSON.stringify(stara) ? { [`bps:${plant}`]: stab } : {} };
    }

    /**
     * História rozhodnutí (`bdg:`, docs/navrhy/bojler-historia.html) a jeden riadok do Workers Logs pri každom hlásení zásuvky -
     * na vyšetrenie, prečo bojler hrial či nie (logy sa držia 3 dni, história v objekte BOJLER_M2.historiaH hodín). Riadok nesie aj
     * nastavenie z Nastavenia (`nast`: režim, „Istota do“, najnižšia teplota, „Pri slnku najviac“, objem) - 9. 12. 2026 sa bez neho
     * nedalo z logu povedať, prečo bojler pod 45 °C nehrial (najnižšia bola nastavená na 40 °C) - a čakaný prebytok štvrťhodiny
     * teraz z predpovede (`cakanyKw`) a po oprave (`opravenyKw`): bez nich sa nedalo povedať, prečo sa oprava naučila či nie (11. 12.).
     * @param {string} plant @param {import('../../shared/bojler-m2.js').ZaznamM2[]} stara história z úložiska
     * @param {{ at: number, s: StavM2, plny: number, r: ReturnType<typeof rozhodniM2>, q0: number, plan: PlanM2,
     *   x: Parameters<UcetHuawei['riadenieM2']>[1], oprava: { k: number, bez: number[], cakanyKw: number | null, opravenyKw: number | null },
     *   nast: ReturnType<typeof nastavenieM2Z> & { terminMin: number, objemL: number } }} o
     */
    historiaM2(plant, stara, { at, s, plny, r, q0, plan, x, oprava, nast }) {
        const { t } = x;
        const pct = plny > 0 ? Math.round((100 * s.E) / plny) : 0;
        console.log(
            JSON.stringify({
                bojler: { E: Math.round(s.E), plny: Math.round(plny), pct, t, zapni: r.zapni, dovod: r.dovod, slnkom: r.slnkom, q: q0 },
                vstup: {
                    rele: x.rele,
                    w: x.w,
                    prebytokKw: x.prebytokKw,
                    nahriata: x.v.nahriata,
                    hranica: x.v.hranica,
                    ...(x.meranie ? { sietKw: x.meranie.sietKw, vyrobaKw: x.meranie.vyrobaKw, meranieAt: x.meranie.at } : {}),
                },
                plan: planDoLogu(plan.stvrte, plan.poziadavky, q0),
                model: { ts: s.ts, tt: s.tt, k: s.k, drobne: Math.round(s.drobne), kotva: s.kotva?.at ?? null, odbery: s.odbery.length },
                oprava: { k: Math.round(oprava.k * 100) / 100, bez: oprava.bez, cakanyKw: oprava.cakanyKw, opravenyKw: oprava.opravenyKw },
                nast: { rezim: nast.rezim, termin: nast.terminMin, najnizsiaC: nast.najnizsiaC, slnkoC: nast.slnkoC, objemL: nast.objemL },
            }),
        );
        const nova = pridajZaznam(stara, [Math.floor(at / 60000), pct, t === null ? null : Math.round(t * 10), r.zapni ? 1 : 0, r.dovod]);
        return nova === stara ? {} : { [`bdg:${plant}`]: nova };
    }

    /**
     * Príkon bojlera pri ohreve z úsekov ohrevu (`bk:`, krokRychlosti) - z neho je energia štvrťhodiny plánu.
     * @param {string} plant @param {Parameters<UcetHuawei['riadenieM2']>[1]} x
     */
    async prikonM2(plant, x) {
        const stare = /** @type {import('../../shared/bojler-termin.js').Rychlosti | undefined} */ (await this.storage.get(`bk:${plant}`));
        const at = x.now.getTime();
        const r = krokRychlosti(stare ?? RYCHLOSTI_ZACIATOK, { hreje: x.rele && x.w >= BOJLER.hotovoW, t: x.t, w: x.w, at });
        return { prikonW: prikonBojlera(r), zapis: JSON.stringify(r) !== JSON.stringify(stare ?? null) ? { [`bk:${plant}`]: r } : {} };
    }

    /**
     * Krok modelu M2 pri hlásení zásuvky: stav `bm:` a denné záznamy `bmd:` - prvý raz z dát, ktoré objekt už má (zaciatokM2).
     * @param {string} plant @param {Parameters<UcetHuawei['riadenieM2']>[1]} x @param {number} objemL
     */
    async modelM2(plant, x, objemL) {
        const at = x.now.getTime();
        const ulozenyS = stavM2Z(await this.storage.get(`bm:${plant}`));
        const ulozeneDni = dniM2Z(await this.storage.get(`bmd:${plant}`));
        const zac = ulozenyS ? null : await this.zaciatokM2(plant, objemL, x.v.hranica, at);
        const h = { at, eWh: x.eWh, w: x.w, rele: x.rele, t: x.t };
        const n = { objemL, hranica: x.v.hranica, tz: NB.pasmo };
        const { s, dni } = krokM2(zac?.s ?? /** @type {StavM2} */ (ulozenyS), zac?.dni ?? ulozeneDni, h, n);
        const noveDni = zac !== null || JSON.stringify(dni) !== JSON.stringify(ulozeneDni);
        return { s, dni, zapis: { [`bm:${plant}`]: s, ...(noveDni ? { [`bmd:${plant}`]: dni } : {}) } };
    }

    /**
     * Plán M2 (`bmp:`): uložený, kým sa nezmenia vstupy (deň, hodina, kotva, odbery, nastavenie, vstupy dňa `bq:` od telefónu,
     * či je voda nahriata), inak nový - bezplatný Worker má 10 ms procesora, plán každú minútu by ich minul.
     * @param {string} plant
     * @param {{ at: number, d: string, s: StavM2, dni: import('../../shared/bojler-m2.js').DenM2[], objemL: number, plny: number,
     *   prikonW: number, nast: ReturnType<typeof nastavenieM2Z>, terminMin: number, cidloMlci: boolean, hranica: number | null,
     *   nahriata: boolean }} o
     * @param {{ surove: import('../../shared/bojler-termin.js').Vstupy | null, vstupy: import('../../shared/bojler-termin.js').Vstupy | null,
     *   vt: number[] | null, oprava: string }} vs vstupy dňa od telefónu (`surove`) a opravené tým, čo slnko robí naozaj (opravaM2)
     */
    async ulozenyPlanM2(plant, o, vs) {
        const kluc = klucPlanu({ ...o, oprava: vs.oprava }, vs.surove, vs.vt);
        const stary = /** @type {PlanM2 | undefined} */ (await this.storage.get(`bmp:${plant}`));
        if (stary?.kluc === kluc) return { d: o.d, plan: stary, vt: vs.vt, zapis: {} };
        const plan = novyPlanM2({ ...o, kluc, vstupy: vs.vstupy, vt: vs.vt });
        return { d: o.d, plan, vt: vs.vt, zapis: { [`bmp:${plant}`]: plan } };
    }

    /**
     * Vstupy dňa pre plán M2 opravené tým, čo slnko robí naozaj (docs/navrhy/bojler-overenie-slnka.html): pomer skutočného
     * a čakaného prebytku (`bkr:`, ucOpravu) a štvrťhodiny dneška, v ktorých slnko neprišlo (`bsl:`). Drahá sieť `vt` platí aj
     * zo staršieho dňa - rozvrh pásiem tarify je deň čo deň rovnaký.
     * @param {string} plant @param {{ at: number, d: string, qDnes: number, meranieAt: number, prebytokKw: number | null }} o
     */
    async vstupyM2(plant, o) {
        const bq = vstupyZ(await this.storage.get(`bq:${plant}`));
        const surove = bq?.d === o.d ? bq : null;
        const stara = opravaZ(await this.storage.get(`bkr:${plant}`));
        const oprava = ucOpravu(stara, {
            at: o.at,
            meranieAt: o.meranieAt,
            prebytokKw: o.prebytokKw,
            cakanyKw: surove?.free[o.qDnes] ?? null,
        });
        const k = nasobokTeraz(oprava, o.at);
        const bez = bezSlnkaZ(await this.storage.get(`bsl:${plant}`), o.d);
        const krok = BOJLER_M2.korekciaKrok;
        const vstupy = opraveneVstupy(surove, k, o.qDnes, bez);
        const kw = (/** @type {{ free: number[] } | null} */ v) =>
            typeof v?.free[o.qDnes] === 'number' ? Math.round(v.free[o.qDnes] * 100) / 100 : null;
        return {
            surove,
            vstupy,
            // Do logu (historiaM2): čakaný prebytok štvrťhodiny teraz z predpovede a po oprave.
            cakanyKw: kw(surove),
            opravenyKw: kw(vstupy),
            vt: bq?.vt ?? null,
            // Kľúč plánu: násobok zaokrúhlený, aby sa plán neprepočítal každú minútu (bezplatný Worker má 10 ms procesora).
            oprava: `${Math.round(k / krok) * krok}|${bez.join(',')}`,
            k,
            bez,
            zapis: oprava && oprava !== stara ? { [`bkr:${plant}`]: oprava } : {},
        };
    }

    /**
     * Prvotné učenie M2 z dát, ktoré objekt už má (docs/navrhy/bojler-m2.html, časť 4): teploty `bt:` a energia po dňoch `bdn:`.
     * @param {string} plant @param {number} objemL @param {number | null} hranica @param {number} now
     */
    async zaciatokM2(plant, objemL, hranica, now) {
        const bt = /** @type {Array<[number, number]> | undefined} */ (await this.storage.get(`bt:${plant}`)) ?? [];
        const bdn = /** @type {Array<{ d: string, wh: number }> | undefined} */ (await this.storage.get(`bdn:${plant}`)) ?? [];
        return zaciatokM2({ bt, bdn, objemL, hranica, tz: NB.pasmo, now });
    }

    /**
     * Oznámenie M2 raz za deň (`bmo:`): pri „Istote“, keď plný bojler do termínu už nestihne ani pri ohreve hneď, pri „Len
     * učení“, keď tak nestihne najbližší dnešný odber. V ručnom režime nič.
     * @param {string} plant
     * @param {{ d: string, s: StavM2, plan: PlanM2, q0: number, plny: number, krokWh: number, nast: ReturnType<typeof nastavenieM2Z>,
     *   rucne: boolean, termin: import('../../shared/bojler.js').TerminInfo, t: number | null }} o
     * @returns {Promise<{ oznam: import('../../shared/messages-oznamenia.js').TerminOznam | null, zapis: Record<string, unknown> }>}
     */
    async oznamM2(plant, o) {
        const druh = o.nast.rezim === 'istota' ? 'termin' : 'odber';
        const r = o.plan.poziadavky.find((p) => p.q > o.q0 && p.q < STVRTI && p.druh === druh);
        if (o.rucne || !r || o.s.E + (r.q - o.q0) * o.krokWh >= Math.min(r.wh, o.plny - o.krokWh)) return { oznam: null, zapis: {} };
        const bylo = /** @type {{ d: string } | undefined} */ (await this.storage.get(`bmo:${plant}`));
        if (bylo?.d === o.d) return { oznam: null, zapis: {} };
        const info = { ...o.termin, min: (r.q % STVRTI) * BOJLER_TERMIN.stvrtMin };
        return { oznam: { druh: r.druh === 'termin' ? 'nestihne' : 'odber', info, t: o.t }, zapis: { [`bmo:${plant}`]: { d: o.d } } };
    }

    /**
     * Oznámenie o termíne (N2, P1) telefónom, ktoré si ho zapli (`bto:`): nestihne, nestihla, alebo zásuvka v termíne mlčí.
     * @param {string} plant @param {import('../../shared/messages-oznamenia.js').TerminOznam} o @param {Date} now
     */
    async oznamTermin(plant, o, now) {
        const kluc = `bto:${plant}`;
        const odbery = /** @type {OdberBojlera[]} */ ((await this.storage.get(kluc)) ?? []);
        await this.posliVsetkym(kluc, odbery, odbery, { ...terminText(o, NB.pasmo), tag: OZNAMENIA.bojler }, now);
    }

    /**
     * Budík v čase termínu + BOJLER.tichoMin (alarm objektu, `ta`): keď zásuvka v termíne mlčí, oznámenie o termíne nik iný
     * nepošle (terminAlarm). Nastaví sa raz za deň, kým termín nenastal a voda nie je nahriata.
     * @param {string} plant @param {import('../../shared/bojler.js').TerminInfo} info @param {Date} now
     */
    async budikTerminu(plant, info, now) {
        const nowMin = localMinutes(now, NB.pasmo);
        const setAlarm = this.alarmy.setAlarm;
        if (info.hotova || nowMin >= info.min || typeof setAlarm !== 'function') return;
        const at = (Math.floor(now.getTime() / 60000) + info.min - nowMin + BOJLER.tichoMin) * 60000;
        const ta = /** @type {{ plant: string, at: number } | undefined} */ (await this.storage.get('ta'));
        if (ta?.at === at && ta.plant === plant) return;
        await setAlarm.call(this.alarmy, at);
        await this.storage.put('ta', { plant, at });
    }

    /** Alarm objektu (budikTerminu). */
    async alarm() {
        const ta = /** @type {{ plant: string } | undefined} */ (await this.storage.get('ta'));
        if (ta) await this.terminAlarm(ta.plant, new Date());
    }

    /**
     * Termín nastal a zásuvka mlčí dlhšie než BOJLER.tichoMin (bez spojenia bojler nehreje): oznámi to, keď voda nebola
     * nahriata a dnes ešte nič neodišlo. Keď sa zásuvka ozýva, rozhodla pri hlásení sama.
     * @param {string} plant @param {Date} now
     */
    async terminAlarm(plant, now) {
        const b = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        if (!b?.termin || b.rucne || b.termin.hotova || bojlerStav(b, now.getTime()) !== 'mlci') return;
        const d = localDateKey(now, NB.pasmo);
        const dn = /** @type {import('../../shared/bojler-termin.js').DenTerminu | undefined} */ (await this.storage.get(`tm:${plant}`));
        if (dn?.d === d && (dn.hotovo || dn.oznam)) return;
        await this.storage.put(`tm:${plant}`, { d, nasilu: false, hotovo: true, oznam: true });
        await this.oznamTermin(plant, { druh: 'ticho', info: b.termin, t: b.voda?.t ?? null, kontaktAt: b.kontaktAt }, now);
    }

    /**
     * Termín a objem bojlera z Nastavenia (docs/navrhy/bojler-termin.html), režim, „Pri slnku najviac“ a najnižšia teplota
     * ohrevu M2 (`bn:`, chýbajú od staršej appky - ostávajú): uloží ich a vráti stav bojlera s nimi.
     * @param {{ pristup: Record<string, unknown>, termin: number, objem: number | null, rezim?: unknown, slnkoC?: unknown,
     *   najnizsiaC?: unknown }} req @param {Date} now
     */
    async nastavTermin(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const nast = nastavenieM2Z({
            ...nastavenieM2Z(await this.storage.get(`bn:${plant}`)),
            ...vyber(req, ['rezim', 'slnkoC', 'najnizsiaC']),
        });
        await this.storage.put({
            [`bc:${plant}`]: req.termin,
            [`bv:${plant}`]: req.objem,
            [`bn:${plant}`]: nast,
            ...(stary?.termin
                ? {
                      [`b:${plant}`]: {
                          ...stary,
                          termin: { ...stary.termin, min: req.termin, objem: req.objem },
                          ...(stary.m2 ? { m2: { ...stary.m2, rezim: nast.rezim, slnkoC: nast.slnkoC, najnizsiaC: nast.najnizsiaC } } : {}),
                      },
                  }
                : {}),
        });
        return { bojler: await this.sTeplotami(plant, now) };
    }

    /**
     * Vstupy dňa od telefónu (D2): čakaný prebytok bez bojlera a cena siete po štvrťhodinách. Starší deň uložený neprepíše.
     * @param {{ pristup: Record<string, unknown>, vstupy: import('../../shared/bojler-termin.js').Vstupy }} req
     */
    async planBojlera(req) {
        const kluc = `bq:${String(req.pristup.plant ?? '')}`;
        const stare = vstupyZ(await this.storage.get(kluc));
        if (!stare || stare.d <= req.vstupy.d) await this.storage.put(kluc, req.vstupy);
        return { ok: true };
    }

    /**
     * Oznámenie o termíne od appky (P1): odber telefónu pridá (`on`) či odoberie, najviac PUSH_TEXT.maxOdberov na elektráreň.
     * @param {{ pristup: Record<string, unknown>, endpoint: string, keys: OdberBojlera['keys'] | null, on: boolean }} req
     */
    async terminOznam(req) {
        const kluc = `bto:${String(req.pristup.plant ?? '')}`;
        const stare = /** @type {OdberBojlera[]} */ ((await this.storage.get(kluc)) ?? []).filter((o) => o.e !== req.endpoint);
        const odbery = req.on && req.keys ? [...stare, { e: req.endpoint, keys: req.keys }].slice(-PUSH_TEXT.maxOdberov) : stare;
        await this.storage.put(kluc, odbery);
        return { ok: true };
    }

    /**
     * Dodávka do siete, výroba a čas merania pre rozhodnutie bojlera: z nového merania, keď nevyjde, z posledného (bez neho null a 0).
     * @param {Record<string, unknown>} pristup @param {string} plant @param {Date} now
     */
    async meranieBojlera(pristup, plant, now) {
        const pv = await this.meraj(pristup, now).then(
            (r) => r.pv,
            async () => /** @type {{ pv: PvData } | undefined} */ (await this.storage.get(`m:${plant}`))?.pv ?? null,
        );
        return {
            sietKw: typeof pv?.sietKw === 'number' ? pv.sietKw : null,
            vyrobaKw: typeof pv?.realTimePowerKw === 'number' ? pv.realTimePowerKw : null,
            meranieAt: pv?.measuredAt ? Date.parse(pv.measuredAt) : 0,
        };
    }

    /**
     * Smie toto zariadenie riadiť bojler (zariadenieBojlera)? Prvé s meraním a ID si pripne (`bd:`).
     * @param {string} plant @param {{ id?: unknown, w: unknown }} req @param {Date} now
     */
    async prijmiZariadenie(plant, req, now) {
        const pripnute = /** @type {string | undefined} */ (await this.storage.get(`bd:${plant}`)) ?? null;
        const predtym = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const z = zariadenieBojlera(pripnute, predtym?.kontaktAt ?? null, { id: req.id, w: req.w }, now.getTime());
        if (z.pripni) await this.storage.put(`bd:${plant}`, z.pripni);
        return z.prijmi;
    }

    /**
     * Teplota vody z hlásenia zásuvky (docs/navrhy/bojler-teplota.html): posledná (bez novej ostáva stará), čo zapísať
     * do bodov `bt:`, hranica (`bh:`) a či ju voda dosiahla (shared/bojler-voda.js, strazVodu - to isté ako v zásuvke).
     * @param {string} plant @param {unknown} raw @param {BojlerInfo | undefined} stary @param {Date} now
     */
    async voda(plant, raw, stary, now) {
        const t = teplotaZ(raw);
        const body =
            /** @type {import('../../shared/bojler-voda.js').BodyVody | undefined} */ (await this.storage.get(`bt:${plant}`)) ?? [];
        const nove = pridajTeplotu(body, t, now.getTime());
        const hranica = hranicaZ(await this.storage.get(`bh:${plant}`));
        return {
            voda: t === null ? (stary?.voda ?? null) : { t, at: now.getTime() },
            hranica,
            nahriata: strazVodu(stary?.nahriata === true, t, hranica),
            zapis: nove === body ? {} : { [`bt:${plant}`]: nove },
        };
    }

    /**
     * Hranica teploty od appky (docs/navrhy/bojler-hranica.html): uloží ju (null - bez hranice) a vráti stav bojlera
     * s ňou. Zásuvka ju dostane pri ďalšom hlásení.
     * @param {{ pristup: Record<string, unknown>, hranica: unknown }} req @param {Date} now
     */
    async hranica(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const hranica = hranicaZ(req.hranica);
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        await this.storage.put({ [`bh:${plant}`]: hranica, ...(stary ? { [`b:${plant}`]: { ...stary, hranica } } : {}) });
        return { bojler: await this.sTeplotami(plant, now) };
    }

    /**
     * Oznámenia bojlera od appky: odber telefónu pridá (`on`) či odoberie. Najviac PUSH_TEXT.maxOdberov na elektráreň,
     * najstarší ide preč.
     * @param {{ pristup: Record<string, unknown>, endpoint: string, keys: OdberBojlera['keys'] | null, on: boolean }} req
     */
    async oznam(req) {
        const plant = String(req.pristup.plant ?? '');
        const stare = /** @type {OdberBojlera[]} */ ((await this.storage.get(`bo:${plant}`)) ?? []).filter((o) => o.e !== req.endpoint);
        const odbery = req.on && req.keys ? [...stare, { e: req.endpoint, keys: req.keys }].slice(-PUSH_TEXT.maxOdberov) : stare;
        await this.storage.put(`bo:${plant}`, odbery);
        return { ok: true };
    }

    /**
     * Push s textom o zmene ohrevu všetkým odberom elektrárne. Odber, ktorý push služba už nepozná (404, 410), zmaže.
     * `bezZvonenia`: predošlú správu bojlera v lište prepíše potichu (sw.js); oznámenie o termíne (oznamTermin) zazvoní vždy.
     * @param {string} plant @param {{ title: string, body: string }} text @param {Date} now
     */
    async oznamZmenu(plant, text, now) {
        const odbery = /** @type {OdberBojlera[]} */ ((await this.storage.get(`bo:${plant}`)) ?? []);
        await this.posliVsetkym(`bo:${plant}`, odbery, odbery, { ...text, tag: OZNAMENIA.bojler, bezZvonenia: true }, now);
    }

    /**
     * Stav bojlera pre appku: posledné hlásenie zásuvky (null, keď sa ešte neozvala), bez merania - na Huawei nejde nič.
     * @param {{ pristup: Record<string, unknown> }} req @param {Date} now
     */
    async stav(req, now) {
        return { bojler: await this.sTeplotami(String(req.pristup.plant ?? ''), now) };
    }

    /**
     * Stav bojlera pre telefón: posledné hlásenie zásuvky, dnešné body teploty vody a história rozhodnutí (null, keď sa ešte
     * neozvala).
     * @param {string} plant @param {Date} now @returns {Promise<BojlerInfo | null>}
     */
    async sTeplotami(plant, now) {
        const bojler = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        if (!bojler) return null;
        const body = /** @type {import('../../shared/bojler-voda.js').BodyVody | undefined} */ (await this.storage.get(`bt:${plant}`));
        const dni = await this.dniBojlera(plant);
        // História rozhodnutí za 48 h pre časť Prečo v paneli (docs/navrhy/bojler-historia.html, H1).
        const historia = historiaM2Z(await this.storage.get(`bdg:${plant}`));
        return {
            ...bojler,
            dni,
            ...(body?.length ? { teploty: teplotyDna(body, now, NB.pasmo) } : {}),
            ...(historia.length ? { historia } : {}),
        };
    }

    /**
     * Hlásenie zásuvky so spotrebičom (docs/navrhy/pracka-zasuvka.html): krok rozoznania behu (shared/zasuvka.js), zápis
     * behu do spoločných behov (`bz:`) a push o konci telefónom, ktoré ho chcú (`zo:`). Spotrebič meria jedna zásuvka -
     * hlásenie inej, kým sa prvá ozýva, sa odmietne (`odmietnute`). Zlé hlásenie -> `ok: false`.
     * @param {{ pristup: Record<string, unknown>, vec: unknown, id: unknown, w: unknown, e: unknown }} req @param {Date} now
     */
    async spotrebic(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const h = hlasenieZ(req, now.getTime());
        if (!h || !vecZasuvky(req.vec)) return { ok: false };
        const vec = req.vec;
        const kluc = `zs:${plant}`;
        const zasuvky = /** @type {Record<string, import('../../shared/zasuvka.js').StavZasuvky>} */ ((await this.storage.get(kluc)) ?? {});
        if (!prijmiZasuvku(zasuvky[vec] ?? null, h)) return { odmietnute: true };
        const r = krokZasuvky(vec, zasuvky[vec] ?? null, h, NB.pasmo, await this.slnkoSpotrebica(plant, `z:${vec}`, now));
        /** @type {Record<string, unknown>} */ const zapis = { [kluc]: { ...zasuvky, [vec]: r.stav } };
        const priebeh = await this.priebehZasuvky(plant, vec, h, r);
        await this.storage.put({ ...zapis, ...(await this.behZasuvky(plant, vec, r, now)), ...priebeh });
        if (r.skoncil) await this.oznamKoniec(plant, vec, r.stav, now);
        return { ok: true };
    }

    /**
     * DOČASNÉ (3. 12. 2026, na overenie pauzy pri konci behu, docs/to do later.md): riadok `zasuvka` do Workers Logs pri
     * každom hlásení a priebeh príkonu behu po minútach. Priebeh sa zbiera v objekte (`zpb:`) od prvého hlásenia nad prahom
     * do uzavretia behu a potom ide do KV `ODBERY` pod `zp:<spotrebič>:<začiatok>` na 21 dní (logy sa držia len 3 dni).
     * Po vyhodnotení zmazať aj s kľúčmi `zp:`.
     * @param {string} plant @param {string} vec @param {import('../../shared/zasuvka.js').Hlasenie} h
     * @param {import('../../shared/zasuvka.js').KrokZasuvky} r @returns {Promise<Record<string, unknown>>}
     */
    async priebehZasuvky(plant, vec, h, r) {
        const beh = r.stav.beh;
        const falosny = r.falosny ?? null;
        logZasuvky(vec, h, r);
        const kluc = `zpb:${plant}:${vec}`;
        const stary = /** @type {{ od: number, b: number[][] } | undefined} */ (await this.storage.get(kluc));
        const zbiera = !!stary || h.w >= ZASUVKA.zapW;
        if (!zbiera) return {};
        const p = stary ?? { od: h.at, b: [] };
        const b = [...p.b, [Math.round((h.at - p.od) / 60000), Math.round(h.w * 10) / 10]].slice(-600);
        if (r.skoncil || r.zrus || falosny) {
            const od = new Date(p.od).toISOString();
            const hodnota = { vec, od, skoncil: r.skoncil, zrus: r.zrus, falosny, b };
            await this.env.ODBERY?.put(`zp:${vec}:${od}`, JSON.stringify(hodnota), { expirationTtl: 21 * 24 * 3600 });
            return { [kluc]: null };
        }
        // Hlásenia nad prahom, ktoré beh nezačali (jedno samé), sa zahodia.
        if (!beh && !r.stav.nad) return { [kluc]: null };
        return { [kluc]: { od: p.od, b } };
    }

    /**
     * Beh zo zásuvky do spoločných behov (`bz:`): bežiaci či skončený nahradí ten s rovnakým začiatkom, príliš krátky
     * zmaže. Zmena staršieho dňa zahodí model učenia. Vráti, čo zapísať.
     * @param {string} plant @param {string} vec @param {import('../../shared/zasuvka.js').KrokZasuvky} r @param {Date} now
     * @returns {Promise<Record<string, unknown>>}
     */
    async behZasuvky(plant, vec, r, now) {
        const beh = r.zapis ?? r.zrus;
        if (!beh) return {};
        const stare = parseBezi(await this.storage.get(`bz:${plant}`));
        const behy = [...behyVeci(stare, vec, beh.d).filter((b) => b.m !== beh.m), ...(r.zapis ? [r.zapis] : [])];
        const today = localDateKey(now, NB.pasmo);
        return {
            [`bz:${plant}`]: zapisZmeny(stare, [{ id: vec, d: beh.d, behy }], today),
            ...(beh.d < today ? { [`um:${plant}`]: null } : {}),
        };
    }

    /**
     * Push o konci behu zo zásuvky všetkým telefónom, ktoré si ho zapli (`zo:`). Text ako pri konci programu z „Už beží“,
     * so značkou `koniec-<spotrebič>` (ťuknutie oživí jeho dlaždicu).
     * @param {string} plant @param {string} vec @param {import('../../shared/zasuvka.js').StavZasuvky} stav @param {Date} now
     */
    async oznamKoniec(plant, vec, stav, now) {
        const kluc = `zo:${plant}`;
        const odbery = /** @type {OdberBojlera[]} */ ((await this.storage.get(kluc)) ?? []);
        const name = MOZEM_ITEMS.find((i) => i.id === vec)?.device ?? vec;
        await this.posliVsetkym(
            kluc,
            odbery,
            odbery,
            { ...koniecText({ id: vec, name, caka: null, behy: behyOznamenia(stav) }), tag: `koniec-${vec}` },
            now,
        );
    }

    /**
     * Oznámenia o konci behu zo zásuvky od appky: odber telefónu pridá (`on`) či odoberie. Najviac PUSH_TEXT.maxOdberov
     * na elektráreň, najstarší ide preč.
     * @param {{ pristup: Record<string, unknown>, endpoint: string, keys: OdberBojlera['keys'] | null, on: boolean }} req
     */
    async spotrebicOznam(req) {
        const kluc = `zo:${String(req.pristup.plant ?? '')}`;
        const stare = /** @type {OdberBojlera[]} */ ((await this.storage.get(kluc)) ?? []).filter((o) => o.e !== req.endpoint);
        const odbery = req.on && req.keys ? [...stare, { e: req.endpoint, keys: req.keys }].slice(-PUSH_TEXT.maxOdberov) : stare;
        await this.storage.put(kluc, odbery);
        return { ok: true };
    }

    /**
     * Vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html): zoznam (`zl:`) a stav každej (`zv:<elektráreň>:<kľúč>`).
     * @param {string} plant
     * @returns {Promise<{ zoznam: import('../../shared/zasuvky.js').Zasuvka[],
     *   stavy: Record<string, import('../../shared/zasuvky.js').StavZasuvky | undefined> }>}
     */
    async vlastneZasuvky(plant) {
        const zoznam = /** @type {import('../../shared/zasuvky.js').Zasuvka[] | undefined} */ (await this.storage.get(`zl:${plant}`)) ?? [];
        const stavy = await Promise.all(zoznam.map((z) => this.storage.get(`zv:${plant}:${z.k}`)));
        return {
            zoznam,
            stavy: Object.fromEntries(
                zoznam.map((z, i) => [z.k, /** @type {import('../../shared/zasuvky.js').StavZasuvky | undefined} */ (stavy[i])]),
            ),
        };
    }

    /**
     * Hlásenie vlastnej zásuvky od skriptu (shared/zasuvky-skript.js): energia do hodín, zo slnka podiel domu z posledného
     * rozdelenia slnka (podielDomu). Jeden zápis na hlásenie. Zlé hlásenie `ok` false, zásuvka, ktorá v zozname nie je
     * (odstránená), `nie`, iné zariadenie, kým sa prvé ozýva, `odmietnute`.
     * @param {{ pristup: Record<string, unknown>, z: unknown, id: unknown, w: unknown, e: unknown }} req @param {Date} now
     */
    async zasuvka(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const h = hlasenieZ(req, now.getTime());
        if (!h || !klucZasuvky(req.z)) return { ok: false };
        const k = req.z;
        const { zoznam } = await this.vlastneZasuvky(plant);
        if (!zoznam.some((z) => z.k === k)) return { nie: true };
        const kluc = `zv:${plant}:${k}`;
        const stary = /** @type {import('../../shared/zasuvky.js').StavZasuvky | undefined} */ (await this.storage.get(kluc));
        if (!prijmiVlastnu(stary, h)) return { odmietnute: true };
        const m = /** @type {{ at: number, sl?: import('../../shared/slnko-spotrebicov.js').RozdelenieSlnka | null } | undefined} */ (
            await this.storage.get(`m:${plant}`)
        );
        await this.storage.put(kluc, zapisHlasenie(stary, h, podielDomu(m, now.getTime()), NB.pasmo));
        return { ok: true };
    }

    /**
     * Vlastné zásuvky pre appku: bez `akcia` len stav všetkých, s ňou najprv zmena zoznamu (pridať, premenovať,
     * odstrániť - odstránená zásuvka stratí aj stav a dni). Nová zásuvka dostane náhodný kľúč. `nevyslo`, keď zmena neprešla
     * (nie `chyba` - tú index.js číta ako chybu zdroja).
     * @param {{ pristup: Record<string, unknown>, akcia?: import('../../shared/zasuvky.js').Akcia }} req @param {Date} now
     */
    async zasuvky(req, now) {
        const plant = String(req.pristup.plant ?? '');
        let { zoznam, stavy } = await this.vlastneZasuvky(plant);
        /** @type {string | null} */ let nevyslo = null;
        if (req.akcia) {
            const r = zmenZoznam(zoznam, req.akcia, { kluc: novyKluc(zoznam), now: now.getTime() });
            nevyslo = r.chyba;
            if (!r.chyba) {
                await this.storage.put(`zl:${plant}`, r.zoznam);
                if (req.akcia.a === 'zmaz') {
                    await this.storage.delete(`zv:${plant}:${req.akcia.k}`);
                    // Model učenia s odstránenou zásuvkou by ju pripočítaval do domu - prepočíta sa.
                    await this.storage.delete(`um:${plant}`);
                    stavy = { ...stavy, [req.akcia.k]: undefined };
                }
                zoznam = r.zoznam;
            }
        }
        return { nevyslo, zasuvky: infoVlastnych(zoznam, stavy, now.getTime(), NB.pasmo) };
    }

    /**
     * Hlásenie klimatizácie od skriptu na Shelly (docs/navrhy/klima-daikin.html): nový stav (`kl:`), bod (`kt:`) a deň
     * pre učenie (`kh:`, dniKlimy, docs/navrhy/ucenie-klima.html) - ten mení vstup staršieho dňa, model učenia sa preto
     * prepočíta (`um:`). `ok` false, keď v hlásení chýba stav či teploty.
     * @param {{ pristup: Record<string, unknown>, odpovede: Record<string, string> }} req @param {Date} now
     */
    async klima(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const stary = /** @type {import('../../shared/klima.js').KlimaInfo | undefined} */ (await this.storage.get(`kl:${plant}`));
        const k = zHlasenia(req.odpovede, stary, now.getTime(), NB.pasmo);
        if (!k) return { ok: false };
        const body = /** @type {import('../../shared/klima.js').BodyKlimy | undefined} */ (await this.storage.get(`kt:${plant}`)) ?? [];
        const nove = pridajBod(body, k, now.getTime());
        const stareDni =
            /** @type {import('../../shared/klima.js').DenKlimy[] | undefined} */ (await this.storage.get(`kh:${plant}`)) ?? [];
        const dni = dniKlimy({ stare: stareDni, k, stary, body: nove }, now.getTime(), NB.pasmo);
        await this.storage.put({
            [`kl:${plant}`]: k,
            ...(nove === body ? {} : { [`kt:${plant}`]: nove }),
            ...(dni === stareDni ? {} : { [`kh:${plant}`]: dni, [`um:${plant}`]: null }),
        });
        return { ok: true };
    }

    /**
     * Hlásenie teplomera vonku od skriptu na Shelly (shared/vonku-skript.js): stav (`vo:`), pri novom meraní bod raz za
     * VONKU.bodMin (`vb:`) a prvé meranie dňa uzavrie predošlé dni (`vd:`). `ok` false, keď je hlásenie zlé.
     * @param {{ pristup: Record<string, unknown>, hlasenie: unknown }} req @param {Date} now
     */
    async vonku(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const h = hlasenieVonkuZ(req.hlasenie, now.getTime());
        if (!h) return { ok: false };
        const stary = /** @type {import('../../shared/vonku.js').StavVonku | undefined} */ (await this.storage.get(`vo:${plant}`));
        const { stav, nove } = krokVonku(stary, h, now.getTime());
        /** @type {Record<string, unknown>} */ const zapis = { [`vo:${plant}`]: stav };
        if (nove) {
            const body =
                /** @type {import('../../shared/vonku.js').BodVonku[] | undefined} */ (await this.storage.get(`vb:${plant}`)) ?? [];
            const novsie = pridajBodVonku(body, stav);
            if (novsie !== body) zapis[`vb:${plant}`] = novsie;
            if (stary?.at && localDateKey(new Date(stary.at), NB.pasmo) !== localDateKey(new Date(stav.at), NB.pasmo)) {
                const dni =
                    /** @type {import('../../shared/vonku.js').DenVonku[] | undefined} */ (await this.storage.get(`vd:${plant}`)) ?? [];
                zapis[`vd:${plant}`] = dniVonku(dni, body, stav.at, NB.pasmo);
            }
        }
        await this.storage.put(zapis);
        return { ok: true };
    }

    /**
     * Teplomer vonku pre appku (infoVonku). Null, kým sa žiadny skript neozval.
     * @param {{ pristup: Record<string, unknown> }} req @param {Date} now
     */
    async vonkuStav(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const s = /** @type {import('../../shared/vonku.js').StavVonku | undefined} */ (await this.storage.get(`vo:${plant}`));
        if (!s) return { vonku: null };
        const body = /** @type {import('../../shared/vonku.js').BodVonku[] | undefined} */ (await this.storage.get(`vb:${plant}`)) ?? [];
        const dni = /** @type {import('../../shared/vonku.js').DenVonku[] | undefined} */ (await this.storage.get(`vd:${plant}`)) ?? [];
        return { vonku: infoVonku(s, { body, dni, veci: await this.veciShelly(plant) }, now.getTime(), NB.pasmo) };
    }

    /**
     * Čo ktoré Shelly domácnosti meria či riadi - názov pre Shelly bez vlastného mena (shared/shelly-mena.js).
     * @param {string} plant
     */
    async veciShelly(plant) {
        const { zoznam, stavy } = await this.vlastneZasuvky(plant);
        return veciShelly({
            bojler: /** @type {string | undefined} */ (await this.storage.get(`bd:${plant}`)),
            auto: stavAutaZ(await this.storage.get(`an:${plant}`)),
            spotrebice: /** @type {Record<string, { id: string }> | undefined} */ (await this.storage.get(`zs:${plant}`)),
            zasuvky: zoznam.map((z) => ({ n: z.n, id: stavy[z.k]?.id })),
        });
    }

    /**
     * Stav klimatizácie pre appku: posledné hlásenie, dnešné body a koľko z dnešných hodín bolo zo slnka (z histórie
     * elektrárne `hd:`, shared/klima.js slnkoKlimy). Null, kým sa skript neozval.
     * @param {{ pristup: Record<string, unknown> }} req @param {Date} now
     */
    async klimaStav(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const k = /** @type {import('../../shared/klima.js').KlimaInfo | undefined} */ (await this.storage.get(`kl:${plant}`));
        if (!k) return { klima: null };
        const body = /** @type {import('../../shared/klima.js').BodyKlimy | undefined} */ (await this.storage.get(`kt:${plant}`)) ?? [];
        const dnes = localDateKey(now, NB.pasmo);
        const hod = k.hod?.d === dnes ? k.hod : null;
        return { klima: { ...k, hod, body: bodyDna(body, now, NB.pasmo), zdroje: hod ? await this.zdrojeKlimy(plant, hod.k, dnes) : [] } };
    }

    /**
     * Koľko z dnešných hodín klimatizácie bolo zo slnka, z dnešného dňa histórie elektrárne (`hd:`).
     * @param {string} plant @param {number[]} hodK @param {string} dnes
     */
    async zdrojeKlimy(plant, hodK, dnes) {
        const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`));
        return slnkoKlimy(
            hodK,
            dni?.find((d) => d.d === dnes),
        );
    }

    /**
     * Režim od appky: ručne (skript relé neprepína) alebo riadi appka. Uloží ho a vráti stav bojlera
     * s novým režimom (null, keď sa zásuvka ešte neozvala).
     * @param {{ pristup: Record<string, unknown>, rucne: unknown }} req @param {Date} now
     */
    async rezim(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const rucne = req.rucne === true;
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const bojler = stary ? { ...stary, rucne } : null;
        await this.storage.put({ [`br:${plant}`]: rucne, ...(bojler ? { [`b:${plant}`]: bojler } : {}) });
        return { bojler: await this.sTeplotami(plant, now) };
    }
}
