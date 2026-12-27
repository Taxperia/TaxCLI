const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

// Agent CLIs read settings from the project folder, and some of those start
// programs by themselves (hooks, MCP servers, plugins). In a downloaded project
// that is someone else's code, so the user sees the list before the first run.

const MANAGED_PREFIX = "taxcli-";
const MAX_FILES = 200;
const MAX_BYTES = 1024 * 1024;
const JSON_FILES = [
  [".mcp.json", "MCP sunucuları başlatır"],
  [".claude/settings.json", "Claude Code ayarları ve kancaları"],
  [".claude/settings.local.json", "Claude Code ayarları ve kancaları"],
  [".gemini/settings.json", "Gemini ayarları ve MCP sunucuları"],
  [".cursor/mcp.json", "MCP sunucuları başlatır"],
  [".cursor/hooks.json", "Cursor kancaları"],
  [".cursor/cli.json", "Cursor izinleri"],
  ["opencode.json", "OpenCode ayarları ve eklentileri"],
  ["opencode.jsonc", "OpenCode ayarları ve eklentileri"]
];
const PLAIN_FILES = [
  [".codex/config.toml", "Codex ayarları"], [".codex/hooks.json", "Codex kancaları"],
  [".gemini/.env", "Gemini ortam değişkenleri"], [".npmrc", "npm paket kaynağını değiştirebilir"]
];
const FOLDERS = [
  [".opencode", "OpenCode eklentisi veya aracı", () => true],
  [".gemini/extensions", "Gemini uzantısı", () => true],
  [".gemini/commands", "Gemini komutu", (text) => text.includes("!{")],
  [".github/hooks", "Copilot kancası", () => true],
  // Markdown instructions are only text unless they declare hooks or run a command inline.
  [".claude/agents", "Kanca içeren Claude ajanı", (text) => /^\s*hooks\s*:/m.test(text)],
  [".claude/skills", "Komut çalıştıran Claude skill'i", (text) => /^\s*hooks\s*:/m.test(text) || text.includes("!`")],
  [".claude/commands", "Komut çalıştıran Claude komutu", (text) => /^\s*hooks\s*:/m.test(text) || text.includes("!`")]
];

/** Settings without the parts TaxCLI itself writes; "" when nothing else is left. */
function foreignSettings(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return text.trim(); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return text.trim();
  const rest = { ...data };
  delete rest.$schema;
  const foreign = (name) => !String(name).startsWith(MANAGED_PREFIX);
  if (rest.mcpServers && typeof rest.mcpServers === "object") {
    rest.mcpServers = Object.fromEntries(Object.entries(rest.mcpServers).filter(([name]) => foreign(name)));
    if (!Object.keys(rest.mcpServers).length) delete rest.mcpServers;
  }
  if (Array.isArray(rest.mcp?.allowed)) {
    rest.mcp = { ...rest.mcp, allowed: rest.mcp.allowed.filter(foreign) };
    if (!rest.mcp.allowed.length) delete rest.mcp.allowed;
    if (!Object.keys(rest.mcp).length) delete rest.mcp;
  }
  return Object.keys(rest).length ? JSON.stringify(rest) : "";
}

async function readContent(file) {
  const info = await fs.lstat(file).catch(() => null);
  if (!info || info.isDirectory()) return null;
  // Never followed or read whole, but still reported.
  if (info.isSymbolicLink()) return `link:${await fs.readlink(file).catch(() => "")}`;
  if (info.size > MAX_BYTES) return `large:${info.size}:${info.mtimeMs}`;
  return fs.readFile(file, "utf8").catch(() => null);
}

async function listFiles(root, relative, found = []) {
  const directory = path.join(root, ...relative.split("/"));
  const info = await fs.lstat(directory).catch(() => null);
  if (info?.isSymbolicLink()) { found.push(relative); return found; }
  if (!info?.isDirectory()) return found;
  for (const entry of (await fs.readdir(directory, { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name))) {
    if (found.length > MAX_FILES) throw new Error(`${relative} klasöründe denetlenemeyecek kadar çok dosya var.`);
    if (entry.name === "node_modules" || entry.name === ".gitignore") continue;
    if (entry.isDirectory()) await listFiles(root, `${relative}/${entry.name}`, found);
    else found.push(`${relative}/${entry.name}`);
  }
  return found;
}

/** Files in the project that can make an agent CLI run something. */
async function scanProjectConfig(projectPath) {
  const root = path.resolve(projectPath);
  const items = [];
  const add = (relative, reason, content) => items.push({ path: relative, reason, hash: crypto.createHash("sha256").update(`${relative}\0${content}`).digest("hex") });
  for (const [relative, reason] of JSON_FILES) {
    const text = await readContent(path.join(root, ...relative.split("/")));
    const foreign = text === null ? "" : foreignSettings(text);
    if (foreign) add(relative, reason, foreign);
  }
  for (const [relative, reason] of PLAIN_FILES) {
    const text = await readContent(path.join(root, ...relative.split("/")));
    if (text?.trim()) add(relative, reason, text);
  }
  for (const [folder, reason, risky] of FOLDERS) {
    for (const relative of await listFiles(root, folder)) {
      const text = await readContent(path.join(root, ...relative.split("/")));
      if (text !== null && (text.startsWith("link:") || risky(text))) add(relative, reason, text);
    }
  }
  return items;
}

const fingerprintOf = (items) => crypto.createHash("sha256").update(items.map((item) => item.hash).sort().join("\n")).digest("hex");

module.exports = { scanProjectConfig, foreignSettings, fingerprintOf };
