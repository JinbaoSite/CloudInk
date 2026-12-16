// Reuse one index per immutable file listing. Compiling all filenames into a
// single regexp exceeds JavaScriptCore's limit on large workspaces.
type PathIndex = {
  version: number;
  paths: Set<string>;
  lengths: Map<string, number[]>;
};
let version = 0;
const indexes = new WeakMap<string[], PathIndex>();

function indexFor(paths: string[]) {
  const cached = indexes.get(paths);
  if (cached) return cached;
  const lengths = new Map<string, number[]>();
  const lookup = new Set<string>();
  for (const path of paths) {
    if (!path) continue;
    lookup.add(path);
    const prefix = path.slice(0, 3);
    const sizes = lengths.get(prefix);
    if (!sizes) lengths.set(prefix, [path.length]);
    else if (!sizes.includes(path.length)) sizes.push(path.length);
  }
  for (const sizes of lengths.values()) sizes.sort((a, b) => b - a);
  const index = { version: ++version, paths: lookup, lengths };
  indexes.set(paths, index);
  return index;
}

export function workspacePathVersion(paths: string[]) {
  return paths.length ? indexFor(paths).version : 0;
}

export function workspacePathFromToken(token: string, paths: string[]) {
  const normalized = token.trim().replace(/^@/, "");
  return paths.length && indexFor(paths).paths.has(normalized)
    ? normalized
    : null;
}

export function findWorkspaceMentions(text: string, paths: string[]) {
  const matches: { start: number; end: number; path: string }[] = [];
  if (!paths.length || !text) return matches;
  const index = indexFor(paths);
  function matchAt(start: number) {
    const sizes = index.lengths.get(text.slice(start, start + 3));
    if (sizes) {
      for (const length of sizes) {
        if (start + length > text.length) continue;
        const path = text.slice(start, start + length);
        if (index.paths.has(path)) return path;
      }
    }
    // Paths shorter than the index prefix can occur mid-sentence too.
    for (let length = 2; length > 0; length--) {
      const short = text.slice(start, start + length);
      if (index.paths.has(short)) return short;
    }
    return null;
  }
  for (let i = 0; i < text.length;) {
    const mentioned = text[i] === "@" ? matchAt(i + 1) : null;
    const path = mentioned || matchAt(i);
    if (!path) {
      i++;
      continue;
    }
    const end = i + path.length + (mentioned ? 1 : 0);
    matches.push({ start: i, end, path });
    i = end;
  }
  return matches;
}
