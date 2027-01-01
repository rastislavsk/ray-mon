import { installedKw, TYPICAL_PLANT } from './config.js';
import { pvFreshness } from './hero-model.js';
import { mozemGuessText, mozemOfflineText } from './messages-core.js';
import { mozemModel } from './mozem.js';

export function pvStatus({ now, site, pv, zdroj, pokusAt, server }) {
    if (!zdroj || !pv) return { ok: false, since: null };
    const fresh = pvFreshness({ now, pv, site, pokusAt, server });
    return { ok: !fresh.stale, since: fresh.stale ? fresh.time : null };
}

export function mozemSkyModel(input, { online = true, voice = 'drzy', devices, ranna = null } = {}) {
    if (input.known === 'nic') return { ask: true, ...emptyCard() };
    const m = mozemModel(input, { voice, devices, ranna });
    const f = m.facts;
    const offline = m.state === 'offline';
    return {
        ask: false,
        state: m.state,
        word: m.word,
        lead: offline ? offlineLead(input, online, voice) : m.hero.lead,
        day: m.day,
        den: m.den,
        window: f ? f.window : null,
        retry: offline,
        guess: m.estimate ? mozemGuessText(installedKw(TYPICAL_PLANT), voice) : '',
        list: m.list,
        items: m.items,
        groups: m.groups,
        plan: m.plan,
    };
}

export function offlineLead(input, online, voice = 'drzy') {
    const pv = pvStatus(input);
    return mozemOfflineText({ online, zdroj: !!input.zdroj, pvOk: pv.ok, pvSince: pv.since }, voice);
}

function emptyCard() {
    return {
        state:  ('bezpanelov'),
        word: '',
        lead: '',
        day:  (null),
        den:  (null),
        window:  (null),
        retry: false,
        guess: '',
        list: null,
        items:  ([]),
        groups:  ([]),
        plan:  (null),
    };
}

