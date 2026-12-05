const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { planUpdate, updateGlobalEngines, isNewer } = require("../electron/global-engine-updater");

const npmPrefix = path.join("C:", "Users", "me", "AppData", "Roaming", "npm");
const npmShim = (name) => ({ command: path.join(npmPrefix, `${name}.cmd`), prefix: [], kind: "cmd-script" });

test("npm installs update through npm; self-updating CLIs use their own command", () => {
  assert.deepEqual(planUpdate("codex", npmShim("codex"), npmPrefix), { method: "npm", package: "@openai/codex" });
  assert.deepEqual(planUpdate("claude", { command: path.join("C:", "Users", "me", ".local", "bin", "claude.exe"), prefix: [], kind: "binary" }, npmPrefix), { method: "self", args: ["update"] });
  assert.deepEqual(planUpdate("gemini", { command: "node.exe", prefix: [path.join(npmPrefix, "node_modules", "@google", "gemini-cli", "bundle", "gemini.js")], kind: "node-script" }, npmPrefix), { method: "npm", package: "@google/gemini-cli" });
  assert.equal(planUpdate("codex", { command: path.join("C:", "tools", "codex.exe"), prefix: [], kind: "binary" }, npmPrefix).method, null);
  assert.deepEqual(planUpdate("copilot", { command: "C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Links\\copilot.exe", prefix: [], kind: "binary" }, npmPrefix), { method: "winget", id: "GitHub.Copilot" });
  assert.equal(planUpdate("codex", { command: "x", prefix: [], managed: true }, npmPrefix).method, null);
  assert.equal(planUpdate("codex", null, npmPrefix).method, null);
});

function fakeDeps({ versions, latest = {}, busy = false, failInstall = false }) {
  const calls = [];
  const npm = { command: "npm.cmd", prefix: [], kind: "cmd-script" };
  return {
    calls,
    deps: {
      npm,
      isBusy: () => busy,
      resolveGlobal: async (id) => (versions[id] ? npmShim(id) : null),
      latestNpmVersion: async (pkg) => latest[pkg] || "0.0.0",
      lastSelfUpdate: () => 0,
      markSelfUpdate: () => {},
      run: async (invocation, args) => {
        calls.push([path.basename(invocation.command), ...args]);
        if (args[0] === "prefix") return { code: 0, stdout: `${npmPrefix}\n` };
        if (args[0] === "--version") {
          const id = path.basename(invocation.command, ".cmd");
          return { code: 0, stdout: versions[id] };
        }
        if (args[0] === "install") {
          if (failInstall) return { code: 1, stderr: "EACCES: permission denied" };
          versions.codex = "0.200.0";
          return { code: 0, stdout: "" };
        }
        return { code: 0, stdout: "" };
      }
    }
  };
}

test("an outdated npm CLI is installed @latest and reported with old and new versions", async () => {
  const { deps, calls } = fakeDeps({ versions: { codex: "codex-cli 0.172.0" }, latest: { "@openai/codex": "0.200.0" } });
  const results = await updateGlobalEngines(deps, { engines: ["codex"] });
  assert.deepEqual(results, [{ id: "codex", updated: true, from: "0.172.0", version: "0.200.0", method: "npm" }]);
  assert.ok(calls.some((call) => call.join(" ") === "npm.cmd install -g @openai/codex@latest"));
});

test("an up-to-date CLI is left alone and nothing runs while agents work", async () => {
  const current = fakeDeps({ versions: { codex: "0.200.0" }, latest: { "@openai/codex": "0.200.0" } });
  assert.deepEqual(await updateGlobalEngines(current.deps, { engines: ["codex"] }), [{ id: "codex", current: "0.200.0" }]);
  assert.ok(!current.calls.some((call) => call.includes("install")));
  const busy = fakeDeps({ versions: { codex: "0.1.0" }, busy: true });
  assert.deepEqual(await updateGlobalEngines(busy.deps, { engines: ["codex"] }), [{ id: "codex", skipped: "busy" }]);
  assert.equal(busy.calls.length, 0);
});

test("a failed install is reported, not thrown", async () => {
  const { deps } = fakeDeps({ versions: { codex: "0.1.0" }, latest: { "@openai/codex": "0.2.0" }, failInstall: true });
  const [result] = await updateGlobalEngines(deps, { engines: ["codex"] });
  assert.equal(result.id, "codex");
  assert.match(result.error, /EACCES/);
});

test("cmd shims are located by their own path, and npm's standard folder is the fallback", async () => {
  const shim = { command: "cmd.exe", prefix: ["/d", "/s", "/c", path.join(npmPrefix, "codex.cmd")], kind: "cmd-script" };
  assert.deepEqual(planUpdate("codex", shim, npmPrefix), { method: "npm", package: "@openai/codex" });
  const { deps, calls } = fakeDeps({ versions: { codex: "0.1.0" }, latest: { "@openai/codex": "0.200.0" } });
  const run = deps.run;
  deps.run = async (invocation, args, timeout) => (args[0] === "prefix" ? { code: 1, stdout: "", stderr: "'C:\\Program' is not recognized" } : run(invocation, args, timeout));
  deps.defaultNpmPrefix = npmPrefix;
  const [result] = await updateGlobalEngines(deps, { engines: ["codex"] });
  assert.equal(result.updated, true);
  assert.ok(calls.some((call) => call.join(" ") === "npm.cmd install -g @openai/codex@latest"));
});

test("version comparison", () => {
  assert.equal(isNewer("0.200.0", "codex-cli 0.172.0"), true);
  assert.equal(isNewer("1.0.0", "1.0.0"), false);
});
