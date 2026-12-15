# PROGRESS.md — DOCTO.ID (`docto.id`)

**Versi Saat Ini:** `1.0.5`
**Firebase Project:** `docto-id` (Blaze Plan — Hosting, Firestore, Auth, Storage)

## Active Context
- **Status:** v1.0.5 dirilis (Keamanan, Dual-Theme Terang/Gelap, Tata Letak Desktop, Modal & Pipeline Klinis).

## Checklist Aktif
- [ ] Uji langsung tampilan `https://docto-id.web.app` (Mode Terang & Gelap, HP 375px & Desktop) dan siapkan `WA_BOT_API_KEY` di VM jika mengaktifkan proteksi bearer pada gateway WA.

## Known Issues & Pitfalls
- **Firebase Storage Belum Diaktifkan di Console (`docto-id`):** Deploy `storage:rules` dilewati otomatis; file [storage.rules](storage.rules) siap dideploy begitu Storage diinisialisasi via Firebase Console. `scripts/release.js` menargetkan `--only hosting,firestore:rules`.

## Next Step Exact
- Pantau `UpdaterAlert` dan alur harian di web/APK v1.0.5; lanjutkan pengembangan fitur berikutnya dari kondisi bersih.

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
