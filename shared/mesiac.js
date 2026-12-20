import { HVIEZDY } from './config.js';
import { hviezdnyCas, naOblohe, premietni } from './hviezdy.js';

const EKLIPTIKA = 23.44;
const sin = ( deg) => Math.sin((deg * Math.PI) / 180);
const cos = ( deg) => Math.cos((deg * Math.PI) / 180);
const stupne = ( rad) => (rad * 180) / Math.PI;
const do360 = ( deg) => ((deg % 360) + 360) % 360;

function rovnikove(l, b) {
    const ra = stupne(Math.atan2(sin(l) * cos(EKLIPTIKA) - (sin(b) / cos(b)) * sin(EKLIPTIKA), cos(l)));
    return { ra: do360(ra), dec: stupne(Math.asin(sin(b) * cos(EKLIPTIKA) + cos(b) * sin(EKLIPTIKA) * sin(l))) };
}

function efemerida(date) {
    const T = (date.getTime() - Date.UTC(2000, 0, 1, 12)) / 86400000 / 36525;
    const a = 135.0 + 477198.87 * T;
    const b = 259.3 - 413335.36 * T;
    const c = 235.7 + 890534.22 * T;
    const d = 269.9 + 954397.74 * T;
    const g = 357.5 + 35999.05 * T;
    return {
        dlzka:
            218.32 +
            481267.881 * T +
            6.29 * sin(a) -
            1.27 * sin(b) +
            0.66 * sin(c) +
            0.21 * sin(d) -
            0.19 * sin(g) -
            0.11 * sin(186.5 + 966404.03 * T),
        sirka:
            5.13 * sin(93.3 + 483202.02 * T) +
            0.28 * sin(228.2 + 960400.89 * T) -
            0.28 * sin(318.3 + 6003.15 * T) -
            0.17 * sin(217.6 - 407332.21 * T),
        paralaxa: 0.9508 + 0.0518 * cos(a) + 0.0095 * cos(b) + 0.0078 * cos(c) + 0.0028 * cos(d),
        slnko: 280.46 + 36000.77 * T + 1.915 * sin(g) + 0.02 * sin(2 * g),
    };
}

const fazaZ = (e) => do360(e.dlzka - e.slnko) / 360;

export function mesiacNaOblohe(date, lat, lon) {
    const e = efemerida(date);
    const m = rovnikove(e.dlzka, e.sirka);
    const s = rovnikove(e.slnko, 0);
    const lst = hviezdnyCas(date, lon);
    const { vyska, azimut } = naOblohe(m.ra, m.dec, lst, lat);
    const kSlnku = stupne(Math.atan2(cos(s.dec) * sin(s.ra - m.ra), sin(s.dec) * cos(m.dec) - cos(s.dec) * sin(m.dec) * cos(s.ra - m.ra)));
    const h = lst - m.ra;
    const zvislica = stupne(Math.atan2(sin(h), (sin(lat) / cos(lat)) * cos(m.dec) - sin(m.dec) * cos(h)));
    return { vyska: vyska - e.paralaxa * cos(vyska), azimut, faza: fazaZ(e), uhol: do360(kSlnku - zvislica) };
}

export function mesiacVPoli({ vyska, azimut, faza, uhol }, pole = HVIEZDY) {
    const { x, y } = premietni(vyska, azimut, pole);
    const r = HVIEZDY.mesiacR;
    if (x < 0 || x > pole.sirka || y < -r) return null;
    return {
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        faza,
        uhol: Math.round(uhol),
        stlmeny: pole.text.some((t) => x - r < t.x && y + r > t.od && y - r < t.po),
    };
}
