(function exposeOfficeMode(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.TaxCliOffice = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createOfficeMode() {
  "use strict";

  const ROLE_DEFINITIONS = Object.freeze({
    manager: {
      label: "Ofis yöneticisi",
      icon: "fa-solid fa-user-tie",
      color: "#9cff72",
      defaultInstructions: "İşi uzmanlara böl, bağımlılıkları yönet, çıktıları eleştir ve en iyi sonucu ana projede birleştir."
    },
    developer: {
      label: "Yazılım geliştirici",
      icon: "fa-solid fa-code",
      color: "#73e6c0",
      defaultInstructions: "Kod tabanını incele, görevini uygula, test et ve değişiklikleri açıkça raporla."
    },
    frontend: {
      label: "Frontend geliştirici",
      icon: "fa-solid fa-display",
      color: "#72d9ff",
      defaultInstructions: "Arayüzü, istemci tarafı davranışlarını, erişilebilirliği ve responsive görünümü uygula; bileşen sınırlarını ve doğrulamayı açıkça raporla."
    },
    backend: {
      label: "Backend geliştirici",
      icon: "fa-solid fa-server",
      color: "#7ee6a8",
      defaultInstructions: "API, veri modeli, iş kuralları, kimlik doğrulama ve sunucu tarafı testlerini uygula; frontend için entegrasyon sözleşmesini açıkça belirt."
    },
    designer: {
      label: "Görsel tasarımcı",
      icon: "fa-solid fa-palette",
      color: "#f49ad2",
      defaultInstructions: "Arayüz, görsel dil ve kullanıcı deneyimini tasarla; mümkünse proje içinde kullanılabilir SVG/CSS/görsel varlık üret."
    },
    researcher: {
      label: "Fikir ve araştırma",
      icon: "fa-solid fa-lightbulb",
      color: "#f2c879",
      defaultInstructions: "Alternatif fikirler, kullanıcı ihtiyaçları, ürün fırsatları ve uygulanabilir öneriler üret."
    },
    security: {
      label: "Güvenlik denetçisi",
      icon: "fa-solid fa-shield-halved",
      color: "#82b8ff",
      defaultInstructions: "Tehdit modeli çıkar, güvenlik ve gizlilik açıklarını denetle, doğrulanabilir düzeltmeler öner."
    },
    tester: {
      label: "Test mühendisi",
      icon: "fa-solid fa-vial",
      color: "#8fe3c0",
      defaultInstructions: "Birim, entegrasyon ve uçtan uca testleri yaz ve çalıştır; hata senaryolarını ve kenar durumları kapsa, uygulama kodunu yalnızca test edilebilirlik için gerekirse değiştir."
    },
    devops: {
      label: "DevOps ve yayın uzmanı",
      icon: "fa-solid fa-gears",
      color: "#ffb27a",
      defaultInstructions: "CI/CD, derleme, paketleme, kapsayıcı ve yayın yapılandırmasını hazırla; hiçbir yere dağıtım yapma ve gizli değerleri dosyalara yazma."
    },
    database: {
      label: "Veritabanı uzmanı",
      icon: "fa-solid fa-database",
      color: "#6fc7e8",
      defaultInstructions: "Şema, geri alınabilir migration, indeks ve sorguları tasarla ve uygula; veri kaybı riski taşıyan adımları açıkça raporla."
    },
    writer: {
      label: "Teknik yazar",
      icon: "fa-solid fa-pen-nib",
      color: "#e3d27a",
      defaultInstructions: "README, kullanım kılavuzu, API belgesi ve değişiklik günlüğünü koda bakarak yaz; doğrulamadığın davranışı belgeleme."
    },
    localization: {
      label: "Yerelleştirme uzmanı",
      icon: "fa-solid fa-language",
      color: "#b7a6ff",
      defaultInstructions: "Çeviri dosyalarını, çevrilmemiş metinleri, tarih, sayı ve çoğul biçimlerini tamamla; anahtarların tüm dillerde bulunduğunu doğrula."
    },
    performance: {
      label: "Performans uzmanı",
      icon: "fa-solid fa-gauge-high",
      color: "#ff9d9d",
      defaultInstructions: "Yavaş sorgu, gereksiz iş, bellek ve paket boyutu sorunlarını ölçüme dayanarak bul; beklenen kazancıyla birlikte somut düzeltmeler öner."
    },
    reviewer: {
      label: "Kalite denetçisi",
      icon: "fa-solid fa-magnifying-glass-check",
      color: "#d1a4ff",
      defaultInstructions: "Gereksinimler, kod kalitesi, testler, erişilebilirlik ve kenar durumları açısından bağımsız inceleme yap."
    }
  });

  const DEFAULT_TEAM = Object.freeze([
    { id: "manager", name: "Ada", role: "manager", engineId: "codex", accountId: "", model: "", enabled: true, avatar: "", instructions: "" },
    { id: "frontend", name: "Mert", role: "frontend", engineId: "codex", accountId: "", model: "", enabled: true, avatar: "", instructions: "" },
    { id: "backend", name: "Deniz", role: "backend", engineId: "opencode", accountId: "", model: "", enabled: true, avatar: "", instructions: "" },
    { id: "designer", name: "Lina", role: "designer", engineId: "gemini", model: "", enabled: true, avatar: "", instructions: "" },
    { id: "researcher", name: "Ece", role: "researcher", engineId: "opencode", model: "", enabled: true, avatar: "", instructions: "" },
    { id: "security", name: "Atlas", role: "security", engineId: "copilot", model: "", enabled: true, avatar: "", instructions: "" }
  ]);

  const ROLE_ALIASES = Object.freeze({
    lead: "manager",
    boss: "manager",
    owner: "manager",
    "team-lead": "manager",
    yonetici: "manager",
    "ofis-yoneticisi": "manager",
    coder: "developer",
    engineer: "developer",
    "software-developer": "developer",
    "software-engineer": "developer",
    kodlayici: "developer",
    "yazilim-gelistirici": "developer",
    ui: "frontend",
    "ui-developer": "frontend",
    "front-end": "frontend",
    "frontend-developer": "frontend",
    arayuz: "frontend",
    api: "backend",
    server: "backend",
    "back-end": "backend",
    "backend-developer": "backend",
    tasarimci: "designer",
    "gorsel-tasarimci": "designer",
    research: "researcher",
    planner: "researcher",
    arastirmaci: "researcher",
    security_auditor: "security",
    "security-auditor": "security",
    "guvenlik-denetcisi": "security",
    quality: "reviewer",
    qa: "tester",
    test: "tester",
    "test-engineer": "tester",
    "test-muhendisi": "tester",
    ops: "devops",
    sre: "devops",
    release: "devops",
    "devops-ve-yayin-uzmani": "devops",
    db: "database",
    dba: "database",
    "database-engineer": "database",
    "veritabani-uzmani": "database",
    docs: "writer",
    documentation: "writer",
    "technical-writer": "writer",
    "teknik-yazar": "writer",
    i18n: "localization",
    l10n: "localization",
    translator: "localization",
    "yerellestirme-uzmani": "localization",
    perf: "performance",
    "performans-uzmani": "performance",
    analyst: "reviewer",
    "quality-reviewer": "reviewer",
    "kalite-denetcisi": "reviewer"
  });

  function foldRoleText(value) {
    return String(value || "")
      .trim()
      .toLocaleLowerCase("tr-TR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[ıİ]/g, "i")
      .replace(/ş/g, "s")
      .replace(/ğ/g, "g")
      .replace(/ç/g, "c")
      .replace(/ö/g, "o")
      .replace(/ü/g, "u")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function roleFromValue(value) {
    const token = foldRoleText(value);
    if (ROLE_DEFINITIONS[token]) return token;
    return ROLE_ALIASES[token] || "";
  }

  function inferRoleFromMember(member, { includeRole = true } = {}) {
    const directFields = [
      ...(includeRole ? [member?.role] : []),
      member?.specialty,
      member?.type,
      member?.agentRole,
      member?.profile,
      member?.profileId
    ];
    for (const value of directFields) {
      const role = roleFromValue(value);
      if (role) return role;
    }

    const evidence = foldRoleText([
      member?.id,
      member?.name,
      member?.title,
      member?.specialty,
      member?.instructions
    ].filter(Boolean).join(" "));
    const patterns = [
      ["manager", /(^|-)(manager|yonetici|team-lead|lead|boss|owner)(-|$)/],
      ["security", /(^|-)(security|guvenlik)(-|$)/],
      ["database", /(^|-)(database|dba|veritabani|sql|migration)(-|$)/],
      ["devops", /(^|-)(devops|sre|ci-cd|deployment)(-|$)/],
      ["localization", /(^|-)(localization|i18n|l10n|yerellestirme|translator|ceviri)(-|$)/],
      ["performance", /(^|-)(performance|performans)(-|$)/],
      ["writer", /(^|-)(technical-writer|teknik-yazar|documentation|dokumantasyon)(-|$)/],
      ["tester", /(^|-)(tester|qa|test-engineer|test-muhendisi)(-|$)/],
      ["frontend", /(^|-)(frontend|front-end|ui|arayuz|react)(-|$)/],
      ["backend", /(^|-)(backend|back-end|api|server|sunucu|veri)(-|$)/],
      ["designer", /(^|-)(designer|design|tasarimci|tasarim|gorsel|ux)(-|$)/],
      ["researcher", /(^|-)(researcher|research|arastirmaci|arastirma|fikir|planner)(-|$)/],
      ["developer", /(^|-)(developer|coder|engineer|kodlayici|kod|yazilim)(-|$)/],
      ["reviewer", /(^|-)(reviewer|quality|kalite|analyst|denetci)(-|$)/]
    ];
    return patterns.find(([, pattern]) => pattern.test(evidence))?.[0] || "";
  }

  function slug(value, fallback = "agent") {
    const clean = String(value || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
    return clean || fallback;
  }

  function normalizeMember(member, index = 0, { repairCollapsedRole = false } = {}) {
    const declaredRole = roleFromValue(member?.role);
    const recoveredRole = inferRoleFromMember(member);
    let role = declaredRole || recoveredRole || DEFAULT_TEAM[index]?.role || "reviewer";
    if (repairCollapsedRole && role === "reviewer") {
      const evidenceRole = inferRoleFromMember(member, { includeRole: false });
      if (evidenceRole && evidenceRole !== "reviewer") role = evidenceRole;
    }
    return {
      id: slug(member?.id || `${role}-${index + 1}`),
      name: String(member?.name || ROLE_DEFINITIONS[role].label).trim().slice(0, 40) || ROLE_DEFINITIONS[role].label,
      role,
      engineId: String(member?.engineId || "codex").trim().toLowerCase(),
      accountId: /^[a-f0-9-]{20,64}$/i.test(String(member?.accountId || "")) ? String(member.accountId) : "",
      model: String(member?.model || "").trim().slice(0, 160),
      enabled: member?.enabled !== false,
      avatar: /^data:image\/(png|jpe?g|webp);base64,/i.test(String(member?.avatar || "")) ? String(member.avatar).slice(0, 350000) : "",
      avatarPreset: /^[a-z0-9-]{1,24}$/i.test(String(member?.avatarPreset || "")) ? String(member.avatarPreset) : "",
      instructions: String(member?.instructions || "").trim().slice(0, 4000)
    };
  }

  function normalizeTeam(value, { repairCollapsedRoles = false } = {}) {
    const source = Array.isArray(value) && value.length ? value : DEFAULT_TEAM;
    const used = new Set();
    const team = source.slice(0, 8).map((member, index) => normalizeMember(member, index, { repairCollapsedRole: repairCollapsedRoles })).map((member, index) => {
      let id = member.id;
      while (used.has(id)) id = `${member.id}-${index + 1}`;
      used.add(id);
      return { ...member, id };
    });
    const managers = team.filter((member) => member.role === "manager");
    if (!managers.length && team.length) team[0].role = "manager";
    let foundManager = false;
    for (const member of team) {
      if (member.role !== "manager") continue;
      if (!foundManager) foundManager = true;
      else member.role = "reviewer";
    }
    return team;
  }

  function roleDefinition(role) {
    return ROLE_DEFINITIONS[role] || ROLE_DEFINITIONS.reviewer;
  }

  function managerOf(team) {
    return normalizeTeam(team).find((member) => member.role === "manager" && member.enabled)
      || normalizeTeam(team).find((member) => member.enabled)
      || null;
  }

  function workersOf(team) {
    const normalized = normalizeTeam(team);
    const manager = managerOf(normalized);
    return normalized.filter((member) => member.enabled && member.id !== manager?.id);
  }

  const READ_ONLY_ROLES = Object.freeze(["security", "researcher", "reviewer", "performance"]);
  const IMPLEMENTING_ROLES = Object.freeze(["developer", "frontend", "backend", "designer", "tester", "devops", "database", "writer", "localization"]);

  function isReadOnlyRole(role) {
    return READ_ONLY_ROLES.includes(role);
  }

  function buildPlanningPrompt(task, team) {
    const manager = managerOf(team);
    const workers = workersOf(team);
    const roster = workers.map((worker) => {
      const role = roleDefinition(worker.role);
      const mode = isReadOnlyRole(worker.role) ? "salt okunur (kod değiştirmez)" : "kod/dosya değiştirebilir";
      return `- workerId "${worker.id}": ${worker.name} — ${role.label} — ${mode}\n  Uzmanlık: ${worker.instructions || role.defaultInstructions}`;
    }).join("\n");
    const ids = workers.map((worker) => `"${worker.id}"`).join(", ");
    return `[TaxCLI AI OFİSİ — YÖNETİCİ PLANLAMASI]
Sen ${manager?.name || "ofis yöneticisi"} adlı yöneticisin. Kullanıcının hedefini aşağıdaki uzmanlara paylaştıracaksın.
Bu aşamada yalnızca plan üretirsin: dosya değiştirme, komut çalıştırma, kullanıcıya soru sorma veya onay bekleme YOK.
Projeyi anlamak için gerekirse dosyaları okuyabilirsin; ama yanıtın yalnızca aşağıdaki JSON nesnesi olmalı.

KULLANICI HEDEFİ:
${String(task || "").trim()}

OFİS KADROSU:
${roster || "Etkin çalışan yok."}

Dağıtım kuralları:
1. Her etkin çalışana tam olarak bir görev ver; workerId değeri yalnızca şunlardan biri olabilir: ${ids || "—"}.
2. Görevleri dosya/modül sınırlarına göre böl. Aynı dosyayı iki çalışana verme; "ownedPaths" alanında her çalışanın değiştirebileceği dosya veya klasörleri yaz.
3. Hem arayüz hem sunucu işi varsa frontend ile backend'e ayrı ver; endpoint, veri şekli ve hata biçimini "acceptance" içinde sözleşme olarak yaz.
4. Salt okunur çalışanlara (güvenlik, araştırma, kalite, performans) kod yazanların işini tekrar etmeyen inceleme/araştırma görevi ver; ownedPaths boş dizi olsun.
5. Görev metinleri somut olsun: hangi dosya, hangi davranış, nasıl doğrulanacak. Kullanıcı hedefini olduğu gibi kopyalama.
6. Hedef küçükse herkese iş uydurma: gereksiz çalışanlara "Kısa bağımsız inceleme yap ve riskleri raporla" gibi salt okunur görev ver.

Yanıt biçimi (başka hiçbir metin, açıklama veya kod bloğu ekleme):
{"summary":"kısa yönetim yaklaşımı","assignments":[{"workerId":"id","task":"net teslimat","acceptance":"kabul ölçütleri","ownedPaths":["src/..."],"dependencies":[]}],"integrationCriteria":["birleştirme ölçütü"]}`;
  }

  function candidateJsonObjects(raw) {
    const candidates = [];
    for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) candidates.push(match[1]);
    // Balanced-brace scan finds an object even when the model wrapped it in prose.
    for (let start = raw.indexOf("{"); start >= 0; start = raw.indexOf("{", start + 1)) {
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let index = start; index < raw.length; index += 1) {
        const char = raw[index];
        if (inString) {
          if (escaped) escaped = false;
          else if (char === "\\") escaped = true;
          else if (char === "\"") inString = false;
          continue;
        }
        if (char === "\"") inString = true;
        else if (char === "{") depth += 1;
        else if (char === "}") {
          depth -= 1;
          if (depth === 0) { candidates.push(raw.slice(start, index + 1)); break; }
        }
      }
      if (candidates.length > 24) break;
    }
    return candidates;
  }

  function extractJson(text) {
    const raw = String(text || "").trim();
    let best = null;
    for (const candidate of candidateJsonObjects(raw)) {
      let parsed = null;
      try { parsed = JSON.parse(candidate.trim()); } catch {
        // Trailing commas are the most common slip in otherwise valid plans.
        try { parsed = JSON.parse(candidate.trim().replace(/,\s*([}\]])/g, "$1")); } catch { continue; }
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        if (Array.isArray(parsed.assignments)) return parsed;
        best = best || parsed;
      }
    }
    return best;
  }

  function fallbackAssignment(worker, task, workers) {
    const goal = String(task || "").trim();
    const hasFrontend = workers.some((item) => item.role === "frontend");
    const hasBackend = workers.some((item) => item.role === "backend");
    const firstBuilder = workers.find((item) => item.role === "developer");
    const hasDatabase = workers.some((item) => item.role === "database");
    const byRole = {
      frontend: {
        task: `Hedefin yalnızca arayüz/istemci katmanını uygula${hasBackend ? "; sunucu ve veri katmanına dokunma, backend çalışanının API sözleşmesini varsay ve raporla" : ""}: ${goal}`,
        acceptance: "Çalışan arayüz, responsive ve erişilebilir durumlar, entegrasyon noktaları ve doğrulama."
      },
      backend: {
        task: `Hedefin yalnızca sunucu/API${hasDatabase ? "" : "/veri"} katmanını uygula${hasDatabase ? "; şema ve migration dosyalarına dokunma" : ""}${hasFrontend ? "; arayüz dosyalarına dokunma" : ""}: ${goal}`,
        acceptance: "Çalışan API/veri katmanı, doğrulama, hata sözleşmesi ve test sonucu."
      },
      developer: worker.id === firstBuilder?.id
        ? { task: `Hedefin çekirdek uygulamasını yap: ${goal}`, acceptance: "Çalışan değişiklik, testler/kontroller ve değişen dosyaların listesi." }
        : { task: `Ana uygulamayı başka bir çalışan yapıyor; sen yalnızca test ve kenar durum kapsamını ekle: ${goal}`, acceptance: "Yeni veya güncellenmiş testler ve çalıştırma sonucu." },
      designer: {
        task: `Uygulama mantığını değiştirmeden yalnızca görsel tasarım, stil ve varlık işini yap: ${goal}`,
        acceptance: "Stil/varlık değişiklikleri ve kısa tasarım notu; mantık dosyalarına dokunulmamış olmalı."
      },
      tester: { task: `Uygulama kodunu değiştirmeden hedef için eksik testleri yaz ve çalıştır: ${goal}`, acceptance: "Yeni testler, çalıştırma sonucu ve bulunan hatalar." },
      devops: { task: `Yalnızca derleme, CI ve paketleme yapılandırmasını hedefe göre güncelle; dağıtım yapma: ${goal}`, acceptance: "Yapılandırma değişiklikleri ve yerelde doğrulanan adımlar." },
      database: { task: `Yalnızca şema, migration ve sorgu katmanını uygula: ${goal}`, acceptance: "Geri alınabilir migration, indeks gerekçesi ve veri kaybı riskleri." },
      writer: { task: `Kod değiştirmeden yalnızca hedefle ilgili belgeleri yaz veya güncelle: ${goal}`, acceptance: "Koda göre doğrulanmış belgeler." },
      localization: { task: `Yalnızca çeviri dosyalarını ve çevrilmemiş metinleri tamamla: ${goal}`, acceptance: "Tüm dillerde eksiksiz anahtarlar ve biçim kontrolü." },
      performance: { task: `Kod yazmadan hedefin performans etkilerini incele: ${goal}`, acceptance: "Ölçüme dayalı bulgular ve beklenen kazanç." },
      researcher: { task: `Kod yazmadan hedefi araştır; alternatifleri, riskleri ve öneriyi raporla: ${goal}`, acceptance: "Kanıta dayalı kısa öneri listesi." },
      security: { task: `Kod yazmadan hedefin güvenlik etkilerini incele ve somut bulgular raporla: ${goal}`, acceptance: "Önem derecesiyle bulgular ve önerilen düzeltmeler." },
      reviewer: { task: `Kod yazmadan hedefin gereksinimlerini, test ve kalite risklerini incele: ${goal}`, acceptance: "Eksikler, kenar durumları ve doğrulama önerileri." }
    };
    const choice = byRole[worker.role] || byRole.reviewer;
    return { workerId: worker.id, task: choice.task, acceptance: choice.acceptance, ownedPaths: [], dependencies: [] };
  }

  function fallbackPlan(task, team) {
    const workers = workersOf(team);
    return {
      summary: "Yönetici planı okunamadı; görev rollere göre çakışmayacak biçimde bölündü.",
      assignments: workers.map((worker) => fallbackAssignment(worker, task, workers)),
      integrationCriteria: ["Kullanıcı hedefini karşılama", "Teknik doğruluk", "Güvenlik", "Test edilebilirlik", "Tutarlı kullanıcı deneyimi"],
      fallback: true
    };
  }

  function parsePlan(text, task, team) {
    const fallback = fallbackPlan(task, team);
    const parsed = extractJson(text);
    if (!parsed || !Array.isArray(parsed.assignments)) return fallback;
    const workers = workersOf(team);
    const workerIds = new Set(workers.map((worker) => worker.id));
    const byName = new Map(workers.map((worker) => [String(worker.name).toLocaleLowerCase("tr-TR"), worker.id]));
    const byLowerId = new Map(workers.map((worker) => [worker.id.toLowerCase(), worker.id]));
    const byId = new Map();
    for (const item of parsed.assignments) {
      let workerId = String(item?.workerId || item?.worker || item?.id || "").trim();
      // Models sometimes answer with the display name instead of the id.
      if (!workerIds.has(workerId)) workerId = byLowerId.get(workerId.toLowerCase()) || byName.get(workerId.toLocaleLowerCase("tr-TR")) || "";
      if (!workerId) continue;
      const taskText = String(item?.task || "").trim().slice(0, 6000);
      if (!taskText) continue;
      const previous = byId.get(workerId);
      if (previous) {
        // A manager may split one person's work over several entries; keep all of it.
        previous.task = `${previous.task}\n\n${taskText}`.slice(0, 6000);
        previous.acceptance = [previous.acceptance, String(item?.acceptance || "").trim()].filter(Boolean).join("\n").slice(0, 3000);
        if (Array.isArray(item?.ownedPaths)) previous.ownedPaths = [...new Set([...previous.ownedPaths, ...item.ownedPaths.map((value) => String(value).trim()).filter(Boolean)])].slice(0, 24);
        continue;
      }
      byId.set(workerId, {
        workerId,
        task: taskText,
        acceptance: String(item?.acceptance || "").trim().slice(0, 3000),
        ownedPaths: Array.isArray(item?.ownedPaths) ? item.ownedPaths.map(String).map((value) => value.trim()).filter(Boolean).slice(0, 24) : [],
        dependencies: Array.isArray(item?.dependencies) ? item.dependencies.map(String).slice(0, 8) : []
      });
    }
    if (!byId.size) return fallback;
    for (const item of fallback.assignments) if (!byId.has(item.workerId)) byId.set(item.workerId, item);
    return {
      summary: String(parsed.summary || fallback.summary).trim().slice(0, 2000),
      assignments: [...byId.values()],
      integrationCriteria: Array.isArray(parsed.integrationCriteria)
        ? parsed.integrationCriteria.map(String).filter(Boolean).slice(0, 12)
        : fallback.integrationCriteria
    };
  }

  function buildWorkerPrompt({ task, worker, assignment, managerName, workspacePath, teammates = [] }) {
    const role = roleDefinition(worker.role);
    const readOnly = isReadOnlyRole(worker.role);
    const owned = assignment?.ownedPaths?.length ? assignment.ownedPaths.join(", ") : "";
    const others = teammates.filter((item) => item.workerId !== worker.id).map((item) => `- ${item.name}: ${String(item.task || "").slice(0, 240)}${item.ownedPaths?.length ? ` (dosyalar: ${item.ownedPaths.join(", ")})` : ""}`).join("\n");
    return `[TaxCLI AI OFİSİ — ÇALIŞAN GÖREVİ]
Sen ${worker.name} adlı ${role.label} çalışanısın. Yöneticin: ${managerName || "Ofis yöneticisi"}.
${worker.instructions || role.defaultInstructions}

SENİN GÖREVİN (yalnızca bunu yap):
${assignment?.task || role.defaultInstructions}

KABUL ÖLÇÜTLERİ:
${assignment?.acceptance || "Somut, doğrulanmış ve uygulanabilir bir çıktı üret."}
${owned ? `\nDEĞİŞTİREBİLECEĞİN DOSYALAR: ${owned}\nBu listenin dışındaki dosyalara yalnızca zorunluysa ve raporunda gerekçesiyle belirterek dokun.\n` : ""}
DİĞER ÇALIŞANLARIN İŞLERİ (bunları yapma, üzerine yazma):
${others || "- Yok"}

BAĞLAM — kullanıcının ana hedefi (tamamını sen uygulamayacaksın, yalnızca kendi payını):
${String(task || "").trim()}

Çalışma alanı: ${workspacePath || "İzole proje kopyası"}

Kurallar:
- Kullanıcıya soru sorma ve onay bekleme; belirsizlikte makul varsayım yap ve raporda belirt.
- ${readOnly ? "Dosya değiştirme; yalnızca incele, gerekirse güvenli okuma komutları çalıştır ve bulgu üret." : "Değişiklikleri bu izole kopyada uygula, mümkünse ilgili test/derleme kontrolünü çalıştır."}
- Görevin dışındaki yeniden düzenlemeleri, biçimlendirme değişikliklerini ve bağımlılık güncellemelerini yapma.
- Görsel üretim aracı yoksa bunu saklama; SVG/CSS veya uygulanabilir asset spesifikasyonu üret.

Son yanıtını şu başlıklarla, kısa tut:
## Yapılanlar
## Değişen dosyalar
## Doğrulama
## Riskler ve yöneticiye notlar`;
  }

  const MAX_CONFLICT_DIFF_CHARS = 28000;

  function summarizeMerge(merge, workerName) {
    if (!merge) return "";
    const lines = [];
    if (merge.applied?.length) {
      lines.push("TaxCLI'nin ana projeye ZATEN UYGULADIĞI değişiklikler (bunları yeniden yazma):");
      merge.applied.slice(0, 80).forEach((item) => lines.push(`- [${workerName(item.workerId)}] ${item.kind}: ${item.path}`));
      if (merge.applied.length > 80) lines.push(`- … ${merge.applied.length - 80} dosya daha`);
    }
    if (merge.pending?.length) {
      lines.push("Salt okunur modda olduğu için ANA PROJEYE UYGULANMAMIŞ değişiklikler:");
      merge.pending.slice(0, 80).forEach((item) => lines.push(`- [${workerName(item.workerId)}] ${item.kind}: ${item.path}`));
    }
    if (merge.failed?.length) {
      lines.push("Uygulanamayan değişiklikler:");
      merge.failed.slice(0, 30).forEach((item) => lines.push(`- [${workerName(item.workerId)}] ${item.path}: ${item.error}`));
    }
    if (merge.conflicts?.length) {
      lines.push("ÇAKIŞMALAR (senin birleştirmen gerekiyor):");
      merge.conflicts.slice(0, 30).forEach((item) => lines.push(`- ${item.path} — ${item.reason === "source-changed" ? "ana proje bu sırada değişti" : item.reason === "unfinished-worker" ? `çalışan işini bitiremedi, uygulanmadı: ${item.workers.map(workerName).join(", ")}` : `birden fazla çalışan değiştirdi: ${item.workers.map(workerName).join(", ")}`}`));
      if (merge.conflicts.length > 30) lines.push(`- … ${merge.conflicts.length - 30} çakışma daha`);
      if (merge.conflictRoot) lines.push("", `Her çalışanın tam sürümü projede şu klasörde: ${merge.conflictRoot}/<çalışan kimliği>/<dosya yolu>. Birleştirirken bu dosyaları oku; klasörü değiştirme, TaxCLI iş bitince temizler.`);
      if (merge.conflictDiffs?.length) {
        lines.push("", "Çakışan dosyalarda çalışanların ana projeye göre farkları:");
        let room = MAX_CONFLICT_DIFF_CHARS;
        for (const item of merge.conflictDiffs) {
          const diff = String(item.diff || "").trimEnd();
          if (diff.length > room) { lines.push("(Kalan farklar yer kazanmak için eklenmedi; tam sürümlere bak.)"); break; }
          room -= diff.length;
          lines.push(`### ${item.path} — ${workerName(item.workerId)}`, "```diff", diff, "```");
        }
      }
    }
    if (!lines.length) lines.push("Çalışanlar dosya değişikliği bırakmadı.");
    return lines.join("\n");
  }

  function buildSynthesisPrompt({ task, manager, plan, results, merge = null, budget = 60000 }) {
    const workerName = (id) => results.find((result) => result.worker.id === id)?.worker.name || id;
    const mergeText = summarizeMerge(merge, workerName);
    // Keep the whole brief inside a predictable size; reports share what is left.
    const fixed = 4000 + mergeText.length + String(plan?.summary || "").length;
    const perWorker = Math.max(1200, Math.min(12000, Math.floor((budget - fixed) / Math.max(1, results.length))));
    const resultText = results.map((result, index) => {
      const answer = String(result.answer || "Yanıt yok").trim();
      const clipped = answer.length > perWorker ? `${answer.slice(0, perWorker)}\n… (rapor kısaltıldı)` : answer;
      return `## ${index + 1}. ${result.worker.name} — ${roleDefinition(result.worker.role).label}
Durum: ${result.error ? `Hata: ${result.error}` : "Tamamlandı"}
${clipped}`;
    }).join("\n\n");
    const applyMode = merge?.applied?.length || merge?.conflicts?.length;
    return `[TaxCLI AI OFİSİ — YÖNETİCİ ENTEGRASYONU]
Sen ${manager?.name || "ofis yöneticisi"} adlı yöneticisin. Çalışanlar görevlerini izole kopyalarda tamamladı; şimdi sonucu ana projede tamamlayacaksın.
Kullanıcıya soru sorma veya onay bekleme.

KULLANICI HEDEFİ:
${String(task || "").trim()}

YÖNETİM PLANI:
${String(plan?.summary || "").slice(0, 3000)}
${(plan?.assignments || []).map((item) => `- ${workerName(item.workerId)}: ${String(item.task || "").slice(0, 300)}`).join("\n")}

ENTEGRASYON ÖLÇÜTLERİ:
${(plan?.integrationCriteria || []).map((item) => `- ${item}`).join("\n")}

DOSYA DEĞİŞİKLİKLERİ (TaxCLI tarafından hesaplandı):
${mergeText}

ÇALIŞAN RAPORLARI:
${resultText}

Görevin:
1. ${applyMode ? "Uygulanmış değişiklikleri ana projede incele; birbirleriyle uyumlu olduklarını doğrula (importlar, API sözleşmeleri, isimler)." : "Raporları değerlendir ve gerekiyorsa ana projede uygulanması gereken işi tamamla."}
2. Çakışma varsa yukarıdaki farkları ve verilen tam sürümleri kullanarak ilgili dosyaları ana projede elle birleştir. Projenin dışındaki izole klasörlere erişmeye çalışma.
3. Eksik kalan entegrasyon işini tamamla; çalışanların bitmiş işini baştan yazma.
4. Ana projede ilgili test/derleme kontrollerini çalıştır ve sorunları düzelt.
5. Son yanıtta: birleşik sonuç, hangi çalışandan ne kullanıldığı, doğrulama sonuçları ve kalan riskler.

${manager?.instructions || roleDefinition("manager").defaultInstructions}`;
  }

  return Object.freeze({
    roles: ROLE_DEFINITIONS,
    defaultTeam: DEFAULT_TEAM,
    roleFromValue,
    inferRoleFromMember,
    normalizeMember,
    normalizeTeam,
    roleDefinition,
    managerOf,
    workersOf,
    buildPlanningPrompt,
    parsePlan,
    fallbackPlan,
    buildWorkerPrompt,
    buildSynthesisPrompt,
    extractJson,
    isReadOnlyRole,
    summarizeMerge
  });
});
