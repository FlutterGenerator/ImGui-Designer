// Live previews of the DX11 HLSL shaders in shaders/*.h.
// The HLSL pixel shader is translated to GLSL ES 3.0 and the C++ Update() body is translated to JS,
// so preview parameters/mouse behaviour come straight from the headers.
// Particles (geometry shader) and LiquidEther (multi-pass fluid sim) can't be translated 1:1 and use stand-ins.

export const SHADERS = {}; // name to { name, src, glsl, update, uniforms, mouse, approx, error }

const FALLBACKS = {
  Particles: `
uniform float uTime; uniform vec2 uRes; uniform vec2 uMouse; uniform vec3 uC0;
float h(float n){return fract(sin(n)*43758.5453);}
vec4 ps(){
  vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y; vec3 col=vec3(0); float a=0.;
  for(int i=0;i<120;i++){float f=float(i);
    vec2 p=vec2(h(f)*2.-1.,h(f+7.)*2.-1.)*vec2(.9*uRes.x/uRes.y,.9);
    p+=.08*vec2(sin(uTime*(.3+h(f+3.))+f),cos(uTime*(.4+h(f+5.))+f*1.3));
    p-=uMouse*.05*(h(f+9.)+.2);
    float s=.004+.012*h(f+11.); float d=length(uv-p);
    float m=smoothstep(s,s*.4,d); col+=m*uC0; a=max(a,m);}
  return vec4(col,a);}`,
  LiquidEther: `
uniform float uTime; uniform vec2 uRes; uniform vec2 uMouse; uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2;
vec2 hash(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453)*2.-1.;}
float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(dot(hash(i),f),dot(hash(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(hash(i+vec2(0,1)),f-vec2(0,1)),dot(hash(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p*=2.;a*=.5;}return v;}
vec4 ps(){
  vec2 uv=gl_FragCoord.xy/uRes.y; float t=uTime*.15;
  vec2 q=vec2(fbm(uv*2.+t),fbm(uv*2.-t+3.)); vec2 r=vec2(fbm(uv*2.+q*2.+uMouse),fbm(uv*2.+q*2.+5.2));
  float f=fbm(uv*2.+r*2.); float v=clamp(length(r)*1.6,0.,1.);
  vec3 c=mix(uC0,uC1,clamp(f*2.+.5,0.,1.)); c=mix(c,uC2,q.x*q.x);
  return vec4(c,smoothstep(.05,1.,v));}`,
};

// Text helpers
function blockAt(s, i) { // i is the index of '{'; returns index after matching '}'
  let d = 0;
  for (; i < s.length; i++) { if (s[i] === '{') d++; else if (s[i] === '}' && --d === 0) return i + 1; }
  return s.length;
}
function parenEnd(s, i) { // i is the index of '('
  let d = 0;
  for (; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && --d === 0) return i; }
  return s.length;
}
function splitTop(s) { // split by top-level commas
  const out = []; let d = 0, st = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') d++; else if (c === ')' || c === ']' || c === '}') d--;
    else if (c === ',' && d === 0) { out.push(s.slice(st, i)); st = i + 1; }
  }
  out.push(s.slice(st)); return out;
}
function replaceCalls(s, name, fn) {
  const re = new RegExp('\\b' + name + '\\s*\\(');
  let m;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length - 1, close = parenEnd(s, open);
    s = s.slice(0, m.index) + fn(splitTop(s.slice(open + 1, close))) + s.slice(close + 1);
  }
  return s;
}

const TYPES = [[/\bfloat([234])x([234])\b/g, (m, a, b) => a === b ? 'mat' + a : `mat${a}x${b}`],
  [/\bfloat([234])\b/g, 'vec$1'], [/\bint([234])\b/g, 'ivec$1'], [/\buint([234])\b/g, 'uvec$1'], [/\bbool([234])\b/g, 'bvec$1'],
  [/\bhalf([234])?\b/g, (m, n) => n ? 'vec' + n : 'float']];
const glslType = t => TYPES.reduce((a, [r, w]) => a.replace(r, w), t);

// C-style casts "(T)expr" becomes "T(expr)", rightmost first so "(uvec3)(ivec3)p" nests correctly.
function convertCasts(s) {
  const re = /\(\s*((?:[iub]?vec[234])|float|int|uint|bool)\s*\)\s*(?=[\w(])/g;
  for (;;) {
    let last = null, m; re.lastIndex = 0;
    while ((m = re.exec(s))) last = { i: m.index, end: m.index + m[0].length, t: m[1] };
    if (!last) return s;
    let e = last.end;
    if (s[e] === '(') e = parenEnd(s, e) + 1;
    else {
      const id = /^[\w.]+/.exec(s.slice(e)); e += id ? id[0].length : 0;
      while (s[e] === '(' || s[e] === '[') e = s[e] === '(' ? parenEnd(s, e) + 1 : s.indexOf(']', e) + 1;
    }
    s = s.slice(0, last.i) + last.t + '(' + s.slice(last.end, e) + ')' + s.slice(e);
  }
}

// HLSL to GLSL
export function hlslToGlsl(hlsl) {
  let s = hlsl.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const uniforms = [];
  // cbuffer becomes uniforms
  s = s.replace(/cbuffer\s+\w+\s*(?::\s*register\(\w+\))?\s*\{([\s\S]*?)\};/, (m, body) => {
    for (const decl of body.split(';')) {
      const mm = decl.trim().match(/^(?:row_major\s+)?(\w+)\s+(\w+)\s*(?:\[(\w+)\])?$/);
      if (!mm || /^padding/i.test(mm[2])) continue;
      uniforms.push({ type: glslType(mm[1]), name: mm[2], arr: mm[3] });
    }
    return '';
  });
  // drop structs + vertex shader
  s = s.replace(/struct\s+\w+\s*\{[\s\S]*?\};/g, '');
  const vs = s.search(/\w+\s+vs_main\s*\(/);
  if (vs >= 0) s = s.slice(0, vs) + s.slice(blockAt(s, s.indexOf('{', vs)));
  // pixel shader entry
  s = s.replace(/float4\s+ps_main\s*\(\s*\w+\s+input\s*\)\s*:\s*SV_Target/, 'vec4 ps_main(PSIn _in)');
  s = s.replace(/\binput\./g, '_in.');
  // semantics, statics, casts
  s = s.replace(/\bstatic\s+const\b/g, 'const').replace(/\bstatic\b/g, '');
  s = glslType(s);
  s = convertCasts(s);
  s = s.replace(/\blerp\b/g, 'mix').replace(/\bfrac\b/g, 'fract').replace(/\batan2\b/g, 'atan')
    .replace(/\brsqrt\b/g, 'inversesqrt').replace(/\bddx\b/g, 'dFdx').replace(/\bddy\b/g, 'dFdy');
  // only shim fmod/saturate when the shader doesn't define its own
  if (!/\b\w+\s+fmod\s*\(/.test(s)) s = s.replace(/\bfmod\b/g, '_fmod');
  if (!/\b\w+\s+saturate\s*\(/.test(s)) s = s.replace(/\bsaturate\b/g, '_sat');
  // HLSL mul(a,b) with row-major constructors == GLSL (b * a)
  s = replaceCalls(s, 'mul', a => `((${a[1]}) * (${a[0]}))`);
  // array initialisers: const vec3 x[3] = { ... }; becomes vec3[3](...)
  s = s.replace(/(\b\w+)\s+(\w+)\s*\[(\w*)\]\s*=\s*\{([\s\S]*?)\};/g, (m, t, n, c, body) => `${t} ${n}[${c}] = ${t}[${c}](${body});`);
  const decl = uniforms.map(u => `uniform ${u.type} ${u.name}${u.arr ? `[${u.arr}]` : ''};`).join('\n');
  // MAX_COLORS-style macros used by uniform arrays must be defined before the uniform block
  const defines = (s.match(/^\s*#define[^\n]*$/gm) || []).join('\n');
  s = s.replace(/^\s*#define[^\n]*$/gm, '');
  const prelude = `#version 300 es
precision highp float; precision highp int;
${defines}
${decl}
uniform vec2 _res;
struct PSIn { vec4 pos; vec2 uv; };
float _fmod(float x,float y){return x-y*trunc(x/y);} vec2 _fmod(vec2 x,vec2 y){return x-y*trunc(x/y);}
vec3 _fmod(vec3 x,vec3 y){return x-y*trunc(x/y);} vec2 _fmod(vec2 x,float y){return x-y*trunc(x/y);} vec3 _fmod(vec3 x,float y){return x-y*trunc(x/y);}
float _sat(float x){return clamp(x,0.,1.);} vec2 _sat(vec2 x){return clamp(x,0.,1.);} vec3 _sat(vec3 x){return clamp(x,0.,1.);} vec4 _sat(vec4 x){return clamp(x,0.,1.);}
out vec4 _frag;
`;
  const main = `
void main(){ PSIn i; i.pos=vec4(gl_FragCoord.x,_res.y-gl_FragCoord.y,gl_FragCoord.zw); i.uv=i.pos.xy/_res; _frag=ps_main(i); }`;
  return { glsl: prelude + s + main, uniforms };
}

// C++ Update() to JS
function cppToJs(cpp) {
  let s = cpp.replace(/\/\/[^\n]*/g, '');
  s = s.split('\n').filter(l => !/g_pd3d|D3D11|Resize\(|Init\(\)|clearColor|vp\.|\breturn\b/.test(l)).join('\n');
  s = s.replace(/ImGui::GetMousePos\(\)/g, 'V(io.mx,io.my)').replace(/ImGui::IsWindowHovered\([^)]*\)/g, 'io.hovered')
    .replace(/ImGui::GetIO\(\)\.DeltaTime/g, 'dt_sec').replace(/std::/g, '');
  s = s.replace(/\((float|int|double)\)\s*/g, '');
  s = s.replace(/\b(?:const\s+)?(?:float|int|bool|ImVec2|double|auto)\s+(\w+)\s*=/g, 'var $1 =');
  s = s.replace(/\{([^{}]*)\}\s*;/g, (m, inner) => /[=;]/.test(inner) ? m : `V(${inner});`);
  s = s.replace(/(\d+\.?\d*(?:e[-+]?\d+)?)f\b/gi, '$1');
  return s;
}

function parseHeader(name, src) {
  const sh = { name, src, uniforms: [], approx: !!FALLBACKS[name] };
  const hm = src.match(/R"\(([\s\S]*?)\)"/);
  const cls = src.match(/class\s+(\w+)/);
  sh.className = cls ? cls[1] : name;
  sh.mouse = /GetMousePos/.test(src);
  // member defaults, e.g. ImVec2 smoothMouse = {0.5f, 0.5f};
  const classBody = cls ? src.slice(src.indexOf('{', cls.index)) : '';
  const members = {};
  for (const m of classBody.matchAll(/^\s{4,8}(?:float|int|ImVec2|ImVec4|bool)\s+(\w+)\s*=\s*([^;]+);/gm)) {
    let v = m[2].replace(/(\d+\.?\d*)f\b/g, '$1').replace(/ImVec[24]\(/g, 'V(').trim();
    members[m[1]] = v.startsWith('{') ? `V(${v.slice(1, -1)})` : v;
  }
  sh.members = members;
  const rm = src.match(/void\s+Resize\s*\(\s*int\s+w\s*,\s*int\s+h\s*\)\s*\{/);
  if (rm) { // props set in Resize(), e.g. resolution
    const start = rm.index + rm[0].length - 1;
    sh.resizeJs = cppToJs(src.slice(start + 1, blockAt(src, start) - 1).split('\n').filter(l => /props\./.test(l)).join('\n'));
  }
  const um = src.match(/void\s+Update\s*\([^)]*\)\s*\{/);
  if (um) {
    const start = um.index + um[0].length - 1;
    sh.updateJs = cppToJs(src.slice(start + 1, blockAt(src, start) - 1));
  }
  if (FALLBACKS[name]) {
    sh.glsl = `#version 300 es\nprecision highp float;\n${FALLBACKS[name]}\nout vec4 _frag; void main(){_frag=ps();}`;
    sh.fallback = true;
  } else if (hm) {
    const r = hlslToGlsl(hm[1]); sh.glsl = r.glsl; sh.uniforms = r.uniforms;
  }
  return sh;
}

// math scope for translated Update() bodies
const V = (...a) => { const r = a.map(Number); r.x = r[0]; r.y = r[1]; r.z = r[2]; r.w = r[3]; return r; };
const SCOPE = { V, min: Math.min, max: Math.max, sin: Math.sin, cos: Math.cos, exp: Math.exp, sqrt: Math.sqrt, abs: Math.abs, pow: Math.pow,
  fabs: Math.abs, floor: Math.floor, fmod: (a, b) => a % b, fminf: Math.min, fmaxf: Math.max, expf: Math.exp, sinf: Math.sin, cosf: Math.cos,
  XM_PI: Math.PI, RAND_MAX: 1, rand: Math.random, XMMatrixMultiply: () => 0, XMMatrixLookAtRH: () => 0, XMMatrixPerspectiveFovRH: () => 0,
  XMMatrixRotationX: () => 0, XMMatrixRotationY: () => 0, XMMatrixRotationZ: () => 0, XMMatrixTranslation: () => 0, XMVectorSet: () => 0,
  XMVectorZero: () => 0, XMMatrixTranspose: (m) => m };

export async function loadShaders() {
  const res = await fetch('/api/shaders');
  const map = await res.json();
  for (const [n, src] of Object.entries(map)) {
    try { const b = bakeShader(n, src); SHADERS[n] = parseHeader(n, b.src); Object.assign(SHADERS[n], { baked: b.src, params: SHADER_PARAMS[n] || {}, bakeIssues: b.issues }); if (b.issues.length) console.warn('[shader bake]', n, b.issues); }
    catch (e) { SHADERS[n] = { name: n, src, error: String(e) }; }
  }
  return SHADERS;
}

// Shared GL renderer
let gl, glCanvas;
const programs = {};
function getGL() {
  if (gl !== undefined) return gl;
  glCanvas = document.createElement('canvas');
  gl = glCanvas.getContext('webgl2', { premultipliedAlpha: false, alpha: true, preserveDrawingBuffer: true }) || null;
  return gl;
}
function compile(sh) {
  if (programs[sh.name]) return programs[sh.name];
  const g = getGL(); if (!g) return (programs[sh.name] = { error: 'WebGL2 unavailable' });
  const mk = (type, src) => { const o = g.createShader(type); g.shaderSource(o, src); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(o)); return o; };
  try {
    const p = g.createProgram();
    g.attachShader(p, mk(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}'));
    g.attachShader(p, mk(g.FRAGMENT_SHADER, sh.glsl));
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
    const prog = { p, loc: {} };
    const n = g.getProgramParameter(p, g.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = g.getActiveUniform(p, i); prog.loc[u.name.replace(/\[0\]$/, '')] = { l: g.getUniformLocation(p, u.name), type: u.type, size: u.size }; }
    return (programs[sh.name] = prog);
  } catch (e) {
    console.warn('[shader]', sh.name, e.message);
    return (programs[sh.name] = { error: e.message });
  }
}
export function shaderError(name) { const sh = SHADERS[name]; return sh ? (sh.error || compile(sh).error) : 'missing'; }

function setUniform(g, u, v) {
  const flat = Array.isArray(v) ? (Array.isArray(v[0]) ? v.flat() : v) : [v];
  const T = g;
  switch (u.type) {
    case T.FLOAT: return g.uniform1fv(u.l, flat);
    case T.FLOAT_VEC2: return g.uniform2fv(u.l, pad(flat, 2 * u.size));
    case T.FLOAT_VEC3: return g.uniform3fv(u.l, pad(flat, 3 * u.size));
    case T.FLOAT_VEC4: return g.uniform4fv(u.l, pad(flat, 4 * u.size));
    case T.INT: case T.BOOL: return g.uniform1iv(u.l, flat.map(x => x | 0));
    case T.FLOAT_MAT3: return g.uniformMatrix3fv(u.l, false, pad(flat, 9));
    case T.FLOAT_MAT4: return g.uniformMatrix4fv(u.l, false, pad(flat, 16));
  }
}
function pad(a, n) { const r = new Float32Array(n); for (let i = 0; i < Math.min(n, a.length); i++) r[i] = +a[i] || 0; return r; }

// One instance per on-screen canvas; keeps its own Update() state (smoothing, time) just like the C++ class.
export class ShaderInstance {
  constructor(name) {
    this.name = name; this.sh = SHADERS[name]; this.t0 = performance.now(); this.last = this.t0;
    this.self = { props: {}, timeAcc: 0, width: 0, height: 0, elapsed: 0, initialized: true };
    const sh = this.sh;
    if (sh?.updateJs && !sh.fallback) {
      for (const [k, v] of Object.entries(sh.members)) { try { this.self[k] = new Function('V', 'return ' + v)(V); } catch { /* member not needed */ } }
      for (const u of sh.uniforms) if (u.arr) this.self.props[u.name] = [];
      try {
        // eslint-disable-next-line no-new-func
        this.update = new Function('self', 'scope', 'dt_sec', 'winSize', 'winPos', 'io', 'w', 'h',
          'with(scope){with(self){' + (sh.resizeJs || '') + '\n' + sh.updateJs + '\n}}');
      } catch (e) { console.warn('[shader update]', name, e.message); }
    }
  }
  // cfg is { custom, colors: [[r,g,b,a]...], hue, sat, mouse } from the window / widget props
  applyCfg(cfg) {
    const spec = SHADER_PARAMS[this.name] || {}, S = this.self, custom = !!cfg?.custom;
    S.mouseInteractive = cfg?.mouse !== false;
    (spec.colors || []).forEach((hex, i) => { const c = custom && cfg.colors?.[i] ? cfg.colors[i] : hexToRgba(hex); S['color' + i] = V(c[0], c[1], c[2], c[3] ?? 1); });
    if ('hue' in spec) S.hue = custom && isFinite(cfg.hue) ? +cfg.hue : spec.hue;
    if ('sat' in spec) S.saturation = custom && isFinite(cfg.sat) ? +cfg.sat : spec.sat;
  }
  render(ctx2d, w, h, io) {
    const sh = this.sh; if (!sh || !w || !h) return;
    const g = getGL(), prog = compile(sh);
    if (!g || prog.error) { ctx2d.fillStyle = '#300'; ctx2d.fillRect(0, 0, w, h); ctx2d.fillStyle = '#f88'; ctx2d.font = '11px monospace'; ctx2d.fillText('shader error: ' + sh.name, 6, 16); return; }
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const S = this.self; S.width = w; S.height = h;
    if (this.update) {
      try { this.update(S, SCOPE, dt, V(w, h), V(0, 0), io, w, h); } catch (e) { if (!this.warned) { console.warn('[shader update]', this.name, e); this.warned = true; } }
    }
    // Resize() side effects that the translated Update() skips
    const P = S.props;
    if (sh.fallback) { const on = io.hovered && S.mouseInteractive !== false; S.timeAcc += dt; P.uTime = S.timeAcc; P.uRes = [w, h]; P.uMouse = [on ? io.mx / w - .5 : 0, on ? .5 - io.my / h : 0]; for (let i = 0; i < 3; i++) P['uC' + i] = (S['color' + i] || [1, 1, 1]).slice(0, 3); }
    if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h; }
    g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    g.useProgram(prog.p);
    P._res = [w, h];
    for (const [k, u] of Object.entries(prog.loc)) if (P[k] !== undefined) setUniform(g, u, P[k]);
    g.drawArrays(g.TRIANGLES, 0, 3);
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.drawImage(glCanvas, 0, 0);
  }
}

// Animation loop over every <canvas data-shader> in the document.
const instances = new Map(); // key to instance (keys survive DOM re-renders)
let mouse = { x: -1e9, y: -1e9 }, running = false, paused = false;
export function setShadersPaused(p) { paused = p; }
export function startShaderLoop() {
  if (running) return; running = true;
  addEventListener('pointermove', e => { mouse = { x: e.clientX, y: e.clientY }; });
  const tick = () => {
    if (!paused) for (const c of document.querySelectorAll('canvas[data-shader]')) {
      const r = c.getBoundingClientRect();
      if (r.width < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      const w = Math.max(1, Math.round(c.clientWidth)), h = Math.max(1, Math.round(c.clientHeight));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const key = c.dataset.key || c;
      let inst = instances.get(key);
      if (!inst || inst.name !== c.dataset.shader) { inst = new ShaderInstance(c.dataset.shader); instances.set(key, inst); inst.cfgKey = null; }
      const cfgKey = c.dataset.cfg || ''; if (inst.cfgKey !== cfgKey) { inst.cfgKey = cfgKey; try { inst.applyCfg(cfgKey ? JSON.parse(cfgKey) : null); } catch { inst.applyCfg(null); } }
      const sx = w / r.width, sy = h / r.height; // canvas may be zoomed
      const mx = (mouse.x - r.left) * sx, my = (mouse.y - r.top) * sy;
      c.style.opacity = c.dataset.opacity ?? 1;
      inst.render(c.getContext('2d'), w, h, { mx, my, hovered: mx >= 0 && my >= 0 && mx < w && my < h });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Shader parameters (colors, hue, mouse)
// The headers hard-code their colors and always follow the mouse. bakeShader() rewrites them to read per-instance
// members (color0..2, hue, saturation, mouseInteractive). The same rewritten source drives the live preview
// (via the C++ to JS translation) and is what gets baked into exported code.
const HOVER = 'ImGui::IsWindowHovered(ImGuiHoveredFlags_AllowWhenBlockedByActiveItem)';
const col3 = i => `{ color${i}.x, color${i}.y, color${i}.z }`;
export const SHADER_PARAMS = {
  ColorBends: { colors: ['#ff5c7a', '#8a5cff', '#00ffd1'], mouse: true, rewrite: [[/props\.uColors\[(\d)\] = \{[^}]*\};/g, (m, i) => `props.uColors[${i}] = { color${i}.x, color${i}.y, color${i}.z, 0.0f };`, 3]] },
  Galaxy: { hue: 140, sat: 0, mouse: true, rewrite: [[/props\.uHueShift = 140\.0f;/, 'props.uHueShift = hue;', 1], [/props\.uSaturation = 0\.0f;/, 'props.uSaturation = saturation;', 1]] },
  LightRays: { colors: ['#ffffff'], mouse: true, rewrite: [[/props\.raysColor = \{[^}]*\};/, 'props.raysColor = ' + col3(0) + ';', 1]] },
  Lightning: { hue: 260, rewrite: [[/props\.uHue = 260\.0f;/, 'props.uHue = hue;', 1]] },
  LineWaves: { colors: ['#ffffff', '#ffffff', '#ffffff'], mouse: true, rewrite: [[/props\.uColor([123]) = \{[^}]*\};/g, (m, i) => `props.uColor${i} = ${col3(i - 1)};`, 3], [/props\.uEnableMouse = 1;/, 'props.uEnableMouse = mouseInteractive ? 1 : 0;', 1]] },
  LiquidChrome: { colors: ['#1a1a1a'], mouse: true, rewrite: [[/props\.uBaseColor = \{[^}]*\};/, 'props.uBaseColor = ' + col3(0) + ';', 1]] },
  LiquidEther: { colors: ['#5227ff', '#ff9ffc', '#b497cf'], mouse: true, rewrite: [[/uint8_t pal\[12\] = \{[^}]*\};/, 'auto B = [](float v) { return (uint8_t)(v <= 0.0f ? 0 : v >= 1.0f ? 255 : v * 255.0f + 0.5f); };\n            uint8_t pal[12] = { B(color0.x), B(color0.y), B(color0.z), 0xFF, B(color1.x), B(color1.y), B(color1.z), 0xFF, B(color2.x), B(color2.y), B(color2.z), 0xFF };', 1]] },
  Particles: { colors: ['#ffffff'], mouse: true, rewrite: [[/vertices\[i\]\.color = \{[^}]*\};/, 'vertices[i].color = ' + col3(0) + ';', 1]] },
  PixelSnow: { colors: ['#ffffff'], rewrite: [[/props\.uColor = \{[^}]*\};/, 'props.uColor = ' + col3(0) + ';', 1]] },
  Plasma: { colors: ['#ff6b35'], mouse: true, rewrite: [[/props\.uCustomColor = \{[^}]*\};/, 'props.uCustomColor = ' + col3(0) + ';', 1], [/props\.uMouseInteractive = 1\.0f;/, 'props.uMouseInteractive = mouseInteractive ? 1.0f : 0.0f;', 1]] },
  Prism: { hue: 0, rewrite: [[/float hueShift = 0\.0f;/, 'float hueShift = hue * 0.0174532925f;', 1]] },
  PrismaticBurst: { colors: ['#ff007a', '#4d3dff', '#ffffff'], mouse: true, rewrite: [[/props\.uColors\[(\d)\] = \{[^}]*\};/g, (m, i) => `props.uColors[${i}] = { color${i}.x, color${i}.y, color${i}.z, 1.0f };`, 3]] },
};
export function hexToRgba(h) { h = String(h).replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).concat(1); }
const fnum = x => { const v = Math.round(x * 1e4) / 1e4; return (Number.isInteger(v) ? v.toFixed(1) : String(v)) + 'f'; };
export function bakeShader(name, src) {
  const spec = SHADER_PARAMS[name], issues = [];
  if (!spec) return { src, issues };
  let out = src;
  for (const [re, to, expect] of spec.rewrite) {
    const n = (out.match(new RegExp(re.source, 'g')) || []).length;
    if (n !== expect) issues.push(`expected ${expect} match(es) for ${re}, found ${n}`);
    out = out.replace(re, to);
  }
  if (spec.mouse) {
    if (!out.includes(HOVER)) issues.push('hover check not found');
    out = out.split(HOVER).join(`(mouseInteractive && ${HOVER})`);
  }
  const members = ['        // ImGui Designer settings (set per instance before Update)', '        bool mouseInteractive = true;'];
  (spec.colors || []).forEach((hex, i) => { const c = hexToRgba(hex); members.push(`        ImVec4 color${i} = ImVec4(${c.map(fnum).join(', ')});`); });
  if ('hue' in spec) members.push(`        float hue = ${fnum(spec.hue)};`);
  if ('sat' in spec) members.push(`        float saturation = ${fnum(spec.sat)};`);
  const cls = out.match(new RegExp('class\\s+' + name + '\\s*\\{\\s*public:\\s*\\n'));
  if (!cls) { issues.push('class header not found'); return { src, issues }; }
  out = out.slice(0, cls.index + cls[0].length) + members.join('\n') + '\n\n' + out.slice(cls.index + cls[0].length);
  return { src: out, issues };
}
