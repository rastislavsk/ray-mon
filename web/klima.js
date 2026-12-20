import { stavKlimy } from './data.js';

let poslany = 0;

export async function obnovKlimu(store) {
    const { zdroj } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++poslany;
    const r = await stavKlimy(zdroj.pecat);
    const teraz = store.get().zdroj;
    if (!r || cislo !== poslany || teraz?.sposob !== zdroj.sposob || teraz.nazov !== zdroj.nazov) return;
    store.setState({ klima: r.klima });
}
