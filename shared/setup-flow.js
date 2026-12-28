import {
    ALL_DAYS,
    ALL_MONTHS,
    installedKw,
    PREBYTKY,
    PRICE_LEVELS,
    SETTINGS_LIMITS,
    SETUP,
    TARIFF,
    TARIFF_LIMITS,
    TARIFF_TEMPLATES,
} from './config.js';
import { sameSettings, settingsFromLink, sMeranim, typicalSettings } from './settings.js';
import { emptySettings, newRoof, nextSetupPlace, prevSetupPlace, resolveDraft, setupStepOk } from './setup.js';
import {
    autoLevels,
    changesOf,
    isSeasonSchedule,
    isWeekendSchedule,
    newBandId,
    paintSlots,
    scheduleRuns,
    slotsOf,
    tariffKind,
} from './tariff.js';
import { neplati, pristupModel } from './pristup.js';
import { prazdneZlozky, sCenami, sOdberomFaktury } from './tarifa-ceny.js';
import { DATE_RE } from './valid.js';
import { lenPozera, pamatPo, pamatSposobu, sposobOf, sposobyOf, udajeOk, znackaOf } from './zdroje.js';

export function setupInit(start, known, pamat = {}) {
    return {
        settingsDraft: start,
        settingsRev: 0,
        settingsNote: '',
        geo:  ({ status: 'idle', results: [] }),
        setupStep:  (known === 'nic' ? 'lokalita' : null),
        setupRoof: 0,
        setupReturn:  (null),
        setupKwp:  (null),
        setupPick:  ({ wp: 'chip', ac: 'chip' }),
        setupLive: !!start.zdroj,
        setupZnacka: '',
        setupSposob: '',
        setupUdaje:  ({}),
        setupPamat: pamat,
        setupPripoj:  ({ status: 'idle', chyba: '', stanice: [] }),
        setupObnova: false,
        setupLink: '',
        setupSched: 0,
        setupBrush:  (null),
        setupDunno: false,
    };
}

export function savedSettings(s) {
    return { site: s.site, plant: s.plant, tariff: s.tariff, zdroj: s.zdroj };
}

export function setupDraft(s) {
    const draft = s.setupLive ? s.settingsDraft : { ...s.settingsDraft, zdroj: null };
    return resolveDraft(draft, s.setupKwp);
}

export function isWelcome(s, step) {
    return s.known === 'nic' && step === 'lokalita';
}

export function setupReady(s) {
    const step = s.setupStep;
    if (!step) return false;
    if (step === 'odkaz') return !!settingsFromLink(s.setupLink);
    const roof = Math.min(s.setupRoof, s.settingsDraft.plant.strings.length - 1);
    return setupStepOk({ step, roof }, setupDraft(s), { totalKwp: s.setupKwp });
}

function draftPatch(s, next, rewrite = false, extra = {}) {
    return { settingsDraft: next, settingsNote: '', ...(rewrite ? { settingsRev: s.settingsRev + 1 } : {}), ...extra };
}

function roofPatch(s, fn, rewrite = false) {
    const d = s.settingsDraft;
    const strings = d.plant.strings.map((x, j) => (j === s.setupRoof ? fn(x) : x));
    return draftPatch(s, { ...d, plant: { ...d.plant, strings } }, rewrite);
}

function plantPatch(s, patch, rewrite = false, extra = {}) {
    return draftPatch(s, { ...s.settingsDraft, plant: { ...s.settingsDraft.plant, ...patch } }, rewrite, extra);
}

function tariffPatch(s, fn, rewrite = false, extra = {}) {
    return draftPatch(s, { ...s.settingsDraft, tariff: fn(s.settingsDraft.tariff) }, rewrite, extra);
}

export function pickPlace(s, i) {
    const pick = s.geo.results[i];
     const geo = { status: 'idle', results: [] };
    if (!pick) return { geo };
    const d = s.settingsDraft;
    const untouched = d.plant.strings.length === 1 && sameSettings({ ...d, plant: { ...d.plant, strings: [newRoof(0)] } }, d);
    const strings = untouched ? [newRoof(pick.site.lat)] : d.plant.strings;
    return draftPatch(s, { ...d, site: pick.site, plant: { ...d.plant, strings } }, true, { geo });
}

export function setCoords(s, lat, lon, timezone) {
    return draftPatch(s, { ...s.settingsDraft, site: { name: 'Vlastné súradnice', lat, lon, elevationM: 0, timezone } });
}

const CISLO = '([+\\-−]?\\d{1,3}(?:[.,]\\d+)?)\\s*°?\\s*';
const DVOJICA = new RegExp(`^\\s*${CISLO}([NS]?)(?:\\s*[,;]\\s+|\\s+|\\s*;\\s*)${CISLO}([EW]?)\\s*$`, 'i');
const DVOJICA_BODKY = /^\s*([+-]?\d{1,3}\.\d+)(),([+-]?\d{1,3}\.\d+)()\s*$/;

export function suradniceZ(text) {
    const m = DVOJICA_BODKY.exec(text) ?? DVOJICA.exec(text);
    if (!m) return null;
    const cislo = ( x,  strana) =>
        Number(x.replace(',', '.').replace('−', '-')) * (/[SW]/i.test(strana) ? -1 : 1);
    return { lat: cislo(m[1], m[2]), lon: cislo(m[3], m[4]) };
}

export function pickWp(s, v) {
    if (v === 'other') return { setupPick: { ...s.setupPick, wp:  ('other') } };
    const guess = v === 'guess';
    return plantPatch(s, { panelWp: guess ? SETUP.guessPanelWp : Number(v) }, true, {
        setupPick: { ...s.setupPick, wp: guess ? 'guess' : 'chip' },
    });
}

export function typeWp(s, wp) {
    return plantPatch(s, { panelWp: wp }, false, { setupPick: { ...s.setupPick, wp: 'other' } });
}

export function pickAc(s, v) {
    if (v === 'other') return { setupPick: { ...s.setupPick, ac:  ('other') } };
    const guess = v === 'guess';
    const L = SETTINGS_LIMITS.acLimitKw;
    const panels = setupDraft(s).plant;
    const kwp = Number.isFinite(panels.panelWp) ? installedKw(panels) : 1;
    const acLimitKw = guess ? Math.max(L.min, Math.min(L.max, kwp < 1 ? Math.round(kwp * 10) / 10 : Math.round(kwp))) : Number(v);
    return plantPatch(s, { acLimitKw }, true, { setupPick: { ...s.setupPick, ac: guess ? 'guess' : 'chip' } });
}

export function typeAc(s, kw) {
    return plantPatch(s, { acLimitKw: kw }, false, { setupPick: { ...s.setupPick, ac: 'other' } });
}

export function pickWpMode(s, mode) {
    const resolved = setupDraft(s).plant;
    if (mode === 'kwp' && s.setupKwp === null) {
        const kwp = Number.isFinite(resolved.panelWp) ? Math.round(installedKw(resolved) * 100) / 100 : NaN;
        return { setupKwp: kwp, settingsRev: s.settingsRev + 1 };
    }
    if (mode === 'panel' && s.setupKwp !== null) {
        const L = SETTINGS_LIMITS.panelWp;
        const wp = resolved.panelWp >= L.min && resolved.panelWp <= L.max ? Math.round(resolved.panelWp) : s.settingsDraft.plant.panelWp;
        return plantPatch(s, { panelWp: wp }, true, { setupKwp: null, setupPick: { ...s.setupPick, wp: 'chip' } });
    }
    return null;
}

export const setAzimuth = (s, az) => roofPatch(s, (x) => ({ ...x, azimuthDeg: az }));

export function turnCompass(s, turn) {
    const step = SETUP.compassStepDeg;
    return roofPatch(s, (x) => ({ ...x, azimuthDeg: ((((Math.round(x.azimuthDeg / step) + turn) * step) % 360) + 360) % 360 }));
}

export const setTilt = (s, deg, rewrite) => roofPatch(s, (x) => ({ ...x, tiltDeg: deg }), rewrite);

export const setPanels = (s, n) => roofPatch(s, (x) => ({ ...x, panels: n }));

export function stepPanels(s, step) {
    const L = SETTINGS_LIMITS.panels;
    return roofPatch(
        s,
        (x) => ({ ...x, panels: Math.max(L.min, Math.min(L.max, (Number.isInteger(x.panels) ? x.panels : L.min) + step)) }),
        true,
    );
}

export function addRoof(s) {
    const d = s.settingsDraft;
    if (d.plant.strings.length >= SETTINGS_LIMITS.maxStrings) return null;
    const strings = [...d.plant.strings, newRoof(d.site.lat)];
    return draftPatch(s, { ...d, plant: { ...d.plant, strings } }, true, { setupStep: 'smer', setupRoof: strings.length - 1 });
}

export function deleteRoof(s, i) {
    const d = s.settingsDraft;
    if (d.plant.strings.length < 2) return null;
    const strings = d.plant.strings.filter((_, j) => j !== i);
    return draftPatch(s, { ...d, plant: { ...d.plant, strings } }, true, { setupRoof: Math.min(s.setupRoof, strings.length - 1) });
}

const PRIPOJ_IDLE =  ({ status: 'idle', chyba: '', stanice: [] });

function openForm(s, sposob) {
    return draftPatch(s, { ...s.settingsDraft, zdroj: null }, true, {
        setupSposob: sposob,
        setupUdaje: pamatSposobu(s.setupPamat, sposob),
        setupPripoj: PRIPOJ_IDLE,
        setupObnova: false,
        setupStep: 'pripoj',
    });
}

export function zdrojZnova(s) {
    const sposob = s.zdroj && sposobOf(s.zdroj.sposob);
    if (!s.zdroj || !sposob) return null;
    const edit = stepEdit(s, 'meranie', true);
    return {
        ...edit,
        ...openForm({ ...s, ...edit }, sposob.id),
        setupZnacka: sposob.znacka,
        setupObnova: !!(sposob.obnova && s.zdroj.platiDo),
    };
}

export function znovaModel(s) {
    if (!s.zdroj || s.zdroj.sposob !== s.setupSposob || s.setupReturn !== 'prehlad') return null;
    const m = pristupModel({ zdroj: s.zdroj, pristup: s.pristup, now: s.now, timezone: s.site.timezone });
    return m && (s.setupObnova || m.druh === 'neplati') ? m : null;
}

export function pickZnacka(s, id) {
    const z = znackaOf(id);
    if (!z) return null;
    const sposoby = sposobyOf(z);
    if (sposoby.length === 1) return { ...openForm(s, sposoby[0].id), setupZnacka: id };
    return { setupZnacka: id, setupStep: 'sposob' };
}

export function pickSposob(s, id) {
    const sposob = sposobOf(id);
    return sposob && sposob.znacka === s.setupZnacka ? openForm(s, id) : null;
}

export const changeZdroj = () => ({ setupStep:  ('znacka'), setupLive: true });

export const noZdroj = () => ({ setupStep:  ('meranie'), setupLive: false });

export function setPole(s, id, value) {
    const done = s.setupPripoj.status === 'done' || s.setupPripoj.status === 'error';
    return {
        setupUdaje: { ...s.setupUdaje, [id]: value.trim() },
        ...(done ? { setupPripoj: PRIPOJ_IDLE, settingsDraft: { ...s.settingsDraft, zdroj: null } } : {}),
    };
}

export const udajeReady = (s) => udajeOk(s.setupSposob, s.setupUdaje, s.setupObnova);

export function pickStanica(s, i) {
    const st = s.setupPripoj.stanice[i];
    if (!st) return null;
    const zdroj = { sposob: s.setupSposob, pecat: st.pecat, nazov: st.nazov, ...(st.platiDo ? { platiDo: st.platiDo } : {}) };
    return draftPatch(s, { ...s.settingsDraft, zdroj });
}

export function pripojenePv(s, zdroj) {
    const st = zdroj && s.setupPripoj.stanice.find((x) => x.pecat === zdroj.pecat);
    return st ? st.pv : null;
}

export const pripojStart = () => ({ setupPripoj:  ({ status: 'loading', chyba: '', stanice: [] }) });

export function pripojDone(s, sposob, res) {
    if (s.setupSposob !== sposob || s.setupPripoj.status !== 'loading') return null;
    if ('chyba' in res) return { setupPripoj: { status: 'error', chyba: res.chyba, kod: res.kod ?? '', stanice: [] } };
    if (!res.stanice.length) return { setupPripoj: { status: 'error', chyba: 'vyrobca', stanice: [] } };
     const setupPripoj = { status: 'done', chyba: '', stanice: res.stanice };
    return {
        setupPripoj,
        setupUdaje: {},
        setupPamat: pamatPo(s.setupPamat, sposob, s.setupUdaje),
        ...(res.stanice.length === 1 ? pickStanica({ ...s, setupPripoj }, 0) : {}),
    };
}

export const schedIndex = (s, t) => Math.max(0, Math.min(s.setupSched, t.schedules.length - 1));

export function brushOf(s, t) {
    const picked = t.bands.find((b) => b.id === s.setupBrush);
    if (picked) return picked;
    return t.bands.reduce((a, b) => (PRICE_LEVELS.indexOf(b.level) >= PRICE_LEVELS.indexOf(a.level) ? b : a));
}

function withSlots(t, i, slots) {
    return { ...t, schedules: t.schedules.map((x, j) => (j === i ? { ...x, changes: changesOf(slots) } : x)) };
}

function fillSlots(slots, from, count, band) {
    const out = slots.slice();
    for (let k = 0; k < count; k++) out[(from + k) % out.length] = band;
    return out;
}

export function pickKind(s, kind) {
    const dunno = kind === 'dunno';
    const k =  (dunno ? 'jedna' : kind);
    if (!(k in TARIFF_TEMPLATES)) return null;
    const t = s.settingsDraft.tariff;
    if (tariffKind(t) === k) return { setupDunno: dunno };
    return tariffPatch(s, () => ({ ...TARIFF_TEMPLATES[k], currency: t.currency }), true, {
        setupDunno: dunno,
        setupSched: 0,
        setupBrush: null,
    });
}

export function addBand(s) {
    return tariffPatch(
        s,
        (t) =>
            t.bands.length >= TARIFF_LIMITS.maxBands
                ? t
                : { ...t, bands: [...t.bands, { id: newBandId(t), name: `Pásmo ${t.bands.length + 1}`, level: 'bezna', price: null }] },
        true,
    );
}

export function deleteBand(s, id) {
    const t = s.settingsDraft.tariff;
    const i = t.bands.findIndex((b) => b.id === id);
    if (i < 0 || t.bands.length <= 3) return null;
    const heir = t.bands[i === 0 ? 1 : i - 1].id;
    const schedules = t.schedules.map((x) => ({ ...x, changes: changesOf(slotsOf(x).map((b) => (b === id ? heir : b))) }));
    return tariffPatch(s, () => ({ ...t, bands: t.bands.filter((b) => b.id !== id), schedules }), true, {
        setupBrush: s.setupBrush === id ? null : s.setupBrush,
    });
}

export const setLevel = (s, id, level) => tariffPatch(s, (t) => ({ ...t, bands: t.bands.map((b) => (b.id === id ? { ...b, level } : b)) }));

export const setBandName = (s, id, name) =>
    tariffPatch(s, (t) => ({ ...t, bands: t.bands.map((b) => (b.id === id ? { ...b, name: name.trim() } : b)) }));

const zPola = (n) => (Number.isNaN(n) ? null : n);

const zlozkyPatch = (s, fn) => tariffPatch(s, (t) => sCenami(fn({ ...t, zlozky: t.zlozky ?? prazdneZlozky() })));

export const setKomodita = (s, id, n) =>
    zlozkyPatch(s, (t) => ({ ...t, bands: t.bands.map((b) => (b.id === id ? { ...b, komodita: zPola(n) } : b)) }));

export const setZlozka = (s, kluc, n) => zlozkyPatch(s, (t) => ({ ...t, zlozky: { ...t.zlozky, [kluc]: zPola(n) } }));

export const setOdberRok = (s, kluc, n) => tariffPatch(s, (t) => sOdberomFaktury(t, kluc, n));

export function setZuctovanie(s, datum) {
    return tariffPatch(s, (t) => {
        const bez = { ...t };
        delete bez.zuctovanie;
        return DATE_RE.test(datum) && !Number.isNaN(Date.parse(datum)) ? { ...bez, zuctovanie: datum } : bez;
    });
}

export function setPrebytok(s, druh) {
    const prebytok =  (druh);
    return PREBYTKY.includes(prebytok) ? zlozkyPatch(s, (t) => ({ ...t, zlozky: { ...t.zlozky, prebytok } })) : {};
}

export const setCurrency = (s, currency) => tariffPatch(s, (t) => ({ ...t, currency: currency || t.currency }));

export function applyTemplate(s, tpl) {
    const t = s.settingsDraft.tariff;
    const sorted = [...t.bands].sort((a, b) => PRICE_LEVELS.indexOf(a.level) - PRICE_LEVELS.indexOf(b.level));
    const cheap = sorted[0].id;
    const dear = sorted[sorted.length - 1].id;
    const from = (shape) => shape.schedules[0].changes.map((c) => ({ from: c.from, band: c.band === 'nt' ? cheap : dear }));
    const changes = tpl === '20h' ? from(TARIFF) : tpl === 'noc8' ? from(TARIFF_TEMPLATES.dvoj) : [{ from: '00:00', band: cheap }];
    const i = schedIndex(s, t);
    return tariffPatch(s, () => ({ ...t, schedules: t.schedules.map((x, j) => (j === i ? { ...x, changes } : x)) }));
}

export function deleteRun(s, j) {
    const t = s.settingsDraft.tariff;
    const i = schedIndex(s, t);
    const runs = scheduleRuns(t, t.schedules[i]);
    const run = runs[j];
    if (!run || runs.length < 2) return null;
    const heir = runs[(j - 1 + runs.length) % runs.length].band.id;
    const step = TARIFF_LIMITS.stepMin;
    return tariffPatch(s, () => withSlots(t, i, fillSlots(slotsOf(t.schedules[i]), run.startMin / step, run.min / step, heir)));
}

export function setRun(s, from, to, band) {
    const t = s.settingsDraft.tariff;
    if (!Number.isInteger(from) || !Number.isInteger(to) || !t.bands.some((b) => b.id === band)) return null;
    const i = schedIndex(s, t);
    const slots = slotsOf(t.schedules[i]);
    const count = (to - from + slots.length) % slots.length || slots.length;
    return tariffPatch(s, () => withSlots(t, i, fillSlots(slots, from, count, band)));
}

export function paintRing(s, from, to) {
    const t = s.settingsDraft.tariff;
    const i = schedIndex(s, t);
    return tariffPatch(s, () => withSlots(t, i, paintSlots(slotsOf(t.schedules[i]), from, to, brushOf(s, t).id)));
}

export function toggleException(s, what) {
    const t = s.settingsDraft.tariff;
    const [base, ...rest] = t.schedules;
    const toggle = (is, days, months) => {
        if (rest.some(is)) return [base, ...rest.filter((x) => !is(x))];
        if (t.schedules.length >= TARIFF_LIMITS.maxSchedules) return t.schedules;
        return [...t.schedules, { days, months, changes: base.changes }];
    };
    const schedules =
        what === 'none'
            ? [base]
            : what === 'weekend'
              ? toggle(isWeekendSchedule, [6, 7], ALL_MONTHS)
              : toggle(isSeasonSchedule, ALL_DAYS, [6, 7, 8, 9]);
    return tariffPatch(s, () => ({ ...t, schedules }), false, { setupSched: 0 });
}

export function toggleMonth(s, m) {
    return tariffPatch(s, (t) => ({
        ...t,
        schedules: t.schedules.map((x, i) => {
            if (i === 0 || !isSeasonSchedule(x)) return x;
            const months = x.months.includes(m) ? x.months.filter((y) => y !== m) : [...x.months, m].sort((a, b) => a - b);
            return months.length && months.length < 12 ? { ...x, months } : x;
        }),
    }));
}

export function applyAutoLevels(s) {
    return tariffPatch(s, (t) => {
        const auto = autoLevels(t.bands);
        return auto ? { ...t, bands: t.bands.map((b) => ({ ...b, level: auto[b.id] })) } : t;
    });
}

export function setupStart(s) {
    const fresh = sameSettings(s.settingsDraft, typicalSettings(s.site));
    return {
        setupStep: 'panel',
        setupRoof: 0,
        setupReturn: null,
        settingsNote: '',
        ...(fresh ? { settingsDraft: emptySettings(s.site), settingsRev: s.settingsRev + 1, setupLive: false, setupKwp: null } : {}),
    };
}

export function restartSetup(s) {
    return {
        settingsDraft: savedSettings(s),
        settingsRev: s.settingsRev + 1,
        setupKwp: null,
        setupLive: !!s.zdroj,
        setupStep: 'start',
        setupRoof: 0,
        setupReturn: null,
        settingsNote: '',
    };
}

export function openLink(s) {
    return { setupStep: 'odkaz', setupReturn: null, setupLink: '', settingsRev: s.settingsRev + 1, settingsNote: '' };
}

function acceptLink(s) {
    const zOdkazu = settingsFromLink(s.setupLink);
    if (!zOdkazu) return null;
    const found = s.known === 'elektraren' ? sMeranim(zOdkazu, savedSettings(s), !neplati(s.pristup, s.zdroj)) : zOdkazu;
    if (lenPozera(found.zdroj)) return { type: 'save', settings: found, extra: { setupStep: null, setupReturn: null, setupLink: '' } };
    const patch = {
        settingsDraft: found,
        settingsRev: s.settingsRev + 1,
        setupKwp: null,
        setupPick: { wp: 'chip', ac: 'chip' },
        setupLive: !!found.zdroj,
        setupStep: 'suhrn',
        setupRoof: 0,
        setupReturn: null,
    };
    return { type: 'patch', patch };
}

export function stepEdit(s, key, fromHome) {
    const [step, roof] = key.startsWith('roof:') ? ['smer', Number(key.slice(5))] : [key, 0];
    return {
        setupStep:  (step),
        setupRoof: roof,
        setupReturn: fromHome ? 'prehlad' : 'suhrn',
        setupSched: 0,
        setupDunno: false,
        settingsNote: '',
        ...(fromHome ? { settingsDraft: savedSettings(s), settingsRev: s.settingsRev + 1, setupKwp: null, setupLive: !!s.zdroj } : {}),
    };
}

export function closeAction(s) {
    if (s.known === 'nic') return { type: 'back', patch: { setupStep: 'lokalita', setupReturn: null } };
    if (s.setupReturn !== 'prehlad') return { type: 'patch', patch: { setupStep: null, setupReturn: null } };
    const saved = savedSettings(s);
    return {
        type: 'patch',
        patch: {
            settingsDraft: saved,
            settingsRev: s.settingsRev + 1,
            setupKwp: null,
            setupLive: !!saved.zdroj,
            setupStep: null,
            setupReturn: null,
        },
    };
}

export function nextAction(s) {
    const toZnacka = s.setupStep === 'meranie' && s.setupLive && !s.settingsDraft.zdroj;
    return toZnacka ? { type: 'patch', patch: { setupStep: 'znacka' } } : stepAction(s);
}

function ulozenie(s) {
    const ceny = s.setupStep === 'ceny' || s.setupStep === 'suhrn' ? { ceny:  (true) } : {};
    return { type: 'save', settings: setupDraft(s), extra: { setupStep: null, setupReturn: null, setupLink: '' }, ...ceny };
}

function stepAction(s) {
    if (!setupReady(s) || !s.setupStep) return null;
    if (s.setupReturn === 'suhrn') return { type: 'back', patch: { setupStep: 'suhrn', setupReturn: null } };
    if (isWelcome(s, s.setupStep)) return { type: 'site', site: s.settingsDraft.site, extra: { setupStep: 'panel' } };
    if (s.known === 'poloha' && s.setupReturn === 'prehlad')
        return { type: 'site', site: s.settingsDraft.site, extra: { setupStep: null } };
    if (s.setupReturn === 'prehlad' || s.setupStep === 'suhrn') return ulozenie(s);
    if (s.setupStep === 'odkaz') return acceptLink(s);
    const place = nextSetupPlace(
        { step: s.setupStep, roof: s.setupRoof },
        s.settingsDraft.plant.strings.length,
        tariffKind(s.settingsDraft.tariff),
    );
    return place && { type: 'patch', patch: { setupStep: place.step, setupRoof: place.roof } };
}

const MERANIE_BACK = {
    znacka: () => 'meranie',
    sposob: () => 'znacka',
    pripoj: (s) => {
        const z = znackaOf(s.setupZnacka);
        return z && sposobyOf(z).length > 1 ? 'sposob' : 'znacka';
    },
};

export function backAction(s) {
    const meranie = MERANIE_BACK[ (s.setupStep)];
    if (meranie) return { type: 'back', patch: { setupStep: meranie(s) } };
    if (!s.setupStep || s.setupReturn === 'prehlad' || s.setupStep === 'start' || (s.known === 'nic' && s.setupStep === 'odkaz'))
        return closeAction(s);
    const place = prevSetupPlace(
        { step: s.setupStep, roof: s.setupRoof },
        s.settingsDraft.plant.strings.length,
        tariffKind(s.settingsDraft.tariff),
    );
    return place && { type: 'back', patch: { setupStep: place.step, setupRoof: place.roof } };
}

export function skipAction(s) {
    if (s.known !== 'nic' || !setupReady(s)) return null;
    return { type: 'site', site: s.settingsDraft.site, extra: { setupStep: null } };
}
