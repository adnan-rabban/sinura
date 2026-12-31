#!/usr/bin/env node
/**
 * sinura verify-bib.cjs (v1.6.1)
 * Opt-in, zero-dependency BibTeX (.bib), RIS (.ris), and single-DOI (--doi) registry verifier via Crossref, DataCite, DOI RA, OpenAlex, and Europe PMC.
 * Strictly separate from offline manuscript-guard.cjs: makes HTTPS requests ONLY when invoked explicitly.
 * Usage: node verify-bib.cjs <file.bib|file.ris | --doi <doi>> [--strict] [--fail-on-unverified] [--allow-retracted] [--lookup-missing-doi] [--mailto <email>] [--openalex-api-key <key>] [--timeout <ms>] [--json]
 */

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const VERSION = "1.6.1";
const ALLOWED_HOSTS = new Set([
  "api.crossref.org",
  "api.datacite.org",
  "doi.org",
  "api.openalex.org",
  "www.ebi.ac.uk",
]);
const DEFAULT_TIMEOUT_MS = 10000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const MAX_REF_FILE_BYTES = 20 * 1024 * 1024;
const DEFAULT_DELAY_MS = 150;
const STRICT_DOI_RE = /^10\.\d{4,9}\/[^\s"<>]+$/i;
const ARXIV_NEW_ID_RE = /^(\d{4}\.\d{4,5})(?:v\d+)?$/i;
const ARXIV_OLD_ID_RE = /^([a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?$/i;
const ARXIV_URL_RE =
  /arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Za-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?(?:[?#\s)\]}]|$)/i;
const ARXIV_INLINE_RE = /\barxiv:\s*(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?\b/i;
const PREPRINT_DOI_RE = /^10\.(?:48550\/arxiv\.|1101\/|2139\/ssrn\.|31219\/osf\.io|26434\/chemrxiv|20944\/preprints)/i;
const RETRACTED_TITLE_RE = /^(?:RETRACTED(?:\s+ARTICLE)?|WITHDRAWN(?:\s+ARTICLE)?)\s*:/i;
const CONCERN_TITLE_RE = /^EXPRESSION\s+OF\s+CONCERN\s*:/i;

function stripLatex(raw) {
  if (!raw) return "";
  let s = String(raw);
  // Common LaTeX accent macros -> base letter (e.g., {\"o}, \'e, \c{c}, \v{s})
  s = s.replace(/\\["'`^~=.uvHcdbkr]\s*\{([A-Za-z])\}/g, "$1");
  s = s.replace(/\\["'`^~=.](?=[A-Za-z])([A-Za-z])/g, "$1");
  s = s.replace(/\\([&%_#$])/g, "$1");
  // Unwrap inline formatting macros iteratively
  const unwrapRe =
    /\\(?:textit|textbf|emph|textrm|textsf|texttt|textsc|text|mathrm|mathbf|mathit|mbox|underline)\*?\{([^{}]*)\}/g;
  for (let pass = 0; pass < 4; pass++) {
    const next = s.replace(unwrapRe, "$1");
    if (next === s) break;
    s = next;
  }
  s = s
    .replace(/\\[a-zA-Z]+\*?/g, " ")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

function normalizeAsciiText(raw) {
  return stripLatex(raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function tokenizeTitle(raw) {
  const norm = normalizeAsciiText(raw)
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  if (!norm) return [];
  return norm.split(/\s+/).filter((t) => t.length >= 2);
}

function computeTitleSimilarity(localTitle, remoteTitle) {
  const a = tokenizeTitle(localTitle);
  const b = tokenizeTitle(remoteTitle);
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersect = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersect += 1;
  }
  const union = setA.size + setB.size - intersect;
  const jaccard = union > 0 ? intersect / union : 0;
  const minSize = Math.min(setA.size, setB.size);
  const containment = minSize > 0 ? intersect / minSize : 0;
  // Weight Jaccard primarily, while allowing subtitle differences when containment is high
  return Math.max(jaccard, containment * 0.85);
}

function splitTopLevelAnd(authorField) {
  const parts = [];
  let depth = 0;
  let start = 0;
  const str = String(authorField || "");
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "\\" && i + 1 < str.length) {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}" && depth > 0) depth -= 1;
    else if (depth === 0 && /\s/.test(ch)) {
      const m = str.slice(i).match(/^\s+and\s+/i);
      if (m) {
        parts.push(str.slice(start, i).trim());
        i += m[0].length - 1;
        start = i + 1;
      }
    }
  }
  const tail = str.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function cleanAuthorChars(raw) {
  return normalizeAsciiText(raw)
    .replace(/(?<=[a-z])['\u2019\u02bc](?=[a-z])/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSurnameFromSingleAuthor(rawAuthor) {
  const trimmed = String(rawAuthor || "").trim();
  if (!trimmed) return "";

  // Entirely brace-wrapped corporate author (e.g., "{World Health Organization}")
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < trimmed.length; i++) {
      if (trimmed[i] === "{") depth += 1;
      else if (trimmed[i] === "}") depth -= 1;
      if (depth === 0 && i < trimmed.length - 1) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) {
      return cleanAuthorChars(trimmed).replace(/-/g, " ").replace(/\s+/g, " ").trim();
    }
  }

  const clean = normalizeAsciiText(trimmed);
  if (clean.includes(",")) {
    return cleanAuthorChars(clean.split(",")[0]);
  }
  const tokens = cleanAuthorChars(trimmed)
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return "";
  // Handles both "First Last" and single-word Indonesian names (e.g., "Sukarno")
  return tokens[tokens.length - 1];
}

function extractFirstAuthorSurname(authorField) {
  const authors = splitTopLevelAnd(authorField);
  if (authors.length === 0) return "";
  return extractSurnameFromSingleAuthor(authors[0]);
}

function extractAllAuthorSurnames(authorField) {
  return splitTopLevelAnd(authorField)
    .map((a) => extractSurnameFromSingleAuthor(a))
    .filter(Boolean);
}

const AUTHOR_SUFFIX_RE = /^(?:jr|sr|ii|iii|iv|phd|md)$/i;

function normalizeRemoteAuthor(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (s.includes(",")) {
    return extractSurnameFromSingleAuthor(s);
  }
  return cleanAuthorChars(s);
}

function authorTokenMatches(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const compactA = a.replace(/[\s-]+/g, "");
  const compactB = b.replace(/[\s-]+/g, "");
  if (compactA.length >= 4 && compactA === compactB) return true;
  const lastA = a.split(/[\s-]+/).pop();
  const lastB = b.split(/[\s-]+/).pop();
  if (lastA && lastB && lastA.length >= 2 && lastA === lastB) return true;
  if (b.includes("-")) {
    const hyphenParts = b.split("-").filter((p) => p.length >= 3);
    if (hyphenParts.some((p) => p === a || (lastA && lastA.length >= 3 && p === lastA))) {
      return true;
    }
  }
  return false;
}

function authorsMatch(localAuthorField, remoteSurnames) {
  if (!localAuthorField || !Array.isArray(remoteSurnames) || remoteSurnames.length === 0) {
    return true;
  }
  const localFirst = extractFirstAuthorSurname(localAuthorField);
  if (!localFirst) return true;
  const remoteNorm = remoteSurnames.map(normalizeRemoteAuthor).filter(Boolean);
  if (remoteNorm.length === 0) return true;

  if (authorTokenMatches(localFirst, remoteNorm[0])) return true;
  if (remoteNorm.some((r) => authorTokenMatches(localFirst, r))) return true;

  // Fallback for Indonesian / East Asian name-order inversions (e.g. "Budi Santoso" vs "Budi, Santoso", "Wu Lei" vs "Wu")
  const localTokens = cleanAuthorChars(splitTopLevelAnd(localAuthorField)[0] || "")
    .split(/[\s-]+/)
    .filter((t) => t.length >= 2 && !AUTHOR_SUFFIX_RE.test(t));
  return localTokens.some((tok) => remoteNorm.some((r) => authorTokenMatches(tok, r)));
}

const MAX_HARD_COAUTHOR_LOCAL = 5;
const MAX_ADVISORY_COAUTHOR_LOCAL = 50;
const MAX_DISPLAYED_UNMATCHED_COAUTHORS = 5;

function inspectMissingCoauthors(
  localAuthorField,
  remoteSurnames,
  { minLocal = 2, maxLocal = MAX_HARD_COAUTHOR_LOCAL } = {}
) {
  if (!localAuthorField || !Array.isArray(remoteSurnames) || remoteSurnames.length < 2) {
    return { localCount: 0, missing: [] };
  }
  const localParts = splitTopLevelAnd(localAuthorField)
    .map((p) => p.trim())
    .filter((p) => p && !/^(?:others|et\s+al\.?|dkk\.?)$/i.test(p));
  if (localParts.length < minLocal || localParts.length > maxLocal) {
    return { localCount: localParts.length, missing: [] };
  }
  const remoteNorm = remoteSurnames.map(normalizeRemoteAuthor).filter(Boolean);
  if (remoteNorm.length < 2) {
    return { localCount: localParts.length, missing: [] };
  }

  const missing = [];
  for (let i = 1; i < localParts.length; i += 1) {
    const surname = extractSurnameFromSingleAuthor(localParts[i]);
    if (!surname) continue;
    if (remoteNorm.some((r) => authorTokenMatches(surname, r))) continue;
    const partTokens = cleanAuthorChars(localParts[i])
      .split(/[\s-]+/)
      .filter((t) => t.length >= 2 && !AUTHOR_SUFFIX_RE.test(t));
    const matchedInversion = partTokens.some((tok) => remoteNorm.some((r) => authorTokenMatches(tok, r)));
    if (!matchedInversion) {
      missing.push(surname);
    }
  }
  return { localCount: localParts.length, missing };
}

function findMissingCoauthors(localAuthorField, remoteSurnames, options = {}) {
  return inspectMissingCoauthors(localAuthorField, remoteSurnames, options).missing;
}

function deriveArxivDoi(entry) {
  if (!entry) return null;
  const rawEprint = stripLatex(entry.eprint || "").trim();
  const prefix = stripLatex(entry.archivePrefix || entry.eprintType || "").trim().toLowerCase();
  if (prefix && prefix !== "arxiv") {
    return null;
  }

  if (rawEprint) {
    const hasExplicitArxivPrefix = /^arxiv:/i.test(rawEprint);
    if (prefix === "arxiv" || hasExplicitArxivPrefix || (!prefix && Boolean(entry.primaryClass))) {
      const cleaned = rawEprint.replace(/^arxiv:\s*/i, "").trim();
      const nm = cleaned.match(ARXIV_NEW_ID_RE);
      if (nm) return `10.48550/arXiv.${nm[1]}`;
      const om = cleaned.match(ARXIV_OLD_ID_RE);
      if (om) return `10.48550/arXiv.${om[1]}`;
    }
  }

  for (const field of [entry.url, entry.howpublished, entry.note]) {
    if (!field) continue;
    const raw = stripLatex(field).trim();
    const um = raw.match(ARXIV_URL_RE);
    if (um) return `10.48550/arXiv.${um[1]}`;
  }

  for (const field of [entry.howpublished, entry.journal, entry.journalTitle, entry.note]) {
    if (!field) continue;
    const raw = stripLatex(field).trim();
    const im = raw.match(ARXIV_INLINE_RE);
    if (im) return `10.48550/arXiv.${im[1]}`;
  }

  return null;
}

function normalizeDoi(rawDoi) {
  if (!rawDoi) return { valid: false, normalized: null, raw: "" };
  let s = stripLatex(String(rawDoi)).trim();
  s = s.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  s = s.replace(/^doi:\s*/i, "");
  s = s.replace(/[.,;)\]]+$/, "").trim();
  if (!STRICT_DOI_RE.test(s)) {
    return { valid: false, normalized: null, raw: s };
  }
  if (s.includes("..") || s.includes("\\")) {
    return { valid: false, normalized: null, raw: s };
  }
  return { valid: true, normalized: s, raw: s };
}

function parseBibFields(body, stringMacros) {
  const fields = {};
  const len = body.length;
  let i = 0;

  const skipWsAndCommas = () => {
    while (i < len && (/\s/.test(body[i]) || body[i] === ",")) i += 1;
  };

  const readSingleValue = () => {
    while (i < len && /\s/.test(body[i])) i += 1;
    if (i >= len) return "";
    if (body[i] === "{") {
      i += 1;
      let depth = 1;
      let out = "";
      while (i < len && depth > 0) {
        const ch = body[i];
        if (ch === "\\" && i + 1 < len) {
          out += ch + body[i + 1];
          i += 2;
          continue;
        }
        if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
        out += ch;
        i += 1;
      }
      return out;
    }
    if (body[i] === '"') {
      i += 1;
      let depth = 0;
      let out = "";
      while (i < len) {
        const ch = body[i];
        if (ch === "\\" && i + 1 < len) {
          out += ch + body[i + 1];
          i += 2;
          continue;
        }
        if (ch === "{") depth += 1;
        else if (ch === "}" && depth > 0) depth -= 1;
        else if (ch === '"' && depth === 0) {
          i += 1;
          break;
        }
        out += ch;
        i += 1;
      }
      return out;
    }
    let tok = "";
    while (i < len && !/[\s,#}]/.test(body[i])) {
      tok += body[i];
      i += 1;
    }
    const lower = tok.toLowerCase();
    return stringMacros.has(lower) ? stringMacros.get(lower) : tok;
  };

  while (i < len) {
    skipWsAndCommas();
    if (i >= len) break;
    let name = "";
    while (i < len && /[a-zA-Z0-9_-]/.test(body[i])) {
      name += body[i];
      i += 1;
    }
    if (!name) {
      i += 1;
      continue;
    }
    while (i < len && /\s/.test(body[i])) i += 1;
    if (body[i] !== "=") continue;
    i += 1;

    let val = readSingleValue();
    while (i < len) {
      while (i < len && /\s/.test(body[i])) i += 1;
      if (body[i] === "#") {
        i += 1;
        val += readSingleValue();
      } else {
        break;
      }
    }
    fields[name.toLowerCase()] = val.trim();
  }

  return fields;
}

function parseBibEntries(text, relName = "references.bib") {
  const entries = [];
  const stringMacros = new Map();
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
    advance();

    const lowerType = type.toLowerCase();
    const contentStart = i;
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

    const rawContent = text.slice(contentStart, Math.max(contentStart, i - 1));
    if (lowerType === "string") {
      const sm = rawContent.match(/^\s*([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|\{([\s\S]*)\})\s*$/);
      if (sm) stringMacros.set(sm[1].toLowerCase(), sm[2] !== undefined ? sm[2] : sm[3]);
      continue;
    }
    if (lowerType === "preamble" || lowerType === "comment") {
      continue;
    }

    const commaIdx = rawContent.indexOf(",");
    if (commaIdx === -1) continue;
    const key = rawContent.slice(0, commaIdx).trim();
    if (!key) continue;

    const fields = parseBibFields(rawContent.slice(commaIdx + 1), stringMacros);
    const yearMatch =
      (fields.year && fields.year.match(/\b(\d{4})\b/)) ||
      (fields.date && fields.date.match(/\b(\d{4})\b/));
    const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : null;

    entries.push({
      key,
      type: lowerType,
      file: relName,
      line: entryLine,
      title: fields.title || "",
      author: fields.author || fields.editor || "",
      year,
      doi: fields.doi || "",
      url: fields.url || "",
      eprint: fields.eprint || "",
      archivePrefix: fields.archiveprefix || "",
      eprintType: fields.eprinttype || "",
      primaryClass: fields.primaryclass || "",
      howpublished: fields.howpublished || "",
      journal: fields.journal || "",
      journalTitle: fields.journaltitle || "",
      booktitle: fields.booktitle || "",
      note: fields.note || "",
    });
  }

  return entries;
}

const RIS_TYPE_MAP = Object.freeze({
  JOUR: "article",
  EJOUR: "article",
  JFULL: "article",
  CONF: "inproceedings",
  CPAPER: "inproceedings",
  BOOK: "book",
  EBOOK: "book",
  CHAP: "inbook",
  ECHAP: "inbook",
  THES: "phdthesis",
  RPRT: "techreport",
  COMP: "software",
  DATA: "dataset",
  ELEC: "online",
  GEN: "misc",
  UNPB: "unpublished",
});

function parseRisEntries(text, relName = "references.ris") {
  const cleanText = String(text || "").replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r?\n/);
  const entries = [];
  let current = null;
  let lastTag = null;
  let recordIdx = 0;

  const flush = () => {
    if (!current) return;
    const hasPayload =
      Boolean(current.title) ||
      Boolean(current.doi) ||
      current.authors.length > 0 ||
      current.editors.length > 0 ||
      Boolean(current.url);
    if (hasPayload) {
      recordIdx += 1;
      const authorField = (current.authors.length > 0 ? current.authors : current.editors).join(" and ");
      const yearRaw = current.py || current.y1 || current.da || "";
      const ym = yearRaw.match(/\b(\d{4})\b/);
      const year = ym ? Number.parseInt(ym[1], 10) : null;
      const surnameSlug = extractFirstAuthorSurname(authorField).replace(/[^a-z0-9]+/g, "");
      const key =
        current.id ||
        `ris_${recordIdx}_${surnameSlug || "entry"}${year !== null ? year : ""}`;
      const mappedType = RIS_TYPE_MAP[current.ty] || "misc";
      const venueVal = current.journal.trim();
      const isBookOrConf = mappedType === "inproceedings" || mappedType === "inbook";
      entries.push({
        key,
        type: mappedType,
        file: relName,
        line: current.line,
        title: current.title.trim(),
        author: authorField,
        year,
        doi: current.doi.trim(),
        url: current.url.trim(),
        eprint: "",
        archivePrefix: "",
        eprintType: "",
        primaryClass: "",
        howpublished: "",
        journal: isBookOrConf ? "" : venueVal,
        journalTitle: "",
        booktitle: isBookOrConf ? venueVal : "",
        note: "",
      });
    }
    current = null;
    lastTag = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const rawLine = lines[i];
    const m = rawLine.match(/^([A-Z0-9]{2})\s{1,2}-(?:\s+(.*)|\s*)$/);
    if (!m) {
      if (current && rawLine.trim() && (lastTag === "TI" || lastTag === "T1" || lastTag === "CT")) {
        current.title = `${current.title} ${rawLine.trim()}`.trim();
      }
      continue;
    }

    const tag = m[1];
    const val = (m[2] || "").trim();

    if (tag === "TY") {
      flush();
      current = {
        ty: val.toUpperCase(),
        line: lineNo,
        id: "",
        title: "",
        authors: [],
        editors: [],
        py: "",
        y1: "",
        da: "",
        doi: "",
        url: "",
        journal: "",
      };
      lastTag = tag;
      continue;
    }

    if (tag === "ER") {
      flush();
      continue;
    }

    if (!current) continue;
    lastTag = tag;

    if (tag === "ID" && val && !current.id) {
      current.id = val;
    } else if ((tag === "TI" || tag === "T1" || tag === "CT") && val) {
      if (!current.title) current.title = val;
    } else if ((tag === "AU" || tag === "A1") && val) {
      current.authors.push(val);
    } else if ((tag === "ED" || tag === "A2") && val) {
      current.editors.push(val);
    } else if (tag === "PY" && val && !current.py) {
      current.py = val;
    } else if (tag === "Y1" && val && !current.y1) {
      current.y1 = val;
    } else if (tag === "DA" && val && !current.da) {
      current.da = val;
    } else if (tag === "DO" && val && !current.doi) {
      current.doi = val;
    } else if (tag === "M3" && val && !current.doi && /(?:doi\.org\/|^doi:\s*|^10\.\d{4,9}\/)/i.test(val)) {
      current.doi = val;
    } else if ((tag === "UR" || tag === "L1" || tag === "L2") && val) {
      if (!current.doi && /doi\.org\/10\.\d{4,9}\//i.test(val)) {
        current.doi = val;
      }
      if (!current.url) current.url = val;
    } else if ((tag === "JF" || tag === "JO" || tag === "T2" || tag === "JA") && val) {
      const preferT2 = tag === "T2" && (current.ty === "CONF" || current.ty === "CPAPER" || current.ty === "CHAP" || current.ty === "ECHAP");
      if (!current.journal || tag === "JF" || preferT2) {
        current.journal = val;
      }
    }
  }

  flush();
  return entries;
}

function detectDuplicates(entries) {
  const keyGroups = new Map();
  const doiGroups = new Map();

  for (const e of entries) {
    if (!e || /^NEEDED_/i.test(e.key || "")) continue;
    const lowerKey = String(e.key || "").toLowerCase();
    if (lowerKey) {
      if (!keyGroups.has(lowerKey)) keyGroups.set(lowerKey, []);
      keyGroups.get(lowerKey).push(e);
    }
    const rawDoi = e.doi || deriveArxivDoi(e) || "";
    if (rawDoi) {
      const info = normalizeDoi(rawDoi);
      if (info.valid) {
        const lowerDoi = info.normalized.toLowerCase();
        if (!doiGroups.has(lowerDoi)) doiGroups.set(lowerDoi, { doi: info.normalized, entries: [] });
        doiGroups.get(lowerDoi).entries.push(e);
      }
    }
  }

  const duplicate_keys = [];
  for (const group of keyGroups.values()) {
    if (group.length > 1) {
      duplicate_keys.push({
        key: group[0].key,
        count: group.length,
        lines: group.map((e) => e.line),
      });
    }
  }

  const duplicate_dois = [];
  for (const { doi, entries: group } of doiGroups.values()) {
    if (group.length > 1) {
      duplicate_dois.push({
        doi,
        count: group.length,
        keys: group.map((e) => e.key),
        lines: group.map((e) => e.line),
      });
    }
  }

  return { duplicate_keys, duplicate_dois };
}

async function readResponseTextBounded(res, maxBytes) {
  if (typeof res.arrayBuffer === "function") {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error(`Response exceeded safety limit (${maxBytes} bytes).`);
    }
    return Buffer.from(ab).toString("utf8");
  }
  const txt = await res.text();
  if (Buffer.byteLength(txt, "utf8") > maxBytes) {
    throw new Error(`Response exceeded safety limit (${maxBytes} bytes).`);
  }
  return txt;
}

function redactSensitiveParams(text) {
  return String(text || "").replace(/([?&](?:api_key|apikey|key|token)=)[^&\s"'<>)}\]]+/gi, "$1[REDACTED]");
}

function decodeReferenceBuffer(buf) {
  if (!Buffer.isBuffer(buf)) return String(buf || "");
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString("utf16le");
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const body = Buffer.from(buf.subarray(2));
    body.swap16();
    return body.toString("utf16le");
  }
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

async function safeFetchJson(
  urlStr,
  { fetchImpl = globalThis.fetch, headers = {}, timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = DEFAULT_MAX_BYTES } = {}
) {
  if (typeof fetchImpl !== "function") {
    throw new Error("Global fetch is unavailable (Node.js >= 20 required).");
  }
  const parsedUrl = new URL(urlStr);
  if (parsedUrl.protocol !== "https:") {
    throw new Error(`Blocked non-HTTPS request protocol: ${parsedUrl.protocol}`);
  }
  if (!ALLOWED_HOSTS.has(parsedUrl.hostname)) {
    throw new Error(`Blocked request to non-allowlisted host: ${parsedUrl.hostname}`);
  }

  const init = {
    method: "GET",
    headers: { Accept: "application/json", ...headers },
    redirect: "error",
  };
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    init.signal = AbortSignal.timeout(timeoutMs);
  }

  let res;
  try {
    res = await fetchImpl(parsedUrl.toString(), init);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: redactSensitiveParams(err && err.message ? err.message : String(err)),
      data: null,
    };
  }

  if (res.status === 404) {
    return { ok: false, status: 404, error: null, data: null };
  }
  if (res.status === 429) {
    return { ok: false, status: 429, error: "Rate limited (HTTP 429)", data: null };
  }
  if (res.status < 200 || res.status >= 300) {
    return { ok: false, status: res.status, error: `HTTP ${res.status}`, data: null };
  }

  try {
    const text = await readResponseTextBounded(res, maxBytes);
    const data = JSON.parse(text);
    return { ok: true, status: res.status, error: null, data };
  } catch (err) {
    return {
      ok: false,
      status: res.status,
      error: `Invalid JSON response: ${redactSensitiveParams(err.message)}`,
      data: null,
    };
  }
}

function extractCrossrefRetraction(msg, title) {
  const rel = msg && msg.relation ? msg.relation : null;
  if (rel && Array.isArray(rel["is-retracted-by"]) && rel["is-retracted-by"].length > 0) {
    const first = rel["is-retracted-by"].find((r) => r && r.id) || rel["is-retracted-by"][0];
    const normNotice = first && first.id ? normalizeDoi(first.id) : null;
    return {
      source: "crossref",
      notice_doi: normNotice && normNotice.valid ? normNotice.normalized : first && first.id ? String(first.id) : null,
      reason: "Crossref relation is-retracted-by",
    };
  }
  if (Array.isArray(msg["updated-by"])) {
    const hit = msg["updated-by"].find(
      (u) => u && /retract|withdr[ae]w/i.test(`${u.type || ""} ${u.label || ""}`)
    );
    if (hit) {
      const normNotice = hit.DOI ? normalizeDoi(hit.DOI) : null;
      return {
        source: "crossref",
        notice_doi: normNotice && normNotice.valid ? normNotice.normalized : hit.DOI ? String(hit.DOI) : null,
        reason: `Crossref updated-by (${hit.type || hit.label || "retraction"})`,
      };
    }
  }
  if (Array.isArray(msg["update-to"])) {
    const hit = msg["update-to"].find(
      (u) => u && /retract|withdr[ae]w/i.test(`${u.type || ""} ${u.label || ""}`)
    );
    if (hit) {
      const normTarget = hit.DOI ? normalizeDoi(hit.DOI) : null;
      return {
        source: "crossref",
        notice_doi: msg.DOI || null,
        target_doi: normTarget && normTarget.valid ? normTarget.normalized : hit.DOI ? String(hit.DOI) : null,
        reason: `Cited DOI is a Crossref retraction/withdrawal notice (${hit.type || hit.label || "retraction"})`,
      };
    }
  }
  if (RETRACTED_TITLE_RE.test(String(title || "").trim())) {
    const isWithdrawn = /^WITHDRAWN/i.test(String(title || "").trim());
    return {
      source: "crossref",
      notice_doi: null,
      reason: isWithdrawn ? "Title carries WITHDRAWN prefix" : "Title carries RETRACTED prefix",
    };
  }
  return null;
}

function extractCrossrefConcern(msg, title) {
  const rel = msg && msg.relation ? msg.relation : null;
  if (rel && Array.isArray(rel["has-expression-of-concern"]) && rel["has-expression-of-concern"].length > 0) {
    const first = rel["has-expression-of-concern"].find((r) => r && r.id) || rel["has-expression-of-concern"][0];
    const normNotice = first && first.id ? normalizeDoi(first.id) : null;
    return {
      source: "crossref",
      notice_doi: normNotice && normNotice.valid ? normNotice.normalized : first && first.id ? String(first.id) : null,
      reason: "Crossref relation has-expression-of-concern",
    };
  }
  if (Array.isArray(msg["updated-by"])) {
    const hit = msg["updated-by"].find(
      (u) => u && /expression[ _-]of[ _-]concern/i.test(`${u.type || ""} ${u.label || ""}`)
    );
    if (hit) {
      const normNotice = hit.DOI ? normalizeDoi(hit.DOI) : null;
      return {
        source: "crossref",
        notice_doi: normNotice && normNotice.valid ? normNotice.normalized : hit.DOI ? String(hit.DOI) : null,
        reason: `Crossref updated-by (${hit.type || hit.label || "expression_of_concern"})`,
      };
    }
  }
  if (CONCERN_TITLE_RE.test(String(title || "").trim())) {
    return {
      source: "crossref",
      notice_doi: null,
      reason: "Title carries Expression of Concern prefix",
    };
  }
  return null;
}

function extractCrossrefPublishedVersion(msg) {
  const rel = msg && msg.relation ? msg.relation : null;
  if (!rel || !Array.isArray(rel["is-preprint-of"]) || rel["is-preprint-of"].length === 0) {
    return null;
  }
  for (const item of rel["is-preprint-of"]) {
    if (!item || !item.id) continue;
    const norm = normalizeDoi(item.id);
    if (norm.valid && norm.normalized.toLowerCase() !== String(msg.DOI || "").toLowerCase()) {
      return { doi: norm.normalized, source: "crossref" };
    }
  }
  return null;
}

function extractCrossrefMetadata(data) {
  const msg = data && data.message ? data.message : null;
  if (!msg) return null;
  const title = Array.isArray(msg.title) ? msg.title[0] || "" : msg.title || "";
  const years = [];
  for (const field of ["published-print", "published-online", "issued", "published", "created"]) {
    const dp = msg[field] && msg[field]["date-parts"];
    if (Array.isArray(dp) && Array.isArray(dp[0]) && typeof dp[0][0] === "number") {
      years.push(dp[0][0]);
    }
  }
  const authors = Array.isArray(msg.author)
    ? msg.author.map((a) => a.family || a.name || a.literal || "").filter(Boolean)
    : [];
  const retraction = extractCrossrefRetraction(msg, title);
  const concern = retraction ? null : extractCrossrefConcern(msg, title);
  const publishedVersion = extractCrossrefPublishedVersion(msg);
  let openAccessUrl = null;
  if (Array.isArray(msg.link)) {
    const pdfLink = msg.link.find(
      (l) => l && typeof l.URL === "string" && /^https:\/\//i.test(l.URL) && /pdf/i.test(String(l["content-type"] || ""))
    );
    const anyHttps = pdfLink || msg.link.find((l) => l && typeof l.URL === "string" && /^https:\/\//i.test(l.URL));
    if (anyHttps) openAccessUrl = anyHttps.URL;
  }
  const venues = [];
  if (Array.isArray(msg["container-title"])) {
    for (const v of msg["container-title"]) {
      if (typeof v === "string" && v.trim()) venues.push(v.trim());
    }
  }
  if (Array.isArray(msg["short-container-title"])) {
    for (const v of msg["short-container-title"]) {
      if (typeof v === "string" && v.trim()) venues.push(v.trim());
    }
  }
  if (msg.event && typeof msg.event === "object") {
    if (typeof msg.event.name === "string" && msg.event.name.trim()) venues.push(msg.event.name.trim());
    if (typeof msg.event.acronym === "string" && msg.event.acronym.trim()) venues.push(msg.event.acronym.trim());
  }
  return {
    source: "crossref",
    crossrefType: typeof msg.type === "string" ? msg.type.toLowerCase() : "",
    doi: msg.DOI || "",
    title,
    years: [...new Set(years)],
    authors,
    venues: [...new Set(venues)],
    retraction,
    concern,
    publishedVersion,
    openAccessUrl,
  };
}

function extractDataCiteMetadata(data) {
  const attrs = data && data.data && data.data.attributes ? data.data.attributes : null;
  if (!attrs) return null;
  const title =
    Array.isArray(attrs.titles) && attrs.titles[0] && attrs.titles[0].title
      ? attrs.titles[0].title
      : "";
  const years = [];
  if (typeof attrs.publicationYear === "number") years.push(attrs.publicationYear);
  const authors = Array.isArray(attrs.creators)
    ? attrs.creators.map((c) => c.familyName || c.name || "").filter(Boolean)
    : [];
  const resourceTypeGeneral =
    attrs.types && attrs.types.resourceTypeGeneral ? String(attrs.types.resourceTypeGeneral) : "";
  const relList = Array.isArray(attrs.relatedIdentifiers) ? attrs.relatedIdentifiers : [];
  const hasVersionRelation = relList.some(
    (rel) => rel && String(rel.relationType || "").toLowerCase() === "hasversion"
  );

  let retraction = null;
  const retractRel = relList.find(
    (rel) => rel && String(rel.relationType || "").toLowerCase() === "isretractedby"
  );
  if (retractRel) {
    const normNotice = retractRel.relatedIdentifier ? normalizeDoi(retractRel.relatedIdentifier) : null;
    retraction = {
      source: "datacite",
      notice_doi:
        normNotice && normNotice.valid
          ? normNotice.normalized
          : retractRel.relatedIdentifier
            ? String(retractRel.relatedIdentifier)
            : null,
      reason: "DataCite relatedIdentifier IsRetractedBy",
    };
  } else if (RETRACTED_TITLE_RE.test(String(title || "").trim())) {
    retraction = {
      source: "datacite",
      notice_doi: null,
      reason: "Title carries RETRACTED prefix",
    };
  }

  let publishedVersion = null;
  const selfDoiLower = String(attrs.doi || "").toLowerCase();
  for (const rel of relList) {
    if (!rel || !rel.relatedIdentifier) continue;
    const relType = String(rel.relationType || "").toLowerCase();
    const idType = String(rel.relatedIdentifierType || "").toUpperCase();
    if (
      idType === "DOI" &&
      (relType === "isversionof" || relType === "ispreviousversionof" || relType === "ispublishedin")
    ) {
      const norm = normalizeDoi(rel.relatedIdentifier);
      if (
        norm.valid &&
        norm.normalized.toLowerCase() !== selfDoiLower &&
        !/^10\.(?:48550\/arxiv\.|5281\/zenodo\.)/i.test(norm.normalized)
      ) {
        publishedVersion = { doi: norm.normalized, source: "datacite" };
        break;
      }
    }
  }

  const openAccessUrl =
    typeof attrs.url === "string" && /^https:\/\//i.test(attrs.url.trim()) ? attrs.url.trim() : null;

  return {
    source: "datacite",
    doi: attrs.doi || "",
    title,
    years,
    authors,
    resourceTypeGeneral,
    hasVersionRelation,
    retraction,
    publishedVersion,
    openAccessUrl,
  };
}

function isPreprintDoiOrSource(doi, doiSource) {
  return doiSource === "derived_arxiv_eprint" || PREPRINT_DOI_RE.test(String(doi || ""));
}

const VENUE_STOP_WORDS = new Set([
  "the", "of", "and", "in", "on", "for", "to", "a", "an", "at", "by", "with", "from",
  "et", "de", "la", "le", "les", "du", "des", "und", "fur", "der", "die", "das",
  "journal", "j", "proc", "proceedings", "int", "intl", "international",
  "conf", "conference", "trans", "transactions", "ann", "annual", "symp", "symposium",
  "workshop", "letters", "lett", "bull", "bulletin", "rev", "review", "vol", "no", "series",
]);

const PREPRINT_VENUE_RE =
  /\b(?:arxiv|biorxiv|medrxiv|chemrxiv|ssrn|preprint|research\s+square|zenodo|osf\s+preprints)\b/i;

const UMBRELLA_SERIES_RE =
  /\b(?:lecture\s+notes\s+in|proceedings\s+of\s+machine\s+learning\s+research|pmlr|procedia|conference\s+series|conference\s+proceedings|web\s+of\s+conferences|ceur\s+workshop|studies\s+in\s+computational\s+intelligence|advances\s+in\s+intelligent\s+systems|communications\s+in\s+computer\s+and\s+information\s+science|aip\s+conf)\b/i;

const VENUE_ALIAS_RULES = [
  [/\b(?:neurips|nips)\b/, /\bneural\s+information\s+processing\s+systems\b/],
  [/\bnaacl\b/, /\bnorth\s+american\s+chapter\b/],
  [/\bcoling\b/, /\bcomputational\s+linguistics\b/],
  [/\bcorl\b/, /\brobot\s+learning\b/],
  [/\bwww\b/, /\bweb\s+conference\b/],
  [/\bcacm\b/, /\bcommunications\s+of\s+the\s+acm\b/],
  [/\bsiggraph\b/, /\btransactions\s+on\s+graphics\b/],
  [/\bsigmod\b/, /\bmanagement\s+of\s+data\b/],
  [/\bubicomp\b/, /\binteractive\s+mobile\s+wearable\b/],
  [/\binterspeech\b/, /\bspeech\s+communication\b/],
  [/\bcvpr\b/, /\bcomputer\s+vision\s+and\s+pattern\s+recognition\b/],
  [/\biccv\b/, /\binternational\s+conference\s+on\s+computer\s+vision\b/],
  [/\beccv\b/, /\beuropean\s+conference\s+on\s+computer\s+vision\b/],
  [/\bicml\b/, /\binternational\s+conference\s+on\s+machine\s+learning\b/],
  [/\biclr\b/, /\blearning\s+representations\b/],
  [/\bjmlr\b/, /\bmachine\s+learning\s+research\b/],
  [/\bpnas\b/, /\bnational\s+academy\s+of\s+sciences\b/],
  [/\bnejm\b/, /\bnew\s+england\s+journal\s+of\s+medicine\b/],
  [/\bjama\b/, /\bamerican\s+medical\s+association\b/],
  [/\bbmj\b/, /\bbritish\s+medical\s+journal\b/],
];

function normalizeVenueText(raw) {
  const decoded = String(raw || "")
    .replace(/&amp;/gi, " and ")
    .replace(/&(?:ndash|mdash|minus);/gi, "-")
    .replace(/&#x?[0-9a-f]+;/gi, " ")
    .replace(/\\&/g, " and ")
    .replace(/&/g, " and ");
  return normalizeAsciiText(decoded)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function venueInitials(normText) {
  return normText
    .split(/\s+/)
    .filter((t) => t && !/^(?:of|the|and|in|on|for|to|a|an|at|by)$/.test(t))
    .map((t) => t[0])
    .join("");
}

function isVenueCompatible(claimedVenue, remoteVenues) {
  const normClaim = normalizeVenueText(claimedVenue);
  if (!normClaim || PREPRINT_VENUE_RE.test(normClaim)) return true;

  const claimTokens = normClaim.split(/\s+/).filter((t) => t.length >= 2 && !VENUE_STOP_WORDS.has(t));
  const claimAllTokens = normClaim.split(/\s+/).filter(Boolean);
  const claimCompact = normClaim.replace(/\s+/g, "");
  const claimInits = venueInitials(normClaim);

  for (const rv of remoteVenues) {
    const normRemote = normalizeVenueText(rv);
    if (!normRemote || PREPRINT_VENUE_RE.test(normRemote)) return true;
    if (
      normClaim === normRemote ||
      (normClaim.length >= 4 && normRemote.includes(normClaim)) ||
      (normRemote.length >= 4 && normClaim.includes(normRemote))
    ) {
      return true;
    }

    for (const [aRe, bRe] of VENUE_ALIAS_RULES) {
      if ((aRe.test(normClaim) && bRe.test(normRemote)) || (bRe.test(normClaim) && aRe.test(normRemote))) {
        return true;
      }
    }

    const remoteTokens = normRemote.split(/\s+/).filter((t) => t.length >= 2 && !VENUE_STOP_WORDS.has(t));
    // Exact or abbreviated-prefix token overlap (e.g. "mach" <-> "machine", "intell" <-> "intelligence")
    for (const ct of claimTokens) {
      for (const rt of remoteTokens) {
        if (ct === rt) return true;
        if (ct.length >= 3 && rt.startsWith(ct)) return true;
        if (rt.length >= 3 && ct.startsWith(rt)) return true;
      }
    }

    // Acronym / initialism match (e.g. "PNAS", "JMLR", "CVPR", "NEJM")
    const remoteInits = venueInitials(normRemote);
    const remoteCompact = normRemote.replace(/\s+/g, "");
    for (const tok of claimAllTokens) {
      if (tok.length >= 3 && (remoteInits.includes(tok) || remoteCompact.includes(tok))) {
        return true;
      }
    }
    if (claimCompact.length >= 3 && remoteInits.includes(claimCompact)) return true;
    if (claimInits.length >= 3 && remoteCompact.includes(claimInits)) return true;
  }

  return false;
}

function compareEntryWithRemote(entry, remote, { doiSource = null } = {}) {
  const notes = [];
  const mismatches = [];

  let titleSim = null;
  if (entry.title && remote.title) {
    titleSim = Number(computeTitleSimilarity(entry.title, remote.title).toFixed(3));
    if (titleSim < 0.55) {
      mismatches.push(`Title mismatch (similarity ${titleSim}; remote: "${remote.title}")`);
    }
  }

  const authorOk = authorsMatch(entry.author, remote.authors);
  if (!authorOk) {
    mismatches.push(
      `Author mismatch (local first surname: "${extractFirstAuthorSurname(entry.author)}", remote: "${remote.authors.slice(0, 3).join(", ")}")`
    );
  } else {
    const { localCount, missing: missingCoauthors } = inspectMissingCoauthors(entry.author, remote.authors, {
      minLocal: 2,
      maxLocal: MAX_ADVISORY_COAUTHOR_LOCAL,
    });
    if (missingCoauthors.length > 0) {
      if (localCount <= MAX_HARD_COAUTHOR_LOCAL) {
        mismatches.push(
          `Co-author mismatch (unmatched local surname(s): "${missingCoauthors.join(", ")}", remote: "${remote.authors.slice(0, 5).join(", ")}")`
        );
      } else {
        // Long author lists (6-50) stay non-blocking to avoid consortium false positives, but must not be silent.
        const shown = missingCoauthors.slice(0, MAX_DISPLAYED_UNMATCHED_COAUTHORS).join(", ");
        const overflow =
          missingCoauthors.length > MAX_DISPLAYED_UNMATCHED_COAUTHORS
            ? `, +${missingCoauthors.length - MAX_DISPLAYED_UNMATCHED_COAUTHORS} more`
            : "";
        notes.push(`Check co-authors manually; not found in the registry record: "${shown}${overflow}".`);
      }
    }
  }

  let yearMatched = true;
  if (entry.year !== null && remote.years.length > 0) {
    const exact = remote.years.includes(entry.year);
    const withinOne = remote.years.some((y) => Math.abs(y - entry.year) <= 1);
    if (!exact && withinOne) {
      notes.push(
        `Publication year differs by 1 (local: ${entry.year}, remote: ${remote.years.join("/")}; common for early-access vs. issue publication).`
      );
    } else if (!withinOne) {
      const maxRemoteYear = Math.max(...remote.years);
      const isConceptOrZenodoSoftware =
        remote.source === "datacite" &&
        (Boolean(remote.hasVersionRelation) ||
          (String(remote.resourceTypeGeneral || "").toLowerCase() === "software" &&
            /^10\.5281\/zenodo\./i.test(remote.doi || "")));
      if (
        isConceptOrZenodoSoftware &&
        entry.year < maxRemoteYear &&
        titleSim !== null &&
        titleSim >= 0.85 &&
        authorOk
      ) {
        notes.push(
          `DataCite concept/software DOI resolved to newer release year ${maxRemoteYear} (cited: ${entry.year}); title and author verified.`
        );
      } else {
        yearMatched = false;
        mismatches.push(`Year mismatch (local: ${entry.year}, remote: ${remote.years.join("/")})`);
      }
    }
  }

  // Crossref venue/journal consistency check (tolerant of abbreviations, acronyms, aliases, preprints, and umbrella series)
  const localJournal = String(entry.journal || entry.journalTitle || "").trim();
  const claimedVenue = localJournal || String(entry.booktitle || "").trim();
  if (claimedVenue && Array.isArray(remote.venues) && remote.venues.length > 0) {
    const isUmbrellaSeries = remote.venues.some((rv) => UMBRELLA_SERIES_RE.test(normalizeVenueText(rv)));
    if (!isUmbrellaSeries && !isVenueCompatible(claimedVenue, remote.venues)) {
      const isJournalHardCheck =
        Boolean(localJournal) && (!remote.crossrefType || remote.crossrefType === "journal-article");
      if (isJournalHardCheck) {
        mismatches.push(`Venue mismatch (local: "${claimedVenue}", remote: "${remote.venues[0]}")`);
      } else {
        notes.push(
          `Venue differs from Crossref container-title (local: "${claimedVenue}", remote: "${remote.venues[0]}"); verify conference or series name manually.`
        );
      }
    }
  }

  // Retraction always takes priority over METADATA_MISMATCH (e.g. publisher prepended "RETRACTED: " to title)
  if (remote.retraction) {
    const res = {
      status: "RETRACTED_WORK",
      registry: remote.source,
      title_similarity: titleSim,
      remote_title: remote.title,
      remote_years: remote.years,
      remote_first_author: remote.authors[0] || null,
      retraction_evidence: remote.retraction,
      notes,
    };
    if (mismatches.length > 0) {
      res.issues = mismatches;
    }
    return res;
  }

  if (mismatches.length > 0 || !yearMatched) {
    const mismatchRes = {
      status: "METADATA_MISMATCH",
      registry: remote.source,
      title_similarity: titleSim,
      remote_title: remote.title,
      remote_years: remote.years,
      remote_first_author: remote.authors[0] || null,
      issues: mismatches,
      notes,
    };
    if (remote.concern) {
      mismatchRes.concern_evidence = remote.concern;
      mismatchRes.notes.push("Publisher issued an expression of concern; read the notice before citing.");
    }
    return mismatchRes;
  }

  if (remote.concern) {
    notes.push("Publisher issued an expression of concern; read the notice before citing.");
  }

  const verified = {
    status: remote.concern ? "EXPRESSION_OF_CONCERN" : "VERIFIED",
    registry: remote.source,
    title_similarity: titleSim,
    remote_title: remote.title,
    remote_years: remote.years,
    remote_first_author: remote.authors[0] || null,
    notes,
  };
  if (remote.concern) {
    verified.concern_evidence = remote.concern;
  }
  if (remote.openAccessUrl) {
    verified.open_access_url = remote.openAccessUrl;
  }
  if (remote.publishedVersion && isPreprintDoiOrSource(remote.doi || entry.doi, doiSource)) {
    verified.published_version = remote.publishedVersion;
    verified.notes.push(
      `Preprint has a peer-reviewed published version (${remote.publishedVersion.doi}); consider updating this citation.`
    );
  }
  return verified;
}

function extractOpenAlexCandidate(work) {
  if (!work) return null;
  const title = work.display_name || work.title || "";
  const doiRaw = work.doi ? String(work.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "") : "";
  const years = typeof work.publication_year === "number" ? [work.publication_year] : [];
  const authors = Array.isArray(work.authorships)
    ? work.authorships
        .map((a) => (a && a.author && a.author.display_name ? extractSurnameFromSingleAuthor(a.author.display_name) : ""))
        .filter(Boolean)
    : [];
  const retraction = work.is_retracted === true
    ? { source: "openalex", notice_doi: null, reason: "OpenAlex work marked is_retracted: true" }
    : null;
  let publishedVersion = null;
  const primaryLoc = work.primary_location;
  if (
    primaryLoc &&
    primaryLoc.source &&
    (primaryLoc.source.type === "journal" || primaryLoc.source.type === "conference") &&
    doiRaw &&
    !PREPRINT_DOI_RE.test(doiRaw)
  ) {
    publishedVersion = {
      doi: doiRaw,
      venue: primaryLoc.source.display_name || null,
      year: years[0] || null,
      source: "openalex",
    };
  }
  const openAccessUrl =
    (work.open_access && typeof work.open_access.oa_url === "string" && /^https:\/\//i.test(work.open_access.oa_url)
      ? work.open_access.oa_url
      : null) ||
    (work.best_oa_location &&
    typeof work.best_oa_location.pdf_url === "string" &&
    /^https:\/\//i.test(work.best_oa_location.pdf_url)
      ? work.best_oa_location.pdf_url
      : null);
  return { source: "openalex", doi: doiRaw, title, years, authors, retraction, publishedVersion, openAccessUrl };
}

function extractEuropePmcCandidate(item) {
  if (!item) return null;
  const title = String(item.title || "").replace(/<[^>]+>/g, "").trim();
  const normDoi = item.doi ? normalizeDoi(item.doi) : null;
  const doi = normDoi && normDoi.valid ? normDoi.normalized : "";
  const parsedYear = Number.parseInt(String(item.pubYear || ""), 10);
  const years = Number.isInteger(parsedYear) && parsedYear >= 1800 && parsedYear <= 2100 ? [parsedYear] : [];

  let authors = [];
  if (item.authorList && Array.isArray(item.authorList.author) && item.authorList.author.length > 0) {
    authors = item.authorList.author
      .map((a) => (a && (a.lastName || a.collectiveName || a.fullName)) || "")
      .filter(Boolean);
  } else if (typeof item.authorString === "string" && item.authorString.trim()) {
    authors = item.authorString
      .split(",")
      .map((part) => part.trim().replace(/\.$/, "").replace(/\s+[A-Z]{1,4}$/, "").trim())
      .filter(Boolean);
  }

  const pubTypes = item.pubTypeList && Array.isArray(item.pubTypeList.pubType) ? item.pubTypeList.pubType : [];
  const isRetracted =
    pubTypes.some((pt) => /retracted\s+publication/i.test(String(pt || ""))) ||
    RETRACTED_TITLE_RE.test(title);
  const retraction = isRetracted
    ? { source: "europe_pmc", notice_doi: null, reason: "Europe PMC pubType Retracted Publication" }
    : null;
  const isConcern =
    !retraction &&
    (pubTypes.some((pt) => /expression\s+of\s+concern/i.test(String(pt || ""))) || CONCERN_TITLE_RE.test(title));
  const concern = isConcern
    ? { source: "europe_pmc", notice_doi: null, reason: "Europe PMC pubType Expression of Concern" }
    : null;

  let openAccessUrl = null;
  if (item.isOpenAccess === "Y" && item.pmcid) {
    openAccessUrl = `https://europepmc.org/article/PMC/${encodeURIComponent(String(item.pmcid).trim())}`;
  } else if (item.fullTextUrlList && Array.isArray(item.fullTextUrlList.fullTextUrl)) {
    const oaLink = item.fullTextUrlList.fullTextUrl.find(
      (u) => u && typeof u.url === "string" && /^https:\/\//i.test(u.url) && /open/i.test(String(u.availability || ""))
    );
    if (oaLink) openAccessUrl = oaLink.url;
  }

  return { source: "europe_pmc", doi, title, years, authors, retraction, concern, openAccessUrl };
}

function isHighConfidenceCandidate(entry, cand, sim) {
  if (!cand || typeof sim !== "number") return false;
  const hasBothYears = entry.year !== null && Array.isArray(cand.years) && cand.years.length > 0;
  if (hasBothYears && !cand.years.some((y) => Math.abs(y - entry.year) <= 2)) {
    return false;
  }
  const hasBothAuthors = Boolean(entry.author) && Array.isArray(cand.authors) && cand.authors.length > 0;
  if (hasBothAuthors && !authorsMatch(entry.author, cand.authors)) {
    return false;
  }
  const minSim = hasBothYears && hasBothAuthors ? 0.65 : 0.9;
  return sim >= minSim;
}

function buildUserAgent(mailto) {
  const contact = mailto ? `; mailto:${mailto}` : "";
  return `sinura-verify-bib/${VERSION} (https://github.com/adnan-rabban/sinura${contact})`;
}

async function lookupMissingDoiCandidate(entry, ctx) {
  if (!entry.title) {
    return { status: "UNVERIFIED_NO_DOI", message: "No DOI and no title available for lookup." };
  }
  const headers = { "User-Agent": buildUserAgent(ctx.mailto) };

  // 1. OpenAlex when an explicit API key is supplied (OpenAlex 2026 requires api_key for reliable search)
  if (ctx.openalexApiKey) {
    const oaUrl = `https://api.openalex.org/works?search=${encodeURIComponent(stripLatex(entry.title))}&per-page=3&api_key=${encodeURIComponent(ctx.openalexApiKey)}`;
    const oaRes = await safeFetchJson(oaUrl, {
      fetchImpl: ctx.fetchImpl,
      headers,
      timeoutMs: ctx.timeoutMs,
      maxBytes: ctx.maxBytes,
    });
    if (oaRes.ok && oaRes.data && Array.isArray(oaRes.data.results)) {
      for (const work of oaRes.data.results) {
        const cand = extractOpenAlexCandidate(work);
        const sim = computeTitleSimilarity(entry.title, cand.title);
        if (isHighConfidenceCandidate(entry, cand, sim)) {
          if (cand.retraction) {
            return {
              status: "RETRACTED_WORK",
              registry: "openalex",
              title_similarity: Number(sim.toFixed(3)),
              suggested_doi: cand.doi || null,
              remote_title: cand.title,
              remote_years: cand.years,
              retraction_evidence: cand.retraction,
              notes: ["Matched OpenAlex record is marked retracted; do not cite without acknowledging retraction."],
            };
          }
          const matched = {
            status: "SUGGESTED_MATCH",
            registry: "openalex",
            title_similarity: Number(sim.toFixed(3)),
            suggested_doi: cand.doi || null,
            remote_title: cand.title,
            remote_years: cand.years,
            notes: ["Candidate found via OpenAlex title search; confirm manually before adding DOI to .bib."],
          };
          if (cand.publishedVersion) {
            matched.published_version = cand.publishedVersion;
          }
          if (cand.openAccessUrl) {
            matched.open_access_url = cand.openAccessUrl;
          }
          return matched;
        }
      }
      // Fall through to Crossref / Europe PMC if OpenAlex returned no qualifying candidate
    }
    if (oaRes.status === 429) {
      // Fall through to Crossref bibliographic search if OpenAlex rate-limits
    } else if (oaRes.status === 0 || oaRes.status >= 500) {
      return { status: "NETWORK_ERROR", message: `OpenAlex lookup failed: ${oaRes.error}` };
    }
  }

  // 2. Fallback / keyless title lookup via Crossref bibliographic search
  const queryParts = [stripLatex(entry.title), extractFirstAuthorSurname(entry.author)].filter(Boolean).join(" ");
  const mailtoParam = ctx.mailto ? `&mailto=${encodeURIComponent(ctx.mailto)}` : "";
  const crUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(queryParts)}&rows=3${mailtoParam}`;
  const crRes = await safeFetchJson(crUrl, {
    fetchImpl: ctx.fetchImpl,
    headers,
    timeoutMs: ctx.timeoutMs,
    maxBytes: ctx.maxBytes,
  });

  if (crRes.status === 429) {
    return { status: "RATE_LIMITED", message: crRes.error };
  }
  if (!crRes.ok) {
    return { status: "NETWORK_ERROR", message: `Crossref title lookup failed: ${crRes.error || `HTTP ${crRes.status}`}` };
  }

  const items = crRes.data && crRes.data.message && Array.isArray(crRes.data.message.items) ? crRes.data.message.items : [];
  for (const item of items) {
    const cand = extractCrossrefMetadata({ message: item });
    if (!cand) continue;
    const sim = computeTitleSimilarity(entry.title, cand.title);
    if (isHighConfidenceCandidate(entry, cand, sim)) {
      if (cand.retraction) {
        return {
          status: "RETRACTED_WORK",
          registry: "crossref",
          title_similarity: Number(sim.toFixed(3)),
          suggested_doi: cand.doi || null,
          remote_title: cand.title,
          remote_years: cand.years,
          retraction_evidence: cand.retraction,
          notes: ["Matched Crossref record is marked retracted; do not cite without acknowledging retraction."],
        };
      }
      if (cand.concern) {
        return {
          status: "EXPRESSION_OF_CONCERN",
          registry: "crossref",
          title_similarity: Number(sim.toFixed(3)),
          suggested_doi: cand.doi || null,
          remote_title: cand.title,
          remote_years: cand.years,
          concern_evidence: cand.concern,
          notes: ["Matched Crossref record has an expression of concern; read the notice before citing."],
        };
      }
      return {
        status: "SUGGESTED_MATCH",
        registry: "crossref",
        title_similarity: Number(sim.toFixed(3)),
        suggested_doi: cand.doi || null,
        remote_title: cand.title,
        remote_years: cand.years,
        notes: [
          ctx.openalexApiKey
            ? "Candidate found via Crossref title fallback; confirm manually before adding DOI to .bib."
            : "Candidate found via Crossref title search (pass --openalex-api-key or OPENALEX_API_KEY to query OpenAlex first); confirm manually before adding DOI.",
        ],
      };
    }
  }

  // 3. Free keyless biomedical fallback via Europe PMC (www.ebi.ac.uk)
  const cleanTitle = stripLatex(entry.title).replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  if (cleanTitle) {
    const epmcUrl = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(`TITLE:"${cleanTitle}"`)}&format=json&resultType=core&pageSize=3`;
    const epmcRes = await safeFetchJson(epmcUrl, {
      fetchImpl: ctx.fetchImpl,
      headers,
      timeoutMs: ctx.timeoutMs,
      maxBytes: ctx.maxBytes,
    });
    if (epmcRes.ok && epmcRes.data && epmcRes.data.resultList && Array.isArray(epmcRes.data.resultList.result)) {
      for (const item of epmcRes.data.resultList.result) {
        const cand = extractEuropePmcCandidate(item);
        if (!cand || !cand.title) continue;
        const sim = computeTitleSimilarity(entry.title, cand.title);
        if (isHighConfidenceCandidate(entry, cand, sim)) {
          if (cand.retraction) {
            return {
              status: "RETRACTED_WORK",
              registry: "europe_pmc",
              title_similarity: Number(sim.toFixed(3)),
              suggested_doi: cand.doi || null,
              remote_title: cand.title,
              remote_years: cand.years,
              retraction_evidence: cand.retraction,
              notes: ["Matched Europe PMC record is marked retracted; do not cite without acknowledging retraction."],
            };
          }
          if (cand.concern) {
            return {
              status: "EXPRESSION_OF_CONCERN",
              registry: "europe_pmc",
              title_similarity: Number(sim.toFixed(3)),
              suggested_doi: cand.doi || null,
              remote_title: cand.title,
              remote_years: cand.years,
              concern_evidence: cand.concern,
              notes: ["Matched Europe PMC record has an expression of concern; read the notice before citing."],
            };
          }
          const matched = {
            status: "SUGGESTED_MATCH",
            registry: "europe_pmc",
            title_similarity: Number(sim.toFixed(3)),
            suggested_doi: cand.doi || null,
            remote_title: cand.title,
            remote_years: cand.years,
            notes: ["Candidate found via Europe PMC title fallback; confirm manually before adding DOI to .bib."],
          };
          if (cand.openAccessUrl) {
            matched.open_access_url = cand.openAccessUrl;
          }
          return matched;
        }
      }
    }
  }

  return {
    status: "UNVERIFIED_NO_DOI",
    message: "No high-confidence candidate match found for title.",
  };
}

async function verifySingleEntry(entry, ctx) {
  const derivedArxivDoi = !entry.doi ? deriveArxivDoi(entry) : null;
  const effectiveRawDoi = entry.doi || derivedArxivDoi || "";
  const doiSource = entry.doi ? null : derivedArxivDoi ? "derived_arxiv_eprint" : null;
  const base = {
    key: entry.key,
    file: entry.file,
    line: entry.line,
    type: entry.type,
    doi: effectiveRawDoi ? normalizeDoi(effectiveRawDoi).raw : null,
  };
  if (doiSource) {
    base.doi_source = doiSource;
  }

  if (/^NEEDED_/i.test(entry.key)) {
    return { ...base, status: "SKIPPED_PLACEHOLDER", message: "Intentional Tier 1 placeholder key (ACA-01)." };
  }

  if (!effectiveRawDoi) {
    if (!ctx.lookupMissingDoi) {
      return {
        ...base,
        status: "UNVERIFIED_NO_DOI",
        message: "No DOI field in entry (pass --lookup-missing-doi to search candidate matches).",
      };
    }
    const looked = await lookupMissingDoiCandidate(entry, ctx);
    return { ...base, ...looked };
  }

  const doiInfo = normalizeDoi(effectiveRawDoi);
  if (!doiInfo.valid) {
    return {
      ...base,
      status: "INVALID_DOI_FORMAT",
      message: `Malformed DOI "${doiInfo.raw}": expected standard syntax 10.XXXX/...`,
    };
  }

  const encodedDoi = encodeURIComponent(doiInfo.normalized);
  const headers = { "User-Agent": buildUserAgent(ctx.mailto) };
  const mailtoQuery = ctx.mailto ? `?mailto=${encodeURIComponent(ctx.mailto)}` : "";

  // Stage 1: Crossref REST API (skip guaranteed 404 when DOI was derived from arXiv eprint -> DataCite)
  if (doiSource !== "derived_arxiv_eprint") {
    const crUrl = `https://api.crossref.org/works/${encodedDoi}${mailtoQuery}`;
    const crRes = await safeFetchJson(crUrl, {
      fetchImpl: ctx.fetchImpl,
      headers,
      timeoutMs: ctx.timeoutMs,
      maxBytes: ctx.maxBytes,
    });

    if (crRes.ok) {
      const meta = extractCrossrefMetadata(crRes.data);
      if (!meta) {
        return { ...base, doi: doiInfo.normalized, status: "NETWORK_ERROR", message: "Unexpected Crossref payload shape." };
      }
      return { ...base, doi: doiInfo.normalized, ...compareEntryWithRemote(entry, meta, { doiSource }) };
    }
    if (crRes.status === 429) {
      return { ...base, doi: doiInfo.normalized, status: "RATE_LIMITED", message: crRes.error };
    }
    if (crRes.status !== 404) {
      return {
        ...base,
        doi: doiInfo.normalized,
        status: "NETWORK_ERROR",
        message: `Crossref query failed: ${crRes.error || `HTTP ${crRes.status}`}`,
      };
    }
  }

  // Stage 2: DataCite REST API fallback (prevents false 404 on arXiv, Zenodo, Dryad, OSF, Figshare DOIs)
  const dcUrl = `https://api.datacite.org/dois/${encodedDoi}`;
  const dcRes = await safeFetchJson(dcUrl, {
    fetchImpl: ctx.fetchImpl,
    headers,
    timeoutMs: ctx.timeoutMs,
    maxBytes: ctx.maxBytes,
  });

  if (dcRes.ok) {
    const meta = extractDataCiteMetadata(dcRes.data);
    if (!meta) {
      return { ...base, doi: doiInfo.normalized, status: "NETWORK_ERROR", message: "Unexpected DataCite payload shape." };
    }
    return { ...base, doi: doiInfo.normalized, ...compareEntryWithRemote(entry, meta) };
  }
  if (dcRes.status === 429) {
    return { ...base, doi: doiInfo.normalized, status: "RATE_LIMITED", message: dcRes.error };
  }
  if (dcRes.status !== 404) {
    return {
      ...base,
      doi: doiInfo.normalized,
      status: "NETWORK_ERROR",
      message: `DataCite fallback failed: ${dcRes.error || `HTTP ${dcRes.status}`}`,
    };
  }

  // Stage 3: DOI Registration Agency check (handles mEDRA, JaLC, CNKI, KISTI, etc. without false DOI_NOT_FOUND)
  const raUrl = `https://doi.org/doiRA/${encodedDoi}`;
  const raRes = await safeFetchJson(raUrl, {
    fetchImpl: ctx.fetchImpl,
    headers,
    timeoutMs: ctx.timeoutMs,
    maxBytes: ctx.maxBytes,
  });

  if (raRes.ok && Array.isArray(raRes.data) && raRes.data[0] && raRes.data[0].RA) {
    const agency = String(raRes.data[0].RA);
    return {
      ...base,
      doi: doiInfo.normalized,
      status: "VERIFIED_OTHER_RA",
      registry: agency,
      notes: [
        `DOI is registered with "${agency}" (not indexed in Crossref/DataCite); confirm title/author manually on doi.org.`,
      ],
    };
  }
  if (raRes.status === 429) {
    return { ...base, doi: doiInfo.normalized, status: "RATE_LIMITED", message: raRes.error };
  }
  if (raRes.status !== 200 && raRes.status !== 404) {
    return {
      ...base,
      doi: doiInfo.normalized,
      status: "NETWORK_ERROR",
      message: `DOI RA lookup failed: ${raRes.error || `HTTP ${raRes.status}`}`,
    };
  }

  return {
    ...base,
    doi: doiInfo.normalized,
    status: "DOI_NOT_FOUND",
    message: "DOI not found in Crossref, DataCite, or DOI Registration Agency (likely fabricated or typo).",
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function verifyBibEntries(entries, options = {}) {
  const ctx = {
    fetchImpl: options.fetchImpl || globalThis.fetch,
    mailto: options.mailto || null,
    openalexApiKey: options.openalexApiKey || process.env.OPENALEX_API_KEY || null,
    lookupMissingDoi: Boolean(options.lookupMissingDoi),
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    delayMs: options.delayMs ?? DEFAULT_DELAY_MS,
  };

  const results = [];
  let networkCalls = 0;

  for (const entry of entries) {
    const derivedDoi = !entry.doi ? deriveArxivDoi(entry) : null;
    const needsNetwork =
      !/^NEEDED_/i.test(entry.key) &&
      ((Boolean(entry.doi) && normalizeDoi(entry.doi).valid) ||
        Boolean(derivedDoi) ||
        (!entry.doi && ctx.lookupMissingDoi && Boolean(entry.title)));
    if (needsNetwork && networkCalls > 0 && ctx.delayMs > 0) {
      await sleep(ctx.delayMs);
    }
    const res = await verifySingleEntry(entry, ctx);
    if (needsNetwork) networkCalls += 1;
    results.push(res);
  }

  const duplicates = detectDuplicates(entries);
  const dupKeyLines = new Map();
  for (const dk of duplicates.duplicate_keys) {
    dupKeyLines.set(dk.key.toLowerCase(), dk.lines);
  }
  const dupDoiMap = new Map();
  for (const dd of duplicates.duplicate_dois) {
    dupDoiMap.set(dd.doi.toLowerCase(), dd);
  }

  for (const r of results) {
    const extraNotes = [];
    const keyLines = dupKeyLines.get(String(r.key || "").toLowerCase());
    if (keyLines) {
      const others = keyLines.filter((l) => l !== r.line);
      extraNotes.push(`Duplicate entry key "${r.key}" (also at line ${others.join(", ")}).`);
    }
    if (r.doi) {
      const dd = dupDoiMap.get(r.doi.toLowerCase());
      if (dd) {
        const otherKeys = dd.keys.filter((k, idx) => dd.lines[idx] !== r.line);
        extraNotes.push(`Duplicate DOI "${dd.doi}" also appears in key(s): ${otherKeys.join(", ")}.`);
      }
    }
    if (extraNotes.length > 0) {
      r.notes = Array.isArray(r.notes) ? [...r.notes, ...extraNotes] : extraNotes;
    }
  }

  const allowRetracted = Boolean(options.allowRetracted);
  if (allowRetracted) {
    for (const r of results) {
      if (r.status === "RETRACTED_WORK") {
        r.retraction_allowed = true;
        r.notes = Array.isArray(r.notes)
          ? [...r.notes, "Retraction allowed via --allow-retracted; verify explicit acknowledgment in manuscript."]
          : ["Retraction allowed via --allow-retracted; verify explicit acknowledgment in manuscript."];
      }
    }
  }

  const summary = {
    total_entries: results.length,
    verified: 0,
    verified_other_ra: 0,
    retracted_work: 0,
    expression_of_concern: 0,
    metadata_mismatch: 0,
    doi_not_found: 0,
    invalid_doi_format: 0,
    unverified_no_doi: 0,
    suggested_match: 0,
    skipped_placeholder: 0,
    rate_limited: 0,
    network_error: 0,
    duplicate_keys: duplicates.duplicate_keys.length,
    duplicate_dois: duplicates.duplicate_dois.length,
  };

  for (const r of results) {
    const key = r.status.toLowerCase();
    if (key in summary) summary[key] += 1;
  }

  let status = "PASS";
  if (results.length === 0) {
    status = "NO_ENTRIES";
  } else if (
    summary.doi_not_found > 0 ||
    summary.metadata_mismatch > 0 ||
    summary.invalid_doi_format > 0 ||
    (summary.retracted_work > 0 && !allowRetracted)
  ) {
    status = "FAIL";
  } else if (summary.network_error > 0 || summary.rate_limited > 0) {
    status = "ERROR";
  } else if (
    summary.unverified_no_doi > 0 ||
    summary.suggested_match > 0 ||
    summary.skipped_placeholder > 0 ||
    summary.verified_other_ra > 0 ||
    summary.expression_of_concern > 0 ||
    summary.duplicate_keys > 0 ||
    summary.duplicate_dois > 0 ||
    (summary.retracted_work > 0 && allowRetracted)
  ) {
    status = "PASS-WITH-UNVERIFIED";
  }

  return {
    tool: "sinura/verify-bib",
    version: VERSION,
    status,
    summary,
    duplicates,
    entries: results,
  };
}

async function verifyBibFile(targetPath, options = {}) {
  const abs = path.resolve(targetPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Reference file not found: ${targetPath}`);
  }
  const st = fs.statSync(abs);
  if (!st.isFile()) {
    throw new Error(`Expected a .bib or .ris file path (got directory): ${targetPath}`);
  }
  const ext = path.extname(abs).toLowerCase();
  if (ext !== ".bib" && ext !== ".ris") {
    throw new Error(`Unsupported file extension "${ext || "(none)"}": verify-bib expects a .bib or .ris file.`);
  }
  const maxFileBytes = options.maxFileBytes ?? MAX_REF_FILE_BYTES;
  if (st.size > maxFileBytes) {
    throw new Error(
      `Reference file exceeds safety size limit (${Math.round(maxFileBytes / (1024 * 1024))} MB): ${path.basename(abs)}`
    );
  }
  const content = decodeReferenceBuffer(fs.readFileSync(abs));
  const entries =
    ext === ".ris"
      ? parseRisEntries(content, path.basename(abs))
      : parseBibEntries(content, path.basename(abs));
  return verifyBibEntries(entries, options);
}

async function verifySingleDoi(rawDoi, options = {}) {
  const entry = {
    key: "cli-doi",
    type: "misc",
    file: "<cli>",
    line: 1,
    title: "",
    author: "",
    year: null,
    doi: String(rawDoi || "").trim(),
    url: "",
    eprint: "",
    archivePrefix: "",
    eprintType: "",
    primaryClass: "",
    howpublished: "",
    journal: "",
    journalTitle: "",
    booktitle: "",
    note: "",
  };
  return verifyBibEntries([entry], options);
}

function parseVerifyArgs(rest) {
  let target = null;
  let doi = null;
  let strict = false;
  let failOnUnverified = false;
  let allowRetracted = false;
  let lookupMissingDoi = false;
  let mailto = null;
  let openalexApiKey = null;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let help = false;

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
    if (raw === "--help" || raw === "-h") {
      help = true;
      continue;
    }
    if (raw === "--strict") {
      strict = true;
      continue;
    }
    if (raw === "--fail-on-unverified") {
      failOnUnverified = true;
      continue;
    }
    if (raw === "--allow-retracted") {
      allowRetracted = true;
      continue;
    }
    if (raw === "--lookup-missing-doi") {
      lookupMissingDoi = true;
      continue;
    }
    if (raw === "--json") {
      continue;
    }

    const eqIdx = raw.indexOf("=");
    const flag = eqIdx > 0 && raw.startsWith("--") ? raw.slice(0, eqIdx) : raw;
    const inlineVal = eqIdx > 0 && raw.startsWith("--") ? raw.slice(eqIdx + 1) : null;

    if (flag === "--doi") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      doi = val;
      i = nextIdx;
    } else if (flag === "--mailto") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        throw new Error(`Invalid --mailto email "${val}".`);
      }
      mailto = val;
      i = nextIdx;
    } else if (flag === "--openalex-api-key") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      openalexApiKey = val;
      i = nextIdx;
    } else if (flag === "--timeout") {
      const { val, nextIdx } = takeValue(i, flag, inlineVal);
      if (!/^\d+$/.test(val) || Number.parseInt(val, 10) < 500) {
        throw new Error(`Invalid --timeout "${val}". Expected integer >= 500 ms.`);
      }
      timeoutMs = Number.parseInt(val, 10);
      i = nextIdx;
    } else if (raw.startsWith("-")) {
      throw new Error(`Unknown option: ${raw}`);
    } else if (!target) {
      target = raw;
    } else {
      throw new Error(`Unexpected argument: ${raw}`);
    }
  }

  if (doi && target) {
    throw new Error("Cannot combine --doi with a file path; pass either <file.bib|file.ris> or --doi <doi>.");
  }

  return {
    help,
    target,
    doi,
    strict,
    failOnUnverified,
    options: { allowRetracted, lookupMissingDoi, mailto, openalexApiKey, timeoutMs },
  };
}

function printUsage() {
  console.log(
    "Usage: node verify-bib.cjs <file.bib|file.ris | --doi <doi>> [--strict] [--fail-on-unverified] [--allow-retracted] [--lookup-missing-doi] [--mailto <email>] [--openalex-api-key <key>] [--timeout <ms>] [--json]\n" +
      "\nOpt-in online BibTeX (.bib), RIS (.ris), and single-DOI (--doi) verification (Crossref -> DataCite -> doi.org/doiRA; retraction & preprint-upgrade inspection; OpenAlex/Crossref/Europe PMC title fallback for missing DOIs; offline duplicate key/DOI detection).\n" +
      "Retracted citations exit with code 1 by default unless --allow-retracted is passed.\n" +
      "Pass --fail-on-unverified to exit with code 1 on PASS-WITH-UNVERIFIED (UNVERIFIED_NO_DOI, EXPRESSION_OF_CONCERN, duplicates, etc.) as well as FAIL/ERROR/NO_ENTRIES.\n" +
      "Privacy: sends only .bib/.ris entry metadata or the explicit --doi value (never manuscript prose) via HTTPS GET to allowlisted registries (api.crossref.org, api.datacite.org, doi.org, api.openalex.org, www.ebi.ac.uk).\n" +
      "API key: prefer the OPENALEX_API_KEY environment variable over --openalex-api-key (CLI flags may appear in process lists and shell history).\n" +
      "Never runs during offline manuscript-guard.cjs check."
  );
}

function computeVerifyExitCode(report, { strict = false, failOnUnverified = false, allowRetracted = false } = {}) {
  if (!report) return 1;
  if (report.summary && report.summary.retracted_work > 0 && !allowRetracted) {
    return 1;
  }
  const hardFailure = report.status === "FAIL" || report.status === "ERROR" || report.status === "NO_ENTRIES";
  if (strict && hardFailure) {
    return 1;
  }
  if (failOnUnverified && (hardFailure || report.status === "PASS-WITH-UNVERIFIED")) {
    return 1;
  }
  return 0;
}

async function main() {
  try {
    const parsed = parseVerifyArgs(process.argv.slice(2));
    if (parsed.help || (!parsed.target && !parsed.doi)) {
      printUsage();
      process.exit(parsed.help ? 0 : 1);
    }

    const report = parsed.doi
      ? await verifySingleDoi(parsed.doi, parsed.options)
      : await verifyBibFile(parsed.target, parsed.options);
    console.log(JSON.stringify(report, null, 2));

    const exitCode = computeVerifyExitCode(report, {
      strict: parsed.strict,
      failOnUnverified: parsed.failOnUnverified,
      allowRetracted: parsed.options.allowRetracted,
    });
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  } catch (err) {
    console.error(`verify-bib error: ${err.message}`);
    process.exit(1);
  }
}

module.exports = {
  ALLOWED_HOSTS,
  MAX_REF_FILE_BYTES,
  VERSION,
  authorsMatch,
  computeTitleSimilarity,
  computeVerifyExitCode,
  decodeReferenceBuffer,
  deriveArxivDoi,
  detectDuplicates,
  extractAllAuthorSurnames,
  extractEuropePmcCandidate,
  extractFirstAuthorSurname,
  findMissingCoauthors,
  isHighConfidenceCandidate,
  isVenueCompatible,
  normalizeDoi,
  parseBibEntries,
  parseRisEntries,
  parseVerifyArgs,
  redactSensitiveParams,
  safeFetchJson,
  stripLatex,
  verifyBibEntries,
  verifyBibFile,
  verifySingleDoi,
};

if (require.main === module) {
  main();
}
