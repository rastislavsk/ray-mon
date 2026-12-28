import { OZNAMENIA, VOICES, ZDIELANIE } from './config.js';
import { kwpText } from './format.js';
import { liveStatus } from './hero-model.js';
import { oznameniaTexts, polite } from './messages-core.js';
import { oznamOvladanie } from './oznamenia.js';
import { pristupModel } from './pristup.js';
import { checkSettings, totalPanels } from './settings.js';
import { ROOF_STEPS, SETUP_SECTIONS, TARIFF_STEPS, tariffSteps } from './setup.js';
import { savedSettings } from './setup-flow.js';
import { ODHLASENIE_TEXTS } from './odhlasenie.js';
import { GUESS_MARK, kwText, plantHero, TARIFF_TABS, zdrojText } from './setup-texts.js';
import { tariffHint, tariffKind, tariffPricesText } from './tariff.js';
import { lenPozera, menoZnacky, nastavuje } from './zdroje.js';
import { localDateKey } from './solar.js';
import { castiNahrad, textRiadku } from './oprava.js';
import { pripomienkaCien, textNastavenia } from './tarifa-pripomienka.js';
import { domaSekcia, domaUcinne } from './nastavenie-doma.js';
import { ucenieSekcia } from './nastavenie-ucenie.js';

const planesText = (n) => (n === 1 ? '1 plocha' : `${n} plochy`);

export const NASTAVENIE_TEXTS = {
    title: 'Moja elektráreň',
    pozera: {
        title: 'Elektráreň',
        nadpis:  (['Túto domácnosť len pozeráš', 'Túto domácnosť len pozeráte']),
        domacnost:  ([
            'Vidíš všetko. Ovládať môžeš svetlo, Už beží, Vetrám a oznámenia. Ostatné mení ten, kto ti poslal odkaz.',
            'Vidíte všetko. Ovládať môžete svetlo, Už beží, Vetrám a oznámenia. Ostatné mení ten, kto vám poslal odkaz.',
        ]),
        meranie:  ([
            'Panely, polohu, meranie a tarifu mení ten, kto ti poslal odkaz.',
            'Panely, polohu, meranie a tarifu mení ten, kto vám poslal odkaz.',
        ]),
    },
    ctaText:  ([
        'Ďalej panely, plochy strechy, menič, meranie a tarifa. Na čo nevieš odpoveď, preskočíš tlačidlom Neviem.',
        'Ďalej panely, plochy strechy, menič, meranie a tarifa. Na čo neviete odpoveď, preskočíte tlačidlom Neviem.',
    ]),
    ctaBtn: 'Pokračovať: panely',
    ctaLink: 'Mám odkaz s nastavením',
    elektraren: 'Elektráreň',
    elektrarenHint: 'Poloha, panely, menič, meranie a tarifa',
    nahradaHint: 'Niektoré hodnoty sú náhradné',
    cenyHint: { stale: 'Skontroluj ceny v tarife', off: 'Ceny v tarife nie sú po zúčtovaní nové' },
    odkaz: { label: 'Prevziať nastavenie z odkazu', small: 'Nahradí to, čo je uložené teraz' },
    sprievodca: {
        label: 'Prejsť sprievodcom znova',
        small:  ([
            'Údaje ostanú, len ich prejdeš krok po kroku',
            'Údaje ostanú, len ich prejdete krok po kroku',
        ]),
    },
    doma:  (['Čo máš doma', 'Čo máte doma']),
    vzhlad: 'Vzhľad',
    voiceLabel: 'Tón hlášok',
    voiceSmall: 'drzý tyká, slušný vyká a je vecný',
    voices: { drzy: 'Drzý', slusny: 'Slušný' },
    appka: 'Appka',
    share: {
        title: 'Zdieľať appku',
        small: 'QR kód, WhatsApp, aj s mojím nastavením',
        text:  ([
            'Druhý telefón naskenuje QR kód, alebo mu pošli odkaz.',
            'Druhý telefón naskenuje QR kód, alebo mu pošlite odkaz.',
        ]),
        bezQr:  (['Pošli odkaz druhému telefónu.', 'Pošlite odkaz druhému telefónu.']),
        settings: 'Pridať moje nastavenie elektrárne, aj s presnou polohou domu a tarifou',
        domacnost: `aj živé meranie: kto odkaz otvorí do ${ZDIELANIE.platiDni} dní, uvidí natrvalo celú domácnosť a môže ovládať svetlo, Už beží a Vetrám`,
        kiosk:  ([
            `aj živé meranie: kto odkaz otvorí do ${ZDIELANIE.platiDni} dní, uvidí natrvalo tvoju výrobu`,
            `aj živé meranie: kto odkaz otvorí do ${ZDIELANIE.platiDni} dní, uvidí natrvalo vašu výrobu`,
        ]),
        pozn:  ([
            'Z údajov sa dá odhadnúť, kedy si doma. Preposlaniu odkazu appka nezabráni. Prístup zrušíš cez Odhlásiť ostatné zariadenia.',
            'Z údajov sa dá odhadnúť, kedy ste doma. Preposlaniu odkazu appka nezabráni. Prístup zrušíte cez Odhlásiť ostatné zariadenia.',
        ]),
        poznKiosk: 'Preposlaniu odkazu appka nezabráni. Prístup zruší zmena hesla alebo kľúča u výrobcu.',
        pozera: {
            small: 'len odkaz na appku, bez tejto elektrárne',
            text: 'Pošleš len odkaz na appku. Prístup k tejto domácnosti môže dať len ten, kto ju nastavil.',
        },
        kioskFail:  ([
            'živé meranie sa teraz pribaliť nedá, skús to neskôr',
            'živé meranie sa teraz pribaliť nedá, skúste to neskôr',
        ]),
        wa: 'Poslať cez WhatsApp',
    },
    clear: {
        title: 'Vymazať údaje',
        small: 'všetko, čo appka uložila v tomto prehliadači',
        ask: 'Vymazať všetky údaje?',
        text:
            'Zmaže sa elektráreň, poloha, denník výroby, spotrebiče aj vzhľad. ' +
            'Ranné oznámenie sa vypne. Odinštalovanie appky tieto údaje samo nezmaže.',
        ok: 'Vymazať',
        cancel: 'Nechať tak',
    },
    credit: ['Toilet Apps Ltd.', 'Made by 2R & Claude ¯\\_(ツ)_/¯'],
};

const inVoice = (t, voice) => (typeof t === 'string' ? t : t[polite(voice) ? 1 : 0]);

export function setupCta(state, voice = 'drzy') {
    if (state.known !== 'poloha') return null;
    const total = SETUP_SECTIONS.length;
    return {
        title: `Ešte ${total - 1} krokov a appka bude tvoja`,
        steps: Array.from({ length: total }, (_, i) => i < 1),
        stepsLabel: `Hotový 1 zo ${total} krokov`,
        text: `Poloha ${state.site.name} je hotová. ${inVoice(NASTAVENIE_TEXTS.ctaText, voice)}`,
        button: NASTAVENIE_TEXTS.ctaBtn,
        link: NASTAVENIE_TEXTS.ctaLink,
    };
}

const pristupOf = (state) => pristupModel({ zdroj: state.zdroj, pristup: state.pristup, now: state.now, timezone: state.site.timezone });

function liveRow(state) {
    if (state.known !== 'elektraren') return { value: 'nepripojené, nepovinné', status: null };
    if (!state.zdroj) return { value: 'bez merania, odhad z predpovede', status: null };
    const value = menoZnacky(state.zdroj.sposob) || zdrojText(state.zdroj);
    const p = pristupOf(state);
    if (p) return { value, status: { tone: p.druh === 'neplati' ? 'off' : 'stale', text: p.stavKratko } };
    return { value, status: liveStatus(state) };
}

export function nastavenieRows(state) {
    const done = state.known === 'elektraren';
    const pozera = lenPozera(state.zdroj);
    const s = savedSettings(state);
    const wp = s.plant.panelWp;
    const go = (key) => ({ edit: done && !pozera ? key : null, start: !done });
    const base = { extra: '', guess: false, status: null };
    const nahrady = castiNahrad(state.nahrady);
    const nahrada = { status: { tone: 'stale', text: textRiadku(state.voice) } };
    const zle = (...casti) => (casti.some((c) => nahrady.includes(c)) ? nahrada : {});
    return [
        { ...base, key: 'lokalita', label: 'Poloha', value: s.site.name, edit: pozera ? null : 'lokalita', start: false },
        {
            ...base,
            key: 'panel',
            label: 'Panely',
            value: done
                ? `${planesText(s.plant.strings.length)} · ${totalPanels(s)} × ${Number.isFinite(wp) ? Math.round(wp) : '–'} Wp`
                : 'nezadané',
            guess: done && state.setupPick.wp === 'guess',
            ...zle('panel', 'plochy'),
            ...go('panel'),
        },
        {
            ...base,
            key: 'menic',
            label: 'Menič',
            value: done && Number.isFinite(s.plant.acLimitKw) ? kwText(s.plant.acLimitKw) : 'nezadaný',
            guess: done && state.setupPick.ac === 'guess',
            ...zle('menic'),
            ...go('menic'),
        },
        { ...base, key: 'meranie', label: 'Živé meranie', ...liveRow(state), ...zle('meranie'), ...go('meranie') },
        { ...base, ...tarifaRow(state, s, done), ...zle('tarifa', 'ceny'), ...go('tarifa') },
    ];
}

function cenyNastavenia(state) {
    if (state.known !== 'elektraren' || !state.now || lenPozera(state.zdroj)) return null;
    const s = savedSettings(state);
    return textNastavenia(pripomienkaCien(s.tariff, localDateKey(state.now, s.site.timezone)));
}

function elektrarenHint(state, p) {
    const T = NASTAVENIE_TEXTS;
    if (castiNahrad(state.nahrady).some((c) => c !== 'doma')) return { hint: T.nahradaHint, hintErr: false, hintStale: true };
    if (p) return { hint: p.karta.nadpis, hintErr: p.druh === 'neplati', hintStale: false };
    const ceny = cenyNastavenia(state);
    if (!ceny) return { hint: T.elektrarenHint, hintErr: false, hintStale: false };
    return { hint: T.cenyHint[ceny.tone], hintErr: ceny.tone === 'off', hintStale: ceny.tone === 'stale' };
}

function tarifaRow(state, s, done) {
    const c = cenyNastavenia(state);
    if (c) return { key: 'tarifa', label: 'Tarifa', value: '', extra: '', status: { tone: c.tone, text: c.text } };
    return {
        key: 'tarifa',
        label: 'Tarifa',
        value: done ? tariffHint(s.tariff) : 'nezadaná',
        extra: done ? (tariffPricesText(s.tariff) ?? 'bez cien') : '',
        status: null,
    };
}

function oznameniaSekcia(state) {
    const T = oznameniaTexts(state.voice);
    const { on, hour } = state.oznamenia;
    const ui = oznamOvladanie(state.known, state.oznamStav, on);
    return {
        title: T.title,
        hint: on ? T.hintOn(hour) : T.hint,
        label: T.switchLabel,
        small: T.switchSmall,
        on,
        blocked: ui.blocked,
        busy: ui.busy,
        stav: T.stav[ui.stav],
        when: T.when,
        whenSmall: T.whenSmall,
        hours: OZNAMENIA.hours.map((h) => ({ h, label: `${h}:00`, on: h === hour })),
        uses: T.uses,
        privacy: T.privacy,
    };
}

function shareSekcia(state) {
    const T = NASTAVENIE_TEXTS.share;
    if (lenPozera(state.zdroj))
        return { ...shareVolby(state), small: T.pozera.small, text: T.pozera.text, bezQr: T.pozera.text, pozn: '', options: false };
    return shareVolby(state);
}

function shareVolby(state) {
    const T = NASTAVENIE_TEXTS.share;
    const domacnost = state.zdroj?.sposob === 'huawei-northbound';
    const [kiosk, pozn] = domacnost ? [T.domacnost, T.pozn] : [T.kiosk, T.poznKiosk];
    const kioskShown = state.shareSettings && !!state.zdroj;
    return {
        title: T.title,
        small: T.small,
        text: inVoice(T.text, state.voice),
        bezQr: inVoice(T.bezQr, state.voice),
        options: state.known === 'elektraren',
        settings: T.settings,
        settingsOn: state.shareSettings,
        kiosk: inVoice(state.shareKioskFail ? T.kioskFail : kiosk, state.voice),
        kioskShown,
        kioskOn: state.shareKiosk,
        pozn: kioskShown && state.shareKiosk ? inVoice(pozn, state.voice) : '',
        wa: T.wa,
    };
}

const ucenieModel = (state, voice) =>
    ucenieSekcia({
        ...state,
        doma: domaUcinne({ ...state, voice }),
        spolocne: state.zdroj?.sposob === 'huawei-northbound',
        hranica: state.bojler?.hranica ?? null,
    });

function pozeraKarta(state, voice) {
    if (state.known !== 'elektraren' || !lenPozera(state.zdroj)) return null;
    const T = NASTAVENIE_TEXTS.pozera;
    const text = state.zdroj?.sposob === 'huawei-northbound' ? T.domacnost : T.meranie;
    return { druh:  ('pozera'), nadpis: inVoice(T.nadpis, voice), text: inVoice(text, voice), skus: '', tlacidlo: '' };
}

const elektrarenVolby = (done, pozera, voice) => {
    const T = NASTAVENIE_TEXTS;
    const sprievodca = { label: T.sprievodca.label, small: inVoice(T.sprievodca.small, voice) };
    return { odkaz: done ? T.odkaz : null, sprievodca: done && !pozera ? sprievodca : null };
};

export function nastavenieModel(state) {
    const T = NASTAVENIE_TEXTS;
    const voice = state.voice;
    const done = state.known === 'elektraren';
    const saved = savedSettings(state);
    const h = done ? plantHero(saved) : null;
    const p = done ? pristupOf(state) : null;
    const pozera = done && lenPozera(state.zdroj);
    return {
        title: pozera ? T.pozera.title : T.title,
        cta: setupCta(state, voice),
        pristup: p ? { druh: p.druh, ...p.karta } : pozeraKarta(state, voice),
        hero: h && { ...h, kwp: kwpText(h.kwp).replace(' kWp', '') },
        note: state.settingsNote,
        elektraren: {
            title: T.elektraren,
            ...elektrarenHint(state, p),
            rows: nastavenieRows(state),
            guessMark: GUESS_MARK,
            warnings: done ? checkSettings(saved).warnings : [],
            ...elektrarenVolby(done, pozera, voice),
        },
        doma: domaSekcia({ ...state, voice }, inVoice(T.doma, voice)),
        ucenie: ucenieModel(state, voice),
        oznamenia: oznameniaSekcia(state),
        vzhlad: {
            title: T.vzhlad,
            hint: `${T.voiceLabel}: ${T.voices[voice].toLowerCase()}`,
            voiceLabel: T.voiceLabel,
            voiceSmall: T.voiceSmall,
            voices: VOICES.map((v) => ({ id: v, label: T.voices[v], on: v === voice })),
        },
        appka: { title: T.appka },
        share: shareSekcia(state),
        odhlas: done && nastavuje(state.zdroj) ? ODHLASENIE_TEXTS : null,
        clear: T.clear,
        credit: T.credit,
    };
}

export const PANEL_TABS =  ([
    { step: 'panel', label: 'Výkon', steps: ['panel'] },
    { step: 'dalsia', label: 'Plochy', steps: ['dalsia', 'smer', 'sklon', 'pocet'] },
    { step: 'menic', label: 'Menič', steps: ['menic'] },
]);

export function editTabs(state, draft, step) {
    const edit = state.setupReturn !== null;
    const has = (steps) => edit && steps.includes(step);
    const onRoof = has(ROOF_STEPS);
    return {
        group:
            state.setupReturn === 'prehlad' && has(PANEL_TABS.flatMap((t) => t.steps))
                ? PANEL_TABS.map((t) => ({ step: t.step, label: t.label, on:  (t.steps).includes(step) }))
                : null,
        roof: onRoof,
        tariff: has(TARIFF_STEPS)
            ? tariffSteps(tariffKind(draft.tariff)).map((k) => ({ step: k, label: TARIFF_TABS[k], on: k === step }))
            : null,
    };
}
