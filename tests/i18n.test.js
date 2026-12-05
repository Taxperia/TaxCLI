const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadRendererLanguages() {
  const src = path.join(__dirname, "../src");
  const html = fs.readFileSync(path.join(src, "index.html"), "utf8");
  const document = { documentElement: {} };
  const context = vm.createContext({ window: {}, document });
  for (const [, script] of html.matchAll(/<script src="(locales\/[^"]+\.js|i18n\.js)"><\/script>/g)) {
    vm.runInContext(fs.readFileSync(path.join(src, script), "utf8"), context, { filename: script });
  }
  return { ...context.window, document };
}

test("every selectable interface language loads its translations from the renderer entry point", () => {
  const { TaxCliI18n, TaxCliLocales, document } = loadRendererLanguages();
  const expected = {
    tr: "Ayarlar", en: "Settings", de: "Einstellungen", es: "Ajustes", fr: "Paramètres",
    it: "Impostazioni", pt: "Configurações", ru: "Настройки", ja: "設定", "zh-Hans": "设置"
  };

  assert.deepEqual(Array.from(TaxCliI18n.LANGUAGES, ({ code }) => code).sort(), Object.keys(expected).sort());
  for (const [code, label] of Object.entries(expected)) {
    assert.equal(TaxCliI18n.setLanguage(code), code);
    assert.equal(document.documentElement.lang, code);
    assert.equal(TaxCliI18n.t(" Ayarlar "), ` ${label} `);
    if (code === "tr") continue;
    for (const key of Object.keys(TaxCliLocales.en)) {
      assert.ok(TaxCliLocales[code][key]?.trim(), `${code} is missing ${key}`);
    }
  }
});

test("unknown language codes and missing entries retain the Turkish source", () => {
  const { TaxCliI18n } = loadRendererLanguages();
  TaxCliI18n.setLanguage("ja");
  assert.equal(TaxCliI18n.t("çeviri kataloğunda olmayan örnek"), "çeviri kataloğunda olmayan örnek");
  assert.equal(TaxCliI18n.t("constructor"), "constructor");
  assert.equal(TaxCliI18n.setLanguage("unknown"), "tr");
  assert.equal(TaxCliI18n.t("Ayarlar"), "Ayarlar");
});
