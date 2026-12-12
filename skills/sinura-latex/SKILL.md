---
name: sinura-latex
license: MIT
compatibility: Companion to sinura core (ACA-01 to ACA-36 & scripts/manuscript-guard.cjs); works with Overleaf, TeX Live, MiKTeX, or Markdown-to-Word workflows.
metadata:
  author: Adnan Rabbani
  version: "1.0.0"
description: Overleaf-ready LaTeX (.tex) and MS Word-ready Markdown formatting companion for sinura. Covers Indonesian babel localization, booktabs/tabularx tables, numbered equations with variable glossaries, algorithm2e/listings pseudocode, dynamic cross-references (\label/\ref/\autoref/\cref), bibliography setup, special-character escaping, and clean .tex ↔ Markdown conversion. Use when authoring, debugging, or converting skripsi LaTeX, Overleaf papers, or Word manuscripts. Load with the sinura core.
---
# sinura-latex

> Part of **sinura** (`v1.0.0`). LaTeX / Overleaf & Word-Ready Markdown Companion for `sinura`.

## How to use this skill

- **Prerequisite Handshake:** Load together with sibling skill `sinura` (`../sinura/SKILL.md`) first for all 36 rules (`ACA-01`–`ACA-36`), modes (`during`/`after`/`defend`), Trust Boundary (`ACA-10`), Delivery Gate, and `scripts/manuscript-guard.cjs`. This skill provides ready-to-compile LaTeX patterns and clean Markdown export conventions (`ACA-15`, `ACA-19`, `ACA-31`, `ACA-32`, `ACA-35`) without duplicating core rules.
- **Standalone Fallback:** If `../sinura/SKILL.md` is not available in context, still enforce zero fabrication strictly: never invent `\cite{}` entries, metrics, or specs (use `\cite{NEEDED_01}`, `[CITE-XX]`, `[DATA-XX]`, `[SPEC-XX]`).

## 1. Overleaf-Ready Preamble & Multi-File Layout

```latex
% \usepackage[indonesian]{babel} % Enable for Indonesian thesis (Bab, Gambar, Tabel)
\usepackage{booktabs}            % Publication-grade tables (no vertical rules or \hline)
\usepackage{tabularx}            % Auto-wrapping wide tables within \textwidth
\usepackage{threeparttable}      % Aligned table notes below \bottomrule
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{siunitx}             % Optional consistent SI formatting
\usepackage{hyperref}            % Clickable \ref, \autoref, and \cite links
\usepackage[noabbrev]{cleveref}  % Optional smart multi-target \cref{eq:a,eq:b}
```

- **Multi-File Thesis Structure:** Keep `main.tex` clean by splitting chapters with `\include{chapters/bab1}` (starts on a new page) or `\input{sections/metode}` (inline). Never put `\documentclass` or `\begin{document}` inside included chapter files.
- **Bibliography Engines:**
  - **IEEE (`IEEEtran` / BibTeX):** `\bibliographystyle{IEEEtran}` + `\bibliography{references}`.
  - **APA 7th (`biblatex` + Biber):** `\usepackage[style=apa,backend=biber]{biblatex}` + `\addbibresource{references.bib}` + `\printbibliography`.
  - **MLA 9th (`biblatex-mla` + Biber):** `\usepackage[style=mla,backend=biber]{biblatex}` with `\autocite[45]{key}` (omits publisher city).
  - **Harvard / Vancouver (`natbib`):** `\usepackage{natbib}` with `\citep{}` / `\citet{}` and `\bibliographystyle{agsm}` or `vancouver`.

## 2. Dynamic Cross-References & SI Units (`ACA-31`, `ACA-32`)

- Pair `\label{prefix:slug}` with `~` non-breaking spaces: `Gambar~\ref{fig:arsitektur}`, `Tabel~\ref{tab:soa}`, `Persamaan~\eqref{eq:loss}`, `Bab~\ref{ch:metode}` (or `\autoref{}` / `\cref{}`).
- Never write static positional references (*"tabel di atas"*, *"gambar berikut ini"*, *"the table below"*).
- Attach non-breaking spaces before units and escape percent signs: `10~ms`, `220~V`, `98,5\%` (ID) or `98.5\%` (EN).

## 3. Publication-Grade Tables (`booktabs` & `tabularx`, `ACA-32`)

- Forbid vertical lines (`|`), `\hline`, and `\cline`.
- Place **Table** `\caption` **above** the tabular block and **Figure** `\caption` **below** `\includegraphics`.
- End Indonesian thesis captions with a trailing period (`.`) by default per `sinura-structure` (omit if institutional or journal style forbids it).

```latex
\begin{table}[htbp]
  \centering
  \caption{Perbandingan Kinerja Metode Pengujian.}
  \label{tab:kinerja}
  \begin{tabularx}{\textwidth}{>{\raggedright\arraybackslash}Xcc}
    \toprule
    Metode & Akurasi (\%) & Waktu Latih (s) \\
    \midrule
    Baseline \cite{NEEDED_01} & [DATA-01] & [DATA-02] \\
    Penelitian Ini ([TAHUN]) & [DATA-03] & [DATA-04] \\
    \bottomrule
  \end{tabularx}
\end{table}
```

Use `\columnwidth` inside single-column `\begin{table}` for two-column classes (`IEEEtran`, `acmart`), reserving `\textwidth` for `table*` or single-column thesis classes. Use `longtable` (still with `\toprule`, `\midrule`, `\bottomrule` and no `|`) only for multi-page State-of-the-Art matrices. In `IEEEtran` papers, place alphabetical keywords inside `\begin{IEEEkeywords}...\end{IEEEkeywords}` and avoid `\cite{}` inside `\begin{abstract}`.

## 4. Numbered Equations, Glossaries & Pseudocode (`ACA-15`, `ACA-19`)

```latex
\begin{equation}
  \mathcal{L}(\theta) = -\frac{1}{N}\sum_{i=1}^{N} y_i \log(\hat{y}_i)
  \label{eq:cross-entropy}
\end{equation}
dengan $N$ menyatakan jumlah sampel uji, $y_i$ adalah label aktual, dan $\hat{y}_i$ merupakan probabilitas prediksi model pada parameter $\theta$.
```

- Keep every symbol consistent with the **Manuscript State Ledger** (`ACA-35`).
- For algorithms (`ACA-19`), prefer `algorithm2e` or `algpseudocode` over raw source dumps. When source code is essential in a main chapter, cap `listings` blocks at **25 lines** of core logic and move full scripts to an appendix.

## 5. Overleaf Special-Character Escape Pitfalls

Unescaped special characters are the primary cause of Overleaf compile errors in prose and tables. Always escape them outside math/verbatim blocks:

| Raw Character | Escaped LaTeX | Common Pitfall |
| :--- | :--- | :--- |
| `%` | `\%` | Unescaped `%` silently comments out the rest of the line (breaking tables/metrics) |
| `_` | `\_` | Unescaped `_` in variable/file names triggers `Missing $ inserted` |
| `&` | `\&` | Unescaped `&` in Indonesian/APA prose (*"A & B"*) breaks column alignment |
| `#` | `\#` | Unescaped `#` triggers macro parameter errors |
| `$` | `\$` | Unescaped `$` opens unintended math mode |
| `~` | `\textasciitilde{}` | Bare `~` is a non-breaking space, not a visible tilde |
| `[DATA-01]` after `\\` | `{[DATA-01]}` | A leading `[...]` immediately after `\\` in a table row is misparsed as an optional vertical-space argument (`Illegal unit of measure`) |

## 6. Clean LaTeX ↔ MS Word Markdown Conversion (`ACA-35`, `ACA-36`)

- Deliver full chapters or multi-section `.tex` / `.md` outputs as standalone files rather than raw chat dumps.
- When exporting to Word-ready Markdown: use standard ATX headings (`#`, `##`, `###`), clean GFM pipe tables (no HTML `<br>`), `$inline$` / `$$display$$` math delimiters (or UnicodeMath/OMML-ready expressions for Word *Insert → Equation*), and remove LaTeX-only layout macros (`\centering`, `[htbp]`, `\toprule`).
- Before delivery, run the companion validator from the installed `sinura` core skill directory:
  `node <sinura-skill-dir>/scripts/manuscript-guard.cjs check <file.tex> --strict`
  to verify zero `\hline`/vertical table bars, zero orphan `\ref`/`\autoref`/`\cref` targets, zero static positional refs, exact abstract word count, and a complete placeholder inventory.
