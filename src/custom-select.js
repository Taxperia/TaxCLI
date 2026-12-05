(function exposeCustomSelect(root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else if (root) root.TaxCliSelect = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function createCustomSelect(root) {
  "use strict";

  // Themed replacement for native <select> popups. The native element stays in
  // the DOM (visually hidden) so existing code keeps reading .value, rebuilding
  // options and listening for "change" exactly as before.
  const enhanced = new WeakMap();
  let openState = null;
  let idCounter = 0;

  function optionLabel(option) {
    return String(option?.label || option?.textContent || "").trim();
  }

  function selectableOptions(select) {
    return [...select.options].filter((option) => !option.hidden && option.style.display !== "none");
  }

  function close({ focusTrigger = false } = {}) {
    if (!openState) return;
    const { menu, trigger, onDocDown, onScroll } = openState;
    openState = null;
    menu.remove();
    trigger.setAttribute("aria-expanded", "false");
    trigger.closest(".cs")?.classList.remove("open");
    document.removeEventListener("pointerdown", onDocDown, true);
    window.removeEventListener("resize", onScroll, true);
    document.removeEventListener("scroll", onScroll, true);
    if (focusTrigger) trigger.focus();
  }

  function commit(select, value) {
    if (select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function positionMenu(menu, trigger) {
    const rect = trigger.getBoundingClientRect();
    const viewportH = window.innerHeight;
    const viewportW = window.innerWidth;
    const width = Math.max(rect.width, 180);
    menu.style.minWidth = `${Math.round(width)}px`;
    menu.style.maxWidth = `${Math.max(width, Math.min(360, viewportW - 16))}px`;
    const menuH = Math.min(menu.scrollHeight, 320);
    const below = viewportH - rect.bottom - 8;
    const openUp = below < Math.min(menuH, 220) && rect.top > below;
    menu.style.maxHeight = `${Math.max(120, Math.min(320, (openUp ? rect.top : below) - 8))}px`;
    // Settings rows put the control on the right edge, so grow the menu leftwards there.
    const preferred = rect.left + rect.width / 2 > viewportW / 2 ? rect.right - menu.offsetWidth : rect.left;
    const left = Math.min(Math.max(8, preferred), Math.max(8, viewportW - menu.offsetWidth - 8));
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = openUp ? "" : `${Math.round(rect.bottom + 4)}px`;
    menu.style.bottom = openUp ? `${Math.round(viewportH - rect.top + 4)}px` : "";
    menu.classList.toggle("up", openUp);
  }

  function setActive(menu, index) {
    const items = [...menu.querySelectorAll(".cs-option:not([aria-disabled='true'])")];
    if (!items.length) return;
    const bounded = (index + items.length) % items.length;
    items.forEach((item, i) => item.classList.toggle("active", i === bounded));
    const active = items[bounded];
    menu.setAttribute("aria-activedescendant", active.id);
    active.scrollIntoView({ block: "nearest" });
    return active;
  }

  function open(select) {
    const state = enhanced.get(select);
    if (!state || select.disabled) return;
    if (openState?.select === select) return close();
    close();
    const { trigger } = state;
    const menu = document.createElement("div");
    menu.className = "cs-menu";
    menu.setAttribute("role", "listbox");
    menu.tabIndex = -1;
    const listId = `cs-list-${++idCounter}`;
    menu.id = listId;
    trigger.setAttribute("aria-controls", listId);
    const appendOption = (option, index) => {
      const item = document.createElement("div");
      item.className = "cs-option";
      item.id = `${listId}-${index}`;
      item.setAttribute("role", "option");
      item.dataset.value = option.value;
      const selected = option.selected;
      item.setAttribute("aria-selected", selected ? "true" : "false");
      if (option.disabled) item.setAttribute("aria-disabled", "true");
      const label = document.createElement("span");
      label.className = "cs-option-label";
      label.textContent = optionLabel(option);
      const check = document.createElement("i");
      check.className = "fa-solid fa-check cs-check";
      check.setAttribute("aria-hidden", "true");
      item.append(label, check);
      menu.append(item);
    };
    let index = 0;
    for (const child of select.children) {
      if (child.tagName === "OPTGROUP") {
        const group = document.createElement("div");
        group.className = "cs-group";
        group.textContent = child.label;
        menu.append(group);
        [...child.children].forEach((option) => { if (!option.hidden) appendOption(option, index++); });
      } else if (child.tagName === "OPTION" && !child.hidden) {
        appendOption(child, index++);
      }
    }
    if (!index) {
      const empty = document.createElement("div");
      empty.className = "cs-empty";
      empty.textContent = "Seçenek yok";
      menu.append(empty);
    }
    // The popup lives on <body>, outside .settings-shell, so copy the resolved theme tokens.
    const styles = getComputedStyle(state.wrapper);
    const pick = (...names) => names.map((name) => styles.getPropertyValue(name).trim()).find(Boolean) || "";
    menu.style.setProperty("--cs-bg", pick("--s-card", "--panel-2"));
    menu.style.setProperty("--cs-line", pick("--s-line", "--line"));
    menu.style.setProperty("--cs-text", pick("--s-text", "--text"));
    menu.style.setProperty("--cs-muted", pick("--s-muted", "--muted"));
    menu.style.setProperty("--cs-accent", pick("--s-accent", "--accent"));
    menu.style.setProperty("--cs-hover", pick("--s-nav-active", "--panel-3"));
    document.body.append(menu);
    positionMenu(menu, trigger);
    const items = [...menu.querySelectorAll(".cs-option:not([aria-disabled='true'])")];
    const selectedIndex = Math.max(0, items.findIndex((item) => item.getAttribute("aria-selected") === "true"));
    setActive(menu, selectedIndex);

    menu.addEventListener("pointerdown", (event) => event.preventDefault());
    menu.addEventListener("click", (event) => {
      const item = event.target.closest(".cs-option");
      if (!item || item.getAttribute("aria-disabled") === "true") return;
      commit(select, item.dataset.value);
      close({ focusTrigger: true });
    });
    menu.addEventListener("pointermove", (event) => {
      const item = event.target.closest(".cs-option:not([aria-disabled='true'])");
      if (!item || item.classList.contains("active")) return;
      const list = [...menu.querySelectorAll(".cs-option:not([aria-disabled='true'])")];
      setActive(menu, list.indexOf(item));
    });
    const onDocDown = (event) => {
      if (menu.contains(event.target) || state.wrapper.contains(event.target)) return;
      close();
    };
    const onScroll = (event) => {
      if (event?.target && menu.contains(event.target)) return;
      close();
    };
    document.addEventListener("pointerdown", onDocDown, true);
    window.addEventListener("resize", onScroll, true);
    document.addEventListener("scroll", onScroll, true);
    trigger.setAttribute("aria-expanded", "true");
    state.wrapper.classList.add("open");
    openState = { select, menu, trigger, onDocDown, onScroll, typed: "", typedAt: 0 };
  }

  function handleKey(select, event) {
    const state = enhanced.get(select);
    if (!state) return;
    const isOpen = openState?.select === select;
    const key = event.key;
    if (!isOpen) {
      if (["ArrowDown", "ArrowUp", "Enter", " ", "Spacebar"].includes(key)) {
        event.preventDefault();
        open(select);
      }
      return;
    }
    const menu = openState.menu;
    const items = [...menu.querySelectorAll(".cs-option:not([aria-disabled='true'])")];
    const current = items.findIndex((item) => item.classList.contains("active"));
    if (key === "Escape") { event.preventDefault(); event.stopPropagation(); close({ focusTrigger: true }); return; }
    if (key === "Tab") { close(); return; }
    if (key === "ArrowDown") { event.preventDefault(); setActive(menu, current + 1); return; }
    if (key === "ArrowUp") { event.preventDefault(); setActive(menu, current - 1); return; }
    if (key === "Home") { event.preventDefault(); setActive(menu, 0); return; }
    if (key === "End") { event.preventDefault(); setActive(menu, items.length - 1); return; }
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      const active = items[current];
      if (active) commit(select, active.dataset.value);
      close({ focusTrigger: true });
      return;
    }
    if (key.length === 1 && /\S/.test(key)) {
      const now = Date.now();
      openState.typed = now - openState.typedAt > 700 ? key : openState.typed + key;
      openState.typedAt = now;
      const needle = openState.typed.toLocaleLowerCase("tr-TR");
      const match = items.findIndex((item) => item.textContent.trim().toLocaleLowerCase("tr-TR").startsWith(needle));
      if (match >= 0) setActive(menu, match);
    }
  }

  function sync(select) {
    const state = enhanced.get(select);
    if (!state) return;
    const option = select.options[select.selectedIndex];
    state.label.textContent = option ? optionLabel(option) : (select.getAttribute("placeholder") || "Seçin");
    state.trigger.disabled = select.disabled;
    state.wrapper.classList.toggle("disabled", select.disabled);
    state.trigger.title = select.title || state.label.textContent;
    if (openState?.select === select) close();
  }

  function patchValueAccessors(select) {
    // Programmatic `select.value = x` does not fire events; keep the trigger label honest.
    const proto = Object.getPrototypeOf(select);
    for (const property of ["value", "selectedIndex"]) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, property)
        || Object.getOwnPropertyDescriptor(proto, property);
      if (!descriptor?.set) continue;
      Object.defineProperty(select, property, {
        configurable: true,
        enumerable: descriptor.enumerable,
        get() { return descriptor.get.call(this); },
        set(next) { descriptor.set.call(this, next); sync(this); }
      });
    }
  }

  function enhance(select) {
    if (!(select instanceof HTMLSelectElement) || enhanced.has(select) || select.multiple || select.size > 1) return;
    if (select.dataset.native === "true" || select.closest("[data-native-selects]")) return;
    const wrapper = document.createElement("span");
    wrapper.className = "cs";
    // Carry layout classes (width rules such as .s-select or toolbar overrides) to the visible control.
    select.classList.forEach((name) => wrapper.classList.add(name));
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "cs-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const ariaLabel = select.getAttribute("aria-label") || select.closest("label")?.querySelector("strong,span")?.textContent?.trim() || "";
    if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);
    const label = document.createElement("span");
    label.className = "cs-label";
    const chevron = document.createElement("i");
    chevron.className = "fa-solid fa-chevron-down cs-chevron";
    chevron.setAttribute("aria-hidden", "true");
    trigger.append(label, chevron);
    select.parentNode.insertBefore(wrapper, select);
    wrapper.append(select, trigger);
    select.classList.add("cs-native");
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    enhanced.set(select, { wrapper, trigger, label });
    patchValueAccessors(select);
    trigger.addEventListener("click", () => open(select));
    trigger.addEventListener("keydown", (event) => handleKey(select, event));
    select.addEventListener("change", () => sync(select));
    // A <label> wrapping the select would otherwise focus the hidden native control.
    select.addEventListener("focus", () => trigger.focus());
    new MutationObserver(() => sync(select)).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "selected", "label", "title"] });
    sync(select);
  }

  function enhanceAll(scope = document) {
    scope.querySelectorAll?.("select").forEach((select) => {
      if (select.matches(".s-select, [data-custom-select]") || select.closest("#userSettingsView, .office-view, .settings-shell, [data-custom-selects]")) enhance(select);
    });
  }

  function autoEnhance(rootNode = document.body) {
    enhanceAll(rootNode);
    new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.tagName === "SELECT") enhanceAll(node.parentNode || rootNode);
          else enhanceAll(node);
        });
      }
    }).observe(rootNode, { childList: true, subtree: true });
  }

  if (root && root.document) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => autoEnhance());
    else autoEnhance();
  }

  return Object.freeze({ enhance, enhanceAll, sync, close });
});
