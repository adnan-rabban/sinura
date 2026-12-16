import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const verifyBib = require("../skills/sinura/scripts/verify-bib.cjs");

function mockResponse(status, body) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const buf = Buffer.from(raw, "utf8");
  return {
    status,
    async text() {
      return raw;
    },
    async arrayBuffer() {
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
  };
}

test("parseBibEntries handles nested braces, LaTeX accents, @string macros, @comment, and single-word Indonesian authors", () => {
  const bib = [
    '@string{jse = "Journal of Systems Engineering"}',
    "@preamble{\\newcommand{\\noop}[1]{}}",
    "@comment{@article{ignored2020, author = {Ghost}, doi = {10.1000/ignored}}}",
    "% Line comment",
    "@article{muller2024,",
    "  author = {M{\\\"u}ller, H. and Rahmawati, D.},",
    "  title = {{BERT}: Pre-training of {Deep} Transformers},",
    "  journal = jse,",
    "  year = {2024},",
    "  doi = {https://doi.org/10.1109/TEST\\_2024.01}",
    "}",
    "@book(sukarno2021,",
    "  author = {Sukarno},",
    "  title = {Sejarah Sistem Informasi},",
    "  date = {2021-06-15}",
    ")",
  ].join("\n");

  const entries = verifyBib.parseBibEntries(bib, "refs.bib");
  assert.equal(entries.length, 2);
  assert.equal(entries[0].key, "muller2024");
  assert.equal(entries[0].year, 2024);
  assert.equal(verifyBib.normalizeDoi(entries[0].doi).normalized, "10.1109/TEST_2024.01");
  assert.equal(verifyBib.extractFirstAuthorSurname(entries[0].author), "muller");
  assert.equal(verifyBib.extractFirstAuthorSurname(entries[1].author), "sukarno");
  assert.equal(verifyBib.authorsMatch("{World Health Organization}", ["World Health Organization"]), true);
});

test("Crossref VERIFIED, early-access +-1 year tolerance, METADATA_MISMATCH, and fabricated DOI_NOT_FOUND", async () => {
  const bib = [
    "@article{ok2024,",
    "  author = {Rahmawati, D. and Santoso, B.},",
    "  title = {Low-Latency Anomaly Detection for Streaming Transactions},",
    "  year = {2024},",
    "  doi = {10.1109/jse.2024.100}",
    "}",
    "@article{early2024,",
    "  author = {Chen, L.},",
    "  title = {Sparse Attention in Clinical Triage},",
    "  year = {2024},",
    "  doi = {10.1016/j.med.2025.01}",
    "}",
    "@article{wrongpaper2024,",
    "  author = {Smith, J.},",
    "  title = {Quantum Cryptography for Smart Grids},",
    "  year = {2024},",
    "  doi = {10.1109/real.doi.wrong.paper}",
    "}",
    "@article{fake2025,",
    "  author = {Ghost, A.},",
    "  title = {Nonexistent Paper},",
    "  year = {2025},",
    "  doi = {10.9999/fake.doi.404}",
    "}",
    "@misc{NEEDED_01,",
    "  title = {Placeholder entry}",
    "}",
    "@book{nodoi2020,",
    "  author = {Nugroho, A.},",
    "  title = {Metodologi Penelitian},",
    "  year = {2020}",
    "}",
  ].join("\n");

  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes("api.crossref.org/works/10.1109%2Fjse.2024.100")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1109/jse.2024.100",
          title: ["Low-Latency Anomaly Detection for Streaming Transactions"],
          issued: { "date-parts": [[2024]] },
          author: [{ family: "Rahmawati" }, { family: "Santoso" }],
        },
      });
    }
    if (url.includes("api.crossref.org/works/10.1016%2Fj.med.2025.01")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1016/j.med.2025.01",
          title: ["Sparse Attention in Clinical Triage"],
          "published-print": { "date-parts": [[2025]] },
          author: [{ family: "Chen" }],
        },
      });
    }
    if (url.includes("api.crossref.org/works/10.1109%2Freal.doi.wrong.paper")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1109/real.doi.wrong.paper",
          title: ["Marine Algae Photosynthesis Under Low Light"],
          issued: { "date-parts": [[2019]] },
          author: [{ family: "Kowalski" }],
        },
      });
    }
    if (url.includes("doi.org/doiRA/")) {
      return mockResponse(200, [{ DOI: "10.9999/fake.doi.404", status: "DOI does not exist" }]);
    }
    return mockResponse(404, { status: "not-found" });
  };

  const entries = verifyBib.parseBibEntries(bib, "refs.bib");
  const report = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: mockFetch,
    mailto: "researcher@example.edu",
    delayMs: 0,
  });

  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(report.status, "FAIL");
  assert.equal(byKey.ok2024.status, "VERIFIED");
  assert.equal(byKey.ok2024.registry, "crossref");
  assert.equal(byKey.early2024.status, "VERIFIED");
  assert.ok(byKey.early2024.notes[0].includes("early-access"));
  assert.equal(byKey.wrongpaper2024.status, "METADATA_MISMATCH");
  assert.equal(byKey.fake2025.status, "DOI_NOT_FOUND");
  assert.equal(byKey.NEEDED_01.status, "SKIPPED_PLACEHOLDER");
  assert.equal(byKey.nodoi2020.status, "UNVERIFIED_NO_DOI");
  assert.ok(
    calls.every((c) => !c.url.includes("NEEDED_01") && !c.url.includes("Metodologi")),
    "Placeholder and default missing-DOI entries must trigger zero network calls"
  );
  assert.ok(
    calls[0].init.headers["User-Agent"].includes("mailto:researcher@example.edu"),
    "Polite User-Agent should include mailto"
  );
  assert.equal(calls[0].init.redirect, "error");
});

test("3-stage DOI fallback verifies arXiv/Zenodo via DataCite and non-Crossref agencies via doi.org/doiRA without false 404", async () => {
  const bib = [
    "@misc{arxiv2024,",
    "  author = {Vaswani, A.},",
    "  title = {Attention Mechanisms Revisited},",
    "  year = {2024},",
    "  doi = {10.48550/arXiv.2401.00001}",
    "}",
    "@article{medra2023,",
    "  author = {Rossi, M.},",
    "  title = {European Legal Corpus},",
    "  year = {2023},",
    "  doi = {10.1400/123456}",
    "}",
  ].join("\n");

  const mockFetch = async (url) => {
    if (url.includes("api.crossref.org/works/")) {
      return mockResponse(404, {});
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.2401.00001")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arXiv.2401.00001",
            titles: [{ title: "Attention Mechanisms Revisited" }],
            publicationYear: 2024,
            creators: [{ familyName: "Vaswani" }],
          },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/")) {
      return mockResponse(404, {});
    }
    if (url.includes("doi.org/doiRA/10.1400%2F123456")) {
      return mockResponse(200, [{ DOI: "10.1400/123456", RA: "mEDRA" }]);
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(bib, "refs.bib"), {
    fetchImpl: mockFetch,
    delayMs: 0,
  });

  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(report.status, "PASS-WITH-UNVERIFIED");
  assert.equal(byKey.arxiv2024.status, "VERIFIED");
  assert.equal(byKey.arxiv2024.registry, "datacite");
  assert.equal(byKey.medra2023.status, "VERIFIED_OTHER_RA");
  assert.equal(byKey.medra2023.registry, "mEDRA");
});

test("--lookup-missing-doi uses OpenAlex when api_key is provided and falls back to Crossref title search without api_key", async () => {
  const bib = [
    "@article{nodoi_a,",
    "  author = {Hidayat, R.},",
    "  title = {Adaptive Queue Scheduling for Campus Administration},",
    "  year = {2024}",
    "}",
  ].join("\n");
  const entries = verifyBib.parseBibEntries(bib, "refs.bib");

  // 1. With OpenAlex API key
  const oaUrls = [];
  const oaFetch = async (url) => {
    oaUrls.push(url);
    return mockResponse(200, {
      results: [
        {
          display_name: "Adaptive Queue Scheduling for Campus Administration",
          doi: "https://doi.org/10.1234/oa.2024.77",
          publication_year: 2024,
          authorships: [{ author: { display_name: "R. Hidayat" } }],
        },
      ],
    });
  };
  const rOa = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: oaFetch,
    lookupMissingDoi: true,
    openalexApiKey: "secret-test-key",
    delayMs: 0,
  });
  assert.equal(rOa.entries[0].status, "SUGGESTED_MATCH");
  assert.equal(rOa.entries[0].registry, "openalex");
  assert.equal(rOa.entries[0].suggested_doi, "10.1234/oa.2024.77");
  assert.ok(oaUrls[0].includes("api_key=secret-test-key"));
  assert.ok(!JSON.stringify(rOa).includes("secret-test-key"), "API key must never leak into report JSON");

  // 2. Without OpenAlex API key -> Crossref bibliographic search fallback
  const crUrls = [];
  const crFetch = async (url) => {
    crUrls.push(url);
    return mockResponse(200, {
      message: {
        items: [
          {
            DOI: "10.1234/cr.2024.88",
            title: ["Adaptive Queue Scheduling for Campus Administration"],
            issued: { "date-parts": [[2024]] },
            author: [{ family: "Hidayat" }],
          },
        ],
      },
    });
  };
  const rCr = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: crFetch,
    lookupMissingDoi: true,
    openalexApiKey: "",
    delayMs: 0,
  });
  assert.equal(rCr.entries[0].status, "SUGGESTED_MATCH");
  assert.equal(rCr.entries[0].registry, "crossref");
  assert.equal(rCr.entries[0].suggested_doi, "10.1234/cr.2024.88");
  assert.ok(crUrls[0].startsWith("https://api.crossref.org/works?query.bibliographic="));
});

test("security & resilience: blocks SSRF/non-allowlisted hosts, malformed DOIs, oversized responses, HTTP 429, and network timeouts", async () => {
  // 1. Direct allowlist & HTTPS guard
  await assert.rejects(
    () => verifyBib.safeFetchJson("http://api.crossref.org/works/10.1000/1", { fetchImpl: async () => mockResponse(200, {}) }),
    /non-HTTPS/
  );
  await assert.rejects(
    () => verifyBib.safeFetchJson("https://169.254.169.254/latest/meta-data", { fetchImpl: async () => mockResponse(200, {}) }),
    /non-allowlisted host/
  );

  // 2. Malformed/traversal DOI -> INVALID_DOI_FORMAT without making any fetch call
  let called = 0;
  const badEntries = verifyBib.parseBibEntries(
    "@article{ssrf, author={X}, title={Y}, doi={http://169.254.169.254/secret}}\n@article{trav, author={X}, title={Y}, doi={10.1000/../../etc/passwd}}\n",
    "bad.bib"
  );
  const rBad = await verifyBib.verifyBibEntries(badEntries, {
    fetchImpl: async () => {
      called += 1;
      return mockResponse(200, {});
    },
    delayMs: 0,
  });
  assert.equal(called, 0, "Invalid DOI formats must never trigger fetch");
  assert.equal(rBad.status, "FAIL");
  assert.equal(rBad.summary.invalid_doi_format, 2);

  // 3. Timeout / HTTP 503 / HTTP 429 never marked VERIFIED
  const netEntries = verifyBib.parseBibEntries(
    "@article{t1, author={A}, title={T1}, doi={10.1000/timeout}}\n@article{t2, author={B}, title={T2}, doi={10.1000/rate}}\n@article{t3, author={C}, title={T3}, doi={10.1000/huge}}\n",
    "net.bib"
  );
  const netFetch = async (url) => {
    if (url.includes("timeout")) throw new Error("The operation was aborted due to timeout");
    if (url.includes("rate")) return mockResponse(429, {});
    return mockResponse(200, "x".repeat(4096));
  };
  const rNet = await verifyBib.verifyBibEntries(netEntries, {
    fetchImpl: netFetch,
    maxBytes: 1024,
    delayMs: 0,
  });
  assert.equal(rNet.status, "ERROR");
  assert.equal(rNet.summary.verified, 0);
  assert.equal(rNet.summary.network_error, 2);
  assert.equal(rNet.summary.rate_limited, 1);

  // 4. verifyBibFile rejects non-.bib files cleanly
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sinura-verify-bib-"));
  try {
    const mdFp = path.join(dir, "draft.md");
    fs.writeFileSync(mdFp, "# Draft\n", "utf8");
    await assert.rejects(() => verifyBib.verifyBibFile(mdFp), /Unsupported file extension/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
