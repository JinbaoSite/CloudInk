import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import { db } from "./db.js";
import {
  nextRunAt,
  validateTimezone,
  scheduledStreamOutcome,
  enqueueScheduledTask,
} from "./scheduler.js";

test("scheduled tasks create project sessions, reuse fixed sessions and reject foreign sessions", () => {
  db.exec("SAVEPOINT scheduled_target_test");
  try {
    const user = crypto.randomUUID();
    const project = crypto.randomUUID();
    const task = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO users(id,email,password_hash,created_at,username) VALUES(?,?,?,?,?)",
    ).run(user, `${user}@test.invalid`, "unused", now, user);
    db.prepare(
      "INSERT INTO projects(id,user_id,name,directory,created_at,updated_at) VALUES(?,?,?,?,?,?)",
    ).run(project, user, "test", ".", now, now);
    db.prepare(
      "INSERT INTO scheduled_tasks(id,user_id,name,prompt,cron_expression,created_at,updated_at,project_id,session_mode,overlap_policy) VALUES(?,?,?,?,?,?,?,?,?,?)",
    ).run(
      task,
      user,
      "test",
      "hello",
      "0 9 * * *",
      now,
      now,
      project,
      "fixed",
      "queue",
    );
    const first = enqueueScheduledTask(task, "2026-01-01T00:00:00Z");
    const second = enqueueScheduledTask(task, "2026-01-02T00:00:00Z");
    assert.equal(first.sessionId, second.sessionId);
    assert.equal(
      (
        db
          .prepare("SELECT project_id FROM sessions WHERE id=?")
          .get(first.sessionId) as { project_id: string }
      ).project_id,
      project,
    );
    db.prepare("UPDATE scheduled_tasks SET user_id=? WHERE id=?").run(
      user,
      task,
    );
    db.prepare("UPDATE sessions SET project_id=NULL WHERE id=?").run(
      first.sessionId,
    );
    assert.throws(
      () => enqueueScheduledTask(task, "2026-01-03T00:00:00Z"),
      /固定会话/,
    );
    db.prepare(
      "UPDATE scheduled_tasks SET session_mode='new',fixed_session_id=NULL WHERE id=?",
    ).run(task);
    assert.notEqual(
      enqueueScheduledTask(task, "2026-01-04T00:00:00Z").sessionId,
      first.sessionId,
    );
  } finally {
    db.exec("ROLLBACK TO scheduled_target_test; RELEASE scheduled_target_test");
  }
});

test("scheduled runs distinguish user interruption from success and failure", () => {
  assert.deepEqual(
    scheduledStreamOutcome('{"type":"interrupted"}\n{"type":"done"}\n'),
    { error: "用户已中断此次回复", interrupted: true },
  );
  assert.deepEqual(scheduledStreamOutcome('{"type":"done"}\n'), {
    error: "",
    interrupted: false,
  });
  assert.deepEqual(
    scheduledStreamOutcome('{"type":"error","error":"failed"}\n'),
    { error: "failed", interrupted: false },
  );
  assert.equal(
    scheduledStreamOutcome('{"type":"question"}\n{"type":"done"}\n')
      .interrupted,
    false,
  );
});

test("calculates daily schedules in the configured timezone", () => {
  assert.equal(
    nextRunAt(
      "0 9 * * *",
      "Asia/Shanghai",
      new Date("2026-08-14T00:01:00.000Z"),
    ),
    "2026-08-14T01:00:00.000Z",
  );
});

test("supports interval and weekday cron fields", () => {
  assert.equal(
    nextRunAt(
      "*/30 * * * 1-5",
      "Asia/Shanghai",
      new Date("2026-08-14T00:01:00.000Z"),
    ),
    "2026-08-14T00:30:00.000Z",
  );
});

test("rejects invalid cron expressions and timezones", () => {
  assert.equal(validateTimezone("Not/A_Timezone"), false);
  assert.throws(() => nextRunAt("0 9 * *", "Asia/Shanghai"));
  assert.throws(() => nextRunAt("70 9 * * *", "Asia/Shanghai"));
});
