import { MINUTES_PER_DAY, PLAN_DNA } from './config.js';
import { fmt1, kwpRoughText } from './format.js';
import { MOZEM_ITEM_TEXTS, MOZEM_SKY_TEXTS, PLAN_AFTER, PLAN_PO_BOJLERI, countdownText } from './messages-mozem.js';
import { cap, hm, onDay, polite, spanText } from './messages-zaklad.js';

export const TERAZ_TEXTS = {
    title: 'Teraz',
    retry: MOZEM_SKY_TEXTS.retry,
    hint: 'Ťahaj prstom po grafe a pozri si iný čas.',
    reset: 'Späť na teraz',
    limit: 'veľké spotrebiče',
    loading: 'Načítavam…',
    slider: 'Deň, šípkami si pozrieš iný čas',
    strip: 'Odporúčania, posúvaj do strán',
    devices: 'Spotrebiče',
    today: 'Dnešok',
    later: 'Kedy lepšie',
    guessTitle: 'Koľko dáva tvoja strecha?',
    guessText: 'Zadaj panely a tu uvidíš svoj výkon. S pripojeným meničom aj naozaj nameraný.',
    guessBtn: 'Zadaj panely',
    askTitle: 'Kde máš strechu?',
    askText: 'Bez polohy neviem, kedy u teba svieti. Zadaj ju v Nastavení a ukážem ti výkon aj plán dňa.',
    askBtn: 'Zadaj polohu',
    noteTitle: 'Odhad z predpovede, nie tvoja strecha',
    noteText: 'Appka nemá údaje z tvojho meniča. Číslo počíta z počasia.',
    noteBtn: 'Pripojiť meranie',
    noteAgainBtn: 'Pripojiť znova',
};

export const TERAZ_TEXTS_SLUSNE = {
    ...TERAZ_TEXTS,
    hint: 'Ťahajte prstom po grafe a pozrite si iný čas.',
    slider: 'Deň, šípkami si pozriete iný čas',
    strip: 'Odporúčania, posúvajte do strán',
    guessTitle: 'Koľko dáva vaša strecha?',
    guessText: 'Zadajte panely a uvidíte tu svoj výkon. S pripojeným meničom aj naozaj nameraný.',
    guessBtn: 'Zadajte panely',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kedy u vás svieti. Zadajte ju v Nastavení a ukážem vám výkon aj plán dňa.',
    askBtn: 'Zadajte polohu',
    noteTitle: 'Odhad z predpovede, nie vaša strecha',
    noteText: 'Appka nemá údaje z vášho meniča. Číslo počíta z počasia.',
};

export const male = (zn, t) => ({ zn, t });

const slnkoMale = (p) => (p > 0 && p < CELE_ZO_SLNKA ? [male('slnko', `${Math.round(p * 100)}\u00a0%`)] : []);

export const vetaDlazdice = (odr, potom = null) => {
    const casti = [...odr, ...(potom ? [potom.text] : [])];
    return casti.length ? `${cap(casti.join(', '))}.` : '';
};
const koniecHm = (min) => (min === MINUTES_PER_DAY ? '24:00' : hm(min));

export function terazZaText(min) {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    if (!h) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

export function terazDlazdicaText(r, voice = 'drzy') {
    const vy = polite(voice);
    const lacna = 'lacná elektrina';
    const zapni = vy ? 'zapnite teraz' : 'zapni teraz';
     const koniec = 'koniec';
    if (r.kind === 'cheap') return { pred: 'do', zn: koniec, velky: koniecHm(r.end), meno: r.name, odr: [zapni, lacna], mv: [] };
    const zdroj = r.kind === 'siet' ? 'zo siete' : zoSlnkaSlovo(r.podiel);
     const teraz = 'teraz';
    return {
        pred: '',
        zn: teraz,
        velky: hm(r.start),
        meno: r.name,
        odr: [zapni, zdroj],
        mv: [...slnkoMale(r.podiel), male('koniec', koniecHm(r.end))],
    };
}

export function terazAutoText(a) {
    return {
        velky: `${a.km ? '~' : ''}${a.km}`,
        za: 'km',
        meno: MOZEM_ITEM_TEXTS.auto.name,
        odr: [`${fmt1(a.kwh)} kWh zo slnka`, a.vecer ? 'dnes naozaj' : 'odhad na celý deň'],
        mv: [male('kwh', `${fmt1(a.kwh)} kWh`)],
    };
}

export const TERAZ_BEZI = {
    zapol: 'Už beží',
    nastav: 'Nastaviť',
    nebezi: 'Nebeží',
    zostava: 'Zostáva',
    zapnuta: 'Zapnutá o',
    hodiny: 'Hodiny',
    minuty: 'Minúty',
    h: 'h',
    min: 'min',
    vratit: 'Vrátiť',
    zasuvka: {
        kw: ( w) => (w >= 10 ? `${fmt1(w / 1000)} kW` : ''),
        oznam: 'Oznámiť, keď dobehne',
        why: 'Začiatok zmerala zásuvka. Koniec je odhad podľa predošlých behov, skutočný zmeria tiež.',
        whyDlhsi: 'Začiatok zmerala zásuvka. Beží dlhšie ako predošlé behy, koniec zmeria, keď príkon klesne.',
        zakazane: 'Oznámenia appka nemá povolené.',
        chyba: 'Nepodarilo sa to uložiť, skús znova.',
    },
    oznam: {
        ok: 'dám vedieť',
        zakazane: 'oznámenie nepríde',
        chyba: 'oznámenie sa nepodarilo',
    },
};

export const terazKonciText = (k, nowMin) => `${k > nowMin ? 'skončí' : 'dobehla'} o ${hm(k % MINUTES_PER_DAY)}`;

export function terazBublinaText(id, beh, nowMin, oznam) {
    const meno = MOZEM_ITEM_TEXTS[id]?.name ?? '';
    if (!beh) return `${meno} ${TERAZ_BEZI.nebezi.toLowerCase()}`;
    const o = beh.k > nowMin && oznam ? ` · ${TERAZ_BEZI.oznam[oznam]}` : '';
    return `${meno} ${terazKonciText(beh.k, nowMin)}${o}`;
}

const ROBILA = { pracka: 'prala', susicka: 'sušila', umyvacka: 'umývala' };
const KRAT = ['Druhýkrát', 'Tretíkrát', 'Štvrtýkrát', 'Piatykrát'];

export function terazHotoveText(id, behy) {
    return behy.map((b, i) => ({
        text: i === 0 ? `Dnes už ${ROBILA[id] ?? 'bežala'}` : (KRAT[i - 1] ?? `${i + 1}. raz`),
        cas: `${hm(b.start)} – ${hm(b.end % MINUTES_PER_DAY)}`,
    }));
}

export const terazOpakText = (n) => `dnes už ${n}×`;

export function terazBehText(r, nowMin) {
    const zostava = terazZaText(Math.max(1, r.end - nowMin));
    return {
        pred: 'do',
        zn: 'koniec',
        velky: hm(r.end % MINUTES_PER_DAY),
        odr: ['beží', `ešte ${zostava}`],
        mv: [male('zostava', zostava)],
    };
}

export function terazBehDlhsiText(r, w) {
    return {
        zn:  ('kwh'),
        velky: fmt1(w / 1000),
        za: 'kW',
        odr: ['beží dlhšie ako zvyčajne', 'koniec povie zásuvka'],
        mv: [male('start', hm(r.start))],
    };
}

const ROBI = { pracka: 'perie', susicka: 'suší', umyvacka: 'umýva' };

export function terazBehTichoText(r, dlho) {
    return {
        zn:  ('ticho'),
        velky: dlho,
        odr: [`obvykle by skončila okolo ${hm(r.end % MINUTES_PER_DAY)}`],
        mv: [male('zasuvka', TICHO_ZASUVKY)],
    };
}

export const TICHO_ZASUVKY = 'zásuvka mlčí';

export const terazTichoVecText = (r, od) => ({
    kedy: `Zásuvka sa neozýva od ${od} · nevieme, či ešte ${ROBI[r.id] ?? 'beží'}`,
    cas: `${hm(r.start)} –`,
});

export function terazBehVecText(r, name, zvysok, dlhsi = false) {
    return {
        kedy: 'Beží',
        cas: dlhsi ? `od ${hm(r.start)}` : `${hm(r.start)} – ${hm(r.end % MINUTES_PER_DAY)}`,
        why: zvysok
            ? `Nastav, koľko ukazuje ${name.toLowerCase()}.`
            : 'Plán dňa s ňou ráta: čo zo slnka zvýši, dostanú ostatné spotrebiče.',
    };
}

export function terazDalsiText(r, nowMin) {
    const zdroj = r.kind === 'cheap' ? 'lacná elektrina' : r.kind === 'siet' ? 'zo siete' : zoSlnkaSlovo(r.podiel);
    return [`za ${terazZaText(Math.max(0, r.start - nowMin))}`, zdroj];
}

function kolkoSlovo(p, po) {
    if (po && p < PLAN_DNA.zoSiete) return ['zo siete'];
    return p < CELE_ZO_SLNKA ? [podielSlovo(p)] : [];
}

const CELE_ZO_SLNKA = 0.85;

const zoSlnkaSlovo = (p) => (p >= CELE_ZO_SLNKA ? 'zo slnka' : podielSlovo(p));

export function terazRiadokText(r) {
    if (r.kind === 'none') return { cas: '–', odr: ['slnko nestačí'], mv: [] };
     const zn = 'start';
    if (r.kind === 'cheap') return { pred: 'od', zn, cas: hm(r.start), odr: ['lacná elektrina'], mv: [male('koniec', koniecHm(r.end))] };
    const start = r.kind === 'later' ? r.day.start : r.start;
    const after = r.after ? (PLAN_AFTER[r.after] ?? '') : '';
    const mv = [...slnkoMale(r.podiel), male('koniec', koniecHm(r.end))];
    const kolko = kolkoSlovo(r.podiel, Boolean(after));
    if (after) return { zn, cas: hm(start), odr: [after, ...kolko], mv };
    return { zn, cas: hm(start), odr: odrazkyDomu(r, kolko), mv };
}

function odrazkyDomu(r, kolko) {
    const dobehne = `dobehne ${hm(r.end)}`;
    if (r.kind === 'sun' && r.poBojleri) return [PLAN_PO_BOJLERI, ...(kolko.length ? kolko : [dobehne])];
    return [dobehne, ...kolko];
}

export const TERAZ_HREBEN = { label: 'Plán podľa dňa', pod: 'slnko na veľké spotrebiče nestačí' };

export function terazPotomText(dalsi) {
    if (!dalsi) return { text: 'tento týždeň už nie', kratko: '–', dlho: true };
    const dlho = dalsi.index > 2;
    return { text: `potom ${dlho ? 'až ' : ''}${onDay(dalsi.name)}`, kratko: dalsi.kratko, dlho };
}

function podielSlovo(p) {
    if (p >= CELE_ZO_SLNKA) return 'skoro celé zo slnka';
    if (p >= 0.6) return 'väčšina zo slnka';
    if (p >= 0.42) return 'polovica zo slnka';
    return p >= 0.25 ? 'tretina zo slnka' : 'trochu zo slnka';
}

const CELY =  ({ bojler: 'celý' });

export function terazNudzaText(r, voice = 'drzy') {
    const od = r.start === null ? '' : hm(r.start);
    const info = { slnko: podielSlovo(r.podiel), lacna: 'lacná elektrina', bezna: 'bežná elektrina', siet: 'slnko nepomôže' }[r.zdroj];
    return {
        cas: od || '–',
        odr: r.dnes && r.potom ? [info, `${CELY[r.id ?? ''] ?? 'celá'} ${onDay(r.potom)}`] : [info],
        mv: nudzaMale(r),
        kedy: 'Najmenej zo siete',
        odDo: r.start === null || r.end === null ? '–' : `${od} – ${koniecHm(r.end)}`,
        why: `${nudzaWhy(r.zdroj, od, r.dnes, voice)}${r.dnes ? nudzaPotom(r.potom) : ''}`,
    };
}

const nudzaMale = (r) =>
    r.start === null || r.end === null ? [] : [...(r.zdroj === 'slnko' ? slnkoMale(r.podiel) : []), male('koniec', koniecHm(r.end))];

function nudzaWhy(zdroj, od, dnes, voice) {
    if (zdroj === 'slnko') return `Slnko na celý program nestačí. O ${od} ho pokryje najviac, zvyšok pôjde zo siete.`;
    if (zdroj === 'lacna') return `Slnko nepomôže, najmenej to stojí v lacnom pásme od ${od}.`;
    if (zdroj === 'bezna') return `Slnko nepomôže, od ${od} to aspoň nejde z drahej siete.`;
    return `Slnko nepomôže a sieť ${dnes ? 'dnes už lacnejšia nebude' : 'je v ten deň stále rovnako drahá'}. ${polite(voice) ? 'Pustite' : 'Pusti'}, keď treba.`;
}

const nudzaPotom = (potom) => (potom ? ` Celé zo slnka ${onDay(potom)}.` : ' Celé zo slnka tento týždeň podľa predpovede nie.');

export function terazVecText(r, teraz) {
    const why = r.why ? `${cap(r.why)}.` : '';
    if (r.kind === 'none') return { kedy: 'Tento týždeň nie', cas: '–', why };
    if (r.kind === 'later') return { kedy: `${cap(onDay(r.day.name))} zo slnka`, cas: `${hm(r.day.start)} – ${hm(r.end)}`, why };
    const zdroj = { cheap: 'z lacnej siete', siet: 'zo siete', sun: 'zo slnka' }[r.kind];
    return { kedy: `${teraz ? 'Teraz' : 'Dnes'} ${zdroj}`, cas: `${hm(r.start)} – ${koniecHm(r.end)}`, why };
}

export function terazSourceText(source) {
    if (source === 'live') return 'živé meranie';
    if (source === 'measured') return 'namerané';
    return 'odhad z predpovede';
}

export function terazNoteText({ since, riadok }, voice = 'drzy') {
    if (riadok) return `${riadok}. Kým meranie ${polite(voice) ? 'nepripojíte' : 'nepripojíš'} znova, číslo počíta z počasia.`;
    return `${since ? `Meranie neodpovedá od ${since}` : 'Meranie neodpovedá'}. Kým sa neozve, číslo počíta z počasia.`;
}

export function terazTypicalText(kwp, voice = 'drzy') {
    if (polite(voice)) return `typická strecha ${kwpRoughText(kwp)} vo vašej obci, nie vaša`;
    return `typická strecha ${kwpRoughText(kwp)} v tvojej obci, nie tvoja`;
}

export function terazWindowText(w, past) {
    if (!w) return 'Okno na veľké veci dnes nebude.';
    return `Okno na veľké veci ${past ? 'bolo ' : ''}${spanText(w)}.`;
}

export function terazTodayText({ forecastKwh, doneKwh, measured }) {
    return measured
        ? `Predpoveď ${fmt1(forecastKwh)} kWh, už nabehlo ${fmt1(doneKwh)} kWh.`
        : `Predpoveď ${fmt1(forecastKwh)} kWh, podľa nej už asi ${fmt1(doneKwh)} kWh.`;
}

export function dnesLepsieText({ wait, todayStrong, next }) {
    const name = next ? next.name.toLowerCase() : '';
    if (wait) return { value: `o ${wait}`, text: 'dnes ešte silnejšie' };
    if (next) return { value: name, text: `~${Math.round(next.kwh)} kWh${todayStrong ? ', aj dnes' : ''}` };
    return todayStrong ? { value: 'dnes', text: 'ďalší taký nebude' } : { value: 'nie', text: 'v týždni silný deň nie je' };
}

export const SKY_WORDS = { jasno: 'jasno', polojasno: 'polojasno', zamracene: 'zamračené' };

export const stupne = (c) => `${Math.round(c) < 0 ? '−' : ''}${Math.abs(Math.round(c))}°`;

export const CASTI_DNA = [
    { od: 0, slovo: 'ráno' },
    { od: 10, slovo: 'dopoludnia' },
    { od: 12, slovo: 'popoludní' },
    { od: 17, slovo: 'večer' },
];

export function dnesPopisText({ weather, zrazky }) {
    const z = zrazky ? [zrazky.cast, zrazky.druh === 'sneh' ? 'sneh' : 'dážď'].filter(Boolean).join(' ') : '';
    const text = [weather ? SKY_WORDS[weather] : '', z].filter(Boolean).join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
}

export function dnesSlnkoText({ from, kw }) {
    const h = Math.floor(from / 60);
    return { value: `${h} – ${h + 1} h`, text: `až ~${fmt1(kw)} kW` };
}

export const STAV_SLOVO = { spojenie: 'bez spojenia', menic: 'zastarané' };

export function pripojenieText(druh, zdroj, ako = 'pripojene') {
    const obnovene = ako === 'obnovene';
    const veta = druh === 'spi' ? 'menič teraz spí, prvé namerané čísla budú ráno' : `čísla sú ${obnovene ? 'znova' : 'odteraz'} z meniča`;
    return {
        nadpis: obnovene ? 'Meranie sa obnovilo' : 'Meranie pripojené',
        text: zdroj ? `${zdroj} – ${veta}` : `${veta[0].toUpperCase()}${veta.slice(1)}`,
    };
}

export function stavMeraniaSlovo(stav) {
    if (stav.druh === 'zastarane') return STAV_SLOVO[stav.pricina ?? 'menic'];
    return stav.druh === 'spi' ? 'menič spí' : '';
}

function stojiText(stav, w) {
    const mlci = stav.mlci ?? null;
    if (stav.druh === 'spi')
        return {
            nadpis: 'Menič spí',
            text:
                mlci === null
                    ? 'Slnko je pod obzorom a menič nemá čo merať. Ráno sa ozve sám.'
                    : `Posledné meranie prišlo o ${stav.cas}, odvtedy slnko zapadlo a menič nemá čo merať. Ráno sa ozve sám.`,
            tlacidlo: '',
        };
    if (stav.serverOd !== undefined)
        return {
            nadpis: 'Server appky neodpovedá',
            text: `Telefón internet má, ale server appky${stav.serverOd ? ` od ${stav.serverOd}` : ''} neodpovedá. Karty zatiaľ rátajú s predpoveďou.${stav.bojlerVypne ? ' Keď to trvá dlhšie, bojler sa pre istotu vypne.' : ''} Appka to skúša ďalej sama.`,
            tlacidlo: '',
        };
    if (stav.pricina === 'spojenie')
        return {
            nadpis: 'Appka nemá spojenie',
            text: `Od ${stav.cas} sa appka nedostala k novým dátam. Najčastejšie je to slabý signál alebo vypnuté dáta v telefóne. Karty zatiaľ rátajú s predpoveďou. Keď sa spojenie vráti, appka sa obnoví sama.`,
            tlacidlo: '',
        };
    const odkedy =
        mlci === null
            ? `Od ${stav.cas} neprišlo nové meranie.`
            : `Menič mlčí od ${stav.cas}, už ${countdownText(mlci)}, hoci slnko svieti.`;
    return {
        nadpis: 'Meranie je zastarané',
        text: `${odkedy} Karty zatiaľ rátajú s predpoveďou. Býva za tým výpadok internetu pri meniči alebo u výrobcu – appka to skúša ďalej sama.${stav.znovaPripoj ? ` Ak ${w.mas} nový menič, ${w.pripoj} meranie znova v Nastavení.` : ''}`,
        tlacidlo: '',
    };
}

function bezVykonuText(stav, w) {
    const rada = ` Ak to trvá celé hodiny alebo ${w.mas} nový menič, ${w.pripoj} meranie znova v Nastavení.`;
    return {
        nadpis: 'Menič neposiela výkon',
        text: `Spojenie s výrobcom funguje, ale výkon meniča v dátach chýba. Karty rátajú s predpoveďou a appka to skúša ďalej.${stav.znovaPripoj ? rada : ''}`,
        tlacidlo: stav.znovaPripoj ? 'Pripojiť znova ›' : '',
    };
}

function bezSieteText(stav) {
    const bojler = stav.bezSiete === 'bojler' ? ' Bojler zatiaľ nevyužíva slnko navyše, hreje podľa plánu.' : '';
    return {
        nadpis: 'Elektromer nehlási',
        text: `V meraní o ${stav.cas} chýba údaj elektromera. Appka preto nevie, koľko berie dom a koľko ide do siete.${bojler} Skúša to ďalej sama.`,
        tlacidlo: '',
    };
}

function neprisloText(stav, w) {
    if (stav.bezVykonu) return bezVykonuText(stav, w);
    if (stav.pricina === 'spojenie' || stav.serverOd !== undefined) return stojiText(stav, w);
    return {
        nadpis: 'Meranie neprišlo',
        text: `Appka sa na meranie pýtala, ale odpoveď neprišla. Karty rátajú s predpoveďou. O chvíľu to skúsi znova, ${w.nemusis} nič robiť.`,
        tlacidlo: '',
    };
}

export function stavMeraniaText(stav, voice = 'drzy') {
    const w = polite(voice) ? STAV_SLOVA_SLUSNE : STAV_SLOVA;
    if (stav.bezSiete) return bezSieteText(stav);
    switch (stav.druh) {
        case 'zive':
            return {
                nadpis: 'Živé meranie',
                text: `Menič poslal výkon o ${stav.cas}. Karty počítajú s tým, čo ${w.tvoja} strecha vyrába práve teraz. Ďalšie meranie príde o pár minút.`,
                tlacidlo: '',
            };
        case 'spi':
        case 'zastarane':
            return stojiText(stav, w);
        case 'neprislo':
            return neprisloText(stav, w);
        case 'znova':
            return {
                nadpis: 'Meranie treba pripojiť znova',
                text: `${stav.neplati?.riadok ?? 'Výrobca prestal prijímať prístup'}, ktorý ${w.zadal}. Kým meranie ${w.nepripojis} znova, karty rátajú s predpoveďou.`,
                tlacidlo: 'Pripojiť znova ›',
            };
        default:
            return {
                nadpis: 'Odhad z predpovede',
                text: `Meranie nie je pripojené. Čísla sú odhad z predpovede počasia a ${w.tvojich} panelov. Ak ${w.tvoj} menič posiela dáta cez internet, ${w.pripoj} ho v Nastavení.`,
                tlacidlo: 'Pripojiť meranie ›',
            };
    }
}

const STAV_SLOVA = {
    tvoja: 'tvoja',
    tvojich: 'tvojich',
    tvoj: 'tvoj',
    nemusis: 'nemusíš',
    zadal: 'si zadal',
    nepripojis: 'nepripojíš',
    pripoj: 'pripoj',
    mas: 'máš',
};
const STAV_SLOVA_SLUSNE = {
    tvoja: 'vaša',
    tvojich: 'vašich',
    tvoj: 'váš',
    nemusis: 'nemusíte',
    zadal: 'ste zadali',
    nepripojis: 'nepripojíte',
    pripoj: 'pripojte',
    mas: 'máte',
};
