import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const guardLib = require("../skills/sinura/scripts/manuscript-guard.cjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const GUARD_PATH = path.join(ROOT, "skills", "sinura", "scripts", "manuscript-guard.cjs");

function runGuard(args) {
  const res = spawnSync(process.execPath, [GUARD_PATH, ...args], {
    encoding: "utf8",
  });
  let json = null;
  if (res.stdout && res.stdout.trim().startsWith("{")) {
    json = JSON.parse(res.stdout);
  }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json };
}

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sinura-guard-tdd-"));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("baseline: clean markdown with 160-word abstract passes with 0 findings", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "clean.md");
    const body = Array(160).fill("penelitian").join(" ");
    fs.writeFileSync(
      fp,
      `# Abstrak\n\n${body}\n\nKata Kunci: akurasi, evaluasi, sistem\n\n## Bab I\n\nSistem evaluasi diterapkan pada data uji.\n`,
      "utf8"
    );
    const res = runGuard(["check", fp]);
    assert.equal(res.status, 0);
    assert.equal(res.json.status, "PASS");
    assert.equal(res.json.mechanical_findings_count, 0);
    assert.equal(res.json.abstracts.length, 1);
    assert.equal(res.json.abstracts[0].words, 160);
  });
});

test("LaTeX abstract preserves words inside \\textbf, \\textit, \\emph and ignores % comments", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "paper.tex");
    const filler = Array(147).fill("pengujian").join(" ");
    // 2 + 1 + 2 + 1 + 2 + 147 = 155 words
    const tex = [
      "\\begin{abstract}",
      "\\textbf{Penelitian ini} mengevaluasi \\textit{machine learning} serta \\emph{deep learning}",
      "% komentar ini tidak boleh ikut dihitung sebagai kata abstrak",
      `${filler} \\cite{smith2024}.`,
      "\\end{abstract}",
    ].join("\n");
    fs.writeFileSync(fp, tex, "utf8");
    fs.writeFileSync(path.join(dir, "refs.bib"), "@article{smith2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const res = runGuard(["check", fp]);
    assert.equal(res.status, 0);
    assert.equal(res.json.abstracts.length, 1);
    assert.equal(res.json.abstracts[0].words, 155);
    assert.equal(res.json.abstracts[0].in_range_150_250, true);
    assert.equal(res.json.mechanical_findings_count, 0);
  });
});

test("LaTeX abstract handles nested formatting braces like \\textbf{Model \\textit{deep learning}}", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "nested.tex");
    const filler = Array(148).fill("metode").join(" ");
    // 3 + 148 = 151 words
    const tex = `\\begin{abstract}\n\\textbf{Model \\textit{deep learning}} ${filler}\n\\end{abstract}\n`;
    fs.writeFileSync(fp, tex, "utf8");
    fs.writeFileSync(path.join(dir, "refs.bib"), "@article{smith2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const res = runGuard(["check", fp]);
    assert.equal(res.json.abstracts.length, 1);
    assert.equal(res.json.abstracts[0].words, 151);
    assert.equal(res.json.abstracts[0].in_range_150_250, true);
  });
});

test("bilingual markdown detects BOTH # Abstrak (ID) and # Abstract (EN) with accurate line numbers", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "bilingual.md");
    const validId = Array(160).fill("penelitian").join(" ");
    const md = [
      "# Abstrak",
      "",
      validId,
      "",
      "Kata Kunci: a, b, c",
      "",
      "# Abstract",
      "",
      "This English abstract is intentionally too short for IMRaD.",
      "",
      "Keywords: a, b, c",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");
    const res = runGuard(["check", fp]);
    assert.equal(res.json.abstracts.length, 2);
    assert.equal(res.json.abstracts[0].in_range_150_250, true);
    assert.equal(res.json.abstracts[1].in_range_150_250, false);
    const aca33 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(aca33.length, 1);
    assert.equal(aca33[0].line, 7);
  });
});

test("markdown detects bold standalone **Abstrak** heading and ignores abstract inside fenced code blocks", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "bold-abs.md");
    const md = [
      "```markdown",
      "# Abstract",
      "",
      "Short example inside fence should be ignored.",
      "```",
      "",
      "**Abstrak**",
      "",
      "Abstrak bold ini terlalu singkat.",
      "",
      "**Kata Kunci:** satu, dua, tiga",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");
    const res = runGuard(["check", fp]);
    assert.equal(res.json.abstracts.length, 1);
    assert.equal(res.json.abstracts[0].words, 5);
    assert.equal(res.json.abstracts[0].in_range_150_250, false);
    const aca33 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(aca33.length, 1);
    assert.equal(aca33[0].line, 7);
  });
});

test("LaTeX ignores % comments and verbatim/lstlisting blocks for \\hline and \\label", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "comments.tex");
    const tex = [
      "% \\hline",
      "% \\label{eq:commented}",
      "\\begin{verbatim}",
      "\\hline",
      "\\begin{tabular}{|c|c|}",
      "\\end{verbatim}",
      "\\begin{lstlisting}",
      "\\hline",
      "\\end{lstlisting}",
      "Lihat Persamaan~\\ref{eq:commented}.",
    ].join("\n");
    fs.writeFileSync(fp, tex, "utf8");
    fs.writeFileSync(path.join(dir, "refs.bib"), "@article{smith2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const res = runGuard(["check", fp]);
    const hlineFindings = res.json.mechanical_findings.filter((f) => f.message.includes("\\hline"));
    const barFindings = res.json.mechanical_findings.filter((f) => f.message.includes("Vertical grid"));
    const orphanFindings = res.json.mechanical_findings.filter((f) => f.message.includes("eq:commented"));
    assert.equal(hlineFindings.length, 0, "Commented and verbatim \\hline should not trigger ACA-32");
    assert.equal(barFindings.length, 0, "Verbatim vertical bar should not trigger ACA-32");
    assert.equal(orphanFindings.length, 1, "Commented \\label must not hide orphan \\ref");
  });
});

test("LaTeX catches vertical bars in tabular[t]{|p{3cm}|c|}, tabularx, and longtable while allowing clean tables", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "tables.tex");
    const tex = [
      "\\begin{tabular}[t]{|p{3cm}|c|}",
      "A & B \\\\",
      "\\end{tabular}",
      "\\begin{tabularx}{\\textwidth}{|l|X|}",
      "A & B \\\\",
      "\\end{tabularx}",
      "\\begin{longtable}[c]{|l|r|}",
      "A & B \\\\",
      "\\end{longtable}",
      "\\begin{tabularx}{\\textwidth}{>{\\raggedright\\arraybackslash}l X}",
      "\\toprule",
      "A & B \\\\",
      "\\bottomrule",
      "\\end{tabularx}",
    ].join("\n");
    fs.writeFileSync(fp, tex, "utf8");
    fs.writeFileSync(path.join(dir, "refs.bib"), "@article{smith2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const res = runGuard(["check", fp]);
    const barFindings = res.json.mechanical_findings.filter((f) => f.rule === "ACA-32" && f.message.includes("Vertical"));
    assert.equal(barFindings.length, 3);
  });
});

test("LaTeX tracks \\autoref, \\cref, \\Cref (including multi-target) for orphan reference checks", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "refs.tex");
    const tex = [
      "\\begin{equation}\\label{eq:valid} y = x \\end{equation}",
      "See \\autoref{eq:valid}, \\autoref{fig:missing}, and \\cref{eq:valid,tab:missing}.",
      "Also \\Cref{sec:missing}.",
    ].join("\n");
    fs.writeFileSync(fp, tex, "utf8");
    fs.writeFileSync(path.join(dir, "refs.bib"), "@article{smith2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const res = runGuard(["check", fp]);
    const orphans = res.json.mechanical_findings.filter((f) => f.rule === "ACA-32" && f.message.includes("Orphan"));
    assert.equal(orphans.length, 3);
    assert.ok(orphans.some((f) => f.message.includes("fig:missing")));
    assert.ok(orphans.some((f) => f.message.includes("tab:missing")));
    assert.ok(orphans.some((f) => f.message.includes("sec:missing")));
  });
});

test("ACA-24 flags 'sempurna', English 'revolutionary'/'groundbreaking', and subjective 'state-of-the-art' without flagging SoA headings", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "hype.md");
    const md = [
      "## Perbandingan State-of-the-Art (SoA)",
      "",
      "Tabel State-of-the-Art (SoA) merangkum lima penelitian terdahulu.",
      "Metode usulan menghasilkan kinerja sempurna pada pengujian.",
      "Arsitektur ini merupakan solusi state-of-the-art di bidangnya.",
      "Our revolutionary and groundbreaking method improves triage.",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");
    const res = runGuard(["check", fp]);
    const aca24 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-24");
    assert.equal(aca24.length, 3);
    assert.equal(aca24[0].line, 4);
    assert.equal(aca24[1].line, 5);
    assert.equal(aca24[2].line, 6);
  });
});

test("ACA-26 flags spaced parenthetical en-dash and LaTeX --- without flagging numeric ranges or Markdown ---", () => {
  withTempDir((dir) => {
    const mdPath = path.join(dir, "dashes.md");
    const md = [
      "---",
      "title: Sample",
      "---",
      "",
      "Rentang 150–250 kata pada Bab I–VI diperbolehkan.",
      "Model ini – meskipun ringan – mengalami penurunan presisi.",
      "",
      "---",
    ].join("\n");
    fs.writeFileSync(mdPath, md, "utf8");
    const rMd = runGuard(["check", mdPath]);
    const mdAca26 = rMd.json.mechanical_findings.filter((f) => f.rule === "ACA-26");
    assert.equal(mdAca26.length, 1);
    assert.equal(mdAca26[0].line, 6);

    const texPath = path.join(dir, "dashes.tex");
    const tex = "Rentang 150--250 diperbolehkan.\nModel ini---meskipun ringan---gagal.\n";
    fs.writeFileSync(texPath, tex, "utf8");
    const rTex = runGuard(["check", texPath]);
    const texAca26 = rTex.json.mechanical_findings.filter((f) => f.rule === "ACA-26");
    assert.equal(texAca26.length, 1);
    assert.equal(texAca26[0].line, 2);
  });
});

test("ACA-32 flags static positional references in Indonesian and English", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "static-ref.md");
    const md = [
      "Hasil evaluasi ditunjukkan pada Tabel 2.1 dan Gambar 3.2.",
      "Seperti terlihat pada tabel di atas dan gambar di bawah ini.",
      "As shown in the table below, accuracy improved.",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");
    const res = runGuard(["check", fp]);
    const aca32 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-32");
    assert.equal(aca32.length, 2);
    assert.equal(aca32[0].line, 2);
    assert.equal(aca32[1].line, 3);
  });
});

test("check --strict exits with code 1 on WARNINGS and 0 on PASS / PASS-WITH-PLACEHOLDERS", () => {
  withTempDir((dir) => {
    const warnFp = path.join(dir, "warn.md");
    fs.writeFileSync(warnFp, "Di era perkembangan teknologi saat ini.\n", "utf8");
    const rDefault = runGuard(["check", warnFp]);
    assert.equal(rDefault.status, 0);
    assert.equal(rDefault.json.status, "WARNINGS");

    const rStrict = runGuard(["check", "--strict", warnFp]);
    assert.equal(rStrict.status, 1);
    assert.equal(rStrict.json.status, "WARNINGS");

    const rStrictAfter = runGuard(["check", warnFp, "--strict"]);
    assert.equal(rStrictAfter.status, 1);

    const phFp = path.join(dir, "placeholder.md");
    fs.writeFileSync(phFp, "Nilai akurasi aktual sebesar [DATA-01: akurasi uji].\n", "utf8");
    const rPh = runGuard(["check", "--strict", phFp]);
    assert.equal(rPh.status, 0);
    assert.equal(rPh.json.status, "PASS-WITH-PLACEHOLDERS");
  });
});

test("directory scan supports .txt and .qmd alongside .md and .tex", () => {
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "notes.txt"), "Metode revolusioner diuji [DATA-01].\n", "utf8");
    fs.writeFileSync(
      path.join(dir, "chapter.qmd"),
      "---\ntitle: Quarto Draft\n---\n\nHasil observasi [CITE-01: observasi].\n",
      "utf8"
    );
    const res = runGuard(["check", dir]);
    assert.equal(res.status, 0);
    assert.equal(res.json.files_scanned, 2);
    assert.equal(res.json.open_placeholders_count, 2);
    assert.equal(res.json.mechanical_findings.filter((f) => f.rule === "ACA-24").length, 1);
  });
});

test("ACA-23 flags unsupported universal generalizations in ID and EN without flagging hedged evidence prose", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "generalizations.md");
    const md = [
      "Temuan empiris menunjukkan penurunan latensi pada skenario uji [CITE-01: latensi].",
      "Semua orang tahu bahwa transformasi digital meningkatkan kinerja.",
      "Tidak ada yang meragukan efektivitas kebijakan tersebut.",
      "Sudah menjadi rahasia umum bahwa data survei memiliki bias.",
      "Everyone knows that neural models generalize better.",
      "No one can deny that this method outperforms baselines.",
      "It goes without saying that accuracy improves over time.",
      "This architecture is undeniably superior across all cohorts.",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");
    const res = runGuard(["check", fp]);
    const aca23 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-23");
    assert.equal(aca23.length, 7);
    assert.deepEqual(
      aca23.map((f) => f.line),
      [2, 3, 4, 5, 6, 7, 8]
    );
  });
});

test("ledger subcommand extracts headings, equation labels, and placeholders cleanly", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "paper.tex");
    const tex = [
      "\\section{Metode}",
      "\\begin{equation}\\label{eq:obj} y = x \\end{equation}",
      "Nilai uji sebesar [DATA-01: skor] mengacu pada \\cite{NEEDED_01}.",
    ].join("\n");
    fs.writeFileSync(fp, tex, "utf8");
    const res = runGuard(["ledger", fp]);
    assert.equal(res.status, 0);
    assert.equal(res.json.files_scanned, 1);
    assert.equal(res.json.sections.length, 1);
    assert.equal(res.json.equation_labels.length, 1);
    assert.equal(res.json.equation_labels[0].label, "eq:obj");
    assert.equal(res.json.open_placeholders.length, 2);
  });
});

test("bundled examples/ match expected flawed vs clean --strict outcomes", () => {
  const flawedMd = runGuard(["check", "--strict", path.join(ROOT, "examples", "thesis-draft-flawed.md")]);
  assert.equal(flawedMd.status, 1);
  assert.equal(flawedMd.json.status, "WARNINGS");
  assert.ok(flawedMd.json.mechanical_findings_count >= 8);

  const cleanMd = runGuard(["check", "--strict", path.join(ROOT, "examples", "thesis-draft-clean.md")]);
  assert.equal(cleanMd.status, 0);
  assert.equal(cleanMd.json.status, "PASS-WITH-PLACEHOLDERS");
  assert.equal(cleanMd.json.mechanical_findings_count, 0);

  const flawedTex = runGuard(["check", "--strict", path.join(ROOT, "examples", "paper-overleaf-flawed.tex")]);
  assert.equal(flawedTex.status, 1);
  assert.equal(flawedTex.json.status, "WARNINGS");
  assert.ok(flawedTex.json.mechanical_findings_count >= 11);

  const cleanTex = runGuard(["check", "--strict", path.join(ROOT, "examples", "paper-overleaf-clean.tex")]);
  assert.equal(cleanTex.status, 0);
  assert.equal(cleanTex.json.status, "PASS-WITH-PLACEHOLDERS");
  assert.equal(cleanTex.json.mechanical_findings_count, 0);
});

test("P1-1: rejects unsupported single files (.pdf/.xlsx), rejects corrupt .docx, and reports NO_FILES (never PASS) for directories without manuscripts", () => {
  withTempDir((dir) => {
    const corruptDocx = path.join(dir, "corrupt.docx");
    fs.writeFileSync(corruptDocx, Buffer.from("PK\x03\x04fake-docx"));
    const rDocx = runGuard(["check", corruptDocx]);
    assert.equal(rDocx.status, 1);
    assert.match(rDocx.stderr, /Invalid \.docx archive/i);

    const noFilesDir = path.join(dir, "unsupported-only");
    fs.mkdirSync(noFilesDir);
    const pdfPath = path.join(noFilesDir, "paper.pdf");
    const xlsxPath = path.join(noFilesDir, "data.xlsx");
    fs.writeFileSync(pdfPath, "%PDF-1.7");
    fs.writeFileSync(xlsxPath, "fake-xlsx");
    const rPdf = runGuard(["check", pdfPath]);
    assert.equal(rPdf.status, 1);
    assert.match(rPdf.stderr, /Unsupported file extension "\.pdf"/);
    const rXlsx = runGuard(["check", xlsxPath]);
    assert.equal(rXlsx.status, 1);
    assert.match(rXlsx.stderr, /Unsupported file extension "\.xlsx"/);

    // Directory with only unsupported files must never report PASS
    const rDir = runGuard(["check", noFilesDir]);
    assert.equal(rDir.status, 0);
    assert.equal(rDir.json.status, "NO_FILES");
    assert.equal(rDir.json.files_scanned, 0);

    const rDirStrict = runGuard(["check", "--strict", noFilesDir]);
    assert.equal(rDirStrict.status, 1);
    assert.equal(rDirStrict.json.status, "NO_FILES");
  });
});

test("P1-2: Markdown abstract counter captures hard-wrapped multiline, multi-paragraph, and EOF abstracts completely", () => {
  withTempDir((dir) => {
    const wrappedFp = path.join(dir, "wrapped.md");
    const line1 = Array(55).fill("metode").join(" ");
    const line2 = Array(55).fill("evaluasi").join(" ");
    const line3 = Array(50).fill("akurasi").join(" ");
    fs.writeFileSync(
      wrappedFp,
      `# Abstrak\n\n${line1}\n${line2}\n${line3}\n\nKata Kunci: a, b, c\n`,
      "utf8"
    );
    const rWrapped = runGuard(["check", wrappedFp]);
    assert.equal(rWrapped.json.abstracts.length, 1);
    assert.equal(rWrapped.json.abstracts[0].words, 160);
    assert.equal(rWrapped.json.abstracts[0].in_range_150_250, true);
    assert.equal(rWrapped.json.mechanical_findings_count, 0);

    const multiParaFp = path.join(dir, "multipara.md");
    const p1 = Array(80).fill("background").join(" ");
    const p2 = Array(85).fill("results").join(" ");
    fs.writeFileSync(multiParaFp, `# Abstract\n\n${p1}\n\n${p2}\n`, "utf8");
    const rMulti = runGuard(["check", multiParaFp]);
    assert.equal(rMulti.json.abstracts.length, 1);
    assert.equal(rMulti.json.abstracts[0].words, 165);
    assert.equal(rMulti.json.abstracts[0].in_range_150_250, true);
    assert.equal(rMulti.json.mechanical_findings_count, 0);
  });
});

test("P1-3: exempts technical terms, scholarly symbols, quotes, references, and lstlisting/minted labels while keeping real detections", () => {
  withTempDir((dir) => {
    const mdFp = path.join(dir, "fp-guards.md");
    const md = [
      "Pembakaran sempurna, metamorfosis sempurna, pasar persaingan sempurna, dan multikolinearitas sempurna dianalisis.",
      "Pipa seamless dan seamless pipe digunakan pada instalasi bertekanan tinggi.",
      "Simbol genetika ♀ dan ♂ serta tanda kotak ☐, ☑, ✓, dan ✗ digunakan pada tabel observasi.",
      'Kutipan langsung "Evaluasi Model — Studi Kasus" [CITE-01: sumber] tetap utuh.',
      "> Kutipan blok — dengan tanda pisah — serta kata sempurna dari informan tetap dipertahankan.",
      "",
      "## Daftar Pustaka",
      "Smith, J. (2024). Deep Learning — A Revolutionary Seamless Survey.",
      "",
      "## Lampiran",
      "Proses pembakaran sempurna ini tetap dianggap revolusioner oleh draf ini.",
      "Paragraf lampiran ini memakai emoji 🚀 dan ⚠️.",
    ].join("\n");
    fs.writeFileSync(mdFp, md, "utf8");
    const rMd = runGuard(["check", mdFp]);
    assert.equal(rMd.json.open_placeholders_count, 1, "Placeholder inside quote must still be tracked");
    const aca24 = rMd.json.mechanical_findings.filter((f) => f.rule === "ACA-24");
    const aca26 = rMd.json.mechanical_findings.filter((f) => f.rule === "ACA-26");
    const aca27 = rMd.json.mechanical_findings.filter((f) => f.rule === "ACA-27");
    assert.equal(aca24.length, 1, "Only real hype after Lampiran should trigger ACA-24");
    assert.equal(aca24[0].line, 11);
    assert.equal(aca26.length, 0, "Dashes in quotes, blockquotes, and Daftar Pustaka must not trigger ACA-26");
    assert.equal(aca27.length, 1, "Only real decorative emojis should trigger ACA-27, not ♀ ♂ ☐ ✓");
    assert.equal(aca27[0].line, 12);

    const texFp = path.join(dir, "listings.tex");
    const tex = [
      "\\begin{lstlisting}[caption={Algo}, label=lst:single]",
      "x = 1",
      "\\end{lstlisting}",
      "\\begin{lstlisting}[",
      "  caption={Multi},",
      "  label={lst:multi}",
      "]",
      "y = 2",
      "\\end{lstlisting}",
      "\\begin{minted}[label=lst:py]{python}",
      "print(1)",
      "\\end{minted}",
      "\\lstinputlisting[label=lst:ext]{src/main.py}",
      "% \\begin{lstlisting}[label=lst:commented]",
      "\\begin{quote}",
      "Quoted text---with dash---and revolutionary claim.",
      "\\end{quote}",
      "See ``Quoted Title --- Survey'' and Listing~\\ref{lst:single}, \\ref{lst:multi}, \\ref{lst:py}, \\ref{lst:ext}, \\ref{lst:commented}.",
    ].join("\n");
    fs.writeFileSync(texFp, tex, "utf8");
    const rTex = runGuard(["check", texFp]);
    const orphans = rTex.json.mechanical_findings.filter((f) => f.rule === "ACA-32" && f.message.includes("Orphan"));
    assert.equal(orphans.length, 1, "Only commented lstlisting label should remain orphan");
    assert.ok(orphans[0].message.includes("lst:commented"));
    assert.equal(
      rTex.json.mechanical_findings.filter((f) => f.rule === "ACA-26" || f.rule === "ACA-24").length,
      0,
      "LaTeX quote env and ``...'' quotes should be exempt from ACA-26/ACA-24"
    );
  });
});

test("P1-5: directory scan ignores installed skill folders across all 9 agent targets including .github/skills", () => {
  withTempDir((dir) => {
    const skillDirs = [
      ".agents/skills/sinura",
      ".claude/skills/sinura",
      ".cursor/skills/sinura",
      ".gemini/skills/sinura",
      ".devin/skills/sinura",
      ".kiro/skills/sinura",
      ".qoder/skills/sinura",
      ".windsurf/skills/sinura",
      ".github/skills/sinura",
    ];
    for (const rel of skillDirs) {
      const full = path.join(dir, rel);
      fs.mkdirSync(full, { recursive: true });
      fs.writeFileSync(
        path.join(full, "SKILL.md"),
        "# sinura\nDi era perkembangan teknologi — metode sempurna 🚀\n",
        "utf8"
      );
    }
    fs.writeFileSync(path.join(dir, "bab1.md"), "## Bab I\n\nSistem evaluasi berbasis bukti.\n", "utf8");

    const res = runGuard(["check", "--strict", dir]);
    assert.equal(res.status, 0);
    assert.equal(res.json.status, "PASS");
    assert.equal(res.json.files_scanned, 1);
    assert.equal(res.json.mechanical_findings_count, 0);
  });
});

test("Fase 5: configurable --abstract-min and --abstract-max bounds (ACA-11/ACA-33) preserve JSON compatibility and validate args", () => {
  withTempDir((dir) => {
    const abs120 = path.join(dir, "abs120.md");
    fs.writeFileSync(abs120, `# Abstract\n\n${Array(120).fill("study").join(" ")}\n\nKeywords: a, b, c\n`, "utf8");

    const rDefault = runGuard(["check", abs120]);
    assert.equal(rDefault.json.abstracts[0].in_range, false);
    assert.equal(rDefault.json.abstracts[0].in_range_150_250, false);
    assert.equal(rDefault.json.mechanical_findings.filter((f) => f.rule === "ACA-33").length, 1);

    const rCustom = runGuard(["check", abs120, "--abstract-min", "100", "--abstract-max", "150", "--strict"]);
    assert.equal(rCustom.status, 0);
    assert.equal(rCustom.json.status, "PASS");
    assert.equal(rCustom.json.abstracts[0].in_range, true);
    assert.deepEqual(rCustom.json.abstracts[0].expected_range, { min: 100, max: 150 });

    const abs220 = path.join(dir, "abs220.md");
    fs.writeFileSync(abs220, `# Abstract\n\n${Array(220).fill("study").join(" ")}\n\nKeywords: a, b, c\n`, "utf8");
    const rMax200 = runGuard(["check", abs220, "--abstract-max=200", "--strict"]);
    assert.equal(rMax200.status, 1);
    assert.equal(rMax200.json.abstracts[0].in_range, false);
    assert.equal(rMax200.json.abstracts[0].in_range_150_250, true);

    assert.equal(runGuard(["check", abs120, "--abstract-min", "abc"]).status, 1);
    assert.equal(runGuard(["check", abs120, "--abstract-min", "300", "--abstract-max", "100"]).status, 1);
    assert.equal(runGuard(["check", abs120, "--unknown-flag"]).status, 1);
    assert.equal(runGuard(["check", abs120, "--lang", "fr"]).status, 1);
    assert.equal(runGuard(["check", abs120, "--venue", "blog"]).status, 1);
  });
});

test("Fase 5: hardened BibTeX parity (ACA-33) supports natbib/biblatex commands, ignores @string/@comment, and protects multi-file chapters", () => {
  withTempDir((dir) => {
    const bib = [
      "@string{ieee = {IEEE}}",
      "@preamble{\"\\newcommand{\\noop}[1]{}\"}",
      "@comment{@article{commented2020, author = {Ghost}}}",
      "@article{alpha2024,",
      "  author = {Alpha, A.},",
      "  note = {Contact: alpha@university.edu}",
      "}",
      "@inproceedings(beta2025,",
      "  author = {Beta, B.}",
      ")",
      "@book{gamma2024,",
      "  author = {Gamma, G.}",
      "}",
      "@misc{delta2024,",
      "  author = {Delta, D.}",
      "}",
      "@article{unused2024,",
      "  author = {Unused, U.}",
      "}",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "refs.bib"), bib, "utf8");
    fs.writeFileSync(path.join(dir, "archive.bib"), "@article{archived2020, author = {Old}}\n", "utf8");

    const tex = [
      "\\documentclass{IEEEtran}",
      "\\begin{document}",
      "See \\cite{NEEDED_01, alpha2024}, \\citep[see][p. 12]{alpha2024, beta2025}, \\citet*{gamma2024}, \\autocite[45]{delta2024}, and \\cite{ghost2025}.",
      "\\bibliography{refs}",
      "\\end{document}",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "paper.tex"), tex, "utf8");

    const rDir = runGuard(["check", dir]);
    const aca33 = rDir.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(aca33.length, 2, "Should flag only missing ghost2025 and unused unused2024 (ignoring archive.bib, @string, @comment, NEEDED_01)");
    assert.ok(aca33.some((f) => f.message.includes("ghost2025")));
    assert.ok(aca33.some((f) => f.message.includes("unused2024")));

    // Multi-file chapter check must not false-flag unused entries from other chapters unless --check-unused-bib is passed
    const chDir = path.join(dir, "thesis");
    fs.mkdirSync(chDir);
    fs.writeFileSync(path.join(chDir, "references.bib"), "@article{k1, author={A}}\n@article{k2, author={B}}\n", "utf8");
    fs.writeFileSync(path.join(chDir, "bab1.tex"), "Rujukan awal \\parencites[10]{k1} dan \\cite{NEEDED_02}.\n", "utf8");
    fs.writeFileSync(path.join(chDir, "bab2.tex"), "Rujukan lanjut \\textcite{k2}.\n", "utf8");

    const rSingleChapter = runGuard(["check", "--strict", path.join(chDir, "bab1.tex")]);
    assert.equal(rSingleChapter.status, 0);
    assert.equal(rSingleChapter.json.mechanical_findings_count, 0, "Single chapter scan should not flag k2 from bab2 as unused");

    const rSingleForceUnused = runGuard(["check", path.join(chDir, "bab1.tex"), "--check-unused-bib"]);
    assert.equal(rSingleForceUnused.json.mechanical_findings.filter((f) => f.message.includes("k2")).length, 1);

    // \nocite{*} suppresses unused entry warnings
    const nociteDir = path.join(dir, "nocite");
    fs.mkdirSync(nociteDir);
    fs.writeFileSync(path.join(nociteDir, "refs.bib"), "@article{u1, author={A}}\n", "utf8");
    fs.writeFileSync(path.join(nociteDir, "main.tex"), "\\documentclass{article}\n\\begin{document}\n\\nocite{*}\n\\end{document}\n", "utf8");
    const rNocite = runGuard(["check", "--strict", nociteDir]);
    assert.equal(rNocite.status, 0);
    assert.equal(rNocite.json.mechanical_findings_count, 0);
  });
});

test("Fase 5: opt-in Indonesian thesis voice check (ACA-25) flags body pronouns while exempting quotes, tables, English journals, and 'para penulis'", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "skripsi.md");
    const md = [
      "## Bab I",
      "Pada bab ini saya merancang arsitektur antrean prioritas.",
      "Metode kami diuji pada dua skenario simulasi.",
      'Informan P1 menyatakan, "Saya menunggu verifikasi hingga dua jam."',
      "Informan P2 menambahkan kutipan panjang:",
      '"Kami sering mengalami kendala antrean',
      'sehingga saya harus datang berulang kali."',
      "> Menurut saya prosedur daring jauh lebih transparan.",
      "| X1.1 | Saya merasa layanan mudah dipantau | Likert 1-5 |",
      "Para penulis terdahulu dan penulis sebelumnya (Rahmawati, 2024) menemukan pola serupa.",
      "Bagian kontribusi penulis dan biografi penulis disusun terpisah.",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");

    // Default off
    assert.equal(runGuard(["check", fp]).json.mechanical_findings.filter((f) => f.rule === "ACA-25").length, 0);

    // Enabled with --lang id --venue thesis
    const rVoice = runGuard(["check", fp, "--lang", "id", "--venue", "thesis"]);
    const aca25 = rVoice.json.mechanical_findings.filter((f) => f.rule === "ACA-25");
    assert.equal(aca25.length, 2);
    assert.deepEqual(
      aca25.map((f) => f.line),
      [2, 3]
    );

    // English journal voice stays clean
    const enFp = path.join(dir, "journal.md");
    fs.writeFileSync(enFp, "We propose a sparse-attention classifier for clinical triage.\n", "utf8");
    const rEn = runGuard(["check", enFp, "--lang", "en", "--venue", "journal", "--strict"]);
    assert.equal(rEn.status, 0);
    assert.equal(rEn.json.mechanical_findings_count, 0);
  });
});

test("Fase 5: opt-in --prose-lint flags repeated consecutive discourse openers (ACA-34) without flagging distinct openers or headings/tables", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "transitions.md");
    const md = [
      "## Bab I",
      "",
      "Oleh karena itu, antrean prioritas diterapkan pada layanan fakultas.",
      "",
      "Oleh karena itu, evaluasi dilakukan selama dua pekan.",
      "",
      "Sebaliknya, sistem manual tidak memisahkan urgensi dokumen.",
      "",
      "Tabel 4.1 merangkum waktu tunggu rata-rata.",
      "",
      "Tabel 4.2 merangkum skor kepuasan pengguna.",
      "",
      "Furthermore, the encoder preserves long-range context.",
      "",
      "## Bab II",
      "",
      "Furthermore, prior benchmarks show higher recall.",
      "",
      "Furthermore, sparse attention lowers memory cost.",
    ].join("\n");
    fs.writeFileSync(fp, md, "utf8");

    // Off by default
    assert.equal(runGuard(["check", fp]).json.mechanical_findings.filter((f) => f.rule === "ACA-34").length, 0);

    // Enabled via --prose-lint
    const rLint = runGuard(["check", fp, "--prose-lint"]);
    const aca34 = rLint.json.mechanical_findings.filter((f) => f.rule === "ACA-34");
    assert.equal(aca34.length, 2);
    assert.deepEqual(
      aca34.map((f) => f.line),
      [5, 19]
    );
  });
});

test("Fase 7: --final and --fail-on-placeholders enforce zero open placeholders (and --final implies --strict)", () => {
  withTempDir((dir) => {
    const phFp = path.join(dir, "draft.md");
    fs.writeFileSync(phFp, "Nilai akurasi aktual sebesar [DATA-01: akurasi uji].\n", "utf8");

    assert.equal(runGuard(["check", "--strict", phFp]).status, 0);
    assert.equal(runGuard(["check", "--final", phFp]).status, 1);
    assert.equal(runGuard(["check", "--fail-on-placeholders", phFp]).status, 1);

    const cleanFp = path.join(dir, "final.md");
    fs.writeFileSync(cleanFp, "Nilai akurasi aktual sebesar 91,4% pada data uji terverifikasi.\n", "utf8");
    assert.equal(runGuard(["check", "--final", cleanFp]).status, 0);

    const warnOnlyFp = path.join(dir, "warn-only.md");
    fs.writeFileSync(warnOnlyFp, "Di era perkembangan teknologi saat ini.\n", "utf8");
    assert.equal(runGuard(["check", "--final", warnOnlyFp]).status, 1, "--final must also fail on warnings");
    assert.equal(runGuard(["check", "--fail-on-placeholders", warnOnlyFp]).status, 0);
  });
});

test("Fase 7: duplicate \\label{} detection works across files and lstlisting labels while ignoring commented labels", () => {
  withTempDir((dir) => {
    fs.writeFileSync(
      path.join(dir, "bab1.tex"),
      "\\section{Satu}\\label{tab:hasil}\n% \\label{tab:hasil}\n\\begin{lstlisting}[label=lst:core]\nx=1\n\\end{lstlisting}\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "bab2.tex"),
      "\\section{Dua}\\label{tab:hasil}\n\\section{Tiga}\\label{lst:core}\n\\section{Empat}\\label{sec:unique}\n",
      "utf8"
    );

    const res = runGuard(["check", dir]);
    const dups = res.json.mechanical_findings.filter((f) => f.rule === "ACA-32" && f.message.includes("Duplicate"));
    assert.equal(dups.length, 2);
    assert.ok(dups.some((f) => f.message.includes("tab:hasil") && f.message.includes("bab1.tex:1")));
    assert.ok(dups.some((f) => f.message.includes("lst:core") && f.message.includes("bab1.tex:3")));
  });
});

test("Fase 7: multi-line tabularx column spec and Overleaf \\\\[PLACEHOLDER] compile hazard checks (ACA-32)", () => {
  withTempDir((dir) => {
    const badFp = path.join(dir, "bad-table.tex");
    const badTex = [
      "\\begin{tabularx}{\\textwidth}",
      "  {|l|X|}",
      "\\toprule",
      "Method & Score \\\\",
      "[DATA-01] & 10 \\\\",
      "\\bottomrule",
      "\\end{tabularx}",
    ].join("\n");
    fs.writeFileSync(badFp, badTex, "utf8");
    const rBad = runGuard(["check", badFp]);
    assert.equal(rBad.json.mechanical_findings.filter((f) => f.message.includes("Vertical grid")).length, 1);
    assert.equal(rBad.json.mechanical_findings.filter((f) => f.message.includes("Unbraced placeholder")).length, 1);

    const goodFp = path.join(dir, "good-table.tex");
    const goodTex = [
      "\\begin{tabularx}{\\textwidth}",
      "  {>{\\raggedright\\arraybackslash}Xc}",
      "\\toprule",
      "Method & Score \\\\",
      "\\midrule",
      "[DATA-01] & 10 \\\\",
      "{[DATA-02]} & $x_1 + y_2$ \\\\",
      "\\bottomrule",
      "\\end{tabularx}",
    ].join("\n");
    fs.writeFileSync(goodFp, goodTex, "utf8");
    const rGood = runGuard(["check", "--strict", goodFp]);
    assert.equal(rGood.status, 0);
    assert.equal(rGood.json.mechanical_findings_count, 0);
  });
});

test("Fase 7: .bib non-blocking reference quality metrics (5y/10y recency, primary venues, biblatex date, deterministic --ref-year)", () => {
  withTempDir((dir) => {
    const bib = [
      "@article{a2024, author={A}, year={2024}}",
      "@inproceedings{b2023, author={B}, date={2023-09-10}}",
      "@conference{c2022, author={C}, year = 2022}",
      "@book{d2010, author={D}, year={{2010}}}",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "refs.bib"), bib, "utf8");
    fs.writeFileSync(
      path.join(dir, "paper.tex"),
      "\\documentclass{article}\n\\begin{document}\nSee \\cite{a2024,b2023,c2022,d2010}.\n\\bibliography{refs}\n\\end{document}\n",
      "utf8"
    );

    const res = runGuard(["check", dir, "--ref-year", "2026", "--strict"]);
    assert.equal(res.status, 0);
    assert.equal(res.json.status, "PASS");
    assert.ok(res.json.reference_metrics);
    assert.equal(res.json.reference_metrics.total_entries, 4);
    assert.equal(res.json.reference_metrics.dated_entries, 4);
    assert.equal(res.json.reference_metrics.recent_5y_pct, 75);
    assert.equal(res.json.reference_metrics.recent_10y_pct, 75);
    assert.equal(res.json.reference_metrics.primary_venue_pct, 75);

    // No .bib -> reference_metrics cleanly omitted
    const noBibDir = path.join(dir, "nobib");
    fs.mkdirSync(noBibDir);
    fs.writeFileSync(path.join(noBibDir, "note.md"), "Teks bersih.\n", "utf8");
    const rNoBib = runGuard(["check", noBibDir]);
    assert.equal("reference_metrics" in rNoBib.json, false);
  });
});

test("Fase 13: LaTeX table --- cells and header/footer macros exempt from ACA-26 while prose em-dashes still flag", () => {
  withTempDir((dir) => {
    const cleanFp = path.join(dir, "clean-table-head.tex");
    fs.writeFileSync(
      cleanFp,
      [
        "\\documentclass{article}",
        "\\rhead{\\footnotesize\\color{muted}Van Le (\\texttt{vantbhp}) --- December 2026}",
        "\\fancyhead[RO,LE]{Bab I --- Pendahuluan}",
        "\\begin{document}",
        "\\begin{tabular}{lcc}",
        "\\toprule",
        "Model & Speed & Score \\\\",
        "\\midrule",
        "\\texttt{VME-A3B} & \\emph{(vLLM: 184.2 / 735.2 t/s)} & --- \\\\",
        "Baseline & --- & --- \\\\",
        "Merged & \\multicolumn{2}{c}{---} \\\\",
        "\\bottomrule",
        "\\end{tabular}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const rClean = runGuard(["check", "--strict", cleanFp]);
    assert.equal(rClean.status, 0);
    assert.equal(rClean.json.mechanical_findings.filter((f) => f.rule === "ACA-26").length, 0);

    const badFp = path.join(dir, "bad-prose-dash.tex");
    fs.writeFileSync(
      badFp,
      [
        "Model ini---tanpa alasan---gagal.",
        "Model A---baseline--- & 92.1 & --- \\\\",
      ].join("\n"),
      "utf8"
    );
    const rBad = runGuard(["check", badFp]);
    const aca26 = rBad.json.mechanical_findings.filter((f) => f.rule === "ACA-26");
    assert.equal(aca26.length, 2, "Should still flag real prose --- and mixed table-prose ---");
    assert.equal(aca26[0].severity, "warning");
  });
});

test("Fase 13: --lang id EYD V watchlist (ACA-30) and expanded ACA-23 Indonesian cliche variants", () => {
  withTempDir((dir) => {
    const idBad = path.join(dir, "bab1-bad.md");
    fs.writeFileSync(
      idBad,
      [
        "## Bab I Pendahuluan",
        "Seiring berjalannya waktu, tidak bisa dipungkiri dan tak dapat dimungkiri bahwa sistem ini membantu prodi menganalisa data kedalam tabel diantaranya resiko praktek sistim merubah kwalitas metoda hipotesa disetiap unit.",
        "Kutipan langsung \"menganalisa resiko kedalam\" serta kode `analisa_data` harus diabaikan.",
        "",
        "## Daftar Pustaka",
        "Santoso, B. (2020). Analisa Sistem Informasi Kedalam Organisasi.",
      ].join("\n"),
      "utf8"
    );

    const rId = runGuard(["check", idBad, "--lang", "id"]);
    const aca23 = rId.json.mechanical_findings.filter((f) => f.rule === "ACA-23");
    const aca30 = rId.json.mechanical_findings.filter((f) => f.rule === "ACA-30");
    assert.equal(aca23.length, 1, "Should flag expanded ACA-23 Indonesian cliches");
    assert.equal(aca30.length, 11, "Should flag all 11 distinct EYD V non-standard forms on body line while skipping quotes, inline code, and References");
    assert.ok(aca30.some((f) => f.message.includes("menganalisis")));
    assert.ok(aca30.some((f) => f.message.includes("ke dalam")));
    assert.ok(aca30.some((f) => f.message.includes("di antaranya")));
    assert.ok(aca30.every((f) => f.line === 2), "Must not flag quoted line 3 or References line 6");

    // Standard KBBI forms & English mode must produce 0 ACA-30 findings
    const idClean = path.join(dir, "bab1-clean.md");
    fs.writeFileSync(
      idClean,
      "Penelitian ini menganalisis risiko, praktik, sistem, mengubah kualitas, metode, hipotesis di setiap tahap ke dalam tabel di antaranya kedalaman data.\n",
      "utf8"
    );
    const rCleanId = runGuard(["check", "--strict", idClean, "--lang", "id"]);
    assert.equal(rCleanId.status, 0);
    assert.equal(rCleanId.json.mechanical_findings_count, 0);

    const rEn = runGuard(["check", idBad, "--lang", "en"]);
    assert.equal(rEn.json.mechanical_findings.filter((f) => f.rule === "ACA-30").length, 0, "EYD V watchlist must not trigger under --lang en");
  });
});

test("Fase 13: reference_metrics scopes to cited .bib entries when scanning .tex with large master .bib", () => {
  withTempDir((dir) => {
    const bib = [
      "@article{cited2025, author={A}, year={2025}}",
      "@inproceedings{cited2024, author={B}, year={2024}}",
      "@book{uncited1998, author={C}, year={1998}}",
      "@misc{uncited2001, author={D}, year={2001}}",
      "@book{uncited2005, author={E}, year={2005}}",
      "@techreport{uncited2010, author={F}, year={2010}}",
    ].join("\n");
    fs.writeFileSync(path.join(dir, "master.bib"), bib, "utf8");
    const texFp = path.join(dir, "paper.tex");
    fs.writeFileSync(
      texFp,
      "\\documentclass{article}\n\\begin{document}\nEvidence \\cite{cited2025, cited2024}.\n\\bibliography{master}\n\\end{document}\n",
      "utf8"
    );
    // Add sibling .tex so single-file scan doesn't flag unused entries in master.bib
    fs.writeFileSync(path.join(dir, "appendix.tex"), "\\section{Appendix}\n", "utf8");

    const res = runGuard(["check", texFp, "--ref-year", "2026", "--strict"]);
    assert.equal(res.status, 0);
    assert.equal(res.json.reference_metrics.metrics_scope, "cited_entries");
    assert.equal(res.json.reference_metrics.total_entries, 2);
    assert.equal(res.json.reference_metrics.cited_entries, 2);
    assert.equal(res.json.reference_metrics.total_bib_entries, 6);
    assert.equal(res.json.reference_metrics.recent_5y_pct, 100);
    assert.equal(res.json.reference_metrics.primary_venue_pct, 100);

    // \nocite{*} falls back to all_bib_entries
    const nociteFp = path.join(dir, "nocite.tex");
    fs.writeFileSync(
      nociteFp,
      "\\documentclass{article}\n\\begin{document}\n\\nocite{*}\n\\bibliography{master}\n\\end{document}\n",
      "utf8"
    );
    const rNocite = runGuard(["check", nociteFp, "--ref-year", "2026"]);
    assert.equal(rNocite.json.reference_metrics.metrics_scope, "all_bib_entries");
    assert.equal(rNocite.json.reference_metrics.total_entries, 6);
  });
});

test("Fase 13: LaTeX extracts \\begin{abstrak}, \\abstract{...}, and \\AtlasAbstract{...} while ignoring macro definitions", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "custom-abs.tex");
    const words160 = Array(160).fill("evaluasi").join(" ");
    fs.writeFileSync(
      fp,
      [
        "\\documentclass{article}",
        "\\newcommand{\\AtlasAbstract}[1]{#1}",
        "\\renewcommand{\\abstractname}{Ringkasan}",
        `\\begin{abstrak}${words160}\\end{abstrak}`,
        `\\AtlasAbstract{\\textbf{Studi} ${Array(159).fill("empiris").join(" ")}}`,
        "\\abstract{Too short macro abstract.}",
        "\\begin{document}",
        "Isi dokumen.",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const res = runGuard(["check", fp]);
    assert.equal(res.json.abstracts.length, 3, "Should extract \\begin{abstrak}, \\AtlasAbstract, and \\abstract without matching \\newcommand or \\abstractname");
    assert.equal(res.json.abstracts[0].words, 160);
    assert.equal(res.json.abstracts[0].in_range, true);
    assert.equal(res.json.abstracts[1].words, 160);
    assert.equal(res.json.abstracts[1].in_range, true);
    assert.equal(res.json.abstracts[2].words, 4);
    assert.equal(res.json.abstracts[2].in_range, false);
  });
});

test("Fase 13: severity levels (error vs warning) and --ignore-rule (blocks Tier 1 ACA-01..ACA-10)", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "severity.tex");
    fs.writeFileSync(
      fp,
      [
        "\\documentclass{IEEEtran}",
        "\\begin{document}",
        "\\begin{tabular}{|l|c|}",
        "\\hline",
        "Model & Score \\\\",
        "\\end{tabular}",
        "See Figure~\\ref{fig:missing} and [CITE-01] --- note.",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );

    const rAll = runGuard(["check", fp, "--strict"]);
    assert.equal(rAll.status, 1);
    assert.equal(rAll.json.errors_count, 1, "Orphan \\ref should be classified as error");
    assert.ok(rAll.json.warnings_count >= 3, "Table rules and em-dash should be classified as warnings");
    const orphan = rAll.json.mechanical_findings.find((f) => f.message.includes("Orphan"));
    const hline = rAll.json.mechanical_findings.find((f) => f.message.includes("booktabs"));
    assert.equal(orphan.severity, "error");
    assert.equal(hline.severity, "warning");

    // Suppressing ACA-26 and ACA-32 via --ignore-rule allows strict pass for house-style template overrides
    const rIgnored = runGuard(["check", fp, "--strict", "--ignore-rule", "ACA-26,ACA-32"]);
    assert.equal(rIgnored.status, 0);
    assert.equal(rIgnored.json.status, "PASS-WITH-PLACEHOLDERS");
    assert.equal(rIgnored.json.mechanical_findings_count, 0);
    assert.deepEqual(rIgnored.json.ignored_rules, ["ACA-26", "ACA-32"]);
    assert.ok(rIgnored.json.ignored_findings_count >= 4);

    // Tier 1 ACA-01..ACA-10 must be strictly rejected
    const rTier1 = runGuard(["check", fp, "--ignore-rule", "ACA-01"]);
    assert.equal(rTier1.status, 1);
    assert.match(rTier1.stderr, /Tier 1 integrity rule ACA-01/);

    const rInvalid = runGuard(["check", fp, "--ignore-rule", "NOPE"]);
    assert.equal(rInvalid.status, 1);
    assert.match(rInvalid.stderr, /Invalid rule ID/);
  });
});

test("Fase 14: non-standard placeholders (ACA-36) flag unresolved drafts while exempting standard tokens, links, quotes, code, LaTeX args, and References", () => {
  withTempDir((dir) => {
    for (const bad of ["TBD", "TODO isi", "[XX]%", "(citation needed)", "[DATA: akurasi]", "[data-01]", "[CITE 02]", "[DATA]"]) {
      const fp = path.join(dir, "bad.md");
      fs.writeFileSync(fp, `Hasil ${bad}.\n`, "utf8");
      const res = runGuard(["check", fp]);
      const aca36 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-36");
      assert.ok(aca36.length >= 1, `Expected ACA-36 for "${bad}"`);
      assert.equal(aca36[0].severity, "error");
    }

    const cleanMd = path.join(dir, "clean.md");
    fs.writeFileSync(
      cleanMd,
      [
        "Nilai [DATA-01: akurasi]. Lihat [data](https://x.id) dan [hasil][data].",
        "Aplikasi todo list dengan kutipan \"TBD\" dan kode `TODO`.",
        "",
        "## Daftar Pustaka",
        "Smith, J. (2023). TODO-Driven Maintenance for Legacy Systems.",
      ].join("\n"),
      "utf8"
    );
    const rCleanMd = runGuard(["check", cleanMd]);
    assert.equal(rCleanMd.json.mechanical_findings.filter((f) => f.rule === "ACA-36").length, 0);

    const cleanTex = path.join(dir, "clean.tex");
    fs.writeFileSync(
      cleanTex,
      "\\documentclass{article}\n\\begin{document}\nGunakan \\texttt{TODO} dan \\mycmd[data]{x}.\n\\end{document}\n",
      "utf8"
    );
    const rCleanTex = runGuard(["check", cleanTex]);
    assert.equal(rCleanTex.json.mechanical_findings.filter((f) => f.rule === "ACA-36").length, 0);
  });
});

test("Fase 14: citations without .bib flag ACA-33, Pandoc [@key]/[@NEEDED_01] checked, and single-chapter parent .bib resolves cleanly", () => {
  withTempDir((dir) => {
    // 1. Standalone .tex and .md without any .bib -> ACA-33 error
    const noBibDir = path.join(dir, "nobib");
    fs.mkdirSync(noBibDir);
    const texNoBib = path.join(noBibDir, "a.tex");
    const mdNoBib = path.join(noBibDir, "a.md");
    fs.writeFileSync(texNoBib, "Teks \\cite{takada}.\n", "utf8");
    fs.writeFileSync(mdNoBib, "Teks [@hantu2020] dan [@NEEDED_01].\n", "utf8");

    const rTexNoBib = runGuard(["check", texNoBib]);
    assert.ok(rTexNoBib.json.mechanical_findings.some((f) => f.rule === "ACA-33" && f.severity === "error" && f.message.includes("takada")));

    const rMdNoBib = runGuard(["check", mdNoBib]);
    assert.ok(rMdNoBib.json.mechanical_findings.some((f) => f.rule === "ACA-33" && f.severity === "error" && f.message.includes("hantu2020")));
    assert.ok(rMdNoBib.json.open_placeholders.some((p) => p.token === "[@NEEDED_01]"));

    // 2. Pandoc keys matching sibling .bib pass; crossrefs, emails, MD links, images, and quotes exempt
    const pandocDir = path.join(dir, "pandoc");
    fs.mkdirSync(pandocDir);
    fs.writeFileSync(path.join(pandocDir, "refs.bib"), "@article{ada2024, title={T}, author={A}, year={2024}}\n", "utf8");
    const pandocMd = path.join(pandocDir, "paper.md");
    fs.writeFileSync(
      pandocMd,
      "Teks [@ada2024, p. 3]. Lihat [@fig-alur], kontak [a@b.id], paket [@sinura/cli](https://npmjs.com), dan ![@diagram](img.png).\n> Kutipan [@quoted2020].\n",
      "utf8"
    );
    const rPandoc = runGuard(["check", "--strict", pandocMd]);
    assert.equal(rPandoc.status, 0);
    assert.equal(rPandoc.json.mechanical_findings_count, 0);
    assert.equal(rPandoc.json.reference_metrics.metrics_scope, "cited_entries");
    assert.equal(rPandoc.json.reference_metrics.cited_entries, 1);

    // 3. Single chapter in subfolder resolves parent project ../references.bib
    const thesisDir = path.join(dir, "thesis");
    const chDir = path.join(thesisDir, "chapters");
    fs.mkdirSync(chDir, { recursive: true });
    fs.writeFileSync(path.join(thesisDir, "main.tex"), "\\documentclass{report}\n\\begin{document}\\end{document}\n", "utf8");
    fs.writeFileSync(path.join(thesisDir, "references.bib"), "@article{k1, title={T}, author={A}, year={2024}}\n", "utf8");
    const ch1 = path.join(chDir, "bab1.tex");
    fs.writeFileSync(ch1, "Rujukan bab satu \\cite{k1}.\n", "utf8");
    const rCh1 = runGuard(["check", "--strict", ch1]);
    assert.equal(rCh1.status, 0, "Single chapter in chapters/ should resolve parent project references.bib");
    assert.equal(rCh1.json.mechanical_findings_count, 0);
  });
});

test("Fase 14: bare ABSTRAK/Abstract headings extracted safely without swallowing ToC or bilingual second abstract, and anchored cosmic openers", () => {
  withTempDir((dir) => {
    const bareFp = path.join(dir, "bare.md");
    fs.writeFileSync(
      bareFp,
      [
        "DAFTAR ISI",
        "ABSTRAK",
        "KATA PENGANTAR",
        "",
        "ABSTRAK",
        "",
        "Singkat sekali.",
        "",
        "ABSTRACT",
        "",
        "Also short.",
        "",
        "BAB I",
        "",
        "Seiring berkembangnya zaman, semua berubah.",
        "Hasil awal dicatat. Di era digital, transaksi meningkat.",
        "Kajian literasi di era digital oleh dkk. di era globalisasi dilakukan.",
      ].join("\n"),
      "utf8"
    );
    const res = runGuard(["check", bareFp]);
    assert.equal(res.json.abstracts.length, 2, "Should extract both bare ABSTRAK and bare ABSTRACT while ignoring ToC line");
    assert.equal(res.json.abstracts[0].words, 2);
    assert.equal(res.json.abstracts[1].words, 2);

    const aca23 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-23");
    assert.equal(aca23.length, 2, "Should flag sentence-start cosmic openers only (not mid-sentence or after dkk.)");
    assert.deepEqual(
      aca23.map((f) => f.line),
      [15, 16]
    );
  });
});

test("Fase 15: --final protects ACA-36 and missing-BibTeX ACA-33 from --ignore-rule without leaking internal JSON fields", () => {
  withTempDir((dir) => {
    const md = path.join(dir, "a.md");
    fs.writeFileSync(md, "Hasil TBD.\n", "utf8");
    assert.equal(runGuard(["check", md, "--ignore-rule", "ACA-36"]).json.status, "PASS");
    const resMd = runGuard(["check", md, "--final", "--ignore-rule", "ACA-36"]);
    assert.equal(resMd.status, 1);
    assert.equal(resMd.json.ignored_findings_count, 0);
    assert.equal("integrity" in resMd.json.mechanical_findings[0], false, "Must not leak internal integrity key in public JSON");

    const tex = path.join(dir, "b.tex");
    fs.writeFileSync(tex, "Teks \\cite{takada}.\n", "utf8");
    const resTex = runGuard(["check", tex, "--final", "--ignore-rule", "ACA-33"]);
    assert.equal(resTex.status, 1);
    assert.equal(resTex.json.ignored_findings_count, 0);
    assert.equal("integrity" in resTex.json.mechanical_findings[0], false, "Must not leak internal integrity key in public JSON");
  });
});

test("Fase 15: prose author-year and numeric citation parity flags missing entries across single and multi-file scans", () => {
  const checkParity = (body, ...flags) =>
    withTempDir((dir) => {
      const fp = path.join(dir, "a.md");
      fs.writeFileSync(fp, body, "utf8");
      return runGuard(["check", fp, ...flags]).json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    });

  const list = "\n\n## Daftar Pustaka\n\nPutra, A. (2020). Judul. Jurnal X.\n";
  const rParen = checkParity(`Efektif (Rahman et al., 2019).${list}`);
  assert.equal(rParen.length, 1);
  assert.equal(rParen[0].severity, "error");

  const rNarr = checkParity(`Menurut Fiktif (2023), benar.${list}`);
  assert.equal(rNarr.length, 1);
  assert.equal(rNarr[0].severity, "warning");

  const rNum = checkParity("Terbukti [7].\n\nDAFTAR PUSTAKA\n\n[1] A. Putra, Judul, 2020.\n");
  assert.equal(rNum.length, 1);
  assert.equal(rNum[0].severity, "error");

  // Multi-file directory scan where reference list lives in a separate file
  withTempDir((dir) => {
    fs.writeFileSync(path.join(dir, "bab1.md"), "Rujukan sah (Putra, 2020) dan fiktif (Ghost, 2022).\n", "utf8");
    fs.writeFileSync(path.join(dir, "daftar-pustaka.md"), "## Daftar Pustaka\n\nPutra, A. (2020). Judul.\n", "utf8");
    const rDir = runGuard(["check", dir]);
    const aca33 = rDir.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(aca33.length, 1);
    assert.ok(aca33[0].message.includes("Ghost (2022)"));
  });

  // Without a reference list, only --final reports unverifiable prose citations
  assert.equal(checkParity("Efektif (Rahman, 2019).\n").length, 0);
  assert.equal(checkParity("Efektif (Rahman, 2019).\n", "--final").length, 1);

  // Heuristic parity findings stay ignorable under --final --ignore-rule ACA-33
  const missingBody = `Efektif (Suryadi, 2023).${list}`;
  assert.equal(checkParity(missingBody, "--final").length, 1);
  assert.equal(checkParity(missingBody, "--final", "--ignore-rule", "ACA-33").length, 0);
});

test("Fase 15: prose parity handles Indonesian/compound names, wrapped refs, numbered ref headings, and exempts ACA-13/Likert/quotes/headings", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "thesis.md");
    const body = [
      "## Bab II Kajian Pustaka (2024)",
      "",
      "Menurut Putra (2020), hasil valid (Lihat juga Putra, 2020; Dikutip dalam Siti Rahmawati, 2021; Van der Meer, 2020; Santoso dkk., 2021) [1], [1-2].",
      "Uji (n = 120, p < 0.05), skala Likert [1, 5], 95% CI [12, 18], rentang [0, 1], array x[3], lihat (Gambar 1) pada (Januari, 2024) di (Bandung, 2023) dengan PRISMA (2020).",
      "> Kutipan langsung oleh Smith (2018) dan \"temuan oleh Jones (2017)\" tidak boleh memicu error.",
      "",
      "| Penelitian | Skor [1-5] |",
      "| :--- | :--- |",
      "| Putra (2020) | 91.0 |",
      "| Penelitian Ini (2026) | 94.2 |",
      "| This Study (2026) | 94.2 |",
      "",
      "## 6. Daftar Pustaka",
      "",
      "[1] Putra, A. (2020). Judul.",
      "[2] Santoso, B., Wijaya, C.,",
      "    Pratama, D.,",
      "    dan Lestari, E.",
      "    Jurnal Sistem Informasi, vol. 10, 2021.",
      "",
      "Rahmawati, S. (2021). Evaluasi Layanan Akademik. Jurnal TI.",
      "Meer, J. van der (2020). Distributed Queuing Models. IEEE Access.",
    ].join("\n");
    fs.writeFileSync(fp, body, "utf8");
    const res = runGuard(["check", fp, "--final"]);
    assert.equal(res.status, 0, `Unexpected findings: ${JSON.stringify(res.json.mechanical_findings)}`);
    assert.equal(res.json.mechanical_findings.filter((f) => f.rule === "ACA-33").length, 0);
  });
});

test("Fase 16: catches single [9] after 'nilai', table [9], APA-list [9], comma-less (Hantu et al. 2019), and narrative without period", () => {
  withTempDir((dir) => {
    // 1. Numbered reference list: 'pada nilai [9].', 'berdasarkan nilai [8, 9].', table '[9]' must all fail while intervals stay exempt
    const numFp = path.join(dir, "num.md");
    fs.writeFileSync(
      numFp,
      [
        "Hasil diukur pada nilai [9] dan berdasarkan nilai [8, 9] dengan skala Likert [1, 5], 95% CI [12, 18], usia [18-65], serta nilai [0, 1].",
        "| Metode | Skor [1-5] |",
        "| :--- | :--- |",
        "| Metode A [9] | 4.2 |",
        "",
        "## Daftar Pustaka",
        "",
        "[1] Putra, A. (2020). Judul.",
      ].join("\n"),
      "utf8"
    );
    const rNum = runGuard(["check", numFp]);
    const numFindings = rNum.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(numFindings.length, 4, `Expected [9], [8], [9], table [9]; got: ${JSON.stringify(numFindings)}`);
    assert.ok(numFindings.some((f) => f.line === 1 && f.message.includes("[9]")));
    assert.ok(numFindings.some((f) => f.line === 1 && f.message.includes("[8]")));
    assert.ok(numFindings.some((f) => f.line === 4 && f.message.includes("[9]")));

    // 2. APA reference list (unnumbered): ghost numeric [9] must NOT silently leak
    const apaFp = path.join(dir, "apa.md");
    fs.writeFileSync(
      apaFp,
      [
        "Hasil pada nilai [9] mengacu pada (Hantu et al. 2019), (Hantu dkk. 2020), (Fiktif 2021), (Ghost & Phantom 2022), (Putra, 2020, 2024), (Muller, 2024), dan menurut Bayangan et al (2023).",
        "Frasa non-sitasi (Analisis Data Primer 2024) dan (Kurikulum Merdeka 2022) harus diabaikan.",
        "",
        "## **Daftar Pustaka**",
        "",
        "### Sumber Jurnal",
        "",
        "Putra, A. (2020). Judul Satu.",
        "Müller, H. (2024). Accent Matching Test.",
      ].join("\n"),
      "utf8"
    );
    const rApa = runGuard(["check", apaFp]);
    const apaFindings = rApa.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    const msgs = apaFindings.map((f) => f.message);
    assert.ok(msgs.some((m) => m.includes("[9]")), "Numeric [9] must not leak under APA reference list");
    assert.ok(msgs.some((m) => m.includes("Hantu (2019)")), "Comma-less (Hantu et al. 2019) must be caught");
    assert.ok(msgs.some((m) => m.includes("Hantu (2020)")), "Comma-less (Hantu dkk. 2020) must be caught");
    assert.ok(msgs.some((m) => m.includes("Fiktif (2021)")), "Comma-less (Fiktif 2021) must be caught");
    assert.ok(msgs.some((m) => m.includes("Ghost (2022)")), "Comma-less (Ghost & Phantom 2022) must be caught");
    assert.ok(msgs.some((m) => m.includes("Putra (2024)")), "Second missing year in (Putra, 2020, 2024) must be caught");
    assert.ok(msgs.some((m) => m.includes("Bayangan (2023)")), "Narrative 'et al (2023)' without period must be caught");
    assert.ok(!msgs.some((m) => m.includes("Putra (2020)")), "Valid Putra (2020) under ### Sumber Jurnal must match");
    assert.ok(!msgs.some((m) => m.includes("Muller (2024)")), "ASCII Muller (2024) must match Müller, H. (2024)");
    assert.ok(!msgs.some((m) => m.includes("Primer") || m.includes("Merdeka")), "Multi-word non-citation titles must stay exempt");
  });
});

test("Fase 16: extracts bare Pandoc @hantu and @NEEDED_01 while exempting emails, scoped pkgs, crossrefs, decorators, CSS, and social handles", () => {
  withTempDir((dir) => {
    const bib = "@article{valid2024, title={T}, author={A}, year={2024}}\n";
    fs.writeFileSync(path.join(dir, "refs.bib"), bib, "utf8");
    const fp = path.join(dir, "pandoc-bare.md");
    fs.writeFileSync(
      fp,
      [
        "Menurut @valid2024 dan [-@valid2024], hasil konsisten dengan @hantu serta @NEEDED_01.",
        "Kontak user@univ.ac.id, paket @sinura/cli, link [@sinura/cli](https://npmjs.com), domain @univ.ac.id.",
        "Cross-ref @fig-alur dan @tbl:1 serta kode `@ghost` dan math `$x @ y$` aman.",
        "Teknis @media, @keyframes, @override, @Component(app), @param, @article, gambar @2x, latensi @100ms aman.",
        "Ikuti akun Twitter @hantu_real atau Instagram @penulis_resmi untuk pembaruan.",
      ].join("\n"),
      "utf8"
    );
    const res = runGuard(["check", fp]);
    const aca33 = res.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.equal(aca33.length, 1, `Expected only missing @hantu; got: ${JSON.stringify(aca33)}`);
    assert.ok(aca33[0].message.includes('"hantu"'));
    assert.equal(aca33[0].severity, "error");
    assert.ok(res.json.open_placeholders.some((p) => p.token === "@NEEDED_01"));

    // Must remain protected under --final --ignore-rule ACA-33
    const rFinal = runGuard(["check", fp, "--final", "--ignore-rule", "ACA-33"]);
    assert.equal(rFinal.status, 1);
    assert.equal(rFinal.json.mechanical_findings.filter((f) => f.rule === "ACA-33").length, 1);
  });
});

test("Fase 16: detects ABSTRAK:, ## **ABSTRAK**, #### Abstract:, inline Abstrak: ..., bilingual pairs, and ignores ToC & ## Abstract Syntax Tree", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "abstract-variants.md");
    fs.writeFileSync(
      fp,
      [
        "Abstrak .................. iii",
        "Abstrak: 4",
        "",
        "ABSTRAK:",
        "",
        "Abstrak pertama bercolon.",
        "",
        "ABSTRACT:",
        "",
        "Second bilingual colon abstract.",
        "",
        "## **ABSTRAK**",
        "",
        "Abstrak heading bold.",
        "",
        "#### Abstract:",
        "",
        "H4 abstract text.",
        "",
        "Abstrak: Teks inline abstrak singkat.",
        "",
        "**Abstrak:** Teks bold inline",
        "dengan baris lanjutan.",
        "",
        "## Abstract Syntax Tree",
        "",
        "Bagian teknis bukan abstrak.",
      ].join("\n"),
      "utf8"
    );
    const res = runGuard(["check", fp]);
    assert.equal(res.json.abstracts.length, 6, `Expected 6 abstracts; got: ${JSON.stringify(res.json.abstracts)}`);
    assert.deepEqual(
      res.json.abstracts.map((a) => a.words),
      [3, 4, 3, 3, 4, 6]
    );
  });
});

test("Fase 16: eliminates location/non-author-head/TODO-list/inline-code false positives and catches FIXME, [INSERT], \\citep{NEEDED_01}, and backtick quote traps", () => {
  withTempDir((dir) => {
    const cleanFp = path.join(dir, "clean-guards.md");
    fs.writeFileSync(
      cleanFp,
      [
        "## Bab I",
        "Survei di (Malang, 2023), Bali (2022), di Purbalingga (2023), held in Surabaya (2024), (Kota Malang, 2023), (Jawa Barat, 2023), (Dataset MNIST, 2020), (Model ResNet, 2021), (This Study, 2026), dan Dataset MNIST (2020).",
        "Pengembangan TODO list, TODO-list, TODO app, TODO item, dan tautan https://example.com/TODO menggunakan opsi `--seamless` dan format `a — b`.",
        "",
        "## **Daftar Pustaka**",
        "",
        "Oleh karena itu, entri satu tidak boleh memicu prose-lint.",
        "",
        "Oleh karena itu, entri dua tidak boleh memicu prose-lint.",
      ].join("\n"),
      "utf8"
    );
    const rClean = runGuard(["check", cleanFp, "--final", "--prose-lint"]);
    assert.equal(rClean.status, 0, `Unexpected findings: ${JSON.stringify(rClean.json.mechanical_findings)}`);
    assert.equal(rClean.json.mechanical_findings_count, 0);

    // Real citations with 'dalam'/'in' and real placeholders/traps must still be caught
    const trapFp = path.join(dir, "traps.md");
    fs.writeFileSync(
      trapFp,
      [
        "Gunakan karakter `\"` dan layar 15\" untuk menguji hasil dalam Putra (2020) dan in Smith (2021) serta (Flores et al., 2020).",
        "Aplikasi TODO list masih memiliki TODO isi, FIXME, [INSERT DATA], [ISI TABEL], [BELUM DIISI], dan [???].",
        "",
        "## Daftar Pustaka",
        "",
        "Putra, A. (2020). Judul.",
      ].join("\n"),
      "utf8"
    );
    const rTrap = runGuard(["check", trapFp]);
    const aca33 = rTrap.json.mechanical_findings.filter((f) => f.rule === "ACA-33");
    assert.ok(aca33.some((f) => f.message.includes("Smith (2021)")), "English 'in Smith (2021)' must still be checked");
    assert.ok(aca33.some((f) => f.message.includes("Flores (2020)")), "Real surname Flores must not be blocked by geo list");
    assert.ok(!aca33.some((f) => f.message.includes("Putra (2020)")), "Matched Putra (2020) should pass");
    const aca36 = rTrap.json.mechanical_findings.filter((f) => f.rule === "ACA-36");
    assert.ok(aca36.length >= 4, `Expected TODO/FIXME/[INSERT]/[???] findings; got: ${JSON.stringify(aca36)}`);

    // LaTeX: \citep{NEEDED_01}, \cite{valid, NEEDED_02}, \texttt{foo---bar}, and braced " inside .bib
    const texDir = path.join(dir, "texcase");
    fs.mkdirSync(texDir);
    fs.writeFileSync(
      path.join(texDir, "refs.bib"),
      "@article{inch2024, author={A}, title={A 15\" Display Study}, year={2024}}\n@article{after2024, author={B}, title={Follow-Up}, year={2024}}\n",
      "utf8"
    );
    const texFp = path.join(texDir, "main.tex");
    fs.writeFileSync(
      texFp,
      "\\documentclass{article}\n\\begin{document}\nLihat \\cite{inch2024, after2024}, \\texttt{foo---bar}, \\citep{NEEDED_01}, dan \\cite{inch2024, NEEDED_02}.\n\\bibliography{refs}\n\\end{document}\n",
      "utf8"
    );
    const rTex = runGuard(["check", texFp, "--final"]);
    assert.equal(rTex.status, 1, "--final must fail when \\citep{NEEDED_01} or multi-key NEEDED_02 remains");
    assert.equal(rTex.json.mechanical_findings_count, 0, `Both bib entries & \\texttt{foo---bar} must pass cleanly: ${JSON.stringify(rTex.json.mechanical_findings)}`);
    assert.equal(rTex.json.open_placeholders_count, 2);
  });
});

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const { name, data, method = 8 } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const rawBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8");
    const compBuf = method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const sum = crc32(rawBuf);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(sum, 14);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, compBuf);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(sum, 16);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }
  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function buildSyntheticDocx(docXml, stylesXml = "") {
  const entries = [{ name: "word/document.xml", data: docXml, method: 8 }];
  if (stylesXml) entries.push({ name: "word/styles.xml", data: stylesXml, method: 0 });
  return buildZip(entries);
}

test("Fase 21: native .docx reader scans abstracts, headings, Track Changes, Zotero fields, tables, prose parity, ledger, and skips ~$ lockfiles", () => {
  withTempDir((dir) => {
    const stylesXml = [
      "<w:styles>",
      '<w:style w:type="paragraph" w:styleId="BabStyle"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>',
      '<w:style w:type="paragraph" w:styleId="KutipanInforman"><w:name w:val="Quote"/></w:style>',
      "</w:styles>",
    ].join("");

    const cleanDocXml = [
      '<?xml version="1.0" encoding="UTF-8"?><w:document><w:body>',
      '<w:p><w:pPr><w:pStyle w:val="BabStyle"/></w:pPr><w:r><w:t>Abstrak</w:t></w:r></w:p>',
      `<w:p><w:r><w:t>${Array(160).fill("penelitian").join(" ")}</w:t></w:r></w:p>`,
      "<w:p><w:r><w:t>Kata Kunci: akurasi, evaluasi, sistem</w:t></w:r></w:p>",
      '<w:p><w:pPr><w:pStyle w:val="BabStyle"/></w:pPr><w:r><w:t>Bab I Pendahuluan</w:t></w:r></w:p>',
      "<w:p>" +
        "<w:del><w:r><w:delText>Di era perkembangan teknologi saya memakai metode sempurna </w:delText></w:r></w:del>" +
        "<w:ins><w:r><w:t>Pengujian dilakukan sesuai rancangan oleh </w:t></w:r></w:ins>" +
        '<w:r><w:instrText> ADDIN ZOTERO_ITEM CSL_CITATION {"note":"TBD","title":"TODO"} </w:instrText></w:r>' +
        "<w:r><w:t>Putra (2020) pada kumpulan data [DATA-01: akurasi].</w:t></w:r>" +
        "</w:p>",
      '<w:p><w:pPr><w:pStyle w:val="KutipanInforman"/></w:pPr><w:r><w:t>Saya merasa layanan &#8212; lebih cepat.</w:t></w:r></w:p>',
      "<w:tbl>" +
        "<w:tr><w:tc><w:p><w:r><w:t>Kode</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Pernyataan</w:t></w:r></w:p></w:tc></w:tr>" +
        "<w:tr><w:tc><w:p><w:r><w:t>X1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Saya puas dengan sistem</w:t></w:r></w:p></w:tc></w:tr>" +
        "<w:tr><w:tc><w:p><w:r><w:t>Penelitian Ini (2026)</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>91,4%</w:t></w:r></w:p></w:tc></w:tr>" +
        "</w:tbl>",
      '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Daftar Pustaka</w:t></w:r></w:p>',
      "<w:p><w:r><w:t>Putra, A. (2020). Evaluasi Sistem Layanan. Jurnal TI.</w:t></w:r></w:p>",
      "</w:body></w:document>",
    ].join("");

    const cleanFp = path.join(dir, "skripsi-clean.docx");
    fs.writeFileSync(cleanFp, buildSyntheticDocx(cleanDocXml, stylesXml));
    // MS Word lockfile in same directory must be ignored cleanly
    fs.writeFileSync(path.join(dir, "~$skripsi-clean.docx"), Buffer.from("not-a-zip-lockfile"));

    const rClean = runGuard(["check", dir, "--lang", "id", "--venue", "thesis", "--prose-lint", "--strict"]);
    assert.equal(rClean.status, 0, `Unexpected findings: ${JSON.stringify(rClean.json?.mechanical_findings)}`);
    assert.equal(rClean.json.files_scanned, 1, "Must scan skripsi-clean.docx and ignore ~$ lockfile");
    assert.equal(rClean.json.status, "PASS-WITH-PLACEHOLDERS");
    assert.equal(rClean.json.abstracts.length, 1);
    assert.equal(rClean.json.abstracts[0].words, 160);
    assert.equal(rClean.json.open_placeholders_count, 1);

    const rLedger = runGuard(["ledger", cleanFp]);
    assert.equal(rLedger.status, 0);
    assert.ok(rLedger.json.sections.some((s) => s.title === "Bab I Pendahuluan"));
    assert.equal(rLedger.json.open_placeholders.length, 1);

    // Flawed .docx: catches short abstract, cosmic opener, XML em-dash &#8212;, EYD V, missing citation, TBD, and repeated opener
    const flawedDocXml = [
      "<w:document><w:body>",
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Abstrak</w:t></w:r></w:p>',
      "<w:p><w:r><w:t>Abstrak terlalu pendek.</w:t></w:r></w:p>",
      "<w:p><w:r><w:t>Kata Kunci: a, b, c</w:t></w:r></w:p>",
      '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Bab I</w:t></w:r></w:p>',
      "<w:p><w:r><w:t>Oleh karena itu, dewasa ini metode sempurna &#8212; menganalisa data TBD (Hantu, 2023).</w:t></w:r></w:p>",
      "<w:p><w:r><w:t>Oleh karena itu, pengujian diulang.</w:t></w:r></w:p>",
      '<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>Daftar Pustaka</w:t></w:r></w:p>',
      "<w:p><w:r><w:t>Putra, A. (2020). Judul.</w:t></w:r></w:p>",
      "</w:body></w:document>",
    ].join("");
    const flawedFp = path.join(dir, "skripsi-flawed.docx");
    fs.writeFileSync(flawedFp, buildSyntheticDocx(flawedDocXml));
    const rFlawed = runGuard(["check", flawedFp, "--lang", "id", "--prose-lint", "--final"]);
    assert.equal(rFlawed.status, 1);
    const rules = new Set(rFlawed.json.mechanical_findings.map((f) => f.rule));
    for (const expected of ["ACA-23", "ACA-24", "ACA-26", "ACA-30", "ACA-33", "ACA-34", "ACA-36"]) {
      assert.ok(rules.has(expected), `Expected ${expected} on flawed .docx; got ${[...rules].join(", ")}`);
    }
  });
});

test("Fase 21: .docx ZIP security guards reject encrypted OLE2 Word files, missing document.xml, and ZIP bombs", () => {
  // 1. Encrypted / legacy binary Word OLE2 header
  const ole2 = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
  assert.throws(() => guardLib.extractDocxText(ole2), /Encrypted or legacy binary Word file/i);

  // 2. Valid ZIP missing word/document.xml
  const emptyZip = buildZip([{ name: "README.txt", data: "hello" }]);
  assert.throws(() => guardLib.extractDocxText(emptyZip), /missing word\/document\.xml/i);

  // 3. ZIP bomb guard: highly compressible XML exceeding bounded maxOutputBytes is rejected cleanly without OOM
  const hugeXml = `<w:document><w:body><w:p><w:r><w:t>${"A".repeat(256 * 1024)}</w:t></w:r></w:p></w:body></w:document>`;
  const bombDocx = buildSyntheticDocx(hugeXml);
  assert.throws(
    () => guardLib.extractDocxText(bombDocx, { maxOutputBytes: 16 * 1024 }),
    /exceeds safety limit/i
  );
});

test("Fase 22: offline guard flags duplicate BibTeX entry keys (case-insensitive) as ACA-33 warnings", () => {
  withTempDir((dir) => {
    fs.writeFileSync(
      path.join(dir, "refs.bib"),
      [
        "@article{alpha2024, author={A}, title={One}, year={2024}}",
        "@article{Alpha2024, author={A}, title={Duplicate}, year={2024}}",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "paper.tex"),
      "\\documentclass{article}\n\\begin{document}\nSee \\cite{alpha2024}.\n\\bibliography{refs}\n\\end{document}\n",
      "utf8"
    );
    const res = runGuard(["check", dir]);
    const dups = res.json.mechanical_findings.filter((f) => f.rule === "ACA-33" && /Duplicate BibTeX entry key/i.test(f.message));
    assert.equal(dups.length, 1);
    assert.equal(dups[0].severity, "warning");
    assert.equal(dups[0].line, 2);
  });
});

test("Fase 26 (R6): .docx parser resists Zip-Slip traversal entries and XXE external-entity payloads", () => {
  withTempDir((dir) => {
    const sub = path.join(dir, "work");
    fs.mkdirSync(sub, { recursive: true });

    // 1. Zip-Slip: archive containing ../../zip-slip-pwned.txt alongside a valid word/document.xml
    const slipDocx = buildZip([
      { name: "../../zip-slip-pwned.txt", data: "SHOULD NEVER BE WRITTEN TO DISK", method: 0 },
      {
        name: "word/document.xml",
        data: "<w:document><w:body><w:p><w:r><w:t>Evaluasi dilakukan sesuai protokol uji.</w:t></w:r></w:p></w:body></w:document>",
        method: 8,
      },
    ]);
    const slipFp = path.join(sub, "slip.docx");
    fs.writeFileSync(slipFp, slipDocx);
    const rSlip = runGuard(["check", "--strict", slipFp]);
    assert.equal(rSlip.status, 0);
    assert.equal(fs.existsSync(path.join(dir, "zip-slip-pwned.txt")), false, "Zip-Slip entry must never be extracted to disk");
    assert.equal(fs.existsSync(path.join(sub, "zip-slip-pwned.txt")), false);

    // 2. XXE: DOCTYPE external entity referencing a real local canary file must never be resolved
    const secretFp = path.join(dir, "xxe-canary.txt");
    fs.writeFileSync(secretFp, "XXE_SECRET_LEAKED_9911", "utf8");
    const fileUrl = `file://${secretFp.replace(/\\/g, "/")}`;
    const xxeXml =
      `<?xml version="1.0" encoding="UTF-8"?>` +
      `<!DOCTYPE foo [<!ENTITY xxe SYSTEM "${fileUrl}">]>` +
      `<w:document><w:body><w:p><w:r><w:t>Hasil &xxe; tercatat pada sistem.</w:t></w:r></w:p></w:body></w:document>`;
    const xxeFp = path.join(sub, "xxe.docx");
    fs.writeFileSync(xxeFp, buildSyntheticDocx(xxeXml));

    const extracted = guardLib.extractDocxText(fs.readFileSync(xxeFp));
    assert.ok(!extracted.includes("XXE_SECRET_LEAKED_9911"), "XXE external entity must never be resolved");
    const rXxe = runGuard(["check", xxeFp]);
    assert.equal(rXxe.status, 0);
    assert.ok(!rXxe.stdout.includes("XXE_SECRET_LEAKED_9911"));
  });
});

test("Fase 26 (R4): check and ledger JSON outputs never echo raw secret lines or process.env values", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "secrets-prose.md");
    const fakeKey = "sk-live-CANARY998877665544332211";
    const fakeUri = "postgres://admin:SuperSecretPass123@db.internal:5432/prod";
    const fakeEnvLine = "API_SECRET_TOKEN=tok_canary_abc998877";
    const envCanary = "SINURA_ENV_CANARY_44556677";

    fs.writeFileSync(
      fp,
      [
        "## Bab I Pendahuluan",
        "",
        `Dewasa ini konfigurasi contoh (${fakeKey}) dan ${fakeUri} sering salah disalin.`,
        "",
        "```dotenv",
        fakeEnvLine,
        "```",
      ].join("\n"),
      "utf8"
    );

    const runWithEnv = (args) =>
      spawnSync(process.execPath, [GUARD_PATH, ...args], {
        encoding: "utf8",
        env: { ...process.env, SINURA_CANARY_SECRET: envCanary },
      });

    const rCheck = runWithEnv(["check", fp]);
    assert.equal(rCheck.status, 0);
    for (const secret of [fakeKey, "SuperSecretPass123", "tok_canary_abc998877", envCanary]) {
      assert.ok(!rCheck.stdout.includes(secret), `check output must not leak "${secret}"`);
    }

    const rLedger = runWithEnv(["ledger", fp]);
    assert.equal(rLedger.status, 0);
    for (const secret of [fakeKey, "SuperSecretPass123", "tok_canary_abc998877", envCanary]) {
      assert.ok(!rLedger.stdout.includes(secret), `ledger output must not leak "${secret}"`);
    }
  });
});

test("Fase 29: single main.tex check and ledger recursively scan \\include, \\input, \\subfile, \\import, and \\subimport", () => {
  withTempDir((dir) => {
    fs.mkdirSync(path.join(dir, "chapters", "nested"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "refs.bib"),
      "@article{real2024, author={Putra, A.}, title={Valid Study}, journal={IEEE Access}, year={2024}}\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "main.tex"),
      [
        "\\documentclass{book}",
        "\\begin{document}",
        "\\include{chapters/bab1}",
        "\\import{chapters/}{bab2}",
        "\\bibliography{refs}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "chapters", "bab1.tex"),
      "\\section{Pendahuluan}\\label{sec:intro}\n\\input{chapters/sub}\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "chapters", "sub.tex"),
      "Nilai [DATA-01] dan TBD dengan \\cite{real2024} serta \\ref{tab:missing}.\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "chapters", "bab2.tex"),
      "\\subimport{nested/}{detail}\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "chapters", "nested", "detail.tex"),
      "\\section{Detail}\nLihat Bagian~\\ref{sec:intro}.\n",
      "utf8"
    );

    const res = runGuard(["check", path.join(dir, "main.tex"), "--final"]);
    assert.equal(res.status, 1);
    assert.equal(res.json.files_scanned, 5);
    assert.equal(res.json.open_placeholders_count, 1);
    assert.ok(res.json.mechanical_findings.some((f) => f.rule === "ACA-36" && /TBD/.test(f.message)));
    assert.ok(res.json.mechanical_findings.some((f) => f.rule === "ACA-32" && /tab:missing/.test(f.message)));
    assert.ok(!res.json.mechanical_findings.some((f) => /sec:intro/.test(f.message)), "Cross-file \\label/\\ref must resolve");

    const led = runGuard(["ledger", path.join(dir, "main.tex")]);
    assert.equal(led.status, 0);
    assert.equal(led.json.files_scanned, 5);
    assert.equal(led.json.open_placeholders.length, 1);
    assert.ok(led.json.sections.some((s) => s.title === "Pendahuluan"));
    assert.ok(led.json.sections.some((s) => s.title === "Detail"));
  });
});

test("Fase 29: missing, out-of-root, and macro includes are flagged; comments, cycles, \\verb, \\newcommand, \\IfFileExists, subfiles, and system inputs are safe", () => {
  withTempDir((dir) => {
    const proj = path.join(dir, "proj");
    fs.mkdirSync(path.join(proj, "chapters"), { recursive: true });
    fs.writeFileSync(path.join(dir, "outside.tex"), "rahasia [DATA-99]\n", "utf8");
    const main = path.join(proj, "main.tex");

    // 1. Missing, out-of-root, and macro includes must fail --final (even with --ignore-rule ACA-36)
    fs.writeFileSync(
      main,
      [
        "\\documentclass{book}",
        "\\begin{document}",
        "\\input{hilang}",
        "\\input{../outside}",
        "\\input{\\chapdir/bab1}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const bad = runGuard(["check", main, "--final", "--ignore-rule", "ACA-36"]);
    assert.equal(bad.status, 1);
    assert.equal(bad.json.files_scanned, 1);
    assert.equal(bad.json.errors_count, 2);
    assert.equal(bad.json.warnings_count, 1);
    assert.equal(bad.json.open_placeholders_count, 0, "Out-of-root file must never be read");

    // 2. Cycles, system inputs, comments, \verb, \texttt, \newcommand, \IfFileExists, and quoted/case paths stay clean
    fs.writeFileSync(path.join(proj, "chapters", "a.tex"), "\\input{main}\nTeks bersih tanpa masalah.\n", "utf8");
    fs.writeFileSync(
      main,
      [
        "\\documentclass{book}",
        "\\newcommand{\\includefig}[1]{\\input{figs/#1}}",
        "\\input{glyphtounicode}",
        "\\input{t1enc.def}",
        "\\IfFileExists{local-override.tex}{\\input{local-override.tex}}{}",
        "% \\input{hilang}",
        "\\begin{document}",
        "Contoh kode \\verb|\\input{bukanfile}| dan \\texttt{\\input{bukanfile2}}.",
        '\\input{"chapters/a"}',
        "\\input{chapters/a.tex}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const ok = runGuard(["check", main, "--final"]);
    assert.equal(ok.status, 0, `Unexpected findings: ${JSON.stringify(ok.json?.mechanical_findings)}`);
    assert.equal(ok.json.files_scanned, 2, "Duplicate references to chapters/a must deduplicate cleanly");

    // 3. Standalone subfiles chapter uses warning (not error) for root-relative unresolved includes
    const subChapter = path.join(proj, "chapters", "bab-sub.tex");
    fs.writeFileSync(
      subChapter,
      "\\documentclass[../main.tex]{subfiles}\n\\begin{document}\n\\input{chapters/not-here}\n\\end{document}\n",
      "utf8"
    );
    const subRes = runGuard(["check", subChapter]);
    assert.equal(subRes.json.errors_count, 0);
    assert.equal(subRes.json.warnings_count, 1);

    // 4. Symlink directory loop inside project must not hang or duplicate files
    const loopLink = path.join(proj, "chapters", "loop");
    let linkCreated = false;
    try {
      fs.symlinkSync(proj, loopLink, process.platform === "win32" ? "junction" : "dir");
      linkCreated = true;
    } catch {
      linkCreated = false;
    }
    if (linkCreated) {
      fs.writeFileSync(
        path.join(proj, "chapters", "a.tex"),
        "\\input{chapters/loop/chapters/a}\nTeks bersih dengan symlink.\n",
        "utf8"
      );
      const loopRes = runGuard(["check", main, "--final"]);
      assert.equal(loopRes.status, 0, `Symlink loop inside root must terminate cleanly: ${loopRes.stdout}`);
      assert.equal(loopRes.json.files_scanned, 2);
    }
  });
});

test("Fase 30: .docx scans footnotes, endnotes, headers, footers, and text boxes in check and ledger", () => {
  withTempDir((dir) => {
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
    const fp = path.join(dir, "notes.docx");

    const docWithTextBox =
      `<w:document ${W_NS}><w:body>` +
      `<w:p><w:r><w:t>Pendahuluan</w:t></w:r>` +
      `<w:r><w:drawing><w:txbxContent><w:p><w:r><w:t>TBD</w:t></w:r></w:p><w:p><w:r><w:t>[FIG-01: diagram]</w:t></w:r></w:p></w:txbxContent></w:drawing></w:r>` +
      `<w:r><w:t>lanjutan.</w:t></w:r></w:p>` +
      `</w:body></w:document>`;

    fs.writeFileSync(
      fp,
      buildZip([
        { name: "word/document.xml", data: docWithTextBox, method: 8 },
        {
          name: "word/_rels/document.xml.rels",
          data: [
            "<Relationships>",
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="./header1.xml"/>',
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
            '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="../evil.xml"/>',
            "</Relationships>",
          ].join(""),
          method: 0,
        },
        { name: "word/footnotes.xml", data: `<w:footnotes ${W_NS}><w:footnote w:id="1">${para("[CITE-09]")}</w:footnote></w:footnotes>`, method: 8 },
        { name: "word/endnotes.xml", data: `<w:endnotes ${W_NS}><w:endnote w:id="1">${para("[DATA-02]")}</w:endnote></w:endnotes>`, method: 8 },
        { name: "word/header1.xml", data: `<w:hdr ${W_NS}>${para("TBD")}</w:hdr>`, method: 8 },
        { name: "word/footer1.xml", data: `<w:ftr ${W_NS}>${para("FIXME")}</w:ftr>`, method: 8 },
        { name: "evil.xml", data: `<w:hdr ${W_NS}>${para("REVOLUSIONER")}</w:hdr>`, method: 0 },
      ])
    );

    const res = runGuard(["check", fp, "--final"]);
    assert.equal(res.status, 1);
    assert.equal(res.json.open_placeholders_count, 3, "Must detect [FIG-01] in text box + [CITE-09] + [DATA-02]");
    const files = res.json.mechanical_findings.map((f) => f.file).sort();
    assert.deepEqual(files, ["notes.docx", "notes.docx#footer1", "notes.docx#header1"]);
    assert.ok(!files.some((f) => /evil/.test(f)), "Traversal rel target ../evil.xml must be ignored");

    const led = runGuard(["ledger", fp]);
    assert.equal(led.status, 0);
    assert.equal(led.json.open_placeholders.length, 3);
    assert.ok(led.json.open_placeholders.some((p) => p.file === "notes.docx#footnotes" && p.token.includes("CITE-09")));
    assert.ok(led.json.open_placeholders.some((p) => p.file === "notes.docx#endnotes" && p.token.includes("DATA-02")));
  });
});

test("Fase 30: .docx side parts ignore Track Changes deletions, footnote separators, running ABSTRAK headers, cross-footnote openers, and enforce cumulative ZIP budget", () => {
  withTempDir((dir) => {
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
    const cleanFp = path.join(dir, "clean-side.docx");

    fs.writeFileSync(
      cleanFp,
      buildZip([
        { name: "word/document.xml", data: `<w:document ${W_NS}><w:body>${para("Evaluasi sistem berjalan baik.")}</w:body></w:document>`, method: 8 },
        {
          name: "word/_rels/document.xml.rels",
          data: '<Relationships><Relationship Target="header1.xml"/></Relationships>',
          method: 0,
        },
        {
          name: "word/header1.xml",
          data: `<w:hdr ${W_NS}>${para("ABSTRAK")}${para("Halaman ii")}</w:hdr>`,
          method: 8,
        },
        {
          name: "word/footnotes.xml",
          data: [
            `<w:footnotes ${W_NS}>`,
            `<w:footnote w:type="separator" w:id="-1">${para("— --- —")}</w:footnote>`,
            `<w:footnote w:type="continuationSeparator" w:id="0">${para("—")}</w:footnote>`,
            `<w:footnote w:id="1"><w:p><w:del><w:r><w:delText>TBD</w:delText></w:r></w:del><w:r><w:t>Selain itu, catatan pertama.</w:t></w:r></w:p></w:footnote>`,
            `<w:footnote w:id="2">${para("Selain itu, catatan kedua.")}</w:footnote>`,
            `<w:footnote w:id="3">${para("Selain itu, catatan ketiga.")}</w:footnote>`,
            `</w:footnotes>`,
          ].join(""),
          method: 8,
        },
      ])
    );

    const res = runGuard(["check", cleanFp, "--prose-lint", "--final"]);
    assert.equal(res.status, 0, `Unexpected findings: ${JSON.stringify(res.json?.mechanical_findings)}`);

    // Cumulative ZIP-bomb guard: 4 headers x 6 KB = 24 KB > 16 KB total budget (each individually < 16 KB)
    const chunk = `<w:hdr ${W_NS}><w:p><w:r><w:t>${"A".repeat(6 * 1024)}</w:t></w:r></w:p></w:hdr>`;
    const multiBomb = buildZip([
      { name: "word/document.xml", data: `<w:document ${W_NS}><w:body>${para("Ok.")}</w:body></w:document>`, method: 8 },
      {
        name: "word/_rels/document.xml.rels",
        data: [
          "<Relationships>",
          '<Relationship Target="header1.xml"/>',
          '<Relationship Target="header2.xml"/>',
          '<Relationship Target="header3.xml"/>',
          '<Relationship Target="header4.xml"/>',
          "</Relationships>",
        ].join(""),
        method: 0,
      },
      { name: "word/header1.xml", data: chunk, method: 8 },
      { name: "word/header2.xml", data: chunk, method: 8 },
      { name: "word/header3.xml", data: chunk, method: 8 },
      { name: "word/header4.xml", data: chunk, method: 8 },
    ]);
    assert.throws(
      () => guardLib.extractDocxParts(multiBomb, { maxOutputBytes: 16 * 1024 }),
      /exceeds safety limit/i,
      "Cumulative XML inflation across multiple side parts must respect total budget"
    );
  });
});

test("Fase 34: --blind-check flags LaTeX multiline identity macros, emails, ORCID, repo URLs, self-identifying prose, Acknowledgments, and .docx core.xml/headers without echoing raw PII", () => {
  withTempDir((dir) => {
    // 1. LaTeX multi-file manuscript with multiline \author, \thanks, ORCID, email, GitHub, self-identifying phrase, and Acknowledgments
    fs.mkdirSync(path.join(dir, "chapters"), { recursive: true });
    const mainTex = path.join(dir, "main.tex");
    fs.writeFileSync(
      mainTex,
      [
        "\\documentclass{article}",
        "\\author{",
        "  \\IEEEauthorblockN{Jane Doe}\\\\",
        "  \\IEEEauthorblockA{Dept. of CS, Univ. X}",
        "}",
        "\\thanks{Supported by Grant ABC-123.}",
        "\\begin{document}",
        "\\include{chapters/body}",
        "\\section*{Acknowledgments}",
        "Thank you to Prof. X.",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "chapters", "body.tex"),
      [
        "\\section{Introduction}",
        "Contact jane.secret@uni.edu or https://orcid.org/0000-0001-2345-6789.",
        "Code is at https://github.com/janedoe-lab/private-eval.",
        "In our previous work, we evaluated this pipeline.",
      ].join("\n"),
      "utf8"
    );

    // Without --blind-check: zero ACA-35 findings (opt-in only)
    const rDefault = runGuard(["check", mainTex]);
    assert.equal(rDefault.json.mechanical_findings.filter((f) => f.rule === "ACA-35").length, 0);

    // With --blind-check --strict: catches all leaks and NEVER echoes raw PII email/username/creator
    const rBlind = runGuard(["check", mainTex, "--blind-check", "--strict"]);
    assert.equal(rBlind.status, 1);
    const blindMsgs = rBlind.json.mechanical_findings.filter((f) => f.rule === "ACA-35").map((f) => f.message);
    assert.ok(blindMsgs.some((m) => m.includes("\\author{}")));
    assert.ok(blindMsgs.some((m) => m.includes("\\thanks{}")));
    assert.ok(blindMsgs.some((m) => /Acknowledgments/i.test(m)));
    assert.ok(blindMsgs.some((m) => /email address/i.test(m)));
    assert.ok(blindMsgs.some((m) => /ORCID/i.test(m)));
    assert.ok(blindMsgs.some((m) => /repository URL/i.test(m)));
    assert.ok(blindMsgs.some((m) => /self-identifying phrasing/i.test(m)));
    assert.ok(!rBlind.stdout.includes("jane.secret@uni.edu"), "Blind-check output must not echo raw email PII");
    assert.ok(!rBlind.stdout.includes("janedoe-lab"), "Blind-check output must not echo raw repo username");

    // 2. .docx with docProps/core.xml creator + running header email leak
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
    const docxFp = path.join(dir, "blind-leak.docx");
    fs.writeFileSync(
      docxFp,
      buildZip([
        { name: "word/document.xml", data: `<w:document ${W_NS}><w:body>${para("Pada penelitian kami sebelumnya metode ini diuji.")}</w:body></w:document>`, method: 8 },
        { name: "word/_rels/document.xml.rels", data: '<Relationships><Relationship Target="header1.xml"/></Relationships>', method: 0 },
        { name: "word/header1.xml", data: `<w:hdr ${W_NS}>${para("Draft by budi.rahasia@campus.ac.id")}</w:hdr>`, method: 8 },
        {
          name: "docProps/core.xml",
          data: '<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Budi Rahasia</dc:creator><cp:lastModifiedBy>Siti Editor</cp:lastModifiedBy></cp:coreProperties>',
          method: 8,
        },
      ])
    );
    const rDocx = runGuard(["check", docxFp, "--blind-check", "--strict"]);
    assert.equal(rDocx.status, 1);
    const docxFindings = rDocx.json.mechanical_findings.filter((f) => f.rule === "ACA-35");
    assert.ok(docxFindings.some((f) => f.file === "blind-leak.docx#core.xml" && f.message.includes("<dc:creator>")));
    assert.ok(docxFindings.some((f) => f.file === "blind-leak.docx#core.xml" && f.message.includes("<cp:lastModifiedBy>")));
    assert.ok(docxFindings.some((f) => f.file === "blind-leak.docx#header1" && /email/i.test(f.message)));
    assert.ok(docxFindings.some((f) => f.file === "blind-leak.docx" && /penelitian kami sebelumnya/i.test(f.message)));
    assert.ok(!rDocx.stdout.includes("Budi Rahasia"), "Must not echo raw docProps creator name");
    assert.ok(!rDocx.stdout.includes("budi.rahasia@campus.ac.id"), "Must not echo raw header email");
  });
});

test("Fase 34: --blind-check stays clean on properly anonymized LaTeX, Markdown, and .docx manuscripts", () => {
  withTempDir((dir) => {
    const cleanTex = path.join(dir, "anon.tex");
    fs.writeFileSync(
      cleanTex,
      [
        "\\documentclass{article}",
        "\\author{Anonymous Author(s)}",
        "\\iffalse",
        "\\author{Hidden Real Author}",
        "\\thanks{Hidden Grant}",
        "\\fi",
        "\\begin{document}",
        "\\section{Introduction}",
        "Code is available at https://anonymous.4open.science/r/eval-1234.",
        "Contact placeholder@example.edu for demo format.",
        "\\begin{thebibliography}{9}",
        "\\bibitem{ref1} PyTorch, https://github.com/pytorch/pytorch, orcid.org/0000-0001-0000-0000.",
        "\\end{thebibliography}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const rTex = runGuard(["check", cleanTex, "--blind-check", "--strict"]);
    assert.equal(rTex.status, 0, `Unexpected blind-check findings: ${JSON.stringify(rTex.json?.mechanical_findings)}`);

    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const cleanDocx = path.join(dir, "anon.docx");
    fs.writeFileSync(
      cleanDocx,
      buildZip([
        {
          name: "word/document.xml",
          data: `<w:document ${W_NS}><w:body><w:p><w:r><w:t>Evaluasi dilakukan dengan repositori https://anonymous.4open.science/r/abc.</w:t></w:r></w:p></w:body></w:document>`,
          method: 8,
        },
        {
          name: "docProps/core.xml",
          data: '<cp:coreProperties><dc:creator>Anonymous</dc:creator><cp:lastModifiedBy>Author</cp:lastModifiedBy></cp:coreProperties>',
          method: 8,
        },
      ])
    );
    const rDocx = runGuard(["check", cleanDocx, "--blind-check", "--strict"]);
    assert.equal(rDocx.status, 0, `Unexpected .docx blind-check findings: ${JSON.stringify(rDocx.json?.mechanical_findings)}`);
  });
});

test("Fase 35: ledger exposes deterministic manuscript_stats across Markdown, LaTeX, and .docx while excluding References and running headers", () => {
  withTempDir((dir) => {
    const mdFp = path.join(dir, "paper.md");
    fs.writeFileSync(
      mdFp,
      [
        "# Bab I Pendahuluan",
        "",
        "Satu dua tiga empat lima.",
        "",
        "## Bab II Metode",
        "",
        "Enam tujuh [tautan](https://example.org/ignored-url) delapan.",
        "",
        "## Daftar Pustaka",
        "",
        "Putra, A. (2024). Judul Referensi Tidak Masuk Body.",
      ].join("\n"),
      "utf8"
    );

    const ledMd = runGuard(["ledger", mdFp]);
    assert.equal(ledMd.status, 0);
    const ms = ledMd.json.manuscript_stats;
    assert.ok(ms, "ledger must expose manuscript_stats");
    assert.ok(ms.total_words > ms.body_words_excl_refs, "body_words_excl_refs must exclude Daftar Pustaka");
    assert.ok(ms.chars_with_spaces > ms.chars_without_spaces);
    assert.equal(ms.sections.length, 3);
    assert.equal(ms.sections[0].heading, "Bab I Pendahuluan");
    assert.equal(ms.sections[0].words, 5);
    assert.equal(ms.sections[1].heading, "Bab II Metode");
    assert.equal(ms.sections[1].words, 4, "Markdown URL destination must not inflate word count");

    // LaTeX strips preamble and macros cleanly
    const texFp = path.join(dir, "thesis.tex");
    fs.writeFileSync(
      texFp,
      [
        "\\documentclass{article}",
        "\\usepackage{booktabs}",
        "\\begin{document}",
        "\\section{Introduction}",
        "Alpha \\textbf{beta} gamma \\cite{key2024}.",
        "\\begin{thebibliography}{9}",
        "\\bibitem{key2024} Ref word one two three.",
        "\\end{thebibliography}",
        "\\end{document}",
      ].join("\n"),
      "utf8"
    );
    const ledTex = runGuard(["ledger", texFp]);
    assert.equal(ledTex.status, 0);
    assert.equal(ledTex.json.manuscript_stats.sections[0].heading, "Introduction");
    assert.equal(ledTex.json.manuscript_stats.sections[0].words, 3, "LaTeX preamble, \\cite, and macros must not inflate section word count");
    assert.ok(ledTex.json.manuscript_stats.total_words > ledTex.json.manuscript_stats.body_words_excl_refs);
  });
});

test("Fase 35: Markdown [^id] footnote parity flags orphan refs, unused defs, and duplicate defs while resolving cross-file and ignoring code/escapes", () => {
  withTempDir((dir) => {
    // 1. Multi-file positive + cross-file resolution
    fs.writeFileSync(
      path.join(dir, "ch1.md"),
      [
        "Klaim ini memiliki catatan[^1] dan yatim[^missing].",
        "Teks kode `[^code]` serta escape \\[\\^esc\\] bukan catatan kaki.",
        "",
        "```markdown",
        "[^fenced]",
        "```",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "ch2.md"),
      [
        "[^1]: Catatan valid lintas file yang merujuk[^2].",
        "[^2]: Catatan bersarang valid.",
        "[^unused]: Definisi tidak pernah dipakai.",
      ].join("\n"),
      "utf8"
    );

    const res = runGuard(["check", dir]);
    const fnFindings = res.json.mechanical_findings.filter((f) => f.rule === "ACA-33" && /footnote/i.test(f.message));
    assert.equal(fnFindings.length, 2, `Expected orphan + unused footnote findings; got ${JSON.stringify(fnFindings)}`);
    assert.ok(fnFindings.some((f) => /Orphan Markdown footnote reference "\[\^missing\]"/.test(f.message)));
    assert.ok(fnFindings.some((f) => /Unused Markdown footnote definition "\[\^unused\]:"/.test(f.message)));

    // 2. Clean matched footnotes + inline reference followed by colon pass with 0 findings
    const cleanFp = path.join(dir, "clean-fn.md");
    fs.writeFileSync(
      cleanFp,
      [
        "Seperti dijelaskan berikut[^fn-a]: hasil tetap konsisten.",
        "",
        "[^fn-a]: Rincian metode pengujian.",
      ].join("\n"),
      "utf8"
    );
    const cleanRes = runGuard(["check", cleanFp, "--strict"]);
    assert.equal(cleanRes.status, 0, `Unexpected findings: ${JSON.stringify(cleanRes.json?.mechanical_findings)}`);
  });
});

test("Fase 35: --report writes portable Markdown audit report and blocks symlink escapes, non-md extensions, and overwriting scanned files", () => {
  withTempDir((dir) => {
    const work = path.join(dir, "work");
    const outside = path.join(dir, "outside");
    fs.mkdirSync(work, { recursive: true });
    fs.mkdirSync(outside, { recursive: true });

    const draftFp = path.join(work, "draft.md");
    fs.writeFileSync(
      draftFp,
      [
        "# Bab I Pendahuluan",
        "",
        "Metode revolusioner diuji dengan [DATA-01: akurasi] dan TBD.",
      ].join("\n"),
      "utf8"
    );

    // 1. Valid report export
    const reportFp = path.join(work, "audit-report.md");
    const okRes = runGuard(["check", draftFp, "--report", reportFp]);
    assert.equal(okRes.status, 0);
    assert.equal(okRes.json.report_written, reportFp);
    const md = fs.readFileSync(reportFp, "utf8");
    assert.match(md, /# sinura Manuscript Audit Report/);
    assert.match(md, /## Manuscript Stats/);
    assert.match(md, /## Findings/);
    assert.match(md, /ACA-24/);
    assert.match(md, /ACA-36/);
    assert.match(md, /- \[ \] `draft\.md:3` — `\[DATA-01: akurasi\]`/);

    // 2. Reject overwriting scanned manuscript file
    const overwriteRes = runGuard(["check", draftFp, "--report", draftFp]);
    assert.equal(overwriteRes.status, 1);
    assert.match(overwriteRes.stderr, /Refusing to overwrite scanned manuscript file/);

    // 3. Reject non-markdown extension
    const badExtRes = runGuard(["check", draftFp, "--report", path.join(work, "report.tex")]);
    assert.equal(badExtRes.status, 1);
    assert.match(badExtRes.stderr, /must end with \.md or \.markdown/);

    // 4. Reject symlinked parent directory escape
    const linkDir = path.join(work, "escape-link");
    let linked = false;
    try {
      fs.symlinkSync(outside, linkDir, process.platform === "win32" ? "junction" : "dir");
      linked = true;
    } catch {
      linked = false;
    }
    if (linked) {
      const symRes = runGuard(["check", draftFp, "--report", path.join(linkDir, "pwn.md")]);
      assert.equal(symRes.status, 1);
      assert.match(symRes.stderr, /symbolic link/i);
      assert.equal(fs.existsSync(path.join(outside, "pwn.md")), false);
    }

    // 5. Reject relative path escape (../outside/escape.md)
    const relEscape = spawnSync(
      process.execPath,
      [GUARD_PATH, "check", draftFp, "--report", "../outside/escape.md"],
      { cwd: work, encoding: "utf8" }
    );
    assert.equal(relEscape.status, 1);
    assert.match(relEscape.stderr, /outside allowed directory/i);
    assert.equal(fs.existsSync(path.join(outside, "escape.md")), false);
  });
});

test("Fase 37: --report refuses overwriting unrelated .md files while allowing refresh of a previous sinura report", () => {
  withTempDir((dir) => {
    const draftFp = path.join(dir, "m.md");
    const notesFp = path.join(dir, "notes.md");
    const repFp = path.join(dir, "rep.md");
    fs.writeFileSync(draftFp, "Teks bersih.\n", "utf8");
    fs.writeFileSync(notesFp, "# keep\nimportant user notes\n", "utf8");

    const refused = runGuard(["check", draftFp, "--report", notesFp]);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /not a sinura report/i);
    assert.equal(fs.readFileSync(notesFp, "utf8"), "# keep\nimportant user notes\n");

    // Creating a new report and refreshing it twice succeeds cleanly
    assert.equal(runGuard(["check", draftFp, "--report", repFp]).status, 0);
    assert.equal(runGuard(["check", draftFp, "--report", repFp]).status, 0);

    // UTF-8 BOM before sinura report header still refreshes safely
    const bomRepFp = path.join(dir, "bom-rep.md");
    fs.writeFileSync(bomRepFp, "\uFEFF# sinura Manuscript Audit Report\n", "utf8");
    assert.equal(runGuard(["check", draftFp, "--report", bomRepFp]).status, 0);
  });
});

test("Fase 37: --blind-check covers YAML front matter, hyperref pdfauthor, .docx w:author/comments/app.xml, blind_check_note, and avoids YAML false positives", () => {
  withTempDir((dir) => {
    // 1. YAML front matter (.qmd/.md) & LaTeX hyperref pdfauthor without echoing PII
    const qmdLeak = path.join(dir, "a.qmd");
    const texLeak = path.join(dir, "b.tex");
    const qmdClean = path.join(dir, "c.qmd");
    const repFp = path.join(dir, "blind-report.md");

    fs.writeFileSync(qmdLeak, "---\ntitle: Study\nauthor:\n  - name: Budi Santoso\n---\n\nTeks bersih.\n", "utf8");
    fs.writeFileSync(texLeak, "\\documentclass{article}\n\\hypersetup{pdftitle={Paper}, pdfauthor={\\textbf{Budi Santoso}}}\n\\begin{document}\nTeks bersih.\n\\end{document}\n", "utf8");
    fs.writeFileSync(
      qmdClean,
      [
        "---",
        "title: Blinded Paper",
        "author:",
        "  # Blinded for double-blind review",
        "  - name: Anonymous",
        "    corresponding: true",
        'authors: ["Anonymous", "Anonymous"]',
        "---",
        "",
        "Teks bersih.",
      ].join("\n"),
      "utf8"
    );

    for (const fp of [qmdLeak, texLeak]) {
      const res = runGuard(["check", fp, "--blind-check", "--final"]);
      assert.equal(res.status, 1, fp);
      assert.ok(res.json.mechanical_findings.some((f) => f.rule === "ACA-35"));
      assert.ok(!res.stdout.includes("Budi"), `Must not echo author name in ${fp}`);
    }

    const cleanRes = runGuard(["check", qmdClean, "--blind-check", "--final", "--report", repFp]);
    assert.equal(cleanRes.status, 0, `Unexpected YAML blind-check findings: ${JSON.stringify(cleanRes.json?.mechanical_findings)}`);
    assert.match(cleanRes.json.blind_check_note || "", /does not prove anonymity/);
    assert.match(fs.readFileSync(repFp, "utf8"), /does not prove anonymity/);

    // 2. .docx tracked-change author, comment author, and docProps/app.xml (Company/Manager) — opt-in only
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const doc = (body) => `<w:document ${W_NS}><w:body>${body}</w:body></w:document>`;
    const text = "<w:p><w:r><w:t>Teks bersih.</w:t></w:r></w:p>";
    const cases = {
      "ins.docx": [{ name: "word/document.xml", data: doc(`<w:p><w:ins w:author="Budi Rahasia"><w:r><w:t>Teks bersih.</w:t></w:r></w:ins></w:p>`), method: 8 }],
      "com.docx": [
        { name: "word/document.xml", data: doc(text), method: 8 },
        { name: "word/comments.xml", data: `<w:comments ${W_NS}><w:comment w:id="1" w:author='Siti Rahasia'/></w:comments>`, method: 8 },
      ],
      "app.docx": [
        { name: "word/document.xml", data: doc(text), method: 8 },
        { name: "docProps/app.xml", data: "<Properties><Company>Kampus Rahasia</Company><Manager>Dekan X</Manager></Properties>", method: 8 },
      ],
    };

    for (const [name, entries] of Object.entries(cases)) {
      const fp = path.join(dir, name);
      fs.writeFileSync(fp, buildZip(entries));
      const rBlind = runGuard(["check", fp, "--blind-check", "--final"]);
      assert.equal(rBlind.status, 1, `${name} should fail --blind-check`);
      assert.ok(rBlind.json.mechanical_findings.some((f) => f.rule === "ACA-35"));
      assert.doesNotMatch(rBlind.stdout, /Budi Rahasia|Siti Rahasia|Kampus Rahasia|Dekan X/);
      const rPlain = runGuard(["check", fp, "--final"]);
      assert.equal(rPlain.status, 0, `${name} without --blind-check must pass`);
    }
  });
});

test("Fase 40: --report escapes HTML tags in prose table cells while keeping backtick code spans intact", () => {
  withTempDir((dir) => {
    const mdFp = path.join(dir, "m.md");
    const repFp = path.join(dir, "rep.md");
    fs.writeFileSync(
      mdFp,
      "# Three-Stage Training & Grounded <think>\n\nHasil mencapai [DATA-01: p < 0.05 | n = 100].\n",
      "utf8"
    );
    const res = runGuard(["check", mdFp, "--report", repFp]);
    assert.equal(res.status, 0);
    const report = fs.readFileSync(repFp, "utf8");
    // Prose heading cell escapes < and >
    assert.match(report, /Three-Stage Training & Grounded &lt;think&gt;/);
    // Backticked placeholder preserves literal < and | (not &lt; or \| outside table)
    assert.ok(
      report.includes("`[DATA-01: p < 0.05 | n = 100]`"),
      `Expected unescaped < inside backticks in report:\n${report}`
    );

    // Findings table escapes XML tags like <Company> in message cells
    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const docxFp = path.join(dir, "app.docx");
    const docxRepFp = path.join(dir, "app-rep.md");
    fs.writeFileSync(
      docxFp,
      buildZip([
        { name: "word/document.xml", data: `<w:document ${W_NS}><w:body><w:p><w:r><w:t>Teks bersih.</w:t></w:r></w:p></w:body></w:document>`, method: 8 },
        { name: "docProps/app.xml", data: "<Properties><Company>Kampus Rahasia</Company></Properties>", method: 8 },
      ])
    );
    const docxRes = runGuard(["check", docxFp, "--blind-check", "--report", docxRepFp]);
    assert.equal(docxRes.status, 0);
    const docxReport = fs.readFileSync(docxRepFp, "utf8");
    assert.match(docxReport, /&lt;Company&gt; metadata is filled in/);
    assert.doesNotMatch(docxReport, /Kampus Rahasia/);
  });
});

test("Fase 40: --blind-check detects huggingface.co & github.io leaks with path-aware exemptions", () => {
  withTempDir((dir) => {
    const leakFiles = {
      "hf-model.md": "Bobot model tersedia di https://huggingface.co/budi/clinical-bert-v1 untuk evaluasi.\n",
      "hf-ds.md": "Dataset diunggah ke https://huggingface.co/datasets/budi/indo-corpus-2026 pada tahap awal.\n",
      "hf-space.md": "Demo interaktif dapat diakses di https://huggingface.co/spaces/budi/demo-app.\n",
      "gh-io.md": "Halaman proyek tersedia di https://budi.github.io/my-paper/.\n",
    };
    for (const [name, content] of Object.entries(leakFiles)) {
      const fp = path.join(dir, name);
      fs.writeFileSync(fp, content, "utf8");
      const res = runGuard(["check", fp, "--blind-check", "--final"]);
      assert.equal(res.status, 1, `${name} should fail --blind-check --final`);
      assert.ok(res.json.mechanical_findings.some((f) => f.rule === "ACA-35"), `${name} should emit ACA-35`);
      assert.ok(!res.stdout.includes("budi"), `${name} must not echo owner username`);
    }

    // Safe HF static routes, 2-segment public datasets, subpages, and anonymous placeholders must NOT trigger ACA-35
    const safeFp = path.join(dir, "safe.md");
    fs.writeFileSync(
      safeFp,
      [
        "Dokumentasi: https://huggingface.co/docs/transformers/index",
        "Artikel: https://huggingface.co/papers/2401.12345 dan https://huggingface.co/blog/llama2",
        "Tugas: https://huggingface.co/tasks/text-classification",
        "Benchmark publik: https://huggingface.co/datasets/squad dan https://huggingface.co/datasets/squad/viewer.",
        "Anonim: https://huggingface.co/anonymous/model-v1 dan https://huggingface.co/datasets/anonymous/data.",
        "Halaman generik: https://pages.github.io/ dan https://anonymous.github.io/project.",
      ].join("\n") + "\n",
      "utf8"
    );
    const safeRes = runGuard(["check", safeFp, "--blind-check", "--final"]);
    assert.equal(
      safeRes.status,
      0,
      `Safe HF/github.io URLs must not trigger ACA-35: ${JSON.stringify(safeRes.json?.mechanical_findings)}`
    );
  });
});

test("Fase 42: ACA-36 catches Lorem ipsum, XX%/XX\\%, angle-bracket placeholders, and zero-width chars without HTML/math/emoji false positives", () => {
  withTempDir((dir) => {
    const badMd = path.join(dir, "bad.md");
    fs.writeFileSync(
      badMd,
      [
        "Lorem ipsum dolor sit amet.",
        "Akurasi mencapai XX% pada uji coba.",
        "Penelitian dilakukan di <nama kampus>.",
        "Ditulis oleh <author name>.",
        "Metode me\u200Bnganalisis data dan kata\u2060uji serta a\u200Db.",
      ].join("\n\n") + "\n",
      "utf8"
    );
    const mdRes = runGuard(["check", badMd, "--final"]);
    assert.equal(mdRes.status, 1);
    const mdAca36 = mdRes.json.mechanical_findings.filter((f) => f.rule === "ACA-36");
    assert.equal(mdAca36.length, 5, `Expected 5 ACA-36 findings, got: ${JSON.stringify(mdAca36)}`);
    assert.ok(
      mdAca36.some((f) => f.message.includes("U+200B")),
      `Zero-width finding must print explicit hex codepoint: ${JSON.stringify(mdAca36)}`
    );

    // LaTeX escaped percent XX\% is also caught
    const badTex = path.join(dir, "bad.tex");
    fs.writeFileSync(
      badTex,
      "\\documentclass{article}\n\\begin{document}\nAkurasi mencapai XX\\% pada uji coba.\n\\end{document}\n",
      "utf8"
    );
    const texRes = runGuard(["check", badTex, "--final"]);
    assert.equal(texRes.status, 1);
    assert.ok(texRes.json.mechanical_findings.some((f) => f.rule === "ACA-36"));

    // Inline code, HTML <title>, inline math $x<date$, Roman XX, and Persian ZWNJ must pass cleanly
    const okMd = path.join(dir, "ok.md");
    fs.writeFileSync(
      okMd,
      [
        "Contoh kode inline `Lorem ipsum`, `XX%`, `<nama kampus>`, dan `a\u200Bb` tetap aman.",
        "<title>Bab 1</title> dan <title lang=\"en\">Chapter 1</title> adalah tag HTML sah.",
        "Jika $x<date$ dan $y>0$, perkembangan Abad XX tetap konsisten.",
        "Teks bahasa Persia می\u200Cخواهم menggunakan ZWNJ secara sah.",
      ].join("\n\n") + "\n",
      "utf8"
    );
    const okRes = runGuard(["check", okMd, "--final"]);
    assert.equal(
      okRes.status,
      0,
      `Safe HTML/math/code/Persian ZWNJ must not trigger findings: ${JSON.stringify(okRes.json?.mechanical_findings)}`
    );

    // Compound ZWJ emoji triggers ACA-27 only, NOT ACA-36 double-flagging
    const emojiMd = path.join(dir, "emoji.md");
    fs.writeFileSync(emojiMd, "Ilmuwan \u{1F468}\u200D\u{1F52C} meneliti sampel.\n", "utf8");
    const emojiRes = runGuard(["check", emojiMd]);
    assert.ok(emojiRes.json.mechanical_findings.some((f) => f.rule === "ACA-27"));
    assert.ok(
      !emojiRes.json.mechanical_findings.some((f) => f.rule === "ACA-36"),
      `Compound emoji must not double-flag ACA-36: ${JSON.stringify(emojiRes.json?.mechanical_findings)}`
    );
  });
});

test("Fase 43: expanded ACA-30 EYD V / KBBI VI watchlist catches non-standard forms under --lang id while exempting quotes, code, inflected words, and asset paths", () => {
  withTempDir((dir) => {
    const flawedMd = path.join(dir, "eyd-flawed.md");
    fs.writeFileSync(
      flawedMd,
      [
        "# Evaluasi Sistem",
        "",
        "Pengujian efektifitas kuisioner menunjukkan aktifitas yang memengaruhi subyektif hasil.",
        "Standarisasi metoda dan model linier mempengaruhi presentase disini serta diatas tabel.",
        "Hasil dirubah berdasarkan diagnosa dan hirarki data pada tahap ujicoba kerjasama diantara unit tanpa ijin.",
        "Peneliti menterjemahkan panduan, mensukseskan evaluasi, dan mengkonsumsi log secara detil serta sekedar konkrit.",
        'Kutipan langsung "efektifitas dan kuisioner" tidak boleh memicu temuan.',
        "Terima kasih atas dukungan tim; namun `efektifitas` dan `kuisioner` di kode harus diabaikan.",
        "> Kutipan blok asli memuat kata efektifitas, hirarki, dan analisa yang tidak boleh diubah.",
      ].join("\n") + "\n",
      "utf8"
    );

    const badRes = runGuard(["check", flawedMd, "--lang", "id"]);
    assert.equal(badRes.status, 0);
    const aca30 = badRes.json.mechanical_findings.filter((f) => f.rule === "ACA-30");
    const msgs = aca30.map((f) => f.message).join("\n");
    for (const expected of [
      "efektivitas",
      "kuesioner",
      "aktivitas",
      "subjektif",
      "standardisasi",
      "metode",
      "linear",
      "memengaruhi",
      "persentase",
      "di sini",
      "di atas",
      "diubah",
      "diagnosis",
      "hierarki",
      "uji coba",
      "kerja sama",
      "di antara",
      "izin",
      "menerjemahkan",
      "menyukseskan",
      "mengonsumsi",
      "detail",
      "sekadar",
      "konkret",
    ]) {
      assert.ok(msgs.includes(expected), `expected ACA-30 suggestion "${expected}" in:\n${msgs}`);
    }
    // Lines 7, 8, and 9 (inline quote, inline code, blockquote) must emit 0 ACA-30 findings
    assert.equal(
      aca30.filter((f) => f.line >= 7).length,
      0,
      `Quotes, inline code, and blockquotes must not trigger ACA-30: ${JSON.stringify(aca30.filter((f) => f.line >= 7))}`
    );

    // Clean prose, valid inflected/derived forms, and Markdown image/link asset paths must yield 0 ACA-30 findings
    const cleanMd = path.join(dir, "eyd-clean.md");
    fs.writeFileSync(
      cleanMd,
      [
        "# Evaluasi Sistem",
        "",
        "Pengujian efektivitas kuesioner dan model linear memengaruhi persentase hasil uji coba kerja sama di antara unit.",
        "Standardisasi metode, hierarki diagnosis, detail jadwal, dan izin penelitian telah diverifikasi secara objektif.",
        "Hambatan telah diatasi, berkas dibawa, pola didalami, peserta keluar ruangan, peneliti mengkaji dan mengkritik argumen.",
        "Pertanggungjawaban dapat dipertanggungjawabkan, prototipe diujicobakan, dan proyek dikerjasamakan secara transparan.",
        "Lihat ![Diagram Sistem](assets/hirarki-sistem.png) dan [Lampiran Instrumen](docs/form-kuisioner.pdf).",
        "Token contoh seperti `efektifitas`, `kuisioner`, dan `disini` dalam kode tetap aman.",
        "",
        "```text",
        "analisa efektifitas kuisioner disini diatas kerjasama",
        "```",
      ].join("\n") + "\n",
      "utf8"
    );
    const cleanRes = runGuard(["check", cleanMd, "--lang", "id"]);
    assert.equal(
      cleanRes.json.mechanical_findings.filter((f) => f.rule === "ACA-30").length,
      0,
      `Clean EYD V prose, valid inflections, and asset paths must yield 0 ACA-30 findings: ${JSON.stringify(cleanRes.json?.mechanical_findings)}`
    );

    // LaTeX file paths in \includegraphics / \bibliography must not false-positive, while prose still flags
    const texFp = path.join(dir, "bab.tex");
    fs.writeFileSync(
      texFp,
      [
        "\\documentclass{article}",
        "\\begin{document}",
        "\\includegraphics[width=0.8\\linewidth]{fig/hirarki-sistem.pdf}",
        "Model linier dievaluasi secara objektif.",
        "\\end{document}",
      ].join("\n") + "\n",
      "utf8"
    );
    const texRes = runGuard(["check", texFp, "--lang", "id"]);
    const texAca30 = texRes.json.mechanical_findings.filter((f) => f.rule === "ACA-30");
    assert.equal(texAca30.length, 1, `Expected only prose line 4 to flag in .tex, got: ${JSON.stringify(texAca30)}`);
    assert.equal(texAca30[0].line, 4);
    assert.match(texAca30[0].message, /linear/);

    // Opt-in guard: without --lang id, Indonesian watchlist stays off
    const defaultRes = runGuard(["check", flawedMd]);
    assert.equal(defaultRes.json.mechanical_findings.filter((f) => f.rule === "ACA-30").length, 0);
  });
});

test("Fase 45: ACA-36/23/34 catch LLM chat artifacts, AI cliches, and excess-vocab clusters (incl. LaTeX abstract) without CS/AI, quote, or URL false positives", () => {
  withTempDir((dir) => {
    const flawedMd = path.join(dir, "ai-slop.md");
    fs.writeFileSync(
      flawedMd,
      [
        "# Abstract",
        "",
        "Certainly! Here is a revised version of your introduction.",
        "Certainly! Here\u2019s a revised version of your abstract.",
        "Tentu saja! Berikut adalah draf revisi bab pendahuluan.",
        "As an AI language model, I cannot verify live patient records.",
        "Sebagai asisten AI, saya tidak memiliki akses ke basis data rumah sakit.",
        "This paper delved into the rich tapestry of clinical NLP and stood as a testament to progress.",
        "Our meticulous and intricate framework underscored pivotal, multifaceted, and commendable realms.",
        "Pendekatan ini mentransformasi lanskap evaluasi untuk membuka potensi penuh model.",
      ].join("\n") + "\n",
      "utf8"
    );

    const badRes = runGuard(["check", flawedMd, "--prose-lint"]);
    assert.equal(badRes.status, 0);
    const findings = badRes.json.mechanical_findings;
    const aca36Chat = findings.filter((f) => f.rule === "ACA-36" && f.severity === "error" && /chat-assistant artifact/i.test(f.message));
    assert.equal(aca36Chat.length, 5, `Expected 5 chat-artifact ACA-36 errors, got: ${JSON.stringify(aca36Chat)}`);
    assert.ok(findings.filter((f) => f.rule === "ACA-23").length >= 2, "should flag EN and ID high-signal AI cliche phrases");
    const aca34Excess = findings.filter((f) => f.rule === "ACA-34" && /excess-vocabulary/i.test(f.message));
    assert.equal(aca34Excess.length, 1, "should emit at most one file-level ACA-34 excess-vocabulary warning");
    assert.match(aca34Excess[0].message, /delve.*intricate.*meticulous.*multifaceted.*pivotal.*realm.*underscore/);

    // LaTeX \begin{abstract} must also be scanned for excess-vocabulary clusters under --prose-lint
    const texAbs = path.join(dir, "abs.tex");
    fs.writeFileSync(
      texAbs,
      [
        "\\documentclass{article}",
        "\\begin{document}",
        "\\begin{abstract}",
        "We delved into an intricate, meticulous, and pivotal framework that showcased commendable results.",
        "\\end{abstract}",
        "\\end{document}",
      ].join("\n") + "\n",
      "utf8"
    );
    const texRes = runGuard(["check", texAbs, "--prose-lint"]);
    assert.ok(
      texRes.json.mechanical_findings.some((f) => f.rule === "ACA-34" && /excess-vocabulary/i.test(f.message)),
      `LaTeX \\begin{abstract} excess-vocab cluster must be detected under --prose-lint: ${JSON.stringify(texRes.json?.mechanical_findings)}`
    );

    // Safe CS/HCI prose, <=3 isolated words, inline code, URLs, blockquotes, and hard-wrapped multiline quotes
    const cleanMd = path.join(dir, "scholarly-clean.md");
    fs.writeFileSync(
      cleanMd,
      [
        "# Introduction",
        "",
        "When deployed as an AI assistant in clinical triage, this pivotal study evaluates an intricate routing mechanism with meticulous controls.",
        "Sistem ini dirancang sebagai asisten AI pada layanan akademik dengan arsitektur berbasis https://realm.io/showcase/tapestry-boast.",
        "Token examples such as `Certainly! Here is a revised version` and `delve into` in code are exempt.",
        '"The evaluated prompt replied: delve into the intricate tapestry',
        'of realms and showcase commendable, multifaceted results."',
        '> "As an AI language model, I cannot answer this quoted benchmark prompt."',
      ].join("\n") + "\n",
      "utf8"
    );
    const cleanRes = runGuard(["check", cleanMd, "--prose-lint", "--final"]);
    const cleanHits = cleanRes.json.mechanical_findings.filter(
      (f) => f.rule === "ACA-36" || f.rule === "ACA-23" || f.rule === "ACA-34"
    );
    assert.equal(
      cleanHits.length,
      0,
      `Legitimate CS/AI prose, <=3 scholarly terms, URLs, code, and multiline quotes must yield 0 findings, got: ${JSON.stringify(cleanHits)}`
    );
    assert.equal(cleanRes.status, 0);
  });
});

test("Fase 53: ACA-36 catches Indonesian revision hand-offs and Great question! openers while protecting R&D/UX revision intros under --final", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "t.md");
    const checkLine = (line, extraArgs = []) => {
      fs.writeFileSync(fp, `${line}\n`, "utf8");
      const res = runGuard(["check", fp, ...extraArgs]);
      return {
        status: res.status,
        leaked: res.json.mechanical_findings.some(
          (f) => f.rule === "ACA-36" && f.severity === "error" && /chat-assistant artifact/i.test(f.message)
        ),
      };
    };

    for (const line of [
      "Tentu saja! Berikut ini hasil revisinya:",
      "Baik, berikut hasil perbaikan abstrak Anda:",
      "Tentu! Berikut versi yang sudah diperbaiki:",
      "Berikut versi yang sudah diperbaiki dari paragraf tersebut:",
      "Berikut ini adalah versi abstrak yang telah direvisi:",
      "Great question! Let me rewrite that.",
      "**Great question!** Here is the revised paragraph.",
    ]) {
      const hit = checkLine(line, ["--final"]);
      assert.equal(hit.leaked, true, `Expected ACA-36 chat leak for: ${line}`);
      assert.equal(hit.status, 1, `Expected --final hard failure for: ${line}`);
    }

    for (const line of [
      "Berikut ini hasil pengujian:",
      "Berikut versi yang sudah diperbaiki:",
      "Berikut ini adalah versi yang telah diperbaiki:",
      "Berikut versi yang sudah diperbaiki dari algoritma tersebut.",
      "Berikut versi yang telah direvisi dari diagram alir sistem:",
      'Responden menjawab, "Great question!"',
      "> Great question! Let me explain.",
      "This raises a great question about sampling.",
      "| P1 | Great question! |",
    ]) {
      const clean = checkLine(line, ["--final"]);
      assert.equal(clean.leaked, false, `Unexpected ACA-36 false positive for: ${line}`);
      assert.equal(clean.status, 0, `Legitimate academic line must pass --final cleanly: ${line}`);
    }
  });
});

test("Fase 54: Daftar Bacaan heading is recognized as references across check, blind-check, citation parity, and ledger stats", () => {
  withTempDir((dir) => {
    const fp = path.join(dir, "hukum.md");
    fs.writeFileSync(
      fp,
      [
        "# Bab I Pendahuluan",
        "",
        "Pengaturan perlindungan data pribadi dianalisis berdasarkan asas kepastian hukum (Marzuki, 2021).",
        "",
        "# Daftar Bacaan",
        "",
        "Marzuki, P. M. (2021). Penelitian Hukum — Edisi Revisi Revolusioner. Jakarta: Kencana. https://github.com/hukum-demo/arsip",
        "",
      ].join("\n"),
      "utf8"
    );

    const checkRes = runGuard(["check", fp, "--lang", "id", "--blind-check", "--final"]);
    assert.equal(
      checkRes.status,
      0,
      `Daftar Bacaan entries must be treated as references without prose/blind-check/parity errors: ${JSON.stringify(checkRes.json?.mechanical_findings)}`
    );
    assert.equal(checkRes.json.mechanical_findings.length, 0);

    const ledgerRes = runGuard(["ledger", fp]);
    assert.equal(ledgerRes.status, 0);
    assert.ok(
      ledgerRes.json.manuscript_stats.body_words_excl_refs < ledgerRes.json.manuscript_stats.total_words,
      `body_words_excl_refs (${ledgerRes.json.manuscript_stats.body_words_excl_refs}) must exclude Daftar Bacaan words (total=${ledgerRes.json.manuscript_stats.total_words})`
    );
  });
});
