// Skript do vlastnej zásuvky Shelly (docs/navrhy/spotrebice-vlastne.html): appka ho poskladá s adresou Workera, pečaťou
// (tá istá ako pre zásuvku bojlera, `/bojler-pecat`) a kľúčom zásuvky a človek ho vloží do zásuvky (Skripty → Nový).
// Skript každých ZASUVKY.krokMin minút pošle príkon a počítadlo energie. Relé nikdy neprepína. Jazyk skriptov Shelly je
// starší JavaScript: bez šípok, čiarok na konci a HTTP.POST s neprázdnym telom (ako shared/zasuvka-skript.js).

import { ZASUVKY } from './config.js';
import { klucZasuvky, menoZasuvky } from './zasuvky.js';

/** Pečať smie obsahovať len znaky base64url a bodky - nič, čo by vyskočilo z reťazca v skripte. */
const PECAT = /^[A-Za-z0-9._-]+$/;

/**
 * Text skriptu, alebo null, keď pečať, adresa Workera, kľúč či meno nie je v poriadku. Meno ide len do komentára.
 * @param {{ url: string, pecat: string, kluc: string, meno: string }} v
 * @returns {string | null}
 */
export function skriptZasuvky(v) {
    const meno = menoZasuvky(v.meno);
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url) || !klucZasuvky(v.kluc) || !meno) return null;
    return [
        `// ${meno} (appka Ray-mon). Každých ${ZASUVKY.krokMin} minút pošle appke, koľko zásuvka berie.`,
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
        '        e: sw.aenergy ? sw.aenergy.total : 0',
        '    });',
        "    Shelly.call('HTTP.POST', { url: ADRESA, body: telo, timeout: 25 }, function () {});",
        '}',
        '',
        `Timer.set(${ZASUVKY.krokMin} * 60 * 1000, true, krok);`,
        'krok();',
        '',
    ].join('\n');
}
