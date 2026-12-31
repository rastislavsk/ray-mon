import { behyVeci, beziaci, nastav, navrhBehu, vratBehy, zoZvysku, zrus } from '../shared/bezi.js';
import { BEZI, BOJLER_ULOZENE_MS } from '../shared/config.js';
import { localDateKey, localMinutes } from '../shared/solar.js';
import { rytmusSBojlerom } from '../shared/zdroje.js';
import { zladBehy } from './bezi-spolocne.js';
import { ulozRezimBojlera } from './data.js';
import { zmenOznam, zmenOznamAuta } from './oznam-domacnosti.js';
import { zapisVetranie } from './vetranie.js';
import { objednajKoniec } from './koniec.js';
import { stepBack } from './nav-back.js';
import { klucOkna } from '../shared/nastavenie-zasuvky.js';
import { initSheet } from './sheet.js';
import { hsNaRgb, rgbNaHs } from '../shared/svetlo.js';
import { obnovSvetlo, sledujSvetlo, zmenSvetlo } from './svetlo.js';
import { obnovIzbu } from './izba.js';
import { obnovVonku, sledujVonku } from './vonku.js';
import { panelChange } from './state.js';
import { loadRytmus, saveBezi, saveRytmus } from './storage.js';

export function initTeraz(store, dom, refresh) {
    dom.tzScena.addEventListener('click', () => {
        if (!dom.tzScena.hasAttribute('data-vonku')) return otvorTok(store, dom);
        store.setState({ tzChip: 'vonku', panel: 'terazky' });
        void obnovVonku(store);
    });
    dom.tzElektraren.addEventListener('click', () => otvorTok(store, dom));
    initSheet(dom.tzVonkuSheet, () => stepBack(store, { tzChip: null }));
    sledujVonku(store);
    dom.tzTok.addEventListener('click', () => otvorTok(store, dom));
    initSvetlo(store, dom);
    dom.tzHrebenDni.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-den]') : null;
        if (btn instanceof HTMLElement) store.setState({ tzDen: Number(btn.dataset.den), panel: 'terazky' });
    });
    dom.tzCo.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-vec]') : null;
        if (btn instanceof HTMLElement && btn.dataset.vec)
            store.setState({ tzVec: btn.dataset.vec, panel: 'terazky', bojlerRezim: null, vecNavrh: null });
    });
    initSheet(dom.tzVecSheet, () => stepBack(store, { tzVec: null }));
    initNastavenie(store, dom);
    initSheet(dom.tzBojlerSheet, () => stepBack(store, { tzVec: null }));
    dom.tzBojlerRezim.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-bojler-rezim]') : null;
        if (btn instanceof HTMLElement) zmenRezim(store, btn.dataset.bojlerRezim === 'rucne');
    });
    dom.tzBojlerOznam.addEventListener('click', () => zmenOznam(store, 'bojler', !store.get().bojlerOznam));
    dom.tzBojlerTerminOznam.addEventListener('click', () => zmenOznam(store, 'termin', !store.get().bojlerTerminOznam));
    dom.tzBojlerVarBtn.addEventListener('click', () =>
        store.setState({ ...panelChange(store.get().panel, 'nastavenie'), nsOpen: 'doma', appSheet: 'bojler' }),
    );
    dom.tzVecOznam.addEventListener('click', () => zmenOznam(store, 'zasuvka', !store.get().zasuvkaOznam));
    initSheet(dom.tzAutoSheet, () => stepBack(store, { tzVec: null }));
    initSheet(dom.tzKlimaSheet, () => stepBack(store, { tzVec: null }));
    dom.tzVetranieBtn.addEventListener('click', () => {
        const bezi = (store.get().klima?.vetranie ?? []).some((x) => x.b !== null);
        zapisVetranie(store, { co: bezi ? 'skonci' : 'zacni' });
    });
    dom.tzVetranieCaka.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-vt]') : null;
        if (!(btn instanceof HTMLElement)) return;
        zapisVetranie(store, { co: 'odpoved', id: Number(btn.dataset.vt), ano: btn.dataset.ano === 'true' });
    });
    dom.tzVetranieOznam.addEventListener('click', () => zmenOznam(store, 'vetranie', !store.get().vetranieOznam));
    initSheet(dom.tzZasuvkySheet, () => stepBack(store, { tzVec: klucOkna(store.get().tzVec) ? 'zasuvky' : null }));
    dom.tzZasuvkyZoznam.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-zv]') : null;
        if (btn instanceof HTMLElement && btn.dataset.zv) store.setState({ tzVec: btn.dataset.zv });
    });
    dom.tzAutoOznamZ.addEventListener('click', () => zmenOznamAuta(store, 'z', !store.get().autoOznam.z));
    dom.tzAutoOznamK.addEventListener('click', () => zmenOznamAuta(store, 'k', !store.get().autoOznam.k));
    initSheet(dom.tzTokSheet, () => stepBack(store, { tzChip: null }));
    dom.tzRetry.addEventListener('click', () => {
        store.setState({ loading: true });
        refresh({ skus: true });
    });
}

const dnes = (s, now) => ({ d: localDateKey(now, s.site.timezone), nowMin: localMinutes(now, s.site.timezone) });

function initNastavenie(store, dom) {
    dom.tzVecZapol.addEventListener('click', () => {
        const s = store.get();
        const id = s.tzVec;
        if (!id) return;
        const { d, nowMin } = dnes(s, new Date());
        const b = navrhBehu(s.bezi ?? [], id, d, nowMin);
        store.setState({ vecNavrh: { id, min: zoZvysku(id) ? b.k - nowMin : b.m } });
    });
    for (const el of [dom.tzVecKh, dom.tzVecKm]) initKoleso(store, dom, el);
    dom.tzVecOd.addEventListener('input', () => {
        const [h, m] = dom.tzVecOd.value.split(':').map(Number);
        const id = store.get().tzVec;
        if (id && Number.isInteger(h) && Number.isInteger(m)) store.setState({ vecNavrh: { id, min: h * 60 + m } });
    });
    dom.tzVecOk.addEventListener('click', () => {
        const s = store.get();
        const id = s.tzVec;
        if (!id) return;
        const min = s.vecNavrh?.id === id ? s.vecNavrh.min : null;
        const { d, nowMin } = dnes(s, new Date());
        hotovo(store, id, (list, den, m) => nastav(list, id, den, m, min), !beziaci(s.bezi ?? [], id, d, nowMin));
    });
    dom.tzVecZrus.addEventListener('click', () => {
        const id = store.get().tzVec;
        if (id) hotovo(store, id, (list, d, nowMin) => zrus(list, id, d, nowMin), false);
    });
    dom.vecBublinaVrat.addEventListener('click', () => {
        const b = store.get().vecBublina;
        if (!b) return;
        clearTimeout(bublinaTimer);
        store.setState({ vecBublina: null });
        zapis(store, b.id, (list) => vratBehy(list, b.id, b.d, b.behy));
    });
}

const KOLESO_TICHO_MS = 150;

function initKoleso(store, dom, el) {
    let ticho;
    const hodnota = ( k) => Number(k.getAttribute('aria-valuenow'));
    const nastavKoleso = (v) => {
        const id = store.get().tzVec;
        if (!id) return;
        const x = Math.max(0, Math.min(Number(el.getAttribute('aria-valuemax')), v));
        const [h, m] = el === dom.tzVecKh ? [x, hodnota(dom.tzVecKm)] : [hodnota(dom.tzVecKh), x];
        store.setState({ vecNavrh: { id, min: h * 60 + m } });
    };
    el.addEventListener(
        'scroll',
        () => {
            clearTimeout(ticho);
            const krok = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetHeight : 0;
            if (!krok || Math.abs(el.scrollTop - hodnota(el) * krok) <= 1) {
                delete el.dataset.toci;
                return;
            }
            el.dataset.toci = '1';
            ticho = setTimeout(() => {
                delete el.dataset.toci;
                nastavKoleso(Math.round(el.scrollTop / krok));
            }, KOLESO_TICHO_MS);
        },
        { passive: true },
    );
    el.addEventListener('click', (e) => {
        const i = e.target instanceof Element ? [...el.children].indexOf(e.target) : -1;
        if (i >= 0) nastavKoleso(i);
    });
    el.addEventListener('keydown', (e) => {
        const o =  ({ ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 })[e.key];
        if (!o) return;
        e.preventDefault();
        nastavKoleso(hodnota(el) + o);
    });
}

let bublinaTimer;

function hotovo(store, id, zmena, pytaj) {
    const s = store.get();
    const { d, nowMin } = dnes(s, new Date());
    const behy = behyVeci(s.bezi ?? [], id, d);
    const po = zapis(store, id, (list) => zmena(list, d, nowMin), pytaj);
    const novy = po.find((z) => z.id === id && z.d === d && !behy.includes(z)) ?? null;
    stepBack(store, { tzVec: null });
    const b = { id, d, behy, k: novy ? novy.k : null };
    store.setState({ vecBublina: b, vecNavrh: null, koniecOznam: null });
    clearTimeout(bublinaTimer);
    bublinaTimer = setTimeout(() => {
        if (store.get().vecBublina === b) store.setState({ vecBublina: null });
    }, BEZI.bublinaMs);
}

function zapis(store, id, zmena, pytaj = false) {
    const s = store.get();
    const now = new Date();
    const { d } = dnes(s, now);
    const bezi = zmena(s.bezi ?? []);
    saveBezi(bezi, d);
    store.setState({ bezi, now });
    objednajKoniec(store, id, pytaj);
    void zladBehy(store, { id, d });
    return bezi;
}

function otvorTok(store, dom) {
    if (dom.tzScena.hasAttribute('data-elektromer')) return store.setState({ stavTip: true, panel: 'terazky' });
    store.setState(dom.tzScena.hasAttribute('data-tok') ? { tzChip: 'tok', panel: 'terazky' } : { panel: 'terazky' });
}

function initSvetlo(store, dom) {
    dom.tzDom.addEventListener('click', () => {
        store.setState({ tzChip: 'svetlo', panel: 'terazky', svetloChyba: false });
        void obnovSvetlo(store);
        void obnovIzbu(store);
    });
    initSheet(dom.tzSvetloSheet, () => stepBack(store, { tzChip: null }));
    sledujSvetlo(store);
    const sv = () => store.get().svetlo ?? null;
    const farba = (h, sat) => {
        const s = sv();
        if (s) zmenSvetlo(store, { mode: 'rgb', rgb: hsNaRgb((h + 360) % 360, Math.min(1, Math.max(0, sat))), jas: s.jas });
    };
    dom.tzSvetloRezim.addEventListener('click', (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[data-svetlo-rezim]') : null;
        const s = sv();
        if (!(btn instanceof HTMLElement) || !s) return;
        zmenSvetlo(
            store,
            btn.dataset.svetloRezim === 'cct' ? { mode: 'cct', ct: s.ct, jas: s.jas } : { mode: 'rgb', rgb: s.rgb, jas: s.jas },
        );
    });
    const kruh = dom.tzSvetloKruh;
    const zKruhu = (e) => {
        const b = kruh.getBoundingClientRect();
        const dx = ((e.clientX - b.left) / b.width) * 2 - 1;
        const dy = ((e.clientY - b.top) / b.height) * 2 - 1;
        farba((Math.atan2(dx, -dy) * 180) / Math.PI, Math.hypot(dx, dy));
    };
    kruh.addEventListener('pointerdown', (e) => {
        if (kruh.getAttribute('aria-disabled') === 'true') return;
        kruh.setPointerCapture(e.pointerId);
        zKruhu(e);
    });
    kruh.addEventListener('pointermove', (e) => {
        if (kruh.hasPointerCapture(e.pointerId)) zKruhu(e);
    });
    kruh.addEventListener('keydown', (e) => {
        const s = sv();
        const krok = { ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
        if (!s || !krok || kruh.getAttribute('aria-disabled') === 'true') return;
        e.preventDefault();
        const hs = rgbNaHs(s.rgb);
        farba(hs.h + krok[0], hs.s + krok[1]);
    });
    dom.tzSvetloCt.addEventListener('input', () => {
        const s = sv();
        if (s) zmenSvetlo(store, { mode: 'cct', ct: Number(dom.tzSvetloCt.value), jas: s.jas });
    });
    dom.tzSvetloJas.addEventListener('input', () => {
        const s = sv();
        const jas = Number(dom.tzSvetloJas.value);
        if (s) zmenSvetlo(store, s.mode === 'cct' ? { mode: 'cct', ct: s.ct, jas } : { mode: 'rgb', rgb: s.rgb, jas });
    });
}

let ulozeneTimer;

async function zmenRezim(store, rucne) {
    const { zdroj, bojler, bojlerRezim } = store.get();
    if (!zdroj || !bojler || bojler.rucne === rucne || bojlerRezim === 'uklada') return;
    store.setState({ bojler: { ...bojler, rucne }, bojlerRezim: 'uklada' });
    const r = await ulozRezimBojlera(zdroj.pecat, rucne);
    const teraz = store.get().bojler;
    if (!r) {
        store.setState({ bojler: teraz && { ...teraz, rucne: !rucne }, bojlerRezim: 'chyba' });
        return;
    }
    const novy = r.bojler ?? teraz;
    const rytmus = novy && rytmusSBojlerom(loadRytmus(), zdroj, novy);
    if (rytmus) saveRytmus(rytmus);
    store.setState({ bojler: novy, bojlerRezim: 'ulozene' });
    clearTimeout(ulozeneTimer);
    ulozeneTimer = setTimeout(() => {
        if (store.get().bojlerRezim === 'ulozene') store.setState({ bojlerRezim: null });
    }, BOJLER_ULOZENE_MS);
}
