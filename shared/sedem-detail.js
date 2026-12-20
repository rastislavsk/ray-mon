import { autoDna } from './auto-slnko.js';
import { BOJLER_TERMIN, DETAIL_DNA, MINUTES_PER_DAY, POCASIE, PRICE_LEVELS, TARIFF_LIMITS, TYZDEN } from './config.js';
import { dayNameShort, fmt1, minutesToTimeStr, weekDayLong } from './format.js';
import {
    detailGrafPopis,
    detailKedyText,
    detailNabehlo,
    detailOdcitanie,
    detailPodnadpis,
    detailVeta,
    detailVon,
    SKY_WORDS,
    stupne,
    voiceTexts,
} from './messages.js';
import { dayCtx, denCtx, programDraw } from './mozem-jadro.js';
import { bojlerDna, bojlerInyDen, chosen, najlepsiDen, planDnaModel } from './plan-dna.js';
import { nudzoveCasy, vec, volne } from './nudza.js';
import { skyWeather } from './sky.js';
import { localDateKey, sunTimes } from './solar.js';
import { maBojler } from './spotreba-dna.js';
import { bojlerRiadeny } from './teraz-bojler.js';
import { klimaKw, potrebaBojlera, teplotaDna } from './ucenie.js';

const DEN = MINUTES_PER_DAY;
const STEP = TARIFF_LIMITS.stepMin;
const POL = 30;

export const GRAF = { w: 304, hore: 62, vyska: 165, cisloNad: 3, hodinyY: 15, ikonyY: 5, teplotyY: 41, spodok: 18 };

const suma = (a) => a.reduce((x, y) => x + y, 0);
const r1 = (v) => Math.round(v * 10) / 10;
const cislo = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function zrazkyDna(day) {
    const mm = suma(day.hourly.map((h) => (h.precip === 'dazd' ? cislo(h.mm) : 0)));
    return {
        mm: r1(mm),
        snehHod: day.hourly.filter((h) => h.precip === 'sneh').length,
        znamy: day.hourly.some((h) => h.precip !== undefined),
    };
}

export function ikonaDna(day) {
    const z = zrazkyDna(day);
    if (z.snehHod >= DETAIL_DNA.snehHod) return 'sneh';
    if (z.mm >= DETAIL_DNA.dazdIkonaMm) return 'dazd';
    return day.cloudAvgPct === null ? null : skyWeather(day.cloudAvgPct);
}

function trojhodiny(day, slnko) {
    return Array.from({ length: 8 }, (_, i) => {
        const hod = day.hourly.filter((h) => h.hour >= i * 3 && h.hour < i * 3 + 3);
        const oblaky = hod.flatMap((h) => (h.cloud === null ? [] : [h.cloud]));
        const teploty = hod.flatMap((h) => (typeof h.temp === 'number' && Number.isFinite(h.temp) ? [h.temp] : []));
        const stred = (i * 3 + 1.5) * 60;
        const noc = slnko.rise !== null && slnko.set !== null && (stred < slnko.rise || stred > slnko.set);
        let ikona = null;
        if (hod.some((h) => h.precip === 'sneh')) ikona = 'sneh';
        else if (hod.some((h) => h.precip === 'dazd' && cislo(h.mm) >= POCASIE.dazdMm)) ikona = 'dazd';
        else if (oblaky.length) {
            const w = skyWeather(suma(oblaky) / oblaky.length);
            ikona = noc && w !== 'zamracene' ? (w === 'jasno' ? 'noc' : 'noc-polojasno') : w;
        }
        return { ikona, teplota: teploty.length ? Math.round(suma(teploty) / teploty.length) : null };
    });
}

function zdrojVeci(podiel, draha, level) {
    if (podiel >= DETAIL_DNA.slnkoPodiel) return 'slnko';
    if (podiel >= TYZDEN.minPodiel) return 'cast';
    if (draha >= 0.5) return 'draha';
    return level === 'lacna' ? 'lacna' : 'siet';
}

const menoVeci = (id) => vec(id).device.name;

function spotrebiceDnes(input, devices, pasmo) {
    const p = planDnaModel(input, { devices });
     const behy = [];
     const kedy = [];
    for (const b of (p?.behy ?? []).filter((x) => x.id !== 'bojler')) {
        behy.push({ id: b.id, start: b.start });
        const zdroj = zdrojVeci(b.podiel, b.draha, pasmo(b.start));
        kedy.push({
            id: b.id,
            meno: menoVeci(b.id),
            od: b.start,
            do: b.end,
            den: null,
            zdroj,
            stav: b.kind === 'run' ? 'bezi' : 'dobehol',
        });
    }
    for (const r of (p?.rows ?? []).filter((x) => x.id !== 'bojler')) {
        if (r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap') behy.push({ id: r.id, start: r.start });
        kedy.push(kedyPlanu(r, pasmo));
    }
    return { behy, kedy };
}

function kedyPlanu(r, pasmo) {
     const k = { id: r.id, meno: menoVeci(r.id), od: null, do: null, den: null, zdroj: null, stav: 'nie' };
    if (r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap') {
        const koniec = r.start + (vec(r.id).item.runMin ?? 0);
        return { ...k, od: r.start, do: koniec, zdroj: zdrojVeci(r.podiel, r.draha, pasmo(r.start)), stav: 'plan' };
    }
    if (r.kind === 'later')
        return { ...k, od: r.day.start, do: r.end, den: r.day.name, zdroj: zdrojVeci(r.podiel, r.draha, undefined), stav: 'plan' };
    return k;
}

function spotrebiceInyDen(input, ctx, devices, pasmo) {
    const list = chosen(devices);
    const slnko = najlepsiDen(ctx, input.tariff.currency, list);
    const zvysok = list.map(({ item }) => item.id).filter((id) => !slnko.some((r) => r.id === id));
    const casy = [
        ...slnko.map((r) => ({ id: r.id, start: r.start, end: r.end, podiel: r.podiel, draha: r.draha })),
        ...nudzoveCasy(ctx, slnko, zvysok),
    ].filter((c) => c.id !== 'bojler');
    return {
        behy: casy.map((c) => ({ id: c.id, start: c.start ?? DETAIL_DNA.bezCasuMin })),
        kedy: casy.map((c) => ({
            id: c.id,
            meno: menoVeci(c.id),
            od: c.start,
            do: c.end,
            den: null,
            zdroj: c.start === null ? null : zdrojVeci(c.podiel, c.draha, pasmo(c.start)),
            stav:  ('plan'),
        })),
    };
}

function spotrebiceDna(input, ctx, dnes, devices) {
     const pasmo = (m) => ctx.plan[Math.floor((m % DEN) / STEP)]?.level;
    const sp = dnes ? spotrebiceDnes(input, devices, pasmo) : spotrebiceInyDen(input, ctx, devices, pasmo);
    const poradie = ( k) => (k.den === null ? 0 : DEN * 2) + (k.od ?? DEN * 4);
    return { behy: sp.behy, kedy: [...sp.kedy].sort((a, b) => poradie(a) - poradie(b)) };
}

function odberSpotrebicov(behy) {
    const out = new Array(DEN).fill(0);
    for (const b of behy) {
        const { item, device } = vec(b.id);
        programDraw(item, device.powerKw).forEach(({ kw }, m) => (out[(((b.start + m) % DEN) + DEN) % DEN] += kw));
    }
    return out;
}

export function dohrevZoSiete(plan, hreje, kwh, kw, terminMin) {
    const out = new Array(DEN).fill(0);
    const cena = ( s) => s.band.price ?? PRICE_LEVELS.indexOf(s.level) + 1;
    const pred = ( q) => (q * STEP < terminMin ? 0 : 1);
    const stvrte = plan
        .map((_, q) => q)
        .filter((q) => plan[q].level !== 'draha' && !hreje.slice(q * STEP, (q + 1) * STEP).some((x) => x > 0))
        .sort((a, b) => cena(plan[a]) - cena(plan[b]) || pred(a) - pred(b) || b - a);
    let ostava = kwh;
    for (const q of stvrte) {
        if (ostava <= 1e-9) break;
        const e = Math.min(ostava, (kw * STEP) / 60);
        out.fill((e * 60) / STEP, q * STEP, (q + 1) * STEP);
        ostava -= e;
    }
    return out;
}

function bojlerDnaDetail({ input, ctx, day, dnes, devices }, spotrebice) {
    const nic = new Array(DEN).fill(0);
    if (!maBojler(input, devices)) return nic;
    const potreba = potrebaBojlera(input.ucenie, teplotaDna(day)) / 1000;
    const riadeny = !!input.bojler && bojlerRiadeny(input.bojler, input.now);
    const free = volne(ctx, []).map((kw, m) => Math.max(0, kw - spotrebice[m]));
    if (riadeny && dnes) return bojlerDna(ctx, input, free) ?? nic;
    const sim = riadeny ? (bojlerInyDen(input, day.date, free) ?? nic) : nic;
    let spolu = 0;
    const slnko = sim.map((kw) => {
        const x = Math.max(0, Math.min(kw, (potreba - spolu) * 60));
        spolu += x / 60;
        return x;
    });
    const termin = input.bojler?.termin?.min ?? BOJLER_TERMIN.predvolenyMin;
    const siet = dohrevZoSiete(ctx.plan, slnko, Math.max(0, potreba - spolu), vec('bojler').device.powerKw, termin);
    return slnko.map((kw, m) => kw + siet[m]);
}

function domDna(input, dom, d, nowMin) {
    const zDomu = input.domDnes?.d === d ? input.domDnes.h : null;
    if (!zDomu || nowMin === null) return dom;
    return dom.map((kw, h) => (h < Math.floor(nowMin / 60) && Number.isFinite(zDomu[h]) ? zDomu[h] : kw));
}

function denDetail(input, index, dnesCtx, devices) {
    const days = input.forecast.days;
    const day = days[index];
    const dnes = day.date === localDateKey(input.now, input.site.timezone);
    const ctx = dnes ? dnesCtx : denCtx(dnesCtx, input, index);
    const nowMin = dnes ? dnesCtx.nowMin : null;
    const dom = domDna(input, ctx.dom, day.date, nowMin);
    const sp = spotrebiceDna(input, ctx, dnes, devices);
    const spot = odberSpotrebicov(sp.behy);
    const boj = bojlerDnaDetail({ input, ctx, day, dnes, devices }, spot);
    const pol = Array.from({ length: DEN / POL }, () => ({ vyroba: 0, spotreba: 0, slnko: 0, siet: 0, draha: 0 }));
    for (let m = 0; m < DEN; m++) {
        const slot = ctx.plan[Math.floor(m / STEP)];
        const vyroba = Math.max(0, cislo(slot?.kw));
        const spotreba = dom[Math.floor(m / 60)] + spot[m] + boj[m];
        const zo = Math.min(vyroba, spotreba);
        const p = pol[Math.floor(m / POL)];
        p.vyroba += vyroba / POL;
        p.spotreba += spotreba / POL;
        p.slnko += zo / POL;
        if (slot?.level === 'draha') p.draha += (spotreba - zo) / POL;
        else p.siet += (spotreba - zo) / POL;
    }
    const kwh = ( k) => suma(pol.map((p) => p[k])) / 2;
    const klima = suma(klimaKw(input.ucenie, days, day.date));
    const kto = [
        { id: 'klima', kwh: klima },
        { id: 'dom', kwh: suma(dom) - klima },
        { id: 'bojler', kwh: suma(boj) / 60 },
        { id: 'spotrebice', kwh: suma(spot) / 60 },
    ];
    const ktoMinie = kto.filter((k) => k.kwh >= 0.05);
    return {
        day,
        index,
        dnes,
        nowMin,
        plan: ctx.plan,
        pol,
        vyroba: kwh('vyroba'),
        spotreba: { spolu: kwh('spotreba'), slnko: kwh('slnko'), siet: kwh('siet'), draha: kwh('draha') },
        kto: ktoMinie.sort((a, b) => b.kwh - a.kwh),
        kedy: sp.kedy,
        auto: (input.doma ?? devices).includes('auto') ? autoKm(input, index, dnes, ctx.dom) : null,
    };
}

function autoKm(input, index, dnes, dom) {
    const km = dnes ? (input.autoDen?.d === input.forecast.days[index].date ? input.autoDen.km : 0) : autoDna(input, index, dom).km;
    return km > 0 ? km : null;
}

export function sedemDetail(input, devices) {
    const dnesCtx = dayCtx(input);
    const dni = input.forecast.days.map((_, i) => denDetail(input, i, dnesCtx, devices));
    const max = Math.max(
        0.5,
        ...dni.flatMap((d) => d.pol.flatMap((p) => [p.vyroba, p.spotreba])),
        ...input.forecast.days.flatMap((d) => d.hourly.map((h) => cislo(h.clearKw))),
    );
    const krok = DETAIL_DNA.krokyKw.find((k) => Math.ceil(max / k) <= DETAIL_DNA.ciar) ?? DETAIL_DNA.krokyKw[DETAIL_DNA.krokyKw.length - 1];
    return { dni, krok, maxKw: Math.ceil(max / krok) * krok };
}

const slovoIkony = (ikona) => (ikona === 'dazd' ? 'dážď' : ikona === 'sneh' ? 'sneh' : ikona ? SKY_WORDS[ikona] : '');

export function pasDni(sd) {
    return sd.dni.map((d) => {
        const kratko = dayNameShort(d.day.date);
        const ikona = ikonaDna(d.day);
        const { tempMinC, tempMaxC } = d.day;
        const teploty = tempMinC === null || tempMaxC === null ? null : { max: stupne(tempMaxC), min: stupne(tempMinC) };
        return {
            index: d.index,
            kratko,
            ikona,
            teploty,
            label: [teploty ? `${kratko} ${teploty.max} ${teploty.min}` : kratko, weekDayLong(d.day.date, d.index), slovoIkony(ikona)]
                .filter(Boolean)
                .join(', '),
        };
    });
}

export const menaDni = (sd, sel) =>
    sd.dni.map((d) => {
        const kratko = dayNameShort(d.day.date);
        return { index: d.index, kratko, current: d.index === sel, label: `${kratko}, ${weekDayLong(d.day.date, d.index)}` };
    });

export function detailDna(input, sd, index, voice = 'drzy') {
    const T = voiceTexts(voice).SEDEM_TEXTS;
    const d = sd.dni[index];
    const { day } = d;
    const slnko = sunTimes(input.site, day.date);
    const odhad = input.known === 'poloha';
    const s = d.spotreba;
    return {
        title: weekDayLong(day.date, index),
        sub: [podnadpisDna(day), odhad ? T.typical : ''].filter(Boolean).join(' · '),
        odhad,
        velke: d.dnes ? fmt(d.vyroba) : String(Math.round(day.kwhTotal)),
        veta: [nabehloDnes(input, d), detailVeta({ slnko: s.slnko, spolu: s.spolu })].filter(Boolean).join(' '),
        graf: grafModel(sd, d, slnko),
        popis: detailGrafPopis(grafPopis(d)),
        spotreba: {
            spolu: fmt(s.spolu),
            zdroje: [
                { k:  ('slnko'), kwh: s.slnko },
                { k:  ('siet'), kwh: s.siet },
                ...(input.tariff.bands.some((b) => b.level === 'draha') ? [{ k:  ('draha'), kwh: s.draha }] : []),
            ].map((x) => ({ ...x, text: `${fmt(x.kwh)} kWh`, podiel: s.spolu > 0 ? Math.round((x.kwh / s.spolu) * 1000) / 10 : 0 })),
            von: detailVon(Math.max(0, d.vyroba - s.slnko), { dnes: d.dnes }),
            auto: d.auto,
        },
        kto: d.kto.map((k) => ({ ...k, text: fmt(k.kwh), sirka: Math.round((k.kwh / d.kto[0].kwh) * 1000) / 10 })),
        kedy: d.kedy.map((k) => ({ id: k.id, meno: k.meno, text: detailKedyText(k) })),
        pocasie: pocasieDna(T, day, slnko),
    };
}

function podnadpisDna(day) {
    const z = zrazkyDna(day);
    const word = day.cloudAvgPct === null ? null : SKY_WORDS[skyWeather(day.cloudAvgPct)];
    return detailPodnadpis({ word, tmin: day.tempMinC, tmax: day.tempMaxC, mm: z.mm, sneh: z.snehHod >= DETAIL_DNA.snehHod });
}

function nabehloDnes(input, d) {
    const done = d.dnes && input.pv ? input.pv.dailyEnergyKwh : null;
    return done !== null && Number.isFinite(done) ? detailNabehlo(done, d.day.kwhTotal) : '';
}

function pocasieDna(T, day, slnko) {
    const z = zrazkyDna(day);
    const rh = day.hourly.flatMap((h) => (typeof h.rh === 'number' && Number.isFinite(h.rh) ? [h.rh] : []));
    return [
        slnko.rise !== null && slnko.set !== null ? { k: T.detailVychod, v: `${hm(slnko.rise)} – ${hm(slnko.set)}` } : null,
        day.cloudAvgPct === null ? null : { k: T.detailOblacnost, v: `${Math.round(day.cloudAvgPct)} %` },
        rh.length ? { k: T.detailVlhkost, v: `${Math.round(suma(rh) / rh.length)} %` } : null,
        z.znamy ? { k: T.detailZrazky, v: `${fmt(z.mm)} mm${z.snehHod ? ` · ${T.detailSneh}` : ''}` } : null,
        day.clearKwhTotal > 0 ? { k: T.detailJasna, v: `${Math.round(day.clearKwhTotal)} kWh` } : null,
    ].filter((x) => x !== null);
}

const fmt = (v) => fmt1(r1(v));
const hm = minutesToTimeStr;

function grafPopis(d) {
    const naj = d.pol.reduce((a, p, i) => (p.vyroba > d.pol[a].vyroba ? i : a), 0);
    const useky = (ok) => {
         const out = [];
        d.pol.forEach((p, i) => {
            if (!ok(p)) return;
            const last = out[out.length - 1];
            if (last && last.do === i * POL) last.do += POL;
            else out.push({ od: i * POL, do: i * POL + POL });
        });
        return out.map((u) => `${hm(u.od)} – ${hm(u.do)}`);
    };
    return {
        maxKw: d.pol[naj].vyroba,
        maxOd: naj * POL,
        slnko: useky((p) => p.spotreba > 0 && p.slnko >= p.spotreba * 0.95),
        draha: useky((p) => p.draha >= 0.05),
    };
}

function grafModel(sd, d, slnko) {
    const G = GRAF;
    const w = G.w / (DEN / POL);
    const y = ( kw) => r1(G.hore + G.vyska - (Math.min(sd.maxKw, kw) / sd.maxKw) * G.vyska);
    const zaklad = G.hore + G.vyska;
    const stlpce = d.pol.map((p, i) => {
        const x = r1(i * w + 0.5);
        const sirka = r1(w - 1);
         const casti = [];
        const cast = ( tone,  od,  po) => {
            if (po - od > 0.02) casti.push({ tone, y: y(po), h: r1(y(od) - y(po)) });
        };
        cast('slnko', 0, p.slnko);
        cast('siet', p.slnko, p.slnko + p.siet);
        cast('draha', p.slnko + p.siet, p.spotreba);
        cast('navyse', p.spotreba, p.vyroba);
        return { hod: Math.floor(i / 2), x, w: sirka, casti };
    });
    const jasne = d.day.hourly.filter((h) => cislo(h.clearKw) > 0);
    const jasna = jasne.length
        ? `M${r1((jasne[0].hour - 0.5) * 2 * w)} ${zaklad}` +
          jasne.map((h) => `L${r1((h.hour + 0.5) * 2 * w)} ${y(cislo(h.clearKw))}`).join('') +
          `L${r1((jasne[jasne.length - 1].hour + 1.5) * 2 * w)} ${zaklad}`
        : '';
    const ciary = Array.from({ length: Math.round(sd.maxKw / sd.krok) }, (_, i) => (i + 1) * sd.krok).map((kw) => ({
        y: y(kw),
        text: `${kw}${kw === sd.maxKw ? ' kW' : ''}`,
    }));
    return {
        w: G.w,
        h: zaklad + G.spodok,
        zaklad,
        stlpce,
        jasna,
        ciary,
        hodiny: [0, 6, 12, 18, 24].map((h) => ({
            x: r1(h * 2 * w),
            text: String(h),
            kotva: h === 0 ? 'start' : h === 24 ? 'end' : 'middle',
        })),
        teraz: d.nowMin === null ? null : r1((d.nowMin / POL) * w),
        tuk: Array.from({ length: 24 }, (_, h) => ({ hod: h, x: r1(h * 2 * w), w: r1(2 * w) })),
        bloky: trojhodiny(d.day, slnko).map((b, i) => ({
            ...b,
            x: r1((i * 6 + 3) * w),
            ikonaX: r1((i * 6 + 3) * w - 12),
            teplota: b.teplota === null ? null : stupne(b.teplota),
        })),
    };
}

export function odcitanieHodiny(sd, index, hod, voice = 'drzy') {
    const T = voiceTexts(voice).SEDEM_TEXTS;
    const d = sd.dni[index];
    if (hod === null || !d) return { nadpis: '', text: T.detailTukni };
    const [a, b] = [d.pol[hod * 2], d.pol[hod * 2 + 1]];
    const priemer = ( k) => (a[k] + b[k]) / 2;
    return detailOdcitanie({ hod, vyroba: priemer('vyroba'), spotreba: priemer('spotreba'), slnko: priemer('slnko') });
}
