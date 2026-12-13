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

test("P1-1: rejects unsupported single files (.docx/.pdf) and reports NO_FILES (never PASS) for directories without manuscripts", () => {
  withTempDir((dir) => {
    const docxPath = path.join(dir, "skripsi.docx");
    fs.writeFileSync(docxPath, Buffer.from("PK\x03\x04fake-docx"));
    const rDocx = runGuard(["check", docxPath]);
    assert.equal(rDocx.status, 1);
    assert.match(rDocx.stderr, /Unsupported file extension "\.docx"/);
    assert.match(rDocx.stderr, /pandoc/i);

    const pdfPath = path.join(dir, "paper.pdf");
    fs.writeFileSync(pdfPath, "%PDF-1.7");
    const rPdf = runGuard(["check", pdfPath]);
    assert.equal(rPdf.status, 1);
    assert.match(rPdf.stderr, /Unsupported file extension "\.pdf"/);

    // Directory with only unsupported files must never report PASS
    const rDir = runGuard(["check", dir]);
    assert.equal(rDir.status, 0);
    assert.equal(rDir.json.status, "NO_FILES");
    assert.equal(rDir.json.files_scanned, 0);

    const rDirStrict = runGuard(["check", "--strict", dir]);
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
