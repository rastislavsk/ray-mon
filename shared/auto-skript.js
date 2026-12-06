// Skript do Shelly 3EM na ističi wallboxu (docs/navrhy/auto-shelly-3em.html, A). Appka ho poskladá s adresou Workera
// a pečaťou (tá istá ako pre zásuvku bojlera, `/bojler-pecat`) a človek ho vloží do 3EM (Scripts › Create script). Skript
// každú minútu pošle príkon spolu a po fázach a počítadlo energie, beh nabíjania z nich rozozná Worker (shared/auto-nabija.js).
// 3EM relé nemá, nič neprepína. Profil triphase má jeden merač `em:0` s `emdata:0`, monophase tri `em1:0-2` s `em1data`;
// skript zvládne oba. Počítadlo je odber plus vrátená energia - 3EM zapojený opačne by odber počítal ako vrátený. Jazyk
// skriptov Shelly je starší JavaScript: bez šípok, čiarok na konci a HTTP.POST s neprázdnym telom (ako shared/bojler-skript.js).

/** Pečať smie obsahovať len znaky base64url a bodky - nič, čo by vyskočilo z reťazca v skripte. */
const PECAT = /^[A-Za-z0-9._-]+$/;

/**
 * Text skriptu, alebo null, keď pečať či adresa Workera nie je v poriadku.
 * @param {{ url: string, pecat: string }} v
 * @returns {string | null}
 */
export function skriptAuta(v) {
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url)) return null;
    return [
        '// Wallbox (appka Ray-mon). Každú minútu pošle appke, koľko auto berie.',
        '// Nič nezapína ani nevypína.',
        `var ADRESA = '${v.url}';`,
        `var PECAT = '${v.pecat}';`,
        'var ID = Shelly.getDeviceInfo().id;',
        '',
        'function cislo(x) {',
        "    return typeof x === 'number' ? x : 0;",
        '}',
        '',
        'function krok() {',
        "    var em = Shelly.getComponentStatus('em', 0);",
        '    var w = 0;',
        '    var e = 0;',
        '    var f = [];',
        '    if (em) {',
        "        var d = Shelly.getComponentStatus('emdata', 0);",
        '        w = cislo(em.total_act_power);',
        '        f = [cislo(em.a_act_power), cislo(em.b_act_power), cislo(em.c_act_power)];',
        '        if (d) e = cislo(d.total_act) + cislo(d.total_act_ret);',
        '    } else {',
        '        for (var i = 0; i < 3; i++) {',
        "            var c = Shelly.getComponentStatus('em1', i);",
        "            var cd = Shelly.getComponentStatus('em1data', i);",
        '            if (c) {',
        '                w = w + Math.abs(cislo(c.act_power));',
        '                f.push(cislo(c.act_power));',
        '            }',
        '            if (cd) e = e + cislo(cd.total_act_energy) + cislo(cd.total_act_ret_energy);',
        '        }',
        '    }',
        '    var telo = JSON.stringify({ pecat: PECAT, id: ID, w: w, e: e, f: f });',
        "    Shelly.call('HTTP.POST', { url: ADRESA, body: telo, timeout: 25 }, function () {});",
        '}',
        '',
        'Timer.set(60 * 1000, true, krok);',
        'krok();',
        '',
    ].join('\n');
}
