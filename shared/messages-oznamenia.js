import { MINUTES_PER_DAY } from './config.js';
import { kmBehu } from './auto-nabija.js';
import { predOdberom } from './bojler-m2.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { mozemTexts, planDnaRowText } from './messages-mozem.js';
import { andList, cap, dniSlovo, hm, onDay, polite } from './messages-zaklad.js';
import { localDateKey, localMinutes } from './solar.js';

const DNA_GEN =  ({
    Zajtra: 'zajtra',
    Pondelok: 'pondelka',
    Utorok: 'utorka',
    Streda: 'stredy',
    Štvrtok: 'štvrtka',
    Piatok: 'piatka',
    Sobota: 'soboty',
    Nedeľa: 'nedele',
});
const dnaGen = (name) => DNA_GEN[name] ?? name.toLowerCase();

const VYHLAD_SAY = {
    drzy: { oper: 'oper dnes', vyuzi: 'využi dnešok', stihni: 'stihni' },
    slusny: { oper: 'operte dnes', vyuzi: 'využite dnešok', stihni: 'stihnite' },
};

function behVeta(b) {
    if (b.pocet === 1) return `${cap(onDay(b.name))} slnko nebude`;
    return `Od ${dnaGen(b.name)} ${b.pocet} ${dniSlovo(b.pocet)} bez slnka`;
}

function behRada(b, pracka, voice) {
    const S = VYHLAD_SAY[voice];
    if (!b.pred) return `${cap(pracka ? S.oper : S.vyuzi)}.`;
    return `${pracka ? 'Veľké pranie' : 'Veľké veci'} ${S.stihni} do ${dnaGen(b.pred)}.`;
}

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

export function planNoticeText({ rows, sunEnd, weak }, voice = 'drzy') {
    const T = mozemTexts(voice).MOZEM_ITEM_TEXTS;
    const low = ( id) => T[id].name.toLowerCase();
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

function sunParts(rows, low) {
     const parts = [];
    const plain = rows.flatMap((r) => (r.kind === 'sun' ? [r] : [])).sort((a, b) => a.start - b.start);
    if (plain.length) parts.push(`${cap(plain.map((r) => `${low(r.id)} ${hm(r.start)}`).join(' · '))}.`);
    return parts;
}

function elsewhereParts(rows, low) {
     const parts = [];
     const later = new Map();
    for (const r of rows) if (r.kind === 'later') later.set(r.day.name, [...(later.get(r.day.name) ?? []), low(r.id)]);
    for (const [day, list] of later) parts.push(`${cap(andList(list))} radšej ${onDay(day)}.`);
    for (const r of rows) if (r.kind === 'siet') parts.push(`${cap(low(r.id))} ${hm(r.start)} zo siete.`);
    const cheap = rows.flatMap((r) => (r.kind === 'cheap' ? [r] : []));
    if (cheap.length)
        parts.push(`${cap(andList(cheap.map((r) => low(r.id))))} v lacnom pásme od ${hm(Math.min(...cheap.map((r) => r.start)))}.`);
    return parts;
}

function noticeTitle(sun, sunEnd, weak, none) {
    if (sun && sunEnd !== null) return sunEnd <= 12 * 60 ? 'Dnes slnko len dopoludnia' : `Dnes slnko do ${hm(sunEnd)}`;
    if (none) return 'Tento týždeň slnko nestačí';
    return weak ? 'Dnes zamračené celý deň' : 'Dnes slnko na spotrebiče nestačí';
}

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

export function oznameniaTexts(voice = 'drzy') {
    const p = polite(voice);
    const say = NOTICE_SAY[voice];
    return {
        remind: ( at) => `${say.remind} ${hm(at)}`,
        open: 'Otvoriť plán',
        remindFail: {
            title: 'Pripomienka sa neobjednala',
            body: p ? 'Pozrite plán dňa v appke.' : 'Pozri plán dňa v appke.',
        },
        fail: { title: 'Plán na dnes', body: say.fail },
        title: 'Oznámenia',
        hint: 'Ráno plán dňa: kedy pustiť ktorý spotrebič',
        hintOn: ( hour) => `Ráno o ${hour}:00 plán dňa`,
        switchLabel: 'Ranný plán dňa',
        switchSmall: 'jedno oznámenie denne, čo kedy pustiť',
        when: 'Kedy',
        whenSmall: 'ráno o',
        uses: p ? 'Ráta so spotrebičmi z položky Čo máte doma.' : 'Ráta so spotrebičmi z položky Čo máš doma.',
        privacy: 'Na ranné oznámenie si server appky pamätá len adresu, kam tento telefón zobudiť, a čas.',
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

const HOTOVE = { pracka: 'Pranie je hotové.', susicka: 'Sušenie je hotové.', umyvacka: 'Riad je umytý.' };

export function koniecText({ id, name, caka, behy = [] }) {
    const veta = caka ? `${caka.name} je na rade.` : '';
    const cas = ( min) => minutesToTimeStr(min % MINUTES_PER_DAY);
    const riadky = behy.map((b) => `${cas(b.m)} – ${cas(b.k)}${b.wh === undefined ? '' : ` · ${fmt1(b.wh / 1000)} kWh`}`);
    const uvod = [HOTOVE[id] ?? 'Program skončil.', veta].filter(Boolean).join(' ');
    return { title: `${name} dobehla`, body: [uvod, ...riadky].join('\n') };
}

export function bojlerZmenaText({ zapol, dovod, kw, hranica, termin, najnizsia, odber, koniec }) {
    const title = `${zapol ? 'Bojler sa zapol' : 'Bojler sa vypol'}${dovod === 'neznamy' ? ' z neznámeho dôvodu' : ''}`;
    const prebytok = kw === null ? '' : `${fmt1(kw)} kW`;
    const body = {
        appka: zapol ? `Prebytok ${prebytok} · riadi Ray-mon` : prebytok ? `Prebytok klesol na ${prebytok}.` : 'Prebytok klesol.',
        termostat: zapol ? 'Voda chladne, termostat znova kúri.' : 'Voda je nahriata (termostat).',
        rucne: 'Prepnutý ručne v Shelly.',
        spojenie: 'Zásuvka nemala spojenie, vypla sa pre istotu.',
        hranica: `Voda má ${hranica ?? ''} °C, viac nehreje.`,
        termin: `Aby bola voda do ${minutesToTimeStr(termin ?? 0)} nahriata, hreje aj zo siete.`,
        plan: textPlanu(odber, koniec),
        draha: 'Začala drahá sieť, zo siete teraz nehreje.',
        neznamy: 'Appka nevie prečo, treba sa na to pozrieť.',
        nahriata: 'Voda je nahriata, viac netreba.',
        najnizsia: `Voda klesla pod ${najnizsia ?? ''} °C, dohrieva ju.`,
        najnizsiaKoniec: `Voda má znova viac ako ${najnizsia ?? ''} °C.`,
        teplomer: 'Teplota sa pri hriatí nehýbala, ďalej hreje podľa odhadu.',
        planKoniec:
            termin == null ? 'Na zvyčajné odbery je teplej vody dosť.' : `Teraz netreba, podľa plánu znova o ${minutesToTimeStr(termin)}.`,
    };
    return { title, body: body[dovod] };
}

function textPlanu(odber, koniec) {
    if (koniec == null) return 'Hreje v najlacnejšom čase, aby bola voda pripravená.';
    const pred = odber == null ? '' : ` pred ${predOdberom(odber)}`;
    return `Hreje v najlacnejšom čase${pred}, do ${minutesToTimeStr(koniec)}.`;
}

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

export function tichoBojleraText(kontaktAt, tz) {
    const od = minutesToTimeStr(localMinutes(new Date(kontaktAt), tz));
    return { title: 'Zásuvka bojlera sa neozýva', body: `Od ${od} nehlási a bojler nehreje. Skontroluj, či má prúd a Wi-Fi.` };
}

const EST_ROBILA = { pracka: 'prala', susicka: 'sušila', umyvacka: 'umývala' };

export function tichoBehuText({ id, name, at, wh }, tz) {
    const od = minutesToTimeStr(localMinutes(new Date(at), tz));
    const skontroluj = 'Skontroluj, či má prúd a Wi-Fi.';
    if (id === 'auto')
        return {
            title: 'Auto: nevieme, či sa nabíja',
            body: `Shelly pri wallboxe sa neozýva od ${od}. Dovtedy sa nabilo ${fmt1(wh / 1000)} kWh. ${skontroluj}`,
        };
    return {
        title: `${name}: nevieme, kedy skončí`,
        body: `Zásuvka sa neozýva od ${od}, vtedy ešte ${EST_ROBILA[id] ?? 'bežala'}. ${skontroluj}`,
    };
}

export function tichoViacText(mena, at, tz) {
    const male = mena.map((m) => m.toLowerCase());
    const zoznam = `${male.slice(0, -1).join(', ')} ani ${male[male.length - 1]}`;
    const od = minutesToTimeStr(localMinutes(new Date(at), tz));
    return { title: 'Zariadenia doma sa neozývajú', body: `Od ${od} nehlási ${zoznam}. Asi vypadol internet alebo Wi-Fi.` };
}

export function teplomerStojiText(t) {
    return {
        title: `Teplomer bojlera ukazuje stále ${Math.round(t)} °C`,
        body: 'Bojler hrial, ale teplota sa nepohla. Skontroluj, či snímač nevypadol z puzdra. Zatiaľ hreje podľa odhadu.',
    };
}

export function autoZmenaText({ zacal, beh, slnkoKw }, tz, behy = []) {
    const cas = ( at) => minutesToTimeStr(localMinutes(new Date(at), tz));
    const den = ( at) => localDateKey(new Date(at), tz);
    const skor = behy.filter((b) => b.k !== null && b.m < beh.m && den(b.k) === den(beh.k ?? beh.m)).sort((a, b) => b.m - a.m);
    const energia = ( kwh,  km) => `${fmt1(kwh)} kWh${km ? ` ≈ ${km} km` : ''}`;
    const riadok = ( b) =>
        `${cas(b.m)} – ${cas( (b.k))} · ${energia(b.wh / 1000, kmBehu(b))}`;
    if (zacal) {
        const pct = beh.kw > 0 ? Math.round((100 * Math.min(slnkoKw, beh.kw)) / beh.kw) : 0;
        const slnko = pct >= 95 ? 'Celé teraz zo slnka.' : pct >= 5 ? `Slnko teraz dáva ${pct} %.` : 'Teraz zo siete.';
        const teraz = `Od ${cas(beh.m)}, ${fmt1(beh.kw)} kW. ${slnko}`;
        return { title: 'Auto sa nabíja', body: [teraz, ...(skor.length ? ['Dnes už:', ...skor.map(riadok)] : [])].join('\n') };
    }
    const vsetky = [beh, ...skor];
    const sucet = ( f) => vsetky.reduce((x, b) => x + f(b), 0);
    const wh = sucet((b) => b.wh);
    const slnko = `${wh > 0 ? Math.round((100 * sucet((b) => b.wh - Math.min(b.wh, b.whSiet))) / wh) : 0} % zo slnka`;
    const spolu = `Spolu ${energia(sucet((b) => Math.round(b.wh / 100)) / 10, sucet(kmBehu))} · ${slnko}`;
    return { title: 'Nabíjanie auta skončilo', body: [...vsetky.map(riadok), skor.length ? spolu : slnko].join('\n') };
}
