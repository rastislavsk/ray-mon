// Bojler na prebytky (návrh docs/navrhy/bojler-prebytky.html): rozhodnutie, či zásuvka Shelly
// s bojlerom má byť zapnutá, a záznam dňa pre panel „Bojler dnes“. Čisté funkcie - čas, meranie
// aj stav prichádzajú ako parametre. Volá ich Durable Object účtu Huawei (worker/src/ucet.js)
// pri každom dopyte zásuvky; appka z nich číta stav dlaždice.

import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { localDateKey, localMinutes } from './solar.js';
import { DATE_RE, isObj } from './valid.js';
import { DOVODY_M2, historiaM2Z, najnizsiaZ } from './bojler-m2.js';

const MIN = 60 * 1000;

/** @typedef {{ zapKw: number, vypKw: number }} Prahy */

/**
 * Pamäť rozhodovania medzi dopytmi zásuvky. `meranieAt` je čas posledného započítaného merania
 * Huawei (to sa mení raz za 5 minút, zásuvka sa pýta každú minútu), `nad`/`pod` koľko meraní za
 * sebou bol prebytok nad prahom zapnutia / pod prahom vypnutia, `rele` stav relé pri poslednom
 * dopyte a `zmenaAt` kedy sa naposledy zmenil.
 * @typedef {{ meranieAt: number, nad: number, pod: number, rele: boolean, zmenaAt: number }} Pamat
 */

/** @type {Pamat} */
export const PAMAT_ZACIATOK = { meranieAt: 0, nad: 0, pod: 0, rele: false, zmenaAt: 0 };

/** ID zariadenia Shelly, ako ho vráti Shelly.getDeviceInfo() (napr. `shellyplugmg3-8cbfea9a1b2c`). */
const ID_ZARIADENIA = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Smie hlásenie riadiť bojler? Bojler riadi jedno zariadenie (docs/navrhy/bojler-jedno-zariadenie.html, možnosť C):
 * prvé s meraním príkonu, ktoré pošle svoje ID, sa pripne (`pripni`) a hlásenia ostatných sa odmietnu - kým sa
 * pripnuté ozýva (BOJLER.riadenyHod hodín), potom ho smie nahradiť iné. Bez merania príkonu (`w` chýba - napr.
 * Shelly 1 Gen3 s teplomerom) nikdy: elektromer zásuvky je základ záznamu dňa. Hlásenie bez ID (skript spred ID)
 * prejde, len kým nie je nič pripnuté.
 * @param {string | null} pripnute ID pripnutého zariadenia @param {number | null} kontaktAt posledné prijaté hlásenie
 * @param {{ id: unknown, w: unknown }} hlasenie @param {number} now
 * @returns {{ prijmi: boolean, pripni: string | null }}
 */
export function zariadenieBojlera(pripnute, kontaktAt, hlasenie, now) {
    const id = typeof hlasenie.id === 'string' && ID_ZARIADENIA.test(hlasenie.id) ? hlasenie.id : null;
    if (typeof hlasenie.w !== 'number' || !Number.isFinite(hlasenie.w)) return { prijmi: false, pripni: null };
    const ozyvaSa = pripnute !== null && kontaktAt !== null && now - kontaktAt < BOJLER.riadenyHod * 60 * MIN;
    if (ozyvaSa) return { prijmi: id === pripnute, pripni: null };
    if (id === null) return { prijmi: pripnute === null, pripni: null };
    return { prijmi: true, pripni: id === pripnute ? null : id };
}

/**
 * Prahy zo skriptu zásuvky, keď dávajú zmysel (v rozsahu a vypnutie aspoň o BOJLER.medzeraKw nižšie),
 * inak predvolené.
 * @param {unknown} p @returns {Prahy}
 */
export function prahyZ(p) {
    const ok = (/** @type {unknown} */ v) => typeof v === 'number' && v >= BOJLER.minKw && v <= BOJLER.maxKw;
    if (!isObj(p) || !ok(p.zapKw) || !ok(p.vypKw)) return { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw };
    const { zapKw, vypKw } = /** @type {Prahy} */ (p);
    return zapKw - vypKw >= BOJLER.medzeraKw - 1e-9 ? { zapKw, vypKw } : { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw };
}

/**
 * Prebytok bez bojlera v kW: dodávka do siete (záporná = odber) a k nej to, čo práve berie bojler -
 * elektromer meria celý dom, takže zapnutý bojler dodávku sám zníži.
 * @param {number} sietKw @param {boolean} rele @param {number} w príkon zásuvky
 */
export const prebytokBezBojlera = (sietKw, rele, w) => Math.round((sietKw + (rele ? Math.max(0, w) / 1000 : 0)) * 1000) / 1000;

/**
 * Kedy sa naposledy zmenilo, či bojler hreje (`at` - predošlé hlásenie, po jeho odpovedi zásuvka prepla), a jeho príkon
 * pred tým (`w`, W) a prebytok bez bojlera, ktorý vtedy platil (`kw`, od staršieho Workera chýba). Bez zmeny ostáva predošlá;
 * bez predošlého hlásenia nič.
 * @typedef {{ at: number, w: number, kw?: number | null }} ZmenaPrikonu
 */

/**
 * Zmena ohrevu pri hlásení s relé `rele` a príkonom `w` oproti predošlému hláseniu `stary` (ZmenaPrikonu).
 * @param {BojlerInfo | null | undefined} stary @param {boolean} rele @param {number} w @returns {ZmenaPrikonu | undefined}
 */
export function zmenaPrikonu(stary, rele, w) {
    if (!stary) return undefined;
    if (hrejeTo(stary) === hrejeTo({ rele, w })) return stary.zmenaPrikonu;
    return { at: stary.kontaktAt, w: stary.rele ? Math.max(0, stary.w) : 0, kw: stary.prebytokKw };
}

/**
 * Stiahol Worker meranie tak skoro po zmene ohrevu, že ju ešte nemusí mať (BOJLER.zaostavaMin)? `meranieAt` je čas stiahnutia,
 * vek samotného čísla Huawei nepovie.
 * @param {number} meranieAt @param {ZmenaPrikonu | undefined} zmena
 */
export const meranieZaostava = (meranieAt, zmena) =>
    zmena !== undefined && meranieAt > zmena.at && meranieAt < zmena.at + BOJLER.zaostavaMin * 60 * 1000;

/**
 * Prebytok bez bojlera z merania siete v čase `meranieAt`: meranie Huawei je najviac raz za 5 minút, takže po zapnutí bojlera
 * ešte chvíľu platí meranie, v ktorom bojler nehrial - k nemu sa jeho príkon nepripočíta (14. 12. 2026 to o 10:31 dalo
 * prebytok 1,7 kW bez slnka). Meranie spred zmeny (`zmena`, ZmenaPrikonu) berie príkon bojlera spred nej. Meranie tesne po nej
 * (meranieZaostava) sa nepoužije, platí prebytok spred zmeny - 15. 12. 2026 o 15:49 dalo po západe slnka prebytok 0,8 kW.
 * @param {number} sietKw @param {number} meranieAt @param {boolean} rele @param {number} w @param {ZmenaPrikonu | undefined} zmena
 */
export function prebytokPriMerani(sietKw, meranieAt, rele, w, zmena) {
    if (zmena && typeof zmena.kw === 'number' && (meranieAt <= zmena.at || meranieZaostava(meranieAt, zmena))) return zmena.kw;
    return zmena && meranieAt <= zmena.at ? prebytokBezBojlera(sietKw, true, zmena.w) : prebytokBezBojlera(sietKw, rele, w);
}

/**
 * Má byť bojler zapnutý? Nové meranie Huawei (iný `meranieAt` než posledné) sa započíta do `nad`
 * alebo `pod`; zapne sa po BOJLER.potvrdenia meraniach nad `zapKw`, vypne po toľkých pod `vypKw`,
 * najskôr po BOJLER.minChodMin od zapnutia a BOJLER.minPauzaMin od vypnutia. Meranie staršie než
 * BOJLER.tichoMin či bez elektromera vypne. Relé prepnuté ručne sa berie ako zmena. V ručnom režime
 * (`rucne`, prepínač v appke) nechá relé, ako je - počítanie merania beží ďalej, aby sa po návrate
 * k riadeniu nezačínalo od nuly.
 * @param {Pamat} pamat
 * S teplomerom a hranicou (`nahriata`, docs/navrhy/bojler-hranica.html) vypne a nezapne, ani keď prebytok stačí.
 * Kvôli termínu (`nasilu`, docs/navrhy/bojler-termin.html) zapne a nechá zapnutý bez ohľadu na prebytok - nie však nahriatu
 * vodu ani v ručnom režime. Po termíne (`poTermine`, docs/navrhy/bojler-po-termine.html, 29. 11. 2026) už prebytok bojler
 * nezapne až do polnoci, ani keď voda vychladla pod hranicu mínus BOJLER.vodaHystC - len ohrev, ktorý práve beží, dobehne
 * (do nahriatia, vypnutia termostatom či kým prebytok stačí). Nestihnutý termín dohrieva `nasilu`.
 * @param {{ rele: boolean, w: number, sietKw: number | null, meranieAt: number, now: number, prahy: Prahy, rucne?: boolean,
 *   nahriata?: boolean, nasilu?: boolean, poTermine?: boolean }} v
 * @returns {{ zapni: boolean, pamat: Pamat, prebytokKw: number | null }}
 */
export function rozhodni(pamat, v) {
    const zmenaAt = v.rele === pamat.rele ? pamat.zmenaAt : v.now;
    const stare = v.sietKw === null || v.now - v.meranieAt > BOJLER.tichoMin * MIN;
    if (stare) return vysledok(v.rucne ? v.rele : nasiluZ(v), { ...pamat, rele: v.rele, zmenaAt, nad: 0, pod: 0 }, v, null);
    const prebytokKw = prebytokBezBojlera(/** @type {number} */ (v.sietKw), v.rele, v.w);
    const nove = v.meranieAt !== pamat.meranieAt;
    const nad = nove ? (prebytokKw >= v.prahy.zapKw - 1e-9 ? pamat.nad + 1 : 0) : pamat.nad;
    const pod = nove ? (prebytokKw < v.prahy.vypKw - 1e-9 ? pamat.pod + 1 : 0) : pamat.pod;
    const p = { meranieAt: v.meranieAt, nad, pod, rele: v.rele, zmenaAt };
    const zapni = v.rucne ? v.rele : nasiluZ(v) || (smieZPrebytku(v) && zapnut(p, v.rele, v.now - zmenaAt));
    return vysledok(zapni, p, v, prebytokKw);
}

/**
 * Smie bojler hriať z prebytku? Nie nahriata voda, a po termíne len ohrev, ktorý práve beží (relé zapnuté a termostat hreje).
 * @param {{ rele: boolean, w: number, nahriata?: boolean, poTermine?: boolean }} v
 */
const smieZPrebytku = (v) => !v.nahriata && (!v.poTermine || (v.rele && v.w >= BOJLER.hotovoW));

/**
 * Zapnúť kvôli termínu? Len keď ho termín žiada, voda nie je nahriata a nie je ručný režim.
 * @param {{ rucne?: boolean, nahriata?: boolean, nasilu?: boolean }} v
 */
const nasiluZ = (v) => !v.rucne && !v.nahriata && !!v.nasilu;

/**
 * Prepnúť? Zapnutý vypne po BOJLER.potvrdenia meraniach pod prahom, vypnutý zapne po toľkých nad -
 * najskôr po minimálnom behu či pauze od poslednej zmeny.
 * @param {{ nad: number, pod: number }} p @param {boolean} rele @param {number} odZmeny ms
 */
const zapnut = (p, rele, odZmeny) =>
    rele
        ? !(p.pod >= BOJLER.potvrdenia && odZmeny >= BOJLER.minChodMin * MIN)
        : p.nad >= BOJLER.potvrdenia && odZmeny >= BOJLER.minPauzaMin * MIN;

/**
 * Výsledok rozhodnutia: keď sa relé prepne, začína nové počítanie a nový čas zmeny.
 * @param {boolean} zapni @param {Pamat} p @param {{ rele: boolean, now: number }} v @param {number | null} prebytokKw
 */
function vysledok(zapni, p, v, prebytokKw) {
    const pamat = zapni === v.rele ? p : { ...p, rele: zapni, zmenaAt: v.now, nad: 0, pod: 0 };
    return { zapni, pamat, prebytokKw };
}

/**
 * Jeden beh bojlera v dni: ohrev od zapnutia relé, alebo od chvíle, keď termostat po nahriatí zapol znova (relé
 * ostalo zapnuté), po vypnutie relé alebo ďalšie zapnutie termostatom. Od a do (minúty od polnoci, `do` null kým beží;
 * pri ďalšom zapnutí termostatom je `do` čas nahriatia), energia behu vo Wh
 * (z počítadla zásuvky, `e0` je jeho stav na začiatku), koľko z nej išlo zo siete (`whSiet`) a koľko
 * minút bojler naozaj hrial (`hrejeMin`; relé môže byť zapnuté aj s nahriatou vodou). `q` je to isté po
 * štvrťhodinách od tej, v ktorej beh začal: [Wh, Wh zo siete] (docs/navrhy/bojler-panel.html, D2) - appka z neho
 * vie, koľko zo siete išlo v drahom pásme tarify. Behy od staršieho Workera ho nemajú.
 * @typedef {{ od: number, do: number | null, wh: number, whSiet: number, e0: number, hrejeMin: number, q?: Array<[number, number]> }} Beh
 */
/**
 * Záznam dňa: dátum (v pásme elektrárne), behy (ich počet = počet ohrevov) a kedy termostat
 * bojler vypol (`hotovo`, minúty). `posledneAt` je čas posledného dopytu zásuvky.
 * @typedef {{ den: string, behy: Beh[], hotovo: number | null, posledneAt: number }} Den
 */

/**
 * Záznam dňa po dopyte zásuvky. Nový deň začína prázdny (bežiaci beh pokračuje od polnoci).
 * Zo siete je príkon bojlera nad jeho dielom slnka `slnkoKw` (slnkoPre v shared/slnko-spotrebicov.js; bez neho celý
 * príkon), za čas od posledného dopytu (najviac BOJLER.tichoMin).
 * @param {Den | null} den
 * @param {{ now: Date, tz: string, rele: boolean, w: number, energiaWh: number, slnkoKw: number | null }} v
 * @returns {Den}
 */
export function zaznamenaj(den, v) {
    const kluc = localDateKey(v.now, v.tz);
    const min = localMinutes(v.now, v.tz);
    const t = v.now.getTime();
    const dnes = den !== null && den.den === kluc;
    const behy = behyDna(den, dnes, v);
    let aktivny = behy.find((b) => b.do === null);
    // Čas od posledného dopytu (hodiny) patrí behu, len keď vtedy už bežal.
    const cas = aktivny && den ? Math.min(t - den.posledneAt, BOJLER.tichoMin * MIN) / (60 * MIN) : 0;
    if (v.rele && !aktivny) {
        aktivny = novyBeh(min, v.energiaWh);
        behy.push(aktivny);
    }
    const hreje = v.rele && v.w >= BOJLER.hotovoW;
    const predtym = dnes ? /** @type {Den} */ (den).hotovo : null;
    if (aktivny && hreje) aktivny = dalsiOhrev(behy, aktivny, predtym, min);
    if (aktivny) zapocitaj(aktivny, v, cas, hreje, min);
    return {
        den: kluc,
        behy,
        hotovo: kedyHotovo(predtym, hreje, v.rele, aktivny, min),
        posledneAt: t,
    };
}

/**
 * Kedy termostat bojler vypol: zostáva, kým bojler znova nehreje; nové, keď je relé zapnuté, beh už
 * niečo zohrial a príkon klesol.
 * @param {number | null} predtym @param {boolean} hreje @param {boolean} rele @param {Beh | undefined} beh @param {number} min
 */
function kedyHotovo(predtym, hreje, rele, beh, min) {
    if (hreje) return null;
    return predtym ?? (rele && beh && beh.wh > 0 ? min : null);
}

/**
 * Bojler hreje: keď ho termostat počas behu už vypol (voda nahriata, relé ostalo zapnuté) a teraz zapol znova, je to
 * nový ohrev, nie pokračovanie. Starý beh skončí v čase nahriatia, nový začína od stavu počítadla pri poslednom
 * dopyte a pribudne do `behy`. Inak ostáva bežiaci beh.
 * @param {Beh[]} behy @param {Beh} beh @param {number | null} hotovo @param {number} min @returns {Beh}
 */
function dalsiOhrev(behy, beh, hotovo, min) {
    if (hotovo === null || hotovo < beh.od) return beh;
    beh.do = hotovo;
    const novy = novyBeh(min, beh.e0 + beh.wh);
    behy.push(novy);
    return novy;
}

/** @param {number} od @param {number} e0 @returns {Beh} */
const novyBeh = (od, e0) => ({ od, do: null, wh: 0, whSiet: 0, e0, hrejeMin: 0, q: [] });

/**
 * Behy, ku ktorým sa dopyt pripíše: dnešné (kópia), v novom dni prázdne - bežiaci beh v ňom
 * pokračuje od polnoci.
 * @param {Den | null} den @param {boolean} dnes @param {{ rele: boolean, energiaWh: number }} v @returns {Beh[]}
 */
function behyDna(den, dnes, v) {
    if (!den) return [];
    if (dnes) return den.behy.map((b) => ({ ...b }));
    return den.behy.some((b) => b.do === null) && v.rele ? [novyBeh(0, v.energiaWh)] : [];
}

/**
 * Dopyt do bežiaceho behu: energia z počítadla, podiel zo siete a čas ohrevu za `cas` hodín.
 * @param {Beh} beh @param {{ rele: boolean, w: number, energiaWh: number, slnkoKw: number | null }} v
 * @param {number} cas @param {boolean} hreje @param {number} min
 */
function zapocitaj(beh, v, cas, hreje, min) {
    const wh = Math.max(0, v.energiaWh - beh.e0);
    const slnkoW = v.slnkoKw === null ? 0 : v.slnkoKw * 1000;
    const siet = v.rele ? Math.max(0, Math.max(0, v.w) - slnkoW) * cas : 0;
    // Energia od posledného dopytu patrí štvrťhodine minúty pred ním (dopyt príde každú minútu).
    if (cas > 0) pripocitajQ(beh, Math.max(beh.od, min - 1), wh - beh.wh, siet);
    beh.wh = wh;
    beh.whSiet += siet;
    beh.hrejeMin += hreje ? cas * 60 : 0;
    if (!v.rele) beh.do = min;
}

/**
 * Pripočíta energiu a odber zo siete do štvrťhodiny minúty `min` (D2). Beh bez `q` (od staršieho Workera) ho nezačne -
 * súčty po štvrťhodinách by nesedeli s celým behom.
 * @param {Beh} beh @param {number} min @param {number} wh @param {number} siet
 */
function pripocitajQ(beh, min, wh, siet) {
    if (!beh.q) return;
    const i = Math.floor(min / BOJLER.qMin) - Math.floor(beh.od / BOJLER.qMin);
    const q = beh.q.map((x) => /** @type {[number, number]} */ ([...x]));
    while (q.length <= i) q.push([0, 0]);
    q[i] = [q[i][0] + Math.max(0, wh), q[i][1] + siet];
    beh.q = q;
}

/**
 * Stav bojlera pre appku: čo hlásila zásuvka naposledy, záznam dňa a či bojler zapína človek (`rucne`). S teplomerom
 * (docs/navrhy/bojler-teplota.html) aj posledná teplota vody (`voda`, °C a kedy) a dnešné body [minúta dňa, °C]
 * (`teploty`, pridá ich Worker až do odpovede, v objekte ich niet). Bez teplomera, či od staršieho Workera, nič.
 * @typedef {{ kontaktAt: number, rele: boolean, w: number, prebytokKw: number | null, prahy: Prahy, den: Den | null, rucne: boolean,
 *   voda?: { t: number, at: number } | null, vodaTicho?: string, teploty?: Array<[number, number]>, hranica?: number | null,
 *   nahriata?: boolean, dni?: Array<{ d: string, wh: number, ws?: number }>, termin?: TerminInfo, m2?: BojlerM2,
 *   historia?: import('./bojler-m2.js').ZaznamM2[], zmenaPrikonu?: ZmenaPrikonu }} BojlerInfo
 * `hranica` je hranica teploty (null - nie je) a `nahriata`, že ju voda dosiahla a zásuvka bojler nepúšťa
 * (docs/navrhy/bojler-hranica.html). `dni`: posledné dni z histórie pre panel (pridá ich Worker do odpovede, starší nie).
 * `termin`: termín nahriatia pri poslednom hlásení zásuvky (od staršieho Workera chýba). `vodaTicho`: prečo posledné hlásenie
 * teplotu nemalo (dovodTicha v shared/bojler-voda.js), s teplotou chýba. `m2`: model ohrevu M2 (od staršieho Workera chýba).
 * `historia`: rozhodnutia za 48 h (pridá ich Worker do odpovede, docs/navrhy/bojler-historia.html). `zmenaPrikonu`: posledná
 * zmena ohrevu pre prebytok (prebytokPriMerani, len pre Worker).
 */

/**
 * Model ohrevu M2 pre appku (docs/navrhy/bojler-m2.html, shared/bojler-m2.js): koľko percent plného bojlera je v ňom teraz,
 * Wh plného, režim, „Pri slnku najviac“ a najnižšia teplota (od staršieho Workera predvolená), dnešné štvrťhodiny plánu, zvyčajné odbery dnešného typu dňa, najbližší odber
 * (minúta dňa, Wh, či zajtra) a čo sa naučil - odbery pracovných dní a víkendu a z koľkých dní.
 * @typedef {{ pct: number, plnyWh: number, rezim: import('./config.js').RezimM2, slnkoC: number, najnizsiaC: number, stvrte: number[],
 *   odbery: import('./bojler-m2.js').Udalost[], dalsi: { min: number, wh: number, zajtra: boolean, pct?: number } | null,
 *   prac: import('./bojler-m2.js').Udalost[], vik: import('./bojler-m2.js').Udalost[], dni: number, dniVik: number,
 *   dovod?: import('./bojler-m2.js').DovodM2, hrialo?: import('./bojler-m2.js').DovodM2 | null, slnecne?: number[],
 *   zajtraStvrte?: number[], navyse?: boolean, dohrev?: boolean, podNajnizsou?: boolean }} BojlerM2
 * `dovod`: prečo pri hlásení rozhodol, ako rozhodol, `hrialo`: prečo naposledy zapol (od staršieho Workera chýbajú).
 * `podNajnizsou`: voda je pod najnižšou teplotou a ešte nemá o BOJLER.vodaHystC viac (`podNajnizsou` v bojler-m2.js) - len pre
 * Worker, appka ho nečíta.
 * Pre hlášky panela (docs/navrhy/bojler-hlasky.html, druhá časť; od staršieho Workera chýbajú): `slnecne` dnešné štvrťhodiny
 * plánu, ktoré sú slnečné, `zajtraStvrte` štvrťhodiny plánu zajtra, `dalsi.pct` odhad percent plného v čase odberu podľa plánu,
 * `navyse` hreje zo slnka nad plný, `dohrev` dohrieva po úseku plánu.
 */

/**
 * Termín nahriatia (docs/navrhy/bojler-termin.html) tak, ako ho Worker vyhodnotil pri hlásení zásuvky: termín a objem
 * z Nastavenia (minúta dňa, litre či null), rýchlosť ohrevu (°C za hodinu) a odkiaľ je, plán - najneskoršia chvíľa (L1),
 * vybraté štvrťhodiny (L3), od kedy by hrial aj zo siete a odhad nahriatia (minúty dňa či null) -, či teraz hreje kvôli
 * termínu (`nasilu`), či ho nestihol a dohrieva (`nestihla`) a či je voda na dnes nahriata (`hotova`).
 * @typedef {{ min: number, objem: number | null, rychlost: number, zdroj: 'naucena' | 'objem' | 'odhad', najneskor: number | null,
 *   stvrte: number[], od: number | null, dohreje: number | null, nasilu: boolean, nestihla: boolean, hotova: boolean }} TerminInfo
 */

/**
 * Čo dlaždica Bojler ukáže: `mlci` zásuvka sa dlhšie neozvala, `hreje` relé zapnuté a bojler berie,
 * `hotovo` relé zapnuté, ale termostat vypol (voda nahriata), alebo vypnuté, lebo voda dosiahla hranicu, `caka` relé
 * vypnuté a appka čaká na prebytok, `vypnuty` relé vypnuté v ručnom režime.
 * @param {BojlerInfo} b @param {number} now @returns {'mlci' | 'hreje' | 'hotovo' | 'caka' | 'vypnuty'}
 */
export function bojlerStav(b, now) {
    if (now - b.kontaktAt > BOJLER.tichoMin * MIN) return 'mlci';
    if (!b.rele) return b.rucne ? 'vypnuty' : b.nahriata ? 'hotovo' : 'caka';
    return b.w >= BOJLER.hotovoW ? 'hreje' : 'hotovo';
}

/** Hreje bojler naozaj (relé zapnuté a príkon aspoň BOJLER.hotovoW)? @param {{ rele: boolean, w: number }} b */
const hrejeTo = (b) => b.rele && b.w >= BOJLER.hotovoW;

/**
 * Prečo sa ohrev bojlera zmenil (zmenaOhrevu, text bojlerZmenaText v shared/messages-oznamenia.js).
 * @typedef {'appka' | 'termostat' | 'rucne' | 'spojenie' | 'hranica' | 'termin' | 'plan' | 'planKoniec' | 'nahriata' | 'najnizsia'
 *   | 'najnizsiaKoniec' | 'draha'} DovodZmeny
 */

/**
 * Zmena ohrevu medzi dvoma hláseniami zásuvky pre oznámenie (docs/navrhy/spotrebic-koniec-opakovanie.html): zapol sa či
 * vypol a prečo - termostat (relé ostalo zapnuté), ručne v Shelly (ručný režim), zásuvka nemala spojenie (od
 * predchádzajúceho hlásenia prešlo viac než BOJLER.tichoMin - vypla sa sama), voda dosiahla hranicu `hranica`, inak
 * appka podľa prebytku `kw`, alebo kvôli termínu (`termin`, minúta dňa - hreje aj zo siete, docs/navrhy/bojler-termin.html).
 * Bez predchádzajúceho hlásenia či bez zmeny null.
 * @param {BojlerInfo | null} stary @param {BojlerInfo} novy
 * @returns {{ zapol: boolean, dovod: DovodZmeny, kw: number | null, hranica: number | null, termin: number | null,
 *   najnizsia?: number } | null}
 * Pri ohreve M2 vypnutie po úseku plánu (`planKoniec`) nesie v `termin` minútu, keď plán zapne znova (null - dnes už nie);
 * vypnutie, lebo je bojler plný, je `nahriata`. Zapnutie, lebo voda klesla pod najnižšiu teplotu, je `najnizsia`, vypnutie
 * po ňom `najnizsiaKoniec` - s teplotou v `najnizsia` (docs/navrhy/bojler-najnizsia.html).
 */
export function zmenaOhrevu(stary, novy) {
    /** Hranica, na ktorú voda práve dosiahla (appka bojler vypla), inak null. @param {BojlerInfo} s @param {BojlerInfo} n */
    const zastavilaHranica = (s, n) => (!n.rucne && n.nahriata && !s.nahriata ? (n.hranica ?? null) : null);
    if (!stary || hrejeTo(stary) === hrejeTo(novy)) return null;
    const zapol = hrejeTo(novy);
    const rele = zapol ? stary.rele : novy.rele;
    const ticho = novy.kontaktAt - stary.kontaktAt > BOJLER.tichoMin * MIN;
    const hranica = zapol ? null : zastavilaHranica(stary, novy);
    const termin = zapolTermin(stary, novy, rele);
    const dovod = termin !== null ? (novy.m2 ? 'plan' : 'termin') : dovodPravidiel({ rele, zapol, ticho, rucne: novy.rucne, hranica });
    return { zapol, kw: novy.prebytokKw, hranica, ...dovodM2(stary, novy, dovod, termin) };
}

/**
 * Pri ohreve M2 (docs/navrhy/bojler-m2.html) zapína plán - pre termín aj pre zvyčajný odber - a po jeho úseku vypne. Vypnutie,
 * ktoré appka rozhodla preto, že je bojler plný (`m2.dovod` predošlého hlásenia), je `nahriata`; vypnutie bojlera, ktorý hrial
 * podľa plánu (`m2.hrialo`), `planKoniec` s časom, keď plán zapne znova - nie „prebytok klesol“ (5. 12. 2026 to hlásil trikrát).
 * @param {BojlerInfo} stary @param {BojlerInfo} novy @param {ReturnType<typeof dovodPravidiel> | 'plan' | 'termin'} dovod
 * @param {number | null} termin
 */
function dovodM2(stary, novy, dovod, termin) {
    if (dovod !== 'appka' || !novy.m2) return { dovod, termin };
    const n = dovodNajnizsej(stary, novy);
    if (n) return { dovod: n, termin, najnizsia: novy.m2.najnizsiaC };
    if (hrejeTo(novy)) return { dovod, termin };
    const v = dovodVypnutia(stary, novy);
    if (v) return { dovod: v, termin };
    const zPlanu = novy.m2.hrialo === 'plan' || !!stary.termin?.nasilu;
    return zPlanu ? { dovod: /** @type {const} */ ('planKoniec'), termin: novy.termin?.od ?? null } : { dovod, termin };
}

/**
 * Vypol, lebo začala drahá sieť (`draha`, docs/navrhy/bojler-hlasky.html, V1), alebo je bojler plný (`nahriata`); inak null.
 * @param {BojlerInfo} stary @param {BojlerInfo} novy
 */
function dovodVypnutia(stary, novy) {
    if (stary.m2?.dovod === 'vt' || novy.m2?.dovod === 'vt') return /** @type {const} */ ('draha');
    return stary.m2?.dovod === 'plny' ? /** @type {const} */ ('nahriata') : null;
}

/**
 * Zapol, lebo voda klesla pod najnižšiu teplotu (`najnizsia`), či vypol po takom ohreve (`najnizsiaKoniec`); inak null.
 * Relé prepne až po odpovedi na hlásenie, takže zapnutie spôsobilo rozhodnutie predošlého hlásenia (`stary.m2.dovod`,
 * od staršieho Workera nové) a vypnutie ukončilo ohrev, ktorý naposledy zapol (`stary.m2.hrialo`) - rozhodnutie
 * v hlásení pred vypnutím už bolo „čakať“. 14. 12. 2026 to hlásilo „Prebytok 1,7 kW“ a „Prebytok klesol na -2,0 kW“.
 * @param {BojlerInfo} stary @param {BojlerInfo} novy
 */
function dovodNajnizsej(stary, novy) {
    if (hrejeTo(novy)) return (stary.m2?.dovod ?? novy.m2?.dovod) === 'najnizsia' ? /** @type {const} */ ('najnizsia') : null;
    // Ohrev pod najnižšou, ktorý zastavila drahá sieť, nie je koniec - povie to `draha`.
    const hrialo = stary.m2?.hrialo ?? stary.m2?.dovod;
    return hrialo === 'najnizsia' && !dovodVypnutia(stary, novy) ? /** @type {const} */ ('najnizsiaKoniec') : null;
}

/**
 * Prečo sa ohrev zmenil, keď to nebol plán: termostat (relé ostalo zapnuté), zásuvka bez spojenia, ručne, hranica, inak appka.
 * @param {{ rele: boolean, zapol: boolean, ticho: boolean, rucne: boolean, hranica: number | null }} o
 * @returns {'termostat' | 'spojenie' | 'rucne' | 'hranica' | 'appka'}
 */
function dovodPravidiel({ rele, zapol, ticho, rucne, hranica }) {
    if (rele) return 'termostat';
    if (!zapol && ticho) return 'spojenie';
    if (rucne) return 'rucne';
    return hranica !== null ? 'hranica' : 'appka';
}

/**
 * Zapla appka bojler kvôli termínu (`rele` - relé bolo zapnuté už predtým, zapol termostat)? Zapína sa o hlásenie neskôr,
 * než sa rozhodne - preto rozhoduje predchádzajúce hlásenie. Vráti termín (minúta dňa), inak null.
 * @param {BojlerInfo} stary @param {BojlerInfo} novy @param {boolean} rele
 */
const zapolTermin = (stary, novy, rele) => (hrejeTo(novy) && !rele && !novy.rucne && stary.termin?.nasilu ? stary.termin.min : null);

/**
 * Súčty dňa pre panel: počet zapnutí, ako dlho bojler hrial (minúty), energia zo slnka a zo siete (kWh).
 * @param {Den} den
 */
export function suctyDna(den) {
    const wh = den.behy.reduce((a, b) => a + b.wh, 0);
    const whSiet = Math.min(
        wh,
        den.behy.reduce((a, b) => a + b.whSiet, 0),
    );
    const min = Math.round(den.behy.reduce((a, b) => a + b.hrejeMin, 0));
    return { zapnuti: den.behy.length, min, slnkoKwh: (wh - whSiet) / 1000, sietKwh: whSiet / 1000 };
}

/**
 * Stav bojlera z odpovede Workera (`bojler` pri meraní), alebo null, keď nemá očakávaný tvar.
 * Záznam dňa sa preberá len s behmi z čísel.
 * @param {unknown} raw @returns {BojlerInfo | null}
 */
export function bojlerInfoZ(raw) {
    if (!isObj(raw)) return null;
    const o = /** @type {Record<string, unknown>} */ (raw);
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    if (!num(o.kontaktAt) || typeof o.rele !== 'boolean' || !num(o.w)) return null;
    const prebytokKw = num(o.prebytokKw) ? /** @type {number} */ (o.prebytokKw) : null;
    return {
        kontaktAt: /** @type {number} */ (o.kontaktAt),
        rele: o.rele,
        w: /** @type {number} */ (o.w),
        prebytokKw,
        prahy: prahyZ(o.prahy),
        den: denZ(o.den),
        // Starší Worker režim neposiela - vtedy riadi appka.
        rucne: o.rucne === true,
        // Teplota vody len s teplomerom (docs/navrhy/bojler-teplota.html) - bez neho tie polia nie sú vôbec.
        ...vodaZ(o.voda, o.teploty),
        ...(typeof o.vodaTicho === 'string' ? { vodaTicho: o.vodaTicho } : {}),
        ...(typeof o.hranica === 'number' ? { hranica: o.hranica } : {}),
        ...(o.nahriata === true ? { nahriata: true } : {}),
        ...dniZ(o.dni),
        ...terminInfoZ(o.termin),
        ...m2Z(o.m2),
        ...(Array.isArray(o.historia) && o.historia.length ? { historia: historiaM2Z(o.historia) } : {}),
    };
}

/**
 * Model M2 od Workera (nedôveryhodný): len s platnými číslami, odbery len celé. Bez neho (starší Worker) nič.
 * @param {unknown} raw @returns {{ m2?: BojlerM2 }}
 */
function m2Z(raw) {
    if (!isObj(raw)) return {};
    const o = /** @type {Record<string, unknown>} */ (raw);
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    if (!num(o.pct) || !num(o.plnyWh) || !num(o.slnkoC) || !num(o.dni)) return {};
    const udalosti = udalostiZ;
    return {
        m2: {
            pct: /** @type {number} */ (o.pct),
            plnyWh: /** @type {number} */ (o.plnyWh),
            rezim: o.rezim === 'ucenie' ? 'ucenie' : 'istota',
            slnkoC: /** @type {number} */ (o.slnkoC),
            najnizsiaC: najnizsiaZ(o.najnizsiaC) ?? BOJLER_M2.najnizsiaC,
            stvrte: Array.isArray(o.stvrte)
                ? o.stvrte.filter((q) => Number.isInteger(q) && q >= 0 && q < MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin)
                : [],
            odbery: /** @type {import('./bojler-m2.js').Udalost[]} */ (udalosti(o.odbery)),
            dalsi: dalsiZ(o.dalsi),
            prac: /** @type {import('./bojler-m2.js').Udalost[]} */ (udalosti(o.prac)),
            vik: /** @type {import('./bojler-m2.js').Udalost[]} */ (udalosti(o.vik)),
            dni: /** @type {number} */ (o.dni),
            dniVik: num(o.dniVik) ? /** @type {number} */ (o.dniVik) : 0,
            ...(DOVODY_M2.includes(/** @type {any} */ (o.dovod))
                ? { dovod: /** @type {import('./bojler-m2.js').DovodM2} */ (o.dovod) }
                : {}),
            ...hlaskyM2Z(o),
            ...(DOVODY_M2.includes(/** @type {any} */ (o.hrialo))
                ? { hrialo: /** @type {import('./bojler-m2.js').DovodM2} */ (o.hrialo) }
                : {}),
        },
    };
}

/** Najbližší odber od Workera, alebo null. @param {unknown} d @returns {BojlerM2['dalsi']} */
function dalsiZ(d) {
    if (!isObj(d) || typeof d.min !== 'number' || typeof d.wh !== 'number' || !Number.isFinite(d.min) || !Number.isFinite(d.wh))
        return null;
    return {
        min: d.min,
        wh: d.wh,
        zajtra: d.zajtra === true,
        ...(typeof d.pct === 'number' && Number.isFinite(d.pct) ? { pct: d.pct } : {}),
    };
}

/**
 * Údaje pre hlášky panela (docs/navrhy/bojler-hlasky.html, W1) - každý len keď je platný.
 * @param {Record<string, unknown>} o
 */
function hlaskyM2Z(o) {
    return {
        ...stvrteZ('slnecne', o.slnecne),
        ...stvrteZ('zajtraStvrte', o.zajtraStvrte),
        ...(typeof o.navyse === 'boolean' ? { navyse: o.navyse } : {}),
        ...(typeof o.dohrev === 'boolean' ? { dohrev: o.dohrev } : {}),
    };
}

/**
 * Nepovinný zoznam štvrťhodín dňa od Workera (len celé 0 - 95); keď nie je pole, nič.
 * @template {string} K @param {K} kluc @param {unknown} a @returns {Partial<Record<K, number[]>>}
 */
function stvrteZ(kluc, a) {
    if (!Array.isArray(a)) return {};
    const n = MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin;
    return /** @type {Partial<Record<K, number[]>>} */ ({ [kluc]: a.filter((q) => Number.isInteger(q) && q >= 0 && q < n) });
}

/** Zvyčajné odbery od Workera - len s platnými číslami. @param {unknown} a */
function udalostiZ(a) {
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    if (!Array.isArray(a)) return [];
    return a
        .filter((u) => isObj(u) && num(u.od) && num(u.do) && num(u.wh) && num(u.f))
        .map((u) => ({ od: u.od, do: u.do, wh: u.wh, f: u.f }));
}

/**
 * Termín od Workera (nedôveryhodný): len s platnými číslami; štvrťhodiny len celé indexy dňa. Bez neho (starší Worker) nič.
 * @param {unknown} raw @returns {{ termin?: TerminInfo }}
 */
function terminInfoZ(raw) {
    if (!isObj(raw)) return {};
    const t = /** @type {Record<string, unknown>} */ (raw);
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    const minuta = (/** @type {unknown} */ v) => (num(v) ? /** @type {number} */ (v) : null);
    const zdroje = /** @type {const} */ (['naucena', 'objem', 'odhad']);
    if (!num(t.min) || !num(t.rychlost) || !zdroje.includes(/** @type {any} */ (t.zdroj))) return {};
    const stvrte = Array.isArray(t.stvrte)
        ? t.stvrte.filter((q) => Number.isInteger(q) && q >= 0 && q < MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin)
        : [];
    return {
        termin: {
            min: /** @type {number} */ (t.min),
            objem: minuta(t.objem),
            rychlost: /** @type {number} */ (t.rychlost),
            zdroj: /** @type {TerminInfo['zdroj']} */ (t.zdroj),
            najneskor: minuta(t.najneskor),
            stvrte,
            od: minuta(t.od),
            dohreje: minuta(t.dohreje),
            nasilu: t.nasilu === true,
            nestihla: t.nestihla === true,
            hotova: t.hotova === true,
        },
    };
}

/**
 * Dni bojlera z histórie od Workera (nedôveryhodné): dátum, Wh a zo siete. Bez poľa (starší Worker) nič.
 * @param {unknown} raw @returns {{ dni?: Array<{ d: string, wh: number, ws?: number }> }}
 */
function dniZ(raw) {
    if (!Array.isArray(raw)) return {};
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const dni = raw.flatMap((x) => {
        if (!isObj(x) || typeof x.d !== 'string' || !DATE_RE.test(x.d) || !num(x.wh)) return [];
        return [{ d: x.d, wh: /** @type {number} */ (x.wh), ...(num(x.ws) ? { ws: /** @type {number} */ (x.ws) } : {}) }];
    });
    return { dni };
}

/**
 * Čo urobí zásuvka s bojlerom do konca dňa (docs/navrhy/plan-dna-zive-data.html, krok 3): to isté rozhodovanie ako
 * vo Workeri (rozhodni) nad voľným výkonom plánu `free` (kW po minútach dňa - výroba bez domu a ostatných spotrebičov,
 * teda prebytok bez bojlera) s meraním raz za `krokMin` minút. Bojler hreje, kým nedostane `potrebaWh` bez toho, čo
 * dnes už nahrial; nahriaty (termostat vypol) nepotrebuje nič. V ručnom režime appka relé neprepína - hreje len ten,
 * čo práve hreje. Vráti odber po minútach, kedy zapne (keď teraz nehreje) a kedy dohreje (null, keď dnes nie).
 * S termínom (`b.termin`, docs/navrhy/bojler-termin.html) zapne aj v štvrťhodinách, ktoré vybral Worker, a od najneskoršej
 * chvíle; pri ohreve M2 (`b.m2`) v štvrťhodinách jeho plánu; voda, ktorú Worker podľa teplomera považuje za nahriatu, nepotrebuje nič. Po termíne prebytok nezapne nič nové
 * (docs/navrhy/bojler-po-termine.html), len dobehne, čo hreje.
 * @param {number[]} free @param {BojlerInfo} b
 * @param {{ nowMin: number, now: number, dnes: string, potrebaWh: number, kw: number, krokMin: number }} o
 * @returns {{ odber: number[], zapne: number | null, dohreje: number | null, nahriaty: boolean }}
 */
export function simulujBojler(free, b, { nowMin, now, dnes, potrebaWh, kw, krokMin }) {
    const odber = free.map(() => 0);
    const zostava = zostavaBojlera(b, now, dnes, potrebaWh);
    if (zostava === null) return { odber, zapne: null, dohreje: null, nahriaty: true };
    const hreje = bojlerStav(b, now) === 'hreje';
    const prikon = hreje ? b.w / 1000 : kw;
    const zasuvka = { rele: hreje, pamat: { ...PAMAT_ZACIATOK, rele: hreje, zmenaAt: -Infinity } };
    let ostava = zostava;
    let zapne = /** @type {number | null} */ (null);
    for (let m = nowMin; m < free.length; m += krokMin) {
        const predtym = zasuvka.rele;
        // V ručnom režime appka relé neprepína.
        if (!b.rucne) krokZasuvky(zasuvka, (free[m] ?? 0) - (predtym ? prikon : 0), prikon, m, b);
        if (zasuvka.rele && !predtym && zapne === null) zapne = m;
        if (!zasuvka.rele) continue;
        odber.fill(prikon, m, m + krokMin);
        ostava -= (prikon * 1000 * krokMin) / 60;
        if (ostava <= 0) return { odber, zapne, dohreje: Math.min(m + krokMin, free.length), nahriaty: false };
    }
    return { odber, zapne, dohreje: null, nahriaty: false };
}

/**
 * Koľko Wh bojler dnes ešte potrebuje, alebo null, keď je voda nahriata: termostat vypol teraz, dnes už vypol a odvtedy
 * bojler nehreje, alebo dnes dostal, čo potrebuje.
 * @param {BojlerInfo} b @param {number} now @param {string} dnes @param {number} potrebaWh
 */
function zostavaBojlera(b, now, dnes, potrebaWh) {
    // Voda, ktorú Worker podľa teplomera považuje za nahriatu (termín, docs/navrhy/bojler-termin.html).
    if (b.termin?.hotova) return null;
    const stav = bojlerStav(b, now);
    const den = b.den && b.den.den === dnes ? b.den : null;
    const zostava = potrebaWh - (den ? den.behy.reduce((sum, x) => sum + x.wh, 0) : 0);
    const nahriaty = stav === 'hotovo' || (stav !== 'hreje' && den?.hotovo != null) || zostava <= 0;
    return nahriaty ? null : zostava;
}

/**
 * Jedno meranie zásuvky v simulácii v minúte dňa `m`: rozhodnutie Workera (rozhodni) pri dodávke `sietKw`, keď bojler
 * (ak hreje) berie `prikon`, s prahmi a termínom bojlera `b`. Mení stav `z`.
 * @param {{ rele: boolean, pamat: Pamat }} z @param {number} sietKw @param {number} prikon @param {number} m
 * @param {BojlerInfo} b
 */
function krokZasuvky(z, sietKw, prikon, m, b) {
    const t = m * MIN;
    const r = rozhodni(z.pamat, {
        rele: z.rele,
        w: z.rele ? prikon * 1000 : 0,
        sietKw,
        meranieAt: t,
        now: t,
        prahy: b.prahy,
        nasilu: b.m2 ? b.m2.stvrte.includes(Math.floor(m / BOJLER_TERMIN.stvrtMin)) : nasiluV(b.termin, m),
        // Ohrev M2 (docs/navrhy/bojler-m2.html) hreje podľa plánu aj po termíne a zo slnka kedykoľvek.
        poTermine: !b.m2 && b.termin !== undefined && m >= b.termin.min,
    });
    z.pamat = r.pamat;
    z.rele = r.zapni;
}

/**
 * Hreje v minúte dňa `m` kvôli termínu? Keď Worker už hreje nasilu či termín nestihol, do nahriatia; inak pred termínom
 * od najneskoršej chvíle (L1) a v štvrťhodinách, ktoré vybral (L3).
 * @param {TerminInfo | undefined} t @param {number} m
 */
function nasiluV(t, m) {
    if (!t || t.hotova) return false;
    if (t.nasilu || t.nestihla) return true;
    if (m >= t.min) return false;
    return (t.najneskor !== null && m >= t.najneskor) || t.stvrte.includes(Math.floor(m / BOJLER_TERMIN.stvrtMin));
}

/**
 * Posledná teplota vody a dnešné body z odpovede Workera - len tie, ktoré majú platný tvar.
 * @param {unknown} voda @param {unknown} teploty
 * @returns {{ voda?: { t: number, at: number }, teploty?: Array<[number, number]> }}
 */
function vodaZ(voda, teploty) {
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    const v = isObj(voda) ? /** @type {Record<string, unknown>} */ (voda) : {};
    const body = Array.isArray(teploty) ? teploty.filter((b) => Array.isArray(b) && b.length === 2 && b.every(num)) : [];
    return {
        ...(num(v.t) && num(v.at) ? { voda: { t: /** @type {number} */ (v.t), at: /** @type {number} */ (v.at) } } : {}),
        ...(body.length ? { teploty: /** @type {Array<[number, number]>} */ (body) } : {}),
    };
}

/** Záznam dňa z odpovede Workera, alebo null. @param {unknown} raw @returns {Den | null} */
function denZ(raw) {
    if (!isObj(raw)) return null;
    const d = /** @type {Record<string, unknown>} */ (raw);
    const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
    if (typeof d.den !== 'string' || !Array.isArray(d.behy) || !num(d.posledneAt)) return null;
    const behy = d.behy
        .filter((b) => isObj(b) && num(b.od) && (b.do === null || num(b.do)) && num(b.wh) && num(b.whSiet) && num(b.e0) && num(b.hrejeMin))
        .map((b) => {
            // Štvrťhodiny (D2) len celé - inak appka ráta odhadom, ako pri behu od staršieho Workera.
            const { q, ...beh } = b;
            const ok = Array.isArray(q) && q.every((x) => Array.isArray(x) && x.length === 2 && x.every(num));
            return ok ? { ...beh, q } : beh;
        });
    return {
        den: d.den,
        behy: /** @type {Beh[]} */ (behy),
        hotovo: num(d.hotovo) ? /** @type {number} */ (d.hotovo) : null,
        posledneAt: /** @type {number} */ (d.posledneAt),
    };
}
