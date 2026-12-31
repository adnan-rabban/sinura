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

test("Fase 12: --lookup-missing-doi rejects cross-decade year mismatches while accepting year- and author-compatible matches", async () => {
  const bib = [
    "@article{le2024phowhisper,",
    "  author = {Le, Linh and Nguyen, Tuan},",
    "  title = {PhoWhisper: Automatic Speech Recognition for Vietnamese},",
    "  year = {2024}",
    "}",
    "@article{nodate_partial,",
    "  author = {Le, Linh},",
    "  title = {PhoWhisper: Automatic Speech Recognition for Vietnamese}",
    "}",
  ].join("\n");
  const entries = verifyBib.parseBibEntries(bib, "refs.bib");

  // Crossref returns a 2009 paper with same surname 'Le' and ~0.708 similarity -> must reject (> 2-year gap)
  const crossDecadeFetch = async () =>
    mockResponse(200, {
      message: {
        items: [
          {
            DOI: "10.1109/tasl.2009.2021723",
            title: ["Automatic Speech Recognition for Vietnamese"],
            issued: { "date-parts": [[2009]] },
            author: [{ family: "Le" }],
          },
        ],
      },
    });
  const rReject = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: crossDecadeFetch,
    lookupMissingDoi: true,
    openalexApiKey: "",
    delayMs: 0,
  });
  assert.equal(rReject.entries[0].status, "UNVERIFIED_NO_DOI", "Must reject 2024 vs 2009 match even when surname matches");
  assert.equal(rReject.entries[1].status, "UNVERIFIED_NO_DOI", "When year is absent, containment-only similarity < 0.90 must be rejected");

  // OpenAlex also rejects > 2-year mismatch
  const oaRejectFetch = async () =>
    mockResponse(200, {
      results: [
        {
          display_name: "PhoWhisper: Automatic Speech Recognition for Vietnamese",
          doi: "https://doi.org/10.1234/old.2015.1",
          publication_year: 2015,
          authorships: [{ author: { display_name: "Linh Le" } }],
        },
      ],
    });
  const rOaReject = await verifyBib.verifyBibEntries([entries[0]], {
    fetchImpl: oaRejectFetch,
    lookupMissingDoi: true,
    openalexApiKey: "test-key",
    delayMs: 0,
  });
  assert.equal(rOaReject.entries[0].status, "UNVERIFIED_NO_DOI");

  // Positive case: year within +-2 (2023) + matching author + similarity >= 0.65 -> SUGGESTED_MATCH
  const validMatchFetch = async () =>
    mockResponse(200, {
      message: {
        items: [
          {
            DOI: "10.1109/phowhisper.2023.01",
            title: ["PhoWhisper: Automatic Speech Recognition for Vietnamese"],
            issued: { "date-parts": [[2023]] },
            author: [{ family: "Le" }],
          },
        ],
      },
    });
  const rValid = await verifyBib.verifyBibEntries([entries[0]], {
    fetchImpl: validMatchFetch,
    lookupMissingDoi: true,
    openalexApiKey: "",
    delayMs: 0,
  });
  assert.equal(rValid.entries[0].status, "SUGGESTED_MATCH");
  assert.equal(rValid.entries[0].suggested_doi, "10.1109/phowhisper.2023.01");
});

test("Fase 12: derives canonical arXiv DataCite DOI from eprint/eprinttype/url while ignoring non-arXiv eprints", async () => {
  const bib = [
    "@misc{radford2023,",
    "  author = {Radford, Alec and Kim, Jong Wook},",
    "  title = {Robust Speech Recognition via Large-Scale Weak Supervision},",
    "  year = {2022},",
    "  eprint = {2212.04356v2},",
    "  archivePrefix = {arXiv},",
    "  primaryClass = {eess.AS}",
    "}",
    "@misc{oldstyle1999,",
    "  author = {Witten, Edward},",
    "  title = {Anti De Sitter Space And Holography},",
    "  year = {1999},",
    "  eprint = {hep-th/9901001v1},",
    "  eprinttype = {arXiv}",
    "}",
    "@misc{urlonly2025,",
    "  author = {ATLAS Collaboration},",
    "  title = {Flavour Tagging Calibration Study},",
    "  year = {2025},",
    "  url = {https://arxiv.org/pdf/2505.19689v1.pdf}",
    "}",
    "@misc{hal2024,",
    "  author = {Dupont, M.},",
    "  title = {Non ArXiv Repository Entry},",
    "  year = {2024},",
    "  eprint = {2212.04356},",
    "  archivePrefix = {HAL}",
    "}",
  ].join("\n");

  const entries = verifyBib.parseBibEntries(bib, "arxiv.bib");
  assert.equal(verifyBib.deriveArxivDoi(entries[0]), "10.48550/arXiv.2212.04356");
  assert.equal(verifyBib.deriveArxivDoi(entries[1]), "10.48550/arXiv.hep-th/9901001");
  assert.equal(verifyBib.deriveArxivDoi(entries[2]), "10.48550/arXiv.2505.19689");
  assert.equal(verifyBib.deriveArxivDoi(entries[3]), null, "Non-arXiv archivePrefix=HAL must not derive an arXiv DOI");

  const fetchedUrls = [];
  const mockFetch = async (url) => {
    fetchedUrls.push(url);
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.2212.04356")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arxiv.2212.04356",
            titles: [{ title: "Robust Speech Recognition via Large-Scale Weak Supervision" }],
            publicationYear: 2022,
            creators: [{ familyName: "Radford" }],
          },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.hep-th%2F9901001")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arxiv.hep-th/9901001",
            titles: [{ title: "Anti De Sitter Space And Holography" }],
            publicationYear: 1999,
            creators: [{ familyName: "Witten" }],
          },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.2505.19689")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arxiv.2505.19689",
            titles: [{ title: "Flavour Tagging Calibration Study" }],
            publicationYear: 2025,
            creators: [{ name: "ATLAS Collaboration" }],
          },
        },
      });
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(entries, { fetchImpl: mockFetch, delayMs: 0 });
  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(byKey.radford2023.status, "VERIFIED");
  assert.equal(byKey.radford2023.doi_source, "derived_arxiv_eprint");
  assert.equal(byKey.radford2023.registry, "datacite");
  assert.equal(byKey.oldstyle1999.status, "VERIFIED");
  assert.equal(byKey.urlonly2025.status, "VERIFIED");
  assert.equal(byKey.hal2024.status, "UNVERIFIED_NO_DOI");
  assert.ok(
    fetchedUrls.every((u) => !u.includes("api.crossref.org")),
    "Derived arXiv DOIs should query DataCite directly without wasting Crossref 404 calls"
  );
});

test("Fase 12: Zenodo Concept/Software DOI year drift returns VERIFIED with note while versioned DOIs and future years fail", async () => {
  const bib = [
    "@software{tensorflow2022,",
    "  author = {{TensorFlow Developers}},",
    "  title = {TensorFlow},",
    "  year = {2022},",
    "  doi = {10.5281/zenodo.4724125}",
    "}",
    "@software{tensorflow_future,",
    "  author = {{TensorFlow Developers}},",
    "  title = {TensorFlow},",
    "  year = {2029},",
    "  doi = {10.5281/zenodo.4724125}",
    "}",
    "@misc{pinned_preprint,",
    "  author = {Kowalski, A.},",
    "  title = {Static Preprint Version},",
    "  year = {2019},",
    "  doi = {10.5281/zenodo.9999999}",
    "}",
  ].join("\n");

  const mockFetch = async (url) => {
    if (url.includes("api.crossref.org/works/")) {
      return mockResponse(404, {});
    }
    if (url.includes("api.datacite.org/dois/10.5281%2Fzenodo.4724125")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.5281/zenodo.4724125",
            titles: [{ title: "TensorFlow" }],
            publicationYear: 2026,
            types: { resourceTypeGeneral: "Software" },
            relatedIdentifiers: [{ relationType: "HasVersion", relatedIdentifier: "10.5281/zenodo.15009206" }],
            creators: [{ familyName: "TensorFlow Developers" }],
          },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.5281%2Fzenodo.9999999")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.5281/zenodo.9999999",
            titles: [{ title: "Static Preprint Version" }],
            publicationYear: 2024,
            types: { resourceTypeGeneral: "Preprint" },
            relatedIdentifiers: [{ relationType: "IsVersionOf", relatedIdentifier: "10.5281/zenodo.8888888" }],
            creators: [{ familyName: "Kowalski" }],
          },
        },
      });
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(bib, "zenodo.bib"), {
    fetchImpl: mockFetch,
    delayMs: 0,
  });
  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(byKey.tensorflow2022.status, "VERIFIED");
  assert.ok(byKey.tensorflow2022.notes.some((n) => n.includes("concept/software DOI")));
  assert.equal(byKey.tensorflow_future.status, "METADATA_MISMATCH", "Future cited year on concept DOI must still fail");
  assert.equal(byKey.pinned_preprint.status, "METADATA_MISMATCH", "Pinned non-software versioned DOI must still catch year mismatch");
});

test("Fase 16: parseBibEntries preserves entries after braced inch quote and deriveArxivDoi supports arxiv.org/html/", () => {
  const bib = [
    '@article{inch2024, author = {A}, title = {A 15" Display Study}, year = {2024}}',
    "@misc{html2025, author = {B}, title = {HTML Preprint}, year = {2025}, url = {https://arxiv.org/html/2501.01234v1}}",
  ].join("\n");
  const entries = verifyBib.parseBibEntries(bib, "refs.bib");
  assert.equal(entries.length, 2, "Braced quote inside title must not swallow subsequent .bib entries");
  assert.equal(entries[1].key, "html2025");
  assert.equal(verifyBib.deriveArxivDoi(entries[1]), "10.48550/arXiv.2501.01234");
});

test("Fase 22: native .ris parser handles UTF-8 BOM, Mendeley/EndNote tags, continuation lines, arXiv URLs, and 3-stage verification", async () => {
  const ris =
    "\uFEFF" +
    [
      "TY  - JOUR",
      "ID  - rahmawati2024",
      "AU  - Rahmawati, D.",
      "AU  - Santoso, B.",
      "TI  - Low-Latency Anomaly Detection",
      "for Streaming Transactions",
      "T2  - Journal of Systems Engineering",
      "PY  - 2024/05/12/",
      "DO  - 10.1109/jse.2024.100",
      "ER  -",
      "",
      "TY  - CONF",
      "A1  - Vaswani, A.",
      "T1  - Attention Mechanisms Revisited",
      "Y1  - 2024///",
      "UR  - https://arxiv.org/abs/2401.00001v2",
      "ER  -",
      "",
      "TY  - BOOK",
      "ED  - Nugroho, A.",
      "TI  - Metodologi Penelitian",
      "DA  - 2020/01/01",
    ].join("\n");

  const entries = verifyBib.parseRisEntries(ris, "mendeley.ris");
  assert.equal(entries.length, 3, "Should parse all 3 RIS records including EOF without trailing ER");
  assert.equal(entries[0].key, "rahmawati2024");
  assert.equal(entries[0].type, "article");
  assert.equal(entries[0].title, "Low-Latency Anomaly Detection for Streaming Transactions");
  assert.equal(entries[0].author, "Rahmawati, D. and Santoso, B.");
  assert.equal(entries[0].year, 2024);
  assert.equal(entries[1].type, "inproceedings");
  assert.equal(entries[1].key, "ris_2_vaswani2024");
  assert.equal(verifyBib.deriveArxivDoi(entries[1]), "10.48550/arXiv.2401.00001");
  assert.equal(entries[2].type, "book");
  assert.equal(entries[2].author, "Nugroho, A.");

  const mockFetch = async (url) => {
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
    return mockResponse(404, {});
  };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sinura-ris-test-"));
  try {
    const risFp = path.join(dir, "export.ris");
    fs.writeFileSync(risFp, ris, "utf8");
    const report = await verifyBib.verifyBibFile(risFp, { fetchImpl: mockFetch, delayMs: 0 });
    const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
    assert.equal(report.status, "PASS-WITH-UNVERIFIED");
    assert.equal(byKey.rahmawati2024.status, "VERIFIED");
    assert.equal(byKey.ris_2_vaswani2024.status, "VERIFIED");
    assert.equal(byKey.ris_2_vaswani2024.registry, "datacite");
    assert.equal(byKey.ris_3_nugroho2020.status, "UNVERIFIED_NO_DOI");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Fase 22: detectDuplicates flags duplicate keys (case-insensitive) and duplicate normalized DOIs while ignoring NEEDED placeholders", async () => {
  const bib = [
    "@article{smith2024, author={Smith, J.}, title={Paper One}, year={2024}, doi={https://doi.org/10.1109/DUP.2024.01}}",
    "@article{Smith2024, author={Smith, J.}, title={Paper One}, year={2024}, doi={10.1109/dup.2024.01}}",
    "@article{smith2024_copy, author={Smith, J.}, title={Paper One}, year={2024}, doi={10.1109/DUP.2024.01}}",
    "@misc{NEEDED_01, title={Placeholder A}}",
    "@misc{NEEDED_01, title={Placeholder B}}",
  ].join("\n");

  const entries = verifyBib.parseBibEntries(bib, "dups.bib");
  const mockFetch = async () =>
    mockResponse(200, {
      message: {
        DOI: "10.1109/DUP.2024.01",
        title: ["Paper One"],
        issued: { "date-parts": [[2024]] },
        author: [{ family: "Smith" }],
      },
    });

  const report = await verifyBib.verifyBibEntries(entries, { fetchImpl: mockFetch, delayMs: 0 });
  assert.equal(report.status, "PASS-WITH-UNVERIFIED");
  assert.equal(report.summary.duplicate_keys, 1);
  assert.equal(report.summary.duplicate_dois, 1);
  assert.deepEqual(report.duplicates.duplicate_keys[0].lines, [1, 2]);
  assert.deepEqual(report.duplicates.duplicate_dois[0].keys, ["smith2024", "Smith2024", "smith2024_copy"]);
  assert.ok(report.entries[0].notes.some((n) => n.includes("Duplicate entry key")));
  assert.ok(report.entries[2].notes.some((n) => n.includes("Duplicate DOI")));
});

test("Fase 26 (R3): verdict boundary canaries, malformed JSON, OpenAlex 429->Crossref fallback, and API-key redaction on fetch errors", async () => {
  // 1. Exact threshold boundaries: compareEntryWithRemote (0.55), Zenodo concept drift (0.85), lookup candidate (0.65 / 0.90)
  const localTen = "alpha beta gamma delta epsilon zeta eta theta iota kappa";
  const remoteSix = "alpha beta gamma delta epsilon zeta other1 other2 other3 other4"; // sim = 0.51 < 0.55
  const remoteSeven = "alpha beta gamma delta epsilon zeta eta other1 other2 other3"; // sim = 0.595 >= 0.55
  assert.ok(verifyBib.computeTitleSimilarity(localTen, remoteSix) < 0.55);
  assert.ok(verifyBib.computeTitleSimilarity(localTen, remoteSeven) >= 0.55);

  const localFifteen = "w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 w15";
  const remoteThirteen = "w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 x1 x2"; // sim ~0.765 < 0.85
  const remoteFourteen = "w1 w2 w3 w4 w5 w6 w7 w8 w9 w10 w11 w12 w13 w14 x1"; // sim = 0.875 >= 0.85
  assert.ok(verifyBib.computeTitleSimilarity(localFifteen, remoteThirteen) < 0.85);
  assert.ok(verifyBib.computeTitleSimilarity(localFifteen, remoteFourteen) >= 0.85);

  assert.equal(verifyBib.isHighConfidenceCandidate({ year: 2024, author: "Smith, J." }, { years: [2024], authors: ["Smith"] }, 0.64), false);
  assert.equal(verifyBib.isHighConfidenceCandidate({ year: 2024, author: "Smith, J." }, { years: [2024], authors: ["Smith"] }, 0.66), true);
  assert.equal(verifyBib.isHighConfidenceCandidate({ year: null, author: "Smith, J." }, { years: [2024], authors: ["Smith"] }, 0.89), false);
  assert.equal(verifyBib.isHighConfidenceCandidate({ year: null, author: "Smith, J." }, { years: [2024], authors: ["Smith"] }, 0.91), true);

  const boundaryBib = [
    `@article{below55, author={Smith, J.}, title={${localTen}}, year={2024}, doi={10.1000/b55}}`,
    `@article{above55, author={Smith, J.}, title={${localTen}}, year={2024}, doi={10.1000/a55}}`,
    `@software{zen_low, author={Dev, A.}, title={${localFifteen}}, year={2021}, doi={10.5281/zenodo.1001}}`,
    `@software{zen_hi, author={Dev, A.}, title={${localFifteen}}, year={2021}, doi={10.5281/zenodo.1002}}`,
    "@article{badjson, author={Smith, J.}, title={Bad JSON}, year={2024}, doi={10.1000/badjson}}",
  ].join("\n");

  const boundaryFetch = async (url) => {
    if (url.includes("10.1000%2Fb55")) {
      return mockResponse(200, { message: { DOI: "10.1000/b55", title: [remoteSix], issued: { "date-parts": [[2024]] }, author: [{ family: "Smith" }] } });
    }
    if (url.includes("10.1000%2Fa55")) {
      return mockResponse(200, { message: { DOI: "10.1000/a55", title: [remoteSeven], issued: { "date-parts": [[2024]] }, author: [{ family: "Smith" }] } });
    }
    if (url.includes("api.datacite.org/dois/10.5281%2Fzenodo.1001")) {
      return mockResponse(200, {
        data: { attributes: { doi: "10.5281/zenodo.1001", titles: [{ title: remoteThirteen }], publicationYear: 2026, types: { resourceTypeGeneral: "Software" }, relatedIdentifiers: [{ relationType: "HasVersion" }], creators: [{ familyName: "Dev" }] } },
      });
    }
    if (url.includes("api.datacite.org/dois/10.5281%2Fzenodo.1002")) {
      return mockResponse(200, {
        data: { attributes: { doi: "10.5281/zenodo.1002", titles: [{ title: remoteFourteen }], publicationYear: 2026, types: { resourceTypeGeneral: "Software" }, relatedIdentifiers: [{ relationType: "HasVersion" }], creators: [{ familyName: "Dev" }] } },
      });
    }
    if (url.includes("10.1000%2Fbadjson")) {
      return mockResponse(200, "{not-valid-json");
    }
    return mockResponse(404, {});
  };

  const bRep = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(boundaryBib, "b.bib"), { fetchImpl: boundaryFetch, delayMs: 0 });
  const byKey = Object.fromEntries(bRep.entries.map((e) => [e.key, e]));
  assert.equal(byKey.below55.status, "METADATA_MISMATCH");
  assert.equal(byKey.above55.status, "VERIFIED");
  assert.equal(typeof byKey.above55.title_similarity, "number");
  assert.equal(byKey.zen_low.status, "METADATA_MISMATCH");
  assert.equal(byKey.zen_hi.status, "VERIFIED");
  assert.equal(byKey.badjson.status, "NETWORK_ERROR");
  assert.match(byKey.badjson.message, /Invalid JSON response/);

  // 2. API key redaction when fetch throws an error containing the full URL + host isolation
  const secretKey = "CANARY_OA_SECRET_778899";
  const singleNoDoi = verifyBib.parseBibEntries(
    "@article{oa_err, author={Hidayat, R.}, title={Adaptive Queue Scheduling Study}, year={2024}}\n",
    "oa.bib"
  );
  const errReport = await verifyBib.verifyBibEntries(singleNoDoi, {
    fetchImpl: async (url) => {
      throw new Error(`connect ECONNREFUSED ${url}`);
    },
    lookupMissingDoi: true,
    openalexApiKey: secretKey,
    delayMs: 0,
  });
  const errJson = JSON.stringify(errReport);
  assert.equal(errReport.entries[0].status, "NETWORK_ERROR");
  assert.ok(!errJson.includes(secretKey), "API key must NEVER leak into error messages or report JSON");
  assert.ok(errJson.includes("[REDACTED]"), "Redacted placeholder should replace api_key in fetch error");

  // 3. Chained fallback: OpenAlex HTTP 429 -> Crossref bibliographic search (and API key never sent to Crossref)
  const seenUrls = [];
  const chainReport = await verifyBib.verifyBibEntries(singleNoDoi, {
    fetchImpl: async (url) => {
      seenUrls.push(url);
      if (url.startsWith("https://api.openalex.org/")) return mockResponse(429, {});
      return mockResponse(200, {
        message: {
          items: [
            {
              DOI: "10.1234/fallback.2024.1",
              title: ["Adaptive Queue Scheduling Study"],
              issued: { "date-parts": [[2024]] },
              author: [{ family: "Hidayat" }],
            },
          ],
        },
      });
    },
    lookupMissingDoi: true,
    openalexApiKey: secretKey,
    delayMs: 0,
  });
  assert.equal(seenUrls.length, 2);
  assert.ok(seenUrls[0].startsWith("https://api.openalex.org/"));
  assert.ok(seenUrls[1].startsWith("https://api.crossref.org/") && !seenUrls[1].includes(secretKey));
  assert.equal(chainReport.entries[0].status, "SUGGESTED_MATCH");
  assert.equal(chainReport.entries[0].registry, "crossref");
  assert.equal(chainReport.entries[0].suggested_doi, "10.1234/fallback.2024.1");
});

test("Fase 26 (R6): pathological 10k-record .ris, UTF-16 LE BOM decoding, and maxFileBytes safety limit", async () => {
  // 1. 10,000 RIS records with mixed CRLF/LF, missing tags, long title, and intentional duplicate key/DOI
  const chunks = [];
  for (let i = 0; i < 10000; i++) {
    const eol = i % 2 === 0 ? "\r\n" : "\n";
    chunks.push(
      `TY  - JOUR${eol}ID  - rec_${i}${eol}AU  - Author${i}, A.${eol}TI  - Study Number ${i}${eol}PY  - 2024${eol}ER  -${eol}`
    );
  }
  chunks.push(`TY  - JOUR\nID  - rec_0\nTI  - ${"Long ".repeat(500)}Title\nDO  - 10.1000/dup.1\nER  -\n`);
  chunks.push("TY  - JOUR\nID  - rec_dup_doi\nDO  - https://doi.org/10.1000/DUP.1\nER  -\n");
  chunks.push("TY  - JOUR\nER  -\n"); // empty record without payload -> ignored safely

  const t0 = Date.now();
  const parsed = verifyBib.parseRisEntries(chunks.join(""), "big.ris");
  const dups = verifyBib.detectDuplicates(parsed);
  const elapsedMs = Date.now() - t0;

  assert.equal(parsed.length, 10002);
  assert.equal(dups.duplicate_keys.length, 1);
  assert.equal(dups.duplicate_keys[0].key, "rec_0");
  assert.equal(dups.duplicate_dois.length, 1);
  assert.ok(elapsedMs < 5000, `10k RIS parse + duplicate scan should complete fast (took ${elapsedMs} ms)`);

  // 2. UTF-16 LE BOM .ris file (EndNote Windows export) and maxFileBytes cap
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sinura-ris-hardening-"));
  try {
    const utf16Fp = path.join(dir, "endnote-utf16.ris");
    const risText = "TY  - BOOK\r\nID  - endnote2024\r\nAU  - Putra, A.\r\nTI  - Sistem Informasi\r\nPY  - 2024\r\nER  -\r\n";
    const utf16Buf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(risText, "utf16le")]);
    fs.writeFileSync(utf16Fp, utf16Buf);

    const rUtf16 = await verifyBib.verifyBibFile(utf16Fp, { delayMs: 0 });
    assert.equal(rUtf16.entries.length, 1);
    assert.equal(rUtf16.entries[0].key, "endnote2024");
    assert.equal(rUtf16.entries[0].status, "UNVERIFIED_NO_DOI");

    await assert.rejects(
      () => verifyBib.verifyBibFile(utf16Fp, { maxFileBytes: 16 }),
      /exceeds safety size limit/i
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Fase 32: retraction detection catches Crossref is-retracted-by, updated-by, RETRACTED title, DataCite IsRetractedBy, and OpenAlex is_retracted with --allow-retracted override", async () => {
  const bib = [
    "@article{ret_rel, author={Smith, J.}, title={Flawed Trial Study}, year={2022}, doi={10.1000/ret.rel}}",
    "@article{ret_upd, author={Doe, A.}, title={Questionable Biomarker Assay}, year={2021}, doi={10.1000/ret.upd}}",
    "@article{ret_title, author={Lee, K.}, title={Synthetic Cell Signal}, year={2020}, doi={10.1000/ret.title}}",
    "@misc{ret_dc, author={Kim, S.}, title={Withdrawn Preprint Dataset}, year={2023}, doi={10.48550/arXiv.2301.00099}}",
    "@article{ret_oa, author={Patel, R.}, title={Retracted OpenAlex Entry}, year={2022}}",
    "@article{clean_work, author={Putra, A.}, title={Reliable Validated Benchmark}, year={2024}, doi={10.1000/clean.1}}",
  ].join("\n");

  const mockFetch = async (url) => {
    if (url.includes("10.1000%2Fret.rel")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/ret.rel",
          title: ["Flawed Trial Study"],
          issued: { "date-parts": [[2022]] },
          author: [{ family: "Smith" }],
          relation: { "is-retracted-by": [{ id: "10.1000/ret.notice.1", "id-type": "doi" }] },
        },
      });
    }
    if (url.includes("10.1000%2Fret.upd")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/ret.upd",
          title: ["Questionable Biomarker Assay"],
          issued: { "date-parts": [[2021]] },
          author: [{ family: "Doe" }],
          "updated-by": [{ type: "retraction", DOI: "10.1000/ret.notice.2" }],
        },
      });
    }
    if (url.includes("10.1000%2Fret.title")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/ret.title",
          title: ["RETRACTED ARTICLE: Completely Changed Publisher Notice Title"],
          issued: { "date-parts": [[2020]] },
          author: [{ family: "Lee" }],
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.2301.00099")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arXiv.2301.00099",
            titles: [{ title: "Withdrawn Preprint Dataset" }],
            publicationYear: 2023,
            creators: [{ familyName: "Kim" }],
            relatedIdentifiers: [{ relationType: "IsRetractedBy", relatedIdentifier: "10.48550/arXiv.2301.00099.retract" }],
          },
        },
      });
    }
    if (url.startsWith("https://api.openalex.org/works")) {
      return mockResponse(200, {
        results: [
          {
            display_name: "Retracted OpenAlex Entry",
            doi: "https://doi.org/10.1000/ret.oa",
            publication_year: 2022,
            is_retracted: true,
            authorships: [{ author: { display_name: "R. Patel" } }],
          },
        ],
      });
    }
    if (url.includes("10.1000%2Fclean.1")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/clean.1",
          title: ["Reliable Validated Benchmark"],
          issued: { "date-parts": [[2024]] },
          author: [{ family: "Putra" }],
        },
      });
    }
    return mockResponse(404, {});
  };

  const entries = verifyBib.parseBibEntries(bib, "retract.bib");
  const failRep = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: mockFetch,
    lookupMissingDoi: true,
    openalexApiKey: "test-key",
    delayMs: 0,
  });
  const byKey = Object.fromEntries(failRep.entries.map((e) => [e.key, e]));
  assert.equal(failRep.status, "FAIL");
  assert.equal(failRep.summary.retracted_work, 5);
  assert.equal(byKey.ret_rel.status, "RETRACTED_WORK");
  assert.equal(byKey.ret_rel.retraction_evidence.notice_doi, "10.1000/ret.notice.1");
  assert.equal(byKey.ret_upd.status, "RETRACTED_WORK");
  assert.equal(byKey.ret_upd.retraction_evidence.notice_doi, "10.1000/ret.notice.2");
  assert.equal(byKey.ret_title.status, "RETRACTED_WORK", "RETRACTED_WORK must win over METADATA_MISMATCH");
  assert.equal(byKey.ret_dc.status, "RETRACTED_WORK");
  assert.equal(byKey.ret_dc.retraction_evidence.source, "datacite");
  assert.equal(byKey.ret_oa.status, "RETRACTED_WORK");
  assert.equal(byKey.ret_oa.retraction_evidence.source, "openalex");
  assert.equal(byKey.clean_work.status, "VERIFIED");
  assert.equal(byKey.clean_work.retraction_evidence, undefined);

  // With --allow-retracted override: status downgrades to PASS-WITH-UNVERIFIED and marks retraction_allowed
  const allowedRep = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: mockFetch,
    lookupMissingDoi: true,
    openalexApiKey: "test-key",
    allowRetracted: true,
    delayMs: 0,
  });
  assert.equal(allowedRep.status, "PASS-WITH-UNVERIFIED");
  assert.equal(allowedRep.summary.retracted_work, 5);
  assert.equal(allowedRep.entries[0].retraction_allowed, true);
  assert.equal(verifyBib.parseVerifyArgs(["refs.bib", "--allow-retracted"]).options.allowRetracted, true);
});

test("Fase 32: preprint-to-published upgrade surfaces Crossref is-preprint-of and DataCite arXiv relatedIdentifiers without blocking VERIFIED", async () => {
  const bib = [
    "@misc{bio_pub, author={Chen, L.}, title={Single Cell Atlas Preprint}, year={2023}, doi={10.1101/2023.01.01.123456}}",
    "@misc{arxiv_pub, author={Vaswani, A.}, title={Attention Is All You Need}, year={2017}, journal={arXiv preprint arXiv:1706.03762}}",
    "@misc{arxiv_unpub, author={Surya, B.}, title={Fresh Unpublished Preprint}, year={2025}, note={arXiv:2501.09999v2}}",
  ].join("\n");

  const mockFetch = async (url) => {
    if (url.includes("api.crossref.org/works/10.1101%2F2023.01.01.123456")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1101/2023.01.01.123456",
          title: ["Single Cell Atlas Preprint"],
          issued: { "date-parts": [[2023]] },
          author: [{ family: "Chen" }],
          relation: { "is-preprint-of": [{ id: "10.1038/s41586-024-00001-1", "id-type": "doi" }] },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.1706.03762")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arXiv.1706.03762",
            titles: [{ title: "Attention Is All You Need" }],
            publicationYear: 2017,
            creators: [{ familyName: "Vaswani" }],
            relatedIdentifiers: [
              { relationType: "IsVersionOf", relatedIdentifierType: "DOI", relatedIdentifier: "10.5555/3295222.3295349" },
            ],
          },
        },
      });
    }
    if (url.includes("api.datacite.org/dois/10.48550%2FarXiv.2501.09999")) {
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arXiv.2501.09999",
            titles: [{ title: "Fresh Unpublished Preprint" }],
            publicationYear: 2025,
            creators: [{ familyName: "Surya" }],
          },
        },
      });
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(bib, "preprints.bib"), {
    fetchImpl: mockFetch,
    delayMs: 0,
  });
  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(report.status, "PASS");
  assert.equal(report.summary.verified, 3);
  assert.equal(byKey.bio_pub.status, "VERIFIED");
  assert.deepEqual(byKey.bio_pub.published_version, { doi: "10.1038/s41586-024-00001-1", source: "crossref" });
  assert.equal(byKey.arxiv_pub.status, "VERIFIED");
  assert.equal(byKey.arxiv_pub.doi_source, "derived_arxiv_eprint");
  assert.deepEqual(byKey.arxiv_pub.published_version, { doi: "10.5555/3295222.3295349", source: "datacite" });
  assert.equal(byKey.arxiv_unpub.status, "VERIFIED");
  assert.equal(byKey.arxiv_unpub.published_version, undefined);
});

test("Fase 32: Google Scholar arXiv fields derive canonical DOIs while rejecting bare numbers and non-arXiv repositories", () => {
  const bib = [
    "@article{gs_journal, author={A}, title={T}, year={2020}, journal={arXiv preprint arXiv:2002.05202}}",
    "@misc{gs_howpub, author={A}, title={T}, year={2020}, howpublished={arXiv preprint arXiv:2002.05202v2}}",
    "@article{gs_jtitle, author={A}, title={T}, year={2024}, journaltitle={arXiv:2412.06464}}",
    "@misc{gs_note, author={A}, title={T}, year={2024}, note={Preprint arXiv:2412.06464v3}}",
    "@misc{gs_note_url, author={A}, title={T}, year={2024}, note={See https://arxiv.org/abs/2412.06464v1}}",
    "@misc{bare_num, author={A}, title={T}, year={2024}, note={Technical Report 2024.12345}}",
    "@misc{hal_note, author={A}, title={T}, year={2024}, eprinttype={HAL}, note={See arXiv:2412.06464}}",
  ].join("\n");

  const entries = verifyBib.parseBibEntries(bib, "scholar.bib");
  assert.equal(verifyBib.deriveArxivDoi(entries[0]), "10.48550/arXiv.2002.05202");
  assert.equal(verifyBib.deriveArxivDoi(entries[1]), "10.48550/arXiv.2002.05202");
  assert.equal(verifyBib.deriveArxivDoi(entries[2]), "10.48550/arXiv.2412.06464");
  assert.equal(verifyBib.deriveArxivDoi(entries[3]), "10.48550/arXiv.2412.06464");
  assert.equal(verifyBib.deriveArxivDoi(entries[4]), "10.48550/arXiv.2412.06464");
  assert.equal(verifyBib.deriveArxivDoi(entries[5]), null, "Bare numeric report ID must not derive arXiv DOI");
  assert.equal(verifyBib.deriveArxivDoi(entries[6]), null, "Explicit eprinttype=HAL must suppress arXiv note derivation");
});

test("Fase 33: --doi single-DOI fast-path verifies metadata, OA link, retraction, and rejects conflicting args", async () => {
  assert.equal(verifyBib.parseVerifyArgs(["--doi", "10.1000/test.1"]).doi, "10.1000/test.1");
  assert.equal(verifyBib.parseVerifyArgs(["--doi=10.1000/test.2"]).doi, "10.1000/test.2");
  assert.throws(
    () => verifyBib.parseVerifyArgs(["refs.bib", "--doi", "10.1000/test.1"]),
    /Cannot combine --doi with a file path/
  );

  // Invalid DOI format fails offline without network calls
  let called = 0;
  const badRep = await verifyBib.verifySingleDoi("not-a-valid-doi", {
    fetchImpl: async () => {
      called += 1;
      return mockResponse(200, {});
    },
    delayMs: 0,
  });
  assert.equal(called, 0);
  assert.equal(badRep.status, "FAIL");
  assert.equal(badRep.entries[0].status, "INVALID_DOI_FORMAT");

  // Valid single DOI returns VERIFIED + remote metadata + open_access_url
  const okRep = await verifyBib.verifySingleDoi("https://doi.org/10.1000/oa.2025.1", {
    fetchImpl: async (url) => {
      if (url.includes("api.crossref.org/works/10.1000%2Foa.2025.1")) {
        return mockResponse(200, {
          message: {
            DOI: "10.1000/oa.2025.1",
            title: ["Open Access Clinical Meta-Analysis"],
            issued: { "date-parts": [[2025]] },
            author: [{ family: "Wijaya" }],
            link: [{ URL: "https://example.org/paper.pdf", "content-type": "application/pdf" }],
          },
        });
      }
      return mockResponse(404, {});
    },
    delayMs: 0,
  });
  assert.equal(okRep.status, "PASS");
  assert.equal(okRep.entries[0].key, "cli-doi");
  assert.equal(okRep.entries[0].status, "VERIFIED");
  assert.equal(okRep.entries[0].remote_title, "Open Access Clinical Meta-Analysis");
  assert.equal(okRep.entries[0].remote_first_author, "Wijaya");
  assert.equal(okRep.entries[0].open_access_url, "https://example.org/paper.pdf");
});

test("Fase 33: keyless Europe PMC fallback finds biomedical DOIs, handles Surname-Initials & retraction, rejects cross-decade mismatch, and enforces host allowlist", async () => {
  const bib = [
    '@article{bio_match, author={Santoso, B. and Putri, R.}, title={Metformin "Extended" Clinical Outcomes in Type 2 Diabetes}, year={2023}}',
    "@article{bio_old, author={Santoso, B.}, title={Metformin Clinical Outcomes in Type 2 Diabetes}, year={2024}}",
    "@article{bio_ret, author={Tanaka, H.}, title={Retracted Oncology Biomarker Panel}, year={2022}}",
  ].join("\n");
  const entries = verifyBib.parseBibEntries(bib, "bio.bib");

  // AuthorString fallback ("Surname Initials") works cleanly even without authorList
  const fromStr = verifyBib.extractEuropePmcCandidate({
    title: "<i>Metformin</i> Outcomes",
    doi: "10.1000/epmc.1",
    pubYear: "2023",
    authorString: "Santoso B, Putri RA.",
  });
  assert.deepEqual(fromStr.authors, ["Santoso", "Putri"]);
  assert.deepEqual(fromStr.years, [2023]);
  assert.equal(fromStr.title, "Metformin Outcomes");

  const urls = [];
  const mockFetch = async (url) => {
    urls.push(url);
    if (url.startsWith("https://api.crossref.org/works?query.bibliographic=")) {
      return mockResponse(200, { message: { items: [] } });
    }
    if (url.startsWith("https://www.ebi.ac.uk/europepmc/webservices/rest/search")) {
      assert.ok(url.includes("resultType=core"), "Europe PMC query should request resultType=core");
      assert.ok(!decodeURIComponent(url).includes('""'), "Quotes inside title must be sanitized before Lucene TITLE query");
      if (url.includes("Extended")) {
        return mockResponse(200, {
          resultList: {
            result: [
              {
                title: "Metformin Extended Clinical Outcomes in Type 2 Diabetes",
                doi: "10.1016/j.diab.2023.100",
                pubYear: "2023",
                isOpenAccess: "Y",
                pmcid: "PMC9991234",
                authorList: { author: [{ lastName: "Santoso" }, { lastName: "Putri" }] },
              },
            ],
          },
        });
      }
      if (url.includes("Oncology")) {
        return mockResponse(200, {
          resultList: {
            result: [
              {
                title: "Retracted Oncology Biomarker Panel",
                doi: "10.1016/j.onc.2022.55",
                pubYear: "2022",
                authorList: { author: [{ lastName: "Tanaka" }] },
                pubTypeList: { pubType: ["Journal Article", "Retracted Publication"] },
              },
            ],
          },
        });
      }
      return mockResponse(200, {
        resultList: {
          result: [
            {
              title: "Metformin Clinical Outcomes in Type 2 Diabetes",
              doi: "10.1016/j.diab.2011.01",
              pubYear: "2011",
              authorList: { author: [{ lastName: "Santoso" }] },
            },
          ],
        },
      });
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: mockFetch,
    lookupMissingDoi: true,
    openalexApiKey: "",
    delayMs: 0,
  });
  const byKey = Object.fromEntries(report.entries.map((e) => [e.key, e]));
  assert.equal(byKey.bio_match.status, "SUGGESTED_MATCH");
  assert.equal(byKey.bio_match.registry, "europe_pmc");
  assert.equal(byKey.bio_match.suggested_doi, "10.1016/j.diab.2023.100");
  assert.equal(byKey.bio_match.open_access_url, "https://europepmc.org/article/PMC/PMC9991234");
  assert.equal(byKey.bio_old.status, "UNVERIFIED_NO_DOI", "Cross-decade Europe PMC candidate (2011 vs 2024) must be rejected");
  assert.equal(byKey.bio_ret.status, "RETRACTED_WORK");
  assert.equal(byKey.bio_ret.retraction_evidence.source, "europe_pmc");
  assert.ok(verifyBib.ALLOWED_HOSTS.has("www.ebi.ac.uk"));
  await assert.rejects(
    () => verifyBib.safeFetchJson("https://evil.ebi.ac.uk/europepmc", { fetchImpl: async () => mockResponse(200, {}) }),
    /non-allowlisted host/
  );
});

test("Fase 38: Crossref withdrawals fail as RETRACTED_WORK and expressions of concern surface concern_evidence across Crossref and Europe PMC", async () => {
  const bib = [
    "@article{w_upd, title={Sparse Attention in Clinical Triage}, author={Chen, Li}, year={2025}, doi={10.1000/w.upd}}",
    "@article{w_title, title={Early Assay Study}, author={Chen, Li}, year={2024}, doi={10.1000/w.title}}",
    "@article{eoc_cr, title={Clinical Cohort Analysis}, author={Putra, A.}, year={2024}, doi={10.1000/eoc.1}}",
    "@article{eoc_epmc, title={Biomarker Panel Inquiry Study}, author={Tanaka, H.}, year={2023}}",
  ].join("\n");

  const mockFetch = async (url) => {
    if (url.includes("10.1000%2Fw.upd")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/w.upd",
          title: ["Sparse Attention in Clinical Triage"],
          issued: { "date-parts": [[2025]] },
          author: [{ family: "Chen" }],
          "updated-by": [{ type: "withdrawal", DOI: "10.1000/w.notice.1" }],
        },
      });
    }
    if (url.includes("10.1000%2Fw.title")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/w.title",
          title: ["WITHDRAWN: Early Assay Study"],
          issued: { "date-parts": [[2024]] },
          author: [{ family: "Chen" }],
        },
      });
    }
    if (url.includes("10.1000%2Feoc.1")) {
      return mockResponse(200, {
        message: {
          DOI: "10.1000/eoc.1",
          title: ["Clinical Cohort Analysis"],
          issued: { "date-parts": [[2024]] },
          author: [{ family: "Putra" }],
          "updated-by": [{ type: "expression_of_concern", DOI: "10.1000/eoc.notice.1" }],
        },
      });
    }
    if (url.startsWith("https://api.crossref.org/works?query.bibliographic=")) {
      return mockResponse(200, { message: { items: [] } });
    }
    if (url.startsWith("https://www.ebi.ac.uk/europepmc/webservices/rest/search")) {
      return mockResponse(200, {
        resultList: {
          result: [
            {
              title: "Biomarker Panel Inquiry Study",
              doi: "10.1016/j.bio.2023.88",
              pubYear: "2023",
              authorList: { author: [{ lastName: "Tanaka" }] },
              pubTypeList: { pubType: ["Journal Article", "Expression of Concern"] },
            },
          ],
        },
      });
    }
    return mockResponse(404, {});
  };

  const entries = verifyBib.parseBibEntries(bib, "concern.bib");
  const fullRep = await verifyBib.verifyBibEntries(entries, {
    fetchImpl: mockFetch,
    lookupMissingDoi: true,
    openalexApiKey: "",
    delayMs: 0,
  });
  const byKey = Object.fromEntries(fullRep.entries.map((e) => [e.key, e]));
  assert.equal(fullRep.status, "FAIL", "Withdrawal entries must fail overall status");
  assert.equal(fullRep.summary.retracted_work, 2);
  assert.equal(fullRep.summary.expression_of_concern, 2);
  assert.equal(byKey.w_upd.status, "RETRACTED_WORK");
  assert.equal(byKey.w_upd.retraction_evidence.notice_doi, "10.1000/w.notice.1");
  assert.equal(byKey.w_title.status, "RETRACTED_WORK");
  assert.equal(byKey.eoc_cr.status, "EXPRESSION_OF_CONCERN");
  assert.equal(byKey.eoc_cr.concern_evidence.notice_doi, "10.1000/eoc.notice.1");
  assert.equal(byKey.eoc_epmc.status, "EXPRESSION_OF_CONCERN");
  assert.equal(byKey.eoc_epmc.concern_evidence.source, "europe_pmc");

  // Expression of concern alone yields PASS-WITH-UNVERIFIED (non-blocking advisory)
  const eocOnly = await verifyBib.verifyBibEntries([entries[2]], { fetchImpl: mockFetch, delayMs: 0 });
  assert.equal(eocOnly.status, "PASS-WITH-UNVERIFIED");
  assert.equal(eocOnly.summary.expression_of_concern, 1);
});

test("Fase 41: verify-bib flags fabricated co-authors while avoiding false positives on DataCite commas, 2-letter surnames, and compound names", async () => {
  const runCrossref = (bib, remoteAuthors) =>
    verifyBib.verifyBibEntries(verifyBib.parseBibEntries(bib, "coauthor.bib"), {
      delayMs: 0,
      fetchImpl: async () =>
        mockResponse(200, {
          message: {
            DOI: "10.1000/co.1",
            title: ["Sparse Attention in Clinical Triage"],
            issued: { "date-parts": [[2025]] },
            author: remoteAuthors,
          },
        }),
    });

  // 1. Fabricated second co-author triggers METADATA_MISMATCH -> FAIL
  const fakeBib =
    "@article{a,title={Sparse Attention in Clinical Triage},author={Chen, Li and Park, Min},year={2025},doi={10.1000/co.1}}";
  const fakeRes = await runCrossref(fakeBib, [{ family: "Chen" }, { family: "Miller" }]);
  assert.equal(fakeRes.entries[0].status, "METADATA_MISMATCH");
  assert.equal(fakeRes.status, "FAIL");
  assert.match(fakeRes.entries[0].issues.join(" "), /Co-author mismatch.*park/i);

  // 2. Valid co-authors verify cleanly
  const validRes = await runCrossref(fakeBib, [{ family: "Chen" }, { family: "Park" }]);
  assert.equal(validRes.entries[0].status, "VERIFIED");
  assert.equal(validRes.status, "PASS");

  // 3. DataCite comma-formatted creator.name without familyName (e.g. "Park, Min") must NOT false-positive
  const dcBib =
    "@article{dc,title={Sparse Attention in Clinical Triage},author={Chen, Li and Park, Min},year={2025},doi={10.48550/arXiv.2501.00001}}";
  const dcRes = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(dcBib, "dc.bib"), {
    delayMs: 0,
    fetchImpl: async (url) => {
      if (url.includes("api.crossref.org")) return mockResponse(404, {});
      return mockResponse(200, {
        data: {
          attributes: {
            doi: "10.48550/arXiv.2501.00001",
            titles: [{ title: "Sparse Attention in Clinical Triage" }],
            publicationYear: 2025,
            creators: [{ name: "Chen, Li" }, { name: "Park, Min" }],
          },
        },
      });
    },
  });
  assert.equal(dcRes.entries[0].status, "VERIFIED");

  // 4. East Asian 2-letter surname inversion ("Wu Lei") + apostrophe/hyphenated/compound co-authors
  const intlBib =
    "@article{intl,title={Sparse Attention in Clinical Triage},author={Chen Wei and Wu Lei and Sean O'Brien and Tariq Al-Mansoor and Maria Garcia-Lopez},year={2025},doi={10.1000/co.1}}";
  const intlRes = await runCrossref(intlBib, [
    { family: "Chen" },
    { family: "Wu" },
    { family: "OBrien" },
    { family: "Almansoor" },
    { family: "Garcia" },
  ]);
  assert.equal(intlRes.entries[0].status, "VERIFIED");

  // 5. Trailing "and others": real prefix passes, fabricated co-author before "others" still fails
  const othersOk = await runCrossref(
    "@article{o1,title={Sparse Attention in Clinical Triage},author={Chen, Li and Park, Min and others},year={2025},doi={10.1000/co.1}}",
    [{ family: "Chen" }, { family: "Park" }, { family: "Kim" }]
  );
  assert.equal(othersOk.entries[0].status, "VERIFIED");

  const othersFake = await runCrossref(
    "@article{o2,title={Sparse Attention in Clinical Triage},author={Chen, Li and Ghost, Fake and others},year={2025},doi={10.1000/co.1}}",
    [{ family: "Chen" }, { family: "Park" }, { family: "Kim" }]
  );
  assert.equal(othersFake.entries[0].status, "METADATA_MISMATCH");

  // 6. >5 local authors are conservatively skipped to avoid consortium false positives
  const sixLocal =
    "@article{six,title={Sparse Attention in Clinical Triage},author={Chen, A and B, B and C, C and D, D and E, E and F, F},year={2025},doi={10.1000/co.1}}";
  const sixRes = await runCrossref(sixLocal, [{ family: "Chen" }, { family: "Other" }]);
  assert.equal(sixRes.entries[0].status, "VERIFIED");
});

test("Fase 47: parseVerifyArgs and computeVerifyExitCode support opt-in --fail-on-unverified while preserving default --strict", () => {
  const parsed = verifyBib.parseVerifyArgs(["refs.bib", "--fail-on-unverified"]);
  assert.equal(parsed.target, "refs.bib");
  assert.equal(parsed.failOnUnverified, true);
  assert.equal(parsed.strict, false);

  const passReport = { status: "PASS", summary: { retracted_work: 0 } };
  const unvReport = { status: "PASS-WITH-UNVERIFIED", summary: { retracted_work: 0 } };
  const failReport = { status: "FAIL", summary: { retracted_work: 0 } };
  const retReport = { status: "PASS-WITH-UNVERIFIED", summary: { retracted_work: 1 } };

  assert.equal(verifyBib.computeVerifyExitCode(passReport, { failOnUnverified: true }), 0);
  assert.equal(verifyBib.computeVerifyExitCode(unvReport, { strict: true }), 0);
  assert.equal(verifyBib.computeVerifyExitCode(unvReport, { failOnUnverified: true }), 1);
  assert.equal(verifyBib.computeVerifyExitCode(failReport, { failOnUnverified: true }), 1);
  assert.equal(verifyBib.computeVerifyExitCode(retReport, { allowRetracted: true, strict: true }), 0);
  assert.equal(verifyBib.computeVerifyExitCode(retReport, { allowRetracted: true, failOnUnverified: true }), 1);
});

test("Fase 48: Crossref venue consistency flags fabricated journal names while tolerating abbreviations, LaTeX, aliases (NAACL/NeurIPS/CVPR/KDD), and umbrella series", async () => {
  const bib = [
    "@article{wrongjournal2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, journal={Nature}, year={2024}, doi={10.1371/journal.pone.0001234}}",
    "@article{latexjournal2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, journal={\\textit{Nature}}, year={2024}, doi={10.1038/nature.2024.001}}",
    "@article{abbrevok2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, journal={J. Mach. Learn. Res.}, year={2024}, doi={10.5555/jmlr.2024.001}}",
    "@inproceedings{cvprok2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, booktitle={CVPR}, year={2024}, doi={10.1109/cvpr.2024.0001}}",
    "@inproceedings{naaclok2019, author={Devlin, Jacob and Chang, Ming-Wei}, title={BERT Pre-training of Deep Bidirectional Transformers for Language Understanding}, booktitle={NAACL-HLT}, year={2019}, doi={10.18653/v1/N19-1423}}",
    "@inproceedings{neuripsok2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, booktitle={NeurIPS}, year={2024}, doi={10.5555/neurips.2024.1}}",
    "@inproceedings{kddok2019, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, booktitle={KDD}, year={2019}, doi={10.1145/3292500.3330701}}",
    "@inproceedings{jpcsok2018, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, booktitle={ICICoS 2018}, year={2018}, doi={10.1088/1742-6596/1196/1/012041}}",
    "@inproceedings{confadvisory2024, author={Smith, Alice and Chen, Wei}, title={Evaluating Clinical Triage Models in Primary Care}, booktitle={Regional AI Symposium}, year={2024}, doi={10.1109/icra.2024.99}}",
  ].join("\n");

  const base = {
    title: ["Evaluating Clinical Triage Models in Primary Care"],
    author: [{ family: "Smith", given: "Alice" }, { family: "Chen", given: "Wei" }],
    published: { "date-parts": [[2024]] },
  };

  const mockFetch = async (url) => {
    const u = String(url);
    if (u.includes("10.1371%2Fjournal.pone.0001234")) {
      return mockResponse(200, {
        message: { ...base, type: "journal-article", DOI: "10.1371/journal.pone.0001234", "container-title": ["PLOS ONE"], "short-container-title": ["PLoS ONE"] },
      });
    }
    if (u.includes("10.1038%2Fnature.2024.001")) {
      return mockResponse(200, {
        message: { ...base, type: "journal-article", DOI: "10.1038/nature.2024.001", "container-title": ["Nature"] },
      });
    }
    if (u.includes("10.5555%2Fjmlr.2024.001")) {
      return mockResponse(200, {
        message: { ...base, type: "journal-article", DOI: "10.5555/jmlr.2024.001", "container-title": ["Journal of Machine Learning Research"] },
      });
    }
    if (u.includes("10.1109%2Fcvpr.2024.0001")) {
      return mockResponse(200, {
        message: { ...base, type: "proceedings-article", DOI: "10.1109/cvpr.2024.0001", "container-title": ["Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition"] },
      });
    }
    if (u.includes("10.18653%2Fv1%2FN19-1423")) {
      return mockResponse(200, {
        message: {
          type: "proceedings-article",
          DOI: "10.18653/v1/N19-1423",
          title: ["BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding"],
          author: [{ family: "Devlin" }, { family: "Chang" }],
          published: { "date-parts": [[2019]] },
          "container-title": ["Proceedings of the 2019 Conference of the North American Chapter of the Association for Computational Linguistics: Human Language Technologies, Volume 1"],
        },
      });
    }
    if (u.includes("10.5555%2Fneurips.2024.1")) {
      return mockResponse(200, {
        message: { ...base, type: "proceedings-article", DOI: "10.5555/neurips.2024.1", "container-title": ["Advances in Neural Information Processing Systems"] },
      });
    }
    if (u.includes("10.1145%2F3292500.3330701")) {
      return mockResponse(200, {
        message: {
          ...base,
          type: "proceedings-article",
          DOI: "10.1145/3292500.3330701",
          published: { "date-parts": [[2019]] },
          "container-title": ["Proceedings of the 25th ACM SIGKDD International Conference on Knowledge Discovery &amp; Data Mining"],
          event: { name: "KDD '19: The 25th ACM SIGKDD Conference on Knowledge Discovery and Data Mining" },
        },
      });
    }
    if (u.includes("10.1088%2F1742-6596%2F1196%2F1%2F012041")) {
      return mockResponse(200, {
        message: { ...base, type: "journal-article", DOI: "10.1088/1742-6596/1196/1/012041", published: { "date-parts": [[2018]] }, "container-title": ["Journal of Physics: Conference Series"] },
      });
    }
    if (u.includes("10.1109%2Ficra.2024.99")) {
      return mockResponse(200, {
        message: { ...base, type: "proceedings-article", DOI: "10.1109/icra.2024.99", "container-title": ["IEEE International Conference on Robotics and Automation"] },
      });
    }
    return mockResponse(404, {});
  };

  const report = await verifyBib.verifyBibEntries(verifyBib.parseBibEntries(bib, "venue.bib"), {
    fetchImpl: mockFetch,
    delayMs: 0,
  });
  const byKey = Object.fromEntries(report.entries.map((r) => [r.key, r]));

  assert.equal(byKey.wrongjournal2024.status, "METADATA_MISMATCH");
  assert.ok((byKey.wrongjournal2024.issues || []).some((m) => /Venue mismatch/i.test(m)));

  for (const okKey of ["latexjournal2024", "abbrevok2024", "cvprok2024", "naaclok2019", "neuripsok2024", "kddok2019", "jpcsok2018"]) {
    assert.equal(byKey[okKey].status, "VERIFIED", `${okKey} must verify cleanly, got: ${JSON.stringify(byKey[okKey])}`);
  }
  assert.equal(byKey.confadvisory2024.status, "VERIFIED", "non-journal proceedings difference should remain non-blocking advisory");
  assert.ok((byKey.confadvisory2024.notes || []).some((n) => /Venue differs from Crossref container-title/i.test(n)));

  // RIS JF/JO/T2/JA venue parsing catches fabricated journal on real DOI too
  const ris = [
    "TY  - JOUR",
    "ID  - riswrong",
    "TI  - Evaluating Clinical Triage Models in Primary Care",
    "AU  - Smith, Alice",
    "AU  - Chen, Wei",
    "JF  - Nature",
    "PY  - 2024",
    "DO  - 10.1371/journal.pone.0001234",
    "ER  -",
  ].join("\n");
  const risRep = await verifyBib.verifyBibEntries(verifyBib.parseRisEntries(ris, "venue.ris"), {
    fetchImpl: mockFetch,
    delayMs: 0,
  });
  assert.equal(risRep.entries[0].status, "METADATA_MISMATCH");
  assert.ok((risRep.entries[0].issues || []).some((m) => /Venue mismatch/i.test(m)));

  // Fase 49: RIS CONF routes T2 into booktitle (non-blocking advisory, matching BibTeX @inproceedings)
  const risConf = [
    "TY  - CONF",
    "ID  - risconf",
    "TI  - Evaluating Clinical Triage Models in Primary Care",
    "AU  - Smith, Alice",
    "AU  - Chen, Wei",
    "T2  - Regional AI Symposium",
    "PY  - 2024",
    "DO  - 10.1109/icra.2024.99",
    "ER  -",
  ].join("\n");
  const parsedConf = verifyBib.parseRisEntries(risConf, "conf.ris");
  assert.equal(parsedConf[0].journal, "");
  assert.equal(parsedConf[0].booktitle, "Regional AI Symposium");
  const risConfRep = await verifyBib.verifyBibEntries(parsedConf, { fetchImpl: mockFetch, delayMs: 0 });
  assert.equal(risConfRep.entries[0].status, "VERIFIED");
  assert.ok((risConfRep.entries[0].notes || []).some((n) => /Venue differs from Crossref container-title/i.test(n)));
});

test("Fase 52: 6-50 local authors emit bounded non-blocking co-author advisory notes while <=5 stays strict and >50 skips consortia", async () => {
  const remoteSix = ["Chen", "Wong", "Garcia", "Kumar", "Sato", "Okafor"];
  const runWithRemote = (authors, remoteAuthors = remoteSix) =>
    verifyBib.verifyBibEntries(
      verifyBib.parseBibEntries(
        `@article{a,title={Sparse Attention in Clinical Triage},author={${authors}},year={2025},doi={10.1000/x}}`,
        "r.bib"
      ),
      {
        delayMs: 0,
        fetchImpl: async () =>
          mockResponse(200, {
            message: {
              DOI: "10.1000/x",
              title: ["Sparse Attention in Clinical Triage"],
              issued: { "date-parts": [[2025]] },
              author: remoteAuthors.map((family) => ({ family })),
            },
          }),
      }
    );

  // 1. Six local authors with 1 fabricated co-author -> VERIFIED + non-blocking advisory note
  const fake6 = await runWithRemote(
    "Chen, Li and Wong, A and Garcia, B and Kumar, C and Sato, D and Fiktif, Budi"
  );
  assert.equal(fake6.entries[0].status, "VERIFIED");
  assert.match(
    (fake6.entries[0].notes || []).join(" "),
    /Check co-authors manually; not found in the registry record: "fiktif"\./i
  );
  assert.equal(
    verifyBib.computeVerifyExitCode(fake6, { strict: true, failOnUnverified: true }),
    0,
    "Advisory note on 6+ authors must remain non-blocking"
  );

  // 2. Six local authors all present in registry -> clean VERIFIED without advisory note
  const real6 = await runWithRemote(
    "Chen, Li and Wong, A and Garcia, B and Kumar, C and Sato, D and Okafor, E"
  );
  assert.equal(real6.entries[0].status, "VERIFIED");
  assert.doesNotMatch((real6.entries[0].notes || []).join(" "), /Check co-authors manually/i);

  // 3. Five local authors with 1 fabricated co-author -> remains hard METADATA_MISMATCH
  const fake5 = await runWithRemote("Chen, Li and Wong, A and Garcia, B and Kumar, C and Fiktif, Budi");
  assert.equal(fake5.entries[0].status, "METADATA_MISMATCH");
  assert.ok((fake5.entries[0].issues || []).some((m) => /Co-author mismatch.*fiktif/i.test(m)));

  // 4. Truncated registry record on 10-author paper caps displayed surnames to 5 + overflow counter
  const tenAuthors = [
    "Chen, Li",
    "Wong, A",
    "Alpha, B",
    "Beta, C",
    "Gamma, D",
    "Delta, E",
    "Epsilon, F",
    "Zeta, G",
    "Eta, H",
    "Theta, I",
  ].join(" and ");
  const capped = await runWithRemote(tenAuthors, ["Chen", "Wong"]);
  assert.equal(capped.entries[0].status, "VERIFIED");
  assert.match(
    (capped.entries[0].notes || []).join(" "),
    /Check co-authors manually; not found in the registry record: "alpha, beta, gamma, delta, epsilon, \+3 more"\./i
  );

  // 5. Mega-consortium (>50 local authors) skips advisory cleanly without unbounded noise
  const consortiumAuthors = [
    "Chen, Li",
    "Wong, A",
    ...Array.from({ length: 53 }, (_, i) => `Member${i + 1}, X`),
  ].join(" and ");
  const mega = await runWithRemote(consortiumAuthors, ["Chen", "Wong"]);
  assert.equal(mega.entries[0].status, "VERIFIED");
  assert.doesNotMatch((mega.entries[0].notes || []).join(" "), /Check co-authors manually/i);

  // 6. Direct helper API keeps default maxLocal=5 while allowing custom bounds
  const sixStr = "Chen, Li and Wong, A and Garcia, B and Kumar, C and Sato, D and Fiktif, Budi";
  assert.deepEqual(verifyBib.findMissingCoauthors(sixStr, remoteSix), []);
  assert.deepEqual(verifyBib.findMissingCoauthors(sixStr, remoteSix, { maxLocal: 10 }), ["fiktif"]);
});
