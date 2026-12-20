import { BUBLINY, dnesBublina } from '../../shared/dnes-bubliny.js';
import { denVysvetlenie, dnesFaza, dnesKarty } from '../../shared/dnes-faza.js';
import { dnesNeboModel } from '../../shared/dnes-nebo.js';
import { escapeHtml } from '../../shared/format.js';
import { DNES_BUBLINY, DNES_TEXTS, voiceTexts } from '../../shared/messages-core.js';
import { mozemSkyModel } from '../../shared/mozem-sky.js';
import { syncBodky } from '../mozem-karty.js';
import { dashboard, shows } from '../state.js';
import { kartaIcon, vecIcon, weatherIcon } from './icons.js';
import { bublinaHtml } from './mozem-bubliny.js';
import { kresliPocasie } from './teraz.js';
import { dialog, setHtml, setText, show } from './write.js';

export function wordSize(word) {
    return word.length <= 7 ? 46 : word.length <= 11 ? 38 : word.length <= 16 ? 32 : 26;
}

const wordStyle = (slova) =>
    `--word:${Math.min(...slova.map(wordSize))}px;--word-len:${Math.max(1, ...slova.flatMap((s) => s.split(/\s+/)).map((w) => w.length))}`;

const CAS = /\d\d:\d\d(?: – \d\d:\d\d)?/g;

const sCasmi = (text) => escapeHtml(text).replace(CAS, (t) => `<strong class="cas">${t}</strong>`);

function renderCard(m, dom, voice) {
    const MOZEM_SKY_TEXTS = voiceTexts(voice).MOZEM_SKY_TEXTS;
    show(dom.mzRetry, m.retry);
    setText(dom.mzRetry, MOZEM_SKY_TEXTS.retry);
    show(dom.mzGuess, !!m.guess);
    setText(dom.mzGuessTitle, MOZEM_SKY_TEXTS.guessTitle);
    setText(dom.mzGuessText, m.guess);
    setText(dom.mzGuessBtn, MOZEM_SKY_TEXTS.guessBtn);
    show(dom.mzAsk, m.ask);
    setText(dom.mzAskTitle, MOZEM_SKY_TEXTS.askTitle);
    setText(dom.mzAskText, MOZEM_SKY_TEXTS.askText);
    setText(dom.mzAskBtn, MOZEM_SKY_TEXTS.askBtn);
}

function renderNebo(n, state, dom) {
    show(dom.mzNebo, !!n);
    show(dom.mzOsObal, !!n);
    if (!n) return;
    setHtml(dom.mzKw, `<b>${escapeHtml(n.kw)}</b><small>kW</small>`);
    dom.mzStav.dataset.druh = n.druh;
    setHtml(dom.mzStav, `<i aria-hidden="true"></i><b>${escapeHtml(n.slovo)}</b><span>${escapeHtml(n.cas)}</span>`);
    const o = n.os;
    dom.mzOs.setAttribute('aria-label', DNES_TEXTS.os);
    dom.mzOs.setAttribute('aria-valuenow', String(o.min));
    dom.mzOs.setAttribute('aria-valuetext', n.veta);
    dom.mzOs.style.setProperty('--od', `${o.den.od}%`);
    dom.mzOs.style.setProperty('--do', `${o.den.do}%`);
    dom.mzOs.style.setProperty('--bezec', `${o.bezec}%`);
    setText(dom.mzOsVychod, o.vychod);
    setText(dom.mzOsZapad, o.zapad);
    dom.mzOdtlacok.style.setProperty('--teraz', `${o.teraz}%`);
    dom.mzOdtlacok.setAttribute('aria-label', DNES_TEXTS.naTeraz);
    show(dom.mzOdtlacok, o.zvolene);
    const hra = state.mzHra ?? false;
    const rychlost = state.rychlost ?? 1;
    dom.mzHraj.setAttribute('aria-label', hra ? DNES_TEXTS.stoj : DNES_TEXTS.hraj);
    show(dom.mzIkonaHraj, !hra);
    show(dom.mzIkonaStoj, hra);
    setText(dom.mzRychlost, `${rychlost}×`);
    dom.mzRychlost.setAttribute('aria-label', DNES_TEXTS.rychlost(rychlost));
}

function renderPocasie(state, n, dom) {
    const p = state.liveSky && !dashboard(state) && n ? n.pocasie : null;
    show(dom.wx, !!p);
    if (!p || !n) return;
    kresliPocasie(dom.wx, p);
    dom.wx.toggleAttribute('data-dnes', true);
    dom.wx.style.setProperty('--mz-f', String(n.slnko ? n.slnko.f : 0.5));
    dom.wx.style.setProperty('--mz-h', String(n.slnko ? n.slnko.h : -1));
}

function predpovedHtml(k) {
    return (
        `<div class="k-wx">${k.weather ? weatherIcon(k.weather) : ''}<p class="k-popis">${escapeHtml(k.popis)}</p></div>` +
        `<p class="k-teplo"><span><span class="sr">najnižšia </span>${escapeHtml(k.min)}</span><i aria-hidden="true"></i>` +
        `<span><span class="sr">najvyššia </span>${escapeHtml(k.max)}</span></p>`
    );
}

function obsahHtml(k, slovo) {
    const text = ( t) => (t ? `<p class="k-text">${sCasmi(t)}</p>` : '');
    const val = ( v) => (v ? `<p class="k-val">${escapeHtml(v).replace(/ kWh$/, ' <small>kWh</small>')}</p>` : '');
    const bar = ( pct) =>
        pct === null ? '' : `<div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>`;
    if (k.kind === 'dnes' || k.kind === 'zajtra')
        return `<p${k.kind === 'dnes' ? ' id="mz-word"' : ''} class="k-slovo" style="${slovo}">${escapeHtml(k.word)}</p>${text(k.text)}`;
    if (k.kind === 'predpoved') return predpovedHtml(k);
    if (k.kind === 'oblacnost') return `<p class="k-val k-ikona">${weatherIcon('zamracene')}${escapeHtml(k.value)}</p>${bar(k.pct)}`;
    if (k.kind === 'eq')
        return `<ul class="eq">${k.eq
            .map((e) => `<li>${kartaIcon(e.ikona)}<b>${escapeHtml(e.value)}</b><span class="sr"> ${escapeHtml(e.label)}</span></li>`)
            .join('')}</ul>`;
    if (k.kind === 'strecha') return `${val(k.value)}${bar(k.pct)}${text(k.text)}`;
    if (k.kind === 'slnko')
        return (
            val(k.value) +
            `<div class="k-stlpce" aria-hidden="true">${k.stlpce
                .map((x) => `<i style="height:${Math.max(4, x.pct)}%"${x.max ? ' data-max' : ''}${x.preslo ? ' data-preslo' : ''}></i>`)
                .join('')}</div>${text(k.text)}`
        );
    return `${val(k.value)}${text(k.text)}`;
}

function tapHtml(k) {
    const trieda = k.kind === 'dnes' || k.kind === 'zajtra';
    if (trieda ? !k.chip : !BUBLINY.some((b) => b === k.kind)) return '';
    const meno = `${k.title}${trieda ? `: ${k.chip}` : ''}, ${DNES_BUBLINY.podrobnosti}`;
    return `<button type="button" class="cast-tap" data-bublina="${k.kind}" aria-haspopup="dialog" aria-label="${escapeHtml(meno)}"></button>`;
}

const dlazdicaHtml = (k, slovo) =>
    `<section class="karta glass"><div class="cast" data-kind="${k.kind}"><h2 class="glass-ttl">${escapeHtml(k.title)}</h2>` +
    `${obsahHtml(k, slovo)}${tapHtml(k)}</div></section>`;

function renderKarty(k, dom) {
    show(dom.mzKarty, k.length > 0);
    dom.mzKarty.setAttribute('aria-label', DNES_TEXTS.karty);
    const slovo = wordStyle(k.flatMap((x) => (x.kind === 'dnes' || x.kind === 'zajtra' ? [x.word] : [])));
    setHtml(dom.mzKarty, k.map((x) => dlazdicaHtml(x, slovo)).join(''));
    show(dom.mzPasOvladanie, k.length > 1);
    dom.mzPasSpat.setAttribute('aria-label', DNES_TEXTS.pasSpat);
    dom.mzPasDalej.setAttribute('aria-label', DNES_TEXTS.pasDalej);
    const zapisane = setHtml(dom.mzBodky, k.length > 1 ? k.map(() => '<i></i>').join('') : '');
    if (zapisane) syncBodky(dom.mzKarty, dom.mzBodky, [dom.mzPasSpat, dom.mzPasDalej]);
}

const znacka = (ok) =>
    `<svg class="znacka" viewBox="0 0 16 16" aria-hidden="true"><path d="${ok ? 'M4 8.5l2.6 2.6L12 5.6' : 'M5 8h6'}"/></svg>`;

function renderTrieda(state, dom) {
    const kedy = state.mzChip === 'dnes' || state.mzChip === 'zajtra' ? state.mzChip : null;
    const v = kedy && state.forecast ? denVysvetlenie(state, kedy, { voice: state.voice, devices: state.doma }) : null;
    if (v) {
        setText(dom.mzTriedaChip, v.chip);
        dom.mzTriedaChip.dataset.cls = v.cls;
        setText(dom.mzTriedaTitle, v.title);
        setText(dom.mzTriedaText, v.text);
        setHtml(
            dom.mzTriedaVeci,
            v.veci
                .map(
                    (x) =>
                        `<li data-ok="${x.ok}"><span class="vec-ico">${vecIcon(x.id)}${znacka(x.ok)}</span>${escapeHtml(x.name)}` +
                        `<span class="sr">${x.ok ? ': zmestí sa' : ': nezmestí sa'}</span></li>`,
                )
                .join(''),
        );
        setText(dom.mzTriedaQ, v.stupnicaTitle);
        setHtml(
            dom.mzTriedaStupnica,
            v.stupnica
                .map(
                    (s) =>
                        `<li data-cls="${s.cls}"${s.on ? ' aria-current="true"' : ''}><i aria-hidden="true"></i><b>${escapeHtml(s.label)}</b>` +
                        `<span>${escapeHtml(s.pop)}</span></li>`,
                )
                .join(''),
        );
        setText(dom.mzTriedaNote, v.note);
    }
    dialog(dom.mzTriedaSheet, !!v, () => opener(state, dom));
}

const opener = (state, dom) =>
    shows(state, 'mozem') && state.mzChip ? dom.mzKarty.querySelector(`[data-bublina="${state.mzChip}"]`) : null;

function renderBublina(state, m, d, dom) {
    const kind = BUBLINY.find((b) => b === state.mzChip);
    const b = kind && m && !m.ask ? dnesBublina(kind, state, m, d) : null;
    if (b) {
        setText(dom.mzBublinaQ, b.q);
        setText(dom.mzBublinaTitle, b.title);
        dom.mzBublinaSheet.dataset.kind = b.kind;
        setHtml(dom.mzBublinaObsah, bublinaHtml(b));
    }
    dialog(dom.mzBublinaSheet, !!b, () => opener(state, dom));
}

function renderAnnounce(m, dom) {
    if (!m) {
        delete dom.mzLive.dataset.state;
        setText(dom.mzLive, '');
        return;
    }
    if (m.state === 'loading' || m.ask) return;
    const before = dom.mzLive.dataset.state;
    const now = `${m.state} ${m.word}`;
    dom.mzLive.dataset.state = now;
    if (before && before !== now) setText(dom.mzLive, `${m.word}. ${m.lead}`);
}

export function renderMozem(state, dom) {
    renderTrieda(state, dom);
    if (!shows(state, 'mozem')) {
        renderBublina(state, null, null, dom);
        return renderAnnounce(null, dom);
    }
    const m = mozemSkyModel(state, { online: state.online, voice: state.voice, devices: state.doma, ranna: state.ranna });
    const d = m.ask || m.state === 'loading' ? null : dnesFaza(state, m.den, m.window, { voice: state.voice, devices: state.doma });
    const n = m.ask ? null : dnesNeboModel(state, state.mzCas ?? null, state.voice);
    renderCard(m, dom, state.voice);
    renderNebo(n, state, dom);
    renderPocasie(state, n, dom);
    renderKarty(m.ask ? [] : dnesKarty(m, d), dom);
    renderBublina(state, m, d, dom);
    renderAnnounce(m, dom);
}
