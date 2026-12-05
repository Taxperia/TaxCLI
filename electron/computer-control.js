const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");

// Authorization broker for the built-in computer-control MCP server. The MCP
// server (PowerShell) asks this broker before every action over a per-session
// named pipe; nothing runs unless TaxCLI is up, the feature is enabled, the
// capability is granted, the kill switch is off and (when required) the user
// approved the action.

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
const INPUT_TOOLS = new Set(["mouse_click", "mouse_move", "mouse_scroll", "mouse_drag", "type_text", "key_press", "clipboard_set", "focus_window", "screenshot"]);
const SENSITIVE_PROCESSES = new Set(["keepass", "keepassxc", "1password", "bitwarden", "lastpass", "dashlane", "enpass", "nordpass", "proton pass", "credentialuibroker", "consent", "lockapp", "logonui", "securityhealthhost", "windowssecurity"]);
const SENSITIVE_TITLE = /(şifre|parola|password|passcode|kimlik bilgi|credential|güvenlik kodu|security code|kredi kartı|credit card|iban)/i;
const DEFAULT_SETTINGS = Object.freeze({
  enabled: false,
  requireApproval: true,
  capabilities: { screen: true, windows: true, mouse: false, keyboard: false, clipboard: false, apps: false }
});
const MAX_ACTIONS_PER_MINUTE = 90;
const APPROVAL_TIMEOUT_MS = 60000;

function normalizeSettings(value = {}) {
  const capabilities = {};
  for (const key of Object.keys(CAPABILITIES)) {
    capabilities[key] = typeof value?.capabilities?.[key] === "boolean" ? value.capabilities[key] : DEFAULT_SETTINGS.capabilities[key];
  }
  return {
    enabled: value?.enabled === true,
    requireApproval: value?.requireApproval !== false,
    capabilities
  };
}

function clip(text, max = 120) {
  const value = String(text || "").replace(/[\r\n\t]+/g, " ").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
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
    this.token = "";
    this.recent = [];
    this.actionTimes = [];
    this.loaded = false;
  }

  settingsPath() { return path.join(this.dataRoot, "settings.json"); }
  logPath() { return path.join(this.dataRoot, "actions.jsonl"); }

  async load() {
    if (this.loaded) return this.settings;
    this.loaded = true;
    try { this.settings = normalizeSettings(JSON.parse(await fs.readFile(this.settingsPath(), "utf8"))); } catch { this.settings = normalizeSettings(DEFAULT_SETTINGS); }
    try {
      const lines = (await fs.readFile(this.logPath(), "utf8")).trim().split(/\r?\n/).slice(-40);
      this.recent = lines.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean).reverse();
    } catch { this.recent = []; }
    return this.settings;
  }

  async update(next) {
    await this.load();
    const before = this.settings.enabled;
    this.settings = normalizeSettings({ ...this.settings, ...next, capabilities: { ...this.settings.capabilities, ...(next?.capabilities || {}) } });
    // Turning the feature on (again) is an explicit resume after a kill switch.
    if (this.settings.enabled && (!before || next?.resume)) this.stopped = false;
    await fs.mkdir(this.dataRoot, { recursive: true });
    await fs.writeFile(this.settingsPath(), JSON.stringify(this.settings, null, 2));
    await this.onAudit?.("computer-control.settings", { enabled: this.settings.enabled, requireApproval: this.settings.requireApproval, capabilities: Object.keys(this.settings.capabilities).filter((key) => this.settings.capabilities[key]) });
    this.onChange?.(this.status());
    return this.status();
  }

  enabledCapabilities() {
    return Object.keys(this.settings.capabilities).filter((key) => this.settings.capabilities[key]);
  }

  status() {
    return {
      enabled: this.settings.enabled,
      stopped: this.stopped,
      requireApproval: this.settings.requireApproval,
      capabilities: { ...this.settings.capabilities },
      catalog: CAPABILITIES,
      listening: Boolean(this.server?.listening),
      recent: this.recent.slice(0, 40)
    };
  }

  /** Kill switch: deny everything until the user re-enables from settings. */
  emergencyStop(source = "user") {
    this.stopped = true;
    this.record({ tool: "kill-switch", summary: `Acil durdurma (${source})`, allowed: false, reason: "Kullanıcı tüm bilgisayar kontrolü eylemlerini durdurdu." });
    this.onChange?.(this.status());
  }

  async start() {
    await this.load();
    if (this.server?.listening) return;
    this.pipeName = `taxcli-computer-${process.pid}-${crypto.randomBytes(8).toString("hex")}`;
    this.token = crypto.randomBytes(32).toString("hex");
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
      if (buffer.length > 16384) { socket.destroy(); return; }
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

  tokenMatches(candidate) {
    const expected = Buffer.from(this.token || "", "utf8");
    const given = Buffer.from(String(candidate || ""), "utf8");
    return expected.length > 0 && expected.length === given.length && crypto.timingSafeEqual(expected, given);
  }

  async authorize(request) {
    await this.load();
    const tool = String(request?.tool || "");
    const summary = clip(request?.summary || tool, 200);
    const foreground = { process: clip(request?.foreground?.process, 60), title: clip(request?.foreground?.title, 90) };
    const deny = (reason) => this.record({ tool, summary, foreground, allowed: false, reason });
    if (!this.tokenMatches(request?.token)) return deny("Kimliği doğrulanmamış istek.");
    if (!Object.prototype.hasOwnProperty.call(TOOL_CAPABILITY, tool)) return deny("Bilinmeyen araç.");
    if (!this.settings.enabled) return deny("Bilgisayar kontrolü TaxCLI ayarlarında kapalı.");
    if (this.stopped) return deny("Acil durdurma etkin. Ayarlar → Bilgisayar kontrolü bölümünden yeniden başlatın.");
    const capability = TOOL_CAPABILITY[tool];
    if (capability && !this.settings.capabilities[capability]) return deny(`"${CAPABILITIES[capability].label}" izni kapalı.`);
    if (INPUT_TOOLS.has(tool) && SENSITIVE_PROCESSES.has(foreground.process.toLowerCase())) return deny(`Hassas uygulama (${foreground.process}) odaktayken bu eylem engellenir.`);
    if (["type_text", "key_press", "clipboard_set"].includes(tool) && SENSITIVE_TITLE.test(foreground.title)) return deny("Parola veya ödeme bilgisi isteyen bir pencere odakta; yazma eylemleri engellendi. Bu adımı kendiniz yapın.");
    const now = this.now();
    this.actionTimes = this.actionTimes.filter((time) => now - time < 60000);
    if (this.actionTimes.length >= MAX_ACTIONS_PER_MINUTE) return deny("Dakikalık eylem sınırı aşıldı.");
    this.actionTimes.push(now);
    if (this.settings.requireApproval && !NO_APPROVAL.has(tool)) {
      let approved = false;
      let timer = null;
      try {
        approved = await Promise.race([
          this.requestApproval({ tool, summary, foreground, capability }),
          new Promise((resolve) => { timer = setTimeout(() => resolve(false), APPROVAL_TIMEOUT_MS); })
        ]);
      } catch { approved = false; } finally { clearTimeout(timer); }
      if (this.stopped) return deny("Acil durdurma etkin.");
      if (approved !== true) return deny("Kullanıcı eylemi onaylamadı.");
    }
    return this.record({ tool, summary, foreground, allowed: true, reason: "" });
  }

  record(entry) {
    const item = { at: new Date(this.now()).toISOString(), ...entry };
    this.recent.unshift(item);
    this.recent = this.recent.slice(0, 40);
    fs.mkdir(this.dataRoot, { recursive: true })
      .then(() => fs.appendFile(this.logPath(), `${JSON.stringify(item)}\n`))
      .catch(() => {});
    this.onChange?.(this.status());
    return { allow: entry.allowed === true, reason: entry.reason || "" };
  }

  /** MCP server definition handed to CLIs, or null when nothing may run. */
  mcpServer() {
    if (!this.settings.enabled || this.stopped || !this.server?.listening || !this.scriptPath) return null;
    const capabilities = this.enabledCapabilities();
    if (!capabilities.length) return null;
    return {
      name: "taxcli_computer",
      command: this.powershellPath,
      args: ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", this.scriptPath, "-Pipe", this.pipeName, "-Token", this.token, "-Capabilities", capabilities.join(",")]
    };
  }
}

module.exports = { ComputerControlBroker, CAPABILITIES, TOOL_CAPABILITY, normalizeSettings, SENSITIVE_TITLE };
