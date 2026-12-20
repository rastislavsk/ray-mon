import { HVIEZDY } from '../shared/config.js';

export function mesiacTvar(faza) {
    const rx = (Math.abs(Math.cos(2 * Math.PI * faza)) * 23).toFixed(1);
    return `M23 0A23 23 0 0 1 23 46A${rx} 23 0 0 ${Math.min(faza, 1 - faza) < 0.25 ? 0 : 1} 23 0z`;
}

const KVAPKY = {
    mrholenie: [
        { n: 150, len: [5, 8], wid: [0.6, 0.9], al: [0.18, 0.38], blur: 0.5 },
        { n: 50, len: [8, 12], wid: [0.8, 1.1], al: [0.3, 0.55], blur: 0.3 },
    ],
    slaby: [
        { n: 60, len: [8, 13], wid: [0.7, 1], al: [0.2, 0.4], blur: 0.6 },
        { n: 20, len: [15, 24], wid: [1, 1.4], al: [0.35, 0.6], blur: 0.3 },
        { n: 4, len: [30, 44], wid: [1.4, 2], al: [0.5, 0.75], blur: 0 },
    ],
    dazd: [
        { n: 120, len: [10, 16], wid: [0.7, 1.1], al: [0.2, 0.42], blur: 0.6 },
        { n: 40, len: [20, 32], wid: [1, 1.5], al: [0.35, 0.65], blur: 0.3 },
        { n: 9, len: [42, 62], wid: [1.5, 2.2], al: [0.55, 0.85], blur: 0 },
    ],
    silny: [
        { n: 220, len: [12, 20], wid: [0.7, 1.1], al: [0.22, 0.45], blur: 0.6 },
        { n: 72, len: [26, 40], wid: [1, 1.6], al: [0.35, 0.7], blur: 0.3 },
        { n: 16, len: [54, 80], wid: [1.6, 2.4], al: [0.55, 0.9], blur: 0 },
    ],
};
const DLAZDICA = [
    [160, 200],
    [220, 260],
    [300, 340],
];

function nahoda(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function dlazdica(v, w, h, seed) {
    const r = nahoda(seed);
    const od = ( [a, b]) => a + (b - a) * r();
    const f = ( x) => +x.toFixed(1);
    let cesty = '';
    for (let i = 0; i < v.n; i++) {
        const x = r() * w;
        const y = r() * h;
        const len = od(v.len);
        const hr = od(v.wid);
        const al = od(v.al).toFixed(2);
        for (const dx of [-w, 0, w])
            for (const dy of [-h, 0, h]) {
                const xx = x + dx;
                const yy = y + dy;
                if (xx + hr < 0 || xx - hr > w || yy + len < 0 || yy > h) continue;
                cesty += `<path fill-opacity='${al}' d='M${f(xx)} ${f(yy)}l${f(hr / 2)} ${f(len)}h${f(-hr)}z'/>`;
            }
    }
    const rozmaz = v.blur ? `<filter id='f' x='-2' y='-.5' width='5' height='2'><feGaussianBlur stdDeviation='${v.blur}'/></filter>` : '';
    const svg =
        `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><defs><linearGradient id='g' x2='0' y2='1'>` +
        `<stop offset='0' stop-color='#fff' stop-opacity='0'/><stop offset='.65' stop-color='#fff' stop-opacity='.75'/>` +
        `<stop offset='1' stop-color='#fff'/></linearGradient>${rozmaz}</defs><g fill='url(#g)'${v.blur ? " filter='url(#f)'" : ''}>${cesty}</g></svg>`;
    return obrazok(svg);
}

const obrazok = (svg) => `url("data:image/svg+xml,${svg.replace(/[#<>%']/g, (c) => '%' + c.charCodeAt(0).toString(16))}")`;

let masky = '';
function maskyKvapiek() {
    if (!masky)
        masky = Object.entries(KVAPKY)
            .flatMap(([sila, vrstvy], k) =>
                vrstvy.map((v, i) => `--kv${i}-${sila}:${dlazdica(v, DLAZDICA[i][0], DLAZDICA[i][1], 7 + 101 * i + 13 * k)}`),
            )
            .join(';');
    return masky;
}

const VLOCKY = [
    { n: 70, r: [0.6, 1.2], al: [0.35, 0.7], blur: 0.3, w: 300, h: 300 },
    { n: 26, r: [1.3, 2.2], al: [0.55, 0.85], blur: 0.5, w: 340, h: 340 },
    { n: 7, r: [1.3, 1.9], al: [0.7, 0.95], blur: 0.6, w: 420, h: 420 },
];

function dlazdicaVlociek({ n, r: [r0, r1], al: [a0, a1], blur, w, h }, seed) {
    const r = nahoda(seed);
    const f = ( x) => +x.toFixed(1);
    let kruhy = '';
    for (let i = 0; i < n; i++) {
        const x = r() * w;
        const y = r() * h;
        const rr = r0 + (r1 - r0) * r();
        const al = (a0 + (a1 - a0) * r()).toFixed(2);
        for (const dx of [-w, 0, w])
            for (const dy of [-h, 0, h]) {
                const xx = x + dx;
                const yy = y + dy;
                if (xx + 2 * rr < 0 || xx - 2 * rr > w || yy + 2 * rr < 0 || yy - 2 * rr > h) continue;
                kruhy += `<circle fill-opacity='${al}' cx='${f(xx)}' cy='${f(yy)}' r='${rr.toFixed(2)}'/>`;
            }
    }
    return obrazok(
        `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><defs><filter id='f' x='-1' y='-1' width='3' height='3'>` +
            `<feGaussianBlur stdDeviation='${blur}'/></filter></defs><g fill='#fff' filter='url(#f)'>${kruhy}</g></svg>`,
    );
}

let vlocky = '';
function maskyVlociek() {
    if (!vlocky) vlocky = VLOCKY.map((v, i) => `--vs${i}:${dlazdicaVlociek(v, 11 + 37 * i)}`).join(';');
    return vlocky;
}

const LUCE = [
    { seed: 3, medzera: [3, 16], sirka: [0.5, 2.2], al: [0.18, 0.55] },
    { seed: 9, medzera: [8, 30], sirka: [2, 5], al: [0.1, 0.28] },
];

function kuzelLucov({ seed, medzera: [m0, m1], sirka: [s0, s1], al: [a0, a1] }) {
    const r = nahoda(seed);
    const f = ( x) => x.toFixed(2);
    const stopy = [];
    let u = r() * 10;
    while (u < 360) {
        const z = Math.min(360, u + s0 + (s1 - s0) * r());
        const a = (a0 + (a1 - a0) * r()).toFixed(2);
        stopy.push(`transparent ${f(u)}deg`, `rgba(var(--wx-ray),${a}) ${f((u + z) / 2)}deg`, `transparent ${f(z)}deg`);
        u = z + m0 + (m1 - m0) * r();
    }
    return `conic-gradient(${stopy.join(',')})`;
}

let luce =  ([]);
function kuzeleLucov() {
    if (!luce.length) luce = LUCE.map(kuzelLucov);
    return luce;
}

export function pocasieHtml() {
    return (
        '<i class="wx-diffuse"></i><i class="wx-moonglow"></i><i class="wx-stars"></i><i class="wx-stars2"></i><i class="wx-moon"></i>' +
        `<i class="wx-halo"></i><i class="wx-rays wx-r2" style="--luce:${kuzeleLucov()[1]}"></i>` +
        `<i class="wx-rays wx-r1" style="--luce:${kuzeleLucov()[0]}"></i><i class="wx-flare"></i>` +
        '<i class="wx-deck"></i><i class="wx-cloud wx-c2"></i><i class="wx-cloud wx-c1"></i><i class="wx-cloud wx-c3"></i>' +
        '<i class="wx-sero"></i>' +
        `<div class="wx-prec"><i class="wx-zavoj"></i><div class="wx-dazd" style='${maskyKvapiek()}'>` +
        '<i class="wx-kv wx-kv0"></i><i class="wx-kv wx-kv1"></i><i class="wx-kv wx-kv2"></i></div>' +
        `<div class="wx-sneh" style='${maskyVlociek()}'>` +
        '<i class="wx-vs wx-vs0"><i></i></i><i class="wx-vs wx-vs1"><i></i></i><i class="wx-vs wx-vs2"><i></i></i></div></div>'
    );
}

export const pocasieStav = (p) => p.zrazky ?? p.jas;

const poleSvg = (pole) => `viewBox="0 0 ${pole.sirka} ${pole.vyska}" preserveAspectRatio="xMidYMax slice"`;

export function hviezdySvg(zoznam, pole) {
    const kruhy = zoznam.map((h) => {
        const r = Math.max(0.52, 1.2 - 0.18 * h.mag).toFixed(2);
        const a = Math.min(1, Math.max(0.6, 1 - 0.1 * h.mag)).toFixed(2);
        return `<circle cx="${h.x}" cy="${h.y}" r="${r}" opacity="${a}"/>`;
    });
    const svg = ( zvysok) => `<svg ${poleSvg(pole)}>${kruhy.filter((_, i) => i % 2 === zvysok).join('')}</svg>`;
    return [svg(0), svg(1)];
}

export function mesiacSvg({ x, y, faza, uhol }, pole) {
    const svg = poleSvg(pole);
    const svetlo =
        '<radialGradient id="wx-moonlight"><stop offset=".09" stop-color="#dce1ff" stop-opacity=".16"/>' +
        '<stop offset=".25" stop-color="#c8d2ff" stop-opacity=".07"/><stop offset=".54" stop-color="#c8d2ff" stop-opacity=".03"/>' +
        '<stop offset="1" stop-color="#c8d2ff" stop-opacity="0"/></radialGradient>';
    const mierka = ((2 * HVIEZDY.mesiacR) / 46).toFixed(3);
    return [
        `<svg ${svg}>${svetlo}<circle cx="${x}" cy="${y}" r="155" fill="url(#wx-moonlight)"/></svg>`,
        `<svg ${svg}><g transform="translate(${x} ${y}) scale(${mierka}) rotate(${270 - uhol}) translate(-23 -23)">` +
            `<circle class="wx-moon-dark" cx="23" cy="23" r="23"/><path class="wx-moon-lit" d="${mesiacTvar(faza)}"/></g></svg>`,
    ];
}
