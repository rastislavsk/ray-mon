import { RADAR } from '../shared/config.js';
import { hraniceOblasti } from '../shared/radar-data.js';
import { upravStyl } from '../shared/radar.js';

let kniznica = null;

function nacitajKniznicu() {
    const hotova =  (window).maplibregl;
    if (hotova) return Promise.resolve(hotova);
    kniznica ??= new Promise((res, rej) => {
        const { js, jsHash, css, cssHash } = RADAR.maplibre;
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = css;
        l.integrity = cssHash;
        l.crossOrigin = 'anonymous';
        document.head.append(l);
        const s = document.createElement('script');
        s.src = js;
        s.integrity = jsHash;
        s.crossOrigin = 'anonymous';
        s.onload = () => res( (window).maplibregl);
        s.onerror = () => {
            kniznica = null;
            l.remove();
            s.remove();
            rej(new Error('MapLibre'));
        };
        document.head.append(s);
    });
    return kniznica;
}

async function styl() {
    try {
        const r = await fetch(RADAR.styl);
        if (r.ok) return upravStyl(await r.json());
    } catch {
    }
    return { version: 8, sources: {}, layers: [] };
}

export async function vytvorMapu(prvok, poloha, vrstva, oblast) {
    const maplibregl = await nacitajKniznicu();
    const map = new maplibregl.Map({
        container: prvok,
        style: await styl(),
        center: [poloha.lon, poloha.lat],
        zoom: RADAR.zoom,
        maxBounds: hraniceOblasti(oblast),
        maxZoom: 10,
        attributionControl: { compact: true, customAttribution: RADAR.zdroj },
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        renderWorldCopies: false,
    });
    map.touchZoomRotate.disableRotation();
    await new Promise((res) => map.once('load', res));
    const prvyNapis = map.getStyle().layers.find(( l) => l.type === 'symbol')?.id;
    map.addLayer(vrstva, prvyNapis);
    const zdroje = prvok.querySelector('.maplibregl-ctrl-attrib');
    zdroje?.removeAttribute('open');
    zdroje?.classList.remove('maplibregl-compact-show');
    const bod = document.createElement('div');
    bod.className = 'rd-doma';
    new maplibregl.Marker({ element: bod }).setLngLat([poloha.lon, poloha.lat]).addTo(map);
    return map;
}
