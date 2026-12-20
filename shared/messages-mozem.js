import { DEVICES, EVERYDAY, MINUTES_PER_DAY, MOZEM_ITEMS } from './config.js';
import { fmt1, fmtSum, kwpRoughText } from './format.js';
import { andList, cap, endHm, hm, money, polite, spanText } from './messages-zaklad.js';

export const MOZEM_WORDS = {
    offline: 'Nemám dáta, sme off-line',
    loading: 'Uno momento',
    bezpanelov: 'Nastav panely, voe!',
};

export const MOZEM_WORDS_SLUSNE = {
    offline: 'Nemám dáta, sme off-line',
    loading: 'MOMENT',
    bezpanelov: 'Elektráreň zatiaľ nie je nastavená',
};

export const DEN_WORDS = {
    zmena: {
        lepsi: 'Tak jo, Oskar nakoniec vylezie',
        horsi: 'Dojebabralo sa nám to dneskaj',
    },
    vecer: {
        vyborny: 'Oskar to odpálil na plný koule',
        dobry: 'Not baad, zer gút',
        slaby: 'Dneskaj ništ moc, nem džo',
        nanic: 'Pjekne nagovno',
    },
    iny: {
        vyborny: 'Oskar na plný koule',
        dobry: 'Not baaad',
        slaby: 'NAGOVNO DEŇ',
        nanic: 'ÚPLNE NAHOVNO',
    },
};

export const DEN_WORDS_SLUSNE = {
    zmena: {
        lepsi: 'Lepšie ako ranná predpoveď',
        horsi: 'Horšie ako ranná predpoveď',
    },
    vecer: {
        vyborny: 'Skvelý deň, vysoká výroba',
        dobry: 'Dobrý deň, slušná výroba',
        slaby: 'Slabý deň, výroba nízka',
        nanic: 'Veľmi nízka výroba',
    },
    iny: {
        vyborny: 'Dosť slnka aj s rezervou',
        dobry: 'Slnko natesno, bez rezervy',
        slaby: 'Slabý deň',
        nanic: 'Takmer nič nevyrobíme',
    },
};

export function denWord({ cls, faza, change }, voice) {
    const w = mozemTexts(voice).DEN_WORDS;
    if (change) return w.zmena[change];
    return faza === 'vecer' ? w.vecer[cls] : w.iny[cls];
}

export const DEN_NAZVY = { vyborny: 'výborný deň', dobry: 'dobrý deň', slaby: 'slabý deň', nanic: 'deň skoro bez slnka' };

export const DNES_TEXTS = {
    grade: 'Dnešok',
    zoStrechy: 'Zo strechy',
    akoKeby: 'Ako keby',
    celyDen: 'za celý deň',
    later: 'Kedy lepšie',
    predpoved: 'Predpoveď',
    predpovedZajtra: 'Na zajtra',
    oblacnost: 'Oblačnosť',
    slnko: 'Najviac slnka',
    karty: 'Viac o dnešku',
    stupnica: 'Ako appka deň hodnotí',
    dnes: 'Dnes',
    velke: 'Veľké veci',
    os: 'Čas dňa, šípkami si pozrieš iný',
    naTeraz: 'Vrátiť na teraz',
    hraj: 'Prehrať deň',
    stoj: 'Zastaviť',
    rychlost: (r) => `Rýchlosť ${r}×`,
    pasSpat: 'Predchádzajúca karta',
    pasDalej: 'Ďalšia karta',
};

export function dnesNeboText({ druh, min, zdroj, kw }) {
    const slovo = druh === 'teraz' ? 'Teraz' : druh === 'namerane' ? 'Namerané' : 'Predpoveď';
    const cas = druh === 'teraz' && zdroj ? `${hm(min)} · ${zdroj}` : hm(min);
    return { slovo, cas, veta: `${slovo} ${hm(min)}, ${kw} kW` };
}

export const DEN_STUPNICA = {
    nanic: { label: 'skoro bez slnka', pop: 'nezmestí sa nič' },
    slaby: { label: 'slabý', pop: 'zmestí sa časť' },
    dobry: { label: 'dobrý', pop: 'zmestí sa všetko' },
    vyborny: { label: 'výborný', pop: 'všetko, aj keď príde mrak' },
};

export function denVysvetlenieText(cls, kedy, voice) {
    const p = polite(voice);
    const veci = p ? 'vaše' : 'tvoje';
    const Kedy = kedy === 'dnes' ? 'Dnes' : 'Zajtra';
    const title = {
        vyborny: 'Na slnko sa zmestí všetko, aj s rezervou',
        dobry: 'Na slnko sa zmestí všetko',
        slaby: 'Na slnko sa zmestí len časť',
        nanic: 'Na slnko sa nezmestí nič',
    }[cls];
    const text = {
        vyborny: `Všetky ${veci} veľké veci ${kedy} stihnú bežať zo strechy, aj keby prišiel mrak a strecha dala menej.`,
        dobry: `Všetky ${veci} veľké veci ${kedy} stihnú bežať zo strechy. Rezerva však nie je – keď príde mrak, niečo pôjde zo siete.`,
        slaby: `${Kedy} stihne zo strechy len časť ${p ? 'vašich' : 'tvojich'} veľkých vecí. Ostatné pôjdu zo siete, alebo ${p ? 'počkajte' : 'počkaj'} na lepší deň.`,
        nanic: `${Kedy} nestihne zo strechy ani jedna veľká vec. Čo nepočká, pôjde zo siete.`,
    }[cls];
    const slnko = kedy === 'dnes' ? 'čo už bolo, podľa merania, zvyšok podľa predpovede' : 'podľa predpovede';
    const note = `Ráta s veľkými vecami, ktoré ${p ? 'máte' : 'máš'} v Nastavení, a so slnkom celého dňa: ${slnko}.`;
    return { title, text, note };
}

export function dnesPlanText(w) {
    return w ? `medzi ${spanText(w)}` : 'dnes nebude okno';
}

export function dnesCountText(kind, w, left) {
    const text = kind === 'go' ? `do ${endHm(w.to)}` : `okno ${spanText(w)}`;
    return { value: countdownText(left), text };
}

export function dnesNabehloText({ doneKwh, measured }) {
    return `${measured ? 'nabehlo' : 'asi nabehlo'} ${fmt1(doneKwh)} kWh`;
}

export function dnesGradeText(kwh, forecastKwh) {
    return {
        value: `${fmt1(kwh)} kWh`,
        line: forecastKwh === null ? '' : `Predpoveď bola ${fmtSum(Math.round(forecastKwh), 0)} kWh.`,
    };
}

export function dnesZajtraText({ cls, kwh }, voice) {
    return {
        kick: 'Zajtra',
        chip: DEN_NAZVY[cls],
        word: mozemTexts(voice).DEN_WORDS.iny[cls],
        text: `~${fmtSum(Math.round(kwh), 0)} kWh`,
    };
}

export const MOZEM_ITEM_TEXTS = {
    pracka: { name: 'Práčka', verb: 'Pusti', pron: 'ju', cloud: 'Nevadí. Najviac berie na začiatku pri ohreve vody.' },
    umyvacka: { name: 'Umývačka', verb: 'Pusti', pron: 'ju', cloud: 'Nevadí. Najviac berie pri ohreve vody.' },
    susicka: { name: 'Sušička', verb: 'Pusti', pron: 'ju', cloud: 'Sušička berie elektrinu celý čas, zvyšok pôjde zo siete.' },
    auto: { name: 'Auto', verb: 'Zapoj', pron: 'ho', cloud: 'Nabíja sa ďalej, len zo siete.' },
    bojler: { name: 'Bojler', verb: 'Zapni', pron: 'ho', cloud: 'Vodu dohreje sieť.', run: 'Ohrev trvá asi' },
};

export const MOZEM_UNKNOWN = { short: 'neviem', head: 'Neviem.', text: 'Bez dát netuším, či svieti. Ak musíš, pusti to, nič sa nestane.' };

export const MOZEM_ITEM_TEXTS_SLUSNE = {
    ...MOZEM_ITEM_TEXTS,
    pracka: { ...MOZEM_ITEM_TEXTS.pracka, verb: 'Pustite' },
    umyvacka: { ...MOZEM_ITEM_TEXTS.umyvacka, verb: 'Pustite' },
    susicka: { ...MOZEM_ITEM_TEXTS.susicka, verb: 'Pustite' },
    auto: { ...MOZEM_ITEM_TEXTS.auto, verb: 'Zapojte' },
    bojler: { ...MOZEM_ITEM_TEXTS.bojler, verb: 'Zapnite' },
};

export const MOZEM_UNKNOWN_SLUSNE = {
    ...MOZEM_UNKNOWN,
    text: 'Bez dát neviem, či svieti. Ak to potrebujete, zapnite to, nič sa nestane.',
};

const MOZEM_ITEMS_BY_ID = Object.fromEntries(MOZEM_ITEMS.map((i) => [i.id, i]));

export function durationText(min) {
    const h = Math.floor(min / 60);
    const half = min % 60 >= 30;
    if (h <= 1) return half && h === 1 ? 'hodinu a pol' : 'hodinu';
    const noun = half || h < 5 ? 'hodiny' : 'hodín';
    return half ? `${h} a pol ${noun}` : `${h} ${noun}`;
}

export function countdownText(min) {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    if (!h) return `${m} min`;
    return m ? `${h} h ${m} min` : `${h} h`;
}

export const laterWhen = (d) => `${d.name} od ${hm(d.start)}`;

export const HERO_SAY = {
    drzy: {
        bezpanelov: 'Nepoznám tvoje panely, takže netuším, koľko toho strecha utiahne. Ak musíš, pusti to.',
        offline: 'Nemám predpoveď ani meranie. Skús o chvíľu, alebo sa spýtaj toho, kto platí elektrinu.',
        pay: ' Teraz by si platil drahú elektrinu.',
        slabo: ( soon) => `Mraky celý deň. Veľké veci radšej ${soon}.`,
        done: 'Slnko skončilo zmenu.',
        cheap: ( soon) => ` Auto na lacnú elektrinu je OK, zvyšok ${soon}.`,
        rest: ( soon) => ` Zvyšok ${soon}.`,
        live: 'Slnko to teraz platí za nás.',
        nostrong: 'Na veľké veci už slnko nestačí.',
        onCheap: ( name,  time) => `${name} od ${time} na lacnú elektrinu`,
        restWord: 'zvyšok',
    },
    slusny: {
        bezpanelov: 'Nepoznám vaše panely, takže neviem, koľko strecha zvládne. Ak to potrebujete, zapnite to.',
        offline: 'Nemám predpoveď ani meranie. Skúste to o chvíľu znova.',
        pay: ' Teraz by ste platili drahú elektrinu.',
        slabo: ( soon) => `Celý deň je oblačno. Veľké spotrebiče radšej ${soon}.`,
        done: 'Slnko dnes už nevyrába.',
        cheap: ( soon) => ` Auto môžete nabíjať z lacnej siete, ostatné ${soon}.`,
        rest: ( soon) => ` Ostatné ${soon}.`,
        live: 'Elektrinu teraz dodáva slnko.',
        nostrong: 'Na veľké spotrebiče už slnko nestačí.',
        onCheap: ( name,  time) => `${name} od ${time} z lacnej siete`,
        restWord: 'ostatné',
    },
};
export function mozemHeroText(state, data, voice = 'drzy') {
    const say = HERO_SAY[voice];
    if (state === 'loading') return { lead: 'Pozerám na oblohu.' };
    if (state === 'bezpanelov') return { lead: say.bezpanelov };
    if (!data || state === 'offline') return { lead: say.offline };
    if (state === 'go') return { lead: `${data.live ? say.live : 'Podľa predpovede teraz svieti.'}${planNowText(data.plan, say)}` };
    if (state === 'wait') return waitHero(data, say);
    return afterHero(state, data, say);
}

function waitHero({ ctx, window, plan }, say) {
    const next = plan?.next;
    const start = next ? next.start : window ? window.from : ctx.nowMin;
    const what = next ? `pôjde zo strechy ${next.name.toLowerCase()}` : 'to pôjde zo strechy';
    return { lead: `Za ${countdownText(start - ctx.nowMin)} ${what}.${ctx.draha ? say.pay : ''}` };
}

function planNowText(plan, say) {
    if (!plan || !plan.now.length) return '';
    const low = ( s) => s.toLowerCase();
    const then = plan.next
        ? `, o ${hm(plan.next.start)} ${low(plan.next.name)}`
        : plan.cheap
          ? `, ${low(say.onCheap(plan.cheap.name, hm(plan.cheap.start)))}`
          : '';
    return ` Teraz ${andList(plan.now.map(low))}${then}.`;
}

function afterHero(state, { ctx, nextDay, plan, sunLeft }, say) {
    const soon = nextDay && nextDay.index === 1 ? 'zajtra' : 'keď vyjde slnko';
    if (state === 'slabo') return { lead: say.slabo(soon) };
    const rest = plan?.cheap ? ` ${say.onCheap(plan.cheap.name, hm(plan.cheap.start))}, ${say.restWord} ${soon}.` : '';
    return { lead: sunLeft ? `${say.nostrong}${rest || say.rest(soon)}` : `${say.done}${ctx.cheap ? say.cheap(soon) : say.rest(soon)}` };
}

export function mozemStripText(state, { ctx, window, nextDay }) {
    const next = nextDay ? ` ${laterWhen(nextDay)}.` : '';
    if (state === 'go' && window) return `Slnko do ${hm(window.to)}. Ešte ${countdownText(window.to - ctx.nowMin)}.`;
    if (state === 'wait' && window) return `Slnko ${hm(window.from)} – ${hm(window.to)}.${ctx.draha ? ' Teraz je drahá elektrina.' : ''}`;
    if (state === 'none' && window) return `Slnko skončilo o ${hm(window.to)}.${next}`;
    return `Dnes slnko veľké spotrebiče neutiahne.${next}`;
}

export function mozemItemText(item, a, env, voice = 'drzy') {
    const T = mozemTexts(voice);
    const t = T.MOZEM_ITEM_TEXTS[item.id];
    const base = { name: t.name, more: null };
    if (a.kind === 'unk' || !env) return { ...base, tone: 'unk', ...T.MOZEM_UNKNOWN };
    const cost = item.runMin === null && env.cost !== null ? `Hodina nabíjania ~${money(env.cost, env.ctx.currency)}.` : '';
    if (a.kind === 'go') {
        const cloud = `${t.cloud}${cost ? ` ${cost}` : ''}`;
        return {
            ...base,
            tone: 'go',
            ...goItem(t, a, item, env),
            more: { q: 'A keď sa zamračí?', a: cloud },
        };
    }
    const now = cost || 'Pôjde to zo siete.';
    if (a.kind === 'wait') return { ...base, ...waitItem(t, a.start, item, env.ctx.draha), ...ask(ITEM_SAY[voice].now, now) };
    if (a.kind === 'cheap') return { ...base, ...cheapItem(t, a.next) };
    return { ...base, ...laterItem(a, notTodayText(item), voice), ...ask('Nepočká to?', now) };
}

function cheapItem(t, next) {
    const sun = next ? `${laterWhen(next)} by to išlo zo strechy.` : '';
    return {
        tone:  ('cheap'),
        short: 'lacno',
        head: `${t.verb} ${t.pron}, elektrina je lacná.`,
        text: 'Slnko to dnes už neutiahne, ale sieť je teraz lacná.',
        more: sun ? { q: 'A zo slnka?', a: sun } : null,
    };
}

const ask = (q, a) => ({ more: { q, a } });

function waitItem(t, start, item, draha) {
    const at = hm(start);
    const base = { tone:  ('wait'), short: `o ${at}`, head: `${t.verb} ${t.pron} o ${at}.` };
    if (item.runMin === null) return { ...base, text: `Na auto treba silné slnko a to bude o ${at}.` };
    const p = profileOf(item);
    const d = draha ? ' a tá je práve drahá' : '';
    const why = {
        start: `Ohrev vody na začiatku by teraz išiel zo siete${d}. O ${at} ho utiahne strecha.`,
        twice: `Prvý ohrev vody by teraz išiel zo siete${d}. Od ${at} chytia slnko oba.`,
        whole: `Celý čas berie ${p.kw} kW a teraz by to išlo zo siete${d}. O ${at} to utiahne strecha.`,
    };
    return { ...base, text: why[p.shape] };
}

function profileOf(item) {
    const heat = item.heat ?? [[0, item.runMin ?? 0]];
    const kw = DEVICES.find((d) => d.name === item.device)?.powerKw ?? 0;
    const shape = heat.length > 1 ? 'twice' : heat[0][1] < (item.runMin ?? 0) ? 'start' : 'whole';
    return { heat, shape, kw: Number.isInteger(kw) ? String(kw) : fmt1(kw), run: durationText(item.runMin ?? 0) };
}

function shareText(share) {
    if (share >= 0.95) return 'Skoro všetko pôjde zo strechy.';
    return `Zo slnka asi ${Math.round(share * 10) * 10} %, zvyšok zo siete.`;
}

function goItem(t, a, item, env) {
    if (item.runMin === null)
        return {
            short: `do ${hm(a.end)}`,
            head: `${t.verb} ${t.pron}.`,
            text: a.km ? `Do ${hm(a.end)} chytí zo slnka asi ${a.km} km.` : 'Slnko ho aspoň trochu nabije.',
        };
    const p = profileOf(item);
    const run = `${t.run ?? 'Program má'} ${p.run}`;
    if (a.until >= env.ctx.nowMin) {
        const until = hm(a.until);
        const why = {
            start: () => `Najviac berie prvých ${p.heat[0][1]} minút pri ohreve vody. Ten utiahne strecha, aj keď začne až o ${until}.`,
            twice: () =>
                `Vodu ohrieva dvakrát: na začiatku a pri oplachu o ${durationText(p.heat[1][0])}. Pri štarte najneskôr o ${until} chytia slnko oba ohrevy.`,
            whole: () =>
                `${run} a celý čas berie ${p.kw} kW. Pri štarte najneskôr o ${until} dobehne ${t.pron === 'ju' ? 'celá' : 'celý'} na slnku.`,
        };
        return { short: `najneskôr ${until}`, head: `${t.verb} ${t.pron} najneskôr o ${until}.`, text: why[p.shape]() };
    }
    const why = {
        start: () => `Ohrev na začiatku chytí slnko ${(a.share ?? 1) >= 0.95 ? 'ešte celý' : 'len sčasti'}, zvyšok programu berie málo.`,
        twice: () => `Prvý ohrev ešte chytí slnko, oplach o ${hm((env.ctx.nowMin + p.heat[1][0]) % MINUTES_PER_DAY)} už nie.`,
        whole: () => `${run}, ale slnko vydrží len do ${hm(a.end)}.`,
    };
    return { short: 'teraz', head: `${t.verb} ${t.pron} hneď.`, text: `${why[p.shape]()} ${shareText(a.share ?? 1)}` };
}

const ITEM_SAY = {
    drzy: { now: 'Musíš hneď?', wait: ' Kým nebude poriadne slnko, radšej počkaj.' },
    slusny: { now: 'Potrebujete to hneď?', wait: ' Kým nebude poriadne slnko, radšej počkajte.' },
};

function notTodayText(item) {
    if (item.runMin === null) return 'Dnes to už slnko neutiahne.';
    const p = profileOf(item);
    const why = {
        start: 'Dnes by to išlo zo siete a väčšinu by zjedol ohrev vody.',
        twice: 'Dnes by ohrevy vody išli zo siete.',
        whole: `Celý čas berie ${p.kw} kW a dnes by to celé išlo zo siete.`,
    };
    return why[p.shape];
}

function laterItem(a, notToday, voice) {
    if (a.kind !== 'later')
        return {
            tone:  ('no'),
            short: 'tento týždeň nie',
            head: 'Tento týždeň nie.',
            text: 'Slnko na to podľa predpovede tento týždeň nestačí.',
        };
    const { day } = a;
    return {
        tone:  (day.index === 1 ? 'wait' : 'no'),
        short: day.index === 1 ? `zajtra ${hm(day.start)}` : day.name.toLowerCase(),
        head: `${laterWhen(day)}.`,
        text: `${notToday}${a.weakSkipped ? ITEM_SAY[voice].wait : ''}`,
    };
}

export const PLAN_DNA_NOTE = 'Naraz len toľko, koľko strecha utiahne.';

export const PLAN_ZO_SIETE = 'Slnko stačí len na pranie, sušička pôjde zo siete.';

export const PLAN_AFTER =  ({ pracka: 'po práčke' });

export const PLAN_PO_BOJLERI = 'po bojleri';

export function planDnaRowText(row, voice = 'drzy') {
    const t = mozemTexts(voice).MOZEM_ITEM_TEXTS[row.id];
    const name = t.name;
    if (row.kind === 'cheap') return { name, time: `od ${hm(row.start)}`, why: 'v lacnom pásme', tone: 'cheap' };
    if (row.kind === 'none') return { name, time: 'tento týždeň nie', why: 'slnko podľa predpovede nestačí', tone: 'no' };
    if (row.kind === 'later') return { name, ...laterRowText(row) };
    if (row.kind === 'siet') return { name, time: hm(row.start), why: PLAN_ZO_SIETE, tone: 'wait' };
    const item =  (MOZEM_ITEMS_BY_ID[row.id]);
    const p = profileOf(item);
    const why = { start: 'ohrev chytí slnko', twice: 'oba ohrevy chytia slnko', whole: `${t.pron === 'ju' ? 'celá' : 'celý'} zo strechy` }[
        p.shape
    ];
    const after = row.after ? `${PLAN_AFTER[row.after] ?? ''}, ` : row.poBojleri ? `${PLAN_PO_BOJLERI}, ` : '';
    return { name, time: hm(row.start), why: `${after}${why}`, tone: 'go' };
}

function laterRowText({ day, after }) {
    const soon = day.index === 1;
    return {
        time: soon ? `zajtra ${hm(day.start)}` : day.name.toLowerCase(),
        why: after ? (PLAN_AFTER[after] ?? '') : 'dnes slnko nestačí',
        tone: soon ? 'wait' : 'no',
    };
}

export const MOZEM_SKY_TEXTS = {
    retry: 'Skúsiť znova',
    sheetDo: 'Čo robiť',
    sheetWhy: 'Prečo',
    guessTitle: 'Hádam podľa suseda',
    guessBtn: 'Zadaj panely',
    askTitle: 'Kde máš strechu?',
    askText: 'Bez polohy neviem, kedy u teba svieti slnko. Zadaj ju v Nastavení a poviem ti, čo môžeš.',
    askBtn: 'Zadaj polohu',
};

export const MOZEM_SKY_TEXTS_SLUSNE = {
    ...MOZEM_SKY_TEXTS,
    guessTitle: 'Toto je len odhad',
    guessBtn: 'Zadajte panely',
    askTitle: 'Kde máte strechu?',
    askText: 'Bez polohy neviem, kedy u vás svieti slnko. Zadajte ju v Nastavení a poviem vám, čo môžete zapnúť.',
    askBtn: 'Zadajte polohu',
};

export const HEADER_TEXTS = { setup: 'Zadaj panely ›', spat: 'Ďalším stlačením sa appka zatvorí' };

export const HEADER_TEXTS_SLUSNE = { setup: 'Zadajte panely ›', spat: 'Ďalším stlačením sa appka zatvorí' };

export function mozemGuessText(kwp, voice = 'drzy') {
    if (polite(voice))
        return `Počasie poznám, vašu strechu nie. Rátam s typickou strechou ${kwpRoughText(kwp)}. Zadajte panely a odpoveď bude presne pre vás.`;
    return `Počasie poznám, tvoju strechu nie. Rátam s typickou strechou ${kwpRoughText(kwp)}. Zadaj panely a odpoveď bude naozaj tvoja.`;
}

export const mozemListTitle = (estimate) => `Čo môžem${estimate ? ' · odhad' : ''}`;

export const MOZEM_GROUP_NAMES = {
    velke: 'Veľké spotrebiče',
    bojler: 'Bojler',
};

export function mozemTileValue(a, short) {
    if (a.kind === 'go') return `do ${hm(a.end)}`;
    return short;
}

export function mozemTileNote(a) {
    if (a.kind === 'go') return a.km ? `asi ${a.km} km zo slnka` : 'zo slnka';
    if (a.kind === 'cheap') return 'lacná sieť';
    return '';
}

export function planTileText(row) {
    const sunNote = 'zo slnka';
    if (row.kind === 'sun' && row.now) return { value: 'teraz', short: 'teraz', tone: 'go', note: sunNote };
    if (row.kind === 'sun') {
        const at = `o ${hm(row.start ?? 0)}`;
        return { value: at, short: at, tone: 'wait', note: row.poBojleri ? PLAN_PO_BOJLERI : sunNote };
    }
    if (row.kind === 'cheap') return { value: row.time, short: row.time, tone: 'cheap', note: 'lacná sieť' };
    if (row.kind === 'siet') {
        const at = `o ${hm(row.start ?? 0)}`;
        return { value: at, short: at, tone: 'wait', note: 'zo siete' };
    }
    return { value: row.time, short: row.time, tone: row.tone, note: '' };
}

export function posterCo2Value(kg) {
    if (kg >= 1000) return `~${fmt1(kg / 1000)} t`;
    return `~${kg < 10 ? fmt1(kg) : fmtSum(Math.round(kg), 0)} kg`;
}

export function dnesDayText({ kwh, ebikeKm, km, co2Kg }) {
    const tens = ( n) => fmtSum(Math.round(n / 10) * 10, 0);
    return {
        label: DNES_TEXTS.zoStrechy,
        value: `~${fmtSum(Math.round(kwh), 0)} kWh`,
        eq: [
            { ikona: 'bicykel', value: `~${tens(ebikeKm)} km`, label: 'na e-bicykli' },
            { ikona: 'auto', value: `~${tens(km)} km`, label: 'elektrickým autom' },
            { ikona: 'co2', value: `${posterCo2Value(co2Kg)} CO2`, label: 'menej' },
        ],
    };
}

export function planGroupNote(rows) {
     const byShort = new Map();
    for (const r of rows) byShort.set(r.short, [...(byShort.get(r.short) ?? []), r.name]);
    return [...byShort].map(([short, names]) => `${cap(andList(names.map((n) => n.toLowerCase())))} ${short}`).join(' · ');
}

export function mozemOfflineText({ online, zdroj, pvOk, pvSince }, voice = 'drzy') {
    const p = polite(voice);
    if (!online)
        return p
            ? 'Nie je internet, takže nemám predpoveď ani meranie. Pripojte sa a skúste to znova.'
            : 'Nie je internet, takže nemám predpoveď ani meranie. Pripoj sa a skús to znova.';
    const pv = !zdroj || pvOk ? '' : pvSince ? ` Meranie zo strechy neodpovedá od ${pvSince}.` : ' Ani meranie zo strechy neodpovedá.';
    return `Predpoveď počasia neprišla, bez nej neviem, kedy bude slnko.${pv} ${p ? 'Skúste' : 'Skús'} to o chvíľu znova.`;
}

const MOZEM_DRZY = { DEN_WORDS, MOZEM_ITEM_TEXTS, MOZEM_UNKNOWN };
const MOZEM_SLUSNE = {
    DEN_WORDS: DEN_WORDS_SLUSNE,
    MOZEM_ITEM_TEXTS: MOZEM_ITEM_TEXTS_SLUSNE,
    MOZEM_UNKNOWN: MOZEM_UNKNOWN_SLUSNE,
};

export const mozemTexts = (voice) => (polite(voice) ? MOZEM_SLUSNE : MOZEM_DRZY);

export const DNES_BUBLINY = {
    podrobnosti: 'podrobnosti',
    teraz: 'teraz',
    okno: 'okno',
    nabehlo: 'nabehlo',
    ePride: 'ešte príde',
    predpoved: 'predpoveď',
    namerane: 'namerané',
    planDna: 'Časy sú z Plánu dňa na karte Teraz.',
    bezVeci: 'Veľké veci si vyberieš v Nastavení.',
    bezZrazok: 'Bez zrážok.',
    oblacnost: 'Koľko oblohy zakrývajú oblaky v každej hodine.',
    slnko: 'kW v každej hodine · tlmené už prešlo',
    dni: 'kWh za deň podľa predpovede · podrobne na karte 7 dní',
    zrazky: { dazd: 'dážď', sneh: 'sneh' },
};

const AKO_KEBY_AKO = {
    bicykel: `e-bicykel prejde asi ${fmtSum(EVERYDAY.ebikeKmPerKwh, 0)} km na kWh`,
    auto: `elektrické auto prejde asi ${fmtSum(EVERYDAY.evKmPerKwh, 0)} km na kWh`,
};

export function dnesBublinaTitle(t) {
    if (t.kind === 'velke') {
        if (!t.okno) return 'Dnes bez okna na veľké veci';
        if (t.stav === 'go') return `Slnko na veľké veci do ${hm(t.okno.do)}`;
        return `Okno na veľké veci ${hm(t.okno.od)} – ${hm(t.okno.do)}`;
    }
    if (t.kind === 'strecha') return t.vecer ? `Dnes nabehlo ${t.kwh}` : `${t.kwh} za celý deň`;
    if (t.kind === 'eq') return `${t.kwh} zo strechy je ako`;
    if (t.kind === 'predpoved') return `${t.popis}, ${t.min} až ${t.max}`;
    if (t.kind === 'oblacnost')
        return t.max && t.max.pct > t.priemer
            ? `Priemerne ${t.priemer} %, najviac ${t.max.pct} % o ${t.max.hour}:00`
            : `Priemerne ${t.priemer} %`;
    if (t.kind === 'slnko') return `${t.hodiny}, ${t.kw}`;
    return `Najviac dá ${t.den}, ${t.kwh}`;
}

export function akoKebyAko(ikona, co2) {
    if (ikona === 'co2') return `sieť SR má asi ${fmtSum(co2.gridG, 0)} g CO2 na kWh (${co2.zdroj}), panely asi ${fmtSum(co2.solarG, 0)} g`;
    return AKO_KEBY_AKO[ikona] ?? '';
}
