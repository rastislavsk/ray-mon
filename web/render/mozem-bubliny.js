import { HOUR_RANGE } from '../../shared/chart-model.js';
import { escapeHtml } from '../../shared/format.js';
import { DNES_BUBLINY } from '../../shared/messages-core.js';
import { kartaIcon, vecIcon, weatherIcon } from './icons.js';

const DEN = 24 * 60;
const naOsi = (min) => `${((100 * min) / DEN).toFixed(2)}%`;

const popisky = (body) =>
    `<div class="bb-popisky" aria-hidden="true">${body.map((b) => `<span style="left:${b.x.toFixed(2)}%">${b.text}</span>`).join('')}</div>`;

const legenda = (veci) =>
    `<p class="bb-leg" aria-hidden="true">${veci.map((v) => `<span><i data-druh="${v.druh}"></i>${escapeHtml(v.text)}</span>`).join('')}</p>`;

const pozn = (text) => (text ? `<p class="bb-pozn">${escapeHtml(text)}</p>` : '');

function velke(b) {
    const den =
        b.den.rise !== null && b.den.set !== null
            ? `<i class="bb-den" style="left:${naOsi(b.den.rise)};width:${naOsi(b.den.set - b.den.rise)}"></i>`
            : '';
    const okno = b.okno ? `<i class="bb-okno" style="left:${naOsi(b.okno.od)};width:${naOsi(b.okno.do - b.okno.od)}"></i>` : '';
    const os =
        `<div class="bb-os" aria-hidden="true">${den}${okno}<i class="bb-teraz" style="left:${naOsi(b.nowMin)}"></i></div>` +
        popisky([0, 6, 12, 18, 24].map((h) => ({ text: String(h), x: (100 * h) / 24 })));
    const leg = legenda([
        ...(b.okno ? [{ druh: 'okno', text: `${DNES_BUBLINY.okno} ${b.oknoText}` }] : []),
        { druh: 'teraz', text: DNES_BUBLINY.teraz },
    ]);
    const veci = b.veci.length
        ? `<ul class="bb-veci">${b.veci
              .map(
                  (v) =>
                      `<li${v.slnko ? ' data-slnko' : ''}><span class="bb-kruh">${vecIcon(v.id)}</span>${escapeHtml(v.name)}<b>${v.cas}</b></li>`,
              )
              .join('')}</ul>`
        : '';
    return os + leg + veci + pozn(b.pozn);
}

function strecha(b) {
    const W = 240;
    const H = 100;
    const od = HOUR_RANGE.min;
    const po = HOUR_RANGE.max;
    const top = Math.max(0.1, ...b.predpoved.map((p) => p.kw), ...b.namerane.map((p) => p.kw)) * 1.08;
    const x = ( h) => ((Math.min(po, Math.max(od, h)) - od) / (po - od)) * W;
    const y = ( kw) => H - (kw / top) * H;
    const ciara = ( pts) =>
        pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.hour).toFixed(1)},${y(p.kw).toFixed(1)}`).join('');
    const plocha = ( pts) =>
        pts.length ? `${ciara(pts)}L${x(pts[pts.length - 1].hour).toFixed(1)},${H}L${x(pts[0].hour).toFixed(1)},${H}Z` : '';
    const pred = b.predpoved.filter((p) => p.hour >= od && p.hour <= po);
    const mer = b.namerane.filter((p) => p.hour >= od && p.hour <= po);
    const teraz =
        b.nowMin === null ? '' : `<i class="bb-teraz" style="left:${(((b.nowMin / 60 - od) / (po - od)) * 100).toFixed(2)}%"></i>`;
    const cisla = `<div class="bb-cisla">${b.cisla.map((c) => `<p><b>${escapeHtml(c.value)}</b> ${escapeHtml(c.label)}</p>`).join('')}</div>`;
    const graf =
        `<div class="bb-krivka" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">` +
        `<path class="bb-pred-plocha" d="${plocha(pred)}"/><path class="bb-pred" d="${ciara(pred)}"/>` +
        (mer.length ? `<path class="bb-mer-plocha" d="${plocha(mer)}"/><path class="bb-mer" d="${ciara(mer)}"/>` : '') +
        `</svg>${teraz}</div>` +
        popisky([6, 9, 12, 15, 18, 21].map((h) => ({ text: String(h), x: ((h - od) / (po - od)) * 100 })));
    return (
        cisla +
        graf +
        legenda([
            { druh: 'namerane', text: DNES_BUBLINY.namerane },
            { druh: 'predpoved', text: DNES_BUBLINY.predpoved },
        ])
    );
}

const eq = (b) =>
    `<ul class="bb-eq">${b.riadky
        .map((r) => `<li>${kartaIcon(r.ikona)}<b>${escapeHtml(`${r.value} ${r.label}`)}</b><span>${escapeHtml(r.ako)}</span></li>`)
        .join('')}</ul>`;

const predpoved = (b) =>
    `<ul class="bb-hodiny">${b.hodiny
        .map(
            (h) =>
                `<li><span>${h.cas}</span>${h.weather ? weatherIcon(h.weather) : '<i class="wi"></i>'}<b>${h.temp ?? ''}</b>` +
                `${h.zrazky ? `<span class="bb-zrazky">${escapeHtml(h.zrazky)}</span>` : ''}</li>`,
        )
        .join('')}</ul>${pozn(b.pozn)}`;

const stlpce = (st, trieda = '') =>
    `<ol class="bb-stlpce${trieda ? ` ${trieda}` : ''}" aria-hidden="true">${st
        .map(
            (s) =>
                `<li${s.druh ? ` data-druh="${s.druh}"` : ''}><span class="bb-s"><b>${s.nad}</b><i style="height:${Math.max(2, s.pct).toFixed(1)}%"></i></span>` +
                `<span>${s.pod}</span></li>`,
        )
        .join('')}</ol>`;

const oblacnost = (b) =>
    stlpce(
        b.hodiny.map((h) => ({ pct: h.pct, nad: String(h.pct), pod: h.hour % 3 === 0 ? String(h.hour) : '' })),
        'bb-oblaky',
    ) + pozn(b.pozn);

function slnko(b) {
    const top = Math.max(0.1, ...b.stlpce.map((s) => s.kw));
    return (
        stlpce(
            b.stlpce.map((s) => ({
                pct: (100 * s.kw) / top,
                nad: s.kw >= top * 0.25 ? s.text : '',
                pod: s.hour % 3 === 0 ? String(s.hour) : '',
                druh: s.max ? 'max' : s.preslo ? 'preslo' : '',
            })),
        ) + pozn(b.pozn)
    );
}

function lepsie(b) {
    const top = Math.max(0.1, ...b.dni.map((d) => d.kwh));
    return (
        stlpce(
            b.dni.map((d) => ({ pct: (100 * d.kwh) / top, nad: d.text, pod: escapeHtml(d.name), druh: d.max ? 'max' : '' })),
            'bb-dni',
        ) + pozn(b.pozn)
    );
}

export function bublinaHtml(b) {
    if (b.kind === 'velke') return velke(b);
    if (b.kind === 'strecha') return strecha(b);
    if (b.kind === 'eq') return eq(b);
    if (b.kind === 'predpoved') return predpoved(b);
    if (b.kind === 'oblacnost') return oblacnost(b);
    if (b.kind === 'slnko') return slnko(b);
    return lepsie(b);
}
