import { chybaOznamu } from './oznam-stav.js';
import { ZASUVKA } from './config.js';
import { fmt1, minutesToTimeStr } from './format.js';
import { klimaUkaz } from './klima.js';
import { voiceTexts } from './messages-core.js';
import { TERAZ_BEZI } from './messages-teraz.js';
import { AUTO_NABIJA_TEXTS, autoMeria } from './auto-nabija.js';
import { stavWallboxu, wallboxSekcia } from './nastavenie-auto.js';
import { bojlerSekcia, stavRiadenia, teplomerRiadok, terminObjem } from './nastavenie-bojler.js';
import { klimaSekcia, stavKlimy } from './nastavenie-klima.js';
import { pripojenieSvetla, SVETLO_NAST_TEXTS, svetloSekcia } from './svetlo.js';
import { IZBA_NAST_TEXTS, izbaSekcia, pripojenieIzby } from './izba.js';
import { pripojenieVonku, vonkuSekcia } from './nastavenie-vonku.js';
import { stavZasuvky, zasuvkaSekcia } from './nastavenie-zasuvka.js';
import { bojlerRiadeny, TERAZ_BOJLER_TEXTS } from './teraz-bojler.js';
import { DOMA_DEVICES } from './doma.js';
import { ineText } from './ine-shelly.js';
import { lenPozera } from './zdroje.js';
import { klucOkna, suhrnZasuviek, ZASUVKY_NAST_TEXTS, zasuvkaOkno, zasuvkyMeraju, zasuvkySekcia } from './nastavenie-zasuvky.js';

export const NS_OKNA =  (['bojler', 'klima', 'svetlo', 'izba', 'vonku', 'auto', 'zasuvky', ...ZASUVKA.veci]);
export function nsOkno(v) {
    if (typeof v !== 'string') return null;
    return NS_OKNA.find((o) => o === v) ?? (klucOkna(v) ?  (v) : null);
}

export const DOMA_TEXTS = {
    nazvy: {
        auto: 'Elektromobil',
        klima: 'Klimatizácia',
        svetlo: 'Svetlo',
        izba: 'Teplomer v izbe',
        vonku: 'Teplomer vonku',
        zasuvky: ZASUVKY_NAST_TEXTS.nazov,
    },
    nic: 'zatiaľ nič',
    pocet: ( n) => `${n} ${n < 5 ? 'veci' : 'vecí'}`,
    neozyva: ( co) => `${co} sa neozýva`,
    neozyvaju: ( n) => `${n} sa neozývajú`,
    note: 'Plán dňa a ranné oznámenie rátajú len so zapnutým.',
    zamknute: {
        bojler: 'riadi ho zásuvka',
        klima: 'číta ju Shelly',
        svetlo: 'žiarovka je pripojená',
        izba: 'teplomer je pripojený',
        vonku: 'teplomer je pripojený',
        auto: 'meria ho Shelly',
        zasuvky: 'ozývajú sa',
    },
    pripojenie: {
        zasuvka: 'Zásuvka Shelly',
        bojler: 'Riadenie zo zásuvky',
        teplomer: 'Teplomer',
        klima: 'Shelly, ktoré ju číta',
        svetlo: 'Žiarovka Shelly',
        izba: 'Teplomer Shelly',
        vonku: 'Teplomer Shelly BLU H&T',
        wallbox: 'Shelly pri wallboxe',
        auto: 'Oznámenia o nabíjaní',
    },
    oznamenia: 'Oznámenia',
    nepripojena: 'nepripojená',
    nepripojene: 'nepripojené',
    nepripojeny: 'nepripojený',
    bezi: ( w) => `beží · ${fmt1(w / 1000)} kW`,
    auto: { vypnute: 'vypnuté', oba: 'začiatok a koniec', z: 'začiatok', k: 'koniec' },
    zasuvkaOznamPozn: 'platí pre všetky zásuvky spotrebičov',
};

export function zamknuteVeci(s) {
    const T = DOMA_TEXTS.zamknute;
    return {
        ...(bojlerRiadeny(s.bojler ?? null, s.now) ? { bojler: T.bojler } : {}),
        ...(klimaUkaz(s.klima ?? null, s.now.getTime()) ? { klima: T.klima } : {}),
        ...(s.svetlo ? { svetlo: T.svetlo } : {}),
        ...(s.izba ? { izba: T.izba } : {}),
        ...(s.vonku?.par ? { vonku: T.vonku } : {}),
        ...(autoMeria(s.autoNabija, s.now.getTime()) ? { auto: T.auto } : {}),
        ...(zasuvkyMeraju(s) ? { zasuvky: T.zasuvky } : {}),
    };
}

export const domaUcinne = (s) => [...new Set([...s.doma, ...Object.keys(zamknuteVeci(s))])];

function stavAuta(o) {
    const T = DOMA_TEXTS.auto;
    if (!o.z && !o.k) return { tone: 'wait', text: T.vypnute };
    return { tone: 'ok', text: o.z && o.k ? T.oba : o.z ? T.z : T.k };
}

function riadokZasuvky(s, vec) {
    const z = s.zasuvky?.[vec];
    if (!z) return { tone: 'wait', text: DOMA_TEXTS.nepripojena };
    const stav = stavZasuvky(s, vec);
    return stav.tone === 'ok' && z.bezi ? { tone: 'ok', text: DOMA_TEXTS.bezi(z.w) } : stav;
}

const riadokSvetla = (s) =>
    s.svetlo ? pripojenieSvetla(s.svetlo, s.now, s.site.timezone) : { tone: 'wait', text: SVETLO_NAST_TEXTS.nikdy };

const JEDNO_PRIPOJENIE = {
    klima: (s) => (s.klima ? stavKlimy(s.klima, s.now, s.site.timezone) : { tone: 'wait', text: DOMA_TEXTS.nepripojena }),
    svetlo: riadokSvetla,
    izba: (s) => (s.izba ? pripojenieIzby(s.izba, s.now, s.site.timezone) : { tone: 'wait', text: IZBA_NAST_TEXTS.nikdy }),
    vonku: (s) => pripojenieVonku(s.vonku, s.now, s.site.timezone, s.voice),
};

function pripojenia(s, id) {
    const P = DOMA_TEXTS.pripojenie;
    const tz = s.site.timezone;
    if (ZASUVKA.veci.includes(id)) {
        return [{ cast: 'zasuvka', label: P.zasuvka, stav: riadokZasuvky(s, id) }];
    }
    if (id === 'bojler') {
        const b = s.bojler ?? null;
        return [
            { cast: 'bojler', label: P.bojler, stav: b ? stavRiadenia(b, s.now, tz) : { tone: 'wait', text: DOMA_TEXTS.nepripojene } },
            {
                cast: 'teplomer',
                label: P.teplomer,
                stav: s.teplomer?.on ? teplomerRiadok(b, s.now, tz) : { tone: 'wait', text: DOMA_TEXTS.nepripojeny },
            },
        ];
    }
    if (id === 'auto') {
        return [
            { cast: 'wallbox', label: P.wallbox, stav: stavWallboxu(s) },
            { cast: 'auto', label: P.auto, stav: stavAuta(s.autoOznam ?? { z: false, k: false }) },
        ];
    }
    const jedno = JEDNO_PRIPOJENIE[id];
    return jedno ? [{ cast:  (id), label: P[ (id)], stav: jedno(s) }] : [];
}

function oznamOkna(s, okno) {
    if (okno === 'bojler') {
        const T = TERAZ_BOJLER_TEXTS.oznam;
        const termin = s.bojler ? terminObjem(s.bojler).termin : null;
        return {
            prepinace: [
                { key: 'bojler', label: T.nazov, small: '', on: s.bojlerOznam ?? false },
                ...(termin === null
                    ? []
                    : [
                          {
                              key:  ('bojlerTermin'),
                              label: T.termin(minutesToTimeStr(termin)),
                              small: '',
                              on: s.bojlerTerminOznam ?? false,
                          },
                      ]),
            ],
            busy: s.bojlerOznamStav === 'uklada' || s.bojlerTerminOznamStav === 'uklada',
            chyba: chybaOznamu(s.bojlerOznamStav, T) || chybaOznamu(s.bojlerTerminOznamStav, T),
        };
    }
    if (okno === 'auto') {
        const T = AUTO_NABIJA_TEXTS;
        const o = s.autoOznam ?? { z: false, k: false };
        return {
            prepinace: [
                { key: 'z', label: T.oznamZ, small: '', on: o.z },
                { key: 'k', label: T.oznamK, small: '', on: o.k },
            ],
            busy: s.autoOznamStav === 'uklada',
            chyba: chybaOznamu(s.autoOznamStav, T),
        };
    }
    if (ZASUVKA.veci.includes(okno)) {
        const T = TERAZ_BEZI.zasuvka;
        return {
            prepinace: [{ key: 'zasuvka', label: T.oznam, small: DOMA_TEXTS.zasuvkaOznamPozn, on: s.zasuvkaOznam ?? false }],
            busy: s.zasuvkaOznamStav === 'uklada',
            chyba: chybaOznamu(s.zasuvkaOznamStav, T),
        };
    }
    return { prepinace: [], busy: false, chyba: '' };
}

function sekciaZariadenia(s, id) {
    const nb = s.zdroj?.sposob === 'huawei-northbound';
    return {
        svetlo: nb && id === 'svetlo' ? svetloSekcia(s) : null,
        izba: nb && id === 'izba' ? izbaSekcia(s) : null,
        vonku: nb && id === 'vonku' ? vonkuSekcia(s) : null,
    };
}

function oknoModel(s, veci) {
    const id = nsOkno(s.appSheet);
    const vlastne = !!id && (id === 'zasuvky' || !!klucOkna(id));
    const vec = id && veci.find((v) => v.okno === (vlastne ? 'zasuvky' : id));
    if (!id || !vec) return null;
    if (vlastne) return oknoZasuviek(s, id);
    const ucinne = { ...s, doma: domaUcinne(s) };
    const oznam = oznamOkna(s, id);
    const casti = Object.fromEntries(vec.pripojenia.filter((p) => p.cast !== 'auto').map((p) => [p.cast, p.label]));
    return {
        id,
        title: vec.name,
        oznamNadpis: oznam.prepinace.length ? DOMA_TEXTS.oznamenia : '',
        casti,
        ...oznam,
        ine: ineText(s, id),
        bojler: id === 'bojler' ? bojlerSekcia(ucinne) : null,
        klima: id === 'klima' ? klimaSekcia(s) : null,
        ...sekciaZariadenia(s, id),
        zasuvka: casti.zasuvka ? zasuvkaSekcia({ ...s, zasuvkaVec: id }) : casti.wallbox ? wallboxSekcia(s) : null,
        zasuvky: null,
        vlastna: null,
    };
}

function oknoZasuviek(s, id) {
    const vlastna = id === 'zasuvky' ? null : zasuvkaOkno(s);
    if (id !== 'zasuvky' && !vlastna) return null;
    return {
        id,
        title: vlastna ? vlastna.title : ZASUVKY_NAST_TEXTS.nazov,
        oznamNadpis: '',
        casti:  ({}),
        prepinace:  ([]),
        busy: false,
        chyba: '',
        ine: vlastna ? ineText(s, id, { k: vlastna.k, meno: vlastna.title }) : '',
        bojler: null,
        klima: null,
        svetlo: null,
        izba: null,
        vonku: null,
        zasuvka: null,
        zasuvky: vlastna ? null : zasuvkySekcia(s),
        vlastna,
    };
}

function suhrnVeci(zamknute, pp, bezi) {
    const ticho = pp.find((p) => p.stav.tone === 'stale');
    if (ticho) return { tone: 'stale', text: pp.length > 1 ? `${ticho.label} · ${ticho.stav.text}` : ticho.stav.text };
    if (zamknute) return { tone: '', text: zamknute };
    const zasuvka = pp.find((p) => p.cast === 'zasuvka' && p.stav.tone === 'ok');
    return bezi && zasuvka ? zasuvka.stav : null;
}

function podnadpis(zapnute, tiche) {
    const T = DOMA_TEXTS;
    if (!zapnute.length) return T.nic;
    if (zapnute.length === 1) return tiche.length ? T.neozyva(zapnute[0].name) : zapnute[0].name;
    const pocet = T.pocet(zapnute.length);
    if (tiche.length > 1) return `${pocet} · ${T.neozyvaju(tiche.length)}`;
    return tiche.length ? `${pocet} · ${T.neozyva(tiche[0].name.toLowerCase())}` : pocet;
}

function riadokZasuviek(s, smie, zamknute) {
    const okno = smie ?  ('zasuvky') : null;
    return { okno, suhrn: (okno && suhrnZasuviek(s)) || (zamknute ? { tone: '', text: zamknute } : null) };
}

export function domaSekcia(s, title) {
    const T = DOMA_TEXTS;
    const names = voiceTexts(s.voice).MOZEM_ITEM_TEXTS;
    const meno = ( id) => T.nazvy[id] ?? names[id].name;
    const huawei = s.zdroj?.sposob === 'huawei-northbound';
    const zamk = zamknuteVeci(s);
    const ucinne = domaUcinne(s);
    const veci = DOMA_DEVICES.map((id) => {
        const on = ucinne.includes(id);
        const pp = on && huawei ? pripojenia(s, id) : [];
        const zamknute = zamk[id] ?? '';
        if (id === 'zasuvky') return { id, name: meno(id), on, zamknute, ...riadokZasuviek(s, on && huawei, zamknute), pripojenia: pp };
        const okno = (pp.length && nsOkno(id)) || null;
        return { id, name: meno(id), on, zamknute, okno, suhrn: suhrnVeci(zamknute, pp, !!s.zasuvky?.[id]?.bezi), pripojenia: pp };
    });
    const pozera = huawei && lenPozera(s.zdroj);
    const tiche = veci.filter((v) => v.pripojenia.some((p) => p.stav.tone === 'stale') || v.suhrn?.tone === 'stale');
    return {
        title,
        hint: podnadpis(
            veci.filter((v) => v.on),
            tiche,
        ),
        veci: pozera ? veci.filter((v) => v.on) : veci,
        pozera,
        note: pozera ? '' : T.note,
        okno: oknoModel(s, veci),
    };
}
