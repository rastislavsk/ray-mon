import { autoDlazdicaMlci, autoDlazdicaNabija, autoMlci, nabijaSa } from './auto-nabija.js';
import { autoDna } from './auto-slnko.js';
import { daSaZapisat, navrhBehu, zoZvysku } from './bezi.js';
import { interpolate } from './chart-model.js';
import { installedKw, MINUTES_PER_DAY, MOZEM_ITEMS, PLAN_DNA, TARIFF_LIMITS, ZASUVKA } from './config.js';
import { dayPlan } from './day-plan.js';
import { heroModel } from './hero-model.js';
import {
    terazAutoText,
    terazBehDlhsiText,
    terazBehText,
    terazBehVecText,
    terazDalsiText,
    terazDlazdicaText,
    terazHotoveText,
    terazKonciText,
    terazNoteText,
    terazOpakText,
    terazPotomText,
    terazRiadokText,
    terazTodayText,
    terazTypicalText,
    terazVecText,
    terazWindowText,
    voiceTexts,
} from './messages-core.js';
import { TERAZ_BEZI, terazBehTichoText, terazTichoVecText } from './messages-teraz.js';
import { dayCtx, planWindows } from './mozem-jadro.js';
import { mozemModel } from './mozem.js';
import { offlineLead, pvStatus } from './mozem-sky.js';
import { pocasie } from './pocasie.js';
import { pristupModel } from './pristup.js';
import { radarPriDome } from './radar.js';
import { addDays, localDateKey, localMinutes, localToUtc } from './solar.js';
import { maDrahu } from './teraz-bojler.js';
import { casti, dniPanela, PANEL_TEXTS, spoluKwh } from './teraz-panel.js';
import { tokDnaModel } from './teraz-scena.js';
import { spotrebaDna } from './spotreba-dna.js';
import { dlhoTicho, kedyTicho, ktoMlci, TICHO_TEXTS, ticheNaKarte } from './ticho.js';
import { dalsieSlnko, denInyModel, dniTyzdna, hrebenModel, nudzaRiadok } from './tyzden.js';
import { nudzoveCasy, vec } from './nudza.js';
import { domSKlimou } from './ucenie.js';
import { zdrojeBehu } from './slnko-spotrebicov.js';
import { koniecNevedno, meria } from './zasuvka.js';

export function terazModel(input, { online = true, voice = 'drzy', devices, den = 0 } = {}) {
    const estimate = input.known === 'poloha';
    if (input.known === 'nic') return { ...empty('ask', estimate), ask: true };
    if (!input.forecast) {
        if (input.loading) return empty('loading', estimate);
        return { ...empty('offline', estimate), num: '–', sub: offlineLead(input, online, voice), retry: true };
    }
    const now = heroModel({ ...input, previewMinutes: null }, voice);
    const note = estimate ? null : noteOf(input, now, voice);
    const m = mozemModel(input, { voice, devices });
    const { rows, behy: planBehy, bojler } = m.plan ?? { rows: [], behy: [], bojler: null };
    const behy = sTichom(sMeranim(planBehy, input), input);
    const os = denOs({ from: 0, to: MINUTES_PER_DAY }, localMinutes(input.now, input.site.timezone));
    const teraz = { nowMin: now.minutes, behy };
    return {
        ...empty('ok', estimate),
        ...headOf(input, now, { estimate, voice }),
        note,
        guess: estimate,
        ...(m.plan ? tyzdenOf(input, rows, teraz, { span: os.span, devices: devices ?? PLAN_DNA.devices, den, voice }) : {}),
        os,
        pocasie: pocasieOf(input, now),
        bojler,
    };
}

function tyzdenOf(input, rows, teraz, { span, devices, den, voice }) {
    const dni = dniTyzdna(input, devices);
    const hreben = hrebenModel(dni);
    const zvoleny = hreben && dni[den] ? den : 0;
    const dnes = dnesOf(input, rows, { ...teraz, tyzden: dni }, span, voice);
    const iny = hreben && zvoleny > 0 ? denInyModel(dni[zvoleny], devices, voice) : null;
    return {
        co: {
            ...dnes.co,
            den: iny ? tokDna(input, dni[zvoleny].day, devices) : null,
            riadky: iny ? iny.riadky : dnes.co.riadky,
            auto: devices.includes('auto') ? autoDlazdica(input, iny ? zvoleny : 0) : null,
        },
        veci: iny ? iny.veci : dnes.veci,
        hreben: hreben && { ...hreben, zvoleny },
    };
}

function tokDna(input, day, devices) {
    return tokDnaModel(day.kwhTotal, spotrebaDna(input, day, devices).spolu);
}

function autoDlazdica(input, index) {
    const detail = index === 0 && !!input.autoNabija;
    const beh = index === 0 ? nabijaSa(input.autoNabija, input.now.getTime()) : null;
    if (beh) return { ...autoDlazdicaNabija(beh, input.site.timezone), detail };
    const a = autoSlnkoDna(input, index);
    if (!a) return null;
    const t = { ...terazAutoText(a), podiel: a.kwh > 0 ? 100 : null, detail };
    if (index > 0 || !input.autoNabija || !autoMlci(input.autoNabija, input.now.getTime())) return t;
    const m = autoDlazdicaMlci(input.autoNabija, input.now.getTime(), input.server);
    return { ...t, ...m, odr: [...m.odr, ...t.odr] };
}

function autoSlnkoDna(input, index) {
    const den = input.forecast?.days[index];
    if (index > 0)
        return input.forecast && den
            ? autoDna({ ...input, forecast: input.forecast }, index, domSKlimou(input.ucenie, input.forecast.days, den.date))
            : null;
    return input.autoDen?.d === localDateKey(input.now, input.site.timezone) ? input.autoDen : null;
}

const nudzovy = (r) => r.kind === 'later' || r.kind === 'none' || (r.kind === 'cheap' && !vec(r.id).device.cheapGrid);

function dnesOf(input, vsetky, teraz, span, voice) {
    const slnko =  (vsetky.filter((r) => r.kind === 'sun'));
    const siet = vsetky.filter((r) => r.kind === 'siet');
    const cakaju = vsetky.filter(nudzovy);
    const rows = vsetky.filter((r) => dnesny(r) && !nudzovy(r));
    const bezia = (teraz.behy ?? []).filter((b) => b.kind === 'run');
    const nudza = nudzoveCasy(
        dayCtx(input),
        [...bezia, ...slnko, ...siet],
        cakaju.map((r) => r.id),
    ).map((n) => {
        const r =  (cakaju.find((x) => x.id === n.id));
        return nudzaRiadok(n, { name: r.name, span, den: '', potom: r.kind === 'later' ? r.day.name : null }, voice);
    });
     const potom = {};
    for (const r of teraz.tyzden.length > 1 ? slnko : []) {
        const dalsi = dalsieSlnko(teraz.tyzden, r.id);
        if (dalsi?.index !== 1) potom[r.id] = terazPotomText(dalsi);
    }
    const hotove = ( id) =>
        terazHotoveText(
            id,
            (teraz.behy ?? []).filter((b) => b.id === id && b.kind === 'done'),
        );
    const d = localDateKey(input.now, input.site.timezone);
    const navrh = ( id) => (input.vecNavrh?.id === id ? input.vecNavrh.min : null);
    const cas = ( id) => nastavenieCasu(input.bezi ?? [], id, d, teraz.nowMin, navrh(id));
    const zasuvka = ( id) => (meria(input.zasuvky, id, input.now.getTime()) ? (input.zasuvky?.[id] ?? null) : null);
    const meraZapis = (id) => {
        const z = zasuvka(id);
        return z ? { stav: 'meria', hotove: hotove(id), cas: null, w: z.w } : null;
    };
    const dnesBehy = dnesBehyOf(input, teraz, span);
    const moze = ( v) =>
        daSaZapisat(v.id)
            ? {
                  ...v,
                  ...dnesBehy(v.id),
                  zapis: meraZapis(v.id) ?? {
                      stav:  ('moze'),
                      hotove: hotove(v.id),
                      cas: navrh(v.id) === null ? null : cas(v.id),
                  },
              }
            : v;
    return {
        co: coZapnutModel(rows, { ...teraz, nudza: nudza.map((n) => n.riadok), potom }, voice),
        veci: [
            ...rows.map((r) => moze(vecDetail(r, teraz.nowMin, span))),
            ...nudza.map((n) => moze(n.detail)),
            ...bezia.map((b) => {
                const z = meraZapis(b.id);
                const zapis = z ?? { stav:  ('bezi'), hotove: hotove(b.id), cas: cas(b.id) };
                const d = { ...behDetail(b, span, zapis, teraz.nowMin), ...dnesBehy(b.id) };
                if (b.ticho) return { ...d, ...tichyDetail(b, b.ticho, input) };
                return z ? { ...d, why: typeof b.dlhsiW === 'number' ? TERAZ_BEZI.zasuvka.whyDlhsi : TERAZ_BEZI.zasuvka.why } : d;
            }),
        ],
    };
}

function tichyDetail(b, t, input) {
    const od = kedyTicho(t.od, input.now, input.site.timezone);
    return t.kto === 'spojenie' ? { kedy: TICHO_TEXTS.spojenie(od) } : terazTichoVecText(b, od);
}

function behDetail(b, span, zapis, nowMin) {
    const dlhsi = typeof b.dlhsiW === 'number';
    const end = dlhsi ? Math.max(b.start + 1, nowMin) : b.end;
    const slot =
        end <= span.from || b.start >= span.to
            ? null
            : {
                  left: spanPct(span, b.start),
                  width: Math.round((spanPct(span, end) - spanPct(span, b.start)) * 10) / 10,
                  tone:  ('bezi'),
                  dnes: true,
              };
    return { id: b.id, name: b.name, tone: 'bezi', den: '', ...terazBehVecText(b, b.name, zoZvysku(b.id), dlhsi), slot, zapis };
}

function dnesBehyOf(input, teraz, span) {
    const dnes = localDateKey(input.now, input.site.timezone);
    const sVt = maDrahu(input.tariff, dnes);
    return ( id) => {
        const behy = (teraz.behy ?? []).filter((b) => b.id === id);
        const zasuvka = meria(input.zasuvky, id, input.now.getTime()) ? (input.zasuvky?.[id] ?? null) : null;
        const runKwh = MOZEM_ITEMS.find((x) => x.id === id)?.runKwh ?? 0;
        return {
            ...behyVeci(behy, { span, nowMin: teraz.nowMin, runKwh, sVt, zasuvka }),
            dni: dniVeci(input.behyDni?.[id] ?? null, behy.length, dnes),
        };
    };
}

function dniVeci(pocty, dnesN, dnes) {
    if (!pocty) return null;
    const dni = pocty.map((n, i) => ({
        d: addDays(dnes, i - pocty.length + 1),
        casti: [{ tone: 'beh', v: i === pocty.length - 1 ? dnesN : n }],
    }));
    return dniPanela(dni, dnes, (n) => `${n}×`, { jed: '×', delitel: 1, minKrok: 1 });
}

function sMeranim(behy, input) {
    const now = input.now.getTime();
    return behy.map((b) => {
        const z = meria(input.zasuvky, b.id, now) ? (input.zasuvky?.[b.id] ?? null) : null;
        const d = b.kind === 'run' && koniecNevedno(z, b.end, input.site.timezone) ? { ...b, dlhsiW: z?.w ?? 0 } : b;
        const x = zmeraneStvrte(b, z);
        if (!x) return d;
        const e = zdrojeBehu(x.od, x.q, input.tariff, input.site.timezone);
        const wh = e.slnko + e.siet + e.vt;
        if (wh <= 0) return d;
        return { ...d, podiel: e.slnko / wh, draha: e.vt / wh, zdroje: { slnko: e.slnko, siet: e.siet, vt: e.vt } };
    });
}

function sTichom(behy, input) {
    const now = input.now.getTime();
    return behy.map((b) => {
        const z = input.zasuvky?.[b.id];
        const kto = b.kind === 'run' && z?.bezi ? ktoMlci(z.at, now, ZASUVKA.ozyvaMin, input.server) : null;
        return z && kto ? { ...b, ticho: { od: z.at, dlho: dlhoTicho(now - z.at), kto } } : b;
    });
}

export const ticheSpotrebice = (zasuvky, now, server) =>
    Object.entries(zasuvky ?? {}).flatMap(([id, z]) =>
        ktoMlci(z.at, now, ZASUVKA.ozyvaMin, server) === 'zariadenie' && ticheNaKarte(z.at, now, true) ? [id] : [],
    );

function zmeraneStvrte(b, z) {
    const x = !z ? null : b.kind === 'run' ? (z.bezi ? z : null) : (z.dnes?.find((d) => d.m === b.start) ?? null);
    return x?.q && typeof x.od === 'number' ? { od: x.od, q: x.q } : null;
}

function zmeraneWh(b, z) {
    if (!z) return null;
    if (b.kind === 'run') return z.bezi && typeof z.wh === 'number' ? z.wh : null;
    return z.dnes?.find((x) => x.m === b.start)?.wh ?? null;
}

function behyVeci(behy, { span, nowMin, runKwh, sVt, zasuvka = null }) {
    const useky = behy.flatMap((b) => {
        const po = b.kind === 'run' ? Math.min(b.end, Math.max(b.start, nowMin)) : b.end;
        if (po <= b.start) return [];
        const tone = b.podiel >= 0.5 ? 'slnko' : b.draha >= 0.5 ? 'vt' : 'siet';
        return [{ left: spanPct(span, b.start), width: Math.round((spanPct(span, po) - spanPct(span, b.start)) * 10) / 10, tone }];
    });
    if (!behy.length) return { useky, energia: null };
    const zmerane = behy.map((b) => zmeraneWh(b, zasuvka));
    const e = behy.reduce(
        (sum, b, i) => {
            const cast = b.kind === 'run' ? Math.min(1, Math.max(0, (nowMin - b.start) / Math.max(1, b.end - b.start))) : 1;
            const z = zmerane[i] !== null ? b.zdroje : undefined;
            if (z) return { slnko: sum.slnko + z.slnko, siet: sum.siet + z.siet, vt: sum.vt + z.vt };
            const wh = zmerane[i] ?? runKwh * 1000 * cast;
            const slnko = wh * b.podiel;
            const vt = Math.min(wh - slnko, wh * b.draha);
            return { slnko: sum.slnko + slnko, siet: sum.siet + wh - slnko - vt, vt: sum.vt + vt };
        },
        { slnko: 0, siet: 0, vt: 0 },
    );
    const c = casti(e, sVt);
    const vsetko = zmerane.every((x) => x !== null);
    return {
        useky,
        energia: vsetko
            ? { casti: c, spolu: spoluKwh(c), suhrn: PANEL_TEXTS.zmerane(behy.length) }
            : { casti: c, spolu: `≈ ${spoluKwh(c)}`, suhrn: PANEL_TEXTS.odhad(behy.length) },
    };
}

const hodnotaCasu = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

function nastavenieCasu(list, id, d, nowMin, min) {
    const b = navrhBehu(list, id, d, nowMin, min);
    const zost = b.k - nowMin;
    const z = zoZvysku(id);
    return {
        zvysok: z ? { h: Math.floor(zost / 60), m: zost % 60 } : null,
        od: z ? null : hodnotaCasu(b.m),
        max: hodnotaCasu(nowMin),
        konci: terazKonciText(b.k, nowMin),
    };
}

export function pocasieTeraz(input, pole) {
    if (input.known === 'nic' || !input.forecast) return null;
    return pocasieOf(input, heroModel(input), pole);
}

function pocasieOf(input, hero, pole) {
    const hour = Math.floor(hero.minutes / 60);
    const point = input.forecast?.hourlyToday.find((h) => h.hour === hour);
    const zrazkyPoint =
        hour < 23 ? input.forecast?.hourlyToday.find((h) => h.hour === hour + 1) : input.forecast?.hourlyTomorrow.find((h) => h.hour === 0);
    const today = todayOf(input);
    const merane =
        today && (hero.source === 'live' || hero.source === 'measured')
            ? { kw: hero.power, clearKw: interpolate(today.hourly, hero.minutes / 60, 'clearKw'), installedKw: installedKw(input.plant) }
            : null;
    const tz = input.site.timezone;
    const chvila = hero.preview ? localToUtc(localDateKey(input.now, tz), hero.minutes, tz) : input.now;
    const radar = hero.preview ? null : radarPriDome(input.radarTeraz, input.site, input.now.getTime());
    const temp = today?.hourly.find((h) => h.hour === hour)?.temp;
    return pocasie({ point, zrazkyPoint, noc: hero.isNight, chvila, site: input.site, merane, radar, temp, pole });
}

function headOf(input, now, { estimate, voice }) {
    const title = voiceTexts(voice).TERAZ_TEXTS.title;
    const vykon = { vykon: now.power, odhadVykonu: estimate || now.source === 'forecast' };
    if (estimate) {
        const num = Number.isFinite(now.power) ? `~${now.powerText}` : now.powerText;
        return { title, num, sub: terazTypicalText(installedKw(input.plant), voice), ...vykon };
    }
    return { title, num: now.powerText, sub: '', ...vykon };
}

function noteOf(input, now, voice) {
    if (now.source !== 'forecast') return null;
    const T = voiceTexts(voice).TERAZ_TEXTS;
    if (!input.zdroj) return { title: T.noteTitle, text: T.noteText, btn: T.noteBtn, znova: false };
    const zdroj =  (input.zdroj);
    const p = pristupModel({ zdroj, pristup: input.pristup ?? null, now: input.now, timezone: input.site.timezone });
    const riadok = p && p.druh === 'neplati' ? p.riadok : '';
    const text = terazNoteText({ since: pvStatus(input).since, riadok }, voice);
    return { title: T.noteTitle, text, btn: riadok ? T.noteAgainBtn : '', znova: !!riadok };
}

function empty(kind, estimate) {
    return {
        kind,
        estimate,
        ask: false,
        title: voiceTexts().TERAZ_TEXTS.title,
        num: '',
        sub: '',
        vykon: NaN,
        odhadVykonu: false,
        note:  (null),
        retry: false,
        guess: false,
        co:  (
            null
        ),
        veci:  ([]),
        hreben:  (null),
        os:  (null),
        pocasie:  (null),
        bojler:  (null),
    };
}

export function todayOf(input) {
    const day = input.forecast ? input.forecast.days[0] : null;
    return day && day.date === localDateKey(input.now, input.site.timezone) ? day : null;
}

export function dnesCards(input, voice = 'drzy') {
    if (!input.forecast) return null;
    const now = heroModel({ ...input, previewMinutes: null }, voice);
    return { today: todayCard(input, dayPlan(input), now.minutes), wait: now.waitTime };
}

export function todayCard(input, plan, nowMin) {
    const windows = planWindows(plan, (s) => s.tier === 'green');
    const ahead = windows.find((w) => w.to > nowMin) || null;
    const window = ahead || windows[windows.length - 1] || null;
    const day = todayOf(input);
    const kwh = input.pv ? input.pv.dailyEnergyKwh : null;
    const measured = kwh !== null && Number.isFinite(kwh);
    const done = measured ?  (kwh) : day ? soFar(day.hourly, nowMin) : 0;
    return {
        ...dayDone(day, done, measured),
        window: terazWindowText(window, !ahead && !!window),
    };
}

function dayDone(day, done, measured) {
    if (!day) return { forecastKwh: null, doneKwh: done, measured, line: '', pct: null };
    return {
        forecastKwh: day.kwhTotal,
        doneKwh: done,
        measured,
        line: terazTodayText({ forecastKwh: day.kwhTotal, doneKwh: done, measured }),
        pct: day.kwhTotal > 0 ? Math.min(100, Math.round((100 * done) / day.kwhTotal)) : null,
    };
}

function soFar(hourly, nowMin) {
    return hourly.reduce((sum, p) => sum + p.kw * Math.max(0, Math.min(1, (nowMin - (p.hour * 60 - 30)) / 60)), 0);
}

const STEP = TARIFF_LIMITS.stepMin;

const pct = (p) => Math.round(p * 100);

const dnesny = (r) => r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap';

export function coZapnutModel(rows, { nowMin, nudza = [], potom = {}, behy = [] }, voice = 'drzy') {
    const now = Math.ceil(nowMin / STEP) * STEP;
    const ide = ( r) => r.start <= now && now < r.end;
    const dnesne = rows.filter(dnesny);
    const teraz = dnesne.filter(ide);
    const dnes = dnesne.filter((r) => !ide(r)).sort((a, b) => a.start - b.start);
    const hore = teraz.length ? horeTeraz(teraz, potom, voice) : horeDalsi(dnes.shift() ?? null, nowMin);
    const riadok = ( r) => {
        const t = terazRiadokText(r);
        const p = r.kind === 'sun' ? potom[r.id] : null;
        return {
            id: r.id,
            name: r.name,
            kind: r.kind,
            ...(t.pred ? { pred: t.pred } : {}),
            ...(t.zn ? { zn: t.zn } : {}),
            cas: t.cas,
            odr: t.odr,
            mv: t.mv,
            podiel: pct(r.podiel),
            draha: pct(r.draha),
            potom: p ?? null,
        };
    };
    const beh = ( b) => ({
        id: b.id,
        ...behDlazdica(b, nowMin),
        meno: b.name,
        podiel: pct(b.podiel),
        draha: pct(b.draha),
    });
    const opak = (d) => {
        const n = behy.filter((b) => b.id === d.id && b.kind === 'done').length;
        return n ? { ...d, potom: { text: terazOpakText(n), kratko: `${n}×`, dlho: false } } : d;
    };
    return {
        hore: { dlazdice: hore.dlazdice.map(opak), dalsi: hore.dalsi && opak(hore.dalsi) },
         riadky: [...dnes.map(riadok), ...nudza].map(opak),
        bezi: behy
            .filter((b) => b.kind === 'run')
            .sort((a, b) => a.start - b.start)
            .map(beh),
    };
}

function behDlazdica(b, nowMin) {
    if (b.ticho?.kto === 'zariadenie') return { tone: 'chyba', ...terazBehTichoText(b, b.ticho.dlho) };
    return { tone: 'bezi', ...(typeof b.dlhsiW === 'number' ? terazBehDlhsiText(b, b.dlhsiW) : terazBehText(b, nowMin)) };
}

function horeTeraz(teraz, potom, voice) {
    return {
        dlazdice: teraz.map((r) => {
            const t = terazDlazdicaText(r, voice);
            const p = r.kind === 'sun' ? (potom[r.id] ?? null) : null;
            return {
                id: r.id,
                tone: r.kind === 'sun' ? 'go' : r.kind,
                ...t,
                podiel: pct(r.podiel),
                draha: pct(r.draha),
                potom: p,
            };
        }),
        dalsi: null,
    };
}

function horeDalsi(p, nowMin) {
    return {
        dlazdice: [],
        dalsi: p && {
            id: p.id,
            name: p.name,
            ...(({ zn, cas, mv }) => ({ zn, cas, mv }))(terazRiadokText(p)),
            odr: terazDalsiText(p, nowMin),
            podiel: pct(p.podiel),
            draha: pct(p.draha),
        },
    };
}

function vecDetail(r, nowMin, span) {
    const now = Math.ceil(nowMin / STEP) * STEP;
    const ide = dnesny(r) && r.start <= now && now < r.end;
    const slot = r.kind === 'none' ? null : vecSlot(r, span);
    const tone = !ide ? '' : r.kind === 'sun' ? 'go' : r.kind;
    return { id: r.id, name: r.name, tone, den: r.kind === 'later' ? r.day.name : '', ...terazVecText(r, ide), slot };
}

function vecSlot(r, span) {
    const od = r.kind === 'later' ? r.day.start : r.start;
    if (r.end <= span.from || od >= span.to) return null;
    return {
        left: spanPct(span, od),
        width: Math.round((spanPct(span, r.end) - spanPct(span, od)) * 10) / 10,
        tone:
            r.kind === 'cheap'
                ?  ('cheap')
                : r.kind === 'siet'
                  ?  ('part')
                  :  ('go'),
        dnes: r.kind !== 'later',
    };
}

function spanPct(span, m) {
    return Math.round(((Math.max(span.from, Math.min(span.to, m)) - span.from) / (span.to - span.from)) * 1000) / 10;
}

function denOs(span, nowMin) {
    const pct = ( m) => spanPct(span, m);
     const ticks = [];
    for (let h = Math.ceil(span.from / 360) * 6; h * 60 <= span.to; h += 6) ticks.push({ label: String(h), at: pct(h * 60) });
    return { span, ticks, now: nowMin >= span.from && nowMin <= span.to ? pct(nowMin) : null };
}
