import { RADAR } from '../shared/config.js';
import { dazdLut } from '../shared/radar.js';

const VS = `#version 300 es
uniform mat4 mapa;
uniform vec4 rohy;
out vec2 uv;
void main() {
    int i = gl_VertexID;
    uv = vec2(i == 1 || i == 2 || i == 4 ? 1. : 0., i == 2 || i >= 4 ? 1. : 0.);
    gl_Position = mapa * vec4(mix(rohy.xy, rohy.zw, uv), 0., 1.);
}`;

const FS = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D A, B, CA, CB, F, L, SA, SB, DA, DB, OA, OB;
uniform float f, cf, sf, of, ow, oblaky, pohyb, doba, slabne, mierka;
uniform vec3 sneh;
uniform vec4 vl;
uniform float dpr, vlKrytie, detDazd, detPrechod;
uniform vec4 det;
uniform vec2 sz;
uniform vec3 g;
const float PI = 3.14159265;
float nahoda(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
// Statická vločka (docs/navrhy/radar-sneh.html, V3): bunky ukotvené na mape, veľkosť v CSS px. Vráti krytie vločky (x)
// a jej tmavého lemu (y).
vec2 vlocka(vec2 p) {
    float tpx = max(fwidth(p.x), fwidth(p.y)) * dpr;
    float bunka = exp2(floor(log2(vl.x * tpx) + .5));
    vec2 id = floor(p / bunka);
    if (nahoda(id + 3.1) > vl.w) return vec2(0.);
    vec2 q = (p - (id + .25 + .5 * vec2(nahoda(id), nahoda(id + 17.3))) * bunka) / tpx;
    float a = atan(q.y, q.x) + nahoda(id + 41.7) * PI;
    float d = length(q);
    float kolmo = d * abs(sin(mod(a + PI / 6., PI / 3.) - PI / 6.));
    float h = vl.z * .5;
    float rameno = (1. - smoothstep(h - .35, h + .35, kolmo)) * (1. - smoothstep(vl.y - .4, vl.y + .4, d));
    float lem = (1. - smoothstep(h + .5, h + 1.4, kolmo)) * (1. - smoothstep(vl.y + .3, vl.y + 1.3, d));
    return vec2(rameno, lem);
}
void main() {
    vec2 fl = vec2(0.);
    if (pohyb > 0.) fl = (texture(F, (uv * sz / g.z + .5) / g.xy).rg * 255. - 127.) / mierka / sz;
    // doba > 0: predpoveď, posledná snímka posunutá proti pohybu a čoraz rozmazanejšia.
    float v = doba > 0.
        ? textureLod(A, uv - fl * doba, doba / 16.).r * slabne
        : mix(texture(A, uv - fl * f).r, texture(B, uv + fl * (1. - f)).r, f);
    // Detail modelu okolo domu (R zrážky, G oblaky, B podiel snehu) má prednosť pred hrubou mriežkou, na okraji sa do nej
    // prelieva. Zrážky z neho len pri predpovedi modelu (Dnes, Zajtra), v rozsahu 2 h sú zrážky z radaru.
    vec2 dv = (uv - det.xy) / (det.zw - det.xy);
    // Kruhový prechod: v strede detail, od polomeru detPrechod sa plynulo stráca, štvorec by bolo vidno.
    float wd = 1. - smoothstep(detPrechod, 1., length(dv - .5) * 2.);
    vec3 dd = mix(texture(DA, dv).rgb, texture(DB, dv).rgb, cf);
    v = mix(v, dd.r, wd * detDazd);
    // Riadok farieb podľa podielu snehu z modelu: dážď, dážď so snehom, sneh (docs/navrhy/radar-sneh.html).
    float s = mix(mix(texture(SA, uv).r, texture(SB, uv).r, sf), dd.b, wd);
    float x = (v * 255. + .5) / 256.;
    vec4 r = mix(
        mix(texture(L, vec2(x, .5 / 3.)), texture(L, vec2(x, 1.5 / 3.)), smoothstep(sneh.x - sneh.z, sneh.x + sneh.z, s)),
        texture(L, vec2(x, 2.5 / 3.)),
        smoothstep(sneh.y - sneh.z, sneh.y + sneh.z, s));
    float ws = smoothstep(sneh.y - sneh.z, sneh.y + sneh.z, s);
    r.a *= mix(1., vlKrytie, ws);
    vec2 vk = vlocka(uv * sz) * ws * smoothstep(.01, .05, v);
    float c = mix(mix(texture(CA, uv).r, texture(CB, uv).r, cf), dd.g, wd);
    // Merané oblaky zo satelitu (maska Meteosat) majú prednosť pred modelom, váhu ow dáva čas (docs/navrhy/radar-oblaky.html).
    c = mix(c, mix(texture(OA, uv).r, texture(OB, uv).r, of), ow);
    // Krytie rastie s oblačnosťou priamo úmerne: aj 30 % modelu je vidno (predtým pod 40 % takmer nič).
    float ca = clamp(c, 0., 1.) * .56 * oblaky;
    vec3 cc = mix(vec3(.62, .68, .78), vec3(.9, .93, .98), smoothstep(.45, 1., c));
    vec4 hore = vec4(r.rgb * r.a, r.a);
    vec4 lem = vec4(vec3(.05, .08, .16), 1.) * vk.y * .45;
    hore = lem + hore * (1. - lem.a);
    hore = vec4(vk.x) + hore * (1. - vk.x);
    o = hore + vec4(cc * ca, ca) * (1. - hore.a);
    // Okraj dát sa stratí do mapy, ostrý obdĺžnik by vyzeral ako chyba.
    vec2 k = smoothstep(vec2(0.), vec2(.04), uv) * smoothstep(vec2(0.), vec2(.04), 1. - uv);
    o *= k.x * k.y;
}`;

const JEDNOTKY =  (['A', 'B', 'CA', 'CB', 'F', 'L', 'SA', 'SB', 'DA', 'DB', 'OA', 'OB']);
const CISLA =  ([
    'mapa',
    'rohy',
    'f',
    'cf',
    'sf',
    'of',
    'ow',
    'sneh',
    'vl',
    'dpr',
    'vlKrytie',
    'det',
    'detDazd',
    'detPrechod',
    'oblaky',
    'pohyb',
    'doba',
    'slabne',
    'mierka',
    'sz',
    'g',
]);

function nahraj(gl, t, { w, h, format, typ, data }) {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, typ, gl.UNSIGNED_BYTE, data);
}

function novaTextura(gl, mip = false) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
}

function shader(gl, typ, src) {
    const s =  (gl.createShader(typ));
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
}

export class RadarVrstva {
    id = 'radar';
    type =  ('custom');
    renderingMode =  ('2d');
     gl = null;
     program = null;
     vao = null;
     u = {};
     tLut = null;
     tPohyb = null;
     tNic = null;
    g = [1, 1, 1];

    constructor(oblast, obraz) {
        this.oblast = oblast;
        this.obraz = obraz;
    }

    onAdd(_map, gl) {
        this.gl = gl;
        const pr =  (gl.createProgram());
        gl.attachShader(pr, shader(gl, gl.VERTEX_SHADER, VS));
        gl.attachShader(pr, shader(gl, gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(pr);
        this.program = pr;
        for (const n of [...JEDNOTKY, ...CISLA]) this.u[n] = gl.getUniformLocation(pr, n);
        this.vao = gl.createVertexArray();
        this.tLut = novaTextura(gl);
        nahraj(gl, this.tLut, { w: 256, h: 3, format: gl.RGBA8, typ: gl.RGBA, data: dazdLut() });
        this.tNic = novaTextura(gl);
        nahraj(gl, this.tNic, { w: 1, h: 1, format: gl.R8, typ: gl.RED, data: new Uint8Array(1) });
        this.tPohyb = novaTextura(gl);
        nahraj(gl, this.tPohyb, { w: 1, h: 1, format: gl.RG8, typ: gl.RG, data: new Uint8Array([127, 127]) });
    }

    render(gl, args) {
        const o = this.obraz();
        const u = this.u;
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        gl.uniformMatrix4fv(u.mapa, false,  (args.defaultProjectionData.mainMatrix));
        const { x0, y0, x1, y1, w, h } = this.oblast;
        gl.uniform4f(u.rohy, x0, y0, x1, y1);
        gl.uniform2f(u.sz, w, h);
        gl.uniform3f(u.g, this.g[0], this.g[1], this.g[2]);
        gl.uniform1f(u.mierka, RADAR.pohyb.mierka);
        [o.a, o.b ?? o.a, o.ca, o.cb, this.tPohyb, this.tLut, o.sa, o.sb, o.da, o.db, o.oa, o.ob].forEach((t, i) => {
            gl.activeTexture(gl.TEXTURE0 + i);
            gl.bindTexture(gl.TEXTURE_2D, t ?? this.tNic);
            gl.uniform1i(u[JEDNOTKY[i]], i);
        });
        gl.uniform1f(u.f, o.f);
        gl.uniform1f(u.cf, o.cf);
        gl.uniform1f(u.sf, o.sf);
        gl.uniform1f(u.of, o.of);
        gl.uniform1f(u.ow, o.ow);
        gl.uniform3f(u.sneh, RADAR.sneh.zmiesaneOd, RADAR.sneh.snehOd, RADAR.sneh.prechod);
        const v = RADAR.vlocky;
        gl.uniform4f(u.vl, v.bunkaPx, v.ramenoPx, v.hrubkaPx, v.hustota);
        gl.uniform1f(u.vlKrytie, v.krytie);
        gl.uniform4f(u.det, o.det[0], o.det[1], o.det[2], o.det[3]);
        gl.uniform1f(u.detDazd, o.detDazd ? 1 : 0);
        gl.uniform1f(u.detPrechod, RADAR.detailPrechod);
        gl.uniform1f(u.dpr, window.devicePixelRatio || 1);
        gl.uniform1f(u.oblaky, o.oblaky ? 1 : 0);
        gl.uniform1f(u.pohyb, o.pohyb ? 1 : 0);
        gl.uniform1f(u.doba, o.doba);
        gl.uniform1f(u.slabne, o.slabne);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.STENCIL_TEST);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
    }

    textura(w, h, data, mip = false) {
        const gl = this.gl;
        if (!gl) return null;
        const t = novaTextura(gl, mip);
        nahraj(gl, t, { w, h, format: gl.R8, typ: gl.RED, data });
        if (mip) gl.generateMipmap(gl.TEXTURE_2D);
        return t;
    }

    texturaRgb(w, h, data) {
        const gl = this.gl;
        if (!gl) return null;
        const t = novaTextura(gl);
        nahraj(gl, t, { w, h, format: gl.RGB8, typ: gl.RGB, data });
        return t;
    }

    zmaz(t) {
        if (t) this.gl?.deleteTexture(t);
    }

    pohyb({ gx, gy, g, bajty }) {
        const gl = this.gl;
        if (!gl) return;
        this.g = [gx, gy, g];
        nahraj(gl, this.tPohyb, { w: gx, h: gy, format: gl.RG8, typ: gl.RG, data: bajty });
    }
}
