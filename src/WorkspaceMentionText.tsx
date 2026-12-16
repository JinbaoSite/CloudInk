import { Fragment, type ReactNode } from "react";

import { findWorkspaceMentions } from "./workspace-mentions";

export function linkWorkspaceMentions(
  content: ReactNode,
  workspacePaths: string[],
  onOpenWorkspaceFile?: (path: string) => void,
): ReactNode {
  if (!onOpenWorkspaceFile || !workspacePaths.length) return content;
  if (Array.isArray(content))
    return content.map((child, index) => (
      <Fragment key={index}>
        {linkWorkspaceMentions(child, workspacePaths, onOpenWorkspaceFile)}
      </Fragment>
    ));
  if (typeof content !== "string") return content;
  const matches = findWorkspaceMentions(content, workspacePaths);
  if (!matches.length) return content;
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const { start, end, path } of matches) {
    if (start > offset) parts.push(content.slice(offset, start));
    parts.push(
      <button
        type="button"
        className="workspace-file-mention"
        title={`在 Workspace 中打开 ${path}`}
        onClick={() => onOpenWorkspaceFile(path)}
        key={start}
      >
        {content.slice(start, end)}
      </button>,
    );
    offset = end;
  }
  if (offset < content.length) parts.push(content.slice(offset));
  return parts;
}

export default function WorkspaceMentionText({
  children,
  workspacePaths,
  onOpenWorkspaceFile,
}: {
  children: string;
  workspacePaths: string[];
  onOpenWorkspaceFile: (path: string) => void;
}) {
  return (
    <>{linkWorkspaceMentions(children, workspacePaths, onOpenWorkspaceFile)}</>
  );
}
