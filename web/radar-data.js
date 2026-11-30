// Sťahovanie dát karty Radar. Najnovšia snímka ide prvá, aby bolo „Teraz“ hneď na displeji, staršie sa
// dopĺňajú popri tom. Výpočty robí Web Worker (web/radar-vypocet.js).

import { radarModelUrl, radarSatelitUrl, RADAR, WORKER_RADAR_URL } from '../shared/config.js';
import { blokyParam, detailBody, modelBody, modelSnimky, satelitCasy } from '../shared/radar-data.js';
import { krokovMinulost, radarKrok, radarTag } from '../shared/radar.js';
import { loadRadarModel, saveRadarModel } from './storage.js';

const KROK_MS = RADAR.krokMin * 60000;

/** Index snímky je čas v krokoch od začiatku epochy. @param {number} ms */
export const indexKroku = (ms) => Math.round(ms / KROK_MS);

export class RadarData {
    /** @type {Set<number>} */ hotove = new Set();
    /** @type {Set<number>} */ bezia = new Set();
    modelAt = 0;
    /** @type {Promise<void> | null} práve bežiace sťahovanie modelu */ modelBeh = null;
    /** @type {(() => void) | null} */ pohybHotovy = null;
    /** @type {(() => void) | null} */ modelHotovy = null;
    /** @type {Set<number>} časy snímok satelitu, ktoré už prišli */ satelitHotove = new Set();
    /** @type {(() => void) | null} */ satelitHotovy = null;

    /**
     * `stred` je poloha z Nastavenia, okolo nej je detail modelu.
     * @param {{ bloky: Array<{ row: number, col: number }>, oblast: import('../shared/radar-data.js').Oblast, stred: { lat: number, lon: number },
     *   naSnimku: (index: number, f: Uint8Array) => void, naPohyb: (m: { gx: number, gy: number, g: number, bajty: Uint8Array }) => void,
     *   naModel: (m: any) => void, naSatelit: (ms: number, w: number, h: number, f: Uint8Array) => void }} o
     */
    constructor({ bloky, oblast, stred, naSnimku, naPohyb, naModel, naSatelit }) {
        this.oblast = oblast;
        this.stred = stred;
        this.param = blokyParam(bloky);
        this.worker = new Worker(new URL('./radar-vypocet.js', import.meta.url), { type: 'module' });
        // Model má vlastné vlákno: v rade za snímkami a pohybom by oblaky čakali aj pol minúty.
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
        this.worker.postMessage({ druh: 'oblast', oblast });
        this.worker.onmessage = ({ data: m }) => {
            if (m.druh === 'snimka') {
                this.hotove.add(m.index);
                this.bezia.delete(m.index);
                naSnimku(m.index, m.f);
            } else if (m.druh === 'pohyb') {
                if (m.bajty) naPohyb(m);
                this.hotovyPohyb();
            } else if (m.druh === 'chyba') {
                this.bezia.delete(m.index);
                if (m.zdroj === 'pohyb') this.hotovyPohyb();
            }
        };
    }

    hotovyPohyb() {
        this.pohybHotovy?.();
        this.pohybHotovy = null;
    }

    /** @param {number} ms */
    async stiahni(ms) {
        const r = await fetch(`${WORKER_RADAR_URL}${radarTag(ms)}?b=${this.param}`);
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`radar ${r.status}`);
        return r.arrayBuffer();
    }

    /** @param {number} ms @param {ArrayBuffer} buf */
    posli(ms, buf) {
        this.worker.postMessage({ druh: 'snimka', index: indexKroku(ms), buf }, [buf]);
    }

    /**
     * Snímka, ak je: už stiahnutú len potvrdí, novú pošle do vlákna. @param {number} t
     * @returns {Promise<boolean>}
     */
    async mas(t) {
        if (this.hotove.has(indexKroku(t))) return true;
        const buf = await this.stiahni(t);
        if (!buf) return false;
        this.bezia.add(indexKroku(t));
        this.posli(t, buf);
        return true;
    }

    /**
     * Najnovšia snímka: vráti jej čas, alebo null, keď žiadna za celú minulosť osi nie je (OPERA mlčí).
     * Prvých `pokusov` krokov ide po jednom - najnovšia býva medzi nimi. Pri výpadku OPERA (30. 11. 2026
     * neprišla DBZH vyše hodiny) hľadá ďalej dozadu po `subezne` naraz a vezme najnovšiu, ktorú nájde.
     * @param {number} nowMs
     */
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

    /**
     * Staršie snímky do poslednej, potom pohyb. Skončí, keď vlákno odpovie na pohyb – správy idú v ňom po jednej,
     * takže sú vtedy spracované aj všetky snímky. @param {number} najnovsia
     */
    async dopln(najnovsia) {
        const rad = Array.from({ length: krokovMinulost }, (_, i) => najnovsia - (i + 1) * KROK_MS).filter(
            (ms) => !this.hotove.has(indexKroku(ms)) && !this.bezia.has(indexKroku(ms)),
        );
        const stahuj = async () => {
            while (rad.length) {
                const ms = /** @type {number} */ (rad.shift());
                this.bezia.add(indexKroku(ms));
                const buf = await this.stiahni(ms).catch(() => null);
                if (buf) this.posli(ms, buf);
                else this.bezia.delete(indexKroku(ms));
            }
        };
        await Promise.all(Array.from({ length: RADAR.subezne }, stahuj));
        const n = indexKroku(najnovsia);
        this.worker.postMessage({ druh: 'zabudni', pod: n - krokovMinulost - 1 });
        await new Promise((res) => {
            this.hotovyPohyb();
            this.pohybHotovy = () => res(undefined);
            this.worker.postMessage({ druh: 'pohyb', indexy: [n, n - 2, n - 4] });
        });
    }

    /**
     * Snímky masky oblakov za minulosť osi, ktoré ešte nemáme. Skončí, keď vlákno spracuje všetky (aj neúspešné).
     * @param {number} nowMs
     */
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

    /** Model do vlákna, skončí jeho odpoveďou. @param {unknown} model */
    spracujModel(model) {
        return new Promise((res) => {
            this.modelHotovy = () => res(undefined);
            this.modelWorker.postMessage({ druh: 'model', model });
        });
    }

    /**
     * Model, keď je starší než modelObnovaMs. Skončí, keď ho vlákno spracuje; kto sa pýta počas sťahovania,
     * čaká na to isté. @param {number} nowMs
     */
    nacitajModel(nowMs) {
        if (this.modelBeh) return this.modelBeh;
        if (nowMs - this.modelAt < RADAR.modelObnovaMs) return Promise.resolve();
        this.modelBeh = this.stiahniModel(nowMs).finally(() => (this.modelBeh = null));
        return this.modelBeh;
    }

    /** @param {number} nowMs */
    async stiahniModel(nowMs) {
        // Detail závisí od polohy, nie len od výrezu.
        const kluc = [this.oblast.x0, this.stred.lat, this.stred.lon].map((v) => v.toFixed(4)).join('|');
        const ulozeny = loadRadarModel(nowMs, kluc);
        if (ulozeny) {
            this.modelAt = ulozeny.at;
            return this.spracujModel(ulozeny.model);
        }
        this.modelAt = nowMs;
        const body = [...modelBody(this.oblast), ...detailBody(this.stred.lat, this.stred.lon).body];
        /** @type {unknown[]} */ const vsetko = [];
        for (let i = 0; i < body.length; i += RADAR.modelBodovNaDopyt) {
            const r = await fetch(radarModelUrl(body.slice(i, i + RADAR.modelBodovNaDopyt)));
            if (!r.ok) throw new Error(`model ${r.status}`);
            vsetko.push(...[await r.json()].flat());
        }
        const snimky = modelSnimky(vsetko);
        if (!snimky) throw new Error('model');
        saveRadarModel(nowMs, kluc, snimky);
        await this.spracujModel(snimky);
    }
}
