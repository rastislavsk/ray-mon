import { nahradyCasti } from '../shared/domacnost.js';
import { bezCasti, castiNahrad, krokOpravy } from '../shared/oprava.js';
import { settingsFrom } from '../shared/settings.js';
import { stepEdit } from '../shared/setup-flow.js';
import { domacnostZWorkera } from './data.js';
import { zladDomacnost } from './domacnost.js';
import { panelChange } from './state.js';
import { saveNahrady, saveSettings } from './storage.js';

const nastavenieDomacnosti = async (pecat) => (await domacnostZWorkera(pecat))?.nastavenie?.n ?? null;

async function vratPolohu(store, refresh) {
    const zdroj = store.get().zachranene?.zdroj;
    const n = zdroj?.sposob === 'huawei-northbound' ? await nastavenieDomacnosti(zdroj.pecat) : null;
    const s = store.get();
    if (!n || !s.zachranene || s.settingsDraft.site.name || s.incoming) return;
    const zlaTarifa = nahradyCasti(s.nahrady, ['tarifa']).length > 0;
    const obnovene = nahradyCasti(s.nahrady, zlaTarifa ? ['elektraren', 'tarifa'] : ['elektraren']);
    const nove = settingsFrom({ ...n.elektraren, tariff: zlaTarifa ? n.tarifa : s.zachranene.tariff, zdroj: s.zachranene.zdroj });
    const nahrady = bezCasti(s.nahrady, obnovene);
    if (!saveSettings(nove)) return;
    saveNahrady(nahrady);
    store.setState({
        ...nove,
        known: 'elektraren',
        settingsDraft: nove,
        settingsRev: s.settingsRev + 1,
        setupLive: true,
        setupStep: null,
        zachranene: null,
        nahrady,
        opravaBublina: { druh: 'server', casti: obnovene },
        forecast: null,
        loading: true,
    });
    await refresh();
}

export async function initOprava(store, refresh) {
    if (store.get().zachranene) return vratPolohu(store, refresh);
    if (!castiNahrad(store.get().nahrady).length) return;
    await zladDomacnost(store, refresh);
    const s = store.get();
    const casti = castiNahrad(s.nahrady);
    if (casti.length && !s.opravaBublina) store.setState({ opravaBublina: { druh: 'nahrada', casti } });
}

export function initOpravaBublina(store, dom) {
    dom.opravaBublinaOk.addEventListener('click', () => store.setState({ opravaBublina: null }));
    dom.opravaBublinaOprav.addEventListener('click', () => {
        const s = store.get();
        const casti = s.opravaBublina?.casti ?? [];
        const krok = casti.length === 1 ? krokOpravy(casti[0]) : null;
        store.setState({
            ...panelChange(s.panel, 'nastavenie'),
            nsOpen: casti.length === 1 && casti[0] === 'doma' ? 'doma' : 'elektraren',
            ...(krok ? stepEdit(s, krok, true) : {}),
            opravaBublina: null,
        });
    });
}
