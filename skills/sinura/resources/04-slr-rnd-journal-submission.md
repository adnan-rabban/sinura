# Advanced Thesis & Journal Workflows (R&D, Operationalization, SLR, Compression & Q1 Submission)

Reference companion for `sinura` and `sinura-structure` (`ACA-02`, `ACA-04`, `ACA-05`, `ACA-08`, `ACA-12`, `ACA-16`, `ACA-17`, `ACA-20`, `ACA-22`, `ACA-35`). Load on demand when drafting or auditing Research Gap arguments, Variable Operationalization Matrices, R&D/Design Science theses, Systematic Literature Reviews (PRISMA 2020), Thesis-to-Journal compressions, Q1 Back-Matter Declarations, or complex peer-review rebuttals.

## 1. Research Gap Taxonomy & Alignment Matrix (`ACA-06`, `ACA-08`, `ACA-12`, `ACA-17`)

Never justify a study solely with a weak location excuse (*"belum pernah diteliti di kampus/perusahaan X"*). Anchor Bab I and Related Work in one or more defensible scientific gaps:

1. **Methodological Gap:** Prior studies rely on biased sampling, missing baselines, weak validation, or uncalibrated instruments.
2. **Empirical / Evidence Contradiction Gap:** Prior findings diverge across cohorts or conditions without a reconciled mechanism.
3. **Theoretical / Conceptual Gap:** Existing frameworks omit a mediating/moderating mechanism or fail to link two constructs.
4. **Contextual / Population Boundary Gap:** Prior results cannot generalize under distinct regulatory, linguistic, resource, or demographic constraints (justified objectively by structural differences, not geography alone).
5. **Engineering / Practical Trade-Off Gap:** Existing systems suffer measurable bottlenecks in latency, memory, interpretability, cost, or field deployability.

- **Hidden Assumptions Interrogation (`SYNTHESIS 4–5`):** Beyond surface limitations, explicitly expose unstated premises embedded in prior State-of-the-Art studies or the research question itself (e.g., linearity assumptions, population homogeneity, metric-as-construct validity, or static deployment conditions). Documenting which premise fails under target constraints sharpens the gap argument and preempts peer-review challenges.

### Pre-Writing RQ & Research Design Stress-Test (4 Gates, Paradigm-Aware)

Before entering `during` mode on a new topic or title, stress-test the research framing across 4 gates without inventing data (`ACA-02`, `ACA-22`):

1. **Analytical Tension Gate (Paradigm-Aware):** Ensure the RQ goes beyond trivial surface description answerable with a single count or unanalyzed list. Respect discipline-valid exploratory, interpretive, or doctrinal RQs (e.g., phenomenology, ethnography, exploratory case studies, normative legal analysis, or descriptive epidemiology, `ACA-22`) while tightening quantitative/engineering RQs toward explicit mechanisms, comparisons, trade-offs, or boundary conditions.
2. **Causal–Design Alignment Gate:** If a title or RQ claims causal impact (*"Pengaruh / Effect of X on Y"*), verify whether the design supports causal inference (experiment, quasi-experiment, longitudinal/panel controls); if using a one-shot cross-sectional survey or observational split, recommend recalibrating the claim to association or prediction (or documenting causal limits upfront).
3. **Observability Gate:** Verify that every construct in the RQ can be credibly measured, observed, or documented within the stated population, timeframe, and accessible data sources.
4. **Gap Defensibility Gate:** Test whether the claimed gap still holds against international/English equivalents of the search keywords rather than relying on *"never studied at Location X"*.

### Research Alignment & Variable Operationalization Matrix (Planning — `during` Mode)

Maintain strict end-to-end alignment across `Rumusan Masalah -> Tujuan -> Variabel/Fokus -> Indikator/Instrumen -> Teknik Analisis -> Kesimpulan` (`ACA-08`). When designing survey/quantitative or mixed-methods instruments, supply a structured operationalization table:

| Variabel / Konstruk | Definisi Operasional | Dimensi | Indikator | Skala / Instrumen | Rujukan Teori |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `[SPEC-01: nama variabel]` | Definisi terukur dalam konteks penelitian | `[SPEC-02]` | `[SPEC-03: indikator item]` | Likert 1–5 / Rasio / Nominal | `[CITE-01: sumber teori]` |

For qualitative studies, adapt columns to: `Fokus Penelitian | Aspek Kajian | Teknik Pengumpulan (Wawancara/Observasi/Dokumen) | Kategori Informan | Kisi-Kisi Pertanyaan`. Never invent questionnaire item counts or validity scores (`[DATA-XX]`).

### End-to-End Coherence Audit (*Golden Thread Matrix* — Multi-Chapter `after` Mode)

When auditing multi-chapter theses (3/4-Bab to 7-Bab, Non-Skripsi) or full IMRaD drafts in `after` mode, verify unbroken logical continuity from RQ to Conclusion (`ACA-07`, `ACA-08`, `ACA-21`):

| RQ | Theory / Literature (Bab II / Related Work) | Variable & Method (Bab III–IV) | Evidence / Artifact (Results) | Discussion | Conclusion (Final Bab) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RQ1` | `[Theory / Construct A]` | `[Var X -> Instrument -> Test]` | `[Table/Figure / DATA-XX]` | `[Reconnected?]` | `[1-to-1 Answer?]` | `ALIGNED` / `BROKEN_CHAIN` |

Flag every `BROKEN_CHAIN` explicitly: (a) **orphaned theory** introduced in Literature Review but never operationalized or discussed (`ACA-07`), (b) **untested variable** defined in Methods without matching Results evidence, (c) **RQ–method mismatch** (e.g., causal/process RQ paired only with bivariate correlation), and (d) **unsupported conclusion** introducing claims not backed by Results (`ACA-08`).

## 2. R&D / Product Development & Design Science Research (`ADDIE`, `4D`, `Borg & Gall`, `DSR`)

When drafting Education, Informatics, Design, or Applied Engineering development theses (`ACA-16`, `ACA-22`):

- **Explicit Model Justification:** State why the chosen lifecycle (**ADDIE**, **4D Thiagarajan**, **Borg & Gall**, **Waterfall/Agile**, or **Design Science Research / DSR**) fits the artifact and constraints better than alternatives.
- **Validation & Trial Gates (Zero Fabricated Scores, `ACA-02`):**
  - **Expert Validation (*Validasi Ahli Materi & Ahli Media*):** Specify validator criteria, rating rubric (e.g., Likert 1–5, Aiken's V, or Gregory index), feasibility threshold, and actual scores as `[DATA-XX: skor validasi ahli]` plus a structured **Revision Log** (`Masukan Ahli -> Tindak Lanjut Perbaikan Produk`).
  - **Practicality & Effectiveness Trials:** Separate small-group (*uji coba terbatas*) and field trials (*uji lapangan*), reporting actual **SUS / UEQ** usability scores, **N-Gain**, or pre-test/post-test comparisons strictly from user-supplied data (`[DATA-XX]`).
- **Engineering / Computing / Prototype Bab IV Traceability & Anti-Patterns (`ACA-03`, `ACA-19`):**
  - Map **Functional & Non-Functional Requirements -> Architecture / Data Schema / Design Trade-Offs -> Implementation Mapping -> Verification / Test Cases** (`[SPEC-XX]` for unsupplied specs).
  - **Bab IV Anti-Patterns (Forbid):** Generic library/framework definitions (*"React adalah..."*), installation tutorials, boilerplate CRUD dumps, repeating Bab III procedures, and line-by-line narration of `<= 25`-line code excerpts (explain *design rationale, complexity, and edge-case handling* instead). Respect faculty splits that isolate `Pengujian Sistem` (measurement data only) from `Pembahasan`.

## 3. Systematic Literature Review & Scoping / Bibliometric Review (`PRISMA 2020`)

For SLR, scoping, or bibliometric papers and theses, follow the **PRISMA 2020** transparency pipeline instead of standard empirical IMRaD (`ACA-04`, `ACA-12`):

1. **Review Questions & Framework:** Formulate RQs explicitly using **PICO / PICOC / SPIDER**.
2. **Search Strategy:** List exact databases (Scopus, IEEE Xplore, ACM DL, ScienceDirect, PubMed, SINTA/Garuda), date window, and reproducible Boolean search strings.
3. **Inclusion & Exclusion Criteria:** Tabulate explicit objective rules (language, publication type, peer-review status, empirical requirement, year span).
4. **PRISMA Selection Flow (`[DATA-XX]`):** Track `Records Identified -> Duplicates Removed -> Title/Abstract Screened -> Full-Text Assessed -> Studies Included` using real author counts only (never invent PRISMA counts!).
5. **Quality Assessment & Data Extraction:** Define scoring criteria (e.g., JBI, CASP, or Kitchenham checklist) and extract a comparative synthesis matrix highlighting trends, methodological weaknesses, and open research agendas.

## 4. Thesis-to-Journal Compression (*Skripsi/Tesis -> Artikel SINTA / Scopus Q1*)

When converting a 60–100 page thesis into a focused 4,000–6,000 word journal article (`ACA-05`, `ACA-07`, `ACA-33`):

1. **Single Sharp Contribution:** Distill the manuscript around the strongest 1–2 empirical/methodological findings rather than cramming every thesis chapter into one paper.
2. **Eliminate Textbook Bab II Prose:** Remove foundational definitions (`ACA-06`) and unused theories (`ACA-07`); replace with concise thematic Related Work + SoA table.
3. **Compress Method & Move Exhaustive Detail:** Keep exact reproducibility details in Method; move full questionnaires, raw logs, or extended derivations to Supplementary Material.
4. **Self-Plagiarism & Origin Disclosure (`ACA-05`):** Rewrite overlapping narrative cleanly for the journal audience and disclose prior thesis/dissertation origin in the Cover Letter or acknowledgments footnote per publisher/COPE policy.
5. **Re-Check Abstract & Limits:** Re-verify the 150–250 word IMRaD abstract (`ACA-33`), Highlights (<= 85 chars each when required), and journal reference/page caps.
- **Publication-Based / Article Compilation Dissertations (*Tipe Kumpulan Artikel*, e.g., UGM Psikologi / Unpad):** Verify *unity of research purpose* across included articles, confirm journal status meets institutional thresholds (`published`/`accepted` rather than merely `submitted`), add the mandatory per-chapter publication footnote/DOI, verify publisher reuse rights (Sherpa/Romeo) plus written co-author consent, and rewrite `Bab I Pendahuluan` cleanly to avoid self-plagiarism against individual article introductions.

## 5. Journal Back-Matter Declarations (Desk-Reject Prevention, `ACA-35`)

Modern Q1 venues (Elsevier, Springer Nature, IEEE, Wiley, MDPI) routinely desk-reject manuscripts missing mandatory post-conclusion declarations. Include only what applies, using placeholders wherever unconfirmed:

- **CRediT Author Contribution Statement:** `[SPEC-01: Author Initials]: Conceptualization, Methodology, Software, Validation, Formal Analysis, Investigation, Writing - Original Draft, Writing - Review & Editing, Supervision.`
- **Ethics Approval & Informed Consent:** State ethics committee/IRB approval number (`[SPEC-02: nomor persetujuan etik/IRB]`) and informed consent protocol, or explicitly state why institutional ethics review was exempt (e.g., public secondary dataset, no human subjects).
- **Data & Code Availability Statement:** Provide persistent repository link/DOI (`[SPEC-03: GitHub/Zenodo/OSF DOI]`) or state objective privacy/legal access conditions.
- **Funding & Conflict of Interest:** State grant numbers (`[SPEC-04]`) or *"This research received no specific grant from any funding agency."* and *"The authors declare no competing financial or personal interests."*
- **Declaration of Generative AI Use (`ACA-35`):** Keep separate from body chapters; state tool name, scope (e.g., language editing/structure verification), human verification responsibility, and confirm AI is not listed as an author. *(Note: Indonesian faculties are increasingly adding thesis-level Generative AI rules—for example, FH UGM `2026` mandates a Generative AI declaration on the thesis **Halaman Pernyataan**, and UI `SK Rektor 1488/2025` references its university GenAI regulation `Perrek 16/2025`; always follow exact campus placement and wording under `ACA-11`.)*

## 6. Advanced Peer-Review Rebuttals (`defend` Mode)

For multi-reviewer Q1 revisions beyond standard single critiques:

- **Conflicting Reviewers (R1 vs. R2):** Acknowledge both viewpoints neutrally without pitting reviewers against each other, justify the chosen resolution with evidence or venue scope, and explain how the revision balances clarity and rigor.
- **Out-of-Scope / Infeasible Experiment Requests:** Thank the reviewer, provide an objective methodological, ethical, or resource boundary explanation (`ACA-17`) without defensive tone, document the point transparently in *Discussion / Limitations & Future Work*, and never fabricate requested numbers (`ACA-02`).
- **Response-to-Reviewers Traceability:** Pair every rebuttal with exact manuscript diff coordinates (`Section X.Y, Page P, Lines L1–L2`, highlighted color in the marked-up copy) so editors can verify revisions in seconds.

### Proactive Mock Reviewer #2 / Pre-Defense Simulator (Opt-In `defend` Mode)

When an author requests adversarial pre-submission review or thesis-defense simulation *before* external comments arrive, generate **3–5 highest-risk, draft-grounded critiques** (never generic boilerplate and never harsh/dismissive) while strictly obeying `ACA-01`–`ACA-03` zero fabrication:

1. **Likely Examiner / Reviewer #2 Question:** Direct, tough, neutral question anchored to a specific section, claim, table, or methodological choice in the supplied draft (cross-check `resources/03-research-methods-reporting.md` §5–§6 and §1 *Golden Thread*).
2. **Why It Matters:** Exact validity, logical coherence, numeric parity, or scope vulnerability being tested.
3. **Pre-Submission Revision or Defense Prep:** Concrete manuscript edit (or `[DATA-XX]`/`[CITE-XX]` needed from the author before claiming closure) plus concise, non-defensive oral defense framing.
