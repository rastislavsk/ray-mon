import { OZNAMENIA, PLAN_DNA, TARIFF_LIMITS } from './config.js';
import { beziaci, behySpravy } from './bezi.js';
import { koniecText, oznameniaTexts, planNoticeText, reminderText } from './messages-core.js';
import { dayCtx, planWindows } from './mozem-jadro.js';
import { vec } from './nudza.js';
import { planDna, vstupTerminu } from './plan-dna.js';
import { bojlerRiadeny } from './teraz-bojler.js';
import { bojlerInfoZ } from './bojler.js';
import { buildForecast, localDateKey, localMinutes } from './solar.js';
import { naucenaPredpoved, nauceneZ } from './ucenie.js';
import { isObj } from './valid.js';
import { vyhladOznamenia } from './vyhlad.js';

const KLIK_PARAM = 'z';

const PLAN = { udalost: 'plan' };
const UDALOSTI = ['koniec', 'pripomen', 'bojler', 'auto', 'ceny', 'klima'];

export const klikZnacka = (ciel) => (ciel.udalost === 'plan' ? OZNAMENIA.klik : `${OZNAMENIA.klik}:${ciel.udalost}:${ciel.vec}`);

export function klikCiel(znacka) {
    if (typeof znacka !== 'string') return null;
    if (znacka === OZNAMENIA.klik) return PLAN;
    const [k, udalost, vec, ...zvysok] = znacka.split(':');
    if (k !== OZNAMENIA.klik) return null;
    return UDALOSTI.includes(udalost) && /^[a-z]+$/.test(vec ?? '') && !zvysok.length ?  ({ udalost, vec }) : PLAN;
}

export function cielPushu(tag) {
    if (tag === OZNAMENIA.bojler) return { udalost: 'bojler', vec: 'bojler' };
    if (tag === OZNAMENIA.auto) return { udalost: 'auto', vec: 'auto' };
    if (tag === OZNAMENIA.ceny) return { udalost: 'ceny', vec: 'tarifa' };
    if (tag.startsWith(`${OZNAMENIA.vetranie}-`)) return { udalost: 'klima', vec: 'klima' };
    const vec = /^koniec-([a-z]+)$/.exec(tag)?.[1];
    return vec ? { udalost: 'koniec', vec } : PLAN;
}

export function klikUrl(href, ciel = PLAN) {
    const url = new URL(href);
    url.searchParams.set(KLIK_PARAM, klikZnacka(ciel));
    return url.href;
}

export function klikZAdresy(href) {
    const url = new URL(href);
    const ciel = klikCiel(url.searchParams.get(KLIK_PARAM));
    if (!ciel) return null;
    url.searchParams.delete(KLIK_PARAM);
    return { adresa: url.pathname + url.search + url.hash, ciel };
}

export const odberTrebaObnovit = (poslaneAt, nowMs) => nowMs - poslaneAt >= OZNAMENIA.obnovDni * 24 * 3600 * 1000;

export const oznameniaDefault = () => ({ on: false, hour: OZNAMENIA.hour });

export function parseOznamenia(raw) {
    const base = oznameniaDefault();
     let v = null;
    try {
        v = raw ? JSON.parse(raw) : null;
    } catch {
        return base;
    }
    if (!isObj(v)) return base;
    return { on: v.on === true, hour: typeof v.hour === 'number' && OZNAMENIA.hours.includes(v.hour) ? v.hour : base.hour };
}

export function planNotice(input, { devices, voice = 'drzy', posledny = null }) {
    const ctx = dayCtx(input);
    const rows = planDna(ctx, input, devices);
    const green = planWindows(ctx.plan, (s) => Number.isFinite(s.kw) && s.kw >= ctx.th.lowKw).filter((w) => w.to > ctx.nowMin);
    const sunEnd = green.length ? green[green.length - 1].to : null;
    const now = Math.ceil(ctx.nowMin / TARIFF_LIMITS.stepMin) * TARIFF_LIMITS.stepMin;
    const next = rows.filter((r) => r.kind === 'sun' && r.id !== 'auto' && r.start > now).sort((a, b) => sortStart(a) - sortStart(b))[0];
    const remind = next && next.kind === 'sun' ? { id: next.id, at: next.start } : null;
    const plan = planNoticeText({ rows, sunEnd, weak: ctx.weakToday }, voice);
    const v = vyhladOznamenia(input, devices, posledny, voice);
    if (!v.text) return { ...plan, remind, vyhlad: v.vyhlad };
    const body = [v.text.uvod, `${plan.title}.`, plan.body].filter(Boolean).join(' ');
    return { title: v.text.title, body, remind, vyhlad: v.vyhlad };
}

export function koniecNotice(input, { id, devices }) {
    const rows = input.forecast ? planDna(dayCtx(input), input, devices) : [];
    const caka = Object.keys(PLAN_DNA.after).find((k) => PLAN_DNA.after[k] === id);
    const r = rows.find((x) => x.id === caka && (x.kind === 'sun' || x.kind === 'siet'));
    const list = input.bezi ?? [];
    const tz = input.site.timezone;
    const beh = beziaci(list, id, localDateKey(input.now, tz), localMinutes(input.now, tz));
    return koniecText({
        id,
        name: vec(id).device.name,
        caka: r ? { name: vec(r.id).device.name, slnko: r.kind === 'sun' } : null,
        behy: beh
            ? behySpravy(
                  list.filter((z) => z.id === id),
                  beh,
              )
            : [],
    });
}

const sortStart = (r) => (r.kind === 'sun' || r.kind === 'siet' || r.kind === 'cheap' ? r.start : Infinity);

export function reminderNotice(input, { id, voice = 'drzy' }) {
    const ctx = dayCtx(input);
    const [row] = planDna(ctx, input, [id]);
    return row ? reminderText(row, ctx.nowMin, voice) : null;
}

export function swInput(z, weather, now) {
    const ucenie = nauceneZ(z.ucenie);
    const bojler = bojlerInfoZ(z.bojler);
    const forecast = naucenaPredpoved(buildForecast(weather, now, z.site, z.plant), ucenie);
    return { now, site: z.site, plant: z.plant, tariff: z.tariff, pv: null, forecast, ucenie, bojler };
}

export function swVstupy(z, weather, now) {
    if (typeof z.pecat !== 'string' || !z.pecat) return null;
    const input = swInput(z, weather, now);
    return input.bojler && bojlerRiadeny(input.bojler, now) ? vstupTerminu(input, z.devices) : null;
}

export function swNotice(z, reminders, weather, now, posledny = null) {
    const input = swInput(z, weather, now);
    const off = ( r) => (new Date(r.at).getTime() - now.getTime()) / 60000;
    const due = reminders.find((r) => Math.abs(off(r)) <= OZNAMENIA.remindWindowMin);
    const keep = reminders.filter((r) => r !== due && off(r) > -OZNAMENIA.remindWindowMin);
    const reminder = due ? reminderNotice(input, { id: due.id, voice: z.voice }) : null;
    if (reminder && due) return { ...reminder, remind: null, keep, reminder: true, vec: due.id, vyhlad: posledny };
    const n = planNotice(input, { devices: z.devices, voice: z.voice, posledny });
    const nowMin = localMinutes(now, z.site.timezone);
    const remind = n.remind
        ? {
              id: n.remind.id,
              at: new Date(now.getTime() + (n.remind.at - nowMin) * 60000).toISOString(),
              label: oznameniaTexts(z.voice).remind(n.remind.at),
          }
        : null;
    return { title: n.title, body: n.body, remind, keep, reminder: false, vec: null, vyhlad: n.vyhlad };
}

export function morningDue(now, timeZone, hour) {
    const m = localMinutes(now, timeZone) - hour * 60;
    return m >= 0 && m < OZNAMENIA.stepMin;
}

export function oznamOvladanie(known, stav, on) {
    const key = known === 'nic' ? 'bezElektrarne' :  (stav);
    const busy = stav === 'caka';
    const blocked = busy || (!on && ['bezElektrarne', 'plocha', 'nepodporuje', 'zakazane'].includes(key));
    return { stav: key, blocked, busy };
}

export function vapidKeyBytes() {
    const b64 = OZNAMENIA.vapidPublic.replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
