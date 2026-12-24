/* MobileBox — Android-to-PC Remote Control Bridge & Web Panel Controller */
(function () {
  const STORAGE_KEY = 'studio_ai_mobilebox_cfg';
  const MACROS_KEY = 'studio_ai_mobilebox_macros';

  const DEFAULT_MACROS = [
    { id: 'chrome', label: 'Chrome', cmd: 'chrome' },
    { id: 'explorer', label: 'Files', cmd: 'explorer' },
    { id: 'premiere', label: 'Premiere', cmd: 'premiere' },
    { id: 'photoshop', label: 'Photoshop', cmd: 'photoshop' },
    { id: 'obs', label: 'OBS', cmd: 'obs' },
    { id: 'terminal', label: 'Terminal', cmd: 'terminal' },
    { id: 'taskmgr', label: 'Task Mgr', cmd: 'taskmgr' },
    { id: 'calc', label: 'Calc', cmd: 'calc' }
  ];

  const BRIDGE_PY_SCRIPT = `#!/usr/bin/env python3
"""
MobileBox PC Bridge — Control your Windows/macOS/Linux PC from Android Browser.
Setup:
  pip install pyautogui pillow
Run:
  python mobilebox_bridge.py
Optional env vars:
  MOBILEBOX_PORT=8765
  MOBILEBOX_TOKEN=123456
"""
import io
import json
import os
import secrets
import socket
import subprocess
import sys
import platform
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import pyautogui
    pyautogui.FAILSAFE = False
except Exception:
    print("ERROR: Install pyautogui first -> pip install pyautogui pillow")
    sys.exit(1)

PORT = int(os.environ.get("MOBILEBOX_PORT", "8765"))
TOKEN = os.environ.get("MOBILEBOX_TOKEN") or str(secrets.randbelow(900000) + 100000)
OS_NAME = platform.system()

APP_COMMANDS = {
    "Windows": {
        "chrome": ["cmd", "/c", "start", "", "chrome"],
        "explorer": ["explorer"],
        "terminal": ["cmd", "/c", "start", "wt"],
        "taskmgr": ["taskmgr"],
        "calc": ["calc"],
        "obs": ["cmd", "/c", "start", "", "obs64"],
        "premiere": ["cmd", "/c", "start", "", "Adobe Premiere Pro"],
        "photoshop": ["cmd", "/c", "start", "", "Photoshop"],
    },
    "Darwin": {
        "chrome": ["open", "-a", "Google Chrome"],
        "explorer": ["open", "."],
        "terminal": ["open", "-a", "Terminal"],
        "calc": ["open", "-a", "Calculator"],
        "obs": ["open", "-a", "OBS"],
    },
    "Linux": {
        "chrome": ["google-chrome"],
        "explorer": ["xdg-open", "."],
        "terminal": ["x-terminal-emulator"],
        "calc": ["gnome-calculator"],
        "obs": ["obs"],
    },
}

MEDIA_KEYS = {
    "vol_up": "volumeup",
    "vol_down": "volumedown",
    "mute": "volumemute",
    "play_pause": "playpause",
    "next": "nexttrack",
    "prev": "prevtrack",
}


def get_lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def run_power_action(action):
    if action == "lock":
        if OS_NAME == "Windows":
            subprocess.Popen(["rundll32.exe", "user32.dll,LockWorkStation"])
        elif OS_NAME == "Darwin":
            subprocess.Popen(["pmset", "displaysleepnow"])
        else:
            subprocess.Popen(["loginctl", "lock-session"])
    elif action == "sleep":
        if OS_NAME == "Windows":
            subprocess.Popen(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"])
        elif OS_NAME == "Darwin":
            subprocess.Popen(["pmset", "sleepnow"])
        else:
            subprocess.Popen(["systemctl", "suspend"])
    elif action == "restart":
        if OS_NAME == "Windows":
            subprocess.Popen(["shutdown", "/r", "/t", "3"])
        else:
            subprocess.Popen(["shutdown", "-r", "now"])
    elif action == "shutdown":
        if OS_NAME == "Windows":
            subprocess.Popen(["shutdown", "/s", "/t", "3"])
        else:
            subprocess.Popen(["shutdown", "-h", "now"])


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-MobileBox-Token")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def _json(self, code, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors()
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self):
        auth = self.headers.get("Authorization", "")
        header_tok = self.headers.get("X-MobileBox-Token", "")
        if header_tok == TOKEN:
            return True
        if auth.lower().startswith("bearer ") and auth[7:].strip() == TOKEN:
            return True
        return False

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/health":
            w, h = pyautogui.size()
            return self._json(200, {
                "ok": True,
                "name": "MobileBox PC Bridge",
                "os": OS_NAME,
                "host": socket.gethostname(),
                "screen": [w, h],
                "auth_required": True,
            })
        if path == "/screenshot":
            if not self._authorized():
                return self._json(401, {"ok": False, "error": "Invalid pairing PIN"})
            try:
                img = pyautogui.screenshot()
                img.thumbnail((1280, 720))
                buf = io.BytesIO()
                img.convert("RGB").save(buf, format="JPEG", quality=68)
                data = buf.getvalue()
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(data)))
                self._send_cors()
                self.end_headers()
                self.wfile.write(data)
                return
            except Exception as exc:
                return self._json(500, {"ok": False, "error": str(exc)})
        return self._json(404, {"ok": False, "error": "Not found"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path != "/cmd":
            return self._json(404, {"ok": False, "error": "Not found"})
        if not self._authorized():
            return self._json(401, {"ok": False, "error": "Invalid pairing PIN"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(min(length, 65536)).decode("utf-8")
            cmd = json.loads(raw or "{}")
        except Exception:
            return self._json(400, {"ok": False, "error": "Invalid JSON"})

        action = str(cmd.get("action", "")).lower()
        try:
            if action == "ping":
                return self._json(200, {"ok": True, "action": "ping"})
            elif action == "move":
                dx = float(cmd.get("dx", 0))
                dy = float(cmd.get("dy", 0))
                pyautogui.moveRel(dx, dy, duration=0)
            elif action == "click_at":
                w, h = pyautogui.size()
                nx = max(0.0, min(1.0, float(cmd.get("nx", 0.5))))
                ny = max(0.0, min(1.0, float(cmd.get("ny", 0.5))))
                pyautogui.click(int(nx * w), int(ny * h))
            elif action == "click":
                pyautogui.click(button=str(cmd.get("button", "left")))
            elif action == "dblclick":
                pyautogui.doubleClick()
            elif action == "down":
                pyautogui.mouseDown(button=str(cmd.get("button", "left")))
            elif action == "up":
                pyautogui.mouseUp(button=str(cmd.get("button", "left")))
            elif action == "scroll":
                pyautogui.scroll(int(cmd.get("amount", 0)))
            elif action == "text":
                pyautogui.write(str(cmd.get("text", "")), interval=0.01)
            elif action == "key":
                pyautogui.press(str(cmd.get("key", "")))
            elif action == "hotkey":
                keys = [str(k) for k in cmd.get("keys", []) if k]
                if keys:
                    pyautogui.hotkey(*keys)
            elif action == "media":
                mk = MEDIA_KEYS.get(str(cmd.get("name", "")))
                if mk:
                    pyautogui.press(mk)
            elif action == "power":
                run_power_action(str(cmd.get("name", "")))
            elif action == "app":
                app_name = str(cmd.get("name", "")).strip()
                preset = APP_COMMANDS.get(OS_NAME, {}).get(app_name.lower())
                if preset:
                    subprocess.Popen(preset)
                elif OS_NAME == "Windows" and app_name.startswith("https://"):
                    subprocess.Popen(["cmd", "/c", "start", "", app_name])
                else:
                    return self._json(400, {"ok": False, "error": "Unsupported app preset"})
            else:
                return self._json(400, {"ok": False, "error": "Unknown action"})
            return self._json(200, {"ok": True, "action": action})
        except Exception as exc:
            return self._json(500, {"ok": False, "error": str(exc)})

    def log_message(self, fmt, *args):
        print("[MobileBox]", fmt % args)


if __name__ == "__main__":
    ip = get_lan_ip()
    print("=" * 56)
    print("  MobileBox PC Bridge is RUNNING!")
    print(f"  OS          : {OS_NAME} ({socket.gethostname()})")
    print(f"  PC URL      : http://{ip}:{PORT}")
    print(f"  Pairing PIN : {TOKEN}")
    print("  (Enter PC URL & Pairing PIN in Studio AI -> MobileBox)")
    print("  Internet access: cloudflared tunnel --url http://localhost:" + str(PORT))
    print("=" * 56)
    server = ThreadingHTTPServer(("0.0.0.0", PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nStopping MobileBox PC Bridge...")
`;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {}
  }

  function sanitizeHttpUrl(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    try {
      const u = new URL(/^https?:\/\//i.test(str) ? str : 'http://' + str);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href.replace(/\/+$/, '');
    } catch (_) {
      return '';
    }
  }

  function escapeText(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function notify(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
  }

  let cfg = Object.assign({
    host: '',
    token: '',
    mode: 'bridge', // 'bridge' | 'panel'
    sensitivity: 2.2,
    autoRefreshMs: 0
  }, loadJson(STORAGE_KEY, {}));

  let macros = loadJson(MACROS_KEY, null);
  if (!Array.isArray(macros) || !macros.length) macros = DEFAULT_MACROS.slice();

  let connected = false;
  let dragLocked = false;
  let screenshotTimer = null;
  let pendingPower = null;
  let pendingPowerTimer = null;
  let lastMoveSent = 0;
  let accDx = 0;
  let accDy = 0;

  function qs(id) {
    return document.getElementById(id);
  }

  function setStatus(state, label) {
    const pill = qs('mb-status-pill');
    const text = qs('mb-status-text');
    const sideBadge = qs('sidebar-mobilebox-badge');
    if (text) text.textContent = label;
    if (pill) {
      pill.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border ' + (
        state === 'connected'
          ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
          : state === 'panel'
          ? 'bg-sky-500/15 text-sky-200 border-sky-400/40'
          : state === 'error'
          ? 'bg-rose-500/15 text-rose-200 border-rose-400/40'
          : 'bg-slate-800/80 text-slate-300 border-slate-600/50'
      );
    }
    if (sideBadge) {
      sideBadge.textContent = state === 'connected' ? 'ON' : state === 'panel' ? 'WEB' : 'OFF';
      sideBadge.className = 'ml-auto text-[10px] px-1.5 py-0.5 rounded-full font-semibold ' + (
        state === 'connected'
          ? 'bg-emerald-500/20 text-emerald-300'
          : state === 'panel'
          ? 'bg-sky-500/20 text-sky-300'
          : 'bg-slate-700/70 text-slate-300'
      );
    }
  }

  function setLastAction(text, isErr) {
    const el = qs('mb-last-action');
    if (!el) return;
    el.textContent = text;
    el.className = 'text-[11px] truncate ' + (isErr ? 'text-rose-300' : 'text-emerald-300');
  }

  function buildAndroidShareUrl(host) {
    const base = window.location.origin + window.location.pathname;
    const params = new URLSearchParams();
    params.set('tab', 'mobilebox');
    if (host) params.set('host', host);
    return `${base}?${params.toString()}`;
  }

  function updateShareAndWarnings() {
    const host = sanitizeHttpUrl(cfg.host);
    const shareUrl = buildAndroidShareUrl(host);
    const shareInput = qs('mb-share-url');
    const qrImg = qs('mb-qr-img');
    const qrWrap = qs('mb-qr-wrap');
    const directLink = qs('mb-open-direct-link');
    const mixedWarn = qs('mb-mixed-warning');

    if (shareInput) shareInput.value = shareUrl;
    if (directLink) {
      if (host) {
        directLink.href = host;
        directLink.classList.remove('hidden');
      } else {
        directLink.classList.add('hidden');
      }
    }
    if (qrImg && qrWrap) {
      qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${encodeURIComponent(shareUrl)}`;
      qrWrap.classList.remove('hidden');
    }
    if (mixedWarn) {
      const isHttpsPage = window.location.protocol === 'https:';
      const isHttpHost = /^http:\/\//i.test(host) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(host);
      mixedWarn.classList.toggle('hidden', !(isHttpsPage && isHttpHost));
    }
  }

  function syncModeUI() {
    const bridgeBtn = qs('mb-mode-bridge');
    const panelBtn = qs('mb-mode-panel');
    const bridgeView = qs('mb-bridge-screen-wrap');
    const panelView = qs('mb-panel-frame-wrap');
    const isPanel = cfg.mode === 'panel';

    if (bridgeBtn) {
      bridgeBtn.className = 'flex-1 px-3 py-2 rounded-xl text-xs font-semibold border transition ' + (
        !isPanel
          ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
          : 'bg-slate-900/60 border-slate-700/70 text-slate-400 hover:text-slate-200'
      );
    }
    if (panelBtn) {
      panelBtn.className = 'flex-1 px-3 py-2 rounded-xl text-xs font-semibold border transition ' + (
        isPanel
          ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
          : 'bg-slate-900/60 border-slate-700/70 text-slate-400 hover:text-slate-200'
      );
    }
    if (bridgeView) bridgeView.classList.toggle('hidden', isPanel);
    if (panelView) panelView.classList.toggle('hidden', !isPanel);
  }

  function stopScreenshotLoop() {
    if (screenshotTimer) {
      clearInterval(screenshotTimer);
      screenshotTimer = null;
    }
  }

  function startScreenshotLoop() {
    stopScreenshotLoop();
    const ms = Number(cfg.autoRefreshMs) || 0;
    if (connected && cfg.mode === 'bridge' && ms >= 1000) {
      fetchScreenshot();
      screenshotTimer = setInterval(() => {
        if (connected && cfg.mode === 'bridge' && !qs('tab-mobilebox')?.classList.contains('hidden')) {
          fetchScreenshot();
        }
      }, ms);
    }
  }

  async function fetchScreenshot() {
    const host = sanitizeHttpUrl(cfg.host);
    if (!host || !connected) return;
    const img = qs('mb-screen-img');
    const ph = qs('mb-screen-placeholder');
    try {
      const res = await fetch(`${host}/screenshot?ts=${Date.now()}`, {
        headers: cfg.token ? { 'X-MobileBox-Token': cfg.token } : {}
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const prev = img?.dataset.blobUrl;
      const url = URL.createObjectURL(blob);
      if (img) {
        img.src = url;
        img.dataset.blobUrl = url;
        img.classList.remove('hidden');
      }
      if (ph) ph.classList.add('hidden');
      if (prev) URL.revokeObjectURL(prev);
    } catch (err) {
      setLastAction('Screen preview: ' + (err?.message || 'failed'), true);
    }
  }

  async function sendCmd(payload, quiet = false) {
    const host = sanitizeHttpUrl(cfg.host);
    if (!host) {
      setLastAction('ആദ്യം PC Host URL നൽകി Connect ചെയ്യൂ.', true);
      if (!quiet) notify('PC Host URL നൽകി Connect ചെയ്യൂ.', 'warn');
      return false;
    }
    if (cfg.mode === 'panel') {
      setLastAction('Web Panel mode active — use the embedded panel directly.', false);
      return false;
    }
    try {
      const res = await fetch(`${host}/cmd`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cfg.token ? { 'X-MobileBox-Token': cfg.token } : {})
        },
        body: JSON.stringify(payload)
      });
      let data = {};
      try { data = await res.json(); } catch (_) {}
      if (!res.ok || data.ok === false) {
        const msg = data.error || ('HTTP ' + res.status);
        setLastAction(`✕ ${payload.action}: ${msg}`, true);
        if (!quiet && res.status === 401) notify('Pairing PIN ശരിയല്ല!', 'warn');
        return false;
      }
      if (!quiet) {
        setLastAction(`✓ ${payload.action}${payload.key ? ' ' + payload.key : payload.name ? ' ' + payload.name : payload.text ? ' "' + payload.text.slice(0, 18) + '"' : ''}`, false);
      }
      return true;
    } catch (_) {
      setLastAction('✕ PC Bridge-ലേക്ക് കണക്റ്റ് ചെയ്യാനായില്ല.', true);
      if (!quiet) notify('PC Bridge കണക്റ്റ് ചെയ്തിട്ടില്ല. Script റൺ ആണോ എന്ന് പരിശോധിക്കൂ.', 'warn');
      return false;
    }
  }

  async function connectHost() {
    const hostInput = qs('mb-host-input');
    const tokInput = qs('mb-token-input');
    const cleanHost = sanitizeHttpUrl(hostInput ? hostInput.value : cfg.host);
    if (!cleanHost) {
      notify('ശരിയായ PC Host URL നൽകൂ (ഉദാ: http://192.168.1.50:8765).', 'warn');
      setStatus('error', 'Invalid URL');
      return;
    }
    cfg.host = cleanHost;
    cfg.token = String(tokInput ? tokInput.value : cfg.token).trim();
    if (hostInput) hostInput.value = cleanHost;
    saveJson(STORAGE_KEY, cfg);
    updateShareAndWarnings();

    if (cfg.mode === 'panel') {
      connected = true;
      stopScreenshotLoop();
      const iframe = qs('mb-panel-iframe');
      const ph = qs('mb-panel-placeholder');
      if (iframe) {
        iframe.src = cleanHost;
        iframe.classList.remove('hidden');
      }
      if (ph) ph.classList.add('hidden');
      setStatus('panel', 'Web Panel Loaded');
      setLastAction('✓ Web Panel loaded: ' + cleanHost, false);
      notify('Web Panel ലോഡ് ചെയ്തു!', 'ok');
      return;
    }

    setStatus('idle', 'Connecting…');
    try {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), 5000);
      let res;
      try {
        res = await fetch(`${cleanHost}/health`, { signal: ctrl.signal });
      } finally {
        clearTimeout(tid);
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const info = await res.json();
      if (!info || info.ok === false) throw new Error('Invalid health reply');
      connected = true;
      setStatus('connected', `${info.host || 'PC'} (${info.os || 'Connected'})`);
      setLastAction(`✓ Connected to ${info.host || cleanHost}`, false);
      notify('PC വിജയകരമായി കണക്റ്റ് ചെയ്തു!', 'ok');
      const pingOk = await sendCmd({ action: 'ping' }, true);
      if (!pingOk && cfg.token) {
        setStatus('error', 'PIN Mismatch');
        setLastAction('✕ Pairing PIN ശരിയല്ല. PC terminal-ൽ ഉള്ള PIN നൽകൂ.', true);
      } else if (!pingOk) {
        setLastAction('PC കണ്ടെത്തി — Pairing PIN നൽകൂ.', true);
      } else {
        fetchScreenshot();
        startScreenshotLoop();
      }
    } catch (err) {
      connected = false;
      stopScreenshotLoop();
      setStatus('error', 'Unreachable');
      const isHttpsMixed = window.location.protocol === 'https:' && /^http:\/\//i.test(cleanHost);
      const msg = isHttpsMixed
        ? 'HTTPS പേജിൽ നിന്ന് HTTP PC ലിങ്ക് ബ്രൗസർ ബ്ലോക്ക് ചെയ്തു. Cloudflare Tunnel / Tailscale HTTPS ഉപയോഗിക്കൂ.'
        : 'PC കണ്ടെത്താനായില്ല. mobilebox_bridge.py റൺ ആണോ എന്നും ഒരേ Wi-Fi ആണോ എന്നും നോക്കൂ.';
      setLastAction('✕ ' + msg, true);
      notify(msg, 'warn');
    }
  }

  function disconnectHost() {
    connected = false;
    stopScreenshotLoop();
    const iframe = qs('mb-panel-iframe');
    const ph = qs('mb-panel-placeholder');
    if (iframe) { iframe.src = 'about:blank'; iframe.classList.add('hidden'); }
    if (ph) ph.classList.remove('hidden');
    const img = qs('mb-screen-img');
    const sph = qs('mb-screen-placeholder');
    if (img) img.classList.add('hidden');
    if (sph) sph.classList.remove('hidden');
    setStatus('idle', 'Disconnected');
    setLastAction('Disconnected.', false);
  }

  function renderMacros() {
    const grid = qs('mb-macros-grid');
    if (!grid) return;
    grid.innerHTML = macros.map((m) => `
      <div class="relative group">
        <button type="button" data-mb-app="${escapeText(m.cmd)}" class="w-full px-3 py-2.5 rounded-xl bg-studio-card2 hover:bg-cyan-500/15 border border-studio-border hover:border-cyan-400/40 text-xs font-semibold text-slate-100 truncate transition">${escapeText(m.label)}</button>
        ${DEFAULT_MACROS.some((d) => d.id === m.id) ? '' : `<button type="button" data-mb-del-macro="${escapeText(m.id)}" title="Remove" class="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow">×</button>`}
      </div>
    `).join('');
  }

  function bindTouchpad() {
    const pad = qs('mb-touchpad');
    if (!pad) return;
    const pointers = new Map();
    let startTime = 0;
    let movedDist = 0;
    let lastTapTime = 0;
    let twoFingerScrollY = null;

    function flushMove() {
      const now = Date.now();
      if (now - lastMoveSent < 28) return;
      if (Math.abs(accDx) < 0.5 && Math.abs(accDy) < 0.5) return;
      const dx = Math.round(accDx);
      const dy = Math.round(accDy);
      accDx = 0;
      accDy = 0;
      lastMoveSent = now;
      sendCmd({ action: 'move', dx, dy }, true);
    }

    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pad.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        startTime = Date.now();
        movedDist = 0;
        pad.classList.add('border-cyan-400/70');
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        twoFingerScrollY = (pts[0].y + pts[1].y) / 2;
      }
    });

    pad.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      e.preventDefault();
      const prev = pointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointers.size === 1) {
        movedDist += Math.hypot(dx, dy);
        const sens = Number(cfg.sensitivity) || 2.2;
        accDx += dx * sens;
        accDy += dy * sens;
        flushMove();
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const avgY = (pts[0].y + pts[1].y) / 2;
        if (twoFingerScrollY !== null) {
          const sdy = twoFingerScrollY - avgY;
          if (Math.abs(sdy) > 8) {
            sendCmd({ action: 'scroll', amount: Math.round(sdy * 6) }, true);
            twoFingerScrollY = avgY;
          }
        }
      }
    });

    const onUp = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const countBefore = pointers.size;
      pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        pad.classList.remove('border-cyan-400/70');
        twoFingerScrollY = null;
        if (Math.abs(accDx) >= 1 || Math.abs(accDy) >= 1) flushMove();
        const elapsed = Date.now() - startTime;
        if (movedDist < 10 && elapsed < 260) {
          if (countBefore >= 2) {
            sendCmd({ action: 'click', button: 'right' });
          } else {
            const now = Date.now();
            if (now - lastTapTime < 280) {
              sendCmd({ action: 'dblclick' });
              lastTapTime = 0;
            } else {
              sendCmd({ action: 'click', button: 'left' });
              lastTapTime = now;
            }
          }
        }
      }
    };

    pad.addEventListener('pointerup', onUp);
    pad.addEventListener('pointercancel', onUp);
  }

  function handlePowerClick(name, btn) {
    if (name === 'lock') {
      sendCmd({ action: 'power', name: 'lock' });
      return;
    }
    if (pendingPower !== name) {
      pendingPower = name;
      if (pendingPowerTimer) clearTimeout(pendingPowerTimer);
      setLastAction(`Tap "${name}" again to confirm PC ${name}.`, true);
      if (btn) btn.classList.add('ring-2', 'ring-amber-400');
      pendingPowerTimer = setTimeout(() => {
        pendingPower = null;
        if (btn) btn.classList.remove('ring-2', 'ring-amber-400');
      }, 4500);
      return;
    }
    pendingPower = null;
    if (pendingPowerTimer) clearTimeout(pendingPowerTimer);
    if (btn) btn.classList.remove('ring-2', 'ring-amber-400');
    sendCmd({ action: 'power', name });
  }

  function initMobileBox() {
    const tab = qs('tab-mobilebox');
    if (!tab) return;

    // Deep-link host support: ?tab=mobilebox&host=http://192.168.1.50:8765
    try {
      const sp = new URLSearchParams(window.location.search);
      const qHost = sp.get('host');
      if (qHost) {
        const clean = sanitizeHttpUrl(qHost);
        if (clean) {
          cfg.host = clean;
          saveJson(STORAGE_KEY, cfg);
        }
      }
      if (sp.get('mode') === 'panel' || sp.get('mode') === 'bridge') {
        cfg.mode = sp.get('mode');
        saveJson(STORAGE_KEY, cfg);
      }
    } catch (_) {}

    const hostInput = qs('mb-host-input');
    const tokInput = qs('mb-token-input');
    const sensSlider = qs('mb-sens-slider');
    const autoSel = qs('mb-auto-refresh');

    if (hostInput) hostInput.value = cfg.host || '';
    if (tokInput) tokInput.value = cfg.token || '';
    if (sensSlider) sensSlider.value = String(cfg.sensitivity || 2.2);
    if (autoSel) autoSel.value = String(cfg.autoRefreshMs || 0);

    syncModeUI();
    updateShareAndWarnings();
    renderMacros();
    bindTouchpad();

    qs('mb-btn-connect')?.addEventListener('click', connectHost);
    qs('mb-btn-disconnect')?.addEventListener('click', disconnectHost);
    qs('mb-host-input')?.addEventListener('input', () => {
      cfg.host = qs('mb-host-input').value.trim();
      updateShareAndWarnings();
    });
    qs('mb-btn-toggle-tok')?.addEventListener('click', () => {
      const inp = qs('mb-token-input');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    qs('mb-mode-bridge')?.addEventListener('click', () => {
      cfg.mode = 'bridge';
      saveJson(STORAGE_KEY, cfg);
      syncModeUI();
      startScreenshotLoop();
    });
    qs('mb-mode-panel')?.addEventListener('click', () => {
      cfg.mode = 'panel';
      saveJson(STORAGE_KEY, cfg);
      stopScreenshotLoop();
      syncModeUI();
      if (connected && cfg.host) connectHost();
    });
    qs('mb-btn-copy-link')?.addEventListener('click', async () => {
      const val = qs('mb-share-url')?.value || buildAndroidShareUrl(cfg.host);
      try {
        await navigator.clipboard.writeText(val);
        notify('Android കണക്റ്റ് ലിങ്ക് കോപ്പി ചെയ്തു!', 'ok');
      } catch (_) {
        notify('ലിങ്ക് സെലക്ട് ചെയ്ത് കോപ്പി ചെയ്യൂ.', 'warn');
      }
    });
    qs('mb-btn-refresh-screen')?.addEventListener('click', fetchScreenshot);
    qs('mb-auto-refresh')?.addEventListener('change', (e) => {
      cfg.autoRefreshMs = Number(e.target.value) || 0;
      saveJson(STORAGE_KEY, cfg);
      startScreenshotLoop();
    });
    qs('mb-screen-img')?.addEventListener('click', (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      sendCmd({ action: 'click_at', nx, ny });
      setTimeout(fetchScreenshot, 450);
    });
    qs('mb-btn-reload-panel')?.addEventListener('click', () => {
      const iframe = qs('mb-panel-iframe');
      const clean = sanitizeHttpUrl(cfg.host);
      if (iframe && clean) iframe.src = clean;
    });
    qs('mb-btn-fullscreen-panel')?.addEventListener('click', () => {
      const box = qs('mb-panel-frame-wrap');
      if (box && box.requestFullscreen) box.requestFullscreen().catch(() => {});
    });
    qs('mb-sens-slider')?.addEventListener('input', (e) => {
      cfg.sensitivity = Number(e.target.value) || 2.2;
      saveJson(STORAGE_KEY, cfg);
    });

    // Mouse action buttons
    tab.querySelectorAll('[data-mb-click]').forEach((b) => {
      b.addEventListener('click', () => sendCmd({ action: 'click', button: b.dataset.mbClick }));
    });
    tab.querySelectorAll('[data-mb-scroll]').forEach((b) => {
      b.addEventListener('click', () => sendCmd({ action: 'scroll', amount: Number(b.dataset.mbScroll) }));
    });
    qs('mb-btn-drag-lock')?.addEventListener('click', async (e) => {
      dragLocked = !dragLocked;
      e.currentTarget.classList.toggle('bg-amber-500/30', dragLocked);
      e.currentTarget.classList.toggle('border-amber-400/60', dragLocked);
      await sendCmd({ action: dragLocked ? 'down' : 'up', button: 'left' });
    });

    // Keyboard & text sender
    qs('mb-text-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = qs('mb-text-input');
      const txt = inp ? inp.value : '';
      if (!txt) return;
      sendCmd({ action: 'text', text: txt });
      if (inp) inp.value = '';
    });
    tab.querySelectorAll('[data-mb-key]').forEach((b) => {
      b.addEventListener('click', () => sendCmd({ action: 'key', key: b.dataset.mbKey }));
    });
    tab.querySelectorAll('[data-mb-hotkey]').forEach((b) => {
      b.addEventListener('click', () => sendCmd({ action: 'hotkey', keys: b.dataset.mbHotkey.split('+') }));
    });
    tab.querySelectorAll('[data-mb-media]').forEach((b) => {
      b.addEventListener('click', () => sendCmd({ action: 'media', name: b.dataset.mbMedia }));
    });
    tab.querySelectorAll('[data-mb-power]').forEach((b) => {
      b.addEventListener('click', () => handlePowerClick(b.dataset.mbPower, b));
    });

    // Macros
    qs('mb-macros-grid')?.addEventListener('click', (e) => {
      const del = e.target.closest('[data-mb-del-macro]');
      if (del) {
        macros = macros.filter((m) => m.id !== del.dataset.mbDelMacro);
        saveJson(MACROS_KEY, macros);
        renderMacros();
        return;
      }
      const btn = e.target.closest('[data-mb-app]');
      if (btn) sendCmd({ action: 'app', name: btn.dataset.mbApp });
    });
    qs('mb-macro-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const lbl = qs('mb-macro-label')?.value.trim();
      const cmd = qs('mb-macro-cmd')?.value.trim();
      if (!lbl || !cmd) return;
      macros.push({ id: 'm_' + Date.now(), label: lbl, cmd });
      saveJson(MACROS_KEY, macros);
      renderMacros();
      qs('mb-macro-label').value = '';
      qs('mb-macro-cmd').value = '';
      notify('Macro ചേർത്തു!', 'ok');
    });

    // Python PC Bridge Script copy/download
    qs('mb-btn-copy-script')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(BRIDGE_PY_SCRIPT);
        notify('mobilebox_bridge.py കോപ്പി ചെയ്തു!', 'ok');
      } catch (_) {
        notify('സ്ക്രിപ്റ്റ് കോപ്പി ചെയ്യാനായില്ല.', 'warn');
      }
    });
    qs('mb-btn-download-script')?.addEventListener('click', () => {
      const blob = new Blob([BRIDGE_PY_SCRIPT], { type: 'text/x-python;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mobilebox_bridge.py';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('mobilebox_bridge.py ഡൗൺലോഡ് ചെയ്തു!', 'ok');
    });

    // Pause screenshot polling when switching away from MobileBox tab
    window.addEventListener('studio-tab-changed', (ev) => {
      if (ev?.detail?.tab === 'mobilebox') {
        updateShareAndWarnings();
        if (connected && cfg.mode === 'bridge') startScreenshotLoop();
      } else {
        stopScreenshotLoop();
      }
    });

    // Auto-switch if opened with ?tab=mobilebox
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('tab') === 'mobilebox') {
        const navBtn = document.querySelector('.nav-btn[data-tab="mobilebox"]');
        if (navBtn) setTimeout(() => navBtn.click(), 60);
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileBox);
  } else {
    initMobileBox();
  }
})();
