# PROGRESS.md — DOCTO.ID (`docto.id`)

**Versi Saat Ini:** `1.0.8`
**Firebase Project:** `docto-id` (Blaze Plan — Hosting, Firestore, Auth, Storage)

## Active Context
- **Status:** Rilis v1.0.8 live (Web/PWA + OTA). Mesin pemindaian `_shared/aiCore` diperbarui dengan prioritas model cepat stabil, cooldown otomatis, dan fallback batas kuota.

## Rilis v1.0.8 (2026-12-15)
- [x] **Stabilitas `_shared/aiCore` (`src/lib/aiCore.js`):** Prioritas model cepat stabil (`gemini-3.5-flash-lite` → `gemini-3-flash-preview`), cooldown model 3 menit pada error `503`/timeout, dan fallback otomatis saat grounding `tools` terkena batas `429`.

## Rilis v1.0.7 (2026-12-15)
- [x] **Penyelarasan ke `_shared/aiCore` (`src/ai.ts`, `src/utils/clinicalVision.ts`, `src/lib/aiCore.js`/`.d.ts`):** Rolling model-first di seluruh pool kunci Google sehat (`GEMINI_MODEL_CHAINS.fast` / `.chat`), hapus `gemini-3.8-flash` & `gemini-4-hydrogen`, tambah `thinkingConfig`, cooldown `429`, filter `!p.thought`, batas waktu `15–16` detik per percobaan (`42` detik total), serta pesan galat tanpa istilah teknis penyedia, sambil mempertahankan de-identifikasi PII UU PDP, fallback OpenAI, dan Perplexity `deepSearch`.

## Checklist Aktif
- [x] Seluruh perbaikan v1.0.6 terverifikasi di localhost dan dirilis ke produksi (Web/PWA + OTA).

## Known Issues & Pitfalls
- **Firebase Storage Belum Diaktifkan di Console (`docto-id`):** Deploy `storage:rules` dilewati otomatis; file [storage.rules](storage.rules) siap dideploy begitu Storage diinisialisasi via Firebase Console. `scripts/release.js` menargetkan `--only hosting,firestore:rules`.

## Next Step Exact
- Pantau UpdaterAlert v1.0.6 di web/APK dan sinkronkan `scripts/wa-bot/server.js` ke VM Doctobot saat diperlukan.

## Rilis v1.0.6 (2026-12-15)
- [x] **Upgrade Gemini 4 & Parser AI-First + Proteksi Nama DPJP (`src/ai.ts`, `src/utils/clinicalVision.ts`, `src/pages/Brainstorm.tsx`, `src/parser.ts`, `src/utils/patientName.ts`, `src/prompts.ts`, `scripts/wa-bot/server.js`):** Routing model ke `gemini-3.5-flash-lite` (parsing/vision) & `gemini-4-hydrogen` (analisis/chat tanpa `temperature`), mode Brainstorm AI-First dengan fallback lokal offline, blokir nama dokter/DPJP agar tidak masuk sebagai `nama_depan`, dan penurunan `regexRules` ke fallback Step 4.
- [x] **Pemfis GCS/TTV, Konsolidasi Lab GDA/GDS & 29 Skor Klinis/Neurologi (`src/utils/pemfisParser.ts`, `src/components/ClinicalAnatomyMap.tsx`, `src/utils/penunjangNormalizer.ts`, `src/utils/activeRecordNormalizer.ts`, `src/utils/visitePemfis.ts`, `src/utils/anatomyRegions.ts`):** Perbaikan default GCS non-456 & tampilan ringkas `GCS 456` tanpa `EVM` + spasi TTV rapat, konsolidasi `GDA`/`GDS` ke seksi `Lab:`, serta pemindahan `EWS` + 28 skor neurologi/klinis (`NIHSS`, `Siriraj`, `ICH`, `Graeb`, dll.) ke `O_pemfis` dengan editor interaktif 2-arah.
- [x] **Akurasi Guardrails & PDx (`src/utils/clinicalGuardrails.ts`, `src/utils/clinicalExtractor.ts`):** Hentikan auto-inject `HbA1c`/AI Vision `pdxSuggestions`, kenali alias `Konsul Ipd`/`Interna`/`Penyakit Dalam` untuk mencegah duplikasi saran `Sp.PD`, dan filter negasi EKG normal agar tidak memicu false-positive `Troponin I`/`Sp.JP`.

## Rilis v1.0.5 (2026-12-15)
- [x] **Keamanan, Rules & Dependensi:** Lepas tracking Git `public/media/`, blokir `media/**` di `firebase.json` + tambah security headers, perketat `storage.rules` & `firestore.rules` (`ownerUid`), tambah CORS allowlist/rate-limit/anti-IDM fallback MIME di `scripts/wa-bot/server.js`, hapus hardcode UID di `waInboxSync.ts`, perbaiki `oxlint`, dan jalankan `npm audit fix`.
- [x] **Pipeline Fitur & Modal:** Hapus file yatim `Rekap.tsx`, ubah label tab ke-5 menjadi `"Riwayat Pasien"`, lengkapi `useBodyScrollLock` & *Zero Scroll-Bleed* (`Dialog`, `PoliEntryModal`, `BatchTerapiModal`, `ImageViewerModal`, `Lock`), perbarui `UpdaterAlert` (*Solid Bottom Sheet* + *Discreet Pill*), & stabilkan hook `Brainstorm.tsx`.
- [x] **Desain & Dual-Theme:** Aktifkan tema **Terang / Gelap** (`Settings` -> `Preferensi`, token `.dark` obsidian, sinkron `StatusBar`), perlebar proporsi Desktop, bersihkan warna non-whitelist (`teal`/`indigo`) & emoji, dan tambah auto-center strip horizontal (`scrollCenter.ts`).

## Rilis v1.0.4 (2026-12-06)
- [x] **Peta Anatomi Pemeriksaan Fisik Interaktif (`ClinicalAnatomyMap.tsx`, `pemfisParser.ts`, `anatomyRegions.ts`):** Mode visual default dengan sinkronisasi dua arah teks–visual penuh, kontrol Kepala/Neuro (`Pupil mm`, `RCL`, `RCTL`, `Ptosis`, `N. Cranialis I–XII`), Leher (`Tiroid`, `JVP`, `Brudzinski I–IV`), Paru (`Perkusi`, 6 zona lobus klik-SVG `Rhonki`/`Wheezing`), Jantung (`Gallop S3/S4`), Abdomen (`Asites`, `Buli Penuh`, 9 regio SVG, `Hepar`/`Lien`), Punggung & Saraf (`Gibbus`, `Skoliosis`, `Nyeri Spinosus`, `CVA`, `Ballottement`, `Tes Provokasi` Lasegue–Contra-Patrick, `Otonom & Sakral` Perspirasi/TSA/BCR, `Tes Khusus Neurologi`), serta Ekstremitas (`Motorik 4-/4+`, `Tonus` per-ekstremitas, `Tremor`, `Tinel`, `Phalen`, `Pitting/Non-pitting` edema).
- [x] **Kamus Obat Fornas & Guardrails Klinis (`drugs.json`, `clinicalDictionary.ts`, `PredictiveInput.tsx`, `clinicalGuardrails.ts`):** Penambahan 168 entri obat *lazy-load* (`Vitamin B1/B6/B12/B Kompleks/C`, Obgyn, Reumatologi, Mata/THT, Topikal, dll.), penanda non-strict status Fornas BPJS + alternatif Fornas, interaksi neuro-kardio (`Valproat+Meropenem`, induksi CYP450, `Metoclopramide+Antipsikotik`, `Digoxin+Furosemide`, `Tramadol+SSRI`), cek keamanan kehamilan, alergi obat (`Beta-Laktam`, `NSAID`, `Sulfa`, `Kontras`), dan auto-mapping `resolveIcd9` pada PDx.
- [x] **Perbaikan Permanen Doctobot VM (`scripts/wa-bot/server.js`):** Penambahan handler `CB:status` ACK (mengatasi bug `WhiskeySockets/Baileys #2858` *stream error 500* tiap 50 menit & antrean pesan membeku), auto-backfill saat `CONN_OPEN`, dan watchdog WebSocket 45 detik.

## Rilis v1.0.3 (2026-12-05)
- [x] **Perapihan Buku Log Pasien (`RekamMedis.tsx`):** Tata letak *search-first*, segmen status 1-tap (`Semua` | `Aktif` | `Keluar`) dan kepadatan (`Ringkas` | `Detail`), penghapusan avatar inisial & *badge soup* menjadi kartu flat 3 baris beraksen garis ruangan, penghapusan duplikasi tanggal serta kotak bersarang, lantai font `16px`, dan pengurutan otomatis pasien aktif/terbaru di atas.
- [x] **Perapihan Detail Pasien (`PatientProfile.tsx`):** Penyederhanaan hero biru atas (hapus avatar inisial, tombol edit duplikat, `No. RM:` kosong, dan 6 pill bertumpuk), tab profil murni teks tanpa ikon/angka dekoratif, header & toolbar `Terapi & Planning` 1 baris (`grid-cols-3`), serta penghapusan ikon judul seksi & perbaikan tata letak `TerapiRow`.

## Arsip
- Riwayat rilis lama (v0.1.94 s.d. v1.0.2): [docs/PROGRESS_ARCHIVE.md](docs/PROGRESS_ARCHIVE.md)
- **Aturan Auto-Archive:** Jika file ini melewati `~80 baris` / `~5 KB`, pindahkan rilis lama ke `docs/PROGRESS_ARCHIVE.md`.
