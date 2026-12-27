import { klucZasuvky, menoZasuvky } from './zasuvky.js';

const PECAT = /^[A-Za-z0-9._-]+$/;

export function skriptZasuvky(v) {
    const meno = menoZasuvky(v.meno);
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url) || !klucZasuvky(v.kluc) || !meno) return null;
    return [
        `// ${meno} (appka Ray-mon). Každú minútu pošle appke, koľko zásuvka berie.`,
        '// Zásuvku nikdy nevypína ani nezapína.',
        `var ADRESA = '${v.url}';`,
        `var PECAT = '${v.pecat}';`,
        `var KLUC = '${v.kluc}';`,
        'var ID = Shelly.getDeviceInfo().id;',
        '',
        'function krok() {',
        "    var sw = Shelly.getComponentStatus('switch', 0);",
        '    var telo = JSON.stringify({',
        '        pecat: PECAT,',
        '        id: ID,',
        '        z: KLUC,',
        '        w: sw.apower,',
        '        e: sw.aenergy ? sw.aenergy.total : null',
        '    });',
        "    Shelly.call('HTTP.POST', { url: ADRESA, body: telo, timeout: 25 }, function () {});",
        '}',
        '',
        'Timer.set(60 * 1000, true, krok);',
        'krok();',
        '',
    ].join('\n');
}
