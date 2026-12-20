export function sledujObzor(karta, os, wx) {
    const ciara = os.querySelector('.mz-os-ciara') ?? os;
    const zapis = () => {
        const r = ciara.getBoundingClientRect();
        if (!r.height) return;
        wx.style.setProperty('--mz-obzor', `${Math.round(r.top + r.height / 2 + window.scrollY)}px`);
    };
    new ResizeObserver(zapis).observe(karta);
    window.addEventListener('resize', zapis);
}
