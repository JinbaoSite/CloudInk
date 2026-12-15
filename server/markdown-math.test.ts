import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import remarkMath from "remark-math";
import remarkGfm from "remark-gfm";
import rehypeMathjax from "rehype-mathjax/browser";
import remarkMathDelimiters from "../src/remark-math-delimiters.js";

function render(content: string) {
  return renderToStaticMarkup(
    createElement(Markdown, {
      remarkPlugins: [remarkGfm, remarkMath, remarkMathDelimiters],
      rehypePlugins: [rehypeMathjax],
      children: content,
    }),
  );
}

test("TeX inline delimiters survive Markdown parsing with subscripts and commands", () => {
  const formula = String.raw`\(a_1+b_2+\frac{x}{y}\)`;
  assert.equal(render(`前 ${formula} 后`), `<p>前 ${formula} 后</p>`);
  assert.equal(render(String.raw`$x_i^2$`), String.raw`<p>\(x_i^2\)</p>`);
});

test("display formulas, tables and multiline TeX retain delimiters", () => {
  assert.equal(render(String.raw`\[x_i^2\]`), String.raw`\[x_i^2\]`);
  assert.equal(render("$$\nx_i^2\n$$"), String.raw`\[x_i^2\]`);
  assert.match(render("| A |\n|---|\n| \\(a_1+b_2\\) |"), /\\\(a_1\+b_2\\\)/);
  assert.match(render("\\[\na_1+b_2\n\\]"), /\\\[\na_1\+b_2\n\\\]/);
});

test("display TeX protects equals signs and Markdown syntax before block parsing", () => {
  const formula = String.raw`\[
\operatorname{RMSNorm}(x)
=
\frac{x}{\sqrt{\frac{1}{d}\sum_{i=1}^{d}x_i^2+\epsilon}}
\odot w
\]`;
  assert.equal(
    render(`公式：\n\n${formula}\n\n- \\(d\\)：维度`),
    `<p>公式：</p>\n${formula}\n<ul>\n<li>\\(d\\)：维度</li>\n</ul>`,
  );
  assert.equal(
    render(`前文\n${formula}\n后文`),
    `<p>前文</p>\n${formula}\n<p>后文</p>`,
  );
  assert.equal(
    render(`> ${formula.replaceAll("\n", "\n> ")}`),
    `<blockquote>\n${formula}\n</blockquote>`,
  );
});

test("code, escaped delimiters and unclosed formulas remain ordinary Markdown", () => {
  assert.equal(render(String.raw`\(unclosed`), "<p>(unclosed</p>");
  assert.equal(
    render(String.raw`\\(literal\\)`),
    String.raw`<p>\(literal\)</p>`,
  );
  assert.equal(render("`\\(x_i\\)`"), String.raw`<p><code>\(x_i\)</code></p>`);
  assert.equal(
    render("```tex\n\\(x_i\\)\n```"),
    '<pre><code class="language-tex">\\(x_i\\)\n</code></pre>',
  );
});
