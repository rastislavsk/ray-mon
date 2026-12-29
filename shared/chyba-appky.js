const MIESTO = /((?:web|shared)\/[a-z0-9/-]+|app|boot|sw)\.js(?:\?[^\s:)]*)?:(\d{1,6}):(\d{1,6})/i;
const DRUHY = ['TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'Error'];

export function chybaKodu(err) {
    if (!(err instanceof Error) || !DRUHY.includes(err.name)) return null;
    if (/fetch|network|load failed|importing a module|HTTP \d/i.test(err.message)) return null;
    const m = MIESTO.exec(err.stack ?? '');
    if (!m && err.name === 'Error') return null;
    return { druh: err.name, miesto: m ? `${m[1]}.js:${m[2]}:${m[3]}` : 'nezname' };
}

export function spravaChyby(body) {
     let v = null;
    try {
        v = JSON.parse(body ?? '');
    } catch {
        return null;
    }
    const druh = v?.druh;
    const miesto = v?.miesto;
    if (!DRUHY.includes(druh) || typeof miesto !== 'string') return null;
    return miesto === 'nezname' || MIESTO.exec(miesto)?.[0] === miesto ? `${druh} ${miesto}` : null;
}
