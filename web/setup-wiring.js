import { RING, minutesFromAngle } from '../shared/chart-model.js';
import { SEARCH_DEBOUNCE_MS, TARIFF_LIMITS } from '../shared/config.js';
import { checkSettings, typicalSettings } from '../shared/settings.js';
import * as flow from '../shared/setup-flow.js';
import { pripojZdroj, searchPlaces } from './data.js';
import { dalsiRytmus, novePripojenie, odberZoZdroja } from '../shared/zdroje.js';
import { localDateKey } from '../shared/solar.js';
import { potvrdCeny } from '../shared/tarifa-pripomienka.js';
import { bezCasti, castiNahrad, vyriesene } from '../shared/oprava.js';
import { loadRytmus, saveNahrady, savePripojPamat, saveRytmus, saveSettings, saveSite } from './storage.js';
import { zmenaElektrarne } from './oznam-domacnosti.js';

function numberOf(input) {
    const text = input.value.trim().replace(',', '.');
    return text === '' ? NaN : Number(text);
}

function switchPlant(store, next, known, refresh, extra) {
    store.setState({
        site: next.site,
        plant: next.plant,
        tariff: next.tariff,
        zdroj: next.zdroj,
        known,
        pv: null,
        forecast: null,
        loading: true,
        now: new Date(),
        ...extra,
    });
    refresh();
}

export function applySettings(store, next, refresh, extra = {}, krok = null) {
    if (checkSettings(next).errors.length) return;
    if (!saveSettings(next)) {
        store.setState({ settingsNote: 'Uložiť sa nepodarilo. Prehliadač možno nepovoľuje ukladanie dát.' });
        return;
    }
    const s = store.get();
    const nahrady = bezCasti(s.nahrady, vyriesene(s.zachranene ? { site: s.site, ...s.zachranene } : flow.savedSettings(s), next, krok));
    if (castiNahrad(s.nahrady).length) saveNahrady(nahrady);
    const pv = flow.pripojenePv(s, next.zdroj);
    if (next.zdroj && pv) saveRytmus(dalsiRytmus(loadRytmus(), next.zdroj, new Date(pv.updatedAt), pv));
    switchPlant(store, next, 'elektraren', refresh, {
        settingsDraft: next,
        settingsNote: 'Uložené. Prepočítavam predpoveď.',
        settingsRev: store.get().settingsRev + 1,
        setupKwp: null,
        setupLive: !!next.zdroj,
        zachranene: null,
        nahrady,
        opravaBublina: null,
        pv,
        ...(novePripojenie(store.get().zdroj, next.zdroj) ? { meranieBublina: 'pripojene' } : {}),
        ...extra,
    });
    zmenaElektrarne( (store), s.zdroj);
}

function ulozPolohu(store, site, refresh, extra) {
    const { zachranene } = store.get();
    if (zachranene) applySettings(store, { site, ...zachranene }, refresh, { ...extra, setupStep: null, setupReturn: null }, 'lokalita');
    else applySite(store, site, refresh, extra);
}

function applySite(store, site, refresh, extra) {
    saveSite(site);
    switchPlant(store, typicalSettings(site), 'poloha', refresh, { setupReturn: null, settingsNote: '', ...extra });
}

export function runSetupAction(store, app, action) {
    if (!action) return;
    if (action.type === 'back') app.back(action.patch);
    else if (action.type === 'patch') store.setState(action.patch);
    else if (action.type === 'site') ulozPolohu(store, action.site, app.refresh, action.extra);
    else {
        const s = store.get();
        const krok = s.setupReturn === 'prehlad' ? s.setupStep : null;
        applySettings(store, action.ceny ? sPotvrdenymiCenami(action.settings) : action.settings, app.refresh, action.extra, krok);
    }
}

function sPotvrdenymiCenami(s) {
    const dnes = localDateKey(new Date(), s.site.timezone);
    return { ...s, tariff: potvrdCeny(s.tariff, dnes, odberZoZdroja(s.tariff, s.zdroj, dnes)) };
}

function placeSearch(store) {
    let timer;
    let lastId = 0;
    return ( query) => {
        clearTimeout(timer);
        const id = ++lastId;
        if (query.length < 2) return store.setState({ geo: { status: 'idle', results: [] } });
        timer = setTimeout(async () => {
            store.setState({ geo: { status: 'loading', results: [] } });
            try {
                const results = await searchPlaces(query);
                if (id === lastId) store.setState({ geo: { status: 'done', results } });
            } catch {
                if (id === lastId) store.setState({ geo: { status: 'error', results: [] } });
            }
        }, SEARCH_DEBOUNCE_MS);
    };
}

async function pripoj(store) {
    const s = store.get();
    if (s.setupPripoj.status === 'loading' || !flow.udajeReady(s)) return;
    const sposob = s.setupSposob;
    store.setState(flow.pripojStart());
    if (s.zdroj) saveRytmus(dalsiRytmus(loadRytmus(), s.zdroj, new Date(), null));
    const res = await pripojZdroj(sposob, s.setupUdaje, undefined, s.setupObnova && s.zdroj ? s.zdroj.pecat : '');
    const patch = flow.pripojDone(store.get(), sposob, res);
    if (!patch) return;
    store.setState(patch);
    if (patch.setupPamat && patch.setupPamat !== s.setupPamat) savePripojPamat(patch.setupPamat);
}

function copyMessage(btn) {
    const text = btn.dataset.setupCopy || '';
    const label = btn.textContent;
    navigator.clipboard
        ?.writeText(text)
        .then(() => {
            btn.textContent = 'Skopírované';
            setTimeout(() => (btn.textContent = label), COPY_DONE_MS);
        })
        .catch(() => {});
}

const COPY_DONE_MS = 2000;

const PAINT_REACH = { in: 46, out: 30 };

function initRingPaint(store, ring) {
    const viewW = Number((ring.getAttribute('viewBox') || '').split(' ')[2]);
     let last = null;
    const slotAt = (e) => {
        const box = ring.getBoundingClientRect();
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const dist = (Math.hypot(dx, dy) * viewW) / box.width;
        if (dist < RING.rDay - PAINT_REACH.in || dist > RING.rDay + PAINT_REACH.out) return null;
        return Math.floor(minutesFromAngle(dx, dy) / TARIFF_LIMITS.stepMin);
    };
    const paint = (slot) => {
        store.setState(flow.paintRing(store.get(), last ?? slot, slot));
        last = slot;
    };
    ring.addEventListener('pointerdown', (e) => {
        const pe =  (e);
        const slot = slotAt(pe);
        if (slot === null) return;
        e.preventDefault();
        ring.setPointerCapture(pe.pointerId);
        last = null;
        paint(slot);
    });
    ring.addEventListener('pointermove', (e) => {
        if (last === null) return;
        const slot = slotAt( (e));
        if (slot !== null && slot !== last) paint(slot);
    });
    const end = () => (last = null);
    ring.addEventListener('pointerup', end);
    ring.addEventListener('pointercancel', end);
}

const zdrojActions = (app) => [
    ['[data-setup-zmen]', () => flow.changeZdroj()],
    ['[data-setup-odhad]', () => flow.noZdroj()],
    ['[data-setup-znova]', (_, s) => flow.zdrojZnova(s)],
    ['[data-pristup-skus]', () => void app.refresh({ skus: true })],
];

function clickActions(store, app, f) {
    const run = ( a) => runSetupAction(store, app, a);
    const num = ( v) => Number(v);
    return [
        ['#wz-next', (_, s) => run(flow.nextAction(s))],
        ['#wz-back', (_, s) => run(flow.backAction(s))],
        ['#wz-close', (_, s) => run(flow.closeAction(s))],
        ['[data-setup-go]', (el, s) => (el.dataset.setupGo === 'odkaz' ? flow.openLink(s) : flow.setupStart(s))],
        ['[data-setup-restart]', (_, s) => flow.restartSetup(s)],
        [
            '[data-setup-later]',
            (_, s) => {
                const a = flow.skipAction(s);
                if (a && a.type === 'site') ulozPolohu(store, a.site, app.refresh, { ...app.skip(), ...a.extra });
            },
        ],
        ['[data-setup-edit]', (el, s) => flow.stepEdit(s, el.dataset.setupEdit || '', s.setupStep === null)],
        ['[data-setup-tab]', (el) => ({ setupStep:  (el.dataset.setupTab) })],
        ['[data-geo]', (el, s) => flow.pickPlace(s, num(el.dataset.geo))],
        ['[data-setup-wpmode]', (el, s) => flow.pickWpMode(s, el.dataset.setupWpmode || '')],
        ['[data-setup-wp]', (el, s) => flow.pickWp(s, el.dataset.setupWp || '')],
        ['[data-setup-ac]', (el, s) => flow.pickAc(s, el.dataset.setupAc || '')],
        ['[data-setup-az]', (el, s) => flow.setAzimuth(s, num(el.dataset.setupAz))],
        ['[data-setup-tilt]', (el, s) => flow.setTilt(s, num(el.dataset.setupTilt), true)],
        ['[data-setup-step]', (el, s) => flow.stepPanels(s, num(el.dataset.setupStep))],
        ['[data-setup-roof-edit]', (el) => ({ setupStep: 'smer', setupRoof: num(el.dataset.setupRoofEdit) })],
        ['[data-setup-roof-del]', (el, s) => flow.deleteRoof(s, num(el.dataset.setupRoofDel))],
        ['#wz-roof-add', (_, s) => flow.addRoof(s)],
        ['[data-setup-live]', (el) => ({ setupLive: el.dataset.setupLive === 'yes' })],
        ['[data-setup-znacka]', (el, s) => flow.pickZnacka(s, el.dataset.setupZnacka || '')],
        ['[data-setup-sposob]', (el, s) => flow.pickSposob(s, el.dataset.setupSposob || '')],
        ['[data-setup-stanica]', (el, s) => flow.pickStanica(s, num(el.dataset.setupStanica))],
        ...zdrojActions(app),
        ['[data-setup-copy]', (el) => copyMessage(el)],
        ['#wz-pripojit', () => void pripoj(store)],
        ['[data-setup-kind]', (el, s) => flow.pickKind(s, el.dataset.setupKind || '')],
        [
            '[data-setup-level]',
            (el, s) =>
                flow.setLevel(
                    s,
                    el.dataset.setupBand || '',
                     (el.dataset.setupLevel),
                ),
        ],
        ['[data-setup-band-del]', (el, s) => flow.deleteBand(s, el.dataset.setupBandDel || '')],
        ['#wz-band-add', (_, s) => flow.addBand(s)],
        ['[data-setup-sched-edit]', (el) => ({ setupSched: num(el.dataset.setupSchedEdit), setupStep: 'rozvrh' })],
        ['[data-setup-sched]', (el) => ({ setupSched: num(el.dataset.setupSched) })],
        ['[data-setup-brush]', (el) => ({ setupBrush: el.dataset.setupBrush || null })],
        ['[data-setup-tpl]', (el, s) => flow.applyTemplate(s, el.dataset.setupTpl || '')],
        ['[data-setup-run-del]', (el, s) => flow.deleteRun(s, num(el.dataset.setupRunDel))],
        ['#wz-ival-set', (_, s) => flow.setRun(s, Number(f.wzIvalFrom.value), Number(f.wzIvalTo.value), f.wzIvalBand.value)],
        ['[data-setup-exc]', (el, s) => flow.toggleException(s, el.dataset.setupExc || '')],
        ['[data-setup-month]', (el, s) => flow.toggleMonth(s, num(el.dataset.setupMonth))],
        ['[data-setup-cur]', (el, s) => flow.setCurrency(s, el.dataset.setupCur || '')],
        ['[data-setup-prebytok]', (el, s) => flow.setPrebytok(s, el.dataset.setupPrebytok || '')],
        ['[data-setup-autolevels]', (_, s) => flow.applyAutoLevels(s)],
    ];
}

function inputActions(f, search) {
    const coords = ( _,  s) => {
        const { lat, lon } = flow.suradniceZ(f.wzLat.value) ?? { lat: numberOf(f.wzLat), lon: numberOf(f.wzLon) };
        return flow.setCoords(s, lat, lon, Intl.DateTimeFormat().resolvedOptions().timeZone);
    };
    const pairs = [
        [f.wzLink, (t) => ({ setupLink: t.value })],
        [f.wzPlace, (t) => search(t.value.trim())],
        [f.wzLat, coords],
        [f.wzLon, coords],
        [f.wzWp, (t, s) => flow.typeWp(s, numberOf(t))],
        [f.wzKwp, (t) => ({ setupKwp: numberOf(t) })],
        [f.wzTilt, (t, s) => flow.setTilt(s, Number(t.value), false)],
        [f.wzPanels, (t, s) => flow.setPanels(s, numberOf(t))],
        [f.wzAc, (t, s) => flow.typeAc(s, numberOf(t))],
    ];
    return new Map(pairs);
}

function tariffInput(t, s) {
    if (t.dataset.setupPole) return flow.setPole(s, t.dataset.setupPole, t.value);
    if (t.dataset.setupBandName) return flow.setBandName(s, t.dataset.setupBandName, t.value);
    if (t.dataset.setupKomodita) return flow.setKomodita(s, t.dataset.setupKomodita, numberOf(t));
    if (t.dataset.setupZlozka)
        return flow.setZlozka(s,  (t.dataset.setupZlozka), numberOf(t));
    if (t.dataset.setupRok) {
        const text = t.value.replace(/\s/g, '').replace(',', '.');
        return flow.setOdberRok(s,  (t.dataset.setupRok), text === '' ? NaN : Number(text));
    }
    if ('setupZuctovanie' in t.dataset) return flow.setZuctovanie(s, t.value);
    return null;
}

function onCompassKey(store, f, e) {
    const btn =  (e.target);
    if (!btn.closest || !btn.closest('.dir-btn')) return;
    const turn =  ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 })[e.key];
    if (!turn) return;
    e.preventDefault();
    store.setState(flow.turnCompass(store.get(), turn));
    const on = f.wzCompass.querySelector('.dir-btn.on');
    if (on instanceof HTMLElement) on.focus();
}

export function initSetupWiring(store, app, f) {
    const clicks = clickActions(store, app, f);
    const inputs = inputActions(f, placeSearch(store));
    f.root.addEventListener('click', (e) => {
        const target =  (e.target);
        for (const [selector, act] of clicks) {
            const el = target.closest(selector);
            if (!(el instanceof HTMLElement) || !f.root.contains(el)) continue;
            const patch = act(el, store.get());
            if (patch) store.setState(patch);
            return;
        }
    });
    f.root.addEventListener('input', (e) => {
        const t =  (e.target);
        const act = inputs.get(t);
        const patch = act ? act(t, store.get()) : tariffInput(t, store.get());
        if (patch) store.setState(patch);
    });
    f.wzLat.addEventListener('change', () => {
        if (flow.suradniceZ(f.wzLat.value)) store.setState({ settingsRev: store.get().settingsRev + 1 });
    });
    f.root.addEventListener('keydown', (e) => onCompassKey(store, f, e));
    initRingPaint(store, f.wzTariffRing);
}
