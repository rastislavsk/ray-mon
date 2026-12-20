import { HVIEZDY } from './config.js';
import { HVIEZDY_DATA } from './hviezdy-data.js';

const toRad = ( deg) => (deg * Math.PI) / 180;
const toDeg = ( rad) => (rad * 180) / Math.PI;

const J2000_MS = Date.UTC(2000, 0, 1, 12);

export function hviezdnyCas(date, lonDeg) {
    const d = (date.getTime() - J2000_MS) / 86400000;
    const lst = (280.46061837 + 360.98564736629 * d + lonDeg) % 360;
    return lst < 0 ? lst + 360 : lst;
}

export function naOblohe(raDeg, decDeg, lstDeg, latDeg) {
    const h = toRad(lstDeg - raDeg);
    const dec = toRad(decDeg);
    const lat = toRad(latDeg);
    const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(h);
    const az = Math.atan2(-Math.cos(dec) * Math.sin(h), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(h));
    return { vyska: toDeg(Math.asin(sinAlt)), azimut: (toDeg(az) + 360) % 360 };
}

export function hranicaJasu(oblacnost, mesiac) {
    const osvetlene = (1 - Math.cos(2 * Math.PI * mesiac)) / 2;
    return HVIEZDY.magMax - (HVIEZDY.oblakyMag * oblacnost) / 100 - HVIEZDY.splnMag * osvetlene;
}

export function premietni(vyska, azimut, pole = HVIEZDY) {
    const sin0 = Math.sin(toRad(pole.vyskaStredu));
    const cos0 = Math.cos(toRad(pole.vyskaStredu));
    const alt = toRad(vyska);
    const daz = toRad(azimut - HVIEZDY.smer);
    const k = (2 * pole.mierka) / (1 + sin0 * Math.sin(alt) + cos0 * Math.cos(alt) * Math.cos(daz));
    return {
        x: pole.sirka / 2 + k * Math.cos(alt) * Math.sin(daz),
        y: pole.vyska * pole.stredY - k * (cos0 * Math.sin(alt) - sin0 * Math.cos(alt) * Math.cos(daz)),
    };
}

export function hviezdy({ chvila, lat, lon, oblacnost, mesiac, pole = HVIEZDY }) {
    const lst = hviezdnyCas(chvila, lon);
    const limit = hranicaJasu(oblacnost, mesiac);
     const out = [];
    for (let i = 0; i < HVIEZDY_DATA.length; i += 3) {
        const mag = HVIEZDY_DATA[i + 2];
        if (mag > limit) continue;
        const { vyska, azimut } = naOblohe(HVIEZDY_DATA[i], HVIEZDY_DATA[i + 1], lst, lat);
        if (vyska < HVIEZDY.minVyska) continue;
        const { x, y } = premietni(vyska, azimut, pole);
        if (x < 0 || x > pole.sirka || y < 0 || y > pole.vyska) continue;
        out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, mag });
    }
    return out;
}
