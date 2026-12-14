# To do later

Jediné miesto pre otvorené a odložené témy. Keď sa niečo odloží, patrí sem. Keď sa to urobí,
riadok sa zmaže (história ostáva v gite). Dátum = kedy sa téma odložila.

## Pred vydaním do Google Play / App Store

Odložené 22. 10. 2026. Zdieľanie nastavenia elektrárne musí v appke z obchodu fungovať bezchybne.

- **Odkazy otvárajú appku** (App Links / Universal Links): overovacie súbory musia byť na koreni domény,
  na `rastislavsk.github.io/ray-mon/` to nejde → vlastná doména alebo repozitár `rastislavsk.github.io`.
  Bez toho sa odkaz s nastavením otvorí v prehliadači a nastavenie sa uloží tam, nie do appky.
- **Vlastná doména** (z auditu 12. 11. 2026, bod 5).
- **„Zdieľať appku“** má viesť na adresu, ktorá otvorí appku, inak stránku s odkazmi do obchodov.
- **Google Play TWA** potrebuje `assetlinks.json` na koreni domény (to isté obmedzenie).
- **Apple:** tenký web obal riskuje zamietnutie (4.2), dve appky ako spam (4.3) → jedna appka.
- **Zásady ochrany údajov** – v obchodoch povinné (audit 12. 11. 2026, bod 1).
- **Licencie dát** – overiť podmienky počasia (Open-Meteo, DWD ICON-EU), radaru (OPERA) a uvedenie
  zdroja pri komerčnej/obchodnej distribúcii. (Hviezdy: BSC5 cez NASA HEASARC, vyriešené.)
- **Pozadie pod stavovým riadkom na Androide** (29. 10. 2026): webová appka pod stavový riadok kresliť
  nesmie, PR #388 ho len zafarbí. V TWA overiť edge-to-edge. Kód je pripravený (`viewport-fit=cover`,
  odsadenie o `safe-area-inset-top`). Na iPhone už funguje.
- **Limit účtu Huawei:** appka a prehliadač vo WhatsAppe sa oň delia (iné úložisko); riešenie len cache
  vo Workeri, čo porušuje „Worker nič neukladá“.
- **Widget na plochu** (25. 10. 2026): zatiaľ nie, kvôli dvom verziám (web + natívny obal). PWA skutočný
  widget nemá. Možnosti: manifest `shortcuts` + odznak; Scriptable/KWGT nad `/widget` vo Workeri;
  TWA + Glance (Android); Capacitor/Swift + WidgetKit (iOS). Každá potrebuje `/widget` s výpočtom
  v `shared/`, nastavenie cez `#nastavenie=…` a narazí na limit Huawei.

## S termínom – vrátiť sa k tomu

Odložené 19. 11. 2026 pri návrhu učenia Plánu dňa z histórie (`docs/navrhy/plan-dna-zive-data.html`,
`docs/navrhy/plan-dna-ucenie.html`). Termín je odhad, kedy bude dosť dát. Na každý je nastavená pripomienka
(naplánovaná úloha na claude.ai, beží v cloude).

- **11. 1. 2027 – Kontrola plánu (f):** porovnať plánovaný podiel slnka s tým, čo beh naozaj dostal (história behov
  - meranie), a podľa toho doladiť rezervu na mrak (`DEN_TRIEDA.reserve`, `PLAN_DNA.zoSiete`). Treba ~6 týždňov
    behov a opravenej predpovede.
- **1. 2. 2027 – Programy spotrebičov (d) a kedy spúšťaš (e):** z histórie behov a elektromera naučiť skutočnú
  dĺžku a odber programov (`runMin`, `runKwh`, ohrevy) a okná, keď domácnosť spotrebiče naozaj púšťa. Pozor:
  hodinové súhrny na odber programu nestačia, treba 5-minútové meranie okolo behov. Bod e mení radu, preto najprv
  mockup.
- **1. 3. 2027 – Model M2:** nad tými istými dátami (už 3+ mesiace a prechod zimy do jari) skúsiť malú lineárnu
  regresiu (hodina, výška slnka, oblačnosť, teplota, deň v týždni) a porovnať s tabuľkami M1 spätným testom.
  Nasadiť, len ak je zreteľne presnejšia.

## Funkcie na neskôr

- **Plán bojlera M2 často mení úseky** (9. 12. 2026, po PR #614 a #623): 9. 12. sa dnešné úseky plánu do 14:26 zmenili
  29-krát. Násobok opravy predpovede (`bkr:`, `ucOpravu`) pri polooblačnom ráne skákal 0,08 – 1,43 - každé 5-minútové
  meranie Huawei ho posunie o polovicu (`BOJLER_M2.korekciaUcenie` 0,5) a kľúč plánu sa mení po krokoch 0,25
  (`korekciaKrok`); hodnoty okolo 0,625 padajú raz na 0,5 a raz na 0,75 (8:39 a 8:41 plán dvakrát prepísal). Správaniu to
  zatiaľ nevadí: stabilita plánu (`stabilMin` 3, `startDoMin` 7) zastavila štart v druhej polovici štvrťhodiny, krátke
  ohrevy 8:30 – 8:39 a 9:15 – 9:23 skončili skutočným mrakom (zo siete nehrial), 9:41 – 10:48 hrial takmer celý zo slnka
  a vo VT zo siete nič. Dôvod `bezSlnka` nenastal ani raz - oprava predpovede slnečnú štvrťhodinu vždy vyhodila skôr.
  Panel Bojler dnes sa preto ťažko číta (plán sa hýbe). Možnosti na neskôr: menší krok učenia (0,3), hysteréza
  zaokrúhlenia násobku, prepočet plánu len pri zmene o viac ako jeden krok, alebo prechod na riadenie len podľa
  Nastavenia (možnosť 1 v `docs/navrhy/bojler-overenie-slnka.html`). Najnižšia teplota je u nás nastavená na 40 °C
  (zámer). Logy: Workers Observability, riadok `historiaM2` (od #623 aj `nast`), vydrží 3 dni.
- **Presnejšia predpoveď výroby pre bojler s termínom** (28. 11. 2026): bojler musí byť nahriaty do času z Nastavenia
  a hreje podľa predpovede, tarify a skutočného prebytku (`docs/navrhy/bojler-termin.html`, L3). Čím presnejšia
  predpoveď, tým menej zbytočného ohrevu zo siete. Vlastná session, po zavedení termínu.
- **Cieľ termínu bojlera podľa termostatu** (30. 11. 2026, možnosť 3): cieľ termínu = nižšia z hodnôt hranica „Hriať do“
  a naučená teplota, pri ktorej vypína termostat (z úsekov ohrevu, kde relé ostalo zapnuté a príkon klesol). Termostat
  vypínajúci pod hranicou potom nespôsobí cyklovanie relé, a termín by mohol znova dohriať vodu, ktorá cez deň vychladla.
  Teraz platí možnosť 1 (`nahriata` v `DenTerminu`): po dnešnom nahriatí už do polnoci nič zo siete. Riziko hlavne v zime:
  po poobednom sprchovaní nemusí byť večer dosť teplej vody, slnko ju nedohreje (v lete prebytkov stačí). Nevýhody: učí
  sa až z viacerých dní, zložitejšie; treba vyriešiť, kedy po nahriatí znova dohrievať (napr. pod hranicou o viac než
  `BOJLER.vodaHystC` pred termínom či večer).
- **Učenie aj bez Huawei Northbound** (19. 11. 2026): návrh `docs/navrhy/plan-dna-ucenie.html` počítal s tým, že pri
  kiosku FusionSolar sa appka naučí aspoň opravu predpovede z krivky dňa v telefóne. Zatiaľ sa učí len z histórie
  z Workera, ktorú má iba Northbound. Doplniť: telefón si k snímke predpovede pripíše výrobu po hodinách z krivky dňa.
- **Spoločné behy spotrebičov aj bez Huawei Northbound** (22. 11. 2026): „Už beží“ sa medzi telefónmi
  domácnosti zdieľa cez objekt účtu Huawei (`UcetHuawei`, možnosť A). Pri inom zdroji merania (kiosk FusionSolar,
  iné meniče) taký objekt nie je a každý telefón si behy drží sám. Doplniť, napr. samostatnú „domácnosť“
  s kódom na spárovanie (možnosť B: vlastný Durable Object, párovanie cez QR).
- **Riadenie klimatizácie a celého domu** (26. 11. 2026, doplnené 10. 12. 2026): klimatizácia Daikin Sensira (BRP069B4X,
  lokálne API) sa zatiaľ len sleduje. Cieľ: človek si nastaví teplotu v izbe a hysterézu, appka podľa teplomera v izbe
  (Shelly H&T) riadi Daikin (nastavená teplota, otáčky). Možnosti na návrh: R1 zapínať a vypínať (invertoru neprospieva),
  R2 posúvať nastavenú teplotu Daikinu - kaskáda, kompresor riadi Daikin sám (odporúčané), R3 R2 + predkúrenie zo slnka
  (teplo do domu ako do batérie, kúrenie v Pláne dňa ako bojler M2). Zápis do Daikinu musí robiť skript na Shelly (Worker
  na domácu sieť nevidí), Worker rozhoduje o cieli, skript drží poistku aj bez internetu (ako `strazVodu`); keď teplomer či
  Worker mlčí, vrátiť Daikinu pôvodnú nastavenú teplotu. Teplomer na batérii hlási až zmenu 0,5 °C či raz za 2 h - na
  reguláciu USB alebo nižší prah. Aktualizácia firmvéru adaptéra môže lokálne API zrušiť.
- **Učenie klímy s teplotou v izbe - V4** (10. 12. 2026, `docs/navrhy/ucenie-klima.html`, sekcia 5; pozrieť okolo 24. 12. 2026): od 10. 12. sa zbiera teplota izby po hodinách (`dn` v objekte `Izba`, `dniIzby`) a nastavená teplota
  Daikinu (`s` v `kh:`). Keď bude aspoň 14 dní s teplomerom a pár dní s inou teplotou doma, učiť kúrenie z rozdielu izba
  − vonku; Plán dňa do budúcna s bežnou teplotou izby, pri riadení appkou s cieľom z Nastavenia. Treba spojiť objekt
  `Izba` s učením v `UcetHuawei` (iný Durable Object).
- **Klíma: strop a základ pri skutočnom mraze a teple** (10. 12. 2026, `docs/navrhy/ucenie-klima.html`, sekcia 6, S3;
  pozrieť pri prvom dni pod −8 °C a na jar nad 8 °C): model sa učil len na dňoch −6 až +1 °C. Strop pod −6 °C je odhad
  z tabuľky (prepočet na triedu 50) zdvihnutý nameranou hodinou; používateľ zažil −12 °C, keď išla naplno a dokurovalo sa
  olejovými radiátormi (tie sú v dome, nie v klíme). Základ 9,5 °C (pri 10 °C nekúri) spresnia teplejšie dni. D - námraza
  podľa vlhkosti (COP a strop podľa vlhkého teplomera zo Stullovho vzorca) som 10. 12. vyskúšal: chyba 2,16 → 2,13 kWh, v šume
  13 dní (vlhkosť stále okolo 85 %, vlhký teplomer je len posun o 1,3 °C, ten zoberie základ), preto sa nepoužíva. Od 10. 12.
  sa vlhkosť zbiera (B): predpoveď ťahá `relative_humidity_2m` a snímka predpovede dňa má `v` (% po hodinách, `hs:`
  vo Workeri). Vyhodnotiť, keď budú mrazivé dni s rôznou vlhkosťou (suchý mráz oproti hmle).
- **Teplota vonkajšej jednotky pri vypnutej klíme** (10. 12. 2026, `docs/navrhy/ucenie-klima.html`, T3): overené 14. 12. 2026 -
  vypnutá klíma drží poslednú hodnotu `otemp` (16 min na 5 °C, po zapnutí hneď 3 °C; adaptér hlási po celých stupňoch).
  Opravené možnosťou 1: teplota dňa len z bodov zapnutej klímy (`bodyPoDnoch` v `shared/klima.js`). Keď bude veľa dní
  bez čidla (jar, klíma stojí), záloha T4 = spätná teplota z Open-Meteo (`past_days`) pribalená k existujúcemu dopytu,
  pozor na limit 429. Dlaždica a panel Klíma pri vypnutej klíme teploty z čidiel neukazujú (pomlčka, graf sa preruší).
- **Zmazať `historia-v1`** (24. 11. 2026): model učenia počíta Worker (`docs/navrhy/ucenie-vo-workeri.html`),
  `historia-v1` už len číta telefón bez modelu od Workera. Po pár týždňoch zmazať `HISTORIA_STORAGE_KEY` a jeho čítanie.
  `/historia` ostáva - appka si ňou večer berie dnešné hodiny domu pre auto zo slnka (`docs/navrhy/auto-mimo-planu.html`).
- **Učenie domu bez nabíjania auta** (24. 11. 2026): naučená spotreba domu po hodinách (`domDna` v `shared/ucenie.js`)
  berie aj hodiny, keď sa nabíjalo auto - priemer je potom orezaný na `PLAN_ZIVE.domMax`, ale aj tak vyšší. Večerný prepis
  auta zo slnka (`domDnes`) také hodiny vynechá; učenie zatiaľ nie. Keď appka bude vedieť o nabíjaní (alebo hodina nad
  `domMax`), vynechať ich aj z učenia.
- **Auto zo slnka v rannom oznámení** (24. 11. 2026): oznámenie auto nespomína (`docs/navrhy/auto-mimo-planu.html`).
  Ak bude treba, veta „Auto zo slnka ~70 km.“ - service worker by ju musel rátať sám (`swInput`).

- **Dážď a sneh v ikonách počasia** (18. 11. 2026): sada má len jasno / polojasno / zamračené.
  Predpoveď zrážky po hodinách už sťahuje. Treba nakresliť ikony a pravidlo, kedy je deň „daždivý“
  či „snežný“; naraz na karte 7 dní aj v páse dní na karte Teraz.
- **Mapa Radaru širšia** (7. 11. 2026): výrez blokov okolo polohy je dočasný, prerobiť na možnosť B
  alebo C z `docs/navrhy/radar.html`.
- **Satelit na Radare** (8. 11. 2026, nechané bez zmeny): EUMETView WMS `view.eumetsat.int/geoserver/wms`,
  bez poplatkov, CORS `*`, limit 20 dopytov v okne. MTG `mtg_fd:vis06_hrfi` (deň) a `mtg_fd:ir105_hrfi`
  (aj noc), raz za 10 min, oneskorenie ~20 min, výrez ~200 kB. Licenčné podmienky EUMETSAT neprečítané.
  Rozlíšenie dažďa sa dá zvýšiť z 2 km na 1 km (`zmensenie` v `RADAR`).
- **Graf dňa na Teraz pre ľudí, čo nečítajú grafy** (1. 11. 2026, bez výberu): `docs/navrhy/teraz-obraz-dna.html`
  (A stuha dňa, B plán na dráhe s kapsulami). Mockupy na vetve `claude/teraz-obraz-dna`.
- **Karta Dnes a ranné oznámenie nepoznajú núdzové časy** z karty Teraz – zladiť.
- **Sušička „zapni teraz“ pri možno suchom praní** (27. 11. 2026): overiť v `zs:` / `bz:`, či zásuvka nerozdelila jedno
  pranie na dva behy. Návrh textov dlaždíc zamietnutý 28. 11. 2026; čas umývačky 19:30 je pri tarife Dvorany správny.
- **Koniec behu zo zásuvky Shelly mešká** (3. 12. 2026): práčka doprala 18:14, appka to vedela až o ~18:44 - beh 28 min
  bol pod 0,7 typickej dĺžky, preto čakal 30 min (`vBehu` v `shared/zasuvka.js`). Dočasne sa zbiera priebeh príkonu
  (`priebehZasuvky` vo `worker/src/ucet.js`: riadok `zasuvka` v logu, priebehy behov v KV `ODBERY` pod `zp:` na 21 dní,
  `npx wrangler kv key list --binding ODBERY --prefix zp: --remote`). Vyhodnotené 7. 12. (14 behov), 10. 12. zvolené
  2a + 4 (`najkratsiBeh`, `ZASUVKA.koniecW`). Do ~17. 12. 2026 z nových `zp:` overiť, že sa žiadne pranie nerozdelilo
  (rezerva práčky: pauza v 15. min, hranica 0,7 × najkratší ≈ 17,5 min), potom dočasný zber aj s `zpb:` zmazať.
  Od 3. 12. 2026 jeden skok nad prahom pauzu nepreruší (`ZASUVKA.drzanie`) a beh bez `minEnergia` sa zahodí
  (`falosny` v `zp:`) - pri vyhodnotení overiť aj prah 10 % `runKwh` (studené pranie, krátky program umývačky).
- **Mapa Radaru na širokej obrazovke prekrýva navigáciu** (zistené pri audite, neopravené).

## Overiť na telefóne alebo na skutočných dňoch

- Ranné oznámenie a karta Teraz s rovnakými časmi (O2, 24. 11. 2026): zrkadlo sa zapíše až po otvorení novej appky.
  Pásik s červenou časťou (VT).
- Auto zo slnka (24. 11. 2026, `docs/navrhy/auto-mimo-planu.html`): ranné číslo cez deň stojí, po západe slnka sa raz
  prepíše („dnes naozaj“); porovnať s tým, čo by naozaj dala strecha. Minimum nabíjačky 4,1 kW (3 fázy) - overiť.
- Scéna toku energie (17.–18. 11.): dom na kopci, počasie za scénou, impulzy, svietiace okná.
- Bublina Dnes zo strechy (PR #495).
- Bojler na prebytky: zapnutie na slnku.
- Bojler – jedno zariadenie (24. 11. 2026): po vložení nového skriptu do zásuvky panel Bojler dnes ukazuje rozumné
  hodnoty a Shelly 1 Gen3 dostáva 409.
- Km autom v Štatistike (PR #469, #470).
- Karta Graf dňa – variant D (PR #458).
- Teraz ako týždeň; prah `TYZDEN.minPodiel` (25 %) na skutočných dňoch.
- Hlášky celého dňa: rezerva 2/3 (PR #374).
- Dážď v štyroch silách pri skutočnom daždi (PR #420).
- Východná obloha a skutočný Mesiac (PR #439).
- Ťuknutie na oznámenie pri zatvorenej appke (PR #440); Pripomeň.
- Appka pod CSP (Radar, oznámenia) a zdieľanie s meraním na druhom telefóne do 7 dní.
- Radar: prvé otvorenie bez cache na mobilných dátach, skutočný dážď a búrky, čas oblakov na S22.
