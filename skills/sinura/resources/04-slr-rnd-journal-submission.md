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

### Research Alignment & Variable Operationalization Matrix (Bab III Skripsi / Tesis)

Maintain strict end-to-end alignment across `Rumusan Masalah -> Tujuan -> Variabel/Fokus -> Indikator/Instrumen -> Teknik Analisis -> Kesimpulan` (`ACA-08`). When designing survey/quantitative or mixed-methods instruments, supply a structured operationalization table:

| Variabel / Konstruk | Definisi Operasional | Dimensi | Indikator | Skala / Instrumen | Rujukan Teori |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `[SPEC-01: nama variabel]` | Definisi terukur dalam konteks penelitian | `[SPEC-02]` | `[SPEC-03: indikator item]` | Likert 1–5 / Rasio / Nominal | `[CITE-01: sumber teori]` |

For qualitative studies, adapt columns to: `Fokus Penelitian | Aspek Kajian | Teknik Pengumpulan (Wawancara/Observasi/Dokumen) | Kategori Informan | Kisi-Kisi Pertanyaan`. Never invent questionnaire item counts or validity scores (`[DATA-XX]`).

## 2. R&D / Product Development & Design Science Research (`ADDIE`, `4D`, `Borg & Gall`, `DSR`)

When drafting Education, Informatics, Design, or Applied Engineering development theses (`ACA-16`, `ACA-22`):

- **Explicit Model Justification:** State why the chosen lifecycle (**ADDIE**, **4D Thiagarajan**, **Borg & Gall**, **Waterfall/Agile**, or **Design Science Research / DSR**) fits the artifact and constraints better than alternatives.
- **Validation & Trial Gates (Zero Fabricated Scores, `ACA-02`):**
  - **Expert Validation (*Validasi Ahli Materi & Ahli Media*):** Specify validator criteria, rating rubric (e.g., Likert 1–5, Aiken's V, or Gregory index), feasibility threshold, and actual scores as `[DATA-XX: skor validasi ahli]` plus a structured **Revision Log** (`Masukan Ahli -> Tindak Lanjut Perbaikan Produk`).
  - **Practicality & Effectiveness Trials:** Separate small-group (*uji coba terbatas*) and field trials (*uji lapangan*), reporting actual **SUS / UEQ** usability scores, **N-Gain**, or pre-test/post-test comparisons strictly from user-supplied data (`[DATA-XX]`).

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

## 5. Journal Back-Matter Declarations (Desk-Reject Prevention, `ACA-35`)

Modern Q1 venues (Elsevier, Springer Nature, IEEE, Wiley, MDPI) routinely desk-reject manuscripts missing mandatory post-conclusion declarations. Include only what applies, using placeholders wherever unconfirmed:

- **CRediT Author Contribution Statement:** `[SPEC-01: Author Initials]: Conceptualization, Methodology, Software, Validation, Formal Analysis, Investigation, Writing - Original Draft, Writing - Review & Editing, Supervision.`
- **Ethics Approval & Informed Consent:** State ethics committee/IRB approval number (`[SPEC-02: nomor persetujuan etik/IRB]`) and informed consent protocol, or explicitly state why institutional ethics review was exempt (e.g., public secondary dataset, no human subjects).
- **Data & Code Availability Statement:** Provide persistent repository link/DOI (`[SPEC-03: GitHub/Zenodo/OSF DOI]`) or state objective privacy/legal access conditions.
- **Funding & Conflict of Interest:** State grant numbers (`[SPEC-04]`) or *"This research received no specific grant from any funding agency."* and *"The authors declare no competing financial or personal interests."*
- **Declaration of Generative AI Use (`ACA-35`):** Keep separate from body chapters; state tool name, scope (e.g., language editing/structure verification), human verification responsibility, and confirm AI is not listed as an author.

## 6. Advanced Peer-Review Rebuttals (`defend` Mode)

For multi-reviewer Q1 revisions beyond standard single critiques:

- **Conflicting Reviewers (R1 vs. R2):** Acknowledge both viewpoints neutrally without pitting reviewers against each other, justify the chosen resolution with evidence or venue scope, and explain how the revision balances clarity and rigor.
- **Out-of-Scope / Infeasible Experiment Requests:** Thank the reviewer, provide an objective methodological, ethical, or resource boundary explanation (`ACA-17`) without defensive tone, document the point transparently in *Discussion / Limitations & Future Work*, and never fabricate requested numbers (`ACA-02`).
- **Response-to-Reviewers Traceability:** Pair every rebuttal with exact manuscript diff coordinates (`Section X.Y, Page P, Lines L1–L2`, highlighted color in the marked-up copy) so editors can verify revisions in seconds.
