// node --test src/lib/notification-target.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { isCurrent, parseTarget } from "./notification-target.ts";

const ID = "0a90c923-f2aa-40d7-ad72-a7efc03eb77e";

test("görev ve etkinlik etiketleri", () => {
  assert.deepEqual(parseTarget(`task:${ID}`), { kind: "task", id: ID, startsAt: null });
  assert.deepEqual(parseTarget(`task:${ID}:h1`), { kind: "task", id: ID, startsAt: null });
  assert.deepEqual(parseTarget(`event:${ID}:1798027200`), { kind: "event", id: ID, startsAt: 1798027200 });
  assert.deepEqual(parseTarget(`event:${ID}:eve:1798027200`), { kind: "event", id: ID, startsAt: 1798027200 });
});

test("diğer bildirimler tamamlanamaz", () => {
  for (const tag of [`exam:${ID}:w`, "group:h1:bugün", `digest:${ID}`, "task:1", `task:${ID}:h1;x`, "", null, 5]) assert.equal(parseTarget(tag), null);
});

test("ileri taşınan tekrarlı etkinlik eski bildirimle eşleşmez", () => {
  const target = parseTarget(`event:${ID}:1798027200`)!;
  assert.equal(isCurrent(target, new Date(1798027200_000).toISOString()), true);
  assert.equal(isCurrent(target, new Date(1798632000_000).toISOString()), false);
});
