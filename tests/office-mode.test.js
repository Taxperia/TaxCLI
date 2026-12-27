const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const office = require("../src/office-mode");

test("office team keeps one manager and unique employee ids", () => {
  const team = office.normalizeTeam([
    { id: "boss", name: "Ada", role: "manager", engineId: "codex" },
    { id: "boss", name: "İkinci", role: "manager", engineId: "gemini" },
    { id: "dev", name: "Mert", role: "developer", engineId: "codex" }
  ]);
  assert.equal(team.filter((member) => member.role === "manager").length, 1);
  assert.equal(new Set(team.map((member) => member.id)).size, team.length);
  assert.equal(office.workersOf(team).length, 2);
});

test("office members retain only valid ChatGPT account profile ids", () => {
  const accountId = "d6db8242-10bd-47eb-9656-f19fded972c5";
  assert.equal(office.normalizeMember({ role: "developer", accountId }).accountId, accountId);
  assert.equal(office.normalizeMember({ role: "developer", accountId: "../../auth.json" }).accountId, "");
});

test("office members retain safe character presets", () => {
  assert.equal(office.normalizeMember({ role: "designer", avatarPreset: "rose" }).avatarPreset, "rose");
  assert.equal(office.normalizeMember({ role: "designer", avatarPreset: "../../rose" }).avatarPreset, "");
});

test("office exposes separate frontend and backend specialties", () => {
  assert.match(office.roles.frontend.defaultInstructions, /arayüz/i);
  assert.match(office.roles.backend.defaultInstructions, /API/i);
  const roles = office.defaultTeam.map((member) => member.role);
  assert.ok(roles.includes("frontend"));
  assert.ok(roles.includes("backend"));
});

test("legacy office roles migrate instead of collapsing to quality reviewers", () => {
  const team = office.normalizeTeam([
    { id: "boss", name: "Ada", role: "lead" },
    { id: "frontend-old", name: "UI Uzmanı", role: "reviewer" },
    { id: "api-old", name: "API Uzmanı", role: "reviewer" },
    { id: "visual-old", name: "Tasarımcı", specialty: "visual designer" }
  ], { repairCollapsedRoles: true });

  assert.deepEqual(team.map((member) => member.role), ["manager", "frontend", "backend", "designer"]);
  assert.equal(office.normalizeMember({ role: "coder" }).role, "developer");
  assert.equal(office.normalizeMember({ role: "security-auditor" }).role, "security");
});

test("manager JSON plan is parsed and missing workers receive fallback assignments", () => {
  const team = office.normalizeTeam(office.defaultTeam.slice(0, 3));
  const plan = office.parsePlan(`\`\`\`json
  {"summary":"Böl ve doğrula","assignments":[{"workerId":"backend","task":"API'yi uygula","acceptance":"Testler geçsin"}],"integrationCriteria":["Test"]}
  \`\`\``, "Bir API geliştir", team);
  assert.equal(plan.summary, "Böl ve doğrula");
  assert.equal(plan.assignments.length, 2);
  assert.equal(plan.assignments.find((item) => item.workerId === "backend").task, "API'yi uygula");
  assert.ok(plan.assignments.find((item) => item.workerId === "frontend").task);
});

test("worker and synthesis prompts carry the office contract", () => {
  const team = office.normalizeTeam(office.defaultTeam);
  const worker = team.find((member) => member.role === "security");
  const workerPrompt = office.buildWorkerPrompt({
    task: "Uygulamayı geliştir",
    worker,
    assignment: { task: "Kimlik doğrulamayı incele", acceptance: "Tehdit modeli" },
    managerName: "Ada",
    workspacePath: "C:/variant/security"
  });
  assert.match(workerPrompt, /Dosya değiştirme; yalnızca incele/);
  assert.match(workerPrompt, /soru sorma ve onay bekleme/);
  assert.match(workerPrompt, /Kimlik doğrulamayı incele/);

  const synthesis = office.buildSynthesisPrompt({
    task: "Uygulamayı geliştir",
    manager: office.managerOf(team),
    plan: { summary: "Plan", integrationCriteria: ["Güvenlik"] },
    results: [{ worker, workspacePath: "C:/variant/security", answer: "Bulgu", error: "" }]
  });
  assert.match(synthesis, /ana projede/i);
  assert.match(synthesis, /Kullanıcıya soru sorma/);
  assert.match(synthesis, /Bulgu/);
});

test("planning prompt requires non-overlapping frontend and backend work", () => {
  const prompt = office.buildPlanningPrompt("Bir web sitesi geliştir", office.defaultTeam);
  assert.match(prompt, /frontend ile backend'e ayrı ver/i);
  assert.match(prompt, /Aynı dosyayı iki çalışana verme/i);
  assert.match(prompt, /endpoint, veri şekli ve hata biçimini/i);
  assert.match(prompt, /kullanıcıya soru sorma veya onay bekleme YOK/);
  assert.match(prompt, /"frontend", "backend"/);
});

test("manager plans are recovered from prose, names and nested braces", () => {
  const team = office.normalizeTeam(office.defaultTeam.slice(0, 3));
  const answer = `İşte planım {kısa not}:
{"summary":"API önce","assignments":[{"workerId":"Deniz","task":"POST /api/items ekle {id, name}","acceptance":"201 döner","ownedPaths":["server/"]},{"workerId":"frontend","task":"Liste ekranı","ownedPaths":["web/"]}]}
Onay verirsen başlarım.`;
  const plan = office.parsePlan(answer, "Liste uygulaması", team);
  assert.equal(plan.fallback, undefined);
  assert.equal(plan.assignments.find((item) => item.workerId === "backend").task, "POST /api/items ekle {id, name}");
  assert.deepEqual(plan.assignments.find((item) => item.workerId === "frontend").ownedPaths, ["web/"]);
});

test("unreadable plans fall back to non-overlapping role slices", () => {
  const team = office.normalizeTeam(office.defaultTeam);
  const plan = office.parsePlan("Önce birkaç soru sormam gerekiyor: hangi dil?", "Bir web sitesi geliştir", team);
  assert.equal(plan.fallback, true);
  const tasks = plan.assignments.map((item) => item.task);
  assert.equal(new Set(tasks).size, tasks.length, "every worker gets a distinct slice");
  assert.match(plan.assignments.find((item) => item.workerId === "frontend").task, /yalnızca arayüz/);
  assert.match(plan.assignments.find((item) => item.workerId === "backend").task, /yalnızca sunucu/);
  assert.match(plan.assignments.find((item) => item.workerId === "security").task, /Kod yazmadan/);
});

test("worker prompts list teammates and synthesis reports TaxCLI's merge", () => {
  const team = office.normalizeTeam(office.defaultTeam);
  const frontend = team.find((member) => member.role === "frontend");
  const backend = team.find((member) => member.role === "backend");
  const prompt = office.buildWorkerPrompt({
    task: "Uygulama", worker: frontend,
    assignment: { task: "Ekranı yap", acceptance: "Çalışsın", ownedPaths: ["web/"] },
    managerName: "Ada", workspacePath: "C:/w/frontend",
    teammates: [{ workerId: "backend", name: "Deniz", task: "API yaz", ownedPaths: ["server/"] }]
  });
  assert.match(prompt, /DEĞİŞTİREBİLECEĞİN DOSYALAR: web\//);
  assert.match(prompt, /Deniz: API yaz \(dosyalar: server\/\)/);
  const synthesis = office.buildSynthesisPrompt({
    task: "Uygulama", manager: office.managerOf(team), plan: { summary: "Plan", integrationCriteria: [] },
    results: [{ worker: frontend, answer: "x".repeat(50000) }, { worker: backend, answer: "API tamam" }],
    merge: {
      applied: [{ workerId: "backend", kind: "added", path: "server/api.js" }],
      conflicts: [{ path: "package.json", workers: ["frontend", "backend"], reason: "multiple-workers" }],
      conflictDiffs: [{ path: "package.json", workerId: "frontend", diff: "+\"web\": true" }]
    },
    budget: 20000
  });
  assert.match(synthesis, /ZATEN UYGULADIĞI[\s\S]*\[Deniz\] added: server\/api\.js/);
  assert.match(synthesis, /package\.json — birden fazla çalışan değiştirdi: Mert, Deniz/);
  assert.match(synthesis, /```diff\n\+"web": true\n```/);
  assert.ok(synthesis.length < 26000, "worker reports are clipped to the budget");
});

test("office worker UI coalesces rapid toggles and throttles streamed markdown", () => {
  const appSource = fs.readFileSync(path.join(__dirname, "../src/app.js"), "utf8");
  const styles = fs.readFileSync(path.join(__dirname, "../src/styles.css"), "utf8");
  const dashboardSource = appSource.slice(appSource.indexOf("const officeWorkerToggleFrames"), appSource.indexOf("function officeOutput"));

  assert.match(appSource, /const richTextRenderTimers = new WeakMap\(\)/);
  assert.match(appSource, /compactWorker \? 120 : 32/);
  assert.match(dashboardSource, /button\.dataset\.toggleBusy === "1"/);
  assert.match(dashboardSource, /requestAnimationFrame/);
  assert.doesNotMatch(dashboardSource, /button\.innerHTML/);
  assert.match(styles, /\.office-worker-card \{ contain:layout paint;/);
  assert.match(styles, /\.office-worker-toggle\.busy \{ pointer-events:none;/);
});

test("every role is complete: own fallback task, colour and translated name", () => {
  const fs = require("node:fs"), path = require("node:path");
  const css = fs.readFileSync(path.join(__dirname, "../src/styles.css"), "utf8");
  const english = fs.readFileSync(path.join(__dirname, "../src/locales/en.js"), "utf8");
  const roles = Object.keys(office.roles).filter((role) => role !== "manager");
  const tasks = new Set();
  for (let i = 0; i < roles.length; i += 7) {
    const team = [{ id: "m", name: "M", role: "manager" }, ...roles.slice(i, i + 7).map((role) => ({ id: role, name: role, role }))];
    for (const item of office.fallbackPlan("HEDEF", team).assignments) tasks.add(item.task);
  }
  assert.equal(tasks.size, roles.length);
  for (const role of Object.keys(office.roles)) {
    assert.ok(css.includes(`[data-office-role="${role}"]`), role);
    assert.ok(english.includes(`"${office.roles[role].label}"`), `${role} has no translation`);
    assert.equal(office.normalizeMember({ role }).role, role);
  }
  assert.equal(office.roleFromValue("QA"), "tester");
  assert.equal(office.isReadOnlyRole("performance"), true);
  assert.equal(office.isReadOnlyRole("tester"), false);
});

test("plans with a trailing comma, other letter case or split work are still understood", () => {
  const team = [{ id: "m", name: "M", role: "manager" }, { id: "web", name: "Mert", role: "frontend" }];
  const plan = office.parsePlan('Plan: {"summary":"s","assignments":[{"workerId":"WEB","task":"one"},{"workerId":"web","task":"two"},]}', "goal", team);
  assert.equal(plan.fallback, undefined);
  assert.equal(plan.assignments[0].task, "one\n\ntwo");
});

test("many conflicts keep the integration prompt under the run limit", () => {
  const team = [{ id: "m", name: "M", role: "manager" }, { id: "a", name: "A", role: "frontend" }];
  const conflicts = Array.from({ length: 40 }, (_, i) => ({ path: `f${i}.js`, workers: ["a"], reason: "unfinished-worker" }));
  const prompt = office.buildSynthesisPrompt({
    task: "t", manager: office.managerOf(team), plan: { summary: "", assignments: [] }, results: [{ worker: { ...team[1] }, answer: "x".repeat(50000) }],
    merge: { conflicts, conflictRoot: ".taxcli/office-conflicts/x", conflictDiffs: Array.from({ length: 48 }, () => ({ path: "f.js", workerId: "a", diff: "y".repeat(3500) })) }
  });
  assert.ok(prompt.length < 60000, String(prompt.length));
  assert.match(prompt, /office-conflicts\/x/);
});
