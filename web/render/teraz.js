import { chybaOznamu } from '../../shared/oznam-stav.js';
import { spotrebicePlanu } from '../../shared/spotreba-dna.js';
import { AUTO_NABIJA_TEXTS, autoDetail } from '../../shared/auto-nabija.js';
import { BEZI, HVIEZDY, SVETLO } from '../../shared/config.js';
import { dayPlan } from '../../shared/day-plan.js';
import { escapeHtml } from '../../shared/format.js';
import { hlavickaModel, stavRiadok } from '../../shared/hlavicka.js';
import { PLAN_DNA_NOTE, polite, TERAZ_BEZI, TERAZ_HREBEN, terazBublinaText, vetaDlazdice, voiceTexts } from '../../shared/messages-core.js';
import { TICHO_ZASUVKY } from '../../shared/messages-teraz.js';
import { terazModel, ticheSpotrebice } from '../../shared/teraz.js';
import { krivkaVyroby, PANEL_TEXTS, skalaKw } from '../../shared/teraz-panel.js';
import { bojlerDetail, bojlerDlazdica, bojlerDrahaDnes, bojlerNaKarte, TERAZ_BOJLER_TEXTS, tokDetail } from '../../shared/teraz-bojler.js';
import { lenPozera } from '../../shared/zdroje.js';
import { POLOHA_TEXT, textOpravy } from '../../shared/oprava.js';
import { skuskaPanel } from '../../shared/teraz-klima-riadenie.js';
import { VETRANIE_TEXTS, vetraniePanel } from '../../shared/vetranie.js';
import { klimaDetail, klimaDlazdica, klimaNaKarte, TERAZ_KLIMA_TEXTS } from '../../shared/teraz-klima.js';
import { zasuvkaPanel, zasuvkyDlazdica, zasuvkyPanel } from '../../shared/teraz-zasuvky.js';
import { klucOkna, zasuvkyMeraju } from '../../shared/nastavenie-zasuvky.js';
import { localDateKey, localMinutes } from '../../shared/solar.js';
import { pripomienkaCien, textBubliny } from '../../shared/tarifa-pripomienka.js';
import { oknaSvietia, scenaModel, vyrobaPreDom } from '../../shared/teraz-scena.js';
import { farbaSvetla, rgbNaHs, stavSvetla, svieti, SVETLO_TEXTS } from '../../shared/svetlo.js';
import { IZBA_TEXTS, izbaPanel, pohodlieZ } from '../../shared/izba.js';
import { VONKU_TEXTS } from '../../shared/vonku.js';
import { stlpceDlazdic } from '../../shared/teraz-stlpce.js';
import { hviezdySvg, mesiacSvg, pocasieHtml, pocasieStav } from '../pocasie.js';
import { dashboard, shows } from '../state.js';
import { tokIcon, vecIcon, weatherIcon, znackaIcon } from './icons.js';
import { skalaHtml } from './skala.js';
import { scenaSvg, tokPoleHtml } from './teraz-scena.js';
import { renderVonkuSheet } from './vonku.js';
import { dialog, setHtml, setText, show } from './write.js';

const BEZ_BUBLINY = { nadpis: '', text: '', tlacidlo: '' };

const TERAZ = { preview: false, source: '' };

function renderStav(state, dom) {
    const r = stavRiadok(hlavickaModel(state, state.voice), TERAZ);
    show(dom.stav, !!r && shows(state, 'terazky'));
    const { text, tone, toneText, tip } = r ?? { text: '', tone: 'off', toneText: '', tip: null };
    setText(dom.status, text);
    setText(dom.tone, toneText);
    dom.live.dataset.tone = tone;
    dom.live.disabled = !tip;
    const open = state.stavTip && !!tip;
    dom.stav.classList.toggle('open', open);
    dom.live.setAttribute('aria-expanded', String(open));
    dom.status.classList.toggle('sr', !!tip);
    dom.tip.dataset.tone = tone;
    show(dom.tip, open);
    show(dom.tipBg, open);
    const t = tip ?? BEZ_BUBLINY;
    setText(dom.tipTitle, t.nadpis);
    setText(dom.tipText, t.text);
    setText(dom.tipBtn, t.tlacidlo);
    show(dom.tipBtn, !!t.tlacidlo);
}

function renderHreben(h, dom) {
    show(dom.tzHreben, !!h);
    if (!h) return;
    const pct = ( x) => `${Math.round(x * 1000) / 10}%`;
    dom.tzHrebenDni.setAttribute('aria-label', TERAZ_HREBEN.label);
    setHtml(
        dom.tzHrebenDni,
        h.dni
            .map(
                (d, i) =>
                    `<button type="button" data-den="${i}"${i === 0 ? ' data-dnes' : ''}${d.nad ? ' data-nad' : ''}>` +
                    `<b>${escapeHtml(d.den)}</b>${d.pocasie ? weatherIcon(d.pocasie) : ''}` +
                    `<span class="pd-pas" aria-hidden="true"><span class="pd-okna">${d.okna.map((o) => `<i style="left:${pct(o.zac)};width:${pct(o.kon - o.zac)}"></i>`).join('')}</span>` +
                    `${i === 0 && h.teraz !== null ? `<i class="pd-teraz" style="left:${pct(h.teraz)}"></i>` : ''}</span>` +
                    `<span class="sr"> – ${escapeHtml(d.nad ? d.name : `${d.name}, ${TERAZ_HREBEN.pod}`)}</span></button>`,
            )
            .join(''),
    );
    Array.from(dom.tzHrebenDni.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i === h.zvoleny)));
}

const dlazdicaHtml = (d, stlpec, oziv) =>
    `<button type="button" class="dl" data-stlpec="${stlpec}"${stavDlazdice(d, oziv)}>` +
    `<span class="dl-ico" aria-hidden="true">${vecIcon(d.id)}${d.vykricnik ? VYKRICNIK : odznakHtml(d.potom)}</span>${ventHtml(d.vent)}` +
    `<span><span class="velky">${d.zn ? znackaIcon(d.zn) : ''}${predHtml(d.pred)}${escapeHtml(d.velky)}${zaHtml(d.za)}</span>` +
    `<b>${escapeHtml(d.meno)}</b>` +
    `<i class="podiel"${d.podiel === null ? ' data-prazdny' : ` style="--s:${d.podiel}%;--n:${100 - (d.draha ?? 0)}%"`}></i>` +
    `<small class="mv" aria-hidden="true">${(d.mv ?? []).map((m) => `<span>${znackaIcon(m.zn)}${escapeHtml(m.t)}</span>`).join('')}</small>` +
    `<span class="sr">${slovaHtml(d)}</span></span></button>`;

function ventHtml(v) {
    if (!v) return '';
    const vnutro =
        v === 'A'
            ? '<span>A</span>'
            : v === 'B'
              ? '<svg viewBox="0 0 24 24" focusable="false"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>'
              : [1, 2, 3, 4, 5].map((i) => `<i${i <= Number(v) ? ' data-plny' : ''}></i>`).join('');
    return `<i class="dl-vent" data-vent="${v}" aria-hidden="true">${vnutro}</i>`;
}

const VYKRICNIK = '<em class="odz" data-varovanie>!</em>';

const odznakHtml = (p) => (p ? `<em class="odz"${p.dlho ? ' data-dlho' : ''}>${escapeHtml(p.kratko ?? '')}</em>` : '');

const slovaHtml = (d) => escapeHtml([...d.odr, ...(d.potom ? [d.potom.text] : [])].map((t) => `, ${t}`).join(''));

const zapnuty = (d) => d.zapnuty === true || d.tone === 'bezi' || d.riadi === 'bezi';

const zapnutyAttr = (z) => (z ? ' data-zapnuty' : '');

const stavDlazdice = (d, oziv) =>
    ` data-tone="${d.tone}"${d.kind ? ` data-kind="${d.kind}"` : ''}${zapnutyAttr(zapnuty(d))}` +
    `${oziv?.id === d.id ? ` data-oziv="${oziv.druh}"` : ''} data-vec="${d.id}"`;

function ozivenie(ciel, co, veci) {
    if (!ciel || co.den) return null;
    return (ciel.udalost === 'plan' ? null : ozivenieVeci(ciel, veci)) ?? prvyVPlane(co);
}

function ozivenieVeci(ciel, veci) {
    const d = veci.find((x) => x.id === ciel.vec);
    if (!d) return null;
    return { id: d.id, druh: ciel.udalost === 'bojler' ? (zapnuty(d) ? 'zapol' : 'vypol') : ciel.udalost };
}

function prvyVPlane(co) {
    const id = co.hore.dlazdice[0]?.id ?? co.hore.dalsi?.id ?? co.riadky[0]?.id;
    return id ? { id, druh: 'plan' } : null;
}

function renderCo(co, dom, bojler, ciel, { vpravo = [], tiche = [] } = {}) {
    show(dom.tzCo, !!co);
    if (!co) return [];
    const veci = dlazdiceCo(co, bojler, vpravo).map((d) =>
        !co.den && tiche.includes(d.id) && d.tone !== 'chyba'
            ? { ...d, tone: 'chyba', vykricnik: true, odr: [...d.odr, TICHO_ZASUVKY] }
            : d,
    );
    const html = dlazdiceHtml(veci, ozivenie(ciel, co, veci));
    setHtml(dom.tzDlazdice, html);
    show(dom.tzDlazdice, html !== '');
    return veci;
}

function dlazdiceCo(co, bojler, vpravo) {
    const h = co.hore;
    const dnes = !co.den;
    const p = h.dalsi;
    const hore = dnes
        ? [
              ...h.dlazdice,
              ...(p
                  ? [
                        {
                            id: p.id,
                            tone: 'tiche',
                            zn: p.zn,
                            velky: p.cas,
                            meno: p.name,
                            podiel: p.podiel,
                            draha: p.draha,
                            odr: p.odr,
                            mv: p.mv,
                            potom: p.potom,
                        },
                    ]
                  : []),
          ]
        : [];
    const dalsie = co.riadky.map((r) => ({
        id: r.id,
        tone: 'tiche',
        kind: r.kind,
        pred: 'pred' in r ? r.pred : '',
        zn: r.zn,
        velky: r.cas,
        meno: r.name,
        podiel: r.podiel,
        draha: r.draha,
        odr: r.odr,
        mv: r.mv,
        potom: 'potom' in r ? r.potom : null,
    }));
    return [...bezia(co, dnes), ...hore, ...(dnes && bojler ? [bojler] : []), ...dalsie, ...autoCo(co), ...(dnes ? vpravo : [])];
}

function autoCo(co) {
    const a = co.auto ?? null;
    return a ? [{ id: 'auto', tone: 'tiche', ...a, bezDetailu: !a.detail }] : [];
}

function dlazdiceHtml(veci, oziv) {
    const { lavy, pravy } = stlpceDlazdic(veci);
    let html = '';
    for (let i = 0; i < Math.max(lavy.length, pravy.length); i++)
        html += (lavy[i] ? dlazdicaHtml(lavy[i], 'l', oziv) : '') + (pravy[i] ? dlazdicaHtml(pravy[i], 'p', oziv) : '');
    return html;
}

const bezia = (co, dnes) => (dnes ? (co.bezi ?? []) : []);

const predHtml = (pred) => (pred ? `<span class="sr">${escapeHtml(pred)} </span>` : '');

const zaHtml = (za) => (za ? `<span class="pred"> ${escapeHtml(za)}</span>` : '');

const plochaKrivky = (cesty, ciary) =>
    `<div class="pn-plocha">${skalaHtml(ciary)}<svg class="au-krivka" viewBox="0 0 96 40" preserveAspectRatio="none" aria-hidden="true">${cesty.join('')}</svg></div>`;

const PLAN_ZDROJ =  ({ go: 'slnko', cheap: 'siet', part: 'siet' });

function vecGrafHtml(os, v, krivka) {
    const dnes = v.den === '';
    const useky = [
        ...v.useky.map((u) => ({ ...u, plan: false })),
        ...(v.slot && v.slot.tone !== 'bezi'
            ? [{ left: v.slot.left, width: v.slot.width, tone: PLAN_ZDROJ[v.slot.tone], plan: true }]
            : []),
    ];
    return (
        (dnes && krivka?.d ? plochaKrivky([`<path d="${krivka.d}"/>`], krivka.skala) : '') +
        `<div class="bj-pas">${useky
            .map((u) => `<i data-tone="${u.tone}"${u.plan ? ' data-plan' : ''} style="left:${u.left}%;width:${u.width}%"></i>`)
            .join('')}</div>` +
        (dnes && os.now !== null ? `<i class="bj-teraz" style="left:${os.now}%"></i>` : '') +
        `<div class="bj-osi">${os.ticks.map((t) => `<span style="left:${t.at}%">${t.label}</span>`).join('')}</div>`
    );
}

const energiaHtml = (casti, spolu, suhrn = '') =>
    `<p class="pn-en-n"><span>${escapeHtml(PANEL_TEXTS.energia)}</span><b>${escapeHtml(spolu)}</b></p>` +
    stoh(casti) +
    `<div class="bj-zdroje">${casti
        .map((c) => `<div><b>${escapeHtml(c.v)}</b><small><i data-tone="${c.tone}"></i>${escapeHtml(c.l)}</small></div>`)
        .join('')}</div>` +
    (suhrn ? `<p class="bj-hrial">${escapeHtml(suhrn)}</p>` : '');

function renderDni(d, n, el, m) {
    show(d, !!m);
    zbalene(n, null, PANEL_TEXTS.dni14);
    setHtml(
        el,
        m
            ? `<div class="pn-skala" aria-hidden="true"><div class="pn-sk-obal">${skalaHtml(m.skala)}<div class="pn-dni-st">${m.stlpce
                  .map(
                      (s) =>
                          `<span${s.dnes ? ' data-dnes' : ''}>${s.casti
                              .map((c) => `<i data-tone="${c.tone}" style="height:${c.h}%"></i>`)
                              .join('')}</span>`,
                  )
                  .join('')}</div></div>` +
                  `<div class="pn-dni-os">${m.popisky.map((p) => `<span>${escapeHtml(p)}</span>`).join('')}</div></div>` +
                  (m.najviac ? `<p class="bj-hrial">${escapeHtml(m.najviac)}</p>` : '')
            : '',
    );
}

function zbalene(n, v, meno, hodnota = '') {
    setText(n, meno);
    if (v) setText(v, hodnota);
}

function renderVecSheet(state, m, dom, dlazdice = []) {
    const dl = dlazdice.find((x) => x.id === state.tzVec) ?? null;
    const vPlane = vecVPlane(state, m);
    const lenVeta = !vPlane && dl?.bezDetailu ? dl : null;
    const v =
        vPlane ?? (lenVeta && { id: lenVeta.id, name: lenVeta.meno, tone: lenVeta.tone, den: '', kedy: '', cas: '', why: '', slot: null });
    if (v && m?.os) renderVecObsah(state, { v, os: m.os, dl, lenVeta: !!lenVeta }, dom);
    const id = state.tzVec;
    dialog(dom.tzVecSheet, !!v, () => (shows(state, 'terazky') && id ? dom.tzCo.querySelector(`[data-vec="${id}"]`) : null));
    if (v) polohaKolies(dom);
}

function renderVecObsah(state, { v, os, dl, lenVeta }, dom) {
    dom.tzVecSheet.dataset.tone = v.tone;
    setHtml(dom.tzVecIco, vecIcon(v.id));
    setText(dom.tzVecName, v.name);
    const z = 'zapis' in v ?  (v.zapis) : null;
    const kw = z?.stav === 'meria' ? TERAZ_BEZI.zasuvka.kw(z.w ?? 0) : '';
    setText(dom.tzVecKedy, [v.kedy, kw].filter(Boolean).join(' · '));
    const veta = dl ? vetaDlazdice(dl.odr, dl.potom) : '';
    show(dom.tzVecVeta, veta !== '');
    setText(dom.tzVecVeta, veta);
    show(dom.tzVecCas, !lenVeta);
    setHtml(dom.tzVecCas, `${v.den ? `<span class="vec-den">${escapeHtml(v.den)}</span>` : ''}${escapeHtml(v.cas)}`);
    renderVecDen(state, v, os, dom);
    renderZapis(v, dom);
    renderZasuvka(state, v, dom);
    setText(dom.tzVecWhy, v.why);
    show(dom.tzVecWhy, !!v.why);
    if (lenVeta) show(dom.tzVecNote, false);
    zbalene(dom.tzVecPrecoN, null, PANEL_TEXTS.preco);
    show(dom.tzVecPrecoD, !!v.why || !dom.tzVecNote.classList.contains('hidden'));
}

function krivkaSoSkalou(kw) {
    const max = Math.max(0, ...kw);
    if (!(max > 0)) return null;
    const sk = skalaKw(max);
    return { d: krivkaVyroby(kw, sk.hore), skala: sk.ciary };
}

function renderVecDen(state, v, os, dom) {
    const useky = 'useky' in v ? (v.useky ?? []) : [];
    const naOsi = !!v.slot || useky.length > 0;
    const krivka = naOsi && state.forecast ? krivkaSoSkalou(dayPlan(state).map((x) => x.kw)) : null;
    show(dom.tzVecPas, naOsi);
    setHtml(dom.tzVecPas, naOsi ? vecGrafHtml(os, { den: v.den, slot: v.slot, useky }, krivka) : '');
    const e = 'energia' in v ? (v.energia ?? null) : null;
    show(dom.tzVecEnergia, !!e);
    setHtml(dom.tzVecEnergia, e ? energiaHtml(e.casti, e.spolu, e.suhrn) : '');
    renderDni(dom.tzVecDniD, dom.tzVecDniN, dom.tzVecDni, 'dni' in v ? v.dni : null);
}

const vecVPlane = (state, m) =>
    state.tzVec && m && !(state.tzVec === 'bojler' && riadeny(state)) ? (m.veci.find((x) => x.id === state.tzVec) ?? null) : null;

function renderZapis(v, dom) {
    const z = 'zapis' in v ?  (v.zapis) : null;
    renderHotove(z?.hotove ?? [], dom);
    show(dom.tzVecZapis, !!z && z.stav !== 'meria');
    const bezi = z?.stav === 'bezi';
    const cas = z?.cas ?? null;
    show(dom.tzVecNote, !bezi &&  (v).tone !== 'bezi');
    setText(dom.tzVecNote, bezi ? '' : PLAN_DNA_NOTE);
    show(dom.tzVecZapol, !cas);
    setText(dom.tzVecZapol, TERAZ_BEZI.zapol);
    show(dom.tzVecNastav, !!cas);
    show(dom.tzVecOk, !!cas);
    setText(dom.tzVecOk, TERAZ_BEZI.nastav);
    show(dom.tzVecZrus, bezi);
    setText(dom.tzVecZrus, TERAZ_BEZI.nebezi);
    renderCas(cas, dom);
}

function renderZasuvka(state, v, dom) {
    const z = 'zapis' in v ?  (v.zapis) : null;
    const meria = z?.stav === 'meria';
    const Z = TERAZ_BEZI.zasuvka;
    show(dom.tzVecNastD, meria);
    zbalene(dom.tzVecNastN, dom.tzVecNastV, PANEL_TEXTS.nastavenie, state.zasuvkaOznam ? PANEL_TEXTS.zapnute : PANEL_TEXTS.vypnute);
    setText(dom.tzVecOznamT, Z.oznam);
    dom.tzVecOznam.setAttribute('aria-checked', String(state.zasuvkaOznam ?? false));
    const stav = state.zasuvkaOznamStav ?? null;
    dom.tzVecOznam.disabled = stav === 'uklada';
    const chyba = meria ? chybaOznamu(stav, Z) : '';
    show(dom.tzVecOznamChyba, !!chyba);
    setText(dom.tzVecOznamChyba, chyba);
}

function renderCas(cas, dom) {
    setText(dom.tzVecTtl, cas?.zvysok ? TERAZ_BEZI.zostava : TERAZ_BEZI.zapnuta);
    setText(dom.tzVecKonci, cas?.konci ?? '');
    renderKolesa(cas?.zvysok ?? null, dom);
    renderOd(cas?.od ?? '', cas?.max ?? '', dom);
}

function renderOd(od, max, dom) {
    show(dom.tzVecOd, !!od);
    dom.tzVecOd.max = max;
    if (od && dom.tzVecOd.value !== od) dom.tzVecOd.value = od;
}

const polozkyKolesa = (po, nula) =>
    Array.from({ length: po + 1 }, (_, i) => `<div aria-hidden="true">${nula ? String(i).padStart(2, '0') : i}</div>`).join('');

function renderKolesa(zv, dom) {
    show(dom.tzVecKolesa, !!zv);
    if (!dom.tzVecKh.childElementCount) setHtml(dom.tzVecKh, polozkyKolesa(Math.floor(BEZI.maxZvysokMin / 60), false));
    if (!dom.tzVecKm.childElementCount) setHtml(dom.tzVecKm, polozkyKolesa(59, true));
    setText(dom.tzVecJh, TERAZ_BEZI.h);
    setText(dom.tzVecJm, TERAZ_BEZI.min);
    const kolesa = [
        [dom.tzVecKh, TERAZ_BEZI.hodiny, TERAZ_BEZI.h, zv?.h ?? 0],
        [dom.tzVecKm, TERAZ_BEZI.minuty, TERAZ_BEZI.min, zv?.m ?? 0],
    ];
    dom.tzVecKh.setAttribute('aria-valuemax', String(Math.floor(BEZI.maxZvysokMin / 60)));
    for (const [el, label, jedn, hodnota] of kolesa) {
        el.setAttribute('aria-label', label);
        el.setAttribute('aria-valuenow', String(hodnota));
        el.setAttribute('aria-valuetext', `${hodnota} ${jedn}`);
    }
}

function polohaKolies(dom) {
    if (dom.tzVecKolesa.classList.contains('hidden')) return;
    for (const el of [dom.tzVecKh, dom.tzVecKm]) {
        const krok = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetHeight : 0;
        const ciel = Number(el.getAttribute('aria-valuenow')) * krok;
        if (krok && !el.dataset.toci && Math.abs(el.scrollTop - ciel) > 1) el.scrollTop = ciel;
    }
}

function renderHotove(hotove, dom) {
    show(dom.tzVecBehyD, hotove.length > 0);
    zbalene(dom.tzVecBehyN, dom.tzVecBehyPocet, PANEL_TEXTS.behy, PANEL_TEXTS.dnes(hotove.length));
    setHtml(dom.tzVecHotove, hotove.map((h) => `<li>${escapeHtml(h.text)}<span>${escapeHtml(h.cas)}</span></li>`).join(''));
}

function renderOpravaBublina(state, dom) {
    const b = state.opravaBublina;
    const on = !!b && shows(state, 'terazky') && !state.vecBublina && !state.incoming && !state.linkError;
    show(dom.opravaBublina, on);
    if (!on || !b) return;
    const oprav = b.druh === 'nahrada' && !lenPozera(state.zdroj);
    setText(dom.opravaBublinaText, textOpravy(b, state, state.voice));
    show(dom.opravaBublinaOprav, oprav);
    setText(dom.opravaBublinaOk, oprav ? 'Neskôr' : 'OK');
}

function renderCenyBublina(state, dom) {
    const p = (state.cenyBublina ?? false) ? pripomienkaCien(state.tariff, localDateKey(state.now, state.site.timezone)) : null;
    const on = !!p && p.stupen > 0 && shows(state, 'terazky') && !state.vecBublina && !state.opravaBublina;
    show(dom.cenyBublina, on);
    if (on && p) setText(dom.cenyBublinaText, textBubliny(p));
}

function renderVecBublina(state, dom) {
    const b = shows(state, 'terazky') ? (state.vecBublina ?? null) : null;
    show(dom.vecBublina, !!b);
    if (!b) return;
    const oznam = state.koniecOznam?.id === b.id ? state.koniecOznam.stav : null;
    const nowMin = localMinutes(state.now, state.site.timezone);
    setText(dom.vecBublinaText, terazBublinaText(b.id, b.k === null ? null : { k: b.k }, nowMin, oznam));
    setText(dom.vecBublinaVrat, TERAZ_BEZI.vratit);
}

const riadeny = (state) => bojlerNaKarte(state.bojler ?? null, state.now, state.doma);

const spotrebice = (state) => spotrebicePlanu(state.doma, state.bojler, state.now);

function meranieToku(state) {
    const pv = state.pv;
    const at = pv?.measuredAt ? Date.parse(pv.measuredAt) : NaN;
    return pv && state.now.getTime() - at < 15 * 60 * 1000 ? { vyrobaKw: pv.realTimePowerKw, sietKw: pv.sietKw, meraneAt: at } : null;
}

function renderScena(state, m, dom) {
    const ok = m.kind === 'ok';
    show(dom.tzScenaObal, ok);
    show(dom.tzScena, ok);
    const sv = state.svetlo ?? null;
    renderDom(ok, sv, state.izba ?? null, dom);
    if (!ok) {
        show(dom.tzElektraren, false);
        return null;
    }
    const siet = meranieToku(state)?.sietKw;
    const s = scenaModel({
        vyrobaKw: m.vykon,
        odhad: m.odhadVykonu,
        sietKw: typeof siet === 'number' ? siet : null,
        elektromerMlci: siet === null,
    });
    const noc = m.pocasie?.noc === true;
    const farba = sv && svieti(sv) ? { rgb: farbaSvetla(sv), jas: sv.jas } : null;
    setHtml(dom.tzScenaKresba, scenaSvg(s, noc, oknaSvietia(noc, state.now, state.site.timezone), farba));
    renderObloha(state.vonku?.par === true, s, dom);
    return s;
}

function renderObloha(vonku, s, dom) {
    show(dom.tzElektraren, vonku);
    dom.tzElektraren.setAttribute('aria-label', s.popis);
    dom.tzScena.setAttribute('aria-label', vonku ? VONKU_TEXTS.obloha : s.popis);
    dom.tzScena.toggleAttribute('data-vonku', vonku);
    dom.tzScena.toggleAttribute('data-tok', !!s.siet);
    dom.tzScena.toggleAttribute('data-elektromer', s.elektromerMlci === true);
}

function renderDom(ok, svetlo, izba, dom) {
    show(dom.tzDom, ok && (!!svetlo || !!izba));
    dom.tzDom.setAttribute('aria-label', izba ? (svetlo ? IZBA_TEXTS.dom : IZBA_TEXTS.domBezSvetla) : SVETLO_TEXTS.dom);
}

function renderTokPole(s, co, dom) {
    const ukaz = !!s && !!co;
    show(dom.tzTok, ukaz);
    if (!s || !co) return;
    setHtml(dom.tzTok, co.den ? tokPoleHtml(co.den, { jednotka: 'kWh', stoji: true }) : tokPoleHtml(s));
    dom.tzTok.toggleAttribute('data-den', !!co.den);
    dom.tzTok.disabled = !!co.den || !(s.siet || s.elektromerMlci);
}

function renderTokSheet(state, model, dom) {
    const m = state.tzChip === 'tok' ? meranieToku(state) : null;
    const vyrobaKw = vyrobaPreDom(m?.vyrobaKw, 'vykon' in model ? model.vykon : null);
    const d = m ? tokDetail({ ...m, vyrobaKw }, state.now, state.site.timezone) : null;
    if (d) {
        setHtml(dom.tzTokIco, tokIcon('dom'));
        setText(dom.tzTokTtl, d.nadpis);
        setText(dom.tzTokPod, d.pod);
        const x = [34, 140, 246];
        const vedenie = (a, b, krok, tone, spat) =>
            `<line class="tok-ved" x1="${a}" y1="30" x2="${b}" y2="30"/>` +
            (krok === null
                ? ''
                : `<line class="tok-bod" data-tone="${tone}"${spat ? ' data-spat' : ''} x1="${a}" y1="30" x2="${b}" y2="30" style="--krok:${krok}s"/>`);
        setHtml(
            dom.tzTokGraf,
            `<svg viewBox="0 0 280 92" role="img" aria-label="${escapeHtml(d.popis)}">` +
                vedenie(x[0] + 22, x[1] - 22, d.krokSlnko, 'slnko', false) +
                vedenie(x[1] + 22, x[2] - 22, d.krokSiet, d.smer, d.smer === 'dnu') +
                d.uzly
                    .map(
                        (u, i) =>
                            `<circle class="tok-uzol" cx="${x[i]}" cy="30" r="22"/>${tokIcon(u.id, `x="${x[i] - 12}" y="18" width="24" height="24"`)}` +
                            `<text class="tok-kw"${i === 2 ? ` data-smer="${d.smer}"` : ''} x="${x[i]}" y="72">${escapeHtml(u.kw)}</text>` +
                            `<text class="tok-l" x="${x[i]}" y="87">${escapeHtml(u.l)}</text>`,
                    )
                    .join('') +
                `</svg>`,
        );
    }
    const opener = state.vonku?.par ? dom.tzElektraren : dom.tzScena;
    dialog(dom.tzTokSheet, !!d, () => (shows(state, 'terazky') ? opener : null));
}

function bojlerTeraz(state, co, plan) {
    if (!co || co.den || !riadeny(state) || !state.bojler) return null;
    const b = state.bojler;
    return {
        id: 'bojler',
        ...bojlerDlazdica(b, state.now, state.site.timezone, plan, state.server),
        draha: bojlerDrahaDnes(b, state.now, state.site.timezone, state.tariff),
    };
}

function renderVarovanie(v, dom) {
    show(dom.tzBojlerVar, !!v);
    setText(dom.tzBojlerVarN, v?.nadpis ?? '');
    setText(dom.tzBojlerVarT, v?.text ?? '');
    setText(dom.tzBojlerVarBtn, v?.tlacidlo ?? '');
    show(dom.tzBojlerVarBtn, !!v?.tlacidlo);
}

function renderBojlerSheet(state, dom, plan) {
    const b = state.tzVec === 'bojler' && riadeny(state) ? state.bojler : null;
    if (b) {
        const d = bojlerDetail(b, state.now, state.site.timezone, plan, state);
        setHtml(dom.tzBojlerIco, vecIcon('bojler'));
        setText(dom.tzBojlerTtl, d.nadpis);
        setText(dom.tzBojlerPod, d.pod);
        dom.tzBojlerPod.toggleAttribute('data-nestihla', !!d.termin?.nestihla);
        renderVarovanie(d.varovanie ?? null, dom);
        dom.tzBojlerSheet.toggleAttribute('data-pozera', lenPozera(state.zdroj));
        renderVelke(dom.tzBojlerVelkeB, dom.tzBojlerVelke, dom.tzBojlerVeta, d.velke, d.veta);
        renderVoda(d.voda, dom.tzBojlerVoda, d.termin);
        renderBojlerPas(d.pas, dom.tzBojlerPas, d.termin, d.odbery ?? null);
        renderBojlerEnergia(d, dom);
        renderDni(dom.tzBojlerDniD, dom.tzBojlerDniN, dom.tzBojlerDni, d.dni);
        renderBojlerRezim(state, d.rezim, dom);
        renderBojlerOznam(state, dom, d.oznam ?? null);
        renderBojlerDennik(d.dennik ?? null, dom);
        const riadi = TERAZ_BOJLER_TEXTS.rezim.riadi(d.rezim.rucne);
        zbalene(dom.tzBojlerNastN, dom.tzBojlerNastV, PANEL_TEXTS.nastavenie, d.termin ? `${riadi} · do ${d.termin.cas}` : riadi);
    }
    dialog(dom.tzBojlerSheet, !!b, () => (shows(state, 'terazky') ? dom.tzCo.querySelector('[data-vec="bojler"]') : null));
}

function renderBojlerDennik(d, dom) {
    show(dom.tzBojlerPrecoD, !!d);
    if (!d) return;
    zbalene(dom.tzBojlerPrecoN, dom.tzBojlerPrecoV, d.nazov, d.pocet);
    setHtml(
        dom.tzBojlerPreco,
        `<ul class="bj-dennik">${d.riadky
            .map((r) =>
                'cara' in r
                    ? `<li class="bj-dennik-cara">${escapeHtml(r.cara)}</li>`
                    : `<li${r.buduce ? ' data-buduce' : ''}><b>${escapeHtml(r.cas)}</b><i${r.zdroj ? ` data-zdroj="${r.zdroj}"` : ''} aria-hidden="true"></i>` +
                      `<span>${escapeHtml(r.co)}<small>${escapeHtml(r.preco)}</small></span></li>`,
            )
            .join('')}</ul>`,
    );
}

function renderBojlerPas(pas, el, termin, odbery) {
    const o = odbery
        ? `<div class="bj-odbery" aria-hidden="true">${odbery.useky
              .map((u) => `<i${u.casto ? ' data-casto' : ''} style="left:${u.left}%;width:${u.width}%"></i>`)
              .join('')}</div>`
        : '';
    const leg = odbery
        ? `<p class="bj-leg"><span>${escapeHtml(odbery.legenda.nazov)}:</span><i data-casto></i>${escapeHtml(odbery.legenda.casto)}` +
          `<i></i>${escapeHtml(odbery.legenda.obcas)}</p>`
        : '';
    const t = termin
        ? `<i class="bj-termin"${termin.nestihla ? ' data-nestihla' : ''} style="left:${termin.at}%"><b>${escapeHtml(termin.cas)}</b></i>`
        : '';
    setHtml(
        el,
        o +
            `<div class="bj-pas">` +
            pas.useky
                .map((u) => `<i data-tone="${u.tone}"${u.plan ? ' data-plan' : ''} style="left:${u.left}%;width:${u.width}%"></i>`)
                .join('') +
            `</div><i class="bj-teraz" style="left:${pas.teraz}%"></i>${t}` +
            `<div class="bj-osi">${pas.ticks.map((t) => `<span style="left:${t.at}%">${t.label}</span>`).join('')}</div>` +
            leg,
    );
}

const stoh = (casti) =>
    `<span class="bj-stoh" aria-hidden="true">${casti
        .filter((c) => c.wh > 0)
        .map((c) => `<i data-tone="${c.tone}" style="flex-grow:${Math.round(c.wh)}"></i>`)
        .join('')}</span>`;

function renderVelke(blok, cislo, vetaEl, velke, veta) {
    show(blok, !!velke || !!veta);
    show(cislo, !!velke);
    setText(cislo, velke);
    show(vetaEl, !!veta);
    setText(vetaEl, veta);
}

function renderBojlerEnergia(d, dom) {
    setHtml(dom.tzBojlerEnergia, energiaHtml(d.energia, d.spolu, d.hrial));
    show(dom.tzBojlerBehyD, d.behy.length > 0);
    zbalene(dom.tzBojlerBehyN, dom.tzBojlerBehyPocet, d.behyNadpis, d.behyPocet);
    setHtml(
        dom.tzBojlerBehy,
        d.behy
            .map(
                (r) =>
                    `<p><span>${escapeHtml(r.cas)}</span>${stoh(r.casti)}<b>${escapeHtml(r.kwh)}</b>` +
                    `<span class="sr">, ${escapeHtml(r.sr)}</span></p>`,
            )
            .join(''),
    );
}

function renderBojlerRezim(state, rezim, dom) {
    const R = TERAZ_BOJLER_TEXTS.rezim;
    setText(dom.tzBojlerRezimN, R.nazov);
    dom.tzBojlerRezim.dataset.rucne = String(rezim.rucne);
    for (const btn of dom.tzBojlerRezim.querySelectorAll('button')) {
        const rucne = btn.dataset.bojlerRezim === 'rucne';
        setText(btn, rucne ? R.rucne : R.appka);
        btn.setAttribute('aria-pressed', String(rucne === rezim.rucne));
        btn.disabled = state.bojlerRezim === 'uklada';
    }
    setText(dom.tzBojlerRezimT, rezim.popis);
    const ulozene = state.bojlerRezim === 'ulozene';
    show(dom.tzBojlerRezimT, !ulozene);
    show(dom.tzBojlerRezimOk, ulozene);
    setText(dom.tzBojlerRezimOkT, R.ulozene(rezim.rucne));
    show(dom.tzBojlerRezimChyba, state.bojlerRezim === 'chyba');
    setText(dom.tzBojlerRezimChyba, R.chyba);
}

function renderVoda(v, el, termin) {
    show(el, !!v);
    if (!v) return;
    el.setAttribute('aria-label', v.popis);
    const pct = ( y) => Math.round((y / v.h) * 10000) / 100;
    const x = Math.round((v.bod.x / v.w) * 10000) / 100;
    const blizkoTerminu = termin && Math.abs(termin.at - x) < 14 ? (termin.at > x ? 'r' : 'l') : null;
    const kraj = v.bod.kraj ?? blizkoTerminu;
    const ciara = ( c,  trieda) =>
        c
            ? `<i class="bj-voda-ciel${trieda}" style="top:${c.y}%"></i>` +
              `<span class="bj-voda-ct"${c.pod ? ' data-pod' : ''} style="top:${c.y}%">${escapeHtml(c.text)}</span>`
            : '';
    setHtml(
        el,
        `<div class="bj-voda-plocha">${skalaHtml(v.skala)}<svg viewBox="0 0 ${v.w} ${v.h}" preserveAspectRatio="none" aria-hidden="true">` +
            v.plochy.map((d) => `<path class="bj-voda-p" d="${d}"/>`).join('') +
            v.ciary.map((d) => `<path class="bj-voda-c" d="${d}" vector-effect="non-scaling-stroke"/>`).join('') +
            `</svg>${ciara(v.ciel, '')}${ciara(v.dno, ' bj-voda-dno')}<i class="bj-voda-bod" style="left:${x}%;top:${pct(v.bod.y)}%"></i>` +
            `<b class="bj-voda-t"${kraj ? ` data-kraj="${kraj}"` : ''} style="left:${x}%">${escapeHtml(v.bod.text)}</b></div>`,
    );
}

function renderBojlerOznam(state, dom, oznam) {
    const O = TERAZ_BOJLER_TEXTS.oznam;
    const t = state.bojlerTerminOznamStav ?? null;
    const termin = oznam;
    show(dom.tzBojlerTerminOznam, !!termin);
    setText(dom.tzBojlerTerminOznamT, oznam ?? '');
    dom.tzBojlerTerminOznam.setAttribute('aria-checked', String(state.bojlerTerminOznam ?? false));
    dom.tzBojlerTerminOznam.disabled = t === 'uklada';
    const chybaT = chybaOznamu(t, O);
    show(dom.tzBojlerTerminOznamChyba, !!termin && !!chybaT);
    setText(dom.tzBojlerTerminOznamChyba, chybaT);
    renderOznamZmien(state, dom);
}

function renderOznamZmien(state, dom) {
    const O = TERAZ_BOJLER_TEXTS.oznam;
    const stav = state.bojlerOznamStav ?? null;
    setText(dom.tzBojlerOznamT, O.nazov);
    dom.tzBojlerOznam.setAttribute('aria-checked', String(state.bojlerOznam ?? false));
    dom.tzBojlerOznam.disabled = stav === 'uklada';
    const chyba = chybaOznamu(stav, O);
    show(dom.tzBojlerOznamChyba, !!chyba);
    setText(dom.tzBojlerOznamChyba, chyba);
}

export function renderTeraz(state, dom) {
    const T = voiceTexts(state.voice).TERAZ_TEXTS;
    renderStav(state, dom);
    renderVecBublina(state, dom);
    renderOpravaBublina(state, dom);
    renderCenyBublina(state, dom);
    if (!shows(state, 'terazky')) {
        renderVecSheet(state, null, dom);
        dialog(dom.tzBojlerSheet, false, () => null);
        dialog(dom.tzAutoSheet, false, () => null);
        dialog(dom.tzKlimaSheet, false, () => null);
        dialog(dom.tzTokSheet, false, () => null);
        dialog(dom.tzSvetloSheet, false, () => null);
        return;
    }
    const m = terazModel(
        { ...state, previewMinutes: null },
        { online: state.online, voice: state.voice, devices: spotrebice(state), den: state.tzDen ?? 0 },
    );
    renderPocasie(state, m, dom);
    const s = renderScena(state, m, dom);
    show(dom.tzSvitanie, m.kind === 'loading');
    show(dom.tzSub, m.sub !== '');
    setText(dom.tzSub, m.sub);
    show(dom.tzNote, !!m.note);
    setText(dom.tzNoteTitle, m.note?.title ?? '');
    setText(dom.tzNoteText, m.note?.text ?? '');
    show(dom.tzNoteBtn, !!m.note?.btn);
    setText(dom.tzNoteBtn, m.note?.btn ?? '');
    show(dom.tzRetry, m.retry);
    setText(dom.tzRetry, T.retry);
    show(dom.tzGuess, m.guess);
    setText(dom.tzGuessTitle, T.guessTitle);
    setText(dom.tzGuessText, T.guessText);
    setText(dom.tzGuessBtn, T.guessBtn);
    show(dom.tzAsk, m.ask);
    setText(dom.tzAskTitle, T.askTitle);
    setText(dom.tzAskText, state.zachranene ? POLOHA_TEXT : T.askText);
    setText(dom.tzAskBtn, T.askBtn);
    renderHreben(m.co ? m.hreben : null, dom);
    const vpravo = [klimaTeraz(state), zasuvkyTeraz(state)].filter((d) => d !== null);
    const dlazdice = renderCo(m.co, dom, bojlerTeraz(state, m.co, m.bojler), state.tzOziv, {
        vpravo,
        tiche: ticheSpotrebice(state.zasuvky, state.now.getTime(), state.server),
    });
    renderTokPole(s, m.co, dom);
    renderVecSheet(state, m, dom, dlazdice);
    renderBojlerSheet(state, dom, m.bojler);
    renderAutoSheet(state, dom);
    renderKlimaSheet(state, dom);
    renderZasuvkySheet(state, dom);
    renderTokSheet(state, m, dom);
    renderSvetloSheet(state, dom);
    renderVonkuSheet(state, dom);
}

function renderSvetloSheet(state, dom) {
    const doma = state.tzChip === 'svetlo';
    const s = doma ? (state.svetlo ?? null) : null;
    const izba = doma ? (state.izba ?? null) : null;
    const otvara = (!!s || !!izba) && !dom.tzSvetloSheet.open;
    renderDomaHlava(state, izba, dom);
    show(dom.tzSvetloCast, !!s);
    if (s) {
        const T = SVETLO_TEXTS;
        const [r, g, b] = farbaSvetla(s);
        dom.tzSvetloSheet.style.setProperty('--svetlo', `rgb(${r} ${g} ${b})`);
        dom.tzSvetloSheet.toggleAttribute('data-svieti', svieti(s));
        if (!izba) {
            setHtml(dom.tzSvetloIco, vecIcon('svetlo'));
            setText(dom.tzSvetloTtl, T.nazov);
            setText(dom.tzSvetloPod, stavSvetla(s, state.now, state.site.timezone, state.server));
        }
        show(dom.tzSvetloHl, !!izba);
        setText(dom.tzSvetloHlN, T.nazov);
        setText(dom.tzSvetloHlPod, stavSvetla(s, state.now, state.site.timezone, state.server));
        setText(dom.tzSvetloViacN, IZBA_TEXTS.farba);
        dom.tzSvetloViac.toggleAttribute('data-zbalit', !!izba);
        if (!izba) dom.tzSvetloViac.open = true;
        else if (otvara) dom.tzSvetloViac.open = false;
        renderSvetloOvladanie(state, s, dom);
    }
    dialog(dom.tzSvetloSheet, !!s || !!izba, () => (shows(state, 'terazky') ? dom.tzDom : null));
}

function renderSvetloOvladanie(state, s, dom) {
    const T = SVETLO_TEXTS;
    const zap = svieti(s);
    for (const btn of dom.tzSvetloRezim.querySelectorAll('button')) {
        const rgb = btn.dataset.svetloRezim === 'rgb';
        setText(btn, rgb ? T.farba : T.biela);
        btn.setAttribute('aria-pressed', String(rgb === (s.mode === 'rgb')));
        btn.disabled = !zap;
    }
    const hs = rgbNaHs(s.rgb);
    show(dom.tzSvetloKruh, s.mode === 'rgb');
    dom.tzSvetloKruh.setAttribute('aria-label', T.kruh);
    dom.tzSvetloKruh.setAttribute('aria-valuenow', String(Math.round(hs.h)));
    dom.tzSvetloKruh.setAttribute('aria-disabled', String(!zap));
    dom.tzSvetloKruh.tabIndex = zap ? 0 : -1;
    const uhol = (hs.h * Math.PI) / 180;
    dom.tzSvetloBezec.style.left = `${50 + 50 * hs.s * Math.sin(uhol)}%`;
    dom.tzSvetloBezec.style.top = `${50 - 50 * hs.s * Math.cos(uhol)}%`;
    show(dom.tzSvetloCtR, s.mode === 'cct');
    setText(dom.tzSvetloCtL, T.teplota);
    setText(dom.tzSvetloCtTxt, T.kelvin(s.ct));
    dom.tzSvetloCt.min = String(SVETLO.ctMin);
    dom.tzSvetloCt.max = String(SVETLO.ctMax);
    dom.tzSvetloCt.value = String(s.ct);
    dom.tzSvetloCt.disabled = !zap;
    setText(dom.tzSvetloJasL, T.jas);
    setText(dom.tzSvetloJasTxt, T.percent(s.jas));
    dom.tzSvetloJas.min = String(SVETLO.jasMin);
    dom.tzSvetloJas.value = String(s.jas);
    dom.tzSvetloJas.disabled = !zap;
    const v = polite(state.voice) ? 1 : 0;
    const chyba = state.svetloChyba === 'svetlo' ? T.nepotvrdene[v] : state.svetloChyba ? T.neulozene[v] : '';
    const msg = chyba || (zap ? '' : T.ked[v]);
    show(dom.tzSvetloMsg, !!msg);
    setText(dom.tzSvetloMsg, msg);
}

function renderDomaHlava(state, izba, dom) {
    dom.tzSvetloSheet.toggleAttribute('data-doma', !!izba);
    show(dom.tzIzba, !!izba);
    dom.tzSvetloPod.removeAttribute('data-upozorni');
    if (!izba) return;
    const o = izbaPanel(izba, state.izbaPohodlie ?? pohodlieZ(null), state.now, state.site.timezone, state.server);
    setHtml(dom.tzSvetloIco, vecIcon('izba'));
    setText(dom.tzSvetloTtl, o.nadpis);
    setText(dom.tzSvetloPod, o.pod);
    dom.tzSvetloPod.toggleAttribute('data-upozorni', o.upozorni);
    renderIzba(o, dom);
}

const MAPA = { w: 320, h: 190, vlavo: 30, dole: 18 };

function renderIzba(o, dom) {
    dom.tzIzba.toggleAttribute('data-ticho', o.ticho);
    setHtml(dom.tzIzbaT, `${escapeHtml(o.t)}<small>${escapeHtml(o.jednotkaT)}</small>`);
    setText(dom.tzIzbaDnes, o.dnes);
    setHtml(dom.tzIzbaRh, `${escapeHtml(o.rh)}<small>${escapeHtml(o.jednotkaRh)}</small>`);
    setText(dom.tzIzbaStav, o.stavText);
    dom.tzIzbaStav.dataset.stav = o.stav;
    const m = o.mapa;
    const pw = MAPA.w - MAPA.vlavo;
    const ph = MAPA.h - MAPA.dole;
    const x = ( p) => Math.round((MAPA.vlavo + (p / 100) * pw) * 10) / 10;
    const y = ( p) => Math.round((p / 100) * ph * 10) / 10;
    const osX = m.osX.map((v) => `<text x="${x(v.x)}" y="${MAPA.h - 3}" text-anchor="middle">${escapeHtml(v.text)}</text>`).join('');
    const osY = m.osY
        .map(
            (v) =>
                `<line class="iz-mriezka" x1="${MAPA.vlavo}" x2="${MAPA.w}" y1="${y(v.y)}" y2="${y(v.y)}"/>` +
                `<text x="0" y="${Math.min(ph, Math.max(9, y(v.y) + 4))}">${escapeHtml(v.text)}</text>`,
        )
        .join('');
    const stopa = m.stopa.length > 1 ? `<polyline class="iz-stopa" points="${m.stopa.map(([a, b]) => `${x(a)},${y(b)}`).join(' ')}"/>` : '';
    const z = m.zona;
    setHtml(
        dom.tzIzbaMapa,
        `<svg viewBox="0 0 ${MAPA.w} ${MAPA.h}" aria-hidden="true" focusable="false">${osY}` +
            `<rect class="iz-zona" x="${x(z.x1)}" y="${y(z.y1)}" width="${x(z.x2) - x(z.x1)}" height="${y(z.y2) - y(z.y1)}" rx="8"/>` +
            `${stopa}<circle class="iz-bod" cx="${x(m.bod.x)}" cy="${y(m.bod.y)}" r="7"/>${osX}</svg>`,
    );
    dom.tzIzbaMapa.setAttribute('aria-label', m.popis);
    setHtml(
        dom.tzIzbaLeg,
        `<span><i class="iz-leg-zona"></i>${escapeHtml(m.legenda.pohodlie)}</span>` +
            (stopa ? `<span><i class="iz-leg-stopa"></i>${escapeHtml(m.legenda.stopa)}</span>` : ''),
    );
    setText(dom.tzIzbaPodrN, o.podrobnosti.nadpis);
    setHtml(dom.tzIzbaPodr, o.podrobnosti.riadky.map(([a, b]) => `<p><span>${escapeHtml(a)}</span><b>${escapeHtml(b)}</b></p>`).join(''));
}

function renderAutoSheet(state, dom) {
    const info = state.tzVec === 'auto' ? (state.autoNabija ?? null) : null;
    if (info) {
        const tz = state.site.timezone;
        const dnes = localDateKey(state.now, tz);
        const vyroba = state.forecast ? dayPlan(state).map((s) => s.kw) : null;
        const d = autoDetail(info, {
            now: state.now,
            tz,
            tariff: state.tariff,
            slnko: state.autoDen?.d === dnes ? state.autoDen : null,
            vyroba,
            server: state.server,
        });
        dom.tzAutoSheet.toggleAttribute('data-nabija', d.nabija);
        setHtml(dom.tzAutoIco, vecIcon('auto'));
        setText(dom.tzAutoTtl, d.nadpis);
        setText(dom.tzAutoPod, d.pod);
        renderVelke(dom.tzAutoVelkeB, dom.tzAutoVelke, dom.tzAutoVeta, d.beh ? `${d.beh.km} km` : '', d.beh?.veta ?? '');
        renderAutoOs(d.os, dom.tzAutoOs);
        setHtml(dom.tzAutoEnergia, energiaHtml(d.energia, d.spolu));
        show(dom.tzAutoBehyD, d.behy.length > 0);
        zbalene(dom.tzAutoBehyN, dom.tzAutoBehyPocet, d.behyNadpis, d.behyPocet);
        renderDni(dom.tzAutoDniD, dom.tzAutoDniN, dom.tzAutoDni, d.dni);
        setHtml(
            dom.tzAutoBehy,
            d.behy
                .map(
                    (r) =>
                        `<p><span>${escapeHtml(r.cas)}</span>${stoh(r.casti)}<b>${escapeHtml(r.kwh)}</b>` +
                        `<span class="sr">, ${escapeHtml(r.sr)}</span></p>`,
                )
                .join(''),
        );
        setHtml(
            dom.tzAutoSucty,
            [d.slnkoDnes, d.tyzden]
                .filter((x) => x !== null)
                .map((x) => `<p><span>${escapeHtml(x.l)}</span><b>${escapeHtml(x.v)}</b></p>`)
                .join(''),
        );
        renderAutoOznam(state, dom);
        setText(dom.tzAutoPodrN, d.podrobnostiNadpis);
        setHtml(dom.tzAutoPodr, d.podrobnosti.map((r) => `<p><span>${escapeHtml(r.l)}</span><b>${escapeHtml(r.v)}</b></p>`).join(''));
        setText(dom.tzAutoPozn, d.poznamka);
    }
    dialog(dom.tzAutoSheet, !!info, () => (shows(state, 'terazky') ? dom.tzCo.querySelector('[data-vec="auto"]') : null));
}

function klimaTeraz(state) {
    const k = state.klima ?? null;
    if (!k || !klimaNaKarte(k, state.now.getTime(), state.doma)) return null;
    return { id: 'klima', ...klimaDlazdica(k, state.now, state.site.timezone, state.tariff, state) };
}

function zasuvkyTeraz(state) {
    const s = { ...state, vlastne: state.vlastne ?? null };
    if (!state.doma.includes('zasuvky') && !zasuvkyMeraju(s)) return null;
    const d = zasuvkyDlazdica(s.vlastne, state.now, state.site.timezone, state.tariff, state.server);
    return d ? { id: 'zasuvky', ...d } : null;
}

function renderZasuvkySheet(state, dom) {
    const k = klucOkna(state.tzVec);
    const tz = state.site.timezone;
    const args =  ([state.now, tz, state.tariff, state.server]);
    const p =
        state.tzVec === 'zasuvky'
            ? zasuvkyPanel(state.vlastne ?? null, ...args)
            : k
              ? zasuvkaPanel(state.vlastne ?? null, k, state.now, tz, state)
              : null;
    if (p) {
        setHtml(dom.tzZasuvkyIco, vecIcon('zasuvky'));
        setText(dom.tzZasuvkyTtl, p.nadpis);
        setText(dom.tzZasuvkyPod, p.pod);
        setText(dom.tzZasuvkyVelke, p.velke);
        setText(dom.tzZasuvkyVeta, p.veta);
        const teraz = Math.round((localMinutes(state.now, tz) / 1440) * 1000) / 10;
        setHtml(
            dom.tzZasuvkyGraf,
            (p.krivka ? plochaKrivky([`<path d="${typeof p.krivka === 'string' ? p.krivka : p.krivka.d}"/>`], p.krivka.skala) : '') +
                `<div class="bj-pas"></div><i class="bj-teraz" style="left:${teraz}%"></i>` +
                `<div class="bj-osi">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div>`,
        );
        setHtml(
            dom.tzZasuvkyZoznam,
            p.zoznam
                .map(
                    (z) =>
                        `<button type="button" class="zv-riadok" data-zv="${z.vec}"${z.ticho ? ' data-ticho' : ''}>` +
                        `<span><b>${escapeHtml(z.n)}<span class="ns-sip" aria-hidden="true"> ›</span></b><small>${escapeHtml(z.kwh)}</small></span>` +
                        `<b>${escapeHtml(z.w)}</b></button>`,
                )
                .join(''),
        );
        setHtml(dom.tzZasuvkyEnergia, energiaHtml(p.energia, p.spolu));
        renderDni(dom.tzZasuvkyDniD, dom.tzZasuvkyDniN, dom.tzZasuvkyDni, p.dni);
    }
    dialog(dom.tzZasuvkySheet, !!p, () => (shows(state, 'terazky') ? dom.tzCo.querySelector('[data-vec="zasuvky"]') : null));
}

function renderKlimaSheet(state, dom) {
    const k = state.tzVec === 'klima' && klimaNaKarte(state.klima ?? null, state.now.getTime(), state.doma) ? state.klima : null;
    if (k) {
        const d = klimaDetail(k, state.now, state.site.timezone, state.tariff, state);
        setHtml(dom.tzKlimaIco, vecIcon('klima'));
        setText(dom.tzKlimaTtl, d.nadpis);
        setText(dom.tzKlimaPod, d.pod);
        renderVelke(dom.tzKlimaVelkeB, dom.tzKlimaVelke, dom.tzKlimaVeta, d.velke, d.veta);
        renderKlimaGraf(d.graf, dom.tzKlimaGraf);
        setHtml(dom.tzKlimaEnergia, energiaHtml(d.energia, d.spolu, d.beh));
        renderSkuska(skuskaPanel(k.riadenie, k, state.now, state.site.timezone), dom);
        renderVetranie(state, vetraniePanel(k.vetranie, state.now, state.site.timezone), dom);
        show(dom.tzKlimaDniD, !!d.dni);
        zbalene(dom.tzKlimaDniN, null, PANEL_TEXTS.dni14);
        renderKlimaDni(d.dni, dom.tzKlimaDni);
        show(dom.tzKlimaRokD, !!d.rok);
        zbalene(dom.tzKlimaRokN, null, TERAZ_KLIMA_TEXTS.rok);
        renderKlimaRok(d.rok, dom.tzKlimaRok);
        setText(dom.tzKlimaPodrN, TERAZ_KLIMA_TEXTS.podrobnosti);
        setHtml(dom.tzKlimaPodr, d.podrobnosti.map(([l, v]) => `<p><span>${escapeHtml(l)}</span><b>${escapeHtml(v)}</b></p>`).join(''));
    }
    dialog(dom.tzKlimaSheet, !!k, () => (shows(state, 'terazky') ? dom.tzCo.querySelector('[data-vec="klima"]') : null));
}

function renderSkuska(s, dom) {
    show(dom.tzKlimaSkuskaD, !!s);
    if (!s) return;
    zbalene(dom.tzKlimaSkuskaN, dom.tzKlimaSkuskaV, s.nazov, s.kratko);
    const p = ( t) => (t ? `<p class="bj-hrial">${escapeHtml(t)}</p>` : '');
    setHtml(
        dom.tzKlimaSkuska,
        p(s.intro) +
            `<div class="bj-behy kl-podr kl-sk-r">${s.riadky.map(([l, v]) => `<p><span>${escapeHtml(l)}</span><b>${escapeHtml(v)}</b></p>`).join('')}</div>` +
            p(s.veta) +
            p(s.suhrn),
    );
    setHtml(
        dom.tzKlimaDennik,
        s.dennik.length
            ? `<h3 class="kl-sk-h">${escapeHtml(s.dennikNadpis)}</h3><ul class="kl-sk">${s.dennik
                  .map(
                      (r) =>
                          `<li><b>${escapeHtml(r.cas)}</b><span>${escapeHtml(r.co)}${r.preco ? `<small>${escapeHtml(r.preco)}</small>` : ''}</span></li>`,
                  )
                  .join('')}</ul>`
            : '',
    );
}

function renderVetranie(state, v, dom) {
    const T = VETRANIE_TEXTS;
    show(dom.tzVetranie, !!v);
    if (!v) return;
    const uklada = state.vetranieStav === 'uklada';
    const btn = ( id,  ano,  kde) => {
        const t = ano ? T.anoKratko : T.nie;
        return `<button type="button" class="pbtn${ano ? '' : ' ghost'}" data-vt="${id}" data-ano="${ano}" aria-label="${escapeHtml(`${kde} ${t}`)}">${t}</button>`;
    };
    setHtml(
        dom.tzVetranieCaka,
        v.cakaju
            .map(
                (c) =>
                    `<div class="kl-vt-q"><b>${escapeHtml(c.nadpis)}</b><small>${escapeHtml(c.text)}</small>` +
                    `<div class="kl-vt-b">${btn(c.id, true, c.nadpis)}${btn(c.id, false, c.nadpis)}</div></div>`,
            )
            .join(''),
    );
    setText(dom.tzVetranieBtn, v.tlacidlo);
    dom.tzVetranieBtn.disabled = uklada;
    setText(dom.tzVetranieStav, state.vetranieStav === 'chyba' ? T.chyba : v.stav);
    setText(dom.tzVetranieOznamT, T.oznam);
    dom.tzVetranieOznam.setAttribute('aria-checked', String(state.vetranieOznam ?? false));
    const stav = state.vetranieOznamStav ?? null;
    dom.tzVetranieOznam.disabled = stav === 'uklada';
    const chyba = chybaOznamu(stav, T);
    show(dom.tzVetranieOznamChyba, !!chyba);
    setText(dom.tzVetranieOznamChyba, chyba);
}

function renderKlimaGraf(g, el) {
    show(el, !!g);
    if (!g) return;
    el.setAttribute('aria-label', g.popis);
    const vlavo = g.teraz > 66 ? ' data-vlavo' : '';
    setHtml(
        el,
        `<div class="kl-tep">${skalaHtml(g.skala)}<svg viewBox="0 0 ${g.w} ${g.h}" preserveAspectRatio="none" aria-hidden="true">` +
            `<path class="kl-c" data-k="vonku" d="${g.vonku}" vector-effect="non-scaling-stroke"/>` +
            `<path class="kl-c" data-k="doma" d="${g.doma}" vector-effect="non-scaling-stroke"/></svg>` +
            (g.nula === null ? '' : `<i class="kl-nula" style="top:${g.nula}%"></i>`) +
            (g.nastavena
                ? `<i class="kl-nast" style="top:${g.nastavena.y}%"></i><span class="kl-nast-t"${g.nastavena.pod ? ' data-pod' : ''} style="top:${g.nastavena.y}%">${escapeHtml(g.nastavena.text)}</span>`
                : '') +
            g.popisky
                .map((p) => `<b class="kl-t" data-k="${p.id}"${vlavo} style="left:${g.teraz}%;top:${p.y}%">${escapeHtml(p.text)}</b>`)
                .join('') +
            `</div><div class="pn-sk-obal kl-hod-sk" aria-hidden="true">${skalaHtml(g.skalaHodin)}<div class="kl-hod">${g.stlpce
                .map((s) => `<span><i data-k="c" style="height:${s.c}%"></i><i data-k="k" style="height:${s.k}%"></i></span>`)
                .join('')}</div></div>` +
            `<i class="bj-teraz" style="left:${g.teraz}%"></i>` +
            `<div class="bj-osi">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div>` +
            `<p class="kl-leg"><i></i>${escapeHtml(TERAZ_KLIMA_TEXTS.kwhHodina)}</p>`,
    );
}

function renderKlimaDni(d, el) {
    show(el, !!d);
    if (!d) return;
    setHtml(
        el,
        `<div class="pn-skala" aria-hidden="true"><div class="pn-sk-obal">${skalaHtml(d.skala)}<div class="kl-dni">${d.stlpce
            .map((s) => `<i style="height:${s.h}%"${s.dnes ? ' data-dnes' : ''}></i>`)
            .join('')}</div></div>` +
            `<div class="kl-os">${d.popisky.map((p) => `<span>${escapeHtml(p)}</span>`).join('')}</div></div>` +
            (d.najviac ? `<p class="bj-hrial">${escapeHtml(d.najviac)}</p>` : ''),
    );
}

function renderKlimaRok(r, el) {
    show(el, !!r);
    if (!r) return;
    const stlpec = (s, minuly) =>
        `<span${minuly ? ' data-minuly' : ''}><i data-k="c" style="height:${s.c}%"></i><i data-k="k" style="height:${s.k}%"></i></span>`;
    setHtml(
        el,
        `<div class="pn-skala" aria-hidden="true"><div class="pn-sk-obal">${skalaHtml(r.skala)}<div class="kl-rok">${r.mesiace
            .map((m) => `<span>${stlpec(m.minuly, true)}${m.tento ? stlpec(m.tento, false) : '<span></span>'}</span>`)
            .join('')}</div></div>` +
            `<div class="kl-os">${r.mesiace.map((m) => `<span>${escapeHtml(m.m)}</span>`).join('')}</div></div>` +
            `<div class="bj-zdroje">${r.sucty
                .map((s) => `<div><b>${escapeHtml(s.v)}</b><small><i data-k="${s.tone}"></i>${escapeHtml(s.l)}</small></div>`)
                .join('')}</div>` +
            `<p class="bj-hrial">${escapeHtml(r.pozn)}</p>`,
    );
}

function renderAutoOs(os, el) {
    el.setAttribute('aria-label', os.popis);
    const auto = os.auto ?? null;
    setHtml(
        el,
        (os.krivka || auto
            ? plochaKrivky(
                  [...(os.krivka ? [`<path d="${os.krivka}"/>`] : []), ...(auto ? [`<path class="au-prikon" d="${auto}"/>`] : [])],
                  os.skala,
              )
            : '') +
            `<div class="bj-pas">${os.useky.map((u) => `<i data-tone="${u.tone}" style="left:${u.left}%;width:${u.width}%"></i>`).join('')}</div>` +
            `<i class="bj-teraz" style="left:${os.teraz}%"></i>` +
            `<div class="bj-osi">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div>`,
    );
}

function renderAutoOznam(state, dom) {
    const T = AUTO_NABIJA_TEXTS;
    const o = state.autoOznam ?? { z: false, k: false };
    const stav = state.autoOznamStav ?? null;
    zbalene(dom.tzAutoNastN, dom.tzAutoNastV, PANEL_TEXTS.nastavenie, o.z || o.k ? PANEL_TEXTS.zapnute : PANEL_TEXTS.vypnute);
    setText(dom.tzAutoOznamZT, T.oznamZ);
    setText(dom.tzAutoOznamKT, T.oznamK);
    dom.tzAutoOznamZ.setAttribute('aria-checked', String(o.z));
    dom.tzAutoOznamK.setAttribute('aria-checked', String(o.k));
    dom.tzAutoOznamZ.disabled = stav === 'uklada';
    dom.tzAutoOznamK.disabled = stav === 'uklada';
    const chyba = chybaOznamu(stav, T);
    show(dom.tzAutoOznamChyba, !!chyba);
    setText(dom.tzAutoOznamChyba, chyba);
}

function renderPocasie(state, m, dom) {
    const p = state.liveSky && !dashboard(state) ? m.pocasie : null;
    show(dom.wx, !!p);
    dom.wx.removeAttribute('data-dnes');
    if (p) kresliPocasie(dom.wx, p);
}

export function kresliPocasie(el, p) {
    setHtml(el, pocasieHtml());
    el.dataset.wx = pocasieStav(p);
    if (p.dazd) el.dataset.dazd = p.dazd;
    else delete el.dataset.dazd;
    el.toggleAttribute('data-noc', p.noc);
    const ma = Array.isArray(p.hviezdy);
    el.toggleAttribute('data-hviezdy', ma);
    const pole = p.pole ?? HVIEZDY;
    const [a, b] = ma ? hviezdySvg( (p.hviezdy), pole) : ['', ''];
    const vrstvy = el.querySelectorAll('.wx-stars, .wx-stars2');
    setHtml(vrstvy[0], a);
    setHtml(vrstvy[1], b);
    const [svetlo, mesiac] = p.mesiac ? mesiacSvg(p.mesiac, pole) : ['', ''];
    const luna = el.querySelectorAll('.wx-moonglow, .wx-moon');
    setHtml(luna[0], svetlo);
    setHtml(luna[1], mesiac);
    el.toggleAttribute('data-mesiac-stlmeny', p.mesiac?.stlmeny === true);
}
