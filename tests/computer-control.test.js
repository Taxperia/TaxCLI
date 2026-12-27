const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");
const { ComputerControlBroker, normalizeSettings } = require("../electron/computer-control");
const policy = require("../electron/computer-policy");

const scriptPath = path.join(__dirname, "..", "electron", "computer-control", "taxcli-computer-mcp.ps1");

function mcpClient(server) {
  const child = spawn(server.command, server.args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const pending = new Map();
  let nextId = 1;
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    pending.get(message.id)?.(message);
    pending.delete(message.id);
  });
  return {
    child,
    stderr: () => stderr,
    call(method, params = {}) {
      const id = nextId++;
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout ${method}: ${stderr}`)), 45000);
        pending.set(id, (message) => { clearTimeout(timer); resolve(message); });
      });
    }
  };
}

test("settings default to off with only observation capabilities", () => {
  const settings = normalizeSettings({});
  assert.equal(settings.enabled, false);
  assert.equal(settings.requireApproval, true);
  assert.deepEqual(Object.keys(settings.capabilities).filter((key) => settings.capabilities[key]), ["screen", "windows"]);
});

test("the MCP script is UTF-8 with BOM so Windows PowerShell keeps Turkish text", async () => {
  const bytes = await fs.readFile(scriptPath);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
});

test("broker enforces token, enable switch, capabilities, blocklist, approval and kill switch", async (t) => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-computer-"));
  t.after(() => fs.rm(dataRoot, { recursive: true, force: true }));
  let approve = true;
  const approvals = [];
  const broker = new ComputerControlBroker({ dataRoot, scriptPath, requestApproval: async (request) => { approvals.push(request.tool); return approve; } });
  await broker.load();
  let token = "t".repeat(64);
  broker.sessions.set(token, { runId: "run-1", task: "Not al" });
  const ask = (tool, extra = {}) => broker.authorize({ token, tool, summary: tool, args: { text: "merhaba", keys: "enter" }, foreground: { process: "notepad", title: "Not Defteri" }, targets: [{ process: "notepad", title: "Not Defteri" }], ...extra });

  assert.equal((await broker.authorize({ token: "wrong", tool: "screenshot" })).allow, false);
  assert.match((await ask("screenshot")).reason, /kapalı/);
  await broker.update({ enabled: true, capabilities: { keyboard: true } });
  assert.equal((await ask("screenshot")).allow, true, "observation needs no approval");
  assert.deepEqual(approvals, []);
  assert.match((await ask("mouse_click")).reason, /Fare/);
  assert.equal((await ask("type_text")).allow, true);
  assert.deepEqual(approvals, ["type_text"]);
  approve = false;
  assert.match((await ask("key_press")).reason, /onaylamadı/);
  approve = true;
  assert.match((await ask("type_text", { foreground: { process: "KeePassXC", title: "db" } })).reason, /kimlik bilgisi/);
  assert.match((await ask("type_text", { foreground: { process: "chrome", title: "Giriş - Şifre" } })).reason, /Parola|kimlik/);
  assert.deepEqual(broker.emergencyStop("test"), ["run-1"], "the kill switch reports which agents to stop");
  assert.match((await ask("screenshot")).reason, /Acil durdurma/);
  assert.equal(broker.mcpServer(), null, "no MCP server is handed out after the kill switch");
  await broker.update({ enabled: true, resume: true });
  assert.match((await ask("screenshot")).reason, /Kimliği/, "a run stopped by the kill switch never regains access");
  token = "n".repeat(64);
  broker.sessions.set(token, { runId: "run-2", task: "" });
  assert.equal((await ask("screenshot")).allow, true);
  await broker.logQueue;
  const log = (await fs.readFile(path.join(dataRoot, "actions.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(log.some((entry) => entry.tool === "kill-switch"));
  assert.ok(log.every((entry) => !("token" in entry)));
});

async function openBroker(t, options = {}) {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-computer-"));
  const broker = new ComputerControlBroker({ dataRoot, scriptPath, ...options });
  t.after(async () => { await broker.logQueue; await fs.rm(dataRoot, { recursive: true, force: true }); });
  await broker.update({ enabled: true, capabilities: { mouse: true, keyboard: true, clipboard: true, apps: true } });
  broker.sessions.set("token", { runId: "run", task: "Notu kaydet" });
  const ask = (tool, args = {}, extra = {}) => broker.authorize({ token: "token", tool, args, summary: tool, foreground: { process: "notepad", title: "Not" }, targets: [{ process: "notepad", title: "Not" }], ...extra });
  return { broker, dataRoot, ask };
}

test("partial setting updates keep the other settings", async (t) => {
  const { broker } = await openBroker(t);
  await broker.update({ enabled: undefined, requireApproval: undefined, capabilities: { mouse: false } });
  assert.equal(broker.status().enabled, true);
  await broker.update({ requireApproval: false, enabled: undefined });
  assert.equal(broker.status().enabled, true);
  assert.equal(broker.status().requireApproval, false);
});

test("loosened rules end with the session and the kill switch survives a restart", async (t) => {
  const { broker, dataRoot } = await openBroker(t);
  await broker.update({ requireApproval: false, allowMessaging: true });
  await fs.writeFile(path.join(dataRoot, "settings.json"), JSON.stringify({ enabled: true, requireApproval: false, allowMessaging: true, stopped: true }));
  const next = new ComputerControlBroker({ dataRoot, scriptPath });
  await next.load();
  assert.equal(next.status().requireApproval, true);
  assert.equal(next.status().allowMessaging, false);
  assert.equal(next.status().stopped, true);
});

test("risky actions ask even when per-action approval is off, and forbidden ones never reach the user", async (t) => {
  const cards = [];
  const { broker, ask } = await openBroker(t, { requestApproval: async (request) => { cards.push(request); return true; } });
  await broker.update({ requireApproval: false });
  assert.equal((await ask("type_text", { text: "merhaba" })).allow, true);
  assert.equal(cards.length, 0);
  const long = `${"a".repeat(500)}\nson satır`;
  assert.equal((await ask("type_text", { text: long })).allow, true);
  assert.equal(cards[0].detail, long, "the card receives the whole text");
  assert.equal(cards[0].task, "Notu kaydet");
  assert.equal((await ask("key_press", { keys: "shift+delete" })).allow, false);
  assert.equal((await ask("open_url", { url: "https://www.bet365.com" })).allow, false);
  assert.equal(cards.length, 1);
  await broker.update({ allowMessaging: true });
  assert.equal((await ask("key_press", { keys: "enter" }, { foreground: { process: "WhatsApp", title: "WhatsApp" } })).allow, true);
  assert.equal(cards.length, 2, "messaging always asks");
});

test("revoking access while a card is open denies the action, and only one card opens at a time", async (t) => {
  let release;
  const { broker, ask } = await openBroker(t, { requestApproval: () => new Promise((resolve) => { release = resolve; }) });
  const first = ask("type_text", { text: "a" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match((await ask("type_text", { text: "b" })).reason, /onay bekliyor/);
  broker.endRun("run");
  release(true);
  assert.equal((await first).allow, false);
});

test("the log never stores typed text and private windows are masked in screenshots", async (t) => {
  const { broker, dataRoot, ask } = await openBroker(t, { requestApproval: async () => true });
  await ask("type_text", { text: "çok özel metin" });
  const shot = await ask("screenshot", {}, { windows: [
    { hwnd: 1, process: "WhatsApp.Root", title: "WhatsApp" }, { hwnd: 2, process: "notepad", title: "Not" },
    { hwnd: 3, process: "chrome", title: "İnternet Bankacılığı - Google Chrome" }, { hwnd: 4, process: "KeePassXC", title: "db" }
  ] });
  assert.deepEqual(shot.mask, ["1", "3", "4"]);
  await broker.logQueue;
  assert.doesNotMatch(await fs.readFile(path.join(dataRoot, "actions.jsonl"), "utf8"), /özel metin/);
});

test("policy blocks deletion, terminals, payments, betting and unknown targets", () => {
  const level = (tool, args, foreground = { process: "chrome", title: "Sayfa" }, targets = [foreground], allowMessaging = false) => policy.assessAction({ tool, args, foreground, targets, allowMessaging }).level;
  const denied = [
    ["key_press", { keys: "win+r" }], ["key_press", { keys: "Delete" }, { process: "explorer", title: "Belgeler" }],
    ["type_text", { text: "rm -rf /" }], ["type_text", { text: "del C:\\x" }], ["type_text", { text: "C:\\Users\\a\\.ssh\\id_rsa" }],
    ["type_text", { text: "dir" }, { process: "WindowsTerminal", title: "PowerShell" }],
    ["type_text", { text: "a" }, { process: "", title: "" }], ["type_text", { text: "a" }, { process: "chrome", title: `${"x".repeat(300)} KREDİ KARTI` }],
    ["type_text", { text: "a" }, { process: "chrome", title: "Oturum Aç" }], ["type_text", { text: "1xbet.com" }],
    ["type_text", { text: "selam" }, { process: "chrome", title: "(3) WhatsApp - Google Chrome" }], ["type_text", { text: "selam" }, { process: "Discord", title: "#genel" }],
    ["mouse_click", {}, { process: "TaxCLI", title: "TaxCLI" }], ["mouse_drag", {}, { process: "explorer", title: "Belgeler" }],
    ["open_url", { url: "http://example.com" }], ["open_url", { url: "https://a:b@example.com" }], ["open_url", { url: "https://web.whatsapp.com/send?phone=1" }]
  ];
  for (const [tool, args, window] of denied) assert.equal(level(tool, args, window), "deny", `${tool} ${JSON.stringify(args)} ${JSON.stringify(window || "")}`);
  const front = { process: "notepad", title: "Not" };
  assert.equal(level("mouse_click", {}, front, [{ process: "KeePass", title: "db" }]), "deny", "the window under the cursor counts, not only the focused one");
  assert.equal(level("mouse_click", {}, front, [{ process: "chrome", title: "Mağaza", element: "Satın Al" }]), "deny");
  assert.equal(level("mouse_click", {}, front, [{ process: "explorer", title: "Belgeler", element: "Sil" }]), "deny");
  assert.equal(level("mouse_click", {}, front, [{ process: "chrome", title: "Form", element: "Gönder" }]), "confirm");
  assert.equal(level("clipboard_get", {}), "confirm");
  assert.equal(level("open_url", { url: "https://github.com/Taxperia" }), "normal");
  assert.equal(level("type_text", { text: "diyabet hakkında bilgi" }), "normal");
  for (const host of ["betterstack.com", "alphabet.com", "beta.example.com", "elbet.com", "diyabet.org"]) assert.equal(policy.classifyHost(host), "", host);
});

test("the approval card can reach its IPC handlers although it is not the main window", async () => {
  const main = await fs.readFile(path.join(__dirname, "../electron/main.js"), "utf8");
  assert.match(main, /originalIpcHandle\("computer-approval:get"/);
  assert.match(main, /originalIpcHandle\("computer-approval:decide"/);
});

test("PowerShell MCP server lists granted tools and routes every call through TaxCLI", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-computer-"));
  let approve = false;
  const broker = new ComputerControlBroker({ dataRoot, scriptPath, requestApproval: async () => approve });
  await broker.update({ enabled: true, capabilities: { screen: true, windows: true } });
  await broker.start();
  const server = broker.mcpServer({ runId: "windows-test" });
  assert.equal(server.name, "taxcli_computer");
  const client = mcpClient(server);
  t.after(async () => { client.child.kill(); await broker.close(); await fs.rm(dataRoot, { recursive: true, force: true }); });

  const init = await client.call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(init.result.serverInfo.name, "taxcli-computer");
  const tools = (await client.call("tools/list")).result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(tools, ["focus_window", "list_windows", "screen_info", "screenshot", "wait"]);

  const info = await client.call("tools/call", { name: "screen_info", arguments: {} });
  assert.match(info.result.content[0].text, /Sanal ekran: \d+x\d+/);
  const shot = await client.call("tools/call", { name: "screenshot", arguments: {} });
  assert.equal(shot.result.content[0].type, "image");
  assert.equal(shot.result.content[0].mimeType, "image/jpeg");
  assert.ok(Buffer.from(shot.result.content[0].data, "base64").subarray(0, 2).equals(Buffer.from([0xff, 0xd8])));

  const notGranted = await client.call("tools/call", { name: "mouse_click", arguments: { x: 1, y: 1 } });
  assert.equal(notGranted.result.isError, true);
  assert.match(notGranted.result.content[0].text, /kapalı/);

  const denied = await client.call("tools/call", { name: "focus_window", arguments: { title: "taxcli-no-such-window" } });
  assert.match(denied.result.content[0].text, /TaxCLI eylemi reddetti: Kullanıcı eylemi onaylamadı/);
  approve = true;
  const allowed = await client.call("tools/call", { name: "focus_window", arguments: { title: "taxcli-no-such-window" } });
  assert.match(allowed.result.content[0].text, /Pencere bulunamadı/, "approved calls execute");

  const seen = [];
  const authorize = broker.authorize.bind(broker);
  broker.authorize = (request) => { seen.push(request); return authorize(request); };
  await client.call("tools/call", { name: "list_windows", arguments: {} });
  assert.ok(Array.isArray(seen[0].windows), "window list reaches the broker for masking");
  const pointer = mcpClient(await (async () => { await broker.update({ capabilities: { mouse: true } }); return broker.mcpServer({ runId: "windows-pointer" }); })());
  t.after(() => pointer.child.kill());
  await pointer.call("initialize", { capabilities: {} });
  const scrolled = await pointer.call("tools/call", { name: "mouse_scroll", arguments: { x: 5, y: 5, amount: 0 } });
  assert.match(scrolled.result.content[0].text, /Kaydırıldı|TaxCLI eylemi reddetti|değişti/);
  assert.equal(seen.at(-1).targets.length, 1, "the window under the pointer is reported");
  assert.equal(typeof seen.at(-1).targets[0].process, "string");

  await broker.close();
  const offline = await client.call("tools/call", { name: "screen_info", arguments: {} });
  assert.match(offline.result.content[0].text, /ulaşılamadı; eylem reddedildi/, "no broker means no actions");
});
