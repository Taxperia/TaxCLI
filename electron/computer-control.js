const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");
const { assessAction, isPrivateWindow } = require("./computer-policy");

// Authorization broker for the built-in computer-control MCP server. The MCP
// server (PowerShell) asks this broker before every action over a per-session
// named pipe; nothing runs unless TaxCLI is up, the feature is enabled, the
// capability is granted, the kill switch is off and (when required) the user
// approved the action. Each run gets its own token, so an agent loses access the
// moment its run ends and every approval card can show the task it belongs to.

const CAPABILITIES = Object.freeze({
  screen: { label: "Ekranı görme", detail: "Ekran görüntüsü ve ekran bilgisi", risk: "medium" },
  windows: { label: "Pencere yönetimi", detail: "Pencereleri listeleme ve öne getirme", risk: "low" },
  mouse: { label: "Fare", detail: "Tıklama, sürükleme, kaydırma", risk: "high" },
  keyboard: { label: "Klavye", detail: "Metin yazma ve kısayol gönderme", risk: "high" },
  clipboard: { label: "Pano", detail: "Panoyu okuma ve yazma", risk: "high" },
  apps: { label: "Uygulama ve bağlantı açma", detail: "İzinli uygulamalar ve https adresleri", risk: "medium" }
});

const TOOL_CAPABILITY = Object.freeze({
  screenshot: "screen", screen_info: "screen",
  list_windows: "windows", focus_window: "windows",
  mouse_click: "mouse", mouse_move: "mouse", mouse_scroll: "mouse", mouse_drag: "mouse",
  type_text: "keyboard", key_press: "keyboard",
  clipboard_get: "clipboard", clipboard_set: "clipboard",
  open_url: "apps", launch_app: "apps",
  wait: null
});

// Observation-only tools never prompt; everything that changes state or reads the clipboard does.
const NO_APPROVAL = new Set(["screenshot", "screen_info", "list_windows", "wait"]);
const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  requireApproval: true,
  allowMessaging: false,
  capabilities: { screen: true, windows: true, mouse: false, keyboard: false, clipboard: false, apps: false }
});
const MAX_ACTIONS_PER_MINUTE = 90;
const APPROVAL_TIMEOUT_MS = 60000;
const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_LOG_BYTES = 1024 * 1024;

function normalizeSettings(value = {}) {
  const capabilities = {};
  for (const key of Object.keys(CAPABILITIES)) {
    capabilities[key] = typeof value?.capabilities?.[key] === "boolean" ? value.capabilities[key] : DEFAULT_SETTINGS.capabilities[key];
  }
  return {
    enabled: value?.enabled === true,
    requireApproval: value?.requireApproval !== false,
    allowMessaging: value?.allowMessaging === true,
    capabilities
  };
}

function clip(text, max = 120) {
  const value = String(text || "").replace(/[\r\n\t]+/g, " ").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function windowInfo(value) {
  return {
    process: String(value?.process || "").slice(0, 120),
    title: String(value?.title || "").slice(0, 2000),
    element: clip(value?.element, 120)
  };
}

/** Everything the action will do, unabridged, for the approval card. */
function describeArgs(tool, args) {
  if (tool === "type_text" || tool === "clipboard_set") return String(args.text || "");
  if (tool === "open_url") return String(args.url || "");
  if (tool === "key_press") return String(args.keys || "");
  return "";
}

class ComputerControlBroker {
  constructor({ dataRoot, scriptPath, powershellPath = "powershell.exe", requestApproval = async () => false, onAudit = null, onChange = null, now = () => Date.now() } = {}) {
    if (!dataRoot) throw new Error("Bilgisayar kontrolü veri klasörü gerekli.");
    this.dataRoot = dataRoot;
    this.scriptPath = scriptPath;
    this.powershellPath = powershellPath;
    this.requestApproval = requestApproval;
    this.onAudit = onAudit;
    this.onChange = onChange;
    this.now = now;
    this.settings = normalizeSettings(DEFAULT_SETTINGS);
    this.stopped = false;
    this.server = null;
    this.pipeName = "";
    this.sessions = new Map();
    this.approvalPending = null;
    this.logQueue = Promise.resolve();
    this.recent = [];
    this.actionTimes = [];
    this.loaded = false;
  }

  settingsPath() { return path.join(this.dataRoot, "settings.json"); }
  logPath() { return path.join(this.dataRoot, "actions.jsonl"); }

  async load() {
    if (this.loaded) return this.settings;
    this.loaded = true;
    try {
      const stored = JSON.parse(await fs.readFile(this.settingsPath(), "utf8"));
      // Loosened rules last only until TaxCLI closes: the file is writable by other
      // programs, so it can never switch approvals off or open messaging apps.
      this.settings = normalizeSettings({ ...stored, requireApproval: true, allowMessaging: false });
      this.stopped = stored?.stopped === true;
    } catch { this.settings = normalizeSettings(DEFAULT_SETTINGS); }
    try {
      const lines = (await fs.readFile(this.logPath(), "utf8")).trim().split(/\r?\n/).slice(-40);
      this.recent = lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
    } catch { this.recent = []; }
    return this.settings;
  }

  async update(next) {
    await this.load();
    const before = this.settings.enabled;
    const patch = Object.fromEntries(Object.entries(next || {}).filter(([, value]) => value !== undefined));
    this.settings = normalizeSettings({ ...this.settings, ...patch, capabilities: { ...this.settings.capabilities, ...(patch.capabilities || {}) } });
    // Turning the feature on (again) is an explicit resume after a kill switch.
    if (this.settings.enabled && (!before || next?.resume)) this.stopped = false;
    if (!this.settings.enabled) this.sessions.clear();
    this.approvalPending?.abort();
    await this.persist();
    await this.onAudit?.("computer-control.settings", { enabled: this.settings.enabled, requireApproval: this.settings.requireApproval, allowMessaging: this.settings.allowMessaging, capabilities: Object.keys(this.settings.capabilities).filter((key) => this.settings.capabilities[key]) });
    this.onChange?.(this.status());
    return this.status();
  }

  async persist() {
    const { enabled, capabilities } = this.settings;
    await fs.mkdir(this.dataRoot, { recursive: true });
    await fs.writeFile(this.settingsPath(), JSON.stringify({ enabled, capabilities, stopped: this.stopped }, null, 2));
  }

  enabledCapabilities() {
    return Object.keys(this.settings.capabilities).filter((key) => this.settings.capabilities[key]);
  }

  status() {
    return {
      enabled: this.settings.enabled,
      stopped: this.stopped,
      requireApproval: this.settings.requireApproval,
      allowMessaging: this.settings.allowMessaging,
      capabilities: { ...this.settings.capabilities },
      catalog: CAPABILITIES,
      listening: Boolean(this.server?.listening),
      recent: this.recent.slice(0, 40)
    };
  }

  /** Kill switch: deny everything until the user re-enables from settings. Returns the runs that had access. */
  emergencyStop(source = "user") {
    this.stopped = true;
    const runIds = [...this.sessions.values()].map((item) => item.runId).filter(Boolean);
    this.sessions.clear();
    this.approvalPending?.abort();
    this.persist().catch(() => {});
    this.record({ tool: "kill-switch", summary: `Acil durdurma (${source})`, allowed: false, reason: "Kullanıcı tüm bilgisayar kontrolü eylemlerini durdurdu." });
    this.onChange?.(this.status());
    return runIds;
  }

  async start() {
    await this.load();
    if (this.server?.listening) return;
    this.pipeName = `taxcli-computer-${process.pid}-${crypto.randomBytes(8).toString("hex")}`;
    this.server = net.createServer((socket) => this.handleConnection(socket));
    this.server.maxConnections = 4;
    await new Promise((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(process.platform === "win32" ? `\\\\.\\pipe\\${this.pipeName}` : path.join(this.dataRoot, `${this.pipeName}.sock`), () => {
        this.server.off("error", reject);
        resolve();
      });
    });
  }

  async close() {
    const server = this.server;
    this.server = null;
    if (server) await new Promise((resolve) => server.close(() => resolve()));
  }

  handleConnection(socket) {
    socket.setEncoding("utf8");
    socket.setTimeout(APPROVAL_TIMEOUT_MS + 10000, () => socket.destroy());
    let buffer = "";
    let handled = false;
    socket.on("data", async (chunk) => {
      buffer += chunk;
      if (handled) return;
      if (buffer.length > MAX_REQUEST_BYTES) { socket.destroy(); return; }
      const newline = buffer.indexOf("\n");
      if (newline < 0) return;
      handled = true;
      let decision;
      try {
        decision = await this.authorize(JSON.parse(buffer.slice(0, newline)));
      } catch {
        decision = { allow: false, reason: "Geçersiz istek." };
      }
      if (!socket.destroyed) socket.end(`${JSON.stringify(decision)}\n`);
    });
    socket.on("error", () => {});
  }

  sessionFor(candidate) {
    const given = Buffer.from(String(candidate || ""), "utf8");
    for (const [token, item] of this.sessions) {
      const expected = Buffer.from(token, "utf8");
      if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) return item;
    }
    return null;
  }

  async authorize(request) {
    await this.load();
    const tool = String(request?.tool || "");
    const args = request?.args && typeof request.args === "object" && !Array.isArray(request.args) ? request.args : {};
    const foreground = windowInfo(request?.foreground);
    const targets = (Array.isArray(request?.targets) ? request.targets : []).slice(0, 4).map(windowInfo);
    const text = typeof args.text === "string" ? args.text : null;
    // Typed text can be personal, so the log keeps only its length.
    const logged = {
      tool,
      summary: text === null ? clip(request?.summary || tool, 200) : `${tool === "clipboard_set" ? "Panoya yaz" : "Metin yaz"} (${text.length} karakter)`,
      foreground: { process: clip(foreground.process, 60), title: isPrivateWindow(foreground) ? "gizli pencere" : clip(foreground.title, 90) }
    };
    const deny = (reason) => this.record({ ...logged, allowed: false, reason });
    const session = this.sessionFor(request?.token);
    const blocked = () => {
      if (!this.settings.enabled) return "Bilgisayar kontrolü TaxCLI ayarlarında kapalı.";
      if (this.stopped) return "Acil durdurma etkin. Ayarlar → Bilgisayar kontrolü bölümünden yeniden başlatın.";
      if (!session || !this.sessionFor(request?.token)) return "Kimliği doğrulanmamış veya süresi dolmuş istek.";
      const capability = TOOL_CAPABILITY[tool];
      if (capability && !this.settings.capabilities[capability]) return `"${CAPABILITIES[capability].label}" izni kapalı.`;
      return "";
    };
    if (!Object.prototype.hasOwnProperty.call(TOOL_CAPABILITY, tool)) return deny("Bilinmeyen araç.");
    const refusal = blocked();
    if (refusal) return deny(refusal);
    const allowMessaging = this.settings.allowMessaging;
    const policy = assessAction({ tool, args, foreground, targets, allowMessaging });
    if (policy.level === "deny") return deny(policy.reason);
    const now = this.now();
    this.actionTimes = this.actionTimes.filter((time) => now - time < 60000);
    if (this.actionTimes.length >= MAX_ACTIONS_PER_MINUTE) return deny("Dakikalık eylem sınırı aşıldı.");
    this.actionTimes.push(now);
    if (policy.level === "confirm" || (this.settings.requireApproval && !NO_APPROVAL.has(tool))) {
      // One card at a time, so a click can never land on a card that just replaced another.
      if (this.approvalPending) return deny("Başka bir eylem onay bekliyor; birazdan tekrar dene.");
      const controller = new AbortController();
      this.approvalPending = controller;
      const timer = setTimeout(() => controller.abort(), APPROVAL_TIMEOUT_MS);
      let approved = false;
      try {
        approved = await Promise.race([
          this.requestApproval({
            tool, summary: logged.summary, detail: describeArgs(tool, args), warning: policy.warning || "", task: session.task,
            foreground: { process: clip(foreground.process, 60), title: clip(foreground.title, 90) },
            target: targets.map((item) => [item.element && `“${item.element}”`, clip(item.title, 90), item.process].filter(Boolean).join(" · ")).join(" → "),
            capability: TOOL_CAPABILITY[tool]
          }, controller.signal),
          new Promise((resolve) => controller.signal.addEventListener("abort", () => resolve(false), { once: true }))
        ]);
      } catch { approved = false; } finally {
        clearTimeout(timer);
        this.approvalPending = null;
      }
      const revoked = blocked();
      if (revoked) return deny(revoked);
      if (approved !== true) return deny("Kullanıcı eylemi onaylamadı.");
    }
    const decision = this.record({ ...logged, allowed: true, reason: "" });
    if (["screenshot", "list_windows", "screen_info"].includes(tool)) {
      decision.mask = (Array.isArray(request?.windows) ? request.windows : []).slice(0, 500)
        .filter((item) => isPrivateWindow(windowInfo(item), { allowMessaging }))
        .map((item) => String(item.hwnd));
    }
    return decision;
  }

  record(entry) {
    const item = { at: new Date(this.now()).toISOString(), ...entry };
    this.recent.unshift(item);
    this.recent = this.recent.slice(0, 40);
    this.logQueue = this.logQueue
      .then(async () => {
        await fs.mkdir(this.dataRoot, { recursive: true });
        const size = (await fs.stat(this.logPath()).catch(() => null))?.size || 0;
        if (size > MAX_LOG_BYTES) await fs.rename(this.logPath(), `${this.logPath()}.1`);
        await fs.appendFile(this.logPath(), `${JSON.stringify(item)}\n`);
      })
      .catch(() => {});
    this.onChange?.(this.status());
    return { allow: entry.allowed === true, reason: entry.reason || "" };
  }

  /** MCP server definition for one run, or null when nothing may run. Call endRun when the run finishes. */
  mcpServer({ runId = "", task = "" } = {}) {
    if (!this.settings.enabled || this.stopped || !this.server?.listening || !this.scriptPath) return null;
    const capabilities = this.enabledCapabilities();
    if (!capabilities.length) return null;
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(token, { runId: String(runId), task: clip(task, 400) });
    return {
      name: "taxcli_computer",
      command: this.powershellPath,
      args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.scriptPath, "-Pipe", this.pipeName, "-Token", token, "-Capabilities", capabilities.join(",")]
    };
  }

  endRun(runId) {
    for (const [token, item] of this.sessions) if (item.runId === String(runId)) this.sessions.delete(token);
  }
}

module.exports = { ComputerControlBroker, CAPABILITIES, TOOL_CAPABILITY, normalizeSettings };
