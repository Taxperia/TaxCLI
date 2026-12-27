(async () => {
  const request = await window.taxcliApproval.get();
  if (!request) return window.taxcliApproval.decide("deny");
  document.getElementById("summary").textContent = request.summary || request.tool;
  const show = (id, text) => { const node = document.getElementById(id); node.textContent = text || ""; node.hidden = !text; };
  const foreground = [request.foreground?.title, request.foreground?.process].filter(Boolean).join(" · ");
  show("warning", request.warning);
  // Everything that will be typed or opened, with line breaks made visible.
  show("detail", String(request.detail || "").replace(/\r?\n/g, "↵\n"));
  show("target", request.target ? `Hedef: ${request.target}` : foreground ? `Odaktaki pencere: ${foreground}` : "");
  show("task", request.task ? `İstediğin görev: ${request.task}` : "");
  let remaining = Math.max(5, Math.round((request.timeoutMs || 60000) / 1000) - 2);
  const timer = document.getElementById("timer");
  timer.textContent = String(remaining);
  const tick = setInterval(() => {
    remaining -= 1;
    timer.textContent = String(Math.max(0, remaining));
    if (remaining <= 0) { clearInterval(tick); window.taxcliApproval.decide("deny"); }
  }, 1000);
  const decide = (choice) => { clearInterval(tick); window.taxcliApproval.decide(choice); };
  const allow = document.getElementById("allow");
  allow.addEventListener("click", () => decide("allow"));
  // A click already on its way to another window must not approve a card that just appeared.
  setTimeout(() => { allow.disabled = false; }, 700);
  document.getElementById("deny").addEventListener("click", () => decide("deny"));
  document.getElementById("stop").addEventListener("click", () => decide("stop"));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") decide("deny"); });
  // Deny is the safe default focus; approving takes a deliberate click or Tab+Enter.
  document.getElementById("deny").focus();
})();
