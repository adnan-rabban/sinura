# Changelog

All notable changes to `sinura` are documented in this file.

## [1.1.1] - 2026-12-14

### Fixed
- Quoted `compatibility` and `description` YAML frontmatter scalars with single quotes across `skills/sinura/SKILL.md`, `skills/sinura-structure/SKILL.md`, and `skills/sinura-latex/SKILL.md` so strict YAML 1.2 parsers (`npx skills add`, Claude Code, Codex) no longer reject unquoted `: ` sequences as nested mappings while preserving LaTeX macros literally.
- Added strict YAML frontmatter scalar validation (`validateYamlScalar`) in `tests/validate-skills.mjs` to catch unquoted `: `, inline `#`, unbalanced quotes, and invalid double-quoted escapes in CI.
## [1.1.0] - 2026-12-14

### Added
- **Prose blueprints, hedging & EYD V watchlist (`resources/01-prose-eyd-english.md`):** Added section-specific paragraph blueprints (Swales CARS Introduction aligned with `sinura-structure`, thematic Literature Review, procedural Methods, and Discussion paired with `03` §3) with compact before/after examples, an ID/EN Academic Hedging Calibration Table, and an EYD V / KBBI high-frequency watchlist (including relative-conjunction *di mana* / *yang mana*).
- **Expanded non-STEM & quantitative methods reporting (`resources/03-research-methods-reporting.md`):** Added placeholder-safe scaffolds for population/sampling & hypothesis formulation, OLS Classical Assumption Tests (with time-series caveat for Durbin–Watson), modern Hair et al. SEM-PLS reporting (`rho_A`, HTMT, inner `VIF`, SRMR, `PLSpredict`), normative/empirical Legal Research, Classroom Action Research (*PTK*), and EQUATOR checklists (**CONSORT 2025**, **STROBE**, **COREQ**).
- **Pre-drafting Literature Synthesis workflow (`resources/02-citation-bib-styles.md` §5):** Added a repeatable extraction & synthesis workflow (evidence-depth locks `[Full-Text]` / `[Abstract-Only]` / `[NOT STATED IN EXCERPT]`, 7-column Literature Synthesis Matrix, Concept-Centric Thematic Grouping Outline, and multi-paper batching) backed by `Eval 10` in `tests/eval-prompts.md`.
- **Hardened offline guard upgrades (`manuscript-guard.cjs` & `cli/index.mjs`):**
  - Configurable abstract word bounds (`--abstract-min <N>`, `--abstract-max <N>`, `ACA-11`/`ACA-33`) with backward-compatible JSON output (`in_range`, `in_range_150_250`, `expected_range`).
  - BibTeX citation parity (`ACA-33`) supporting `natbib`/`biblatex` citation commands (`\cite`, `\citep`, `\citet`, `\autocite`, `\parencite`, `\textcite`, `\footcite`, `\nocite`, multicites), balanced `.bib` parsing (ignoring `@string`/`@preamble`/`@comment` and `NEEDED_*`), and multi-file chapter / `\nocite{*}` protection (with optional `--check-unused-bib`).
  - Opt-in Indonesian thesis voice check (`--lang id --venue thesis`, `ACA-25`) exempting inline/multi-line quotes, blockquotes, `\begin{quote}`, questionnaire tables, and legitimate *penulis* collocations.
  - Opt-in repeated consecutive discourse transition opener check (`--prose-lint`, `ACA-34`) using a closed ID/EN connector dictionary reset at headings, tables, lists, and floats.
- **Non-thesis final assignment track (`sinura-structure/SKILL.md`):** Added an institutional adaptation for undergraduate/master's prototype, applied project, and capstone final assignments aligned with Permendiktisaintek No. 39/2025 Articles 18–19.
- **Institutional AI policy reminder (`skills/sinura/SKILL.md`):** Added a prompt in `AI Assistance & Verification Note` (`ACA-35`) reminding authors to check their university or journal's generative AI policy before submission.
- **Guard hardening, Overleaf safety, `.bib` quality metrics & TTY-aware CLI UX:**
  - Added `--final` (implies `--strict` + `--fail-on-placeholders`) and `--fail-on-placeholders` pre-submission gates in `manuscript-guard.cjs`.
  - Added duplicate `\label{}` detection (across single/multi-file `.tex` and `lstlisting`/`minted` `label=` options), multi-line `tabular`/`tabularx`/`longtable` vertical-bar detection, and Overleaf `\\` + unbraced `[PLACEHOLDER]` compile-hazard checks (`ACA-32`).
  - Added non-blocking `.bib` reference quality metrics (`reference_metrics`: 5y/10y recency & primary-venue share supporting `year`, `biblatex` `date`, `@conference`, and deterministic `--ref-year <YYYY>`).
  - Made `npx sinura check` TTY-aware (human-readable summary card on interactive terminals or `--pretty`; raw JSON on pipes/CI/agents or `--json`) and upgraded `cli/doctor.mjs` to recursively detect nested `.tex`/`.bib`/`.md`/`.qmd`/`.docx` files (ignoring agent skill dirs and `~$*.docx` lockfiles).
  - Added **Claim-to-Citation Faithfulness** & **Ethical Similarity Reduction** (`resources/02-citation-bib-styles.md` §1) and **Optional Lightweight Style Calibration** locked under `ACA-10` (`resources/01-prose-eyd-english.md` §5).

### Fixed
- `ACA-26` is now described as a house style (EYD V permits *tanda pisah*), no longer suggests a hyphen as a replacement, and preserves quotations and source titles.
- `ACA-24` exempts established technical terms such as *pembakaran sempurna*, *persaingan sempurna*, and *seamless pipe* in both rule text and `manuscript-guard.cjs`.
- Added a 5-Bab mapping in `sinura-structure` and aligned its description with the discipline-based default.
- Caption periods, flowchart splitting, point-form *Kerangka Pemikiran*, and *Pohon Hubungan Penelitian* now apply only when a guideline or supervisor asks.
- Office prompt `ACA-32` realigned with the core rule.
- BibTeX/RIS samples are labeled as fictional format examples instead of "Verified".
- `manuscript-guard.cjs` now rejects unsupported single-file extensions (such as `.docx` with a Pandoc conversion hint) and reports `NO_FILES` instead of a false `PASS` when scanning directories with zero supported manuscripts.
- Fixed Markdown multiline and multi-paragraph abstract truncation in `extractAbstracts()` (`$` under `/m` stopped at the end of line 1).
- Reduced false positives in `manuscript-guard.cjs`: exempted established technical collocations (`pembakaran sempurna`, `persaingan sempurna`, `pipa seamless`, etc.) under `ACA-24`, narrowed `ACA-27` to emoji presentation/pictographs so scholarly symbols (`♀`, `♂`, `☐`, `✓`) pass, recognized `lstlisting`/`minted`/`\lstinputlisting` `label=` options under `ACA-32`, and exempted quotations, blockquotes, and Reference/Daftar Pustaka sections from `ACA-26`/`ACA-24`.
- `manuscript-guard.cjs` directory scanning now ignores all installed agent skill folders (`.devin`, `.kiro`, `.qoder`, `.windsurf`, and `.github/skills`).
- Aligned clean reference examples (`examples/thesis-draft-clean.md` now pairs `Tabel 1.1` with a real table and consistent abstract framing; `examples/paper-overleaf-clean.tex` uses plain-prose `IEEEtran` abstract formatting; `examples/README.md` synced).
- Interactive TUI installer (`cli/tui.mjs`, `cli/index.mjs`) now detects existing installations across preset, global, and custom directories and requires explicit confirmation before replacing existing skill folders (defaulting safely to skipping existing folders).
- Pinned `README.md` `AI Assistant Note` raw prompt URLs to the active release tag (`v1.1.0`) with automated version-sync enforcement in `tests/validate-skills.mjs`.

## [1.0.0] - 2026-12-12

### Added
- **3 modular academic skills (Brand Hub + Prefix Companion):** `sinura` (single-entry core engine: `ACA-01`–`ACA-36`, 3-mode `during`/`after`/`defend`, Trust Boundary, Adaptive Delivery Gate, Manuscript State Ledger), `sinura-structure` (Skripsi/Tesis 6-Bab & 5-Bab, International Q1 Journal IMRaD, Defense Rebuttals), and `sinura-latex` (Overleaf `.tex`, `booktabs`/`tabularx`, numbered equations, `.tex` ↔ Word-ready Markdown), with *Prerequisite Handshake* on both companion skills.
- **4 deep-dive references:** `resources/01-prose-eyd-english.md` (Indonesian EYD V / KBBI & Academic English before/after rewrites, overclaiming guards, deductive/inductive flow, non-verbatim conclusions, venue-aware voice), `resources/02-citation-bib-styles.md` (IEEE, APA 7th, Harvard, Vancouver, Chicago, MLA 9th + primary/secondary balance + BibTeX/RIS), `resources/03-research-methods-reporting.md` (quantitative statistical reporting, qualitative rigor & 5-move Discussion with rival explanations), and `resources/04-slr-rnd-journal-submission.md` (Research Gap taxonomy & hidden-assumptions check, Variable Operationalization Matrix, R&D ADDIE/4D/DSR, PRISMA 2020 SLR, Thesis-to-Journal compression, Q1 Back-Matter Declarations & conflicting reviewers).
- **Offline `manuscript-guard.cjs`:** Zero-dependency Node.js validator (`check [--strict]`, `ledger`, `self-test`) for `.md`/`.tex`/`.txt`/`.qmd` open placeholders, AI slop & unsupported generalization phrases, em/en-dashes, emojis, LaTeX `booktabs`/`tabularx`/orphan `\ref`/`\autoref`/`\cref` checks, static positional refs, and exact 150–250 word bilingual/LaTeX abstract verification.
- **Interactive CLI (`npx sinura`):** Adaptive Dark/Light Muted Ink Violet TUI with `--doctor`, `--update`, `--uninstall`, `--theme`, and 12 native plugin manifests.
- **Standalone prompts, CI & OSS governance:** No-terminal Word/Google Docs/web-chat editions (`docs/sinura-office-prompt.md`, `docs/sinura-lite.md`), explicit Scope Boundary in `SECURITY.md`, contributor guide in `CONTRIBUTING.md`, multi-OS CI/provenance release workflows, and contract validator (`tests/validate-skills.mjs`).
