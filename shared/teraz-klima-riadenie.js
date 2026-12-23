import { KLIMA_RIADENIE } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { pasmoIzby, posunCiel } from './klima-riadenie.js';
import { localDateKey, localMinutes } from './solar.js';

export const SKUSKA_TEXTS = {
    nazov: 'Skúška riadenia',
    intro: 'Appka zatiaľ len ukazuje, čo by nastavila. Klímu riadi človek.',
    stav: {
        nekuri: 'Klíma teraz nekúri, skúška čaká.',
        vonku: 'Teplomer vonku mlčí, skúška čaká.',
        ucenie: 'Appka sa ešte učí, ako dom drží teplo. Treba aspoň päť dní rôzneho počasia.',
    },
    kratko: ( t,  f) => `${t} · ${f}`,
    ventilator: ( f) =>
        f === null ? '–' : f === 'A' ? 'automaticky' : f === 'B' ? 'tichý' : `stupeň ${Number(f) - 2}`,
    riadky: {
        appka: 'Nastavila by',
        daikin: 'Na Daikine je',
        izba: 'V izbe',
        mlci: 'teplomer mlčí',
        pasmo: ( od,  po) => `má byť ${od} až ${po}`,
        riziko: 'Riziko námrazy',
        noc: 'V noci',
        nocT: ( t,  r) => `${t} · riziko ${r}`,
        pamat: 'Vonku za dva dni',
    },
    riziko: { nizke: 'nízke', stredne: 'stredné', vysoke: 'vysoké' },
    dovodT: {
        krivka: 'podľa počasia za dva dni',
        predpoved: 'počasie sa zmení',
        izba: 'izba je mimo pásma',
        prihriatie: 'prihreje pred studenou nocou',
    },
    dovodF: { ticho: 'ticho stačí', namraza: 'hrozí námraza', nestiha: 'izba sa nestíha dohriať' },
    clovek: ( co) => `Na Daikine ${co}`,
    appka: ( co) => `Appka ${co}`,
    dennik: 'Posledných 24 hodín',
    vcera: ( cas) => `včera ${cas}`,
    suhrn: ( dni,  r,  a,  d) =>
        `Skúška beží ${dni === 1 ? 'prvý deň' : `${dni}. deň`}. V priemere by appka nastavila ` +
        (Math.abs(r) < 0.1 ? 'to isté čo človek' : `o ${fmt1(Math.abs(r))} °C ${r > 0 ? 'viac' : 'menej'} ako človek`) +
        `. Ventilátor by išiel automaticky ${a} % času, na Daikine išiel ${d} %.`,
    ciel: {
        label: 'Cieľ v izbe',
        small: ( od,  po) => `${od} až ${po}, zatiaľ len pre skúšku riadenia`,
        menej: 'Znížiť cieľ v izbe',
        viac: 'Zvýšiť cieľ v izbe',
        chyba: 'Cieľ sa nepodarilo uložiť. Skús to znova.',
    },
};

const tep = (t) => (t === null ? '–' : `${fmt1(t).replace('-', '−')} °C`);

function zmena(z, p) {
    const T = SKUSKA_TEXTS;
    const appka = !p || p[1] !== z[1] || p[2] !== z[2];
    const daikin = !!p && (p[5] !== z[5] || p[6] !== z[6]);
    const text = ( t,  f) => T.kratko(tep(t), T.ventilator(f));
    const co = [...(appka ? [T.appka(text(z[1], z[2]))] : []), ...(daikin ? [T.clovek(text(z[5], z[6]))] : [])].join('. ');
    const preco = [...(!p || p[1] !== z[1] ? [T.dovodT[z[3]]] : []), ...(!p || p[2] !== z[2] ? [T.dovodF[z[4]]] : [])].join(', ');
    return { co, preco };
}

function riadky(s, k) {
    const T = SKUSKA_TEXTS;
    const R = T.riadky;
    if (!s.navrh) return [];
    const [od, po] = pasmoIzby(s.ciel);
    return [
        [R.appka, T.kratko(tep(s.navrh.st), T.ventilator(s.navrh.f))],
        [R.daikin, T.kratko(tep(k.stempC), T.ventilator(k.ventilator))],
        [R.izba, s.izba === null ? R.mlci : `${tep(s.izba)}, ${R.pasmo(fmt1(od), fmt1(po))}`],
        ...(s.pamat === null ? [] : [ ([R.pamat, tep(s.pamat)])]),
        ...(s.riziko ? [ ([R.riziko, T.riziko[s.riziko]])] : []),
        ...(s.noc ? [ ([R.noc, R.nocT(tep(s.noc.t), T.riziko[s.noc.riziko])])] : []),
    ];
}

export function skuskaPanel(s, k, now, tz) {
    if (!s) return null;
    const T = SKUSKA_TEXTS;
    const dnes = localDateKey(now, tz);
    const dennik = s.zaznam.map((z, i) => {
        const at = new Date(z[0] * 60000);
        const cas = minutesToTimeStr(localMinutes(at, tz));
        return { cas: localDateKey(at, tz) === dnes ? cas : T.vcera(cas), ...zmena(z, s.zaznam[i - 1]) };
    });
    const n = s.navrh;
    return {
        nazov: T.nazov,
        kratko: n ? T.kratko(tep(n.st), T.ventilator(n.f)) : '',
        intro: T.intro,
        riadky: riadky(s, k),
        veta:
            s.stav === 'ok' && n
                ? `${T.dovodT[n.dS]}, ${T.dovodF[n.dF]}`.replace(/^./, (x) => x.toUpperCase()) + '.'
                : s.stav === 'ok'
                  ? ''
                  : T.stav[s.stav],
        dennikNadpis: dennik.length ? T.dennik : '',
        dennik: dennik.reverse(),
        suhrn: s.suhrn ? T.suhrn(s.suhrn.dni, s.suhrn.rozdiel, s.suhrn.autoAppka, s.suhrn.autoDaikin) : '',
    };
}

export function cielRiadok(klima, stav) {
    const s = klima?.riadenie;
    if (!s) return null;
    const T = SKUSKA_TEXTS.ciel;
    const [od, po] = pasmoIzby(s.ciel);
    const volne = stav !== 'uklada';
    return {
        riadok: {
            label: T.label,
            small: T.small(fmt1(od), `${fmt1(po)} °C`),
            value: tep(s.ciel),
            menej: volne && s.ciel > KLIMA_RIADENIE.cielMin && posunCiel(s.ciel, -1) !== s.ciel,
            viac: volne && s.ciel < KLIMA_RIADENIE.cielMax && posunCiel(s.ciel, 1) !== s.ciel,
            menejL: T.menej,
            viacL: T.viac,
        },
        chyba: stav === 'chyba' ? T.chyba : '',
    };
}
