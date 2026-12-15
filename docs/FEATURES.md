# Katalog Fitur & Pipeline — Docto.id (`docto.id`)

- **Stack & Backend:** React 19 + TypeScript + Vite + Dexie IndexedDB + Capacitor + Firebase `docto-id`.
- **Catatan Hemat Token:** Dibaca *on-demand* hanya saat menjalankan `"fitur"` atau menyentuh pipeline terkait. Jaga tetap ringkas 1 baris per fitur.

## Modul Manajemen Pasien & Layanan Klinis
| Fitur | Pipeline (UI → Logic → Data/Sync) | File Kunci | Titik Rawan |
|---|---|---|---|
| Dasbor & Tren Klinis | `Dasbor` → Agregasi kunjungan, bangsal & tren pasien → `ClinicalTrendingView` | `src/pages/Dasbor.tsx`, `src/components/ClinicalTrendingView.tsx` | Filter tanggal bangsal/poli atau agregasi kosong |
| Rawat Jalan & Entry Poli | `RawatJalan` + `PoliEntryModal` → Catat kunjungan poli → Tabel Dexie `poliLogs` & `patients` | `src/pages/RawatJalan.tsx`, `src/components/PoliEntryModal.tsx` | Duplikat entry poli saat double-submit offline |
| Rawat Inap, Visite & Batch Terapi | `RawatInap` + `VisiteModal` + `BatchTerapiModal` → Preset visite & pemfis → `progressNotes` & `therapyHistory` | `src/pages/RawatInap.tsx`, `src/components/VisiteModal.tsx`, `src/components/BatchTerapiModal.tsx`, `src/utils/visitePemfis.ts`, `src/utils/visitePresets.ts` | Batch terapi menimpa status obat pasien lain |
| Riwayat Pasien & Profil Pasien | `RekamMedis` + `PatientProfile` → Normalisasi record aktif & sanitasi nama → Dexie `patients` | `src/pages/RekamMedis.tsx`, `src/pages/PatientProfile.tsx`, `src/utils/activeRecordNormalizer.ts`, `src/utils/patientName.ts`, `src/utils/sanitizeRecords.ts` | ID pasien ganda atau field `undefined` saat merge |

## Modul Visualisasi Klinis & Pemeriksaan
| Fitur | Pipeline (UI → Logic → Data/Sync) | File Kunci | Titik Rawan |
|---|---|---|---|
| Peta Anatomi & Visualizer Pemfis | Input/klik region → `pemfisParser` & `anatomyRegions` → Render `ClinicalAnatomyMap` & `PemfisVisualizer` | `src/components/ClinicalAnatomyMap.tsx`, `src/components/PemfisVisualizer.tsx`, `src/utils/pemfisParser.ts`, `src/utils/anatomyRegions.ts` | Mapping temuan pemfis gagal parsing singkatan dokter |
| Penunjang & Media Klinis Anti-IDM | Upload foto/hasil lab → `mediaCompress` + `penunjangNormalizer` → `FormattedPenunjang` & `ClinicalMediaCard` + `antiIdm` | `src/components/FormattedPenunjang.tsx`, `src/utils/penunjangNormalizer.ts`, `src/components/ClinicalMediaCard.tsx`, `src/components/ImageViewerModal.tsx`, `src/components/AttachmentMenu.tsx`, `src/utils/mediaCompress.ts`, `src/utils/antiIdm.ts` | Konflik bacaan Doctoid vs Expertise atau blob leak |

## Modul AI Klinis, Parser & Template
| Fitur | Pipeline (UI → Logic → Data/Sync) | File Kunci | Titik Rawan |
|---|---|---|---|
| Brainstorm, SOAP AI & Vision | `Brainstorm` → `ai` + `prompts` + `clinicalGuardrails` + `clinicalVision` → Ekstraksi SOAP terstruktur | `src/pages/Brainstorm.tsx`, `src/ai.ts`, `src/prompts.ts`, `src/parser.ts`, `src/utils/clinicalExtractor.ts`, `src/utils/clinicalGuardrails.ts`, `src/utils/clinicalVision.ts`, `src/utils/clinicalDictionary.ts` | Halusinasi dosis obat atau teks non-klinis lolos |
| Template, Predictive & Style Learning | `TemplateTab` + `PredictiveInput` → Belajar gaya tulis dokter → `templates` & `doctorPreferences` | `src/pages/TemplateTab.tsx`, `src/components/PredictiveInput.tsx`, `src/styleLearning.ts` | Saran autocomplete tidak sinkron dengan `regexRules` |

## Modul WhatsApp Bot & Inbox Klinis
| Fitur | Pipeline (UI → Logic → Data/Sync) | File Kunci | Titik Rawan |
|---|---|---|---|
| WA Bot & Sync Inbox Anti-Zombie | Pesan masuk `bot.js`/`server.js` → `waInboxSync` filter intent lama → Draft klinis di UI | `src/components/WhatsAppIntegrationCard.tsx`, `src/utils/waInboxSync.ts`, `scripts/wa-bot/bot.js`, `scripts/wa-bot/server.js` | Zombie intent memicu ulang aksi lama saat offline-replay |
| Ekstensi SIMRS Ananda | Tangkap data klinis dari tab SIMRS → `content.js` & `page-hook.js` → Kirim ke alur Doctoid | `extensions/simrs-ananda/manifest.json`, `extensions/simrs-ananda/content.js`, `extensions/simrs-ananda/page-hook.js`, `extensions/simrs-ananda/popup.js` | Perubahan struktur DOM SIMRS memutus selector |

## Modul Enkripsi E2E, Offline Dexie & Keamanan
| Fitur | Pipeline (UI → Logic → Data/Sync) | File Kunci | Titik Rawan |
|---|---|---|---|
| Dexie Offline & Sync E2E Terenkripsi | Perubahan 10 tabel `db.ts` → Enkripsi `crypto.ts` → `doctoid/{syncId}` (`sync.ts`) | `src/db.ts`, `src/store.ts`, `src/sync.ts`, `src/crypto.ts`, `src/utils/dataCache.ts`, `src/utils/privacySanitizer.ts` | Konflik merge antar perangkat atau kunci dekripsi salah |
| Auth, Lock Screen, WebAuthn & Masking | `auth` + `webauthn` → Kunci layar `Lock` & samarkan identitas `Masked` → `SecuritySection` | `src/auth.ts`, `src/webauthn.ts`, `src/components/Lock.tsx`, `src/components/Masked.tsx`, `src/components/SecuritySection.tsx` | Bypass lock saat reload atau data sensitif tampil sebelum lock |
| Profil Dokter, Settings, Notif & OTA | `DoctorProfile` + `Settings` + `nativeNotify` + `ErrorBoundary` → `microUpdate` & `UpdaterAlert` | `src/pages/DoctorProfile.tsx`, `src/pages/Settings.tsx`, `src/utils/nativeNotify.ts`, `src/microUpdate.ts`, `src/components/UpdaterAlert.tsx`, `src/components/PwaInstallPrompt.tsx`, `src/components/ErrorBoundary.tsx`, `scripts/build-ota.js`, `scripts/release.js` | `useBodyScrollLock` tertinggal saat modal error tertutup |
