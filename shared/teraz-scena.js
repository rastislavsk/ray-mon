import { TERAZ_OKNA_SPANOK } from './config.js';
import { fmt1 } from './format.js';
import { localMinutes } from './solar.js';
import { tokSiete } from './teraz-bojler.js';

export const TERAZ_SCENA_TEXTS = {
    zoSlnka: 'Zo slnka',
    odhad: 'odhad',
    dom: 'dom berie',
    von: 'do siete ide',
    dnu: 'zo siete ide',
    nic: 'Panely teraz nevyrábajú',
    bezSiete: 'elektromer nehlási',
    den: {
        zoSlnka: 'Za deň zo slnka asi',
        dom: 'dom spotrebuje',
        von: 'do siete pôjde',
        dnu: 'zo siete treba',
        nula: 'so sieťou vyjde na nulu',
    },
};

export const NEZNAME = '–';

const SVIETI_KW = 0.05;

export function vyrobaPreDom(meraneKw, odhadKw) {
    if (typeof meraneKw === 'number' && Number.isFinite(meraneKw)) return Math.max(0, meraneKw);
    return typeof odhadKw === 'number' && odhadKw < SVIETI_KW ? 0 : null;
}

const LUCE_MAX = 7;
const BODY_MAX = 3;

const medzi = (n, od, po) => Math.max(od, Math.min(po, n));

export function scenaModel({ vyrobaKw, odhad, sietKw, elektromerMlci = false }) {
    const kw = Math.max(0, Number.isFinite(vyrobaKw) ?  (vyrobaKw) : 0);
    const svieti = kw >= SVIETI_KW;
    const vyroba = svieti ? `${odhad ? '~' : ''}${fmt1(kw)}` : null;
    const dom = domOf(vyrobaPreDom(odhad ? null : vyrobaKw, vyrobaKw), sietKw);
    const tok = tokSiete(sietKw);
    const siet = tok && sietKw !== null ? { smer: tok.smer, kw: fmt1(Math.abs(sietKw)) } : null;
    return {
        vyroba,
        dom,
        siet,
        cisla: { slnko: slnkoOf(vyrobaKw, odhad, vyroba), ...cislaSiete(sietKw, elektromerMlci, dom, siet) },
        luce: svieti ? medzi(Math.round(kw * 1.15), 1, LUCE_MAX) : 0,
        jas: svieti ? Math.round(Math.min(1, 0.35 + kw / 7) * 100) / 100 : 0,
        body: siet && sietKw !== null ? medzi(Math.ceil(Math.abs(sietKw) / 1.6), 1, BODY_MAX) : 0,
        popis: popisOf(vyroba, odhad, dom, siet, elektromerMlci),
        elektromerMlci,
    };
}

const domOf = (vyrobaKw, sietKw) => (sietKw === null || vyrobaKw === null ? null : fmt1(Math.max(0, vyrobaKw - sietKw)));

function slnkoOf(vyrobaKw, odhad, vyroba) {
    return Number.isFinite(vyrobaKw) ? (vyroba ?? `${odhad ? '~' : ''}${fmt1(0)}`) : null;
}

function cislaSiete(sietKw, mlci, dom, siet) {
    if (sietKw !== null) return sietOf(dom, siet);
    return mlci ? { dom: NEZNAME, siet: { k: 'nula', kw: NEZNAME } } : { dom: null, siet: null };
}

function sietOf(dom, siet) {
    return { dom: dom ?? NEZNAME, siet: siet ? { k: siet.smer, kw: siet.kw } : { k: 'nula', kw: fmt1(0) } };
}

function popisOf(vyroba, odhad, dom, siet, mlci) {
    const T = TERAZ_SCENA_TEXTS;
    const casti = [vyroba ? `${T.zoSlnka} ${vyroba} kW${odhad ? ` (${T.odhad})` : ''}` : T.nic];
    if (dom) casti.push(`${T.dom} ${dom} kW`);
    if (siet) casti.push(`${T[siet.smer]} ${siet.kw} kW`);
    if (mlci) casti.push(T.bezSiete);
    return casti.join(', ');
}

export function tokDnaModel(slnkoKwh, domKwh) {
    const T = TERAZ_SCENA_TEXTS.den;
    const slnko = Math.max(0, Math.round(slnkoKwh));
    const dom = Math.max(0, Math.round(domKwh));
    const rozdiel = slnko - dom;
    const k =  (rozdiel > 0 ? 'von' : rozdiel < 0 ? 'dnu' : 'nula');
    const siet = String(Math.abs(rozdiel));
    return {
        cisla: { slnko: String(slnko), dom: String(dom), siet: { k, kw: siet } },
        luce: slnko > 0 ? 1 : 0,
        popis: `${T.zoSlnka} ${slnko} kWh, ${T.dom} ${dom} kWh, ${k === 'nula' ? T.nula : `${T[k]} ${siet} kWh`}`,
    };
}

export function oknaSvietia(noc, now, tz) {
    const min = localMinutes(now, tz);
    return noc && !(min >= TERAZ_OKNA_SPANOK.od && min < TERAZ_OKNA_SPANOK.do);
}
