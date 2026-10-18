// UwU
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } } };
const MAX_REPAIRS = 2;

export function initAI(api) {
  const el = api.el;
  let settings = null, history = [], busy = null, repairs = 0, lastWarnings = [];
  const agentWindows = new Map(); // window id to title, built by the agent in this chat (edited in place on follow-ups)

  el.innerHTML = `
    <div class="ai-top">
      <select id="aiProvider" title="Provider"></select>
      <input id="aiModel" list="aiModels" placeholder="model" title="Model id (editable)">
      <select id="aiEffort" title="Reasoning effort"></select>
      <button id="aiCfg" title="API keys & endpoints">⚙</button>
      <datalist id="aiModels"></datalist>
    </div>
    <div class="ai-log" id="aiLog"><div class="hint">Describe any UI (“a neon mod menu with a sidebar and a galaxy background”), paste a screenshot to clone, or ask about the code.
      The agent builds it on the canvas, asks quick questions when it needs to, and edits in place when you follow up. Every change is one Undo away.</div></div>
    <div class="ai-in">
      <div class="ai-quick">
        <button data-q="Design a polished settings window for a game with Video, Audio and Controls sections.">Settings window</button>
        <button data-q="Create a modern sidebar-style mod menu with categories on the left and options on the right.">Sidebar menu</button>
        <button data-q="Improve the layout and spacing of my current windows; keep all existing functionality.">Tidy layout</button>
        <button data-q="Restyle my current UI so it looks modern and cohesive: theme, colors, rounding and spacing.">Restyle</button>
        <button data-q="Explain the generated code and how to integrate it into my app.">Explain code</button>
        <button data-clone="1" title="Attach a screenshot and recreate it">Clone a Menu</button>
      </div>
      <div class="ai-attach" id="aiAttach"></div>
      <textarea id="aiInput" placeholder="Describe a UI or a change… paste or drop a screenshot to clone it (Enter to send, Shift+Enter for a new line)"></textarea>
      <div class="row">
        <select id="aiMode" title="Ask me first: the agent may ask a few quick questions before building. Decide for me: it makes every choice and builds immediately.">
          <option value="ask">Ask me first</option><option value="auto">Decide for me</option>
        </select>
        <label class="tchk" title="Send the project JSON so the agent can edit it"><input type="checkbox" id="aiCtx" checked> Project</label>
        <label class="tchk" title="Also send the generated code"><input type="checkbox" id="aiCode"> Code</label>
        <span class="grow"></span>
        <button id="aiAttachBtn" title="Attach images (or paste / drop them here)"><span class="fa">&#xf0c6;</span></button>
        <button id="aiClear" title="New conversation">Clear</button>
        <button id="aiSend" class="primary">Send</button>
      </div>
    </div>`;
  const $ = s => el.querySelector(s);
  const log = $('#aiLog');
  $('#aiMode').value = store.get('imgui-designer:aimode') === 'auto' ? 'auto' : 'ask';
  $('#aiMode').onchange = () => store.set('imgui-designer:aimode', $('#aiMode').value);

  // Provider settings
  async function loadSettings() {
    try { settings = await (await fetch('/api/settings')).json(); } catch { settings = null; }
    if (!settings) { $('#aiProvider').innerHTML = '<option>server offline</option>'; return; }
    $('#aiProvider').innerHTML = Object.entries(settings.providers).map(([k, p]) => `<option value="${k}" ${k === settings.active ? 'selected' : ''}>${esc(p.name)}${p.hasKey || k === 'local' ? '' : ' (no key)'}</option>`).join('');
    syncModel();
  }
  function syncModel() {
    const p = settings?.providers[$('#aiProvider').value]; if (!p) return;
    $('#aiModel').value = p.model;
    $('#aiModels').innerHTML = (p.models || []).map(m => `<option value="${esc(m)}">`).join('');
    const levels = p.efforts || [], label = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
    $('#aiEffort').innerHTML = `<option value="">${levels.length ? 'Effort: default' : 'Effort: n/a'}</option>` + levels.map(l => `<option value="${l}" ${l === p.effort ? 'selected' : ''}>Effort: ${label[l] || l}</option>`).join('');
    $('#aiEffort').disabled = !levels.length;
    $('#aiEffort').title = levels.length ? 'Reasoning effort: higher = more thorough, slower and more tokens. Default lets the model decide.' : `${p.name} has no documented reasoning-effort setting, so the model's default is used.`;
  }
  async function saveSettings(patch) {
    const r = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    settings = await r.json(); return settings;
  }
  $('#aiProvider').onchange = async () => { syncModel(); await saveSettings({ active: $('#aiProvider').value }); };
  $('#aiModel').onchange = async () => { const pid = $('#aiProvider').value; await saveSettings({ providers: { [pid]: { model: $('#aiModel').value } } }); };
  $('#aiEffort').onchange = async () => { const pid = $('#aiProvider').value; await saveSettings({ providers: { [pid]: { effort: $('#aiEffort').value } } }); };
  $('#aiCfg').onclick = () => openSettings();
  $('#aiClear').onclick = () => { history = []; agentWindows.clear(); lastWarnings = []; log.innerHTML = ''; };

  function openSettings() {
    const m = document.getElementById('modal');
    document.getElementById('modalTitle').textContent = 'AI providers';
    const body = document.getElementById('modalBody');
    const provs = settings?.providers || {};
    body.innerHTML = `<p class="hint">Keys are stored only on this machine in <code>data/settings.json</code> and are sent only to the provider you call. Leave a key blank to keep it.</p>`
      + Object.entries(provs).map(([k, p]) => `<div class="provider" data-pid="${k}">
        <h4>${esc(p.name)} ${p.hasKey ? `<span class="ok">● key saved ${esc(p.keyHint)}</span>` : ''}</h4>
        <label>API key</label><div style="display:flex;gap:4px"><input type="password" data-f="key" placeholder="${p.hasKey ? '•••••••• (unchanged)' : k === 'local' ? 'optional' : 'paste key'}" autocomplete="off" style="flex:1">${p.hasKey ? '<button data-clear>Remove</button>' : ''}</div>
        <label>Base URL</label><input data-f="base" value="${esc(p.base)}">
        <label>Model</label><div style="display:flex;gap:4px"><input data-f="model" value="${esc(p.model)}" style="flex:1"><button data-fetch>List models</button></div>
        <div></div><div class="hint" data-out></div>
      </div>`).join('')
      + `<div class="btnrow"><button class="primary" id="aiSaveCfg">Save</button></div>`;
    m.classList.add('on');
    body.onclick = async e => {
      const box = e.target.closest('[data-pid]'); const pid = box?.dataset.pid;
      if (e.target.matches('[data-clear]')) { await saveSettings({ providers: { [pid]: { key: '__clear__' } } }); await loadSettings(); openSettings(); }
      if (e.target.matches('[data-fetch]')) {
        const out = box.querySelector('[data-out]'); out.textContent = 'Loading…';
        await commitForm();
        try {
          const r = await fetch('/api/ai/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: pid }) });
          const j = await r.json(); if (j.error) throw new Error(j.error);
          out.innerHTML = j.models.slice(0, 80).map(x => `<a href="#" data-pick="${esc(x)}">${esc(x)}</a>`).join(' · ') || 'No models returned';
        } catch (er) { out.textContent = er.message; }
      }
      if (e.target.matches('[data-pick]')) { e.preventDefault(); box.querySelector('[data-f="model"]').value = e.target.dataset.pick; }
      if (e.target.id === 'aiSaveCfg') { await commitForm(); await loadSettings(); api.toast('AI settings saved'); m.classList.remove('on'); }
    };
    async function commitForm() {
      const patch = { providers: {} };
      body.querySelectorAll('[data-pid]').forEach(b => {
        const o = {}; b.querySelectorAll('[data-f]').forEach(i => { if (i.value) o[i.dataset.f] = i.value; });
        patch.providers[b.dataset.pid] = o;
      });
      await saveSettings(patch);
    }
  }

  // Image attachments
  const CLONE_PROMPT = 'Recreate the UI in the attached screenshot as a new window: match the layout, text, icons, colors and spacing as closely as the available widgets allow.';
  let pending = []; // [{ mime, data (base64), url }]
  const MAX_IMAGES = 4, MAX_EDGE = 1568;
  // Re-encode for vision APIs: PNG (crisp UI text) unless that gets large, longest edge <= 1568 px.
  function prepareImage(file) {
    return new Promise((res, rej) => {
      if (!file.type.startsWith('image/')) return rej(new Error(file.name + ' is not an image'));
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
        const cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        let mime = 'image/png', data = cv.toDataURL(mime);
        if (data.length > 3.5e6) { mime = 'image/jpeg'; data = cv.toDataURL(mime, 0.9); }
        res({ mime, data: data.split(',')[1], url: data, w: cv.width, h: cv.height });
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('could not read ' + file.name)); };
      img.src = url;
    });
  }
  async function addFiles(files) {
    for (const f of files) {
      if (pending.length >= MAX_IMAGES) { api.toast(`Up to ${MAX_IMAGES} images per message`, true); break; }
      try { pending.push(await prepareImage(f)); } catch (e) { api.toast(e.message, true); }
    }
    drawAttachments();
  }
  function drawAttachments() {
    $('#aiAttach').innerHTML = pending.map((a, i) => `<div class="thumb"><img src="${a.url}" alt="attachment ${i + 1}"><b data-rm="${i}" title="Remove">✕</b></div>`).join('');
    $('#aiAttach').style.display = pending.length ? 'flex' : 'none';
  }
  function pickImages() {
    return new Promise(r => { const inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true }); inp.onchange = async () => { await addFiles([...inp.files]); r(); }; inp.click(); });
  }
  $('#aiAttachBtn').onclick = () => pickImages();
  $('#aiAttach').onclick = e => { const i = e.target.dataset.rm; if (i !== undefined) { pending.splice(+i, 1); drawAttachments(); } };
  $('#aiInput').addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); addFiles(f); } });
  el.addEventListener('dragover', e => { if ([...e.dataTransfer.items].some(i => i.kind === 'file')) { e.preventDefault(); el.classList.add('dropping'); } });
  el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('dropping'); });
  el.addEventListener('drop', e => { el.classList.remove('dropping'); const f = [...e.dataTransfer.files].filter(x => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); addFiles(f); } });
  el.querySelector('.ai-quick').onclick = async e => {
    if (e.target.dataset.clone) {
      if (!pending.length) await pickImages();
      if (!pending.length) return;
      $('#aiInput').value = CLONE_PROMPT; $('#aiInput').focus(); return;
    }
    const q = e.target.dataset.q; if (q) { $('#aiInput').value = q; send(); }
  };
  // The Send button acts as Stop while a reply streams (unless there is new text to queue); Enter sends, Shift+Enter adds a new line.
  $('#aiSend').onclick = () => (busy && !$('#aiInput').value.trim() && !pending.length ? busy.abort() : send());
  $('#aiInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  $('#aiInput').addEventListener('input', () => { if (busy) $('#aiSend').textContent = $('#aiInput').value.trim() ? 'Queue' : 'Stop'; });

  // Prompt
  function systemPrompt() {
    const ask = $('#aiMode').value === 'ask';
    return `You are an expert Dear ImGui UI designer working as an agent inside a visual designer. You can build any UI: menus, tools, dashboards, game HUDs, launchers, editors. Your changes are applied to the user's canvas automatically (they can undo).

HOW TO ACT: include exactly ONE fenced \`\`\`json block with an action object. Combine any of these fields:
- "windows": [Window...] with "mode": "add" (new windows, placed beside existing ones) or "replace" (replace ALL windows; only when the user wants to start over)
- "update": [{"id":"<existing id>","props":{...changed props only...}, "children":[...optional full replacement of a container's children]}]
- "replace": [{"id":"<existing id>","with": Node or Window}]   (swap one element, keeps its position)
- "insert": [{"parent":"<window or container id>","index":<optional position>,"nodes":[Node...]}]
- "remove": ["<id>", ...]
- "theme": "<theme name>", "quickStyle": {...}, "style": {"vars":{...},"colors":{...}}
- "preset": "<preset name>" (inserts a ready-made window you can then edit in a later turn)
Window: {"type":"Window","props":{...},"children":[Node...]}   Node: {"type":"<WidgetType>","props":{...},"children":[...containers only]}
Anywhere a Node can go you may also write {"component":"<component name>"}.

ITERATING: when the user follows up on something you already built (or on the existing canvas), EDIT IT IN PLACE with update/replace/insert/remove using the ids from the current project JSON. Never re-create or duplicate windows for a tweak. Use "windows" + "mode":"add" only for genuinely new windows.

${ask ? `QUESTIONS: before building a NEW design from a short or vague request, you may ask 1-4 quick questions instead of building. Reply with one short sentence and ONE \`\`\`questions block (no json block):
{"questions":[{"id":"style","question":"Which look?","options":["Dark & minimal","Neon gaming","Light & clean"],"multi":false}]}
Good topics: overall style/theme, accent colors, effects (shader background, gradients, glow), navigation (sidebar pages, tabs, single panel), which sections/features to include. 2-5 options each; set "multi": true when several can apply. Do NOT ask when the request is already specific, for follow-up tweaks, for screenshot clones, or once the user has answered: build it then.`
      : `DECIDE FOR ME: never ask questions. Make confident, tasteful choices (layout, theme, colors, icons, effects) and build immediately.`}

Window props: ${JSON.stringify(api.windowProps())}; plus bgType (default|color|gradient|image|shader), bgColor, bgColor2 ([r,g,b,a]), bgDir (vertical|horizontal), bgImage (asset id), shader, shaderOpacity.
Widget types and props (omit props to use defaults; "var" = state variable name, snake_case):
${JSON.stringify(api.schema())}
Rules: TabBar children are TabItem; MenuBar (directly in a Window) children are Menu; Menu children are MenuItem/Menu/Separator.
Pages: a "Pages" container holds "Page" children (one visible at a time). Give the Pages node an "id" (e.g. "pg1") and set Button/Selectable "link":"pg1:<pageIndex>" to switch pages (sidebar = Child of linked Selectables + sameLine Child holding the Pages; top nav = sameLine Buttons + Pages).
Icons: put {icon:NAME} in any label/text/title (Font Awesome 6 names: GEAR, HOUSE, USER, PLAY, TRASH, EYE, CROSSHAIRS, CHART_LINE, BELL, STAR, BOLT, SHIELD_HALVED, ...). The "Icon" widget shows one icon.
Layout: "sameLine":true puts a widget on the previous row; sizes [w,h] where 0 = auto and negative = fill minus that amount; labels can hide with "##id" (use hints for inputs that fill the width).
Images: Image "asset" = one of ${JSON.stringify(api.assets())}. Shader backgrounds/widgets render in the C++ DirectX 11 export.
Screenshots: when images are attached, clone them faithfully: estimate pixel sizes, rebuild every section in order with the same text and closest icons, use Child panels, Pages for navigation, and match colors via quickStyle/style or the closest theme.

${api.styleCatalog()}

Keep prose to one or two short sentences. Use only the widget types, props, themes, presets and components listed above.`;
  }

  function contextBlock() {
    const parts = [];
    if ($('#aiCtx').checked) {
      const p = api.getProject();
      parts.push('Current project (JSON):\n' + JSON.stringify({ name: p.name, theme: p.theme, windows: p.windows }, (k, v) => (k === 'hidden' && !v ? undefined : v)));
      const s = api.getSelection(); if (s.length) parts.push('Selected ids: ' + s.map(n => `${n.id} (${n.type})`).join(', '));
      const mine = [...agentWindows].filter(([id]) => p.windows.some(w => w.id === id));
      if (mine.length) parts.push('Windows you built earlier in this chat (edit these in place for follow-ups): ' + mine.map(([id, t]) => `${id} "${t}"`).join(', '));
    }
    if (lastWarnings.length) { parts.push('Notes from applying your last action: ' + lastWarnings.join('; ')); lastWarnings = []; }
    if ($('#aiCode').checked) {
      try { const c = api.code(); parts.push(`Generated ${c.main}:\n` + c.files[c.main]); }
      catch (e) { parts.push('(The generated code could not be attached: ' + e.message + ')'); }
    }
    return parts.join('\n\n');
  }

  // Rendering
  function bubble(role, text) {
    const d = document.createElement('div'); d.className = 'ai-msg ' + role; d.textContent = text; log.append(d); log.scrollTop = log.scrollHeight; return d;
  }
  function note(text, kind = '') { const d = bubble('note ' + kind, text); return d; }
  function renderText(d, text, done) {
    let html = esc(text)
      .replace(/```questions\s*\n([\s\S]*?)(```|$)/g, done ? '' : '<div class="hint">Preparing questions…</div>')
      .replace(/```json\s*\n([\s\S]*?)(```|$)/g, (m, code) => done ? `<details class="ai-json"><summary>Design JSON</summary><pre>${code}</pre></details>` : `<pre>${code}</pre>`)
      .replace(/```(\w*)\n([\s\S]*?)(```|$)/g, (m, lang, code) => `<pre>${code}</pre>`);
    (d.querySelector('.ai-body') || d).innerHTML = html.trim();
  }
  const lastBlock = (text, kind) => [...text.matchAll(new RegExp('```' + kind + '\\s*\\n([\\s\\S]*?)```', 'g'))].pop()?.[1];

  // Act on a finished answer: questions card, or auto-apply the design (repairing it if it fails).
  async function handleAnswer(d, text) {
    const qBlock = lastBlock(text, 'questions'), jBlock = lastBlock(text, 'json');
    if (qBlock && !jBlock) {
      let q; try { q = JSON.parse(qBlock); } catch (e) { return repair(`the questions block is not valid JSON (${e.message})`); }
      return renderQuestions(d, Array.isArray(q) ? q : q.questions || []);
    }
    if (!jBlock) { repairs = 0; return; }
    let action;
    try { action = JSON.parse(jBlock); } catch (e) { return repair(`the json block is not valid JSON (${e.message})`); }
    try {
      const res = api.apply(action);
      repairs = 0;
      for (const id of res.windowIds || []) agentWindows.set(id, res.titles?.[id] || '');
      lastWarnings = res.warnings;
      const chip = document.createElement('div'); chip.className = 'ai-applied';
      chip.innerHTML = `<span class="fa">&#xf00c;</span> Applied: ${esc(res.summary.join(', '))}<button class="undo" title="Undo this change">Undo</button>`;
      chip.querySelector('.undo').onclick = e => { api.undo(); e.target.disabled = true; e.target.textContent = 'Undone'; };
      d.append(chip);
      if (res.warnings.length) { const w = document.createElement('div'); w.className = 'hint'; w.textContent = 'Skipped: ' + res.warnings.join('; '); d.append(w); }
    } catch (e) { return repair(e.message); }
  }
  async function repair(problem) {
    if (repairs >= MAX_REPAIRS) { note(`Couldn't apply the design: ${problem}. Try rephrasing or a more capable model.`, 'err'); repairs = 0; return; }
    repairs++;
    note(`Fixing a mistake (${problem})…`);
    await send({ text: `Your last action could not be applied: ${problem}. Reply with ONE corrected block only, using only the documented fields, widget types and ids that exist in the project.`, hidden: true });
  }
  function renderQuestions(d, qs) {
    if (!qs.length) return;
    const card = document.createElement('div'); card.className = 'ai-q';
    card.innerHTML = qs.map((q, i) => `<div class="qitem" data-i="${i}" data-multi="${q.multi ? 1 : 0}"><b>${esc(q.question || q.id)}</b><div class="opts">${(q.options || []).map(o => `<button data-opt="${esc(o)}">${esc(o)}</button>`).join('')}<input placeholder="Other…" data-other></div></div>`).join('')
      + `<div class="btnrow"><button class="primary" data-qsend>Continue</button><button data-qdecide title="Let the agent choose everything">Decide for me</button></div>`;
    card.onclick = e => {
      const b = e.target.closest('[data-opt]');
      if (b) { const item = b.closest('.qitem'); if (item.dataset.multi !== '1') item.querySelectorAll('[data-opt]').forEach(x => x !== b && x.classList.remove('on')); b.classList.toggle('on'); return; }
      if (e.target.closest('[data-qsend], [data-qdecide]')) {
        const decide = !!e.target.closest('[data-qdecide]');
        const answers = qs.map((q, i) => {
          const item = card.querySelector(`.qitem[data-i="${i}"]`);
          const picked = [...item.querySelectorAll('[data-opt].on')].map(x => x.dataset.opt), other = item.querySelector('[data-other]').value.trim();
          const a = [...picked, ...(other ? [other] : [])];
          return `- ${q.question || q.id}: ${decide || !a.length ? 'you decide' : a.join(', ')}`;
        });
        card.classList.add('answered'); card.querySelectorAll('button, input').forEach(x => (x.disabled = true));
        send({ text: decide ? 'You decide everything. Build it now.' : `My answers:\n${answers.join('\n')}\nBuild it now.` });
      }
    };
    d.append(card);
  }

  // Animated "Thinking / Writing / Designing UI" header with a timer and live reasoning (when the provider streams it).
  const PHASES = { thinking: 'Thinking', writing: 'Writing', designing: 'Designing UI', asking: 'Preparing questions' };
  const secs = ms => { const s = Math.round(ms / 1000); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + (s % 60) + 's'; };
  function makeThinker(d) {
    d.innerHTML = '<div class="ai-think working" data-phase="thinking"><button class="ai-think-head" type="button" title="Show reasoning"><span class="orb"><i></i><i></i><i></i></span><span class="lbl">Thinking</span><span class="tm">0s</span><span class="chev">▸</span></button><div class="ai-think-body"></div></div><div class="ai-body"></div>';
    const box = d.querySelector('.ai-think'), lbl = box.querySelector('.lbl'), tm = box.querySelector('.tm'), body = box.querySelector('.ai-think-body');
    const t0 = performance.now(); let reasoning = '', phase = 'thinking';
    const timer = setInterval(() => { tm.textContent = secs(performance.now() - t0); }, 250);
    box.querySelector('.ai-think-head').onclick = () => box.classList.toggle('open');
    const tab = document.querySelector('[data-tabs="right"] [data-tab="ai"]'); tab?.classList.add('busy');
    return {
      reason(t) { reasoning += t; body.textContent = reasoning; box.classList.add('has'); body.scrollTop = body.scrollHeight; },
      phase(p) { if (p === phase) return; phase = p; box.dataset.phase = p; lbl.textContent = PHASES[p]; },
      finish(kind) {
        clearInterval(timer); tab?.classList.remove('busy');
        const took = secs(performance.now() - t0);
        box.classList.remove('working', 'open');
        lbl.textContent = kind === 'stopped' ? 'Stopped after ' + took : reasoning ? 'Thought for ' + took : 'Done in ' + took;
        tm.textContent = '';
      },
    };
  }

  // Send / stream
  const queue = []; // user messages sent while the agent was busy; they go out in order when it is free
  async function send(opts = {}) {
    let imgs, q, ub;
    if (opts.queued) ({ q, imgs, ub } = opts.queued);
    else {
      imgs = opts.text ? [] : pending.slice();
      q = opts.text || $('#aiInput').value.trim() || (imgs.length ? CLONE_PROMPT : ''); if (!q) return;
      if (!opts.text) { $('#aiInput').value = ''; pending = []; drawAttachments(); repairs = 0; }
      if (!opts.hidden) {
        ub = bubble('user', q);
        if (imgs.length) ub.insertAdjacentHTML('afterbegin', `<div class="ai-imgs">${imgs.map(a => `<img src="${a.url}" alt="">`).join('')}</div>`);
      }
      if (busy) { // never drop a message: queue it behind the running reply
        if (opts.hidden) return;
        ub.classList.add('queued'); ub.title = 'Queued: sends when the current reply finishes';
        queue.push({ q, imgs, ub }); $('#aiSend').textContent = 'Stop'; return;
      }
    }
    if (ub) { ub.classList.remove('queued'); ub.title = ''; }
    let ctxTxt = '';
    try { ctxTxt = contextBlock(); } catch (e) { note('Project context skipped: ' + e.message, 'err'); }
    history.push({ role: 'user', content: ctxTxt ? `${q}\n\n---\n${ctxTxt}` : q, images: imgs.map(({ mime, data }) => ({ mime, data })) });
    const d = bubble('assistant', ''), think = makeThinker(d);
    busy = new AbortController(); $('#aiSend').textContent = 'Stop';
    let text = '', ok = false;
    try {
      const r = await fetch('/api/ai/chat', { method: 'POST', signal: busy.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: $('#aiProvider').value, model: $('#aiModel').value, effort: $('#aiEffort').value, system: systemPrompt(),
          // only the newest user turn carries the full project + images; older turns are trimmed to keep requests small
          messages: history.slice(-14).map((m, i, a) => {
            if (i === a.length - 1) return m;
            const content = m.role === 'user' ? m.content.split('\n\n---\n')[0] + (m.images?.length ? `\n[${m.images.length} image(s) were attached to this earlier message]` : '') : m.content;
            return { role: m.role, content };
          }) }) });
      if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'HTTP ' + r.status); }
      const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i; while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
          if (!line.startsWith('data:')) continue;
          const ev = JSON.parse(line.slice(5));
          if (ev.r) { think.reason(ev.r); log.scrollTop = log.scrollHeight; }
          if (ev.phase) think.phase(ev.phase);
          if (ev.t) {
            text += ev.t;
            const openJson = text.lastIndexOf('```json'), openQ = text.lastIndexOf('```questions');
            think.phase(openJson >= 0 && text.indexOf('```', openJson + 7) < 0 ? 'designing' : openQ >= 0 && text.indexOf('```', openQ + 12) < 0 ? 'asking' : 'writing');
            renderText(d, text, false); log.scrollTop = log.scrollHeight;
          }
          if (ev.error) throw new Error(ev.error);
          if (ev.done && ev.stop === 'refusal') text += '\n\n[The model declined this request.]';
          if (ev.done && (ev.stop === 'max_tokens' || ev.stop === 'length')) text += '\n\n[Response was cut off at the token limit.]';
        }
      }
      think.finish('done');
      renderText(d, text || '(empty response)', true);
      history.push({ role: 'assistant', content: text || '(no reply)' });
      ok = true;
    } catch (e) {
      if (e.name === 'AbortError') { think.finish('stopped'); renderText(d, text, true); history.push({ role: 'assistant', content: text ? text + '\n[stopped by the user]' : '(stopped by the user before replying)' }); }
      else { think.finish('error'); d.className = 'ai-msg error'; d.textContent = e.message; history.pop(); }
    } finally { busy = null; $('#aiSend').textContent = 'Send'; log.scrollTop = log.scrollHeight; }
    if (ok) { try { await handleAnswer(d, text); } catch (e) { note('Could not apply the answer: ' + e.message, 'err'); } }
    log.scrollTop = log.scrollHeight;
    if (!busy && queue.length) await send({ queued: queue.shift() });
  }

  loadSettings();
  return { openSettings: async () => { await loadSettings(); openSettings(); } };
}
