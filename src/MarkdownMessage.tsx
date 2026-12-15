import {
  Component,
  Fragment,
  memo,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import Markdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeMathjax from "rehype-mathjax/browser";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkMathDelimiters from "./remark-math-delimiters";
import { resolveWorkspaceLink } from "./workspace-links";
import { resolveMarkdownImageUrl } from "./workspace-preview";

const BASE_PATH = import.meta.env.BASE_URL;
let mathJaxLoader: Promise<void> | undefined;
let mathJaxQueue = Promise.resolve();

function containsMath(content: string) {
  return /(?:\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(^|[^\\])\$[^$\n]+\$)/m.test(
    content,
  );
}

async function loadMathJax() {
  if (!mathJaxLoader) {
    mathJaxLoader = (async () => {
      if (!window.MathJax?.typesetPromise) {
        // React owns the document; typeset only explicitly selected preview roots.
        window.MathJax = { startup: { typeset: false } };
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          // TeX commands can autoload sibling input/tex/extensions/*.js assets.
          // Keep those local resources alongside this bundle for workspace docs.
          script.src = `${BASE_PATH}mathjax/tex-chtml.js`;
          script.dataset.cloudinkMathjax = "true";
          script.onload = () => resolve();
          script.onerror = () => {
            script.remove();
            reject(new Error("MathJax 加载失败"));
          };
          document.head.appendChild(script);
        });
      }
      // The script load event precedes MathJax's asynchronous initialization.
      await window.MathJax?.startup?.promise;
      if (!window.MathJax?.typesetPromise)
        throw new Error("MathJax 初始化失败");
    })().catch((error) => {
      mathJaxLoader = undefined;
      throw error;
    });
  }
  return mathJaxLoader;
}

declare global {
  interface Window {
    MathJax?: {
      startup?: { typeset?: boolean; promise?: Promise<void> };
      typesetClear?: (nodes: Element[]) => void;
      typesetPromise?: (nodes: Element[]) => Promise<void>;
    };
  }
}

function RenderedMarkdown({
  children,
  streaming,
  workspacePaths,
  onOpenWorkspaceFile,
  markdownPath,
}: {
  children: string;
  streaming: boolean;
  workspacePaths: string[];
  onOpenWorkspaceFile?: (path: string) => void;
  markdownPath?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // File links change the text-node structure too. Replace the entire typeset
  // subtree when those inputs change, then typeset the fresh Markdown DOM.
  const renderKey = JSON.stringify([
    children,
    streaming,
    workspacePaths,
    markdownPath,
    Boolean(onOpenWorkspaceFile),
  ]);
  useEffect(() => {
    if (streaming || !containsMath(children)) return;
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    mathJaxQueue = mathJaxQueue
      .then(async () => {
        await loadMathJax();
        if (cancelled || !root.isConnected) return;
        await window.MathJax?.typesetPromise?.([root]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      // Wait for an in-flight typeset before releasing its MathJax records.
      mathJaxQueue = mathJaxQueue.then(() => {
        window.MathJax?.typesetClear?.([root]);
      });
    };
  }, [renderKey]);

  return (
    <div className="markdown-content" ref={rootRef} key={renderKey}>
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath, remarkMathDelimiters]}
        rehypePlugins={[
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
          rehypeMathjax,
        ]}
        components={{
          img: ({ src, alt, ...props }) => (
            <img
              src={
                markdownPath
                  ? resolveMarkdownImageUrl(
                      src,
                      markdownPath,
                      BASE_PATH.replace(/\/$/, ""),
                    )
                  : src
              }
              alt={alt || ""}
              loading="lazy"
              {...props}
            />
          ),
          a: ({ href, children: content, ...props }) => {
            const path = resolveWorkspaceLink(
              href,
              workspacePaths,
              markdownPath,
            );
            if (!path || !onOpenWorkspaceFile)
              return (
                <a href={href} {...props}>
                  {content}
                </a>
              );
            return (
              <a
                href={href}
                {...props}
                title={`在 Workspace 中打开 ${path}`}
                onClick={(event) => {
                  event.preventDefault();
                  onOpenWorkspaceFile(path);
                }}
              >
                {content}
              </a>
            );
          },
          p: ({ children: content }) => (
            <p>
              {linkWorkspaceMentions(
                content,
                workspacePaths,
                onOpenWorkspaceFile,
              )}
            </p>
          ),
          li: ({ children: content }) => (
            <li>
              {linkWorkspaceMentions(
                content,
                workspacePaths,
                onOpenWorkspaceFile,
              )}
            </li>
          ),
          td: ({ children: content }) => (
            <td>
              {linkWorkspaceMentions(
                content,
                workspacePaths,
                onOpenWorkspaceFile,
              )}
            </td>
          ),
          th: ({ children: content }) => (
            <th>
              {linkWorkspaceMentions(
                content,
                workspacePaths,
                onOpenWorkspaceFile,
              )}
            </th>
          ),
          blockquote: ({ children: content }) => (
            <blockquote>
              {linkWorkspaceMentions(
                content,
                workspacePaths,
                onOpenWorkspaceFile,
              )}
            </blockquote>
          ),
          code: ({ children: content, className }) => {
            const value = String(content).replace(/\n$/, "");
            const path = workspacePathFromToken(value, workspacePaths);
            if (!className && path && onOpenWorkspaceFile)
              return (
                <button
                  type="button"
                  className="workspace-file-mention inline-code"
                  title={`在 Workspace 中打开 ${path}`}
                  onClick={() => onOpenWorkspaceFile(path)}
                >
                  {value}
                </button>
              );
            return <code className={className}>{content}</code>;
          },
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}

function workspacePathFromToken(token: string, workspacePaths: string[]) {
  const normalized = token.trim().replace(/^@/, "");
  return workspacePaths.includes(normalized) ? normalized : null;
}

function linkWorkspaceMentions(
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
  const paths = [...workspacePaths].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(
    `(@?(?:${paths.map(escapeRegex).join("|")}))`,
    "g",
  );
  return content.split(pattern).map((part, index) => {
    const path = workspacePathFromToken(part, workspacePaths);
    return path ? (
      <button
        type="button"
        className="workspace-file-mention"
        title={`在 Workspace 中打开 ${path}`}
        onClick={() => onOpenWorkspaceFile(path)}
        key={`${path}-${index}`}
      >
        {part}
      </button>
    ) : (
      part
    );
  });
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function WorkspaceMentionText({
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

class MarkdownErrorBoundary extends Component<
  { content: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous: { content: string }) {
    if (this.state.failed && previous.content !== this.props.content)
      this.setState({ failed: false });
  }

  render() {
    if (this.state.failed)
      return <div className="markdown-fallback">{this.props.content}</div>;
    return this.props.children;
  }
}

function MarkdownMessage({
  children,
  streaming = false,
  workspacePaths = [],
  onOpenWorkspaceFile,
  markdownPath,
}: {
  children: string;
  streaming?: boolean;
  workspacePaths?: string[];
  onOpenWorkspaceFile?: (path: string) => void;
  markdownPath?: string;
}) {
  return (
    <MarkdownErrorBoundary content={children}>
      <RenderedMarkdown
        streaming={streaming}
        workspacePaths={workspacePaths}
        onOpenWorkspaceFile={onOpenWorkspaceFile}
        markdownPath={markdownPath}
      >
        {children}
      </RenderedMarkdown>
    </MarkdownErrorBoundary>
  );
}

export default memo(
  MarkdownMessage,
  (previous, next) =>
    previous.children === next.children &&
    previous.streaming === next.streaming &&
    (previous.workspacePaths === next.workspacePaths ||
      ((previous.workspacePaths?.length ?? 0) ===
        (next.workspacePaths?.length ?? 0) &&
        (previous.workspacePaths ?? []).every(
          (path, index) => path === next.workspacePaths?.[index],
        ))) &&
    previous.markdownPath === next.markdownPath &&
    Boolean(previous.onOpenWorkspaceFile) === Boolean(next.onOpenWorkspaceFile),
);
