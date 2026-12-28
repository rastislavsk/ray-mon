import { MOZEM_ITEMS, PLAN_DNA } from './config.js';
import { isObj } from './valid.js';

export const DOMA_DEVICES = [...MOZEM_ITEMS.filter((i) => i.device).map((i) => i.id), 'klima', 'svetlo', 'izba', 'vonku', 'zasuvky'];

const DOMA_VERZIA = 2;

export const domaDefault = () => [...PLAN_DNA.devices, 'auto'];

function devicesOf(list) {
    if (!Array.isArray(list)) return null;
    return [...new Set(list.map(String).filter((d) => DOMA_DEVICES.includes(d)))];
}

function jsonOf(raw) {
    try {
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function parseDoma(raw, klimaAdresa = false) {
    const v = jsonOf(raw);
    const devices = (isObj(v) && devicesOf(v.devices)) || domaDefault();
    const stara = !isObj(v) || v.v !== DOMA_VERZIA;
    return stara && klimaAdresa && !devices.includes('klima') ? [...devices, 'klima'] : devices;
}

export function domaPoskodena(raw) {
    const v = jsonOf(raw);
    return raw !== null && !(isObj(v) && Array.isArray(v.devices));
}

export function domaZOznameni(rawOznamenia) {
    const v = jsonOf(rawOznamenia);
    return isObj(v) ? devicesOf(v.devices) : null;
}

export const domaToStored = (devices) => ({ devices: [...devices], v: DOMA_VERZIA });

export const prepniSpotrebic = (devices, id) => (devices.includes(id) ? devices.filter((d) => d !== id) : [...devices, id]);
