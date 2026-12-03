// Durable Object svetla Shelly (docs/navrhy/svetlo-shelly.html, možnosť B, 3. 12. 2026): jeden na účet Huawei Northbound
// (to isté meno ako UcetHuawei, takže telefón domácnosti ho nájde svojou pečaťou).
//
// Žiarovka má v nastavení Outbound WebSocket adresu `/svetlo-ws` s vlastným kľúčom a pripojí sa sama. Objekt spojenie
// prijme cez hibernáciu (kým sa nič nedeje, nebeží), z jej správ skladá stav (`st`, shared/svetlo.js) a príkazy appky
// (`/nastav`) jej pošle ako JSON-RPC RGBCCT.Set. Zhasnutému svetlu nepošle nič - zapína ho cloud Shelly a vypínač.
// Novšie spojenie zatvorí staršie (žiarovka po výpadku prúdu sa pripojí znova, staré spojenie môže ešte visieť).
//
// Bez `cloudflare:workers` (Node by ho v testoch nenačítal): staršia podoba s `fetch` a `state.acceptWebSocket`.

import { poPrikaze, prikazZ, rpcNastav, svetloZ, zSpravy } from '../../shared/svetlo.js';

/**
 * Spojenie so žiarovkou, ako ho dá prostredie Workera.
 * @typedef {{ send: (data: string) => void, close: (code?: number, reason?: string) => void, readyState?: number }} Spojenie
 * @typedef {{ storage: { get: (k: string) => Promise<unknown>, put: (k: string, v: unknown) => Promise<void> },
 *   acceptWebSocket: (ws: any) => void, getWebSockets: () => Spojenie[] }} StavObjektu
 */

export class Svetlo {
    /** @param {StavObjektu} state */
    constructor(state) {
        this.state = state;
        this.storage = state.storage;
        /** Poradie volaní RPC (odpoveď žiarovky ho vráti, appka na ňu nečaká). */
        this.cislo = 0;
    }

    /** Otvorené spojenia (zatvárané po novom spojení či výpadku sa nerátajú). */
    otvorene() {
        return this.state.getWebSockets().filter((ws) => ws.readyState === undefined || ws.readyState === 1);
    }

    /** @param {Request} request */
    async fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === '/ws') return this.pripoj();
        const req = /** @type {any} */ (await request.json().catch(() => ({})));
        if (path === '/nastav') return Response.json(await this.nastav(req.prikaz));
        return Response.json({ svetlo: await this.stav() });
    }

    /** Prijme WebSocket žiarovky a zatvorí staršie spojenia. */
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

    /** Stav pre appku: uložený stav a či je žiarovka práve pripojená. */
    async stav() {
        const st = svetloZ(await this.storage.get('st'));
        return st ? { ...st, spojene: this.otvorene().length > 0 } : null;
    }

    /**
     * Príkaz appky: farba či biela s jasom. Len svietiacemu a pripojenému svetlu; `ok` false, keď sa poslať nedal.
     * @param {unknown} raw
     */
    async nastav(raw) {
        const p = prikazZ(raw);
        const st = await this.stav();
        const ws = this.otvorene().at(-1);
        if (!p || !st || !ws || !st.output) return { ok: false, svetlo: st };
        try {
            ws.send(JSON.stringify(rpcNastav(p, ++this.cislo)));
        } catch {
            return { ok: false, svetlo: st };
        }
        const { spojene, ...ulozit } = { ...st, ...poPrikaze(st, p) };
        await this.storage.put('st', ulozit);
        return { ok: true, svetlo: { ...ulozit, spojene } };
    }

    /** Správa žiarovky: stav svetla, odpoveď na príkaz či iná udalosť. @param {Spojenie} _ws @param {string | ArrayBuffer} sprava */
    async webSocketMessage(_ws, sprava) {
        if (typeof sprava !== 'string') return;
        const st = zSpravy(svetloZ(await this.storage.get('st')), sprava, Date.now());
        if (st) await this.storage.put('st', st);
    }

    /** Žiarovka spojenie zavrela (vypnutá vypínačom, výpadok siete). @param {Spojenie} ws @param {number} code */
    webSocketClose(ws, code) {
        try {
            ws.close(code === 1005 || code === 1006 ? 1000 : code, 'koniec');
        } catch {
            // už zatvorené
        }
    }
}
