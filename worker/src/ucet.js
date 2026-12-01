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
// Nabíjanie auta (docs/navrhy/auto-nabija.html, shared/auto-nabija.js): z každého nového merania stav a behy (`an:`),
// pri začiatku a konci push telefónom, ktoré si to zapli (`ao:`). Appka si stav vezme cez /auto.
// Klimatizácia Daikin (docs/navrhy/klima-daikin.html, shared/klima.js): skript na Shelly hlási cez /klima, objekt drží
// posledný stav (`kl:`) a body za KLIMA.bodyDni dní (`kt:`); appka si stav vezme cez /klima-stav.
// Spotrebiče na zásuvkách Shelly (docs/navrhy/pracka-zasuvka.html, shared/zasuvka.js): skript hlási cez /spotrebic, objekt
// drží stav zásuviek (`zs:`), beh zapíše do spoločných behov (`bz:`) a pri konci pošle push telefónom, ktoré ho chcú
// (`zo:`). Príkon zásuviek sa do spotreby domu nepočíta. Appka dostane stav zásuviek s /bezi.
// Panely dlaždíc karty Teraz (docs/navrhy/teraz-panely-zladenie.html): posledné dni bojlera z histórie (`bdn:`, zapíše sa
// pri konci dňa bojlera) idú appke so stavom bojlera, počty behov spotrebičov za PANEL_DNI dní s /bezi.
//
// Bez `cloudflare:workers` (Node by ho v testoch nenačítal): staršia podoba s `fetch`, ktorú
// Cloudflare podporuje ďalej. Telo dopytu je JSON od Workera, nie od používateľa.

import { BOJLER, BOJLER_TERMIN, MOZEM_ITEMS, OZNAMENIA, PUSH_TEXT } from '../../shared/config.js';
import { autoTiche, krokAuta } from '../../shared/auto-nabija.js';
import {
    bojlerStav,
    prahyZ,
    prebytokBezBojlera,
    rozhodni,
    PAMAT_ZACIATOK,
    zaznamenaj,
    zariadenieBojlera,
    zmenaOhrevu,
} from '../../shared/bojler.js';
import {
    krokRychlosti,
    objemZ,
    potrebaMin,
    prikonBojlera,
    rozhodniTermin,
    RYCHLOSTI_ZACIATOK,
    rychlostOhrevu,
    terminZ,
    vodaNahriata,
    vstupyZ,
} from '../../shared/bojler-termin.js';
import { behyVeci, parseBezi, pocetBehov, zapisZmeny } from '../../shared/bezi.js';
import { dovodTicha, hranicaZ, pridajTeplotu, strazVodu, teplotaZ, teplotyDna, vodaTeraz } from '../../shared/bojler-voda.js';
import { bojlerDni, domBezBojlera, sBojlerom, zapisMeranie, zlucBehy, zlucSnimky } from '../../shared/historia.js';
import { NB } from '../../shared/huawei-nb.js';
import { bodyDna, pridajBod, slnkoKlimy, zHlasenia } from '../../shared/klima.js';
import { localDateKey, localMinutes } from '../../shared/solar.js';
import { naucene, potrebaBojlera, spolocneOd } from '../../shared/ucenie.js';
import { autoZmenaText, bojlerZmenaText, koniecText, terminText } from '../../shared/messages-oznamenia.js';
import { hlasenieZ, infoZasuviek, krokZasuvky, prijmiZasuvku, prikonZasuviekKw, vecZasuvky } from '../../shared/zasuvka.js';
import { posliPush, vapidKlic } from './webpush.js';
import { ZdrojChyba, ZDROJE } from './zdroje.js';

/** @typedef {import('../../shared/kiosk.js').PvData} PvData */
/** @typedef {import('../../shared/bojler.js').BojlerInfo} BojlerInfo */

/** Jednorazová oprava histórie po dvoch zariadeniach (opravaDvochZariadeni): od ktorého dňa zahodiť a kedy beží. */
const OPRAVA = { od: '2026-11-23', do: '2026-12-01' };
/** @typedef {import('../../shared/historia.js').DenHistorie} DenHistorie */
/** Odber telefónu s oznámeniami bojlera. @typedef {{ e: string, keys: { p256dh: string, auth: string } }} OdberBojlera */
/** Odber oznámení o nabíjaní auta: začiatok `z`, koniec `k`. @typedef {OdberBojlera & { z: boolean, k: boolean }} OdberAuta */
/** @typedef {{ get: (k: string) => Promise<unknown>, put: (k: string | Record<string, unknown>, v?: unknown) => Promise<void> }} Uloziste */

// Polia relácie: spoločné pre všetky elektrárne účtu. Heslo sa neukladá nikde.
const RELACIA = ['token', 'cookie', 'tokenAt'];
const BEZ_ULOZENIA = ['heslo', ...RELACIA];

/** @param {Record<string, unknown>} o @param {string[]} kluce */
const vyber = (o, kluce) => Object.fromEntries(Object.entries(o).filter(([k]) => kluce.includes(k)));
/** Číslo od zásuvky, inak 0. @param {unknown} v */
const cislo = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** @param {Record<string, unknown>} o @param {string[]} kluce */
const bez = (o, kluce) => Object.fromEntries(Object.entries(o).filter(([k]) => !kluce.includes(k)));

/**
 * Hrial bojler dnes (záznam dňa `d` má beh)? Len vtedy si termín zapamätá nahriatu vodu (DenTerminu `nahriata`).
 * @param {import('../../shared/bojler.js').Den} den @param {string} d
 */
const hrialDnes = (den, d) => den.den === d && den.behy.length > 0;

/**
 * Je voda pre termín nahriata? Dnes už po ohreve nahriata, alebo na cieli.
 * @param {import('../../shared/bojler-termin.js').DenTerminu} den @param {Parameters<typeof potrebaMin>[0]} voda
 */
const vodaHotova = (den, voda) => den.nahriata === true || potrebaMin(voda) === 0;

/**
 * Termín pre appku (TerminInfo) z rozhodnutia Workera: termín a objem z Nastavenia, rýchlosť ohrevu a plán.
 * @param {{ min: number, objem: number | null, rychlost: ReturnType<typeof rychlostOhrevu>,
 *   r: ReturnType<typeof rozhodniTermin>, hotova: boolean }} o
 * @returns {import('../../shared/bojler.js').TerminInfo}
 */
const terminInfo = ({ min, objem, rychlost, r, hotova }) => ({
    min,
    objem,
    rychlost: rychlost.cZaH,
    zdroj: rychlost.zdroj,
    najneskor: r.najneskor,
    stvrte: r.stvrte,
    od: r.od,
    dohreje: r.dohreje,
    nasilu: r.nasilu,
    nestihla: r.nestihla,
    hotova,
});

/**
 * Meranie, ktoré sa Workeru vráti: meranie a prístup, ktorý si má volajúci zapečatiť (keď sa líši
 * od toho, čo poslal), alebo chyba zdroja.
 * @typedef {{ pv: PvData, pristup?: Record<string, unknown>, bojler?: BojlerInfo | null } | { chyba: { druh: 'udaje' | 'vyrobca', kod: string } }} Odpoved
 */

export class UcetHuawei {
    /** @param {{ storage: Uloziste }} state @param {{ VAPID_JWK?: string }} env @param {typeof fetch} [fetchImpl] */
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
                '/export': () => this.export(req),
                '/oznam': () => this.oznam(req),
                '/historia': () => this.historia(req),
                '/bezi': () => this.behy(req),
                '/ucenie': () => this.ucenie(req, now),
                '/auto': () => this.auto(req),
                '/auto-oznam': () => this.autoOznam(req),
                '/klima': () => this.klima(req, now),
                '/klima-stav': () => this.klimaStav(req, now),
                '/spotrebic': () => this.spotrebic(req, now),
                '/spotrebic-oznam': () => this.spotrebicOznam(req),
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
        const auto = await this.doAuta(plant, res.pv, now);
        /** @type {Record<string, unknown>} */ const zapis = {
            [`m:${plant}`]: { at: now.getTime(), pv: res.pv },
            ...(await this.doHistorie(plant, res.pv, now)),
            [`an:${plant}`]: auto.stav,
        };
        if (res.pristup) {
            zapis[`p:${plant}`] = bez(novy, BEZ_ULOZENIA);
            if (novy.tokenAt !== p.tokenAt) zapis.relacia = vyber(novy, RELACIA);
        }
        await this.storage.put(zapis);
        if (auto.zmena) await this.oznamAuto(plant, auto.zmena, now);
        return { pv: res.pv, pristup: novy };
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
        const r = zapisMeranie({ hodina: hodina ?? null, dni }, { at: now.getTime(), tz: NB.pasmo, vyrobaKw: pv.realTimePowerKw, domKw });
        // Uzavretá hodina staršieho dňa mení vstup modelu učenia - prepočíta sa pri ďalšom /ucenie.
        const minulyDen = r.dni !== dni && hodina && hodina.d !== r.hodina.d;
        return {
            [`hh:${plant}`]: r.hodina,
            ...(r.dni !== dni ? { [`hd:${plant}`]: r.dni } : {}),
            ...(minulyDen ? { [`um:${plant}`]: null } : {}),
        };
    }

    /**
     * Spotreba domu z merania bez bojlera a bez spotrebičov na zásuvkách, ktoré sa ozývajú (posledné hlásenia).
     * @param {string} plant @param {PvData} pv @param {Date} now
     */
    async domKw(plant, pv, now) {
        const bojler = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const zasuvky = /** @type {Record<string, import('../../shared/zasuvka.js').StavZasuvky> | undefined} */ (
            await this.storage.get(`zs:${plant}`)
        );
        return domBezBojlera(pv.realTimePowerKw, pv.sietKw, bojler, now.getTime(), prikonZasuviekKw(zasuvky, now.getTime()));
    }

    /**
     * Nové meranie do stavu nabíjania auta (shared/auto-nabija.js, krokAuta): dom bez bojlera podľa posledného hlásenia
     * zásuvky - ten istý ako v histórii. Vráti nový stav a zmenu na oznámenie.
     * @param {string} plant @param {PvData} pv @param {Date} now
     */
    async doAuta(plant, pv, now) {
        const stav = /** @type {import('../../shared/auto-nabija.js').StavAuta | undefined} */ (await this.storage.get(`an:${plant}`));
        const domKw = await this.domKw(plant, pv, now);
        const sietKw = typeof pv.sietKw === 'number' && Number.isFinite(pv.sietKw) ? pv.sietKw : null;
        return krokAuta(stav ?? null, { at: now.getTime(), domKw, sietKw });
    }

    /**
     * Stav nabíjania auta pre appku: posledné meranie a behy (bez počítadiel rozhodovania). Na Huawei nejde nič.
     * @param {{ pristup: Record<string, unknown> }} req
     */
    async auto(req) {
        const stav = /** @type {import('../../shared/auto-nabija.js').StavAuta | undefined} */ (
            await this.storage.get(`an:${String(req.pristup.plant ?? '')}`)
        );
        return { auto: stav ? { at: stav.at, behy: stav.behy } : null };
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
     * @param {string} plant @param {import('../../shared/auto-nabija.js').ZmenaAuta} zmena @param {Date} now
     */
    async oznamAuto(plant, zmena, now) {
        const kluc = `ao:${plant}`;
        const odbery = /** @type {OdberAuta[]} */ ((await this.storage.get(kluc)) ?? []);
        const komu = odbery.filter((o) => (zmena.zacal ? o.z : o.k));
        const tiche = autoTiche(now.getTime(), NB.pasmo) ? { tiche: true } : {};
        await this.posliVsetkym(kluc, odbery, komu, { ...autoZmenaText(zmena, NB.pasmo), ...tiche, tag: OZNAMENIA.auto }, now);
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
     * @param {{ pristup: Record<string, unknown> }} req
     */
    async historia(req) {
        const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${String(req.pristup.plant ?? '')}`));
        return { dni: dni ?? [] };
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
        const ulozeny = /** @type {{ d: string, model: import('../../shared/ucenie.js').Naucene } | null | undefined} */ (
            await this.storage.get(um)
        );
        let model = ulozeny?.d === today && !v.zmena ? ulozeny.model : null;
        if (!model) {
            const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? [];
            model = naucene({ dni, snimky: v.snimky, behy: v.behy, today, od: v.od });
            v.zapis[um] = { d: today, model };
        }
        if (Object.keys(v.zapis).length) await this.storage.put(v.zapis);
        return { ucenie: model };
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
        await this.opravaDvochZariadeni(plant, now);
        const { sietKw, meranieAt } = await this.meranieBojlera(req.pristup, plant, now);
        const rele = req.rele === true;
        const w = cislo(req.w);
        const prahy = prahyZ(req.prahy);
        const pamat = /** @type {import('../../shared/bojler.js').Pamat | undefined} */ (await this.storage.get(`bp:${plant}`));
        const rucne = (await this.storage.get(`br:${plant}`)) === true;
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        const v = await this.voda(plant, req.t, stary, now);
        const vodaTicho = dovodTicha(req);
        const energiaWh = cislo(req.e);
        const den = zaznamenaj(stary?.den ?? null, { now, tz: NB.pasmo, rele, w, energiaWh, sietKw });
        const tm = await this.terminBojlera(plant, { now, rele, w, rucne, v, den, sietKw });
        const r = rozhodni(pamat ?? PAMAT_ZACIATOK, {
            rele,
            w,
            sietKw,
            meranieAt,
            now: now.getTime(),
            prahy,
            rucne,
            nahriata: v.nahriata,
            nasilu: tm.info.nasilu,
            poTermine: tm.poTermine,
        });
        /** @type {BojlerInfo} */ const info = {
            kontaktAt: now.getTime(),
            rele,
            w,
            prebytokKw: r.prebytokKw,
            prahy,
            den,
            rucne,
            voda: v.voda,
            ...(vodaTicho ? { vodaTicho } : {}),
            hranica: v.hranica,
            nahriata: v.nahriata,
            termin: tm.info,
        };
        await this.storage.put({
            [`bp:${plant}`]: r.pamat,
            [`b:${plant}`]: info,
            ...v.zapis,
            ...tm.zapis,
            ...(await this.koniecDna(plant, stary, den)),
        });
        const zmena = zmenaOhrevu(stary ?? null, info);
        if (zmena) await this.oznamZmenu(plant, bojlerZmenaText(zmena), now);
        if (tm.oznam) await this.oznamTermin(plant, tm.oznam, now);
        await this.budikTerminu(plant, tm.info, now);
        const minC = v.hranica === null ? null : v.hranica - BOJLER.vodaHystC;
        return { zapni: r.zapni, rucne, prebytokKw: r.prebytokKw, tichoMin: BOJLER.tichoMin, maxC: v.hranica, minC };
    }

    /**
     * Termín bojlera (docs/navrhy/bojler-termin.html) pri hlásení zásuvky: úseky ohrevu pre naučenú rýchlosť (`bk:`), termín
     * (`bc:`, inak BOJLER_TERMIN.predvolenyMin) a objem (`bv:`) z Nastavenia, vstupy dňa od telefónu (`bq:`) a deň termínu
     * (`tm:`). S teplomerom ráta z teploty k hranici (bez nej BOJLER_TERMIN.cielC), bez neho z toho, čo dnes chýba z naučenej
     * potreby (zostavaBojlera). Vráti, čo appke ukázať, čo zapísať, aké oznámenie poslať a či termín už bol (`poTermine`:
     * prebytok potom nič nové nezapne, docs/navrhy/bojler-po-termine.html).
     * @param {string} plant
     * @param {{ now: Date, rele: boolean, w: number, rucne: boolean, v: { voda: { t: number, at: number } | null, hranica: number | null,
     *   nahriata: boolean }, den: import('../../shared/bojler.js').Den, sietKw: number | null }} x
     */
    async terminBojlera(plant, x) {
        const d = localDateKey(x.now, NB.pasmo);
        const terminMin = terminZ(await this.storage.get(`bc:${plant}`)) ?? BOJLER_TERMIN.predvolenyMin;
        const hreje = x.rele && x.w >= BOJLER.hotovoW;
        const { voda, rychlosti, stare, rychlost, objem } = await this.vodaTerminu(plant, x, hreje, d);
        const bq = vstupyZ(await this.storage.get(`bq:${plant}`));
        const denT = /** @type {import('../../shared/bojler-termin.js').DenTerminu | undefined} */ (await this.storage.get(`tm:${plant}`));
        const r = rozhodniTermin({
            d,
            nowMin: localMinutes(x.now, NB.pasmo),
            terminMin,
            den: denT ?? null,
            rucne: x.rucne,
            voda,
            vstupy: bq?.d === d ? bq : null,
            prebytokKw: x.sietKw === null ? null : prebytokBezBojlera(x.sietKw, x.rele, x.w),
            hreje,
            hrialDnes: hrialDnes(x.den, d),
        });
        const text = (/** @type {unknown} */ o) => JSON.stringify(o ?? null);
        /** @type {Record<string, unknown>} */ const zapis = {
            ...(text(rychlosti) !== text(stare) ? { [`bk:${plant}`]: rychlosti } : {}),
            ...(text(r.den) !== text(denT) ? { [`tm:${plant}`]: r.den } : {}),
        };
        const info = terminInfo({ min: terminMin, objem, rychlost, r, hotova: vodaHotova(r.den, voda) });
        const poTermine = localMinutes(x.now, NB.pasmo) >= terminMin;
        return { info, zapis, poTermine, oznam: r.oznam ? { druh: r.oznam, info, t: x.v.voda?.t ?? null } : null };
    }

    /**
     * Voda pre termín: úseky ohrevu doplnené o toto hlásenie (`bk:`), rýchlosť ohrevu (z úsekov, z objemu `bv:`, či odhad),
     * cieľ (hranica, bez nej BOJLER_TERMIN.cielC), či je nahriata (vodaNahriata) a bez teplomera, koľko dnes chýba.
     * @param {string} plant @param {Parameters<UcetHuawei['terminBojlera']>[1]} x @param {boolean} hreje @param {string} d
     */
    async vodaTerminu(plant, x, hreje, d) {
        const at = x.now.getTime();
        const objem = objemZ(await this.storage.get(`bv:${plant}`));
        const stare = /** @type {import('../../shared/bojler-termin.js').Rychlosti | undefined} */ (await this.storage.get(`bk:${plant}`));
        const t = vodaTeraz({ voda: x.v.voda }, at)?.t ?? null;
        const rychlosti = krokRychlosti(stare ?? RYCHLOSTI_ZACIATOK, { hreje, t, w: x.w, at });
        const rychlost = rychlostOhrevu(rychlosti, objem);
        const voda = {
            t,
            ciel: x.v.hranica ?? BOJLER_TERMIN.cielC,
            rychlost: rychlost.cZaH,
            nahriata: vodaNahriata({ naHranici: x.v.nahriata, rele: x.rele, hreje, t, hotovoDnes: x.den.hotovo !== null }),
            zostavaWh: t === null ? await this.zostavaBojlera(plant, x.den, d) : 0,
            prikonW: prikonBojlera(rychlosti),
        };
        return { voda, rychlosti, stare, rychlost, objem };
    }

    /**
     * Koľko Wh bojler dnes ešte potrebuje bez teplomera (R3): naučená potreba pri teplote dňa (teplota zo snímky predpovede
     * `hs:`, model `um:`) mínus to, čo dnes už nahrial.
     * @param {string} plant @param {import('../../shared/bojler.js').Den} den @param {string} d
     */
    async zostavaBojlera(plant, den, d) {
        const um = /** @type {{ model: import('../../shared/ucenie.js').Naucene } | null | undefined} */ (
            await this.storage.get(`um:${plant}`)
        );
        const snimky = /** @type {Array<{ d: string, t: number | null }> | undefined} */ (await this.storage.get(`hs:${plant}`)) ?? [];
        const teplota = snimky.find((s) => s.d === d)?.t ?? null;
        return potrebaBojlera(um?.model ?? null, teplota) - den.behy.reduce((sum, b) => sum + b.wh, 0);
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
     * Termín a objem bojlera z Nastavenia (docs/navrhy/bojler-termin.html): uloží ich a vráti stav bojlera s nimi.
     * @param {{ pristup: Record<string, unknown>, termin: number, objem: number | null }} req @param {Date} now
     */
    async nastavTermin(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const stary = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        await this.storage.put({
            [`bc:${plant}`]: req.termin,
            [`bv:${plant}`]: req.objem,
            ...(stary?.termin ? { [`b:${plant}`]: { ...stary, termin: { ...stary.termin, min: req.termin, objem: req.objem } } } : {}),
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
     * Dodávka do siete a čas merania pre rozhodnutie bojlera: z nového merania, keď nevyjde, z posledného (bez neho null a 0).
     * @param {Record<string, unknown>} pristup @param {string} plant @param {Date} now
     */
    async meranieBojlera(pristup, plant, now) {
        const pv = await this.meraj(pristup, now).then(
            (r) => r.pv,
            async () => /** @type {{ pv: PvData } | undefined} */ (await this.storage.get(`m:${plant}`))?.pv ?? null,
        );
        return {
            sietKw: typeof pv?.sietKw === 'number' ? pv.sietKw : null,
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
     * Jednorazová oprava (docs/navrhy/bojler-jedno-zariadenie.html, D): od 23. 11. 2026 hlásil bojler aj Shelly 1 Gen3
     * s teplomerom (bez merania príkonu), čím pokazil záznam dňa bojlera aj spotrebu domu v histórii. Pri prvom hlásení
     * po nasadení zahodí z histórie dni od OPRAVA.od, bežiacu hodinu a dnešný záznam bojlera. Zmazať po OPRAVA.do
     * (docs/to do later.md).
     * @param {string} plant @param {Date} now
     */
    async opravaDvochZariadeni(plant, now) {
        const t = now.getTime();
        if (t < Date.parse(OPRAVA.od) || t >= Date.parse(OPRAVA.do) || (await this.storage.get(`oprava1:${plant}`))) return;
        const dni = /** @type {DenHistorie[] | undefined} */ (await this.storage.get(`hd:${plant}`)) ?? [];
        const b = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        await this.storage.put({
            [`oprava1:${plant}`]: now.getTime(),
            [`hd:${plant}`]: dni.filter((d) => d.d < OPRAVA.od),
            [`hh:${plant}`]: null,
            [`um:${plant}`]: null,
            ...(b ? { [`b:${plant}`]: { ...b, den: null } } : {}),
        });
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
     * @param {string} plant @param {{ title: string, body: string }} text @param {Date} now
     */
    async oznamZmenu(plant, text, now) {
        const odbery = /** @type {OdberBojlera[]} */ ((await this.storage.get(`bo:${plant}`)) ?? []);
        await this.posliVsetkym(`bo:${plant}`, odbery, odbery, { ...text, tag: OZNAMENIA.bojler }, now);
    }

    /**
     * Stav bojlera pre appku: posledné hlásenie zásuvky (null, keď sa ešte neozvala), bez merania - na Huawei nejde nič.
     * @param {{ pristup: Record<string, unknown> }} req @param {Date} now
     */
    async stav(req, now) {
        return { bojler: await this.sTeplotami(String(req.pristup.plant ?? ''), now) };
    }

    /**
     * DOČASNÉ (návrh nového riadenia ohrevu, 1. 12. 2026): všetko, čo objekt drží o bojleri a histórii elektrárne, na
     * overenie modelu. Po overení zmazať aj s cestou /bojler-export vo worker/src/index.js.
     * @param {{ pristup: Record<string, unknown> }} req
     */
    async export(req) {
        const plant = String(req.pristup.plant ?? '');
        const kluce = ['b', 'bt', 'hd', 'bdn', 'bk', 'tm', 'bh', 'bc', 'bv', 'bq', 'br', 'um', 'hs'];
        const hodnoty = await Promise.all(kluce.map((k) => this.storage.get(`${k}:${plant}`)));
        return { export: Object.fromEntries(kluce.map((k, i) => [k, hodnoty[i] ?? null])) };
    }

    /**
     * Stav bojlera pre telefón: posledné hlásenie zásuvky a dnešné body teploty vody (null, keď sa ešte neozvala).
     * @param {string} plant @param {Date} now @returns {Promise<BojlerInfo | null>}
     */
    async sTeplotami(plant, now) {
        const bojler = /** @type {BojlerInfo | undefined} */ (await this.storage.get(`b:${plant}`));
        if (!bojler) return null;
        const body = /** @type {import('../../shared/bojler-voda.js').BodyVody | undefined} */ (await this.storage.get(`bt:${plant}`));
        const dni = await this.dniBojlera(plant);
        return { ...bojler, dni, ...(body?.length ? { teploty: teplotyDna(body, now, NB.pasmo) } : {}) };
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
        const r = krokZasuvky(vec, zasuvky[vec] ?? null, h, NB.pasmo);
        /** @type {Record<string, unknown>} */ const zapis = { [kluc]: { ...zasuvky, [vec]: r.stav } };
        await this.storage.put({ ...zapis, ...(await this.behZasuvky(plant, vec, r, now)) });
        if (r.skoncil) await this.oznamKoniec(plant, vec, now);
        return { ok: true };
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
     * @param {string} plant @param {string} vec @param {Date} now
     */
    async oznamKoniec(plant, vec, now) {
        const kluc = `zo:${plant}`;
        const odbery = /** @type {OdberBojlera[]} */ ((await this.storage.get(kluc)) ?? []);
        const name = MOZEM_ITEMS.find((i) => i.id === vec)?.device ?? vec;
        await this.posliVsetkym(kluc, odbery, odbery, { ...koniecText({ id: vec, name, caka: null }), tag: `koniec-${vec}` }, now);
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
     * Hlásenie klimatizácie od skriptu na Shelly (docs/navrhy/klima-daikin.html): nový stav (`kl:`) a bod (`kt:`).
     * `ok` false, keď v hlásení chýba stav či teploty.
     * @param {{ pristup: Record<string, unknown>, odpovede: Record<string, string> }} req @param {Date} now
     */
    async klima(req, now) {
        const plant = String(req.pristup.plant ?? '');
        const stary = /** @type {import('../../shared/klima.js').KlimaInfo | undefined} */ (await this.storage.get(`kl:${plant}`));
        const k = zHlasenia(req.odpovede, stary, now.getTime(), NB.pasmo);
        if (!k) return { ok: false };
        const body = /** @type {import('../../shared/klima.js').BodyKlimy | undefined} */ (await this.storage.get(`kt:${plant}`)) ?? [];
        const nove = pridajBod(body, k, now.getTime());
        await this.storage.put({ [`kl:${plant}`]: k, ...(nove === body ? {} : { [`kt:${plant}`]: nove }) });
        return { ok: true };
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
