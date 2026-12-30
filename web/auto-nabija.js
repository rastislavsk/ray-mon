import { stavAuta } from './data.js';

let poslany = 0;

export async function obnovAuto(store) {
    const { zdroj } = store.get();
    if (zdroj?.sposob !== 'huawei-northbound') return;
    const cislo = ++poslany;
    const r = await stavAuta(zdroj.pecat);
    const teraz = store.get().zdroj;
    if (!r || cislo !== poslany || teraz?.sposob !== zdroj.sposob || teraz.nazov !== zdroj.nazov) return;
    store.setState({ autoNabija: r.auto });
}
