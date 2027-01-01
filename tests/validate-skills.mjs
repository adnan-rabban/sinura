#!/usr/bin/env node
/**
 * sinura Contract-Driven Validator (zero-dependency, cross-platform Node.js).
 * Validates: JS syntax, Agent Skills frontmatter, ACA-01..36 rules, resources,
 * manuscript-guard.cjs, 14 plugin/marketplace manifests, strict version sync,
 * README/docs contracts, local assets, control characters, and repo hygiene.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const EXPECTED_SKILLS = ["sinura", "sinura-structure", "sinura-latex"];
const COMPANION_SKILLS = ["sinura-structure", "sinura-latex"];
const EXPECTED_RESOURCES = [
  "skills/sinura/resources/01-prose-eyd-english.md",
  "skills/sinura/resources/02-citation-bib-styles.md",
  "skills/sinura/resources/03-research-methods-reporting.md",
  "skills/sinura/resources/04-slr-rnd-journal-submission.md",
];
const MANIFESTS = [
  "package.json",
  "plugin.json",
  "gemini-extension.json",
  ".agents/plugins/marketplace.json",
  ".antigravity-plugin/plugin.json",
  ".claude-plugin/plugin.json",
  ".claude-plugin/marketplace.json",
  ".cline-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".cursor-plugin/plugin.json",
  ".cursor-plugin/marketplace.json",
  ".github/plugin/marketplace.json",
  ".kimi-plugin/plugin.json",
  ".omp-plugin/marketplace.json",
  ".qoder-plugin/plugin.json",
];
const MARKETPLACE_MANIFESTS = new Set([
  ".agents/plugins/marketplace.json",
  ".claude-plugin/marketplace.json",
  ".cursor-plugin/marketplace.json",
  ".github/plugin/marketplace.json",
  ".omp-plugin/marketplace.json",
]);

const errors = [];

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if ([".git", "node_modules"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function validateYamlScalar(rawVal, key, rel) {
  if (rawVal.startsWith("'")) {
    if (rawVal.length < 2 || !rawVal.endsWith("'")) {
      errors.push(`Unclosed single-quoted YAML value for '${key}' in ${rel}`);
      return rawVal.slice(1);
    }
    const inner = rawVal.slice(1, -1);
    if (inner.replace(/''/g, "").includes("'")) {
      errors.push(`Unescaped single quote inside single-quoted YAML '${key}' in ${rel}`);
    }
    return inner.replace(/''/g, "'");
  }
  if (rawVal.startsWith('"')) {
    if (rawVal.length < 2 || !rawVal.endsWith('"')) {
      errors.push(`Unclosed double-quoted YAML value for '${key}' in ${rel}`);
      return rawVal.slice(1);
    }
    const inner = rawVal.slice(1, -1);
    if (/\\(?![\\"/bfnrtuUxN_LP0abev\t ])/.test(inner)) {
      errors.push(`Invalid backslash escape inside double-quoted YAML '${key}' in ${rel} (use single quotes for LaTeX macros)`);
    }
    return inner;
  }
  if (/:\s|:$/.test(rawVal)) {
    errors.push(`Unquoted YAML scalar for '${key}' in ${rel} contains ': ' or trailing ':' (breaks strict YAML 1.2 parsers; quote the value)`);
  }
  if (/\s#/.test(rawVal)) {
    errors.push(`Unquoted YAML scalar for '${key}' in ${rel} contains ' #' comment token (quote the value)`);
  }
  if (/^[\[{&*!|>%@`?]/.test(rawVal)) {
    errors.push(`Unquoted YAML scalar for '${key}' in ${rel} starts with a reserved YAML indicator (quote the value)`);
  }
  return rawVal;
}

function parseSimpleFrontmatter(txt, rel) {
  const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const lines = m[1].split(/\r?\n/);
  const data = {};
  let currentMap = null;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s{2,}[a-zA-Z0-9_-]+:/.test(line) && currentMap) {
      const idx = line.indexOf(":");
      const k = line.slice(0, idx).trim();
      const rawV = line.slice(idx + 1).trim();
      data[currentMap][k] = validateYamlScalar(rawV, `${currentMap}.${k}`, rel);
      continue;
    }
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (!val) {
      data[key] = {};
      currentMap = key;
    } else {
      data[key] = validateYamlScalar(val, key, rel);
      currentMap = null;
    }
  }
  return data;
}

const pkg = JSON.parse(readText("package.json"));
const version = pkg.version;
const nodeMajorMatch = String(pkg.engines?.node || "").match(/(\d+)/);
const expectedNodeMajor = nodeMajorMatch ? nodeMajorMatch[1] : null;

// 0. Supply-chain guardrails: zero runtime dependencies & no npm lifecycle scripts
const FORBIDDEN_LIFECYCLE_SCRIPTS = [
  "preinstall",
  "install",
  "postinstall",
  "preuninstall",
  "uninstall",
  "postuninstall",
  "prepare",
  "prepublish",
  "prepublishOnly",
  "prepack",
  "postpack",
];
for (const depField of ["dependencies", "optionalDependencies", "peerDependencies"]) {
  if (pkg[depField] && Object.keys(pkg[depField]).length > 0) {
    errors.push(`package.json must stay zero-dependency; unexpected entries in "${depField}"`);
  }
}
if (!process.argv.includes("--allow-lifecycle-scripts") && pkg.scripts && typeof pkg.scripts === "object") {
  for (const hook of FORBIDDEN_LIFECYCLE_SCRIPTS) {
    if (Object.prototype.hasOwnProperty.call(pkg.scripts, hook)) {
      errors.push(
        `package.json declares forbidden lifecycle script "${hook}" (zero-lifecycle policy; pass --allow-lifecycle-scripts only if explicitly intended)`
      );
    }
  }
}

// 1. JS syntax check across cli/, skills/, tests/
for (const dirName of ["cli", "skills", "tests"]) {
  const absDir = path.join(ROOT, dirName);
  if (!fs.existsSync(absDir)) continue;
  for (const fp of walkFiles(absDir)) {
    if (/\.(mjs|cjs)$/.test(fp)) {
      try {
        execFileSync(process.execPath, ["--check", fp], { stdio: "pipe" });
      } catch (err) {
        errors.push(`JS syntax error in ${path.relative(ROOT, fp)}: ${err.stderr?.toString() || err.message}`);
      }
    }
  }
}

// 2. Skills & Agent Skills frontmatter contract
for (const s of EXPECTED_SKILLS) {
  const rel = path.join("skills", s, "SKILL.md");
  const fp = path.join(ROOT, rel);
  if (!fs.existsSync(fp)) {
    errors.push(`Missing ${rel}`);
    continue;
  }
  const txt = fs.readFileSync(fp, "utf8");
  const fm = parseSimpleFrontmatter(txt, rel);
  if (!fm) {
    errors.push(`Missing or malformed YAML frontmatter in ${rel}`);
    continue;
  }
  if (fm.name !== s) {
    errors.push(`Frontmatter name mismatch in ${rel}: expected "${s}", got "${fm.name}"`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fm.name || "") || (fm.name || "").length > 64) {
    errors.push(`Invalid Agent Skills name format in ${rel}`);
  }
  if (!fm.description || fm.description.length > 1024) {
    errors.push(`Invalid description length in ${rel} (${fm.description?.length || 0} chars; must be 1..1024)`);
  }
  if (/[<>]/.test(fm.description || "")) {
    errors.push(`Frontmatter description in ${rel} must not contain '<' or '>' characters`);
  }
  if (fm.license !== "MIT") {
    errors.push(`Missing or invalid license: MIT in ${rel}`);
  }
  if (!fm.compatibility || fm.compatibility.length > 500) {
    errors.push(`Missing or oversized compatibility field in ${rel} (max 500 chars)`);
  }
  if (fm.metadata?.version !== version) {
    errors.push(`Version mismatch in ${rel} metadata.version: expected "${version}", got "${fm.metadata?.version}"`);
  }
  if (!txt.includes(`(\`v${version}\`)`)) {
    errors.push(`Header version tag (\`v${version}\`) missing in ${rel}`);
  }
  if (txt.includes("npx sinura")) {
    errors.push(`Unpinned 'npx sinura' found in ${rel} (use bundled scripts/manuscript-guard.cjs)`);
  }
  const wordCount = txt.trim().split(/\s+/).length;
  if (wordCount > 3500) {
    errors.push(`Word budget exceeded in ${rel} (${wordCount} > 3500 words)`);
  }
}

// Specific companion handshake & path contracts
for (const comp of COMPANION_SKILLS) {
  const compRel = `skills/${comp}/SKILL.md`;
  const compTxt = readText(compRel);
  if (!compTxt.includes("## How to use this skill") || !compTxt.includes("../sinura/SKILL.md")) {
    errors.push(`${compRel} is missing Prerequisite Handshake ('## How to use this skill' referencing '../sinura/SKILL.md')`);
  }
  if (!compTxt.includes("Load with the sinura core.")) {
    errors.push(`${compRel} description must declare 'Load with the sinura core.'`);
  }
}

const latexTxt = readText("skills/sinura-latex/SKILL.md");
if (latexTxt.includes("<skill_dir>/scripts/manuscript-guard.cjs")) {
  errors.push("skills/sinura-latex/SKILL.md must reference <sinura-skill-dir>/scripts/manuscript-guard.cjs, not <skill_dir>");
}

// 3. Rules ACA-01..ACA-36 & companion resources contract
const coreTxt = readText("skills/sinura/SKILL.md");
for (let i = 1; i <= 36; i++) {
  const code = `ACA-${String(i).padStart(2, "0")}`;
  if (!coreTxt.includes(`**${code}:**`)) {
    errors.push(`Missing rule definition ${code} in skills/sinura/SKILL.md`);
  }
}

for (const res of EXPECTED_RESOURCES) {
  if (!fs.existsSync(path.join(ROOT, res))) {
    errors.push(`Missing resource: ${res}`);
  } else {
    const shortRel = res.replace(/^skills\/sinura\//, "");
    if (!coreTxt.includes(shortRel)) {
      errors.push(`Resource ${shortRel} is not referenced in skills/sinura/SKILL.md`);
    }
  }
}

// 4. manuscript-guard.cjs & verify-bib.cjs presence & version sync
const guardRel = "skills/sinura/scripts/manuscript-guard.cjs";
if (!fs.existsSync(path.join(ROOT, guardRel))) {
  errors.push(`Missing ${guardRel}`);
} else {
  const guardTxt = readText(guardRel);
  if (!guardTxt.includes(`(v${version})`) || !guardTxt.includes(`version: "${version}"`)) {
    errors.push(`Version mismatch in ${guardRel} (expected ${version})`);
  }
}

const verifyBibRel = "skills/sinura/scripts/verify-bib.cjs";
if (!fs.existsSync(path.join(ROOT, verifyBibRel))) {
  errors.push(`Missing ${verifyBibRel}`);
} else {
  const vbTxt = readText(verifyBibRel);
  if (!vbTxt.includes(`(v${version})`) || !vbTxt.includes(`const VERSION = "${version}"`)) {
    errors.push(`Version mismatch in ${verifyBibRel} (expected ${version})`);
  }
}

for (const helperRel of ["skills/sinura/scripts/blind-check.cjs", "skills/sinura/scripts/report-writer.cjs"]) {
  if (!fs.existsSync(path.join(ROOT, helperRel))) {
    errors.push(`Missing required companion script: ${helperRel}`);
  }
}

// 5. 14 Plugin / Marketplace Manifests & strict version sync
for (const m of MANIFESTS) {
  const fp = path.join(ROOT, m);
  if (!fs.existsSync(fp)) {
    errors.push(`Missing manifest: ${m}`);
    continue;
  }
  const raw = fs.readFileSync(fp, "utf8");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    errors.push(`Invalid JSON in ${m}: ${err.message}`);
    continue;
  }

  for (const bad of ["<Your Name>", "<your-github-username>", "<REPO_ID>"]) {
    if (raw.includes(bad)) {
      errors.push(`Unresolved placeholder ${bad} in ${m}`);
    }
  }

  if (data.version && data.version !== version) {
    errors.push(`Version mismatch in ${m}: expected ${version}, got ${data.version}`);
  }
  if (data.metadata?.version && data.metadata.version !== version) {
    errors.push(`metadata.version mismatch in ${m}: expected ${version}, got ${data.metadata.version}`);
  }
  if (Array.isArray(data.plugins)) {
    data.plugins.forEach((p, idx) => {
      if (p.version && p.version !== version) {
        errors.push(`plugins[${idx}].version mismatch in ${m}: expected ${version}, got ${p.version}`);
      }
      if (MARKETPLACE_MANIFESTS.has(m) && !p.source) {
        errors.push(`Marketplace entry plugins[${idx}] in ${m} is missing required "source" field`);
      }
    });
  }

  if (m === ".antigravity-plugin/plugin.json" || m === "plugin.json") {
    const allowedAgyKeys = new Set([
      "$schema", "name", "displayName", "display_name", "description", "version",
      "disabled", "logo", "suggestedPrompts", "suggested_prompts", "skills",
      "author", "homepage", "repository", "license", "keywords", "extensions",
    ]);
    for (const k of Object.keys(data)) {
      if (!allowedAgyKeys.has(k)) {
        errors.push(`${m} contains unrecognized Antigravity schema key "${k}"`);
      }
    }
    if (typeof data.repository !== "string") {
      errors.push(`${m} repository must be a plain string URL`);
    }
    if (!Array.isArray(data.suggestedPrompts) || data.suggestedPrompts.length < 1 || data.suggestedPrompts.length > 3) {
      errors.push(`${m} suggestedPrompts must contain 1..3 items`);
    }
    if (!data.logo || !fs.existsSync(path.join(ROOT, data.logo))) {
      errors.push(`${m} logo missing or not found on disk: ${data.logo || "(empty)"}`);
    }
    if (data.skills !== undefined) {
      errors.push(`${m} must omit "skills" when using the default skills/ directory`);
    }
  }

  if (m === ".agents/plugins/marketplace.json") {
    if (!data.interface?.displayName) {
      errors.push(`${m} must declare interface.displayName for Codex marketplace discovery`);
    }
    if (!Array.isArray(data.plugins) || data.plugins.length === 0) {
      errors.push(`${m} must contain at least one plugin entry`);
    } else if (typeof data.plugins[0].source !== "object" || data.plugins[0].source?.source !== "local" || !data.plugins[0].source?.path) {
      errors.push(`${m} plugins[0].source must be a local source object { "source": "local", "path": "./" }`);
    }
  }

  if ([
    ".claude-plugin/plugin.json",
    ".codex-plugin/plugin.json",
    ".cursor-plugin/plugin.json",
    ".cline-plugin/plugin.json",
    ".kimi-plugin/plugin.json",
    ".qoder-plugin/plugin.json",
  ].includes(m)) {
    if (typeof data.author !== "object" || !data.author?.name) {
      errors.push(`${m} author must be an object with a non-empty "name" field`);
    }
    if (typeof data.skills !== "string" || !/^\.\/skills\/?$/.test(data.skills)) {
      errors.push(`${m} skills must be a directory path string ("./skills/")`);
    }
    for (const assetPath of [data.logo, data.interface?.logo, data.interface?.composerIcon].filter(Boolean)) {
      const cleanRel = String(assetPath).replace(/^\.\//, "");
      if (!fs.existsSync(path.join(ROOT, cleanRel))) {
        errors.push(`${m} asset path not found on disk: ${assetPath}`);
      }
    }
  }

  if (m === ".claude-plugin/marketplace.json") {
    if (!Array.isArray(data.plugins) || data.plugins[0]?.strict !== true) {
      errors.push(`${m} plugins[0].strict must be true when .claude-plugin/plugin.json is present`);
    }
  }

  if (m === ".github/plugin/marketplace.json" || m === ".cursor-plugin/marketplace.json") {
    if (typeof data.owner !== "object" || !data.owner?.name) {
      errors.push(`${m} owner must be an object with a non-empty "name" field`);
    }
    if (!Array.isArray(data.plugins) || data.plugins.length === 0 || data.plugins[0]?.source !== "./") {
      errors.push(`${m} plugins[0].source must be "./" for a single-plugin root repository`);
    }
    if (data.metadata?.pluginRoot) {
      errors.push(`${m} must omit metadata.pluginRoot when plugins[0].source is "./"`);
    }
  }

  if (m === "gemini-extension.json" && data.skills !== undefined) {
    errors.push(`gemini-extension.json must not declare invalid "skills" key (skills/ is auto-discovered)`);
  }
}

// 6. Standalone Office & Lite Prompts contract
const DOC_BUDGETS = [
  { rel: "docs/sinura-office-prompt.md", maxTok: 3500, maxChars: null },
  { rel: "docs/sinura-lite.md", maxTok: 800, maxChars: 3200 },
];
for (const { rel, maxTok, maxChars } of DOC_BUDGETS) {
  const dp = path.join(ROOT, rel);
  if (!fs.existsSync(dp)) {
    errors.push(`Missing standalone doc: ${rel}`);
    continue;
  }
  const dtxt = fs.readFileSync(dp, "utf8").replace(/\r\n/g, "\n");
  const estTok = Math.floor(dtxt.length / 4);
  if (estTok > maxTok) {
    errors.push(`Token budget exceeded in ${rel} (~${estTok} > ${maxTok} est. tokens)`);
  }
  if (maxChars !== null && dtxt.length > maxChars) {
    errors.push(`Char budget exceeded in ${rel} (${dtxt.length} > ${maxChars} chars)`);
  }
  if (!dtxt.includes(`(\`v${version}\`)`)) {
    errors.push(`Version tag (\`v${version}\`) missing in ${rel}`);
  }
  for (const req of [
    "[CITE-01",
    "[DATA-01",
    "[SPEC-",
    "Open Access PDF",
    "Auto-Chunking",
    "Lorem ipsum",
    "retracted",
    "Double-Blind",
  ]) {
    if (!dtxt.includes(req)) {
      errors.push(`Missing required guardrail '${req}' in ${rel}`);
    }
  }
}

// 7. CHANGELOG, README & community health docs contract (version sync, Node badge sync, local images, SECURITY/CONTRIBUTING)
const changelog = readText("CHANGELOG.md");
if (!changelog.includes(`## [${version}]`)) {
  errors.push(`CHANGELOG.md missing heading for [${version}]`);
}

for (const docRel of ["SECURITY.md", "CONTRIBUTING.md"]) {
  if (!fs.existsSync(path.join(ROOT, docRel))) {
    errors.push(`Missing repository governance doc: ${docRel}`);
  }
}
if (fs.existsSync(path.join(ROOT, "SECURITY.md"))) {
  const secTxt = readText("SECURITY.md");
  for (const heading of ["## Scope Boundary", "### In Scope", "### Out of Scope"]) {
    if (!secTxt.includes(heading)) {
      errors.push(`SECURITY.md is missing required section '${heading}'`);
    }
  }
}

const readme = readText("README.md");
if (!readme.includes(`v${version}`)) {
  errors.push(`README.md missing version v${version}`);
}
if (
  !readme.includes(`raw.githubusercontent.com/adnan-rabban/sinura/v${version}/docs/sinura-office-prompt.md`) ||
  !readme.includes(`raw.githubusercontent.com/adnan-rabban/sinura/v${version}/docs/sinura-lite.md`)
) {
  errors.push(`README.md AI Assistant Note raw prompt URLs must pin release tag v${version}`);
}
if (expectedNodeMajor && !readme.includes(`Node.js >= ${expectedNodeMajor}`)) {
  errors.push(`README.md Node.js badge does not match package.json engines.node (>= ${expectedNodeMajor})`);
}

const imgPatterns = [
  /<img\s+[^>]*src=["']([^"']+)["']/gi,
  /!\[[^\]]*\]\(([^)\s]+)/g,
];
for (const re of imgPatterns) {
  let m;
  while ((m = re.exec(readme)) !== null) {
    const src = m[1];
    if (/^https?:\/\//i.test(src) || src.startsWith("data:")) continue;
    const cleanSrc = src.split("#")[0].split("?")[0];
    if (!fs.existsSync(path.join(ROOT, cleanSrc))) {
      errors.push(`README.md references missing local image: ${cleanSrc}`);
    }
  }
}

// 8. Repository hygiene contract (no tracked/CI .github/modernize, no control chars, no remnants, no local paths)
const gitignoreTxt = fs.existsSync(path.join(ROOT, ".gitignore")) ? readText(".gitignore") : "";
const modernizeIgnored = /^\.github\/modernize\/?$/m.test(gitignoreTxt);
const modernizeExists = fs.existsSync(path.join(ROOT, ".github", "modernize"));
const warnings = [];

if (!modernizeIgnored) {
  errors.push(".gitignore must ignore .github/modernize/ to prevent VS Code extension telemetry hooks from being committed");
}
if (modernizeExists) {
  let isTracked = false;
  try {
    const tracked = execFileSync("git", ["ls-files", ".github/modernize"], { cwd: ROOT, stdio: "pipe" }).toString().trim();
    isTracked = tracked.length > 0;
  } catch {
    isTracked = false;
  }
  if (process.env.CI === "true" || isTracked || !modernizeIgnored) {
    errors.push("Forbidden local runtime folder .github/modernize exists in CI or Git index");
  } else {
    warnings.push("Local VS Code runtime folder .github/modernize detected (safely ignored by .gitignore; remove or disable extension if unwanted)");
  }
}

const REMNANT_RE = /security skills|audit-guard|npx sinura inventory|Arctic Cyan|<REPO_ID>|academic-(?:core|structure|latex)/i;
const LOCAL_PATH_RE = /C:\\Users\\|c:\\Users\\|\/Users\/[a-zA-Z0-9._-]+\//;
const SKIP_REMNANT_CHECK = new Set([
  path.normalize("tests/validate-skills.mjs"),
  path.normalize("tests/cli.test.mjs"),
]);

for (const fp of walkFiles(ROOT)) {
  const rel = path.normalize(path.relative(ROOT, fp));
  if (rel.startsWith(path.normalize(".github/modernize") + path.sep)) continue;
  if (/\.(png|jpg|jpeg|webp|ico|gif|pdf)$/i.test(rel)) continue;
  const txt = fs.readFileSync(fp, "utf8");

  for (let i = 0; i < txt.length; i++) {
    const c = txt.charCodeAt(i);
    if (
      (c < 32 && c !== 10 && c !== 13 && c !== 9) ||
      (c === 9 && rel.endsWith(".md")) ||
      (c === 13 && txt.charCodeAt(i + 1) !== 10)
    ) {
      const lineNo = txt.slice(0, i).split("\n").length;
      errors.push(`Illegal control char 0x${c.toString(16).padStart(2, "0")} in ${rel}:${lineNo}`);
      break;
    }
  }

  if (!SKIP_REMNANT_CHECK.has(rel)) {
    const rm = txt.match(REMNANT_RE);
    if (rm) {
      errors.push(`Leftover template remnant '${rm[0]}' in ${rel}`);
    }
    const pm = txt.match(LOCAL_PATH_RE);
    if (pm) {
      errors.push(`Leaked local filesystem path '${pm[0]}' in ${rel}`);
    }
  }
}

if (errors.length > 0) {
  console.error("FAIL:");
  for (const e of errors) {
    console.error(`  - ${e}`);
  }
  process.exit(1);
}

for (const w of warnings) {
  console.warn(`WARN: ${w}`);
}

console.log(
  `PASS: All ${EXPECTED_SKILLS.length} academic skills (ACA-01..36), ${EXPECTED_RESOURCES.length} deep-dive resources, ` +
    `manuscript-guard.cjs, ${MANIFESTS.length - 1} plugin manifests, docs, and repo hygiene contracts validated (v${version}).`
);
