# PRD — Universal Link Downloader (Web App PWA + FastAPI + Google Colab)

**Status:** Draft v1.0 (MVP)\
**Target Workflow:** Coding & build di `agy` · Runtime backend sementara di Google Colab (tunnel HTTPS)\
**Pendekatan:** Spec-first, mobile-first PWA, tanpa database server pada tahap MVP

## 1. Ringkasan Produk

Universal Link Downloader adalah aplikasi web progresif (PWA) untuk menganalisis dan mengunduh media atau file publik dari satu tautan (video, audio, gambar/carousel, hingga direct file link) tanpa watermark dan tanpa berpindah-pindah situs downloader. Backend berbasis Python **FastAPI** bertindak sebagai *smart router* yang meneruskan tautan ke engine yang tepat (`yt-dlp`, `gallery-dl`, `FFmpeg`, atau HTTP streaming), sehingga mudah dikembangkan di `agy`, diuji cepat di **Google Colab**, dan nantinya tinggal dipindahkan ke VPS/Docker saat siap online 24/7.

## 2. Tujuan & Non-Tujuan MVP

**Tujuan MVP:**

* Mendukung tautan publik dari ribuan situs video/audio (TikTok, YouTube, Instagram, X, Facebook, Reddit, dll.), galeri gambar, serta *direct link* file publik (`.mp4`, `.mp3`, `.pdf`, `.zip`, `.apk`).
* Memberikan *preview* metadata (judul, thumbnail, durasi, format/resolusi) sebelum file diunduh.
* Berjalan mulus di HP Android dan desktop sebagai PWA (termasuk dukungan *Share Target* di Android).
* Tetap ringan dipakai dari Google Colab berkat pengaturan `Backend Base URL` dinamis di sisi klien.

**Di Luar Cakupan MVP (Tahap Berikutnya):**

* Konten ber-DRM (Netflix, Spotify, Disney+, Prime Video).
* Konten privat yang membutuhkan login/cookies pengguna (opsi unggah `cookies.txt` masuk fase v1.1).
* Unduhan *batch* playlist penuh & ekstrak subtitle `.srt`/`.vtt` (fase v1.1).
* Sistem akun pengguna, pembayaran, atau database riwayat di server.

## 3. Arsitektur & Tech Stack

| Lapisan | Teknologi | Alasan Pemilihan |
| --- | --- | --- |
| Frontend (PWA) | React + Vite + Tailwind CSS + `vite-plugin-pwa` | Ringan, mobile-first, mendukung *install* & `share_target` Android |
| Hosting Frontend | Vercel / Cloudflare Pages / GitHub Pages | Gratis, HTTPS otomatis, deploy cepat dari repo GitHub |
| Backend API | Python + FastAPI + Uvicorn | Satu ekosistem dengan `yt-dlp` dan `gallery-dl`, async & cepat |
| Engine Video/Audio | `yt-dlp` + `FFmpeg` | Mendukung 1.000+ situs, penggabungan stream HD, konversi MP3/M4A |
| Engine Gambar/Galeri | `gallery-dl` | Andal untuk carousel Instagram, thread gambar X, Pinterest |
| Engine File Langsung | `httpx` (streaming) | Hemat RAM tanpa menampung file besar seluruhnya di memori |
| Runtime Backend (MVP) | Google Colab + `cloudflared` (Cloudflare Tunnel) | Gratis untuk development/testing tanpa sewa VPS |

## 4. Fitur MVP & Kriteria Penerimaan

| ID | Fitur | Prioritas | Kriteria Penerimaan |
| --- | --- | --- | --- |
| F-01 | Paste & Auto-Detect Link | P0 | Input URL menerima teks tempel satu ketuk, memvalidasi format `http/https`, dan otomatis mengklasifikasikan mode (`video`, `audio`, `gallery`, `direct`). |
| F-02 | Inspect / Preview Metadata | P0 | Menampilkan thumbnail, judul, nama platform, durasi (jika ada), dan daftar pilihan format/kualitas sebelum unduhan dimulai. |
| F-03 | Unduh Video & Audio | P0 | Mendukung resolusi tersedia (360p, 720p, 1080p, Best) dan mode Audio Only (MP3/M4A); TikTok default tanpa watermark. |
| F-04 | Unduh Gambar / Direct File | P1 | Tautan galeri multi-foto dikembalikan sebagai file satuan atau arsip `.zip`; direct link publik diteruskan sebagai file unduhan dengan nama asli. |
| F-05 | Progress Real-Time | P0 | Menampilkan tahapan jelas (`inspecting`, `downloading`, `processing`, `ready`, `error`) serta persentase/kecepatan unduh. |
| F-06 | Riwayat Lokal | P1 | Menyimpan riwayat unduhan di `localStorage` atau `IndexedDB` (judul, platform, URL asal, waktu, format) beserta tombol salin ulang dan hapus. |
| F-07 | Dynamic Backend URL & Health Check | P0 | Pengguna bisa mengganti URL tunnel Colab lewat menu Pengaturan tanpa *re-deploy* frontend, dengan badge indikator `Online` / `Offline`. |
| F-08 | PWA & Share Target | P1 | Aplikasi dapat dipasang ke layar utama Android; berbagi tautan dari TikTok/YouTube/IG otomatis mengisi kolom input di aplikasi. |

## 5. Struktur Halaman & UI (Mobile-First)

1. **Header Ringkas:** Logo/nama aplikasi, badge status koneksi backend (`Online` / `Offline` + versi `yt-dlp`), dan ikon **Pengaturan**.
2. **Area Input Utama:** Kolom URL besar dengan tombol **Paste**, **Paste & Unduh**, tab mode cepat (`Otomatis`, `Audio`, `Mute`, `Gambar/File`), dukungan parameter `#hash` URL, dan tombol **Cek Link**.
3. **Kartu Preview & Pemilih Format:** Thumbnail dengan rasio asli, judul, durasi, badge platform, pilihan resolusi/format (termasuk grid **Picker** untuk carousel/slideshow + audio latar & **Unduh Semua .zip**), dan tombol utama **Unduh Sekarang** (dengan fallback proxy server bila redirect CDN diblokir).
4. **Panel Antrean / Riwayat:** Progress bar tugas aktif dan daftar unduhan sebelumnya dari penyimpanan lokal.
5. **Modal Pengaturan:** Kolom `Backend Base URL` (disimpan di `localStorage`), opsional `API Key`, preset ala Cobalt (`Mode`, `Kualitas`, `Audio Format`, `Audio Bitrate`, `Filename Style`, `Force Proxy`), dan tombol bersihkan riwayat.

## 6. Kontrak API Backend (FastAPI)

| Method & Endpoint | Fungsi | Input Utama | Output Utama |
| --- | --- | --- | --- |
| `GET /api/health` | Cek status backend & versi engine | — | `{ status, ytdlp_version, ffmpeg_available }` |
| `POST /api/inspect` | Analisis URL & ambil daftar format / picker | `{ url, mode }` | `{ platform, title, thumbnail, duration, type, formats[], picker_items[], picker_audio_url? }` |
| `POST /api/download` | Redirect langsung atau buat tugas unduhan di background | `{ url, mode, format_id, audio_format, audio_bitrate, filename_style, force_proxy }` | `{ delivery, job_id?, status, direct_url?, filename? }` |
| `GET /api/status/{job_id}` | Polling progres tugas | Path `job_id` | `{ status, progress, speed, filename, error }` |
| `GET /api/file/{job_id}` | Ambil file hasil unduhan | Path `job_id` | Streaming file (`Content-Disposition: attachment`) |

## 7. Smart Routing & Siklus Hidup File

1. Validasi URL: hanya izinkan skema `http`/`https` dan tolak host/IP lokal atau privat (`localhost`, `127.0.0.1`, `10.x.x.x`, `169.254.x.x`, `192.168.x.x`) untuk mencegah celah *SSRF*.
2. Urutan deteksi engine:
   * Jika `HEAD` / ekstensi mengarah ke file statis publik → route **direct streaming**.
   * Jika platform/pattern adalah pos gambar/carousel (mis. Instagram `/p/` gambar, Pinterest, thread foto X) → route **`gallery-dl`**.
   * Selain itu → route **`yt-dlp` + `FFmpeg`**.
3. Setiap tugas disimpan terisolasi di `/tmp/downloads/{job_id}/`.
4. Background cleanup menghapus folder tugas otomatis setelah file selesai diunduh atau melewati TTL **10 menit** agar penyimpanan sementara Colab tidak penuh.

## 8. Batasan Google Colab & Keamanan Dasar

* **URL tunnel tidak permanen:** Setiap restart Colab menghasilkan URL `cloudflared` baru; karena itu kolom `Backend Base URL` di frontend PWA wajib tersedia.
* **Idle timeout:** Sesi Colab gratis terputus saat idle atau melewati batas durasi — ideal untuk development dan pemakaian pribadi, bukan layanan publik 24/7.
* **Rate-limit IP datacenter:** YouTube terkadang membatasi IP cloud/Colab dengan pemeriksaan bot; platform lain (TikTok, X, Instagram publik, direct file) umumnya lebih stabil.
* **Keamanan minimal:** Aktifkan CORS hanya untuk origin frontend PWA yang diizinkan (plus `localhost` saat dev), terapkan batas ukuran file maksimum, timeout proses subprocess, dan opsional header `X-API-Key` sederhana agar URL tunnel tidak dipakai sembarangan oleh pihak luar.

## 9. Struktur Folder Proyek

```text
universal-downloader/
├── PRD.md                        # Dokumen spesifikasi ini
├── AGENTS.md                     # Aturan & panduan kerja untuk agent di agy
├── PROGRESS.md                   # Log progres pengembangan & checklist milestone
├── .gitignore
├── backend/                      # FastAPI backend (bisa jalan di Colab / lokal / VPS)
│   ├── requirements.txt          # fastapi, uvicorn, yt-dlp, gallery-dl, httpx, pydantic
│   ├── app/
│   │   ├── main.py               # Entry point FastAPI, konfigurasi CORS & startup cleanup
│   │   ├── config.py             # Env vars (TEMP_DIR, MAX_FILE_MB, JOB_TTL_SEC, API_KEY)
│   │   ├── schemas.py            # Model Pydantic untuk request/response API
│   │   ├── routers/
│   │   │   ├── health.py         # GET /api/health
│   │   │   └── downloader.py     # /inspect, /download, /status/{job_id}, /file/{job_id}
│   │   ├── services/
│   │   │   ├── url_router.py     # Validasi anti-SSRF & deteksi engine otomatis
│   │   │   ├── ytdlp_service.py  # Wrapper yt-dlp + FFmpeg merge/convert
│   │   │   ├── gallery_service.py# Wrapper gallery-dl + zip bundler jika multi-file
│   │   │   ├── direct_service.py # Streaming HTTP untuk direct link file publik
│   │   │   └── job_manager.py    # State job in-memory + background auto-cleanup
│   │   └── utils/
│   │       └── sanitize.py       # Sanitasi nama file & helper format ukuran/durasi
│   └── Dockerfile                # Opsional: siap pindah ke VPS/container kapan saja
├── frontend/                     # PWA (React + Vite + Tailwind CSS)
│   ├── package.json
│   ├── vite.config.ts            # Konfigurasi Vite & vite-plugin-pwa (manifest, share_target)
│   ├── index.html
│   ├── public/
│   │   ├── icon-192.png
│   │   └── icon-512.png
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css
│       ├── types/
│       │   └── api.ts            # Tipe TypeScript kontrak API backend
│       ├── services/
│       │   ├── apiClient.ts      # Wrapper fetch dengan base URL dinamis & health check
│       │   └── historyStore.ts   # Penyimpanan riwayat & setting lokal (localStorage)
│       ├── components/
│       │   ├── Header.tsx        # Judul, badge status backend, tombol Pengaturan
│       │   ├── UrlInputCard.tsx  # Input URL, tombol Paste, tab mode, tombol Cek Link
│       │   ├── PreviewCard.tsx   # Thumbnail, judul, pemilih kualitas, tombol Unduh
│       │   ├── JobProgress.tsx   # Indikator tahap & progress bar unduhan aktif
│       │   ├── HistoryList.tsx   # Riwayat unduhan lokal
│       │   └── SettingsModal.tsx # Pengaturan Backend URL & kualitas default
│       └── hooks/
│           ├── useDownloadJob.ts # Hook polling /api/status & trigger unduh file
│           └── useShareTarget.ts # Membaca parameter URL masuk dari Android Share Sheet
└── colab/                        # Runner Google Colab untuk backend sementara
    ├── run_backend_colab.ipynb   # Notebook install deps, jalankan Uvicorn & Cloudflare Tunnel
    └── README.md                 # Panduan singkat menyalakan server & menyalin URL tunnel
```

## 10. Urutan Eksekusi MVP (Checklist)

1. **Setup Backend Inti:** Bangun `health.py`, `url_router.py`, `ytdlp_service.py`, dan `job_manager.py`, lalu uji di lokal atau Colab dengan link TikTok dan YouTube.
2. **Runner Google Colab:** Siapkan `colab/run_backend_colab.ipynb` yang otomatis memasang dependensi, memastikan `ffmpeg` siap, menyalakan `uvicorn`, dan mencetak URL `https://*.trycloudflare.com`.
3. **Setup Frontend PWA:** Bangun antarmuka satu layar (`UrlInputCard`, `PreviewCard`, `JobProgress`, `SettingsModal`) dan hubungkan ke URL tunnel Colab.
4. **Lengkapi Engine Tambahan:** Tambahkan `direct_service.py` (link file langsung) dan `gallery_service.py` (gambar/carousel).
5. **Aktivasi PWA & Pengujian Mobile:** Uji *install* PWA dan fitur *Share Target* di Android Chrome, serta pastikan file sementara benar-benar terhapus setelah unduhan selesai.

## 11. Modular App Shell & Katalog 30 Tools (SHOLIX)

Frontend SHOLIX ("All your tools. One place.") dikembangkan menjadi Modular Multi-Tool Web App (PWA) bergaya SHOLIX Bento tanpa mengubah backend maupun alur core Downloader pada halaman default (`/`):

* **Navigasi Responsif (`AppSidebar` + `MobileBottomNav`), PWA Install & Favorit (`toolPrefsStore.ts`):**
  * Desktop (`>= 1024px`): Sidebar kiri collapsible dengan menu `Downloader`, `Semua Tools`, filter kategori (`Maker`, `PDF & File`, `Dev & Teks`, `Utilitas`, `Islami`), pintasan **Favorit** tersemat, pencarian cepat (`Ctrl+K`), dan tombol **Instal App** non-intrusif (`usePwaInstall.ts`).
  * Mobile (`< 1024px`): Bottom Navigation Bar (`Downloader`, `Tools`, `Pengaturan`) dengan jarak aman safe-area bawah, tombol **Instal** opsional di header, dan filter kategori horizontal di katalog Tools.
  * Kartu **Favorit** & **Terakhir Dipakai** (maksimal 4 terakhir) di atas katalog Tools, serta tombol **Pin/Favorit** (`aria-pressed`) di tiap kartu, disimpan di `localStorage`.
  * SPA Hash Routing: `#tools`, `#tools/<kategori>`, dan `#tool/<id>`, sementara hash `#https://...` tetap diprioritaskan `useShareTarget.ts` untuk membuka Downloader dan mengisi tautan otomatis.
* **Lazy Registry (`frontend/src/tools/registry.ts`):** Setiap tool didaftarkan dengan metadata dan dimuat via `React.lazy(...)` agar bundle awal halaman Downloader tetap ringan (`pdf-lib`, `pdfjs-dist`, dan `@imgly/background-removal` hanya dimuat saat dibutuhkan).
* **Katalog 38 Tool Client-Side:**
  * **Maker (7):** `QR Code Generator`, `Brat Text Generator`, `Photo Enhancer (Canvas HD)`, `Code Snippet Card`, `Watermark & Crop Rasio Foto` (rasio `1:1`/`4:5`/`9:16`/`16:9` + watermark teks), `Hapus Background Foto & Logo` (`@imgly/background-removal` lazy AI + mode instan Flood Fill & feathering), `Penghilang Objek (Magic Eraser)` (Web Worker Fast Marching + texture blending).
  * **PDF & File (9):** `Image Compressor & Converter`, `Images to PDF & Gabung PDF`, `PDF Split & Putar Halaman` (`pdf-lib`), `PDF ke Gambar` (`pdfjs-dist`), `Image Resizer Presisi` (pixel/persen, kunci rasio, preset IG/YouTube/Pas Foto), `Tanda Tangan Digital & Tempel PDF` (kanvas + hapus kertas putih + stempel `pdf-lib`), `Kompres PDF Lokal` (`pdfjs-dist` + `pdf-lib`), `Invoice & Kwitansi Kilat PDF` (`pdf-lib`), `Video Lokal ke Audio` (`AudioContext` + encoder `.wav` + potong durasi).
  * **Dev & Teks (8):** `JSON Formatter & Validator`, `Markdown Editor & Preview` (renderer AST React aman anti-XSS + ekspor `.md`), `Base64 & URL Encoder/Decoder`, `Word Counter & Case Converter`, `Password & SHA-256 Generator`, `Color Picker & WCAG Checker`, `Terbilang & Konverter Angka` (terbilang Rupiah hingga triliunan + biner/oktal/hex/Romawi), `Pembaca Teks Suara & Timer Baca` (`speechSynthesis` + estimasi durasi baca).
  * **Utilitas (10):** `Kalkulator Diskon & Cicilan`, `Kalkulator BMI & Target Tabungan`, `Konverter Satuan & Kecepatan Data` (Data Digital, Mbps ke MB/s, Panjang, Berat, Suhu), `QR Code Scanner` (`BarcodeDetector` + `jsqr`, upload & kamera), `Split Bill / Patungan` (bagi rata / per item, pajak/service/ongkir/diskon + ekspor WhatsApp), `Generator Link WhatsApp & QR` (`wa.me` + `qrcode`), `Pomodoro Focus & Stopwatch` (alarm Web Audio + pencatat lap), `Kalkulator Umur & Selisih Tanggal` (umur, hari kerja, H+N), `Email Sementara (Temp Mail)` (client-side `api.mail.tm` / fallback `api.mail.gw`, auto-refresh 10 detik, ekstraktor OTP, `iframe sandbox=""`), `Perekam & Transkrip Rapat` (`MediaRecorder` + `SpeechRecognition` auto-restart, pembicara 1-4, ekspor `.md`/`.txt`/audio).
  * **Islami (4):** `Kalkulator Zakat`, `Kalender & Konverter Hijriah` (`Intl` `islamic-umalqura`), `Tasbih Digital`, `Jadwal Sholat` (API Aladhan Kemenag RI `method=20` per kota Indonesia + countdown live + cache harian offline).

## 12. Sistem Desain 2027 (60-30-10 Warm Japandi + Bento + Subtle Liquid Glass)

* **Proporsi Warna 60-30-10 (WCAG >= 4.5:1 di Light & Dark Mode):**
  * **60% Dominant (Canvas):** Warm Paper `#F6F4EF` (Light) / Deep Charcoal `#0B0B0D` (Dark).
  * **30% Secondary (Surfaces & Ink):** Elevated `#FFFFFF` / Recessed `#EFECE5` (Light) / Elevated `#141418` / Recessed `#1B1B21` (Dark) dengan border hairline lembut (`rgba(255,255,255,0.1)` di Dark Mode) dan teks kontras tinggi.
  * **10% Accent (Eksklusif CTA & Status Aktif):** Terracotta `#C2410C` + `#FFFFFF` ink (Light) / `#FB923C` + `#0B0B0D` ink (Dark, rasio `8.42:1`) hanya pada 1 CTA utama per layar, indikator tab/nav aktif `layoutId`, status Pin Favorit, progress bar aktif, dan focus ring.
* **Tokens & Permukaan Modern (`index.css`):** Spacing & radius tokens, tipografi fluid `clamp()`, `.liquid-glass` khusus floating chrome (Header saat di-scroll, Floating Bottom Nav pill, Floating Status Pill, Command Palette, Contextual FAB), CSS Container Queries (`.cq-card`), dan `.scroll-snap-row` untuk tab horizontal serta carousel Picker mobile.
* **Ergonomi Mobile & Keyboard Desktop:** Floating Pill `MobileBottomNav`, `SettingsModal` berpola **Bottom Sheet** dengan drag-handle **Swipe-to-Dismiss** (`useDragControls`) di mobile, **Pull-to-Refresh** di Downloader, **Contextual Scroll-to-Top FAB**, **Stage the Focus** (`scale: 0.988`) saat modal/palette terbuka, **Command Palette (`Ctrl+K`)**, **Sticky Header Shrink**, **Filter Reflow (`layout`)** di katalog, `<SquashToggle />`, dan `<FileDropzone />` animatif di semua tool unggahan.

