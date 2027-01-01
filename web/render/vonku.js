import { escapeHtml } from '../../shared/format.js';
import { VONKU_TEXTS, vonkuPanel } from '../../shared/vonku.js';
import { shows } from '../state.js';
import { vecIcon } from './icons.js';
import { skalaHtml } from './skala.js';
import { dialog, setHtml, setText, show } from './write.js';

const krivkaHtml = (k, id, w) =>
    `<div class="vo-krivka" data-k="${id}">${skalaHtml(k.skala)}<svg viewBox="0 0 ${w} ${k.h}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path d="${k.d}" vector-effect="non-scaling-stroke"/>` +
    `<path class="vo-pred" d="${k.predpoved}" vector-effect="non-scaling-stroke"/></svg></div>`;

function renderGraf(g, dom) {
    show(dom.tzVonkuGraf, !!g);
    show(dom.tzVonkuLeg, !!g);
    if (!g) return;
    dom.tzVonkuGraf.setAttribute('aria-label', g.popis);
    setHtml(
        dom.tzVonkuGraf,
        krivkaHtml(g.t, 't', g.w) +
            krivkaHtml(g.rh, 'rh', g.w) +
            `<i class="bj-teraz" style="left:${g.teraz}%"></i>` +
            `<div class="bj-osi">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div>`,
    );
    setHtml(dom.tzVonkuLeg, g.legenda.map((l) => `<span><i data-k="${l.k}"></i>${escapeHtml(l.text)}</span>`).join(''));
}

function renderDni(d, dom) {
    show(dom.tzVonkuDniD, !!d);
    if (!d) return;
    setHtml(
        dom.tzVonkuDni,
        `<div class="pn-skala" aria-hidden="true"><div class="pn-sk-obal">${skalaHtml(d.skala)}<div class="vo-dni">${d.stlpce
            .map((s) => `<span>${s.h ? `<i${s.dnes ? ' data-dnes' : ''} style="top:${s.top}%;height:${s.h}%"></i>` : ''}</span>`)
            .join('')}</div></div>` +
            `<div class="pn-dni-os">${d.stlpce.map((s) => `<span>${escapeHtml(s.popisok)}</span>`).join('')}</div></div>` +
            `<p class="bj-hrial">${escapeHtml(d.text)}</p>`,
    );
}

export function renderVonkuSheet(state, dom) {
    const s = state.tzChip === 'vonku' && state.vonku?.par ? state.vonku : null;
    if (s) {
        const T = VONKU_TEXTS;
        const o = vonkuPanel(s, state.forecast?.days, state.now, state.site.timezone, state.server);
        setHtml(dom.tzVonkuIco, vecIcon('vonku'));
        setText(dom.tzVonkuTtl, o.nadpis);
        setText(dom.tzVonkuPod, o.pod);
        dom.tzVonkuPod.toggleAttribute('data-upozorni', o.upozorni);
        dom.tzVonku.toggleAttribute('data-ticho', o.ticho);
        setHtml(dom.tzVonkuT, `${escapeHtml(o.t)}<small>${escapeHtml(T.jednotkaT)}</small>`);
        setText(dom.tzVonkuDnes, o.dnes);
        setHtml(dom.tzVonkuRh, `${escapeHtml(o.rh)}<small>${escapeHtml(T.jednotkaRh)}</small>`);
        setText(dom.tzVonkuRhL, T.vlhkost);
        renderGraf(o.graf, dom);
        setText(dom.tzVonkuDniN, T.dni14);
        renderDni(o.dni, dom);
        setText(dom.tzVonkuPodrN, T.podrobnosti);
        setHtml(dom.tzVonkuPodr, o.podrobnosti.map(([a, b]) => `<p><span>${escapeHtml(a)}</span><b>${escapeHtml(b)}</b></p>`).join(''));
    }
    dialog(dom.tzVonkuSheet, !!s, () => (shows(state, 'terazky') ? dom.tzScena : null));
}
