import { TICHO_ZARIADENI } from './config.js';
import { minutesToTimeStr } from './format.js';
import { addDays, localDateKey, localMinutes } from './solar.js';

const MIN = 60000;

export const SERVER_ZACIATOK = { at: 0, zije: 0, zle: 0, internet: null };

export const TICHO_TEXTS = {
    spojenie: ( kedy) => `Appka nemá spojenie · stav z ${kedy}`,
    bezSpojenia: 'appka nemá spojenie',
};

export const bezServera = (server, now) => !!server && now - server.at > TICHO_ZARIADENI.serverMin * MIN;

export function ktoMlci(at, now, tichoMin, server) {
    if (now - at <= tichoMin * MIN) return null;
    if (!server || !bezServera(server, now)) return 'zariadenie';
    return server.at === 0 || server.at - at <= tichoMin * MIN ? 'spojenie' : 'zariadenie';
}

export function kedyTicho(at, now, tz) {
    const d = localDateKey(new Date(at), tz);
    const cas = minutesToTimeStr(localMinutes(new Date(at), tz));
    const dnes = localDateKey(now, tz);
    if (d === dnes) return cas;
    return d === addDays(dnes, -1) ? `včera ${cas}` : `${Number(d.slice(8))}. ${Number(d.slice(5, 7))}. ${cas}`;
}

export const ticheNaKarte = (at, now, doma) => doma && now - at < TICHO_ZARIADENI.ukazDni * 1440 * MIN;

export const dlhoTicho = (ms) => (ms < 60 * MIN ? `${Math.max(0, Math.floor(ms / MIN))} min` : `${Math.floor(ms / (60 * MIN))} h`);
