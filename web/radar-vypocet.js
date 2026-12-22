import { RADAR } from '../shared/config.js';
import {
    bezMerania,
    bodOblasti,
    dazdVBode,
    dbzNaBajt,
    mapaBodov,
    mmNaDbz,
    oblakyZMasky,
    oblastBlokov,
    ocisti,
    pohyb,
    pohybBajty,
    telaBlokov,
    vlozBlok,
    vyrez,
    zjemni,
} from '../shared/radar-data.js';

 let oblast;
 let mapa;

async function rozbal(data) {
    const ds = new DecompressionStream('deflate');
    const zapis = ds.writable.getWriter();
    zapis.write( (data)).catch(() => {});
    zapis.close().catch(() => {});
    return new Float64Array(await new Response(ds.readable).arrayBuffer());
}

async function snimka(buf) {
    const plocha = new Uint8Array(oblast.pw * oblast.ph);
    for (const b of telaBlokov(buf)) vlozBlok(await rozbal(b.data), b.row, b.col, plocha, oblast);
    return ocisti(vyrez(plocha, mapa, oblast), oblast.w, oblast.h);
}

async function priDome(buf, bloky, site) {
    const o = oblastBlokov(bloky);
    const plocha = new Uint8Array(o.pw * o.ph);
    for (const b of telaBlokov(buf)) {
        const blok = await rozbal(b.data);
        if (bezMerania(blok, b.row, b.col, site)) return null;
        vlozBlok(blok, b.row, b.col, plocha, o);
    }
    return dazdVBode(ocisti(vyrez(plocha, mapaBodov(o), o), o.w, o.h), o, bodOblasti(o, site), RADAR.terazOkolie);
}

function polia(m, nx, ny) {
    const k = RADAR.modelZjemnenie;
    const jemne = (v) => zjemni(v, nx, ny, k);
    const sneh = m.sneh.map((v) => jemne(v).map((p) => Math.max(0, Math.min(1, p))));
    return {
        dazd: m.dazd.map((v, h) => Uint8Array.from(jemne(v), (mm, i) => dbzNaBajt(mmNaDbz(Math.max(0, mm), sneh[h][i])))),
        oblaky: m.oblaky.map((v) => Uint8Array.from(jemne(v), (p) => Math.max(0, Math.min(255, p * 2.55)))),
        sneh: sneh.map((v) => Uint8Array.from(v, (p) => Math.round(p * 255))),
    };
}

function model(m) {
    const { modelBodyX: nx, modelBodyY: ny, modelZjemnenie: k, detailBody: nd } = RADAR;
    const d = polia(m.detail, nd, nd);
    const detail = d.dazd.map((dz, h) => {
        const rgb = new Uint8Array(dz.length * 3);
        for (let i = 0; i < dz.length; i++) rgb.set([dz[i], d.oblaky[h][i], d.sneh[h][i]], i * 3);
        return rgb;
    });
    return { casy: m.casy, w: nx * k, h: ny * k, ...polia(m, nx, ny), dw: nd * k, detail };
}

async function spracuj(m) {
    try {
        if (m.druh === 'oblast') {
            oblast = m.oblast;
            mapa = mapaBodov(oblast);
        } else if (m.druh === 'snimka') {
            const f = await snimka(m.buf);
            postMessage({ druh: 'snimka', index: m.index, f }, { transfer: [f.buffer] });
        } else if (m.druh === 'teraz') {
            postMessage({ druh: 'teraz', bajt: await priDome(m.buf, m.bloky, m.site) });
        } else if (m.druh === 'pohyb') {
            const p = m.dvojice.length ? pohyb(m.dvojice, oblast.w, oblast.h, m.krokov) : null;
            postMessage(p ? { druh: 'pohyb', gx: p.gx, gy: p.gy, g: p.g, bajty: pohybBajty(p) } : { druh: 'pohyb', bajty: null });
        } else if (m.druh === 'model') {
            postMessage({ druh: 'model', model: model(m.model) });
        }
    } catch (err) {
        postMessage({ druh: 'chyba', zdroj: m.druh, index: m.index, sprava: String(err) });
    }
}

async function maska(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(RADAR.stiahnutieMs) });
    if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) return null;
    const obr = await createImageBitmap(await r.blob());
    const { width: w, height: h } = obr;
    const ctx =  (new OffscreenCanvas(w, h).getContext('2d'));
    ctx.drawImage(obr, 0, 0);
    obr.close();
    return { w, h, f: oblakyZMasky(ctx.getImageData(0, 0, w, h).data, w, h) };
}

async function satelit(zoznam) {
    await Promise.all(
        zoznam.map(async ({ ms, url }) => {
            const m = await maska(url).catch(() => null);
            if (m) postMessage({ druh: 'satelit', ms, ...m }, { transfer: [m.f.buffer] });
        }),
    );
    postMessage({ druh: 'satelit-hotovo' });
}

let rad = Promise.resolve();
onmessage = ({ data }) => {
    if (data.druh === 'satelit') return void satelit(data.zoznam);
    rad = rad.then(() => spracuj(data));
};
