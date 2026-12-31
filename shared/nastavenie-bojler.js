import { BOJLER_M2, BOJLER_TERMIN, REZIMY_M2 } from './config.js';
import { bojlerStav } from './bojler.js';
import { posunHranicu, stupne, vodaTeraz } from './bojler-voda.js';
import { posunObjem, posunTermin } from './bojler-termin.js';
import { menoOdberu, posunNajnizsiu, posunSlnko } from './bojler-m2.js';
import { dovodTichaText, kedy, TEPLOMER_TEXTS } from './teplomer.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { polite } from './messages-core.js';
import { isObj } from './valid.js';
import { krokyShelly } from './shelly-kroky.js';
import { lenPozera } from './zdroje.js';

export function teplomerZ(raw) {
    const o = isObj(raw) ?  (raw) : {};
    return { on: o.on === true, ip: typeof o.ip === 'string' ? o.ip.slice(0, 63) : '' };
}

const inVoice = (t, voice) => (typeof t === 'string' ? t : t[polite(voice) ? 1 : 0]);

export const BOJLER_TEXTS = {
    intro: 'Ray-mon hreje tak, aby bola voda pripravená na vaše zvyčajné odbery, čo najlacnejšie: najprv slnko, potom lacnejšia sieť, a čo najneskôr.',
    zasuvka: 'Zásuvka',
    nikdy: 'ešte sa neozvala',
    stavy: {
        hreje: 'hreje',
        caka: 'čaká',
        hotovo: 'voda nahriata',
        vypnuty: 'vypnutý ručne',
    },
    mlci: 'neozvala sa od',
    zapne: ( cas) => `zapne o ${cas}`,
    tlacidlo:  (['Skopíruj skript do zásuvky', 'Skopírovať skript do zásuvky']),
    robim: 'Pripravujem skript…',
    hotovo:  ([
        'Skript je v schránke. Vlož ho do zásuvky podľa krokov nižšie.',
        'Skript je v schránke. Vložte ho do zásuvky podľa krokov nižšie.',
    ]),
    rucne:  ([
        'Schránka nie je dostupná. Skopíruj skript z poľa nižšie.',
        'Schránka nie je dostupná. Skopírujte skript z poľa nižšie.',
    ]),
    chyba:  ([
        'Skript sa nepodarilo pripraviť. Skús to znova o chvíľu.',
        'Skript sa nepodarilo pripraviť. Skúste to znova o chvíľu.',
    ]),
    teplomer: {
        label: 'Mám teplomer v bojleri',
        small: 'zásuvka prečíta teplotu vody zo Shelly s Add-onom',
        voda: ( t,  kedy) => `voda ${t} o ${kedy}`,
        mlci: ( kedy) => `neodpovedá od ${kedy} – skontroluj adresu a heslo`,
        caka: 'zatiaľ bez teploty – vlož skript do zásuvky znova',
        bezOd: ( kedy,  dovod) => `bez teploty od ${kedy} – ${dovod}`,
        stoji: ( kedy,  dovod) => `teplota neplatí od ${kedy} – ${dovod}`,
        bezNikdy: ( dovod) => `zatiaľ bez teploty – ${dovod}`,
        ip: 'Adresa teplomera v domácej sieti',
        heslo: 'Heslo teplomera (meno admin)',
        pozn: 'Heslo appka neuloží, ide len do skriptu zásuvky.',
        chyba:  (['Doplň adresu a heslo teplomera.', 'Doplňte adresu a heslo teplomera.']),
    },
    hranica: {
        label: 'Teplota vody',
        vypnuta: 'po termostat',
        bez: 'bez hranice hreje až po termostat',
        small: 'toľko má plný bojler na čidle',
        menej: 'Teplota vody: menej',
        viac: 'Teplota vody: viac',
        chyba:  ([
            'Hranicu sa nepodarilo uložiť, skús znova.',
            'Hranicu sa nepodarilo uložiť, skúste znova.',
        ]),
    },
    kedy: {
        label: 'Kedy musí byť teplá?',
        istota: 'Istota do času',
        ucenie: 'Len učenie',
        popis: { istota: 'plný do času, k tomu naučené odbery', ucenie: 'len naučené odbery' },
    },
    termin: {
        label: 'Istota do',
        small: 'plný bojler každý deň najneskôr vtedy, učenie navyše',
        menej: 'Istota do: skôr',
        viac: 'Istota do: neskôr',
    },
    objem: {
        label: 'Objem bojlera',
        nezadany: 'nezadaný',
        small: 'z typového štítku',
        zadaj:  ([
            `zadaj ho - kým nie je, appka ráta s ${BOJLER_TERMIN.objemStartL} l`,
            `zadajte ho - kým nie je, appka ráta s ${BOJLER_TERMIN.objemStartL} l`,
        ]),
        pozera: `kým nie je zadaný, appka ráta s ${BOJLER_TERMIN.objemStartL} l`,
        menej: 'Objem bojlera: menej',
        viac: 'Objem bojlera: viac',
    },
    najnizsia: {
        label: 'Najnižšia teplota',
        small: 'pod toľko na čidle hneď dohreje, v drahej sieti počká',
        menej: 'Najnižšia teplota: menej',
        viac: 'Najnižšia teplota: viac',
    },
    slnko: {
        label: 'Pri slnku najviac',
        small: 'zo slnka priamo nahreje navyše až sem, nie nad termostat',
        menej: 'Pri slnku najviac: menej',
        viac: 'Pri slnku najviac: viac',
    },
    ucenie: {
        label: 'Čo sa appka naučila',
        nic: 'zatiaľ žiadny zvyčajný odber - učí sa',
        priemer: ( kwh) => `priemerne ${kwh} kWh denne`,
    },
    terminChyba:  (['Nepodarilo sa uložiť, skús znova.', 'Nepodarilo sa uložiť, skúste znova.']),
    kroky: krokyShelly('bojler', [
        [
            'V prehliadači otvor zásuvku cez jej adresu v domácej sieti a choď do Scripts › Create script.',
            'V prehliadači otvorte zásuvku cez jej adresu v domácej sieti a choďte do Scripts › Create script.',
        ],
        ['Vlož skopírovaný text a ulož ho.', 'Vložte skopírovaný text a uložte ho.'],
        ['Zapni Run on startup a skript spusti.', 'Zapnite Run on startup a skript spustite.'],
        [
            'V zásuvke vypni rozvrhy, ktoré bojler zapínajú či vypínajú. Inak by sa s riadením bili.',
            'V zásuvke vypnite rozvrhy, ktoré bojler zapínajú či vypínajú. Inak by sa s riadením bili.',
        ],
        [
            'V zásuvke nastav, nech po výpadku prúdu ostane vypnutá (Power on default: Off).',
            'V zásuvke nastavte, nech po výpadku prúdu ostane vypnutá (Power on default: Off).',
        ],
        ['Riadenie vypneš tak, že skript v zásuvke zastavíš.', 'Riadenie vypnete tak, že skript v zásuvke zastavíte.'],
    ]),
};

export function stavRiadenia(b, now, tz) {
    const T = BOJLER_TEXTS;
    if (!b) return { tone: 'wait', text: T.nikdy };
    const stav = bojlerStav(b, now.getTime());
    if (stav === 'mlci') return { tone: 'stale', text: `${T.mlci} ${kedy(b.kontaktAt, now, tz)}` };
    const vykon = stav === 'hreje' ? ` ${fmt1(b.w / 1000)} kW` : '';
    const od = stav === 'caka' && b.termin?.od != null ? `, ${T.zapne(minutesToTimeStr(b.termin.od))}` : '';
    return { tone: 'ok', text: `${kedy(b.kontaktAt, now, tz)} · ${T.stavy[stav]}${vykon}${od}` };
}

function spravaSkriptu(sk, v) {
    const T = BOJLER_TEXTS;
    const text = { nic: '', robim: T.robim, hotovo: v(sk.schranka ? T.hotovo : T.rucne), chyba: v(T.chyba), teplomer: v(T.teplomer.chyba) }[
        sk.stav
    ];
    return text ? { text, chyba: sk.stav === 'chyba' || sk.stav === 'teplomer' } : null;
}

function stavTeplomera(b, on, now, tz) {
    const T = BOJLER_TEXTS.teplomer;
    const voda = b ? vodaTeraz(b, now.getTime()) : null;
    if (voda) return T.voda(stupne(voda.t), kedy(voda.at, now, tz));
    const dovod = dovodTichaText(b);
    if (b?.voda && b.vodaTicho === 'stoji') return T.stoji(kedy(b.voda.at, now, tz), dovod);
    if (b?.voda) return dovod ? T.bezOd(kedy(b.voda.at, now, tz), dovod) : T.mlci(kedy(b.voda.at, now, tz));
    if (!on) return T.small;
    return dovod ? T.bezNikdy(dovod) : T.caka;
}

export function teplomerRiadok(b, now, tz) {
    const voda = b ? vodaTeraz(b, now.getTime()) : null;
    const text = stavTeplomera(b, true, now, tz);
    if (!voda) return { tone: b?.voda || dovodTichaText(b) ? 'stale' : 'wait', text };
    const h = b?.hranica ?? null;
    return { tone: 'ok', text: h === null ? text : `${text} · hranica ${stupne(h)}` };
}

function riadokHranice(b, stav, v) {
    if (!b) return null;
    const T = BOJLER_TEXTS.hranica;
    const h = b.hranica ?? null;
    return {
        label: T.label,
        small: h === null ? T.bez : T.small,
        value: h === null ? T.vypnuta : stupne(h),
        menej: h !== null && stav !== 'uklada',
        viac: posunHranicu(h, 1) !== h && stav !== 'uklada',
        menejL: T.menej,
        viacL: T.viac,
        chyba: stav === 'chyba' ? v(T.chyba) : '',
    };
}

export const terminObjem = (b) => ({
    termin: b.termin?.min ?? BOJLER_TERMIN.predvolenyMin,
    objem: b.termin?.objem ?? null,
    rezim: b.m2?.rezim ?? 'istota',
    slnkoC: b.m2?.slnkoC ?? BOJLER_M2.slnkoC,
    najnizsiaC: b.m2?.najnizsiaC ?? BOJLER_M2.najnizsiaC,
});

export function sTerminom(b, t) {
    const prazdny = {
        min: t.termin,
        objem: t.objem,
        rychlost: BOJLER_TERMIN.rychlostC,
        zdroj: 'odhad',
        najneskor: null,
        stvrte: [],
        od: null,
        dohreje: null,
        nasilu: false,
        nestihla: false,
        hotova: false,
    };
    return {
        ...b,
        termin: { ...(b.termin ?? prazdny), min: t.termin, objem: t.objem },
        ...(b.m2 ? { m2: { ...b.m2, rezim: t.rezim, slnkoC: t.slnkoC, najnizsiaC: t.najnizsiaC } } : {}),
    };
}

function riadokObjemu(objem, volne, v, pozera) {
    const T = BOJLER_TEXTS.objem;
    const nezadany = pozera ? T.pozera : v(T.zadaj);
    return {
        label: T.label,
        small: objem === null ? nezadany : T.small,
        value: objem === null ? T.nezadany : `${objem} l`,
        menej: volne && objem !== null,
        viac: volne && posunObjem(objem, 1) !== objem,
        menejL: T.menej,
        viacL: T.viac,
    };
}

export function riadkyTerminu(b, stav, v, pozera = false) {
    if (!b) return null;
    const T = BOJLER_TEXTS;
    const { termin, objem, rezim, slnkoC, najnizsiaC } = terminObjem(b);
    const volne = stav !== 'uklada';
    return {
        najnizsia: riadokNajnizsej(najnizsiaC, volne),
        objem: riadokObjemu(objem, volne, v, pozera),
        kedy: {
            label: T.kedy.label,
            popis: T.kedy.popis[rezim],
            volby: REZIMY_M2.map((id) => ({ id, label: T.kedy[id], on: id === rezim })),
        },
        termin:
            rezim === 'istota'
                ? {
                      label: T.termin.label,
                      small: T.termin.small,
                      value: minutesToTimeStr(termin),
                      menej: volne && posunTermin(termin, -1) !== termin,
                      viac: volne && posunTermin(termin, 1) !== termin,
                      menejL: T.termin.menej,
                      viacL: T.termin.viac,
                  }
                : null,
        slnko: {
            label: T.slnko.label,
            small: T.slnko.small,
            value: stupne(slnkoC),
            menej: volne && posunSlnko(slnkoC, -1) !== slnkoC,
            viac: volne && posunSlnko(slnkoC, 1) !== slnkoC,
            menejL: T.slnko.menej,
            viacL: T.slnko.viac,
        },
        chyba: stav === 'chyba' ? v(T.terminChyba) : '',
    };
}

function riadokNajnizsej(c, volne) {
    const T = BOJLER_TEXTS.najnizsia;
    return {
        label: T.label,
        small: T.small,
        value: stupne(c),
        menej: volne && posunNajnizsiu(c, -1) !== c,
        viac: volne && posunNajnizsiu(c, 1) !== c,
        menejL: T.menej,
        viacL: T.viac,
    };
}

export function ucenieRiadok(b) {
    if (!b?.m2) return null;
    const T = BOJLER_TEXTS.ucenie;
    const odbery = b.m2.prac.map((u, i) => `${i ? '' : 'odber '}${menoOdberu(u.od)} ${Math.round(u.f * 7)} zo 7${i ? '' : ' dní'}`);
    const dni = (b.dni ?? []).slice(-7);
    const priemer = dni.length ? T.priemer(fmt1(dni.reduce((a, d) => a + d.wh, 0) / dni.length / 1000)) : '';
    return { label: T.label, small: [odbery.length ? odbery.join(', ') : T.nic, priemer].filter(Boolean).join(' · ') };
}

function teplomerSekcia(b, tp, s) {
    const T = BOJLER_TEXTS.teplomer;
    return {
        label: T.label,
        small: stavTeplomera(b, tp.on, s.now, s.site.timezone),
        on: tp.on,
        ip: tp.ip,
        ipLabel: T.ip,
        hesloLabel: T.heslo,
        pozn: T.pozn,
    };
}

export function bojlerSekcia(s) {
    if (s.zdroj?.sposob !== 'huawei-northbound' || !s.doma.includes('bojler')) return null;
    const T = BOJLER_TEXTS;
    const b = s.bojler;
    const v = ( t) => inVoice(t, s.voice);
    const sk = s.bojlerSkript;
    const tp = s.teplomer ?? teplomerZ(null);
    return {
        intro: T.intro,
        hranica: riadokHranice(b, s.bojlerHranica ?? null, v),
        termin: riadkyTerminu(b, s.bojlerTermin, v, lenPozera(s.zdroj)),
        zasuvka: T.zasuvka,
        stav: stavRiadenia(b, s.now, s.site.timezone),
        ucenie: ucenieRiadok(b),
        tlacidlo: v(T.tlacidlo),
        robim: sk.stav === 'robim',
        sprava: spravaSkriptu(sk, v),
        bezTeplomera: !tp.on && b?.voda ? TEPLOMER_TEXTS.skript : '',
        teplomer: teplomerSekcia(b, tp, s),
        skript: sk.stav === 'hotovo' && !sk.schranka ? sk.text : '',
        kroky: T.kroky.map(v),
    };
}
