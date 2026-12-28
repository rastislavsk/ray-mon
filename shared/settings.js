import {
    acClips,
    installedKw,
    PANELY_ODBORNE,
    SETTINGS_LIMITS,
    SHARE_HASH_KEY,
    SHARE_LINK_VERSION,
    TARIFF,
    TARIFF_TEMPLATES,
    TYPICAL_PLANT,
    VLASTNA_HASH_KEY,
    VOICES,
} from './config.js';
import { fmt2, kwpText } from './format.js';
import { checkTariff, parseStoredTariff } from './tariff.js';
import { inRange, isObj } from './valid.js';
import { lenPozera, parseZdroj } from './zdroje.js';

export function typicalSettings(site) {
    return { site, plant: TYPICAL_PLANT, tariff: TARIFF_TEMPLATES.jedna, zdroj: null };
}

export function settingsFrom(user) {
    return {
        site: user.site,
        plant: { ...PANELY_ODBORNE, strings: user.strings, panelWp: user.panelWp, acLimitKw: user.acLimitKw },
        tariff: user.tariff,
        zdroj: user.zdroj,
    };
}

export function toUser(s) {
    return {
        site: { ...s.site },
        strings: s.plant.strings.map((x) => ({ panels: x.panels, azimuthDeg: x.azimuthDeg, tiltDeg: x.tiltDeg })),
        panelWp: s.plant.panelWp,
        acLimitKw: s.plant.acLimitKw,
        tariff: s.tariff,
        zdroj: s.zdroj && { ...s.zdroj },
    };
}

export function sameSettings(a, b) {
    return JSON.stringify(toUser(a)) === JSON.stringify(toUser(b));
}

export function isTimezone(tz) {
    if (typeof tz !== 'string' || !tz) return false;
    try {
        new Intl.DateTimeFormat('en-GB', { timeZone: tz });
        return true;
    } catch {
        return false;
    }
}

export function checkSite(site, errors) {
    if (!Number.isFinite(site.lat) || Math.abs(site.lat) > 90) errors.push('Zemepisná šírka musí byť od −90 do 90.');
    if (!Number.isFinite(site.lon) || Math.abs(site.lon) > 180) errors.push('Zemepisná dĺžka musí byť od −180 do 180.');
    if (!isTimezone(site.timezone)) errors.push('Lokalite chýba časové pásmo. Vyber ju zo zoznamu.');
    const E = SETTINGS_LIMITS.elevationM;
    if (!inRange(site.elevationM, E)) errors.push(`Nadmorská výška musí byť od ${E.min} do ${E.max} m.`);
    const N = SETTINGS_LIMITS.siteNameMax;
    if (site.name.length > N) errors.push(`Názov lokality môže mať najviac ${N} znakov.`);
}

function checkString(x, i, errors) {
    const L = SETTINGS_LIMITS;
    if (!Number.isInteger(x.panels) || !inRange(x.panels, L.panels))
        errors.push(`Plocha ${i + 1}: počet panelov musí byť celé číslo od ${L.panels.min} do ${L.panels.max}.`);
    if (!inRange(x.tiltDeg, L.tiltDeg)) errors.push(`Plocha ${i + 1}: sklon musí byť od ${L.tiltDeg.min} do ${L.tiltDeg.max}°.`);
    if (!Number.isFinite(x.azimuthDeg) || x.azimuthDeg < 0 || x.azimuthDeg >= 360) errors.push(`Plocha ${i + 1}: vyber orientáciu.`);
}

function checkPlant(plant, errors) {
    const L = SETTINGS_LIMITS;
    if (plant.strings.length < 1 || plant.strings.length > L.maxStrings) errors.push(`Plôch panelov môže byť 1 až ${L.maxStrings}.`);
    plant.strings.forEach((x, i) => checkString(x, i, errors));
    if (!inRange(plant.panelWp, L.panelWp)) errors.push(`Výkon panelu musí byť od ${L.panelWp.min} do ${L.panelWp.max} Wp.`);
    if (!inRange(plant.acLimitKw, L.acLimitKw)) errors.push(`Menič musí mať od ${L.acLimitKw.min} do ${L.acLimitKw.max} kW.`);
}

export function totalPanels(s) {
    return s.plant.strings.reduce((sum, x) => sum + (Number.isFinite(x.panels) ? x.panels : 0), 0);
}

export function checkSettings(s) {
    const { site, plant } = s;
     const errors = [];
     const warnings = [];
    checkSite(site, errors);
    checkPlant(plant, errors);
    const tariff = checkTariff(s.tariff);
    errors.push(...tariff.errors);
    warnings.push(...tariff.warnings);
    if (s.zdroj && !parseZdroj(s.zdroj)) errors.push('Živé meranie nie je pripojené správne. Pripoj ho v Nastavení znova.');
    const panels = totalPanels(s);
    const kwp = errors.length ? null : installedKw(plant);
    if (kwp !== null && acClips(plant))
        warnings.push(`Panely majú spolu viac než menič zvládne. Za jasných dní bude menič orezávať špičky na ${plant.acLimitKw} kW.`);
    if (site.lat < 0 && plant.strings.some((x) => Math.abs(x.azimuthDeg - 180) <= 45))
        warnings.push('Lokalita je na južnej pologuli, slnko je tam na severe. Plocha otočená na juh dostane málo svetla.');
    return { errors, warnings, kwp, panels };
}

function siteFrom(o) {
    return {
        name: typeof o.name === 'string' ? o.name : '',
        lat: Number(o.lat),
        lon: Number(o.lon),
        elevationM: Number.isFinite(o.elevationM) ? o.elevationM : 0,
        timezone: o.timezone,
    };
}

export function parseStoredSettings(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    if (!isObj(o.site) || !Array.isArray(o.strings)) return null;
    const user = {
        site: siteFrom(o.site),
        strings: o.strings.map(( raw) => {
            const x = isObj(raw) ? raw : {};
            return { panels: Number(x.panels), azimuthDeg: Number(x.azimuthDeg), tiltDeg: Number(x.tiltDeg) };
        }),
        panelWp: Number(o.panelWp),
        acLimitKw: Number(o.acLimitKw),
        zdroj: parseZdroj(o.zdroj, o.kiosk),
        tariff: 'tariff' in o ?  (parseStoredTariff(o.tariff)) : TARIFF,
    };
    if (!user.tariff) return null;
    const s = settingsFrom(user);
    return user.site.name && checkSettings(s).errors.length === 0 ? s : null;
}

export function parseStoredSite(raw) {
    if (!isObj(raw)) return null;
    const site = siteFrom( (raw));
     const errors = [];
    checkSite(site, errors);
    return site.name && errors.length === 0 ? site : null;
}

export function parseGeocode(json) {
    const results =
        isObj(json) && Array.isArray( (json).results) ?  ( (json).results) : [];
    return results
        .filter((r) => isObj(r) && typeof r.name === 'string' && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
        .filter((r) => isTimezone(r.timezone))
        .map((r) => ({
            site: {
                name: r.name,
                lat: r.latitude,
                lon: r.longitude,
                elevationM: Number.isFinite(r.elevation) ? r.elevation : 0,
                timezone: r.timezone,
            },
            detail: [r.admin1, r.country].filter((x) => typeof x === 'string' && x).join(', '),
        }));
}

export function siteMetaText(site) {
    if (!Number.isFinite(site.lat) || !Number.isFinite(site.lon)) return 'Súradnice nie sú zadané.';
    const ns = site.lat >= 0 ? 's. š.' : 'j. š.';
    const ew = site.lon >= 0 ? 'v. d.' : 'z. d.';
    return `${fmt2(Math.abs(site.lat))}° ${ns} · ${fmt2(Math.abs(site.lon))}° ${ew} · ${Math.round(site.elevationM)} m n. m. · ${site.timezone}`;
}

export function settingsHint(s) {
    return `${s.site.name} · ${kwpText(installedKw(s.plant))}`;
}

function toBase64Url(text) {
    let bin = '';
    for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token) {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function shareHash(settings, withZdroj, vlastna = false) {
    if (!settings) return '';
    const user = toUser(settings);
    if (!withZdroj) user.zdroj = null;
    const parts = [`${SHARE_HASH_KEY}=${toBase64Url(JSON.stringify({ v: SHARE_LINK_VERSION, ...user }))}`];
    if (vlastna) parts.push(`${VLASTNA_HASH_KEY}=1`);
    return `#${parts.join('&')}`;
}

export function shareUrl(appUrl, settings, withZdroj) {
    return appUrl + shareHash(settings, withZdroj);
}

export function readLink(text) {
    const m = new RegExp(`[#&]${SHARE_HASH_KEY}=([A-Za-z0-9_-]*)`).exec(String(text || '').trim());
    if (!m) return null;
     let raw;
    try {
        raw = m[1].length <= 8000 ? JSON.parse(fromBase64Url(m[1])) : null;
    } catch {
        raw = null;
    }
    const v = isObj(raw) ?  (raw).v : undefined;
    if (typeof v === 'number' && v > SHARE_LINK_VERSION) return { settings: null, error: 'novsi' };
    const nacitane = parseStoredSettings(raw);
    const settings = nacitane?.zdroj ? { ...nacitane, zdroj: { ...nacitane.zdroj, citanie:  (true) } } : nacitane;
    return settings ? { settings, error: null } : { settings: null, error: 'poskodeny' };
}

export function linkHash(path, hash, vlastna, novsie) {
    if (vlastna !== null && vlastna === path + hash) return '';
    return novsie && new RegExp(`[#&]${VLASTNA_HASH_KEY}=1(?:&|$)`).test(hash) ? '' : hash;
}

export const settingsFromLink = (text) => readLink(text)?.settings ?? null;

const teIste = (a, b) => a.site.lat === b.site.lat && a.site.lon === b.site.lon;

export function sMeranim(linked, saved, plati = true) {
    if (!saved?.zdroj || !teIste(linked, saved)) return linked;
    const nechaj = !linked.zdroj || (plati && !lenPozera(saved.zdroj));
    return nechaj ? { ...linked, zdroj: saved.zdroj } : linked;
}

export function incomingSettings(linked, saved, plati = true) {
    if (!linked || !saved) return linked;
    return sameSettings(sMeranim(linked, saved, plati), saved) ? null : linked;
}

export const DEFAULT_LOOK = { voice: VOICES[0], liveSky: true };

export function parseLook(raw) {
    const o = isObj(raw) ? raw : {};
    return {
        voice: VOICES.find((v) => v === o.ton) ?? DEFAULT_LOOK.voice,
        liveSky: typeof o.obloha === 'boolean' ? o.obloha : DEFAULT_LOOK.liveSky,
    };
}

export const lookToStored = (look) => ({ ton: look.voice, obloha: look.liveSky });
