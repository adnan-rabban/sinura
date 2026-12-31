import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SKILLS, TARGETS } from "../cli/targets.mjs";
import { findExistingSkills } from "../cli/tui.mjs";
import {
  appendPointerIfMissing,
  assertNoSymlinkEscape,
  assertNotSymlink,
  executeAction,
  isPathWithin,
  removePointerIfPresent,
  renderPrettyVerifyBibReport,
} from "../cli/index.mjs";
import { createPalette } from "../cli/theme.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(ROOT, "cli", "index.mjs");
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

function runCli(args, envOverrides = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", ...envOverrides },
  });
}

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sinura-cli-test-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("CLI --version and --help report current version and guard options", () => {
  const ver = runCli(["--version"]);
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), `${PKG.name} v${PKG.version}`);

  const help = runCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /check <path> \[--strict\]/);
  assert.match(help.stdout, /--doctor/);
});

test("CLI rejects missing flag values, unknown options, and invalid themes", () => {
  const missingSkill = runCli(["--skill"]);
  assert.equal(missingSkill.status, 1);
  assert.match(missingSkill.stderr, /Missing value for --skill/);

  const unknownOpt = runCli(["--not-a-flag"]);
  assert.equal(unknownOpt.status, 1);
  assert.match(unknownOpt.stderr, /Unknown option/);

  const badTheme = runCli(["--theme", "neon"]);
  assert.equal(badTheme.status, 1);
  assert.match(badTheme.stderr, /Invalid --theme/);
});

test("CLI installs companion skill with sinura core warning, installs all, updates, and uninstalls cleanly", () => {
  withTempDir((dir) => {
    // 1. Companion-only install warns about missing sinura core
    const comp = runCli(["--skill", "sinura-latex", "--target", "claude", "--dir", dir]);
    assert.equal(comp.status, 0);
    assert.match(comp.stdout, /rely on sinura core/);
    assert.ok(fs.existsSync(path.join(dir, ".claude", "skills", "sinura-latex", "SKILL.md")));

    // 2. Full install installs all 3 skills without warning
    const full = runCli(["--skill", "all", "--target", "agents", "--dir", dir]);
    assert.equal(full.status, 0);
    assert.doesNotMatch(full.stdout, /rely on sinura core/);
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "sinura", "scripts", "manuscript-guard.cjs")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "sinura", "resources", "03-research-methods-reporting.md")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "sinura", "resources", "04-slr-rnd-journal-submission.md")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "sinura-structure", "SKILL.md")));
    assert.ok(fs.existsSync(path.join(dir, ".agents", "skills", "sinura-latex", "SKILL.md")));

    // 3. Re-install without --update skips existing skills
    const again = runCli(["--skill", "all", "--target", "agents", "--dir", dir]);
    assert.equal(again.status, 0);
    assert.match(again.stdout, /Exists/);

    // 4. --update cleanly replaces existing skills
    const upd = runCli(["--skill", "all", "--target", "agents", "--dir", dir, "--update"]);
    assert.equal(upd.status, 0);
    assert.match(upd.stdout, /Updated/);

    // 5. --doctor detects installed project skills
    const doc = runCli(["--doctor", "--dir", dir]);
    assert.equal(doc.status, 0);
    assert.match(doc.stdout, /agents/);
    assert.match(doc.stdout, /sinura/);

    // 6. --uninstall removes skills cleanly
    const uninst = runCli(["--skill", "all", "--target", "agents", "--dir", dir, "--uninstall"]);
    assert.equal(uninst.status, 0);
    assert.ok(!fs.existsSync(path.join(dir, ".agents", "skills", "sinura")));
  });
});

test("CLI expands ~ in --custom-dir without creating a literal '~' folder inside the project", () => {
  withTempDir((tmpRoot) => {
    const projDir = path.join(tmpRoot, "proj");
    const fakeHome = path.join(tmpRoot, "home");
    fs.mkdirSync(projDir, { recursive: true });
    fs.mkdirSync(fakeHome, { recursive: true });

    const res = runCli(
      ["--skill", "sinura", "--custom-dir", "~/.my-agent/skills", "--dir", projDir],
      { HOME: fakeHome, USERPROFILE: fakeHome }
    );
    assert.equal(res.status, 0);
    assert.ok(fs.existsSync(path.join(fakeHome, ".my-agent", "skills", "sinura", "SKILL.md")));
    assert.ok(!fs.existsSync(path.join(projDir, "~")));
  });
});

test("CLI metadata and TUI/pointer source contracts stay intact", () => {
  for (const [key, info] of Object.entries(SKILLS)) {
    assert.equal(typeof info.summary, "string");
    assert.ok(info.summary.length > 10, `Empty summary for ${key}`);
    assert.ok(!info.summary.includes("\r"), `CR character leaked into ${key}.summary`);
  }
  assert.ok(SKILLS["sinura-latex"].summary.includes("\\label/\\ref"));
  assert.equal(TARGETS.gemini.hint, "Gemini CLI");

  const tuiSrc = fs.readFileSync(path.join(ROOT, "cli", "tui.mjs"), "utf8");
  assert.ok(tuiSrc.includes("SKILLS[key].summary"));
  const idxSrc = fs.readFileSync(path.join(ROOT, "cli", "index.mjs"), "utf8");
  assert.ok(idxSrc.includes("manuscript-guard.cjs check ."));
});

test("CLI passes new guard check options through to manuscript-guard.cjs cleanly", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "draft.md");
    const abs120 = Array(120).fill("penelitian").join(" ");
    fs.writeFileSync(
      fp,
      `# Abstrak\n\n${abs120}\n\nKata Kunci: a, b, c\n\n## Bab I\n\nPada bab ini saya merancang sistem.\n`,
      "utf8"
    );

    const res = runCli([
      "check",
      fp,
      "--abstract-min",
      "100",
      "--abstract-max",
      "150",
      "--lang",
      "id",
      "--venue",
      "thesis",
      "--strict",
    ]);
    assert.equal(res.status, 1);
    const json = JSON.parse(res.stdout);
    assert.equal(json.abstracts[0].in_range, true);
    assert.equal(json.mechanical_findings.filter((f) => f.rule === "ACA-25").length, 1);
    assert.equal(json.mechanical_findings.filter((f) => f.rule === "ACA-33").length, 0);
  });
});

test("TUI overwrite guard detects existing preset and custom skill folders and requires explicit confirmation", () => {
  withTempDir((dir) => {
    // Fresh directory -> no existing installs
    assert.deepEqual(
      findExistingSkills({ dir, skillKeys: ["sinura", "sinura-latex"], target: "agents", customDir: null, isGlobal: false }),
      []
    );

    // Preset target existing install detected
    fs.mkdirSync(path.join(dir, ".agents", "skills", "sinura"), { recursive: true });
    assert.deepEqual(
      findExistingSkills({ dir, skillKeys: ["sinura", "sinura-latex"], target: "agents", customDir: null, isGlobal: false }),
      ["sinura"]
    );

    // Custom directory existing install detected
    fs.mkdirSync(path.join(dir, "custom-skills", "sinura-latex"), { recursive: true });
    assert.deepEqual(
      findExistingSkills({
        dir,
        skillKeys: ["sinura", "sinura-latex"],
        target: null,
        customDir: "./custom-skills",
        isGlobal: false,
      }),
      ["sinura-latex"]
    );

    // Contract: TUI includes confirm screen and index.mjs does not force update: true
    const tuiSrc = fs.readFileSync(path.join(ROOT, "cli", "tui.mjs"), "utf8");
    assert.ok(tuiSrc.includes('state.screen === "confirm"'));
    assert.ok(tuiSrc.includes("Skip existing (keep current files)"));
    const idxSrc = fs.readFileSync(path.join(ROOT, "cli", "index.mjs"), "utf8");
    assert.ok(!/onExecuteInstall:[\s\S]*?update:\s*true/.test(idxSrc));
  });
});

test("CLI check supports --json and --pretty human-readable output while preserving exit codes", () => {
  const rJson = runCli(["check", path.join(ROOT, "examples", "thesis-draft-clean.md"), "--json"]);
  assert.equal(rJson.status, 0);
  const parsed = JSON.parse(rJson.stdout);
  assert.equal(parsed.status, "PASS-WITH-PLACEHOLDERS");

  const rPretty = runCli(["check", path.join(ROOT, "examples", "thesis-draft-clean.md"), "--pretty", "--final"]);
  assert.equal(rPretty.status, 1, "--final must propagate exit code 1 in --pretty mode when placeholders remain");
  assert.match(rPretty.stdout, /Manuscript Check/);
  assert.match(rPretty.stdout, /PASS-WITH-PLACEHOLDERS/);
  assert.match(rPretty.stdout, /Open Placeholders/);
  assert.doesNotMatch(rPretty.stdout, /^\s*\{/);

  const rIgnored = runCli([
    "check",
    path.join(ROOT, "examples", "thesis-draft-flawed.md"),
    "--ignore-rule",
    "ACA-23,ACA-24,ACA-26",
    "--pretty",
  ]);
  assert.match(rIgnored.stdout, /Ignored rules/);
  assert.match(rIgnored.stdout, /ACA-23, ACA-24, ACA-26/);
});

test("CLI --doctor recursively detects chapters/*.tex, .qmd, .ris, and .docx while ignoring lockfiles and installed skills", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "chapters"), { recursive: true });
    fs.mkdirSync(path.join(dir, ".github", "skills", "sinura"), { recursive: true });
    fs.writeFileSync(path.join(dir, "chapters", "bab1.tex"), "\\section{Pendahuluan}\n", "utf8");
    fs.writeFileSync(path.join(dir, "report.qmd"), "# Report\n", "utf8");
    fs.writeFileSync(path.join(dir, "mendeley.ris"), "TY  - JOUR\nTI  - Sample\nER  -\n", "utf8");
    fs.writeFileSync(path.join(dir, "skripsi.docx"), "fake", "utf8");
    fs.writeFileSync(path.join(dir, "~$skripsi.docx"), "lockfile", "utf8");
    fs.writeFileSync(path.join(dir, ".github", "skills", "sinura", "SKILL.md"), "# skill\n", "utf8");

    const doc = runCli(["--doctor", "--dir", dir]);
    assert.equal(doc.status, 0);
    assert.match(doc.stdout, /LaTeX \(1 \.tex\)/);
    assert.match(doc.stdout, /RIS \(1 \.ris; verify-bib supported\)/);
    assert.match(doc.stdout, /Quarto \(1 \.qmd\)/);
    assert.match(doc.stdout, /Word \(1 \.docx; native check supported\)/);
    assert.doesNotMatch(doc.stdout, /Markdown \(1 \.md\)/);
  });
});

test("CLI verify-bib --help and offline placeholder/no-DOI .bib/.ris run cleanly in JSON and --pretty modes (including Duplicates display)", () => {
  const help = runCli(["verify-bib", "--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /verify-bib\.cjs/);
  assert.match(help.stdout, /--lookup-missing-doi/);
  assert.match(help.stdout, /file\.ris/);

  withTempDir((dir) => {
    const bibFp = path.join(dir, "offline.bib");
    fs.writeFileSync(
      bibFp,
      "@misc{NEEDED_01, title={Pending}}\n@book{local2024, author={Rahmawati, D.}, title={Pengantar}, year={2024}}\n",
      "utf8"
    );

    const rJson = runCli(["verify-bib", bibFp, "--json"]);
    assert.equal(rJson.status, 0);
    const parsed = JSON.parse(rJson.stdout);
    assert.equal(parsed.status, "PASS-WITH-UNVERIFIED");
    assert.equal(parsed.summary.skipped_placeholder, 1);
    assert.equal(parsed.summary.unverified_no_doi, 1);

    const rPretty = runCli(["verify-bib", bibFp, "--pretty"]);
    assert.equal(rPretty.status, 0);
    assert.match(rPretty.stdout, /BibTeX Verification/);
    assert.match(rPretty.stdout, /SKIPPED_PLACEHOLDER/);
    assert.doesNotMatch(rPretty.stdout, /^\s*\{/);

    // Offline .ris with duplicate key -> JSON & --pretty report Duplicates cleanly
    const risFp = path.join(dir, "mendeley.ris");
    fs.writeFileSync(
      risFp,
      [
        "TY  - BOOK",
        "ID  - dup2024",
        "AU  - Rahmawati, D.",
        "TI  - Buku Satu",
        "PY  - 2024",
        "ER  -",
        "TY  - BOOK",
        "ID  - Dup2024",
        "AU  - Rahmawati, D.",
        "TI  - Buku Satu Duplikat",
        "PY  - 2024",
        "ER  -",
      ].join("\n"),
      "utf8"
    );
    const rRisJson = runCli(["verify-bib", risFp, "--json"]);
    assert.equal(rRisJson.status, 0);
    const risParsed = JSON.parse(rRisJson.stdout);
    assert.equal(risParsed.summary.duplicate_keys, 1);
    assert.equal(risParsed.duplicates.duplicate_keys[0].key, "dup2024");

    const rRisPretty = runCli(["verify-bib", risFp, "--pretty"]);
    assert.equal(rRisPretty.status, 0);
    assert.match(rRisPretty.stdout, /Duplicates/);
    assert.match(rRisPretty.stdout, /Duplicate key dup2024/);
  });
});

function createDirLink(targetDir, linkPath) {
  fs.symlinkSync(targetDir, linkPath, process.platform === "win32" ? "junction" : "dir");
}

function tryCreateFileLink(targetFile, linkPath) {
  try {
    fs.symlinkSync(targetFile, linkPath, "file");
    return true;
  } catch (err) {
    if (process.platform === "win32" && (err.code === "EPERM" || err.code === "EACCES")) {
      return false;
    }
    throw err;
  }
}

test("Fase 17: path containment & symlink guards block parent/target/dangling symlinks on install, update, uninstall, custom-dir, and pointers", () => {
  withTempDir((tmpRoot) => {
    const proj = path.join(tmpRoot, "proj");
    const outside = path.join(tmpRoot, "outside");
    const siblingPrefix = path.join(tmpRoot, "proj2");
    fs.mkdirSync(proj, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });
    fs.mkdirSync(siblingPrefix, { recursive: true });

    // 1. Lexical containment edge cases (sibling prefix & ..name folder)
    assert.equal(isPathWithin(proj, path.join(proj, ".claude", "skills", "sinura")), true);
    assert.equal(isPathWithin(proj, path.join(proj, "..dot-dir")), true);
    assert.equal(isPathWithin(proj, siblingPrefix), false);
    assert.equal(isPathWithin(proj, outside), false);
    assert.throws(() => assertNoSymlinkEscape(proj, outside), /escapes intended root/);

    // 2. Parent directory symlink/junction (.claude/skills -> outside): blocks install, --update, and --uninstall without touching outside
    const outsideMarker = path.join(outside, "sinura", "SKILL.md");
    fs.mkdirSync(path.dirname(outsideMarker), { recursive: true });
    fs.writeFileSync(outsideMarker, "# precious outside file\n", "utf8");
    fs.mkdirSync(path.join(proj, ".claude"), { recursive: true });
    createDirLink(outside, path.join(proj, ".claude", "skills"));

    const rParentInstall = runCli(["--skill", "sinura", "--target", "claude", "--dir", proj]);
    assert.equal(rParentInstall.status, 1);
    assert.match(rParentInstall.stderr, /symbolic link/i);

    const rParentUpdate = runCli(["--skill", "sinura", "--target", "claude", "--dir", proj, "--update"]);
    assert.equal(rParentUpdate.status, 1);
    assert.match(rParentUpdate.stderr, /symbolic link/i);

    const rParentUninstall = runCli(["--skill", "sinura", "--target", "claude", "--dir", proj, "--uninstall"]);
    assert.equal(rParentUninstall.status, 1);
    assert.match(rParentUninstall.stderr, /symbolic link/i);
    assert.equal(fs.readFileSync(outsideMarker, "utf8"), "# precious outside file\n", "Outside target must remain untouched");

    // 3. Direct skill folder symlink/junction (.cursor/skills/sinura -> outside/sinura) + uninstall guard
    fs.mkdirSync(path.join(proj, ".cursor", "skills"), { recursive: true });
    createDirLink(path.join(outside, "sinura"), path.join(proj, ".cursor", "skills", "sinura"));
    assert.throws(() => assertNotSymlink(path.join(proj, ".cursor", "skills", "sinura")), /symbolic link/i);

    const rDirectUninstall = runCli(["--skill", "sinura", "--target", "cursor", "--dir", proj, "--uninstall"]);
    assert.equal(rDirectUninstall.status, 1);
    assert.match(rDirectUninstall.stderr, /symbolic link/i);
    assert.ok(fs.existsSync(outsideMarker), "Uninstall must refuse deleting through a direct symlink/junction");

    // 4. Dangling symlink/junction on skill target must be detected by TUI helper and blocked on install
    const deadTarget = path.join(tmpRoot, "to-be-removed");
    fs.mkdirSync(deadTarget, { recursive: true });
    fs.mkdirSync(path.join(proj, ".gemini", "skills"), { recursive: true });
    createDirLink(deadTarget, path.join(proj, ".gemini", "skills", "sinura"));
    fs.rmSync(deadTarget, { recursive: true, force: true });

    assert.deepEqual(
      findExistingSkills({ dir: proj, skillKeys: ["sinura"], target: "gemini", customDir: null, isGlobal: false }),
      ["sinura"],
      "TUI findExistingSkills must detect dangling symlinks via lstat"
    );
    const rDangling = runCli(["--skill", "sinura", "--target", "gemini", "--dir", proj]);
    assert.equal(rDangling.status, 1);
    assert.match(rDangling.stderr, /symbolic link/i);

    // 5. Custom-dir symlink inside project (./evil-skills -> outside) blocked
    createDirLink(outside, path.join(proj, "evil-skills"));
    const rCustomLink = runCli(["--skill", "sinura", "--custom-dir", "./evil-skills", "--dir", proj]);
    assert.equal(rCustomLink.status, 1);
    assert.match(rCustomLink.stderr, /symbolic link/i);

    // 6. Pointer file protection: parent .agents symlink (.agents/AGENTS.md) and direct file symlink (CLAUDE.md)
    const palette = createPalette("dark", false);
    const outsideSecret = path.join(outside, "secret.txt");
    fs.writeFileSync(outsideSecret, "DO NOT MODIFY\n", "utf8");
    createDirLink(outside, path.join(proj, ".agents"));
    assert.throws(
      () => appendPointerIfMissing(proj, ".agents/AGENTS.md", ["sinura"], palette),
      /symbolic link/i
    );
    assert.ok(!fs.existsSync(path.join(outside, "AGENTS.md")), "Pointer write must not escape via .agents symlink");

    const claudePtr = path.join(proj, "CLAUDE.md");
    if (tryCreateFileLink(outsideSecret, claudePtr)) {
      assert.throws(
        () => appendPointerIfMissing(proj, "CLAUDE.md", ["sinura"], palette),
        /symbolic link/i
      );
      assert.equal(fs.readFileSync(outsideSecret, "utf8"), "DO NOT MODIFY\n");
    }

    // 7. Legitimate pointer creation inside project still works cleanly
    const msg = appendPointerIfMissing(proj, "GEMINI.md", ["sinura"], palette);
    assert.match(msg, /Created/);
    assert.match(fs.readFileSync(path.join(proj, "GEMINI.md"), "utf8"), /## Academic Skills \(sinura\)/);
  });
});

test("Fase 25: --uninstall cleans managed and legacy pointer blocks safely while preserving unrelated content and multi-skill installs", () => {
  withTempDir((tmpRoot) => {
    const palette = createPalette("dark", false);

    // 1. Round-trip on file with pre-existing content (before + after) -> byte-identical restoration
    const proj = path.join(tmpRoot, "proj1");
    fs.mkdirSync(proj, { recursive: true });
    const claudeMd = path.join(proj, "CLAUDE.md");
    const preContent = "# Project Instructions\n\nKeep code concise.\n";
    fs.writeFileSync(claudeMd, preContent, "utf8");

    executeAction({
      dir: proj,
      skillKeys: ["sinura", "sinura-latex"],
      target: "claude",
      customDir: null,
      isGlobal: false,
      update: false,
      uninstall: false,
      appendPointer: true,
      palette,
    });
    const afterInstall = fs.readFileSync(claudeMd, "utf8");
    assert.match(afterInstall, /<!-- sinura:pointer:start -->/);
    assert.match(afterInstall, /## Academic Skills \(sinura\)/);
    assert.match(afterInstall, /<!-- sinura:pointer:end -->/);

    // Append unrelated trailing user section after the managed block
    const trailing = "\n## Local Build Notes\n\nRun npm test.\n";
    fs.writeFileSync(claudeMd, afterInstall + trailing, "utf8");

    // Partial uninstall (sinura-latex only) must keep pointer while sinura core remains installed
    const rPartial = runCli(["--skill", "sinura-latex", "--target", "claude", "--dir", proj, "--uninstall"]);
    assert.equal(rPartial.status, 0);
    assert.match(fs.readFileSync(claudeMd, "utf8"), /<!-- sinura:pointer:start -->/);

    // Removing the last skill cleans the managed block while preserving both leading and trailing user content
    const rFinal = runCli(["--skill", "sinura", "--target", "claude", "--dir", proj, "--uninstall"]);
    assert.equal(rFinal.status, 0);
    assert.match(rFinal.stdout, /Removed pointer block from CLAUDE\.md/);
    assert.equal(
      fs.readFileSync(claudeMd, "utf8"),
      preContent + trailing,
      "Unrelated content before and after the sinura block must remain byte-identical"
    );

    // 2. Shared pointer across targets (agents + cursor both use AGENTS.md)
    const projShared = path.join(tmpRoot, "proj-shared");
    fs.mkdirSync(projShared, { recursive: true });
    executeAction({
      dir: projShared,
      skillKeys: ["sinura"],
      target: "agents",
      customDir: null,
      isGlobal: false,
      update: false,
      uninstall: false,
      appendPointer: true,
      palette,
    });
    assert.equal(runCli(["--skill", "sinura", "--target", "cursor", "--dir", projShared]).status, 0);
    assert.equal(runCli(["--skill", "sinura", "--target", "cursor", "--dir", projShared, "--uninstall"]).status, 0);
    assert.match(
      fs.readFileSync(path.join(projShared, "AGENTS.md"), "utf8"),
      /<!-- sinura:pointer:start -->/,
      "Shared AGENTS.md pointer must stay while .agents/skills/sinura is still installed"
    );
    assert.equal(runCli(["--skill", "sinura", "--target", "agents", "--dir", projShared, "--uninstall"]).status, 0);
    assert.doesNotMatch(fs.readFileSync(path.join(projShared, "AGENTS.md"), "utf8"), /sinura:pointer:start/);

    // 3. Legacy pointer block (pre-v1.4.1 without HTML markers) is also cleanly removed on uninstall
    const projLegacy = path.join(tmpRoot, "proj-legacy");
    fs.mkdirSync(projLegacy, { recursive: true });
    const legacyBefore = "# Agent Rules\n\nExisting team rule.\n";
    const legacyBlock =
      "\n## Academic Skills (sinura)\n\nWhen writing, structuring, auditing, or defending academic manuscripts:\n1. Apply the installed academic skill(s): `sinura`.\n2. Run `node <sinura-skill-dir>/scripts/manuscript-guard.cjs check .` during read-only audits.\n";
    const geminiMd = path.join(projLegacy, "GEMINI.md");
    fs.writeFileSync(geminiMd, legacyBefore + legacyBlock, "utf8");
    assert.equal(runCli(["--skill", "sinura", "--target", "gemini", "--dir", projLegacy]).status, 0);
    assert.equal(runCli(["--skill", "sinura", "--target", "gemini", "--dir", projLegacy, "--uninstall"]).status, 0);
    assert.equal(fs.readFileSync(geminiMd, "utf8"), legacyBefore);

    // 4. Symlink pointer guard on removePointerIfPresent
    const outside = path.join(tmpRoot, "outside-ptr");
    fs.mkdirSync(outside, { recursive: true });
    const secret = path.join(outside, "AGENTS.md");
    fs.writeFileSync(secret, "<!-- sinura:pointer:start -->\n## Academic Skills (sinura)\n<!-- sinura:pointer:end -->\n", "utf8");
    const projSym = path.join(tmpRoot, "proj-sym");
    fs.mkdirSync(projSym, { recursive: true });
    createDirLink(outside, path.join(projSym, ".agents"));
    assert.throws(() => removePointerIfPresent(projSym, ".agents/AGENTS.md", palette), /symbolic link/i);
    assert.match(fs.readFileSync(secret, "utf8"), /sinura:pointer:start/, "Outside symlink target must remain untouched");
  });
});

test("Fase 33: CLI verify-bib supports --doi single-DOI validation, --allow-retracted, and rejects combining --doi with file path", () => {
  const rHelp = runCli(["verify-bib", "--help"]);
  assert.equal(rHelp.status, 0);
  assert.match(rHelp.stdout, /--doi <doi>/);
  assert.match(rHelp.stdout, /--allow-retracted/);
  assert.match(rHelp.stdout, /www\.ebi\.ac\.uk/);

  // Malformed --doi fails cleanly offline in both --json and --pretty modes
  const rBadJson = runCli(["verify-bib", "--doi", "invalid-doi-format", "--strict", "--json"]);
  assert.equal(rBadJson.status, 1);
  const parsed = JSON.parse(rBadJson.stdout);
  assert.equal(parsed.status, "FAIL");
  assert.equal(parsed.entries[0].status, "INVALID_DOI_FORMAT");

  const rBadPretty = runCli(["verify-bib", "--doi", "invalid-doi-format", "--pretty"]);
  assert.equal(rBadPretty.status, 0);
  assert.match(rBadPretty.stdout, /INVALID_DOI_FORMAT/);

  // Combining --doi with a file path fails fast with clear error
  const rConflict = runCli(["verify-bib", "refs.bib", "--doi", "10.1000/test.1"]);
  assert.equal(rConflict.status, 1);
  assert.match(rConflict.stderr, /Cannot combine --doi with a file path/);
});

test("Fase 35: CLI check forwards --blind-check and --report cleanly in --pretty and --json modes", () => {
  withTempDir((tmpRoot) => {
    const draftFp = path.join(tmpRoot, "paper.md");
    const reportFp = path.join(tmpRoot, "audit.md");
    fs.writeFileSync(draftFp, "# Intro\n\nContact author@uni.edu [DATA-01].\n", "utf8");

    const rPretty = runCli(["check", draftFp, "--blind-check", "--report", reportFp, "--pretty"]);
    assert.equal(rPretty.status, 0);
    assert.match(rPretty.stdout, /ACA-35/);
    assert.match(rPretty.stdout, /Report/);
    assert.ok(fs.existsSync(reportFp));
    assert.match(fs.readFileSync(reportFp, "utf8"), /# sinura Manuscript Audit Report/);
  });
});

test("Fase 47: CLI verify-bib --fail-on-unverified exits 1 on NO_DOI entries while plain --strict keeps exit 0", () => {
  withTempDir((tmpRoot) => {
    const bibFp = path.join(tmpRoot, "nodoi.bib");
    fs.writeFileSync(
      bibFp,
      [
        "@article{fake2025,",
        "  author = {Doe, Jane},",
        "  title = {A Fabricated Reference Without Any DOI},",
        "  journal = {Journal of Nowhere},",
        "  year = {2025}",
        "}",
        "",
      ].join("\n"),
      "utf8"
    );

    const strictRes = runCli(["verify-bib", bibFp, "--strict", "--json"]);
    assert.equal(strictRes.status, 0, "default --strict must keep exit 0 for NO_DOI entries");
    assert.equal(JSON.parse(strictRes.stdout).status, "PASS-WITH-UNVERIFIED");

    const failUnvRes = runCli(["verify-bib", bibFp, "--fail-on-unverified", "--json"]);
    assert.equal(failUnvRes.status, 1, "--fail-on-unverified must exit 1 on PASS-WITH-UNVERIFIED");
    assert.equal(JSON.parse(failUnvRes.stdout).status, "PASS-WITH-UNVERIFIED");

    const helpRes = runCli(["--help"]);
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /--fail-on-unverified/);
  });
});

test("Fase 52: CLI --pretty verify-bib renders both co-author and venue advisory notes without dropping either", () => {
  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(" "));
  try {
    renderPrettyVerifyBibReport(
      {
        status: "PASS",
        summary: {
          total_entries: 1,
          verified: 1,
          verified_other_ra: 0,
          doi_not_found: 0,
          metadata_mismatch: 0,
          invalid_doi_format: 0,
          retracted_work: 0,
          expression_of_concern: 0,
          unverified_no_doi: 0,
          suggested_match: 0,
          skipped_placeholder: 0,
        },
        duplicates: { duplicate_keys: [], duplicate_dois: [] },
        entries: [
          {
            key: "conf2025",
            file: "refs.bib",
            line: 12,
            status: "VERIFIED",
            registry: "crossref",
            notes: [
              'Check co-authors manually; not found in the registry record: "fiktif".',
              'Venue differs from Crossref container-title (local: "Regional AI Symposium", remote: "ICRA 2025"); verify conference or series name manually.',
            ],
          },
        ],
      },
      createPalette("dark", false)
    );
  } finally {
    console.log = origLog;
  }
  const output = logs.join("\n");
  assert.match(output, /↳ Check co-authors manually; not found in the registry record: "fiktif"\./);
  assert.match(output, /↳ Venue differs from Crossref container-title/);
});
