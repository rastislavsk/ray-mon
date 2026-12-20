import { escapeHtml, weekDayPosition } from '../../shared/format.js';
import { voiceTexts } from '../../shared/messages.js';
import { KOPEC } from '../../shared/config.js';
import { detailDna, GRAF, menaDni, odcitanieHodiny, pasDni, sedemDetail } from '../../shared/sedem-detail.js';
import { sedemModel } from '../../shared/sedem-dni.js';
import { odcitanieMapy, tyzdenModel } from '../../shared/sedem-tyzden.js';
import { spotrebicePlanu } from '../../shared/spotreba-dna.js';
import { tokIcon, vecIcon, weatherIcon } from './icons.js';
import { dashboard, shows } from '../state.js';
import { setHtml, setText, show } from './write.js';

const kopecSvg = (k) =>
    `<svg class="kopec" viewBox="0 0 ${KOPEC.w} ${KOPEC.h}" preserveAspectRatio="none" aria-hidden="true">` +
    k.ticks.map((x) => `<path class="kp-os" d="M${x} 4V${KOPEC.zaklad}"/>`).join('') +
    `<path class="kp-dno" d="M0 ${KOPEC.zaklad}H${KOPEC.w}"/><path class="kp-vyroba" d="${k.all}"/>` +
    k.green.map((d) => `<path class="kp-velke" d="${d}"/>`).join('') +
    '</svg>';

const rowsHtml = (rows) =>
    rows
        .map(
            (r) =>
                `<button type="button" class="day" data-day="${r.index}" aria-label="${escapeHtml(r.label)}">` +
                `<b class="dn">${escapeHtml(r.name)}</b> <span class="dp">${escapeHtml(r.pct)}</span>` +
                kopecSvg(r.hill) +
                ` <em>${escapeHtml(r.kwh)} <small>kWh</small></em></button>`,
        )
        .join('');

const stohHtml = (zdroje) => zdroje.map((z) => (z.podiel > 0 ? `<i data-t="${z.k}" style="flex:${z.podiel} 1 0"></i>` : '')).join('');

function renderList(m, dom, SEDEM_TEXTS) {
    const ok = m.kind === 'ok';
    show(dom.sdTitle, m.kind !== 'ask');
    setText(dom.sdTitle, m.title);
    show(dom.sdSum, ok);
    setText(dom.sdSumKwh, m.week?.kwh ?? '');
    setText(dom.sdSumText, m.week?.text ?? '');
    setHtml(dom.sdSumStoh, stohHtml(m.week?.zdroje ?? []));
    show(dom.sdSub, m.sub !== '');
    setText(dom.sdSub, m.sub);
    show(dom.sdRetry, m.retry);
    setText(dom.sdRetry, SEDEM_TEXTS.retry);
    show(dom.sdAsk, m.ask);
    setText(dom.sdAskTitle, SEDEM_TEXTS.askTitle);
    setText(dom.sdAskText, SEDEM_TEXTS.askText);
    setText(dom.sdAskBtn, SEDEM_TEXTS.askBtn);
    show(dom.sdGuess, m.guess !== null);
    setText(dom.sdGuessTitle, SEDEM_TEXTS.guessTitle);
    setText(dom.sdGuessText, m.guess ?? '');
    setText(dom.sdGuessBtn, SEDEM_TEXTS.guessBtn);
    show(dom.sdDni, ok);
    dom.sdDays.classList.toggle('est', m.estimate);
    setHtml(dom.sdDays, rowsHtml(m.rows));
    setHtml(dom.sdHours, m.hours.map((h) => `<span style="left:${h.left}%">${h.text}</span>`).join(''));
    setHtml(
        dom.sdLegend,
        `<span><b>%</b> ${SEDEM_TEXTS.mapaPodiel}</span><span><i data-t="slnko"></i>${SEDEM_TEXTS.legenda.vyroba}</span><span><i data-t="velke"></i>${SEDEM_TEXTS.legenda.velke}</span>`,
    );
}

const pasHtml = (dni) =>
    dni
        .map(
            (d) =>
                `<button type="button" class="dd-den" data-day="${d.index}" aria-label="${escapeHtml(d.label)}">` +
                `<b>${escapeHtml(d.kratko)}</b> ${d.ikona ? weatherIcon(d.ikona) : '<span class="wi"></span>'}` +
                `${d.teploty ? `<span class="dd-max">${escapeHtml(d.teploty.max)}</span> <small>${escapeHtml(d.teploty.min)}</small>` : ''}</button>`,
        )
        .join('');

const menaHtml = (dni) =>
    dni
        .map(
            (d) =>
                `<button type="button" class="dd-den" data-day="${d.index}" aria-label="${escapeHtml(d.label)}"${d.current ? ' aria-current="true"' : ''}>` +
                `<b>${escapeHtml(d.kratko)}</b></button>`,
        )
        .join('');

function grafSvg(g, hod) {
    const ciary = g.ciary.map((c) => `<path class="dd-mriezka" d="M0 ${c.y}H${g.w}"/>`).join('');
    const cisla = g.ciary.map((c) => `<text x="${g.w}" y="${c.y - GRAF.cisloNad}" text-anchor="end">${escapeHtml(c.text)}</text>`).join('');
    const stlpce = g.stlpce
        .map(
            (s) =>
                `<g${hod !== null && s.hod !== hod ? ' class="dd-tlm"' : ''}>` +
                s.casti.map((c) => `<rect x="${s.x}" y="${c.y}" width="${s.w}" height="${c.h}" data-t="${c.tone}"/>`).join('') +
                '</g>',
        )
        .join('');
    const jasna = g.jasna ? `<path class="dd-jasna" d="${g.jasna}"/>` : '';
    const teraz = g.teraz === null ? '' : `<path class="dd-teraz" d="M${g.teraz} ${GRAF.hore}V${g.zaklad}"/>`;
    const hodiny = g.hodiny
        .map((h) => `<text x="${h.x}" y="${g.zaklad + GRAF.hodinyY}" text-anchor="${h.kotva}">${h.text}</text>`)
        .join('');
    const bloky = g.bloky
        .map(
            (b) =>
                (b.ikona ? weatherIcon(b.ikona, `x="${b.ikonaX}" y="${GRAF.ikonyY}" width="24" height="24"`) : '') +
                (b.teplota === null
                    ? ''
                    : `<text class="dd-t" x="${b.x}" y="${GRAF.teplotyY}" text-anchor="middle">${escapeHtml(b.teplota)}</text>`),
        )
        .join('');
    const tuk = g.tuk.map((t) => `<rect class="dd-tuk" data-h="${t.hod}" x="${t.x}" y="0" width="${t.w}" height="${g.h}"/>`).join('');
    return `<svg viewBox="0 0 ${g.w} ${g.h}" aria-hidden="true">${ciary}${stlpce}${jasna}${teraz}${cisla}${hodiny}${bloky}${tuk}</svg>`;
}

let pamat = { kluc:  ([]), sd:  (null) };

function detailTyzdna(state) {
    const kluc = [
        state.forecast,
        state.ucenie,
        state.bojler,
        state.bezi,
        state.doma,
        state.tariff,
        state.site,
        state.plant,
        state.pv,
        state.autoDen,
        state.domDnes,
        state.known,
        Math.floor(state.now.getTime() / 60000),
    ];
    if (!pamat.sd || kluc.some((k, i) => k !== pamat.kluc[i])) {
        pamat = { kluc, sd: sedemDetail(state, spotrebicePlanu(state.doma, state.bojler, state.now)) };
    }
    return  (pamat.sd);
}

export function renderHlavaDna(state, index, dom) {
    if (!state.forecast?.days.length) return;
    const data =  (state);
    const sd = detailTyzdna(data);
    const d = detailDna(data, sd, index, state.voice);
    if (setHtml(dom.sdDayStrip, menaHtml(menaDni(sd, index)))) {
        const chip = dom.sdDayStrip.querySelector('[aria-current]');
        if (chip instanceof HTMLElement) dom.sdDayStrip.scrollLeft = chip.offsetLeft - (dom.sdDayStrip.clientWidth - chip.offsetWidth) / 2;
    }
    setText(dom.sdDayTitle, d.title);
    show(dom.sdDaySub, d.sub !== '');
    setText(dom.sdDaySub, d.sub);
}

function renderDay(state, index, dom) {
    const SEDEM_TEXTS = voiceTexts(state.voice).SEDEM_TEXTS;
    const sd = detailTyzdna(state);
    const d = detailDna(state, sd, index, state.voice);
    const days = state.forecast.days;
    renderHlavaDna(state, index, dom);
    setText(dom.sdDayLive, weekDayPosition(days[index].date, index, days.length));
    dom.sdDayVelke.classList.toggle('est', d.odhad);
    setText(dom.sdDayKwh, d.velke);
    setText(dom.sdDayVeta, d.veta);
    renderGraf(state, sd, d, index, dom);
    renderSpotreba(d, SEDEM_TEXTS, dom);
}

function renderGraf(state, sd, d, index, dom) {
    const SEDEM_TEXTS = voiceTexts(state.voice).SEDEM_TEXTS;
    const odc = odcitanieHodiny(sd, index, state.weekHour, state.voice);
    setText(dom.sdDayOdcN, odc.nadpis);
    setText(dom.sdDayOdcT, odc.text);
    setHtml(dom.sdDayChart, grafSvg(d.graf, state.weekHour));
    dom.sdDayChart.setAttribute('aria-label', d.popis);
    const Z = SEDEM_TEXTS.detailZdroje;
    const leg = [
        ...d.spotreba.zdroje.map((z) => `<span><i data-t="${z.k}"></i>${Z[z.k]}</span>`),
        `<span><i data-t="navyse"></i>${SEDEM_TEXTS.detailLegenda.navyse}</span>`,
        `<span><i data-t="jasna"></i>${SEDEM_TEXTS.detailLegenda.jasna}</span>`,
    ];
    setHtml(dom.sdDayLegend, leg.join(''));
}

function renderZdroje(s, SEDEM_TEXTS, el) {
    const Z = SEDEM_TEXTS.detailZdroje;
    setText(el.nadpis, SEDEM_TEXTS.detailSpotreba);
    setText(el.spolu, `${s.spolu} kWh`);
    setHtml(el.stoh, stohHtml(s.zdroje));
    setHtml(el.zdroje, s.zdroje.map((z) => `<p><b>${escapeHtml(z.text)}</b><small><i data-t="${z.k}"></i>${Z[z.k]}</small></p>`).join(''));
    setText(el.von, s.von);
}

const ktoHtml = (kto, SEDEM_TEXTS) =>
    kto
        .map(
            (k) =>
                `<p class="dd-kto">${k.id === 'dom' ? tokIcon('dom') : vecIcon(k.id === 'spotrebice' ? 'pracka' : k.id)}` +
                `<span>${SEDEM_TEXTS.detailVeci[k.id]}</span><span class="dd-pruh" aria-hidden="true"><i style="width:${k.sirka}%"></i></span><b>${escapeHtml(k.text)}<span class="sr"> kWh</span></b></p>`,
        )
        .join('');

function renderSpotreba(d, SEDEM_TEXTS, dom) {
    renderZdroje(d.spotreba, SEDEM_TEXTS, {
        nadpis: dom.sdDaySpN,
        spolu: dom.sdDaySp,
        stoh: dom.sdDayStoh,
        zdroje: dom.sdDayZdroje,
        von: dom.sdDayVon,
    });
    show(dom.sdDayAuto, d.spotreba.auto !== null);
    setHtml(
        dom.sdDayAuto,
        d.spotreba.auto === null ? '' : `${vecIcon('auto')}<span>${SEDEM_TEXTS.detailAuto}</span><b>${d.spotreba.auto} km</b>`,
    );
    setText(dom.sdDayKtoN, SEDEM_TEXTS.detailKto);
    setHtml(dom.sdDayKto, ktoHtml(d.kto, SEDEM_TEXTS));
    show(dom.sdDayKedyD, d.kedy.length > 0);
    setText(dom.sdDayKedyN, SEDEM_TEXTS.detailKedy);
    setHtml(
        dom.sdDayKedy,
        d.kedy.map((k) => `<p class="dd-riadok"><span>${escapeHtml(k.meno)}</span><span>${escapeHtml(k.text)}</span></p>`).join(''),
    );
    setText(dom.sdDayPocN, SEDEM_TEXTS.detailPocasie);
    setHtml(
        dom.sdDayPoc,
        d.pocasie.map((p) => `<p class="dd-riadok"><span>${escapeHtml(p.k)}</span><span>${escapeHtml(p.v)}</span></p>`).join(''),
    );
}

function mapaSvg(m, zvolene, SEDEM_TEXTS) {
    const dni = m.dni
        .map(
            (d) =>
                `<text class="mh-den" x="${d.x}" y="${m.menoY}" text-anchor="middle">${escapeHtml(d.meno)}</text>` +
                `<text class="dd-t" x="${d.x}" y="${m.pctY}" text-anchor="middle">${d.pct}</text>`,
        )
        .join('');
    const hodiny = m.hodiny.map((h) => `<text x="${h.x}" y="${h.y}" text-anchor="end">${h.text}</text>`).join('');
    const policka = m.policka
        .map((p) => `<rect x="${p.x + 0.5}" y="${p.y}" width="${p.w - 1}" height="${p.v - 1}" rx="2" fill="${p.farba}"/>`)
        .join('');
    const p = zvolene && m.policka.find((x) => x.d === zvolene.d && x.h === zvolene.h);
    const ram = p ? `<rect class="mh-ram" x="${p.x}" y="${p.y - 0.5}" width="${p.w}" height="${p.v}" rx="3"/>` : '';
    const tuk = m.policka
        .map((x) => `<rect class="dd-tuk" data-d="${x.d}" data-h="${x.h}" x="${x.x}" y="${x.y}" width="${x.w}" height="${x.v}"/>`)
        .join('');
    return (
        `<svg viewBox="0 0 ${m.w} ${m.h}" aria-hidden="true">${dni}${hodiny}${policka}` +
        `<text class="mh-popis" x="${m.popisX}" y="${m.popisY}" text-anchor="middle">${SEDEM_TEXTS.mapaPodiel}</text>${ram}${tuk}</svg>`
    );
}

function renderWeek(state, sd, dom) {
    const SEDEM_TEXTS = voiceTexts(state.voice).SEDEM_TEXTS;
    const w = tyzdenModel(state, sd, state.voice);
    setText(dom.sdWeekBackText, SEDEM_TEXTS.back);
    setText(dom.sdWeekTitle, SEDEM_TEXTS.weekTitle);
    setText(dom.sdWeekRange, w.rozsah);
    setHtml(dom.sdWeekStrip, pasHtml(pasDni(sd)));
    dom.sdWeekVelke.classList.toggle('est', w.odhad);
    setText(dom.sdWeekKwh, w.velke);
    setText(dom.sdWeekVeta, w.veta);
    const odc = odcitanieMapy(sd, state.weekCell, state.voice);
    setText(dom.sdWeekOdcN, odc.nadpis);
    setText(dom.sdWeekOdcT, odc.text);
    const { skala } = w.mapa;
    setHtml(
        dom.sdWeekSkala,
        `<span>0</span>${skala.farby.map((f) => `<i style="background:${f}"></i>`).join('')}<span>${skala.max} ${SEDEM_TEXTS.mapaZaHodinu}</span>`,
    );
    setHtml(dom.sdWeekMap, mapaSvg(w.mapa, state.weekCell, SEDEM_TEXTS));
    dom.sdWeekMap.setAttribute('aria-label', w.mapa.popis);
    renderZdroje(w.spotreba, SEDEM_TEXTS, {
        nadpis: dom.sdWeekSpN,
        spolu: dom.sdWeekSp,
        stoh: dom.sdWeekStoh,
        zdroje: dom.sdWeekZdroje,
        von: dom.sdWeekVon,
    });
    setText(dom.sdWeekKtoN, SEDEM_TEXTS.detailKto);
    setHtml(dom.sdWeekKto, ktoHtml(w.kto, SEDEM_TEXTS));
}

let opened = null;

function moveFocus(state, detail, dom, y) {
    if (detail && opened?.detail !== detail) {
        opened = { ...(opened ?? { from: detail === 'week' ?  ('week') : state.weekDay, y }), detail };
        const dash = dashboard(state);
        if (!dash) window.scrollTo(0, 0);
        (detail === 'week' ? dom.sdWeekBack : dom.sdDayBack).focus({ preventScroll: !dash });
    } else if (!detail && opened) {
        const { from } = opened;
        window.scrollTo(0, opened.y);
        opened = null;
        const to = from === 'week' ? dom.sdSum : dom.sdDays.querySelector(`[data-day="${from}"]`);
        if (to instanceof HTMLElement) to.focus({ preventScroll: true });
    }
}

export function renderSedem(state, dom) {
    if (!shows(state, '7dni')) return void (opened = null);
    const data = state.known !== 'nic' && state.forecast?.days.length ?  (state) : null;
    const sd = data && detailTyzdna(data);
    const m = sedemModel(state, sd, { online: state.online, voice: state.voice });
    const detail = data ? state.weekDetail : null;
    const y = window.scrollY;
    show(dom.sdList, !detail);
    show(dom.sdDay, detail === 'day');
    show(dom.sdWeek, detail === 'week');
    renderList(m, dom, voiceTexts(state.voice).SEDEM_TEXTS);
    if (data && detail === 'day') renderDay(data, Math.min(state.weekDay, data.forecast.days.length - 1), dom);
    if (data && sd && detail === 'week') renderWeek(data, sd, dom);
    moveFocus(state, detail, dom, y);
}
