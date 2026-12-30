import { menicStoji } from './chart-model.js';
import { HISTORIA, HOUSE_BASE_KW, KLIMA_STROJ, MOZEM_ITEMS, PLAN_ZIVE, UCENIE, UCENIE_KLIMA, ZASUVKY } from './config.js';
import { addDays } from './solar.js';
import { DATE_RE, isObj } from './valid.js';

const orez = (x, [od, po]) => Math.min(po, Math.max(od, x));
const r3 = (x) => Math.round(x * 1000) / 1000;
const r2 = (x) => Math.round(x * 100) / 100;
const cislo = (x) => typeof x === 'number' && Number.isFinite(x);

function median(a) {
    const s = [...a].sort((x, y) => x - y);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}

export const triedaOblacnosti = (pct) => (pct < UCENIE.oblacnost[0] ? 0 : pct < UCENIE.oblacnost[1] ? 1 : 2);
const pasmoTeploty = (c) => (c < UCENIE.teploty[0] ? 0 : c < UCENIE.teploty[1] ? 1 : 2);
export const vikend = (d) => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());

const vahaDna = (today, d) => 2 ** (-(Date.parse(today) - Date.parse(d)) / 86400000 / UCENIE.polcasDni);

function tabulka() {
    return { w: 0, x: 0, n: 0 };
}

export function naucene({ dni, snimky, behy, today, od, klima = [], vonku, zasuvky = [] }) {
    const zaciatok = addDays(today, -HISTORIA.dni);
    const platny = ( d) => d < today && d >= zaciatok && (!od || d >= od);
    const oprava = [0, 1, 2].map(() => Array.from({ length: 24 }, tabulka));
    const dom = { prac: Array.from({ length: 24 }, tabulka), vik: Array.from({ length: 24 }, tabulka) };
     const bojler = [];
     const pouzite = new Set();
    const domDni = [];
    const kDni = new Map(klima.map((k) => [k.d, k]));
    const platne = dni.filter((x) => platny(x.d));
    const ciste = ( w) => w.kd !== undefined || !!kDni.get(w.d)?.h;
    const prisne = klima.length > 0 && platne.filter(ciste).length >= UCENIE.minDni;
    for (const w of platne) {
        const vaha = vahaDna(today, w.d);
        const s = snimky.find((x) => x.d === w.d) ?? null;
        const domW = domBezKlimy(w, kDni.get(w.d), prisne);
        const domN = domDna(vikend(w.d) ? dom.vik : dom.prac, w, behy, vaha, domW);
        domDni.push({ d: w.d, vaha: vaha * Math.sign(domN) });
        if (w.b) bojler.push({ wh: w.b.wh, t: s?.t ?? null });
        if (opravaDna(oprava, w, s, vaha) + domN > 0 || w.b) pouzite.add(w.d);
    }
    const priemer = ( p,  inak,  rozsah) =>
        p.n >= UCENIE.minDni ? r3(orez(p.x / p.w, rozsah)) : inak;
    return {
        verzia: UCENIE.verzia,
        dni: pouzite.size,
        od,
        oprava: oprava.map((riadok) => riadok.map((p) => priemer(p, 1, UCENIE.oprava))),
        dom: {
            prac: dom.prac.map((p) => priemer(p, HOUSE_BASE_KW, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax])),
            vik: dom.vik.map((p) => priemer(p, HOUSE_BASE_KW, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax])),
        },
        bojler: potrebaZDni(bojler),
        klima: nauceneKlimy(
            klima.filter((k) => platny(k.d)),
            snimky,
            { vonku, platny, today },
        ),
        zasuvky: zasuvky.flatMap((z) => nauceneZasuvky(z, platny, today, domDni)),
    };
}

function nauceneZasuvky(z, platny, today, domDni) {
    const cele = z.dni.filter((x) => x.d > z.zac && platny(x.d) && x.h.length === 24);
    if (cele.length < ZASUVKY.ucenieDni) return [];
    const meral = new Set(cele.map((x) => x.d));
    const profil = (vik) => {
        const dni = cele.filter((x) => vikend(x.d) === vik);
        const w = dni.reduce((s, x) => s + vahaDna(today, x.d), 0);
        return w > 0
            ? Array.from({ length: 24 }, (_, h) => r3(dni.reduce((s, x) => s + vahaDna(today, x.d) * x.h[h], 0) / w / 1000))
            : null;
    };
    const podiel = (vik) => {
        const dni = domDni.filter((x) => vikend(x.d) === vik);
        const w = dni.reduce((s, x) => s + x.vaha, 0);
        return w > 0 ? r3(dni.filter((x) => meral.has(x.d)).reduce((s, x) => s + x.vaha, 0) / w) : 0;
    };
    const prac = profil(false);
    const vik = profil(true);
    const nic = Array.from({ length: 24 }, () => 0);
    return [
        { k: z.k, dni: cele.length, prac: prac ?? vik ?? nic, vik: vik ?? prac ?? nic, podiel: { prac: podiel(false), vik: podiel(true) } },
    ];
}

function domBezKlimy(w, k, prisne) {
    return (hod, kw) => {
        if (w.kd !== undefined && hod >= w.kd) return kw;
        if (k?.h) return Math.max(0, kw - k.h[hod] / 1000);
        return prisne ? null : kw;
    };
}

function stroj(t) {
    const tab = KLIMA_STROJ.tabulka;
    if (t <= tab[0][0]) return [tab[0][1], tab[0][2]];
    for (let i = 1; i < tab.length; i++) {
        const [t1, q1, p1] = tab[i];
        if (t <= t1) {
            const [t0, q0, p0] = tab[i - 1];
            const k = (t - t0) / (t1 - t0);
            return [q0 + (q1 - q0) * k, p0 + (p1 - p0) * k];
        }
    }
    const posledny = tab[tab.length - 1];
    return [posledny[1], posledny[2]];
}

function strojPri(t, maxW) {
    const [q, p] = stroj(t);
    const cop = (q / p) * KLIMA_STROJ.copPomer;
    return { cop, strop: Math.max((q * KLIMA_STROJ.stropPomer) / cop, maxW / 1000) };
}

function kurenieHodiny(k, t, teff) {
    const { cop, strop } = strojPri(t, k.maxW);
    return Math.min((k.ua * Math.max(0, k.zaklad - teff)) / cop, strop);
}

function pamatDna(pred, den) {
    let y = pred ?? den.priemer;
    return den.hod.map((t) => (y += (t - y) / UCENIE_KLIMA.pamatH));
}

function pamateDni(teploty) {
     const pamate = new Map();
     let koniec = null;
    for (const [d, t] of teploty) {
        const p = pamatDna(pamate.get(addDays(d, -1))?.[23] ?? null, t);
        pamate.set(d, p);
        koniec = [d, r2(p[23])];
    }
    return { pamate, koniec };
}

function maxHodina(hodiny) {
    const naj = [0, 0];
    for (const h of hodiny)
        for (const x of h ?? [])
            if (x > naj[0]) [naj[0], naj[1]] = [x, naj[0]];
            else if (x > naj[1]) naj[1] = x;
    return naj[1];
}

const denZHodin = (h, priemer, posun) => ({ priemer: priemer + posun, hod: h.map((x) => (x ?? priemer) + posun) });

function zTeplomera(v) {
    const h = v?.t.filter(cislo) ?? [];
    return v && h.length >= UCENIE_KLIMA.minHodin ? denZHodin(v.t, h.reduce((a, b) => a + b, 0) / h.length, 0) : null;
}

const zCidla = (k) =>
    k && k.t !== null && k.n >= UCENIE_KLIMA.minBodov ? denZHodin(k.th ?? Array.from({ length: 24 }, () => null), k.t, 0) : null;

function rozdielZdrojov(dni, a, b, today) {
    let [w, x, n] = [0, 0, 0];
    for (const d of dni) {
        const [ta, tb] = [a(d), b(d)];
        if (!cislo(ta) || !cislo(tb)) continue;
        w += vahaDna(today, d);
        x += vahaDna(today, d) * (ta - tb);
        n++;
    }
    return n >= UCENIE.minDni ? orez(x / w, UCENIE_KLIMA.oprava) : null;
}

function teplotyDni(klima, snimky, vonku, today) {
    const dni = [...new Set([...klima, ...vonku].map((x) => x.d))].filter((d) => d < today).sort();
    const cidlo = new Map(klima.map((k) => [k.d, zCidla(k)]));
    const teplomer = new Map(vonku.map((v) => [v.d, zTeplomera(v)]));
    const snimka = new Map(snimky.map((x) => [x.d, x.t]));
    const sTeplomerom = dni.filter((d) => teplomer.get(d)).length >= UCENIE.minDni;
    const mierka = sTeplomerom ? teplomer : cidlo;
    const priemer = ( m) => ( d) => m.get(d)?.priemer;
    const oprava = rozdielZdrojov(dni, priemer(mierka), (d) => snimka.get(d), today) ?? 0;
    const posunCidla = sTeplomerom ? rozdielZdrojov(dni, priemer(teplomer), priemer(cidlo), today) : null;
    const zJednotky = ( c) =>
        c && posunCidla !== null && denZHodin(c.hod, c.priemer, posunCidla);
    const zoSnimky = ( s) => cislo(s) && denZHodin(Array(24).fill(s), s, oprava);
     const teploty = new Map();
    for (const d of dni) {
        const den = mierka.get(d) || zJednotky(cidlo.get(d)) || zoSnimky(snimka.get(d));
        if (den) teploty.set(d, den);
    }
    return { teploty, oprava };
}

function najlepsiZaklad(body, maxW) {
    const K = UCENIE_KLIMA;
     const od = [0];
     const pri = new Map();
    const strojT2 = ( t2) => pri.get(t2) ?? pri.set(t2, strojPri(t2 / 2, maxW)).get(t2);
     const sk = [[], [], []];
    for (const b of body) {
         const skupiny = new Map();
        for (const [h, th] of b.hod.entries()) {
            const t2 = Math.round(th * 2);
            const [n, p] = skupiny.get(t2) ?? [0, 0];
            skupiny.set(t2, [n + 1, p + b.pamat[h]]);
        }
        for (const [t2, [n, p]] of skupiny) {
            const s =  (strojT2(t2));
            sk[0].push(p / n);
            sk[1].push(n / s.cop);
            sk[2].push(n * s.strop);
        }
        od.push(sk[0].length);
    }
    const [teff, ncop, nstrop] = sk.map((x) => Float64Array.from(x));
    const skus = (z) => {
        let xx = 0;
        let xy = 0;
        for (let j = 0; j < body.length; j++) {
            let fx = 0;
            for (let i = od[j]; i < od[j + 1]; i++) if (z > teff[i]) fx += (z - teff[i]) * ncop[i];
            xx += body[j].vaha * fx * fx;
            xy += body[j].vaha * fx * body[j].kur;
        }
        const ua = xx > 0 ? orez(xy / xx / 1000, [0, K.maxUa]) : 0;
        let chyba = 0;
        for (let j = 0; j < body.length; j++) {
            let kw = 0;
            for (let i = od[j]; i < od[j + 1]; i++) if (z > teff[i]) kw += Math.min(ua * (z - teff[i]) * ncop[i], nstrop[i]);
            chyba += body[j].vaha * (body[j].kur - kw * 1000) ** 2;
        }
        return { ua, zaklad: z, chyba };
    };
    let naj = skus(K.zaklad[1]);
    for (let z = K.zaklad[0]; z < K.zaklad[1]; z += 4 * K.zakladKrok) {
        const x = skus(z);
        if (x.chyba < naj.chyba) naj = x;
    }
    for (const krok of [2 * K.zakladKrok, K.zakladKrok]) {
        const stred = naj.zaklad;
        for (const z of [stred - krok, stred + krok]) {
            const x = z >= K.zaklad[0] && z <= K.zaklad[1] ? skus(z) : naj;
            if (x.chyba < naj.chyba) naj = x;
        }
    }
    return naj;
}

function nauceneKlimy(klima, snimky, { vonku = [], platny, today }) {
    const K = UCENIE_KLIMA;
    const maxW = maxHodina(klima.map((k) => k.h));
    const { teploty, oprava } = teplotyDni(
        klima,
        snimky,
        vonku.filter((v) => platny(v.d)),
        today,
    );
    const { pamate, koniec: pamat } = pamateDni(teploty);
    const body = klima.flatMap((k) => {
        const t = teploty.get(k.d);
        const p = pamate.get(k.d);
        if (!t || !p || k.e === null) return [];
        const chlad = k.c ?? 0;
        return [{ d: k.d, t: t.priemer, hod: t.hod, pamat: p, kur: Math.max(0, k.e - chlad), chlad, vaha: vahaDna(today, k.d), e: k.e }];
    });
    if (body.length < UCENIE.minDni) return null;
    const naj = najlepsiZaklad([...body].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, K.dniHodin), maxW);
    let xx = 0;
    let xy = 0;
    for (const b of body) {
        const x = Math.max(0, b.t - K.chladOd);
        xx += b.vaha * x * x;
        xy += b.vaha * x * b.chlad;
    }
    return {
        ua: r3(naj.ua),
        zaklad: naj.zaklad,
        maxW: Math.round(maxW),
        b: Math.round(xx > 0 ? orez(xy / xx, [0, K.maxWh]) : 0),
        oprava: Math.round(oprava * 10) / 10,
        pamat,
        body: body.slice(-K.bodov).map((b) =>  ([Math.round(b.t * 10) / 10, Math.round(b.e / 10) / 100])),
        dni: body.length,
    };
}

export function pamatDni(klima, snimky, vonku, today) {
    const { pamate, koniec } = pamateDni(teplotyDni(klima, snimky, vonku, today).teploty);
    return { dni: new Map([...pamate].map(([d, p]) => [d, p.reduce((a, b) => a + b, 0) / 24])), koniec };
}

export const prikonKurenia = (k, t, pamat) => kurenieHodiny(k, t, pamat);

const chladenieWh = (k, t) => k.b * Math.max(0, t - UCENIE_KLIMA.chladOd);

export const klimaWh = (k, t) => 24 * 1000 * kurenieHodiny(k, t, t) + chladenieWh(k, t);

export function klimaNestaci(k) {
    const [od, po] = UCENIE_KLIMA.os;
    let hranica = null;
    for (let t = od; t <= po; t++) {
        const { cop, strop } = strojPri(t, k.maxW);
        if ((k.ua * Math.max(0, k.zaklad - t)) / cop > strop) hranica = t + 1;
    }
    return hranica;
}

export const teplotaDna = (day) => (day && cislo(day.tempMinC) && cislo(day.tempMaxC) ? (day.tempMinC + day.tempMaxC) / 2 : null);

function zPredpovede(k, den) {
    const priemer = teplotaDna(den);
    if (!den || priemer === null) return null;
     const hod = Array.from({ length: 24 }, () => null);
    for (const h of den.hourly) if (cislo(h.temp) && h.hour >= 0 && h.hour < 24) hod[h.hour] = h.temp;
    return denZHodin(hod, priemer, k.oprava);
}

function pamatPred(k, days, d) {
     const medzi = [];
    for (let x = addDays(d, -1); ; x = addDays(x, -1)) {
        const den =
            k.pamat?.[0] === x
                ? null
                : zPredpovede(
                      k,
                      days?.find((y) => y.date === x),
                  );
        if (den) {
            medzi.unshift(den);
            continue;
        }
         const zaciatok = k.pamat?.[0] === x ? k.pamat[1] : null;
        return medzi.reduce((y, t) => pamatDna(y, t)[23], zaciatok);
    }
}

export function klimaKw(n, days, d) {
    const k = n?.klima;
    const den = k
        ? zPredpovede(
              k,
              days?.find((x) => x.date === d),
          )
        : null;
    if (!k || !den) return Array.from({ length: 24 }, () => 0);
    const pamat = pamatDna(pamatPred(k, days, d), den);
    const chlad = chladenieWh(k, den.priemer) / 24 / 1000;
    return den.hod.map((t, h) => r3(kurenieHodiny(k, t, pamat[h]) + chlad));
}

export function domSKlimou(n, days, d) {
    const k = klimaKw(n, days, d);
    const typ = vikend(d) ? 'vik' : 'prac';
    const z = ( h) => (n?.zasuvky ?? []).reduce((s, x) => s + x[typ][h] * x.podiel[typ], 0);
    return domProfil(n, d).map((kw, h) => r3(kw + k[h] + z(h)));
}

function priemerHodiny(k, hod) {
    const od = k[hod];
    return od === null ? null : (od + (k[hod + 1] ?? od)) / 2;
}

function opravaDna(t, w, s, vaha) {
    if (!s) return 0;
    let n = 0;
    w.h.forEach((x, hod) => {
        const f = priemerHodiny(s.k, hod);
        const c = s.c[hod];
        if (!x || x[0] === null || x[2] < UCENIE.minMerani || f === null || f < UCENIE.minKw || c === null || hod * 60 < s.m) return;
        if (menicStoji(x[0], f)) return;
        const p = t[triedaOblacnosti(c)][hod];
        p.w += vaha;
        p.x += vaha * orez(x[0] / f, UCENIE.pomer);
        p.n++;
        n++;
    });
    return n;
}

export function hodinaDomu(x) {
    return !!x && x[1] !== null && x[2] >= UCENIE.minMerani && x[1] <= PLAN_ZIVE.domMax;
}

function domDna(t, w, behy, vaha, domW) {
    const dnes = behy.filter((z) => z.d === w.d);
    let n = 0;
    w.h.forEach((x, hod) => {
        const kw = x && x[1] !== null ? domW(hod, x[1]) : null;
        if (kw === null || !hodinaDomu([x?.[0] ?? null, kw, x?.[2] ?? 0])) return;
        if (dnes.some((z) => z.m < (hod + 1) * 60 && z.k > hod * 60)) return;
        t[hod].w += vaha;
        t[hod].x += vaha * kw;
        t[hod].n++;
        n++;
    });
    return n;
}

function potrebaZDni(dni) {
    const z = ( a) => (a.length >= UCENIE.minDniBojler ? Math.round(orez(median(a), UCENIE.bojlerWh)) : null);
    return {
        pasma: [0, 1, 2].map((p) => z(dni.filter((x) => x.t !== null && pasmoTeploty(x.t) === p).map((x) => x.wh))),
        vsetky: z(dni.map((x) => x.wh)),
    };
}

const PREDVOLENA_POTREBA_WH = (MOZEM_ITEMS.find((i) => i.id === 'bojler')?.runKwh ?? 0) * 1000;

export function potrebaBojlera(n, tempC) {
    const pasmo = n && cislo(tempC) ? n.bojler.pasma[pasmoTeploty(tempC)] : null;
    return pasmo ?? n?.bojler.vsetky ?? PREDVOLENA_POTREBA_WH;
}

export function domProfil(n, d) {
    return n ? (vikend(d) ? n.dom.vik : n.dom.prac) : Array.from({ length: 24 }, () => HOUSE_BASE_KW);
}

export function naucenaPredpoved(forecast, n) {
    if (!forecast || !n || n.oprava.every((r) => r.every((k) => k === 1))) return forecast;
    const bod = (p) => {
        const k = p.cloud === null ? 1 : n.oprava[triedaOblacnosti(p.cloud)][Math.floor(p.hour) % 24];
        const kw = p.kw * k;
        return { ...p, kw: r3(p.clearKw === undefined ? kw : Math.min(kw, Math.max(p.kw, p.clearKw))) };
    };
    const days = forecast.days.map((d) => {
        const hourly = d.hourly.map(bod);
        const peak = hourly.reduce((best, h) => (h.kw > best.kw ? h : best), hourly[0] ?? { hour: null, kw: 0 });
        return {
            ...d,
            hourly,
            kwhTotal: Math.round(hourly.reduce((sum, h) => sum + h.kw, 0) * 10) / 10,
            peakKw: Math.round(peak.kw * 100) / 100,
            peakHour: peak.hour,
        };
    });
    return { ...forecast, hourlyToday: forecast.hourlyToday.map(bod), hourlyTomorrow: forecast.hourlyTomorrow.map(bod), days };
}

const suhrn = (x) =>
    x === null ||
    (Array.isArray(x) && x.length === 3 && (x[0] === null || cislo(x[0])) && (x[1] === null || cislo(x[1])) && Number.isInteger(x[2]));

export function parseHistoria(raw) {
    if (!Array.isArray(raw)) return [];
    return  (
        raw.filter((x) => {
            if (!isObj(x)) return false;
            const { d, h, b } =  (x);
            const bOk =
                b === null || (isObj(b) && cislo( (b).wh) && typeof ( (b).hotovo) === 'boolean');
            return typeof d === 'string' && DATE_RE.test(d) && Array.isArray(h) && h.length === 24 && h.every(suhrn) && bOk;
        })
    ).slice(-HISTORIA.dni);
}

const cisla = (a, n) => Array.isArray(a) && a.length === n && a.every(cislo);
const cisloAleboNic = (x) => x === null || cislo(x);

function klimaZ(raw) {
    if (!isObj(raw)) return null;
    const { ua, zaklad, maxW, b, oprava, pamat, body, dni } =  (raw);
    const bodyOk = Array.isArray(body) && body.every((x) => Array.isArray(x) && x.length === 2 && cislo(x[0]) && cislo(x[1]));
    const pamatOk = pamat === null || (Array.isArray(pamat) && pamat.length === 2 && DATE_RE.test(String(pamat[0])) && cislo(pamat[1]));
    if (![ua, zaklad, maxW, b, oprava].every(cislo) || !pamatOk || !bodyOk || !Number.isInteger(dni)) return null;
    const K = UCENIE_KLIMA;
    return {
        ua: orez(ua, [0, K.maxUa]),
        zaklad: orez(zaklad, K.zaklad),
        maxW: Math.max(0, maxW),
        b: orez(b, [0, K.maxWh]),
        oprava: orez(oprava, K.oprava),
        pamat,
        body: body.slice(-K.bodov),
        dni,
    };
}

export function zaznamUcenia(model, klima, snimky, vonku, pocital) {
    const k = model.klima;
    return {
        pocital,
        od: model.od,
        dni: model.dni,
        klimaDni: klima.length,
        sEnergiou: klima.filter((x) => x.e !== null).length,
        sCidlom: klima.filter((x) => x.t !== null && x.n >= UCENIE_KLIMA.minBodov).length,
        sTeplomerom: vonku.filter(zTeplomera).length,
        poHodinach: klima.filter((x) => x.th).length,
        snimky: snimky.length,
        bojler: model.bojler,
        snimkyKlimy: klima.filter((x) => snimky.some((s) => s.d === x.d && s.t !== null)).length,
        klima: k ? { ua: k.ua, zaklad: k.zaklad, maxW: k.maxW, oprava: k.oprava, pamat: k.pamat, dni: k.dni } : null,
    };
}

export const staraKlima = (model) => isObj(model) && isObj(model.klima) && !klimaZ(model.klima);

export const staryVypocet = (model) => !!model && model.verzia !== UCENIE.verzia;

function tvarNaucene(raw) {
    if (!isObj(raw)) return false;
    const { dni, od, oprava, dom, bojler } =  (raw);
    const odOk = od === null || DATE_RE.test(String(od));
    const opravaOk = Array.isArray(oprava) && oprava.length === 3 && oprava.every((r) => cisla(r, 24));
    const domOk = isObj(dom) && cisla(dom.prac, 24) && cisla(dom.vik, 24);
    return Number.isInteger(dni) && dni >= 0 && odOk && opravaOk && domOk && tvarBojlera(bojler);
}

function tvarBojlera(b) {
    if (!isObj(b)) return false;
    const { pasma, vsetky } =  (b);
    return Array.isArray(pasma) && pasma.length === 3 && pasma.every(cisloAleboNic) && cisloAleboNic(vsetky);
}

export function nauceneZ(raw) {
    if (!tvarNaucene(raw)) return null;
    const { verzia, dni, od, oprava, dom, bojler, klima } =  (raw);
    const domKw = ( a) => a.map((x) => orez(x, [PLAN_ZIVE.domMin, PLAN_ZIVE.domMax]));
    const wh = ( x) => (x === null ? null : orez(x, UCENIE.bojlerWh));
    return {
        verzia: cislo(verzia) ? verzia : 0,
        dni,
        od,
        oprava: oprava.map((r) => r.map(( k) => orez(k, UCENIE.oprava))),
        dom: { prac: domKw(dom.prac), vik: domKw(dom.vik) },
        bojler: { pasma: bojler.pasma.map(wh), vsetky: wh(bojler.vsetky) },
        klima: klimaZ(klima),
        zasuvky: zasuvkyZ( (raw).zasuvky),
    };
}

function zasuvkyZ(raw) {
    const kw = ( a) => a.map((x) => orez(x, [0, PLAN_ZIVE.domMax]));
    const p = ( x) => (cislo(x) ? orez(x, [0, 1]) : 0);
    return (Array.isArray(raw) ? raw : [])
        .filter(
            (z) =>
                isObj(z) && typeof z.k === 'string' && Number.isInteger(z.dni) && cisla(z.prac, 24) && cisla(z.vik, 24) && isObj(z.podiel),
        )
        .map((z) => ({ k: z.k, dni: z.dni, prac: kw(z.prac), vik: kw(z.vik), podiel: { prac: p(z.podiel.prac), vik: p(z.podiel.vik) } }));
}

export function spolocneOd(stare, zTelefonu, today) {
    const den = ( x) => (typeof x === 'string' && DATE_RE.test(x) && x <= today ? x : null);
    const a = den(stare);
    const b = den(zTelefonu);
    return a && b ? (a > b ? a : b) : (a ?? b);
}
