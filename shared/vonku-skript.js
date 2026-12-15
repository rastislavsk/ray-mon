// Skript do Shelly, ktoré počuje teplomer vonku Shelly BLU H&T (docs/navrhy/teplomer-vonku.html). Appka ho poskladá
// s adresou Workera a kľúčom bez hesla (z `/vonku-stav`) a človek ho vloží do Shelly najbližšieho k teplomeru (Scripts ›
// Create script), prípadne aj do ďalších - Worker si vezme najnovšie meranie. Skript len počúva Bluetooth (pasívne, batériu
// teplomera to nestojí nič), číta BTHome v2 podľa dokumentácie Shelly a raz za minútu pošle, čo počul, po stlačení tlačidla
// na teplomere hneď. Nič nezapína. Jazyk skriptov Shelly je starší JavaScript: bez šípok, čiarok na konci a HTTP.POST
// s neprázdnym telom; bajt z reťazca číta `.at()` ako vzorový skript Shelly (ble-shelly-blu.shelly.js).

/** Pečať smie obsahovať len znaky base64url a bodky - nič, čo by vyskočilo z reťazca v skripte. */
const PECAT = /^[A-Za-z0-9._-]+$/;

/**
 * Telo skriptu. DLZKY sú dĺžky hodnôt BTHome podľa ID, ktoré môžu byť pred vlhkosťou (46) a teplotou (69); pri neznámej sa
 * čítanie skončí. Nedoručené stlačenie tlačidla (58) sa pošle znova, inak by ho človek musel opakovať. O počúvanie treba
 * požiadať, aj keď Bluetooth už počúva niekto iný (firmvér 1.5 a novší). Meno Shelly sa číta pri každom odoslaní, aby sa
 * premenovanie prejavilo bez reštartu skriptu.
 */
const TELO = `var ID = Shelly.getDeviceInfo().id;
var DLZKY = { '0': 1, '1': 1, '2': 2, '3': 2, '12': 2, '46': 1, '58': 1, '69': 2 };
var pocute = {};
var sifrovane = false;
var posiela = false;
var znova = false;

function cislo16(b, i) {
    var n = b.at(i) + 256 * b.at(i + 1);
    return n > 32767 ? n - 65536 : n;
}

function precitaj(b) {
    var prvy = b.at(0);
    if (prvy >> 5 !== 2) return null;
    if (prvy & 1) {
        sifrovane = true;
        return null;
    }
    var v = { p: -1, t: null, h: null, b: null, k: false, r: 0, cas: 0 };
    var i = 1;
    while (i < b.length) {
        var o = b.at(i);
        var dlzka = DLZKY['' + o];
        if (!dlzka || i + dlzka >= b.length) break;
        if (o === 0) v.p = b.at(i + 1);
        if (o === 1) v.b = b.at(i + 1);
        if (o === 2) v.t = cislo16(b, i + 1) / 100;
        if (o === 3) v.h = cislo16(b, i + 1) / 100;
        if (o === 46) v.h = b.at(i + 1);
        if (o === 58 && b.at(i + 1) === 1) v.k = true;
        if (o === 69) v.t = cislo16(b, i + 1) / 10;
        i = i + 1 + dlzka;
    }
    return v.t === null || v.h === null ? null : v;
}

function pocul(udalost, r) {
    if (udalost !== BLE.Scanner.SCAN_RESULT || !r || !r.service_data) return;
    var data = r.service_data['fcd2'];
    if (!data) return;
    var v = precitaj(data);
    if (!v) return;
    var stary = pocute[r.addr];
    var stlacene = v.k && !(stary && stary.k);
    if (stary && stary.k) v.k = true;
    v.r = r.rssi;
    v.cas = Date.now();
    pocute[r.addr] = v;
    if (stlacene) posli();
}

function posli() {
    if (posiela) {
        znova = true;
        return;
    }
    posiela = true;
    var stare = pocute;
    var n = [];
    for (var a in stare) {
        var v = stare[a];
        n.push({ a: a, t: v.t, h: v.h, b: v.b, r: v.r, k: v.k, s: Math.max(0, Math.round((Date.now() - v.cas) / 1000)) });
    }
    pocute = {};
    var ble = Shelly.getComponentConfig('ble');
    var zapnuty = !(ble && ble.enable === false);
    var sys = Shelly.getComponentConfig('sys');
    var meno = (sys && sys.device && sys.device.name) || '';
    var telo = { pecat: PECAT, id: ID, m: meno, bt: zapnuty, x: sifrovane, n: n };
    sifrovane = false;
    Shelly.call('HTTP.POST', { url: ADRESA, body: JSON.stringify(telo), timeout: 25 }, function (res, chyba) {
        posiela = false;
        if (chyba || !res || res.code !== 200) {
            for (var a in stare) {
                if (!stare[a].k) continue;
                if (pocute[a]) pocute[a].k = true;
                else pocute[a] = stare[a];
            }
            znova = false;
            return;
        }
        if (znova) {
            znova = false;
            posli();
        }
    });
}

function pocuvaj() {
    BLE.Scanner.Start({ duration_ms: BLE.Scanner.INFINITE_SCAN, active: false });
}

function krok() {
    if (!BLE.Scanner.isRunning()) pocuvaj();
    posli();
}

pocuvaj();
BLE.Scanner.Subscribe(pocul);
Timer.set(60 * 1000, true, krok);
posli();
`;

/**
 * Text skriptu, alebo null, keď pečať či adresa Workera nie je v poriadku.
 * @param {{ url: string, pecat: string }} v
 * @returns {string | null}
 */
export function skriptVonku(v) {
    if (!PECAT.test(v.pecat) || !/^https:\/\/[^'"\\\s]+$/.test(v.url)) return null;
    return [
        '// Teplomer vonku Shelly BLU H&T (appka Ray-mon). Počúva Bluetooth a raz za minútu',
        '// pošle appke teplotu a vlhkosť. Nič nezapína ani nevypína.',
        `var ADRESA = '${v.url}';`,
        `var PECAT = '${v.pecat}';`,
        TELO,
    ].join('\n');
}
