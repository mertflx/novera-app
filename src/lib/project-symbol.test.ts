import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORIES } from "./capture/categories.ts";
import { projectSymbol } from "./project-symbol.ts";

test("her hazır kategorinin simgesi var, takma ad ve büyük harf de tanınır", () => {
  for (const c of CATEGORIES) assert.ok(projectSymbol(c.name), c.name);
  assert.equal(projectSymbol(" KİŞİSEL "), "personal");
  assert.equal(projectSymbol("Üniversite"), "lesson");
  assert.equal(projectSymbol("staj"), "career");
  assert.equal(projectSymbol("Atölye"), null);
});
