import type Database from "better-sqlite3";

type Row = {
  cursor: number;
  id: string;
  role: string;
  content: string;
  created_at: string;
  files: string | null;
  activityEnd?: number;
  activityTime?: string;
};

// Keep the last activity cursor on its user message for polling and lazy loading.
// Legacy rows before the first prompt have no turn anchor and stay inline.
export function sessionSummary(db: Database.Database, sessionId: string) {
  const rows = db
    .prepare(
      `
    SELECT m.rowid AS cursor,m.id,m.role,m.created_at,
      CASE WHEN m.role != 'activity' OR m.rowid < COALESCE(
        (SELECT MIN(rowid) FROM messages WHERE session_id=? AND role='user'),9223372036854775807
      ) THEN m.content END AS content,a.files
    FROM messages m LEFT JOIN message_attachments a ON m.role='user' AND a.message_id=m.id
    WHERE m.session_id=? ORDER BY m.rowid
  `,
    )
    .iterate(sessionId, sessionId) as IterableIterator<Row>;
  let prompt: Row | undefined;
  const result = [];
  for (const row of rows) {
    if (row.role === "user") prompt = row;
    if (prompt && row.role === "activity") {
      prompt.activityEnd = row.cursor;
      prompt.activityTime = row.created_at;
      continue;
    }
    result.push(row);
  }
  return result.map(({ files, ...message }) =>
    files ? { ...message, attachments: JSON.parse(files) } : message,
  );
}

export function activityPage(
  db: Database.Database,
  sessionId: string,
  turn: number,
  before?: number,
) {
  const prompt = db
    .prepare(
      "SELECT 1 FROM messages WHERE session_id=? AND rowid=? AND role='user'",
    )
    .get(sessionId, turn);
  if (!prompt) return null;
  const rows = db
    .prepare(
      `
    SELECT rowid AS cursor,id,role,content,created_at FROM messages
    WHERE session_id=? AND role='activity' AND rowid>? AND rowid<?
      AND rowid < COALESCE((SELECT MIN(rowid) FROM messages
        WHERE session_id=? AND role='user' AND rowid>?),9223372036854775807)
    ORDER BY rowid DESC LIMIT 41
  `,
    )
    .all(
      sessionId,
      turn,
      before ?? Number.MAX_SAFE_INTEGER,
      sessionId,
      turn,
    ) as Row[];
  const more = rows.length > 40;
  if (more) rows.pop();
  rows.reverse();
  return { items: rows, before: more ? rows[0].cursor : null };
}
