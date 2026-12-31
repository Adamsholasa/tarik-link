<div align="center">
  <a href="https://tarik-link.vercel.app/">
    <img src="frontend/public/brand/sholix-symbol.png" alt="SHOLIX Symbol" height="56" />
    &nbsp;&nbsp;
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/sholix-wordmark-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="frontend/public/brand/sholix-wordmark-light.png" />
      <img src="frontend/public/brand/sholix-wordmark-light.png" alt="SHOLIX" height="44" />
    </picture>
  </a>

  <p><strong>All your tools. One place.</strong></p>

  <p>
    Web App Progresif (<strong>PWA</strong>) yang menggabungkan pengunduh tautan media universal bergaya Cobalt dengan <strong>38 utilitas harian client-side</strong> yang berjalan 100% di browser tanpa login dan tanpa pelacak.
  </p>

  <p>
    <a href="https://tarik-link.vercel.app/">
      <img src="https://img.shields.io/badge/Live%20Demo-tarik--link.vercel.app-623CEA?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Demo" />
    </a>
    <img src="https://img.shields.io/badge/Client--Side%20Tools-38%20Tools-C7F36B?style=for-the-badge&labelColor=171827" alt="38 Client-Side Tools" />
    <img src="https://img.shields.io/badge/React-19-171827?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-Strict-171827?style=for-the-badge&logo=typescript&logoColor=3178C6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-171827?style=for-the-badge&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
    <img src="https://img.shields.io/badge/FastAPI-Python-171827?style=for-the-badge&logo=fastapi&logoColor=009688" alt="FastAPI" />
    <img src="https://img.shields.io/badge/PWA-Installable-7957FF?style=for-the-badge" alt="PWA" />
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-FF806B?style=for-the-badge&labelColor=171827" alt="MIT License" />
    </a>
  </p>
</div>

---

## Tampilan Aplikasi

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Downloader (Light Mode SHOLIX Purple)</strong><br />
      <img src="docs/screenshots/sholix-downloader-light.png" alt="SHOLIX Downloader Light Mode" />
    </td>
    <td width="50%" align="center">
      <strong>Katalog 38 Tools (Dark Mode SHOLIX Deep Navy)</strong><br />
      <img src="docs/screenshots/sholix-catalog-dark.png" alt="SHOLIX Catalog Dark Mode" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <strong>Tampilan Mobile (Floating Pill Bottom Nav)</strong><br />
      <img src="docs/screenshots/sholix-mobile-view.png" alt="SHOLIX Mobile View" width="290" />
    </td>
  </tr>
</table>

---

## Sorotan Utama

* **Tanpa Login · 100% di Browser · Tanpa Pelacak:** Seluruh 38 utilitas memproses file, PDF, audio, dan gambar langsung secara lokal di perangkat pengguna. Tidak ada akun, tidak ada *tracking script*, dan tidak ada upload paksa ke server.
* **Arsitektur Hybrid Ringkas:**
  * **Universal Link Downloader ([`backend/`](backend/)):** FastAPI + `yt-dlp` + `gallery-dl` + `FFmpeg` + `httpx` dalam container [`backend/Dockerfile`](backend/Dockerfile) di **Railway**, mendukung *smart routing* ala Cobalt (`redirect`-first atau fallback streaming proxy dengan `Content-Disposition: attachment`), Picker carousel/slideshow `.zip`, proteksi anti-SSRF, sanitasi nama file, dan rate limiter per IP.
  * **38 Tools Client-Side ([`frontend/`](frontend/)):** Setiap tool dipisah via `React.lazy(...)` sehingga main bundle awal tetap ramping (`~167 kB` gzip) sementara library berat (`pdf-lib`, `pdfjs-dist`, `@imgly/background-removal`) hanya dimuat saat alatnya dibuka.
* **Sistem Desain SHOLIX 60-30-10:** Mendukung **Light & Dark Mode** bertransisi melingkar (*View Transitions API*), **5 Accent Theme Picker** (`SHOLIX Purple`, `Warm Terracotta`, `Emerald`, `Ocean Blue`, `Coral`), **Command Palette (`Ctrl+K`)**, **Pin/Favorit & Terakhir Dipakai**, **PWA Installable + Android `share_target`**, serta audit aksesibilitas kontras **WCAG AA** (`>= 4.5:1`) dan target sentuh minimal `44px`.

---

## Katalog 38 Tools Client-Side

| Kategori | Jumlah | Daftar Tool |
| :--- | :---: | :--- |
| **Maker** | 7 | `QR Code Generator` · `Brat Text Generator` · `Photo Enhancer (Canvas HD)` · `Code Snippet Card` · `Watermark & Crop Rasio Foto` · `Hapus Background Foto & Logo` · `Penghilang Objek (Magic Eraser)` |
| **PDF & File** | 9 | `Image Compressor & Converter` · `Images to PDF & Gabung PDF` · `PDF Split & Putar Halaman` · `PDF ke Gambar` · `Image Resizer Presisi` · `Tanda Tangan Digital & Tempel PDF` · `Kompres PDF Lokal` · `Invoice & Kwitansi Kilat PDF` · `Video Lokal ke Audio` |
| **Dev & Teks** | 8 | `JSON Formatter & Validator` · `Markdown Editor & Preview` · `Base64 & URL Encoder/Decoder` · `Word Counter & Case Converter` · `Password & SHA-256 Generator` · `Color Picker & WCAG Checker` · `Terbilang & Konverter Angka` · `Pembaca Teks Suara & Timer Baca` |
| **Utilitas** | 10 | `Kalkulator Diskon & Cicilan` · `Kalkulator BMI & Target Tabungan` · `Konverter Satuan & Kecepatan Data` · `QR Code Scanner` · `Split Bill / Patungan` · `Generator Link WhatsApp & QR` · `Pomodoro Focus & Stopwatch` · `Kalkulator Umur & Selisih Tanggal` · `Email Sementara (Temp Mail)` · `Perekam & Transkrip Rapat` |
| **Islami** | 4 | `Kalkulator Zakat` · `Kalender & Konverter Hijriah` · `Tasbih Digital` · `Jadwal Sholat` |

---

## Quick Start (Lokal)

### 1. Backend Downloader (`backend/`)

Pastikan **Python 3.10+** dan **`ffmpeg`** tersedia di sistem:

```bash
cd backend
python -m venv .venv
# Linux / macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Cek kesehatan API di `http://127.0.0.1:8000/api/health`.

### 2. Frontend PWA (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173`. Untuk menyambungkan Downloader ke backend lokal, isi `http://127.0.0.1:8000` di **Pengaturan → Backend Base URL** (atau atur `VITE_API_BASE_URL` di `frontend/.env.local`). Seluruh 38 tools di halaman `#tools` langsung berfungsi penuh tanpa backend.

---

## Struktur & Dokumentasi

```text
.
├── backend/              # API FastAPI (yt-dlp, gallery-dl, FFmpeg, anti-SSRF)
├── frontend/             # PWA React 19 + TypeScript + Tailwind v4 + 38 Tools
├── docs/
│   ├── screenshots/      # Showcase UI Light, Dark, & Mobile
│   ├── colab/            # Arsip notebook legacy runner Google Colab
│   ├── PRD.md            # Spesifikasi produk & kontrak API
│   ├── DEPLOY.md         # Panduan deploy produksi & CORS
│   ├── PROGRESS.md       # Log perkembangan tiap milestone
│   └── AGENTS.md         # Pedoman arsitektur & keamanan repo
├── .gitignore
├── LICENSE
└── README.md
```

* Panduan Deploy: [`docs/DEPLOY.md`](docs/DEPLOY.md) · Spesifikasi Produk: [`docs/PRD.md`](docs/PRD.md) · Log Progres: [`docs/PROGRESS.md`](docs/PROGRESS.md) · Panduan Agen: [`docs/AGENTS.md`](docs/AGENTS.md) · Lisensi: [`LICENSE`](LICENSE)
