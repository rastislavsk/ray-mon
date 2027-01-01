import { BOJLER, BOJLER_M2, BOJLER_TERMIN, MINUTES_PER_DAY } from './config.js';
import { blokPlanu, doOdberu, menoOdberu, predOdberom } from './bojler-m2.js';
import { dennikPanela } from './bojler-historia.js';
import { bojlerStav, suctyDna } from './bojler.js';
import { krivkaVody, stupne, vodaTeraz } from './bojler-voda.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { male } from './messages-teraz.js';
import { addDays, localDateKey, localMinutes } from './solar.js';
import { bandAt, bandById, scheduleFor } from './tariff.js';
import { casti, dniPanela, kwhDna, PANEL_TEXTS, spoluKwh } from './teraz-panel.js';
import { teplomerVarovanie } from './teplomer.js';
import { dlhoTicho, kedyTicho, ktoMlci, TICHO_TEXTS, ticheNaKarte } from './ticho.js';

const MIN = 60 * 1000;

const PAS = { odMin: 0, doMin: MINUTES_PER_DAY, krokMin: 6 * 60 };

export const TERAZ_BOJLER_TEXTS = {
    von: 'do siete',
    dnu: 'zo siete',
    meno: 'Bojler',
    hreje: 'hreje zo slnka',
    hrejeSiet: 'hreje aj zo siete',
    caka: 'nehreje',
    hotovo: 'nahriata',
    hotovoNa: ( t) => `nahriata na ${t}`,
    mlci: 'zásuvka mlčí',
    od: 'od',
    zapneOkolo: 'ďalší ohrev okolo',
    plan: {
        dohreje: ( cas) => `dohreje okolo ${cas}`,
        nedohreje: 'slnko ho dnes asi nedohreje',
    },
    dnesZoSlnka: 'dnes zo slnka',
    o: 'o',
    bezSpojenia: 'skript alebo Wi-Fi',
    hrejeRucne: 'hreje',
    vypnuty: 'vypnutý',
    dnesKwh: ( kwh) => `dnes ${kwh} kWh`,
    dnesKwhSlnko: ( kwh) => `dnes ${kwh} kWh zo slnka`,
    kw: ( w) => `${fmt1(w / 1000)} kW`,
    detailPod: {
        hreje: 'hreje od',
        caka: 'čaká na prebytok',
        hotovo: 'voda nahriata o',
        hotovoNa: ( t) => `voda nahriata na ${t}`,
        mlci: 'zásuvka sa neozýva od',
        vypnuty: 'vypnutý od',
        vypnutyBez: 'vypnutý',
        hrejeBez: 'hreje',
        nic: 'dnes ešte nehrial',
    },
    stav: {
        plan: ( od,  kedy) => `Hreje od ${od} · najlacnejší čas pred ${kedy ?? 'odberom'}`,
        slnko: ( od) => `Hreje zo slnka od ${od}`,
        najnizsia: ( od,  c) => `Hreje od ${od} · voda klesla pod ${c} °C`,
        navyse: ( c) => `Hreje navyše zo slnka, najviac do ${c} °C`,
        dohrev: ( t) =>
            t ? `Dohrieva po pláne, kým voda nemá ${t}` : 'Dohrieva po pláne, kým voda nie je nahriata',
        dalsi: ( c) => `Nehreje · ďalší ohrev o ${c}`,
        nehreje: 'Nehreje',
        dost: ( kedy) => (kedy ? `Nehreje · teplej vody je dosť do ${kedy}` : 'Nehreje · teplej vody je dosť'),
        bezSlnka: ( c) =>
            c ? `Nehreje · slnko neprišlo, ohrev presunutý na ${c}` : 'Nehreje · slnko neprišlo',
        draha: ( c) => (c ? `Nehreje · drahá sieť do ${c}` : 'Nehreje · drahá sieť'),
        hranica: ( t) => `Nehreje · voda má ${t}, hranica z Nastavenia`,
        termostat: ( c) => `Termostat bojlera (nie appka) vypol o ${c}. Teplotu môžeš upraviť na bojleri.`,
        nic: ( c) => (c ? `Dnes ešte nehrial · ďalší ohrev o ${c}` : 'Dnes ešte nehrial'),
        mlci: ( c) => `Zásuvka sa neozýva od ${c} · nevieme, či hreje`,
        rucneHreje: ( od) => (od ? `Hreje od ${od} · riadi Shelly` : 'Hreje · riadi Shelly'),
        rucneVyp: ( od) => (od ? `Vypnutý od ${od} · riadi Shelly` : 'Vypnutý · riadi Shelly'),
    },
    zapnutyHrial: ( n,  hrial) => `${n}× zapnutý · hrial ${hrial}`,
    vcera: ( kwh) => `včera ${kwh}`,
    teraz: 'teraz',
    rezim: {
        nazov: 'Čo riadi bojler?',
        appka: 'Ray-mon',
        rucne: 'Shelly',
        popisRucne: 'Zapína sa ručne alebo časovačom v appke Shelly. Ray-mon len zapisuje, čo bojler robí.',
        popisAppka: 'Hreje na tvoje zvyčajné odbery čo najlacnejšie: slnko, lacnejšia sieť, čo najneskôr. V drahej sieti zo siete nehreje.',
        chyba: 'Režim sa nepodarilo uložiť, ostal pôvodný.',
        ulozene: ( rucne) => `Uložené · riadi ${rucne ? 'Shelly' : 'Ray-mon'}`,
        riadi: ( rucne) => `riadi ${rucne ? 'Shelly' : 'Ray-mon'}`,
    },
    termin: {
        hreje: ( t) => `hreje, aby stihol ${t}`,
        nestihla: ( t) => `nestihla ${t} · hreje`,
        hrejeNestihne: ( t) => `hreje, ${t} už nestihne`,
        nahriataOkolo: ( c) => `nahriata okolo ${c}`,
        nestihne: ( t,  c) => `${t} nestihne, nahriata okolo ${c}`,
        zoSiete: ( od,  t) =>
            `keď slnko nepríde, od ${od} hreje aj zo siete. Do ${t} bude nahriata`,
        poTermine: ( t) => `po ${t} už dnes nezapne, nahreje zajtra`,
    },
    oznam: {
        termin: ( t) => `Oznámiť, keď voda nestihne ${t}`,
        odber: 'Oznámiť, keď voda nebude pripravená na odber',
        nazov: 'Oznámiť zapnutie a vypnutie',
        zakazane: 'Oznámenia appka nemá povolené.',
        chyba: 'Nepodarilo sa to uložiť, skús znova.',
    },
    m2: {
        pct: ( p) => `${p} %`,
        plneho: 'plného bojlera',
        plnehoO: ( kedy) => `plného bojlera o ${kedy}`,
        nevieme: ( kedy) => `plného bojlera o ${kedy}. Koľko teplej vody je teraz, nevieme.`,
        treba: ( kedy,  p) => `na ${kedy} treba asi ${p} %`,
        zajtra: ( kedy,  p) => `zajtra ${kedy} treba asi ${p} %`,
        dohreje: ( od,  doC,  zdroj = '') =>
            `Dohreje ${od} – ${doC}${zdroj ? ` ${zdroj}` : ''}.`,
        zdroj: { slnko: 'zo slnka', siet: 'v lacnej sieti' },
        nestihne: ( kedy,  p,  doC,  bude) =>
            `na ${kedy} treba ${p} %, do ${doC} bude asi ${bude} %. Dnes sa bojler nestihne nahriať na nastavenú teplotu.`,
        dost: 'Vody je dosť, dnes už hriať netreba.',
        termin: ( t) => `Do ${t} bude mať voda nastavenú teplotu`,
        terminNestihne: ( t,  bude) =>
            `Do ${t} bude asi ${bude} %, na nastavenú teplotu sa dovtedy nestihne nahriať.`,
        uci: ( n,  z) => `Ešte sa učí tvoje odbery (${n} z ${z} dní), hreje s rezervou.`,
        kedy: { ráno: 'ráno', 'na obed': 'obed', poobede: 'poobedie', večer: 'večer', 'v noci': 'noc' },
        casto: 'skoro každý deň',
        obcas: 'občas',
        odbery: 'zvyčajné odbery',
    },
    tokNadpis: 'Elektrina teraz',
    nevie: 'bez merania',
    tokPod: 'meranie elektromera o',
    panely: 'panely',
    dom: 'dom',
};

export const bojlerRiadeny = (b, now) => !!b && now.getTime() - b.kontaktAt < BOJLER.riadenyHod * 60 * MIN;

export const bojlerNaKarte = (b, now, doma) =>
    bojlerRiadeny(b, now) || (!!b && ticheNaKarte(b.kontaktAt, now.getTime(), doma.includes('bojler')));

const mlciBojler = (b, now, server) => ktoMlci(b.kontaktAt, now.getTime(), BOJLER.tichoMin, server);

export function tokSiete(sietKw) {
    if (typeof sietKw !== 'number' || Math.abs(sietKw) < 0.05) return null;
    const T = TERAZ_BOJLER_TEXTS;
    return sietKw > 0 ? { smer: 'von', kw: `${fmt1(sietKw)} kW`, slovo: T.von } : { smer: 'dnu', kw: `${fmt1(-sietKw)} kW`, slovo: T.dnu };
}

const krok = (kw) => Math.round(Math.max(0.35, 2.4 - 0.4 * Math.max(0, kw)) * 100) / 100;

export function tokDetail({ vyrobaKw, sietKw, meraneAt }, now, tz) {
    const tok = tokSiete(sietKw);
    if (!tok || typeof sietKw !== 'number') return null;
    const T = TERAZ_BOJLER_TEXTS;
    const vyroba = vyrobaKw === null ? null : Math.max(0, vyrobaKw);
    const kw = (v) => (v === null ? '–' : `${fmt1(v)} kW`);
    const uzly = [
        { id:  ('slnko'), kw: kw(vyroba), l: T.panely },
        { id:  ('dom'), kw: kw(vyroba === null ? null : Math.max(0, vyroba - sietKw)), l: T.dom },
        { id:  ('stlp'), kw: tok.kw, l: tok.slovo },
    ];
    return {
        nadpis: T.tokNadpis,
        pod: `${T.tokPod} ${kedyTicho(meraneAt, now, tz)}`,
        smer: tok.smer,
        uzly,
        krokSlnko: vyroba !== null && vyroba >= 0.05 ? krok(vyroba) : null,
        krokSiet: krok(Math.abs(sietKw)),
        popis: uzly.map((u) => `${u.l} ${u.kw === '–' ? T.nevie : u.kw}`).join(', '),
    };
}

const dnes = (b, now, tz) => (b.den && b.den.den === localDateKey(now, tz) ? b.den : null);

const hotovoV = (den, beh, koniec) => (den.hotovo !== null && den.hotovo >= beh.od && den.hotovo <= koniec ? den.hotovo : null);

const odText = (m) => (m == null ? [] : [`${TERAZ_BOJLER_TEXTS.od} ${minutesToTimeStr(m)}`]);

function podielDnes(den) {
    const s = den ? suctyDna(den) : null;
    const spolu = s ? s.slnkoKwh + s.sietKwh : 0;
    return s && spolu > 0 ? Math.round((100 * s.slnkoKwh) / spolu) : null;
}

export function drahaDna(tariff, den) {
    if (!tariff) return () => false;
    const schedule = scheduleFor(tariff, den);
    return (m) => bandAt(tariff, schedule, Math.min(m, MINUTES_PER_DAY - 1)).level === 'draha';
}

export const maDrahu = (tariff, den) =>
    !!tariff && scheduleFor(tariff, den).changes.some((c) => bandById(tariff, c.band).level === 'draha');

function sietBehu(beh, jeDraha, teraz) {
    const siet = Math.min(beh.wh, beh.whSiet);
    let vt = 0;
    if (beh.q) {
        const q0 = Math.floor(beh.od / BOJLER.qMin);
        vt = beh.q.reduce((sum, [, wh], i) => sum + (jeDraha((q0 + i) * BOJLER.qMin) ? wh : 0), 0);
    } else {
        const doMin = Math.max(beh.od + 1, beh.do ?? teraz);
        let n = 0;
        for (let m = beh.od; m < doMin; m++) if (jeDraha(m)) n++;
        vt = (siet * n) / (doMin - beh.od);
    }
    return { siet, vt: Math.min(siet, vt) };
}

function energiaDna(den, tariff, teraz) {
    const jeDraha = drahaDna(tariff, den.den);
    return den.behy.reduce(
        (e, beh) => {
            const { siet, vt } = sietBehu(beh, jeDraha, teraz);
            return { slnko: e.slnko + beh.wh - siet, siet: e.siet + siet - vt, vt: e.vt + vt };
        },
        { slnko: 0, siet: 0, vt: 0 },
    );
}

export function bojlerDrahaDnes(b, now, tz, tariff) {
    const den = dnes(b, now, tz);
    if (!den) return 0;
    const e = energiaDna(den, tariff, localMinutes(now, tz));
    const spolu = e.slnko + e.siet + e.vt;
    return spolu > 0 ? Math.round((100 * e.vt) / spolu) : 0;
}

function dlazdicaHotovo(b, den, sVodou) {
    const T = TERAZ_BOJLER_TEXTS;
    const kedy = den?.hotovo ?? null;
    const kwh = fmt1(den ? suctyDna(den).slnkoKwh : 0);
    const prva = naHranici(b)
        ? T.hotovoNa(stupne( (b.hranica)))
        : kedy === null
          ? T.hotovo
          : `${T.hotovo} ${T.o} ${minutesToTimeStr(kedy)}`;
    return {
        tone: 'tiche',
        riadi: 'caka',
        velky: `${kwh} kWh`,
        odr: [prva, sVodou ? T.dnesKwhSlnko(kwh) : T.dnesZoSlnka],
    };
}

const naHranici = (b) => !b.rele && !!b.nahriata && typeof b.hranica === 'number';

function dlazdicaHreje(b, den, teraz) {
    const zoSlnka = b.prebytokKw === null || b.prebytokKw >= b.w / 1000 - 0.05;
    return {
        tone: zoSlnka ? 'go' : 'next',
        riadi: 'bezi',
        velky: `${fmt1(b.w / 1000)} kW`,
        odr: [hrejeSlovo(b, zoSlnka, teraz), ...odText(den?.behy.find((x) => x.do === null)?.od)],
    };
}

function hrejeSlovo(b, zoSlnka, teraz) {
    const termin = hrejeKvoliTerminu(b, teraz);
    if (termin) return termin;
    return zoSlnka ? TERAZ_BOJLER_TEXTS.hreje : TERAZ_BOJLER_TEXTS.hrejeSiet;
}

function hrejeKvoliTerminu(b, teraz) {
    const t = terminTeraz(b);
    if (!t?.nasilu || (b.m2 && (b.m2.rezim !== 'istota' || teraz >= t.min))) return null;
    const T = TERAZ_BOJLER_TEXTS.termin;
    return (b.m2?.terminPct === undefined ? T.hreje : T.hrejeNestihne)(minutesToTimeStr(t.min));
}

const vypnuteOd = (den) => {
    const posledny = den?.behy[den.behy.length - 1];
    return posledny && posledny.do !== null ? posledny.do : null;
};

function dlazdicaRucne(b, stav, den) {
    const T = TERAZ_BOJLER_TEXTS;
    if (stav === 'hreje')
        return {
            tone: 'tiche',
            riadi: 'bezi',
            velky: `${fmt1(b.w / 1000)} kW`,
            odr: [T.hrejeRucne, ...odText(den?.behy.find((x) => x.do === null)?.od)],
        };
    if (stav === 'hotovo') {
        const s = den ? suctyDna(den) : null;
        return {
            tone: 'tiche',
            riadi: 'caka',
            velky: `${fmt1(b.w / 1000)} kW`,
            odr: [T.hotovo, T.dnesKwh(fmt1(s ? s.slnkoKwh + s.sietKwh : 0))],
        };
    }
    return { tone: 'tiche', riadi: 'vyp', velky: '0 kW', odr: [T.vypnuty, ...odText(vypnuteOd(den))] };
}

export function bojlerDlazdica(b, now, tz, plan = null, server = undefined) {
    const d = dlazdicaBezVarovania(b, now, tz, plan, server);
    const v = teplomerVarovanie(b, now, tz);
    return v ? { ...d, tone: 'chyba', vykricnik: true, odr: [...d.odr, `${v.nadpis} ${v.text}`] } : d;
}

function dlazdicaMlci(b, now, server) {
    const T = TERAZ_BOJLER_TEXTS;
    const spojenie = mlciBojler(b, now, server) === 'spojenie';
    return {
        tone: 'chyba',
        riadi: 'mlci',
        zn:  ('ticho'),
        velky: dlhoTicho(now.getTime() - b.kontaktAt),
        odr: spojenie ? [TICHO_TEXTS.bezSpojenia] : [T.mlci, T.bezSpojenia],
        mv: spojenie ? [] : [male('zasuvka', T.mlci)],
    };
}

function dlazdicaBezVarovania(b, now, tz, plan, server) {
    const T = TERAZ_BOJLER_TEXTS;
    const stav = bojlerStav(b, now.getTime());
    const meno = T.meno;
    const den = dnes(b, now, tz);
    const podiel = podielDnes(den);
    if (stav === 'mlci') return { ...dlazdicaMlci(b, now, server), meno, podiel };
    const voda = vodaTeraz(b, now.getTime());
    const sVodou = (d) => (voda ? { ...d, velky: stupne(voda.t) } : d);
    const s = den ? suctyDna(den) : null;
    const mv = s ? [male('kwh', `${fmt1(s.slnkoKwh + s.sietKwh)} kWh`)] : [];
    if (b.rucne) return { ...sVodou(dlazdicaRucne(b, stav, den)), meno, mv, podiel };
    if (stav === 'caka') return { ...sVodou(dlazdicaCaka(b, plan, s)), meno, podiel };
    if (stav === 'hotovo') {
        const kedy = den?.hotovo ?? null;
        const mvHotovo = voda ? mv : kedy === null ? [] : [male('koniec', minutesToTimeStr(kedy))];
        return { ...sVodou(dlazdicaHotovo(b, den, !!voda)), meno, mv: mvHotovo, podiel };
    }
    return { ...sVodou(dlazdicaHreje(b, den, localMinutes(now, tz))), meno, mv, podiel };
}

function dlazdicaCaka(b, plan, s) {
    const T = TERAZ_BOJLER_TEXTS;
    const zapne = plan?.zapne != null ? minutesToTimeStr(plan.zapne) : null;
    const kwh = s ? s.slnkoKwh + s.sietKwh : 0;
    return {
        tone: 'next',
        riadi: 'caka',
        velky: '0 kW',
        odr: zapne ? [T.caka, `${T.zapneOkolo} ${zapne}`] : [T.caka],
        mv: [...(kwh > 0 ? [male('kwh', `${fmt1(kwh)} kWh`)] : []), ...(zapne ? [male('start', zapne)] : [])],
    };
}

const naPase = (m) => Math.round(((Math.min(PAS.doMin, Math.max(PAS.odMin, m)) - PAS.odMin) * 10000) / (PAS.doMin - PAS.odMin)) / 100;

function kusyBehu(den, b, terazMin, jeDraha) {
    const koniec = b.do ?? terazMin;
    if (b.q) {
        const q0 = Math.floor(b.od / BOJLER.qMin);
        return b.q.flatMap(([wh, siet], i) => {
            const zac = (q0 + i) * BOJLER.qMin;
            const od = Math.max(b.od, zac);
            const po = Math.min(koniec, zac + BOJLER.qMin);
            if (po <= od) return [];
            if (wh <= 0) return [ ([od, po, 'hotovo'])];
            const delenie = od + (po - od) * (1 - Math.min(1, siet / wh));
            return  ([
                [od, delenie, 'slnko'],
                [delenie, po, jeDraha(zac) ? 'vt' : 'siet'],
            ]);
        });
    }
    const hotovo = hotovoV(den, b, koniec) ?? koniec;
    const siet = b.wh > 0 ? Math.min(1, b.whSiet / b.wh) : 0;
    const delenie = b.od + (hotovo - b.od) * (1 - siet);
    return [
        [b.od, delenie, 'slnko'],
        [delenie, hotovo, 'siet'],
        [hotovo, koniec, 'hotovo'],
    ];
}

function planUsek(plan, terazMin, zoSiete = false) {
    if (!plan || plan.nahriaty || plan.dohreje === null) return [];
    const zac = Math.max(terazMin, plan.zapne ?? terazMin);
    const width = Math.round((naPase(plan.dohreje) - naPase(zac)) * 100) / 100;
    return width > 0 ? [{ left: naPase(zac), width, tone: zoSiete ? 'siet' : 'slnko', plan: true }] : [];
}

function pasDna(den, terazMin, tariff, plan = null, zoSiete = false) {
     const kusy = [];
    if (den) {
        const jeDraha = drahaDna(tariff, den.den);
        for (const [od, po, tone] of den.behy.flatMap((b) => kusyBehu(den, b, den.poMin ?? terazMin, jeDraha))) {
            const posl = kusy[kusy.length - 1];
            if (po <= od) continue;
            if (posl && posl[2] === tone && Math.abs(posl[1] - od) < 0.01) posl[1] = po;
            else kusy.push([od, po, tone]);
        }
    }
    const useky = kusy
        .filter(([od, po]) => naPase(po) > naPase(od))
        .map(([od, po, tone]) => ({ left: naPase(od), width: Math.round((naPase(po) - naPase(od)) * 100) / 100, tone }));
    useky.push(...planUsek(plan, terazMin, zoSiete));
    const ticks = [];
    for (let m = PAS.odMin; m <= PAS.doMin; m += PAS.krokMin) ticks.push({ at: naPase(m), label: String(m / 60) });
    return { useky, teraz: naPase(terazMin), ticks };
}

const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function podDetail(b, den, now, tz, tariff) {
    const stav =  (bojlerStav(b, now.getTime()));
    const od = den?.behy.find((x) => x.do === null)?.od;
    const odC = od == null ? null : minutesToTimeStr(od);
    const k = {
        stav,
        odC,
        teraz: localMinutes(now, tz),
        dnes: localDateKey(now, tz),
        voda: vodaTeraz(b, now.getTime())?.t ?? null,
        hranica: hranicaText(b),
        tariff,
    };
    return (
        podVzdy(b, den, stav, k.teraz) ??
        podRucne(b, den, stav, odC) ??
        (b.m2 && !b.rucne ? podM2(b.m2, den, k) : null) ??
        velke(podStavu(stav, den))
    );
}

const hranicaText = (b) => (typeof b.hranica === 'number' ? stupne(b.hranica) : null);

function podVzdy(b, den, stav, teraz) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (stav === 'hreje') return podTerminu(b, teraz);
    if (stav !== 'hotovo') return null;
    if (!b.rucne && naHranici(b)) return S.hranica(stupne( (b.hranica)));
    return b.rele && den?.hotovo != null ? S.termostat(minutesToTimeStr(den.hotovo)) : null;
}

function podTerminu(b, teraz) {
    const t = terminTeraz(b);
    if (t?.nestihla) return velke(TERAZ_BOJLER_TEXTS.termin.nestihla(minutesToTimeStr(t.min)));
    const hreje = hrejeKvoliTerminu(b, teraz);
    return hreje && velke(hreje);
}

function podRucne(b, den, stav, odC) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (b.rucne && stav === 'hreje') return S.rucneHreje(odC);
    if (stav !== 'vypnuty') return null;
    const v = vypnuteOd(den);
    return S.rucneVyp(v === null ? null : minutesToTimeStr(v));
}

function podM2(m, den, k) {
    if (k.stav !== 'hreje') return podM2Nehreje(m, den, k);
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (m.navyse) return S.navyse(m.slnkoC);
    if (m.dohrev) return S.dohrev(k.hranica);
    const odber = m.odbery.find((u) => u.od > k.teraz)?.od;
    if (k.odC === null) return null;
    if (m.dovod === 'plan') return S.plan(k.odC, odber === undefined ? null : predOdberom(odber));
    if (m.dovod === 'slnko') return S.slnko(k.odC);
    return m.dovod === 'najnizsia' ? S.najnizsia(k.odC, m.najnizsiaC) : null;
}

function podM2Nehreje(m, den, { teraz, dnes, voda, tariff }) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    const blok = blokPlanu(m.stvrte, teraz);
    const dalsi = blok && blok[0] > teraz ? minutesToTimeStr(blok[0]) : null;
    const draha = drahaTeraz(m, { teraz, dnes, voda, tariff });
    if (draha || m.dovod === 'vt') return S.draha(draha);
    if (m.dovod === 'plny') return S.dost(m.dalsi && !m.dalsi.zajtra ? doOdberu(m.dalsi.min) : null);
    if (m.dovod === 'bezSlnka') return S.bezSlnka(dalsi);
    return m.dovod === 'caka' ? podCaka(den, dalsi) : null;
}

function drahaTeraz(m, { teraz, dnes, voda, tariff }) {
    const draha = drahyUsek(tariff, dnes, teraz);
    const brani = m.dovod === 'caka' || m.dovod === 'vt' || (voda !== null && voda < m.najnizsiaC);
    return draha && draha[0] <= teraz && brani ? minutesToTimeStr(draha[1]) : null;
}

function podCaka(den, dalsi) {
    const S = TERAZ_BOJLER_TEXTS.stav;
    if (!den?.behy.length) return S.nic(dalsi);
    return dalsi ? S.dalsi(dalsi) : S.nehreje;
}

function drahyUsek(tariff, den, teraz) {
    if (!tariff) return null;
    const jeDraha = drahaDna(tariff, den);
    let od = teraz;
    while (od > 0 && jeDraha(od - 1) && jeDraha(teraz)) od--;
    while (od < MINUTES_PER_DAY && !jeDraha(od)) od++;
    if (od >= MINUTES_PER_DAY) return null;
    let po = od;
    while (po < MINUTES_PER_DAY && jeDraha(po)) po++;
    return [od, po];
}

function vceraText(b, dnes) {
    const v = b.dni?.find((x) => x.d === addDays(dnes, -1));
    return v ? TERAZ_BOJLER_TEXTS.vcera(kwhDna(v.wh)) : '';
}

function dniBojlera(b, e, dnes) {
    if (!b.dni) return null;
    const stare = b.dni
        .filter((x) => x.d < dnes)
        .map((x) => ({
            d: x.d,
            casti:
                x.ws === undefined
                    ? [{ tone: 'hotovo', v: x.wh }]
                    : [
                          { tone: 'slnko', v: x.wh - Math.min(x.wh, x.ws) },
                          { tone: 'siet', v: Math.min(x.wh, x.ws) },
                      ],
        }));
    const teraz = e
        ? [
              {
                  d: dnes,
                  casti: [
                      { tone: 'slnko', v: e.slnko },
                      { tone: 'siet', v: e.siet },
                      { tone: 'vt', v: e.vt },
                  ],
              },
          ]
        : [];
    return dniPanela([...stare, ...teraz], dnes, kwhDna);
}

function hrialText(den) {
    const s = den ? suctyDna(den) : null;
    if (!s?.zapnuti) return '';
    return TERAZ_BOJLER_TEXTS.zapnutyHrial(s.zapnuti, s.min >= 60 ? `${Math.floor(s.min / 60)} h ${s.min % 60} min` : `${s.min} min`);
}

const prikon = (b, now) => (bojlerStav(b, now.getTime()) === 'hreje' && b.w > 0 ? ` · ${TERAZ_BOJLER_TEXTS.kw(b.w)}` : '');

function planText(plan) {
    const T = TERAZ_BOJLER_TEXTS.plan;
    if (!plan || plan.nahriaty) return '';
    return plan.dohreje === null ? T.nedohreje : T.dohreje(minutesToTimeStr(plan.dohreje));
}

const terminTeraz = (b) => (b.termin && !b.rucne && !b.termin.hotova ? b.termin : null);

function terminText(b, stav, teraz) {
    const splneny = b.termin && !b.rucne && b.termin.hotova && stav === 'caka' && teraz >= b.termin.min;
    return splneny
        ? TERAZ_BOJLER_TEXTS.termin.poTermine(minutesToTimeStr( (b.termin?.min)))
        : terminVeta(b, stav, teraz);
}

function terminVeta(b, stav, teraz) {
    const T = TERAZ_BOJLER_TEXTS.termin;
    const t = terminTeraz(b);
    if (!t) return null;
    const termin = minutesToTimeStr(t.min);
    if (stav !== 'hreje' && stav !== 'mlci' && teraz >= t.min && !t.nasilu) return T.poTermine(termin);
    if (stav === 'hreje' && t.dohreje !== null) {
        const kedy = minutesToTimeStr(t.dohreje);
        return t.dohreje > t.min && !t.nestihla ? T.nestihne(termin, kedy) : T.nahriataOkolo(kedy);
    }
    return stav === 'caka' && t.od !== null ? T.zoSiete(minutesToTimeStr(t.od), termin) : null;
}

function podStavu(stav, den) {
    const T = TERAZ_BOJLER_TEXTS.detailPod;
    const bezi = den?.behy.find((x) => x.do === null);
    if (stav === 'vypnuty') {
        const od = vypnuteOd(den);
        return od === null ? T.vypnutyBez : `${T.vypnuty} ${minutesToTimeStr(od)}`;
    }
    if (stav === 'hotovo' && den?.hotovo != null) return `${T.hotovo} ${minutesToTimeStr(den.hotovo)}`;
    if (stav === 'hreje') return bezi ? `${T.hreje} ${minutesToTimeStr(bezi.od)}` : T.hrejeBez;
    return den?.behy.length ? T.caka : T.nic;
}

function koniecBehu(b, den, x, now, tz) {
    const stav = bojlerStav(b, now.getTime());
    if (stav === 'mlci') return minutesToTimeStr(localMinutes(new Date(b.kontaktAt), tz));
    const nahriata = stav === 'hotovo' ? hotovoV(den, x, Number.POSITIVE_INFINITY) : null;
    return nahriata === null ? TERAZ_BOJLER_TEXTS.teraz : minutesToTimeStr(nahriata);
}

function behRiadok(x, { b, den, now, tz, jeDraha, sVt }) {
    const { siet, vt } = sietBehu(x, jeDraha, localMinutes(now, tz));
    const c = casti({ slnko: x.wh - siet, siet: siet - vt, vt }, sVt);
    return {
        cas: `${minutesToTimeStr(x.od)} – ${x.do === null ? koniecBehu(b, den, x, now, tz) : minutesToTimeStr(x.do)}`,
        kwh: `${fmt1(x.wh / 1000)} kWh`,
        casti: c.map(({ tone, wh }) => ({ tone, wh })),
        sr: c
            .filter((k) => k.wh > 0)
            .map((k) => `${k.v} ${k.sr}`)
            .join(', '),
    };
}

function zoSieteKvoliTerminu(b, plan) {
    const t = terminTeraz(b);
    return !!t && (t.nasilu || (t.od !== null && plan?.zapne != null && plan.zapne >= t.od));
}

const vetaPanela = (b, plan, now, teraz) => velke(terminText(b, bojlerStav(b, now.getTime()), teraz) ?? planText(plan));

function terminOs(b, mlci) {
    if (!b.termin || b.rucne || b.m2?.rezim === 'ucenie') return null;
    return { at: naPase(b.termin.min), cas: minutesToTimeStr(b.termin.min), nestihla: b.termin.nestihla && !mlci };
}

const trebaPct = (m) => (m.dalsi && m.plnyWh > 0 ? Math.round((100 * m.dalsi.wh) / m.plnyWh) : 0);

function vetaM2(b, m, teraz, sVt) {
    const T = TERAZ_BOJLER_TEXTS.m2;
    const blok = blokPlanu(m.stvrte, teraz);
    const dohreje = blok ? T.dohreje(minutesToTimeStr(blok[0]), minutesToTimeStr(blok[1]), zdrojUseku(m, blok, sVt)) : '';
    const termin = vetaTerminu(b, m, teraz, dohreje);
    if (termin) return termin;
    const d = m.dalsi;
    if (!d) return m.dni < BOJLER_M2.istychDni ? `${T.plneho}. ${T.uci(m.dni, BOJLER_M2.istychDni)}` : `${T.plneho}.`;
    const p = trebaPct(m);
    const nestihne = vetaNestihne(d, p);
    if (nestihne) return `${T.plneho}, ${nestihne}`;
    const treba = d.zajtra ? T.zajtra(menoOdberu(d.min), p) : T.treba(T.kedy[menoOdberu(d.min)], p);
    const potom = blok ? dohreje : (vetaZajtra(m, sVt) ?? (m.pct >= p ? T.dost : ''));
    return `${T.plneho}, ${treba}.${potom ? ` ${potom}` : ''}`;
}

function vetaNestihne(d, p) {
    if (d.zajtra || d.pct === undefined || d.pct >= p) return null;
    const T = TERAZ_BOJLER_TEXTS.m2;
    return T.nestihne(T.kedy[menoOdberu(d.min)], p, minutesToTimeStr(d.min), d.pct);
}

function zdrojUseku(m, blok, sVt) {
    if (!m.slnecne) return '';
    const T = TERAZ_BOJLER_TEXTS.m2.zdroj;
    const q = m.stvrte.filter((x) => x * BOJLER_TERMIN.stvrtMin >= blok[0] && x * BOJLER_TERMIN.stvrtMin < blok[1]);
    const slnko = q.filter((x) => m.slnecne?.includes(x)).length;
    if (2 * slnko > q.length) return T.slnko;
    return sVt ? T.siet : '';
}

function vetaZajtra(m, sVt) {
    const blok = m.dalsi?.zajtra && m.zajtraStvrte ? blokPlanu(m.zajtraStvrte, 0) : null;
    if (!blok) return null;
    return TERAZ_BOJLER_TEXTS.m2.dohreje(minutesToTimeStr(blok[0]), minutesToTimeStr(blok[1]), sVt ? TERAZ_BOJLER_TEXTS.m2.zdroj.siet : '');
}

function vetaTerminu(b, m, teraz, dohreje) {
    const T = TERAZ_BOJLER_TEXTS.m2;
    if (m.rezim !== 'istota' || !b.termin || b.termin.hotova || teraz >= b.termin.min) return null;
    if (m.terminPct !== undefined) return `${T.plneho}. ${T.terminNestihne(minutesToTimeStr(b.termin.min), m.terminPct)}`;
    const termin = T.termin(minutesToTimeStr(b.termin.min));
    return `${T.plneho}. ${dohreje ? `${termin}, ${dohreje.charAt(0).toLowerCase()}${dohreje.slice(1)}` : `${termin}.`}`;
}

function velkeAVeta(b, plan, now, teraz, sVt) {
    const voda = vodaTeraz(b, now.getTime());
    const velke = b.m2 ? TERAZ_BOJLER_TEXTS.m2.pct(b.m2.pct) : voda ? stupne(voda.t) : '';
    return { velke, veta: b.m2 && !b.rucne ? vetaM2(b, b.m2, teraz, sVt) : vetaPanela(b, plan, now, teraz) };
}

function tichaHlava(b, kto, now, tz) {
    const kedy = kedyTicho(b.kontaktAt, now, tz);
    const pod = kto === 'spojenie' ? TICHO_TEXTS.spojenie(kedy) : TERAZ_BOJLER_TEXTS.stav.mlci(kedy);
    if (!b.m2) return { pod, velke: '', veta: '' };
    const T = TERAZ_BOJLER_TEXTS.m2;
    return { pod, velke: T.pct(b.m2.pct), veta: kto === 'spojenie' ? T.plnehoO(kedy) : T.nevieme(kedy) };
}

function odberyOs(b) {
    if (!b.m2 || b.rucne) return null;
    const T = TERAZ_BOJLER_TEXTS.m2;
    return {
        useky: b.m2.odbery.map((u) => ({ left: naPase(u.od), width: Math.max(1, naPase(u.do) - naPase(u.od)), casto: u.f >= 0.6 })),
        legenda: { casto: T.casto, obcas: T.obcas, nazov: T.odbery },
    };
}

const m2Casti = (b, den, now, tz, { tariff, mlci }) => ({
    odbery: odberyOs(b),
    oznam: oznamText(b),
    dennik: dennikBojlera(b, den, now, tz, { tariff, mlci }),
});

function dennikBojlera(b, den, now, tz, { tariff, mlci }) {
    const teraz = localMinutes(now, tz);
    const jeDraha = drahaDna(tariff, localDateKey(now, tz));
    return dennikPanela(b.historia ?? [], now, tz, {
        buduce:
            b.m2 && !b.rucne && !mlci
                ? buduceM2(b.m2, teraz, localDateKey(now, tz), tariff)
                : { plan: null, planZdroj: null, odber: null, draha: null },
        hotovo: den?.hotovo ?? null,
        najnizsiaC: b.m2?.najnizsiaC ?? BOJLER_M2.najnizsiaC,
        odbery: (b.m2?.odbery ?? []).map((u) => u.od),
        zdroj: (min) => zdrojBehu(den, min, teraz, jeDraha),
        drahaDo: (min) => (jeDraha(min) ? (drahyUsek(tariff, localDateKey(now, tz), min)?.[1] ?? null) : null),
    });
}

const buduceM2 = (m, teraz, dnes, tariff) => ({
    plan: blokPlanu(m.stvrte, teraz),
    planZdroj: zdrojBuduceho(m, teraz, maDrahu(tariff, dnes)),
    odber: m.dalsi && !m.dalsi.zajtra ? { min: m.dalsi.min, p: trebaPct(m) } : null,
    draha: drahyUsek(tariff, dnes, teraz),
});

function zdrojBuduceho(m, teraz, sVt) {
    const blok = blokPlanu(m.stvrte, teraz);
    const z = blok ? zdrojUseku(m, blok, sVt) : '';
    return z === TERAZ_BOJLER_TEXTS.m2.zdroj.slnko ? 'slnko' : z ? 'siet' : null;
}

function zdrojBehu(den, min, teraz, jeDraha) {
    const beh = den?.behy.find((x) => x.od <= min && min <= (x.do ?? teraz));
    if (!beh) return null;
    const q = beh.q?.[Math.max(0, Math.floor(min / BOJLER.qMin) - Math.floor(beh.od / BOJLER.qMin))];
    const [wh, siet] = q ?? [beh.wh, beh.whSiet];
    if (wh > 0 && siet / wh <= 0.5) return 'slnko';
    return jeDraha(min) ? 'vt' : 'siet';
}

function oznamText(b) {
    if (b.rucne || !b.termin) return null;
    return b.m2?.rezim === 'ucenie' ? TERAZ_BOJLER_TEXTS.oznam.odber : TERAZ_BOJLER_TEXTS.oznam.termin(minutesToTimeStr(b.termin.min));
}

const krivkaBojlera = (b) => krivkaVody(b.teploty ?? [], b.hranica ?? null, b.m2?.najnizsiaC ?? null);

export function bojlerDetail(b, now, tz, planDna = null, { tariff = null, server } = {}) {
    const mlci = mlciBojler(b, now, server);
    const T = TERAZ_BOJLER_TEXTS;
    const den = dnes(b, now, tz);
    const teraz = localMinutes(now, tz);
    const sVt = maDrahu(tariff, localDateKey(now, tz));
    const jeDraha = drahaDna(tariff, localDateKey(now, tz));
    const e = den ? energiaDna(den, tariff, teraz) : { slnko: 0, siet: 0, vt: 0 };
    return {
        nadpis: T.meno,
        varovanie: teplomerVarovanie(b, now, tz),
        ...(mlci
            ? {
                  ...tichaHlava(b, mlci, now, tz),
                  pas: pasDna(den && { ...den, poMin: localMinutes(new Date(b.kontaktAt), tz) }, teraz, tariff),
              }
            : {
                  pod: podDetail(b, den, now, tz, tariff) + prikon(b, now),
                  ...velkeAVeta(b, planDna, now, teraz, sVt),
                  pas: pasDna(den, teraz, tariff, planDna, zoSieteKvoliTerminu(b, planDna)),
              }),
        termin: terminOs(b, !!mlci),
        ...m2Casti(b, den, now, tz, { tariff, mlci: !!mlci }),
        voda: krivkaBojlera(b),
        rezim: { rucne: b.rucne, popis: b.rucne ? T.rezim.popisRucne : T.rezim.popisAppka },
        energia: casti(e, sVt),
        spolu: spoluKwh(casti(e, sVt)),
        hrial: velke([hrialText(den), vceraText(b, localDateKey(now, tz))].filter(Boolean).join(' · ')),
        dni: dniBojlera(b, den ? e : null, localDateKey(now, tz)),
        behyNadpis: PANEL_TEXTS.behy,
        behyPocet: den?.behy.length ? PANEL_TEXTS.dnes(den.behy.length) : '',
        behy: den ? den.behy.map((x) => behRiadok(x, { b, den, now, tz, jeDraha, sVt })) : [],
    };
}
