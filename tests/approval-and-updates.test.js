const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");
const { PassThrough } = require("node:stream");
const { resolveAutoApproval } = require("../electron/approval-auto");
const { EngineRuntime, isNewerVersion } = require("../electron/engine-runtime");

test("automatic approval reads the task: edits get edit approval, questions stay read-only", () => {
  assert.equal(resolveAutoApproval("login hatasını düzelt"), "auto_edit");
  assert.equal(resolveAutoApproval("Add a dark mode toggle to settings"), "auto_edit");
  assert.equal(resolveAutoApproval("bu projenin mimarisini açıkla"), "plan");
  assert.equal(resolveAutoApproval("Why does the build fail?"), "plan");
  assert.equal(resolveAutoApproval("hmm"), "ask");
  assert.equal(resolveAutoApproval(""), "ask");
  // A change request wins even when it also asks to look first.
  assert.equal(resolveAutoApproval("hatayı incele ve düzelt"), "auto_edit");
});

test("engine versions compare numerically and ignore platform suffixes", () => {
  assert.equal(isNewerVersion("0.180.0-win32-x64", "0.172.0-win32-x64"), true);
  assert.equal(isNewerVersion("0.172.0", "0.172.0-win32-x64"), false);
  assert.equal(isNewerVersion("1.10.0", "1.9.9"), true);
  assert.equal(isNewerVersion("garbage", "1.0.0"), false);
});

function jsonRequest(routes, log = []) {
  return (url, _options, callback) => {
    const target = String(url);
    log.push(target);
    const request = new PassThrough();
    request.destroy = () => {};
    setImmediate(() => {
      const body = routes[target] === undefined ? undefined : Buffer.from(JSON.stringify(routes[target]));
      const response = new PassThrough();
      response.statusCode = body ? 200 : 404;
      response.headers = { "content-length": body ? String(body.length) : "0" };
      callback(response);
      response.end(body || "");
    });
    return request;
  };
}

test("latest release of an npm engine comes from the registry with its integrity", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-update-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const log = [];
  const runtime = new EngineRuntime({
    root,
    request: jsonRequest({
      "https://registry.npmjs.org/@openai%2Fcodex/latest": { version: "0.180.0" },
      "https://registry.npmjs.org/@openai%2Fcodex/0.180.0-win32-x64": { dist: { tarball: "https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-win32-x64.tgz", integrity: "sha512-abc" } }
    }, log)
  });
  const release = await runtime.latestRelease("codex");
  assert.deepEqual(release, { version: "0.180.0-win32-x64", url: "https://registry.npmjs.org/@openai/codex/-/codex-0.180.0-win32-x64.tgz", expected: "sha512-abc" });
  assert.ok(log.every((url) => url.startsWith("https://registry.npmjs.org/")));
});

test("updates skip engines that are not installed and wait while agents run", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "taxcli-update-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const runtime = new EngineRuntime({ root, request: jsonRequest({}) });
  assert.deepEqual(await runtime.updateInstalled(), []);
  // Pretend Codex is installed so the busy guard is exercised without touching the network.
  await fs.mkdir(path.join(root, "codex", "0.172.0-win32-x64"), { recursive: true });
  await fs.writeFile(path.join(root, "codex", "0.172.0-win32-x64", "codex.exe"), "");
  await fs.writeFile(path.join(root, "codex", "current.json"), JSON.stringify({ version: "0.172.0-win32-x64", binary: path.join("0.172.0-win32-x64", "codex.exe") }));
  assert.deepEqual(await runtime.updateInstalled({ isBusy: () => true }), [{ id: "codex", skipped: "busy" }]);
});
