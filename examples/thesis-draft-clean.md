# Abstrak

Peningkatan volume pengajuan administrasi akademik pada perguruan tinggi kerap memicu antrean pemrosesan yang tidak merata pada sistem layanan konvensional berbasis formulir manual. Ketidakkonsistenan waktu tanggap tersebut menurunkan transparansi pelacakan berkas bagi mahasiswa maupun staf tata usaha. Penelitian ini merancang dan mengevaluasi mekanisme antrean prioritas berbasis aturan layanan untuk meningkatkan prediktabilitas waktu penyelesaian dokumen akademik. Metode penelitian mencakup pemetaan alur proses bisnis pada unit layanan fakultas, perancangan arsitektur sistem informasi antrean, serta pengujian beban menggunakan skenario simulasi transaksi harian dan kuesioner evaluasi pengguna. Pengumpulan data primer dilaksanakan terhadap responden mahasiswa dan operator layanan sesuai kriteria sampel yang ditetapkan pada rancangan penelitian. Pengujian dirancang untuk mengukur rata-rata waktu tunggu pemrosesan sebesar [DATA-01: waktu tunggu rata-rata] serta skor kepuasan pengguna sebesar [DATA-02: skor kepuasan aktual] dibandingkan prosedur antrean manual pada periode akademik yang sama. Mekanisme usulan ini menyediakan model penjadwalan dokumen yang terukur dan akuntabel sebagai dasar evaluasi tata kelola layanan administrasi akademik digital di lingkungan perguruan tinggi.

Kata Kunci: administrasi akademik, antrean prioritas, evaluasi layanan, sistem informasi

## Bab I Pendahuluan

Pertumbuhan jumlah pengajuan surat akademik per semester meningkatkan beban kerja staf tata usaha pada sistem layanan manual [CITE-01: beban kerja layanan akademik]. Keterlambatan verifikasi berkas terjadi karena dokumen diproses secara berurutan tanpa pemisahan tingkat urgensi maupun pemantauan status secara daring. Kondisi tersebut menuntut perancangan mekanisme penjadwalan layanan yang terstruktur agar waktu penyelesaian setiap jenis dokumen dapat diprediksi secara konsisten.

Evaluasi terhadap kinerja mekanisme antrean usulan direncanakan menggunakan metrik waktu tunggu rata-rata dan skor kepuasan pengguna sebagaimana dirangkum pada Tabel 1.1. Seluruh nilai metrik empiris pada tahap perancangan ini masih ditandai dengan [DATA-01: waktu tunggu rata-rata] dan [DATA-02: skor kepuasan aktual] hingga pengujian lapangan selesai dilaksanakan. Pendekatan berbasis bukti tersebut memastikan bahwa setiap klaim peningkatan layanan bertumpu pada pengukuran aktual, bukan estimasi hipotetis.

Tabel 1.1 Rancangan Metrik Evaluasi Layanan Antrean Prioritas

| Metrik Evaluasi | Prosedur Manual (Baseline) | Mekanisme Antrean Prioritas | Sumber Pengukuran |
| :--- | :--- | :--- | :--- |
| Waktu tunggu rata-rata (menit) | [DATA-03: baseline waktu tunggu] | [DATA-01: waktu tunggu rata-rata] | Log transaksi layanan |
| Skor kepuasan pengguna (skala 1–5) | [DATA-04: baseline kepuasan] | [DATA-02: skor kepuasan aktual] | Kuesioner responden |
