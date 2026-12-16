import React, {
  lazy,
  memo,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { FontAwesomeIcon as LegacyIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowDown as legacyArrowDown,
  faBars as legacyBars,
  faCheck as legacyCheck,
  faCloudArrowUp as legacyCloudUpload,
  faCopy as legacyCopy,
  faDatabase as legacyDatabase,
  faFile as legacyFile,
  faFileCode as legacyFileCode,
  faFileExcel as legacyFileExcel,
  faFileImage as legacyFileImage,
  faFileLines as legacyFileLines,
  faFilePdf as legacyFilePdf,
  faFileVideo as legacyFileVideo,
  faFileZipper as legacyFileZipper,
  faHand as legacyHand,
  faGaugeHigh as legacyGauge,
  faListCheck as legacyListCheck,
  faPenToSquare as legacyPen,
  faRotateRight as legacyRetry,
  faWandMagicSparkles as legacyWand,
  faXmark as legacyX,
} from "@fortawesome/free-solid-svg-icons";
import {
  Archive as faFileZipper,
  ArrowDown as faArrowDown,
  Check as faCheck,
  ChevronDown,
  ChevronUp as faChevronUp,
  Clock3 as faClock,
  CloudUpload as faCloudArrowUp,
  Copy as faCopy,
  Database as faDatabase,
  File as faFile,
  FileCode2 as faFileCode,
  FileImage as faFileImage,
  FileSpreadsheet as faFileExcel,
  FileText as faFileLines,
  FileType2 as faFilePdf,
  FileVideo as faFileVideo,
  Files as faFolderTree,
  Folder as faFolder,
  FolderOpen as faFolderOpen,
  Hand as faHand,
  House as faHouse,
  KeyRound as faKey,
  ListChecks as faListCheck,
  LogOut as faRightFromBracket,
  Mail as faEnvelope,
  Menu as faBars,
  MessageSquarePlus as faCommentMedical,
  MessageSquareText as faComments,
  Package as faBox,
  Palette as faPalette,
  PanelLeftClose as faAnglesLeft,
  PanelLeftOpen as faAnglesRight,
  RefreshCw as faRotateRight,
  Settings as faGear,
  SlidersHorizontal as faSliders,
  MoreHorizontal,
  Sparkles,
  SquarePen as faPenToSquare,
  Star as faStar,
  Terminal as faTerminal,
  Trash2 as faTrashCan,
  User as faUser,
  Users as faUsers,
  WandSparkles as faWandMagicSparkles,
  X as faXmark,
  ChevronRight,
  Plus,
  Search,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";
import WorkspaceMentionText from "./WorkspaceMentionText";
import EditFilesDiff from "./EditFilesDiff";
import { isWebSearch, webSearchPresentation } from "./web-search";
import type { OpenWorkspaceFile } from "./WorkspaceEditor";
import { isWorkspaceImage } from "./workspace-preview";
import "./styles.css";
import "./chat-layout.css";
import "./markdown.css";
import "./activity.css";
import {
  findActivityInCurrentTurn,
  groupTurns,
  formatElapsed,
} from "./message-order";
import "./composer.css";
import "./workspace-editor.css";
import "./minimax-theme.css";
import "./scheduled-tasks.css";

function AppIcon({ icon: Icon, ...props }: LucideProps & { icon: LucideIcon }) {
  return <Icon aria-hidden="true" {...props} />;
}
type Session = {
  id: string;
  title: string;
  updated_at: string;
  recent_at: string;
  favorite: 0 | 1;
  username: string;
  backend?: "claude" | "codex";
  project_id?: string | null;
  running?: boolean;
  unread?: 0 | 1;
};
type Project = {
  id: string;
  name: string;
  directory: string;
  source_directory: string;
  session_count: number;
  favorite: 0 | 1;
  updated_at: string;
};
type Activity = {
  kind: "status" | "thinking" | "narration" | "tool" | "tool_result";
  label: string;
  detail?: string;
  toolUseId?: string;
  isError?: boolean;
  toolName?: string;
  output?: string;
};
type Message = {
  attachments?: Attachment[];
  id?: string;
  cursor?: number;
  activityEnd?: number;
  activityTime?: string;
  role: "user" | "assistant" | "activity" | "metrics" | "interruption";
  content: string;
  created_at?: string;
  metrics?: ResponseMetrics;
};
type ResponseMetrics = {
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
};
type ExecutionMode =
  | "auto"
  | "plan"
  | "manual"
  | "acceptEdits"
  | "fullAccess"
  | "requestApproval"
  | "approveForMe";
type ModelEffort = "low" | "medium" | "high" | "xhigh" | "max";
const modelEfforts: {
  value: ModelEffort;
  label: string;
  description: string;
}[] = [
  { value: "low", label: "轻度", description: "快速响应，适合简单任务" },
  { value: "medium", label: "中", description: "平衡响应速度和推理深度" },
  { value: "high", label: "高", description: "深入推理，适合复杂任务" },
  { value: "xhigh", label: "极高", description: "投入更多推理，分析困难问题" },
  {
    value: "max",
    label: "MAX",
    description: "使用最高推理强度，可能需要更长时间",
  },
];
type Attachment = {
  name: string;
  path: string;
  previewPath: string;
  size: number;
};
type WorkspaceFile = {
  name: string;
  path: string;
  size: number;
  modifiedAt?: number;
};
type PublishedPage = {
  file_path: string;
  kind: "file" | "folder";
  url: string;
};
type PublishableWorkspaceEntry = {
  path: string;
  kind: "file" | "folder";
};
type FileClipboard = { file: WorkspaceFile; operation: "copy" | "cut" };
type FileContextMenu = {
  x: number;
  y: number;
  file?: WorkspaceFile;
  directory?: string;
};
type PendingWorkspaceEntry = {
  kind: "file" | "folder";
  directory: string;
};
type WorkspaceRenameTarget = {
  name: string;
  path: string;
  kind: "file" | "folder";
};
type QuestionOption = { label: string; description?: string };
type ClaudeQuestion = {
  question: string;
  header?: string;
  multiSelect?: boolean;
  options?: QuestionOption[];
};
type PendingQuestion = { toolUseId: string; questions: ClaudeQuestion[] };
type PendingRegistration = {
  id: string;
  username: string;
  email: string;
  created_at: string;
  approval_status: "pending" | "approved" | "rejected";
  reviewed_at: string | null;
};
type AdminUser = {
  id: string;
  username: string;
  email: string;
  created_at: string;
  approved: 0 | 1;
  approval_status: "pending" | "approved" | "rejected" | null;
};
type FileTreeNode = {
  name: string;
  path: string;
  directories: FileTreeNode[];
  files: WorkspaceFile[];
};
const loadWorkspaceEditor = () => import("./WorkspaceEditor");
const WorkspaceEditor = lazy(loadWorkspaceEditor);
type MarkdownProps = React.ComponentProps<
  typeof import("./MarkdownMessage").default
>;
const MarkdownMessage = lazy<React.ComponentType<MarkdownProps>>(async () => {
  try {
    const module = await import("./MarkdownMessage");
    if (module != null) return module;
  } catch {
    // Keep the conversation readable even if the dynamic import fails.
  }
  return {
    default: ({ children }: MarkdownProps) => (
      <div className="markdown-fallback">{children}</div>
    ),
  };
});
const ScheduledTasks = lazy(() => import("./ScheduledTasks"));

function ReactMarkdown({
  children,
  ...props
}: React.ComponentProps<typeof MarkdownMessage>) {
  return (
    <Suspense fallback={<div className="markdown-content">{children}</div>}>
      <MarkdownMessage {...props}>{children}</MarkdownMessage>
    </Suspense>
  );
}
const MAX_UPLOAD_SIZE = 500 * 1024 * 1024;
const IMAGE_ATTACHMENT_PATTERN = /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;
const BASE_PATH = import.meta.env.BASE_URL.replace(/\/$/, "");
let activeProjectIdForRequests = localStorage.getItem("cloudink-project") || "";
function scopedApiPath(url: string) {
  if (
    !activeProjectIdForRequests ||
    (!url.startsWith("/workspace") &&
      !url.startsWith("/files") &&
      !url.startsWith("/slash-items"))
  )
    return url;
  return `${url}${url.includes("?") ? "&" : "?"}project_id=${encodeURIComponent(activeProjectIdForRequests)}`;
}
function workspacePreviewUrl(filePath: string, prefix = "") {
  return `${BASE_PATH}/api/workspace/preview/${[prefix, filePath]
    .filter(Boolean)
    .join("/")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/")}`;
}
function sessionIdFromLocation() {
  const relativePath = window.location.pathname.slice(BASE_PATH.length);
  const match = relativePath.match(/^\/sessions\/([^/]+)\/?$/);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return "";
  }
}
function defaultProjectDirectory(username: string, projectName: string) {
  const directoryName = projectName.trim().replace(/[\\/]+/g, "-");
  return directoryName ? `/${username}/${directoryName}` : "";
}
const executionModes: Array<{
  value: ExecutionMode;
  icon: typeof legacyWand;
  name: string;
  description: string;
}> = [
  {
    value: "auto",
    icon: legacyWand,
    name: "Auto",
    description: "自动判断并执行所需工具",
  },
  {
    value: "plan",
    icon: legacyListCheck,
    name: "Plan",
    description: "只分析任务并制定实施计划",
  },
  {
    value: "manual",
    icon: legacyHand,
    name: "Manual",
    description: "由用户明确控制每项操作",
  },
  {
    value: "acceptEdits",
    icon: legacyPen,
    name: "Edit automatically",
    description: "自动接受文件编辑",
  },
];
type SlashItem = { name: string; description: string };
const codexExecutionModes: typeof executionModes = [
  {
    value: "fullAccess",
    icon: legacyWand,
    name: "完全访问",
    description: "跳过批准并允许访问完整运行环境",
  },
  {
    value: "requestApproval",
    icon: legacyHand,
    name: "请求批准",
    description: "使用工作区沙箱，需要时请求批准",
  },
  {
    value: "approveForMe",
    icon: legacyPen,
    name: "帮我批准",
    description: "使用工作区沙箱，由 Codex 自动审查批准请求",
  },
];
type ModelOption = { value: string; description: string };
type BackendId = "claude" | "codex";
type BackendOption = {
  value: BackendId;
  label: string;
  available: boolean;
  model: string;
  models: ModelOption[];
};
const DESKTOP_SIDEBAR_RAIL_WIDTH = 56;
const MAX_SIDEBAR_WIDTH = 720;
const LAYOUT_DEFAULTS_VERSION = "25-45-30-v1";
function localId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function parseActivity(message: Message) {
  if (message.role !== "activity") return null;
  try {
    const activity = JSON.parse(message.content) as Activity;
    if (
      activity.kind === "thinking" &&
      activity.toolUseId?.startsWith("narration-")
    )
      return { ...activity, kind: "narration" as const };
    return activity;
  } catch {
    return null;
  }
}
function mergeActivityMessages(messages: Message[]) {
  const metricsByMessage = new Map<string, ResponseMetrics>();
  for (const message of messages) {
    if (message.role !== "metrics") continue;
    try {
      const stored = JSON.parse(message.content) as ResponseMetrics & {
        messageId?: string;
      };
      if (stored.messageId) metricsByMessage.set(stored.messageId, stored);
    } catch {}
  }
  const merged: Message[] = [];
  const toolPositions = new Map<string, number>();
  for (const message of messages) {
    if (message.role === "metrics") continue;
    if (message.role === "user" || message.role === "assistant")
      toolPositions.clear();
    const hydratedMessage =
      message.role === "assistant" &&
      message.id &&
      metricsByMessage.has(message.id)
        ? { ...message, metrics: metricsByMessage.get(message.id) }
        : message;
    const activity = parseActivity(message);
    if (!activity?.toolUseId) {
      merged.push(hydratedMessage);
      continue;
    }
    if (activity.kind === "tool") {
      const previousIndex = toolPositions.get(activity.toolUseId);
      if (previousIndex !== undefined) merged[previousIndex] = message;
      else {
        toolPositions.set(activity.toolUseId, merged.length);
        merged.push(message);
      }
      continue;
    }
    if (activity.kind === "tool_result") {
      const toolIndex = toolPositions.get(activity.toolUseId);
      if (toolIndex !== undefined) {
        const tool = parseActivity(merged[toolIndex]);
        if (tool) {
          merged[toolIndex] = {
            ...merged[toolIndex],
            content: JSON.stringify({
              ...tool,
              output: activity.detail || "",
              isError: activity.isError,
            }),
          };
          continue;
        }
      }
    }
    merged.push(message);
  }
  return merged;
}
function appendMessageUpdates(current: Message[], updates: Message[]) {
  const replacements = new Map(
    updates.flatMap((message) =>
      message.id ? ([[message.id, message]] as const) : [],
    ),
  );
  const knownIds = new Set(
    current.flatMap((message) => (message.id ? [message.id] : [])),
  );
  return mergeActivityMessages([
    ...current.map((message) =>
      message.id && replacements.has(message.id)
        ? replacements.get(message.id)!
        : message,
    ),
    ...updates.filter((message) => !message.id || !knownIds.has(message.id)),
  ]);
}
async function api(
  url: string,
  options?: RequestInit,
  useActiveProject = true,
) {
  const method = (options?.method || "GET").toUpperCase();
  let r: Response | undefined;
  let lastError: unknown;
  const attempts = method === "GET" ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt)
      await new Promise((resolve) =>
        window.setTimeout(resolve, attempt === 1 ? 250 : 750),
      );
    try {
      r = await fetch(
        `${BASE_PATH}/api${useActiveProject ? scopedApiPath(url) : url}`,
        {
          headers: { "Content-Type": "application/json" },
          ...options,
        },
      );
      break;
    } catch (requestError) {
      if (options?.signal?.aborted) throw requestError;
      lastError = requestError;
    }
  }
  if (!r)
    throw new Error(
      lastError instanceof Error && lastError.message
        ? lastError.message
        : "连接服务器失败，请稍后重试",
    );
  if (!r.ok)
    throw new Error((await r.json().catch(() => ({}))).error || "请求失败");
  return r.status === 204 ? null : r.json();
}
function uploadForm(
  url: string,
  form: FormData,
  onProgress: (percent: number) => void,
) {
  return new Promise<unknown>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.responseType = "json";
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable)
        onProgress(
          Math.min(100, Math.round((event.loaded / event.total) * 100)),
        );
    });
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve(request.response);
        return;
      }
      reject(new Error(request.response?.error || "上传失败"));
    });
    request.addEventListener("error", () => reject(new Error("上传失败")));
    request.addEventListener("abort", () => reject(new Error("上传已取消")));
    request.send(form);
  });
}
function Login({ onDone, appName }: { onDone: () => void; appName: string }) {
  const [register, setRegister] = useState(false),
    [username, setUsername] = useState(""),
    [email, setEmail] = useState(""),
    [loginIdentifier, setLoginIdentifier] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      const result = await api("/auth/" + (register ? "register" : "login"), {
        method: "POST",
        body: JSON.stringify(
          register
            ? { username, email, password }
            : { identifier: loginIdentifier, password },
        ),
      });
      if (register && result?.pending) {
        setNotice(result.message || "注册申请已提交，请等待管理员审批");
        setRegister(false);
        setUsername("");
        setEmail("");
        setPassword("");
        return;
      }
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <main className="login">
      <form onSubmit={submit}>
        <div className="brand">
          <Sparkles aria-hidden="true" /> {appName}
        </div>
        <h1>{register ? "创建账号" : "欢迎回来"}</h1>
        <p>让灵感、代码与智能协作在此汇流</p>
        {register && (
          <label>
            用户名
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              pattern="[a-z0-9][a-z0-9_-]*"
              minLength={2}
              maxLength={32}
              required
            />
          </label>
        )}
        {register ? (
          <label>
            邮箱
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>
        ) : (
          <label>
            用户名或邮箱
            <input
              type="text"
              value={loginIdentifier}
              onChange={(e) => setLoginIdentifier(e.target.value)}
              autoComplete="username"
              placeholder="输入用户名或邮箱"
              required
            />
          </label>
        )}
        <label>
          密码
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={register ? "new-password" : "current-password"}
            minLength={6}
            required
          />
        </label>
        {error && <div className="error">{error}</div>}
        {notice && <div className="login-notice">{notice}</div>}
        <button>{register ? "提交注册申请" : "登录"}</button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setRegister(!register);
            setError("");
            setNotice("");
          }}
        >
          {register ? "已有账号？登录" : "没有账号？注册"}
        </button>
      </form>
    </main>
  );
}
function App() {
  const defaultSidebarWidth = () =>
    Math.max(
      180,
      Math.min(MAX_SIDEBAR_WIDTH, Math.round(window.innerWidth * 0.25)),
    );
  const defaultWorkspaceWidth = () =>
    Math.max(320, Math.round(window.innerWidth * 0.45));
  const resetDefaultLayout =
    localStorage.getItem("cloudink-layout-defaults-version") !==
    LAYOUT_DEFAULTS_VERSION;
  const initialSidebarWidth = () => {
    const saved = Number(localStorage.getItem("claude-ui-sidebar-width"));
    return !resetDefaultLayout &&
      Number.isFinite(saved) &&
      saved >= 180 &&
      saved <= MAX_SIDEBAR_WIDTH
      ? saved
      : defaultSidebarWidth();
  };
  const [me, setMe] = useState<
      | {
          email: string;
          username: string;
          created_at: string;
          isRoot: boolean;
        }
      | null
      | undefined
    >(),
    [appName, setAppName] = useState("CloudInk"),
    [sessions, setSessions] = useState<Session[]>([]),
    [projects, setProjects] = useState<Project[]>([]),
    [projectListExpanded, setProjectListExpanded] = useState(true),
    [activeProjectId, setActiveProjectId] = useState(
      activeProjectIdForRequests,
    ),
    [newProjectName, setNewProjectName] = useState(""),
    [projectCreating, setProjectCreating] = useState(false),
    [showProjectCreate, setShowProjectCreate] = useState(false),
    [projectSourceDirectories, setProjectSourceDirectories] = useState<
      string[]
    >([]),
    [projectSourceDirectory, setProjectSourceDirectory] = useState(""),
    [projectDirectoryMenuOpen, setProjectDirectoryMenuOpen] = useState(false),
    [projectSourcesLoading, setProjectSourcesLoading] = useState(false),
    [projectMenuId, setProjectMenuId] = useState(""),
    [editingProject, setEditingProject] = useState<Project | null>(null),
    [deletingProject, setDeletingProject] = useState<Project | null>(null),
    [expandedProjectIds, setExpandedProjectIds] = useState<Set<string>>(
      new Set(),
    ),
    [active, setActive] = useState(sessionIdFromLocation),
    [messages, setMessages] = useState<Message[]>([]),
    [input, setInput] = useState(""),
    [backendModes, setBackendModes] = useState<
      Record<BackendId, ExecutionMode>
    >({ claude: "auto", codex: "requestApproval" }),
    [backendEfforts, setBackendEfforts] = useState<
      Record<BackendId, ModelEffort>
    >({ claude: "high", codex: "high" }),
    [currentBackend, setCurrentBackend] = useState<BackendId>("claude"),
    [backendOptions, setBackendOptions] = useState<BackendOption[]>([]),
    [currentModel, setCurrentModel] = useState("CLI default"),
    [modelOptions, setModelOptions] = useState<ModelOption[]>([]),
    [attachmentWarning, setAttachmentWarning] = useState(""),
    [attachments, setAttachments] = useState<Attachment[]>([]),
    [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>([]),
    [workspaceDirectories, setWorkspaceDirectories] = useState<string[]>([]),
    [workspaceFilesLoaded, setWorkspaceFilesLoaded] = useState(false),
    [workspaceFilesLoading, setWorkspaceFilesLoading] = useState(false),
    [publishedPages, setPublishedPages] = useState<Record<string, string>>({}),
    [openWorkspaceFiles, setOpenWorkspaceFiles] = useState<OpenWorkspaceFile[]>(
      [],
    ),
    [activeWorkspacePath, setActiveWorkspacePath] = useState(""),
    [savingWorkspacePath, setSavingWorkspacePath] = useState(""),
    [showMentionMenu, setShowMentionMenu] = useState(false),
    [showSlashMenu, setShowSlashMenu] = useState(false),
    [slashSelectedIndex, setSlashSelectedIndex] = useState(0),
    [mentionSelectedIndex, setMentionSelectedIndex] = useState(0),
    [dynamicCommands, setDynamicCommands] = useState<SlashItem[]>([]),
    [dynamicSkills, setDynamicSkills] = useState<SlashItem[]>([]),
    [slashItemsLoading, setSlashItemsLoading] = useState(false),
    [showModeMenu, setShowModeMenu] = useState(false),
    [showEffortMenu, setShowEffortMenu] = useState(false),
    [showModelMenu, setShowModelMenu] = useState(false),
    [sidebarView, setSidebarView] = useState<"home" | "files" | "schedules">(
      "home",
    ),
    [scheduledSessionTitle, setScheduledSessionTitle] = useState(""),
    [scheduleSidebarHost, setScheduleSidebarHost] =
      useState<HTMLDivElement | null>(null),
    [sidebarWidth, setSidebarWidth] = useState(initialSidebarWidth),
    [workspaceWidth, setWorkspaceWidth] = useState(() => {
      const saved = Number(localStorage.getItem("claude-ui-workspace-width"));
      return !resetDefaultLayout && Number.isFinite(saved) && saved >= 360
        ? saved
        : defaultWorkspaceWidth();
    }),
    [fileContextMenu, setFileContextMenu] = useState<FileContextMenu | null>(
      null,
    ),
    [fileClipboard, setFileClipboard] = useState<FileClipboard | null>(null),
    [pendingWorkspaceEntry, setPendingWorkspaceEntry] =
      useState<PendingWorkspaceEntry | null>(null),
    [pendingWorkspaceRename, setPendingWorkspaceRename] =
      useState<WorkspaceRenameTarget | null>(null),
    [workspaceNameSaving, setWorkspaceNameSaving] = useState(false),
    [workspaceNameError, setWorkspaceNameError] = useState(""),
    [workspaceRenameSaving, setWorkspaceRenameSaving] = useState(false),
    [workspaceRenameError, setWorkspaceRenameError] = useState(""),
    [workspaceNotice, setWorkspaceNotice] = useState(""),
    [workspaceUploadDirectory, setWorkspaceUploadDirectory] = useState(""),
    [workspaceDropDirectory, setWorkspaceDropDirectory] = useState<
      string | null
    >(null),
    [draggingWorkspaceFiles, setDraggingWorkspaceFiles] = useState(false),
    [sidebarCollapsed, setSidebarCollapsed] = useState(
      () => localStorage.getItem("claude-ui-sidebar-collapsed") === "true",
    ),
    [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(
      null,
    ),
    [submittingQuestionId, setSubmittingQuestionId] = useState<string | null>(
      null,
    ),
    [questionAnswers, setQuestionAnswers] = useState<Record<number, string[]>>(
      {},
    ),
    [customQuestionAnswers, setCustomQuestionAnswers] = useState<
      Record<number, string>
    >({}),
    [copiedMessageId, setCopiedMessageId] = useState(""),
    [favoriteUpdatingId, setFavoriteUpdatingId] = useState(""),
    [sessionMenuId, setSessionMenuId] = useState(""),
    [projectSubmenuOpen, setProjectSubmenuOpen] = useState(false),
    [sessionMenuPosition, setSessionMenuPosition] = useState({
      top: 0,
      left: 0,
    }),
    [sessionSubmenuPosition, setSessionSubmenuPosition] = useState({
      top: 0,
      left: 0,
      maxHeight: 240,
    }),
    [editingSession, setEditingSession] = useState<Session | null>(null),
    [editingSessionTitle, setEditingSessionTitle] = useState(""),
    [pendingRegistrations, setPendingRegistrations] = useState<
      PendingRegistration[]
    >([]),
    [showApprovalPanel, setShowApprovalPanel] = useState(false),
    [accountMenuOpen, setAccountMenuOpen] = useState(false),
    [accountPanel, setAccountPanel] = useState<
      "profile" | "users" | "password" | null
    >(null),
    [adminUsers, setAdminUsers] = useState<AdminUser[]>([]),
    [selectedAdminUserId, setSelectedAdminUserId] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [passwordSaving, setPasswordSaving] = useState(false),
    [accountNotice, setAccountNotice] = useState(""),
    [approvalUpdatingId, setApprovalUpdatingId] = useState(""),
    [mobileSessionsOpen, setMobileSessionsOpen] = useState(false),
    [uploading, setUploading] = useState(false),
    [uploadProgress, setUploadProgress] = useState<number | null>(null),
    [uploadTarget, setUploadTarget] = useState<"composer" | "workspace" | null>(
      null,
    ),
    [uploadLabel, setUploadLabel] = useState(""),
    [draggingFiles, setDraggingFiles] = useState(false),
    [showScrollToBottom, setShowScrollToBottom] = useState(false),
    [busy, setBusy] = useState(false),
    [stoppingResponse, setStoppingResponse] = useState(false),
    [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const workspaceFileInputRef = useRef<HTMLInputElement>(null);
  const openWorkspaceFilesRef = useRef(openWorkspaceFiles);
  openWorkspaceFilesRef.current = openWorkspaceFiles;
  const workspaceSavesRef = useRef(new Set<string>());
  const pendingQuestionRef = useRef(pendingQuestion);
  pendingQuestionRef.current = pendingQuestion;
  const hasUnsavedWorkspaceFiles = openWorkspaceFiles.some(
    (file) => file.content !== file.savedContent,
  );
  useEffect(() => {
    if (!hasUnsavedWorkspaceFiles && !savingWorkspacePath) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedWorkspaceFiles, savingWorkspacePath]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);
  const inputHighlightRef = useRef<HTMLDivElement>(null);
  const modeMenuRef = useRef<HTMLDivElement>(null);
  const modeButtonRef = useRef<HTMLButtonElement>(null);
  const effortMenuRef = useRef<HTMLDivElement>(null);
  const effortButtonRef = useRef<HTMLButtonElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modelButtonRef = useRef<HTMLButtonElement>(null);
  const slashMenuRef = useRef<HTMLDivElement>(null);
  const slashButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const accountPanelRef = useRef<HTMLElement>(null);
  const approvalPanelRef = useRef<HTMLElement>(null);
  const adminUserPopoverRef = useRef<HTMLElement>(null);
  const historyBatchSize = window.matchMedia("(max-width: 700px)").matches
    ? 12
    : 30;
  const turns = useMemo(() => groupTurns(messages), [messages]);
  const [runFailed, setRunFailed] = useState(false);
  const [historyStart, setHistoryStart] = useState(0);
  const previousScroll = useRef<{ height: number; top: number } | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);
  const skipMessageLoadForRef = useRef("");
  const messageCursorRef = useRef(0);
  const responseAbortRef = useRef<AbortController | null>(null);
  const sendInFlightRef = useRef(false);
  const runStateRevisionRef = useRef(0);
  const resizingSidebarRef = useRef(false);
  const resizingWorkspaceRef = useRef(false);
  const fileDragDepthRef = useRef(0);
  const slashItemsRequestRef = useRef(0);
  const workspaceFilesRequestRef = useRef(false);
  const workspaceFilesVersionRef = useRef("");
  const slashMatch = input.match(/(?:^|\s)(\/[^\s]*)$/);
  const slashQuery = slashMatch?.[1].toLowerCase() || "";
  const mentionMatch = input.match(/(?:^|\s)@([^\s@]*)$/);
  const mentionQuery = mentionMatch?.[1].toLowerCase() || "";
  const recentSessions = useMemo(
    () =>
      [...sessions].sort(
        (a, b) =>
          b.recent_at.localeCompare(a.recent_at) || a.id.localeCompare(b.id),
      ),
    [sessions],
  );
  const workspacePaths = useMemo(
    () => workspaceFiles.map((file) => file.path),
    [workspaceFiles],
  );
  const filteredWorkspaceFiles = useMemo(() => {
    const matches: WorkspaceFile[] = [];
    if (!showMentionMenu) return matches;
    for (const file of workspaceFiles) {
      if (!file.path.toLowerCase().includes(mentionQuery)) continue;
      matches.push(file);
      if (matches.length === 12) break;
    }
    return matches;
  }, [workspaceFiles, showMentionMenu, mentionQuery]);
  const filteredCommands = dynamicCommands.filter((command) =>
    command.name.startsWith(slashQuery),
  );
  const filteredSkills = dynamicSkills.filter((skill) =>
    skill.name.startsWith(slashQuery),
  );
  const slashMenuItems = [...filteredCommands, ...filteredSkills];
  const availableModes =
    currentBackend === "codex" ? codexExecutionModes : executionModes;
  const mode = backendModes[currentBackend];
  const effort = backendEfforts[currentBackend];
  const activeEffort = modelEfforts.find((option) => option.value === effort)!;
  const activeMode =
    availableModes.find((option) => option.value === mode) || availableModes[0];
  const activeSession = sessions.find((session) => session.id === active);
  const conversationProjectId = active
    ? activeSession?.project_id || ""
    : activeProjectId;
  const conversationProject = projects.find(
    (project) => project.id === conversationProjectId,
  );
  const activeBackend =
    backendOptions.find((backend) => backend.value === currentBackend) ||
    backendOptions[0];
  const viewingForeignSession = Boolean(
    me?.isRoot && activeSession && activeSession.username !== me.username,
  );
  const canTrackSession =
    !me?.isRoot || activeSession?.username === me.username;
  const pendingRegistrationCount = pendingRegistrations.filter(
    (registration) => registration.approval_status === "pending",
  ).length;
  const load = () => api("/sessions").then(setSessions);
  async function markSessionRead(sessionId: string) {
    setSessions((current) =>
      current.map((session) =>
        session.id === sessionId ? { ...session, unread: 0 } : session,
      ),
    );
    await api(`/sessions/${sessionId}/read`, { method: "POST" }).catch(
      () => undefined,
    );
  }
  async function loadProjects() {
    const [result, allSessions] = (await Promise.all([
      api("/projects"),
      api("/sessions"),
    ])) as [{ projects: Project[] }, Session[]];
    const available = result.projects || [];
    setSessions(allSessions);
    setProjects(available);
    setExpandedProjectIds((current) =>
      current.size ? current : new Set(available.map((project) => project.id)),
    );
    const linkedProjectId = allSessions.find(
      (session) => session.id === active,
    )?.project_id;
    const selectedId = active
      ? linkedProjectId || ""
      : available.some((project) => project.id === activeProjectIdForRequests)
        ? activeProjectIdForRequests
        : "";
    activeProjectIdForRequests = selectedId;
    setActiveProjectId(selectedId);
    if (selectedId) localStorage.setItem("cloudink-project", selectedId);
    else localStorage.removeItem("cloudink-project");
  }
  function selectOrdinaryChats() {
    if (busy || !activeProjectIdForRequests) return;
    if (!confirmDiscardWorkspaceFiles()) return;
    activeProjectIdForRequests = "";
    setActiveProjectId("");
    localStorage.removeItem("cloudink-project");
    navigateToSession("");
    setMessages([]);
    setAttachmentWarning("");
    setAttachments([]);
    setWorkspaceFiles([]);
    setWorkspaceDirectories([]);
    setWorkspaceFilesLoaded(false);
    setOpenWorkspaceFiles([]);
    setActiveWorkspacePath("");
    setSidebarView("home");
    void load();
  }
  function selectProject(project: Project) {
    if (busy || project.id === activeProjectIdForRequests) return;
    if (!confirmDiscardWorkspaceFiles()) return;
    activeProjectIdForRequests = project.id;
    setActiveProjectId(project.id);
    localStorage.setItem("cloudink-project", project.id);
    navigateToSession("");
    setMessages([]);
    setAttachmentWarning("");
    setAttachments([]);
    setWorkspaceFiles([]);
    setWorkspaceDirectories([]);
    setWorkspaceFilesLoaded(false);
    setOpenWorkspaceFiles([]);
    setActiveWorkspacePath("");
    setSidebarView("home");
    void load();
  }
  async function createProject(event: React.FormEvent) {
    event.preventDefault();
    if (!newProjectName.trim() || projectCreating) return;
    setProjectCreating(true);
    setError("");
    try {
      const project = (await api(
        editingProject ? `/projects/${editingProject.id}` : "/projects",
        {
          method: editingProject ? "PATCH" : "POST",
          body: JSON.stringify({
            name: newProjectName.trim(),
            directory: projectSourceDirectory.trim(),
          }),
        },
      )) as Project;
      setNewProjectName("");
      setProjectSourceDirectory("");
      setShowProjectCreate(false);
      if (editingProject) {
        setProjects((current) =>
          current.map((item) =>
            item.id === editingProject.id ? { ...item, ...project } : item,
          ),
        );
        setEditingProject(null);
      } else {
        setProjects((current) => [...current, project]);
        setExpandedProjectIds((current) => new Set(current).add(project.id));
        selectProject(project);
      }
    } catch (projectError) {
      setError((projectError as Error).message);
    } finally {
      setProjectCreating(false);
    }
  }
  async function openProjectCreate() {
    setEditingProject(null);
    setShowProjectCreate(true);
    setProjectSourcesLoading(true);
    setProjectSourceDirectory("");
    setProjectDirectoryMenuOpen(false);
    try {
      const result = (await api("/projects/source-directories")) as {
        directories: string[];
      };
      setProjectSourceDirectories(result.directories || []);
    } catch (sourceError) {
      setError((sourceError as Error).message);
      setProjectSourceDirectories([]);
    } finally {
      setProjectSourcesLoading(false);
    }
  }
  async function openProjectEdit(project: Project) {
    setProjectMenuId("");
    setEditingProject(project);
    setNewProjectName(project.name);
    setProjectSourceDirectory(project.directory || "");
    setProjectDirectoryMenuOpen(false);
    setShowProjectCreate(true);
    setProjectSourcesLoading(true);
    try {
      const result = (await api("/projects/source-directories")) as {
        directories: string[];
      };
      setProjectSourceDirectories(result.directories || []);
    } catch (sourceError) {
      setError((sourceError as Error).message);
    } finally {
      setProjectSourcesLoading(false);
    }
  }
  useEffect(() => {
    if (!projectMenuId) return;
    const closeProjectMenu = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(`[data-project-menu="${projectMenuId}"]`)) return;
      setProjectMenuId("");
    };
    document.addEventListener("pointerdown", closeProjectMenu);
    return () => document.removeEventListener("pointerdown", closeProjectMenu);
  }, [projectMenuId]);
  useEffect(() => {
    if (!sessionMenuId) return;
    const closeSessionMenu = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest(`[data-session-menu="${sessionMenuId}"]`)) return;
      setSessionMenuId("");
    };
    document.addEventListener("pointerdown", closeSessionMenu);
    return () => document.removeEventListener("pointerdown", closeSessionMenu);
  }, [sessionMenuId]);
  async function toggleProjectFavorite(project: Project) {
    setProjectMenuId("");
    const result = (await api(`/projects/${project.id}/favorite`, {
      method: "POST",
      body: JSON.stringify({ favorite: !project.favorite }),
    })) as Pick<Project, "id" | "favorite" | "updated_at">;
    setProjects((current) =>
      current
        .map((item) => (item.id === project.id ? { ...item, ...result } : item))
        .sort(
          (a, b) =>
            b.favorite - a.favorite || b.updated_at.localeCompare(a.updated_at),
        ),
    );
  }
  async function confirmDeleteProject() {
    const project = deletingProject;
    if (!project) return;
    try {
      await api(`/projects/${project.id}`, { method: "DELETE" });
      setProjects((current) =>
        current.filter((item) => item.id !== project.id),
      );
      setSessions((current) =>
        current.map((session) =>
          session.project_id === project.id
            ? { ...session, project_id: null }
            : session,
        ),
      );
      if (activeProjectIdForRequests === project.id) selectOrdinaryChats();
      setDeletingProject(null);
    } catch (deleteError) {
      setError((deleteError as Error).message);
    }
  }
  function createProjectConversation(project: Project) {
    if (!confirmDiscardWorkspaceFiles()) return;
    setExpandedProjectIds((current) => new Set(current).add(project.id));
    activeProjectIdForRequests = project.id;
    setActiveProjectId(project.id);
    localStorage.setItem("cloudink-project", project.id);
    setWorkspaceFiles([]);
    setWorkspaceDirectories([]);
    setWorkspaceFilesLoaded(false);
    setOpenWorkspaceFiles([]);
    setActiveWorkspacePath("");
    create();
  }
  async function refreshPendingRegistrations() {
    const result = (await api("/admin/registrations")) as {
      users: PendingRegistration[];
    };
    setPendingRegistrations(result.users || []);
  }
  async function openAccountPanel(panel: "profile" | "users" | "password") {
    setAccountMenuOpen(false);
    setShowApprovalPanel(false);
    setSelectedAdminUserId("");
    setAccountPanel(panel);
    setAccountNotice("");
    if (panel === "users") {
      const result = (await api("/admin/users")) as { users: AdminUser[] };
      setAdminUsers(result.users || []);
    }
  }
  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setAccountNotice("");
    setPasswordSaving(true);
    try {
      await api("/me/password", {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      });
      setNewPassword("");
      setAccountNotice("密码修改成功");
    } catch (passwordError) {
      setAccountNotice((passwordError as Error).message);
    } finally {
      setPasswordSaving(false);
    }
  }
  async function reviewRegistration(id: string, approve: boolean) {
    if (approvalUpdatingId) return;
    setApprovalUpdatingId(id);
    setError("");
    try {
      await api(`/admin/registrations/${id}${approve ? "/approve" : ""}`, {
        method: approve ? "POST" : "DELETE",
      });
      await refreshPendingRegistrations();
      if (approve) {
        setWorkspaceFilesLoaded(false);
        if (sidebarView === "files") void loadWorkspaceFiles(true);
      }
    } catch (reviewError) {
      setError((reviewError as Error).message);
    } finally {
      setApprovalUpdatingId("");
    }
  }
  async function toggleSessionFavorite(session: Session) {
    if (favoriteUpdatingId) return;
    setSessionMenuId("");
    const favorite: 0 | 1 = session.favorite ? 0 : 1;
    const previous = sessions;
    setFavoriteUpdatingId(session.id);
    setSessions((current) =>
      current
        .map((item) => (item.id === session.id ? { ...item, favorite } : item))
        .sort(
          (a, b) =>
            b.favorite - a.favorite || b.updated_at.localeCompare(a.updated_at),
        ),
    );
    try {
      await api(`/sessions/${session.id}/favorite`, {
        method: "POST",
        body: JSON.stringify({ favorite: Boolean(favorite) }),
      });
      await load();
    } catch (favoriteError) {
      setSessions(previous);
      setError(`收藏失败：${(favoriteError as Error).message}`);
    } finally {
      setFavoriteUpdatingId("");
    }
  }
  async function renameSession(event: React.FormEvent) {
    event.preventDefault();
    if (!editingSession || !editingSessionTitle.trim()) return;
    try {
      const result = (await api(`/sessions/${editingSession.id}`, {
        method: "PATCH",
        body: JSON.stringify({ title: editingSessionTitle.trim() }),
      })) as Partial<Session> & { id: string };
      setSessions((current) =>
        current.map((session) =>
          session.id === result.id ? { ...session, ...result } : session,
        ),
      );
      setEditingSession(null);
      setEditingSessionTitle("");
    } catch (renameError) {
      setError((renameError as Error).message);
    }
  }
  async function moveSessionToProject(
    session: Session,
    projectId: string | null,
  ) {
    setSessionMenuId("");
    try {
      const result = (await api(`/sessions/${session.id}`, {
        method: "PATCH",
        body: JSON.stringify({ project_id: projectId }),
      })) as Partial<Session> & { id: string };
      setSessions((current) =>
        current.map((item) =>
          item.id === result.id ? { ...item, ...result } : item,
        ),
      );
      if (session.id === active) {
        activeProjectIdForRequests = projectId || "";
        setActiveProjectId(projectId || "");
        if (projectId) localStorage.setItem("cloudink-project", projectId);
        else localStorage.removeItem("cloudink-project");
        setWorkspaceFiles([]);
        setWorkspaceDirectories([]);
        setWorkspaceFilesLoaded(false);
        setOpenWorkspaceFiles([]);
      }
    } catch (moveError) {
      setError((moveError as Error).message);
    }
  }
  async function deleteSession(session: Session) {
    setSessionMenuId("");
    const sessionIndex = sessions.findIndex((item) => item.id === session.id);
    const wasActive = active === session.id;
    // Remove the row immediately. The server operation is durable but can be
    // delayed by network latency and SQLite foreign-key cleanup.
    setSessions((current) => current.filter((item) => item.id !== session.id));
    if (wasActive) {
      navigateToSession("", true);
      setMessages([]);
    }
    try {
      await api(`/sessions/${session.id}`, { method: "DELETE" });
    } catch (deleteError) {
      setSessions((current) => {
        if (current.some((item) => item.id === session.id)) return current;
        const restored = [...current];
        restored.splice(
          Math.max(0, Math.min(sessionIndex, restored.length)),
          0,
          session,
        );
        return restored;
      });
      if (wasActive) navigateToSession(session.id, true);
      setError((deleteError as Error).message);
    }
  }
  async function refreshSlashItems() {
    const requestId = ++slashItemsRequestRef.current;
    setDynamicCommands([]);
    setDynamicSkills([]);
    setSlashItemsLoading(true);
    try {
      const result = (await api(
        `/slash-items?backend=${encodeURIComponent(currentBackend)}`,
      )) as {
        commands: SlashItem[];
        skills: SlashItem[];
      };
      if (requestId !== slashItemsRequestRef.current) return;
      setDynamicCommands(result.commands);
      setDynamicSkills(result.skills);
    } catch (loadError) {
      if (requestId !== slashItemsRequestRef.current) return;
      setError((loadError as Error).message);
    } finally {
      if (requestId === slashItemsRequestRef.current)
        setSlashItemsLoading(false);
    }
  }
  function prepareForSessionSwitch() {
    setHistoryStart(0);
    setRunFailed(false);
    setAttachmentWarning("");
    runStateRevisionRef.current += 1;
    skipMessageLoadForRef.current = "";
    messageCursorRef.current = 0;
    responseAbortRef.current?.abort();
    responseAbortRef.current = null;
    sendInFlightRef.current = false;
    setMessages([]);
    setBusy(false);
    setSubmittingQuestionId(null);
    setPendingQuestion(null);
    setError("");
  }
  function navigateToSession(
    id: string,
    replace = false,
    preserveMessages = false,
  ) {
    if (!preserveMessages && id !== active) prepareForSessionSwitch();
    const url = id
      ? `${BASE_PATH}/sessions/${encodeURIComponent(id)}`
      : `${BASE_PATH}/`;
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    setActive(id);
  }
  useEffect(() => {
    void api("/public-config")
      .then((config) => {
        if (typeof config.appName === "string" && config.appName.trim())
          setAppName(config.appName.trim());
      })
      .catch(() => undefined);
    api("/me")
      .then((user) => {
        setMe(user);
        void loadProjects();
        void api("/config")
          .then((config) => {
            const backends = (config.backends || []) as BackendOption[];
            const savedBackend = localStorage.getItem(
              "cloudink-backend",
            ) as BackendId | null;
            const backend =
              backends.find(
                (option) => option.value === savedBackend && option.available,
              ) ||
              backends.find((option) => option.value === "claude") ||
              backends[0];
            const options =
              backend?.models || ((config.models || []) as ModelOption[]);
            const savedModel = localStorage.getItem(
              `cloudink-model-${backend?.value || "claude"}`,
            );
            setBackendOptions(backends);
            setCurrentBackend(backend?.value || "claude");
            setCurrentModel(
              options.some((option) => option.value === savedModel)
                ? savedModel!
                : backend?.model || config.model,
            );
            setModelOptions(options);
          })
          .catch(() => undefined);
      })
      .catch(() => setMe(null));
  }, []);
  useEffect(() => {
    if (!me) return;
    const timer = window.setInterval(() => {
      void api("/sessions")
        .then(setSessions)
        .catch(() => undefined);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [me]);
  useEffect(() => {
    const sessionBackend = activeSession?.backend;
    if (!sessionBackend || sessionBackend === currentBackend) return;
    const backend = backendOptions.find(
      (option) => option.value === sessionBackend && option.available,
    );
    if (!backend) return;
    const savedModel = localStorage.getItem(`cloudink-model-${backend.value}`);
    setCurrentBackend(backend.value);
    setModelOptions(backend.models || []);
    setCurrentModel(
      backend.models.some((option) => option.value === savedModel)
        ? savedModel!
        : backend.model,
    );
  }, [
    activeSession?.id,
    activeSession?.backend,
    backendOptions,
    currentBackend,
  ]);
  useEffect(() => {
    document.title = appName;
  }, [appName]);
  useEffect(() => {
    if (!me || workspaceFilesLoaded || workspaceFilesLoading) return;
    void loadWorkspaceFiles();
  }, [me, workspaceFilesLoaded, workspaceFilesLoading]);
  useEffect(() => {
    if (!me || sidebarView !== "files" || !workspaceFilesLoaded) return;
    const refresh = () => {
      if (document.visibilityState === "visible")
        void loadWorkspaceFiles(false, true);
    };
    const timer = window.setInterval(refresh, 2500);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [me, sidebarView, workspaceFilesLoaded]);
  useEffect(() => {
    if (!accountMenuOpen && !accountPanel && !showApprovalPanel) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (accountPanel === "password") return;
      const target = event.target as Node;
      if (
        accountMenuRef.current?.contains(target) ||
        accountTriggerRef.current?.contains(target) ||
        accountPanelRef.current?.contains(target) ||
        approvalPanelRef.current?.contains(target) ||
        adminUserPopoverRef.current?.contains(target)
      )
        return;
      setAccountMenuOpen(false);
      setAccountPanel(null);
      setShowApprovalPanel(false);
      setSelectedAdminUserId("");
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [accountMenuOpen, accountPanel, showApprovalPanel]);
  useEffect(() => {
    if (!me?.isRoot) return;
    const refresh = () =>
      void refreshPendingRegistrations().catch(() => undefined);
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [me?.isRoot]);
  useEffect(() => {
    localStorage.setItem(
      "cloudink-layout-defaults-version",
      LAYOUT_DEFAULTS_VERSION,
    );
  }, []);
  useEffect(() => {
    localStorage.setItem("claude-ui-sidebar-width", String(sidebarWidth));
  }, [sidebarWidth]);
  useEffect(() => {
    localStorage.setItem("claude-ui-workspace-width", String(workspaceWidth));
  }, [workspaceWidth]);
  useEffect(() => {
    if (!fileContextMenu) return;
    const close = () => setFileContextMenu(null);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("blur", close);
    };
  }, [fileContextMenu]);
  useEffect(() => {
    const restoreSessionFromUrl = () => {
      autoScrollRef.current = true;
      prepareForSessionSwitch();
      setActive(sessionIdFromLocation());
      setMobileSessionsOpen(false);
    };
    window.addEventListener("popstate", restoreSessionFromUrl);
    return () => window.removeEventListener("popstate", restoreSessionFromUrl);
  }, []);
  useEffect(() => {
    localStorage.setItem(
      "claude-ui-sidebar-collapsed",
      String(sidebarCollapsed),
    );
  }, [sidebarCollapsed]);
  useEffect(() => {
    if (!showModeMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        modeMenuRef.current?.contains(target) ||
        modeButtonRef.current?.contains(target)
      )
        return;
      setShowModeMenu(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowModeMenu(false);
        modeButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showModeMenu]);
  useEffect(() => {
    setShowEffortMenu(false);
  }, [active, currentBackend, busy]);
  useEffect(() => {
    if (!showEffortMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        effortMenuRef.current?.contains(target) ||
        effortButtonRef.current?.contains(target)
      )
        return;
      setShowEffortMenu(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowEffortMenu(false);
        effortButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showEffortMenu]);
  useEffect(() => {
    if (!showModelMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        modelMenuRef.current?.contains(target) ||
        modelButtonRef.current?.contains(target)
      )
        return;
      setShowModelMenu(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowModelMenu(false);
        modelButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showModelMenu]);
  useEffect(() => {
    if (!showSlashMenu) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        slashMenuRef.current?.contains(target) ||
        slashButtonRef.current?.contains(target)
      )
        return;
      setShowSlashMenu(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSlashMenu(false);
        slashButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [showSlashMenu]);
  useEffect(() => {
    setSlashSelectedIndex(0);
  }, [slashQuery, showSlashMenu, dynamicCommands, dynamicSkills]);
  useEffect(() => {
    setMentionSelectedIndex(0);
  }, [mentionQuery, showMentionMenu, workspaceFiles]);
  useEffect(() => {
    if (!showSlashMenu) return;
    slashMenuRef.current
      ?.querySelector<HTMLElement>(`[data-menu-index="${slashSelectedIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [showSlashMenu, slashSelectedIndex]);
  useEffect(() => {
    if (!showMentionMenu) return;
    document
      .querySelector<HTMLElement>(
        `.mention-menu [data-menu-index="${mentionSelectedIndex}"]`,
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [showMentionMenu, mentionSelectedIndex]);
  useEffect(() => {
    if (!active || !me) return;
    messageCursorRef.current = 0;
    setPendingQuestion(null);
    setQuestionAnswers({});
    setCustomQuestionAnswers({});
    if (skipMessageLoadForRef.current === active) {
      skipMessageLoadForRef.current = "";
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    api(`/sessions/${active}/messages?view=summary`, {
      signal: controller.signal,
    })
      .then((items: Message[]) => {
        if (cancelled) return;
        messageCursorRef.current = Math.max(
          0,
          ...items.map((message) => message.activityEnd || message.cursor || 0),
        );
        const history = mergeActivityMessages(items);
        const count = history.reduce(
          (n, m) => n + Number(m.role === "user"),
          0,
        );
        setHistoryStart(Math.max(0, count - historyBatchSize));
        setMessages(history);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError((loadError as Error).message);
        setMessages([]);
        navigateToSession("", true);
      });
    return () => {
      controller.abort();
      cancelled = true;
    };
  }, [active, me]);
  useEffect(() => {
    if (!active || !me || !canTrackSession) return;
    void markSessionRead(active);
    let disposed = false;
    let timer: number | undefined;
    let firstCheck = true;
    let wasRunning = false;
    const syncBackgroundRun = async () => {
      if (responseAbortRef.current) {
        timer = window.setTimeout(syncBackgroundRun, 2000);
        return;
      }
      try {
        const revision = runStateRevisionRef.current;
        const canApplyRunState = () =>
          !disposed &&
          revision === runStateRevisionRef.current &&
          !responseAbortRef.current;
        const previousQuestionId = pendingQuestionRef.current?.toolUseId;
        const run = (await api(`/sessions/${active}/run`)) as {
          running: boolean;
          title?: string;
          pendingQuestion?: PendingQuestion | null;
        };
        if (disposed) return;
        if (!canApplyRunState()) {
          timer = window.setTimeout(syncBackgroundRun, 2000);
          return;
        }
        setPendingQuestion((current) => {
          if (run.pendingQuestion)
            return current?.toolUseId === run.pendingQuestion.toolUseId
              ? current
              : run.pendingQuestion;
          return current?.toolUseId === previousQuestionId ? null : current;
        });
        if (!activeSession && run.title) setScheduledSessionTitle(run.title);
        setBusy(run.running);
        if (!firstCheck && run.running) {
          const items = (await api(
            `/sessions/${active}/messages?after_cursor=${messageCursorRef.current}&include_recent=1`,
          )) as Message[];
          if (canApplyRunState() && items.length) {
            messageCursorRef.current = Math.max(
              messageCursorRef.current,
              ...items.map(
                (message) => message.activityEnd || message.cursor || 0,
              ),
            );
            setMessages((current) => appendMessageUpdates(current, items));
          }
        } else if (!firstCheck && wasRunning) {
          const items = (await api(
            `/sessions/${active}/messages?view=summary`,
          )) as Message[];
          if (canApplyRunState()) {
            messageCursorRef.current = Math.max(
              0,
              ...items.map(
                (message) => message.activityEnd || message.cursor || 0,
              ),
            );
            setMessages(mergeActivityMessages(items));
            void markSessionRead(active);
          }
        }
        firstCheck = false;
        wasRunning = run.running;
      } catch {
        // The normal session-loading effect handles missing or inaccessible
        // sessions. A transient status request must not interrupt the chat.
      }
      if (!disposed) timer = window.setTimeout(syncBackgroundRun, 2000);
    };
    void syncBackgroundRun();
    return () => {
      disposed = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [active, me, canTrackSession]);
  useLayoutEffect(() => {
    const previous = previousScroll.current;
    previousScroll.current = null;
    const container = messagesRef.current;
    if (container && previous) {
      container.scrollTo({
        top: previous.top + container.scrollHeight - previous.height,
        behavior: "instant",
      });
    }
  }, [historyStart]);
  useLayoutEffect(() => {
    if (!autoScrollRef.current) return;
    const frame = requestAnimationFrame(() => {
      const container = messagesRef.current;
      if (!container) return;
      container.scrollTo({
        top: container.scrollHeight,
        behavior: busy ? "auto" : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, busy]);
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "0px";
    textarea.style.height = `${Math.min(240, Math.max(58, textarea.scrollHeight))}px`;
    if (inputHighlightRef.current) {
      inputHighlightRef.current.scrollTop = textarea.scrollTop;
      inputHighlightRef.current.scrollLeft = textarea.scrollLeft;
    }
  }, [input]);
  function create() {
    if (!active) prepareForSessionSwitch();
    autoScrollRef.current = true;
    setShowScrollToBottom(false);
    navigateToSession("");
    setMessages([]);
    setInput("");
    setAttachmentWarning("");
    setAttachments([]);
    setPendingQuestion(null);
    setQuestionAnswers({});
    setCustomQuestionAnswers({});
    setError("");
    setShowSlashMenu(false);
    setShowModeMenu(false);
    setScheduledSessionTitle("");
    setSidebarView("home");
    setMobileSessionsOpen(false);
    requestAnimationFrame(() => textareaRef.current?.focus());
  }
  function createOrdinaryConversation() {
    if (!confirmDiscardWorkspaceFiles()) return;
    activeProjectIdForRequests = "";
    setActiveProjectId("");
    localStorage.removeItem("cloudink-project");
    setWorkspaceFiles([]);
    setWorkspaceDirectories([]);
    setWorkspaceFilesLoaded(false);
    setOpenWorkspaceFiles([]);
    setActiveWorkspacePath("");
    create();
  }
  function scrollMessagesToBottom() {
    const container = messagesRef.current;
    if (!container) return;
    autoScrollRef.current = true;
    setShowScrollToBottom(false);
    container.style.scrollBehavior = "auto";
    container.scrollTop = container.scrollHeight;
    window.setTimeout(() => {
      if (!container.isConnected) return;
      container.scrollTop = container.scrollHeight;
      container.style.removeProperty("scroll-behavior");
    }, 250);
  }
  async function uploadFiles(files: FileList | File[] | null) {
    if (!files?.length || uploading) return;
    setAttachmentWarning("");
    const selected = Array.from(files);
    const remaining = 10 - attachments.length;
    if (selected.length > remaining) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      setAttachmentWarning(
        `每条消息最多添加 10 个附件，还可添加 ${remaining} 个。本次选择了 ${selected.length} 个，均未上传，请重新选择。`,
      );
      return;
    }
    const oversized = selected.find((file) => file.size > MAX_UPLOAD_SIZE);
    if (oversized) {
      setError(`${oversized.name} 超过 500MB，无法上传`);
      return;
    }
    setUploading(true);
    setUploadTarget("composer");
    setUploadProgress(0);
    setUploadLabel(
      selected.length === 1 ? selected[0].name : `${selected.length} 个文件`,
    );
    setError("");
    try {
      const form = new FormData();
      selected.forEach((file) => form.append("files", file));
      const result = (await uploadForm(
        `${BASE_PATH}/api${scopedApiPath("/files")}`,
        form,
        setUploadProgress,
      )) as {
        files: Attachment[];
      };
      setAttachments((current) => [...current, ...result.files].slice(0, 10));
      if (workspaceFilesLoaded)
        setWorkspaceFiles((current) => [
          ...current,
          ...result.files.filter(
            (uploaded) => !current.some((file) => file.path === uploaded.path),
          ),
        ]);
    } catch (uploadError) {
      setError((uploadError as Error).message);
    } finally {
      setUploading(false);
      setUploadProgress(null);
      setUploadTarget(null);
      setUploadLabel("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }
  function containsDraggedFiles(event: React.DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }
  function onComposerDragEnter(event: React.DragEvent<HTMLFormElement>) {
    if (!containsDraggedFiles(event) || busy || uploading) return;
    event.preventDefault();
    fileDragDepthRef.current += 1;
    setDraggingFiles(true);
  }
  function onComposerDragLeave(event: React.DragEvent<HTMLFormElement>) {
    if (!containsDraggedFiles(event)) return;
    event.preventDefault();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (fileDragDepthRef.current === 0) setDraggingFiles(false);
  }
  function onComposerDrop(event: React.DragEvent<HTMLFormElement>) {
    if (!containsDraggedFiles(event)) return;
    event.preventDefault();
    fileDragDepthRef.current = 0;
    setDraggingFiles(false);
    if (!busy && !uploading) void uploadFiles(event.dataTransfer.files);
  }
  function focusComposerAt(position?: number) {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      const cursor = position ?? textarea.value.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  }
  async function copyResponse(content: string, messageId: string) {
    try {
      if (navigator.clipboard?.writeText)
        await navigator.clipboard.writeText(content);
      else {
        const copyTarget = document.createElement("textarea");
        copyTarget.value = content;
        copyTarget.style.position = "fixed";
        copyTarget.style.opacity = "0";
        document.body.appendChild(copyTarget);
        copyTarget.select();
        document.execCommand("copy");
        copyTarget.remove();
      }
      setCopiedMessageId(messageId);
      window.setTimeout(
        () =>
          setCopiedMessageId((current) =>
            current === messageId ? "" : current,
          ),
        1600,
      );
    } catch {
      setError("复制失败，请手动选择内容复制");
    }
  }
  function retryResponse(messageIndex: number) {
    if (busy || viewingForeignSession) return;
    const userMessage = messages
      .slice(0, messageIndex)
      .reverse()
      .find((message) => message.role === "user");
    if (!userMessage?.content.trim()) return;
    setInput(userMessage.content);
    autoScrollRef.current = true;
    requestAnimationFrame(() => composerFormRef.current?.requestSubmit());
  }
  function insertSlashCommand(command = "/") {
    let cursorPosition: number | undefined;
    setInput((current) => {
      let next: string;
      if (!current.trim()) next = command === "/" ? "/" : `${command} `;
      else if (/(^|\s)\/[^\s]*$/.test(current))
        next = current.replace(/(^|\s)\/[^\s]*$/, `$1${command} `);
      else next = `${current}${current.endsWith(" ") ? "" : " "}${command} `;
      cursorPosition = next.length;
      return next;
    });
    setShowSlashMenu(false);
    focusComposerAt(cursorPosition);
  }
  async function loadWorkspaceFiles(force = false, silent = false) {
    if (
      (!force && workspaceFilesLoaded && !silent) ||
      workspaceFilesRequestRef.current
    )
      return;
    workspaceFilesRequestRef.current = true;
    if (!silent) setWorkspaceFilesLoading(true);
    try {
      const publicationsRequest = silent
        ? null
        : (
            api("/workspace/publications", undefined, false) as Promise<{
              pages: PublishedPage[];
            }>
          ).catch(() => null);
      const version =
        force || !workspaceFilesLoaded ? "" : workspaceFilesVersionRef.current;
      const result = (await api(
        `/workspace/files${version ? `?version=${encodeURIComponent(version)}` : ""}`,
        undefined,
        false,
      )) as {
        changed: boolean;
        version: string;
        files?: WorkspaceFile[];
        directories?: string[];
      };
      workspaceFilesVersionRef.current = result.version || "";
      if (result.changed && result.files) {
        setWorkspaceFiles(result.files);
        setWorkspaceDirectories(result.directories || []);
        void refreshOpenWorkspaceFiles(result.files, force);
      }
      setWorkspaceFilesLoaded(true);
      void publicationsRequest?.then((publications) => {
        if (!publications) return;
        setPublishedPages(
          Object.fromEntries(
            publications.pages.map((page) => [page.file_path, page.url]),
          ),
        );
      });
    } catch (loadError) {
      if (!silent) setError((loadError as Error).message);
    } finally {
      workspaceFilesRequestRef.current = false;
      if (!silent) setWorkspaceFilesLoading(false);
    }
  }
  function showWorkspaceFiles() {
    setSidebarView("files");
    setSidebarCollapsed(false);
    void loadWorkspaceFiles(false, true);
    // Give the small directory response and React paint priority. The heavier
    // CodeMirror chunk can warm in the background after the sidebar is ready.
    window.setTimeout(() => void loadWorkspaceEditor(), 600);
  }
  async function refreshWorkspaceFiles() {
    setWorkspaceFilesLoaded(false);
    await loadWorkspaceFiles(true);
  }
  function confirmDiscardWorkspaceFiles() {
    return (
      !openWorkspaceFilesRef.current.some(
        (file) => file.content !== file.savedContent,
      ) || window.confirm("有文件尚未保存，仍要离开并丢弃修改吗？")
    );
  }
  async function refreshOpenWorkspaceFiles(
    listed: WorkspaceFile[],
    force: boolean,
  ) {
    const previous = new Map(workspaceFiles.map((file) => [file.path, file]));
    const latest = new Map(listed.map((file) => [file.path, file]));
    await Promise.all(
      openWorkspaceFilesRef.current.map(async (snapshot) => {
        if (
          snapshot.loading ||
          snapshot.error ||
          isWorkspaceImage(snapshot.path) ||
          workspaceSavesRef.current.has(snapshot.path)
        )
          return;
        const before = previous.get(snapshot.path),
          after = latest.get(snapshot.path);
        if (
          !force &&
          before?.modifiedAt === after?.modifiedAt &&
          before?.size === after?.size
        )
          return;
        try {
          const loaded = (await api(
            `/workspace/file?path=${encodeURIComponent(snapshot.path)}`,
            undefined,
            false,
          )) as WorkspaceFile & { content: string; version: string };
          setOpenWorkspaceFiles((current) =>
            current.map((file) => {
              if (
                file.path !== snapshot.path ||
                file.version !== snapshot.version ||
                workspaceSavesRef.current.has(file.path)
              )
                return file;
              if (loaded.version === file.version) return file;
              return file.content !== file.savedContent
                ? { ...file, externalChange: true }
                : {
                    ...file,
                    ...loaded,
                    savedContent: loaded.content,
                    externalChange: false,
                  };
            }),
          );
        } catch {
          setOpenWorkspaceFiles((current) =>
            current.map((file) =>
              file.path === snapshot.path
                ? { ...file, externalChange: true }
                : file,
            ),
          );
        }
      }),
    );
  }
  async function reloadWorkspaceFile(filePath: string) {
    const file = openWorkspaceFilesRef.current.find(
      (file) => file.path === filePath,
    );
    if (
      !file ||
      (file.content !== file.savedContent &&
        !window.confirm("重新读取会丢弃此文件的本地修改，继续吗？"))
    )
      return;
    try {
      const loaded = (await api(
        `/workspace/file?path=${encodeURIComponent(filePath)}`,
        undefined,
        false,
      )) as WorkspaceFile & { content: string; version: string };
      setOpenWorkspaceFiles((current) =>
        current.map((item) =>
          item === file
            ? {
                ...item,
                ...loaded,
                savedContent: loaded.content,
                externalChange: false,
              }
            : item,
        ),
      );
    } catch (error) {
      setError((error as Error).message);
    }
  }
  async function createWorkspaceEntry(name: string) {
    const pending = pendingWorkspaceEntry;
    const normalizedName = name.trim();
    if (!pending) return;
    if (!normalizedName) {
      setWorkspaceNameError("名称不能为空");
      return;
    }
    setWorkspaceNameSaving(true);
    setWorkspaceNameError("");
    try {
      await api(
        "/workspace/entry",
        {
          method: "POST",
          body: JSON.stringify({
            path: pending.directory
              ? `${pending.directory}/${normalizedName}`
              : normalizedName,
            kind: pending.kind,
          }),
        },
        false,
      );
      setPendingWorkspaceEntry(null);
      await refreshWorkspaceFiles();
    } catch (entryError) {
      setWorkspaceNameError((entryError as Error).message);
    } finally {
      setWorkspaceNameSaving(false);
    }
  }
  function beginWorkspaceRename(target: WorkspaceRenameTarget) {
    setPendingWorkspaceEntry(null);
    setWorkspaceNameError("");
    setWorkspaceRenameError("");
    setPendingWorkspaceRename(target);
  }
  async function renameWorkspaceFile(name: string) {
    const target = pendingWorkspaceRename;
    const normalizedName = name.trim();
    if (!target) return;
    if (!normalizedName) {
      setWorkspaceRenameError("名称不能为空");
      return;
    }
    if (normalizedName === target.name) {
      setPendingWorkspaceRename(null);
      setWorkspaceRenameError("");
      return;
    }
    if (workspaceRenameSaving) return;
    setWorkspaceRenameSaving(true);
    setWorkspaceRenameError("");
    try {
      const result = (await api(
        "/workspace/rename",
        {
          method: "POST",
          body: JSON.stringify({
            path: target.path,
            name: normalizedName,
            kind: target.kind,
          }),
        },
        false,
      )) as { path: string; name: string };
      const renamedPath = (filePath: string) =>
        filePath === target.path ||
        (target.kind === "folder" && filePath.startsWith(`${target.path}/`))
          ? result.path + filePath.slice(target.path.length)
          : filePath;
      setOpenWorkspaceFiles((current) =>
        current.map((file) => ({
          ...file,
          path: renamedPath(file.path),
          name: renamedPath(file.path).split("/").pop()!,
        })),
      );
      setActiveWorkspacePath((current) => renamedPath(current));
      setFileClipboard((current) =>
        current
          ? {
              ...current,
              file: { ...current.file, path: renamedPath(current.file.path) },
            }
          : current,
      );
      setPendingWorkspaceRename(null);
      await refreshWorkspaceFiles();
    } catch (renameError) {
      const message = (renameError as Error).message;
      setWorkspaceRenameError(
        /failed to fetch|networkerror|load failed/i.test(message)
          ? `无法连接 ${window.location.origin}，请刷新页面后重试`
          : message,
      );
    } finally {
      setWorkspaceRenameSaving(false);
    }
  }
  async function deleteWorkspaceEntry(target: {
    path: string;
    kind: "file" | "folder";
  }) {
    const affected = (file: OpenWorkspaceFile) =>
      file.path === target.path ||
      (target.kind === "folder" && file.path.startsWith(`${target.path}/`));
    if (
      openWorkspaceFilesRef.current.some(
        (file) => affected(file) && workspaceSavesRef.current.has(file.path),
      )
    ) {
      setError("文件正在保存，请稍后再删除");
      return;
    }
    if (
      openWorkspaceFilesRef.current.some(
        (file) => affected(file) && file.content !== file.savedContent,
      ) &&
      !window.confirm("此条目包含未保存的修改，仍要删除并丢弃修改吗？")
    )
      return;
    try {
      await api(
        `/workspace/entry?path=${encodeURIComponent(target.path)}`,
        {
          method: "DELETE",
        },
        false,
      );
      const remaining = openWorkspaceFiles.filter(
        (item) =>
          item.path !== target.path &&
          !(
            target.kind === "folder" && item.path.startsWith(`${target.path}/`)
          ),
      );
      setOpenWorkspaceFiles(remaining);
      if (
        activeWorkspacePath === target.path ||
        (target.kind === "folder" &&
          activeWorkspacePath.startsWith(`${target.path}/`))
      )
        setActiveWorkspacePath(remaining[0]?.path || "");
      if (
        fileClipboard?.file.path === target.path ||
        (target.kind === "folder" &&
          fileClipboard?.file.path.startsWith(`${target.path}/`))
      )
        setFileClipboard(null);
      await refreshWorkspaceFiles();
    } catch (deleteError) {
      setError((deleteError as Error).message);
    }
  }
  async function copyText(value: string) {
    if (navigator.clipboard?.writeText)
      return navigator.clipboard.writeText(value);
    const copyTarget = document.createElement("textarea");
    copyTarget.value = value;
    copyTarget.style.position = "fixed";
    copyTarget.style.opacity = "0";
    document.body.appendChild(copyTarget);
    copyTarget.select();
    document.execCommand("copy");
    copyTarget.remove();
  }
  function showWorkspaceNotice(message: string) {
    setWorkspaceNotice(message);
    window.setTimeout(
      () =>
        setWorkspaceNotice((current) => (current === message ? "" : current)),
      2600,
    );
  }
  async function publishWorkspacePage(target: PublishableWorkspaceEntry) {
    try {
      const result = (await api(
        "/workspace/publish",
        {
          method: "POST",
          body: JSON.stringify(target),
        },
        false,
      )) as { path: string; url: string };
      setPublishedPages((current) => ({
        ...current,
        [result.path]: result.url,
      }));
      try {
        await copyText(`${window.location.origin}${result.url}`);
        showWorkspaceNotice("发布成功，公开链接已复制到剪贴板");
      } catch {
        showWorkspaceNotice("发布成功，可从右键菜单复制或打开公开链接");
      }
    } catch (publishError) {
      setError(`发布失败：${(publishError as Error).message}`);
    }
  }
  async function copyPublishedPageLink(target: { path: string }) {
    const url = publishedPages[target.path];
    if (!url) return;
    try {
      await copyText(`${window.location.origin}${url}`);
      showWorkspaceNotice("公开链接已复制到剪贴板");
    } catch {
      setError("复制失败，请手动打开链接后复制地址");
    }
  }
  async function unpublishWorkspacePage(target: { path: string }) {
    try {
      await api(
        `/workspace/publish?path=${encodeURIComponent(target.path)}`,
        {
          method: "DELETE",
        },
        false,
      );
      setPublishedPages((current) => {
        const next = { ...current };
        delete next[target.path];
        return next;
      });
      showWorkspaceNotice("已取消发布，原公开链接不再可访问");
    } catch (publishError) {
      setError(`取消发布失败：${(publishError as Error).message}`);
    }
  }
  async function pasteWorkspaceFile(directory = "") {
    if (!fileClipboard) return;
    try {
      const result = (await api(
        "/workspace/paste",
        {
          method: "POST",
          body: JSON.stringify({
            source: fileClipboard.file.path,
            directory,
            operation: fileClipboard.operation,
          }),
        },
        false,
      )) as { path: string; source: string; operation: "copy" | "cut" };
      if (fileClipboard.operation === "cut") {
        setOpenWorkspaceFiles((current) =>
          current.map((file) =>
            file.path === result.source
              ? {
                  ...file,
                  path: result.path,
                  name: result.path.split("/").pop() || file.name,
                }
              : file,
          ),
        );
        if (activeWorkspacePath === result.source)
          setActiveWorkspacePath(result.path);
        setFileClipboard(null);
      }
      await refreshWorkspaceFiles();
    } catch (pasteError) {
      setError((pasteError as Error).message);
    }
  }
  async function uploadWorkspaceFiles(
    files: FileList | File[] | null,
    directory = "",
  ) {
    if (!files?.length || uploading) return;
    const selected = Array.from(files).slice(0, 10);
    const oversized = selected.find((file) => file.size > MAX_UPLOAD_SIZE);
    if (oversized) return setError(`${oversized.name} 超过 500MB，无法上传`);
    setUploading(true);
    setUploadTarget("workspace");
    setUploadProgress(0);
    setUploadLabel(
      selected.length === 1 ? selected[0].name : `${selected.length} 个文件`,
    );
    try {
      const form = new FormData();
      selected.forEach((file) => form.append("files", file));
      await uploadForm(
        `${BASE_PATH}/api/files?directory=${encodeURIComponent(directory)}`,
        form,
        setUploadProgress,
      );
      await refreshWorkspaceFiles();
    } catch (uploadError) {
      setError((uploadError as Error).message);
    } finally {
      setUploading(false);
      setUploadProgress(null);
      setUploadTarget(null);
      setUploadLabel("");
      if (workspaceFileInputRef.current)
        workspaceFileInputRef.current.value = "";
      setDraggingWorkspaceFiles(false);
      setWorkspaceDropDirectory(null);
    }
  }
  async function openWorkspaceFile(file: WorkspaceFile) {
    void loadWorkspaceEditor();
    setMobileSessionsOpen(false);
    setActiveWorkspacePath(file.path);
    if (openWorkspaceFiles.some((openFile) => openFile.path === file.path))
      return;
    setOpenWorkspaceFiles((current) => [
      ...current,
      {
        ...file,
        content: "",
        savedContent: "",
        loading: !isWorkspaceImage(file.path),
      },
    ]);
    if (isWorkspaceImage(file.path)) return;
    try {
      const loaded = (await api(
        `/workspace/file?path=${encodeURIComponent(file.path)}`,
        undefined,
        false,
      )) as WorkspaceFile & { content: string };
      setOpenWorkspaceFiles((current) =>
        current.map((openFile) =>
          openFile.path === file.path
            ? {
                ...openFile,
                ...loaded,
                savedContent: loaded.content,
                loading: false,
              }
            : openFile,
        ),
      );
    } catch (openError) {
      setOpenWorkspaceFiles((current) =>
        current.map((openFile) =>
          openFile.path === file.path
            ? {
                ...openFile,
                loading: false,
                error: (openError as Error).message,
              }
            : openFile,
        ),
      );
    }
  }
  function openWorkspacePath(filePath: string) {
    const file = workspaceFiles.find((item) => item.path === filePath);
    void openWorkspaceFile(
      file || {
        name: filePath.split("/").pop() || filePath,
        path: filePath,
        size: 0,
      },
    );
  }
  function updateWorkspaceFile(filePath: string, content: string) {
    setOpenWorkspaceFiles((current) =>
      current.map((file) =>
        file.path === filePath ? { ...file, content } : file,
      ),
    );
  }
  async function saveWorkspaceFile(filePath: string) {
    const file = openWorkspaceFilesRef.current.find(
      (item) => item.path === filePath,
    );
    if (!file || file.loading || file.error) return;
    if (workspaceSavesRef.current.has(filePath)) return;
    workspaceSavesRef.current.add(filePath);
    setSavingWorkspacePath(filePath);
    try {
      const result = (await api(
        "/workspace/file",
        {
          method: "PUT",
          body: JSON.stringify({
            path: file.path,
            content: file.content,
            version: file.version,
          }),
        },
        false,
      )) as { size: number; version: string };
      setOpenWorkspaceFiles((current) =>
        current.map((item) =>
          item.path === filePath
            ? {
                ...item,
                size: result.size,
                savedContent: file.content,
                version: result.version,
                externalChange: false,
              }
            : item,
        ),
      );
      setWorkspaceFiles((current) =>
        current.map((item) =>
          item.path === filePath ? { ...item, size: result.size } : item,
        ),
      );
    } catch (saveError) {
      setError((saveError as Error).message);
      if ((saveError as Error).message.includes("外部修改"))
        setOpenWorkspaceFiles((current) =>
          current.map((file) =>
            file.path === filePath ? { ...file, externalChange: true } : file,
          ),
        );
    } finally {
      workspaceSavesRef.current.delete(filePath);
      setSavingWorkspacePath((current) =>
        current === filePath ? "" : current,
      );
    }
  }
  function closeWorkspaceFile(filePath: string) {
    const index = openWorkspaceFiles.findIndex(
      (file) => file.path === filePath,
    );
    if (index < 0) return;
    if (workspaceSavesRef.current.has(filePath)) {
      setError("文件正在保存，请稍后再关闭");
      return;
    }
    const file = openWorkspaceFiles[index];
    if (
      file.content !== file.savedContent &&
      !window.confirm(`${file.name} 有未保存的修改，仍要关闭吗？`)
    )
      return;
    const remaining = openWorkspaceFiles.filter(
      (openFile) => openFile.path !== filePath,
    );
    setOpenWorkspaceFiles(remaining);
    if (activeWorkspacePath === filePath)
      setActiveWorkspacePath(
        remaining[Math.min(index, remaining.length - 1)]?.path || "",
      );
  }
  function insertFileMention(file: WorkspaceFile) {
    const mention = file.path.includes(" ")
      ? `@"${file.path}"`
      : `@${file.path}`;
    let cursorPosition: number | undefined;
    setInput((current) => {
      const next = /(^|\s)@[^\s@]*$/.test(current)
        ? current.replace(/(^|\s)@[^\s@]*$/, `$1${mention} `)
        : `${current}${current && !current.endsWith(" ") ? " " : ""}${mention} `;
      cursorPosition = next.length;
      return next;
    });
    setShowMentionMenu(false);
    focusComposerAt(cursorPosition);
  }
  async function send(e?: React.FormEvent, submittedAnswer?: string) {
    e?.preventDefault();
    if (viewingForeignSession) {
      setError("其他用户的历史会话为只读模式");
      return;
    }
    const text = submittedAnswer ?? input;
    if (
      (!text.trim() && !attachments.length) ||
      busy ||
      uploading ||
      sendInFlightRef.current
    )
      return;
    // React state updates are asynchronous. Lock synchronously before the
    // session-creation request so rapid Enter/click events cannot create and
    // run the same new conversation more than once.
    sendInFlightRef.current = true;
    runStateRevisionRef.current += 1;
    const answeredQuestionId = pendingQuestion?.toolUseId;
    if (answeredQuestionId) setSubmittingQuestionId(answeredQuestionId);
    const sentAttachments = attachments;
    setAttachmentWarning("");
    setAttachments([]);
    const userMessageId = localId("user");
    const assistantMessageId = localId("assistant");
    const requestController = new AbortController();
    responseAbortRef.current = requestController;
    const ownsResponse = () => responseAbortRef.current === requestController;
    autoScrollRef.current = true;
    if (submittedAnswer === undefined) setInput("");
    setBusy(true);
    setRunFailed(false);
    setError("");
    setMessages((v) => [
      ...v,
      {
        id: userMessageId,
        attachments: sentAttachments,
        role: "user",
        created_at: new Date().toISOString(),
        content: [
          text,
          ...sentAttachments.map((attachment) => `📎 ${attachment.name}`),
        ]
          .filter(Boolean)
          .join("\n"),
      },
      { id: assistantMessageId, role: "assistant", content: "" },
    ]);
    let id = active;
    let messageAccepted = false;
    try {
      if (!id) {
        const s = await api("/sessions", {
          method: "POST",
          signal: requestController.signal,
          body: JSON.stringify({
            backend: currentBackend,
            project_id: activeProjectIdForRequests,
          }),
        });
        if (!ownsResponse()) return;
        id = s.id;
        skipMessageLoadForRef.current = id;
        navigateToSession(id, false, true);
      }
      const r = await fetch(`${BASE_PATH}/api/sessions/${id}/messages`, {
        method: "POST",
        signal: requestController.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: text,
          mode,
          effort,
          backend: currentBackend,
          model: currentModel === "CLI default" ? undefined : currentModel,
          attachments: sentAttachments,
          questionId: answeredQuestionId,
        }),
      });
      if (!ownsResponse()) return;
      if (!r.ok) throw new Error((await r.json()).error);
      messageAccepted = true;
      if (answeredQuestionId) {
        setPendingQuestion((current) =>
          current?.toolUseId === answeredQuestionId ? null : current,
        );
        setQuestionAnswers({});
        setCustomQuestionAnswers({});
      }
      setSessions((current) =>
        current.map((session) =>
          session.id === id
            ? { ...session, running: true, unread: 0 }
            : session,
        ),
      );
      const reader = r.body!.getReader(),
        decoder = new TextDecoder();
      let buf = "";
      const handleEvent = (evt: {
        type: string;
        text?: string;
        activity?: Activity;
        error?: string;
        model?: string;
        question?: PendingQuestion;
        message?: Message;
        metrics?: ResponseMetrics;
      }) => {
        if (evt.type === "model" && evt.model) setCurrentModel(evt.model);
        if (evt.type === "question" && evt.question) {
          setPendingQuestion(evt.question);
          setQuestionAnswers({});
          setCustomQuestionAnswers({});
          setShowModeMenu(false);
          setShowSlashMenu(false);
          setShowMentionMenu(false);
        }
        if (evt.type === "metrics" && evt.metrics)
          setMessages((items) =>
            items.map((message) =>
              message.id === assistantMessageId
                ? { ...message, metrics: evt.metrics }
                : message,
            ),
          );
        if (evt.type === "delta" && evt.text)
          setMessages((items) =>
            items.map((message) =>
              message.id === assistantMessageId
                ? { ...message, content: message.content + evt.text }
                : message,
            ),
          );
        if (evt.type === "replace_answer")
          setMessages((items) =>
            items.map((message) =>
              message.id === assistantMessageId
                ? { ...message, content: evt.text || "" }
                : message,
            ),
          );
        if (evt.type === "activity" && evt.activity) {
          const incomingActivity = evt.activity;
          setMessages((items) => {
            if (incomingActivity.toolUseId) {
              const existingIndex = findActivityInCurrentTurn(
                items,
                incomingActivity.toolUseId,
                assistantMessageId,
              );
              if (existingIndex >= 0) {
                const next = [...items];
                next[existingIndex] = {
                  ...next[existingIndex],
                  content: JSON.stringify(incomingActivity),
                };
                return next;
              }
            }
            const assistantIndex = items.findIndex(
              (message) => message.id === assistantMessageId,
            );
            if (assistantIndex < 0) return items;
            return [
              ...items.slice(0, assistantIndex),
              {
                id: localId("activity"),
                role: "activity",
                content: JSON.stringify(incomingActivity),
              },
              ...items.slice(assistantIndex),
            ];
          });
        }
        if (evt.type === "interrupted" && evt.message) {
          const message = evt.message;
          setMessages((items) =>
            items.some((item) => item.id === message.id)
              ? items
              : [...items, message],
          );
        }
        if (evt.type === "error")
          throw new Error(evt.error || "CloudInk 请求失败");
      };
      while (true) {
        const { done, value } = await reader.read();
        if (!ownsResponse()) return;
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines)
          if (line.trim()) handleEvent(JSON.parse(line));
      }
      buf += decoder.decode();
      if (buf.trim()) handleEvent(JSON.parse(buf));
      setMessages((items) =>
        items.filter(
          (message) =>
            message.id !== assistantMessageId || Boolean(message.content),
        ),
      );
    } catch (e) {
      if (!ownsResponse()) return;
      if (!messageAccepted) {
        setMessages((items) =>
          items.filter(
            (message) =>
              message.id !== userMessageId && message.id !== assistantMessageId,
          ),
        );
        if (
          !requestController.signal.aborted &&
          responseAbortRef.current === requestController &&
          sessionIdFromLocation() === id
        ) {
          setAttachments(sentAttachments);
          if (submittedAnswer === undefined)
            setInput((current) => current || text);
        }
      }
      if (
        requestController.signal.aborted ||
        (e as Error).name === "AbortError"
      ) {
        setMessages((items) =>
          items.filter(
            (message) =>
              message.id !== assistantMessageId || Boolean(message.content),
          ),
        );
      } else {
        setRunFailed(messageAccepted);
        setError((e as Error).message);
      }
    } finally {
      const isCurrentResponse = () =>
        ownsResponse() && sessionIdFromLocation() === id;
      if (ownsResponse()) {
        setSubmittingQuestionId((current) =>
          current === answeredQuestionId ? null : current,
        );
      }
      if (id && isCurrentResponse()) await markSessionRead(id);
      if (isCurrentResponse()) await load().catch(() => undefined);
      if (id && isCurrentResponse()) {
        await api(`/sessions/${id}/messages?view=summary`)
          .then((items: Message[]) => {
            if (!isCurrentResponse()) return;
            messageCursorRef.current = Math.max(
              0,
              ...items.map(
                (message) => message.activityEnd || message.cursor || 0,
              ),
            );
            setMessages(mergeActivityMessages(items));
          })
          .catch(() => undefined);
      }
      if (responseAbortRef.current === requestController) {
        responseAbortRef.current = null;
        sendInFlightRef.current = false;
        if (sessionIdFromLocation() === id) setBusy(false);
      }
    }
  }
  async function stopResponse() {
    if (stoppingResponse) return;
    if (!active) {
      responseAbortRef.current?.abort();
      return;
    }
    const sessionId = active;
    const controller = responseAbortRef.current;
    runStateRevisionRef.current += 1;
    try {
      setStoppingResponse(true);
      const result = await api(`/sessions/${sessionId}/stop`, {
        method: "POST",
      });
      if (result?.stopping) return;
      if (sessionIdFromLocation() !== sessionId) return;
      if (responseAbortRef.current === controller) {
        controller?.abort();
        responseAbortRef.current = null;
        sendInFlightRef.current = false;
      }
      setBusy(false);
      await load().catch(() => undefined);
      const items = (await api(
        `/sessions/${sessionId}/messages?view=summary`,
      )) as Message[];
      if (sessionIdFromLocation() === sessionId)
        setMessages(mergeActivityMessages(items));
    } catch (stopError) {
      setError((stopError as Error).message);
    } finally {
      setStoppingResponse(false);
    }
  }
  if (me === undefined) return <div className="center">加载中…</div>;
  if (!me) return <Login appName={appName} onDone={() => location.reload()} />;
  function renderMessage(i: number) {
    const m = messages[i];
    if (m.role === "assistant" && !m.content) return null;
    const images = m.attachments?.filter((file) =>
      IMAGE_ATTACHMENT_PATTERN.test(file.name),
    );
    const messageKey = m.id || `${m.role}-${i}`;
    const streamingThisMessage =
      m.role === "assistant" && busy && i === messages.length - 1;
    return (
      <article className={m.role} key={m.id || i}>
        <div className="bubble">
          {images && images.length > 0 && (
            <div className="message-images">
              {images.map((file, index) => (
                <img
                  key={index}
                  src={workspacePreviewUrl(
                    file.previewPath,
                    viewingForeignSession ? activeSession?.username : "",
                  )}
                  alt={file.name}
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.hidden = true;
                  }}
                />
              ))}
            </div>
          )}
          {m.role === "assistant" ? (
            <ReactMarkdown
              streaming={busy && i === messages.length - 1}
              workspacePaths={workspacePaths}
              onOpenWorkspaceFile={openWorkspacePath}
            >
              {m.content}
            </ReactMarkdown>
          ) : (
            <WorkspaceMentionText
              workspacePaths={workspacePaths}
              onOpenWorkspaceFile={openWorkspacePath}
            >
              {m.content}
            </WorkspaceMentionText>
          )}
          {m.role === "assistant" && m.content && !streamingThisMessage && (
            <div className="response-actions" aria-label="回复操作">
              <button
                type="button"
                title="复制回复"
                aria-label="复制回复"
                onClick={() => void copyResponse(m.content, messageKey)}
              >
                <LegacyIcon
                  icon={
                    copiedMessageId === messageKey ? legacyCheck : legacyCopy
                  }
                />
              </button>
              <button
                type="button"
                title="重试此问题"
                aria-label="重试此问题"
                disabled={busy || viewingForeignSession}
                onClick={() => retryResponse(i)}
              >
                <LegacyIcon icon={legacyRetry} />
              </button>
              {m.created_at && <MessageTime value={m.created_at} />}
            </div>
          )}
        </div>
        {m.role === "user" && (
          <div className="response-actions user-message-actions">
            <button
              type="button"
              title="复制消息"
              aria-label="复制消息"
              onClick={() => void copyResponse(m.content, messageKey)}
            >
              <LegacyIcon
                icon={copiedMessageId === messageKey ? legacyCheck : legacyCopy}
              />
            </button>
            {m.created_at && <MessageTime value={m.created_at} />}
          </div>
        )}
      </article>
    );
  }
  const userInitial =
    Array.from(me.username.trim())[0]?.toLocaleUpperCase() || "U";
  const selectSession = (session: Session) => {
    autoScrollRef.current = true;
    const projectId = session.project_id || "";
    if (projectId !== activeProjectIdForRequests) {
      if (!confirmDiscardWorkspaceFiles()) return;
      activeProjectIdForRequests = projectId;
      setActiveProjectId(projectId);
      if (projectId) localStorage.setItem("cloudink-project", projectId);
      else localStorage.removeItem("cloudink-project");
      setWorkspaceFiles([]);
      setWorkspaceDirectories([]);
      setWorkspaceFilesLoaded(false);
      setOpenWorkspaceFiles([]);
      setActiveWorkspacePath("");
    }
    navigateToSession(session.id);
    setMobileSessionsOpen(false);
  };
  const renderSession = (session: Session, section: "project" | "recent") => {
    const menuId = `${section}-${session.id}`;
    const owned = session.username === me.username;
    return (
      <div
        className={"session " + (session.id === active ? "active" : "")}
        key={session.id}
        data-session-menu={menuId}
        onClick={(event) => {
          if ((event.target as Element).closest("button")) return;
          selectSession(session);
        }}
      >
        {session.running ? (
          <span
            className="session-status-indicator running"
            title="Agent 正在运行"
            aria-label="Agent 正在运行"
          />
        ) : session.unread ? (
          <span
            className="session-status-indicator unread"
            title="Agent 已回复，尚未阅读"
            aria-label="Agent 已回复，尚未阅读"
          />
        ) : null}
        <a
          className="session-link"
          href={`${BASE_PATH}/sessions/${encodeURIComponent(session.id)}`}
          onClick={(event) => {
            event.preventDefault();
            // The row owns navigation so its padding and title are one target.
          }}
        >
          {session.title}
        </a>
        {owned && (
          <span className="session-actions">
            <button
              type="button"
              className="session-action session-more-button"
              aria-label={`${session.title} 会话操作`}
              title="会话操作"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                const menuHeight = 146;
                const top =
                  rect.bottom + menuHeight + 6 <= window.innerHeight
                    ? rect.bottom + 4
                    : Math.max(8, rect.top - menuHeight - 4);
                setProjectSubmenuOpen(false);
                setSessionMenuPosition({
                  top,
                  left: Math.max(
                    8,
                    Math.min(rect.right - 142, window.innerWidth - 150),
                  ),
                });
                setSessionMenuId((current) =>
                  current === menuId ? "" : menuId,
                );
              }}
            >
              <MoreHorizontal aria-hidden="true" />
            </button>
            {sessionMenuId === menuId && (
              <span
                className="session-actions-menu"
                style={sessionMenuPosition}
                onClick={(event) => event.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuId("");
                    setEditingSession(session);
                    setEditingSessionTitle(session.title);
                  }}
                >
                  <AppIcon icon={faPenToSquare} />
                  重命名
                </button>
                <button
                  type="button"
                  disabled={favoriteUpdatingId === session.id}
                  onClick={() => void toggleSessionFavorite(session)}
                >
                  <AppIcon icon={faStar} />
                  {session.favorite ? "取消收藏" : "收藏"}
                </button>
                <span
                  className="session-move-item"
                  onPointerEnter={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    const top = Math.max(8, rect.top - 5);
                    setSessionSubmenuPosition({
                      top,
                      left: Math.max(
                        8,
                        Math.min(rect.right - 1, window.innerWidth - 168),
                      ),
                      maxHeight: Math.max(80, window.innerHeight - top - 8),
                    });
                  }}
                  onFocus={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    const top = Math.max(8, rect.top - 5);
                    setSessionSubmenuPosition({
                      top,
                      left: Math.max(
                        8,
                        Math.min(rect.right - 1, window.innerWidth - 168),
                      ),
                      maxHeight: Math.max(80, window.innerHeight - top - 8),
                    });
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setProjectSubmenuOpen(true)}
                  >
                    <AppIcon icon={faFolder} />
                    移至项目
                    <ChevronRight aria-hidden="true" />
                  </button>
                  <span
                    className={`session-project-submenu${projectSubmenuOpen ? " open" : ""}`}
                    style={sessionSubmenuPosition}
                  >
                    <button
                      type="button"
                      className={!session.project_id ? "active" : ""}
                      onClick={() => void moveSessionToProject(session, null)}
                    >
                      无项目
                    </button>
                    {projects.map((project) => (
                      <button
                        type="button"
                        className={
                          session.project_id === project.id ? "active" : ""
                        }
                        key={project.id}
                        onClick={() =>
                          void moveSessionToProject(session, project.id)
                        }
                      >
                        {project.name}
                      </button>
                    ))}
                  </span>
                </span>
                <button
                  type="button"
                  className="danger"
                  onClick={() => void deleteSession(session)}
                >
                  <AppIcon icon={faTrashCan} />
                  删除
                </button>
              </span>
            )}
          </span>
        )}
      </div>
    );
  };
  return (
    <div
      className={`shell${sidebarCollapsed ? " sidebar-collapsed" : ""}${openWorkspaceFiles.length ? " workspace-open" : ""}`}
      style={
        {
          "--sidebar-width": `${sidebarWidth}px`,
          "--workspace-width": `${workspaceWidth}px`,
        } as React.CSSProperties
      }
    >
      {mobileSessionsOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="关闭历史会话"
          onClick={() => setMobileSessionsOpen(false)}
        />
      )}
      <aside className={mobileSessionsOpen ? "mobile-open" : ""}>
        <div className="sidebar-heading">
          <div className="brand sidebar-brand" title={appName}>
            <span className="sidebar-brand-mark" aria-hidden="true">
              <Sparkles />
            </span>
            <span className="sidebar-brand-name">{appName}</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse"
            title={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
            aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          >
            <AppIcon icon={sidebarCollapsed ? faAnglesRight : faAnglesLeft} />
          </button>
          <button
            type="button"
            className="sidebar-close"
            aria-label="关闭历史会话"
            onClick={() => setMobileSessionsOpen(false)}
          >
            <AppIcon icon={faXmark} />
          </button>
        </div>
        <div className="sidebar-content">
          <div className="sidebar-tabs" role="tablist" aria-label="侧栏内容">
            <button
              type="button"
              role="tab"
              aria-selected={sidebarView === "home"}
              className={sidebarView === "home" ? "active" : ""}
              title="首页"
              onClick={() => {
                setSidebarView("home");
                setSidebarCollapsed(false);
              }}
            >
              <AppIcon icon={faHouse} />
              <span className="sidebar-tab-label">首页</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarView === "schedules"}
              className={sidebarView === "schedules" ? "active" : ""}
              title="定时任务"
              onClick={() => {
                setSidebarView("schedules");
                setSidebarCollapsed(false);
                setMobileSessionsOpen(false);
              }}
            >
              <AppIcon icon={faClock} />
              <span className="sidebar-tab-label">定时任务</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sidebarView === "files"}
              className={sidebarView === "files" ? "active" : ""}
              title="文件"
              onPointerEnter={() => void loadWorkspaceEditor()}
              onClick={showWorkspaceFiles}
            >
              <AppIcon icon={faFolderTree} />
              <span className="sidebar-tab-label">文件</span>
            </button>
          </div>
          <div className="sidebar-primary">
            {sidebarView === "home" ? (
              <>
                <button
                  className="new"
                  title="新对话"
                  onClick={createOrdinaryConversation}
                >
                  <span className="new-icon" aria-hidden="true">
                    <AppIcon icon={faPenToSquare} />
                  </span>
                  <span className="new-label">新对话</span>
                </button>
                <section className="projects-sidebar" role="tabpanel">
                  <div className="projects-sidebar-heading">
                    <button
                      type="button"
                      className="project-list-toggle"
                      aria-expanded={projectListExpanded}
                      onClick={() =>
                        setProjectListExpanded((expanded) => !expanded)
                      }
                    >
                      <b>项目</b>
                      <ChevronRight
                        className={projectListExpanded ? "expanded" : ""}
                        aria-hidden="true"
                      />
                    </button>
                    <div className="projects-heading-actions">
                      <button
                        type="button"
                        aria-label="创建项目"
                        title="创建项目"
                        onClick={() => void openProjectCreate()}
                      >
                        <Plus aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {showProjectCreate && (
                    <div
                      className="project-modal-backdrop"
                      role="presentation"
                      onMouseDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        setShowProjectCreate(false);
                        setNewProjectName("");
                      }}
                    >
                      <form
                        className="project-create-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="project-create-title"
                        onSubmit={createProject}
                      >
                        <header>
                          <div>
                            <b id="project-create-title">
                              {editingProject ? "编辑项目" : "创建项目"}
                            </b>
                            <small>
                              {editingProject
                                ? "修改项目名称或绑定的目录路径"
                                : "选择已有目录，或输入新路径自动创建目录"}
                            </small>
                          </div>
                          <button
                            type="button"
                            aria-label="关闭"
                            onClick={() => {
                              setShowProjectCreate(false);
                              setNewProjectName("");
                              setEditingProject(null);
                            }}
                          >
                            <AppIcon icon={faXmark} />
                          </button>
                        </header>
                        <label>
                          <span>项目名称</span>
                          <input
                            autoFocus
                            value={newProjectName}
                            maxLength={60}
                            placeholder="例如：推荐算法平台"
                            onChange={(event) => {
                              const nextName = event.target.value;
                              if (
                                !editingProject &&
                                (!projectSourceDirectory ||
                                  projectSourceDirectory ===
                                    defaultProjectDirectory(
                                      me.username,
                                      newProjectName,
                                    ))
                              )
                                setProjectSourceDirectory(
                                  defaultProjectDirectory(
                                    me.username,
                                    nextName,
                                  ),
                                );
                              setNewProjectName(nextName);
                            }}
                          />
                        </label>
                        <div className="project-directory-field">
                          <span>项目目录路径</span>
                          <div className="project-directory-input">
                            <input
                              required
                              aria-label="项目目录路径"
                              value={projectSourceDirectory}
                              disabled={projectSourcesLoading}
                              maxLength={500}
                              placeholder={
                                projectSourcesLoading
                                  ? "正在读取目录…"
                                  : `例如：/${me.username}/my-project`
                              }
                              onFocus={() => setProjectDirectoryMenuOpen(true)}
                              onBlur={() =>
                                window.setTimeout(
                                  () => setProjectDirectoryMenuOpen(false),
                                  120,
                                )
                              }
                              onChange={(event) => {
                                setProjectSourceDirectory(event.target.value);
                                setProjectDirectoryMenuOpen(true);
                              }}
                            />
                            <button
                              type="button"
                              aria-label="选择项目目录"
                              aria-expanded={projectDirectoryMenuOpen}
                              disabled={projectSourcesLoading}
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() =>
                                setProjectDirectoryMenuOpen((open) => !open)
                              }
                            >
                              <ChevronDown aria-hidden="true" />
                            </button>
                          </div>
                          {projectDirectoryMenuOpen &&
                            !projectSourcesLoading && (
                              <div
                                className="project-directory-menu"
                                role="listbox"
                              >
                                {projectSourceDirectories.map((directory) => (
                                  <button
                                    type="button"
                                    role="option"
                                    aria-selected={
                                      directory === projectSourceDirectory
                                    }
                                    key={directory}
                                    onMouseDown={(event) =>
                                      event.preventDefault()
                                    }
                                    onClick={() => {
                                      setProjectSourceDirectory(directory);
                                      setProjectDirectoryMenuOpen(false);
                                    }}
                                  >
                                    <AppIcon icon={faFolder} />
                                    <span>{directory}</span>
                                  </button>
                                ))}
                                {!projectSourceDirectories.length && (
                                  <div className="project-directory-menu-empty">
                                    暂无已有目录，可直接输入新路径
                                  </div>
                                )}
                              </div>
                            )}
                          <small>
                            {editingProject
                              ? "当前项目直接使用此目录；修改后会切换到新的目录路径"
                              : "可选择已有目录，也可输入不存在的相对路径并自动创建"}
                          </small>
                        </div>
                        <footer>
                          <button
                            type="button"
                            onClick={() => {
                              setShowProjectCreate(false);
                              setNewProjectName("");
                              setEditingProject(null);
                            }}
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="primary"
                            disabled={
                              !newProjectName.trim() ||
                              !projectSourceDirectory.trim() ||
                              projectCreating
                            }
                          >
                            {projectCreating
                              ? "保存中…"
                              : editingProject
                                ? "保存"
                                : "创建项目"}
                          </button>
                        </footer>
                      </form>
                    </div>
                  )}
                  <div className="project-list">
                    {projectListExpanded && (
                      <div className="project-groups">
                        {projects.map((project) => {
                          const projectSessions = sessions.filter(
                            (session) => session.project_id === project.id,
                          );
                          return (
                            <div className="project-group" key={project.id}>
                              <div
                                className="project-group-row"
                                data-project-menu={project.id}
                              >
                                <button
                                  type="button"
                                  className="project-group-heading"
                                  aria-expanded={expandedProjectIds.has(
                                    project.id,
                                  )}
                                  onClick={() =>
                                    setExpandedProjectIds((current) => {
                                      const next = new Set(current);
                                      if (next.has(project.id))
                                        next.delete(project.id);
                                      else next.add(project.id);
                                      return next;
                                    })
                                  }
                                >
                                  <AppIcon
                                    className="project-folder-icon"
                                    icon={
                                      expandedProjectIds.has(project.id)
                                        ? faFolderOpen
                                        : faFolder
                                    }
                                    aria-hidden="true"
                                  />
                                  <span>{project.name}</span>
                                </button>
                                <button
                                  type="button"
                                  className="project-more-button"
                                  aria-label={`${project.name} 项目操作`}
                                  title="项目操作"
                                  onClick={() =>
                                    setProjectMenuId((current) =>
                                      current === project.id ? "" : project.id,
                                    )
                                  }
                                >
                                  <MoreHorizontal aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="project-new-chat-button"
                                  aria-label={`在 ${project.name} 中新建对话`}
                                  title="在项目中创建对话"
                                  onClick={() =>
                                    createProjectConversation(project)
                                  }
                                >
                                  <AppIcon icon={faCommentMedical} />
                                </button>
                                {projectMenuId === project.id && (
                                  <div className="project-actions-menu">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void toggleProjectFavorite(project)
                                      }
                                    >
                                      <AppIcon icon={faStar} />
                                      {project.favorite ? "取消置顶" : "置顶"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void openProjectEdit(project)
                                      }
                                    >
                                      <AppIcon icon={faPenToSquare} />
                                      编辑
                                    </button>
                                    <button
                                      type="button"
                                      className="danger"
                                      onClick={() => {
                                        setProjectMenuId("");
                                        setDeletingProject(project);
                                      }}
                                    >
                                      <AppIcon icon={faTrashCan} />
                                      删除
                                    </button>
                                  </div>
                                )}
                              </div>
                              {expandedProjectIds.has(project.id) &&
                                projectSessions.length > 0 && (
                                  <div className="project-session-list">
                                    {projectSessions.map((session) =>
                                      renderSession(session, "project"),
                                    )}
                                  </div>
                                )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="recent-section-heading">
                      <button type="button" onClick={selectOrdinaryChats}>
                        最近
                      </button>
                    </div>
                    <div className="recent-session-list">
                      {recentSessions.map((session) =>
                        renderSession(session, "recent"),
                      )}
                    </div>
                  </div>
                  {deletingProject && (
                    <div className="project-modal-backdrop" role="presentation">
                      <section
                        className="project-delete-modal"
                        role="alertdialog"
                        aria-modal="true"
                      >
                        <b>删除项目“{deletingProject.name}”？</b>
                        <p>
                          仅删除项目记录，目录和文件会保留，历史会话仍可在“最近”中查看。
                        </p>
                        <footer>
                          <button
                            type="button"
                            onClick={() => setDeletingProject(null)}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void confirmDeleteProject()}
                          >
                            删除项目
                          </button>
                        </footer>
                      </section>
                    </div>
                  )}
                  {editingSession && (
                    <div className="project-modal-backdrop" role="presentation">
                      <form
                        className="session-rename-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="session-rename-title"
                        onSubmit={renameSession}
                      >
                        <b id="session-rename-title">重命名对话</b>
                        <input
                          autoFocus
                          maxLength={120}
                          value={editingSessionTitle}
                          onChange={(event) =>
                            setEditingSessionTitle(event.target.value)
                          }
                        />
                        <footer>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSession(null);
                              setEditingSessionTitle("");
                            }}
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="primary"
                            disabled={!editingSessionTitle.trim()}
                          >
                            保存
                          </button>
                        </footer>
                      </form>
                    </div>
                  )}
                </section>
              </>
            ) : sidebarView === "files" ? (
              <div
                className={`workspace-browser${draggingWorkspaceFiles ? " dragging-files" : ""}`}
                role="tabpanel"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setFileContextMenu({ x: event.clientX, y: event.clientY });
                }}
                onDragEnter={(event) => {
                  if (!Array.from(event.dataTransfer.types).includes("Files"))
                    return;
                  event.preventDefault();
                  setDraggingWorkspaceFiles(true);
                  setWorkspaceDropDirectory("");
                }}
                onDragOver={(event) => {
                  if (!Array.from(event.dataTransfer.types).includes("Files"))
                    return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "copy";
                  if (event.target === event.currentTarget)
                    setWorkspaceDropDirectory("");
                }}
                onDragLeave={(event) => {
                  if (
                    !event.currentTarget.contains(event.relatedTarget as Node)
                  ) {
                    setDraggingWorkspaceFiles(false);
                    setWorkspaceDropDirectory(null);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  void uploadWorkspaceFiles(
                    event.dataTransfer.files,
                    workspaceDropDirectory || "",
                  );
                }}
              >
                <input
                  ref={workspaceFileInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) =>
                    void uploadWorkspaceFiles(
                      event.target.files,
                      workspaceUploadDirectory,
                    )
                  }
                />
                <div className="workspace-browser-heading">
                  <span title={`${me.username} Workspace`}>
                    {me.username} Workspace
                  </span>
                  <button
                    type="button"
                    title="刷新文件目录"
                    aria-label="刷新文件目录"
                    onClick={() => {
                      void loadWorkspaceFiles(true);
                    }}
                  >
                    <AppIcon icon={faRotateRight} />
                  </button>
                </div>
                {uploadTarget === "workspace" && uploadProgress != null && (
                  <div className="workspace-upload-progress" role="status">
                    <span title={uploadLabel}>{uploadLabel}</span>
                    <b>{uploadProgress}%</b>
                    <div className="upload-progress-track">
                      <i style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}
                {workspaceFilesLoading &&
                !workspaceFilesLoaded &&
                !workspaceFiles.length &&
                !workspaceDirectories.length ? (
                  <div className="workspace-browser-empty">
                    正在读取文件目录…
                  </div>
                ) : workspaceFiles.length ||
                  workspaceDirectories.length ||
                  pendingWorkspaceEntry ? (
                  <WorkspaceFileTree
                    files={workspaceFiles}
                    directories={workspaceDirectories}
                    pendingEntry={pendingWorkspaceEntry}
                    pendingRename={pendingWorkspaceRename}
                    entrySaving={workspaceNameSaving}
                    entryError={workspaceNameError}
                    renameSaving={workspaceRenameSaving}
                    renameError={workspaceRenameError}
                    clipboard={fileClipboard}
                    dropDirectory={workspaceDropDirectory}
                    activePath={activeWorkspacePath}
                    onOpenFile={(file) => void openWorkspaceFile(file)}
                    onCreateEntry={(name) => void createWorkspaceEntry(name)}
                    onCancelEntry={() => {
                      setPendingWorkspaceEntry(null);
                      setWorkspaceNameError("");
                    }}
                    onRename={(name) => void renameWorkspaceFile(name)}
                    onCancelRename={() => {
                      setPendingWorkspaceRename(null);
                      setWorkspaceRenameError("");
                    }}
                    onContextMenu={(event, file) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setFileContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        file,
                      });
                    }}
                    onDirectoryContextMenu={(event, directory) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setFileContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        directory,
                      });
                    }}
                    onDropTarget={(event, directory) => {
                      event.preventDefault();
                      event.stopPropagation();
                      event.dataTransfer.dropEffect = "copy";
                      setDraggingWorkspaceFiles(true);
                      setWorkspaceDropDirectory(directory);
                    }}
                    onDropFiles={(event, directory) => {
                      event.preventDefault();
                      event.stopPropagation();
                      void uploadWorkspaceFiles(
                        event.dataTransfer.files,
                        directory,
                      );
                    }}
                  />
                ) : (
                  <div className="workspace-browser-empty">工作区暂无文件</div>
                )}
                {draggingWorkspaceFiles && uploadTarget !== "workspace" && (
                  <div className="workspace-drop-overlay">
                    上传到 {workspaceDropDirectory || "工作区根目录"}
                  </div>
                )}
              </div>
            ) : (
              <div
                className="schedule-sidebar-host"
                role="tabpanel"
                ref={setScheduleSidebarHost}
              />
            )}
          </div>
        </div>
        {me.isRoot && showApprovalPanel && (
          <section
            ref={approvalPanelRef}
            className="root-approval-panel"
            aria-label="注册审批"
          >
            <header>
              <div>
                <b>Messages</b>
                <small>注册审批与历史记录</small>
              </div>
              <button
                type="button"
                aria-label="关闭注册审批"
                onClick={() => setShowApprovalPanel(false)}
              >
                <AppIcon icon={faXmark} />
              </button>
            </header>
            <div className="root-approval-list">
              {pendingRegistrations.length ? (
                pendingRegistrations.map((registration) => (
                  <article key={registration.id}>
                    <span className="approval-user-icon" aria-hidden="true">
                      {Array.from(registration.username)[0]?.toUpperCase() ||
                        "U"}
                    </span>
                    <div>
                      <b>{registration.username}</b>
                      <span>{registration.email}</span>
                      <small>
                        {new Date(registration.created_at).toLocaleString()}
                      </small>
                    </div>
                    {registration.approval_status === "pending" ? (
                      <footer>
                        <button
                          type="button"
                          className="reject"
                          disabled={approvalUpdatingId === registration.id}
                          onClick={() =>
                            void reviewRegistration(registration.id, false)
                          }
                        >
                          拒绝
                        </button>
                        <button
                          type="button"
                          className="approve"
                          disabled={approvalUpdatingId === registration.id}
                          onClick={() =>
                            void reviewRegistration(registration.id, true)
                          }
                        >
                          通过
                        </button>
                      </footer>
                    ) : (
                      <footer className="approval-history">
                        <span className={registration.approval_status}>
                          {registration.approval_status === "approved"
                            ? "已通过"
                            : "已拒绝"}
                        </span>
                        {registration.reviewed_at && (
                          <time dateTime={registration.reviewed_at}>
                            {new Date(
                              registration.reviewed_at,
                            ).toLocaleString()}
                          </time>
                        )}
                      </footer>
                    )}
                  </article>
                ))
              ) : (
                <div className="root-approval-empty">暂无审批记录</div>
              )}
            </div>
          </section>
        )}
        {accountPanel && accountPanel !== "password" && (
          <section
            ref={accountPanelRef}
            className="account-side-panel"
            aria-label="账户设置"
          >
            <header>
              <b>{accountPanel === "profile" ? "个人资料" : "用户资料"}</b>
              <button
                type="button"
                aria-label="关闭账户设置"
                onClick={() => setAccountPanel(null)}
              >
                <AppIcon icon={faXmark} />
              </button>
            </header>
            {accountPanel === "profile" && (
              <div className="account-profile">
                <span className="account-profile-icon">{userInitial}</span>
                <dl>
                  <div>
                    <dt>用户名</dt>
                    <dd>{me.username}</dd>
                  </div>
                  <div>
                    <dt>邮箱</dt>
                    <dd>{me.email}</dd>
                  </div>
                  <div>
                    <dt>角色</dt>
                    <dd>{me.isRoot ? "Root 管理员" : "普通用户"}</dd>
                  </div>
                  <div>
                    <dt>注册时间</dt>
                    <dd>{new Date(me.created_at).toLocaleString()}</dd>
                  </div>
                </dl>
              </div>
            )}
            {accountPanel === "users" && (
              <div className="account-users-list">
                {adminUsers.map((user) => (
                  <article key={user.id}>
                    <button
                      type="button"
                      className="account-user-summary"
                      aria-expanded={selectedAdminUserId === user.id}
                      onClick={() => setSelectedAdminUserId(user.id)}
                    >
                      <span>{Array.from(user.username)[0]?.toUpperCase()}</span>
                      <b>{user.username}</b>
                      <ChevronRight aria-hidden="true" />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {accountPanel === "password" && (
          <div
            className="account-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target !== event.currentTarget || passwordSaving)
                return;
              setAccountPanel(null);
              setNewPassword("");
              setAccountNotice("");
            }}
          >
            <section
              ref={accountPanelRef}
              className="password-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="password-modal-title"
            >
              <header>
                <div>
                  <b id="password-modal-title">修改密码</b>
                  <small>设置一个至少 8 位的新密码</small>
                </div>
                <button
                  type="button"
                  aria-label="关闭修改密码弹窗"
                  disabled={passwordSaving}
                  onClick={() => {
                    setAccountPanel(null);
                    setNewPassword("");
                    setAccountNotice("");
                  }}
                >
                  <AppIcon icon={faXmark} />
                </button>
              </header>
              <form className="account-password-form" onSubmit={changePassword}>
                <label>
                  <span>新密码</span>
                  <input
                    autoFocus
                    type="password"
                    value={newPassword}
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="请输入新密码"
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                  />
                </label>
                {accountNotice && (
                  <p
                    className={
                      accountNotice === "密码修改成功" ? "success" : ""
                    }
                    role="status"
                  >
                    {accountNotice}
                  </p>
                )}
                <footer>
                  <button
                    type="button"
                    disabled={passwordSaving}
                    onClick={() => {
                      setAccountPanel(null);
                      setNewPassword("");
                      setAccountNotice("");
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="primary"
                    disabled={passwordSaving || newPassword.length < 8}
                  >
                    {passwordSaving ? "保存中…" : "保存新密码"}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}
        {accountPanel === "users" &&
          selectedAdminUserId &&
          (() => {
            const user = adminUsers.find(
              (item) => item.id === selectedAdminUserId,
            );
            if (!user) return null;
            return (
              <section
                ref={adminUserPopoverRef}
                className="account-user-popover"
                aria-label={`${user.username} 用户详情`}
              >
                <header>
                  <div>
                    <span>
                      {Array.from(user.username)[0]?.toUpperCase() || "U"}
                    </span>
                    <b>{user.username}</b>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭用户详情"
                    onClick={() => setSelectedAdminUserId("")}
                  >
                    <AppIcon icon={faXmark} />
                  </button>
                </header>
                <dl className="account-user-details">
                  <div>
                    <dt>邮箱</dt>
                    <dd>{user.email}</dd>
                  </div>
                  <div>
                    <dt>账号状态</dt>
                    <dd>
                      {user.approved
                        ? "正常"
                        : user.approval_status === "rejected"
                          ? "已拒绝"
                          : "待审批"}
                    </dd>
                  </div>
                  <div>
                    <dt>注册时间</dt>
                    <dd>{new Date(user.created_at).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>密码</dt>
                    <dd>••••••••（bcrypt 加密，无法查看明文）</dd>
                  </div>
                </dl>
              </section>
            );
          })()}
        {accountMenuOpen && (
          <div
            ref={accountMenuRef}
            className="sidebar-account-menu"
            role="menu"
          >
            <button
              type="button"
              onClick={() => void openAccountPanel("profile")}
            >
              <AppIcon icon={faUser} />
              个人资料
            </button>
            {me.isRoot && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setAccountPanel(null);
                    setSelectedAdminUserId("");
                    setShowApprovalPanel(true);
                    void refreshPendingRegistrations().catch(() => undefined);
                  }}
                >
                  <AppIcon icon={faEnvelope} />
                  Messages
                  {pendingRegistrationCount > 0 && (
                    <span>{pendingRegistrationCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void openAccountPanel("users")}
                >
                  <AppIcon icon={faUsers} />
                  用户资料
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void openAccountPanel("password")}
            >
              <AppIcon icon={faKey} />
              修改密码
            </button>
            <button
              type="button"
              className="logout"
              onClick={async () => {
                await api("/auth/logout", { method: "POST" });
                window.location.replace(`${BASE_PATH}/`);
              }}
            >
              <AppIcon icon={faRightFromBracket} />
              退出登录
            </button>
          </div>
        )}
        <footer>
          <button
            ref={accountTriggerRef}
            type="button"
            className="sidebar-account-trigger"
            title={me.email}
            aria-label={`当前用户 ${me.username}`}
            aria-expanded={accountMenuOpen}
            onClick={() => {
              setSidebarCollapsed(false);
              setAccountPanel(null);
              setShowApprovalPanel(false);
              setSelectedAdminUserId("");
              setAccountMenuOpen((open) => !open);
            }}
          >
            <span className="sidebar-user-icon" aria-hidden="true">
              {userInitial}
            </span>
            <span className="sidebar-user-name">{me.username}</span>
            {me.isRoot && pendingRegistrationCount > 0 && (
              <span className="sidebar-account-badge">
                {pendingRegistrationCount}
              </span>
            )}
            <AppIcon className="sidebar-account-chevron" icon={faChevronUp} />
          </button>
        </footer>
      </aside>
      {!sidebarCollapsed && (
        <div
          className="sidebar-resizer"
          role="separator"
          aria-label="调整侧边栏宽度"
          aria-orientation="vertical"
          aria-valuemin={180}
          aria-valuemax={MAX_SIDEBAR_WIDTH}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          onDoubleClick={() => {
            const next = defaultSidebarWidth();
            setSidebarWidth(next);
            localStorage.setItem("claude-ui-sidebar-width", String(next));
          }}
          onPointerDown={(event) => {
            resizingSidebarRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            document.body.classList.add("resizing-sidebar");
          }}
          onPointerMove={(event) => {
            if (!resizingSidebarRef.current) return;
            const maximum = Math.min(
              MAX_SIDEBAR_WIDTH,
              openWorkspaceFiles.length
                ? window.innerWidth * 0.7 - 240
                : window.innerWidth - 360,
            );
            setSidebarWidth(Math.max(180, Math.min(maximum, event.clientX)));
          }}
          onPointerUp={(event) => {
            if (!resizingSidebarRef.current) return;
            resizingSidebarRef.current = false;
            event.currentTarget.releasePointerCapture(event.pointerId);
            document.body.classList.remove("resizing-sidebar");
          }}
          onPointerCancel={() => {
            resizingSidebarRef.current = false;
            document.body.classList.remove("resizing-sidebar");
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const step = event.shiftKey ? 40 : 10;
            const direction = event.key === "ArrowLeft" ? -1 : 1;
            setSidebarWidth((current) => {
              const maximum = Math.min(
                MAX_SIDEBAR_WIDTH,
                openWorkspaceFiles.length
                  ? window.innerWidth * 0.7 - 240
                  : window.innerWidth - 360,
              );
              const next = Math.max(
                180,
                Math.min(maximum, current + direction * step),
              );
              localStorage.setItem("claude-ui-sidebar-width", String(next));
              return next;
            });
          }}
        >
          <span />
        </div>
      )}
      {openWorkspaceFiles.length > 0 && (
        <Suspense
          fallback={
            <div className="workspace-editor-loading">正在加载编辑器…</div>
          }
        >
          <WorkspaceEditor
            files={openWorkspaceFiles}
            activePath={activeWorkspacePath}
            savingPath={savingWorkspacePath}
            onActivate={setActiveWorkspacePath}
            onChange={updateWorkspaceFile}
            onSave={(filePath) => void saveWorkspaceFile(filePath)}
            onClose={closeWorkspaceFile}
            onOpenSidebar={() => setMobileSessionsOpen(true)}
            workspacePaths={workspacePaths}
            onOpenFile={openWorkspacePath}
            onReload={(filePath) => void reloadWorkspaceFile(filePath)}
          />
        </Suspense>
      )}
      {openWorkspaceFiles.length > 0 && (
        <div
          className="workspace-resizer"
          role="separator"
          aria-label="调整 Workspace 和对话区域宽度"
          aria-orientation="vertical"
          tabIndex={0}
          onDoubleClick={() => {
            const next = defaultWorkspaceWidth();
            setWorkspaceWidth(next);
            localStorage.setItem("claude-ui-workspace-width", String(next));
          }}
          onPointerDown={(event) => {
            resizingWorkspaceRef.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            document.body.classList.add("resizing-workspace");
          }}
          onPointerMove={(event) => {
            if (!resizingWorkspaceRef.current) return;
            const sidebarOffset = sidebarCollapsed
              ? DESKTOP_SIDEBAR_RAIL_WIDTH
              : sidebarWidth;
            const maximum = window.innerWidth * 0.7 - sidebarOffset;
            setWorkspaceWidth(
              Math.max(240, Math.min(maximum, event.clientX - sidebarOffset)),
            );
          }}
          onPointerUp={(event) => {
            resizingWorkspaceRef.current = false;
            event.currentTarget.releasePointerCapture(event.pointerId);
            document.body.classList.remove("resizing-workspace");
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const sidebarOffset = sidebarCollapsed
              ? DESKTOP_SIDEBAR_RAIL_WIDTH
              : sidebarWidth;
            const maximum = window.innerWidth * 0.7 - sidebarOffset;
            setWorkspaceWidth((current) =>
              Math.max(
                240,
                Math.min(
                  maximum,
                  current + (event.key === "ArrowRight" ? 20 : -20),
                ),
              ),
            );
          }}
        />
      )}
      {sidebarView === "schedules" && (
        <Suspense fallback={<div className="center">正在加载定时任务…</div>}>
          <ScheduledTasks
            backendOptions={backendOptions}
            currentBackend={currentBackend}
            currentModel={currentModel}
            sidebarContainer={scheduleSidebarHost}
            onOpenSidebar={() => setMobileSessionsOpen(true)}
            onCloseSidebar={() => setMobileSessionsOpen(false)}
            onOpenRun={(sessionId, title) => {
              setScheduledSessionTitle(title);
              setSidebarView("home");
              setMobileSessionsOpen(false);
              navigateToSession(sessionId);
            }}
          />
        </Suspense>
      )}
      <section
        className={`chat${sidebarView === "schedules" ? " schedule-hidden" : ""}`}
      >
        <header>
          <button
            type="button"
            className="mobile-header-button menu-button"
            aria-label="打开历史会话"
            aria-expanded={mobileSessionsOpen}
            onClick={() => setMobileSessionsOpen(true)}
          >
            <LegacyIcon icon={legacyBars} />
          </button>
          <div className="chat-heading">
            {sessions.find((s) => s.id === active)?.title ||
              scheduledSessionTitle ||
              "新对话"}
          </div>
          <button
            type="button"
            className="mobile-header-button create-button"
            aria-label="新建会话"
            onClick={createOrdinaryConversation}
          >
            +
          </button>
        </header>
        <div
          className="messages"
          ref={messagesRef}
          onScroll={(event) => {
            const container = event.currentTarget;
            const distanceFromBottom =
              container.scrollHeight -
              container.scrollTop -
              container.clientHeight;
            const isNearBottom = distanceFromBottom < 96;
            autoScrollRef.current = isNearBottom;
            setShowScrollToBottom(!isNearBottom);
          }}
        >
          {messages.length === 0 && (
            <div className="empty">
              <b>
                {conversationProject
                  ? `今天想在${conversationProject.name}构建什么？`
                  : "今天想构建什么？"}
              </b>
              <span>
                直接描述你的任务，CloudInk
                可以读取、编辑并运行独立工作区中的代码。
              </span>
            </div>
          )}
          {historyStart > 0 && (
            <button
              type="button"
              className="earlier-messages"
              onClick={() => {
                const container = messagesRef.current;
                if (!container) return;
                autoScrollRef.current = false;
                previousScroll.current = {
                  height: container.scrollHeight,
                  top: container.scrollTop,
                };
                setHistoryStart(Math.max(0, historyStart - historyBatchSize));
              }}
            >
              查看更早的消息
            </button>
          )}
          {turns.slice(historyStart).map((turn, offset) => {
            const latest = historyStart + offset === turns.length - 1;
            const answer = messages[turn.answers[turn.answers.length - 1]];
            return (
              <React.Fragment key={turn.user?.id || turn.start}>
                {turn.user && renderMessage(turn.start)}
                <TurnProgress
                  key={latest && busy ? "live" : "complete"}
                  sessionId={active}
                  turn={turn}
                  answer={answer}
                  running={latest && busy && !turn.interruption}
                  failed={latest && runFailed}
                />
                {turn.answers.map(renderMessage)}
              </React.Fragment>
            );
          })}
          {error && <div className="error">{error}</div>}
        </div>
        <form
          className={`composer${draggingFiles ? " dragging-files" : ""}`}
          ref={composerFormRef}
          onSubmit={send}
          onDragEnter={onComposerDragEnter}
          onDragOver={(event) => {
            if (!containsDraggedFiles(event) || busy || uploading) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={onComposerDragLeave}
          onDrop={onComposerDrop}
        >
          {attachmentWarning && (
            <div className="attachment-warning" role="alert">
              <span>{attachmentWarning}</span>
              <button
                type="button"
                aria-label="关闭附件提示"
                onClick={() => setAttachmentWarning("")}
              >
                ×
              </button>
            </div>
          )}
          {showScrollToBottom && (
            <button
              type="button"
              className="scroll-to-bottom"
              aria-label="跳转到最新消息"
              title="跳转到最新消息"
              onClick={scrollMessagesToBottom}
            >
              <LegacyIcon icon={legacyArrowDown} />
            </button>
          )}
          {draggingFiles && uploadTarget !== "composer" && (
            <div className="composer-drop-overlay" aria-hidden="true">
              <LegacyIcon icon={legacyCloudUpload} />
              <b>松开以上传</b>
              <span>支持文件和图片，单个最大 500MB</span>
            </div>
          )}
          {uploadTarget === "composer" && uploadProgress != null && (
            <div className="composer-upload-progress" role="status">
              <span
                className="upload-progress-ring"
                style={
                  { "--upload-progress": uploadProgress } as React.CSSProperties
                }
                aria-label={`上传进度 ${uploadProgress}%`}
              >
                <i>{uploadProgress}</i>
              </span>
              <span className="composer-upload-copy">
                <b title={uploadLabel}>{uploadLabel}</b>
                <small>正在上传到工作区</small>
              </span>
            </div>
          )}
          {pendingQuestion &&
            submittingQuestionId !== pendingQuestion.toolUseId && (
              <SubmitAnswerPanel
                pending={pendingQuestion}
                answers={questionAnswers}
                customAnswers={customQuestionAnswers}
                busy={busy || viewingForeignSession}
                onToggle={(questionIndex, label, multiSelect) =>
                  setQuestionAnswers((current) => {
                    const selected = current[questionIndex] || [];
                    return {
                      ...current,
                      [questionIndex]: multiSelect
                        ? selected.includes(label)
                          ? selected.filter((item) => item !== label)
                          : [...selected, label]
                        : [label],
                    };
                  })
                }
                onCustomAnswer={(questionIndex, value) =>
                  setCustomQuestionAnswers((current) => ({
                    ...current,
                    [questionIndex]: value,
                  }))
                }
                onDismiss={() => {
                  const questionId = pendingQuestion.toolUseId;
                  void api(`/sessions/${active}/questions/dismiss`, {
                    method: "POST",
                    body: JSON.stringify({ questionId }),
                  })
                    .then(() =>
                      setPendingQuestion((current) =>
                        current?.toolUseId === questionId ? null : current,
                      ),
                    )
                    .catch((error) => setError((error as Error).message));
                }}
                onSubmit={() => {
                  const response = pendingQuestion.questions
                    .map((question, index) => {
                      const selections = questionAnswers[index] || [];
                      const custom = customQuestionAnswers[index]?.trim();
                      const answer = [
                        ...selections,
                        ...(custom ? [custom] : []),
                      ].join(", ");
                      return `${question.question}\n${answer}`;
                    })
                    .join("\n\n");
                  void send(undefined, response);
                }}
              />
            )}
          {showEffortMenu && (
            <div
              className="mode-menu"
              ref={effortMenuRef}
              role="listbox"
              aria-label="模型强度"
            >
              <div className="mode-menu-heading">
                <span>模型强度</span>
                <small>
                  {activeBackend?.label || currentBackend} · 控制推理深度
                </small>
              </div>
              {modelEfforts.map((option) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === effort}
                  className={option.value === effort ? "active" : ""}
                  key={option.value}
                  onClick={() => {
                    setBackendEfforts((previous) => ({
                      ...previous,
                      [currentBackend]: option.value,
                    }));
                    setShowEffortMenu(false);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                >
                  <span className="mode-icon" aria-hidden="true">
                    <LegacyIcon icon={legacyGauge} />
                  </span>
                  <span className="mode-copy">
                    <b>{option.label}</b>
                    <small>{option.description}</small>
                  </span>
                  {option.value === effort && (
                    <span className="mode-check">
                      <LegacyIcon icon={legacyCheck} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {showModeMenu && (
            <div className="mode-menu" ref={modeMenuRef}>
              <div className="mode-menu-heading">
                <span>执行模式</span>
                <small>控制工具调用和文件修改方式</small>
              </div>
              {availableModes.map((option) => (
                <button
                  type="button"
                  className={option.value === mode ? "active" : ""}
                  key={option.value}
                  onClick={() => {
                    setBackendModes((previous) => ({
                      ...previous,
                      [currentBackend]: option.value,
                    }));
                    setShowModeMenu(false);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                >
                  <span className="mode-icon" aria-hidden="true">
                    <LegacyIcon icon={option.icon} />
                  </span>
                  <span className="mode-copy">
                    <b>{option.name}</b>
                    <small>{option.description}</small>
                  </span>
                  {option.value === mode && (
                    <span className="mode-check">
                      <LegacyIcon icon={legacyCheck} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {showModelMenu && (
            <div
              className="mode-menu model-menu"
              ref={modelMenuRef}
              role="listbox"
              aria-label="可用模型"
            >
              <div className="mode-menu-heading">
                <span>后端与模型</span>
                <small>
                  {active ? "当前会话后端不可切换" : "应用于新会话"}
                </small>
              </div>
              <div
                className="backend-picker-options"
                role="tablist"
                aria-label="AI 后端"
              >
                {backendOptions.map((backend) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={backend.value === currentBackend}
                    className={backend.value === currentBackend ? "active" : ""}
                    disabled={!backend.available || Boolean(active)}
                    title={
                      backend.available
                        ? active
                          ? "请新建对话后切换后端"
                          : `切换到 ${backend.label}`
                        : `${backend.label} CLI 不可用`
                    }
                    key={backend.value}
                    onClick={() => {
                      const savedModel = localStorage.getItem(
                        `cloudink-model-${backend.value}`,
                      );
                      setCurrentBackend(backend.value);
                      setModelOptions(backend.models || []);
                      setCurrentModel(
                        backend.models.some(
                          (option) => option.value === savedModel,
                        )
                          ? savedModel!
                          : backend.model,
                      );
                      localStorage.setItem("cloudink-backend", backend.value);
                    }}
                  >
                    {backend.label}
                    {!backend.available && <small>不可用</small>}
                  </button>
                ))}
              </div>
              {modelOptions.map((option) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={option.value === currentModel}
                  className={option.value === currentModel ? "active" : ""}
                  key={option.value}
                  onClick={() => {
                    setCurrentModel(option.value);
                    localStorage.setItem(
                      `cloudink-model-${currentBackend}`,
                      option.value,
                    );
                    setShowModelMenu(false);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                >
                  <span className="mode-icon" aria-hidden="true">
                    <LegacyIcon icon={legacyDatabase} />
                  </span>
                  <span className="mode-copy">
                    <b>{option.value}</b>
                    <small>{option.description}</small>
                  </span>
                  {option.value === currentModel && (
                    <span className="mode-check">
                      <LegacyIcon icon={legacyCheck} />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {showSlashMenu && (
            <div
              className="slash-menu"
              ref={slashMenuRef}
              role="listbox"
              id="composer-slash-menu"
              aria-label="Commands 和 Skills"
            >
              {filteredCommands.length > 0 && (
                <div className="slash-menu-heading">
                  <span>Commands</span>
                  <small>管理当前会话和上下文</small>
                </div>
              )}
              {filteredCommands.map((command, index) => (
                <button
                  type="button"
                  role="option"
                  id={`slash-option-${index}`}
                  aria-selected={slashSelectedIndex === index}
                  data-menu-index={index}
                  className={
                    slashSelectedIndex === index ? "keyboard-active" : ""
                  }
                  key={command.name}
                  onMouseEnter={() => setSlashSelectedIndex(index)}
                  onClick={() => insertSlashCommand(command.name)}
                >
                  <code>{command.name}</code>
                  <span>{command.description}</span>
                </button>
              ))}
              {filteredSkills.length > 0 && (
                <div className="slash-menu-heading">
                  <span>Skills</span>
                  <small>调用专业工作流</small>
                </div>
              )}
              {filteredSkills.map((skill, index) => {
                const menuIndex = filteredCommands.length + index;
                return (
                  <button
                    type="button"
                    role="option"
                    id={`slash-option-${menuIndex}`}
                    aria-selected={slashSelectedIndex === menuIndex}
                    data-menu-index={menuIndex}
                    className={
                      slashSelectedIndex === menuIndex ? "keyboard-active" : ""
                    }
                    key={skill.name}
                    onMouseEnter={() => setSlashSelectedIndex(menuIndex)}
                    onClick={() => insertSlashCommand(skill.name)}
                  >
                    <code>{skill.name}</code>
                    <span>{skill.description}</span>
                  </button>
                );
              })}
              {!filteredCommands.length && !filteredSkills.length && (
                <div className="slash-empty">
                  {slashItemsLoading
                    ? "正在扫描 Commands 和 Skills…"
                    : "没有匹配项"}
                </div>
              )}
              <button
                type="button"
                className="slash-custom"
                onClick={() => insertSlashCommand()}
              >
                输入其他命令…
              </button>
            </div>
          )}
          {showMentionMenu && (
            <div
              className="mention-menu"
              role="listbox"
              id="composer-mention-menu"
              aria-label="工作区文件"
            >
              <div className="mention-menu-heading">
                <span>工作区文件</span>
                <small>输入文件名或路径进行搜索</small>
              </div>
              {workspaceFilesLoading ? (
                <div className="mention-empty">正在读取工作区…</div>
              ) : filteredWorkspaceFiles.length ? (
                filteredWorkspaceFiles.map((file, index) => (
                  <button
                    type="button"
                    role="option"
                    id={`mention-option-${index}`}
                    aria-selected={mentionSelectedIndex === index}
                    data-menu-index={index}
                    className={
                      mentionSelectedIndex === index ? "keyboard-active" : ""
                    }
                    key={file.path}
                    title={file.path}
                    onMouseEnter={() => setMentionSelectedIndex(index)}
                    onClick={() => insertFileMention(file)}
                  >
                    <span className="mention-file-icon" aria-hidden="true">
                      <LegacyIcon icon={legacyFileTypeIcon(file.name)} />
                    </span>
                    <span className="mention-file-copy">
                      <b>{file.name}</b>
                      <small>{file.path}</small>
                    </span>
                  </button>
                ))
              ) : (
                <div className="mention-empty">
                  {workspaceFilesLoaded
                    ? "没有匹配的文件"
                    : "无法读取工作区文件"}
                </div>
              )}
            </div>
          )}
          {attachments.length > 0 && (
            <div className="attachment-list" aria-label="已上传附件">
              {attachments.map((attachment) => {
                const image = IMAGE_ATTACHMENT_PATTERN.test(attachment.name);
                return (
                  <div
                    className={`attachment-chip${image ? " image" : ""}`}
                    key={attachment.path}
                    title={attachment.name}
                  >
                    {image ? (
                      <img
                        src={workspacePreviewUrl(attachment.previewPath)}
                        alt={attachment.name}
                      />
                    ) : (
                      <span className="attachment-file-icon" aria-hidden="true">
                        <LegacyIcon
                          icon={legacyFileTypeIcon(attachment.name)}
                        />
                      </span>
                    )}
                    <span className="attachment-name">{attachment.name}</span>
                    <button
                      type="button"
                      aria-label={`移除 ${attachment.name}`}
                      onClick={() => {
                        setAttachmentWarning("");
                        setAttachments((items) =>
                          items.filter((item) => item.path !== attachment.path),
                        );
                      }}
                    >
                      <LegacyIcon icon={legacyX} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="composer-input-wrap">
            <div
              className="composer-input-highlight"
              ref={inputHighlightRef}
              aria-hidden="true"
            >
              <HighlightedComposerInput value={input} />
            </div>
            <textarea
              ref={textareaRef}
              value={input}
              onScroll={(event) => {
                if (!inputHighlightRef.current) return;
                inputHighlightRef.current.scrollTop =
                  event.currentTarget.scrollTop;
                inputHighlightRef.current.scrollLeft =
                  event.currentTarget.scrollLeft;
              }}
              onChange={(e) => {
                const value = e.target.value;
                setInput(value);
                const hasSlash = /(?:^|\s)\/[^\s]*$/.test(value);
                const hasMention = /(?:^|\s)@[^\s@]*$/.test(value);
                setShowSlashMenu(hasSlash);
                setShowMentionMenu(hasMention);
                if (hasMention) void loadWorkspaceFiles();
                if (hasSlash && !showSlashMenu) void refreshSlashItems();
                if (hasSlash || hasMention) {
                  setShowModeMenu(false);
                  setShowEffortMenu(false);
                }
                if (hasSlash) setShowMentionMenu(false);
                if (hasMention) setShowSlashMenu(false);
              }}
              onKeyDown={(e) => {
                const menuItems = showSlashMenu
                  ? slashMenuItems
                  : showMentionMenu
                    ? filteredWorkspaceFiles
                    : [];
                if (
                  (showSlashMenu || showMentionMenu) &&
                  (e.key === "ArrowDown" || e.key === "ArrowUp")
                ) {
                  e.preventDefault();
                  if (!menuItems.length) return;
                  const direction = e.key === "ArrowDown" ? 1 : -1;
                  if (showSlashMenu)
                    setSlashSelectedIndex(
                      (current) =>
                        (current + direction + menuItems.length) %
                        menuItems.length,
                    );
                  else
                    setMentionSelectedIndex(
                      (current) =>
                        (current + direction + menuItems.length) %
                        menuItems.length,
                    );
                  return;
                }
                if (
                  e.key === "Enter" &&
                  !e.nativeEvent.isComposing &&
                  (showSlashMenu || showMentionMenu)
                ) {
                  e.preventDefault();
                  if (!menuItems.length) return;
                  if (showSlashMenu) {
                    const item = slashMenuItems[slashSelectedIndex];
                    if (item) insertSlashCommand(item.name);
                  } else {
                    const file = filteredWorkspaceFiles[mentionSelectedIndex];
                    if (file) insertFileMention(file);
                  }
                  return;
                }
                if (e.key === "Escape" && (showSlashMenu || showMentionMenu)) {
                  e.preventDefault();
                  setShowSlashMenu(false);
                  setShowMentionMenu(false);
                  return;
                }
                if (e.key === "Enter" && (e.shiftKey || e.ctrlKey)) {
                  e.preventDefault();
                  const start = e.currentTarget.selectionStart;
                  const end = e.currentTarget.selectionEnd;
                  const next = `${input.slice(0, start)}\n${input.slice(end)}`;
                  setInput(next);
                  requestAnimationFrame(() => {
                    const cursor = start + 1;
                    textareaRef.current?.setSelectionRange(cursor, cursor);
                  });
                  return;
                }
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              onPaste={(event) => {
                const files = Array.from(event.clipboardData.files);
                if (!files.length || busy || uploading) return;
                event.preventDefault();
                void uploadFiles(files);
              }}
              placeholder={
                viewingForeignSession
                  ? `正在查看 ${activeSession?.username} 的历史会话（只读）`
                  : "向 CloudInk 描述任务…"
              }
              disabled={viewingForeignSession}
            />
          </div>
          <div className="composer-actions">
            <input
              ref={fileInputRef}
              className="file-input"
              type="file"
              multiple
              onChange={(event) => void uploadFiles(event.target.files)}
            />
            <div className="composer-actions-left">
              <button
                type="button"
                className="add-button"
                aria-label="添加附件"
                title="添加附件"
                disabled={
                  viewingForeignSession ||
                  busy ||
                  uploading ||
                  attachments.length >= 10
                }
                onClick={() => fileInputRef.current?.click()}
              >
                {uploading ? <span aria-hidden="true">…</span> : "+"}
              </button>
              <button
                ref={slashButtonRef}
                type="button"
                className="slash-button"
                aria-label="Commands 和 Skills"
                title="Commands 和 Skills"
                disabled={viewingForeignSession || busy}
                onClick={() => {
                  if (showSlashMenu) {
                    setShowSlashMenu(false);
                    return;
                  }
                  if (!/(?:^|\s)\/[^\s]*$/.test(input))
                    setInput(
                      (current) =>
                        `${current}${current && !current.endsWith(" ") ? " " : ""}/`,
                    );
                  setShowSlashMenu(true);
                  void refreshSlashItems();
                  setShowEffortMenu(false);
                  setShowModeMenu(false);
                  setShowModelMenu(false);
                  requestAnimationFrame(() => textareaRef.current?.focus());
                }}
              >
                /
              </button>
            </div>
            <div className="composer-actions-right">
              <button
                ref={modelButtonRef}
                type="button"
                className="mode-picker model-picker"
                title={`当前后端：${activeBackend?.label || currentBackend}；模型：${currentModel}`}
                aria-label={`选择后端和模型，当前为 ${activeBackend?.label || currentBackend} ${currentModel}`}
                aria-expanded={showModelMenu}
                disabled={viewingForeignSession || busy}
                onClick={() => {
                  setShowModelMenu((visible) => !visible);
                  setShowEffortMenu(false);
                  setShowModeMenu(false);
                  setShowSlashMenu(false);
                }}
              >
                <LegacyIcon
                  className="mode-picker-icon"
                  icon={legacyDatabase}
                  aria-hidden="true"
                />
                <span className="model-picker-label">
                  {activeBackend?.label || currentBackend} · {currentModel}
                </span>
              </button>
              <button
                ref={effortButtonRef}
                type="button"
                className="mode-picker effort-picker"
                title={`${activeBackend?.label || currentBackend} 模型强度`}
                aria-label={`${activeBackend?.label || currentBackend} 模型强度，当前为 ${activeEffort.label}`}
                aria-expanded={showEffortMenu}
                aria-haspopup="listbox"
                disabled={viewingForeignSession || busy}
                onClick={() => {
                  setShowEffortMenu((visible) => !visible);
                  setShowModeMenu(false);
                  setShowModelMenu(false);
                  setShowSlashMenu(false);
                  setShowMentionMenu(false);
                }}
              >
                <LegacyIcon
                  className="mode-picker-icon"
                  icon={legacyGauge}
                  aria-hidden="true"
                />
                <span>{activeEffort.label}</span>
              </button>
              <button
                ref={modeButtonRef}
                type="button"
                className="mode-picker"
                disabled={viewingForeignSession || busy}
                aria-label="CloudInk 执行模式"
                aria-expanded={showModeMenu}
                onClick={() => {
                  setShowModeMenu((visible) => !visible);
                  setShowEffortMenu(false);
                  setShowModelMenu(false);
                  setShowSlashMenu(false);
                }}
              >
                <LegacyIcon
                  className="mode-picker-icon"
                  icon={activeMode.icon}
                  aria-hidden="true"
                />
                <span>{activeMode.name}</span>
              </button>
              <button
                type={busy ? "button" : "submit"}
                className={`send-button ${busy ? "stop-button" : ""}`}
                disabled={
                  viewingForeignSession ||
                  stoppingResponse ||
                  uploading ||
                  (!busy && !input.trim() && !attachments.length)
                }
                aria-label={busy ? "中止回答" : "发送消息"}
                title={
                  stoppingResponse
                    ? "正在中断回复…"
                    : busy
                      ? "中止回答"
                      : "发送消息"
                }
                onClick={busy ? () => void stopResponse() : undefined}
              >
                {busy ? <span className="stop-icon" /> : "↑"}
              </button>
            </div>
          </div>
        </form>
      </section>
      {workspaceNotice && (
        <div className="workspace-notice" role="status" aria-live="polite">
          {workspaceNotice}
        </div>
      )}
      {fileContextMenu && (
        <div
          className="file-context-menu"
          role="menu"
          style={{
            left: Math.min(fileContextMenu.x, window.innerWidth - 200),
            top: Math.min(fileContextMenu.y, window.innerHeight - 360),
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => setFileContextMenu(null)}
        >
          {fileContextMenu.file ? (
            <>
              <button
                role="menuitem"
                onClick={() => void openWorkspaceFile(fileContextMenu.file!)}
              >
                Open
              </button>
              <button
                role="menuitem"
                onClick={() =>
                  beginWorkspaceRename({
                    ...fileContextMenu.file!,
                    kind: "file",
                  })
                }
              >
                Rename
              </button>
              <button
                role="menuitem"
                className="danger"
                onClick={() =>
                  void deleteWorkspaceEntry({
                    path: fileContextMenu.file!.path,
                    kind: "file",
                  })
                }
              >
                Delete
              </button>
              <hr />
              <button
                role="menuitem"
                onClick={() =>
                  setFileClipboard({
                    file: fileContextMenu.file!,
                    operation: "cut",
                  })
                }
              >
                Cut
              </button>
              <button
                role="menuitem"
                onClick={() =>
                  setFileClipboard({
                    file: fileContextMenu.file!,
                    operation: "copy",
                  })
                }
              >
                Copy
              </button>
              <button
                role="menuitem"
                disabled={!fileClipboard}
                onClick={() =>
                  void pasteWorkspaceFile(
                    fileContextMenu
                      .file!.path.split("/")
                      .slice(0, -1)
                      .join("/"),
                  )
                }
              >
                Paste
              </button>
              <a
                role="menuitem"
                href={`${BASE_PATH}/api/workspace/download?path=${encodeURIComponent(fileContextMenu.file.path)}`}
                download
              >
                Download
              </a>
              {/\.html?$/i.test(fileContextMenu.file.path) && (
                <>
                  <hr />
                  {publishedPages[fileContextMenu.file.path] ? (
                    <>
                      <button
                        role="menuitem"
                        onClick={() =>
                          void copyPublishedPageLink(fileContextMenu.file!)
                        }
                      >
                        Copy published link
                      </button>
                      <a
                        role="menuitem"
                        href={publishedPages[fileContextMenu.file.path]}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open published page
                      </a>
                      <button
                        role="menuitem"
                        className="danger"
                        onClick={() =>
                          void unpublishWorkspacePage(fileContextMenu.file!)
                        }
                      >
                        Unpublish
                      </button>
                    </>
                  ) : (
                    <button
                      role="menuitem"
                      onClick={() =>
                        void publishWorkspacePage({
                          path: fileContextMenu.file!.path,
                          kind: "file",
                        })
                      }
                    >
                      Publish webpage
                    </button>
                  )}
                </>
              )}
              <hr />
              <button
                role="menuitem"
                onClick={() =>
                  setPendingWorkspaceEntry({
                    kind: "file",
                    directory: fileContextMenu
                      .file!.path.split("/")
                      .slice(0, -1)
                      .join("/"),
                  })
                }
              >
                New File
              </button>
            </>
          ) : (
            <>
              {fileContextMenu.directory && (
                <>
                  <button
                    role="menuitem"
                    onClick={() =>
                      beginWorkspaceRename({
                        path: fileContextMenu.directory!,
                        name: fileContextMenu.directory!.split("/").pop()!,
                        kind: "folder",
                      })
                    }
                  >
                    Rename
                  </button>
                  <button
                    role="menuitem"
                    className="danger"
                    onClick={() =>
                      void deleteWorkspaceEntry({
                        path: fileContextMenu.directory!,
                        kind: "folder",
                      })
                    }
                  >
                    Delete
                  </button>
                  {publishedPages[fileContextMenu.directory] ? (
                    <>
                      <button
                        role="menuitem"
                        onClick={() =>
                          void copyPublishedPageLink({
                            path: fileContextMenu.directory!,
                          })
                        }
                      >
                        Copy published link
                      </button>
                      <a
                        role="menuitem"
                        href={publishedPages[fileContextMenu.directory]}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open published site
                      </a>
                      <button
                        role="menuitem"
                        className="danger"
                        onClick={() =>
                          void unpublishWorkspacePage({
                            path: fileContextMenu.directory!,
                          })
                        }
                      >
                        Unpublish
                      </button>
                    </>
                  ) : (
                    <button
                      role="menuitem"
                      onClick={() =>
                        void publishWorkspacePage({
                          path: fileContextMenu.directory!,
                          kind: "folder",
                        })
                      }
                    >
                      Publish folder as website
                    </button>
                  )}
                  <hr />
                </>
              )}
              <button
                role="menuitem"
                disabled={!fileClipboard}
                onClick={() =>
                  void pasteWorkspaceFile(fileContextMenu.directory || "")
                }
              >
                Paste
              </button>
              <button
                role="menuitem"
                onClick={() =>
                  setPendingWorkspaceEntry({
                    kind: "file",
                    directory: fileContextMenu.directory || "",
                  })
                }
              >
                New File
              </button>
              <button
                role="menuitem"
                onClick={() =>
                  setPendingWorkspaceEntry({
                    kind: "folder",
                    directory: fileContextMenu.directory || "",
                  })
                }
              >
                New Folder
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  setWorkspaceUploadDirectory(fileContextMenu.directory || "");
                  requestAnimationFrame(() =>
                    workspaceFileInputRef.current?.click(),
                  );
                }}
              >
                Upload
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function SubmitAnswerPanel({
  pending,
  answers,
  customAnswers,
  busy,
  onToggle,
  onCustomAnswer,
  onDismiss,
  onSubmit,
}: {
  pending: PendingQuestion;
  answers: Record<number, string[]>;
  customAnswers: Record<number, string>;
  busy: boolean;
  onToggle: (
    questionIndex: number,
    label: string,
    multiSelect: boolean,
  ) => void;
  onCustomAnswer: (questionIndex: number, value: string) => void;
  onDismiss: () => void;
  onSubmit: () => void;
}) {
  const complete = pending.questions.every(
    (_question, index) =>
      Boolean(answers[index]?.length) || Boolean(customAnswers[index]?.trim()),
  );
  return (
    <section
      className="submit-answer-panel"
      role="dialog"
      aria-label="CloudInk 需要你的回答"
    >
      <header>
        <div>
          <span className="answer-status-dot" aria-hidden="true" />
          <b>CloudInk needs your input</b>
        </div>
        <button
          type="button"
          className="answer-dismiss"
          onClick={onDismiss}
          aria-label="关闭"
        >
          <AppIcon icon={faXmark} />
        </button>
      </header>
      <div className="answer-questions">
        {pending.questions.map((question, questionIndex) => (
          <fieldset key={`${pending.toolUseId}-${questionIndex}`}>
            <legend>
              {question.header && <small>{question.header}</small>}
              <span>{question.question}</span>
            </legend>
            {question.options?.length ? (
              <div className="answer-options">
                {question.options.map((option) => {
                  const selected =
                    answers[questionIndex]?.includes(option.label) || false;
                  return (
                    <button
                      type="button"
                      className={selected ? "selected" : ""}
                      aria-pressed={selected}
                      key={option.label}
                      onClick={() =>
                        onToggle(
                          questionIndex,
                          option.label,
                          Boolean(question.multiSelect),
                        )
                      }
                    >
                      <span
                        className={
                          question.multiSelect
                            ? "answer-checkbox"
                            : "answer-radio"
                        }
                      >
                        {selected && <i />}
                      </span>
                      <span>
                        <b>{option.label}</b>
                        {option.description && (
                          <small>{option.description}</small>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <input
              type="text"
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (!busy && complete) onSubmit();
              }}
              value={customAnswers[questionIndex] || ""}
              onChange={(event) =>
                onCustomAnswer(questionIndex, event.target.value)
              }
              placeholder={
                question.options?.length
                  ? "Other answer (optional)"
                  : "Type your answer…"
              }
            />
          </fieldset>
        ))}
      </div>
      <footer>
        <span>
          {busy ? "等待 CloudInk 完成当前步骤…" : "提交后将继续当前会话"}
        </span>
        <button
          type="button"
          className="answer-submit"
          disabled={busy || !complete}
          onClick={onSubmit}
        >
          Submit answer
        </button>
      </footer>
    </section>
  );
}

function LiveElapsed({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span>{formatElapsed(now - start)}</span>;
}

function liveLabel(activity: Activity | null) {
  if (!activity || activity.kind !== "tool" || activity.output != null)
    return "正在思考";
  if (isWebSearch(activity)) return "正在搜索网络";
  const { keyword, description } = activityDisplayTitle(activity);
  const file = description.split(/[\\/]/).pop();
  if (keyword === "Read") return "正在读取 " + (file || "文件");
  if (["Write", "Edit", "MultiEdit"].includes(keyword))
    return "正在修改 " + (file || "文件");
  if (keyword === "Bash") return "正在执行命令";
  return "正在运行 " + keyword;
}

type ActivityPage = { items: Message[]; before: number | null };
const recentPages = new Map<string, ActivityPage>();

function ActivityHistory({
  url,
  live,
  running,
  last,
  activity,
}: {
  url: string;
  live: Message[];
  running: boolean;
  last?: Message;
  activity: Activity | null;
}) {
  const [page, setPage] = useState<ActivityPage | undefined>(() =>
    running ? undefined : recentPages.get(url),
  );
  const [request, setRequest] = useState<string | null>(() =>
    url && (running || !recentPages.has(url)) ? url : null,
  );
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(40);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    api(request, { signal: controller.signal })
      .then((data: ActivityPage) => {
        if (controller.signal.aborted) return;
        if (!running && request === url) {
          // Only retain small first pages. Older pages are released on collapse.
          const size = data.items.reduce((n, m) => n + m.content.length, 0);
          if (size <= 256_000) {
            recentPages.set(url, data);
            if (recentPages.size > 4)
              recentPages.delete(recentPages.keys().next().value!);
          }
        }
        setPage((prev) => ({
          items: [...data.items, ...(prev?.items || [])],
          before: data.before,
        }));
        setRequest(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setRequest(null);
        }
      });
    return () => controller.abort();
  }, [request, running, url]);
  const entries = useMemo(
    () => (page ? appendMessageUpdates(page.items, live) : live),
    [page, live],
  );
  const localMore = !url && entries.length > visible;
  return (
    <>
      {request ? (
        <span role="status">正在加载执行记录…</span>
      ) : failed || page?.before || localMore ? (
        <button
          type="button"
          className="turn-toggle"
          onClick={() => {
            if (localMore) return setVisible((n) => n + 40);
            setFailed(false);
            setRequest(page?.before ? url + "&before=" + page.before : url);
          }}
        >
          {failed ? "加载失败，点击重试" : "查看更早的执行记录"}
        </button>
      ) : null}
      {(localMore ? entries.slice(-visible) : entries).map((message, index) => (
        <ActivityCard
          key={message.id || index}
          activity={
            parseActivity(message) || { kind: "status", label: message.content }
          }
          inProgress={
            running &&
            message === last &&
            (activity?.kind === "thinking" ||
              (activity?.kind === "tool" && activity.output == null))
          }
        />
      ))}
    </>
  );
}

function TurnProgress({
  sessionId,
  turn,
  answer,
  running,
  failed,
}: {
  sessionId: string;
  turn: ReturnType<typeof groupTurns<Message>>[number];
  answer?: Message;
  running: boolean;
  failed: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { activities, user, interruption } = turn;
  const url = user?.activityEnd
    ? `/sessions/${sessionId}/messages?view=activity&turn=${user.cursor}`
    : "";
  const last = activities[activities.length - 1];
  const activity = useMemo(
    () => (running && last ? parseActivity(last) : null),
    [running, last],
  );
  const metrics = answer?.metrics;
  const start = Date.parse(user?.created_at || "");
  const end = Date.parse(
    interruption?.created_at ||
      answer?.created_at ||
      last?.created_at ||
      user?.activityTime ||
      "",
  );
  const duration = metrics?.durationMs || end - start;
  const hasTime = Number.isFinite(duration) && duration >= 0;
  const status = interruption ? "已中断" : failed ? "执行失败" : "";
  const label = running
    ? answer?.content
      ? "正在生成回答"
      : liveLabel(activity)
    : [
        status,
        hasTime
          ? (metrics?.durationMs ? "用时 " : "用时约 ") +
            formatElapsed(duration)
          : "",
      ]
        .filter(Boolean)
        .join(" · ") || "执行明细";
  if (!running && !status && !answer && !last && !url) return null;
  if (!running && !status && !metrics && !last && !hasTime && !url) return null;
  return (
    <div className="turn-progress">
      <button
        type="button"
        className="turn-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {running && <span className="live-status-spinner" aria-hidden="true" />}
        <span className="turn-label" aria-live={running ? "polite" : "off"}>
          {label}
        </span>
        {running && Number.isFinite(start) && <LiveElapsed start={start} />}
        <ChevronRight size={14} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="turn-detail">
          <ActivityHistory
            url={url}
            live={activities}
            running={running}
            last={last}
            activity={activity}
          />
          {metrics && (
            <div className="turn-usage">
              输入 {(metrics.inputTokens ?? 0).toLocaleString()} · 输出{" "}
              {(metrics.outputTokens ?? 0).toLocaleString()} tokens
              {!!metrics.cacheReadTokens && (
                <> · 缓存读取 {metrics.cacheReadTokens.toLocaleString()}</>
              )}
              {!!metrics.cacheCreationTokens && (
                <> · 缓存写入 {metrics.cacheCreationTokens.toLocaleString()}</>
              )}
            </div>
          )}
          {interruption?.created_at && (
            <span>
              用户已中断此次回复 <MessageTime value={interruption.created_at} />
            </span>
          )}
          {!url && !last && !metrics && !interruption && (
            <span>{running ? "等待执行记录…" : "没有更多执行记录"}</span>
          )}
        </div>
      )}
    </div>
  );
}

function MessageTime({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <time
      className="message-time"
      dateTime={value}
      title={date.toLocaleString("zh-CN")}
    >
      {date
        .toLocaleString("zh-CN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
        .replaceAll("/", "-")}
    </time>
  );
}

function HighlightedComposerInput({ value }: { value: string }) {
  const parts: React.ReactNode[] = [];
  const tokenPattern = /(^|\s)(\/[^\s]*|@(?:"[^"]*"|[^\s@]*))/gm;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(value))) {
    const tokenStart = match.index + match[1].length;
    if (tokenStart > cursor) parts.push(value.slice(cursor, tokenStart));
    parts.push(
      <mark
        className={match[2].startsWith("@") ? "mention" : "command"}
        key={`${tokenStart}-${match[2]}`}
      >
        {match[2]}
      </mark>,
    );
    cursor = tokenStart + match[2].length;
  }
  if (cursor < value.length) parts.push(value.slice(cursor));
  return (
    <>
      {parts}
      {value.endsWith("\n") ? "\u200b" : null}
    </>
  );
}

function buildFileTree(
  files: WorkspaceFile[],
  directories: string[],
): FileTreeNode {
  const root: FileTreeNode = {
    name: "",
    path: "",
    directories: [],
    files: [],
  };
  const nodes = new Map<string, FileTreeNode>([["", root]]);
  const ensureDirectory = (directoryPath: string) => {
    const existing = nodes.get(directoryPath);
    if (existing) return existing;
    const parts = directoryPath.split("/").filter(Boolean);
    let node = root;
    for (const part of parts) {
      const path = node.path ? `${node.path}/${part}` : part;
      let child = nodes.get(path);
      if (!child) {
        child = {
          name: part,
          path,
          directories: [],
          files: [],
        };
        nodes.set(path, child);
        node.directories.push(child);
      }
      node = child;
    }
    return node;
  };
  const containsHiddenDirectory = (entryPath: string, file = false) => {
    const parts = entryPath.split("/").filter(Boolean);
    const directories = file ? parts.slice(0, -1) : parts;
    return directories.some((part) => part.startsWith("."));
  };
  directories
    .filter((directory) => !containsHiddenDirectory(directory))
    .forEach(ensureDirectory);
  for (const file of files) {
    if (containsHiddenDirectory(file.path, true)) continue;
    const parts = file.path.split("/");
    const node = ensureDirectory(parts.slice(0, -1).join("/"));
    node.files.push(file);
  }
  const sortNode = (node: FileTreeNode) => {
    node.directories.sort((a, b) => a.name.localeCompare(b.name));
    node.files.sort((a, b) => a.name.localeCompare(b.name));
    node.directories.forEach(sortNode);
  };
  sortNode(root);
  return root;
}

function WorkspaceFileTree({
  files,
  directories,
  pendingEntry,
  pendingRename,
  entrySaving,
  entryError,
  renameSaving,
  renameError,
  clipboard,
  dropDirectory,
  activePath,
  onOpenFile,
  onCreateEntry,
  onCancelEntry,
  onRename,
  onCancelRename,
  onContextMenu,
  onDirectoryContextMenu,
  onDropTarget,
  onDropFiles,
}: {
  files: WorkspaceFile[];
  directories: string[];
  pendingEntry: PendingWorkspaceEntry | null;
  pendingRename: WorkspaceRenameTarget | null;
  entrySaving: boolean;
  entryError: string;
  renameSaving: boolean;
  renameError: string;
  clipboard: FileClipboard | null;
  dropDirectory: string | null;
  activePath: string;
  onOpenFile: (file: WorkspaceFile) => void;
  onCreateEntry: (name: string) => void;
  onCancelEntry: () => void;
  onRename: (name: string) => void;
  onCancelRename: () => void;
  onContextMenu: (event: React.MouseEvent, file: WorkspaceFile) => void;
  onDirectoryContextMenu: (event: React.MouseEvent, directory: string) => void;
  onDropTarget: (event: React.DragEvent, directory: string) => void;
  onDropFiles: (event: React.DragEvent, directory: string) => void;
}) {
  const root = useMemo(
    () => buildFileTree(files, directories),
    [files, directories],
  );
  const treeRef = useRef<HTMLDivElement>(null);
  const itemPositionsRef = useRef<Map<string, DOMRect>>(new Map());
  useLayoutEffect(() => {
    const tree = treeRef.current;
    if (!tree) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const previousPositions = itemPositionsRef.current;
    const nextPositions = new Map<string, DOMRect>();
    tree
      .querySelectorAll<HTMLElement>("[data-workspace-tree-path]")
      .forEach((item) => {
        const path = item.dataset.workspaceTreePath;
        if (!path) return;
        const nextPosition = item.getBoundingClientRect();
        nextPositions.set(path, nextPosition);
        if (reduceMotion || !nextPosition.width || !nextPosition.height) return;
        const previousPosition = previousPositions.get(path);
        if (!previousPosition) {
          if (previousPositions.size)
            item.animate(
              [
                { opacity: 0, transform: "translateY(-5px)" },
                { opacity: 1, transform: "translateY(0)" },
              ],
              { duration: 180, easing: "ease-out" },
            );
          return;
        }
        const offset = previousPosition.top - nextPosition.top;
        if (Math.abs(offset) < 1) return;
        item.animate(
          [
            { transform: `translateY(${offset}px)` },
            { transform: "translateY(0)" },
          ],
          { duration: 190, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
        );
      });
    itemPositionsRef.current = nextPositions;
  }, [files, directories]);
  return (
    <div className="file-tree" ref={treeRef}>
      {pendingEntry?.directory === "" && (
        <WorkspaceNewEntry
          entry={pendingEntry}
          onCreate={onCreateEntry}
          onCancel={onCancelEntry}
          saving={entrySaving}
          error={entryError}
        />
      )}
      {root.directories.map((directory) => (
        <WorkspaceDirectory
          key={directory.path}
          node={directory}
          activePath={activePath}
          pendingEntry={pendingEntry}
          pendingRename={pendingRename}
          entrySaving={entrySaving}
          entryError={entryError}
          renameSaving={renameSaving}
          renameError={renameError}
          clipboard={clipboard}
          dropDirectory={dropDirectory}
          onOpenFile={onOpenFile}
          onCreateEntry={onCreateEntry}
          onCancelEntry={onCancelEntry}
          onRename={onRename}
          onCancelRename={onCancelRename}
          onContextMenu={onContextMenu}
          onDirectoryContextMenu={onDirectoryContextMenu}
          onDropTarget={onDropTarget}
          onDropFiles={onDropFiles}
        />
      ))}
      {root.files.map((file) => (
        <WorkspaceFileRow
          key={file.path}
          file={file}
          active={file.path === activePath}
          renaming={pendingRename?.path === file.path}
          clipboardOperation={
            clipboard?.file.path === file.path ? clipboard.operation : null
          }
          onOpenFile={onOpenFile}
          onRename={onRename}
          onCancelRename={onCancelRename}
          nameSaving={renameSaving}
          nameError={renameError}
          onContextMenu={onContextMenu}
          onDropTarget={onDropTarget}
          onDropFiles={onDropFiles}
        />
      ))}
    </div>
  );
}

function WorkspaceNewEntry({
  entry,
  onCreate,
  onCancel,
  saving,
  error,
}: {
  entry: PendingWorkspaceEntry;
  onCreate: (name: string) => void;
  onCancel: () => void;
  saving: boolean;
  error: string;
}) {
  const [name, setName] = useState("");
  return (
    <div className="workspace-entry-wrap">
      <div
        className="workspace-new-entry"
        title={
          entry.directory ? `创建于 ${entry.directory}` : "创建于工作区根目录"
        }
      >
        <span className="workspace-file-icon" aria-hidden="true">
          <AppIcon icon={entry.kind === "folder" ? faFolder : faFile} />
        </span>
        <input
          autoFocus
          disabled={saving}
          value={name}
          aria-label={entry.kind === "folder" ? "新文件夹名称" : "新文件名称"}
          placeholder={entry.kind === "folder" ? "文件夹名称" : "文件名称"}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            } else if (event.key === "Enter") {
              event.preventDefault();
              onCreate(name);
            }
          }}
        />
        <span className="workspace-entry-actions">
          <button
            type="button"
            disabled={saving}
            aria-label="保存名称"
            onClick={() => onCreate(name)}
          >
            <AppIcon icon={faCheck} />
          </button>
          <button
            type="button"
            disabled={saving}
            aria-label="取消命名"
            onClick={onCancel}
          >
            <AppIcon icon={faXmark} />
          </button>
        </span>
      </div>
      {saving ? (
        <small className="workspace-entry-status">正在创建…</small>
      ) : (
        error && <small className="workspace-entry-error">{error}</small>
      )}
    </div>
  );
}

function WorkspaceDirectory({
  node,
  activePath,
  pendingEntry,
  pendingRename,
  entrySaving,
  entryError,
  renameSaving,
  renameError,
  clipboard,
  dropDirectory,
  onOpenFile,
  onCreateEntry,
  onCancelEntry,
  onRename,
  onCancelRename,
  onContextMenu,
  onDirectoryContextMenu,
  onDropTarget,
  onDropFiles,
}: {
  node: FileTreeNode;
  activePath: string;
  pendingEntry: PendingWorkspaceEntry | null;
  pendingRename: WorkspaceRenameTarget | null;
  entrySaving: boolean;
  entryError: string;
  renameSaving: boolean;
  renameError: string;
  clipboard: FileClipboard | null;
  dropDirectory: string | null;
  onOpenFile: (file: WorkspaceFile) => void;
  onCreateEntry: (name: string) => void;
  onCancelEntry: () => void;
  onRename: (name: string) => void;
  onCancelRename: () => void;
  onContextMenu: (event: React.MouseEvent, file: WorkspaceFile) => void;
  onDirectoryContextMenu: (event: React.MouseEvent, directory: string) => void;
  onDropTarget: (event: React.DragEvent, directory: string) => void;
  onDropFiles: (event: React.DragEvent, directory: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const creatingHere = pendingEntry?.directory === node.path;
  useEffect(() => {
    if (creatingHere) setOpen(true);
  }, [creatingHere]);
  return (
    <details
      className={`file-directory${dropDirectory === node.path ? " drop-target" : ""}`}
      data-workspace-tree-path={`directory:${node.path}`}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {pendingRename?.kind === "folder" && pendingRename.path === node.path ? (
        <WorkspaceRenameEntry
          target={pendingRename}
          iconType={faFolder}
          onRename={onRename}
          onCancel={onCancelRename}
          saving={renameSaving}
          error={renameError}
        />
      ) : (
        <summary
          title={node.path}
          onContextMenu={(event) => onDirectoryContextMenu(event, node.path)}
          onDragEnter={(event) => onDropTarget(event, node.path)}
          onDragOver={(event) => onDropTarget(event, node.path)}
          onDrop={(event) => onDropFiles(event, node.path)}
        >
          <span className="directory-chevron">
            <ChevronRight aria-hidden="true" />
          </span>
          <span className="directory-icon" aria-hidden="true">
            <AppIcon icon={faFolder} />
          </span>
          <span>{node.name}</span>
        </summary>
      )}
      {open && (
        <div className="file-directory-children">
          {pendingEntry?.directory === node.path && (
            <WorkspaceNewEntry
              entry={pendingEntry}
              onCreate={onCreateEntry}
              onCancel={onCancelEntry}
              saving={entrySaving}
              error={entryError}
            />
          )}
          {node.directories.map((directory) => (
            <WorkspaceDirectory
              key={directory.path}
              node={directory}
              activePath={activePath}
              pendingEntry={pendingEntry}
              pendingRename={pendingRename}
              entrySaving={entrySaving}
              entryError={entryError}
              renameSaving={renameSaving}
              renameError={renameError}
              clipboard={clipboard}
              dropDirectory={dropDirectory}
              onOpenFile={onOpenFile}
              onCreateEntry={onCreateEntry}
              onCancelEntry={onCancelEntry}
              onRename={onRename}
              onCancelRename={onCancelRename}
              onContextMenu={onContextMenu}
              onDirectoryContextMenu={onDirectoryContextMenu}
              onDropTarget={onDropTarget}
              onDropFiles={onDropFiles}
            />
          ))}
          {node.files.map((file) => (
            <WorkspaceFileRow
              key={file.path}
              file={file}
              active={file.path === activePath}
              renaming={pendingRename?.path === file.path}
              clipboardOperation={
                clipboard?.file.path === file.path ? clipboard.operation : null
              }
              onOpenFile={onOpenFile}
              onRename={onRename}
              onCancelRename={onCancelRename}
              nameSaving={renameSaving}
              nameError={renameError}
              onContextMenu={onContextMenu}
              onDropTarget={onDropTarget}
              onDropFiles={onDropFiles}
            />
          ))}
        </div>
      )}
    </details>
  );
}

function fileTypeIcon(filename: string) {
  const lower = filename.toLowerCase();
  const extension = lower.includes(".") ? lower.split(".").pop() || "" : "";
  if (["ts", "tsx"].includes(extension)) return faFileCode;
  if (["js", "jsx", "mjs", "cjs"].includes(extension)) return faFileCode;
  if (extension === "py") return faFileCode;
  if (["html", "htm", "vue", "svelte"].includes(extension)) return faFileCode;
  if (["css", "scss", "sass", "less"].includes(extension)) return faPalette;
  if (["md", "mdx", "markdown"].includes(extension)) return faFileLines;
  if (["json", "jsonc", "yaml", "yml", "toml", "xml"].includes(extension))
    return faSliders;
  if (
    ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "bmp"].includes(
      extension,
    )
  )
    return faFileImage;
  if (extension === "pdf") return faFilePdf;
  if (["doc", "docx", "odt", "rtf", "txt"].includes(extension))
    return faFileLines;
  if (["csv", "xls", "xlsx", "parquet"].includes(extension)) return faFileExcel;
  if (["zip", "tar", "gz", "tgz", "rar", "7z"].includes(extension))
    return faFileZipper;
  if (["sh", "bash", "zsh", "fish", "ps1"].includes(extension))
    return faTerminal;
  if (["sql", "db", "sqlite", "sqlite3"].includes(extension)) return faDatabase;
  if (
    ["mp3", "wav", "ogg", "m4a", "flac", "mp4", "mov", "webm"].includes(
      extension,
    )
  )
    return faFileVideo;
  if (lower === "dockerfile" || lower.startsWith("dockerfile.")) return faBox;
  if (lower === "makefile" || lower === "justfile") return faGear;
  if (lower === ".env" || lower.startsWith(".env.")) return faKey;
  return faFile;
}

function legacyFileTypeIcon(filename: string) {
  const extension = filename.toLowerCase().split(".").pop() || "";
  if (
    ["ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "html", "css"].includes(
      extension,
    )
  )
    return legacyFileCode;
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "ico"].includes(extension))
    return legacyFileImage;
  if (extension === "pdf") return legacyFilePdf;
  if (["csv", "xls", "xlsx", "parquet"].includes(extension))
    return legacyFileExcel;
  if (["zip", "tar", "gz", "tgz", "rar", "7z"].includes(extension))
    return legacyFileZipper;
  if (
    ["mp3", "wav", "ogg", "m4a", "flac", "mp4", "mov", "webm"].includes(
      extension,
    )
  )
    return legacyFileVideo;
  if (["md", "mdx", "txt", "doc", "docx", "rtf"].includes(extension))
    return legacyFileLines;
  return legacyFile;
}

function WorkspaceFileRow({
  file,
  active,
  renaming,
  clipboardOperation,
  onOpenFile,
  onRename,
  onCancelRename,
  nameSaving,
  nameError,
  onContextMenu,
  onDropTarget,
  onDropFiles,
}: {
  file: WorkspaceFile;
  active: boolean;
  renaming: boolean;
  clipboardOperation: "copy" | "cut" | null;
  onOpenFile: (file: WorkspaceFile) => void;
  onRename: (name: string) => void;
  onCancelRename: () => void;
  nameSaving: boolean;
  nameError: string;
  onContextMenu: (event: React.MouseEvent, file: WorkspaceFile) => void;
  onDropTarget: (event: React.DragEvent, directory: string) => void;
  onDropFiles: (event: React.DragEvent, directory: string) => void;
}) {
  const iconType = fileTypeIcon(file.name);
  if (renaming)
    return (
      <WorkspaceRenameEntry
        target={{ ...file, kind: "file" }}
        iconType={iconType}
        onRename={onRename}
        onCancel={onCancelRename}
        saving={nameSaving}
        error={nameError}
      />
    );
  return (
    <button
      type="button"
      className={`workspace-file${active ? " active" : ""}${clipboardOperation ? ` clipboard-${clipboardOperation}` : ""}`}
      data-workspace-tree-path={`file:${file.path}`}
      title={`${file.path} · ${formatFileSize(file.size)}`}
      onClick={() => onOpenFile(file)}
      onContextMenu={(event) => onContextMenu(event, file)}
      onDragEnter={(event) =>
        onDropTarget(event, file.path.split("/").slice(0, -1).join("/"))
      }
      onDragOver={(event) =>
        onDropTarget(event, file.path.split("/").slice(0, -1).join("/"))
      }
      onDrop={(event) =>
        onDropFiles(event, file.path.split("/").slice(0, -1).join("/"))
      }
    >
      <span className="workspace-file-icon" aria-hidden="true">
        <AppIcon icon={iconType} />
      </span>
      <span>{file.name}</span>
      <small>{formatFileSize(file.size)}</small>
    </button>
  );
}

function WorkspaceRenameEntry({
  target,
  iconType,
  onRename,
  onCancel,
  saving,
  error,
}: {
  target: WorkspaceRenameTarget;
  iconType: ReturnType<typeof fileTypeIcon>;
  onRename: (name: string) => void;
  onCancel: () => void;
  saving: boolean;
  error: string;
}) {
  const [name, setName] = useState(target.name);
  return (
    <div className="workspace-entry-wrap">
      <div className="workspace-new-entry workspace-rename-entry">
        <span className="workspace-file-icon" aria-hidden="true">
          <AppIcon icon={iconType} />
        </span>
        <input
          autoFocus
          disabled={saving}
          aria-label={`重命名 ${target.name}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onFocus={(event) => {
            const extensionIndex =
              target.kind === "file" ? target.name.lastIndexOf(".") : -1;
            event.currentTarget.setSelectionRange(
              0,
              extensionIndex > 0 ? extensionIndex : target.name.length,
            );
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            } else if (event.key === "Enter") {
              event.preventDefault();
              onRename(name);
            }
          }}
        />
        <span className="workspace-entry-actions">
          <button
            type="button"
            disabled={saving}
            aria-label="保存名称"
            onClick={() => onRename(name)}
          >
            <AppIcon icon={faCheck} />
          </button>
          <button
            type="button"
            disabled={saving}
            aria-label="取消重命名"
            onClick={onCancel}
          >
            <AppIcon icon={faXmark} />
          </button>
        </span>
      </div>
      {saving ? (
        <small className="workspace-entry-status">正在保存…</small>
      ) : (
        error && <small className="workspace-entry-error">{error}</small>
      )}
    </div>
  );
}

const ActivityCard = memo(function ActivityCard({
  activity,
  inProgress = false,
}: {
  activity: Activity;
  inProgress?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (activity.kind === "narration") {
    return (
      <div className="activity-narration">
        <span className="activity-icon" aria-hidden="true">
          ✦
        </span>
        <div className="activity-narration-content">
          <ReactMarkdown>{activity.detail || ""}</ReactMarkdown>
        </div>
      </div>
    );
  }
  const title = activityDisplayTitle(activity);
  const icon =
    activity.kind === "thinking"
      ? "✦"
      : activity.kind === "status"
        ? "◌"
        : activity.isError
          ? "×"
          : activity.kind === "tool" && activity.output != null
            ? "✓"
            : activity.kind === "tool_result"
              ? "✓"
              : "⌘";
  return (
    <details
      onToggle={(event) => setExpanded(event.currentTarget.open)}
      className={`activity-card ${activity.kind} ${activity.isError ? "failed" : ""} ${inProgress ? "in-progress" : ""}`}
    >
      <summary>
        <span className="activity-icon">
          {activity.kind === "tool" &&
          isWebSearch(activity) &&
          !activity.isError ? (
            <Search size={14} aria-hidden="true" />
          ) : (
            icon
          )}
        </span>
        <span className="activity-label">
          <strong>{title.keyword}</strong>
          {title.description && (
            <span className="activity-description">{title.description}</span>
          )}
          {inProgress && activity.kind === "tool" && (
            <span className="activity-running">
              Running<span aria-hidden="true">…</span>
            </span>
          )}
        </span>
        {(activity.detail || activity.output != null) && (
          <small aria-label="展开详情">&gt;</small>
        )}
      </summary>
      {expanded && (activity.detail || activity.output != null) && (
        <ActivityDetail activity={activity} />
      )}
    </details>
  );
}, sameActivityCard);

function sameActivityCard(
  previous: { activity: Activity; inProgress?: boolean },
  next: { activity: Activity; inProgress?: boolean },
) {
  return (
    previous.inProgress === next.inProgress &&
    previous.activity.kind === next.activity.kind &&
    previous.activity.label === next.activity.label &&
    previous.activity.detail === next.activity.detail &&
    previous.activity.output === next.activity.output &&
    previous.activity.isError === next.activity.isError &&
    previous.activity.toolName === next.activity.toolName &&
    previous.activity.toolUseId === next.activity.toolUseId
  );
}

function ActivityDetail({ activity }: { activity: Activity }) {
  if (activity.kind === "thinking") {
    return (
      <div className="thinking-markdown">
        <ReactMarkdown>{activity.detail || ""}</ReactMarkdown>
      </div>
    );
  }
  if (activity.kind === "tool") {
    if (isWebSearch(activity)) {
      const search = webSearchPresentation(activity);
      return (
        <div className="activity-detail web-search-detail">
          {search.input ? (
            <div className="web-search-query">
              <Search size={14} aria-hidden="true" />
              <div>
                <span>搜索内容</span>
                <p>{search.input}</p>
              </div>
            </div>
          ) : (
            <p className="web-search-empty">
              {activity.isError
                ? "搜索失败"
                : activity.output != null
                  ? "搜索已完成"
                  : "正在搜索…"}
            </p>
          )}
          {search.output ? (
            <div className="tool-io">
              <section className={activity.isError ? "io-error" : ""}>
                <b>OUT</b>
                <pre>{search.output}</pre>
              </section>
            </div>
          ) : null}
        </div>
      );
    }
    const input = formatActivityInput(activity);
    const isEdit = ["Edit", "MultiEdit", "apply_patch"].includes(
      activity.toolName || activity.label.split(" ")[0],
    );
    if (isEdit) {
      return (
        <div className="activity-detail edit-files-detail">
          <EditFilesDiff detail={activity.detail || ""} />
          {activity.output != null ? (
            <div className="tool-io">
              <section className={activity.isError ? "io-error" : ""}>
                <b>OUT</b>
                <pre>{activity.output || "(no output)"}</pre>
              </section>
            </div>
          ) : null}
        </div>
      );
    }
    return (
      <div className="activity-detail tool-io">
        <section>
          <b>IN</b>
          <pre>{input}</pre>
        </section>
        {activity.output != null && (
          <section className={activity.isError ? "io-error" : ""}>
            <b>OUT</b>
            <pre>{activity.output || "(no output)"}</pre>
          </section>
        )}
      </div>
    );
  }
  return <pre>{activity.detail}</pre>;
}

function activityDisplayLabel(activity: Activity) {
  if (activity.kind !== "tool") return activity.label;
  try {
    const input = JSON.parse(activity.detail || "{}") as Record<
      string,
      unknown
    >;
    const name = activity.toolName || activity.label;
    const compact = (value: unknown) => {
      const text = String(value || "")
        .replace(/\s+/g, " ")
        .trim();
      return text.length > 140 ? `${text.slice(0, 139)}…` : text;
    };
    const withValue = (label: string, value: unknown) => {
      const text = compact(value);
      return text ? `${label} ${text}` : label;
    };
    if (name === "Read")
      return withValue("Read", input.file_path || input.path);
    if (["Write", "Edit", "MultiEdit"].includes(name))
      return withValue(name, input.file_path || input.path);
    if (name === "Bash")
      return withValue("Bash", input.description || input.command);
    if (name === "Agent" || name === "Task")
      return withValue(
        "Agent",
        input.description || input.subagent_type || input.prompt,
      );
    if (name === "Glob" || name === "Grep")
      return withValue(name, input.pattern);
    if (name === "WebFetch") return withValue(name, input.url);
    if (name === "WebSearch") return withValue(name, input.query);
    if (name === "Skill") return withValue(name, input.skill || input.name);
    if (name === "mcp__ui__ask_user") return "Ask user";
    return activity.label;
  } catch {
    return activity.label;
  }
}

function activityDisplayTitle(activity: Activity) {
  if (activity.kind === "tool" && isWebSearch(activity))
    return {
      keyword: "WebSearch",
      description: webSearchPresentation(activity).description,
    };
  const label = activityDisplayLabel(activity);
  if (activity.kind !== "tool") return { keyword: label, description: "" };
  const rawName = activity.toolName || activity.label.split(" ")[0];
  const keyword =
    rawName === "Task"
      ? "Agent"
      : rawName === "mcp__ui__ask_user"
        ? "Ask user"
        : rawName;
  const description = label.startsWith(`${keyword} `)
    ? label.slice(keyword.length + 1)
    : label === keyword
      ? ""
      : label;
  return { keyword, description };
}

function formatActivityInput(activity: Activity) {
  try {
    const input = JSON.parse(activity.detail || "{}") as Record<
      string,
      unknown
    >;
    const name = activity.toolName || activity.label.split(" ")[0];
    if (name === "Bash" && input.command != null) return String(input.command);
    if (name === "Read") {
      const fields = [
        input.file_path || input.path,
        input.offset != null ? `offset: ${input.offset}` : "",
        input.limit != null ? `limit: ${input.limit}` : "",
      ].filter(Boolean);
      return fields.join("\n");
    }
    if ((name === "Agent" || name === "Task") && input.prompt != null)
      return String(input.prompt);
    return JSON.stringify(input, null, 2);
  } catch {
    return activity.detail || "";
  }
}
const rootElement = document.getElementById("root")!;
const reactRoot = import.meta.hot?.data.reactRoot ?? createRoot(rootElement);
if (import.meta.hot) import.meta.hot.data.reactRoot = reactRoot;
reactRoot.render(<App />);
