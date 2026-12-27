import { predOdberom } from './bojler-m2.js';
import { minutesToTimeStr, plural } from './format.js';
import { localDateKey, localMinutes } from './solar.js';

export const DENNIK_TEXTS = {
    nazov: 'Prečo práve vtedy',
    pocet: ( n) => `dnes ${n} ${plural(n, ['zmena', 'zmeny', 'zmien'])}`,
    teraz: ( cas) => `teraz ${cas}`,
    vypol: 'vypol',
    zapol: {
        plan: ( p) => `zapol podľa plánu pri ${p} %`,
        slnko: ( p) => `zapol zo slnka pri ${p} %`,
        rucne: 'zapol ručne',
        ine: 'zapol',
    },
    precoZapol: {
        plan: ( kedy) => (kedy ? `najlacnejší čas pred ${kedy}` : 'najlacnejší čas pred odberom'),
        slnko: 'prebytok stačil na bojler',
        najnizsia: ( t,  min) => `voda klesla na ${t}, pod najnižšiu ${min} °C`,
        rucne: 'riadi Shelly',
        ine: ( p) => `bojler mal ${p} %`,
    },
    precoVypol: {
        plny: 'na zvyčajné odbery je teplej vody dosť',
        caka: ( dalsi) => (dalsi ? `úsek plánu skončil, ďalší o ${dalsi}` : 'úsek plánu skončil'),
        slnko: 'prebytok klesol pod polovicu príkonu',
        bezSlnka: ( kam) =>
            kam ? `predpoveď sľubovala slnko, neprišlo – presunuté na ${kam}` : 'predpoveď sľubovala slnko, neprišlo',
        hranica: ( t) => (t ? `voda má ${t}, hranica z Nastavenia` : 'voda dosiahla hranicu z Nastavenia'),
        najnizsia: ( t) => (t ? `voda má znova ${t}` : 'voda je znova nad najnižšou'),
        rucne: 'ručne v Shelly',
        prevzal: ( dalsi) =>
            dalsi ? `riadenie prevzal Ray-mon, podľa plánu zapne o ${dalsi}` : 'riadenie prevzal Ray-mon',
        plan: 'podľa plánu',
        vt: ( doC) => (doC ? `začala drahá sieť, do ${doC} nehreje` : 'začala drahá sieť'),
    },
    neznamy: 'neznámy dôvod, treba sa na to pozrieť',
    termostat: { co: 'termostat vypol', preco: 'voda nahriata, teplotu môžeš upraviť na bojleri' },
    plan: {
        co: 'zapne podľa plánu',
        preco: ( doC) => `do ${doC}`,
        slnko: 'zo slnka, ak príde prebytok',
        siet: 'v lacnej sieti',
    },
    odber: { co: 'zvyčajný odber', preco: ( p) => `treba asi ${p} %` },
    draha: { co: 'drahá sieť', preco: ( doC) => `do ${doC} zo siete nehreje` },
};

const stupneZ = (t) => (t === null ? null : `${Math.round(t / 10)} °C`);

export function dennikPanela(historia, now, tz, k) {
    const dnes = localDateKey(now, tz);
    const teraz = localMinutes(now, tz);
    const minuta = ( z) => localMinutes(new Date(z[0] * 60000), tz);
    const zmeny = historia
        .map((z, i) => ({ z, pred: historia[i - 1] }))
        .filter(({ z, pred }) => localDateKey(new Date(z[0] * 60000), tz) === dnes && (pred ? pred[3] !== z[3] : z[3] === 1))
        .map(({ z, pred }) => ({ m: minuta(z), z, hrialo: pred?.[4] ?? null }));
    const dalsiPlan = ( m) => {
        const z = zmeny.find((x) => x.m > m && x.z[3] === 1 && x.z[4] === 'plan');
        const od = z ? z.m : k.buduce.plan?.[0];
        return od == null ? null : minutesToTimeStr(od);
    };
    const kedy = ( m) => {
        const o = k.odbery.find((x) => x > m);
        return o === undefined ? null : predOdberom(o);
    };
    const minule = zmeny.map(({ m, z, hrialo }) => ({ m, r: riadok(z, m, { ...k, hrialo }, dalsiPlan, kedy) }));
    if (k.hotovo !== null && k.hotovo <= teraz)
        minule.push({ m: k.hotovo, r: { cas: minutesToTimeStr(k.hotovo), zdroj: null, ...DENNIK_TEXTS.termostat } });
    minule.sort((a, b) => b.m - a.m);
    const buduce = buducie(k.buduce, teraz);
    if (!minule.length && !buduce.length) return null;
    return {
        nazov: DENNIK_TEXTS.nazov,
        pocet: minule.length ? DENNIK_TEXTS.pocet(minule.length) : '',
        riadky: [...buduce, { cara: DENNIK_TEXTS.teraz(minutesToTimeStr(teraz)) }, ...minule.map((x) => x.r)],
    };
}

function riadok(z, m, k, dalsiPlan, kedy) {
    const T = DENNIK_TEXTS;
    const [, , t, zapnute, dovod] = z;
    const cas = minutesToTimeStr(m);
    if (zapnute === 1) return { cas, zdroj: k.zdroj(m) ?? (dovod === 'slnko' ? 'slnko' : 'siet'), ...zapol(z, kedy(m), k.najnizsiaC) };
    if (dovod === 'vt') {
        const doC = k.drahaDo(m);
        return { cas, zdroj: null, co: T.vypol, preco: T.precoVypol.vt(doC === null ? null : minutesToTimeStr(doC)) };
    }
    return { cas, zdroj: null, co: T.vypol, preco: precoVypol(dovod, k.hrialo, stupneZ(t), dalsiPlan(m)) };
}

function zapol([, p, t, , dovod], kedy, najnizsiaC) {
    const T = DENNIK_TEXTS;
    const P = T.precoZapol;
    if (dovod === 'plan') return { co: T.zapol.plan(p), preco: P.plan(kedy) };
    if (dovod === 'slnko') return { co: T.zapol.slnko(p), preco: P.slnko };
    if (dovod === 'rucne') return { co: T.zapol.rucne, preco: P.rucne };
    const preco = dovod === 'najnizsia' && t !== null ? P.najnizsia( (stupneZ(t)), najnizsiaC) : P.ine(p);
    return { co: T.zapol.ine, preco };
}

function precoVypol(dovod, hrialo, t, dalsi) {
    const V = DENNIK_TEXTS.precoVypol;
    if (dovod === 'caka') return precoCaka(hrialo, t, dalsi);
    if (dovod === 'bezSlnka') return V.bezSlnka(dalsi);
    if (dovod === 'hranica') return V.hranica(t);
    if (dovod === 'najnizsia') return V.najnizsia(t);
    return V[dovod] ?? DENNIK_TEXTS.neznamy;
}

function precoCaka(hrialo, t, dalsi) {
    const V = DENNIK_TEXTS.precoVypol;
    if (hrialo === 'plan') return V.caka(dalsi);
    if (hrialo === 'slnko') return V.slnko;
    if (hrialo === 'najnizsia') return V.najnizsia(t);
    return hrialo === 'rucne' ? V.prevzal(dalsi) : DENNIK_TEXTS.neznamy;
}

function buducie(b, teraz) {
    const T = DENNIK_TEXTS;
    const r = [];
    if (b.plan && b.plan[0] > teraz)
        r.push({
            m: b.plan[0],
            r: {
                cas: minutesToTimeStr(b.plan[0]),
                zdroj: b.planZdroj,
                co: T.plan.co,
                preco: b.planZdroj ? T.plan[b.planZdroj] : T.plan.preco(minutesToTimeStr(b.plan[1])),
                buduce: true,
            },
        });
    if (b.odber && b.odber.min > teraz)
        r.push({
            m: b.odber.min,
            r: { cas: minutesToTimeStr(b.odber.min), zdroj: null, co: T.odber.co, preco: T.odber.preco(b.odber.p), buduce: true },
        });
    if (b.draha && b.draha[0] > teraz)
        r.push({
            m: b.draha[0],
            r: {
                cas: minutesToTimeStr(b.draha[0]),
                zdroj: 'vt',
                co: T.draha.co,
                preco: T.draha.preco(minutesToTimeStr(b.draha[1])),
                buduce: true,
            },
        });
    return r.sort((a, c) => c.m - a.m).map((x) => x.r);
}
