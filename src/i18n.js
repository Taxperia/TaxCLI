(function initI18n(globalObject) {
  "use strict";
  // Interface translation. TaxCLI's UI is written in Turkish; each locale file maps a
  // Turkish UI string to its translation. The translator swaps matching text nodes and
  // placeholder/title/aria-label attributes, and keeps doing so for UI added later.
  // Chat messages, code, inputs and anything marked data-no-i18n are never touched.
  const LANGUAGES = Object.freeze([
    { code: "tr", name: "Türkçe", english: "Turkish" },
    { code: "en", name: "English", english: "English" },
    { code: "de", name: "Deutsch", english: "German" },
    { code: "es", name: "Español", english: "Spanish" },
    { code: "fr", name: "Français", english: "French" },
    { code: "it", name: "Italiano", english: "Italian" },
    { code: "pt", name: "Português", english: "Portuguese" },
    { code: "ru", name: "Русский", english: "Russian" },
    { code: "ja", name: "日本語", english: "Japanese" },
    { code: "zh-Hans", name: "简体中文", english: "Simplified Chinese" }
  ]);
  const ATTRIBUTES = ["placeholder", "title", "aria-label"];
  const SKIP_SELECTOR = "[data-no-i18n], .message-content, .response-body, pre, code, script, style, .terminal-output, .xterm, webview";
  const textSources = new WeakMap(); // text node → { source, shown }
  const attrSources = new WeakMap(); // element → { [attr]: { source, shown } }
  let language = "tr";
  let dictionary = null;
  let observer = null;

  function locales() { return globalObject.TaxCliLocales || {}; }

  function translate(source) {
    if (!dictionary) return null;
    const trimmed = source.trim();
    if (!trimmed) return null;
    // HTML wraps long text over several lines; match on single spaces like the catalog does.
    const key = trimmed.replace(/\s+/g, " ");
    if (!Object.hasOwn(dictionary, key)) return null;
    const value = dictionary[key];
    // Keep the surrounding whitespace of the original text node.
    const start = source.indexOf(trimmed);
    return source.slice(0, start) + value + source.slice(start + trimmed.length);
  }

  function skipped(element) {
    return !element || Boolean(element.closest?.(SKIP_SELECTOR));
  }

  function applyText(node) {
    const parent = node.parentElement;
    if (skipped(parent) || parent.closest("textarea, [contenteditable]")) return;
    let record = textSources.get(node);
    if (!record || node.data !== record.shown) {
      record = { source: node.data, shown: node.data };
      textSources.set(node, record);
    }
    const next = language === "tr" ? record.source : (translate(record.source) ?? record.source);
    if (node.data !== next) node.data = next;
    record.shown = next;
  }

  function applyAttributes(element) {
    if (skipped(element)) return;
    let records = attrSources.get(element);
    for (const attr of ATTRIBUTES) {
      if (!element.hasAttribute(attr)) continue;
      const current = element.getAttribute(attr);
      if (!records) { records = {}; attrSources.set(element, records); }
      let record = records[attr];
      if (!record || current !== record.shown) record = records[attr] = { source: current, shown: current };
      const next = language === "tr" ? record.source : (translate(record.source) ?? record.source);
      if (current !== next) element.setAttribute(attr, next);
      record.shown = next;
    }
  }

  function applyTree(root) {
    if (!root) return;
    if (root.nodeType === 3) return applyText(root);
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (skipped(root)) return;
      applyAttributes(root);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node.nodeType === 1 && node.matches(SKIP_SELECTOR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 3) applyText(node);
      else applyAttributes(node);
    }
  }

  function startObserver() {
    if (observer || typeof MutationObserver === "undefined") return;
    observer = new MutationObserver((mutations) => {
      if (language === "tr" && !dictionary) return;
      for (const mutation of mutations) {
        if (mutation.type === "childList") mutation.addedNodes.forEach(applyTree);
        else if (mutation.type === "characterData") applyText(mutation.target);
        else if (mutation.type === "attributes") applyAttributes(mutation.target);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  }

  function normalize(code) {
    const value = String(code || "").trim();
    return LANGUAGES.some((item) => item.code === value) ? value : "tr";
  }

  function setLanguage(code) {
    language = normalize(code);
    dictionary = language === "tr" ? null : (locales()[language] || null);
    document.documentElement.lang = language;
    applyTree(document.body);
    startObserver();
    return language;
  }

  /** Translate a string for code paths that build text outside the DOM (toasts, titles). */
  function t(source) {
    return language === "tr" ? source : (translate(String(source)) ?? source);
  }

  globalObject.TaxCliI18n = Object.freeze({ LANGUAGES, setLanguage, t, current: () => language, translateTree: applyTree });
})(typeof window !== "undefined" ? window : globalThis);
