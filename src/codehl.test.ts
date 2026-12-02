// Run: node src/codehl.test.ts
import assert from "node:assert/strict";
import { classHighlighter, highlightCode } from "@lezer/highlight";
import { codeLanguage } from "./codehl.ts";

const tokens = (tag: string, src: string) => {
  const out: string[] = [];
  highlightCode(src, codeLanguage(tag).parser.parse(src), classHighlighter, (t, c) => c && out.push(`${c}:${t}`), () => {});
  return out;
};

// untagged / PHP: the generic mode
const php = tokens("", `<?php\n$dd1 = DB::table("x"); // note\n/* a\nb */ return null;`);
assert.ok(php.includes("tok-variableName2:$dd1"), php.join(" | "));
assert.ok(php.includes('tok-string:"x"'));
assert.ok(php.includes("tok-comment:// note"));
assert.ok(php.includes("tok-comment:b */"), "block comment spans lines");
assert.ok(php.includes("tok-keyword:return") && php.includes("tok-atom:null"));
// tagged: a real mode
assert.ok(tokens("SQL", "SELECT 1 -- c").includes("tok-keyword:SELECT"));
assert.ok(tokens("php", "echo 'a'").includes("tok-keyword:echo"), "unknown tag falls back to generic");
console.log("codehl ok");
