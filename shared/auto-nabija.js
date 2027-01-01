import { AUTO_NABIJA, BOJLER, MINUTES_PER_DAY, POCITADLO } from './config.js';
import { pocitadlo, pocitadloZ, starePocitadlo } from './pocitadlo.js';
import { dayNameShort, fmt1, minutesToTimeStr } from './format.js';
import { male } from './messages-teraz.js';
import { money } from './messages-zaklad.js';
import { kmOf } from './mozem-jadro.js';
import { doStvrte, pasmo, slnkoTeraz, zdrojeBehu, zoSiete } from './slnko-spotrebicov.js';
import { localDateKey, localMinutes } from './solar.js';
import { maDrahu } from './teraz-bojler.js';
import { casti, dniPanela, krivkaVyroby, kwhDna, PANEL_TEXTS, skalaKw, spoluKwh } from './teraz-panel.js';
import { dlhoTicho, kedyTicho, ktoMlci, TICHO_TEXTS } from './ticho.js';
import { isObj } from './valid.js';

const MIN = 60 * 1000;
const DEN = MINUTES_PER_DAY * MIN;
const Q = BOJLER.qMin * MIN;

const ID_ZARIADENIA = /^[A-Za-z0-9-]{1,64}$/;

export const AUTO_ZACIATOK = { id: null, at: 0, w: 0, e: 0, f: [], nad: 0, od: null, e0: 0, pod: null, behy: [] };

const r1 = (x) => Math.round(x * 10) / 10;
const cislo = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function hlasenieAutaZ(raw, at) {
    const w = cislo(raw.w);
    if (typeof raw.id !== 'string' || !ID_ZARIADENIA.test(raw.id) || w === null) return null;
    const fazy = Array.isArray(raw.f) ? raw.f.slice(0, 3).map(cislo) : [];
    const f = fazy.every((x) => x !== null) ? fazy.map((x) => Math.abs( (x))) : [];
    return {
        id: raw.id,
        at,
        w: Math.max(
            Math.abs(w),
            f.reduce((a, x) => a + x, 0),
        ),
        e: pocitadloZ(raw.e),
        f,
    };
}

function behZ(b) {
    if (!isObj(b)) return null;
    const [m, wh, whSiet, kw] = [b.m, b.wh, b.whSiet, b.kw].map(cislo);
    const k = b.k === null ? null : cislo(b.k);
    const q = Array.isArray(b.q) && b.q.every((x) => Array.isArray(x) && x.length === 2 && x.every((y) => cislo(y) !== null)) ? b.q : null;
    if (m === null || wh === null || whSiet === null || kw === null || (b.k !== null && k === null) || !q) return null;
    return { m, k, wh, whSiet, kw, q:  (q) };
}

export function stavAutaZ(raw) {
    if (!isObj(raw) || !Array.isArray(raw.behy)) return AUTO_ZACIATOK;
    const behy =  (raw.behy.map(behZ).filter((b) => b !== null));
    if (typeof raw.id === 'string') return { ...AUTO_ZACIATOK, ...raw, behy };
    const at = cislo(raw.at) ?? 0;
    return { ...AUTO_ZACIATOK, behy: behy.map((b) => (b.k === null ? { ...b, k: Math.max(b.m, at), kw: 0 } : b)) };
}

export const prijmiAuto = (s, h) => !s.id || s.id === h.id || h.at - s.at > AUTO_NABIJA.ozyvaMin * MIN;

function pripocitaj(beh, { od, po, wh, kw, slnkoKw }) {
    const siet = zoSiete(wh, Math.max(0, po - od) / (60 * MIN), slnkoKw);
    const q = doStvrte(beh.q, beh.m, (od + po) / 2, wh, siet);
    return { ...beh, wh: r1(beh.wh + wh), whSiet: r1(beh.whSiet + siet), kw: r1(kw), q };
}

export function krokAuta(s0, h0, slnkoKw) {
    if (h0.at <= s0.at) return { stav: s0, zmena: null };
    const p = pocitadlo(s0.id === null ? null : s0, h0, POCITADLO.autoKw);
    const h = { ...h0, e: p.e };
    const spojite = s0.id !== null && h.at - s0.at <= AUTO_NABIJA.tichoMin * MIN && h.e >= s0.e;
    const s = { ...s0, e: s0.e + p.posun, e0: s0.e0 + p.posun };
    const behy = s.behy.filter((b) => (b.k ?? h.at) >= h.at - AUTO_NABIJA.dni * DEN).slice(-AUTO_NABIJA.maxBehov);
    const posl = behy[behy.length - 1];
    const otvoreny = posl && posl.k === null ? posl : null;
    const zaklad = { id: h.id, at: h.at, w: h.w, e: h.e, f: h.f, ...starePocitadlo(p.eAt, h.at) };
    if (otvoreny && spojite) return vBehu(s, { behy, beh: otvoreny, h, zaklad, slnkoKw });
    const uzavrete = otvoreny ? [...behy.slice(0, -1), { ...otvoreny, k: Math.max(otvoreny.m, s.pod ?? s.at), kw: 0 }] : behy;
    return predBehom(s, { behy: uzavrete, h, zaklad, slnkoKw, spojite });
}

function predBehom(s, { behy, h, zaklad, slnkoKw, spojite }) {
    const nad = h.w >= AUTO_NABIJA.zapW ? (spojite ? s.nad : 0) + 1 : 0;
    const od = nad === 1 ? h.at : nad ? s.od : null;
    const e0 = nad === 1 ? h.e : s.e0;
    if (nad < AUTO_NABIJA.potvrdenie || od === null) return { stav: { ...zaklad, nad, od, e0, pod: null, behy }, zmena: null };
    const beh = pripocitaj(
        { m: od, k: null, wh: 0, whSiet: 0, kw: 0, q: [] },
        { od, po: h.at, wh: Math.max(0, h.e - e0), kw: h.w / 1000, slnkoKw },
    );
    return {
        stav: { ...zaklad, nad: 0, od: null, e0: 0, pod: null, behy: [...behy, beh] },
        zmena: { zacal: true, beh, slnkoKw: slnkoTeraz(beh.kw, slnkoKw) },
    };
}

function vBehu(s, { behy, beh, h, zaklad, slnkoKw }) {
    const dalej = pripocitaj(beh, { od: s.at, po: h.at, wh: h.e - s.e, kw: h.w / 1000, slnkoKw });
    const pod = h.w >= AUTO_NABIJA.vypW ? null : (s.pod ?? h.at);
    const stav = { ...zaklad, nad: 0, od: null, e0: 0, pod };
    if (pod === null || h.at - pod < AUTO_NABIJA.pauzaMin * MIN)
        return { stav: { ...stav, behy: [...behy.slice(0, -1), dalej] }, zmena: null };
    const hotovy = { ...dalej, k: pod, kw: 0 };
    return { stav: { ...stav, pod: null, behy: [...behy.slice(0, -1), hotovy] }, zmena: { zacal: false, beh: hotovy, slnkoKw: 0 } };
}

export function pridajBodAuta(body, at, w) {
    const min = Math.floor(at / MIN);
    const posl = body[body.length - 1];
    const skok = posl && posl[1] >= AUTO_NABIJA.vypW !== w >= AUTO_NABIJA.vypW;
    if (posl && min <= posl[0]) return body;
    if (posl && !skok && min - posl[0] < AUTO_NABIJA.bodKrokMin) return body;
    const od = min - AUTO_NABIJA.bodyDni * MINUTES_PER_DAY;
    return [...body.filter(([m]) => m > od), [min, Math.round(w)]];
}

export function bodyAutaDna(body, now, tz) {
    const dnes = localDateKey(now, tz);
    return body.filter(([m]) => localDateKey(new Date(m * MIN), tz) === dnes).map(([m, w]) => [localMinutes(new Date(m * MIN), tz), w]);
}

export const autoMeria = (s, now) => !!s && s.at > 0 && now - s.at <= AUTO_NABIJA.ozyvaMin * MIN;

export const autoMlci = (s, now) => !!s && s.at > 0 && !autoMeria(s, now);

export const prikonAutaKw = (s, now) => (s && autoMeria(s, now) ? s.w / 1000 : 0);

export function autoTiche(at, tz) {
    const h = Math.floor(localMinutes(new Date(at), tz) / 60);
    return h >= AUTO_NABIJA.nocOd || h < AUTO_NABIJA.nocDo;
}

export function autoInfoZ(raw) {
    if (!isObj(raw) || cislo(raw.at) === null || !Array.isArray(raw.behy)) return null;
    const behy = raw.behy.map(behZ);
    if (!behy.every((b) => b !== null)) return null;
    const f = Array.isArray(raw.f) && raw.f.every((x) => cislo(x) !== null) ?  (raw.f) : [];
    const body = Array.isArray(raw.body)
        ?  (
              raw.body.filter((b) => Array.isArray(b) && b.length === 2 && b.every((x) => cislo(x) !== null))
          )
        : [];
    return { at:  (raw.at), w: cislo(raw.w) ?? 0, f, behy:  (behy), body };
}

export function nabijaSa(info, now) {
    const b = info?.behy[info.behy.length - 1];
    return info && b && b.k === null && autoMeria(info, now) ? b : null;
}

export const kmBehu = (b) => kmOf(b.wh / 1000);

const hm = (at, tz) => minutesToTimeStr(localMinutes(new Date(at), tz));

export const AUTO_NABIJA_TEXTS = {
    nadpis: 'Auto',
    od: ( cas) => `nabíja sa od ${cas}`,
    kw: ( kw) => `${fmt1(kw)} kW`,
    nenabija: 'Nenabíja sa',
    naposledy: ( kedy) => `Nenabíja sa · naposledy ${kedy}`,
    mlci: ( kedy) => `Shelly pri wallboxe sa neozýva od ${kedy}`,
    menoMlci: 'Off-line',
    bezSpojenia: 'Shelly pri wallboxe sa neozýva',
    vTomto: 'v tomto behu',
    poKedy: ( kwh,  kedy) => `${kwh} kWh do ${kedy}, ďalej nevieme.`,
    zoSlnka: ( pct) => `${pct} % zo slnka`,
    dnes: 'dnes',
    vcera: 'včera',
    slnkoDnes: 'Slnko by dnes dalo',
    tyzden: 'Zo slnka za 7 dní',
    usetrene: ( suma) => `ušetrené ≈ ${suma}`,
    oznamZ: 'Oznámiť začiatok',
    oznamK: 'Oznámiť koniec',
    zakazane: 'Oznámenia sú v prehliadači zakázané. Povoľ ich v nastavení stránky.',
    chyba: 'Nepodarilo sa uložiť. Skús to znova.',
    podrobnosti: 'Podrobnosti',
    prikon: 'Príkon teraz',
    fazy: 'Fázy L1 · L2 · L3',
    ozval: 'Shelly sa ozval',
    meria: 'Meria Shelly 3EM na ističi wallboxu.',
    osPopis: 'Os dňa: výroba, príkon auta a nabíjanie',
};

export function autoDlazdicaNabija(b, tz) {
    const T = AUTO_NABIJA_TEXTS;
    return {
        velky: `+${kmBehu(b)}`,
        za: 'km',
        meno: T.nadpis,
        odr: [T.od(hm(b.m, tz)), T.kw(b.kw)],
        mv: [male('start', hm(b.m, tz)), male('kwh', T.kw(b.kw))],
        podiel: b.wh > 0 ? Math.round((100 * (b.wh - Math.min(b.wh, b.whSiet))) / b.wh) : null,
        zapnuty: true,
    };
}

export function autoDlazdicaMlci(info, now, server) {
    const T = AUTO_NABIJA_TEXTS;
    const dlho = dlhoTicho(now - info.at);
    const kto = ktoMlci(info.at, now, AUTO_NABIJA.ozyvaMin, server) === 'spojenie' ? TICHO_TEXTS.bezSpojenia : T.bezSpojenia;
    return { tone: 'chyba', meno: T.menoMlci, mv: [male('ticho', dlho)], odr: [kto, dlho] };
}

const energiaBehu = (b, tariff, tz) => zdrojeBehu(b.m, b.q, tariff, tz);

function kedy(at, now, tz) {
    const T = AUTO_NABIJA_TEXTS;
    const d = localDateKey(new Date(at), tz);
    const dnes = localDateKey(now, tz);
    const vcera = localDateKey(new Date(now.getTime() - DEN), tz);
    return `${d === dnes ? T.dnes : d === vcera ? T.vcera : dayNameShort(d)} ${hm(at, tz)}`;
}

const naOsi = (m) => Math.round((Math.min(MINUTES_PER_DAY, Math.max(0, m)) / MINUTES_PER_DAY) * 10000) / 100;

function useky(behy, { now, tz, tariff }) {
    const polnoc = now.getTime() - localMinutes(now, tz) * MIN - (now.getTime() % MIN);
     const out = [];
    for (const b of behy) {
        const q0 = Math.floor(b.m / Q);
        const koniec = b.k ?? now.getTime();
        b.q.forEach(([wh, siet], i) => {
            const od = Math.max(b.m, (q0 + i) * Q);
            const po = Math.min(koniec, (q0 + i + 1) * Q);
            if (po <= od || wh <= 0) return;
            const delenie = od + (po - od) * (1 - Math.min(1, siet / wh));
            const tonSiet = pasmo(tariff, od, tz)?.level === 'draha' ? 'vt' : 'siet';
            for (const [a, z, tone] of  ([
                [od, delenie, 'slnko'],
                [delenie, po, tonSiet],
            ])) {
                const l = naOsi((a - polnoc) / MIN);
                const w = Math.round((naOsi((z - polnoc) / MIN) - l) * 100) / 100;
                if (w > 0) out.push({ left: l, width: w, tone });
            }
        });
    }
    return out;
}

function podText(teraz, posl, { info, now, tz, server }) {
    const T = AUTO_NABIJA_TEXTS;
    if (teraz) return `${T.od(hm(teraz.m, tz))} · ${T.kw(teraz.kw)}`;
    if (autoMlci(info, now.getTime())) {
        const od = kedyTicho(info.at, now, tz);
        return ktoMlci(info.at, now.getTime(), AUTO_NABIJA.ozyvaMin, server) === 'spojenie' ? TICHO_TEXTS.spojenie(od) : T.mlci(od);
    }
    return posl ? T.naposledy(kedy( (posl.k), now, tz)) : T.nenabija;
}

function behModel(b, e, { teraz, tz, nevieme }) {
    const T = AUTO_NABIJA_TEXTS;
    if (nevieme) return { km: `+${kmBehu(b)}`, veta: T.poKedy(fmt1(b.wh / 1000), nevieme) };
    const kedy = teraz ? T.vTomto : `${hm(b.m, tz)} – ${hm( (b.k), tz)}`;
    const slnko = b.wh > 0 ? T.zoSlnka(Math.round((100 * e.slnko) / b.wh)) : '';
    return {
        km: `+${kmBehu(b)}`,
        veta: [`${fmt1(b.wh / 1000)} kWh ${kedy}`, slnko].filter(Boolean).join(' · '),
    };
}

function dniAuta(behy, { tz, tariff }) {
     const dni = new Map();
    for (const b of behy) {
        const d = localDateKey(new Date(b.m), tz);
        const e = energiaBehu(b, tariff, tz);
        const s = dni.get(d) ?? { slnko: 0, siet: 0, vt: 0 };
        dni.set(d, { slnko: s.slnko + e.slnko, siet: s.siet + e.siet, vt: s.vt + e.vt });
    }
    return [...dni].map(([d, e]) => ({
        d,
        casti: [
            { tone: 'slnko', v: e.slnko },
            { tone: 'siet', v: e.siet },
            { tone: 'vt', v: e.vt },
        ],
    }));
}

function energiaDnes(behy, { now, tz, tariff }) {
    const polnoc = now.getTime() - localMinutes(now, tz) * MIN - (now.getTime() % MIN);
    return behy.reduce(
        (e, b) => {
            const q0 = Math.floor(b.m / Q);
            const dnes = { ...b, q: b.q.map((x, i) => ((q0 + i + 1) * Q > polnoc ? x :  ([0, 0]))) };
            const x = energiaBehu(dnes, tariff, tz);
            return { slnko: e.slnko + x.slnko, siet: e.siet + x.siet, vt: e.vt + x.vt };
        },
        { slnko: 0, siet: 0, vt: 0 },
    );
}

export function krivkaAuta(body, maxKw) {
    if (!(maxKw > 0) || !body.some(([, w]) => w >= AUTO_NABIJA.vypW)) return null;
    const x = ( m) => Math.round((m / 15) * 10) / 10;
    const y = ( w) => Math.round((40 - (Math.min(w / 1000, maxKw) / maxKw) * 36) * 10) / 10;
    return body.map(([m, w], i) => `${i === 0 || m - body[i - 1][0] > 2 * AUTO_NABIJA.bodKrokMin ? 'M' : 'L'}${x(m)} ${y(w)}`).join(' ');
}

function podrobnosti(info, now, tz) {
    const T = AUTO_NABIJA_TEXTS;
    if (!(info.at > 0)) return [];
    const meria = autoMeria(info, now.getTime());
    return [
        ...(meria ? [{ l: T.prikon, v: T.kw(info.w / 1000) }] : []),
        ...(meria && info.f.length === 3 ? [{ l: T.fazy, v: info.f.map((w) => fmt1(w / 1000)).join(' · ') + ' kW' }] : []),
        { l: T.ozval, v: kedy(info.at, now, tz) },
    ];
}

function osAuta(behy, info, { now, tz, tariff, vyroba }) {
    const maxKw = Math.max(0, ...(vyroba ?? []), ...info.body.map(([, w]) => w / 1000));
    const sk = maxKw > 0 ? skalaKw(maxKw) : null;
    return {
        useky: useky(behy, { now, tz, tariff }),
        krivka: krivkaVyroby(vyroba, sk?.hore ?? 0),
        auto: krivkaAuta(info.body, sk?.hore ?? 0),
        skala: sk?.ciary ?? [],
        teraz: naOsi(localMinutes(now, tz)),
        popis: AUTO_NABIJA_TEXTS.osPopis,
    };
}

function behyPanela(info, teraz) {
    const tichy = teraz ? null : (info.behy.find((b) => b.k === null) ?? null);
    return { tichy: tichy?.m ?? null, behy: info.behy.map((b) => (b === tichy ? { ...b, k: Math.max(b.m, info.at), kw: 0 } : b)) };
}

export function autoDetail(info, { now, tz, tariff, slnko, vyroba, server }) {
    const T = AUTO_NABIJA_TEXTS;
    const teraz = nabijaSa(info, now.getTime());
    const { behy, tichy } = behyPanela(info, teraz);
    const posl = behy[behy.length - 1] ?? null;
    const sVt = maDrahu(tariff, localDateKey(now, tz));
    const e = posl ? energiaBehu(posl, tariff, tz) : null;
    const tyzden = behy
        .filter((b) => b.m >= now.getTime() - 7 * DEN)
        .reduce(
            (s, b) => {
                const x = energiaBehu(b, tariff, tz);
                return { kwh: s.kwh + x.slnko / 1000, uspora: s.uspora + x.uspora };
            },
            { kwh: 0, uspora: 0 },
        );
    const pod = podText(teraz, posl, { info, now, tz, server });
    const eDnes = energiaDnes(behy, { now, tz, tariff });
    return {
        nadpis: T.nadpis,
        pod: pod.charAt(0).toUpperCase() + pod.slice(1),
        nabija: !!teraz,
        os: osAuta(behy, info, { now, tz, tariff, vyroba }),
        beh:
            posl && e
                ? behModel(posl, e, {
                      teraz: posl === teraz,
                      tz,
                      nevieme: posl.m === tichy ? kedyTicho(info.at, now, tz) : null,
                  })
                : null,
        energia: casti(eDnes, sVt),
        spolu: spoluKwh(casti(eDnes, sVt)),
        dni: dniPanela(dniAuta(behy, { tz, tariff }), localDateKey(now, tz), kwhDna),
        behyNadpis: PANEL_TEXTS.nabijania,
        behyPocet: String(behy.length),
        behy: [...behy].reverse().map((b) => {
            const x = energiaBehu(b, tariff, tz);
            const c = casti(x, sVt);
            return {
                cas: kedy(b.m, now, tz),
                kwh: kwhDna(b.wh),
                casti: c.map(({ tone, wh }) => ({ tone, wh })),
                sr: c
                    .filter((k) => k.wh > 0)
                    .map((k) => `${k.v} ${k.sr}`)
                    .join(', '),
            };
        }),
        slnkoDnes: slnko ? { l: T.slnkoDnes, v: `${slnko.km ? '~' : ''}${slnko.km} km · ${fmt1(slnko.kwh)} kWh` } : null,
        tyzden: {
            l: T.tyzden,
            v: `~${kmOf(tyzden.kwh)} km` + (tariff && tyzden.uspora > 0 ? ` · ${T.usetrene(money(tyzden.uspora, tariff.currency))}` : ''),
        },
        podrobnostiNadpis: T.podrobnosti,
        podrobnosti: podrobnosti(info, now, tz),
        poznamka: T.meria,
    };
}
