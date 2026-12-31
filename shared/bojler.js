import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { localDateKey, localMinutes } from './solar.js';
import { DATE_RE, isObj } from './valid.js';
import { DOVODY_M2, historiaM2Z, najnizsiaZ } from './bojler-m2.js';

const MIN = 60 * 1000;

export const PAMAT_ZACIATOK = { meranieAt: 0, nad: 0, pod: 0, rele: false, zmenaAt: 0 };

const ID_ZARIADENIA = /^[A-Za-z0-9_-]{1,64}$/;

export function zariadenieBojlera(pripnute, kontaktAt, hlasenie, now) {
    const id = typeof hlasenie.id === 'string' && ID_ZARIADENIA.test(hlasenie.id) ? hlasenie.id : null;
    if (typeof hlasenie.w !== 'number' || !Number.isFinite(hlasenie.w)) return { prijmi: false, pripni: null };
    const ozyvaSa = pripnute !== null && kontaktAt !== null && now - kontaktAt < BOJLER.riadenyHod * 60 * MIN;
    if (ozyvaSa) return { prijmi: id === pripnute, pripni: null };
    if (id === null) return { prijmi: pripnute === null, pripni: null };
    return { prijmi: true, pripni: id === pripnute ? null : id };
}

export function prahyZ(p) {
    const ok = ( v) => typeof v === 'number' && v >= BOJLER.minKw && v <= BOJLER.maxKw;
    if (!isObj(p) || !ok(p.zapKw) || !ok(p.vypKw)) return { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw };
    const { zapKw, vypKw } =  (p);
    return zapKw - vypKw >= BOJLER.medzeraKw - 1e-9 ? { zapKw, vypKw } : { zapKw: BOJLER.zapKw, vypKw: BOJLER.vypKw };
}

export const prebytokBezBojlera = (sietKw, rele, w) => Math.round((sietKw + (rele ? Math.max(0, w) / 1000 : 0)) * 1000) / 1000;

export function zmenaPrikonu(stary, rele, w) {
    if (!stary) return undefined;
    if (hrejeTo(stary) === hrejeTo({ rele, w })) return stary.zmenaPrikonu;
    return { at: stary.kontaktAt, w: stary.rele ? Math.max(0, stary.w) : 0, kw: stary.prebytokKw };
}

export const meranieZaostava = (meranieAt, zmena) =>
    zmena !== undefined && meranieAt > zmena.at && meranieAt < zmena.at + BOJLER.zaostavaMin * 60 * 1000;

export function prebytokPriMerani(sietKw, meranieAt, rele, w, zmena) {
    if (zmena && typeof zmena.kw === 'number' && (meranieAt <= zmena.at || meranieZaostava(meranieAt, zmena))) return zmena.kw;
    return zmena && meranieAt <= zmena.at ? prebytokBezBojlera(sietKw, true, zmena.w) : prebytokBezBojlera(sietKw, rele, w);
}

export function rozhodni(pamat, v) {
    const zmenaAt = v.rele === pamat.rele ? pamat.zmenaAt : v.now;
    const stare = v.sietKw === null || v.now - v.meranieAt > BOJLER.tichoMin * MIN;
    if (stare) return vysledok(v.rucne ? v.rele : nasiluZ(v), { ...pamat, rele: v.rele, zmenaAt, nad: 0, pod: 0 }, v, null);
    const prebytokKw = prebytokBezBojlera( (v.sietKw), v.rele, v.w);
    const nove = v.meranieAt !== pamat.meranieAt;
    const nad = nove ? (prebytokKw >= v.prahy.zapKw - 1e-9 ? pamat.nad + 1 : 0) : pamat.nad;
    const pod = nove ? (prebytokKw < v.prahy.vypKw - 1e-9 ? pamat.pod + 1 : 0) : pamat.pod;
    const p = { meranieAt: v.meranieAt, nad, pod, rele: v.rele, zmenaAt };
    const zapni = v.rucne ? v.rele : nasiluZ(v) || (smieZPrebytku(v) && zapnut(p, v.rele, v.now - zmenaAt));
    return vysledok(zapni, p, v, prebytokKw);
}

const smieZPrebytku = (v) => !v.nahriata && (!v.poTermine || (v.rele && v.w >= BOJLER.hotovoW));

const nasiluZ = (v) => !v.rucne && !v.nahriata && !!v.nasilu;

const zapnut = (p, rele, odZmeny) =>
    rele
        ? !(p.pod >= BOJLER.potvrdenia && odZmeny >= BOJLER.minChodMin * MIN)
        : p.nad >= BOJLER.potvrdenia && odZmeny >= BOJLER.minPauzaMin * MIN;

function vysledok(zapni, p, v, prebytokKw) {
    const pamat = zapni === v.rele ? p : { ...p, rele: zapni, zmenaAt: v.now, nad: 0, pod: 0 };
    return { zapni, pamat, prebytokKw };
}

export function zaznamenaj(den, v) {
    const kluc = localDateKey(v.now, v.tz);
    const min = localMinutes(v.now, v.tz);
    const t = v.now.getTime();
    const dnes = den !== null && den.den === kluc;
    const behy = behyDna(den, dnes, v);
    let aktivny = behy.find((b) => b.do === null);
    const cas = aktivny && den ? Math.min(t - den.posledneAt, BOJLER.tichoMin * MIN) / (60 * MIN) : 0;
    if (v.rele && !aktivny) {
        aktivny = novyBeh(min, v.energiaWh);
        behy.push(aktivny);
    }
    const hreje = v.rele && v.w >= BOJLER.hotovoW;
    const predtym = dnes ?  (den).hotovo : null;
    if (aktivny && hreje) aktivny = dalsiOhrev(behy, aktivny, predtym, min);
    if (aktivny) zapocitaj(aktivny, v, cas, hreje, min);
    return {
        den: kluc,
        behy,
        hotovo: kedyHotovo(predtym, hreje, v.rele, aktivny, min),
        posledneAt: t,
    };
}

function kedyHotovo(predtym, hreje, rele, beh, min) {
    if (hreje) return null;
    return predtym ?? (rele && beh && beh.wh > 0 ? min : null);
}

function dalsiOhrev(behy, beh, hotovo, min) {
    if (hotovo === null || hotovo < beh.od) return beh;
    beh.do = hotovo;
    const novy = novyBeh(min, beh.e0 + beh.wh);
    behy.push(novy);
    return novy;
}

export const posunDen = (den, posun) =>
    den && posun ? { ...den, behy: den.behy.map((b) => (b.do === null ? { ...b, e0: b.e0 + posun } : b)) } : den;

const novyBeh = (od, e0) => ({ od, do: null, wh: 0, whSiet: 0, e0, hrejeMin: 0, q: [] });

function behyDna(den, dnes, v) {
    if (!den) return [];
    if (dnes) return den.behy.map((b) => ({ ...b }));
    return den.behy.some((b) => b.do === null) && v.rele ? [novyBeh(0, v.energiaWh)] : [];
}

function zapocitaj(beh, v, cas, hreje, min) {
    const wh = Math.max(0, v.energiaWh - beh.e0);
    const slnkoW = v.slnkoKw === null ? 0 : v.slnkoKw * 1000;
    const siet = v.rele ? Math.max(0, Math.max(0, v.w) - slnkoW) * cas : 0;
    if (cas > 0) pripocitajQ(beh, Math.max(beh.od, min - 1), wh - beh.wh, siet);
    beh.wh = wh;
    beh.whSiet += siet;
    beh.hrejeMin += hreje ? cas * 60 : 0;
    if (!v.rele) beh.do = min;
}

function pripocitajQ(beh, min, wh, siet) {
    if (!beh.q) return;
    const i = Math.floor(min / BOJLER.qMin) - Math.floor(beh.od / BOJLER.qMin);
    const q = beh.q.map((x) =>  ([...x]));
    while (q.length <= i) q.push([0, 0]);
    q[i] = [q[i][0] + Math.max(0, wh), q[i][1] + siet];
    beh.q = q;
}

export function bojlerStav(b, now) {
    if (now - b.kontaktAt > BOJLER.tichoMin * MIN) return 'mlci';
    if (!b.rele) return b.rucne ? 'vypnuty' : b.nahriata ? 'hotovo' : 'caka';
    return b.w >= BOJLER.hotovoW ? 'hreje' : 'hotovo';
}

const hrejeTo = (b) => b.rele && b.w >= BOJLER.hotovoW;

export function zmenaOhrevu(stary, novy) {
    const zastavilaHranica = (s, n) => (!n.rucne && n.nahriata && !s.nahriata ? (n.hranica ?? null) : null);
    if (!stary || hrejeTo(stary) === hrejeTo(novy)) return null;
    const zapol = hrejeTo(novy);
    const rele = zapol ? stary.rele : novy.rele;
    const ticho = novy.kontaktAt - stary.kontaktAt > BOJLER.tichoMin * MIN;
    const hranica = zapol ? null : zastavilaHranica(stary, novy);
    const termin = zapolTermin(stary, novy, rele);
    const rucne = novy.rucne || stary.rucne;
    const dovod = termin !== null ? (novy.m2 ? 'plan' : 'termin') : dovodPravidiel({ rele, zapol, ticho, rucne, hranica });
    return { zapol, kw: novy.prebytokKw, hranica, ...dovodM2(stary, novy, dovod, termin) };
}

function dovodM2(stary, novy, dovod, termin) {
    if (dovod !== 'appka' || !novy.m2) return { dovod, termin };
    const d = hrejeTo(novy) ? dovodZapnutia(stary, novy) : dovodVypnutia(stary, novy);
    if (d === 'najnizsia' || d === 'najnizsiaKoniec') return { dovod: d, termin, najnizsia: novy.m2.najnizsiaC };
    if (d === 'planKoniec') return { dovod: d, termin: novy.termin?.od ?? null };
    if (d === 'hranica') return { dovod: d, termin, hranica: novy.m2.slnkoC };
    return { dovod: d, termin };
}

function dovodZapnutia(stary, novy) {
    const d = stary.m2?.dovod;
    if ((d ?? novy.m2?.dovod) === 'najnizsia') return 'najnizsia';
    if (d === undefined || d === 'slnko') return 'appka';
    return d === 'plan' ? 'plan' : 'neznamy';
}

const HREJE_M2 = ['plan', 'slnko', 'najnizsia'];

const coHrialo = (stary, novy) => stary.m2?.hrialo ?? novy.m2?.hrialo ?? null;

const naStrope = (b) => !!b.voda && !!b.m2 && b.voda.t >= b.m2.slnkoC;

function dovodVypnutia(stary, novy) {
    const d = stary.m2?.dovod;
    if ([d, novy.m2?.dovod].includes('vt')) return 'draha';
    if (d === 'plny' || d === 'hranica') return 'nahriata';
    const hrialo = coHrialo(stary, novy);
    if (hrialo === 'slnko' && naStrope(novy)) return 'hranica';
    if (HREJE_M2.includes(d)) return 'neznamy';
    if (hrialo === 'najnizsia' && novy.vodaTicho === 'stoji') return 'teplomer';
    return koniecOhrevu(hrialo, !!stary.termin?.nasilu, d === undefined);
}

function koniecOhrevu(hrialo, nasilu, starsi) {
    if (hrialo === 'najnizsia') return 'najnizsiaKoniec';
    if (hrialo === 'plan' || hrialo === 'rucne' || nasilu) return 'planKoniec';
    return hrialo === 'slnko' || starsi ? 'appka' : 'neznamy';
}

function dovodPravidiel({ rele, zapol, ticho, rucne, hranica }) {
    if (rele) return 'termostat';
    if (!zapol && ticho) return 'spojenie';
    if (rucne) return 'rucne';
    return hranica !== null ? 'hranica' : 'appka';
}

const zapolTermin = (stary, novy, rele) => (hrejeTo(novy) && !rele && !novy.rucne && stary.termin?.nasilu ? stary.termin.min : null);

export function suctyDna(den) {
    const wh = den.behy.reduce((a, b) => a + b.wh, 0);
    const whSiet = Math.min(
        wh,
        den.behy.reduce((a, b) => a + b.whSiet, 0),
    );
    const min = Math.round(den.behy.reduce((a, b) => a + b.hrejeMin, 0));
    return { zapnuti: den.behy.length, min, slnkoKwh: (wh - whSiet) / 1000, sietKwh: whSiet / 1000 };
}

export function bojlerInfoZ(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    if (!num(o.kontaktAt) || typeof o.rele !== 'boolean' || !num(o.w)) return null;
    const prebytokKw = num(o.prebytokKw) ?  (o.prebytokKw) : null;
    return {
        kontaktAt:  (o.kontaktAt),
        rele: o.rele,
        w:  (o.w),
        prebytokKw,
        prahy: prahyZ(o.prahy),
        den: denZ(o.den),
        rucne: o.rucne === true,
        ...vodaZ(o.voda, o.teploty),
        ...(typeof o.vodaTicho === 'string' ? { vodaTicho: o.vodaTicho } : {}),
        ...(typeof o.hranica === 'number' ? { hranica: o.hranica } : {}),
        ...(o.nahriata === true ? { nahriata: true } : {}),
        ...dniZ(o.dni),
        ...terminInfoZ(o.termin),
        ...m2Z(o.m2),
        ...(Array.isArray(o.historia) && o.historia.length ? { historia: historiaM2Z(o.historia) } : {}),
    };
}

function m2Z(raw) {
    if (!isObj(raw)) return {};
    const o =  (raw);
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    if (!num(o.pct) || !num(o.plnyWh) || !num(o.slnkoC) || !num(o.dni)) return {};
    const udalosti = udalostiZ;
    return {
        m2: {
            pct:  (o.pct),
            plnyWh:  (o.plnyWh),
            rezim: o.rezim === 'ucenie' ? 'ucenie' : 'istota',
            slnkoC:  (o.slnkoC),
            najnizsiaC: najnizsiaZ(o.najnizsiaC) ?? BOJLER_M2.najnizsiaC,
            stvrte: Array.isArray(o.stvrte)
                ? o.stvrte.filter((q) => Number.isInteger(q) && q >= 0 && q < MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin)
                : [],
            odbery:  (udalosti(o.odbery)),
            dalsi: dalsiZ(o.dalsi),
            prac:  (udalosti(o.prac)),
            vik:  (udalosti(o.vik)),
            dni:  (o.dni),
            dniVik: num(o.dniVik) ?  (o.dniVik) : 0,
            ...(DOVODY_M2.includes( (o.dovod))
                ? { dovod:  (o.dovod) }
                : {}),
            ...hlaskyM2Z(o),
            ...(DOVODY_M2.includes( (o.hrialo))
                ? { hrialo:  (o.hrialo) }
                : {}),
        },
    };
}

function dalsiZ(d) {
    if (!isObj(d) || typeof d.min !== 'number' || typeof d.wh !== 'number' || !Number.isFinite(d.min) || !Number.isFinite(d.wh))
        return null;
    return {
        min: d.min,
        wh: d.wh,
        zajtra: d.zajtra === true,
        ...(typeof d.pct === 'number' && Number.isFinite(d.pct) ? { pct: d.pct } : {}),
    };
}

function hlaskyM2Z(o) {
    return {
        ...stvrteZ('slnecne', o.slnecne),
        ...stvrteZ('zajtraStvrte', o.zajtraStvrte),
        ...(typeof o.navyse === 'boolean' ? { navyse: o.navyse } : {}),
        ...(typeof o.dohrev === 'boolean' ? { dohrev: o.dohrev } : {}),
        ...(typeof o.terminPct === 'number' && Number.isFinite(o.terminPct) ? { terminPct: o.terminPct } : {}),
    };
}

function stvrteZ(kluc, a) {
    if (!Array.isArray(a)) return {};
    const n = MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin;
    return  ({ [kluc]: a.filter((q) => Number.isInteger(q) && q >= 0 && q < n) });
}

function udalostiZ(a) {
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    if (!Array.isArray(a)) return [];
    return a
        .filter((u) => isObj(u) && num(u.od) && num(u.do) && num(u.wh) && num(u.f))
        .map((u) => ({ od: u.od, do: u.do, wh: u.wh, f: u.f }));
}

function terminInfoZ(raw) {
    if (!isObj(raw)) return {};
    const t =  (raw);
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    const minuta = ( v) => (num(v) ?  (v) : null);
    const zdroje =  (['naucena', 'objem', 'odhad']);
    if (!num(t.min) || !num(t.rychlost) || !zdroje.includes( (t.zdroj))) return {};
    const stvrte = Array.isArray(t.stvrte)
        ? t.stvrte.filter((q) => Number.isInteger(q) && q >= 0 && q < MINUTES_PER_DAY / BOJLER_TERMIN.stvrtMin)
        : [];
    return {
        termin: {
            min:  (t.min),
            objem: minuta(t.objem),
            rychlost:  (t.rychlost),
            zdroj:  (t.zdroj),
            najneskor: minuta(t.najneskor),
            stvrte,
            od: minuta(t.od),
            dohreje: minuta(t.dohreje),
            nasilu: t.nasilu === true,
            nestihla: t.nestihla === true,
            hotova: t.hotova === true,
        },
    };
}

function dniZ(raw) {
    if (!Array.isArray(raw)) return {};
    const num = ( v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const dni = raw.flatMap((x) => {
        if (!isObj(x) || typeof x.d !== 'string' || !DATE_RE.test(x.d) || !num(x.wh)) return [];
        return [{ d: x.d, wh:  (x.wh), ...(num(x.ws) ? { ws:  (x.ws) } : {}) }];
    });
    return { dni };
}

export function simulujBojler(free, b, { nowMin, now, dnes, potrebaWh, kw, krokMin }) {
    const odber = free.map(() => 0);
    const zostava = zostavaBojlera(b, now, dnes, potrebaWh);
    if (zostava === null) return { odber, zapne: null, dohreje: null, nahriaty: true };
    const hreje = bojlerStav(b, now) === 'hreje';
    const prikon = hreje ? b.w / 1000 : kw;
    const zasuvka = { rele: hreje, pamat: { ...PAMAT_ZACIATOK, rele: hreje, zmenaAt: -Infinity } };
    let ostava = zostava;
    let zapne =  (null);
    for (let m = nowMin; m < free.length; m += krokMin) {
        const predtym = zasuvka.rele;
        if (!b.rucne) krokZasuvky(zasuvka, (free[m] ?? 0) - (predtym ? prikon : 0), prikon, m, b);
        if (zasuvka.rele && !predtym && zapne === null) zapne = m;
        if (!zasuvka.rele) continue;
        odber.fill(prikon, m, m + krokMin);
        ostava -= (prikon * 1000 * krokMin) / 60;
        if (ostava <= 0) return { odber, zapne, dohreje: Math.min(m + krokMin, free.length), nahriaty: false };
    }
    return { odber, zapne, dohreje: null, nahriaty: false };
}

function zostavaBojlera(b, now, dnes, potrebaWh) {
    if (b.termin?.hotova) return null;
    const stav = bojlerStav(b, now);
    const den = b.den && b.den.den === dnes ? b.den : null;
    const zostava = potrebaWh - (den ? den.behy.reduce((sum, x) => sum + x.wh, 0) : 0);
    const nahriaty = stav === 'hotovo' || (stav !== 'hreje' && den?.hotovo != null) || zostava <= 0;
    return nahriaty ? null : zostava;
}

function krokZasuvky(z, sietKw, prikon, m, b) {
    const t = m * MIN;
    const r = rozhodni(z.pamat, {
        rele: z.rele,
        w: z.rele ? prikon * 1000 : 0,
        sietKw,
        meranieAt: t,
        now: t,
        prahy: b.prahy,
        nasilu: b.m2 ? b.m2.stvrte.includes(Math.floor(m / BOJLER_TERMIN.stvrtMin)) : nasiluV(b.termin, m),
        poTermine: !b.m2 && b.termin !== undefined && m >= b.termin.min,
    });
    z.pamat = r.pamat;
    z.rele = r.zapni;
}

function nasiluV(t, m) {
    if (!t || t.hotova) return false;
    if (t.nasilu || t.nestihla) return true;
    if (m >= t.min) return false;
    return (t.najneskor !== null && m >= t.najneskor) || t.stvrte.includes(Math.floor(m / BOJLER_TERMIN.stvrtMin));
}

function vodaZ(voda, teploty) {
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    const v = isObj(voda) ?  (voda) : {};
    const body = Array.isArray(teploty) ? teploty.filter((b) => Array.isArray(b) && b.length === 2 && b.every(num)) : [];
    return {
        ...(num(v.t) && num(v.at) ? { voda: { t:  (v.t), at:  (v.at) } } : {}),
        ...(body.length ? { teploty:  (body) } : {}),
    };
}

function denZ(raw) {
    if (!isObj(raw)) return null;
    const d =  (raw);
    const num = ( v) => typeof v === 'number' && Number.isFinite(v);
    if (typeof d.den !== 'string' || !Array.isArray(d.behy) || !num(d.posledneAt)) return null;
    const behy = d.behy
        .filter((b) => isObj(b) && num(b.od) && (b.do === null || num(b.do)) && num(b.wh) && num(b.whSiet) && num(b.e0) && num(b.hrejeMin))
        .map((b) => {
            const { q, ...beh } = b;
            const ok = Array.isArray(q) && q.every((x) => Array.isArray(x) && x.length === 2 && x.every(num));
            return ok ? { ...beh, q } : beh;
        });
    return {
        den: d.den,
        behy:  (behy),
        hotovo: num(d.hotovo) ?  (d.hotovo) : null,
        posledneAt:  (d.posledneAt),
    };
}
