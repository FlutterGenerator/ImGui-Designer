import { DEFS, COMMON, CATEGORIES, WINDOW_FLAGS, SHADER_LIST, SIMPLE_TYPES, ICONS_CP, makeNode, makeWindow, newId, esc, shown, lines, rgbaC, lb, shaderCfgJson } from './widgets.js';
import { THEMES, STYLE_VARS, COLORS, defaultStyle, applyTheme, quickTheme, rgba, toHex, fromHex } from './themes.js';
import { generate, snippet, LANGS, VERSIONS, usedShaders, bgTypeOf, usedAssets } from './codegen.js';
import { TEMPLATES, COMPONENTS, TEMPLATE_INFO } from './templates.js';
import { loadShaders, SHADERS, startShaderLoop, shaderError, setShadersPaused, hexToRgba } from './shaders.js';
import { initAI } from './ai.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const stage = $('#stage'), viewport = $('#viewport');
const APP_VERSION = '1.0.0';
const LS_KEY = 'imgui-designer:autosave', LS_VIEW = 'imgui-designer:view', LS_WELCOME = 'imgui-designer:welcomed';
const LEAD_ICON = /^\{icon:([A-Z0-9_]+)\}\s?/;
const glyph = name => ICONS_CP[name] ? `<span class="fa">${String.fromCodePoint(ICONS_CP[name])}</span>` : '?';
const replaceNthIcon = (str, nth, name) => { let i = -1; return String(str).replace(/\{icon:[A-Z0-9_]+\}/g, m => (++i === nth ? `{icon:${name}}` : m)); };
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } } };

// State
let P;                       // project
let sel = [];                // selected ids (first is primary)
let mode = 'design';
let rtv = {};                // preview values keyed by variable name
const rt = { open: {}, tab: {}, page: {}, menu: new Set(), collapsed: {}, closed: {}, activeWin: null };
const view = Object.assign({ zoom: 1, panX: 40, panY: 30, grid: true, snap: true, gridSize: 8, font: 'Segoe UI', fontSize: 13, lw: 250, rw: 340, uiMode: 'simple' }, safeJSON(ls.get(LS_VIEW)) || {});
const hist = { stack: [], idx: -1 };
let clipboard = null;

function safeJSON(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }
function newProject() {
  return { app: 'imgui-designer', format: 1, name: 'Untitled', style: defaultStyle(), theme: 'Dear ImGui Dark', windows: [], assets: {}, custom: {},
    settings: { lang: 'cpp', version: 19300, docking: false, backend: 'none', includeStyle: true, fnName: 'RenderUI', embedAssets: true } };
}
// Prop coercion: models (and hand-edited JSON) send hex colors, "A|B" flags, numeric strings, item arrays...
function toColor(v, def) {
  if (Array.isArray(v) && v.length >= 3 && v.every(x => isFinite(+x))) { let c = v.slice(0, 4).map(Number); if (c.some(x => x > 1)) c = c.map((x, i) => (i < 3 || x > 1 ? x / 255 : x)); return c.length === 3 ? [...c, 1] : c; }
  const m = typeof v === 'string' && v.trim().match(/^#?([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) return [...[0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255), m[2] ? parseInt(m[2], 16) / 255 : 1];
  const r = typeof v === 'string' && v.match(/rgba?\(([^)]+)\)/i);
  if (r) { const p = r[1].split(',').map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1]; }
  return def;
}
function toVec2(v, def) {
  if (typeof v === 'string') v = v.split(/[\s,x]+/i).filter(Boolean);
  if (typeof v === 'number') v = [v, def[1]];
  if (v && typeof v === 'object' && !Array.isArray(v)) v = [v.x ?? v.w ?? def[0], v.y ?? v.h ?? def[1]];
  return Array.isArray(v) ? [0, 1].map(i => (isFinite(+v[i]) ? +v[i] : def[i])) : def;
}
function coerceOne(pr, v, def) {
  if (v === undefined || v === null) return def;
  switch (pr.t) {
    case 'num': return isFinite(+v) ? +v : def;
    case 'int': return isFinite(+v) ? Math.round(+v) : def;
    case 'bool': return v === 'false' || v === '0' ? false : !!v;
    case 'str': case 'var': case 'pagelink': case 'asset': case 'icon': return typeof v === 'object' ? def : String(v);
    case 'lines': return Array.isArray(v) ? v.map(String).join('\n') : String(v);
    case 'vec2': return toVec2(v, def);
    case 'color': return toColor(v, def);
    case 'flags': { const list = Array.isArray(v) ? v : String(v).split(/[\s|,]+/); const opts = pr.opts || []; return [...new Set(list.map(String).map(f => f.replace(/^Imgui\w*Flags_/i, '')).filter(f => opts.includes(f)))]; }
    case 'sel': { const opts = typeof pr.opts === 'function' ? pr.opts() : pr.opts || []; return opts.includes(v) ? v : def; }
    case 'code': return v && typeof v === 'object' ? v : def;
    default: return v;
  }
}
function coerceProps(schema, defaults, props) {
  const out = Object.assign({}, defaults, props && typeof props === 'object' ? props : {});
  for (const pr of schema) if (pr.k in out) out[pr.k] = coerceOne(pr, out[pr.k], defaults[pr.k]);
  return out;
}
const WINDOW_SCHEMA = [
  { k: 'title', t: 'str' }, { k: 'x', t: 'num' }, { k: 'y', t: 'num' }, { k: 'w', t: 'num' }, { k: 'h', t: 'num' }, { k: 'flags', t: 'flags', opts: WINDOW_FLAGS },
  { k: 'layout', t: 'sel', opts: ['flow', 'absolute'] }, { k: 'cond', t: 'sel', opts: ['FirstUseEver', 'Once', 'Always', 'Appearing'] }, { k: 'closable', t: 'bool' },
  { k: 'bgType', t: 'sel', opts: ['default', 'color', 'gradient', 'image', 'shader'] }, { k: 'bgColor', t: 'color' }, { k: 'bgColor2', t: 'color' },
  { k: 'bgDir', t: 'sel', opts: ['vertical', 'horizontal'] }, { k: 'bgImage', t: 'asset' }, { k: 'bgImageOpacity', t: 'num' }, { k: 'shader', t: 'str' },
  { k: 'shaderOpacity', t: 'num' }, { k: 'bgAlpha', t: 'num' }, { k: 'comment', t: 'str' }, { k: 'shaderCustom', t: 'bool' }, { k: 'shaderMouse', t: 'bool' },
];
function normalizeProject(p) {
  const base = newProject();
  p = Object.assign(base, p); p.settings = Object.assign(newProject().settings, p.settings || {});
  if (!VERSIONS.some(v => v[1] === p.settings.version)) p.settings.version = (VERSIONS.find(v => v[1] <= p.settings.version) || VERSIONS[0])[1];
  if (!LANGS[p.settings.lang]) p.settings.lang = 'cpp';
  const ds = defaultStyle(); p.style = { vars: Object.assign(ds.vars, p.style?.vars || {}), colors: Object.assign(ds.colors, p.style?.colors || {}) };
  const fix = (n) => {
    if (!n.id) n.id = newId();
    if (n.type === 'Window') { n.props = coerceProps(WINDOW_SCHEMA, makeWindow().props, n.props); n.children = Array.isArray(n.children) ? n.children : []; }
    else if (DEFS[n.type]) { n.props = coerceProps([...DEFS[n.type].props, ...COMMON], makeNode(n.type).props, n.props); if (DEFS[n.type].container) n.children = Array.isArray(n.children) ? n.children : []; else delete n.children; }
    (n.children || []).forEach(fix);
    if (n.children) n.children = n.children.filter(c => c.type === 'Window' ? false : !!DEFS[c.type]);
  };
  p.windows = (p.windows || []).filter(w => w && w.type === 'Window');
  p.windows.forEach(fix);
  p.assets ||= {}; p.custom ||= {};
  if (p.reference && !p.assets[p.reference.asset]) p.reference = null;
  for (const w of p.windows) if (w.props.shader && w.props.bgType === 'default') w.props.bgType = 'shader';
  return p;
}

// Model helpers
function walk(fn, nodes = P.windows, parent = null, win = null) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], w = win || n;
    if (fn(n, parent, i, w) === false) return false;
    if (n.children && walk(fn, n.children, n, w) === false) return false;
  }
}
function find(id) {
  let r = null;
  walk((n, parent, index, win) => { if (n.id === id) { r = { node: n, parent, index, win, list: parent ? parent.children : P.windows }; return false; } });
  return r;
}
const node = id => find(id)?.node;
function isAncestor(aId, bId) { // a contains b
  const a = node(aId); let hit = false;
  if (a?.children) walk(n => { if (n.id === bId) { hit = true; return false; } }, a.children);
  return hit;
}
const ident = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, '_$1');
function usedVars() { const s = new Set(); walk(n => { if (n.props?.var) s.add(n.props.var); }); return s; }
function uniqueVar(base, used = usedVars()) { base = ident(base) || 'value'; let v = base, i = 2; while (used.has(v) || /^(int|float|bool|char|class|static|for|if|else|while|return|new|in|is|def|fn|let|mut|ref|out|state|s|ui)$/.test(v)) v = base + '_' + i++; used.add(v); return v; }
function ensureVars(n, used = usedVars()) {
  const d = DEFS[n.type];
  if (d?.value && !n.props.var) n.props.var = uniqueVar(shown(n.props.label) || n.props.text || n.type, used);
  (n.children || []).forEach(c => ensureVars(c, used));
}
function cloneFresh(n, used = usedVars()) { // deep copy with new ids + unique variable names
  const c = structuredClone(n);
  const re = (x) => { x.id = newId(); if (x.props?.var && x.type !== 'RadioButton') x.props.var = uniqueVar(x.props.var.replace(/_\d+$/, ''), used); (x.children || []).forEach(re); };
  re(c); return c;
}
function snap(v) { return view.snap ? Math.round(v / view.gridSize) * view.gridSize : Math.round(v); }

// History / persistence
function commit(msg) {
  const snapS = JSON.stringify(P);
  if (hist.stack[hist.idx] === snapS) return;
  hist.stack.length = hist.idx + 1; hist.stack.push(snapS);
  if (hist.stack.length > 300) hist.stack.shift();
  hist.idx = hist.stack.length - 1;
  ls.set(LS_KEY, snapS);
  $('#statusSave').textContent = 'Autosaved ' + new Date().toLocaleTimeString();
  scheduleCode();
  if (msg) status(msg);
}
let commitTimer;
function commitSoon() { clearTimeout(commitTimer); commitTimer = setTimeout(() => { commitTimer = null; commit(); }, 450); scheduleCode(); }
// Close a pending typing/slider burst so the next, unrelated change gets its own undo step.
function flushCommit() { if (commitTimer) { clearTimeout(commitTimer); commitTimer = null; commit(); } }
function restore(s) { P = normalizeProject(JSON.parse(s)); sel = sel.filter(id => find(id)); renderAll(); ls.set(LS_KEY, s); }
function undo() {
  flushCommit(); if (hist.idx > 0) { hist.idx--; restore(hist.stack[hist.idx]); status('Undo'); } }
function redo() { if (hist.idx < hist.stack.length - 1) { hist.idx++; restore(hist.stack[hist.idx]); status('Redo'); } }

// Notifications
let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'on' + (err ? ' err' : ''); clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), 2600); }
function status(msg) { $('#statusMsg').textContent = msg; }

// Style to CSS vars
function applyStyleVars() {
  const st = stage.style, s = P.style;
  for (const [name, c] of Object.entries(s.colors)) st.setProperty('--c-' + name, rgba(c));
  for (const [n, kind] of STYLE_VARS) {
    const v = s.vars[n];
    if (kind === 'v') { st.setProperty(`--${n}-x`, v[0] + 'px'); st.setProperty(`--${n}-y`, v[1] + 'px'); }
    else st.setProperty('--' + n, (n === 'Alpha' || n === 'DisabledAlpha') ? v : v + 'px');
  }
  const ta = s.vars.WindowTitleAlign[0];
  st.setProperty('--title-align', ta < .25 ? 'left' : ta > .75 ? 'right' : 'center');
  st.setProperty('--ig-font', `"${view.font}", system-ui, sans-serif`);
  st.setProperty('--ig-fs', view.fontSize + 'px');
  st.setProperty('--ig-lh', Math.round(view.fontSize * 1.2) + 'px');
}

// Stage rendering
const ctx = {
  val(n) {
    const d = DEFS[n.type].value; if (!d) return undefined;
    const def = n.props[d.k || 'value'], key = n.props.var;
    return mode === 'preview' && key && key in rtv ? rtv[key] : def;
  },
  lab: n => shown(n.props.label) ? `<span class="ig-text">${lb(n.props.label)}</span>` : '',
  get design() { return mode === 'design'; },
  activePage: n => pageIndex(n),
  linkActive(n) { const [id, i] = String(n.props.link).split(':'); const pg = node(id); return pg ? pageIndex(pg) === (+i | 0) : false; },
  asset: id => assetUrl(P.assets?.[id]),
  w: () => '',
  sz(s, block) {
    const [w, h] = s || [0, 0], out = [];
    if (w > 0) out.push(`width:${w}px`); else if (w < 0) out.push(`width:calc(100% - ${Math.max(0, -w - 1)}px)`); else if (block) out.push('width:100%');
    if (h > 0) out.push(`height:${h}px`);
    return out.join(';');
  },
  kids: n => kidsHtml(n),
  one: n => nodeHtml(n),
  open(n) {
    if (n.id in rt.open) return rt.open[n.id];
    if (mode === 'design') return true;
    return n.type === 'CollapsingHeader' ? !!n.props.defaultOpen : (n.props.flags || []).includes('DefaultOpen');
  },
  activeTab: n => (n.children.some(c => c.id === rt.tab[n.id]) ? rt.tab[n.id] : n.children[0]?.id),
};
function pageIndex(pg) {
  const max = Math.max(0, pg.children.length - 1);
  const v = mode === 'preview' ? (pg.props.var in rtv ? rtv[pg.props.var] : pg.props.value) : (pg.id in rt.page ? rt.page[pg.id] : pg.props.value);
  return Math.max(0, Math.min(max, v | 0));
}
const ADV = () => view.uiMode === 'advanced';
// Images live on the local server (data/assets); `data` only exists transiently for imports / offline use.
const assetUrl = a => !a ? '' : a.file ? '/api/assets/' + a.file : a.data || '';
const codeKey = () => ({ cpp: 'cpp', csharp: 'cs', rust: 'rs' }[P.settings.lang] || 'py');
const sizeOf = n => n.props.size || [0, 0];
function rowFlags(n) {
  const d = DEFS[n.type], [w, h] = sizeOf(n);
  return {
    fill: (d.fill && !(('size' in n.props) && w > 0)) || n.props.width < 0 || w < 0 || (n.type === 'Child' && w === 0),
    vfill: (('size' in n.props) && h < 0) || (n.type === 'Child' && h === 0), vfillGap: h < 0 ? -h - 1 : 0,
  };
}
function nodeHtml(n, abs = false) {
  const d = DEFS[n.type]; if (!d) return '';
  const p = n.props, f = rowFlags(n);
  const cls = ['ig-node']; const style = [];
  if (sel.includes(n.id)) cls.push('sel'); if (sel[0] === n.id) cls.push('primary');
  if (p.hidden) cls.push('hiddenn'); if (p.disabled) cls.push('dis');
  if (f.fill && !abs) cls.push('fill');
  if (abs) { cls.push('abs'); style.push(`left:${p.x | 0}px;top:${p.y | 0}px`); }
  if (p.width > 0) style.push(`--item-w:${p.width}px`); else if (p.width < 0) style.push(`--item-w:calc(100% - ${-p.width}px)`);
  if (p.sameLine && p.sameLineOffset && !abs) style.push(`margin-left:${p.sameLineOffset}px`);
  let inner;
  try { inner = d.html(n, ctx); } catch (e) { inner = `<span style="color:#f66">${esc(n.type)}: ${esc(e.message)}</span>`; }
  if (p.width < 0) inner = inner.replace('class="ig-row"', 'class="ig-row" style="display:flex;width:100%"');
  return `<div class="${cls.join(' ')}" data-id="${n.id}" style="${style.join(';')}"${p.tooltip ? ` data-tip="${esc(p.tooltip)}"` : ''}>${inner}<i class="rsz"></i></div>`;
}
function kidsHtml(c) {
  const rows = []; let cur = null;
  for (const k of c.children) {
    if (k.type === 'MenuBar') continue;
    if (!cur || !k.props.sameLine || k.props.hidden) { cur = { nodes: [], fill: false, vfill: false, gap: 0 }; rows.push(cur); }
    const f = rowFlags(k); cur.nodes.push(k); cur.fill ||= f.fill; if (f.vfill) { cur.vfill = true; cur.gap = Math.max(cur.gap, f.vfillGap); }
  }
  return `<div class="ig-kids" data-container="${c.id}">${rows.map(r => `<div class="ig-line${r.fill ? ' fill' : ''}${r.vfill ? ' vfill' : ''}"${r.gap ? ` style="margin-bottom:${r.gap}px"` : ''}>${r.nodes.map(k => nodeHtml(k)).join('')}</div>`).join('')}</div>`;
}
function menuHtml(m, depth = 0) { // dropdown contents of an open menu
  return `<div class="ig-dropdown" data-container="${m.id}" style="${depth ? 'left:100%;top:-4px' : ''}">${m.children.map(c => {
    if (c.type === 'Separator') return `<div class="ig-node${sel.includes(c.id) ? ' sel' : ''}" data-id="${c.id}"><div class="ig-sep" style="margin:3px 0"></div></div>`;
    const inner = DEFS[c.type].html(c, ctx);
    const sub = c.type === 'Menu' && rt.menu.has(c.id) ? menuHtml(c, depth + 1) : '';
    return `<div class="ig-node${sel.includes(c.id) ? ' sel' : ''}" data-id="${c.id}" data-menu="${c.type === 'Menu' ? c.id : ''}" style="position:relative">${inner}${sub}</div>`;
  }).join('') || '<div class="ig-menuitem" style="opacity:.5">(empty)</div>'}</div>`;
}
function winHtml(w) {
  const p = w.props, f = p.flags, abs = p.layout === 'absolute', menu = w.children.find(c => c.type === 'MenuBar');
  if (mode === 'preview' && rt.closed[w.id]) return '';
  const collapsed = rt.collapsed[w.id], auto = f.includes('AlwaysAutoResize');
  const cls = ['ig-win']; if (sel.includes(w.id)) cls.push('selwin'); if (rt.activeWin === w.id || sel.includes(w.id)) cls.push('active');
  if (f.includes('NoBackground')) cls.push('nobg'); if (p.hidden) return '';
  const style = [`left:${p.x}px`, `top:${p.y}px`];
  if (auto) style.push('width:max-content', 'height:max-content', 'min-width:60px', '--item-w:200px');
  else style.push(`width:${p.w}px`, `height:${collapsed ? 'auto' : p.h + 'px'}`);
  if (p.bgAlpha >= 0 && !f.includes('NoBackground')) { const c = P.style.colors.WindowBg; style.push(`background:${rgba([c[0], c[1], c[2], p.bgAlpha])}`); }
  const title = f.includes('NoTitleBar') ? '' : `<div class="ig-title" data-drag="${w.id}">${f.includes('NoCollapse') ? '' : `<b class="col" data-wact="collapse">${collapsed ? '▶' : '▼'}</b>`}<span class="tt">${lb(p.title)}</span>${p.closable ? '<b class="cls" data-wact="close">✕</b>' : ''}</div>`;
  let menubar = '';
  if (menu && !collapsed) {
    menubar = `<div class="ig-menubar" data-container="${menu.id}" data-mb="${menu.id}">${menu.children.map(m => `<div class="ig-mtop ig-node${rt.menu.has(m.id) ? ' open' : ''}${sel.includes(m.id) ? ' sel' : ''}" data-id="${m.id}" data-menu="${m.id}">${lb(m.props.label)}${rt.menu.has(m.id) ? menuHtml(m) : ''}</div>`).join('') || '<span style="opacity:.4;padding:0 6px">drop Menus here</span>'}</div>`;
  }
  const bgt = bgTypeOf(w);
  const bg = bgt === 'shader' && p.shader ? `<div class="ig-shaderbg"><canvas data-shader="${esc(p.shader)}" data-key="bg-${w.id}" data-opacity="${p.shaderOpacity ?? 1}" data-cfg="${esc(shaderCfgJson(p))}"></canvas></div>`
    : bgt === 'color' ? `<div class="ig-shaderbg" style="background:${rgba(p.bgColor)};border-radius:0 0 var(--WindowRounding) var(--WindowRounding)"></div>`
      : bgt === 'gradient' ? `<div class="ig-shaderbg" style="background:linear-gradient(${p.bgDir === 'horizontal' ? 'to right' : 'to bottom'}, ${rgba(p.bgColor)}, ${rgba(p.bgColor2)})"></div>`
        : bgt === 'image' && P.assets[p.bgImage] ? `<div class="ig-shaderbg" style="background:url('${assetUrl(P.assets[p.bgImage])}') center / 100% 100% no-repeat;opacity:${p.bgImageOpacity ?? 1}"></div>` : '';
  const bodyStyle = auto ? 'container-type:normal;overflow:visible' : '';
  const body = collapsed ? '' : abs
    ? `<div class="ig-body" data-container="${w.id}" data-abs="1" style="${bodyStyle}">${bg}</div><div class="ig-abslayer" style="pointer-events:none">${w.children.filter(c => c.type !== 'MenuBar').map(c => nodeHtml(c, true)).join('')}</div>`
    : `<div class="ig-body" style="${bodyStyle}">${bg}${kidsHtml(w)}</div>`;
  return `<div class="${cls.join(' ')}" data-win="${w.id}" style="${style.join(';')}">${title}${menubar}${body}${f.includes('NoResize') || auto || collapsed ? '' : `<i class="ig-grip" data-grip="${w.id}"></i>`}</div>`;
}
function renderStage() {
  applyStyleVars();
  stage.className = mode;
  stage.innerHTML = refHtml() + P.windows.map(winHtml).join('');
  renderRefBar();
  applyView();
}
function applyView() {
  stage.style.transform = `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`;
  viewport.classList.toggle('grid', view.grid);
  const g = view.gridSize * view.zoom;
  viewport.style.backgroundSize = `${g}px ${g}px`;
  viewport.style.backgroundPosition = `${view.panX}px ${view.panY}px`;
  $('#zoomLbl').textContent = Math.round(view.zoom * 100) + '%';
}
function saveView() { ls.set(LS_VIEW, JSON.stringify(view)); }
function renderAll() {
  renderStage(); renderOutline(); renderInspector(); renderStatusSel(); renderAssets();
  $('#projName').textContent = P.name;
  if (THEMES[P.theme]) $('#themeQuick').value = P.theme;
  if ($('#tab-style').classList.contains('on')) renderStyleEditor();
  scheduleCode();
}
function renderStatusSel() {
  const n = sel.length;
  $('#statusSel').innerHTML = !n ? 'Nothing selected' : n > 1 ? `${n} selected` : (() => { const x = node(sel[0]); return x ? `${x.type === 'Window' ? 'Window' : x.type} · ${lb(x.props.title || x.props.label || x.props.text || '') || x.id}` : ''; })();
}
function select(ids, additive) {
  flushCommit();
  ids = ids.filter(Boolean);
  if (additive) { for (const id of ids) sel = sel.includes(id) ? sel.filter(x => x !== id) : [id, ...sel]; }
  else sel = ids;
  const w = sel[0] && find(sel[0])?.win; if (w) rt.activeWin = w.id;
  for (const id of sel.slice(0, 1)) { // open the pages/tabs that contain the selection
    let f = find(id);
    while (f && f.parent) {
      if (f.node.type === 'Page' && f.parent.type === 'Pages') rt.page[f.parent.id] = f.index;
      if (f.node.type === 'TabItem' && f.parent.type === 'TabBar') rt.tab[f.parent.id] = f.node.id;
      f = find(f.parent.id);
    }
  }
  renderStage(); renderOutline(); renderInspector(); renderStatusSel();
  if ($('#tab-style').classList.contains('on')) renderStyleEditor();
}

// Palette / templates / outline
const ICONS = { Text: 'T', TextColored: 'T', TextWrapped: '¶', TextDisabled: 'T', BulletText: '•', LabelText: '≡', SeparatorText: '—', TextLink: '🔗', Button: '▭', SmallButton: '▫', ArrowButton: '▶',
  Checkbox: '☑', RadioButton: '◉', Selectable: '▤', InputText: '⌨', InputTextMultiline: '☰', InputInt: '#', InputFloat: '#', SliderFloat: '⊶', SliderInt: '⊶', SliderAngle: '∠', DragFloat: '↔', DragInt: '↔',
  Combo: '▾', ListBox: '☰', ColorEdit3: '🎨', ColorEdit4: '🎨', ColorPicker4: '◐', ProgressBar: '▰', PlotLines: '📈', PlotHistogram: '📊', Image: '🖼', Shader: '✦', Separator: '―', Spacing: '↕', NewLine: '↵',
  Dummy: '□', Pages: '⧉', Page: '▤', Icon: '★', CustomCode: '⌘', Group: '⬚', Indent: '⇥', Child: '▣', CollapsingHeader: '▼', TreeNode: '├', TabBar: '⎍', TabItem: '⎍', Table: '▦', MenuBar: '☰', Menu: '▾', MenuItem: '·', Window: '🗔' };
function renderPalette() {
  const q = $('#paletteSearch').value.toLowerCase(), ver = P.settings.version, adv = ADV();
  const comps = Object.keys(COMPONENTS).filter(k => k.toLowerCase().includes(q));
  $('#palette').innerHTML = (comps.length ? `<div class="cat">Components</div><div class="items">${comps.map(k => `<div class="pitem comp" data-comp="${esc(k)}" title="${esc(k)}"><span class="ic">◆</span>${esc(k)}</div>`).join('')}</div>` : '')
    + CATEGORIES.map(cat => {
      const items = Object.entries(DEFS).filter(([t, d]) => d.cat === cat && !d.parent && t !== 'TabItem' && (adv || SIMPLE_TYPES.has(t)) && t.toLowerCase().includes(q));
      if (!items.length) return '';
      return `<div class="cat">${cat}</div><div class="items">${items.map(([t, d]) => `<div class="pitem${d.minVer && ver < d.minVer ? ' dis' : ''}" data-type="${t}" title="${t}${d.minVer ? ' (needs newer ImGui)' : ''}"><span class="ic">${ICONS[t] || '·'}</span>${t}</div>`).join('')}</div>`;
    }).join('') + `<div class="cat">Windows</div><div class="items"><div class="pitem" data-type="Window"><span class="ic">🗔</span>Window</div></div><p class="hint" style="padding:8px">Drag onto a window, or onto empty canvas to create a window. Double-click to add to the selection.${adv ? '' : ' Switch to <b>Advanced</b> for every widget.'}</p>`;
}
function renderAssets() {
  const ids = Object.keys(P.assets);
  $('#assets').innerHTML = `<div class="btnrow" style="padding:8px 8px 0"><button data-cmd="uploadAsset" class="primary">Upload images…</button></div><p class="hint" style="padding:0 8px">Or drop image files onto the canvas. Click an image to insert it.</p>`
    + `<div class="assetgrid">${ids.map(id => { const a = P.assets[id]; return `<div class="asset" data-asset="${id}" title="${esc(a.name)} (${a.w}×${a.h})"><img src="${assetUrl(a)}" alt=""><span>${esc(a.name)}</span><b data-assetdel="${id}" title="Delete">✕</b><i data-assetref="${id}" title="Trace: show behind the canvas">Trace</i></div>`; }).join('') || '<div class="empty">No images yet.</div>'}</div>`;
}
function renderTemplates() {
  $('#templates').innerHTML = `<div class="hint" style="margin:0 2px 4px">Click to add. Everything in a preset stays editable: text, icons, pages, colors.</div>` + Object.keys(TEMPLATES).map(k => { const [ic, desc] = TEMPLATE_INFO[k] || ['STAR', '']; return `<div class="titem" data-tpl="${esc(k)}"><span class="tic">${glyph(ic)}</span><div><b>${esc(k)}</b><small>${esc(desc)}</small></div></div>`; }).join('')
    + `<div class="isec">Theme presets</div>` + Object.keys(THEMES).map(k => `<div class="titem" data-theme="${esc(k)}"><b>${esc(k)}</b></div>`).join('');
}
function renderOutline() {
  const rows = [];
  const add = (n, depth) => {
    const name = n.type === 'Window' ? shown(n.props.title) : shown(n.props.label || n.props.text || '') || (n.props.var || '');
    const has = n.children?.length;
    const collapsed = rt.open['o' + n.id] === false;
    rows.push(`<div class="orow${sel.includes(n.id) ? ' sel' : ''}${n.props.hidden ? ' hid' : ''}" data-oid="${n.id}" style="padding-left:${6 + depth * 14}px"><span class="tw" data-otw="${n.id}">${has ? (collapsed ? '▶' : '▼') : ''}</span><span class="ty">${ICONS[n.type] || ''} ${n.type}</span><span class="nm">${lb(name)}</span><span class="eye" data-eye="${n.id}" title="Hide in canvas/export">${n.props.hidden ? '◌' : '👁'}</span></div>`);
    if (has && !collapsed) n.children.forEach(c => add(c, depth + 1));
  };
  P.windows.forEach(w => add(w, 0));
  $('#outline').innerHTML = rows.join('') || '<div class="empty">No windows yet.<br>Drag a widget onto the canvas.</div>';
}

// Inspector
function propEditor(pr, value, onChange, path) {
  const id = 'p_' + path;
  const wrap = (inner, wide) => `<div class="prop${wide ? ' wide' : ''}"><label for="${id}" title="${esc(pr.label)}">${esc(pr.label)}</label>${inner}</div>`;
  switch (pr.t) {
    case 'str': case 'var': {
      const inp = `<input id="${id}" data-p="${path}" value="${esc(value)}"${pr.t === 'var' ? ' spellcheck="false" pattern="[A-Za-z_][A-Za-z0-9_]*"' : ''}>`;
      if (!['label', 'text', 'title', 'hint'].includes(path)) return wrap(inp);
      const m = String(value ?? '').match(LEAD_ICON), icon = m?.[1] || '', rest = m ? String(value).slice(m[0].length) : String(value ?? '');
      return wrap(`<div class="lbl"><button class="iconchip${icon ? '' : ' empty'}" data-lblicon="${path}" title="${icon ? 'Change icon (' + icon.toLowerCase().replace(/_/g, ' ') + ')' : 'Add an icon'}">${icon ? glyph(icon) : '<span class="fa">+</span>'}</button><input id="${id}" data-p="${path}" data-lead="${icon}" value="${esc(rest)}">${icon ? `<button class="iconclr" data-lblclr="${path}" title="Remove icon">✕</button>` : ''}</div>`);
    }
    case 'pagelink': { const opts = pagesList(); return wrap(`<select id="${id}" data-p="${path}"><option value="">(none)</option>${opts.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${opts.length ? '' : '<span class="hint">Add a Pages widget first</span>'}`); }
    case 'code': { const k = codeKey(); return wrap(`<textarea class="codearea" id="${id}" data-p="${path}" data-code="${k}" rows="5" spellcheck="false" placeholder="${k === 'py' ? '# Python' : '// ' + LANGS[P.settings.lang].name} code">${esc((value || {})[k] || '')}</textarea>`, true); }
    case 'asset': return wrap(`<div class="withbtn"><select id="${id}" data-p="${path}"><option value="">(none)</option>${Object.entries(P.assets).map(([k, a]) => `<option value="${k}" ${k === value ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select><button data-upload="${path}" title="Upload image">⤒</button></div>`);
    case 'icon': return wrap(`<button class="iconbtn" data-iconpick="${path}"><span class="fa">${ICONS_CP[value] ? String.fromCodePoint(ICONS_CP[value]) : '?'}</span> ${esc(value)}</button>`);
    case 'lines': return wrap(`<textarea id="${id}" data-p="${path}" rows="3">${esc(value)}</textarea>`);
    case 'num': return wrap(`<input id="${id}" type="number" step="${pr.step || 1}" data-p="${path}" data-num="1" value="${value}">`);
    case 'int': return wrap(`<input id="${id}" type="number" step="1" data-p="${path}" data-int="1" value="${value}">`);
    case 'bool': return wrap(`<input id="${id}" type="checkbox" data-p="${path}" ${value ? 'checked' : ''} style="width:auto;justify-self:start">`);
    case 'sel': { const opts = typeof pr.opts === 'function' ? pr.opts() : pr.opts; return wrap(`<select id="${id}" data-p="${path}">${opts.map(o => `<option ${o === value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`); }
    case 'vec2': return wrap(`<div class="pair"><input type="number" data-p="${path}" data-i="0" data-num="1" value="${value[0]}"><input type="number" data-p="${path}" data-i="1" data-num="1" value="${value[1]}"></div>`);
    case 'color': return wrap(`<div class="colr"><input type="color" data-p="${path}" data-col="rgb" value="${toHex(value)}"><input type="number" min="0" max="1" step="0.05" data-p="${path}" data-col="a" value="${value[3] ?? 1}" title="Alpha"><span class="hint">${value.map(x => (+x).toFixed(2)).join(', ')}</span></div>`);
    case 'flags': return wrap(`<div class="flags">${pr.opts.map(f => `<label class="${value.includes(f) ? 'on' : ''}"><input type="checkbox" data-p="${path}" data-flag="${f}" ${value.includes(f) ? 'checked' : ''}>${f}</label>`).join('')}</div>`, true);
  }
  return '';
}
function pagesList() {
  const out = []; walk(n => { if (n.type === 'Pages') n.children.forEach((pg, i) => out.push([`${n.id}:${i}`, `${shown(n.props.label)} › ${shown(pg.props.label)}`])); }); return out;
}
const SIMPLE_WFLAGS = [['NoTitleBar', 'Title bar', true], ['NoResize', 'Resizable', true], ['NoMove', 'Movable', true], ['NoCollapse', 'Collapsible', true], ['AlwaysAutoResize', 'Auto-size to content'], ['NoBackground', 'Transparent background'], ['NoScrollbar', 'Hide scrollbar']];
function renderInspector() {
  const el = $('#inspector'), adv = ADV();
  if (!sel.length) {
    el.innerHTML = `<div class="empty">Select a window or widget to edit it.<br><br>Drag widgets from the <b>Widgets</b> tab,<br>or start from a <b>Preset</b>.<br><br><kbd>Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>Del</kbd> delete · <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate</div>`;
    return;
  }
  if (sel.length > 1) {
    el.innerHTML = `<div class="ihead"><b>${sel.length} items selected</b></div>
      <div class="btnrow"><button data-cmd="duplicate">Duplicate</button><button data-cmd="delete" class="danger">Delete</button><button data-cmd="group">Wrap in Group</button></div>
      <div class="isec">Align (absolute layout)</div>
      <div class="btnrow"><button data-align="left">Left</button><button data-align="hcenter">Center H</button><button data-align="right">Right</button><button data-align="top">Top</button><button data-align="vcenter">Center V</button><button data-align="bottom">Bottom</button><button data-align="hdist">Distribute H</button><button data-align="vdist">Distribute V</button></div>`;
    return;
  }
  const f = find(sel[0]); if (!f) { el.innerHTML = ''; return; }
  const n = f.node, p = n.props;
  let h = '';
  if (n.type === 'Window') {
    const bgt = bgTypeOf(n);
    h += `<div class="ihead"><b>Window</b><span class="badge">${n.id}</span></div>`;
    h += propEditor({ k: 'title', t: 'str', label: 'Title' }, p.title, 0, 'title');
    h += `<div class="isec">Placement</div>`;
    h += propEditor({ t: 'vec2', label: 'Position' }, [p.x, p.y], 0, 'pos') + propEditor({ t: 'vec2', label: 'Size' }, [p.w, p.h], 0, 'size2');
    if (adv) h += propEditor({ t: 'sel', label: 'Condition', opts: ['FirstUseEver', 'Once', 'Always', 'Appearing'] }, p.cond, 0, 'cond');
    h += propEditor({ t: 'sel', label: 'Layout', opts: ['flow', 'absolute'] }, p.layout, 0, 'layout');
    h += `<p class="hint">Flow = normal ImGui stacking (drop beside a widget to share a row). Absolute = free placement.</p>`;
    h += `<div class="isec">Behaviour</div>`;
    if (adv) h += propEditor({ t: 'flags', label: 'Window flags', opts: WINDOW_FLAGS }, p.flags, 0, 'flags');
    else h += `<div class="flags">${SIMPLE_WFLAGS.map(([fl, label, inv]) => { const on = inv ? !p.flags.includes(fl) : p.flags.includes(fl); return `<label class="${on ? 'on' : ''}"><input type="checkbox" data-wflag="${fl}" data-inv="${inv ? 1 : ''}" ${on ? 'checked' : ''}>${label}</label>`; }).join('')}</div>`;
    h += propEditor({ t: 'bool', label: 'Close button' }, p.closable, 0, 'closable');
    if (adv) h += propEditor({ t: 'num', label: 'Bg alpha (-1 = style)', step: .05 }, p.bgAlpha, 0, 'bgAlpha');
    h += `<div class="isec">Background</div>`;
    h += `<div class="prop"><label>Type</label><select data-p="bgType">${[['default', 'Theme default'], ['color', 'Solid color'], ['gradient', 'Gradient'], ['image', 'Image'], ['shader', 'Animated shader']].map(([v, l]) => `<option value="${v}" ${v === bgt ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    if (bgt === 'color' || bgt === 'gradient') h += propEditor({ t: 'color', label: bgt === 'gradient' ? 'From' : 'Color' }, p.bgColor, 0, 'bgColor');
    if (bgt === 'gradient') h += propEditor({ t: 'color', label: 'To' }, p.bgColor2, 0, 'bgColor2') + propEditor({ t: 'sel', label: 'Direction', opts: ['vertical', 'horizontal'] }, p.bgDir, 0, 'bgDir');
    if (bgt === 'image') h += propEditor({ t: 'asset', label: 'Image' }, p.bgImage, 0, 'bgImage') + propEditor({ t: 'num', label: 'Opacity', step: .05 }, p.bgImageOpacity, 0, 'bgImageOpacity');
    if (bgt === 'shader') {
      h += `<div class="prop"><label>Shader</label><select data-p="shader">${Object.keys(SHADERS).map(s => `<option value="${s}" ${s === p.shader ? 'selected' : ''}>${s}${SHADERS[s]?.approx ? ' ~' : ''}</option>`).join('')}</select></div>`;
      h += propEditor({ t: 'num', label: 'Opacity', step: .05 }, p.shaderOpacity, 0, 'shaderOpacity');
      if (p.shader) h += shaderCfgHtml(p.shader, p, 'insp');
      h += `<p class="hint">Shaders run in C++ / DirectX 11 exports${SHADERS[p.shader]?.approx ? '; ~ = approximate preview' : ''}.</p>`;
      if (p.shader && shaderError(p.shader)) h += `<p class="hint" style="color:var(--err)">Preview failed: ${esc(shaderError(p.shader))}</p>`;
    }
    if (bgt === 'image' || bgt === 'gradient' || bgt === 'color') h += `<p class="hint">Drawn behind the widgets of this window (all languages${bgt !== 'color' ? ' except pyimgui' : ''}).</p>`;
    if (adv) h += `<div class="isec">Code</div>` + propEditor({ t: 'str', label: 'Comment' }, p.comment, 0, 'comment');
    h += `<div class="btnrow"><button data-cmd="duplicate">Duplicate window</button><button data-cmd="delete" class="danger">Delete</button><button data-cmd="snippet">Copy code</button></div>`;
  } else {
    const d = DEFS[n.type];
    h += `<div class="ihead"><b>${n.type}</b><span class="badge">${n.id}</span><span class="grow"></span></div>`;
    if (d.minVer && P.settings.version < d.minVer) h += `<p class="hint" style="color:var(--warn)">Requires a newer Dear ImGui than ${VERSIONS.find(v => v[1] === P.settings.version)?.[0]}; exports fall back.</p>`;
    for (const pr of d.props) {
      if (pr.k === 'var' && !d.value) continue;
      if (pr.adv && !adv) continue;
      if (pr.k === 'value' && n.type === 'Pages') continue;
      h += propEditor(pr, p[pr.k], 0, pr.k);
    }
    if (n.type === 'Pages') {
      const act = pageIndex(n);
      h += `<div class="isec">Pages</div>` + n.children.map((pg, i) => `<div class="prow${i === act ? ' on' : ''}"><input data-pagename="${pg.id}" value="${esc(pg.props.label)}"><button data-pageshow="${n.id}:${i}" title="Show in designer">${i === act ? '●' : '○'}</button><button data-pagestart="${n.id}:${i}" title="Start on this page" class="${p.value === i ? 'on' : ''}">⚑</button><button data-pagedel="${pg.id}" title="Delete page">✕</button></div>`).join('')
        + `<div class="btnrow"><button data-pageadd="${n.id}">+ Add page</button></div><p class="hint">Link a Button or Selectable to a page with its <b>Opens page</b> property. ⚑ = page shown at startup.</p>`;
    }
    if (n.type === 'Shader' && n.props.shader) h += `<div class="isec">Shader settings</div>` + shaderCfgHtml(n.props.shader, p, 'insp');
    if (n.type === 'Page') h += `<div class="btnrow"><button data-pageshow="${f.parent.id}:${f.index}">Show this page</button><button data-pageadd="${f.parent.id}">+ Add page</button></div>`;
    if (f.win.props.layout === 'absolute' && f.parent === f.win) h += `<div class="isec">Absolute position</div>` + propEditor({ t: 'vec2', label: 'Cursor pos' }, [p.x | 0, p.y | 0], 0, 'xy');
    if (n.type !== 'Page') {
      h += `<div class="isec">Common</div>`;
      for (const pr of COMMON) if (adv || !pr.adv) h += propEditor(pr, p[pr.k], 0, pr.k);
    }
    h += `<div class="btnrow"><button data-cmd="duplicate">Duplicate</button><button data-cmd="moveUp">↑</button><button data-cmd="moveDown">↓</button><button data-cmd="group">Group</button><button data-cmd="snippet">Copy code</button><button data-cmd="delete" class="danger">Delete</button></div>`;
  }
  el.innerHTML = h;
}
function onInspectorInput(e) {
  const t = e.target, path = t.dataset.p; if (!path || !sel[0]) return;
  const n = node(sel[0]); if (!n) return;
  const p = n.props;
  let val;
  if (t.dataset.code) { val = { ...(p[path] || {}), [t.dataset.code]: t.value }; }
  else if (t.dataset.flag) { const cur = new Set(p[path] || []); t.checked ? cur.add(t.dataset.flag) : cur.delete(t.dataset.flag); val = [...cur]; t.parentElement.classList.toggle('on', t.checked); }
  else if (t.dataset.col) { const cur = [...(p[path] || [1, 1, 1, 1])]; if (t.dataset.col === 'rgb') { const c = fromHex(t.value); cur[0] = c[0]; cur[1] = c[1]; cur[2] = c[2]; } else cur[3] = Math.max(0, Math.min(1, +t.value)); val = cur; }
  else if (t.type === 'checkbox') val = t.checked;
  else if (t.dataset.num || t.dataset.int) {
    const num = t.dataset.int ? parseInt(t.value || '0', 10) : parseFloat(t.value || '0'); if (isNaN(num)) return;
    if (t.dataset.i !== undefined) {
      const i = +t.dataset.i;
      if (path === 'pos') { p[i ? 'y' : 'x'] = num; renderStage(); commitSoon(); return; }
      if (path === 'size2') { p[i ? 'h' : 'w'] = Math.max(32, num); renderStage(); commitSoon(); return; }
      if (path === 'xy') { p[i ? 'y' : 'x'] = num; renderStage(); commitSoon(); return; }
      val = [...p[path]]; val[i] = num;
    } else val = num;
  } else val = t.dataset.lead !== undefined ? (t.dataset.lead ? `{icon:${t.dataset.lead}} ` : '') + t.value : t.value;
  if (path === 'var') { val = String(val).replace(/[^A-Za-z0-9_]/g, '_'); }
  if (path === 'shader' && val !== p.shader) Object.assign(p, { shaderCustom: false, shaderColors: null, shaderHue: null, shaderSat: null });
  if (path === 'bgType') { if (val === 'shader' && !p.shader) p.shader = Object.keys(SHADERS)[0] || ''; if (val !== 'shader') p.shader = ''; }
  if (path === 'asset' && n.type === 'Image' && P.assets[val]) { const a = P.assets[val], k = Math.min(1, 256 / Math.max(a.w, a.h)); p.size = [Math.round(a.w * k), Math.round(a.h * k)]; }
  p[path] = val;
  renderStage(); if (e.type === 'change') { renderOutline(); renderStatusSel(); }
  if (['shader', 'layout', 'animate', 'checkable', 'bgType', 'asset', 'link'].includes(path)) renderInspector();
  commitSoon();
}

// Style editor
function renderStyleEditor() {
  if (!ADV()) {
    const q = P.quick || (P.quick = { bg: toHex(P.style.colors.WindowBg), text: toHex(P.style.colors.Text), accent: toHex(P.style.colors.CheckMark), rounding: P.style.vars.FrameRounding, spacing: P.style.vars.ItemSpacing[0] });
    $('#styleEditor').innerHTML = `<div class="prop"><label>Theme preset</label><select id="themeSel">${Object.keys(THEMES).map(t => `<option ${t === P.theme ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <div class="btnrow"><button data-cmd="applyTheme" class="primary">Apply preset</button></div>
      <div class="isec">Quick style</div>
      <div class="prop"><label>Background</label><input type="color" data-q="bg" value="${q.bg}"></div>
      <div class="prop"><label>Text</label><input type="color" data-q="text" value="${q.text}"></div>
      <div class="prop"><label>Accent</label><input type="color" data-q="accent" value="${q.accent}"></div>
      <div class="prop"><label>Roundness</label><div class="range"><input type="range" min="0" max="12" step="1" data-q="rounding" value="${q.rounding}"><span>${q.rounding}</span></div></div>
      <div class="prop"><label>Spacing</label><div class="range"><input type="range" min="2" max="16" step="1" data-q="spacing" value="${q.spacing}"><span>${q.spacing}</span></div></div>
      <p class="hint">Quick style rebuilds every color from these three. Switch to <b>Advanced</b> to edit each style variable and color.</p>
      <div class="prop"><label>Preview font</label><select id="fontSel">${['Segoe UI', 'Consolas', 'Arial', 'Tahoma', 'Verdana', 'Roboto', 'Inter', 'Courier New'].map(f => `<option ${f === view.font ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
      <div class="prop"><label>Font size</label><input type="number" id="fontSize" min="8" max="32" value="${view.fontSize}"></div>` + bgEffectsHtml();
    return;
  }
  const s = P.style, q = ($('#styleSearch')?.value || '').toLowerCase();
  const prevQ = $('#styleSearch')?.value || '';
  let h = `<div class="prop"><label>Theme preset</label><select id="themeSel">${Object.keys(THEMES).map(t => `<option ${t === P.theme ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <div class="btnrow"><button data-cmd="applyTheme">Apply preset</button><button data-cmd="exportStyle">Copy style code</button><button data-cmd="resetStyle">Reset</button></div>
    <div class="prop"><label>Preview font</label><select id="fontSel">${['Segoe UI', 'Consolas', 'Arial', 'Tahoma', 'Verdana', 'Roboto', 'Inter', 'Courier New'].map(f => `<option ${f === view.font ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
    <div class="prop"><label>Font size</label><input type="number" id="fontSize" min="8" max="32" value="${view.fontSize}"></div>
    <p class="hint">Font only affects the preview; load the same font in your app (io.Fonts->AddFontFromFileTTF).</p>
    <input class="search" id="styleSearch" placeholder="Filter style vars / colors…" value="${esc(prevQ)}" style="width:100%;margin:8px 0">
    <div class="isec">Sizes</div>`;
  for (const [n, kind, , mn, mx] of STYLE_VARS) {
    if (q && !n.toLowerCase().includes(q)) continue;
    const v = s.vars[n], step = mx <= 1 ? .01 : .5;
    if (kind === 'v') h += `<div class="prop"><label title="${n}">${n}</label><div class="pair"><input type="number" step="${step}" data-sv="${n}" data-i="0" value="${v[0]}"><input type="number" step="${step}" data-sv="${n}" data-i="1" value="${v[1]}"></div></div>`;
    else h += `<div class="prop"><label title="${n}">${n}</label><div class="range"><input type="range" min="${mn}" max="${mx}" step="${step}" data-sv="${n}" value="${v}"><input type="number" step="${step}" data-sv="${n}" value="${v}"></div></div>`;
  }
  h += `<div class="isec">Colors</div>`;
  for (const [name] of COLORS) {
    if (q && !name.toLowerCase().includes(q)) continue;
    const c = s.colors[name] || [1, 1, 1, 1];
    h += `<div class="prop"><label title="ImGuiCol_${name}">${name}</label><div class="colr"><input type="color" data-sc="${name}" value="${toHex(c)}"><input type="number" min="0" max="1" step="0.05" data-sca="${name}" value="${(+c[3]).toFixed(2)}"></div></div>`;
  }
  $('#styleEditor').innerHTML = bgEffectsHtml() + h;
}
function onStyleInput(e) {
  const t = e.target, s = P.style;
  if (t.dataset.bgop !== undefined) { // live opacity for the target windows
    view.bgOpacity = +t.value; t.nextElementSibling.textContent = Math.round(view.bgOpacity * 100) + '%';
    for (const w of bgTargets(true)) if (bgTypeOf(w) === 'shader') w.props.shaderOpacity = view.bgOpacity;
    renderStage(); commitSoon(); return;
  }
  if (t.dataset.bgtarget !== undefined) { view.bgTarget = t.value; saveView(); renderStyleEditor(); return; }
  if (t.dataset.q) {
    P.quick[t.dataset.q] = t.type === 'range' ? +t.value : t.value;
    if (t.type === 'range') t.nextElementSibling.textContent = t.value;
    P.style = quickTheme(P.quick); P.theme = 'Custom'; applyStyleVars(); commitSoon(); return;
  }
  if (t.id === 'styleSearch') { const pos = t.selectionStart; renderStyleEditor(); const ns = $('#styleSearch'); ns.focus(); ns.setSelectionRange(pos, pos); return; }
  if (t.id === 'fontSel') { view.font = t.value; saveView(); renderStage(); return; }
  if (t.id === 'fontSize') { view.fontSize = Math.max(8, Math.min(32, +t.value || 13)); saveView(); renderStage(); return; }
  if (t.id === 'themeSel') { applyThemeByName(t.value); return; }
  if (t.dataset.sv) {
    const n = t.dataset.sv, v = parseFloat(t.value); if (isNaN(v)) return;
    if (t.dataset.i !== undefined) s.vars[n][+t.dataset.i] = v; else { s.vars[n] = v; $$(`[data-sv="${n}"]`, $('#styleEditor')).forEach(x => x !== t && (x.value = v)); }
  } else if (t.dataset.sc) { const a = s.colors[t.dataset.sc]?.[3] ?? 1; s.colors[t.dataset.sc] = fromHex(t.value, a); }
  else if (t.dataset.sca) { const c = s.colors[t.dataset.sca]; c[3] = Math.max(0, Math.min(1, +t.value)); }
  else return;
  applyStyleVars(); commitSoon();
}
function applyThemeByName(name) {
  P.style = applyTheme(P.style, name); P.theme = name; P.quick = null; $('#themeQuick').value = name;
  renderStage(); if ($('#tab-style').classList.contains('on')) renderStyleEditor(); commit('Theme: ' + name);
}

// Code panel
let codeTimer, codeFile = null;
function scheduleCode() { clearTimeout(codeTimer); codeTimer = setTimeout(renderCode, 250); }
function highlight(code, lang) {
  const kw = lang.startsWith('py') ? 'def|class|if|else|elif|for|in|return|import|from|as|pass|True|False|None|and|or|not|while'
    : lang === 'rust' ? 'fn|let|mut|pub|struct|impl|use|if|else|for|in|return|Some|Self|self|true|false|match|as'
      : 'static|const|void|bool|int|float|char|if|else|for|while|return|true|false|nullptr|include|public|class|private|new|using|ref|struct|extern|auto|unsigned';
  const re = new RegExp(`(//[^\\n]*|#(?![a-z])[^\\n]*|#\\s*(?:include|pragma|define)[^\\n]*|"(?:[^"\\\\\\n]|\\\\.)*")|\\b(${kw})\\b|\\b(\\d+\\.?\\d*f?)\\b|\\b([A-Za-z_]\\w*)(?=\\()`, 'g');
  return esc(code).replace(/&quot;/g, '"').replace(re, (m, sc, k, num, fn) => {
    if (sc) return sc.startsWith('"') ? `<span class="s">${sc}</span>` : `<span class="c">${sc}</span>`;
    if (k) return `<span class="k">${k}</span>`; if (num) return `<span class="n">${num}</span>`; if (fn) return `<span class="f">${fn}</span>`; return m;
  });
}
// shaderSources: the rewritten shader headers, baked straight into exported C++
function codeOpts() { return { ...P.settings, shaderSources: Object.fromEntries(Object.entries(SHADERS).filter(([, v]) => v.baked).map(([k, v]) => [k, v.baked])) }; }
function renderCode() {
  if (!$('#tab-code').classList.contains('on') && !$('#modal').classList.contains('on')) return;
  const st = P.settings, lang = LANGS[st.lang];
  let out; try { out = generate(P, codeOpts()); } catch (e) { out = { files: { 'error.txt': 'Code generation failed:\n' + e.stack }, main: 'error.txt' }; }
  if (!out.files[codeFile]) codeFile = out.main;
  const el = $('#codePanel');
  const scroll = $('pre.code', el)?.scrollTop || 0;
  el.innerHTML = `<div class="codebar">
      <label>Language<select data-cs="lang">${Object.entries(LANGS).map(([k, v]) => `<option value="${k}" ${k === st.lang ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <label>ImGui version<select data-cs="version">${VERSIONS.map(([n, v]) => `<option value="${v}" ${v === st.version ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>App boilerplate<select data-cs="backend">${Object.entries(lang.backends).map(([k, v]) => `<option value="${k}" ${k === st.backend ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      ${ADV() ? `<label>Function name<input data-cs="fnName" value="${esc(st.fnName)}"></label>` : ''}
    </div>
    <div class="btnrow" style="margin:2px 0;${ADV() ? '' : 'display:none'}"><label class="tchk"><input type="checkbox" data-cs="docking" ${st.docking ? 'checked' : ''}> Docking branch</label>
      <label class="tchk"><input type="checkbox" data-cs="includeStyle" ${st.includeStyle ? 'checked' : ''}> Include style</label></div>
    ${usedAssets(P).length ? `<div class="btnrow" style="margin:2px 0"><label class="tchk" title="Bake the images into the code/binary instead of shipping an assets folder"><input type="checkbox" data-cs="embedAssets" ${st.embedAssets !== false ? 'checked' : ''}> Embed images in code</label><span class="hint">${st.embedAssets !== false ? ({ cpp: 'byte arrays in assets_embedded.h', 'py-bundle': 'base64 in ui.py', 'py-imgui': 'base64 in ui.py', csharp: 'byte[] fields', rust: 'include_bytes!' }[st.lang]) + ', filled in on download' : 'shipped as files in assets/'}</span></div>` : ''}
    <div class="btnrow"><button data-cmd="copyCode">Copy</button><button data-cmd="downloadFile">Download file</button><button data-cmd="downloadZip" class="primary">Download ZIP</button>${ADV() ? '<button data-cmd="customCode">Custom code…</button>' : ''}</div>
    ${lang.note ? `<p class="hint">${esc(lang.note)}</p>` : ''}
    ${out.shaders?.length ? `<p class="hint">ZIP includes shaders: ${out.shaders.join(', ')} (CC BY-NC 4.0).</p>` : ''}
    <div class="filetabs">${Object.keys(out.files).map(f => `<button data-file="${f}" class="${f === codeFile ? 'on' : ''}">${f}</button>`).join('')}</div>
    <pre class="code">${highlight(out.files[codeFile], st.lang)}</pre>`;
  $('pre.code', el).scrollTop = scroll;
  renderCode.last = out;
}
function onCodeSetting(e) {
  const t = e.target, k = t.dataset.cs; if (!k) return;
  const st = P.settings;
  st[k] = t.type === 'checkbox' ? t.checked : k === 'version' ? +t.value : t.value;
  if (k === 'lang' && !LANGS[st.lang].backends[st.backend]) st.backend = 'none';
  if (k === 'version') renderPalette();
  if (k === 'fnName') { st.fnName = t.value.replace(/[^A-Za-z0-9_]/g, '') || 'RenderUI'; }
  commitSoon(); if (k !== 'fnName') renderCode();
}
function download(name, content, type = 'text/plain') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function downloadZip() {
  const out = await generateFull();
  const files = { ...out.files, 'project.imgui.json': JSON.stringify(await projectWithInlineImages(), null, 1), 'README.txt': readme(out) };
  try {
    const r = await fetch('/api/bundle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: P.name, files, shaders: out.shaders || [], vendor: out.vendor || {}, assetFiles: Object.fromEntries(Object.entries(out.assets || {}).filter(([, id]) => P.assets[id]?.file).map(([path, id]) => [path, P.assets[id].file])),
      binary: Object.fromEntries(Object.entries(out.assets || {}).filter(([, id]) => P.assets[id]?.data).map(([path, id]) => [path, P.assets[id].data.split(',')[1]])) }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    download((P.name || 'imgui-ui') + '.zip', await r.blob()); toast('ZIP exported');
  } catch (e) { toast('Export failed: ' + e.message, true); }
}
function readme(out) {
  const st = P.settings;
  return `${P.name}, generated by ImGui Designer\n\nLanguage: ${LANGS[st.lang].name}\nDear ImGui: ${VERSIONS.find(v => v[1] === st.version)?.[0]}${st.docking ? ' (docking)' : ''}\n\nFiles:\n${Object.keys(out.files).map(f => ' - ' + f).join('\n')}\n`
    + (out.shaders?.length ? `\nShaders (shaders/*.h) are DirectX 11 only and need the globals g_pd3dDevice / g_pd3dDeviceContext (provided by main.cpp when using the DX11 boilerplate).\nShader license: CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/).\n` : '')
    + `\nRe-open project.imgui.json in the designer (File > Import) to keep editing.\n`;
}

// Editing commands
function insertNodes(nodes, containerId, index) {
  const c = containerId ? node(containerId) : null;
  const list = c ? c.children : null; if (!list) return;
  list.splice(index ?? list.length, 0, ...nodes);
}
function removeIds(ids) {
  const removed = [];
  for (const id of ids) { const f = find(id); if (f) { f.list.splice(f.index, 1); removed.push(f.node); } }
  return removed;
}
function targetContainerForInsert() {
  const f = sel[0] && find(sel[0]);
  if (!f) return P.windows.length ? { c: P.windows.at(-1) } : null;
  if (f.node.type === 'Window' || (DEFS[f.node.type]?.container && !['TabBar', 'MenuBar', 'Pages'].includes(f.node.type))) return { c: f.node, index: undefined };
  if (f.node.type === 'TabBar') { const t = f.node.children.find(x => x.id === ctx.activeTab(f.node)); if (t) return { c: t }; }
  if (f.node.type === 'Pages') { const pg = f.node.children[pageIndex(f.node)]; if (pg) return { c: pg }; }
  return { c: f.parent || f.win, index: f.index + 1 };
}
function addWidget(type, opts = {}) {
  if (type === 'Window') return addWindow();
  let tgt = targetContainerForInsert();
  if (!tgt) { addWindow(); tgt = { c: P.windows.at(-1) }; }
  const n = createNode(type, tgt.c);
  const c = resolveContainer(tgt.c, [n.type]);
  if (!c) { toast(`${type} can't go there`, true); return; }
  if (c.type === 'Window' && c.props.layout === 'absolute') { n.props.x = 16; n.props.y = 40 + c.children.length * 24; }
  insertNodes([n], c.id, c === tgt.c ? tgt.index : undefined);
  commit('Added ' + type); select([n.id]); renderOutline();
}
function createNode(type, container) {
  const n = makeNode(type);
  if (type === 'TabBar') n.children = [makeNode('TabItem', { label: 'Tab 1' }), makeNode('TabItem', { label: 'Tab 2' })];
  if (type === 'MenuBar') n.children = [makeNode('Menu', { label: 'File' }, [makeNode('MenuItem', { label: 'Open', shortcut: 'Ctrl+O' }), makeNode('MenuItem', { label: 'Save', shortcut: 'Ctrl+S' })])];
  if (type === 'Menu') n.children = [makeNode('MenuItem', { label: 'Item' })];
  if (type === 'Pages') n.children = [makeNode('Page', { label: 'Page 1' }), makeNode('Page', { label: 'Page 2' })];
  if (type === 'RadioButton' && container?.children) { // join the neighbouring radio group
    const prev = [...container.children].reverse().find(c => c.type === 'RadioButton');
    if (prev) { n.props.var = prev.props.var; n.props.value = prev.props.value; n.props.option = Math.max(...container.children.filter(c => c.type === 'RadioButton' && c.props.var === prev.props.var).map(c => c.props.option | 0)) + 1; n.props.label = 'Option ' + String.fromCharCode(65 + n.props.option); n.props.sameLine = true; }
  }
  ensureVars(n);
  return n;
}
function accepts(c, type) {
  if (!c) return false;
  if (type === 'TabItem') return c.type === 'TabBar';
  if (type === 'MenuBar') return c.type === 'Window';
  if (type === 'Menu') return c.type === 'MenuBar' || c.type === 'Menu';
  if (type === 'MenuItem') return c.type === 'Menu';
  if (type === 'Page') return c.type === 'Pages';
  if (c.type === 'TabBar' || c.type === 'Pages') return false;
  if (c.type === 'MenuBar') return false;
  if (c.type === 'Menu') return type === 'Separator';
  return c.type === 'Window' || !!DEFS[c.type]?.container;
}
function resolveContainer(c, types) { // walk up until every type is accepted
  while (c && !types.every(t => accepts(c, t))) { const f = find(c.id); c = f?.parent || (f && f.node !== f.win ? f.win : null); }
  return c;
}
function addComponent(name) {
  let tgt = targetContainerForInsert(); if (!tgt) { addWindow(); tgt = { c: P.windows.at(-1) }; }
  const c = resolveContainer(tgt.c, ['Group']); if (!c) return toast("Can't add here", true);
  const nodes = COMPONENTS[name](), used = usedVars(); nodes.forEach(x => ensureVars(x, used));
  if (c.type === 'Window' && c.props.layout === 'absolute') nodes.forEach((x, i) => { x.props.x = 16; x.props.y = 40 + i * 26; });
  insertNodes(nodes, c.id, c === tgt.c ? tgt.index : undefined);
  commit('Added ' + name); select(nodes.map(x => x.id));
}
function addWindow(props = {}) {
  const i = P.windows.length;
  const w = makeWindow({ title: 'Window ' + (i + 1), x: snap(-view.panX / view.zoom + 80 + (i % 6) * 30), y: snap(-view.panY / view.zoom + 60 + (i % 6) * 30), ...props });
  P.windows.push(w); commit('Added window'); select([w.id]); return w;
}
function deleteSel() {
  if (!sel.length) return;
  removeIds(sel); sel = []; commit('Deleted'); renderAll();
}
function duplicateSel() {
  if (!sel.length) return;
  const out = [];
  for (const id of sel) {
    const f = find(id); if (!f) continue;
    const c = cloneFresh(f.node);
    if (c.type === 'Window') { c.props.x += 30; c.props.y += 30; c.props.title = shown(c.props.title) + ' copy'; }
    else if (f.win.props.layout === 'absolute' && f.parent === f.win) { c.props.x = (c.props.x | 0) + 16; c.props.y = (c.props.y | 0) + 16; }
    f.list.splice(f.index + 1, 0, c); out.push(c.id);
  }
  commit('Duplicated'); select(out);
}
function copySel(cut) {
  if (!sel.length) return;
  clipboard = sel.map(id => node(id)).filter(Boolean).map(n => structuredClone(n));
  try { navigator.clipboard?.writeText(JSON.stringify({ imguiDesigner: clipboard })); } catch { /* clipboard permission */ }
  if (cut) deleteSel(); else status(`Copied ${clipboard.length}`);
}
function paste() {
  if (!clipboard?.length) return;
  const items = clipboard.map(n => cloneFresh(n)), wins = items.filter(n => n.type === 'Window'), widgets = items.filter(n => n.type !== 'Window');
  for (const w of wins) { w.props.x += 24; w.props.y += 24; P.windows.push(w); }
  if (widgets.length) {
    let tgt = targetContainerForInsert(); if (!tgt) { addWindow(); tgt = { c: P.windows.at(-1) }; }
    const c = resolveContainer(tgt.c, widgets.map(w => w.type));
    if (c) insertNodes(widgets, c.id, c === tgt.c ? tgt.index : undefined); else toast("Can't paste here", true);
  }
  commit('Pasted'); select(items.map(n => n.id));
}
function moveSel(dir) {
  const f = sel[0] && find(sel[0]); if (!f) return;
  const j = f.index + dir; if (j < 0 || j >= f.list.length) return;
  [f.list[f.index], f.list[j]] = [f.list[j], f.list[f.index]]; commit(); renderAll();
}
function groupSel() {
  const fs = sel.map(find).filter(f => f && f.node.type !== 'Window'); if (!fs.length) return;
  const parent = fs[0].list; if (!fs.every(f => f.list === parent)) return toast('Select siblings to group', true);
  fs.sort((a, b) => a.index - b.index);
  const g = makeNode('Group'); g.props.sameLine = fs[0].node.props.sameLine;
  const idx = fs[0].index; removeIds(fs.map(f => f.node.id)); g.children = fs.map(f => f.node); g.children[0].props.sameLine = false;
  parent.splice(idx, 0, g); commit('Grouped'); select([g.id]);
}
function nudge(dx, dy) {
  let moved = false;
  for (const id of sel) {
    const f = find(id); if (!f) continue;
    if (f.node.type === 'Window') { f.node.props.x += dx; f.node.props.y += dy; moved = true; }
    else if (f.win.props.layout === 'absolute' && f.parent === f.win) { f.node.props.x = (f.node.props.x | 0) + dx; f.node.props.y = (f.node.props.y | 0) + dy; moved = true; }
  }
  if (moved) { renderStage(); renderInspector(); commitSoon(); }
}
function align(how) {
  const fs = sel.map(find).filter(f => f && (f.node.type === 'Window' || (f.win.props.layout === 'absolute' && f.parent === f.win)));
  if (fs.length < 2) return toast('Select 2+ windows or absolute widgets', true);
  const box = fs.map(f => { const el = f.node.type === 'Window' ? $(`[data-win="${f.node.id}"]`) : $(`[data-id="${f.node.id}"]`); const r = el.getBoundingClientRect(); const p = f.node.props;
    return { p, isW: f.node.type === 'Window', x: p.x | 0, y: p.y | 0, w: r.width / view.zoom, h: r.height / view.zoom }; });
  const minX = Math.min(...box.map(b => b.x)), maxX = Math.max(...box.map(b => b.x + b.w)), minY = Math.min(...box.map(b => b.y)), maxY = Math.max(...box.map(b => b.y + b.h));
  const set = (b, x, y) => { if (x != null) b.p.x = Math.round(x); if (y != null) b.p.y = Math.round(y); };
  if (how === 'left') box.forEach(b => set(b, minX)); if (how === 'right') box.forEach(b => set(b, maxX - b.w)); if (how === 'hcenter') box.forEach(b => set(b, (minX + maxX) / 2 - b.w / 2));
  if (how === 'top') box.forEach(b => set(b, null, minY)); if (how === 'bottom') box.forEach(b => set(b, null, maxY - b.h)); if (how === 'vcenter') box.forEach(b => set(b, null, (minY + maxY) / 2 - b.h / 2));
  if (how === 'hdist') { box.sort((a, b) => a.x - b.x); const gap = (maxX - minX - box.reduce((s, b) => s + b.w, 0)) / (box.length - 1); let x = minX; box.forEach(b => { set(b, x); x += b.w + gap; }); }
  if (how === 'vdist') { box.sort((a, b) => a.y - b.y); const gap = (maxY - minY - box.reduce((s, b) => s + b.h, 0)) / (box.length - 1); let y = minY; box.forEach(b => { set(b, null, y); y += b.h + gap; }); }
  commit('Aligned'); renderStage();
}
function insertTemplate(name) {
  const t = TEMPLATES[name](); const ids = [];
  // place to the right of existing windows so presets never stack on top of each other
  const vis = P.windows.filter(w => !w.props.hidden);
  const ox = vis.length ? snap(Math.max(...vis.map(w => w.props.x + w.props.w)) + 40) : snap(-view.panX / view.zoom + 40);
  const oy = vis.length ? snap(Math.min(...vis.map(w => w.props.y))) : snap(-view.panY / view.zoom + 40);
  const minX = Math.min(...t.windows.map(w => w.props.x)), minY = Math.min(...t.windows.map(w => w.props.y));
  const used = usedVars();
  for (const w of t.windows) { w.props.x += ox - minX; w.props.y += oy - minY; ensureVars(w, used); P.windows.push(w); ids.push(w.id); }
  if (t.theme && confirm(`This preset looks best with the "${t.theme}" theme. Apply it?`)) { P.style = applyTheme(P.style, t.theme); P.theme = t.theme; $('#themeQuick').value = t.theme; }
  commit('Inserted ' + name); select(ids);
}
function fitView() {
  if (!P.windows.length) { view.zoom = 1; view.panX = 40; view.panY = 30; applyView(); return; }
  const minX = Math.min(...P.windows.map(w => w.props.x)), minY = Math.min(...P.windows.map(w => w.props.y));
  const maxX = Math.max(...P.windows.map(w => w.props.x + w.props.w)), maxY = Math.max(...P.windows.map(w => w.props.y + w.props.h));
  const r = viewport.getBoundingClientRect();
  view.zoom = Math.max(.25, Math.min(1, Math.min((r.width - 80) / (maxX - minX), (r.height - 80) / (maxY - minY))));
  view.panX = 40 - minX * view.zoom; view.panY = 40 - minY * view.zoom; applyView(); saveView();
}
function zoomAt(z, cx, cy) {
  const r = viewport.getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2;
  z = Math.max(.2, Math.min(4, z));
  view.panX = cx - (cx - view.panX) * (z / view.zoom); view.panY = cy - (cy - view.panY) * (z / view.zoom); view.zoom = z; applyView(); saveView();
}
function setMode(m) {
  mode = m; rtv = {}; rt.menu.clear(); rt.closed = {}; rt.collapsed = {};
  if (m === 'preview') rt.open = {};
  $$('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  renderStage(); status(m === 'preview' ? 'Preview: widgets are interactive' : 'Design mode');
}

// Drag & drop
const ghost = $('#dragGhost'), dropLine = $('#dropLine');
let drag = null;
function beginDrag(payload, e, label) {
  drag = { payload, label, target: null };
  ghost.textContent = label; ghost.style.display = 'block'; moveGhost(e);
  document.body.style.cursor = 'grabbing';
}
function moveGhost(e) { ghost.style.left = e.clientX + 12 + 'px'; ghost.style.top = e.clientY + 10 + 'px'; }
function payloadTypes(pl) { return pl.kind === 'new' ? [pl.type] : pl.kind === 'component' ? ['Group'] : pl.ids.map(id => node(id)?.type).filter(Boolean); }
function clearDropUI() { dropLine.style.display = 'none'; $$('.drop-in,.drop-before,.drop-after').forEach(x => x.classList.remove('drop-in', 'drop-before', 'drop-after')); $$('.drop-target').forEach(x => x.classList.remove('drop-target')); }
function hitTest(x, y) {
  const pl = drag.payload, types = payloadTypes(pl), movingIds = pl.kind === 'move' ? pl.ids : [];
  ghost.style.display = 'none'; const el = document.elementFromPoint(x, y); ghost.style.display = 'block';
  if (!el) return null;
  if (types.includes('Window')) return el.closest('#viewport') ? { newWindow: true, x, y } : null;
  const blocked = id => movingIds.some(m => m === id || isAncestor(m, id));
  // Outline rows
  const row = el.closest('.orow');
  if (row) {
    const id = row.dataset.oid, f = find(id); if (!f || blocked(id)) return null;
    const r = row.getBoundingClientRect(), t = (y - r.top) / r.height;
    const inside = (t > .25 && t < .75) || f.node.type === 'Window';
    if (inside && types.every(tp => accepts(f.node, tp))) return { cid: id, index: f.node.children.length, ui: { row, cls: 'drop-in' } };
    if (f.node.type === 'Window') return null;
    const parent = f.parent || f.win;
    if (!types.every(tp => accepts(parent, tp))) return null;
    return { cid: parent.id, index: f.index + (t >= .5 ? 1 : 0), ui: { row, cls: t >= .5 ? 'drop-after' : 'drop-before' } };
  }
  if (!el.closest('#viewport')) return null;
  let cEl = el.closest('[data-container]');
  if (!cEl) { const wEl = el.closest('[data-win]'); if (wEl) cEl = $(`[data-container="${wEl.dataset.win}"]`, wEl); }
  if (!cEl) return { newWindow: true, x, y };
  let c = node(cEl.dataset.container) || null;
  // never drop into the dragged nodes themselves
  while (c && blocked(c.id)) { const f = find(c.id); c = f.parent || (f.node !== f.win ? f.win : null); }
  const resolved = resolveContainer(c, types);
  if (!resolved) return null;
  if (resolved.id !== cEl.dataset.container) {
    // walked up: insert after the ancestor that holds the pointer
    let anc = node(cEl.dataset.container), f = anc && find(anc.id);
    while (f && (f.parent || f.win) && (f.parent || f.win).id !== resolved.id) f = find((f.parent || f.win).id);
    const idx = f ? f.index + 1 : resolved.children.length;
    const cel2 = $(`[data-container="${resolved.id}"]`); cel2?.classList.add('drop-target');
    return { cid: resolved.id, index: idx };
  }
  // absolute window
  if (cEl.dataset.abs) {
    const wEl = cEl.closest('[data-win]'), r = wEl.getBoundingClientRect();
    return { cid: resolved.id, abs: true, x: snap((x - r.left) / view.zoom), y: snap((y - r.top) / view.zoom), ui: { abs: cEl } };
  }
  // flow: find insertion index among this container's direct item elements
  const items = $$('[data-id]', cEl).filter(k => k.closest('[data-container]') === cEl && !blocked(k.dataset.id) && node(k.dataset.id)?.type !== 'MenuBar');
  const list = resolved.children;
  let res = null;
  for (const k of items) {
    const r = k.getBoundingClientRect(), idx = list.findIndex(n => n.id === k.dataset.id);
    if (y < r.top) { res = { index: idx, inline: false, el: k, edge: 'top' }; break; }
    if (y <= r.bottom) {
      if (x < r.left + r.width / 2) { res = { index: idx, inline: 'before', el: k }; break; }
      res = { index: idx + 1, inline: 'after', el: k };
    }
  }
  if (!res) { const last = items.at(-1); res = { index: list.length, inline: false, el: last, edge: 'bottom' }; }
  if (cEl.dataset.mb !== undefined) res.inline = false; // menu bars are always horizontal
  return { cid: resolved.id, ...res, ui: { cEl } };
}
function showDropUI(t) {
  clearDropUI(); if (!t) return;
  if (t.ui?.row) { t.ui.row.classList.add(t.ui.cls); return; }
  if (t.newWindow) return;
  if (t.ui?.abs) { t.ui.abs.classList.add('drop-target'); return; }
  const vr = viewport.getBoundingClientRect();
  const cEl = t.ui?.cEl; if (!cEl) return;
  cEl.classList.add('drop-target');
  const cr = cEl.getBoundingClientRect();
  const s = dropLine.style; s.display = 'block';
  if (!t.el) { s.left = cr.left - vr.left + 'px'; s.top = cr.top - vr.top + 2 + 'px'; s.width = Math.max(30, cr.width) + 'px'; s.height = '2px'; return; }
  const r = t.el.getBoundingClientRect();
  if (t.inline) { s.left = (t.inline === 'before' ? r.left - 3 : r.right + 1) - vr.left + 'px'; s.top = r.top - vr.top + 'px'; s.width = '2px'; s.height = r.height + 'px'; }
  else { s.left = cr.left - vr.left + 'px'; s.width = cr.width + 'px'; s.height = '2px'; s.top = (t.edge === 'top' ? r.top - 2 : r.bottom + 1) - vr.top + 'px'; }
}
function performDrop(t) {
  const pl = drag.payload;
  if (t.newWindow) {
    const r = viewport.getBoundingClientRect();
    const wx = snap((t.x - r.left - view.panX) / view.zoom), wy = snap((t.y - r.top - view.panY) / view.zoom);
    if (pl.kind === 'new' && pl.type === 'Window') { addWindow({ x: wx, y: wy }); return; }
    const w = makeWindow({ title: 'Window ' + (P.windows.length + 1), x: wx, y: wy });
    P.windows.push(w);
    t = { cid: w.id, index: 0 };
  }
  let nodes;
  if (pl.kind === 'new') nodes = [createNode(pl.type, node(t.cid))];
  else if (pl.kind === 'component') { nodes = COMPONENTS[pl.name](); const used = usedVars(); nodes.forEach(x => ensureVars(x, used)); }
  else {
    const fs = pl.ids.map(find).filter(Boolean);
    if (fs.some(f => f.node.type === 'Window')) return;
    for (const f of fs) if (f.list === node(t.cid)?.children && f.index < t.index) t.index--;
    nodes = removeIds(pl.ids);
  }
  const c = node(t.cid); if (!c) return;
  if (pl.kind === 'new' && nodes[0].type === 'MenuBar' && c.children.some(k => k.type === 'MenuBar')) return toast('Window already has a menu bar', true);
  if (t.abs) { let first = null; nodes.forEach((n, i) => { if (!first) first = { x: n.props.x | 0, y: n.props.y | 0 }; n.props.x = t.x + ((n.props.x | 0) - first.x) * (pl.kind === 'move'); n.props.y = t.y + ((n.props.y | 0) - first.y) * (pl.kind === 'move') + (pl.kind === 'new' ? i * 24 : 0); n.props.sameLine = false; }); }
  else if (t.inline === 'after') { nodes[0].props.sameLine = true; nodes.slice(1).forEach(n => (n.props.sameLine = true)); }
  else if (t.inline === 'before') { const target = c.children[t.index]; nodes[0].props.sameLine = !!target?.props.sameLine; nodes.slice(1).forEach(n => (n.props.sameLine = true)); if (target) target.props.sameLine = true; }
  else if (t.inline === false) { nodes[0].props.sameLine = false; }
  insertNodes(nodes, t.cid, t.abs ? undefined : t.index);
  commit(pl.kind === 'new' ? 'Added ' + nodes[0].type : pl.kind === 'component' ? 'Added ' + pl.name : 'Moved'); select(nodes.map(n => n.id));
}
addEventListener('pointermove', e => {
  if (!drag) return;
  moveGhost(e);
  drag.target = hitTest(e.clientX, e.clientY);
  showDropUI(drag.target);
});
addEventListener('pointerup', e => {
  if (!drag) return;
  const t = drag.target; clearDropUI(); ghost.style.display = 'none'; document.body.style.cursor = '';
  if (t) performDrop(t);
  drag = null;
});

// Canvas pointer interactions
let spaceHeld = false, gesture = null;
viewport.addEventListener('pointerdown', e => {
  hideCtx(); closeMenus();
  const t = e.target;
  if (e.button === 0 && t.classList.contains('refimg') && view.refMove) { const r = P.reference; gesture = { kind: 'moveRef', x: e.clientX, y: e.clientY, ox: r.x, oy: r.y, el: t }; e.preventDefault(); return; }
  if (e.button === 1 || spaceHeld || (e.button === 0 && (t === viewport || t === stage || t.classList.contains('refimg')))) {
    if (e.button === 0 && (t === viewport || t === stage) && !spaceHeld && mode === 'design' && !e.shiftKey) { sel = []; rt.menu.clear(); select([]); }
    gesture = { kind: 'pan', x: e.clientX, y: e.clientY, px: view.panX, py: view.panY }; viewport.classList.add('panning'); e.preventDefault(); return;
  }
  if (e.button !== 0) return;
  const winEl = t.closest('[data-win]'); if (!winEl) return;
  const w = node(winEl.dataset.win); rt.activeWin = w.id;
  // window chrome: collapse / close
  const wact = t.closest('[data-wact]')?.dataset.wact;
  if (wact) { if (wact === 'collapse') rt.collapsed[w.id] = !rt.collapsed[w.id]; if (wact === 'close' && mode === 'preview') rt.closed[w.id] = true; renderStage(); return; }
  if (t.closest('.ig-grip')) { gesture = { kind: 'resizeWin', w, x: e.clientX, y: e.clientY, ow: w.props.w, oh: w.props.h, el: winEl }; e.preventDefault(); return; }
  if (mode === 'preview') return previewDown(e, w, winEl);
  // Design mode
  if (t.classList.contains('rsz')) {
    const n = node(t.parentElement.dataset.id), r = t.parentElement.getBoundingClientRect();
    gesture = { kind: 'resizeNode', n, x: e.clientX, y: e.clientY, ow: r.width / view.zoom, oh: r.height / view.zoom }; e.preventDefault(); return;
  }
  const menuTop = t.closest('[data-menu]');
  if (menuTop && menuTop.dataset.menu) { const id = menuTop.dataset.menu; if (rt.menu.has(id)) { rt.menu.delete(id); } else { const f = find(id); if (f.parent?.type === 'MenuBar') rt.menu.clear(); rt.menu.add(id); } }
  else if (!t.closest('.ig-dropdown')) rt.menu.clear();
  const tab = t.closest('[data-tab]'); if (tab) rt.tab[find(tab.dataset.tab).parent.id] = tab.dataset.tab;
  const chip = t.closest('[data-pagechip]');
  if (chip) { const pg = node(chip.dataset.pagechip); rt.page[pg.id] = +chip.dataset.i; select([pg.children[+chip.dataset.i].id]); return; }
  const lnk = t.closest('[data-act="link"]');
  if (lnk) { const ln = node(lnk.closest('[data-id]').dataset.id), [pid, pi] = String(ln.props.link).split(':'); if (node(pid)) rt.page[pid] = +pi | 0; }
  if (t.classList.contains('ig-arrow')) { const id = t.closest('[data-id]').dataset.id; rt.open[id] = !ctx.open(node(id)); }
  const nEl = t.closest('[data-id]');
  const titleEl = t.closest('.ig-title');
  const fa = t.closest('.fa');
  if (fa) {
    const holder = titleEl || nEl, target = titleEl ? w : nEl && node(nEl.dataset.id);
    if (target && sel.includes(target.id)) {
      const spans = [...holder.querySelectorAll('.fa')].filter(x => titleEl || x.closest('[data-id]') === holder), nth = spans.indexOf(fa);
      const key = target.type === 'Icon' ? 'icon' : ['title', 'label', 'text'].find(k => /\{icon:/.test(target.props[k] || ''));
      if (key) { e.preventDefault(); iconPicker(name => { target.props[key] = key === 'icon' ? name : replaceNthIcon(target.props[key], Math.max(0, nth), name); commit('Icon changed'); renderAll(); }); return; }
    }
  }
  if (nEl && !titleEl) {
    const id = nEl.dataset.id, f = find(id);
    if (!sel.includes(id) || e.shiftKey || e.ctrlKey) select([id], e.shiftKey || e.ctrlKey); else { renderStage(); renderOutline(); }
    const abs = f.win.props.layout === 'absolute' && f.parent === f.win;
    gesture = { kind: abs ? 'absMove' : 'nodeDrag', id, x: e.clientX, y: e.clientY, started: false,
      starts: abs ? sel.map(s => { const g = find(s); return g && g.win.props.layout === 'absolute' && g.parent === g.win ? { n: g.node, x: g.node.props.x | 0, y: g.node.props.y | 0 } : null; }).filter(Boolean) : null };
    return;
  }
  // window title or body: select and move the window
  if (!sel.includes(w.id) || e.shiftKey) select([w.id], e.shiftKey); else renderStage();
  gesture = { kind: 'moveWin', x: e.clientX, y: e.clientY, starts: sel.map(id => node(id)).filter(n => n?.type === 'Window').map(n => ({ n, x: n.props.x, y: n.props.y })), started: false };
});
addEventListener('pointermove', e => {
  if (!gesture) return;
  const dx = (e.clientX - gesture.x) / view.zoom, dy = (e.clientY - gesture.y) / view.zoom;
  switch (gesture.kind) {
    case 'pan': view.panX = gesture.px + e.clientX - gesture.x; view.panY = gesture.py + e.clientY - gesture.y; applyView(); break;
    case 'moveRef': P.reference.x = Math.round(gesture.ox + dx); P.reference.y = Math.round(gesture.oy + dy); gesture.el.style.left = P.reference.x + 'px'; gesture.el.style.top = P.reference.y + 'px'; break;
    case 'moveWin':
      if (!gesture.started && Math.hypot(dx, dy) < 3) return; gesture.started = true;
      for (const s of gesture.starts) { s.n.props.x = snap(s.x + dx); s.n.props.y = snap(s.y + dy); const el = $(`[data-win="${s.n.id}"]`); if (el) { el.style.left = s.n.props.x + 'px'; el.style.top = s.n.props.y + 'px'; } }
      break;
    case 'resizeWin': {
      const p = gesture.w.props; p.w = Math.max(P.style.vars.WindowMinSize[0], snap(gesture.ow + dx)); p.h = Math.max(P.style.vars.WindowMinSize[1], snap(gesture.oh + dy));
      gesture.el.style.width = p.w + 'px'; gesture.el.style.height = p.h + 'px'; break;
    }
    case 'absMove':
      if (!gesture.started && Math.hypot(dx, dy) < 3) return; gesture.started = true;
      for (const s of gesture.starts) { s.n.props.x = snap(s.x + dx); s.n.props.y = snap(s.y + dy); const el = $(`[data-id="${s.n.id}"]`); if (el) { el.style.left = s.n.props.x + 'px'; el.style.top = s.n.props.y + 'px'; } }
      break;
    case 'nodeDrag':
      if (Math.hypot(dx, dy) < 5) return;
      { const ids = sel.filter(id => find(id) && node(id).type !== 'Window'); const g = gesture; gesture = null; beginDrag({ kind: 'move', ids: ids.length ? ids : [g.id] }, e, `Move ${ids.length > 1 ? ids.length + ' items' : node(g.id).type}`); }
      break;
    case 'resizeNode': {
      const n = gesture.n, p = n.props, nw = Math.max(8, snap(gesture.ow + dx)), nh = Math.max(8, snap(gesture.oh + dy));
      if ('size' in p) { p.size = [nw, ['Button', 'Image', 'Dummy', 'Shader', 'Child', 'InputTextMultiline'].includes(n.type) ? nh : p.size[1]]; }
      else if (n.type === 'PlotLines' || n.type === 'PlotHistogram') { p.width = nw; p.height = nh; }
      else p.width = nw;
      renderStage(); break;
    }
    case 'slide': case 'dragval': previewMove(e); break;
  }
});
addEventListener('pointerup', () => {
  if (!gesture) return;
  const g = gesture; gesture = null; viewport.classList.remove('panning');
  if (g.kind === 'pan') saveView();
  if (g.kind === 'moveRef') commit('Moved reference image');
  if ((g.kind === 'moveWin' || g.kind === 'absMove') && g.started) { commit('Moved'); renderInspector(); }
  if (g.kind === 'resizeWin' || g.kind === 'resizeNode') { commit('Resized'); renderStage(); renderInspector(); }
});
viewport.addEventListener('wheel', e => {
  e.preventDefault();
  const r = viewport.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoomAt(view.zoom * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
  else { view.panX -= e.shiftKey ? e.deltaY : e.deltaX; view.panY -= e.shiftKey ? 0 : e.deltaY; applyView(); clearTimeout(saveView.t); saveView.t = setTimeout(saveView, 300); }
}, { passive: false });
// Double-click via the mouse click count: the first click re-renders the canvas, so a native dblclick would land on a replaced element.
viewport.addEventListener('mousedown', e => {
  if (mode !== 'design' || e.button !== 0 || e.detail !== 2) return;
  const hit = document.elementFromPoint(e.clientX, e.clientY) || e.target; // pointerdown may have re-rendered e.target away
  if (hit.closest('.ig-grip, .rsz, [data-pagechip]')) return;
  const title = hit.closest('.ig-title'); if (title) return void setTimeout(() => focusText(title.closest('[data-win]').dataset.win));
  const nEl = hit.closest('[data-id]'); if (!nEl) return;
  const n = node(nEl.dataset.id); if (!n) return;
  setTimeout(() => focusText(n.id));
});
function focusText(id) {
  if (!sel.includes(id)) select([id]);
  showTab('right', 'inspector');
  const inp = $('#inspector input[data-p="title"], #inspector input[data-p="label"], #inspector input[data-p="text"]');
  if (inp) { inp.focus(); inp.select(); }
}

// Preview interactions
function setVal(n, v) { const d = DEFS[n.type].value; if (!d || !n.props.var) return; rtv[n.props.var] = v; }
function previewDown(e, w, winEl) {
  const t = e.target, nEl = t.closest('[data-id]');
  const menuEl = t.closest('[data-menu]');
  if (menuEl?.dataset.menu) { const id = menuEl.dataset.menu; const f = find(id); if (rt.menu.has(id)) rt.menu.delete(id); else { if (f.parent?.type === 'MenuBar') rt.menu.clear(); rt.menu.add(id); } renderStage(); return; }
  if (!nEl) { if (rt.menu.size) { rt.menu.clear(); renderStage(); } if (t.closest('.ig-title') || t.closest('.ig-body')) gesture = { kind: 'moveWin', x: e.clientX, y: e.clientY, starts: [{ n: w, x: w.props.x, y: w.props.y }], started: false }; return; }
  const n = node(nEl.dataset.id); if (!n || n.props.disabled) return;
  const act = t.closest('[data-act]')?.dataset.act, cur = ctx.val(n);
  if (n.type === 'MenuItem') { if (n.props.checkable) setVal(n, !cur); rt.menu.clear(); renderStage(); return; }
  if (rt.menu.size && !t.closest('.ig-dropdown')) rt.menu.clear();
  switch (act) {
    case 'toggle': setVal(n, !cur); break;
    case 'radio': setVal(n, n.props.option); break;
    case 'fold': rt.open[n.id] = !ctx.open(n); break;
    case 'tab': rt.tab[n.id] = t.closest('[data-tab]').dataset.tab; break;
    case 'link': { const [pid, pi] = String(n.props.link).split(':'), pg = node(pid); if (pg?.props.var) rtv[pg.props.var] = +pi | 0; break; }
    case 'pick': setVal(n, +t.closest('[data-i]').dataset.i); break;
    case 'inc': case 'dec': { const st = n.props.step || 1; setVal(n, +(cur + (act === 'inc' ? st : -st)).toFixed(6)); break; }
    case 'combo': return openCombo(n, t.closest('[data-act]'));
    case 'slide': gesture = { kind: 'slide', n, el: t.closest('[data-act]') }; previewMove(e); return;
    case 'drag': gesture = { kind: 'dragval', n, x0: e.clientX, v0: cur }; return;
    case 'text': case 'num': return; // native inputs
    case 'press': return;
    default: return;
  }
  renderStage();
}
function previewMove(e) {
  const g = gesture, n = g.n, p = n.props;
  if (g.kind === 'slide') {
    const el = $(`[data-id="${n.id}"] [data-act="slide"]`) || g.el; // re-query: renders replace the element mid-drag
    const r = el.getBoundingClientRect(); let t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    let v = n.type === 'SliderAngle' ? (p.min + (p.max - p.min) * t) * Math.PI / 180 : p.min + (p.max - p.min) * t;
    if (n.type === 'SliderInt') v = Math.round(v);
    setVal(n, v);
  } else {
    let v = g.v0 + (e.clientX - g.x0) * (p.speed || 1);
    if (p.min || p.max) v = Math.max(p.min, Math.min(p.max, v));
    setVal(n, n.type === 'DragInt' ? Math.round(v) : v);
  }
  renderStage();
}
function openCombo(n, el) {
  const r = el.getBoundingClientRect(), items = lines(n.props.items), cur = ctx.val(n);
  const pop = document.createElement('div'); pop.className = 'ig-popup';
  Object.assign(pop.style, { position: 'fixed', left: r.left + 'px', top: r.bottom + 'px', minWidth: r.width + 'px', fontSize: view.fontSize * view.zoom + 'px' });
  pop.innerHTML = items.map((it, i) => `<div data-i="${i}" class="${i === cur ? 'on' : ''}">${esc(it)}</div>`).join('');
  document.body.append(pop);
  const close = ev => { if (ev && pop.contains(ev.target)) { setVal(n, +ev.target.dataset.i); renderStage(); } pop.remove(); removeEventListener('pointerdown', close, true); };
  setTimeout(() => addEventListener('pointerdown', close, true));
}
stage.addEventListener('input', e => {
  if (mode !== 'preview') return;
  const nEl = e.target.closest('[data-id]'); if (!nEl) return; const n = node(nEl.dataset.id);
  if (e.target.dataset.act === 'text') setVal(n, e.target.value);
  if (e.target.dataset.act === 'num') { const v = parseFloat(e.target.value); if (!isNaN(v)) setVal(n, n.type === 'InputInt' ? Math.round(v) : v); }
});
// tooltips (both modes)
const tip = document.createElement('div'); tip.className = 'ig-tooltip'; tip.style.display = 'none'; document.body.append(tip);
stage.addEventListener('pointerover', e => {
  const el = e.target.closest('[data-tip]');
  if (!el || mode !== 'preview') { tip.style.display = 'none'; return; }
  tip.textContent = el.dataset.tip; tip.style.display = 'block';
  for (const k of ['--c-PopupBg', '--c-Border', '--c-Text', '--ig-font']) tip.style.setProperty(k, stage.style.getPropertyValue(k));
});
stage.addEventListener('pointermove', e => { if (tip.style.display === 'block') { tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 16 + 'px'; } });
stage.addEventListener('pointerleave', () => (tip.style.display = 'none'));

// Context menu
const ctxEl = $('#ctxmenu');
function hideCtx() { ctxEl.classList.remove('on'); }
function showMenu(el, items, x, y) {
  el.innerHTML = items.map(it => it === '-' ? '<div class="msep"></div>'
    : it.sub ? `<div class="mi sub">${esc(it.label)}<div class="popup">${it.sub.map(s => `<div class="mi" data-k="${esc(s.k)}">${esc(s.label)}</div>`).join('')}</div></div>`
      : `<div class="mi${it.dis ? ' dis' : ''}" data-k="${esc(it.k)}">${esc(it.label)}${it.sc ? `<span class="sc">${it.sc}</span>` : ''}</div>`).join('');
  el.classList.add('on');
  const r = el.getBoundingClientRect();
  el.style.left = Math.min(x, innerWidth - r.width - 8) + 'px'; el.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
}
viewport.addEventListener('contextmenu', e => {
  e.preventDefault();
  const nEl = e.target.closest('[data-id]'), wEl = e.target.closest('[data-win]');
  const id = nEl?.dataset.id || wEl?.dataset.win;
  if (id && !sel.includes(id)) select([id]);
  const items = id ? [
    { k: 'copy', label: 'Copy', sc: 'Ctrl+C' }, { k: 'cut', label: 'Cut', sc: 'Ctrl+X' }, { k: 'paste', label: 'Paste', sc: 'Ctrl+V', dis: !clipboard },
    { k: 'duplicate', label: 'Duplicate', sc: 'Ctrl+D' }, '-',
    { k: 'moveUp', label: 'Move up' }, { k: 'moveDown', label: 'Move down' }, { k: 'group', label: 'Wrap in Group' }, { k: 'toggleSame', label: 'Toggle SameLine' }, '-',
    { label: 'Insert', sub: ['Button', 'Text', 'Checkbox', 'SliderFloat', 'InputText', 'Combo', 'Separator', 'Child', 'CollapsingHeader', 'TabBar', 'Table'].map(t => ({ k: 'add:' + t, label: t })) },
    { k: 'snippet', label: 'Copy code for this' }, { k: 'aiEdit', label: 'Ask AI about this…' }, '-', { k: 'delete', label: 'Delete', sc: 'Del' },
  ] : [{ k: 'addWindow', label: 'New window here' }, { k: 'paste', label: 'Paste', dis: !clipboard }, { label: 'Insert preset', sub: Object.keys(TEMPLATES).map(t => ({ k: 'tpl:' + t, label: t })) }, '-', { k: 'fit', label: 'Fit view' }, { k: 'zoomReset', label: 'Reset zoom' }];
  ctxEl.dataset.x = e.clientX; ctxEl.dataset.y = e.clientY;
  showMenu(ctxEl, items, e.clientX, e.clientY);
});
ctxEl.addEventListener('click', e => {
  const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
  hideCtx();
  if (k.startsWith('add:')) return addWidget(k.slice(4));
  if (k.startsWith('tpl:')) return insertTemplate(k.slice(4));
  if (k === 'addWindow') {
    const r = viewport.getBoundingClientRect();
    return addWindow({ x: snap((+ctxEl.dataset.x - r.left - view.panX) / view.zoom), y: snap((+ctxEl.dataset.y - r.top - view.panY) / view.zoom) });
  }
  if (k === 'toggleSame') { for (const id of sel) { const n = node(id); if (n && n.type !== 'Window') n.props.sameLine = !n.props.sameLine; } commit(); renderAll(); return; }
  run(k);
});

// App menu bar
const MENUS = {
  File: [{ k: 'new', label: 'New project' }, { k: 'open', label: 'Open…', sc: 'Ctrl+O' }, { k: 'save', label: 'Save', sc: 'Ctrl+S' }, { k: 'saveAs', label: 'Save as…' }, '-',
    { k: 'importJson', label: 'Import project JSON…' }, { k: 'exportJson', label: 'Export project JSON' }, '-',
    { k: 'export', label: 'Export code…', sc: 'Ctrl+E' }, { k: 'downloadZip', label: 'Export ZIP bundle' }, { k: 'exportPng', label: 'Export PNG screenshot' }],
  Edit: [{ k: 'undo', label: 'Undo', sc: 'Ctrl+Z' }, { k: 'redo', label: 'Redo', sc: 'Ctrl+Y' }, '-', { k: 'cut', label: 'Cut', sc: 'Ctrl+X' }, { k: 'copy', label: 'Copy', sc: 'Ctrl+C' },
    { k: 'paste', label: 'Paste', sc: 'Ctrl+V' }, { k: 'duplicate', label: 'Duplicate', sc: 'Ctrl+D' }, { k: 'delete', label: 'Delete', sc: 'Del' }, '-', { k: 'selectAll', label: 'Select all in window', sc: 'Ctrl+A' }, { k: 'group', label: 'Wrap in Group', sc: 'Ctrl+G' }],
  Insert: () => [{ k: 'addWindow', label: 'Window', sc: 'Ctrl+Shift+N' }, '-', ...CATEGORIES.map(c => ({ label: c, sub: Object.entries(DEFS).filter(([, d]) => d.cat === c).map(([t]) => ({ k: 'add:' + t, label: t })) })), '-',
    { label: 'Preset', sub: Object.keys(TEMPLATES).map(t => ({ k: 'tpl:' + t, label: t })) }],
  View: [{ k: 'preview', label: 'Toggle preview mode', sc: 'Ctrl+P' }, '-', { k: 'zoomIn', label: 'Zoom in', sc: 'Ctrl+=' }, { k: 'zoomOut', label: 'Zoom out', sc: 'Ctrl+-' }, { k: 'zoomReset', label: 'Actual size', sc: 'Ctrl+0' }, { k: 'fit', label: 'Fit windows', sc: 'Ctrl+1' }, '-', { k: 'refLoad', label: 'Reference image (trace a screenshot)…' },
    { k: 'toggleGrid', label: 'Toggle grid' }, { k: 'toggleSnap', label: 'Toggle snapping' }],
  Theme: () => Object.keys(THEMES).map(t => ({ k: 'theme:' + t, label: (t === P.theme ? '✔ ' : '   ') + t })),
  AI: [{ k: 'aiOpen', label: 'Open AI assistant' }, { k: 'aiSettings', label: 'API keys & endpoints…' }],
  Help: [{ k: 'welcome', label: 'Getting started' }, { k: 'shortcuts', label: 'Keyboard shortcuts' }, { k: 'about', label: 'About' }],
};
const menubar = $('#menubar'), menuPop = document.createElement('div');
menuPop.className = 'popup'; document.body.append(menuPop);
menubar.innerHTML = Object.keys(MENUS).map(m => `<div class="mb" data-m="${m}">${m}</div>`).join('');
function openMenu(m, el) {
  $$('.mb', menubar).forEach(x => x.classList.toggle('open', x === el));
  const items = typeof MENUS[m] === 'function' ? MENUS[m]() : MENUS[m];
  const r = el.getBoundingClientRect(); showMenu(menuPop, items, r.left, r.bottom + 2); menuPop.dataset.m = m;
}
function closeMenus() { menuPop.classList.remove('on'); $$('.mb', menubar).forEach(x => x.classList.remove('open')); }
menubar.addEventListener('pointerdown', e => { const el = e.target.closest('.mb'); if (!el) return; e.stopPropagation(); if (el.classList.contains('open')) closeMenus(); else openMenu(el.dataset.m, el); });
menubar.addEventListener('pointerover', e => { const el = e.target.closest('.mb'); if (el && menuPop.classList.contains('on') && !el.classList.contains('open')) openMenu(el.dataset.m, el); });
menuPop.addEventListener('click', e => {
  const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; closeMenus();
  if (k.startsWith('add:')) return addWidget(k.slice(4));
  if (k.startsWith('tpl:')) return insertTemplate(k.slice(4));
  if (k.startsWith('theme:')) return applyThemeByName(k.slice(6));
  run(k);
});
addEventListener('pointerdown', e => { if (!e.target.closest('.popup') && !e.target.closest('#menubar')) { closeMenus(); hideCtx(); } });

// Command dispatcher
async function run(k) {
  switch (k) {
    case 'undo': return undo(); case 'redo': return redo();
    case 'copy': return copySel(); case 'cut': return copySel(true); case 'paste': return paste();
    case 'duplicate': return duplicateSel(); case 'delete': return deleteSel(); case 'group': return groupSel();
    case 'moveUp': return moveSel(-1); case 'moveDown': return moveSel(1);
    case 'addWindow': return addWindow();
    case 'selectAll': { const f = sel[0] && find(sel[0]); const w = f ? f.win : P.windows[0]; if (w) select(w.children.map(c => c.id)); return; }
    case 'zoomIn': return zoomAt(view.zoom * 1.2); case 'zoomOut': return zoomAt(view.zoom / 1.2); case 'zoomReset': return zoomAt(1); case 'fit': return fitView();
    case 'toggleGrid': $('#optGrid').checked = view.grid = !view.grid; applyView(); return saveView();
    case 'toggleSnap': $('#optSnap').checked = view.snap = !view.snap; return saveView();
    case 'preview': return setMode(mode === 'design' ? 'preview' : 'design');
    case 'snippet': {
      const n = node(sel[0]); if (!n) return;
      const code = n.type === 'Window' ? (o => o.files[o.main])(generate({ ...P, windows: [n] }, codeOpts())) : snippet(n, { ...codeOpts(), project: P });
      await navigator.clipboard?.writeText(code).catch(() => {}); return toast('Code copied');
    }
    case 'copyCode': { const out = await generateFull(); await navigator.clipboard?.writeText(out.files[codeFile] || out.files[out.main]).catch(() => {}); return toast('Copied ' + (codeFile || out.main)); }
    case 'downloadFile': { const out = await generateFull(); const f = out.files[codeFile] ? codeFile : out.main; return download(f, out.files[f]); }
    case 'downloadZip': return downloadZip();
    case 'export': return openExport();
    case 'exportJson': return download((P.name || 'project') + '.imgui.json', JSON.stringify(await projectWithInlineImages(), null, 1), 'application/json');
    case 'importJson': return importJson();
    case 'exportPng': return exportPng();
    case 'new': if (confirm('Start a new project? Unsaved changes stay in undo history only.')) { P = newProject(); sel = []; commit('New project'); renderAll(); } return;
    case 'save': return saveProject(P.name);
    case 'saveAs': { const n = prompt('Save project as:', P.name); if (n) { P.name = n; saveProject(n); renderAll(); } return; }
    case 'open': return openProjects();
    case 'applyTheme': return applyThemeByName($('#themeSel').value);
    case 'resetStyle': P.style = defaultStyle(); P.theme = 'Dear ImGui Dark'; renderStage(); renderStyleEditor(); return commit('Style reset');
    case 'exportStyle': { const out = generate({ ...P, windows: [] }, { ...codeOpts(), includeStyle: true, backend: 'none' }); const f = out.files[out.main]; await navigator.clipboard?.writeText(f).catch(() => {}); return toast('Style code copied'); }
    case 'shortcuts': return showShortcuts();
    case 'welcome': return showWelcome();
    case 'about': return modal('About', `<p><b>ImGui Designer ${APP_VERSION}</b>: a local, browser-based visual editor for Dear ImGui.</p><p>Exports C++, Python (imgui-bundle / pyimgui), C# (ImGui.NET) and Rust (imgui-rs) for Dear ImGui 1.88 – 1.93.</p><p class="hint">Icons: Font Awesome Free 6 (SIL OFL 1.1). Image loading: stb_image (public domain).</p><p class="hint">Shaders: React Bits backgrounds ported to DX11 HLSL (CC BY-NC 4.0). Previews are auto-translated to WebGL2.</p>`);
    case 'aiOpen': return showTab('right', 'ai');
    case 'aiEdit': { const n = node(sel[0]); showTab('right', 'ai'); const i = $('#aiInput'); i.value = n ? `Regarding the selected ${n.type} (id ${n.id}): ` : ''; i.focus(); return; }
    case 'aiSettings': return ai.openSettings();
    case 'uploadAsset': return pickImages().then(ids => ids.length && toast(`Added ${ids.length} image(s)`));
    case 'customCode': return openCustomCode();
    case 'refLoad': { const ids = await pickImages(false); if (ids[0]) setReference(ids[0]); return; }
    case 'uiSimple': case 'uiAdvanced': return setUiMode(k === 'uiSimple' ? 'simple' : 'advanced');
  }
}

// Projects / import / export
async function saveProject(name) {
  try {
    const r = await fetch('/api/projects/' + encodeURIComponent(name || 'untitled'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(P) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error); P.name = j.name; $('#projName').textContent = j.name; toast('Saved “' + j.name + '”'); commit();
  } catch (e) { toast('Save failed: ' + e.message, true); }
}
async function openProjects() {
  let list = [];
  try { list = await (await fetch('/api/projects')).json(); } catch { /* server offline */ }
  modal('Open project', `<div class="plist">${list.map(p => `<div class="pr"><span>${esc(p.name)} <small class="hint">${new Date(p.mtime * 1000).toLocaleString()}</small></span><button data-open="${esc(p.name)}" class="primary">Open</button><button data-del="${esc(p.name)}" class="danger">Delete</button></div>`).join('') || '<div class="empty">No saved projects yet. Use File › Save.</div>'}</div>`);
  $('#modalBody').onclick = async e => {
    const o = e.target.dataset.open, d = e.target.dataset.del;
    if (o) { try { const r = await fetch('/api/projects/' + encodeURIComponent(o)); P = normalizeProject(await r.json()); P.name = o; sel = []; closeModal(); commit('Opened ' + o); renderAll(); fitView(); migrateAssets(); } catch (er) { toast('Open failed: ' + er.message, true); } }
    if (d && confirm(`Delete “${d}”? This cannot be undone.`)) { await fetch('/api/projects/' + encodeURIComponent(d), { method: 'DELETE' }); openProjects(); }
  };
}
function importJson() {
  const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  inp.onchange = async () => {
    try { const j = JSON.parse(await inp.files[0].text()); if (!Array.isArray(j.windows)) throw new Error('not an ImGui Designer project'); P = normalizeProject(j); sel = []; commit('Imported'); renderAll(); fitView(); migrateAssets(); }
    catch (e) { toast('Import failed: ' + e.message, true); }
  };
  inp.click();
}
async function exportPng() {
  try {
    if (!window.htmlToImage) await new Promise((res, rej) => { const s = Object.assign(document.createElement('script'), { src: 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js', onload: res, onerror: () => rej(new Error('could not load html-to-image (offline?)')) }); document.head.append(s); });
    const wid = sel[0] && find(sel[0])?.win.id;
    const target = wid ? $(`[data-win="${wid}"]`) : stage;
    const prevSel = sel; sel = []; renderStage();
    const el = wid ? $(`[data-win="${wid}"]`) : stage;
    const opts = wid ? { pixelRatio: 2 } : { pixelRatio: 1, width: Math.max(...P.windows.map(w => w.props.x + w.props.w)) + 40, height: Math.max(...P.windows.map(w => w.props.y + w.props.h)) + 40, style: { transform: 'none' } };
    const url = await window.htmlToImage.toPng(el, opts);
    sel = prevSel; renderStage(); void target;
    const a = Object.assign(document.createElement('a'), { href: url, download: (P.name || 'ui') + '.png' }); a.click();
  } catch (e) { toast('PNG export failed: ' + e.message, true); }
}
function openExport() {
  modal('Export', `<div id="exportBody"></div>`);
  const body = $('#exportBody'); body.append($('#codePanel'));
  showTab('right', 'code'); renderCode();
  $('#modal').addEventListener('close-modal', () => $('#tab-code').append($('#codePanel')), { once: true });
}
function modal(title, html) { $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html; $('#modalBody').onclick = null; $('#modalBody').oninput = null; $('#modal').classList.add('on'); }
function closeModal() { $('#modal').classList.remove('on'); $('#modal').dispatchEvent(new Event('close-modal')); }
$('#modalClose').onclick = closeModal;
$('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
function showShortcuts() {
  const rows = [['Ctrl+Z / Ctrl+Y', 'Undo / Redo'], ['Ctrl+C / X / V', 'Copy / Cut / Paste'], ['Ctrl+D', 'Duplicate'], ['Del / Backspace', 'Delete'], ['Ctrl+G', 'Wrap selection in Group'],
    ['Arrows (Shift = grid)', 'Nudge windows / absolute widgets'], ['Ctrl+S / Ctrl+O', 'Save / Open'], ['Ctrl+E', 'Export'], ['Ctrl+P', 'Toggle preview'], ['Ctrl+Wheel', 'Zoom'],
    ['Wheel / Shift+Wheel', 'Pan'], ['Space+Drag / Middle drag', 'Pan'], ['Ctrl+0 / Ctrl+1', 'Actual size / Fit'], ['Shift/Ctrl+Click', 'Multi-select'], ['Double-click / F2', 'Edit text (containers: expand/collapse)'], ['Click an icon (selected item)', 'Swap the icon'],
    ['Alt+↑ / Alt+↓', 'Reorder selected'], ['Esc', 'Deselect / close'], ['Ctrl+Shift+N', 'New window']];
  modal('Keyboard shortcuts', `<div class="form">${rows.map(([k, v]) => `<div><kbd>${k}</kbd></div><div>${v}</div>`).join('')}</div>`);
}

// Keyboard
addEventListener('keydown', e => {
  const inField = e.target.closest('input, textarea, select, [contenteditable="true"]');
  if (e.key === ' ' && !inField) { spaceHeld = true; if (e.target === document.body) e.preventDefault(); }
  if (e.key === 'Escape') { closeMenus(); hideCtx(); if ($('#modal').classList.contains('on')) return closeModal(); if (!inField) { rt.menu.clear(); select([]); } return; }
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 's') { e.preventDefault(); return run('save'); }
  if (mod && k === 'o') { e.preventDefault(); return run('open'); }
  if (mod && k === 'e') { e.preventDefault(); return run('export'); }
  if (mod && k === 'p') { e.preventDefault(); return run('preview'); }
  if (inField) return;
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); return undo(); }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); return redo(); }
  if (mod && k === 'c') return copySel();
  if (mod && k === 'x') return copySel(true);
  if (mod && k === 'v') { e.preventDefault(); return paste(); }
  if (mod && k === 'd') { e.preventDefault(); return duplicateSel(); }
  if (mod && k === 'g') { e.preventDefault(); return groupSel(); }
  if (mod && k === 'a') { e.preventDefault(); return run('selectAll'); }
  if (mod && e.shiftKey && k === 'n') { e.preventDefault(); return addWindow(); }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); return run('zoomIn'); }
  if (mod && k === '-') { e.preventDefault(); return run('zoomOut'); }
  if (mod && k === '0') { e.preventDefault(); return run('zoomReset'); }
  if (mod && k === '1') { e.preventDefault(); return run('fit'); }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return deleteSel(); }
  if (e.key === 'F2' && sel[0]) { e.preventDefault(); return focusText(sel[0]); }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); return moveSel(e.key === 'ArrowUp' ? -1 : 1); }
  const step = e.shiftKey ? view.gridSize : 1;
  const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (arrows[e.key] && sel.length) { e.preventDefault(); nudge(...arrows[e.key]); }
});
addEventListener('keyup', e => { if (e.key === ' ') spaceHeld = false; });

// Panels / tabs / splitters
function showTab(side, tab) {
  flushCommit();
  $$(`[data-tabs="${side}"] button`).forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $$(`#${side} > .tabpane`).forEach(p => p.classList.toggle('on', p.id === 'tab-' + tab));
  if (tab === 'style') renderStyleEditor();
  if (tab === 'code') renderCode();
  if (tab === 'outline') renderOutline();
}
$$('.tabs').forEach(t => t.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) showTab(t.dataset.tabs, b.dataset.tab); }));
$$('.splitter').forEach(sp => sp.addEventListener('pointerdown', e => {
  const side = sp.dataset.split, x0 = e.clientX, w0 = side === 'left' ? view.lw : view.rw;
  const mv = ev => { const d = ev.clientX - x0; const w = Math.max(180, Math.min(700, side === 'left' ? w0 + d : w0 - d)); view[side === 'left' ? 'lw' : 'rw'] = w; applyPanels(); };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); saveView(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}));
function applyPanels() { $('#main').style.setProperty('--lw', view.lw + 'px'); $('#main').style.setProperty('--rw', view.rw + 'px'); }

// Wire up static UI
document.addEventListener('click', e => {
  const c = e.target.closest('[data-cmd]'); if (c && !c.closest('.popup')) run(c.dataset.cmd);
  const a = e.target.closest('[data-align]'); if (a) align(a.dataset.align);
  const fb = e.target.closest('[data-file]'); if (fb) { codeFile = fb.dataset.file; renderCode(); }
});
$$('#modeSeg button').forEach(b => (b.onclick = () => setMode(b.dataset.mode)));
$('#optGrid').onchange = e => { view.grid = e.target.checked; applyView(); saveView(); };
$('#optSnap').onchange = e => { view.snap = e.target.checked; saveView(); };
$('#optGridSize').onchange = e => { view.gridSize = +e.target.value; applyView(); saveView(); };
$('#themeQuick').innerHTML = Object.keys(THEMES).map(t => `<option>${esc(t)}</option>`).join('');
$('#themeQuick').onchange = e => applyThemeByName(e.target.value);
$('#projName').addEventListener('blur', e => { const v = e.target.textContent.trim() || 'Untitled'; if (v !== P.name) { P.name = v; commit('Renamed'); } });
$('#projName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
$('#paletteSearch').oninput = renderPalette;
$('#inspector').addEventListener('input', onInspectorInput);
$('#inspector').addEventListener('change', onInspectorInput);
$('#styleEditor').addEventListener('input', onStyleInput);
$('#styleEditor').addEventListener('change', e => { if (e.target.id === 'themeSel') return; onStyleInput(e); });
$('#codePanel').addEventListener('change', onCodeSetting);
$('#codePanel').addEventListener('input', e => { if (e.target.dataset.cs === 'fnName') onCodeSetting(e); });
// palette drag / double-click
$('#palette').addEventListener('pointerdown', e => {
  const it = e.target.closest('.pitem'); if (!it || e.button !== 0) return;
  const x0 = e.clientX, y0 = e.clientY, type = it.dataset.type, comp = it.dataset.comp;
  const mv = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { cleanup(); beginDrag(comp ? { kind: 'component', name: comp } : { kind: 'new', type }, ev, comp || type); } };
  const cleanup = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', cleanup); };
  addEventListener('pointermove', mv); addEventListener('pointerup', cleanup);
});
$('#palette').addEventListener('dblclick', e => { const it = e.target.closest('.pitem'); if (it) it.dataset.comp ? addComponent(it.dataset.comp) : addWidget(it.dataset.type); });
$('#templates').addEventListener('click', e => {
  const t = e.target.closest('[data-tpl]'); if (t) insertTemplate(t.dataset.tpl);
  const th = e.target.closest('[data-theme]'); if (th) applyThemeByName(th.dataset.theme);
});
// outline
$('#outline').addEventListener('pointerdown', e => {
  const eye = e.target.closest('[data-eye]');
  if (eye) { const n = node(eye.dataset.eye); n.props.hidden = !n.props.hidden; commit(); renderAll(); return; }
  const tw = e.target.closest('[data-otw]');
  if (tw && tw.textContent) { const k = 'o' + tw.dataset.otw; rt.open[k] = rt.open[k] === false; renderOutline(); return; }
  const row = e.target.closest('.orow'); if (!row) return;
  const id = row.dataset.oid; select([id], e.shiftKey || e.ctrlKey);
  const n = node(id); if (!n || n.type === 'Window') return;
  const x0 = e.clientX, y0 = e.clientY;
  const mv = ev => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { cleanup(); beginDrag({ kind: 'move', ids: sel.filter(s => node(s)?.type !== 'Window') }, ev, 'Move ' + n.type); } };
  const cleanup = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', cleanup); };
  addEventListener('pointermove', mv); addEventListener('pointerup', cleanup);
});
$('#outline').addEventListener('dblclick', e => {
  const row = e.target.closest('.orow'); if (!row) return; const n = node(row.dataset.oid);
  const r = viewport.getBoundingClientRect(), w = find(n.id).win;
  view.panX = r.width / 2 - (w.props.x + w.props.w / 2) * view.zoom; view.panY = r.height / 2 - (w.props.y + w.props.h / 2) * view.zoom; applyView();
});
addEventListener('beforeunload', () => ls.set(LS_KEY, JSON.stringify(P)));

// AI bridge
const ai = initAI({
  el: $('#aiPanel'),
  getProject: () => P,
  getSelection: () => sel.map(id => node(id)).filter(Boolean),
  schema: () => Object.fromEntries(Object.entries(DEFS).map(([t, d]) => [t, { container: !!d.container, props: Object.fromEntries([...d.props, ...COMMON].filter(p => p.t !== 'var' || d.value).map(p => [p.k, p.t === 'flags' ? `flags: ${p.opts.join('|')}` : p.t === 'sel' ? `one of: ${(typeof p.opts === 'function' ? p.opts() : p.opts).join('|')}` : p.t])) }])),
  windowProps: () => ({ title: 'str', x: 'num', y: 'num', w: 'num', h: 'num', flags: `flags: ${WINDOW_FLAGS.join('|')}`, layout: 'flow|absolute', closable: 'bool', shader: `'' or one of: ${Object.keys(SHADERS).join('|')}`, shaderOpacity: 'num', bgAlpha: 'num', shaderCustom: 'bool (use custom shader colors)', shaderColors: '[[r,g,b,a],...] one per shader color slot', shaderHue: 'num 0-360 (hue-based shaders)', shaderSat: 'num 0-1', shaderMouse: 'bool (react to the mouse)' }),
  themes: () => Object.keys(THEMES),
  assets: () => Object.entries(P.assets).map(([id, a]) => `${id} (${a.name}, ${a.w}x${a.h})`),
  code: () => generate(P, codeOpts()),
  styleCatalog,
  undo: () => undo(),
  // Agent actions. Returns { summary[], warnings[] }; throws when nothing could be applied (the agent then repairs its answer).
  apply(result) {
    if (!result || typeof result !== 'object') throw new Error('the action must be a JSON object');
    const used = usedVars(), idMap = {}, summary = [], warnings = [];
    const expand = list => (Array.isArray(list) ? list : [list]).flatMap(n => {
      if (!n || typeof n !== 'object') return [];
      if (n.component) { if (!COMPONENTS[n.component]) { warnings.push('unknown component "' + n.component + '"'); return []; } return COMPONENTS[n.component](); }
      return [n];
    });
    const fix = (n) => {
      if (n.type === 'Window') { warnings.push('a Window can only be a top-level window'); return null; }
      if (!DEFS[n.type]) { warnings.push('unknown widget type "' + n.type + '" was skipped'); return null; }
      const nid = newId(); if (n.id) idMap[n.id] = nid; n.id = nid;
      n.props = Object.assign(makeNode(n.type).props, n.props || {});
      if (DEFS[n.type].container) n.children = expand(n.children || []).map(fix).filter(Boolean); else delete n.children;
      ensureVars(n, used); return n;
    };
    const fixWin = (w) => { const nw = makeWindow(w.props || {}); if (w.id) idMap[w.id] = nw.id; nw.children = expand(w.children || []).map(fix).filter(Boolean); return nw; };
    const placeBeside = wins => {
      if (!P.windows.length) return;
      const right = Math.max(...P.windows.map(w => w.props.x + w.props.w)) + 40, top = Math.min(...P.windows.map(w => w.props.y));
      const minX = Math.min(...wins.map(w => w.props.x)), minY = Math.min(...wins.map(w => w.props.y));
      for (const w of wins) { w.props.x += right - minX; w.props.y += top - minY; }
    };
    const added = [];
    // Style
    if (result.theme) { if (THEMES[result.theme]) { P.style = applyTheme(P.style, result.theme); P.theme = result.theme; P.quick = null; summary.push('theme ' + result.theme); } else warnings.push('unknown theme "' + result.theme + '"'); }
    if (result.quickStyle) { const q = { bg: toHex(P.style.colors.WindowBg), text: toHex(P.style.colors.Text), accent: toHex(P.style.colors.CheckMark), rounding: P.style.vars.FrameRounding, spacing: P.style.vars.ItemSpacing[0], ...result.quickStyle }; P.style = quickTheme(q); P.quick = q; P.theme = 'Custom'; summary.push('custom style'); }
    if (result.style?.vars) { for (const [k, v] of Object.entries(result.style.vars)) { if (!(k in P.style.vars)) { warnings.push('unknown style var ' + k); continue; } P.style.vars[k] = Array.isArray(P.style.vars[k]) ? toVec2(v, P.style.vars[k]) : (isFinite(+v) ? +v : P.style.vars[k]); } summary.push('style variables'); }
    if (result.style?.colors) { for (const [k, v] of Object.entries(result.style.colors)) { const col = toColor(v, null); if (k in P.style.colors && col) P.style.colors[k] = col; else warnings.push('bad or unknown color ' + k); } summary.push('style colors'); }
    // Whole windows / presets
    for (const name of [].concat(result.preset || [])) {
      if (!TEMPLATES[name]) { warnings.push('unknown preset "' + name + '"'); continue; }
      const t = TEMPLATES[name](); t.windows.forEach(w => ensureVars(w, used)); placeBeside(t.windows); P.windows.push(...t.windows); added.push(...t.windows); summary.push('preset ' + name);
    }
    if (Array.isArray(result.windows) && result.windows.length) {
      const wins = result.windows.map(fixWin);
      if (result.mode === 'replace') { P.windows = wins; summary.push('replaced all windows'); }
      else { placeBeside(wins); P.windows.push(...wins); summary.push(`added ${wins.length} window${wins.length > 1 ? 's' : ''}`); }
      added.push(...wins);
    }
    // In-place edits (follow-up tweaks)
    for (const r of [].concat(result.replace || [])) {
      const f = r && find(r.id); if (!f) { warnings.push('replace: no element with id ' + r?.id); continue; }
      const repl = f.node.type === 'Window' ? fixWin(r.with || {}) : expand(r.with || []).map(fix).filter(Boolean);
      if (f.node.type === 'Window') { Object.assign(repl.props, { x: f.node.props.x, y: f.node.props.y }, r.with?.props || {}); P.windows[f.index] = repl; added.push(repl); }
      else f.list.splice(f.index, 1, ...repl);
      summary.push('replaced ' + f.node.type);
    }
    for (const u of [].concat(result.update || [])) {
      const n = u && node(u.id); if (!n) { warnings.push('update: no element with id ' + u?.id); continue; }
      Object.assign(n.props, u.props || {});
      if (Array.isArray(u.children) && n.children) { n.children = expand(u.children).map(fix).filter(Boolean); }
      summary.push('updated ' + (n.type === 'Window' ? 'window' : n.type));
    }
    const ins = [].concat(result.insert || []);
    if (Array.isArray(result.append)) ins.push({ parent: result.target, nodes: result.append });
    for (const it of ins) {
      if (!it) continue;
      const parent = (it.parent && node(it.parent)) || (sel[0] && find(sel[0])?.win) || P.windows.at(-1);
      if (!parent || !parent.children) { warnings.push('insert: no container with id ' + it.parent); continue; }
      const nodes = expand(it.nodes || []).map(fix).filter(Boolean);
      parent.children.splice(Number.isInteger(it.index) ? it.index : parent.children.length, 0, ...nodes);
      summary.push(`inserted ${nodes.length} widget${nodes.length === 1 ? '' : 's'}`);
    }
    for (const id of [].concat(result.remove || [])) { const f = find(id); if (!f) { warnings.push('remove: no element with id ' + id); continue; } f.list.splice(f.index, 1); summary.push('removed ' + f.node.type); }
    if (!summary.length) throw new Error(warnings.length ? warnings.join('; ') : 'the JSON contained no recognised action');
    walk(n => { if (n.props?.link) { const [id, i] = String(n.props.link).split(':'); if (idMap[id]) n.props.link = `${idMap[id]}:${i}`; } });
    P = normalizeProject(P);
    if (added.length) sel = added.map(w => w.id);
    $('#themeQuick').value = P.theme;
    commit('AI: ' + summary.join(', ')); renderAll();
    if (added.length) fitView();
    return { summary, warnings, windowIds: added.map(w => w.id), titles: Object.fromEntries(added.map(w => [w.id, shown(w.props.title)])) };
  },
  toast,
});

// Boot
(async function boot() {
  applyPanels();
  $('#optGrid').checked = view.grid; $('#optSnap').checked = view.snap; $('#optGridSize').value = String(view.gridSize);
  const saved = safeJSON(ls.get(LS_KEY));
  P = saved?.windows ? normalizeProject(saved) : newProject();
  if (!saved) {
    const tpl = TEMPLATES['Dashboard']();
    for (const w of tpl.windows) { ensureVars(w); P.windows.push(w); }
    if (tpl.theme) { P.style = applyTheme(P.style, tpl.theme); P.theme = tpl.theme; }
  }
  $('#themeQuick').value = P.theme;
  applyUiMode();
  await loadIcons();
  renderTemplates();
  try { await loadShaders(); for (const k of Object.keys(SHADERS)) SHADER_LIST[k] = 1; } catch (e) { toast('Shaders unavailable: ' + e.message, true); }
  startShaderLoop();
  commit(); renderAll();
  if (!saved) fitView();
  migrateAssets();
  if (location.search.includes('selftest')) selfTest();
  else if (!ls.get(LS_WELCOME)) { showWelcome(true); ls.set(LS_WELCOME, '1'); }
})();

// Self test (?selftest): drives the real UI paths
async function selfTest() {
  const errs = []; addEventListener('error', e => errs.push(e.message));
  ls.set = () => {}; window.confirm = () => false; window.prompt = () => null; // never touch the user's autosave or block on dialogs
  setShadersPaused(true);
  const step = async (name, fn) => { document.title = 'step: ' + name; try { await fn(); } catch (e) { errs.push(`${name}: ${e.stack || e}`); } await new Promise(r => setTimeout(r, 0)); };
  const fire = (el, type, x, y, extra = {}) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerId: 1, ...extra }));
  const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  await step('reset', () => { P = newProject(); sel = []; renderAll(); });
  await step('templates', () => { for (const k of Object.keys(TEMPLATES)) insertTemplate(k); });
  await step('fit', () => fitView());
  await step('every widget', () => { const w = addWindow({ title: 'All', w: 500, h: 900 }); for (const t of Object.keys(DEFS)) { select([w.id]); if (!['TabItem', 'MenuItem', 'Menu'].includes(t)) addWidget(t); } });
  await step('inspect all', () => { walk(n => { sel = [n.id]; renderInspector(); }); });
  await step('drag from palette', () => {
    const before = P.windows.at(-1).children.length;
    const item = $('#palette .pitem[data-type="Button"]'); const [x, y] = center(item);
    const target = $(`[data-win="${P.windows.at(-1).id}"] .ig-body`); const [tx, ty] = center(target);
    fire(item, 'pointerdown', x, y); fire(window, 'pointermove', x + 10, y + 10); fire(window, 'pointermove', tx, ty); fire(window, 'pointerup', tx, ty);
    if (P.windows.at(-1).children.length !== before + 1) throw new Error('palette drop did not insert');
  });
  await step('move widget by drag', () => {
    const w = P.windows.at(-1), first = w.children[0], third = w.children[3];
    const a = $(`[data-id="${first.id}"]`), b = $(`[data-id="${third.id}"]`); const [x, y] = center(a); const r = b.getBoundingClientRect();
    fire(a, 'pointerdown', x, y); fire(window, 'pointermove', x, y + 20); fire(window, 'pointermove', r.left + 4, r.bottom - 2); fire(window, 'pointerup', r.left + 4, r.bottom - 2);
    if (w.children[0].id === first.id) throw new Error('drag-move did not reorder');
  });
  await step('absolute layout', () => { const w = addWindow({ layout: 'absolute' }); select([w.id]); addWidget('Button'); addWidget('SliderFloat'); select(w.children.map(c => c.id)); align('left'); renderInspector(); });
  await step('copy/paste/dup/group/undo', () => { const w = P.windows[0]; select([w.children[0].id]); copySel(); paste(); duplicateSel(); groupSel(); undo(); undo(); redo(); });
  await step('preview', () => { setMode('preview'); for (const el of $$('[data-act="toggle"]').slice(0, 5)) { const [x, y] = center(el); fire(el, 'pointerdown', x, y); } setMode('design'); });
  await step('style editor', () => { showTab('right', 'style'); for (const t of Object.keys(THEMES)) applyThemeByName(t); applyThemeByName('Dear ImGui Dark'); });
  await step('code all langs', () => { showTab('right', 'code'); for (const lang of Object.keys(LANGS)) for (const [, v] of VERSIONS) { P.settings.lang = lang; P.settings.version = v; for (const b of Object.keys(LANGS[lang].backends)) { P.settings.backend = b; renderCode(); if ($('#codePanel pre').textContent.includes('Code generation failed')) throw new Error(lang + ' ' + v); } } P.settings.lang = 'cpp'; P.settings.backend = 'none'; });
  await step('outline', () => { showTab('left', 'outline'); renderOutline(); });
  await step('simple/advanced', () => { setUiMode('advanced'); setUiMode('simple'); renderInspector(); setUiMode('advanced'); });
  await step('components', () => { const w = addWindow({ title: 'Comps', w: 700, h: 900 }); for (const k of Object.keys(COMPONENTS)) { select([w.id]); addComponent(k); } });
  await step('pages: chips, links, preview', () => {
    P = newProject(); sel = []; insertTemplate('Game menu (sidebar)');
    const pg = (() => { let r; walk(n => { if (n.type === 'Pages') r = n; }); return r; })();
    const chip = $(`[data-pagechip="${pg.id}"][data-i="2"]`); const [x, y] = center(chip); fire(chip, 'pointerdown', x, y);
    if (pageIndex(pg) !== 2) throw new Error('page chip did not switch page');
    setMode('preview');
    const links = $$('[data-act="link"]'); const [lx, ly] = center(links[1]); fire(links[1], 'pointerdown', lx, ly);
    if (rtv[pg.props.var] !== 1) throw new Error('linked selectable did not switch page in preview');
    setMode('design');
    const code = generate(P, { ...codeOpts(), lang: 'cpp' }).files['ui.cpp'];
    if (!code.includes(`if (${pg.props.var} == 1)`) || !code.includes('ICON_FA_CROSSHAIRS') || !code.includes(`${pg.props.var} = 3;`)) throw new Error('pages/icons codegen missing');
  });
  await step('icons + custom code + events', () => {
    if (!ICON_NAMES.length) throw new Error('icons not loaded');
    const w = P.windows[0]; select([w.id]); addWidget('Button');
    const b = node(sel[0]); b.props.label = '{icon:PLAY} Run'; b.props.onEvent = { cpp: 'StartGame();', py: 'start_game()', cs: 'StartGame();', rs: 'start_game();' };
    select([w.id]); addWidget('CustomCode'); node(sel[0]).props.code = { cpp: 'ImGui::Text("custom!");' };
    P.custom.cpp = { head: '// HEAD MARK', begin: '// BEGIN MARK', end: '// END MARK' };
    const c = generate(P, codeOpts()).files['ui.cpp'];
    for (const m of ['StartGame();', 'ImGui::Text("custom!");', 'HEAD MARK', 'BEGIN MARK', 'END MARK', 'ICON_FA_PLAY " Run"']) if (!c.includes(m)) throw new Error('missing in code: ' + m);
    const py = generate(P, { ...codeOpts(), lang: 'py-bundle' }).files['ui.py'];
    if (!py.includes('start_game()') || !py.includes('\\uf04b')) throw new Error('python event/icon missing');
  });
  await step('assets + backgrounds + zip', async () => {
    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    P.assets.atest = await storeAsset({ name: 'logo', mime: 'image/png', data: px, w: 1, h: 1 });
    if (!P.assets.atest.file || P.assets.atest.data) throw new Error('image was not moved to the store');
    if (JSON.stringify(P).includes('base64')) throw new Error('image bytes still inside the project');
    const w = P.windows[0]; select([w.id]); insertImage('atest');
    w.props.bgType = 'gradient'; renderStage(); w.props.bgType = 'image'; w.props.bgImage = 'atest'; renderStage(); renderInspector();
    P.settings.backend = 'dx11'; P.settings.embedAssets = false;
    const out = generate(P, codeOpts());
    if (!out.files['ui.cpp'].includes('LoadTextureFromFile("assets/logo.png", &tex_logo') || !out.assets['assets/logo.png'] || !out.vendor['stb_image.h']) throw new Error('asset export missing');
    P.settings.embedAssets = true;
    const emb = await generateFull();
    if (!emb.files['assets_embedded.h']?.includes('0x89,0x50,0x4e,0x47') || !emb.files['ui.cpp'].includes('LoadTextureFromMemory(asset_logo_png, sizeof(asset_logo_png), &tex_logo')) throw new Error('embedded export missing');
    const r = await fetch('/api/bundle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 't', files: out.files, shaders: out.shaders, vendor: out.vendor, assetFiles: { 'assets/logo.png': P.assets.atest.file } }) });
    if (!r.ok || (await r.blob()).size < 1000) throw new Error('bundle failed');
    P.settings.backend = 'none';
  });
  await step('icon editing (inspector chip + canvas swap)', () => {
    P = newProject(); sel = []; insertTemplate('Game menu (sidebar)');
    let sb; walk(n => { if (!sb && n.type === 'Selectable' && /{icon:/.test(n.props.label)) sb = n; });
    select([sb.id]); showTab('right', 'inspector');
    $('#inspector [data-lblicon="label"]').click(); $('#iconGrid [data-ic="ROCKET"]').click();
    if (!sb.props.label.startsWith('{icon:ROCKET} ')) throw new Error('inspector icon chip failed: ' + sb.props.label);
    const inp = $('#inspector input[data-p="label"]'); inp.value = 'Renamed'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    if (sb.props.label !== '{icon:ROCKET} Renamed') throw new Error('label edit lost icon: ' + sb.props.label);
    const fa = $(`[data-id="${sb.id}"] .fa`); const [x, y] = center(fa); fire(fa, 'pointerdown', x, y);
    $('#iconGrid [data-ic="BOLT"]').click();
    if (sb.props.label !== '{icon:BOLT} Renamed') throw new Error('canvas icon swap failed: ' + sb.props.label);
    $('#inspector [data-lblclr="label"]').click();
    if (sb.props.label !== 'Renamed') throw new Error('icon remove failed');
  });
  await step('shaders compile', () => { const bad = Object.keys(SHADERS).filter(s => shaderError(s)); if (bad.length) throw new Error('shader errors: ' + bad.join(',')); });
  document.title = errs.length ? 'SELFTEST FAIL' : 'SELFTEST OK';
  const pre = document.createElement('pre'); pre.id = 'selftest'; pre.textContent = errs.join('\n\n') || `ok: ${P.windows.length} windows`; document.body.append(pre);
}

// Simple / Advanced
function applyUiMode() {
  $$('#uiSeg button').forEach(b => b.classList.toggle('on', b.dataset.ui === view.uiMode));
  document.body.classList.toggle('adv', ADV());
  renderPalette(); renderInspector(); renderAssets();
  if ($('#tab-style').classList.contains('on')) renderStyleEditor();
  if ($('#tab-code').classList.contains('on')) renderCode();
}
function setUiMode(m) { view.uiMode = m; saveView(); applyUiMode(); status(m === 'advanced' ? 'Advanced mode: every widget, flag and code hook' : 'Simple mode'); }
$$('#uiSeg button').forEach(b => (b.onclick = () => setUiMode(b.dataset.ui)));

// Icons (Font Awesome 6)
let ICON_NAMES = [];
async function loadIcons() {
  try {
    const txt = await (await fetch('vendor/IconsFontAwesome6.h')).text();
    for (const m of txt.matchAll(/#define ICON_FA_([A-Z0-9_]+)\s+"[^"]*"\s*\/\/\s*U\+([0-9a-f]+)/gi)) ICONS_CP[m[1]] = parseInt(m[2], 16);
    ICON_NAMES = Object.keys(ICONS_CP).sort();
  } catch (e) { toast('Icon list unavailable: ' + e.message, true); }
}
function iconPicker(onPick) {
  modal('Insert icon', `<input class="search" id="iconSearch" placeholder="Search ${ICON_NAMES.length} icons (e.g. gear, user, play)…" style="width:100%;margin:0 0 10px"><div class="icongrid" id="iconGrid"></div><p class="hint">Font Awesome 6 Free (solid). Exports bundle fonts/fa-solid-900.ttf; C++ uses IconsFontAwesome6.h.</p>`);
  const draw = () => {
    const q = $('#iconSearch').value.trim().toUpperCase().replace(/[\s-]+/g, '_');
    const list = ICON_NAMES.filter(n => n.includes(q));
    $('#iconGrid').innerHTML = list.map(n => `<button data-ic="${n}" title="${n.toLowerCase().replace(/_/g, ' ')}"><span class="fa">${String.fromCodePoint(ICONS_CP[n])}</span><small>${n.toLowerCase().replace(/_/g, ' ')}</small></button>`).join('') || '<div class="empty">No match</div>';
  };
  draw(); $('#iconSearch').oninput = draw; $('#iconSearch').focus();
  $('#modalBody').onclick = e => { const b = e.target.closest('[data-ic]'); if (b) { closeModal(); onPick(b.dataset.ic); } };
}

// Image assets
function readImage(file) {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) return rej(new Error(file.name + ' is not an image'));
    if (file.size > 12 * 1024 * 1024) return rej(new Error(file.name + ' is larger than 12 MB'));
    const r = new FileReader();
    r.onload = () => { const img = new Image(); img.onload = () => res({ name: file.name.replace(/\.[^.]+$/, ''), mime: file.type, data: r.result, w: img.naturalWidth, h: img.naturalHeight }); img.onerror = () => rej(new Error('could not decode ' + file.name)); img.src = r.result; };
    r.onerror = () => rej(r.error); r.readAsDataURL(file);
  });
}
async function addAssetFiles(files) {
  const ids = [];
  for (const f of files) {
    try { const a = await storeAsset(await readImage(f)); const id = 'a' + newId().slice(1); P.assets[id] = a; ids.push(id); } catch (e) { toast(e.message, true); }
  }
  if (ids.length) { commit('Added images'); renderAssets(); }
  return ids;
}
function pickImages(multiple = true) {
  return new Promise(res => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple });
    inp.onchange = async () => res(await addAssetFiles([...inp.files])); inp.click();
  });
}
function insertImage(assetId) {
  const a = P.assets[assetId], k = Math.min(1, 256 / Math.max(a.w, a.h));
  addWidget('Image');
  const n = node(sel[0]); if (n?.type === 'Image') { n.props.asset = assetId; n.props.size = [Math.round(a.w * k), Math.round(a.h * k)]; commit(); renderAll(); }
}
$('#assets').addEventListener('click', e => {
  const del = e.target.closest('[data-assetdel]');
  if (del) {
    const id = del.dataset.assetdel; let uses = 0; walk(n => { if (n.props.asset === id || n.props.bgImage === id) uses++; });
    if (uses && !confirm(`This image is used ${uses} time(s). Delete it anyway?`)) return;
    delete P.assets[id]; commit('Deleted image'); renderAssets(); renderStage(); return;
  }
  const a = e.target.closest('[data-asset]'); if (a) insertImage(a.dataset.asset);
});
viewport.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
viewport.addEventListener('drop', async e => {
  const files = [...e.dataTransfer.files]; if (!files.length) return;
  e.preventDefault();
  const wEl = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-win]');
  const ids = await addAssetFiles(files);
  if (wEl) select([wEl.dataset.win]);
  for (const id of ids) insertImage(id);
});

// Inspector extras (icons, uploads, pages)
$('#inspector').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const n = node(sel[0]); if (!n) return;
  if (t.dataset.lblicon) {
    const k = t.dataset.lblicon;
    iconPicker(name => { n.props[k] = `{icon:${name}} ` + String(n.props[k] ?? '').replace(LEAD_ICON, ''); commit('Icon set'); renderAll(); });
  }
  if (t.dataset.lblclr) { const k = t.dataset.lblclr; n.props[k] = String(n.props[k] ?? '').replace(LEAD_ICON, ''); commit('Icon removed'); renderAll(); }
  if (t.dataset.iconpick) iconPicker(name => { n.props[t.dataset.iconpick] = name; commit(); renderStage(); renderInspector(); });
  if (t.dataset.upload) { const ids = await pickImages(false); if (ids[0]) { const sel2 = t.parentElement.querySelector('select'); renderInspector(); const s2 = $(`#inspector select[data-p="${t.dataset.upload}"]`); s2.value = ids[0]; s2.dispatchEvent(new Event('change', { bubbles: true })); void sel2; } }
  if (t.dataset.pageadd) { const pg = node(t.dataset.pageadd); const np = makeNode('Page', { label: 'Page ' + (pg.children.length + 1) }); pg.children.push(np); rt.page[pg.id] = pg.children.length - 1; commit('Added page'); renderAll(); }
  if (t.dataset.pageshow) { const [pid, i] = t.dataset.pageshow.split(':'); rt.page[pid] = +i; renderStage(); renderInspector(); }
  if (t.dataset.pagestart) { const [pid, i] = t.dataset.pagestart.split(':'); node(pid).props.value = +i; commit(); renderInspector(); }
  if (t.dataset.pagedel) {
    const f = find(t.dataset.pagedel); if (f.parent.children.length <= 1) return toast('A Pages widget needs at least one page', true);
    if (f.node.children.length && !confirm('Delete this page and everything on it?')) return;
    f.list.splice(f.index, 1);
    walk(x => { if (x.props.link) { const [pid, i] = x.props.link.split(':'); if (pid === f.parent.id) { if (+i === f.index) x.props.link = ''; else if (+i > f.index) x.props.link = `${pid}:${+i - 1}`; } } });
    commit('Deleted page'); renderAll();
  }
});
$('#inspector').addEventListener('input', e => {
  if (e.target.dataset.pagename) { node(e.target.dataset.pagename).props.label = e.target.value; renderStage(); renderOutline(); commitSoon(); }
  if (e.target.dataset.wflag) {
    const n = node(sel[0]), fl = e.target.dataset.wflag, on = e.target.dataset.inv ? !e.target.checked : e.target.checked;
    n.props.flags = on ? [...new Set([...n.props.flags, fl])] : n.props.flags.filter(x => x !== fl);
    e.target.parentElement.classList.toggle('on', e.target.checked); renderStage(); commitSoon();
  }
});

// Custom code (project level)
function openCustomCode() {
  const k = codeKey(), c = (P.custom[k] ||= {});
  const area = (part, label, hint) => `<label class="full"><b>${label}</b> <span class="hint">${hint}</span><textarea class="codearea" data-cc="${part}" rows="6" spellcheck="false">${esc(c[part] || '')}</textarea></label>`;
  modal(`Custom code — ${LANGS[P.settings.lang].name}`, `<div class="form" style="grid-template-columns:1fr">${area('head', 'File header', k === 'cs' ? 'class members / helpers' : 'includes, imports, helper functions')}${area('begin', 'Start of render function', 'runs every frame before the windows')}${area('end', 'End of render function', 'runs every frame after the windows')}
    <p class="hint">Per-widget code: select a widget and use <b>On click / change code</b>, or drop a <b>CustomCode</b> widget (Advanced) anywhere in the layout. Code is inserted verbatim into the export for the selected language.</p></div>`);
  $('#modalBody').oninput = e => { const part = e.target.dataset.cc; if (part) { c[part] = e.target.value; commitSoon(); } };
}

// Getting started
function showWelcome(firstRun = false) {
  modal('Welcome to ImGui Designer', `<div class="welcome">
    <p>Design Dear ImGui interfaces visually, then export C++, Python, C# or Rust.</p>
    <div class="wgrid">
      <div><b><span class="fa">&#xf0b2;</span> Drag & drop</b><span>Drag widgets or <i>Components</i> from the left onto a window. Drop beside a widget to share its row.</span></div>
      <div><b><span class="fa">&#xf5fd;</span> Pages</b><span>Sidebars and tabs switch <i>Pages</i>. Set <b>Opens page</b> on a button; click the pink page chips to edit each page.</span></div>
      <div><b><span class="fa">&#xf005;</span> Icons & text</b><span>Double-click anything to edit its text. Use the icon button next to a label, or click an icon on a selected item to swap it.</span></div>
      <div><b><span class="fa">&#xf03e;</span> Images & backgrounds</b><span>Drop images onto the canvas. Window backgrounds can be a color, gradient, image or animated shader.</span></div>
      <div><b><span class="fa">&#xf1fc;</span> Style</b><span>Pick a theme in the toolbar, or build one from three colors in the <i>Style</i> tab.</span></div>
      <div><b><span class="fa">&#xf121;</span> Export</b><span><i>Export</i> gives you code, a ready-to-run app and a ZIP with fonts, images and shaders.</span></div>
    </div>
    <p class="hint">Simple mode shows the essentials. Switch to <b>Advanced</b> (toolbar) for every ImGui flag, variable names and custom code.</p>
    <div class="btnrow"><button class="primary" data-w="dash">Start from the Dashboard</button><button data-w="presets">Browse presets</button><button data-w="blank">Blank project</button></div></div>`);
  $('#modalBody').onclick = e => {
    const k = e.target.closest('[data-w]')?.dataset.w; if (!k) return;
    closeModal();
    if (k === 'presets') return showTab('left', 'templates');
    if (P.windows.length && !firstRun && !confirm('Replace the current canvas? (Undo brings it back)')) return;
    P.windows = []; sel = [];
    if (k === 'dash') insertTemplate('Dashboard'); else { addWindow({ title: 'My Window', x: 60, y: 60, w: 420, h: 320 }); }
    fitView();
  };
}

// Image store (server) + embedding helpers
async function storeAsset(a) {
  if (!a.data) return a;
  try {
    const r = await fetch('/api/assets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mime: a.mime, data: a.data.split(',')[1] }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error);
    const { data, ...rest } = a; void data; return { ...rest, file: j.file };
  } catch (e) { toast('Image kept inside the project (server unavailable): ' + e.message, true); return a; }
}
// Older projects / imported JSON carry images inline: move them to the server store.
async function migrateAssets() {
  const ids = Object.keys(P.assets || {}).filter(id => P.assets[id].data && !P.assets[id].file);
  if (!ids.length) return;
  for (const id of ids) P.assets[id] = await storeAsset(P.assets[id]);
  hist.stack.length = 0; hist.idx = -1; commit('Moved ' + ids.length + ' image(s) to the image store'); renderAll();
}
async function assetBytes(ids) {
  const out = {};
  for (const id of ids) {
    const a = P.assets[id]; if (!a) continue;
    try { out[id] = new Uint8Array(await (await fetch(assetUrl(a))).arrayBuffer()); } catch (e) { toast('Could not read image ' + a.name + ': ' + e.message, true); }
  }
  return out;
}
async function generateFull() { return generate(P, { ...codeOpts(), assetBytes: await assetBytes(usedAssets(P)) }); }
async function projectWithInlineImages() {
  const copy = structuredClone(P);
  for (const [id, a] of Object.entries(copy.assets || {})) {
    if (a.data || !a.file) continue;
    try { const blob = await (await fetch(assetUrl(a))).blob(); a.data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); delete a.file; } catch { /* keep reference */ }
    copy.assets[id] = a;
  }
  return copy;
}

// Reference image (design-only tracing layer)
function setReference(assetId) {
  const r = viewport.getBoundingClientRect();
  P.reference = { asset: assetId, x: Math.round(-view.panX / view.zoom + 40), y: Math.round(-view.panY / view.zoom + 40), opacity: 0.5, scale: 1, visible: true };
  view.refMove = false; commit('Reference image set'); renderStage(); void r;
  toast('Reference image placed behind the canvas. Use the bar at the bottom to fade, scale or move it.');
}
function refHtml() {
  const r = P.reference, a = r && P.assets[r.asset]; if (!a || !r.visible) return '';
  return `<img class="refimg${view.refMove ? ' moving' : ''}" src="${assetUrl(a)}" alt="" draggable="false" style="left:${r.x}px;top:${r.y}px;width:${Math.round(a.w * r.scale)}px;opacity:${r.opacity}">`;
}
function renderRefBar() {
  const bar = $('#refbar'), r = P.reference;
  if (!r || !P.assets[r.asset]) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  bar.innerHTML = `<span class="fa" title="Reference image">&#xf03e;</span><b>Reference</b>
    <label title="Opacity">Opacity <input type="range" min="0.05" max="1" step="0.05" data-ref="opacity" value="${r.opacity}"></label>
    <label title="Scale">Scale <input type="range" min="0.25" max="2" step="0.05" data-ref="scale" value="${r.scale}"><span>${Math.round(r.scale * 100)}%</span></label>
    <button data-refact="visible" class="${r.visible ? 'on' : ''}" title="Show / hide"><span class="fa">${r.visible ? '&#xf06e;' : '&#xf070;'}</span></button>
    <button data-refact="move" class="${view.refMove ? 'on' : ''}" title="Drag the image on the canvas"><span class="fa">&#xf047;</span> Move</button>
    <button data-refact="remove" title="Remove reference">✕</button>`;
}
$('#refbar').addEventListener('input', e => {
  const k = e.target.dataset.ref; if (!k) return;
  P.reference[k] = +e.target.value;
  const img = $('.refimg'), a = P.assets[P.reference.asset];
  if (img) { img.style.opacity = P.reference.opacity; img.style.width = Math.round(a.w * P.reference.scale) + 'px'; }
  if (k === 'scale') e.target.nextElementSibling.textContent = Math.round(P.reference.scale * 100) + '%';
  commitSoon();
});
$('#refbar').addEventListener('click', e => {
  const k = e.target.closest('[data-refact]')?.dataset.refact; if (!k) return;
  if (k === 'visible') { P.reference.visible = !P.reference.visible; commit(); }
  if (k === 'move') view.refMove = !view.refMove;
  if (k === 'remove') { P.reference = null; view.refMove = false; commit('Reference removed'); }
  renderStage();
});
$('#assets').addEventListener('click', e => { const t = e.target.closest('[data-assetref]'); if (t) { e.stopPropagation(); setReference(t.dataset.assetref); } }, true);

// Style catalog for the AI agent
const SHADER_INFO = { ColorBends: 'flowing colour bands', Galaxy: 'twinkling starfield', LightRays: 'god rays from the top', Lightning: 'electric bolt', LineWaves: 'warped line waves',
  LiquidChrome: 'liquid metal ripples', LiquidEther: 'fluid smoke (approx. preview)', Particles: 'floating particles (approx. preview)', PixelSnow: 'pixel snowfall', Plasma: 'fiery plasma', Prism: 'glowing prism', PrismaticBurst: 'radial light burst' };
function styleCatalog() {
  const hex = c => toHex(c);
  const themes = Object.entries(THEMES).map(([k, t]) => `- ${k}: bg ${hex(t.colors.WindowBg)}, text ${hex(t.colors.Text)}, accent ${hex(t.colors.CheckMark)}${t.vars?.FrameRounding ? ', rounded ' + t.vars.FrameRounding : ''}`).join('\n');
  const cur = P.style, key = ['WindowBg', 'ChildBg', 'Text', 'FrameBg', 'Button', 'ButtonHovered', 'Header', 'CheckMark', 'SliderGrab', 'TitleBgActive', 'Border'];
  return `THEMES (use "theme"):
${themes}
CURRENT STYLE: theme "${P.theme}"; ${key.map(k => k + ' ' + hex(cur.colors[k]) + (cur.colors[k][3] < 1 ? '@' + (+cur.colors[k][3]).toFixed(2) : '')).join(', ')}; WindowRounding ${cur.vars.WindowRounding}, FrameRounding ${cur.vars.FrameRounding}, WindowPadding ${cur.vars.WindowPadding}, FramePadding ${cur.vars.FramePadding}, ItemSpacing ${cur.vars.ItemSpacing}.
QUICK STYLE (use "quickStyle"): {"bg":"#hex","text":"#hex","accent":"#hex","rounding":0-12,"spacing":2-16} derives every color from three.
STYLE VARIABLES (use style.vars, vec2 as [x,y]): ${STYLE_VARS.map(v => v[0]).join(', ')}.
STYLE COLORS (use style.colors as [r,g,b,a] 0..1): ${COLORS.map(c => c[0]).join(', ')}.
SHADER BACKGROUNDS (window bgType "shader" + "shader"; Shader widget; tune with shaderCustom/shaderColors/shaderHue/shaderSat/shaderMouse on the window or widget): ${Object.keys(SHADERS).map(k => { const sp = SHADERS[k].params || {}; return k + ' (' + (SHADER_INFO[k] || 'animated') + '; ' + [sp.colors ? sp.colors.length + ' color' + (sp.colors.length > 1 ? 's' : '') : '', 'hue' in sp ? 'hue' : '', 'sat' in sp ? 'saturation' : '', sp.mouse ? 'mouse' : 'no mouse'].filter(Boolean).join(', ') + ')'; }).join(', ')}.
PRESETS (use "preset" to insert, then edit): ${Object.keys(TEMPLATES).map(k => k + (TEMPLATE_INFO[k] ? ' — ' + TEMPLATE_INFO[k][1] : '')).join('; ')}.
COMPONENTS (put {"component":"Name"} anywhere a widget can go): ${Object.keys(COMPONENTS).join(', ')}.`;
}

// Style tab: background effects (shaders)
function bgTargets(quiet) {
  if (view.bgTarget === 'all') return P.windows;
  const w = sel[0] && find(sel[0])?.win;
  if (!w && !quiet) toast('Select a window first, or switch "Apply to" to All windows', true);
  return w ? [w] : [];
}
function bgEffectsHtml() {
  const targets = bgTargets(true), cur = targets.length && targets.every(w => bgTypeOf(w) === 'shader' && w.props.shader === targets[0].props.shader) ? targets[0].props.shader : targets.length && targets.every(w => bgTypeOf(w) === 'default') ? '' : null;
  const op = view.bgOpacity ?? (targets[0]?.props.shaderOpacity ?? 0.6);
  const tile = (name, label, inner) => `<button class="bgtile${cur === name ? ' on' : ''}" data-bgshader="${name}" title="${esc(label)}">${inner}<span>${esc(label)}</span></button>`;
  return `<div class="isec">Background effects</div>
    <div class="prop"><label>Apply to</label><select data-bgtarget><option value="selected" ${view.bgTarget !== 'all' ? 'selected' : ''}>Selected window${targets.length && view.bgTarget !== 'all' ? ' (' + esc(shown(targets[0].props.title).replace(/\{icon:[A-Z0-9_]+\}\s*/g, '')) + ')' : ''}</option><option value="all" ${view.bgTarget === 'all' ? 'selected' : ''}>All windows</option></select></div>
    <div class="prop"><label>Opacity</label><div class="range"><input type="range" min="0.05" max="1" step="0.05" data-bgop value="${op}"><span>${Math.round(op * 100)}%</span></div></div>
    <div class="bggrid">${tile('', 'None', '<i class="none">∅</i>')}${Object.keys(SHADERS).map(k => tile(k, k + (SHADERS[k]?.approx ? ' ~' : ''), `<canvas data-shader="${k}" data-key="tile-${k}"></canvas>`)).join('')}</div>
    ${bgSettingsHtml(targets)}
    <p class="hint">Animated shaders render in the C++ DirectX 11 export, baked into ui.cpp (~ = approximate preview). Color, gradient and image backgrounds are in the window's Inspector.</p>`;
}
$('#styleEditor').addEventListener('click', e => {
  const t = e.target.closest('[data-bgshader]'); if (!t) return;
  const wins = bgTargets(); if (!wins.length) return;
  const name = t.dataset.bgshader, op = view.bgOpacity ?? 0.6;
  for (const w of wins) {
    if (name && w.props.shader !== name) Object.assign(w.props, { shaderCustom: false, shaderColors: null, shaderHue: null, shaderSat: null });
    if (name) Object.assign(w.props, { bgType: 'shader', shader: name, shaderOpacity: op });
    else Object.assign(w.props, { bgType: 'default', shader: '' });
  }
  commit(name ? `Background: ${name}` : 'Background removed'); renderStage(); renderInspector(); renderStyleEditor();
});

// Shader settings (custom colors, hue, mouse interaction)
function shaderCfgHtml(name, p, scope) {
  const spec = SHADERS[name]?.params || {}, nColors = (spec.colors || []).length;
  const hasColor = nColors || 'hue' in spec;
  let h = '';
  if (hasColor) h += `<div class="prop"><label>Custom colors</label><label class="switch"><input type="checkbox" data-scfg="custom" data-scope="${scope}" ${p.shaderCustom ? 'checked' : ''}><span></span></label></div>`;
  if (hasColor && p.shaderCustom) {
    (spec.colors || []).forEach((hex, i) => {
      const c = p.shaderColors?.[i] || hexToRgba(hex);
      h += `<div class="prop"><label>${nColors > 1 ? 'Color ' + (i + 1) : 'Color'}</label><div class="colr"><input type="color" data-scfg="color:${i}" data-scope="${scope}" value="${toHex(c)}"><span class="hint">${toHex(c)}</span></div></div>`;
    });
    if ('hue' in spec) { const v = p.shaderHue ?? spec.hue; h += `<div class="prop"><label>Hue</label><div class="range"><input type="range" class="huebar" min="0" max="360" step="1" data-scfg="hue" data-scope="${scope}" value="${v}"><span>${Math.round(v)}°</span></div></div>`; }
    if ('sat' in spec) { const v = p.shaderSat ?? spec.sat; h += `<div class="prop"><label>Saturation</label><div class="range"><input type="range" min="0" max="1" step="0.05" data-scfg="sat" data-scope="${scope}" value="${v}"><span>${Math.round(v * 100)}%</span></div></div>`; }
  }
  h += spec.mouse ? `<div class="prop"><label>Mouse interaction</label><label class="switch"><input type="checkbox" data-scfg="mouse" data-scope="${scope}" ${p.shaderMouse !== false ? 'checked' : ''}><span></span></label></div>`
    : `<p class="hint">${esc(name)} doesn't react to the mouse.</p>`;
  return h;
}
function bgSettingsHtml(targets) {
  const sh = targets.filter(w => bgTypeOf(w) === 'shader');
  if (!sh.length) return '';
  const names = [...new Set(sh.map(w => w.props.shader))];
  if (names.length > 1) return `<p class="hint">These windows use different shaders (${names.join(', ')}). Pick a tile to give them all the same one, or select a single window to tune it.</p>`;
  return `<div class="isec">${esc(names[0])} settings</div>` + shaderCfgHtml(names[0], sh[0].props, 'style');
}
function shaderCfgTargets(scope) {
  if (scope === 'style') return bgTargets(true).filter(w => bgTypeOf(w) === 'shader');
  const n = node(sel[0]); return n && (n.type === 'Shader' || bgTypeOf(n) === 'shader') ? [n] : [];
}
function onShaderCfg(e) {
  const t = e.target, key = t.dataset.scfg; if (!key) return;
  if (e.type === 'input' && t.type === 'checkbox') return; // toggles are handled on 'change'
  const scope = t.dataset.scope, targets = shaderCfgTargets(scope); if (!targets.length) return;
  for (const n of targets) {
    const p = n.props, spec = SHADERS[n.type === 'Shader' ? p.shader : p.shader]?.params || {};
    if (key === 'custom') {
      p.shaderCustom = t.checked;
      if (t.checked) { // start from the shader's own colors so turning it on changes nothing until you edit
        p.shaderColors ||= (spec.colors || []).map(hexToRgba);
        if ('hue' in spec && p.shaderHue == null) p.shaderHue = spec.hue;
        if ('sat' in spec && p.shaderSat == null) p.shaderSat = spec.sat;
      }
    } else if (key === 'mouse') p.shaderMouse = t.checked;
    else if (key.startsWith('color:')) { const i = +key.slice(6); p.shaderColors = (p.shaderColors || (spec.colors || []).map(hexToRgba)).slice(); p.shaderColors[i] = fromHex(t.value, 1); }
    else if (key === 'hue') p.shaderHue = +t.value;
    else if (key === 'sat') p.shaderSat = +t.value;
  }
  if (key === 'hue') t.nextElementSibling.textContent = Math.round(t.value) + '°';
  if (key === 'sat') t.nextElementSibling.textContent = Math.round(t.value * 100) + '%';
  if (key.startsWith('color:')) t.nextElementSibling.textContent = t.value;
  renderStage();
  if (e.type === 'change' && (key === 'custom' || key === 'mouse')) { scope === 'style' ? renderStyleEditor() : renderInspector(); commit(key === 'mouse' ? 'Shader mouse interaction' : 'Shader colors'); }
  else commitSoon();
}
for (const id of ['#styleEditor', '#inspector']) { $(id).addEventListener('input', onShaderCfg); $(id).addEventListener('change', e => { if (['custom', 'mouse'].includes(e.target.dataset.scfg)) onShaderCfg(e); }); }
