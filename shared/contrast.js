export const CONTRAST_TEXT = 4.5;
export const CONTRAST_LARGE = 3;

export function parseColor(css) {
    const s = css.trim().toLowerCase();
    if (s === 'transparent') return [0, 0, 0, 0];
    if (s.startsWith('#')) {
        const hex = s.length === 4 ? [...s.slice(1)].map((c) => c + c).join('') : s.slice(1);
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
        return [r, g, b, 1];
    }
    const m = s.match(/^rgba?\(([^)]+)\)$/);
    if (!m) throw new Error(`Neznáma farba: ${css}`);
    const [r, g, b, a = 1] = m[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map(Number);
    return [r, g, b, a];
}

export function over(top, bottom) {
    const a = top[3];
    const mix = ( i) => top[i] * a + bottom[i] * (1 - a);
    return [mix(0), mix(1), mix(2)];
}

export function luminance(rgb) {
    const [r, g, b] = rgb.map((c) => {
        const v = c / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const textContrast = (text, background) => contrastRatio(over(text, background), background);

export const contrastTarget = (px, weight) => (px >= 24 || (px >= 19 && weight >= 700) ? CONTRAST_LARGE : CONTRAST_TEXT);
