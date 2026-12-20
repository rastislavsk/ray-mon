import { MAPA_TYZDNA } from './config.js';
import { dayNameShort, fmt1, fmtSum, weekDayName } from './format.js';
import { detailVon, mapaOdcitanie, mapaPopis, sedemRangeText, tyzdenVeta, voiceTexts } from './messages.js';

const suma = (a) => a.reduce((x, y) => x + y, 0);

export const percentoSlnka = ({ slnko, spolu }) => (spolu > 0 ? Math.round((slnko / spolu) * 100) : 0);

export const vyrobaHodiny = (den, h) => (den.pol[h * 2].vyroba + den.pol[h * 2 + 1].vyroba) / 2;

export function celeCasti(casti, spolu) {
    const s = suma(casti);
    const presne = casti.map((v) => (s > 0 ? (v / s) * spolu : 0));
    const out = presne.map(Math.floor);
    const poradie = presne.map((_, i) => i).sort((a, b) => presne[b] - out[b] - (presne[a] - out[a]));
    for (const i of poradie.slice(0, s > 0 ? spolu - suma(out) : 0)) out[i]++;
    return out;
}

export function suctyTyzdna(sd) {
    const spolu = ( k) => suma(sd.dni.map((d) => d.spotreba[k]));
    const spotreba = { spolu: spolu('spolu'), slnko: spolu('slnko'), siet: spolu('siet'), draha: spolu('draha') };
    return { kwh: suma(sd.dni.map((d) => Math.round(d.day.kwhTotal))), spotreba, pct: percentoSlnka(spotreba) };
}

export function hodinyTyzdna(sd) {
    const hod = Array.from({ length: 24 }, (_, h) => h).filter((h) => sd.dni.some((d) => vyrobaHodiny(d, h) >= MAPA_TYZDNA.minKwh));
    const [od, po] = hod.length ? [hod[0], hod[hod.length - 1] + 1] : MAPA_TYZDNA.bezVyroby;
    const krok = po - od <= 12 ? 3 : 4;
    return { od, po, popisky: Array.from({ length: 24 }, (_, h) => h).filter((h) => h > od && h < po && h % krok === 0) };
}

export function farbaHodiny(kwh, max) {
    if (kwh < MAPA_TYZDNA.minKwh) return MAPA_TYZDNA.prazdna;
    const S = MAPA_TYZDNA.stupne;
    const k = Math.min(1, kwh / max) * (S.length - 1);
    const i = Math.min(S.length - 2, Math.floor(k));
    return `rgb(${S[i].map((a, j) => Math.round(a + (S[i + 1][j] - a) * (k - i))).join(',')})`;
}

export function tyzdenModel(input, sd, voice = 'drzy') {
    const T = voiceTexts(voice).SEDEM_TEXTS;
    const { kwh, spotreba: s, pct } = suctyTyzdna(sd);
    const odhad = input.known === 'poloha';
    const spolu = Math.round(s.spolu);
    const [slnko, siet, draha] = celeCasti([s.slnko, s.siet, s.draha], spolu);
    const zdroje = [
        { k:  ('slnko'), kwh: slnko },
        { k:  ('siet'), kwh: siet },
        ...(input.tariff.bands.some((b) => b.level === 'draha') ? [{ k:  ('draha'), kwh: draha }] : []),
    ];
    return {
        rozsah: [sedemRangeText(sd.dni[0].day.date, sd.dni[sd.dni.length - 1].day.date), odhad ? T.typical : '']
            .filter(Boolean)
            .join(' · '),
        odhad,
        velke: fmtSum(kwh, 0),
        veta: tyzdenVeta({ pct, slnko, spolu }),
        mapa: mapaTyzdna(sd),
        spotreba: {
            spolu: fmtSum(spolu, 0),
            zdroje: zdroje.map((z) => ({
                ...z,
                text: `${fmtSum(z.kwh, 0)} kWh`,
                podiel: spolu > 0 ? Math.round((z.kwh / spolu) * 1000) / 10 : 0,
            })),
            von: detailVon(suma(sd.dni.map((d) => Math.max(0, d.vyroba - d.spotreba.slnko))), { cele: true }),
        },
        kto: ktoTyzdna(sd, spolu),
    };
}

function ktoTyzdna(sd, spolu) {
    const ids =  (['klima', 'dom', 'bojler', 'spotrebice']);
    const kwh = celeCasti(
        ids.map((id) => suma(sd.dni.map((d) => Math.max(0, d.kto.find((k) => k.id === id)?.kwh ?? 0)))),
        spolu,
    );
    const riadky = ids
        .map((id, i) => ({ id, kwh: kwh[i] }))
        .filter((k) => k.kwh > 0)
        .sort((a, b) => b.kwh - a.kwh);
    return riadky.map((k) => ({ ...k, text: fmtSum(k.kwh, 0), sirka: Math.round((k.kwh / riadky[0].kwh) * 1000) / 10 }));
}

function mapaTyzdna(sd) {
    const M = MAPA_TYZDNA;
    const { od, po } = hodinyTyzdna(sd);
    const hodiny = Array.from({ length: po - od }, (_, i) => od + i);
    const v = Math.min(M.riadokMax, Math.floor(M.vyska / hodiny.length));
    const max = Math.max(M.minKwh, ...sd.dni.flatMap((d) => hodiny.map((h) => vyrobaHodiny(d, h))));
    const x = ( i) => M.x + i * M.stlpec;
    const y = ( h) => M.y + (h - od) * v;
    const dole = y(po);
    return {
        w: M.w,
        h: dole + M.spodok,
        dni: sd.dni.map((d, i) => ({ x: x(i) + M.stlpec / 2, meno: dayNameShort(d.day.date), pct: `${percentoSlnka(d.spotreba)} %` })),
        menoY: M.menoY,
        pctY: dole + M.pctPod,
        popisX: M.x + (sd.dni.length * M.stlpec) / 2,
        popisY: dole + M.popisPod,
        hodiny: hodiny
            .filter((_, i) => v >= M.riadokPopisok || i % 2 === 0)
            .map((h) => ({ x: M.x - M.hodinaPred, y: y(h) + v / 2 + 4, text: String(h) })),
        policka: sd.dni.flatMap((d, i) =>
            hodiny.map((h) => ({ d: i, h, x: x(i), y: y(h), w: M.stlpec, v, farba: farbaHodiny(vyrobaHodiny(d, h), max) })),
        ),
        skala: {
            farby: Array.from({ length: M.skala }, (_, i) => farbaHodiny((i / (M.skala - 1)) * max, max)),
            max: `${fmt1(max)} kWh`,
        },
        popis: mapaPopis(
            sd.dni.map((d, i) => {
                const naj = hodiny.reduce((a, h) => (vyrobaHodiny(d, h) > vyrobaHodiny(d, a) ? h : a), od);
                return { meno: weekDayName(d.day.date, i), hod: naj, kwh: vyrobaHodiny(d, naj), pct: percentoSlnka(d.spotreba) };
            }),
        ),
    };
}

export function odcitanieMapy(sd, policko, voice = 'drzy') {
    const den = policko && sd.dni[policko.d];
    if (!policko || !den) return { nadpis: '', text: voiceTexts(voice).SEDEM_TEXTS.detailTukni };
    return mapaOdcitanie({ meno: weekDayName(den.day.date, policko.d), hod: policko.h, kwh: vyrobaHodiny(den, policko.h) });
}

