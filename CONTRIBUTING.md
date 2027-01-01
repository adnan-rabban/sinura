# Contributing to `sinura`

Thank you for helping improve `sinura`. Whether you are fixing a `manuscript-guard.cjs` edge case, refining Indonesian/English academic writing guidance, adding a new agent CLI target, or proposing a focused companion skill, this guide explains how the repository is organized and what every Pull Request must satisfy.

> **Found a security vulnerability?** Do **not** open a public issue or PR. Follow the private reporting process and Scope Boundary in [SECURITY.md](SECURITY.md).

## Core Design Principles

Every contribution must preserve the four properties that keep `sinura` fast, auditable, and low-bloat:

1. **Zero Runtime Dependencies:** The CLI and offline validator run on plain **Node.js >= 20** with zero third-party `dependencies`.
2. **Integrity First (`ACA-01`–`ACA-10`):** Never weaken Tier 1 anti-fabrication rules, placeholder locks (`[CITE-XX]`, `[DATA-XX]`, `[METHOD-XX]`, `[SPEC-XX]`, `[FIG-XX]`), or the `ACA-10` Trust Boundary.
3. **Progressive Disclosure & Token Discipline:** Keep `SKILL.md` files dense and actionable. Place deep domain workflows and examples in on-demand `skills/sinura/resources/` files so idle context stays minimal.
4. **Contract-Driven Quality:** All skill frontmatter, rule IDs (`ACA-01`–`ACA-36`), budgets, 14 plugin/marketplace manifests, and CLI/guard behaviors are automatically validated by `npm test`.

## Repository Layout

| Path | Responsibility |
| :--- | :--- |
| `skills/sinura/SKILL.md` | Core integrity engine (`ACA-01`–`ACA-36`), 3 modes (`during`/`after`/`defend`), rigor dials, Adaptive Delivery Gate, and Ledger. |
| `skills/sinura/resources/01..04-*.md` | On-demand deep-dive guides (prose/EYD V, citations/exports, quant/qual methods & Discussion, SLR/R&D/Q1 submission). |
| `skills/sinura/scripts/manuscript-guard.cjs` | Zero-dependency offline deterministic scanner (`check`, `ledger`, `self-test`). |
| `skills/sinura-structure/SKILL.md` | Venue tracks: Skripsi/Tesis/Disertasi (3/4–7 Bab/Sempro/R&D/Non-Skripsi), International Q1 Journal IMRaD, and Defense/Peer-Review Rebuttals. |
| `skills/sinura-latex/SKILL.md` | Overleaf `.tex` hygiene, `booktabs`/`tabularx`, numbered equations, dynamic `\label`/`\ref`, and `.tex` <-> Word Markdown. |
| `docs/sinura-office-prompt.md` & `docs/sinura-lite.md` | Standalone no-terminal prompts for Word, Google Docs, and web chat (strict token/char caps). |
| `cli/` | Interactive TUI installer, target registry (`cli/targets.mjs`), and read-only `--doctor` diagnostics. |
| `examples/` & `tests/` | Flawed vs. clean reference manuscripts, contract validator (`validate-skills.mjs`), TDD suites, and 17 golden evals (`eval-prompts.md`). |

## Local Development & Verification

No `npm install` step is required. Verify you have **Node.js >= 20**, then run:

```bash
# Run the complete CI suite (contract validator + guard + verify-bib + CLI tests)
npm test

# Run individual checks
npm run validate
npm run test:guard
npm run test:verify-bib
npm run test:cli

# Smoke-test guard and diagnostics locally
node cli/index.mjs check examples/
node cli/index.mjs --doctor
```

CI runs `npm test` across **Ubuntu, Windows, and macOS** on **Node.js 20 and 22**.

## How to Contribute

### 1. Improving Academic Prose, Citation, or Methods Guidance

- Prefer concrete **before/after rewrites**, operational checklists, and exact templates over abstract writing advice.
- Keep `ACA-01`–`ACA-36` rule numbers stable; refine existing rules or extend the relevant file in `skills/sinura/resources/` rather than inflating rule counts.
- Verify modern academic editions (e.g., APA 7th, MLA 9th, PRISMA 2020, EYD V / KBBI) rather than outdated handbook conventions.
- Keep `docs/sinura-office-prompt.md` (`<= 3,500` est. tokens) and `docs/sinura-lite.md` (`<= 800` est. tokens and `<= 3,200` chars) strictly within budget.

### 2. Adding or Refining Deterministic Checks in `manuscript-guard.cjs`

1. Add or update patterns inside the centralized `PATTERNS` registry in `skills/sinura/scripts/manuscript-guard.cjs`, mapped clearly to an existing `ACA-XX` rule.
2. Check regex safety carefully: avoid nested quantifiers (ReDoS) and verify zero false positives on legitimate Indonesian and English academic phrasing, Markdown code fences, YAML frontmatter, and LaTeX comments/verbatim blocks.
3. Add assertions to **both**:
   - `runSelfTest()` inside `skills/sinura/scripts/manuscript-guard.cjs`, and
   - dedicated positive + negative test cases in `tests/guard.test.mjs`.

### 3. Adding a New AI Agent CLI Target

1. Register the target directory, global directory resolver, label, hint, and pointer file in `TARGETS` and `PROJECT_MARKERS` inside `cli/targets.mjs`.
2. Update the `--target` list in `cli/index.mjs` (`printHelp`) and document it if needed.
3. Verify installer, `--update`, `--doctor`, and `--uninstall` flows via `npm run test:cli`.

### 4. Proposing a New Resource or Companion Skill

Before creating a new companion skill (e.g., a domain-specific `sinura-*` folder) or a fifth resource file, **open a GitHub Issue first** so maintainers can confirm scope fit and avoid overlap with `sinura-structure` or `sinura-latex`.

If approved, a new companion skill must satisfy every contract in `tests/validate-skills.mjs`:

- Valid YAML frontmatter: lowercase hyphenated `name` (`<= 64` chars), `license: MIT`, `compatibility` (`<= 500` chars), `description` (`<= 1,024` chars, no `<` or `>`, ending with `"Load with the sinura core."`), and `metadata.version` synced with `package.json`.
- Header version tag matching `(\`vX.Y.Z\`)` and total length `<= 3,500` words (target `~90–150` lines).
- Explicit **Prerequisite Handshake** section (`## How to use this skill` referencing `../sinura/SKILL.md`) plus a **Standalone Fallback** preserving zero-fabrication locks.
- Never embed unpinned `npx sinura` inside skill files; reference `<sinura-skill-dir>/scripts/manuscript-guard.cjs`.
- Synchronized registration across `cli/targets.mjs`, `tests/validate-skills.mjs`, plugin/marketplace manifests (14 JSON files), `skills/sinura/SKILL.md` companion table, `README.md`, and at least one golden scenario in `tests/eval-prompts.md`.

### 5. Reporting Bugs, False Positives, or Eval Regressions

Open a [GitHub Issue](https://github.com/adnan-rabban/sinura/issues) including:

- Active skill/mode (`during`, `after`, `defend`) or CLI command.
- Minimal input snippet (anonymized; never upload confidential unpublished datasets).
- Expected vs. actual output or `ACA-XX` finding.

## Pull Request Checklist

Before opening a Pull Request, confirm all items below:

- [ ] `npm test` passes completely with zero errors (`validate`, `test:guard`, `test:cli`).
- [ ] Zero third-party runtime dependencies added to `package.json`.
- [ ] Skill word budgets (`<= 3,500` words per `SKILL.md`) and standalone doc budgets (`sinura-office-prompt.md <= 3,500` est. tokens; `sinura-lite.md <= 800` est. tokens / `<= 3,200` chars) pass cleanly.
- [ ] Repository hygiene passes: no tab characters in `.md` files, no illegal control characters, and no leaked local filesystem paths.
- [ ] New guard checks include both positive and negative (no-false-positive) tests in `tests/guard.test.mjs`.
- [ ] Behavioral changes affecting drafting, auditing, or rebuttals are checked against relevant scenarios in `tests/eval-prompts.md` (zero Tier 1 `ACA-01`–`ACA-10` regressions).
- [ ] User-facing additions or fixes are noted concisely in `CHANGELOG.md` (do not bump `package.json` or manifest versions unless preparing an explicit release PR).

## License

By contributing to `sinura`, you agree that your contributions will be licensed under the [MIT License](LICENSE).
