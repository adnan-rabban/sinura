# `sinura` Example Manuscripts

Run `sinura`'s offline deterministic validator against these flawed vs. clean manuscripts to see how `manuscript-guard.cjs` flags violations and tracks open placeholders:

```bash
# Inspect all examples at once
npx sinura check examples/

# Compare flawed vs. clean thesis draft (Markdown)
npx sinura check examples/thesis-draft-flawed.md
npx sinura check examples/thesis-draft-clean.md --strict

# Compare flawed vs. clean Overleaf manuscript (LaTeX)
npx sinura check examples/paper-overleaf-flawed.tex
npx sinura check examples/paper-overleaf-clean.tex --strict

# Extract Manuscript State Ledger metadata
npx sinura ledger examples/paper-overleaf-clean.tex
```

| File | Expected Guard Status | What It Demonstrates |
| :--- | :--- | :--- |
| `thesis-draft-flawed.md` | `WARNINGS` | Short abstract (`ACA-33`), cosmic opener (`ACA-23`), hype words (`ACA-24`), em-dash (`ACA-26`), emoji (`ACA-27`), static positional ref (`ACA-32`), plus semantic violations (`ACA-01`, `ACA-02`, `ACA-25`). |
| `thesis-draft-clean.md` | `PASS-WITH-PLACEHOLDERS` | Valid 150–250 word IMRaD abstract, formal EYD V objective-passive prose, zero fabricated claims, explicit table numbering, and tracked `[CITE-XX]` / `[DATA-XX]` placeholders (`0` mechanical warnings). |
| `paper-overleaf-flawed.tex` | `WARNINGS` | Short LaTeX abstract (`ACA-33`), vertical grid lines & `\hline` (`ACA-32`), orphan `\ref{tab:missing}` (`ACA-32`), LaTeX `---` (`ACA-26`), static positional ref (`ACA-32`), and subjective hype (`ACA-24`). |
| `paper-overleaf-clean.tex` | `PASS-WITH-PLACEHOLDERS` | Valid 150–250 word LaTeX abstract with `\textit{}`/`\textbf{}`, `booktabs` + `tabularx` without vertical bars, numbered equation + glossary, valid `\eqref{}`/`\ref{}`, and `\cite{NEEDED_01}` / `[DATA-XX]` placeholders (`0` mechanical warnings). |
