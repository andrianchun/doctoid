# SCHEMA.md — DOCTO.ID (`docto.id`)

Kontrak data lokal Dexie dan Firestore untuk `docto.id`. Perbarui dokumen ini setiap kali mengubah tabel `src/db.ts` atau payload `src/sync.ts`.

## 1. Penyimpanan Lokal Offline-First (Dexie — [src/db.ts](file:///e:/CODING/docto.id/src/db.ts))
Entitas utama: `Hospital`, `Ward`, `RawatEpisode`, `Patient`.
Sepuluh tabel tersinkronisasi ([src/sync.ts](file:///e:/CODING/docto.id/src/sync.ts)):
- `patients`
- `progressNotes`
- `doctorPreferences`
- `hospitals`
- `wards`
- `templates`
- `regexRules`
- `therapyHistory`
- `penunjang` (mendukung `sumber`: `'doctoid' | 'expertise'`, `bacaan_doctoid`, `expertise_text` untuk arsip pembanding bacaan Doctoid vs Expertise resmi)
- `poliLogs`

Dua tabel lokal tambahan khusus perangkat (tidak disinkronkan ke `users/{uid}`):
- `brainstormDraft`: draf aktif form Catat Pasien (id tunggal `1`).
- `inboxQueue`: antrean draft konsulan dari WhatsApp Bot / Share Sheet (`status`: `'pending' | 'imported' | 'dismissed'`).

## 2. Koleksi Firestore (`docto-id` — [firestore.rules](file:///e:/CODING/docto.id/firestore.rules))
- `users/{userId}`: Profil, metadata akun dokter terautentikasi, serta payload sinkronisasi lintas perangkat (`tables`, `deletedIds`, `devices`, `updatedAt`, `lastModifiedBy`) yang dikunci ketat ke `request.auth.uid == userId`.
- `doctoid/{syncId}`: Dokumen operasional terautentikasi & sinkronisasi perangkat (mis. `inbox_{uid}`, `bot_command`, `fcm_tokens`, status revoke/E2E dengan penjagaan `ownerUid` bila terpasang; `list` dan `delete` diblokir oleh rules).
