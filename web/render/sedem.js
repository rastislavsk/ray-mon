// Karta 7 dní: prehľad dní ako predpoveď počasia (nadpis s najlepším dňom, súčet
// týždňa, riadky so zeleným pásom okna), detail dňa „Z čoho dom v ten deň žije“ (docs/navrhy/7dni-detail-dna.html, A)
// a detail týždňa so stĺpcami a mapou hodina × deň. Všetko počíta shared/sedem-dni.js a shared/sedem-detail.js
// a texty sú v shared/messages.js - tu sa len zapisuje do DOM.

import { escapeHtml, weekDayPosition } from '../../shared/format.js';
import { voiceTexts } from '../../shared/messages.js';
import { detailDna, GRAF, odcitanieHodiny, pasDni, sedemDetail } from '../../shared/sedem-detail.js';
import { sedemModel, sedemWeekModel, WEEK_BARS, WEEK_HEAT } from '../../shared/sedem-dni.js';
import { spotrebicePlanu } from '../../shared/spotreba-dna.js';
import { tokIcon, vecIcon, weatherIcon } from './icons.js';
import { dashboard, shows } from '../state.js';
import { setHtml, setText, show } from './write.js';

/** @typedef {import('../dom.js').Dom} Dom */
/** @typedef {ReturnType<typeof voiceTexts>} Texts pevné texty v tóne appky */
/** @typedef {import('../state.js').AppState} AppState */
/** @typedef {import('../../shared/sedem-dni.js').SedemData} SedemData */

/**
 * Riadky dní. Riadok je tlačidlo s celým znením pre čítačku; zelený pás má toľko úsekov, koľko
 * okien deň má, bez okna je prázdny. Ikona je ozdoba, deň bez oblačnosti v dátach ju nemá.
 * Medzera pred kWh nie je vidieť (riadok je mriežka), ale bez nej by text riadku bol „Dnes63 kWh“.
 * @param {import('../../shared/sedem-dni.js').SedemModel['rows']} rows
 */
function rowsHtml(rows) {
    return rows
        .map(
            (r) =>
                `<button type="button" class="day${r.best ? ' best' : ''}" data-day="${r.index}" aria-label="${escapeHtml(r.label)}">` +
                `<span class="dn">${escapeHtml(r.name)}</span>` +
                (r.weather ? weatherIcon(r.weather) : '<span class="wi"></span>') +
                `<span class="rng">${r.band.map((b) => `<i style="left:${b.left}%;width:${b.width}%"></i>`).join('')}</span>` +
                ` <em>${escapeHtml(r.kwh)}</em></button>`,
        )
        .join('');
}

/** Tri čísla v detaile týždňa: veľké číslo a popisok pod ním. @param {Array<{ value: string, label: string }>} nums */
const numsHtml = (nums) => nums.map((n) => `<div><b>${escapeHtml(n.value)}</b>${escapeHtml(n.label)}</div>`).join('');

/** Prehľad dní, výzvy a stavy bez dát. @param {ReturnType<typeof sedemModel>} m @param {Dom} dom @param {Texts['SEDEM_TEXTS']} SEDEM_TEXTS */
function renderList(m, dom, SEDEM_TEXTS) {
    const ok = m.kind === 'ok';
    show(dom.sdTitle, m.kind !== 'ask');
    setText(dom.sdTitle, m.title);
    show(dom.sdSum, ok);
    setText(dom.sdSumText, m.sum);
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
    show(dom.sdDays, ok);
    dom.sdDays.classList.toggle('est', m.estimate);
    setHtml(dom.sdDays, rowsHtml(m.rows));
    show(dom.sdHint, ok);
    setText(dom.sdHint, SEDEM_TEXTS.hint);
}

/**
 * Pás 7 dní nad detailom (pasDni): skratka, ikona počasia, celé kWh - žlté, keď deň prekročí hranicu veľkých spotrebičov.
 * Deň prepne poslucháč v sedem-interactions.js.
 * @param {ReturnType<typeof pasDni>} dni
 */
const pasHtml = (dni) =>
    dni
        .map(
            (d) =>
                `<button type="button" class="dd-den" data-day="${d.index}" aria-label="${escapeHtml(d.label)}"${d.current ? ' aria-current="true"' : ''}${d.nad ? ' data-nad' : ''}>` +
                // Medzera za skratkou: bez nej by text tlačidla bol „So61“ a nesedel by so začiatkom jeho mena.
                `<b>${escapeHtml(d.kratko)}</b> ${d.ikona ? weatherIcon(d.ikona) : '<span class="wi"></span>'}<small>${escapeHtml(d.kwh)}</small></button>`,
        )
        .join('');

/**
 * Graf dňa ako SVG (model v shared/sedem-detail.js): ikony a teploty po troch hodinách, čiary a čísla osi, stĺpce
 * polhodín, jasná obloha, „teraz“, hodiny a plochy na ťuknutie. Zvolená hodina `hod` ostane sýta, ostatné stĺpce zoslabnú.
 * @param {ReturnType<typeof detailDna>['graf']} g @param {number | null} hod
 */
function grafSvg(g, hod) {
    const ciary = g.ciary.map((c) => `<path class="dd-mriezka" d="M0 ${c.y}H${g.w}"/>`).join('');
    // Čísla osi až po stĺpcoch: stoja v ploche grafu a vysoký večerný stĺpec ich nesmie zakryť.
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

/** Posledný výpočet detailu - nový len pri iných dátach či v inej minúte. */
let pamat = { kluc: /** @type {unknown[]} */ ([]), sd: /** @type {ReturnType<typeof sedemDetail> | null} */ (null) };

/**
 * Detail všetkých dní (sedemDetail) - drahší výpočet, preto ho render drží, kým sa nezmenia dáta, s ktorými ráta.
 * Susedné dni pri listovaní tak nerátajú nič znova. @param {SedemData & AppState} state
 */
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
    return /** @type {ReturnType<typeof sedemDetail>} */ (pamat.sd);
}

/** Detail dňa. @param {SedemData & AppState} state @param {number} index @param {Dom} dom */
function renderDay(state, index, dom) {
    const SEDEM_TEXTS = voiceTexts(state.voice).SEDEM_TEXTS;
    const sd = detailTyzdna(state);
    const d = detailDna(state, sd, index, state.voice);
    const days = state.forecast.days;
    setText(dom.sdDayBackText, SEDEM_TEXTS.back);
    // Na úzkom telefóne sa pás dní posúva do strán - nový deň sa postaví do stredu pásu.
    if (setHtml(dom.sdDayStrip, pasHtml(pasDni(sd, index, d.odhad)))) {
        const chip = dom.sdDayStrip.querySelector('[aria-current]');
        if (chip instanceof HTMLElement) dom.sdDayStrip.scrollLeft = chip.offsetLeft - (dom.sdDayStrip.clientWidth - chip.offsetWidth) / 2;
    }
    // Po prelistovaní dňa ho ohlási čítačka.
    setText(dom.sdDayLive, weekDayPosition(days[index].date, index, days.length));
    setText(dom.sdDayTitle, d.title);
    show(dom.sdDaySub, d.sub !== '');
    setText(dom.sdDaySub, d.sub);
    dom.sdDayVelke.classList.toggle('est', d.odhad);
    setText(dom.sdDayKwh, d.velke);
    setText(dom.sdDayVeta, d.veta);
    renderGraf(state, sd, d, index, dom);
    renderSpotreba(d, SEDEM_TEXTS, dom);
}

/**
 * Graf dňa s čítaním zvolenej hodiny a legendou.
 * @param {SedemData & AppState} state @param {ReturnType<typeof sedemDetail>} sd @param {ReturnType<typeof detailDna>} d
 * @param {number} index @param {Dom} dom
 */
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

/**
 * Spotreba po zdrojoch, auto zo slnka, kto koľko minie, kedy čo zapnúť a počasie podrobne.
 * @param {ReturnType<typeof detailDna>} d @param {Texts['SEDEM_TEXTS']} SEDEM_TEXTS @param {Dom} dom
 */
function renderSpotreba(d, SEDEM_TEXTS, dom) {
    const Z = SEDEM_TEXTS.detailZdroje;
    setText(dom.sdDaySpN, SEDEM_TEXTS.detailSpotreba);
    setText(dom.sdDaySp, `${d.spotreba.spolu} kWh`);
    setHtml(
        dom.sdDayStoh,
        d.spotreba.zdroje.map((z) => (z.podiel > 0 ? `<i data-t="${z.k}" style="flex:${z.podiel} 1 0"></i>` : '')).join(''),
    );
    setHtml(
        dom.sdDayZdroje,
        d.spotreba.zdroje.map((z) => `<p><b>${escapeHtml(z.text)}</b><small><i data-t="${z.k}"></i>${Z[z.k]}</small></p>`).join(''),
    );
    setText(dom.sdDayVon, d.spotreba.von);
    show(dom.sdDayAuto, d.spotreba.auto !== null);
    setHtml(
        dom.sdDayAuto,
        d.spotreba.auto === null ? '' : `${vecIcon('auto')}<span>${SEDEM_TEXTS.detailAuto}</span><b>${d.spotreba.auto} km</b>`,
    );
    setText(dom.sdDayKtoN, SEDEM_TEXTS.detailKto);
    setHtml(
        dom.sdDayKto,
        d.kto
            .map(
                (k) =>
                    `<p class="dd-kto">${k.id === 'dom' ? tokIcon('dom') : vecIcon(k.id === 'spotrebice' ? 'pracka' : k.id)}` +
                    `<span>${SEDEM_TEXTS.detailVeci[k.id]}</span><span class="dd-pruh" aria-hidden="true"><i style="width:${k.sirka}%"></i></span><b>${escapeHtml(k.text)}<span class="sr"> kWh</span></b></p>`,
            )
            .join(''),
    );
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

/** Stĺpce dní ako SVG: najlepší zelený, ostatné biele priesvitné, nad stĺpcom kWh. @param {ReturnType<typeof sedemWeekModel>['bars']} bars */
function barsSvg(bars) {
    const B = WEEK_BARS;
    const cols = bars
        .map(
            (b) =>
                `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="5" class="wb${b.best ? ' best' : ''}"/>` +
                `<text x="${b.cx}" y="${b.y - 6}" class="wb-v">${escapeHtml(b.value)}</text>` +
                `<text x="${b.cx}" y="${B.labelY}" class="wb-n">${escapeHtml(b.name)}</text>`,
        )
        .join('');
    return `<svg viewBox="0 0 ${B.w} ${B.h}" aria-hidden="true">${cols}</svg>`;
}

/** Mapa hodina × deň ako SVG. @param {ReturnType<typeof sedemWeekModel>['heat']} h */
function heatSvg(h) {
    const hours = h.hours.map((t) => `<text x="${t.x}" y="10" class="hm-t">${t.label}</text>`).join('');
    const days = h.days.map((t) => `<text x="0" y="${t.y}" class="hm-d">${escapeHtml(t.label)}</text>`).join('');
    const cells = h.cells
        .map(
            (c) =>
                `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="3" class="hc${c.sun ? ' sun' : ''}" fill-opacity="${c.opacity}"/>`,
        )
        .join('');
    return `<svg viewBox="0 0 ${WEEK_HEAT.w} ${h.h}" aria-hidden="true">${hours}${days}${cells}</svg>`;
}

/** Detail týždňa. @param {SedemData} data @param {Dom} dom @param {AppState['voice']} voice */
function renderWeek(data, dom, voice) {
    const SEDEM_TEXTS = voiceTexts(voice).SEDEM_TEXTS;
    const w = sedemWeekModel(data, voice);
    setText(dom.sdWeekBackText, SEDEM_TEXTS.back);
    setText(dom.sdWeekTitle, SEDEM_TEXTS.weekTitle);
    setText(dom.sdWeekRange, w.range);
    dom.sdWeekNums.classList.toggle('est', data.known === 'poloha');
    setHtml(dom.sdWeekNums, numsHtml(w.nums));
    setText(dom.sdBarsTitle, SEDEM_TEXTS.bars);
    setHtml(dom.sdBars, barsSvg(w.bars));
    dom.sdBars.setAttribute('aria-label', w.barsText);
    setText(dom.sdHeatTitle, SEDEM_TEXTS.heat);
    setHtml(dom.sdHeat, heatSvg(w.heat));
    dom.sdHeat.setAttribute('aria-label', w.heatText);
    setText(dom.sdHeatNote, SEDEM_TEXTS.heatNote);
    setText(dom.sdWeekMsgTitle, w.message.title);
    setText(dom.sdWeekMsgBody, w.message.body);
}

/**
 * Odkiaľ sa otvorený detail otvoril: riadok dňa (index) alebo súčet týždňa, a posun prehľadu
 * v tej chvíli. Po návrate (‹ 7 dní, Späť, Escape, ťah) sa prehľad posunie, kde bol, a fokus
 * sa vráti na to tlačidlo. @type {{ from: number | 'week', y: number } | null}
 */
let opened = null;

/**
 * Otvorenie a zatvorenie detailu: detail začína hore s fokusom na „‹ 7 dní“, prehľad sa po
 * návrate vráti na svoje miesto. V prehľade so stĺpcami je detail len v stĺpci 7 dní - stránka sa
 * posunie len toľko, aby bol jeho začiatok vidieť.
 * @param {AppState} state @param {'day' | 'week' | null} detail @param {Dom} dom
 * @param {number} y posun stránky pred prekreslením - skrytý prehľad by ho skrátil
 */
function moveFocus(state, detail, dom, y) {
    if (detail && !opened) {
        opened = { from: detail === 'week' ? 'week' : state.weekDay, y };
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

/** @param {AppState} state @param {Dom} dom */
export function renderSedem(state, dom) {
    // Detail patrí karte 7 dní; s inou kartou sa zatvára a návrat na pôvodné miesto prepadá.
    if (!shows(state, '7dni')) return void (opened = null);
    const m = sedemModel(state, { online: state.online, voice: state.voice });
    // Detail má zmysel len s predpoveďou; bez nej ostáva prehľad so stavom karty.
    const data = m.kind === 'ok' ? /** @type {SedemData} */ (state) : null;
    const detail = data ? state.weekDetail : null;
    const y = window.scrollY;
    show(dom.sdList, !detail);
    show(dom.sdDay, detail === 'day');
    show(dom.sdWeek, detail === 'week');
    renderList(m, dom, voiceTexts(state.voice).SEDEM_TEXTS);
    if (data && detail === 'day')
        renderDay({ ...state, forecast: data.forecast }, Math.min(state.weekDay, data.forecast.days.length - 1), dom);
    if (data && detail === 'week') renderWeek(data, dom, state.voice);
    moveFocus(state, detail, dom, y);
}
