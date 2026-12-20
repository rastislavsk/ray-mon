import { escapeHtml } from '../../shared/format.js';

export const skalaHtml = (ciary) =>
    (ciary ?? [])
        .map(
            (c) =>
                `<i class="pn-sk" style="top:${c.y}%"></i><span class="pn-sk-t" style="top:${c.y}%">${escapeHtml(c.v)}` +
                (c.jed ? `<small>${c.jed === '×' ? '' : ' '}${escapeHtml(c.jed)}</small>` : '') +
                '</span>',
        )
        .join('');
