# SHOLIX (All your tools. One place.)

Web App Progresif (**PWA**) bergaya **60-30-10 Bento** yang menggabungkan pengunduh media/file publik berbasis *smart routing* backend dengan **38 utilitas client-side** yang berjalan 100% di browser tanpa membebani server.

* **Demo Live:** [https://tarik-link.vercel.app/](https://tarik-link.vercel.app/)

---

## Arsitektur Produksi

* **Frontend PWA ([`frontend/`](frontend/)):** React 19 + TypeScript + Tailwind CSS v4 + Framer Motion + `vite-plugin-pwa`, di-host di **Vercel** dengan dukungan install PWA (`beforeinstallprompt`), tema Terang & Gelap, dan `share_target` Android.
* **Backend API ([`backend/`](backend/)):** FastAPI + Uvicorn + `yt-dlp` + `gallery-dl` + `FFmpeg` + `httpx` dalam container [`backend/Dockerfile`](backend/Dockerfile), siap jalan di **Railway**, **Hugging Face Spaces**, VPS, maupun runner sementara **Google Colab** ([`colab/`](colab/)).

---

## Fitur Utama

### 1. Universal Link Downloader (Ala Cobalt)

* **Smart Routing:** Deteksi otomatis engine `yt-dlp`, `gallery-dl` (carousel/slideshow + Picker grid & `.zip`), atau streaming langsung `httpx`.
* **Kecepatan & Kebersihan File:** Jalur `redirect`-first untuk CDN publik bebas cookie/referer, fallback streaming proxy server (`Content-Disposition: attachment`) untuk CDN ketat (TikTok, YouTube, Instagram, Facebook, Bilibili), mode **Audio** (`best`, `mp3`, `m4a`, `opus`, `wav`) dan **Mute**, serta 4 gaya nama file (`pretty`, `classic`, `basic`, `nerdy`).
* **Keamanan Bawaan:** Validasi URL anti-SSRF, sanitasi nama file, CORS terkontrol (`ALLOWED_ORIGINS`), rate limiter per IP, opsional `X-API-Key` + `YTDLP_COOKIES_FILE`, serta auto-cleanup folder `/tmp/downloads/{job_id}/`.
* **Integrasi Cepat:** `Paste & Unduh`, dukungan `#https://...` URL, `share_target` Android, serta riwayat lokal `localStorage`.

### 2. Katalog 38 Tools Client-Side (Lazy-Loaded)

Seluruh alat dipisah per *chunk* `React.lazy(...)` dengan fitur **Pin/Favorit**, **Terakhir Dipakai**, Accent Theme Picker, dan pencarian cepat `Ctrl+K`.

| Kategori | Daftar Tool (100% di Browser) |
| :--- | :--- |
| **Maker (7)** | `QR Code Generator` (teks/URL/Wi-Fi, PNG/SVG), `Brat Text Generator`, `Photo Enhancer (Canvas HD)`, `Code Snippet Card`, `Watermark & Crop Rasio Foto`, `Hapus Background Foto & Logo` (AI & Mode Logo instan), `Penghilang Objek (Magic Eraser)` (Web Worker) |
| **PDF & File (9)** | `Image Compressor & Converter` (WebP/JPEG/PNG), `Images to PDF & Gabung PDF`, `PDF Split & Putar Halaman`, `PDF ke Gambar` (`pdfjs-dist`), `Image Resizer Presisi`, `Tanda Tangan Digital & Tempel PDF` (kanvas & stempel `pdf-lib`), `Kompres PDF Lokal`, `Invoice & Kwitansi Kilat PDF`, `Video Lokal ke Audio` (`.wav` + potong durasi) |
| **Dev & Teks (8)** | `JSON Formatter & Validator`, `Markdown Editor & Preview` (AST anti-XSS + ekspor `.md`), `Base64 & URL Encoder/Decoder`, `Word Counter & Case Converter`, `Password & SHA-256 Generator`, `Color Picker & WCAG Checker`, `Terbilang & Konverter Angka`, `Pembaca Teks Suara & Timer Baca` |
| **Utilitas (10)** | `Kalkulator Diskon & Cicilan`, `Kalkulator BMI & Target Tabungan`, `Konverter Satuan & Kecepatan Data`, `QR Code Scanner` (`jsqr` + kamera), `Split Bill / Patungan`, `Generator Link WhatsApp & QR`, `Pomodoro Focus & Stopwatch`, `Kalkulator Umur & Selisih Tanggal`, `Email Sementara (Temp Mail)` (`mail.tm` / `mail.gw`, OTP & sandbox HTML), `Perekam & Transkrip Rapat` (dual-layer + 4 pembicara) |
| **Islami (4)** | `Kalkulator Zakat`, `Kalender & Konverter Hijriah`, `Tasbih Digital`, `Jadwal Sholat` (Kemenag RI + cache offline) |

---

## Struktur & Dokumentasi

* [`PRD.md`](PRD.md) · [`AGENTS.md`](AGENTS.md) · [`PROGRESS.md`](PROGRESS.md) · [`DEPLOY.md`](DEPLOY.md)

---

## Menjalankan Secara Lokal

### Backend (`backend/`)

Pastikan Python 3.10+ dan `ffmpeg` tersedia di sistem:

```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Cek status backend di `http://127.0.0.1:8000/api/health`.

### Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173`, lalu atur `http://127.0.0.1:8000` pada **Pengaturan → Backend Base URL** (atau isi `VITE_API_BASE_URL` di `frontend/.env.local`).

---

## Deploy

* **Backend 24/7:** Jalankan container [`backend/Dockerfile`](backend/Dockerfile) di **Railway**, **Hugging Face Spaces** (lihat [`DEPLOY.md`](DEPLOY.md)), atau pakai runner pribadi [`colab/README.md`](colab/README.md).
* **Frontend PWA (Vercel / Cloudflare Pages):** Set **Root Directory** ke `frontend`, Build Command `npm run build`, Output Directory `dist`, serta env var `VITE_API_BASE_URL` menuju URL backend produksi. Jangan lupa memasukkan origin domain frontend ke `ALLOWED_ORIGINS` backend.
