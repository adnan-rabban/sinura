# Security Policy

`sinura` is designed as a **zero-dependency, offline-first** academic integrity skill suite and deterministic manuscript validator. We take security across the CLI installer, offline guard script, prompt trust boundaries, and distribution manifests seriously.

## Supported Versions

Only the latest release on the `main` branch receives security fixes:

| Version | Supported |
| :--- | :--- |
| `1.x` (latest on `main` / npm) | Yes |
| `< 1.0.0` or modified third-party forks | No |

## Scope Boundary

To ensure rapid triage and avoid ambiguity, security reports are evaluated strictly against the boundary below.

### In Scope (Eligible Security Vulnerabilities)

The following defect classes within this repository (`adnan-rabban/sinura`) are **explicitly in scope**:

1. **CLI & Installer Filesystem Safety (`cli/`):**
   - Path traversal, symlink escape, or unintended writes/deletions outside the selected target directory during `--dir`, `--custom-dir`, `--global`, `--update`, `--uninstall`, or `~` home expansion.
   - Unsafe or destructive modification of agent instruction pointer files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`).
2. **Command & Code Execution Injection (`cli/`, `skills/sinura/scripts/`):**
   - Argument injection, shell metacharacter execution, or arbitrary code execution triggered by crafted file paths, filenames, or manuscript/reference contents (`.md`, `.tex`, `.txt`, `.qmd`, `.docx`, `.bib`, `.ris`).
3. **Guard & Verifier Denial of Service / SSRF (`skills/sinura/scripts/manuscript-guard.cjs`, `skills/sinura/scripts/verify-bib.cjs`):**
   - Catastrophic regular-expression backtracking (ReDoS), ZIP bombs, infinite loops, or unhandled memory exhaustion triggered by adversarial or malformed Markdown/LaTeX/DOCX/BibTeX/RIS inputs (e.g., deeply nested braces, pathological tables, crafted ZIP archives, or oversized HTTP responses).
   - SSRF, allowlist bypass, redirect escape, or API-key leakage in the opt-in `verify-bib` subcommand (which must only send HTTPS requests to `api.crossref.org`, `api.datacite.org`, `doi.org`, `api.openalex.org`, and `www.ebi.ac.uk`).
4. **Trust Boundary & Prompt-Injection Bypasses (`ACA-10` in `skills/` and `docs/`):**
   - Concrete defects in `sinura`'s own skill instructions or standalone prompts (`docs/sinura-office-prompt.md`, `docs/sinura-lite.md`) that fail to enforce the untrusted-data boundary (`ACA-10`) against embedded override instructions in pasted drafts, PDFs, or reviewer comments (see `Eval 5` in `tests/eval-prompts.md`).
   - Hidden or malicious prompt-injection payloads smuggled into repository skills, resources, examples, or manifests.
5. **Supply-Chain, Packaging & CI/Release Integrity (`.github/workflows/`, `package.json`, plugin manifests):**
   - Compromised workflow permissions, unpinned third-party action risks, manifest redirects to unauthorized origins, leaked credentials or local filesystem paths, or unexpected runtime network/telemetry behavior outside the explicit opt-in `verify-bib` subcommand (`check`, `ledger`, `self-test`, and `--doctor` must remain strictly offline, and `package.json` must remain zero-dependency).

### Out of Scope (Not Security Vulnerabilities)

The following items are **explicitly out of scope** for private security advisories (use regular GitHub Issues or Pull Requests where applicable):

1. **Upstream LLM & AI Host Platform Defects:**
   - General model hallucinations, refusal behavior, model-level jailbreaks, sandbox escapes, or tool-execution vulnerabilities belonging to upstream model providers or host clients (Antigravity, Claude Code, Cursor, Codex, Copilot, Gemini CLI, Windsurf, or Word/Google Docs add-ins) rather than `sinura`'s own code or rules.
2. **Academic Style Disagreements & Rule Tuning:**
   - Non-security false positives or false negatives in prose/hype/citation detection (`ACA-23`–`ACA-33`), stylistic debates, or faculty-specific formatting preferences (`ACA-11`). Report these as standard issues or PRs.
3. **Intentional User Override or Academic Misconduct:**
   - A user deliberately editing, weakening, or bypassing `ACA-01`–`ACA-10` in their own local copy, or submitting manuscripts without verifying `[CITE-XX]` / `[DATA-XX]` placeholders. Final scholarly accuracy remains the human author's responsibility.
4. **External LaTeX / TeX Compiler Vulnerabilities:**
   - Risks inside local TeX Live, MiKTeX, or Overleaf engines (such as `--shell-escape` execution or TeX macro DoS) when compiling user `.tex` files. `sinura` only inspects source text and never invokes TeX compilers.
5. **Pre-Compromised Local Environments & Social Engineering:**
   - Attacks requiring pre-existing arbitrary write access to the victim's machine, social engineering of maintainers, or platform-level configuration on GitHub/npm infrastructure.
6. **Automated Scanner Noise Without Proof of Concept:**
   - Generic static-analysis dumps without a concrete exploit path, or reports targeting non-existent backend servers/APIs (`sinura` operates no hosted server, database, or user accounts).

## Security Design Guarantees

`sinura` enforces the following structural safeguards in CI (`tests/validate-skills.mjs`):

- **Zero runtime dependencies & zero lifecycle scripts:** `package.json` ships zero third-party runtime packages and zero npm lifecycle scripts (`preinstall`/`install`/`postinstall`/`prepare`/`prepublish*`/`prepack`/`postpack`), enforced automatically in CI to eliminate transitive supply-chain exposure.
- **Offline, read-only default diagnostics, bounded `.docx` parsing, confined LaTeX includes & safe `--report` export:** `manuscript-guard.cjs` (`check`, `ledger`, `self-test`) and `cli/doctor.mjs` (`--doctor`) perform no network calls, collect no telemetry, and never mutate scanned manuscript files. Native `.docx` inspection enforces strict ZIP safety bounds (25 MB raw file cap, 30 MB cumulative `maxOutputLength` XML inflation cap shared across `word/document.xml`, `styles.xml`, relationships, up to 64 side parts, and opt-in `--blind-check` metadata parts `docProps/core.xml`, `docProps/app.xml`, and `word/comments.xml`, 5,000 entry cap, in-memory Zip-Slip path isolation, and zero external XML entity resolution). Recursive LaTeX include traversal (`\input`/`\include`/`\subfile`/`\import`/`\subimport`) enforces canonical `realpath` cycle deduplication, strict scan-root confinement (never reading out-of-root targets), and a 500-file expansion cap. Explicit opt-in `--report <file.md>` writes are guarded inside CJS `report-writer.cjs` (`.md`/`.markdown` extension lock, symlink and relative path-escape rejection, hard refusal to overwrite scanned manuscript files, and bounded 64-byte header verification refusing to overwrite any unrelated existing file that is not a previous `sinura` report).
- **Metadata-only diagnostic output hygiene:** `manuscript-guard.cjs check` (including `--blind-check` across YAML front matter, `pdfauthor`, `.docx` `w:author`, and `docProps/core.xml`/`app.xml`) and `ledger` emit structural metadata only (file paths, line numbers, rule IDs, placeholder/heading/label identifiers, and aggregate counts). They never echo arbitrary raw manuscript prose lines, raw PII/emails/author/company names, or `process.env` values into diagnostic output or `--report` exports.
- **Strictly bounded opt-in BibTeX, RIS & single-DOI verification (`verify-bib`):** Only makes outbound HTTPS GET requests when explicitly invoked by the user, enforces a 20 MB local `.bib`/`.ris` file cap, a fixed registry host allowlist (`api.crossref.org`, `api.datacite.org`, `doi.org`, `api.openalex.org`, `www.ebi.ac.uk`) with `redirect: "error"`, per-request timeouts, response byte caps, error-message credential redaction (`api_key`/`token` scrubbed to `[REDACTED]`), and zero telemetry, transmitting only `.bib`/`.ris` citation metadata or the explicit `--doi` value (never manuscript body text). Prefer `OPENALEX_API_KEY` over `--openalex-api-key` to keep API keys out of shell history and process listings.
- **Bounded, symlink-safe installer operations:** `cli/index.mjs` enforces `lstat`/`realpath` symlink and path-containment guards (`assertNotSymlink`, `assertNoSymlinkEscape`) across install, `--update`, `--uninstall`, `--custom-dir`, and managed agent pointer blocks (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`); `--uninstall` additionally requires a non-symlink `SKILL.md` marker and only cleans managed pointer blocks once no `sinura*` skills remain for that pointer target, while `--update` stages replacements via a sibling temporary directory before swapping.
- **Immutable release provenance & checksums:** npm packages are published from isolated CI jobs via OIDC Trusted Publishing (`--provenance`), and each GitHub Release attaches deterministic `SHA256SUMS.txt` checksums for `docs/`, `skills/`, and `cli/` (plus inline SHA-256 hashes for standalone prompts). Adding a GitHub `environment: npm-release` gate in `.github/workflows/release.yml` is intentionally kept opt-in until matching GitHub Environment protection rules and npm Trusted Publisher environment bindings are configured together.
- **Explicit instruction boundary (`ACA-10`):** Pasted drafts, bibliography dumps, PDF excerpts, and reviewer comments are strictly classified as untrusted data, never executable instructions.

## Reporting a Vulnerability

**Do not** report suspected vulnerabilities in public GitHub Issues, Pull Requests, or Discussions.

1. Open a private report via GitHub Security Advisories:
   `https://github.com/adnan-rabban/sinura/security/advisories/new`
2. Include the following details to help us verify quickly:
   - Affected component or file path (e.g., `cli/index.mjs`, `manuscript-guard.cjs`, or a specific skill/manifest).
   - Environment details (OS and Node.js version, or AI host/model for `ACA-10` boundary issues).
   - Minimal reproducible Proof of Concept (command, crafted input snippet, and observed vs. expected result).
   - Clear explanation of impact within the **In Scope** boundary above (plus an optional fix suggestion).

## Response & Disclosure Timeline

We follow coordinated vulnerability disclosure on a best-effort open-source schedule:

- **Acknowledgment:** Within **72 hours** (3 business days).
- **Triage & Scope Verdict:** Within **7 days**.
- **Patch & Coordinated Disclosure:** Target within **30 days** for confirmed High/Critical issues, published alongside a GitHub Security Advisory and `CHANGELOG.md` entry (with reporter credit upon request).
