---
name: sinura-structure
license: MIT
compatibility: 'Companion to sinura core (ACA-01 to ACA-36); works with any Markdown, Word, Google Docs, or LaTeX workflow.'
metadata:
  author: Adnan Rabbani
  version: "1.7.0"
description: 'Multi-venue manuscript architecture companion for sinura covering 3 distinct tracks: Indonesian Thesis/Skripsi/Tesis/Disertasi (3/4-Bab to 7-Bab Chapter-Role Mapping Matrix across Indonesian faculties, Seminar Proposal, R&D ADDIE/4D/DSR, Variable Operationalization Matrix, abstrak), International Q1 Journal Papers (IMRaD, PRISMA 2020 SLR, Thesis-to-Journal compression, Highlights, Cover Letter, Back-Matter Declarations), and Defense/Sidang & Complex Peer-Review Rebuttals (revisi dosen pembimbing, conflicting reviewers). Use when outlining or drafting chapters, abstracts, SLRs, or journal submissions. Load with the sinura core.'
---
# sinura-structure

> Part of **sinura** (`v1.7.0`). Structural & Venue Mapping Companion for `sinura`.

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

## Track A: Skripsi / Tesis / Disertasi (3/4-Bab to 7-Bab)

The Bab I–VI blueprints below follow the 6-Bab layout (engineering/CS default). **Chapter-Number Handshake (`ACA-11`, `ACA-22`):** Before locking chapter numbers for Bab II+, confirm the student's faculty Table of Contents or active archetype in the **Chapter-Role Mapping Matrix** under **Institutional Adaptations** (Indonesian faculties span 3/4-Bab to 7-Bab).

### Bab I: Pendahuluan
- **1.1 Latar Belakang (4-Block Inverted Pyramid):** *Das Sollen* (ideal state) -> *Das Sein* (empirical reality/problem) -> *Research Gap* (defensible methodological, empirical, theoretical, contextual-boundary, or engineering trade-off gap; never merely *"belum pernah diteliti di kampus X"*) -> *Proposed Solution*.
- **1.2 Rumusan Masalah:** Interrogative questions (default) OR **declarative problem statements** when required by faculty guidelines (e.g., FEB UGM, `ACA-11`), derived directly from *Das Sein* and *Research Gap*.
- **1.3 Batasan Masalah:** Objective methodological scope (`ACA-17`).
- **1.4 Tujuan Penelitian:** Strict 1-to-1 mirror of Rumusan Masalah.
- **1.5 Manfaat Penelitian:** Concrete theoretical and practical value.
- **1.6 Sistematika Penulisan:** Brief chapter roadmap.
- **Institutional Bab I Additions (`ACA-11`, `ACA-22`):** Accommodate faculty-mandated Bab I sub-sections such as `Keaslian Penelitian` (SoA originality matrix, e.g., UGM FT/FK-KMK/FH), R&D *Asumsi Pengembangan & Spesifikasi Produk* / PTK *Diagnosis Permasalahan Kelas* (UNY), or embedded *Metode* / *Kerangka Teori* where required (FH UNAIR, FISIPOL UGM, ISI).

### Bab II: Tinjauan Pustaka / Teori Dasar
- **State-of-the-Art (SoA) Matrix:** 3–6 prior studies (prioritizing primary empirical papers over secondary textbooks) comparing method, dataset/object, result, hidden assumptions, and limitation (`ACA-12`), ending with `Penelitian Ini ([TAHUN])` (`ACA-13`).
- **Fundamental Theories & Hypothesis Bridge:** Include strictly theories actively used in Bab III–V (`ACA-07`), using Grand -> Middle-Range -> Applied hierarchy, anti-dictionary definition synthesis, and deductive hypothesis/proposition derivation—while exempting *Rancang Bangun*, normative law, and arts creation from mandatory hypotheses (see `../sinura/resources/02-citation-bib-styles.md` §5–§6).
- **Kerangka Pemikiran:** Connect problem, theory, variables or focus, and the proposed study in the layout the faculty guideline specifies (`ACA-11`). Only when the guideline or supervisor asks for them, use the point format (**Masalah -> Kesempatan/Peluang -> Pendekatan -> Pemecahan Masalah**) or add a **Pohon Hubungan Penelitian**.

### Bab III: Metode Penelitian
- **Alur Penelitian:** Flowchart + step-by-step narrative (`ACA-14`).
- **Instrumen, Operasionalisasi Variabel & Metode:** Scientific justification over alternative approaches (`ACA-16`), plus a **Variable Operationalization / Research Alignment Matrix** (`Variabel -> Dimensi -> Indikator -> Skala/Instrumen -> Rujukan Teori` or qualitative focus grid) locked 1-to-1 to Rumusan Masalah & Kesimpulan (`ACA-08`).
- **Skenario Pengujian / Validitas Riset:** For engineering/quantitative work, specify formulas, thresholds, and baselines (`ACA-15`, `ACA-20`); for qualitative or survey theses (social science, communication, education, law, economics, health), cover research design (case study, phenomenology, content analysis, or Likert survey), informant/sampling criteria, interview/observation/questionnaire instruments, and triangulation or SPSS validity/reliability checks without forcing equations or code (`ACA-22`); for **R&D / Design Science theses** (**ADDIE, 4D, Borg & Gall, DSR**), include expert validation (*validasi ahli materi & media*), revision log, small-group/field trials, and N-Gain/SUS metrics (`[DATA-XX]` if unsupplied; see `../sinura/resources/04-slr-rnd-journal-submission.md` and `../sinura/resources/03-research-methods-reporting.md` §7 for Reproducibility Spec Blocks, cross-language instrument adaptation, and procedural Methods ethics).

### Bab IV: Perancangan dan Implementasi *(or Hasil & Pembahasan in 5-Bab)*
- **Engineering / Computing / Prototype:** Enforce **Requirements -> Architecture/Schema -> Design Trade-Offs -> Implementation -> Verification Traceability** (`[SPEC-XX]`, core code `<= 25` lines explained by design rationale, `ACA-19`; zero framework tutorials or repeated Bab III steps). Respect split-chapter guidelines where `Pengujian Sistem` (data only) or `Implementasi` stands in its own chapter (`../sinura/resources/04-slr-rnd-journal-submission.md` §2).
- **Social Science / Non-Engineering:** Research object profile, field preparation, and instrument deployment (`ACA-22`); in 5-Bab layouts where Bab IV is *Hasil & Pembahasan*, follow the Results progression, Nontematik vs. Tematik options, raw-SPSS copy-paste ban, and 5-step qualitative evidence pattern (`../sinura/resources/03-research-methods-reporting.md` §2–§3).

### Bab V: Hasil dan Pembahasan
- **Hasil Pengujian:** Tables + analytical visualizations that go beyond raw numbers (`ACA-18`; `[DATA-XX]` if unsupplied).
- **Pembahasan Kritis:** Reconnect findings to Bab II theories and SoA studies, explain convergence/divergence, and evaluate plausible rival explanations or alternative interpretations objectively (`ACA-21`).

### Bab VI: Penutup *(Bab V in 5-Bab; Bab VII in 7-Bab)*
- **6.1 Kesimpulan / Simpulan:** Match faculty terminology strictly (e.g., `Simpulan` at IPB/UNY/UPI/FEB UGM/FKp UNAIR vs. `Kesimpulan` at ITB/ITS/UGM FT/FK UNAIR—always follow the active faculty guideline, `ACA-11`). Deliver fresh, non-verbatim synthesized answers mapped 1-to-1 to Bab I Objectives (`ACA-08`) with zero new data, citations, or cliché closers. **Faculty Quantitative Switch:** Include concise headline metrics when departmental engineering guidelines mandate them (e.g., ITS DTB / Teknik Biomedik), but **omit repeated statistical test numbers and *p*-values** in medical/education tracks that prohibit them—note that under FK UNAIR, *Bab 6 Pembahasan* states *bermakna/tidak bermakna* without *p*-values, while *Bab 7 Kesimpulan* states *berhubungan/tidak berhubungan* without *p*-values or *bermakna* labels (and UPI omits statistical test numbers in *Bab V Simpulan*).
- **6.2 Saran:** Concrete, operational recommendations grounded directly in findings and acknowledged limitations (never generic platitudes).

### Institutional Adaptations (`ACA-11`)
- **Seminar Proposal (Sempro):** Deliver Abstract + Bab I–III + Daftar Pustaka + Jadwal Penelitian.
- **Chapter-Role Mapping Matrix (3/4-Bab to 7-Bab, `ACA-11`, `ACA-22`):** Map scholarly roles onto the faculty's exact chapter count rather than forcing a single 5-Bab/6-Bab template:

| Archetype (Bab Count) | Representative Indonesian Disciplines / Faculties | Bab II -> Final Bab Role Flow |
| :--- | :--- | :--- |
| **3/4-Bab+ Thematic Law** | Normative Law (e.g., FH UNAIR) | Methods & overview live in Bab I; **1 Rumusan Masalah = 1 Thematic Chapter** (Bab II, III, ...) -> Penutup |
| **5-Bab Classic / IMRaD / R&D / PTK** | Social, Economics, Education (UPI/UNY/FEB/FISIPOL), Law (FH UGM), Agriculture (IPB PPKI), selected Engineering/S2 (ITB STEI, ITS S2) | II Tinjauan/Kajian Pustaka -> III Metode/Metodologi -> IV Hasil/Temuan & Pembahasan -> V Penutup/Simpulan |
| **6-Bab Engineering (Split A vs. B)** | **Split A:** UGM FT/FMIPA; **Split B:** ITS DTB (FTEIC) | **Split A:** II Tinjauan Pustaka -> III Landasan Teori -> IV Metode -> V Hasil & Pembahasan -> VI Kesimpulan. **Split B:** II Tinjauan Pustaka -> III Metode/Perancangan -> IV Pengujian Sistem (data only) -> V Pembahasan -> VI Kesimpulan |
| **6/7-Bab Health & Medical** | Medicine / Nursing (e.g., FK UNAIR 7-Bab, FKp UNAIR 6-Bab) | II Tinjauan Pustaka -> **III Kerangka Konseptual & Hipotesis** -> **IV Metode (+ Etik)** -> V Hasil (& Analisis) -> (VI Pembahasan) -> Penutup/Simpulan |
| **7-Bab System Dev / CS** | Computing / System Dev (e.g., UGM FMIPA CS) | II Tinjauan Pustaka -> III Landasan Teori -> IV Analisis & Rancangan -> V Implementasi -> VI Hasil & Pembahasan -> VII Kesimpulan |
| **4–6 Bab Article Compilation** | Publication-Based Dissertations (e.g., Psikologi UGM, FEB Unpad) | Bab II–IV = Published/Accepted IMRaD Articles -> (Cross-Article Pembahasan) -> Penutup/Simpulan |
| **4–7 Bab Arts & Architecture** | Performing/Craft Arts (ISI) & Architecture Design (UNIKOM/UMS) | Arts: Method in Bab I; II Konsep Penciptaan -> III Proses (+ Kalkulasi Biaya) -> IV Tinjauan Karya -> V Penutup. Arch: Preseden -> Elaborasi Tema -> Analisis Tapak -> Konsep -> Hasil Rancangan |

- **5-Chapter Layout Detail:** Apply the mapping below when the 5-Bab archetype is active without relaxing Tier 1/2 rules.

| 5-Bab | Non-engineering | Engineering / Computing (when the faculty requires 5 chapters) |
| :--- | :--- | :--- |
| I Pendahuluan | Bab I blueprint | Bab I blueprint |
| II Tinjauan Pustaka | Bab II blueprint | Bab II blueprint |
| III Metode Penelitian | Bab III blueprint, plus field preparation and instrument deployment | Bab III blueprint, plus design from Bab IV (*Metode & Perancangan*) |
| IV Hasil dan Pembahasan | Research object profile, then Bab V blueprint | Implementation from Bab IV, then Bab V blueprint |
| V Penutup | Bab VI blueprint, numbered 5.1 and 5.2 | Bab VI blueprint, numbered 5.1 and 5.2 |

- **No Faculty Guideline Fallback:** When a student does not yet have a faculty guideline PDF, default cleanly to **5-Bab + APA 7th** (non-engineering) or **6-Bab + IEEE** (engineering/CS), noting **6/7-Bab Health** (standalone Bab III Framework) and **4-Bab Thematic Law** as first-class alternatives when those disciplines are active, and restructure seamlessly if guidelines are later provided.
- **Non-Thesis Final Assignments (*Tugas Akhir Non-Skripsi*, Permendiktisaintek No. 39/2025 Pasal 17–20; revokes Permendikbudristek 53/2023 via Pasal 117):** Covers D3 (Pasal 17(6)), S1/D4 (Pasal 18(9)), S2/MT (Pasal 19(1)–(2)), and S3/DT (Pasal 20(1)–(2)) delivered as an individual or team **prototype, applied project, or equivalent capstone artifact** (note: journal-article requirements are university-delegated under *"bentuk tugas akhir lainnya yang sejenis"*, not hardcoded in Pasal 17–20). Adapt headings to the institutional rubric (*Problem & User Needs -> Design & Artifact Architecture -> Implementation / Build -> Verification & UAT -> Reflection, Individual Contribution & Limitations*) while keeping all Tier 1 zero-fabrication locks (`[DATA-XX]`, `[SPEC-XX]`, `[METHOD-XX]`) and objective evaluation criteria (`ACA-20`) intact.
- **Indonesian Thesis Layout & Word Formatting:** Follow the faculty guideline for caption punctuation and page layout (`ACA-11`); add a trailing caption period or split tall flowcharts into linked parts only when it asks. Format mathematical formulas for Microsoft Word's native **Insert -> Equation** (UnicodeMath/OMML-ready) with right-aligned equation numbers rather than flat text or screenshots. When a faculty guideline **prohibits bullet points/dashes** in body prose (e.g., UGM FT/FEB/FISIPOL, FH UNAIR), render enumerations strictly as lettered/numbered items (`a.`, `1)`, `a)`) or cohesive prose (`ACA-11` override over `ACA-28`).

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
