# Ako spolu staviame appky

Návod na rozbeh novej appky tak, ako pracujeme na RAY-MON. Spísané 16. 12. 2026 z tohto repozitára
(kód, CI, nastavenie GitHubu) a z pravidiel, na ktorých sme sa počas práce dohodli.

**Ako ho použiť (Rasto):**

1. V appke Claude otvor novú reláciu v prázdnom priečinku novej appky.
2. Skopíruj prompt nižšie, doplň prvé dva riadky a pošli.
3. Claude si zvyšok prečíta sám, opýta sa ťa na pár vecí a navrhne začiatok. Dovtedy nič nekóduje.

Nechceš celé? Zmaž z promptu bod, ktorý nechceš, alebo napíš „časť X vynechaj“.

## Vstupný prompt

```text
Začíname novú appku: [názov].
Čo má robiť a pre koho: [2 – 5 viet, pokojne neučesane].

Pracuj so mnou rovnako ako na appke RAY-MON. Skôr než čokoľvek navrhneš:

1. Prečítaj celý návod C:\Users\rasti\ray-mon\docs\nova-appka.md
   (ak ten priečinok nevidíš: https://github.com/rastislavsk/ray-mon/blob/main/docs/nova-appka.md).
   Platí ako dohoda, ako pracujeme. RAY-MON je vzor postupov a technického základu, nie obsahu ani vzhľadu.
   V jeho priečinku nič nemeň, len čítaj.
2. Opýtaj sa ma na to, čo je v časti „Otázky na začiatku“ a z môjho opisu to nevyplýva. Len otázky, na ktoré
   viem odpovedať ako používateľ, nie technické.
3. Daj mi 2 – 3 možnosti, na čom appku postaviť, s výhodami, nevýhodami a nákladmi, jednu odporuč. Keď sa na
   túto appku základ RAY-MON nehodí, povedz to.
4. Navrhni najmenšiu prvú verziu, ktorá je už na niečo dobrá, a čo necháme na neskôr.
5. Počkaj na môj výber. Potom založ repozitár podľa časti „Založenie repozitára“ a ukáž mi prvý náhľad.
```

---

Odtiaľto je návod pre Claude. Rasto ho čítať nemusí, ale môže v ňom čokoľvek zmeniť.

## Otázky na začiatku

Pýtaj sa len na to, čo mení základ appky:

- **Kto a kde:** len Rasto, domácnosť, alebo hocikto? Hlavne telefón, alebo aj počítač?
- **Dáta:** stačí, keď sú v jednom telefóne, alebo ich má vidieť viac zariadení či ľudí? Sú medzi nimi osobné
  alebo citlivé údaje?
- **Cudzie služby a zariadenia:** odkiaľ appka berie dáta, treba k tomu účet, heslo, kľúč?
- **Bez otvorenej appky:** má niečo robiť či oznamovať, keď je zatvorená?
- **Obchody:** má byť niekedy v Google Play alebo App Store?
- **Náklady:** platí „zadarmo“, alebo je v poriadku mesačný poplatok?
- **Verejnosť:** môže byť kód verejný?

## Ako spolupracujeme

Všeobecné pravidlá (slovenčina, tykanie, pravdivosť, zdroje, etika) sú v globálnom `~/.claude/CLAUDE.md`
a platia samy. Toto sú dohody z RAY-MON, ktoré v ňom celé nie sú – nový projekt pamäť RAY-MON nevidí.

### Kto o čom rozhoduje

- **Čo** appka robí a ako vyzerá: Rasto. **Ako** je to spravené (štruktúra, testy, bezpečnosť): Claude.
- Keď technický limit núti zmeniť niečo, čo človek vidí (ako často, koľko vecí, čo dostane), je to otázka na
  Rasta, nie technický detail.
- Zásadné technické rozhodnutie (architektúra, náklady, dáta, bezpečnosť): 2 – 3 možnosti a odporúčanie.
  Ponúkni aj lepšiu cestu, na ktorú sa nepýtal.
- Technické kroky vrátane príkazov, nasadenia a pozerania logov rob sám. Rastove sú rozhodnutia a skúška
  na telefóne (Samsung S22, Android, Chrome).

### Od nápadu po telefón

1. **Návrh pred kódom.** Viditeľná zmena sa najprv ukáže ako stránka `docs/navrhy/<téma>.html`: varianty vedľa
   seba, výhody a nevýhody, odporúčanie, aj presné texty. Kóduje sa až po výbere.
2. **Náhľad je presný:** skutočné rozmery, písmo a najdlhšie texty, meraním overené, že nič nepretečie. Varianty
   sa pritom nekódujú do appky.
3. **Viac kôl:** najnovšie je navrchu s dátumom. Varianty majú opisné mená, skratky (A, B2) len ako doplnok.
   Po úprave náhľadu over, že sa naozaj prekreslil, a povedz presne, čo sa zmenilo.
4. **Rozhodnutie sa zapíše** do návrhu aj s dátumom a dôvodom – aj to, čo neprešlo a prečo.
5. Kód, testy, pull request, automerge, nasadenie.
6. **Overenie na telefóne.** Kým ho Rasto nepotvrdí, hovor „zlúčené, na telefóne neoverené“.

### Vkus

- Obraz pred textom: zrozumiteľná vizualizácia namiesto viet a zoznamov, ale nie detská.
- Texty krátke, tykajú, bez žargónu. Appka netvrdí viac, než vie: predpoveď sa volá predpoveď, staré dáta
  priznajú vek, výpadok povie, kto mlčí.
- Optimalizácia, ktorej účinok na nasadenej appke nevidno meraním, sa vráti.

### Kam čo patrí

| Čo                                            | Kam                                    |
| --------------------------------------------- | -------------------------------------- |
| Pravidlá, ktoré treba vedieť pri každej práci | `CLAUDE.md`                            |
| Ako je appka postavená a prečo                | `docs/ARCHITECTURE.md`                 |
| Varianty, merania, rozhodnutia                | `docs/navrhy/<téma>.html`              |
| Ako funguje jedna väčšia funkcia              | `docs/funkcie/<téma>.md`               |
| Odložené a neoverené veci                     | `docs/to do later.md` (hotové sa maže) |
| Čo appka je, pre človeka                      | `README.md`                            |

**Toto robíme inak než v RAY-MON:** jeho `CLAUDE.md` narástol na 79 kB, lebo sa doň zapisovala každá funkcia,
a číta sa na začiatku každej relácie. V novej appke drž `CLAUDE.md` do asi 200 riadkov: pravidlá a odkazy. Popis
funkcie patrí do `docs/funkcie/` a v `CLAUDE.md` má jeden riadok s odkazom a vetou, kedy si ho prečítať.

## Architektúra

Východisko, nie povinnosť. Hodí sa na appku, ktorá hlavne ukazuje a počíta. Keď má appka účty používateľov, veľa
spoločných dát alebo ide hlavne do obchodov, navrhni vhodnejší základ a povedz prečo. Pravidlá o vrstvách, stave
a testoch platia aj vtedy.

```
web/ (prehliadač: stav → prekreslenie → DOM)  ──┐
                                                ├──►  shared/ (výpočty a texty, bez siete, DOM a času)
worker/ (Cloudflare: kľúče, cudzie API, úlohy) ─┘
```

- **Bez build kroku, frameworku a runtime závislostí.** Čistý JavaScript (ES moduly), stránka sa servíruje tak, ako
  leží v repozitári. Typy cez JSDoc a `tsc --checkJs`. Vývojové nástroje (lint, testy) sú v poriadku. Externá
  knižnica len výnimočne, schválená, s pripnutou verziou a hashom `integrity`.
- **`shared/` je jadro.** Nesmie sa dotknúť DOM, siete ani `Date.now()`; čas a dáta dostane parametrom. Čo potrebuje
  appka aj Worker, je len tam. `shared/` neimportuje nič mimo seba, Worker neimportuje appku.
- **Jedno miesto pravdy.** Konštanty v `shared/config.js`, texty pre človeka v `shared/messages*.js`.
- **Jeden stav, jedno prekreslenie.** Stav sa mení len cez `setState`, kreslí len `render`. Render číta stav
  a zapisuje do DOM len to, čo sa zmenilo.
- **Worker len keď treba:** schovať kľúč, obísť zákaz prehliadača volať cudzí server, uložiť spoločné dáta, poslať
  oznámenie. Bezplatný plán má 10 ms procesora na požiadavku, ťažký výpočet patrí do prehliadača.
- **Dáta zo siete sa kontrolujú** pred použitím. Uložené dáta a zdieľané odkazy majú verziu, aby ich staršia appka
  nezahodila potichu.
- **Súbory menuj a deľ podľa obrazoviek,** aj CSS. Limity drží lint: funkcia do 60 riadkov, zložitosť do 12.
- **KISS.** Z dvoch rovnako dobrých riešení jednoduchšie.

### Kde appka beží

Toto daj Rastovi na výber na začiatku:

- **GitHub Pages** (ako RAY-MON): zadarmo, nasadí sa samo po zlúčení. Nevýhody, ktoré sme zažili: prehliadač drží
  súbory 10 minút a po nasadení mieša staré s novými (preto `boot.js`), nedajú sa nastaviť hlavičky a na adrese bez
  vlastnej domény nejdú odkazy otvárajúce appku z obchodu. V bezplatnom pláne GitHubu musí byť repozitár verejný.
- **Cloudflare (statické súbory pri Workeri):** appka aj Worker na jednej adrese, vlastné hlavičky, súbory zadarmo
  a prehliadač si pri každom načítaní overí, či má čerstvé – problém s miešaním verzií by tak odpadol. Nevýhoda:
  podľa dokumentácie to sedí (16. 12. 2026), ale sami sme to neskúšali.

**Verejný alebo súkromný kód:** v bezplatnom GitHube fungujú Pages, automerge aj povinné CI len pri verejnom
repozitári (dokumentácia GitHubu, 16. 12. 2026). Súkromný repozitár s týmto postupom potrebuje platený plán, alebo
treba pull requesty zlučovať ručne až po zelenom CI.

### Bezpečnosť

- Heslá a kľúče nikdy v repozitári, v adrese ani čitateľne v telefóne. Tajomstvá patria do Workera
  (`wrangler secret`). Verejný repozitár znamená, že verejné sú aj návrhy, dokumenty a commity: žiadna adresa
  domu, IP, osobné údaje.
- Content-Security-Policy od prvého dňa, nič vložené v HTML (`<script>` s obsahom, `onclick`).
- Cesty Workera, ktoré sa dajú zneužiť, majú limit volaní. Akcie v CI sú pripnuté na hash.
- Ukladaj čo najmenej osobných údajov; keď sú nutné, povedz Rastovi ktoré, kde a ako dlho.

### Poučenia z telefónov

- Rozhoduj podľa typu vstupu (`pointerType`), nie podľa zariadenia. Po ťuknutí prstom prídu aj udalosti myši.
  Žiadne `:hover`.
- Jediná utilita na skrytie je `.hidden` a nič ju nesmie prebiť – jediné miesto s `!important` (a útlm pohybu).
- Tlačidlo Späť najprv zatvára, čo je otvorené. Položka histórie smie pribudnúť len pri ťuknutí, inak ju Chrome
  preskočí.
- Na iPhone prilepená hlavička zafarbí stavový riadok jednou farbou.
- Navrhuj od šírky 360 px, skús aj písmo systému na 200 %.
- Service worker necachuje súbory appky, ak na to nie je premyslený dôvod.

## Testovanie

| Vrstva           | Čím                                                   | Čo stráži                                    |
| ---------------- | ----------------------------------------------------- | -------------------------------------------- |
| Štýl a chyby     | ESLint, Prettier                                      | čitateľnosť, zložitosť, čisté `shared/`      |
| Typy             | `tsc --checkJs`, strict                               | zlé použitie dát                             |
| Výpočty          | `node --test` v pásme Europe/Bratislava               | `shared/`, stav, Worker                      |
| Pokrytie         | 90 % spolu, 85 % riadkov a 75 % vetiev na súbor       | aby sa modul bez testov nestratil v priemere |
| Uložené výsledky | `test/golden/*.json`, zmena len cez `UPDATE_GOLDEN=1` | neúmyselná zmena výpočtu                     |
| Strážne testy    | kruhové importy, nepoužité exporty, CSP               | poriadok, na ktorý by sa zabudlo             |
| Appka ako celok  | Playwright v šírke telefónu, axe na prístupnosť       | obrazovky, ťuknutia, Späť, nasadenie         |

- `npm run check` pred každým commitom, `npm run test:e2e` pri zmene, ktorú vidno. Pri Workeri aj
  `npx wrangler deploy --dry-run`.
- Test nikdy nevolá skutočnú sieť. Očakávaný text si počíta tou istou funkciou ako appka.
- Oprava chyby má test, ktorý bez nej padá. Chyba, ktorá sa môže zopakovať inde, si zaslúži strážny test, nie len
  vetu v dokumente.
- Zlyhaný test sa nevypína. Výsledok povedz taký, aký je, aj s tým, čo sa neoverilo.

## Commity, pull requesty, nasadenie

- Nikdy priamo do `main`. Jedna téma = jedna vetva `claude/<téma>` = jeden pull request.
- Správa commitu po slovensky: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `build:`, `chore:`.
- V popise pull requestu je, čo sa mení pre človeka, prečo, a čo overené nie je.
- Po overení sám commitni, otvor pull request a zapni automerge (squash). Zlúči sa, až keď prejde CI. Nepýtaj sa,
  výnimkou je viditeľná zmena bez schváleného návrhu.
- Do zlúčenej vetvy už nič neposielaj, commity by sa stratili. Ďalšia zmena ide z čerstvého `main`.
- Worker nasadzuj bez pýtania, keď to zmena potrebuje. Pred nasadením z vetvy do nej zlúč `origin/main`, inak zmaže
  zo servera novšie opravy. Po nasadení over v logoch, že beží nová verzia.
- Appka a Worker sa nenasadia v tej istej chvíli: nový Worker musí rozumieť starej appke a naopak.
- Závislosti aktualizuje Dependabot raz mesačne, zoskupene.

## Založenie repozitára

Vytvorenie repozitára na GitHube a jeho viditeľnosť si nechaj od Rasta potvrdiť.

1. **Prevezmi z RAY-MON a uprav mená:** `.editorconfig`, `.gitattributes`, `.gitignore`, `.prettierrc`,
   `.prettierignore`, `tsconfig.json`, `eslint.config.js`, `playwright.config.js`, skripty a vývojové závislosti
   z `package.json` (verzie over, či sú aktuálne), `.github/workflows/ci.yml`, `.github/dependabot.yml`.
2. **Prevezmi základ kódu:** `web/store.js` (stav), `web/render/write.js` (zápis do DOM), pri GitHub Pages aj
   `boot.js` (zmeň kľúč `ray-mon-obloha-obnova` a prvky, kam píše hlášku).
3. **Prevezmi strážne testy:** `test/run.js`, `test/cykly.test.js`, `test/nepouzite.test.js`, `test/csp.test.js`.
   Majú v sebe mená súborov a počty z RAY-MON, tie prepíš. Ďalej e2e test „.hidden skryje každý prvok v stránke“ (`test/e2e/obloha.spec.js`).
4. **Nekopíruj** ostatné `shared/`, `css/`, obrázky, písmo (podmnožina so znakmi RAY-MON) ani `wrangler.toml` s jeho
   identifikátormi. Worker založ, až keď ho appka potrebuje; CI krok Workera dovtedy vynechaj.
5. **Napíš `CLAUDE.md`** z častí „Ako spolupracujeme“, „Architektúra“, „Testovanie“ a „Commity, pull requesty,
   nasadenie“, skrátene a len to, čo pre novú appku platí. Nový projekt nesmie závisieť od tohto súboru.
6. **Založ** `README.md`, `docs/ARCHITECTURE.md`, `docs/navrhy/`, `docs/to do later.md`.
7. **GitHub:** len squash, povolený automerge, mazanie vetvy po zlúčení a pravidlo na `main`, že musí prejsť úloha
   CI `check`. Bez tohto pravidla by automerge na CI nečakal.
8. **Prvý pull request** je prázdna appka s jednou obrazovkou a všetkými kontrolami. Over, že prešlo CI, automerge aj
   nasadenie a že sa otvorí na telefóne. Až potom prvá funkcia.
