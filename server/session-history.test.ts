import assert from "node:assert/strict";
import test from "node:test";
import Database from "better-sqlite3";
import { activityPage, sessionSummary } from "./session-history.js";

function fixture() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE messages(id TEXT PRIMARY KEY,session_id TEXT,role TEXT,content TEXT,created_at TEXT);
  CREATE TABLE message_attachments(message_id TEXT PRIMARY KEY,files TEXT);`);
  const insert = db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)");
  let i = 0;
  function add(role: string, session = "a") {
    i++;
    insert.run(String(i), session, role, "content" + i, "time" + i);
    return i;
  }
  return { db, add };
}
test("summary keeps attachments, metrics, interrupted turns and legacy messages", () => {
  const { db, add } = fixture();
  add("activity");
  const turn = add("user");
  db.prepare("INSERT INTO message_attachments VALUES(?,?)").run(
    String(turn),
    '[{"name":"test.png"}]',
  );
  add("activity");
  add("activity", "b");
  const end = add("activity");
  add("assistant");
  add("metrics");
  add("user");
  add("interruption");
  const rows = sessionSummary(db, "a");
  assert.deepEqual(
    rows.map((m) => m.role),
    ["activity", "user", "assistant", "metrics", "user", "interruption"],
  );
  assert.equal(rows[1].activityEnd, end);
  assert.equal(rows[1].activityTime, "time" + end);
  assert.equal(rows[4].activityEnd, undefined);
  assert.deepEqual("attachments" in rows[1] && rows[1].attachments, [
    { name: "test.png" },
  ]);
  assert.equal(JSON.stringify(rows).includes("content" + end), false);
  db.close();
});
test("activity pages stay within session and prompt boundaries and preserve order", () => {
  const { db, add } = fixture();
  const turn = add("user");
  const expected = Array.from({ length: 81 }, () => {
    add("activity", "b");
    return add("activity");
  });
  add("user");
  add("activity");
  assert.equal(activityPage(db, "b", turn), null);
  assert.equal(activityPage(db, "a", expected[0]), null);
  const recent = activityPage(db, "a", turn)!;
  const middle = activityPage(db, "a", turn, recent.before!)!;
  const oldest = activityPage(db, "a", turn, middle.before!)!;
  assert.equal(recent.items.length, 40);
  assert.equal(oldest.before, null);
  assert.deepEqual(
    [...oldest.items, ...middle.items, ...recent.items].map((m) => m.cursor),
    expected,
  );
  db.close();
});
