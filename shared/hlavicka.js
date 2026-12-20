import { bodkaMerania, stavMerania } from './hero-model.js';
import { pripojenieText, stavMeraniaSlovo, stavMeraniaText } from './messages-core.js';
import { zdrojText } from './zdroje.js';

const BEZ_CASU = {
    neprislo: { status: 'meranie nedostupné', toneText: '' },
    odhad: { status: 'odhad z predpovede', toneText: '' },
};

const TONE_TEXT = { live: 'živé meranie', stale: 'meranie zastarané' };
const ZIVE = TONE_TEXT.live;

export function hlavickaModel(s, voice = 'drzy') {
    const place = s.site.name;
    const off = ( status) => ({
        place,
        setup: false,
        status,
        tone:  ('off'),
        toneText: '',
        tip: null,
    });
    if (s.known !== 'elektraren') return { ...off(''), setup: true };
    if (s.loading) return off('');
    if (!s.pv && !s.forecast) return off('bez dát');
    const stav = stavMerania(s);
    const tip = { ...stavMeraniaText(stav, voice), znova: stav.druh === 'znova' };
    const tone = bodkaMerania(stav);
    if (stav.druh === 'znova' && stav.neplati)
        return { place, setup: false, status: stav.neplati.hlavicka, tone, toneText: stav.neplati.tone, tip };
    if (tone !== 'odhad') {
        const slovo = stavMeraniaSlovo(stav);
        const status = `${stav.cas} · ${slovo || ZIVE}`;
        return { place, setup: false, tone, status, toneText: slovo ? TONE_TEXT[tone] : '', tip };
    }
    return { place, setup: false, tone, ...BEZ_CASU[stav.druh === 'neprislo' ? 'neprislo' : 'odhad'], tip };
}

export function stavRiadok(h, teraz) {
    if (h.setup || !h.status) return null;
    if (teraz.preview) return { text: teraz.source, tone: 'nahlad', toneText: '', tip: null };
    return { text: h.status, tone: h.tone, toneText: h.toneText, tip: h.tip };
}

export function pripojenieBublina(s) {
    if (!s.caka || !s.zdroj) return null;
    const druh = stavMerania(s).druh;
    if (druh !== 'zive' && (druh !== 'spi' || s.caka === 'obnovene')) return null;
    return pripojenieText(druh, zdrojText(s.zdroj), s.caka);
}

export function obnovaMerania(pred, teraz) {
    const ten = pred.zdroj && pred.zdroj.sposob === teraz.zdroj?.sposob && pred.zdroj.nazov === teraz.zdroj.nazov;
    if (!ten || pred.loading || !pred.pokusAt) return false;
    const bolo = stavMerania(pred).druh;
    return (bolo === 'zastarane' || bolo === 'neprislo') && stavMerania(teraz).druh === 'zive';
}
