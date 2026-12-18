# Pokyny pre prácu v tomto repozitári

## Čo to je

Statická webová appka (GitHub Pages) pre domácnosť s fotovoltikou + Cloudflare Worker,
ktorý jej dodáva dáta. Podrobnosti v `README.md` a `docs/ARCHITECTURE.md`.

Appka je jedna: „Živá obloha“ v koreni (`index.html`, `app.js`, `css/`, `web/`). Pôvodná appka
skončila v novembri 2026, jej posledný stav je v git tagu `original-posledna`.

`obloha/` je len prechod a nič nové doň nepatrí: `index.html` presmeruje staré odkazy aj s hashom,
`sw.js` drží odbery oznámení z čias, keď appka bývala tam (`APPKY` vo
`web/oznamenia.js`). Odstrániť sa dá, až keď na žiadnom telefóne nebude starý odber.

Jadro (`shared/`) môže ešte niesť zvyšky pôvodnej appky, ktoré testy nazvú použitými, hoci appka ich nečíta
(takto boli zmazané `farba` vo vzhľade a `pas` v `shared/pristup.js`). Keď na ne natrafíš, zmaž ich.

## Karta Radar

Návrh, merania a rozhodnutia: `docs/navrhy/radar.html`. Podmienka je **žiadne náklady**, preto nie je
žiadny server ani plánovaná úloha: Worker (`worker/src/radar.js`) len prepošle požadované bloky súboru
OPERA a cache Cloudflare ich podrží, rozbalenie, čistenie a pohyb počíta prehliadač (`web/radar-vypocet.js`).
Jadro Workera aj prehliadača je v `shared/radar-data.js`. Bezplatný Worker má 10 ms procesora, do `worker/src/radar.js`
nepatrí nič výpočtové. Použiteľný je len súbor `.h5`, GeoTIFF toho istého produktu mal 7. 11. 2026 diery a mriežku.

Open-Meteo zrejme ráta každý bod mriežky ako samostatné volanie. Väčšia mriežka narazila na limit 429 a zastavila aj
predpoveď appky, preto je `modelBodyX` × `modelBodyY` malé a model sa pýta raz za 3 hodiny. Tieto čísla nezvyšuj bez merania.

Mapa je zámerne obmedzená na výrez blokov okolo polohy (`hraniceOblasti`), rozhodnuté 7. 11. 2026 ako dočasné.
Neskôr sa to má prerobiť na širší výrez alebo dáta idúce za mapou (možnosti B a C v návrhu).

Model má vlastný Web Worker a v prehliadači sa drží 3 hodiny (`radar-model-v1`): v jednom rade so snímkami čakali oblaky na S22 20–30 s.

Snímky rozbaľujú a čistia dve vlákna naraz (`RADAR.vlakien`, 18. 12. 2026): prvé načítanie na notebooku 7,3 → 5,1 s, tretie
vlákno nepridalo nič. Pohyb sa ráta zo snímok v `RadarData.hotove`, až keď sú spracované všetky. Načítať model pre Dnes a Zajtra
až po ťuknutí nepomôže (zmerané, rozdiel v šume) - je to jeden malý dopyt a berie z neho aj rozsah 2 h. Rýchlosť karty meraj
v Playwrighte s `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`, bez nich kreslí mapu procesor a čísla sú dvojnásobné.

Pri načítaní je najnovšia snímka hneď na mape, no kým neprídu všetky snímky, pohyb, model a dlaždice mapy (najviac
`RADAR.cakanieMs`), v strede obiehajú slnko a mesiac (`#rd-svitanie`) a Play, os aj rozsahy čakajú (`radarHotovo`):
prehrávanie potom nič nedoťahuje. Obnova sa spustí, keď už mala vyjsť ďalšia snímka (`obnovitRadar` v `shared/radar.js`:
krok + `zverejnenieMin` po najnovšej, pokus najviac raz za `obnovaPokusMs`) - pri prepnutí na kartu, návrate do appky
a každú minútu, kým je karta na obrazovke. Sťahuje bokom (`nove` v `web/radar-hrac.js`) a vymení všetko naraz, keď os
stojí a nik ju neťahá; zastavená os v rozsahu 2 h ostane na tej istej chvíli.
Hlavička nepíše „Teraz“, ale vek snímky od chvíle teraz, aj pri predpovedi (`popisChvile`, `docs/navrhy/radar-obnova.html`,
D1 + D3, 27. 11. 2026); najnovšia staršia ako `RADAR.meskaMin` má koralovú farbu (jantárová je predpoveď). Ťuknutie na čas
(`#rd-chvila`) obnoví hneď a kým sťahuje, točí sa krúžok (`radarObnovuje`). Os ostáva s „Teraz“.
Pri výpadku OPERA (30. 11. 2026 neprišla DBZH vyše hodiny, RATE išla ďalej) hľadá `najnovsia` vo `web/radar-data.js` po prvých
`RADAR.pokusov` krokoch ďalej dozadu po `subezne` naraz, až po celú minulosť osi; keď nenájde nič, karta povie, že OPERA mlčí
(`radarStav` 'ticho', nie 'chyba'). Hlavný zdroj `RADAR.s3` (cloudferro) bol vtedy za november prázdny, ide sa zo zálohy.
Najnovšia snímka staršia ako `RADAR.meskaMin` má „zastarané meranie“ (`radarMeska`) a po načítaní raz za spustenie appky bublinu
`#rd-bublina` s OK (`textMeskania`, `docs/navrhy/radar-vypadok.html`, P1, 30. 11. 2026); obnovy ju neopakujú. Riadok veku sa
nezalamuje a ľavý stĺpec hlavičky ho nerozširuje, prečnieva vedľa Oblakov (pri 360 px ostane 25 px).

Sneh (`docs/navrhy/radar-sneh.html`, D1 + V1 + legenda C, 26. 11. 2026): radar typ zrážok nevie (OPERA ani kompozity SHMÚ ho
nemajú), podiel snehu dáva model z toho istého dopytu (`snowfall`, `temperature_2m`, `podielSnehu` v `shared/radar-data.js`).
Shader vyberie riadok farieb dážď / dážď so snehom / sneh (`RADAR.farbySneh`, `farbyZmiesane`, `RADAR.sneh`), aj pre merané
snímky - podľa hodiny modelu. Legenda sú tri ikony s pásmi bez slov. Model kreslí sneh vzťahom Z = 2000·S², nie ako dážď.
Od 27. 11. 2026 je to V3 so statickými vločkami: sneh má znížené krytie a shader do neho kreslí biele vločky s tmavým lemom
(`RADAR.vlocky`), ukotvené na mape, veľkosť v CSS px. Hrubá mriežka modelu má body asi 115 km od seba, preto je okolo
polohy z Nastavenia detail `detailBody` × `detailBody` po `detailKrokKm` (`detailBody` v `shared/radar-data.js`) v tom istom
dopyte (288 bodov). Detail je jedna textúra RGB na hodinu (zrážky, oblaky, sneh), v strede platí naplno a kruhovo sa prelieva
do hrubej mriežky; pás na osi berie hodnoty z jeho stredu. Uložený model má kľúč aj s polohou.
Prvé Play po prvom načítaní ide od „teraz“ dopredu (`odTeraz` vo `web/radar-hrac.js`), ďalšie z konca či z „teraz“ od začiatku osi.

Oblaky (`docs/navrhy/radar-oblaky.html`, A + C, 27. 11. 2026): v meranej časti osi a do „teraz“ sú zo satelitu - maska oblakov
Meteosat z verejného WMS EUMETSAT (`RADAR.satelit`, `radarSatelitUrl`), ktorú sťahuje a rozmazáva vlákno `web/radar-vypocet.js`
(`oblakyZMasky`). Za „teraz“ sa za `prechodMin` prelejú do modelu (`oblakySatelitu`). Model ICON-EU nízku inverznú oblačnosť
minie (23. 11. 2026 hlásil 30 %, bolo zamračené), preto nemá prednosť. Krytie oblakov v shaderi rastie s oblačnosťou priamo úmerne.

Predpoveď na 2 h je len posun poslednej snímky. Spätný test: druhá hodina je slabá a vznik búrky nevie. V appke
sa preto vždy píše „predpoveď“, nikdy nie „radar“.

## Karta Dnes: obloha a posuvník dňa

Návrhy a rozhodnutia: `docs/navrhy/dnes-obloha-posuvnik.html` (A) a `docs/navrhy/dnes-tlacidlo-teraz.html` (T4c), 23. 11. 2026.
Všetko, čo bolo nad pásom (odznak a veľké slovo, odpočet okna, Dnes zo strechy, večer zajtrajšok), sú prvé dlaždice pásu
(`dnesKarty` v `shared/dnes-faza.js`), oblúk slnka je preč. Hore je veľký výkon a pod ním posuvník dňa 0 – 24 h: deň od
východu po západ sýtejšia biela, pod čiarou len ich časy, bežec je plný kruh a keď odíde, na teraz po ňom ostane odtlačok
(ťuknutie ho vráti). Zvolený čas je `mzCas` v stave (nie krok navigácie, iná karta ho vráti na teraz); výkon, farby neba
aj kresba počasia `#wx` sú vtedy v tej chvíli (`shared/dnes-nebo.js`, `render/index.js`, `render/mozem.js`).
Vľavo od čiary je Play a vpravo rýchlosť 1× / 2× / 3×, holé ikony bez kruhu (`docs/navrhy/dnes-prehravanie.html`, B + T2 + K1 + R1, 28. 11. 2026): Play pustí deň od bežca (bez zvoleného času od teraz), pri 1× pol hodiny za sekundu, na konci dňa zastane
a ďalšie Play ide od 0:00 (`shared/prehravanie.js`, `web/mozem-hrac.js`, stav `mzHra`). Každá iná zmena `mzCas` (prst,
odtlačok, iná karta) prehrávanie zastaví. Rýchlosť `rychlost` je jedna pre Radar aj Dnes (`PREHRAVANIE`), ukladá ju jadro.

Hviezdy a Mesiac v noci (`docs/navrhy/dnes-hviezdy-vysek.html`, R1, 24. 11. 2026) sú na Dnes tak, ako ich vidno pri pohľade
na východ: vlastné pole `HVIEZDY.dnes` so stredom pohľadu na obzore - obzor je čiara posuvníka, kraje SV a JV, vrch obrazovky
zenit (`.wx[data-dnes]` v `css/dnes.css`). Pole ide s modelom počasia (`pocasieTeraz(…, HVIEZDY.dnes)`, `pole` v `Pocasie`);
karta Teraz má ďalej svoje pole nad scénou.

Nižšie dlaždice a zarovnanie s Teraz: `docs/navrhy/dnes-nizsie-dlazdice.html` (D + Z2), 23. 11. 2026. Graf dňa (Kheinshmetke)
je zrušený aj s panelom, `grafModel` a stavom `terazPreview`; krivku dňa kreslí ďalej detail dňa karty 7 dní. Každé pole
má vlastnú polovičnú dlaždicu, dve sú vedľa seba a tretia vykukuje (`docs/navrhy/dnes-polia-samostatne.html`, B, 27. 11. 2026;
dvojice s čiarou z `docs/navrhy/dnes-vsetky-dvojice.html` sú zrušené): Dnes, Veľké veci (večer Zajtra), Zo strechy, Ako keby,
Predpoveď, Oblačnosť, Najviac slnka, Kedy lepšie. Celú šírku má dlaždica len bez dát. Karta Nabehlo nie je - cez deň je to pásik
a riadok pod číslom Zo strechy. Na každé pole s bublinou sa ťuká celé (`docs/navrhy/dnes-bubliny-poli.html`, V3 + A, 27. 11. 2026): tlačidlo `.cast-tap` prekryje celú dlaždicu a vpravo hore má šípku, na všetkých poliach rovnakú. Dnes a Zajtra
otvoria vysvetlenie triedy dňa (trieda slovom je v mene tlačidla, večerný Dnešok bublinu nemá), ostatné polia panel s obrázkom
(`dnesBublina` v `shared/dnes-bubliny.js`, kreslí `web/render/mozem-bubliny.js`, krok navigácie `mzChip`). Teplotu po hodinách
pre bublinu Predpoveď nesie predpoveď dňa (`temp`), staršia z cache nie. Veľké slovo je krátke (`DEN_WORDS.iny` ráno, cez deň aj pri Zajtra, meno dňa povie nadpis) - v polovičnej dlaždici
sa pri 360 px nič dlhšie nezmestí. Texty kariet sú krátke, prirovnania sú ikony. Posuvník dňa stojí presne vo výške stredu poľa toku karty Teraz: obloha nad ním
je `--scena-h` (výška scény Teraz, `css/zaklad.css`) + 126 px, pás dlaždíc vyplní zvyšok (najmenej 124 px, potom sa
stránka posúva). Keď sa na Teraz zmení niečo nad poľom toku, zmeň aj tých 126 px v `css/dnes.css` - stráži to e2e
„posuvník dňa vo výške poľa toku karty Teraz“.

## Bojler na prebytky

Návrh a rozhodnutia: `docs/navrhy/bojler-prebytky.html`. Zásuvka Shelly s bojlerom má skript (`shared/bojler-skript.js`),
ktorý sa každú minútu pýta Workera (`/bojler`); kedy hriať, rozhoduje ohrev M2 (sekcia nižšie). Prebytok **bez bojlera** = dodávka
do siete z elektromera + príkon zásuvky (elektromer meria celý dom vrátane bojlera, kladný `active_power` je dodávka,
vo W – overené 15. 11. 2026). Meranie Huawei je raz za 5 minút: meranie spred poslednej zmeny ohrevu ráta s príkonom bojlera spred nej (`prebytokPriMerani`, `zmenaPrikonu` v `shared/bojler.js`, 14. 12. 2026 - po zapnutí dávalo falošný prebytok). Číslo od Huawei je navyše staré až niekoľko minút (`meranieAt` je čas stiahnutia), preto meranie stiahnuté do `BOJLER.zaostavaMin` po zmene ohrevu neplatí: drží sa prebytok spred zmeny a oprava predpovede sa z neho neučí (`meranieZaostava`, 15. 12. 2026; zmerané na 21 zmenách). Relé prepne až po odpovedi, preto dôvod oznámenia o zapnutí berie rozhodnutie predošlého hlásenia a o vypnutí `m2.hrialo` (`dovodNajnizsej`). Prahy „Zapni od / Vypni pod“ sú od 2. 12. 2026 preč (skript ich už neposiela, `bojler-v1` sa len maže). Všetky merania účtu Huawei Northbound idú cez Durable Object `UcetHuawei`
(`worker/src/ucet.js`): Huawei pri prihlásení zruší staršiu reláciu a meranie dovolí raz za 5 minút, telefón a zásuvka
by sa inak navzájom odhlasovali. Do objektu nepatrí heslo – prichádza vždy v pečati. Jazyk skriptov Shelly je starší
JavaScript (bez šípok a čiarok na konci) a HTTP.POST nesmie mať prázdne telo; stráži to `test/bojler-skript.test.js`.
Ručný režim (prepínač v paneli Bojler dnes, `/bojler-rezim`, kľúč `br:` v objekte): skript beží ďalej a hlási,
ale relé neprepne ani pri tichu; Worker mu vtedy vráti `zapni` rovné stavu relé, aby nič neprepol ani starší skript.
Beh v zázname dňa je jeden ohrev, nie jedno zapnutie relé: keď termostat po nahriatí zapne znova a relé je stále
zapnuté, starý beh skončí v čase nahriatia a začne nový (`dalsiOhrev` v `shared/bojler.js`, 25. 11. 2026).
Kým sa zásuvka ozýva (`BOJLER.riadenyHod`), karta Teraz bojler neradí: má dlaždicu so stavom a panel Bojler dnes
(`shared/teraz-bojler.js`), otvorený tým istým krokom `tzVec` ako detail spotrebiča.
Stav bojlera chodí s meraním Huawei len raz za 5 minút, preto sa appka medzi meraniami pýta každú minútu na
`/bojler-stav` (len stav z objektu, na Huawei nejde nič; `cerstvyBojler` vo `web/refresh.js`) a push o zmene
ohrevu (`OZNAMENIA.bojler`) pošle `sw.js` aj otvoreným oknám, ktoré si stav stiahnu hneď. Každá vec má v lište
jednu správu, nová nahradí starú (`docs/navrhy/oznamenia-jedna-sprava.html`, 15. 12. 2026; samostatné správy bojlera z 30. 11. sú
preč): zmena ohrevu bojlera ju prepíše potichu (`bezZvonenia`), oznámenie o termíne zazvoní vždy
a jeho nadpis ostane v ten deň aj v správach, ktoré ho prepíšu (`upozornenie` v `sw.js`). Auto a spotrebiče nesú v texte
všetky behy, ktoré skončili v ten istý deň, najnovší prvý, s časom a kWh (auto aj km a súčet), bez zásuvky Shelly len časy.
Teplomer vo vode (`docs/navrhy/bojler-teplota.html`, B2 + T1 + P1 + N2, 23. 11. 2026): DS18B20 na Shelly 1 Gen3 s Add-onom
v domácej sieti (snímač `temperature:100`, heslo zapnuté). Teplotu číta skript zásuvky (`HTTP.GET` s `admin:heslo@` v adrese)
a posiela ju ako `t` s hlásením, bez teploty aj prečo (`te`: sieť, heslo, snímač, kód HTTP; `docs/navrhy/bojler-teplomer-dovod.html`, 29. 11. 2026); bez teplomera je skript bajtovo ten istý ako predtým a `t` nepošle vôbec - Worker tak spozná aj skript bez
teplomera (`dovodTicha` v `shared/bojler-voda.js`, `vodaTicho` v `b:`) a appka dôvod napíše v riadku teplomera. Firmvér Shelly 2.x
po opakovaných zlých heslách na čas odmieta každého (429, zažité 29. 11. 2026), preto sa skript po 401 či 429 teplomera
`BOJLER.teplomerPauzaMin` minút nepýta (odstup A). Worker drží poslednú (`voda` v `b:`)
a bod každých 5 minút za 7 dní (`bt:`, `shared/bojler-voda.js`), appke dá dnešné body (`teploty`). Heslo teplomera appka
neukladá, len adresu (`teplomer-v1`). Hranica teploty (`docs/navrhy/bojler-hranica.html`, možnosť 2 + H2 + D1): nastavuje sa
v Nastavení („Teplota vody“ v časti Teplá voda, kým nie je, hreje sa po termostat), drží ju Worker (`bh:`, `/bojler-hranica`) a posiela zásuvke
(`maxC`, `minC` = hranica - `BOJLER.vodaHystC`). Pravidlo `strazVodu` (`shared/bojler-voda.js`) má Worker aj skript zásuvky,
ktorý ho stráži aj bez internetu; bez teploty hranica nič nebráni. V ručnom režime ju nestráži nikto. Termostat na bojleri
je nastavený vyššie ako poistka.
Panel Bojler dnes (`docs/navrhy/bojler-panel.html`, A + D2, 24. 11. 2026; M2 2. 12. 2026): stav a plán v riadku pod nadpisom,
veľké číslo percentá plného bojlera (`b.m2.pct`) s vetou, koľko treba na najbližší odber a kedy dohreje, teplota vody, nad pásom
naučené odbery (`.bj-odbery`, svetlé skoro každý deň, tmavšie občas, legenda `.bj-leg` pod osou) a pás behov na jednej osi 0 – 24 h, energia slnko / sieť / sieť vo VT (VT len pri tarife s drahým pásmom), behy zbalené
a dole prepínač **Čo riadi bojler?** so Shelly (ručný režim, `rucne`) a Ray-mon. Sieť je modrá, červená len VT. Beh si vo Workeri
drží energiu a odber zo siete po štvrťhodinách (`q`, `BOJLER.qMin` = krok tarify), z nich appka vie VT presne; beh bez `q`
(starší Worker) ráta VT odhadom - odber rozloží rovnomerne na čas behu.
Bojler riadi jedno zariadenie (`docs/navrhy/bojler-jedno-zariadenie.html`, C + D, 24. 11. 2026): skript posiela
`Shelly.getDeviceInfo().id`, Worker pripne prvú zásuvku s meraním príkonu (`bd:`, `zariadenieBojlera` v `shared/bojler.js`)
a ostatným vráti 409; hlásenie bez `w` (Shelly 1 Gen3 s teplomerom) neprejde nikdy. Skript patrí len do zásuvky.

## Ohrev vody M2 „Energia v zásobníku“

Návrh a rozhodnutia: `docs/navrhy/bojler-m2.html` (M2, ceny C2, pri slnku 75 °C, pohodlie s obedmi, štart z dát Workera; 2. 12. 2026), staršie modely `docs/navrhy/bojler-riadenie-od-nuly.html`. Nahradilo prahy aj výber štvrťhodín termínu
(`docs/navrhy/bojler-termin.html`, `bojler-po-termine.html` platia už len ako história). Jadro `shared/bojler-m2.js`, Worker
`riadenieM2` vo `worker/src/ucet.js`. Worker si vedie teplo E (Wh nad studenou vodou, `bm:`): pripočíta energiu zásuvky,
odpočíta straty k × (priemerná teplota − okolie). Plný = objem (`bv:`, inak `BOJLER_TERMIN.objemStartL`) × 1,163 × (teplota
vody − studená), teplota vody je hranica (termostat `tt` ju neobmedzí), bez nej `tt`, bez oboch `BOJLER_M2.cielC`.
S čidlom a hranicou je plný až nahriaty bojler (`docs/navrhy/bojler-m2-cidlo.html`, C, 6. 12. 2026 - 4. a 5. 12. odhad vypol pri
55 a 50 °C): plán hreje, kým `strazVodu` nepovie nahriata (hysteréza aj medzi úsekmi), ohrev plánu dohreje za koniec úseku
(`dohrev` z posledného rozhodnutia v `bdg:`, končí aj termostatom) a kým voda nie je nahriata, plán bojler za plný nepokladá
(`stavPrePlan`). Studená voda je najnižšia teplota čidla za 30 dní (`t` v `bmd:`, `studenaVoda`, 8 – 18 °C, prvý týždeň nie nad
13 °C) - učenie z teploty po odbere dalo 19 – 25 °C. Mimo ohrevu čidlo obmedzí E zhora o `rozchodPodiel` plného, po veľkom odbere
(`vrstvy`) až po ohrev nie; pod cieľom najviac 99 %. Bez čidla vypnutý bojler plán zapne až pol štvrťhodiny pod plným (kmitalo). Kotvy: čidlo dosiahlo cieľ či termostat vypol = plný; pokles čidla aspoň `odberC` za `odberMin` = veľký
odber (E najviac to, čo je nad čidlom), jeho veľkosť dopočíta ďalšia kotva „plný“ (spotreba od kotvy mínus drobné). Straty (len
pokoj pri plnom bojleri s poklesom do `stratyMaxC` - spodné čidlo klesá aj pri drobných odberoch) a drobné sa učia. Denné záznamy `bmd:` (60 dní, víkend zvlášť) dávajú profil po polhodinách (`profilM2`: odber aspoň v 30 % dní,
veľkosť na 9 z 10 dní, polčas 14 dní, víkend z pracovných, kým nie sú 4 víkendové). Prvý raz sa model naučí z `bt:` a `bdn:`
(`zaciatokM2`: energiu dňa rozloží na úseky, keď teplota stúpala). Plán (`planM2`, `bmp:`) vyberá na 36 h najlacnejšie
štvrťhodiny pred každým odberom (rezerva 1 kWh, 2 kWh kým je dní menej než 14, bez čidla dvojnásobok), cena = slnko × hodnota
prebytku + sieť bez paušálov (`cenyRiadenia` z tarify po zložkách, telefón ich posiela v `bq:` s `slnko`), zaťažená stratami
do odberu, pri rovnakej cene neskoršia; štvrťhodinu, ktorá by požiadavke nepomohla (bojler by pred ňou bol plný), vynechá.
Plán sa prepočíta len pri zmene kľúča (deň, hodina, kotva, odbery, nastavenie, vstupy dňa) - bezplatný Worker má 10 ms.
Režim (`bn:`, Nastavenie › Bojler › Teplá voda, `/bojler-termin` s `rezim` a `slnkoC`): „Istota do času“ = navyše plný bojler
v termíne (`bc:`, predvolene 18:00 - pred ním býva naučený popoludňajší odber), „Len učenie“ = len naučené odbery (bez jediného naučeného odberu drží termín). Zo slnka
hreje navyše, keď prebytok bez bojlera pokryje 90 % príkonu (drží do 50 %), až po „Pri slnku najviac“ (predvolene 75 °C, nie nad
termostat) a len toľko nad plný, koľko sa do 24 h minie; zásuvka vtedy dostane `maxC` = tá teplota. Bez čerstvého merania
zo slnka nehreje, plán ide ďalej.
Najnižšia teplota a drahá sieť (`docs/navrhy/bojler-najnizsia.html`, A, 7. 12. 2026; nahradilo zadanie „o 12:00 na 3 sprchy“):
keď čidlo ukáže menej ako „Najnižšia teplota“ (Nastavenie pod Teplotou vody, predvolene 45 °C, `najnizsiaC` v `bn:`), bojler
mimo drahej siete hreje, kým nemá o `BOJLER.vodaHystC` viac (`podNajnizsou`, dôvod `najnizsia`; slnko a plán majú prednosť,
no keď prestanú, ohrev do +5 °C drží ďalej - príznak `podNajnizsou` v `b.m2`, 14. 12. 2026).
V drahej sieti (VT) sa zo siete nehreje nikdy - ani plán (štvrťhodiny VT nevyberie), ani jeho dohrev; zo slnka áno. VT pozná
Worker z masky `vt` vo vstupoch dňa od telefónu (`bq:`, úroveň pásma `draha`), aj zo staršieho dňa; bez nej VT nepozná. Čidlo
meria spodok, takže po väčšej sprche hreje hneď - vedomé rozhodnutie. Bez bubliny, v paneli je čiara „najnižšie“ na krivke
vody. Skript zásuvky sa nemenil (bez Workera bojler vypne). Poistky: hranica v skripte zásuvky, ručný režim (`rozhodniM2` nechá relé), zásuvka mlčí ako
predtým. Vypnutie, lebo je plný, oznámi „Voda je nahriata“ (`nahriata`, `m2.dovod`), po ohreve plánu `planKoniec` (`m2.hrialo`). Oznámenie raz za deň (`bmo:`, odbery `bto:`): pri Istote, keď plný bojler do termínu už nestihne ani pri ohreve hneď,
pri „Len učení“, keď tak nestihne najbližší odber („Voda nebude pripravená na odber okolo …“). Appke ide `b.m2` (percentá,
plán dnes, odbery dňa, najbližší odber, čo sa naučila) a kvôli Plánu dňa aj `b.termin` (štvrťhodiny plánu, `simulujBojler`
ich číta z `b.m2.stvrte`); zásuvka mlčí v termíne - alarm objektu (`budikTerminu`, `ta`) ako predtým.
Stabilný plán a overenie slnka (`docs/navrhy/bojler-overenie-slnka.html`, možnosť 2 + overenie + B, 7. 12. 2026 - plán o 11:11 trafil
bežiacu štvrťhodinu a dohrev hrial zo siete až na hranicu, predpoveď sľubovala slnko): úsek plánu zapne, až keď je štvrťhodina
v pláne `BOJLER_M2.stabilMin` minút a neprešlo z nej `startDoMin` minút (`bps:`, `stabilitaPlanu`, `startPlanu`; začatý ohrev
pokračuje). Dohrev len za posledným úsekom pred požiadavkou (`dohrevPovoleny`). Slnečná štvrťhodina (`slnecna`, predpoveď
pokryje `slnkoPlanPodiel` príkonu) zapne len pri skutočnom prebytku (`jeSlnko`), inak dôvod `bezSlnka` a štvrťhodina sa pre
dnešok vylúči (`bsl:`). Predpoveď opravuje Worker sám pomerom skutočného a čakaného prebytku (`bkr:`, `ucOpravu`,
`opraveneVstupy`, BOJLER_TERMIN.korekcia*), takže to ide aj pri zatvorenej appke. Keď to bude cykliť či ignorovať slnko,
zjednoduší sa na riadenie len podľa Nastavenia (možnosť 1 v návrhu).
Na vyšetrenie (`docs/navrhy/bojler-historia.html`, C, 2. 12. 2026): pri každom hlásení zásuvky ide jeden riadok JSON do Workers
Logs (`historiaM2`: E, percentá, teplota, zapni, dôvod `DovodM2`, vstupy, najbližší plán a model; `wrangler tail` či Observability,
3 dni) a do objektu história rozhodnutí `bdg:` (`pridajZaznam`, 48 h, záznam najviac každých 5 min, pri zmene hneď). Telefón ju
dostane so stavom bojlera (`historia`) a panel Bojler dnes z nej skladá denník dňa v zbalenej časti Prečo práve vtedy
(`docs/navrhy/bojler-hlasky.html`, D: U3 + R1 + F2, 9. 12. 2026; `dennikPanela` v `shared/bojler-historia.js`): všetky dnešné zmeny
s časom, bodkou zdroja (farba úseku pásu, `zdrojBehu`), čo sa stalo a prečo, a nad čiarou „teraz“ najbližší úsek plánu, zvyčajný
odber a drahá sieť. Graf 48 h (H1) je zrušený. Riadok pod nadpisom panela povie dôvod rozhodnutia M2 (`m2.dovod`, `podM2`),
veta pod percentami koľko treba, kedy dohreje a odkiaľ, či je vody dosť (`vetaM2`). Údaje na to dáva Worker v `b.m2` (druhá časť
návrhu, W1 + S1 + Z1 + O1 + N1 + V1 + Ozn1, 10. 12. 2026): `slnecne` (štvrťhodiny plánu dnes, ktoré sú slnečné, `slnecna`),
`zajtraStvrte`, `dalsi.pct` (odhad % v odbere, `odhadPct`), `navyse` a `dohrev`; dôvod `vt` (drahá sieť zastavila plán, dohrev
či ohrev pod najnižšou, `vtBrani`) ide aj do histórie `bdg:` a oznámenia (`draha`). Oznámenie o zapnutí podľa plánu povie,
pred ktorým odberom a do kedy (`planOznamenia`). Starší Worker polia nepošle a texty ostanú ako v prvej časti.

## Klimatizácia Daikin

Návrh a rozhodnutia: `docs/navrhy/klima-daikin.html` (cesta A, dlaždica B, pásik ako pri spotrebičoch, Z1, 26. 11. 2026).
Klimatizácia (Sensira s adaptérom BRP069B4X) má v domácej sieti lokálne HTTP API bez hesla. Worker na domácu sieť nevidí,
preto ju číta skript na Shelly s teplomerom (`shared/klima-skript.js`, nie zásuvka bojlera): každú minútu stav a teploty,
každých `KLIMA.hodinyMin` energiu, každých `KLIMA.rokMin` rok a Wi-Fi, a surové odpovede pošle na `/klima` s pečaťou
z `/bojler-pecat`. Čítať ich vie `shared/klima.js` (`zHlasenia`); objekt `UcetHuawei` drží stav (`kl:`) a body (`kt:`)
a appka si cez `/klima-stav` berie stav s dnešnými bodmi a zdrojmi hodín (`slnkoKlimy` z `hd:` - klimatizácia ide pred
bojlerom). Dlaždica (`shared/teraz-klima.js`) je v pravom stĺpci pod autom: príkon, „vonku / nastavená“ len hodnotami
a dnešné kWh; panel Klíma má graf dňa, energiu, 14 dní, rok a podrobnosti. Meno dlaždice je režim nastavený na Daikine
(`menoRezim`: Kúrenie, Chladenie, Auto, Sušenie, Vetranie), vypnutá Off, bez spojenia Off-line s časom aj menom v jantárovej
farbe rámu; zapnutá má vpravo hore ventilátor (`vent`, `.dl-vent`: päť stĺpcov, A automaticky, mesiac tichý),
`docs/navrhy/teraz-klima-rezim.html`, 27. 11. 2026. Vypnutá klíma drží poslednú hodnotu oboch čidiel (14. 12. 2026), preto vtedy dlaždica
bez teplomera vonku ukazuje vonku „–“, panel nemá teplotu doma ani vonku (s teplomerom ju má vždy) a body vypnutej klímy sú bez teplôt (`bodyDna`, graf sa preruší). Klimatizáciu appka len sleduje, riadenie
a odčítanie z odhadu nabíjania auta sú v `docs/to do later.md`. Aktualizácia firmvéru adaptéra (appka Onecta) môže lokálne
API zrušiť - potom ostáva cloud Onecta (200 volaní za deň) alebo ESP32 Faikin.

## Svetlo Shelly

Návrh a rozhodnutie: `docs/navrhy/svetlo-shelly.html` (možnosť B, U1 + O1, 3. 12. 2026). Žiarovka Shelly Multicolor Bulb Gen3
(komponent `rgbcct:0`, biela 2700 – 6500 K, prechod najmenej 0,5 s - overené na žiarovke) má Outbound WebSocket na `/svetlo-ws`
s kľúčom (pečať so serverom a menom účtu, bez hesla) a drží ju Durable Object `Svetlo` (`worker/src/svetlo.js`, hibernácia, to isté
meno ako `UcetHuawei`). Jadro je `shared/svetlo.js`. Appka **mení len farbu, bielu a jas** (`RGBCCT.Set` bez `on`) - zapína
a vypína ju vypínač a cloud Shelly, aby sa to nebilo; zhasnutému či odpojenému svetlu sa nepošle nič (Worker aj appka).
Na karte Teraz je dom v scéne samostatné tlačidlo `#tz-dom` nad kresbou (poloha z container query v `css/teraz.css`, obal
`#tz-scena-obal`), keď Worker žiarovku pozná; otvorí panel Svetlo (`tzChip` 'svetlo'), zvyšok scény ďalej Elektrinu teraz.
Svietiace svetlo zafarbí okná domu (`oknaSvetla` vo `web/render/teraz-scena.js`, maska z `img/dom-okna.png`, žiara len v tme).
Zmeny idú jedna po druhej, pošle sa len posledná (`web/svetlo.js`), otvorený panel sa pýta na stav každých `SVETLO.obnovaMs`.
Adresu pre žiarovku dáva Nastavenie › Čo máš doma › Svetlo; pripojená žiarovka sa vypnúť nedá (L5b).

## Teplomer v izbe Shelly H&T

Návrh a rozhodnutie: `docs/navrhy/teplomer-doma.html` (P1 + S1 + O3 s nastaviteľnými hranicami + C1 + N1, 8. 12. 2026).
Shelly H&T Gen3 na batériách spí, pýtať sa ho nedá: pri prebudení sa sám pripojí Outbound WebSocketom na `/izba-ws` s kľúčom
(pečať so serverom a menom účtu, spôsob `izba`) a pošle stav. Drží ho Durable Object `Izba` (`worker/src/izba.js`, migrácia v4,
to isté meno ako `UcetHuawei`): posledné meranie `st` a body `b` (najviac jeden za `IZBA.bodMin`, `IZBA.bodyHod` hodín).
WebSocket svetla aj teplomera obsluhuje `handleWsZariadenia` / `cezZariadenie` vo `worker/src/index.js` (`WS_ZARIADENIA`).
Jadro `shared/izba.js` číta `temperature:0`, `humidity:0` a `devicepower:0` podľa API Gen2 - na kuse (firmvér 2.0.3) overené 8. 12. 2026. Z USB hlási každých 5 min, na batérii pri zmene nad prah (meria každú minútu, prahy u nás 0,5 °C a 1 %) a od
firmvéru 0.12.0 aj bez zmeny raz za 2 h (Shelly, „Wake-Up Schemes and Data Reporting“). `IZBA.tichoMin` 4 h sú preto dve
vynechané hlásenia - dlhšie ticho je výpadok (8. – 9. 12. vybitá batéria, 15 h). Appka si stav berie cez `/izba-stav` pri obnove dát a pri ťuknutí na dom (`web/izba.js`).
Ťuk na dom otvorí okno Doma (to isté `#tz-svetlo-sheet` a `tzChip` 'svetlo'): s teplomerom nadpis Doma, veľké čísla, mapa pohodlia
(vlhkosť × teplota, zelené pole hraníc, stopa dneška, `izbaPanel`) a pod čiarou svetlo s farbou zbalenou v „Farba a biela“
(`#tz-svetlo-viac`, pri otvorení okna sa zbalí); bez teplomera je to panel Svetlo ako predtým. Scéna čísla nemá (S1).
V Nastavení › Čo máš doma je vec „Teplomer v izbe“ (`izba`, N1 - „teplomer“ je aj čidlo bojlera): stav, adresa, kroky a hranice
pohodlia s - / + (`izba-v1`, len tento telefón, `zmenPohodlie`). Pripojený teplomer sa vypnúť nedá (L5b).

## Teplomer vonku Shelly BLU H&T

Návrh a rozhodnutia: `docs/navrhy/teplomer-vonku.html` (obloha / elektráreň s vedením, okno s vlhkosťou a predpoveďou, párovanie
tlačidlom, hlásenie každú minútu, 15. 12. 2026). Teplomer vysiela BTHome cez Bluetooth každú minútu (nastaviť sa to nedá, batériu
naše počúvanie nestojí nič) a počuje ho každé Shelly v dosahu - Shelly si nevyberá. Skript (`shared/vonku-skript.js`) počúva
pasívne a raz za minútu, po stlačení tlačidla hneď, pošle `POST /vonku` s kľúčom bez hesla (server, meno, elektráreň; spôsob
`vonku`, dá ho `/vonku-stav`). Ten istý skript môže byť vo viacerých Shelly, platí najnovšie meranie (`krokVonku` v `shared/vonku.js`).
Teplomer domácnosti je ten, na ktorom človek stlačil tlačidlo; iný ho nahradí, až keď starý mlčí `VONKU.tichoMin`. Šifrované
meranie skript neprečíta, vypnutý Bluetooth aj šifrovanie povie Nastavenie. Stav drží `UcetHuawei` (nie nový objekt - učenie klímy
beží tam): `vo:` stav a Shelly, `vb:` body po 5 min za 48 h, `vd:` dni po hodinách s teplotou aj vlhkosťou (pre učenie klímy, V4).
Na karte Teraz so spárovaným teplomerom obloha (`#tz-scena`) otvorí okno Vonku (`tzChip` 'vonku', `web/render/vonku.js`)
a `#tz-elektraren` Elektrinu teraz; bez neho celá scéna Elektrinu teraz. Kým je okno otvorené, appka sa pýta každú minútu
(`sledujVonku`), v okne Nastavenia každých 10 s. Spárovaný teplomer sa vypnúť nedá (L5b).
Shelly má v appke vždy meno pre človeka, nikdy systémové ID (`docs/navrhy/shelly-mena.html`, A, 15. 12. 2026; `menaShelly`
v `shared/shelly-mena.js`): meno zo Shelly (do zariadenia ho pošle až prepínač „Sync device name“ v appke Shelly, skript ho číta pri
každom odoslaní), bez neho vec, ktorú to Shelly meria či riadi (`veciShelly` z `bd:`, `an:`, `zs:`, `zl:`), inak typ; rovnaké
rozlíši číslo. Meno skladá Worker pri `/vonku-stav`. Formát správ overený na kuse 15. 12. 2026.
Dlaždica a panel Klíma berú teplotu vonku z teplomera (`docs/navrhy/teplomer-namiesto-klimy.html`, V1 + Z1 + U1, 15. 12. 2026;
`teplotaVonku`, `krivkaVonku` v `shared/teraz-klima.js`): vlhkosť je vo vete panela, keď teplomer mlčí (`VONKU.tichoMin`), číslo dá
čidlo bežiacej klímy („meria klíma“), bez teplomera je všetko ako predtým. Krivka dňa je vždy z jedného zdroja - čidlá sú na
rôznych miestach. Učenie klímy ostáva na čidle klímy do testu okolo 24. 12. (`docs/to do later.md`); `/historia` preto vracia aj
dni klímy `klima` (`kh:`) a teplomera `vonku` (`vd:`). Teplomer visí na konečnom mieste (severná strana) od 15. 12. okolo 12:10, predtým
ukazoval asi o 2 °C viac ako klíma - porovnávať sa smú len dni od 16. 12.

## Nastavenie › Čo máš doma

Návrh a rozhodnutie: `docs/navrhy/nastavenie-co-mas-doma.html` (A + L5b + P1 + P3, 27. 11. 2026). Sekcia je zoznam vecí
s prepínačom (`DOMA_DEVICES` v `shared/doma.js`, od verzie voľby 2 aj klimatizácia - stará voľba ju raz doplní, keď je zadaná
adresa klimatizácie). Pripojenia zapnutej veci pri Huawei Northbound (`domaSekcia` v `shared/nastavenie-doma.js`): zásuvka
Shelly pri práčke, sušičke a umývačke, riadenie a teplomer pri bojleri, Shelly pri klimatizácii, oznámenia pri elektromobile.
V zozname ich nevidno (`docs/navrhy/nastavenie-doma-cisto.html`, P1 + R2, 29. 11. 2026): zapnutá vec s pripojeniami má vľavo
meno so šípkou a vpravo samostatný prepínač, pod menom riadok len keď je čo povedať (`suhrnVeci`: neozýva sa, prečo sa vypnúť
nedá, beží). Meno otvorí okno veci `#ns-okno` (`appSheet` z `NS_OKNA` = id veci, krok navigácie): meno veci, prepínače
oznámení (P3, tie isté ako v paneloch karty Teraz) a pod nimi všetky jej časti s nadpisom (`casti`, pri bojleri riadenie aj
teplomer). Podnadpis sekcie je počet vecí (pri jednej jej meno) a čo sa neozýva - každý podnadpis karty Nastavenie sa pri
bežnom písme zmestí na jeden riadok, aby boli všetky sekcie rovnako vysoké; stráži to e2e „všetky sekcie rovnako vysoké“.
Trojbodkou sa neorezáva (pri písme 200 % by zmizol text, e2e „väčšie písmo v systéme“), nový podnadpis preto drž krátky. Bojler, ktorý riadi zásuvka (`bojlerRiadeny`), a klimatizácia, ktorej Shelly sa ozval (`klimaUkaz`), sa vypnúť
nedajú (L5b, `zamknuteVeci`) - karta Teraz ich vtedy ukazuje tak či tak. Vypnutá vec vypne oznámenia tohto telefónu, ktoré
k nej patria (P1, `vypniOznamyVeci` vo `web/nastavenie-interactions.js`); oznámenie o konci zo zásuvky platí pre všetky
zásuvky, preto len keď žiadny zapnutý spotrebič zásuvku nemá. Učenie z histórie je vlastná sekcia za Čo máš doma.

## Spotrebič beží

Návrh a rozhodnutie: `docs/navrhy/teraz-bezi-spotrebic.html` (A + 1, 18. 11. 2026), koniec programu a opakovanie
`docs/navrhy/spotrebic-koniec-opakovanie.html` (19. 11. 2026). „Už beží“ v detaile spotrebiča na karte Teraz zapíše beh
práčky, sušičky či umývačky (`BEZI.veci`) do telefónu (`bezi-v1`, `shared/bezi.js`; beh má začiatok `m` aj koniec `k`), len
na ten deň. Práčke a sušičke človek nastaví zvyšok programu z displeja kolieskami hodín a minút (`BEZI.zvysok`), umývačke
čas zapnutia výberom času telefónu (`docs/navrhy/spotrebic-cas-nastavenie.html`, A + D + P1, 22. 11. 2026). „Už beží“ nič
neuloží, len ukáže nastavenie s návrhom (`vecNavrh` v stave); uloží až „Nastaviť“, ktoré zavrie panel a ukáže bublinu
`#vec-bublina` s „Vrátiť“ - aj po „Nebeží“. Kolieska posúva prehliadač (scroll-snap), appka si hodnotu prečíta, keď zastanú;
koliesko, ktoré sa práve točí (`data-toci`), prekreslenie nevráti.
Za deň môže spotrebič bežať viackrát: kým beží, plán ho nerozvrhuje (`behy` v `shared/plan-dna.js`) a jeho odber si berie
z rozpočtu; čo dobehlo, plán ponúkne znova a sušička suší pranie, ktoré ešte nesušila (`mokre`). Bežiaci spotrebič má vlastnú
dlaždicu (`bezi`), dobehnutý dlaždicu s ďalším časom a odrážkou „dnes už 1×“. Overiť to appka nevie – je to na slovo.
Pri Huawei Northbound si behy telefóny domácnosti zdieľajú (`docs/navrhy/bezi-spolocne.html`, A + 1a + 2a, 22. 11. 2026):
zmena ide hneď na `POST /bezi` do objektu `UcetHuawei` (kľúč `bz:`), dnešné behy všetkých telefónov si appka berie pri každej
obnove dát (`web/bezi-spolocne.js`). Zmena, ktorú Worker nepotvrdil, čaká v `bezi-caka-v1` a odpoveď ju neprepíše.
Tichý push Chrome nedovolí (každý push ukáže oznámenie), preto žiadny push. Ostatné zdroje: `docs/to do later.md`.
Oznámenie o konci (`web/koniec.js`, `POST /koniec`) posiela Durable Object `Budik` alarmom presne v čase konca; text skladá appka
(`koniecNotice`) a Worker ho šifruje pre telefón (RFC 8291, `zasifruj` vo `worker/src/webpush.js`). Bojler oznamuje každú zmenu
ohrevu (`zmenaOhrevu` v `shared/bojler.js`) telefónom, ktoré si to zaplí v paneli Bojler dnes (`POST /bojler-oznamenia`).
Worker s novou migráciou Durable Objectu treba nasadiť ručne pred pull requestom (`worker/README.md`).

## Spotrebič na zásuvke Shelly

Návrh a rozhodnutie: `docs/navrhy/pracka-zasuvka.html` (A + U1 + K2 + S2, 26. 11. 2026). Práčka, sušička či umývačka môže mať
vlastnú zásuvku Shelly so skriptom z Nastavenia (`shared/zasuvka-skript.js`, spotrebič je v skripte): každú minútu pošle
`POST /spotrebic` s príkonom a počítadlom energie, relé **nikdy neprepína**. Beh rozoznáva Durable Object `UcetHuawei`
(`krokZasuvky` v `shared/zasuvka.js`, stav `zs:`, prahy `ZASUVKA`): začne po dvoch hláseniach nad prahom, skončí po krátkej
pauze, len keď trval aspoň 0,7 najkratšieho behu (z behov aspoň 15 min, `najkratsiBeh`), po dlhej pauze vždy (K2) a hneď,
keď príkon klesne pod `ZASUVKA.koniecW` spotrebiča - spotrebič je vypnutý (2a + 4, 10. 12. 2026). Medián krátke programy
práčky (25 – 31 min) nechával čakať 30 min. Práčku krátka pauza neskončí nikdy, len vypnutie alebo dlhá pauza
(`ZASUVKA.poVypnuti`, 18. 12. 2026): v pauze programu má 7,9 – 9,9 W a 7. 12. trvala až 17 min, po konci má do 1,7 W. Umývačka po konci drží 5 W, prah vypnutia preto nemá. Pauzu preruší
až `ZASUVKA.drzanie` hlásení nad prahom za sebou - jeden skok čerpadla nie. Beh sa ukáže, až keď nameria `minEnergia`
(10 % `runKwh` programu), s menšou energiou sa zahodí (`falosny`): 3. 12. 2026 umývačka bez programu 2 min brala 866 W
a appka hlásila beh 57 min. Beh ide do spoločných behov `bz:` ako „Už beží“ - kým beží, s koncom podľa typickej dĺžky. Beh dlhší
než typický má od Workera koniec minútu po hlásení; telefón ho preto predĺži na `ZASUVKA.ozyvaMin` po hlásení (`sBeziacimiZasuvkami`,
inak by ho o minútu neskôr mal za skončený) a ukáže ho bez konca - dlaždica príkon a začiatok, detail „od 10:50“ (`koniecNevedno`,
`docs/navrhy/zasuvka-dlhsi-beh.html`, V2 + D2, 9. 12. 2026). Kým sa zásuvka ozýva (`ZASUVKA.ozyvaMin`,
stav chodí s odpoveďou `/bezi`), detail spotrebiča nemá „Už beží“ ani nastavenie času, len zmeraný príkon a vypínač
oznámenia o konci (`zo:`, `web/zasuvka-oznam.js`) - U1. Príkon zásuviek sa odpočíta zo spotreby domu v histórii aj
pri odhade nabíjania auta (`domBezBojlera`). Spotrebič meria jedna zásuvka, iná dostane 409, kým sa prvá ozýva.

## Vlastné zásuvky

Návrh a rozhodnutia: `docs/navrhy/spotrebice-vlastne.html` (Kolo 3 a 4, 11. 12. 2026). Práčka, sušička a umývačka ostávajú
hotová voľba (sekcia vyššie); všetko ostatné (kávovar, Xbox, chladnička…) je vlastná zásuvka Shelly s menom od človeka, ktorú
appka **len sleduje** - nič jej neradí ani neplánuje (ako auto). Účel: odkryje časť spotreby domu a appka sa učí jej odber
po hodinách (od `ZASUVKY.ucenieDni` dní), aby lepšie odhadla voľné slnko pre Plán dňa a bojler. Jadro `shared/zasuvky.js`
(iné ako `shared/zasuvka.js` spotrebičov), skript `shared/zasuvky-skript.js`. Zoznam drží Worker (`zl:`, najviac
`ZASUVKY.max` = 5, kľúč 8 znakov vymyslí Worker), stav každej `zv:<elektráreň>:<kľúč>` (posledné hlásenie, body dňa, dni
s energiou po hodinách a zo slnka). Skript hlási `/zasuvka` každú minútu; bezplatný Durable Object má 100 000 zapísaných
riadkov za deň a po nich zápis zlyhá aj bojleru, preto strop 5 zásuviek (Rasto: radšej každú minútu a menej zásuviek). Appka mení zoznam a berie stav cez
`/zasuvky` (`akcia` pridaj / premenuj / zmaz). Zásuvka, ktorá sa ozýva, nie je v spotrebe domu (`domKw`), zo slnka má podiel
domu (`d` v rozdelení slnka, `podielDomu`) - je súčasťou domu, nie spotrebič v poradí. Texty s menom od človeka sú bez rodu.
V Nastavení › Čo máš doma je jeden riadok Zásuvky (`zasuvky` v `DOMA_DEVICES`, vypnúť sa nedá, kým sa niektorá ozýva)
a okno Zásuvky so zoznamom a pridaním; ťuk na zásuvku otvorí jej okno `zv:<kľúč>` (krok navigácie, `nsOkno`, zatvorenie vedie na
zoznam) s premenovaním, skriptom a odstránením s otázkou (`shared/nastavenie-zasuvky.js`, `web/nastavenie-zasuvky.js`).
Appka berie stav pri každej obnove (`web/zasuvky.js`). Na karte Teraz je v pravom stĺpci za klímou jedna dlaždica Zásuvky
(variant 2, `shared/teraz-zasuvky.js`): príkon všetkých teraz, kWh dnes a počet zapnutých (aspoň `ZASUVKY.zapnutaW`), tichá
zásuvka dá jantárový rám s „!“. Ťuk otvorí panel Zásuvky (`tzVec` 'zasuvky', zoznam, krivka príkonu, energia, 14 dní), ťuk
na zásuvku jej panel (`zv:<kľúč>`, zatvorenie vedie na zoznam). Veľké číslo aj kWh na dlaždici sú súčet zo zaokrúhlených
častí ako Energia dnes. Učenie (`nauceneZasuvky` v `shared/ucenie.js`, Worker mu dá `dniZasuviek`): od `ZASUVKY.ucenieDni`
celých dní (deň, keď zásuvka pribudla, nie je celý; deň hlásenia je v dňoch aj bez energie) odber po hodinách, pracovný
deň a víkend. `domSKlimou` ho pripočíta krát `podiel` - váhu dní domu, keď sa zásuvka už merala: staršie dni ju v dome
majú, takže sa nič nezaráta dvakrát a učenie domu sa nezahodí. Odstránenie zásuvky zmaže model `um:`. Okno zásuvky má
riadok Učenie (`3 z 3 dní merania`, potom „naučené z N dní“).

## Tok iného dňa na karte Teraz

Iný deň v páse nemá nad dlaždicami meno, dátum ani hlášku, ale pole toku ako dnešok (`docs/navrhy/teraz-pole-ine-dni.html`, B, 26. 11. 2026): slnko → dom → sieť za celý deň v celých kWh so stojacími šípkami (`tokDnaModel` v `shared/teraz-scena.js`,
`tokDna` v `shared/teraz.js`, kreslí to isté `tokPoleHtml` do `#tz-tok`, vtedy s `data-den` a vypnuté). Slnko je predpoveď dňa,
spotreba `spotrebaDna` (`shared/spotreba-dna.js`, tá istá ako v detaile dňa karty 7 dní): dom s klímou toho dňa (bez učenia
`HOUSE_BASE_KW`) + bojler podľa `potrebaBojlera` + typický program každého ďalšieho spotrebiča Plánu dňa (auto nie), sieť je
rozdiel zaokrúhlených čísel - netto za deň. Iný deň Plán dňa aj týždeň na Teraz plánujú s kontextom `denCtx`
(`shared/mozem-jadro.js`): plán, dom a klíma toho dňa, nie dneška (16. 12. 2026 sobotná práčka vyšla s dnešným domom o pol hodiny inak). Hláška triedy dňa (`DEN_WORDS.iny`) ostala len
na karte Dnes; pravidlá s „novou vecou“ z PR #525 boli zrušené už predtým.

## Karta 7 dní: hlavná karta a týždeň

Návrh a rozhodnutia: `docs/navrhy/7dni-karta-tyzden.html` (finálny návrh, 6. kolo, schválený 17. 12. 2026). Pásy spotreby po
dňoch na karte (kolá 2 až 5) Rasto zavrhol, nevracať. Karta, týždeň aj detail dňa berú čísla z toho istého `sedemDetail`
(render ho drží v `detailTyzdna`), nič sa neráta druhýkrát. Nadpis je podľa % spotreby týždňa zo slnka (`SEDEM_NADPIS`,
hranice 40 a 60 sú odhad). Riadok dňa má ikonu detailu dňa (`ikonaDna`), teplotu, kopec výroby po polhodinách (`kopec`
v `shared/sedem-dni.js`; jedna mierka výkonu a os hodín pre týždeň) a kWh; zelená časť kopca sú okná `sunWindows`. kWh týždňa
je súčet celých kWh riadkov. Pri 360 × 780 sa karta zmestí bez posúvania, stráži to e2e. Pri väčšom písme ide kopec pod texty
(`@container`). Detail týždňa (`shared/sedem-tyzden.js`, `MAPA_TYZDNA`): mapa hodín, stĺpec deň, riadok hodina, farba len výroba,
pod dňom % zo slnka; karty Spotreba a Čo koľko minie sú ako v detaile dňa v celých kWh, ktoré dajú presne súčet (`celeCasti`).
„Kedy čo zapnúť“ v týždni nie je. Ťuknuté políčko je `weekCell` v stave (nie krok navigácie). Výber hodiny v týždni aj
v grafe dňa zruší druhé ťuknutie aj ťuknutie mimo (`initVyber` vo `web/sedem-interactions.js`) - z pointer udalostí, lebo
Safari na iPhone `click` mimo tlačidiel na document nehlási; posunutie stránky výber nechá. Nameraný dom dneška (`domDnes`) si
appka pýta už pri otvorenej karte, inak by percento po otvorení detailu preskočilo.

## Karta 7 dní: detail dňa

Návrh a rozhodnutie: `docs/navrhy/7dni-detail-dna.html` (A „Z čoho dom v ten deň žije“, 16. 12. 2026). Hore pás 7 dní
(skratka, ikona aj s dažďom a snehom, najvyššia a pod ňou menšia najnižšia teplota; kWh tam pod ikonou počasia vyzerali ako teplota, 18. 12. 2026), pod ním šípka späť s nadpisom, veľké
číslo výroby s vetou, koľko z dňa pokryje slnko, graf 0 – 24 h po polhodinách (spotreba zo slnka, siete a drahej siete,
výroba navyše obrysom, jasná obloha prerušovane), Spotreba po zdrojoch, Čo koľko minie
a zbalené Kedy čo zapnúť a Počasie podrobne. Cena v eurách tam nie je, auto len riadok s km (`autoDna`). Model počíta
`shared/sedem-detail.js` pre všetky dni naraz - os grafu je jedna pre týždeň (`DETAIL_DNA`) - a render ho drží
(`detailTyzdna` vo `web/render/sedem.js`). Deň ide po minútach: výroba z plánu dňa, dom `domSKlimou`, spotrebiče v časoch
Plánu dňa (dnes `planDnaModel` s behmi, iný deň ako Teraz: `najlepsiDen` + `nudzoveCasy`), bojler riadený zásuvkou zo
simulácie a zvyšok potreby `dohrevZoSiete` - **odhad**: najlacnejšie štvrťhodiny mimo drahej siete pred termínom, pri rovnakej
cene neskôr. Súčet iného dňa sa rovná toku dňa na Teraz (`spotrebaDna`). Dnes sú hodiny, ktoré prešli, namerané z histórie
Workera (`web/sedem-dom.js`, `domDnes` v stave, len Huawei Northbound). Ťuknutá hodina grafu je `weekHour` v stave.
Graf (`docs/navrhy/7dni-graf-dna.html`, 17. 12. 2026, návrh 1 s vysvetlivkami dole): ikony a teploty po 3 h sú nad ním, čísla osi
v ploche grafu nad svojou čiarou (bez stĺpca vpravo) a vysvetlivky pod ním na jednom riadku pri 360 px (`GRAF`).
Názov nemá, nad ním je len riadok „ťukni na hodinu“ a po ťuknutí čísla hodiny („12 – 13 h“).

## Panely dlaždíc karty Teraz: jedna kostra

Návrh a rozhodnutie: `docs/navrhy/teraz-panely-zladenie.html` (C + súčet, 28. 11. 2026). Detail spotrebiča, Bojler, Auto
a Klíma majú rovnaké veci na rovnakom mieste: hlava (meno veci, riadok stavu normálnym písmom s príkonom na konci za bodkou),
veľké číslo s vetou (čas od–do, teplota vody a pod ňou dohriatie, km posledného behu, teplota doma), os 0 – 24 h (hore prečo
vtedy - krivka výroby, teplota vody či teploty klímy -, dole pás behov: plné = stalo sa, obrys `data-plan` = plán), akcia
(len „Už beží“), Energia dnes so súčtom vpravo (`spoluKwh` zo zaokrúhlených častí) a pod ňou zbalené `<details>` Behy,
Posledných 14 dní, Nastavenie (riadenie a oznámenia), Prečo. Čo vec nemá, chýba, poradie zvyšku sa nemení. Texty kostry,
`casti` a `krivkaVyroby` sú v `shared/teraz-panel.js`; drahé pásmo je všade „drahá sieť“. Energia spotrebiča bez merania
je odhad z typického programu a podielov Plánu dňa (`behyVeci` v `shared/teraz.js`); zmeraná je, keď zásuvka Shelly pošle
energiu bežiaceho behu a dnešných skončených (`wh`, `dnes` v `infoZasuviek`) - zdroj aj vtedy delí podiel Plánu dňa.
Posledných 14 dní (`dniPanela`, `PANEL_DNI`): bojler z histórie `hd:` cez malý kľúč `bdn:` (zapíše `koniecDna`,
dni od 28. 11. 2026 majú aj `ws` zo siete) so stavom bojlera, auto z behov (`AUTO_NABIJA.dni` 14, súčet zo slnka za 7 dní),
spotrebič počty behov z `bz:` (`pocetBehov`, s `/bezi`), klíma ako predtým. Od staršieho Workera tie riadky chýbajú.
Vrch stĺpcov je najväčší deň + 10 % (`DNI_REZERVA`, 14. 12. 2026 - okrúhly krok natiahol 60 kWh auta na 100), čiary skaly sú pod ním.
Zoznam Nabíjania v paneli Auto ukazuje kWh behu, nie km (spotreba auta sa mení, kWh zo Shelly je presné).
Nový údaj panela patrí na miesto kostry.

## Dlaždice bez farby stavu

Dlaždica ukazuje len čísla (`docs/navrhy/teraz-dlazdice-cisla.html`, B + P1, 27. 11. 2026): veľké číslo so značkou, čo
znamená (`zn`: štart, plný štart = teraz, koniec, ticho), meno, pásik a riadok malých čísel so značkami (`mv`, `male`
v `shared/messages-teraz.js`, značky `znackaIcon` vo `web/render/icons.js`); kedy bude slnko a „2×“ sú odznak pri ikone
(`potom.kratko`). Slová (`odr`, veta odznaku) sú pre čítačku v skrytom texte dlaždice a v detaile spotrebiča ako veta
(`vetaDlazdice`, `#tz-vec-veta`). Auto bez správ o nabíjaní otvorí detail len s menom a vetou.

Rozhodnuté 21. 11. 2026: dlaždice spotrebičov na karte Teraz sú všetky na skle s bielym textom - farba nehovorí,
či slnko stačí, z akej siete ide prúd, ani že spotrebič beží (aj krémová bežiaceho zmizla). Riadok nad dlaždicami
(bodka + „Teraz zo slnka“) aj jeho panel s vysvetlením sú preč. `data-tone` na dlaždici ostáva ako údaj, štýl ho
nefarbí; výnimkou je jantárový rám zásuvky bez spojenia (`chyba`). Ten istý rám s odznakom „!“ pri ikone (`vykricnik`) má
bojler, keď teplomer neposiela teplotu (`teplomerVarovanie` v `shared/teplomer.js`, `docs/navrhy/bojler-teplomer-varovanie.html`,
D2 + V1 + S1, 29. 11. 2026): panel Bojler dnes má pred veľkým číslom jantárový rámček s dôvodom a tlačidlom „Opraviť
v Nastavení“ (jeden krok: Nastavenie, rozbalené Čo máš doma, okno Bojler) a okno Bojler hlášku nad skriptom, keď je teplomer
v telefóne vypnutý, hoci zásuvka teplotu posielala. Úsek na osi v detaile a pás dní sú graf, tie farby majú.

Druhá výnimka (26. 11. 2026, `docs/navrhy/teraz-zapnuty-farba.html`, F1 so žiarou): zapnutý spotrebič - beží („Už beží“), bojleru
zásuvka zapla relé alebo sa auto asi nabíja - má len kruh s ikonou plný biely (`--zapnuty`)
s tmavou ikonou a bielou žiarou (`data-zapnuty`) a dlaždica má biely obrys ako zvolený deň v páse dní (`--obrys-zvoleny`, 26. 11. 2026)
a sklo o 25 % tmavšie - sklo podľa oblohy prekryté čiernou (`--zapnuty-tien`, `docs/navrhy/teraz-zapnuty-tmavsie.html`, T25, 8. 12. 2026). Zelená a oranžová,
farba celej dlaždice, svietiace sklo ani modrý prstenec neprešli. Kto bojler zapína, dlaždica neukazuje (značka ruka / slnko
pri ikone zrušená 26. 11. 2026), povie to panel Bojler dnes; bodka stavu bojlera pri ikone je preč. Sklo dlaždíc
počíta render s oblohou (`skySklo` v `shared/sky.js`, `--dl-sklo`, `docs/navrhy/teraz-dlazdice-sklo.html`, 1, 26. 11. 2026):
tmavé, kým stačí, aby sa dlaždica od oblohy líšila aspoň `SKY.sklo.kontrast`, v tmavej noci svetlé. Pevné svetlé sklo
po západe slnka (2B) na sivej oblohe súmraku splynulo.

Druh riadku plánu `sun` znamená naozaj „na slnku“. Vec, ktorá ide natvrdo po inej (sušička po práčke) a slnko jej
nedá ani `PLAN_DNA.zoSiete`, má druh `siet` (`zoSieteNatvrdo` v `shared/plan-dna.js`) - predtým bola `sun` a appka
v tme hlásila „Teraz zo slnka“ a na karte Dnes ÁNO.

## Plán dňa zo živých dát a učenie z histórie

Návrhy a rozhodnutia: `docs/navrhy/plan-dna-zive-data.html` (balík B, bojler má prednosť pred práčkou, sušičkou
a umývačkou) a `docs/navrhy/plan-dna-ucenie.html` (Worker zbiera, telefón sa učí, tabuľky s váhou podľa veku), 19. 11. 2026.
Zber (`shared/historia.js`, `HISTORIA`): Durable Object `UcetHuawei` skladá z každého nového merania
hodinové súhrny výroby a spotreby domu bez bojlera (`hh:` bežiaca hodina, `hd:` dni) a pri prvom dopyte zásuvky
v novom dni pripíše deň bojlera. V telefóne sa ukladá snímka predpovede dňa (`predpoved-hist-v1`) a história behov
z „Už beží“ (`behy-hist-v1`), lebo `bezi-v1` drží len dnešok. Odložené časti učenia majú termíny v `docs/to do later.md`.

Model pri Huawei Northbound počíta Worker (`docs/navrhy/ucenie-vo-workeri.html`, B + S1 + B1 + O1 + P1, 24. 11. 2026),
aby mali telefóny domácnosti ten istý: `POST /ucenie` (`ucenie` vo `worker/src/ucet.js`) počíta `naucene` najviac
raz za deň a drží ho pod `um:` - nad 60 dňami trvá niekoľko ms a bezplatný Worker má 10 ms. Zápis, ktorý mení
vstup staršieho dňa (uzavretá hodina včerajška, deň bojlera, beh staršieho dňa v `/bezi`), `um:` zmaže. Snímky
predpovede posiela prvý telefón, ktorý ich má (`hs:`, platí prvá, `zlucSnimky`), behy sú spoločné `bz:` za
`HISTORIA.dni` dní (`/bezi` telefónu vracia len dnešok), „Začať odznova“ je spoločné (`uo:`). Telefón sa pýta
raz za deň, s novou dnešnou snímkou a pri „Začať odznova“ (`web/ucenie.js`, `ucenie-worker-v1` s menom elektrárne);
prvýkrát pošle aj všetky svoje snímky, behy a `ucenie-od-v1`. Kým model od Workera nemá, a pri inom zdroji merania,
počíta ho telefón sám - zo snímok a behov, histórie Workera v telefóne niet (`historia-v1` appka pri štarte zmaže, 14. 12. 2026). `/historia` ostáva pre večerný prepis auta zo slnka (`web/auto-den.js`).

Klimatizácia sa učí zvlášť (`docs/navrhy/ucenie-klima.html`, C: M2 + T3 + S1 + N2, 10. 12. 2026): Worker ju odpočíta
z domu ako bojler a auto (`domKw`), hodina celá bez nej zapíše dňu `kd` a `slnkoKlimy` od nej klímu od domu neodpočíta.
Dni klímy `kh:` (`dniKlimy` v `shared/klima.js`: hodiny z počítadla adaptéra `vh`, prvý raz 14 dní z bodov `kt:` a súčtov
adaptéra, s teplotou vonku po hodinách `th`) drží `UcetHuawei` a idú do `/ucenie`. Model je z výrobných údajov Daikinu
po hodinách so zotrvačnosťou (sekcia 6 návrhu, C + B + S3, 10. 12. 2026; nahradil priamku M2): appka sa učí len stratu tepla
domu `ua` a základ (`nauceneKlimy`, `najlepsiZaklad` v `shared/ucenie.js`, `UCENIE_KLIMA`), elektrina hodiny = teplo / COP
z tabuľky stroja (`KLIMA_STROJ`, pokles pri 0 °C = námraza; prepočet na triedu 50 je odhad), najviac strop - strop tabuľky
zdvihnutý druhou najväčšou nameranou hodinou `maxW` (S3; tabuľka sama 3. 12. 2026 studené dni podstrelila). Teplota hodiny
sa posunie o `zotrvacnost` × (priemer predošlého dňa − dňa), chladenie b nad 22 °C za deň, teplota z vonkajšej jednotky
(len z bodov zapnutej klímy - vypnutá drží poslednú hodnotu čidla, overené 14. 12. 2026) a naučený rozdiel oproti
predpovedi (T3, deň bez čidla na predpovedi). Na 13 dňoch chyba 2,17 kWh (priamka 2,62). Hodiny
so zhodnou teplotou sa pri hľadaní zlúčia a strata tepla sa hľadá z `dniHodin` (30) najnovších dní - bezplatný Worker má 10 ms. Starý tvar modelu (`staraKlima`) Worker aj telefón
prepočítajú hneď. Dom sa učí bez klímy (S1): pred `kd` sa očistí hodinou klímy, deň bez nej
vypadne, keď je `UCENIE.minDni` čistých. Plán dňa, tok iného dňa a auto berú `domSKlimou(n, days, d)` (dom + `klimaKw`
po hodinách z predpovede, predošlý deň z predpovede alebo `vcera` modelu), Nastavenie má riadky pri 0 a 10 °C a krivku
s vetou „Pod X °C klíma nestačí“ (`klimaNestaci`). Námraza podľa vlhkosti (D) bola v šume, vlhkosť sa preto len zbiera
(B): predpoveď má `rh` po hodinách a snímka predpovede `v` (staršie snímky bez nej ostávajú platné). Teplota izby sa zatiaľ len zbiera (`dn` v objekte `Izba`,
V3 → V4 v `docs/to do later.md`). Teplomer vonku sa do učenia zatiaľ nepoužíva (U1, sekcia Teplomer vonku).

Plán dňa ráta so živými dátami (`PLAN_ZIVE`): predpoveď za posledným meraním opravuje pomer meranie / predpoveď
za poslednú hodinu (`opravaPredpovede` v `shared/chart-model.js`, jediné miesto - `dayKwAt`), štvrťhodina
teraz je z výkonu teraz a spotreba domu z elektromera bez bežiacich spotrebičov a bojlera (`ziveMeranie`, `freeKw`
v `shared/mozem-jadro.js`). Živé meranie platí len pre kontext teraz - kópie kontextu od polnoci (iné dni, trieda
dňa) ho nevidia. Bojler, ktorý riadi zásuvka, ide v pláne pred všetkými: `simulujBojler` (`shared/bojler.js`) púšťa
to isté `rozhodni` ako Worker nad rozpočtom plánu, práčka a sušička potom idú natvrdo a bojler sa odsimuluje znova
(`bojlerPrvy` v `shared/plan-dna.js`).

Učenie (`shared/ucenie.js`, `UCENIE`) nemá vlastný stav: `web/ucenie.js` po každej obnove dát prepočíta model zo snímok
predpovede a behov, keď nemá model od Workera. Naučená oprava predpovede sa pridáva na jednom
mieste - `sNaucenim` vo `web/render/index.js` pred kreslením; v stave ostáva predpoveď tak, ako prišla, lebo z nej sa
učí. Spotreba domu po hodinách (`ctx.dom`) a potreba bojlera (`potrebaBojlera`) idú do Plánu dňa cez `input.ucenie`.
Potreba bojlera je medián energie dní, ktorú zmerala zásuvka (`b` v `hd:`, 15. 12. 2026), najviac `UCENIE.bojlerWh` - odhad z odberov a strát
M2 (14. 12.) narazil na vtedajší strop 6 kWh, hoci zásuvka merala okolo 8 kWh.
Hodina, v ktorej je medián domu nad `PLAN_ZIVE.domMax` (nabíjanie auta, niečo veľké), sa do profilu domu nezaráta
(`hodinaDomu` v `shared/ucenie.js`, to isté pravidlo má `domDnes` večerného prepisu auta), 24. 11. 2026.
„Začať odznova“ v Nastavení len posunie deň, od ktorého sa učí (`ucenie-od-v1`), a najprv sa pýta v okne `#ns-odznova-sheet`
(`appSheet: 'odznova'`). Sekcia vysvetľuje, čo sa appka naučila (`docs/navrhy/nastavenie-ucenie-vysvetlenie.html`, P1 + V2 + D, 30. 11. 2026): grafy s osami a prerušovanou čiarou bez učenia, veta pod každým, zbalené „Ako sa
appka učí“ (`UCENIE_TEXTS.ako`) a kým nemá `UCENIE.minDni` dní, dieliky dní a „3 z 5 dní“. Strecha má krivku pre každú oblačnosť
(jasno žltá, polojasno biela, zamračené svetlomodrá, `docs/navrhy/nastavenie-ucenie-tri-krivky.html`, 16. 12. 2026): bod je len pri naučenej
hodine (násobok iný ako 1), trieda bez nej má v legende „málo dní“. Nad grafmi je súhrn
(`docs/navrhy/nastavenie-ucenie-suhrn.html`, S2 + S3 + B1): veta a tabuľka „bez učenia → naučené“ - strecha po triedach
oblačnosti za deň (oprava vážená typickým jasným dňom, `VAHA_HODINY`), dom za deň, bojler po pásmach priemernej teploty
vonku. Bojler sa hreje do hranice Hriať do (`bojler.hranica`), bez nej „po termostat“; čiary oddeľujú súhrn, grafy a Ako. Ranné oznámenie (service worker)
ráta s tým istým: appka mu do zrkadla odloží aj `ucenie` a posledný stav bojlera a vstup skladá `swInput`
(`shared/oznamenia.js`, `docs/navrhy/plan-dna-oznamenie-vt.html`, O2, 24. 11. 2026) - živé meranie nemá.

Pásik dlaždice má tri farby (P1): slnko (`podiel`), lacná či bežná sieť a drahé pásmo (`draha`, `podielDrahy`
v `shared/plan-dna.js`; bojler `bojlerDrahaDnes`). Pásik bežiaceho spotrebiča (`behy`) ráta so slnkom, ktoré
ostane po bojleri riadenom zásuvkou (do teraz z jeho záznamu dňa, potom simulácia, `bojlerOdberDna`) a po skôr
zapnutých spotrebičoch - inak by súbeh s bojlerom ukázal slnko, ktoré si vzal bojler (24. 11. 2026). Bojler bez zásuvky (`cheapGrid`) ide len do lacného
pásma, z ktorého ostáva aspoň `PLAN_DNA.lacnaMinMin` (A1) - koniec NT o 7:30 nie je „zapni teraz“.

## Auto mimo Plánu dňa

Návrh a rozhodnutie: `docs/navrhy/auto-mimo-planu.html` (A1 + K2 + B1 + Z1, 24. 11. 2026). Auto v Pláne dňa nie je
(`PLAN_DNA.order`) - nabíjanie riadi človek sám, takže ho nemá ani trieda dňa, karta Dnes ani ranné oznámenie. Dlaždica auta
na karte Teraz (pod bojlerom, bez detailu) povie, koľko kWh a km by dalo slnko, keby auto viselo na nabíjačke celý deň
a práčka, sušička ani umývačka nebežali (`shared/auto-slnko.js`): prebytok nad naučenou spotrebou domu a nad bojlerom riadeným
zásuvkou (simulácia ako v Pláne dňa, `bojlerDna`), len minúty nad minimom nabíjačky (`AUTO_SLNKO.minKw`), najviac jej príkon.
Telefón číslo ráno zamrazí (`auto-den-v1`, `web/auto-den.js`) a po západe slnka ho raz prepíše skutočnosťou: výroba z krivky dneška,
dom z hodín `/historia` (hodina s behom „Už beží“ alebo nad `PLAN_ZIVE.domMax` sa nahradí naučeným profilom, `domDnes`) a bojler
zo záznamu zásuvky. Iný deň v páse dní ukáže odhad z jeho predpovede (`autoDna`).

Nabíjanie auta meria Shelly 3EM-63W Gen3 na ističi wallboxu (`docs/navrhy/auto-shelly-3em.html`, A + R2 + T1 + P2 + O1 + H2, 6. 12. 2026; odhad zo spotreby domu z `docs/navrhy/auto-nabija.html` je zrušený). Skript z Nastavenia › Čo máš doma › Elektromobil
(`shared/auto-skript.js`, profil triphase aj monophase, energia = odber + vrátená) každú minútu pošle `POST /auto-meranie` s príkonom,
fázami a počítadlom. Durable Object `UcetHuawei` posunie stav (`krokAuta` v `shared/auto-nabija.js`, kľúč `an:`, prahy `AUTO_NABIJA`):
začne po dvoch hláseniach nad `zapW`, prestávka pod `vypW` beh neukončí, kým netrvá `pauzaMin` (R2) - koniec je jej začiatok.
Medzera v hláseniach uzavrie beh bez oznámenia. Energia je z počítadla, zo slnka najviac diel auta z rozdelenia slnka (sekcia
nižšie). Body príkonu sú v `ab:` (P2: biela čiara nad výrobou v paneli Auto).
Behy odhadu spred 6. 12. ostali v `an:` a dobehnú (H2, `stavAutaZ`). Príkon auta sa odpočíta zo spotreby domu vo Workeri
(`domKw`, ako zásuvky). Pri zmene pošle push tým, čo si to zapli (`/auto-oznamenia`, `ao:`), v noci potichu (`autoTiche`). Appka
si stav berie cez `/auto` pri každej obnove (`web/auto-nabija.js`). Počas nabíjania je dlaždica zapnutá ako spotrebič (biely kruh,
T1: km behu, štart a kW); keď Shelly mlčí dlhšie než `ozyvaMin`, má jantárový rám a Off-line. Jedno zariadenie: iné dostane 409,
kým sa prvé ozýva. Kým sa ozýva, elektromobil sa v Nastavení vypnúť nedá (L5b). 3EM nevie, či je auto nabité, preto texty
nehovoria „nabité“. Meria sa nezávisle od toho, či sa niekto pýta.

## Slnko pre merané spotrebiče

Návrh a rozhodnutie: `docs/navrhy/slnko-spotrebicov.html` (možnosť 3, 9. 12. 2026 - auto po zotmení hlásilo 10 % zo slnka,
lebo meranie siete zaostalo za rozbehom). Pri každom novom meraní Huawei Worker rozdelí slnko (`rozdelenieSlnka`, `sl` v `m:`,
`shared/slnko-spotrebicov.js`): zvyšok domu = výroba − dodávka − príkon meraných spotrebičov z ich posledných hlásení
(`prikonySpotrebicov`), slnko pre spotrebiče = výroba nad zvyškom domu, v poradí `SLNKO_SPOTREBICOV.poradie` (klíma, bojler,
zásuvky podľa začiatku behu, auto), každý najviac svoj príkon; nikomu nepridelené (`volne`) smie vziať, kto sa rozbehol po
meraní. Bojler (`zaznamenaj`), zásuvky (`krokZasuvky`, štvrťhodiny `q` v behu aj skončených behoch) a auto (`krokAuta`) rátajú
zo slnka najviac svoj diel (`slnkoPre`, platí `platnostMin`), bez rozdelenia všetko zo siete. Klíma ostáva po hodinách
(`slnkoKlimy`) - je prvá v poradí, pravidlo je to isté. Appka berie podiel spotrebiča na zásuvke zo štvrťhodín (`sMeranim`
v `shared/teraz.js`) pre Energiu dnes, úseky na osi aj pásik dlaždice; beh bez `q` (spred nasadenia) ide podľa Plánu dňa
(podiel 0 až 1). Plán dňa sám ďalej ráta s predpoveďou a auto nepozná.

## Scéna toku energie na karte Teraz

Návrh a rozhodnutia: `docs/navrhy/teraz-tok-energie.html` (návrh 1). Namiesto veľkého čísla kW je hore scéna: dom
je čiarová kresba `img/dom.png` (biele čiary na priehľadnom pozadí) s výplňou `img/dom-vypln.png` pod ňou
(vyrába ju `scripts/dom-vypln.js` z kresby; pri zmene kresby ju vyrob znova). Ten istý skript vyrába
`img/dom-okna.png`: tabuľky dvoch okien na štíte pod panelmi, ktoré v tme svietia, akoby bol niekto doma, okrem
`TERAZ_OKNA_SPANOK` (0:00–5:00 miestneho času; rozhoduje `oknaSvietia` v `shared/teraz-scena.js`). Dom stojí na kopci a zem, dom aj
elektráreň sú plné, aby za nimi nebolo vidno dážď, sneh ani oblaky (`docs/navrhy/teraz-scena-zem.html`, počasie B);
farbu zeme berie z oblohy (`--s2`). Dážď a sneh preto padajú až za kopec - výška zrážok `--wx-prec-h` sa ráta
z `--scena-h` (`css/zaklad.css`, `docs/navrhy/pocasie-sneh-slnko-zem.html`, 26. 11. 2026); keď sa zmení výška hlavičky
alebo scény, zmeň aj ju. Sneh sú náhodné vločky vo veľkých dlaždiciach a lúče slnka nepravidelný kužeľ, oboje so
semienkom vo `web/pocasie.js`. Elektráreň a vedenie kreslí
`web/render/teraz-scena.js`, čo kresliť (čísla, lúče, body), počíta `shared/teraz-scena.js`. Panely na kresbe
hľadia doľava, preto slnko živej oblohy svieti z ľavého horného rohu (`--wx-sx` v `css/zaklad.css`) a krajina je
zrkadlová. Scéna čísla nemá: sú v poli toku `#tz-tok` pod pásom dní (`tokPoleHtml`, 22. 11. 2026,
`docs/navrhy/teraz-pole-noc-bezi.html`, 1A) - slnko → dom → sieť, bez slov, biele ako všetok text na holej oblohe,
medzi nimi vedenie s impulzom smerom toku. Iný deň má v tom istom poli tok celého dňa (pozri vyššie), takže dlaždice
stoja v každom dni na tej istej výške. Ťuknutie na pole aj na scénu otvorí panel Elektrina teraz (s elektromerom).
Číslo, ktoré appka pozná, je tam vždy, aj nulové („0,0“; `cisla` v modeli scény). Impulzy na vedení scény (výboj s chvostom) sú SMIL, nie CSS -
pri obmedzenom pohybe ich preto skrýva CSS a ukáže šípku smeru; v poli toku je impulz CSS a pri obmedzenom pohybe
tiež ustúpi šípke. Bodka stavu merania je v hlavičke za miestom (na stred riadku),
ťuknutie ukáže len bublinu, ktorej nadpis začína tou istou bodkou; `#tz-stav` je do prvého prekreslenia skrytý a `boot.js` ho pri chybe odkryje.

## Tlačidlo Späť

Späť najprv zatvára, čo je otvorené na karte, kde človek je (detail, panel, okno, bublina, krok sprievodcu). Keď by sa
vrátilo na inú kartu, ide rovno na Teraz, na holej karte Teraz ukáže bublinu „Ďalším stlačením sa appka zatvorí“ a až
ďalšie appku zavrie – rozhodnuté 27. 11. 2026 (možnosť A, predtým 5 krokov naprieč kartami). Ku kartám, na ktorých človek
bol predtým, sa nevracia; v prehľade so stĺpcami sú všetky stĺpce jedna karta. Každý krok (`navStep` vo `web/state.js`)
je položka histórie s poradím `i` (`web/nav-history.js`); 0 je štart (bublina), 1 Teraz. Na Teraz a na štart appka pri
Späť skáče `history.go` (`kamSpat`), položky iných kariet v histórii ostanú a len sa preskočia.
**Položka histórie smie pribudnúť len pri ťuknutí** – Chrome položku pridanú bez neho pri ďalšom Späť preskočí.
Riešenie so strážnou položkou vracanou pri Späť (#501) preto na S22 zatváralo appku priskoro. Zatváranie krížikom
ide cez `stepBack` (`web/nav-back.js`), nie cez nový krok, inak by Späť zatvorené znovu otvorilo.

## Tarifa po zložkách

Návrh a rozhodnutie: `docs/navrhy/bojler-m2.html` (časť 1 a C2, 2. 12. 2026). Obrazovka Ceny v sprievodcovi tarify má elektrinu
od dodávateľa po pásmach (`komodita` pri pásme), distribúciu za kWh, ročné poplatky dodávateľovi a distribúcii a prebytok
do siete Nič / Výkup / Virtuálna batéria (`zlozky` v tarife, `shared/tarifa-ceny.js`). Celkovú cenu pásma (`price`, ktorú berie
Štatistika, Plán dňa a všetko ostatné) dopočíta `sCenami`: elektrina + distribúcia + ročné poplatky na kWh odberu zo siete za
posledný rok. Odber aj dodávku za rok dáva Huawei Northbound z getKpiStationYear (`buyPower`, `ongrid_power`, tento rok + zvyšok
minulého, `parseNbSietRok`, `pv.sietRok` raz za `NB.rokMs`); appka ich zapíše do uloženej tarify (`novyOdber` vo `web/refresh.js`),
bez merania ráta s `TARIFA_ZLOZKY.odberKwh` a povie to. Staršia tarifa má len `price` a platí ďalej. Pre riadenie spotreby
sú ceny bez paušálov (`cenyRiadenia`): virtuálna batéria Greenlogy odpočíta pripísanú kWh napoly z NT a VT, takže kým za rok
odber prevyšuje dodávku, kWh prebytku má cenu priemeru elektriny pásiem; pri ročnom prebytku sieť stojí len distribúciu.

### Odber z faktúry a ročná pripomienka cien

Návrh a rozhodnutie: `docs/navrhy/tarifa-odber-pripomienka.html` (B + P2 + R3, O2, F1, B1, 2. 12. 2026). Odber a dodávka za rok
sú v `zlozky` s pôvodom `odberZ` (spôsob merania alebo `faktura`) a dňom `odberD`. Meranie ich zapíše, keď ho spôsob vie
(`sietRok` v SPOSOBY, dnes len `huawei-northbound`), najviac raz za deň (`odberSaZmenil`), a má prednosť aj pred faktúrou.
Obrazovka Ceny má skupinu Vyúčtovanie: koniec posledného zúčtovacieho obdobia (`zuctovanie` v tarife) vždy, odber z faktúry,
keď nie je čerstvo z merania (`odberZoZdroja`, `PRIPOMIENKA_CIEN.cerstveDni`), dodávku len pri virtuálnej batérii; po prechode
na iný zdroj ostane posledná hodnota s poznámkou (`vyuctovanieModel` v `shared/setup-texts.js`). Pripomína sa každá tarifa
s cenami (`shared/tarifa-pripomienka.js`): týždeň pred koncom obdobia, v deň konca a týždeň po ňom, bez zadaného obdobia od
výročia potvrdenia (F1). Potvrdenie (`potvrdene`) je uloženie obrazovky Ceny či zhrnutia sprievodcu (`ceny` pri uložení) alebo
„Je to aktuálne“ v bubline `#ceny-bublina` na karte Teraz, ktorá sa ukáže raz ku každej pripomienke (B1, `ceny-videne-v1`);
stará tarifa dostane pri prvom štarte dnešok. V Nastavení je počas pripomienok jantárový text pri Tarife, po poslednej červený.
Oznámenia posiela budík `Budik` vo Workeri (`POST /pripomienka-cien`, kľúče `k:ceny0` – `k:ceny2`, značka `OZNAMENIA.ceny`):
appka mu termíny s textami posiela pri štarte a pri zmene tarify, len keď telefón má odber oznámení (`web/ceny-pripomienka.js`).

## Verzia odkazu s nastavením

Odkaz `#nastavenie=…` nesie verziu formátu (`v`, `SHARE_LINK_VERSION` v `shared/config.js`).
Appka z obchodu bude často staršia ako web, z ktorého niekto odkaz poslal, a nesmie z neho nič
zahodiť potichu. **Keď pribudne čokoľvek, čo staršia appka z odkazu nevie prečítať** (značka
meniča či spôsob pripojenia, úroveň ceny, mena, nové pole), **zvýš `SHARE_LINK_VERSION`** a spusti
`UPDATE_GOLDEN=1 npm test`. Staršia appka potom povie „Odkaz je z novšej verzie appky“. Stráži to
`test/golden/odkaz.json`: zmena formátu bez novej verzie zhodí test, aj pri prepise golden súboru.
Návrh: `docs/navrhy/odkaz-verzia.html`.

## Nemenné pravidlá

- **Žiadny build krok, framework ani bundler.** Stránka sa servíruje tak, ako leží v repozitári.
- **Žiadne runtime závislosti.** Externé knižnice sú len dve a obe z CDN s hashom v `integrity` – pri
  zmene verzie treba zmeniť aj ten (cdnjs ho uvádza pri súbore), inak ho prehliadač nespustí. QR kód
  je v `index.html`, načítaný s `defer` a nepovinný. MapLibre je výnimka len pre kartu Radar (schválená 7. 11. 2026): načítava sa až pri jej otvorení, adresa a hashe sú v `RADAR.maplibre` v `shared/config.js`. Písma sú v repozitári
  (`fonts/`, licencia OFL), nie z Google Fonts. Písmo appky je podmnožina len so znakmi
  appky – keď texty dostanú nový znak, vyrob ju znova podľa `scripts/font-subset.js` (ohlási to
  `test/font-subset.test.js`). Vývojové závislosti (lint, testy) sú v poriadku.
- **Typy cez JSDoc a `tsc --checkJs`**, nie cez `.ts` súbory.
- **Doménová logika patrí do `shared/`** a nesmie sa dotýkať DOM, siete ani `Date.now()`.
  Čas a dáta do nej vstupujú ako parametre, aby sa dala testovať.
- **Jedno miesto pravdy.** Konštanta, ktorá je v `shared/config.js`, sa nikde inde nepíše
  natvrdo. To isté platí pre výpočet: ak ho potrebuje appka aj Worker, žije v `shared/`.
- **Jeden stav a jedno prekreslenie.** Stav appky je objekt vo `web/state.js` (úložisko `web/store.js`), mení sa
  výhradne cez `setState` a prekresľuje výhradne cez `render` vo `web/render/index.js`.
  Render funkcie sú čisté: čítajú stav, zapisujú do DOM, nič nevolajú späť.
- **Slovenčina** v komentároch, textoch pre používateľa aj v správach commitov.
- **KISS.** Keď sú dve riešenia rovnako dobré, vyhráva jednoduchšie.

## Content-Security-Policy

`index.html` má CSP v značke `<meta>` (GitHub Pages hlavičky nevie): skripty len vlastné a z cdnjs,
nič vložené v HTML, pripojenia len na vymenované adresy. Keď appka začne čítať z novej adresy alebo
načítavať novú knižnicu, patrí aj do CSP – inak to prejde testami (sieť podvrhujú) a zlyhá až
v prehliadači. Stráži to `test/csp.test.js`. Do HTML nepíš `<script>` s obsahom, `<style>` ani
`onclick=`; štýl v atribúte `style` povolený je (grafy). `obloha/index.html` CSP nemá, je to len presmerovanie.

## Pozor na kaskádu v CSS

**Invariant: nič nesmie prebiť utilitu `.hidden`.** Keď jej appka pridá triedu, prvok musí
zmiznúť – inak by ukazovala niečo, čo tvrdí, že skrýva.

`.hidden` preto ako **jediné miesto v štýloch (`css/`) používa `!important`**. Nie je to
nedbalosť: skôr stála len na konci súboru a spoliehala sa na poradie, lenže poradie
rozhoduje iba pri rovnakej špecificite. Pätnásť pravidiel s `display` ju prebíjalo a dve
z nich sa naozaj prejavili. Vymenúvať, čo je zakázané (ID selektory, potomkovské
selektory, …), nefunguje – to sme už raz skúsili a chyba prišla dierou, ktorá v zozname
nebola. Inde `!important` nepíš. Jedinou ďalšou výnimkou je `prefers-reduced-motion`, ktoré
musí vypnúť animácie a prechody všade – z rovnakého dôvodu: nesmie ho nič prebiť.

Štýly sú rozdelené podľa kariet v `css/` a `index.html` ich načítava v pevnom poradí – to poradie je poradie
kaskády. Pred všetkými ide `pocasie.css` (vrstvy počasia v pozadí), potom `zaklad.css` (premenné, písmo, hlavička, sklá), `rozlozenie.css` posledný (navigácia, rozloženie
na šírku, `.hidden`, útlm pohybu). Nový súbor patrí medzi ne; štýl karty do súboru tej karty.

Kontroluje to e2e test „`.hidden` skryje každý prvok v stránke“, ktorý prejde všetky
prvky vo všetkých kartách. Nový prvok netreba nikam dopisovať – test ho uvidí sám.

## Dotyk a kurzor

**Pravidlo: rozhoduj podľa typu vstupu, nie podľa druhu udalosti.**

Prehliadač po každom ťuknutí prstom dopošle aj kurzorové udalosti – `mouseover`, `mousemove`,
`click`, `mouseout`, `mouseleave`. Kód písaný pre myš tak beží aj pod prstom, hoci o ňom nevie.
Tooltip grafu ukázaný prstom nám takto zhasínal `mouseleave` do 15 ms: na displeji z neho ostalo
bliknutie a ťuknutie na graf prakticky nefungovalo. Kurzor a pero preto obsluhujú pointer udalosti
s kontrolou `pointerType !== 'touch'`, prst má vlastný kód nad touch udalosťami (`bindTouch`
vo `web/teraz-gestures.js` a `web/day-pager.js`).

Typ zariadenia nezisťuj – žiadne `maxTouchPoints`, `@media (hover: hover)` ani userAgent. Appka
reaguje na to, čím sa práve ovláda, nie na to, čo to je za prístroj; mobil s myšou aj notebook
s dotykovým displejom sú bežné. Z toho istého dôvodu nie je v `css/` ani jedno pravidlo
`:hover` – na dotyku by ostávalo visieť po ťuknutí.

V CSS to isté hovorí `touch-action`. `none` znamená, že prehliadač nad prvkom nesmie nič, ani
posunúť stránku – patrí len úchytkám na ťahanie (kruh rozvrhu tarify v sprievodcovi). Plochy,
cez ktoré človek scrolluje popri ceste, majú `pan-y` (posuvník dňa `.mz-os` na karte Dnes, pás dňa
`.day-track` v detaile dňa karty 7 dní): zvislé posúvanie si necháva
prehliadač, vodorovné gesto JS. Kde `touch-action` nie je, rozhoduje prehliadač o oboch smeroch –
to je pre bežný obsah správne, dopisovať ho netreba.

Mapa a časová os karty Radar majú `touch-action: none`: karta zaberá celú obrazovku, stránka sa na nej neposúva.

**Stránka sa nezväčšuje** (rozhodnuté 16. 12. 2026, aj pre iPhone): `user-scalable=no` vo viewport `index.html`,
`touch-action: pan-x pan-y` na `:root` (`css/zaklad.css`) a `web/bez-zoomu.js` ruší `gesturestart` Safari - okrem
mapy Radaru, ktorá si dva prsty rieši sama. Kto zväčšenie potrebuje, má väčšie písmo v systéme. Pravidlo axe
`meta-viewport` je preto v e2e testoch celej stránky vypnuté; stráži to e2e „stránka sa nezväčšuje“.

**Karty sa ťahom prsta nelistujú**, len ťuknutím v navigácii. Ťah do strán má
dve miesta: dni v detaile dňa karty 7 dní (`web/day-pager.js`, rozhodnutia v `shared/day-pager.js`)
a pás kariet pod číslami na karte Dnes. Pás posúva prehliadač sám (CSS scroll-snap, `web/mozem-karty.js`
len zladí bodky a šípky), žiadny vlastný kód nad touch udalosťami; zvislý ťah cez neho posúva stránku a myš
ho posúva šípkami ‹ › po stranách bodiek (bodky sú len ukazovateľ - pri ôsmich kartách by sa ako tlačidlá na prst nezmestili). Ďalšie miesto pridávaj len s rovnakým rozmyslom
(návrh: `docs/navrhy/dnes-upravy.html`). Pri dňoch v detaile karty 7 dní platí:
Obsah dňa ide za prstom a vedľa neho stojí susedný deň, ktorý nakreslil ten istý render (appka ho na
chvíľu zavolá so susedným dňom a výsledok skopíruje) – iný kód na kreslenie dňa preto nepíš. Kópie
sú bez `id` (inak by boli v stránke dvakrát), takže štýly obsahu dňa stoja na triedach, nie na `id`. Posun
počas ťahu nie je v stave; do stavu ide až deň, na ktorom pás zastal. Na kraji sa pás len poddá,
z detailu von vedie šípka späť (prvý čip v riadku dní). Myš ťahať nemusí – čipy a šípky na klávesnici.
V prehľade so stĺpcami sa dni listujú ťahom v stĺpci 7 dní, pás je v ňom.
Návrh: `docs/navrhy/7dni-listovanie-dni.html`.

Kontrolujú to e2e testy v skupinách „ťah prstom a tlačidlo Späť“ a „posuvník dňa prstom“: ťuknutie bez jediného pohybu
prsta musí bežec presunúť a nechať ho tam, zvislý ťah cez posuvník čas nesmie zmeniť.

## Ako overovať

```bash
npm run check     # lint, formát, typy, jednotkové testy s pokrytím
npm run test:e2e  # Playwright: všetky karty, interakcie, prístupnosť
cd worker && npx wrangler deploy --dry-run --outdir dist
```

Pokrytie `shared/` musí ostať aspoň 90 % riadkov, inak `npm test` zlyhá. Okrem súhrnu platí prah aj pre
každý súbor zvlášť (85 % riadkov, 75 % vetiev, `FILE_MIN` v `test/run.js`), aby nový modul bez testov
nezapadol v priemere. Test, ktorý načíta ten istý modul viackrát (`import('…?značka')`), patrí do
`test/bez-pokrytia/` – v jednom behu s ostatnými by Node 22 pokrytie toho modulu spočítal zle.
Kruhový import a import appky z `shared/` zhodí `test/cykly.test.js` – keď dva moduly potrebujú jeden druhého,
spoločné výpočty patria do tretieho (takto vzniklo `shared/mozem-jadro.js`).
Export, ktorý nikto nepoužíva (ani testy), zhodí `test/nepouzite.test.js` – keď zmena prestane
niečo používať, zmaž aj definíciu. Očakávané texty
v e2e testoch sa počítajú tou istou funkciou ako v appke, takže test odhalí rozdiel medzi
modelom a tým, čo je naozaj v DOM.

Predpoveď je zamknutá súborom `test/golden/forecast.json`. Zmenu výpočtu potvrď cez
`UPDATE_GOLDEN=1 npm test` a popíš ju v pull requeste – inak ide o neúmyselnú regresiu.

Keď meníš vzhľad, pusti `npm run screenshots` a pribalené obrázky daj do toho istého pull
requestu – inak sa README rozíde s appkou. V CI to zámerne nebeží: generátor berie prehliadač
z Playwrightu, takže by každá aktualizácia Chromia sčervenala PR, ktorý sa vzhľadu ani netýka.
(Písma sú v repozitári, `fonts/`, takže od verzie na CDN už snímky nezávisia.) Na jednom stroji sú obrázky bajtovo rovnaké,
takže rozdiel v `git status` znamená naozajstnú zmenu vzhľadu.

## Nasadenie a cache: `boot.js` zladí staré a nové súbory

GitHub Pages posiela každý súbor s `cache-control: max-age=600` a bez revalidácie. Appka nemá
build krok, takže `index.html` a každý modul vo `web/` a `shared/` je samostatný súbor
s vlastnou platnosťou cache – prehliadač ich po nasadení vie desať minút miešať. CDN pred
GitHub Pages (Fastly) sa pri nasadení čistí (hneď po ňom odpovedá `X-Cache: MISS`, `Age: 0`),
starú verziu drží len prehliadač. Zmiešanie zabije appku ešte pred prvým `render()` a v stránke
ostane statické HTML: `00:00`, „načítavam…" a prázdna karta. Vedú k tomu dve cesty:

- **Export medzi modulmi.** Nasadenie pridá export do modulu A a zároveň ho začne importovať B.
  Prehliadač so starým A v cache a novým B hodí pri linkovaní `SyntaxError` („does not provide
  an export named …“) a nespustí nič z grafu modulov. To isté pri presune alebo premenovaní
  exportu (#232, #233, #235). Úplne nový súbor nevadí, ten v cache ešte nie je.
- **Prvok v HTML a `byId`.** `byId` vo `web/dom.js` na chýbajúci prvok zámerne hodí výnimku.
  Stalo sa to naozaj, keď jedno nasadenie odstránilo `#week-curve-now-badge` z HTML aj
  z `dom.js` naraz.

**Ochrana: `index.html` nespúšťa `app.js` priamo, ale cez `boot.js`.** Ten appku načíta
dynamickým `import()` a keď sa to nepodarí (linkovanie aj výnimka pri štarte), stiahne všetky
vlastné `.js` súbory stránky znova cez `fetch(…, { cache: 'reload' })` – tým prepíše cache –
a raz obnoví stránku. Samotné obnovenie by nestačilo: prehliadač pri ňom overí len stránku,
moduly vezme z cache. Druhé zlyhanie v tej istej karte už stránku neobnoví (príznak
v `sessionStorage`), ale ukáže hlášku – chyba vtedy nie je v cache a slučka by nič nevyriešila.

Zmeny preto netreba rozkladať na viac nasadení: export aj prvok v HTML môžu pribudnúť, zmiznúť
či sa presunúť v tom istom nasadení, ktoré ich začne alebo prestane používať. Kto trafí zmiešanú
cache, uvidí jedno obnovenie stránky navyše.

Čo treba držať:

- Appka sťahuje karty 7 dní, Radar, Štatistika a Nastavenie až po štarte (`web/parts.js`) –
  tie `boot.js` nechráni. Keď ich `import()` zlyhá, appka namiesto karty ukáže hlášku s tlačidlom,
  ktoré stiahne súbory znova a obnoví stránku (najviac raz). Kontroluje to e2e skupina „nasadenie
  a cache: karty načítané neskôr“. Nový modul pre tieto karty patrí do ich časti, nie do jadra.
- `boot.js` **nesmie nič importovať staticky** – musí sa spustiť, aj keď je zvyšok grafu
  rozbitý. Z toho istého dôvodu `index.html` nenačítava žiadny iný modul appky.
- `boot.js` je v cache tiež, takže jeho nová verzia musí fungovať so starým `index.html`
  a naopak. Stačí nemeniť meno `app.js` ani `#hdr-status`, kam píše hlášku.
- Service worker ranného oznámenia (`sw.js` v koreni) **súbory appky
  necachuje** – nesmie, inak by obišiel `boot.js`. Registruje sa s `updateViaCache: 'none'`,
  aby prehliadač bral jeho statické importy zo `shared/` vždy čerstvé (dynamický `import()`
  service worker nesmie). Každý push musí niečo ukázať, preto pri chybe ukáže výzvu pozrieť
  appku. Meno `sw.js` nemeň – zaregistrované telefóny by ostali na starom. Staré odbery
  drží `obloha/sw.js`, ktorý len importuje koreňový, preto sa adresy v `sw.js` rátajú od
  `import.meta.url`, nie od rozsahu. Android oznámenie pripíše nainštalovanej appke (jej logo) len
  vtedy, keď rozsah service workera leží v jej rozsahu.

Kontrolujú to e2e testy v skupine „nasadenie a cache“: starý modul musí skončiť jedným
obnovením a naštartovanou appkou, chyba, ktorú obnovenie nevyrieši, hláškou bez slučky. Testy
starý modul podstrčia cez `page.route` (lokálny server cache nemá). So skutočnou HTTP cache
prehliadača – server s `max-age=600`, bez `page.route` – to bolo overené ručne, pre export aj
pre `byId`.

## Proces

Vetvy `claude/<téma>`, jeden pull request na tému, commit správy v štýle `feat: …`,
`fix: …`. Pred zlúčením musí byť CI zelené. Každý nový pull request dostane hneď zapnutý Automerge
(squash, `gh api -X PUT repos/rastislavsk/ray-mon/pulls/<číslo>/ccr/auto_merge -f merge_method=squash`),
zlúči sa sám, keď CI prejde - rozhodnuté 16. 12. 2026.
