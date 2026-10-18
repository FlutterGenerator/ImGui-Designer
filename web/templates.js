// Preset windows / layouts. Each returns { windows, theme? }.
import { makeNode as n, makeWindow as W } from './widgets.js';

const T = (text) => n('Text', { text });
const sameLine = (node) => (node.props.sameLine = true, node);

export const TEMPLATES = {
  'Login form': () => ({ windows: [W({ title: 'Sign in', w: 320, h: 250, flags: ['NoResize', 'NoCollapse'] }, [
    n('SeparatorText', { label: 'Welcome back' }),
    n('InputText', { label: '##username', hint: 'Username or email', width: -1 }),
    n('InputText', { label: '##password', hint: 'Password', flags: ['Password'], width: -1 }),
    n('Checkbox', { label: 'Remember me', value: true }),
    n('Spacing', {}),
    n('Button', { label: 'Login', size: [-1, 28] }),
    n('TextDisabled', { text: 'Forgot password?' }),
  ])] }),

  'Settings (tabs)': () => ({ windows: [W({ title: 'Settings', w: 440, h: 360 }, [
    n('TabBar', { label: 'settings_tabs' }, [
      n('TabItem', { label: 'General' }, [
        n('Checkbox', { label: 'Enable VSync', value: true }), n('Checkbox', { label: 'Show FPS', value: false }),
        n('SliderInt', { label: 'FPS limit', min: 30, max: 360, value: 144 }), n('Combo', { label: 'Language', items: 'English\nDeutsch\nFrançais\n日本語' }),
      ]),
      n('TabItem', { label: 'Graphics' }, [
        n('Combo', { label: 'Resolution', items: '1920x1080\n2560x1440\n3840x2160' }), n('Combo', { label: 'Quality', items: 'Low\nMedium\nHigh\nUltra', value: 2 }),
        n('SliderFloat', { label: 'Gamma', min: 0.5, max: 2.5, value: 1.0, format: '%.2f' }), n('Checkbox', { label: 'Bloom', value: true }), n('Checkbox', { label: 'Motion blur' }),
      ]),
      n('TabItem', { label: 'Audio' }, [
        n('SliderFloat', { label: 'Master', value: .8, format: '%.2f' }), n('SliderFloat', { label: 'Music', value: .6, format: '%.2f' }), n('SliderFloat', { label: 'Effects', value: .9, format: '%.2f' }),
      ]),
    ]),
    n('Separator', {}),
    n('Button', { label: 'Apply' }), sameLine(n('Button', { label: 'Reset to defaults' })),
  ])] }),

  'Game menu (sidebar)': () => ({ theme: 'Sidebar Menu (Game)', windows: [W({ title: 'Menu##main', w: 640, h: 420, flags: ['NoTitleBar', 'NoResize', 'NoCollapse'], bgType: 'shader', shader: 'LineWaves', shaderOpacity: .35 }, [
    ...sidebarPages({ title: 'MY TOOL', accent: [.55, .36, .96, 1], pages: [
      ['{icon:CROSSHAIRS} Aimbot', () => [n('Checkbox', { label: 'Enabled', value: true }), n('SliderFloat', { label: 'FOV', min: 1, max: 180, value: 90, format: '%.0f' }),
        n('SliderFloat', { label: 'Smoothing', value: .4, format: '%.2f' }), n('Combo', { label: 'Target', items: 'Head\nChest\nNearest' })]],
      ['{icon:EYE} Visuals', () => [n('Checkbox', { label: 'Boxes', value: true }), n('Checkbox', { label: 'Names' }), n('ColorEdit4', { label: 'Box color', value: [.55, .36, .96, 1] })]],
      ['{icon:SLIDERS} Misc', () => [n('Checkbox', { label: 'Watermark', value: true }), n('SliderInt', { label: 'FPS cap', min: 30, max: 360, value: 144 })]],
      ['{icon:GEAR} Config', () => [n('Combo', { label: 'Profile', items: 'Default\nLegit\nRage' }), n('Button', { label: '{icon:FLOPPY_DISK} Save', size: [120, 0] }), sameLine(n('Button', { label: '{icon:DOWNLOAD} Load', size: [120, 0] }))]],
    ] }),
  ])] }),

  'Dashboard': () => ({ theme: 'Modern Rounded', windows: [W({ title: '{icon:GAUGE} Dashboard', w: 720, h: 460 }, [
    ...COMPONENTS['Stat tiles'](),
    n('Spacing', {}),
    ...sidebarPages({ title: 'Navigation', accent: [.39, .4, .95, 1], pages: [
      ['{icon:HOUSE} Overview', () => [n('PlotLines', { label: '##traffic', values: '3,5,4,7,6,9,8,11,10,13', height: 90, width: -1, overlay: 'Traffic' }), n('ProgressBar', { fraction: .64, overlay: 'Storage 64%' })]],
      ['{icon:USERS} Users', () => [n('Table', { label: 'users', columns: 3, headers: 'Name\nRole\nStatus', flags: ['Borders', 'RowBg'] }, [T('Alice'), T('Admin'), T('Online'), T('Bob'), T('Editor'), T('Away')])]],
      ['{icon:BELL} Alerts', () => [n('TextColored', { text: '{icon:CIRCLE_INFO} 2 new alerts', color: [1, .8, .3, 1] }), n('BulletText', { text: 'Disk almost full' }), n('BulletText', { text: 'New login from Berlin' })]],
      ['{icon:GEAR} Settings', () => [n('Checkbox', { label: 'Dark mode', value: true }), n('Checkbox', { label: 'Email reports' })]],
    ] }),
  ])] }),

  'Debug overlay': () => ({ windows: [W({ title: 'Overlay', x: 16, y: 16, w: 210, h: 90, bgAlpha: .35,
    flags: ['NoTitleBar', 'NoResize', 'AlwaysAutoResize', 'NoSavedSettings', 'NoFocusOnAppearing', 'NoNavInputs', 'NoMove'] }, [
    n('Text', { text: 'Simple overlay' }), n('Separator', {}), n('Text', { text: 'FPS: 144.0 (6.94 ms)' }), n('Text', { text: 'Mouse: (512, 384)' }),
  ])] }),

  'Console': () => ({ windows: [W({ title: 'Console', w: 520, h: 340 }, [
    n('Button', { label: 'Clear' }), sameLine(n('Button', { label: 'Copy' })), sameLine(n('Checkbox', { label: 'Auto-scroll', value: true })),
    n('Separator', {}),
    n('Child', { label: 'scrolling', size: [0, -30], border: false, flags: ['HorizontalScrollbar'] }, [
      n('TextColored', { text: '[info] Application started', color: [.6, .9, .6, 1] }), n('Text', { text: '[log] Loading assets...' }),
      n('TextColored', { text: '[warn] Texture missing: grass.png', color: [1, .8, .3, 1] }), n('TextColored', { text: '[error] Failed to connect', color: [1, .4, .4, 1] }),
    ]),
    n('Separator', {}),
    n('InputText', { label: '##input', hint: 'Enter command...', width: -1, flags: ['EnterReturnsTrue'] }),
  ])] }),

  'Property inspector': () => ({ windows: [W({ title: 'Inspector', w: 340, h: 380 }, [
    n('CollapsingHeader', { label: 'Transform' }, [
      n('DragFloat', { label: 'Position X', speed: .1, value: 0 }), n('DragFloat', { label: 'Position Y', speed: .1, value: 0 }),
      n('SliderAngle', { label: 'Rotation' }), n('DragFloat', { label: 'Scale', speed: .01, value: 1 }),
    ]),
    n('CollapsingHeader', { label: 'Material' }, [
      n('ColorEdit3', { label: 'Albedo' }), n('SliderFloat', { label: 'Metallic', value: 0 }), n('SliderFloat', { label: 'Roughness', value: .5 }),
    ]),
    n('CollapsingHeader', { label: 'Physics', defaultOpen: false }, [n('Checkbox', { label: 'Kinematic' }), n('InputFloat', { label: 'Mass', value: 1, step: .1 })]),
  ])] }),

  'Profiler (plots)': () => ({ windows: [W({ title: 'Profiler', w: 420, h: 300 }, [
    n('PlotLines', { label: '##frametime', values: '16,17,15,18,22,16,15,14,16,30,16,15,16,17,16', height: 70, overlay: 'Frame time · avg 16.9 ms', width: -1 }),
    n('PlotHistogram', { label: '##drawcalls', values: '120,140,90,200,180,160,130', height: 70, overlay: 'Draw calls', width: -1 }),
    n('ProgressBar', { fraction: .72, overlay: 'GPU 72%' }), n('ProgressBar', { fraction: .41, overlay: 'CPU 41%' }),
  ])] }),

  'Data table': () => ({ windows: [W({ title: 'Players', w: 420, h: 260 }, [
    n('Table', { label: 'players', columns: 3, headers: 'Name\nScore\nPing', flags: ['Borders', 'RowBg', 'Resizable'] }, [
      T('Alice'), T('1200'), T('24 ms'), T('Bob'), T('980'), T('51 ms'), T('Carol'), T('1520'), T('12 ms'),
    ]),
  ])] }),

  'Main menu bar app': () => ({ windows: [W({ title: 'Editor', w: 520, h: 320 }, [
    n('MenuBar', {}, [
      n('Menu', { label: 'File' }, [n('MenuItem', { label: 'New', shortcut: 'Ctrl+N' }), n('MenuItem', { label: 'Open...', shortcut: 'Ctrl+O' }), n('MenuItem', { label: 'Save', shortcut: 'Ctrl+S' }), n('Separator', {}), n('MenuItem', { label: 'Quit', shortcut: 'Alt+F4' })]),
      n('Menu', { label: 'Edit' }, [n('MenuItem', { label: 'Undo', shortcut: 'Ctrl+Z' }), n('MenuItem', { label: 'Redo', shortcut: 'Ctrl+Y' })]),
      n('Menu', { label: 'View' }, [n('MenuItem', { label: 'Show grid', shortcut: '', checkable: true, value: true })]),
    ]),
    n('Text', { text: 'Document content goes here.' }),
    n('InputTextMultiline', { label: '##doc', size: [-1, -1], value: 'Hello' }),
  ])] }),

  'Notification toast': () => ({ windows: [W({ title: 'Toast', x: 900, y: 20, w: 260, h: 70, bgAlpha: .9, flags: ['NoTitleBar', 'NoResize', 'NoMove', 'NoSavedSettings', 'AlwaysAutoResize'] }, [
    n('TextColored', { text: '✔ Saved successfully', color: [.4, .9, .5, 1] }), n('TextDisabled', { text: 'project.json — just now' }),
  ])] }),

  'Color & theme editor': () => ({ windows: [W({ title: 'Theme', w: 360, h: 360 }, [
    n('Combo', { label: 'Preset', items: 'Dark\nLight\nClassic' }),
    n('ColorPicker4', { label: '##accent', value: [.26, .59, .98, 1] }),
    n('SliderFloat', { label: 'Rounding', min: 0, max: 12, value: 4, format: '%.0f' }),
    n('Button', { label: 'Apply' }),
  ])] }),

  'Shader showcase': () => ({ windows: [
    W({ title: 'Galaxy', x: 40, y: 40, w: 300, h: 220, shader: 'Galaxy' }, [n('Text', { text: 'Window background shader' })]),
    W({ title: 'Plasma widget', x: 370, y: 40, w: 300, h: 260 }, [n('Text', { text: 'Shader as an image widget:' }), n('Shader', { shader: 'Plasma', size: [-1, -1] })]),
  ] }),

  'File browser': () => ({ windows: [W({ title: 'Open file', w: 440, h: 320 }, [
    n('InputText', { label: 'Path', value: 'C:/Projects/game/assets', width: -60 }), sameLine(n('Button', { label: 'Up' })),
    n('Child', { label: 'files', size: [0, -34], border: true }, [
      n('TreeNode', { label: 'textures' }, [n('Selectable', { label: 'grass.png' }), n('Selectable', { label: 'stone.png' })]),
      n('TreeNode', { label: 'models' }, [n('Selectable', { label: 'player.fbx' })]),
      n('Selectable', { label: 'config.json' }),
    ]),
    n('Button', { label: 'Open', size: [80, 0] }), sameLine(n('Button', { label: 'Cancel', size: [80, 0] })),
  ])] }),
};

// Sidebar (Selectables linked to pages) + content area with a Pages container.
export function sidebarPages({ title = 'Menu', accent = [.4, .6, 1, 1], width = 160, pages }) {
  const pg = n('Pages', { label: 'page' }, pages.map(([label, kids]) => n('Page', { label: label.replace(/\{icon:[A-Z0-9_]+\}\s*/g, '') || 'Page' }, kids())));
  return [
    n('Child', { label: 'sidebar', size: [width, 0], border: true }, [
      n('TextColored', { text: title, color: accent }), n('Separator', {}),
      ...pages.map(([label], i) => n('Selectable', { label, link: `${pg.id}:${i}` })),
    ]),
    sameLine(n('Child', { label: 'content', size: [0, 0], border: true }, [pg])),
  ];
}

// Drop-in building blocks (palette "Components" section). Each returns an array of nodes.
export const COMPONENTS = {
  'Sidebar + pages': () => sidebarPages({ pages: [['{icon:HOUSE} Home', () => [n('SeparatorText', { label: 'Home' }), T('Home page content')]], ['{icon:SLIDERS} Options', () => [n('SeparatorText', { label: 'Options' }), n('Checkbox', { label: 'Option' })]], ['{icon:GEAR} Settings', () => [n('SeparatorText', { label: 'Settings' }), n('SliderFloat', { label: 'Value' })]]] }),
  'Top nav + pages': () => {
    const names = ['{icon:HOUSE} Home', '{icon:CHART_LINE} Stats', '{icon:GEAR} Settings'];
    const pg = n('Pages', { label: 'page' }, names.map(l => n('Page', { label: l.replace(/\{icon:[A-Z0-9_]+\}\s*/g, '') }, [T(l.replace(/\{icon:[A-Z0-9_]+\}\s*/g, '') + ' content')])));
    return [...names.map((l, i) => { const b = n('Button', { label: l, link: `${pg.id}:${i}` }); if (i) b.props.sameLine = true; return b; }), n('Separator', {}), pg];
  },
  'Page switcher': () => [n('Pages', { label: 'page' }, [n('Page', { label: 'Page 1' }, [T('First page')]), n('Page', { label: 'Page 2' }, [T('Second page')])])],
  'Card': () => [n('Child', { label: 'card', size: [-1, 110], border: true }, [
    n('Icon', { icon: 'STAR', color: [1, .8, .2, 1] }), sameLine(n('Text', { text: 'Card title' })), n('Separator', {}),
    n('TextWrapped', { text: 'A short description of what this card is about.' }), n('Button', { label: 'Action' })])],
  'Stat tiles': () => [['Users', '1,284', 'USERS'], ['Revenue', '$9.4k', 'CHART_LINE'], ['Uptime', '99.9%', 'SERVER']].map(([k, v, ic], i) => {
    const c = n('Child', { label: 'tile_' + i, size: [140, 62], border: true }, [n('TextDisabled', { text: `{icon:${ic}} ${k}` }), n('Text', { text: v })]); if (i) c.props.sameLine = true; return c; }),
  'Header bar': () => [n('Icon', { icon: 'BARS', color: [1, 1, 1, 1] }), sameLine(n('TextColored', { text: 'App Title', color: [.6, .75, 1, 1] })), sameLine(n('SmallButton', { label: '{icon:BELL}' })), sameLine(n('SmallButton', { label: '{icon:USER}' })), n('Separator', {})],
  'Search bar': () => [n('InputText', { label: '##search', hint: 'Search...', width: -70 }), sameLine(n('Button', { label: '{icon:MAGNIFYING_GLASS} Go' }))],
  'Form': () => [n('SeparatorText', { label: 'Profile' }), n('InputText', { label: 'Name' }), n('InputText', { label: 'Email', hint: 'you@example.com' }), n('Combo', { label: 'Role', items: 'User\nEditor\nAdmin' }),
    n('Checkbox', { label: 'Subscribe' }), n('Button', { label: '{icon:CHECK} Save', size: [90, 0] }), sameLine(n('Button', { label: '{icon:XMARK} Cancel', size: [90, 0] }))],
  'Toolbar': () => ['PLAY', 'FLOPPY_DISK', 'TRASH', 'GEAR'].map((ic, i) => { const b = n('Button', { label: `{icon:${ic}}`, tooltip: ic.toLowerCase().replace(/_/g, ' ') }); if (i) b.props.sameLine = true; return b; }),
  'Image + caption': () => [n('Image', { size: [160, 100] }), n('TextDisabled', { text: 'Caption text' })],
  'Footer': () => [n('Separator', {}), n('TextDisabled', { text: 'v1.0.0  ·  Made with ImGui Designer' })],
};

// More designed presets
const stripIcons = s => s.replace(/\{icon:[A-Z0-9_]+\}\s*/g, '');
const sl = node => sameLine(node);
// Row of Buttons that switch a Pages container (top navigation).
function topNavPages(pages, btnSize = [0, 0]) {
  const pg = n('Pages', { label: 'page' }, pages.map(([label, kids]) => n('Page', { label: stripIcons(label) }, kids())));
  const btns = pages.map(([label], i) => { const b = n('Button', { label, size: btnSize, link: `${pg.id}:${i}` }); if (i) b.props.sameLine = true; return b; });
  return [...btns, n('Separator', {}), pg];
}

Object.assign(TEMPLATES, {
  'Music player': () => ({ theme: 'Rose Pine', windows: [W({ title: '{icon:MUSIC} Now Playing', w: 360, h: 520, flags: ['NoResize'] }, [
    n('Image', { size: [-1, 190] }),
    n('Text', { text: 'Midnight City' }), n('TextDisabled', { text: "M83 · Hurry Up, We're Dreaming" }),
    n('SliderFloat', { label: '##seek', value: 0.42, format: '1:42 / 4:03', width: -1 }),
    n('Button', { label: '{icon:SHUFFLE}', size: [44, 34] }), sl(n('Button', { label: '{icon:BACKWARD_STEP}', size: [52, 34] })), sl(n('Button', { label: '{icon:PLAY}', size: [76, 34] })),
    sl(n('Button', { label: '{icon:FORWARD_STEP}', size: [52, 34] })), sl(n('Button', { label: '{icon:REPEAT}', size: [44, 34] })),
    n('Icon', { icon: 'VOLUME_HIGH', color: [0.9, 0.8, 0.85, 1] }), sl(n('SliderFloat', { label: '##volume', value: 0.7, format: '%.2f', width: -1 })),
    n('SeparatorText', { label: 'Up next' }),
    n('Selectable', { label: '{icon:CIRCLE_PLAY} Wait · M83', value: true }), n('Selectable', { label: '{icon:MUSIC} Outro · M83' }), n('Selectable', { label: '{icon:MUSIC} Steve McQueen · M83' }),
  ])] }),

  'Chat app': () => ({ theme: 'Discord', windows: [W({ title: '{icon:COMMENTS} Messages', w: 680, h: 460 }, [
    n('Child', { label: 'contacts', size: [190, 0], border: true }, [
      n('InputText', { label: '##search', hint: 'Search', width: -1 }), n('Spacing', {}),
      n('Selectable', { label: '{icon:CIRCLE_USER} Alice', value: true }), n('Selectable', { label: '{icon:CIRCLE_USER} Bob' }),
      n('Selectable', { label: '{icon:USER_GROUP} Design team' }), n('Selectable', { label: '{icon:HASHTAG} general' }),
    ]),
    sl(n('Child', { label: 'conversation', size: [0, 0], border: false }, [
      n('TextColored', { text: '{icon:CIRCLE_USER} Alice', color: [0.55, 0.6, 1, 1] }), n('Separator', {}),
      n('Child', { label: 'history', size: [0, -36], border: false }, [
        n('TextColored', { text: 'Alice', color: [0.55, 0.6, 1, 1] }), sl(n('TextDisabled', { text: '10:42' })),
        n('TextWrapped', { text: 'Hey! Did you get a chance to look at the new menu layout?' }),
        n('TextColored', { text: 'You', color: [0.4, 0.85, 0.55, 1] }), sl(n('TextDisabled', { text: '10:44' })),
        n('TextWrapped', { text: 'Yes, the sidebar pages are great. Exporting it to C++ now.' }),
        n('TextColored', { text: 'Alice', color: [0.55, 0.6, 1, 1] }), sl(n('TextDisabled', { text: '10:45' })),
        n('TextWrapped', { text: 'Nice, ship it {icon:ROCKET}' }),
      ]),
      n('InputText', { label: '##message', hint: 'Message Alice', width: -80 }), sl(n('Button', { label: '{icon:PAPER_PLANE} Send', size: [72, 0] })),
    ])),
  ])] }),

  'Game launcher': () => ({ theme: 'Cyberpunk', windows: [W({ title: 'Launcher##launcher', w: 640, h: 380, flags: ['NoTitleBar', 'NoResize'], bgType: 'shader', shader: 'PrismaticBurst', shaderOpacity: 0.45 }, [
    n('TextColored', { text: '{icon:GAMEPAD} NEON DRIFT', color: [1, 0.16, 0.43, 1] }), sl(n('TextDisabled', { text: 'Season 4 · v2.3.1' })),
    n('Spacing', { count: 2 }),
    n('Child', { label: 'news', size: [380, 250], border: true }, [
      n('SeparatorText', { label: '{icon:NEWSPAPER} News' }),
      n('BulletText', { text: 'New track: Harbor Lights' }), n('BulletText', { text: 'Ranked season 4 is live' }), n('BulletText', { text: 'Controller support improved' }),
      n('Spacing', {}), n('TextLink', { label: 'Read the patch notes', url: 'https://example.com/patch' }),
    ]),
    sl(n('Child', { label: 'play', size: [0, 250], border: true }, [
      n('Combo', { label: 'Server', items: 'Europe\nNorth America\nAsia', width: -60 }), n('Checkbox', { label: 'Fullscreen', value: true }), n('Checkbox', { label: 'Voice chat' }),
      n('Spacing', { count: 3 }),
      n('Button', { label: '{icon:PLAY} PLAY', size: [-1, 54] }),
      n('TextDisabled', { text: '{icon:CIRCLE_CHECK} Up to date' }),
    ])),
    n('Button', { label: '{icon:GEAR} Settings' }), sl(n('Button', { label: '{icon:USER_GROUP} Friends' })), sl(n('Button', { label: '{icon:RIGHT_FROM_BRACKET} Quit' })),
  ])] }),

  'Setup wizard (pages)': () => {
    const pg = n('Pages', { label: 'step' }, []);
    const back = i => n('Button', { label: '{icon:ARROW_LEFT} Back', size: [90, 0], link: `${pg.id}:${i - 1}` });
    const next = (i, same) => { const b = n('Button', { label: 'Next {icon:ARROW_RIGHT}', size: [90, 0], link: `${pg.id}:${i + 1}` }); b.props.sameLine = same; return b; };
    pg.children = [
      n('Page', { label: 'Welcome' }, [n('SeparatorText', { label: 'Welcome' }), n('TextWrapped', { text: 'This wizard sets up your workspace in three quick steps.' }), n('Spacing', { count: 2 }), next(0, false)]),
      n('Page', { label: 'Account' }, [n('SeparatorText', { label: 'Your account' }), n('InputText', { label: '##name', hint: 'Display name', width: -1 }), n('InputText', { label: '##email', hint: 'Email', width: -1 }), n('Spacing', {}), back(1), next(1, true)]),
      n('Page', { label: 'Preferences' }, [n('SeparatorText', { label: 'Preferences' }), n('Combo', { label: 'Theme', items: 'Dark\nLight\nSystem' }), n('Checkbox', { label: 'Send anonymous usage stats' }), n('Checkbox', { label: 'Check for updates', value: true }), n('Spacing', {}), back(2), next(2, true)]),
      n('Page', { label: 'Done' }, [n('TextColored', { text: '{icon:CIRCLE_CHECK} All set!', color: [0.35, 0.85, 0.5, 1] }), n('TextWrapped', { text: 'You can change these settings at any time.' }), n('Spacing', { count: 2 }), back(3), sl(n('Button', { label: 'Finish', size: [90, 0] }))]),
    ];
    return { theme: 'Modern Rounded', windows: [W({ title: '{icon:WAND_MAGIC_SPARKLES} Setup', w: 440, h: 300, flags: ['NoResize'] }, [pg])] };
  },

  'Mod menu (top tabs)': () => ({ theme: 'Neon Green', windows: [W({ title: 'Trainer##trainer', w: 540, h: 380, flags: ['NoTitleBar'], bgType: 'shader', shader: 'Galaxy', shaderOpacity: 0.5 }, [
    n('TextColored', { text: '{icon:BOLT} TRAINER', color: [0.22, 1, 0.08, 1] }), sl(n('TextDisabled', { text: 'Insert to toggle' })),
    ...topNavPages([
      ['{icon:PERSON_RUNNING} Player', () => [n('Checkbox', { label: 'God mode', value: true }), n('Checkbox', { label: 'Infinite stamina' }), n('SliderFloat', { label: 'Speed', min: 1, max: 5, value: 1.5, format: '%.1fx' }), n('SliderInt', { label: 'Jump height', min: 1, max: 10, value: 3 })]],
      ['{icon:GUN} Weapons', () => [n('Checkbox', { label: 'Infinite ammo', value: true }), n('Checkbox', { label: 'No recoil' }), n('Combo', { label: 'Give weapon', items: 'Pistol\nRifle\nShotgun\nSniper' }), n('Button', { label: '{icon:DOWNLOAD} Give' })]],
      ['{icon:EARTH_AMERICAS} World', () => [n('SliderInt', { label: 'Time of day', min: 0, max: 23, value: 12, format: '%d:00' }), n('Combo', { label: 'Weather', items: 'Clear\nRain\nStorm\nFog' }), n('Checkbox', { label: 'Freeze time' })]],
      ['{icon:SLIDERS} Misc', () => [n('Checkbox', { label: 'Show FPS', value: true }), n('Checkbox', { label: 'Watermark', value: true }), n('ColorEdit4', { label: 'Accent', value: [0.22, 1, 0.08, 1] })]],
    ], [118, 30]),
  ])] }),

  'Server monitor': () => ({ theme: 'Tokyo Night', windows: [W({ title: '{icon:SERVER} Server Monitor', w: 660, h: 500 }, [
    ...[['{icon:MICROCHIP} CPU', '37 %'], ['{icon:MEMORY} Memory', '6.1 / 16 GB'], ['{icon:USER_GROUP} Players', '128 / 200'], ['{icon:SIGNAL} Ping', '24 ms']].map(([k, v], i) => {
      const c = n('Child', { label: 'stat' + i, size: [146, 60], border: true }, [n('TextDisabled', { text: k }), n('Text', { text: v })]); if (i) c.props.sameLine = true; return c; }),
    n('PlotLines', { label: '##cpu', values: '22,25,31,28,35,42,38,33,37,45,41,36,37', height: 80, width: -1, overlay: 'CPU % · last 60 s' }),
    n('SeparatorText', { label: 'Instances' }),
    n('Table', { label: 'instances', columns: 4, headers: 'Name\nRegion\nPlayers\nStatus', flags: ['Borders', 'RowBg', 'Resizable'] }, [
      T('eu-01'), T('Frankfurt'), T('64'), n('TextColored', { text: '{icon:CIRCLE_CHECK} Online', color: [0.4, 0.85, 0.5, 1] }),
      T('na-01'), T('Virginia'), T('52'), n('TextColored', { text: '{icon:CIRCLE_CHECK} Online', color: [0.4, 0.85, 0.5, 1] }),
      T('as-01'), T('Tokyo'), T('12'), n('TextColored', { text: '{icon:CLOCK} Restarting', color: [1, 0.75, 0.3, 1] }),
    ]),
    n('Button', { label: '{icon:ROTATE} Restart all' }), sl(n('Button', { label: '{icon:STOP} Stop' })), sl(n('Button', { label: '{icon:DOWNLOAD} Export logs' })),
  ])] }),

  'RPG character': () => ({ theme: 'Gold', windows: [W({ title: '{icon:SHIELD_HALVED} Character', w: 540, h: 480 }, [
    n('Child', { label: 'portrait', size: [160, 200], border: true }, [n('Image', { size: [-1, 130] }), n('Text', { text: '{icon:CROWN} Aria' }), n('TextDisabled', { text: 'Lv. 24 Ranger' })]),
    sl(n('Child', { label: 'stats', size: [0, 200], border: true }, [
      n('Text', { text: '{icon:HEART} Health' }), n('ProgressBar', { fraction: 0.82, overlay: '820 / 1000' }),
      n('Text', { text: '{icon:FLASK} Mana' }), n('ProgressBar', { fraction: 0.45, overlay: '180 / 400' }),
      n('Text', { text: '{icon:BOLT} Experience' }), n('ProgressBar', { fraction: 0.67, overlay: '67%' }),
    ])),
    n('SeparatorText', { label: 'Attributes' }),
    n('Table', { label: 'attrs', columns: 4, headers: '', flags: [] }, [T('Strength'), T('18'), T('Agility'), T('24'), T('Intellect'), T('12'), T('Luck'), T('9')]),
    n('SeparatorText', { label: 'Inventory' }),
    ...['SHIELD', 'GEM', 'FLASK', 'KEY', 'SCROLL', 'BOOK', 'COINS', 'SKULL'].map((ic, i) => { const b = n('Button', { label: `{icon:${ic}}##slot${i}`, size: [52, 44], tooltip: ic.toLowerCase() }); if (i) b.props.sameLine = true; return b; }),
  ])] }),

  'Contact form': () => ({ theme: 'GitHub Light', windows: [W({ title: '{icon:ENVELOPE} Contact us', w: 400, h: 400, flags: ['NoResize'] }, [
    n('TextWrapped', { text: 'Questions or feedback? Send us a message and we will reply within a day.' }),
    n('Spacing', {}),
    n('InputText', { label: '##name', hint: 'Your name', width: -1 }), n('InputText', { label: '##email', hint: 'Email address', width: -1 }),
    n('Combo', { label: '##topic', items: 'General question\nBug report\nFeature request\nBilling', width: -1 }),
    n('InputTextMultiline', { label: '##message', value: '', size: [-1, 120] }),
    n('Checkbox', { label: 'Send me a copy' }),
    n('Button', { label: '{icon:PAPER_PLANE} Send message', size: [-1, 32] }),
  ])] }),
});

// Presets tab metadata: icon + one-line description
export const TEMPLATE_INFO = {
  'Login form': ['LOCK', 'Sign-in window with hints and remember-me'], 'Settings (tabs)': ['GEAR', 'Classic tabbed settings panel'],
  'Game menu (sidebar)': ['GAMEPAD', 'Sidebar menu that switches pages, shader background'], 'Dashboard': ['GAUGE', 'Stat tiles, sidebar pages and charts'],
  'Debug overlay': ['BUG', 'Transparent corner overlay'], 'Console': ['TERMINAL', 'Scrolling log with command input'],
  'Property inspector': ['SLIDERS', 'Collapsing sections of editable properties'], 'Profiler (plots)': ['CHART_LINE', 'Plots and usage bars'],
  'Data table': ['TABLE', 'Bordered, resizable table'], 'Main menu bar app': ['BARS', 'Menu bar with File / Edit / View'],
  'Notification toast': ['BELL', 'Small borderless message'], 'Color & theme editor': ['PALETTE', 'Color picker panel'],
  'Shader showcase': ['WAND_MAGIC_SPARKLES', 'Shader backgrounds and shader widgets'], 'File browser': ['FOLDER_OPEN', 'Tree of files with a path bar'],
  'Music player': ['MUSIC', 'Album art, seek bar, transport buttons, queue'], 'Chat app': ['COMMENTS', 'Contacts, message history and composer'],
  'Game launcher': ['ROCKET', 'News, server picker and a big Play button'], 'Setup wizard (pages)': ['WAND_MAGIC_SPARKLES', 'Back / Next steps built with Pages'],
  'Mod menu (top tabs)': ['BOLT', 'Top navigation buttons switching pages'], 'Server monitor': ['SERVER', 'Live stats, CPU plot, instance table'],
  'RPG character': ['SHIELD_HALVED', 'Portrait, health bars, attributes, inventory'], 'Contact form': ['ENVELOPE', 'Light-theme form with a message box'],
};
