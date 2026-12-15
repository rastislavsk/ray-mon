// Texty ranného oznámenia a pripomienky (shared/oznamenia.js). Čisté funkcie bez DOM.

import { MINUTES_PER_DAY } from './config.js';
import { kmBehu } from './auto-nabija.js';
import { predOdberom } from './bojler-m2.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { mozemTexts, planDnaRowText } from './messages-mozem.js';
import { andList, cap, dniSlovo, hm, onDay, polite } from './messages-zaklad.js';
import { localDateKey, localMinutes } from './solar.js';

// ---- Ranné oznámenie (shared/oznamenia.js) -------------------------------------------
// Jedno oznámenie ráno: nadpis o dni a v texte poradie spotrebičov. Text do ~200 znakov, zamknutá
// obrazovka ukáže 2–4 riadky. Pri bežných spotrebičoch bez ceny, pri aute km a úspora.

/** Výhľad dní bez slnka: „od štvrtka“, „do stredy“ - meno dňa v druhom páde. */
const DNA_GEN = /** @type {Record<string, string>} */ ({
    Zajtra: 'zajtra',
    Pondelok: 'pondelka',
    Utorok: 'utorka',
    Streda: 'stredy',
    Štvrtok: 'štvrtka',
    Piatok: 'piatka',
    Sobota: 'soboty',
    Nedeľa: 'nedele',
});
/** @param {string} name */
const dnaGen = (name) => DNA_GEN[name] ?? name.toLowerCase();

/** Výhľad dní bez slnka: vety, ktoré sa v tónoch líšia. */
const VYHLAD_SAY = {
    drzy: { oper: 'oper dnes', vyuzi: 'využi dnešok', stihni: 'stihni' },
    slusny: { oper: 'operte dnes', vyuzi: 'využite dnešok', stihni: 'stihnite' },
};

/**
 * Dni bez slnka za sebou (shared/vyhlad.js): prvý z nich (`name` ako v Pláne dňa, „Zajtra“, „Štvrtok“),
 * koľko ich je a deň pred nimi (`pred`, null keď začínajú zajtra).
 * @typedef {{ name: string, date: string, index: number, pocet: number, pred: string | null }} BehBezSlnka
 */

/** „Zajtra slnko nebude“, „Od štvrtka 4 dni bez slnka“. @param {BehBezSlnka} b */
function behVeta(b) {
    if (b.pocet === 1) return `${cap(onDay(b.name))} slnko nebude`;
    return `Od ${dnaGen(b.name)} ${b.pocet} ${dniSlovo(b.pocet)} bez slnka`;
}

/**
 * Čo s tým dnes: pred zajtrajškom „Oper dnes.“, inak „Veľké pranie stihni do stredy.“ Bez práčky
 * doma „využi dnešok“ a „veľké veci“.
 * @param {BehBezSlnka} b @param {boolean} pracka @param {import('./messages-zaklad.js').Voice} voice
 */
function behRada(b, pracka, voice) {
    const S = VYHLAD_SAY[voice];
    if (!b.pred) return `${cap(pracka ? S.oper : S.vyuzi)}.`;
    return `${pracka ? 'Veľké pranie' : 'Veľké veci'} ${S.stihni} do ${dnaGen(b.pred)}.`;
}

/**
 * Výhľad v rannom oznámení (docs/navrhy/vyhlad-dni-bez-slnka.html): nadpis a úvod textu, pred
 * ktorým ide dnešný plán. Výstraha (`zmena` null) - dni bez slnka; zmena oproti tomu, čo oznámenie
 * povedalo naposledy (`predtym` - vtedajší prvý deň bez slnka): „Lepšie: …“, „Horšie: …“. Rada,
 * čo stihnúť, len keď dnes slnko je (`dnes`). Bez výhľadu null.
 * @param {{ beh: BehBezSlnka | null, zmena: import('./vyhlad.js').Zmena | null, predtym: string | null, dnes: boolean, pracka: boolean }} v
 * @param {import('./messages-zaklad.js').Voice} [voice]
 */
export function vyhladNoticeText({ beh, zmena, predtym, dnes, pracka }, voice = 'drzy') {
    if (zmena === 'zmizli') return { title: 'Lepšie: zamračené dni zmizli', uvod: 'Predpoveď už dni bez slnka nečaká.' };
    if (!beh) return null;
    const veta = behVeta(beh);
    const rada = dnes ? behRada(beh, pracka, voice) : '';
    if (!zmena) {
        if (!beh.pred && beh.pocet === 1)
            return { title: `${veta} – ${pracka ? VYHLAD_SAY[voice].oper : VYHLAD_SAY[voice].vyuzi}`, uvod: '' };
        return { title: veta, uvod: rada };
    }
    const dni = `${beh.pocet} ${dniSlovo(beh.pocet)}`;
    const title = {
        neskor: `Lepšie: ${(predtym ?? beh.name).toLowerCase()} predsa so slnkom`,
        skor: `Horšie: zamračí sa už ${onDay(beh.name)}`,
        dlhsie: `Horšie: bez slnka ${dni}`,
        kratsie: `Lepšie: bez slnka len ${dni}`,
    }[zmena];
    return { title, uvod: [`${veta}.`, rada].filter(Boolean).join(' ') };
}

/** Vety oznámení, ktoré sa v tónoch líšia. */
const NOTICE_SAY = {
    drzy: {
        pusti: 'Pusti ich, keď treba, najlepšie v lacnom pásme.',
        remind: 'Pripomeň o',
        fail: 'Nepodarilo sa mi ho vypočítať. Pozri appku.',
    },
    slusny: {
        pusti: 'Pustite ich, keď treba, najlepšie v lacnom pásme.',
        remind: 'Pripomenúť o',
        fail: 'Nepodarilo sa ho vypočítať. Pozrite appku.',
    },
};

/**
 * Nadpis a text ranného oznámenia z plánu dňa: na slnku v poradí podľa času, auto s km,
 * čo počká na iný deň, čo pôjde v lacnom pásme.
 * @param {{ rows: import('./plan-dna.js').PlanRow[], sunEnd: number | null, weak: boolean }} d @param {import('./messages-zaklad.js').Voice} [voice]
 */
export function planNoticeText({ rows, sunEnd, weak }, voice = 'drzy') {
    const T = mozemTexts(voice).MOZEM_ITEM_TEXTS;
    const low = (/** @type {string} */ id) => T[id].name.toLowerCase();
    const none = rows.length > 0 && rows.every((r) => r.kind === 'none');
    const parts = [...sunParts(rows, low), ...elsewhereParts(rows, low)];
    if (none) parts.push(NOTICE_SAY[voice].pusti);
    return {
        title: noticeTitle(
            rows.some((r) => r.kind === 'sun'),
            sunEnd,
            weak,
            none,
        ),
        body: parts.join(' '),
    };
}

/**
 * Čo pôjde zo slnka: spotrebiče v poradí podľa času.
 * @param {import('./plan-dna.js').PlanRow[]} rows @param {(id: string) => string} low
 */
function sunParts(rows, low) {
    /** @type {string[]} */ const parts = [];
    const plain = rows.flatMap((r) => (r.kind === 'sun' ? [r] : [])).sort((a, b) => a.start - b.start);
    if (plain.length) parts.push(`${cap(plain.map((r) => `${low(r.id)} ${hm(r.start)}`).join(' · '))}.`);
    return parts;
}

/**
 * Čo pôjde zo siete hneď po inej veci (sušička po práčke), čo počká na iný deň a čo pôjde v lacnom pásme.
 * @param {import('./plan-dna.js').PlanRow[]} rows @param {(id: string) => string} low
 */
function elsewhereParts(rows, low) {
    /** @type {string[]} */ const parts = [];
    /** @type {Map<string, string[]>} */ const later = new Map();
    for (const r of rows) if (r.kind === 'later') later.set(r.day.name, [...(later.get(r.day.name) ?? []), low(r.id)]);
    for (const [day, list] of later) parts.push(`${cap(andList(list))} radšej ${onDay(day)}.`);
    for (const r of rows) if (r.kind === 'siet') parts.push(`${cap(low(r.id))} ${hm(r.start)} zo siete.`);
    const cheap = rows.flatMap((r) => (r.kind === 'cheap' ? [r] : []));
    if (cheap.length)
        parts.push(`${cap(andList(cheap.map((r) => low(r.id))))} v lacnom pásme od ${hm(Math.min(...cheap.map((r) => r.start)))}.`);
    return parts;
}

/** Nadpis oznámenia o dni. @param {boolean} sun @param {number | null} sunEnd @param {boolean} weak @param {boolean} none */
function noticeTitle(sun, sunEnd, weak, none) {
    if (sun && sunEnd !== null) return sunEnd <= 12 * 60 ? 'Dnes slnko len dopoludnia' : `Dnes slnko do ${hm(sunEnd)}`;
    if (none) return 'Tento týždeň slnko nestačí';
    return weak ? 'Dnes zamračené celý deň' : 'Dnes slnko na spotrebiče nestačí';
}

/**
 * Pripomienka spotrebiča z prepočítaného plánu: „teraz“, keď je na rade, inak čo sa zmenilo.
 * @param {import('./plan-dna.js').PlanRow} row @param {number} nowMin @param {import('./messages-zaklad.js').Voice} [voice]
 */
export function reminderText(row, nowMin, voice = 'drzy') {
    const name = mozemTexts(voice).MOZEM_ITEM_TEXTS[row.id].name;
    if (row.kind === 'sun' && row.start <= nowMin + 15)
        return { title: `${name} · teraz`, body: `${cap(planDnaRowText(row, voice).why)}. Dobehne o ${hm(row.end)}.` };
    if (row.kind === 'sun') return { title: `${name} až o ${hm(row.start)}`, body: 'Slnko sa posunulo, skôr by to išlo zo siete.' };
    if (row.kind === 'siet')
        return {
            title: row.start <= nowMin + 15 ? `${name} · teraz` : `${name} o ${hm(row.start)}`,
            body: `${planDnaRowText(row, voice).why} Dobehne o ${hm(row.end)}.`,
        };
    if (row.kind === 'later') return { title: `${name} radšej ${onDay(row.day.name)}`, body: 'Zatiahlo sa a dnes by to išlo zo siete.' };
    if (row.kind === 'cheap')
        return { title: `${name} v lacnom pásme`, body: `Slnko dnes nestačí, od ${hm(row.start)} je elektrina lacná.` };
    return { title: `${name} dnes nie`, body: 'Slnko podľa predpovede tento týždeň nestačí.' };
}

/**
 * Pevné texty oznámení: tlačidlá v oznámení, oznámenie, keď sa plán nedal vypočítať, a sekcia
 * Oznámenia v Nastavení (stavy povolenia v `stav`).
 * @param {import('./messages-zaklad.js').Voice} [voice]
 */
export function oznameniaTexts(voice = 'drzy') {
    const p = polite(voice);
    const say = NOTICE_SAY[voice];
    return {
        remind: (/** @type {number} */ at) => `${say.remind} ${hm(at)}`,
        open: 'Otvoriť plán',
        remindFail: {
            title: 'Pripomienka sa neobjednala',
            body: p ? 'Pozrite plán dňa v appke.' : 'Pozri plán dňa v appke.',
        },
        fail: { title: 'Plán na dnes', body: say.fail },
        title: 'Oznámenia',
        hint: 'Ráno plán dňa: kedy pustiť ktorý spotrebič',
        hintOn: (/** @type {number} */ hour) => `Ráno o ${hour}:00 plán dňa`,
        switchLabel: 'Ranný plán dňa',
        switchSmall: 'jedno oznámenie denne, čo kedy pustiť',
        when: 'Kedy',
        whenSmall: 'ráno o',
        uses: p ? 'Ráta so spotrebičmi z položky Čo máte doma.' : 'Ráta so spotrebičmi z položky Čo máš doma.',
        privacy: 'Server appky si pamätá len adresu, kam tento telefón ráno zobudiť, a čas. Polohu ani prístup k meniču nevidí.',
        stav: {
            ok: '',
            caka: 'Zapínam…',
            plocha: 'Na iPhone pošle appka oznámenia, len keď je pridaná na plochu: Zdieľať → Pridať na plochu.',
            zakazane: p
                ? 'Oznámenia máte v telefóne vypnuté. Zapnite ich v nastaveniach prehliadača pre túto stránku.'
                : 'Oznámenia máš v telefóne vypnuté. Zapni ich v nastaveniach prehliadača pre túto stránku.',
            nepodporuje: 'Tento prehliadač oznámenia neposiela.',
            bezElektrarne: p
                ? 'Najprv zadajte polohu a panely, inak nemám z čoho rátať.'
                : 'Najprv zadaj polohu a panely, inak nemám z čoho rátať.',
            chyba: p ? 'Oznámenia sa nepodarilo nastaviť. Skúste znova.' : 'Oznámenia sa nepodarilo nastaviť. Skús znova.',
        },
    };
}

// ---- Koniec programu a bojler (docs/navrhy/spotrebic-koniec-opakovanie.html) ----------------
// Oznámenie príde s obsahom: text o konci skladá appka pri zápise (koniecNotice), o bojleri Worker
// pri zmene ohrevu (worker/src/ucet.js).

/** Čo je po programe hotové. @type {Record<string, string>} */
const HOTOVE = { pracka: 'Pranie je hotové.', susicka: 'Sušenie je hotové.', umyvacka: 'Riad je umytý.' };

/**
 * Oznámenie o konci programu: „Práčka dobehla“ a čo je hotové, pri praní aj čo sušička - podľa plánu dňa
 * v čase zápisu (`caka`: sušička a či ju v tej chvíli utiahne slnko). Nové oznámenie nahradí staré, preto nesie všetky
 * dnešné behy (`behy`, najnovší prvý; minúty dňa, `wh` len zo zásuvky Shelly; docs/navrhy/oznamenia-jedna-sprava.html).
 * @param {{ id: string, name: string, caka: { name: string, slnko: boolean } | null, behy?: Array<{ m: number, k: number, wh?: number }> }} k
 */
export function koniecText({ id, name, caka, behy = [] }) {
    const veta = caka ? (caka.slnko ? `${caka.name} má teraz slnko.` : `${caka.name} pôjde zo siete.`) : '';
    const cas = (/** @type {number} */ min) => minutesToTimeStr(min % MINUTES_PER_DAY);
    const riadky = behy.map((b) => `${cas(b.m)} – ${cas(b.k)}${b.wh === undefined ? '' : ` · ${fmt1(b.wh / 1000)} kWh`}`);
    const uvod = [HOTOVE[id] ?? 'Program skončil.', veta].filter(Boolean).join(' ');
    return { title: `${name} dobehla`, body: [uvod, ...riadky].join('\n') };
}

/**
 * Zmena ohrevu bojlera: zapol sa, vypol sa a prečo.
 * `appka` - prepla ho appka podľa prebytku (`kw`), `termostat` - voda je nahriata či znova chladne,
 * `rucne` - prepnutý v Shelly pri ručnom režime, `spojenie` - zásuvka nemala spojenie a vypla sa sama, `hranica` - voda
 * dosiahla hranicu teploty (docs/navrhy/bojler-hranica.html), `termin` - zapol ho, aby bola voda v termíne (minúta dňa)
 * nahriata (docs/navrhy/bojler-termin.html), `najnizsia` - voda klesla pod najnižšiu teplotu `najnizsia`, `najnizsiaKoniec` -
 * je znova nad ňou (docs/navrhy/bojler-najnizsia.html), `draha` - vypol, lebo začala drahá sieť. Pri zapnutí podľa plánu
 * `odber` (minúta dňa najbližšieho zvyčajného odberu) a `koniec` (koniec úseku plánu) povedia, pre čo a do kedy hreje
 * (docs/navrhy/bojler-hlasky.html, Ozn1).
 * @param {{ zapol: boolean, dovod: import('./bojler.js').DovodZmeny, kw: number | null, hranica?: number | null,
 *   termin?: number | null, najnizsia?: number, odber?: number | null, koniec?: number | null }} z
 */
export function bojlerZmenaText({ zapol, dovod, kw, hranica, termin, najnizsia, odber, koniec }) {
    const title = zapol ? 'Bojler sa zapol' : 'Bojler sa vypol';
    const prebytok = kw === null ? '' : `${fmt1(kw)} kW`;
    /** @type {Record<typeof dovod, string>} */
    const body = {
        appka: zapol ? `Prebytok ${prebytok} · riadi Ray-mon` : prebytok ? `Prebytok klesol na ${prebytok}.` : 'Prebytok klesol.',
        termostat: zapol ? 'Voda chladne, termostat znova kúri.' : 'Voda je nahriata (termostat).',
        rucne: 'Prepnutý ručne v Shelly.',
        spojenie: 'Zásuvka nemala spojenie, vypla sa pre istotu.',
        hranica: `Voda má ${hranica ?? ''} °C, viac nehreje.`,
        termin: `Aby bola voda do ${minutesToTimeStr(termin ?? 0)} nahriata, hreje aj zo siete.`,
        plan: textPlanu(odber, koniec),
        draha: 'Začala drahá sieť, zo siete teraz nehreje.',
        nahriata: 'Voda je nahriata, viac netreba.',
        najnizsia: `Voda klesla pod ${najnizsia ?? ''} °C, dohrieva ju.`,
        najnizsiaKoniec: `Voda má znova viac ako ${najnizsia ?? ''} °C.`,
        planKoniec:
            termin == null ? 'Na zvyčajné odbery je teplej vody dosť.' : `Teraz netreba, podľa plánu znova o ${minutesToTimeStr(termin)}.`,
    };
    return { title, body: body[dovod] };
}

/**
 * Text zapnutia podľa plánu: pred ktorým odberom a do kedy, keď to plán vie.
 * @param {number | null | undefined} odber @param {number | null | undefined} koniec
 */
function textPlanu(odber, koniec) {
    if (koniec == null) return 'Hreje v najlacnejšom čase, aby bola voda pripravená.';
    const pred = odber == null ? '' : ` pred ${predOdberom(odber)}`;
    return `Hreje v najlacnejšom čase${pred}, do ${minutesToTimeStr(koniec)}.`;
}

/**
 * Oznámenie o termíne bojlera (docs/navrhy/bojler-termin.html, N2): `nestihne` - hreje kvôli termínu, ale nestihne ho,
 * `nestihla` - v termíne nahriata nie je, `ticho` - v termíne sa zásuvka neozýva (od `kontaktAt`), bojler nehreje.
 * `t` je posledná teplota vody (bez teplomera null).
 * Pri „Len učení“ (docs/navrhy/bojler-m2.html) `odber`: voda nebude pripravená na zvyčajný odber v minúte `info.min`.
 * @typedef {{ druh: 'nestihne' | 'nestihla' | 'ticho' | 'odber', info: import('./bojler.js').TerminInfo, t: number | null, kontaktAt?: number }} TerminOznam
 */

/**
 * Text oznámenia o termíne: nadpis s termínom, teplota a kedy bude voda asi nahriata. Časy v pásme elektrárne `tz`.
 * @param {TerminOznam} o @param {string} tz
 */
export function terminText({ druh, info, t, kontaktAt }, tz) {
    const termin = minutesToTimeStr(info.min);
    const voda = t === null ? '' : `Má ${Math.round(t)} °C`;
    if (druh === 'ticho') {
        const od = kontaktAt === undefined ? '' : ` od ${minutesToTimeStr(localMinutes(new Date(kontaktAt), tz))}`;
        const posledna = t === null ? '' : ` Naposledy ${Math.round(t)} °C.`;
        return { title: `Voda sa nestihla nahriať do ${termin}`, body: `Zásuvka bojlera sa neozýva${od}.${posledna}` };
    }
    if (druh === 'odber')
        return {
            title: `Voda nebude pripravená na odber okolo ${termin}`,
            body: `${voda ? `${voda}. ` : ''}Bojler sa do ${termin} nestihne nahriať.`,
        };
    const kedy = info.dohreje === null ? '' : ` Nahriata okolo ${minutesToTimeStr(info.dohreje)}.`;
    const body = `${voda ? `${voda}, b` : 'B'}ojler hreje.${kedy}`;
    return { title: druh === 'nestihne' ? `Voda nestihne ${termin}` : `Voda sa nestihla nahriať do ${termin}`, body };
}

/**
 * Nabíjanie auta (docs/navrhy/auto-shelly-3em.html, meria Shelly 3EM pri wallboxe; N3): začalo - od kedy, príkon a koľko
 * z neho teraz dáva slnko; skončilo - od - do, kWh, km a podiel slnka. Či je auto nabité, alebo ho niekto odpojil, 3EM
 * nespozná - text to nehovorí. Časy v pásme elektrárne `tz`. Nové oznámenie nahradí staré, preto nesie aj ostatné nabíjania
 * z `behy`, ktoré skončili v ten istý deň, najnovšie prvé, pri viacerých so súčtom zo zaokrúhlených častí
 * (docs/navrhy/oznamenia-jedna-sprava.html).
 * @param {import('./auto-nabija.js').ZmenaAuta} z @param {string} tz @param {import('./auto-nabija.js').BehAuta[]} [behy]
 */
export function autoZmenaText({ zacal, beh, slnkoKw }, tz, behy = []) {
    const cas = (/** @type {number} */ at) => minutesToTimeStr(localMinutes(new Date(at), tz));
    const den = (/** @type {number} */ at) => localDateKey(new Date(at), tz);
    const skor = behy.filter((b) => b.k !== null && b.m < beh.m && den(b.k) === den(beh.k ?? beh.m)).sort((a, b) => b.m - a.m);
    const energia = (/** @type {number} */ kwh, /** @type {number} */ km) => `${fmt1(kwh)} kWh${km ? ` ≈ ${km} km` : ''}`;
    const riadok = (/** @type {import('./auto-nabija.js').BehAuta} */ b) =>
        `${cas(b.m)} – ${cas(/** @type {number} */ (b.k))} · ${energia(b.wh / 1000, kmBehu(b))}`;
    if (zacal) {
        const pct = beh.kw > 0 ? Math.round((100 * Math.min(slnkoKw, beh.kw)) / beh.kw) : 0;
        const slnko = pct >= 95 ? 'Celé teraz zo slnka.' : pct >= 5 ? `Slnko teraz dáva ${pct} %.` : 'Teraz zo siete.';
        const teraz = `Od ${cas(beh.m)}, ${fmt1(beh.kw)} kW. ${slnko}`;
        return { title: 'Auto sa nabíja', body: [teraz, ...(skor.length ? ['Dnes už:', ...skor.map(riadok)] : [])].join('\n') };
    }
    const vsetky = [beh, ...skor];
    const sucet = (/** @type {(b: import('./auto-nabija.js').BehAuta) => number} */ f) => vsetky.reduce((x, b) => x + f(b), 0);
    const wh = sucet((b) => b.wh);
    const slnko = `${wh > 0 ? Math.round((100 * sucet((b) => b.wh - Math.min(b.wh, b.whSiet))) / wh) : 0} % zo slnka`;
    const spolu = `Spolu ${energia(sucet((b) => Math.round(b.wh / 100)) / 10, sucet(kmBehu))} · ${slnko}`;
    return { title: 'Nabíjanie auta skončilo', body: [...vsetky.map(riadok), skor.length ? spolu : slnko].join('\n') };
}
