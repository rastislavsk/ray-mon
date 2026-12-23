import { radarModelUrl, radarSatelitUrl, RADAR, WORKER_RADAR_URL } from '../shared/config.js';
import { blokyParam, detailBody, modelBody, modelSnimky, satelitCasy } from '../shared/radar-data.js';
import { krokovMinulost, radarKrok, radarTag } from '../shared/radar.js';
import { loadRadarModel, saveRadarModel } from './storage.js';

const KROK_MS = RADAR.krokMin * 60000;

export const indexKroku = (ms) => Math.round(ms / KROK_MS);

export class RadarData {
     hotove = new Map();
     bezia = new Set();
     cakaju = new Map();
    dalsie = 0;
    modelAt = 0;
     modelBeh = null;
     pohybHotovy = null;
     modelHotovy = null;
     satelitHotove = new Set();
     satelitHotovy = null;

    constructor({ bloky, oblast, stred, naSnimku, naPohyb, naModel, naSatelit }) {
        this.oblast = oblast;
        this.stred = stred;
        this.param = blokyParam(bloky);
        this.modelWorker = new Worker(new URL('./radar-vypocet.js', import.meta.url), { type: 'module' });
        this.modelWorker.onmessage = ({ data: m }) => {
            if (m.druh === 'satelit') {
                this.satelitHotove.add(m.ms);
                return naSatelit(m.ms, m.w, m.h, m.f);
            }
            if (m.druh === 'satelit-hotovo') {
                this.satelitHotovy?.();
                this.satelitHotovy = null;
                return;
            }
            if (m.druh === 'model') naModel(m.model);
            this.modelHotovy?.();
            this.modelHotovy = null;
        };
        const sprava = ({ data: m }) => {
            if (m.druh === 'snimka') {
                this.hotove.set(m.index, m.f);
                this.spracovana(m.index);
                naSnimku(m.index, m.f);
            } else if (m.druh === 'pohyb') {
                if (m.bajty) naPohyb(m);
                this.hotovyPohyb();
            } else if (m.druh === 'chyba') {
                if (m.zdroj === 'pohyb') this.hotovyPohyb();
                else this.spracovana(m.index);
            }
        };
        this.vlakna = Array.from({ length: RADAR.vlakien }, () => {
            const w = new Worker(new URL('./radar-vypocet.js', import.meta.url), { type: 'module' });
            w.onmessage = sprava;
            w.postMessage({ druh: 'oblast', oblast });
            return w;
        });
    }

    zrus() {
        for (const w of [this.modelWorker, ...this.vlakna]) w.terminate();
    }

    spracovana(index) {
        this.bezia.delete(index);
        this.cakaju.get(index)?.hotovo();
        this.cakaju.delete(index);
    }

    hotovyPohyb() {
        this.pohybHotovy?.();
        this.pohybHotovy = null;
    }

    async stiahni(ms) {
        const r = await fetch(`${WORKER_RADAR_URL}${radarTag(ms)}?b=${this.param}`, { signal: AbortSignal.timeout(RADAR.stiahnutieMs) });
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`radar ${r.status}`);
        return r.arrayBuffer();
    }

    posli(ms, buf) {
        const index = indexKroku(ms);
        this.bezia.add(index);
        this.vlakna[this.dalsie].postMessage({ druh: 'snimka', index, buf }, [buf]);
        this.dalsie = (this.dalsie + 1) % this.vlakna.length;
        let hotovo = () => {};
         const slub = new Promise((res) => (hotovo = res));
        this.cakaju.set(index, { slub, hotovo });
    }

    async mas(t) {
        if (this.hotove.has(indexKroku(t))) return true;
        const buf = await this.stiahni(t);
        if (!buf) return false;
        this.posli(t, buf);
        return true;
    }

    async najnovsia(nowMs) {
        const prvy = radarKrok(nowMs);
        for (let i = 0; i < RADAR.pokusov; i++) {
            const t = prvy - i * KROK_MS;
            if (await this.mas(t)) return t;
        }
        for (let i = RADAR.pokusov; i <= krokovMinulost; i += RADAR.subezne) {
            const casy = Array.from({ length: Math.min(RADAR.subezne, krokovMinulost + 1 - i) }, (_, j) => prvy - (i + j) * KROK_MS);
            const su = await Promise.all(casy.map((t) => this.mas(t)));
            const k = su.indexOf(true);
            if (k >= 0) return casy[k];
        }
        return null;
    }

    async dopln(najnovsia) {
        const rad = Array.from({ length: krokovMinulost }, (_, i) => najnovsia - (i + 1) * KROK_MS).filter(
            (ms) => !this.hotove.has(indexKroku(ms)) && !this.bezia.has(indexKroku(ms)),
        );
        const stahuj = async () => {
            while (rad.length) {
                const ms =  (rad.shift());
                this.bezia.add(indexKroku(ms));
                const buf = await this.stiahni(ms).catch(() => null);
                if (buf) this.posli(ms, buf);
                else this.bezia.delete(indexKroku(ms));
            }
        };
        await Promise.all(Array.from({ length: RADAR.subezne }, stahuj));
        const n = indexKroku(najnovsia);
        await Promise.all([...this.cakaju.values()].map((c) => c.slub));
        for (const k of this.hotove.keys()) if (k < n - krokovMinulost - 1) this.hotove.delete(k);
        const krokov = 20 / RADAR.krokMin;
        const dvojice = [n, n - 2, n - 4].map((i) => [this.hotove.get(i - krokov), this.hotove.get(i)]).filter(([a, b]) => a && b);
        await new Promise((res) => {
            this.hotovyPohyb();
            this.pohybHotovy = () => res(undefined);
            this.vlakna[0].postMessage({ druh: 'pohyb', dvojice, krokov });
        });
    }

    nacitajSatelit(nowMs) {
        if (this.satelitHotovy) return Promise.resolve();
        const zoznam = satelitCasy(nowMs)
            .filter((ms) => !this.satelitHotove.has(ms))
            .map((ms) => ({ ms, url: radarSatelitUrl(this.oblast, ms) }));
        if (!zoznam.length) return Promise.resolve();
        return new Promise((res) => {
            this.satelitHotovy = () => res(undefined);
            this.modelWorker.postMessage({ druh: 'satelit', zoznam });
        });
    }

    spracujModel(model) {
        return new Promise((res) => {
            this.modelHotovy = () => res(undefined);
            this.modelWorker.postMessage({ druh: 'model', model });
        });
    }

    nacitajModel(nowMs) {
        if (this.modelBeh) return this.modelBeh;
        if (nowMs - this.modelAt < RADAR.modelObnovaMs) return Promise.resolve();
        this.modelBeh = this.stiahniModel(nowMs).finally(() => (this.modelBeh = null));
        return this.modelBeh;
    }

    async stiahniModel(nowMs) {
        const kluc = [this.oblast.x0, this.stred.lat, this.stred.lon].map((v) => v.toFixed(4)).join('|');
        const ulozeny = loadRadarModel(nowMs, kluc);
        if (ulozeny) {
            this.modelAt = ulozeny.at;
            return this.spracujModel(ulozeny.model);
        }
        this.modelAt = nowMs;
        const body = [...modelBody(this.oblast), ...detailBody(this.stred.lat, this.stred.lon).body];
         const vsetko = [];
        for (let i = 0; i < body.length; i += RADAR.modelBodovNaDopyt) {
            const url = radarModelUrl(body.slice(i, i + RADAR.modelBodovNaDopyt));
            const r = await fetch(url, { signal: AbortSignal.timeout(RADAR.stiahnutieMs) });
            if (!r.ok) throw new Error(`model ${r.status}`);
            vsetko.push(...[await r.json()].flat());
        }
        const snimky = modelSnimky(vsetko);
        if (!snimky) throw new Error('model');
        saveRadarModel(nowMs, kluc, snimky);
        await this.spracujModel(snimky);
    }
}
