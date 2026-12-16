# Návrhy

Zmrazené snímky klikacích návrhov k témam, o ktorých sa rozhodovalo.

**Sú to samostatné súbory, nie časť appky.** Nič z nich neimportuje `shared/` ani `web/`;
majú vlastnú kópiu farieb a rozmerov, aby sa dali otvoriť samostatne a aby ich zmena nikdy
nepohla appkou. Keď sa niektorý návrh nakóduje, tieto súbory ostávajú tak, ako sú —
dokumentujú, ako sa rozhodovalo, nie ako appka vyzerá dnes.

Otvoriť sa dajú priamo dvojklikom, alebo cez `npm run serve` na
`http://localhost:8080/docs/navrhy/`.

## Čo je čo

| Súbor                          | Téma                                                                                                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nahlad-casu-umiestnenie.html` | Karta Spotrebiče — kam s bublinou náhľadu času: dnešný stav vs. tri umiestnenia                                                                            |
| `nahlad-casu-variant-b.html`   | Rozpracovanie zvoleného variantu B: prívesok, zárez, obežnica                                                                                              |
| `radar.html`                   | Karta Radar — klikací mockup zo skutočných dát, zdroje dažďa, oblakov a mapy, výsledky skúšky a merania na S22                                             |
| `7dni-mobil.html`              | Karta 7 dní na mobile — dnešný stav vs. tri návrhy menej detailného prehľadu (A, B, C)                                                                     |
| `7dni-bez-hintu.html`          | Karta 7 dní na mobile — čo s miestom po pätke „Ťuknite na deň“ (A: bublina, B: pätka)                                                                      |
| `7dni-farby-dni.html`          | Karta 7 dní — akou logikou zafarbiť výrobu po dňoch (A: z najlepšieho dňa, B: z jasnej oblohy, C: sýtosť)                                                  |
| `7dni-priebeh-dna.html`        | Detail dňa (súčasná appka) – namiesto grafu: hodiny (A), časti dňa (B), oblúk slnka (C); `?den=premenlivy`                                                 |
| `7dni-priebeh-dna-2.html`      | Detail dňa – oblačnosť a kedy zapnúť spotrebiče: panoráma oblohy (D), deň ako kalendár (E)                                                                 |
| `7dni-priebeh-dna-3.html`      | Detail dňa – D2: panoráma so značkami ✓ ◐ ✕, „teraz“ a bublinou (zamietnuté ako príliš detské)                                                             |
| `7dni-priebeh-dna-4.html`      | Detail dňa – D3 (vybraný): okno na spotrebiče, časová os oblačnosť / výroba / pás spotrebičov                                                              |
| `nastavenie-sprievodca.html`   | Karta Nastavenie — sprievodca nastavením elektrárne v šiestich krokoch (16 obrazoviek, klikací telefón)                                                    |
| `tarify-vlastne-pasma.html`    | Vlastné tarifné pásma — logika (cena × slnko), sprievodca Tarifa, ciferník A vs. B, texty a postup                                                         |
| `statistika-uspory.html`       | Nová karta Štatistika — výroba a jej hodnota: počítadlo (A), hodnota dňa (B), týždeň a návratnosť (C)                                                      |
| `karta-mozem.html`             | Nová karta Môžem? pre rodinu – odpovede (A), stories (B), plagát so suchým humorom (C, vybraný)                                                            |
| `mozem-co-mozem.html`          | Karta Môžem? – blok „Čo môžem“ o krok ďalej: riadok + obrazovka (A, vybraný), panel (B), tlačidlo (C)                                                      |
| `mozem-co-mozem-c.html`        | Obrazovka „Čo môžem“ (súčasná appka) – skupiny podľa času (A), dlaždice (B), pás dneška a dlaždice (C, vybraný)                                            |
| `mozem-skupiny.html`           | Karta Môžem? (nová appka) – „Čo môžem“ v štyroch skupinách: dlaždice (A), časová os (B)                                                                    |
| `nahlad-casu-graf.html`        | Graf dňa (nová appka) – čo ukázať pri náhľade času: len čas v štítku (A), čas pri čiare (B, vybraný), v nadpise (C)                                        |
| `teraz-v-grafe.html`           | Graf dňa (nová appka) – „teraz“ bez zvislej čiary: len bod (A), bod a stlmená minulosť pásu (B, vybraný)                                                   |
| `prve-otvorenie-poloha.html`   | Prvé otvorenie bez ukážky Londýna: najprv poloha, potom panely alebo „Teraz nie“ so sivými kartami                                                         |
| `meranie-cez-api.html`         | Živé meranie aj cez API výrobcu meniča – výber značky, prihlásenie, overenie hneď, zoznam značiek a bezpečnosť                                             |
| `meranie-pristup-neplati.html` | Keď výrobca prístup k meraniu prestane prijímať: hláška s dôvodom podľa značky, pripojiť znova, Deye pred vypršaním                                        |
| `meranie-mlci.html`            | Krok 2: meranie, ktoré mlčí – ciferník a Môžem? počítajú z krivky dňa, nie zo starého čísla                                                                |
| `jeden-zoznam-veci.html`       | Krok 3: jeden zoznam vecí s bojlerom – piata dlaždica cez celú šírku, bublinka na Terazky, Spotrebiče v Oblohe                                             |
| `teraz-radikalne.html`         | Karta Teraz – radikálne prestavby: v rámci polí (1), voľná ruka s dlaždicami (2), bez grafu s osou a dlaždicami (3)                                        |
| `teraz-navrh-2.html`           | Návrh 2 do hĺbky – dlaždice, skupiny, detail spotrebiča a ťah po čase v karte Deň (A pás, B pás aj krivka, C graf), karta Deň s oblohou zvoleného času     |
| `poloha-bez-panelov.html`      | Krok 4: poloha bez panelov – súčasná appka odpovedá z typickej strechy, jantárový pás „Hádam podľa suseda“ (A)                                             |
| `statistika-ako-suhrn.html`    | Karta Štatistika v oboch appkách ako súhrn: plagát, Dnes/Mesiac/Rok/Spolu, riadky 01–05; zdieľanie do story sa ruší                                        |
| `odkaz-verzia.html`            | Verzia odkazu s nastavením – appka povie, prečo odkaz neprevezme (poškodený, z novšej verzie); pravidlo A                                                  |
| `smer-b-obloha.html`           | Nový dizajn „Živá obloha“ (smer B, vybraný 2. 10. 2026): všetkých 5 kariet, detail týždňa, desktop, widget, pravidlá                                       |
| `jedno-jadro-dva-kabaty.html`  | Obe appky natrvalo (22. 10. 2026): pravidlo jadro × kabát, deväť rozdielov, tri zjednotenia (všetky A)                                                     |
| `mozem-zoznam.html`            | Čo môžem (súčasná appka) ako zoznam s hláškami jadra namiesto dlaždíc: tmavé riadky (A), zelené riadky (B)                                                 |
| `terazky-ako-obloha.html`      | Terazky podľa Teraz z Oblohy: len pás odporúčaní pod ciferníkom (B), celá karta s grafom dňa (A); farby súčasnej                                           |
| `terazky-casova-os.html`       | Terazky / Teraz s časovou osou: A, B, C; oblačnosť pruhom (C1) či heatmapou (C2); C2 s výplňou nad hranicou (vybraný)                                      |
| `bodka-merania.html`           | Bodka pri čase v oboch appkách = stav merania; zastarané: bez spojenia, menič mlčí, menič spí; kruh v navigácii (B)                                        |
| `nastavenie-zjednotenie.html`  | Karta Nastavenie v oboch appkách z jedného modelu (C): poradie, texty, Čo máš doma, Vzhľad v súčasnej (A–F)                                                |
| `plan-dna-zajtra.html`         | Plán dňa (Obloha) večer, keď dnes nič nejde na slnko: os sa prepne na zajtra (1), jedna os cez noc (2)                                                     |
| `teraz-bez-grafu.html`         | Karta Teraz bez grafu dňa: 6 návrhov a posudok; príbeh dňa (A), hodiny okolo teraz (B) – zamietnuté, chce obraz                                            |
| `teraz-obraz-dna.html`         | Karta Teraz – obraz dňa namiesto grafu: 8 vizuálnych variantov a posudok; stuha dňa (A), plán na dráhe (B)                                                 |
| `bojler-prebytky.html`         | Bojler na prebytky (Huawei elektromer + skript v Shelly): prahy 2,3 / 2,0 so simuláciou dňa, dlaždica len stav (A), pás dňa a zapnutia v paneli            |
| `teraz-tok-energie.html`       | Karta Teraz – animácia toku slnko → dom → sieť namiesto čísla kW (variant A, náš dom podľa záberu z dronu); výkony po ťuknutí ako čísla v krajine bez slov |

## Prečo je to v repozitári

Návrhy vznikli ako artifacty na claude.ai. Tie sa dajú prepísať a nie sú viazané na commit,
takže tu je ich kópia — verzionovaná spolu s kódom, ktorého sa týkajú.

## Náhľad času: dôležité čísla (namerané v mierke telefónu 375 × 518 px)

Dnešné dve bubliny stoja pás dňa **40 px** výšky: 24 px je nafúknutie koridoru, kým je banner
vidno (pravidlá `:has()` v `style.css`), zvyšok je trvalá rezerva v `margin-bottom` karty
`.verdict`. Pás dňa tak dostane 45 px namiesto 85 px. Všetky tri umiestnenia tých 40 px vracajú
v plnej výške — líšia sa len vzhľadom, nie úsporou miesta.
| `bez-pustil-som.html` | Karta Môžem? bez „Pustil/a som“ – čo zmizne v oboch appkách (beží do, súčet, riadok súhrnu, plagát) a čo s dátami |
| `7dni-listovanie-dni.html` | Bez listovania kariet ťahom; dni v detaile ako pager za prstom (obe appky), gumička na kraji, šípka späť ako prvý čip |
| `znacky-beta.html` | Sprievodca nastavením, krok Značka meniča – odznak Beta pri značkách neoverených na skutočnom meniči (A, vybraný) vs. slovo v popise (B) |
| `teraz-rozbalovaci-zoznam.html` | Teraz[ky] – legenda a nápis pod grafom dňa ako rozbaľovací zoznam: prvý riadok návod a „ako čítať graf“ (A), prvý riadok legendy a hodnoty v čase pod prstom (B, vybraný) |
| `teraz-plan-rozbalovaci.html` | Teraz (nová appka) – Plán dňa nad grafom ako rozbaľovací blok: pri štarte zbalený, Späť ho zbalí, aby pri ťahaní po grafe bolo vidno výkon hore |
| `oznamenia.html` | Oznámenia v telefóne: jeden ranný plán dňa (logika A) – jasno, len dopoludnia, zamračené, zlý týždeň, tlačidlo Pripomeň; Plán dňa na Môžem?, Nastavenie |
| `dnes-hlasky-dna.html` | Karta Dnes – veľké slovo o celom dni: ráno z predpovede, cez deň zmena, večer zo skutočnej výroby; trieda dňa podľa spotrebičov na slnku |
| `hlavicka-jednotna.html` | Jedna hlavička pre obe appky: RAY-MON a pod ním lokalita, vpravo bodka a čas ako v Oblohe, prilepená hore; model hlavičky v `shared/hlavicka.js` |
| `teraz-pocasie.html` | Karta Teraz (obe appky) – počasie v pozadí napravo od čísla kW: A ilustrácia oblohy, B častice, C symbol a nádych |
| `teraz-pocasie-2.html` | Karta Teraz – počasie cez celú hornú časť obrazovky (deň aj noc, mesiac podľa fázy) a rozhodnutia k nemu |
| `zamracene-oblaky.html` | Karta Teraz – zamračená obloha: súčasná vrstva jedným smerom namiesto kyvadla, posuvníky na sivosť oblohy a mrakov (vybrané: 100 %, 10 %, × 1,2; nové kresby oblakov zamietnuté ako umelé) |
| `dazd-sily.html` | Karta Teraz – dážď v štyroch silách (mrholenie, slabý, dážď, silný) z mm/h predpovede: tri hĺbky kvapiek zo SVG dlaždíc, závoj a stmavenie |
| `obloha-farba-podla-pocasia.html` | Živá obloha – farbu neba rozhoduje ten istý jas ako kresbu počasia (meranie, potom predpoveď), dážď a sneh sivé |
| `nastavenie-kompas-ploch.html` | Karta elektrárne – kompas plôch: ružica (A), deň plôch (B), čiary s číslami; dizajnér a skeptik |
| `nastavenie-kompas-ploch-a.html` | Ružica plôch bez riadku o výrobe, panely a menič vedľa nej: dlaždice, panely tečú do meniča (2, vybraný), pás meniča |
| `teraz-stav-merania.html` | Karta Teraz (Obloha) – bodka a čas merania z hlavičky do riadku pod číslom, bez oválu; tvoj návrh a finálny (celý riadok sa ťuká, slovo podľa stavu, náhľad času bez bodky); dizajnér a skeptik |
| `obloha-noc.html` | Obloha – súmrak podľa výšky slnka (−6° súmrak, −12° noc, −18° najhlbšia noc, ráno opačne) a tmavšie nočné farby; zima aj leto, pás od poludnia do poludnia |
| `oznamenie-plan-dna.html` | Ťuknutie na ranné oznámenie: karta Teraz s rozbaleným Plánom dňa, animácia obrys (A, vybraná), pásy podľa času (B), správa pristane (C), a ako sa appka dozvie, že prišla z oznámenia (adresa a správa, vybrané) |
| `dnes-upravy.html` | Karta Dnes – vysvetlenie odznaku triedy dňa (A panel, B bublina, C rozbalenie), čiara pod číslami, tučné časy okna, pás kariet na posúvanie s novými kartami (Mraky a dážď, Najviac slnka, …) a názov namiesto Vysvedčenie |
| `teraz-iny-den.html` | Karta Teraz – detail spotrebiča (A os s kapsulou, B krivka, C oblúk) a odporúčanie na iný deň (A deň pri čase, B karta dňa, C deň namiesto času); vybrané 1A a 2B |
| `teraz-viac-dni-bez-slnka.html` | Karta Teraz – slnko až o niekoľko dní: pás dní (A), sivý most (B), odpočet v hlavičke (C), texty riadku hore; vybrané A |
| `vyhlad-dni-bez-slnka.html` | Výhľad dní bez slnka vopred – pravidlo (najviac 3 dni vopred), ranné oznámenie s výstrahou a zmenou, pás „Využi dnešok“, ako hlásiť zmenu (A ráno, B večerná kontrola, C Worker); vybrané A |
| `dnes-predpoved-graf.html` | Karta Dnes – graf z karty Teraz ako karta v páse (A panel zdola, B rozbalenie, C celá obrazovka), Predpoveď namiesto Mraky a dážď (A ikona + pás hodín, B teplomer, C obloha dňa), popis počasia a nové poradie pásu; vybrané: panel zdola (A) bez tlačidla Zavrieť, karta „Graf dňa ›“ bez tlačidla, Predpoveď B, popis 1, večer v páse Graf dňa a Predpoveď na zajtra |
| `dnes-graf-karta.html` | Karta Graf dňa v páse karty Dnes – vzhľad nadpisu a jasnejšie, že sa na ňu dá ťuknúť: štítok a krúžok so šípkou (A), pečiatka a tlačidlo (B), svetlejšia karta s ikonou zväčšenia (C), veta a odkaz (D) |
| `teraz-vyhlad-alternativy.html` | Karta Teraz – dni bez slnka inak: hrebeň týždňa (A), hrebeň + „Kým príde slnko“ (B), Teraz ako týždeň (C, vybraný s radami z B) |
| `nacitanie.html` | Čo ukázať, kým sa appka načítava: slnečný oblúk na mieste čísla (A, vybraný), kostra karty (B), svitanie v rohu (C) |
| `nacitanie-stred.html` | Obrazec v strede obrazovky počas načítania namiesto slnečného oblúka: lúče (A), slnko a mesiac na polotočky (B), deň a noc okolo obzoru (C, vybraný) |
| `teraz-dlazdice.html` | Karta Teraz – všetky spotrebiče ako polovičné dlaždice v jednej mriežke (aj pri nepárnom počte), ploché bez lemu, s pásikom slnko/sieť, číslo a pásik zarovnané v rade (subgrid); 3D štýly vankúš, klávesa a sklo zamietnuté |
| `teraz-dlazdice-odrazky.html` | Karta Teraz – doplnok dlaždice ako dva riadky s odrážkami (bez zalomenia), Auto a Bojler s menom pod číslom ako spotrebiče, režim bojlera (ručne / riadi appka) obrázkom: A značka v rohu, B malý prepínač |
| `teraz-bezi-spotrebic.html` | Karta Teraz – „Zapol som“ pri práčke, sušičke a umývačke a Plán dňa s tým ráta: tlačidlo v detaile (A), na dlaždici (B), riadok „Čo beží?“ (C); zápis v telefóne, cez Worker, alebo z elektromera |
| `teraz-dlazdice-stlpce.html` | Karta Teraz – práčka a sušička ako jedna dlaždica rozdelená na dve polovice (A medzera, B deliaca čiara, C bez odrážky), dlaždice v dvoch stĺpcoch (pranie a umývačka vľavo, auto a bojler vpravo) podľa času spustenia; zvolené B, bojler vždy hore vpravo |
| `plan-dna-zive-data.html` | Plán dňa zo živých dát (balík B): predpoveď opravená meraním, spotreba domu z elektromera, „teraz“ podľa merania, bojler s prednosťou pred práčkou, sušičkou a umývačkou, potreba bojlera z histórie (ii), sušička hneď po práčke (1) |
| `plan-dna-ucenie.html` | Plán dňa sa učí z histórie: Worker zbiera hodinové súhrny a deň bojlera, telefón sa učí (C), tabuľky s váhou podľa veku (M1) – oprava predpovede, spotreba domu, potreba bojlera; v Nastavení riadok (A), riadok s grafmi (B), len vynulovanie (C) |
| `zatvaranie-popupov.html` | Jednotné zatváranie popupov – malé X vpravo hore popri ťuknutí vedľa, Escape a Späť: vzhľad X ako Zdieľať (V1), malý kruh 28 px (V2), holé X (V3); X len v paneloch a bubline stavu (A) alebo aj v samozhasínacích bublinách (B); X vkladá `initSheet` (K1), v HTML každého panelu (K2), K1 + e2e test (K3); zvolené V2 + K3, v bublinách X nie (A bez bubliny stavu merania) |
| `oznamenia-animacie.html` | Animácia po ťuknutí na oznámenie: Plán dňa – rozdanie (A), slnko prejde plánom (B), niť dňa (C), obeh okolo prvej (D), ikony ožijú naraz (E), zvolená ikona len prvého spotrebiča; spotrebič – prechod stavu (A), ikona ožije (B, vybraná), reflektor (C); útlm pohybu a značka oznámenia v adrese |
| `teraz-pole-noc-bezi.html` | Karta Teraz – dnešné dlaždice o 44 px nižšie ako v iných dňoch a pole nad nimi: tok energie (A), hlavička Dnes (B), voľné zo slnka (C), vyrobené dnes (D); dlaždice v noci: obrys (A), svetlé sklo (B), oboje slabšie (C); bežiaci spotrebič: ikona zelená (A), plný zelený kruh (B), malá ikona v rohu (C); zvolené 1A s presunom čísel zo scény, 2B, 3A aj pre bojler s obrysom zapnutej dlaždice a značkou režimu namiesto bodky |
| `bezi-spolocne.html` | Spoločné behy „Už beží“ na telefónoch domácnosti: objekt účtu Huawei (A), kód domácnosti (B), odkaz (C), z elektromera (D); pri obnove dát a návrate do appky (1a), push (1b, tichý Chrome nedovolí); nič nové vidieť (2a); zvolené A + 1a + 2a |
| `ucenie-vo-workeri.html` | Model učenia Plánu dňa počíta Worker (mení C z `plan-dna-ucenie.html`): raz za deň v objekte (B), snímky posiela prvý telefón (S1), behy `bz:` za 60 dní (B1), „Začať odznova“ spoločne (O1), telefón raz nahrá svoje dáta (P1); meranie procesora |
| `spotrebic-cas-nastavenie.html` | Karta Teraz – nastavenie zvyšku programu (práčka, sušička) a času zapnutia (umývačka) namiesto krokovačov − / +: kolieska (A), opíš z displeja (B), rýchle voľby + doladenie (C), systémový výber času pre umývačku (D), posuvník (E); zvolené A + D; potvrdenie: Nastaviť + bublina so Späť (P1), samo s ✓ v paneli (P2), samo sa zavrie (P3), dlaždica ožije (P4); zvolené P1 |
| `dnes-obloha-posuvnik.html` | Karta Dnes – všetko nad pásom ako dlaždice, hore živá obloha s veľkým výkonom a posuvník dňa (teraz / namerané / predpoveď): podľa zadania (A), obzor ako krivka dňa s dráhou slnka, tlačidlom Teraz a zlúčenou dlaždicou Dnes (B, dizajnér + kritik) |
| `dnes-tlacidlo-teraz.html` | Karta Dnes (návrh A, s počasím zvoleného času) – kam s tlačidlom Teraz: štítok pod číslom (T1), vlajka na záreze teraz (T2), „Teraz“ na konci posuvníka ako „Naživo“ pri videu (T3), odtlačok bežca na teraz s východom a západom čiarkami (T4a) alebo slnkom a mesiacom (T4b), jedna čistá čiara s časmi východu a západu a dňom sýtejšou bielou (T4c) |
| `dnes-hviezdy-vysek.html` | Karta Dnes – skutočné hviezdy a Mesiac v noci: väčší výsek oblohy (A roztiahnuť, B vyššie pole, C panoráma), potom obloha ako pri pohľade na východ - stred na obzore, obzor na čiare posuvníka, hore zenit (R1), ako fotka mobilom (R2), obloha za telefónom so senzormi (bez obrázka); zvolené R1 |
| `nastavenie-co-mas-doma.html` | Nastavenie › Čo máš doma – prestavba dlhej sekcie (bojler, teplomer, klíma, zásuvka, učenie) a chyby v prepojeniach L1 – L10: zoznam s pripojením pod vecou a oknom (A), dve sekcie (B), zbalené podsekcie (C), pripojenie na Teraz (D); L5 a–c, push P1 – P3; zvolené A + L5b + P1 + P3 |
| `teraz-panely-zladenie.html` | Karta Teraz – panely dlaždíc (spotrebič, bojler, auto, klíma) s jednou kostrou deviatich miest: len zladiť vzhľad (Z), všetko rozbalené (A), záložky (B), dnešok hore a zvyšok zbalený (C); zvolené C + súčet kWh v riadku Energia dnes, teplota vody a doma ako veľké číslo, „drahá sieť“ |
| `teplomer-namiesto-klimy.html` | Teplota vonku z teplomera Shelly BLU H&T namiesto čidla klímy: prvé porovnanie čidiel, dlaždica a krivka, vlhkosť vo vete (V1) alebo aj krivkou (V2), záloha z klímy (Z1) alebo žiadna (Z2), učenie po teste (U1), automaticky (U2), odznova (U3); test námrazy s vlhkosťou |
| `oznamenia-jedna-sprava.html` | Push oznámenia – jedna správa za vec: bojler nahradí predošlú, auto a spotrebiče (práčka, sušička, umývačka) majú v texte všetky dnešné behy s časom a kWh, auto aj s km |
| `7dni-detail-dna.html` | Karta 7 dní – detail dňa v dizajne appky s novými údajmi (spotreba domu, zdroje, dážď, spotrebiče): z čoho dom žije podľa kostry panelov (A, zvolené 16. 12. 2026), obloha dňa s posuvníkom ako Dnes (B), dlaždice ako Teraz (C); čo z údajov ostane, pribudne a odíde |
