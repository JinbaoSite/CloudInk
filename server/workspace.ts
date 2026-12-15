import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const MAX_EDITABLE_FILE_SIZE = 5 * 1024 * 1024;
const FILE_STAT_BATCH_SIZE = 64;

const IGNORED_WORKSPACE_DIRECTORIES = new Set([
  ".git",
  "node_modules",
  ".claude",
  ".cloudink-projects",
  ".venv",
  "venv",
  "__pycache__",
  ".cache",
  ".mypy_cache",
  ".pytest_cache",
  ".ruff_cache",
  ".next",
  "dist",
  "build",
]);

function shouldIgnoreWorkspaceDirectory(name: string) {
  return name.startsWith(".") || IGNORED_WORKSPACE_DIRECTORIES.has(name);
}

export async function listWorkspaceEntries(
  workspace: string,
  maxFiles = Infinity,
) {
  const files: Array<{
    name: string;
    path: string;
    size: number;
    modifiedAt: number;
  }> = [];
  const directories: string[] = [];
  const pending = [workspace];
  let pendingIndex = 0;
  // Bound outstanding stat requests while keeping the server responsive
  // during large scans. Ignore files removed or replaced during traversal.
  const batch: Promise<void>[] = [];
  async function addFile(absolutePath: string, name: string) {
    const stat = await fs.promises.lstat(absolutePath).catch(() => null);
    if (!stat?.isFile()) return;
    files.push({
      name,
      path: path.relative(workspace, absolutePath).split(path.sep).join("/"),
      size: stat.size,
      modifiedAt: Math.trunc(stat.mtimeMs),
    });
  }
  while (pendingIndex < pending.length && files.length <= maxFiles) {
    const directory = pending[pendingIndex++];
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(directory, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (files.length > maxFiles) break;
      if (entry.isSymbolicLink()) continue;
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!shouldIgnoreWorkspaceDirectory(entry.name)) {
          directories.push(
            path.relative(workspace, absolutePath).split(path.sep).join("/"),
          );
          pending.push(absolutePath);
        }
        continue;
      }
      if (!entry.isFile()) continue;
      batch.push(addFile(absolutePath, entry.name));
      if (
        batch.length >= FILE_STAT_BATCH_SIZE ||
        files.length + batch.length > maxFiles
      ) {
        await Promise.all(batch);
        batch.length = 0;
      }
    }
  }
  await Promise.all(batch);
  const truncated = files.length > maxFiles;
  files.sort((a, b) => a.path.localeCompare(b.path));
  if (truncated) files.splice(maxFiles);
  directories.sort((a, b) => a.localeCompare(b));
  const version = crypto
    .createHash("sha1")
    .update(
      JSON.stringify({
        truncated,
        directories,
        files: files.map((file) => [file.path, file.size, file.modifiedAt]),
      }),
    )
    .digest("base64url");
  return {
    files,
    directories,
    version,
    truncated,
  };
}

export function resolveWorkspaceFile(workspace: string, requestedPath: string) {
  if (!requestedPath || path.isAbsolute(requestedPath))
    throw new Error("文件路径无效");
  const normalized = requestedPath.split("/").join(path.sep);
  const resolved = path.resolve(workspace, normalized);
  const relative = path.relative(workspace, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("文件路径无效");
  return resolved;
}

export function resolveWorkspaceTarget(
  workspace: string,
  requestedPath: string,
) {
  if (!requestedPath || path.isAbsolute(requestedPath))
    throw new Error("文件路径无效");
  const target = resolveWorkspaceFile(workspace, requestedPath);
  const realWorkspace = fs.realpathSync(workspace);
  const parent = fs.realpathSync(path.dirname(target));
  const relative = path.relative(realWorkspace, parent);
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("文件路径无效");
  return target;
}

// Validate existing sources as well as destinations. A regular file can still
// escape through a symlink in one of its parent directories.
export function resolveWorkspaceEntry(
  workspace: string,
  requestedPath: string,
) {
  const target = resolveWorkspaceFile(workspace, requestedPath);
  if (fs.lstatSync(target).isSymbolicLink()) throw new Error("不支持符号链接");
  const realPath = fs.realpathSync(target);
  const relative = path.relative(fs.realpathSync(workspace), realPath);
  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  )
    throw new Error("文件路径无效");
  return realPath;
}

export function editableFileVersion(content: string | Buffer) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

export function resolveWorkspaceDirectory(
  workspace: string,
  requestedPath = "",
) {
  const directory = requestedPath
    ? resolveWorkspaceFile(workspace, requestedPath)
    : workspace;
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("目录无效");
  const realWorkspace = fs.realpathSync(workspace);
  const realDirectory = fs.realpathSync(directory);
  const relative = path.relative(realWorkspace, realDirectory);
  if (relative.startsWith("..") || path.isAbsolute(relative))
    throw new Error("目录无效");
  return realDirectory;
}

export function removeWorkspaceEntry(workspace: string, requestedPath: string) {
  const target = resolveWorkspaceTarget(workspace, requestedPath);
  const stat = fs.lstatSync(target);
  if (stat.isSymbolicLink()) throw new Error("不支持删除符号链接");
  const kind = stat.isDirectory() ? "folder" : stat.isFile() ? "file" : null;
  if (!kind) throw new Error("不支持删除此类型的条目");
  fs.rmSync(target, { recursive: kind === "folder", force: false });
  return { path: requestedPath, kind };
}

export function readEditableFile(workspace: string, requestedPath: string) {
  const absolutePath = resolveWorkspaceFile(workspace, requestedPath);
  const stat = fs.lstatSync(absolutePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("文件不可编辑");
  const realWorkspace = fs.realpathSync(workspace);
  const realFile = fs.realpathSync(absolutePath);
  const realRelative = path.relative(realWorkspace, realFile);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative))
    throw new Error("文件路径无效");
  if (stat.size > MAX_EDITABLE_FILE_SIZE)
    throw new Error("在线编辑仅支持 5MB 以内的文件");
  const buffer = fs.readFileSync(absolutePath);
  if (buffer.includes(0)) throw new Error("二进制文件不支持在线编辑");
  return {
    absolutePath: realFile,
    stat,
    content: buffer.toString("utf8"),
    version: editableFileVersion(buffer),
  };
}
