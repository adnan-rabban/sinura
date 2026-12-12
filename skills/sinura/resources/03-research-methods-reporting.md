# Research Methods, Statistical & Qualitative Reporting

Reference companion for `sinura` (`ACA-02`, `ACA-03`, `ACA-18`, `ACA-20`, `ACA-21`, `ACA-22`). Load when drafting or auditing Methodology, Results, or Discussion sections across quantitative, engineering, qualitative, or mixed-methods manuscripts.

## 1. Quantitative & Statistical Reporting (`ACA-02`, `ACA-20`)

Never invent metrics, sample sizes, test statistics, or $p$-values—insert `[DATA-XX]` whenever actual outputs are not supplied by the user. When real results are provided, report them with full precision and restraint:

- **Descriptive Statistics:** Pair central tendency with dispersion (`M = [DATA-01], SD = [DATA-02]` for parametric data; `Mdn = [DATA-03], IQR = [DATA-04]` for skewed distributions).
- **Inferential Tests (APA 7th Format):** Always include test statistic, degrees of freedom, exact $p$-value (3 decimals, or `p < .001` only when below `0.001`), and an effect size plus confidence interval when available:
  - *t-test:* `t([df]) = [DATA-01], p = [DATA-02], d = [DATA-03], 95% CI [[DATA-04], [DATA-05]]`
  - *ANOVA:* `F([df1], [df2]) = [DATA-01], p = [DATA-02], \eta^2_p = [DATA-03]`
  - *Correlation / Regression:* `r([df]) = [DATA-01], p = [DATA-02]`; `R^2 = [DATA-03], F([df1], [df2]) = [DATA-04], p = [DATA-05]`
- **Survey Instrument Validation (SPSS / SEM / PLS):** Report actual validity tests (item-total correlation / AVE / loading factor) and reliability (Cronbach's alpha / Composite Reliability) against stated thresholds (e.g., $\alpha \ge 0.70$) without inflating borderline values.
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
  - Integrate short verified quotes into analytical narrative rather than stacking unanalyzed interview transcripts.

## 3. Analytical Results & Discussion Pattern (`ACA-17`, `ACA-18`, `ACA-21`)

Avoid merely reciting table numbers (*"Nilai A adalah 80, nilai B adalah 85"*). Structure each Results & Discussion unit through 5 deliberate moves:

1. **Key Pattern / Finding:** Highlight the primary contrast, trend, magnitude, or emergent theme with explicit reference (`Tabel 4.1` / `Tabel~\ref{tab:hasil}`).
2. **Mechanism / Explanation:** Explain *why* the result occurred based on methodology, field context, or architectural properties.
3. **Literature & Theory Reconnection (`ACA-07`, `ACA-21`):** Compare explicitly against Bab II / Related Work theories and prior State-of-the-Art studies—explain both convergence and divergence.
4. **Counter-Arguments, Rival Explanations & Alternative Interpretations (Proactive Steel-Manning):** Explicitly surface plausible rival causes (e.g., confounders, selection bias, novelty/Hawthorne effects, or unmodeled domain shifts) or alternative conceptual readings of the same data. Evaluate each calmly using controls, supplementary evidence, or literature—or concede it transparently as a boundary condition rather than ignoring counter-evidence.
5. **Edge Cases & Methodological Boundaries (`ACA-17`):** Acknowledge outliers, negative results, or threats to internal/external validity objectively without defensive excuses.
