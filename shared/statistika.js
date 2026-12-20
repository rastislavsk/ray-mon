import { installedKw } from './config.js';
import { kwpText } from './format.js';
import { voiceTexts } from './messages.js';
import { offlineLead } from './mozem-sky.js';
import { summaryModel } from './summary.js';

export function statistikaModel(input, period, { online = true, voice = 'drzy' } = {}) {
    const STATISTIKA_TEXTS = voiceTexts(voice).STATISTIKA_TEXTS;
    const base = {
        kind:  ('ok'),
        sub: '',
        retry: false,
        summary:  (null),
        measure:  (null),
        prices: false,
    };
    if (input.known === 'nic') return { ...base, kind:  ('ask') };
    if (input.known === 'poloha') return { ...base, kind:  ('setup'), sub: STATISTIKA_TEXTS.setupSub };
    const s = summaryModel(input, period, voice);
    if (s.status === 'loading') return { ...base, kind:  ('loading'), sub: STATISTIKA_TEXTS.loading };
    if (!input.pv && !input.forecast)
        return { ...base, kind:  ('offline'), sub: offlineLead(input, online, voice), retry: true };
    return {
        ...base,
        sub: kwpText(installedKw(input.plant)),
        summary: s.kind === 'none' ? null : s,
        measure: s.kind === 'live' ? null : s.status === 'offline' ?  ('off') :  ('ask'),
        prices: !s.priced,
    };
}

