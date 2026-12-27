import { BOJLER } from './config.js';

const PECAT = /^[A-Za-z0-9._-]+$/;

export const ADRESA_V_SIETI = /^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$/;

export function adresaTeplomera(t) {
    const ip = t.ip.trim();
    if (!ADRESA_V_SIETI.test(ip) || !t.heslo) return null;
    const heslo = encodeURIComponent(t.heslo).replace(/'/g, '%27');
    return `http://admin:${heslo}@${ip}/rpc/Temperature.GetStatus?id=${BOJLER.teplomerId}`;
}

const BEZ_HRANICE = [
    '        if (zapni === null) {',
    '            ticho = ticho + 1;',
    '            if (ticho < TICHO || rucne) return;',
    '            zapni = false;',
    '        } else {',
    '            ticho = 0;',
    '        }',
];

const HRANICA_ROZHODNUTIE = [
    '        if (zapni === null) {',
    '            ticho = ticho + 1;',
    '            if (rucne) return;',
    '            if (ticho < TICHO && !nad) return;',
    '            zapni = false;',
    '        } else {',
    '            ticho = 0;',
    '            if (nad) zapni = false;',
    '        }',
];

const PREPNUTIE = [
    '        if (rucne) {',
    "            if (poistka && sw.output) Shelly.call('Switch.Set', { id: 0, on: true });",
    '            poistka = false;',
    '        } else if (zapni) {',
    "            Shelly.call('Switch.Set', { id: 0, on: true, toggle_after: POISTKA });",
    '            poistka = true;',
    '        } else {',
    "            if (sw.output) Shelly.call('Switch.Set', { id: 0, on: false });",
    '            poistka = false;',
    '        }',
];

function hlasenie(sTeplotou) {
    return [
        sTeplotou ? 'function posli(t, te) {' : 'function krok() {',
        "    var sw = Shelly.getComponentStatus('switch', 0);",
        '    var telo = JSON.stringify({',
        '        pecat: PECAT,',
        '        id: ID,',
        '        rele: sw.output,',
        '        w: sw.apower,',
        ...(sTeplotou
            ? ['        e: sw.aenergy ? sw.aenergy.total : null,', '        t: t,', '        te: te']
            : ['        e: sw.aenergy ? sw.aenergy.total : null']),
        '    });',
        "    Shelly.call('HTTP.POST', { url: ADRESA, body: telo, timeout: 25 }, function (res, chyba) {",
        '        var zapni = null;',
        '        if (!chyba && res && res.code === 200) {',
        '            try {',
        '                var o = JSON.parse(res.body);',
        '                zapni = o.zapni === true;',
        '                rucne = o.rucne === true;',
        ...(sTeplotou
            ? [
                  "                maxC = typeof o.maxC === 'number' ? o.maxC : null;",
                  "                minC = typeof o.minC === 'number' ? o.minC : null;",
              ]
            : []),
        '            } catch (e) {',
        '                zapni = null;',
        '            }',
        '        }',
        ...(sTeplotou ? HRANICA_ROZHODNUTIE : BEZ_HRANICE),
        ...PREPNUTIE,
        '    });',
        '}',
    ];
}

const KROK_S_TEPLOTOU = [
    'function krok() {',
    '    if (pauza > 0) {',
    '        pauza = pauza - 1;',
    '        nad = false;',
    '        posli(null, posledna);',
    '        return;',
    '    }',
    "    Shelly.call('HTTP.GET', { url: TEPLOMER, timeout: TEPLOMER_S }, function (res, chyba) {",
    '        var t = null;',
    "        var te = '';",
    "        if (chyba || !res) te = 'siet';",
    "        else if (res.code === 401) te = 'heslo';",
    "        else if (res.code !== 200) te = 'http:' + res.code;",
    '        else {',
    '            try {',
    '                var o = JSON.parse(res.body);',
    "                if (typeof o.tC === 'number') t = o.tC;",
    "                else te = 'snimac';",
    '            } catch (e) {',
    "                te = 'odpoved';",
    '            }',
    '        }',
    "        if (te === 'heslo' || te === 'http:429') pauza = PAUZA - 1;",
    '        posledna = te;',
    '        if (t === null || maxC === null) nad = false;',
    '        else if (t >= maxC) nad = true;',
    '        else if (t <= minC) nad = false;',
    '        posli(t, te);',
    '    });',
    '}',
];

export function skriptBojlera(v) {
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url)) return null;
    const teplomer = v.teplomer ? adresaTeplomera(v.teplomer) : null;
    if (v.teplomer && !teplomer) return null;
    return [
        '// Bojler (appka Živá obloha). Každú minútu sa opýta, či má bojler zapnúť,',
        `// a poslúchne. Keď ${BOJLER.tichoMin} minút nedostane odpoveď, vypne ho.`,
        `// Keď sa skript zastaví, zásuvka sa do ${BOJLER.poistkaMin} minút vypne sama.`,
        '// V ručnom režime (prepínač v appke) bojler neprepína, len hlási, čo robí.',
        '// Kedy hriať, rozhoduje Ray-mon podľa naučených odberov, slnka a ceny (nastavíš v appke).',
        ...(teplomer
            ? [
                  '// Teplotu vody si pred každým hlásením prečíta z teplomera Shelly v domácej sieti.',
                  '// Keď voda dosiahne hranicu nastavenú v appke, bojler vypne aj bez internetu.',
              ]
            : []),
        `var ADRESA = '${v.url}';`,
        `var PECAT = '${v.pecat}';`,
        `var TICHO = ${BOJLER.tichoMin};`,
        `var POISTKA = ${BOJLER.poistkaMin * 60};`,
        ...(teplomer
            ? [
                  `var TEPLOMER = '${teplomer}';`,
                  `var TEPLOMER_S = ${BOJLER.teplomerS};`,
                  `var PAUZA = ${BOJLER.teplomerPauzaMin};`,
                  'var pauza = 0;',
                  "var posledna = '';",
                  'var maxC = null;',
                  'var minC = null;',
                  'var nad = false;',
              ]
            : []),
        'var ID = Shelly.getDeviceInfo().id;',
        'var ticho = 0;',
        'var rucne = false;',
        'var poistka = false;',
        '',
        ...(teplomer ? [...KROK_S_TEPLOTOU, '', ...hlasenie(true)] : hlasenie(false)),
        '',
        'Timer.set(60 * 1000, true, krok);',
        'krok();',
        '',
    ].join('\n');
}
