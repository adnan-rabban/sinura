# Prose Craft: Indonesian (EYD V / KBBI) & Academic English

Reference companion for `sinura` (`ACA-23`–`ACA-31`, `ACA-34`). Load when drafting, polishing, or auditing scholarly prose.

## 1. Before vs. After Rewrites (Eliminating AI Slop)

### Cosmic Openers, Overclaiming & Hype (`ACA-23`, `ACA-24`)

- **Bad (ID):** *"Di era perkembangan teknologi yang sangat pesat dewasa ini, tidak dapat dipungkiri bahwa machine learning menjadi solusi revolusioner yang sempurna."*
- **Good (ID):** *"Pertumbuhan volume transaksi digital meningkatkan latensi deteksi anomali pada sistem berbasis aturan statis [CITE-01: anomaly detection latency]. Pendekatan \textit{machine learning} digunakan untuk memodelkan pola transaksi non-linear tanpa pembaruan aturan manual."*
- **Bad (Overclaiming — ID/EN):** *"Semua orang tahu bahwa media sosial meningkatkan kinerja UMKM."* / *"Everyone knows deep models undeniably outperform linear baselines."*
- **Good (Evidence-Anchored — ID/EN):** *"Survei empiris pada sektor ritel menunjukkan asosiasi positif antara adopsi media sosial dan jangkauan pelanggan [CITE-02: social media SME reach], meskipun besarannya bergantung pada kapasitas operasional."* / *"Prior benchmarks report higher recall for neural encoders on long clinical notes [CITE-02: clinical NLP benchmarks], whereas linear models remain competitive under small-sample regimes."*
- **Bad (EN):** *"In today's rapidly evolving landscape, cutting-edge transformers offer a seamless game-changer for clinical NLP."*
- **Good (EN):** *"Long clinical notes frequently exceed fixed token windows in standard encoder models [CITE-01: clinical NLP truncation]. Sparse attention mechanisms reduce memory growth from quadratic to linear complexity."*

### Venue-Aware Voice (`ACA-25`)

- **Indonesian Skripsi / Tesis (Objective-Passive Mandatory):**
  - **Bad:** *"Pada bab ini, saya merancang arsitektur sistem dan kami menguji akurasinya."*
  - **Good:** *"Pada bab ini dirancang arsitektur sistem serta dilakukan pengujian akurasi terhadap dataset uji."*
- **International English Journal (Q1 IEEE / ACM / Springer / Elsevier):**
  - **Active Venue Standard (Permitted):** *"We formulate the scheduling problem as a mixed-integer linear program and evaluate it on three public benchmarks."*
  - **Neutral Default (When Venue Prefers Third Person):** *"This study formulates the scheduling problem as a mixed-integer linear program and evaluates it across three benchmarks."*

## 2. EYD V, Punctuation & Notation Hygiene

- **No Em-Dashes (`ACA-26`):**
  - **Bad:** *"Model tersebut—meskipun ringan—mengalami penurunan presisi."*
  - **Good:** *"Model tersebut, meskipun ringan, mengalami penurunan presisi."*
  - **Range Exception (EYD V):** Numeric ranges meaning *"sampai dengan"* may use standard range notation (`150–250 kata`, `Bab I–VI`).
- **Foreign Terms in Indonesian (`ACA-30`):** Italicize unassimilated terms (`\textit{overfitting}`, `*cross-validation*`, `*real-time*`); keep assimilated KBBI loanwords upright (*akurasi, validasi, algoritma, sistem, implementasi*).
- **Acronyms (`ACA-31`):** Expand on first mention per chapter—e.g., *Sistem Pendukung Keputusan (SPK)*, then use `SPK` within that chapter.
- **SI Units & Decimals (`ACA-31`):** Match language decimal marks (`98,5\%` in ID; `98.5\%` in EN) and attach non-breaking spaces in LaTeX (`10~ms`, `220~V`, `5~kHz`).

## 3. Paragraph Cohesion, Reasoning Order & Non-Verbatim Conclusions (`ACA-08`, `ACA-29`, `ACA-34`)

Structure every narrative paragraph with at least 3 cohesive sentences using a deliberate reasoning order: **deductive** **(1) Topic/Claim -> (2) Evidence/Mechanism -> (3) Analytical Synthesis/Link** (default for theory-driven claims), or **inductive** **(1) Specific Empirical Observations -> (2) Pattern Analysis -> (3) Grounded Conclusion** (effective when synthesizing multi-study or field evidence). Rotate connectors instead of repeating *"Oleh karena itu,"* or *"Furthermore,"* across consecutive paragraphs:

- **Causal:** *Akibatnya / Konsekuensinya / Implikasinya* · *Consequently / As a result*
- **Contrast:** *Sebaliknya / Meskipun demikian / Di sisi lain* · *Conversely / Nevertheless / In contrast*
- **Elaboration:** *Secara spesifik / Lebih lanjut / Sejalan dengan temuan tersebut* · *Specifically / Consistent with this observation*

### Non-Verbatim & Non-Cliché Conclusions (`ACA-08`)

- Synthesize verified answers in **fresh phrasing** mapped 1-to-1 to the Research Questions—never copy-paste sentences verbatim from the Introduction or Abstract.
- Forbid empty generic closers (*"Sebagai kesimpulan, teknologi membawa dampak besar bagi kehidupan manusia"* / *"In conclusion, this topic plays a vital role in modern society"*); anchor every concluding sentence to concrete findings and scope boundaries.
