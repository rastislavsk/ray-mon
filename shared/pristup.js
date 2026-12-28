import { PRISTUP } from './config.js';
import { isObj } from './valid.js';
import { lenPozera, menoZnacky, minulyCas, sposobOf } from './zdroje.js';

const SLACK_MS = 10 * 1000;
const DEN_MS = 24 * 60 * 60 * 1000;

export function parseOdmietnutie(raw) {
    if (!isObj(raw)) return null;
    const o =  (raw);
    if (typeof o.pecat !== 'string' || !o.pecat || !Number.isInteger(o.n) || !Number.isFinite(o.at)) return null;
    return {
        pecat: o.pecat,
        n: Math.max(1,  (o.n)),
        at:  (o.at),
        kod: typeof o.kod === 'string' ? o.kod.slice(0, 40) : '',
        skusene: o.skusene === true,
    };
}

const patri = (o, zdroj) => !!o && !!zdroj && o.pecat === zdroj.pecat;

export function odmietnute(prev, zdroj, now, kod, skusene) {
    const n = prev && patri(prev, zdroj) ? prev.n + 1 : 1;
    return { pecat: zdroj.pecat, n, at: now.getTime(), kod, skusene };
}

export const neplati = (o, zdroj) => patri(o, zdroj) &&  (o).n >= PRISTUP.odmietnutia;

export function znovaDue(o, zdroj, now, lastAt = 0) {
    if (!o || !zdroj || !patri(o, zdroj)) return null;
    const s = sposobOf(zdroj.sposob);
    const wait = neplati(o, zdroj) ? PRISTUP.skusMs : (s?.intervalMs ?? 0) - SLACK_MS;
    const rezerva = s?.intervalMs ?? 0;
    return now.getTime() - Math.max(minulyCas(o.at, now, rezerva), minulyCas(lastAt, now, rezerva)) >= wait;
}

export function dniDoKonca(zdroj, now) {
    if (!zdroj?.platiDo) return null;
    const left = Date.parse(zdroj.platiDo) - now.getTime();
    return left <= PRISTUP.pripomenutMs ? Math.max(0, Math.ceil(left / DEN_MS)) : null;
}

function zaDni(n) {
    if (n <= 0) return 'dnes';
    return `o ${n} ${n === 1 ? 'deň' : n < 5 ? 'dni' : 'dní'}`;
}

function denMesiac(iso, timeZone) {
    const p = new Intl.DateTimeFormat('sk-SK', { timeZone, day: 'numeric', month: 'numeric' }).formatToParts(new Date(iso));
    const v = ( t) => p.find((x) => x.type === t)?.value ?? '';
    return `${v('day')}. ${v('month')}.`;
}

export function neplatiOf(s) {
    const p = pristupModel({ zdroj: s.zdroj, pristup: s.pristup, now: s.now, timezone: s.site.timezone });
    return p && p.druh === 'neplati' ? p : null;
}

function uvodZnova(dovod, kod) {
    const cislo = kod.split(':')[1] ?? '';
    const sKodom = cislo ? dovod.replace(/^([^.]*)\./, `$1 (kód ${cislo}).`) : dovod;
    return cislo === '20400' ? `${sKodom} Ak je účet prihlásený aj inde, napríklad v Shelly, odhlás ho tam.` : sKodom;
}

const ODHLASENY = 'Tento telefón bol odhlásený. Pripoj ho znova heslom k účtu Huawei.';

const neplatiOdkaz = (znacka, o) => ({
    druh:  ('neplati'),
    riadok: 'Prístup k domácnosti skončil',
    hlavicka: 'vypýtaj si nový odkaz',
    tone: 'prístup k meraniu neplatí',
    stav: `${znacka} · prístup neplatí`,
    stavKratko: 'prístup neplatí',
    karta: {
        nadpis: 'Vypýtaj si nový odkaz',
        text: 'Prístup k tejto domácnosti už neplatí, nový ti pošle ten, kto ju nastavil. Dovtedy appka ukazuje odhad z predpovede.',
        skus: o.skusene ? 'Prístup stále neplatí.' : '',
        tlacidlo: '',
    },
    statistika: 'Prístup k domácnosti skončil, dnešok len odhadujem z predpovede. Súčty sa ukážu, keď otvoríš nový odkaz.',
    sprievodca: { nadpis: 'Vypýtaj si nový odkaz', uvod: '' },
});

function neplatiModel(zdroj, sposob, o, now) {
    const znacka = menoZnacky(zdroj.sposob);
    if (lenPozera(zdroj)) return neplatiOdkaz(znacka, o);
    const vyprsal = !!zdroj.platiDo && Date.parse(zdroj.platiDo) <= now.getTime() && sposob.vyprsal;
    const odhlasene = o.kod === 'odhlasene';
    const dovod = odhlasene ? ODHLASENY : vyprsal || sposob.neplati;
    const coSaStalo = odhlasene ? 'Tento telefón bol odhlásený' : `${znacka} prestal prijímať prístup`;
    const skus = odhlasene ? '' : `${znacka} prístup stále neprijíma. Skús to znova o hodinu, alebo meranie pripoj znova.`;
    return {
        druh:  ('neplati'),
        riadok: coSaStalo,
        hlavicka: 'meranie treba pripojiť znova',
        tone: 'prístup k meraniu neplatí',
        stav: `${znacka} · prístup neplatí`,
        stavKratko: 'prístup neplatí',
        karta: {
            nadpis: 'Meranie treba pripojiť znova',
            text: `${dovod} Kým meranie nepripojíš, appka ukazuje odhad z predpovede.`,
            skus: o.skusene ? skus : '',
            tlacidlo: 'Pripojiť znova',
        },
        statistika: `${coSaStalo}, dnešok len odhadujem z predpovede. Súčty za mesiac, rok aj celý čas sa ukážu, keď meranie pripojíš znova v Nastavení.`,
        sprievodca: { nadpis: `Pripoj ${znacka} znova`, uvod: uvodZnova(dovod, o.kod) },
    };
}

function vyprsiModel(zdroj, sposob, now, timezone) {
    const dni = dniDoKonca(zdroj, now);
    if (dni === null || !zdroj.platiDo || !sposob.obnova || lenPozera(zdroj)) return null;
    const znacka = menoZnacky(zdroj.sposob);
    const nadpis = `Prístup od ${znacka} vyprší ${zaDni(dni)}`;
    const datum = denMesiac(zdroj.platiDo, timezone);
    return {
        druh:  ('vyprsi'),
        stav: `${znacka} · platí do ${datum}`,
        stavKratko: `platí do ${datum}`,
        karta: { nadpis, text: sposob.obnova.text, skus: '', tlacidlo: 'Obnoviť prístup' },
        sprievodca: { nadpis: `Obnov prístup ${znacka}`, uvod: `${nadpis}. ${sposob.obnova.text}` },
    };
}

export function pristupModel({ zdroj, pristup, now, timezone }) {
    const sposob = zdroj && sposobOf(zdroj.sposob);
    if (!zdroj || !sposob) return null;
    if (pristup && neplati(pristup, zdroj)) return neplatiModel(zdroj, sposob, pristup, now);
    return vyprsiModel(zdroj, sposob, now, timezone);
}
