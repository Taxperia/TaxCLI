const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { walkProject } = require("./workspace-services");
const { diffHunks, safeFile } = require("./change-review");

// Deterministic merge of AI Office worker workspaces back into the source project.
// Workers edit isolated copies; asking the manager model to re-type their work
// was the main source of drift. TaxCLI applies changes that touch disjoint files
// itself and hands only real conflicts (with diffs) to the manager.

const sha = (buffer) => crypto.createHash("sha256").update(buffer).digest("hex");

async function hashTree(root) {
  const inventory = await walkProject(root);
  const hashes = new Map();
  for (const file of inventory.files) {
    const relative = String(file.path).replaceAll("\\", "/");
    const target = await safeFile(root, relative).catch(() => null);
    if (!target) continue;
    hashes.set(relative, sha(await fs.readFile(target)));
  }
  return hashes;
}

function diffTrees(baseline, after) {
  const changes = [];
  for (const relative of new Set([...baseline.keys(), ...after.keys()])) {
    const before = baseline.get(relative) ?? null;
    const now = after.get(relative) ?? null;
    if (before === now) continue;
    changes.push({ path: relative, kind: before == null ? "added" : now == null ? "deleted" : "modified", afterHash: now });
  }
  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

function planMerge({ baseline, current, workers }) {
  const byPath = new Map();
  for (const worker of workers) {
    if (worker.readOnly) continue;
    for (const change of worker.changes) {
      if (!byPath.has(change.path)) byPath.set(change.path, []);
      byPath.get(change.path).push({ workerId: worker.workerId, ...change });
    }
  }
  const apply = [];
  const conflicts = [];
  for (const [relative, edits] of [...byPath.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const sourceMoved = (current.get(relative) ?? null) !== (baseline.get(relative) ?? null);
    const outcomes = new Set(edits.map((edit) => edit.afterHash ?? "<deleted>"));
    if (sourceMoved) {
      conflicts.push({ path: relative, workers: edits.map((edit) => edit.workerId), reason: "source-changed" });
    } else if (outcomes.size > 1) {
      conflicts.push({ path: relative, workers: edits.map((edit) => edit.workerId), reason: "multiple-workers" });
    } else {
      // Identical results from several workers are not a conflict; credit the first.
      apply.push({ path: relative, kind: edits[0].kind, workerId: edits[0].workerId, workers: edits.map((edit) => edit.workerId) });
    }
  }
  return { apply, conflicts };
}

async function applyMerge({ source, workspaces, plan }) {
  const applied = [];
  const failed = [];
  for (const item of plan.apply) {
    try {
      const target = await safeFile(source, item.path);
      if (item.kind === "deleted") {
        await fs.rm(target, { force: true });
      } else {
        const origin = await safeFile(workspaces.get(item.workerId), item.path);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.copyFile(origin, target);
      }
      applied.push(item);
    } catch (error) {
      failed.push({ ...item, error: error.message });
    }
  }
  return { applied, failed };
}

async function readText(root, relative) {
  const target = await safeFile(root, relative).catch(() => null);
  if (!target) return "";
  // A missing file is an empty side of the diff (added/deleted), not a binary one.
  const buffer = await fs.readFile(target).catch((error) => (error?.code === "ENOENT" ? Buffer.alloc(0) : null));
  if (!buffer || buffer.includes(0)) return null;
  return buffer.toString("utf8");
}

function renderUnified(relative, before, after, budget) {
  if (before === null || after === null) return `--- ${relative}\n(binary dosya)\n`;
  const hunks = diffHunks(before || "", after || "");
  let out = `--- a/${relative}\n+++ b/${relative}\n`;
  for (const hunk of hunks) {
    const block = `@@ -${hunk.oldStart + 1},${hunk.oldLines.length} +${hunk.newStart + 1},${hunk.newLines.length} @@\n`
      + hunk.oldLines.map((line) => `-${line.endsWith("\n") ? line : `${line}\n`}`).join("")
      + hunk.newLines.map((line) => `+${line.endsWith("\n") ? line : `${line}\n`}`).join("");
    if (out.length + block.length > budget) {
      out += `… (${hunks.length} değişiklik bloğunun kalanı kısaltıldı)\n`;
      break;
    }
    out += block;
  }
  return out;
}

async function diffExcerpt({ source, workspace, relative, budget = 4000 }) {
  const before = await readText(source, relative);
  const after = await readText(workspace, relative);
  return renderUnified(relative, before, after, budget);
}

module.exports = { hashTree, diffTrees, planMerge, applyMerge, diffExcerpt, renderUnified };
