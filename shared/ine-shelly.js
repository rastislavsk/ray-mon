import { INE_SHELLY } from './config.js';
import { polite } from './messages-core.js';
import { isObj } from './valid.js';
import { lenPozera } from './zdroje.js';

const cerstve = (at, now) => typeof at === 'number' && Math.abs(now - at) <= INE_SHELLY.platiMin * 60000;

export const ineZ = (raw, now) =>
    isObj(raw) ?  (Object.fromEntries(Object.entries(raw).filter(([, at]) => cerstve(at, now)))) : {};

export function pridajIne(stare, na, now) {
    const ine = ineZ(stare, now);
    return now - (ine[na] ?? 0) < INE_SHELLY.zapisMin * 60000 ? null : { ...ine, [na]: now };
}

const PRE = { bojler: 'bojler', pracka: 'práčku', susicka: 'sušičku', umyvacka: 'umývačku' };

const TEXTY = {
    zasuvka: [
        (co) => `Hlási sa aj iná zásuvka so skriptom pre ${co}. Appka počúva len tú prvú. V druhej zásuvke skript zastav alebo vymaž.`,
        (co) => `Hlási sa aj iná zásuvka so skriptom pre ${co}. Appka počúva len tú prvú. V druhej zásuvke skript zastavte alebo vymažte.`,
    ],
    auto: [
        'Hlási sa aj iné Shelly so skriptom pre auto. Appka počúva len to prvé. V druhom Shelly skript zastav alebo vymaž.',
        'Hlási sa aj iné Shelly so skriptom pre auto. Appka počúva len to prvé. V druhom Shelly skript zastavte alebo vymažte.',
    ],
};

export function ineText(s, id, vlastna = null) {
    const na = vlastna ? `zasuvka:${vlastna.k}` : id === 'bojler' || id === 'auto' ? id : `spotrebic:${id}`;
    if (lenPozera(s.zdroj) || !cerstve(s.ine?.[na], s.now.getTime())) return '';
    const i = polite(s.voice) ? 1 : 0;
    return id === 'auto' ? TEXTY.auto[i] : TEXTY.zasuvka[i](vlastna ? `zásuvku ${vlastna.meno}` : PRE[id]);
}
