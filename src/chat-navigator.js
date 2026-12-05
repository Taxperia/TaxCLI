(function exposeChatNavigator(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.TaxCliChatNavigator = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createChatNavigator(root) {
  "use strict";

  // Thin right-edge navigator: one tick per user turn, hover shows the prompt and
  // the start of the answer, click scrolls to that turn.
  const MAX_TICKS = 40;

  function clean(text, max) {
    const value = String(text || "").replace(/\s+/g, " ").trim();
    return value.length > max ? `${value.slice(0, max - 1)}…` : value;
  }

  function turnsOf(conversation) {
    const turns = [];
    let current = null;
    for (const article of conversation.querySelectorAll(":scope > article.message")) {
      if (article.classList.contains("user")) {
        current = { user: article, assistant: null };
        turns.push(current);
      } else if (current && !current.assistant && article.classList.contains("assistant")) {
        current.assistant = article;
      }
    }
    return turns;
  }

  function promptText(article) {
    return clean(article?.querySelector(".message-content")?.textContent, 160);
  }

  function answerText(article) {
    if (!article) return "";
    const body = article.querySelector(".response-body") || article.querySelector(".office-run-head strong") || article.querySelector(".message-content");
    return clean(body?.textContent, 240);
  }

  function attach({ conversation, host }) {
    if (!conversation || !host) return null;
    const nav = document.createElement("nav");
    nav.className = "chat-nav";
    nav.setAttribute("aria-label", "Sohbet mesajları");
    nav.hidden = true;
    host.append(nav);
    const tip = document.createElement("div");
    tip.className = "chat-nav-tip";
    tip.setAttribute("role", "tooltip");
    document.body.append(tip);
    let turns = [];
    let frame = 0;

    const showTip = (button, turn) => {
      const answer = answerText(turn.assistant);
      tip.innerHTML = "";
      const title = document.createElement("strong");
      title.textContent = promptText(turn.user) || "Görsel veya boş mesaj";
      tip.append(title);
      if (answer) {
        const body = document.createElement("p");
        body.textContent = answer;
        tip.append(body);
      } else {
        const pending = document.createElement("small");
        pending.textContent = "Yanıt bekleniyor…";
        tip.append(pending);
      }
      const rect = button.getBoundingClientRect();
      tip.classList.add("show");
      const height = tip.offsetHeight;
      tip.style.left = `${Math.max(12, rect.left - tip.offsetWidth - 10)}px`;
      tip.style.top = `${Math.max(12, Math.min(window.innerHeight - height - 12, rect.top + rect.height / 2 - height / 2))}px`;
    };
    const hideTip = () => tip.classList.remove("show");

    const markActive = () => {
      if (!turns.length) return;
      const top = conversation.getBoundingClientRect().top;
      let active = 0;
      turns.forEach((turn, index) => {
        if (turn.user.getBoundingClientRect().top - top <= conversation.clientHeight * 0.35) active = index;
      });
      if (conversation.scrollTop + conversation.clientHeight >= conversation.scrollHeight - 4) active = turns.length - 1;
      nav.querySelectorAll(".chat-nav-item").forEach((button) => {
        button.classList.toggle("active", Number(button.dataset.turn) === active);
      });
    };

    const render = () => {
      frame = 0;
      turns = turnsOf(conversation);
      const visible = conversation.offsetParent !== null;
      nav.hidden = !visible || turns.length < 2;
      if (nav.hidden) { hideTip(); return; }
      // Long chats keep the most recent turns; older ones collapse into one marker.
      const start = Math.max(0, turns.length - MAX_TICKS);
      nav.innerHTML = start ? '<span class="chat-nav-more" aria-hidden="true"></span>' : "";
      turns.slice(start).forEach((turn, offset) => {
        const index = start + offset;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chat-nav-item";
        button.dataset.turn = String(index);
        button.setAttribute("aria-label", `Mesaj ${index + 1}: ${promptText(turn.user)}`);
        button.addEventListener("mouseenter", () => showTip(button, turn));
        button.addEventListener("focus", () => showTip(button, turn));
        button.addEventListener("mouseleave", hideTip);
        button.addEventListener("blur", hideTip);
        button.addEventListener("click", () => {
          hideTip();
          turn.user.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        nav.append(button);
      });
      markActive();
    };
    // setTimeout (not rAF) so updates also land while the window is in the background.
    const schedule = () => { if (!frame) frame = setTimeout(render, 60); };

    new MutationObserver(schedule).observe(conversation, { childList: true });
    conversation.addEventListener("scroll", markActive, { passive: true });
    window.addEventListener("resize", schedule);
    // The workspace toggles between hero and chat by class; re-check visibility then.
    const view = conversation.closest(".view");
    if (view) new MutationObserver(schedule).observe(view, { attributes: true, attributeFilter: ["class"] });
    schedule();
    return { refresh: schedule };
  }

  function autoAttach() {
    const conversation = document.getElementById("conversation");
    const host = conversation?.closest(".workspace-main") || conversation?.parentElement;
    return attach({ conversation, host });
  }

  if (root && root.document) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { root.TaxCliChatNavigatorInstance = autoAttach(); });
    else root.TaxCliChatNavigatorInstance = autoAttach();
  }

  return Object.freeze({ attach, turnsOf });
});
