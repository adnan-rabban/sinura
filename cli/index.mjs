#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SKILLS, TARGETS, resolvePointerFile, resolveSkills, resolveTargets } from "./targets.mjs";
import { createPalette, detectTheme } from "./theme.mjs";
import { getSymbols, renderError, renderInlineHeader, renderNoteBox, renderOutro } from "./ui.mjs";
import { runDoctor } from "./doctor.mjs";
import { runTui } from "./tui.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const SKILLS_ROOT = path.join(PKG_ROOT, "skills");
const GUARD_PATH = path.join(SKILLS_ROOT, "sinura", "scripts", "manuscript-guard.cjs");
const VERIFY_BIB_PATH = path.join(SKILLS_ROOT, "sinura", "scripts", "verify-bib.cjs");
const PKG = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8"));

const GUARD_SUBCOMMANDS = new Set(["check", "ledger", "self-test", "verify-bib"]);

function printHelp(themeMode) {
  const palette = createPalette(themeMode);
  renderInlineHeader(PKG.name, PKG.version, palette);
  renderNoteBox(
    "Usage",
    [
      `${palette.fg(`npx ${PKG.name}`)} ${palette.muted("[options | subcommand]")}`,
      "",
      palette.boldFg("Installer Options"),
      `${palette.accent("--skill <list>")}       sinura, sinura-structure, sinura-latex, or all`,
      `${palette.accent("--target <name>")}      agents | claude | cursor | gemini | devin |`,
      `                     kiro | qoder | windsurf | copilot | all`,
      `${palette.accent("--custom-dir <path>")}  Install into a custom skills root directory`,
      `${palette.accent("--global")}             Install into user home global skills directory`,
      `${palette.accent("--dir <path>")}         Target project directory (default: cwd)`,
      `${palette.accent("--theme <mode>")}       Color theme: auto | dark | light`,
      `${palette.accent("--update")}             Cleanly replace existing installed skill files`,
      `${palette.accent("--uninstall")}          Remove selected skill(s) from target directory`,
      `${palette.accent("--doctor")}             Read-only manuscript & installed skills diagnostics`,
      `${palette.accent("--version, -v")}        Print version`,
      `${palette.accent("--help, -h")}           Show this help`,
      "",
      palette.boldFg("Manuscript Guard Subcommands"),
      `${palette.accent("check <path> [--strict]")}  Scan .md/.tex/.txt/.qmd/.docx (TTY: readable summary; pipe: JSON)`,
      `                         Options: --final --fail-on-placeholders --json --pretty`,
      `                                  --abstract-min <N> --abstract-max <N> --lang id|en`,
      `                                  --venue thesis|journal --check-unused-bib --ref-year <YYYY>`,
      `                                  --prose-lint --blind-check --report <file.md>`,
      `                                  --ignore-rule <ACA-XX,...>`,
      `${palette.accent("ledger <path>")}            Extract headings, equation labels & open placeholders`,
      `${palette.accent("self-test")}                Run built-in manuscript-guard unit tests`,
      `${palette.accent("verify-bib <bib|ris|--doi>")}  Opt-in online .bib/.ris/DOI check (Crossref/DataCite/OpenAlex/Europe PMC)`,
      `                            Options: --doi <doi> --strict --fail-on-unverified --allow-retracted`,
      `                                     --lookup-missing-doi --mailto <email> --timeout <ms> --json --pretty`,
      `                                     (prefer OPENALEX_API_KEY env over --openalex-api-key)`,
    ],
    palette
  );
  renderOutro(
    `Examples: ${palette.muted(`npx ${PKG.name}  ·  npx ${PKG.name} check .  ·  npx ${PKG.name} --doctor`)}`,
    palette
  );
}

function expandHomeDir(inputPath) {
  if (!inputPath) return inputPath;
  if (inputPath === "~") return os.homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return path.join(os.homedir(), inputPath.slice(2));
  }
  return inputPath;
}

function requireArgValue(argv, idx, flag) {
  const val = argv[idx];
  if (!val || (val.startsWith("-") && val !== "-")) {
    renderError(`Missing value for ${flag}.`);
    process.exit(1);
  }
  return val;
}

function parseArgs(argv) {
  const opts = {
    skill: null,
    target: null,
    customDir: null,
    global: false,
    dir: process.cwd(),
    theme: "auto",
    update: false,
    uninstall: false,
    doctor: false,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--version" || arg === "-v") opts.version = true;
    else if (arg === "--doctor") opts.doctor = true;
    else if (arg === "--global" || arg === "-g") opts.global = true;
    else if (arg === "--update") opts.update = true;
    else if (arg === "--uninstall") opts.uninstall = true;
    else if (arg === "--skill" || arg === "--skills") opts.skill = requireArgValue(argv, ++i, arg);
    else if (arg === "--target") opts.target = requireArgValue(argv, ++i, arg);
    else if (arg === "--custom-dir") opts.customDir = requireArgValue(argv, ++i, arg);
    else if (arg === "--theme") opts.theme = requireArgValue(argv, ++i, arg);
    else if (arg === "--dir") opts.dir = path.resolve(expandHomeDir(requireArgValue(argv, ++i, arg)));
    else {
      renderError(`Unknown option: ${arg}`);
      process.exit(1);
    }
  }
  if (!["auto", "dark", "light"].includes(opts.theme.toLowerCase())) {
    renderError(`Invalid --theme "${opts.theme}". Allowed: auto, dark, light.`);
    process.exit(1);
  }
  return opts;
}

function lstatSafe(targetPath) {
  try {
    return fs.lstatSync(targetPath);
  } catch (err) {
    if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return null;
    throw err;
  }
}

function normalizeForComparison(p) {
  const resolved = path.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function isPathWithin(baseDir, candidatePath) {
  const normBase = normalizeForComparison(baseDir);
  const normCand = normalizeForComparison(candidatePath);
  const rel = path.relative(normBase, normCand);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

export function assertNotSymlink(targetPath, label = targetPath) {
  const st = lstatSafe(targetPath);
  if (st && st.isSymbolicLink()) {
    throw new Error(`Refusing to operate on symbolic link: ${label}`);
  }
  return st;
}

function resolveRealWithMissingTail(targetPath) {
  const abs = path.resolve(targetPath);
  const missing = [];
  let cur = abs;
  while (true) {
    const st = lstatSafe(cur);
    if (st !== null) {
      const realCur = fs.realpathSync(cur);
      return missing.length > 0 ? path.join(realCur, ...missing.reverse()) : realCur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) return abs;
    missing.push(path.basename(cur));
    cur = parent;
  }
}

export function assertNoSymlinkEscape(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!isPathWithin(resolvedBase, resolvedTarget)) {
    throw new Error(`Target path escapes intended root directory: ${targetPath}`);
  }

  const rel = path.relative(resolvedBase, resolvedTarget);
  if (rel) {
    let cur = resolvedBase;
    for (const seg of rel.split(path.sep)) {
      cur = path.join(cur, seg);
      assertNotSymlink(cur);
    }
  } else {
    assertNotSymlink(resolvedTarget);
  }

  const baseReal = resolveRealWithMissingTail(resolvedBase);
  const targetReal = resolveRealWithMissingTail(resolvedTarget);
  if (!isPathWithin(baseReal, targetReal)) {
    throw new Error(`Resolved path escapes intended root directory via symlink: ${targetPath}`);
  }
}

function resolveScopeBase(dir, destRoot, { isGlobal, customDir }) {
  const resolvedRoot = path.resolve(destRoot);
  if (customDir) {
    const resolvedDir = path.resolve(dir);
    if (isPathWithin(resolvedDir, resolvedRoot)) return resolvedDir;
    const isHomeExpanded = customDir === "~" || customDir.startsWith("~/") || customDir.startsWith("~\\");
    if (isHomeExpanded) {
      const home = path.resolve(os.homedir());
      if (isPathWithin(home, resolvedRoot)) return home;
    }
    assertNotSymlink(resolvedRoot);
    return resolvedRoot;
  }
  if (isGlobal) {
    const home = path.resolve(os.homedir());
    if (isPathWithin(home, resolvedRoot)) return home;
    if (process.platform === "win32" && process.env.APPDATA) {
      const appData = path.resolve(process.env.APPDATA);
      if (isPathWithin(appData, resolvedRoot)) return appData;
    }
    assertNotSymlink(resolvedRoot);
    return resolvedRoot;
  }
  return path.resolve(dir);
}

function copyDir(src, dest, cleanReplace = false, baseDir = path.dirname(dest)) {
  const parent = path.dirname(dest);
  assertNoSymlinkEscape(baseDir, parent);
  assertNoSymlinkEscape(baseDir, dest);
  fs.mkdirSync(parent, { recursive: true });
  assertNoSymlinkEscape(baseDir, dest);
  if (!cleanReplace || !lstatSafe(dest)) {
    fs.cpSync(src, dest, { recursive: true, force: true });
    return;
  }
  const tmp = path.join(parent, `.${path.basename(dest)}.tmp-${process.pid}-${Date.now()}`);
  assertNoSymlinkEscape(baseDir, tmp);
  try {
    fs.cpSync(src, tmp, { recursive: true, force: true });
    assertNoSymlinkEscape(baseDir, dest);
    fs.rmSync(dest, { recursive: true, force: true });
    try {
      fs.renameSync(tmp, dest);
    } catch (err) {
      if (err && (err.code === "EPERM" || err.code === "EBUSY" || err.code === "EXDEV")) {
        assertNoSymlinkEscape(baseDir, dest);
        fs.cpSync(tmp, dest, { recursive: true, force: true });
      } else {
        throw err;
      }
    }
  } finally {
    if (lstatSafe(tmp)) {
      assertNoSymlinkEscape(baseDir, tmp);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
}

const POINTER_START = "<!-- sinura:pointer:start -->";
const POINTER_END = "<!-- sinura:pointer:end -->";
const POINTER_HEADING = "## Academic Skills (sinura)";

export function stripManagedPointerBlock(content) {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const norm = content.replace(/\r\n/g, "\n");

  let updated = null;
  const startIdx = norm.indexOf(POINTER_START);
  const endIdx = startIdx !== -1 ? norm.indexOf(POINTER_END, startIdx + POINTER_START.length) : -1;
  if (startIdx !== -1 && endIdx !== -1) {
    let removeStart = startIdx;
    let removeEnd = endIdx + POINTER_END.length;
    if (removeEnd < norm.length && norm[removeEnd] === "\n") removeEnd += 1;
    if (removeStart > 0 && norm[removeStart - 1] === "\n") removeStart -= 1;
    // If block was at the very top followed by a blank line, also consume that separator newline
    if (removeStart === 0 && norm[removeEnd] === "\n") removeEnd += 1;
    updated = norm.slice(0, removeStart) + norm.slice(removeEnd);
  } else {
    // Fallback for legacy pre-v1.4.1 pointer blocks without HTML markers
    const legacyRe = /(?:^|\n)## Academic Skills \(sinura\)\n[\s\S]*?(?=\n## |\n# |$)/;
    const lm = norm.match(legacyRe);
    if (lm && lm[0].includes("manuscript-guard.cjs")) {
      let removeStart = lm.index;
      let removeEnd = lm.index + lm[0].length;
      if (removeEnd < norm.length && norm[removeEnd] === "\n") removeEnd += 1;
      if (removeStart > 0 && norm[removeStart - 1] === "\n") removeStart -= 1;
      if (removeStart === 0 && norm[removeEnd] === "\n") removeEnd += 1;
      updated = norm.slice(0, removeStart) + norm.slice(removeEnd);
    }
  }

  if (updated === null) return { changed: false, text: content };
  const cleaned = updated.length > 0 && !updated.endsWith("\n") ? `${updated}\n` : updated;
  return { changed: true, text: eol === "\r\n" ? cleaned.replace(/\n/g, "\r\n") : cleaned };
}

export function appendPointerIfMissing(dir, pointerFile, skillKeys, palette) {
  const sym = getSymbols(palette);
  const fullPath = path.resolve(dir, pointerFile);
  assertNoSymlinkEscape(dir, fullPath);
  const st = assertNotSymlink(fullPath);
  const block = [
    "",
    POINTER_START,
    POINTER_HEADING,
    "",
    "When writing, structuring, auditing, or defending academic manuscripts:",
    `1. Apply the installed academic skill(s): ${skillKeys.map((s) => `\`${s}\``).join(", ")} (invoke \`sinura\` as the single main entry point, or load \`sinura-structure\` / \`sinura-latex\` alongside it).`,
    "2. Run `node <sinura-skill-dir>/scripts/manuscript-guard.cjs check .` during read-only audits to verify placeholders, prose hygiene, LaTeX tables/refs, and abstract word counts deterministically.",
    POINTER_END,
    "",
  ].join("\n");
  if (st) {
    if (!st.isFile()) {
      throw new Error(`Refusing to modify non-regular pointer file: ${pointerFile}`);
    }
    const existing = fs.readFileSync(fullPath, "utf8");
    if (existing.includes(POINTER_START) || existing.includes(POINTER_HEADING) || existing.includes("manuscript-guard.cjs")) {
      return `${sym.done}  ${pointerFile} ${palette.muted("already references sinura academic skills")}`;
    }
    const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
    fs.appendFileSync(fullPath, `${prefix}${block}`, "utf8");
    return `${sym.ok}  Appended pointer to ${palette.fg(pointerFile)}`;
  }
  const parentDir = path.dirname(fullPath);
  assertNoSymlinkEscape(dir, parentDir);
  fs.mkdirSync(parentDir, { recursive: true });
  assertNoSymlinkEscape(dir, fullPath);
  fs.writeFileSync(fullPath, `# Agent Instructions\n${block}`, "utf8");
  return `${sym.ok}  Created ${palette.fg(pointerFile)} with skill pointer`;
}

export function removePointerIfPresent(dir, pointerFile, palette) {
  const sym = getSymbols(palette);
  const fullPath = path.resolve(dir, pointerFile);
  assertNoSymlinkEscape(dir, fullPath);
  const st = assertNotSymlink(fullPath);
  if (!st) return null;
  if (!st.isFile()) {
    throw new Error(`Refusing to modify non-regular pointer file: ${pointerFile}`);
  }
  const existing = fs.readFileSync(fullPath, "utf8");
  const { changed, text } = stripManagedPointerBlock(existing);
  if (!changed) return null;
  fs.writeFileSync(fullPath, text, "utf8");
  return `${sym.warn}  Removed pointer block from ${palette.fg(pointerFile)}`;
}

function hasAnyInstalledSkillForPointer(dir, pointerFile) {
  for (const [key, info] of Object.entries(TARGETS)) {
    if (resolvePointerFile(dir, key) !== pointerFile) continue;
    const root = path.join(dir, info.rel);
    for (const sk of Object.keys(SKILLS)) {
      if (lstatSafe(path.join(root, sk, "SKILL.md"))) return true;
    }
  }
  return false;
}

export function executeAction({ dir, skillKeys, target, customDir, isGlobal, update, uninstall, appendPointer, palette }) {
  const sym = getSymbols(palette);
  const destinations = customDir
    ? (() => {
        const root = path.resolve(dir, expandHomeDir(customDir));
        return [
          {
            label: "custom",
            root,
            baseDir: resolveScopeBase(dir, root, { isGlobal: false, customDir }),
            pointer: null,
          },
        ];
      })()
    : resolveTargets(target).map((key) => {
        const root = isGlobal ? TARGETS[key].globalDir() : path.join(dir, TARGETS[key].rel);
        return {
          label: key,
          root,
          baseDir: resolveScopeBase(dir, root, { isGlobal, customDir: null }),
          pointer: isGlobal ? null : resolvePointerFile(dir, key),
        };
      });

  const summaryLines = [];
  const needsCore = !uninstall && !skillKeys.includes("sinura") && skillKeys.some((s) => s !== "sinura");
  const missingCoreTargets = [];
  for (const destInfo of destinations) {
    assertNoSymlinkEscape(destInfo.baseDir, destInfo.root);
    for (const skillKey of skillKeys) {
      const src = path.join(SKILLS_ROOT, skillKey);
      const dest = path.join(destInfo.root, skillKey);
      assertNoSymlinkEscape(destInfo.baseDir, dest);
      const existingStat = assertNotSymlink(dest);
      if (uninstall) {
        if (existingStat) {
          const markerPath = path.join(dest, "SKILL.md");
          assertNoSymlinkEscape(destInfo.baseDir, markerPath);
          const markerStat = assertNotSymlink(markerPath);
          if (!existingStat.isDirectory() || !markerStat || !markerStat.isFile()) {
            summaryLines.push(`${sym.warn}  Skipped ${palette.fg(skillKey)} ${palette.muted(`(no SKILL.md found in ${dest})`)}`);
          } else {
            fs.rmSync(dest, { recursive: true, force: true });
            summaryLines.push(`${sym.warn}  Removed ${palette.fg(skillKey)} ${palette.muted(`(${dest})`)}`);
          }
        } else {
          summaryLines.push(`${sym.done}  Not found ${palette.muted(`${skillKey} (${dest})`)}`);
        }
        continue;
      }
      if (!fs.existsSync(src)) {
        throw new Error(`Skill source folder not found: ${src}`);
      }
      const existed = existingStat !== null;
      if (existed && !update) {
        summaryLines.push(`${sym.done}  Exists ${palette.muted(`${skillKey} — pass --update to overwrite`)}`);
        continue;
      }
      if (existed && !existingStat.isDirectory()) {
        throw new Error(`Refusing to overwrite non-directory path: ${dest}`);
      }
      copyDir(src, dest, existed && update, destInfo.baseDir);
      const verb = existed ? "Updated" : "Installed";
      summaryLines.push(`${sym.ok}  ${verb} ${palette.fg(skillKey)} ${palette.muted(`-> ${dest}`)}`);
    }
    if (needsCore && !fs.existsSync(path.join(destInfo.root, "sinura", "SKILL.md"))) {
      missingCoreTargets.push(destInfo.label);
    }
  }

  if (missingCoreTargets.length > 0) {
    summaryLines.push(
      `${sym.warn}  Note: companion skill(s) rely on ${palette.fg("sinura")} core (ACA-01..36 & manuscript-guard.cjs), which is not installed in: ${missingCoreTargets.join(", ")}.`
    );
  }

  if (appendPointer && !uninstall && !isGlobal && destinations.length === 1 && destinations[0].pointer) {
    summaryLines.push(appendPointerIfMissing(dir, destinations[0].pointer, skillKeys, palette));
  }

  if (uninstall && !isGlobal && !customDir) {
    const checkedPointers = new Set();
    for (const destInfo of destinations) {
      if (!destInfo.pointer || checkedPointers.has(destInfo.pointer)) continue;
      checkedPointers.add(destInfo.pointer);
      if (!hasAnyInstalledSkillForPointer(dir, destInfo.pointer)) {
        const cleaned = removePointerIfPresent(dir, destInfo.pointer, palette);
        if (cleaned) summaryLines.push(cleaned);
      }
    }
  }

  return summaryLines;
}

function renderPrettyCheckReport(result, palette) {
  const sym = getSymbols(palette);
  const statusColor =
    result.status === "PASS"
      ? palette.green(result.status)
      : result.status === "PASS-WITH-PLACEHOLDERS"
        ? palette.amber(result.status)
        : palette.boldFg(result.status);
  const statusIcon =
    result.status === "PASS" ? sym.ok : result.status === "PASS-WITH-PLACEHOLDERS" ? sym.warn : sym.warn;

  const findingsBreakdown =
    typeof result.errors_count === "number" && typeof result.warnings_count === "number"
      ? palette.muted(` (${result.errors_count} errors, ${result.warnings_count} warnings)`)
      : "";
  const lines = [
    `${statusIcon}  Status         ${statusColor}`,
    `${sym.done}  Files scanned  ${palette.fg(String(result.files_scanned))}`,
    `${sym.done}  Placeholders   ${palette.fg(String(result.open_placeholders_count))}`,
    `${sym.done}  Findings       ${palette.fg(String(result.mechanical_findings_count))}${findingsBreakdown}`,
  ];
  if (Array.isArray(result.ignored_rules) && result.ignored_rules.length > 0) {
    lines.push(
      `${sym.done}  Ignored rules  ${palette.muted(`${result.ignored_rules.join(", ")} (${result.ignored_findings_count ?? 0} suppressed)`)}`
    );
  }
  if (result.report_written) {
    lines.push(`${sym.ok}  Report         ${palette.fg(result.report_written)}`);
  }
  if (result.blind_check_note) {
    lines.push(`${sym.done}  Blind note     ${palette.muted(result.blind_check_note)}`);
  }

  if (Array.isArray(result.abstracts) && result.abstracts.length > 0) {
    lines.push("");
    lines.push(palette.boldFg("Abstracts"));
    for (const a of result.abstracts) {
      const ok = a.in_range !== undefined ? a.in_range : a.in_range_150_250;
      const range = a.expected_range ? `${a.expected_range.min}-${a.expected_range.max}` : "150-250";
      const mark = ok ? sym.ok : sym.warn;
      lines.push(`${mark}  ${a.file}:${a.line}  ${palette.fg(`${a.words} words`)} ${palette.muted(`(expected ${range})`)}`);
    }
  }

  if (result.reference_metrics) {
    const rm = result.reference_metrics;
    const r5 = rm.recent_5y_pct !== null ? `${rm.recent_5y_pct}%` : "n/a";
    const r10 = rm.recent_10y_pct !== null ? `${rm.recent_10y_pct}%` : "n/a";
    const prim = rm.primary_venue_pct !== null ? `${rm.primary_venue_pct}%` : "n/a";
    const entryScope =
      rm.metrics_scope === "cited_entries" && typeof rm.total_bib_entries === "number" && rm.total_bib_entries > rm.total_entries
        ? `${rm.total_entries} cited / ${rm.total_bib_entries} in .bib`
        : String(rm.total_entries);
    lines.push("");
    lines.push(palette.boldFg("Reference Quality (.bib, informational)"));
    lines.push(
      `${sym.done}  Entries: ${palette.fg(entryScope)}  ·  5y recency: ${palette.fg(r5)}  ·  10y: ${palette.fg(r10)}  ·  Primary venues: ${palette.fg(prim)}`
    );
  }

  if (Array.isArray(result.mechanical_findings) && result.mechanical_findings.length > 0) {
    lines.push("");
    lines.push(palette.boldFg("Mechanical Findings"));
    const limit = 25;
    for (const f of result.mechanical_findings.slice(0, limit)) {
      const sev = f.severity === "error" ? palette.boldFg("[error]") : palette.muted("[warn]");
      lines.push(`${sym.warn}  ${palette.muted(`${f.file}:${f.line}`)} ${sev} ${palette.accent(`[${f.rule}]`)} ${f.message}`);
    }
    if (result.mechanical_findings.length > limit) {
      lines.push(palette.muted(`   ... and ${result.mechanical_findings.length - limit} more findings (pass --json for full list).`));
    }
  }

  if (Array.isArray(result.open_placeholders) && result.open_placeholders.length > 0) {
    lines.push("");
    lines.push(palette.boldFg("Open Placeholders"));
    const limit = 20;
    for (const p of result.open_placeholders.slice(0, limit)) {
      lines.push(`${sym.done}  ${palette.muted(`${p.file}:${p.line}`)} ${palette.fg(p.token)}`);
    }
    if (result.open_placeholders.length > limit) {
      lines.push(palette.muted(`   ... and ${result.open_placeholders.length - limit} more placeholders (pass --json for full list).`));
    }
  }

  renderInlineHeader(PKG.name, PKG.version, palette);
  renderNoteBox("Manuscript Check", lines, palette);
  renderOutro(palette.muted("Pass --json for raw machine-readable output."), palette);
}

export function renderPrettyVerifyBibReport(result, palette) {
  const sym = getSymbols(palette);
  const s = result.summary || {};
  const statusColor =
    result.status === "PASS"
      ? palette.green(result.status)
      : result.status === "PASS-WITH-UNVERIFIED"
        ? palette.amber(result.status)
        : palette.boldFg(result.status);
  const statusIcon = result.status === "PASS" ? sym.ok : sym.warn;

  const lines = [
    `${statusIcon}  Status         ${statusColor}`,
    `${sym.done}  Total entries  ${palette.fg(String(s.total_entries ?? 0))}`,
    `${sym.ok}  Verified       ${palette.fg(String(s.verified ?? 0))}${s.verified_other_ra ? palette.muted(` (+${s.verified_other_ra} other RA)`) : ""}`,
    `${sym.warn}  Issues         ${palette.fg(String((s.doi_not_found ?? 0) + (s.metadata_mismatch ?? 0) + (s.invalid_doi_format ?? 0) + (s.retracted_work ?? 0)))}${s.network_error || s.rate_limited ? palette.muted(` (${(s.network_error ?? 0) + (s.rate_limited ?? 0)} network/rate)`) : ""}`,
    `${sym.done}  Unverified     ${palette.fg(String((s.unverified_no_doi ?? 0) + (s.suggested_match ?? 0) + (s.skipped_placeholder ?? 0)))}`,
  ];
  if (s.expression_of_concern > 0) {
    lines.push(`${sym.warn}  Concern        ${palette.boldFg(`${s.expression_of_concern} work(s) with an expression of concern`)}`);
  }
  if (s.retracted_work > 0) {
    lines.push(`${sym.warn}  Retracted      ${palette.boldFg(`${s.retracted_work} work(s) flagged RETRACTED`)}`);
  }

  const dupKeys = result.duplicates && Array.isArray(result.duplicates.duplicate_keys) ? result.duplicates.duplicate_keys : [];
  const dupDois = result.duplicates && Array.isArray(result.duplicates.duplicate_dois) ? result.duplicates.duplicate_dois : [];
  if (dupKeys.length > 0 || dupDois.length > 0) {
    lines.push(
      `${sym.warn}  Duplicates     ${palette.fg(`${dupKeys.length} key(s), ${dupDois.length} DOI(s)`)}`
    );
  }

  if (dupKeys.length > 0 || dupDois.length > 0) {
    lines.push("");
    lines.push(palette.boldFg("Duplicates"));
    for (const dk of dupKeys.slice(0, 10)) {
      lines.push(`${sym.warn}  Duplicate key ${palette.fg(dk.key)} ${palette.muted(`(lines ${dk.lines.join(", ")})`)}`);
    }
    for (const dd of dupDois.slice(0, 10)) {
      lines.push(`${sym.warn}  Duplicate DOI ${palette.fg(dd.doi)} ${palette.muted(`(keys: ${dd.keys.join(", ")})`)}`);
    }
  }

  if (Array.isArray(result.entries) && result.entries.length > 0) {
    lines.push("");
    lines.push(palette.boldFg("Entries"));
    const limit = 25;
    for (const e of result.entries.slice(0, limit)) {
      const icon = e.status === "VERIFIED" ? sym.ok : e.status === "SKIPPED_PLACEHOLDER" || e.status === "UNVERIFIED_NO_DOI" ? sym.done : sym.warn;
      let detail = "";
      if (e.status === "RETRACTED_WORK") {
        const reason = e.retraction_evidence?.reason || "Retracted publication";
        const notice = e.retraction_evidence?.notice_doi ? ` (notice: ${e.retraction_evidence.notice_doi})` : "";
        detail = `RETRACTED: ${reason}${notice}${e.retraction_allowed ? " [allowed]" : ""}`;
      } else if (e.status === "EXPRESSION_OF_CONCERN") {
        const reason = e.concern_evidence?.reason || "Expression of concern";
        const notice = e.concern_evidence?.notice_doi ? ` (notice: ${e.concern_evidence.notice_doi})` : "";
        detail = `EXPRESSION OF CONCERN: ${reason}${notice}`;
      } else if (e.issues && e.issues.length > 0) {
        detail = e.issues[0];
      } else if (e.suggested_doi) {
        detail = `candidate DOI: ${e.suggested_doi}${e.registry ? ` via ${e.registry}` : ""}`;
      } else if (e.file === "<cli>" && e.remote_title) {
        const yr = Array.isArray(e.remote_years) && e.remote_years.length > 0 ? ` (${e.remote_years[0]})` : "";
        const auth = e.remote_first_author ? `${e.remote_first_author} — ` : "";
        detail = `${auth}${e.remote_title}${yr}${e.registry ? ` [${e.registry}]` : ""}`;
      } else {
        detail = e.message || (e.registry ? `via ${e.registry}` : "");
      }
      const label = e.file === "<cli>" ? e.doi || e.key : `${e.file}:${e.line}`;
      lines.push(
        `${icon}  ${palette.muted(label)} ${palette.accent(`[${e.status}]`)} ${palette.fg(e.key)}${detail ? ` — ${detail}` : ""}`
      );
      if (e.published_version && e.published_version.doi) {
        lines.push(`   ${palette.muted(`↳ published version available: ${e.published_version.doi}`)}`);
      }
      if (Array.isArray(e.notes)) {
        const advisoryNotes = e.notes.filter((n) =>
          /Venue differs from Crossref container-title|Check co-authors manually/i.test(String(n || ""))
        );
        for (const note of advisoryNotes) {
          lines.push(`   ${palette.muted(`↳ ${note}`)}`);
        }
      }
      if (e.file === "<cli>" && e.open_access_url) {
        lines.push(`   ${palette.muted(`↳ open access: ${e.open_access_url}`)}`);
      }
    }
    if (result.entries.length > limit) {
      lines.push(palette.muted(`   ... and ${result.entries.length - limit} more entries (pass --json for full list).`));
    }
  }

  renderInlineHeader(PKG.name, PKG.version, palette);
  renderNoteBox("BibTeX Verification (Opt-In Online)", lines, palette);
  renderOutro(palette.muted("Pass --json for raw machine-readable output."), palette);
}

async function main() {
  const rawArgs = process.argv.slice(2);

  // Direct subcommand pass-through to manuscript-guard.cjs (with TTY-aware pretty check formatting)
  if (rawArgs.length > 0 && GUARD_SUBCOMMANDS.has(rawArgs[0])) {
    if (rawArgs[0] === "check") {
      let wantJson = false;
      let wantPretty = false;
      const forwardArgs = ["check"];
      for (const a of rawArgs.slice(1)) {
        if (a === "--json") wantJson = true;
        else if (a === "--pretty" || a === "--human") wantPretty = true;
        else forwardArgs.push(a);
      }

      const usePretty = wantPretty ? true : wantJson ? false : Boolean(process.stdout.isTTY);
      if (!usePretty) {
        const res = spawnSync(process.execPath, [GUARD_PATH, ...forwardArgs], {
          stdio: "inherit",
        });
        process.exit(res.status ?? 1);
      }

      const res = spawnSync(process.execPath, [GUARD_PATH, ...forwardArgs], {
        encoding: "utf8",
      });
      if (res.stderr) {
        process.stderr.write(res.stderr);
      }
      if (res.stdout && res.stdout.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(res.stdout);
          const themeMode = await detectTheme("auto");
          renderPrettyCheckReport(parsed, createPalette(themeMode));
        } catch {
          process.stdout.write(res.stdout);
        }
      } else if (res.stdout) {
        process.stdout.write(res.stdout);
      }
      process.exit(res.status ?? 1);
    }

    if (rawArgs[0] === "verify-bib") {
      let wantJson = false;
      let wantPretty = false;
      let wantHelp = false;
      const forwardArgs = [];
      for (const a of rawArgs.slice(1)) {
        if (a === "--json") wantJson = true;
        else if (a === "--pretty" || a === "--human") wantPretty = true;
        else {
          if (a === "--help" || a === "-h") wantHelp = true;
          forwardArgs.push(a);
        }
      }

      const usePretty = wantHelp ? false : wantPretty ? true : wantJson ? false : Boolean(process.stdout.isTTY);
      if (!usePretty) {
        const res = spawnSync(process.execPath, [VERIFY_BIB_PATH, ...forwardArgs], {
          stdio: "inherit",
        });
        process.exit(res.status ?? 1);
      }

      const res = spawnSync(process.execPath, [VERIFY_BIB_PATH, ...forwardArgs], {
        encoding: "utf8",
      });
      if (res.stderr) {
        process.stderr.write(res.stderr);
      }
      if (res.stdout && res.stdout.trim().startsWith("{")) {
        try {
          const parsed = JSON.parse(res.stdout);
          const themeMode = await detectTheme("auto");
          renderPrettyVerifyBibReport(parsed, createPalette(themeMode));
        } catch {
          process.stdout.write(res.stdout);
        }
      } else if (res.stdout) {
        process.stdout.write(res.stdout);
      }
      process.exit(res.status ?? 1);
    }

    const res = spawnSync(process.execPath, [GUARD_PATH, ...rawArgs], {
      stdio: "inherit",
    });
    process.exit(res.status ?? 1);
  }

  const opts = parseArgs(rawArgs);
  if (opts.version) {
    console.log(`${PKG.name} v${PKG.version}`);
    return;
  }

  const themeMode = await detectTheme(opts.theme);

  if (opts.help) {
    printHelp(themeMode);
    return;
  }
  if (opts.doctor) {
    runDoctor(opts.dir, PKG, themeMode);
    return;
  }

  const needsInteractive = !opts.skill || (!opts.target && !opts.customDir);
  if (needsInteractive) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      renderError("Non-interactive shell detected. Pass --skill <list|all> and --target <preset|all> (or --custom-dir <path>).");
      process.exit(1);
    }
    await runTui({
      pkg: PKG,
      dir: opts.dir,
      initialTheme: themeMode,
      initialGlobal: opts.global,
      onExecuteInstall: ({ skillKeys, target, customDir, isGlobal, update = false, appendPointer, palette }) =>
        executeAction({
          dir: opts.dir,
          skillKeys,
          target,
          customDir,
          isGlobal,
          update,
          uninstall: false,
          appendPointer,
          palette,
        }),
    });
    return;
  }

  try {
    const palette = createPalette(themeMode);
    const skillKeys = resolveSkills(opts.skill);
    renderInlineHeader(PKG.name, PKG.version, palette);
    const summaryLines = executeAction({
      dir: opts.dir,
      skillKeys,
      target: opts.target,
      customDir: opts.customDir,
      isGlobal: opts.global,
      update: opts.update,
      uninstall: opts.uninstall,
      appendPointer: false,
      palette,
    });
    renderNoteBox(opts.uninstall ? "Uninstall Summary" : "Install Summary", summaryLines, palette);
    renderOutro(
      opts.uninstall
        ? palette.muted("Done.")
        : `Ready. Start a new agent session or run ${palette.accent(`npx ${PKG.name} --doctor`)}.`,
      palette
    );
  } catch (err) {
    renderError(err.message || String(err));
    process.exit(1);
  }
}

const IS_DIRECT_RUN = (() => {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
})();

if (IS_DIRECT_RUN) {
  main();
}
