import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

test("MathJax autoload packages are served locally for Markdown previews", async () => {
  const require = createRequire(import.meta.resolve("rehype-mathjax/browser"));
  const {
    AutoloadConfiguration,
  } = require("mathjax-full/js/input/tex/autoload/AutoloadConfiguration.js");
  const packages = Object.keys(AutoloadConfiguration.options.autoload);
  assert.ok(packages.includes("boldsymbol"));
  for (const name of packages) {
    await assert.doesNotReject(
      access(
        new URL(
          `../public/mathjax/input/tex/extensions/${name}.js`,
          import.meta.url,
        ),
      ),
      `Missing MathJax autoload resource: ${name}.js`,
    );
  }
});
