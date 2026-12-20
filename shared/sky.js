import { SKY } from './config.js';
import { luminance, over, parseColor, textContrast } from './contrast.js';
import { localDateKey, localMinutes, localToUtc, solarPosition, sunTimes, SUNRISE_ELEVATION_DEG } from './solar.js';

const HEIGHTS = Array.from({ length: 51 }, (_, i) => i / 50);
const WHITE = parseColor('#fff');

export function skyAt({ top, bottom, shade }, t) {
    const [a, b, s] = [top, bottom, shade].map(parseColor);
    const sky =  ([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t));
    return over([s[0], s[1], s[2], s[3] * t], sky);
}

export function skyShade(top, bottom) {
    const [r, g, b] = parseColor(SKY.shade);
    const shade = ( a) => `rgba(${r}, ${g}, ${b}, ${a / 100})`;
    const enough = ( a) =>
        HEIGHTS.every((t) => textContrast(WHITE, skyAt({ top, bottom, shade: shade(a) }, t)) >= SKY.shadeContrast);
    let [lo, hi] = [0, 100];
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (enough(mid)) hi = mid;
        else lo = mid + 1;
    }
    return shade(lo);
}

export function skyNav(bottom) {
    const c = parseColor(bottom);
    const farba = ( f) =>
         ([0, 1, 2].map((i) => Math.round(c[i] + (255 - c[i]) * (f / 100))));
    let [lo, hi] = [0, 100];
    while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (luminance(farba(mid)) >= SKY.navJas) hi = mid;
        else lo = mid + 1;
    }
    return `rgb(${farba(lo).join(', ')})`;
}

export function skySklo(top, bottom, shade) {
    const kluc = `${top}|${bottom}|${shade}`;
    if (posledneSklo.kluc !== kluc) posledneSklo = { kluc, sklo: vypocitajSklo(top, bottom, shade) };
    return posledneSklo.sklo;
}

let posledneSklo = { kluc: '', sklo: '' };

function vypocitajSklo(top, bottom, shade) {
    const { farba, min, max, svetlo, kontrast, od } = SKY.sklo;
    const [r, g, b] = parseColor(farba);
    const pozadia = HEIGHTS.filter((t) => t >= od).map((t) => skyAt({ top, bottom, shade }, t));
    const kandidati = [];
    for (let a = Math.round(min * 100); a <= Math.round(max * 100); a++) kandidati.push([r, g, b, a / 100]);
    for (let w = 1; w <= Math.round(svetlo * 100); w++) {
        const f = w / 100;
        const A = 1 - (1 - f) * (1 - min);
        const zlozka = ( c) => Math.round((255 * f + c * min * (1 - f)) / A);
        kandidati.push([zlozka(r), zlozka(g), zlozka(b), Math.round(A * 100) / 100]);
    }
    const najhorsi = ( k) => Math.min(...pozadia.map((p) => textContrast(k, p)));
    const citatelne = ( k) =>
        pozadia.every((p) => textContrast(WHITE, over(k, p)) >= SKY.shadeContrast);
    const k =
        kandidati.find((x) => najhorsi(x) >= kontrast && citatelne(x)) ??
        kandidati.filter(citatelne).reduce((x, y) => (najhorsi(y) > najhorsi(x) ? y : x), kandidati[0]);
    return `rgba(${k.join(', ')})`;
}

const sky = (weather, top, bottom) => {
    const shade = skyShade(top, bottom);
    return { weather, top, bottom, shade, nav: skyNav(bottom), sklo: skySklo(top, bottom, shade) };
};

export function skyWeather(cloudPct) {
    if (cloudPct < SKY.clearPct) return 'jasno';
    return cloudPct < SKY.overcastPct ? 'polojasno' : 'zamracene';
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));

const naSivu = ([r, g, b]) => {
    const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    return [y, y, y];
};

const css = (c) => `rgb(${c.join(', ')})`;

function designHour(chvila, site) {
    const vyska = solarPosition(chvila, site.lat, site.lon).elevationDeg;
    if (vyska <= SUNRISE_ELEVATION_DEG) {
        const stupa = solarPosition(new Date(chvila.getTime() + 60000), site.lat, site.lon).elevationDeg > vyska;
        const body = stupa
            ? [[-90, 0], ...SKY.sumrak.rano, [SUNRISE_ELEVATION_DEG, SKY.riseH]]
            : [[SUNRISE_ELEVATION_DEG, SKY.setH], ...SKY.sumrak.vecer, [-90, 24]];
        return podlaVysky(body, vyska);
    }
    const t = localMinutes(chvila, site.timezone) / 60;
    const sun = sunTimes(site, localDateKey(chvila, site.timezone));
    if (sun.rise === null || sun.set === null || sun.rise <= 0 || sun.rise >= sun.set) return t;
    const rise = sun.rise / 60;
    const set = sun.set / 60;
    if (t <= rise) return SKY.riseH;
    if (t <= set) return SKY.riseH + ((t - rise) * (SKY.setH - SKY.riseH)) / (set - rise);
    return SKY.setH;
}

function podlaVysky(body, vyska) {
    for (let i = 1; i < body.length; i++) {
        const [e0, h0] = body[i - 1];
        const [e1, h1] = body[i];
        if (vyska >= Math.min(e0, e1) && vyska <= Math.max(e0, e1)) return h0 + ((vyska - e0) / (e1 - e0)) * (h1 - h0);
    }
    return body[body.length - 1][1];
}

export function skyColors(chvila, site, weather, zamracenost) {
    if (!weather) return sky(weather, SKY.offline[0], SKY.offline[1]);
    const t = designHour(chvila, site);
    let i = 0;
    while (SKY.keys[i + 1][0] < t) i++;
    const [ha, a1, a2] = SKY.keys[i];
    const [hb, b1, b2] = SKY.keys[i + 1];
    const f = (t - ha) / (hb - ha);
    const top = mix(rgb(a1), rgb(b1), f);
    const bottom = mix(rgb(a2), rgb(b2), f);
    const { riseH, setH } = SKY;
    const day = t >= riseH - 1 && t <= setH + 1 ? Math.sin((Math.PI * (t - riseH + 1)) / (setH - riseH + 2)) : 0;
    const z = zamracenost ?? STRED[weather];
    const cf = podlaZamracenosti(SKY.cloudMix, z) * Math.max(0.25, Math.min(1, day));
    const siva = podlaZamracenosti(SKY.sivost, z);
    const farba = ( c,  mrak) => {
        const m = mix(c, rgb(mrak), cf);
        return css(mix(m, naSivu(m), siva));
    };
    return sky(weather, farba(top, SKY.cloud[0]), farba(bottom, SKY.cloud[1]));
}

const STRED = { jasno: 0, polojasno: 0.5, zamracene: 1 };

function podlaZamracenosti(tab, z) {
    if (z <= 0.5) return tab.jasno + (tab.polojasno - tab.jasno) * (z / 0.5);
    return tab.polojasno + (tab.zamracene - tab.polojasno) * ((z - 0.5) / 0.5);
}

export function skyNow({ now, known, site, forecast, loading, previewMinutes = null }, live = true, teraz = null) {
    if (known === 'nic' || (!forecast && !loading)) return sky(null, SKY.offline[0], SKY.offline[1]);
    const tz = site.timezone;
    const chvila = previewMinutes === null ? now : localToUtc(localDateKey(now, tz), previewMinutes, tz);
    const weather = teraz ? (teraz.zrazky ? 'zamracene' : teraz.jas) : zPredpovede(forecast, localMinutes(chvila, tz));
    if (!live) return sky(weather, SKY.calm[0], SKY.calm[1]);
    return skyColors(chvila, site, weather, teraz?.zamracenost);
}

function zPredpovede(forecast, minute) {
    const cloud = forecast?.hourlyToday.find((h) => h.hour === Math.floor(minute / 60))?.cloud ?? null;
    return cloud === null ? 'jasno' : skyWeather(cloud);
}
