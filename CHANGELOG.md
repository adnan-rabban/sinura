# Changelog

All notable changes to `sinura` are documented in this file.

## [1.0.0] - 2026-12-12

### Added
- **3 modular academic skills (Brand Hub + Prefix Companion):** `sinura` (single-entry core engine: `ACA-01`–`ACA-36`, 3-mode `during`/`after`/`defend`, Trust Boundary, Adaptive Delivery Gate, Manuscript State Ledger), `sinura-structure` (Skripsi/Tesis 6-Bab & 5-Bab, International Q1 Journal IMRaD, Defense Rebuttals), and `sinura-latex` (Overleaf `.tex`, `booktabs`/`tabularx`, numbered equations, `.tex` ↔ Word-ready Markdown), with *Prerequisite Handshake* on both companion skills.
- **4 deep-dive references:** `resources/01-prose-eyd-english.md` (Indonesian EYD V / KBBI & Academic English before/after rewrites, overclaiming guards, deductive/inductive flow, non-verbatim conclusions, venue-aware voice), `resources/02-citation-bib-styles.md` (IEEE, APA 7th, Harvard, Vancouver, Chicago, MLA 9th + primary/secondary balance + BibTeX/RIS), `resources/03-research-methods-reporting.md` (quantitative statistical reporting, qualitative rigor & 5-move Discussion with rival explanations), and `resources/04-slr-rnd-journal-submission.md` (Research Gap taxonomy & hidden-assumptions check, Variable Operationalization Matrix, R&D ADDIE/4D/DSR, PRISMA 2020 SLR, Thesis-to-Journal compression, Q1 Back-Matter Declarations & conflicting reviewers).
- **Offline `manuscript-guard.cjs`:** Zero-dependency Node.js validator (`check [--strict]`, `ledger`, `self-test`) for `.md`/`.tex`/`.txt`/`.qmd` open placeholders, AI slop & unsupported generalization phrases, em/en-dashes, emojis, LaTeX `booktabs`/`tabularx`/orphan `\ref`/`\autoref`/`\cref` checks, static positional refs, and exact 150–250 word bilingual/LaTeX abstract verification.
- **Interactive CLI (`npx sinura`):** Adaptive Dark/Light Muted Ink Violet TUI with `--doctor`, `--update`, `--uninstall`, `--theme`, and 12 native plugin manifests.
- **Standalone prompts, CI & OSS governance:** No-terminal Word/Google Docs/web-chat editions (`docs/sinura-office-prompt.md`, `docs/sinura-lite.md`), explicit Scope Boundary in `SECURITY.md`, contributor guide in `CONTRIBUTING.md`, multi-OS CI/provenance release workflows, and contract validator (`tests/validate-skills.mjs`).
