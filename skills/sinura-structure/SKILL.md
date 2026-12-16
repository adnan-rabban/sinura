---
name: sinura-structure
license: MIT
compatibility: 'Companion to sinura core (ACA-01 to ACA-36); works with any Markdown, Word, Google Docs, or LaTeX workflow.'
metadata:
  author: Adnan Rabbani
  version: "1.3.0"
description: 'Multi-venue manuscript architecture companion for sinura covering 3 distinct tracks: Indonesian Thesis/Skripsi/Tesis/Disertasi (6-chapter default for engineering/CS, 5-chapter default for other disciplines, Seminar Proposal, R&D ADDIE/4D/DSR, Variable Operationalization Matrix, abstrak), International Q1 Journal Papers (IMRaD, PRISMA 2020 SLR, Thesis-to-Journal compression, Highlights, Cover Letter, Back-Matter Declarations), and Defense/Sidang & Complex Peer-Review Rebuttals (revisi dosen pembimbing, conflicting reviewers). Use when outlining or drafting chapters, abstracts, SLRs, or journal submissions. Load with the sinura core.'
---
# sinura-structure

> Part of **sinura** (`v1.3.0`). Structural & Venue Mapping Companion for `sinura`.

## How to use this skill

- **Prerequisite Handshake:** Load together with sibling skill `sinura` (`../sinura/SKILL.md`) first for all 36 rules (`ACA-01`–`ACA-36`), modes (`during`/`after`/`defend`), Trust Boundary (`ACA-10`), Delivery Gate, and `scripts/manuscript-guard.cjs`. This skill provides concrete structural blueprints across **3 academic tracks** without duplicating or renumbering core rules.
- **Standalone Fallback:** If `../sinura/SKILL.md` is not available in context, still obey institutional/venue guidelines first (`ACA-11`) and strictly enforce zero fabrication: never invent citations, metrics, specs, or procedures (use `[CITE-XX]`, `[DATA-XX]`, `[SPEC-XX]`, `[METHOD-XX]`).
- **Pre-Writing & Cross-Chapter Coherence Pointers:** For new Track A/B topics or titles, run the 4-gate **Pre-Writing RQ & Design Stress-Test** before drafting; for multi-chapter `after` audits, run the **End-to-End Coherence Audit (*Golden Thread Matrix*)** (`../sinura/resources/04-slr-rnd-journal-submission.md` §1) to flag `BROKEN_CHAIN` links (`ACA-07`, `ACA-08`).

## Universal Abstract Blueprint (IMRaD, `ACA-33`)

Write a single cohesive paragraph (**150–250 words**) moving strictly through 4 stages, followed by **3–5 alphabetically ordered keywords**:
1. **Context & Gap:** Concrete problem and limitation of existing work (no cosmic opener, `ACA-23`).
2. **Method:** Core methodology, dataset, or experimental design.
3. **Results:** Primary empirical outcomes (or `[DATA-XX]` if unsupplied, `ACA-02`).
4. **Conclusion / Contribution:** Key takeaway and practical/theoretical impact.

## Track A: Skripsi / Tesis / Disertasi (6-Bab & 5-Bab)

The Bab I–VI blueprints below follow the 6-Bab layout (engineering/CS default). For the 5-Bab layout (default for other disciplines), use the mapping under **Institutional Adaptations**.

### Bab I: Pendahuluan
- **1.1 Latar Belakang (4-Block Inverted Pyramid):** *Das Sollen* (ideal state) -> *Das Sein* (empirical reality/problem) -> *Research Gap* (defensible methodological, empirical, theoretical, contextual-boundary, or engineering trade-off gap; never merely *"belum pernah diteliti di kampus X"*) -> *Proposed Solution*.
- **1.2 Rumusan Masalah:** Interrogative questions derived directly from *Das Sein* and *Research Gap*.
- **1.3 Batasan Masalah:** Objective methodological scope (`ACA-17`).
- **1.4 Tujuan Penelitian:** Strict 1-to-1 mirror of Rumusan Masalah.
- **1.5 Manfaat Penelitian:** Concrete theoretical and practical value.
- **1.6 Sistematika Penulisan:** Brief chapter roadmap.

### Bab II: Tinjauan Pustaka / Teori Dasar
- **State-of-the-Art (SoA) Matrix:** 3–6 prior studies (prioritizing primary empirical papers over secondary textbooks) comparing method, dataset/object, result, hidden assumptions, and limitation (`ACA-12`), ending with `Penelitian Ini ([TAHUN])` (`ACA-13`).
- **Fundamental Theories:** Include strictly theories actively used in Bab III–V (`ACA-07`).
- **Kerangka Pemikiran:** Connect problem, theory, variables or focus, and the proposed study in the layout the faculty guideline specifies (`ACA-11`). Only when the guideline or supervisor asks for them, use the point format (**Masalah -> Kesempatan/Peluang -> Pendekatan -> Pemecahan Masalah**) or add a **Pohon Hubungan Penelitian**.

### Bab III: Metode Penelitian
- **Alur Penelitian:** Flowchart + step-by-step narrative (`ACA-14`).
- **Instrumen, Operasionalisasi Variabel & Metode:** Scientific justification over alternative approaches (`ACA-16`), plus a **Variable Operationalization / Research Alignment Matrix** (`Variabel -> Dimensi -> Indikator -> Skala/Instrumen -> Rujukan Teori` or qualitative focus grid) locked 1-to-1 to Rumusan Masalah & Kesimpulan (`ACA-08`).
- **Skenario Pengujian / Validitas Riset:** For engineering/quantitative work, specify formulas, thresholds, and baselines (`ACA-15`, `ACA-20`); for qualitative or survey theses (social science, communication, education, law, economics, health), cover research design (case study, phenomenology, content analysis, or Likert survey), informant/sampling criteria, interview/observation/questionnaire instruments, and triangulation or SPSS validity/reliability checks without forcing equations or code (`ACA-22`); for **R&D / Design Science theses** (**ADDIE, 4D, Borg & Gall, DSR**), include expert validation (*validasi ahli materi & media*), revision log, small-group/field trials, and N-Gain/SUS metrics (`[DATA-XX]` if unsupplied; see `../sinura/resources/04-slr-rnd-journal-submission.md`).

### Bab IV: Perancangan dan Implementasi
- **Engineering / Computing:** System/model architecture, requirements, and core algorithm excerpts capped at 25 lines (`ACA-19`; no fabricated specs, `ACA-03`).
- **Social Science / Non-Engineering:** Research object profile, field preparation, and instrument deployment (`ACA-22`).

### Bab V: Hasil dan Pembahasan
- **Hasil Pengujian:** Tables + analytical visualizations that go beyond raw numbers (`ACA-18`; `[DATA-XX]` if unsupplied).
- **Pembahasan Kritis:** Reconnect findings to Bab II theories and SoA studies, explain convergence/divergence, and evaluate plausible rival explanations or alternative interpretations objectively (`ACA-21`).

### Bab VI: Penutup
- **6.1 Kesimpulan:** Fresh, non-verbatim synthesized answers with strict 1-to-1 mapping to Bab I Objectives (`ACA-08`). Zero new data, citations, or generic cliché closers.
- **6.2 Saran:** Actionable future work grounded in acknowledged methodological limitations.

### Institutional Adaptations (`ACA-11`)
- **Seminar Proposal (Sempro):** Deliver Abstract + Bab I–III + Daftar Pustaka + Jadwal Penelitian.
- **5-Chapter Layout:** Apply the mapping below without relaxing Tier 1/2 rules.

| 5-Bab | Non-engineering | Engineering / Computing (when the faculty requires 5 chapters) |
| :--- | :--- | :--- |
| I Pendahuluan | Bab I blueprint | Bab I blueprint |
| II Tinjauan Pustaka | Bab II blueprint | Bab II blueprint |
| III Metode Penelitian | Bab III blueprint, plus field preparation and instrument deployment | Bab III blueprint, plus design from Bab IV (*Metode & Perancangan*) |
| IV Hasil dan Pembahasan | Research object profile, then Bab V blueprint | Implementation from Bab IV, then Bab V blueprint |
| V Penutup | Bab VI blueprint, numbered 5.1 and 5.2 | Bab VI blueprint, numbered 5.1 and 5.2 |

- **No Faculty Guideline Fallback:** When a student does not yet have a faculty guideline PDF, default cleanly to **5-Bab + APA 7th** (Pendahuluan -> Tinjauan Pustaka -> Metode Penelitian -> Hasil dan Pembahasan -> Penutup) for non-engineering disciplines, or **6-Bab + IEEE** for engineering/CS, and restructure seamlessly later if guidelines are provided.
- **Non-Thesis Final Assignments (*Tugas Akhir Non-Skripsi*, Permendiktisaintek No. 39/2025 Art. 18–19):** For undergraduate (*Sarjana/Sarjana Terapan*) or master's (*Magister/Magister Terapan*) final assignments delivered as an individual or team **prototype, applied project, or equivalent capstone artifact**, adapt headings to the institutional rubric (typically: *Problem & User Needs -> Design & Artifact Architecture -> Implementation / Build -> Verification & User Acceptance Testing -> Reflection, Individual Contribution & Limitations*) while keeping all Tier 1 zero-fabrication locks (`[DATA-XX]`, `[SPEC-XX]`, `[METHOD-XX]`) and objective evaluation criteria (`ACA-20`) strictly intact.
- **Indonesian Thesis Layout & Word Formatting:** Follow the faculty guideline for caption punctuation and page layout (`ACA-11`); add a trailing caption period or split tall flowcharts into linked parts only when it asks. Format mathematical formulas for Microsoft Word's native **Insert -> Equation** (UnicodeMath/OMML-ready) with right-aligned equation numbers rather than flat text or screenshots.

## Track B: International Journal Paper (Q1 IMRaD)

When targeting IEEE, ACM, Springer, Elsevier, or Nature-family venues:
1. **Title & Highlights:** Concise, searchable title + 3–5 bullet Highlights (≤ 85 chars each when required by Elsevier).
2. **Abstract (150–250 words) + Alphabetical Keywords.**
3. **1. Introduction:** Problem motivation -> Gap in prior work -> Explicit numbered **Contributions** list -> Paper organization.
4. **2. Related Work:** Thematic synthesis grounded in primary studies (not author-by-author summaries) exposing hidden assumptions + SoA comparison table ending with `This Study ([YEAR])`.
5. **3. Methodology / Proposed Approach:** Formal problem formulation, numbered equations with symbol definitions (`ACA-15`), architecture narrative (`ACA-14`), and complexity/design rationale (`ACA-16`).
6. **4. Experimental Setup & Results:** Datasets, baselines, metrics (`ACA-20`), ablation study, and quantitative tables/figures (`ACA-18`).
7. **5. Discussion & Limitations:** Mechanism behind gains, proactive evaluation of rival explanations/alternative interpretations, failure cases, threats to validity, and objective limitations (`ACA-17`, `ACA-21`).
8. **6. Conclusion & Future Work:** Concise non-verbatim synthesis tied 1-to-1 to stated Contributions without generic cliché closers (`ACA-08`).
9. **Submission Companion Artifacts & Back-Matter Declarations (Desk-Reject Prevention):** *Cover Letter* (novelty, venue fit, thesis-origin disclosure if adapted), **CRediT Author Contribution**, **Ethics/IRB & Informed Consent**, **Data & Code Availability**, **Funding & Conflict of Interest**, **Declaration of Generative AI** (`ACA-35`), and *Response to Reviewers* (Track C).
10. **Specialized Journal Variants (load `../sinura/resources/04-slr-rnd-journal-submission.md`):**
    - **Systematic Literature Review (PRISMA 2020):** PICO/PICOC RQs, reproducible Boolean search strings, Inclusion/Exclusion table, PRISMA selection flow (`[DATA-XX]`), quality assessment rubric, and thematic synthesis.
    - **Thesis-to-Journal Compression:** Condense 60–100 page theses into focused 4,000–6,000 word IMRaD articles around 1–2 sharpest contributions, stripping Bab II textbook definitions (`ACA-06`, `ACA-07`) and disclosing prior thesis origin cleanly (`ACA-05`).

## Track C: Thesis Defense & Peer-Review Rebuttal (`defend` Mode)

For every supervisor, examiner, or reviewer point, output a structured 4-part block:
1. **Critique Point:** Quote or summarize the exact concern neutrally.
2. **Academic Root Cause:** Identify whether it is a methodological gap, missing evidence, unclear phrasing, or scope boundary.
3. **Text Revision Action:** Exact section/line change made (or `[DATA-XX]`/`[CITE-XX]` needed from the author before claiming completion).
4. **Objective Rebuttal Draft:** Polite, appreciative, evidence-backed response ready for a *Response to Reviewers* table or oral defense notes.

**Supervisor Revision from Raw Notes, Complex Peer Reviews & Oral Defense Prep:** Students may paste brief, informal supervisor feedback (e.g., *"judul terlalu luas"*, *"paragraf kurang fokus"*) with their original title or paragraph without pre-analyzing it. Interpret the critique calmly, offer 2–3 focused title options (for title revisions, parameterize unchosen scope elements such as platform, site, demographic, or product category with `[SPEC-XX: ...]` rather than silently inventing an unconfirmed study location) or a revised paragraph preserving real data (`ACA-09`) with a short before/after summary, and provide polite spoken talking points for consultation or seminar/defense Q&A. For multi-reviewer Q1 revisions with **conflicting reviewers** or **out-of-scope experiment requests**, use evidence-based neutral synthesis, objective scope boundaries (`ACA-17`), and exact manuscript line-diff coordinates (`Section X.Y, Page P, Lines L1–L2`; see `../sinura/resources/04-slr-rnd-journal-submission.md`).

**Proactive Mock Reviewer #2 / Pre-Defense Simulation (Opt-In):** When the author requests a pre-submission or pre-defense stress-test without external reviewer notes, generate **3–5 targeted, evidence-grounded killer questions** anchored to concrete methodological red-flags, numeric inconsistencies (`../sinura/resources/03-research-methods-reporting.md` §5–§6), or coherence gaps in the draft—paired with *Why It Matters* and a concrete pre-submission fix or non-defensive oral framing (zero fabricated data/citations, `ACA-01`–`ACA-03`; see `../sinura/resources/04-slr-rnd-journal-submission.md` §6).
