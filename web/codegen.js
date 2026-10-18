// Code generation for C++, Python (imgui-bundle / pyimgui), C# (ImGui.NET) and Rust (imgui-rs).
import { DEFS, lines, shown, ICONS_CP } from './widgets.js';
import { SHADER_PARAMS } from './shaders.js';
import { STYLE_VARS, COLORS } from './themes.js';

// 1.MM.P becomes 10000 + MM*100 + P
export const VERSIONS = [['1.93.0', 19300], ['1.92.9', 19209], ['1.91.9', 19109], ['1.90.9', 19009], ['1.89.9', 18909], ['1.88', 18800]];
export const LANGS = {
  cpp: { name: 'C++ (Dear ImGui)', ext: 'cpp', note: 'Compile-tested with MSVC against Dear ImGui 1.88 – 1.93 and the docking branch.', backends: { none: 'UI functions only', dx11: 'Win32 + DirectX 11 (shader-ready)', glfw: 'GLFW + OpenGL3' } },
  'py-bundle': { name: 'Python (imgui-bundle)', ext: 'py', note: 'Pick the ImGui version your imgui-bundle wheel binds (1.92.x wheels = 1.92.9). Plots need numpy.', backends: { none: 'UI function only', immapp: 'immapp.run() app' } },
  'py-imgui': { name: 'Python (pyimgui)', ext: 'py', note: 'pyimgui 2.0 binds Dear ImGui 1.82 and does not build on Python 3.12+. Prefer imgui-bundle for new projects.', backends: { none: 'UI function only', glfw: 'GLFW + OpenGL app' } },
  csharp: { name: 'C# (ImGui.NET)', ext: 'cs', note: 'ImGui.NET 1.91.6 (latest NuGet) matches the 1.91.9 setting.', backends: { none: 'UI class' } },
  rust: { name: 'Rust (imgui-rs)', ext: 'rs', note: 'Targets imgui-rs 0.12 (Dear ImGui 1.89); style colors use 1.89 names.', backends: { none: 'UI module' } },
};

const snake = s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/([A-Z])([A-Z][a-z])/g, '$1_$2').toLowerCase();
const upper = s => snake(s).toUpperCase();
const ident = s => (String(s || '').replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'v');
// Per-generation context (set by generate/snippet)
let STR_MODE = 'cpp', NODES = new Map(), ASSETS = {}, OPTS = {};
const ICON_TOKEN = /\{icon:([A-Z0-9_]+)\}/g;
const lit = t => '"' + t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';
// String literal; {icon:NAME} tokens become ICON_FA_NAME macros in C++ and \u escapes elsewhere.
function cstr(s) {
  s = String(s ?? '');
  if (!/\{icon:[A-Z0-9_]+\}/.test(s)) return lit(s);
  if (STR_MODE === 'cpp') {
    const out = []; let last = 0;
    for (const m of s.matchAll(ICON_TOKEN)) { if (m.index > last) out.push(lit(s.slice(last, m.index))); out.push('ICON_FA_' + m[1]); last = m.index + m[0].length; }
    if (last < s.length) out.push(lit(s.slice(last)));
    return out.join(' ');
  }
  return lit(s).replace(ICON_TOKEN, (m, n) => { const cp = ICONS_CP[n]; if (!cp) return m; const h = cp.toString(16); return STR_MODE === 'rs' ? `\\u{${h}}` : `\\u${h.padStart(4, '0')}`; });
}
export const usesIcons = project => /\{icon:[A-Z0-9_]+\}/.test(JSON.stringify(project.windows)) || JSON.stringify(project.windows).includes('"type":"Icon"');
// Selectable/Button "Opens page" link becomes { v: page variable, i: page index }
function link(p) { if (!p.link) return null; const [id, i] = String(p.link).split(':'); const pg = NODES.get(id); return pg?.props.var ? { v: pg.props.var, i: +i | 0 } : null; }
export function assetFile(id) {
  const a = ASSETS[id]; if (!a) return null;
  const ext = (a.mime || '').split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const base = String(a.name || 'image').replace(/\.[a-z0-9]+$/i, '').replace(/[^A-Za-z0-9_-]+/g, '_') || 'image';
  return base + '.' + ext;
}
// Embedded image bytes (opts.assetBytes[id] holds a Uint8Array). Missing bytes fall back to a preview placeholder.
const embedOn = () => OPTS.embedAssets !== false;
const embedName = id => 'asset_' + ident(assetFile(id)).toLowerCase();
function bytesOf(id) { return OPTS.assetBytes?.[id] || null; }
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function cppByteArray(id) {
  const b = bytesOf(id);
  if (!b) return `static const unsigned char ${embedName(id)}[] = { 0x00 }; // preview only: the image bytes are written when you download / export`;
  const rows = []; for (let i = 0; i < b.length; i += 20) rows.push('    ' + Array.from(b.subarray(i, i + 20), x => '0x' + x.toString(16).padStart(2, '0')).join(','));
  return `// ${assetFile(id)} (${b.length} bytes)\nstatic const unsigned char ${embedName(id)}[] = {\n${rows.join(',\n')}\n};`;
}
const b64Of = id => bytesOf(id) ? b64(bytesOf(id)) : '';
const texOf = (p) => p.asset && ASSETS[p.asset] ? 'tex_' + ident(assetFile(p.asset).replace(/\.\w+$/, '')).toLowerCase() : ident(p.texture);
const norm = n => n.type === 'Icon' ? { ...n, type: 'TextColored', props: { ...n.props, text: `{icon:${n.props.icon}}` } } : n;
export function bgTypeOf(w) { const t = w.props.bgType; return t && t !== 'default' ? t : (w.props.shader ? 'shader' : 'default'); }
// replace @@EVT@@ markers (or wrap a single call) with the widget's custom event code
function finalizeEvents(L, sub, code) {
  code = String(code || '').replace(/\s+$/, '');
  const unit = sub.ind, codeLines = ind => code.split('\n').map(x => x.trim() ? ind + x : '');
  let used = false; const out = [];
  for (const line of sub.l) {
    const m = line.match(/^(\s*)@@EVT(\?)?@@$/);
    if (!m) { out.push(line); continue; }
    if (code) { if (!used) out.push(...codeLines(m[1])); used = true; }
    else if (!m[2]) out.push(m[1] + (L.key === 'py' ? 'pass  # TODO' : '// TODO'));
  }
  if (code && !used) {
    let i = out.length - 1; while (i >= 0 && !out[i].trim()) i--;
    const line = out[i] || '', ind = (line.match(/^\s*/) || [''])[0], inner = ind + unit;
    let m, rep = null;
    if (L.key === 'py') {
      if ((m = line.match(/^\s*_, (.+?) = (imgui\..*)$/))) rep = [`${ind}changed, ${m[1]} = ${m[2]}`, `${ind}if changed:`, ...codeLines(inner)];
      else if ((m = line.match(/^\s*(imgui\.\w+\(.*\))$/))) rep = [`${ind}if ${m[1]}:`, ...codeLines(inner)];
    } else if (L.key === 'rs') {
      if ((m = line.match(/^\s*((?:ui\.|imgui::).*);$/))) rep = [`${ind}if ${m[1]} {`, ...codeLines(inner), `${ind}}`];
    } else if ((m = line.match(/^\s*((?:ImGui::|ImGui\.)\w+\(.*\));$/))) rep = [`${ind}if (${m[1]})`, `${ind}{`, ...codeLines(inner), `${ind}}`];
    if (rep) out.splice(i, 1, ...rep); else out.push(`${ind}${L.key === 'py' ? '#' : '//'} event code:`, ...codeLines(ind));
  }
  sub.l = out;
}
const fnum = x => { x = Number(x) || 0; const s = String(Math.round(x * 1e6) / 1e6); return s.includes('.') || s.includes('e') ? s : s + '.0'; };
const plotVals = n => String(n.props.values).split(',').map(Number).filter(x => !isNaN(x));

// State collection
export function collectState(project) {
  const vars = new Map();
  const add = (name, type, init) => { if (name && !vars.has(name)) vars.set(name, { name, type, init }); };
  const walk = (n) => {
    const d = DEFS[n.type];
    if (n.type === 'Window') { if (n.props.closable) add(winOpenVar(n), 'bool', true); }
    else if (d?.value && n.props.var) {
      if (n.type === 'ProgressBar' && !n.props.animate) { /* static */ }
      else if (n.type === 'MenuItem' && !n.props.checkable) { /* plain */ }
      else add(n.props.var, d.value.type, n.props[d.value.k || 'value']);
    }
    (n.children || []).forEach(walk);
  };
  project.windows.forEach(walk);
  return [...vars.values()];
}
export const winOpenVar = w => 'show_' + ident(w.props.title.split('#')[0]).toLowerCase().replace(/^_+|_+$/g, '') ;
export function usedShaders(project) {
  const s = new Set();
  const walk = n => { if (n.type === 'Window' && bgTypeOf(n) === 'shader' && n.props.shader) s.add(n.props.shader); if (n.type === 'Shader') s.add(n.props.shader); (n.children || []).forEach(walk); };
  project.windows.forEach(walk);
  return [...s];
}

// Shared emit scaffolding
class Out {
  constructor(indentStr = '    ') { this.l = []; this.d = 0; this.ind = indentStr; }
  line(s = '') { this.l.push(s ? this.ind.repeat(this.d) + s : ''); return this; }
  in() { this.d++; return this; } out() { this.d--; return this; }
  toString() { return this.l.join('\n'); }
}
function colorName(name, ver, docking) {
  const c = COLORS.find(x => x[0] === name); if (!c) return null;
  const [, minVer, oldName, dockOnly] = c;
  if (dockOnly && !docking) return null;
  if (minVer && ver < minVer) return oldName || null;
  return name;
}
function styleDiff(style, ver = 99999) {
  const out = [];
  for (const [n, kind, , , , minVer] of STYLE_VARS) if (!minVer || ver >= minVer) out.push([n, kind, style.vars[n]]);
  return out;
}

// Common item wrapper: comment, cursor, same line, disabled, width, item, tooltip.
function wrap(L, o, n, inAbs, emitItem) {
  const p = n.props;
  if (p.comment) L.comment(o, p.comment);
  if (inAbs) L.cursor(o, p.x | 0, p.y | 0);
  else if (p.sameLine) L.sameLine(o, p.sameLineOffset);
  if (p.disabled) L.beginDisabled(o);
  if (p.width && (DEFS[n.type]?.frame || n.type === 'Combo')) L.itemWidth(o, p.width);
  const sub = new Out(o.ind); sub.d = o.d;
  emitItem(sub);
  finalizeEvents(L, sub, (p.onEvent || {})[L.key]);
  o.l.push(...sub.l);
  if (p.tooltip) L.tooltip(o, p.tooltip);
  if (p.disabled) L.endDisabled(o);
}

function emitChildren(L, o, nodes, inAbs = false) {
  for (const n of nodes) {
    if (n.props?.hidden) continue;
    if (n.type === 'MenuBar') continue; // emitted right after Begin
    try { wrap(L, o, n, inAbs, t => L.item(t, norm(n))); }
    catch (e) { o.line(`${L.key === 'py' ? '#' : '//'} [ImGui Designer] could not generate ${n.type} (${n.id}): ${e.message}`); }
  }
}

// C++
function cppLang(opts) {
  const V = opts.version;
  const v2 = a => `ImVec2(${fnum(a[0])}f, ${fnum(a[1])}f)`.replace(/\.0f/g, '.0f');
  const flags = (prefix, list, extra = []) => {
    const all = [...(list || []), ...extra].filter(f => !(f === 'NoDocking' && !opts.docking));
    return all.length ? all.map(f => `${prefix}_${f}`).join(' | ') : '0';
  };
  const f = x => fnum(x) + 'f';
  const childBorder = b => V >= 19000 ? (b ? (V >= 19101 ? 'ImGuiChildFlags_Borders' : 'ImGuiChildFlags_Border') : 'ImGuiChildFlags_None') : (b ? 'true' : 'false');
  const tex = s => `(ImTextureID)(intptr_t)${s}`;
  const L = {
    key: 'cpp',
    comment: (o, c) => c.split('\n').forEach(x => o.line('// ' + x)),
    cursor: (o, x, y) => o.line(`ImGui::SetCursorPos(${v2([x, y])});`),
    sameLine: (o, off) => o.line(off ? `ImGui::SameLine(${f(off)});` : 'ImGui::SameLine();'),
    beginDisabled: o => o.line('ImGui::BeginDisabled();'), endDisabled: o => o.line('ImGui::EndDisabled();'),
    itemWidth: (o, w) => o.line(`ImGui::SetNextItemWidth(${f(w)});`),
    tooltip: (o, t) => o.line(V >= 18907 ? `ImGui::SetItemTooltip(${cstr(t)});` : `if (ImGui::IsItemHovered()) ImGui::SetTooltip(${cstr(t)});`),
    item(o, n) {
      const p = n.props, l = cstr(p.label), r = '&' + p.var;
      const block = (head, body, tail) => { o.line(head ? head + ' {' : '{').in(); body(); if (tail) o.line(tail); o.out().line('}'); };
      switch (n.type) {
        case 'Text': return o.line(`ImGui::TextUnformatted(${cstr(p.text)});`);
        case 'TextColored': return o.line(`ImGui::TextColored(ImVec4(${p.color.map(f).join(', ')}), "%s", ${cstr(p.text)});`);
        case 'TextWrapped': return o.line(`ImGui::TextWrapped("%s", ${cstr(p.text)});`);
        case 'TextDisabled': return o.line(`ImGui::TextDisabled("%s", ${cstr(p.text)});`);
        case 'BulletText': return o.line(`ImGui::BulletText("%s", ${cstr(p.text)});`);
        case 'LabelText': return o.line(`ImGui::LabelText(${l}, "%s", ${cstr(p.text)});`);
        case 'SeparatorText': return V >= 18903 ? o.line(`ImGui::SeparatorText(${l});`) : (o.line('ImGui::Separator();'), o.line(`ImGui::TextUnformatted(${l});`));
        case 'TextLink':
          if (V < 19100) return o.line(`ImGui::TextUnformatted(${l}); // TextLink needs 1.91+`);
          return p.url ? o.line(`ImGui::TextLinkOpenURL(${l}, ${cstr(p.url)});`) : block(`if (ImGui::TextLink(${l}))`, () => o.line('@@EVT@@'));
        case 'Button': return block(`if (ImGui::Button(${l}${p.size[0] || p.size[1] ? ', ' + v2(p.size) : ''}))`, () => { const k = link(p); if (k) o.line(`${k.v} = ${k.i};`); o.line(k ? '@@EVT?@@' : '@@EVT@@'); });
        case 'SmallButton': return block(`if (ImGui::SmallButton(${l}))`, () => o.line('@@EVT@@'));
        case 'ArrowButton': return block(`if (ImGui::ArrowButton(${l}, ImGuiDir_${p.dir}))`, () => o.line('@@EVT@@'));
        case 'Checkbox': return o.line(`ImGui::Checkbox(${l}, ${r});`);
        case 'RadioButton': return o.line(`ImGui::RadioButton(${l}, ${r}, ${p.option | 0});`);
        case 'Selectable': { const k = link(p); return k ? block(`if (ImGui::Selectable(${l}, ${k.v} == ${k.i}))`, () => { o.line(`${k.v} = ${k.i};`); o.line('@@EVT?@@'); }) : o.line(`ImGui::Selectable(${l}, ${r});`); }
        case 'InputText': return p.hint
          ? o.line(`ImGui::InputTextWithHint(${l}, ${cstr(p.hint)}, ${p.var}, IM_ARRAYSIZE(${p.var}), ${flags('ImGuiInputTextFlags', p.flags)});`)
          : o.line(`ImGui::InputText(${l}, ${p.var}, IM_ARRAYSIZE(${p.var}), ${flags('ImGuiInputTextFlags', p.flags)});`);
        case 'InputTextMultiline': return o.line(`ImGui::InputTextMultiline(${l}, ${p.var}, IM_ARRAYSIZE(${p.var}), ${v2(p.size)}, ${flags('ImGuiInputTextFlags', p.flags)});`);
        case 'InputInt': return o.line(`ImGui::InputInt(${l}, ${r}, ${p.step | 0});`);
        case 'InputFloat': return o.line(`ImGui::InputFloat(${l}, ${r}, ${f(p.step)}, 0.0f, ${cstr(p.format)});`);
        case 'SliderFloat': return o.line(`ImGui::SliderFloat(${l}, ${r}, ${f(p.min)}, ${f(p.max)}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('ImGuiSliderFlags', p.flags) : ''});`);
        case 'SliderInt': return o.line(`ImGui::SliderInt(${l}, ${r}, ${p.min | 0}, ${p.max | 0}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('ImGuiSliderFlags', p.flags) : ''});`);
        case 'SliderAngle': return o.line(`ImGui::SliderAngle(${l}, ${r}, ${f(p.min)}, ${f(p.max)});`);
        case 'DragFloat': return o.line(`ImGui::DragFloat(${l}, ${r}, ${f(p.speed)}, ${f(p.min)}, ${f(p.max)}, ${cstr(p.format)});`);
        case 'DragInt': return o.line(`ImGui::DragInt(${l}, ${r}, ${f(p.speed)}, ${p.min | 0}, ${p.max | 0});`);
        case 'Combo': case 'ListBox': {
          const items = lines(p.items), arr = `${ident(p.var)}_items`;
          o.line(`static const char* ${arr}[] = { ${items.map(cstr).join(', ')} };`);
          return n.type === 'Combo' ? o.line(`ImGui::Combo(${l}, ${r}, ${arr}, IM_ARRAYSIZE(${arr}));`)
            : o.line(`ImGui::ListBox(${l}, ${r}, ${arr}, IM_ARRAYSIZE(${arr}), ${p.height | 0});`);
        }
        case 'ColorEdit3': case 'ColorEdit4': case 'ColorPicker4':
          return o.line(`ImGui::${n.type}(${l}, ${p.var}${p.flags?.length ? ', ' + flags('ImGuiColorEditFlags', p.flags) : ''});`);
        case 'ProgressBar': return o.line(`ImGui::ProgressBar(${p.animate ? p.var : f(p.fraction)}, ${v2(p.size)}${p.overlay ? ', ' + cstr(p.overlay) : ''});`);
        case 'PlotLines': case 'PlotHistogram': {
          const vals = plotVals(n), arr = `plot_${n.id}`;
          o.line(`static const float ${arr}[] = { ${vals.map(f).join(', ')} };`);
          return o.line(`ImGui::${n.type}(${l}, ${arr}, IM_ARRAYSIZE(${arr}), 0, ${p.overlay ? cstr(p.overlay) : 'nullptr'}, FLT_MAX, FLT_MAX, ImVec2(0.0f, ${f(p.height)}));`);
        }
        case 'Image': return o.line(`ImGui::Image(${texOf(p)}, ${v2(p.size)});`);
        case 'Shader': {
          const s = `s_${ident(p.shader).toLowerCase()}_${n.id}`;
          return block('', () => {
            o.line(`static shader::${p.shader} ${s};`); shaderCfg(o, s, p.shader, p);
            o.line(`ImVec2 avail = ImGui::GetContentRegionAvail();`);
            o.line(`ImVec2 size(${p.size[0] < 0 ? 'avail.x' : f(p.size[0] || 64)}, ${p.size[1] < 0 ? 'avail.y' : f(p.size[1] || 64)});`);
            o.line(`${s}.Update(ImGui::GetIO().DeltaTime, size, ImGui::GetCursorScreenPos());`);
            o.line(`ImGui::Image(${tex(s + '.outputFBO.srv')}, size);`);
          });
        }
        case 'Separator': return o.line('ImGui::Separator();');
        case 'Spacing': for (let i = 0; i < Math.max(1, p.count | 0); i++) o.line('ImGui::Spacing();'); return;
        case 'NewLine': return o.line('ImGui::NewLine();');
        case 'Dummy': return o.line(`ImGui::Dummy(${v2(p.size)});`);
        case 'Group': o.line('ImGui::BeginGroup();'); emitChildren(L, o, n.children); return o.line('ImGui::EndGroup();');
        case 'Indent': o.line(p.amount ? `ImGui::Indent(${f(p.amount)});` : 'ImGui::Indent();'); emitChildren(L, o, n.children); return o.line(p.amount ? `ImGui::Unindent(${f(p.amount)});` : 'ImGui::Unindent();');
        case 'Child':
          o.line(`if (ImGui::BeginChild(${l}, ${v2(p.size)}, ${childBorder(p.border)}, ${flags('ImGuiWindowFlags', p.flags)})) {`).in();
          emitChildren(L, o, n.children); o.out().line('}'); return o.line('ImGui::EndChild();');
        case 'CollapsingHeader': return block(`if (ImGui::CollapsingHeader(${l}${p.defaultOpen ? ', ImGuiTreeNodeFlags_DefaultOpen' : ''}))`, () => emitChildren(L, o, n.children));
        case 'TreeNode': return block(p.flags?.length ? `if (ImGui::TreeNodeEx(${l}, ${flags('ImGuiTreeNodeFlags', p.flags)}))` : `if (ImGui::TreeNode(${l}))`, () => emitChildren(L, o, n.children), 'ImGui::TreePop();');
        case 'TabBar': return block(`if (ImGui::BeginTabBar(${l}${p.flags?.length ? ', ' + flags('ImGuiTabBarFlags', p.flags) : ''}))`, () => {
          for (const t of n.children) block(`if (ImGui::BeginTabItem(${cstr(t.props.label)}))`, () => emitChildren(L, o, t.children), 'ImGui::EndTabItem();');
        }, 'ImGui::EndTabBar();');
        case 'Table': {
          const cols = Math.max(1, p.columns | 0), hs = lines(p.headers);
          return block(`if (ImGui::BeginTable(${l}, ${cols}${p.flags?.length ? ', ' + flags('ImGuiTableFlags', p.flags) : ''}))`, () => {
            if (hs.length) { for (let i = 0; i < cols; i++) o.line(`ImGui::TableSetupColumn(${cstr(hs[i] ?? '')});`); o.line('ImGui::TableHeadersRow();'); }
            for (const k of n.children) { if (k.props.hidden) continue; o.line('ImGui::TableNextColumn();'); wrap(L, o, { ...k, props: { ...k.props, sameLine: false } }, false, t => L.item(t, norm(k))); }
          }, 'ImGui::EndTable();');
        }
        case 'Menu': return block(`if (ImGui::BeginMenu(${l}))`, () => emitChildren(L, o, n.children), 'ImGui::EndMenu();');
        case 'MenuItem': return p.checkable ? o.line(`ImGui::MenuItem(${l}, ${p.shortcut ? cstr(p.shortcut) : 'nullptr'}, ${r});`)
          : block(`if (ImGui::MenuItem(${l}${p.shortcut ? ', ' + cstr(p.shortcut) : ''}))`, () => o.line('@@EVT@@'));
        case 'Pages': o.line('ImGui::BeginGroup();'); n.children.forEach((pg, i) => { o.line(`${i ? 'else ' : ''}if (${p.var} == ${i}) // ${shown(pg.props.label)}`).line('{').in(); emitChildren(L, o, pg.children); o.out().line('}'); }); return o.line('ImGui::EndGroup();');
        case 'CustomCode': { const c = String((p.code || {})[L.key] || '').replace(/\s+$/, ''); if (!c) return o.line(`// custom code "${p.label}" has nothing for this language`); c.split('\n').forEach(x => o.line(x)); return; }
        default: return o.line(`// unsupported widget ${n.type}`);
      }
    },
  };
  return L;
}

function genCpp(project, opts) {
  const L = cppLang(opts), V = opts.version, state = collectState(project), shaders = usedShaders(project);
  const fn = opts.fnName || 'RenderUI';
  const o = new Out();
  o.line(`// Generated by ImGui Designer for Dear ImGui ${opts.versionName}${opts.docking ? ' (docking)' : ''}`);
  o.line('#include "imgui.h"');
  const icons = usesIcons(project), assets = usedAssets(project), loader = assets.length && (opts.backend === 'dx11' || opts.backend === 'glfw');
  const embed = assets.length && embedOn();
  if (icons) o.line('#include "IconsFontAwesome6.h"');
  if (embed) o.line('#include "assets_embedded.h"');
  if (shaders.length || loader) o.line('#include <cstdint>');
  const baked = shaders.filter(n => OPTS.shaderSources?.[n]);
  for (const s of shaders) if (!baked.includes(s)) o.line(`#include "shaders/${s}.h"`);
  if (baked.length) {
    o.line().line('// ======================================================================================')
      .line('// Shaders, baked in by ImGui Designer: no shaders/ folder needed. DirectX 11; needs the')
      .line('// g_pd3dDevice / g_pd3dDeviceContext globals (the DX11 main.cpp provides them).')
      .line('// Based on React Bits backgrounds by David Haz (https://reactbits.dev), ported to HLSL.')
      .line('// License: CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/): non-commercial use, keep this credit.')
      .line('// ======================================================================================');
    for (const n of baked) o.l.push('', `// ---- ${n}`, OPTS.shaderSources[n].replace(/^s*#pragma onces*$/m, '').trim());
    o.line().line('// ======================================================================================');
  }
  o.line('#include <cfloat>').line();
  if (custom(project, 'cpp', 'head')) o.line('// ---- custom code').l.push(custom(project, 'cpp', 'head')), o.line();
  const texs = textureVars(project);
  if (texs.length) { for (const t of texs) o.line(`ImTextureID ${t} = (ImTextureID)0;${loader ? '' : ' // TODO: assign your texture'}`); o.line(); }
  if (loader) o.l.push(opts.backend === 'dx11' ? CPP_LOADER_DX11 : CPP_LOADER_GL, '');
  if (assets.length) {
    o.line(embed ? '// Creates textures from the images embedded in assets_embedded.h (call once after the renderer backend is initialised)' : '// Loads assets/ images (call once after the renderer backend is initialised)').line('void LoadAssets()').line('{').in();
    if (!loader) o.line('// Pick the DX11 or GLFW boilerplate to get a texture loader, or load these yourself:');
    for (const a of assets) o.line(embed ? `${loader ? '' : '// '}LoadTextureFromMemory(${embedName(a)}, sizeof(${embedName(a)}), &${texOf({ asset: a })}, nullptr, nullptr);`
      : `${loader ? '' : '// '}LoadTextureFromFile("assets/${assetFile(a)}", &${texOf({ asset: a })}, nullptr, nullptr);`);
    o.out().line('}').line();
  }
  if (icons) {
    o.line('// Default font + merged Font Awesome 6 icons (fonts/fa-solid-900.ttf next to the executable)').line('void LoadFonts()').line('{').in()
      .line('ImGuiIO& io = ImGui::GetIO();').line('io.Fonts->AddFontDefault();').line('static const ImWchar icon_ranges[] = { ICON_MIN_FA, ICON_MAX_16_FA, 0 };')
      .line('ImFontConfig cfg;').line('cfg.MergeMode = true;').line('cfg.PixelSnapH = true;').line(V >= 19200 ? '// (1.92+: glyph advance/offset options need an explicit size, so none are set)' : 'cfg.GlyphMinAdvanceX = 13.0f;')
      .line(`io.Fonts->AddFontFromFileTTF("fonts/" FONT_ICON_FILE_NAME_FAS, ${V >= 19200 ? '0.0f' : '13.0f'}, &cfg, icon_ranges);${V >= 19200 ? ' // size 0 matches the default font' : ''}`).out().line('}').line();
  }
  if (opts.includeStyle) {
    o.line(`void ${opts.styleFn || 'ApplyStyle'}()`).line('{').in();
    o.line('ImGuiStyle& style = ImGui::GetStyle();');
    for (const [n, k, val] of styleDiff(project.style, V)) o.line(k === 'v' ? `style.${n} = ImVec2(${fnum(val[0])}f, ${fnum(val[1])}f);` : `style.${n} = ${fnum(val)}f;`);
    o.line().line('ImVec4* colors = style.Colors;');
    for (const [name, c] of Object.entries(project.style.colors)) {
      const cn = colorName(name, V, opts.docking); if (cn) o.line(`colors[ImGuiCol_${cn}] = ImVec4(${c.map(x => fnum(x) + 'f').join(', ')});`);
    }
    o.out().line('}').line();
  }
  o.line(`void ${fn}()`).line('{').in();
  if (state.length) {
    for (const s of state) {
      const i = s.init;
      const decl = {
        bool: () => `static bool ${s.name} = ${i ? 'true' : 'false'};`, int: () => `static int ${s.name} = ${i | 0};`,
        float: () => `static float ${s.name} = ${fnum(i)}f;`,
        str: () => `static char ${s.name}[${Math.max(16, findBuf(project, s.name))}] = ${cstr(i)};`,
        col3: () => `static float ${s.name}[3] = { ${i.slice(0, 3).map(x => fnum(x) + 'f').join(', ')} };`,
        col4: () => `static float ${s.name}[4] = { ${i.slice(0, 4).map(x => fnum(x) + 'f').join(', ')} };`,
      }[s.type]();
      o.line(decl);
    }
    o.line();
  }
  if (custom(project, 'cpp', 'begin')) { custom(project, 'cpp', 'begin').split('\n').forEach(x => o.line(x)); o.line(); }
  for (const w of project.windows) {
    if (w.props.hidden) continue;
    const p = w.props, abs = p.layout === 'absolute';
    if (p.comment) L.comment(o, p.comment);
    o.line(`// ---- ${shown(p.title)}`);
    if (p.closable) o.line(`if (${winOpenVar(w)})`).line('{').in();
    o.line(`ImGui::SetNextWindowPos(ImVec2(${fnum(p.x)}f, ${fnum(p.y)}f), ImGuiCond_${p.cond});`);
    if (!p.flags.includes('AlwaysAutoResize')) o.line(`ImGui::SetNextWindowSize(ImVec2(${fnum(p.w)}f, ${fnum(p.h)}f), ImGuiCond_${p.cond});`);
    if (p.bgAlpha >= 0) o.line(`ImGui::SetNextWindowBgAlpha(${fnum(p.bgAlpha)}f);`);
    const menu = w.children.find(c => c.type === 'MenuBar');
    const fl = [...p.flags, ...(menu ? ['MenuBar'] : [])].filter(f => !(f === 'NoDocking' && !opts.docking));
    const flStr = fl.length ? fl.map(f => 'ImGuiWindowFlags_' + f).join(' | ') : '0';
    o.line(`if (ImGui::Begin(${cstr(p.title)}, ${p.closable ? '&' + winOpenVar(w) : 'nullptr'}, ${flStr}))`).line('{').in();
    const bgt = bgTypeOf(w);
    if (bgt !== 'default') {
      const bars = bgRect(L, w), u32 = c => `ImGui::GetColorU32(ImVec4(${c.map(x => fnum(x) + 'f').join(', ')}))`;
      o.line('{').in().line(`// ${bgt === 'shader' ? p.shader + ' shader' : bgt} background (content area)`);
      o.line('ImDrawList* dl = ImGui::GetWindowDrawList();');
      o.line(`ImVec2 p = ImGui::GetWindowPos(), sz = ImGui::GetWindowSize();`);
      o.line(`ImVec2 p0(p.x, p.y${bars ? ` + ImGui::GetFrameHeight()${bars > 1 ? ' * 2.0f' : ''}` : ''}), p1(p.x + sz.x, p.y + sz.y);`);
      if (bgt === 'color') o.line(`dl->AddRectFilled(p0, p1, ${u32(p.bgColor)}, ImGui::GetStyle().WindowRounding, ImDrawFlags_RoundCornersBottom);`);
      if (bgt === 'gradient') { const [a, b] = [u32(p.bgColor), u32(p.bgColor2)]; o.line(p.bgDir === 'horizontal' ? `dl->AddRectFilledMultiColor(p0, p1, ${a}, ${b}, ${b}, ${a});` : `dl->AddRectFilledMultiColor(p0, p1, ${a}, ${a}, ${b}, ${b});`); }
      if (bgt === 'image') o.line(`dl->AddImage(${texOf({ asset: p.bgImage, texture: 'bg_texture' })}, p0, p1, ImVec2(0, 0), ImVec2(1, 1), IM_COL32(255, 255, 255, ${Math.round((p.bgImageOpacity ?? 1) * 255)}));`);
      if (bgt === 'shader') {
        const s = `s_bg_${w.id}`;
        o.line(`static shader::${p.shader} ${s};`); shaderCfg(o, s, p.shader, p); o.line(`ImVec2 bsz(p1.x - p0.x, p1.y - p0.y);`).line(`${s}.Update(ImGui::GetIO().DeltaTime, bsz, p0);`);
        o.line(`dl->AddImage((ImTextureID)(intptr_t)${s}.outputFBO.srv, p0, p1, ImVec2(0, 0), ImVec2(1, 1), IM_COL32(255, 255, 255, ${Math.round((p.shaderOpacity ?? 1) * 255)}));`);
      }
      o.out().line('}');
    }
    if (menu) {
      o.line('if (ImGui::BeginMenuBar())').line('{').in();
      emitChildren(L, o, menu.children); o.line('ImGui::EndMenuBar();').out().line('}');
    }
    emitChildren(L, o, w.children, abs);
    o.out().line('}').line('ImGui::End();');
    if (p.closable) o.out().line('}');
    o.line();
  }
  if (custom(project, 'cpp', 'end')) custom(project, 'cpp', 'end').split('\n').forEach(x => o.line(x));
  o.out().line('}');
  const files = { 'ui.cpp': o.toString(), 'ui.h': `#pragma once\n\n${opts.includeStyle ? `void ${opts.styleFn || 'ApplyStyle'}();\n` : ''}${icons ? 'void LoadFonts();\n' : ''}${assets.length ? 'void LoadAssets();\n' : ''}void ${fn}();\n` };
  if (embed) files['assets_embedded.h'] = `#pragma once\n// Generated by ImGui Designer: images embedded as encoded bytes (decoded by stb_image at startup).\n\n${assets.map(cppByteArray).join('\n\n')}\n`;
  if (opts.backend === 'dx11') files['main.cpp'] = cppMainDx11(project, opts);
  if (opts.backend === 'glfw') files['main.cpp'] = cppMainGlfw(project, opts);
  if (shaders.length && opts.backend === 'glfw') files['ui.cpp'] = '// WARNING: the bundled shaders are DirectX 11 only; pick the DX11 backend to use them.\n' + files['ui.cpp'];
  const vendor = {}; if (icons) { vendor['IconsFontAwesome6.h'] = 'IconsFontAwesome6.h'; vendor['fonts/fa-solid-900.ttf'] = 'fa-solid-900.ttf'; vendor['fonts/LICENSE-fontawesome.txt'] = 'LICENSE-fontawesome.txt'; } if (loader) vendor['stb_image.h'] = 'stb_image.h';
  return { files, main: 'ui.cpp', shaders: opts.backend === 'glfw' ? [] : shaders.filter(n => !OPTS.shaderSources?.[n]), vendor, assets: embed ? {} : Object.fromEntries(assets.map(a => ['assets/' + assetFile(a), a])) };
}
// Per-instance shader settings from the window / Shader widget props.
function shaderCfg(o, inst, name, p) {
  const spec = SHADER_PARAMS[name] || {};
  if (spec.mouse && p.shaderMouse === false) o.line(`${inst}.mouseInteractive = false;`);
  if (!p.shaderCustom) return;
  (spec.colors || []).forEach((hex, i) => { const c = p.shaderColors?.[i]; if (Array.isArray(c)) o.line(`${inst}.color${i} = ImVec4(${[0, 1, 2, 3].map(k => fnum(c[k] ?? 1) + 'f').join(', ')});`); });
  if ('hue' in spec && isFinite(p.shaderHue)) o.line(`${inst}.hue = ${fnum(p.shaderHue)}f;`);
  if ('sat' in spec && isFinite(p.shaderSat)) o.line(`${inst}.saturation = ${fnum(p.shaderSat)}f;`);
}
function textureVars(project) {
  const s = new Set(); const walk = n => { if (n.type === 'Image') s.add(texOf(n.props)); if (n.type === 'Window' && bgTypeOf(n) === 'image') s.add(texOf({ asset: n.props.bgImage, texture: 'bg_texture' })); (n.children || []).forEach(walk); }; project.windows.forEach(walk); return [...s];
}
export function usedAssets(project) {
  const s = new Set(); const walk = n => { if (n.type === 'Image' && ASSETS[n.props.asset]) s.add(n.props.asset); if (n.type === 'Window' && bgTypeOf(n) === 'image' && ASSETS[n.props.bgImage]) s.add(n.props.bgImage); (n.children || []).forEach(walk); }; project.windows.forEach(walk); return [...s];
}
// Content-area rect of the current window (below title + menu bar) in each language
function bgRect(L, w) {
  const bars = (w.props.flags.includes('NoTitleBar') ? 0 : 1) + (w.children.some(c => c.type === 'MenuBar') ? 1 : 0);
  return bars;
}
function custom(project, key, part) { return String(project.custom?.[key]?.[part] || '').replace(/\s+$/, ''); }
function findBuf(project, name) {
  let b = 256; const walk = n => { if (n.props?.var === name && n.props.bufSize) b = n.props.bufSize; (n.children || []).forEach(walk); };
  project.windows.forEach(walk); return b;
}

const CPP_LOADER_COMMON = `static bool LoadTextureFromMemory(const void* data, size_t size, ImTextureID* out_tex, int* out_w, int* out_h)
{
    int w = 0, h = 0;
    unsigned char* pixels = stbi_load_from_memory((const unsigned char*)data, (int)size, &w, &h, nullptr, 4);
    if (!pixels) return false;
    bool ok = UploadTextureRGBA(pixels, w, h, out_tex);
    stbi_image_free(pixels);
    if (out_w) *out_w = w;
    if (out_h) *out_h = h;
    return ok;
}
static bool LoadTextureFromFile(const char* file, ImTextureID* out_tex, int* out_w, int* out_h)
{
    int w = 0, h = 0;
    unsigned char* pixels = stbi_load(file, &w, &h, nullptr, 4);
    if (!pixels) return false;
    bool ok = UploadTextureRGBA(pixels, w, h, out_tex);
    stbi_image_free(pixels);
    if (out_w) *out_w = w;
    if (out_h) *out_h = h;
    return ok;
}`;
const CPP_LOADER_DX11 = `// ---- Texture loading (stb_image + D3D11)
#define STB_IMAGE_IMPLEMENTATION
#include "stb_image.h"
#include <d3d11.h>
extern ID3D11Device* g_pd3dDevice;
static bool UploadTextureRGBA(const unsigned char* pixels, int w, int h, ImTextureID* out_tex)
{
    D3D11_TEXTURE2D_DESC desc = {};
    desc.Width = w; desc.Height = h; desc.MipLevels = 1; desc.ArraySize = 1;
    desc.Format = DXGI_FORMAT_R8G8B8A8_UNORM; desc.SampleDesc.Count = 1;
    desc.Usage = D3D11_USAGE_DEFAULT; desc.BindFlags = D3D11_BIND_SHADER_RESOURCE;
    D3D11_SUBRESOURCE_DATA sub = {}; sub.pSysMem = pixels; sub.SysMemPitch = desc.Width * 4;
    ID3D11Texture2D* tex = nullptr;
    g_pd3dDevice->CreateTexture2D(&desc, &sub, &tex);
    if (!tex) return false;
    D3D11_SHADER_RESOURCE_VIEW_DESC srv = {};
    srv.Format = DXGI_FORMAT_R8G8B8A8_UNORM; srv.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D; srv.Texture2D.MipLevels = 1;
    ID3D11ShaderResourceView* view = nullptr;
    g_pd3dDevice->CreateShaderResourceView(tex, &srv, &view);
    tex->Release();
    *out_tex = (ImTextureID)(intptr_t)view;
    return view != nullptr;
}
` + CPP_LOADER_COMMON;
const CPP_LOADER_GL = `// ---- Texture loading (stb_image + OpenGL)
#define STB_IMAGE_IMPLEMENTATION
#include "stb_image.h"
#include <GLFW/glfw3.h>
static bool UploadTextureRGBA(const unsigned char* pixels, int w, int h, ImTextureID* out_tex)
{
    GLuint tex = 0;
    glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D, tex);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, pixels);
    *out_tex = (ImTextureID)(intptr_t)tex;
    return tex != 0;
}
` + CPP_LOADER_COMMON;

function cppMainDx11(project, opts) {
  const fn = opts.fnName || 'RenderUI', st = opts.includeStyle ? `    ${opts.styleFn || 'ApplyStyle'}();\n` : '';
  const dock = opts.docking ? '    io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;\n' : '';
  return `// Win32 + DirectX 11 host (adapted from Dear ImGui's example_win32_directx11).
// Add imgui/*.cpp + backends/imgui_impl_win32.cpp + backends/imgui_impl_dx11.cpp to your project. Link d3d11.lib, d3dcompiler.lib.
#include "imgui.h"
#include "imgui_impl_win32.h"
#include "imgui_impl_dx11.h"
#include <d3d11.h>
#include <tchar.h>
#include "ui.h"

// Not static: the shader headers reference these as extern.
ID3D11Device*            g_pd3dDevice = nullptr;
ID3D11DeviceContext*     g_pd3dDeviceContext = nullptr;
static IDXGISwapChain*   g_pSwapChain = nullptr;
static UINT              g_ResizeWidth = 0, g_ResizeHeight = 0;
ID3D11RenderTargetView*  g_mainRenderTargetView = nullptr; // not static: LiquidEther rebinds it

bool CreateDeviceD3D(HWND hWnd);
void CleanupDeviceD3D();
void CreateRenderTarget();
void CleanupRenderTarget();
LRESULT WINAPI WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam);

int main(int, char**)
{
    WNDCLASSEXW wc = { sizeof(wc), CS_CLASSDC, WndProc, 0L, 0L, GetModuleHandle(nullptr), nullptr, nullptr, nullptr, nullptr, L"ImGuiDesigner", nullptr };
    ::RegisterClassExW(&wc);
    HWND hwnd = ::CreateWindowW(wc.lpszClassName, L${cstr(project.name || 'ImGui App')}, WS_OVERLAPPEDWINDOW, 100, 100, 1280, 800, nullptr, nullptr, wc.hInstance, nullptr);
    if (!CreateDeviceD3D(hwnd)) { CleanupDeviceD3D(); ::UnregisterClassW(wc.lpszClassName, wc.hInstance); return 1; }
    ::ShowWindow(hwnd, SW_SHOWDEFAULT);
    ::UpdateWindow(hwnd);

    IMGUI_CHECKVERSION();
    ImGui::CreateContext();
    ImGuiIO& io = ImGui::GetIO();
    io.ConfigFlags |= ImGuiConfigFlags_NavEnableKeyboard;
${dock}    ImGui::StyleColorsDark();
${st}${usesIcons(project) ? '    LoadFonts();\n' : ''}    ImGui_ImplWin32_Init(hwnd);
    ImGui_ImplDX11_Init(g_pd3dDevice, g_pd3dDeviceContext);
${usedAssets(project).length ? '    LoadAssets();\n' : ''}
    const float clear_color[4] = { 0.08f, 0.08f, 0.10f, 1.00f };
    bool done = false;
    while (!done)
    {
        MSG msg;
        while (::PeekMessage(&msg, nullptr, 0U, 0U, PM_REMOVE))
        {
            ::TranslateMessage(&msg);
            ::DispatchMessage(&msg);
            if (msg.message == WM_QUIT) done = true;
        }
        if (done) break;
        if (g_ResizeWidth != 0 && g_ResizeHeight != 0)
        {
            CleanupRenderTarget();
            g_pSwapChain->ResizeBuffers(0, g_ResizeWidth, g_ResizeHeight, DXGI_FORMAT_UNKNOWN, 0);
            g_ResizeWidth = g_ResizeHeight = 0;
            CreateRenderTarget();
        }

        ImGui_ImplDX11_NewFrame();
        ImGui_ImplWin32_NewFrame();
        ImGui::NewFrame();
${opts.docking ? '        ImGui::DockSpaceOverViewport();\n' : ''}        ${fn}();
        ImGui::Render();

        // Shaders render into their own FBOs during ${fn}(), so always rebind the back buffer here.
        g_pd3dDeviceContext->OMSetRenderTargets(1, &g_mainRenderTargetView, nullptr);
        g_pd3dDeviceContext->ClearRenderTargetView(g_mainRenderTargetView, clear_color);
        ImGui_ImplDX11_RenderDrawData(ImGui::GetDrawData());
        g_pSwapChain->Present(1, 0);
    }

    ImGui_ImplDX11_Shutdown();
    ImGui_ImplWin32_Shutdown();
    ImGui::DestroyContext();
    CleanupDeviceD3D();
    ::DestroyWindow(hwnd);
    ::UnregisterClassW(wc.lpszClassName, wc.hInstance);
    return 0;
}

bool CreateDeviceD3D(HWND hWnd)
{
    DXGI_SWAP_CHAIN_DESC sd;
    ZeroMemory(&sd, sizeof(sd));
    sd.BufferCount = 2;
    sd.BufferDesc.Width = 0;
    sd.BufferDesc.Height = 0;
    sd.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    sd.BufferDesc.RefreshRate.Numerator = 60;
    sd.BufferDesc.RefreshRate.Denominator = 1;
    sd.Flags = DXGI_SWAP_CHAIN_FLAG_ALLOW_MODE_SWITCH;
    sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    sd.OutputWindow = hWnd;
    sd.SampleDesc.Count = 1;
    sd.SampleDesc.Quality = 0;
    sd.Windowed = TRUE;
    sd.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;

    UINT createDeviceFlags = 0;
    D3D_FEATURE_LEVEL featureLevel;
    const D3D_FEATURE_LEVEL featureLevelArray[2] = { D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_10_0 };
    HRESULT res = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, createDeviceFlags, featureLevelArray, 2, D3D11_SDK_VERSION, &sd, &g_pSwapChain, &g_pd3dDevice, &featureLevel, &g_pd3dDeviceContext);
    if (res == DXGI_ERROR_UNSUPPORTED)
        res = D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, createDeviceFlags, featureLevelArray, 2, D3D11_SDK_VERSION, &sd, &g_pSwapChain, &g_pd3dDevice, &featureLevel, &g_pd3dDeviceContext);
    if (res != S_OK) return false;
    CreateRenderTarget();
    return true;
}

void CleanupDeviceD3D()
{
    CleanupRenderTarget();
    if (g_pSwapChain) { g_pSwapChain->Release(); g_pSwapChain = nullptr; }
    if (g_pd3dDeviceContext) { g_pd3dDeviceContext->Release(); g_pd3dDeviceContext = nullptr; }
    if (g_pd3dDevice) { g_pd3dDevice->Release(); g_pd3dDevice = nullptr; }
}

void CreateRenderTarget()
{
    ID3D11Texture2D* pBackBuffer;
    g_pSwapChain->GetBuffer(0, IID_PPV_ARGS(&pBackBuffer));
    g_pd3dDevice->CreateRenderTargetView(pBackBuffer, nullptr, &g_mainRenderTargetView);
    pBackBuffer->Release();
}

void CleanupRenderTarget()
{
    if (g_mainRenderTargetView) { g_mainRenderTargetView->Release(); g_mainRenderTargetView = nullptr; }
}

extern IMGUI_IMPL_API LRESULT ImGui_ImplWin32_WndProcHandler(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam);

LRESULT WINAPI WndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam)
{
    if (ImGui_ImplWin32_WndProcHandler(hWnd, msg, wParam, lParam))
        return true;
    switch (msg)
    {
    case WM_SIZE:
        if (wParam == SIZE_MINIMIZED) return 0;
        g_ResizeWidth = (UINT)LOWORD(lParam);
        g_ResizeHeight = (UINT)HIWORD(lParam);
        return 0;
    case WM_SYSCOMMAND:
        if ((wParam & 0xfff0) == SC_KEYMENU) return 0;
        break;
    case WM_DESTROY:
        ::PostQuitMessage(0);
        return 0;
    }
    return ::DefWindowProcW(hWnd, msg, wParam, lParam);
}
`;
}

function cppMainGlfw(project, opts) {
  const fn = opts.fnName || 'RenderUI', st = opts.includeStyle ? `    ${opts.styleFn || 'ApplyStyle'}();\n` : '';
  return `// GLFW + OpenGL3 host. Add imgui/*.cpp + backends/imgui_impl_glfw.cpp + backends/imgui_impl_opengl3.cpp; link glfw + OpenGL.
#include "imgui.h"
#include "imgui_impl_glfw.h"
#include "imgui_impl_opengl3.h"
#include <GLFW/glfw3.h>
#include <cstdio>
#include "ui.h"

int main(int, char**)
{
    glfwSetErrorCallback([](int e, const char* d) { fprintf(stderr, "GLFW Error %d: %s\\n", e, d); });
    if (!glfwInit()) return 1;
    const char* glsl_version = "#version 130";
    glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 3);
    glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 0);
    GLFWwindow* window = glfwCreateWindow(1280, 800, ${cstr(project.name || 'ImGui App')}, nullptr, nullptr);
    if (!window) return 1;
    glfwMakeContextCurrent(window);
    glfwSwapInterval(1);

    IMGUI_CHECKVERSION();
    ImGui::CreateContext();
    ImGuiIO& io = ImGui::GetIO();
    io.ConfigFlags |= ImGuiConfigFlags_NavEnableKeyboard;
${opts.docking ? '    io.ConfigFlags |= ImGuiConfigFlags_DockingEnable;\n' : ''}    ImGui::StyleColorsDark();
${st}${usesIcons(project) ? '    LoadFonts();\n' : ''}    ImGui_ImplGlfw_InitForOpenGL(window, true);
    ImGui_ImplOpenGL3_Init(glsl_version);
${usedAssets(project).length ? '    LoadAssets();\n' : ''}
    while (!glfwWindowShouldClose(window))
    {
        glfwPollEvents();
        ImGui_ImplOpenGL3_NewFrame();
        ImGui_ImplGlfw_NewFrame();
        ImGui::NewFrame();
${opts.docking ? '        ImGui::DockSpaceOverViewport();\n' : ''}        ${fn}();
        ImGui::Render();
        int w, h;
        glfwGetFramebufferSize(window, &w, &h);
        glViewport(0, 0, w, h);
        glClearColor(0.08f, 0.08f, 0.10f, 1.00f);
        glClear(GL_COLOR_BUFFER_BIT);
        ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());
        glfwSwapBuffers(window);
    }
    ImGui_ImplOpenGL3_Shutdown();
    ImGui_ImplGlfw_Shutdown();
    ImGui::DestroyContext();
    glfwDestroyWindow(window);
    glfwTerminate();
    return 0;
}
`;
}

// Python (imgui-bundle + pyimgui)
function pyLang(opts) {
  const B = opts.lang === 'py-bundle', V = opts.version;
  const v2 = a => B ? `ImVec2(${fnum(a[0])}, ${fnum(a[1])})` : `${fnum(a[0])}, ${fnum(a[1])}`;
  const enumName = (kind, f) => B ? `imgui.${kind}_.${snake(f)}` : `imgui.${{ WindowFlags: 'WINDOW', InputTextFlags: 'INPUT_TEXT', TableFlags: 'TABLE', TreeNodeFlags: 'TREE_NODE', TabBarFlags: 'TAB_BAR', SliderFlags: 'SLIDER_FLAGS', ColorEditFlags: 'COLOR_EDIT' }[kind]}_${upper(f)}`;
  const flags = (kind, list) => (list || []).filter(f => !(f === 'NoDocking' && !opts.docking)).map(f => enumName(kind, f)).join(' | ') || '0';
  const s = name => 's.' + name;
  const pyTex = (asset, v) => (B && opts.backend === 'immapp' && asset && ASSETS[asset]) ? `hello_imgui.im_texture_id_from_asset(${cstr(assetFile(asset))})` : 's.' + v;
  const L = {
    key: 'py',
    comment: (o, c) => c.split('\n').forEach(x => o.line('# ' + x)),
    cursor: (o, x, y) => o.line(B ? `imgui.set_cursor_pos(ImVec2(${fnum(x)}, ${fnum(y)}))` : `imgui.set_cursor_pos((${fnum(x)}, ${fnum(y)}))`),
    sameLine: (o, off) => o.line(off ? `imgui.same_line(${fnum(off)})` : 'imgui.same_line()'),
    beginDisabled: o => o.line(B ? 'imgui.begin_disabled()' : '# (pyimgui has no begin_disabled)'),
    endDisabled: o => o.line(B ? 'imgui.end_disabled()' : '# (end disabled)'),
    itemWidth: (o, w) => o.line(`imgui.set_next_item_width(${fnum(w)})`),
    tooltip: (o, t) => o.line(B && V >= 18907 ? `imgui.set_item_tooltip(${cstr(t)})` : `if imgui.is_item_hovered():\n${o.ind.repeat(o.d + 1)}imgui.set_tooltip(${cstr(t)})`),
    item(o, n) {
      const p = n.props, l = cstr(p.label), r = s(p.var);
      const block = (head, body, tail) => { o.line(head + ':').in(); const before = o.l.length; body(); if (o.l.length === before) o.line('pass'); if (tail) o.line(tail); o.out(); };
      switch (n.type) {
        case 'Text': return o.line(`imgui.text(${cstr(p.text)})`);
        case 'TextColored': return o.line(B ? `imgui.text_colored(ImVec4(${p.color.map(fnum).join(', ')}), ${cstr(p.text)})` : `imgui.text_colored(${cstr(p.text)}, ${p.color.map(fnum).join(', ')})`);
        case 'TextWrapped': return o.line(`imgui.text_wrapped(${cstr(p.text)})`);
        case 'TextDisabled': return o.line(`imgui.text_disabled(${cstr(p.text)})`);
        case 'BulletText': return o.line(`imgui.bullet_text(${cstr(p.text)})`);
        case 'LabelText': return o.line(`imgui.label_text(${l}, ${cstr(p.text)})`);
        case 'SeparatorText': return B && V >= 18903 ? o.line(`imgui.separator_text(${l})`) : (o.line('imgui.separator()'), o.line(`imgui.text(${l})`));
        case 'TextLink':
          if (!B || V < 19100) return o.line(`imgui.text(${l})`);
          return p.url ? o.line(`imgui.text_link_open_url(${l}, ${cstr(p.url)})`) : block(`if imgui.text_link(${l})`, () => o.line('@@EVT@@'));
        case 'Button': return block(`if imgui.button(${l}${p.size[0] || p.size[1] ? ', ' + v2(p.size) : ''})`, () => { const k = link(p); if (k) o.line(`s.${k.v} = ${k.i}`); o.line(k ? '@@EVT?@@' : '@@EVT@@'); });
        case 'SmallButton': return block(`if imgui.small_button(${l})`, () => o.line('@@EVT@@'));
        case 'ArrowButton': return block(`if imgui.arrow_button(${l}, ${B ? `imgui.Dir.${p.dir.toLowerCase()}` : `imgui.DIRECTION_${p.dir.toUpperCase()}`})`, () => o.line('@@EVT@@'));
        case 'Checkbox': return o.line(`_, ${r} = imgui.checkbox(${l}, ${r})`);
        case 'RadioButton': return B ? o.line(`_, ${r} = imgui.radio_button(${l}, ${r}, ${p.option | 0})`)
          : block(`if imgui.radio_button(${l}, ${r} == ${p.option | 0})`, () => o.line(`${r} = ${p.option | 0}`));
        case 'Selectable': { const k = link(p); return k ? block(`if imgui.selectable(${l}, s.${k.v} == ${k.i})[0]`, () => { o.line(`s.${k.v} = ${k.i}`); o.line('@@EVT?@@'); }) : o.line(`_, ${r} = imgui.selectable(${l}, ${r})`); }
        case 'InputText': {
          const fl = p.flags?.length ? ', ' + flags('InputTextFlags', p.flags) : '';
          if (B) return o.line(p.hint ? `_, ${r} = imgui.input_text_with_hint(${l}, ${cstr(p.hint)}, ${r}${fl})` : `_, ${r} = imgui.input_text(${l}, ${r}${fl})`);
          return o.line(p.hint ? `_, ${r} = imgui.input_text_with_hint(${l}, ${cstr(p.hint)}, ${r}, ${p.bufSize | 0}${fl})` : `_, ${r} = imgui.input_text(${l}, ${r}, ${p.bufSize | 0}${fl})`);
        }
        case 'InputTextMultiline': return o.line(B ? `_, ${r} = imgui.input_text_multiline(${l}, ${r}, ${v2(p.size)})` : `_, ${r} = imgui.input_text_multiline(${l}, ${r}, ${p.bufSize | 0}, ${v2(p.size)})`);
        case 'InputInt': return o.line(`_, ${r} = imgui.input_int(${l}, ${r}, ${p.step | 0})`);
        case 'InputFloat': return o.line(`_, ${r} = imgui.input_float(${l}, ${r}, ${fnum(p.step)}, 0.0, ${cstr(p.format)})`);
        case 'SliderFloat': return o.line(`_, ${r} = imgui.slider_float(${l}, ${r}, ${fnum(p.min)}, ${fnum(p.max)}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('SliderFlags', p.flags) : ''})`);
        case 'SliderInt': return o.line(`_, ${r} = imgui.slider_int(${l}, ${r}, ${p.min | 0}, ${p.max | 0}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('SliderFlags', p.flags) : ''})`);
        case 'SliderAngle': return o.line(`_, ${r} = imgui.slider_angle(${l}, ${r}, ${fnum(p.min)}, ${fnum(p.max)})`);
        case 'DragFloat': return o.line(`_, ${r} = imgui.drag_float(${l}, ${r}, ${fnum(p.speed)}, ${fnum(p.min)}, ${fnum(p.max)}, ${cstr(p.format)})`);
        case 'DragInt': return o.line(`_, ${r} = imgui.drag_int(${l}, ${r}, ${fnum(p.speed)}, ${p.min | 0}, ${p.max | 0})`);
        case 'Combo': return o.line(`_, ${r} = imgui.combo(${l}, ${r}, [${lines(p.items).map(cstr).join(', ')}])`);
        case 'ListBox': return o.line(`_, ${r} = imgui.${B ? 'list_box' : 'listbox'}(${l}, ${r}, [${lines(p.items).map(cstr).join(', ')}], ${p.height | 0})`);
        case 'ColorEdit3': case 'ColorEdit4': case 'ColorPicker4': {
          const fn = B ? snake(n.type).replace(/(\D)(\d)/, '$1$2') : (n.type === 'ColorPicker4' ? 'color_edit4' : snake(n.type));
          const fl = p.flags?.length ? ', ' + flags('ColorEditFlags', p.flags) : '';
          return o.line(B ? `_, ${r} = imgui.${fn}(${l}, ${r}${fl})` : `_, ${r} = imgui.${fn}(${l}, *${r}${fl})`);
        }
        case 'ProgressBar': return o.line(B ? `imgui.progress_bar(${p.animate ? r : fnum(p.fraction)}, ${v2(p.size)}${p.overlay ? ', ' + cstr(p.overlay) : ''})`
          : `imgui.progress_bar(${p.animate ? r : fnum(p.fraction)}, (${v2(p.size)})${p.overlay ? ', ' + cstr(p.overlay) : ''})`);
        case 'PlotLines': case 'PlotHistogram': {
          const vals = plotVals(n).map(fnum).join(', ');
          return o.line(B ? `imgui.${snake(n.type)}(${l}, np.array([${vals}], dtype=np.float32), graph_size=ImVec2(0, ${fnum(p.height)}))`
            : `imgui.${snake(n.type)}(${l}, array("f", [${vals}]), graph_size=(0, ${fnum(p.height)}))`);
        }
        case 'Image': { const t = pyTex(p.asset, texOf(p)); return o.line(B && V >= 19200 ? `imgui.image(imgui.ImTextureRef(${t}), ${v2(p.size)})` : `imgui.image(${t}, ${v2(p.size)})`); }
        case 'Shader': o.line(`# Shader '${p.shader}' is DirectX 11 / C++ only. Placeholder keeps the layout:`); return o.line(`imgui.dummy(${B ? v2([Math.max(0, p.size[0]), p.size[1]]) : v2([Math.max(0, p.size[0]), p.size[1]])})`);
        case 'Separator': return o.line('imgui.separator()');
        case 'Spacing': for (let i = 0; i < Math.max(1, p.count | 0); i++) o.line('imgui.spacing()'); return;
        case 'NewLine': return o.line('imgui.new_line()');
        case 'Dummy': return o.line(`imgui.dummy(${v2(p.size)})`);
        case 'Group': o.line('imgui.begin_group()'); emitChildren(L, o, n.children); return o.line('imgui.end_group()');
        case 'Indent': o.line(p.amount ? `imgui.indent(${fnum(p.amount)})` : 'imgui.indent()'); emitChildren(L, o, n.children); return o.line(p.amount ? `imgui.unindent(${fnum(p.amount)})` : 'imgui.unindent()');
        case 'Child':
          if (B) {
            const cf = V >= 19000 ? (p.border ? 'imgui.ChildFlags_.borders' : '0') : (p.border ? 'True' : 'False');
            o.line(`if imgui.begin_child(${l}, ${v2(p.size)}, ${cf}${p.flags?.length ? ', ' + flags('WindowFlags', p.flags) : ''}):`).in();
          } else o.line(`if imgui.begin_child(${l}, ${v2(p.size)}, ${p.border ? 'True' : 'False'}${p.flags?.length ? ', ' + flags('WindowFlags', p.flags) : ''}):`).in();
          { const b = o.l.length; emitChildren(L, o, n.children); if (o.l.length === b) o.line('pass'); }
          o.out(); return o.line('imgui.end_child()');
        case 'CollapsingHeader': return block(B ? `if imgui.collapsing_header(${l}${p.defaultOpen ? ', imgui.TreeNodeFlags_.default_open' : ''})` : `if imgui.collapsing_header(${l}${p.defaultOpen ? ', None, imgui.TREE_NODE_DEFAULT_OPEN' : ''})[0]`, () => emitChildren(L, o, n.children));
        case 'TreeNode': return block(p.flags?.length ? `if imgui.tree_node${B ? '_ex' : ''}(${l}, ${flags('TreeNodeFlags', p.flags)})` : `if imgui.tree_node(${l})`, () => emitChildren(L, o, n.children), 'imgui.tree_pop()');
        case 'TabBar': return block(`if imgui.begin_tab_bar(${l}${p.flags?.length ? ', ' + flags('TabBarFlags', p.flags) : ''})`, () => {
          for (const t of n.children) block(`if imgui.begin_tab_item(${cstr(t.props.label)})[0]`, () => emitChildren(L, o, t.children), 'imgui.end_tab_item()');
        }, 'imgui.end_tab_bar()');
        case 'Table': {
          const cols = Math.max(1, p.columns | 0), hs = lines(p.headers);
          return block(`if imgui.begin_table(${l}, ${cols}${p.flags?.length ? ', ' + flags('TableFlags', p.flags) : ''})`, () => {
            if (hs.length) { for (let i = 0; i < cols; i++) o.line(`imgui.table_setup_column(${cstr(hs[i] ?? '')})`); o.line('imgui.table_headers_row()'); }
            for (const k of n.children) { if (k.props.hidden) continue; o.line('imgui.table_next_column()'); wrap(L, o, { ...k, props: { ...k.props, sameLine: false } }, false, t => L.item(t, norm(k))); }
          }, 'imgui.end_table()');
        }
        case 'Menu': return block(`if imgui.begin_menu(${l})`, () => emitChildren(L, o, n.children), 'imgui.end_menu()');
        case 'MenuItem': return p.checkable ? o.line(`_, ${r} = imgui.menu_item(${l}, ${cstr(p.shortcut)}, ${r})`)
          : block(B ? `if imgui.menu_item_simple(${l}, ${cstr(p.shortcut)})` : `if imgui.menu_item(${l}, ${cstr(p.shortcut)})[0]`, () => o.line('@@EVT@@'));
        case 'Pages': o.line('imgui.begin_group()'); n.children.forEach((pg, i) => { o.line(`${i ? 'elif' : 'if'} s.${p.var} == ${i}:  # ${shown(pg.props.label)}`).in(); const b = o.l.length; emitChildren(L, o, pg.children); if (o.l.length === b) o.line('pass'); o.out(); }); return o.line('imgui.end_group()');
        case 'CustomCode': { const c = String((p.code || {})[L.key] || '').replace(/\s+$/, ''); if (!c) return o.line(`# custom code "${p.label}" has nothing for this language`); c.split('\n').forEach(x => o.line(x)); return; }
        default: return o.line(`# unsupported widget ${n.type}`);
      }
    },
  };
  return L;
}

function genPy(project, opts) {
  const B = opts.lang === 'py-bundle', L = pyLang(opts), V = opts.version, state = collectState(project), fn = snake(opts.fnName || 'RenderUI');
  const needsNp = B && JSON.stringify(project.windows).match(/"Plot(Lines|Histogram)"/), needsArr = !B && JSON.stringify(project.windows).match(/"Plot(Lines|Histogram)"/);
  const o = new Out();
  o.line(`# Generated by ImGui Designer for ${B ? 'imgui-bundle' : 'pyimgui'} (Dear ImGui ${opts.versionName})`);
  const icons = usesIcons(project), immapp = B && opts.backend === 'immapp';
  if (B) o.line('from imgui_bundle import imgui, ImVec2, ImVec4' + (immapp ? ', immapp, hello_imgui' : '')); else o.line('import imgui');
  if (icons && !immapp) o.line('# Icons use Font Awesome 6 codepoints: merge fonts/fa-solid-900.ttf into your font atlas.');
  const pyAssets = usedAssets(project), pyEmbed = pyAssets.length && embedOn();
  if (pyAssets.length && !immapp) o.line(`# Images: load ${pyEmbed ? 'the bytes in _ASSETS_B64' : 'assets/*'} into textures and assign the tex_* fields of UIState.`);
  if (pyEmbed) {
    o.line('import base64, os, tempfile').line().line('# Images embedded as base64 (PNG/JPG bytes)').line('_ASSETS_B64 = {').in();
    for (const a of pyAssets) o.line(`${cstr(assetFile(a))}: "${b64Of(a) || '(preview only: data is written when you download / export)'}",`);
    o.out().line('}');
    if (immapp) o.line().line().line('def _install_assets():').in().line('"""Write the embedded images to a temp folder that hello_imgui searches."""')
      .line(`folder = os.path.join(tempfile.gettempdir(), ${cstr('imgui_designer_' + ident(project.name || 'app').toLowerCase())})`).line('os.makedirs(folder, exist_ok=True)')
      .line('for name, data in _ASSETS_B64.items():').in().line('with open(os.path.join(folder, name), "wb") as f:').in().line('f.write(base64.b64decode(data))').out().out()
      .line('hello_imgui.add_assets_search_path(folder)').out();
  }
  if (needsNp) o.line('import numpy as np');
  if (needsArr) o.line('from array import array');
  if (!B && opts.backend === 'glfw') o.line('import glfw').line('import OpenGL.GL as gl').line('from imgui.integrations.glfw import GlfwRenderer');
  if (custom(project, 'py', 'head')) o.line().l.push(custom(project, 'py', 'head'));
  o.line().line();
  o.line('class UIState:').in();
  const pyTex = textureVars(project);
  if (!state.length && !pyTex.length) o.line('pass');
  for (const t of pyTex) o.line(`${t} = 0  # TODO: texture id`);
  for (const v of state) {
    const i = v.init;
    o.line(`${v.name} = ${{ bool: () => (i ? 'True' : 'False'), int: () => String(i | 0), float: () => fnum(i), str: () => cstr(i),
      col3: () => `[${i.slice(0, 3).map(fnum).join(', ')}]`, col4: () => `[${i.slice(0, 4).map(fnum).join(', ')}]` }[v.type]()}`);
  }
  o.out().line().line().line('state = UIState()').line().line();
  if (opts.includeStyle) {
    o.line(`def ${snake(opts.styleFn || 'ApplyStyle')}():`).in().line('style = imgui.get_style()');
    for (const [n, k, val] of styleDiff(project.style, V)) o.line(k === 'v' ? `style.${snake(n)} = ${B ? `ImVec2(${fnum(val[0])}, ${fnum(val[1])})` : `(${fnum(val[0])}, ${fnum(val[1])})`}` : `style.${snake(n)} = ${fnum(val)}`);
    for (const [name, c] of Object.entries(project.style.colors)) {
      const cn = colorName(name, V, opts.docking); if (!cn) continue;
      o.line(B ? `style.set_color_(imgui.Col_.${snake(cn)}, ImVec4(${c.map(fnum).join(', ')}))` : `style.colors[imgui.COLOR_${upper(cn)}] = (${c.map(fnum).join(', ')})`);
    }
    o.out().line().line();
  }
  o.line(`def ${fn}(s: UIState = state):`).in();
  if (custom(project, 'py', 'begin')) custom(project, 'py', 'begin').split('\n').forEach(x => o.line(x));
  for (const w of project.windows) {
    if (w.props.hidden) continue;
    const p = w.props, abs = p.layout === 'absolute', menu = w.children.find(c => c.type === 'MenuBar');
    o.line(`# ---- ${shown(p.title)}`);
    if (p.comment) L.comment(o, p.comment);
    let closeIndent = false;
    if (p.closable) { o.line(`if s.${winOpenVar(w)}:`).in(); closeIndent = true; }
    const cond = B ? `imgui.Cond_.${snake(p.cond)}` : `imgui.${upper(p.cond)}`;
    o.line(B ? `imgui.set_next_window_pos(ImVec2(${fnum(p.x)}, ${fnum(p.y)}), ${cond})` : `imgui.set_next_window_position(${fnum(p.x)}, ${fnum(p.y)}, ${cond})`);
    if (!p.flags.includes('AlwaysAutoResize')) o.line(B ? `imgui.set_next_window_size(ImVec2(${fnum(p.w)}, ${fnum(p.h)}), ${cond})` : `imgui.set_next_window_size(${fnum(p.w)}, ${fnum(p.h)}, ${cond})`);
    if (p.bgAlpha >= 0) o.line(`imgui.set_next_window_bg_alpha(${fnum(p.bgAlpha)})`);
    const fl = flags_py(B, [...p.flags, ...(menu ? ['MenuBar'] : [])], opts);
    if (p.closable) o.line(B ? `expanded, s.${winOpenVar(w)} = imgui.begin(${cstr(p.title)}, s.${winOpenVar(w)}${fl ? ', ' + fl : ''})` : `expanded, s.${winOpenVar(w)} = imgui.begin(${cstr(p.title)}, True${fl ? ', ' + fl : ''})`);
    else o.line(B ? `expanded, _ = imgui.begin(${cstr(p.title)}${fl ? ', None, ' + fl : ''})` : `expanded, _ = imgui.begin(${cstr(p.title)}${fl ? ', False, ' + fl : ''})`);
    o.line('if expanded:').in();
    const bgt = bgTypeOf(w);
    if (bgt === 'shader') o.line(`# Shader background '${p.shader}' is DirectX 11 / C++ only.`);
    else if (bgt !== 'default') {
      const bars = bgRect(L, w);
      if (!B && bgt !== 'color') o.line(`# ${bgt} background: not available in pyimgui`);
      else {
        o.line('dl = imgui.get_window_draw_list()').line('wp, ws = imgui.get_window_pos(), imgui.get_window_size()');
        const top = bars ? ` + imgui.get_frame_height()${bars > 1 ? ' * 2' : ''}` : '';
        if (B) {
          const u32 = c => `imgui.get_color_u32(ImVec4(${c.map(fnum).join(', ')}))`;
          o.line(`p0, p1 = ImVec2(wp.x, wp.y${top}), ImVec2(wp.x + ws.x, wp.y + ws.y)`);
          if (bgt === 'color') o.line(`dl.add_rect_filled(p0, p1, ${u32(p.bgColor)}, imgui.get_style().window_rounding, imgui.ImDrawFlags_.round_corners_bottom)`);
          if (bgt === 'gradient') { const [a, b] = [u32(p.bgColor), u32(p.bgColor2)]; o.line(p.bgDir === 'horizontal' ? `dl.add_rect_filled_multi_color(p0, p1, ${a}, ${b}, ${b}, ${a})` : `dl.add_rect_filled_multi_color(p0, p1, ${a}, ${a}, ${b}, ${b})`); }
          if (bgt === 'image') { const t = (immapp && ASSETS[p.bgImage]) ? `hello_imgui.im_texture_id_from_asset(${cstr(assetFile(p.bgImage))})` : 's.' + texOf({ asset: p.bgImage, texture: 'bg_texture' }); o.line(V >= 19200 ? `dl.add_image(imgui.ImTextureRef(${t}), p0, p1)` : `dl.add_image(${t}, p0, p1)`); }
        } else {
          o.line(`dl.add_rect_filled(wp.x, wp.y${top}, wp.x + ws.x, wp.y + ws.y, imgui.get_color_u32_rgba(${p.bgColor.map(fnum).join(', ')}))`);
        }
      }
    }
    if (menu) {
      o.line('if imgui.begin_menu_bar():').in(); const b = o.l.length; emitChildren(L, o, menu.children); if (o.l.length === b) o.line('pass'); o.line('imgui.end_menu_bar()').out();
    }
    { const b = o.l.length; emitChildren(L, o, w.children, abs); if (o.l.length === b) o.line('pass'); }
    o.out().line('imgui.end()');
    if (closeIndent) o.out();
    o.line();
  }
  if (custom(project, 'py', 'end')) custom(project, 'py', 'end').split('\n').forEach(x => o.line(x));
  if (!project.windows.length) o.line('pass');
  o.out();
  if (opts.backend === 'immapp' && B) {
    o.line().line(`def gui():`).in().line(`${fn}()`).out().line().line();
    o.line('if __name__ == "__main__":').in();
    o.line('runner_params = immapp.RunnerParams()').line(`runner_params.app_window_params.window_title = ${cstr(project.name || 'ImGui App')}`)
      .line('runner_params.app_window_params.window_geometry.size = (1280, 800)').line('runner_params.callbacks.show_gui = gui');
    if (opts.includeStyle) o.line(`runner_params.callbacks.setup_imgui_style = ${snake(opts.styleFn || 'ApplyStyle')}`);
    if (icons) o.line('runner_params.callbacks.default_icon_font = hello_imgui.DefaultIconFont.font_awesome6');
    if (pyEmbed && immapp) o.line('_install_assets()');
    o.line('immapp.run(runner_params)');
    o.out();
  }
  if (opts.backend === 'glfw' && !B) {
    o.line().line('def main():').in()
      .line('if not glfw.init():').in().line('return').out()
      .line(`window = glfw.create_window(1280, 800, ${cstr(project.name || 'ImGui App')}, None, None)`)
      .line('glfw.make_context_current(window)').line('imgui.create_context()').line('impl = GlfwRenderer(window)');
    if (opts.includeStyle) o.line(`${snake(opts.styleFn || 'ApplyStyle')}()`);
    o.line('while not glfw.window_should_close(window):').in()
      .line('glfw.poll_events()').line('impl.process_inputs()').line('imgui.new_frame()').line(`${fn}()`)
      .line('gl.glClearColor(0.08, 0.08, 0.1, 1)').line('gl.glClear(gl.GL_COLOR_BUFFER_BIT)')
      .line('imgui.render()').line('impl.render(imgui.get_draw_data())').line('glfw.swap_buffers(window)').out()
      .line('impl.shutdown()').line('glfw.terminate()').out().line().line()
      .line('if __name__ == "__main__":').in().line('main()').out();
  }
  return { files: { 'ui.py': o.toString() + '\n' }, main: 'ui.py', shaders: [], vendor: {}, assets: pyEmbed ? {} : Object.fromEntries(pyAssets.map(a => ['assets/' + assetFile(a), a])) };
}
function flags_py(B, list, opts) {
  const l = list.filter(f => !(f === 'NoDocking' && !opts.docking));
  if (!l.length) return '';
  return l.map(f => B ? `imgui.WindowFlags_.${snake(f)}` : `imgui.WINDOW_${upper(f)}`).join(' | ');
}

// C# (ImGui.NET)
function csLang(opts) {
  const V = opts.version;
  const f = x => fnum(x) + 'f';
  const v2 = a => `new Vector2(${f(a[0])}, ${f(a[1])})`;
  const flags = (kind, list) => (list || []).filter(x => !(x === 'NoDocking' && !opts.docking)).map(x => `${kind}.${x}`).join(' | ') || `${kind}.None`;
  const L = {
    key: 'cs',
    comment: (o, c) => c.split('\n').forEach(x => o.line('// ' + x)),
    cursor: (o, x, y) => o.line(`ImGui.SetCursorPos(${v2([x, y])});`),
    sameLine: (o, off) => o.line(off ? `ImGui.SameLine(${f(off)});` : 'ImGui.SameLine();'),
    beginDisabled: o => o.line('ImGui.BeginDisabled();'), endDisabled: o => o.line('ImGui.EndDisabled();'),
    itemWidth: (o, w) => o.line(`ImGui.SetNextItemWidth(${f(w)});`),
    tooltip: (o, t) => o.line(V >= 18907 ? `ImGui.SetItemTooltip(${cstr(t)});` : `if (ImGui.IsItemHovered()) ImGui.SetTooltip(${cstr(t)});`),
    item(o, n) {
      const p = n.props, l = cstr(p.label), r = 'ref ' + p.var;
      const block = (head, body, tail) => { o.line(head).line('{').in(); body(); if (tail) o.line(tail); o.out().line('}'); };
      switch (n.type) {
        case 'Text': return o.line(`ImGui.TextUnformatted(${cstr(p.text)});`);
        case 'TextColored': return o.line(`ImGui.TextColored(new Vector4(${p.color.map(f).join(', ')}), ${cstr(p.text)});`);
        case 'TextWrapped': return o.line(`ImGui.TextWrapped(${cstr(p.text)});`);
        case 'TextDisabled': return o.line(`ImGui.TextDisabled(${cstr(p.text)});`);
        case 'BulletText': return o.line(`ImGui.BulletText(${cstr(p.text)});`);
        case 'LabelText': return o.line(`ImGui.LabelText(${l}, ${cstr(p.text)});`);
        case 'SeparatorText': return V >= 18903 ? o.line(`ImGui.SeparatorText(${l});`) : (o.line('ImGui.Separator();'), o.line(`ImGui.TextUnformatted(${l});`));
        case 'TextLink': return V >= 19100 ? (p.url ? o.line(`ImGui.TextLinkOpenURL(${l}, ${cstr(p.url)});`) : block(`if (ImGui.TextLink(${l}))`, () => o.line('@@EVT@@'))) : o.line(`ImGui.TextUnformatted(${l});`);
        case 'Button': return block(`if (ImGui.Button(${l}${p.size[0] || p.size[1] ? ', ' + v2(p.size) : ''}))`, () => { const k = link(p); if (k) o.line(`${k.v} = ${k.i};`); o.line(k ? '@@EVT?@@' : '@@EVT@@'); });
        case 'SmallButton': return block(`if (ImGui.SmallButton(${l}))`, () => o.line('@@EVT@@'));
        case 'ArrowButton': return block(`if (ImGui.ArrowButton(${l}, ImGuiDir.${p.dir}))`, () => o.line('@@EVT@@'));
        case 'Checkbox': return o.line(`ImGui.Checkbox(${l}, ${r});`);
        case 'RadioButton': return o.line(`ImGui.RadioButton(${l}, ${r}, ${p.option | 0});`);
        case 'Selectable': { const k = link(p); return k ? block(`if (ImGui.Selectable(${l}, ${k.v} == ${k.i}))`, () => { o.line(`${k.v} = ${k.i};`); o.line('@@EVT?@@'); }) : o.line(`ImGui.Selectable(${l}, ${r});`); }
        case 'InputText': return o.line(p.hint ? `ImGui.InputTextWithHint(${l}, ${cstr(p.hint)}, ${r}, ${p.bufSize | 0}${p.flags?.length ? ', ' + flags('ImGuiInputTextFlags', p.flags) : ''});`
          : `ImGui.InputText(${l}, ${r}, ${p.bufSize | 0}${p.flags?.length ? ', ' + flags('ImGuiInputTextFlags', p.flags) : ''});`);
        case 'InputTextMultiline': return o.line(`ImGui.InputTextMultiline(${l}, ${r}, ${p.bufSize | 0}, ${v2(p.size)}${p.flags?.length ? ', ' + flags('ImGuiInputTextFlags', p.flags) : ''});`);
        case 'InputInt': return o.line(`ImGui.InputInt(${l}, ${r}, ${p.step | 0});`);
        case 'InputFloat': return o.line(`ImGui.InputFloat(${l}, ${r}, ${f(p.step)}, 0f, ${cstr(p.format)});`);
        case 'SliderFloat': return o.line(`ImGui.SliderFloat(${l}, ${r}, ${f(p.min)}, ${f(p.max)}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('ImGuiSliderFlags', p.flags) : ''});`);
        case 'SliderInt': return o.line(`ImGui.SliderInt(${l}, ${r}, ${p.min | 0}, ${p.max | 0}, ${cstr(p.format)}${p.flags?.length ? ', ' + flags('ImGuiSliderFlags', p.flags) : ''});`);
        case 'SliderAngle': return o.line(`ImGui.SliderAngle(${l}, ${r}, ${f(p.min)}, ${f(p.max)});`);
        case 'DragFloat': return o.line(`ImGui.DragFloat(${l}, ${r}, ${f(p.speed)}, ${f(p.min)}, ${f(p.max)}, ${cstr(p.format)});`);
        case 'DragInt': return o.line(`ImGui.DragInt(${l}, ${r}, ${f(p.speed)}, ${p.min | 0}, ${p.max | 0});`);
        case 'Combo': return o.line(`ImGui.Combo(${l}, ${r}, ${ident(p.var)}Items, ${ident(p.var)}Items.Length);`);
        case 'ListBox': return o.line(`ImGui.ListBox(${l}, ${r}, ${ident(p.var)}Items, ${ident(p.var)}Items.Length, ${p.height | 0});`);
        case 'ColorEdit3': case 'ColorEdit4': case 'ColorPicker4': return o.line(`ImGui.${n.type}(${l}, ${r}${p.flags?.length ? ', ' + flags('ImGuiColorEditFlags', p.flags) : ''});`);
        case 'ProgressBar': return o.line(`ImGui.ProgressBar(${p.animate ? p.var : f(p.fraction)}, ${v2(p.size)}${p.overlay ? ', ' + cstr(p.overlay) : ''});`);
        case 'PlotLines': case 'PlotHistogram': return o.line(`ImGui.${n.type}(${l}, ref plot_${n.id}[0], plot_${n.id}.Length, 0, ${cstr(p.overlay || '')}, float.MaxValue, float.MaxValue, new Vector2(0f, ${f(p.height)}));`);
        case 'Image': return o.line(`ImGui.Image(${texOf(p)}, ${v2(p.size)});`);
        case 'Shader': o.line(`// Shader '${p.shader}' is DirectX 11 / C++ only. Placeholder keeps the layout:`); return o.line(`ImGui.Dummy(${v2([Math.max(0, p.size[0]), p.size[1]])});`);
        case 'Separator': return o.line('ImGui.Separator();');
        case 'Spacing': for (let i = 0; i < Math.max(1, p.count | 0); i++) o.line('ImGui.Spacing();'); return;
        case 'NewLine': return o.line('ImGui.NewLine();');
        case 'Dummy': return o.line(`ImGui.Dummy(${v2(p.size)});`);
        case 'Group': o.line('ImGui.BeginGroup();'); emitChildren(L, o, n.children); return o.line('ImGui.EndGroup();');
        case 'Indent': o.line(p.amount ? `ImGui.Indent(${f(p.amount)});` : 'ImGui.Indent();'); emitChildren(L, o, n.children); return o.line(p.amount ? `ImGui.Unindent(${f(p.amount)});` : 'ImGui.Unindent();');
        case 'Child': {
          const cf = V >= 19000 ? (p.border ? (V >= 19101 ? 'ImGuiChildFlags.Borders' : 'ImGuiChildFlags.Border') : 'ImGuiChildFlags.None') : (p.border ? 'true' : 'false');
          block(`if (ImGui.BeginChild(${l}, ${v2(p.size)}, ${cf}, ${flags('ImGuiWindowFlags', p.flags)}))`, () => emitChildren(L, o, n.children));
          return o.line('ImGui.EndChild();');
        }
        case 'CollapsingHeader': return block(`if (ImGui.CollapsingHeader(${l}${p.defaultOpen ? ', ImGuiTreeNodeFlags.DefaultOpen' : ''}))`, () => emitChildren(L, o, n.children));
        case 'TreeNode': return block(p.flags?.length ? `if (ImGui.TreeNodeEx(${l}, ${flags('ImGuiTreeNodeFlags', p.flags)}))` : `if (ImGui.TreeNode(${l}))`, () => emitChildren(L, o, n.children), 'ImGui.TreePop();');
        case 'TabBar': return block(`if (ImGui.BeginTabBar(${l}${p.flags?.length ? ', ' + flags('ImGuiTabBarFlags', p.flags) : ''}))`, () => {
          for (const t of n.children) block(`if (ImGui.BeginTabItem(${cstr(t.props.label)}))`, () => emitChildren(L, o, t.children), 'ImGui.EndTabItem();');
        }, 'ImGui.EndTabBar();');
        case 'Table': {
          const cols = Math.max(1, p.columns | 0), hs = lines(p.headers);
          return block(`if (ImGui.BeginTable(${l}, ${cols}${p.flags?.length ? ', ' + flags('ImGuiTableFlags', p.flags) : ''}))`, () => {
            if (hs.length) { for (let i = 0; i < cols; i++) o.line(`ImGui.TableSetupColumn(${cstr(hs[i] ?? '')});`); o.line('ImGui.TableHeadersRow();'); }
            for (const k of n.children) { if (k.props.hidden) continue; o.line('ImGui.TableNextColumn();'); wrap(L, o, { ...k, props: { ...k.props, sameLine: false } }, false, t => L.item(t, norm(k))); }
          }, 'ImGui.EndTable();');
        }
        case 'Menu': return block(`if (ImGui.BeginMenu(${l}))`, () => emitChildren(L, o, n.children), 'ImGui.EndMenu();');
        case 'MenuItem': return p.checkable ? o.line(`ImGui.MenuItem(${l}, ${cstr(p.shortcut)}, ${r});`) : block(`if (ImGui.MenuItem(${l}${p.shortcut ? ', ' + cstr(p.shortcut) : ''}))`, () => o.line('@@EVT@@'));
        case 'Pages': o.line('ImGui.BeginGroup();'); n.children.forEach((pg, i) => { o.line(`${i ? 'else ' : ''}if (${p.var} == ${i}) // ${shown(pg.props.label)}`).line('{').in(); emitChildren(L, o, pg.children); o.out().line('}'); }); return o.line('ImGui.EndGroup();');
        case 'CustomCode': { const c = String((p.code || {})[L.key] || '').replace(/\s+$/, ''); if (!c) return o.line(`// custom code "${p.label}" has nothing for this language`); c.split('\n').forEach(x => o.line(x)); return; }
        default: return o.line(`// unsupported widget ${n.type}`);
      }
    },
  };
  return L;
}

function genCs(project, opts) {
  const L = csLang(opts), V = opts.version, state = collectState(project), cls = ident(project.name || 'GeneratedUi').replace(/^_+/, '') || 'GeneratedUi';
  const o = new Out();
  o.line(`// Generated by ImGui Designer for ImGui.NET (Dear ImGui ${opts.versionName})`);
  o.line('using System;').line('using System.Numerics;').line('using ImGuiNET;').line();
  if (usesIcons(project)) o.line('// Icons use Font Awesome 6 codepoints: merge fonts/fa-solid-900.ttf into your font atlas.').line();
  o.line(`public class ${cls}`).line('{').in();
  for (const v of state) {
    const i = v.init;
    o.line(`public ${{ bool: 'bool', int: 'int', float: 'float', str: 'string', col3: 'Vector3', col4: 'Vector4' }[v.type]} ${v.name} = ${{ bool: () => (i ? 'true' : 'false'), int: () => String(i | 0), float: () => fnum(i) + 'f', str: () => cstr(i),
      col3: () => `new Vector3(${i.slice(0, 3).map(x => fnum(x) + 'f').join(', ')})`, col4: () => `new Vector4(${i.slice(0, 4).map(x => fnum(x) + 'f').join(', ')})` }[v.type]()};`);
  }
  // static data (combo items, plot values, textures)
  const csAssets = usedAssets(project), csEmbed = csAssets.length && embedOn();
  if (csEmbed) { o.line('// Embedded images (encoded PNG/JPG bytes): decode + upload with your renderer, then assign the matching tex_* field.'); for (const a of csAssets) o.line(`public static readonly byte[] ${embedName(a)} = Convert.FromBase64String("${b64Of(a)}");${b64Of(a) ? '' : ' // preview only: data is written when you download / export'}`); o.line(); }
  const texDone = new Set();
  const walk = n => {
    const tex = n.type === 'Image' ? texOf(n.props) : n.type === 'Window' && bgTypeOf(n) === 'image' ? texOf({ asset: n.props.bgImage, texture: 'bg_texture' }) : null;
    if (tex && !texDone.has(tex)) { texDone.add(tex); o.line(`public IntPtr ${tex} = IntPtr.Zero; // bind your texture here`); }
    if ((n.type === 'Combo' || n.type === 'ListBox') && n.props.var) o.line(`private static readonly string[] ${ident(n.props.var)}Items = { ${lines(n.props.items).map(cstr).join(', ')} };`);
    if (n.type === 'PlotLines' || n.type === 'PlotHistogram') o.line(`private static readonly float[] plot_${n.id} = { ${plotVals(n).map(x => fnum(x) + 'f').join(', ')} };`);
    (n.children || []).forEach(walk);
  };
  project.windows.forEach(walk);
  o.line();
  if (opts.includeStyle) {
    o.line(`public static void ${opts.styleFn || 'ApplyStyle'}()`).line('{').in().line('var style = ImGui.GetStyle();');
    for (const [n, k, val] of styleDiff(project.style, V)) o.line(k === 'v' ? `style.${n} = new Vector2(${fnum(val[0])}f, ${fnum(val[1])}f);` : `style.${n} = ${fnum(val)}f;`);
    for (const [name, c] of Object.entries(project.style.colors)) {
      const cn = colorName(name, V, opts.docking); if (cn) o.line(`style.Colors[(int)ImGuiCol.${cn}] = new Vector4(${c.map(x => fnum(x) + 'f').join(', ')});`);
    }
    o.out().line('}').line();
  }
  if (custom(project, 'cs', 'head')) { custom(project, 'cs', 'head').split('\n').forEach(x => o.line(x)); o.line(); }
  o.line(`public void ${opts.fnName || 'RenderUI'}()`).line('{').in();
  if (custom(project, 'cs', 'begin')) { custom(project, 'cs', 'begin').split('\n').forEach(x => o.line(x)); o.line(); }
  for (const w of project.windows) {
    if (w.props.hidden) continue;
    const p = w.props, abs = p.layout === 'absolute', menu = w.children.find(c => c.type === 'MenuBar');
    o.line(`// ---- ${shown(p.title)}`);
    if (p.comment) L.comment(o, p.comment);
    if (p.closable) o.line(`if (${winOpenVar(w)})`).line('{').in();
    o.line(`ImGui.SetNextWindowPos(new Vector2(${fnum(p.x)}f, ${fnum(p.y)}f), ImGuiCond.${p.cond});`);
    if (!p.flags.includes('AlwaysAutoResize')) o.line(`ImGui.SetNextWindowSize(new Vector2(${fnum(p.w)}f, ${fnum(p.h)}f), ImGuiCond.${p.cond});`);
    if (p.bgAlpha >= 0) o.line(`ImGui.SetNextWindowBgAlpha(${fnum(p.bgAlpha)}f);`);
    const fl = [...p.flags, ...(menu ? ['MenuBar'] : [])].filter(x => !(x === 'NoDocking' && !opts.docking));
    const fs = fl.length ? fl.map(x => 'ImGuiWindowFlags.' + x).join(' | ') : 'ImGuiWindowFlags.None';
    o.line(p.closable ? `if (ImGui.Begin(${cstr(p.title)}, ref ${winOpenVar(w)}, ${fs}))` : `if (ImGui.Begin(${cstr(p.title)}, ${fs}))`).line('{').in();
    const bgt = bgTypeOf(w);
    if (bgt === 'shader') o.line(`// Shader background '${p.shader}' is DirectX 11 / C++ only.`);
    else if (bgt !== 'default') {
      const bars = bgRect(L, w), u32 = c => `ImGui.GetColorU32(new Vector4(${c.map(x => fnum(x) + 'f').join(', ')}))`;
      o.line('{').in().line('var dl = ImGui.GetWindowDrawList();').line('Vector2 wp = ImGui.GetWindowPos(), ws = ImGui.GetWindowSize();');
      o.line(`Vector2 p0 = new Vector2(wp.X, wp.Y${bars ? ` + ImGui.GetFrameHeight()${bars > 1 ? ' * 2f' : ''}` : ''}), p1 = wp + ws;`);
      if (bgt === 'color') o.line(`dl.AddRectFilled(p0, p1, ${u32(p.bgColor)}, ImGui.GetStyle().WindowRounding, ImDrawFlags.RoundCornersBottom);`);
      if (bgt === 'gradient') { const [a, b] = [u32(p.bgColor), u32(p.bgColor2)]; o.line(p.bgDir === 'horizontal' ? `dl.AddRectFilledMultiColor(p0, p1, ${a}, ${b}, ${b}, ${a});` : `dl.AddRectFilledMultiColor(p0, p1, ${a}, ${a}, ${b}, ${b});`); }
      if (bgt === 'image') o.line(`dl.AddImage(${texOf({ asset: p.bgImage, texture: 'bg_texture' })}, p0, p1);`);
      o.out().line('}');
    }
    if (menu) { o.line('if (ImGui.BeginMenuBar())').line('{').in(); emitChildren(L, o, menu.children); o.line('ImGui.EndMenuBar();').out().line('}'); }
    emitChildren(L, o, w.children, abs);
    o.out().line('}').line('ImGui.End();');
    if (p.closable) o.out().line('}');
    o.line();
  }
  if (custom(project, 'cs', 'end')) custom(project, 'cs', 'end').split('\n').forEach(x => o.line(x));
  o.out().line('}').out().line('}');
  return { files: { [`${cls}.cs`]: o.toString() + '\n' }, main: `${cls}.cs`, shaders: [], assets: csEmbed ? {} : Object.fromEntries(csAssets.map(a => ['assets/' + assetFile(a), a])) };
}

// Rust (imgui-rs 0.12 style)
function rsLang(opts) {
  const f = x => { const s = fnum(x); return s; };
  const arr2 = a => `[${f(a[0])}, ${f(a[1])}]`;
  const flags = (kind, list) => (list || []).filter(x => !(x === 'NoDocking' && !opts.docking)).map(x => `${kind}::${upper(x)}`).join(' | ') || `${kind}::empty()`;
  const L = {
    key: 'rs',
    comment: (o, c) => c.split('\n').forEach(x => o.line('// ' + x)),
    cursor: (o, x, y) => o.line(`ui.set_cursor_pos(${arr2([x, y])});`),
    sameLine: (o, off) => o.line(off ? `ui.same_line_with_pos(${f(off)});` : 'ui.same_line();'),
    beginDisabled: o => o.line('let _disabled = ui.begin_disabled(true);'), endDisabled: o => o.line('drop(_disabled);'),
    itemWidth: (o, w) => o.line(`ui.set_next_item_width(${f(w)});`),
    tooltip: (o, t) => o.line(`if ui.is_item_hovered() { ui.tooltip_text(${cstr(t)}); }`),
    item(o, n) {
      const p = n.props, l = cstr(p.label), r = '&mut s.' + p.var;
      const block = (head, body) => { o.line(head + ' {').in(); body(); o.out().line('}'); };
      switch (n.type) {
        case 'Text': return o.line(`ui.text(${cstr(p.text)});`);
        case 'TextColored': return o.line(`ui.text_colored([${p.color.map(f).join(', ')}], ${cstr(p.text)});`);
        case 'TextWrapped': return o.line(`ui.text_wrapped(${cstr(p.text)});`);
        case 'TextDisabled': return o.line(`ui.text_disabled(${cstr(p.text)});`);
        case 'BulletText': return o.line(`ui.bullet_text(${cstr(p.text)});`);
        case 'LabelText': return o.line(`ui.label_text(${l}, ${cstr(p.text)});`);
        case 'SeparatorText': return o.line(`ui.separator_with_text(${l});`);
        case 'TextLink': return o.line(`ui.text(${l}); // TextLink not exposed by imgui-rs`);
        case 'Button': return block(p.size[0] || p.size[1] ? `if ui.button_with_size(${l}, ${arr2(p.size)})` : `if ui.button(${l})`, () => { const k = link(p); if (k) o.line(`s.${k.v} = ${k.i};`); o.line(k ? '@@EVT?@@' : '@@EVT@@'); });
        case 'SmallButton': return block(`if ui.small_button(${l})`, () => o.line('@@EVT@@'));
        case 'ArrowButton': return block(`if ui.arrow_button(${l}, imgui::Direction::${p.dir})`, () => o.line('@@EVT@@'));
        case 'Checkbox': return o.line(`ui.checkbox(${l}, ${r});`);
        case 'RadioButton': return o.line(`ui.radio_button(${l}, ${r}, ${p.option | 0});`);
        case 'Selectable': { const k = link(p); return k ? block(`if ui.selectable_config(${l}).selected(s.${k.v} == ${k.i}).build()`, () => { o.line(`s.${k.v} = ${k.i};`); o.line('@@EVT?@@'); }) : block(`if ui.selectable_config(${l}).selected(s.${p.var}).build()`, () => { o.line(`s.${p.var} = !s.${p.var};`); o.line('@@EVT?@@'); }); }
        case 'InputText': return o.line(`ui.input_text(${l}, ${r})${p.hint ? `.hint(${cstr(p.hint)})` : ''}${p.flags?.length ? `.flags(${flags('InputTextFlags', p.flags)})` : ''}.build();`);
        case 'InputTextMultiline': return o.line(`ui.input_text_multiline(${l}, ${r}, ${arr2(p.size)}).build();`);
        case 'InputInt': return o.line(`ui.input_int(${l}, ${r}).step(${p.step | 0}).build();`);
        case 'InputFloat': return o.line(`ui.input_float(${l}, ${r}).step(${f(p.step)}).display_format(${cstr(p.format)}).build();`);
        case 'SliderFloat': return o.line(`ui.slider_config(${l}, ${f(p.min)}, ${f(p.max)}).display_format(${cstr(p.format)})${p.flags?.length ? `.flags(${flags('SliderFlags', p.flags)})` : ''}.build(${r});`);
        case 'SliderInt': return o.line(`ui.slider_config(${l}, ${p.min | 0}, ${p.max | 0}).display_format(${cstr(p.format)})${p.flags?.length ? `.flags(${flags('SliderFlags', p.flags)})` : ''}.build(${r});`);
        case 'SliderAngle': return o.line(`imgui::AngleSlider::new(${l}).min_degrees(${f(p.min)}).max_degrees(${f(p.max)}).build(ui, ${r});`);
        case 'DragFloat': return o.line(`imgui::Drag::new(${l}).speed(${f(p.speed)})${p.min || p.max ? `.range(${f(p.min)}, ${f(p.max)})` : ''}.display_format(${cstr(p.format)}).build(ui, ${r});`);
        case 'DragInt': return o.line(`imgui::Drag::new(${l}).speed(${f(p.speed)})${p.min || p.max ? `.range(${p.min | 0}, ${p.max | 0})` : ''}.build(ui, ${r});`);
        case 'Combo': return o.line(`ui.combo_simple_string(${l}, ${r}, &[${lines(p.items).map(cstr).join(', ')}]);`);
        case 'ListBox': return o.line(`ui.list_box(${l}, ${r}, &[${lines(p.items).map(x => '&' + cstr(x)).join(', ')}], ${p.height | 0});`);
        case 'ColorEdit3': return o.line(p.flags?.length ? `ui.color_edit3_config(${l}, ${r}).flags(${flags('ColorEditFlags', p.flags)}).build();` : `ui.color_edit3(${l}, ${r});`);
        case 'ColorEdit4': return o.line(p.flags?.length ? `ui.color_edit4_config(${l}, ${r}).flags(${flags('ColorEditFlags', p.flags)}).build();` : `ui.color_edit4(${l}, ${r});`);
        case 'ColorPicker4': return o.line(`ui.color_picker4(${l}, ${r});`);
        case 'ProgressBar': return o.line(`imgui::ProgressBar::new(${p.animate ? 's.' + p.var : f(p.fraction)}).size(${arr2(p.size)})${p.overlay ? `.overlay_text(${cstr(p.overlay)})` : ''}.build(ui);`);
        case 'PlotLines': return o.line(`ui.plot_lines(${l}, &[${plotVals(n).map(f).join(', ')}]).graph_size([0.0, ${f(p.height)}]).build();`);
        case 'PlotHistogram': return o.line(`ui.plot_histogram(${l}, &[${plotVals(n).map(f).join(', ')}]).graph_size([0.0, ${f(p.height)}]).build();`);
        case 'Image': return o.line(`imgui::Image::new(s.${texOf(p)}, ${arr2(p.size)}).build(ui);`);
        case 'Shader': o.line(`// Shader '${p.shader}' is DirectX 11 / C++ only. Placeholder keeps the layout:`); return o.line(`ui.dummy(${arr2([Math.max(0, p.size[0]), p.size[1]])});`);
        case 'Separator': return o.line('ui.separator();');
        case 'Spacing': for (let i = 0; i < Math.max(1, p.count | 0); i++) o.line('ui.spacing();'); return;
        case 'NewLine': return o.line('ui.new_line();');
        case 'Dummy': return o.line(`ui.dummy(${arr2(p.size)});`);
        case 'Group': o.line('ui.group(|| {').in(); emitChildren(L, o, n.children); return o.out().line('});');
        case 'Indent': o.line(p.amount ? `ui.indent_by(${f(p.amount)});` : 'ui.indent();'); emitChildren(L, o, n.children); return o.line(p.amount ? `ui.unindent_by(${f(p.amount)});` : 'ui.unindent();');
        case 'Child': o.line(`ui.child_window(${l}).size(${arr2(p.size)}).border(${!!p.border})${p.flags?.length ? `.flags(${flags('WindowFlags', p.flags)})` : ''}.build(|| {`).in();
          emitChildren(L, o, n.children); return o.out().line('});');
        case 'CollapsingHeader': return block(`if ui.collapsing_header(${l}, ${p.defaultOpen ? 'imgui::TreeNodeFlags::DEFAULT_OPEN' : 'imgui::TreeNodeFlags::empty()'})`, () => emitChildren(L, o, n.children));
        case 'TreeNode': return block(p.flags?.length ? `if let Some(_node) = ui.tree_node_config(${l}).flags(${flags('TreeNodeFlags', p.flags)}).push()` : `if let Some(_node) = ui.tree_node(${l})`, () => emitChildren(L, o, n.children));
        case 'TabBar': return block(`if let Some(_tabs) = ui.tab_bar(${l})`, () => {
          for (const t of n.children) block(`if let Some(_tab) = ui.tab_item(${cstr(t.props.label)})`, () => emitChildren(L, o, t.children));
        });
        case 'Table': {
          const cols = Math.max(1, p.columns | 0), hs = lines(p.headers);
          return block(`if let Some(_table) = ui.begin_table_with_flags(${l}, ${cols}, ${flags('TableFlags', p.flags)})`, () => {
            if (hs.length) { for (let i = 0; i < cols; i++) o.line(`ui.table_setup_column(${cstr(hs[i] ?? '')});`); o.line('ui.table_headers_row();'); }
            for (const k of n.children) { if (k.props.hidden) continue; o.line('ui.table_next_column();'); wrap(L, o, { ...k, props: { ...k.props, sameLine: false } }, false, t => L.item(t, norm(k))); }
          });
        }
        case 'Menu': return block(`if let Some(_menu) = ui.begin_menu(${l})`, () => emitChildren(L, o, n.children));
        case 'MenuItem': return p.checkable ? o.line(`ui.menu_item_config(${l})${p.shortcut ? `.shortcut(${cstr(p.shortcut)})` : ''}.build_with_ref(${r});`)
          : block(`if ui.menu_item_config(${l})${p.shortcut ? `.shortcut(${cstr(p.shortcut)})` : ''}.build()`, () => o.line('@@EVT@@'));
        case 'Pages': o.line('ui.group(|| {').in(); n.children.forEach((pg, i) => { o.line(`${i ? '} else ' : ''}if s.${p.var} == ${i} { // ${shown(pg.props.label)}`).in(); emitChildren(L, o, pg.children); o.out(); }); if (n.children.length) o.line('}'); return o.out().line('});');
        case 'CustomCode': { const c = String((p.code || {})[L.key] || '').replace(/\s+$/, ''); if (!c) return o.line(`// custom code "${p.label}" has nothing for this language`); c.split('\n').forEach(x => o.line(x)); return; }
        default: return o.line(`// unsupported widget ${n.type}`);
      }
    },
  };
  return L;
}

function genRs(project, opts) {
  const L = rsLang(opts), V = opts.version, state = collectState(project);
  const o = new Out();
  o.line(`// Generated by ImGui Designer for imgui-rs (Dear ImGui ${opts.versionName})`);
  o.line('#![allow(unused_imports, clippy::all)]');
  o.line('use imgui::{Condition, StyleColor, WindowFlags, TableFlags, InputTextFlags, SliderFlags, ColorEditFlags, TreeNodeFlags, Ui};').line();
  if (usesIcons(project)) o.line('// Icons use Font Awesome 6 codepoints: merge fonts/fa-solid-900.ttf into your font atlas.').line();
  const rsAssets = usedAssets(project);
  if (rsAssets.length && embedOn()) { o.line('// Images compiled into the binary (encoded bytes): decode + upload with your renderer, then set the tex_* fields.'); for (const a of rsAssets) o.line(`pub const ${embedName(a).toUpperCase()}: &[u8] = include_bytes!("assets/${assetFile(a)}");`); o.line(); }
  if (custom(project, 'rs', 'head')) { o.l.push(custom(project, 'rs', 'head')); o.line(); }
  const textures = []; const walk = n => { if (n.type === 'Image') textures.push(texOf(n.props)); if (n.type === 'Window' && bgTypeOf(n) === 'image') textures.push(texOf({ asset: n.props.bgImage, texture: 'bg_texture' })); (n.children || []).forEach(walk); }; project.windows.forEach(walk);
  o.line('pub struct UiState {').in();
  for (const v of state) o.line(`pub ${v.name}: ${{ bool: 'bool', int: comboVar(project, v.name) ? 'usize' : 'i32', float: 'f32', str: 'String', col3: '[f32; 3]', col4: '[f32; 4]' }[v.type]},`);
  for (const t of [...new Set(textures)]) o.line(`pub ${t}: imgui::TextureId,`);
  o.out().line('}').line();
  o.line('impl Default for UiState {').in().line('fn default() -> Self {').in().line('Self {').in();
  for (const v of state) {
    const i = v.init;
    o.line(`${v.name}: ${{ bool: () => String(!!i), int: () => String(i | 0), float: () => fnum(i), str: () => `String::from(${cstr(i)})`,
      col3: () => `[${i.slice(0, 3).map(fnum).join(', ')}]`, col4: () => `[${i.slice(0, 4).map(fnum).join(', ')}]` }[v.type]()},`);
  }
  for (const t of [...new Set(textures)]) o.line(`${t}: imgui::TextureId::new(0),`);
  o.out().line('}').out().line('}').out().line('}').line();
  if (opts.includeStyle) {
    o.line(`pub fn ${snake(opts.styleFn || 'ApplyStyle')}(ctx: &mut imgui::Context) {`).in().line('let style = ctx.style_mut();');
    for (const [n, k, val] of styleDiff(project.style, V)) o.line(k === 'v' ? `style.${snake(n)} = [${fnum(val[0])}, ${fnum(val[1])}];` : `style.${snake(n)} = ${fnum(val)};`);
    for (const [name, c] of Object.entries(project.style.colors)) {
      const cn = colorName(name, Math.min(V, 18909), false); // imgui-rs 0.12 binds Dear ImGui 1.89
      if (cn) o.line(`style[StyleColor::${cn}] = [${c.map(fnum).join(', ')}];`);
    }
    o.out().line('}').line();
  }
  o.line(`pub fn ${snake(opts.fnName || 'RenderUI')}(ui: &Ui, s: &mut UiState) {`).in();
  if (custom(project, 'rs', 'begin')) custom(project, 'rs', 'begin').split('\n').forEach(x => o.line(x));
  for (const w of project.windows) {
    if (w.props.hidden) continue;
    const p = w.props, abs = p.layout === 'absolute', menu = w.children.find(c => c.type === 'MenuBar');
    o.line(`// ---- ${shown(p.title)}`);
    if (p.comment) L.comment(o, p.comment);
    const fl = [...p.flags, ...(menu ? ['MenuBar'] : [])].filter(x => !(x === 'NoDocking' && !opts.docking));
    if (p.closable) o.line(`if s.${winOpenVar(w)} {`).in();
    o.line(`ui.window(${cstr(p.title)})`).in();
    o.line(`.position([${fnum(p.x)}, ${fnum(p.y)}], Condition::${p.cond})`);
    if (!p.flags.includes('AlwaysAutoResize')) o.line(`.size([${fnum(p.w)}, ${fnum(p.h)}], Condition::${p.cond})`);
    if (p.bgAlpha >= 0) o.line(`.bg_alpha(${fnum(p.bgAlpha)})`);
    if (fl.length) o.line(`.flags(${fl.map(x => 'WindowFlags::' + upper(x)).join(' | ')})`);
    if (p.closable) o.line(`.opened(&mut s.${winOpenVar(w)})`);
    o.line('.build(|| {').in();
    const bgt = bgTypeOf(w);
    if (bgt === 'shader') o.line(`// Shader background '${p.shader}' is DirectX 11 / C++ only.`);
    else if (bgt !== 'default') {
      const bars = bgRect(L, w), col = c => `[${c.map(fnum).join(', ')}]`;
      o.line('{').in().line('let dl = ui.get_window_draw_list();').line('let (wp, ws) = (ui.window_pos(), ui.window_size());');
      o.line(`let (p0, p1) = ([wp[0], wp[1]${bars ? ` + ui.frame_height()${bars > 1 ? ' * 2.0' : ''}` : ''}], [wp[0] + ws[0], wp[1] + ws[1]]);`);
      if (bgt === 'color') o.line(`dl.add_rect(p0, p1, ${col(p.bgColor)}).filled(true).build();`);
      if (bgt === 'gradient') { const [a, b] = [col(p.bgColor), col(p.bgColor2)]; o.line(p.bgDir === 'horizontal' ? `dl.add_rect_filled_multicolor(p0, p1, ${a}, ${b}, ${b}, ${a});` : `dl.add_rect_filled_multicolor(p0, p1, ${a}, ${a}, ${b}, ${b});`); }
      if (bgt === 'image') o.line(`dl.add_image(s.${texOf({ asset: p.bgImage, texture: 'bg_texture' })}, p0, p1).build();`);
      o.out().line('}');
    }
    if (menu) { o.line('if let Some(_bar) = ui.begin_menu_bar() {').in(); emitChildren(L, o, menu.children); o.out().line('}'); }
    emitChildren(L, o, w.children, abs);
    o.out().line('});').out();
    if (p.closable) o.out().line('}');
    o.line();
  }
  if (custom(project, 'rs', 'end')) custom(project, 'rs', 'end').split('\n').forEach(x => o.line(x));
  o.out().line('}');
  return { files: { 'ui.rs': o.toString() + '\n' }, main: 'ui.rs', shaders: [] };
}
function comboVar(project, name) {
  let r = false; const walk = n => { if (n.type === 'Combo' && n.props.var === name) r = true; (n.children || []).forEach(walk); }; project.windows.forEach(walk); return r;
}

// Entry
export function generate(project, opts) {
  opts = { lang: 'cpp', version: 19300, docking: false, includeStyle: true, backend: 'none', fnName: 'RenderUI', styleFn: 'ApplyStyle', ...opts };
  opts.versionName = (VERSIONS.find(v => v[1] === opts.version) || [String(opts.version)])[0];
  setContext(project, opts);
  const g = { cpp: genCpp, 'py-bundle': genPy, 'py-imgui': genPy, csharp: genCs, rust: genRs }[opts.lang] || genCpp;
  const out = g(project, opts);
  out.vendor ||= {}; out.assets ||= Object.fromEntries(usedAssets(project).map(a => ['assets/' + assetFile(a), a]));
  if (usesIcons(project) && opts.lang !== 'cpp') { out.vendor['fonts/fa-solid-900.ttf'] = 'fa-solid-900.ttf'; out.vendor['fonts/LICENSE-fontawesome.txt'] = 'LICENSE-fontawesome.txt'; }
  return out;
}
function setContext(project, opts) {
  OPTS = opts; ASSETS = project.assets || {}; NODES = new Map();
  STR_MODE = { cpp: 'cpp', csharp: 'cs', rust: 'rs' }[opts.lang] || 'py';
  const walk = n => { NODES.set(n.id, n); (n.children || []).forEach(walk); }; (project.windows || []).forEach(walk);
}

// Single-widget snippet for the context menu ("Copy code").
export function snippet(node, opts) {
  opts = { lang: 'cpp', version: 19300, ...opts };
  if (opts.project) setContext(opts.project, opts);
  const L = { cpp: cppLang, 'py-bundle': pyLang, 'py-imgui': pyLang, csharp: csLang, rust: rsLang }[opts.lang](opts);
  const o = new Out(); wrap(L, o, node, false, t => L.item(t, norm(node))); return o.toString();
}
