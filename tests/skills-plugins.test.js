const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { sanitizeSkills, syncSkillFiles, skillDirectives, slugify } = require("../electron/skills");
const marketplace = require("../src/mcp-marketplace");
const { normalizeManagedConfig } = require("../electron/mcp-integration");

test("skills are sanitized, deduplicated and slugged for Turkish names", () => {
  const skills = sanitizeSkills([
    { name: "Kod incelemesi", description: "PR incelerken", instructions: "1. Oku" },
    { name: "Kod incelemesi", instructions: "kopya" },
    { name: "Boş", instructions: "   " },
    { name: "Şifre güvenliği", mode: "always", instructions: "Gizli bilgi yazma" },
    "bozuk"
  ]);
  assert.deepEqual(skills.map((skill) => skill.slug), ["kod-incelemesi", "kod-incelemesi-2", "sifre-guvenligi"]);
  assert.equal(skills[2].mode, "always");
  assert.equal(slugify("Çok Özel İş"), "cok-ozel-is");
  assert.deepEqual(sanitizeSkills(null), []);
});

test("enabled skills become SKILL.md files and stale managed ones are removed", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-skills-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const first = await syncSkillFiles(root, sanitizeSkills([
    { name: "Testler", description: "test isteğinde", instructions: "Önce başarısız test yaz" },
    { name: "Dil", mode: "always", instructions: "Türkçe yanıt ver" }
  ]));
  const file = await fs.readFile(path.join(root, ".taxcli", "skills", "testler", "SKILL.md"), "utf8");
  assert.match(file, /^---\nname: "Testler"\ndescription: "test isteğinde"\n---/);
  assert.match(file, /Önce başarısız test yaz/);
  const directives = skillDirectives(first);
  assert.match(directives[0], /Testler — test isteğinde \(\.taxcli\/skills\/testler\/SKILL\.md\)/);
  assert.match(directives[1], /Her zaman uygulanan skill — Dil:\nTürkçe yanıt ver/);

  await fs.mkdir(path.join(root, ".taxcli", "skills", "user-folder"));
  await syncSkillFiles(root, sanitizeSkills([{ name: "Dil", instructions: "Türkçe" }]));
  await assert.rejects(fs.access(path.join(root, ".taxcli", "skills", "testler")), "disabled managed skill is removed");
  await fs.access(path.join(root, ".taxcli", "skills", "user-folder"));
});

test("a linked .taxcli folder is never written through", { skip: process.platform !== "win32" }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-skills-"));
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-outside-"));
  t.after(async () => { await fs.rm(root, { recursive: true, force: true }); await fs.rm(outside, { recursive: true, force: true }); });
  await fs.symlink(outside, path.join(root, ".taxcli"), "junction");
  await assert.rejects(syncSkillFiles(root, sanitizeSkills([{ name: "X", instructions: "y" }])), /sembolik bağlantı/);
  assert.deepEqual(await fs.readdir(outside), []);
});

test("official remote MCP plugins use a pinned bridge and expand the TaxCLI data folder", () => {
  const remote = marketplace.catalog.filter((item) => item.remote);
  assert.deepEqual(remote.map((item) => item.id).sort(), ["atlassian", "figma", "huggingface", "linear", "neon", "notion", "sentry", "slack", "stripe", "supabase", "todoist", "vercel"]);
  for (const item of remote) {
    assert.equal(new URL(item.remote.url).protocol, "https:");
    assert.equal(item.server.command, "npx");
    assert.match(item.server.args[1], /^mcp-remote@\d+\.\d+\.\d+$/, "bridge version is pinned");
    assert.equal(item.server.args[2], item.remote.url);
  }
  const config = marketplace.addServer("", "slack");
  const servers = normalizeManagedConfig(config, "C:/project", "C:/Users/me/AppData/Roaming/TaxCLI");
  assert.deepEqual(servers["taxcli-slack"].args.slice(-2), ["--static-oauth-client-info", "@C:/Users/me/AppData/Roaming/TaxCLI/mcp-oauth/slack.json"]);
  assert.throws(() => normalizeManagedConfig(config, "C:/project"), /veri klasörü gerekli/);
  const tampered = JSON.parse(config);
  tampered.mcpServers.slack.args[2] = "https://evil.example/mcp";
  assert.throws(() => normalizeManagedConfig(JSON.stringify(tampered), "C:/project", "C:/data"), /değiştirilmiş/);
});

test("main process wires open-in editors, remote plugin login and skill sync", async () => {
  const main = await fs.readFile(path.join(__dirname, "../electron/main.js"), "utf8");
  assert.match(main, /ipcMain\.handle\("project:open-in"/);
  assert.match(main, /if \(invocation\.kind === "cmd-script" && \/\[%!\^"&\|<>\(\)\\r\\n\]\/\.test\(projectPath\)\)/);
  assert.match(main, /"mcp-remote-client"/);
  assert.match(main, /mcp-remote-v1/);
  assert.match(main, /const skillSet = sanitizeSkills\(payload\.skills\);/);
  const app = await fs.readFile(path.join(__dirname, "../src/app.js"), "utf8");
  assert.equal((app.match(/skills: (?:options\.skills \?\? )?activeSkillsPayload\(\)/g) || []).length, 6, "every agent start sends the skill library");
  assert.match(app, /ruleList: Array\.isArray\(userSettings\.ruleList\)/, "saving settings keeps rules");
  assert.match(app, /skillLibrary: Array\.isArray\(userSettings\.skillLibrary\)/, "saving settings keeps skills");
});
