import { PANEL_DNI } from './config.js';
import { dateParts, dayNameShort, fmt1 } from './format.js';
import { addDays } from './solar.js';

export const PANEL_TEXTS = {
    energia: 'Energia dnes',
    behy: 'Behy',
    nabijania: 'Nabíjania',
    dni14: 'Posledných 14 dní',
    nastavenie: 'Nastavenie',
    preco: 'Prečo práve vtedy',
    zapnute: 'zapnuté',
    vypnute: 'vypnuté',
    odhad: ( n) => `${n}× dnes · odhad podľa typického programu`,
    zmerane: ( n) => `${n}× dnes · zmerala zásuvka`,
    dnes: ( n) => `${n} dnes`,
    najviac: ( kedy,  hodnota) => `Najviac ${kedy}: ${hodnota}`,
    vDen: ['v nedeľu', 'v pondelok', 'v utorok', 'v stredu', 'vo štvrtok', 'v piatok', 'v sobotu'],
    zdroj: { slnko: 'slnko', siet: 'sieť', vt: 'drahá sieť' },
    zdrojSr: { slnko: 'zo slnka', siet: 'zo siete', vt: 'zo siete v drahom pásme' },
};

export function casti(e, sVt) {
    const T = PANEL_TEXTS;
    const tony =  (sVt ? ['slnko', 'siet', 'vt'] : ['slnko', 'siet']);
    return tony.map((tone) => {
        const wh = Math.max(0, tone === 'siet' && !sVt ? e.siet + e.vt : e[tone]);
        return { tone, wh, v: `${fmt1(wh / 1000)} kWh`, l: T.zdroj[tone], sr: T.zdrojSr[tone] };
    });
}

export const spoluKwh = (c) => `${fmt1(c.reduce((sum, x) => sum + Math.round(x.wh / 100), 0) / 10)} kWh`;

export function krivkaVyroby(vyroba, mierka = 0) {
    if (!vyroba || !(Math.max(...vyroba) > 0)) return null;
    const max = Math.max(mierka, ...vyroba);
    const y = ( kw) => Math.round((40 - (kw / max) * 36) * 10) / 10;
    return `M0 40${vyroba.map((kw, i) => ` L${i + 0.5} ${y(kw)}`).join('')} L96 40 Z`;
}

export const VRCH_KRIVKY = 0.1;

const SKALA_CIAR = 3;

const cisloSkaly = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

export function krokSkaly(rozpatie) {
    let krok = Math.pow(10, Math.floor(Math.log10(rozpatie)) - 1);
    for (;;) {
        for (const k of [1, 2, 5]) if (Math.ceil(rozpatie / (k * krok) - 1e-9) <= SKALA_CIAR) return k * krok;
        krok *= 10;
    }
}

export function ciarySkaly({ dole, hore, krok, jed, vrch = 0, lenHore = false }) {
     const v = [];
    const prva = dole === 0 ? krok : Math.ceil(dole / krok - 1e-9) * krok;
    for (let x = prva; x <= hore + 1e-9; x += krok) v.push(Math.round(x * 1000) / 1000);
    const ciary = lenHore ? v.slice(-1) : v;
    const y = ( x) => Math.round((vrch + (1 - (x - dole) / (hore - dole)) * (1 - vrch)) * 10000) / 100;
    return ciary.map((x, i) => ({ y: y(x), v: cisloSkaly(x), jed: i === ciary.length - 1 ? jed : '' }));
}

export function skala(max, jed, o = {}) {
    const krok = krokSkaly(max);
    const hore = Math.ceil(max / krok - 1e-9) * krok;
    return { hore, ciary: ciarySkaly({ dole: 0, hore, krok, jed, ...o }) };
}

export function skalaKw(maxKw) {
    if (maxKw >= 1) return skala(maxKw, 'kW', { vrch: VRCH_KRIVKY });
    const s = skala(maxKw * 1000, 'W', { vrch: VRCH_KRIVKY });
    return { hore: s.hore / 1000, ciary: s.ciary };
}

const TEXT_PX = 15;
const BLIZKO_PX = 8;

export function rozlozCiary({ hPx, skala: s, ciary, krivka = () => [] }) {
    const px = ( y) => (y * hPx) / 100;
    let zostava = s.filter((k) => ciary.every((c) => Math.abs(px(k.y) - px(c.y)) >= BLIZKO_PX));
    const vysledok = ciary.map((c) => {
        const y = px(c.y);
        const pasma = { hore: [y - 1.5 - TEXT_PX, y - 1.5], dole: [y + 1.5, y + 1.5 + TEXT_PX] };
        const v =
            ( [a, b]) =>
            ( q) =>
                q > a && q < b;
        const ine = [...ciary.filter((x) => x !== c).map((x) => px(x.y))];
        const body = krivka(c).map(px);
        const volne = ( p,  sSkalou) =>
            p[0] >= -TEXT_PX && p[1] <= hPx + TEXT_PX && ![...ine, ...body, ...(sSkalou ? zostava.map((k) => px(k.y)) : [])].some(v(p));
        const pod = !volne(pasma.hore, true) && volne(pasma.dole, true);
        if (!volne(pod ? pasma.dole : pasma.hore, true)) zostava = zostava.filter((k) => !v(pasma.hore)(px(k.y)));
        return { ...c, pod };
    });
    const jed = s.find((k) => k.jed)?.jed ?? '';
    const vrch = Math.min(...zostava.map((k) => k.y));
    return { skala: zostava.map((k) => ({ ...k, jed: k.y === vrch ? jed : '' })), ciary: vysledok };
}

export function uhniPopisky(popisky, prekazky, hPx) {
    const pol = TEXT_PX / 2 + 1;
     const polozene = [];
    return popisky.map((p) => {
        const y0 = (p.y * hPx) / 100;
        const volne = ( y) =>
            !prekazky.some((q) => Math.abs((q * hPx) / 100 - y) < pol) && !polozene.some((q) => Math.abs(q - y) < TEXT_PX);
        let y = y0;
        for (let d = 0; d <= hPx; d++) {
            const kand = [y0 - d, y0 + d].filter((q) => q >= pol - TEXT_PX && q <= hPx - pol + TEXT_PX);
            const n = kand.find(volne);
            if (n !== undefined) {
                y = n;
                break;
            }
        }
        polozene.push(y);
        return { ...p, y: Math.round((y / hPx) * 10000) / 100 };
    });
}

const DNI_REZERVA = 0.1;

function krokPod(hore, min = 0) {
    let krok = Math.pow(10, Math.floor(Math.log10(hore)) - 1);
    for (;;) {
        for (const k of [1, 2, 5]) if (k * krok >= min && Math.floor(hore / (k * krok) + 1e-9) <= SKALA_CIAR) return k * krok;
        krok *= 10;
    }
}

export function dniPanela(dni, dnes, hodnota, os = { jed: 'kWh', delitel: 1000 }) {
    const datumy = Array.from({ length: PANEL_DNI }, (_, i) => addDays(dnes, i - PANEL_DNI + 1));
    const den = ( d) => dni.find((x) => x.d === d)?.casti.filter((c) => c.v > 0) ?? [];
    const spolu = datumy.map((d) => den(d).reduce((s, c) => s + c.v, 0));
    const max = Math.max(...spolu);
    if (!(max > 0)) return null;
    const vrch = (max / os.delitel) * (1 + DNI_REZERVA);
    const hore = vrch * os.delitel;
    const sk = { ciary: ciarySkaly({ dole: 0, hore: vrch, krok: krokPod(vrch, os.minKrok), jed: os.jed }) };
    const pct = ( v) => Math.round((v / hore) * 1000) / 10;
    let top = 0;
    for (let i = 1; i < PANEL_DNI - 1; i++) if (spolu[i] > spolu[top]) top = i;
    const { day, month, dow } = dateParts(datumy[top]);
    return {
        stlpce: datumy.map((d, i) => ({ casti: den(d).map((c) => ({ tone: c.tone, h: pct(c.v) })), dnes: i === PANEL_DNI - 1 })),
        popisky: datumy.map((d, i) => (i % 2 === 1 ? dayNameShort(d) : '')),
        skala: sk.ciary,
        najviac: spolu[top] > 0 ? PANEL_TEXTS.najviac(`${PANEL_TEXTS.vDen[dow]} ${day}. ${month}.`, hodnota(spolu[top])) : '',
    };
}

export const kwhDna = (wh) => `${fmt1(wh / 1000)} kWh`;
