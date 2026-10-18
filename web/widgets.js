// Widget registry: properties (drive the inspector + codegen) and design-time HTML that mimics Dear ImGui.

// Shader colors / mouse settings (edited by the Shader settings panel, not the generic inspector)
const SHADER_CFG_PROPS = [{ k: 'shaderCustom', t: 'hidden', def: false }, { k: 'shaderColors', t: 'hidden', def: null }, { k: 'shaderHue', t: 'hidden', def: null }, { k: 'shaderSat', t: 'hidden', def: null }, { k: 'shaderMouse', t: 'hidden', def: true }];
export const shaderCfgJson = p => JSON.stringify({ custom: !!p.shaderCustom, colors: p.shaderColors, hue: p.shaderHue, sat: p.shaderSat, mouse: p.shaderMouse !== false });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// "Label##id" shows "Label"; "###id" hides everything after
export const shown = l => String(l ?? '').split('##')[0];
export const ICON_RE = /\{icon:([A-Z0-9_]+)\}/g;
export const ICONS_CP = {}; // ICON_FA_ name (without prefix) to codepoint, filled by the app
// the space after an icon would collapse inside flex layouts, so keep it as &nbsp;
export const tx = s => esc(s).replace(/( ?){icon:([A-Z0-9_]+)}( ?)/g, (m, a, n, b) => ICONS_CP[n] ? `${a ? '&nbsp;' : ''}<span class="fa">${String.fromCodePoint(ICONS_CP[n])}</span>${b ? '&nbsp;' : ''}` : m);
export const lb = s => tx(shown(s));
const S = (k, def, label) => ({ k, t: 'str', def, label });
const N = (k, def, label, step = 1) => ({ k, t: 'num', def, label, step });
const I = (k, def, label) => ({ k, t: 'int', def, label });
const B = (k, def, label) => ({ k, t: 'bool', def, label });
const SEL = (k, def, opts, label) => ({ k, t: 'sel', def, opts, label });
const V2 = (k, def, label) => ({ k, t: 'vec2', def, label });
const C4 = (k, def, label) => ({ k, t: 'color', def, label });
const L = (k, def, label) => ({ k, t: 'lines', def, label });
const FL = (k, opts, label) => ({ k, t: 'flags', def: [], opts, label });

export const WINDOW_FLAGS = ['NoTitleBar', 'NoResize', 'NoMove', 'NoScrollbar', 'NoScrollWithMouse', 'NoCollapse', 'AlwaysAutoResize',
  'NoBackground', 'NoSavedSettings', 'NoMouseInputs', 'HorizontalScrollbar', 'NoFocusOnAppearing', 'NoBringToFrontOnFocus',
  'AlwaysVerticalScrollbar', 'NoNavInputs', 'NoDocking'];
export const INPUT_FLAGS = ['Password', 'ReadOnly', 'CharsDecimal', 'CharsHexadecimal', 'CharsUppercase', 'CharsNoBlank', 'AutoSelectAll', 'EnterReturnsTrue'];
export const TABLE_FLAGS = ['Borders', 'RowBg', 'Resizable', 'Reorderable', 'Hideable', 'Sortable', 'ScrollY', 'SizingFixedFit', 'SizingStretchSame', 'BordersInnerV', 'BordersOuter'];
export const SLIDER_FLAGS = ['AlwaysClamp', 'Logarithmic', 'NoRoundToFormat', 'NoInput'];
export const COLOR_FLAGS = ['NoAlpha', 'NoInputs', 'NoLabel', 'NoPicker', 'NoTooltip', 'NoSidePreview', 'AlphaBar', 'DisplayHex', 'PickerHueWheel'];
export const TREE_FLAGS = ['DefaultOpen', 'Leaf', 'Bullet', 'OpenOnArrow', 'OpenOnDoubleClick', 'Framed', 'SpanAvailWidth'];
export const TAB_FLAGS = ['Reorderable', 'AutoSelectNewTabs', 'TabListPopupButton', 'FittingPolicyScroll'];

const lbl = S('label', '', 'Label');
const v = (t) => ({ k: 'var', t: 'var', def: '', label: 'Variable', vt: t });

/* Each def:
   cat, name, container?, accepts?(childType)->bool, props[], value: {type, k} (state variable kind + default prop),
   frame: true when the item uses ItemWidth, html(n, ctx) */
export const DEFS = {
  // Text
  Text: { cat: 'Text', props: [S('text', 'Hello, world!', 'Text')], html: n => `<span class="ig-text">${tx(n.props.text)}</span>` },
  TextColored: { cat: 'Text', props: [S('text', 'Colored text', 'Text'), C4('color', [1, .8, .2, 1], 'Color')],
    html: n => `<span class="ig-text" style="color:${rgbaC(n.props.color)}">${tx(n.props.text)}</span>` },
  TextWrapped: { cat: 'Text', props: [S('text', 'This text wraps when it reaches the edge of the window. Use it for longer descriptions.', 'Text')],
    html: n => `<span class="ig-text wrap">${tx(n.props.text)}</span>`, fill: true },
  TextDisabled: { cat: 'Text', props: [S('text', 'Disabled text', 'Text')], html: n => `<span class="ig-text dis">${tx(n.props.text)}</span>` },
  BulletText: { cat: 'Text', props: [S('text', 'Bullet point', 'Text')], html: n => `<span class="ig-text"><i class="ig-bullet"></i>${tx(n.props.text)}</span>` },
  LabelText: { cat: 'Text', frame: true, props: [S('label', 'Label', 'Label'), S('text', 'Value', 'Text')],
    html: (n, c) => `<span class="ig-row"><span class="ig-text ig-w" style="${c.w(n)}">${tx(n.props.text)}</span><span class="ig-text">${lb(n.props.label)}</span></span>` },
  SeparatorText: { cat: 'Text', props: [S('label', 'Section', 'Label')], fill: true, minVer: 18903,
    html: n => `<div class="ig-septext"><i></i><span>${lb(n.props.label)}</span><i></i></div>` },
  TextLink: { cat: 'Text', props: [S('label', 'Open link', 'Label'), S('url', '', 'URL (TextLinkOpenURL)')], minVer: 19100,
    html: n => `<span class="ig-text link">${lb(n.props.label)}</span>` },

  // Buttons
  Button: { cat: 'Buttons', props: [S('label', 'Button', 'Label'), V2('size', [0, 0], 'Size (0 = auto, -1 = fill)'), { k: 'link', t: 'pagelink', def: '', label: 'Opens page' }],
    html: (n, c) => `<span class="ig-btn" data-act="${n.props.link ? 'link' : 'press'}" style="${c.sz(n.props.size)}">${lb(n.props.label)}</span>` },
  SmallButton: { cat: 'Buttons', props: [S('label', 'Small', 'Label')], html: n => `<span class="ig-btn small" data-act="press">${lb(n.props.label)}</span>` },
  ArrowButton: { cat: 'Buttons', props: [S('label', '##arrow', 'ID'), SEL('dir', 'Right', ['Left', 'Right', 'Up', 'Down'], 'Direction')],
    html: n => `<span class="ig-btn arrow" data-act="press">${{ Left: '◀', Right: '▶', Up: '▲', Down: '▼' }[n.props.dir]}</span>` },
  Checkbox: { cat: 'Buttons', props: [S('label', 'Checkbox', 'Label'), v('bool'), B('value', true, 'Default')], value: { type: 'bool' },
    html: (n, c) => `<span class="ig-check" data-act="toggle"><span class="ig-box">${c.val(n) ? '<i class="ig-tick"></i>' : ''}</span>${c.lab(n)}</span>` },
  RadioButton: { cat: 'Buttons', props: [S('label', 'Option A', 'Label'), v('int'), I('option', 0, 'This button\'s value'), I('value', 0, 'Default (shared var)')], value: { type: 'int' },
    html: (n, c) => `<span class="ig-check" data-act="radio"><span class="ig-box round">${c.val(n) === n.props.option ? '<i class="ig-dot"></i>' : ''}</span>${c.lab(n)}</span>` },
  Selectable: { cat: 'Buttons', fill: true, props: [S('label', 'Selectable item', 'Label'), { k: 'link', t: 'pagelink', def: '', label: 'Opens page' }, v('bool'), B('value', false, 'Default selected')], value: { type: 'bool' },
    html: (n, c) => `<div class="ig-selectable ${(n.props.link ? c.linkActive(n) : c.val(n)) ? 'on' : ''}" data-act="${n.props.link ? 'link' : 'toggle'}">${lb(n.props.label)}</div>` },

  // Inputs
  InputText: { cat: 'Inputs', frame: true, props: [S('label', 'Input', 'Label'), v('str'), S('value', '', 'Default'), S('hint', '', 'Hint (WithHint)'), I('bufSize', 256, 'Buffer size'), FL('flags', INPUT_FLAGS, 'Flags')], value: { type: 'str' },
    html: (n, c) => `<span class="ig-row"><input class="ig-frame ig-w" data-act="text" style="${c.w(n)}" type="${n.props.flags?.includes('Password') ? 'password' : 'text'}" placeholder="${esc(n.props.hint)}" value="${esc(c.val(n))}">${c.lab(n)}</span>` },
  InputTextMultiline: { cat: 'Inputs', props: [S('label', '##multiline', 'Label'), v('str'), L('value', 'Line 1\nLine 2', 'Default'), I('bufSize', 1024, 'Buffer size'), V2('size', [-1, 80], 'Size'), FL('flags', INPUT_FLAGS, 'Flags')], value: { type: 'str' },
    html: (n, c) => `<span class="ig-row"><textarea class="ig-frame" data-act="text" style="${c.sz(n.props.size, true)}">${esc(c.val(n))}</textarea>${c.lab(n)}</span>` },
  InputInt: { cat: 'Inputs', frame: true, props: [S('label', 'Input int', 'Label'), v('int'), I('value', 0, 'Default'), I('step', 1, 'Step')], value: { type: 'int' },
    html: (n, c) => `<span class="ig-row"><span class="ig-w ig-row tight" style="${c.w(n)}"><input class="ig-frame grow" data-act="num" value="${c.val(n)}">${n.props.step ? '<span class="ig-btn sq" data-act="dec">-</span><span class="ig-btn sq" data-act="inc">+</span>' : ''}</span>${c.lab(n)}</span>` },
  InputFloat: { cat: 'Inputs', frame: true, props: [S('label', 'Input float', 'Label'), v('float'), N('value', 0, 'Default', .1), N('step', 0, 'Step', .1), S('format', '%.3f', 'Format')], value: { type: 'float' },
    html: (n, c) => `<span class="ig-row"><span class="ig-w ig-row tight" style="${c.w(n)}"><input class="ig-frame grow" data-act="num" value="${fmt(n.props.format, c.val(n))}">${n.props.step ? '<span class="ig-btn sq" data-act="dec">-</span><span class="ig-btn sq" data-act="inc">+</span>' : ''}</span>${c.lab(n)}</span>` },
  SliderFloat: { cat: 'Inputs', frame: true, props: [S('label', 'Slider float', 'Label'), v('float'), N('value', .5, 'Default', .1), N('min', 0, 'Min', .1), N('max', 1, 'Max', .1), S('format', '%.3f', 'Format'), FL('flags', SLIDER_FLAGS, 'Flags')], value: { type: 'float' },
    html: (n, c) => slider(n, c, fmt(n.props.format, c.val(n))) },
  SliderInt: { cat: 'Inputs', frame: true, props: [S('label', 'Slider int', 'Label'), v('int'), I('value', 50, 'Default'), I('min', 0, 'Min'), I('max', 100, 'Max'), S('format', '%d', 'Format'), FL('flags', SLIDER_FLAGS, 'Flags')], value: { type: 'int' },
    html: (n, c) => slider(n, c, fmt(n.props.format, c.val(n))) },
  SliderAngle: { cat: 'Inputs', frame: true, props: [S('label', 'Angle', 'Label'), v('float'), N('value', 0, 'Default (radians)', .1), N('min', -360, 'Min (deg)'), N('max', 360, 'Max (deg)')], value: { type: 'float' },
    html: (n, c) => slider(n, c, Math.round(c.val(n) * 180 / Math.PI) + ' deg', c.val(n) * 180 / Math.PI) },
  DragFloat: { cat: 'Inputs', frame: true, props: [S('label', 'Drag float', 'Label'), v('float'), N('value', 1, 'Default', .1), N('speed', .01, 'Speed', .01), N('min', 0, 'Min'), N('max', 0, 'Max (0,0 = none)'), S('format', '%.3f', 'Format')], value: { type: 'float' },
    html: (n, c) => `<span class="ig-row"><span class="ig-frame ig-w center" data-act="drag" style="${c.w(n)}">${fmt(n.props.format, c.val(n))}</span>${c.lab(n)}</span>` },
  DragInt: { cat: 'Inputs', frame: true, props: [S('label', 'Drag int', 'Label'), v('int'), I('value', 10, 'Default'), N('speed', 1, 'Speed', .1), I('min', 0, 'Min'), I('max', 0, 'Max (0,0 = none)')], value: { type: 'int' },
    html: (n, c) => `<span class="ig-row"><span class="ig-frame ig-w center" data-act="drag" style="${c.w(n)}">${c.val(n)}</span>${c.lab(n)}</span>` },
  Combo: { cat: 'Inputs', frame: true, props: [S('label', 'Combo', 'Label'), v('int'), I('value', 0, 'Default index'), L('items', 'Option 1\nOption 2\nOption 3', 'Items')], value: { type: 'int' },
    html: (n, c) => `<span class="ig-row"><span class="ig-frame ig-w ig-combo" data-act="combo" style="${c.w(n)}"><span>${esc(lines(n.props.items)[c.val(n)] ?? '')}</span><b class="ig-arrowbox">▼</b></span>${c.lab(n)}</span>` },
  ListBox: { cat: 'Inputs', frame: true, props: [S('label', 'List', 'Label'), v('int'), I('value', 0, 'Default index'), L('items', 'Apple\nBanana\nCherry\nKiwi', 'Items'), I('height', 4, 'Height (items)')], value: { type: 'int' },
    html: (n, c) => `<span class="ig-row"><span class="ig-frame ig-w ig-list" style="${c.w(n)};height:${n.props.height * 17 + 6}px">${lines(n.props.items).map((it, i) => `<div class="ig-selectable ${i === c.val(n) ? 'on' : ''}" data-act="pick" data-i="${i}">${esc(it)}</div>`).join('')}</span>${c.lab(n)}</span>` },
  ColorEdit3: { cat: 'Inputs', frame: true, props: [S('label', 'Color', 'Label'), v('col3'), C4('value', [.4, .7, 1, 1], 'Default'), FL('flags', COLOR_FLAGS, 'Flags')], value: { type: 'col3' },
    html: (n, c) => colorEdit(n, c, 3) },
  ColorEdit4: { cat: 'Inputs', frame: true, props: [S('label', 'Color RGBA', 'Label'), v('col4'), C4('value', [1, .4, .4, 1], 'Default'), FL('flags', COLOR_FLAGS, 'Flags')], value: { type: 'col4' },
    html: (n, c) => colorEdit(n, c, 4) },
  ColorPicker4: { cat: 'Inputs', props: [S('label', 'Picker', 'Label'), v('col4'), C4('value', [.2, .8, .5, 1], 'Default'), FL('flags', COLOR_FLAGS, 'Flags')], value: { type: 'col4' },
    html: (n, c) => { const col = c.val(n); return `<span class="ig-row"><span class="ig-picker"><span class="sv" style="background:linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hue(col)},100%,50%))"></span><span class="hue"></span><span class="prev" style="background:${rgbaC(col)}"></span></span>${c.lab(n)}</span>`; } },

  // Display
  ProgressBar: { cat: 'Display', props: [N('fraction', .6, 'Fraction', .05), V2('size', [-1, 0], 'Size (-1 = fill)'), S('overlay', '', 'Overlay text'), v('float'), B('animate', false, 'Bind to variable')], value: { type: 'float', k: 'fraction' },
    html: (n, c) => { const f = n.props.animate ? c.val(n) : n.props.fraction; return `<span class="ig-frame ig-progress" style="${c.sz(n.props.size, true)}"><i style="width:${Math.max(0, Math.min(1, f)) * 100}%"></i><span>${esc(n.props.overlay || Math.round(f * 100) + '%')}</span></span>`; } },
  PlotLines: { cat: 'Display', frame: true, props: [S('label', 'Lines', 'Label'), S('values', '0.1,0.5,0.3,0.8,0.6,0.9,0.4,0.7,0.2,0.5', 'Values (csv)'), I('height', 60, 'Height'), S('overlay', '', 'Overlay')],
    html: (n, c) => plot(n, c, false) },
  PlotHistogram: { cat: 'Display', frame: true, props: [S('label', 'Histogram', 'Label'), S('values', '0.2,0.6,0.4,0.9,0.7,0.3,0.5', 'Values (csv)'), I('height', 60, 'Height'), S('overlay', '', 'Overlay')],
    html: (n, c) => plot(n, c, true) },
  Image: { cat: 'Display', props: [{ k: 'asset', t: 'asset', def: '', label: 'Image' }, V2('size', [96, 96], 'Size'), S('texture', 'my_texture', 'Texture variable'), S('src', '', 'Preview URL (no asset)')],
    html: (n, c) => { const url = c.asset(n.props.asset) || n.props.src; return `<span class="ig-image" style="${c.sz(n.props.size, true)};${url ? `background-image:url('${esc(url)}');border:0` : ''}">${url ? '' : 'Choose an image'}</span>`; } },
  Icon: { cat: 'Text', props: [{ k: 'icon', t: 'icon', def: 'STAR', label: 'Icon' }, C4('color', [1, 1, 1, 1], 'Color')],
    html: n => `<span class="ig-text" style="color:${rgbaC(n.props.color)}">${tx('{icon:' + n.props.icon + '}')}</span>` },
  Shader: { cat: 'Display', props: [SEL('shader', 'Galaxy', () => Object.keys(SHADER_LIST), 'Shader'), V2('size', [-1, 160], 'Size (-1 = fill avail)'), N('opacity', 1, 'Preview opacity', .05), ...SHADER_CFG_PROPS],
    html: (n, c) => `<span class="ig-shader" style="${c.sz(n.props.size, true)}"><canvas data-shader="${esc(n.props.shader)}" data-key="${n.id}" data-opacity="${n.props.opacity}" data-cfg="${esc(shaderCfgJson(n.props))}"></canvas></span>` },

  // Layout
  Separator: { cat: 'Layout', fill: true, props: [], html: () => `<div class="ig-sep"></div>` },
  Spacing: { cat: 'Layout', props: [I('count', 1, 'Count')], html: n => `<div class="ig-spacing" style="height:${n.props.count * 4}px"></div>` },
  NewLine: { cat: 'Layout', props: [], html: () => `<div class="ig-newline"></div>` },
  Dummy: { cat: 'Layout', props: [V2('size', [20, 20], 'Size')], html: (n, c) => `<span class="ig-dummy" style="${c.sz(n.props.size, true)}"></span>` },
  Group: { cat: 'Layout', container: true, props: [], html: (n, c) => `<div class="ig-group">${c.kids(n)}</div>` },
  Indent: { cat: 'Layout', container: true, props: [N('amount', 0, 'Width (0 = IndentSpacing)')], fill: true,
    html: (n, c) => `<div class="ig-indent" style="padding-left:${n.props.amount || 'var(--IndentSpacing)'}${n.props.amount ? 'px' : ''}">${c.kids(n)}</div>` },
  Child: { cat: 'Layout', container: true, props: [S('label', 'child', 'ID'), V2('size', [0, 150], 'Size (0 = fill)'), B('border', true, 'Border'), FL('flags', WINDOW_FLAGS.slice(0, 8), 'Window flags')], fill: true,
    html: (n, c) => `<div class="ig-child ${n.props.border ? 'border' : ''}" style="${c.sz(n.props.size, true, true)}">${c.kids(n)}</div>` },
  CollapsingHeader: { cat: 'Layout', container: true, fill: true, props: [S('label', 'Header', 'Label'), B('defaultOpen', true, 'Default open')],
    html: (n, c) => { const open = c.open(n); return `<div class="ig-header" data-act="fold"><b class="ig-arrow">${open ? '▼' : '▶'}</b>${lb(n.props.label)}</div>${open ? `<div class="ig-fold">${c.kids(n)}</div>` : ''}`; } },
  TreeNode: { cat: 'Layout', container: true, fill: true, props: [S('label', 'Tree node', 'Label'), FL('flags', TREE_FLAGS, 'Flags')],
    html: (n, c) => { const open = c.open(n); return `<div class="ig-tree" data-act="fold"><b class="ig-arrow">${open ? '▼' : '▶'}</b>${lb(n.props.label)}</div>${open ? `<div class="ig-fold ig-indent" style="padding-left:var(--IndentSpacing)">${c.kids(n)}</div>` : ''}`; } },
  TabBar: { cat: 'Layout', container: true, fill: true, accepts: t => t === 'TabItem', props: [S('label', 'tabs', 'ID'), FL('flags', TAB_FLAGS, 'Flags')],
    html: (n, c) => { const act = c.activeTab(n); return `<div class="ig-tabbar">${n.children.map(t => `<span class="ig-tab ${t.id === act ? 'on' : ''}" data-act="tab" data-tab="${t.id}" data-id="${t.id}">${lb(t.props.label)}</span>`).join('')}</div><div class="ig-tabline"></div>${n.children.filter(t => t.id === act).map(t => `<div class="ig-tabbody" data-id="${t.id}" data-container="${t.id}">${c.kids(t)}</div>`).join('')}`; } },
  TabItem: { cat: 'Layout', container: true, parent: 'TabBar', props: [S('label', 'Tab', 'Label')], html: () => '' },
  Table: { cat: 'Layout', container: true, fill: true, props: [S('label', 'table', 'ID'), I('columns', 3, 'Columns'), L('headers', 'Name\nValue\nInfo', 'Headers (empty = none)'), FL('flags', TABLE_FLAGS, 'Flags')],
    html: (n, c) => {
      const cols = Math.max(1, n.props.columns | 0), hs = lines(n.props.headers), f = n.props.flags || [];
      const rows = []; const kids = n.children.filter(k => !k.props.hidden);
      for (let i = 0; i < Math.max(kids.length, 1); i += cols) rows.push(kids.slice(i, i + cols));
      const border = f.includes('Borders') ? 'b' : '';
      return `<table class="ig-table ${border} ${f.includes('RowBg') ? 'rowbg' : ''}">${hs.length ? `<tr>${Array.from({ length: cols }, (_, i) => `<th>${esc(hs[i] ?? '')}</th>`).join('')}</tr>` : ''}${rows.map(r => `<tr>${Array.from({ length: cols }, (_, i) => `<td>${r[i] ? c.one(r[i]) : ''}</td>`).join('')}</tr>`).join('')}</table>`;
    } },
  Pages: { cat: 'Layout', container: true, fill: true, accepts: t => t === 'Page', props: [S('label', 'Pages', 'Name'), v('int'), I('value', 0, 'Start page')], value: { type: 'int' },
    html: (n, c) => {
      const act = c.activePage(n), pg = n.children[act];
      const strip = c.design ? `<div class="ig-pagestrip">${n.children.map((p, i) => `<span class="pchip ${i === act ? 'on' : ''}" data-pagechip="${n.id}" data-i="${i}" title="Design-only page switcher">${lb(p.props.label)}</span>`).join('')}</div>` : '';
      return strip + (pg ? `<div class="ig-page" data-id="${pg.id}">${c.kids(pg)}</div>` : '');
    } },
  Page: { cat: 'Layout', container: true, parent: 'Pages', props: [S('label', 'Page', 'Name')], html: () => '' },
  CustomCode: { cat: 'Advanced', fill: true, props: [S('label', 'Custom code', 'Name'), { k: 'code', t: 'code', def: {}, label: 'Code (inserted here)' }, I('height', 22, 'Preview height')],
    html: n => `<div class="ig-custom" style="min-height:${n.props.height}px"><b>&lt;/&gt;</b> ${esc(n.props.label)}</div>` },
  MenuBar: { cat: 'Menus', container: true, fill: true, accepts: t => t === 'Menu', props: [], html: () => '' }, // rendered by the window
  Menu: { cat: 'Menus', container: true, accepts: t => ['Menu', 'MenuItem', 'Separator'].includes(t), props: [S('label', 'File', 'Label')],
    html: (n, c) => `<div class="ig-menuitem sub">${lb(n.props.label)}<b>▶</b></div>` },
  MenuItem: { cat: 'Menus', props: [S('label', 'Open', 'Label'), S('shortcut', 'Ctrl+O', 'Shortcut'), B('checkable', false, 'Checkable'), v('bool'), B('value', false, 'Default checked')], value: { type: 'bool' },
    html: (n, c) => `<div class="ig-menuitem"><span class="ck">${n.props.checkable && c.val(n) ? '✔' : ''}</span>${lb(n.props.label)}<span class="sc">${esc(n.props.shortcut)}</span></div>` },
};

export const SHADER_LIST = {}; // filled by app from shaders.js

// common props every widget gets in the inspector
export const COMMON = [B('sameLine', false, 'Same line (SameLine)'), N('sameLineOffset', 0, 'SameLine offset'), N('width', 0, 'Item width (0 = default, <0 = from right)'),
  B('disabled', false, 'Disabled (BeginDisabled)'), S('tooltip', '', 'Tooltip'), { k: 'onEvent', t: 'code', def: {}, label: 'On click / change code' }, S('comment', '', 'Code comment')];

// Props hidden in Simple mode
const ADV = new Set(['format', 'bufSize', 'step', 'speed', 'var', 'animate', 'texture', 'src', 'sameLineOffset', 'comment', 'onEvent', 'disabled', 'option']);
for (const d of [...Object.values(DEFS).flatMap(d => d.props), ...COMMON]) if (ADV.has(d.k) || d.t === 'flags') d.adv = true;
export const SIMPLE_TYPES = new Set(['Text', 'TextColored', 'SeparatorText', 'Icon', 'Button', 'Checkbox', 'RadioButton', 'Selectable', 'InputText', 'SliderFloat', 'SliderInt',
  'Combo', 'ColorEdit4', 'ProgressBar', 'Image', 'Shader', 'Separator', 'Spacing', 'Child', 'CollapsingHeader', 'TabBar', 'Pages', 'Table', 'MenuBar']);

export const CATEGORIES = ['Text', 'Buttons', 'Inputs', 'Display', 'Layout', 'Menus', 'Advanced'];

// Helpers
export function lines(s) { return String(s ?? '').split('\n').map(x => x.trim()).filter(Boolean); }
export function rgbaC(c) { c = c || [1, 1, 1, 1]; return `rgba(${c.map((x, i) => i < 3 ? Math.round(x * 255) : x).join(',')})`; }
export function fmt(f, v) {
  v = Number(v) || 0;
  return String(f || '%.3f').replace(/%(\d*)\.?(\d*)([dfi])/, (m, w, p, t) => t === 'f' ? v.toFixed(p === '' ? 6 : +p) : String(Math.round(v))).replace(/%%/g, '%');
}
function hue(c) {
  const [r, g, b] = c, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return Math.round(h * 60 + 360) % 360;
}
function slider(n, c, text, val) {
  const { min, max } = n.props; val ??= c.val(n);
  const t = max === min ? 0 : Math.max(0, Math.min(1, (val - min) / (max - min)));
  return `<span class="ig-row"><span class="ig-frame ig-w ig-slider" data-act="slide" style="${c.w(n)}"><i class="ig-grab" style="left:calc(${t} * (100% - var(--GrabMinSize) - 4px) + 2px)"></i><span>${esc(text)}</span></span>${c.lab(n)}</span>`;
}
function colorEdit(n, c, k) {
  const col = c.val(n), f = n.props.flags || [], hex = f.includes('DisplayHex');
  const comps = hex ? [`#${col.slice(0, k === 4 && !f.includes('NoAlpha') ? 4 : 3).map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`]
    : (k === 4 && !f.includes('NoAlpha') ? ['R', 'G', 'B', 'A'] : ['R', 'G', 'B']).map((ch, i) => `${ch}:${Math.round(col[i] * 255)}`);
  return `<span class="ig-row"><span class="ig-w ig-row tight" style="${c.w(n)}">${f.includes('NoInputs') ? '' : comps.map(x => `<span class="ig-frame grow center">${x}</span>`).join('')}<span class="ig-swatch" style="background:${rgbaC(col)}"></span></span>${f.includes('NoLabel') ? '' : c.lab(n)}</span>`;
}
function plot(n, c, hist) {
  const vals = String(n.props.values).split(',').map(Number).filter(x => !isNaN(x));
  const mn = Math.min(...vals, 0), mx = Math.max(...vals, 1e-6), H = n.props.height, W = 100;
  const y = v => H - 4 - ((v - mn) / (mx - mn || 1)) * (H - 8);
  const svg = hist
    ? vals.map((v, i) => `<rect x="${(i / vals.length) * W + .4}" width="${W / vals.length - .8}" y="${y(v)}" height="${H - 4 - y(v)}" fill="var(--c-PlotHistogram)"/>`).join('')
    : `<polyline fill="none" stroke="var(--c-PlotLines)" stroke-width="1.2" vector-effect="non-scaling-stroke" points="${vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * W},${y(v)}`).join(' ')}"/>`;
  return `<span class="ig-row"><span class="ig-frame ig-w ig-plot" style="${c.w(n)};height:${H}px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${svg}</svg>${n.props.overlay ? `<span>${esc(n.props.overlay)}</span>` : ''}</span>${c.lab(n)}</span>`;
}

// Node factory
let uid = Date.now() % 100000;
export const newId = () => 'n' + (uid++).toString(36);

export function defaultsFor(type) {
  const d = DEFS[type], p = {};
  for (const pr of [...(d?.props || []), ...COMMON]) p[pr.k] = structuredClone(pr.def);
  return p;
}
export function makeNode(type, props = {}, children) {
  const n = { id: newId(), type, props: Object.assign(defaultsFor(type), props) };
  if (DEFS[type]?.container) n.children = children || [];
  return n;
}
export function makeWindow(props = {}, children = []) {
  return { id: newId(), type: 'Window', props: Object.assign({ title: 'Window', x: 60, y: 60, w: 360, h: 300, flags: [], layout: 'flow', cond: 'FirstUseEver',
    closable: false, bgType: 'default', bgColor: [.1, .1, .14, 1], bgColor2: [.25, .1, .35, 1], bgDir: 'vertical', bgImage: '', bgImageOpacity: 1,
    shader: '', shaderOpacity: 1, shaderCustom: false, shaderColors: null, shaderHue: null, shaderSat: null, shaderMouse: true, bgAlpha: -1, comment: '' }, props), children };
}
