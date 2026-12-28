import { nahradyCasti, nastavenieTelefonu, odtlacky, zladenie } from '../shared/domacnost.js';
import { bezCasti } from '../shared/oprava.js';
import { settingsFrom } from '../shared/settings.js';
import { savedSettings } from '../shared/setup-flow.js';
import { lenPozera } from '../shared/zdroje.js';
import { vypniOznamyVeci } from './doma-oznam.js';
import { domacnostZWorkera } from './data.js';
import { loadZladene, saveDoma, saveNahrady, saveSettings, saveZladene } from './storage.js';

const meno = (zdroj) => `${zdroj.sposob}|${zdroj.nazov}`;

const volny = (s) => s.known === 'elektraren' && s.setupStep === null && !s.incoming && s.zdroj?.sposob === 'huawei-northbound';

let bezi = null;

export async function zladDomacnost(store, refresh, { prve = false } = {}) {
    if (bezi && !prve) return false;
    await bezi;
    const s = store.get();
    if (!s.zdroj || !volny(s)) return false;
    bezi = zlad(store, refresh, s.zdroj, prve).finally(() => (bezi = null));
    return bezi;
}

async function zlad(store, refresh, { pecat, sposob, nazov }, prve) {
    const z = `${sposob}|${nazov}`;
    const teraz = () => {
        const s = store.get();
        return volny(s) && s.zdroj && meno(s.zdroj) === z ? s : null;
    };
    const krok = (
         s,
         spolocne,
    ) =>
        zladenie({
            moje: nastavenieTelefonu(s),
            spolocne,
            zladene: loadZladene(z),
            z,
            pozera: lenPozera(s.zdroj),
            prve,
            nahrady: s.nahrady,
        });
    const r = await domacnostZWorkera(pecat);
    let s = teraz();
    if (!r || !s) return false;
    let k = krok(s, r.nastavenie);
    if (k.posli) {
        const poslane = k.posli;
        const zmenene =  (Object.keys(poslane));
        const odtlackyPoslanych = odtlacky({ ...nastavenieTelefonu(s), ...poslane });
        const po = await domacnostZWorkera(pecat, poslane);
        s = teraz();
        if (!po?.nastavenie || !s) return false;
        const potvrdene = Object.fromEntries(zmenene.map((c) => [c, odtlackyPoslanych[c]]));
        const pred = loadZladene(z) ?? k.zladene;
        saveZladene({ ...pred, k: { ...pred.k, ...potvrdene } });
        k = krok(s, po.nastavenie);
    }
    saveZladene(k.zladene);
    if (k.prevezmi) prevezmi(store, refresh, s, k.prevezmi);
    return true;
}

function prevezmi(store, refresh, s, n) {
    const e = n.elektraren;
    const nove = e
        ? settingsFrom({ ...e, tariff: n.tarifa ?? s.tariff, zdroj: s.zdroj })
        : { ...savedSettings(s), tariff: n.tarifa ?? s.tariff };
    if (e || n.tarifa) {
        saveSettings(nove);
        store.setState({
            tariff: nove.tariff,
            settingsDraft: nove,
            settingsRev: s.settingsRev + 1,
            setupKwp: null,
            ...(e ? { site: nove.site, plant: nove.plant, forecast: null, loading: true } : {}),
        });
    }
    if (n.doma) {
        const doma = n.doma;
        saveDoma(doma);
        store.setState({ doma });
        for (const id of s.doma) if (!doma.includes(id)) vypniOznamyVeci(store, id, doma);
    }
    const obnovene = nahradyCasti(s.nahrady,  (Object.keys(n)));
    if (obnovene.length) {
        const nahrady = bezCasti(s.nahrady, obnovene);
        saveNahrady(nahrady);
        store.setState({ nahrady, opravaBublina: { druh: 'server', casti: obnovene } });
    }
    if (e) void refresh();
}
