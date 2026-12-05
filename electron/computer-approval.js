(async () => {
  const request = await window.taxcliApproval.get();
  if (!request) return window.taxcliApproval.decide("deny");
  document.getElementById("summary").textContent = request.summary || request.tool;
  const target = [request.foreground?.title, request.foreground?.process].filter(Boolean).join(" · ");
  document.getElementById("target").textContent = target ? `Odaktaki pencere: ${target}` : "";
  let remaining = Math.max(5, Math.round((request.timeoutMs || 60000) / 1000) - 2);
  const timer = document.getElementById("timer");
  timer.textContent = String(remaining);
  const tick = setInterval(() => {
    remaining -= 1;
    timer.textContent = String(Math.max(0, remaining));
    if (remaining <= 0) { clearInterval(tick); window.taxcliApproval.decide("deny"); }
  }, 1000);
  const decide = (choice) => { clearInterval(tick); window.taxcliApproval.decide(choice); };
  document.getElementById("allow").addEventListener("click", () => decide("allow"));
  document.getElementById("deny").addEventListener("click", () => decide("deny"));
  document.getElementById("stop").addEventListener("click", () => decide("stop"));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") decide("deny"); });
  // Deny is the safe default focus; approving takes a deliberate click or Tab+Enter.
  document.getElementById("deny").focus();
})();
