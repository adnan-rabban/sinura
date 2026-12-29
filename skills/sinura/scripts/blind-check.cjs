"use strict";

/**
 * sinura blind-check.cjs
 * Zero-dependency offline double-blind peer-review anonymization checker (ACA-35).
 * Designed to avoid echoing raw PII/emails/usernames in diagnostic output (metadata-only hygiene).
 */

const ANONYMOUS_META_RE =
  /^(?:anonymous(?:\s+authors?)?(?:\s*\(s\))?|author|reviewer|blinded(?:\s+for\s+review)?|n\/a|none|-+)$/i;

const ANONYMOUS_LATEX_RE =
  /^(?:anonymous(?:\s+authors?)?(?:\s*\(s\))?|blinded(?:\s+for\s+review)?|paper\s*id[\s:#-]*[a-z0-9_-]*|submission\s*(?:id|#)?\s*[a-z0-9_-]*|\[(?:SPEC|DATA|CITE|METHOD|FIG)-\d+(?::[^\]]*)?\]|none|-|[\s,.;:\\/])*$/i;

const TEX_IDENTITY_CMD_RE = /\\(author|thanks|affil|affiliation|institute|orcid|email|corauth)\*?\b/g;
const TEX_MACRO_DEF_RE = /^\s*\\(?:(?:re|provide)?newcommand\*?|def|edef|gdef|xdef|Declare[A-Za-z]+)\b/;

const ACK_HEADING_RE =
  /^(?:acknowledg(?:e)?ments?|ucapan\s+terima\s+kasih|funding(?:\s+statement)?|pendanaan|sumber\s+dana|kata\s+pengantar)$/i;

const BLINDED_NOTE_RE = /\b(?:omitted|removed|redacted|anonymized|blinded|hidden)\s+for\s+(?:blind\s+)?review\b/i;

const ORCID_RE = /\borcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/i;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const REPO_URL_RE =
  /\b(?:https?:\/\/)?(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org)\/([A-Za-z0-9_.-]+)\/[A-Za-z0-9_.-]+/gi;

const SELF_IDENTIFY_RE =
  /\b(?:in\s+our\s+(?:previous|earlier|prior)\s+(?:work|study|paper|research|article)|we\s+previously\s+(?:showed|proposed|demonstrated|introduced|developed)|as\s+we\s+(?:showed|demonstrated|proposed)\s+in|penelitian\s+kami\s+sebelumnya|studi\s+kami\s+sebelumnya|karya\s+kami\s+sebelumnya|pada\s+penelitian\s+sebelumnya\s+kami)\b/i;

const EXEMPT_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.edu",
  "anonymous.org",
  "anon.edu",
  "blind.edu",
]);

const EXEMPT_REPO_OWNERS = new Set(["anonymous", "anon", "example", "user", "username", "org"]);

function decodeBasicXmlEntities(str) {
  return String(str || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function parseDocxCoreMetadata(coreXml) {
  if (!coreXml || typeof coreXml !== "string") return null;
  const clean = coreXml.replace(/<!--[\s\S]*?-->/g, "");
  const creatorMatch = clean.match(/<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/i);
  const modMatch = clean.match(/<cp:lastModifiedBy\b[^>]*>([\s\S]*?)<\/cp:lastModifiedBy>/i);
  const creator = creatorMatch ? decodeBasicXmlEntities(creatorMatch[1]) : "";
  const lastModifiedBy = modMatch ? decodeBasicXmlEntities(modMatch[1]) : "";
  if (!creator && !lastModifiedBy) return null;
  return { creator, lastModifiedBy };
}

function checkDocxCoreMetadata(coreMeta, relName, findings) {
  if (!coreMeta) return;
  if (coreMeta.creator && !ANONYMOUS_META_RE.test(coreMeta.creator.trim())) {
    findings.push({
      file: `${relName}#core.xml`,
      line: 1,
      rule: "ACA-35",
      severity: "warning",
      message:
        "Double-blind leak: non-anonymous <dc:creator> metadata found in docProps/core.xml; strip document author properties before submission.",
    });
  }
  if (coreMeta.lastModifiedBy && !ANONYMOUS_META_RE.test(coreMeta.lastModifiedBy.trim())) {
    findings.push({
      file: `${relName}#core.xml`,
      line: 1,
      rule: "ACA-35",
      severity: "warning",
      message:
        "Double-blind leak: non-anonymous <cp:lastModifiedBy> metadata found in docProps/core.xml; strip document author properties before submission.",
    });
  }
}

function blankTexIfFalseBlocks(activeLines) {
  const out = [];
  let depth = 0;
  for (const raw of activeLines) {
    const line = String(raw || "");
    if (depth > 0) {
      let d = depth;
      for (const m of line.matchAll(/\\(iffalse|iftrue|if[a-zA-Z]+|fi)\b/g)) {
        if (m[1] === "fi") {
          d -= 1;
          if (d === 0) break;
        } else {
          d += 1;
        }
      }
      depth = Math.max(0, d);
      out.push("");
      continue;
    }
    if (/\\iffalse\b/.test(line)) {
      const idx = line.search(/\\iffalse\b/);
      const tail = line.slice(idx);
      let d = 0;
      for (const m of tail.matchAll(/\\(iffalse|iftrue|if[a-zA-Z]+|fi)\b/g)) {
        if (m[1] === "fi") {
          d -= 1;
          if (d === 0) break;
        } else {
          d += 1;
        }
      }
      depth = Math.max(0, d);
      out.push(line.slice(0, idx));
      continue;
    }
    out.push(line);
  }
  return out;
}

function stripLatexBlockForIdentityCheck(raw) {
  let s = String(raw || "");
  const unwrapRe =
    /\\(?:IEEEauthorblockN|IEEEauthorblockA|textbf|textit|emph|textrm|textsf|texttt|textsc|text|mathrm|mathbf|underline)\*?\{([^{}]*)\}/g;
  for (let pass = 0; pass < 4; pass++) {
    const next = s.replace(unwrapRe, "$1");
    if (next === s) break;
    s = next;
  }
  return s
    .replace(/\\(?:and|thanks|email|orcid|affiliation|affil|institute|phantom)\*?\{[^}]*\}/g, " ")
    .replace(/\\\\/g, " ")
    .replace(/\\[a-zA-Z]+\*?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function scanLatexIdentityMacros(effectiveLines, relName, readBraceGroup, skipBracketGroup, findings) {
  const lineStarts = [];
  let offset = 0;
  for (let i = 0; i < effectiveLines.length; i++) {
    lineStarts.push(offset);
    offset += effectiveLines[i].length + 1;
  }

  const indexToLine = (idx) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineStarts[mid] <= idx) lo = mid + 1;
      else hi = mid - 1;
    }
    return Math.max(1, hi + 1);
  };

  const maskedLines = effectiveLines.map((l) => (TEX_MACRO_DEF_RE.test(l) ? "" : l));
  const joined = maskedLines.join("\n");
  TEX_IDENTITY_CMD_RE.lastIndex = 0;
  let m;
  const reportedLines = new Set();

  while ((m = TEX_IDENTITY_CMD_RE.exec(joined)) !== null) {
    const cmd = m[1];
    let idx = skipBracketGroup(joined, m.index + m[0].length);
    const grp = readBraceGroup(joined, idx);
    if (!grp) continue;
    const cleaned = stripLatexBlockForIdentityCheck(grp.content);
    if (!cleaned || ANONYMOUS_LATEX_RE.test(cleaned)) continue;

    const lineNo = indexToLine(m.index);
    const dedupKey = `${cmd}:${lineNo}`;
    if (reportedLines.has(dedupKey)) continue;
    reportedLines.add(dedupKey);

    findings.push({
      file: relName,
      line: lineNo,
      rule: "ACA-35",
      severity: "warning",
      message: `Double-blind leak: non-anonymous \\${cmd}{} block detected; replace with an anonymous placeholder before double-blind review.`,
    });
  }
}

function scanBlindHygiene({
  activeLines,
  isTex,
  relName,
  readBraceGroup,
  skipBracketGroup,
  stripQuotesWithState,
  referenceHeadingRe,
  findings,
}) {
  const effectiveLines = isTex ? blankTexIfFalseBlocks(activeLines) : activeLines;

  if (isTex) {
    scanLatexIdentityMacros(effectiveLines, relName, readBraceGroup, skipBracketGroup, findings);
  }

  let inReferences = false;
  let inTexBibEnv = false;
  let inTexQuoteEnv = false;
  let inMultilineQuote = false;

  for (let i = 0; i < effectiveLines.length; i++) {
    const lineNo = i + 1;
    const line = String(effectiveLines[i] || "");
    if (!line.trim()) continue;

    let isHeadingLine = false;
    let headingTitle = "";

    if (isTex) {
      if (/\\begin\{thebibliography\}/.test(line)) {
        inTexBibEnv = true;
      }
      if (/\\begin\{(?:quote|quotation)\}/.test(line)) {
        inTexQuoteEnv = true;
      }
      if (/\\begin\{acks\}/.test(line)) {
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-35",
          severity: "warning",
          message:
            "Double-blind leak: unblinded \\begin{acks} Acknowledgments environment detected; omit or anonymize for blind review.",
        });
      }
      const secMatch = line.match(/\\(?:chapter|section|subsection)\*?\{([^}]+)\}/);
      if (secMatch) {
        isHeadingLine = true;
        headingTitle = secMatch[1].trim();
        inReferences = referenceHeadingRe.test(headingTitle);
      }
    } else {
      const hm = line.match(/^\s*(#{1,6})\s+(.+)$/);
      if (hm) {
        isHeadingLine = true;
        headingTitle = hm[2].replace(/[*_`]+/g, "").trim();
        if (hm[1].length <= 3) {
          inReferences = referenceHeadingRe.test(headingTitle);
        }
      } else {
        const boldHead = line.match(/^\s*\*\*([^*]+)\*\*\s*:?\s*$/);
        if (boldHead) {
          isHeadingLine = true;
          headingTitle = boldHead[1].trim();
        }
      }
    }

    if (isHeadingLine && ACK_HEADING_RE.test(headingTitle) && !BLINDED_NOTE_RE.test(line)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-35",
        severity: "warning",
        message:
          "Double-blind leak: unblinded Acknowledgments/Funding section heading detected; omit or anonymize for double-blind review.",
      });
    }

    const isQuoteLine = isTex ? inTexQuoteEnv : /^\s*>/.test(line);
    if (isQuoteLine || inReferences || inTexBibEnv) {
      if (isTex) {
        if (/\\end\{thebibliography\}/.test(line)) inTexBibEnv = false;
        if (/\\end\{(?:quote|quotation)\}/.test(line)) inTexQuoteEnv = false;
      }
      continue;
    }

    const q = stripQuotesWithState(line, isTex, inMultilineQuote);
    inMultilineQuote = q.inMultilineQuote;
    const bodyText = q.text;
    if (!bodyText.trim()) continue;

    if (ORCID_RE.test(bodyText)) {
      findings.push({
        file: relName,
        line: lineNo,
        rule: "ACA-35",
        severity: "warning",
        message:
          "Double-blind leak: ORCID identifier URL detected; remove author identifiers before double-blind review.",
      });
    }

    EMAIL_RE.lastIndex = 0;
    let em;
    let flaggedEmail = false;
    while ((em = EMAIL_RE.exec(bodyText)) !== null) {
      const domain = String(em[1] || "").toLowerCase();
      if (EXEMPT_EMAIL_DOMAINS.has(domain)) continue;
      if (!flaggedEmail) {
        flaggedEmail = true;
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-35",
          severity: "warning",
          message:
            "Double-blind leak: email address detected; remove author contact emails before double-blind review.",
        });
      }
    }

    REPO_URL_RE.lastIndex = 0;
    let rm;
    let flaggedRepo = false;
    while ((rm = REPO_URL_RE.exec(bodyText)) !== null) {
      const owner = String(rm[1] || "").toLowerCase();
      if (EXEMPT_REPO_OWNERS.has(owner)) continue;
      if (!flaggedRepo) {
        flaggedRepo = true;
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-35",
          severity: "warning",
          message:
            "Potential double-blind leak: repository URL detected; verify it is a third-party baseline or replace with an anonymized mirror (e.g., anonymous.4open.science).",
        });
      }
    }

    if (!isHeadingLine) {
      const sm = bodyText.match(SELF_IDENTIFY_RE);
      if (sm) {
        findings.push({
          file: relName,
          line: lineNo,
          rule: "ACA-35",
          severity: "warning",
          message: `Double-blind leak: self-identifying phrasing ("${sm[0]}") detected; rewrite in third-person neutral form for blind review.`,
        });
      }
    }

    if (isTex) {
      if (/\\end\{thebibliography\}/.test(line)) inTexBibEnv = false;
      if (/\\end\{(?:quote|quotation)\}/.test(line)) inTexQuoteEnv = false;
    }
  }
}

module.exports = {
  checkDocxCoreMetadata,
  parseDocxCoreMetadata,
  scanBlindHygiene,
};
