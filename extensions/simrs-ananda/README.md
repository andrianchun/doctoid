# DoctoBridge — Inspector SIMRS RS Ananda (`simrs.rsuananda.com`)

Chrome Extension (Manifest V3) tahap inspeksi struktur untuk memetakan halaman **Pasien Ruangan (Rawat Inap)** dan **Pasien Poli (Rawat Jalan)** dari `https://simrs.rsuananda.com/` ke **Docto.id** — lengkap dengan **auto-sensor data sensitif pasien (PII)** sebelum disimpan atau diekspor.

---

## 1. Cara Pasang di Google Chrome

1. Buka Chrome dan masuk ke `chrome://extensions/`.
2. Aktifkan **Developer mode** (pojok kanan atas).
3. Klik **Load unpacked** (Muat yang belum dibuka paketnya).
4. Pilih folder:
   `e:\CODING\docto.id\extensions\simrs-ananda`
5. Pin extension **DoctoBridge — SIMRS RS Ananda** di toolbar Chrome agar mudah diakses.

> **Penting:** Jika tab `simrs.rsuananda.com` sudah terbuka sebelum memasang extension, **muat ulang (Refresh)** tab tersebut sekali agar inspector aktif.

---

## 2. Cara Capture Struktur Ruangan & Poli

1. Login ke **`https://simrs.rsuananda.com/`** seperti biasa.
2. Buka halaman daftar **Pasien Ruangan (Rawat Inap)** — tunggu tabel/daftar pasien selesai termuat.
3. Klik ikon **DoctoBridge** di toolbar Chrome, pastikan status hijau **"Terhubung ke SIMRS RS Ananda"**, lalu klik:
   - **Capture Pasien Ruangan (Ranap)**
4. Pindah ke halaman **Pasien Poli (Rawat Jalan)** — tunggu daftar pasien termuat (jika ada filter Reguler/Eksekutif atau Bangsal, boleh dibuka dulu agar terdeteksi di API/dropdown).
5. Klik ikon **DoctoBridge** lagi, lalu klik:
   - **Capture Pasien Poli (Ralan)**
6. *(Opsional)* Klik **Lihat JSON** pada item tersimpan untuk memverifikasi langsung bahwa nama pasien & nomor identitas sudah tersensor.
7. Klik **Download JSON Struktur** (atau **Copy JSON**) lalu kirim file/isinya ke chat untuk tahap berikutnya (pemetaan sinkronisasi real-time & kalkulator tarif/gaji ke Docto.id).

---

## 3. Jaminan Privasi & Auto-Sensor PII

Extension **tidak** menyimpan atau mengirim password, tidak mengirim data keluar dari komputer kamu, dan otomatis menyamarkan PII sebelum masuk ke JSON hasil capture:

- **Disamarkan otomatis:**
  - Nama pasien / keluarga (`Tn. PASIEN_1`, `Ny. PASIEN_2`)
  - No. Rekam Medis (`00-XX-XX` / `12XXXX`)
  - No. Rawat / Registrasi (`2026/12/08/XXXXXX`)
  - NIK, No. BPJS, No. SEP, No. HP/WA, Alamat, Email, Tanggal/Tempat Lahir (`[MASKED_...]`)
  - Nama dokter pada field dokter diganti `DOKTER_1` (peran & spesialisasi tetap terbaca)
- **Tetap dipertahankan (untuk pemetaan gaji & alur Docto.id):**
  - Kategori **Jaminan / Penjamin** (`BPJS`, `Umum`, `Asuransi`, dll.)
  - **Kelas Ruangan / Bangsal / Kamar / Unit / Poli** (`VIP`, `ICU`, `Kelas 1–3`, `Reguler`, `Eksekutif`, dll.)
  - **Peran DPJP / Status Rawat** (`Leader`, `Raber`, `Konsul`, `Aktif`, `Pulang`, dll.)
  - Struktur nama kolom tabel, opsi dropdown filter, skema key JSON API, dan endpoint URL path (tanpa data pasien asli).
