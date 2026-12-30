import { OZNAMENIA, VETRANIE } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { localDateKey, localMinutes } from './solar.js';
import { isObj } from './valid.js';

const V = VETRANIE;

export function pridajMinutu(body, m) {
    const min = Math.floor(m.at / 60000);
    const posl = body.at(-1);
    return posl && posl[0] >= min ? body : [...body, [min, Math.round(m.t * 10), Math.round(m.rh)]];
}

const posledny = (pp, f) => pp.filter(f).at(-1) ?? null;
const zmen = (pp, p, zmena) => pp.map((x) => (x.id === p.id ? { ...x, ...zmena } : x));
const pridaj = (pp, min, p) => [
    ...pp.filter((x) => x.od > min - V.dni * 1440).slice(1 - V.maxPripadov),
    { id: Math.max(min, (pp.at(-1)?.id ?? 0) + 1), ...p },
];

export function ukonciZabudnute(pp, min) {
    const p = posledny(pp, (x) => x.b !== null);
    return p && min - Number(p.b) >= V.maxMin ? zmen(pp, p, { b: null, do: Number(p.b) + V.maxMin }) : pp;
}

export function prudkaZmena(body) {
    const po = body.at(-1);
    if (!po) return null;
    const okno = body.filter((b) => b[0] >= po[0] - V.oknoMin);
    const od = ( i,  s) => {
        const kraj = Math.max(...okno.map((b) => s * b[i]));
        return  (okno.filter((b) => s * b[i] === kraj).at(-1));
    };
    for (const [druh, s, hranice] of  ([
        ['pokles', 1, V.pokles],
        ['rast', -1, V.rast],
    ]))
        for (const i of  ([1, 2])) {
            const b = od(i, s);
            if (s * (b[i] - po[i]) >= hranice[i - 1]) return { druh, od: b, po };
        }
    return null;
}

export function pridajVetranie(useky, body) {
    const po = body.at(-1);
    if (!po) return useky;
    const okno = body.filter((b) => b[0] >= po[0] - V.oknoMin);
    const zaciatky =  ([1, 2]).map((i) => {
        const naj = Math.max(...okno.map((b) => b[i]));
        return naj - po[i] >= V.spolu[i - 1] ?  (okno.filter((b) => b[i] === naj).at(-1))[0] : null;
    });
    if (zaciatky[0] === null || zaciatky[1] === null) return useky;
    const od = Math.min(zaciatky[0], zaciatky[1]);
    const posl = useky.at(-1);
    if (posl && od < posl[1] + V.oknoMin) return useky;
    return [...useky.filter((u) => u[1] > po[0] - V.dni * 1440), [od, od + V.drziMin]];
}

export const vetraSa = (useky, min) => useky.some(([od, po]) => min >= od && min < po);

function odPoklesu(p, min) {
    if (!p) return Infinity;
    return p.b === null ? min - Math.max(p.od, p.at ?? 0, p.do ?? 0) : 0;
}

function zapisRast(pp, min, novy) {
    const rast = posledny(pp, (x) => x.druh === 'rast');
    const navrat =
        odPoklesu(
            posledny(pp, (x) => x.druh === 'pokles'),
            min,
        ) < V.navratMin;
    return navrat || (rast && min - Number(rast.at) < V.odstupMin) ? pp : pridaj(pp, min, novy);
}

const smieSaPytat = (pp, min, minuta) =>
    minuta >= V.pytatOd && minuta < V.pytatDo && pp.filter((x) => x.p && Number(x.at) > min - minuta).length < V.maxOtazok;

export function krokVetrania(stare, body, minuta) {
    const min = body.at(-1)?.[0] ?? 0;
    const pp = ukonciZabudnute(stare, min);
    const z = prudkaZmena(body);
    if (!z) return { pripady: pp, otazka: null };
     const novy = {
        ...{ druh: z.druh, od: z.od[0], do: null, at: min, o: null, z: 'appka', p: false, b: null },
        ...{ pred: [z.od[1], z.od[2]], po: [z.po[1], z.po[2]] },
    };
    if (z.druh === 'rast') return { pripady: zapisRast(pp, min, novy), otazka: null };
    const pokles = posledny(pp, (x) => x.druh === 'pokles');
    if (pokles && odPoklesu(pokles, min) < V.odstupMin)
        return { pripady: pokles.at === null ? zmen(pp, pokles, { at: min, pred: novy.pred, po: novy.po }) : pp, otazka: null };
    const p = smieSaPytat(pp, min, minuta);
    const pripady = pridaj(pp, min, { ...novy, p });
    return { pripady, otazka: p ?  (pripady.at(-1)) : null };
}

export function zacniVetranie(stare, min) {
    const pp = ukonciZabudnute(stare, min);
    if (pp.some((x) => x.b !== null)) return pp;
    const p = posledny(pp, (x) => x.druh === 'pokles');
    if (p && p.o === null && min - Number(p.at) < V.spojMin) return zmen(pp, p, { o: 'ano', b: min });
    return pridaj(pp, min, {
        ...{ druh: 'pokles', od: min, do: null, at: null, o: 'ano', z: 'tlacidlo', p: false, b: min, pred: null, po: null },
    });
}

export function skonciVetranie(stare, min) {
    const pp = ukonciZabudnute(stare, min);
    const p = posledny(pp, (x) => x.b !== null);
    return p ? zmen(pp, p, { b: null, do: min }) : pp;
}

export const odpovedz = (pp, id, ano) => pp.map((x) => (x.id === id ? { ...x, o: ano ? 'ano' : 'nie' } : x));

export function akciaVetraniaZ(req) {
    if (['zacni', 'skonci', 'stav', 'minuty'].includes(req.co)) return { co: req.co };
    return req.co === 'odpoved' && Number.isInteger(req.id) && typeof req.ano === 'boolean'
        ? { co: 'odpoved', id: req.id, ano: req.ano }
        : null;
}

export function poAkcii(pp, a, min) {
    if (a.co === 'odpoved') return odpovedz(pp, a.id, a.ano);
    return a.co === 'zacni' ? zacniVetranie(pp, min) : a.co === 'skonci' ? skonciVetranie(pp, min) : ukonciZabudnute(pp, min);
}

export const infoVetrania = (pp, min) => ukonciZabudnute(pp, min).filter((x) => x.druh === 'pokles' && x.od > min - 2 * 1440);

const cisloAleboNic = (v) => v === null || (typeof v === 'number' && Number.isFinite(v));
const dvojica = (v) => v === null || (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number'));
export const vetranieZ = (raw) =>
    Array.isArray(raw)
        ? raw.filter(
              (x) =>
                  isObj(x) &&
                  Number.isInteger(x.id) &&
                  typeof x.od === 'number' &&
                  [x.do, x.at, x.b].every(cisloAleboNic) &&
                  [x.pred, x.po].every(dvojica) &&
                  [null, 'ano', 'nie'].includes( (x.o)),
          )
        : null;

export const VETRANIE_TEXTS = {
    otazka: ( cas) => `Vetráš? (${cas})`,
    teplota: ( a,  b) => `teplota klesla z ${a} na ${b} °C`,
    vlhkost: ( a,  b) => `vlhkosť klesla z ${a} na ${b} %`,
    vIzbe: ( co) => `V izbe ${co}.`,
    ano: 'Áno, vetrám',
    nie: 'Nie',
    neulozene: 'Odpoveď sa neuložila. Skús to znova.',
    zacni: 'Vetrám',
    skonci: 'Dovetrané',
    navod: 'Ťukni, keď otvoríš okno.',
    bezi: ( cas) => `Vetráš od ${cas}. Po hodine sa zápis ukončí sám.`,
    dnes: ( casy) => `Dnes zapísané: ${casy}`,
    vcera: ( cas) => `včera ${cas}`,
    caka: ( cas) => `Vetranie, ${cas}?`,
    anoKratko: 'Áno',
    oznam: 'Pýtať sa oznámením',
    chyba: 'Nepodarilo sa to uložiť, skús znova.',
    zakazane: 'Oznámenia appka nemá povolené.',
};

function coKleslo({ pred, po }) {
    const T = VETRANIE_TEXTS;
    if (!pred || !po) return '';
    const casti = [
        ...(pred[0] > po[0] ? [T.teplota(fmt1(pred[0] / 10), fmt1(po[0] / 10))] : []),
        ...(pred[1] > po[1] ? [T.vlhkost(pred[1], po[1])] : []),
    ];
    return casti.length ? T.vIzbe(casti.join(' a ')) : '';
}

const cas = (min, tz) => minutesToTimeStr(localMinutes(new Date(min * 60000), tz));

export const znackaVetrania = (id) => `${OZNAMENIA.vetranie}-${id}`;

export const otazkaVetrania = (p, tz) => ({
    title: VETRANIE_TEXTS.otazka(cas(p.od, tz)),
    body: coKleslo(p),
    tag: znackaVetrania(p.id),
    vetranie: p.id,
    akcie: [
        { action: 'vetranie-ano', title: VETRANIE_TEXTS.ano },
        { action: 'vetranie-nie', title: VETRANIE_TEXTS.nie },
    ],
});

export function vetraniePanel(pripady, now, tz) {
    if (!pripady) return null;
    const T = VETRANIE_TEXTS;
    const pp = infoVetrania(pripady, Math.floor(now.getTime() / 60000));
    const den = ( min) => localDateKey(new Date(min * 60000), tz);
    const dnes = localDateKey(now, tz);
    const kedy = ( min) => (den(min) === dnes ? cas(min, tz) : T.vcera(cas(min, tz)));
    const bezi = pp.find((x) => x.b !== null);
    const zapisane = pp.filter((x) => x.o === 'ano' && x.b === null && den(x.od) === dnes);
    const casy = zapisane.map((x) => (x.do === null ? cas(x.od, tz) : `${cas(x.od, tz)} – ${cas(x.do, tz)}`)).join(', ');
    return {
        bezi: !!bezi,
        tlacidlo: bezi ? T.skonci : T.zacni,
        stav: bezi ? T.bezi(cas(bezi.od, tz)) : casy ? T.dnes(casy) : T.navod,
        cakaju: pp
            .filter((x) => x.o === null)
            .map((x) => ({ id: x.id, nadpis: T.caka(kedy(x.od)), text: coKleslo(x) }))
            .reverse(),
    };
}
