import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SKILLS, TARGETS } from "../cli/targets.mjs";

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
