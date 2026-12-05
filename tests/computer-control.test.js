const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { spawn } = require("node:child_process");
const { ComputerControlBroker, normalizeSettings } = require("../electron/computer-control");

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
  broker.token = "t".repeat(64);
  const ask = (tool, extra = {}) => broker.authorize({ token: broker.token, tool, summary: tool, foreground: { process: "notepad", title: "Not Defteri" }, ...extra });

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
  assert.match((await ask("type_text", { foreground: { process: "KeePassXC", title: "db" } })).reason, /Hassas uygulama/);
  assert.match((await ask("type_text", { foreground: { process: "chrome", title: "Giriş - Şifre" } })).reason, /Parola/);
  broker.emergencyStop("test");
  assert.match((await ask("screenshot")).reason, /Acil durdurma/);
  assert.equal(broker.mcpServer(), null, "no MCP server is handed out after the kill switch");
  await broker.update({ enabled: true, resume: true });
  assert.equal((await ask("screenshot")).allow, true);
  const log = (await fs.readFile(path.join(dataRoot, "actions.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  assert.ok(log.some((entry) => entry.tool === "kill-switch"));
  assert.ok(log.every((entry) => !("token" in entry)));
});

test("PowerShell MCP server lists granted tools and routes every call through TaxCLI", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-computer-"));
  let approve = false;
  const broker = new ComputerControlBroker({ dataRoot, scriptPath, requestApproval: async () => approve });
  await broker.update({ enabled: true, capabilities: { screen: true, windows: true } });
  await broker.start();
  const server = broker.mcpServer();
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

  await broker.close();
  const offline = await client.call("tools/call", { name: "screen_info", arguments: {} });
  assert.match(offline.result.content[0].text, /ulaşılamadı; eylem reddedildi/, "no broker means no actions");
});
