const crypto = require("node:crypto");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const https = require("node:https");
const path = require("node:path");
const { spawn } = require("node:child_process");

// TaxCLI-managed engine runtimes. Engines are installed into TaxCLI's own folder
// (%LOCALAPPDATA%\TaxCLI\engines) from their official distribution points, with
// pinned versions and integrity hashes, so users never need global npm, WinGet or
// a terminal: they install TaxCLI and only sign in.
//
// Bump a version by updating version + integrity together (npm view <pkg>@<v> dist.integrity).
const SOURCES = Object.freeze({
  codex: Object.freeze({
    kind: "npm-binary", label: "Codex CLI", license: "Apache-2.0",
    package: "@openai/codex", version: "0.172.0-win32-x64", displayVersion: "0.172.0",
    tarball: "https://registry.npmjs.org/@openai/codex/-/codex-0.172.0-win32-x64.tgz",
    integrity: "sha512-48pULjlTwpBZ/TfbOnpnmloHaTQAYELbaiKHEX7qmrtLFIcnPigaNN3omyetPdAuvrRXrmNFRlKfvQme19ZmRA==",
    binary: "codex.exe", approxMb: 160
  }),
  opencode: Object.freeze({
    kind: "npm-binary", label: "OpenCode", license: "MIT",
    package: "opencode-windows-x64", version: "1.19.6", displayVersion: "1.19.6",
    tarball: "https://registry.npmjs.org/opencode-windows-x64/-/opencode-windows-x64-1.19.6.tgz",
    integrity: "sha512-qCh34hNhX4yaNmOfXZXjxbai5Y/HXgTgWKaTk/5TfDEAs+0QWr9OFiebJU/J3tvZnCLktjsEMAXJsoYwKI2mxg==",
    binary: "opencode.exe", approxMb: 70
  }),
  copilot: Object.freeze({
    kind: "npm-binary", label: "GitHub Copilot CLI", license: "GitHub Copilot CLI License",
    package: "@github/copilot-win32-x64", version: "1.0.115", displayVersion: "1.0.115",
    tarball: "https://registry.npmjs.org/@github/copilot-win32-x64/-/copilot-win32-x64-1.0.115.tgz",
    integrity: "sha512-BEceeM+IQQQQP6YW8PYzb88HJFDUZwiuCPNCg5MQ06HFX4MW+6TZM1GGV54LP2jY91N1wGNfg2nD3Q4VPkpYcw==",
    binary: "copilot.exe", approxMb: 80
  }),
  gemini: Object.freeze({
    kind: "npm-node-script", label: "Gemini CLI", license: "Apache-2.0",
    package: "@google/gemini-cli", version: "0.71.1", displayVersion: "0.71.1",
    tarball: "https://registry.npmjs.org/@google/gemini-cli/-/gemini-cli-0.71.1.tgz",
    integrity: "sha512-FYDTjU+9BFPYKBcFS3vCjJol8pFyV0iHVigUNr2wZqk4vYNFgacGB5ubyrySFGM5jWxCK+1EFdcDJiEQjNomaw==",
    script: "bundle/gemini.js", requires: "node", approxMb: 40
  }),
  claude: Object.freeze({
    kind: "claude-native", label: "Claude Code", license: "Anthropic Commercial Terms",
    base: "https://downloads.claude.ai/claude-code-releases", channel: "stable", platform: "win32-x64",
    binary: "claude.exe", approxMb: 230
  }),
  node: Object.freeze({
    kind: "zip-binary", label: "Node.js çalışma zamanı", license: "MIT",
    version: "22.23.5", displayVersion: "22.23.5",
    url: "https://nodejs.org/dist/v22.23.5/node-v22.23.5-win-x64.zip",
    sha256: "4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3",
    member: "node-v22.23.5-win-x64/node.exe", binary: "node.exe", approxMb: 32
  })
});

const ENGINE_ALIASES = Object.freeze({ nvidia: "opencode" });
const TRUSTED_HOSTS = new Set(["registry.npmjs.org", "nodejs.org", "downloads.claude.ai"]);
const MAX_DOWNLOAD_BYTES = 1024 * 1024 * 1024;

function canonical(engineId) {
  const id = String(engineId || "").trim().toLowerCase();
  return ENGINE_ALIASES[id] || id;
}

// "0.172.0-win32-x64" → [0,172,0]; prerelease/platform suffixes are ignored for ordering.
function versionParts(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(String(value || ""));
  return match ? match.slice(1).map(Number) : null;
}

function isNewerVersion(candidate, current) {
  const next = versionParts(candidate);
  const now = versionParts(current);
  if (!next) return false;
  if (!now) return true;
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== now[index]) return next[index] > now[index];
  }
  return false;
}

function checkIntegrity(expected, digests) {
  if (expected.startsWith("sha512-")) return digests.sha512 === expected.slice(7);
  if (/^[a-f0-9]{64}$/i.test(expected)) return digests.sha256 === expected.toLowerCase();
  return false;
}

class EngineRuntime {
  constructor({ root, sources = SOURCES, tarPath = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), onProgress = () => {}, request = https.get } = {}) {
    if (!root) throw new Error("Motor kök klasörü gerekli.");
    this.root = path.resolve(root);
    this.sources = sources;
    this.tarPath = tarPath;
    this.onProgress = onProgress;
    this.request = request;
    this.installs = new Map();
    this.progress = new Map();
  }

  static get sources() { return SOURCES; }

  supports(engineId) {
    return Boolean(this.sources[canonical(engineId)]) && canonical(engineId) !== "node";
  }

  manifestPath(id) {
    return path.join(this.root, id, "current.json");
  }

  readManifest(id) {
    try {
      const manifest = JSON.parse(fs.readFileSync(this.manifestPath(id), "utf8"));
      const binary = path.resolve(this.root, id, manifest.binary);
      if (!binary.startsWith(path.join(this.root, id) + path.sep) || !fs.existsSync(binary)) return null;
      return { ...manifest, binaryPath: binary };
    } catch {
      return null;
    }
  }

  /** Invocation for a managed engine, or null when TaxCLI has not installed it. */
  resolve(engineId) {
    const id = canonical(engineId);
    const source = this.sources[id];
    if (!source || id === "node") return null;
    const manifest = this.readManifest(id);
    if (!manifest) return null;
    if (source.kind === "npm-node-script") {
      const node = this.readManifest("node");
      if (!node) return null;
      return { command: node.binaryPath, prefix: [manifest.binaryPath], kind: "node-script", resolvedCommand: engineId, managed: true, version: manifest.version };
    }
    const pathPrepend = (manifest.pathDirs || []).map((dir) => path.resolve(this.root, id, dir)).filter((dir) => fs.existsSync(dir));
    return { command: manifest.binaryPath, prefix: [], kind: "binary", resolvedCommand: engineId, managed: true, version: manifest.version, pathPrepend };
  }

  status() {
    return Object.fromEntries(Object.keys(this.sources).filter((id) => id !== "node").map((id) => {
      const manifest = this.readManifest(id);
      const source = this.sources[id];
      return [id, {
        id,
        label: source.label,
        license: source.license,
        approxMb: source.approxMb,
        installed: Boolean(manifest) && (source.requires !== "node" || Boolean(this.readManifest("node"))),
        version: manifest?.version || "",
        pinnedVersion: source.displayVersion || source.channel,
        installing: this.installs.has(id),
        progress: this.progress.get(id) || null
      }];
    }));
  }

  emit(id, update) {
    const next = { id, ...this.progress.get(id), ...update };
    this.progress.set(id, next);
    try { this.onProgress(next); } catch { /* progress listeners must not break installs */ }
  }

  install(engineId, release = null) {
    const id = canonical(engineId);
    if (!this.sources[id]) return Promise.reject(new Error("Bu motor TaxCLI içine kurulamıyor."));
    if (this.installs.has(id)) return this.installs.get(id);
    const job = this.runInstall(id, release).then((result) => {
      this.emit(id, { phase: "done", percent: 100, version: result.version, error: "", update: Boolean(release) });
      return result;
    }, (error) => {
      this.emit(id, { phase: "error", error: error.message });
      throw error;
    }).finally(() => this.installs.delete(id));
    this.installs.set(id, job);
    return job;
  }

  /**
   * Latest official release of an installed engine, from the same trusted hosts the
   * pinned install uses. npm releases carry the registry's sha512 integrity; Claude's
   * native build carries the checksum from its signed release manifest.
   */
  async latestRelease(engineId) {
    const id = canonical(engineId);
    const source = this.sources[id];
    if (!source || id === "node") return null;
    if (source.kind === "claude-native") return this.resolveClaudeRelease(source);
    if (!source.package) return null;
    const name = source.package.replaceAll("/", "%2F");
    const latest = JSON.parse(await this.fetchText(`https://registry.npmjs.org/${name}/latest`));
    let version = String(latest?.version || "");
    let dist = latest?.dist;
    // Codex publishes the Windows binary as "<version>-win32-x64" of the same package.
    const suffix = /-(win32-x64)$/.exec(source.version || "")?.[1];
    if (suffix && !version.endsWith(suffix)) {
      version = `${version}-${suffix}`;
      dist = JSON.parse(await this.fetchText(`https://registry.npmjs.org/${name}/${encodeURIComponent(version)}`))?.dist;
    }
    const tarball = String(dist?.tarball || "");
    const integrity = String(dist?.integrity || "");
    if (!versionParts(version) || !tarball.startsWith("https://registry.npmjs.org/") || !integrity.startsWith("sha512-")) {
      throw new Error(`${source.label} için güncel sürüm bilgisi doğrulanamadı.`);
    }
    return { version, url: tarball, expected: integrity };
  }

  /**
   * Updates every engine TaxCLI installed itself to its latest official release.
   * Engines that are running (isBusy) are skipped and picked up on the next check.
   */
  async updateInstalled({ isBusy = () => false } = {}) {
    const results = [];
    for (const id of Object.keys(this.sources)) {
      if (id === "node" || this.installs.has(id)) continue;
      const manifest = this.readManifest(id);
      if (!manifest) continue;
      if (isBusy(id)) { results.push({ id, skipped: "busy" }); continue; }
      try {
        const release = await this.latestRelease(id);
        if (!release || !isNewerVersion(release.version, manifest.version)) { results.push({ id, current: manifest.version }); continue; }
        const result = await this.install(id, release);
        results.push({ id, updated: true, from: manifest.version, version: result.version });
      } catch (error) {
        results.push({ id, error: error.message });
      }
    }
    return results;
  }

  async runInstall(id, release = null) {
    const source = this.sources[id];
    if (source.requires === "node" && !this.readManifest("node")) await this.install("node");
    this.emit(id, { phase: "preparing", percent: 0, error: "" });
    await fsp.mkdir(this.root, { recursive: true });
    const downloads = path.join(this.root, ".downloads");
    await fsp.mkdir(downloads, { recursive: true });

    let version = source.version;
    let url = source.tarball || source.url;
    let expected = source.integrity || source.sha256;
    if (release) {
      ({ version, url, expected } = release);
    } else if (source.kind === "claude-native") {
      ({ version, url, expected } = await this.resolveClaudeRelease(source));
    }
    const current = this.readManifest(id);
    if (current?.version === version) return { id, version, path: current.binaryPath, reused: true };

    const archive = path.join(downloads, `${id}-${version}-${crypto.randomBytes(4).toString("hex")}`);
    const staging = path.join(this.root, id, `.staging-${crypto.randomBytes(4).toString("hex")}`);
    const target = path.join(this.root, id, version);
    try {
      this.emit(id, { phase: "downloading", percent: 0 });
      const digests = await this.download(url, archive, (received, total) => {
        this.emit(id, { phase: "downloading", received, total, percent: total ? Math.min(99, Math.round((received / total) * 100)) : null });
      });
      if (!checkIntegrity(expected, digests)) throw new Error(`${source.label} indirmesi bütünlük doğrulamasından geçmedi; dosya silindi.`);
      this.emit(id, { phase: "extracting", percent: 99 });
      await fsp.rm(staging, { recursive: true, force: true });
      await fsp.mkdir(staging, { recursive: true });
      let binaryRelative;
      const pathDirs = [];
      if (source.kind === "claude-native") {
        await fsp.copyFile(archive, path.join(staging, source.binary));
        binaryRelative = source.binary;
      } else if (source.kind === "zip-binary") {
        await this.extract(archive, staging, [source.member]);
        binaryRelative = source.member;
      } else {
        await this.extract(archive, staging);
        const wanted = source.kind === "npm-node-script" ? path.join("package", ...source.script.split("/")) : null;
        const found = wanted && fs.existsSync(path.join(staging, wanted)) ? path.join(staging, wanted) : await findFile(staging, source.binary || path.basename(source.script));
        if (!found) throw new Error(`${source.label} paketinde ${source.binary || source.script} bulunamadı.`);
        binaryRelative = path.relative(staging, found);
        // Codex ships helper tools (rg) next to the binary under vendor/<triple>/path.
        const helper = path.join(path.dirname(path.dirname(found)), "path");
        if (fs.existsSync(helper)) pathDirs.push(path.relative(staging, helper));
      }
      await fsp.rm(target, { recursive: true, force: true });
      await fsp.rename(staging, target);
      const manifest = {
        version,
        binary: path.join(version, binaryRelative),
        pathDirs: pathDirs.map((dir) => path.join(version, dir)),
        source: url,
        integrity: expected,
        installedAt: new Date().toISOString()
      };
      const temporary = `${this.manifestPath(id)}.tmp`;
      await fsp.writeFile(temporary, JSON.stringify(manifest, null, 2));
      await fsp.rename(temporary, this.manifestPath(id));
      await this.pruneOldVersions(id, version);
      return { id, version, path: path.join(this.root, id, manifest.binary) };
    } finally {
      await fsp.rm(archive, { force: true }).catch(() => {});
      await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
  }

  async resolveClaudeRelease(source) {
    const version = (await this.fetchText(`${source.base}/${source.channel}`)).trim();
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Claude Code sürüm bilgisi alınamadı (bölge veya ağ kısıtı olabilir).");
    const manifest = JSON.parse(await this.fetchText(`${source.base}/${version}/manifest.json`));
    const checksum = String(manifest?.platforms?.[source.platform]?.checksum || "").toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(checksum)) throw new Error("Claude Code paket özeti bulunamadı.");
    return { version, url: `${source.base}/${version}/${source.platform}/${source.binary}`, expected: checksum };
  }

  async pruneOldVersions(id, keep) {
    const directory = path.join(this.root, id);
    for (const entry of await fsp.readdir(directory, { withFileTypes: true }).catch(() => [])) {
      if (entry.isDirectory() && entry.name !== keep && !entry.name.startsWith(".")) {
        await fsp.rm(path.join(directory, entry.name), { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  async remove(engineId) {
    const id = canonical(engineId);
    if (!this.sources[id] || this.installs.has(id)) throw new Error("Motor şu anda kaldırılamaz.");
    await fsp.rm(path.join(this.root, id), { recursive: true, force: true });
    this.progress.delete(id);
    return true;
  }

  open(url, redirects = 0) {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || !TRUSTED_HOSTS.has(parsed.hostname)) {
        reject(new Error(`Güvenilmeyen indirme adresi reddedildi: ${parsed.hostname}`));
        return;
      }
      const request = this.request(parsed, { headers: { "User-Agent": "TaxCLI-engine-runtime" }, timeout: 30000 }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
          response.resume();
          if (redirects >= 5) return reject(new Error("Çok fazla yönlendirme."));
          return resolve(this.open(new URL(response.headers.location, parsed).toString(), redirects + 1));
        }
        if (response.statusCode !== 200) {
          response.resume();
          return reject(new Error(`İndirme başarısız (HTTP ${response.statusCode}).`));
        }
        resolve(response);
      });
      request.on("timeout", () => request.destroy(new Error("İndirme zaman aşımına uğradı.")));
      request.on("error", reject);
    });
  }

  async fetchText(url) {
    const response = await this.open(url);
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new Error("Yanıt beklenenden büyük.");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  async download(url, destination, onBytes) {
    const response = await this.open(url);
    const total = Number(response.headers["content-length"]) || 0;
    if (total > MAX_DOWNLOAD_BYTES) throw new Error("İndirme boyutu sınırı aşıyor.");
    const sha512 = crypto.createHash("sha512");
    const sha256 = crypto.createHash("sha256");
    const out = fs.createWriteStream(destination, { flags: "wx" });
    let received = 0;
    let lastTick = 0;
    try {
      for await (const chunk of response) {
        received += chunk.length;
        if (received > MAX_DOWNLOAD_BYTES) throw new Error("İndirme boyutu sınırı aşıyor.");
        sha512.update(chunk);
        sha256.update(chunk);
        if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
        const now = Date.now();
        if (now - lastTick > 250) { lastTick = now; onBytes(received, total); }
      }
    } finally {
      await new Promise((resolve) => out.end(resolve));
    }
    onBytes(received, total);
    return { sha512: sha512.digest("base64"), sha256: sha256.digest("hex") };
  }

  extract(archive, destination, members = []) {
    return new Promise((resolve, reject) => {
      // Windows' bsdtar reads .tgz and .zip, and refuses absolute or ".." member paths.
      const child = spawn(this.tarPath, ["-xf", archive, "-C", destination, ...members], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      let stderr = "";
      child.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });
      child.on("error", reject);
      child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Paket açılamadı: ${stderr.trim().slice(-300) || `tar ${code}`}`))));
    });
  }
}

async function findFile(root, name, depth = 6) {
  const wanted = name.toLowerCase();
  async function visit(directory, level) {
    for (const entry of await fsp.readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === wanted) return full;
    }
    if (level >= depth) return null;
    for (const entry of await fsp.readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        const found = await visit(path.join(directory, entry.name), level + 1);
        if (found) return found;
      }
    }
    return null;
  }
  return visit(root, 0);
}

module.exports = { EngineRuntime, SOURCES, canonical, checkIntegrity, findFile, isNewerVersion };
