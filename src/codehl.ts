// Syntax colours for ``` code blocks in notes: the editor (while editing the source) and the rendered block
// (widget, hover preview, Export PDF) share one language table and the .tok-* classes styled in styles.css.
import { StreamLanguage, type Language, type StreamParser } from "@codemirror/language";
import { classHighlighter, highlightCode } from "@lezer/highlight";
import { standardSQL, pgSQL, mySQL, sqlite } from "@codemirror/legacy-modes/mode/sql";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { python } from "@codemirror/legacy-modes/mode/python";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { go } from "@codemirror/legacy-modes/mode/go";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { javascript, json, typescript } from "@codemirror/legacy-modes/mode/javascript";
import { css, sCSS } from "@codemirror/legacy-modes/mode/css";
import { xml, html } from "@codemirror/legacy-modes/mode/xml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { c, cpp, csharp, java, kotlin } from "@codemirror/legacy-modes/mode/clike";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { diff } from "@codemirror/legacy-modes/mode/diff";

// Untagged blocks and languages without a mode (PHP, ...): strings, comments, numbers, $vars and common keywords
// of SQL / PHP / JS-like languages. ponytail: one keyword list for all; add a real mode when a language needs it.
const KW = new Set(`select from where and or not as on join left right inner outer full cross group by order having limit
offset insert into values update set delete create table alter drop index primary key foreign references distinct case when
then else end union all in is like ilike between exists cast with desc asc interval function fn return returns if elseif elif
for foreach while do switch break continue class extends implements interface trait enum new public private protected static
const let var use namespace import export from def lambda try catch finally throw raise echo print async await yield this self
struct impl mod pub match type package func go defer select begin commit rollback declare`.split(/\s+/));
const ATOMS = new Set(["true", "false", "null", "nil", "none", "undefined"]);
const generic: StreamParser<{ comment: boolean }> = {
  name: "code",
  startState: () => ({ comment: false }),
  token(s, st) {
    if (st.comment) return (s.match(/^.*?\*\//) ? (st.comment = false) : s.skipToEnd(), "comment");
    if (s.eatSpace()) return null;
    if (s.match("/*")) return ((st.comment = true), "comment");
    if (s.match(/^(\/\/|--\s|--$|#(?![\da-f]{3,6}\b)).*/i)) return "comment";
    if (s.match(/^"(?:[^"\\]|\\.)*"?/) || s.match(/^'(?:[^'\\]|\\.)*'?/) || s.match(/^`(?:[^`\\]|\\.)*`?/)) return "string";
    if (s.match(/^[$@][A-Za-z_]\w*/)) return "variable-2"; // $php / @sql variables
    if (s.match(/^(0x[\da-f]+|\d+(\.\d+)?)/i)) return "number";
    if (s.match(/^[A-Za-z_]\w*/)) {
      const w = s.current().toLowerCase();
      return KW.has(w) ? "keyword" : ATOMS.has(w) ? "atom" : s.peek() === "(" ? "def" : null;
    }
    s.next();
    return null;
  },
};

const MODES: Record<string, StreamParser<unknown>> = {
  sql: standardSQL, postgresql: pgSQL, postgres: pgSQL, mysql: mySQL, sqlite,
  bash: shell, sh: shell, shell, python, py: python, rust, rs: rust, go, powershell: powerShell, ps1: powerShell,
  js: javascript, javascript, jsx: javascript, ts: typescript, typescript, tsx: typescript, json,
  css, scss: sCSS, xml, html, vue: html, svg: xml, yaml, yml: yaml,
  c, cpp, "c++": cpp, csharp, cs: csharp, java, kotlin, kt: kotlin,
  dockerfile: dockerFile, docker: dockerFile, toml, nginx, diff, patch: diff,
} as Record<string, StreamParser<unknown>>;
const cache = new Map<string, Language>();
/** The language for a fence tag ("" / unknown → the generic one). */
export function codeLanguage(tag: string): Language {
  const key = MODES[tag.toLowerCase()] ? tag.toLowerCase() : "";
  if (!cache.has(key)) cache.set(key, StreamLanguage.define(MODES[key] ?? generic));
  return cache.get(key)!;
}

/** Colour every <pre><code> under root (marked output: class="language-x"), in place. */
export function highlightPre(root: ParentNode) {
  root.querySelectorAll<HTMLElement>("pre > code").forEach((code) => {
    const text = code.textContent ?? "";
    const tree = codeLanguage(/\blanguage-(\S+)/.exec(code.className)?.[1] ?? "").parser.parse(text);
    code.replaceChildren();
    highlightCode(text, tree, classHighlighter,
      (t, cls) => code.append(cls ? Object.assign(document.createElement("span"), { className: cls, textContent: t }) : t),
      () => code.append("\n"));
  });
}
