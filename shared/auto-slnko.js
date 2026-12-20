import { AUTO_SLNKO, MINUTES_PER_DAY, NABIJACKA_KW } from './config.js';
import { dayCtx, denCtx, freeKw, kmOf } from './mozem-jadro.js';
import { bojlerDna, bojlerInyDen } from './plan-dna.js';
import { hodinaDomu } from './ucenie.js';
import { DATE_RE, isObj } from './valid.js';

export function autoKwh(prebytok) {
    return prebytok.reduce((sum, kw) => (kw >= AUTO_SLNKO.minKw ? sum + Math.min(kw, NABIJACKA_KW) / 60 : sum), 0);
}

function zDna(den, bojler) {
    const free = Array.from({ length: MINUTES_PER_DAY }, (_, m) => freeKw(den, m));
    const boj = bojler(free);
    const kwh = autoKwh(boj ? free.map((kw, m) => kw - boj[m]) : free);
    return { kwh: Math.round(kwh * 10) / 10, km: kmOf(kwh) };
}

export function autoDnes(input, dom = null) {
    const ctx = dayCtx(input);
    return zDna({ ...ctx, nowMin: 0, ...(dom ? { dom } : {}) }, (free) => bojlerDna(ctx, input, free));
}

export function autoDna(input, index, dom) {
    const date = input.forecast.days[index].date;
    const den = { ...denCtx(dayCtx(input), input, index), dom };
    return { ...zDna(den, (free) => bojlerInyDen(input, date, free)), vecer: false };
}

export function domDnes(profil, dni, behy, d, klimaKw = null) {
    const den = dni.find((x) => x.d === d);
    const bezi = behy.filter((z) => z.d === d);
    return profil.map((kw, hod) => {
        const x = den?.h[hod];
        if (!hodinaDomu(x)) return kw;
        if (bezi.some((z) => z.m < (hod + 1) * 60 && z.k > hod * 60)) return kw;
        const bezKlimy = den && den.kd !== undefined && hod >= den.kd;
        return bezKlimy && klimaKw ? Math.round((x[1] + klimaKw[hod]) * 1000) / 1000 : x[1];
    });
}

export function autoKrok(ulozene, { d, nowMin, zapad }) {
    const vecer = nowMin >= zapad + AUTO_SLNKO.vecerMin;
    if (!ulozene || ulozene.d !== d) return vecer ? 'vecer' : 'rano';
    return vecer && !ulozene.vecer ? 'vecer' : null;
}

export function autoDenZ(raw) {
    if (!isObj(raw)) return null;
    const x =  (raw);
    const cislo = ( v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (typeof x.d !== 'string' || !DATE_RE.test(x.d) || !cislo(x.kwh) || !cislo(x.km) || typeof x.vecer !== 'boolean') return null;
    return { d: x.d, kwh:  (x.kwh), km:  (x.km), vecer: x.vecer };
}
