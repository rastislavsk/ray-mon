import { POCITADLO } from './config.js';

const HOD = 60 * 60 * 1000;

export const pocitadloZ = (e) => (typeof e === 'number' && Number.isFinite(e) ? Math.max(0, e) : null);

export const casPocitadla = (s) => s.eAt ?? s.at;

export function pocitadlo(stare, h, maxKw) {
    if (!stare) return { e: h.e ?? 0, eAt: h.at, posun: 0 };
    if (h.e === null) return { e: stare.e, eAt: casPocitadla(stare), posun: 0 };
    const wh = h.e - stare.e;
    const hodin = (h.at - casPocitadla(stare)) / HOD + POCITADLO.rezervaMin / 60;
    const skok = stare.id !== h.id || wh < 0 || wh > maxKw * 1000 * hodin;
    return { e: h.e, eAt: h.at, posun: skok ? wh : 0 };
}

export const starePocitadlo = (eAt, at) => (eAt === at ? {} : { eAt });
