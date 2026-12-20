const SVG = 'http://www.w3.org/2000/svg';

function krizik(d) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sheet-x';
    btn.setAttribute('aria-label', 'Zavrieť');
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
    svg.append(path);
    btn.append(svg);
    (d.firstElementChild ?? d).append(btn);
    return btn;
}

export function initSheet(d, close) {
    krizik(d).addEventListener('click', close);
    d.addEventListener('click', (e) => e.target === d && close());
    d.addEventListener('cancel', (e) => {
        e.preventDefault();
        close();
    });
}
