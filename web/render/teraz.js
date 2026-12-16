// Karta Teraz (docs/navrhy/teraz-navrh-2.html): scéna toku energie (docs/navrhy/teraz-tok-energie.html), čo zapnúť (mriežka
// dlaždíc, docs/navrhy/teraz-dlazdice.html), detail spotrebiča a výzvy. Graf
// dňa je v paneli karty Dnes (render/graf.js). Všetko počíta shared/teraz.js a texty sú v
// shared/messages.js - tu sa len zapisuje do DOM.

import { spotrebicePlanu } from '../../shared/spotreba-dna.js';
import { AUTO_NABIJA_TEXTS, autoDetail } from '../../shared/auto-nabija.js';
import { BEZI, HVIEZDY, SVETLO } from '../../shared/config.js';
import { dayPlan } from '../../shared/day-plan.js';
import { escapeHtml } from '../../shared/format.js';
import { hlavickaModel, stavRiadok } from '../../shared/hlavicka.js';
import { klimaUkaz } from '../../shared/klima.js';
import { PLAN_DNA_NOTE, polite, TERAZ_BEZI, TERAZ_HREBEN, terazBublinaText, vetaDlazdice, voiceTexts } from '../../shared/messages-core.js';
import { terazModel } from '../../shared/teraz.js';
import { krivkaVyroby, PANEL_TEXTS, skalaKw } from '../../shared/teraz-panel.js';
import { bojlerDetail, bojlerDlazdica, bojlerDrahaDnes, bojlerRiadeny, TERAZ_BOJLER_TEXTS, tokDetail } from '../../shared/teraz-bojler.js';
import { klimaDetail, klimaDlazdica, TERAZ_KLIMA_TEXTS } from '../../shared/teraz-klima.js';
import { zasuvkaPanel, zasuvkyDlazdica, zasuvkyPanel } from '../../shared/teraz-zasuvky.js';
import { klucOkna, zasuvkyMeraju } from '../../shared/nastavenie-zasuvky.js';
import { localDateKey, localMinutes } from '../../shared/solar.js';
import { pripomienkaCien, textBubliny } from '../../shared/tarifa-pripomienka.js';
import { oknaSvietia, scenaModel } from '../../shared/teraz-scena.js';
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

/** @typedef {import('../../shared/teraz.js').TerazModel} Model */
/** @typedef {import('../dom.js').Dom} Dom */
/** @typedef {ReturnType<typeof voiceTexts>} Texts pevné texty v tóne appky */
/**
 * @typedef {{ id: string, tone: string, kind?: string, riadi?: string, pred?: string, zn?: import('../../shared/messages-teraz.js').Znacka,
 *   velky: string, meno: string, podiel: number | null, draha?: number, odr: string[], mv?: import('../../shared/messages-teraz.js').MaleCislo[],
 *   potom?: import('../../shared/teraz.js').Potom | null, bezDetailu?: boolean, za?: string, zapnuty?: boolean, vent?: string | null,
 *   vykricnik?: boolean }} Dlazdica
 * `bezDetailu`: auto zo slnka, kým appka nevie o nabíjaní - ťuknutie otvorí detail len s vetou (P1). `zapnuty`: auto sa
 * nabíja. `mv`: malé čísla pod menom (`?? []`: model zo starého shared/ z cache po nasadení ich nemá).
 */

/** Texty bubliny, keď riadok bublinu nemá. */
const BEZ_BUBLINY = { nadpis: '', text: '', tlacidlo: '' };

/** Riadok stavu merania hovorí vždy o teraz - zvolený čas je len v grafe dňa. */
const TERAZ = { preview: false, source: '' };

/**
 * Stav merania v hlavičke za miestom (shared/hlavicka.js, stavRiadok): bodka, po ťuknutí bublina s vysvetlením. Tvar bodky drží data-tone na tlačidle. Patrí karte Teraz - na ostatných kartách nie je.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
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
    // Čas a slovo vidno len bez bubliny - a kým appka nenabehla, keď do nich boot.js píše hlášku o chybe. S bublinou
    // ich čítačka číta ďalej, na oko stav vysvetľuje bublina (jej nadpis začína tou istou bodkou).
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

/**
 * Pás dní (docs/navrhy/teraz-pas-dni.html): každý deň je čip s menom, ikonou počasia a pásom svetla
 * od východu po západ, zlatým tam, kde slnko stačí na veľké spotrebiče; biela čiarka je teraz. Čip je
 * tlačidlo - ťuknutie ukáže plán toho dňa.
 * @param {Model['hreben']} h @param {Dom} dom
 */
function renderHreben(h, dom) {
    show(dom.tzHreben, !!h);
    if (!h) return;
    const pct = (/** @type {number} */ x) => `${Math.round(x * 1000) / 10}%`;
    dom.tzHrebenDni.setAttribute('aria-label', TERAZ_HREBEN.label);
    // Zvolený deň nie je v HTML tlačidiel - ťuknutie ich tak neprepíše a fokus ostane, kde bol.
    setHtml(
        dom.tzHrebenDni,
        h.dni
            .map(
                (d, i) =>
                    // Meno dňa a či slnko stačí je pre čítačku za skratkou - prístupné meno tak obsahuje to, čo je vidno.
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

/**
 * Dlaždica spotrebiča (docs/navrhy/teraz-dlazdice-cisla.html, B + P1): len čísla. Ikona v kruhu (pri nej odznak - kedy
 * bude slnko, „2×“), veľké číslo so značkou, čo znamená (štart, koniec, …), meno, pásik slnka a siete a riadok malých
 * čísel so značkami. Slová (`odr`, veta odznaku) sú pre čítačku v skrytom texte a v detaile ako veta - na oko ich
 * nesú značky; malé slovo pred číslom („do“) má len čítačka. Prvky idú vždy v tomto poradí a pásik aj riadok malých
 * čísel sú aj tam, kde nie je čo ukázať (prázdne, držia miesto): dlaždice v rade zdieľajú riadky mriežky, takže číslo
 * aj pásik sú v nich na rovnakej výške a všetky dlaždice sú rovnako vysoké. `kind` je druh veci, ktorá teraz nejde.
 * Zapnutý spotrebič (beží, bojler, ktorému zásuvka zapla relé, auto sa asi nabíja) má plný biely kruh ikony
 * (`data-zapnuty`, docs/navrhy/teraz-zapnuty-farba.html, F1). `stlpec` (l, p) je stĺpec dlaždice.
 * `oziv` je dlaždica, ktorej ikona po ťuknutí na oznámenie ožije, a ako (`data-oziv`, pohyb robí CSS).
 * @param {Dlazdica} d @param {string} stlpec @param {Ozivenie | null} oziv
 */
const dlazdicaHtml = (d, stlpec, oziv) =>
    `<button type="button" class="dl" data-stlpec="${stlpec}"${stavDlazdice(d, oziv)}>` +
    `<span class="dl-ico" aria-hidden="true">${vecIcon(d.id)}${d.vykricnik ? VYKRICNIK : odznakHtml(d.potom)}</span>${ventHtml(d.vent)}` +
    `<span><span class="velky">${d.zn ? znackaIcon(d.zn) : ''}${predHtml(d.pred)}${escapeHtml(d.velky)}${zaHtml(d.za)}</span>` +
    `<b>${escapeHtml(d.meno)}</b>` +
    `<i class="podiel"${d.podiel === null ? ' data-prazdny' : ` style="--s:${d.podiel}%;--n:${100 - (d.draha ?? 0)}%"`}></i>` +
    `<small class="mv" aria-hidden="true">${(d.mv ?? []).map((m) => `<span>${znackaIcon(m.zn)}${escapeHtml(m.t)}</span>`).join('')}</small>` +
    `<span class="sr">${slovaHtml(d)}</span></span></button>`;

/**
 * Ventilátor klimatizácie vpravo hore (docs/navrhy/teraz-klima-rezim.html, F1): päť stĺpcov ako na ovládači Daikin,
 * plné do stupňa; automaticky „A“, tichý mesiac. Len ozdoba - slovom ho nesie skrytý text dlaždice.
 * @param {string | null | undefined} v
 */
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

/** Odznak „!“: niečo nie je v poriadku (teplomer bojlera, docs/navrhy/bojler-teplomer-varovanie.html, D2). */
const VYKRICNIK = '<em class="odz" data-varovanie>!</em>';

/** Odznak pri ikone: skratka dňa, keď bude slnko (tmavý o dva a viac dní), alebo „2×“. @param {Dlazdica['potom']} p */
const odznakHtml = (p) => (p ? `<em class="odz"${p.dlho ? ' data-dlho' : ''}>${escapeHtml(p.kratko ?? '')}</em>` : '');

/** Slová dlaždice pre čítačku: odrážky a veta odznaku, oddelené čiarkou. @param {Dlazdica} d */
const slovaHtml = (d) => escapeHtml([...d.odr, ...(d.potom ? [d.potom.text] : [])].map((t) => `, ${t}`).join(''));

/**
 * Zapnutý spotrebič: beží (zapísaný „Už beží“), bojler, ktorému zásuvka zapla relé, alebo auto, ktoré sa nabíja (meria
 * Shelly 3EM, docs/navrhy/auto-shelly-3em.html). @param {Dlazdica} d @returns {boolean}
 */
const zapnuty = (d) => d.zapnuty === true || d.tone === 'bezi' || d.riadi === 'bezi';

/** Atribút zapnutej dlaždice. @param {boolean} z */
const zapnutyAttr = (z) => (z ? ' data-zapnuty' : '');

/**
 * Atribúty stavu dlaždice: tón, druh, zapnutý, oživená ikona a id veci - `data-vec` otvorí detail.
 * @param {Dlazdica} d @param {Ozivenie | null} oziv
 */
const stavDlazdice = (d, oziv) =>
    ` data-tone="${d.tone}"${d.kind ? ` data-kind="${d.kind}"` : ''}${zapnutyAttr(zapnuty(d))}` +
    `${oziv?.id === d.id ? ` data-oziv="${oziv.druh}"` : ''} data-vec="${d.id}"`;

/**
 * Oživená ikona po ťuknutí na oznámenie (docs/navrhy/oznamenia-animacie.html): dlaždica a druh pohybu - `plan`,
 * `koniec`, `pripomen`, pri bojleri `zapol` či `vypol` podľa toho, či teraz hreje.
 * @typedef {{ id: string, druh: string }} Ozivenie
 */

/**
 * Ktorá ikona ožije: spotrebič z oznámenia, keď má dlaždicu, inak prvý spotrebič v pláne - čo ide teraz alebo
 * najbližšie, nie čo už beží. Len pri dnešku.
 * @param {import('../state.js').AppState['tzOziv']} ciel @param {NonNullable<Model['co']>} co @param {Dlazdica[]} veci
 * @returns {Ozivenie | null}
 */
function ozivenie(ciel, co, veci) {
    if (!ciel || co.den) return null;
    return (ciel.udalost === 'plan' ? null : ozivenieVeci(ciel, veci)) ?? prvyVPlane(co);
}

/**
 * Spotrebič z oznámenia, ak má dlaždicu. Bojler sa zapol, ak teraz hreje, inak vypol.
 * @param {Exclude<import('../../shared/oznamenia.js').Ciel, { udalost: 'plan' }>} ciel @param {Dlazdica[]} veci
 * @returns {Ozivenie | null}
 */
function ozivenieVeci(ciel, veci) {
    const d = veci.find((x) => x.id === ciel.vec);
    if (!d) return null;
    return { id: d.id, druh: ciel.udalost === 'bojler' ? (zapnuty(d) ? 'zapol' : 'vypol') : ciel.udalost };
}

/** Prvý spotrebič v pláne: čo ide teraz, inak najbližší. @param {NonNullable<Model['co']>} co @returns {Ozivenie | null} */
function prvyVPlane(co) {
    const id = co.hore.dlazdice[0]?.id ?? co.hore.dalsi?.id ?? co.riadky[0]?.id;
    return id ? { id, druh: 'plan' } : null;
}

/**
 * Čo zapnúť (docs/navrhy/teraz-dlazdice.html): pod poľom toku (renderTokPole) dlaždice v dvoch stĺpcoch (docs/navrhy/teraz-dlazdice-stlpce.html):
 * vľavo práčka, sušička a umývačka podľa času, vpravo bojler, pod ním auto a klimatizácia.
 * Poradie, z ktorého ľavý stĺpec vychádza: čo beží, čo ide teraz (alebo najbližšia vec), ďalšie spotrebiče
 * zvoleného dňa, čo dobehlo. Každá dlaždica nesie `data-vec`, ťuknutie otvorí detail spotrebiča. Bez Plánu dňa
 * (bez predpovede, nič doma) nie je. `bojler` je dlaždica bojlera, ktorý riadi zásuvka (pri dnešku, inak null).
 * `ciel` je ťuknutie na oznámenie, ktoré ešte čaká (ožije ikona jednej dlaždice).
 * `klima` je dlaždica klimatizácie (docs/navrhy/klima-daikin.html, pri dnešku, inak null).
 * Vráti nakreslené dlaždice - ich slová ukáže detail ako vetu (renderVecSheet).
 * @param {Model['co']} co @param {Dom} dom @param {Dlazdica | null} bojler @param {import('../state.js').AppState['tzOziv']} ciel
 * `vpravo`: dlaždice klimatizácie a vlastných zásuviek (docs/navrhy/spotrebice-vlastne.html), ktoré má len dnešok.
 * @param {Dlazdica[]} [vpravo] @returns {Dlazdica[]}
 */
function renderCo(co, dom, bojler, ciel, vpravo = []) {
    show(dom.tzCo, !!co);
    if (!co) return [];
    const veci = dlazdiceCo(co, bojler, vpravo);
    const html = dlazdiceHtml(veci, ozivenie(ciel, co, veci));
    setHtml(dom.tzDlazdice, html);
    show(dom.tzDlazdice, html !== '');
    return veci;
}

/**
 * Dlaždice Čo zapnúť v poradí karty: čo beží, čo ide teraz (alebo najbližšia vec), bojler riadený zásuvkou,
 * ďalšie spotrebiče zvoleného dňa, čo dobehlo. Iný deň má len svoje spotrebiče.
 * @param {NonNullable<Model['co']>} co @param {Dlazdica | null} bojler @param {Dlazdica[]} vpravo @returns {Dlazdica[]}
 */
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

/**
 * Dlaždica auta (docs/navrhy/auto-mimo-planu.html, Z1): v pravom stĺpci pod bojlerom. Kým appka vie o nabíjaní od Workera
 * (docs/navrhy/auto-nabija.html), otvorí panel Auto, inak je bez detailu. `?? null`: model zo starého shared/teraz.js
 * z cache po nasadení `auto` nemá.
 * @param {NonNullable<Model['co']>} co @returns {Dlazdica[]}
 */
function autoCo(co) {
    const a = co.auto ?? null;
    return a ? [{ id: 'auto', tone: 'tiche', ...a, bezDetailu: !a.detail }] : [];
}

/**
 * Dva stĺpce dlaždíc (shared/teraz-stlpce.js) v jednej mriežke: dlaždice idú striedavo ľavý a pravý, každá má svoj
 * stĺpec (`data-stlpec`), takže sa rad zarovná, aj keď jednému stĺpcu dlaždica chýba.
 * @param {Dlazdica[]} veci @param {Ozivenie | null} oziv
 */
function dlazdiceHtml(veci, oziv) {
    const { lavy, pravy } = stlpceDlazdic(veci);
    let html = '';
    for (let i = 0; i < Math.max(lavy.length, pravy.length); i++)
        html += (lavy[i] ? dlazdicaHtml(lavy[i], 'l', oziv) : '') + (pravy[i] ? dlazdicaHtml(pravy[i], 'p', oziv) : '');
    return html;
}

/**
 * Dlaždice toho, čo človek zapol a ešte beží (docs/navrhy/teraz-bezi-spotrebic.html): idú v stĺpci hore. Iný deň ich
 * nemá. `?? []`: model zo starého shared/teraz.js z cache po nasadení toto pole nemá.
 * @param {NonNullable<Model['co']>} co @param {boolean} dnes
 */
const bezia = (co, dnes) => (dnes ? (co.bezi ?? []) : []);

/** Malé slovo pred veľkým číslom („do 20:30“, „od 22:00“) - na oko ho nahrádza značka, číta ho len čítačka. @param {string | undefined} pred */
const predHtml = (pred) => (pred ? `<span class="sr">${escapeHtml(pred)} </span>` : '');

/** Malá jednotka za veľkým číslom („~70 km“), s nezlomiteľnou medzerou - číslo sa nezalomí. @param {string | undefined} za */
const zaHtml = (za) => (za ? `<span class="pred"> ${escapeHtml(za)}</span>` : '');

/**
 * Plocha krivky nad osou panelov (výroba, príkon) so skalou pod ňou.
 * @param {string[]} cesty `<path>` krivky @param {Array<{ y: number, v: string, jed: string }> | null | undefined} ciary
 */
const plochaKrivky = (cesty, ciary) =>
    `<div class="pn-plocha">${skalaHtml(ciary)}<svg class="au-krivka" viewBox="0 0 96 40" preserveAspectRatio="none" aria-hidden="true">${cesty.join('')}</svg></div>`;

/** Farba plánu spotrebiča na páse podľa druhu úseku: zo slnka zlatá, zo siete (lacnej či po praní) modrá. */
const PLAN_ZDROJ = /** @type {Record<string, string>} */ ({ go: 'slnko', cheap: 'siet', part: 'siet' });

/**
 * Os dňa v detaile spotrebiča (docs/navrhy/teraz-panely-zladenie.html, C): nad ňou krivka výroby dneška (prečo vtedy),
 * na páse plné úseky toho, čo dnes bežalo (farba zdroja, ktorý prevládal), a obrysom plán; pri dnešku čiarka teraz,
 * pod tým hodiny 0 - 24. Všetko v % osi, takže sa naťahuje so šírkou panelu.
 * @param {NonNullable<Model['os']>} os
 * @param {{ den: string, slot: Model['veci'][number]['slot'], useky: Array<{ left: number, width: number, tone: string }> }} v
 * @param {{ d: string | null, skala: Array<{ y: number, v: string, jed: string }> } | null} krivka
 */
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

/**
 * Energia dnes v kostre panelov: nadpis so súčtom vpravo, pásik a čísla podľa zdroja a pod nimi riadok (`suhrn`).
 * @param {Array<{ tone: string, wh: number, v: string, l: string }>} casti @param {string} spolu @param {string} [suhrn]
 */
const energiaHtml = (casti, spolu, suhrn = '') =>
    `<p class="pn-en-n"><span>${escapeHtml(PANEL_TEXTS.energia)}</span><b>${escapeHtml(spolu)}</b></p>` +
    stoh(casti) +
    `<div class="bj-zdroje">${casti
        .map((c) => `<div><b>${escapeHtml(c.v)}</b><small><i data-tone="${c.tone}"></i>${escapeHtml(c.l)}</small></div>`)
        .join('')}</div>` +
    (suhrn ? `<p class="bj-hrial">${escapeHtml(suhrn)}</p>` : '');

/**
 * Posledných 14 dní v kostre panelov: zbalený riadok, stĺpce dní s časťami podľa zdroja (dnešok zvýraznený), skratky dní
 * a deň s najväčšou hodnotou. Bez dát riadok nie je.
 * @param {HTMLDetailsElement} d @param {HTMLElement} n @param {HTMLElement} el
 * @param {ReturnType<typeof import('../../shared/teraz-panel.js').dniPanela> | null | undefined} m
 */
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

/**
 * Zbalený riadok kostry: meno vľavo, hodnota vpravo (bez prvku hodnoty len meno).
 * @param {HTMLElement} n @param {HTMLElement | null} v @param {string} meno @param {string} [hodnota]
 */
function zbalene(n, v, meno, hodnota = '') {
    setText(n, meno);
    if (v) setText(v, hodnota);
}

/**
 * Detail spotrebiča: ikona, meno, kedy a odkiaľ, slová dlaždice ako veta (docs/navrhy/teraz-dlazdice-cisla.html, P1 -
 * dlaždica ukazuje len čísla), od-do (pri inom dni aj deň), jeho úsek na osi dňa, prečo práve vtedy a že naraz ide len
 * toľko, koľko strecha utiahne. Otvorený, kým je v stave a spotrebič je v pláne. Auto, kým appka nevie o nabíjaní
 * (dlaždica `bezDetailu`), má v ňom len meno a vetu.
 * @param {import('../state.js').AppState} state @param {Model | null} m @param {Dom} dom @param {Dlazdica[]} [dlazdice]
 */
function renderVecSheet(state, m, dom, dlazdice = []) {
    const dl = dlazdice.find((x) => x.id === state.tzVec) ?? null;
    const vPlane = vecVPlane(state, m);
    // Auto, kým appka nevie o nabíjaní: v detaile len meno a veta.
    const lenVeta = !vPlane && dl?.bezDetailu ? dl : null;
    const v =
        vPlane ?? (lenVeta && { id: lenVeta.id, name: lenVeta.meno, tone: lenVeta.tone, den: '', kedy: '', cas: '', why: '', slot: null });
    if (v && m?.os) renderVecObsah(state, { v, os: m.os, dl, lenVeta: !!lenVeta }, dom);
    const id = state.tzVec;
    dialog(dom.tzVecSheet, !!v, () => (shows(state, 'terazky') && id ? dom.tzCo.querySelector(`[data-vec="${id}"]`) : null));
    if (v) polohaKolies(dom);
}

/**
 * Obsah detailu spotrebiča `v` v kostre panelov (docs/navrhy/teraz-panely-zladenie.html, C): hlava s príkonom zásuvky,
 * čas a veta z dlaždice `dl`, os dňa s krivkou výroby, zápis, energia dnes a zbalené behy, nastavenie a prečo.
 * `lenVeta`: detail bez plánu (auto).
 * @param {import('../state.js').AppState} state
 * @param {{ v: Model['veci'][number], os: NonNullable<Model['os']>, dl: Dlazdica | null, lenVeta: boolean }} o @param {Dom} dom
 */
function renderVecObsah(state, { v, os, dl, lenVeta }, dom) {
    dom.tzVecSheet.dataset.tone = v.tone;
    setHtml(dom.tzVecIco, vecIcon(v.id));
    setText(dom.tzVecName, v.name);
    /** @type {import('../../shared/teraz.js').VecZapis | null} */
    const z = 'zapis' in v ? /** @type {any} */ (v.zapis) : null;
    // Príkon zo zásuvky na konci riadku pod nadpisom ako pri bojleri, aute a klíme.
    const kw = z?.stav === 'meria' ? TERAZ_BEZI.zasuvka.kw(z.w ?? 0) : '';
    setText(dom.tzVecKedy, [v.kedy, kw].filter(Boolean).join(' · '));
    const veta = dl ? vetaDlazdice(dl.odr, dl.potom) : '';
    show(dom.tzVecVeta, veta !== '');
    setText(dom.tzVecVeta, veta);
    // Čas iného dňa nikdy bez dňa - inak by sa čítal ako dnešný.
    show(dom.tzVecCas, !lenVeta);
    setHtml(dom.tzVecCas, `${v.den ? `<span class="vec-den">${escapeHtml(v.den)}</span>` : ''}${escapeHtml(v.cas)}`);
    renderVecDen(state, v, os, dom);
    renderZapis(v, dom);
    renderZasuvka(state, v, dom);
    setText(dom.tzVecWhy, v.why);
    show(dom.tzVecWhy, !!v.why);
    // Že naraz ide len toľko, koľko strecha utiahne, hovorí o Pláne dňa - auto v ňom nie je.
    if (lenVeta) show(dom.tzVecNote, false);
    zbalene(dom.tzVecPrecoN, null, PANEL_TEXTS.preco);
    show(dom.tzVecPrecoD, !!v.why || !dom.tzVecNote.classList.contains('hidden'));
}

/**
 * Krivka výroby so skalou v kW (docs/navrhy/teraz-grafy-skala.html, S2); bez výroby null.
 * @param {number[]} kw po štvrťhodinách
 */
function krivkaSoSkalou(kw) {
    const max = Math.max(0, ...kw);
    if (!(max > 0)) return null;
    const sk = skalaKw(max);
    return { d: krivkaVyroby(kw, sk.hore), skala: sk.ciary };
}

/**
 * Os dňa detailu spotrebiča (krivka výroby dneška - nameraná, potom predpoveď - nad pásom behov a plánu) a energia dnes.
 * Detail iného dňa (shared/tyzden.js) a auta behy ani energiu nemá.
 * @param {import('../state.js').AppState} state @param {Model['veci'][number]} v @param {NonNullable<Model['os']>} os @param {Dom} dom
 */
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

/**
 * Detail spotrebiča z plánu, ktorý je v stave (`tzVec`) - bojler riadený zásuvkou má vlastný panel. Inak null.
 * @param {import('../state.js').AppState} state @param {Model | null} m
 */
const vecVPlane = (state, m) =>
    state.tzVec && m && !(state.tzVec === 'bojler' && riadeny(state)) ? (m.veci.find((x) => x.id === state.tzVec) ?? null) : null;

/**
 * Zápis v detaile spotrebiča (docs/navrhy/teraz-bezi-spotrebic.html, docs/navrhy/spotrebic-cas-nastavenie.html, A + D):
 * čo dnes už dobehlo, „Už beží“ a po ňom - či keď spotrebič beží - nastavenie času s „Nastaviť“: kolieska zvyšku
 * programu (práčka, sušička), výber času zapnutia (umývačka), kedy skončí; pri bežiacom aj „Nebeží“. Spotrebič, ktorý sa
 * zapísať nedá, ani iný deň zápis nemá. Že naraz ide len toľko, koľko strecha utiahne, hovorí o pláne - nie o tom, čo už beží.
 * `?? []`: model zo starého shared/teraz.js z cache po nasadení tieto polia nemá.
 * @param {object} v detail spotrebiča - iný deň (shared/tyzden.js) pole `zapis` nemá
 * @param {Dom} dom
 */
function renderZapis(v, dom) {
    /** @type {import('../../shared/teraz.js').VecZapis | null} */
    const z = 'zapis' in v ? /** @type {any} */ (v.zapis) : null;
    renderHotove(z?.hotove ?? [], dom);
    // Spotrebič na zásuvke (docs/navrhy/pracka-zasuvka.html, U1): beh je z merania, zapísať ani nastaviť sa nedá.
    show(dom.tzVecZapis, !!z && z.stav !== 'meria');
    const bezi = z?.stav === 'bezi';
    const cas = z?.cas ?? null;
    // Že naraz ide len toľko, koľko strecha utiahne, hovorí o pláne - nie o tom, čo už beží (aj zo zásuvky).
    show(dom.tzVecNote, !bezi && /** @type {any} */ (v).tone !== 'bezi');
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

/**
 * Spotrebič, ktorý meria zásuvka (docs/navrhy/pracka-zasuvka.html, U1): zmeraný príkon a vypínač oznámenia o konci behu
 * pre tento telefón (web/zasuvka-oznam.js) a prečo sa nepodaril. `?? false`, `?? null`: starý web/state.js z cache po
 * nasadení tieto polia nemá.
 * @param {import('../state.js').AppState} state @param {object} v detail spotrebiča @param {Dom} dom
 */
function renderZasuvka(state, v, dom) {
    /** @type {import('../../shared/teraz.js').VecZapis | null} */
    const z = 'zapis' in v ? /** @type {any} */ (v.zapis) : null;
    const meria = z?.stav === 'meria';
    const Z = TERAZ_BEZI.zasuvka;
    // Nastavenie má len spotrebič na zásuvke: oznámenie o konci behu.
    show(dom.tzVecNastD, meria);
    zbalene(dom.tzVecNastN, dom.tzVecNastV, PANEL_TEXTS.nastavenie, state.zasuvkaOznam ? PANEL_TEXTS.zapnute : PANEL_TEXTS.vypnute);
    setText(dom.tzVecOznamT, Z.oznam);
    dom.tzVecOznam.setAttribute('aria-checked', String(state.zasuvkaOznam ?? false));
    const stav = state.zasuvkaOznamStav ?? null;
    dom.tzVecOznam.disabled = stav === 'uklada';
    const chyba = !meria ? '' : stav === 'zakazane' ? Z.zakazane : stav === 'chyba' ? Z.chyba : '';
    show(dom.tzVecOznamChyba, !!chyba);
    setText(dom.tzVecOznamChyba, chyba);
}

/**
 * Nastavenie času: „Zostáva“ s kolieskami (práčka, sušička) či „Zapnutá o“ s výberom času (umývačka) a kedy skončí.
 * @param {import('../../shared/teraz.js').NastavCas | null} cas @param {Dom} dom
 */
function renderCas(cas, dom) {
    setText(dom.tzVecTtl, cas?.zvysok ? TERAZ_BEZI.zostava : TERAZ_BEZI.zapnuta);
    setText(dom.tzVecKonci, cas?.konci ?? '');
    renderKolesa(cas?.zvysok ?? null, dom);
    renderOd(cas?.od ?? '', cas?.max ?? '', dom);
}

/** Čas zapnutia umývačky vo výbere času telefónu (prázdny = skrytý), najviac teraz (`max`). @param {string} od @param {string} max @param {Dom} dom */
function renderOd(od, max, dom) {
    show(dom.tzVecOd, !!od);
    dom.tzVecOd.max = max;
    if (od && dom.tzVecOd.value !== od) dom.tzVecOd.value = od;
}

/** Položky kolieska 0…`po` (minúty s nulou na začiatku). @param {number} po @param {boolean} nula */
const polozkyKolesa = (po, nula) =>
    Array.from({ length: po + 1 }, (_, i) => `<div aria-hidden="true">${nula ? String(i).padStart(2, '0') : i}</div>`).join('');

/**
 * Kolieska zvyšku programu práčky a sušičky: hodiny 0 až BEZI.maxZvysokMin, minúty 0–59. Sú to spinbuttony - hodnotu
 * hovoria aria-valuenow a aria-valuetext; kam sú otočené, nastaví polohaKolies, až keď je panel otvorený.
 * @param {{ h: number, m: number } | null} zv @param {Dom} dom
 */
function renderKolesa(zv, dom) {
    show(dom.tzVecKolesa, !!zv);
    if (!dom.tzVecKh.childElementCount) setHtml(dom.tzVecKh, polozkyKolesa(Math.floor(BEZI.maxZvysokMin / 60), false));
    if (!dom.tzVecKm.childElementCount) setHtml(dom.tzVecKm, polozkyKolesa(59, true));
    setText(dom.tzVecJh, TERAZ_BEZI.h);
    setText(dom.tzVecJm, TERAZ_BEZI.min);
    /** @type {Array<[HTMLElement, string, string, number]>} */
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

/**
 * Otočí kolieska na hodnotu zo stavu (aria-valuenow), keď na nej nestoja - po otvorení panelu, po klávesnici či ťuknutí
 * na položku a keď appka zvyšok obmedzí. Koliesko, ktoré človek práve točí (`data-toci`, web/teraz-interactions.js),
 * nechá - prekreslenie z iného dôvodu ho nesmie vrátiť. Volá sa, až keď je panel otvorený (skryté nemá rozmery).
 * @param {Dom} dom
 */
function polohaKolies(dom) {
    if (dom.tzVecKolesa.classList.contains('hidden')) return;
    for (const el of [dom.tzVecKh, dom.tzVecKm]) {
        const krok = el.firstElementChild instanceof HTMLElement ? el.firstElementChild.offsetHeight : 0;
        const ciel = Number(el.getAttribute('aria-valuenow')) * krok;
        if (krok && !el.dataset.toci && Math.abs(el.scrollTop - ciel) > 1) el.scrollTop = ciel;
    }
}

/**
 * Čo dnes už dobehlo: zbalené pod Behy s počtom, riadok na beh, čas vpravo.
 * @param {import('../../shared/teraz.js').VecZapis['hotove']} hotove @param {Dom} dom
 */
function renderHotove(hotove, dom) {
    show(dom.tzVecBehyD, hotove.length > 0);
    zbalene(dom.tzVecBehyN, dom.tzVecBehyPocet, PANEL_TEXTS.behy, PANEL_TEXTS.dnes(hotove.length));
    setHtml(dom.tzVecHotove, hotove.map((h) => `<li>${escapeHtml(h.text)}<span>${escapeHtml(h.cas)}</span></li>`).join(''));
}

/**
 * Ročná pripomienka cien (docs/navrhy/tarifa-odber-pripomienka.html, B1): bublina s textom pripomienky, ktorá prišla, len
 * na karte Teraz a nie popri bubline spotrebiča. `?? false`: starý web/state.js z cache pole nemá.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
function renderCenyBublina(state, dom) {
    const p = (state.cenyBublina ?? false) ? pripomienkaCien(state.tariff, localDateKey(state.now, state.site.timezone)) : null;
    const on = !!p && p.stupen > 0 && shows(state, 'terazky') && !state.vecBublina;
    show(dom.cenyBublina, on);
    if (on && p) setText(dom.cenyBublinaText, textBubliny(p));
}

/**
 * Bublina po „Nastaviť“ a „Nebeží“ (docs/navrhy/spotrebic-cas-nastavenie.html, P1): čo sa nastavilo a či príde oznámenie
 * o konci (`koniecOznam` toho spotrebiča), s „Vrátiť“. Len na karte Teraz.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
function renderVecBublina(state, dom) {
    // `?? null`: starý web/state.js z cache po nasadení pole vecBublina nemá.
    const b = shows(state, 'terazky') ? (state.vecBublina ?? null) : null;
    show(dom.vecBublina, !!b);
    if (!b) return;
    const oznam = state.koniecOznam?.id === b.id ? state.koniecOznam.stav : null;
    const nowMin = localMinutes(state.now, state.site.timezone);
    setText(dom.vecBublinaText, terazBublinaText(b.id, b.k === null ? null : { k: b.k }, nowMin, oznam));
    setText(dom.vecBublinaVrat, TERAZ_BEZI.vratit);
}

/**
 * Riadi bojler zásuvka? `?? null`: starý web/state.js z cache po nasadení pole bojler nemá.
 * @param {import('../state.js').AppState} state
 */
const riadeny = (state) => bojlerRiadeny(state.bojler ?? null, state.now);

/**
 * Spotrebiče, s ktorými appka radí: bojler, ktorý riadi zásuvka, nie - má vlastnú dlaždicu so stavom.
 * @param {import('../state.js').AppState} state
 */
const spotrebice = (state) => spotrebicePlanu(state.doma, state.bojler, state.now);

/**
 * Meranie elektromera pre smer toku - len čerstvé (nie staršie než 15 minút), inak null.
 * @param {import('../state.js').AppState} state
 */
function meranieToku(state) {
    const pv = state.pv;
    const at = pv?.measuredAt ? Date.parse(pv.measuredAt) : NaN;
    return pv && state.now.getTime() - at < 15 * 60 * 1000 ? { vyrobaKw: pv.realTimePowerKw, sietKw: pv.sietKw, meraneAt: at } : null;
}

/**
 * Scéna toku energie (docs/navrhy/teraz-tok-energie.html): len kresba, čísla sú v poli toku (renderTokPole). Výkon
 * panelov je číslo karty (meranie, inak predpoveď), sieť a dom len z čerstvého merania elektromera. Bez predpovede
 * scéna nie je (null). `data-tok` hovorí obsluhe ťuknutia, že je čo ukázať v paneli Elektrina teraz.
 * @param {import('../state.js').AppState} state @param {Model} m @param {Dom} dom
 */
function renderScena(state, m, dom) {
    const ok = m.kind === 'ok';
    show(dom.tzScenaObal, ok);
    show(dom.tzScena, ok);
    // Dom je tlačidlo okna Doma, keď Worker pozná žiarovku či teplomer v izbe (docs/navrhy/svetlo-shelly.html, U1;
    // docs/navrhy/teplomer-doma.html, P1). `?? null`: starý web/state.js z cache po nasadení tieto polia nemá
    // (CLAUDE.md, Nasadenie a cache).
    const sv = state.svetlo ?? null;
    renderDom(ok, sv, state.izba ?? null, dom);
    if (!ok) {
        show(dom.tzElektraren, false);
        return null;
    }
    const siet = meranieToku(state)?.sietKw;
    const s = scenaModel({ vyrobaKw: m.vykon, odhad: m.odhadVykonu, sietKw: typeof siet === 'number' ? siet : null });
    const noc = m.pocasie?.noc === true;
    // Okná vo farbe svietiaceho svetla (O1), inak ako doteraz.
    const farba = sv && svieti(sv) ? { rgb: farbaSvetla(sv), jas: sv.jas } : null;
    setHtml(dom.tzScenaKresba, scenaSvg(s, noc, oknaSvietia(noc, state.now, state.site.timezone), farba));
    renderObloha(state.vonku?.par === true, s, dom);
    return s;
}

/**
 * Kam vedie ťuknutie na scénu (docs/navrhy/teplomer-vonku.html): so spárovaným teplomerom vonku obloha na okno Vonku
 * a elektráreň s vedením na Elektrinu teraz, bez neho celá scéna na Elektrinu teraz.
 * @param {boolean} vonku @param {ReturnType<typeof scenaModel>} s @param {Dom} dom
 */
function renderObloha(vonku, s, dom) {
    show(dom.tzElektraren, vonku);
    dom.tzElektraren.setAttribute('aria-label', s.popis);
    dom.tzScena.setAttribute('aria-label', vonku ? VONKU_TEXTS.obloha : s.popis);
    dom.tzScena.toggleAttribute('data-vonku', vonku);
    dom.tzScena.toggleAttribute('data-tok', !!s.siet);
}

/**
 * Dom v scéne ako tlačidlo okna Doma: len keď je v ňom žiarovka či teplomer, meno pre čítačku podľa toho, čo v ňom je.
 * @param {boolean} ok @param {unknown} svetlo @param {unknown} izba @param {Dom} dom
 */
function renderDom(ok, svetlo, izba, dom) {
    show(dom.tzDom, ok && (!!svetlo || !!izba));
    dom.tzDom.setAttribute('aria-label', izba ? (svetlo ? IZBA_TEXTS.dom : IZBA_TEXTS.domBezSvetla) : SVETLO_TEXTS.dom);
}

/**
 * Pole toku energie pod pásom dní (docs/navrhy/teraz-pole-noc-bezi.html, 1A): dnes slnko → dom → sieť teraz v kW, iný deň
 * to isté za celý deň v kWh so stojacími šípkami (docs/navrhy/teraz-pole-ine-dni.html, B). V každom dni je rovnako
 * vysoké, takže dlaždice stoja na tej istej výške. Ťuknutie otvorí panel Elektrina teraz, keď je čo ukázať (dnes
 * a meranie elektromera hovorí, kam tečie sieť), inak je tlačidlo vypnuté.
 * @param {ReturnType<typeof scenaModel> | null} s @param {Model['co']} co @param {Dom} dom
 */
function renderTokPole(s, co, dom) {
    const ukaz = !!s && !!co;
    show(dom.tzTok, ukaz);
    if (!s || !co) return;
    setHtml(dom.tzTok, co.den ? tokPoleHtml(co.den, { jednotka: 'kWh', stoji: true }) : tokPoleHtml(s));
    dom.tzTok.toggleAttribute('data-den', !!co.den);
    dom.tzTok.disabled = !!co.den || !s.siet;
}

/**
 * Panel Elektrina teraz (T3, otvorí ho ťuknutie na scénu alebo na pole toku): panely → dom → stĺp, po vedeniach tečú bodky (rýchlosť podľa kW, pri odbere
 * od stĺpu k domu). Otvorený, kým je v stave tzChip 'tok' a meranie je čerstvé.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
function renderTokSheet(state, dom) {
    const m = state.tzChip === 'tok' ? meranieToku(state) : null;
    const d = m ? tokDetail(m, state.now, state.site.timezone) : null;
    if (d) {
        setHtml(dom.tzTokIco, tokIcon('dom'));
        setText(dom.tzTokTtl, d.nadpis);
        setText(dom.tzTokPod, d.pod);
        const x = [34, 140, 246];
        /** @param {number} a @param {number} b @param {number | null} krok @param {string} tone @param {boolean} spat */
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

/**
 * Dlaždica bojlera, ktorý riadi zásuvka (docs/navrhy/bojler-prebytky.html, variant A): stav namiesto rady.
 * Ťuknutie otvorí panel Bojler dnes (ten istý krok ako detail spotrebiča). Inak null.
 * @param {import('../state.js').AppState} state @param {Model['co']} co @param {Model['bojler']} plan @returns {Dlazdica | null}
 */
function bojlerTeraz(state, co, plan) {
    // Len pri dnešku - iný deň v hrebeni ukazuje plán, nie čo sa deje teraz.
    if (!co || co.den || !riadeny(state) || !state.bojler) return null;
    const b = state.bojler;
    return {
        id: 'bojler',
        ...bojlerDlazdica(b, state.now, state.site.timezone, plan),
        draha: bojlerDrahaDnes(b, state.now, state.site.timezone, state.tariff),
    };
}

/**
 * Upozornenie v paneli Bojler, že teplomer neposiela teplotu (docs/navrhy/bojler-teplomer-varovanie.html, V1).
 * @param {{ nadpis: string, text: string, tlacidlo: string } | null} v @param {Dom} dom
 */
function renderVarovanie(v, dom) {
    show(dom.tzBojlerVar, !!v);
    setText(dom.tzBojlerVarN, v?.nadpis ?? '');
    setText(dom.tzBojlerVarT, v?.text ?? '');
    setText(dom.tzBojlerVarBtn, v?.tlacidlo ?? '');
}

/**
 * Panel Bojler (docs/navrhy/bojler-panel.html, A; kostra docs/navrhy/teraz-panely-zladenie.html, C): stav s príkonom,
 * teplota vody a pod ňou plán, teplota a pás behov na jednej osi, energia podľa zdroja so súčtom, zbalené behy a čo
 * riadi bojler s oznámeniami. Otvorený, kým je v stave tzVec 'bojler' a bojler riadi zásuvka.
 * @param {import('../state.js').AppState} state @param {Dom} dom @param {Model['bojler']} plan
 */
function renderBojlerSheet(state, dom, plan) {
    const b = state.tzVec === 'bojler' && riadeny(state) ? state.bojler : null;
    if (b) {
        const d = bojlerDetail(b, state.now, state.site.timezone, plan, state.tariff);
        setHtml(dom.tzBojlerIco, vecIcon('bojler'));
        setText(dom.tzBojlerTtl, d.nadpis);
        setText(dom.tzBojlerPod, d.pod);
        // Nestihnutý termín (docs/navrhy/bojler-termin.html): riadok stavu koralovou farbou ako čiara termínu.
        dom.tzBojlerPod.toggleAttribute('data-nestihla', !!d.termin?.nestihla);
        // `?? null`: starý shared/ z cache po nasadení upozornenie nemá.
        renderVarovanie(d.varovanie ?? null, dom);
        renderVelke(dom.tzBojlerVelkeB, dom.tzBojlerVelke, dom.tzBojlerVeta, d.velke, d.veta);
        renderVoda(d.voda, dom.tzBojlerVoda, d.termin);
        renderBojlerPas(d.pas, dom.tzBojlerPas, d.termin, d.odbery ?? null);
        renderBojlerEnergia(d, dom);
        renderDni(dom.tzBojlerDniD, dom.tzBojlerDniN, dom.tzBojlerDni, d.dni);
        renderBojlerRezim(state, d.rezim, dom);
        renderBojlerOznam(state, dom, d.oznam ?? null);
        // `?? null`: starý shared/ z cache po nasadení históriu nemá.
        renderBojlerDennik(d.dennik ?? null, dom);
        const riadi = TERAZ_BOJLER_TEXTS.rezim.riadi(d.rezim.rucne);
        zbalene(dom.tzBojlerNastN, dom.tzBojlerNastV, PANEL_TEXTS.nastavenie, d.termin ? `${riadi} · do ${d.termin.cas}` : riadi);
    }
    dialog(dom.tzBojlerSheet, !!b, () => (shows(state, 'terazky') ? dom.tzCo.querySelector('[data-vec="bojler"]') : null));
}

/**
 * Denník dňa v zbalenej časti Prečo práve vtedy (docs/navrhy/bojler-hlasky.html, U3 + R1 + F2): nad čiarou „teraz“ čo príde,
 * pod ňou všetky dnešné zmeny - čas, bodka zdroja (farba ako úsek pásu), čo sa stalo a prečo. Bez riadkov celá časť preč.
 * Či je rozbalená, drží `<details>` sám (predvolene zbalená).
 * @param {ReturnType<typeof bojlerDetail>['dennik']} d @param {Dom} dom
 */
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

/**
 * Pás behov pod krivkou teploty: nad ním naučené odbery (ohrev M2, docs/navrhy/bojler-m2.html - svetlé skoro každý deň,
 * tmavšie občas), úseky podľa zdroja, čiarka teraz (cez krivku aj pás, css/teraz.css), čiara termínu nahriatia s časom
 * (docs/navrhy/bojler-termin.html), os hodín a pod ňou legenda odberov.
 * @param {ReturnType<typeof bojlerDetail>['pas']} pas @param {HTMLElement} el @param {ReturnType<typeof bojlerDetail>['termin']} termin
 * @param {ReturnType<typeof bojlerDetail>['odbery']} odbery
 */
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

/** Pásik s častiami podľa zdroja, šírka podľa Wh. @param {Array<{ tone: string, wh: number }>} casti */
const stoh = (casti) =>
    `<span class="bj-stoh" aria-hidden="true">${casti
        .filter((c) => c.wh > 0)
        .map((c) => `<i data-tone="${c.tone}" style="flex-grow:${Math.round(c.wh)}"></i>`)
        .join('')}</span>`;

/**
 * Veľké číslo panela a veta pod ním; bez oboch celý blok preč.
 * @param {HTMLElement} blok @param {HTMLElement} cislo @param {HTMLElement} vetaEl @param {string} velke @param {string} veta
 */
function renderVelke(blok, cislo, vetaEl, velke, veta) {
    show(blok, !!velke || !!veta);
    show(cislo, !!velke);
    setText(cislo, velke);
    show(vetaEl, !!veta);
    setText(vetaEl, veta);
}

/**
 * Energia dňa (súčet, pásik a čísla podľa zdroja), koľkokrát a ako dlho hrial a behy zbalené pod nadpisom s počtom.
 * Či sú behy rozbalené, drží prvok `<details>` sám - render na to nesiaha.
 * @param {ReturnType<typeof bojlerDetail>} d @param {Dom} dom
 */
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

/**
 * Čo riadi bojler: Shelly či Ray-mon, popis zvoleného, po uložení na chvíľu „Uložené“, pri chybe hláška.
 * @param {import('../state.js').AppState} state @param {ReturnType<typeof bojlerDetail>['rezim']} rezim @param {Dom} dom
 */
function renderBojlerRezim(state, rezim, dom) {
    const R = TERAZ_BOJLER_TEXTS.rezim;
    setText(dom.tzBojlerRezimN, R.nazov);
    // Biela plocha pod zvoleným tlačidlom prejde na druhú stranu (css/teraz.css, .bj-rezim::before).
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

/**
 * Krivka teploty vody dnes (docs/navrhy/bojler-teplota.html, P1): čiara a plocha v SVG natiahnutom na šírku panela,
 * skala, čiara cieľa (hranica) a najnižšej teploty (docs/navrhy/bojler-najnizsia.html) s popiskom nad či pod ňou, bod
 * teraz a teplota nad čiarkou teraz (docs/navrhy/teraz-grafy-skala.html, S2 + Kolo 3) - popisky v HTML, aby sa písmo
 * nenaťahovalo so SVG. Os hodín je pod pásom behov. Pri čase termínu nahriatia (jeho čas je v tom istom riadku nad
 * grafom) sa teplota zarovná od neho preč.
 * @param {ReturnType<typeof bojlerDetail>['voda']} v @param {HTMLElement} el @param {ReturnType<typeof bojlerDetail>['termin']} termin
 */
function renderVoda(v, el, termin) {
    show(el, !!v);
    if (!v) return;
    el.setAttribute('aria-label', v.popis);
    const pct = (/** @type {number} */ y) => Math.round((y / v.h) * 10000) / 100;
    const x = Math.round((v.bod.x / v.w) * 10000) / 100;
    // `??`: starý shared/ z cache po nasadení kraj nemá.
    const blizkoTerminu = termin && Math.abs(termin.at - x) < 14 ? (termin.at > x ? 'r' : 'l') : null;
    const kraj = v.bod.kraj ?? blizkoTerminu;
    const ciara = (/** @type {{ y: number, text: string, pod?: boolean } | null} */ c, /** @type {string} */ trieda) =>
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

/**
 * Vypínače oznámení bojlera - zapnutie a vypnutie (docs/navrhy/spotrebic-koniec-opakovanie.html) a voda nepripravená
 * v termíne či na odber (docs/navrhy/bojler-termin.html, P1; docs/navrhy/bojler-m2.html; bez neho skrytý) - a prečo sa
 * zmena nepodarila. `?? false`, `?? null`: starý web/state.js z cache po nasadení tieto polia nemá.
 * @param {import('../state.js').AppState} state @param {Dom} dom @param {string | null} oznam text vypínača
 */
function renderBojlerOznam(state, dom, oznam) {
    const O = TERAZ_BOJLER_TEXTS.oznam;
    const t = state.bojlerTerminOznamStav ?? null;
    const termin = oznam;
    show(dom.tzBojlerTerminOznam, !!termin);
    setText(dom.tzBojlerTerminOznamT, oznam ?? '');
    dom.tzBojlerTerminOznam.setAttribute('aria-checked', String(state.bojlerTerminOznam ?? false));
    dom.tzBojlerTerminOznam.disabled = t === 'uklada';
    const chybaT = t === 'zakazane' ? O.zakazane : t === 'chyba' ? O.chyba : '';
    show(dom.tzBojlerTerminOznamChyba, !!termin && !!chybaT);
    setText(dom.tzBojlerTerminOznamChyba, chybaT);
    renderOznamZmien(state, dom);
}

/** Vypínač oznámení o zapnutí a vypnutí bojlera. @param {import('../state.js').AppState} state @param {Dom} dom */
function renderOznamZmien(state, dom) {
    const O = TERAZ_BOJLER_TEXTS.oznam;
    const stav = state.bojlerOznamStav ?? null;
    setText(dom.tzBojlerOznamT, O.nazov);
    dom.tzBojlerOznam.setAttribute('aria-checked', String(state.bojlerOznam ?? false));
    dom.tzBojlerOznam.disabled = stav === 'uklada';
    const chyba = stav === 'zakazane' ? O.zakazane : stav === 'chyba' ? O.chyba : '';
    show(dom.tzBojlerOznamChyba, !!chyba);
    setText(dom.tzBojlerOznamChyba, chyba);
}

/** @param {import('../state.js').AppState} state @param {Dom} dom */
export function renderTeraz(state, dom) {
    const T = voiceTexts(state.voice).TERAZ_TEXTS;
    renderStav(state, dom);
    renderVecBublina(state, dom);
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
        // `?? 0`: starý web/state.js z cache po nasadení pole tzDen nemá (CLAUDE.md, Nasadenie a cache).
        { online: state.online, voice: state.voice, devices: spotrebice(state), den: state.tzDen ?? 0 },
    );
    renderPocasie(state, m, dom);
    const s = renderScena(state, m, dom);
    // Svitanie (index.html): krivka dňa beží, kým appka čaká na prvú predpoveď.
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
    setText(dom.tzAskText, T.askText);
    setText(dom.tzAskBtn, T.askBtn);
    renderHreben(m.co ? m.hreben : null, dom);
    // Starý web/state.js z cache po nasadení `tzOziv` nemá - undefined je ako null (CLAUDE.md, Nasadenie a cache).
    const vpravo = [klimaTeraz(state), zasuvkyTeraz(state)].filter((d) => d !== null);
    const dlazdice = renderCo(m.co, dom, bojlerTeraz(state, m.co, m.bojler), state.tzOziv, vpravo);
    renderTokPole(s, m.co, dom);
    renderVecSheet(state, m, dom, dlazdice);
    renderBojlerSheet(state, dom, m.bojler);
    renderAutoSheet(state, dom);
    renderKlimaSheet(state, dom);
    renderZasuvkySheet(state, dom);
    renderTokSheet(state, dom);
    renderSvetloSheet(state, dom);
    renderVonkuSheet(state, dom);
}

/**
 * Okno Doma (docs/navrhy/teplomer-doma.html, P1; docs/navrhy/svetlo-shelly.html, U1): otvorené, kým je v stave tzChip
 * 'svetlo' a Worker pozná teplomer v izbe či žiarovku. S teplomerom je nadpis Doma, pod ním teplota, vlhkosť a mapa
 * pohodlia (O3) a svetlo pod čiarou s farbou zbalenou v „Farba a biela“. Bez teplomera je to panel Svetlo ako predtým.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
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
            setText(dom.tzSvetloPod, stavSvetla(s));
        }
        // S teplomerom má svetlo vlastnú hlavičku a farba je zbalená (P1); pri otvorení okna sa zbalí, potom ju drží človek.
        show(dom.tzSvetloHl, !!izba);
        setText(dom.tzSvetloHlN, T.nazov);
        setText(dom.tzSvetloHlPod, stavSvetla(s));
        setText(dom.tzSvetloViacN, IZBA_TEXTS.farba);
        dom.tzSvetloViac.toggleAttribute('data-zbalit', !!izba);
        if (!izba) dom.tzSvetloViac.open = true;
        else if (otvara) dom.tzSvetloViac.open = false;
        renderSvetloOvladanie(state, s, dom);
    }
    dialog(dom.tzSvetloSheet, !!s || !!izba, () => (shows(state, 'terazky') ? dom.tzDom : null));
}

/**
 * Ovládanie svetla: Farba / Biela, kruh farieb alebo teplota bielej a jas. Kým svetlo nesvieti, je vypnuté - zapína ho
 * vypínač a appka Shelly.
 * @param {import('../state.js').AppState} state @param {import('../../shared/svetlo.js').SvetloStav} s @param {Dom} dom
 */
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
    // Bežec: odtieň je uhol od vrchu v smere hodín, sýtosť vzdialenosť od stredu (ako kruh v css/teraz.css).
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
    const msg = !zap ? T.ked[v] : state.svetloChyba ? T.neulozene[v] : '';
    show(dom.tzSvetloMsg, !!msg);
    setText(dom.tzSvetloMsg, msg);
}

/**
 * Hlavička okna Doma a teplomer v ňom, keď je; bez neho hlavičku kreslí svetlo.
 * @param {import('../state.js').AppState} state @param {import('../../shared/izba.js').IzbaStav | null} izba @param {Dom} dom
 */
function renderDomaHlava(state, izba, dom) {
    dom.tzSvetloSheet.toggleAttribute('data-doma', !!izba);
    show(dom.tzIzba, !!izba);
    dom.tzSvetloPod.removeAttribute('data-upozorni');
    if (!izba) return;
    const o = izbaPanel(izba, state.izbaPohodlie ?? pohodlieZ(null), state.now, state.site.timezone);
    setHtml(dom.tzSvetloIco, vecIcon('izba'));
    setText(dom.tzSvetloTtl, o.nadpis);
    setText(dom.tzSvetloPod, o.pod);
    dom.tzSvetloPod.toggleAttribute('data-upozorni', o.upozorni);
    renderIzba(o, dom);
}

/** Šírka a výška kresby mapy pohodlia, okraj pre popisky osí vľavo a dole (px vo viewBoxe). */
const MAPA = { w: 320, h: 190, vlavo: 30, dole: 18 };

/**
 * Teplomer v izbe v okne Doma (O3): veľké čísla s dnešným rozsahom a slovom pohodlia, mapa pohodlia (vlhkosť × teplota,
 * zelené pole hraníc z Nastavenia, stopa dneška a bod merania) a podrobnosti.
 * @param {ReturnType<typeof izbaPanel>} o @param {Dom} dom
 */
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
    const x = (/** @type {number} */ p) => Math.round((MAPA.vlavo + (p / 100) * pw) * 10) / 10;
    const y = (/** @type {number} */ p) => Math.round((p / 100) * ph * 10) / 10;
    const osX = m.osX
        .map((v, i) => {
            const kotva = i === 0 ? 'start' : i === m.osX.length - 1 ? 'end' : 'middle';
            return `<text x="${x(v.x)}" y="${MAPA.h - 3}" text-anchor="${kotva}">${escapeHtml(v.text)}</text>`;
        })
        .join('');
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

/**
 * Panel Auto (docs/navrhy/auto-shelly-3em.html, P2): otvorený, kým je v stave tzVec 'auto' a appka vie o nabíjaní od Workera.
 * Výroba na osi je plán dneška (nameraná krivka, potom predpoveď), slnko dňa to, čo ukazuje dlaždica (autoDen).
 * `?? null`, `?? {...}`: starý web/state.js z cache po nasadení tieto polia nemá.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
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
        });
        dom.tzAutoSheet.toggleAttribute('data-nabija', d.nabija);
        setHtml(dom.tzAutoIco, vecIcon('auto'));
        setText(dom.tzAutoTtl, d.nadpis);
        setText(dom.tzAutoPod, d.pod);
        // Posledný beh je veľké číslo panela (km a pod nimi kWh, kedy a podiel slnka).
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

/**
 * Dlaždica klimatizácie (docs/navrhy/klima-daikin.html, B): kým sa skript na Shelly ozval za posledných KLIMA.ukazHod hodín.
 * `?? null`: starý web/state.js z cache po nasadení pole klima nemá.
 * @param {import('../state.js').AppState} state @returns {Dlazdica | null}
 */
function klimaTeraz(state) {
    const k = state.klima ?? null;
    if (!k || !klimaUkaz(k, state.now.getTime())) return null;
    return { id: 'klima', ...klimaDlazdica(k, state.now, state.site.timezone, state.tariff, state.vonku) };
}

/**
 * Dlaždica Zásuvky (docs/navrhy/spotrebice-vlastne.html, variant 2): keď sú Zásuvky v Čo máš doma (či sa niektorá ozýva)
 * a aspoň jedna sa kedy ozvala. `?? null`: starý web/state.js z cache po nasadení pole vlastne nemá.
 * @param {import('../state.js').AppState} state @returns {Dlazdica | null}
 */
function zasuvkyTeraz(state) {
    const s = { ...state, vlastne: state.vlastne ?? null };
    if (!state.doma.includes('zasuvky') && !zasuvkyMeraju(s)) return null;
    const d = zasuvkyDlazdica(s.vlastne, state.now, state.site.timezone, state.tariff);
    return d ? { id: 'zasuvky', ...d } : null;
}

/**
 * Panel Zásuvky a panel jednej zásuvky (tzVec 'zasuvky' či 'zv:<kľúč>'): hlava, veľké číslo s vetou, krivka príkonu
 * dňa s čiarkou teraz, zoznam (len pri všetkých), energia dnes a zbalených 14 dní.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
function renderZasuvkySheet(state, dom) {
    const k = klucOkna(state.tzVec);
    const tz = state.site.timezone;
    const args = /** @type {const} */ ([state.now, tz, state.tariff]);
    const p =
        state.tzVec === 'zasuvky'
            ? zasuvkyPanel(state.vlastne ?? null, ...args)
            : k
              ? zasuvkaPanel(state.vlastne ?? null, k, ...args)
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
            // Reťazec: starý shared/ z cache po nasadení dáva len krivku.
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

/**
 * Panel Klíma (docs/navrhy/klima-daikin.html; kostra docs/navrhy/teraz-panely-zladenie.html, C): teplota doma a vonku,
 * graf dňa, energia so súčtom a zbalené 14 dní, rok a podrobnosti. Otvorený, kým je v stave tzVec 'klima' a appka má
 * stav klimatizácie.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
function renderKlimaSheet(state, dom) {
    const k = state.tzVec === 'klima' && klimaUkaz(state.klima ?? null, state.now.getTime()) ? state.klima : null;
    if (k) {
        const d = klimaDetail(k, state.now, state.site.timezone, state.tariff, state.vonku);
        setHtml(dom.tzKlimaIco, vecIcon('klima'));
        setText(dom.tzKlimaTtl, d.nadpis);
        setText(dom.tzKlimaPod, d.pod);
        renderVelke(dom.tzKlimaVelkeB, dom.tzKlimaVelke, dom.tzKlimaVeta, d.velke, d.veta);
        renderKlimaGraf(d.graf, dom.tzKlimaGraf);
        setHtml(dom.tzKlimaEnergia, energiaHtml(d.energia, d.spolu, d.beh));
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

/**
 * Graf dňa v paneli Klíma: krivky teplôt v SVG natiahnutom na šírku, čiara nastavenej teploty a popisky v HTML (písmo sa
 * nenaťahuje), pod nimi stĺpce kWh za hodinu, čiarka teraz a os hodín. Popisky pri teraz idú vľavo od čiarky, keď je
 * teraz v pravej tretine dňa.
 * @param {ReturnType<typeof klimaDetail>['graf']} g @param {HTMLElement} el
 */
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

/** 14 dní stĺpcami so skratkami dní a dňom s najväčšou spotrebou. @param {ReturnType<typeof klimaDetail>['dni']} d @param {HTMLElement} el */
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

/** Tento rok a minulý po mesiacoch, súčty a veta o tomto mesiaci. @param {ReturnType<typeof klimaDetail>['rok']} r @param {HTMLElement} el */
function renderKlimaRok(r, el) {
    show(el, !!r);
    if (!r) return;
    /** @param {{ k: number, c: number }} s @param {boolean} minuly */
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

/**
 * Os dňa v paneli Auto: plocha výroby a nad ňou čiara príkonu auta (P2, SVG natiahnuté na šírku), pod nimi pás behov
 * podľa zdroja, čiarka teraz a hodiny. `?? null`: model zo starého shared/ z cache po nasadení čiaru nemá.
 * @param {ReturnType<typeof autoDetail>['os']} os @param {HTMLElement} el
 */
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

/**
 * Vypínače oznámení o začiatku a konci nabíjania a prečo sa nepodarili.
 * @param {import('../state.js').AppState} state @param {Dom} dom
 */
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
    const chyba = stav === 'zakazane' ? T.zakazane : stav === 'chyba' ? T.chyba : '';
    show(dom.tzAutoOznamChyba, !!chyba);
    setText(dom.tzAutoOznamChyba, chyba);
}

/**
 * Počasie v pozadí karty (docs/navrhy/teraz-pocasie-2.html), vždy teraz. Bez dát o počasí nie je, s vypnutou
 * živou oblohou (Nastavenie › Vzhľad) tiež - kto ju vypol, chcel pokoj. V prehľade so stĺpcami
 * nie je: vrstva siaha cez celú šírku obrazovky, nie len cez stĺpec Teraz.
 * @param {import('../state.js').AppState} state @param {Model} m @param {Dom} dom
 */
function renderPocasie(state, m, dom) {
    const p = state.liveSky && !dashboard(state) ? m.pocasie : null;
    show(dom.wx, !!p);
    // Slnko stojí v rohu; na karte Dnes ho posúva čas jej posuvníka (render/mozem.js).
    dom.wx.removeAttribute('data-dnes');
    if (p) kresliPocasie(dom.wx, p);
}

/**
 * Kresba počasia do nosiča `el` (pozadie karty, panel s grafom dňa): vrstvy, stav, sila dažďa, noc, skutočné
 * hviezdy a Mesiac. @param {HTMLElement} el @param {import('../../shared/pocasie.js').Pocasie} p
 */
export function kresliPocasie(el, p) {
    setHtml(el, pocasieHtml());
    el.dataset.wx = pocasieStav(p);
    // Sila dažďa (docs/navrhy/dazd-sily.html); staršie jadro z cache ju nepošle - kresba ukáže bežný dážď.
    if (p.dazd) el.dataset.dazd = p.dazd;
    else delete el.dataset.dazd;
    el.toggleAttribute('data-noc', p.noc);
    // Skutočné hviezdy do vlastných vrstiev, mimo HTML počasia - ich posun nereštartuje oblaky.
    // Bez nich (cez deň, alebo staršie jadro z cache po nasadení) ostanú hviezdy z CSS.
    const ma = Array.isArray(p.hviezdy);
    el.toggleAttribute('data-hviezdy', ma);
    // Staršie jadro z cache pole pohľadu nepošle - jeho hviezdy sú v poli karty Teraz.
    const pole = p.pole ?? HVIEZDY;
    const [a, b] = ma ? hviezdySvg(/** @type {import('../../shared/hviezdy.js').Hviezda[]} */ (p.hviezdy), pole) : ['', ''];
    const vrstvy = el.querySelectorAll('.wx-stars, .wx-stars2');
    setHtml(vrstvy[0], a);
    setHtml(vrstvy[1], b);
    // Mesiac len vtedy, keď naozaj stojí v poli pohľadu; rovnako mimo HTML počasia.
    const [svetlo, mesiac] = p.mesiac ? mesiacSvg(p.mesiac, pole) : ['', ''];
    const luna = el.querySelectorAll('.wx-moonglow, .wx-moon');
    setHtml(luna[0], svetlo);
    setHtml(luna[1], mesiac);
    el.toggleAttribute('data-mesiac-stlmeny', p.mesiac?.stlmeny === true);
}
