// Ikony počasia: jasno, polojasno, zamračené, v noci mesiac, dážď a sneh. Vlastná malá sada podľa návrhu
// (docs/navrhy/smer-b-obloha.html, `wIcon`; noc a zrážky docs/navrhy/7dni-detail-dna.html), nie emoji - tie kreslí
// každý telefón inak. Ikona je len ozdoba (aria-hidden), počasie slovom nesie text vedľa nej.

/** Slnko v strede plochy 24 × 24. */
const SUN =
    '<circle cx="12" cy="12" r="4.5" class="wi-sun"/>' +
    '<path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5" class="wi-rays"/>';

/** Oblak dole v ploche 24 × 24. @param {string} cls */
const cloud = (cls) => `<path d="M7 18h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 7 11.2 3.4 3.4 0 0 0 7 18z" class="${cls}"/>`;

/** Mesiac v strede plochy 24 × 24. */
const MOON = '<path class="wi-moon" d="M15.5 4.2A8 8 0 1 0 19.8 15 6.6 6.6 0 0 1 15.5 4.2z"/>';

/** Obloha s menším oblakom vpravo dole: polojasno dňom aj v noci. @param {string} nebo */
const sOblakom = (nebo) =>
    `<g transform="translate(-3 -3) scale(.85)">${nebo}</g><g transform="translate(3 3) scale(.85)">${cloud('wi-cloud')}</g>`;

/** Tmavý oblak posunutý nahor, pod ním zrážky. @param {string} pod */
const zrazky = (pod) => `<g transform="translate(0 -4)">${cloud('wi-cloud wi-dark')}</g>${pod}`;

/** @type {Record<import('../../shared/sedem-detail.js').IkonaPocasia, string>} */
const INNER = {
    jasno: SUN,
    polojasno: sOblakom(SUN),
    zamracene: cloud('wi-cloud wi-dark'),
    noc: MOON,
    'noc-polojasno': sOblakom(MOON),
    dazd: zrazky('<path class="wi-drop" d="M9 18l-1 3M13 18l-1 3M17 18l-1 3"/>'),
    sneh: zrazky('<path class="wi-flake" d="M8.5 19.5h.01M12.5 21h.01M16.5 19.5h.01"/>'),
};

/**
 * Ikona počasia. `data-w` nesie stav, aby ho testy aj štýly poznali bez čítania tvaru. `attrs` ju umiestni vnútri iného
 * SVG (graf dňa na karte 7 dní).
 * @param {import('../../shared/sedem-detail.js').IkonaPocasia} w @param {string} [attrs]
 */
export function weatherIcon(w, attrs = '') {
    return `<svg class="wi" data-w="${w}"${attrs ? ` ${attrs}` : ''} viewBox="0 0 24 24" aria-hidden="true" focusable="false">${INNER[w]}</svg>`;
}

/** Fajka po dobehnutom programe (docs/navrhy/oznamenia-animacie.html): skrytá, nakreslí ju CSS. @param {string} d */
const fajka = (d) => `<path class="vi-fajka" pathLength="1" d="${d}"/>`;

/**
 * Spotrebiče v Pláne dňa (karta Teraz, docs/navrhy/teraz-navrh-2.html): strohé čiarové ikony
 * ako v navigácii, nie obrázky - aby karta nebola detská. Ikona je len ozdoba, meno nesie text.
 * Triedy `vi-*` sú časti, ktorými CSS hýbe po ťuknutí na oznámenie: bubon, kvapka, vnútro a fajka.
 * @type {Record<string, string>}
 */
const VECI = {
    pracka:
        '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M4 7.5h16M7.5 5.3h.01M10.5 5.3h.01"/>' +
        `<circle class="vi-bubon" cx="12" cy="14" r="4"/>${fajka('M9.9 14.1l1.4 1.4 2.8-3')}`,
    umyvacka:
        '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M4 8h16M7.5 5.5h4"/>' +
        `<path class="vi-vnutro" d="M8 12.5h8M8 16.5h8"/>${fajka('M9 14.6l2 2 4-4.2')}`,
    susicka:
        '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M4 7.5h16M7.5 5.3h.01"/><circle class="vi-bubon" cx="12" cy="14" r="4"/>' +
        `<path class="vi-vnutro" d="M9.6 14.2c.8-.9 1.6.9 2.4 0s1.6.9 2.4 0"/>${fajka('M9.9 14.1l1.4 1.4 2.8-3')}`,
    auto:
        '<path d="M3.5 15.5v-3.2L5.6 7.6a1.5 1.5 0 0 1 1.4-1h10a1.5 1.5 0 0 1 1.4 1l2.1 4.7v3.2a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/>' +
        '<path d="M3.5 12.3h17"/><circle cx="7.5" cy="16.5" r="1.7"/><circle cx="16.5" cy="16.5" r="1.7"/>',
    bojler:
        '<rect x="6" y="2.5" width="12" height="19" rx="6"/>' +
        '<path class="vi-kvapka" d="M12 8.5c-1.6 2-2.4 3.3-2.4 4.4a2.4 2.4 0 0 0 4.8 0c0-1.1-.8-2.4-2.4-4.4z"/>',
    // Vnútorná jednotka klimatizácie s prúdom vzduchu (docs/navrhy/klima-daikin.html).
    klima:
        '<rect x="2.5" y="4.5" width="19" height="8.5" rx="2"/><path d="M6 10h12"/>' +
        '<path d="M8 15.5c.7 1.1-.7 2.2 0 3.3M12 15.5c.7 1.1-.7 2.2 0 3.3M16 15.5c.7 1.1-.7 2.2 0 3.3"/>',
    // Žiarovka (docs/navrhy/svetlo-shelly.html).
    svetlo: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
    // Zástrčka - vlastné zásuvky (docs/navrhy/spotrebice-vlastne.html).
    zasuvky: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
    // Teplomer s kvapkou vlhkosti (docs/navrhy/teplomer-doma.html).
    izba:
        '<path d="M8 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M10 11v6"/>' +
        '<path d="M19 7.5c0 1.2-.8 2-1.8 2s-1.8-.8-1.8-2c0-1 1.8-3 1.8-3s1.8 2 1.8 3z"/>',
    // Teplomer so slnkom (docs/navrhy/teplomer-vonku.html).
    vonku:
        '<path d="M6 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M8 11v6"/><circle cx="17.5" cy="7.5" r="2.3"/>' +
        '<path d="M17.5 2.6v1M17.5 11.4v1M12.9 7.5h.9M21.2 7.5h1M14.3 4.3l.6.6M20.1 10.1l.6.6M14.3 10.7l.6-.6M20.1 4.9l.6-.6"/>',
};

/** Ikona spotrebiča podľa id veci (MOZEM_ITEMS); neznámy spotrebič ikonu nemá. @param {string} id */
export function vecIcon(id) {
    const inner = VECI[id];
    return inner ? `<svg class="vi" data-ikona="${id}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>` : '';
}

/**
 * Tok elektriny na karte Teraz (docs/navrhy/teraz-auto-tok.html): slnko (panely), dom a stĺp siete
 * čiarou ako spotrebiče. `attrs` umiestni ikonu vnútri iného SVG (panel Elektrina teraz).
 * @type {Record<'slnko' | 'dom' | 'stlp', string>}
 */
const TOK = {
    slnko:
        '<circle cx="12" cy="12" r="4"/>' +
        '<path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    dom: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
    stlp: '<path d="M12 2.5 7.5 21.5M12 2.5l4.5 19"/><path d="M5 7h14M6.5 11.5h11M9 16.5h6"/><path d="M5 7v2M19 7v2"/>',
};

/** Ikona toku elektriny. @param {'slnko' | 'dom' | 'stlp'} id @param {string} [attrs] */
export const tokIcon = (id, attrs = '') =>
    `<svg class="vi" data-ikona="${id}"${attrs ? ` ${attrs}` : ''} viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TOK[id]}</svg>`;

/**
 * Prirovnania na karte Dnes (Ako keby, docs/navrhy/dnes-nizsie-dlazdice.html, D): e-bicykel, auto a lístok za CO2 -
 * čiarou ako spotrebiče. Ikona nahrádza slovo, ktoré má čítačka v texte vedľa nej.
 * @type {Record<string, string>}
 */
const KARTA = {
    bicykel:
        '<circle cx="5.5" cy="16" r="3.5"/><circle cx="18.5" cy="16" r="3.5"/><path d="M5.5 16 9 9h7l2.5 7M9 9l3.5 7 3.5-7M8 6.5h3M15 6.5h2l-1 2.5"/>',
    auto: VECI.auto,
    co2: '<path d="M5 19.5c0-8.5 5.5-14 14.5-15-1 9-6.5 14.5-14.5 15z"/><path d="M5 19.5l7.5-7.5"/>',
};

/** Ikona prirovnania na karte Dnes; neznáma ikonu nemá. @param {string} id */
export function kartaIcon(id) {
    const inner = KARTA[id];
    return inner ? `<svg class="vi" data-ikona="${id}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${inner}</svg>` : '';
}

/** Hodiny: ako dlho ešte beží a ako dlho sa zariadenie neozýva. */
const HODINY = '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>';

/**
 * Značky čísel na dlaždici karty Teraz (docs/navrhy/teraz-dlazdice-cisla.html, B): čo číslo znamená - štart (plný = teraz),
 * koniec, koľko ešte, podiel zo slnka, dnešné kWh, teplota vonku a nastavená, ticho. Kreslené, nie znak (písmo appky je
 * podmnožina); slovo má čítačka v skrytom texte dlaždice.
 * @type {Record<import('../../shared/messages-teraz.js').Znacka, string>}
 */
const ZNACKY = {
    start: '<path d="M8 5.5l10 6.5-10 6.5z"/>',
    teraz: '<path class="zn-plna" d="M8 5.5l10 6.5-10 6.5z"/>',
    koniec: '<path d="M6 21V4h11l-2.5 4 2.5 4H6"/>',
    zostava: HODINY,
    ticho: HODINY,
    slnko: TOK.slnko,
    kwh: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    // Počet zapnutých vlastných zásuviek (docs/navrhy/spotrebice-vlastne.html, variant 2).
    zasuvka: VECI.zasuvky,
    vonku: '<path d="M12 3l6 9h-3.5l4.5 6H5l4.5-6H6z"/><path d="M12 18v3"/>',
    doma: '<path d="M4 11l8-7 8 7v9H4z"/>',
};

/** Značka čísla na dlaždici. @param {import('../../shared/messages-teraz.js').Znacka} zn */
export const znackaIcon = (zn) =>
    `<svg class="zn" data-zn="${zn}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ZNACKY[zn]}</svg>`;
