"""ImGui Designer local server. Stdlib only: python server.py [port]"""
import http.server, json, os, re, sys, io, zipfile, base64, uuid, urllib.request, urllib.error, urllib.parse, webbrowser, threading, socket

ROOT = os.path.dirname(os.path.abspath(__file__))
WEB, SHADERS, DATA, PROJECTS = (os.path.join(ROOT, d) for d in ("web", "shaders", "data", "projects"))
SETTINGS = os.path.join(DATA, "settings.json")
ASSETS = os.path.join(DATA, "assets")  # uploaded images, referenced by file name from projects
IMAGE_TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp", "image/webp": "webp"}
ASSET_RE = re.compile(r"^[a-f0-9]{16}\.(png|jpg|gif|bmp|webp)$")
for d in (DATA, PROJECTS, ASSETS):
    os.makedirs(d, exist_ok=True)

# Provider kinds: "anthropic" speaks the Messages API, everything else is OpenAI-compatible /chat/completions.
APP_VERSION = "1.0.0"

# Provider kinds: "anthropic" speaks the Messages API, everything else is OpenAI-compatible /chat/completions.
# Defaults are each provider's current flagship (Oct 2026). "List models" in the UI fetches the live list.
PROVIDERS = {
    "claude":   {"name": "Claude (Anthropic)", "kind": "anthropic", "base": "https://api.anthropic.com/v1", "model": "claude-opus-5-5",
                 "models": ["claude-opus-5-5", "claude-fable-5-1", "claude-sonnet-5-5", "claude-haiku-5-5"], "efforts": ["low", "medium", "high", "xhigh", "max"]},
    "openai":   {"name": "OpenAI (GPT)", "kind": "openai", "base": "https://api.openai.com/v1", "model": "gpt-6.1-sol",
                 "models": ["gpt-6.1-sol", "gpt-6-astra", "gpt-6-sol", "gpt-6-luna"], "efforts": ["low", "medium", "high", "xhigh", "max"]},
    "gemini":   {"name": "Google Gemini", "kind": "openai", "base": "https://generativelanguage.googleapis.com/v1beta/openai", "model": "gemini-3.1-pro-preview",
                 "models": ["gemini-3.1-pro-preview", "gemini-3.8-flash", "gemini-3.5-flash-lite"], "efforts": ["low", "medium", "high"]},
    "grok":     {"name": "xAI (Grok)", "kind": "openai", "base": "https://api.x.ai/v1", "model": "grok-4.7",
                 "models": ["grok-4.7", "grok-4.6", "grok-4.5"], "efforts": ["low", "medium", "high", "xhigh"]},
    "deepseek": {"name": "DeepSeek", "kind": "openai", "base": "https://api.deepseek.com", "model": "deepseek-v4-pro",
                 "models": ["deepseek-v4-pro", "deepseek-flash"], "efforts": ["high", "max"]},
    "moonshot": {"name": "Moonshot (Kimi)", "kind": "openai", "base": "https://api.moonshot.ai/v1", "model": "kimi-k3",
                 "models": ["kimi-k3", "kimi-k2.7-code", "kimi-k2.6"], "efforts": []},
    "zai":      {"name": "Z.ai (GLM)", "kind": "openai", "base": "https://api.z.ai/api/paas/v4", "model": "glm-5.3",
                 "models": ["glm-5.3", "glm-5.3-flash"], "efforts": []},
    "local":    {"name": "Local (Ollama / LM Studio / llama.cpp)", "kind": "openai", "base": "http://localhost:11434/v1", "model": "",
                 "models": [], "efforts": ["low", "medium", "high"]},
}
# Defaults shipped by earlier builds: upgraded automatically, user-picked models are left alone.
OLD_DEFAULTS = {"gpt-5", "gemini-2.5-pro", "deepseek-chat", "kimi-k2-0905-preview", "glm-4.6", "llama3.1"}
# Models that accept server-side refusal fallbacks.
FALLBACK_MODELS = ("claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-1")


def load_settings():
    try:
        with open(SETTINGS, encoding="utf-8") as f:
            s = json.load(f)
    except (OSError, ValueError):
        s = {}
    s.setdefault("active", "claude")
    provs = s.setdefault("providers", {})
    for pid, d in PROVIDERS.items():
        p = provs.setdefault(pid, {})
        p.setdefault("key", "")
        p.setdefault("base", d["base"])
        p.setdefault("model", d["model"])
        p.setdefault("effort", "")
        if p["effort"] not in d["efforts"]:
            p["effort"] = ""
        if p["model"] in OLD_DEFAULTS:
            p["model"] = d["model"]
    return s


def save_settings(s):
    tmp = SETTINGS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(s, f, indent=2)
    os.replace(tmp, SETTINGS)  # atomic: never leaves a half-written key file


def public_settings(s):
    out = {"active": s["active"], "providers": {}}
    for pid, p in s["providers"].items():
        d = PROVIDERS.get(pid)
        if not d:
            continue
        k = p.get("key", "")
        out["providers"][pid] = {"name": d["name"], "kind": d["kind"], "base": p["base"], "model": p["model"],
                                 "models": d["models"], "efforts": d["efforts"], "effort": p.get("effort", ""), "hasKey": bool(k), "keyHint": ("…" + k[-4:]) if len(k) > 8 else ""}
    return out


VISION_TYPES = ("image/png", "image/jpeg", "image/webp", "image/gif")


def to_provider_messages(kind, messages):
    """Normalized {role, content, images:[{mime, data}]} -> Anthropic or OpenAI-style content parts."""
    out = []
    for m in messages:
        if m.get("role") not in ("user", "assistant"):
            continue
        text = m.get("content") or ""
        imgs = [i for i in (m.get("images") or []) if i.get("mime") in VISION_TYPES and i.get("data")][:6]
        if not imgs:
            if text:
                out.append({"role": m["role"], "content": text})
            continue
        text = text or "Recreate the UI shown in the image."
        if kind == "anthropic":
            parts = [{"type": "image", "source": {"type": "base64", "media_type": i["mime"], "data": i["data"]}} for i in imgs]
            parts.append({"type": "text", "text": text})
        else:
            parts = [{"type": "text", "text": text}] + [{"type": "image_url", "image_url": {"url": "data:%s;base64,%s" % (i["mime"], i["data"])}} for i in imgs]
        out.append({"role": m["role"], "content": parts})
    # Strict providers (Anthropic) reject a non-user first turn and consecutive same-role turns:
    # merge neighbours and drop leading assistant turns (e.g. after a stopped or empty reply).
    merged = []
    for m in out:
        if merged and merged[-1]["role"] == m["role"]:
            prev = merged[-1]
            if isinstance(prev["content"], str) and isinstance(m["content"], str):
                prev["content"] += "\n\n" + m["content"]
            else:
                as_parts = lambda c: c if isinstance(c, list) else [{"type": "text", "text": c}]
                prev["content"] = as_parts(prev["content"]) + as_parts(m["content"])
        else:
            merged.append(m)
    while merged and merged[0]["role"] != "user":
        merged.pop(0)
    return merged


def safe_name(name):
    name = re.sub(r"[^A-Za-z0-9 _.-]", "", name or "").strip(" .")[:80]
    return name or "untitled"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=WEB, **kw)

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            sys.stderr.write("%s\n" % (fmt % args))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # Helpers
    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 50 * 1024 * 1024:
            raise ValueError("payload too large")
        return json.loads(self.rfile.read(n) or b"{}")

    def same_origin(self):
        # Block other websites from driving this local server (keys live here),
        # including DNS-rebinding tricks that point another hostname at 127.0.0.1.
        origin = self.headers.get("Origin")
        host = self.headers.get("Host", "")
        if host.split(":")[0] not in ("127.0.0.1", "localhost"):
            return False
        return origin is None or origin == "http://" + host

    # Routes
    def do_GET(self):
        path = self.path.split("?")[0]
        if path.startswith("/api/") and not self.same_origin():
            return self.send_json({"error": "cross-origin request refused"}, 403)
        if path == "/api/settings":
            out = public_settings(load_settings()); out["version"] = APP_VERSION
            return self.send_json(out)
        if path == "/api/shaders":
            out = {}
            for fn in sorted(os.listdir(SHADERS)):
                if fn.endswith(".h"):
                    with open(os.path.join(SHADERS, fn), encoding="utf-8") as f:
                        out[fn[:-2]] = f.read()
            return self.send_json(out)
        if path.startswith("/api/assets/"):
            name = path[12:]
            fp = os.path.join(ASSETS, name)
            if not ASSET_RE.match(name) or not os.path.isfile(fp):
                return self.send_json({"error": "not found"}, 404)
            with open(fp, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", {v: k for k, v in IMAGE_TYPES.items()}[name.rsplit(".", 1)[1]])
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/projects":
            items = []
            for fn in sorted(os.listdir(PROJECTS)):
                if fn.endswith(".json"):
                    st = os.stat(os.path.join(PROJECTS, fn))
                    items.append({"name": fn[:-5], "mtime": st.st_mtime, "size": st.st_size})
            return self.send_json(items)
        if path.startswith("/api/projects/"):
            fp = os.path.join(PROJECTS, safe_name(urllib.parse.unquote(path[14:])) + ".json")
            if not os.path.exists(fp):
                return self.send_json({"error": "not found"}, 404)
            with open(fp, encoding="utf-8") as f:
                return self.send_json(json.load(f))
        return super().do_GET()

    def do_POST(self):
        if not self.same_origin():
            return self.send_json({"error": "cross-origin request refused"}, 403)
        path = self.path.split("?")[0]
        try:
            body = self.read_json()
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        if path == "/api/settings":
            s = load_settings()
            if body.get("active") in PROVIDERS:
                s["active"] = body["active"]
            for pid, p in (body.get("providers") or {}).items():
                if pid not in PROVIDERS:
                    continue
                cur = s["providers"][pid]
                for k in ("base", "model"):
                    if isinstance(p.get(k), str) and p[k].strip():
                        cur[k] = p[k].strip()
                if p.get("effort") in [""] + PROVIDERS[pid]["efforts"]:
                    cur["effort"] = p["effort"]
                if isinstance(p.get("key"), str) and p["key"] != "":
                    cur["key"] = "" if p["key"] == "__clear__" else p["key"].strip()
            save_settings(s)
            return self.send_json(public_settings(s))
        if path.startswith("/api/projects/"):
            name = safe_name(urllib.parse.unquote(path[14:]))
            fp = os.path.join(PROJECTS, name + ".json")
            tmp = fp + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(body, f, indent=1)
            os.replace(tmp, fp)
            return self.send_json({"ok": True, "name": name})
        if path == "/api/bundle":
            return self.bundle(body)
        if path == "/api/assets":
            ext = IMAGE_TYPES.get(body.get("mime"))
            if not ext:
                return self.send_json({"error": "unsupported image type"}, 400)
            try:
                data = base64.b64decode(body.get("data") or "", validate=True)
            except ValueError:
                return self.send_json({"error": "bad image data"}, 400)
            if not data or len(data) > 12 * 1024 * 1024:
                return self.send_json({"error": "image must be between 1 byte and 12 MB"}, 400)
            name = "%s.%s" % (uuid.uuid4().hex[:16], ext)
            with open(os.path.join(ASSETS, name), "wb") as f:
                f.write(data)
            return self.send_json({"file": name})
        if path == "/api/ai/chat":
            return self.ai_chat(body)
        if path == "/api/ai/models":
            return self.ai_models(body)
        return self.send_json({"error": "unknown endpoint"}, 404)

    def do_DELETE(self):
        if not self.same_origin():
            return self.send_json({"error": "cross-origin request refused"}, 403)
        path = self.path.split("?")[0]
        if path.startswith("/api/projects/"):
            fp = os.path.join(PROJECTS, safe_name(urllib.parse.unquote(path[14:])) + ".json")
            if os.path.exists(fp):
                os.remove(fp)
            return self.send_json({"ok": True})
        return self.send_json({"error": "unknown endpoint"}, 404)

    # Export bundle (zip of generated files + used shader headers)
    def bundle(self, body):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for name, content in (body.get("files") or {}).items():
                z.writestr(re.sub(r"[^A-Za-z0-9_./-]", "_", name).lstrip("/").replace("..", "_"), content)
            for name, b64 in (body.get("binary") or {}).items():
                z.writestr(re.sub(r"[^A-Za-z0-9_./-]", "_", name).lstrip("/").replace("..", "_"), base64.b64decode(b64))
            for name, src in (body.get("assetFiles") or {}).items():
                fp = os.path.join(ASSETS, os.path.basename(src))
                if ASSET_RE.match(os.path.basename(src)) and os.path.isfile(fp):
                    z.write(fp, re.sub(r"[^A-Za-z0-9_./-]", "_", name).lstrip("/").replace("..", "_"))
            for name, src in (body.get("vendor") or {}).items():
                fp = os.path.join(WEB, "vendor", os.path.basename(src))
                if os.path.isfile(fp):
                    z.write(fp, re.sub(r"[^A-Za-z0-9_./-]", "_", name).lstrip("/").replace("..", "_"))
            shaders = [safe_name(s) for s in body.get("shaders") or []]
            for s in shaders:
                fp = os.path.join(SHADERS, s + ".h")
                if os.path.exists(fp):
                    z.write(fp, "shaders/%s.h" % s)
        data = buf.getvalue()
        self.send_response(200)
        self.send_header("Content-Type", "application/zip")
        self.send_header("Content-Disposition", 'attachment; filename="%s.zip"' % safe_name(body.get("name")))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # AI proxy
    def provider(self, body):
        s = load_settings()
        pid = body.get("provider") or s["active"]
        if pid not in PROVIDERS:
            raise ValueError("unknown provider")
        p = s["providers"][pid]
        return PROVIDERS[pid], p, body.get("model") or p["model"]

    def upstream(self, kind, p, url_tail, payload=None):
        headers = {"Content-Type": "application/json", "User-Agent": "imgui-designer"}
        if kind == "anthropic":
            headers["x-api-key"] = p["key"]
            headers["anthropic-version"] = "2023-06-01"
        elif p["key"]:
            headers["Authorization"] = "Bearer " + p["key"]
        if payload and payload.pop("_beta", None):
            headers["anthropic-beta"] = "server-side-fallback-2026-07-01"
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(p["base"].rstrip("/") + url_tail, data=data, headers=headers, method="POST" if data else "GET")
        return urllib.request.urlopen(req, timeout=600)

    def ai_models(self, body):
        try:
            d, p, _ = self.provider(body)
            with self.upstream(d["kind"], p, "/models") as r:
                js = json.load(r)
            ids = sorted({m.get("id") or m.get("name") for m in js.get("data", js.get("models", [])) if isinstance(m, dict)} - {None})
            return self.send_json({"models": ids})
        except urllib.error.HTTPError as e:
            return self.send_json({"error": "HTTP %d: %s" % (e.code, e.read().decode(errors="replace")[:500])}, 502)
        except Exception as e:
            return self.send_json({"error": str(e)}, 502)

    def ai_chat(self, body):
        """Streams normalized SSE to the browser: data: {"t": "..."} | {"error": "..."} | {"done": true, "stop": ...}"""
        try:
            d, p, model = self.provider(body)
        except ValueError as e:
            return self.send_json({"error": str(e)}, 400)
        if not model:
            return self.send_json({"error": "No model selected for %s. Open AI settings and use 'List models' to pick one." % d["name"]}, 400)
        if not p["key"] and d is not PROVIDERS["local"]:
            return self.send_json({"error": "No API key set for %s. Add one in AI settings (gear icon)." % d["name"]}, 400)
        effort = body.get("effort", p.get("effort", ""))
        if effort not in d["efforts"]:
            effort = ""  # empty means provider default; unsupported values are never sent
        system = body.get("system") or ""
        msgs = to_provider_messages(d["kind"], body.get("messages", []))
        if d["kind"] == "anthropic":
            payload = {"model": model, "max_tokens": 64000, "stream": True, "system": system, "messages": msgs,
                       # adaptive thinking with readable summaries, streamed to the UI's "Thinking" panel
                       "thinking": {"type": "adaptive", "display": "summarized"}}
            if effort:
                payload["output_config"] = {"effort": effort}
            if model in FALLBACK_MODELS:
                payload["fallbacks"] = "default"
                payload["_beta"] = True
            tail = "/messages"
        else:
            payload = {"model": model, "stream": True, "messages": ([{"role": "system", "content": system}] if system else []) + msgs}
            if effort:
                payload["reasoning_effort"] = effort
            tail = "/chat/completions"

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def emit(obj):
            self.wfile.write(("data: " + json.dumps(obj) + "\n\n").encode())
            self.wfile.flush()

        stop = None
        try:
            with self.upstream(d["kind"], p, tail, payload) as r:
                for raw in r:
                    line = raw.decode("utf-8", errors="replace").strip()
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        ev = json.loads(data)
                    except ValueError:
                        continue
                    if d["kind"] == "anthropic":
                        t = ev.get("type")
                        if t == "content_block_delta" and ev["delta"].get("type") == "text_delta":
                            emit({"t": ev["delta"]["text"]})
                        elif t == "content_block_delta" and ev["delta"].get("type") == "thinking_delta":
                            emit({"r": ev["delta"].get("thinking", "")})
                        elif t == "content_block_start" and (ev.get("content_block") or {}).get("type") in ("thinking", "redacted_thinking"):
                            emit({"phase": "thinking"})
                        elif t == "message_delta":
                            stop = ev.get("delta", {}).get("stop_reason") or stop
                        elif t == "error":
                            emit({"error": ev.get("error", {}).get("message", "upstream error")})
                    else:
                        for ch in ev.get("choices") or []:
                            delta = ch.get("delta") or {}
                            reasoning = delta.get("reasoning_content") or delta.get("reasoning")  # DeepSeek / Kimi / GLM / Ollama
                            if isinstance(reasoning, str) and reasoning:
                                emit({"r": reasoning})
                            txt = delta.get("content")
                            if txt:
                                emit({"t": txt})
                            stop = ch.get("finish_reason") or stop
            emit({"done": True, "stop": stop})
        except urllib.error.HTTPError as e:
            emit({"error": "HTTP %d from %s: %s" % (e.code, d["name"], e.read().decode(errors="replace")[:800])})
        except (BrokenPipeError, ConnectionResetError):
            pass  # browser hit Stop
        except Exception as e:
            try:
                emit({"error": "%s: %s" % (type(e).__name__, e)})
            except OSError:
                pass


if __name__ == "__main__":
    nums = [a for a in sys.argv[1:] if a.isdigit()]
    port = int(nums[0]) if nums else 8765

    host = "0.0.0.0"

    # Automatically detect local network IP
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("8.8.8.8", 80))
        local_ip = sock.getsockname()[0]
        sock.close()
    except OSError:
        local_ip = "127.0.0.1"

    srv = http.server.ThreadingHTTPServer((host, port), Handler)

    url = "http://127.0.0.1:%d" % port
    network_url = "http://%s:%d" % (local_ip, port)

    print("ImGui Designer " + APP_VERSION + " running:")
    print("Local:   " + url)
    print("Network: " + network_url)
    print("Press Ctrl+C to stop")

    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
