import { RADAR, WORKER_RADAR_URL } from '../shared/config.js';
import { blokyParam, radarBloky } from '../shared/radar-data.js';
import { obnovitRadar, radarTag, radarTerazCasy } from '../shared/radar.js';

let pokus = { at: 0, site:  (null) };

async function najnovsia(casy, param) {
    for (const at of casy) {
        const r = await fetch(`${WORKER_RADAR_URL}${radarTag(at)}?b=${param}`, { signal: AbortSignal.timeout(RADAR.terazCakanieMs) });
        if (r.ok) return { at, buf: await r.arrayBuffer() };
        if (r.status !== 404) return null;
    }
    return null;
}

async function spocitaj(buf, bloky, { lat, lon }) {
    const w = new Worker(new URL('./radar-vypocet.js', import.meta.url), { type: 'module' });
    try {
        return await new Promise((res, rej) => {
            setTimeout(() => rej(new Error('radar')), RADAR.terazCakanieMs);
            w.onmessage = ({ data }) => (data.druh === 'teraz' ? res(data.bajt) : rej(new Error(data.sprava)));
            w.onerror = () => rej(new Error('radar'));
            w.postMessage({ druh: 'teraz', buf, bloky, site: { lat, lon } }, [buf]);
        });
    } finally {
        w.terminate();
    }
}

export async function obnovRadarTeraz(store) {
    const { site, liveSky, radarTeraz } = store.get();
    const bloky = liveSky ? radarBloky(site.lat, site.lon) : null;
    if (!bloky) return;
    const now = Date.now();
    const mam = radarTeraz && radarTeraz.lat === site.lat && radarTeraz.lon === site.lon ? radarTeraz.at : 0;
    const cas = mam ? obnovitRadar(mam, pokus.at, now) : pokus.site !== site || now - pokus.at >= RADAR.krokMin * 60000;
    if (!cas) return;
    pokus = { at: now, site };
    try {
        const s = await najnovsia(radarTerazCasy(mam, now), blokyParam(bloky));
        if (!s) return;
        const bajt = await spocitaj(s.buf, bloky, site);
        if (store.get().site === site) store.setState({ radarTeraz: { at: s.at, bajt, lat: site.lat, lon: site.lon } });
    } catch {
    }
}
