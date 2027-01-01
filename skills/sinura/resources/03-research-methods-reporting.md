# Research Methods, Statistical & Qualitative Reporting

Reference companion for `sinura` (`ACA-02`, `ACA-03`, `ACA-18`, `ACA-20`, `ACA-21`, `ACA-22`). Load when drafting or auditing Methodology, Results, or Discussion sections across quantitative, engineering, qualitative, or mixed-methods manuscripts.

## 1. Quantitative & Statistical Reporting (`ACA-02`, `ACA-20`)

Never invent metrics, sample sizes, test statistics, or $p$-values—insert `[DATA-XX]` whenever actual outputs are not supplied by the user. When real results are provided, report them with full precision and restraint:

- **Descriptive Statistics:** Pair central tendency with dispersion (`M = [DATA-01], SD = [DATA-02]` for parametric data; `Mdn = [DATA-03], IQR = [DATA-04]` for skewed distributions).
- **Inferential Tests (APA 7th Format):** Always include test statistic, degrees of freedom, exact $p$-value (3 decimals, or `p < .001` only when below `0.001`), and an effect size plus confidence interval when available:
  - *t-test:* `t([df]) = [DATA-01], p = [DATA-02], d = [DATA-03], 95% CI [[DATA-04], [DATA-05]]`
  - *ANOVA:* `F([df1], [df2]) = [DATA-01], p = [DATA-02], \eta^2_p = [DATA-03]`
  - *Correlation / Regression:* `r([df]) = [DATA-01], p = [DATA-02]`; `R^2 = [DATA-03], F([df1], [df2]) = [DATA-04], p = [DATA-05]`
- **Population, Sampling & Hypothesis Formulation (`ACA-16`, `ACA-20`):**
  - Specify target population (`N = [DATA-XX]` if finite), sampling frame, technique (*probability*: simple random, stratified, cluster; *non-probability*: purposive, quota, snowball), inclusion/exclusion criteria, and sample-size rationale (e.g., power analysis / G*Power, Cochran, or Slovin when population is known) without inventing respondent counts.
  - State statistical hypotheses explicitly (`H_0` vs. `H_a`), test direction (one-tailed vs. two-tailed), and significance level (e.g., $\alpha = 0.05$) before reporting test results.
- **Survey Instrument Validation (SPSS / SEM / PLS):** Report actual validity tests (item-total correlation / AVE / loading factor) and reliability (Cronbach's alpha / Composite Reliability) against stated thresholds (e.g., $\alpha \ge 0.70$) without inflating borderline values.
- **Classical Assumption Tests (OLS Regression / SPSS):** Report only tests applicable to the data design using `[DATA-XX]` placeholders when unsupplied:
  - *Normality:* Kolmogorov–Smirnov or Shapiro–Wilk (`p = [DATA-01]`).
  - *Multicollinearity:* Tolerance (`[DATA-02]`) and Variance Inflation Factor (`VIF = [DATA-03]`).
  - *Heteroscedasticity:* Glejser, Breusch–Pagan, or White test (`p = [DATA-04]`).
  - *Autocorrelation (Time-Series / Ordered Panel Only):* Durbin–Watson (`DW = [DATA-05]`) or Breusch–Godfrey; **do not** force autocorrelation tests onto purely cross-sectional survey questionnaires.
- **SEM-PLS Reporting (SmartPLS / WarpPLS; modern Hair et al. guidelines):** Separate **Outer Model** (measurement) from **Inner Model** (structural) evaluation using `[DATA-XX]` when unsupplied:
  - *Outer Model (Reflective):* Outer loadings (target $\ge 0.708$), Average Variance Extracted (`AVE` $\ge 0.50$), internal consistency via `rho_A` ($\rho_A$), Composite Reliability (`CR`), and Cronbach's alpha ($0.70\text{–}0.95$), plus **HTMT** ($< 0.85$ strict / $< 0.90$ liberal, bootstrap CI excluding 1) as primary discriminant validity evidence (report Fornell–Larcker only as secondary support if required by institutional guidelines). *(For formative constructs, report indicator weights, bootstrapping significance, collinearity `VIF`, and redundancy analysis.)*
  - *Inner Model (Structural):* Predictor collinearity (`VIF` $< 3.0$ ideally), approximate model fit (`SRMR` $< 0.08$), standardized path coefficients ($\beta$) with bootstrapping $t$-statistic, exact $p$-value, and 95% confidence interval, explanatory power ($R^2$), effect size ($f^2$), and out-of-sample predictive power via **PLSpredict** (comparing PLS-SEM RMSE/MAE against linear benchmarks, alongside $Q^2$ where reported).
- **Causal & Statistical Restraint:**
  - Never claim causation from observational or correlational designs (*"berhubungan dengan"* / *"associated with"*, not *"menyebabkan"* / *"causes"*).
  - Never call non-significant trends ($p > 0.05$) *"marginally significant"* to force a positive conclusion.
  - For ML/engineering benchmarks, report baseline comparisons, variance across seeds/folds when available, and failure/error cases rather than cherry-picking the highest run.

## 2. Qualitative & Mixed-Methods Rigor (`ACA-03`, `ACA-20`, `ACA-22`)

Never force equations, confusion matrices, or source code onto qualitative, legal, humanities, or social-science studies. Ground rigor in verifiable methodological transparency:

- **Design & Sampling Clarity:** State the qualitative paradigm (case study, phenomenology, ethnography, grounded theory, content/discourse analysis), purposive/snowball inclusion criteria, and actual informant count (`[DATA-XX]` if unsupplied).
- **Trustworthiness Criteria (Qualitative Rigor, Lincoln & Guba framework):**
  - *Credibility:* Triangulation (source, method, or theory) and member checking with informants.
  - *Transferability:* Thick description of field context, setting, and boundaries.
  - *Dependability & Confirmability:* Explicit interview/observation protocol, coding procedure (open/axial/thematic coding), and audit trail.
  - *Citation Guard (`ACA-01`, `ACA-04`):* Reference methodological frameworks conceptually with `[CITE-XX]` until the exact edition/year is supplied by the user or verified via live search (never complete classic years from memory).
- **Informant Quotes & Anonymization (`ACA-02`, `ACA-05`):**
  - Never fabricate informant quotes or field notes—use `[DATA-XX: kutipan wawancara informan]` until supplied.
  - Anonymize informants consistently (e.g., `Informan P1`, `Narasumber 2`) unless explicit institutional consent to disclose identity is documented.
  - Integrate short verified quotes via the **5-Step Qualitative Evidence Pattern**: **`Theme / Sub-Theme -> Analytical Claim -> Short Verbatim Quote ([DATA-XX], anonymized) -> Cross-Informant Pattern / Triangulation -> Bab II Theory Link`** (never stack unanalyzed transcripts).

## 3. Analytical Results & Discussion Pattern (`ACA-17`, `ACA-18`, `ACA-21`)

**Results Chapter Progression & Layout (`ACA-11`, `ACA-17`, `ACA-18`, `ACA-32`):** Sequence quantitative Results chapters cleanly (`Object/Respondent Profile -> Descriptive Summary -> Instrument/Assumption Checks -> Hypothesis/Model Tests -> Discussion -> Limitations`; follow faculty guidelines on *Keterbatasan* under `ACA-11`—some faculties restrict it strictly to methodological boundaries, e.g., UNY, while others permit factual operational/access/time constraints, e.g., FKp UNAIR, framed objectively rather than as defensive excuses under `ACA-17`). **Never copy-paste raw SPSS/SmartPLS/R output tables or screenshots**—re-format into clean self-contained tables with readable variable names. Support either **Nontematik** (all Results, then all Discussion) or **Tematik** (Finding A -> Discussion A, with substantive thematic headings when preferred by the faculty), and keep *Hasil* (*what*) cleanly separated from *Pembahasan* (*why/how*) when split across chapters.

Avoid merely reciting table numbers (*"Nilai A adalah 80, nilai B adalah 85"*). Structure each Results & Discussion unit through 5 deliberate moves:

1. **Key Pattern / Finding:** Highlight the primary contrast, trend, magnitude, or emergent theme with explicit reference (`Tabel 4.1` / `Tabel~\ref{tab:hasil}`).
2. **Mechanism / Explanation:** Explain *why* the result occurred based on methodology, field context, or architectural properties.
3. **Literature & Theory Reconnection (`ACA-07`, `ACA-21`):** Compare explicitly against Bab II / Related Work theories and prior State-of-the-Art studies—explain both convergence and divergence.
4. **Counter-Arguments, Rival Explanations & Alternative Interpretations (Proactive Steel-Manning):** Explicitly surface plausible rival causes (e.g., confounders, selection bias, novelty/Hawthorne effects, or unmodeled domain shifts) or alternative conceptual readings of the same data. Evaluate each calmly using controls, supplementary evidence, or literature—or concede it transparently as a boundary condition rather than ignoring counter-evidence.
5. **Edge Cases & Methodological Boundaries (`ACA-17`):** Acknowledge outliers, negative results, or threats to internal/external validity objectively without defensive excuses.

### Senior Critical Discussion Checks (`ACA-17`, `ACA-21`)

Apply three senior-editor checks whenever drafting or auditing Results & Discussion:

1. **Statistical vs. Practical / Substantive Significance:** Always pair $p$-values with explicit effect-size magnitude interpretation ($d$, $r$, $\eta^2_p$, $f^2$, $R^2$, or absolute gain). Never frame a statistically significant result with a negligible effect size (e.g., large-$N$ trivial $r$ or $d$) as a major practical breakthrough.
2. **Null Results & Failure Analysis Protocol:** Report non-significant findings ($p > 0.05$) or model failure cases honestly and constructively—distinguishing limited statistical power, sample heterogeneity, or instrument sensitivity from substantive theoretical falsification without defensive excuses or post-hoc hype.
3. **Literature Contradiction Synthesis:** When findings diverge from prior State-of-the-Art studies, never stop at *"berbeda dengan `[CITE-01]`"* / *"differs from `[CITE-01]`"*; propose concrete structural explanations (sampling frame, regulatory or cultural context, construct operationalization, baseline configuration, or measurement period).

## 4. Specialized Non-STEM Designs & Reporting Checklists (`ACA-02`, `ACA-20`, `ACA-22`)

Apply discipline-native methodological conventions without forcing engineering or quantitative formulas where they do not belong:

- **Legal Research (*Penelitian Hukum Normatif & Empiris*):**
  - Distinguish **normative doctrinal** (*yuridis normatif*) from **empirical socio-legal** (*yuridis empiris*) designs, stating the active legal approach explicitly (*pendekatan perundang-undangan / statute, konseptual / conceptual, kasus / case, historis / historical, perbandingan / comparative*).
  - Categorize sources strictly into **primary legal materials** (*bahan hukum primer*: statutes, court rulings, regulations), **secondary legal materials** (*bahan hukum sekunder*: doctrinal books, peer-reviewed law journals), and **tertiary legal materials** (*bahan hukum tersier*: legal dictionaries/encyclopedias). Verify exact statute numbers/articles (`ACA-01`, `ACA-05`); never invent article numbers (`[CITE-XX]`).
- **Classroom Action Research (*Penelitian Tindakan Kelas / PTK*):**
  - Structure iterative cycles explicitly (e.g., Kemmis & McTaggart: **Perencanaan -> Pelaksanaan -> Observasi -> Refleksi** across *Pra-Siklus*, *Siklus I*, *Siklus II*) with explicit mastery/success criteria (*indikator ketuntasan belajar*) defined upfront (`ACA-20`).
  - Report actual student counts, classical mastery percentages, and observation scores strictly from author-supplied classroom records (`[DATA-XX]`, `ACA-02`).
- **Health & Social Science Reporting Checklists (EQUATOR Network):**
  - **CONSORT 2025** (*Consolidated Standards of Reporting Trials*, 30-item checklist): mandatory scaffold for randomized controlled trials (randomization, allocation concealment, blinding, harms, protocol registration, data sharing).
  - **STROBE** (*Strengthening the Reporting of Observational Studies in Epidemiology*): cohort, case-control, and cross-sectional observational studies (participant flow, confounder control, missing-data handling).
  - **COREQ** (*Consolidated Criteria for Reporting Qualitative Research*): interviews and focus groups (researcher reflexivity, sampling, setting, coding tree, participant checking).
  - Mark all unsupplied participant flow counts, registration IDs, or checklist details with `[DATA-XX]` / `[SPEC-XX]`.

## 5. Methodological Red-Flag Audit Checklist (Reviewer #2 Validity Traps, `ACA-16`, `ACA-17`, `ACA-20`)

Even with zero fabricated numbers, manuscripts face major revision or desk-rejection over preventable design flaws. Audit the active paradigm explicitly before submission:

| Paradigm | Common Fatal Red-Flag | Required Audit Prompt / Fix |
| :--- | :--- | :--- |
| **ML / Computing** | Scaling, feature selection, or SMOTE applied before train–test split; test-set hyperparameter tuning; single-seed reporting; unequal baseline tuning budgets | Flag potential data leakage (`ACA-16`/`ACA-20`); require preprocessing/resampling isolated strictly inside CV folds, variance across seeds/folds (`[DATA-XX]`), and fair baseline budgets. |
| **Survey / Economics / Social** | Single-shot self-report questionnaire without Common Method Bias (CMB) mitigation; unaddressed non-response bias; omitted-variable / endogeneity overclaims | Prioritize **procedural remedies** (multi-source or time-lagged design, psychological separation, anonymity) plus modern statistical checks (**Kock's Full Collinearity VIF** $\le 3.3$ for PLS-SEM; **CFA Marker Variable** / **ULMC** for CB-SEM). Warn explicitly that *Harman's single-factor test* alone is widely criticized as insensitive and often rejected at Q1 journals. Never invent CMB values (`[DATA-XX]`). |
| **Qualitative** | Arbitrary informant count without a paradigm-fit sample-adequacy rationale; unstated researcher role/positionality | Require an explicit sample-adequacy rationale matched to paradigm (**data saturation** for grounded theory/positivist designs, or **Information Power** / **conceptual sufficiency** for Reflexive Thematic Analysis and interpretive designs) plus brief researcher reflexivity (`ACA-03`). |
| **Experimental / Clinical / Quasi-Experimental** | Missing control group or allocation concealment; unadjusted multiple hypothesis testing (*p*-hacking risk); unreported participant attrition/drop-out | Flag internal-validity threats (`ACA-17`, `ACA-20`); require transparent randomization/blinding details, multiplicity adjustments, and full participant flow/attrition accounting (`[DATA-XX]`, aligned with CONSORT 2025 / STROBE). |

## 6. Table, Figure & Cross-Section Numeric Integrity (`ACA-18`, `ACA-32`)

Go beyond table formatting (`booktabs`) to verify quantitative honesty and internal consistency across the entire manuscript:

- **Self-Contained Tables:** Every column header states its unit (`%`, `ms`, `IDR`), every abbreviation/symbol is defined in a table footnote, and every numeric column uses uniform decimal alignment.
- **No False Precision:** Match reported decimals to sample size and instrument resolution—never report 3–4 decimal places for small-`N` percentages (e.g., `84.3729%` on `N = 30`) or Likert averages beyond meaningful precision.
- **Honest Visual Scaling:** Flag truncated y-axes that exaggerate minor differences unless explicitly disclosed and justified; require error bars (SD, SE, or 95% CI) on aggregated mean comparisons.
- **Cross-Section Numeric Parity:** Audit 1-to-1 numeric agreement for total `N`, subgroup sums, percentages, and headline metrics across Abstract, Methodology, Results prose, Tables, and Figures—flagging every mismatch (`e.g., N = 120 in Abstract vs. N = 118 in Methods`) before submission.

## 7. Procedural Methods Hardening: Reproducibility, Instrument Adaptation & Field Ethics (`ACA-03`, `ACA-16`, `ACA-20`, `ACA-22`)

Strengthen **Bab III (*Metode Penelitian / Metodologi / Perancangan*)**—or **Bab IV Metode** in 6/7-Bab Health and Engineering tracks—with verifiable procedural specifics (always locking unsupplied values to `[SPEC-XX]`, `[DATA-XX]`, or `[METHOD-XX]`):

- **Reproducibility Spec Block (Computing / ML / Lab / Prototype):**
  - *Computing & ML:* Hardware/GPU, OS/runtime and library versions (`[SPEC-XX]`), dataset split ratio and stratification, missing-data and outlier policy, preprocessing/resampling isolated strictly inside CV folds, random seed(s), hyperparameter search space, and fair baseline tuning budgets.
  - *Lab, Engineering & Rancang Bangun:* Material grades, equipment brands/types, engineering design standards/criteria, prototype build stages, and objective pass/fail verification criteria (never force social-science sampling/SPSS blocks onto hardware/software design projects).
- **Cross-Cultural Instrument Adaptation & Pilot Protocol (Survey / Health / Education):**
  - When adapting foreign-language instruments (e.g., TAM, UTAUT, SERVQUAL, WHOQOL), specify the 4-stage pipeline: *(1) source citation/permission (`[CITE-XX]`) -> (2) forward–back translation -> (3) expert judgment / content validity (Aiken's V, CVI, or formal validator sign-off, `[DATA-XX]`) -> (4) small-sample pilot / readability test (`[DATA-XX]`) prior to main data collection*, plus explicit missing-data/non-response handling.
- **Procedural Research Ethics Inside Methods & `Metodologi` Framing (`ACA-11`):**
  - Include a procedural *Etika Penelitian* sub-section inside Methods when required by the discipline or faculty—mandatory in clinical/health/human-subject faculties (e.g., FK/FKp UNAIR, FK-KMK UGM) and optional per faculty rules in other tracks (e.g., UPI)—covering *Ethical Clearance / KEPK / IRB* approval number (`[SPEC-XX]`), *informed consent* protocol, informant/respondent anonymization (`P1`, `R01`), and secure data retention (distinct from post-conclusion journal back-matter declarations in `resources/04` §5).
  - Where social/humanities faculties explicitly require **`Metodologi`** (e.g., FISIPOL UGM), briefly anchor the research paradigm (ontology, epistemology, methodology, axiology) before operational procedures.
