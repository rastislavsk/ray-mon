// Skala grafov v paneloch karty Teraz (docs/navrhy/teraz-grafy-skala.html, S2): čiary a čísla v pruhu vpravo.

import { escapeHtml } from '../../shared/format.js';

/**
 * Skala grafu: jemné čiary a ich čísla v pruhu vpravo, jednotka pri hornej. Kreslí sa pred grafom, aby ju graf prekryl.
 * @param {Array<{ y: number, v: string, jed: string }> | null | undefined} ciary
 */
export const skalaHtml = (ciary) =>
    (ciary ?? [])
        .map(
            (c) =>
                `<i class="pn-sk" style="top:${c.y}%"></i><span class="pn-sk-t" style="top:${c.y}%">${escapeHtml(c.v)}` +
                (c.jed ? `<small>${c.jed === '×' ? '' : ' '}${escapeHtml(c.jed)}</small>` : '') +
                '</span>',
        )
        .join('');
