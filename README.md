# Universal Link Downloader

Aplikasi web progresif (PWA) mobile-first untuk menganalisis metadata dan mengunduh media atau file publik dari satu tautan (video, audio MP3/M4A, galeri gambar, maupun direct file link) tanpa database server.

## Struktur Proyek

* [`backend/`](backend/) - FastAPI + Uvicorn + `yt-dlp` + `gallery-dl` + `FFmpeg` + `httpx` (termasuk [`backend/Dockerfile`](backend/Dockerfile))
* [`frontend/`](frontend/) - React + TypeScript + Vite + Tailwind CSS + `vite-plugin-pwa` (mendukung *install* & `share_target` Android)
* [`colab/`](colab/) - Runner Google Colab ([`run_backend_colab.ipynb`](colab/run_backend_colab.ipynb)) dengan `cloudflared`, `localhost.run`, dan `ngrok`
* [`PRD.md`](PRD.md) · [`AGENTS.md`](AGENTS.md) · [`PROGRESS.md`](PROGRESS.md) · [`DEPLOY.md`](DEPLOY.md) - Spesifikasi, aturan pengembangan, log progres, dan panduan deploy 24/7

## 1. Menjalankan Secara Lokal

### Backend (`backend/`)

Pastikan Python 3.10+ dan `ffmpeg` sudah terpasang di sistem.

```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Cek kesehatan backend di `http://127.0.0.1:8000/api/health`.

### Frontend (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173`, lalu klik **Pengaturan** dan masukkan `http://127.0.0.1:8000` pada **Backend Base URL** (atau salin `frontend/.env.example` menjadi `frontend/.env.local` dan isi `VITE_API_BASE_URL=http://127.0.0.1:8000`).

## 2. Deploy Backend Permanen 24/7 (Hugging Face Spaces) atau Colab

* **Gratis 24/7 untuk Publik (Rekomendasi):** Ikuti panduan lengkap di [`DEPLOY.md`](DEPLOY.md) untuk menjalankan `backend/` di **Hugging Face Spaces (Docker)** lalu menyambungkan `VITE_API_BASE_URL` di Vercel.
* **Sementara / Pribadi (Google Colab):** Ikuti panduan langkah demi langkah di [`colab/README.md`](colab/README.md):

1. Jalankan sel-sel di [`colab/run_backend_colab.ipynb`](colab/run_backend_colab.ipynb) dari **Sel 1** sampai **Sel 5**.
2. Salin URL publik tunnel yang tercetak (`trycloudflare.com` / `lhr.life` / `ngrok`).
3. Buka menu **Pengaturan** di frontend PWA, tempel URL tersebut ke **Backend Base URL**, tekan **Tes Koneksi**, lalu simpan.

## 3. Deploy Frontend ke Vercel / Cloudflare Pages

Frontend berupa static PWA sehingga bisa di-host gratis dengan HTTPS otomatis (syarat *install* PWA & `share_target` Android):

### Vercel

1. Import repositori GitHub ini ke Vercel.
2. Atur **Root Directory** ke `frontend`.
3. **Build Command:** `npm run build` · **Output Directory:** `dist`.
4. Tidak wajib mengisi environment variable (pengguna mengatur URL tunnel Colab langsung lewat **Pengaturan** di aplikasi).

### Cloudflare Pages

1. Hubungkan repositori ke Cloudflare Pages.
2. Atur **Root directory (path)** ke `frontend`.
3. **Build command:** `npm run build` · **Build output directory:** `dist`.

> **Penting:** Setelah frontend online (mis. `https://nama-app.vercel.app`), pastikan origin domain tersebut ditambahkan ke env var `ALLOWED_ORIGINS` saat menjalankan backend Colab/VPS agar tidak diblokir CORS.
