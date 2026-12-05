# PROGRESS.md — DOCTO.ID (`docto.id`)

**Versi Saat Ini:** `0.1.97`
**Firebase Project:** `docto-id` (Blaze Plan — Hosting, Firestore, Auth, Storage)

## Rilis v0.1.97 (2026-12-05)
- [x] **Perbaikan Pemuatan Foto Lampiran Inbox & Media Klinis:** Perbaikan `normalizeMediaUrl` agar tidak me-rewrite URL media ke path SPA `docto-id.web.app/media/` yang mengembalikan HTML, penambahan `getMediaCandidateUrls` + `handleMediaImgError` ([ClinicalMediaCard.tsx](file:///e:/CODING/docto.id/src/components/ClinicalMediaCard.tsx), [Brainstorm.tsx](file:///e:/CODING/docto.id/src/pages/Brainstorm.tsx), [ImageViewerModal.tsx](file:///e:/CODING/docto.id/src/components/ImageViewerModal.tsx), [PatientProfile.tsx](file:///e:/CODING/docto.id/src/pages/PatientProfile.tsx)), peningkatan timeout & sanitasi sync semua lampiran di [waInboxSync.ts](file:///e:/CODING/docto.id/src/utils/waInboxSync.ts), pemulihan URL ter-poison di `progressNotes`/`penunjang`/`inboxQueue` ([sync.ts](file:///e:/CODING/docto.id/src/sync.ts)), serta proxy dev `/media` & `/api` di [vite.config.ts](file:///e:/CODING/docto.id/vite.config.ts).
- [x] **Redesign Halaman Login (`Lock.tsx`) & Peningkatan Kualitas UI/UX:** Desain ulang [Lock.tsx](file:///e:/CODING/docto.id/src/components/Lock.tsx) dengan tata letak split, modal Syarat & Ketentuan yang lebih rapi, dan pembersihan UI lintas modal/komponen sesuai `design.md` serta penambahan trigger `deslop`/`design` pada [AGENTS.md](file:///e:/CODING/docto.id/AGENTS.md).

## Rilis v0.1.96 (2026-12-04)
- [x] **Perbaikan Antrean Doctobot & Backfill Otomatis (Baileys `7.0.0-rc14`):** Upgrade gateway WhatsApp di VM & [scripts/wa-bot/package.json](file:///e:/CODING/docto.id/scripts/wa-bot/package.json) ke `@whiskeysockets/baileys@7.0.0-rc14` (menghilangkan bug *event-buffer deadlock* `6.7.24` yang menahan `messages.upsert` di memori), plus deduplikasi ID persisten (`wa-processed-ids.json`), cache pesan, serta penarikan otomatis riwayat grup terlewat via `fetchMessageHistory` (termasuk pemicu `.` / `sync` di grup tanpa membuat item Inbox palsu) pada [server.js](file:///e:/CODING/docto.id/scripts/wa-bot/server.js).
- [x] **Sinkronisasi Tarik Antrean di APK & Web:** Penambahan `requestBotHistorySync` di [waInboxSync.ts](file:///e:/CODING/docto.id/src/utils/waInboxSync.ts), integrasi pemicu tarik antrean saat refresh Inbox di [Brainstorm.tsx](file:///e:/CODING/docto.id/src/pages/Brainstorm.tsx), dan tombol **Tarik Antrean** pada [WhatsAppIntegrationCard.tsx](file:///e:/CODING/docto.id/src/components/WhatsAppIntegrationCard.tsx).

## Rilis v0.1.95 (2026-12-04)
- [x] **Perbaikan Koneksi Doctobot & Sync Firestore:** Pembaruan dinamis versi WA Web (`fetchLatestWaWebVersion` / `fetchLatestBaileysVersion`) dan penyegaran otomatis saat `405 Connection Failure` pada [server.js](file:///e:/CODING/docto.id/scripts/wa-bot/server.js), serta pengiriman header auth Firebase pada REST client [waInboxSync.ts](file:///e:/CODING/docto.id/src/utils/waInboxSync.ts) dan [WhatsAppIntegrationCard.tsx](file:///e:/CODING/docto.id/src/components/WhatsAppIntegrationCard.tsx) menyesuaikan pengetatan `firestore.rules`.
- [x] **Panduan Sambung Ulang 1 HP & Ringkasan Kotak Masuk:** Akordeon langkah sambung ulang tanpa PC di Pengaturan serta empty-state ringkas + tombol *Sambungkan Doctoid* di [Brainstorm.tsx](file:///e:/CODING/docto.id/src/pages/Brainstorm.tsx).
- [x] **Perapihan Halaman Pengaturan:** Tata letak single-surface klinis di [Settings.tsx](file:///e:/CODING/docto.id/src/pages/Settings.tsx), [WhatsAppIntegrationCard.tsx](file:///e:/CODING/docto.id/src/components/WhatsAppIntegrationCard.tsx), [SecuritySection.tsx](file:///e:/CODING/docto.id/src/components/SecuritySection.tsx), dan [TemplateTab.tsx](file:///e:/CODING/docto.id/src/pages/TemplateTab.tsx) dengan target sentuh >= `44px`, tipografi >= `16px`, tanpa nested card atau ikon dekoratif, dan konfirmasi via `<Dialog>`.
- [x] **Proteksi Anti-IDM Berlapis:** Guard `<head>` di [index.html](file:///e:/CODING/docto.id/index.html), [antiIdm.ts](file:///e:/CODING/docto.id/src/utils/antiIdm.ts), CSS shield di [index.css](file:///e:/CODING/docto.id/src/index.css), serta header `Accept-Ranges: none` pada [firebase.json](file:///e:/CODING/docto.id/firebase.json) dan [vite.config.ts](file:///e:/CODING/docto.id/vite.config.ts).

## Ringkasan Audit & Pengerasan Enterprise (v0.1.94)
- [x] `firestore.rules` diperketat: koleksi `doctoid/{syncId}` wajib terautentikasi (`request.auth != null`) dengan `allow list, delete: if false`.
- [x] `storage.rules` diperketat: celah `|| true` dihapus; unggahan dibatasi hanya user login untuk `image/* <= 5MB`.
- [x] `ErrorBoundary` dipasang pada `src/main.tsx` untuk menangkap error runtime React tanpa layar putih.
- [x] File bloat APK (`public/doctoid.apk`, `android/.../assets/doctoid.apk`, `temp_apk/`) dibersihkan dan `package.json` `sync:android` diperbaiki.
- [x] Standarisasi `tokens.css` (floor `16px`), komponen `src/components/ui/Button.tsx` & `Dialog.tsx`, serta pembaruan `AGENTS.md`, `design.md`, `releaseprotocol.md`, `SCHEMA.md`.

## Catatan Terbuka / Action Items
- **Firebase Storage Belum Diaktifkan di Console (`docto-id`):** Deploy `storage:rules` dilewati otomatis; file [storage.rules](file:///e:/CODING/docto.id/storage.rules) tetap disimpan di repo dan siap dideploy begitu Storage diinisialisasi via Firebase Console. `scripts/release.js` menargetkan `--only hosting,firestore:rules`.
- Pastikan uji `localhost` pada mode gelap/terang, alur input pasien/SOAP, serta `CustomSelect` di Mobile & Desktop.
