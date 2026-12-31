import { bojlerStav } from './bojler.js';
import { stupne, vodaTeraz } from './bojler-voda.js';
import { minutesToTimeStr } from './format.js';
import { localDateKey, localMinutes } from './solar.js';

export const TEPLOMER_TEXTS = {
    dovody: {
        bez: 'skript v zásuvke je bez teplomera, skopíruj nový so zapnutým teplomerom',
        heslo: 'teplomer odmieta heslo, skopíruj skript so správnym heslom',
        siet: 'teplomer v sieti neodpovedá, skontroluj adresu a či má prúd',
        snimac: 'teplomer nečíta snímač, skontroluj Add-on a kábel snímača',
        stoji: 'bojler hrial, ale teplota sa nepohla, skontroluj, či snímač nevypadol z puzdra',
        odpoved: 'teplomer poslal nezrozumiteľnú odpoveď',
        'http:429': 'teplomer po zlých heslách zablokoval prihlásenie, skopíruj skript so správnym heslom',
    },
    http: ( kod) => `teplomer vrátil chybu ${kod}`,
    nadpis: 'Teplomer neposiela teplotu',
    stoji: ( t) => `Teplomer ukazuje stále ${t}`,
    od: ( kedy,  dovod) => `od ${kedy} – ${dovod}`,
    neznamy: 'skontroluj adresu a heslo teplomera',
    tlacidlo: 'Opraviť v Nastavení',
    skript: 'Zásuvka doteraz posielala teplotu vody. Skript bez teplomera ju prestane posielať – zapni Mám teplomer v bojleri a vyplň heslo.',
};

export function kedy(at, now, tz) {
    const d = new Date(at);
    const cas = minutesToTimeStr(localMinutes(d, tz));
    if (localDateKey(d, tz) === localDateKey(now, tz)) return cas;
    const [, m, den] = localDateKey(d, tz).split('-');
    return `${Number(den)}. ${Number(m)}. ${cas}`;
}

export function dovodTichaText(b) {
    const T = TEPLOMER_TEXTS;
    const d = b?.vodaTicho ?? '';
    return T.dovody[d] ?? (d.startsWith('http:') ? T.http(d.slice('http:'.length)) : '');
}

export function teplomerVarovanie(b, now, tz) {
    if (!b.voda || vodaTeraz(b, now.getTime()) || bojlerStav(b, now.getTime()) === 'mlci') return null;
    const T = TEPLOMER_TEXTS;
    const stoji = b.vodaTicho === 'stoji';
    const nadpis = stoji ? T.stoji(stupne(b.voda.t)) : T.nadpis;
    return { nadpis, text: T.od(kedy(b.voda.at, now, tz), dovodTichaText(b) || T.neznamy), tlacidlo: stoji ? '' : T.tlacidlo };
}
