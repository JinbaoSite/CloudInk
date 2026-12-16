import assert from "node:assert/strict";
import test from "node:test";
import {
  findWorkspaceMentions,
  workspacePathFromToken,
  workspacePathVersion,
} from "../src/workspace-mentions.js";

test("workspace mentions keep the longest literal match, optional @ and short filenames", () => {
  const paths = ["a", "ab", "abc", "abc.ts", "目录/a+[1].md", ""];
  const text = "看 @abc.ts、目录/a+[1].md ab! a? abc";
  const matches = findWorkspaceMentions(text, paths);
  assert.deepEqual(
    matches.map((m) => text.slice(m.start, m.end)),
    ["@abc.ts", "目录/a+[1].md", "ab", "a", "abc"],
  );
  assert.equal(matches[0].path, "abc.ts");
  assert.equal(workspacePathFromToken(" @abc.ts ", paths), "abc.ts");
});
test("large file lists are indexed once and remain independent across workspaces", () => {
  const paths = Array.from(
    { length: 60000 },
    (_, i) => "folder/" + "deep/".repeat(10) + i + ".md",
  );
  const target = paths[59999];
  const version = workspacePathVersion(paths);
  assert.equal(findWorkspaceMentions("查看 @" + target, paths)[0].path, target);
  assert.equal(workspacePathVersion(paths), version);
  assert.notEqual(workspacePathVersion(["other.md"]), version);
  assert.deepEqual(findWorkspaceMentions(target, ["other.md"]), []);
});
