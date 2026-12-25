import { chybaOdhlasenia, ODHLASENIE_START } from '../shared/odhlasenie.js';
import { odhlas } from './data.js';
import { stepBack } from './nav-back.js';
import { odberSTextom } from './oznamenia.js';
import { newPecat } from './refresh.js';
import { initSheet } from './sheet.js';

async function otvor(store, dom) {
    const { zdroj } = store.get();
    if (!zdroj) return;
    dom.nsOdhlasHeslo.value = '';
    const moje = { ...ODHLASENIE_START };
    store.setState({ appSheet: 'odhlas', odhlasenie: moje });
    const r = await odhlas({ pecat: zdroj.pecat });
    if (store.get().odhlasenie !== moje) return;
    if ('chyba' in r) return store.setState({ odhlasenie: { ...moje, krok: 'koniec', chyba: chybaOdhlasenia(r.status, r.chyba) } });
    store.setState({ odhlasenie: { ...moje, krok: r.skripty.length ? 'skripty' : 'heslo', skripty: r.skripty } });
}

async function potvrd(store, dom) {
    const s = store.get();
    const heslo = dom.nsOdhlasHeslo.value;
    if (!s.zdroj || s.odhlasenie.krok !== 'heslo') return;
    if (!heslo) return dom.nsOdhlasHeslo.focus();
    store.setState({ odhlasenie: { ...s.odhlasenie, krok: 'robim', chyba: '' } });
    const odber = await odberSTextom(false);
    const endpoint = odber && typeof odber !== 'string' ? odber.endpoint : '';
    const r = await odhlas({ pecat: store.get().zdroj?.pecat ?? '', heslo, endpoint });
    if ('chyba' in r) {
        store.setState({ odhlasenie: { ...s.odhlasenie, krok: 'heslo', chyba: chybaOdhlasenia(r.status, r.chyba) } });
        return;
    }
    dom.nsOdhlasHeslo.value = '';
    store.setState({ ...newPecat(store.get(), r.pecat), odhlasenie: { krok: 'hotovo', skripty: [], chyba: '' } });
}

export function initOdhlasenie(store, dom) {
    const zavri = () => stepBack(store, { appSheet: null });
    dom.nsOdhlas.addEventListener('click', () => void otvor(store, dom));
    initSheet(dom.nsOdhlasSheet, zavri);
    dom.nsOdhlasCancel.addEventListener('click', zavri);
    dom.nsOdhlasAjTak.addEventListener('click', () => store.setState({ odhlasenie: { ...store.get().odhlasenie, krok: 'heslo' } }));
    dom.nsOdhlasHeslo.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') void potvrd(store, dom);
    });
    dom.nsOdhlasOk.addEventListener('click', () => {
        const { krok } = store.get().odhlasenie;
        if (krok === 'hotovo') zavri();
        else if (krok === 'skripty') store.setState({ appSheet: null, nsOpen: 'doma' });
        else void potvrd(store, dom);
    });
}
