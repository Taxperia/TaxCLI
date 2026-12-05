const path = require("node:path");

// Updates AI CLIs the user installed themselves (outside TaxCLI), using each tool's
// official channel: npm for npm-installed CLIs, the CLI's own updater otherwise.
// Commands are always argument arrays (no shell), so paths and names cannot inject.
const ENGINES = Object.freeze({
  codex: { npm: "@openai/codex" },
  claude: { npm: "@anthropic-ai/claude-code", self: ["update"] },
  gemini: { npm: "@google/gemini-cli" },
  copilot: { npm: "@github/copilot", winget: "GitHub.Copilot" },
  opencode: { npm: "opencode-ai", self: ["upgrade"] },
  cursor: { self: ["update"] }
});
const SELF_UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

function versionOf(text) {
  return /(\d+\.\d+\.\d+)/.exec(String(text || ""))?.[1] || "";
}

function isNewer(candidate, current) {
  const a = versionOf(candidate).split(".").map(Number);
  const b = versionOf(current).split(".").map(Number);
  if (a.length !== 3 || a.some(Number.isNaN)) return false;
  if (b.length !== 3 || b.some(Number.isNaN)) return true;
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

function isInside(parent, child) {
  if (!parent || !child) return false;
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/** The file that actually runs for an invocation (a node script, or the binary/shim itself). */
function installedPath(invocation) {
  if (!invocation) return "";
  // node-script: the script itself; cmd/PowerShell shims: the shim file, not cmd.exe or powershell.exe.
  if (["node-script", "cmd-script", "powershell-script"].includes(invocation.kind) && invocation.prefix?.length) return invocation.prefix[invocation.prefix.length - 1];
  return invocation.command || "";
}

/** How this engine's global install should be updated, or why it cannot be. */
function planUpdate(engineId, invocation, npmPrefix) {
  const spec = ENGINES[engineId];
  if (!spec) return { method: null, reason: "Desteklenmiyor" };
  if (!invocation) return { method: null, reason: "Global kurulum yok" };
  if (invocation.managed) return { method: null, reason: "TaxCLI kopyası ayrıca güncellenir" };
  const file = installedPath(invocation);
  if (spec.npm && npmPrefix && isInside(npmPrefix, file)) return { method: "npm", package: spec.npm };
  if (spec.winget && /[\\/]Microsoft[\\/]WinGet[\\/]/i.test(file)) return { method: "winget", id: spec.winget };
  if (spec.self) return { method: "self", args: spec.self };
  return { method: null, reason: "Bu kurulum yöntemi otomatik güncellenemiyor; kendi kurulum aracıyla güncelle" };
}

/**
 * deps: { resolveGlobal(id), npm (invocation|null), winget (invocation|null), run(invocation, args, timeoutMs), latestNpmVersion(pkg),
 *         lastSelfUpdate(id) → ms, markSelfUpdate(id), isBusy() }
 */
async function updateGlobalEngines(deps, { force = false, engines = Object.keys(ENGINES) } = {}) {
  if (deps.isBusy?.()) return engines.map((id) => ({ id, skipped: "busy" }));
  let npmPrefix = "";
  if (deps.npm) {
    const prefix = await deps.run(deps.npm, ["prefix", "-g"], 30000).catch(() => null);
    if (prefix?.code === 0) npmPrefix = String(prefix.stdout || "").trim().split(/\r?\n/).pop();
  }
  // If npm cannot report its folder, fall back to the standard per-user location (%APPDATA%\npm).
  if (!npmPrefix && deps.npm) npmPrefix = deps.defaultNpmPrefix || "";
  const results = [];
  for (const id of engines) {
    const invocation = await deps.resolveGlobal(id).catch(() => null);
    const plan = planUpdate(id, invocation, npmPrefix);
    if (!plan.method) { if (invocation && !invocation.managed) results.push({ id, skipped: plan.reason }); continue; }
    const before = versionOf((await deps.run(invocation, ["--version"], 30000).catch(() => null))?.stdout);
    try {
      if (plan.method === "npm") {
        if (!deps.npm) { results.push({ id, skipped: "npm bulunamadı" }); continue; }
        const latest = await deps.latestNpmVersion(plan.package);
        if (!force && before && !isNewer(latest, before)) { results.push({ id, current: before }); continue; }
        const install = await deps.run(deps.npm, ["install", "-g", `${plan.package}@latest`], 10 * 60 * 1000);
        if (install.code !== 0) throw new Error(lastLine(install.stderr) || "npm install başarısız oldu");
      } else if (plan.method === "winget") {
        if (!deps.winget) { results.push({ id, skipped: "winget bulunamadı" }); continue; }
        if (!force && Date.now() - (deps.lastSelfUpdate(id) || 0) < SELF_UPDATE_INTERVAL_MS) { results.push({ id, current: before, skipped: "yakında denetlendi" }); continue; }
        // No agreement flags: winget only upgrades silently when the user already accepted its terms.
        const upgrade = await deps.run(deps.winget, ["upgrade", "--id", plan.id, "--exact", "--silent", "--disable-interactivity"], 10 * 60 * 1000);
        deps.markSelfUpdate(id);
        const output = `${upgrade.stdout || ""}\n${upgrade.stderr || ""}`;
        if (upgrade.code !== 0 && !/no (available|applicable) upgrade|no newer package|güncelleme bulunamadı|yükseltme bulunamadı/i.test(output)) {
          throw new Error(lastLine(output) || "winget upgrade başarısız oldu");
        }
      } else {
        if (!force && Date.now() - (deps.lastSelfUpdate(id) || 0) < SELF_UPDATE_INTERVAL_MS) { results.push({ id, current: before, skipped: "yakında denetlendi" }); continue; }
        const update = await deps.run(invocation, plan.args, 10 * 60 * 1000);
        deps.markSelfUpdate(id);
        if (update.code !== 0) throw new Error(lastLine(update.stderr || update.stdout) || "Güncelleme komutu başarısız oldu");
      }
      const after = versionOf((await deps.run(invocation, ["--version"], 30000).catch(() => null))?.stdout);
      results.push(after && before && after !== before
        ? { id, updated: true, from: before, version: after, method: plan.method }
        : { id, current: after || before, method: plan.method });
    } catch (error) {
      results.push({ id, error: String(error.message || error).slice(0, 300), method: plan.method });
    }
  }
  return results;
}

function lastLine(text) {
  return String(text || "").trim().split(/\r?\n/).filter(Boolean).pop() || "";
}

module.exports = { ENGINES, planUpdate, updateGlobalEngines, installedPath, isNewer, versionOf };
