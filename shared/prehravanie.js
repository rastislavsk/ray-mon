// Prehrávanie na Radare a na posuvníku dňa karty Dnes (docs/navrhy/dnes-prehravanie.html, B + T2 + K1 + R1):
// rýchlosť je jedna pre obe karty, Dnes ide od bežca po koniec dňa. Čisté funkcie, čas prichádza v parametroch.

import { DNES_OS, MINUTES_PER_DAY, PREHRAVANIE } from './config.js';

/** @typedef {typeof PREHRAVANIE.rychlosti[number]} Rychlost */

/** Posledná minúta posuvníka dňa (posledný krok dňa, ako pri ťahu prstom). */
export const DNES_KONIEC = MINUTES_PER_DAY - DNES_OS.krokMin;

/** Ďalšia rýchlosť po ťuknutí: 1× → 2× → 3× → 1×. @param {Rychlost} r @returns {Rychlost} */
export function dalsiaRychlost(r) {
    const v = PREHRAVANIE.rychlosti;
    return v[(v.indexOf(r) + 1) % v.length];
}

/** Uložená rýchlosť, ak je platná, inak 1×. @param {unknown} r @returns {Rychlost} */
export function rychlostZ(r) {
    return PREHRAVANIE.rychlosti.find((x) => x === r) ?? 1;
}

/**
 * Odkiaľ ide Play na karte Dnes: od zvoleného času (null = teraz), z konca dňa od začiatku.
 * @param {number | null} cas @param {number} nowMin
 */
export function dnesHraOd(cas, nowMin) {
    const od = cas ?? nowMin;
    return od >= DNES_KONIEC ? 0 : od;
}

/**
 * Poloha prehrávania karty Dnes (minúta dňa, nezaokrúhlená) po `dtS` sekundách; na konci dňa zastane (`koniec`).
 * @param {number} poz @param {number} dtS @param {Rychlost} rychlost
 */
export function dnesHraPosun(poz, dtS, rychlost) {
    const krok = Math.min(PREHRAVANIE.maxKrokS, Math.max(0, dtS)) * PREHRAVANIE.dnesHodinZaS * 60 * rychlost;
    const dalej = Math.min(DNES_KONIEC, poz + krok);
    return { poz: dalej, koniec: dalej >= DNES_KONIEC };
}
