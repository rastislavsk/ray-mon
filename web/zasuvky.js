import { vlastneZasuvky } from './data.js';

let poslany = 0;

const tenIsty = (store, zdroj) => {
    const teraz = store.get().zdroj;
    return teraz?.sposob === zdroj.sposob && teraz.nazov === zdroj.nazov;
};

export async function obnovZasuvky(store) {
    const { zdroj } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++poslany;
    const r = await vlastneZasuvky(zdroj.pecat, null);
    if (r && cislo === poslany && tenIsty(store, zdroj)) store.setState({ vlastne: r.zasuvky });
}

export async function zmenZasuvky(store, akcia) {
    const { zdroj, zasuvkyUi } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound' || zasuvkyUi.uklada) return false;
    store.setState({ zasuvkyUi: { ...zasuvkyUi, uklada: true, chyba: null, pridana: null } });
    const cislo = ++poslany;
    const r = await vlastneZasuvky(zdroj.pecat, akcia);
    const ok = !!r && !r.chyba;
    const ui = store.get().zasuvkyUi;
    store.setState({
        ...(r && tenIsty(store, zdroj) && cislo === poslany ? { vlastne: r.zasuvky } : {}),
        zasuvkyUi: {
            ...ui,
            uklada: false,
            chyba: r ? r.chyba : 'siet',
            pridana: ok && akcia.a === 'pridaj' ? akcia.n : null,
            zmaz: ok ? null : ui.zmaz,
        },
    });
    return ok;
}
