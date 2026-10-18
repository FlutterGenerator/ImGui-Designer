// ImGuiStyle defaults + color presets. Colors are canonical (latest) ImGuiCol_ names; codegen maps them per version.

export const STYLE_VARS = [
  // name, kind ('f' float | 'v' vec2), default, min, max, minVersion
  ['Alpha', 'f', 1, 0.1, 1], ['DisabledAlpha', 'f', 0.6, 0, 1],
  ['WindowPadding', 'v', [8, 8], 0, 40], ['WindowRounding', 'f', 0, 0, 16], ['WindowBorderSize', 'f', 1, 0, 4],
  ['WindowMinSize', 'v', [32, 32], 1, 200], ['WindowTitleAlign', 'v', [0, 0.5], 0, 1],
  ['ChildRounding', 'f', 0, 0, 16], ['ChildBorderSize', 'f', 1, 0, 4], ['PopupRounding', 'f', 0, 0, 16], ['PopupBorderSize', 'f', 1, 0, 4],
  ['FramePadding', 'v', [4, 3], 0, 20], ['FrameRounding', 'f', 0, 0, 12], ['FrameBorderSize', 'f', 0, 0, 3],
  ['ItemSpacing', 'v', [8, 4], 0, 30], ['ItemInnerSpacing', 'v', [4, 4], 0, 20], ['CellPadding', 'v', [4, 2], 0, 20],
  ['IndentSpacing', 'f', 21, 0, 40], ['ScrollbarSize', 'f', 14, 1, 30], ['ScrollbarRounding', 'f', 9, 0, 12],
  ['GrabMinSize', 'f', 12, 1, 30], ['GrabRounding', 'f', 0, 0, 12], ['TabRounding', 'f', 4, 0, 12], ['TabBorderSize', 'f', 0, 0, 2],
  ['ButtonTextAlign', 'v', [0.5, 0.5], 0, 1], ['SelectableTextAlign', 'v', [0, 0], 0, 1],
  ['SeparatorTextBorderSize', 'f', 3, 0, 10, 18903], ['SeparatorTextAlign', 'v', [0, 0.5], 0, 1, 18903], ['SeparatorTextPadding', 'v', [20, 3], 0, 40, 18903],
];

// [name, minVersion, renamedFrom (pre-version name), dockingOnly]
export const COLORS = [
  ['Text'], ['TextDisabled'], ['WindowBg'], ['ChildBg'], ['PopupBg'], ['Border'], ['BorderShadow'],
  ['FrameBg'], ['FrameBgHovered'], ['FrameBgActive'], ['TitleBg'], ['TitleBgActive'], ['TitleBgCollapsed'], ['MenuBarBg'],
  ['ScrollbarBg'], ['ScrollbarGrab'], ['ScrollbarGrabHovered'], ['ScrollbarGrabActive'], ['CheckMark'], ['CheckboxSelectedBg', 19208], ['SliderGrab'], ['SliderGrabActive'],
  ['Button'], ['ButtonHovered'], ['ButtonActive'], ['Header'], ['HeaderHovered'], ['HeaderActive'],
  ['Separator'], ['SeparatorHovered'], ['SeparatorActive'], ['ResizeGrip'], ['ResizeGripHovered'], ['ResizeGripActive'],
  ['InputTextCursor', 19200], ['TabHovered'], ['Tab'], ['TabSelected', 19009, 'TabActive'], ['TabSelectedOverline', 19009],
  ['TabDimmed', 19009, 'TabUnfocused'], ['TabDimmedSelected', 19009, 'TabUnfocusedActive'], ['TabDimmedSelectedOverline', 19009],
  ['DockingPreview', 0, null, true], ['DockingEmptyBg', 0, null, true],
  ['PlotLines'], ['PlotLinesHovered'], ['PlotHistogram'], ['PlotHistogramHovered'],
  ['TableHeaderBg'], ['TableBorderStrong'], ['TableBorderLight'], ['TableRowBg'], ['TableRowBgAlt'],
  ['TextLink', 19100], ['TextSelectedBg'], ['TreeLines', 19200], ['DragDropTarget'], ['DragDropTargetBg', 19205], ['UnsavedMarker', 19204], ['NavCursor', 19104, 'NavHighlight'],
  ['NavWindowingHighlight'], ['NavWindowingDimBg'], ['ModalWindowDimBg'],
];

const DARK = {
  Text: [1, 1, 1, 1], TextDisabled: [.5, .5, .5, 1], WindowBg: [.06, .06, .06, .94], ChildBg: [0, 0, 0, 0], PopupBg: [.08, .08, .08, .94],
  Border: [.43, .43, .5, .5], BorderShadow: [0, 0, 0, 0], FrameBg: [.16, .29, .48, .54], FrameBgHovered: [.26, .59, .98, .4], FrameBgActive: [.26, .59, .98, .67],
  TitleBg: [.04, .04, .04, 1], TitleBgActive: [.16, .29, .48, 1], TitleBgCollapsed: [0, 0, 0, .51], MenuBarBg: [.14, .14, .14, 1],
  ScrollbarBg: [.02, .02, .02, .53], ScrollbarGrab: [.31, .31, .31, 1], ScrollbarGrabHovered: [.41, .41, .41, 1], ScrollbarGrabActive: [.51, .51, .51, 1],
  CheckMark: [.26, .59, .98, 1], CheckboxSelectedBg: [.225, .485, .805, .449], SliderGrab: [.24, .52, .88, 1], SliderGrabActive: [.26, .59, .98, 1],
  Button: [.26, .59, .98, .4], ButtonHovered: [.26, .59, .98, 1], ButtonActive: [.06, .53, .98, 1],
  Header: [.26, .59, .98, .31], HeaderHovered: [.26, .59, .98, .8], HeaderActive: [.26, .59, .98, 1],
  Separator: [.43, .43, .5, .5], SeparatorHovered: [.1, .4, .75, .78], SeparatorActive: [.1, .4, .75, 1],
  ResizeGrip: [.26, .59, .98, .2], ResizeGripHovered: [.26, .59, .98, .67], ResizeGripActive: [.26, .59, .98, .95],
  InputTextCursor: [1, 1, 1, 1], TabHovered: [.26, .59, .98, .8], Tab: [.18, .35, .58, .86], TabSelected: [.2, .41, .68, 1], TabSelectedOverline: [.26, .59, .98, 1],
  TabDimmed: [.07, .1, .15, .97], TabDimmedSelected: [.14, .26, .42, 1], TabDimmedSelectedOverline: [.5, .5, .5, 0],
  DockingPreview: [.26, .59, .98, .7], DockingEmptyBg: [.2, .2, .2, 1],
  PlotLines: [.61, .61, .61, 1], PlotLinesHovered: [1, .43, .35, 1], PlotHistogram: [.9, .7, 0, 1], PlotHistogramHovered: [1, .6, 0, 1],
  TableHeaderBg: [.19, .19, .2, 1], TableBorderStrong: [.31, .31, .35, 1], TableBorderLight: [.23, .23, .25, 1], TableRowBg: [0, 0, 0, 0], TableRowBgAlt: [1, 1, 1, .06],
  TextLink: [.26, .59, .98, 1], TextSelectedBg: [.26, .59, .98, .35], TreeLines: [.43, .43, .5, .5], DragDropTarget: [1, 1, 0, .9], DragDropTargetBg: [0, 0, 0, 0], UnsavedMarker: [1, 1, 1, 1], NavCursor: [.26, .59, .98, 1],
  NavWindowingHighlight: [1, 1, 1, .7], NavWindowingDimBg: [.8, .8, .8, .2], ModalWindowDimBg: [.8, .8, .8, .35],
};

const hex = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
const A = (c, a) => [...c.slice(0, 3), a];

// Build a complete palette from a handful of brand colors.
function palette({ bg, panel, frame, text, accent, accent2, border, dim, light = false }) {
  bg = hex(bg); panel = hex(panel ?? '#000000'); frame = hex(frame); text = hex(text); accent = hex(accent);
  accent2 = hex(accent2 ?? '#ffffff'); border = hex(border ?? '#444444'); dim = dim ? hex(dim) : mix(text, bg, .5);
  const hover = mix(accent, light ? [0, 0, 0] : [1, 1, 1], .15), active = mix(accent, light ? [0, 0, 0] : [1, 1, 1], .3);
  return {
    Text: A(text, 1), TextDisabled: A(dim, 1), WindowBg: A(bg, 1), ChildBg: A(panel, 0), PopupBg: A(mix(bg, panel, .5), .98),
    Border: A(border, .6), BorderShadow: [0, 0, 0, 0], FrameBg: A(frame, 1), FrameBgHovered: A(mix(frame, accent, .25), 1), FrameBgActive: A(mix(frame, accent, .4), 1),
    TitleBg: A(panel, 1), TitleBgActive: A(mix(panel, accent, .35), 1), TitleBgCollapsed: A(panel, .75), MenuBarBg: A(mix(bg, panel, .6), 1),
    ScrollbarBg: A(panel, .5), ScrollbarGrab: A(mix(frame, text, .2), 1), ScrollbarGrabHovered: A(mix(frame, text, .35), 1), ScrollbarGrabActive: A(accent, 1),
    CheckMark: A(accent, 1), CheckboxSelectedBg: A(mix(frame, accent, .35), 1), SliderGrab: A(accent, .9), SliderGrabActive: A(active, 1),
    Button: A(accent, .55), ButtonHovered: A(hover, .85), ButtonActive: A(active, 1),
    Header: A(accent, .4), HeaderHovered: A(hover, .7), HeaderActive: A(active, .9),
    Separator: A(border, .6), SeparatorHovered: A(hover, .8), SeparatorActive: A(active, 1),
    ResizeGrip: A(accent, .2), ResizeGripHovered: A(hover, .6), ResizeGripActive: A(active, .9),
    InputTextCursor: A(text, 1), TabHovered: A(hover, .8), Tab: A(mix(panel, accent, .2), 1), TabSelected: A(mix(panel, accent, .55), 1), TabSelectedOverline: A(accent, 1),
    TabDimmed: A(panel, 1), TabDimmedSelected: A(mix(panel, accent, .3), 1), TabDimmedSelectedOverline: A(accent, 0),
    DockingPreview: A(accent, .7), DockingEmptyBg: A(bg, 1),
    PlotLines: A(mix(text, bg, .3), 1), PlotLinesHovered: A(accent2, 1), PlotHistogram: A(accent, 1), PlotHistogramHovered: A(accent2, 1),
    TableHeaderBg: A(mix(frame, panel, .5), 1), TableBorderStrong: A(border, 1), TableBorderLight: A(mix(border, bg, .4), 1), TableRowBg: [0, 0, 0, 0], TableRowBgAlt: A(text, .04),
    TextLink: A(accent, 1), TextSelectedBg: A(accent, .35), TreeLines: A(border, .6), DragDropTarget: A(accent2, .9), DragDropTargetBg: [0, 0, 0, 0], UnsavedMarker: A(text, 1), NavCursor: A(accent, 1),
    NavWindowingHighlight: [1, 1, 1, .7], NavWindowingDimBg: [.8, .8, .8, .2], ModalWindowDimBg: A(light ? [.2, .2, .2] : [0, 0, 0], .55),
  };
}

const LIGHT = Object.fromEntries(Object.entries(DARK).map(([k, v]) => [k, v]));
Object.assign(LIGHT, {
  Text: [0, 0, 0, 1], TextDisabled: [.6, .6, .6, 1], WindowBg: [.94, .94, .94, 1], PopupBg: [1, 1, 1, .98], Border: [0, 0, 0, .3],
  FrameBg: [1, 1, 1, 1], TitleBg: [.96, .96, .96, 1], TitleBgActive: [.82, .82, .82, 1], TitleBgCollapsed: [1, 1, 1, .51], MenuBarBg: [.86, .86, .86, 1],
  ScrollbarBg: [.98, .98, .98, .53], ScrollbarGrab: [.69, .69, .69, .8], ScrollbarGrabHovered: [.49, .49, .49, .8], ScrollbarGrabActive: [.49, .49, .49, 1],
  SliderGrab: [.26, .59, .98, .78], SliderGrabActive: [.46, .54, .8, .6], Separator: [.39, .39, .39, .62], Tab: [.76, .8, .84, .93], TabSelected: [.6, .73, .88, 1],
  TabDimmed: [.92, .93, .94, .99], TabDimmedSelected: [.74, .82, .91, 1], PlotLines: [.39, .39, .39, 1], TableHeaderBg: [.78, .87, .98, 1],
  TableBorderStrong: [.57, .57, .64, 1], TableBorderLight: [.68, .68, .74, 1], TableRowBgAlt: [.3, .3, .3, .09], InputTextCursor: [0, 0, 0, 1],
  NavWindowingHighlight: [.7, .7, .7, .7], NavWindowingDimBg: [.2, .2, .2, .2], ModalWindowDimBg: [.2, .2, .2, .35],
});
const CLASSIC = Object.assign({}, DARK, {
  Text: [.9, .9, .9, 1], TextDisabled: [.6, .6, .6, 1], WindowBg: [0, 0, 0, .85], PopupBg: [.11, .11, .14, .92], Border: [.5, .5, .5, .5],
  FrameBg: [.43, .43, .43, .39], FrameBgHovered: [.47, .47, .69, .4], FrameBgActive: [.42, .41, .64, .69], TitleBg: [.27, .27, .54, .83],
  TitleBgActive: [.32, .32, .63, .87], MenuBarBg: [.4, .4, .55, .8], CheckMark: [.9, .9, .9, .5], SliderGrab: [1, 1, 1, .3], SliderGrabActive: [.41, .39, .8, .6],
  Button: [.35, .4, .61, .62], ButtonHovered: [.4, .48, .71, .79], ButtonActive: [.46, .54, .8, 1], Header: [.4, .4, .9, .45], HeaderHovered: [.45, .45, .9, .8],
  HeaderActive: [.53, .53, .87, .8], Tab: [.34, .34, .68, .79], TabSelected: [.4, .4, .73, .84], TabHovered: [.45, .45, .9, .8], TableHeaderBg: [.27, .27, .38, 1],
});

export const THEMES = {
  'Dear ImGui Dark': { colors: DARK },
  'Dear ImGui Light': { colors: LIGHT },
  'Dear ImGui Classic': { colors: CLASSIC },
  'Cherry': { colors: palette({ bg: '#1a1218', panel: '#231520', frame: '#3a1f33', text: '#f0dde8', accent: '#d6336c', accent2: '#ff8fab', border: '#4d2a42' }), vars: { WindowRounding: 6, FrameRounding: 4, GrabRounding: 4 } },
  'Dracula': { colors: palette({ bg: '#282a36', panel: '#21222c', frame: '#44475a', text: '#f8f8f2', accent: '#bd93f9', accent2: '#ff79c6', border: '#44475a', dim: '#6272a4' }), vars: { FrameRounding: 3, WindowRounding: 4 } },
  'Nord': { colors: palette({ bg: '#2e3440', panel: '#272c36', frame: '#3b4252', text: '#eceff4', accent: '#88c0d0', accent2: '#ebcb8b', border: '#4c566a' }), vars: { FrameRounding: 2, WindowRounding: 2 } },
  'Gruvbox': { colors: palette({ bg: '#282828', panel: '#1d2021', frame: '#3c3836', text: '#ebdbb2', accent: '#d79921', accent2: '#fb4934', border: '#504945', dim: '#928374' }) },
  'Catppuccin Mocha': { colors: palette({ bg: '#1e1e2e', panel: '#181825', frame: '#313244', text: '#cdd6f4', accent: '#cba6f7', accent2: '#f5c2e7', border: '#45475a', dim: '#7f849c' }), vars: { WindowRounding: 8, FrameRounding: 6, GrabRounding: 6, ChildRounding: 6, PopupRounding: 6, TabRounding: 6 } },
  'Tokyo Night': { colors: palette({ bg: '#1a1b26', panel: '#16161e', frame: '#292e42', text: '#c0caf5', accent: '#7aa2f7', accent2: '#bb9af7', border: '#3b4261', dim: '#565f89' }), vars: { FrameRounding: 4, WindowRounding: 6 } },
  'One Dark': { colors: palette({ bg: '#282c34', panel: '#21252b', frame: '#3a3f4b', text: '#abb2bf', accent: '#61afef', accent2: '#e06c75', border: '#3e4451' }) },
  'Monokai': { colors: palette({ bg: '#272822', panel: '#1e1f1c', frame: '#3e3d32', text: '#f8f8f2', accent: '#a6e22e', accent2: '#f92672', border: '#49483e', dim: '#75715e' }) },
  'Material Dark': { colors: palette({ bg: '#212121', panel: '#1a1a1a', frame: '#303030', text: '#eeffff', accent: '#009688', accent2: '#ffcb6b', border: '#424242' }), vars: { FrameRounding: 2, WindowRounding: 2, GrabRounding: 2 } },
  'Visual Studio': { colors: palette({ bg: '#1e1e1e', panel: '#252526', frame: '#333337', text: '#f1f1f1', accent: '#007acc', accent2: '#ffcc00', border: '#3f3f46' }) },
  'Unreal': { colors: palette({ bg: '#151515', panel: '#0f0f0f', frame: '#262626', text: '#e0e0e0', accent: '#4d4d4d', accent2: '#e6a800', border: '#333333' }), vars: { FrameRounding: 2 } },
  'Steam': { colors: palette({ bg: '#3e4637', panel: '#2b3127', frame: '#4c5844', text: '#dcdcdc', accent: '#958a31', accent2: '#c4b550', border: '#5e6b55', dim: '#a0aa95' }) },
  'Photoshop': { colors: palette({ bg: '#323232', panel: '#262626', frame: '#454545', text: '#d6d6d6', accent: '#3a8ee6', accent2: '#ffffff', border: '#1e1e1e' }), vars: { FrameRounding: 2 } },
  'Discord': { colors: palette({ bg: '#313338', panel: '#2b2d31', frame: '#1e1f22', text: '#dbdee1', accent: '#5865f2', accent2: '#eb459e', border: '#3f4147', dim: '#949ba4' }), vars: { WindowRounding: 8, FrameRounding: 4, ChildRounding: 6 } },
  'Cyberpunk': { colors: palette({ bg: '#0a0a12', panel: '#120a1e', frame: '#1c1030', text: '#e0f7ff', accent: '#ff2a6d', accent2: '#05d9e8', border: '#d1f7ff', dim: '#7a86a8' }), vars: { FrameBorderSize: 1, WindowBorderSize: 1 } },
  'Neon Green': { colors: palette({ bg: '#0b0f0b', panel: '#060906', frame: '#132013', text: '#d4ffd4', accent: '#39ff14', accent2: '#c7ff00', border: '#1f5f1f' }), vars: { FrameBorderSize: 1 } },
  'Gold': { colors: palette({ bg: '#1c1a17', panel: '#141210', frame: '#2c2822', text: '#f2e6cf', accent: '#c9a227', accent2: '#ffd86b', border: '#4a4236' }), vars: { WindowRounding: 4, FrameRounding: 3 } },
  'Ocean': { colors: palette({ bg: '#0f1c2e', panel: '#0a1422', frame: '#1b2e47', text: '#d6e6f5', accent: '#1e90ff', accent2: '#00e5ff', border: '#25405f' }), vars: { WindowRounding: 6, FrameRounding: 5 } },
  'Rose Pine': { colors: palette({ bg: '#191724', panel: '#1f1d2e', frame: '#26233a', text: '#e0def4', accent: '#ebbcba', accent2: '#c4a7e7', border: '#403d52', dim: '#6e6a86' }), vars: { WindowRounding: 8, FrameRounding: 6 } },
  'Solarized Light': { colors: palette({ bg: '#fdf6e3', panel: '#eee8d5', frame: '#e6dfc8', text: '#586e75', accent: '#268bd2', accent2: '#d33682', border: '#c9c1a8', light: true }) },
  'GitHub Light': { colors: palette({ bg: '#ffffff', panel: '#f6f8fa', frame: '#eef1f4', text: '#1f2328', accent: '#0969da', accent2: '#cf222e', border: '#d0d7de', light: true }), vars: { FrameRounding: 4, WindowRounding: 6, FrameBorderSize: 1 } },
  'Modern Rounded': { colors: palette({ bg: '#18181b', panel: '#111113', frame: '#27272a', text: '#fafafa', accent: '#6366f1', accent2: '#22d3ee', border: '#3f3f46', dim: '#a1a1aa' }), vars: { WindowRounding: 12, FrameRounding: 8, GrabRounding: 8, ChildRounding: 10, PopupRounding: 10, TabRounding: 8, ScrollbarRounding: 12, WindowPadding: [12, 12], FramePadding: [10, 6], ItemSpacing: [10, 8] } },
  'Sidebar Menu (Game)': { colors: palette({ bg: '#0e0e12', panel: '#16161c', frame: '#1e1e26', text: '#e8e8f0', accent: '#8b5cf6', accent2: '#f472b6', border: '#2a2a35', dim: '#6b6b80' }), vars: { WindowRounding: 10, FrameRounding: 6, ChildRounding: 8, GrabRounding: 6, WindowBorderSize: 0, ItemSpacing: [8, 8], FramePadding: [8, 5], WindowPadding: [12, 12] } },
};

export function defaultStyle() {
  return { vars: Object.fromEntries(STYLE_VARS.map(([n, , d]) => [n, Array.isArray(d) ? [...d] : d])), colors: structuredClone(DARK) };
}
export function applyTheme(style, name) {
  const t = THEMES[name]; if (!t) return style;
  const s = defaultStyle();
  Object.assign(s.colors, structuredClone(t.colors));
  Object.assign(s.vars, structuredClone(t.vars || {}));
  return s;
}
export const rgba = c => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${c[3]})`;
export const toHex = c => '#' + c.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
export const fromHex = (h, a = 1) => [...hex(h), a];

// Simple-mode theme builder: a few colors + rounding/spacing expand into a full style.
export function quickTheme({ bg, text, accent, rounding = 4, spacing = 8 }) {
  const b = hex(bg), t = hex(text), light = (b[0] * .3 + b[1] * .59 + b[2] * .11) > .5;
  const toH = c => '#' + c.map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
  const s = defaultStyle();
  s.colors = palette({ bg, panel: toH(mix(b, light ? [1, 1, 1] : [0, 0, 0], .25)), frame: toH(mix(b, t, .12)), text, accent,
    accent2: toH(mix(hex(accent), [1, 1, 1], .4)), border: toH(mix(b, t, .22)), light });
  Object.assign(s.vars, { WindowRounding: rounding * 1.5, ChildRounding: rounding, FrameRounding: rounding, PopupRounding: rounding, GrabRounding: rounding, TabRounding: rounding,
    ScrollbarRounding: rounding * 2, ItemSpacing: [spacing, spacing / 2], FramePadding: [spacing * .75, spacing * .4], WindowPadding: [spacing * 1.25, spacing * 1.25] });
  return s;
}
