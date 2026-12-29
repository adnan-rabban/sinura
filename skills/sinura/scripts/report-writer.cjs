"use strict";

/**
 * sinura report-writer.cjs
 * Zero-dependency deterministic manuscript_stats calculator and symlink-safe Markdown audit report writer.
 */

const fs = require("node:fs");
const path = require("node:path");

const WORD_RE = /[A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]+(?:['\u2019-][A-Za-z0-9\u00C0-\u024F\u1E00-\u1EFF]+)*/g;
const MD_TABLE_SEP_RE = /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/;

function lstatSafe(p) {
  try {
    return fs.lstatSync(p);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return null;
    throw err;
  }
}

function safeRealpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function normalizeCmp(p) {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isPathWithin(baseDir, candidate) {
  const rel = path.relative(normalizeCmp(baseDir), normalizeCmp(candidate));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function canonicalKey(p) {
  const parentReal = safeRealpath(path.dirname(p));
  const full = safeRealpath(p) || (parentReal ? path.join(parentReal, path.basename(p)) : path.resolve(p));
  return process.platform === "win32" ? full.toLowerCase() : full;
}

function countWordsSimple(text) {
  const matches = String(text || "").match(WORD_RE);
  return matches ? matches.length : 0;
}

function cleanTexLineForStats(raw) {
  let s = String(raw || "");
  s = s.replace(
    /\\(?:cite[a-zA-Z]*|bibitem|label|ref|eqref|autoref|cref|Cref|pageref|nameref|vspace|hspace|index|phantom|usepackage|documentclass|bibliography|bibliographystyle|input|include|subfile|begin|end)\*?(?:\[[^\]]*\])*\{[^}]*\}/g,
    " "
  );
  s = s.replace(/\\(?:import|subimport)\*?\{[^}]*\}\{[^}]*\}/g, " ");
  const unwrapRe =
    /\\(?:chapter|section|subsection|subsubsection|paragraph|title|caption|textit|textbf|emph|underline|textrm|textsf|texttt|textsc|text|mathrm|mathbf|mathit|mbox|textsuperscript|textsubscript)\*?\{([^{}]*)\}/g;
  for (let pass = 0; pass < 5; pass++) {
    const next = s.replace(unwrapRe, "$1");
    if (next === s) break;
    s = next;
  }
  return s
    .replace(/\\([%&_#$])/g, "$1")
    .replace(/~/g, " ")
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanMarkdownLineForStats(raw) {
  let s = String(raw || "");
  if (MD_TABLE_SEP_RE.test(s)) return "";
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/^\s{0,3}\[\^[^\s\[\]]+\]:\s*/, "");
  s = s.replace(/\[\^[^\s\[\]]+\]/g, "");
  s = s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/^\s*#{1,6}\s+/, "");
  s = s.replace(/^\s*>\s?/, "");
  s = s.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "");
  s = s.replace(/\|/g, " ");
  s = s.replace(/[*_`~]+/g, "");
  return s.replace(/\s+/g, " ").trim();
}

function computeFileStats(activeLines, isTex, relName, referenceHeadingRe) {
  let totalWords = 0;
  let bodyWordsExclRefs = 0;
  let charsWithSpaces = 0;
  let charsWithoutSpaces = 0;
  const sections = [];

  let hasBeginDoc = false;
  if (isTex) {
    hasBeginDoc = activeLines.some((l) => /\\begin\{document\}/.test(l || ""));
  }
  let inDoc = !isTex || !hasBeginDoc;
  let inReferences = false;
  let refHeadingLevel = 0;
  let currentSection = null;
  let proseLineCount = 0;

  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const raw = String(activeLines[i] || "");
    if (!raw.trim()) continue;

    if (isTex && hasBeginDoc) {
      if (!inDoc) {
        if (/\\begin\{document\}/.test(raw)) inDoc = true;
        continue;
      }
      if (/\\end\{document\}/.test(raw)) break;
    }

    let isHeading = false;
    if (isTex) {
      if (/\\begin\{thebibliography\}/.test(raw)) {
        inReferences = true;
        currentSection = null;
        continue;
      }
      if (/\\end\{thebibliography\}/.test(raw)) {
        inReferences = false;
        continue;
      }
      const sm = raw.match(/\\(chapter|section|subsection)\*?\{([^}]+)\}/);
      if (sm) {
        isHeading = true;
        const headingTitle = cleanTexLineForStats(sm[2]);
        const level = sm[1] === "chapter" ? 1 : sm[1] === "section" ? 2 : 3;
        if (referenceHeadingRe.test(headingTitle)) {
          inReferences = true;
          refHeadingLevel = level;
        } else if (inReferences && level <= refHeadingLevel) {
          inReferences = false;
          refHeadingLevel = 0;
        }
        currentSection = { file: relName, heading: headingTitle, line: lineNo, words: 0 };
        sections.push(currentSection);
      }
    } else {
      const hm = raw.match(/^\s*(#{1,6})\s+(.+)$/);
      if (hm) {
        isHeading = true;
        const level = hm[1].length;
        const headingTitle = cleanMarkdownLineForStats(hm[2]);
        if (level <= 3 && referenceHeadingRe.test(headingTitle)) {
          inReferences = true;
          refHeadingLevel = level;
        } else if (inReferences && level <= refHeadingLevel) {
          inReferences = false;
          refHeadingLevel = 0;
        }
        currentSection = { file: relName, heading: headingTitle, line: lineNo, words: 0 };
        sections.push(currentSection);
      }
    }

    const cleaned = isTex ? cleanTexLineForStats(raw) : cleanMarkdownLineForStats(raw);
    if (!cleaned) continue;

    const w = countWordsSimple(cleaned);
    if (w === 0 && !cleaned.length) continue;

    totalWords += w;
    if (!inReferences) {
      bodyWordsExclRefs += w;
    }
    if (currentSection && !isHeading) {
      currentSection.words += w;
    }
    if (proseLineCount > 0) charsWithSpaces += 1; // single newline/space separator between lines
    proseLineCount += 1;
    charsWithSpaces += cleaned.length;
    charsWithoutSpaces += cleaned.replace(/\s+/g, "").length;
  }

  return {
    totalWords,
    bodyWordsExclRefs,
    charsWithSpaces,
    charsWithoutSpaces,
    sections,
  };
}

function mergeManuscriptStats(fileStatsList, sideNotesStatsList = []) {
  let total_words = 0;
  let body_words_excl_refs = 0;
  let chars_with_spaces = 0;
  let chars_without_spaces = 0;
  const sections = [];

  for (const st of fileStatsList) {
    total_words += st.totalWords;
    body_words_excl_refs += st.bodyWordsExclRefs;
    chars_with_spaces += st.charsWithSpaces;
    chars_without_spaces += st.charsWithoutSpaces;
    sections.push(...st.sections);
  }
  for (const st of sideNotesStatsList) {
    total_words += st.totalWords;
    chars_with_spaces += st.charsWithSpaces;
    chars_without_spaces += st.charsWithoutSpaces;
  }

  return {
    total_words,
    body_words_excl_refs,
    chars_with_spaces,
    chars_without_spaces,
    sections,
  };
}

function escapeMdCell(str) {
  return String(str || "")
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

function formatMdCodeSpan(str, { inTable = true } = {}) {
  let text = String(str || "")
    .replace(/\r?\n/g, " ")
    .trim();
  if (inTable) {
    text = text.replace(/\|/g, "\\|");
  }
  const backtickRuns = text.match(/`+/g);
  const maxRun = backtickRuns ? Math.max(...backtickRuns.map((r) => r.length)) : 0;
  const fence = "`".repeat(maxRun + 1);
  const needsPad =
    text.startsWith("`") || text.endsWith("`") || (maxRun > 0 && (text.startsWith(" ") || text.endsWith(" ")));
  return needsPad ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

function formatMarkdownAuditReport(result, stats) {
  const lines = [];
  lines.push("# sinura Manuscript Audit Report");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| :--- | :--- |");
  lines.push(`| Tool Version | \`sinura v${result.version}\` |`);
  lines.push(`| Status | **${result.status}** |`);
  lines.push(`| Files Scanned | ${result.files_scanned} |`);
  lines.push(`| Errors | ${result.errors_count ?? 0} |`);
  lines.push(`| Warnings | ${result.warnings_count ?? 0} |`);
  lines.push(`| Open Placeholders | ${result.open_placeholders_count ?? 0} |`);
  if (Array.isArray(result.ignored_rules) && result.ignored_rules.length > 0) {
    lines.push(`| Ignored Rules | ${result.ignored_rules.join(", ")} (${result.ignored_findings_count ?? 0} suppressed) |`);
  }
  if (result.blind_check_note) {
    lines.push("");
    lines.push(`> **Double-Blind Note:** ${escapeMdCell(result.blind_check_note)}`);
  }

  if (stats) {
    lines.push("");
    lines.push("## Manuscript Stats");
    lines.push("");
    lines.push("| Metric | Count |");
    lines.push("| :--- | ---: |");
    lines.push(`| Total Words | ${stats.total_words} |`);
    lines.push(`| Body Words (excl. References) | ${stats.body_words_excl_refs} |`);
    lines.push(`| Characters (with spaces) | ${stats.chars_with_spaces} |`);
    lines.push(`| Characters (without spaces) | ${stats.chars_without_spaces} |`);

    if (Array.isArray(result.abstracts) && result.abstracts.length > 0) {
      lines.push("");
      lines.push("### Abstracts");
      lines.push("");
      lines.push("| Location | Words | Expected Range | In Range |");
      lines.push("| :--- | ---: | :---: | :---: |");
      for (const a of result.abstracts) {
        const ok = a.in_range !== undefined ? a.in_range : a.in_range_150_250;
        const range = a.expected_range ? `${a.expected_range.min}-${a.expected_range.max}` : "150-250";
        lines.push(`| ${formatMdCodeSpan(`${a.file}:${a.line}`)} | ${a.words} | ${range} | ${ok ? "PASS" : "OUT OF RANGE"} |`);
      }
    }

    if (Array.isArray(stats.sections) && stats.sections.length > 0) {
      lines.push("");
      lines.push("### Section Word Counts");
      lines.push("");
      lines.push("| Location | Heading | Words |");
      lines.push("| :--- | :--- | ---: |");
      for (const s of stats.sections) {
        lines.push(`| ${formatMdCodeSpan(`${s.file}:${s.line}`)} | ${escapeMdCell(s.heading)} | ${s.words} |`);
      }
    }
  }

  if (result.reference_metrics) {
    const rm = result.reference_metrics;
    lines.push("");
    lines.push("## Reference Quality (.bib, informational)");
    lines.push("");
    lines.push("| Metric | Value |");
    lines.push("| :--- | :--- |");
    lines.push(`| BibTeX Scope | ${rm.total_entries} (${rm.metrics_scope || "all_bib_entries"}) |`);
    lines.push(`| 5-Year Recency | ${rm.recent_5y_pct !== null ? `${rm.recent_5y_pct}%` : "n/a"} |`);
    lines.push(`| 10-Year Recency | ${rm.recent_10y_pct !== null ? `${rm.recent_10y_pct}%` : "n/a"} |`);
    lines.push(`| Primary Venues | ${rm.primary_venue_pct !== null ? `${rm.primary_venue_pct}%` : "n/a"} |`);
  }

  lines.push("");
  lines.push("## Findings");
  lines.push("");
  const findings = Array.isArray(result.mechanical_findings) ? result.mechanical_findings : [];
  if (findings.length === 0) {
    lines.push("_No mechanical findings._");
  } else {
    const sorted = [...findings].sort((a, b) => {
      const rank = (f) => (f.severity === "error" ? 0 : 1);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.file !== b.file) return String(a.file).localeCompare(String(b.file));
      return (a.line || 0) - (b.line || 0);
    });
    lines.push("| Severity | Location | Rule | Message |");
    lines.push("| :---: | :--- | :---: | :--- |");
    for (const f of sorted) {
      lines.push(
        `| ${f.severity === "error" ? "**error**" : "warning"} | ${formatMdCodeSpan(`${f.file}:${f.line}`)} | ${formatMdCodeSpan(f.rule)} | ${escapeMdCell(f.message)} |`
      );
    }
  }

  lines.push("");
  lines.push("## Open Placeholders");
  lines.push("");
  const placeholders = Array.isArray(result.open_placeholders) ? result.open_placeholders : [];
  if (placeholders.length === 0) {
    lines.push("_No open placeholders._");
  } else {
    for (const p of placeholders) {
      lines.push(
        `- [ ] ${formatMdCodeSpan(`${p.file}:${p.line}`, { inTable: false })} — ${formatMdCodeSpan(p.token, { inTable: false })}`
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}

function assertNoSymlinkSegmentsWithin(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  if (rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`Refusing to write --report outside allowed directory: ${targetPath}`);
  }
  let current = path.resolve(baseDir);
  for (const part of rel.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const st = lstatSafe(current);
    if (st && st.isSymbolicLink()) {
      throw new Error(`Refusing to write --report through symbolic link: ${current}`);
    }
  }
}

function readFileHeaderUtf8(filePath, maxBytes = 64) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(maxBytes);
    const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead).toString("utf8").replace(/^\uFEFF/, "");
  } finally {
    fs.closeSync(fd);
  }
}

function writeMarkdownReportSafe(reportPath, markdownContent, { cwd = process.cwd(), targetRoot = null, scannedFiles = [] } = {}) {
  const raw = String(reportPath || "").trim();
  if (!raw) {
    throw new Error("Missing output file path for --report.");
  }
  if (!/\.(?:md|markdown)$/i.test(raw)) {
    throw new Error(`--report output path must end with .md or .markdown (got "${raw}").`);
  }

  const isRel = !path.isAbsolute(raw);
  const resolved = isRel ? path.resolve(cwd, raw) : path.resolve(raw);
  const parentDir = path.dirname(resolved);

  if (isRel) {
    assertNoSymlinkSegmentsWithin(cwd, resolved);
  }
  if (targetRoot && isPathWithin(targetRoot, resolved)) {
    assertNoSymlinkSegmentsWithin(targetRoot, resolved);
  }

  const parentStat = lstatSafe(parentDir);
  if (!parentStat) {
    throw new Error(`Report output directory does not exist: ${parentDir}`);
  }
  if (parentStat.isSymbolicLink()) {
    throw new Error(`Refusing to write --report inside symbolic link directory: ${parentDir}`);
  }
  if (!parentStat.isDirectory()) {
    throw new Error(`Report output parent path is not a directory: ${parentDir}`);
  }

  if (isRel) {
    const cwdReal = safeRealpath(cwd);
    const parentReal = safeRealpath(parentDir);
    if (!cwdReal || !parentReal || !isPathWithin(cwdReal, parentReal)) {
      throw new Error(`Refusing to write --report outside working directory: ${raw}`);
    }
  }

  const targetStat = lstatSafe(resolved);
  if (targetStat) {
    if (targetStat.isSymbolicLink()) {
      throw new Error(`Refusing to write --report to symbolic link: ${raw}`);
    }
    if (targetStat.isDirectory()) {
      throw new Error(`Refusing to write --report to a directory: ${raw}`);
    }
  }

  const reportKey = canonicalKey(resolved);
  for (const sf of scannedFiles) {
    if (canonicalKey(sf) === reportKey) {
      throw new Error(`Refusing to overwrite scanned manuscript file via --report: ${raw}`);
    }
  }

  // Only a previous sinura report may be replaced; any other existing file belongs to the user.
  if (targetStat) {
    const header = readFileHeaderUtf8(resolved, 64);
    if (!header.startsWith("# sinura Manuscript Audit Report")) {
      throw new Error(`Refusing to overwrite existing file that is not a sinura report via --report: ${raw}`);
    }
  }

  fs.writeFileSync(resolved, markdownContent, "utf8");
  return resolved;
}

module.exports = {
  computeFileStats,
  formatMarkdownAuditReport,
  mergeManuscriptStats,
  writeMarkdownReportSafe,
};
