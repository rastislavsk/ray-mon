export function qrPainter() {
    let qr = null;
    let lastUrl = '';
    let ok = false;
    return (el, url) => {
        const QRCode =  (globalThis).QRCode;
        if (typeof QRCode === 'undefined') return null;
        if (url === lastUrl) return ok;
        lastUrl = url;
        try {
            qr ??= new QRCode(el, {
                width: 1024,
                height: 1024,
                colorDark: '#000000',
                colorLight: '#ffffff',
                correctLevel: QRCode.CorrectLevel.L,
            });
            qr.makeCode(url);
            ok = true;
        } catch {
            ok = false;
        }
        return ok;
    };
}
