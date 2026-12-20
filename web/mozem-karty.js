function aktivna(pas) {
    const cards =  ([...pas.children]);
    if (pas.scrollLeft >= pas.scrollWidth - pas.clientWidth - 2) return cards.length - 1;
    const start = pas.getBoundingClientRect().left + parseFloat(getComputedStyle(pas).paddingLeft);
    let best = 0;
    cards.forEach((c, i) => {
        if (Math.abs(c.getBoundingClientRect().left - start) < Math.abs(cards[best].getBoundingClientRect().left - start)) best = i;
    });
    return best;
}

export function syncBodky(pas, bodky, sipky = []) {
    if (!bodky.children.length) return;
    const i = aktivna(pas);
    [...bodky.children].forEach((b, k) => b.toggleAttribute('data-on', k === i));
    const [spat, dalej] = sipky;
    if (spat) spat.disabled = i === 0;
    if (dalej) dalej.disabled = i === bodky.children.length - 1;
}

export function bindKarty(pas, bodky, sipky) {
    pas.addEventListener('scroll', () => syncBodky(pas, bodky, sipky), { passive: true });
    for (const s of sipky)
        s.addEventListener('click', () => {
            const card =  (pas.children[aktivna(pas) + Number(s.dataset.smer)]);
            if (!card) return;
            const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
            pas.scrollTo({ left: card.offsetLeft - parseFloat(getComputedStyle(pas).paddingLeft), behavior: smooth ? 'smooth' : 'auto' });
        });
}
