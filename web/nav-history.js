export function kamSpat(i, z, { doma, inaKarta }) {
    if (i <= 0) return 'bublina';
    if (i >= z) return 'krok';
    if (doma) return 'start';
    return i > 1 && inaKarta ? 'teraz' : 'krok';
}

function poradie(raw) {
    const i = raw && typeof raw === 'object' ?  (raw).i : 0;
    return typeof i === 'number' && Number.isInteger(i) && i > 0 ? i : 0;
}

export function trackHistory(store, { step, same, parse, change, home, karta, kraj }) {
    let vraciaSa = false;
    let skace = false;
    let i = poradie(history.state);

    history.replaceState({ step: step(store.get()), i }, '');
    store.subscribe((state, prev) => {
        if (vraciaSa || same(step(state), step(prev))) return;
        if (i === 0) history.pushState({ step: home(prev), i: ++i }, '');
        history.pushState({ step: step(state), prev: step(prev), i: ++i }, '');
    });

    window.addEventListener('popstate', (e) => {
        const to = parse(e.state);
        if (!to) return;
        const z = i;
        i = poradie(e.state);
        if (skace) skace = false;
        else {
            const tu = step(store.get());
            const kam = kamSpat(i, z, { doma: same(tu, home(store.get())), inaKarta: karta(to) !== karta(tu) });
            if (kam === 'start' || kam === 'teraz') {
                skace = true;
                history.go((kam === 'start' ? 0 : 1) - i);
                return;
            }
        }
        vraciaSa = true;
        store.setState(change(store.get(), to));
        vraciaSa = false;
        if (i === 0) kraj();
    });
}
