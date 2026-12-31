import { MENIC_MLCI_MIN, powerThresholds, STALE_PV_MS, STALE_PV_SUN_DEG } from './config.js';
import { dayKwAt, realCurveBoundary } from './chart-model.js';
import { minutesToTimeStr, pad2 } from './format.js';
import { localMinutes, solarPosition } from './solar.js';
import { planAt } from './day-plan.js';
import { getSlotMessage, STAV_SLOVO, voiceTexts } from './messages-core.js';
import { neplatiOf } from './pristup.js';
import { lenPozera } from './zdroje.js';

export function freshPowerKw({ now, pv, site, pokusAt }) {
    if (!pv || !Number.isFinite(pv.realTimePowerKw)) return null;
    return pvFreshness({ now, pv, site, pokusAt }).stale ? null :  (pv.realTimePowerKw);
}

function livePower(state) {
    return state.previewMinutes === null ? freshPowerKw(state) : null;
}

function powerFor(state, live, minutes, nowMinutes) {
    if (live !== null) return live;
    return dayKwAt(minutes, state.pv ? state.pv.realCurveToday : null, state.forecast ? state.forecast.hourlyToday : null, nowMinutes);
}

function casPosudku(hodiny, updated, pokusAt) {
    if (!pokusAt) return hodiny;
    return new Date(Math.min(hodiny.getTime(), Math.max(pokusAt, updated.getTime())));
}

function poslednyRaz(pv, now, nowMinutes, tz) {
    const bod = realCurveBoundary(pv.realCurveToday, nowMinutes);
    const zKrivky = { measured: bod, mlci: bod === null ? null : nowMinutes - bod };
    const at = pv.measuredAt ? Date.parse(pv.measuredAt) : NaN;
    if (!Number.isFinite(at)) return zKrivky;
    const vek = Math.max(0, Math.floor((now.getTime() - at) / 60000));
    if (zKrivky.mlci !== null && zKrivky.mlci >= vek) return zKrivky;
    return { measured: vek ? localMinutes(new Date(at), tz) : nowMinutes, mlci: vek };
}

export function pvFreshness({ now: hodiny, pv, site, pokusAt }) {
    const updated = new Date(pv.updatedAt);
    const now = casPosudku(hodiny, updated, pokusAt);
    const nowMinutes = localMinutes(now, site.timezone);
    const fetchStale = now.getTime() - updated.getTime() > STALE_PV_MS;
    const { measured, mlci } = poslednyRaz(pv, now, nowMinutes, site.timezone);
    const windowStart = new Date(now.getTime() - STALE_PV_MS);
    const sunUp = solarPosition(windowStart, site.lat, site.lon).elevationDeg > STALE_PV_SUN_DEG;
    const quiet = mlci === null || mlci * 60000 > STALE_PV_MS;
    const pricina = fetchStale ? 'spojenie' : sunUp && quiet ? 'menic' : null;
    const time = minutesToTimeStr(measured === null ? localMinutes(updated, site.timezone) : measured);
    return {
        label: measured === null ? 'aktualizované' : 'meranie',
        time,
        stale: pricina !== null,
        pricina,
        spi: pricina === null && !sunUp && quiet,
        mlci,
    };
}

const bezSieteOf = (pv, bojler) => (pv.sietKw === null ? { bezSiete: bojler && !bojler.rucne ? 'bojler' : 'dom' } : {});

export function stavMerania(s) {
    const base = { cas: '', neplati: null, pricina: null, mlci: null };
    if (s.pv) {
        const poradit = lenPozera(s.zdroj) ? {} : { znovaPripoj:  (true) };
        const f = pvFreshness({ now: s.now, pv: s.pv, site: s.site, pokusAt: s.pokusAt });
        if (f.pricina) {
            const dlho = f.pricina === 'menic' && (f.mlci ?? 0) >= MENIC_MLCI_MIN;
            return { ...base, druh: 'zastarane', cas: f.time, pricina: f.pricina, mlci: f.mlci, ...(dlho ? poradit : {}) };
        }
        const siet = bezSieteOf(s.pv, s.bojler);
        if (f.spi) return { ...base, druh: 'spi', cas: f.time, mlci: f.mlci, ...siet };
        if (freshPowerKw(s) === null) return { ...base, druh: 'neprislo', cas: f.time, bezVykonu: true, ...poradit };
        return { ...base, druh: 'zive', cas: f.time, ...siet };
    }
    const neplati = neplatiOf(s);
    if (neplati) return { ...base, druh: 'znova', neplati };
    return { ...base, druh: s.zdroj ? 'neprislo' : 'odhad' };
}

export function bodkaMerania(stav) {
    if (stav.druh === 'zive' || stav.druh === 'spi') return 'live';
    return stav.druh === 'zastarane' ? 'stale' : 'odhad';
}

export function liveStatus({ now, pv, site, zdroj, loading, pokusAt }) {
    if (!zdroj) return null;
    if (!pv) return loading ? { tone: 'wait', text: 'pripájam…' } : { tone: 'off', text: 'nepripojené' };
    const { time, pricina } = pvFreshness({ now, pv, site, pokusAt });
    return pricina ? { tone: 'stale', text: `${STAV_SLOVO[pricina]} · ${time}` } : { tone: 'ok', text: `pripojené · ${time}` };
}

function waitTimeFor(state, sunny) {
    const f = state.forecast;
    if (state.previewMinutes !== null || sunny || !f || !f.strongerWindowAhead || !Number.isFinite(f.hoursAhead)) return null;
    const hour = Math.floor(localMinutes(state.now, state.site.timezone) / 60);
    return `${pad2((hour + Math.round( (f.hoursAhead))) % 24)}:00`;
}

function powerTextOf(kw) {
    const text = kw.toFixed(1);
    return text === '0.0' ? '0' : text;
}

function sourceFor(power, live, measured) {
    if (!Number.isFinite(power)) return null;
    return live ? 'live' : measured ? 'measured' : 'forecast';
}

export function heroModel(state, voice = 'drzy') {
    const nowMinutes = localMinutes(state.now, state.site.timezone);
    const preview = state.previewMinutes !== null;
    const minutes = preview ?  (state.previewMinutes) : nowMinutes;
    const live = livePower(state);
    const power = powerFor(state, live, minutes, nowMinutes);
    const th = powerThresholds(state.plant);
    const slot = planAt(state, minutes);
    const level = slot.level;
    const T = voiceTexts(voice);
    const message = slot.night
        ? T.NIGHT_MESSAGES[level]
        : getSlotMessage(level, power, state.forecast, th, voice) || T.PRICE_MESSAGES[level];
    const boundary = realCurveBoundary(state.pv ? state.pv.realCurveToday : null, nowMinutes);
    const measured = boundary !== null && minutes <= boundary;

    return {
        minutes,
        preview,
        power,
        tier: slot.tier,
        isNight: slot.night,
        message,
        waitTime: waitTimeFor(state, slot.tier === 'green'),
        powerText: Number.isFinite(power) ? powerTextOf(power) : '–',
        source: sourceFor(power, live !== null, measured),
    };
}
