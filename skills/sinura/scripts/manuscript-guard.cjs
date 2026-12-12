#!/usr/bin/env node
/**
 * sinura manuscript-guard.cjs (v1.0.0)
 * Zero-dependency offline deterministic checker for academic manuscripts (.md / .tex / .txt / .qmd).
 * Subcommands: check <path> [--strict], ledger <path>, self-test
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  ".agents",
  ".claude",
  ".cursor",
  ".gemini",
  "dist",
  "build",
  "out",
  "__pycache__",
]);

const SUPPORTED_EXTS = new Set([".md", ".tex", ".txt", ".qmd"]);

const PATTERNS = Object.freeze({
  PLACEHOLDER: /\[(CITE|DATA|METHOD|SPEC|FIG)-\d+(?::[^\]]*)?\]|\\cite\{NEEDED_[^}]+\}/g,
  TEX_VERBATIM_START: /\\begin\{(verbatim\*?|lstlisting|minted|Verbatim)\}/,
  ACA_23_COSMIC:
    /\b(di era perkembangan teknologi|dewasa ini|tidak dapat dipungkiri|in today['’]s rapidly evolving|in the era of rapid)\b/i,
  ACA_23_GENERALIZATION:
    /\b(semua orang tahu|tidak ada yang meragukan|tak seorang pun meragukan|sudah menjadi rahasia umum|everyone knows|no one can deny|nobody can deny|it goes without saying|undeniably)\b/i,
  ACA_24_HYPE:
    /\b(revolusioner|revolutionary|sempurna|tercanggih|sangat optimal|game-changer|seamless|cutting-edge|groundbreaking|unprecedented)\b/i,
  ACA_24_SOA: /\bstate-of-the-art\b/i,
  ACA_24_SOA_ALLOWED:
    /(?:\b(?:tabel|table|matriks|matrix|perbandingan|comparison)\s+state-of-the-art\b|\bstate-of-the-art\s*(?:\(soa\)|(?:matrix|table|comparison|tabel|matriks|perbandingan)\b))/i,
  ACA_26_SPACED_ENDASH: /(?:^|\s)\u2013(?:\s|$)/,
  ACA_27_EMOJI: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
  ACA_32_STATIC_REF:
    /\b((?:tabel|gambar|persamaan|bagan|grafik)\s+(?:di\s+atas|di\s+bawah(?:\s+ini)?|berikut(?:\s+ini)?)|(?:the\s+)?(?:table|figure|equation|chart)\s+(?:above|below|shown\s+(?:above|below)))\b/i,
});

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripTexComment(line) {
  let backslashes = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\") {
      backslashes += 1;
    } else if (ch === "%" && backslashes % 2 === 0) {
      return line.slice(0, i);
    } else {
      backslashes = 0;
    }
  }
  return line;
}

function readBraceGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (str[i] !== "{") return null;
  let depth = 0;
  const openIdx = i;
  for (; i < str.length; i++) {
    if (str[i] === "\\" && i + 1 < str.length) {
      i += 1;
      continue;
    }
    if (str[i] === "{") depth += 1;
    else if (str[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: str.slice(openIdx + 1, i), nextIdx: i + 1 };
      }
    }
  }
  return null;
}

function skipBracketGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (str[i] !== "[") return startIdx;
  let depth = 0;
  for (; i < str.length; i++) {
    if (str[i] === "[") depth += 1;
    else if (str[i] === "]") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return startIdx;
}

function extractTableColSpec(line) {
  const m = line.match(/\\begin\{(tabular\*?|tabularx|tabulary|longtable)\}/);
  if (!m) return null;
  const env = m[1];
  let idx = m.index + m[0].length;
  idx = skipBracketGroup(line, idx);
  if (env === "tabular*" || env === "tabularx" || env === "tabulary") {
    const widthGrp = readBraceGroup(line, idx);
    if (!widthGrp) return null;
    idx = skipBracketGroup(line, widthGrp.nextIdx);
  }
  const colGrp = readBraceGroup(line, idx);
  return colGrp ? colGrp.content : null;
}

function collectFiles(targetPath) {
  const abs = path.resolve(targetPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Path not found: ${targetPath}`);
  }
  const st = fs.statSync(abs);
  if (st.isFile()) {
    return [abs];
  }
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (SUPPORTED_EXTS.has(ext)) {
          out.push(path.join(dir, entry.name));
        }
      }
    }
  };
  walk(abs);
  return out.sort();
}

function detectYamlFrontmatterEnd(lines) {
  if (lines.length < 2 || lines[0].trim() !== "---") return -1;
  const maxScan = Math.min(lines.length, 60);
  for (let i = 1; i < maxScan; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === "---" || trimmed === "...") {
      return i;
    }
  }
  return -1;
}

function cleanTexAbstract(raw) {
  let cleaned = raw
    .split(/\r?\n/)
    .map((l) => stripTexComment(l))
    .join("\n");

  // Strip non-prose commands and their arguments
  cleaned = cleaned.replace(
    /\\(?:cite[a-zA-Z]*|label|ref|eqref|autoref|cref|Cref|pageref|nameref|vspace|hspace|index|phantom)\*?(?:\[[^\]]*\])*\{[^}]*\}/g,
    ""
  );

  // Iteratively unwrap inline formatting macros while preserving inner words
  const unwrapRe =
    /\\(?:textit|textbf|emph|underline|textrm|textsf|texttt|textsc|text|mathrm|mathbf|mathit|mbox|textsuperscript|textsubscript)\*?\{([^{}]*)\}/g;
  for (let pass = 0; pass < 6; pass++) {
    const next = cleaned.replace(unwrapRe, "$1");
    if (next === cleaned) break;
    cleaned = next;
  }

  cleaned = cleaned
    .replace(/\\([%&_#$])/g, "$1")
    .replace(/~/g, " ")
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/[{}]/g, " ")
    .trim();

  return cleaned;
}

function getActiveLines(text, isTex) {
  const lines = text.split(/\r?\n/);
  const out = [];
  if (isTex) {
    let verbatimEnv = null;
    for (const line of lines) {
      if (verbatimEnv) {
        out.push("");
        const endRe = new RegExp(`\\\\end\\{${escapeRegExp(verbatimEnv)}\\}`);
        if (endRe.test(line)) verbatimEnv = null;
        continue;
      }
      const active = stripTexComment(line);
      const vm = active.match(PATTERNS.TEX_VERBATIM_START);
      if (vm) {
        const endRe = new RegExp(`\\\\end\\{${escapeRegExp(vm[1])}\\}`);
        if (!endRe.test(active)) verbatimEnv = vm[1];
        out.push("");
        continue;
      }
      out.push(active);
    }
    return out;
  }

  const fmEnd = detectYamlFrontmatterEnd(lines);
  let inCodeFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i <= fmEnd) {
      out.push("");
      continue;
    }
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      out.push("");
      continue;
    }
    out.push(inCodeFence ? "" : line);
  }
  return out;
}

function extractAbstracts(text, isTex, precomputedActiveLines = null) {
  const activeText = (precomputedActiveLines || getActiveLines(text, isTex)).join("\n");
  const results = [];

  if (isTex) {
    const re = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/gi;
    let m;
    while ((m = re.exec(activeText)) !== null) {
      const line = activeText.slice(0, m.index).split("\n").length;
      results.push({ line, text: cleanTexAbstract(m[1]) });
    }
    return results;
  }

  const mdRe =
    /^(?:#{1,3}\s+(?:Abstrak|Abstract)\b[^\n]*|(?:\*\*|__)(?:Abstrak|Abstract)(?:\*\*|__)\s*)\n+([\s\S]*?)(?=\n#{1,3}\s+|\n(?:\*\*|__)?(?:Kata Kunci|Keywords)\b|\n(?:\*\*|__)(?:Bab|Chapter|Pendahuluan|Introduction)\b|$)/gim;
  let m;
  while ((m = mdRe.exec(activeText)) !== null) {
    const line = activeText.slice(0, m.index).split("\n").length;
    const body = m[1]
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .trim();
    results.push({ line, text: body });
  }
  return results;
}

function countWords(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length;
}

function extractPlaceholders(activeLine, relName, lineNo, placeholders) {
  PATTERNS.PLACEHOLDER.lastIndex = 0;
  let pm;
  while ((pm = PATTERNS.PLACEHOLDER.exec(activeLine)) !== null) {
    placeholders.push({ file: relName, line: lineNo, token: pm[0] });
  }
}

function scanTexStructureLine(activeLine, relName, lineNo, state) {
  let isHeadingLine = false;
  const sm = activeLine.match(/\\(chapter|section|subsection)\*?\{([^}]+)\}/);
  if (sm) {
    isHeadingLine = true;
    state.sections.push({ file: relName, line: lineNo, level: sm[1], title: sm[2] });
  }

  for (const m of activeLine.matchAll(/\\label\{([^}]+)\}/g)) {
    state.labels.add(m[1]);
    if (m[1].startsWith("eq:")) {
      state.eqLabels.push({ file: relName, line: lineNo, label: m[1] });
    }
  }

  for (const m of activeLine.matchAll(/\\(?:eq|auto|page|name|c|C)?ref\*?\{([^}]+)\}/g)) {
    for (const rawTarget of m[1].split(",")) {
      const target = rawTarget.trim();
      if (target) state.refs.push({ file: relName, line: lineNo, target });
    }
  }

  if (/\\(hline|cline)\b/.test(activeLine)) {
    state.findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-32",
      message: "Use booktabs (\\toprule, \\midrule, \\bottomrule) instead of \\hline or \\cline.",
    });
  }

  const colSpec = extractTableColSpec(activeLine);
  if (colSpec && colSpec.includes("|")) {
    state.findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-32",
      message: "Vertical grid lines '|' are forbidden in booktabs LaTeX tables.",
    });
  }

  return isHeadingLine;
}

function scanMarkdownHeading(activeLine, relName, lineNo, sections) {
  const hm = activeLine.match(/^(#{1,6})\s+(.+)/);
  if (!hm) return false;
  if (hm[1].length <= 3) {
    sections.push({ file: relName, line: lineNo, level: `h${hm[1].length}`, title: hm[2].trim() });
  }
  return true;
}

function scanProseHygieneLine(activeLine, relName, lineNo, { isTex, isHeadingLine }, findings) {
  if (PATTERNS.ACA_23_COSMIC.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-23",
      message: "Cosmic opener or generic AI filler phrase detected.",
    });
  }

  if (PATTERNS.ACA_23_GENERALIZATION.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-23",
      message: "Unsupported universal generalization or overclaiming phrase detected; anchor claims to evidence or citations.",
    });
  }

  if (PATTERNS.ACA_24_HYPE.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-24",
      message: "Hyperbolic hype adjective detected.",
    });
  } else if (!isHeadingLine && PATTERNS.ACA_24_SOA.test(activeLine) && !PATTERNS.ACA_24_SOA_ALLOWED.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-24",
      message: "Avoid subjective 'state-of-the-art' claim unless anchored to a named benchmark or SoA comparison table.",
    });
  }

  if (activeLine.includes("\u2014") || PATTERNS.ACA_26_SPACED_ENDASH.test(activeLine) || (isTex && activeLine.includes("---"))) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-26",
      message: "Parenthetical em-dash/en-dash detected; replace with comma, colon, semicolon, or hyphen.",
    });
  }

  if (PATTERNS.ACA_27_EMOJI.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-27",
      message: "Decorative emoji or pictograph detected in academic text.",
    });
  }

  if (PATTERNS.ACA_32_STATIC_REF.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-32",
      message: "Static positional reference detected; reference tables/figures by explicit number or \\ref{}.",
    });
  }
}

function scanAbstracts(text, isTex, activeLines, relName, findings) {
  const extracted = extractAbstracts(text, isTex, activeLines);
  const abstracts = [];
  for (const abs of extracted) {
    const wc = countWords(abs.text);
    const inRange = wc >= 150 && wc <= 250;
    abstracts.push({ file: relName, line: abs.line, words: wc, in_range_150_250: inRange });
    if (!inRange) {
      findings.push({
        file: relName,
        line: abs.line,
        rule: "ACA-33",
        message: `Abstract word count is ${wc} (expected 150–250 words).`,
      });
    }
  }
  return abstracts;
}

function scanText(text, relName, ext) {
  const isTex = ext === ".tex";
  const activeLines = getActiveLines(text, isTex);
  const state = {
    placeholders: [],
    findings: [],
    labels: new Set(),
    refs: [],
    sections: [],
    eqLabels: [],
  };

  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const activeLine = activeLines[i];
    if (!activeLine) continue;

    extractPlaceholders(activeLine, relName, lineNo, state.placeholders);
    const isHeadingLine = isTex
      ? scanTexStructureLine(activeLine, relName, lineNo, state)
      : scanMarkdownHeading(activeLine, relName, lineNo, state.sections);
    scanProseHygieneLine(activeLine, relName, lineNo, { isTex, isHeadingLine }, state.findings);
  }

  const abstracts = scanAbstracts(text, isTex, activeLines, relName, state.findings);

  return {
    ...state,
    abstracts,
    abstractInfo: abstracts[0] || null,
  };
}

function scanTarget(targetPath) {
  const files = collectFiles(targetPath);
  const abs = path.resolve(targetPath);
  const root = fs.statSync(abs).isDirectory() ? abs : path.dirname(abs);
  const aggregate = {
    filesCount: files.length,
    placeholders: [],
    findings: [],
    labels: new Set(),
    refs: [],
    sections: [],
    eqLabels: [],
    abstracts: [],
  };

  for (const fp of files) {
    const rel = path.relative(root, fp) || path.basename(fp);
    const ext = path.extname(fp).toLowerCase();
    const res = scanText(fs.readFileSync(fp, "utf8"), rel, ext);
    aggregate.placeholders.push(...res.placeholders);
    aggregate.findings.push(...res.findings);
    for (const l of res.labels) aggregate.labels.add(l);
    aggregate.refs.push(...res.refs);
    aggregate.sections.push(...res.sections);
    aggregate.eqLabels.push(...res.eqLabels);
    aggregate.abstracts.push(...res.abstracts);
  }

  return aggregate;
}

function runCheck(targetPath) {
  const agg = scanTarget(targetPath);

  for (const r of agg.refs) {
    if (!agg.labels.has(r.target)) {
      agg.findings.push({
        file: r.file,
        line: r.line,
        rule: "ACA-32",
        message: `Orphan \\ref{${r.target}}: matching \\label{${r.target}} not found.`,
      });
    }
  }

  let status = "PASS";
  if (agg.findings.length > 0) status = "WARNINGS";
  else if (agg.placeholders.length > 0) status = "PASS-WITH-PLACEHOLDERS";

  return {
    tool: "sinura/manuscript-guard",
    version: "1.0.0",
    status,
    files_scanned: agg.filesCount,
    open_placeholders_count: agg.placeholders.length,
    open_placeholders: agg.placeholders,
    abstracts: agg.abstracts,
    mechanical_findings_count: agg.findings.length,
    mechanical_findings: agg.findings,
  };
}

function runLedger(targetPath) {
  const agg = scanTarget(targetPath);

  return {
    tool: "sinura/manuscript-guard",
    version: "1.0.0",
    files_scanned: agg.filesCount,
    sections: agg.sections,
    equation_labels: agg.eqLabels,
    open_placeholders: agg.placeholders,
  };
}

function runSelfTest() {
  let passed = 0;
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    passed += 1;
  };

  // 1. Clean prose with valid 160-word abstract
  const cleanAbs = Array(160).fill("penelitian").join(" ");
  const cleanMd = `# Abstract\n\n${cleanAbs}\n\nKeywords: alpha, beta, gamma\n\n## Introduction\n\nSistem evaluasi berbasis bukti diterapkan pada kumpulan data uji.\n`;
  const r1 = scanText(cleanMd, "clean.md", ".md");
  assert(r1.findings.length === 0, "clean markdown should have 0 findings");
  assert(r1.placeholders.length === 0, "clean markdown should have 0 placeholders");
  assert(r1.abstractInfo && r1.abstractInfo.words === 160 && r1.abstractInfo.in_range_150_250, "abstract 160 words valid");

  // 2. Short abstract + placeholders + slop + em-dash + emoji + static ref
  const badMd = [
    "# Abstrak",
    "",
    "Abstrak terlalu singkat untuk standar IMRaD.",
    "",
    "Kata Kunci: a, b, c",
    "",
    "## Bab I",
    "Di era perkembangan teknologi saat ini, metode sempurna—yang sangat bagus 🚀—digunakan [CITE-01: topic] dengan hasil [DATA-01: acc].",
    "Lihat tabel di atas untuk rincian.",
  ].join("\n");
  const r2 = scanText(badMd, "bad.md", ".md");
  assert(r2.placeholders.length === 2, "should detect 2 placeholders");
  assert(r2.findings.some((f) => f.rule === "ACA-23"), "should detect cosmic opener ACA-23");
  assert(r2.findings.some((f) => f.rule === "ACA-24"), "should detect hype word ACA-24");
  assert(r2.findings.some((f) => f.rule === "ACA-26"), "should detect em-dash ACA-26");
  assert(r2.findings.some((f) => f.rule === "ACA-27"), "should detect emoji ACA-27");
  assert(r2.findings.some((f) => f.rule === "ACA-32"), "should detect static ref ACA-32");
  assert(r2.findings.some((f) => f.rule === "ACA-33"), "should detect short abstract ACA-33");

  // 3. LaTeX checks (\hline, tabularx vertical bar, comments, \cite{NEEDED_01}, \autoref/\cref, formatted abstract)
  const filler = Array(148).fill("metode").join(" ");
  const tex = [
    `\\begin{abstract}\\textbf{Model \\textit{deep learning}} ${filler}\\end{abstract}`,
    "% \\hline",
    "% \\label{eq:commented}",
    "\\section{Evaluasi}",
    "\\begin{table}[htbp]",
    "\\begin{tabularx}{\\textwidth}{|l|X|}",
    "\\hline",
    "Metode & Akurasi \\\\",
    "\\cite{NEEDED_01} & [DATA-02] \\\\",
    "\\end{tabularx}",
    "\\end{table}",
    "\\begin{equation}\\label{eq:loss} x = 1 \\end{equation}",
    "Lihat Persamaan~\\autoref{eq:loss} dan \\cref{tab:missing,eq:commented}.",
    "Model ini---tanpa alasan---gagal.",
  ].join("\n");
  const r3 = scanText(tex, "paper.tex", ".tex");
  assert(r3.abstracts.length === 1 && r3.abstracts[0].words === 151, "LaTeX abstract preserves formatted words");
  assert(r3.placeholders.length === 2, "should detect NEEDED_01 and DATA-02 in .tex");
  assert(r3.findings.filter((f) => f.rule === "ACA-32").length === 2, "should detect real \\hline and tabularx | but not commented \\hline");
  assert(r3.findings.some((f) => f.rule === "ACA-26"), "should detect LaTeX --- em-dash");
  assert(r3.labels.has("eq:loss") && !r3.labels.has("eq:commented"), "should ignore commented \\label");
  assert(r3.refs.some((r) => r.target === "tab:missing") && r3.refs.some((r) => r.target === "eq:commented"), "should parse \\autoref and multi-target \\cref");
  assert(r3.eqLabels.length === 1, "should extract eq label for ledger");

  // 4. Ignore code fence contents & handle bilingual abstracts
  const fencedMd = `\`\`\`text\nDi era perkembangan teknologi — 🚀\n\`\`\`\n# Abstrak\n\n${cleanAbs}\n\nKata Kunci: a, b, c\n\n# Abstract\n\nToo short.\n\nKeywords: a, b, c\n`;
  const r4 = scanText(fencedMd, "fenced.md", ".md");
  assert(r4.abstracts.length === 2, "should detect both ID and EN abstracts");
  assert(r4.findings.length === 1 && r4.findings[0].rule === "ACA-33", "should ignore fences and flag only short 2nd abstract");

  // 5. Unsupported universal generalizations (ID & EN) under ACA-23
  const overclaimMd = "Semua orang tahu bahwa model ini akurat.\nEveryone knows this approach works.\n";
  const r5 = scanText(overclaimMd, "overclaim.md", ".md");
  assert(r5.findings.filter((f) => f.rule === "ACA-23").length === 2, "should detect ID and EN universal generalizations under ACA-23");

  return { status: "ok", tests_passed: passed };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log("Usage: node manuscript-guard.cjs <check <path> [--strict] | ledger <path> | self-test>");
    process.exit(0);
  }

  try {
    if (cmd === "self-test") {
      console.log(JSON.stringify(runSelfTest(), null, 2));
      return;
    }
    if (cmd === "check") {
      const rest = args.slice(1);
      let strict = false;
      let target = null;
      for (const a of rest) {
        if (a === "--strict") strict = true;
        else if (!target) target = a;
        else throw new Error(`Unexpected argument: ${a}`);
      }
      if (!target) throw new Error("Missing target path. Usage: check <file_or_dir> [--strict]");
      const result = runCheck(target);
      console.log(JSON.stringify(result, null, 2));
      if (strict && result.status === "WARNINGS") {
        process.exit(1);
      }
      return;
    }
    if (cmd === "ledger") {
      if (!args[1]) throw new Error("Missing target path. Usage: ledger <file_or_dir>");
      console.log(JSON.stringify(runLedger(args[1]), null, 2));
      return;
    }
    throw new Error(`Unknown subcommand: ${cmd}`);
  } catch (err) {
    console.error(`manuscript-guard error: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  collectFiles,
  countWords,
  extractAbstracts,
  runCheck,
  runLedger,
  runSelfTest,
  scanText,
};

if (require.main === module) {
  main();
}
