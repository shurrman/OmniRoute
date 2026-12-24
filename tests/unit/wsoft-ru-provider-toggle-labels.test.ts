import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// wsoft: the provider account toggles rendered the English placeholder keys in Russian.
test("ru provider toggles have real Russian labels", () => {
  const messages = JSON.parse(readFileSync("src/i18n/messages/ru.json", "utf8"));
  assert.equal(messages.providers.toggleOnShort, "Вкл.");
  assert.equal(messages.providers.toggleOffShort, "Выкл.");
});
