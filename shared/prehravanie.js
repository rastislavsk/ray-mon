import { DNES_OS, MINUTES_PER_DAY, PREHRAVANIE } from './config.js';

export const DNES_KONIEC = MINUTES_PER_DAY - DNES_OS.krokMin;

export function dalsiaRychlost(r) {
    const v = PREHRAVANIE.rychlosti;
    return v[(v.indexOf(r) + 1) % v.length];
}

export function rychlostZ(r) {
    return PREHRAVANIE.rychlosti.find((x) => x === r) ?? 1;
}

export function dnesHraOd(cas, nowMin) {
    const od = cas ?? nowMin;
    return od >= DNES_KONIEC ? 0 : od;
}

export function dnesHraPosun(poz, dtS, rychlost) {
    const krok = Math.min(PREHRAVANIE.maxKrokS, Math.max(0, dtS)) * PREHRAVANIE.dnesHodinZaS * 60 * rychlost;
    const dalej = Math.min(DNES_KONIEC, poz + krok);
    return { poz: dalej, koniec: dalej >= DNES_KONIEC };
}
