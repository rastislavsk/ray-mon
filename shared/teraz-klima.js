import { KLIMA, MINUTES_PER_DAY } from './config.js';
import { dateParts, dayNameShort, fmt1 } from './format.js';
import { klimaSpojena, klimaUkaz } from './klima.js';
import { male } from './messages-teraz.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { drahaDna, maDrahu } from './teraz-bojler.js';
import { casti, ciarySkaly, krokSkaly, PANEL_TEXTS, rozlozCiary, skala, spoluKwh, uhniPopisky } from './teraz-panel.js';
import { dlhoTicho, kedyTicho, ktoMlci, TICHO_TEXTS, ticheNaKarte } from './ticho.js';
import { vonkuTicho } from './vonku.js';

export const TERAZ_KLIMA_TEXTS = {
    meno: 'Klíma',
    menoRezim: { kurenie: 'Kúrenie', chladenie: 'Chladenie', auto: 'Auto', susenie: 'Sušenie', ventilator: 'Vetranie' },
    menoVypnuta: 'Off',
    menoMlci: 'Off-line',
    ventilatorSr: ( ako) => `ventilátor ${ako}`,
    kw: 'kW',
    dnesKwh: ( kwh) => `dnes ${kwh} kWh`,
    mlci: 'klimatizácia mlčí',
    bezSpojenia: 'skript alebo Wi-Fi',
    rezim: { kurenie: 'kúri', chladenie: 'chladí', auto: 'automaticky', susenie: 'suší', ventilator: 'vetrá' },
    pod: ( rezim,  nast,  kw) => `${rezim} na ${nast} · ${kw} kW`,
    vypnuta: 'vypnutá',
    neozyva: ( od) => `Neozýva sa od ${od}`,
    stare: ( od) => `Údaje sú z ${od}, novšie nemáme.`,
    doma: 'doma',
    vonku: 'vonku',
    nastavene: 'nastavené',
    kwhHodina: 'kWh za hodinu',
    vonkuVeta: ( t) => `Vonku ${t}`,
    vonkuVlhkost: ( t,  rh) => `Vonku ${t} · vlhkosť ${rh} %`,
    vonkuZKlimy: ( t) => `Vonku ${t}, meria klíma`,
    bezi: ( ako) => `Beží ${ako}`,
    vcera: ( kwh) => `včera ${kwh} kWh`,
    rok: 'Tento rok a minulý',
    kurenieRok: ( r) => `kúrenie ${r}`,
    chladenieRok: ( r) => `chladenie ${r}`,
    mesiacPozn: ( mesiac,  teraz,  minuly) =>
        `${mesiac} zatiaľ ${teraz} kWh, celý minulý ${minuly} kWh. Svetlejšie stĺpce sú minulý rok.`,
    podrobnosti: 'Podrobnosti',
    riadky: {
        rezim: 'Režim',
        kompresor: 'Kompresor',
        stoji: 'stojí',
        ventilator: 'Ventilátor',
        lamely: 'Lamely',
        hybu: 'pohybujú sa',
        stoja: 'stoja',
        chyba: 'Chyba',
        ziadna: 'žiadna',
        wifi: 'Wi-Fi adaptéra',
        adapter: 'Firmvér adaptéra',
        udaje: 'Údaje',
        pred: ( ako) => `pred ${ako}`,
    },
    ventilator: ( f) =>
        f === 'A' ? 'automaticky' : f === 'B' ? 'tichý' : /^[3-7]$/.test(f) ? `stupeň ${Number(f) - 2}` : f,
    rezimDlho: { kurenie: 'kúrenie', chladenie: 'chladenie', auto: 'automaticky', susenie: 'sušenie', ventilator: 'ventilátor' },
    mesiace: ['Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún', 'Júl', 'August', 'September', 'Október', 'November', 'December'],
    mesiaceSkratka: ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'],
};

const st = (t) => (t === null ? '–' : `${Number.isInteger(t) ? String(t) : fmt1(t).replace(/,0$/, '')}°`);

const tep = (t) => `${Number.isInteger(t) ? String(t) : fmt1(t).replace(/,0$/, '')} °C`;

const kwh = (wh) => fmt1(wh / 1000);

const hodinyDnes = (k, dnes) => (k.hod && k.hod.d === dnes ? k.hod : null);

function energiaDnes(k, dnes, tariff) {
    const hod = hodinyDnes(k, dnes);
    const jeDraha = drahaDna(tariff, dnes);
    const e = { slnko: 0, siet: 0, vt: 0 };
    hod?.k.forEach((wh, h) => {
        const z = k.zdroje[h] ?? null;
        const slnko = z ? Math.min(wh, z[0]) : 0;
        e.slnko += slnko;
        if (jeDraha(h * 60 + 30)) e.vt += wh - slnko;
        else e.siet += wh - slnko;
    });
    return e;
}

const ventilatorStupen = (f) => (f === 'A' || f === 'B' ? f : f && /^[3-7]$/.test(f) ? String(Number(f) - 2) : null);

const cidlo = (k, t) => (k.pow ? t : null);

function teplotaVonku(k, vonku, nowMs) {
    const ticho = !!vonku?.par && vonkuTicho(vonku, nowMs);
    if (vonku?.par && !ticho) return { t: vonku.t, rh: vonku.rh, ticho };
    return { t: cidlo(k, k.vonkuC), rh: null, ticho };
}

function vonkuVeta({ t, rh, ticho }) {
    const T = TERAZ_KLIMA_TEXTS;
    if (t === null) return '';
    if (rh !== null) return T.vonkuVlhkost(tep(t), rh);
    return ticho ? T.vonkuZKlimy(tep(t)) : T.vonkuVeta(tep(t));
}

function krivkaVonku(k, vonku, now, tz) {
    const zKlimy = bodyTeploty(k.body, 2);
    if (!vonku?.par) return { body: zKlimy, posledna: cidlo(k, zKlimy.at(-1)?.[1] ?? null) };
    const at = new Date(vonku.at);
     const body = vonku.body.map((b) => [b[0], b[1]]);
    if (localDateKey(at, tz) === localDateKey(now, tz)) body.push([localMinutes(at, tz), vonku.t]);
    if (!body.length) return { body: zKlimy, posledna: cidlo(k, zKlimy.at(-1)?.[1] ?? null) };
    return { body, posledna: vonkuTicho(vonku, now.getTime()) ? null : vonku.t };
}

const pasikDna = (e, spolu) => ({
    podiel: spolu > 0 ? Math.round((100 * e.slnko) / spolu) : null,
    draha: spolu > 0 ? Math.round((100 * e.vt) / spolu) : 0,
});

const dlazdicaMlci = (dlho, kto) => ({
    tone: 'chyba',
    riadi: 'mlci',
    zn:  ('ticho'),
    velky: dlho,
    meno: TERAZ_KLIMA_TEXTS.menoMlci,
    odr: kto === 'spojenie' ? [TICHO_TEXTS.bezSpojenia] : [TERAZ_KLIMA_TEXTS.mlci, TERAZ_KLIMA_TEXTS.bezSpojenia],
    mv: [],
});

export function klimaDlazdica(k, now, tz, tariff, { vonku, server } = {}) {
    const T = TERAZ_KLIMA_TEXTS;
    const dnes = localDateKey(now, tz);
    const e = energiaDnes(k, dnes, tariff);
    const spolu = e.slnko + e.siet + e.vt;
    const pasik = pasikDna(e, spolu);
    const dnesKwh = T.dnesKwh(kwh(spolu));
    const mlci = ktoMlci(k.at, now.getTime(), KLIMA.tichoMin, server);
    if (mlci) return { ...dlazdicaMlci(dlhoTicho(now.getTime() - k.at), mlci), ...pasik };
    const bezi = k.pow && (k.hz ?? 0) > 0;
    const vent = k.pow ? ventilatorStupen(k.ventilator) : null;
    const tv = teplotaVonku(k, vonku, now.getTime()).t;
    return {
        tone: 'tiche',
        riadi: bezi ? 'bezi' : 'vyp',
        velky: fmt1((k.w ?? 0) / 1000),
        za: T.kw,
        meno: k.pow ? T.menoRezim[k.rezim] : T.menoVypnuta,
        odr: [`${st(tv)} / ${st(k.stempC)}`, dnesKwh, ...(vent && k.ventilator ? [T.ventilatorSr(T.ventilator(k.ventilator))] : [])],
        vent,
        mv: [male('vonku', st(tv)), male('doma', st(k.stempC))],
        ...pasik,
    };
}

const W = 288;
const H = 96;
const MEDZERA_MIN = 20;

function krivka(b, x, y) {
     const useky = [];
    b.forEach((p, i) => {
        if (i === 0 || p[0] - b[i - 1][0] > MEDZERA_MIN) useky.push([p]);
        else useky[useky.length - 1].push(p);
    });
    const d = useky.map((u) => u.map(([m, t], i) => `${i ? 'L' : 'M'}${x(m)} ${y(t)}`).join('')).join('');
    return { d, posledna: b.length ? b[b.length - 1][1] : null };
}

const pct = (a, b) => Math.round((a / b) * 10000) / 100;

const bodyTeploty = (body, i) =>  (body.filter((b) => b[i] !== null).map((b) => [b[0], b[i]]));

function rozsah(hodnoty) {
    if (!hodnoty.length) return { dole: 0, hore: 30 };
    return { dole: Math.floor((Math.min(...hodnoty) - 2) / 5) * 5, hore: Math.ceil((Math.max(...hodnoty) + 2) / 5) * 5 };
}

function popiskyKriviek(krivky, y, ciary) {
    const T = TERAZ_KLIMA_TEXTS;
    const p = krivky.flatMap((x) =>
        x.t === null ? [] : [{ id: x.id, y: pct(y(x.t), H), text: `${x.id === 'doma' ? T.doma : T.vonku} ${st(x.t)}` }],
    );
    return uhniPopisky(p, ciary, H);
}

function stlpceHodin(hod) {
    const k = hod?.k ?? Array.from({ length: 24 }, () => 0);
    const c = hod?.c ?? k.map(() => 0);
    const sk = skala(Math.max(2, ...k.map((wh) => wh / 1000)), 'kWh', { lenHore: true });
    const max = sk.hore * 1000;
    return { stlpce: k.map((wh, h) => ({ k: pct(wh - c[h], max), c: pct(c[h], max) })), skala: sk.ciary };
}

const sirkaPopisku = (text) => text.length * 6.5;

function grafDna(k, dnes, terazMin, zv) {
    const T = TERAZ_KLIMA_TEXTS;
    const hod = hodinyDnes(k, dnes);
    const doma = bodyTeploty(k.body, 1);
    const vonku = zv.body;
    if (!doma.length && !vonku.length && !hod) return null;
    const nast = k.stempC === null ? [] : [k.stempC];
    const { dole, hore } = rozsah([...doma, ...vonku].map((b) => b[1]).concat(nast));
    const x = ( m) => Math.round((m / MINUTES_PER_DAY) * W * 10) / 10;
    const y = ( t) => Math.round(((hore - t) / (hore - dole)) * H * 10) / 10;
    const kd = krivka(doma, x, y);
    const kv = krivka(vonku, x, y);
    const nula = dole < 0 && hore > 0 ? pct(y(0), H) : null;
    const r = rozlozCiary({
        hPx: H,
        skala: ciarySkaly({ dole, hore, krok: krokSkaly(hore - dole), jed: '°C' }),
        ciary: nast.map((t) => ({ y: pct(y(t), H), text: `${T.nastavene} ${st(t)}` })),
        krivka: (c) => {
            const doMin = (sirkaPopisku(c.text) / W) * MINUTES_PER_DAY;
            return [...doma, ...vonku].filter(([m]) => m <= doMin).map(([, t]) => pct(y(t), H));
        },
    });
    const nastavena = r.ciary[0] ?? null;
    const popisky = popiskyKriviek(
        [
            { id: 'doma', t: cidlo(k, kd.posledna) },
            { id: 'vonku', t: zv.posledna },
        ],
        y,
        [...r.skala.map((c) => c.y), ...(nastavena ? [nastavena.y] : []), ...(nula === null ? [] : [nula])],
    );
    const hodiny = stlpceHodin(hod);
    return {
        w: W,
        h: H,
        doma: kd.d,
        vonku: kv.d,
        nastavena,
        nula,
        skala: r.skala,
        popisky,
        stlpce: hodiny.stlpce,
        skalaHodin: hodiny.skala,
        teraz: pct(terazMin, MINUTES_PER_DAY),
        popis: popisky.map((p) => p.text).join(', '),
    };
}
function dni14(k, dnes) {
    if (!k.dni || k.dni.d !== dnes) return null;
    const dni = k.dni.k.map((wh, i) => ({ d: addDays(dnes, -i), wh })).reverse();
    const sk = skala(Math.max(1, ...dni.map((x) => x.wh)) / 1000, 'kWh');
    const max = sk.hore * 1000;
    const top = dni.slice(0, -1).reduce((a, b) => (b.wh > a.wh ? b : a), dni[0]);
    const { day, month, dow } = dateParts(top.d);
    return {
        stlpce: dni.map((x, i) => ({ h: pct(x.wh, max), dnes: i === dni.length - 1 })),
        popisky: dni.map((x, i) => (i % 2 === 1 ? dayNameShort(x.d) : '')),
        skala: sk.ciary,
        najviac: top.wh > 0 ? PANEL_TEXTS.najviac(`${PANEL_TEXTS.vDen[dow]} ${day}. ${month}.`, `${kwh(top.wh)} kWh`) : '',
    };
}

function rokModel(k, dnes) {
    const r = k.rok;
    if (!r || r.r !== Number(dnes.slice(0, 4))) return null;
    const T = TERAZ_KLIMA_TEXTS;
    const mesiac = Number(dnes.slice(5, 7)) - 1;
    const sk = skala(Math.max(1, ...r.k, ...r.kMin) / 1000, 'kWh');
    const max = sk.hore * 1000;
    const stlpec = ( wh,  c) => ({ k: pct(wh - c, max), c: pct(c, max) });
    const tento = r.k.slice(0, mesiac + 1);
    const chladenie = r.c.slice(0, mesiac + 1).reduce((a, b) => a + b, 0);
    const kurenie = tento.reduce((a, b) => a + b, 0) - chladenie;
    return {
        mesiace: r.k.map((wh, i) => ({
            m: T.mesiaceSkratka[i],
            minuly: stlpec(r.kMin[i], r.cMin[i]),
            tento: i <= mesiac ? stlpec(wh, r.c[i]) : null,
        })),
        skala: sk.ciary,
        sucty: [
            { tone: 'kurenie', v: `${Math.round(kurenie / 1000).toLocaleString('sk-SK')} kWh`, l: T.kurenieRok(r.r) },
            { tone: 'chladenie', v: `${Math.round(chladenie / 1000).toLocaleString('sk-SK')} kWh`, l: T.chladenieRok(r.r) },
        ],
        pozn: T.mesiacPozn(T.mesiace[mesiac], String(Math.round(r.k[mesiac] / 1000)), String(Math.round(r.kMin[mesiac] / 1000))),
    };
}

function podText(k, now, tz, server) {
    const T = TERAZ_KLIMA_TEXTS;
    const kto = ktoMlci(k.at, now.getTime(), KLIMA.tichoMin, server);
    if (kto) return (kto === 'spojenie' ? TICHO_TEXTS.spojenie : T.neozyva)(kedyTicho(k.at, now, tz));
    if (!k.pow) return T.vypnuta;
    const r = T.rezim[k.rezim];
    return T.pod(r.charAt(0).toUpperCase() + r.slice(1), k.stempC === null ? '–' : `${fmt1(k.stempC)} °C`, fmt1((k.w ?? 0) / 1000));
}

function podrobnosti(k, now) {
    const T = TERAZ_KLIMA_TEXTS;
    const R = T.riadky;
     const riadky = [
        [R.rezim, k.pow ? T.rezimDlho[k.rezim] : T.vypnuta],
        [R.kompresor, k.hz ? `${k.hz} Hz` : R.stoji],
    ];
    if (k.ventilator) riadky.push([R.ventilator, T.ventilator(k.ventilator)]);
    if (k.lamely !== null) riadky.push([R.lamely, k.lamely ? R.hybu : R.stoja]);
    if (k.chyba !== null) riadky.push([R.chyba, k.chyba === 0 ? R.ziadna : String(k.chyba)]);
    if (k.wifi !== null) riadky.push([R.wifi, `${k.wifi} dBm`.replace('-', '−')]);
    if (k.fw) riadky.push([R.adapter, k.fw]);
    riadky.push([R.udaje, R.pred(dlhoTicho(now.getTime() - k.at))]);
    return riadky;
}

export function klimaDetail(k, now, tz, tariff, { vonku, server } = {}) {
    const T = TERAZ_KLIMA_TEXTS;
    const dnes = localDateKey(now, tz);
    const mlci = !klimaSpojena(k, now.getTime());
    const zDneska = localDateKey(new Date(k.at), tz) === dnes;
    const beh =
        k.behMin === null || !zDneska
            ? ''
            : T.bezi(k.behMin >= 60 ? `${Math.floor(k.behMin / 60)} h ${k.behMin % 60} min` : `${k.behMin} min`);
    const e = energiaDnes(k, dnes, tariff);
    const vcera = k.vcera === null || !zDneska ? '' : T.vcera(kwh(k.vcera));
    return {
        nadpis: T.meno,
        pod: podText(k, now, tz, server),
        velke: cidlo(k, k.domaC) === null ? '' : tep( (k.domaC)),
        veta: mlci ? T.stare(kedyTicho(k.at, now, tz)) : vonkuVeta(teplotaVonku(k, vonku, now.getTime())),
        graf: grafDna(k, dnes, localMinutes(now, tz), krivkaVonku(k, vonku, now, tz)),
        energia: casti(e, maDrahu(tariff, dnes)),
        spolu: spoluKwh(casti(e, maDrahu(tariff, dnes))),
        beh: beh ? [beh, vcera].filter(Boolean).join(' · ') : vcera.charAt(0).toUpperCase() + vcera.slice(1),
        dni: dni14(k, dnes),
        rok: rokModel(k, dnes),
        podrobnosti: podrobnosti(k, now),
    };
}

export const klimaNaKarte = (k, now, doma) => klimaUkaz(k, now) || (!!k && ticheNaKarte(k.at, now, doma.includes('klima')));
