import { PREHRAVANIE, RADAR } from '../shared/config.js';
import { bodOblasti, dazdVBode, detailBody, oblakySatelitu, oblastBlokov, radarBloky } from '../shared/radar-data.js';
import {
    farbaBajtu,
    jeZasek,
    krokovMinulost,
    obnovitRadar,
    osRadaru,
    pasOsi,
    popisChvile,
    radarMeska,
    textMeskania,
    typZrazok,
} from '../shared/radar.js';
import { indexKroku, RadarData } from './radar-data.js';
import { RadarVrstva } from './radar-gl.js';
import { vytvorMapu } from './radar-mapa.js';

const SVG = 'http://www.w3.org/2000/svg';
const KROK_MS = RADAR.krokMin * 60000;
const HODINA_MS = 3600000;

const miestoOf = ({ known, site }) => (known === 'nic' ? '' : `${site.lat}|${site.lon}`);

function svg(meno, attr) {
    const el = document.createElementNS(SVG, meno);
    for (const [k, v] of Object.entries(attr)) el.setAttribute(k, String(v));
    return el;
}

const posunCasu = (ms) => -new Date(ms).getTimezoneOffset();

function polnoc(ms) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

export class RadarHrac {
     map = null;
     gl = null;
     data = null;
     oblast = null;
    snimky = new Map();
     model = null;
    satelit = [];
    cakaSatelit = new Map();
    detailUv = [-2, -2, -1, -1];
    bod = [0, 0];
    terazMs = 0;
    meskaHlasena = false;
    zasekHlaseny = false;
    poz = krokovMinulost;
    pocet = 2 * krokovMinulost;
    posledny = 0;
    beh = 0;
     pole = null;
     zaciatok = null;
    miesto = '';
    odTeraz = false;
    pasCaka = 0;
    obnovene = 0;
     cakaModel = null;
     nove = null;
    tahaj = false;

    constructor(store, dom) {
        this.store = store;
        this.dom = dom;
    }

    get rozsah() {
        return this.store.get().radarRozsah;
    }

    krokOsi(i) {
        return indexKroku(this.terazMs) - krokovMinulost + i;
    }

    najblizsia(i) {
        for (let d = 0; d <= krokovMinulost; d++) {
            const s = this.snimky.get(i - d) ?? this.snimky.get(i + d);
            if (s) return s;
        }
        return null;
    }

    hodina(ms) {
        const m = this.model;
        if (!m) return null;
        const k = (ms - m.casy[0]) / HODINA_MS;
        const a = Math.max(0, Math.min(m.casy.length - 1, Math.floor(k)));
        return { a, b: Math.min(m.casy.length - 1, a + 1), f: Math.max(0, Math.min(1, k - a)) };
    }

    casPolohy() {
        if (this.rozsah === '2h') return this.terazMs + (this.poz - krokovMinulost) * KROK_MS;
        return polnoc(this.terazMs) + ((this.rozsah === 'dnes' ? 0 : 24) + this.poz) * HODINA_MS;
    }

    textury(druh) {
        const h = this.hodina(this.casPolohy());
        const t = this.model?.[druh];
        return { a: h ? (t?.[h.a] ?? null) : null, b: h ? (t?.[h.b] ?? null) : null, f: h?.f ?? 0 };
    }

    obrazMerania() {
        const doba = this.poz - krokovMinulost;
        const pohyb = !!this.pole;
        if (doba > 0) {
            const a = this.najblizsia(this.krokOsi(krokovMinulost))?.t ?? null;
            return { a, b: a, f: 0, pohyb, doba, slabne: RADAR.predpovedSlabne ** doba };
        }
        const i = Math.floor(this.poz);
        const a = this.najblizsia(this.krokOsi(i))?.t ?? null;
        return { a, b: this.najblizsia(this.krokOsi(i + 1))?.t ?? null, f: this.poz - i, pohyb, doba: 0, slabne: 1 };
    }

    obraz() {
        const c = this.textury('tOblaky');
        const s = this.textury('tSneh');
        const d = this.textury('tDetail');
        const oblaky = { ca: c.a, cb: c.b, cf: c.f, sa: s.a, sb: s.b, sf: s.f, oblaky: this.store.get().radarOblaky };
        const sat = oblakySatelitu(
            this.satelit.map((x) => x.ms),
            this.casPolohy(),
            this.terazMs,
        );
        const satelit = sat
            ? { oa: this.satelit[sat.a].t, ob: this.satelit[sat.b].t, of: sat.f, ow: sat.vaha }
            : { oa: null, ob: null, of: 0, ow: 0 };
        const det = this.model ? this.detailUv : [-2, -2, -1, -1];
        return {
            ...oblaky,
            ...satelit,
            da: d.a,
            db: d.b,
            det,
            detDazd: this.rozsah !== '2h',
            ...(this.rozsah === '2h' ? this.obrazMerania() : { ...this.textury('tDazd'), pohyb: false, doba: 0, slabne: 1 }),
        };
    }

    ukaz() {
        if (!this.terazMs) return;
        const { rdCas, rdDruh, rdOs, rdJazdec } = this.dom;
        const t = this.terazMs;
        const obnovuje = this.store.get().radarObnovuje;
        const p = popisChvile(this.rozsah, this.poz, {
            terazMs: t,
            polnocMs: polnoc(t),
            posunMin: posunCasu(t),
            nowMs: Date.now(),
            obnovuje,
        });
        if (rdCas.textContent !== p.cas) rdCas.textContent = p.cas;
        if (rdDruh.textContent !== p.druh) {
            rdDruh.textContent = p.druh;
            rdDruh.classList.toggle('predpoved', p.predpoved);
            rdDruh.classList.toggle('meska', p.meska);
            rdOs.setAttribute('aria-valuetext', `${p.cas}, ${p.druh}`);
            rdOs.setAttribute('aria-valuenow', String(Math.round(this.poz)));
        }
        rdJazdec.style.transform = `translateX(${(this.poz / this.pocet) * rdOs.clientWidth}px)`;
    }

    poPohybe(krokov) {
        const p = this.pole;
        if (!p) return this.bod;
        const [x, y] = this.bod;
        const n = (Math.round(y / p.g) * p.gx + Math.round(x / p.g)) * 2;
        return [x - ((p.bajty[n] - 127) / RADAR.pohyb.mierka) * krokov, y - ((p.bajty[n + 1] - 127) / RADAR.pohyb.mierka) * krokov];
    }

    pasMerania(o) {
        const posledna = this.najblizsia(this.krokOsi(krokovMinulost));
        return Array.from({ length: this.pocet + 1 }, (_, i) => {
            if (i <= krokovMinulost) {
                const s = this.snimky.get(this.krokOsi(i));
                return s ? dazdVBode(s.f, o, this.bod) : 0;
            }
            return posledna ? dazdVBode(posledna.f, o, this.poPohybe(i - krokovMinulost)) : 0;
        });
    }

    priDome(m, hodina, kanal) {
        const c = Math.floor(m.dw / 2);
        return m.detail[hodina][(c * m.dw + c) * 3 + kanal];
    }

    pasModelu(m) {
        return Array.from({ length: 24 }, (_, i) => {
            const h = this.hodina(polnoc(this.terazMs) + ((this.rozsah === 'dnes' ? 0 : 24) + i) * HODINA_MS);
            return h ? this.priDome(m, h.a, 0) : 0;
        });
    }

    casyPasu(n) {
        if (this.rozsah === '2h') return Array.from({ length: n }, (_, i) => this.terazMs + (i - krokovMinulost) * KROK_MS);
        return Array.from({ length: n }, (_, i) => polnoc(this.terazMs) + ((this.rozsah === 'dnes' ? 0 : 24) + i) * HODINA_MS);
    }

    typyPasu(casy) {
        const m = this.model;
        if (!m) return [];
        return casy.map((ms) => {
            const h = this.hodina(ms);
            return typZrazok(h ? this.priDome(m, h.a, 2) / 255 : 0);
        });
    }

    pasOsi(o, w, zaklad) {
        const { oblast, model } = this;
        const hodnoty = !oblast ? [] : this.rozsah === '2h' ? this.pasMerania(oblast) : model ? this.pasModelu(model) : [];
        const typy = this.typyPasu(this.casyPasu(hodnoty.length));
        const sirka = Math.max(1.5, w / Math.max(1, hodnoty.length) - 1);
        const deti = pasOsi(hodnoty, typy).map((s) => {
            const v = s.vyska * (zaklad - 4);
            return svg('rect', {
                x: (s.poz * (w - sirka)).toFixed(1),
                y: (zaklad - v).toFixed(1),
                width: sirka.toFixed(1),
                height: v.toFixed(1),
                rx: 1,
                fill: farbaBajtu(s.bajt, s.typ),
                opacity: o.teraz === null || s.poz * o.pocet > o.teraz ? 0.55 : 1,
            });
        });
        const nx = o.teraz === null ? 0 : (o.teraz / o.pocet) * w;
        const y = zaklad + 0.5;
        if (nx > 0) deti.push(svg('line', { x1: 0, x2: nx, y1: y, y2: y, class: 'rd-os-min' }));
        deti.push(svg('line', { x1: nx, x2: w, y1: y, y2: y, class: 'rd-os-bud' }));
        if (o.teraz !== null) deti.push(svg('line', { x1: nx, x2: nx, y1: zaklad - 4, y2: zaklad + 4, class: 'rd-os-teraz' }));
        return deti;
    }

    kresliOs() {
        const { rdOs, rdOsSvg } = this.dom;
        const w = rdOs.clientWidth;
        const h = rdOsSvg.clientHeight;
        if (!w || !h || !this.terazMs) return;
        const o = osRadaru(this.rozsah, this.terazMs, polnoc(this.terazMs), posunCasu(this.terazMs));
        this.pocet = o.pocet;
        rdOs.setAttribute('aria-valuemax', String(o.pocet));
        rdOsSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const deti = this.pasOsi(o, w, h - 16);
        o.znacky.forEach((z) => {
            const t = svg('text', {
                x: (z.poz / o.pocet) * w,
                y: h - 2,
                'text-anchor': 'middle',
                class: z.hlavna ? 'rd-os-text hlavna' : 'rd-os-text',
            });
            t.textContent = z.text;
            deti.push(t);
        });
        rdOsSvg.replaceChildren(...deti);
    }

    pasNeskor() {
        if (this.pasCaka) return;
        this.pasCaka = requestAnimationFrame(() => {
            this.pasCaka = 0;
            this.kresliOs();
        });
    }

    krasli() {
        this.ukaz();
        this.map?.triggerRepaint();
    }

    tik(t) {
        const s = this.store.get();
        if (!s.radarHra) return void (this.beh = 0);
        this.beh = requestAnimationFrame((x) => this.tik(x));
        const dt = Math.min(PREHRAVANIE.maxKrokS, (t - this.posledny) / 1000);
        this.posledny = t;
        this.poz = Math.min(this.pocet, this.poz + dt * (s.radarRozsah === '2h' ? RADAR.krokovZaS : RADAR.hodinZaS) * s.rychlost);
        this.krasli();
        if (this.poz >= this.pocet) this.store.setState({ radarHra: false });
    }

    vlozSnimku(index, f) {
        const { gl, oblast } = this;
        if (!gl || !oblast) return;
        gl.zmaz(this.snimky.get(index)?.t ?? null);
        this.snimky.set(index, { t: gl.textura(oblast.w, oblast.h, f, true), f });
    }

    naSnimku(index, f) {
        if (this.nove) return void this.nove.snimky.set(index, f);
        this.vlozSnimku(index, f);
        if (index === indexKroku(this.terazMs)) this.store.setState({ radarStav: 'ok' });
        this.pasNeskor();
        this.krasli();
    }

    naModel(m) {
        if (this.nove) return void (this.nove.model = m);
        const g = this.gl;
        if (!g?.gl) return void (this.cakaModel = m);
        const stary = this.model;
        if (stary) for (const t of [...stary.tDazd, ...stary.tOblaky, ...stary.tSneh, ...stary.tDetail]) g.zmaz(t);
        const textury = (v) => v.map((d) => g.textura(m.w, m.h, d));
        const tDetail = m.detail.map((d) => g.texturaRgb(m.dw, m.dw, d));
        this.model = { ...m, tDazd: textury(m.dazd), tOblaky: textury(m.oblaky), tSneh: textury(m.sneh), tDetail };
        this.pasNeskor();
        this.krasli();
    }

    vlozSatelit(ms, { w, h, f }) {
        const g = this.gl;
        if (!g) return;
        const i = this.satelit.findIndex((x) => x.ms >= ms);
        if (i >= 0 && this.satelit[i].ms === ms) g.zmaz(this.satelit[i].t);
        const novy = { ms, t: g.textura(w, h, f) };
        if (i < 0) this.satelit.push(novy);
        else this.satelit.splice(i, this.satelit[i].ms === ms ? 1 : 0, novy);
    }

    naSatelit(ms, w, h, f) {
        if (this.nove) return void this.nove.satelit.set(ms, { w, h, f });
        if (!this.gl?.gl) return void this.cakaSatelit.set(ms, { w, h, f });
        this.vlozSatelit(ms, { w, h, f });
        this.krasli();
    }

    naPohyb(m) {
        if (this.nove) return void (this.nove.pole = m);
        this.pole = m;
        this.gl?.pohyb(m);
        this.pasNeskor();
        this.krasli();
    }

    async spusti() {
        const { site, known } = this.store.get();
        if (known === 'nic') return this.store.setState({ radarStav: 'bezpolohy' });
        const bloky = radarBloky(site.lat, site.lon);
        if (!bloky) return this.store.setState({ radarStav: 'mimo' });
        const o = oblastBlokov(bloky);
        this.oblast = o;
        this.bod = bodOblasti(o, site);
        const d = detailBody(site.lat, site.lon).okraj;
        const u = (x) => (x - o.x0) / (o.x1 - o.x0);
        const v = (y) => (y - o.y0) / (o.y1 - o.y0);
        this.detailUv = [u(d.x0), v(d.y0), u(d.x1), v(d.y1)];
        this.gl = new RadarVrstva(o, () => this.obraz());
        this.data = new RadarData({
            bloky,
            oblast: o,
            stred: { lat: site.lat, lon: site.lon },
            naSnimku: (i, f) => this.naSnimku(i, f),
            naPohyb: (m) => this.naPohyb(m),
            naModel: (m) => this.naModel(m),
            naSatelit: (ms, w, h, f) => this.naSatelit(ms, w, h, f),
        });
        this.data.nacitajModel(Date.now()).catch(() => {});
        const { data } = this;
        const map = await vytvorMapu(this.dom.rdMapa, site, this.gl, o);
        if (this.data !== data) return map.remove();
        this.map = map;
        const mapa = new Promise((res) => map.once('idle', res));
        if (this.cakaModel) this.naModel(this.cakaModel);
        for (const [ms, sn] of this.cakaSatelit) this.vlozSatelit(ms, sn);
        this.cakaSatelit.clear();
        await this.obnov(mapa);
    }

    async obnov(mapa) {
        const data = this.data;
        if (!data || this.nove) return;
        const now = Date.now();
        this.obnovene = now;
        const nove = this.terazMs ? { terazMs: 0, hotove: false, snimky: new Map(), satelit: new Map(), pole: null, model: null } : null;
        this.nove = nove;
        try {
            await this.nacitaj(data, nove, now, mapa);
        } catch (err) {
            if (this.data === data) this.nove = null;
            throw err;
        }
        if (this.data !== data) return;
        if (!nove) {
            this.odTeraz = true;
            const meska = !this.meskaHlasena && radarMeska(this.terazMs, Date.now());
            if (meska) this.meskaHlasena = true;
            return this.store.setState({
                radarHotovo: true,
                radarBezModelu: !this.model,
                ...(meska && { radarMeska: textMeskania(this.terazMs, posunCasu(this.terazMs)) }),
            });
        }
        nove.hotove = true;
        this.prevezmi();
    }

    async nacitaj(data, nove, now, mapa) {
        const t = await data.najnovsia(now);
        if (this.data !== data) return;
        if (t === null) throw Object.assign(new Error('radar: žiadna snímka'), { ticho: true });
        if (nove) nove.terazMs = t;
        else {
            this.terazMs = t;
            if (this.snimky.has(indexKroku(t))) this.store.setState({ radarStav: 'ok' });
            this.kresliOs();
            this.ukaz();
        }
        const vsetko = Promise.all([data.dopln(t).catch(() => {}), data.nacitajModel(now).catch(() => {}), data.nacitajSatelit(now), mapa]);
        await Promise.race([vsetko, new Promise((res) => setTimeout(res, RADAR.cakanieMs))]);
    }

    drzChvilu(noveMs) {
        if (this.rozsah !== '2h' || Math.round(this.poz) === krokovMinulost) return;
        this.poz = Math.max(0, this.poz - (indexKroku(noveMs) - indexKroku(this.terazMs)));
    }

    prevezmiSatelit(n) {
        for (const [ms, sn] of n.satelit) this.vlozSatelit(ms, sn);
        const starsi = n.terazMs - (RADAR.minulostMin + RADAR.satelit.prechodMin) * 60000;
        for (const x of this.satelit.filter((x) => x.ms < starsi)) this.gl?.zmaz(x.t);
        this.satelit = this.satelit.filter((x) => x.ms >= starsi);
    }

    prevezmi() {
        const n = this.nove;
        if (!n?.hotove || this.tahaj || this.store.get().radarHra) return;
        this.nove = null;
        this.drzChvilu(n.terazMs);
        const pod = indexKroku(n.terazMs) - krokovMinulost;
        for (const [i, s] of this.snimky) {
            if (i >= pod) continue;
            this.gl?.zmaz(s.t);
            this.snimky.delete(i);
        }
        this.terazMs = n.terazMs;
        for (const [i, f] of n.snimky) if (i >= pod) this.vlozSnimku(i, f);
        this.prevezmiSatelit(n);
        if (n.pole) this.naPohyb(n.pole);
        if (n.model) this.naModel(n.model);
        this.store.setState({ radarBezModelu: !this.model });
        this.kresliOs();
        this.krasli();
    }

    zrus() {
        this.data?.zrus();
        this.map?.remove();
        this.zaciatok = this.map = this.data = this.gl = this.oblast = null;
        this.nove = this.pole = this.model = this.cakaModel = null;
        this.snimky.clear();
        this.satelit = [];
        this.cakaSatelit.clear();
        this.terazMs = this.obnovene = 0;
        this.odTeraz = false;
        if (this.rozsah === '2h') this.poz = krokovMinulost;
        this.store.setState({ radarHra: false, radarHotovo: false, radarObnovuje: false, radarZasek: false });
    }

    otvor() {
        const miesto = miestoOf(this.store.get());
        if (this.zaciatok && miesto !== this.miesto) this.zrus();
        this.miesto = miesto;
        if (this.zaciatok) {
            this.skusObnovit();
            this.map?.resize();
            return this.kresliOs();
        }
        this.store.setState({ radarStav: 'nacitavam' });
        const beh = this.spusti().catch((err) => {
            console.warn('radar', err);
            if (this.zaciatok !== beh) return;
            this.zrus();
            this.store.setState({ radarStav: err?.ticho ? 'ticho' : 'chyba' });
        });
        this.zaciatok = beh;
    }

    async obnovBokom() {
        if (!this.zaciatok || !this.terazMs || this.nove || this.store.get().radarObnovuje) return;
        this.store.setState({ radarObnovuje: true });
        this.ukaz();
        let zasek = false;
        try {
            await this.obnov();
            this.zasekHlaseny = false;
        } catch (err) {
            zasek = jeZasek(err);
        }
        const bublina = zasek && (!this.zasekHlaseny || this.store.get().radarZasek);
        if (bublina) this.zasekHlaseny = true;
        this.store.setState({ radarObnovuje: false, radarZasek: bublina });
        this.ukaz();
    }

    obnovRucne() {
        this.zasekHlaseny = false;
        this.store.setState({ radarZasek: false });
        return this.obnovBokom();
    }

    skusObnovit() {
        this.ukaz();
        if (obnovitRadar(this.terazMs, this.obnovene, Date.now())) this.obnovBokom();
    }

    hra() {
        if (!this.store.get().radarHra) return this.prevezmi();
        if (this.beh) return;
        this.posledny = performance.now();
        if (this.odTeraz && this.poz < this.pocet) this.odTeraz = false;
        else if (this.poz >= this.pocet || this.poz === this.teraz()) this.poz = 0;
        this.beh = requestAnimationFrame((t) => this.tik(t));
    }

    teraz() {
        return osRadaru(this.rozsah, this.terazMs, polnoc(this.terazMs), posunCasu(this.terazMs)).teraz;
    }

    zmenRozsah() {
        const o = osRadaru(this.rozsah, this.terazMs, polnoc(this.terazMs), posunCasu(this.terazMs));
        this.pocet = o.pocet;
        this.poz = o.teraz ?? 0;
        this.kresliOs();
        this.krasli();
    }

    posun(podiel) {
        this.poz = Math.max(0, Math.min(this.pocet, podiel * this.pocet));
        this.krasli();
    }

    krok(krokov) {
        this.poz = Math.max(0, Math.min(this.pocet, Math.round(this.poz) + krokov));
        this.krasli();
    }
}
