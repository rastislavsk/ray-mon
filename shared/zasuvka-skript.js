import { MOZEM_ITEMS } from './config.js';
import { vecZasuvky } from './zasuvka.js';

const PECAT = /^[A-Za-z0-9._-]+$/;

export function skriptZasuvky(v) {
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url) || !vecZasuvky(v.vec)) return null;
    const meno = MOZEM_ITEMS.find((i) => i.id === v.vec)?.device ?? v.vec;
    return [
        `// ${meno} na zásuvke (appka Ray-mon). Každú minútu pošle appke, koľko spotrebič berie.`,
        '// Zásuvku nikdy nevypína ani nezapína.',
        `var ADRESA = '${v.url}';`,
        `var PECAT = '${v.pecat}';`,
        `var VEC = '${v.vec}';`,
        'var ID = Shelly.getDeviceInfo().id;',
        '',
        'function krok() {',
        "    var sw = Shelly.getComponentStatus('switch', 0);",
        '    var telo = JSON.stringify({',
        '        pecat: PECAT,',
        '        id: ID,',
        '        vec: VEC,',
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
