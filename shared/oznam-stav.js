import { PUSH_TEXT } from './config.js';

export const OZNAM_PLNO = `Oznámenia už má ${PUSH_TEXT.maxOdberov} telefónov, viac sa nedá. Najprv ich na niektorom vypni.`;

export function chybaOznamu(stav, T) {
    if (stav === 'plno') return OZNAM_PLNO;
    return stav === 'zakazane' ? T.zakazane : stav === 'chyba' ? T.chyba : '';
}

export function odberZmenaZ(v) {
    if (!v || !Array.isArray(v.odhlas) || !v.volby || typeof v.volby !== 'object') return null;
    const odhlas = v.odhlas.filter(( x) => typeof x === 'string');
    return { odhlas, znacka: typeof v.znacka === 'string' ? v.znacka : null, volby: v.volby };
}

export function poZmeneElektrarne(pred, pecat) {
    if (!pecat) return pred;
    return { odhlas: [...(pred?.odhlas ?? []), pecat], znacka: null, volby: {} };
}
