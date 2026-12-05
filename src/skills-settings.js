/* Settings → Kurallar ve Skills. Loaded after app.js (uses its globals:
   userSettings, $, $$, escapeHtml, toast, askUserConfirmation, openModal, closeModal). */
(function skillsSettings() {
  "use strict";

  const TEMPLATES = [
    {
      id: "code-review", icon: "fa-code-compare", name: "Kod incelemesi",
      description: "Kullanıcı kod incelemesi, PR değerlendirmesi veya değişikliklerin kontrolünü istediğinde",
      instructions: "1. Önce değişen dosyaları ve amaçlarını özetle.\n2. Doğruluk hatalarını, kenar durumlarını ve yarış koşullarını ara; her bulguyu dosya:satır ile belirt.\n3. Güvenlik (girdi doğrulama, gizli bilgi, yetki) ve performans risklerini ayrı başlıkta topla.\n4. Bulguları önem sırasına göre listele: kritik, önemli, küçük.\n5. Stil tartışmalarına girme; yalnızca okunabilirliği ciddi etkileyen noktaları yaz.\n6. Kanıtı olmayan bulguyu raporlama; emin değilsen 'doğrulanmalı' diye işaretle."
    },
    {
      id: "tests", icon: "fa-flask-vial", name: "Test yazımı",
      description: "Yeni test eklenmesi, test kapsamının artırılması veya kırık testlerin düzeltilmesi istendiğinde",
      instructions: "1. Projenin mevcut test aracını ve dosya düzenini bul; yeni araç ekleme.\n2. Önce davranışı tanımlayan başarısız bir test yaz, sonra kodu düzelt.\n3. Mutlu yol, sınır değerleri ve hata durumlarını ayrı testlerle kapsa.\n4. Testler deterministik olsun: zamanı, ağı ve rastgeleliği sabitle.\n5. Testleri çalıştır ve sonucu (geçen/kalan sayısı) raporla."
    },
    {
      id: "debug", icon: "fa-bug", name: "Hata ayıklama",
      description: "Bir hata, çökme, beklenmeyen davranış veya hata mesajı araştırılırken",
      instructions: "1. Hatayı yeniden üretmenin en kısa yolunu bul ve not et.\n2. Hata mesajını ve yığın izini satır satır oku; tahmin yürütmeden önce ilgili kodu incele.\n3. Kök nedeni belirle; belirtiyi bastıran geçici çözümler önerme.\n4. En küçük düzeltmeyi uygula ve hatayı tekrar üreterek doğrula.\n5. Aynı hatayı yakalayacak bir regresyon testi ekle."
    },
    {
      id: "commit", icon: "fa-code-commit", name: "Commit ve PR metni",
      description: "Commit mesajı, PR başlığı veya değişiklik açıklaması yazılması istendiğinde",
      instructions: "- Başlık 72 karakteri geçmesin, emir kipiyle yazılsın (\"Ekle\", \"Düzelt\").\n- Gövdede neden yapıldığını ve kullanıcıya etkisini anlat; dosya listesi verme.\n- Kırıcı değişiklik varsa ayrı satırda belirt.\n- PR açıklamasına nasıl test edildiğini ekle.\n- Projede Conventional Commits kullanılıyorsa ona uy."
    },
    {
      id: "ui", icon: "fa-palette", name: "Arayüz ve erişilebilirlik",
      description: "Arayüz bileşeni, stil, tema veya erişilebilirlik işi yapılırken",
      instructions: "1. Mevcut tasarım tokenlarını (renk, boşluk, yazı boyutu) kullan; sabit renk yazma.\n2. Koyu ve açık temada kontrastı kontrol et (metin için en az 4.5:1).\n3. Tüm etkileşimli öğeler klavyeyle erişilebilir olsun ve görünür odak halkası taşısın.\n4. Simge butonlarına aria-label ekle; dekoratif simgeleri aria-hidden yap.\n5. Dar ekranda taşma ve yatay kaydırma olmadığını doğrula."
    },
    {
      id: "security", icon: "fa-shield-halved", name: "Güvenlik kontrolü",
      description: "Güvenlik incelemesi, kimlik doğrulama, gizli bilgi veya kullanıcı girdisi işlenen kod yazılırken",
      instructions: "- Kullanıcı girdisini her sınırda doğrula; SQL, komut ve yol enjeksiyonuna bak.\n- Gizli bilgileri koda, loglara veya hata mesajlarına yazma.\n- Yetki kontrolünü sunucu tarafında yap; istemciye güvenme.\n- Bağımlılık eklerken sürüm sabitle ve bilinen açıkları kontrol et.\n- Bulguyu istismar senaryosu ve önerilen düzeltmeyle raporla."
    },
    {
      id: "docs", icon: "fa-book", name: "Dokümantasyon",
      description: "README, kullanım kılavuzu, API dokümanı veya kod yorumu yazılırken",
      instructions: "1. Okuyucunun ilk sorusunu yanıtla: bu ne işe yarar, nasıl kurulur, nasıl çalıştırılır.\n2. Komutları kopyalanabilir kod bloklarında ver ve gerçekten çalıştığını doğrula.\n3. Kısa cümleler kullan; pazarlama dili ekleme.\n4. Örnekler gerçek proje adları ve yollarıyla uyumlu olsun.\n5. Yorumlarda kodun ne yaptığını değil, neden öyle yaptığını açıkla."
    },
    {
      id: "refactor", icon: "fa-arrows-rotate", name: "Güvenli refactor",
      description: "Kod yeniden düzenleme, sadeleştirme veya modüllere ayırma istendiğinde",
      instructions: "1. Davranışı değiştirme; önce mevcut testleri çalıştırıp temel durumu kaydet.\n2. Küçük, geri alınabilir adımlarla ilerle; her adımdan sonra testleri çalıştır.\n3. Genel API'leri ve dosya adlarını gerekmedikçe değiştirme.\n4. Ölü kodu kaldırırken kullanılmadığını aramayla doğrula.\n5. Sonunda neyin taşındığını ve neden daha iyi olduğunu kısaca özetle."
    },
    {
      id: "performance", icon: "fa-gauge-high", name: "Performans",
      description: "Yavaşlık, bellek kullanımı veya optimizasyon konusu araştırılırken",
      instructions: "1. Önce ölç: darboğazı tahmin etme, profil veya zamanlama verisiyle bul.\n2. En büyük kazancı sağlayan tek değişiklikle başla.\n3. Değişiklik öncesi ve sonrası ölçümleri aynı koşullarda raporla.\n4. Okunabilirliği ciddi düşüren mikro optimizasyonlardan kaçın.\n5. Önbellek eklediysen geçersiz kılma stratejisini açıkla."
    }
  ];

  const MAX_BODY = 12000;
  let editing = null; // { kind: "skill" | "rule", id }
  let activeTab = "skills";
  let query = "";

  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const library = () => (Array.isArray(userSettings.skillLibrary) ? userSettings.skillLibrary : (userSettings.skillLibrary = []));
  function rules() {
    if (!Array.isArray(userSettings.ruleList)) {
      const legacy = String(userSettings.rulesText || "").trim();
      userSettings.ruleList = legacy ? [{ id: uid(), title: "Genel kurallar", text: legacy, enabled: true }] : [];
    }
    return userSettings.ruleList;
  }

  function persist() {
    userSettings.rulesText = composeRulesText();
    try { localStorage.setItem("agenthub:user-settings", JSON.stringify(userSettings)); } catch { /* quota or private mode */ }
    const hidden = document.getElementById("settingsRulesText");
    if (hidden) hidden.value = userSettings.rulesText;
    render();
  }

  // Skills saved earlier may carry an icon name Font Awesome does not ship; prefer the template's current icon.
  const RETIRED_ICONS = { "fa-magnifying-glass-check": "fa-code-compare" };
  function skillIcon(skill) {
    const template = TEMPLATES.find((item) => item.id === skill.templateId);
    return template?.icon || RETIRED_ICONS[skill.icon] || skill.icon || "fa-wand-magic-sparkles";
  }

  function iconColor(name) {
    let hash = 0;
    for (const char of String(name)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return `hsl(${hash % 360} 62% 58%)`;
  }

  function renderSkills() {
    const grid = $("#skillsGrid");
    if (!grid) return;
    const items = library().filter((skill) => !query || `${skill.name} ${skill.description}`.toLocaleLowerCase("tr-TR").includes(query));
    if (!library().length) {
      grid.innerHTML = '<div class="skills-empty"><i class="fa-solid fa-wand-magic-sparkles"></i><strong>Henüz skill yok</strong><small>Aşağıdaki şablonlardan birini ekle, kendi skill’ini yaz ya da bir SKILL.md dosyası içe aktar.</small></div>';
      return;
    }
    if (!items.length) {
      grid.innerHTML = '<div class="skills-empty compact"><small>Aramayla eşleşen skill yok.</small></div>';
      return;
    }
    grid.innerHTML = items.map((skill) => `
      <article class="skill-card ${skill.enabled === false ? "off" : ""}" data-skill-id="${escapeHtml(skill.id)}">
        <header>
          <span class="skill-icon" data-skill-color="${escapeHtml(iconColor(skill.name))}"><i class="fa-solid ${escapeHtml(skillIcon(skill))}"></i></span>
          <div class="skill-title"><strong>${escapeHtml(skill.name)}</strong><span class="skill-pills"><em class="${skill.mode === "always" ? "always" : ""}">${skill.mode === "always" ? "Her koşuda" : "Gerektiğinde"}</em><em>${skill.source === "template" ? "Şablon" : skill.source === "import" ? "İçe aktarıldı" : "Özel"}</em></span></div>
          <input type="checkbox" class="s-switch" data-skill-toggle="${escapeHtml(skill.id)}" ${skill.enabled === false ? "" : "checked"} aria-label="${escapeHtml(skill.name)} etkin" />
        </header>
        <p>${escapeHtml(skill.description || "Açıklama yok — ajan bu skill’i ne zaman kullanacağını bilemez.")}</p>
        <footer>
          <small>${String(skill.instructions || "").length.toLocaleString("tr-TR")} karakter</small>
          <button type="button" class="skill-action" data-skill-edit="${escapeHtml(skill.id)}" title="Düzenle" aria-label="Düzenle"><i class="fa-regular fa-pen-to-square"></i></button>
          <button type="button" class="skill-action" data-skill-duplicate="${escapeHtml(skill.id)}" title="Çoğalt" aria-label="Çoğalt"><i class="fa-regular fa-copy"></i></button>
          <button type="button" class="skill-action" data-skill-export="${escapeHtml(skill.id)}" title="SKILL.md olarak indir" aria-label="SKILL.md olarak indir"><i class="fa-solid fa-download"></i></button>
          <button type="button" class="skill-action danger" data-skill-delete="${escapeHtml(skill.id)}" title="Sil" aria-label="Sil"><i class="fa-regular fa-trash-can"></i></button>
        </footer>
      </article>`).join("");
  }

  function renderTemplates() {
    const host = $("#skillTemplates");
    if (!host) return;
    const added = new Set(library().map((skill) => skill.templateId).filter(Boolean));
    host.innerHTML = TEMPLATES.map((template) => `
      <button type="button" class="skill-template ${added.has(template.id) ? "added" : ""}" data-template="${template.id}" ${added.has(template.id) ? "disabled" : ""}>
        <span class="skill-icon" data-skill-color="${escapeHtml(iconColor(template.name))}"><i class="fa-solid ${template.icon}"></i></span>
        <span class="skill-template-copy"><strong>${escapeHtml(template.name)}</strong><small>${escapeHtml(template.description)}</small></span>
        <i class="fa-solid ${added.has(template.id) ? "fa-check" : "fa-plus"} skill-template-add"></i>
      </button>`).join("");
  }

  function renderRules() {
    const host = $("#rulesList");
    if (!host) return;
    const list = rules();
    host.innerHTML = list.length ? list.map((rule) => `
      <article class="rule-row ${rule.enabled === false ? "off" : ""}">
        <input type="checkbox" class="s-switch" data-rule-toggle="${escapeHtml(rule.id)}" ${rule.enabled === false ? "" : "checked"} aria-label="${escapeHtml(rule.title)} etkin" />
        <div><strong>${escapeHtml(rule.title || "Kural")}</strong><p>${escapeHtml(String(rule.text || "").slice(0, 220))}</p></div>
        <button type="button" class="skill-action" data-rule-edit="${escapeHtml(rule.id)}" title="Düzenle" aria-label="Düzenle"><i class="fa-regular fa-pen-to-square"></i></button>
        <button type="button" class="skill-action danger" data-rule-delete="${escapeHtml(rule.id)}" title="Sil" aria-label="Sil"><i class="fa-regular fa-trash-can"></i></button>
      </article>`).join("")
      : '<div class="skills-empty"><i class="fa-solid fa-scale-balanced"></i><strong>Henüz kural yok</strong><small>Örn. “Türkçe yanıt ver”, “Mevcut kod stiline uy”, “Bağımlılık eklemeden önce sor”.</small></div>';
  }

  function paintIcons() {
    // CSP forbids inline style attributes; CSSOM writes are allowed.
    $$("[data-skill-color]").forEach((icon) => icon.style.setProperty("--skill-color", icon.dataset.skillColor));
  }

  function render() {
    renderSkills();
    renderTemplates();
    renderRules();
    paintIcons();
    const enabledSkills = library().filter((skill) => skill.enabled !== false).length;
    $("#skillsCount").textContent = String(enabledSkills);
    $("#rulesCount").textContent = String(rules().filter((rule) => rule.enabled !== false).length);
  }

  function setTab(tab) {
    activeTab = tab;
    $$("[data-skills-tab]").forEach((button) => {
      const on = button.dataset.skillsTab === tab;
      button.classList.toggle("active", on);
      button.setAttribute("aria-selected", String(on));
    });
    $$("[data-skills-pane]").forEach((pane) => { pane.hidden = pane.dataset.skillsPane !== tab; });
  }

  function openEditor(kind, item = null) {
    editing = { kind, id: item?.id || null };
    const isSkill = kind === "skill";
    $("#skillEditorEyebrow").textContent = isSkill ? "SKILL" : "KURAL";
    $("#skillEditorTitle").textContent = item ? (isSkill ? "Skill’i düzenle" : "Kuralı düzenle") : (isSkill ? "Yeni skill" : "Yeni kural");
    $$("#skillEditorModal [data-skill-only]").forEach((field) => { field.hidden = !isSkill; });
    $("#skillEditorBodyLabel").textContent = isSkill ? "Talimatlar" : "Kural metni";
    $("#skillEditorName").value = isSkill ? item?.name || "" : item?.title || "";
    $("#skillEditorName").placeholder = isSkill ? "Örn. Kod incelemesi" : "Örn. Yanıt dili";
    $("#skillEditorDescription").value = item?.description || "";
    $("#skillEditorMode").value = item?.mode === "always" ? "always" : "auto";
    $("#skillEditorBody").value = isSkill ? item?.instructions || "" : item?.text || "";
    $("#skillEditorBody").placeholder = isSkill ? "Adım adım ne yapılacağını yaz…" : "Örn. Her zaman Türkçe yanıt ver.";
    $("#skillEditorDelete").hidden = !item;
    updateCount();
    openModal("skillEditorModal");
    setTimeout(() => $("#skillEditorName").focus(), 30);
  }

  function updateCount() {
    const length = $("#skillEditorBody").value.length;
    $("#skillEditorCount").textContent = `${length.toLocaleString("tr-TR")} / ${MAX_BODY.toLocaleString("tr-TR")}`;
    $("#skillEditorCount").classList.toggle("over", length > MAX_BODY);
  }

  function saveEditor() {
    if (!editing) return;
    const name = $("#skillEditorName").value.replace(/\s+/g, " ").trim();
    const body = $("#skillEditorBody").value.trim();
    if (!name) return toast("Bir ad gir.", "error");
    if (!body) return toast(editing.kind === "skill" ? "Talimatlar boş olamaz." : "Kural metni boş olamaz.", "error");
    if (body.length > MAX_BODY) return toast(`Metin ${MAX_BODY.toLocaleString("tr-TR")} karakteri aşıyor.`, "error");
    if (editing.kind === "skill") {
      const description = $("#skillEditorDescription").value.replace(/\s+/g, " ").trim();
      const mode = $("#skillEditorMode").value === "always" ? "always" : "auto";
      const existing = library().find((skill) => skill.id === editing.id);
      if (existing) Object.assign(existing, { name, description, mode, instructions: body, updatedAt: new Date().toISOString() });
      else library().unshift({ id: uid(), name, description, mode, instructions: body, enabled: true, source: "custom", icon: "fa-wand-magic-sparkles", updatedAt: new Date().toISOString() });
      if (!description) toast("İpucu: açıklama olmadan ajan bu skill’i ne zaman kullanacağını bilemez.");
    } else {
      const existing = rules().find((rule) => rule.id === editing.id);
      if (existing) Object.assign(existing, { title: name, text: body });
      else rules().push({ id: uid(), title: name, text: body, enabled: true });
    }
    closeModal("skillEditorModal");
    editing = null;
    persist();
  }

  async function deleteItem(kind, id) {
    const list = kind === "skill" ? library() : rules();
    const item = list.find((entry) => entry.id === id);
    if (!item) return;
    const label = kind === "skill" ? item.name : item.title;
    if (!(await askUserConfirmation({ title: `“${label}” silinsin mi?`, message: kind === "skill" ? "Skill kütüphaneden kaldırılır; ajan koşularına artık eklenmez." : "Kural artık ajan koşularına eklenmez.", confirmLabel: "Sil", tone: "danger", eyebrow: kind === "skill" ? "SKILL" : "KURAL", icon: "fa-regular fa-trash-can" }))) return;
    list.splice(list.indexOf(item), 1);
    if (editing?.id === id) { closeModal("skillEditorModal"); editing = null; }
    persist();
  }

  function parseSkillMarkdown(text, fileName) {
    const source = String(text || "").replace(/^﻿/, "");
    const match = source.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
    const meta = {};
    if (match) {
      for (const line of match[1].split(/\r?\n/)) {
        const pair = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
        if (pair) meta[pair[1].toLowerCase()] = pair[2].replace(/^["']|["']$/g, "").trim();
      }
    }
    const body = (match ? match[2] : source).replace(/^#\s+.+\n+/, "").trim();
    const fallbackName = fileName.replace(/\.md$/i, "").replace(/^SKILL$/i, "İçe aktarılan skill");
    return { name: (meta.name || fallbackName).slice(0, 80), description: (meta.description || "").slice(0, 400), instructions: body.slice(0, MAX_BODY) };
  }

  function downloadSkill(skill) {
    const yaml = (value) => JSON.stringify(String(value || ""));
    const content = `---\nname: ${yaml(skill.name)}\ndescription: ${yaml(skill.description)}\n---\n\n# ${skill.name}\n\n${skill.instructions}\n`;
    const blob = new Blob([content], { type: "text/markdown" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "SKILL.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // ── Events ────────────────────────────────────────────────────────────
  $$("[data-skills-tab]").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.skillsTab)));
  $("#skillsSearch")?.addEventListener("input", (event) => { query = event.target.value.trim().toLocaleLowerCase("tr-TR"); renderSkills(); paintIcons(); });
  $("#skillNew")?.addEventListener("click", () => openEditor("skill"));
  $("#ruleNew")?.addEventListener("click", () => openEditor("rule"));
  $("#skillImport")?.addEventListener("click", () => $("#skillImportFile").click());
  $("#skillImportFile")?.addEventListener("change", async (event) => {
    const files = [...event.target.files].slice(0, 20);
    let imported = 0;
    for (const file of files) {
      if (file.size > 200 * 1024) { toast(`${file.name} çok büyük (en fazla 200 KB).`, "error"); continue; }
      const parsed = parseSkillMarkdown(await file.text(), file.name);
      if (!parsed.instructions) continue;
      library().unshift({ id: uid(), ...parsed, mode: "auto", enabled: true, source: "import", icon: "fa-file-lines", updatedAt: new Date().toISOString() });
      imported += 1;
    }
    event.target.value = "";
    if (imported) { persist(); toast(`${imported} skill içe aktarıldı.`); }
  });
  $("#skillsGrid")?.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    const find = (id) => library().find((skill) => skill.id === id);
    if (target.dataset.skillEdit) openEditor("skill", find(target.dataset.skillEdit));
    else if (target.dataset.skillDelete) deleteItem("skill", target.dataset.skillDelete);
    else if (target.dataset.skillExport) downloadSkill(find(target.dataset.skillExport));
    else if (target.dataset.skillDuplicate) {
      const source = find(target.dataset.skillDuplicate);
      if (!source) return;
      library().splice(library().indexOf(source) + 1, 0, { ...source, id: uid(), name: `${source.name} (kopya)`.slice(0, 80), source: "custom", templateId: undefined });
      persist();
    }
  });
  $("#skillsGrid")?.addEventListener("change", (event) => {
    const id = event.target.dataset?.skillToggle;
    const skill = id && library().find((entry) => entry.id === id);
    if (skill) { skill.enabled = event.target.checked; persist(); }
  });
  $("#skillTemplates")?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-template]");
    const template = button && TEMPLATES.find((entry) => entry.id === button.dataset.template);
    if (!template) return;
    library().unshift({ id: uid(), templateId: template.id, name: template.name, description: template.description, instructions: template.instructions, icon: template.icon, mode: "auto", enabled: true, source: "template", updatedAt: new Date().toISOString() });
    persist();
    toast(`“${template.name}” skill’i eklendi ve etkin.`);
  });
  $("#rulesList")?.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    if (target.dataset.ruleEdit) openEditor("rule", rules().find((rule) => rule.id === target.dataset.ruleEdit));
    else if (target.dataset.ruleDelete) deleteItem("rule", target.dataset.ruleDelete);
  });
  $("#rulesList")?.addEventListener("change", (event) => {
    const id = event.target.dataset?.ruleToggle;
    const rule = id && rules().find((entry) => entry.id === id);
    if (rule) { rule.enabled = event.target.checked; persist(); }
  });
  $("#skillEditorSave")?.addEventListener("click", saveEditor);
  $("#skillEditorDelete")?.addEventListener("click", () => editing?.id && deleteItem(editing.kind, editing.id));
  $("#skillEditorBody")?.addEventListener("input", updateCount);
  $("#skillEditorModal")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); saveEditor(); }
  });

  rules();
  render();
  setTab(activeTab);
  window.TaxCliSkills = Object.freeze({ templates: TEMPLATES, parseSkillMarkdown, render });
})();
