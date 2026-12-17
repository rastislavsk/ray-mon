// Stav: jeden objekt, mení sa len cez setState (web/store.js) a prekresľuje len
// cez render (render/index.js). Polia o elektrárni a dátach sú tie isté,
// takže ich plní ten istý kód (web/refresh.js, web/storage.js).

import { IZBA, LAYOUT_PX, MOZEM_ITEMS, NASTAVENIE_SEKCIE, PANELS } from '../shared/config.js';
import { BUBLINY } from '../shared/dnes-bubliny.js';
import { domaDefault } from '../shared/doma.js';
import { nsOkno } from '../shared/nastavenie-doma.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { oznameniaDefault } from '../shared/oznamenia.js';
import { DEFAULT_LOOK, typicalSettings } from '../shared/settings.js';
import { emptySettings, SETUP_STEPS } from '../shared/setup.js';
import { setupInit } from '../shared/setup-flow.js';

/**
 * Stav. `tzVec` otvorený detail spotrebiča (id veci z MOZEM_ITEMS),
 * `mzCas` čas zvolený posuvníkom dňa hore na karte Dnes (minúta dňa, null = teraz; docs/navrhy/dnes-tlacidlo-teraz.html, T4c) - s kartou sa vráti na teraz,
 * `mzHra` posuvník dňa sa prehráva (Play, web/mozem-hrac.js; docs/navrhy/dnes-prehravanie.html) - s kartou zastane,
 * `tzDen` deň zvolený v hrebeni týždňa karty Teraz (poradie od dneška, 0 = dnes; docs/navrhy/teraz-vyhlad-alternativy.html),
 * `tzOziv` na čo sa ťuklo v oznámení, kým čaká alebo beží oživená ikona dlaždice (docs/navrhy/oznamenia-animacie.html, web/oznamenia-klik.js),
 * `tzChip` otvorený panel Elektrina teraz zo scény či poľa toku energie karty Teraz (`tok`) panel Svetlo z domu v scéne (`svetlo`) alebo okno Vonku z oblohy (`vonku`),
 * `mzChip` otvorená bublina poľa dlaždice na karte Dnes: vysvetlenie triedy dňa (`dnes`, večer `zajtra`; docs/navrhy/dnes-upravy.html)
 *   alebo bublina iného poľa (BUBLINY, docs/navrhy/dnes-bubliny-poli.html),
 * `weekDetail` otvorený detail karty 7 dní (deň, týždeň,
 * null = prehľad dní) a `weekDay` deň v ňom (index v predpovedi), `weekHour` hodina ťuknutá v grafe detailu dňa (null = žiadna),
 * `weekCell` políčko ťuknuté v mape hodín detailu týždňa (deň a hodina, null = žiadne),
 * `domDnes` spotreba domu dneška po hodinách z histórie Workera pre kartu 7 dní (web/sedem-dom.js), `statsPeriod` obdobie karty Štatistika,
 * `online`, či má telefón internet - podľa toho karta bez dát povie prečo, a `incoming` nastavenie
 * z otvoreného odkazu, ktoré čaká na potvrdenie. `voice` je tón hlášok a `liveSky` živá obloha (Nastavenie › Vzhľad), `appSheet`
 * otvorené okno karty Nastavenie (Zdieľať appku, potvrdenie Vymazať údaje či Začať učenie odznova, okno veci z Čo máš doma - NS_OKNA), `nsOpen` rozbalená sekcia
 * karty Nastavenie (NS_FOLDS; pri štarte sú všetky zbalené) a `shareSettings`,
 * `shareKiosk` voľby zdieľania - pribaliť nastavenie elektrárne, k nemu aj prístup k živému meraniu (`sharePecat` pečať na čas, ktorú naň vydal Worker; `shareKioskFail` nevydal ju). Polia sprievodcu nastavením (setup…, settings…, geo) sú tie isté
 * a mení ich ten istý kód (shared/setup-flow.js). `layout` je rozloženie podľa šírky okna (layoutOf).
 * `parts` hovorí, ktoré časti appky (PARTS) sú načítané, a ktoré sa načítať nepodarilo. `stavTip` je
 * otvorená bublina s vysvetlením stavu merania pod bodkou a časom v hlavičke. `spatBublina` je bublina
 * „Ďalším stlačením sa appka zatvorí“ po tlačidle Späť na karte Teraz (web/nav-history.js).
 * @typedef {(typeof PANELS)[number]} Panel
 * @typedef {'narrow' | 'medium' | 'wide'} Layout
 * @typedef {'nacitavam' | 'ok' | 'chyba' | 'ticho' | 'mimo' | 'bezpolohy'} RadarStav
 * @typedef {'day' | 'week'} WeekDetail
 * @typedef {'share' | 'reset' | 'odznova' | import('../shared/nastavenie-doma.js').NsOkno} AppSheet
 * @typedef {'tok' | 'svetlo' | 'vonku'} TzChip
 * @typedef {{ id: string, d: string, behy: import('../shared/bezi.js').Zapis[], k: number | null }} VecBublina
 * @typedef {'dnes' | 'zajtra' | import('../shared/dnes-bubliny.js').Bublina} MzChip
 * @typedef {(typeof NS_FOLDS)[number]} NsFold
 * @typedef {import('./refresh.js').RefreshState & import('../shared/setup-flow.js').SetupState & {
 *   panel: Panel,
 *   panelDir: 1 | -1,
 *   layout: Layout,
 *   tariff: import('../shared/config.js').Tariff,
 *   mzCas: number | null,
 *   mzHra: boolean,
 *   tzVec: string | null,
 *   tzDen: number,
 *   tzOziv: import('../shared/oznamenia.js').Ciel | null,
 *   tzChip: TzChip | null,
 *   mzChip: MzChip | null,
 *   weekDetail: WeekDetail | null,
 *   weekDay: number,
 *   weekHour: number | null,
 *   weekCell: import('../shared/sedem-tyzden.js').Policko | null,
 *   domDnes: (import('../shared/sedem-detail.js').DomDnes & { at: number }) | null,
 *   statsPeriod: import('../shared/stats.js').StatsPeriod,
 *   radarRozsah: import('../shared/radar.js').RadarRozsah,
 *   radarOblaky: boolean,
 *   rychlost: import('../shared/prehravanie.js').Rychlost,
 *   radarHra: boolean,
 *   radarStav: RadarStav,
 *   radarHotovo: boolean,
 *   radarBezModelu: boolean,
 *   radarMeska: string | null,
 *   radarObnovuje: boolean,
 *   online: boolean,
 *   incoming: import('../shared/settings.js').Settings | null,
 *   linkError: import('../shared/settings.js').LinkError | null,
 *   voice: import('../shared/messages.js').Voice,
 *   liveSky: boolean,
 *   appSheet: AppSheet | null,
 *   nsOpen: NsFold | null,
 *   shareSettings: boolean,
 *   shareKiosk: boolean,
 *   sharePecat: string | null,
 *   shareKioskFail: boolean,
 *   parts: Partial<Record<Part, PartState>>,
 *   stavTip: boolean,
 *   spatBublina: boolean,
 *   meranieBublina: '' | 'pripojene' | 'obnovene',
 *   oznamenia: import('../shared/oznamenia.js').Oznamenia,
 *   oznamStav: import('./oznamenia.js').OznamStav,
 *   doma: string[],
 *   bezi: import('../shared/bezi.js').Zapis[],
 *   koniecOznam: { id: string, stav: 'ok' | 'zakazane' | 'chyba' } | null,
 *   vecNavrh: { id: string, min: number } | null,
 *   vecBublina: VecBublina | null,
 *   cenyBublina: boolean,
 *   bojler: import('../shared/bojler.js').BojlerInfo | null,
 *   bojlerSkript: import('../shared/nastavenie-bojler.js').BojlerSkript,
 *   bojlerRezim: 'uklada' | 'chyba' | 'ulozene' | null,
 *   bojlerHranica: 'uklada' | 'chyba' | null,
 *   bojlerTermin: 'uklada' | 'chyba' | null,
 *   bojlerOznam: boolean,
 *   bojlerTerminOznam: boolean,
 *   bojlerTerminOznamStav: 'uklada' | 'zakazane' | 'chyba' | null,
 *   teplomer: import('../shared/nastavenie-bojler.js').Teplomer,
 *   bojlerOznamStav: 'uklada' | 'zakazane' | 'chyba' | null,
 *   trasy: import('../shared/trasy.js').UlozeneTrasy | null,
 *   ucenie: import('../shared/ucenie.js').Naucene | null,
 *   autoDen: import('../shared/auto-slnko.js').AutoDen | null,
 *   autoNabija: import('../shared/auto-nabija.js').AutoInfo | null,
 *   autoOznam: { z: boolean, k: boolean },
 *   autoOznamStav: 'uklada' | 'zakazane' | 'chyba' | null,
 *   klima: import('../shared/klima.js').KlimaStav | null,
 *   klimaNast: { ip: string },
 *   klimaSkript: import('../shared/nastavenie-klima.js').KlimaSkript,
 *   zasuvky: Record<string, import('../shared/zasuvka.js').ZasuvkaInfo>,
 *   behyDni: Record<string, number[]>,
 *   zasuvkaOznam: boolean,
 *   zasuvkaOznamStav: 'uklada' | 'zakazane' | 'chyba' | null,
 *   zasuvkaSkript: import('../shared/nastavenie-klima.js').KlimaSkript,
 *   vlastne: import('../shared/zasuvky.js').ZasuvkaInfo[] | null,
 *   zasuvkyUi: import('../shared/nastavenie-zasuvky.js').ZasuvkyUi,
 *   vlastnaSkript: import('../shared/nastavenie-klima.js').KlimaSkript,
 *   svetlo: import('../shared/svetlo.js').SvetloStav | null,
 *   svetloAdresa: string,
 *   svetloChyba: boolean,
 *   svetloKopia: import('../shared/svetlo.js').SvetloKopia,
 *   izba: import('../shared/izba.js').IzbaStav | null,
 *   izbaAdresa: string,
 *   izbaKopia: import('../shared/svetlo.js').SvetloKopia,
 *   izbaPohodlie: import('../shared/izba.js').Pohodlie,
 *   vonku: import('../shared/vonku.js').VonkuStav | null,
 *   vonkuKluc: string,
 *   vonkuKopia: import('../shared/nastavenie-vonku.js').VonkuKopia,
 *   vonkuText: string,
 * }} AppState
 * @typedef {ReturnType<typeof import('./store.js').createStore<AppState>>} Store
 */
/**
 * Krok navigácie, na ktorý sa dá vrátiť tlačidlom Späť: karta, otvorený panel veci a detail karty 7 dní.
 * Pri detaile dňa: listovanie po dňoch je stále ten istý krok, Späť z ktoréhokoľvek
 * dňa vráti do prehľadu. Obrazovka sprievodcu
 * nastavením aj s plochou panelov je krok tiež, takže Späť vracia o obrazovku sprievodcu. Okno sekcie
 * Appka (`sheet`) rovnako - Späť ho zavrie, a rozbalená sekcia karty Nastavenie (`fold`) - Späť ju zbalí. Otvorený detail spotrebiča na karte Teraz (`vec`)
 * a panel s vysvetlením nad jej dlaždicami (`chip`) Späť zavrie, rovnako vysvetlenie odznaku na karte Dnes (`trieda`). `dash` hovorí, že krok patrí prehľadu so stĺpcami
 * (dashboard): prepnutie stĺpca v ňom nie je nový krok a detail v ňom nepatrí len
 * stĺpcu, ktorý je práve aktívny. Mimo prehľadu v kroku nie je - položky histórie telefónu ostávajú, aké boli.
 * @typedef {{ panel: Panel, detail: WeekDetail | null,
 *   setup: import('../shared/setup.js').SetupStep | null, roof: number, sheet: AppSheet | null, fold: NsFold | null,
 *   vec: string | null, chip: TzChip | null, trieda: MzChip | null, dash?: true }} NavStep
 */

/**
 * Zbaliteľné sekcie karty Nastavenie, v poradí na karte. Rozbalená je najviac jedna.
 * Appka sa nezbaľuje: zdieľanie a vymazanie údajov sú samostatné položky pod nadpisom.
 */
export const NS_FOLDS = /** @type {Exclude<(typeof NASTAVENIE_SEKCIE)[number], 'appka'>[]} */ (
    NASTAVENIE_SEKCIE.filter((k) => k !== 'appka')
);

/**
 * Vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html): zoznam so stavom z Workera (web/zasuvky.js, null kým neprišiel),
 * zmena zoznamu v okne Zásuvky a príprava skriptu do otvorenej zásuvky.
 */
const vlastneStav = () => ({
    vlastne: /** @type {import('../shared/zasuvky.js').ZasuvkaInfo[] | null} */ (null),
    zasuvkyUi: /** @type {import('../shared/nastavenie-zasuvky.js').ZasuvkyUi} */ ({
        uklada: false,
        chyba: null,
        pridana: null,
        zmaz: null,
    }),
    vlastnaSkript: /** @type {import('../shared/nastavenie-klima.js').KlimaSkript} */ ({ stav: 'nic', text: '', schranka: false }),
});

/**
 * Voľby telefónu: ranné oznámenie, čo s oznámeniami telefón vie,
 * spotrebiče doma (Nastavenie › Čo máš doma) - s nimi ráta Plán dňa aj ranné oznámenie - a čo
 * človek zapol („Už beží“ v detaile spotrebiča, shared/bezi.js).
 * @param {{ oznamenia?: import('../shared/oznamenia.js').Oznamenia, oznamStav?: import('./oznamenia.js').OznamStav, doma?: string[],
 *   bezi?: import('../shared/bezi.js').Zapis[], bojlerOznam?: boolean,
 *   bojlerTerminOznam?: boolean, teplomer?: import('../shared/nastavenie-bojler.js').Teplomer, autoOznam?: { z: boolean, k: boolean }, klimaNast?: { ip: string },
 *   zasuvkaOznam?: boolean, izbaPohodlie?: import('../shared/izba.js').Pohodlie }} o
 */
const telefon = ({
    oznamenia = oznameniaDefault(),
    oznamStav = /** @type {import('./oznamenia.js').OznamStav} */ ('ok'),
    doma = domaDefault(),
    bezi = [],
    bojlerOznam = false,
    bojlerTerminOznam = false,
    teplomer = { on: false, ip: '' },
    autoOznam = { z: false, k: false },
    klimaNast = { ip: '' },
    zasuvkaOznam = false,
    izbaPohodlie = { ...IZBA.pohodlie },
}) => ({
    oznamenia,
    oznamStav,
    doma,
    bezi,
    // Či príde oznámenie o konci behu, ktorý človek práve zapísal (web/koniec.js) - len do obnovenia stránky.
    koniecOznam: /** @type {{ id: string, stav: 'ok' | 'zakazane' | 'chyba' } | null} */ (null),
    // Čas, ktorý človek nastavil v detaile spotrebiča a ešte neuložil (docs/navrhy/spotrebic-cas-nastavenie.html, A + D):
    // zvyšok programu v minútach (práčka, sušička) či minúta dňa zapnutia (umývačka). Platí len pre otvorený detail.
    vecNavrh: /** @type {{ id: string, min: number } | null} */ (null),
    // Bublina po „Nastaviť“ a „Nebeží“ (P1): spotrebič, deň, jeho behy pred zmenou (pre „Vrátiť“) a koniec po nej.
    vecBublina: /** @type {VecBublina | null} */ (null),
    // Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, B1): bublina na karte Teraz, raz ku každej pripomienke.
    cenyBublina: false,
    // Stav bojlera hlási Worker pri meraní; skript do zásuvky appka pripraví až na požiadanie.
    bojler: null,
    // Čo sa appka naučila z histórie (web/ucenie.js, shared/ucenie.js) - prepočíta sa raz za deň.
    ucenie: null,
    // Auto zo slnka dnes (web/auto-den.js): ranný odhad, po západe slnka skutočnosť.
    autoDen: null,
    // Nabíjanie auta z Durable Objectu účtu (web/auto-nabija.js, docs/navrhy/auto-nabija.html), oznámenia o ňom na tomto
    // telefóne a či sa práve ukladajú, alebo prečo nie.
    autoNabija: null,
    autoOznam,
    autoOznamStav: /** @type {'uklada' | 'zakazane' | 'chyba' | null} */ (null),
    bojlerSkript: /** @type {import('../shared/nastavenie-bojler.js').BojlerSkript} */ ({ stav: 'nic', text: '', schranka: false }),
    // Prepínač režimu v paneli Bojler dnes: ukladá sa, alebo sa uložiť nepodarilo.
    bojlerRezim: /** @type {'uklada' | 'chyba' | 'ulozene' | null} */ (null),
    // Hranica teploty v Nastavení (docs/navrhy/bojler-hranica.html): ukladá sa, alebo sa uložiť nepodarilo.
    bojlerHranica: /** @type {'uklada' | 'chyba' | null} */ (null),
    bojlerTermin: /** @type {'uklada' | 'chyba' | null} */ (null),
    // Oznámenia bojlera na tomto telefóne (web/bojler-oznam.js) a či sa práve ukladajú, alebo prečo nie.
    bojlerOznam,
    // Teplomer v bojleri (Nastavenie, docs/navrhy/bojler-teplota.html, N2): či ho človek má a jeho adresa. Heslo nie.
    teplomer,
    bojlerOznamStav: /** @type {'uklada' | 'zakazane' | 'chyba' | null} */ (null),
    // Oznámenie, že voda nestihne termín nahriatia (docs/navrhy/bojler-termin.html, P1), a či sa práve ukladá, alebo prečo nie.
    bojlerTerminOznam,
    bojlerTerminOznamStav: /** @type {'uklada' | 'zakazane' | 'chyba' | null} */ (null),
    // Klimatizácia Daikin (docs/navrhy/klima-daikin.html): stav z Durable Objectu účtu (web/klima.js), jej adresa v domácej sieti
    // (Nastavenie) a príprava skriptu na Shelly.
    klima: /** @type {import('../shared/klima.js').KlimaStav | null} */ (null),
    klimaNast,
    klimaSkript: /** @type {import('../shared/nastavenie-klima.js').KlimaSkript} */ ({ stav: 'nic', text: '', schranka: false }),
    // Spotrebiče na zásuvkách Shelly (docs/navrhy/pracka-zasuvka.html): stav zásuviek z Workera (s /bezi), oznámenie o konci
    // behu na tomto telefóne a či sa ukladá, a v Nastavení zvolený spotrebič a príprava skriptu do zásuvky.
    zasuvky: /** @type {Record<string, import('../shared/zasuvka.js').ZasuvkaInfo>} */ ({}),
    // Počty behov spotrebičov za 14 dní od Workera (`/bezi`, docs/navrhy/teraz-panely-zladenie.html).
    behyDni: /** @type {Record<string, number[]>} */ ({}),
    zasuvkaOznam,
    zasuvkaOznamStav: /** @type {'uklada' | 'zakazane' | 'chyba' | null} */ (null),
    zasuvkaSkript: /** @type {import('../shared/nastavenie-klima.js').KlimaSkript} */ ({ stav: 'nic', text: '', schranka: false }),
    ...vlastneStav(),
    // Svetlo Shelly (docs/navrhy/svetlo-shelly.html): stav žiarovky z Workera (web/svetlo.js), adresa s kľúčom, ktorú si
    // žiarovka nastaví ako Outbound WebSocket (Nastavenie › Čo máš doma), a či sa posledná zmena farby nedostala k svetlu.
    svetlo: /** @type {import('../shared/svetlo.js').SvetloStav | null} */ (null),
    svetloAdresa: '',
    svetloChyba: false,
    svetloKopia: /** @type {import('../shared/svetlo.js').SvetloKopia} */ ('nic'),
    // Teplomer v izbe Shelly H&T (docs/navrhy/teplomer-doma.html): posledné meranie s bodmi z Workera (web/izba.js), adresa
    // s kľúčom pre jeho Outbound WebSocket a hranice pohodlia mapy (Nastavenie, izba-v1).
    izba: /** @type {import('../shared/izba.js').IzbaStav | null} */ (null),
    izbaAdresa: '',
    izbaKopia: /** @type {import('../shared/svetlo.js').SvetloKopia} */ ('nic'),
    izbaPohodlie,
    // Teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html): posledné meranie z Workera (web/vonku.js), kľúč do
    // skriptu, či sa skript skopíroval a jeho text, keď schránka nie je.
    vonku: /** @type {import('../shared/vonku.js').VonkuStav | null} */ (null),
    vonkuKluc: '',
    vonkuKopia: /** @type {import('../shared/nastavenie-vonku.js').VonkuKopia} */ ('nic'),
    vonkuText: '',
});

/**
 * Karta Radar: čo si človek zvolil. Poloha na osi nie je v stave, patrí prehrávaču (web/radar-hrac.js).
 * `radarHotovo`: načítané je všetko a dá sa prehrávať, `radarBezModelu`: model sa pritom nenačítal,
 * `radarObnovuje`: ťuknutím spustená obnova ešte sťahuje, `radarMeska`: text bubliny o zastaranej snímke.
 * `rychlost` prehrávania je spoločná s posuvníkom dňa karty Dnes (docs/navrhy/dnes-prehravanie.html, R1).
 * @param {{ radarOblaky?: boolean, rychlost?: import('../shared/prehravanie.js').Rychlost }} ulozene
 */
const radarStart = ({ radarOblaky = true, rychlost = 1 }) => ({
    radarRozsah: /** @type {import('../shared/radar.js').RadarRozsah} */ ('2h'),
    radarOblaky,
    rychlost,
    radarHra: false,
    radarStav: /** @type {RadarStav} */ ('nacitavam'),
    radarHotovo: false,
    radarBezModelu: false,
    radarObnovuje: false,
    radarMeska: /** @type {string | null} */ (null),
});

/**
 * @param {Date} now
 * @param {{ saved: import('../shared/settings.js').Settings | null, site: import('../shared/config.js').Site | null,
 *   dayLog: import('../shared/daylog.js').DayLog,
 *   online: boolean, ranna: import('../shared/den-trieda.js').RannaTrieda | null,
 *   trasy?: import('../shared/trasy.js').UlozeneTrasy | null,
 *   pristup?: import('../shared/pristup.js').Odmietnutie | null,
 *   incoming?: import('../shared/settings.js').Settings | null, linkError?: import('../shared/settings.js').LinkError | null, look?: import('../shared/settings.js').Look,
 *   radarOblaky?: boolean, rychlost?: import('../shared/prehravanie.js').Rychlost, layout?: Layout, oznamenia?: import('../shared/oznamenia.js').Oznamenia,
 *   oznamStav?: import('./oznamenia.js').OznamStav, doma?: string[],
 *   bezi?: import('../shared/bezi.js').Zapis[], bojlerOznam?: boolean, bojlerTerminOznam?: boolean,
 *   teplomer?: import('../shared/nastavenie-bojler.js').Teplomer,
 *   autoOznam?: { z: boolean, k: boolean }, klimaNast?: { ip: string }, zasuvkaOznam?: boolean,
 *   izbaPohodlie?: import('../shared/izba.js').Pohodlie,
 *   pripojPamat?: import('../shared/zdroje.js').PripojPamat }} start
 *   uložené nastavenie, bez neho uložená poloha (appka počíta s typickou strechou v nej), denník výroby, internet, nastavenie
 *   z odkazu, ktoré appka ponúkne prevziať, vzhľad (tón hlášok, živá obloha), rozloženie a prístup
 *   k meraniu, ktorý výrobca odmietol (shared/pristup.js)
 * @returns {AppState}
 */
export function initialState(
    now,
    {
        saved,
        site,
        dayLog,
        online,
        ranna,
        trasy = null,
        incoming = null,
        linkError = null,
        look = DEFAULT_LOOK,
        layout = 'narrow',
        pristup = null,
        pripojPamat = {},
        ...phone
    },
) {
    const start = saved || (site ? typicalSettings(site) : emptySettings());
    /** @type {import('../shared/settings.js').Known} */
    const known = saved ? 'elektraren' : site ? 'poloha' : 'nic';
    return {
        now,
        // Appka sa otvára vždy na prvej karte (Teraz), nič na nej nie je otvorené. Smer posledného
        // prechodu medzi kartami (`panelDir`): 1 dopredu v poradí navigácie, -1 späť.
        ...panelChange(PANELS[0], PANELS[0]),
        layout,
        known,
        site: start.site,
        plant: start.plant,
        tariff: start.tariff,
        zdroj: start.zdroj,
        pristup,
        pv: null,
        // Kedy appka naposledy dokončila pokus o stiahnutie dát (web/refresh.js); 0 = ešte nie.
        pokusAt: 0,
        forecast: null,
        // Kým beží prvé načítanie, chýbajúce dáta nie sú chyba.
        loading: true,
        dayLog,
        // Trieda dňa, ktorú appka dnes videla ráno (shared/den-trieda.js); zapisuje ju obnova dát.
        ranna,
        // Trasy autom z domu pre plagát Štatistiky (shared/trasy.js); sťahuje ich časť Štatistika.
        trasy,
        weekDay: 0,
        weekHour: null,
        weekCell: null,
        domDnes: null,
        statsPeriod: /** @type {import('../shared/stats.js').StatsPeriod} */ ('dnes'),
        ...radarStart(phone),
        online,
        incoming,
        linkError,
        voice: look.voice,
        liveSky: look.liveSky,
        shareSettings: false,
        shareKiosk: false,
        sharePecat: null,
        shareKioskFail: false,
        // Neskoré časti appky (web/parts.js) zatiaľ nie sú načítané.
        parts: {},
        // Bublina, ktorú appka ešte neukázala: meranie sa práve pripojilo (web/setup-wiring.js), alebo
        // sa vrátilo z výpadku (shared/hlavicka.js, obnovaMerania).
        meranieBublina: /** @type {'' | 'pripojene' | 'obnovene'} */ (''),
        spatBublina: false,
        ...telefon(phone),
        // Sprievodca nastavením a rozpísané nastavenie. Bez polohy čaká na karte Nastavenie otázka
        // na ňu; appka sa aj tak otvára na svojej prvej karte, ktorá vedie do Nastavenia.
        ...setupInit(start, known, pripojPamat),
    };
}

/**
 * Zmena karty aj so smerom podľa poradia v navigácii. Zvolený deň, detail spotrebiča a vysvetlenie
 * patria karte Teraz, zvolený čas posuvníka a vysvetlenie odznaku karte Dnes a detail karte 7 dní - s kartou sa zatvoria.
 * @param {Panel} from @param {Panel} to
 */
export function panelChange(from, to) {
    return {
        panel: to,
        panelDir: /** @type {1 | -1} */ (PANELS.indexOf(to) < PANELS.indexOf(from) ? -1 : 1),
        mzCas: /** @type {number | null} */ (null),
        mzHra: false,
        tzVec: /** @type {string | null} */ (null),
        tzDen: 0,
        tzOziv: /** @type {import('../shared/oznamenia.js').Ciel | null} */ (null),
        tzChip: /** @type {TzChip | null} */ (null),
        mzChip: /** @type {MzChip | null} */ (null),
        weekDetail: /** @type {WeekDetail | null} */ (null),
        appSheet: /** @type {AppSheet | null} */ (null),
        nsOpen: /** @type {NsFold | null} */ (null),
        stavTip: false,
    };
}

/**
 * Ťuknutie na oznámenie: karta Teraz a ožije ikona dlaždice, ktorej sa oznámenie týka (docs/navrhy/oznamenia-animacie.html).
 * Čokoľvek bolo otvorené, zatvorí sa ako pri prechode na kartu.
 * @param {AppState} state @param {import('../shared/oznamenia.js').Ciel} ciel
 */
export function zOznamenia(state, ciel) {
    return { ...panelChange(state.panel, 'terazky'), tzOziv: ciel };
}

/**
 * Rozloženie podľa šírky okna (LAYOUT_PX): telefón a tablet na výšku, tablet na šírku, počítač.
 * @param {number} width šírka okna v px @returns {Layout}
 */
export function layoutOf(width) {
    return width >= LAYOUT_PX.wide ? 'wide' : width >= LAYOUT_PX.medium ? 'medium' : 'narrow';
}

/** Karty, ktoré široká obrazovka ukazuje naraz ako stĺpce prehľadu, zľava doprava. */
export const COLUMNS = /** @type {const} */ (['mozem', 'terazky', '7dni']);

/** Je karta stĺpcom prehľadu? @param {Panel} panel */
export const isColumn = (panel) => COLUMNS.some((c) => c === panel);

/**
 * Ukazuje appka prehľad so stĺpcami? Len na širšej obrazovke a len na kartách Môžem?, Teraz a
 * 7 dní - Štatistika a Nastavenie sú aj tam samostatná stránka. `panel` je potom aktívny stĺpec:
 * ten, ktorý vybrala navigácia alebo v ktorom človek naposledy niečo otvoril.
 * @param {Pick<AppState, 'layout' | 'panel'>} state
 */
export const dashboard = (state) => state.layout !== 'narrow' && isColumn(state.panel);

/**
 * Je karta na obrazovke? Na telefóne len vybraná, v prehľade všetky jeho stĺpce.
 * @param {Pick<AppState, 'layout' | 'panel'>} state @param {Panel} panel
 */
export const shows = (state, panel) => panel === state.panel || (dashboard(state) && isColumn(panel));

/**
 * Časti appky, ktorých kód sa nesťahuje pri štarte, ale až keď ich treba, alebo keď je prehliadač po
 * prvom vykreslení voľný (web/parts.js): karta 7 dní, Štatistika s plagátom a Nastavenie so
 * sprievodcom a ponukou prevziať nastavenie z odkazu. Úvodná karta, hlavička, navigácia a obloha
 * sú v jadre - prvé zobrazenie na ne nečaká.
 */
export const PARTS = /** @type {const} */ (['sedem', 'radar', 'statistika', 'nastavenie']);

/**
 * @typedef {(typeof PARTS)[number]} Part
 * @typedef {'ok' | 'chyba' | 'koniec'} PartState načítaná; nenačítala sa (dá sa stiahnuť znova a
 *   obnoviť stránku); nenačítala sa ani po obnovení v tejto karte prehliadača
 */

/** Časť appky, ktorej kód karta potrebuje (null = karta je v jadre). @param {Panel} panel @returns {Part | null} */
export const partOf = (panel) =>
    panel === '7dni' ? 'sedem' : panel === 'radar' || panel === 'statistika' || panel === 'nastavenie' ? panel : null;

/** Je kód karty načítaný? Kým nie je, karta sa neukáže prázdna - namiesto nej je hláška. @param {Pick<AppState, 'parts'>} state @param {Panel} panel */
export function ready(state, panel) {
    const part = partOf(panel);
    return !part || state.parts[part] === 'ok';
}

/**
 * Časti, ktoré obrazovka práve potrebuje: karty na obrazovke a ponuka prevziať nastavenie z odkazu
 * (patrí Nastaveniu).
 * @param {AppState} state @returns {Part[]}
 */
export function neededParts(state) {
    const shown = PANELS.filter((p) => shows(state, p)).map(partOf);
    return PARTS.filter((part) => shown.includes(part) || (part === 'nastavenie' && (!!state.incoming || !!state.linkError)));
}

/** @param {AppState} state @returns {NavStep} */
export function navStep(state) {
    return {
        panel: state.panel,
        detail: state.weekDetail,
        setup: state.setupStep,
        roof: state.setupRoof,
        sheet: state.appSheet,
        fold: state.nsOpen,
        vec: state.tzVec,
        chip: state.tzChip,
        trieda: state.mzChip,
        ...(dashboard(state) ? { dash: /** @type {const} */ (true) } : {}),
    };
}

/**
 * Rovnaký krok? V prehľade sú všetky stĺpce jedna obrazovka - prepnutie stĺpca nový krok nepridá.
 * @param {NavStep} a @param {NavStep} b
 */
export function sameNavStep(a, b) {
    return (a.panel === b.panel || (!!a.dash && !!b.dash)) && ROVNAKE_V_KROKU.every((k) => a[k] === b[k]);
}

/** Časti kroku, ktoré musia byť rovnaké, aby to bol ten istý krok. @type {(keyof NavStep)[]} */
const ROVNAKE_V_KROKU = ['detail', 'setup', 'roof', 'sheet', 'fold', 'vec', 'chip', 'trieda'];

/**
 * Detail z položky histórie. Patrí len karte 7 dní (v prehľade ktorémukoľvek stĺpcu - 7 dní je
 * vidieť vždy); položka zo skoršej verzie ho nemá.
 * @param {Panel} panel @param {boolean} dash @param {unknown} detail @returns {WeekDetail | null}
 */
const weekDetailOf = (panel, dash, detail) => ((panel === '7dni' || dash) && (detail === 'day' || detail === 'week') ? detail : null);

/**
 * Okno karty Nastavenie z položky histórie. Patrí len tej karte; položka zo skoršej verzie ho nemá.
 * @param {Panel} panel @param {unknown} sheet @returns {AppSheet | null}
 */
const appSheetOf = (panel, sheet) =>
    (panel === 'nastavenie' && (sheet === 'share' || sheet === 'reset' || sheet === 'odznova' ? sheet : nsOkno(sheet))) || null;

/**
 * Rozbalená sekcia karty Nastavenie z položky histórie. Patrí len tej karte; položka zo skoršej
 * verzie ju nemá - všetko je zbalené.
 * @param {Panel} panel @param {unknown} fold @returns {NsFold | null}
 */
const nsFoldOf = (panel, fold) => (panel === 'nastavenie' && NS_FOLDS.find((f) => f === fold)) || null;

/**
 * Otvorený detail spotrebiča z položky histórie. Patrí len karte Teraz (v prehľade ktorémukoľvek
 * stĺpcu - Teraz je vidieť vždy); položka zo skoršej verzie ho nemá, cudzia vec nie je.
 * @param {Panel} panel @param {boolean} dash @param {unknown} vec @returns {string | null}
 */
const tzVecOf = (panel, dash, vec) =>
    ((panel === 'terazky' || dash) &&
        (MOZEM_ITEMS.find((i) => i.id === vec)?.id ??
            (vec === 'zasuvky' || klucOkna(typeof vec === 'string' ? vec : null) ? String(vec) : null))) ||
    null;

/**
 * Otvorený panel Elektrina teraz, Svetlo či Vonku z položky histórie. Patrí karte Teraz ako Plán dňa; položka zo skoršej verzie
 * ho nemá a panel vysvetlenia riadku nad dlaždicami (`stav`, `siet`) už nie je. @param {Panel} panel @param {boolean} dash
 * @param {unknown} chip @returns {TzChip | null}
 */
const tzChipOf = (panel, dash, chip) =>
    (panel === 'terazky' || dash) && (chip === 'tok' || chip === 'svetlo' || chip === 'vonku') ? chip : null;

/**
 * Otvorená bublina poľa karty Dnes z položky histórie. Patrí karte Dnes (v prehľade ktorémukoľvek
 * stĺpcu); položka zo skoršej verzie ho nemá. @param {Panel} panel @param {boolean} dash @param {unknown} trieda @returns {MzChip | null}
 */
const mzChipOf = (panel, dash, trieda) => ((panel === 'mozem' || dash) && MZ_CHIPS.find((c) => c === trieda)) || null;

/** Polia karty Dnes s bublinou. @type {readonly MzChip[]} */
const MZ_CHIPS = ['dnes', 'zajtra', ...BUBLINY];

/**
 * Obrazovka sprievodcu a plocha z položky histórie. Položka zo skoršej verzie sprievodcu nepozná -
 * chýbajúci krok je prehľad karty. Cudzia hodnota je null.
 * @param {unknown} setup @param {unknown} roof
 * @returns {{ setup: import('../shared/setup.js').SetupStep | null, roof: number } | null}
 */
function setupPlaceOf(setup = null, roof = 0) {
    const s = setup === null ? null : SETUP_STEPS.find((x) => x === setup);
    if (s === undefined || !Number.isInteger(roof) || /** @type {number} */ (roof) < 0) return null;
    return { setup: s, roof: /** @type {number} */ (roof) };
}

/**
 * Prehľad so stĺpcami z položky histórie. Poznajú ho len jeho karty; položka zo skoršej verzie ho nemá.
 * Vracia časť kroku: `{ dash: true }`, inak nič. @param {Panel} panel @param {unknown} dash @returns {{ dash?: true }}
 */
const dashOf = (panel, dash) => (dash === true && isColumn(panel) ? { dash: true } : {});

/**
 * Krok z hodnoty v položke histórie (`step` alebo `prev`). Cudzia hodnota je null a Späť sa
 * pri nej správa ako predtým - odíde zo stránky.
 * @param {unknown} raw @returns {NavStep | null}
 */
export function navStepOf(raw) {
    // Položka zo skoršej verzie appky mala za krok len kartu.
    if (typeof raw === 'string') raw = { panel: raw };
    if (!raw || typeof raw !== 'object') return null;
    // Panel veci karty Môžem? (`item`) zanikol s jej dlaždicami, Plán dňa (`plan`) a zoznam pod grafom
    // (`legend`) s prestavbou karty Teraz; položka, ktorá ich ešte nesie, vráti len kartu. Zvolený čas
    // v grafe (`preview`) krokom býval a panel s grafom dňa karty Dnes (`graf`) zanikol - položka, ktorá ich nesie,
    // vráti kartu bez nich.
    const { panel, detail, setup, roof, sheet, fold, vec, chip, trieda, dash } =
        /** @type {{ panel?: unknown, detail?: unknown, setup?: unknown, roof?: unknown,
         *   sheet?: unknown, fold?: unknown, vec?: unknown, chip?: unknown, trieda?: unknown, dash?: unknown }} */ (raw);
    const p = PANELS.find((x) => x === panel);
    const place = setupPlaceOf(setup, roof);
    if (!p || !place) return null;
    const d = dashOf(p, dash);
    const inDash = !!d.dash;
    return {
        panel: p,
        detail: weekDetailOf(p, inDash, detail),
        ...place,
        sheet: appSheetOf(p, sheet),
        fold: nsFoldOf(p, fold),
        vec: tzVecOf(p, inDash, vec),
        chip: tzChipOf(p, inDash, chip),
        trieda: mzChipOf(p, inDash, trieda),
        ...d,
    };
}

/** Krok, na ktorom položka histórie stojí. @param {unknown} raw */
export const navStepFrom = (raw) => navStepOf(raw && typeof raw === 'object' ? /** @type {{ step?: unknown }} */ (raw).step : null);

/** Krok, z ktorého sa do položky histórie prišlo. @param {unknown} raw */
export const navPrevFrom = (raw) => navStepOf(raw && typeof raw === 'object' ? /** @type {{ prev?: unknown }} */ (raw).prev : null);

/**
 * Návrat na krok z histórie (tlačidlo Späť): karta, detaily a panely tak, ako boli; detail dňa na dni, kde sa naposledy
 * stálo. Úprava jedného kroku sprievodcu končí zhrnutím alebo prehľadom - návrat na ne ju ukončí.
 * Návrat v prehľade na krok prehľadu nechá aktívny stĺpec, aký je - stĺpec nebol krokom.
 * @param {AppState} state @param {NavStep} step
 */
export function navChange(state, step) {
    const endsEdit = step.setup === null || step.setup === 'suhrn';
    const panel = !!step.dash && dashboard(state) ? state.panel : step.panel;
    return {
        ...panelChange(state.panel, panel),
        // Krok späť na tej istej karte (zatvorenie panelu) nechá čas posuvníka karty Dnes, iná karta ho vráti na teraz.
        mzCas: panel === state.panel ? state.mzCas : null,
        mzHra: panel === state.panel ? state.mzHra : false,
        weekDetail: step.detail,
        setupStep: step.setup,
        setupRoof: step.roof,
        appSheet: step.sheet,
        nsOpen: step.fold,
        tzVec: step.vec,
        // Zatvorenie detailu spotrebiča či vysvetlenia (krok späť na tej istej karte) nechá zvolený deň.
        tzDen: panel === state.panel ? state.tzDen : 0,
        tzChip: step.chip,
        mzChip: step.trieda,
        ...(endsEdit ? { setupReturn: /** @type {null} */ (null) } : {}),
    };
}
