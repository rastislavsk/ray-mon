import { HISTORIA, IZBA, VONKU } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { polite } from './messages-zaklad.js';
import { localDateKey, localMinutes } from './solar.js';
import { kedyTicho, ktoMlci, TICHO_TEXTS } from './ticho.js';
import { isObj } from './valid.js';

const vRozsahu = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const r1 = (t) => Math.round(t * 10) / 10;

function sprava(text) {
    try {
        const m = JSON.parse(String(text));
        return isObj(m) && !Array.isArray(m) ? m : null;
    } catch {
        return null;
    }
}

export function izbaZSpravy(stary, text, nowMs) {
    const m = sprava(text);
    const h = m && isObj(m.params) ? hodnoty(m.params) : null;
    const nove = h ? Object.fromEntries(Object.entries(h).filter(([, v]) => v !== null)) : {};
    if (!m || !Object.keys(nove).length) return null;
    const z = stary ?? prve(h, nowMs);
    if (!z) return null;
    const id = typeof m.src === 'string' && m.src ? m.src.slice(0, 64) : z.id;
    return  ({ ...z, ...nove, at: nowMs, id });
}

const prve = (h, nowMs) => (h?.t != null && h.rh != null ? { at: nowMs, id: '', t: h.t, rh: h.rh, bat: null, usb: false } : null);

function hodnoty(p) {
    const tc = p['temperature:0']?.tC;
    const vl = p['humidity:0']?.rh;
    const dp = isObj(p['devicepower:0']) ? p['devicepower:0'] : {};
    const pct = dp.battery?.percent;
    const ext = dp.external?.present;
    return {
        t: vRozsahu(tc, -40, 80) ? r1(tc) : null,
        rh: vRozsahu(vl, 0, 100) ? Math.round(vl) : null,
        bat: vRozsahu(pct, 0, 100) ? Math.round(pct) : null,
        usb: typeof ext === 'boolean' ? ext : null,
    };
}

export function izbaZ(raw) {
    if (!isObj(raw) || typeof raw.at !== 'number' || !vRozsahu(raw.t, -40, 80) || !vRozsahu(raw.rh, 0, 100)) return null;
    return {
        at: raw.at,
        id: typeof raw.id === 'string' ? raw.id : '',
        t: raw.t,
        rh: raw.rh,
        bat: vRozsahu(raw.bat, 0, 100) ? raw.bat : null,
        usb: raw.usb === true,
        ...(raw.ble === true ? { ble:  (true) } : {}),
    };
}

export function izbaZBle(stary, m) {
    if (!isObj(m)) return null;
    const novy = izbaZ({ at: m.at, id: m.a, t: m.t, rh: m.rh, bat: m.bat, ble: true });
    if (!novy) return null;
    const ten = stary?.ble && stary.id === novy.id ? stary : null;
    if (ten && novy.at <= ten.at) return null;
    return { ...novy, bat: novy.bat ?? ten?.bat ?? null };
}

export function bodyZ(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((b) => Array.isArray(b) && typeof b[0] === 'number' && vRozsahu(b[1], -40, 80) && vRozsahu(b[2], 0, 100))
        .map((b) =>  ([b[0], b[1], b[2]]))
        .sort((a, b) => a[0] - b[0]);
}

export function izbaStavZ(raw) {
    const i = izbaZ(raw);
    return i && isObj(raw) ? { ...i, body: bodyZ(raw.body) } : null;
}

export function pridajBod(body, m) {
    const od = m.at - IZBA.bodyHod * 3600e3;
    const [pred, posl] = [body.at(-2), body.at(-1)];
    const zvysok = pred && posl && posl[0] - pred[0] < IZBA.bodMin * 60e3 ? body.slice(0, -1) : body;
    return [...zvysok.filter((b) => b[0] >= od && b[0] < m.at), [m.at, m.t, m.rh]];
}

export function dniIzby(dni, body, nowMs, tz) {
    const dnes = localDateKey(new Date(nowMs), tz);
    const ma = new Set(dni.map((x) => x.d));
     const nove = new Map();
    for (const b of body) {
        const at = b[0];
        const d = localDateKey(new Date(at), tz);
        if (d >= dnes || ma.has(d)) continue;
        let h = nove.get(d);
        if (!h) nove.set(d, (h = Array.from({ length: 24 }, () => [])));
        h[Math.floor(localMinutes(new Date(at), tz) / 60)].push(b);
    }
    if (!nove.size) return dni;
    const pridane = [...nove].map(([d, h]) => {
        const pred = body.filter((b) => localDateKey(new Date(b[0]), tz) < d).at(-1);
        return { d, t: hodinyIzby(h, pred, 1, 10), rh: hodinyIzby(h, pred, 2, 1) };
    });
    return [...dni, ...pridane].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-HISTORIA.dni);
}

function hodinyIzby(h, pred, i, na) {
    let posl = pred ? pred[i] : null;
    let ticho = 0;
    return h.map((body) => {
        const x = body.flatMap((b) => b[i] ?? []);
        if (x.length) {
            posl = Math.round((x.reduce((a, b) => a + b, 0) / x.length) * na) / na;
            ticho = 0;
            return posl;
        }
        ticho += 60;
        return ticho <= IZBA.tichoMin ? posl : null;
    });
}

export function dniIzbyZ(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(
        (x) =>
            isObj(x) &&
            typeof x.d === 'string' &&
            Array.isArray(x.t) &&
            x.t.length === 24 &&
            x.t.every(( v) => v === null || typeof v === 'number'),
    );
}

export function pohodlieZ(raw) {
    const P = IZBA.pohodlie;
    if (!isObj(raw)) return { ...P };
    const [tMin, tMax] = IZBA.rozsah.t;
    const [rMin, rMax] = IZBA.rozsah.rh;
    const ok = ( v,  a,  b) => vRozsahu(v, a, b) && Number.isInteger(v);
    const t = ok(raw.tOd, tMin, tMax) && ok(raw.tDo, tMin, tMax) && Number(raw.tOd) < Number(raw.tDo);
    const rh = ok(raw.rhOd, rMin, rMax) && ok(raw.rhDo, rMin, rMax) && Number(raw.rhOd) < Number(raw.rhDo);
    return {
        tOd: t ?  (raw.tOd) : P.tOd,
        tDo: t ?  (raw.tDo) : P.tDo,
        rhOd: rh ?  (raw.rhOd) : P.rhOd,
        rhDo: rh ?  (raw.rhDo) : P.rhDo,
    };
}

export function zmenPohodlie(p, kluc, hodnota) {
    const v = Math.round(hodnota);
    const [a, b] = kluc.startsWith('t') ? IZBA.rozsah.t : IZBA.rozsah.rh;
    if (!Number.isFinite(v) || v < a || v > b) return p;
    const novy = { ...p, [kluc]: v };
    return novy.tOd < novy.tDo && novy.rhOd < novy.rhDo ? novy : p;
}

export const IZBA_TEXTS = {
    nazov: 'Doma',
    meranie: ( cas) => `Meranie ${cas}`,
    ticho: ( cas) => `Neozýva sa od ${cas}`,
    bateria: ( p) => `batéria ${p} %`,
    dnes: ( od,  po) => `dnes ${od} – ${po}`,
    stav: { dobre: 'v pohodlí', sucho: 'suchý vzduch', vlhko: 'vlhko', chladno: 'chladno', teplo: 'teplo' },
    jednotkaT: '°C',
    jednotkaRh: '%',
    teplota: 'Teplota',
    vlhkost: 'Vlhkosť',
    pohodlie: 'pohodlie',
    stopa: 'dnes od 0:00',
    mapa: ( t,  rh,  stav) =>
        `Mapa pohodlia: ${t} °C, vlhkosť ${rh} %, ${stav}`,
    podrobnosti: 'Podrobnosti',
    bateriaL: 'Batéria',
    usb: 'z USB',
    posledne: 'Posledné meranie',
    svetlo: 'Svetlo',
    farba: 'Farba a biela',
    dom: 'Doma: teplota, vlhkosť a svetlo',
    domBezSvetla: 'Doma: teplota a vlhkosť',
};

export const izbaTicho = (i, nowMs) => nowMs - i.at > tichoMinIzby(i) * 60e3;

const tichoMinIzby = (i) => (i.ble ? VONKU.tichoMin : IZBA.tichoMin);

const slabaBateria = (i) => !i.usb && i.bat !== null && i.bat <= 15;

const cas = (ms, tz) => minutesToTimeStr(localMinutes(new Date(ms), tz));

export function stavPohodlia(t, rh, p) {
    if (rh < p.rhOd) return 'sucho';
    if (rh > p.rhDo) return 'vlhko';
    if (t < p.tOd) return 'chladno';
    if (t > p.tDo) return 'teplo';
    return 'dobre';
}

function os(zaklad, hodnoty, krok) {
    const od = Math.min(zaklad[0], ...hodnoty);
    const po = Math.max(zaklad[1], ...hodnoty);
    return [Math.floor(od / krok) * krok, Math.ceil(po / krok) * krok];
}

function delenie(od, po, kroky) {
    const krok = kroky.find((k) => (po - od) / k <= 6) ?? kroky[kroky.length - 1];
    const prvy = Math.ceil(od / krok) * krok;
    return Array.from({ length: Math.floor((po - prvy) / krok) + 1 }, (_, i) => prvy + i * krok);
}

export function izbaPanel(s, p, now, tz, server) {
    const T = IZBA_TEXTS;
    const ticho = izbaTicho(s, now.getTime());
    const dnes = localDateKey(now, tz);
    const body = s.body.filter((b) => localDateKey(new Date(b[0]), tz) === dnes);
    const zDneska = localDateKey(new Date(s.at), tz) === dnes;
    const kedy = kedyTicho(s.at, now, tz);
    const spojenie = ktoMlci(s.at, now.getTime(), tichoMinIzby(s), server) === 'spojenie';
    const teploty = [...body.map((b) => b[1]), s.t];
    const vlhkosti = [...body.map((b) => b[2]), s.rh];
    const [tOd, tDo] = os(IZBA.mapa.t, [...teploty, p.tOd, p.tDo], 1);
    const [rOd, rDo] = os(IZBA.mapa.rh, [...vlhkosti, p.rhOd, p.rhDo], 5);
    const x = ( rh) => Math.round(((rh - rOd) / (rDo - rOd)) * 1000) / 10;
    const y = ( t) => Math.round(((tDo - t) / (tDo - tOd)) * 1000) / 10;
    const stav = stavPohodlia(s.t, s.rh, p);
    const pod = spojenie ? TICHO_TEXTS.spojenie(kedy) : ticho ? T.ticho(kedy) : T.meranie(kedy);
    const bat = slabaBateria(s) ? T.bateria( (s.bat)) : '';
    return {
        nadpis: T.nazov,
        pod: bat ? `${pod} · ${bat}` : pod,
        upozorni: ticho || !!bat,
        ticho,
        t: fmt1(s.t),
        rh: String(s.rh),
        jednotkaT: T.jednotkaT,
        jednotkaRh: T.jednotkaRh,
        dnes: zDneska ? T.dnes(fmt1(Math.min(...teploty)), fmt1(Math.max(...teploty))) : '',
        stav,
        stavText: T.stav[stav],
        mapa: {
            popis: T.mapa(fmt1(s.t), s.rh, T.stav[stav]),
            zona: { x1: x(p.rhOd), x2: x(p.rhDo), y1: y(p.tDo), y2: y(p.tOd) },
            stopa: body.map((b) => [x(b[2]), y(b[1])]),
            bod: { x: x(s.rh), y: y(s.t) },
            osX: delenie(rOd, rDo, [5, 10, 20]).map((v) => ({ x: x(v), text: `${v} %` })),
            osY: delenie(tOd, tDo, [1, 2, 4, 10]).map((v) => ({ y: y(v), text: `${v}°` })),
            legenda: { pohodlie: T.pohodlie, stopa: T.stopa },
        },
        podrobnosti: {
            nadpis: T.podrobnosti,
            riadky: [...(s.usb || s.bat !== null ? [[T.bateriaL, s.usb ? T.usb : `${s.bat} %`]] : []), [T.posledne, kedy]],
        },
    };
}

export function pripojenieIzby(i, now, tz) {
    if (izbaTicho(i, now.getTime())) return { tone: 'stale', text: `neozýva sa od ${kedyTicho(i.at, now, tz)}` };
    const bat = i.usb ? '' : i.bat === null ? '' : ` · batéria ${i.bat} %`;
    return { tone: slabaBateria(i) ? 'wait' : 'ok', text: `meranie ${cas(i.at, tz)}${bat}` };
}

export const IZBA_NAST_TEXTS = {
    intro: 'Teplotu a vlhkosť v izbe ukáže ťuknutie na dom na karte Teraz. Meria jeden teplomer, Bluetooth alebo Wi-Fi.',
    ble: 'Shelly BLU H&T (Bluetooth)',
    bleNote: 'Meria každú minútu. Meranie pošle appke ten istý skript v Shelly ako pri teplomere vonku.',
    paruj:  (['Spáruj teplomer', 'Spárovať teplomer']),
    parujZnova:  (['Spáruj iný teplomer', 'Spárovať iný teplomer']),
    parujem: ( po) =>
         ([
            `Krátko stlač tlačidlo na teplomere v izbe. Čakám do ${po}.`,
            `Krátko stlačte tlačidlo na teplomere v izbe. Čakám do ${po}.`,
        ]),
    bezSkriptu:  ([
        'Žiadne Shelly teraz nepočúva. Najprv vlož skript z okna Teplomer vonku do Shelly blízko teplomera.',
        'Žiadne Shelly teraz nepočúva. Najprv vložte skript z okna Teplomer vonku do Shelly blízko teplomera.',
    ]),
    sparovany: 'Teplomer je spárovaný.',
    parujChyba:  ([
        'Párovanie sa nepodarilo spustiť. Skús to znova o chvíľu.',
        'Párovanie sa nepodarilo spustiť. Skúste to znova o chvíľu.',
    ]),
    bleKroky:  ([
        ['Ťukni na tlačidlo párovania vyššie.', 'Ťuknite na tlačidlo párovania vyššie.'],
        ['Do piatich minút krátko stlač tlačidlo na teplomere v izbe.', 'Do piatich minút krátko stlačte tlačidlo na teplomere v izbe.'],
        [
            'Keď sa neozve, je od Shelly ďaleko. Skript z okna Teplomer vonku vlož aj do Shelly, ktoré je k nemu bližšie, a spáruj ho znova.',
            'Keď sa neozve, je od Shelly ďaleko. Skript z okna Teplomer vonku vložte aj do Shelly, ktoré je k nemu bližšie, a spárujte ho znova.',
        ],
    ]),
    wifi: 'Shelly H&T (Wi-Fi)',
    stav: 'Teplomer',
    nikdy: 'ešte sa nepripojil',
    adresa: 'Adresa pre teplomer',
    tlacidlo:  (['Skopíruj adresu', 'Skopírovať adresu']),
    hotovo: 'Adresa je v schránke.',
    rucne:  ([
        'Schránka nie je dostupná. Skopíruj adresu z poľa.',
        'Schránka nie je dostupná. Skopírujte adresu z poľa.',
    ]),
    kroky:  ([
        [
            'Stlač tlačidlo teplomera, aby sa zobudil. V prehliadači ho otvor cez jeho adresu v domácej sieti a choď do Settings › Outbound WebSocket.',
            'Stlačte tlačidlo teplomera, aby sa zobudil. V prehliadači ho otvorte cez jeho adresu v domácej sieti a choďte do Settings › Outbound WebSocket.',
        ],
        ['Zapni ho, do Server vlož skopírovanú adresu a ulož.', 'Zapnite ho, do Server vložte skopírovanú adresu a uložte.'],
        [
            'Teplomer sa ozve, keď sa nabudúce zobudí. Adresa je len pre túto domácnosť, nikomu ju neposielaj.',
            'Teplomer sa ozve, keď sa nabudúce zobudí. Adresa je len pre túto domácnosť, nikomu ju neposielajte.',
        ],
    ]),
    pohodlie: 'Pohodlie na mape',
    pohodlieNote: 'Zelené pole na mape v okne Doma. Platí pre tento telefón.',
    tOd: 'Teplota od',
    tDo: 'Teplota do',
    rhOd: 'Vlhkosť od',
    rhDo: 'Vlhkosť do',
    menej: ( co) => `${co}: menej`,
    viac: ( co) => `${co}: viac`,
};

const POLIA = [
    { kluc: 'tOd', jednotka: '°C' },
    { kluc: 'tDo', jednotka: '°C' },
    { kluc: 'rhOd', jednotka: '%' },
    { kluc: 'rhDo', jednotka: '%' },
];

function spravaParovania(vonku, stav, now, tz) {
    const T = IZBA_NAST_TEXTS;
    if (stav === 'chyba') return { text: T.parujChyba, chyba: true };
    const i = vonku?.izba;
    if (!vonku || !i) return null;
    if (i.po > now.getTime()) {
        const pocuva = vonku.gw.some((g) => g.bt && now.getTime() - g.vid < VONKU.tichoMin * 60e3);
        return pocuva ? { text: T.parujem(cas(i.po, tz)), chyba: false } : { text: T.bezSkriptu, chyba: true };
    }
    return i.par ? { text: T.sparovany, chyba: false } : null;
}

const meriaBle = (i, now) => !!i?.ble && !izbaTicho(i, now.getTime());

function castBle(s, v) {
    const T = IZBA_NAST_TEXTS;
    const paruje = s.izbaParuje ?? 'nic';
    const sprava = spravaParovania(s.vonku, paruje, s.now, s.site.timezone);
    return {
        nadpis: T.ble,
        note: T.bleNote,
        tlacidlo: v(s.vonku?.izba?.par ? T.parujZnova : T.paruj),
        robim: paruje === 'posiela',
        sprava: sprava && { text: v(sprava.text), chyba: sprava.chyba },
        kroky: T.bleKroky.map(v),
    };
}

export function izbaSekcia(s) {
    const T = IZBA_NAST_TEXTS;
    const v = ( t) => (typeof t === 'string' ? t : t[polite(s.voice) ? 1 : 0]);
    const kopia = s.izbaKopia ?? 'nic';
    const p = s.izbaPohodlie ?? pohodlieZ(null);
    return {
        ble: castBle(s, v),
        wifi: meriaBle(s.izba, s.now) ? null : T.wifi,
        intro: T.intro,
        stavLabel: T.stav,
        stav: s.izba ? pripojenieIzby(s.izba, s.now, s.site.timezone) : { tone: 'wait', text: T.nikdy },
        adresaLabel: T.adresa,
        adresa: s.izbaAdresa ?? '',
        tlacidlo: v(T.tlacidlo),
        sprava: kopia === 'hotovo' ? T.hotovo : kopia === 'rucne' ? v(T.rucne) : '',
        kroky: T.kroky.map(v),
        pohodlie: T.pohodlie,
        pohodlieNote: T.pohodlieNote,
        polia: POLIA.map(({ kluc, jednotka }) => ({
            kluc,
            label: T[kluc],
            text: `${p[kluc]} ${jednotka}`,
            menej: zmenPohodlie(p, kluc, p[kluc] - 1) !== p,
            viac: zmenPohodlie(p, kluc, p[kluc] + 1) !== p,
            menejLabel: T.menej(T[kluc]),
            viacLabel: T.viac(T[kluc]),
        })),
    };
}
