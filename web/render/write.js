export function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
}

const written = new WeakMap();

const FOCUSABLE = 'button, a[href], input, select, [tabindex]';

export function setHtml(el, html) {
    if (written.get(el) === html) return false;
    written.set(el, html);
    const active = document.activeElement;
    const index = active && el.contains(active) ? Array.from(el.querySelectorAll(FOCUSABLE)).indexOf(active) : -1;
    el.innerHTML = html;
    const next = index >= 0 ? el.querySelectorAll(FOCUSABLE)[index] : null;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
    return true;
}

export const show = (el, on) => el.classList.toggle('hidden', !on);

export function dialog(d, open, opener) {
    if (open && !d.open) {
        d.showModal();
        d.scrollTop = 0;
    } else if (!open && d.open) {
        d.close();
        const btn = opener();
        if (btn instanceof HTMLElement) btn.focus();
    }
}
