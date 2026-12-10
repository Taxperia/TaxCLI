(function () {
  const labels = { queued: "Sırada", preparing: "Hazırlanıyor", running: "Çalışıyor", approval: "Onay bekliyor", testing: "Test ediliyor", completed: "Tamamlandı", failed: "Hata", cancelled: "Durduruldu" };
  const active = new Set(["preparing", "running", "approval", "testing"]);
  const settled = new Set(["completed", "failed", "cancelled"]);
  // Leaderboard progress per status; "running" has no measurable progress, so its bar is indeterminate.
  const progress = { queued: 0, preparing: 12, running: 50, approval: 50, testing: 85, completed: 100, failed: 100, cancelled: 100 };
  const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  window.createComparisonProgress = function ({ root, project, conversation, openConversation, openResult }) {
    let current = null;
    const rows = new Map();
    const node = (tag, text, className) => { const el = document.createElement(tag); el.textContent = text; if (className) el.className = className; return el; };
    const sync = () => { root.hidden = !current || current.projectPath !== project() || current.conversationId !== conversation(); };
    const phase = (text) => { if (current) current.heading.textContent = text; sync(); };

    function renderSummary() {
      if (!current) return;
      const candidates = [...rows.entries()].filter(([id]) => id !== "judge").map(([, row]) => row);
      const count = (test) => candidates.filter(test).length;
      const done = count((r) => r.status === "completed");
      const running = count((r) => active.has(r.status));
      const failed = count((r) => r.status === "failed");
      const queued = count((r) => r.status === "queued");
      const parts = [`${done} bitti`];
      if (running) parts.push(`${running} çalışıyor`);
      if (failed) parts.push(`${failed} hata`);
      if (queued) parts.push(`${queued} sırada`);
      current.summary.textContent = parts.join(" · ");
      const finished = count((r) => settled.has(r.status));
      current.barFill.style.setProperty("width", `${candidates.length ? Math.round((100 * finished) / candidates.length) : 0}%`);
      // Rank completed candidates by score; ties keep their run order.
      const ranked = candidates.filter((r) => r.status === "completed" && Number.isFinite(r.score)).sort((a, b) => b.score - a.score);
      for (const row of candidates) {
        const place = ranked.indexOf(row);
        row.rank.textContent = place >= 0 ? String(place + 1) : "–";
        row.el.dataset.rank = place >= 0 && place < 3 ? String(place + 1) : "";
      }
    }

    function update(id, patch) {
      const row = rows.get(id);
      if (!row) return;
      Object.assign(row, patch);
      if (active.has(row.status) && !row.startedAt) row.startedAt = Date.now();
      row.el.dataset.status = row.status;
      row.el.classList.toggle("winner", Boolean(row.winner));
      row.badge.textContent = labels[row.status] || row.status;
      row.badge.dataset.status = row.status;
      const activity = row.error || row.message || "Önceki modelin bitmesi bekleniyor.";
      row.activity.textContent = activity;
      row.activity.title = activity;
      row.warningText.textContent = row.warning || "";
      row.warningText.hidden = !row.warning;
      if (row.workingPath) row.el.title = row.workingPath;
      row.barFill.style.setProperty("width", `${progress[row.status] ?? 0}%`);
      row.bar.classList.toggle("indeterminate", row.status === "running" || row.status === "approval");
      row.tests.textContent = row.testsPassed != null && row.testsTotal ? `${row.testsPassed}/${row.testsTotal}` : "—";
      row.scoreCell.textContent = Number.isFinite(row.score) && row.status === "completed" ? String(row.score) : "—";
      row.scoreCell.title = row.provisional ? "Geçici puan: hakem değerlendirmesi veya test sonucu henüz yok." : "";
      row.scoreCell.classList.toggle("provisional", Boolean(row.provisional));
      row.result.hidden = !row.runId || !settled.has(row.status);
      row.chat.hidden = !row.conversationId;
      renderSummary();
      sync();
    }

    // Scores come from the arena record; they are relative (speed, cost), so every row is refreshed together.
    function scores(variants = [], winner = "") {
      for (const variant of variants) {
        if (!rows.has(variant.variantId)) continue;
        const checks = variant.tests?.checks || [];
        update(variant.variantId, {
          score: variant.scores?.total,
          provisional: Boolean(variant.scores?.provisional) && !winner,
          testsPassed: checks.length ? checks.filter((c) => c.code === 0).length : null,
          testsTotal: checks.length || null,
          winner: Boolean(winner) && variant.variantId === winner
        });
      }
    }

    function start(projectPath, variants, conversationId) {
      rows.clear();
      root.replaceChildren();
      root.classList.remove("compact");
      root.scrollTop = 0;
      const candidates = variants.filter((v) => v.variantId !== "judge");
      const judge = variants.find((v) => v.variantId === "judge");

      const header = node("header", "", "cmp-head");
      const titles = node("div", "", "cmp-titles");
      const eyebrow = node("p", `ÇOKLU AI KARŞILAŞTIRMA · ${candidates.length} MODEL`, "cmp-eyebrow");
      const heading = node("strong", "Karşılaştırma hazırlanıyor…", "cmp-heading");
      heading.setAttribute("role", "status");
      const target = node("p", `${projectPath}${judge ? ` · Hakem: ${judge.engineName.replace(/^Hakem · /, "")}${judge.model ? ` · ${judge.model}` : ""}` : ""}`, "comparison-target");
      target.title = projectPath;
      titles.append(eyebrow, heading, target);
      const tools = node("div", "", "cmp-head-actions");
      const summary = node("span", "", "cmp-summary");
      const hide = node("button", "Daralt", "ghost-button"); hide.type = "button";
      hide.setAttribute("aria-expanded", "true");
      hide.addEventListener("click", () => {
        const collapsed = root.classList.toggle("compact");
        hide.textContent = collapsed ? "Genişlet" : "Daralt";
        hide.setAttribute("aria-expanded", String(!collapsed));
      });
      tools.append(summary, hide);
      header.append(titles, tools);

      const bar = node("div", "", "cmp-bar");
      const barFill = node("div", "", "cmp-bar-fill");
      bar.append(barFill);

      const wrap = node("div", "", "cmp-table-wrap");
      const table = node("table", "", "cmp-table");
      const head = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["#", "Model", "Durum", "İlerleme", "Süre", "Test", "Puan", "İşlem"].forEach((label) => { const th = node("th", label); th.scope = "col"; headRow.append(th); });
      head.append(headRow);
      const body = document.createElement("tbody");
      body.className = "comparison-candidates";
      table.append(head, body);
      wrap.append(table);
      const note = node("p", "Modeller sırayla projenin .taxcli/comparisons klasöründe çalışır. Sonucu inceleyip Uygula ile bu projeye aktarabilirsin.", "comparison-note");
      root.append(header, bar, wrap, note);
      current = { projectPath, conversationId, heading, summary, barFill };

      variants.forEach((v) => {
        const isJudge = v.variantId === "judge";
        const el = document.createElement("tr");
        el.className = `comparison-candidate${isJudge ? " judge" : ""}`;
        el.dataset.variantId = v.variantId;
        el.title = v.projectPath || "";
        const rank = node("td", isJudge ? "" : "–", "cmp-rank");
        if (isJudge) rank.innerHTML = '<i class="fa-solid fa-scale-balanced" aria-hidden="true"></i>';
        const modelCell = document.createElement("th");
        modelCell.scope = "row";
        modelCell.className = "cmp-model";
        const name = node("strong", isJudge ? "Hakem" : v.engineName || v.engineId);
        const modelName = node("small", isJudge ? `${v.engineName.replace(/^Hakem · /, "")} · ${v.model || "Auto"}` : v.model || "Auto");
        const activity = node("p", "", "comparison-activity");
        const warningText = node("p", "", "comparison-warning");
        modelCell.append(name, modelName, activity, warningText);
        const stateCell = document.createElement("td");
        const badge = node("span", "", "comparison-state");
        stateCell.append(badge);
        const barCell = document.createElement("td");
        const rowBar = node("div", "", "cmp-row-bar");
        const rowFill = node("div", "", "cmp-row-fill");
        rowBar.append(rowFill); barCell.append(rowBar);
        const timing = node("td", "—", "cmp-time");
        const tests = node("td", "—", "cmp-tests");
        const scoreCell = node("td", "—", "cmp-score");
        const actionCell = document.createElement("td");
        const actions = node("div", "", "comparison-actions");
        const chat = node("button", "Canlı", "ghost-button"); chat.type = "button";
        chat.title = "Canlı çıktıyı aç";
        chat.addEventListener("click", () => Promise.resolve(openConversation(projectPath, rows.get(v.variantId).conversationId, v.variantId)).catch((error) => phase(error.message)));
        const result = node("button", "İncele", "ghost-button"); result.type = "button";
        result.title = "Değişiklikleri incele / uygula";
        result.addEventListener("click", () => Promise.resolve(openResult(rows.get(v.variantId).runId)).catch((error) => phase(error.message)));
        actions.append(chat, result); actionCell.append(actions);
        el.append(rank, modelCell, stateCell, barCell, timing, tests, scoreCell, actionCell);
        body.append(el);
        rows.set(v.variantId, { el, rank, badge, activity, warningText, timing, tests, scoreCell, bar: rowBar, barFill: rowFill, result, chat, conversationId: v.conversationId, status: "queued", lastEventAt: 0 });
        update(v.variantId, {});
      });
      sync();
    }

    function event(payload, summary = "") {
      const entry = [...rows.entries()].find(([, row]) => row.runId === payload.runId);
      if (!entry) return;
      const [id, row] = entry;
      row.lastEventAt = Date.now();
      if (payload.type === "error") update(id, { error: payload.message || "Ajan hatası" });
      else if (payload.type === "approval-request") update(id, { status: "approval", message: "Devam etmek için işlem onayı gerekiyor." });
      else if (payload.type === "finished") update(id, { status: payload.code == null ? "cancelled" : payload.code === 0 && !row.error ? "completed" : "failed", message: payload.code === 0 ? "Çalışma tamamlandı; sonuç kaydediliyor." : `Ajan çıkış kodu: ${payload.code}`, endedAt: Date.now() });
      else if (payload.type === "status" || payload.type === "output" || payload.type === "started" || payload.type === "approval-resolved") update(id, { status: "running", message: String(summary || payload.message || "Ajan başlatıldı; ilk çıktı bekleniyor…").slice(-300) });
    }

    const timer = setInterval(() => {
      for (const row of rows.values()) {
        if (!row.startedAt) continue;
        row.timing.textContent = clock((row.endedAt || Date.now()) - row.startedAt);
        row.timing.title = active.has(row.status) && row.lastEventAt ? `Son etkinlik ${Math.floor((Date.now() - row.lastEventAt) / 1000)} sn önce` : "";
      }
    }, 1000);
    timer.unref?.();
    return { start, update, event, phase, sync, scores };
  };
})();
