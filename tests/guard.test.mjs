import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
