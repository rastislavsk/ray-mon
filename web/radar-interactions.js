import { RADAR } from '../shared/config.js';
import { dalsiaRychlost } from '../shared/prehravanie.js';
import { RADAR_ROZSAHY } from '../shared/radar.js';
import { RadarHrac } from './radar-hrac.js';

export function initRadar(store, dom) {
    const hrac = new RadarHrac(store, dom);

    store.subscribe((s, prev) => {
        const tu = s.panel === 'radar';
        if (tu && prev.panel !== 'radar') hrac.otvor();
        else if (!tu && s.radarHra) store.setState({ radarHra: false });
        if (s.radarHra !== prev.radarHra) hrac.hra();
        if (s.radarRozsah !== prev.radarRozsah) hrac.zmenRozsah();
        if (s.radarOblaky !== prev.radarOblaky) hrac.krasli();
    });

    if (store.get().panel === 'radar') hrac.otvor();

    dom.rdOblaky.addEventListener('click', () => store.setState({ radarOblaky: !store.get().radarOblaky }));
    dom.rdHraj.addEventListener('click', () => store.setState({ radarHra: !store.get().radarHra }));
    dom.rdRychlost.addEventListener('click', () => store.setState({ rychlost: dalsiaRychlost(store.get().rychlost) }));
    dom.rdRozsahy.addEventListener('click', (e) => {
        const b =  (e.target).closest('button');
        const rozsah = RADAR_ROZSAHY.find((x) => x === b?.dataset.rozsah);
        if (rozsah) store.setState({ radarRozsah: rozsah });
    });
    dom.rdZnova.addEventListener('click', () => hrac.otvor());
    dom.rdBublinaOk.addEventListener('click', () => (store.get().radarZasek ? hrac.obnovRucne() : store.setState({ radarMeska: null })));
    dom.rdChvila.addEventListener('click', () => hrac.obnovRucne());

    const os = dom.rdOs;
    const posun = (e) => {
        const box = os.getBoundingClientRect();
        hrac.posun((e.clientX - box.left) / box.width);
    };
    os.addEventListener('pointerdown', (e) => {
        if (!store.get().radarHotovo) return;
        hrac.tahaj = true;
        os.setPointerCapture(e.pointerId);
        store.setState({ radarHra: false });
        posun(e);
    });
    os.addEventListener('pointermove', (e) => hrac.tahaj && posun(e));
    const pusti = () => {
        hrac.tahaj = false;
        hrac.prevezmi();
    };
    os.addEventListener('pointerup', pusti);
    os.addEventListener('pointercancel', pusti);
    os.addEventListener('keydown', (e) => {
        const smer = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!smer || !store.get().radarHotovo) return;
        e.preventDefault();
        store.setState({ radarHra: false });
        hrac.krok(smer);
    });
    new ResizeObserver(() => store.get().panel === 'radar' && hrac.kresliOs()).observe(os);
    strazObnovu(store, hrac);
}

function strazObnovu(store, hrac) {
    const naObrazovke = () => !document.hidden && store.get().panel === 'radar';
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && store.get().radarHra) store.setState({ radarHra: false });
        if (naObrazovke()) hrac.skusObnovit();
    });
    setInterval(() => naObrazovke() && hrac.skusObnovit(), RADAR.obnovaPokusMs);
}
