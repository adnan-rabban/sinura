#!/usr/bin/env node
/**
 * sinura manuscript-guard.cjs (v1.7.0)
 * Zero-dependency offline deterministic checker for academic manuscripts (.md / .tex / .txt / .qmd / .docx).
 * Subcommands: check <path> [--strict] [--final] [--fail-on-placeholders] [--abstract-min N] [--abstract-max N] [--lang id|en] [--venue thesis|journal] [--check-unused-bib] [--ref-year YYYY] [--prose-lint] [--blind-check] [--report <file.md>] [--ignore-rule ACA-XX,...], ledger <path>, self-test
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const {
  checkDocxCoreMetadata,
  checkDocxIdentity,
  checkFrontMatter,
  hasNonAnonymousXmlAuthor,
  parseDocxAppIdentity,
  parseDocxCoreMetadata,
  scanBlindHygiene,
} = require("./blind-check.cjs");
const {
  computeFileStats,
  formatMarkdownAuditReport,
  mergeManuscriptStats,
  writeMarkdownReportSafe,
} = require("./report-writer.cjs");

const IGNORE_DIRS = new Set([
  ".git",
  "node_modules",
  ".agents",
  ".claude",
  ".cursor",
  ".devin",
  ".gemini",
  ".kiro",
  ".qoder",
  ".windsurf",
  "dist",
  "build",
  "out",
  "__pycache__",
]);

const IGNORE_NESTED_DIRS = new Set([
  ".github/skills",
  ".github/modernize",
]);

const SUPPORTED_EXTS = new Set([".md", ".tex", ".txt", ".qmd", ".docx"]);
const MAX_DOCX_BYTES = 25 * 1024 * 1024;
const MAX_DOCX_XML_BYTES = 30 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 5000;
const MAX_DOCX_SIDE_PARTS = 64;
const PRIMARY_BIB_TYPES = new Set(["article", "inproceedings", "conference"]);

const EYD_V_REPLACEMENTS = Object.freeze({
  // Core academic entries
  analisa: "analisis",
  menganalisa: "menganalisis",
  resiko: "risiko",
  praktek: "praktik",
  sistim: "sistem",
  merubah: "mengubah",
  kwalitas: "kualitas",
  metoda: "metode",
  hipotesa: "hipotesis",
  disetiap: "di setiap",
  kedalam: "ke dalam",
  diantaranya: "di antaranya",
  // KBBI VI -ivitas suffix & high-frequency scholarly loanwords
  efektifitas: "efektivitas",
  aktifitas: "aktivitas",
  produktifitas: "produktivitas",
  kreatifitas: "kreativitas",
  objektifitas: "objektivitas",
  subjektifitas: "subjektivitas",
  subyektif: "subjektif",
  obyektif: "objektif",
  kuisioner: "kuesioner",
  hirarki: "hierarki",
  standarisasi: "standardisasi",
  teoritis: "teoretis",
  konkrit: "konkret",
  frekwensi: "frekuensi",
  diagnosa: "diagnosis",
  linier: "linear",
  presentase: "persentase",
  prosentase: "persentase",
  ekstrim: "ekstrem",
  otentik: "autentik",
  tehnik: "teknik",
  katagori: "kategori",
  jadual: "jadwal",
  detil: "detail",
  sekedar: "sekadar",
  ijin: "izin",
  perijinan: "perizinan",
  // K-T-S-P consonant assimilation & morphology
  dirubah: "diubah",
  mempengaruhi: "memengaruhi",
  menterjemahkan: "menerjemahkan",
  mensukseskan: "menyukseskan",
  mengkonsumsi: "mengonsumsi",
  // Attached locative prepositions (di / ke)
  disini: "di sini",
  disitu: "di situ",
  disana: "di sana",
  diatas: "di atas",
  dibawah: "di bawah",
  didalam: "di dalam",
  diluar: "di luar",
  diantara: "di antara",
  kesini: "ke sini",
  kesana: "ke sana",
  // Multi-word compounds written separately per EYD V
  terimakasih: "terima kasih",
  tanggungjawab: "tanggung jawab",
  ujicoba: "uji coba",
  kerjasama: "kerja sama",
});

const PATTERNS = Object.freeze({
  PLACEHOLDER_BRACKET: /\[(CITE|DATA|METHOD|SPEC|FIG)-\d+(?::[^\]]*)?\]/g,
  PLACEHOLDER: /\[(CITE|DATA|METHOD|SPEC|FIG)-\d+(?::[^\]]*)?\]|\\cite\{NEEDED_[^}]+\}/g,
  TEX_VERBATIM_START: /\\begin\{(verbatim\*?|lstlisting|minted|Verbatim)\}/,
  ACA_23_COSMIC:
    /\b(di era perkembangan teknologi|dewasa ini|(?:tidak|tak)\s+(?:dapat|bisa)\s+(?:dipungkiri|dimungkiri)|seiring\s+berjalannya\s+waktu|in today['’]s rapidly evolving|in the era of rapid)\b/i,
  ACA_23_COSMIC_OPENER_LINE:
    /^\s*(?:[*_]{1,2})?(?:di\s+zaman\s+(?:sekarang|modern)|di\s+era\s+(?:digital|globalisasi)|seiring\s+(?:dengan\s+)?(?:berkembangnya|perkembangan)\s+(?:zaman|teknologi))\b/i,
  ACA_23_COSMIC_OPENER_SENT:
    /[.!?]\s+(?:Di\s+zaman\s+(?:sekarang|modern)|Di\s+era\s+(?:digital|globalisasi)|Seiring\s+(?:dengan\s+)?(?:berkembangnya|perkembangan)\s+(?:zaman|teknologi))\b/,
  ACA_23_AI_CLICHE_PHRASE:
    /\b(?:delv(?:e|es|ed|ing)\s+into|rich\s+tapestry|in\s+the\s+realm\s+of|(?:stands?|stood)\s+as\s+a\s+testament\s+to|ever-evolving\s+landscape|unlock(?:s|ed|ing)?\s+the\s+(?:full\s+)?potential|mentransformasi\s+lanskap|menyelami\s+lebih\s+dalam|membuka\s+potensi\s+penuh)\b/i,
  ACA_36_LLM_CHAT_ARTIFACT:
    /(?:\bas\s+an\s+ai\s+(?:language\s+)?(?:model|assistant)\s*,\s*i\b|\bi\s+cannot\s+(?:access|browse)\s+real-time\b|\bmy\s+knowledge\s+cutoff\b|\b(?:certainly|sure|of\s+course)[!,]\s+here(?:['\u2019]s|\s+is)\b|\bhere(?:['\u2019]s|\s+is)\s+(?:a|the)\s+(?:revised|rewritten|updated|polished)\s+(?:version|draft|paragraph|section)\b|\bi\s+hope\s+this\s+helps!|\bsebagai\s+(?:model\s+bahasa\s+ai|asisten\s+ai)\s*,\s*(?:saya|aku)\b|\bbatas\s+pengetahuan\s+saya\b|\b(?:tentu(?:\s+saja)?|baik)[!,]\s+berikut(?:\s+ini)?\s+(?:adalah\s+)?(?:draf|versi\s+(?:revisi|yang\s+(?:sudah|telah)\s+(?:diperbaiki|direvisi))|hasil\s+(?:revisi|perbaikan)(?:nya)?|perbaikan|revisi)\b|\bsemoga\s+membantu!|^\s*(?:[*_]{1,2})?great\s+question!|^\s*berikut(?:\s+ini)?\s+(?:adalah\s+)?(?:(?:versi|draf)\s+(?:revisi|yang\s+(?:sudah|telah)\s+(?:diperbaiki|direvisi))|hasil\s+(?:revisi|perbaikan))\s+(?:dari\s+)?(?:paragraf|abstrak|bab|naskah|tulisan|teks|kalimat)\b|^\s*berikut(?:\s+ini)?\s+(?:adalah\s+)?(?:versi|draf)\s+(?:paragraf|abstrak|bab|naskah|tulisan|teks|kalimat)\s+(?:revisi|yang\s+(?:sudah|telah)\s+(?:diperbaiki|direvisi))\b|^\s*(?:i\s+hope\s+this\s+helps|let\s+me\s+know\s+if\s+you\s+(?:need|would\s+like)\s+(?:any\s+)?(?:further|more)\s+(?:help|revisions?|changes)|semoga\s+membantu|silakan\s+beri\s+tahu\s+(?:saya\s+)?jika\s+(?:anda\s+)?ingin\s+revisi)[.!]*\s*$)/i,
  ACA_34_LLM_EXCESS_VOCAB:
    /\b(delv(?:e|es|ed|ing)|underscor(?:e|es|ed|ing)|intricate|meticulous(?:ly)?|pivotal|commendable|showcas(?:e|es|ed|ing)|boast(?:s|ed|ing)?|tapestry|multifaceted|realms?)\b/gi,
  NONSTANDARD_PLACEHOLDER: [
    /\b(?:TBD|FIXME)\b/,
    /\[X{2,}\]/,
    /\[\s*\?{2,}\s*\](?![(\[:])|\(\s*\?{2,}\s*\)/,
    /\(\s*citation needed\s*\)|\[\s*citation needed\s*\]/i,
    /(?<!\\[a-zA-Z]+\*?)\[\s*(?:cite|data|method|spec|fig)(?:\s*:[^\]]*|[\s_-]*\d+[^\]]*)\](?![(\[:])/i,
    /(?<!\\[a-zA-Z]+\*?)\[\s*(?:CITE|DATA|METHOD|SPEC|FIG)\s*\](?![(\[:])/,
    /(?<!\\[a-zA-Z]+\*?)\[\s*(?:(?:INSERT|ISI|LENGKAPI|TAMBAHKAN)(?:\s*:[^\]]*|\s+[^\]]+)|BELUM\s+DIISI(?:\s*:[^\]]*|\s+[^\]]*)?)\](?![(\[:])/i,
    /\blorem\s+ipsum\b/i,
    /\bX{2,}\\?%/,
    /(?<![A-Za-z0-9_$])<(?:(?:nama|insert|isi|your|campus|kampus|tanggal|judul|instansi|institusi|nim|nrp|prodi|fakultas)\b[^<>$=\r\n]{0,40}|(?:author|date|title)(?:\s+[^<>$=\r\n]{1,36}|[_-][A-Za-z0-9][^<>$=\r\n]{0,35}))>/i,
  ],
  ACA_36_ZERO_WIDTH: /[\u200B\u2060]|(?<=[A-Za-z0-9])[\u200C\u200D]|[\u200C\u200D](?=[A-Za-z0-9])/,
  TODO_TOKEN: /\bTODO\b/g,
  TODO_SOFTWARE_NOUN:
    /^\s*[-–]?\s*(?:list|lists|app|apps|application|applications|item|items|task|tasks|board|boards|manager|tracker|widget|feature|module|mvc|example|template|demo)\b/i,
  PANDOC_CITE_GROUP: /(?<!!)\[[^\[\]]*@[^\[\]]*\](?![(\[:])/g,
  PANDOC_CITE_KEY: /(?<![\p{L}\p{N}._%+\\])(?<![\p{L}\p{N}]-)@([\p{L}\p{N}_](?:[\p{L}\p{N}_:.\-]*[\p{L}\p{N}_])?)/gu,
  PANDOC_BARE_KEY: /(?<![\p{L}\p{N}._%+\-\\])@([\p{L}][\p{L}\p{N}_:.\-]*[\p{L}\p{N}_])/gu,
  PANDOC_CROSSREF: /^(?:fig|tbl|sec|eq|lst|thm|lem|cor|prp|cnj|def|exm|exr)[-:\u2013]/i,
  PANDOC_BARE_TLD: /\.(?:com|org|net|edu|gov|io|dev|app|id|uk|de|jp|fr|cn|au|ca|sg|my)$/i,
  PANDOC_SOCIAL_CTX:
    /\b(?:twitter|x\.com|instagram|ig|tiktok|github|gitlab|telegram|discord|youtube|linkedin|threads|mastodon|bluesky|akun|account|handle|username|mention|follow|ikuti|hubungi|contact|dm|tag)\b[^.!?\n]{0,20}$/i,
  ACA_23_GENERALIZATION:
    /\b(semua orang tahu|tidak ada yang meragukan|tak seorang pun meragukan|sudah menjadi rahasia umum|everyone knows|no one can deny|nobody can deny|it goes without saying|undeniably)\b/i,
  ACA_24_HYPE:
    /\b(revolusioner|revolutionary|sempurna|tercanggih|sangat optimal|game-changer|seamless|cutting-edge|groundbreaking|unprecedented)\b/i,
  ACA_24_TECHNICAL_ALLOWED:
    /\b(?:(?:pembakaran|metamorfosis|bunga|persaingan|elastisitas|substitusi|komplemen|korelasi|multikolinearitas|kolinearitas|gas|konduktor|benda\s+hitam|pantulan|pemantulan|refleksi|bilangan|kuadrat|graf|kristal|tumbukan|lenting|informasi)\s+(?:tidak\s+|tak\s+)?sempurna|(?:pipa|tabung|baja|las|sambungan)\s+seamless|seamless\s+(?:pipe|pipes|tube|tubes|tubing|steel|casing|cylinder|welding|knitting|garment|garments))\b/gi,
  ACA_24_SOA: /\bstate-of-the-art\b/i,
  ACA_24_SOA_ALLOWED:
    /(?:\b(?:tabel|table|matriks|matrix|perbandingan|comparison)\s+state-of-the-art\b|\bstate-of-the-art\s*(?:\(soa\)|(?:matrix|table|comparison|tabel|matriks|perbandingan)\b))/i,
  ACA_25_ID_PRONOUN: /\b(saya|kami|kita|penulis)\b/i,
  ACA_25_PENULIS_ALLOWED:
    /\b(?:(?:para|kedua|ketiga|semua|seluruh|masing-masing|daftar|nama|kontribusi|biografi|profil|pedoman|petunjuk|panduan|hak\s+cipta)\s+penulis|penulis\s+(?:terdahulu|sebelumnya|lain|lainnya|korespondensi|pertama|kedua|ketiga|utama|buku|artikel|jurnal))\b/gi,
  ACA_26_SPACED_ENDASH: /(?:^|\s)\u2013(?:\s|$)/,
  ACA_27_EMOJI: /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/u,
  ACA_30_EYD_NONSTANDARD: new RegExp(
    `\\b(${Object.keys(EYD_V_REPLACEMENTS)
      .sort((a, b) => b.length - a.length)
      .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|")})\\b`,
    "gi"
  ),
  ACA_32_STATIC_REF:
    /\b((?:tabel|gambar|persamaan|bagan|grafik)\s+(?:di\s+atas|di\s+bawah(?:\s+ini)?|berikut(?:\s+ini)?)|(?:the\s+)?(?:table|figure|equation|chart)\s+(?:above|below|shown\s+(?:above|below)))\b/i,
  ACA_32_OVERLEAF_UNBRACED_PLACEHOLDER: /^\[(CITE|DATA|METHOD|SPEC|FIG)-\d+/,
  ACA_32_OVERLEAF_SAMELINE_PLACEHOLDER: /(?<!\\)(?:\\\\)+\*?\s*\[(CITE|DATA|METHOD|SPEC|FIG)-\d+/,
  ACA_34_TRANSITION_OPENER:
    /^(oleh\s+karena\s+itu|selain\s+itu|namun\s+demikian|meskipun\s+demikian|di\s+sisi\s+lain|sebaliknya|akibatnya|konsekuensinya|implikasinya|selanjutnya|lebih\s+lanjut|dengan\s+demikian|sementara\s+itu|di\s+samping\s+itu|berdasarkan\s+hal\s+tersebut|sejalan\s+dengan\s+hal\s+tersebut|furthermore|moreover|however|consequently|as\s+a\s+result|therefore|nevertheless|nonetheless|in\s+addition|in\s+contrast|on\s+the\s+other\s+hand|additionally|similarly|meanwhile|conversely|specifically)(?=[,\s])/i,
  REFERENCE_HEADING:
    /^(?:(?:\*\*|__)\s*)?(?:(?:bab\s+[ivx\d]+|[ivx\d]+\.?)\s+)?(?:daftar\s+(?:pustaka|bacaan)|references|bibliography|referensi)(?:\s+(?:and|dan)\s+notes)?(?:\s*:)?(?:\s*(?:\*\*|__))?\s*:?\s*$/i,
});

const PANDOC_BARE_DENYLIST = new Set([
  // CSS at-rules
  "media", "import", "keyframes", "font-face", "supports", "layer", "charset", "namespace",
  "page", "container", "property", "scope", "starting-style", "tailwind", "apply",
  // Language decorators / annotations
  "override", "deprecated", "suppresswarnings", "component", "injectable", "service",
  "controller", "repository", "entity", "table", "column", "autowired", "transactional",
  "bean", "configuration", "springbootapplication", "restcontroller", "getmapping",
  "postmapping", "requestmapping", "test", "beforeeach", "aftereach", "dataclass",
  "staticmethod", "classmethod", "abstractmethod", "lru_cache", "pytest", "app", "router",
  "main", "observable", "state", "binding", "published", "discardableresult", "available",
  "objc", "inline", "nullable", "nonnull", "notnull",
  // JSDoc / Doxygen tags
  "param", "returns", "return", "type", "typedef", "throws", "example", "see", "since",
  "version", "author", "license", "todo", "note", "brief", "file", "class", "interface",
  "enum", "module", "exports", "callback", "template", "augments", "extends", "implements",
  "readonly", "private", "protected", "public", "internal", "link",
  // BibTeX entry types mentioned in prose
  "article", "inproceedings", "conference", "proceedings", "book", "inbook", "incollection",
  "phdthesis", "mastersthesis", "techreport", "misc", "manual", "unpublished", "online",
  "software", "dataset", "string", "preamble", "comment",
  // Generic chat / system mentions
  "here", "channel", "everyone", "all", "root", "localhost", "admin", "support", "info",
]);

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripTexComment(line) {
  let backslashes = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\") {
      backslashes += 1;
    } else if (ch === "%" && backslashes % 2 === 0) {
      return line.slice(0, i);
    } else {
      backslashes = 0;
    }
  }
  return line;
}

function readBraceGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (str[i] !== "{") return null;
  let depth = 0;
  const openIdx = i;
  for (; i < str.length; i++) {
    if (str[i] === "\\" && i + 1 < str.length) {
      i += 1;
      continue;
    }
    if (str[i] === "{") depth += 1;
    else if (str[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: str.slice(openIdx + 1, i), nextIdx: i + 1 };
      }
    }
  }
  return null;
}

function skipBracketGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (str[i] !== "[") return startIdx;
  let depth = 0;
  for (; i < str.length; i++) {
    if (str[i] === "[") depth += 1;
    else if (str[i] === "]") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return startIdx;
}

function extractTableColSpec(lineOrLines, startIdx = 0) {
  const firstLine = Array.isArray(lineOrLines) ? lineOrLines[startIdx] || "" : lineOrLines;
  const m = firstLine.match(/\\begin\{(tabular\*?|tabularx|tabulary|longtable)\}/);
  if (!m) return null;
  const joined = Array.isArray(lineOrLines)
    ? lineOrLines.slice(startIdx, Math.min(lineOrLines.length, startIdx + 6)).join(" ")
    : firstLine;
  const jm = joined.match(/\\begin\{(tabular\*?|tabularx|tabulary|longtable)\}/);
  if (!jm) return null;
  const env = jm[1];
  let idx = jm.index + jm[0].length;
  idx = skipBracketGroup(joined, idx);
  if (env === "tabular*" || env === "tabularx" || env === "tabulary") {
    const widthGrp = readBraceGroup(joined, idx);
    if (!widthGrp) return null;
    idx = skipBracketGroup(joined, widthGrp.nextIdx);
  }
  const colGrp = readBraceGroup(joined, idx);
  return colGrp ? colGrp.content : null;
}

function collectFiles(targetPath) {
  const abs = path.resolve(targetPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Path not found: ${targetPath}`);
  }
  const st = fs.statSync(abs);
  if (st.isFile()) {
    const ext = path.extname(abs).toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) {
      const supported = [...SUPPORTED_EXTS].join(", ");
      throw new Error(`Unsupported file extension "${ext || "(none)"}": supported formats are ${supported}.`);
    }
    return [abs];
  }
  const out = [];
  const walk = (dir) => {
    const dirName = path.basename(dir);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (IGNORE_DIRS.has(entry.name) || IGNORE_NESTED_DIRS.has(`${dirName}/${entry.name}`)) {
          continue;
        }
        walk(path.join(dir, entry.name));
      } else if (entry.isFile()) {
        if (entry.name.startsWith("~$")) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (SUPPORTED_EXTS.has(ext)) {
          out.push(path.join(dir, entry.name));
        }
      }
    }
  };
  walk(abs);
  return out.sort();
}

function parseZipArchive(buf, { maxInputBytes = MAX_DOCX_BYTES } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error("Invalid .docx archive (file is empty or truncated).");
  }
  if (buf.length > maxInputBytes) {
    throw new Error(`.docx file exceeds safety size limit (${Math.round(maxInputBytes / (1024 * 1024))} MB).`);
  }
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    throw new Error(
      "Encrypted or legacy binary Word file detected; remove password protection or save as an unencrypted .docx."
    );
  }

  // Locate End of Central Directory (EOCD) record from end of buffer (max 64 KB comment)
  const minPos = Math.max(0, buf.length - 65557);
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        eocdPos = i;
        break;
      }
    }
  }
  if (eocdPos === -1) {
    throw new Error("Invalid .docx archive (ZIP End of Central Directory record not found).");
  }

  const entryCount = buf.readUInt16LE(eocdPos + 10);
  const cdSize = buf.readUInt32LE(eocdPos + 12);
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  if (entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error("Unsupported ZIP64 .docx archive.");
  }
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error(`.docx archive exceeds maximum safe entry count (${MAX_ZIP_ENTRIES}).`);
  }
  if (cdOffset + cdSize > eocdPos) {
    throw new Error("Corrupted .docx archive (ZIP Central Directory out of bounds).");
  }

  const entries = new Map();
  let pos = cdOffset;
  for (let n = 0; n < entryCount; n++) {
    if (pos + 46 > cdOffset + cdSize || buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error("Corrupted .docx archive (invalid ZIP Central Directory entry).");
    }
    const flags = buf.readUInt16LE(pos + 8);
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const uncompSize = buf.readUInt32LE(pos + 24);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localHeaderOffset = buf.readUInt32LE(pos + 42);
    const nameEnd = pos + 46 + nameLen;
    if (nameEnd + extraLen + commentLen > cdOffset + cdSize) {
      throw new Error("Corrupted .docx archive (ZIP entry metadata truncated).");
    }
    const entryName = buf
      .subarray(pos + 46, nameEnd)
      .toString("utf8")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .toLowerCase();
    pos = nameEnd + extraLen + commentLen;
    if (!entries.has(entryName)) {
      entries.set(entryName, { flags, method, compSize, uncompSize, localHeaderOffset });
    }
  }
  return entries;
}

function readZipEntryFromIndex(buf, entries, targetName, maxOutputBytes = MAX_DOCX_XML_BYTES) {
  const wanted = targetName.replace(/^\/+/, "").toLowerCase();
  const meta = entries.get(wanted);
  if (!meta) return null;
  const { flags, method, compSize, uncompSize, localHeaderOffset } = meta;

  if ((flags & 1) !== 0) {
    throw new Error("Encrypted .docx archive is not supported; remove password protection first.");
  }
  if (uncompSize > maxOutputBytes) {
    throw new Error(`Decompressed .docx XML exceeds safety limit (${Math.round(maxOutputBytes / (1024 * 1024))} MB).`);
  }
  if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
    throw new Error("Corrupted .docx archive (invalid ZIP local file header).");
  }
  const lhNameLen = buf.readUInt16LE(localHeaderOffset + 26);
  const lhExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
  if (dataStart + compSize > buf.length) {
    throw new Error("Corrupted .docx archive (compressed entry data truncated).");
  }
  const compData = buf.subarray(dataStart, dataStart + compSize);
  if (method === 0) {
    if (compData.length > maxOutputBytes) {
      throw new Error(`Decompressed .docx XML exceeds safety limit (${Math.round(maxOutputBytes / (1024 * 1024))} MB).`);
    }
    return compData;
  }
  if (method === 8) {
    try {
      return zlib.inflateRawSync(compData, { maxOutputLength: maxOutputBytes });
    } catch (err) {
      if (err && (err.code === "ERR_BUFFER_TOO_LARGE" || /maxOutputLength/i.test(String(err.message)))) {
        throw new Error(
          `Decompressed .docx XML exceeds safety limit (${Math.round(maxOutputBytes / (1024 * 1024))} MB; possible ZIP bomb).`
        );
      }
      throw new Error(`Failed to decompress .docx entry "${targetName}": ${err.message}`);
    }
  }
  throw new Error(`Unsupported ZIP compression method (${method}) in .docx archive.`);
}

function extractZipEntry(buf, targetName, { maxInputBytes = MAX_DOCX_BYTES, maxOutputBytes = MAX_DOCX_XML_BYTES } = {}) {
  const entries = parseZipArchive(buf, { maxInputBytes });
  return readZipEntryFromIndex(buf, entries, targetName, maxOutputBytes);
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function findNextValidTag(xml, lowerXml, openPrefix, fromPos) {
  let pos = fromPos;
  const pLen = openPrefix.length;
  while (pos < xml.length) {
    const idx = lowerXml.indexOf(openPrefix, pos);
    if (idx === -1) return -1;
    const ch = xml[idx + pLen];
    if (ch === ">" || ch === "/" || ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      return idx;
    }
    pos = idx + pLen;
  }
  return -1;
}

function extractSingleBalancedElement(xml, lowerXml, startIdx, tagName) {
  const openPrefix = `<${tagName.toLowerCase()}`;
  const closeToken = `</${tagName.toLowerCase()}>`;
  const openEnd = xml.indexOf(">", startIdx);
  if (openEnd === -1) return null;
  if (xml[openEnd - 1] === "/") {
    return { start: startIdx, end: openEnd + 1, inner: "" };
  }
  let depth = 1;
  let scan = openEnd + 1;
  while (scan < xml.length && depth > 0) {
    const nOpen = findNextValidTag(xml, lowerXml, openPrefix, scan);
    const nClose = lowerXml.indexOf(closeToken, scan);
    if (nClose === -1) {
      scan = xml.length;
      break;
    }
    if (nOpen !== -1 && nOpen < nClose) {
      const gt = xml.indexOf(">", nOpen);
      if (gt === -1) {
        scan = xml.length;
        break;
      }
      if (xml[gt - 1] !== "/") depth += 1;
      scan = gt + 1;
    } else {
      depth -= 1;
      scan = nClose + closeToken.length;
    }
  }
  const innerEnd = Math.max(openEnd + 1, scan - closeToken.length);
  return { start: startIdx, end: scan, inner: xml.slice(openEnd + 1, innerEnd) };
}

function stripXmlBalancedBlocks(xml, tagNames) {
  let out = xml;
  for (const tag of tagNames) {
    const openPrefix = `<${tag.toLowerCase()}`;
    const lowerOut = out.toLowerCase();
    let result = "";
    let cursor = 0;
    while (cursor < out.length) {
      const idx = findNextValidTag(out, lowerOut, openPrefix, cursor);
      if (idx === -1) break;
      result += out.slice(cursor, idx);
      const elem = extractSingleBalancedElement(out, lowerOut, idx, tag);
      if (!elem) {
        cursor = out.length;
        break;
      }
      cursor = elem.end;
    }
    result += out.slice(cursor);
    out = result;
  }
  return out;
}

function inferStyleRole(styleName) {
  const s = String(styleName || "").trim();
  if (!s) return null;
  const hm =
    s.match(/^(?:heading|judul|bab|head)\s*[-_]?\s*([1-6])$/i) ||
    s.match(/^h([1-6])$/i);
  if (hm) return { headingLevel: Number.parseInt(hm[1], 10), isQuote: false };
  if (/^(?:title|judul)$/i.test(s)) return { headingLevel: 1, isQuote: false };
  if (/(?:^|\b)(?:quote|blockquote|intense\s*quote|block\s*text|kutipan)(?:\b|$)/i.test(s)) {
    return { headingLevel: 0, isQuote: true };
  }
  return null;
}

function parseDocxStylesMap(stylesXml) {
  const map = new Map();
  if (!stylesXml) return map;
  const styleRe = /<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/gi;
  let m;
  while ((m = styleRe.exec(stylesXml)) !== null) {
    const idMatch = m[1].match(/\bw:styleId="([^"]+)"/i);
    if (!idMatch) continue;
    const styleId = decodeXmlEntities(idMatch[1]).toLowerCase();
    const inner = m[2];
    const nameMatch = inner.match(/<w:name\b[^>]*\bw:val="([^"]+)"/i);
    const basedOnMatch = inner.match(/<w:basedOn\b[^>]*\bw:val="([^"]+)"/i);
    const outlineMatch = inner.match(/<w:outlineLvl\b[^>]*\bw:val="([0-5])"/i);
    let role =
      inferStyleRole(nameMatch ? decodeXmlEntities(nameMatch[1]) : "") ||
      inferStyleRole(idMatch[1]) ||
      inferStyleRole(basedOnMatch ? decodeXmlEntities(basedOnMatch[1]) : "");
    if (!role && outlineMatch) {
      role = { headingLevel: Number.parseInt(outlineMatch[1], 10) + 1, isQuote: false };
    }
    if (role) map.set(styleId, role);
  }
  return map;
}

function extractBalancedElements(xml, tagName) {
  const items = [];
  const lowerXml = xml.toLowerCase();
  const openPrefix = `<${tagName.toLowerCase()}`;
  let pos = 0;
  while (pos < xml.length) {
    const start = findNextValidTag(xml, lowerXml, openPrefix, pos);
    if (start === -1) break;
    const elem = extractSingleBalancedElement(xml, lowerXml, start, tagName);
    if (!elem) break;
    items.push(elem);
    pos = elem.end;
  }
  return items;
}

function extractParagraphInfo(pInner, styleMap, { singleLine = false } = {}) {
  let headingLevel = 0;
  let isQuote = false;
  const pPrMatch = pInner.match(/^\s*<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
  if (pPrMatch) {
    const pPr = pPrMatch[1];
    const styleMatch = pPr.match(/<w:pStyle\b[^>]*\bw:val="([^"]+)"/i);
    if (styleMatch) {
      const rawStyle = decodeXmlEntities(styleMatch[1]);
      const role = styleMap.get(rawStyle.toLowerCase()) || inferStyleRole(rawStyle);
      if (role) {
        headingLevel = role.headingLevel;
        isQuote = role.isQuote;
      }
    }
    if (headingLevel === 0) {
      const outlineMatch = pPr.match(/<w:outlineLvl\b[^>]*\bw:val="([0-5])"/i);
      if (outlineMatch) headingLevel = Number.parseInt(outlineMatch[1], 10) + 1;
    }
  }

  let text = "";
  const tokenRe =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/?>|<\/w:p>|<\/?w:txbxContent\b[^>]*>/gi;
  let tm;
  while ((tm = tokenRe.exec(pInner)) !== null) {
    if (tm[1] !== undefined) {
      text += decodeXmlEntities(tm[1]);
    } else if (tm[2] !== undefined) {
      const kind = tm[2].toLowerCase();
      if (kind === "tab") text += " ";
      else if (kind === "nobreakhyphen") text += "-";
      else text += singleLine ? " " : "\n";
    } else if (text.length > 0 && !text.endsWith("\n") && !text.endsWith(" ")) {
      text += singleLine ? " " : "\n";
    }
  }
  return { text, headingLevel, isQuote };
}

function convertDocxXmlToText(docXml, stylesXml = "") {
  const styleMap = parseDocxStylesMap(stylesXml);
  const bodyMatch = docXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i);
  let body = bodyMatch ? bodyMatch[1] : docXml;
  body = body.replace(/<!--[\s\S]*?-->/g, "");
  body = stripXmlBalancedBlocks(body, ["w:del", "w:delText", "w:instrText", "w:fldData", "mc:Fallback"]);

  // Walk top-level <w:p> and <w:tbl> blocks in document order
  const lines = [];
  const lowerBody = body.toLowerCase();
  let pos = 0;

  while (pos < body.length) {
    const nextP = findNextValidTag(body, lowerBody, "<w:p", pos);
    const nextTbl = findNextValidTag(body, lowerBody, "<w:tbl", pos);
    if (nextP === -1 && nextTbl === -1) break;

    const chosen =
      nextP !== -1 && (nextTbl === -1 || nextP < nextTbl)
        ? { tag: "w:p", idx: nextP }
        : { tag: "w:tbl", idx: nextTbl };

    const elem = extractSingleBalancedElement(body, lowerBody, chosen.idx, chosen.tag);
    if (!elem) break;
    pos = elem.end;

    if (chosen.tag === "w:p") {
      const info = extractParagraphInfo(elem.inner, styleMap, { singleLine: false });
      const trimmed = info.text.trim();
      if (!trimmed) {
        if (lines.length > 0 && lines[lines.length - 1] !== "") lines.push("");
        continue;
      }
      if (info.headingLevel > 0) {
        const cleanHead = trimmed.replace(/\s+/g, " ");
        lines.push(`${"#".repeat(Math.min(6, info.headingLevel))} ${cleanHead}`);
        lines.push("");
      } else if (info.isQuote) {
        for (const sub of trimmed.split(/\r?\n/)) {
          const s = sub.trim();
          if (s) lines.push(`> ${s}`);
        }
        lines.push("");
      } else {
        for (const sub of info.text.split(/\r?\n/)) {
          lines.push(sub.trim());
        }
        lines.push("");
      }
    } else {
      const rows = extractBalancedElements(elem.inner, "w:tr");
      let emittedRow = false;
      for (const row of rows) {
        const cells = extractBalancedElements(row.inner, "w:tc").map((cell) => {
          const cellParas = extractBalancedElements(cell.inner, "w:p")
            .map((p) => extractParagraphInfo(p.inner, styleMap, { singleLine: true }).text.replace(/\s+/g, " ").trim())
            .filter(Boolean);
          return cellParas.join(" ").replace(/\|/g, "/");
        });
        if (cells.some((c) => c.length > 0)) {
          lines.push(`| ${cells.join(" | ")} |`);
          emittedRow = true;
        }
      }
      if (emittedRow) lines.push("");
    }
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

function stripDocxNoteSeparators(xml) {
  let out = xml;
  for (const tag of ["w:footnote", "w:endnote"]) {
    const openPrefix = `<${tag}`;
    const lowerOut = out.toLowerCase();
    let result = "";
    let cursor = 0;
    while (cursor < out.length) {
      const idx = findNextValidTag(out, lowerOut, openPrefix, cursor);
      if (idx === -1) break;
      const openEnd = out.indexOf(">", idx);
      if (openEnd === -1) break;
      const openTag = out.slice(idx, openEnd + 1);
      if (/\bw:type\s*=\s*["'](?:separator|continuationSeparator|continuationNotice)["']/i.test(openTag)) {
        const elem = extractSingleBalancedElement(out, lowerOut, idx, tag);
        if (!elem) break;
        result += out.slice(cursor, idx);
        cursor = elem.end;
      } else {
        result += out.slice(cursor, openEnd + 1);
        cursor = openEnd + 1;
      }
    }
    result += out.slice(cursor);
    out = result;
  }
  return out;
}

function normalizeWordZipTarget(rawTarget) {
  let t = String(rawTarget || "").trim().replace(/\\/g, "/");
  if (!t || /^[a-z]+:/i.test(t)) return null;
  t = t.startsWith("/") ? t.replace(/^\/+/, "") : `word/${t}`;
  const segments = [];
  for (const seg of t.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") return null;
    segments.push(seg);
  }
  if (segments.length < 2 || segments[0].toLowerCase() !== "word") return null;
  const normalized = segments.join("/");
  if (!/\.xml$/i.test(normalized)) return null;
  return normalized;
}

function collectDocxSidePartTargets(relsXml) {
  const targets = new Map([
    ["word/footnotes.xml", "word/footnotes.xml"],
    ["word/endnotes.xml", "word/endnotes.xml"],
  ]);
  if (relsXml) {
    for (const m of relsXml.matchAll(/<Relationship\b([^>]*)>/gi)) {
      const attrs = m[1];
      if (/\bTargetMode\s*=\s*["']External["']/i.test(attrs)) continue;
      const targetMatch = attrs.match(/\bTarget\s*=\s*["']([^"']+)["']/i);
      if (!targetMatch) continue;
      const typeMatch = attrs.match(/\bType\s*=\s*["']([^"']+)["']/i);
      const isSideType = Boolean(typeMatch && /\/(?:header|footer|footnotes|endnotes)$/i.test(typeMatch[1].trim()));
      const normalized = normalizeWordZipTarget(targetMatch[1]);
      if (!normalized) continue;
      const baseName = normalized.slice(normalized.lastIndexOf("/") + 1);
      const isSideName = /^(?:header|footer|footnotes|endnotes)\d*\.xml$/i.test(baseName);
      if (isSideType || isSideName) {
        const key = normalized.toLowerCase();
        if (!targets.has(key)) targets.set(key, normalized);
      }
    }
  }
  return [...targets.values()].sort();
}

// Single-pass .docx extractor sharing one cumulative decompressed XML budget across body and side parts.
function extractDocxParts(buffer, options = {}) {
  const maxInputBytes = options.maxInputBytes ?? MAX_DOCX_BYTES;
  const maxTotalXmlBytes = options.maxOutputBytes ?? MAX_DOCX_XML_BYTES;
  const maxSideParts = options.maxSideParts ?? MAX_DOCX_SIDE_PARTS;
  const entries = parseZipArchive(buffer, { maxInputBytes });
  let remainingXmlBytes = maxTotalXmlBytes;

  const takeEntry = (entryPath) => {
    if (remainingXmlBytes <= 0) {
      throw new Error(
        `Decompressed .docx XML exceeds safety limit (${Math.round(maxTotalXmlBytes / (1024 * 1024))} MB cumulative; possible ZIP bomb).`
      );
    }
    const out = readZipEntryFromIndex(buffer, entries, entryPath, remainingXmlBytes);
    if (out) {
      remainingXmlBytes -= out.length;
    }
    return out;
  };

  const docBuf = takeEntry("word/document.xml");
  if (!docBuf) {
    throw new Error("Invalid .docx archive (missing word/document.xml).");
  }
  const wantIdentity = Boolean(options.blindCheck);
  const docXml = docBuf.toString("utf8");
  let hasAuthor = wantIdentity ? hasNonAnonymousXmlAuthor(docXml) : false;

  const stylesBuf = takeEntry("word/styles.xml");
  const stylesXml = stylesBuf ? stylesBuf.toString("utf8") : "";
  const bodyText = convertDocxXmlToText(docXml, stylesXml);

  const relsBuf = takeEntry("word/_rels/document.xml.rels");
  const relsXml = relsBuf ? relsBuf.toString("utf8") : "";
  const sideTargets = collectDocxSidePartTargets(relsXml);
  if (sideTargets.length > maxSideParts) {
    throw new Error(`.docx archive exceeds maximum safe side-part count (${maxSideParts}).`);
  }

  const sideParts = [];
  for (const target of sideTargets) {
    const partBuf = takeEntry(target);
    if (!partBuf) continue;
    const partXml = partBuf.toString("utf8");
    if (wantIdentity && !hasAuthor && hasNonAnonymousXmlAuthor(partXml)) {
      hasAuthor = true;
    }
    const rawXml = stripDocxNoteSeparators(partXml);
    const text = convertDocxXmlToText(rawXml, stylesXml);
    if (text.trim()) {
      const label = target.replace(/^word\//i, "").replace(/\.xml$/i, "");
      sideParts.push({ name: label, text });
    }
  }

  let coreMeta = null;
  let identity = null;
  if (wantIdentity) {
    const coreBuf = takeEntry("docProps/core.xml");
    coreMeta = coreBuf ? parseDocxCoreMetadata(coreBuf.toString("utf8")) : null;
    if (!hasAuthor) {
      const commentsBuf = takeEntry("word/comments.xml");
      if (commentsBuf && hasNonAnonymousXmlAuthor(commentsBuf.toString("utf8"))) {
        hasAuthor = true;
      }
    }
    const appBuf = takeEntry("docProps/app.xml");
    const appFields = appBuf ? parseDocxAppIdentity(appBuf.toString("utf8")) : [];
    identity = { hasAuthor, appFields };
  }

  return { bodyText, sideParts, coreMeta, identity };
}

function extractDocxText(buffer, options = {}) {
  return extractDocxParts(buffer, options).bodyText;
}

function readManuscriptParts(filePath, ext, options = {}) {
  if (ext === ".docx") {
    const st = fs.statSync(filePath);
    if (st.size > MAX_DOCX_BYTES) {
      throw new Error(
        `.docx file exceeds safety size limit (${Math.round(MAX_DOCX_BYTES / (1024 * 1024))} MB): ${path.basename(filePath)}`
      );
    }
    return extractDocxParts(fs.readFileSync(filePath), { blindCheck: Boolean(options.blindCheck) });
  }
  return { bodyText: fs.readFileSync(filePath, "utf8"), sideParts: [], coreMeta: null, identity: null };
}

function readManuscriptText(filePath, ext) {
  return readManuscriptParts(filePath, ext).bodyText;
}

function detectYamlFrontmatterEnd(lines) {
  if (lines.length < 2 || lines[0].trim() !== "---") return -1;
  const maxScan = Math.min(lines.length, 60);
  for (let i = 1; i < maxScan; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === "---" || trimmed === "...") {
      return i;
    }
  }
  return -1;
}

function cleanTexAbstract(raw) {
  let cleaned = raw
    .split(/\r?\n/)
    .map((l) => stripTexComment(l))
    .join("\n");

  // Strip non-prose commands and their arguments
  cleaned = cleaned.replace(
    /\\(?:cite[a-zA-Z]*|label|ref|eqref|autoref|cref|Cref|pageref|nameref|vspace|hspace|index|phantom)\*?(?:\[[^\]]*\])*\{[^}]*\}/g,
    ""
  );

  // Iteratively unwrap inline formatting macros while preserving inner words
  const unwrapRe =
    /\\(?:textit|textbf|emph|underline|textrm|textsf|texttt|textsc|text|mathrm|mathbf|mathit|mbox|textsuperscript|textsubscript)\*?\{([^{}]*)\}/g;
  for (let pass = 0; pass < 6; pass++) {
    const next = cleaned.replace(unwrapRe, "$1");
    if (next === cleaned) break;
    cleaned = next;
  }

  cleaned = cleaned
    .replace(/\\([%&_#$])/g, "$1")
    .replace(/~/g, " ")
    .replace(/\\[a-zA-Z]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/[{}]/g, " ")
    .trim();

  return cleaned;
}

function getActiveLines(text, isTex) {
  const lines = text.split(/\r?\n/);
  const out = [];
  if (isTex) {
    let verbatimEnv = null;
    for (const line of lines) {
      if (verbatimEnv) {
        out.push("");
        const endRe = new RegExp(`\\\\end\\{${escapeRegExp(verbatimEnv)}\\}`);
        if (endRe.test(line)) verbatimEnv = null;
        continue;
      }
      const active = stripTexComment(line);
      const vm = active.match(PATTERNS.TEX_VERBATIM_START);
      if (vm) {
        const endRe = new RegExp(`\\\\end\\{${escapeRegExp(vm[1])}\\}`);
        if (!endRe.test(active)) verbatimEnv = vm[1];
        out.push("");
        continue;
      }
      out.push(active);
    }
    return out;
  }

  const fmEnd = detectYamlFrontmatterEnd(lines);
  let inCodeFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i <= fmEnd) {
      out.push("");
      continue;
    }
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      out.push("");
      continue;
    }
    out.push(inCodeFence ? "" : line);
  }
  return out;
}

function extractListingLabels(lines) {
  const defs = [];
  for (let i = 0; i < lines.length; i++) {
    const active = stripTexComment(lines[i]);
    const startMatch = active.match(/\\(?:begin\{(?:lstlisting|minted)\}|lstinputlisting\b)/);
    if (!startMatch) continue;

    let cursorLine = i;
    let cursorCol = startMatch.index + startMatch[0].length;
    let foundBracket = false;
    let optBuf = "";
    let depth = 0;
    const maxLookahead = Math.min(lines.length, i + 25);

    while (cursorLine < maxLookahead) {
      const seg = stripTexComment(lines[cursorLine]);
      for (let c = cursorCol; c < seg.length; c++) {
        const ch = seg[c];
        if (!foundBracket) {
          if (/\s/.test(ch)) continue;
          if (ch === "[") {
            foundBracket = true;
            depth = 1;
            continue;
          }
          cursorLine = maxLookahead;
          break;
        }
        if (ch === "[") {
          depth += 1;
          optBuf += ch;
        } else if (ch === "]") {
          depth -= 1;
          if (depth === 0) {
            cursorLine = maxLookahead;
            break;
          }
          optBuf += ch;
        } else {
          optBuf += ch;
        }
      }
      cursorLine += 1;
      cursorCol = 0;
    }

    if (optBuf) {
      const lm = optBuf.match(/(?:^|[\s,])label\s*=\s*(?:\{([^}]+)\}|([^\s,\]]+))/);
      const rawLabel = lm ? (lm[1] || lm[2] || "").trim() : "";
      if (rawLabel) defs.push({ label: rawLabel, line: i + 1 });
    }
  }
  return defs;
}

function stripInlineQuotes(line, isTex) {
  let out = isTex
    ? line
    : line.replace(/`[^`]*`/g, (seg) => seg.replace(/["\u201C\u201D]/g, " "));
  out = out.replace(/"[^"\n]*"/g, " ").replace(/\u201C[^\u201D\n]*\u201D/g, " ");
  if (isTex) {
    out = out.replace(/``(?:[^'\n]|'(?!'))*''/g, " ");
  }
  return out;
}

function stripQuotesWithState(line, isTex, inMultilineQuote) {
  let working = isTex
    ? line
    : line.replace(/`[^`]*`/g, (seg) => seg.replace(/["\u201C\u201D]/g, " "));
  let nextState = inMultilineQuote;

  if (nextState) {
    const closeIdx = working.search(/["\u201D]/);
    if (closeIdx === -1) {
      return { text: "", inMultilineQuote: true };
    }
    working = working.slice(closeIdx + 1);
    nextState = false;
  }

  working = stripInlineQuotes(working, isTex);

  if (!isTex) {
    const openMatch = working.match(/(?:^|[\s(\[{])(["\u201C])/);
    if (openMatch) {
      const openIdx = openMatch.index + openMatch[0].length - 1;
      working = working.slice(0, openIdx);
      nextState = true;
    }
  }

  return { text: working, inMultilineQuote: nextState };
}

function stripTexCommandWithGroups(str, cmdRe, braceCount = 1) {
  let out = "";
  let cursor = 0;
  cmdRe.lastIndex = 0;
  let m;
  while ((m = cmdRe.exec(str)) !== null) {
    if (m.index < cursor) continue;
    let idx = m.index + m[0].length;
    idx = skipBracketGroup(str, idx);
    let ok = true;
    for (let g = 0; g < braceCount; g++) {
      const grp = readBraceGroup(str, idx);
      if (!grp) {
        ok = false;
        break;
      }
      idx = grp.nextIdx;
    }
    if (!ok) continue;
    out += str.slice(cursor, m.index) + " ";
    cursor = idx;
    cmdRe.lastIndex = idx;
  }
  out += str.slice(cursor);
  return out;
}

function stripTexHeaderFooterMacros(line) {
  return stripTexCommandWithGroups(
    line,
    /\\(?:[rlc](?:head|foot)|fancyhead|fancyfoot)\*?(?=\s*[\[{])/g,
    1
  );
}

function stripTexTableDashCells(line) {
  let out = line.replace(/\\multicolumn\{[^{}]*\}\{[^{}]*\}\{\s*---\s*\}/g, " ");
  for (let pass = 0; pass < 8; pass++) {
    const next = out.replace(/(^|&)(\s*)---(\s*)(?=&|\\\\|$)/g, "$1$2 $3");
    if (next === out) break;
    out = next;
  }
  return out;
}

function stripCodeAndRefTokens(line, isTex) {
  if (!isTex) {
    return line.replace(/`[^`]*`/g, " ");
  }
  let out = stripTexCommandWithGroups(line, /\\href(?=\s*[\[{])/g, 2);
  out = stripTexCommandWithGroups(
    out,
    /\\(?:texttt|url|path|label|(?:eq|auto|page|name|c|C)?ref|(?:no|auto|paren|text|foot|footfull|full|super|smart)?cite(?:p|t|alp|alt|author|year|yearpar|title|num|url|s)?|parencites|textcites|autocites|footcites)\*?(?=\s*[\[{])/g,
    1
  );
  return out;
}

function stripAssetAndLinkTargets(text, isTex) {
  if (!text) return "";
  if (isTex) {
    let out = stripTexCommandWithGroups(text, /\\(?:import|subimport)\*?(?=\s*[\[{])/g, 2);
    out = stripTexCommandWithGroups(
      out,
      /\\(?:includegraphics|input|include|subfile|bibliography|bibliographystyle|addbibresource|graphicspath)\*?(?=\s*[\[{])/g,
      1
    );
    return out;
  }
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
}

function isTocAbstractValue(raw) {
  const t = String(raw || "").trim();
  if (!t) return true;
  if (/\.{3,}|…{2,}|·{3,}/.test(t)) return true;
  return /^[.\s·…]*[ivxlcdm\d]+[.\s]*$/i.test(t);
}

function parseMdAbstractHeading(rawLine) {
  if (!rawLine || /^\s*(?:[>|]|[-*+]\s|\d+[.)]\s)/.test(rawLine)) return null;
  const trimmed = rawLine.trim();
  if (!trimmed || /\.{3,}|…{2,}|·{3,}/.test(trimmed)) return null;

  // 1. Inline hash abstract: "## Abstrak: teks..." or "## **Abstrak:** teks..."
  const hashInline = trimmed.match(
    /^#{1,6}\s+(?:\*\*|__)?(?:Abstrak|Abstract)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?[ \t]*(\S.*)$/i
  );
  if (hashInline) {
    return isTocAbstractValue(hashInline[1]) ? null : { kind: "inline", inlineText: hashInline[1] };
  }

  // 2. Block hash abstract: "# Abstrak", "## **ABSTRAK**", "#### Abstract:", "# Abstrak (Bahasa Indonesia)"
  if (
    /^#{1,6}\s+(?:\*\*|__)?(?:Abstrak|Abstract)(?:\*\*|__)?(?:\s*:|\s*\([^)]*\)|\s*[/\u2014\u2013-]\s*(?:Abstrak|Abstract|Ringkasan|Summary))?\s*(?:\*\*|__)?\s*:?\s*$/i.test(
      trimmed
    )
  ) {
    return { kind: "block" };
  }

  // 3. Inline bold/bare abstract: "Abstrak: teks...", "**Abstrak:** teks...", "**Abstract**: teks..."
  const bareInline = trimmed.match(
    /^(?:\*\*|__)?(?:Abstrak|Abstract)(?:\*\*|__)?\s*:\s*(?:\*\*|__)?[ \t]*(\S.*)$/i
  );
  if (bareInline) {
    return isTocAbstractValue(bareInline[1]) ? null : { kind: "inline", inlineText: bareInline[1] };
  }

  // 4. Block bold/bare abstract: "ABSTRAK", "ABSTRAK:", "**Abstrak**", "**ABSTRAK:**", "**Abstrak**:"
  if (/^(?:\*\*|__)?(?:Abstrak|Abstract):?(?:\*\*|__)?\s*:?\s*$/i.test(trimmed)) {
    return { kind: "block" };
  }

  return null;
}

function isMdAbstractStopLine(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed) return false;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^(?:\*\*|__|\*)?(?:Kata\s+Kunci|Keywords)\b/i.test(trimmed)) return true;
  if (parseMdAbstractHeading(rawLine) !== null) return true;
  if (/^(?:\*\*|__)?(?:Daftar\s+Isi|Kata\s+Pengantar|Daftar\s+Tabel|Daftar\s+Gambar)(?:\*\*|__)?\s*:?\s*$/i.test(trimmed)) {
    return true;
  }
  if (/^(?:\*\*|__)?(?:Bab\s+[IVX\d]+|Chapter\s+[IVX\d]+|\d+\.?\s+(?:Pendahuluan|Introduction))\b/i.test(trimmed)) {
    return true;
  }
  if (/^(?:\*\*|__)(?:Pendahuluan|Introduction)(?:\*\*|__)\s*$/i.test(trimmed)) return true;
  if (/^(?:PENDAHULUAN|INTRODUCTION)\s*$/.test(trimmed)) return true;
  if (/^[-*_]{3,}\s*$/.test(trimmed)) return true;
  return false;
}

function extractAbstracts(text, isTex, precomputedActiveLines = null) {
  const activeLines = precomputedActiveLines || getActiveLines(text, isTex);
  const activeText = activeLines.join("\n");
  const results = [];

  if (isTex) {
    const envSpans = [];
    const envRe = /\\begin\{(abstract|abstrak)\}([\s\S]*?)\\end\{\1\}/gi;
    let m;
    while ((m = envRe.exec(activeText)) !== null) {
      const line = activeText.slice(0, m.index).split("\n").length;
      envSpans.push([m.index, m.index + m[0].length]);
      results.push({ line, text: cleanTexAbstract(m[2]) });
    }

    const macroRe = /\\([A-Za-z]*[Aa]bstract|abstrak)(?=\s*\{)/g;
    while ((m = macroRe.exec(activeText)) !== null) {
      const insideEnv = envSpans.some(([s, e]) => m.index >= s && m.index < e);
      if (insideEnv) continue;
      const lineStart = activeText.lastIndexOf("\n", m.index - 1) + 1;
      const linePrefix = activeText.slice(lineStart, m.index);
      if (
        /\\(?:(?:re|provide)?newcommand\*?|DeclareRobustCommand\*?)\s*\{?\s*$/.test(linePrefix) ||
        /\\(?:[gex]?def|let)\s*$/.test(linePrefix)
      ) {
        continue;
      }
      const grp = readBraceGroup(activeText, m.index + m[0].length);
      if (!grp) continue;
      const line = activeText.slice(0, m.index).split("\n").length;
      results.push({ line, text: cleanTexAbstract(grp.content) });
      macroRe.lastIndex = grp.nextIdx;
    }

    results.sort((a, b) => a.line - b.line);
    return results;
  }

  for (let i = 0; i < activeLines.length; i++) {
    const hit = parseMdAbstractHeading(activeLines[i]);
    if (!hit) continue;

    const startLine = i + 1;
    const bodyLines = [];
    let j = i + 1;

    if (hit.kind === "inline") {
      bodyLines.push(hit.inlineText);
      while (j < activeLines.length) {
        const nextLine = activeLines[j];
        if (!nextLine.trim() || isMdAbstractStopLine(nextLine)) break;
        bodyLines.push(nextLine);
        j += 1;
      }
    } else {
      while (j < activeLines.length && !activeLines[j].trim()) j += 1;
      if (j >= activeLines.length || isMdAbstractStopLine(activeLines[j])) {
        continue;
      }
      while (j < activeLines.length) {
        const nextLine = activeLines[j];
        if (isMdAbstractStopLine(nextLine)) break;
        bodyLines.push(nextLine);
        j += 1;
      }
    }

    const body = bodyLines
      .join("\n")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_`]/g, "")
      .trim();
    if (body) {
      results.push({ line: startLine, text: body });
    }
    i = j - 1;
  }

  return results;
}

function countWords(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length;
}

function extractPlaceholders(activeLine, isTex, relName, lineNo, placeholders) {
  const re = isTex ? PATTERNS.PLACEHOLDER_BRACKET : PATTERNS.PLACEHOLDER;
  re.lastIndex = 0;
  let pm;
  while ((pm = re.exec(activeLine)) !== null) {
    placeholders.push({ file: relName, line: lineNo, token: pm[0] });
  }
}

function scanNonstandardPlaceholders(unquotedLine, isTex, relName, lineNo, findings) {
  if (!unquotedLine) return;
  const probe = stripCodeAndRefTokens(unquotedLine, isTex)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(PATTERNS.PLACEHOLDER, " ");
  for (const re of PATTERNS.NONSTANDARD_PLACEHOLDER) {
    const m = probe.match(re);
    if (m) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-36",
        severity: "error",
        message: `Unresolved non-standard placeholder "${m[0]}"; use the [DATA-01: ...] convention or fill it in.`,
      });
    }
  }
  for (const tm of probe.matchAll(PATTERNS.TODO_TOKEN)) {
    const tail = probe.slice(tm.index + tm[0].length);
    if (PATTERNS.TODO_SOFTWARE_NOUN.test(tail)) continue;
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-36",
      severity: "error",
      message: `Unresolved non-standard placeholder "${tm[0]}"; use the [DATA-01: ...] convention or fill it in.`,
    });
    break;
  }
  const zwm = probe.match(PATTERNS.ACA_36_ZERO_WIDTH);
  if (zwm) {
    const hex = `U+${zwm[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`;
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-36",
      severity: "error",
      message: `Invisible zero-width character (${hex}) detected; strip hidden copy-paste characters before submission.`,
    });
  }
}

function extractPandocCitations(unquotedLine, relName, lineNo, state) {
  if (!unquotedLine) return;
  const probe = unquotedLine
    .replace(/`[^`]*`|\$[^$]*\$/g, " ")
    .replace(/!?\[[^\[\]]*\]\([^)]*\)/g, " ")
    .replace(/https?:\/\/\S+/g, " ");

  const recordKey = (key, inBrackets = false) => {
    if (PATTERNS.PANDOC_CROSSREF.test(key)) return;
    if (/^NEEDED_/i.test(key)) {
      state.placeholders.push({ file: relName, line: lineNo, token: inBrackets ? `[@${key}]` : `@${key}` });
    } else {
      state.citations.push({ file: relName, line: lineNo, key });
    }
  };

  // 1. Bracketed Pandoc citation groups: [@key], [@a; @b], [-@key], [@NEEDED_01]
  const withoutGroups = probe.replace(PATTERNS.PANDOC_CITE_GROUP, (group) => {
    for (const m of group.matchAll(PATTERNS.PANDOC_CITE_KEY)) {
      if (group[m.index + m[0].length] === "/") continue;
      recordKey(m[1], true);
    }
    return " ";
  });

  // 2. Bare narrative Pandoc citations: @hantu, @smith2024, @NEEDED_01
  for (const m of withoutGroups.matchAll(PATTERNS.PANDOC_BARE_KEY)) {
    const nextCh = withoutGroups[m.index + m[0].length];
    if (nextCh === "/" || nextCh === "(") continue;
    const key = m[1];
    if (key.length < 3) continue;
    if (PATTERNS.PANDOC_CROSSREF.test(key)) continue;
    if (PATTERNS.PANDOC_BARE_TLD.test(key)) continue;
    if (PANDOC_BARE_DENYLIST.has(key.toLowerCase())) continue;
    const prefix = withoutGroups.slice(Math.max(0, m.index - 32), m.index);
    if (PATTERNS.PANDOC_SOCIAL_CTX.test(prefix)) continue;
    recordKey(key, "");
  }
}

function skipParenGroup(str, startIdx) {
  let i = startIdx;
  while (i < str.length && /\s/.test(str[i])) i += 1;
  if (str[i] !== "(") return startIdx;
  let depth = 0;
  for (; i < str.length; i++) {
    if (str[i] === "(") depth += 1;
    else if (str[i] === ")") {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return startIdx;
}

function extractTexCitations(activeLine, relName, lineNo, state) {
  const citeCmdRe =
    /\\((?:no|auto|paren|text|foot|footfull|full|super|smart)?cite(?:p|t|alp|alt|author|year|yearpar|title|num|url|s)?|parencites|textcites|autocites|footcites)\*?(?=\s*[\[(\{])/gi;
  let m;
  while ((m = citeCmdRe.exec(activeLine)) !== null) {
    const cmd = m[1].toLowerCase();
    const isMulticite = cmd.endsWith("s");
    let idx = m.index + m[0].length;

    if (isMulticite) {
      idx = skipParenGroup(activeLine, idx);
      idx = skipParenGroup(activeLine, idx);
      let consumedAny = false;
      for (let guard = 0; guard < 32; guard++) {
        let nextIdx = skipBracketGroup(activeLine, idx);
        nextIdx = skipBracketGroup(activeLine, nextIdx);
        const grp = readBraceGroup(activeLine, nextIdx);
        if (!grp) break;
        consumedAny = true;
        for (const rawKey of grp.content.split(",")) {
          const key = rawKey.trim();
          if (!key) continue;
          if (/^NEEDED_/i.test(key)) {
            state.placeholders.push({ file: relName, line: lineNo, token: `\\${m[1]}{${key}}` });
          } else {
            state.citations.push({ file: relName, line: lineNo, key });
          }
        }
        idx = grp.nextIdx;
      }
      if (consumedAny) continue;
    } else {
      idx = skipBracketGroup(activeLine, idx);
      idx = skipBracketGroup(activeLine, idx);
      const grp = readBraceGroup(activeLine, idx);
      if (!grp) continue;
      const trimmedContent = grp.content.trim();
      if (cmd === "nocite" && trimmedContent === "*") {
        state.hasNociteStar = true;
        continue;
      }
      for (const rawKey of grp.content.split(",")) {
        const key = rawKey.trim();
        if (!key) continue;
        if (/^NEEDED_/i.test(key)) {
          state.placeholders.push({ file: relName, line: lineNo, token: `\\${m[1]}{${key}}` });
        } else {
          state.citations.push({ file: relName, line: lineNo, key });
        }
      }
    }
  }

  for (const bm of activeLine.matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]+)\}/g)) {
    const key = bm[1].trim();
    if (key) state.bibitemKeys.add(key);
  }

  const bibCmdRe = /\\(bibliography|addbibresource)\b/g;
  let bm;
  while ((bm = bibCmdRe.exec(activeLine)) !== null) {
    let idx = bm.index + bm[0].length;
    idx = skipBracketGroup(activeLine, idx);
    const grp = readBraceGroup(activeLine, idx);
    if (!grp) continue;
    for (const rawTarget of grp.content.split(",")) {
      const target = rawTarget.trim();
      if (target) state.bibRefs.push({ sourceFile: relName, target });
    }
  }
}

function parseBibContent(text, relName) {
  const entries = [];
  const len = text.length;
  let i = 0;
  let line = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < len; k++) {
      if (text[i] === "\n") line += 1;
      i += 1;
    }
  };

  while (i < len) {
    const ch = text[i];
    if (ch === "%") {
      while (i < len && text[i] !== "\n") advance();
      continue;
    }
    if (ch !== "@") {
      advance();
      continue;
    }

    const entryLine = line;
    advance(); // skip '@'
    let type = "";
    while (i < len && /[a-zA-Z]/.test(text[i])) {
      type += text[i];
      advance();
    }
    if (!type) continue;

    while (i < len && /\s/.test(text[i])) advance();
    if (i >= len || (text[i] !== "{" && text[i] !== "(")) continue;

    const openDelim = text[i];
    const closeDelim = openDelim === "{" ? "}" : ")";
    advance(); // skip openDelim

    const lowerType = type.toLowerCase();
    const isMeta = lowerType === "string" || lowerType === "preamble" || lowerType === "comment";

    let pendingEntry = null;
    if (!isMeta) {
      let key = "";
      while (i < len && text[i] !== "," && text[i] !== closeDelim && text[i] !== "\n") {
        key += text[i];
        advance();
      }
      const cleanKey = key.trim();
      if (cleanKey && i < len && text[i] === ",") {
        pendingEntry = { key: cleanKey, type: lowerType, year: null, file: relName, line: entryLine };
      }
    }

    const bodyStart = i;
    // Skip rest of balanced entry body
    let depth = 1;
    let inQuotes = false;
    while (i < len && depth > 0) {
      const c = text[i];
      if (c === "\\" && i + 1 < len) {
        advance(2);
        continue;
      }
      if (c === '"' && openDelim === "{" && depth === 1) {
        inQuotes = !inQuotes;
        advance();
        continue;
      }
      if (!inQuotes) {
        if (c === openDelim) depth += 1;
        else if (c === closeDelim) depth -= 1;
      }
      advance();
    }

    if (pendingEntry) {
      const body = text.slice(bodyStart, Math.max(bodyStart, i - 1));
      const ym =
        body.match(/(?:^|[,;\s])year\s*=\s*(?:\{+\s*|"|\s*)(\d{4})\b/i) ||
        body.match(/(?:^|[,;\s])date\s*=\s*(?:\{+\s*|"|\s*)(\d{4})(?:-\d{2}(?:-\d{2})?)?\b/i);
      if (ym) {
        pendingEntry.year = Number.parseInt(ym[1], 10);
      }
      entries.push(pendingEntry);
    }
  }

  return entries;
}

function collectBibFiles(dir) {
  const out = [];
  const walk = (cur) => {
    const dirName = path.basename(cur);
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (IGNORE_DIRS.has(entry.name) || IGNORE_NESTED_DIRS.has(`${dirName}/${entry.name}`)) {
          continue;
        }
        walk(path.join(cur, entry.name));
      } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === ".bib") {
        out.push(path.join(cur, entry.name));
      }
    }
  };
  walk(dir);
  return out.sort();
}

function scanOverleafLinebreakPlaceholderHazard(activeLines, relName, findings) {
  let afterLinebreak = false;
  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const trimmed = activeLines[i].trim();
    if (!trimmed) continue;

    if (afterLinebreak && PATTERNS.ACA_32_OVERLEAF_UNBRACED_PLACEHOLDER.test(trimmed)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-32",
        severity: "error",
        message:
          "Unbraced placeholder immediately after \\\\ in LaTeX; wrap as {[...]} to avoid 'Illegal unit of measure' Overleaf compile errors.",
      });
    } else if (PATTERNS.ACA_32_OVERLEAF_SAMELINE_PLACEHOLDER.test(trimmed)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-32",
        severity: "error",
        message:
          "Unbraced placeholder immediately after \\\\ in LaTeX; wrap as {[...]} to avoid 'Illegal unit of measure' Overleaf compile errors.",
      });
    }

    afterLinebreak = /(?<!\\)(?:\\\\)+\*?\s*$/.test(trimmed);
  }
}

function scanTexStructureLine(activeLine, relName, lineNo, state, activeLines = null, lineIdx = 0) {
  let isHeadingLine = false;
  const sm = activeLine.match(/\\(chapter|section|subsection|subsubsection)\*?\{([^}]+)\}/);
  if (sm) {
    isHeadingLine = true;
    if (sm[1] !== "subsubsection") {
      state.sections.push({ file: relName, line: lineNo, level: sm[1], title: sm[2] });
    }
  }

  if (/\\documentclass\b/.test(activeLine)) {
    state.hasDocumentClass = true;
  }

  extractTexCitations(activeLine, relName, lineNo, state);

  for (const m of activeLine.matchAll(/\\label\{([^}]+)\}/g)) {
    const lbl = m[1];
    state.labels.add(lbl);
    state.labelDefs.push({ file: relName, line: lineNo, label: lbl });
    if (lbl.startsWith("eq:")) {
      state.eqLabels.push({ file: relName, line: lineNo, label: lbl });
    }
  }

  for (const m of activeLine.matchAll(/\\(?:eq|auto|page|name|c|C)?ref\*?\{([^}]+)\}/g)) {
    for (const rawTarget of m[1].split(",")) {
      const target = rawTarget.trim();
      if (target) state.refs.push({ file: relName, line: lineNo, target });
    }
  }

  if (/\\(hline|cline)\b/.test(activeLine)) {
    state.findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-32",
      severity: "warning",
      message: "Use booktabs (\\toprule, \\midrule, \\bottomrule) instead of \\hline or \\cline.",
    });
  }

  const colSpec = activeLines ? extractTableColSpec(activeLines, lineIdx) : extractTableColSpec(activeLine);
  if (colSpec && colSpec.includes("|")) {
    state.findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-32",
      severity: "warning",
      message: "Vertical grid lines '|' are forbidden in booktabs LaTeX tables.",
    });
  }

  return isHeadingLine;
}

function scanMarkdownHeading(activeLine, relName, lineNo, sections) {
  const hm = activeLine.match(/^(#{1,6})\s+(.+)/);
  if (!hm) return false;
  if (hm[1].length <= 3) {
    sections.push({ file: relName, line: lineNo, level: `h${hm[1].length}`, title: hm[2].trim() });
  }
  return true;
}

function scanProseHygieneLine(
  activeLine,
  relName,
  lineNo,
  {
    isTex,
    isHeadingLine,
    inReferences = false,
    isQuoteLine = false,
    isTableRow = false,
    checkIdThesisVoice = false,
    checkIdEyd = false,
    unquotedOverride = null,
  },
  findings
) {
  if (!inReferences) {
    const unquotedLine = isQuoteLine
      ? ""
      : unquotedOverride !== null
        ? unquotedOverride
        : stripInlineQuotes(activeLine, isTex);

    scanNonstandardPlaceholders(unquotedLine, isTex, relName, lineNo, findings);

    const proseProbe = stripCodeAndRefTokens(unquotedLine, isTex).replace(/https?:\/\/\S+/g, " ");

    if (PATTERNS.ACA_36_LLM_CHAT_ARTIFACT.test(proseProbe)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-36",
        severity: "error",
        message: "Leaked LLM chat-assistant artifact detected in manuscript prose; remove before submission.",
      });
    }

    if (
      PATTERNS.ACA_23_COSMIC.test(proseProbe) ||
      PATTERNS.ACA_23_COSMIC_OPENER_LINE.test(proseProbe) ||
      PATTERNS.ACA_23_COSMIC_OPENER_SENT.test(proseProbe) ||
      PATTERNS.ACA_23_AI_CLICHE_PHRASE.test(proseProbe)
    ) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-23",
        severity: "warning",
        message: "Cosmic opener or generic AI filler phrase detected.",
      });
    }

    if (PATTERNS.ACA_23_GENERALIZATION.test(proseProbe)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-23",
        severity: "warning",
        message: "Unsupported universal generalization or overclaiming phrase detected; anchor claims to evidence or citations.",
      });
    }

    const hypeProbe = proseProbe.replace(PATTERNS.ACA_24_TECHNICAL_ALLOWED, " ");
    if (PATTERNS.ACA_24_HYPE.test(hypeProbe)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-24",
        severity: "warning",
        message: "Hyperbolic hype adjective detected.",
      });
    } else if (!isHeadingLine && PATTERNS.ACA_24_SOA.test(hypeProbe) && !PATTERNS.ACA_24_SOA_ALLOWED.test(hypeProbe)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-24",
        severity: "warning",
        message: "Avoid subjective 'state-of-the-art' claim unless anchored to a named benchmark or SoA comparison table.",
      });
    }

    if (checkIdThesisVoice && !isHeadingLine && !isTableRow) {
      const voiceProbe = proseProbe.replace(PATTERNS.ACA_25_PENULIS_ALLOWED, " ");
      const vm = voiceProbe.match(PATTERNS.ACA_25_ID_PRONOUN);
      if (vm) {
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-25",
          severity: "warning",
          message: `First-person pronoun "${vm[1]}" detected in Indonesian thesis prose; use objective-passive voice.`,
        });
      }
    }

    if (checkIdEyd && proseProbe) {
      const eydProbe = stripAssetAndLinkTargets(proseProbe, isTex);
      PATTERNS.ACA_30_EYD_NONSTANDARD.lastIndex = 0;
      const seenEyd = new Set();
      let em;
      while ((em = PATTERNS.ACA_30_EYD_NONSTANDARD.exec(eydProbe)) !== null) {
        const found = em[1];
        const key = found.toLowerCase();
        if (seenEyd.has(key)) continue;
        seenEyd.add(key);
        const expected = EYD_V_REPLACEMENTS[key] || found;
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-30",
          severity: "warning",
          message: `Non-standard Indonesian spelling "${found}" detected; use standard EYD V / KBBI form "${expected}".`,
        });
      }
    }

    const dashProbe = (
      isTex
        ? stripCodeAndRefTokens(stripTexTableDashCells(stripTexHeaderFooterMacros(unquotedLine)), true)
        : stripCodeAndRefTokens(unquotedLine, false)
    ).replace(/https?:\/\/\S+/g, " ");
    if (
      dashProbe.includes("\u2014") ||
      PATTERNS.ACA_26_SPACED_ENDASH.test(dashProbe) ||
      (isTex && dashProbe.includes("---"))
    ) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-26",
        severity: "warning",
        message:
          "Em-dash/en-dash detected (house style; EYD V permits it). Keep it in quotes and source titles; elsewhere rewrite with a comma, colon, or parentheses.",
      });
    }

    if (PATTERNS.ACA_32_STATIC_REF.test(proseProbe)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-32",
        severity: "warning",
        message: "Static positional reference detected; reference tables/figures by explicit number or \\ref{}.",
      });
    }
  }

  if (PATTERNS.ACA_27_EMOJI.test(activeLine)) {
    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-27",
      severity: "warning",
      message: "Decorative emoji or pictograph detected in academic text.",
    });
  }
}

function scanAbstracts(text, isTex, activeLines, relName, findings, options = {}) {
  const minWords = options.abstractMin ?? 150;
  const maxWords = options.abstractMax ?? 250;
  const extracted = extractAbstracts(text, isTex, activeLines);
  const abstracts = [];
  for (const abs of extracted) {
    const wc = countWords(abs.text);
    const inRange = wc >= minWords && wc <= maxWords;
    abstracts.push({
      file: relName,
      line: abs.line,
      words: wc,
      in_range: inRange,
      in_range_150_250: wc >= 150 && wc <= 250,
      expected_range: { min: minWords, max: maxWords },
    });
    if (!inRange) {
      findings.push({
        file: relName,
        line: abs.line,
        rule: "ACA-33",
        severity: "warning",
        message: `Abstract word count is ${wc} (expected ${minWords}–${maxWords} words).`,
      });
    }
  }
  return abstracts;
}

function isNonNarrativeLine(trimmed, isTex) {
  if (!trimmed) return true;
  if (isTex) {
    return /^\\(?:documentclass|usepackage|begin|end|chapter|section|subsection|subsubsection|caption|label|item|centering|includegraphics|bibliography|bibliographystyle|addbibresource|printbibliography|maketitle|tableofcontents|include|input|toprule|midrule|bottomrule)\b/.test(
      trimmed
    );
  }
  return (
    /^#{1,6}\s+/.test(trimmed) ||
    /^\s*(?:[-*+]|\d+[.)])\s+/.test(trimmed) ||
    /^\|/.test(trimmed) ||
    /^>/.test(trimmed) ||
    /^!\[/.test(trimmed) ||
    /^[-*_]{3,}$/.test(trimmed) ||
    /^(?:\*\*|__|\*)?(?:Kata Kunci|Keywords)\b/i.test(trimmed)
  );
}

function scanRepeatedOpeners(activeLines, isTex, relName, findings) {
  let inReferences = false;
  let refHeadingLevel = 0;
  let inTexBibEnv = false;
  let inTexBlockEnv = false;
  let prevOpener = null;
  let inParagraph = false;

  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const activeLine = activeLines[i];
    const trimmed = activeLine.trim();

    if (isTex) {
      if (/\\begin\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = true;
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      if (/\\end\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = false;
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      if (/\\begin\{(?:table\*?|figure\*?|equation\*?|align\*?|itemize|enumerate|quote|quotation|abstract|abstrak)\}/.test(activeLine)) {
        inTexBlockEnv = true;
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      if (/\\end\{(?:table\*?|figure\*?|equation\*?|align\*?|itemize|enumerate|quote|quotation|abstract|abstrak)\}/.test(activeLine)) {
        inTexBlockEnv = false;
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      const sm = activeLine.match(/\\(chapter|section|subsection|subsubsection)\*?\{([^}]+)\}/);
      if (sm) {
        if (sm[1] === "chapter" || sm[1] === "section") {
          inReferences = PATTERNS.REFERENCE_HEADING.test(sm[2].trim());
        }
        prevOpener = null;
        inParagraph = false;
        continue;
      }
    } else {
      const hm = activeLine.match(/^(#{1,6})\s+(.+)/);
      if (REF_LIST_HEADING.test(activeLine)) {
        inReferences = true;
        refHeadingLevel = hm ? hm[1].length : 0;
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      if (inReferences && REF_LIST_END.test(activeLine)) {
        if (!hm || refHeadingLevel === 0 || hm[1].length <= refHeadingLevel) {
          inReferences = false;
          refHeadingLevel = 0;
        }
        prevOpener = null;
        inParagraph = false;
        continue;
      }
      if (hm) {
        if (hm[1].length <= 3) {
          inReferences = PATTERNS.REFERENCE_HEADING.test(hm[2].trim());
          refHeadingLevel = inReferences ? hm[1].length : 0;
        }
        prevOpener = null;
        inParagraph = false;
        continue;
      }
    }

    if (inReferences || inTexBibEnv || inTexBlockEnv) {
      prevOpener = null;
      inParagraph = false;
      continue;
    }

    if (!trimmed) {
      inParagraph = false;
      continue;
    }

    if (isNonNarrativeLine(trimmed, isTex)) {
      prevOpener = null;
      inParagraph = false;
      continue;
    }

    if (!inParagraph) {
      inParagraph = true;
      const cleanStart = trimmed.replace(/^[*_]+/, "");
      const om = cleanStart.match(PATTERNS.ACA_34_TRANSITION_OPENER);
      const opener = om ? om[1].toLowerCase().replace(/\s+/g, " ") : null;
      if (opener && opener === prevOpener) {
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-34",
          severity: "warning",
          message: `Repeated consecutive paragraph transition opener "${om[1]}"; vary discourse connectors.`,
        });
      }
      prevOpener = opener;
    }
  }
}

function normalizeExcessVocabLemma(raw) {
  const w = String(raw || "").toLowerCase();
  if (w.startsWith("delv")) return "delve";
  if (w.startsWith("underscor")) return "underscore";
  if (w.startsWith("meticulous")) return "meticulous";
  if (w.startsWith("showcas")) return "showcase";
  if (w.startsWith("boast")) return "boast";
  if (w.startsWith("realm")) return "realm";
  return w;
}

function scanExcessVocabCluster(activeLines, isTex, relName, findings) {
  let inReferences = false;
  let refHeadingLevel = 0;
  let inTexBibEnv = false;
  let inTexQuoteEnv = false;
  let inMultilineQuote = false;
  const excessVocabHits = new Map();

  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const activeLine = activeLines[i];
    const trimmed = activeLine.trim();

    if (isTex) {
      if (/\\begin\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = true;
        continue;
      }
      if (/\\end\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = false;
        continue;
      }
      if (/\\begin\{(?:quote|quotation)\}/.test(activeLine)) {
        inTexQuoteEnv = true;
        continue;
      }
      if (/\\end\{(?:quote|quotation)\}/.test(activeLine)) {
        inTexQuoteEnv = false;
        continue;
      }
      const sm = activeLine.match(/\\(chapter|section|subsection|subsubsection)\*?\{([^}]+)\}/);
      if (sm) {
        if (sm[1] === "chapter" || sm[1] === "section") {
          inReferences = PATTERNS.REFERENCE_HEADING.test(sm[2].trim());
        }
        continue;
      }
    } else {
      const hm = activeLine.match(/^(#{1,6})\s+(.+)/);
      if (REF_LIST_HEADING.test(activeLine)) {
        inReferences = true;
        refHeadingLevel = hm ? hm[1].length : 0;
        continue;
      }
      if (inReferences && REF_LIST_END.test(activeLine)) {
        if (!hm || refHeadingLevel === 0 || hm[1].length <= refHeadingLevel) {
          inReferences = false;
          refHeadingLevel = 0;
        }
        continue;
      }
      if (hm) {
        if (hm[1].length <= 3) {
          inReferences = PATTERNS.REFERENCE_HEADING.test(hm[2].trim());
          refHeadingLevel = inReferences ? hm[1].length : 0;
        }
        continue;
      }
    }

    if (!trimmed) {
      inMultilineQuote = false;
      continue;
    }
    if (inReferences || inTexBibEnv || inTexQuoteEnv || (!isTex && /^\s*>/.test(activeLine))) {
      continue;
    }

    const q = stripQuotesWithState(activeLine, isTex, inMultilineQuote);
    inMultilineQuote = q.inMultilineQuote;
    const probe = stripAssetAndLinkTargets(
      stripCodeAndRefTokens(q.text, isTex).replace(/https?:\/\/\S+/g, " "),
      isTex
    );
    if (!probe) continue;

    PATTERNS.ACA_34_LLM_EXCESS_VOCAB.lastIndex = 0;
    let evm;
    while ((evm = PATTERNS.ACA_34_LLM_EXCESS_VOCAB.exec(probe)) !== null) {
      const lemma = normalizeExcessVocabLemma(evm[1]);
      if (!excessVocabHits.has(lemma)) excessVocabHits.set(lemma, lineNo);
    }
  }

  if (excessVocabHits.size >= 4) {
    const terms = [...excessVocabHits.keys()].sort();
    const firstLine = Math.min(...excessVocabHits.values());
    findings.push({
      file: relName,
      line: firstLine,
      rule: "ACA-34",
      severity: "warning",
      message: `High cluster of LLM excess-vocabulary markers (${terms.length} distinct terms: ${terms.join(", ")}); revise toward plain, concrete scholarly prose.`,
    });
  }
}

const REF_LIST_HEADING =
  /^\s*(?:#{1,6}\s+)?(?:\*\*|__)?(?:(?:bab\s+[ivx\d]+|[ivx\d]+\.?)\s+)?(?:daftar\s+(?:pustaka|bacaan)|references|bibliography|referensi)(?:\s+(?:and|dan)\s+notes)?(?:\s*:)?(?:\*\*|__)?\s*:?\s*$/i;
const REF_LIST_END =
  /^\s*(?:#{1,6}\s+\S|(?:LAMPIRAN|APPENDIX|BAB\s+[IVX\d]+)\b|(?:\*\*|__)(?:Lampiran|Appendix|Bab\s+[IVX\d]+)\b)/;
const REF_ENTRY_START = /^(?:\s*(?:\[\d+\]|\d+[.)]\s|[-*+]\s)|\p{Lu}[\p{L}'’\-]+,\s)/u;
const GEO_PLACES = new Set([
  // Indonesian provinces & islands (surname-safe)
  "indonesia", "aceh", "sumatera", "sumatra", "riau", "jambi", "bengkulu", "lampung",
  "bangka", "belitung", "banten", "jawa", "java", "jakarta", "yogyakarta", "jogjakarta",
  "bali", "lombok", "sumbawa", "kalimantan", "borneo", "sulawesi", "gorontalo", "maluku", "papua",
  // Major Indonesian cities & regencies
  "bandung", "surabaya", "semarang", "medan", "makassar", "malang", "bogor", "depok",
  "tangerang", "bekasi", "solo", "surakarta", "palembang", "padang", "pekanbaru", "batam",
  "denpasar", "mataram", "kupang", "pontianak", "banjarmasin", "balikpapan", "samarinda",
  "palangkaraya", "tarakan", "manado", "palu", "kendari", "ambon", "ternate", "jayapura",
  "sorong", "merauke", "sleman", "bantul", "cirebon", "kediri", "jember", "sidoarjo",
  "gresik", "banyuwangi", "tasikmalaya", "sukabumi", "cimahi", "garut", "purwokerto",
  "magelang", "salatiga", "kudus", "tegal", "pekalongan", "blitar", "madiun", "pasuruan",
  "probolinggo", "serang", "cilegon", "binjai", "gianyar", "badung", "ubud",
  // Major countries, regions & global conference cities (surname-safe)
  "malaysia", "singapore", "singapura", "thailand", "vietnam", "philippines", "filipina",
  "brunei", "japan", "jepang", "tokyo", "kyoto", "osaka", "korea", "seoul", "china",
  "tiongkok", "beijing", "shanghai", "taiwan", "taipei", "india", "australia", "melbourne",
  "europe", "eropa", "asia", "africa", "afrika", "america", "amerika", "usa",
  "london", "paris", "berlin", "munich", "amsterdam", "zurich", "geneva", "barcelona",
  "vienna", "prague", "toronto", "vancouver", "montreal", "dubai", "istanbul", "moscow",
]);
const NON_AUTHOR_HEAD =
  /^(?:kota|kabupaten|kab|provinsi|prov|wilayah|daerah|kecamatan|kelurahan|desa|pulau|negara|kawasan|dataset|korpus|corpus|model|metode|algoritma|algorithm|framework|library|sistem|aplikasi|platform|software|arsitektur|architecture|protokol|protocol|standar|standard|tabel|gambar|bagan|grafik|table|figure|lampiran|appendix|bab|chapter|section|versi|version|tahap|phase|studi|study|kajian|penelitian|hasil|evaluasi|analisis|pengujian|undang-undang|uu|peraturan|permen|pp|kepmen|pasal|ayat|skala|scale|semester|periode|period|bulan|tahun|year|konferensi|conference|seminar|simposium|symposium|workshop|kurikulum|sensus|survei|survey|program|proyek|project|indeks|index|jawa|sumatera|sumatra|kalimantan|sulawesi|nusa|papua|maluku)$/i;
const NOT_AUTHORS =
  /^(?:januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|january|february|march|may|june|july|august|october|december|tabel|gambar|table|figure|bab|chapter|tahun|year|periode|period|semester|tahap|phase|versi|version|skala|scale|ini|tersebut|this|our|present|current|proposed|study|penelitian|kajian|hasil|metode|model|sistem|dataset|data|evaluasi|analisis|pengujian|pustaka|kasus|nasional|global|undang-undang|peraturan|pasal|ayat|lihat|dikutip|misalnya|dalam|see|cited|compare|utara|selatan|timur|barat|tengah|tenggara|pusat|prisma|consort|strobe|coreq|eyd|kbbi|iso|ieee|acm|python|java|linux|windows|android|tensorflow|pytorch|react|docker)$/i;
const NAME_PARTICLES = new Set(["van", "der", "de", "den", "la", "le", "da", "dos", "del", "al", "el", "bin", "binti"]);
const CITE_PREFIX_SRC =
  "(?:(?:lihat(?:\\s+juga)?|see(?:\\s+also)?|dikutip\\s+dalam|cited\\s+in|dalam|misalnya,?|cf\\.|e\\.g\\.,?|i\\.e\\.,?|compare)\\s+)?";
const CITE_PAGE_SUFFIX_SRC = "(?:(?:,\\s*(?:pp?|hlm|hal|h)\\.|\\s*:)\\s*[\\d\\-–]+)?";
const SURNAME_SRC =
  "(?:(?:van|der|de|den|la|le|da|dos|del|al|el|bin|binti)\\s+){0,2}\\p{Lu}[\\p{L}'’\\-]+";
const PAREN_PART_COMMA = new RegExp(
  `^${CITE_PREFIX_SRC}(\\p{Lu}[^,()\\d]{1,60}?),\\s*((?:19|20)\\d{2}[a-z]?(?:,\\s*(?:19|20)\\d{2}[a-z]?)*)${CITE_PAGE_SUFFIX_SRC}$`,
  "u"
);
const PAREN_PART_NOCOMMA = new RegExp(
  `^${CITE_PREFIX_SRC}(${SURNAME_SRC}(?:\\s+(?:et\\s+al\\.?|dkk\\.?)|\\s+(?:&|dan|and)\\s+${SURNAME_SRC})?)\\s+((?:19|20)\\d{2})[a-z]?${CITE_PAGE_SUFFIX_SRC}$`,
  "u"
);
const NARRATIVE_CITE =
  /(\p{Lu}[\p{L}'’\-]+)(?:\s+(et\s+al\.?|dkk\.?)|\s+(?:&|dan|and)\s+\p{Lu}[\p{L}'’\-]+)?\s+\(((?:19|20)\d{2})[a-z]?(?:[,:][^)]*)?\)/gu;
const PRECEDING_LOCATION_CTX =
  /\b(?:di|ke|dari|kota|kabupaten|kab\.?|provinsi|prov\.?|wilayah|daerah|kecamatan|kelurahan|desa|pulau|negara|kawasan|region|berlokasi\s+di|bertempat\s+di|dilaksanakan\s+di|diselenggarakan\s+di|held\s+in|conducted\s+in|located\s+in|based\s+in|city\s+of|province\s+of)\s*$/i;
const PRECEDING_NARRATIVE_NON_AUTHOR =
  /\b(?:dataset|korpus|corpus|aplikasi|platform|perangkat\s+lunak|software|versi|version|tabel|gambar|bagan|grafik|lampiran|bab|chapter|section|tahap|phase|periode|semester|skala|konferensi|conference|seminar|simposium|symposium|workshop|undang-undang|uu|peraturan|permen|pp|kepmen|pasal|ayat|kurikulum|sensus|survei|survey|indeks|index)\s*$/i;
const NUMERIC_CITE = /(?<![\p{L}\p{N}_\]\\])\[(\d{1,3}(?:\s*[,\-–]\s*\d{1,3}){0,20})\](?![(:\[])/gu;
const NUMERIC_TWO_BOUND = /^(\d{1,3})\s*([,\-–])\s*(\d{1,3})$/;
const STRONG_INTERVAL_CTX =
  /(?:\b(?:skala|rentang|interval|range|scale|likert|ci|kisaran|batas)\s*$|\b\d{1,2}%\s*ci\s*$)/i;
const WEAK_INTERVAL_CTX =
  /\b(?:skor|nilai|score|level|kelas|usia|umur|tahap|bobot|dimensi|rasio|indeks|kadar)\s*$/i;

function stripDiacritics(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isNonAuthorToken(tok) {
  return NOT_AUTHORS.test(tok) || GEO_PLACES.has(tok.toLowerCase());
}

function extractAuthorCandidates(rawAuthor) {
  const primary = String(rawAuthor || "")
    .replace(/\s+(?:et\s+al\.?|dkk\.?)\b.*$/i, "")
    .split(/\s+(?:&|dan|and)\s+/i)[0]
    .trim();
  if (!primary) return [];
  const rawTokens = primary
    .split(/\s+/)
    .map((t) => t.replace(/^[("'’]+|[.,;:)'"]+$/g, ""))
    .filter((t) => t.length >= 2 && /[\p{L}]/u.test(t));
  if (rawTokens.length === 0) return [];
  if (NON_AUTHOR_HEAD.test(rawTokens[0])) return [];
  if (rawTokens.every((t) => isNonAuthorToken(t) || NAME_PARTICLES.has(t.toLowerCase()))) return [];
  const meaningful = rawTokens.filter((t) => !NAME_PARTICLES.has(t.toLowerCase()) && !isNonAuthorToken(t));
  if (meaningful.length === 0) return [];
  if (meaningful.length === 1) return [meaningful[0]];
  // Prefer last meaningful token (handles "Siti Rahmawati" & "Van der Meer"), plus first token (corporate / inverted names)
  const last = meaningful[meaningful.length - 1];
  const first = meaningful[0];
  return last.toLowerCase() === first.toLowerCase() ? [last] : [last, first];
}

function extractProseCitations(line, relName, lineNo, out) {
  if (!line) return;
  const probe = line.replace(/`[^`]*`|\$[^$]*\$|https?:\/\/\S+/g, " ");
  const add = (cite) => out.push({ file: relName, line: lineNo, ...cite });
  const addAuthorYear = (author, year, severity) => {
    const candidates = extractAuthorCandidates(author);
    if (candidates.length === 0) return;
    add({ kind: "author-year", surname: candidates[0], candidates, year, severity });
  };
  for (const group of probe.matchAll(/\(([^()]*)\)/g)) {
    const beforeParen = probe.slice(Math.max(0, group.index - 36), group.index);
    const isLocationParen = PRECEDING_LOCATION_CTX.test(beforeParen);
    for (const part of group[1].split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const mc = trimmed.match(PAREN_PART_COMMA);
      if (mc) {
        if (isLocationParen && !/(?:et\s+al\.?|dkk\.?|&|\bdan\b|\band\b)/i.test(mc[1])) continue;
        const years = mc[2].match(/(?:19|20)\d{2}/g) || [];
        for (const yr of years) addAuthorYear(mc[1], yr, "error");
        continue;
      }
      const mn = trimmed.match(PAREN_PART_NOCOMMA);
      if (mn) {
        if (isLocationParen && !/(?:et\s+al\.?|dkk\.?|&|\bdan\b|\band\b)/i.test(mn[1])) continue;
        addAuthorYear(mn[1], mn[2], "error");
      }
    }
  }
  for (const m of probe.matchAll(NARRATIVE_CITE)) {
    const before = probe.slice(Math.max(0, m.index - 40), m.index);
    const hasMultiAuthorMarker = Boolean(m[2]) || /\s+(?:&|dan|and)\s+/i.test(m[0]);
    if (!hasMultiAuthorMarker) {
      if (PRECEDING_LOCATION_CTX.test(before) || PRECEDING_NARRATIVE_NON_AUTHOR.test(before)) continue;
    }
    addAuthorYear(m[1], m[3], "warning");
  }
  for (const m of probe.matchAll(NUMERIC_CITE)) {
    const twoBound = m[1].match(NUMERIC_TWO_BOUND);
    if (twoBound) {
      const prefix = probe.slice(Math.max(0, m.index - 28), m.index);
      const from = Number.parseInt(twoBound[1], 10);
      const sep = twoBound[2];
      if (STRONG_INTERVAL_CTX.test(prefix)) continue;
      if (WEAK_INTERVAL_CTX.test(prefix) && (sep !== "," || from <= 1)) continue;
    }
    const numbers = [];
    let valid = true;
    for (const piece of m[1].split(",")) {
      const parts = piece.split(/[\-–]/).map((n) => Number.parseInt(n.trim(), 10));
      if (parts.length > 2 || parts.some((n) => Number.isNaN(n))) {
        valid = false;
        break;
      }
      const from = parts[0];
      const to = parts.length === 2 ? parts[1] : from;
      if (to < from || to - from > 50) continue;
      for (let n = from; n <= to; n++) numbers.push(n);
    }
    if (!valid || numbers.length === 0 || numbers.includes(0)) continue;
    for (const number of numbers) add({ kind: "numeric", number, severity: "error" });
  }
}

function checkReferenceParity(agg, options) {
  const { refLines, proseCites } = agg;
  const report = (c, message) =>
    agg.findings.push({ file: c.file, line: c.line, rule: "ACA-33", severity: c.severity, message });
  const label = (c) => (c.kind === "numeric" ? `[${c.number}]` : `${c.surname} (${c.year})`);

  const nonEmptyRefLines = refLines.filter((r) => r.text.trim().length > 0);
  if (nonEmptyRefLines.length === 0) {
    // A chapter file often has no list of its own, so this only blocks the final gate.
    if (options.final) {
      for (const c of proseCites) {
        report(c, `In-text citation ${label(c)} cannot be verified: no reference list found in the scan scope.`);
      }
    }
    return;
  }

  const numbers = new Set();
  for (const r of nonEmptyRefLines) {
    const m = r.text.match(/^\s*(?:[-*+]\s+)?(?:\[(\d{1,3})\]|(\d{1,3})[.)]\s)/);
    if (m) numbers.add(Number.parseInt(m[1] || m[2], 10));
  }

  const windows = [];
  for (let i = 0; i < refLines.length; i++) {
    const r = refLines[i];
    if (!r.text.trim()) continue;
    let text = r.text;
    for (let j = i + 1; j <= i + 5 && j < refLines.length; j++) {
      if (refLines[j].file !== r.file || !refLines[j].text.trim() || REF_ENTRY_START.test(refLines[j].text)) {
        break;
      }
      text += " " + refLines[j].text;
    }
    windows.push({ firstNorm: stripDiacritics(r.text), text });
  }

  const authorYearCache = new Map();
  for (const c of proseCites) {
    if (c.kind === "numeric") {
      if (!numbers.has(c.number)) {
        report(c, `In-text citation ${label(c)} has no matching entry in the reference list.`);
      }
      continue;
    }
    const candidates = c.candidates && c.candidates.length > 0 ? c.candidates : [c.surname];
    const normCandidates = candidates.map((x) => stripDiacritics(x));
    const cacheKey = `${normCandidates.map((x) => x.toLowerCase()).join("|")}::${c.year}`;
    let matched = authorYearCache.get(cacheKey);
    if (matched === undefined) {
      const nameRes = normCandidates.map((cand) => new RegExp(`(?<![\\p{L}])${escapeRegExp(cand)}(?![\\p{L}])`, "iu"));
      const yearRe = new RegExp(`(?<!\\d)${c.year}(?!\\d)`);
      matched = windows.some((w) => yearRe.test(w.text) && nameRes.some((nr) => nr.test(w.firstNorm)));
      authorYearCache.set(cacheKey, matched);
    }
    if (!matched) {
      report(c, `In-text citation ${label(c)} has no matching entry in the reference list.`);
    }
  }
}

function scanText(text, relName, ext, options = {}) {
  const isTex = ext === ".tex";
  const rawLines = text.split(/\r?\n/);
  const activeLines = getActiveLines(text, isTex);
  const checkIdThesisVoice = options.lang === "id" && options.venue === "thesis";
  const checkIdEyd = options.lang === "id";
  const listingLabelDefs = isTex ? extractListingLabels(rawLines) : [];
  const state = {
    placeholders: [],
    findings: [],
    labels: new Set(listingLabelDefs.map((d) => d.label)),
    labelDefs: listingLabelDefs.map((d) => ({ file: relName, line: d.line, label: d.label })),
    refs: [],
    citations: [],
    bibitemKeys: new Set(),
    bibRefs: [],
    refLines: [],
    proseCites: [],
    hasNociteStar: false,
    hasDocumentClass: false,
    sections: [],
    eqLabels: [],
    footnoteRefs: [],
    footnoteDefs: [],
  };

  let inRefList = false;
  let refHeadingLevel = 0;
  let inReferences = false;
  let inTexBibEnv = false;
  let inTexQuoteEnv = false;
  let inMultilineQuote = false;

  for (let i = 0; i < activeLines.length; i++) {
    const lineNo = i + 1;
    const activeLine = activeLines[i];
    if (!activeLine || !activeLine.trim()) {
      inMultilineQuote = false;
      if (!isTex && inRefList) {
        state.refLines.push({ file: relName, text: "" });
      }
      continue;
    }

    extractPlaceholders(activeLine, isTex, relName, lineNo, state.placeholders);
    const prevSecCount = state.sections.length;
    const isHeadingLine = isTex
      ? scanTexStructureLine(activeLine, relName, lineNo, state, activeLines, i)
      : scanMarkdownHeading(activeLine, relName, lineNo, state.sections);

    if (isHeadingLine) {
      inMultilineQuote = false;
    }

    if (isTex) {
      if (/\\begin\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = true;
      }
      if (/\\begin\{(?:quote|quotation)\}/.test(activeLine)) {
        inTexQuoteEnv = true;
      }
      if (isHeadingLine && state.sections.length > prevSecCount) {
        const lastSec = state.sections[state.sections.length - 1];
        if (lastSec.level === "chapter" || lastSec.level === "section") {
          inReferences = PATTERNS.REFERENCE_HEADING.test(lastSec.title.trim());
        }
      }
    } else {
      const hm = activeLine.match(/^(#{1,6})\s+(.+)/);
      if (REF_LIST_HEADING.test(activeLine)) {
        inRefList = true;
        inReferences = true;
        refHeadingLevel = hm ? hm[1].length : 0;
      } else if (inRefList && REF_LIST_END.test(activeLine)) {
        if (hm && refHeadingLevel > 0 && hm[1].length > refHeadingLevel) {
          state.refLines.push({ file: relName, text: "" });
        } else {
          inRefList = false;
          inReferences = false;
          refHeadingLevel = 0;
        }
      } else if (isHeadingLine && hm && hm[1].length <= 3) {
        inReferences = PATTERNS.REFERENCE_HEADING.test(hm[2].trim());
        if (inReferences) {
          inRefList = true;
          refHeadingLevel = hm[1].length;
        }
      }
      if (inRefList && !REF_LIST_HEADING.test(activeLine) && !hm) {
        state.refLines.push({ file: relName, text: activeLine });
      }
    }

    const isQuoteLine = isTex ? inTexQuoteEnv : /^\s*>/.test(activeLine);
    const isTableRow = !isTex && /^\s*\|/.test(activeLine);
    let unquotedOverride = null;
    if (!isQuoteLine && !(inReferences || inTexBibEnv || inRefList)) {
      const q = stripQuotesWithState(activeLine, isTex, inMultilineQuote);
      unquotedOverride = q.text;
      inMultilineQuote = q.inMultilineQuote;
      if (!isTex) {
        extractPandocCitations(unquotedOverride, relName, lineNo, state);
        if (!isHeadingLine) {
          extractProseCitations(unquotedOverride, relName, lineNo, state.proseCites);
        }
      }
    }

    scanProseHygieneLine(
      activeLine,
      relName,
      lineNo,
      {
        isTex,
        isHeadingLine,
        inReferences: inReferences || inTexBibEnv,
        isQuoteLine,
        isTableRow,
        checkIdThesisVoice,
        checkIdEyd,
        unquotedOverride,
      },
      state.findings
    );

    if (isTex) {
      if (/\\end\{thebibliography\}/.test(activeLine)) {
        inTexBibEnv = false;
      }
      if (/\\end\{(?:quote|quotation)\}/.test(activeLine)) {
        inTexQuoteEnv = false;
      }
    }
  }

  if (isTex) {
    scanOverleafLinebreakPlaceholderHazard(activeLines, relName, state.findings);
  }

  if (options.proseLint) {
    scanRepeatedOpeners(activeLines, isTex, relName, state.findings);
    scanExcessVocabCluster(activeLines, isTex, relName, state.findings);
  }

  if (options.blindCheck) {
    scanBlindHygiene({
      activeLines,
      isTex,
      relName,
      readBraceGroup,
      skipBracketGroup,
      stripQuotesWithState,
      referenceHeadingRe: PATTERNS.REFERENCE_HEADING,
      findings: state.findings,
    });
  }

  if (!isTex && !options.isDocx) {
    const fnDefRe = /^\s{0,3}\[\^([^\s\[\]]+)\]:(?:\s+(.*)|\s*)$/;
    const fnRefRe = /\[\^([^\s\[\]]+)\]/g;
    for (let i = 0; i < activeLines.length; i++) {
      const activeLine = activeLines[i];
      if (!activeLine || !activeLine.includes("[^")) continue;
      const lineNo = i + 1;
      const defMatch = activeLine.match(fnDefRe);
      let scanSegment = activeLine;
      if (defMatch) {
        state.footnoteDefs.push({ id: defMatch[1], file: relName, line: lineNo });
        scanSegment = defMatch[2] || "";
      }
      if (!scanSegment || !scanSegment.includes("[^")) continue;
      const sanitized = scanSegment
        .replace(/`[^`]*`/g, " ")
        .replace(/\\\[\^/g, "  ")
        .replace(/\]\([^)]*\)/g, "]()");
      fnRefRe.lastIndex = 0;
      let fm;
      while ((fm = fnRefRe.exec(sanitized)) !== null) {
        const nextCh = sanitized[fm.index + fm[0].length];
        if (nextCh === "(") continue;
        state.footnoteRefs.push({ id: fm[1], file: relName, line: lineNo });
      }
    }
  }

  const abstracts = options.skipAbstracts
    ? []
    : scanAbstracts(text, isTex, activeLines, relName, state.findings, options);

  return {
    ...state,
    activeLines,
    abstracts,
    abstractInfo: abstracts[0] || null,
  };
}

const MAX_TEX_INCLUDES = 500;
const TEX_INCLUDE_RE =
  /\\(input|include|subfile)\s*\{([^{}]*)\}|\\(import|subimport)\*?\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g;
const TEX_SYSTEM_INPUTS = new Set([
  "glyphtounicode",
  "glyphtounicode.tex",
  "pdfgentounicode",
  "pdfgentounicode.tex",
  "ix-utf8enc.dfu",
]);
const TEX_SYSTEM_EXTS = new Set([".def", ".dfu", ".clo", ".cfg", ".fd", ".sty", ".cls"]);
const TEX_MACRO_DEF_LINE_RE =
  /^\s*\\(?:(?:re|provide)?newcommand\*?|def|edef|gdef|xdef|Declare[A-Za-z]+)\b/;

function safeRealpath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function canonicalPathKey(p) {
  const real = safeRealpath(p) || path.resolve(p);
  return process.platform === "win32" ? real.toLowerCase() : real;
}

function safeIsFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isInsideDir(rootReal, candidate) {
  const candReal = safeRealpath(candidate);
  if (!rootReal || !candReal) return false;
  const normRoot = process.platform === "win32" ? rootReal.toLowerCase() : rootReal;
  const normCand = process.platform === "win32" ? candReal.toLowerCase() : candReal;
  const rel = path.relative(normRoot, normCand);
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function stripTexVerbSpans(str) {
  let out = "";
  let cursor = 0;
  const re = /\\(?:verb\*?|lstinline(?:\[[^\]]*\])?)/g;
  let m;
  while ((m = re.exec(str)) !== null) {
    if (m.index < cursor) continue;
    const delimIdx = m.index + m[0].length;
    const delim = str[delimIdx];
    if (!delim || /[a-zA-Z\s]/.test(delim)) continue;
    if (m[0].startsWith("\\lstinline") && delim === "{") continue;
    const endIdx = str.indexOf(delim, delimIdx + 1);
    if (endIdx === -1) continue;
    out += str.slice(cursor, m.index) + " ";
    cursor = endIdx + 1;
    re.lastIndex = cursor;
  }
  return out + str.slice(cursor);
}

function stripTexInlineCodeForIncludes(line) {
  let out = stripTexVerbSpans(String(line || ""));
  out = stripTexCommandWithGroups(out, /\\(?:texttt|lstinline|code)\b/g, 1);
  return out;
}

function inspectTexDocClass(fp) {
  let text = "";
  try {
    text = fs.readFileSync(fp, "utf8");
  } catch {
    return { hasDocClass: false, isSubfileClass: false };
  }
  const lines = getActiveLines(text, true);
  let hasDocClass = false;
  let isSubfileClass = false;
  for (const l of lines) {
    const dm = (l || "").match(/\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}/);
    if (dm) {
      hasDocClass = true;
      if (dm[1].trim() === "subfiles") isSubfileClass = true;
      break;
    }
  }
  return { hasDocClass, isSubfileClass };
}

// Recursively follow \input / \include / \subfile / \import / \subimport with canonical cycle & root confinement guards.
function expandTexIncludes(files, root, options = {}) {
  const maxIncludes = options.maxIncludes || MAX_TEX_INCLUDES;
  const rootReal = safeRealpath(root) || path.resolve(root);
  const findings = [];
  const seenKeys = new Set();
  const seenFiles = [];
  for (const fp of files) {
    const key = canonicalPathKey(fp);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      seenFiles.push(fp);
    }
  }

  const visitedKeys = new Set();
  const isTexFile = (fp) => path.extname(fp).toLowerCase() === ".tex";
  const mainKeys = new Set();
  for (const fp of seenFiles) {
    if (!isTexFile(fp)) continue;
    const { hasDocClass, isSubfileClass } = inspectTexDocClass(fp);
    if (hasDocClass && !isSubfileClass) {
      mainKeys.add(canonicalPathKey(fp));
    }
  }

  // Main documents go first: LaTeX resolves child paths against the main file's directory.
  const texEntries = seenFiles.filter((fp) => isTexFile(fp));
  const ordered = [
    ...texEntries.filter((fp) => mainKeys.has(canonicalPathKey(fp))),
    ...texEntries.filter((fp) => !mainKeys.has(canonicalPathKey(fp))),
  ];
  const queue = ordered.map((fp) => {
    const key = canonicalPathKey(fp);
    return {
      fp,
      key,
      base: path.dirname(fp),
      strict: mainKeys.has(key),
    };
  });

  let includeLimitWarned = false;
  let hasUnresolvedIncludes = false;

  for (let q = 0; q < queue.length; q++) {
    const { fp, key, base, strict } = queue[q];
    if (visitedKeys.has(key)) continue;
    visitedKeys.add(key);

    let text;
    try {
      text = fs.readFileSync(fp, "utf8");
    } catch {
      continue;
    }
    const lines = getActiveLines(text, true);
    const relSource = path.relative(root, fp) || path.basename(fp);

    lines.forEach((rawLine, i) => {
      if (!rawLine || TEX_MACRO_DEF_LINE_RE.test(rawLine)) return;
      const cleanLine = stripTexInlineCodeForIncludes(rawLine);
      if (!/\\(?:input|include|subfile|import|subimport)\b/.test(cleanLine)) return;

      const ifExistsNames = new Set();
      for (const im of cleanLine.matchAll(/\\IfFileExists\s*\{([^{}]*)\}/g)) {
        const guarded = im[1].trim().replace(/^"(.*)"$/, "$1").trim();
        if (guarded) {
          ifExistsNames.add(guarded);
          ifExistsNames.add(guarded.replace(/\.tex$/i, ""));
        }
      }

      for (const m of cleanLine.matchAll(TEX_INCLUDE_RE)) {
        const rawDir = m[4] ? m[4].trim().replace(/^"(.*)"$/, "$1").trim() : "";
        const rawArg = (m[1] ? m[2] : m[5]).trim().replace(/^"(.*)"$/, "$1").trim();
        const name = m[1]
          ? rawArg
          : rawDir
            ? `${rawDir.replace(/\/+$/, "")}/${rawArg.replace(/^\/+/, "")}`
            : rawArg;
        if (!name) continue;

        const report = (severity, message) => {
          hasUnresolvedIncludes = true;
          findings.push({ file: relSource, line: i + 1, rule: "ACA-36", severity, message });
        };

        if (/[\\#]/.test(name)) {
          report("warning", `Cannot resolve macro-based include "${name}"; scan that file separately.`);
          continue;
        }

        const lowerName = name.toLowerCase();
        const ext = path.extname(lowerName);
        if (TEX_SYSTEM_INPUTS.has(lowerName) || TEX_SYSTEM_EXTS.has(ext)) continue;

        const names = ext === ".tex" ? [name] : [`${name}.tex`, name];
        const dirs = m[3] === "subimport" ? [path.dirname(fp)] : [base, path.dirname(fp)];
        const hit = dirs
          .flatMap((d) => names.map((n) => path.resolve(d, n)))
          .find((c) => safeIsFile(c));

        if (!hit) {
          if (ifExistsNames.has(name) || ifExistsNames.has(name.replace(/\.tex$/i, ""))) {
            continue;
          }
          report(strict ? "error" : "warning", `Included file "${name}" not found; its content was NOT checked.`);
        } else if (!isInsideDir(rootReal, hit)) {
          report("error", `Included file "${name}" is outside the scan root and was NOT checked.`);
        } else if (isTexFile(hit)) {
          const hitKey = canonicalPathKey(hit);
          if (!seenKeys.has(hitKey)) {
            if (seenFiles.length >= maxIncludes) {
              if (!includeLimitWarned) {
                includeLimitWarned = true;
                report(
                  "warning",
                  `Exceeded maximum LaTeX include limit (${maxIncludes}); remaining included files were NOT checked.`
                );
              }
              continue;
            }
            seenKeys.add(hitKey);
            seenFiles.push(hit);
          }
          if (!visitedKeys.has(hitKey)) {
            queue.push({ fp: hit, key: hitKey, base, strict });
          }
        }
      }
    });
  }

  return { files: seenFiles.sort(), findings, hasUnresolvedIncludes };
}

function scanTarget(targetPath, options = {}) {
  const collected = collectFiles(targetPath);
  const abs = path.resolve(targetPath);
  const isDirectoryTarget = fs.statSync(abs).isDirectory();
  const root = isDirectoryTarget ? abs : path.dirname(abs);
  const { files, findings: includeFindings, hasUnresolvedIncludes } = expandTexIncludes(collected, root, options);
  const aggregate = {
    root,
    isDirectoryTarget,
    scannedFiles: files,
    filesCount: files.length,
    texFilesCount: 0,
    hasDocumentClass: false,
    hasUnresolvedIncludes,
    placeholders: [],
    findings: [...includeFindings],
    labels: new Set(),
    labelDefs: [],
    refs: [],
    citations: [],
    bibitemKeys: new Set(),
    bibRefs: [],
    refLines: [],
    proseCites: [],
    footnoteRefs: [],
    footnoteDefs: [],
    finalProtected: new WeakSet(),
    hasNociteStar: false,
    sections: [],
    eqLabels: [],
    abstracts: [],
    manuscriptStats: null,
  };

  const fileStatsList = [];
  const sideNotesStatsList = [];

  for (const fp of files) {
    const rel = path.relative(root, fp) || path.basename(fp);
    const ext = path.extname(fp).toLowerCase();
    const isDocx = ext === ".docx";
    if (ext === ".tex") aggregate.texFilesCount += 1;
    const { bodyText, sideParts, coreMeta, identity } = readManuscriptParts(fp, ext, options);
    const res = scanText(bodyText, rel, isDocx ? ".md" : ext, isDocx ? { ...options, isDocx: true } : options);
    aggregate.placeholders.push(...res.placeholders);
    aggregate.findings.push(...res.findings);
    for (const l of res.labels) aggregate.labels.add(l);
    aggregate.labelDefs.push(...res.labelDefs);
    aggregate.refs.push(...res.refs);
    aggregate.citations.push(...res.citations);
    for (const k of res.bibitemKeys) aggregate.bibitemKeys.add(k);
    aggregate.bibRefs.push(...res.bibRefs);
    aggregate.refLines.push(...res.refLines);
    aggregate.proseCites.push(...res.proseCites);
    aggregate.footnoteRefs.push(...res.footnoteRefs);
    aggregate.footnoteDefs.push(...res.footnoteDefs);
    if (res.hasNociteStar) aggregate.hasNociteStar = true;
    if (res.hasDocumentClass) aggregate.hasDocumentClass = true;
    aggregate.sections.push(...res.sections);
    aggregate.eqLabels.push(...res.eqLabels);
    aggregate.abstracts.push(...res.abstracts);
    fileStatsList.push(computeFileStats(res.activeLines, ext === ".tex", rel, PATTERNS.REFERENCE_HEADING));

    if (options.blindCheck) {
      if (coreMeta) checkDocxCoreMetadata(coreMeta, rel, aggregate.findings);
      if (identity) checkDocxIdentity(identity, rel, aggregate.findings);
      if (ext === ".md" || ext === ".qmd") checkFrontMatter(bodyText, rel, aggregate.findings);
    }

    if (sideParts.length > 0) {
      const sideOpts = { ...options, skipAbstracts: true, proseLint: false, isDocx: true };
      for (const part of sideParts) {
        const side = scanText(part.text, `${rel}#${part.name}`, ".md", sideOpts);
        aggregate.placeholders.push(...side.placeholders);
        aggregate.findings.push(...side.findings);
        if (/^(?:footnotes|endnotes)$/i.test(part.name)) {
          sideNotesStatsList.push(
            computeFileStats(side.activeLines, false, `${rel}#${part.name}`, PATTERNS.REFERENCE_HEADING)
          );
        }
      }
    }
  }

  aggregate.manuscriptStats = mergeManuscriptStats(fileStatsList, sideNotesStatsList);

  return aggregate;
}

function resolveBibFilesForScan(agg) {
  const referenced = new Set();
  for (const ref of agg.bibRefs) {
    const withExt = ref.target.endsWith(".bib") ? ref.target : `${ref.target}.bib`;
    const candidates = [
      path.resolve(agg.root, path.dirname(ref.sourceFile), withExt),
      path.resolve(agg.root, withExt),
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        referenced.add(cand);
        break;
      }
    }
  }
  if (referenced.size > 0) {
    return { bibFiles: [...referenced].sort(), fromExplicitRef: true };
  }
  return { bibFiles: collectBibFiles(agg.root), fromExplicitRef: false };
}

function countSiblingTexFiles(dir) {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() === ".tex").length;
  } catch {
    return 0;
  }
}

function computeReferenceMetrics(bibFiles, bibEntries, refYear, scopeMeta = {}) {
  const total = bibEntries.length;
  let dated = 0;
  let recent5 = 0;
  let recent10 = 0;
  let primaryCount = 0;

  for (const e of bibEntries) {
    if (PRIMARY_BIB_TYPES.has(e.type)) primaryCount += 1;
    if (typeof e.year === "number") {
      dated += 1;
      if (e.year >= refYear - 5 && e.year <= refYear + 1) recent5 += 1;
      if (e.year >= refYear - 10 && e.year <= refYear + 1) recent10 += 1;
    }
  }

  return {
    bib_files_count: bibFiles.length,
    metrics_scope: scopeMeta.metricsScope || "all_bib_entries",
    total_entries: total,
    cited_entries: scopeMeta.citedEntriesCount ?? total,
    total_bib_entries: scopeMeta.totalBibEntries ?? total,
    dated_entries: dated,
    reference_year: refYear,
    recent_5y_count: recent5,
    recent_5y_pct: dated > 0 ? Math.round((recent5 / dated) * 100) : null,
    recent_10y_count: recent10,
    recent_10y_pct: dated > 0 ? Math.round((recent10 / dated) * 100) : null,
    primary_venue_count: primaryCount,
    primary_venue_pct: total > 0 ? Math.round((primaryCount / total) * 100) : null,
  };
}

function collectParentProjectBibFiles(dir) {
  const parentDir = path.dirname(dir);
  if (!parentDir || parentDir === dir) return [];
  try {
    const entries = fs.readdirSync(parentDir, { withFileTypes: true });
    const hasProjectMarker = entries.some(
      (e) =>
        (e.isDirectory() && e.name === ".git") ||
        (e.isFile() &&
          (path.extname(e.name).toLowerCase() === ".tex" ||
            e.name === "_quarto.yml" ||
            e.name === "_quarto.yaml" ||
            e.name === "book.toml"))
    );
    if (!hasProjectMarker) return [];
    return entries
      .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() === ".bib")
      .map((e) => path.join(parentDir, e.name))
      .sort();
  } catch {
    return [];
  }
}

function runBibtexParityAndMetrics(agg, options = {}) {
  let { bibFiles } = agg.texFilesCount > 0
    ? resolveBibFilesForScan(agg)
    : agg.isDirectoryTarget || agg.citations.length > 0
      ? { bibFiles: collectBibFiles(agg.root) }
      : { bibFiles: [] };
  if (bibFiles.length === 0 && !agg.isDirectoryTarget && agg.citations.length > 0) {
    bibFiles = collectParentProjectBibFiles(agg.root);
  }
  if (bibFiles.length === 0) {
    for (const c of agg.citations) {
      if (agg.bibitemKeys.has(c.key)) continue;
      const finding = {
        file: c.file,
        line: c.line,
        rule: "ACA-33",
        severity: "error",
        message: `Citation key "${c.key}" cannot be verified: no .bib file or \\bibitem found in the scan scope.`,
      };
      agg.findings.push(finding);
      agg.finalProtected.add(finding);
    }
    return null;
  }

  const bibEntries = [];
  const bibKeys = new Set();
  const bibKeysLower = new Map();

  for (const bf of bibFiles) {
    const rel = path.relative(agg.root, bf) || path.basename(bf);
    const parsed = parseBibContent(fs.readFileSync(bf, "utf8"), rel);
    for (const e of parsed) {
      bibEntries.push(e);
      bibKeys.add(e.key);
      const lower = e.key.toLowerCase();
      if (!bibKeysLower.has(lower)) {
        bibKeysLower.set(lower, e);
      } else if (!/^NEEDED_/i.test(e.key)) {
        const first = bibKeysLower.get(lower);
        agg.findings.push({
          file: e.file,
          line: e.line,
          rule: "ACA-33",
          severity: "warning",
          message: `Duplicate BibTeX entry key "${e.key}": already defined at ${first.file}:${first.line}.`,
        });
      }
    }
  }

  const citedKeysLower = new Set();
  if (agg.texFilesCount > 0 || agg.citations.length > 0) {
    for (const c of agg.citations) {
      citedKeysLower.add(c.key.toLowerCase());
      if (agg.bibitemKeys.has(c.key)) continue;
      if (!bibKeys.has(c.key) && !bibKeysLower.has(c.key.toLowerCase())) {
        const finding = {
          file: c.file,
          line: c.line,
          rule: "ACA-33",
          severity: "error",
          message: `Missing BibTeX entry for citation key "${c.key}".`,
        };
        agg.findings.push(finding);
        agg.finalProtected.add(finding);
      }
    }

    const isStandaloneSingleTex =
      !agg.isDirectoryTarget &&
      agg.hasDocumentClass &&
      !agg.hasUnresolvedIncludes &&
      countSiblingTexFiles(agg.root) === 1;
    const shouldCheckUnused =
      agg.texFilesCount > 0 &&
      !agg.hasNociteStar &&
      (options.checkUnusedBib || agg.isDirectoryTarget || isStandaloneSingleTex);

    if (shouldCheckUnused) {
      for (const e of bibEntries) {
        if (!citedKeysLower.has(e.key.toLowerCase())) {
          agg.findings.push({
            file: e.file,
            line: e.line,
            rule: "ACA-33",
            severity: "warning",
            message: `Unused BibTeX entry "${e.key}" is not cited in any scanned .tex file.`,
          });
        }
      }
    }
  }

  const citedEntries = [];
  if ((agg.texFilesCount > 0 || agg.citations.length > 0) && !agg.hasNociteStar && citedKeysLower.size > 0) {
    const seenCited = new Set();
    for (const e of bibEntries) {
      const lower = e.key.toLowerCase();
      if (citedKeysLower.has(lower) && !seenCited.has(lower)) {
        seenCited.add(lower);
        citedEntries.push(e);
      }
    }
  }

  const useCitedScope = citedEntries.length > 0;
  const metricEntries = useCitedScope ? citedEntries : bibEntries;
  const refYear = options.referenceYear ?? new Date().getFullYear();
  return computeReferenceMetrics(bibFiles, metricEntries, refYear, {
    metricsScope: useCitedScope ? "cited_entries" : "all_bib_entries",
    citedEntriesCount: citedEntries.length,
    totalBibEntries: bibEntries.length,
  });
}

function normalizeIgnoreRules(rawRules) {
  const out = new Set();
  if (!rawRules) return out;
  const list = Array.isArray(rawRules) ? rawRules : rawRules instanceof Set ? [...rawRules] : [rawRules];
  for (const item of list) {
    for (const part of String(item).split(",")) {
      const norm = part.trim().toUpperCase();
      if (!norm) continue;
      const m = norm.match(/^ACA-(\d{2})$/);
      if (!m) {
        throw new Error(`Invalid rule ID "${part.trim()}" for --ignore-rule. Expected ACA-11..ACA-36.`);
      }
      const num = Number.parseInt(m[1], 10);
      if (num < 1 || num > 36) {
        throw new Error(`Unknown rule ID "${norm}" for --ignore-rule. Valid range is ACA-11..ACA-36.`);
      }
      if (num <= 10) {
        throw new Error(`Cannot ignore Tier 1 integrity rule ${norm} (ACA-01..ACA-10 cannot be suppressed).`);
      }
      out.add(norm);
    }
  }
  return out;
}

function checkMarkdownFootnoteParity(agg) {
  const defMap = new Map();
  for (const d of agg.footnoteDefs) {
    const key = d.id.toLowerCase();
    if (defMap.has(key)) {
      const first = defMap.get(key);
      agg.findings.push({
        file: d.file,
        line: d.line,
        rule: "ACA-33",
        severity: "warning",
        message: `Duplicate Markdown footnote definition "[^${d.id}]:": already defined at ${first.file}:${first.line}.`,
      });
    } else {
      defMap.set(key, d);
    }
  }

  const refKeys = new Set();
  for (const r of agg.footnoteRefs) {
    const key = r.id.toLowerCase();
    refKeys.add(key);
    if (!defMap.has(key)) {
      agg.findings.push({
        file: r.file,
        line: r.line,
        rule: "ACA-33",
        severity: "warning",
        message: `Orphan Markdown footnote reference "[^${r.id}]": matching "[^${r.id}]:" definition not found.`,
      });
    }
  }

  for (const d of agg.footnoteDefs) {
    const key = d.id.toLowerCase();
    if (!refKeys.has(key)) {
      agg.findings.push({
        file: d.file,
        line: d.line,
        rule: "ACA-33",
        severity: "warning",
        message: `Unused Markdown footnote definition "[^${d.id}]:" is never referenced in prose.`,
      });
    }
  }
}

function runCheck(targetPath, options = {}) {
  const ignoredSet = normalizeIgnoreRules(options.ignoreRules);
  const agg = scanTarget(targetPath, options);

  const seenLabels = new Map();
  for (const def of agg.labelDefs) {
    const first = seenLabels.get(def.label);
    if (first) {
      agg.findings.push({
        file: def.file,
        line: def.line,
        rule: "ACA-32",
        severity: "error",
        message: `Duplicate \\label{${def.label}}: already defined at ${first.file}:${first.line}.`,
      });
    } else {
      seenLabels.set(def.label, def);
    }
  }

  for (const r of agg.refs) {
    if (!agg.labels.has(r.target)) {
      agg.findings.push({
        file: r.file,
        line: r.line,
        rule: "ACA-32",
        severity: "error",
        message: `Orphan \\ref{${r.target}}: matching \\label{${r.target}} not found.`,
      });
    }
  }

  const referenceMetrics = runBibtexParityAndMetrics(agg, options);
  checkReferenceParity(agg, options);
  checkMarkdownFootnoteParity(agg);

  let ignoredCount = 0;
  const activeFindings =
    ignoredSet.size > 0
      ? agg.findings.filter((f) => {
          if (ignoredSet.has(f.rule) && !(options.final && (agg.finalProtected.has(f) || f.rule === "ACA-36"))) {
            ignoredCount += 1;
            return false;
          }
          return true;
        })
      : agg.findings;

  const errorsCount = activeFindings.filter((f) => f.severity === "error").length;
  const warningsCount = activeFindings.length - errorsCount;

  let status = "PASS";
  if (agg.filesCount === 0) status = "NO_FILES";
  else if (activeFindings.length > 0) status = "WARNINGS";
  else if (agg.placeholders.length > 0) status = "PASS-WITH-PLACEHOLDERS";

  const out = {
    tool: "sinura/manuscript-guard",
    version: "1.7.0",
    status,
    files_scanned: agg.filesCount,
    open_placeholders_count: agg.placeholders.length,
    open_placeholders: agg.placeholders,
    abstracts: agg.abstracts,
    mechanical_findings_count: activeFindings.length,
    errors_count: errorsCount,
    warnings_count: warningsCount,
    mechanical_findings: activeFindings,
  };
  if (ignoredSet.size > 0) {
    out.ignored_rules = [...ignoredSet].sort();
    out.ignored_findings_count = ignoredCount;
  }
  if (referenceMetrics) {
    out.reference_metrics = referenceMetrics;
  }
  if (options.blindCheck) {
    out.blind_check_note =
      "Heuristic check: no ACA-35 finding does not prove anonymity. Review names, affiliations, links, and file properties manually.";
  }
  if (options.reportPath) {
    const mdReport = formatMarkdownAuditReport(out, agg.manuscriptStats);
    const written = writeMarkdownReportSafe(options.reportPath, mdReport, {
      cwd: options.cwd || process.cwd(),
      targetRoot: agg.root,
      scannedFiles: agg.scannedFiles,
    });
    out.report_written = written;
  }
  return out;
}

function runLedger(targetPath) {
  const agg = scanTarget(targetPath);

  return {
    tool: "sinura/manuscript-guard",
    version: "1.7.0",
    files_scanned: agg.filesCount,
    manuscript_stats: agg.manuscriptStats,
    sections: agg.sections,
    equation_labels: agg.eqLabels,
    open_placeholders: agg.placeholders,
  };
}

function runSelfTest() {
  let passed = 0;
  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
    passed += 1;
  };

  // 1. Clean prose with valid 160-word abstract
  const cleanAbs = Array(160).fill("penelitian").join(" ");
  const cleanMd = `# Abstract\n\n${cleanAbs}\n\nKeywords: alpha, beta, gamma\n\n## Introduction\n\nSistem evaluasi berbasis bukti diterapkan pada kumpulan data uji.\n`;
  const r1 = scanText(cleanMd, "clean.md", ".md");
  assert(r1.findings.length === 0, "clean markdown should have 0 findings");
  assert(r1.placeholders.length === 0, "clean markdown should have 0 placeholders");
  assert(r1.abstractInfo && r1.abstractInfo.words === 160 && r1.abstractInfo.in_range_150_250, "abstract 160 words valid");

  // 2. Short abstract + placeholders + slop + em-dash + emoji + static ref
  const badMd = [
    "# Abstrak",
    "",
    "Abstrak terlalu singkat untuk standar IMRaD.",
    "",
    "Kata Kunci: a, b, c",
    "",
    "## Bab I",
    "Di era perkembangan teknologi saat ini, metode sempurna—yang sangat bagus 🚀—digunakan [CITE-01: topic] dengan hasil [DATA-01: acc].",
    "Lihat tabel di atas untuk rincian.",
  ].join("\n");
  const r2 = scanText(badMd, "bad.md", ".md");
  assert(r2.placeholders.length === 2, "should detect 2 placeholders");
  assert(r2.findings.some((f) => f.rule === "ACA-23"), "should detect cosmic opener ACA-23");
  assert(r2.findings.some((f) => f.rule === "ACA-24"), "should detect hype word ACA-24");
  assert(r2.findings.some((f) => f.rule === "ACA-26"), "should detect em-dash ACA-26");
  assert(r2.findings.some((f) => f.rule === "ACA-27"), "should detect emoji ACA-27");
  assert(r2.findings.some((f) => f.rule === "ACA-32"), "should detect static ref ACA-32");
  assert(r2.findings.some((f) => f.rule === "ACA-33"), "should detect short abstract ACA-33");

  // 3. LaTeX checks (\hline, tabularx vertical bar, comments, \cite{NEEDED_01}, \autoref/\cref, formatted abstract)
  const filler = Array(148).fill("metode").join(" ");
  const tex = [
    `\\begin{abstract}\\textbf{Model \\textit{deep learning}} ${filler}\\end{abstract}`,
    "% \\hline",
    "% \\label{eq:commented}",
    "\\section{Evaluasi}",
    "\\begin{table}[htbp]",
    "\\begin{tabularx}{\\textwidth}{|l|X|}",
    "\\hline",
    "Metode & Akurasi \\\\",
    "\\cite{NEEDED_01} & [DATA-02] \\\\",
    "\\end{tabularx}",
    "\\end{table}",
    "\\begin{equation}\\label{eq:loss} x = 1 \\end{equation}",
    "Lihat Persamaan~\\autoref{eq:loss} dan \\cref{tab:missing,eq:commented}.",
    "Model ini---tanpa alasan---gagal.",
  ].join("\n");
  const r3 = scanText(tex, "paper.tex", ".tex");
  assert(r3.abstracts.length === 1 && r3.abstracts[0].words === 151, "LaTeX abstract preserves formatted words");
  assert(r3.placeholders.length === 2, "should detect NEEDED_01 and DATA-02 in .tex");
  assert(r3.findings.filter((f) => f.rule === "ACA-32").length === 2, "should detect real \\hline and tabularx | but not commented \\hline");
  assert(r3.findings.some((f) => f.rule === "ACA-26"), "should detect LaTeX --- em-dash");
  assert(r3.labels.has("eq:loss") && !r3.labels.has("eq:commented"), "should ignore commented \\label");
  assert(r3.refs.some((r) => r.target === "tab:missing") && r3.refs.some((r) => r.target === "eq:commented"), "should parse \\autoref and multi-target \\cref");
  assert(r3.eqLabels.length === 1, "should extract eq label for ledger");

  // 4. Ignore code fence contents & handle bilingual abstracts
  const fencedMd = `\`\`\`text\nDi era perkembangan teknologi — 🚀\n\`\`\`\n# Abstrak\n\n${cleanAbs}\n\nKata Kunci: a, b, c\n\n# Abstract\n\nToo short.\n\nKeywords: a, b, c\n`;
  const r4 = scanText(fencedMd, "fenced.md", ".md");
  assert(r4.abstracts.length === 2, "should detect both ID and EN abstracts");
  assert(r4.findings.length === 1 && r4.findings[0].rule === "ACA-33", "should ignore fences and flag only short 2nd abstract");

  // 5. Unsupported universal generalizations (ID & EN) under ACA-23
  const overclaimMd = "Semua orang tahu bahwa model ini akurat.\nEveryone knows this approach works.\n";
  const r5 = scanText(overclaimMd, "overclaim.md", ".md");
  assert(r5.findings.filter((f) => f.rule === "ACA-23").length === 2, "should detect ID and EN universal generalizations under ACA-23");

  // 6. Multiline & multi-paragraph Markdown abstract (P1-2 fix: $ with /m flag)
  const mlLines = [
    "# Abstrak",
    "",
    Array(60).fill("metode").join(" "),
    Array(55).fill("evaluasi").join(" "),
    "",
    Array(50).fill("hasil").join(" "),
    "",
    "Kata Kunci: a, b, c",
  ].join("\n");
  const r6 = scanText(mlLines, "multiline.md", ".md");
  assert(r6.abstracts.length === 1 && r6.abstracts[0].words === 165 && r6.abstracts[0].in_range_150_250, "multiline/multiparagraph MD abstract counts all lines");

  // 7. False-positive guards: technical terms, scholarly symbols, quotes, references, lstlisting label= (P1-3 fix)
  const techMd = [
    "Proses pembakaran sempurna dan pipa seamless diuji pada pasar persaingan sempurna.",
    "Simbol genetika ♀ dan ♂ serta tanda ✓ dan ☐ tidak boleh memicu ACA-27.",
    'Kutipan langsung "Model A — evaluasi awal" tetap dipertahankan.',
    "> Paragraf kutipan blok — dengan tanda pisah — tetap aman.",
    "",
    "## Daftar Pustaka",
    "Smith, J. (2024). Deep Learning — A Revolutionary Survey.",
  ].join("\n");
  const r7 = scanText(techMd, "tech.md", ".md");
  assert(r7.findings.length === 0, "technical terms, scholarly symbols, quotes, and references should produce 0 findings");

  const techPlusHype = scanText("Proses pembakaran sempurna ini sangat revolusioner.", "mixed.md", ".md");
  assert(techPlusHype.findings.some((f) => f.rule === "ACA-24"), "technical term must not hide real hype on the same line");

  const lstTex = "\\begin{lstlisting}[caption={Algo}, label=lst:algo]\nx = 1\n\\end{lstlisting}\nLihat Listing~\\ref{lst:algo}.\n";
  const r8 = scanText(lstTex, "lst.tex", ".tex");
  assert(r8.labels.has("lst:algo"), "lstlisting [label=...] should register as a valid label");

  // 8. Configurable abstract bounds (ACA-11, ACA-33)
  const short120 = `# Abstract\n\n${Array(120).fill("study").join(" ")}\n\nKeywords: a, b, c\n`;
  const r9 = scanText(short120, "custom-abs.md", ".md", { abstractMin: 100, abstractMax: 150 });
  assert(r9.findings.length === 0 && r9.abstracts[0].in_range === true, "custom abstract bounds 100-150 should accept 120 words");

  // 9. Opt-in Indonesian thesis voice check (ACA-25) with quote, table, and 'para penulis' exemptions
  const voiceMd = [
    "Pada bab ini saya merancang sistem evaluasi.",
    'Informan P1 mengatakan, "Saya merasa layanan lebih cepat."',
    "> Kami menunggu berkas sejak pagi.",
    "| X1.1 | Saya puas dengan sistem | Likert 1-5 |",
    "Para penulis terdahulu dan penulis sebelumnya menyimpulkan pola serupa.",
  ].join("\n");
  const r10 = scanText(voiceMd, "voice.md", ".md", { lang: "id", venue: "thesis" });
  const v10 = r10.findings.filter((f) => f.rule === "ACA-25");
  assert(v10.length === 1 && v10[0].line === 1, "opt-in ACA-25 should flag only unquoted body pronoun on line 1");
  const r10Default = scanText(voiceMd, "voice.md", ".md");
  assert(r10Default.findings.filter((f) => f.rule === "ACA-25").length === 0, "ACA-25 must remain opt-in by default");

  // 10. Opt-in repeated consecutive discourse transition openers (ACA-34)
  const transMd = [
    "## Bab I",
    "",
    "Oleh karena itu, penelitian ini merancang antrean prioritas.",
    "",
    "Oleh karena itu, evaluasi dilakukan pada jam puncak.",
    "",
    "Sebaliknya, prosedur manual tidak memisahkan urgensi.",
  ].join("\n");
  const r11 = scanText(transMd, "trans.md", ".md", { proseLint: true });
  const t11 = r11.findings.filter((f) => f.rule === "ACA-34");
  assert(t11.length === 1 && t11[0].line === 5, "opt-in ACA-34 should flag repeated consecutive 'Oleh karena itu'");

  // 11. BibTeX parser ignores @string/@preamble/@comment and parses @article/@inproceedings with type & year/date
  const bibEntries = parseBibContent(
    "@string{ieee = {IEEE}}\n@comment{@article{ignored2020, author={X}}}\n@article{alpha2024,\n  author = {A},\n  year = {2024}\n}\n@inproceedings(beta2025,\n  author = {B},\n  date = {2025-04-01}\n)\n",
    "refs.bib"
  );
  assert(
    bibEntries.length === 2 &&
      bibEntries[0].key === "alpha2024" &&
      bibEntries[0].year === 2024 &&
      bibEntries[1].key === "beta2025" &&
      bibEntries[1].year === 2025,
    "BibTeX parser should extract real entries with year/date and skip @string/@comment"
  );

  // 12. Multi-line tabularx vertical bars & Overleaf \\[DATA-01] hazard (ACA-32)
  const ovTex = [
    "\\begin{tabularx}{\\textwidth}",
    "  {|l|X|}",
    "A & B \\\\",
    "[DATA-01] & 10 \\\\",
    "{[DATA-02]} & 20 \\\\",
    "\\end{tabularx}",
  ].join("\n");
  const r12 = scanText(ovTex, "overleaf.tex", ".tex");
  assert(
    r12.findings.some((f) => f.rule === "ACA-32" && f.message.includes("Vertical grid")),
    "multi-line tabularx should catch vertical grid bars"
  );
  assert(
    r12.findings.filter((f) => f.rule === "ACA-32" && f.message.includes("Unbraced placeholder")).length === 1,
    "should flag unbraced [DATA-01] after \\\\ while allowing braced {[DATA-02]}"
  );

  // 13. Fase 13: LaTeX table --- / \rhead ACA-26 exemptions, custom \begin{abstrak} / \AtlasAbstract, ACA-23 ID variants, --lang id EYD V (ACA-30), and severity
  const f13Tex = [
    "\\newcommand{\\AtlasAbstract}[1]{#1}",
    "\\rhead{\\footnotesize\\color{muted}Van Le (\\texttt{vantbhp}) --- December 2026}",
    `\\AtlasAbstract{${Array(155).fill("metode").join(" ")}}`,
    "\\begin{tabular}{lcc}",
    "\\toprule",
    "Model & Speed & Score \\\\",
    "\\midrule",
    "VME-A3B & 184.2 & --- \\\\",
    "\\bottomrule",
    "\\end{tabular}",
    "Model ini---tanpa alasan---gagal.",
  ].join("\n");
  const r13 = scanText(f13Tex, "f13.tex", ".tex");
  assert(r13.abstracts.length === 1 && r13.abstracts[0].words === 155, "should extract \\AtlasAbstract while ignoring \\newcommand");
  assert(
    r13.findings.filter((f) => f.rule === "ACA-26").length === 1 && r13.findings.find((f) => f.rule === "ACA-26").line === 11,
    "should ignore \\rhead and table --- cells while still flagging body prose ---"
  );

  const f13Id = "Seiring berjalannya waktu, tidak dapat dimungkiri bahwa tim menganalisa data kedalam tabel.\n";
  const r13Id = scanText(f13Id, "bab1.md", ".md", { lang: "id" });
  assert(r13Id.findings.some((f) => f.rule === "ACA-23" && f.severity === "warning"), "should flag ACA-23 KBBI/cliche variants with severity");
  assert(r13Id.findings.some((f) => f.rule === "ACA-30" && f.message.includes("menganalisis")), "should flag EYD V watchlist under --lang id");

  // Expanded EYD V / KBBI VI deterministic checks (ACA-30) & asset-path exemptions
  const fEydBad = "Efektifitas kuisioner dan model linier diatas mempengaruhi presentase hasil ujicoba kerjasama diantara unit.\n";
  const rEydBad = scanText(fEydBad, "eyd-bad.md", ".md", { lang: "id" });
  const eydMsgs = rEydBad.findings.filter((f) => f.rule === "ACA-30").map((f) => f.message).join(" | ");
  for (const expected of ["efektivitas", "kuesioner", "linear", "di atas", "memengaruhi", "persentase", "uji coba", "kerja sama", "di antara"]) {
    assert(eydMsgs.includes(expected), `should flag EYD V replacement "${expected}"`);
  }
  const fEydClean =
    "Efektivitas kuesioner dan model linear di atas memengaruhi persentase hasil uji coba kerja sama di antara unit. ![Diagram](assets/hirarki-sistem.png)\n";
  const rEydClean = scanText(fEydClean, "eyd-clean.md", ".md", { lang: "id" });
  assert(rEydClean.findings.filter((f) => f.rule === "ACA-30").length === 0, "clean KBBI VI / EYD V Indonesian text and image paths must produce 0 ACA-30 findings");

  // 14. Fase 14: non-standard placeholders (ACA-36), Pandoc citations & [@NEEDED_01], bare ABSTRAK, and anchored cosmic openers
  const r14 = scanText(
    "ABSTRAK\n\nHasil TBD. [@hantu2020] [@NEEDED_01] [@fig-alur] [@sinura/cli](https://npmjs.com).\nDi zaman sekarang ini, semua berubah.\nKajian oleh dkk. di era digital dilakukan.\n",
    "f14.md",
    ".md"
  );
  assert(r14.findings.some((f) => f.rule === "ACA-36" && f.severity === "error"), "should flag TBD as ACA-36 error");
  assert(r14.findings.filter((f) => f.rule === "ACA-23").length === 1, "should flag anchored cosmic opener only (not mid-sentence/after dkk.)");
  assert(r14.citations.length === 1 && r14.citations[0].key === "hantu2020", "should extract Pandoc keys while skipping crossref and MD links");
  assert(r14.placeholders.some((p) => p.token === "[@NEEDED_01]"), "should track [@NEEDED_01] as open placeholder");
  assert(r14.abstracts.length === 1, "should extract bare ABSTRAK heading");

  // AI chat-artifact leakage (ACA-36), high-signal AI cliches (ACA-23), and excess-vocab density guard (ACA-34)
  const rAiBad = scanText(
    "Certainly! Here is a revised version of the abstract.\nWe delved into the intricate, meticulous, pivotal, and multifaceted interplay to showcase results.\n",
    "ai-bad.md",
    ".md",
    { proseLint: true }
  );
  assert(
    rAiBad.findings.some((f) => f.rule === "ACA-36" && f.severity === "error" && /chat-assistant artifact/i.test(f.message)),
    "should flag leaked LLM chat artifact as ACA-36 error"
  );
  assert(
    rAiBad.findings.some((f) => f.rule === "ACA-23"),
    "should flag high-signal AI cliche phrase 'delved into'"
  );
  assert(
    rAiBad.findings.some((f) => f.rule === "ACA-34" && /excess-vocabulary/i.test(f.message)),
    "should flag >=4 distinct LLM excess-vocabulary terms under --prose-lint"
  );
  const rAiSafe = scanText(
    "When deployed as an AI assistant, this pivotal study evaluates an intricate routing mechanism.\nSistem dirancang sebagai asisten AI untuk penjadwalan.\n",
    "ai-safe.md",
    ".md",
    { proseLint: true }
  );
  assert(
    rAiSafe.findings.filter((f) => f.rule === "ACA-34" || f.rule === "ACA-23" || f.rule === "ACA-36").length === 0,
    "legitimate CS/AI prose and 1-2 scholarly words must not trigger AI slop false positives"
  );

  // 15. Fase 15: prose citation extraction (exempting ACA-13 Penelitian Ini, Likert [1, 5], headings, and quotes)
  const r15 = scanText(
    [
      "## Kajian Pustaka (2024)",
      "Efektif (Rahman et al., 2019; Lihat juga Putra, 2020) dan skala Likert [1, 5] serta [7].",
      "| Penelitian Ini (2026) | This Study (2026) |",
      "> Kutipan langsung oleh Smith (2018).",
      "",
      "## 6. Daftar Pustaka",
      "[1] Putra, A. (2020). Judul.",
    ].join("\n"),
    "f15.md",
    ".md"
  );
  assert(
    r15.proseCites.length === 3 &&
      r15.proseCites.some((c) => c.surname === "Rahman" && c.year === "2019") &&
      r15.proseCites.some((c) => c.surname === "Putra" && c.year === "2020") &&
      r15.proseCites.some((c) => c.kind === "numeric" && c.number === 7),
    "should extract real prose citations while exempting headings, ACA-13 Penelitian Ini/This Study, Likert [1, 5], and quotes"
  );
  assert(r15.refLines.some((r) => r.text.includes("Putra, A.")), "should capture numbered Daftar Pustaka entries");

  // 16. Fase 16 (v1.3.2): single numeric [9] after 'nilai', comma-less (Hantu et al. 2019), bare @hantu, abstract variants, geo/non-author-head/TODO-list guards, \citep{NEEDED_01}, backtick quote safety
  const r16 = scanText(
    [
      "ABSTRAK:",
      "",
      "Ringkasan singkat.",
      "",
      "## **ABSTRACT**",
      "",
      "Short summary.",
      "",
      "## Abstract Syntax Tree",
      "",
      "Bagian teknis tentang AST tidak boleh dihitung sebagai abstrak.",
      "",
      "## Bab I",
      "Hasil pada nilai [9]. Rujukan (Hantu et al. 2019) dan @hantu serta `\"` tidak menutupi (Ghost, 2021) dan FIXME.",
      "Lokasi (Malang, 2023), Bali (2022), di Purbalingga (2023), (Dataset MNIST, 2020), dan TODO list serta `--seamless` aman.",
      "Kontak a@b.id, @sinura/cli, @media, @override, @fig:1, dan akun Twitter @penulis aman.",
    ].join("\n"),
    "f16.md",
    ".md"
  );
  assert(r16.abstracts.length === 2, "should count ABSTRAK: and ## **ABSTRACT** while skipping ## Abstract Syntax Tree");
  assert(r16.proseCites.some((c) => c.kind === "numeric" && c.number === 9), "should catch single [9] after 'nilai'");
  assert(r16.proseCites.some((c) => c.surname === "Hantu" && c.year === "2019"), "should catch comma-less (Hantu et al. 2019)");
  assert(r16.proseCites.some((c) => c.surname === "Ghost" && c.year === "2021"), "inline code quote must not blind rest of line");
  assert(!r16.proseCites.some((c) => ["Malang", "Bali", "Purbalingga", "MNIST"].includes(c.surname)), "should exempt geo places, location context, and non-author heads");
  assert(r16.citations.length === 1 && r16.citations[0].key === "hantu", "should extract bare @hantu while ignoring emails, @scope/pkg, @media, @override, @fig:1, and social handles");
  assert(r16.findings.filter((f) => f.rule === "ACA-36").length === 1, "should flag FIXME while exempting TODO list");
  assert(r16.findings.filter((f) => f.rule === "ACA-24").length === 0, "should exempt inline code --seamless from ACA-24");

  const r16Tex = scanText("Rujukan \\citep{NEEDED_01} dan \\cite{valid2024, NEEDED_02}.\n", "f16.tex", ".tex");
  assert(r16Tex.placeholders.length === 2, "should track NEEDED_* inside \\citep and multi-key \\cite");

  // 17. Fase 21: native OOXML .docx conversion (headings, Track Changes del/ins, Zotero instrText, tables, quotes, XML entities)
  const sampleDocXml = [
    "<w:document><w:body>",
    "<w:p><w:pPr><w:pStyle w:val=\"Heading1\"/></w:pPr><w:r><w:t>Abstrak</w:t></w:r></w:p>",
    `<w:p><w:r><w:t>${Array(155).fill("evaluasi").join(" ")}</w:t></w:r></w:p>`,
    "<w:p><w:r><w:t>Kata Kunci: akurasi, metode, sistem</w:t></w:r></w:p>",
    "<w:p><w:pPr><w:pStyle w:val=\"Heading2\"/></w:pPr><w:r><w:t>Bab I Pendahuluan</w:t></w:r></w:p>",
    "<w:p><w:del><w:r><w:delText>Dewasa ini metode revolusioner </w:delText></w:r></w:del><w:ins><w:r><w:t>Evaluasi dilakukan </w:t></w:r></w:ins><w:r><w:instrText>ADDIN ZOTERO_ITEM CSL_CITATION {\"note\":\"TBD\"}</w:instrText></w:r><w:r><w:t>oleh Putra (2020) dan [DATA-01: skor].</w:t></w:r></w:p>",
    "<w:p><w:pPr><w:pStyle w:val=\"Quote\"/></w:pPr><w:r><w:t>Kutipan &#8212; oleh informan saya.</w:t></w:r></w:p>",
    "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Penelitian Ini (2026)</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>91,4%</w:t></w:r></w:p></w:tc></w:tr></w:tbl>",
    "<w:p><w:pPr><w:pStyle w:val=\"Heading2\"/></w:pPr><w:r><w:t>Daftar Pustaka</w:t></w:r></w:p>",
    "<w:p><w:r><w:t>Putra, A. (2020). Evaluasi Sistem. Jurnal TI.</w:t></w:r></w:p>",
    "</w:body></w:document>",
  ].join("");
  const docxConverted = convertDocxXmlToText(sampleDocXml);
  const r17 = scanText(docxConverted, "skripsi.docx", ".md", { lang: "id", venue: "thesis" });
  assert(r17.abstracts.length === 1 && r17.abstracts[0].words === 155, "DOCX abstract should count 155 words");
  assert(r17.findings.length === 0, "DOCX deleted slop, Zotero instrText TBD, quote em-dash/saya, and ACA-13 table row must produce 0 findings");
  assert(r17.placeholders.length === 1 && r17.placeholders[0].token === "[DATA-01: skor]", "DOCX should preserve active placeholders");
  assert(r17.sections.some((s) => s.title === "Bab I Pendahuluan"), "DOCX headings should register in ledger sections");

  return { status: "ok", tests_passed: passed };
}

function parsePositiveInt(val, flagName) {
  if (!/^\d+$/.test(String(val))) {
    throw new Error(`Invalid integer value "${val}" for ${flagName}.`);
  }
  const num = Number.parseInt(val, 10);
  if (num <= 0) {
    throw new Error(`${flagName} must be a positive integer.`);
  }
  return num;
}

function parseCheckArgs(rest) {
  let strict = false;
  let final = false;
  let failOnPlaceholders = false;
  let target = null;
  let abstractMin = 150;
  let abstractMax = 250;
  let lang = null;
  let venue = null;
  let checkUnusedBib = false;
  let proseLint = false;
  let blindCheck = false;
  let reportPath = null;
  let referenceYear = null;
  const ignoreRulesRaw = [];

  const takeValue = (idx, flag, inlineVal) => {
    if (inlineVal !== null) return { val: inlineVal, nextIdx: idx };
    const next = rest[idx + 1];
    if (!next || next.startsWith("-")) {
      throw new Error(`Missing value for ${flag}.`);
    }
    return { val: next, nextIdx: idx + 1 };
  };

  for (let i = 0; i < rest.length; i++) {
    const raw = rest[i];
    if (raw === "--strict") {
      strict = true;
      continue;
    }
    if (raw === "--final") {
      final = true;
      strict = true;
      failOnPlaceholders = true;
      continue;
    }
    if (raw === "--fail-on-placeholders") {
      failOnPlaceholders = true;
      continue;
    }
    if (raw === "--check-unused-bib") {
      checkUnusedBib = true;
      continue;
    }
    if (raw === "--prose-lint") {
      proseLint = true;
      continue;
    }
    if (raw === "--blind-check") {
      blindCheck = true;
      continue;
    }

    const eqIdx = raw.indexOf("=");
    const flag = eqIdx > 0 && raw.startsWith("--") ? raw.slice(0, eqIdx) : raw;
    const inlineVal = eqIdx > 0 && raw.startsWith("--") ? raw.slice(eqIdx + 1) : null;

    if (flag === "--abstract-min") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      abstractMin = parsePositiveInt(val, flag);
      i = nextIdx;
    } else if (flag === "--abstract-max") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      abstractMax = parsePositiveInt(val, flag);
      i = nextIdx;
    } else if (flag === "--ref-year") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      const yr = parsePositiveInt(val, flag);
      if (yr < 1900 || yr > 2100) {
        throw new Error(`Invalid --ref-year "${val}". Expected a 4-digit year (1900–2100).`);
      }
      referenceYear = yr;
      i = nextIdx;
    } else if (flag === "--lang") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      const norm = val.toLowerCase();
      if (norm !== "id" && norm !== "en") {
        throw new Error(`Invalid --lang "${val}". Allowed: id, en.`);
      }
      lang = norm;
      i = nextIdx;
    } else if (flag === "--venue") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      const norm = val.toLowerCase();
      if (norm !== "thesis" && norm !== "journal") {
        throw new Error(`Invalid --venue "${val}". Allowed: thesis, journal.`);
      }
      venue = norm;
      i = nextIdx;
    } else if (flag === "--ignore-rule") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      ignoreRulesRaw.push(val);
      i = nextIdx;
    } else if (flag === "--report") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      reportPath = val;
      i = nextIdx;
    } else if (raw.startsWith("-")) {
      throw new Error(`Unknown option: ${raw}`);
    } else if (!target) {
      target = raw;
    } else {
      throw new Error(`Unexpected argument: ${raw}`);
    }
  }

  if (abstractMin > abstractMax) {
    throw new Error(`--abstract-min (${abstractMin}) cannot be greater than --abstract-max (${abstractMax}).`);
  }
  if (!target) {
    throw new Error(
      "Missing target path. Usage: check <file_or_dir> [--strict] [--final] [--fail-on-placeholders] [--abstract-min N] [--abstract-max N] [--lang id|en] [--venue thesis|journal] [--check-unused-bib] [--ref-year YYYY] [--prose-lint] [--blind-check] [--report <file.md>] [--ignore-rule ACA-XX,...]"
    );
  }

  const ignoreRules = [...normalizeIgnoreRules(ignoreRulesRaw)];
  const options = { abstractMin, abstractMax, lang, venue, checkUnusedBib, proseLint, blindCheck };
  if (final) options.final = true;
  if (referenceYear !== null) options.referenceYear = referenceYear;
  if (reportPath !== null) options.reportPath = reportPath;
  if (ignoreRules.length > 0) options.ignoreRules = ignoreRules;

  return {
    target,
    strict,
    failOnPlaceholders,
    options,
  };
}

function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(
      "Usage: node manuscript-guard.cjs <check <path> [--strict] [--final] [--fail-on-placeholders] [--abstract-min N] [--abstract-max N] [--lang id|en] [--venue thesis|journal] [--check-unused-bib] [--ref-year YYYY] [--prose-lint] [--blind-check] [--report <file.md>] [--ignore-rule ACA-XX,...] | ledger <path> | self-test>"
    );
    process.exit(0);
  }

  try {
    if (cmd === "self-test") {
      console.log(JSON.stringify(runSelfTest(), null, 2));
      return;
    }
    if (cmd === "check") {
      const { target, strict, failOnPlaceholders, options } = parseCheckArgs(args.slice(1));
      const result = runCheck(target, options);
      console.log(JSON.stringify(result, null, 2));
      if (
        (strict && (result.status === "WARNINGS" || result.status === "NO_FILES")) ||
        (failOnPlaceholders && result.open_placeholders_count > 0)
      ) {
        process.exit(1);
      }
      return;
    }
    if (cmd === "ledger") {
      if (!args[1]) throw new Error("Missing target path. Usage: ledger <file_or_dir>");
      console.log(JSON.stringify(runLedger(args[1]), null, 2));
      return;
    }
    throw new Error(`Unknown subcommand: ${cmd}`);
  } catch (err) {
    console.error(`manuscript-guard error: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  collectFiles,
  convertDocxXmlToText,
  countWords,
  expandTexIncludes,
  extractAbstracts,
  extractDocxParts,
  extractDocxText,
  parseBibContent,
  runCheck,
  runLedger,
  runSelfTest,
  scanText,
};

if (require.main === module) {
  main();
}
