import "dotenv/config";
import express from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import multer from "multer";
import { z } from "zod";
import { sessionSummary, activityPage } from "./session-history.js";
import { db, workspaceRoot } from "./db.js";
import { createCodexEditDetails } from "./codex-edit.js";
import { recordUserInterruption } from "./interruption.js";
import {
  normalizeQuestions,
  pendingQuestionSchema,
  questionsFromCodexEvent,
  watchCodexQuestions,
  type PendingQuestion,
} from "./questions.js";
import {
  descriptionForSlashItem,
  discoverCodexCapabilities,
  discoverSlashDescriptions,
} from "./slash.js";
import {
  enqueueScheduledTask,
  nextRunAt,
  startTaskScheduler,
  validateTimezone,
  wakeTaskScheduler,
} from "./scheduler.js";
import {
  listWorkspaceEntries,
  readEditableFile,
  removeWorkspaceEntry,
  resolveWorkspaceDirectory,
  resolveWorkspaceEntry,
  resolveWorkspaceFile,
  resolveWorkspaceTarget,
  editableFileVersion,
} from "./workspace.js";
import {
  cookieOptions,
  requireAuth,
  tokenFor,
  type AuthedRequest,
} from "./auth.js";
import {
  activitiesFromEvent,
  configuredClaudeModels,
  detectClaudeCapabilities,
  detectClaudeModel,
  questionsFromEvent,
  responseMetricsFromEvent,
  runClaude,
  messageBoundaryFromEvent,
  textFromEvent,
  thinkingDeltaFromEvent,
} from "./claude.js";
import {
  activitiesFromCodexEvent,
  createCodexAnswerTracker,
  codexAvailable,
  codexThreadIdFromEvent,
  configuredCodexModels,
  currentCodexModel,
  metricsForCodexTurn,
  metricsFromCodexEvent,
  runCodex,
  textFromCodexEvent,
} from "./codex.js";
const app = express();
app.use(
  compression({
    filter: (_req, res) =>
      !String(res.getHeader("Content-Type") || "").includes(
        "application/x-ndjson",
      ) && compression.filter(_req, res),
  }),
);
const appName = process.env.APP_NAME?.trim().slice(0, 60) || "CloudInk";
const ROOT_USERNAME = "root";
const rootPassword = process.env.ROOT_PASSWORD;
if (rootPassword) {
  const rootEmail = (process.env.ROOT_EMAIL || "root@cloudink.local")
    .trim()
    .toLowerCase();
  if (
    rootPassword.length < 8 ||
    !z.string().email().safeParse(rootEmail).success
  )
    throw new Error("ROOT_EMAIL 或 ROOT_PASSWORD 配置无效");
  const existingRoot = db
    .prepare("SELECT id FROM users WHERE username=?")
    .get(ROOT_USERNAME) as { id: string } | undefined;
  if (existingRoot)
    db.prepare("UPDATE users SET email=?,approved=1 WHERE id=?").run(
      rootEmail,
      existingRoot.id,
    );
  else {
    const passwordHash = await bcrypt.hash(rootPassword, 12);
    db.prepare(
      "INSERT INTO users(id,email,password_hash,created_at,username,approved) VALUES(?,?,?,?,?,1)",
    ).run(
      crypto.randomUUID(),
      rootEmail,
      passwordHash,
      new Date().toISOString(),
      ROOT_USERNAME,
    );
  }
  fs.mkdirSync(path.join(workspaceRoot, ROOT_USERNAME), { recursive: true });
}
const detectedModel = detectClaudeModel(process.cwd());
type ActiveClaudeRun = {
  id: string;
  abort: AbortController;
  userId: string;
  startedAt: string;
  waitingForInput?: boolean;
  onQuestion?: (question: PendingQuestion) => void;
  interruptedAt?: string;
  completion: Promise<void>;
};
const activeClaudeRuns = new Map<string, ActiveClaudeRun>();
function requestedProjectId(req: express.Request) {
  return typeof req.query.project_id === "string"
    ? req.query.project_id
    : typeof req.headers["x-cloudink-project"] === "string"
      ? req.headers["x-cloudink-project"]
      : "";
}
function projectWorkspaceFor(userId: string, projectId = "") {
  const user = db
    .prepare("SELECT username FROM users WHERE id=?")
    .get(userId) as { username: string } | undefined;
  if (!user) return null;
  const legacyRoot =
    user.username === ROOT_USERNAME
      ? workspaceRoot
      : path.join(workspaceRoot, user.username);
  if (!projectId) {
    fs.mkdirSync(legacyRoot, { recursive: true });
    return legacyRoot;
  }
  const project = db
    .prepare("SELECT directory FROM projects WHERE id=? AND user_id=?")
    .get(projectId, userId) as { directory: string } | undefined;
  if (!project) return null;
  const legacyWorkspace = path.join(
    legacyRoot,
    ".cloudink-projects",
    project.directory,
  );
  if (
    /^[a-f0-9-]{36}$/i.test(project.directory) &&
    fs.existsSync(legacyWorkspace)
  )
    return legacyWorkspace;
  try {
    return resolveWorkspaceDirectory(legacyRoot, project.directory);
  } catch {
    return null;
  }
}
function ensureProjectDirectory(userId: string, directory: string) {
  const ordinaryWorkspace = projectWorkspaceFor(userId);
  if (!ordinaryWorkspace) throw new Error("普通工作区不存在");
  const user = db
    .prepare("SELECT username FROM users WHERE id=?")
    .get(userId) as { username: string } | undefined;
  if (!user) throw new Error("用户不存在");
  const entered = directory.trim().replace(/\\/g, "/");
  const userPrefix = `/${user.username}/`;
  if (entered.startsWith("/") && !entered.startsWith(userPrefix))
    throw new Error(`项目目录必须位于 /${user.username}/ 下`);
  const normalized = (
    entered.startsWith(userPrefix) ? entered.slice(userPrefix.length) : entered
  ).replace(/^\.\//, "");
  if (!normalized) throw new Error("请选择或创建项目目录");
  const target = resolveWorkspaceFile(ordinaryWorkspace, normalized);
  fs.mkdirSync(target, { recursive: true });
  return {
    absolutePath: resolveWorkspaceDirectory(ordinaryWorkspace, normalized),
    directory: normalized,
  };
}
// Keep the finance application isolated while publishing it below /car.
app.use("/car", (req, res) => {
  const proxyRequest = http.request(
    {
      hostname: "127.0.0.1",
      port: 3000,
      method: req.method,
      path: req.originalUrl,
      headers: { ...req.headers, host: "127.0.0.1:3000" },
    },
    (proxyResponse) => {
      res.status(proxyResponse.statusCode || 502);
      for (const [name, value] of Object.entries(proxyResponse.headers)) {
        if (value !== undefined) res.setHeader(name, value);
      }
      proxyResponse.pipe(res);
    },
  );
  proxyRequest.on("error", () => {
    if (!res.headersSent)
      res.status(502).send("Car finance service unavailable");
    else res.end();
  });
  req.pipe(proxyRequest);
});
app.use(express.json({ limit: "6mb" }));
app.use(cookieParser());
app.get("/api/public-config", (_req, res) => res.json({ appName }));
type PublishedPageRecord = {
  file_path: string;
  kind: "file" | "folder";
  username: string;
  token: string;
};
function encodedPublicPath(value: string) {
  return value.split("/").map(encodeURIComponent).join("/");
}
function publicPageUrl(page: PublishedPageRecord) {
  const publishedPath =
    page.kind === "folder" ? `${page.file_path}/` : page.file_path;
  return `/${encodeURIComponent(page.username)}/published/${encodedPublicPath(publishedPath)}?token=${page.token}`;
}
function legacyPublishedResourceUrl(page: PublishedPageRecord, resource = "") {
  if (page.kind === "file") return `/published/${page.token}/page.html`;
  const folderName = encodeURIComponent(path.posix.basename(page.file_path));
  const suffix = resource ? `/${encodedPublicPath(resource)}` : "/";
  return `/published/${page.token}/${folderName}${suffix}`;
}
function servePublishedResource(
  page: PublishedPageRecord,
  resource: string,
  res: express.Response,
) {
  try {
    const workspace = path.join(workspaceRoot, page.username);
    const publicationRoot = resolveWorkspaceEntry(workspace, page.file_path);
    let absolutePath: string;
    if (page.kind === "file") {
      if (resource) throw new Error("Page not found");
      absolutePath = publicationRoot;
    } else {
      const requestedResource = resource || "index.html";
      const normalizedResource = requestedResource.endsWith("/")
        ? `${requestedResource}index.html`
        : requestedResource;
      absolutePath = resolveWorkspaceEntry(publicationRoot, normalizedResource);
      const realRoot = fs.realpathSync(publicationRoot);
      const realResource = fs.realpathSync(absolutePath);
      const relative = path.relative(realRoot, realResource);
      if (relative.startsWith("..") || path.isAbsolute(relative))
        throw new Error("Page not found");
    }
    const stat = fs.lstatSync(absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error("Page not found");
    res.set({
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    });
    if (/\.html?$/i.test(absolutePath)) {
      // A published document is untrusted user HTML. A sandboxed opaque origin
      // lets scripts run without inheriting the Web UI login origin.
      res.set(
        "Content-Security-Policy",
        "sandbox allow-scripts allow-forms allow-modals allow-popups",
      );
    }
    return res.sendFile(absolutePath);
  } catch {
    return res.status(404).send("Page not found");
  }
}
app.get(/^\/([a-z0-9][a-z0-9_-]*)\/published\/(.+)$/, (req, res) => {
  const username = req.params[0];
  const requestedPath = req.params[1];
  const queryToken = z
    .string()
    .regex(/^[a-f0-9]{48}$/)
    .safeParse(req.query.token);
  if (req.query.token !== undefined && !queryToken.success)
    return res.status(404).send("Page not found");
  const cookieTokens = Object.entries(req.cookies || {})
    .filter(([name, value]) =>
      Boolean(name.startsWith("cloudink_published_") && value),
    )
    .map(([, value]) => String(value));
  const tokens = queryToken.success ? [queryToken.data] : cookieTokens;
  let page: PublishedPageRecord | undefined;
  for (const token of tokens) {
    const candidate = db
      .prepare(
        "SELECT p.file_path,p.kind,p.token,u.username FROM published_pages p JOIN users u ON u.id=p.user_id WHERE p.token=? AND u.username=?",
      )
      .get(token, username) as PublishedPageRecord | undefined;
    if (!candidate) continue;
    const matches =
      candidate.kind === "file"
        ? requestedPath === candidate.file_path
        : requestedPath.startsWith(`${candidate.file_path}/`);
    if (matches) {
      page = candidate;
      break;
    }
  }
  if (!page && !requestedPath.endsWith("/")) {
    for (const token of tokens) {
      const folder = db
        .prepare(
          "SELECT p.file_path,p.kind,p.token,u.username FROM published_pages p JOIN users u ON u.id=p.user_id WHERE p.token=? AND u.username=? AND p.kind='folder' AND p.file_path=?",
        )
        .get(token, username, requestedPath) as PublishedPageRecord | undefined;
      if (!folder) continue;
      const tokenQuery = queryToken.success
        ? `?token=${encodeURIComponent(queryToken.data)}`
        : "";
      return res.redirect(
        302,
        `/${encodeURIComponent(username)}/published/${encodedPublicPath(requestedPath)}/${tokenQuery}`,
      );
    }
  }
  if (!page) return res.status(404).send("Page not found");
  if (queryToken.success)
    res.cookie(`cloudink_published_${page.token.slice(0, 12)}`, page.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 30 * 86400_000,
      path: `/${encodeURIComponent(username)}/published/`,
    });
  const resource =
    page.kind === "folder"
      ? requestedPath.slice(page.file_path.length + 1)
      : "";
  const internalUrl = legacyPublishedResourceUrl(page, resource);
  const isHtmlRequest =
    /\.html?$/i.test(requestedPath) ||
    (page.kind === "folder" && (!resource || resource.endsWith("/")));
  if (!isHtmlRequest) return res.redirect(302, internalUrl);
  res.set({
    "Content-Security-Policy":
      "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-cache",
  });
  return res.type("html").send(`<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Published page</title><style>html,body,iframe{width:100%;height:100%;margin:0;border:0;display:block}</style></head>
<body><iframe src="${internalUrl}" sandbox="allow-scripts allow-forms allow-modals allow-popups" title="Published page"></iframe></body></html>`);
});
app.get(/^\/published\/([a-f0-9]{48})(?:\/(.*))?$/, (req, res) => {
  const page = db
    .prepare(
      "SELECT p.file_path,p.kind,p.token,u.username FROM published_pages p JOIN users u ON u.id=p.user_id WHERE p.token=?",
    )
    .get(req.params[0]) as PublishedPageRecord | undefined;
  if (!page) return res.status(404).send("Page not found");
  if (page.kind === "file") {
    if (req.params[1] !== "page.html")
      return res.status(404).send("Page not found");
    return servePublishedResource(page, "", res);
  }
  const publishedPath = req.params[1] || "";
  const [folderName, ...resourceParts] = publishedPath.split("/");
  if (folderName !== path.posix.basename(page.file_path))
    return res.status(404).send("Page not found");
  return servePublishedResource(page, resourceParts.join("/"), res);
});
const MAX_UPLOAD_SIZE = 500 * 1024 * 1024;
function safeUploadFilename(originalName: string) {
  const original = path.basename(originalName).slice(0, 180);
  const extension = path.extname(original).replace(/[^.a-zA-Z0-9]/g, "");
  const stem =
    path
      .basename(original, path.extname(original))
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 80) || "file";
  return `${crypto.randomUUID()}-${stem}${extension}`;
}
const upload = multer({
  defParamCharset: "utf8",
  // Large uploads must be streamed to disk instead of being buffered in the
  // Node.js heap. requireAuth runs before this middleware, so userId is set.
  storage: multer.diskStorage({
    destination: (req, _file, done) => {
      const uid = (req as AuthedRequest).userId;
      const workspace = projectWorkspaceFor(uid, requestedProjectId(req));
      if (!workspace) return done(new Error("项目不存在"), "");
      try {
        const requestedDirectory =
          typeof req.query.directory === "string" ? req.query.directory : "";
        const uploadDir = requestedDirectory
          ? resolveWorkspaceDirectory(workspace, requestedDirectory)
          : workspace;
        done(null, uploadDir);
      } catch (error) {
        done(error as Error, "");
      }
    },
    filename: (req, file, done) => {
      if (typeof req.query.directory !== "string")
        return done(null, safeUploadFilename(file.originalname));
      const name = path.basename(file.originalname).slice(0, 180) || "file";
      const extension = path.extname(name);
      const stem = path.basename(name, extension);
      try {
        const uid = (req as AuthedRequest).userId;
        const workspace = projectWorkspaceFor(uid, requestedProjectId(req));
        if (!workspace) throw new Error("项目不存在");
        const directory = resolveWorkspaceDirectory(
          workspace,
          req.query.directory,
        );
        let candidate = name;
        let suffix = 1;
        while (fs.existsSync(path.join(directory, candidate)))
          candidate = `${stem}-${suffix++}${extension}`;
        done(null, candidate);
      } catch (error) {
        done(error as Error, "");
      }
    },
  }),
  // Busboy emits its limit event at equality; allow the documented inclusive cap.
  limits: { fileSize: MAX_UPLOAD_SIZE + 1, files: 10 },
});
const credentials = z.object({
  email: z
    .string()
    .email()
    .transform((v) => v.toLowerCase()),
  password: z.string().min(6).max(128),
});
const loginCredentials = z
  .object({
    identifier: z.string().trim().min(2).max(254).optional(),
    // Keep accepting `email` so older clients can still sign in.
    email: z.string().trim().min(2).max(254).optional(),
    password: z.string().min(6).max(128),
  })
  .transform((value) => ({
    identifier: (value.identifier || value.email || "").toLowerCase(),
    password: value.password,
  }))
  .refine((value) => Boolean(value.identifier));
const registration = credentials.extend({
  username: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[a-z0-9][a-z0-9_-]*$/)
    .transform((value) => value.toLowerCase()),
});
app.post("/api/auth/register", async (req, res) => {
  const p = registration.safeParse(req.body);
  if (!p.success)
    return res.status(400).json({
      error: "请输入有效邮箱、至少 6 位密码和有效用户名",
    });
  if (p.data.username === ROOT_USERNAME)
    return res.status(403).json({ error: "该用户名为系统保留账号" });
  try {
    const id = crypto.randomUUID(),
      now = new Date().toISOString();
    db.prepare(
      "INSERT INTO users(id,email,password_hash,created_at,username,approved,approval_status) VALUES(?,?,?,?,?,0,'pending')",
    ).run(
      id,
      p.data.email,
      await bcrypt.hash(p.data.password, 12),
      now,
      p.data.username,
    );
    return res.status(202).json({
      pending: true,
      message: "注册申请已提交，请等待管理员审批",
    });
  } catch {
    return res.status(409).json({ error: "邮箱或用户名已注册" });
  }
});
app.post("/api/auth/login", async (req, res) => {
  const p = loginCredentials.safeParse(req.body);
  if (!p.success)
    return res.status(400).json({ error: "用户名、邮箱或密码错误" });
  const u = db
    .prepare("SELECT * FROM users WHERE email=? OR username=?")
    .get(p.data.identifier, p.data.identifier) as any;
  if (!u || !(await bcrypt.compare(p.data.password, u.password_hash)))
    return res.status(401).json({ error: "用户名、邮箱或密码错误" });
  if (u.approval_status === "rejected")
    return res.status(403).json({ error: "注册申请未通过，请联系 Root" });
  if (!u.approved)
    return res.status(403).json({ error: "账号正在等待管理员审批" });
  res
    .cookie("session", await tokenFor(u.id), cookieOptions)
    .json({ email: u.email, username: u.username });
});
app.post("/api/auth/logout", (_req, res) =>
  res.clearCookie("session", { path: "/" }).status(204).end(),
);
app.get("/api/me", requireAuth, (req, res) => {
  const u = db
    .prepare("SELECT email,username,created_at FROM users WHERE id=?")
    .get((req as AuthedRequest).userId);
  res.json(
    u && {
      ...(u as { email: string; username: string; created_at: string }),
      isRoot: (u as { username: string }).username === ROOT_USERNAME,
    },
  );
});
const passwordChange = z.object({
  newPassword: z.string().min(8).max(128),
});
app.post("/api/me/password", requireAuth, async (req, res) => {
  const parsed = passwordChange.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: "新密码至少需要 8 位" });
  db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
    await bcrypt.hash(parsed.data.newPassword, 12),
    (req as AuthedRequest).userId,
  );
  return res.status(204).end();
});
app.get("/api/config", requireAuth, async (_req, res) => {
  const [model, isCodexAvailable] = await Promise.all([
    detectedModel,
    codexAvailable(),
  ]);
  const codexModel = currentCodexModel();
  return res.json({
    model,
    models: configuredClaudeModels(model),
    appName,
    backends: [
      {
        value: "claude",
        label: "Claude Code",
        available: true,
        model,
        models: configuredClaudeModels(model),
      },
      {
        value: "codex",
        label: "Codex",
        available: isCodexAvailable,
        model: codexModel,
        models: configuredCodexModels(),
      },
    ],
  });
});
const scheduledTaskPayload = z.object({
  name: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(100000),
  cronExpression: z.string().trim().min(5).max(120),
  timezone: z.string().trim().min(1).max(80).default("Asia/Shanghai"),
  backend: z.enum(["claude", "codex"]).default("claude"),
  model: z.string().trim().max(160).nullable().optional(),
  mode: z.enum(["auto", "plan", "manual", "acceptEdits"]).default("auto"),
  overlapPolicy: z.enum(["skip", "queue"]).default("skip"),
  enabled: z.boolean().default(true),
  projectId: z.string().min(1).nullable().optional(),
  sessionMode: z.enum(["new", "fixed"]).default("new"),
  fixedSessionId: z.string().min(1).nullable().optional(),
});
function scheduledTargetError(
  userId: string,
  data: z.infer<typeof scheduledTaskPayload>,
) {
  if (
    data.projectId &&
    !db
      .prepare("SELECT 1 FROM projects WHERE id=? AND user_id=?")
      .get(data.projectId, userId)
  )
    return "项目不存在";
  if (
    data.sessionMode === "fixed" &&
    data.fixedSessionId &&
    !db
      .prepare(
        "SELECT 1 FROM sessions WHERE id=? AND user_id=? AND backend=? AND project_id IS ?",
      )
      .get(data.fixedSessionId, userId, data.backend, data.projectId || null)
  )
    return "固定会话不存在或与所选项目、后端不一致";
  return null;
}
app.get("/api/scheduled-task-sessions", requireAuth, (req, res) => {
  return res.json(
    db
      .prepare(
        "SELECT id,title,backend,project_id FROM sessions WHERE user_id=? ORDER BY updated_at DESC",
      )
      .all((req as AuthedRequest).userId),
  );
});
app.get("/api/scheduled-tasks", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  return res.json(
    db
      .prepare(
        `SELECT t.*,
          (SELECT r.status FROM scheduled_task_runs r WHERE r.task_id=t.id ORDER BY r.created_at DESC LIMIT 1) last_status,
          (SELECT r.finished_at FROM scheduled_task_runs r WHERE r.task_id=t.id ORDER BY r.created_at DESC LIMIT 1) last_finished_at,
          (SELECT count(*) FROM scheduled_task_runs r WHERE r.task_id=t.id) run_count
         FROM scheduled_tasks t WHERE t.user_id=? ORDER BY t.enabled DESC,t.next_run_at,t.created_at DESC`,
      )
      .all(uid),
  );
});
app.post("/api/scheduled-tasks", requireAuth, (req, res) => {
  const payload = scheduledTaskPayload.safeParse(req.body);
  if (!payload.success)
    return res.status(400).json({ error: "定时任务配置无效" });
  if (!validateTimezone(payload.data.timezone))
    return res.status(400).json({ error: "时区无效" });
  const targetError = scheduledTargetError(
    (req as AuthedRequest).userId,
    payload.data,
  );
  if (targetError) return res.status(400).json({ error: targetError });
  let nextRun: string;
  try {
    nextRun = nextRunAt(payload.data.cronExpression, payload.data.timezone);
  } catch (error) {
    return res
      .status(400)
      .json({ error: `Cron 表达式无效：${(error as Error).message}` });
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO scheduled_tasks(id,user_id,name,prompt,cron_expression,timezone,backend,model,
     permission_mode,overlap_policy,enabled,next_run_at,created_at,updated_at,project_id,session_mode,fixed_session_id)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    id,
    (req as AuthedRequest).userId,
    payload.data.name,
    payload.data.prompt,
    payload.data.cronExpression,
    payload.data.timezone,
    payload.data.backend,
    payload.data.model || null,
    payload.data.mode,
    payload.data.overlapPolicy,
    payload.data.enabled ? 1 : 0,
    payload.data.enabled ? nextRun : null,
    now,
    now,
    payload.data.projectId || null,
    payload.data.sessionMode,
    payload.data.sessionMode === "fixed"
      ? payload.data.fixedSessionId || null
      : null,
  );
  return res.status(201).json({ id, next_run_at: nextRun });
});
app.put("/api/scheduled-tasks/:id", requireAuth, (req, res) => {
  const payload = scheduledTaskPayload.safeParse(req.body);
  if (!payload.success)
    return res.status(400).json({ error: "定时任务配置无效" });
  const uid = (req as AuthedRequest).userId;
  const task = db
    .prepare("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?")
    .get(req.params.id, uid);
  if (!task) return res.status(404).json({ error: "定时任务不存在" });
  const targetError = scheduledTargetError(uid, payload.data);
  if (targetError) return res.status(400).json({ error: targetError });
  let nextRun: string;
  try {
    nextRun = nextRunAt(payload.data.cronExpression, payload.data.timezone);
  } catch (error) {
    return res
      .status(400)
      .json({ error: `Cron 表达式无效：${(error as Error).message}` });
  }
  db.prepare(
    `UPDATE scheduled_tasks SET name=?,prompt=?,cron_expression=?,timezone=?,backend=?,model=?,
     permission_mode=?,overlap_policy=?,enabled=?,next_run_at=?,updated_at=?,project_id=?,session_mode=?,fixed_session_id=?
     WHERE id=? AND user_id=?`,
  ).run(
    payload.data.name,
    payload.data.prompt,
    payload.data.cronExpression,
    payload.data.timezone,
    payload.data.backend,
    payload.data.model || null,
    payload.data.mode,
    payload.data.overlapPolicy,
    payload.data.enabled ? 1 : 0,
    payload.data.enabled ? nextRun : null,
    new Date().toISOString(),
    payload.data.projectId || null,
    payload.data.sessionMode,
    payload.data.sessionMode === "fixed"
      ? payload.data.fixedSessionId || null
      : null,
    req.params.id,
    uid,
  );
  wakeTaskScheduler();
  return res.json({ id: req.params.id, next_run_at: nextRun });
});
app.post("/api/scheduled-tasks/:id/run", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const task = db
    .prepare("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?")
    .get(req.params.id, uid) as { id: string } | undefined;
  if (!task) return res.status(404).json({ error: "定时任务不存在" });
  try {
    const run = enqueueScheduledTask(task.id);
    wakeTaskScheduler();
    return res.status(202).json(run);
  } catch (error) {
    return res.status(409).json({ error: (error as Error).message });
  }
});
app.get("/api/scheduled-tasks/:id/runs", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const task = db
    .prepare("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?")
    .get(req.params.id, uid);
  if (!task) return res.status(404).json({ error: "定时任务不存在" });
  return res.json(
    db
      .prepare(
        `SELECT r.*,s.title FROM scheduled_task_runs r
         LEFT JOIN sessions s ON s.id=r.session_id
         WHERE r.task_id=? ORDER BY r.created_at DESC LIMIT 100`,
      )
      .all(req.params.id),
  );
});
app.delete("/api/scheduled-tasks/:id", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const task = db
    .prepare("SELECT id FROM scheduled_tasks WHERE id=? AND user_id=?")
    .get(req.params.id, uid);
  if (!task) return res.status(404).json({ error: "定时任务不存在" });
  const running = db
    .prepare(
      "SELECT 1 FROM scheduled_task_runs WHERE task_id=? AND status='running' LIMIT 1",
    )
    .get(req.params.id);
  if (running)
    return res.status(409).json({ error: "任务正在执行，暂时不能删除" });
  const sessionIds = db
    .prepare(
      "SELECT DISTINCT session_id FROM scheduled_task_runs WHERE task_id=? AND session_id IS NOT NULL AND owns_session=1 AND NOT EXISTS (SELECT 1 FROM scheduled_tasks t WHERE t.id<>scheduled_task_runs.task_id AND t.fixed_session_id=scheduled_task_runs.session_id)",
    )
    .all(req.params.id) as Array<{ session_id: string }>;
  db.transaction(() => {
    db.prepare("DELETE FROM scheduled_tasks WHERE id=? AND user_id=?").run(
      req.params.id,
      uid,
    );
    const deleteSession = db.prepare(
      "DELETE FROM sessions WHERE id=? AND user_id=?",
    );
    for (const row of sessionIds) deleteSession.run(row.session_id, uid);
  })();
  return res.status(204).end();
});
function rootUser(req: express.Request) {
  return db
    .prepare("SELECT username FROM users WHERE id=?")
    .get((req as AuthedRequest).userId) as { username: string } | undefined;
}
function requireRoot(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (rootUser(req)?.username !== ROOT_USERNAME)
    return res.status(403).json({ error: "仅 Root 可以执行此操作" });
  next();
}
app.get("/api/admin/registrations", requireAuth, requireRoot, (_req, res) => {
  const users = db
    .prepare(
      `SELECT id,username,email,created_at,approval_status,reviewed_at
       FROM users
       WHERE approval_status IS NOT NULL
       ORDER BY CASE approval_status WHEN 'pending' THEN 0 ELSE 1 END,
                COALESCE(reviewed_at,created_at) DESC`,
    )
    .all();
  return res.json({ users });
});
app.get("/api/admin/users", requireAuth, requireRoot, (_req, res) => {
  const users = db
    .prepare(
      `SELECT id,username,email,created_at,approved,approval_status
       FROM users ORDER BY created_at DESC`,
    )
    .all();
  return res.json({ users });
});
app.get("/api/projects", requireAuth, (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const user = db
    .prepare("SELECT username FROM users WHERE id=?")
    .get(userId) as { username: string } | undefined;
  if (!user) return res.status(401).json({ error: "用户不存在" });
  const projects = db
    .prepare(
      `SELECT p.id,p.name,p.directory,p.source_directory,p.favorite,p.created_at,p.updated_at,
              COUNT(s.id) AS session_count
       FROM projects p LEFT JOIN sessions s ON s.project_id=p.id
       WHERE p.user_id=? GROUP BY p.id
       ORDER BY p.favorite DESC,p.updated_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown> & { directory: string }>;
  const workspace = projectWorkspaceFor(userId);
  return res.json({
    projects: projects.map((project) => {
      const resolved = projectWorkspaceFor(userId, String(project.id));
      const directory =
        workspace && resolved
          ? path.relative(workspace, resolved).split(path.sep).join("/")
          : project.directory;
      const displayedDirectory = `/${user.username}/${directory}`;
      return {
        ...project,
        directory: displayedDirectory,
        source_directory: displayedDirectory,
      };
    }),
  });
});
app.get("/api/projects/source-directories", requireAuth, (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const workspace = projectWorkspaceFor(userId);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const user = db
    .prepare("SELECT username FROM users WHERE id=?")
    .get(userId) as { username: string } | undefined;
  if (!user) return res.status(401).json({ error: "用户不存在" });
  try {
    const directories: string[] = [];
    const visit = (directory: string, relative = "", depth = 0) => {
      if (depth > 8) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (
          !entry.isDirectory() ||
          entry.isSymbolicLink() ||
          entry.name.startsWith(".") ||
          entry.name === "node_modules"
        )
          continue;
        const childRelative = relative
          ? `${relative}/${entry.name}`
          : entry.name;
        directories.push(childRelative);
        visit(path.join(directory, entry.name), childRelative, depth + 1);
      }
    };
    visit(workspace);
    directories.sort((a, b) => a.localeCompare(b));
    return res.json({
      directories: directories.map(
        (directory) => `/${user.username}/${directory}`,
      ),
    });
  } catch {
    return res.status(500).json({ error: "无法读取项目目录" });
  }
});
app.post("/api/projects", requireAuth, (req, res) => {
  const payload = z
    .object({
      name: z.string().trim().min(1).max(60),
      directory: z.string().trim().min(1).max(500).optional(),
      source_directory: z.string().trim().max(500).optional(),
    })
    .transform((value) => ({
      name: value.name,
      directory: value.directory || value.source_directory || "",
    }))
    .safeParse(req.body);
  if (!payload.success)
    return res
      .status(400)
      .json({ error: "项目名称不能为空且不能超过 60 个字符" });
  const userId = (req as AuthedRequest).userId;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    const projectDirectory = ensureProjectDirectory(
      userId,
      payload.data.directory,
    );
    db.prepare(
      "INSERT INTO projects(id,user_id,name,directory,source_directory,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
    ).run(
      id,
      userId,
      payload.data.name,
      projectDirectory.directory,
      projectDirectory.directory,
      now,
      now,
    );
    return res.status(201).json({
      id,
      name: payload.data.name,
      directory: `/${(db.prepare("SELECT username FROM users WHERE id=?").get(userId) as { username: string }).username}/${projectDirectory.directory}`,
      source_directory: `/${(db.prepare("SELECT username FROM users WHERE id=?").get(userId) as { username: string }).username}/${projectDirectory.directory}`,
      created_at: now,
      updated_at: now,
      session_count: 0,
    });
  } catch (error) {
    db.prepare("DELETE FROM projects WHERE id=? AND user_id=?").run(id, userId);
    return res.status(409).json({
      error: String((error as Error).message).includes("UNIQUE")
        ? "同名项目已存在"
        : (error as Error).message || "项目创建失败",
    });
  }
});
app.post("/api/projects/:id/favorite", requireAuth, (req, res) => {
  const payload = z.object({ favorite: z.boolean() }).safeParse(req.body);
  if (!payload.success) return res.status(400).json({ error: "置顶状态无效" });
  const now = new Date().toISOString();
  const result = db
    .prepare(
      "UPDATE projects SET favorite=?,updated_at=? WHERE id=? AND user_id=?",
    )
    .run(
      payload.data.favorite ? 1 : 0,
      now,
      req.params.id,
      (req as AuthedRequest).userId,
    );
  if (!result.changes) return res.status(404).json({ error: "项目不存在" });
  return res.json({
    id: req.params.id,
    favorite: payload.data.favorite ? 1 : 0,
    updated_at: now,
  });
});
app.patch("/api/projects/:id", requireAuth, (req, res) => {
  const payload = z
    .object({
      name: z.string().trim().min(1).max(60),
      directory: z.string().trim().min(1).max(500).optional(),
      source_directory: z.string().trim().max(500).optional(),
    })
    .transform((value) => ({
      name: value.name,
      directory: value.directory || value.source_directory || "",
    }))
    .safeParse(req.body);
  if (!payload.success)
    return res
      .status(400)
      .json({ error: "项目名称不能为空且不能超过 60 个字符" });
  try {
    const now = new Date().toISOString();
    const userId = (req as AuthedRequest).userId;
    const existing = db
      .prepare("SELECT directory FROM projects WHERE id=? AND user_id=?")
      .get(req.params.id, userId) as { directory: string } | undefined;
    if (!existing) return res.status(404).json({ error: "项目不存在" });
    const projectDirectory = ensureProjectDirectory(
      userId,
      payload.data.directory,
    );
    const result = db
      .prepare(
        "UPDATE projects SET name=?,directory=?,source_directory=?,updated_at=? WHERE id=? AND user_id=?",
      )
      .run(
        payload.data.name,
        projectDirectory.directory,
        projectDirectory.directory,
        now,
        req.params.id,
        userId,
      );
    if (!result.changes) return res.status(404).json({ error: "项目不存在" });
    const user = db
      .prepare("SELECT username FROM users WHERE id=?")
      .get(userId) as {
      username: string;
    };
    const displayedDirectory = `/${user.username}/${projectDirectory.directory}`;
    return res.json({
      id: req.params.id,
      name: payload.data.name,
      directory: displayedDirectory,
      source_directory: displayedDirectory,
      updated_at: now,
    });
  } catch {
    return res.status(409).json({ error: "同名项目已存在" });
  }
});
app.delete("/api/projects/:id", requireAuth, (req, res) => {
  const userId = (req as AuthedRequest).userId;
  const project = db
    .prepare("SELECT id,directory FROM projects WHERE id=? AND user_id=?")
    .get(req.params.id, userId) as
    { id: string; directory: string } | undefined;
  if (!project) return res.status(404).json({ error: "项目不存在" });
  const runningSession = db
    .prepare("SELECT id FROM sessions WHERE project_id=?")
    .all(project.id)
    .some((session) => activeClaudeRuns.has((session as { id: string }).id));
  if (runningSession)
    return res.status(409).json({ error: "项目中仍有任务运行，请稍后再删除" });
  try {
    db.transaction(() => {
      db.prepare("UPDATE sessions SET project_id=NULL WHERE project_id=?").run(
        project.id,
      );
      db.prepare("DELETE FROM projects WHERE id=? AND user_id=?").run(
        project.id,
        userId,
      );
    })();
    return res.status(204).end();
  } catch {
    return res.status(500).json({ error: "项目删除失败" });
  }
});
app.post(
  "/api/admin/registrations/:id/approve",
  requireAuth,
  requireRoot,
  (req, res) => {
    const user = db
      .prepare(
        "SELECT username FROM users WHERE id=? AND approval_status='pending'",
      )
      .get(req.params.id) as { username: string } | undefined;
    if (!user) return res.status(404).json({ error: "待审批用户不存在" });
    fs.mkdirSync(path.join(workspaceRoot, user.username), { recursive: true });
    db.prepare(
      "UPDATE users SET approved=1,approval_status='approved',reviewed_at=? WHERE id=?",
    ).run(new Date().toISOString(), req.params.id);
    return res.json({ id: req.params.id, approved: true });
  },
);
app.delete(
  "/api/admin/registrations/:id",
  requireAuth,
  requireRoot,
  (req, res) => {
    const result = db
      .prepare(
        `UPDATE users
         SET approved=0,approval_status='rejected',reviewed_at=?
         WHERE id=? AND approval_status='pending' AND username<>?`,
      )
      .run(new Date().toISOString(), req.params.id, ROOT_USERNAME);
    if (!result.changes)
      return res.status(404).json({ error: "待审批用户不存在" });
    return res.json({ id: req.params.id, approved: false });
  },
);
app.get("/api/slash-items", requireAuth, async (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const workspace = projectWorkspaceFor(uid, requestedProjectId(req));
  if (!workspace) return res.status(404).json({ error: "项目不存在" });
  const backend = req.query.backend === "codex" ? "codex" : "claude";
  const codexCapabilities =
    backend === "codex" ? discoverCodexCapabilities(workspace) : null;
  const capabilities =
    codexCapabilities || (await detectClaudeCapabilities(workspace));
  const skillNames = new Set(capabilities.skills);
  const descriptions =
    codexCapabilities?.descriptions ||
    discoverSlashDescriptions(workspace, backend);
  const item = (name: string, kind: "command" | "skill") => ({
    name: `/${name}`,
    description: descriptionForSlashItem(descriptions, name, kind),
  });
  res.json({
    commands: capabilities.slashCommands
      .filter((name) => !skillNames.has(name) && !name.startsWith("__"))
      .map((name) => item(name, "command")),
    skills: capabilities.skills.map((name) => item(name, "skill")),
  });
});
app.get("/api/workspace/files", requireAuth, async (req, res) => {
  const uid = (req as AuthedRequest).userId;
  // The Files tab is a user-level browser. Project scoping applies to agent
  // execution, attachments, and slash discovery, never to this file tree.
  const workspace = projectWorkspaceFor(uid);
  if (!workspace) return res.status(404).json({ error: "用户不存在" });
  const listing = await listWorkspaceEntries(workspace);
  const knownVersion =
    typeof req.query.version === "string" ? req.query.version : "";
  if (knownVersion && knownVersion === listing.version)
    return res.json({ changed: false, version: listing.version });
  return res.json({ ...listing, changed: true });
});
function userWorkspace(req: express.Request) {
  const uid = (req as AuthedRequest).userId;
  return projectWorkspaceFor(uid, requestedProjectId(req));
}
const previewSessions = new Map<
  string,
  { workspace: string; userId: string; expiresAt: number }
>();
const PREVIEW_LIFETIME = 5 * 60_000;
app.post("/api/workspace/preview-session", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  try {
    const requestedPath = z.string().min(1).parse(req.body.path);
    const file = resolveWorkspaceEntry(workspace, requestedPath);
    if (!/\.html?$/i.test(file) || !fs.statSync(file).isFile())
      throw new Error("只能预览 HTML 文件");
    const now = Date.now();
    for (const [token, session] of previewSessions)
      if (session.expiresAt <= now) previewSessions.delete(token);
    if (previewSessions.size >= 1024)
      previewSessions.delete(previewSessions.keys().next().value!);
    const token = crypto.randomBytes(24).toString("hex");
    previewSessions.set(token, {
      workspace: fs.realpathSync(workspace),
      userId: (req as AuthedRequest).userId,
      expiresAt: now + PREVIEW_LIFETIME,
    });
    res.set("Cache-Control", "no-store");
    return res.json({ token });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
// Opaque sandbox frames cannot use the application's SameSite login cookie.
// A short-lived read-only capability loads their assets without granting them
// the application's origin, authentication cookie, or write APIs.
app.get(
  /^\/api\/workspace\/preview-session\/([a-f0-9]{48})\/(.+)$/,
  (req, res) => {
    const session = previewSessions.get(req.params[0]);
    if (!session || session.expiresAt <= Date.now()) {
      previewSessions.delete(req.params[0]);
      return res.status(404).end();
    }
    const user = db
      .prepare("SELECT approved FROM users WHERE id=?")
      .get(session.userId) as { approved: number } | undefined;
    if (!user?.approved) return res.status(404).end();
    try {
      const file = resolveWorkspaceEntry(session.workspace, req.params[1]);
      if (!fs.statSync(file).isFile()) throw new Error("预览资源无效");
      res.set({
        "Access-Control-Allow-Origin": "*",
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      if (/\.html?$/i.test(file))
        res.set("Content-Security-Policy", "sandbox allow-scripts");
      return res.sendFile(file);
    } catch {
      return res.status(404).end();
    }
  },
);
app.get(/^\/api\/workspace\/preview\/(.+)$/, requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  try {
    const requestedPath = z.string().min(1).parse(req.params[0]);
    const absolutePath = resolveWorkspaceFile(workspace, requestedPath);
    const stat = fs.lstatSync(absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error("预览资源无效");
    const realWorkspace = fs.realpathSync(workspace);
    const realFile = fs.realpathSync(absolutePath);
    const relative = path.relative(realWorkspace, realFile);
    if (relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("文件路径无效");
    res.set({
      "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    });
    return res.sendFile(realFile);
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法读取预览资源";
    return res.status(message.includes("no such file") ? 404 : 400).json({
      error: message,
    });
  }
});
app.get("/api/workspace/file", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  try {
    const requestedPath = z.string().min(1).parse(req.query.path);
    const file = readEditableFile(workspace, requestedPath);
    return res.json({
      path: requestedPath,
      name: path.basename(requestedPath),
      size: file.stat.size,
      mtime: file.stat.mtime.toISOString(),
      version: file.version,
      content: file.content,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法读取文件";
    return res
      .status(message.includes("no such file") ? 404 : 400)
      .json({ error: message });
  }
});
app.put("/api/workspace/file", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const payload = z
    .object({
      path: z.string().min(1),
      content: z.string().max(5 * 1024 * 1024),
      version: z.string().min(1).optional(),
    })
    .safeParse(req.body);
  if (!payload.success)
    return res.status(400).json({ error: "文件内容无效或超过 5MB" });
  if (Buffer.byteLength(payload.data.content, "utf8") > 5 * 1024 * 1024)
    return res.status(400).json({ error: "文件内容无效或超过 5MB" });
  try {
    const file = readEditableFile(workspace, payload.data.path);
    if (!payload.data.version)
      return res.status(428).json({ error: "请重新读取文件后保存" });
    if (file.version !== payload.data.version)
      return res.status(409).json({
        error: "文件已在外部修改，请重新读取后再保存，本地修改已保留",
      });
    fs.writeFileSync(file.absolutePath, payload.data.content, "utf8");
    const stat = fs.statSync(file.absolutePath);
    return res.json({
      path: payload.data.path,
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      version: editableFileVersion(payload.data.content),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法保存文件";
    return res
      .status(message.includes("no such file") ? 404 : 400)
      .json({ error: message });
  }
});
app.get("/api/workspace/download", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  try {
    const requestedPath = z.string().min(1).parse(req.query.path);
    const absolutePath = resolveWorkspaceFile(workspace, requestedPath);
    const stat = fs.lstatSync(absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error("文件不可下载");
    const realFile = fs.realpathSync(absolutePath);
    const relative = path.relative(fs.realpathSync(workspace), realFile);
    if (relative.startsWith("..") || path.isAbsolute(relative))
      throw new Error("文件路径无效");
    return res.download(realFile, path.basename(requestedPath));
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.get("/api/workspace/publications", requireAuth, (req, res) => {
  const pages = db
    .prepare(
      "SELECT p.file_path,p.kind,p.token,p.created_at,p.updated_at,u.username FROM published_pages p JOIN users u ON u.id=p.user_id WHERE p.user_id=? ORDER BY p.updated_at DESC",
    )
    .all((req as AuthedRequest).userId) as Array<{
    file_path: string;
    kind: "file" | "folder";
    token: string;
    username: string;
    created_at: string;
    updated_at: string;
  }>;
  return res.json({
    pages: pages.map((page) => ({
      ...page,
      url: publicPageUrl(page),
    })),
  });
});
app.post("/api/workspace/publish", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const payload = z
    .object({
      path: z.string().min(1),
      kind: z.enum(["file", "folder"]).default("file"),
    })
    .safeParse(req.body);
  if (
    !payload.success ||
    (payload.data.kind === "file" && !/\.html?$/i.test(payload.data.path))
  )
    return res.status(400).json({ error: "只能发布 HTML 文件或网站文件夹" });
  try {
    const absolutePath = resolveWorkspaceEntry(workspace, payload.data.path);
    const stat = fs.lstatSync(absolutePath);
    if (
      stat.isSymbolicLink() ||
      (payload.data.kind === "file" && !stat.isFile()) ||
      (payload.data.kind === "folder" && !stat.isDirectory())
    )
      throw new Error("发布类型与工作区条目不匹配");
    if (payload.data.kind === "folder") {
      const indexPath = path.join(absolutePath, "index.html");
      const indexStat = fs.lstatSync(indexPath);
      if (!indexStat.isFile() || indexStat.isSymbolicLink())
        throw new Error("发布文件夹必须包含 index.html");
    }
    const userId = (req as AuthedRequest).userId;
    const existing = db
      .prepare(
        "SELECT token,kind FROM published_pages WHERE user_id=? AND file_path=?",
      )
      .get(userId, payload.data.path) as
      { token: string; kind: "file" | "folder" } | undefined;
    const now = new Date().toISOString();
    const token = existing?.token || crypto.randomBytes(24).toString("hex");
    if (existing)
      db.prepare(
        "UPDATE published_pages SET kind=?,updated_at=? WHERE user_id=? AND file_path=?",
      ).run(payload.data.kind, now, userId, payload.data.path);
    else
      db.prepare(
        "INSERT INTO published_pages(id,token,user_id,file_path,kind,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
      ).run(
        crypto.randomUUID(),
        token,
        userId,
        payload.data.path,
        payload.data.kind,
        now,
        now,
      );
    return res.status(existing ? 200 : 201).json({
      path: payload.data.path,
      kind: payload.data.kind,
      url: publicPageUrl({
        file_path: payload.data.path,
        kind: payload.data.kind,
        username: path.basename(workspace),
        token,
      }),
    });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.delete("/api/workspace/publish", requireAuth, (req, res) => {
  const requestedPath = z.string().min(1).safeParse(req.query.path);
  if (!requestedPath.success)
    return res.status(400).json({ error: "文件路径无效" });
  const result = db
    .prepare("DELETE FROM published_pages WHERE user_id=? AND file_path=?")
    .run((req as AuthedRequest).userId, requestedPath.data);
  if (!result.changes) return res.status(404).json({ error: "页面尚未发布" });
  return res.status(204).end();
});
app.post("/api/workspace/entry", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const payload = z
    .object({ path: z.string().min(1), kind: z.enum(["file", "folder"]) })
    .safeParse(req.body);
  if (!payload.success) return res.status(400).json({ error: "名称无效" });
  try {
    const target = resolveWorkspaceTarget(workspace, payload.data.path);
    if (fs.existsSync(target)) throw new Error("同名文件或目录已存在");
    if (payload.data.kind === "folder") fs.mkdirSync(target);
    else fs.writeFileSync(target, "", { flag: "wx" });
    return res.status(201).json({ path: payload.data.path });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.post("/api/workspace/rename", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const payload = z
    .object({
      path: z.string().min(1),
      name: z.string().trim().min(1).max(180),
      kind: z.enum(["file", "folder"]),
    })
    .safeParse(req.body);
  if (
    !payload.success ||
    path.posix.basename(payload.data.name) !== payload.data.name ||
    payload.data.name === "." ||
    payload.data.name === ".."
  )
    return res.status(400).json({ error: "名称无效" });
  try {
    const source = resolveWorkspaceFile(workspace, payload.data.path);
    const sourceStat = fs.lstatSync(source);
    if (sourceStat.isSymbolicLink()) throw new Error("不支持重命名符号链接");
    if (
      (payload.data.kind === "file" && !sourceStat.isFile()) ||
      (payload.data.kind === "folder" && !sourceStat.isDirectory())
    )
      throw new Error("文件类型已变化，请刷新目录后重试");
    const destinationPath = path.posix.join(
      path.posix.dirname(payload.data.path),
      payload.data.name,
    );
    const destination = resolveWorkspaceTarget(workspace, destinationPath);
    if (fs.existsSync(destination)) throw new Error("同名文件或目录已存在");
    fs.renameSync(source, destination);
    const userId = (req as AuthedRequest).userId;
    const publications = db
      .prepare("SELECT id,file_path FROM published_pages WHERE user_id=?")
      .all(userId) as Array<{ id: string; file_path: string }>;
    const renamedPublications = publications.filter(
      (page) =>
        page.file_path === payload.data.path ||
        (payload.data.kind === "folder" &&
          page.file_path.startsWith(`${payload.data.path}/`)),
    );
    const updatePublication = db.prepare(
      "UPDATE published_pages SET file_path=?,updated_at=? WHERE id=?",
    );
    const updatePublications = db.transaction(() => {
      const now = new Date().toISOString();
      for (const page of renamedPublications) {
        const suffix = page.file_path.slice(payload.data.path.length);
        updatePublication.run(`${destinationPath}${suffix}`, now, page.id);
      }
    });
    updatePublications();
    return res.json({
      path: destinationPath,
      name: payload.data.name,
      kind: payload.data.kind,
    });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.delete("/api/workspace/entry", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  try {
    const requestedPath = z.string().min(1).parse(req.query.path);
    const removed = removeWorkspaceEntry(workspace, requestedPath);
    const userId = (req as AuthedRequest).userId;
    const publications = db
      .prepare("SELECT id,file_path FROM published_pages WHERE user_id=?")
      .all(userId) as Array<{ id: string; file_path: string }>;
    const removePublication = db.prepare(
      "DELETE FROM published_pages WHERE id=? AND user_id=?",
    );
    const removePublications = db.transaction(() => {
      for (const page of publications)
        if (
          page.file_path === requestedPath ||
          (removed.kind === "folder" &&
            page.file_path.startsWith(`${requestedPath}/`))
        )
          removePublication.run(page.id, userId);
    });
    removePublications();
    return res.json(removed);
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.post("/api/workspace/paste", requireAuth, (req, res) => {
  const workspace = userWorkspace(req);
  if (!workspace) return res.status(401).json({ error: "用户不存在" });
  const payload = z
    .object({
      source: z.string().min(1),
      directory: z.string(),
      operation: z.enum(["copy", "cut"]),
    })
    .safeParse(req.body);
  if (!payload.success) return res.status(400).json({ error: "粘贴参数无效" });
  try {
    const source = resolveWorkspaceEntry(workspace, payload.data.source);
    const stat = fs.lstatSync(source);
    if (!stat.isFile() || stat.isSymbolicLink())
      throw new Error("文件不可粘贴");
    const directory = resolveWorkspaceDirectory(
      workspace,
      payload.data.directory,
    );
    const originalName = path.basename(source);
    if (
      payload.data.operation === "cut" &&
      path.resolve(path.dirname(source)) === path.resolve(directory)
    )
      return res.json({
        path: payload.data.source,
        source: payload.data.source,
        operation: payload.data.operation,
      });
    const extension = path.extname(originalName);
    const stem = path.basename(originalName, extension);
    let destination = path.join(directory, originalName);
    let suffix = 1;
    while (fs.existsSync(destination))
      destination = path.join(
        directory,
        `${stem}-copy-${suffix++}${extension}`,
      );
    if (payload.data.operation === "cut") fs.renameSync(source, destination);
    else fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    return res.status(201).json({
      path: path.relative(workspace, destination).split(path.sep).join("/"),
      source: payload.data.source,
      operation: payload.data.operation,
    });
  } catch (error) {
    return res.status(400).json({ error: (error as Error).message });
  }
});
app.post("/api/files", requireAuth, (req, res) => {
  upload.array("files", 10)(req, res, (error) => {
    if (error) {
      const message =
        error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE"
          ? "单个文件不能超过 500MB"
          : "文件上传失败";
      return res.status(400).json({ error: message });
    }
    const uid = (req as AuthedRequest).userId;
    const user = db
      .prepare("SELECT username FROM users WHERE id=?")
      .get(uid) as { username: string } | undefined;
    if (!user) return res.status(401).json({ error: "用户不存在" });
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0)
      return res.status(400).json({ error: "请选择文件" });

    const root = projectWorkspaceFor(uid)!;
    const saved = files.map((file) => {
      const original = path.basename(file.originalname).slice(0, 180);
      const workspace = projectWorkspaceFor(uid, requestedProjectId(req));
      if (!workspace) throw new Error("项目不存在");
      return {
        name: original,
        path: path.relative(workspace, file.path).split(path.sep).join("/"),
        previewPath: path.relative(root, file.path).split(path.sep).join("/"),
        size: file.size,
      };
    });
    return res.status(201).json({ files: saved });
  });
});
app.get("/api/sessions", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const user = db.prepare("SELECT username FROM users WHERE id=?").get(uid) as
    { username: string } | undefined;
  if (!user) return res.status(401).json({ error: "用户不存在" });
  const projectId =
    typeof req.query.project_id === "string" ? req.query.project_id : "";
  if (
    projectId &&
    projectId !== "unassigned" &&
    !db
      .prepare("SELECT 1 FROM projects WHERE id=? AND user_id=?")
      .get(projectId, uid)
  )
    return res.status(404).json({ error: "项目不存在" });
  const sessionQuery = `
    SELECT s.id,s.title,s.created_at,s.updated_at,s.favorite,s.backend,s.project_id,u.username,
           COALESCE(s.last_assistant_at,
                    (SELECT MAX(m.created_at) FROM messages m
                     WHERE m.session_id=s.id AND m.role='assistant'),
                    s.created_at) AS recent_at,
           CASE WHEN s.last_assistant_at IS NOT NULL AND
                     (s.last_read_at IS NULL OR s.last_assistant_at>s.last_read_at)
                THEN 1 ELSE 0 END AS unread
    FROM sessions s JOIN users u ON u.id=s.user_id`;
  const sessions =
    user.username === ROOT_USERNAME
      ? db
          .prepare(
            `${sessionQuery}
           WHERE (?='' OR (?='unassigned' AND s.project_id IS NULL) OR s.project_id=?)
           ORDER BY u.username,s.favorite DESC,s.updated_at DESC`,
          )
          .all(projectId, projectId, projectId)
      : db
          .prepare(
            `${sessionQuery}
           WHERE s.user_id=?
             AND (?='' OR (?='unassigned' AND s.project_id IS NULL) OR s.project_id=?)
           ORDER BY s.favorite DESC,s.updated_at DESC`,
          )
          .all(uid, projectId, projectId, projectId);
  return res.json(
    (sessions as Array<Record<string, unknown> & { id: string }>).map(
      (session) => ({
        ...session,
        running: activeClaudeRuns.has(session.id),
      }),
    ),
  );
});
app.post("/api/sessions", requireAuth, (req, res) => {
  const backend = z
    .enum(["claude", "codex"])
    .catch("claude")
    .parse(req.body?.backend);
  const id = crypto.randomUUID(),
    claude = crypto.randomUUID(),
    now = new Date().toISOString();
  const userId = (req as AuthedRequest).userId;
  const projectId = z.string().min(1).max(100).safeParse(req.body?.project_id);
  const project = projectId.success
    ? (db
        .prepare("SELECT id FROM projects WHERE id=? AND user_id=?")
        .get(projectId.data, userId) as { id: string } | undefined)
    : undefined;
  if (projectId.success && !project)
    return res.status(404).json({ error: "项目不存在" });
  db.prepare(
    "INSERT INTO sessions(id,user_id,title,claude_session_id,created_at,updated_at,favorite,backend,project_id) VALUES(?,?,?,?,?,?,0,?,?)",
  ).run(id, userId, "新对话", claude, now, now, backend, project?.id || null);
  db.prepare("UPDATE sessions SET last_read_at=? WHERE id=?").run(now, id);
  res.status(201).json({
    id,
    title: "新对话",
    created_at: now,
    updated_at: now,
    favorite: 0,
    backend,
    project_id: project?.id || null,
  });
});
app.post("/api/sessions/:id/read", requireAuth, (req, res) => {
  const readAt = new Date().toISOString();
  const result = db
    .prepare("UPDATE sessions SET last_read_at=? WHERE id=? AND user_id=?")
    .run(readAt, req.params.id, (req as AuthedRequest).userId);
  if (!result.changes) return res.status(404).json({ error: "会话不存在" });
  return res.json({ id: req.params.id, unread: 0, last_read_at: readAt });
});
app.post("/api/sessions/:id/favorite", requireAuth, (req, res) => {
  const payload = z.object({ favorite: z.boolean() }).safeParse(req.body);
  if (!payload.success) return res.status(400).json({ error: "收藏状态无效" });
  const favorite = payload.data.favorite ? 1 : 0;
  const result = db
    .prepare("UPDATE sessions SET favorite=? WHERE id=? AND user_id=?")
    .run(favorite, req.params.id, (req as AuthedRequest).userId);
  if (!result.changes) return res.status(404).json({ error: "会话不存在" });
  return res.json({ id: req.params.id, favorite });
});
app.patch("/api/sessions/:id", requireAuth, (req, res) => {
  const payload = z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      project_id: z.string().min(1).max(100).nullable().optional(),
    })
    .refine(
      (value) => value.title !== undefined || value.project_id !== undefined,
    )
    .safeParse(req.body);
  if (!payload.success)
    return res.status(400).json({ error: "会话修改参数无效" });
  const userId = (req as AuthedRequest).userId;
  const session = db
    .prepare(
      "SELECT id,title,project_id FROM sessions WHERE id=? AND user_id=?",
    )
    .get(req.params.id, userId) as
    { id: string; title: string; project_id: string | null } | undefined;
  if (!session) return res.status(404).json({ error: "会话不存在" });
  if (
    payload.data.project_id &&
    !db
      .prepare("SELECT 1 FROM projects WHERE id=? AND user_id=?")
      .get(payload.data.project_id, userId)
  )
    return res.status(404).json({ error: "目标项目不存在" });
  const title = payload.data.title ?? session.title;
  const projectId =
    payload.data.project_id === undefined
      ? session.project_id
      : payload.data.project_id;
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE sessions SET title=?,project_id=?,updated_at=? WHERE id=? AND user_id=?",
  ).run(title, projectId, now, session.id, userId);
  return res.json({
    id: session.id,
    title,
    project_id: projectId,
    updated_at: now,
  });
});
app.get("/api/sessions/:id/messages", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const user = db.prepare("SELECT username FROM users WHERE id=?").get(uid) as
    { username: string } | undefined;
  if (!user) return res.status(401).json({ error: "用户不存在" });
  const ok = db
    .prepare("SELECT 1 FROM sessions WHERE id=? AND (user_id=? OR ?=1)")
    .get(req.params.id, uid, user.username === ROOT_USERNAME ? 1 : 0);
  if (!ok) return res.status(404).json({ error: "会话不存在" });
  if (req.query.view === "summary")
    return res.json(sessionSummary(db, String(req.params.id)));
  if (req.query.view === "activity") {
    const cursor = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
    const query = z.object({ turn: cursor, before: cursor.optional() }).safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: "无效的执行记录游标" });
    const page = activityPage(db, String(req.params.id), query.data.turn, query.data.before);
    if (!page) return res.status(404).json({ error: "对话不存在" });
    return res.json(page);
  }
  const afterCursor = z.coerce
    .number()
    .int()
    .nonnegative()
    .catch(0)
    .parse(req.query.after_cursor);
  const includeRecent = req.query.include_recent === "1";
  const messages = includeRecent
    ? db
        .prepare(
          `SELECT m.rowid AS cursor,m.id,m.role,m.content,m.created_at,a.files
             FROM messages m LEFT JOIN message_attachments a ON a.message_id=m.id
             WHERE session_id=? AND (
               m.rowid>? OR m.rowid IN (
                 SELECT rowid FROM messages
                 WHERE session_id=? AND role='activity'
                   AND rowid > COALESCE((SELECT MAX(rowid) FROM messages WHERE session_id=? AND role='user'),0)
                 ORDER BY rowid DESC LIMIT 12
               )
             )
             ORDER BY m.rowid`,
        )
        .all(req.params.id, afterCursor, req.params.id, req.params.id)
    : db
        .prepare(
          `SELECT m.rowid AS cursor,m.id,m.role,m.content,m.created_at,a.files
             FROM messages m LEFT JOIN message_attachments a ON a.message_id=m.id
             WHERE session_id=? AND m.rowid>?
             ORDER BY m.rowid`,
        )
        .all(req.params.id, afterCursor);
  res.json(
    (messages as { files: string | null }[]).map(({ files, ...message }) =>
      files ? { ...message, attachments: JSON.parse(files) } : message,
    ),
  );
});
app.delete("/api/sessions/:id", requireAuth, (req, res) => {
  const sessionId = String(req.params.id);
  if (activeClaudeRuns.has(sessionId))
    return res.status(409).json({ error: "会话仍在运行，请先中止回答" });
  const r = db
    .prepare("DELETE FROM sessions WHERE id=? AND user_id=?")
    .run(req.params.id, (req as AuthedRequest).userId);
  res.status(r.changes ? 204 : 404).end();
});
app.get("/api/sessions/:id/run", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const sessionId = String(req.params.id);
  const session = db
    .prepare(
      "SELECT id,title,pending_question FROM sessions WHERE id=? AND user_id=?",
    )
    .get(req.params.id, uid) as
    { id: string; title: string; pending_question: string | null } | undefined;
  if (!session) return res.status(404).json({ error: "会话不存在" });
  const run = activeClaudeRuns.get(sessionId);
  return res.json({
    running: Boolean(run && run.userId === uid),
    startedAt: run?.userId === uid ? run.startedAt : null,
    title: session.title,
    pendingQuestion: parsePendingQuestion(session.pending_question),
  });
});
function parsePendingQuestion(value: string | null): PendingQuestion | null {
  try {
    const parsed = pendingQuestionSchema.safeParse(JSON.parse(value || "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
app.post("/api/sessions/:id/questions", requireAuth, (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const sessionId = String(req.params.id);
  if (
    !db
      .prepare("SELECT 1 FROM sessions WHERE id=? AND user_id=?")
      .get(sessionId, uid)
  )
    return res.status(404).json({ error: "会话不存在" });
  const run = activeClaudeRuns.get(sessionId);
  if (!run?.onQuestion || run.userId !== uid)
    return res.status(409).json({ error: "会话没有正在运行的提问通道" });
  const question = normalizeQuestions(req.body, crypto.randomUUID());
  if (!question) return res.status(400).json({ error: "提问格式无效" });
  run.onQuestion(question);
  return res.json({ accepted: true, awaitingAnswer: true });
});
app.post("/api/sessions/:id/questions/dismiss", requireAuth, (req, res) => {
  const questionId = z.string().min(1).max(200).safeParse(req.body?.questionId);
  if (!questionId.success)
    return res.status(400).json({ error: "提问标识无效" });
  const row = db
    .prepare("SELECT pending_question FROM sessions WHERE id=? AND user_id=?")
    .get(req.params.id, (req as AuthedRequest).userId) as
    { pending_question: string | null } | undefined;
  if (!row) return res.status(404).json({ error: "会话不存在" });
  if (parsePendingQuestion(row.pending_question)?.toolUseId !== questionId.data)
    return res.status(409).json({ error: "提问已更新，请刷新会话" });
  db.prepare(
    "UPDATE sessions SET pending_question=NULL WHERE id=? AND user_id=?",
  ).run(req.params.id, (req as AuthedRequest).userId);
  return res.status(204).end();
});
app.post("/api/sessions/:id/stop", requireAuth, async (req, res) => {
  const uid = (req as AuthedRequest).userId;
  const sessionId = String(req.params.id);
  const session = db
    .prepare("SELECT id FROM sessions WHERE id=? AND user_id=?")
    .get(req.params.id, uid);
  if (!session) return res.status(404).json({ error: "会话不存在" });
  const run = activeClaudeRuns.get(sessionId);
  if (!run || run.userId !== uid) return res.status(204).end();
  run.interruptedAt ||= new Date().toISOString();
  run.abort.abort();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      run.completion,
      new Promise((resolve) => {
        timeout = setTimeout(resolve, 4000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
  const stopping = activeClaudeRuns.get(sessionId) === run;
  return res.status(stopping ? 202 : 200).json({ stopping });
});
app.post("/api/sessions/:id/messages", requireAuth, async (req, res) => {
  const body = z
    .object({
      content: z.string().max(100000),
      attachments: z
        .array(
          z.object({
            name: z.string().min(1).max(180),
            path: z
              .string()
              // New chat uploads live at the workspace root. Keep accepting
              // the legacy prefix for files uploaded before this change.
              .regex(/^(?:uploads\/)?[a-f0-9-]+-[a-zA-Z0-9._-]+$/),
            size: z.number().nonnegative(),
          }),
        )
        .max(10)
        .default([]),
      mode: z
        .enum([
          "auto",
          "plan",
          "manual",
          "acceptEdits",
          "fullAccess",
          "requestApproval",
          "approveForMe",
        ])
        .default("auto"),
      effort: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
      backend: z.enum(["claude", "codex"]).default("claude"),
      model: z.string().trim().min(1).max(160).optional(),
      questionId: z.string().min(1).max(200).optional(),
    })
    .safeParse(req.body);
  if (!body.success)
    return res.status(400).json({
      error: "消息参数无效，请刷新页面后重试",
      fields: [
        ...new Set(body.error.issues.map((issue) => issue.path.join("."))),
      ],
    });
  if (!body.data.content.trim() && !body.data.attachments.length)
    return res.status(400).json({ error: "消息或附件不能为空" });
  const uid = (req as AuthedRequest).userId;
  const user = db.prepare("SELECT username FROM users WHERE id=?").get(uid) as
    { username: string } | undefined;
  if (!user) return res.status(401).json({ error: "用户不存在" });
  const s = db
    .prepare("SELECT * FROM sessions WHERE id=? AND user_id=?")
    .get(req.params.id, uid) as any;
  if (!s) return res.status(404).json({ error: "会话不存在" });
  const workspace = projectWorkspaceFor(uid, s.project_id || "");
  if (!workspace) return res.status(404).json({ error: "项目不存在" });
  for (const attachment of body.data.attachments) {
    const absolutePath = path.resolve(workspace, attachment.path);
    if (
      !absolutePath.startsWith(`${workspace}${path.sep}`) ||
      !fs.existsSync(absolutePath)
    )
      return res.status(400).json({ error: "附件不存在" });
  }
  if (activeClaudeRuns.has(s.id))
    return res.status(409).json({ error: "该会话仍有任务在后台运行" });
  const pendingQuestion = parsePendingQuestion(s.pending_question);
  if (
    body.data.questionId &&
    pendingQuestion?.toolUseId !== body.data.questionId
  )
    return res.status(409).json({ error: "提问已更新，请重新选择答案" });
  const count = (
    db
      .prepare("SELECT count(*) n FROM messages WHERE session_id=?")
      .get(s.id) as any
  ).n;
  const backend = (count === 0 ? body.data.backend : s.backend || "claude") as
    "claude" | "codex";
  if (
    backend === "claude" &&
    ["fullAccess", "requestApproval", "approveForMe"].includes(body.data.mode)
  )
    return res.status(400).json({ error: "Claude Code 不支持该权限模式" });
  if (count === 0 && s.backend !== backend)
    db.prepare("UPDATE sessions SET backend=? WHERE id=?").run(backend, s.id);
  const now = new Date().toISOString();
  const displayContent = [
    body.data.content.trim(),
    ...body.data.attachments.map((attachment) => `📎 ${attachment.name}`),
  ]
    .filter(Boolean)
    .join("\n");
  let promptContent = body.data.content.trim();
  let restartClaudeSession = false;
  const isContinuation =
    /^(继续|继续回答|继续说|接着|接着说|接着回答|continue)[。.!！]?$/i.test(
      promptContent,
    );
  if (isContinuation) {
    const previousAnswer = db
      .prepare(
        `SELECT content FROM messages
         WHERE session_id=? AND role='assistant' AND content<>'No response requested.'
         ORDER BY created_at DESC LIMIT 1`,
      )
      .get(s.id) as { content: string } | undefined;
    const originalQuestion = db
      .prepare(
        `SELECT content FROM messages
         WHERE session_id=? AND role='user'
         ORDER BY created_at ASC LIMIT 1`,
      )
      .get(s.id) as { content: string } | undefined;
    if (previousAnswer?.content) {
      restartClaudeSession = true;
      promptContent = [
        "用户要求继续一段因连接中断而未完成的回答。请直接从中断处续写，不要回复 No response requested，也不要从头重复已经完成的内容。",
        originalQuestion?.content
          ? `原始问题：\n${originalQuestion.content.slice(0, 10_000)}`
          : "",
        `已经输出的回答：\n${previousAnswer.content.slice(-50_000)}`,
        "请继续：",
      ]
        .filter(Boolean)
        .join("\n\n");
    }
  }
  const prompt = body.data.attachments.length
    ? `${promptContent}\n\n附件位于当前工作区，请按需使用 Read 或 Bash 读取：\n${body.data.attachments.map((attachment) => `- ${attachment.path}`).join("\n")}`
    : promptContent;
  let claudeSessionId = s.claude_session_id as string;
  if (restartClaudeSession) {
    claudeSessionId = crypto.randomUUID();
    db.prepare("UPDATE sessions SET claude_session_id=? WHERE id=?").run(
      claudeSessionId,
      s.id,
    );
  }
  const userMessageId = crypto.randomUUID();
  db.transaction(() => {
    db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
      userMessageId,
      s.id,
      "user",
      displayContent,
      now,
    );
    if (body.data.attachments.length) {
      // Keep previews relative to the owner's root even if the chat moves.
      const root = projectWorkspaceFor(uid)!;
      const files = body.data.attachments.map((file) => ({
        ...file,
        previewPath: path
          .relative(root, path.resolve(workspace, file.path))
          .split(path.sep)
          .join("/"),
      }));
      db.prepare(
        "INSERT INTO message_attachments(message_id,files) VALUES(?,?)",
      ).run(userMessageId, JSON.stringify(files));
    }
  })();
  db.prepare("UPDATE sessions SET pending_question=NULL WHERE id=?").run(s.id);
  const scheduledSession = db
    .prepare("SELECT 1 FROM scheduled_task_runs WHERE session_id=? LIMIT 1")
    .get(s.id);
  if (count === 0 && !scheduledSession)
    db.prepare("UPDATE sessions SET title=?,updated_at=? WHERE id=?").run(
      displayContent.slice(0, 36),
      now,
      s.id,
    );
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.flushHeaders();
  const abort = new AbortController();
  let completeRun!: () => void;
  const completion = new Promise<void>((resolve) => {
    completeRun = resolve;
  });
  const activeRun: ActiveClaudeRun = {
    id: crypto.randomUUID(),
    abort,
    userId: uid,
    startedAt: new Date().toISOString(),
    completion,
  };
  const persistInterruption = (assistantMessageId?: string) => {
    if (!activeRun.interruptedAt) return;
    const message = recordUserInterruption(db, {
      sessionId: s.id,
      runId: activeRun.id,
      interruptedAt: activeRun.interruptedAt,
      assistantMessageId,
    });
    const completedAt = new Date().toISOString();
    db.prepare(
      "UPDATE sessions SET updated_at=?,last_assistant_at=? WHERE id=?",
    ).run(completedAt, completedAt, s.id);
    if (!res.destroyed && !res.writableEnded)
      res.write(JSON.stringify({ type: "interrupted", message }) + "\n");
  };
  activeClaudeRuns.set(s.id, activeRun);
  const cwd = workspace;
  fs.mkdirSync(cwd, { recursive: true });
  if (backend === "codex") {
    if (!(await codexAvailable())) {
      activeClaudeRuns.delete(s.id);
      persistInterruption();
      completeRun();
      return res.end(
        `${JSON.stringify(activeRun.interruptedAt ? { type: "done" } : { type: "error", error: "服务器尚未安装或配置 Codex CLI" })}\n`,
      );
    }
    const startedAt = Date.now();
    const previousMetricsRow = db
      .prepare(
        "SELECT content FROM messages WHERE session_id=? AND role='metrics' ORDER BY created_at DESC LIMIT 1",
      )
      .get(s.id) as { content: string } | undefined;
    let previousCodexMetrics: Record<string, unknown> | null = null;
    try {
      previousCodexMetrics = previousMetricsRow
        ? JSON.parse(previousMetricsRow.content)
        : null;
    } catch {}
    const child = runCodex({
      prompt,
      cwd,
      writableRoot: projectWorkspaceFor(uid) || cwd,
      threadId: restartClaudeSession
        ? undefined
        : s.codex_thread_id || undefined,
      permissionMode: body.data.mode,
      model: body.data.model,
      effort: body.data.effort,
      signal: abort.signal,
      uiContext: {
        sessionId: s.id,
        authToken: await tokenFor(uid),
        apiBaseUrl: `http://127.0.0.1:${process.env.PORT || 3001}`,
      },
    });
    const answerTracker = createCodexAnswerTracker();
    let stderr = "";
    let buffer = "";
    let responseMetrics: ReturnType<typeof metricsFromCodexEvent> = null;
    const toolActivities = new Map<
      string,
      {
        messageId: string;
        activity: ReturnType<typeof activitiesFromCodexEvent>[number];
      }
    >();
    const sendEvent = (event: object) => {
      if (!res.destroyed && !res.writableEnded)
        res.write(`${JSON.stringify(event)}\n`);
    };
    activeRun.onQuestion = (question) => {
      if (activeRun.waitingForInput) return;
      activeRun.waitingForInput = true;
      db.prepare("UPDATE sessions SET pending_question=? WHERE id=?").run(
        JSON.stringify(question),
        s.id,
      );
      sendEvent({ type: "question", question });
      // A received/accepted ask is not consent. Pause the CLI so dependent
      // edits cannot proceed while the user is choosing an answer.
      abort.abort();
    };
    const editDetails = createCodexEditDetails(cwd);
    const questionWatcher = watchCodexQuestions({
      startedAt,
      onQuestion: activeRun.onQuestion,
      onPatch: editDetails.addPatch,
    });
    if (!restartClaudeSession && s.codex_thread_id)
      questionWatcher.setThreadId(s.codex_thread_id);
    sendEvent({ type: "model", model: body.data.model || currentCodexModel() });
    const processCodexLine = (line: string) => {
      if (!line.trim()) return;
      try {
        const event = JSON.parse(line);
        const threadId = codexThreadIdFromEvent(event);
        if (threadId) {
          questionWatcher.setThreadId(threadId);
          db.prepare("UPDATE sessions SET codex_thread_id=? WHERE id=?").run(
            threadId,
            s.id,
          );
        }
        const question = questionsFromCodexEvent(event);
        if (question) activeRun.onQuestion?.(question);
        const cumulativeMetrics = metricsFromCodexEvent(
          event,
          Date.now() - startedAt,
        );
        if (cumulativeMetrics)
          responseMetrics = metricsForCodexTurn(
            cumulativeMetrics,
            previousCodexMetrics,
          );
        const text = textFromCodexEvent(event);
        const activities = activitiesFromCodexEvent(event);
        {
          const pending = answerTracker.beforeEvent(event);
          if (pending) {
            sendEvent({ type: "replace_answer", text: pending.answer });
            const narration = {
              kind: "narration" as const,
              label: "Progress",
              detail: pending.narration,
              toolUseId: `narration-${crypto.randomUUID()}`,
            };
            db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
              crypto.randomUUID(),
              s.id,
              "activity",
              JSON.stringify(narration),
              new Date().toISOString(),
            );
            sendEvent({ type: "activity", activity: narration });
          }
        }
        if (text) {
          answerTracker.append(text);
          sendEvent({ type: "delta", text });
        }
        for (const activity of activities) {
          const previous = activity.toolUseId
            ? toolActivities.get(activity.toolUseId)
            : undefined;
          if (activity.kind === "tool" && previous) {
            const merged = {
              ...previous.activity,
              ...activity,
              output: activity.output ?? previous.activity.output,
              detail: activity.detail || previous.activity.detail,
            };
            db.prepare("UPDATE messages SET content=? WHERE id=?").run(
              JSON.stringify(merged),
              previous.messageId,
            );
            previous.activity = merged;
            sendEvent({ type: "activity", activity: merged });
            continue;
          }
          if (activity.kind === "tool_result" && previous) {
            const merged = {
              ...previous.activity,
              output: activity.detail || "",
              isError: activity.isError,
            };
            db.prepare("UPDATE messages SET content=? WHERE id=?").run(
              JSON.stringify(merged),
              previous.messageId,
            );
            previous.activity = merged;
            sendEvent({ type: "activity", activity: merged });
            continue;
          }
          const messageId = crypto.randomUUID();
          db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
            messageId,
            s.id,
            "activity",
            JSON.stringify(activity),
            new Date().toISOString(),
          );
          if (activity.kind === "tool" && activity.toolUseId)
            toolActivities.set(activity.toolUseId, { messageId, activity });
          sendEvent({ type: "activity", activity });
          editDetails.addActivity(
            activity,
            (detail) => {
              activity.detail = detail;
              db.prepare("UPDATE messages SET content=? WHERE id=?").run(
                JSON.stringify(activity),
                messageId,
              );
              sendEvent({ type: "activity", activity });
            },
            Date.now(),
          );
        }
        if (event.type === "turn.failed")
          stderr = String(
            (event.error as { message?: string } | undefined)?.message ||
              "Codex 执行失败",
          );
        if (event.type === "turn.completed") answerTracker.completeTurn();
      } catch {}
    };
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) processCodexLine(line);
    });
    child.stdout.on("end", () => processCodexLine(buffer));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", async (code) => {
      await questionWatcher.close();
      if (activeClaudeRuns.get(s.id) === activeRun)
        activeClaudeRuns.delete(s.id);
      const answer = answerTracker.answer();
      let savedAssistantMessageId: string | undefined;
      if (answer) {
        const completedAt = new Date().toISOString();
        const assistantMessageId = crypto.randomUUID();
        savedAssistantMessageId = assistantMessageId;
        db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
          assistantMessageId,
          s.id,
          "assistant",
          answer,
          completedAt,
        );
        if (responseMetrics) {
          db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
            crypto.randomUUID(),
            s.id,
            "metrics",
            JSON.stringify({
              messageId: assistantMessageId,
              ...responseMetrics,
            }),
            new Date(Date.now() + 1).toISOString(),
          );
          sendEvent({ type: "metrics", metrics: responseMetrics });
        }
        db.prepare(
          "UPDATE sessions SET updated_at=?,last_assistant_at=? WHERE id=?",
        ).run(completedAt, completedAt, s.id);
      }
      persistInterruption(savedAssistantMessageId);
      sendEvent(
        code === 0 || activeRun.waitingForInput || activeRun.interruptedAt
          ? { type: "done" }
          : { type: "error", error: stderr || `Codex 退出码 ${code}` },
      );
      if (!res.destroyed && !res.writableEnded) res.end();
      completeRun();
    });
    return;
  }
  const claudeAuthToken = await tokenFor(uid);
  const child = runClaude({
    prompt,
    cwd,
    sessionId: claudeSessionId,
    resume: count > 0 && !restartClaudeSession,
    permissionMode: body.data.mode as
      "auto" | "plan" | "manual" | "acceptEdits",
    model: body.data.model,
    effort: body.data.effort,
    authToken: claudeAuthToken,
    apiBaseUrl: `http://127.0.0.1:${process.env.PORT || 3001}`,
    signal: abort.signal,
    tools: restartClaudeSession ? "" : undefined,
  });
  let answer = "",
    stderr = "";
  let committedAnswer = "";
  let messageStartAnswer = "";
  let buffer = "";
  let questionAsked = false;
  let responseMetrics: ReturnType<typeof responseMetricsFromEvent> = null;
  const toolActivities = new Map<
    string,
    {
      messageId: string;
      activity: ReturnType<typeof activitiesFromEvent>[number];
    }
  >();
  const streamingThinking = new Map<
    string,
    {
      messageId: string;
      activity: ReturnType<typeof activitiesFromEvent>[number];
    }
  >();
  const sendEvent = (event: object) => {
    if (!res.destroyed && !res.writableEnded)
      res.write(JSON.stringify(event) + "\n");
  };
  activeRun.onQuestion = (question) => {
    if (activeRun.waitingForInput) return;
    activeRun.waitingForInput = true;
    questionAsked = true;
    db.prepare("UPDATE sessions SET pending_question=? WHERE id=?").run(
      JSON.stringify(question),
      s.id,
    );
    sendEvent({ type: "question", question });
    // A question pauses this turn even when the CLI keeps waiting or tries
    // to continue. The submitted answer resumes the same CLI session.
    abort.abort();
  };
  const processClaudeLine = (line: string) => {
    if (!line.trim()) return;
    try {
      const event = JSON.parse(line);
      if (event.type === "system" && event.model)
        sendEvent({ type: "model", model: String(event.model) });
      responseMetrics = responseMetricsFromEvent(event) || responseMetrics;
      const messageBoundary = messageBoundaryFromEvent(event);
      if (messageBoundary?.type === "start")
        messageStartAnswer = committedAnswer;
      const question = questionsFromEvent(event);
      if (question) {
        activeRun.onQuestion?.(question);
      }
      const text = textFromEvent(event);
      if (text && !questionAsked) {
        answer += text;
        sendEvent({ type: "delta", text });
      }
      const thinkingDelta = thinkingDeltaFromEvent(event);
      if (thinkingDelta?.text) {
        const key = thinkingDelta.parentToolUseId;
        const previous = streamingThinking.get(key);
        const activity = previous
          ? {
              ...previous.activity,
              detail: `${previous.activity.detail || ""}${thinkingDelta.text}`,
            }
          : {
              kind: "thinking" as const,
              label: key === "root" ? "Thinking" : "Agent Thinking",
              detail: thinkingDelta.text,
              toolUseId: `thinking-${crypto.randomUUID()}`,
            };
        if (previous) {
          previous.activity = activity;
          db.prepare("UPDATE messages SET content=? WHERE id=?").run(
            JSON.stringify(activity),
            previous.messageId,
          );
        } else {
          const messageId = crypto.randomUUID();
          db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
            messageId,
            s.id,
            "activity",
            JSON.stringify(activity),
            new Date().toISOString(),
          );
          streamingThinking.set(key, { messageId, activity });
        }
        sendEvent({ type: "activity", activity });
      }
      if (messageBoundary?.type === "stop") {
        if (messageBoundary.reason === "tool_use") {
          const narration = answer.slice(messageStartAnswer.length);
          answer = messageStartAnswer;
          sendEvent({ type: "replace_answer", text: answer });
          if (narration.trim()) {
            const activity = {
              kind: "narration" as const,
              label: "Progress",
              detail: narration,
              toolUseId: `narration-${crypto.randomUUID()}`,
            };
            db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
              crypto.randomUUID(),
              s.id,
              "activity",
              JSON.stringify(activity),
              new Date().toISOString(),
            );
            sendEvent({ type: "activity", activity });
          }
        } else if (messageBoundary.reason === "end_turn") {
          committedAnswer = answer;
        }
      }
      for (const activity of activitiesFromEvent(event, cwd)) {
        const t = new Date().toISOString();
        if (activity.kind === "thinking") {
          const key = String(event.parent_tool_use_id || "root");
          const pending = streamingThinking.get(key);
          if (pending) {
            const finalized = {
              ...pending.activity,
              label: activity.label,
              detail: activity.detail || pending.activity.detail,
            };
            db.prepare("UPDATE messages SET content=? WHERE id=?").run(
              JSON.stringify(finalized),
              pending.messageId,
            );
            sendEvent({ type: "activity", activity: finalized });
            streamingThinking.delete(key);
            continue;
          }
        }
        const previous = activity.toolUseId
          ? toolActivities.get(activity.toolUseId)
          : undefined;
        if (activity.kind === "tool" && previous) {
          const merged = {
            ...previous.activity,
            ...activity,
            output: activity.output ?? previous.activity.output,
          };
          db.prepare("UPDATE messages SET content=? WHERE id=?").run(
            JSON.stringify(merged),
            previous.messageId,
          );
          previous.activity = merged;
          sendEvent({ type: "activity", activity: merged });
          continue;
        }
        if (activity.kind === "tool_result" && previous) {
          const merged = {
            ...previous.activity,
            output: activity.detail || "",
            isError: activity.isError,
          };
          db.prepare("UPDATE messages SET content=? WHERE id=?").run(
            JSON.stringify(merged),
            previous.messageId,
          );
          previous.activity = merged;
          sendEvent({ type: "activity", activity: merged });
          continue;
        }
        const messageId = crypto.randomUUID();
        db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
          messageId,
          s.id,
          "activity",
          JSON.stringify(activity),
          t,
        );
        if (activity.kind === "tool" && activity.toolUseId)
          toolActivities.set(activity.toolUseId, { messageId, activity });
        sendEvent({ type: "activity", activity });
      }
      if (
        event.type === "result" &&
        !answer &&
        !questionAsked &&
        event.result
      ) {
        answer = String(event.result);
        sendEvent({ type: "delta", text: answer });
      }
    } catch {}
  };
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) processClaudeLine(line);
  });
  child.stdout.on("end", () => {
    processClaudeLine(buffer);
    buffer = "";
  });
  child.stderr.on("data", (c) => (stderr += c));
  child.on("close", (code) => {
    if (activeClaudeRuns.get(s.id) === activeRun) activeClaudeRuns.delete(s.id);
    let savedAssistantMessageId: string | undefined;
    if (answer) {
      const t = new Date().toISOString();
      const assistantMessageId = crypto.randomUUID();
      savedAssistantMessageId = assistantMessageId;
      db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
        assistantMessageId,
        s.id,
        "assistant",
        answer,
        t,
      );
      if (responseMetrics) {
        db.prepare("INSERT INTO messages VALUES(?,?,?,?,?)").run(
          crypto.randomUUID(),
          s.id,
          "metrics",
          JSON.stringify({ messageId: assistantMessageId, ...responseMetrics }),
          new Date(Date.now() + 1).toISOString(),
        );
        sendEvent({ type: "metrics", metrics: responseMetrics });
      }
      db.prepare(
        "UPDATE sessions SET updated_at=?,last_assistant_at=? WHERE id=?",
      ).run(t, t, s.id);
    }
    persistInterruption(savedAssistantMessageId);
    sendEvent(
      code === 0 || activeRun.interruptedAt || activeRun.waitingForInput
        ? { type: "done" }
        : { type: "error", error: stderr || `Claude 退出码 ${code}` },
    );
    if (!res.destroyed && !res.writableEnded) res.end();
    completeRun();
  });
});
if (process.env.NODE_ENV === "production") {
  app.use(
    express.static("dist", {
      setHeaders(res, filePath) {
        const relative = path.relative(path.resolve("dist"), filePath);
        if (relative === "index.html")
          res.setHeader("Cache-Control", "no-store, must-revalidate");
        else if (/^assets[/\\].+-[a-zA-Z0-9_-]{8,}\.[^.]+$/.test(relative))
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        else if (relative.startsWith(`mathjax${path.sep}`))
          res.setHeader("Cache-Control", "public, max-age=2592000");
      },
    }),
  );
  app.get(/.*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    return res.sendFile(path.resolve("dist/index.html"));
  });
}
const serverPort = Number(process.env.PORT || 3001);
const serverHost = process.env.HOST || "127.0.0.1";
app.listen(serverPort, serverHost, () => {
  if (process.env.DISABLE_TASK_SCHEDULER !== "1")
    startTaskScheduler(serverPort);
  console.log(`${appName}: http://${serverHost}:${serverPort}`);
});
