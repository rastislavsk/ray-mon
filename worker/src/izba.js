// Durable Object teplomera v izbe (docs/navrhy/teplomer-doma.html, C1, 8. 12. 2026): jeden na účet Huawei Northbound
// (to isté meno ako UcetHuawei a Svetlo, takže ho telefón domácnosti nájde svojou pečaťou).
//
// Shelly H&T Gen3 má v nastavení Outbound WebSocket adresu `/izba-ws` s vlastným kľúčom. Na batériách spí, pri prebudení
// sa pripojí, pošle stav a zaspí - objekt spojenie prijme cez hibernáciu (kým sa nič nedeje, nebeží), z jeho správ
// skladá posledné meranie (`st`) a body (`b`, shared/izba.js). Teplomeru nič neposiela. Novšie spojenie zatvorí staršie.
// Celé dni po hodinách drží `dn` (dniIzby) - zber pre učenie klímy s teplotou v izbe (docs/navrhy/ucenie-klima.html, V3).
//
// Bez `cloudflare:workers` (Node by ho v testoch nenačítal): staršia podoba s `fetch` a `state.acceptWebSocket`.

import { NB } from '../../shared/huawei-nb.js';
import { izbaZ, izbaZSpravy, bodyZ, dniIzby, dniIzbyZ, pridajBod } from '../../shared/izba.js';

/** @typedef {import('./svetlo.js').StavObjektu} StavObjektu @typedef {import('./svetlo.js').Spojenie} Spojenie */

export class Izba {
    /** @param {StavObjektu} state */
    constructor(state) {
        this.state = state;
        this.storage = state.storage;
    }

    /** @param {Request} request */
    async fetch(request) {
        if (new URL(request.url).pathname === '/ws') return this.pripoj();
        return Response.json({ izba: await this.stav() });
    }

    /** Prijme WebSocket teplomera a zatvorí staršie spojenia. */
    pripoj() {
        const stare = this.state.getWebSockets();
        // WebSocketPair je len v prostredí Workera.
        const pair = new /** @type {any} */ (globalThis).WebSocketPair();
        const [klient, server] = Object.values(pair);
        this.state.acceptWebSocket(server);
        for (const ws of stare) {
            try {
                ws.close(1000, 'nove spojenie');
            } catch {
                // už zatvorené
            }
        }
        // `webSocket` pozná len Response prostredia Workera.
        return new Response(null, /** @type {any} */ ({ status: 101, webSocket: klient }));
    }

    /** Stav pre appku: posledné meranie s bodmi, alebo null, kým teplomer nič neposlal. */
    async stav() {
        const st = izbaZ(await this.storage.get('st'));
        return st ? { ...st, body: bodyZ(await this.storage.get('b')) } : null;
    }

    /** Správa teplomera: stav po prebudení či zmena. @param {Spojenie} _ws @param {string | ArrayBuffer} sprava */
    async webSocketMessage(_ws, sprava) {
        if (typeof sprava !== 'string') return;
        const st = izbaZSpravy(izbaZ(await this.storage.get('st')), sprava, Date.now());
        if (!st) return;
        const body = pridajBod(bodyZ(await this.storage.get('b')), st);
        const stare = dniIzbyZ(await this.storage.get('dn'));
        const dni = dniIzby(stare, body, st.at, NB.pasmo);
        await this.storage.put('st', st);
        await this.storage.put('b', body);
        if (dni !== stare) await this.storage.put('dn', dni);
    }

    /** Teplomer spojenie zavrel (zaspal). @param {Spojenie} ws @param {number} code */
    webSocketClose(ws, code) {
        try {
            ws.close(code === 1005 || code === 1006 ? 1000 : code, 'koniec');
        } catch {
            // už zatvorené
        }
    }
}
