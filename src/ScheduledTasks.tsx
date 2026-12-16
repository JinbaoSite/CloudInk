import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, CircleX, Clock3, Menu, Plus, X } from "lucide-react";

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, "");

type ModelOption = { value: string; description: string };
type BackendId = "claude" | "codex";
type BackendOption = {
  value: BackendId;
  label: string;
  available: boolean;
  model: string;
  models: ModelOption[];
};
type ScheduledTask = {
  project_id: string | null;
  session_mode: "new" | "fixed";
  fixed_session_id: string | null;
  id: string;
  name: string;
  prompt: string;
  cron_expression: string;
  timezone: string;
  backend: BackendId;
  model: string | null;
  permission_mode: "auto" | "plan" | "manual" | "acceptEdits";
  overlap_policy: "skip" | "queue";
  enabled: 0 | 1;
  next_run_at: string | null;
  last_run_at: string | null;
  last_status: RunStatus | null;
  last_finished_at: string | null;
  run_count: number;
};
type RunStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "interrupted"
  | "canceled"
  | "skipped";
type ScheduledRun = {
  id: string;
  session_id: string | null;
  scheduled_for: string;
  status: RunStatus;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  error: string | null;
  title: string | null;
};
type ScheduleKind = "minutes" | "hours" | "daily" | "weekly" | "custom";
type TaskDraft = {
  projectId: string;
  sessionMode: "new" | "fixed";
  fixedSessionId: string;
  name: string;
  prompt: string;
  scheduleKind: ScheduleKind;
  interval: number;
  time: string;
  weekday: number;
  cronExpression: string;
  timezone: string;
  backend: BackendId;
  model: string;
  mode: ScheduledTask["permission_mode"];
  overlapPolicy: ScheduledTask["overlap_policy"];
  enabled: boolean;
};

const emptyDraft = (backend: BackendId, model: string): TaskDraft => ({
  projectId: "",
  sessionMode: "new",
  fixedSessionId: "",
  name: "",
  prompt: "",
  scheduleKind: "daily",
  interval: 30,
  time: "09:00",
  weekday: 1,
  cronExpression: "0 9 * * *",
  timezone: "Asia/Shanghai",
  backend,
  model,
  mode: "auto",
  overlapPolicy: "skip",
  enabled: true,
});

async function taskApi(path: string, init?: RequestInit) {
  const response = await fetch(`${BASE_PATH}/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || `请求失败（${response.status}）`);
  }
  if (response.status === 204) return null;
  return response.json();
}

function cronFromDraft(draft: TaskDraft) {
  const [hour, minute] = draft.time.split(":").map(Number);
  if (draft.scheduleKind === "minutes")
    return `*/${Math.max(1, draft.interval)} * * * *`;
  if (draft.scheduleKind === "hours")
    return `0 */${Math.max(1, draft.interval)} * * *`;
  if (draft.scheduleKind === "daily") return `${minute} ${hour} * * *`;
  if (draft.scheduleKind === "weekly")
    return `${minute} ${hour} * * ${draft.weekday}`;
  return draft.cronExpression.trim();
}

function formatDate(value: string | null, timezone = "Asia/Shanghai") {
  if (!value) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  })
    .format(new Date(value))
    .replaceAll("/", "-");
}

function formatDuration(milliseconds: number | null) {
  if (milliseconds == null) return "—";
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

function formatTokens(run: ScheduledRun) {
  const tokens = (run.input_tokens || 0) + (run.output_tokens || 0);
  if (!tokens) return "—";
  return tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : String(tokens);
}

const statusCopy: Record<RunStatus, string> = {
  queued: "等待执行",
  running: "正在执行",
  succeeded: "执行成功",
  failed: "执行失败",
  interrupted: "执行中断",
  canceled: "已取消",
  skipped: "已跳过",
};

function scheduleCopy(task: ScheduledTask) {
  const cron = task.cron_expression;
  const minuteMatch = cron.match(/^\*\/(\d+) \* \* \* \*$/);
  if (minuteMatch) return `每 ${minuteMatch[1]} 分钟`;
  const hourMatch = cron.match(/^0 \*\/(\d+) \* \* \*$/);
  if (hourMatch) return `每 ${hourMatch[1]} 小时`;
  const dailyMatch = cron.match(/^(\d+) (\d+) \* \* \*$/);
  if (dailyMatch)
    return `每天 ${dailyMatch[2].padStart(2, "0")}:${dailyMatch[1].padStart(2, "0")}`;
  const weeklyMatch = cron.match(/^(\d+) (\d+) \* \* ([0-6])$/);
  if (weeklyMatch) {
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return `${weekdays[Number(weeklyMatch[3])]} ${weeklyMatch[2].padStart(2, "0")}:${weeklyMatch[1].padStart(2, "0")}`;
  }
  return cron;
}

export default function ScheduledTasks({
  backendOptions,
  currentBackend,
  currentModel,
  sidebarContainer,
  onOpenRun,
  onOpenSidebar,
  onCloseSidebar,
}: {
  backendOptions: BackendOption[];
  currentBackend: BackendId;
  currentModel: string;
  sidebarContainer: HTMLElement | null;
  onOpenRun: (sessionId: string, title: string) => void;
  onOpenSidebar: () => void;
  onCloseSidebar: () => void;
}) {
  const [tasks, setTasks] = useState<ScheduledTask[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [sessions, setSessions] = useState<
    Array<{
      id: string;
      title: string;
      backend: BackendId;
      project_id: string | null;
    }>
  >([]);
  useEffect(() => {
    if (!formOpen) return;
    let canceled = false;
    void taskApi("/projects")
      .then((result) => {
        if (!canceled) setProjects(result.projects);
      })
      .catch((error) => setNotice((error as Error).message));
    void taskApi("/scheduled-task-sessions")
      .then((result) => {
        if (!Array.isArray(result)) throw new Error("会话列表加载失败");
        if (!canceled) setSessions(result);
      })
      .catch((error) => {
        if (!canceled) setNotice((error as Error).message);
      });
    return () => {
      canceled = true;
    };
  }, [formOpen]);
  const [selectedId, setSelectedId] = useState("");
  const [runs, setRuns] = useState<ScheduledRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState(() =>
    emptyDraft(currentBackend, currentModel),
  );
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledTask | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const selectedTask = tasks.find((task) => task.id === selectedId) || null;

  const listRevision = useRef(0);
  const runRevision = useRef(0);
  const loadTasks = async (preferredId?: string) => {
    const revision = ++listRevision.current;
    const result = (await taskApi("/scheduled-tasks")) as ScheduledTask[];
    if (revision !== listRevision.current) return;
    setTasks(result);
    setSelectedId((current) => {
      const target = preferredId ?? current;
      return result.some((task) => task.id === target)
        ? target
        : result[0]?.id || "";
    });
    setLoading(false);
  };
  const loadRuns = async (taskId: string) => {
    const revision = ++runRevision.current;
    const items = (await taskApi(
      `/scheduled-tasks/${taskId}/runs`,
    )) as ScheduledRun[];
    if (revision === runRevision.current) setRuns(items);
  };

  useEffect(() => {
    void loadTasks().catch((error) => {
      setNotice((error as Error).message);
      setLoading(false);
    });
  }, []);
  useEffect(() => {
    runRevision.current++;
    setRuns([]);
    if (!selectedId) return;
    void loadRuns(selectedId).catch((error) =>
      setNotice((error as Error).message),
    );
  }, [selectedId]);
  const hasLiveRun = useMemo(
    () =>
      runs.some((run) => run.status === "queued" || run.status === "running"),
    [runs],
  );
  useEffect(() => {
    if (!selectedId || !hasLiveRun) return;
    const timer = window.setInterval(() => {
      void Promise.all([loadRuns(selectedId), loadTasks()]);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [selectedId, hasLiveRun]);

  const openCreate = () => {
    setEditingId("");
    setDraft(emptyDraft(currentBackend, currentModel));
    setNotice("");
    setFormOpen(true);
  };
  const openEdit = (task: ScheduledTask) => {
    setEditingId(task.id);
    setDraft({
      projectId: task.project_id || "",
      sessionMode: task.session_mode || "new",
      fixedSessionId: task.fixed_session_id || "",
      name: task.name,
      prompt: task.prompt,
      scheduleKind: "custom",
      interval: 30,
      time: "09:00",
      weekday: 1,
      cronExpression: task.cron_expression,
      timezone: task.timezone,
      backend: task.backend || "claude",
      model:
        task.model ||
        backendOptions.find((option) => option.value === task.backend)?.model ||
        currentModel,
      mode: task.permission_mode,
      overlapPolicy: task.overlap_policy,
      enabled: Boolean(task.enabled),
    });
    setNotice("");
    setFormOpen(true);
  };
  const saveTask = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const body = {
        projectId: draft.projectId || null,
        sessionMode: draft.sessionMode,
        fixedSessionId:
          draft.sessionMode === "fixed" ? draft.fixedSessionId || null : null,
        name: draft.name,
        prompt: draft.prompt,
        cronExpression: cronFromDraft(draft),
        timezone: draft.timezone,
        backend: draft.backend,
        model: draft.model || null,
        mode: draft.mode,
        overlapPolicy: draft.overlapPolicy,
        enabled: draft.enabled,
      };
      const saved = await taskApi(
        editingId ? `/scheduled-tasks/${editingId}` : "/scheduled-tasks",
        {
          method: editingId ? "PUT" : "POST",
          body: JSON.stringify(body),
        },
      );
      setFormOpen(false);
      onCloseSidebar();
      setSelectedId(saved.id);
      await loadTasks(saved.id);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const updateTask = async (
    task: ScheduledTask,
    overrides: Partial<{ enabled: boolean }>,
  ) => {
    await taskApi(`/scheduled-tasks/${task.id}`, {
      method: "PUT",
      body: JSON.stringify({
        projectId: task.project_id,
        sessionMode: task.session_mode,
        fixedSessionId: task.fixed_session_id,
        name: task.name,
        prompt: task.prompt,
        cronExpression: task.cron_expression,
        timezone: task.timezone,
        backend: task.backend,
        model: task.model,
        mode: task.permission_mode,
        overlapPolicy: task.overlap_policy,
        enabled: overrides.enabled ?? Boolean(task.enabled),
      }),
    });
    await loadTasks();
  };

  const sidebar = (
    <div className="schedule-task-list" aria-label="定时任务列表">
      <div className="schedule-sidebar-heading">
        <div>
          <b>定时任务</b>
          <small>{tasks.length} 个任务</small>
        </div>
        <button type="button" onClick={openCreate}>
          <Plus aria-hidden="true" />
          新建
        </button>
      </div>
      <div className="schedule-sidebar-list">
        {loading ? (
          <div className="schedule-empty">正在读取任务…</div>
        ) : tasks.length ? (
          tasks.map((task) => (
            <button
              type="button"
              key={task.id}
              className={task.id === selectedId ? "active" : ""}
              onClick={() => {
                setSelectedId(task.id);
                onCloseSidebar();
              }}
            >
              <span
                className={`schedule-state${task.enabled ? " enabled" : ""}`}
              />
              <span className="schedule-task-copy">
                <b>{task.name}</b>
                <small>{scheduleCopy(task)}</small>
              </span>
              {task.last_status && (
                <span className={`run-status ${task.last_status}`}>
                  {statusCopy[task.last_status]}
                </span>
              )}
            </button>
          ))
        ) : (
          <div className="schedule-empty">
            <span className="schedule-empty-clock" aria-hidden="true">
              <Clock3 />
            </span>
            <b>还没有定时任务</b>
            <span>创建后，CloudInk 会按周期在后台执行。</span>
            <button type="button" onClick={openCreate}>
              创建第一个任务
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section className="schedule-page">
      {sidebarContainer && createPortal(sidebar, sidebarContainer)}
      <header className="schedule-page-header">
        <button
          type="button"
          className="mobile-header-button menu-button"
          aria-label="打开侧边栏"
          onClick={onOpenSidebar}
        >
          <Menu aria-hidden="true" />
        </button>
        <div>
          <h1>定时任务</h1>
          <p>按计划让 CloudInk 在后台执行工作</p>
        </div>
      </header>
      <div className="schedule-page-body">
        <main className="schedule-detail">
          {selectedTask ? (
            <>
              <div className="schedule-detail-heading">
                <div>
                  <div className="schedule-title-row">
                    <h2>{selectedTask.name}</h2>
                    <span
                      className={selectedTask.enabled ? "enabled" : "paused"}
                    >
                      {selectedTask.enabled ? "已启用" : "已暂停"}
                    </span>
                  </div>
                  <p>
                    {scheduleCopy(selectedTask)} · {selectedTask.timezone}
                  </p>
                </div>
                <div className="schedule-heading-actions">
                  <button type="button" onClick={() => openEdit(selectedTask)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateTask(selectedTask, {
                        enabled: !selectedTask.enabled,
                      }).catch((error) => setNotice((error as Error).message))
                    }
                  >
                    {selectedTask.enabled ? "暂停" : "启用"}
                  </button>
                  <button
                    type="button"
                    className="schedule-run-now"
                    onClick={() => {
                      setNotice("");
                      void taskApi(`/scheduled-tasks/${selectedTask.id}/run`, {
                        method: "POST",
                      })
                        .then(() =>
                          Promise.all([loadRuns(selectedTask.id), loadTasks()]),
                        )
                        .catch((error) => setNotice((error as Error).message));
                    }}
                  >
                    立即执行
                  </button>
                </div>
              </div>
              <div className="schedule-summary-grid">
                <div>
                  <span>项目 / 会话</span>
                  <b>
                    {selectedTask.project_id ? "项目工作区" : "用户根工作区"} ·{" "}
                    {selectedTask.session_mode === "fixed"
                      ? "固定会话"
                      : "每次新建会话"}
                  </b>
                </div>
                <div>
                  <span>下次执行</span>
                  <b>
                    {formatDate(
                      selectedTask.next_run_at,
                      selectedTask.timezone,
                    )}
                  </b>
                </div>
                <div>
                  <span>模型</span>
                  <b>
                    {backendOptions.find(
                      (option) => option.value === selectedTask.backend,
                    )?.label || selectedTask.backend}
                    {" · "}
                    {selectedTask.model || "CLI 默认"}
                  </b>
                </div>
                <div>
                  <span>执行模式</span>
                  <b>{selectedTask.permission_mode}</b>
                </div>
                <div>
                  <span>累计执行</span>
                  <b>{selectedTask.run_count} 次</b>
                </div>
              </div>
              <section className="schedule-prompt-card">
                <div>
                  <b>执行内容</b>
                  <span>每次运行都会作为用户消息发送</span>
                </div>
                <p>{selectedTask.prompt}</p>
              </section>
              <div className="schedule-history-heading">
                <div>
                  <h3>执行历史</h3>
                  <span>点击记录查看完整聊天内容</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void Promise.all([loadRuns(selectedTask.id), loadTasks()])
                  }
                >
                  刷新
                </button>
              </div>
              <div className="schedule-run-list">
                {runs.length ? (
                  runs.map((run) => (
                    <button
                      type="button"
                      key={run.id}
                      disabled={!run.session_id}
                      onClick={() =>
                        run.session_id &&
                        onOpenRun(run.session_id, `定时 · ${selectedTask.name}`)
                      }
                    >
                      <span className={`run-status-dot ${run.status}`} />
                      <span className="schedule-run-main">
                        <b>
                          {formatDate(run.scheduled_for, selectedTask.timezone)}
                        </b>
                        <small>
                          {run.error ||
                            (run.status === "running"
                              ? "CloudInk 正在后台执行…"
                              : statusCopy[run.status])}
                        </small>
                      </span>
                      <span className={`run-status ${run.status}`}>
                        {statusCopy[run.status]}
                      </span>
                      <span className="schedule-run-stat">
                        <small>耗时</small>
                        <b>{formatDuration(run.duration_ms)}</b>
                      </span>
                      <span className="schedule-run-stat">
                        <small>Tokens</small>
                        <b>{formatTokens(run)}</b>
                      </span>
                      {run.session_id && (
                        <span className="schedule-run-arrow">
                          <ChevronRight aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  <div className="schedule-empty compact">还没有执行记录</div>
                )}
              </div>
              <button
                type="button"
                className="schedule-delete"
                onClick={() => setDeleteTarget(selectedTask)}
              >
                删除任务及执行记录
              </button>
            </>
          ) : !loading ? (
            <div className="schedule-detail-empty">
              <span>
                <Clock3 aria-hidden="true" />
              </span>
              <b>选择或创建一个定时任务</b>
              <p>任务的执行内容会保存在聊天对话中。</p>
            </div>
          ) : null}
        </main>
      </div>
      {formOpen && (
        <div
          className="schedule-modal-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setFormOpen(false)
          }
        >
          <form className="schedule-form" onSubmit={saveTask}>
            <header>
              <div>
                <h2>{editingId ? "编辑定时任务" : "新建定时任务"}</h2>
                <p>配置 CloudInk 自动执行的内容和周期</p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setFormOpen(false)}
              >
                <X aria-hidden="true" />
              </button>
            </header>
            <label>
              <span>任务名称</span>
              <input
                required
                maxLength={80}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
                placeholder="例如：每日推荐数据报告"
              />
            </label>
            <label>
              <span>执行内容</span>
              <textarea
                required
                rows={7}
                value={draft.prompt}
                onChange={(event) =>
                  setDraft({ ...draft, prompt: event.target.value })
                }
                placeholder="描述希望 CloudInk 周期性完成的工作…"
              />
            </label>
            <div className="schedule-form-row">
              <label>
                <span>项目</span>
                <select
                  value={draft.projectId}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      projectId: event.target.value,
                      fixedSessionId: "",
                    })
                  }
                >
                  <option value="">用户根工作区</option>
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>会话</span>
                <select
                  value={draft.sessionMode}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      sessionMode: event.target
                        .value as TaskDraft["sessionMode"],
                    })
                  }
                >
                  <option value="new">每次新建会话</option>
                  <option value="fixed">固定会话</option>
                </select>
              </label>
            </div>
            {draft.sessionMode === "fixed" && (
              <label>
                <span>选择固定会话</span>
                <select
                  value={draft.fixedSessionId}
                  onChange={(event) =>
                    setDraft({ ...draft, fixedSessionId: event.target.value })
                  }
                >
                  <option value="">首次执行时创建，后续持续复用</option>
                  {sessions
                    .filter(
                      (session) =>
                        session.backend === draft.backend &&
                        (session.project_id || "") === draft.projectId,
                    )
                    .map((session) => (
                      <option key={session.id} value={session.id}>
                        {session.title}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className="schedule-form-row">
              <label>
                <span>执行周期</span>
                <select
                  value={draft.scheduleKind}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      scheduleKind: event.target.value as ScheduleKind,
                    })
                  }
                >
                  <option value="minutes">每隔几分钟</option>
                  <option value="hours">每隔几小时</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周</option>
                  <option value="custom">自定义 Cron</option>
                </select>
              </label>
              {(draft.scheduleKind === "minutes" ||
                draft.scheduleKind === "hours") && (
                <label>
                  <span>间隔</span>
                  <input
                    type="number"
                    min="1"
                    max={draft.scheduleKind === "minutes" ? 1440 : 168}
                    value={draft.interval}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        interval: Number(event.target.value),
                      })
                    }
                  />
                </label>
              )}
              {(draft.scheduleKind === "daily" ||
                draft.scheduleKind === "weekly") && (
                <label>
                  <span>执行时间</span>
                  <input
                    type="time"
                    required
                    value={draft.time}
                    onChange={(event) =>
                      setDraft({ ...draft, time: event.target.value })
                    }
                  />
                </label>
              )}
              {draft.scheduleKind === "weekly" && (
                <label>
                  <span>星期</span>
                  <select
                    value={draft.weekday}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        weekday: Number(event.target.value),
                      })
                    }
                  >
                    {[
                      "周日",
                      "周一",
                      "周二",
                      "周三",
                      "周四",
                      "周五",
                      "周六",
                    ].map((day, index) => (
                      <option value={index} key={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {draft.scheduleKind === "custom" && (
              <label>
                <span>5 段 Cron 表达式</span>
                <input
                  required
                  value={draft.cronExpression}
                  onChange={(event) =>
                    setDraft({ ...draft, cronExpression: event.target.value })
                  }
                  placeholder="0 9 * * 1-5"
                />
                <small>
                  分钟 小时 日期 月份 星期，例如工作日 09:00：0 9 * * 1-5
                </small>
              </label>
            )}
            <div className="schedule-form-row four">
              <label>
                <span>时区</span>
                <input
                  value={draft.timezone}
                  onChange={(event) =>
                    setDraft({ ...draft, timezone: event.target.value })
                  }
                />
              </label>
              <label>
                <span>后端</span>
                <select
                  value={draft.backend}
                  onChange={(event) => {
                    const backend = event.target.value as BackendId;
                    const option = backendOptions.find(
                      (item) => item.value === backend,
                    );
                    setDraft({
                      ...draft,
                      backend,
                      fixedSessionId: "",
                      model: option?.model || "CLI default",
                    });
                  }}
                >
                  {backendOptions.map((backend) => (
                    <option
                      key={backend.value}
                      value={backend.value}
                      disabled={!backend.available}
                    >
                      {backend.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>模型</span>
                <select
                  value={draft.model}
                  onChange={(event) =>
                    setDraft({ ...draft, model: event.target.value })
                  }
                >
                  {(
                    backendOptions.find(
                      (backend) => backend.value === draft.backend,
                    )?.models || []
                  ).map((model) => (
                    <option key={model.value} value={model.value}>
                      {model.value}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Mode</span>
                <select
                  value={draft.mode}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      mode: event.target.value as TaskDraft["mode"],
                    })
                  }
                >
                  <option value="auto">Auto</option>
                  <option value="acceptEdits">Edit automatically</option>
                  <option value="plan">Plan</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
            </div>
            <div className="schedule-form-row">
              <label>
                <span>任务重叠时</span>
                <select
                  value={draft.overlapPolicy}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      overlapPolicy: event.target
                        .value as TaskDraft["overlapPolicy"],
                    })
                  }
                >
                  <option value="skip">跳过本周期</option>
                  <option value="queue">排队等待</option>
                </select>
              </label>
              <label className="schedule-enabled">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(event) =>
                    setDraft({ ...draft, enabled: event.target.checked })
                  }
                />
                <span>创建后立即启用</span>
              </label>
            </div>
            {notice && <div className="schedule-form-error">{notice}</div>}
            <footer>
              <button type="button" onClick={() => setFormOpen(false)}>
                取消
              </button>
              <button
                type="submit"
                className="schedule-primary"
                disabled={saving}
              >
                {saving ? "保存中…" : "保存任务"}
              </button>
            </footer>
          </form>
        </div>
      )}
      {deleteTarget && (
        <div
          className="schedule-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleting)
              setDeleteTarget(null);
          }}
        >
          <section
            className="schedule-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="schedule-delete-title"
            aria-describedby="schedule-delete-description"
          >
            <div className="schedule-confirm-icon" aria-hidden="true">
              <CircleX aria-hidden="true" />
            </div>
            <div className="schedule-confirm-copy">
              <h2 id="schedule-delete-title">删除定时任务？</h2>
              <p id="schedule-delete-description">
                任务 <b>“{deleteTarget.name}”</b>{" "}
                将被永久删除，同时清除执行记录及任务创建的会话。手动选择的已有会话会保留。
              </p>
              <span>此操作无法撤销。</span>
            </div>
            <footer>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="schedule-confirm-delete"
                disabled={deleting}
                onClick={() => {
                  setDeleting(true);
                  setNotice("");
                  void taskApi(`/scheduled-tasks/${deleteTarget.id}`, {
                    method: "DELETE",
                  })
                    .then(async () => {
                      setDeleteTarget(null);
                      await loadTasks();
                    })
                    .catch((error) => setNotice((error as Error).message))
                    .finally(() => setDeleting(false));
                }}
              >
                {deleting ? "删除中…" : "确认删除"}
              </button>
            </footer>
          </section>
        </div>
      )}
      {notice && !formOpen && (
        <div className="schedule-toast" role="status">
          {notice}
          <button type="button" onClick={() => setNotice("")}>
            <X aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
