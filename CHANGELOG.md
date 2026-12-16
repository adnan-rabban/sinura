# Changelog

All notable changes to `sinura` are documented in this file.

## [1.3.1] - 2026-12-17

### Fixed
- **Protected `--final` integrity gate (`manuscript-guard.cjs`):** Prevented `--ignore-rule` from suppressing `ACA-36` non-standard placeholder findings or missing/unverified BibTeX citation findings (`ACA-33`) when `--final` is active (tracked internally via `WeakSet` with no extra JSON keys).
- **Hardened in-text prose citation parity (`manuscript-guard.cjs`):** Matched author–year (parenthetical `error` and narrative `warning`) and numeric (`error`) citations in `.md`/`.txt`/`.qmd` against reference lists (including multi-file scans, numbered headings like `## 6. Daftar Pustaka`, 5-line wrapped entries, Indonesian/compound names, and `(Lihat juga ...)`/`(Dikutip dalam ...)` prefixes), while exempting headings, quotes, `ACA-13` `Penelitian Ini (YYYY)` / `This Study (YYYY)` rows, and Likert/CI intervals (`[1, 5]`, `95% CI [12, 18]`). Unverifiable prose citations without a reference list report only under `--final`, and heuristic parity findings remain ignorable.

## [1.3.0] - 2026-12-16

### Added
- **Hardened `verify-bib.cjs` field-test upgrades:**
  - Added automatic canonical arXiv DataCite DOI derivation (`10.48550/arXiv.<id>`) from `eprint` (`archivePrefix`/`eprinttype = arXiv` or `primaryClass`) and `arxiv.org/(abs|pdf)/...` URLs for entries lacking an explicit `doi`, resolving directly against DataCite (`doi_source: "derived_arxiv_eprint"`) while ignoring non-arXiv repositories (`HAL`, `PubMed`, etc.).
- **Hardened `manuscript-guard.cjs` & `cli/index.mjs` field-test upgrades:**
  - Added `--lang id` EYD V / KBBI high-frequency watchlist detection mapped to `ACA-30` (`analisa`, `menganalisa`, `resiko`, `praktek`, `sistim`, `merubah`, `kwalitas`, `metoda`, `hipotesa`, `disetiap`, `kedalam`, `diantaranya`) with exact KBBI replacements while skipping quotes, inline code, LaTeX ref/code macros, and reference sections.
  - Added `severity` (`"error"` vs `"warning"`) classification with `errors_count` / `warnings_count` summaries and opt-in `--ignore-rule <ACA-XX,...>` (`ACA-11` template overrides; strictly blocks suppressing Tier 1 `ACA-01`–`ACA-10`).
  - Extended LaTeX abstract extraction to support `\begin{abstrak}...\end{abstrak}` and balanced-brace macro abstracts (`\abstract{...}`, `\AtlasAbstract{...}`) while ignoring preamble macro definitions (`\newcommand`, `\renewcommand`, `\def`), plus bare `ABSTRAK`/`Abstract` headings in plain text/Markdown extracts (guarding against ToC and bilingual heading bleed).
  - Added Pandoc/Quarto `[@key]` citation verification (exempting crossrefs, emails, Markdown links/images, and quotes) and `[@NEEDED_XX]` placeholder tracking, plus parent-project `.bib` lookup for single-chapter files.
  - Added `ACA-36` detection (`severity: "error"`) for non-standard placeholders (`TBD`, `TODO`, `[XX]`, `(citation needed)`, `[DATA: ...]`, `[data-01]`, `[CITE 02]`, `[DATA]`) while exempting standard placeholders, links, quotes, inline code, LaTeX macro arguments, and References.

### Fixed
- **Unverified citations with missing bibliography (`manuscript-guard.cjs`):** Flagged `\cite{key}` and Pandoc `[@key]` entries as `ACA-33` (`severity: "error"`) when no `.bib` file or `\bibitem` exists in scan scope (including parent project lookup for single-chapter scans).
- **Sentence-start Indonesian cosmic openers (`manuscript-guard.cjs`):** Added anchored `ACA-23` detection for `"Di zaman sekarang/modern"`, `"Di era digital/globalisasi"`, and `"Seiring (dengan) berkembangnya/perkembangan zaman/teknologi"` at sentence starts without false-flagging mid-sentence domain phrases or abbreviation periods (`dkk.`).
- **Cross-decade false `SUGGESTED_MATCH` guard (`verify-bib.cjs`):** Hardened `--lookup-missing-doi` (both OpenAlex and Crossref paths) to enforce year compatibility (`|localYear - remoteYear| <= 2`) alongside author matching, raising the title similarity bar to `>= 0.90` when year or author metadata is absent.
- **Zenodo Concept / Software DOI year drift (`verify-bib.cjs`):** Preserved DataCite `resourceTypeGeneral` and `relatedIdentifiers` (`HasVersion`) metadata so valid older citations of dynamic Zenodo Concept/Software DOIs return `VERIFIED` with an explanatory note (when `localYear < remoteYear`, `title_similarity >= 0.85`, and authors match) while keeping strict `METADATA_MISMATCH` checks on future years and pinned versioned DOIs.
- **LaTeX `ACA-26` false positives (`manuscript-guard.cjs`):** Exempted standalone table empty-cell `---` markers (`& --- \\`, `& --- &`, `\multicolumn{...}{...}{---}`) and balanced-brace header/footer macros (`\rhead`, `\lhead`, `\chead`, `\rfoot`, `\lfoot`, `\cfoot`, `\fancyhead`, `\fancyfoot`) while preserving detection of body prose em-dashes.
- **BibTeX `reference_metrics` scoping (`manuscript-guard.cjs`):** Scoped 5y/10y recency and primary-venue percentages to cited entries (`metrics_scope: "cited_entries"`) when scanning `.tex` files against large master `.bib` libraries (exposing `cited_entries` and `total_bib_entries`, with clean fallback to `all_bib_entries` under `\nocite{*}`).
- **Indonesian `ACA-23` cliché coverage (`manuscript-guard.cjs`):** Expanded `ACA_23_COSMIC` to catch `"tidak/tak bisa/dapat dipungkiri/dimungkiri"` (including KBBI standard *dimungkiri*) and `"seiring berjalannya waktu"`.
- **Cross-platform plugin manifests & logo sync:** Updated logo asset to `assets/logo.png` and aligned all 12 plugin/marketplace manifests (`plugin.json`, `.antigravity-plugin`, `.agents`, `.codex-plugin`, `.cursor-plugin`, `.cline-plugin`, `.kimi-plugin`, `.qoder-plugin`, `.claude-plugin`, `.omp-plugin`, `gemini-extension.json`) with vendor schemas, enforced by `tests/validate-skills.mjs`.

## [1.2.0] - 2026-12-16

### Added
- **Scientific reasoning depth (`resources/03-research-methods-reporting.md`, `resources/04-slr-rnd-journal-submission.md`, `skills/sinura-structure/SKILL.md`):**
  - Added a 4-gate paradigm-aware **Pre-Writing RQ & Research Design Stress-Test** (analytical tension respecting qualitative/doctrinal paradigms under `ACA-22`, causal–design alignment, observability, and gap defensibility).
  - Added a venue-agnostic **End-to-End Coherence Audit (*Golden Thread Matrix*)** for multi-chapter `after` audits flagging `BROKEN_CHAIN` links (`ACA-07`, `ACA-08`, `ACA-21`) across 5-Bab, 6-Bab, non-thesis, and IMRaD layouts.
  - Expanded `resources/03` §3 with **Senior Critical Discussion Checks** covering statistical vs. practical significance, null results & failure analysis, and structural literature contradiction synthesis, backed by `Eval 11` in `tests/eval-prompts.md`.
- **Reviewer #2 validity traps, numeric integrity & proactive defense (`resources/03-research-methods-reporting.md` §5–§6, `resources/04-slr-rnd-journal-submission.md` §6, `skills/sinura-structure/SKILL.md`, `skills/sinura/SKILL.md`):**
  - Added a 4-paradigm **Methodological Red-Flag Audit Checklist** (ML data leakage/seed variance, Survey/Social CMB prioritizing procedural remedies + Kock Full Collinearity VIF/CFA Marker over standalone Harman's test, Qualitative paradigm-fit sample adequacy covering *data saturation* and *Information Power*, and Experimental/Clinical validity traps).
  - Added **Table, Figure & Cross-Section Numeric Integrity** checks (self-contained units/footnotes, no false precision, honest visual scaling, and 1-to-1 cross-section `N`/metric parity).
  - Added opt-in **Proactive Mock Reviewer #2 / Pre-Defense Simulator** under `defend` mode (with updated mode auto-detection in `skills/sinura/SKILL.md`), backed by `Eval 12` in `tests/eval-prompts.md`.
- **Opt-in zero-dependency `.bib` registry verification (`skills/sinura/scripts/verify-bib.cjs`, `cli/index.mjs`, `SECURITY.md`):**
  - Added `npx sinura verify-bib <file.bib>` using Node.js >= 20 built-in `fetch()` (strictly separate from 100% offline `manuscript-guard.cjs check`).
  - Implemented 3-stage DOI resolution (**Crossref → DataCite → `doi.org/doiRA`**) to prevent false `DOI_NOT_FOUND` on arXiv/Zenodo/DataCite and other-RA DOIs, classifying entries as `VERIFIED`, `VERIFIED_OTHER_RA`, `METADATA_MISMATCH`, `DOI_NOT_FOUND`, `INVALID_DOI_FORMAT`, `UNVERIFIED_NO_DOI`, `SUGGESTED_MATCH`, `SKIPPED_PLACEHOLDER`, `RATE_LIMITED`, or `NETWORK_ERROR`.
  - Added `--lookup-missing-doi` supporting `--openalex-api-key` / `OPENALEX_API_KEY` (aligned with OpenAlex 2026 API key policy) plus automatic Crossref bibliographic title fallback, SSRF/allowlist/redirect/response-size guards, LaTeX accent & Indonesian single-name normalization, TTY-aware `--pretty`/`--json` output, and offline mock-transport tests (`tests/verify-bib.test.mjs`).
  - Updated `SECURITY.md` to document the explicit opt-in network scope boundary and host allowlist.

### Changed
- **Reduced LLM instruction overload (`skills/sinura/SKILL.md`):** Made **Compact+ Mode** (1-line status + itemized open placeholders only when `N > 0` + delta-only **Manuscript State Ledger**) the default closing across `during` turns (including full chapters), reserving the **Full 4-Block Gate** for explicit requests, whole-document pre-submission `after` audits, and multi-reviewer `defend` rebuttals.
- **Explicit LLM vs. `manuscript-guard.cjs` division of labor (`skills/sinura/SKILL.md`):** Prioritized 5 high-leverage scholarly principles (Zero Fabrication, Claim–Evidence Faithfulness, End-to-End Coherence, Critical Synthesis, Senior Prose Craft) while delegating covered mechanical checks to `manuscript-guard.cjs` in terminal environments and retaining direct LLM enforcement in no-terminal Word/Google Docs/web-chat sessions.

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
