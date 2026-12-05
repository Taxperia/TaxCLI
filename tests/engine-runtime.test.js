const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { PassThrough } = require("node:stream");
const { spawnSync } = require("node:child_process");
const { EngineRuntime, SOURCES, checkIntegrity } = require("../electron/engine-runtime");

const tarExe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");

function fakeRequest(routes, log = []) {
  return (url, _options, callback) => {
    const target = String(url);
    log.push(target);
    const request = new PassThrough();
    request.destroy = () => {};
    setImmediate(() => {
      const body = routes[target];
      const response = new PassThrough();
      response.statusCode = body === undefined ? 404 : 200;
      response.headers = { "content-length": body ? String(body.length) : "0" };
      callback(response);
      response.end(body || "");
    });
    return request;
  };
}

async function packageTarball(root, files) {
  const work = path.join(root, `pkg-${crypto.randomBytes(3).toString("hex")}`);
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(work, "package", ...relative.split("/"));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  const archive = path.join(root, `${path.basename(work)}.tgz`);
  const result = spawnSync(tarExe, ["-czf", archive, "-C", work, "package"], { windowsHide: true });
  assert.equal(result.status, 0, String(result.stderr));
  return fs.readFile(archive);
}

const sha512 = (buffer) => `sha512-${crypto.createHash("sha512").update(buffer).digest("base64")}`;

test("pinned sources only use official HTTPS hosts and carry integrity", () => {
  for (const [id, source] of Object.entries(SOURCES)) {
    if (source.kind === "claude-native") {
      assert.equal(new URL(source.base).hostname, "downloads.claude.ai");
      continue;
    }
    const url = new URL(source.tarball || source.url);
    assert.equal(url.protocol, "https:", id);
    assert.ok(["registry.npmjs.org", "nodejs.org"].includes(url.hostname), id);
    assert.match(source.integrity || source.sha256, /^(sha512-[A-Za-z0-9+/]{86}==|[a-f0-9]{64})$/, id);
  }
  assert.equal(checkIntegrity("sha512-abc", { sha512: "abc" }), true);
  assert.equal(checkIntegrity("A".repeat(64), { sha256: "a".repeat(64) }), true);
  assert.equal(checkIntegrity("md5-x", { sha512: "x" }), false);
});

test("a verified npm binary package installs into TaxCLI's folder and resolves", { skip: process.platform !== "win32" }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-engines-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const tarball = await packageTarball(root, {
    "vendor/x86_64-pc-windows-msvc/bin/codex.exe": "binary",
    "vendor/x86_64-pc-windows-msvc/path/rg.exe": "rg",
    "package.json": "{}"
  });
  const url = "https://registry.npmjs.org/fake/-/fake-1.0.0.tgz";
  const progress = [];
  const runtime = new EngineRuntime({
    root: path.join(root, "engines"),
    sources: { codex: { kind: "npm-binary", label: "Codex CLI", version: "1.0.0", tarball: url, integrity: sha512(tarball), binary: "codex.exe" } },
    request: fakeRequest({ [url]: tarball }),
    onProgress: (item) => progress.push(item.phase)
  });
  assert.equal(runtime.resolve("codex"), null);
  const [first, second] = await Promise.all([runtime.install("codex"), runtime.install("codex")]);
  assert.equal(first, second, "concurrent installs share one job");
  const invocation = runtime.resolve("codex");
  assert.equal(invocation.kind, "binary");
  assert.equal(invocation.managed, true);
  assert.equal(await fs.readFile(invocation.command, "utf8"), "binary");
  assert.ok(invocation.command.startsWith(path.join(root, "engines", "codex", "1.0.0")));
  assert.equal(invocation.pathPrepend.length, 1, "codex helper tools are put on PATH");
  assert.ok(progress.includes("downloading") && progress.at(-1) === "done");
  assert.equal(runtime.status().codex.installed, true);
  assert.deepEqual(await fs.readdir(path.join(root, "engines", ".downloads")), [], "archives are removed");
});

test("tampered downloads are rejected before anything is extracted", { skip: process.platform !== "win32" }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-engines-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const tarball = await packageTarball(root, { "bin/opencode.exe": "x" });
  const url = "https://registry.npmjs.org/opencode-windows-x64/-/x.tgz";
  const runtime = new EngineRuntime({
    root: path.join(root, "engines"),
    sources: { opencode: { kind: "npm-binary", label: "OpenCode", version: "9.9.9", tarball: url, integrity: sha512(Buffer.from("other")), binary: "opencode.exe" } },
    request: fakeRequest({ [url]: tarball })
  });
  await assert.rejects(runtime.install("nvidia"), /bütünlük doğrulamasından geçmedi/);
  assert.equal(runtime.resolve("opencode"), null);
  await assert.rejects(fs.access(path.join(root, "engines", "opencode", "9.9.9")));
});

test("downloads outside the trusted hosts are refused", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-engines-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const log = [];
  const runtime = new EngineRuntime({
    root,
    sources: { codex: { kind: "npm-binary", label: "Codex", version: "1", tarball: "https://evil.example/codex.tgz", integrity: "sha512-x", binary: "codex.exe" } },
    request: fakeRequest({}, log)
  });
  await assert.rejects(runtime.install("codex"), /Güvenilmeyen indirme adresi/);
  assert.deepEqual(log, []);
});

test("node-script engines install their Node runtime first", { skip: process.platform !== "win32" }, async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-engines-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const gemini = await packageTarball(root, { "bundle/gemini.js": "console.log(1)" });
  const zipDir = path.join(root, "zip");
  await fs.mkdir(path.join(zipDir, "node-v1-win-x64"), { recursive: true });
  await fs.writeFile(path.join(zipDir, "node-v1-win-x64", "node.exe"), "node");
  await fs.writeFile(path.join(zipDir, "node-v1-win-x64", "README.md"), "skip me");
  const zipPath = path.join(root, "node.zip");
  assert.equal(spawnSync(tarExe, ["-a", "-cf", zipPath, "-C", zipDir, "node-v1-win-x64"], { windowsHide: true }).status, 0);
  const zip = await fs.readFile(zipPath);
  const routes = { "https://registry.npmjs.org/g.tgz": gemini, "https://nodejs.org/dist/node.zip": zip };
  const runtime = new EngineRuntime({
    root: path.join(root, "engines"),
    sources: {
      gemini: { kind: "npm-node-script", label: "Gemini CLI", version: "2.0.0", tarball: "https://registry.npmjs.org/g.tgz", integrity: sha512(gemini), script: "bundle/gemini.js", requires: "node" },
      node: { kind: "zip-binary", label: "Node", version: "1", url: "https://nodejs.org/dist/node.zip", sha256: crypto.createHash("sha256").update(zip).digest("hex"), member: "node-v1-win-x64/node.exe", binary: "node.exe" }
    },
    request: fakeRequest(routes)
  });
  await runtime.install("gemini");
  const invocation = runtime.resolve("gemini");
  assert.equal(invocation.kind, "node-script");
  assert.equal(await fs.readFile(invocation.command, "utf8"), "node");
  assert.match(invocation.prefix[0], /bundle[\\/]gemini\.js$/);
  await assert.rejects(fs.access(path.join(root, "engines", "node", "1", "node-v1-win-x64", "README.md")), "only node.exe is extracted");
});

test("main process prefers managed engines and installs without a terminal", () => {
  const main = require("node:fs").readFileSync(path.join(__dirname, "../electron/main.js"), "utf8");
  assert.match(main, /const managed = engineRuntime\(\)\.resolve\(engineId\);\r?\n\s+if \(managed\) return managed;/);
  assert.match(main, /if \(engineRuntime\(\)\.supports\(engineId\)\) \{[\s\S]{0,200}engineRuntime\(\)\.install\(engineId\)/);
  assert.match(main, /path\.join\(base, "TaxCLI", "engines"\)/);
  assert.match(main, /if \(engineId === "claude"\) runEnv\.DISABLE_AUTOUPDATER = "1";/);
});
