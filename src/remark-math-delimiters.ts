import type {} from "remark-parse";
import type { Root } from "mdast";
import type { Extension as FromMarkdownExtension } from "mdast-util-from-markdown";
import type { State, Tokenizer } from "micromark-util-types";
import type { Plugin } from "unified";

declare module "micromark-util-types" {
  interface TokenTypeMap {
    cloudinkMath: "cloudinkMath";
    cloudinkMathData: "cloudinkMathData";
    cloudinkMathFlow: "cloudinkMathFlow";
  }
}

// Recognize TeX delimiters before CommonMark consumes their backslashes.
// A syntax extension leaves code spans, fenced code and escaped backslashes alone.
function mathTokenizer(flow: boolean): Tokenizer {
  return function (effects, ok, nok) {
    let closing: number;
    const tokenType = flow ? "cloudinkMathFlow" : "cloudinkMath";
    const start: State = (code) => {
      effects.enter(tokenType);
      effects.enter("cloudinkMathData");
      effects.consume(code);
      return open;
    };
    const open: State = (code) => {
      if (flow ? code !== 91 : code !== 40 && code !== 91) return nok(code);
      closing = code === 40 ? 41 : 93;
      effects.consume(code);
      return body;
    };
    const body: State = (code) => {
      if (code === null) return nok(code);
      if (code === -5 || code === -4 || code === -3) {
        effects.exit("cloudinkMathData");
        effects.enter("lineEnding");
        effects.consume(code);
        effects.exit("lineEnding");
        effects.enter("cloudinkMathData");
        return body;
      }
      effects.consume(code);
      return code === 92 ? afterSlash : body;
    };
    const afterSlash: State = (code) => {
      if (code === closing) {
        effects.consume(code);
        effects.exit("cloudinkMathData");
        effects.exit(tokenType);
        return flow ? afterFlow : ok;
      }
      if (code === 92) {
        effects.consume(code);
        return body;
      }
      return body(code);
    };
    const afterFlow: State = (code) => {
      if (code === 32 || code === -2 || code === -1) {
        effects.enter("whitespace");
        effects.consume(code);
        effects.exit("whitespace");
        return afterFlow;
      }
      return code === null || code === -5 || code === -4 || code === -3
        ? ok(code)
        : nok(code);
    };
    return start;
  };
}

const fromMarkdown: FromMarkdownExtension = {
  enter: {
    cloudinkMath(token) {
      const raw = this.sliceSerialize(token);
      this.enter(
        {
          type: "inlineMath",
          value: raw.slice(2, -2),
          data: {
            hName: "span",
            hProperties: {
              className: [
                "language-math",
                raw[1] === "[" ? "math-display" : "math-inline",
              ],
            },
            hChildren: [{ type: "text", value: raw.slice(2, -2) }],
          },
        },
        token,
      );
    },
    cloudinkMathFlow(token) {
      const raw = this.sliceSerialize(token);
      const value = raw.slice(2, -2);
      this.enter(
        {
          type: "math",
          value,
          data: {
            hName: "div",
            hProperties: { className: ["language-math", "math-display"] },
            hChildren: [{ type: "text", value }],
          },
        },
        token,
      );
    },
  },
  exit: {
    cloudinkMath(token) {
      this.exit(token);
    },
    cloudinkMathFlow(token) {
      this.exit(token);
    },
  },
};

const remarkMathDelimiters: Plugin<[], Root> = function () {
  const data = this.data();
  (data.micromarkExtensions ??= []).push({
    flow: {
      92: {
        name: "cloudinkMathFlow",
        tokenize: mathTokenizer(true),
        concrete: true,
      },
    },
    text: { 92: { name: "cloudinkMath", tokenize: mathTokenizer(false) } },
  });
  (data.fromMarkdownExtensions ??= []).push(fromMarkdown);
};

export default remarkMathDelimiters;
