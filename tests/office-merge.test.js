const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const merge = require("../electron/office-merge");

async function tree(root, files) {
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(root, ...relative.split("/"));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
}

test("disjoint worker edits are applied, overlapping ones become conflicts", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-office-merge-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  const base = { "web/index.html": "<h1>old</h1>\n", "server/api.js": "module.exports = 1;\n", "package.json": "{}\n", "README.md": "readme\n" };
  await tree(source, base);
  const baseline = await merge.hashTree(source);
  const workspaces = new Map();
  for (const id of ["frontend", "backend", "security"]) {
    const dir = path.join(root, id);
    await fs.cp(source, dir, { recursive: true });
    workspaces.set(id, dir);
  }
  await tree(workspaces.get("frontend"), { "web/index.html": "<h1>new</h1>\n", "package.json": "{\"web\":true}\n", "web/app.css": "body{}\n" });
  await tree(workspaces.get("backend"), { "server/api.js": "module.exports = 2;\n", "package.json": "{\"api\":true}\n" });
  await fs.rm(path.join(workspaces.get("backend"), "README.md"));
  await tree(workspaces.get("security"), { "SECURITY-NOTES.md": "should be ignored\n" });
  // The user edited README? No — but they touched server/api.js? Keep source unchanged here.

  const workers = [];
  for (const [workerId, workspace] of workspaces) {
    workers.push({ workerId, readOnly: workerId === "security", changes: merge.diffTrees(baseline, await merge.hashTree(workspace)) });
  }
  const plan = merge.planMerge({ baseline, current: await merge.hashTree(source), workers });
  assert.deepEqual(plan.apply.map((item) => `${item.workerId}:${item.kind}:${item.path}`).sort(), [
    "backend:deleted:README.md",
    "backend:modified:server/api.js",
    "frontend:added:web/app.css",
    "frontend:modified:web/index.html"
  ]);
  assert.deepEqual(plan.conflicts, [{ path: "package.json", workers: ["frontend", "backend"], reason: "multiple-workers" }]);

  const result = await merge.applyMerge({ source, workspaces, plan });
  assert.equal(result.failed.length, 0);
  assert.equal(await fs.readFile(path.join(source, "web", "index.html"), "utf8"), "<h1>new</h1>\n");
  assert.equal(await fs.readFile(path.join(source, "web", "app.css"), "utf8"), "body{}\n");
  assert.equal(await fs.readFile(path.join(source, "server", "api.js"), "utf8"), "module.exports = 2;\n");
  await assert.rejects(fs.access(path.join(source, "README.md")));
  assert.equal(await fs.readFile(path.join(source, "package.json"), "utf8"), "{}\n", "conflicts are left for the manager");
  await assert.rejects(fs.access(path.join(source, "SECURITY-NOTES.md")), "read-only workers never write");

  const diff = await merge.diffExcerpt({ source, workspace: workspaces.get("frontend"), relative: "package.json" });
  assert.match(diff, /^--- a\/package\.json\n\+\+\+ b\/package\.json\n@@ -1,1 \+1,1 @@\n-\{\}\n\+\{"web":true\}\n$/);
});

test("files the user changed during the run are never overwritten", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-office-merge-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  await tree(source, { "app.js": "v1\n" });
  const baseline = await merge.hashTree(source);
  const worker = path.join(root, "dev");
  await fs.cp(source, worker, { recursive: true });
  await tree(worker, { "app.js": "worker\n" });
  await tree(source, { "app.js": "user edit\n" });
  const plan = merge.planMerge({
    baseline,
    current: await merge.hashTree(source),
    workers: [{ workerId: "dev", changes: merge.diffTrees(baseline, await merge.hashTree(worker)) }]
  });
  assert.equal(plan.apply.length, 0);
  assert.deepEqual(plan.conflicts, [{ path: "app.js", workers: ["dev"], reason: "source-changed" }]);
});

test("identical results from several workers merge once", () => {
  const baseline = new Map([["a.txt", "h0"]]);
  const plan = merge.planMerge({
    baseline,
    current: baseline,
    workers: [
      { workerId: "one", changes: [{ path: "a.txt", kind: "modified", afterHash: "h1" }] },
      { workerId: "two", changes: [{ path: "a.txt", kind: "modified", afterHash: "h1" }] }
    ]
  });
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.apply, [{ path: "a.txt", kind: "modified", workerId: "one", workers: ["one", "two"] }]);
});

test("agent start keeps office prompts free of the planner persona and moves long prompts to a brief file", () => {
  const main = require("node:fs").readFileSync(path.join(__dirname, "../electron/main.js"), "utf8").replaceAll("\r\n", "\n");
  assert.match(main, /if \(!officePhase\) workspaceDirectives\.push\(`Aktif uzman agent/);
  assert.match(main, /effectivePrompt = officePhase\n\s+\? `\[AI OFİSİ · SALT OKUNUR\]/);
  assert.match(main, /invocation\.kind === "cmd-script" \? 6000 : 24000/);
  assert.match(main, /promptBriefPath = await writePromptBrief\(projectPath, effectivePrompt\)/);
  assert.match(main, /child\.on\("close", \(code, signal\) => \{\n\s+removePromptBrief\(promptBriefPath\);/);
  const app = require("node:fs").readFileSync(path.join(__dirname, "../src/app.js"), "utf8").replaceAll("\r\n", "\n");
  assert.match(app, /officePhase: phase,/);
  assert.match(app, /mergeOfficeResults\(\{\n\s+batchId: job\.batchId,\n\s+apply: approvalMode !== "plan"/);
});
