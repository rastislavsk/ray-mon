// Karta Nastavenie: prehľad z jedného modelu (shared/nastavenie.js) -
// výzva dokončiť, hlásenie o prístupe, karta strechy s kompasom plôch a sekcie Elektráreň, Čo máš
// doma, Oznámenia, Vzhľad a Appka -, alebo otvorený sprievodca, a ponuka prevziať nastavenie
// z odkazu. Sprievodcu kreslí render/sprievodca.js. Okná sekcie Appka: Zdieľať appku (QR kód
// z knižnice na CDN, odkaz, WhatsApp) a potvrdenie Vymazať údaje.

import { APP_URL, ZASUVKY } from '../../shared/config.js';
import { shareUrl } from '../../shared/settings.js';
import { savedSettings } from '../../shared/setup-flow.js';
import { escapeHtml } from '../../shared/format.js';
import { nastavenieModel } from '../../shared/nastavenie.js';
import { STRECHA_GRAF, UCENIE_GRAF } from '../../shared/nastavenie-ucenie.js';
import { IMPORT_OFFER, importOfferText, LINK_ERRORS } from '../../shared/setup-texts.js';
import { qrPainter } from '../qr.js';
import { plantGrid, renderWizard } from './sprievodca.js';
import { setHtml, setText, show } from './write.js';

/** @typedef {import('../state.js').AppState} AppState */
/** @typedef {import('../dom.js').Dom} Dom */
/** @typedef {ReturnType<typeof nastavenieModel>} Model */

/**
 * Riadky sekcie Elektráreň: každý je tlačidlo, ktoré otvorí svoj krok sprievodcu. Pod hodnotou
 * stav merania, ceny tarify a značka odhadu z „Neviem“.
 * @param {Model['elektraren']} e
 */
const rowsHtml = (e) =>
    e.rows
        .map((r) => {
            const go = r.start ? 'data-setup-go="start"' : `data-setup-edit="${r.edit}"`;
            // Farbí sa len stav merania, značka pred ním ostáva tlmená.
            const status = r.status && `<span data-tone="${r.status.tone}">${escapeHtml(r.status.text)}</span>`;
            const value = [escapeHtml(r.value), status, escapeHtml(r.extra)].filter(Boolean).join(' · ');
            return (
                `<button type="button" class="it" ${go}><span><b>${escapeHtml(r.label)}</b>` +
                `<small>${value}</small>${r.guess ? `<small class="est">${escapeHtml(e.guessMark)}</small>` : ''}</span>` +
                `<span aria-hidden="true">›</span></button>`
            );
        })
        .join('');

/** Voľba ako riadok s nadpisom a podtextom. @param {string} attr @param {{ label: string, small: string }} a */
const actionHtml = (attr, a) =>
    `<button type="button" class="it" ${attr}><span><b>${escapeHtml(a.label)}</b><small>${escapeHtml(a.small)}</small></span><span aria-hidden="true">›</span></button>`;

/**
 * Hlásenie o prístupe k meraniu: dôvod, „Pripojiť znova“ (či „Obnoviť prístup“) a pri odmietnutom
 * prístupe aj „Skúsiť znova“. Tlačidlá obsluhuje web/setup-wiring.js.
 * @param {NonNullable<Model['pristup']>} p
 */
function pristupHtml(p) {
    const skus = p.druh === 'neplati' ? '<button type="button" class="pbtn ghost" data-pristup-skus>Skúsiť znova</button>' : '';
    return (
        `<b class="big">${escapeHtml(p.nadpis)}</b><p>${escapeHtml(p.text)}</p>` +
        (p.skus ? `<p class="wz-msg err">${escapeHtml(p.skus)}</p>` : '') +
        `<div class="btns"><button type="button" class="pbtn" data-setup-znova>${escapeHtml(p.tlacidlo)}</button>${skus}</div>`
    );
}

/** Tlačidlá volieb (minis). @param {Array<{ attr: string, label: string, on: boolean }>} items @param {string} [off] */
const minisHtml = (items, off = '') =>
    items.map((x) => `<button type="button" class="mini" ${x.attr} aria-pressed="${x.on}"${off}>${escapeHtml(x.label)}</button>`).join('');

/** Výzva, hlásenie o prístupe, karta strechy a sekcia Elektráreň. @param {AppState} state @param {Model} m @param {Dom} dom */
function renderHome(state, m, dom) {
    setText(dom.nsTitle, m.title);
    show(dom.nsCta, !!m.cta);
    if (m.cta) {
        setText(dom.nsCtaTitle, m.cta.title);
        setHtml(dom.nsCtaSteps, m.cta.steps.map((on) => `<i${on ? ' class="on"' : ''}></i>`).join(''));
        dom.nsCtaSteps.setAttribute('aria-label', m.cta.stepsLabel);
        setText(dom.nsCtaText, m.cta.text);
        setText(dom.nsCtaBtn, m.cta.button);
        setText(dom.nsCtaLink, m.cta.link);
    }
    show(dom.nsPristup, !!m.pristup);
    if (m.pristup) {
        dom.nsPristup.dataset.druh = m.pristup.druh;
        setHtml(dom.nsPristup, pristupHtml(m.pristup));
    }
    show(dom.nsHero, !!m.hero);
    if (m.hero) setHtml(dom.nsHero, plantGrid(`<p class="kwp"><b>${m.hero.kwp}</b> kWp</p>`, state.plant.strings, m.hero));
    show(dom.nsNote, !!m.note);
    setText(dom.nsNote, m.note);
    const e = m.elektraren;
    setText(dom.nsRowsTitle, e.title);
    setText(dom.nsRowsHint, e.hint);
    dom.nsRowsHint.classList.toggle('err', e.hintErr);
    dom.nsRowsHint.classList.toggle('stale', e.hintStale);
    setHtml(dom.nsRows, rowsHtml(e));
    setHtml(dom.nsWarn, e.warnings.map((w) => `<p class="wz-msg">${escapeHtml(w)}</p>`).join(''));
    setHtml(
        dom.nsActions,
        (e.odkaz ? actionHtml('data-setup-go="odkaz"', e.odkaz) : '') +
            (e.sprievodca ? actionHtml('data-setup-restart', e.sprievodca) : ''),
    );
}

/**
 * Riadky Čo máš doma (docs/navrhy/nastavenie-doma-cisto.html, R2): vec s prepínačom. Zapnutá vec s pripojeniami má
 * vľavo meno so šípkou, ktoré otvorí okno veci, a vpravo samostatný prepínač; pod menom je riadok, len keď je čo povedať.
 * Vec bez okna je celá prepínač. Zamknutá vec (L5b) má prepínač vypnutý pre ťuknutie.
 * @param {Model['doma']['veci']} veci
 */
const domaHtml = (veci) =>
    veci
        .map((v) => {
            const pod = v.suhrn ? `<small><span data-tone="${v.suhrn.tone}">${escapeHtml(v.suhrn.text)}</span></small>` : '';
            const prepinac = (/** @type {string} */ trieda, /** @type {string} */ obsah) =>
                `<button type="button" class="${trieda}" role="switch" data-device="${v.id}" aria-checked="${v.on}"${v.zamknute ? ' disabled' : ''}>` +
                `${obsah}<i class="tg" aria-hidden="true"></i></button>`;
            if (!v.okno) return prepinac('it', `<span><b>${escapeHtml(v.name)}</b>${pod}</span>`);
            return (
                `<div class="it ns-vec"><button type="button" class="ns-vec-l" data-ns-okno="${v.okno}" aria-haspopup="dialog">` +
                `<b>${escapeHtml(v.name)}<span class="ns-sip" aria-hidden="true">›</span></b>${pod}</button>` +
                prepinac('ns-vec-tg', `<span class="sr">${escapeHtml(v.name)}</span>`) +
                '</div>'
            );
        })
        .join('');

/** Čo máš doma: veci s pripojeniami. Okno veci kreslí renderOkno. @param {Model} m @param {Dom} dom */
function renderDoma(m, dom) {
    setText(dom.nsDomaTitle, m.doma.title);
    setText(dom.nsDomaHint, m.doma.hint);
    setHtml(dom.nsDoma, domaHtml(m.doma.veci));
    setText(dom.nsDomaNote, m.doma.note);
    renderUcenie(m.ucenie, dom);
}

/**
 * Okno veci (docs/navrhy/nastavenie-doma-cisto.html, R2): meno veci, oznámenia a pod nimi všetky jej časti s nadpisom -
 * riadenie bojlera a teplomer, klimatizácia, zásuvka spotrebiča; auto Shelly pri wallboxe na mieste zásuvky. Otvára a zatvára ho renderAppSheets.
 * @param {NonNullable<Model['doma']['okno']>} o @param {Dom} dom
 */
function renderOkno(o, dom) {
    setText(dom.nsOknoTitle, o.title);
    /** @type {Array<[HTMLElement, string]>} */
    const nadpisy = [
        [dom.nsOknoOznamH, o.oznamNadpis],
        [dom.nsBojlerRiadenieH, o.casti.bojler ?? ''],
        [dom.nsBojlerTeplH, o.casti.teplomer ?? ''],
        [dom.nsKlimaH, o.casti.klima ?? ''],
        [dom.nsSvetloH, o.casti.svetlo ?? ''],
        [dom.nsIzbaH, o.casti.izba ?? ''],
        [dom.nsVonkuH, o.casti.vonku ?? ''],
        [dom.nsZasuvkaH, o.casti.zasuvka ?? o.casti.wallbox ?? ''],
    ];
    for (const [el, text] of nadpisy) {
        show(el, !!text);
        setText(el, text);
    }
    setHtml(
        dom.nsOknoOznam,
        o.prepinace
            .map(
                (x) =>
                    `<button type="button" class="it" role="switch" data-oznam="${x.key}" aria-checked="${x.on}"${o.busy ? ' disabled' : ''}>` +
                    `<span><b>${escapeHtml(x.label)}</b>${x.small ? `<small>${escapeHtml(x.small)}</small>` : ''}</span>` +
                    '<i class="tg" aria-hidden="true"></i></button>',
            )
            .join(''),
    );
    show(dom.nsOknoOznamChyba, !!o.chyba);
    setText(dom.nsOknoOznamChyba, o.chyba);
    renderBojler(o.bojler, dom);
    show(dom.nsBojlerRiadenie, !!o.casti.bojler);
    show(dom.nsBojlerTepl, !!o.casti.teplomer);
    renderKlima(o.klima, dom);
    renderSvetlo(o.svetlo, dom);
    renderIzba(o.izba, dom);
    renderVonku(o.vonku, dom);
    renderZasuvka(o.zasuvka, dom);
    renderZasuvky(o.zasuvky, dom);
    renderVlastna(o.vlastna, dom);
}

/**
 * Správa pod časťou okna: text, chyba červeno, bez textu skrytá. @param {HTMLElement} el
 * @param {{ text: string, chyba: boolean } | null} sprava
 */
function renderSprava(el, sprava) {
    show(el, !!sprava);
    setText(el, sprava?.text ?? '');
    el.classList.toggle('err', !!sprava?.chyba);
}

/**
 * Okno Zásuvky (docs/navrhy/spotrebice-vlastne.html, Kolo 4): zoznam so stavom (ťuk otvorí zásuvku), pridanie novej a správa.
 * Pole mena render neprepisuje - je človeka; vyčistí ho web/nastavenie-interactions.js po pridaní.
 * @param {NonNullable<Model['doma']['okno']>['zasuvky']} z @param {Dom} dom
 */
function renderZasuvky(z, dom) {
    show(dom.nsZasuvky, !!z);
    if (!z) return;
    setText(dom.nsZasuvkyIntro, z.intro);
    setHtml(
        dom.nsZasuvkyZoznam,
        z.polozky
            .map(
                (p) =>
                    `<button type="button" class="it ns-vec-l ns-zv" data-ns-okno="${p.okno}" aria-haspopup="dialog">` +
                    `<b>${escapeHtml(p.n)}<span class="ns-sip" aria-hidden="true">›</span></b>` +
                    `<small><span data-tone="${p.stav.tone}">${escapeHtml(p.stav.text)}</span></small></button>`,
            )
            .join(''),
    );
    show(dom.nsZasuvkyZiadna, !!z.ziadna);
    setText(dom.nsZasuvkyZiadna, z.ziadna);
    show(dom.nsZasuvkyNova, !!z.pridat);
    if (z.pridat) {
        setText(dom.nsZasuvkyNovaH, z.pridat.nadpis);
        setText(dom.nsZasuvkyMenoL, z.pridat.menoLabel);
        setText(dom.nsZasuvkyPozn, z.pridat.pozn);
        setText(dom.nsZasuvkyPridat, z.pridat.tlacidlo);
    }
    dom.nsZasuvkyMeno.maxLength = ZASUVKY.menoMax;
    dom.nsZasuvkyPridat.disabled = z.busy;
    show(dom.nsZasuvkyPlny, !!z.plny);
    setText(dom.nsZasuvkyPlny, z.plny);
    renderSprava(dom.nsZasuvkySprava, z.sprava);
}

/**
 * Okno jednej vlastnej zásuvky: stav, meno (pole sa naplní, keď sa okno otvorí pre inú zásuvku - kým človek píše, nie),
 * skript s krokmi a odstránenie s otázkou. Tlačidlá obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['vlastna']} v @param {Dom} dom
 */
function renderVlastna(v, dom) {
    show(dom.nsVlastna, !!v);
    if (!v) return;
    setText(dom.nsVlastnaStavL, v.stavLabel);
    setHtml(dom.nsVlastnaStav, `<span data-tone="${v.stav.tone}">${escapeHtml(v.stav.text)}</span>`);
    setText(dom.nsVlastnaUcenieL, v.ucenieLabel);
    setText(dom.nsVlastnaUcenie, v.ucenie);
    setText(dom.nsVlastnaMenoL, v.menoLabel);
    if (dom.nsVlastnaMeno.dataset.zv !== v.k) {
        dom.nsVlastnaMeno.dataset.zv = v.k;
        dom.nsVlastnaMeno.value = v.meno;
    }
    dom.nsVlastnaMeno.maxLength = ZASUVKY.menoMax;
    setText(dom.nsVlastnaPremenovat, v.premenovat);
    setText(dom.nsVlastnaSkriptH, v.skriptNadpis);
    setText(dom.nsVlastnaSkript, v.tlacidlo);
    dom.nsVlastnaSkript.disabled = v.robim;
    renderSprava(dom.nsVlastnaSkriptSprava, v.skriptSprava);
    show(dom.nsVlastnaText, !!v.skript);
    if (dom.nsVlastnaText.value !== v.skript) dom.nsVlastnaText.value = v.skript;
    setHtml(dom.nsVlastnaKroky, v.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
    setText(dom.nsVlastnaZmaz, v.odstranit);
    show(dom.nsVlastnaZmaz, !v.naozaj);
    show(dom.nsVlastnaNaozaj, !!v.naozaj);
    if (v.naozaj) {
        setText(dom.nsVlastnaNaozajT, v.naozaj.text);
        setText(dom.nsVlastnaAno, v.naozaj.potvrdit);
        setText(dom.nsVlastnaNie, v.naozaj.zrusit);
    }
    for (const b of [dom.nsVlastnaPremenovat, dom.nsVlastnaAno]) b.disabled = v.busy;
    renderSprava(dom.nsVlastnaSprava, v.sprava);
}

/**
 * Teplomer v izbe Shelly H&T (docs/navrhy/teplomer-doma.html, N1): kedy meral, adresa pre jeho Outbound WebSocket, kroky
 * a hranice pohodlia mapy s - a +. Tlačidlá obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['izba']} v @param {Dom} dom
 */
function renderIzba(v, dom) {
    show(dom.nsIzba, !!v);
    if (!v) return;
    setText(dom.nsIzbaIntro, v.intro);
    setText(dom.nsIzbaStavL, v.stavLabel);
    setHtml(dom.nsIzbaStav, `<span data-tone="${v.stav.tone}">${escapeHtml(v.stav.text)}</span>`);
    setText(dom.nsIzbaAdresaL, v.adresaLabel);
    if (dom.nsIzbaAdresa.value !== v.adresa) dom.nsIzbaAdresa.value = v.adresa;
    setText(dom.nsIzbaKopia, v.tlacidlo);
    dom.nsIzbaKopia.disabled = !v.adresa;
    show(dom.nsIzbaSprava, !!v.sprava);
    setText(dom.nsIzbaSprava, v.sprava);
    setHtml(dom.nsIzbaKroky, v.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
    setText(dom.nsIzbaPohodlieH, v.pohodlie);
    setText(dom.nsIzbaPohodlieNote, v.pohodlieNote);
    setHtml(
        dom.nsIzbaPohodlie,
        v.polia
            .map(
                (p) =>
                    `<div class="it pick"><span><b>${escapeHtml(p.label)}</b></span><span class="minis prah">` +
                    `<button type="button" class="mini" data-izba="${p.kluc}" data-krok="-1" aria-label="${escapeHtml(p.menejLabel)}"${p.menej ? '' : ' disabled'}>-</button>` +
                    `<b class="prah-v">${escapeHtml(p.text)}</b>` +
                    `<button type="button" class="mini" data-izba="${p.kluc}" data-krok="1" aria-label="${escapeHtml(p.viacLabel)}"${p.viac ? '' : ' disabled'}>+</button>` +
                    '</span></div>',
            )
            .join(''),
    );
}

/**
 * Svetlo Shelly (docs/navrhy/svetlo-shelly.html): či je žiarovka pripojená, adresa pre jej Outbound WebSocket a kroky.
 * Tlačidlo obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['svetlo']} v @param {Dom} dom
 */
function renderSvetlo(v, dom) {
    show(dom.nsSvetlo, !!v);
    if (!v) return;
    setText(dom.nsSvetloIntro, v.intro);
    setText(dom.nsSvetloStavL, v.stavLabel);
    setHtml(dom.nsSvetloStav, `<span data-tone="${v.stav.tone}">${escapeHtml(v.stav.text)}</span>`);
    setText(dom.nsSvetloAdresaL, v.adresaLabel);
    if (dom.nsSvetloAdresa.value !== v.adresa) dom.nsSvetloAdresa.value = v.adresa;
    setText(dom.nsSvetloKopia, v.tlacidlo);
    dom.nsSvetloKopia.disabled = !v.adresa;
    show(dom.nsSvetloSprava, !!v.sprava);
    setText(dom.nsSvetloSprava, v.sprava);
    setHtml(dom.nsSvetloKroky, v.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
}

/**
 * Zásuvka Shelly spotrebiča (docs/navrhy/pracka-zasuvka.html): kedy sa ozvala, skript a kroky.
 * Tlačidlá obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['zasuvka']} z @param {Dom} dom
 */
function renderZasuvka(z, dom) {
    show(dom.nsZasuvka, !!z);
    if (!z) return;
    setText(dom.nsZasuvkaIntro, z.intro);
    setText(dom.nsZasuvkaStavL, z.stavLabel);
    setHtml(dom.nsZasuvkaStav, `<span data-tone="${z.stav.tone}">${escapeHtml(z.stav.text)}</span>`);
    setText(dom.nsZasuvkaSkript, z.tlacidlo);
    dom.nsZasuvkaSkript.disabled = z.robim;
    show(dom.nsZasuvkaSprava, !!z.sprava);
    setText(dom.nsZasuvkaSprava, z.sprava?.text ?? '');
    dom.nsZasuvkaSprava.classList.toggle('err', !!z.sprava?.chyba);
    show(dom.nsZasuvkaText, !!z.skript);
    if (dom.nsZasuvkaText.value !== z.skript) dom.nsZasuvkaText.value = z.skript;
    setHtml(dom.nsZasuvkaKroky, z.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
}

/**
 * Teplomer vonku (docs/navrhy/teplomer-vonku.html): či meria, skript do Shelly, kroky a ktoré Shelly ho počujú.
 * @param {NonNullable<Model['doma']['okno']>['vonku']} v @param {Dom} dom
 */
function renderVonku(v, dom) {
    show(dom.nsVonku, !!v);
    if (!v) return;
    setText(dom.nsVonkuIntro, v.intro);
    setText(dom.nsVonkuStavL, v.stavLabel);
    setHtml(dom.nsVonkuStav, `<span data-tone="${v.stav.tone}">${escapeHtml(v.stav.text)}</span>`);
    setText(dom.nsVonkuSkript, v.tlacidlo);
    renderSprava(dom.nsVonkuSprava, v.sprava);
    show(dom.nsVonkuText, !!v.skript);
    if (dom.nsVonkuText.value !== v.skript) dom.nsVonkuText.value = v.skript;
    setHtml(dom.nsVonkuKroky, v.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
    show(dom.nsVonkuBranyH, !!v.branyNadpis);
    setText(dom.nsVonkuBranyH, v.branyNadpis);
    setHtml(
        dom.nsVonkuBrany,
        v.brany
            .map(
                (g) =>
                    `<div class="it"><span><b>${escapeHtml(g.meno)}</b><small><span data-tone="${g.tone}">${escapeHtml(g.text)}</span></small></span></div>`,
            )
            .join(''),
    );
}

/**
 * Klimatizácia Daikin (docs/navrhy/klima-daikin.html): adresa v domácej sieti, kedy sa ozvala, skript na Shelly a kroky.
 * Tlačidlo a pole obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['klima']} k @param {Dom} dom
 */
function renderKlima(k, dom) {
    show(dom.nsKlima, !!k);
    if (!k) return;
    setText(dom.nsKlimaIntro, k.intro);
    setText(dom.nsKlimaIpL, k.ipLabel);
    // Kým človek píše, pole neprepisovať - adresa sa uloží až pri opustení poľa.
    if (document.activeElement !== dom.nsKlimaIp && dom.nsKlimaIp.value !== k.ip) dom.nsKlimaIp.value = k.ip;
    setText(dom.nsKlimaStavL, k.stavLabel);
    setHtml(dom.nsKlimaStav, `<span data-tone="${k.stav.tone}">${escapeHtml(k.stav.text)}</span>`);
    setText(dom.nsKlimaSkript, k.tlacidlo);
    dom.nsKlimaSkript.disabled = k.robim;
    show(dom.nsKlimaSprava, !!k.sprava);
    setText(dom.nsKlimaSprava, k.sprava?.text ?? '');
    dom.nsKlimaSprava.classList.toggle('err', !!k.sprava?.chyba);
    show(dom.nsKlimaText, !!k.skript);
    if (dom.nsKlimaText.value !== k.skript) dom.nsKlimaText.value = k.skript;
    setHtml(dom.nsKlimaKroky, k.kroky.map((x) => `<li>${escapeHtml(x)}</li>`).join(''));
}

/**
 * Riadok s hodnotou a tlačidlami menej a viac; tlačidlá nesú `data-<kluc>` so smerom (web/nastavenie-interactions.js).
 * @param {import('../../shared/nastavenie-bojler.js').RiadokKrok} r @param {string} kluc
 */
const riadokKrok = (r, kluc) =>
    `<div class="it pick"><span><b>${escapeHtml(r.label)}</b><small>${escapeHtml(r.small)}</small></span>` +
    `<span class="minis prah"><button type="button" class="mini" data-${kluc}="-1" aria-label="${escapeHtml(r.menejL)}"` +
    `${r.menej ? '' : ' disabled'}>-</button><b class="prah-v">${escapeHtml(r.value)}</b>` +
    `<button type="button" class="mini" data-${kluc}="1" aria-label="${escapeHtml(r.viacL)}"${r.viac ? '' : ' disabled'}>+</button></span></div>`;

/**
 * Teplá voda (docs/navrhy/bojler-m2.html): najnižšia teplota, objem, kedy musí byť teplá (prepínač), Istota do a Pri slnku
 * najviac; bez zásuvky nič. Tlačidlá nesú `data-najnizsia`, `data-objem`, `data-bojler-kedy`, `data-termin`, `data-slnko`
 * (web/nastavenie-interactions.js).
 * @param {ReturnType<typeof import('../../shared/nastavenie-bojler.js').riadkyTerminu>} t
 * @param {Dom} dom
 */
function renderTermin(t, dom) {
    const kedy = t
        ? `<div class="it ns-kedy"><span><b>${escapeHtml(t.kedy.label)}</b></span></div>` +
          `<div class="pills" role="group" aria-label="${escapeHtml(t.kedy.label)}">` +
          t.kedy.volby
              .map(
                  (o) =>
                      `<button type="button" class="pill" data-bojler-kedy="${o.id}" aria-pressed="${o.on}">${escapeHtml(o.label)}</button>`,
              )
              .join('') +
          `</div>`
        : '';
    setHtml(
        dom.nsTermin,
        t
            ? riadokKrok(t.najnizsia, 'najnizsia') +
                  riadokKrok(t.objem, 'objem') +
                  kedy +
                  (t.termin ? riadokKrok(t.termin, 'termin') : '') +
                  riadokKrok(t.slnko, 'slnko')
            : '',
    );
    show(dom.nsTerminChyba, !!t?.chyba);
    setText(dom.nsTerminChyba, t?.chyba ?? '');
}

/**
 * Teplomer v bojleri: prepínač so stavom, adresa a heslo (len do skriptu).
 * @param {NonNullable<NonNullable<Model['doma']['okno']>['bojler']>['teplomer']} t @param {Dom} dom
 */
function renderTeplomer(t, dom) {
    setText(dom.nsTeplomerLabel, t.label);
    setText(dom.nsTeplomerSmall, t.small);
    dom.nsTeplomer.setAttribute('aria-checked', String(t.on));
    show(dom.nsTeplomerPolia, t.on);
    setText(dom.nsTeplomerIpL, t.ipLabel);
    setText(dom.nsTeplomerHesloL, t.hesloLabel);
    setText(dom.nsTeplomerPozn, t.pozn);
    // Kým človek píše, pole neprepisovať - adresa sa uloží až pri opustení poľa.
    if (document.activeElement !== dom.nsTeplomerIp && dom.nsTeplomerIp.value !== t.ip) dom.nsTeplomerIp.value = t.ip;
}

/**
 * Teplota vody (hranica, docs/navrhy/bojler-hranica.html): hodnota a tlačidlá; bez zásuvky skrytá.
 * @param {NonNullable<NonNullable<Model['doma']['okno']>['bojler']>['hranica']} h @param {Dom} dom
 */
function renderHranica(h, dom) {
    show(dom.nsHranica, !!h);
    show(dom.nsHranicaChyba, !!h?.chyba);
    if (!h) return;
    setText(dom.nsHranicaL, h.label);
    setText(dom.nsHranicaSmall, h.small);
    setText(dom.nsHranicaV, h.value);
    setText(dom.nsHranicaChyba, h.chyba);
    dom.nsHranicaMenej.disabled = !h.menej;
    dom.nsHranicaViac.disabled = !h.viac;
    dom.nsHranicaMenej.setAttribute('aria-label', h.menejL);
    dom.nsHranicaViac.setAttribute('aria-label', h.viacL);
}

/**
 * Bojler: teplá voda, stav zásuvky, čo sa appka naučila, teplomer, skript a kroky, ako ho nahrať.
 * Tlačidlá obsluhuje web/nastavenie-interactions.js.
 * @param {NonNullable<Model['doma']['okno']>['bojler']} b @param {Dom} dom
 */
function renderBojler(b, dom) {
    show(dom.nsBojler, !!b);
    if (!b) return;
    setText(dom.nsBojlerIntro, b.intro);
    renderHranica(b.hranica, dom);
    renderTermin(b.termin, dom);
    setText(dom.nsBojlerZasuvka, b.zasuvka);
    setHtml(dom.nsBojlerStav, `<span data-tone="${b.stav.tone}">${escapeHtml(b.stav.text)}</span>`);
    show(dom.nsBojlerUcenie, !!b.ucenie);
    setText(dom.nsBojlerUcenieL, b.ucenie?.label ?? '');
    setText(dom.nsBojlerUcenieS, b.ucenie?.small ?? '');
    show(dom.nsBojlerBez, !!b.bezTeplomera);
    setText(dom.nsBojlerBez, b.bezTeplomera ?? '');
    renderTeplomer(b.teplomer, dom);
    setText(dom.nsBojlerSkript, b.tlacidlo);
    dom.nsBojlerSkript.disabled = b.robim;
    show(dom.nsBojlerSprava, !!b.sprava);
    setText(dom.nsBojlerSprava, b.sprava?.text ?? '');
    dom.nsBojlerSprava.classList.toggle('err', !!b.sprava?.chyba);
    show(dom.nsBojlerText, !!b.skript);
    if (dom.nsBojlerText.value !== b.skript) dom.nsBojlerText.value = b.skript;
    setHtml(dom.nsBojlerKroky, b.kroky.map((k) => `<li>${escapeHtml(k)}</li>`).join(''));
}

/**
 * Oznámenia: ranný plán dňa a hodina. Kým sa nedajú zapnúť (iPhone v Safari, zakázané, bez
 * polohy), prepínač je vypnutý a hláška povie prečo.
 * @param {Model} m @param {Dom} dom
 */
function renderOznamenia(m, dom) {
    const o = m.oznamenia;
    setText(dom.nsOznamTitle, o.title);
    setText(dom.nsOznamHint, o.hint);
    setText(dom.nsOznamLabel, o.label);
    setText(dom.nsOznamSmall, o.small);
    dom.nsOznam.setAttribute('aria-checked', String(o.on));
    dom.nsOznam.toggleAttribute('disabled', o.blocked);
    show(dom.nsOznamStav, !!o.stav);
    setText(dom.nsOznamStav, o.stav);
    setText(dom.nsOznamHourLabel, o.when);
    setText(dom.nsOznamHourSmall, o.whenSmall);
    // Kým sa zapína, nedá sa meniť nič - zmena by sa po dobehnutí prepísala.
    setHtml(
        dom.nsOznamHour,
        minisHtml(
            o.hours.map((h) => ({ attr: `data-hour="${h.h}"`, label: h.label, on: h.on })),
            o.busy ? ' disabled' : '',
        ),
    );
    setText(dom.nsOznamUses, o.uses);
    setText(dom.nsOznamNote, o.privacy);
}

/** Vzhľad: tón hlášok z modelu a živá obloha. @param {AppState} state @param {Model} m @param {Dom} dom */
function renderLook(state, m, dom) {
    const v = m.vzhlad;
    setText(dom.nsLookTitle, v.title);
    setText(dom.nsLookHint, v.hint);
    setText(dom.nsVoiceLabel, v.voiceLabel);
    setText(dom.nsVoiceSmall, v.voiceSmall);
    setHtml(dom.nsVoice, minisHtml(v.voices.map((x) => ({ attr: `data-voice="${x.id}"`, label: x.label, on: x.on }))));
    dom.nsLiveSky.setAttribute('aria-checked', String(state.liveSky));
}

/** Appka: nadpis, položky okien a podpis. @param {Model} m @param {Dom} dom */
function renderAppka(m, dom) {
    setText(dom.nsAppTitle, m.appka.title);
    setText(dom.nsShareRowTitle, m.share.title);
    setText(dom.nsShareRowSmall, m.share.small);
    setText(dom.nsResetRowTitle, m.clear.title);
    setText(dom.nsResetRowSmall, m.clear.small);
    m.credit.forEach((c, i) => setText(dom.nsCredits[i], c));
}

/**
 * Odkaz, ktorý okno Zdieľať appku posiela. Typickú strechu
 * nemá zmysel posielať ďalej - pribaľuje sa len uložená elektráreň.
 * @param {AppState} state
 */
export function currentShareUrl(state) {
    const settings = state.shareSettings && state.known === 'elektraren' ? savedSettings(state) : null;
    // Meranie ide do odkazu len s pečaťou na čas (sharePecat) - trvalá pečať appky z telefónu neodchádza.
    const pecat = state.shareKiosk ? state.sharePecat : null;
    if (!settings || !settings.zdroj || !pecat) return shareUrl(APP_URL, settings, false);
    return shareUrl(APP_URL, { ...settings, zdroj: { ...settings.zdroj, pecat } }, true);
}

/** QR kód z knižnice; vytvorí sa pri prvom otvorení okna. */
const paintQr = qrPainter();

/**
 * QR kód s odkazom. Kým knižnica z CDN nie je (pomalá sieť, zablokovaná) alebo keď sa odkaz do
 * kódu nezmestí, okno ukáže len odkaz.
 * @param {string} url @param {Dom} dom
 */
function renderQr(url, dom) {
    show(dom.nsQr, paintQr(dom.nsQr, url) === true);
}

/** Okno sekcie Appka, ktoré je práve otvorené - po zatvorení sa fokus vráti na jeho riadok. @type {HTMLElement | null} */
let opener = null;
/** Okno veci, ktoré je otvorené - riadok pripojenia render skladá nanovo, fokus sa vráti na ten s týmto oknom. @type {string | null} */
let oknoOd = null;

/** Zdieľať appku: texty, voľby, odkaz a QR kód. @param {AppState} state @param {Model} m @param {Dom} dom */
function renderShare(state, m, dom) {
    const t = m.share;
    setText(dom.nsShareTitle, t.title);
    setText(dom.nsShareText, t.text);
    show(dom.nsShareOpts, t.options);
    dom.nsShareSettings.checked = t.settingsOn;
    setText(dom.nsShareSettingsLabel, t.settings);
    dom.nsShareKiosk.checked = t.kioskOn;
    setText(dom.nsShareKioskLabel, t.kiosk);
    show(dom.nsShareKioskRow, t.kioskShown);
    setText(dom.nsShareWa, t.wa);
    const url = currentShareUrl(state);
    dom.nsShareLink.href = url;
    setText(dom.nsShareLink, url);
    dom.nsShareWa.href = `https://wa.me/?text=${encodeURIComponent(url)}`;
    renderQr(url, dom);
}

/**
 * Otvorí či zavrie dialóg podľa stavu; po zatvorení vráti fokus na to, čo ho otvorilo.
 * @param {HTMLDialogElement} d @param {boolean} on @param {() => HTMLElement | null} from @param {boolean} naKarte
 */
function prepniDialog(d, on, from, naKarte) {
    if (on && !d.open) {
        d.showModal();
        opener = d;
    } else if (!on && d.open) {
        d.close();
        if (opener === d && naKarte) from()?.focus();
        if (opener === d) opener = null;
    }
}

/**
 * Okná karty Nastavenie podľa stavu: Zdieľať appku, Vymazať údaje, Začať učenie odznova a okno veci z Čo máš doma. Otvorí, prekreslí a zavrie.
 * @param {AppState} state @param {Model} m @param {Dom} dom
 */
function renderAppSheets(state, m, dom) {
    const sheet = state.panel === 'nastavenie' ? state.appSheet : null;
    if (sheet === 'share') renderShare(state, m, dom);
    const okno = sheet && m.doma.okno?.id === sheet ? m.doma.okno : null;
    if (okno) {
        renderOkno(okno, dom);
        oknoOd = okno.id;
    }
    if (sheet === 'reset') {
        setText(dom.nsResetTitle, m.clear.ask);
        setText(dom.nsResetText, m.clear.text);
        setText(dom.nsResetOk, m.clear.ok);
        setText(dom.nsResetCancel, m.clear.cancel);
    }
    if (sheet === 'odznova') {
        setText(dom.nsOdznovaTitle, m.ucenie.okno.ask);
        setText(dom.nsOdznovaText, m.ucenie.okno.text);
        setText(dom.nsOdznovaOk, m.ucenie.okno.ok);
        setText(dom.nsOdznovaCancel, m.ucenie.okno.cancel);
    }
    const naKarte = state.panel === 'nastavenie';
    prepniDialog(dom.nsShareSheet, sheet === 'share', () => dom.nsShare, naKarte);
    prepniDialog(dom.nsResetSheet, sheet === 'reset', () => dom.nsReset, naKarte);
    prepniDialog(dom.nsOdznovaSheet, sheet === 'odznova', () => dom.nsUcenieOdznova, naKarte);
    prepniDialog(dom.nsOkno, !!okno, () => dom.nsDoma.querySelector(`[data-ns-okno="${oknoOd}"]`), naKarte);
}

/** Zbaliteľné sekcie: rozbalená je najviac jedna (nsOpen). @param {AppState} state @param {Dom} dom */
function renderFolds(state, dom) {
    for (const f of dom.nsFolds) {
        const open = f.key === state.nsOpen;
        f.head.setAttribute('aria-expanded', String(open));
        show(f.body, open);
    }
}

/** Popisky grafu (SVG text) zo súradníc modelu. @param {Array<{ x: number, y?: number, t: string }>} p @param {number} y @param {string} [cls] */
const popisky = (p, y, cls = '') =>
    p.map((t) => `<text x="${t.x}" y="${t.y ?? y}" text-anchor="middle"${cls ? ` class="${cls}"` : ''}>${escapeHtml(t.t)}</text>`).join('');

/**
 * Graf strechy (docs/navrhy/nastavenie-ucenie-tri-krivky.html): legenda a krivka s bodmi hodín pre každú oblačnosť.
 * @param {NonNullable<Model['ucenie']['grafy']>['strecha']} s
 */
function grafStrechyHtml(s) {
    const S = STRECHA_GRAF;
    const legenda = s.krivky
        .map((c) => `<li data-k="${c.k}"${c.malo ? ' data-malo' : ''}><i aria-hidden="true"></i>${escapeHtml(c.nazov)}</li>`)
        .join('');
    const ciary = s.ciary
        .map(
            (c) =>
                `<line class="${c.zaklad ? 'zaklad' : 'mriezka'}" x1="${S.od}" y1="${c.y}" x2="${S.po}" y2="${c.y}"></line>` +
                `<text x="${S.popis}" y="${c.y + 3.5}" text-anchor="end">${escapeHtml(c.t)}</text>`,
        )
        .join('');
    const krivky = s.krivky
        .flatMap((c) =>
            c.useky.map(
                (u) =>
                    `<polyline data-k="${c.k}" points="${u.map((b) => `${b.x},${b.y}`).join(' ')}"></polyline>` +
                    u.map((b) => `<circle data-k="${c.k}" cx="${b.x}" cy="${b.y}" r="2.6"></circle>`).join(''),
            ),
        )
        .join('');
    return (
        `<figure><figcaption>${escapeHtml(s.nazov)}</figcaption><ul class="ns-ucenie-leg">${legenda}</ul>` +
        `<svg viewBox="0 0 ${S.w} ${S.h}" role="img" aria-label="${escapeHtml(s.popis)}">${ciary}${krivky}${popisky(s.os, S.os)}</svg>` +
        `<p class="ns-ucenie-veta">${escapeHtml(s.veta)}</p></figure>`
    );
}

/**
 * Graf klímy (docs/navrhy/ucenie-klima.html, N2): bodky dní, čiara, s ktorou appka ráta, a značka s popiskou pri 0 °C.
 * @param {NonNullable<NonNullable<Model['ucenie']['grafy']>['klima']>} k @param {string} box
 */
function grafKlimyHtml(k, box) {
    const body = k.body.map((b) => `<circle cx="${b.x}" cy="${b.y}" r="2.6"></circle>`).join('');
    return (
        `<figure><figcaption>${escapeHtml(k.nazov)}</figcaption>` +
        `<svg ${box} role="img" aria-label="${escapeHtml(k.popis)}">` +
        `<line class="zaklad" x1="0" y1="${UCENIE_GRAF.spodok}" x2="${UCENIE_GRAF.w}" y2="${UCENIE_GRAF.spodok}"></line>` +
        (k.strop
            ? `<line class="strop" x1="${k.strop.x}" y1="${UCENIE_GRAF.hore}" x2="${k.strop.x}" y2="${UCENIE_GRAF.spodok}"></line>`
            : '') +
        `${body}<polyline points="${k.ciara}"></polyline><circle class="znacka" cx="${k.znacka.x}" cy="${k.znacka.y}" r="4"></circle>` +
        `${popisky([k.popiska], 0, 'hodn')}${popisky(k.os, UCENIE_GRAF.os)}</svg>` +
        `<p class="ns-ucenie-veta">${escapeHtml(k.veta)}</p></figure>`
    );
}

/**
 * Učenie z histórie (docs/navrhy/plan-dna-ucenie.html, variant B; docs/navrhy/nastavenie-ucenie-vysvetlenie.html, P1 + V2 + D),
 * vlastná sekcia: dieliky dní, kým sa neučí, súhrn (veta a tabuľka, docs/navrhy/nastavenie-ucenie-suhrn.html), strecha
 * oproti predpovedi a dom ako malé grafy s osami a porovnaním, zbalené „Ako sa appka učí“ a „Začať odznova“.
 * @param {Model['ucenie']} u @param {Dom} dom
 */
function renderUcenie(u, dom) {
    setText(dom.nsUcenieTitle, u.nazov);
    setText(dom.nsUcenieDni, u.dni);
    show(dom.nsUceniePostup, !!u.postup);
    if (u.postup)
        setHtml(
            dom.nsUceniePostup,
            `<span class="ns-ucenie-dieliky" aria-hidden="true">${u.postup.dieliky.map((ok) => `<i${ok ? ' data-ok' : ''}></i>`).join('')}</span>` +
                `<span>${escapeHtml(u.postup.text)}</span>`,
        );
    show(dom.nsUcenieZatial, !!u.zatial);
    setText(dom.nsUcenieZatial, u.zatial);
    const sh = u.suhrn;
    show(dom.nsUcenieSuhrn, !!sh);
    if (sh)
        setHtml(
            dom.nsUcenieSuhrn,
            `<p class="ns-ucenie-veta">${escapeHtml(sh.veta)}</p><table>` +
                `<thead><tr><td></td>${sh.hlavicka.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>` +
                sh.riadky
                    .map(
                        (r) =>
                            `<tr><th scope="row">${escapeHtml(r.nazov)}</th><td>${escapeHtml(r.bez)}</td>` +
                            `<td${r.tone ? ` data-tone="${r.tone}"` : ''}>${escapeHtml(r.naucene)}</td></tr>`,
                    )
                    .join('') +
                `</tbody></table><p class="oznam-note">${escapeHtml(sh.pozn)}</p>`,
        );
    const g = u.grafy;
    show(dom.nsUcenieGrafy, !!g);
    if (g) {
        const G = UCENIE_GRAF;
        const box = `viewBox="0 0 ${G.w} ${G.h}"`;
        const d = g.dom;
        setHtml(
            dom.nsUcenieGrafy,
            grafStrechyHtml(g.strecha) +
                `<figure><figcaption>${escapeHtml(d.nazov)}</figcaption>` +
                `<svg ${box} role="img" aria-label="${escapeHtml(d.popis)}">` +
                `<line class="zaklad" x1="0" y1="${d.zakladY}" x2="${G.w}" y2="${d.zakladY}"></line>` +
                `<polyline points="${d.body}"></polyline>${popisky([d.max], 0, 'hodn')}${popisky(d.os, G.os)}</svg>` +
                `<p class="ns-ucenie-veta">${escapeHtml(d.veta)}</p></figure>` +
                (g.klima ? grafKlimyHtml(g.klima, box) : ''),
        );
    }
    setText(dom.nsUcenieAkoH, u.ako.nadpis);
    setHtml(dom.nsUcenieKroky, u.ako.kroky.map((k) => `<li>${escapeHtml(k)}</li>`).join(''));
    setText(dom.nsUceniePouzitie, u.ako.pouzitie);
    setText(dom.nsUcenieKedy, u.ako.kedy);
    setText(dom.nsUcenieOdznova, u.odznova);
}

/** @param {AppState} state @param {Dom} dom */
export function renderNastavenie(state, dom) {
    const open = state.setupStep !== null;
    show(dom.nsHome, !open);
    show(dom.wizard, open);
    const m = nastavenieModel(state);
    if (open) renderWizard(state, dom);
    else {
        renderHome(state, m, dom);
        renderFolds(state, dom);
        renderDoma(m, dom);
        renderOznamenia(m, dom);
        renderLook(state, m, dom);
        renderAppka(m, dom);
    }
    renderAppSheets(state, m, dom);
}

/** Ponuka prevziať nastavenie z otvoreného odkazu - na ktorejkoľvek karte. @param {AppState} state @param {Dom} dom */
export function renderImportOffer(state, dom) {
    const s = state.incoming;
    const err = s ? null : state.linkError;
    show(dom.importOffer, !!s || !!err);
    if (!s && !err) return;
    // Odkaz, ktorý appka nevie prevziať: prečo, a len Zavrieť.
    setText(dom.importOfferTitle, err ? LINK_ERRORS[err].title : IMPORT_OFFER.title);
    setText(
        dom.importOfferText,
        err ? LINK_ERRORS[err].text : importOfferText(/** @type {import('../../shared/settings.js').Settings} */ (s), state.known),
    );
    show(dom.importAccept, !err);
    setText(dom.importDecline, err ? IMPORT_OFFER.close : IMPORT_OFFER.decline);
}
