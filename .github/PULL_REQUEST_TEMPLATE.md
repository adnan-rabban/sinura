## Summary

Briefly describe what this PR changes and why.

## Scope

- [ ] Core or companion skill / deep-dive resource (`skills/*/SKILL.md`, `skills/sinura/resources/`)
- [ ] Offline deterministic scanner (`skills/sinura/scripts/manuscript-guard.cjs`)
- [ ] Opt-in BibTeX registry verifier (`skills/sinura/scripts/verify-bib.cjs`)
- [ ] CLI installer, targets, or diagnostics (`cli/`)
- [ ] Standalone prompts or docs (`docs/`, `README.md`, `CONTRIBUTING.md`, `SECURITY.md`)
- [ ] Tests, evals, or CI (`tests/`, `.github/`)

## Checks

- [ ] `npm test` passes locally (`validate`, `test:guard`, `test:verify-bib`, `test:cli`)
- [ ] `git diff --check` passes cleanly
- [ ] `npm pack --dry-run` verified (when touching `cli/`, `skills/`, `docs/`, or `package.json`)

## Guardrail Checklist

- [ ] Zero third-party runtime dependencies added to `package.json` (Node.js `>= 20`)
- [ ] Zero npm lifecycle scripts (`preinstall`, `install`, `postinstall`, `prepare`, `prepublish*`, `prepack`/`postpack`) added to `package.json`
- [ ] Tier 1 anti-fabrication locks (`ACA-01`–`ACA-10`) and placeholder locks (`[CITE-XX]`, `[DATA-XX]`, `[METHOD-XX]`, `[SPEC-XX]`, `[FIG-XX]`) remain intact
- [ ] Semantic prompt and rule review completed for `skills/` and `docs/` changes (no weakened `ACA-01`–`ACA-10` locks, hidden override cues, or unverified-source shortcuts)
- [ ] Skill word budgets (`<= 3,500` words per `SKILL.md`) and standalone doc budgets (`sinura-office-prompt.md <= 3,500` est. tokens; `sinura-lite.md <= 800` est. tokens / `<= 3,200` chars) pass
- [ ] Frontmatter scalars containing `: ` are quoted for strict YAML 1.2 parsers
- [ ] New `manuscript-guard.cjs` or `verify-bib.cjs` checks include both positive and negative (no-false-positive) tests
- [ ] Behavioral drafting, auditing, or rebuttal changes are checked against `tests/eval-prompts.md`
- [ ] User-facing additions or fixes are noted concisely in `CHANGELOG.md` (without bumping `package.json` or manifest versions unless preparing a release PR)
