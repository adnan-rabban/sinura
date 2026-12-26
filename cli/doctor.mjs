import fs from "node:fs";
import path from "node:path";
import { SKILLS, TARGETS } from "./targets.mjs";
import { createPalette } from "./theme.mjs";
import { getSymbols, renderInlineHeader, renderNoteBox, renderOutro } from "./ui.mjs";

const DOCTOR_IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  ".agents",
  ".claude",
  ".cursor",
  ".devin",
  ".gemini",
  ".kiro",
  ".qoder",
  ".windsurf",
  "dist",
  "build",
  "out",
  "__pycache__",
]);

const DOCTOR_IGNORE_NESTED_DIRS = new Set([
  ".github/skills",
  ".github/modernize",
]);

function detectAcademicWorkspace(dir, { maxDepth = 5, maxEntries = 2000 } = {}) {
  const found = [];
  let texCount = 0;
  let bibCount = 0;
  let risCount = 0;
  let mdCount = 0;
  let qmdCount = 0;
  let docxCount = 0;
  let seen = 0;

  const walk = (cur, depth) => {
    if (depth > maxDepth || seen >= maxEntries) return;
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    const dirName = path.basename(cur);
    for (const entry of entries) {
      if (seen >= maxEntries) break;
      seen += 1;
      if (entry.isDirectory()) {
        if (DOCTOR_IGNORE_DIRS.has(entry.name) || DOCTOR_IGNORE_NESTED_DIRS.has(`${dirName}/${entry.name}`)) {
          continue;
        }
        walk(path.join(cur, entry.name), depth + 1);
      } else if (entry.isFile()) {
        if (entry.name.startsWith("~$")) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (ext === ".tex") texCount += 1;
        else if (ext === ".bib") bibCount += 1;
        else if (ext === ".ris") risCount += 1;
        else if (ext === ".md") mdCount += 1;
        else if (ext === ".qmd") qmdCount += 1;
        else if (ext === ".docx") docxCount += 1;
      }
    }
  };

  walk(dir, 0);

  if (texCount > 0) found.push(`LaTeX (${texCount} .tex)`);
  if (bibCount > 0) found.push(`BibTeX (${bibCount} .bib)`);
  if (risCount > 0) found.push(`RIS (${risCount} .ris; verify-bib supported)`);
  if (mdCount > 0) found.push(`Markdown (${mdCount} .md)`);
  if (qmdCount > 0) found.push(`Quarto (${qmdCount} .qmd)`);
  if (docxCount > 0) found.push(`Word (${docxCount} .docx; native check supported)`);
  if (fs.existsSync(path.join(dir, "chapters"))) {
    found.push("chapters/");
  }
  if (fs.existsSync(path.join(dir, "docs"))) {
    found.push("docs/");
  }
  return found;
}

export function collectDoctorInfo(dir) {
  const workspace = detectAcademicWorkspace(dir);
  const projectInstalled = [];
  const globalInstalled = [];

  for (const [key, info] of Object.entries(TARGETS)) {
    const pFound = Object.keys(SKILLS).filter((s) =>
      fs.existsSync(path.join(dir, info.rel, s, "SKILL.md"))
    );
    if (pFound.length > 0) {
      projectInstalled.push({ key, skills: pFound, location: `${info.rel}/` });
    }
    const gDir = info.globalDir();
    const gFound = Object.keys(SKILLS).filter((s) =>
      fs.existsSync(path.join(gDir, s, "SKILL.md"))
    );
    if (gFound.length > 0) {
      globalInstalled.push({ key, skills: gFound, location: gDir });
    }
  }

  return { dir, workspace, projectInstalled, globalInstalled };
}

export function formatDoctorLines(info, palette) {
  const sym = getSymbols(palette);
  const lines = [];

  lines.push(
    info.workspace.length > 0
      ? `${sym.ok}  Manuscript files ${palette.fg(info.workspace.join(", "))}`
      : `${sym.done}  Manuscript files ${palette.muted("none detected in current directory")}`
  );
  lines.push(`${sym.ok}  Guard engine     ${palette.fg("manuscript-guard.cjs (offline)")}`);

  lines.push("");
  lines.push(palette.boldFg("Project skills"));
  if (info.projectInstalled.length > 0) {
    for (const item of info.projectInstalled) {
      lines.push(
        `${sym.ok}  ${item.key.padEnd(10)} ${palette.fg(item.skills.join(", "))} ${palette.muted(`(${item.location})`)}`
      );
    }
  } else {
    lines.push(`${sym.done}  ${palette.muted("none installed in current directory")}`);
  }

  lines.push("");
  lines.push(palette.boldFg("Global skills"));
  if (info.globalInstalled.length > 0) {
    for (const item of info.globalInstalled) {
      lines.push(
        `${sym.ok}  ${item.key.padEnd(10)} ${palette.fg(item.skills.join(", "))} ${palette.muted(`(${item.location})`)}`
      );
    }
  } else {
    lines.push(`${sym.done}  ${palette.muted("none installed globally")}`);
  }

  return lines;
}

export function runDoctor(dir, pkg, themeMode = "dark") {
  const palette = createPalette(themeMode);
  const info = collectDoctorInfo(dir);
  renderInlineHeader(pkg.name, pkg.version, palette);
  renderNoteBox("Diagnostics", formatDoctorLines(info, palette), palette);
  const anyFound = info.projectInstalled.length > 0 || info.globalInstalled.length > 0;
  if (!anyFound) {
    renderOutro(`Run ${palette.accent(`npx ${pkg.name}`)} to install skills interactively.`, palette);
  } else {
    renderOutro(palette.muted("Read-only check completed."), palette);
  }
}
