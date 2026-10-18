# ImGui Designer 1.0.0

Local, browser-based drag-and-drop designer for Dear ImGui interfaces.

```
python server.py          # Windows: double-click start.bat · macOS/Linux: ./start.sh, then open http://127.0.0.1:8765
python server.py 9000 --no-browser
```

Python 3.8+ only, no pip installs. The server binds to 127.0.0.1 and refuses cross-origin requests.

## What's in it
- **Simple / Advanced mode** (toolbar): Simple shows the common widgets, friendly window options and a quick theme builder. Advanced shows every widget, flag, format option, state variable name and code hook.
- **Pages (layers)**: a *Pages* widget holds several *Page* layers and shows one at a time. Set the **Opens page** property on a Button or Selectable to make it switch pages, which is how sidebar and top-nav menus work. In the designer, click the pink page chips (or select something inside a page) to edit that layer. In Preview, the linked buttons switch pages.
- **Components**: drag-in blocks, including Sidebar + pages, Top nav + pages, Page switcher, Card, Stat tiles, Header bar, Search bar, Form, Toolbar, Image + caption and Footer.
- **Icons**: 1,400 Font Awesome 6 icons. Every label, text and title field has an icon button (add, change, remove), and clicking an icon on a selected item on the canvas swaps it. The Icon widget shows a single icon. Double-click (or F2) anything to edit its text. Exports bundle the font and wire up loading (`IconsFontAwesome6.h` + `LoadFonts()` in C++, the hello_imgui icon font in imgui-bundle).
- **Images**: upload images or drop them onto the canvas (Images tab), then use them as Image widgets or window backgrounds. Images are stored in `data/assets/` and projects only reference them, so undo and autosave stay small. *Export project JSON* inlines them so the file works on another machine.
- **Embed images in code** (on by default, Code tab): C++ gets `assets_embedded.h` byte arrays loaded with `LoadTextureFromMemory` (single-exe builds, no assets folder), Python gets base64 installed for hello_imgui, C# gets `byte[]` fields, and Rust uses `include_bytes!`. Turn it off to ship an `assets/` folder and load with `LoadTextureFromFile` instead.
- **Backgrounds**: per window, choose theme default, solid color, gradient, image, or animated shader. The Style tab has live shader tiles that apply to the selected window or all windows, plus per-shader settings: a **Custom colors** toggle (1 to 3 color pickers, or hue/saturation for Galaxy, Lightning and Prism) and a **Mouse interaction** toggle. Shader widgets have the same settings in the Inspector.
- **Custom code** (Advanced): *On click / change code* on any widget, a *CustomCode* widget placed anywhere in the layout, and project-wide header / frame-start / frame-end code (Code tab › Custom code…). Each is stored per language.
- **Canvas**: windows you drag, resize, collapse. Each window uses either *flow* layout (real ImGui stacking with SameLine rows) or *absolute* layout (free placement, exported with `SetCursorPos`). The canvas has zoom, pan, grid and snapping.
- **Widgets (52)**: text variants, buttons, checkbox/radio/selectable, all inputs, sliders, drags, combo/listbox, color edit/picker, progress, plots, image, shader, separators, group/indent/child, collapsing header, tree node, tab bar/items, tables, menu bar/menus/items.
- **Editing**: drag from the palette, drag to reorder (also in the Outline), drop beside a widget to put it on the same line, multi-select, align and distribute, copy/paste, duplicate, group, undo/redo, context menus, keyboard shortcuts (Help › Keyboard shortcuts).
- **Preview mode**: widgets work (checkboxes, sliders, drags, combos, tabs, headers, menus, tooltips).
- **Style editor**: every ImGuiStyle size and color, plus 26 theme presets.
- **Presets (22)**: login, settings tabs, game sidebar menu, dashboard, setup wizard (pages), mod menu (top tabs), game launcher, music player, chat app, server monitor, RPG character, contact form, overlay, console, inspector, profiler, table, menu-bar app, toast, theme editor, shader showcase, file browser. Each preset is fully editable, including text, icons, pages and colors.
- **Shaders**: the 12 DX11 HLSL shaders in `shaders/` preview live in the browser. The HLSL and the C++ `Update()` are auto-translated to WebGL2. They can be used as window backgrounds or as a widget. Particles and LiquidEther previews are approximations.
- **Export**: C++, Python (imgui-bundle / pyimgui), C# (ImGui.NET) and Rust (imgui-rs) for Dear ImGui 1.88 to 1.93 (+ docking). Optional app boilerplate (Win32+DX11 shader-ready, GLFW+OpenGL3, immapp, pyimgui+GLFW). Downloads as a single file or as a ZIP. Shaders are **baked into ui.cpp** together with your color and mouse settings, so no shaders/ folder is needed. The ZIP also bundles the project JSON and a README. PNG screenshot export is also available.
- **AI assistant**: Claude, OpenAI, Gemini, xAI (Grok), DeepSeek, Moonshot (Kimi), Z.ai (GLM), and local OpenAI-compatible endpoints (Ollama, LM Studio, llama.cpp). Defaults are each provider's current flagship (Oct 2026): `claude-opus-5-5`, `gpt-6.1-sol`, `gemini-3.1-pro-preview`, `grok-4.7`, `deepseek-v4-pro`, `kimi-k3`, `glm-5.3`. Use *List models* in AI settings to pick from the live list. An **Effort** selector under the model sets reasoning effort per provider: Claude and GPT low to max, Gemini low/medium/high, Grok low to xhigh, DeepSeek high/max, local servers low/medium/high. *Default* lets the model decide. Moonshot and Z.ai have no documented setting, so they always use their default. Old defaults saved by earlier builds are upgraded automatically. Responses stream with a live *Thinking*, *Writing*, *Designing UI* indicator and timer. Reasoning streams into a collapsible panel where the provider exposes it (Claude reasoning summaries; Grok, DeepSeek, Kimi, GLM and Ollama reasoning text). Proposed design changes apply with one click and can be undone. Keys are stored only in `data/settings.json` on this machine.
- **AI design agent**: works like a coding agent for UIs.
  - It knows every theme (with its colors), the current style, all style variables and colors, the quick style builder, shaders, presets and components.
  - **Ask me first** mode: for vague requests it asks 1 to 4 clickable multiple-choice questions (look, colors, effects, navigation, sections), and each card has *Decide for me*.
  - **Decide for me** mode: it builds immediately.
  - Changes apply automatically, with an *Undo* chip.
  - Follow-up messages edit the existing design in place (`update` / `replace` / `insert` / `remove` by id) instead of duplicating windows.
  - If the model produces an invalid action, the error goes back to it and it repairs the action automatically (up to 2 tries).
- **Clone a UI from a screenshot**: attach images in the AI tab (paperclip, paste with Ctrl+V, or drag and drop) and ask it to clone the UI. Images are downscaled to 1568 px and sent in each provider's vision format; the model must support image input.
- **Reference image (tracing)**: *View › Reference image…* or *Trace* on any image in the Images tab puts a screenshot behind the canvas with opacity, scale, move and hide controls. It is design-only and never exported.
- **Projects**: autosave in the browser. Save/open on the server (`projects/`). Import/export JSON.

## Verified
- End-to-end tests drove the real UI in a browser (real mouse drags, typing, shortcuts): building from blank, pages and sidebar navigation, preview interaction, image upload and backgrounds, save/reopen, ZIP export, the AI flow against a mock model, and a 1366×768 layout check.
- `/?selftest` runs a built-in UI test (templates, every widget, real drag-drop, preview, themes, every language/version).
- Pages, icons, images, backgrounds, events and custom code: the C++ compiles on every version above, and a DX11 build was run showing the sidebar pages, icons, images and backgrounds working. The imgui-bundle output runs real frames; the C# compiles.
- Generated C++ compiles with MSVC against Dear ImGui 1.88, 1.89.9, 1.90.9, 1.91.9, 1.92.9, 1.93.0 and the docking branch. The DX11 app was also built and run.
- Generated imgui-bundle code was run headlessly with imgui-bundle 1.92.9. Generated C# compiles against ImGui.NET 1.91.6.

## Notes
- App code: MIT (`LICENSE`). The bundled shaders, font and stb_image keep their own licenses below.
- Font Awesome Free: SIL OFL 1.1 font (web/vendor/LICENSE-fontawesome.txt). stb_image: public domain.
- Shader license: CC BY-NC 4.0; the baked code keeps the credit and license line. The shaders are DirectX 11 / C++ only. Other languages get a placeholder.
- `data/` is your local data (API keys in `settings.json`, uploaded images in `assets/`); the release ZIP never includes it. `data/settings.json` holds your API keys in plain text. Don't commit or share it.
- ALL API KEYS STORED IN RAW TEXT
