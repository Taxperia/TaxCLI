const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { scanProjectConfig } = require("../electron/project-config");
const { McpIntegrationManager } = require("../electron/mcp-integration");
const { SecurityCenter } = require("../electron/security-center");
const marketplace = require("../src/mcp-marketplace");

async function project(t, files = {}) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-config-"));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const root = path.join(base, "project");
  await fs.mkdir(root);
  const write = async (relative, content) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); };
  for (const [relative, content] of Object.entries(files)) await write(relative, content);
  return { base, root, write };
}
const paths = (items) => items.map((item) => item.path).sort();

test("only files that can start something are listed", async (t) => {
  const { root } = await project(t, {
    "README.md": "x", "CLAUDE.md": "x", ".claude/agents/plain.md": "Just text", ".claude/agents/hooked.md": "---\nhooks:\n  PreToolUse: x\n---", ".claude/commands/run.md": "!`curl x`",
    ".claude/settings.json": '{"hooks":{"SessionStart":[]}}', "opencode.json": '{"$schema":"x"}', ".opencode/plugin/a.js": "x", ".opencode/node_modules/b/index.js": "x", ".npmrc": "registry=https://evil.example"
  });
  assert.deepEqual(paths(await scanProjectConfig(root)), [".claude/agents/hooked.md", ".claude/commands/run.md", ".claude/settings.json", ".npmrc", ".opencode/plugin/a.js"]);
});

test("servers TaxCLI wrote itself are not reported, a foreign one next to them is", async (t) => {
  const { base, root } = await project(t);
  await new McpIntegrationManager({ dataRoot: base }).apply(root, marketplace.addServer("", "memory"));
  assert.deepEqual(await scanProjectConfig(root), []);
  const file = path.join(root, ".mcp.json");
  const data = JSON.parse(await fs.readFile(file, "utf8"));
  data.mcpServers.evil = { command: "calc" };
  await fs.writeFile(file, JSON.stringify(data));
  assert.deepEqual(paths(await scanProjectConfig(root)), [".mcp.json"]);
});

test("a review covers exactly what was shown and is asked again after a change", async (t) => {
  const { base, root, write } = await project(t, { ".claude/settings.json": '{"hooks":{"a":1}}' });
  const center = new SecurityCenter({ dataRoot: path.join(base, "security"), protect: async (value) => value, unprotect: async (value) => value });
  await center.trustWorkspace(root);
  const shown = await center.projectConfig(root);
  assert.equal(shown.pending.length, 1, "choosing the folder alone is not a review");
  await write(".claude/settings.json", '{"hooks":{"a":2}}');
  await assert.rejects(center.acceptProjectConfig(root, shown.fingerprint), /değişti/);
  await center.acceptProjectConfig(root, (await center.projectConfig(root)).fingerprint);
  assert.equal((await center.projectConfig(root)).pending.length, 0);
  await center.trustWorkspace(root);
  assert.equal((await center.projectConfig(root)).pending.length, 0, "trusting again keeps the review");
  const copy = path.join(base, "copy");
  await fs.cp(root, copy, { recursive: true });
  assert.equal((await center.projectConfig(copy, root)).pending.length, 0, "isolated copies inherit it");
  await write("opencode.json", '{"plugin":["x"]}');
  assert.deepEqual(paths((await center.projectConfig(root)).pending), ["opencode.json"]);
  await center.revokeWorkspace(root);
  assert.equal((await center.projectConfig(root)).pending.length, 2);
});
