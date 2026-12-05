const fs = require("node:fs/promises");
const path = require("node:path");

// User skill library → per-run SKILL.md files under <project>/.taxcli/skills.
// "auto" skills are listed by name + description so the agent reads the file only
// when the task matches (progressive disclosure); "always" skills are inlined.
const MAX_SKILLS = 40;
const MAX_INSTRUCTIONS = 12000;
const MAX_ALWAYS_INLINE = 6000;
const MARKER = ".taxcli-skill";

function slugify(value) {
  const map = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  return String(value || "").replace(/[çğıöşüÇĞİÖŞÜ]/g, (char) => map[char]).toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "skill";
}

function sanitizeSkills(value) {
  if (!Array.isArray(value)) return [];
  const used = new Set();
  const skills = [];
  for (const item of value.slice(0, MAX_SKILLS)) {
    const name = String(item?.name || "").replace(/[\r\n]+/g, " ").trim().slice(0, 80);
    const instructions = String(item?.instructions || "").trim().slice(0, MAX_INSTRUCTIONS);
    if (!name || !instructions) continue;
    let slug = slugify(item?.slug || name);
    while (used.has(slug)) slug = `${slug}-${used.size + 1}`;
    used.add(slug);
    skills.push({
      slug,
      name,
      description: String(item?.description || "").replace(/[\r\n]+/g, " ").trim().slice(0, 400),
      mode: item?.mode === "always" ? "always" : "auto",
      instructions
    });
  }
  return skills;
}

function renderSkillMarkdown(skill) {
  const yaml = (text) => JSON.stringify(String(text || ""));
  return `---\nname: ${yaml(skill.name)}\ndescription: ${yaml(skill.description || skill.name)}\n---\n\n# ${skill.name}\n\n${skill.instructions}\n`;
}

async function ensureSafeDirectory(projectPath, relative) {
  let current = path.resolve(projectPath);
  for (const part of relative.split("/")) {
    current = path.join(current, part);
    const info = await fs.lstat(current).catch(() => null);
    if (info && (info.isSymbolicLink() || !info.isDirectory())) throw new Error(`${relative} klasörü sembolik bağlantı veya dosya olamaz.`);
    if (!info) await fs.mkdir(current);
  }
  return current;
}

async function syncSkillFiles(projectPath, skills) {
  const root = await ensureSafeDirectory(projectPath, ".taxcli/skills");
  const keep = new Set(skills.map((skill) => skill.slug));
  // Remove skills TaxCLI wrote earlier that are no longer enabled (marker file only).
  for (const entry of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || keep.has(entry.name)) continue;
    const dir = path.join(root, entry.name);
    if (await fs.access(path.join(dir, MARKER)).then(() => true).catch(() => false)) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
  const written = [];
  for (const skill of skills) {
    const dir = path.join(root, skill.slug);
    const info = await fs.lstat(dir).catch(() => null);
    if (info && (info.isSymbolicLink() || !info.isDirectory())) continue;
    if (!info) await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, "SKILL.md"), renderSkillMarkdown(skill), "utf8");
    await fs.writeFile(path.join(dir, MARKER), "managed by TaxCLI\n", "utf8");
    written.push({ ...skill, file: `.taxcli/skills/${skill.slug}/SKILL.md` });
  }
  return written;
}

function skillDirectives(written) {
  const directives = [];
  const auto = written.filter((skill) => skill.mode === "auto");
  const always = written.filter((skill) => skill.mode === "always");
  if (auto.length) {
    directives.push(`Kullanıcının skill kütüphanesi: görev aşağıdaki açıklamalardan birine uyuyorsa çalışmaya başlamadan önce ilgili SKILL.md dosyasını oku ve talimatlarını uygula; uymayanları okuma.\n${auto.map((skill) => `  • ${skill.name} — ${skill.description || "açıklama yok"} (${skill.file})`).join("\n")}`);
  }
  let budget = MAX_ALWAYS_INLINE;
  for (const skill of always) {
    const body = skill.instructions.length > budget ? `${skill.instructions.slice(0, Math.max(0, budget))}\n… (tamamı: ${skill.file})` : skill.instructions;
    budget -= body.length;
    directives.push(`Her zaman uygulanan skill — ${skill.name}:\n${body}`);
    if (budget <= 0) break;
  }
  return directives;
}

module.exports = { sanitizeSkills, syncSkillFiles, skillDirectives, renderSkillMarkdown, slugify };
